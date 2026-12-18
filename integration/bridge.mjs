// INCIRA PRO — staging-only integration contract.
// Pure transformations. Never access localStorage, the DOM, a live API or stock.
const VERSION = 1;
const MAX_TICKETS = 20000;
const MAX_BACKUP_CHARS = 12_000_000;
const PRINT_SERVICE = "طباعة ثلاثية الأبعاد";
const ORDER_STATES = new Set(["جديد", "قيد التنفيذ"]);
const STATES = new Set(["queued", "printing", "completed", "cancelled"]);
const LOCAL_REF = /^LOC-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const WEB_REF = /^WEB-[A-Za-z0-9_-]{1,76}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;
const fail = (code) => { throw new Error(code); };
const validID = x => typeof x === "string" && ID.test(x);
const validRef = x => typeof x === "string" && (LOCAL_REF.test(x) || WEB_REF.test(x));
const isObject = x => x !== null && typeof x === "object" && !Array.isArray(x);
const keysAre = (x, fields) => isObject(x) &&
  Object.keys(x).length === fields.length && fields.every(k => Object.hasOwn(x, k));
const ints = (x, min, max) => Number.isSafeInteger(x) && x >= min && x <= max;
function validDate(x) {
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const t = Date.parse(x + "T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === x;
}
export function sourceRefForOrder(order) {
  if (!isObject(order) || typeof order.id !== "string") fail("INVALID_ORDER");
  if (order.id.startsWith("WEB-")) {
    if (!WEB_REF.test(order.id)) fail("INVALID_WEB_SOURCE_REF");
    return order.id;
  }
  // Same stable local reference used by INCIRA orderKey(). No name/phone fallback.
  if (!LOCAL_REF.test(order.serialKey ?? "")) fail("MISSING_STABLE_SOURCE_REF");
  return "LOC-" + order.serialKey.slice(4).toLowerCase();
}
function validateUsage(items) {
  if (!Array.isArray(items) || items.length > 1000) fail("INVALID_USAGE");
  const seen = new Set();
  const out = items.map(x => {
    if (!keysAre(x, ["spoolId", "centigrams"]) || !validID(x.spoolId) ||
      !ints(x.centigrams, 1, 10_000_000) || seen.has(x.spoolId)) fail("INVALID_USAGE");
    seen.add(x.spoolId);
    return {spoolId: x.spoolId, centigrams: x.centigrams};
  });
  return out.sort((a, b) => a.spoolId < b.spoolId ? -1 : a.spoolId > b.spoolId ? 1 : 0);
}
function normalizeCompletion(x) {
  if (!keysAre(x, ["eventId", "productionJobId", "costCents", "usage"]) ||
      !validID(x.eventId) || !validID(x.productionJobId) ||
      !ints(x.costCents, 0, 1_000_000_000)) fail("INVALID_COMPLETION");
  return {eventId: x.eventId, productionJobId: x.productionJobId,
    costCents: x.costCents, usage: validateUsage(x.usage)};
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function normalizedTicket(t) {
  if (!keysAre(t, ["sourceRef", "quantity", "dueDate", "status", "productionJobId", "completion"]) ||
      !validRef(t.sourceRef) || !ints(t.quantity, 1, 1_000_000) ||
      !validDate(t.dueDate) || !STATES.has(t.status)) fail("INVALID_TICKET");
  if (LOCAL_REF.test(t.sourceRef) && t.sourceRef !== "LOC-" + t.sourceRef.slice(4).toLowerCase()) fail("INVALID_TICKET");
  const linked = t.status === "printing" || t.status === "completed";
  if (linked ? !validID(t.productionJobId) : t.productionJobId !== null) fail("INVALID_JOB_LINK");
  const completed = t.status === "completed";
  const completion = completed ? normalizeCompletion(t.completion) : null;
  if (completed && completion.productionJobId !== t.productionJobId) fail("INVALID_JOB_LINK");
  if (!completed && t.completion !== null) fail("INVALID_COMPLETION");
  return {sourceRef: t.sourceRef, quantity: t.quantity, dueDate: t.dueDate,
    status: t.status, productionJobId: t.productionJobId, completion};
}
// Validate the whole snapshot, including globally unique source / job / event IDs.
export function validateState(state) {
  if (!keysAre(state, ["schemaVersion", "revision", "tickets"]) ||
      state.schemaVersion !== VERSION || !ints(state.revision, 0, Number.MAX_SAFE_INTEGER - 1) ||
      !Array.isArray(state.tickets) || state.tickets.length > MAX_TICKETS) fail("INVALID_STATE");
  const sourceRefs = new Set(), jobIds = new Set(), eventIds = new Set();
  const tickets = state.tickets.map(t => {
    const n = normalizedTicket(t);
    if (sourceRefs.has(n.sourceRef)) fail("DUPLICATE_SOURCE");
    sourceRefs.add(n.sourceRef);
    if (n.productionJobId !== null) {
      if (jobIds.has(n.productionJobId)) fail("DUPLICATE_JOB");
      jobIds.add(n.productionJobId);
    }
    if (n.completion) {
      if (eventIds.has(n.completion.eventId)) fail("DUPLICATE_EVENT");
      eventIds.add(n.completion.eventId);
    }
    return n;
  });
  return {schemaVersion: VERSION, revision: state.revision, tickets};
}
export function createState() {
  return {schemaVersion: VERSION, revision: 0, tickets: []};
}
function getTicket(state, sourceRef) {
  const t = state.tickets.find(x => x.sourceRef === sourceRef);
  if (!t) fail("SOURCE_NOT_FOUND");
  return t;
}
function changed(state, ticket, prior) {
  return {state: validateState({...state, revision: state.revision + 1,
    tickets: prior ? state.tickets.map(t => t.sourceRef === ticket.sourceRef ? ticket : t)
      : [...state.tickets, ticket]}), ticket, outcome: "applied"};
}
const replay = (state, ticket) => ({state, ticket, outcome: "replay"});

// Explicitly selected 3D-print sales orders only. The bridge stores no PII, payments or invoices.
export function queueOrder(state, order) {
  state = validateState(state);
  const sourceRef = sourceRefForOrder(order);
  if (order.service !== PRINT_SERVICE || !ints(order.qty, 1, 1_000_000) ||
      !validDate(order.date) || !ORDER_STATES.has(order.status)) fail("ORDER_NOT_ELIGIBLE");
  const prior = state.tickets.find(t => t.sourceRef === sourceRef);
  if (prior) {
    if (prior.quantity !== order.qty || prior.dueDate !== order.date) fail("ORDER_CHANGED_REVIEW_REQUIRED");
    return replay(state, prior);
  }
  const ticket = {sourceRef, quantity: order.qty, dueDate: order.date, status: "queued",
    productionJobId: null, completion: null};
  return changed(state, ticket, false);
}

// Linking a production job is explicit; a job ID cannot belong to two sales orders.
export function linkAndStart(state, sourceRef, productionJobId) {
  state = validateState(state);
  if (!validID(productionJobId)) fail("INVALID_JOB_ID");
  const prior = getTicket(state, sourceRef);
  if ((prior.status === "printing" || prior.status === "completed") &&
      prior.productionJobId === productionJobId) return replay(state, prior);
  if (prior.status !== "queued") fail("INVALID_TRANSITION");
  if (state.tickets.some(t => t.productionJobId === productionJobId)) fail("DUPLICATE_JOB");
  return changed(state, {...prior, status: "printing", productionJobId}, true);
}

// Production reports authoritative actual consumption and cost. Never debit stock a second time.
export function recordCompletion(state, sourceRef, report) {
  state = validateState(state);
  const completion = normalizeCompletion(report);
  const prior = getTicket(state, sourceRef);
  if (prior.status === "completed") {
    if (same(prior.completion, completion)) return replay(state, prior);
    fail("COMPLETION_CONFLICT");
  }
  if (prior.status !== "printing" || prior.productionJobId !== completion.productionJobId)
    fail("INVALID_TRANSITION");
  if (state.tickets.some(t => t.completion?.eventId === completion.eventId)) fail("DUPLICATE_EVENT");
  return changed(state, {...prior, status:"completed", completion}, true);
}
// Cancellation after printing begins needs a human reconciliation of actual stock/cost.
export function cancelQueued(state, sourceRef) {
  state = validateState(state);
  const prior = getTicket(state, sourceRef);
  if (prior.status === "cancelled") return replay(state, prior);
  if (prior.status !== "queued") fail("RECONCILIATION_REQUIRED");
  return changed(state, {...prior, status:"cancelled"}, true);
}

export function exportBackup(state) {
  return JSON.stringify(validateState(state));
}
// Returns only a validated candidate (never overwrites live storage).
export function restoreBackup(text) {
  if (typeof text !== "string" || text.length > MAX_BACKUP_CHARS) fail("INVALID_BACKUP");
  let data;
  try { data = JSON.parse(text); } catch { fail("INVALID_BACKUP"); }
  return validateState(data);
}
