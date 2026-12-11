import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

// Developer regression only: real handlers/transactions with synthetic data and a refusing network.
const owner='initial-method-owner',host=await createUnifiedHost({owner}),calls=[];
let checks=0;
const eq=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const ok=(value,label)=>{assert.ok(value,label);checks++;};
const pin=({kind,id,revision})=>({kind,id,revision});
const post=(path,body,idem,options={})=>host.ok('POST',path,body,{...options,...(idem?{idem}:{})});
const get=path=>host.ok('GET',path);
const count=table=>Number(host.sql.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n);
const counts=()=>Object.fromEntries(['u_records','u_ops','u_jobs','u_ledger','u_audit','u_settings'].map(table=>[table,count(table)]));
const workCounts=()=>({contexts:Number(host.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='workspace_context'").get().n),messages:Number(host.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='student_workspace_message'").get().n),jobs:count('u_jobs'),ledger:count('u_ledger')});
const guide=(list,id='meeting-followup')=>list.options.find(m=>m.id===id&&m.kind==='guide');
async function ownMethod(account,suffix,patch={}){
 const sample=JSON.parse(await readFile(new URL('../../examples/unified/sample-guidance-skill.json',import.meta.url),'utf8'));
 const title='本人会议核对方法-'+suffix;
 const made=await post('/skills/drafts',{from:'blank',title},'method-draft-'+suffix,{owner:account});
 const id='initial-owned-'+suffix;
 const guidance={...sample,is_demo:false,skill_id:made.skillId,version:'1.0.0',title,description:'核对会议纪要负责人和截止时间。',materials:[],...patch.guidance};
 const contentHash=createHash('sha256').update(JSON.stringify(guidance)).digest('hex'),at=new Date().toISOString();
 const data={skillId:made.skillId,version:guidance.version,title,guidance,contentHash,state:'published',publishedAt:at,testRunIds:[],withdrawn:null,disabled:null,changelog:'合成开发检查',system:false,demo:false,visibility:'private',...patch.data};
 host.sql.prepare('INSERT INTO u_records(owner,kind,id,parent_id,state,created_at,updated_at,data) VALUES(?,?,?,?,?,?,?,?)').run(account,'skill_version',id,made.skillId,'published',at,at,JSON.stringify(data));
 host.sql.prepare("UPDATE u_records SET state='published',data=json_set(data,'$.latestVersionId',?,'$.state','published') WHERE owner=? AND kind='skill' AND id=?").run(id,account,made.skillId);
 return{kind:'owned',id,revision:guidance.version+':'+contentHash,title,guidance,parentId:made.skillId};
}
async function configure(){
 host.state.env.pojuai='synthetic';host.state.env.ISLAND_ALLOWED_ACCOUNTS=owner;
 const price={model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'Synthetic internal regression',checkedOn:'2026-11-20'};
 await host.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:100000,monthlyLimit:10000000,updatedAt:null,prices:[price]}});
 host.setDeps({caller:async request=>{
  const input=JSON.parse(request.input.at(-1).content);calls.push(input);
  const body=input.taskMethod?'按'+input.taskMethod.title+'整理的合成纪要。':'未选用方法的合成纪要。';
  return reply({mode:'explain',explanation:body,nextAction:'核对负责人。',checkQuestion:'',citations:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[{kind:'summary',title:'合成纪要',body}]});
 }});
}
async function rejectStart(method,key,expected=409){
 const before=counts(),r=await host.http('POST','/workspace/start',{text:'请整理本周会议纪要。',method},{idem:key});
 eq(r.status,expected,'invalid method rejects before creating the first task');eq(counts(),before,'rejected method has no task, job, operation, ledger or grant side effect');return r;
}

try{
 const before=counts();
 const empty=await post('/workspace/start/methods',{text:''});
 ok(empty.options.length>=10,'an empty unsent draft can browse methods');
 ok(empty.options.every(m=>m.kind==='guide'&&!m.matched),'an empty goal grants no implicit selection');
 const goal='请整理本周项目会议纪要，核对负责人和截止时间。';
 const list=await post('/workspace/start/methods',{text:goal}),meeting=guide(list);
 ok(meeting?.matched&&!!meeting.reason,'the unsubmitted goal ranks the actual meeting method');
 const details=(await post('/workspace/start/methods/preview',{method:pin(meeting)})).method;
 eq(pin(details),pin(meeting),'preview pins the exact revision');
 ok(details.steps.length&&details.criteria.length,'preview includes actual procedure and standards');
 for(const field of ['materials','teaching','permissions','tests','grantId'])ok(!(field in details),'preview does not expose '+field);
 const search=await post('/workspace/start/methods',{text:goal,query:'会议'});
 ok(search.options.some(m=>m.id===meeting.id),'method keyword search can locate the meeting procedure');
 eq((await post('/workspace/start/methods',{text:goal,query:'zz-no-matching-method-abcdef'})).options,[],'no matches remain an honest empty result');
 eq(counts(),before,'listing and previewing before AI setup are purely read-only');eq(calls.length,0,'method browsing makes no model call');
 eq((await host.http('POST','/workspace/start/methods',{text:goal,owner:'another-owner'})).status,400,'the browse contract rejects forged scope');
 eq((await host.http('POST','/workspace/start/methods/preview',{method:{...pin(meeting),grantId:'client-grant'}})).status,400,'the client cannot supply an execution grant');
 eq((await host.http('POST','/workspace/start/methods',{text:'x'.repeat(4001)})).status,400,'browse rejects oversized goals');
 eq((await host.http('POST','/workspace/start/methods',{text:'',query:'x'.repeat(161)})).status,400,'browse rejects oversized searches');
 const english=guide(await host.ok('POST','/workspace/start/methods',{text:goal},{lang:'en'}));
 ok(english?.matched&&english.revision.includes(':en:'),'cross-language goals rank a fixed interface-language method');
 const japanese=guide(await host.ok('POST','/workspace/start/methods',{text:'会議の議事録を整理する'},{lang:'ja'}));
 ok(japanese?.matched&&japanese.revision.includes(':ja:'),'Japanese method metadata keeps its own fixed revision');
 const noServiceBefore=counts();
 eq((await host.http('POST','/workspace/start',{text:goal,method:pin(meeting)},{idem:'no-service-start'})).status,503,'method choice does not bypass a missing service');
 eq(counts(),noServiceBefore,'service refusal leaves the draft unsubmitted');

 const own=await ownMethod(owner,'allowed'),alien=await ownMethod('alien-owner','foreign');
 const incompatible=[
  await ownMethod(owner,'shared',{data:{sharedFrom:{grantId:'private-copy'},sharedCopy:true}}),
  await ownMethod(owner,'network',{guidance:{permissions:{network:true,tools:['form'],data_scope:'case'}}}),
  await ownMethod(owner,'tools',{guidance:{permissions:{network:false,tools:['send_mail'],data_scope:'case'}}}),
  await ownMethod(owner,'teaching',{guidance:{teaching:{independent_steps:[{id:'private-answer-key'}]}}}),
  await ownMethod(owner,'system',{data:{system:true}}),
 ];
 const candidates=await post('/workspace/start/methods',{text:goal});
 ok(candidates.options.some(m=>m.id===own.id),'a compatible version published by this owner is offered');
 ok(!JSON.stringify(candidates).includes(alien.title),'another owner private metadata is not offered');
 for(const hidden of incompatible)ok(!candidates.options.some(m=>m.id===hidden.id),'incompatible method is excluded: '+hidden.id);
 const privatePreview=(await post('/workspace/start/methods/preview',{method:pin(own)})).method;
 eq(privatePreview.steps,own.guidance.steps.map(s=>s.instruction),'private preview comes from the published frozen procedure');
 for(const hidden of [alien,...incompatible]){
  const r=await host.http('POST','/workspace/start/methods/preview',{method:pin(hidden)});
  eq(r.status,404,'a copied incompatible/private reference cannot be previewed');
  ok(!JSON.stringify(r.body).includes(hidden.title),'refusal does not expose hidden metadata');
  await rejectStart(pin(hidden),'reject-'+hidden.id);
 }
 const demo=await host.ok('POST','/workspace/start/methods',{text:goal},{demo:true});
 ok(!demo.options.some(m=>m.id===own.id),'the example space cannot pick real private methods');
 eq((await host.http('POST','/workspace/start/methods/preview',{method:pin(own)},{demo:true})).status,404,'a copied own method cannot cross to the example space');
 const foreign=await host.ok('POST','/workspace/start/methods',{text:goal},{owner:'alien-owner'});
 ok(foreign.options.some(m=>m.id===alien.id)&&!foreign.options.some(m=>m.id===own.id),'each account sees only its own compatible private methods');
 await rejectStart({...pin(meeting),revision:'0:zh:obsolete'},'obsolete-initial-method');
 await rejectStart({...pin(meeting),grantId:'forged-client-grant'},'forged-initial-grant',400);

 await configure();
 const firstBody={text:goal,method:pin(meeting)},started=await post('/workspace/start',firstBody,'first-with-method');
 eq(started.state,'queued','the chosen method queues the first and only opening turn');
 const row=host.sql.prepare("SELECT data FROM u_records WHERE owner=? AND kind='workspace_context' AND id=?").get(owner,started.thread),context=JSON.parse(row.data);
 eq(pin(context.taskMethod),pin(meeting),'the created task holds the explicitly chosen fixed version');
 ok(/^[\w-]{8,100}$/.test(context.taskMethod.grantId),'a fresh grant identity is issued only by the server');
 const message=JSON.parse(host.sql.prepare("SELECT data FROM u_records WHERE owner=? AND kind='student_workspace_message' AND id=?").get(owner,started.messageId).data);
 eq(message.taskMethod,context.taskMethod,'the opening execution pins the same server-issued grant');
 const committed=counts();eq(await post('/workspace/start',firstBody,'first-with-method'),started,'same key/body reads the immutable first acknowledgement');eq(counts(),committed,'replay creates no second task/job');
 eq((await host.http('POST','/workspace/start',{...firstBody,method:pin(list.options.find(m=>m.kind==='guide'&&m.id!==meeting.id))},{idem:'first-with-method'})).status,409,'one operation key cannot be reused with a changed method');
 await host.drain();eq(calls.length,1,'the first submission produces exactly one model call');
 eq(pin(calls[0].taskMethod),pin(meeting),'the actual first model input consumes the selected method');
 eq(calls[0].taskMethod.steps,details.steps,'first execution uses the fixed actual steps');eq(calls[0].taskMethod.criteria,details.criteria,'first execution uses the fixed actual standards');
 eq((await get('/workspace/conversations/'+started.thread)).method.id,meeting.id,'reopening the task retains the initial selection');
 ok((await get('/workspace/conversations/'+started.thread+'/'+started.messageId+'/artifacts/0')).body.includes(meeting.title),'the method-backed first result is editable through the real artifact API');
 const without=await post('/workspace/start',{text:'请把这段会议记录整理成摘要。'},'first-without-method');await host.drain();
 ok(!calls.at(-1).taskMethod,'the independent no-method entry still has no implicit method');
 eq((await get('/workspace/conversations/'+without.thread)).method,null,'no-method tasks do not copy another task selection');

 const privateStart=await post('/workspace/start',{text:goal,method:pin(own)},'first-private-method');await host.drain();
 eq(calls.at(-1).taskMethod.title,own.title,'an explicitly chosen compatible private method reaches the first model input');
 eq(calls.at(-1).taskMethod.steps,own.guidance.steps.map(s=>s.instruction),'private first execution uses the exact frozen method steps');
 eq((await get('/workspace/conversations/'+privateStart.thread)).method.id,own.id,'reopening private-method work retains its exact source');
 await host.ok('POST','/skill-versions/'+own.id+'/withdraw',{reason:'合成开发检查：预览后撤回方法。'});
 await rejectStart(pin(own),'withdraw-before-first-start');

 const race=await ownMethod(owner,'creation-race'),workBefore=workCounts();let raced=false;
 host.faults.beforeBatch=async statements=>{
  if(raced||!statements.some(s=>s.q.includes('INSERT INTO u_records')&&s.v.includes('workspace_context'))||!statements.some(s=>s.q.includes('INSERT INTO u_records')&&s.v.includes('student_workspace_message')))return;
  raced=true;host.faults.beforeBatch=null;
  await host.ok('POST','/skill-versions/'+race.id+'/withdraw',{reason:'合成开发检查：准备首轮后、实际创建事务前撤回。'});
 };
 const raceResult=await host.http('POST','/workspace/start',{text:goal,method:pin(race)},{idem:'source-changes-during-create'});
 ok(raced,'the transaction race was actually injected');eq(raceResult.status,409,'a source change between preparation and commit rejects the opening');eq(workCounts(),workBefore,'a source version race rolls context/message/job/ledger back together');
 host.faults.beforeBatch=null;

 const queuedMethod=await ownMethod(owner,'queued-revocation'),queuedStart=await post('/workspace/start',{text:goal,method:pin(queuedMethod)},'queued-method-source-revoked'),callsBefore=calls.length;
 await host.ok('POST','/skill-versions/'+queuedMethod.id+'/withdraw',{reason:'合成开发检查：排队后、模型调用前撤回。'});await host.drain();
 eq(calls.length,callsBefore,'a queued method withdrawal prevents any model call');
 const cancelled=(await get('/workspace/conversations/'+queuedStart.thread)).messages.find(m=>m.id===queuedStart.messageId);
 ok(cancelled&&cancelled.state!=='ready'&&!cancelled.deliverables.length,'a withdrawn queued source never creates a delivery');
 eq(Number(host.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE owner=? AND run_id=?').get(owner,queuedStart.messageId).n),0,'a never-dispatched cancelled first turn has no provider cost ledger');
 console.log(JSON.stringify({checks,syntheticModelCalls:calls.length,realModelCalls:0,networkRequests:0,productionWrites:0,creationRaceActuallyInjected:raced}));
}finally{host.cleanup();}
