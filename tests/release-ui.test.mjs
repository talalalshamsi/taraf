import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {makeStagingStore} from "../release/store.mjs";
import {createStagingServer} from "../release/server.mjs";
import {rehearsalPlan} from "../release/plan.mjs";
const html=readFileSync(new URL("../release/public/index.html",import.meta.url),"utf8");
class Element{
 constructor(){this.hidden=false;this.disabled=false;this.textContent="";this.value="";this.className="";this.files=[];this.children=[];this.listeners={};}
 addEventListener(type,fn){this.listeners[type]=fn;}
 append(...children){this.children.push(...children);}
 replaceChildren(){this.children=[];}
 async click(){if(!this.disabled)await this.listeners.click?.();}
 change(){this.listeners.change?.();}
}
test("dashboard controller with DOM stub and real HTTP/SQLite: login, workflow, replay, local file import and logout",async t=>{
 const s=makeStagingStore(),tokens=Object.fromEntries(["admin","sales","production"].map(r=>[r,randomBytes(24).toString("hex")]));
 const server=createStagingServer({store:s,tokens});await new Promise(r=>server.listen(0,"127.0.0.1",r));t.after(async()=>{await new Promise(r=>server.close(r));s.close();});
 const origin="http://127.0.0.1:"+server.address().port,ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 const elements=new Map(ids.map(id=>[id,new Element()])),el=id=>{assert.ok(elements.has(id),id);return elements.get(id);};
 const nativeFetch=globalThis.fetch;let networkCalls=0;
 globalThis.document={getElementById:el,createElement:()=>new Element()};globalThis.window={confirm:()=>true};
 globalThis.fetch=(url,opt)=>{networkCalls++;return nativeFetch(origin+url,opt);};
 try{
 await import("../release/public/app.mjs");assert.equal(el("dashboard").hidden,true);
 el("token").value=tokens.admin;await el("login").click();assert.equal(el("token").value,"");assert.equal(el("workspace-controls").hidden,false);
 await el("create").click();const original=el("workspace").value;assert.equal(el("dashboard").hidden,false);
 for(const [i,a] of rehearsalPlan.entries()){
   const parent=el(a.role==="sales"?"sales-actions":"production-actions"),button=parent.children.find(x=>x.textContent===a.label);
   assert.ok(button,a.label);await button.click();
   if(i===3){await el("replay").click();assert.match(el("notice").textContent,/نجح منع التكرار/);assert.match(el("movements").textContent,/1$/);}
   if(i===4)assert.equal(el("status").textContent,"تسليم جزئي");
 }
 assert.equal(el("delivered").textContent,4);assert.equal(el("cost").textContent,"29.00 د.إ");assert.match(el("movements").textContent,/2$/);
 const raw=s.exportWorkspace("admin",original);
 // Real export never sent via restore endpoint.
 el("backup-file").files=[{size:30,text:async()=>'{"version":2,"orders":[]}'}];el("backup-file").change();
 const before=networkCalls;await el("import-backup").click();assert.equal(networkCalls,before);assert.match(el("notice").textContent,/لم يُرسل/);
 el("backup-file").files=[{size:raw.length,text:async()=>raw}];el("backup-file").change();await el("import-backup").click();assert.notEqual(el("workspace").value,original);assert.equal(el("delivered").textContent,4);assert.equal(s.read("admin",original).stockMovementCount,2);
 await el("logout").click();assert.equal(el("dashboard").hidden,true);assert.equal(el("session").hidden,false);
 }finally{globalThis.fetch=nativeFetch;delete globalThis.document;delete globalThis.window;}
});
