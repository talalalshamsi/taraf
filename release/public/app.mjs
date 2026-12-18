import {availableActions,validateRehearsalFile} from "../plan.mjs";
const $=id=>document.getElementById(id);
let token="",role="",current=null,last=null,backup=null,busy=false;
const status={delivered:"تم التسليم",partially_delivered:"تسليم جزئي",ready:"جاهز للتسليم",in_progress:"قيد التنفيذ",unallocated:"غير مخصص",queued:"بانتظار الطباعة",printing:"قيد الطباعة",completed:"اكتمل الإنتاج",cancelled:"ملغاة"};
const show=(id,t)=>{$(id).textContent=t;};
const money=n=>(n/100).toFixed(2)+" د.إ",grams=n=>(n/100).toFixed(2)+" غ";
const alerts={INVALID_REHEARSAL_FILE:"هذا الملف ليس نسخة مختبر معتمدة؛ لم يُرسل إلى الخادم.",STALE_REVISION:"تم تعديل المساحة في جلسة أخرى. حدّث المساحة أولاً.",UNAUTHORIZED:"رمز الدخول غير صحيح.",FORBIDDEN:"هذه العملية غير متاحة لصلاحيتك.",WORKSPACE_NOT_FOUND:"المساحة غير موجودة.",INSUFFICIENT_OR_UNMAPPED_STOCK:"المخزون غير كافٍ؛ لم تُحفظ العملية.",STAGING_OPERATION_FAILED:"تعذرت العملية. حدّث المساحة قبل إعادة المحاولة."};
const msg=s=>show("notice",s);
async function api(path,method="GET",body){
 const opt={method,headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit"};
 if(body!==undefined){opt.headers["Content-Type"]="application/json";opt.body=JSON.stringify(body);}
 const r=await fetch("/api/"+path,opt);const j=await r.json();
 if(!r.ok)throw Error(j.error||"STAGING_OPERATION_FAILED");return j;
}
function item(container,label,value){const line=document.createElement("div");line.className="item";const a=document.createElement("span"),b=document.createElement("strong");a.textContent=label;b.textContent=value;line.append(a,b);container.append(line);}
function render(){
 $("session").hidden=!!role;$("workspace-controls").hidden=!role;$("dashboard").hidden=!current;
 $("create").disabled=busy||role!=="admin";$("load").disabled=busy;$("login").disabled=busy;$("logout").disabled=busy;
 show("role",{admin:"مدير المختبر",sales:"المبيعات",production:"الإنتاج"}[role]||"");
 if(!current)return;
 const o=current.orders[0],s=current.sales;show("status",o?status[o.status]:"لم يُفتح الطلب");
 show("price",money(s.priceCents));show("paid",money(s.paidCents));show("balance",money(s.priceCents-s.paidCents));show("qty",s.quantity);show("produced",o?.produced??0);show("delivered",o?.delivered??0);
 show("cost",money(o?.actualCostCents??0));show("usage",grams(o?.actualUsage.reduce((n,u)=>n+u.centigrams,0)??0));
 $("batches").replaceChildren();$("stock").replaceChildren();
 for(const b of o?.batches??[])item($("batches"),b.batchId+" · "+b.quantity+" قطع",status[b.status]+" · سُلّم "+b.deliveries.reduce((n,d)=>n+d.quantity,0));
 for(const s of current.stock)item($("stock"),s.spoolId,grams(s.centigrams));show("movements","حركات الخصم المسجلة: "+current.stockMovementCount);show("revision","إصدار المعاملات: "+current.version);
 for(const id of ["sales-actions","production-actions"])$(id).replaceChildren();
 for(const a of availableActions(current,role)){const b=document.createElement("button");b.textContent=a.label;b.disabled=busy;b.addEventListener("click",()=>run(async()=>{
 if(a.command.type==="complete"&&!window.confirm("تأكيد الاستهلاك والتكلفة التجريبية المحددة؟"))return;
 const version=current.version;const r=await api("workspaces/"+current.workspace+"/commands","POST",{expectedVersion:version,command:a.command});
 last={command:a.command,expectedVersion:version,workspace:current.workspace};current=r;msg("تم حفظ العملية التجريبية.");
 }));$(a.role==="sales"?"sales-actions":"production-actions").append(b);}
 $("replay").disabled=busy||!last||last.workspace!==current.workspace;
 $("download").disabled=busy||role!=="admin";
 $("restore").disabled=busy||role!=="admin"||!backup;
 $("backup-file").disabled=busy||role!=="admin";$("import-backup").disabled=busy||role!=="admin"||!$("backup-file").files.length;
}
async function run(fn){if(busy)return;busy=true;render();try{await fn();}catch(e){msg(alerts[e.message]||"لم تُحفظ العملية. تحقق من المساحة ثم حاول مجدداً.");}finally{busy=false;render();}}
function enter(s){current=s;$("workspace").value=s.workspace;last=null;}
$("login").addEventListener("click",()=>run(async()=>{token=$("token").value.trim();$("token").value="";try{const session=await api("session");role=session.role;msg("تم الدخول إلى المختبر.");}catch(e){token="";throw e;}}));
$("logout").addEventListener("click",()=>{token=role="";current=last=backup=null;$("workspace").value="";$("backup-file").value="";msg("تم الخروج؛ لا تُحفظ رموز الجلسة في المتصفح.");render();});
$("create").addEventListener("click",()=>run(async()=>{enter(await api("workspaces","POST",{}));msg("أُنشئت مساحة تجريبية معزولة.");}));
$("load").addEventListener("click",()=>run(async()=>{const id=$("workspace").value.trim();if(!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(id))throw Error("WORKSPACE_NOT_FOUND");enter(await api("workspaces/"+encodeURIComponent(id)));msg("تم تحديث المساحة.");}));
$("replay").addEventListener("click",()=>run(async()=>{const {command,expectedVersion,workspace}=last;current=await api("workspaces/"+workspace+"/commands","POST",{command,expectedVersion});msg(current.outcome==="replay"?"نجح منع التكرار: لم تُخصم المواد أو تُسجل العملية مرة أخرى.":"تمت إعادة العملية.");}));
$("download").addEventListener("click",()=>run(async()=>{const data=await api("workspaces/"+current.workspace+"/backup");backup=data.backup;const url=URL.createObjectURL(new Blob([backup],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="INCIRA_SYNTHETIC_BACKUP.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);msg("تم تجهيز النسخة التجريبية للحفظ والاستعادة.");}));
$("restore").addEventListener("click",()=>run(async()=>{if(!window.confirm("استعادة النسخة إلى مساحة جديدة دون تغيير الأصل؟"))return;enter(await api("restore","POST",{backup}));msg("تمت الاستعادة في مساحة جديدة دون تغيير المساحة الأصلية.");}));
$("backup-file").addEventListener("change",render);
$("import-backup").addEventListener("click",()=>run(async()=>{
 const file=$("backup-file").files[0];
 if(!file||file.size>100_000)throw Error("INVALID_REHEARSAL_FILE");
 const checked=validateRehearsalFile(await file.text());
 if(!window.confirm("الملف يطابق بيانات المختبر فقط. استعادته في مساحة جديدة؟"))return;
 enter(await api("restore","POST",{backup:checked}));$("backup-file").value="";msg("تمت استعادة ملف المختبر في مساحة جديدة.");
}));
render();
