import test from "node:test";
import assert from "node:assert/strict";
import {createState, queueOrder, linkAndStart, recordCompletion, cancelQueued, exportBackup, restoreBackup, validateState} from "../integration/bridge.mjs";

const ref = "LOC-9f40a4f8-8c6a-4a01-9b14-5a780a254bca";
const ref2 = "WEB-demo-order-002";
const order = {id:"local-demo-1", serialKey:ref, qty:4, date:"2027-01-10",
  service:"طباعة ثلاثية الأبعاد", status:"جديد", name:"SYNTHETIC CUSTOMER",
  phone:"000000000", price:4200, paid:1000, notes:"private dummy"};
const order2 = {...order,id:ref2, serialKey:undefined};
const report = {eventId:"evt-100",productionJobId:"prod-001",costCents:1234,
  usage:[{spoolId:"demo-A",centigrams:1530},{spoolId:"demo-B",centigrams:340}]};
const queued = () => queueOrder(createState(),order).state;
const started = () => linkAndStart(queued(),ref,"prod-001").state;
const completed = () => recordCompletion(started(),ref,report).state;

test("queue exactly one ticket with no personal, payment, or invoice data",()=>{
  const original=createState(), res=queueOrder(original,order);
  assert.equal(res.outcome,"applied");assert.equal(res.state.revision,1);
  assert.equal(original.tickets.length,0);assert.equal(res.ticket.sourceRef,ref);
  assert.equal(res.ticket.quantity,4);assert.equal(res.ticket.dueDate,"2027-01-10");
  for(const key of ["name","phone","price","paid","notes","invoice"]) assert.ok(!(key in res.ticket));
  assert.ok(!exportBackup(res.state).includes("SYNTHETIC CUSTOMER"));
});
test("repeated order transfer has no second ticket and no new revision",()=>{
  const s=queued(), res=queueOrder(s,order);assert.deepEqual(res.state,s);assert.equal(res.outcome,"replay");
});
test("local source ID is canonical even if serial key supplied uppercased",()=>{
  assert.equal(queueOrder(queued(),{...order,serialKey:ref.toUpperCase()}).outcome,"replay");
});
test("web orders use the stable WEB ID",()=>{
  assert.equal(queueOrder(createState(),order2).ticket.sourceRef,ref2);
});
test("missing stable local reference is rejected, never guess from name/phone",()=>{
  assert.throws(()=>queueOrder(createState(),{...order,serialKey:""}),/MISSING_STABLE_SOURCE_REF/);
});
test("invalid date, quantity, service and cancelled status are rejected",()=>{
  for(const patch of [{date:"2027-02-30"},{qty:0},{qty:1.5},{service:"دعوة رقمية"},{status:"ملغي"},{status:"تم التسليم"}])
    assert.throws(()=>queueOrder(createState(),{...order,...patch}),/ORDER_NOT_ELIGIBLE/);
});
test("changed order requires review and leaves the prior ticket unchanged",()=>{
  const s=queued();assert.throws(()=>queueOrder(s,{...order,qty:5}),/ORDER_CHANGED_REVIEW_REQUIRED/);
  assert.equal(s.tickets[0].quantity,4);
});
test("linking an actual production job moves queued to printing exactly once",()=>{
  const s=queued(),t=linkAndStart(s,ref,"prod-001");assert.equal(t.ticket.status,"printing");
  assert.equal(t.state.revision,2);assert.equal(s.tickets[0].status,"queued");
  assert.equal(linkAndStart(t.state,ref,"prod-001").outcome,"replay");
});
test("one production job cannot be linked to two source orders",()=>{
  const s=queueOrder(started(),order2).state;
  assert.throws(()=>linkAndStart(s,ref2,"prod-001"),/DUPLICATE_JOB/);
});
test("record exact actual cost and usage without subtracting any stock",()=>{
  const s=started(), res=recordCompletion(s,ref,report);
  assert.equal(res.ticket.status,"completed");assert.equal(res.ticket.completion.costCents,1234);
  assert.deepEqual(res.ticket.completion.usage,report.usage);
  assert.ok(!("stock" in res.state));assert.equal(s.tickets[0].completion,null);
});
test("identical completion retries, even input usage order changed, are idempotent",()=>{
  const s=completed(),r=recordCompletion(s,ref,{...report,usage:[...report.usage].reverse()});
  assert.deepEqual(r.state,s);assert.equal(r.outcome,"replay");
});
test("different completion for same ticket is blocked rather than double counted",()=>{
  const s=completed();assert.throws(()=>recordCompletion(s,ref,{...report,costCents:1235}),/COMPLETION_CONFLICT/);
  assert.equal(s.tickets[0].completion.costCents,1234);
});
test("completion event cannot be reused on a separate job",()=>{
  let s=queueOrder(completed(),order2).state;s=linkAndStart(s,ref2,"prod-002").state;
  assert.throws(()=>recordCompletion(s,ref2,{...report,productionJobId:"prod-002"}),/DUPLICATE_EVENT/);
});
test("completion requires an exact job link in printing state",()=>{
  assert.throws(()=>recordCompletion(queued(),ref,report),/INVALID_TRANSITION/);
  assert.throws(()=>recordCompletion(started(),ref,{...report,productionJobId:"wrong-id"}),/INVALID_TRANSITION/);
});
test("invalid currency units, duplicate spools and invalid stock units are blocked",()=>{
  const s=started();
  for(const patch of [{costCents:-1},{costCents:1.25},{usage:[{spoolId:"a",centigrams:0}]},{usage:[{spoolId:"a",centigrams:-1}]},{usage:[{spoolId:"a",centigrams:1.2}]},{usage:[{spoolId:"a",centigrams:1},{spoolId:"a",centigrams:2}]}])
    assert.throws(()=>recordCompletion(s,ref,{...report,...patch}),/INVALID_COMPLETION|INVALID_USAGE/);
  assert.equal(s.revision,2);
});
test("cancel before printing is idempotent; cannot restart cancelled ticket",()=>{
  const s=cancelQueued(queued(),ref).state;
  assert.equal(s.tickets[0].status,"cancelled");assert.equal(cancelQueued(s,ref).outcome,"replay");
  assert.throws(()=>linkAndStart(s,ref,"prod-001"),/INVALID_TRANSITION/);
});
test("cannot cancel after stock may be consumed without reconciliation",()=>{
  assert.throws(()=>cancelQueued(started(),ref),/RECONCILIATION_REQUIRED/);
  assert.throws(()=>cancelQueued(completed(),ref),/RECONCILIATION_REQUIRED/);
});
test("backup round trip is exact and produces a separate validated snapshot",()=>{
  const s=completed(), copy=restoreBackup(exportBackup(s));
  assert.deepEqual(copy,s);assert.notEqual(copy,s);assert.notEqual(copy.tickets[0],s.tickets[0]);
});
test("invalid restore never replaces original state",()=>{
  const s=completed(),before=exportBackup(s);
  for(const input of ["{",JSON.stringify({...s,schemaVersion:999}), JSON.stringify({...s,tickets:[s.tickets[0],s.tickets[0]]}),
    JSON.stringify({...s,tickets:[{...s.tickets[0],completion:{...report,costCents:-100}}]}),
    JSON.stringify({...s,tickets:[{...s.tickets[0],phone:"000"}]}),JSON.stringify({...s,stock:[]})])
    assert.throws(()=>restoreBackup(input));
  assert.equal(exportBackup(s),before);
});
test("snapshot rejects duplicate production job IDs and duplicate event IDs",()=>{
  const t=completed().tickets[0], s=createState();
  assert.throws(()=>validateState({...s,tickets:[t,{...t,sourceRef:ref2}]}),/DUPLICATE_JOB/);
  const other={...t,sourceRef:ref2,productionJobId:"prod-002",completion:{...report,productionJobId:"prod-002"}};
  assert.throws(()=>validateState({...s,tickets:[t,other]}),/DUPLICATE_EVENT/);
});

test("malformed web ID cannot fall back to a local serial key",()=>{
  assert.throws(()=>queueOrder(createState(),{...order,id:"WEB- or invalid"}),/INVALID_WEB_SOURCE_REF/);
});
test("restore refuses oversized input before parsing",()=>{
  assert.throws(()=>restoreBackup(" ".repeat(12_000_001)),/INVALID_BACKUP/);
});
