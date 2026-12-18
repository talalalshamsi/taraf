import {createState, exportBackup, restoreBackup} from "../integration/bridge.mjs";
import {stageOrder,stageLink,stageCompletion} from "../integration/adapters.mjs";
import {salesDemo,productionDemo,confirmedDemo,DEMO_REF,DEMO_JOB} from "../integration/demo-fixtures.mjs";
let state=createState(), backup=null;
const el=id=>document.getElementById(id);
const statusLabels={queued:"بانتظار الربط",printing:"مرتبط بالإنتاج",completed:"تم تسجيل الإنجاز",cancelled:"ملغى"};
const notice=t=>{el("event").textContent=t;};
function render(){
  const t=state.tickets[0], complete=t?.status==="completed";
  el("count").textContent=String(state.tickets.length);
  el("revision").textContent=String(state.revision);
  el("status").textContent=t?statusLabels[t.status]:"غير مربوط";
  el("actualCost").textContent=complete?`${(t.completion.costCents/100).toFixed(2)} د.إ`:"—";
  el("actualUsage").textContent=complete?`${(t.completion.usage.reduce((n,u)=>n+u.centigrams,0)/100).toFixed(2)} غ`:"—";
  el("queue").disabled=!!t;
  el("link").disabled=t?.status!=="queued";
  el("confirm").disabled=t?.status!=="printing";
  if(el("confirm").disabled)el("confirm").checked=false;
  el("finish").disabled=t?.status!=="printing"||!el("confirm").checked;
  el("replay").disabled=!complete;
  el("restore").disabled=backup===null;
}
function run(action,message){
  try{const r=action();state=r.state;notice(r.outcome==="replay"?"تم منع إنشاء سجل مكرر.":message);}
  catch{notice("تعذر تنفيذ الخطوة؛ لم تتغير حالة الربط.");}
  render();
}
el("queue").addEventListener("click",()=>run(()=>stageOrder(state,salesDemo,DEMO_REF),"تم تسجيل طلب إنتاج واحد."));
el("link").addEventListener("click",()=>run(()=>stageLink(state,productionDemo,DEMO_REF,DEMO_JOB),"تم ربط مهمة الإنتاج التجريبية."));
el("confirm").addEventListener("change",render);
el("finish").addEventListener("click",()=>{
  if(!el("confirm").checked)return;
  run(()=>stageCompletion(state,productionDemo,DEMO_REF,confirmedDemo),"تم تسجيل التكلفة والاستهلاك المؤكدين دون خصم المخزون مرة ثانية.");
});
el("replay").addEventListener("click",()=>run(()=>stageCompletion(state,productionDemo,DEMO_REF,confirmedDemo),""));
el("backup").addEventListener("click",()=>{backup=exportBackup(state);notice("تم حفظ نسخة مؤقتة في الذاكرة.");render();});
el("restore").addEventListener("click",()=>{try{state=restoreBackup(backup);notice("تمت استعادة سجل الربط التجريبي.");}catch{notice("النسخة غير صالحة؛ لم تتغير الحالة.");}render();});
el("reset").addEventListener("click",()=>{state=createState();el("confirm").checked=false;notice("بدأت تجربة جديدة؛ النسخة المؤقتة محفوظة.");render();});
render();
