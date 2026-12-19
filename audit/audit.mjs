import {privacyAudit} from "../integration/privacy-audit.mjs";
const $=id=>document.getElementById(id), MAX_BYTES=12_000_000;
let report=null,generation=0,busy=false;
function render(){
 $("audit").disabled=busy||!$("sales").files?.length||!$("production").files?.length;
 $("save").disabled=!report;
 $("report").hidden=!report;
 $("report").textContent=report?JSON.stringify(report,null,2):"";
}
function clearResult(){generation++;busy=false;report=null;$("notice").textContent="اختر الملفين للفحص المحلي.";render();}
for(const id of ["sales","production"]) $(id).addEventListener("change",clearResult);
$("audit").addEventListener("click",async()=>{
 const s=$("sales").files?.[0],p=$("production").files?.[0];
 if(!s||!p||busy)return;
 const stamp=++generation;busy=true;report=null;$("notice").textContent="جاري الفحص المحلي…";render();
 try{
   if(s.size>MAX_BYTES||p.size>MAX_BYTES)throw Error("size");
   const [sales,production]=await Promise.all([s.text(),p.text()]);
   if(stamp!==generation)return;
   report=privacyAudit(sales,production);
   $("notice").textContent=report.status==="BLOCKED"?"توجد عوائق يجب حلها.":"اكتمل الفحص الأولي؛ يلزم تدقيق معزول قبل أي دمج.";
 }catch{if(stamp===generation)$("notice").textContent="تعذر الفحص: ملف غير قابل للقراءة أو أكبر من 12 ميغابايت.";}
 finally{if(stamp===generation){busy=false;render();}}
});
$("clear").addEventListener("click",()=>{$("sales").value="";$("production").value="";clearResult();});
$("save").addEventListener("click",()=>{
 if(!report)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="INCIRA-audit-summary.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
});
render();
