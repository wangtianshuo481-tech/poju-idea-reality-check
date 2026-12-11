// Test host for the unified workspace (2026-11-12): an in-memory SQLite database built from every drizzle migration, a
// D1-shaped wrapper (batch = one transaction), the real /api/v2 handler and the real job runner loaded from source by
// ts-hooks.mjs. Identity, clock, model caller, page fetcher and search are synthetic and injected per call.
// No network: a test that forgets to inject a fetcher gets a refusing one.
import './ts-hooks.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
export async function createUnifiedHost({owner='owner-a',deps={},clock}={}){
 const sql=new DatabaseSync(':memory:');
 for(const f of readdirSync(join(root,'drizzle')).filter(x=>/^\d+.*\.sql$/.test(x)).sort())sql.exec(readFileSync(join(root,'drizzle',f),'utf8').replace(/--> statement-breakpoint/g,''));
 const faults={beforeBatch:null};
 // D1 allows at most 100 bound parameters in one statement; plain SQLite allows thousands. Enforced here so a write that
 // would fail on D1 fails in the tests too (2026-11-15).
 const D1_MAX_PARAMS=100;
 class St{constructor(q,v=[]){if(v.length>D1_MAX_PARAMS)throw new Error(`D1_ERROR: too many SQL variables (${v.length} > ${D1_MAX_PARAMS}): ${q.slice(0,80)}`);this.q=q;this.v=v.map(x=>x instanceof Uint8Array?x:x);}bind(...v){return new St(this.q,v);}
  runSync(){const stmt=sql.prepare(this.q);if(/^\s*SELECT\b/i.test(this.q))return{results:stmt.all(...this.v),meta:{changes:0}};const r=stmt.run(...this.v);return{meta:{changes:Number(r.changes)}};}async run(){return this.runSync();}
  async first(){return sql.prepare(this.q).get(...this.v)??null;}async all(){return{results:sql.prepare(this.q).all(...this.v)};}}
 const db={prepare:q=>new St(q),batch:async ss=>{await faults.beforeBatch?.(ss);sql.exec('BEGIN');try{const out=ss.map(s=>s.runSync());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const U=await import(pathToFileURL(join(root,'lib/server/unified/index.ts')).href);
 const jobs=await import(pathToFileURL(join(root,'lib/server/unified/jobs.ts')).href);
 const refuseFetch=async u=>{throw new Error('network disabled in tests: '+u);};
 const state={owner,deps:{fetch:refuseFetch,...deps},now:clock?.now,env:{OPENAI_MODEL:'synthetic-test-model'}};
 const say=m=>m;
 async function http(method,path,body,opt={}){
  const headers=new Headers({'content-type':'application/json',...(opt.headers??{})});
  if(opt.idem)headers.set('idempotency-key',opt.idem);if(opt.demo)headers.set('x-poju-space','demo');
  const init={method,headers};if(body!==undefined)init.body=body instanceof Uint8Array?body:JSON.stringify(body);
  const res=await U.handleUnified(new Request('https://island.test/api/v2'+path,init),{db,owner:opt.owner??state.owner,accountEmail:opt.accountEmail,env:{...state.env,...(opt.env??{})},lang:opt.lang??'zh',say,deps:state.deps,now:state.now});
  const type=res.headers.get('content-type')??'';
  return{status:res.status,headers:res.headers,body:type.includes('json')?await res.json():new Uint8Array(await res.arrayBuffer())};
 }
 /** Data of a successful call, or throws with the error code. */
 async function ok(method,path,body,opt){const r=await http(method,path,body,opt);if(r.status>=300||r.body?.error){const e=new Error(`${method} ${path} → ${r.status} ${r.body?.error?.code}: ${r.body?.error?.message}`);e.code=r.body?.error?.code;e.status=r.status;throw e;}return r.body.data;}
 async function tick(opts={}){return jobs.runDueJobs(db,{...state.env,...(opts.env??{})},{deps:state.deps,now:state.now,...opts});}
 async function drain(max=200,opts={}){const all=[];for(let i=0;i<max;i++){const r=await tick({maxSlices:1,...opts});if(!r.length)break;all.push(...r);}return all;}
 return{root,sql,db,http,ok,tick,drain,jobs,U,faults,state,setOwner(v){state.owner=v;},setDeps(d){Object.assign(state.deps,d);},cleanup(){sql.close();}};
}
/** A Responses-API-shaped reply carrying JSON output and usage. */
export const reply=(obj,usage={input_tokens:120,output_tokens:80})=>({status:'completed',model:'synthetic-test-model',usage:{...usage,total_tokens:usage.input_tokens+usage.output_tokens},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(obj)}]}]});
