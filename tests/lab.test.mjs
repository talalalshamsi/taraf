import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const markup=readFileSync(new URL("../lab/index.html",import.meta.url),"utf8");
const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
class Element{
  constructor(){this.textContent="";this.disabled=false;this.checked=false;this.handlers={};}
  addEventListener(type,handler){this.handlers[type]=handler;}
  fire(type){if(!this.disabled)this.handlers[type]?.();}
}
test("lab markup/controller flow (DOM stub, not a browser): order, link, confirm, finish, replay, backup/reset/restore",async()=>{
  assert.equal(new Set(ids).size,ids.length);
  const elements=new Map(ids.map(id=>[id,new Element()]));
  globalThis.document={getElementById:id=>elements.get(id)};
  const e=id=>elements.get(id);
  try{
    await import("../lab/lab.mjs");
    assert.equal(e("count").textContent,"0");
    assert.equal(e("finish").disabled,true);
    e("queue").fire("click");assert.equal(e("count").textContent,"1");assert.equal(e("revision").textContent,"1");
    e("link").fire("click");assert.equal(e("revision").textContent,"2");assert.equal(e("finish").disabled,true);
    e("confirm").checked=true;e("confirm").fire("change");assert.equal(e("finish").disabled,false);
    e("finish").fire("click");assert.equal(e("actualCost").textContent,"27.50 د.إ");
    assert.equal(e("actualUsage").textContent,"33.00 غ");assert.equal(e("revision").textContent,"3");
    e("replay").fire("click");assert.equal(e("revision").textContent,"3");assert.equal(e("count").textContent,"1");
    e("backup").fire("click");e("reset").fire("click");assert.equal(e("revision").textContent,"0");
    e("restore").fire("click");assert.equal(e("revision").textContent,"3");assert.equal(e("actualCost").textContent,"27.50 د.إ");
  } finally{delete globalThis.document;}
});
