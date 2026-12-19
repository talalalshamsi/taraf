// Read-only local preflight. No raw record, identifier, PII, financial amount,
// customer data or source path is ever returned in the report.
import {sourceRefForOrder} from "./bridge.mjs";
const LIMIT=12_000_000;
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const key=x=>typeof x==="string"&&x.length>0&&x.length<=160;
const safeList=(o,k,max)=>Array.isArray(o?.[k])&&o[k].length<=max?o[k]:null;
const parser=text=>{
  if(typeof text!=="string"||text.length>LIMIT)return {error:"INVALID_SIZE"};
  try{const value=JSON.parse(text);return obj(value)?{value}:{error:"INVALID_JSON"};}
  catch{return {error:"INVALID_JSON"};}
};
function inspectKeys(rows,selector){
  const seen=new Set();let missing=0,duplicates=0;
  for(const row of rows){let k;try{k=selector(row);}catch{k=null;}
    if(!key(k)){missing++;continue;}
    if(seen.has(k))duplicates++;else seen.add(k);
  }
  return {seen,missing,duplicates};
}
export function privacyAudit(salesText,productionText){
  const findings=[], counts={};
  const push=(code,severity,count)=>{if(count>0)findings.push({code,severity,count});};
  const s=parser(salesText),p=parser(productionText);
  if(s.error)push("SALES_"+s.error,"block",1);
  if(p.error)push("PRODUCTION_"+p.error,"block",1);
  if(s.error||p.error)return {reportVersion:1,status:"BLOCKED",counts,findings};
  const sales=s.value,production=p.value;
  if(sales.version!==2)push("SALES_SCHEMA_UNSUPPORTED","block",1);
  if(production.app!=="print3d-calc"||production.v!==6)push("PRODUCTION_SCHEMA_UNSUPPORTED","block",1);
  const orders=safeList(sales,"orders",20000),sSpools=safeList(sales.stock,"spools",1000),
    jobs=safeList(production,"jobs",20000),pSpools=safeList(production,"spools",1000),
    moves=safeList(production,"log",20000),invoices=safeList(production,"invs",20000);
  for(const [name,list] of Object.entries({salesOrders:orders,salesSpools:sSpools,productionJobs:jobs,productionSpools:pSpools,productionMovements:moves,productionDocuments:invoices})){
    if(list===null)push("MISSING_OR_OVERSIZE_"+name,"block",1);else counts[name]=list.length;
  }
  const check=(rows,selector,label)=>{
    if(!rows)return null;
    const r=inspectKeys(rows,selector);
    push(label+"_INVALID","block",r.missing);push(label+"_DUPLICATE","block",r.duplicates);return r.seen;
  };
  check(orders,x=>x?.id,"SALES_ID");
  check(orders,sourceRefForOrder,"SALES_STABLE_REF");
  check(jobs,x=>x?.id,"PRODUCTION_JOB_ID");
  const ss=check(sSpools,x=>x?.id,"SALES_SPOOL_ID"),ps=check(pSpools,x=>x?.id,"PRODUCTION_SPOOL_ID");
  check(moves,x=>x?.id,"PRODUCTION_MOVEMENT_ID");
  check(invoices,x=>x?.id,"PRODUCTION_DOCUMENT_ID");
  check(invoices,x=>typeof x?.no==="string"?x.no.trim():null,"PRODUCTION_DOCUMENT_NUMBER");
  if(pSpools)push("PRODUCTION_INVALID_BALANCES","block",pSpools.filter(x=>!obj(x)||!Number.isFinite(x.left)||!Number.isFinite(x.size)||x.left<0||x.size<x.left).length);
  if(jobs)push("PRODUCTION_NON_AED_OR_UNKNOWN_CURRENCY","review",jobs.filter(x=>!["درهم","AED","د.إ"].includes(x?.R?.cur)).length);
  if(ss&&ps){counts.exactSharedSpoolIDs=[...ss].filter(x=>ps.has(x)).length;
    counts.salesOnlySpoolIDs=[...ss].filter(x=>!ps.has(x)).length;
    counts.productionOnlySpoolIDs=[...ps].filter(x=>!ss.has(x)).length;
    push("SALES_SPOOLS_NEED_OWNER_MAPPING","review",counts.salesOnlySpoolIDs);
    push("SHARED_SPOOL_IDS_REQUIRE_RECONCILIATION","review",counts.exactSharedSpoolIDs);
  }
  // Actual INCIRA invoice numbers are centrally allocated; not fully represented
  // by the local v2 export. Never infer that numbering is valid from this audit.
  push("INCIRA_CENTRAL_INVOICE_NUMBERING_NOT_VERIFIED","review",1);
  push("FULL_SCHEMA_AND_REAL_RESTORE_NOT_VERIFIED","review",1);
  return {reportVersion:1,status:findings.some(x=>x.severity==="block")?"BLOCKED":"REVIEW_REQUIRED",counts,findings};
}
