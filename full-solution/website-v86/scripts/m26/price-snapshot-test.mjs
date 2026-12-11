import assert from 'node:assert/strict';import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const B=await import('../../lib/server/unified/budget.ts'),P=await import('../../lib/server/unified/providers.ts'),L=await import('../../lib/unified/budget-logic.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(a,m)=>{assert.ok(a,m);checks++;};
const h=await createUnifiedHost({owner:'snapshot-owner'}),c=()=>({db:h.db,owner:h.state.owner,account:h.state.owner,demo:false,lang:'zh',env:h.state.env,requestId:'price-snapshot',deps:h.state.deps});
const price={model:'synthetic-test-model',currency:'USD',inputPerMillion:1000000,cachedInputPerMillion:200000,outputPerMillion:4000000,searchPerCall:2000,audioPerMinute:6000,source:'Synthetic fixture only',checkedOn:'2026-11-19'};
const config=(version,prices=[price])=>({version,currency:'USD',prices,runLimit:100000000,monthlyLimit:1000000000,updatedAt:null});
const reserve=key=>B.reserve(c(),{runId:'price-run-'+key,jobId:'fixture-job',callKey:key,provider:'fixture',model:price.model,maxInput:5000,maxOutput:4000,searches:1,audioSeconds:30});
const usage={input:1000,cached:500,output:500,searches:1,audioSeconds:30};
try{
 await B.saveBudget(c(),0,config(0));let version=1;
 for(const [label,nextPrices]of [['rise',[{...price,inputPerMillion:price.inputPerMillion*5,outputPerMillion:price.outputPerMillion*4}]],['fall',[{...price,inputPerMillion:1,outputPerMillion:1,searchPerCall:1,audioPerMinute:1}]],['remove',[]]]){
  await B.saveBudget(c(),version,config(version));version++;const r=await reserve('frozen-'+label);await B.dispatched(c(),r);
  await B.saveBudget(c(),version,config(version,nextPrices));version++;
  eq(await B.settle(c(),{...r,model:'tampered-memory',priceVersion:999,amount:1},usage),L.actualCost(price,usage),'settles '+label+' at DB-frozen rates, including cache/search/audio');
  eq(await B.settle(c(),r,{...usage,output:999999}),L.actualCost(price,usage),'repeat settlement never changes history');
  const row=(await B.ledgerRows(c())).find(x=>x.id===r.id),snapshot=JSON.parse(row.price_snapshot);eq(snapshot.ledgerId,r.id);eq(snapshot.callKey,r.callKey);eq(snapshot.priceVersion,r.priceVersion);eq(snapshot.price,price);
 }
 // The real structured adapter sees a settings change while the request is in flight.
 await B.saveBudget(c(),version,config(version));version++;h.state.env.pojuai='synthetic';let models=0;
 const provider=P.modelFor({...c(),deps:{caller:async()=>{models++;await B.saveBudget(c(),version,config(version,[{...price,inputPerMillion:900000000,outputPerMillion:900000000}]));version++;return reply({ok:true},{input_tokens:120,output_tokens:80,input_tokens_details:{cached_tokens:20}});}}});
 const {z}=await import('zod');await provider.generateStructured({callKey:'snapshot-adapter-call',runId:'adapter-run',jobId:'adapter-job',name:'fixture',system:'Synthetic test',input:{x:'fixture'},jsonSchema:{type:'object',properties:{ok:{type:'boolean'}},required:['ok'],additionalProperties:false},schema:z.object({ok:z.boolean()}),maxOutput:100,timeoutMs:1000});
 const adapterRow=(await B.ledgerRows(c())).find(r=>r.call_key==='snapshot-adapter-call');eq(adapterRow.settled,L.actualCost(price,{input:120,cached:20,output:80,searches:0}),'actual adapter settles frozen rates after settings change');eq(models,1);
 // Snapshot failure rolls the reservation back before any request can be sent.
 await B.saveBudget(c(),version,config(version));version++;
 h.faults.beforeBatch=async ss=>{if(ss.some(s=>s.q.startsWith('INSERT INTO u_ledger'))){h.faults.beforeBatch=null;const ledgerId=ss[0].v[0];h.sql.prepare('INSERT INTO u_settings(owner,name,version,data,updated_at) VALUES(?,?,1,?,?)').run(h.state.owner,'budget.price.'+ledgerId,'{}','2026-11-19');}};
 await assert.rejects(()=>reserve('snapshot-insert-fault'));checks++;eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE call_key=?').get('snapshot-insert-fault').n,0,'atomic rollback leaves no reservation');
 const legacy=await reserve('legacy-no-snapshot');await B.dispatched(c(),legacy);h.sql.prepare('DELETE FROM u_settings WHERE owner=? AND name=?').run(h.state.owner,'budget.price.'+legacy.id);
 await assert.rejects(()=>B.settle(c(),legacy,usage),e=>e.detail?.unknown===true&&e.detail?.retry===false);checks++;eq(h.sql.prepare('SELECT state FROM u_ledger WHERE id=?').get(legacy.id).state,'unknown','legacy open amount remains held');
 const released=await reserve('released-must-stay');await B.release(c(),released);await assert.rejects(()=>B.settle(c(),released,usage));checks++;eq(h.sql.prepare('SELECT state FROM u_ledger WHERE id=?').get(released.id).state,'released');
 const ledgerCount=h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,snapshotCount=h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE name LIKE 'budget.price.%'").get().n;
 await h.ok('POST','/account/delete',{phrase:'删除统一工作台数据'});eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,ledgerCount,'existing financial records retained');eq(h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE name LIKE 'budget.price.%'").get().n,snapshotCount,'rates retained with their financial record');
 ok((await h.ok('GET','/account/export')).settings&&!Object.keys((await h.ok('GET','/account/export')).settings).some(k=>k.startsWith('budget.price.')),'financial authority is not imported/exported as user settings');
 console.log(JSON.stringify({checks,syntheticAdapterCalls:models,realProviderCalls:0,migrations:0}));
}finally{h.cleanup();}
