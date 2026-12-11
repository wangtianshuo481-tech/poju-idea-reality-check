import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../../scripts/island-test-host.mjs';

// Actual HTTP route/service and isolated SQLite. Ready/failed runs are synthetic
// fixtures, so none of these transitions can call a model or a live endpoint.
let checks=0,providerCalls=0;
const eq=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const id=()=>crypto.randomUUID();
const hash=value=>createHash('sha256').update(value).digest('hex');
async function request(h,method,path,body){const response=await h.http(method,path,body);return {status:response.status,data:await response.json()};}
async function success(h,method,path,body){const result=await request(h,method,path,body);eq(result.status,200,`${method} ${path}: ${JSON.stringify(result.data)}`);return result.data;}
async function failure(h,method,path,body,status,code){const result=await request(h,method,path,body);eq(result.status,status);if(code)eq(result.data.error?.code,code);return result.data;}
const advance=(operationId=id(),expectedIndex=0)=>({generation:1,operationId,expectedIndex});
const snapshot=h=>({owners:h.sql.prepare('SELECT * FROM island_owners ORDER BY owner').all(),objects:h.sql.prepare('SELECT * FROM island_objects ORDER BY owner,generation,kind,id').all(),operations:h.sql.prepare('SELECT * FROM island_operations ORDER BY owner,generation,id').all(),quota:h.sql.prepare('SELECT * FROM island_quota ORDER BY owner,day').all()});
async function actor(h,name='合成分身'){return (await success(h,'POST','/selves',{generation:1,operationId:id(),idea:'只用于合成路由验证',name})).self;}
async function draft(h,selfId,text,baseVersion=0){return (await success(h,'POST','/drafts',{generation:1,operationId:id(),selfId,text,baseVersion})).draft;}
async function canonical(h,selfId){return (await success(h,'GET',`/drafts?selfId=${selfId}`)).draft;}
function put(h,kind,value){h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)').run(h.owner,1,kind,value.id,value.selfId,value.version||1,value.createdAt||new Date().toISOString(),JSON.stringify(value));}
function readyRun(h,self,input,{kind='talk',status='ready',otherSelf=null,index=0,actorId=self.id}={}){
 const time=new Date().toISOString(),runId=id(),inputEvent={id:id(),selfId:self.id,runId,type:'user',text:input,fictional:true,sourceIds:[],createdAt:time};
 const beats=[{actorId,action:'look',target:'window',line:'合成回应已校验；不是模型语义证据。',reason:'验证完成后的草稿消费',sourceIds:[]}];
 if(kind==='duet')beats.push({...beats[0],actorId:otherSelf.id,line:'第二个分身的合成回应。'});
 const run={id:runId,selfId:self.id,otherSelfId:otherSelf?.id||null,kind,status,input,version:2,index,beats,sceneNote:'',createdAt:time,updatedAt:time,generation:1,operationId:id(),attempt:1,_versions:{[self.id]:self.version,...(otherSelf?{[otherSelf.id]:otherSelf.version}:{})},_materials:{},_memories:{},_requestHash:hash('synthetic-draft-context'),_startedAt:time,_selectedMaterialIds:[],_inputEventId:inputEvent.id};
 put(h,'event',inputEvent);put(h,'run',run);return run;
}
async function withHost(test){const h=await createIslandHost({caller:async()=>{providerCalls++;throw Error('draft transition must not call provider');}});try{await test(h);}finally{h.faults.beforeRun=null;h.faults.beforeBatch=null;h.cleanup();}}

await withHost(async h=>{
 const A=await actor(h),sent='SYNTHETIC-SENT-TEXT：先比较条件，不作决定。',saved=await draft(h,A.id,sent),run=readyRun(h,A,sent),step=advance();
 const before=snapshot(h),result=await success(h,'POST',`/runs/${run.id}/advance`,step);eq(result.run.status,'completed');eq(result.run.index,1);
 const cleared=await canonical(h,A.id);eq(cleared.text,'','accepted first talk beat consumes exactly matching canonical draft');eq(cleared.version,saved.version+1);eq(cleared.operationId,step.operationId);eq(cleared.selfId,A.id);ok(Date.parse(cleared.updatedAt)>=Date.parse(saved.updatedAt));
 const world=await success(h,'GET','/world');eq(world.drafts.find(value=>value.selfId===A.id),cleared,'refresh reads the same cleared canonical draft');
 const after=snapshot(h);eq(after.owners[0].revision,before.owners[0].revision+1,'talk, events, self and draft share one owner CAS');eq(after.operations.length,before.operations.length+1);
 // A duplicate advance acknowledgement must not consume a later composer value.
 const later=await draft(h,A.id,'SYNTHETIC-NEW-DRAFT：新的原话必须保留。',cleared.version),beforeReplay=snapshot(h);
 const replay=await success(h,'POST',`/runs/${run.id}/advance`,step);eq(replay.run.index,1);eq(await canonical(h,A.id),later);eq(snapshot(h),beforeReplay,'same advance operation cannot clear a later draft or revise storage again');
});

for(const [input,newer]of [
 ['SYNTHETIC-PREFIX：前半句相同。','SYNTHETIC-PREFIX：前半句相同。后半句是新输入。'],
 ['SYNTHETIC-WHITESPACE：完整原话','SYNTHETIC-WHITESPACE：完整原话 '],
 ['SYNTHETIC-WHITESPACE：完整原话',' SYNTHETIC-WHITESPACE：完整原话'],
 ['SYNTHETIC-OTHER：原话','完全不同的新原话'],
])await withHost(async h=>{
 const A=await actor(h),old=await draft(h,A.id,input),run=readyRun(h,A,input),current=await draft(h,A.id,newer,old.version);
 await success(h,'POST',`/runs/${run.id}/advance`,advance());eq(await canonical(h,A.id),current,'newer text is compared in full, without prefix matching or whitespace normalization');
});

for(const status of ['failed','cancelled'])await withHost(async h=>{
 const A=await actor(h),text=`SYNTHETIC-${status}原话`,saved=await draft(h,A.id,text),run=readyRun(h,A,text,{status}),before=snapshot(h);
 await failure(h,'POST',`/runs/${run.id}/advance`,advance(),409,'run_not_active');eq(await canonical(h,A.id),saved);eq(snapshot(h),before,'failed/cancelled transition cannot consume a draft');
});
await withHost(async h=>{
 const A=await actor(h),text='SYNTHETIC-STOP原话',saved=await draft(h,A.id,text),run=readyRun(h,A,text);
 const stopped=await success(h,'POST',`/runs/${run.id}/stop`,{generation:1,operationId:id()});eq(stopped.run.status,'cancelled');eq(await canonical(h,A.id),saved,'explicit stop preserves the original composer draft');
});
for(const kind of ['explore','duet'])await withHost(async h=>{
 const A=await actor(h),B=kind==='duet'?await actor(h,'第二个合成分身'):null,text=`SYNTHETIC-${kind}原话`,saved=await draft(h,A.id,text),run=readyRun(h,A,text,{kind,otherSelf:B});
 await success(h,'POST',`/runs/${run.id}/advance`,advance());eq(await canonical(h,A.id),saved,'only single-self talk can consume the matching draft');
});
await withHost(async h=>{
 const A=await actor(h),B=await actor(h,'合成B'),text='SYNTHETIC-FOREIGN-ACTOR',saved=await draft(h,A.id,text),run=readyRun(h,A,text,{actorId:B.id});
 await success(h,'POST',`/runs/${run.id}/advance`,advance());eq(await canonical(h,A.id),saved,'a first beat for another actor cannot consume the initiating self draft');
});
await withHost(async h=>{
 const A=await actor(h),B=await actor(h,'合成B'),text='SYNTHETIC-TALK-WITH-SECOND-SELF',saved=await draft(h,A.id,text),run=readyRun(h,A,text,{otherSelf:B});
 await success(h,'POST',`/runs/${run.id}/advance`,advance());eq(await canonical(h,A.id),saved,'a legacy talk carrying a second self is not treated as single-self talk');
});
await withHost(async h=>{
 const A=await actor(h),text='SYNTHETIC-LATER-BEAT',saved=await draft(h,A.id,text),run=readyRun(h,A,text,{index:1,status:'running'});run.beats.push({...run.beats[0],line:'合成的后续一拍'});
 h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='run' AND id=?").run(JSON.stringify(run),h.owner,run.id);
 await success(h,'POST',`/runs/${run.id}/advance`,advance(id(),1));eq(await canonical(h,A.id),saved,'later legacy talk beats never consume the composer again');
});
await withHost(async h=>{
 const A=await actor(h),run=readyRun(h,A,'SYNTHETIC-NO-DRAFT');await success(h,'POST',`/runs/${run.id}/advance`,advance());eq(await canonical(h,A.id),null,'an accepted reply never creates a missing draft object');
});
await withHost(async h=>{
 const A=await actor(h),saved=await draft(h,A.id,''),run=readyRun(h,A,'');await success(h,'POST',`/runs/${run.id}/advance`,advance());eq(await canonical(h,A.id),saved,'an already empty draft does not gain a version or operation');
});
await withHost(async h=>{
 const A=await actor(h),B=await actor(h,'合成B'),text='SYNTHETIC-CORRUPT-DRAFT-SCOPE',saved=await draft(h,A.id,text),run=readyRun(h,A,text),corrupted={...saved,selfId:B.id};
 h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='draft' AND id=?").run(JSON.stringify(corrupted),h.owner,A.id);
 await success(h,'POST',`/runs/${run.id}/advance`,advance());await failure(h,'GET',`/drafts?selfId=${A.id}`,undefined,409,'draft_scope');eq(JSON.parse(h.sql.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=1 AND kind='draft' AND id=?").get(h.owner,A.id).data),corrupted,'a damaged draft payload cannot be consumed or returned under a different self key');
});

await withHost(async h=>{
 const A=await actor(h),text='SYNTHETIC-ROLLBACK原话',saved=await draft(h,A.id,text),run=readyRun(h,A,text),step=advance(),before=snapshot(h);let reachedDraftWrite=false;
 h.faults.beforeRun=(query,values)=>{if(query.startsWith('INSERT INTO island_objects')&&values[2]==='draft'){reachedDraftWrite=true;throw Error('injected draft write failure');}};
 try{await failure(h,'POST',`/runs/${run.id}/advance`,step,503,'storage_error');}finally{h.faults.beforeRun=null;}
 ok(reachedDraftWrite,'test fault reaches the atomic draft write');eq(snapshot(h),before,'draft storage fault rolls back Run, Self, action, speech, revision and operation');eq(await canonical(h,A.id),saved);
 const retried=await success(h,'POST',`/runs/${run.id}/advance`,step);eq(retried.run.status,'completed');eq((await canonical(h,A.id)).text,'','same operation remains usable after transaction rollback');
});
await withHost(async h=>{
 const A=await actor(h),text='SYNTHETIC-CAS-SENT原话',saved=await draft(h,A.id,text),run=readyRun(h,A,text),step=advance(),before=snapshot(h);let raced=false,newer;
 h.faults.beforeBatch=async()=>{if(raced)return;raced=true;h.faults.beforeBatch=null;newer=await draft(h,A.id,'SYNTHETIC-CONCURRENT-NEW原话',saved.version);};
 try{await failure(h,'POST',`/runs/${run.id}/advance`,step,409,'world_changed');}finally{h.faults.beforeBatch=null;}
 ok(raced,'new draft is committed after advance reads and before its CAS');eq(await canonical(h,A.id),newer,'losing advance preserves the concurrent new canonical draft');
 const after=snapshot(h);eq(after.owners[0].revision,before.owners[0].revision+1);eq(after.operations.length,before.operations.length+1,'only the concurrent draft operation commits');ok(!after.operations.some(value=>value.id===step.operationId));
 const raw=JSON.parse(after.objects.find(value=>value.kind==='run'&&value.id===run.id).data);eq(raw.status,'ready');eq(raw.index,0);eq(raw.version,run.version);
 eq(after.objects.filter(value=>value.kind==='event').length,before.objects.filter(value=>value.kind==='event').length,'CAS failure creates no action or speech');eq(JSON.parse(after.objects.find(value=>value.kind==='self'&&value.id===A.id).data).version,A.version);
});
eq(providerCalls,0);
console.log(JSON.stringify({passed:true,checks,database:'actual isolated SQLite',routes:'actual HTTP route',identity:'synthetic',providerCalls,realProviderCalls:0,productionWrites:0}));
