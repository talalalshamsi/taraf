import test from "node:test";
import assert from "node:assert/strict";
import {createState,exportBackup,restoreBackup} from "../integration/bridge.mjs";
import {auditSnapshots,stageOrder,stageLink,inspectCompletion,stageCompletion} from "../integration/adapters.mjs";
import {salesDemo,productionDemo,confirmedDemo,DEMO_REF,DEMO_JOB} from "../integration/demo-fixtures.mjs";
const copy=x=>structuredClone(x);
const queue=()=>stageOrder(createState(),salesDemo,DEMO_REF).state;
const linked=()=>stageLink(queue(),productionDemo,DEMO_REF,DEMO_JOB).state;
test("full synthetic flow keeps both source exports byte-for-byte unchanged",()=>{
 const sales=copy(salesDemo),prod=copy(productionDemo),before=JSON.stringify([sales,prod]);
 let s=stageOrder(createState(),sales,DEMO_REF).state;
 s=stageLink(s,prod,DEMO_REF,DEMO_JOB).state;
 s=stageCompletion(s,prod,DEMO_REF,confirmedDemo).state;
 assert.equal(s.tickets[0].status,"completed");
 assert.equal(s.tickets[0].completion.costCents,2750);
 assert.equal(s.tickets[0].completion.usage[0].centigrams,3300);
 assert.equal(JSON.stringify([sales,prod]),before);
 assert.deepEqual(restoreBackup(exportBackup(s)),s);
});
test("audit returns only metadata, not names, phone, notes or money",()=>{
 const a=auditSnapshots(salesDemo,productionDemo), out=JSON.stringify(a);
 assert.equal(a.salesOrders,1);assert.equal(a.eligiblePrintOrders,1);
 assert.ok(!out.includes("عميل تجريبي")&&!out.includes("000000000")&&!out.includes("16000"));
});
test("reject unsupported export schema versions",()=>{
 assert.throws(()=>auditSnapshots({...salesDemo,version:1},productionDemo),/UNSUPPORTED_SALES_EXPORT/);
 assert.throws(()=>auditSnapshots(salesDemo,{...productionDemo,v:5}),/UNSUPPORTED_PRODUCTION_EXPORT/);
});
test("detect duplicates across sales IDs and stable refs",()=>{
 const s=copy(salesDemo);
 s.orders.push({...s.orders[0]});
 assert.throws(()=>auditSnapshots(s,productionDemo),/DUPLICATE_OR_INVALID_SALES_ID/);
 s.orders[1].id="distinct";
 assert.throws(()=>auditSnapshots(s,productionDemo),/DUPLICATE_SOURCE_REF/);
});
test("detect duplicate job ID and duplicate spool ID",()=>{
 const p=copy(productionDemo);p.jobs.push({...p.jobs[0]});
 assert.throws(()=>auditSnapshots(salesDemo,p),/DUPLICATE_OR_INVALID_JOB_ID/);
 p.jobs.pop();p.spools.push({...p.spools[0]});
 assert.throws(()=>auditSnapshots(salesDemo,p),/DUPLICATE_OR_INVALID_SPOOL_ID/);
});
test("detect duplicated invoice/receipt numbers without modifying paperwork",()=>{
 const p=copy(productionDemo);p.invs=[{id:"invA",no:"INV-001"},{id:"invB",no:"INV-001"}];
 assert.throws(()=>auditSnapshots(salesDemo,p),/DUPLICATE_OR_INVALID_DOCUMENT_NO/);
});
test("detect duplicated inventory movement IDs",()=>{
 const p=copy(productionDemo);p.log.push({...p.log[0]});
 assert.throws(()=>auditSnapshots(salesDemo,p),/DUPLICATE_OR_INVALID_MOVEMENT_ID/);
});
test("detect impossible negative or excessive spool balance",()=>{
 const p=copy(productionDemo);p.spools[0].left=-1;
 assert.throws(()=>auditSnapshots(salesDemo,p),/INVALID_SPOOL_BALANCE/);
 p.spools[0].left=1001;
 assert.throws(()=>auditSnapshots(salesDemo,p),/INVALID_SPOOL_BALANCE/);
});
test("queue retry is idempotent",()=>{
 const s=queue(),r=stageOrder(s,salesDemo,DEMO_REF);
 assert.equal(r.outcome,"replay");assert.deepEqual(r.state,s);
});
test("link rejects wrong quantity or dates, requiring reconciliation",()=>{
 for(const edit of [p=>p.jobs[0].R.q=5,p=>p.jobs[0].due="2027-01-11"]){
  const p=copy(productionDemo);edit(p);
  assert.throws(()=>stageLink(queue(),p,DEMO_REF,DEMO_JOB),/QUANTITY_OR_DATE_RECONCILIATION_REQUIRED/);
 }
});
test("link rejects non-AED currency and not-started jobs",()=>{
 const p=copy(productionDemo);p.jobs[0].R.cur="USD";
 assert.throws(()=>stageLink(queue(),p,DEMO_REF,DEMO_JOB),/CURRENCY_REVIEW_REQUIRED/);
 p.jobs[0].R.cur="درهم";p.jobs[0].st="new";
 assert.throws(()=>stageLink(queue(),p,DEMO_REF,DEMO_JOB),/PRODUCTION_NOT_STARTED/);
});
test("link refuses absent production job",()=>{
 assert.throws(()=>stageLink(queue(),productionDemo,DEMO_REF,"missing"),/PRODUCTION_JOB_NOT_FOUND/);
});
test("deductions aggregate by spool; estimated cost is not actual cost",()=>{
 const r=inspectCompletion(linked(),productionDemo,DEMO_REF);
 assert.equal(r.estimatedCostCents,2680);assert.equal(r.actualsConfirmed,false);
 assert.deepEqual(r.recordedDeductions,[{spoolId:"demo-pla-a",centigrams:3200}]);
});
test("completion cannot be recorded without explicit verified actual confirmation",()=>{
 const s=linked(), before=exportBackup(s);
 assert.throws(()=>stageCompletion(s,productionDemo,DEMO_REF,{...confirmedDemo,reviewedActuals:false}),/ACTUALS_CONFIRMATION_REQUIRED/);
 assert.throws(()=>stageCompletion(s,productionDemo,DEMO_REF,{reviewedActuals:true}),/ACTUALS_CONFIRMATION_REQUIRED/);
 assert.equal(exportBackup(s),before);
});
test("production must actually say completed and have recorded use",()=>{
 for(const edit of [p=>p.jobs[0].st="printing",p=>p.jobs[0].used=false]){
  const p=copy(productionDemo);edit(p);
  assert.throws(()=>inspectCompletion(linked(),p,DEMO_REF),/PRODUCTION_NOT_COMPLETED/);
 }
});
test("unknown spool ID in recorded deductions or confirmed actuals is blocked",()=>{
 const p=copy(productionDemo);p.jobs[0].ded[0].id="missing";
 assert.throws(()=>inspectCompletion(linked(),p,DEMO_REF),/MISSING_SPOOL_MAPPING/);
 assert.throws(()=>stageCompletion(linked(),productionDemo,DEMO_REF,{...confirmedDemo,actualUsage:[{spoolId:"missing",centigrams:100}]}),/MISSING_SPOOL_MAPPING/);
});
test("valid confirmed completion retry cannot duplicate cost or consumption",()=>{
 const s=stageCompletion(linked(),productionDemo,DEMO_REF,confirmedDemo).state;
 const r=stageCompletion(s,productionDemo,DEMO_REF,confirmedDemo);
 assert.equal(r.outcome,"replay");assert.deepEqual(r.state,s);
 assert.throws(()=>stageCompletion(s,productionDemo,DEMO_REF,{...confirmedDemo,actualCostCents:999}),/COMPLETION_CONFLICT/);
});
test("malformed recorded weights and costs are blocked",()=>{
 for(const edit of [p=>p.jobs[0].R.totalCost=NaN,p=>p.jobs[0].ded[0].g=-1]){
  const p=copy(productionDemo);edit(p);
  assert.throws(()=>inspectCompletion(linked(),p,DEMO_REF),/INVALID_ESTIMATED_COST|INVALID_RECORDED_DEDUCTIONS/);
 }
});
