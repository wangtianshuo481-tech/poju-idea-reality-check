// Real money/request ledgers and API handlers on isolated SQLite; provider responses are marked synthetic fixtures.
import assert from 'node:assert/strict';
import {z} from 'zod';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const B=await import('../../lib/server/unified/budget.ts'),P=await import('../../lib/server/unified/providers.ts');
let checks=0,calls=0,unknown=false;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const h=await createUnifiedHost({owner:'usage-owner'});
h.state.env.ISLAND_ALLOWED_ACCOUNTS='usage-owner,ordinary-account';
h.state.env.pojuai='SYNTHETIC_CREDENTIAL_DO_NOT_EXPOSE';
const c=()=>({db:h.db,owner:'usage-owner',account:'usage-owner',demo:false,lang:'zh',env:h.state.env,requestId:'a43-usage-fixture',deps:h.state.deps});
const price={model:'synthetic-test-model',currency:'USD',inputPerMillion:1000000,cachedInputPerMillion:100000,outputPerMillion:4000000,searchPerCall:null,source:'Synthetic fixture, not a provider quote',checkedOn:'2026-11-20'};
let version=0;
const configure=async override=>{const cfg={version,currency:'USD',prices:[price],runLimit:1000000,monthlyLimit:10000000,updatedAt:null,...override};await B.saveBudget(c(),version,cfg);version++;};
const request=key=>({callKey:key,runId:'run-'+key,jobId:'fixture-job',name:'usage_test',system:'SYNTHETIC_PRIVATE_PROMPT',input:{sample:'SYNTHETIC_PRIVATE_MATERIAL'},jsonSchema:{type:'object',properties:{ok:{type:'boolean'}},required:['ok'],additionalProperties:false},schema:z.object({ok:z.boolean()}),maxOutput:100,timeoutMs:1000});
const provider=P.openAIProvider(c(),async()=>{calls++;const raw=reply({ok:true},{input_tokens:100,output_tokens:40});if(unknown)delete raw.usage.total_tokens;return raw;});
try{
 for(const [label,cfg,code] of [['missing-limit',{runLimit:null},'BUDGET_UNCONFIGURED'],['missing-price',{prices:[]},'PRICE_MISSING'],['run-cap',{runLimit:1},'BUDGET_EXCEEDED'],['month-cap',{monthlyLimit:1},'BUDGET_EXCEEDED']]){
  await configure(cfg);const before=calls;
  await assert.rejects(()=>provider.generateStructured(request(label)),e=>e.code===code);checks++;
  eq(calls,before,label+' refuses before provider invocation');eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE call_key=?').get(label).n,0,'refused work creates no fake spend');
 }
 eq((await h.http('PUT','/settings/budget',{version,config:{version,currency:'USD',prices:[{...price,inputPerMillion:0}],runLimit:999999999,monthlyLimit:999999999,updatedAt:null}},{owner:'ordinary-account'})).status,403,'ordinary user cannot change prices or their own protection limits');
 await configure({});await provider.generateStructured(request('known'));
 const known=h.sql.prepare("SELECT * FROM u_ledger WHERE call_key='known'").get();eq(known.state,'settled');eq(known.settled,260);ok(known.reserved>known.settled,'reserved ceiling and actual cost remain separate');
 const requestLedger=h.sql.prepare('SELECT operation_id,state FROM island_ai_calls WHERE owner=? AND operation_id=?').get('usage-owner','known');eq(requestLedger.operation_id,known.call_key);eq(requestLedger.state,'settled','money ledger call key locates the actual request ledger operation');
 const trace=await h.ok('GET','/usage/tasks/run-known');eq(trace.items[0].call_key,'known');eq(trace.items[0].run_id,'run-known');eq(trace.items[0].provider,'openai');eq(trace.items[0].id,known.id);eq(trace.items[0].price_version,known.price_version);
 const text=JSON.stringify(trace);ok(!text.includes('SYNTHETIC_PRIVATE_')&&!text.includes('SYNTHETIC_CREDENTIAL'),'support references omit prompt, material and credentials');
 eq((await h.http('GET','/usage/tasks/run-known',undefined,{owner:'ordinary-account'})).status,404);eq((await h.http('GET','/usage/tasks/run-known',undefined,{demo:true})).status,404);
 unknown=true;await assert.rejects(()=>provider.generateStructured(request('unknown')),e=>e.detail?.unknown===true&&e.detail?.retry===false);checks++;
 const held=h.sql.prepare("SELECT * FROM u_ledger WHERE call_key='unknown'").get();eq(held.state,'unknown');eq(held.settled,null);ok(held.reserved>0);
 const summary=await h.ok('GET','/usage/overview');eq(summary.totals.spent,260);eq(summary.totals.pending,0);eq(summary.totals.unknown,held.reserved,'unconfirmed exposure is never presented as actual settled spend');
 const before=calls;await h.ok('GET','/usage/tasks/run-unknown');await h.ok('GET','/usage/overview');eq(calls,before,'reading accounting records does not repeat requests or release unknown costs');
 console.log(JSON.stringify({checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,networkRequests:0,providerBillReconciliation:false}));
}finally{h.cleanup();}
