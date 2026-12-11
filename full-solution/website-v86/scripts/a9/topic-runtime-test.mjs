import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0,calls=0,requests=0,payload;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},op=extra=>({generation:1,operationId:crypto.randomUUID(),...extra});
const response=()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'固定合成回复'+calls+'，不是本人经历。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]});
const h=await createIslandHost({owner:'a9-topic-runtime-synthetic',caller:async body=>{calls++;payload=JSON.parse(body.input[1].content);return response();}});
const path=s=>'/selves/'+s+'/topics';
async function request(method,path,body,status=200,options){requests++;const r=await h.http(method,path,body,options),data=await r.json();eq(r.status,status,JSON.stringify(data.error));return data;}
const world=()=>request('GET','/world?topics=1');
const snapshot=()=>JSON.stringify(['island_owners','island_objects','island_operations','island_quota'].map(t=>h.sql.prepare('SELECT * FROM '+t+' ORDER BY 1,2').all()));
async function rejected(method,path,body,code,status=409,options){const before=snapshot(),beforeCalls=calls,r=await request(method,path,body,status,options);eq(r.error.code,code);eq(snapshot(),before,'Reject makes no business or quota changes');eq(calls,beforeCalls);}
async function actor(sid){return(await world()).selves.find(s=>s.id===sid);}
async function send(sid,text,topic,materialIds=[]){const s=await actor(sid);return(await request('POST','/runs',op({selfId:sid,baseVersion:s.version,kind:'talk',text,materialIds,capabilityPolicy:'none',...(topic?{topicId:topic.id,topicEpoch:topic.epoch}: {})}))).run;}
async function complete(run){return request('POST','/runs/'+run.id+'/advance',op({expectedIndex:0}));}
async function patch(topic,changes){return(await request('PATCH',path(topic.selfId)+'/'+topic.id,op({baseVersion:topic.version,...changes}))).topic;}
try{
 const A=(await request('POST','/selves',op({name:'合成话题分身',idea:'固定长期用途，不是真人资料'}))).self;
 const legacyRun=await send(A.id,'LEGACY_EVENT_SENTINEL，保留原对话，不是真实个人资料');await complete(legacyRun);
 const legacyEvent=(await world()).events.find(e=>e.type==='user'&&e.runId===legacyRun.id);
 await request('POST','/memories',op({selfId:A.id,sourceEventId:legacyEvent.id,text:'SHARED_CONFIRMED_LONG_TERM：本人明确保留的长期偏好',subject:'self',kind:'preference'}));
 await request('POST','/drafts',op({selfId:A.id,baseVersion:0,text:'LEGACY_DRAFT_SENTINEL'}));
 const legacyBefore=(await request('GET','/drafts?selfId='+A.id)).draft;
 let T=(await request('POST',path(A.id),op({title:'合成任务A'}))).topic,U=(await request('POST',path(A.id),op({title:'合成任务B'}))).topic;
 const list=await request('GET',path(A.id));eq(list.topics.map(x=>x.title),['原有对话','合成任务A','合成任务B']);eq(list.topics[0].legacy,true);
 const topicCreate=op({title:'合成空话题'}),created=await request('POST',path(A.id),topicCreate),V=created.topic;
 const afterCreate=snapshot(),again=await request('POST',path(A.id),topicCreate);eq(again,created);eq(snapshot(),afterCreate);
 const receipt=await request('GET','/selves/'+A.id+'/topic-operations/'+topicCreate.operationId+'?generation=1');eq(receipt,created);eq(snapshot(),afterCreate,'Receipt read does not mutate');
 const material=(await request('POST','/materials',op({selfId:A.id,title:'A_ONLY_METADATA_SENTINEL',text:'A_ONLY_BODY_SENTINEL',notes:'A_ONLY_NOTE_SENTINEL',attitude:'reference'}))).material;
 const draftA=op({selfId:A.id,topicId:T.id,topicEpoch:T.epoch,baseVersion:0,text:'A_ONLY_EVENT_SENTINEL：请处理任务A'}),draftB=op({selfId:A.id,topicId:U.id,topicEpoch:U.epoch,baseVersion:0,text:'B_ONLY_EVENT_SENTINEL：请处理任务B'});
 await request('POST','/drafts',draftA);await request('POST','/drafts',draftB);
 const ar=await send(A.id,draftA.text,T,[material.id]);eq(payload.topic,{id:T.id,epoch:1});eq(payload.events.length,0,'A starts without legacy history');ok(payload.memories.some(m=>m.text.includes('SHARED_CONFIRMED_LONG_TERM')));ok(JSON.stringify(payload.materials).includes('A_ONLY_BODY_SENTINEL'));
 const advanceA=op({expectedIndex:0}),completedA=await request('POST','/runs/'+ar.id+'/advance',advanceA);eq(completedA.draft.topicId,T.id);eq(completedA.draft.topicEpoch,1);eq(completedA.draft.text,'');eq((await request('GET','/drafts?selfId='+A.id+'&topicId='+U.id)).draft.text,draftB.text);eq((await request('GET','/drafts?selfId='+A.id)).draft,legacyBefore);
 const repeatedAdvance=await request('POST','/runs/'+ar.id+'/advance',advanceA);eq(repeatedAdvance.draft,completedA.draft,'Replay acknowledges exactly the original topic consumption');
 const br=await send(A.id,draftB.text,U);eq(payload.topic,{id:U.id,epoch:1});eq(payload.events.length,0,'B starts empty');ok(!JSON.stringify(payload).includes('A_ONLY_'),'No A events or unselected material title/notes/body in actual B request');ok(!JSON.stringify(payload.events).includes('LEGACY_EVENT_SENTINEL'));ok(payload.memories.some(m=>m.text.includes('SHARED_CONFIRMED_LONG_TERM')),'Explicit long-term preference remains authorized');await complete(br);
 const insert=h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,1,?,?,?,?,?,?)');
 for(let n=0;n<155;n++){const e={id:'A-filler-'+n,selfId:A.id,topicId:T.id,type:'user',text:'A_ONLY_BUSY_HISTORY_'+n,createdAt:`2099-01-01T00:${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}.000Z`,fictional:false};insert.run(h.owner,'event',e.id,A.id,1,e.createdAt,JSON.stringify(e));}
 const s=await actor(A.id),preBody={generation:1,selfId:A.id,baseVersion:s.version,kind:'talk',text:'同一句问题',materialIds:[],capabilityPolicy:'none',topicId:U.id,topicEpoch:1};
 const pre=(await request('POST','/runs/preflight',preBody)).preflight;ok(pre.basis.history.some(e=>e.id===br.id)===false);ok(pre.basis.history.length>=2,'B records found before150-row limit');eq(pre.topicId,U.id);eq(pre.topicEpoch,1);eq(pre.basis.materials.length,0,'No inventory metadata supplied');
 const otherPre=(await request('POST','/runs/preflight',{...preBody,topicId:V.id})).preflight;ok(pre.contextHash!==otherPre.contextHash,'Empty equal-input contexts bind topic identity');
 const b2=await send(A.id,'任务B继续，同话题原记录应保留',U);ok(payload.events.some(e=>e.text.includes('B_ONLY_EVENT_SENTINEL')));ok(!JSON.stringify(payload).includes('A_ONLY_'));await complete(b2);
 const resumed=await send(A.id,'任务A继续，明确重新选择原材料',T,[material.id]);ok(payload.events.some(e=>e.text.includes('A_ONLY_BUSY_HISTORY_')));ok(payload.materials.some(m=>m.id===material.id&&m.bodyProvided));await complete(resumed);
 const legacy=await send(A.id,'原有对话继续，仍使用原语义');eq(payload.topic,undefined);ok(payload.events.some(e=>e.text.includes('LEGACY_EVENT_SENTINEL')));ok(!JSON.stringify(payload.events).includes('A_ONLY_BUSY_HISTORY_'));ok(!payload.events.some(e=>e.text.includes('B_ONLY_EVENT_SENTINEL')));ok(payload.materials.some(m=>m.title==='A_ONLY_METADATA_SENTINEL'&&!m.bodyProvided),'Legacy inventory metadata semantics retained');await complete(legacy);
 const legacyWorld=await request('GET','/world');ok(legacyWorld.events.some(e=>e.id===legacyEvent.id),'Default world legacy SQL filters before120limit');ok(legacyWorld.events.every(e=>!e.topicId));ok(legacyWorld.runs.every(r=>!r.topicId));ok(legacyWorld.drafts.every(d=>!d.topicId));const optin=await world();ok(optin.events.some(e=>e.topicId===T.id));ok(optin.drafts.some(d=>d.topicId===T.id));
 const BH=(await request('POST','/selves',op({name:'另一个分身',idea:'单独范围'}))).self;
 await rejected('POST','/drafts',op({selfId:BH.id,topicId:T.id,topicEpoch:1,baseVersion:0,text:'越界'}),'topic_scope',404);
 await rejected('POST','/drafts',op({selfId:A.id,topicId:T.id,baseVersion:1,text:'缺epoch'}),'topic_input',400);
 await rejected('POST','/runs',op({selfId:A.id,baseVersion:(await actor(A.id)).version,kind:'talk',text:'伪装legacy',materialIds:[],topicId:'legacy',topicEpoch:1}),'topic_input',400);
 await rejected('POST','/runs',op({selfId:A.id,baseVersion:(await actor(A.id)).version,kind:'explore',text:'非talk',materialIds:[],topicId:T.id,topicEpoch:1}),'topic_kind',400);
 await rejected('POST','/runs/preflight',{...preBody,baseVersion:(await actor(A.id)).version,topicEpoch:9},'topic_epoch');
 await rejected('GET',path(A.id),undefined,'not_found',404,{owner:'foreign-owner'});
 await rejected('GET','/world?topics=0',undefined,'topic_input',400);await rejected('GET','/world?topics=1&topics=1',undefined,'topic_input',400);
 const ready=await send(A.id,'重命名不终止当前回应',T);T=await patch(T,{title:'合成任务A新名称'});eq(T.epoch,1);await complete(ready);
 let startedResolve,release;const started=new Promise(r=>startedResolve=r),gate=new Promise(r=>release=r);
 h.setCaller(async body=>{calls++;payload=JSON.parse(body.input[1].content);startedResolve();await gate;return response();});
 const currentA=await actor(A.id),pendingBody=op({selfId:A.id,baseVersion:currentA.version,kind:'talk',text:'A_ONLY_LATE_PENDING',materialIds:[],capabilityPolicy:'none',topicId:T.id,topicEpoch:T.epoch}),pending=request('POST','/runs',pendingBody);await started;
 const beforeStopCalls=calls;await request('POST','/runs',op({selfId:A.id,baseVersion:currentA.version,kind:'talk',text:'停一下',materialIds:[],topicId:U.id,topicEpoch:U.epoch}));eq(calls,beforeStopCalls);
 let pendingRun=(await world()).runs.find(r=>r.operationId===pendingBody.operationId);eq(pendingRun.status,'planning','Stopping B must not cancel A');
 T=await patch(T,{status:'archived'});eq(T.epoch,2);pendingRun=(await world()).runs.find(r=>r.id===pendingRun.id);eq(pendingRun.status,'cancelled');
 T=await patch(T,{status:'active'});eq(T.epoch,3);release();const late=(await pending).run;eq(late.status,'cancelled','Late response cannot revive across archive/reopen');ok(!(await world()).events.some(e=>e.runId===late.id&&e.type==='speech'));
 await rejected('POST','/drafts',{...draftA,operationId:crypto.randomUUID(),baseVersion:completedA.draft.version},'topic_epoch');
 await rejected('POST','/runs',op({selfId:A.id,baseVersion:(await actor(A.id)).version,kind:'talk',text:'旧epoch',materialIds:[],topicId:T.id,topicEpoch:1}),'topic_epoch');
 h.setCaller(async()=>{calls++;throw Error('synthetic provider failure');});const failed=await send(A.id,'失败后归档再开，不可旧epoch重试',T);eq(failed.status,'failed');T=await patch(T,{status:'archived'});await rejected('POST','/runs/'+failed.id+'/retry',op({}),'topic_epoch');T=await patch(T,{status:'active'});await rejected('POST','/runs/'+failed.id+'/retry',op({}),'topic_epoch');
 // Read-only archived draft/history remain in the selected topic; no model call.
 T=await patch(T,{status:'archived'});eq((await request('GET','/drafts?selfId='+A.id+'&topicId='+T.id)).draft.topicId,T.id);const history=await request('GET','/selves/'+A.id+'/history?topicId='+T.id);eq(history.topicId,T.id);ok(history.events.every(e=>e.topicId===T.id));ok(history.nextCursor);
 await rejected('GET','/selves/'+A.id+'/history?topicId='+U.id+'&cursor='+encodeURIComponent(history.nextCursor),undefined,'cursor_invalid',400);
 await rejected('GET','/selves/'+BH.id+'/history?topicId='+T.id,undefined,'topic_scope',404);
 const afterMeta=snapshot(),receiptAgain=await request('GET','/selves/'+A.id+'/topic-operations/'+topicCreate.operationId+'?generation=1');eq(receiptAgain,created);eq(snapshot(),afterMeta);
 console.log(JSON.stringify({passed:true,checks,httpRequests:requests,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,baseline:'outputs/a9/baseline.json',scope:'Actual HTTP/SQLite model-payload topic isolation, explicit shared long-term context, per-topic draft consumption, legacy compatibility, archive/rename/epoch races and bound history cursors. Not real provider semantics or physical-device validation.'}));
}finally{h.cleanup();}
