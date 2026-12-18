import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {makeStagingStore} from "../release/store.mjs";
import {createStagingServer} from "../release/server.mjs";
import {rehearsalPlan} from "../release/plan.mjs";
async function setup(t){
 const store=makeStagingStore(),tokens=Object.fromEntries(["admin","sales","production"].map(r=>[r,randomBytes(24).toString("hex")]));
 const server=createStagingServer({store,tokens});await new Promise(r=>server.listen(0,"127.0.0.1",r));
 t.after(async()=>{await new Promise(r=>server.close(r));store.close();});const base="http://127.0.0.1:"+server.address().port;
 const request=(path,role,method="GET",body,extra={})=>fetch(base+path,{method,headers:{...(role?{Authorization:"Bearer "+tokens[role]}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body)});
 return {request,base};
}
test("HTTP: private loopback app and allowlisted resources, authentication and cross-origin denial",async t=>{
 const {request}=await setup(t);
 const page=await request("/");assert.equal(page.status,200);assert.match(await page.text(),/INCIRA PRO/);assert.equal(page.headers.get("cache-control"),"no-store");assert.match(page.headers.get("content-security-policy"),/frame-ancestors 'none'/);
 for(const path of ["/app.mjs","/plan.mjs","/style.css","/audit/","/audit/audit.mjs","/integration/privacy-audit.mjs","/integration/bridge.mjs"])assert.equal((await request(path)).status,200,path);
 for(const path of ["/release/store.mjs","/.incira-staging-only/rehearsal.sqlite","/orders.html","/sw.js","/api/session"])assert.ok([401,404].includes((await request(path)).status));
 assert.equal((await request("/api/session","admin","GET",undefined,{Origin:"https://other.invalid"})).status,403);
 const r=await request("/api/session","admin");assert.deepEqual(await r.json(),{role:"admin",staging:true});
 assert.equal((await request("/api/workspaces","sales","POST",{})).status,403);
});
test("HTTP end-to-end across roles: unified order, production, stock, partial delivery and restore",async t=>{
 const {request}=await setup(t);const created=await request("/api/workspaces","admin","POST",{});assert.equal(created.status,201);let w=await created.json();const path="/api/workspaces/"+w.workspace;
 let prior;
 for(const [i,a] of rehearsalPlan.entries()){
  const before=w.version;const r=await request(path+"/commands",a.role,"POST",{expectedVersion:before,command:a.command});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));w=await r.json();
  if(i===3){prior=w;const replay=await request(path+"/commands","production","POST",{expectedVersion:before,command:a.command});assert.equal(replay.status,200);const v=await replay.json();assert.equal(v.outcome,"replay");assert.deepEqual(v.stock,prior.stock);}
  if(i===4)assert.equal(w.orders[0].status,"partially_delivered");
 }
 assert.equal(w.orders[0].delivered,4);assert.equal(w.stockMovementCount,2);
 const b=await request(path+"/backup","admin");assert.equal(b.status,200);const {backup}=await b.json();
 const recovery=await request("/api/restore","admin","POST",{backup});assert.equal(recovery.status,201);const copy=await recovery.json();assert.notEqual(copy.workspace,w.workspace);assert.deepEqual(copy.stock,w.stock);assert.deepEqual(copy.orders,w.orders);
 const original=await (await request(path,"admin")).json();assert.deepEqual(original.stock,w.stock);assert.equal(original.version,w.version);
});
test("HTTP malformed bodies and stale requests rejected without state change",async t=>{
 const {request,base}=await setup(t);const w=await (await request("/api/workspaces","admin","POST",{})).json();const path="/api/workspaces/"+w.workspace+"/commands";
 const r=await request(path,"sales","POST",{expectedVersion:0,command:rehearsalPlan[0].command});assert.equal(r.status,200);
 const bad=await request(path,"sales","POST",{expectedVersion:0,command:rehearsalPlan[1].command});assert.equal(bad.status,409);assert.equal((await bad.json()).error,"STALE_REVISION");
 const unauthorized=await request(path,null,"POST",{});assert.equal(unauthorized.status,401);
 const malformed=await request(path,"sales","POST",{},{"Content-Type":"text/plain"});assert.equal(malformed.status,400);
 const invalid=await request("/api/restore","admin","POST",{backup:'{"version":2,"orders":[]}'});assert.equal(invalid.status,400);
 assert.equal((await (await request("/api/workspaces/"+w.workspace,"sales")).json()).version,1);
});
