import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../../scripts/island-test-host.mjs';

let checks=0,providerCalls=0;
const eq=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const id=()=>crypto.randomUUID();
const hash=value=>createHash('sha256').update(value).digest('hex');
async function send(h,method,path,body,options){const r=await h.http(method,path,body,options);return{status:r.status,data:await r.json()};}
async function success(h,method,path,body){const r=await send(h,method,path,body);eq(r.status,200,`${method} ${path}: ${JSON.stringify(r.data)}`);return r.data;}
const postDraft=(h,selfId,text,baseVersion=0)=>success(h,'POST','/drafts',{generation:1,operationId:id(),selfId,text,baseVersion});
const canonical=async(h,selfId)=>(await success(h,'GET',`/drafts?selfId=${selfId}`)).draft;
const snapshot=h=>({owners:h.sql.prepare('SELECT * FROM island_owners ORDER BY owner').all(),objects:h.sql.prepare('SELECT * FROM island_objects ORDER BY owner,generation,kind,id').all(),operations:h.sql.prepare('SELECT * FROM island_operations ORDER BY owner,generation,id').all(),quotas:h.sql.prepare('SELECT * FROM island_quota ORDER BY owner,day').all()});
function put(h,kind,value){h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)').run(h.owner,1,kind,value.id,value.selfId,value.version||1,value.createdAt||new Date().toISOString(),JSON.stringify(value));}
async function setup(h,input,patch={}){
 const self=(await success(h,'POST','/selves',{generation:1,operationId:id(),name:'合成回执分身',idea:'合成路由测试，不是本人经历'})).self;
 const at=new Date().toISOString(),runId=id(),event={id:id(),selfId:self.id,type:'user',text:input,fictional:true,createdAt:at,runId,profileContextVersion:1};
 const run={id:runId,selfId:self.id,otherSelfId:null,kind:'talk',status:'ready',input,version:2,index:0,beats:[{actorId:self.id,action:'look',target:'window',line:'固定合成回应，非真实模型证据。',reason:'合成提交',sourceIds:[]}],sceneNote:'',createdAt:at,updatedAt:at,generation:1,profileContextVersion:1,operationId:id(),attempt:1,_versions:{[self.id]:self.version},_materials:{},_memories:{},_requestHash:hash('synthetic-context'),_startedAt:at,_selectedMaterialIds:[],_inputEventId:event.id,...patch};
 put(h,'event',event);put(h,'run',run);return{self,run};
}
const step=(operationId=id(),expectedIndex=0)=>({generation:1,operationId,expectedIndex});
async function withHost(test){const h=await createIslandHost({caller:async()=>{providerCalls++;throw Error('No provider is needed for a prepared synthetic Run');}});try{await test(h);}finally{h.faults.beforeRun=null;h.faults.beforeBatch=null;h.cleanup();}}

await withHost(async h=>{
 const text='合成已发送原文：只考虑，不申请。',{self,run}=await setup(h,text),saved=(await postDraft(h,self.id,text)).draft,op=step(),before=snapshot(h);
 const result=await success(h,'POST',`/runs/${run.id}/advance`,op),actual=await canonical(h,self.id);
 eq(result.run.status,'completed');eq(result.draft,actual,'the response returns the exact committed Draft, not an inferred version');eq(result.draft.text,'');eq(result.draft.version,saved.version+1);eq(result.draft.operationId,op.operationId);eq(result.draft.selfId,self.id);
 const after=snapshot(h);eq(after.owners[0].revision,before.owners[0].revision+1);eq(after.operations.length,before.operations.length+1,'no additional write or response-only synthetic record');
 const nextText='发送中继续填写的新原文，不能被旧回执清除。';
 const next=(await postDraft(h,self.id,nextText,result.draft.version)).draft;eq(next.version,result.draft.version+1,'new text can flush with the real consumed version without guessing');
 const beforeReplay=snapshot(h),replay=await success(h,'POST',`/runs/${run.id}/advance`,op);
 eq(replay.draft,result.draft,'duplicate acknowledgement retains the original operation receipt');ok(replay.draft.version<next.version,'replay must not impersonate the current newer draft');eq(await canonical(h,self.id),next);eq(snapshot(h),beforeReplay,'replaying the receipt changes no newer input, event or owner revision');
 const foreign=await send(h,'POST',`/runs/${run.id}/advance`,op,{owner:'another-synthetic-owner'});eq(foreign.status,404);ok(!foreign.data.draft,'another owner cannot read the draft receipt');
 const oldGen=await send(h,'POST',`/runs/${run.id}/advance`,{...op,generation:2});eq(oldGen.status,409);ok(!oldGen.data.draft,'wrong generation cannot read the receipt');
 const row=h.sql.prepare('SELECT data FROM island_operations WHERE owner=? AND generation=1 AND id=?').get(h.owner,op.operationId),stored=JSON.parse(row.data);
 for(const change of [value=>delete value.draft,value=>value.draft.selfId='foreign-self',value=>value.draft.text='不允许从损坏回执泄漏的原文',value=>value.draft.operationId='wrong-receipt-operation',value=>value.draft.version=999]){
  const bad=structuredClone(stored);change(bad);h.sql.prepare('UPDATE island_operations SET data=? WHERE owner=? AND generation=1 AND id=?').run(JSON.stringify(bad),h.owner,op.operationId);
  try{const replay=await success(h,'POST',`/runs/${run.id}/advance`,op);ok(!Object.hasOwn(replay,'draft'),'missing, foreign or invalid old receipt is never filled from the current draft');eq(await canonical(h,self.id),next);}finally{h.sql.prepare('UPDATE island_operations SET data=? WHERE owner=? AND generation=1 AND id=?').run(row.data,h.owner,op.operationId);}
 }
});

for(const mode of ['missing','empty','different','prefix','space','explore','duet','foreign-actor','later-beat'])await withHost(async h=>{
 const input=mode==='empty'?'':'合成完整原句。';
 const patch=mode==='explore'?{kind:'explore'}:mode==='duet'?{kind:'duet'}:{};
 const {self,run}=await setup(h,input,patch);let saved;
 if(mode!=='missing')saved=(await postDraft(h,self.id,mode==='empty'?'':mode==='different'?'另一段完整新原话':mode==='prefix'?input+'更多新字':mode==='space'?input+' ':input)).draft;
 if(mode==='duet'||mode==='foreign-actor'){
  const b=(await success(h,'POST','/selves',{generation:1,operationId:id(),idea:'另一个合成分身，不共享草稿'})).self;
  if(mode==='duet'){run.otherSelfId=b.id;run._versions[b.id]=b.version;run.beats.push({...run.beats[0],actorId:b.id});}else run.beats[0].actorId=b.id;
 }
 if(mode==='later-beat'){run.index=1;run.status='running';run.beats.push({...run.beats[0]});}
 if(['duet','foreign-actor','later-beat'].includes(mode))h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='run' AND id=?").run(JSON.stringify(run),h.owner,run.id);
 const op=step(id(),run.index),response=await success(h,'POST',`/runs/${run.id}/advance`,op);ok(!Object.hasOwn(response,'draft'),`${mode} did not actually consume a draft and must not return a receipt`);eq(await canonical(h,self.id),saved??null);
 const replay=await success(h,'POST',`/runs/${run.id}/advance`,op);ok(!Object.hasOwn(replay,'draft'),'non-consumption replay does not fabricate a receipt');eq(await canonical(h,self.id),saved??null);
});

for(const mode of ['storage-fault','newer-draft-cas'])await withHost(async h=>{
 const text='合成一致原文。',{self,run}=await setup(h,text),saved=(await postDraft(h,self.id,text)).draft,op=step(),before=snapshot(h);let concurrent;
 if(mode==='storage-fault')h.faults.beforeRun=(sql,values)=>{if(sql.startsWith('INSERT INTO island_objects')&&values[2]==='draft')throw Error('injected receipt transaction fault');};
 else h.faults.beforeBatch=async()=>{h.faults.beforeBatch=null;concurrent=(await postDraft(h,self.id,'同scope另一份更新输入。',saved.version)).draft;};
 try{const failed=await send(h,'POST',`/runs/${run.id}/advance`,op);eq(failed.status,mode==='storage-fault'?503:409);ok(!failed.data.draft,'failed commit has no successful consumption receipt');}finally{h.faults.beforeRun=null;h.faults.beforeBatch=null;}
 if(mode==='storage-fault'){eq(snapshot(h),before);const retry=await success(h,'POST',`/runs/${run.id}/advance`,op);eq(retry.draft,await canonical(h,self.id));}
 else{eq(await canonical(h,self.id),concurrent);const retry=await success(h,'POST',`/runs/${run.id}/advance`,op);ok(!Object.hasOwn(retry,'draft'),'retry sees the newer different text and does not consume it');eq(await canonical(h,self.id),concurrent);}
});

eq(providerCalls,0);
console.log(JSON.stringify({passed:true,checks,actualHTTP:true,isolatedSQLite:true,syntheticIdentityProvider:true,providerCalls,realProviderCalls:0,productionWrites:0,scope:'Only committed exact draft consumption returns original scoped receipt; missing/legacy/nonconsumed/fault/CAS paths never invent one.'}));
