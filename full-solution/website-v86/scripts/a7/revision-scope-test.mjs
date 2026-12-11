import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';

// Product HTTP routes and isolated SQLite; the provider and all identities/text
// are synthetic. Legacy failed rows exercise the retry guard independently of
// the new request guard that now prevents their creation.
let checks=0,calls=0,httpRequests=0;const contexts=[];
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const id=()=>crypto.randomUUID(),mut=fields=>({generation:1,operationId:id(),...fields});
const privateText='A_PRIVATE_ORIGINAL_SENTINEL：仅考虑，尚未决定；不接受周末。';
const h=await createIslandHost({owner:'a7-revision-scope-synthetic',caller:async body=>{
 calls++;const context=JSON.parse(body.input[1].content);contexts.push(context);
 const value=context.kind==='talk'?{blocks:[{kind:'paragraph',text:'合成旧稿，仅供修订范围检查。',sourceIds:[],segmentIds:[]}],nextActions:[]}:{sceneNote:'隔离合成共同场景。',beats:context.actors.map(actor=>({actorId:actor.id,action:'look',target:actor.position,line:'合成共同回应，不读取私人旧条件。',reason:'仅验证白名单与供给范围。',sourceIds:[]}))};
 return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}],usage:{input_tokens:10,output_tokens:10,total_tokens:20}};
}});
async function req(method,path,body,status=200){httpRequests++;const response=await h.http(method,path,body),data=await response.json();eq(response.status,status,JSON.stringify(data.error));return data;}
const world=()=>req('GET','/world');
const snapshot=()=>JSON.stringify(Object.fromEntries(['island_owners','island_objects','island_operations','island_quota'].map(table=>[table,h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()])));
const wrapper=event=>`请继续修改这份成果（原记录 ${event.id}）：\n${event.text}\n只修改语气。`;
try{
 const A=(await req('POST','/selves',mut({name:'合成A',idea:'只讨论，不自动共享旧私聊'}))).self;
 const B=(await req('POST','/selves',mut({name:'合成B',idea:'独立分身'}))).self;
 const root=(await req('POST','/runs',mut({selfId:A.id,baseVersion:A.version,kind:'talk',text:privateText,materialIds:[],capabilityPolicy:'none'}))).run;
 eq(root.status,'ready');await req('POST',`/runs/${root.id}/advance`,mut({expectedIndex:0}));
 const current=await world(),actor=current.selves.find(s=>s.id===A.id),speech=current.events.find(e=>e.runId===root.id&&e.type==='speech');ok(speech);
 const detail=await req('GET',`/selves/${A.id}/records/${speech.id}`);ok(detail.revision?.ownerInputs.some(input=>input.spans.some(span=>span.text===privateText)),'The target is a valid A result with traceable private original input');
 for(const kind of ['duet','explore']){
  const before=snapshot(),beforeCalls=calls;
  const rejected=await req('POST','/runs',mut({selfId:A.id,baseVersion:actor.version,kind,text:wrapper(speech),materialIds:[],...(kind==='duet'?{otherSelfId:B.id}:{})}),400);
  eq(rejected.error.code,'continuation_kind',kind+' explicitly rejects the revision marker');
  eq(calls,beforeCalls,kind+' rejection is before provider dispatch');
  eq(snapshot(),before,kind+' rejection cannot create events, runs, operations or quota rows');
 }
 const stored=(await req('GET','/export')).data.runs.find(run=>run.id===root.id);
 const insert=h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,1,?,?,?,?,?,?)');
 for(const kind of ['duet','explore']){
  const runId='legacy-'+kind+'-revision',inputId='legacy-'+kind+'-input',text=wrapper(speech),stamp='2026-11-03T00:00:00.000Z';
  const input={id:inputId,selfId:A.id,runId,type:'user',text,createdAt:stamp,fictional:true,sourceIds:[speech.id],profileContextVersion:1};
  const run={...stored,id:runId,kind,status:'failed',error:{code:'interrupted',message:'合成旧式失败任务'},input:text,beats:[],index:0,operationId:'legacy-'+kind+'-operation',_inputEventId:inputId,otherSelfId:kind==='duet'?B.id:null,_versions:{[A.id]:actor.version,...(kind==='duet'?{[B.id]:B.version}:{})},_lifecycleVersions:{[A.id]:0,...(kind==='duet'?{[B.id]:0}:{})},createdAt:stamp,updatedAt:stamp};
  for(const [type,value]of [['event',input],['run',run]])insert.run(h.owner,type,value.id,A.id,value.version??1,value.createdAt,JSON.stringify(value));
  const before=snapshot(),beforeCalls=calls;
  const rejected=await req('POST',`/runs/${runId}/retry`,mut({}),409);
  eq(rejected.error.code,'continuation_changed',kind+' legacy retry cannot restore private revision sources');
  eq(calls,beforeCalls);eq(snapshot(),before,'Legacy '+kind+' rejection cannot reserve quota or mutate the saved attempt');
 }
 const beforeNormal=await world(),normal=(await req('POST','/runs',mut({selfId:A.id,baseVersion:actor.version,otherSelfId:B.id,kind:'duet',text:'合成：一起讨论窗边看书，不引用各自旧私聊。',materialIds:[]}))).run;
 eq(normal.status,'ready');eq(calls,2,'Only the original talk and ordinary duet reach the synthetic provider');
 const supplied=contexts.at(-1);eq(supplied.kind,'duet');eq(supplied.events,[],'Ordinary duet preserves its empty private history supply');eq(supplied.memories,[],'Ordinary duet preserves its empty private memory supply');
 ok(!Object.hasOwn(supplied,'revision'),'Ordinary duet does not acquire revision metadata');ok(!JSON.stringify(supplied).includes(privateText),'A original private condition is not present anywhere in the shared request');
 const afterNormal=await world();eq(afterNormal.memories,beforeNormal.memories,'Ordinary duet does not create durable memories');
 console.log(JSON.stringify({passed:true,checks,httpRequests,syntheticProviderCalls:calls,rejectedProviderCalls:0,realProviderCalls:0,productionWrites:0,scope:'actual HTTP/SQLite; new duet/explore revision requests and old failed-kind retries reject before writes/quota/provider, while ordinary duet still excludes private history and memories'}));
}finally{h.cleanup();}
