// Local-only release rehearsal server, not a production deployment.
import {createServer} from "node:http";
import {createHash,timingSafeEqual,randomBytes} from "node:crypto";
import {readFileSync,mkdirSync} from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {makeStagingStore} from "./store.mjs";

const MAX=12_500_000;
const hash=s=>createHash("sha256").update(s).digest();
const validRoles=["admin","sales","production"];
const securityHeaders={
 "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff", "X-Frame-Options":"DENY",
 "Referrer-Policy":"no-referrer","Permissions-Policy":"camera=(),microphone=(),geolocation=()",
 "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
};
const fixedRoutes={
 "/":new URL("./public/index.html",import.meta.url),
 "/app.mjs":new URL("./public/app.mjs",import.meta.url),
 "/plan.mjs":new URL("./plan.mjs",import.meta.url),
 "/style.css":new URL("./public/style.css",import.meta.url),
 "/audit/":new URL("../audit/index.html",import.meta.url),
 "/audit/audit.mjs":new URL("../audit/audit.mjs",import.meta.url),
 "/integration/privacy-audit.mjs":new URL("../integration/privacy-audit.mjs",import.meta.url),
 "/integration/bridge.mjs":new URL("../integration/bridge.mjs",import.meta.url)
};
function failure(code){const e=new Error(code);e.codeName=code;return e;}
function json(res,status,data){res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(data));}
function mime(path){return path.endsWith(".mjs")?"text/javascript; charset=utf-8":path.endsWith(".css")?"text/css; charset=utf-8":"text/html; charset=utf-8";}
async function readJSON(req){
 if(!String(req.headers["content-type"]??"").toLowerCase().startsWith("application/json"))throw failure("JSON_REQUIRED");
 if(Number(req.headers["content-length"])>MAX)throw failure("BODY_TOO_LARGE");
 let n=0;const chunks=[];for await(const c of req){n+=c.length;if(n>MAX)throw failure("BODY_TOO_LARGE");chunks.push(c);}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw failure("INVALID_JSON");}
}
function errorStatus(code){
 if(code==="UNAUTHORIZED")return 401;if(code==="FORBIDDEN"||code==="ORIGIN_DENIED"||code==="HOST_DENIED")return 403;
 if(code==="WORKSPACE_NOT_FOUND"||code==="NOT_FOUND")return 404;
 if(code==="BODY_TOO_LARGE")return 413;
 if(/STALE|CONFLICT|DUPLICATE|OVER_|INSUFFICIENT|RECONCILIATION|ALREADY|TRANSITION/.test(code))return 409;
 return 400;
}
export function createStagingServer({store,tokens}){
 if(!store||!tokens||validRoles.some(r=>typeof tokens[r]!=="string"||tokens[r].length<24)||new Set(validRoles.map(r=>tokens[r])).size!==3)throw failure("INVALID_STAGING_CONFIG");
 const hashes=validRoles.map(r=>[r,hash(tokens[r])]);
 function authenticate(req){
   const h=req.headers.authorization;
   if(typeof h!=="string"||!h.startsWith("Bearer ")||h.length>512)throw failure("UNAUTHORIZED");
   const candidate=hash(h.slice(7));let role=null;
   for(const [r,d] of hashes){if(timingSafeEqual(candidate,d))role=r;}
   if(!role)throw failure("UNAUTHORIZED");return role;
 }
 const server=createServer(async(req,res)=>{
   for(const [k,v] of Object.entries(securityHeaders))res.setHeader(k,v);
   try{
     const port=server.address()?.port, host=req.headers.host;
     if(host!=="127.0.0.1:"+port && host!=="localhost:"+port)throw failure("HOST_DENIED");
     const origin=req.headers.origin;
     if(origin&&origin!=="http://"+host)throw failure("ORIGIN_DENIED");
     const u=new URL(req.url,"http://"+host), path=u.pathname;
     if(u.search||u.hash)throw failure("NOT_FOUND");
     if(req.method==="GET"&&Object.hasOwn(fixedRoutes,path)){
       const file=fixedRoutes[path],body=readFileSync(file);res.writeHead(200,{"Content-Type":mime(file.pathname)});return res.end(body);
     }
     if(!path.startsWith("/api/"))throw failure("NOT_FOUND");
     const role=authenticate(req);
     if(req.method==="GET"&&path==="/api/session")return json(res,200,{role,staging:true});
     if(req.method==="POST"&&path==="/api/workspaces"){await readJSON(req);return json(res,201,store.createWorkspace(role));}
     if(req.method==="POST"&&path==="/api/restore"){const b=await readJSON(req);return json(res,201,store.restoreWorkspace(role,b?.backup));}
     const m=path.match(/^\/api\/workspaces\/([A-Za-z0-9_.:-]{1,80})(?:\/(commands|backup))?$/);
     if(!m)throw failure("NOT_FOUND");
     const [,w,action]=m;
     if(req.method==="GET"&&!action)return json(res,200,store.read(role,w));
     if(req.method==="GET"&&action==="backup")return json(res,200,{backup:store.exportWorkspace(role,w)});
     if(req.method==="POST"&&action==="commands"){const b=await readJSON(req);return json(res,200,store.execute(role,w,b?.expectedVersion,b?.command));}
     throw failure("NOT_FOUND");
   }catch(err){
     if(res.headersSent){res.end();return;}
     // Fixed error codes only. Never echo raw input, paths, secrets or stack.
     const code=typeof err?.message==="string"&&/^[A-Z_]{3,80}$/.test(err.message)?err.message:"STAGING_OPERATION_FAILED";
     return json(res,errorStatus(code),{error:code});
   }
 });
 return server;
}
// Explicit local launcher, separate database directory; no credentials or live data in source.
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const dir=fileURLToPath(new URL("./.incira-staging-only/",import.meta.url));mkdirSync(dir,{recursive:true,mode:0o700});
 const tokens=Object.fromEntries(validRoles.map(r=>[r,randomBytes(24).toString("base64url")]));
 const store=makeStagingStore(resolve(dir,"rehearsal.sqlite"));
 const server=createStagingServer({store,tokens});
 server.listen(8000,"127.0.0.1",()=>{
   process.stdout.write("INCIRA synthetic rehearsal: http://127.0.0.1:8000/\n");
   for(const r of validRoles)process.stdout.write(r+" local access token: "+tokens[r]+"\n");
 });
}
