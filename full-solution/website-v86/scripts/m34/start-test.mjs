import assert from 'node:assert/strict';import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const h=await createUnifiedHost({owner:'operator'});let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;},ok=v=>{assert.ok(v);checks++;};
try{
 h.state.env.pojuai='synthetic';h.state.env.ISLAND_ALLOWED_ACCOUNTS='operator';
 const before=()=>h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='workspace_context'").get().n;
 eq((await h.http('POST','/workspace/start',{text:'整理研究提纲，不涉及升学。'},{idem:'start-budget-missing'})).status,402);eq(before(),0);
 const price={model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:75000,outputPerMillion:4500000,searchPerCall:null,source:'Synthetic fixture',checkedOn:'2026-11-20'};
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:100000,monthlyLimit:5000000,updatedAt:null,prices:[price]}});
 const text='帮我整理一份研究提纲，区分已知内容与待核实问题。',body={text},op={idem:'start-original-request'},r=await h.ok('POST','/workspace/start',body,op);ok(r.thread);ok(r.messageId);eq(r.state,'queued');eq(before(),1);eq((await h.http('POST','/workspace/start',{text:'Different request with original key'},op)).status,409);eq(await h.ok('POST','/workspace/start',body,op),r);eq(before(),1);
 const context=await h.ok('GET','/workspace/context/'+r.thread);eq(context.context.standalone,true);eq(context.context.allowAI,false);eq(context.context.entries,[]);eq(context.context.tasks,[]);eq((await h.ok('GET','/workspace/profile')).profile.completed,false);
 const convo=await h.ok('GET','/workspace/conversations/'+r.thread);eq(convo.messages[0].question,text);eq(convo.messages[0].state,'queued');ok(convo.messages[0].agent,'seed basis remains readable after transaction');
 eq((await h.http('GET','/workspace/conversations/'+r.thread,undefined,{owner:'foreign'})).status,404);eq((await h.http('GET','/workspace/conversations/'+r.thread,undefined,{demo:true})).status,404);
 eq((await h.ok('GET','/workspace')).tasks[0].id,r.thread);
 eq((await h.http('POST','/workspace/start',{text,allowAI:true},{idem:'start-extra-field'})).status,400);eq((await h.http('POST','/workspace/start',{text:''},{idem:'start-empty-prompt'})).status,400);eq((await h.http('POST','/workspace/start',{text:'x'.repeat(4001)},{idem:'start-long-prompt'})).status,400);eq(before(),1);
 const b=await h.ok('GET','/account/export');eq((await h.ok('POST','/account/import-preview',b)).problems,[]);
 let providerCalls=0;h.setDeps({caller:async()=>{providerCalls++;return reply({mode:'explain',explanation:'Synthetic answer, not market evidence.',nextAction:'Review source gaps',checkQuestion:'',citations:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[{kind:'research',title:'Synthetic research draft',body:'This is an isolated fixture, not an actual user outcome.'}]});}});await h.drain(30);const done=await h.ok('GET','/workspace/conversations/'+r.thread);if(done.messages[0].state!=='ready')console.log(JSON.stringify(done.messages[0]));eq(done.messages[0].state,'ready');eq(done.messages[0].deliverables.length,1);eq(providerCalls,1);
 const original=before();h.faults.beforeBatch=()=>{h.faults.beforeBatch=null;h.sql.prepare("INSERT INTO u_records(owner,kind,id,parent_id,case_id,version,state,demo,created_at,updated_at,data) VALUES(?,?,?,?,?,1,'active',0,?,?,?)").run('operator','workspace_context','shared','shared',null,'2026-11-20','2026-11-20',JSON.stringify({...context.context,standalone:false,title:'Concurrent shared change'}));};
 const race=await h.http('POST','/workspace/start',{text:'并发变化期间的另一项任务。'},{idem:'start-concurrent-context'});eq(race.status,409);eq(before(),original);eq(h.sql.prepare("SELECT COUNT(*) n FROM u_jobs").get().n,1);
 console.log(JSON.stringify({checks,syntheticProviderCalls:providerCalls,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
