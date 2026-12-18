// Fixed fictional rehearsal actions. No live records or credentials.
const ref="LOC-4b514a7b-1a18-4b75-9f89-12f804eb8b45";
const c=(opId,type,payload)=>({opId,type,payload:{sourceRef:ref,...payload}});
const action=(label,role,command,available)=>({label,role,command,available});
const batch=(s,id)=>s.orders[0]?.batches.find(b=>b.batchId===id);
export const rehearsalPlan=[
 action("فتح الطلب التجريبي","sales",c("open-1","open",{quantity:4,dueDate:"2027-01-10"}),s=>!s.orders.length),
 ...["A","B"].flatMap((x,i)=>{
 const b="batch-"+x,j="demo-job-"+x,spool="demo-pla-"+x.toLowerCase();
 return [
 action("تخصيص دفعة "+x,"sales",c("allocate-"+x,"allocate",{batchId:b,quantity:2}),s=>s.orders[0]?.remainingToPlan>=2&&!batch(s,b)),
 action("بدء طباعة "+x,"production",c("start-"+x,"start",{batchId:b,productionJobId:j}),s=>batch(s,b)?.status==="queued"),
 action("تأكيد إكمال "+x+" وخصم "+(i?18:16)+" غراماً","production",c("complete-"+x,"complete",{batchId:b,productionJobId:j,eventId:"demo-event-"+x,costCents:i?1500:1400,usage:[{spoolId:spool,centigrams:i?1800:1600}],actualsConfirmed:true}),s=>batch(s,b)?.status==="printing"),
 ...[1,2].map(n=>action("تسليم قطعة "+n+" من "+x,"sales",c("deliver-"+x+"-"+n,"deliver",{batchId:b,deliveryId:"demo-delivery-"+x+"-"+n,quantity:1}),s=>batch(s,b)?.status==="completed"&&batch(s,b).deliveries.length===n-1))
 ];
 })];
export function availableActions(snapshot,role){return rehearsalPlan.filter(a=>(role==="admin"||role===a.role)&&a.available(snapshot));}

// Browser-side allowlist: only complete, exact synthetic rehearsal records
// may be transmitted to the local restore endpoint. Never forward a real export.
export function validateRehearsalFile(text){
 const fail=()=>{throw Error("INVALID_REHEARSAL_FILE");};
 if(typeof text!=="string"||text.length>100_000)fail();
 let b;try{b=JSON.parse(text);}catch{fail();}
 const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 if(!exact(b,["kind","version","state","stock"])||b.kind!=="INCIRA_SYNTHETIC_WORKSPACE"||b.version!==1||!exact(b.state,["schemaVersion","revision","events"])||b.state.schemaVersion!==2||!Array.isArray(b.state.events)||b.state.revision!==b.state.events.length||b.state.events.length>rehearsalPlan.length)fail();
 const seen=new Set(),events=[],balances={"demo-pla-a":100000,"demo-pla-b":60000};
 for(const e of b.state.events){
   const known=rehearsalPlan.find(a=>a.command.opId===e?.opId)?.command;
   if(!known||seen.has(e.opId)||JSON.stringify(e)!==JSON.stringify(known))fail();
   seen.add(e.opId);events.push(known);
   if(known.type==="complete")for(const u of known.payload.usage)balances[u.spoolId]-=u.centigrams;
 }
 const stock=Object.entries(balances).map(([spoolId,centigrams])=>({spoolId,centigrams}));
 if(JSON.stringify(b.stock)!==JSON.stringify(stock))fail();
 // Return only reconstructed, known non-sensitive data; server replays and checks transitions independently.
 return JSON.stringify({kind:"INCIRA_SYNTHETIC_WORKSPACE",version:1,state:{schemaVersion:2,revision:events.length,events},stock});
}
