// Isolated SQLite staging storage. Never use an existing application's database.
import {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
import {createMultiState,applyMultiCommand,restoreMultiBackup,exportMultiBackup,summarizeMulti} from "../integration/multi-job.mjs";
import {salesDemo,DEMO_REF} from "../integration/demo-fixtures.mjs";

const fail=code=>{throw new Error(code);};
const id=x=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(x);
const roles={sales:new Set(["open","allocate","deliver","cancel"]),production:new Set(["start","complete"]),admin:new Set(["open","allocate","start","complete","deliver","cancel"])};
export const DEMO_STOCK=Object.freeze({"demo-pla-a":100000,"demo-pla-b":60000}); // centigrams, synthetic
const DEMO_JOBS=Object.freeze({
 "demo-job-A":{quantity:2,spool:"demo-pla-a"},
 "demo-job-B":{quantity:2,spool:"demo-pla-b"}
});
export const demoSalesSummary=Object.freeze({quantity:4,dueDate:salesDemo.orders[0].date,priceCents:salesDemo.orders[0].price,paidCents:salesDemo.orders[0].paid,currency:"AED"});
const MAX_BACKUP_BYTES=12_000_000;
function roleCheck(role,type){if(!Object.hasOwn(roles,role)||!roles[role].has(type))fail("FORBIDDEN");}
function checkDemo(command,view){
 const p=command?.payload;
 if(!p||p.sourceRef!==DEMO_REF)fail("STAGING_SYNTHETIC_ONLY");
 if(command.type==="open"&&(p.quantity!==demoSalesSummary.quantity||p.dueDate!==demoSalesSummary.dueDate))fail("STAGING_SYNTHETIC_ONLY");
 if(command.type==="start"){
   const job=Object.hasOwn(DEMO_JOBS,p.productionJobId)?DEMO_JOBS[p.productionJobId]:null;
   const batch=view.orders[0]?.batches.find(x=>x.batchId===p.batchId);
   if(!job||!batch||batch.quantity!==job.quantity)fail("DEMO_JOB_RECONCILIATION_REQUIRED");
 }
 if(command.type==="complete"){
   const job=Object.hasOwn(DEMO_JOBS,p.productionJobId)?DEMO_JOBS[p.productionJobId]:null;
   if(!job||!Array.isArray(p.usage)||!p.usage.length||p.usage.some(x=>x.spoolId!==job.spool))fail("DEMO_SPOOL_MAPPING_REQUIRED");
 }
}
export function makeStagingStore(filename=":memory:"){
 // Caller chooses a NEW isolated file; server launcher enforces a staging path.
 const db=new DatabaseSync(filename);
 db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
 if(filename!==":memory:")db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
 db.exec(`
 CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY, snapshot TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>=0));
 CREATE TABLE IF NOT EXISTS stock(workspace TEXT NOT NULL REFERENCES workspaces(id), spool TEXT NOT NULL, balance INTEGER NOT NULL CHECK(balance>=0), PRIMARY KEY(workspace,spool));
 CREATE TABLE IF NOT EXISTS movements(workspace TEXT NOT NULL REFERENCES workspaces(id), event_id TEXT NOT NULL, spool TEXT NOT NULL, centigrams INTEGER NOT NULL CHECK(centigrams>0), PRIMARY KEY(workspace,event_id,spool));
 `);
 const transaction=fn=>{db.exec("BEGIN IMMEDIATE");try{const result=fn();db.exec("COMMIT");return result;}catch(e){try{db.exec("ROLLBACK");}catch{}throw e;}};
 const rowFor=id_=>{if(!id(id_))fail("INVALID_WORKSPACE");const row=db.prepare("SELECT snapshot,version FROM workspaces WHERE id=?").get(id_);if(!row)fail("WORKSPACE_NOT_FOUND");return row;};
 const getStock=id_=>db.prepare("SELECT spool AS spoolId,balance AS centigrams FROM stock WHERE workspace=? ORDER BY spool").all(id_).map(x=>({...x}));
 function applyUsage(workspace,event){
   for(const u of event.usage){
     // If the complete command fails on ANY spool, the whole transaction rolls back.
     const changed=db.prepare("UPDATE stock SET balance=balance-? WHERE workspace=? AND spool=? AND balance>=?").run(u.centigrams,workspace,u.spoolId,u.centigrams);
     if(changed.changes!==1)fail("INSUFFICIENT_OR_UNMAPPED_STOCK");
     db.prepare("INSERT INTO movements(workspace,event_id,spool,centigrams) VALUES(?,?,?,?)").run(workspace,event.eventId,u.spoolId,u.centigrams);
   }
 }
 function snapshot(workspace){
   const row=rowFor(workspace),state=restoreMultiBackup(row.snapshot);
   return {workspace,version:row.version,...summarizeMulti(state),stock:getStock(workspace),
     stockMovementCount:db.prepare("SELECT COUNT(*) AS n FROM movements WHERE workspace=?").get(workspace).n,sales:demoSalesSummary,synthetic:true};
 }
 function createWorkspace(role,state=createMultiState()){
   if(role!=="admin")fail("FORBIDDEN");
   return transaction(()=>{
     state=restoreMultiBackup(exportMultiBackup(state));
     // Replay source validation for every restored operation, not only schema validity.
     let checked=createMultiState();
     for(const event of state.events){checkDemo(event,summarizeMulti(checked));checked=applyMultiCommand(checked,checked.revision,event).state;}
     const raw=exportMultiBackup(checked),workspace=randomUUID();
     db.prepare("INSERT INTO workspaces(id,snapshot,version) VALUES(?,?,?)").run(workspace,raw,checked.revision);
     for(const [spool,balance] of Object.entries(DEMO_STOCK))db.prepare("INSERT INTO stock(workspace,spool,balance) VALUES(?,?,?)").run(workspace,spool,balance);
     // Restored history reconstructs inventory exactly once in a NEW workspace.
     for(const event of checked.events)if(event.type==="complete")applyUsage(workspace,event.payload);
     return snapshot(workspace);
   });
 }
 function execute(role,workspace,expectedVersion,command){
   roleCheck(role,command?.type);
   if(!Number.isSafeInteger(expectedVersion)||expectedVersion<0)fail("INVALID_VERSION");
   return transaction(()=>{
     const row=rowFor(workspace),state=restoreMultiBackup(row.snapshot);
     const older=state.events.find(e=>e.opId===command?.opId);
     // Let the domain layer decide same-ID replay/conflict before validating current phase.
     if(!older)checkDemo(command,summarizeMulti(state));
     const next=applyMultiCommand(state,expectedVersion,command);
     if(next.outcome==="replay")return {outcome:"replay",...snapshot(workspace)};
     if(row.version!==expectedVersion)fail("STALE_REVISION");
     if(command.type==="complete")applyUsage(workspace,next.state.events.at(-1).payload);
     const result=db.prepare("UPDATE workspaces SET snapshot=?,version=? WHERE id=? AND version=?")
       .run(exportMultiBackup(next.state),next.state.revision,workspace,expectedVersion);
     if(result.changes!==1)fail("STALE_REVISION");
     return {outcome:"applied",...snapshot(workspace)};
   });
 }
 function exportWorkspace(role,workspace){
   if(role!=="admin")fail("FORBIDDEN");
   return transaction(()=>{const row=rowFor(workspace);
   return JSON.stringify({kind:"INCIRA_SYNTHETIC_WORKSPACE",version:1,state:JSON.parse(row.snapshot),stock:getStock(workspace)});});
 }
 function restoreWorkspace(role,text){
   if(role!=="admin")fail("FORBIDDEN");
   if(typeof text!=="string"||Buffer.byteLength(text,"utf8")>MAX_BACKUP_BYTES)fail("INVALID_BACKUP");
   let b;try{b=JSON.parse(text);}catch{fail("INVALID_BACKUP");}
   if(!b||b.kind!=="INCIRA_SYNTHETIC_WORKSPACE"||b.version!==1||!Array.isArray(b.stock)||Object.keys(b).length!==4)fail("INVALID_BACKUP");
   const state=restoreMultiBackup(JSON.stringify(b.state));
   const expected={...DEMO_STOCK};
   for(const e of state.events)if(e.type==="complete")for(const u of e.payload.usage){
     if(!Object.hasOwn(expected,u.spoolId))fail("DEMO_SPOOL_MAPPING_REQUIRED");
     expected[u.spoolId]-=u.centigrams;
     if(expected[u.spoolId]<0)fail("INVALID_BACKUP_STOCK");
   }
   const stock=Object.entries(expected).sort().map(([spoolId,centigrams])=>({spoolId,centigrams}));
   if(JSON.stringify(stock)!==JSON.stringify(b.stock))fail("INVALID_BACKUP_STOCK");
   return createWorkspace(role,state); // original stays unchanged
 }
 return {createWorkspace,read:(role,w)=>{if(!Object.hasOwn(roles,role))fail("FORBIDDEN");return transaction(()=>snapshot(w));},
   execute,exportWorkspace,restoreWorkspace,close:()=>db.close()};
}
