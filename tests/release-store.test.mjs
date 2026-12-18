import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {makeStagingStore} from "../release/store.mjs";
import {rehearsalPlan,availableActions} from "../release/plan.mjs";
const commands=rehearsalPlan.map(a=>a.command);
const role=i=>rehearsalPlan[i].role;
function setup(t){const s=makeStagingStore();t.after(()=>s.close());return {s,w:s.createWorkspace("admin")};}
function go(s,w,i){return s.execute(role(i),w.workspace,w.version,commands[i]);}
function until(s,w,n){for(let i=0;i<n;i++)w=go(s,w,i);return w;}
test("real SQLite transaction: complete unified workflow, partial delivery, correct balances and idempotency",t=>{
 const {s,w}=setup(t);let v=until(s,w,4);assert.equal(v.orders[0].produced,2);assert.equal(v.orders[0].delivered,0);
 assert.equal(v.stock[0].centigrams,98400);assert.equal(v.stockMovementCount,1);
 const replay=s.execute("production",v.workspace,3,commands[3]);assert.equal(replay.outcome,"replay");assert.equal(replay.version,v.version);assert.deepEqual(replay.stock,v.stock);
 v=go(s,v,4);assert.equal(v.orders[0].status,"partially_delivered");assert.equal(v.orders[0].delivered,1);
 for(let i=5;i<commands.length;i++)v=go(s,v,i);
 assert.equal(v.orders[0].status,"delivered");assert.equal(v.orders[0].actualCostCents,2900);assert.deepEqual(v.stock.map(x=>x.centigrams),[98400,58200]);assert.equal(v.stockMovementCount,2);assert.equal(v.sales.priceCents-v.sales.paidCents,12000);
 assert.equal(availableActions(v,"admin").length,0);
});
test("roles enforce owner action and backup policy",t=>{
 const {s,w}=setup(t);
 assert.throws(()=>s.createWorkspace("sales"),/FORBIDDEN/);assert.throws(()=>s.execute("production",w.workspace,0,commands[0]),/FORBIDDEN/);
 assert.throws(()=>s.exportWorkspace("sales",w.workspace),/FORBIDDEN/);assert.throws(()=>s.restoreWorkspace("production","{}"),/FORBIDDEN/);
 const v=until(s,w,3);assert.throws(()=>s.execute("sales",v.workspace,v.version,commands[3]),/FORBIDDEN/);assert.equal(s.read("admin",w.workspace).version,3);
});
test("insufficient stock, invalid mapping, and invalid actuals are atomic",t=>{
 const {s,w}=setup(t);const v=until(s,w,3),base=s.read("admin",v.workspace),c=commands[3];
 assert.throws(()=>s.execute("production",v.workspace,v.version,{...c,payload:{...c.payload,usage:[{spoolId:"demo-pla-a",centigrams:100001}]}}),/INSUFFICIENT/);
 assert.throws(()=>s.execute("production",v.workspace,v.version,{...c,payload:{...c.payload,usage:[{spoolId:"demo-pla-b",centigrams:100}]}}),/DEMO_SPOOL/);
 assert.throws(()=>s.execute("production",v.workspace,v.version,{...c,payload:{...c.payload,actualsConfirmed:false}}),/ACTUALS/);
 assert.deepEqual(s.read("admin",v.workspace),base);const ok=go(s,v,3);assert.equal(ok.stockMovementCount,1);
});
test("two separate SQLite connections: stale distinct command fails, replay succeeds, persistence across restart",t=>{
 const dir=mkdtempSync(join(tmpdir(),"incira-stage-"));const path=join(dir,"staging.sqlite");const a=makeStagingStore(path),b=makeStagingStore(path);
 let closeA=false,closeB=false;t.after(()=>{if(!closeA)a.close();if(!closeB)b.close();rmSync(dir,{recursive:true,force:true});});
 const w=a.createWorkspace("admin"),v=go(a,w,0),same=b.read("sales",v.workspace),winning=go(a,v,1);
 const second=commands[6];assert.throws(()=>b.execute("sales",same.workspace,same.version,second),/STALE_REVISION/);
 assert.equal(b.execute("sales",same.workspace,same.version,commands[1]).outcome,"replay");
 const v2=b.execute("sales",same.workspace,winning.version,second);assert.equal(v2.orders[0].allocated,4);
 a.close();closeA=true;b.close();closeB=true;const fresh=makeStagingStore(path);try{const {outcome,...clean}=v2;assert.deepEqual(fresh.read("admin",w.workspace),clean);}finally{fresh.close();}
});
test("restore reconstructs ledger in a new workspace; corrupt backup leaves all originals unchanged",t=>{
 const {s,w}=setup(t),v=until(s,w,5),before=s.read("admin",v.workspace),raw=s.exportWorkspace("admin",v.workspace);
 const clean=s.restoreWorkspace("admin",raw);assert.notEqual(clean.workspace,v.workspace);assert.deepEqual(clean.stock,v.stock);assert.deepEqual(clean.orders,v.orders);assert.equal(clean.stockMovementCount,1);
 const b=JSON.parse(raw);b.stock[0].centigrams++;
 assert.throws(()=>s.restoreWorkspace("admin",JSON.stringify(b)),/INVALID_BACKUP_STOCK/);
 for(const file of ["{}",'{"version":2,"orders":[]}','{"kind":"INCIRA_SYNTHETIC_WORKSPACE","version":1,"state":{},"stock":[]}'])assert.throws(()=>s.restoreWorkspace("admin",file));
 assert.deepEqual(s.read("admin",v.workspace),before);assert.equal(s.exportWorkspace("admin",v.workspace),raw);
});
test("reject real order references, foreign jobs and extra sensitive fields",t=>{
 const {s,w}=setup(t);let c=commands[0];assert.throws(()=>s.execute("sales",w.workspace,0,{...c,payload:{...c.payload,sourceRef:"WEB-real"}}),/SYNTHETIC_ONLY/);
 assert.throws(()=>s.execute("sales",w.workspace,0,{...c,payload:{...c.payload,phone:"1234"}}),/INVALID_PAYLOAD/);
 const v=until(s,w,2);c=commands[2];assert.throws(()=>s.execute("production",v.workspace,v.version,{...c,payload:{...c.payload,productionJobId:"real-job"}}),/DEMO_JOB/);
});
test("same operation ID with different content does not modify storage",t=>{
 const {s,w}=setup(t),v=until(s,w,2),c=commands[1];
 assert.throws(()=>s.execute("sales",v.workspace,v.version,{...c,payload:{...c.payload,quantity:1}}),/OPERATION_CONFLICT/);
 assert.equal(s.read("admin",v.workspace).version,2);
});
test("browser file guard accepts only reconstructed exact demo records; rejects real data before network",async t=>{
 const {validateRehearsalFile}=await import("../release/plan.mjs");
 const {s,w}=setup(t),v=until(s,w,commands.length),raw=s.exportWorkspace("admin",v.workspace);
 const safe=validateRehearsalFile(raw);assert.equal(safe,raw);
 assert.deepEqual(s.restoreWorkspace("admin",safe).orders,v.orders);
 const b=JSON.parse(raw);b.state.events[0].payload.phone="SECRET";assert.throws(()=>validateRehearsalFile(JSON.stringify(b)),/INVALID_REHEARSAL_FILE/);
 assert.throws(()=>validateRehearsalFile('{"version":2,"orders":[{"phone":"SECRET"}]}'),/INVALID_REHEARSAL_FILE/);
 const wrong=JSON.parse(raw);wrong.stock[1].centigrams++;assert.throws(()=>validateRehearsalFile(JSON.stringify(wrong)),/INVALID_REHEARSAL_FILE/);
 assert.throws(()=>validateRehearsalFile(" ".repeat(100001)),/INVALID_REHEARSAL_FILE/);
});
