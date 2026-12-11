// Exercise the actual browser-side upload/URL functions against isolated real source handlers. A completed response
// is deliberately dropped once at each write stage. No browser automation, production writes, network, or model calls.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const h=await createUnifiedHost({owner:'creator-client-test'});
const client=await import('../../components/unified/u-api.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};const ok=(a,m)=>{assert.ok(a,m);checks++;};
const originalFetch=globalThis.fetch;let drop='',dropped=false;const calls=[];
globalThis.fetch=async(url,init={})=>{
 const path=String(url).replace(/^\/api\/v2/,'');
 const headers=new Headers(init.headers);const method=init.method??'GET';
 calls.push({method,path,key:headers.get('idempotency-key')});
 const body=typeof init.body==='string'?JSON.parse(init.body):init.body;
 const result=await h.http(method,path,body,{headers:Object.fromEntries(headers)});
 if(!dropped&&result.status===200&&((drop==='upload'&&path.startsWith('/uploads/'))||(drop==='process'&&path.endsWith('/process'))||(drop==='url'&&path==='/materials/from-url'))){dropped=true;throw Error('synthetic lost acknowledgement');}
 return new Response(result.body instanceof Uint8Array?result.body:JSON.stringify(result.body),{status:result.status,headers:result.headers});
};
try{
 for(const stage of ['upload','process']){
  drop=stage;dropped=false;
  const file=new File(['# Steps\n1. Pick one observation.\n2. Show its source.'],'client-'+stage+'.md',{type:'text/markdown'}),state={};
  const start=calls.length;
  await assert.rejects(client.uploadFile(file,'own_work',undefined,state),error=>error.code==='NETWORK');checks++;
  ok(dropped,'test really dropped a completed '+stage+' response');
  const materialId=state.materialId,key=state.key;
  const result=await client.uploadFile(file,'own_work',undefined,state);
  eq([result.material.id,state.key],[materialId,key],'retry keeps original upload record and operation key');
  await h.drain();
  const saved=await h.ok('GET','/materials/'+materialId+'?full=1');
  eq(saved.material.parse.state,'parsed','retried file is really parsed');
  eq(saved.text,await file.text(),'retried file text is intact');
  const own=calls.slice(start);
  eq(own.filter(call=>call.path==='/materials/upload-url').length,1,'retry never creates another source');
  if(stage==='process')eq(own.filter(call=>call.path.endsWith('/process')).map(call=>call.key),[key+'-p',key+'-p'],'process retry uses the original key');
 }
 let upstreamReads=0;
 h.setDeps({fetch:async()=>{upstreamReads++;return new Response('<html><title>Course</title><main><h1>Workflow</h1><p>1. Observe.</p><p>2. Check.</p></main></html>',{headers:{'content-type':'text/html'}});}});
 drop='url';dropped=false;const state={};
 await assert.rejects(client.importFromUrl('https://school.example.ac.jp/course','unknown',async()=>null,state),error=>error.code==='NETWORK');checks++;
 const key=state.key;
 const imported=await client.importFromUrl('https://school.example.ac.jp/course','unknown',async()=>null,state);
 eq(state.key,key,'URL retry keeps the original operation key');
 eq(upstreamReads,1,'URL replay does not fetch or create a second source');
 await h.drain();
 const saved=await h.ok('GET','/materials/'+imported.material.id+'?full=1');
 ok(saved.text.includes('Observe'),'saved URL body is genuinely readable');
 eq(saved.material.source.url,'https://school.example.ac.jp/course','original address retained');
 eq((await h.ok('GET','/materials')).materials.length,3,'two uploads and one URL, with no duplicates after three dropped responses');
}finally{globalThis.fetch=originalFetch;h.cleanup();}
console.log(JSON.stringify({passed:true,checks,productionWrites:0,realProviderCalls:0,networkRequests:0}));
