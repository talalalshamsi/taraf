import test from "node:test";
import assert from "node:assert/strict";
import {createMultiState,applyMultiCommand,openSalesOrder,summarizeMulti,exportMultiBackup,restoreMultiBackup,migrateBridgeV1} from "../integration/multi-job.mjs";
import {createState,queueOrder,linkAndStart,recordCompletion} from "../integration/bridge.mjs";
import {salesDemo,DEMO_REF} from "../integration/demo-fixtures.mjs";
const ref=DEMO_REF, order=salesDemo.orders[0];
const cmd=(opId,type,payload)=>({opId,type,payload:{sourceRef:ref,...payload}});
const run=(s,c,rev=s.revision)=>applyMultiCommand(s,rev,c).state;
const open=()=>openSalesOrder(createMultiState(),0,order,"open-1").state;
const a=(s,b,n)=>run(s,cmd("allocate-"+b,"allocate",{batchId:b,quantity:n}));
const start=(s,b,j)=>run(s,cmd("start-"+b,"start",{batchId:b,productionJobId:j}));
const done=(s,b,j,eventId,cost=100)=>run(s,cmd("done-"+b,"complete",{batchId:b,productionJobId:j,eventId,costCents:cost,usage:[{spoolId:"spool-A",centigrams:100}],actualsConfirmed:true}));
const deliver=(s,b,d,n)=>run(s,cmd("delivery-"+d,"deliver",{batchId:b,deliveryId:d,quantity:n}));
const batch=(s,b)=>summarizeMulti(s).orders[0].batches.find(x=>x.batchId===b);
const summary=s=>summarizeMulti(s).orders[0];
test("one order: multiple production batches and explicit partial deliveries",()=>{
 let s=open();s=a(s,"b1",2);s=a(s,"b2",2);
 s=start(s,"b1","j1");s=start(s,"b2","j2");
 s=done(s,"b1","j1","e1",125);s=done(s,"b2","j2","e2",225);
 assert.equal(summary(s).produced,4);assert.equal(summary(s).delivered,0);assert.equal(summary(s).status,"ready");
 s=deliver(s,"b1","d1",1);assert.equal(summary(s).status,"partially_delivered");assert.equal(summary(s).delivered,1);
 s=deliver(s,"b1","d2",1);s=deliver(s,"b2","d3",2);assert.equal(summary(s).status,"delivered");
 assert.equal(summary(s).actualCostCents,350);assert.equal(summary(s).actualUsage[0].centigrams,200);
 assert.equal(summary(s).remainingToDeliver,0);
});
test("reject allocation beyond sales quantity, no input mutation",()=>{
 const s=a(open(),"b1",3),raw=exportMultiBackup(s);
 assert.throws(()=>a(s,"b2",2),/OVER_ALLOCATION/);assert.equal(exportMultiBackup(s),raw);
});
test("cancel unstarted batch frees allocation; cannot reuse batch ID",()=>{
 let s=a(open(),"b1",3);s=run(s,cmd("cancel-1","cancel",{batchId:"b1"}));
 assert.equal(summary(s).remainingToPlan,4);s=a(s,"b2",4);assert.equal(summary(s).allocated,4);
 assert.throws(()=>run(s,cmd("reuse","allocate",{batchId:"b1",quantity:1})),/DUPLICATE_BATCH/);
});
test("cannot cancel started batch or deliver before completed",()=>{
 const s=start(a(open(),"b1",2),"b1","j1");
 assert.throws(()=>run(s,cmd("cancel","cancel",{batchId:"b1"})),/RECONCILIATION_REQUIRED/);
 assert.throws(()=>deliver(s,"b1","d1",1),/NOT_PRODUCED/);
});
test("reject over-delivery even after partial delivery",()=>{
 let s=done(start(a(open(),"b1",2),"b1","j1"),"b1","j1","e1");
 s=deliver(s,"b1","d1",1);
 assert.throws(()=>deliver(s,"b1","d2",2),/OVER_DELIVERY/);
 assert.equal(summary(s).delivered,1);
});
test("same op retry is idempotent after revision advances; changed op conflicts",()=>{
 const s=open(),c=cmd("op-a","allocate",{batchId:"b1",quantity:1}),n=run(s,c);
 const replay=applyMultiCommand(n,s.revision,c);assert.equal(replay.outcome,"replay");assert.deepEqual(replay.state,n);
 assert.throws(()=>applyMultiCommand(n,n.revision,cmd("op-a","allocate",{batchId:"b1",quantity:2})),/OPERATION_CONFLICT/);
});
test("stale distinct update cannot overwrite winning update",()=>{
 const initial=open(),winning=a(initial,"b1",2),oldRevision=initial.revision;
 assert.throws(()=>applyMultiCommand(winning,oldRevision,cmd("second","allocate",{batchId:"b2",quantity:2})),/STALE_REVISION/);
 const reconciled=run(winning,cmd("second","allocate",{batchId:"b2",quantity:2}));assert.equal(summary(reconciled).allocated,4);
});
test("globally unique production job IDs",()=>{
 let s=a(a(open(),"b1",2),"b2",2);s=start(s,"b1","j1");
 assert.throws(()=>start(s,"b2","j1"),/DUPLICATE_PRODUCTION_JOB/);
});
test("globally unique completion event IDs",()=>{
 let s=start(start(a(a(open(),"b1",2),"b2",2),"b1","j1"),"b2","j2");s=done(s,"b1","j1","e1");
 assert.throws(()=>done(s,"b2","j2","e1"),/DUPLICATE_COMPLETION_EVENT/);
});
test("delivery IDs cannot be reused across separate batches",()=>{
 let s=done(done(start(start(a(a(open(),"b1",2),"b2",2),"b1","j1"),"b2","j2"),"b1","j1","e1"),"b2","j2","e2");
 s=deliver(s,"b1","d1",1);
 assert.throws(()=>run(s,cmd("other-delivery","deliver",{batchId:"b2",deliveryId:"d1",quantity:1})),/DUPLICATE_DELIVERY/);
});
test("unconfirmed actuals and missing usage block completion",()=>{
 const s=start(a(open(),"b1",2),"b1","j1"),payload={batchId:"b1",productionJobId:"j1",eventId:"e1",costCents:100,usage:[{spoolId:"s1",centigrams:100}],actualsConfirmed:false};
 assert.throws(()=>run(s,cmd("x","complete",payload)),/ACTUALS_CONFIRMATION_REQUIRED/);
 assert.throws(()=>run(s,cmd("x","complete",{...payload,actualsConfirmed:true,usage:[]})),/INVALID_USAGE/);
 assert.equal(batch(s,"b1").status,"printing");
});
test("reject unsupported data fields so no customer or invoice data is copied",()=>{
 const s=open();assert.ok(!exportMultiBackup(s).includes("عميل تجريبي"));
 assert.throws(()=>run(s,cmd("p","allocate",{batchId:"b1",quantity:1,phone:"000"})),/INVALID_PAYLOAD/);
 assert.throws(()=>run(s,{opId:"bad",type:"__proto__",payload:{}}),/INVALID_COMMAND/);
});
test("successful restore is exact and detached; malformed history refused",()=>{
 const s=done(start(a(open(),"b1",2),"b1","j1"),"b1","j1","e1"),text=exportMultiBackup(s);
 const copy=restoreMultiBackup(text);assert.deepEqual(copy,s);assert.notEqual(copy,s);
 const duplicate={...s,revision:s.revision+1,events:[...s.events,s.events[0]]};
 assert.throws(()=>restoreMultiBackup(JSON.stringify(duplicate)),/DUPLICATE_OPERATION/);
 assert.throws(()=>restoreMultiBackup(JSON.stringify({...s,revision:3})),/INVALID_STATE/);
 assert.equal(exportMultiBackup(s),text);
});
test("bridge v1 completed migration is deterministic; does not infer delivery or edit v1",()=>{
 let s=queueOrder(createState(),order).state;s=linkAndStart(s,ref,"job-legacy").state;
 s=recordCompletion(s,ref,{eventId:"legacy-e",productionJobId:"job-legacy",costCents:500,usage:[{spoolId:"s1",centigrams:250}]}).state;
 const raw=JSON.stringify(s),m=migrateBridgeV1(s);
 assert.deepEqual(m,migrateBridgeV1(s));assert.equal(summary(m).produced,4);assert.equal(summary(m).delivered,0);
 assert.equal(summary(m).actualCostCents,500);assert.equal(JSON.stringify(s),raw);
});
test("bridge v1 completion without actual usage must be manually reconciled",()=>{
 let s=queueOrder(createState(),order).state;s=linkAndStart(s,ref,"job-legacy").state;
 s=recordCompletion(s,ref,{eventId:"legacy-e",productionJobId:"job-legacy",costCents:500,usage:[]}).state;
 assert.throws(()=>migrateBridgeV1(s),/INVALID_USAGE/);
});
test("invalid expected revision is rejected, even for a known operation",()=>{
 const initial=open(),c=cmd("op-a","allocate",{batchId:"b1",quantity:1}),n=run(initial,c);
 assert.throws(()=>applyMultiCommand(n,NaN,c),/INVALID_REVISION/);
});
