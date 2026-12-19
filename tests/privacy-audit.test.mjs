import test from "node:test";
import assert from "node:assert/strict";
import {privacyAudit} from "../integration/privacy-audit.mjs";
import {salesDemo,productionDemo} from "../integration/demo-fixtures.mjs";
const j=JSON.stringify, run=(s,p)=>privacyAudit(j(s),j(p));
const codes=r=>r.findings.map(f=>f.code);
test("synthetic audit reveals counts and fixed findings only; never returns customer or identifiers",()=>{
 const r=run(salesDemo,productionDemo), text=j(r);
 assert.equal(r.status,"REVIEW_REQUIRED");
 assert.equal(r.counts.salesOrders,1);assert.equal(r.counts.productionJobs,1);
 for(const value of ["عميل تجريبي","000000000","demo-sales-001","demo-production-001","demo-pla-a","16000","LOC-4b514a7b"]) assert.ok(!text.includes(value));
 assert.ok(codes(r).includes("INCIRA_CENTRAL_INVOICE_NUMBERING_NOT_VERIFIED"));
});
test("source records never change",()=>{
 const s=structuredClone(salesDemo),p=structuredClone(productionDemo),raw=j([s,p]);
 run(s,p);assert.equal(j([s,p]),raw);
});
test("unknown schemas block release",()=>{
 const r=run({...salesDemo,version:99},{...productionDemo,v:8});
 assert.equal(r.status,"BLOCKED");assert.ok(codes(r).includes("SALES_SCHEMA_UNSUPPORTED"));assert.ok(codes(r).includes("PRODUCTION_SCHEMA_UNSUPPORTED"));
});
test("same order ID and same stable ref are both counted",()=>{
 const s=structuredClone(salesDemo);s.orders.push({...s.orders[0]});
 const r=run(s,productionDemo);assert.equal(r.status,"BLOCKED");
 assert.ok(codes(r).includes("SALES_ID_DUPLICATE"));assert.ok(codes(r).includes("SALES_STABLE_REF_DUPLICATE"));
});
test("invalid local serial reference blocks audit",()=>{
 const s=structuredClone(salesDemo);s.orders[0].serialKey="";
 assert.ok(codes(run(s,productionDemo)).includes("SALES_STABLE_REF_INVALID"));
});
test("duplicate movement and invoice number are counted, not revealed",()=>{
 const p=structuredClone(productionDemo);p.log.push({...p.log[0]});
 p.invs=[{id:"d1",no:"PRIVATE-INV-01"},{id:"d2",no:"PRIVATE-INV-01"}];
 const r=run(salesDemo,p);assert.equal(r.status,"BLOCKED");
 assert.ok(codes(r).includes("PRODUCTION_MOVEMENT_ID_DUPLICATE"));
 assert.ok(codes(r).includes("PRODUCTION_DOCUMENT_NUMBER_DUPLICATE"));
 assert.ok(!j(r).includes("PRIVATE-INV-01"));
});
test("overlapping and unmapped spools counted without assuming a match",()=>{
 const s=structuredClone(salesDemo);
 s.stock.spools=[{id:"demo-pla-a"},{id:"sales-only-sensitive-id"}];
 const r=run(s,productionDemo);assert.equal(r.counts.exactSharedSpoolIDs,1);
 assert.equal(r.counts.salesOnlySpoolIDs,1);
 assert.ok(codes(r).includes("SHARED_SPOOL_IDS_REQUIRE_RECONCILIATION"));
 assert.ok(!j(r).includes("sales-only-sensitive-id"));
});
test("invalid negative/oversized balances not silently accepted",()=>{
 const p=structuredClone(productionDemo);p.spools[0].left=-1;
 assert.ok(codes(run(salesDemo,p)).includes("PRODUCTION_INVALID_BALANCES"));
 p.spools[0].left=1001;
 assert.equal(run(salesDemo,p).status,"BLOCKED");
});
test("unsupported currencies require review",()=>{
 const p=structuredClone(productionDemo);p.jobs[0].R.cur="USD";
 assert.ok(codes(run(salesDemo,p)).includes("PRODUCTION_NON_AED_OR_UNKNOWN_CURRENCY"));
});
test("oversized and malformed text fail without echoing input",()=>{
 const r=privacyAudit("secret customer bad json"," ".repeat(12_000_001));
 assert.equal(r.status,"BLOCKED");assert.deepEqual(codes(r),["SALES_INVALID_JSON","PRODUCTION_INVALID_SIZE"]);
 assert.ok(!j(r).includes("secret customer"));
});
test("missing arrays are blockers rather than empty successful records",()=>{
 const r=run({...salesDemo,orders:null},{...productionDemo,spools:null});
 assert.equal(r.status,"BLOCKED");assert.ok(codes(r).includes("MISSING_OR_OVERSIZE_salesOrders"));
 assert.ok(codes(r).includes("MISSING_OR_OVERSIZE_productionSpools"));
});
