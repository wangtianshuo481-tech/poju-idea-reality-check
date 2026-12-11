// A real worker crash boundary after settlement must not resend the same paid semantic call on retry.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
let time=Date.parse('2026-11-20T08:00:00Z'),calls=0,interrupted=false;const h=await createUnifiedHost({owner:'b59-interrupted',clock:{now:()=>time}});let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
try{
 h.state.env.pojuai='synthetic';await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:1000000,monthlyLimit:10000000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'synthetic fixture',checkedOn:'2026-11-20'}]}});
 const{demoOutput}=await import('../../lib/unified/explore-demo.ts');h.setDeps({caller:async request=>{calls++;return reply(demoOutput(request.text.format.name,JSON.parse(request.input.at(-1).content)));}});
 const made=await h.ok('POST','/explorations/understand',{statement:'合成的中断恢复检查，不用作实际决策。',requested:10},{idem:crypto.randomUUID()}),id=made.run.id;
 h.faults.beforeBatch=async()=>{const charged=h.sql.prepare("SELECT COUNT(*) n FROM u_ledger WHERE owner=? AND run_id=? AND state='settled'").get('b59-interrupted',id).n;if(charged&&!interrupted){interrupted=true;throw Error('SQLITE_BUSY: synthetic after-settlement interruption');}};
 await h.tick({maxSlices:1});eq(interrupted,true);eq(calls,1);eq((await h.ok('GET','/explorations/'+id)).run.understandState,'pending');time+=10000;
 await h.tick({maxSlices:1});const view=await h.ok('GET','/explorations/'+id);eq(view.run.understandState,'failed');eq(view.run.understandError.code,'USAGE_UNCONFIRMED');eq(calls,1,'a settled but unsaved result is not purchased again');eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE owner=? AND run_id=?').get('b59-interrupted',id).n,1);eq(view.spend.spent>0,true,'actual existing cost stays recorded');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
