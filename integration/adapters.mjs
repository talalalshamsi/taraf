// Phase 2B: read-only adapters for staged snapshots matching existing exports.
// No raw backup upload, persistence, API call, stock debit, or invoice mutation.
import {sourceRefForOrder, queueOrder, linkAndStart, recordCompletion, validateState} from "./bridge.mjs";

const fail = code => { throw new Error(code); };
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;
const idOK = x => typeof x === "string" && ID.test(x);
const AEDS = new Set(["درهم","AED","د.إ"]);
const object = x => x !== null && typeof x === "object" && !Array.isArray(x);
const array = (x, max, code) => {
  if (!Array.isArray(x) || x.length > max) fail(code);
  return x;
};
const integer = (x, min, max) => Number.isSafeInteger(x) && x >= min && x <= max;
function uniqueIndex(rows,key,code) {
  const m = new Map();
  for (const x of rows) {
    if (!object(x)) fail(code);
    const k = key(x);
    if (typeof k !== "string" || !k || m.has(k)) fail(code);
    m.set(k,x);
  }
  return m;
}
function readSales(backup) {
  if (!object(backup) || backup.version !== 2) fail("UNSUPPORTED_SALES_EXPORT");
  array(backup.products,5000,"INVALID_SALES_EXPORT");
  array(backup.events,5000,"INVALID_SALES_EXPORT");
  if (!object(backup.stock)) fail("INVALID_SALES_EXPORT");
  for (const k of ["spools","moves","jobs"]) array(backup.stock[k],20000,"INVALID_SALES_EXPORT");
  const orders = array(backup.orders,20000,"INVALID_SALES_EXPORT");
  uniqueIndex(orders,x=>idOK(x.id)?x.id:"","DUPLICATE_OR_INVALID_SALES_ID");
  // A stable local/web key must be unique even across cancelled/non-print orders.
  return uniqueIndex(orders,sourceRefForOrder,"DUPLICATE_SOURCE_REF");
}
function readProduction(backup) {
  if (!object(backup) || backup.app !== "print3d-calc" || backup.v !== 6)
    fail("UNSUPPORTED_PRODUCTION_EXPORT");
  const jobs = uniqueIndex(array(backup.jobs,20000,"INVALID_PRODUCTION_EXPORT"),
    x=>idOK(x.id)?x.id:"","DUPLICATE_OR_INVALID_JOB_ID");
  const spools = uniqueIndex(array(backup.spools,1000,"INVALID_PRODUCTION_EXPORT"),
    x=>idOK(x.id)?x.id:"","DUPLICATE_OR_INVALID_SPOOL_ID");
  const log = array(backup.log,20000,"INVALID_PRODUCTION_EXPORT");
  const invoices = array(backup.invs,20000,"INVALID_PRODUCTION_EXPORT");
  uniqueIndex(log,x=>idOK(x.id)?x.id:"","DUPLICATE_OR_INVALID_MOVEMENT_ID");
  uniqueIndex(invoices,x=>idOK(x.id)?x.id:"","DUPLICATE_OR_INVALID_INVOICE_ID");
  // Invoice or receipt number conflicts are a reconciliation blocker. No changes to them are made.
  uniqueIndex(invoices,x=>typeof x.no==="string" && x.no.trim()?x.no.trim():"","DUPLICATE_OR_INVALID_DOCUMENT_NO");
  for (const s of spools.values()) {
    if (typeof s.left !== "number" || !Number.isFinite(s.left) || s.left < 0 ||
      typeof s.size !== "number" || !Number.isFinite(s.size) || s.size < s.left)
      fail("INVALID_SPOOL_BALANCE");
  }
  return {jobs,spools};
}
function jobOf(production, jobId) {
  const j = production.jobs.get(jobId);
  if (!j || !object(j.R)) fail("PRODUCTION_JOB_NOT_FOUND");
  if (!["new","printing","done"].includes(j.st) || !integer(j.R.q,1,1_000_000))
    fail("INVALID_PRODUCTION_JOB");
  if (!AEDS.has(j.R.cur)) fail("CURRENCY_REVIEW_REQUIRED");
  return j;
}
function ticketOf(state,sourceRef) {
  const t = validateState(state).tickets.find(x=>x.sourceRef===sourceRef);
  if (!t) fail("SOURCE_NOT_FOUND");
  return t;
}
function match(t,j) {
  // First adapter supports straightforward one-job fulfilments only.
  if (t.quantity!==j.R.q || t.dueDate!==j.due) fail("QUANTITY_OR_DATE_RECONCILIATION_REQUIRED");
}
const units = (x,mult,code) => {
  if (typeof x!=="number" || !Number.isFinite(x) || x<0 || x*mult>1_000_000_000) fail(code);
  return Math.round(x*mult);
};
function usageEstimate(j,production) {
  if (!Array.isArray(j.ded) || j.ded.length>1000) fail("INVALID_RECORDED_DEDUCTIONS");
  const m=new Map();
  for (const d of j.ded) {
    if (!object(d) || !production.spools.has(d.id)) fail("MISSING_SPOOL_MAPPING");
    const g=units(d.g,100,"INVALID_RECORDED_DEDUCTIONS");
    if(g===0) fail("INVALID_RECORDED_DEDUCTIONS");
    const total=(m.get(d.id)||0)+g;
    if(total>10_000_000) fail("INVALID_RECORDED_DEDUCTIONS");
    m.set(d.id,total);
  }
  return [...m].map(([spoolId,centigrams])=>({spoolId,centigrams})).sort((a,b)=>a.spoolId<b.spoolId?-1:a.spoolId>b.spoolId?1:0);
}
// Returns only counts and non-PII review findings. Never return raw records.
export function auditSnapshots(sales,production) {
  const orders=readSales(sales), p=readProduction(production);
  const eligible=[];
  for(const [ref,o] of orders) {
    try { queueOrder({schemaVersion:1,revision:0,tickets:[]},o);eligible.push(ref); }
    catch { /* ineligible order is not automatically transferred */ }
  }
  return {salesOrders:orders.size,eligiblePrintOrders:eligible.length,eligibleRefs:eligible,
    productionJobs:p.jobs.size,productionSpools:p.spools.size,
    warnings:["Production cost and deductions are estimates/recorded motions, not verified actuals.",
      "Existing app exports are not merged; the production ledger remains untouched."]};
}
export function stageOrder(state,sales,sourceRef) {
  const o=readSales(sales).get(sourceRef);
  if(!o) fail("SOURCE_NOT_FOUND");
  return queueOrder(state,o);
}
export function stageLink(state,production,sourceRef,jobId) {
  const p=readProduction(production), j=jobOf(p,jobId);
  match(ticketOf(state,sourceRef),j);
  if(j.st==="new") fail("PRODUCTION_NOT_STARTED");
  return linkAndStart(state,sourceRef,jobId);
}
// Read recorded data for comparison, not as evidence of actual material or final cost.
export function inspectCompletion(state,production,sourceRef) {
  const t=ticketOf(state,sourceRef), p=readProduction(production);
  const j=jobOf(p,t.productionJobId);
  match(t,j);
  if(j.st!=="done" || j.used!==true) fail("PRODUCTION_NOT_COMPLETED");
  return {productionJobId:j.id,status:j.st,
    estimatedCostCents:units(j.R.totalCost,100,"INVALID_ESTIMATED_COST"),
    recordedDeductions:usageEstimate(j,p),actualsConfirmed:false};
}
// Deliberate explicit confirmation is required; never infer actuals from R.totalCost or ded.
export function stageCompletion(state,production,sourceRef,confirmation) {
  const p=readProduction(production);
  const observed=inspectCompletion(state,production,sourceRef);
  if(!object(confirmation) || confirmation.reviewedActuals!==true ||
    !idOK(confirmation.eventId) || !integer(confirmation.actualCostCents,0,1_000_000_000) ||
    !Array.isArray(confirmation.actualUsage) || !confirmation.actualUsage.length)
    fail("ACTUALS_CONFIRMATION_REQUIRED");
  for(const u of confirmation.actualUsage) {
    if(!object(u) || !p.spools.has(u.spoolId)) fail("MISSING_SPOOL_MAPPING");
  }
  return recordCompletion(state,sourceRef,{eventId:confirmation.eventId,
    productionJobId:observed.productionJobId,costCents:confirmation.actualCostCents,
    usage:confirmation.actualUsage});
}
