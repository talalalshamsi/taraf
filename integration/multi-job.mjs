// Phase 3A: pure, event-sourced staging contract. No live storage, stock or invoices.
import {queueOrder,createState,validateState} from "./bridge.mjs";
const MAX_EVENTS=12000, MAX_BACKUP=12_000_000;
const ID=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;
const REF=/^(?:LOC-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|WEB-[A-Za-z0-9_-]{1,76})$/;
const fail=code=>{throw new Error(code);};
const id=x=>typeof x==="string"&&ID.test(x);
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(o,ks)=>obj(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
function date(x){if(typeof x!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(x))return false;const t=Date.parse(x+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===x;}
const money=x=>int(x,0,1_000_000_000), qty=x=>int(x,1,1_000_000);
const source=x=>typeof x==="string"&&REF.test(x);
function usage(xs){
  if(!Array.isArray(xs)||!xs.length||xs.length>1000)fail("INVALID_USAGE");
  const seen=new Set();
  return xs.map(x=>{
    if(!exact(x,["spoolId","centigrams"])||!id(x.spoolId)||!int(x.centigrams,1,10_000_000)||seen.has(x.spoolId))fail("INVALID_USAGE");
    seen.add(x.spoolId);return {spoolId:x.spoolId,centigrams:x.centigrams};
  }).sort((a,b)=>a.spoolId<b.spoolId?-1:a.spoolId>b.spoolId?1:0);
}
const specs={
  open:["sourceRef","quantity","dueDate"],
  allocate:["sourceRef","batchId","quantity"],
  start:["sourceRef","batchId","productionJobId"],
  complete:["sourceRef","batchId","productionJobId","eventId","costCents","usage","actualsConfirmed"],
  deliver:["sourceRef","batchId","deliveryId","quantity"],
  cancel:["sourceRef","batchId"]
};
function canonical(command){
  if(!exact(command,["opId","type","payload"])||!id(command.opId)||typeof command.type!=="string"||!Object.hasOwn(specs,command.type))fail("INVALID_COMMAND");
  const p=command.payload,k=specs[command.type];
  if(!exact(p,k)||!source(p.sourceRef))fail("INVALID_PAYLOAD");
  const n={};for(const key of k)n[key]=p[key];
  if("batchId" in n&&!id(n.batchId))fail("INVALID_BATCH_ID");
  if("quantity" in n&&!qty(n.quantity))fail("INVALID_QUANTITY");
  if("dueDate" in n&&!date(n.dueDate))fail("INVALID_DATE");
  if("productionJobId" in n&&!id(n.productionJobId))fail("INVALID_JOB_ID");
  if("eventId" in n&&!id(n.eventId))fail("INVALID_EVENT_ID");
  if("deliveryId" in n&&!id(n.deliveryId))fail("INVALID_DELIVERY_ID");
  if(command.type==="complete"){
    if(!money(n.costCents)||n.actualsConfirmed!==true)fail("ACTUALS_CONFIRMATION_REQUIRED");
    n.usage=usage(n.usage);
  }
  return {opId:command.opId,type:command.type,payload:n};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function model(){return {orders:new Map(),batches:new Set(),jobs:new Set(),events:new Set(),deliveries:new Set(),ops:new Map()};}
function reduce(m,c){
  const p=c.payload;
  if(m.ops.has(c.opId))fail("DUPLICATE_OPERATION_IN_HISTORY");
  const o=m.orders.get(p.sourceRef);
  if(c.type==="open"){
    if(o)fail("SOURCE_ALREADY_OPEN");
    m.orders.set(p.sourceRef,{sourceRef:p.sourceRef,quantity:p.quantity,dueDate:p.dueDate,batches:[]});
  } else {
    if(!o)fail("SOURCE_NOT_FOUND");
    if(c.type==="allocate"){
      if(m.batches.has(p.batchId))fail("DUPLICATE_BATCH");
      const used=o.batches.filter(b=>b.status!=="cancelled").reduce((s,b)=>s+b.quantity,0);
      if(used+p.quantity>o.quantity)fail("OVER_ALLOCATION");
      m.batches.add(p.batchId);
      o.batches.push({batchId:p.batchId,quantity:p.quantity,status:"queued",productionJobId:null,completion:null,deliveries:[]});
    } else {
      const b=o.batches.find(b=>b.batchId===p.batchId);
      if(!b)fail("BATCH_NOT_FOUND");
      if(c.type==="start"){
        if(b.status!=="queued")fail("INVALID_TRANSITION");
        if(m.jobs.has(p.productionJobId))fail("DUPLICATE_PRODUCTION_JOB");
        m.jobs.add(p.productionJobId);b.productionJobId=p.productionJobId;b.status="printing";
      } else if(c.type==="complete"){
        if(b.status!=="printing"||b.productionJobId!==p.productionJobId)fail("INVALID_TRANSITION");
        if(m.events.has(p.eventId))fail("DUPLICATE_COMPLETION_EVENT");
        m.events.add(p.eventId);b.status="completed";
        b.completion={eventId:p.eventId,costCents:p.costCents,usage:p.usage};
      } else if(c.type==="deliver"){
        if(b.status!=="completed")fail("NOT_PRODUCED");
        if(m.deliveries.has(p.deliveryId))fail("DUPLICATE_DELIVERY");
        const delivered=b.deliveries.reduce((s,d)=>s+d.quantity,0);
        if(delivered+p.quantity>b.quantity)fail("OVER_DELIVERY");
        m.deliveries.add(p.deliveryId);b.deliveries.push({deliveryId:p.deliveryId,quantity:p.quantity});
      } else if(c.type==="cancel"){
        if(b.status!=="queued")fail("RECONCILIATION_REQUIRED");
        b.status="cancelled";
      }
    }
  }
  m.ops.set(c.opId,c);
}
export function createMultiState(){return {schemaVersion:2,revision:0,events:[]};}
function replay(state){
  if(!exact(state,["schemaVersion","revision","events"])||state.schemaVersion!==2||
     !Array.isArray(state.events)||state.events.length>MAX_EVENTS||state.revision!==state.events.length)fail("INVALID_STATE");
  const m=model(), events=[];
  for(const raw of state.events){const c=canonical(raw);reduce(m,c);events.push(c);}
  return {state:{schemaVersion:2,revision:events.length,events},m};
}
// Compare-and-swap contract: a stale distinct operation must be retried/reviewed
// against the new revision. A byte-equivalent normalized retry is a no-op.
export function applyMultiCommand(state,expectedRevision,command){
  if(!int(expectedRevision,0,MAX_EVENTS))fail("INVALID_REVISION");
  const r=replay(state),c=canonical(command),prior=r.m.ops.get(c.opId);
  if(prior){if(!same(prior,c))fail("OPERATION_CONFLICT");return {state:r.state,outcome:"replay"};}
  if(expectedRevision!==r.state.revision)fail("STALE_REVISION");
  if(r.state.revision>=MAX_EVENTS)fail("CAPACITY_LIMIT");
  reduce(r.m,c);const next={schemaVersion:2,revision:r.state.revision+1,events:[...r.state.events,c]};
  if(JSON.stringify(next).length>MAX_BACKUP)fail("CAPACITY_LIMIT");
  return {state:next,outcome:"applied"};
}
// Accepts only eligible sales records; does not copy customer/payment/invoice data.
export function openSalesOrder(state,expectedRevision,order,opId){
  const t=queueOrder(createState(),order).ticket;
  return applyMultiCommand(state,expectedRevision,{opId,type:"open",payload:{sourceRef:t.sourceRef,quantity:t.quantity,dueDate:t.dueDate}});
}
export function summarizeMulti(state){
  const {m}=replay(state);
  const orders=[...m.orders.values()].map(o=>{
    const noncancel=o.batches.filter(b=>b.status!=="cancelled"), completed=noncancel.filter(b=>b.status==="completed");
    const allocated=noncancel.reduce((s,b)=>s+b.quantity,0), produced=completed.reduce((s,b)=>s+b.quantity,0);
    const delivered=completed.reduce((s,b)=>s+b.deliveries.reduce((n,d)=>n+d.quantity,0),0);
    const actualCostCents=completed.reduce((s,b)=>s+b.completion.costCents,0), u=new Map();
    for(const b of completed)for(const x of b.completion.usage)u.set(x.spoolId,(u.get(x.spoolId)||0)+x.centigrams);
    return {...o,allocated,produced,delivered,remainingToPlan:o.quantity-allocated,remainingToDeliver:o.quantity-delivered,
      actualCostCents,actualUsage:[...u].map(([spoolId,centigrams])=>({spoolId,centigrams})),
      status:delivered===o.quantity?"delivered":delivered>0?"partially_delivered":produced===o.quantity?"ready":allocated>0?"in_progress":"unallocated"};
  });
  return {revision:state.revision,orders};
}
export function exportMultiBackup(state){const text=JSON.stringify(replay(state).state);if(text.length>MAX_BACKUP)fail("CAPACITY_LIMIT");return text;}
export function restoreMultiBackup(text){
  if(typeof text!=="string"||text.length>MAX_BACKUP)fail("INVALID_BACKUP");
  let s;try{s=JSON.parse(text);}catch{fail("INVALID_BACKUP");}
  return replay(s).state;
}
// Deterministic, detached migration of the *synthetic bridge* v1 only, not real
// app exports. Never infer sales delivery from production job completion.
export function migrateBridgeV1(v1){
  const old=validateState(v1);let state=createMultiState();
  const add=(opId,type,payload)=>{state=applyMultiCommand(state,state.revision,{opId,type,payload}).state;};
  old.tickets.forEach((t,i)=>{
    const b="legacy-batch-"+i,p={sourceRef:t.sourceRef,batchId:b};
    add("legacy-open-"+i,"open",{sourceRef:t.sourceRef,quantity:t.quantity,dueDate:t.dueDate});
    add("legacy-allocate-"+i,"allocate",{...p,quantity:t.quantity});
    if(t.status==="cancelled")add("legacy-cancel-"+i,"cancel",p);
    if(t.status==="printing"||t.status==="completed")add("legacy-start-"+i,"start",{...p,productionJobId:t.productionJobId});
    if(t.status==="completed")add("legacy-complete-"+i,"complete",{...p,productionJobId:t.productionJobId,
      eventId:t.completion.eventId,costCents:t.completion.costCents,usage:t.completion.usage,actualsConfirmed:true});
  });
  return state;
}
