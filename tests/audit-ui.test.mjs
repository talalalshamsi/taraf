import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {salesDemo,productionDemo} from "../integration/demo-fixtures.mjs";
const markup=readFileSync(new URL("../audit/index.html",import.meta.url),"utf8");
const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
class E{
 constructor(){this.textContent="";this.disabled=false;this.hidden=false;this.files=[];this.value="";this.handlers={};}
 addEventListener(t,f){this.handlers[t]=f;}
 fire(t){return this.handlers[t]?.();}
}
const file=x=>{const text=JSON.stringify(x);return {size:text.length,text:async()=>text};};
test("audit screen controller with mock files: local summary, no PII, reset, size rejection",async()=>{
 const es=new Map(ids.map(id=>[id,new E()])),e=id=>es.get(id);
 assert.equal(new Set(ids).size,ids.length);
 globalThis.document={getElementById:e};
 try{
   await import("../audit/audit.mjs");assert.equal(e("audit").disabled,true);
   e("sales").files=[file(salesDemo)];e("sales").fire("change");
   e("production").files=[file(productionDemo)];e("production").fire("change");
   assert.equal(e("audit").disabled,false);
   await e("audit").fire("click");assert.equal(e("save").disabled,false);
   const r=JSON.parse(e("report").textContent);
   assert.equal(r.counts.salesOrders,1);assert.ok(!e("report").textContent.includes("عميل تجريبي"));
   e("clear").fire("click");assert.equal(e("report").hidden,true);assert.equal(e("report").textContent,"");
   e("sales").files=[{size:12_000_001,text:async()=>{throw Error("should not read");}}];
   e("sales").fire("change");await e("audit").fire("click");
   assert.equal(e("save").disabled,true);assert.match(e("notice").textContent,/تعذر الفحص/);
 } finally {delete globalThis.document;}
});
