// Unified API through the real HTTP route (2026-11-12): app/api/[[...path]]/route.ts keeps its owner-header check, its
// expected-owner check and its same-origin check in front of /api/v2; answers are {data, error, request_id} without
// stack traces or provider text; a missing table answers with an instruction instead of a crash. The access gate in
// worker/index.ts is covered by scripts/b18/access-policy-test.mjs. In-memory database, no network, no model.
import assert from 'node:assert/strict';
import './ts-hooks.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
function database(migrate=true){
 const sql=new DatabaseSync(':memory:');
 if(migrate)for(const f of readdirSync(join(root,'drizzle')).filter(x=>/^\d+.*\.sql$/.test(x)).sort())sql.exec(readFileSync(join(root,'drizzle',f),'utf8').replace(/--> statement-breakpoint/g,''));
 class St{constructor(q,v=[]){this.q=q;this.v=v;}bind(...v){return new St(this.q,v);}runSync(){const r=sql.prepare(this.q).run(...this.v);return{meta:{changes:Number(r.changes)}};}async run(){return this.runSync();}async first(){return sql.prepare(this.q).get(...this.v)??null;}async all(){return{results:sql.prepare(this.q).all(...this.v)};}}
 return{sql,db:{prepare:q=>new St(q),batch:async ss=>{sql.exec('BEGIN');try{const o=ss.map(s=>s.runSync());sql.exec('COMMIT');return o;}catch(e){sql.exec('ROLLBACK');throw e;}}}};
}
const {sql,db}=database();
globalThis.__unifiedTestEnv={DB:db,OPENAI_MODEL:'synthetic-test-model'};
const route=await import(pathToFileURL(join(root,'app/api/[[...path]]/route.ts')).href);
const call=(method,path,{body,owner='owner-a',origin='https://island.test',headers={}}={})=>{const h=new Headers({'content-type':'application/json',...headers});if(owner)h.set('oai-authenticated-user-id',owner);if(origin)h.set('origin',origin);return route[method](new Request('https://island.test/api/v2'+path,{method,headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})}));};
try{
 let r=await call('GET','/cases',{owner:null});eq(r.status,401,'no owner header → 401');eq((await r.json()).error.code,'authentication_required');
 r=await call('POST','/cases',{body:{title:'x'},origin:'https://evil.example'});eq(r.status,403,'cross-site write refused');eq((await r.json()).error.code,'origin_denied');
 r=await call('POST','/cases',{body:{title:'x'},origin:null});eq(r.status,403,'write without origin refused');
 r=await call('POST','/cases',{body:{title:'x'},headers:{'sec-fetch-site':'cross-site'}});eq(r.status,403);
 r=await call('GET','/cases',{headers:{'x-island-expected-owner':'0'.repeat(32)}});eq(r.status,409,'stale page of another account refused');
 r=await call('POST','/cases',{body:{title:'换岗还是转型',goal:''},headers:{'idempotency-key':'route-case-0001','x-request-id':'req-12345678'}});eq(r.status,200);
 const env=await r.json();ok(env.data.case.id);eq(env.error,null);eq(env.request_id,'req-12345678','request id echoed');eq(r.headers.get('cache-control'),'no-store');
 r=await call('GET','/cases',{owner:'owner-b'});eq((await r.json()).data.cases.length,0,'other account sees nothing');
 r=await call('GET','/nope');const nf=await r.json();eq(r.status,404);eq(nf.error.code,'NOT_FOUND');ok(nf.error.next,'error says what to do next');ok(!JSON.stringify(nf).includes(' at '),'no stack trace');
 eq(nf.error.sourceText,{message:'没有这个接口。',next:'它可能已被删除。请返回列表刷新。'},'the same error can be rendered again after a language change');
 r=await call('GET','/cases',{headers:{'x-poju-lang':'en'}});eq(r.status,200);
 r=await call('PATCH',`/cases/${env.data.case.id}`,{body:{version:9,goal:'x'},headers:{'x-poju-lang':'en'}});const vc=await r.json();eq(vc.error.code,'VERSION_CONFLICT');
 // PUT reaches the unified API (uploads, budget settings)
 r=await call('PUT','/settings/budget',{body:{version:0,config:{version:0,currency:'USD',runLimit:null,monthlyLimit:null,updatedAt:null,prices:[]}}});eq(r.status,200,'PUT is routed');
 r=await call('PUT','/settings/budget',{body:{version:0,config:{}},origin:'https://evil.example'});eq(r.status,403,'cross-site PUT refused');
 // old routes still answer in their own format next to /api/v2
 const old=await route.GET(new Request('https://island.test/api/decisions',{headers:{'oai-authenticated-user-id':'owner-a'}}));ok(old.status<500,'old API still served');
 // a database without the new tables: instruction, not a crash
 const bare=database(false);globalThis.__unifiedTestEnv.DB=bare.db;
 r=await call('GET','/cases');const miss=await r.json();eq(r.status,503);ok(/迁移|migration/i.test(miss.error.message),'tells how to add the missing tables');
 globalThis.__unifiedTestEnv.DB=db;
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{sql.close();}
