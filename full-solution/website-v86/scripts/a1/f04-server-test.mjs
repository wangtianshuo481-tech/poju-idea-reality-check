import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';

// Actual HTTP routes + service + isolated SQLite. Only identity/provider are synthetic.
let checks=0,calls=0,requests=0;const contexts=[];
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const op=()=>crypto.randomUUID();
const failedCaller=async body=>{calls++;contexts.push(JSON.parse(body.input[1].content));throw Error('synthetic network failure');};
const h=await createIslandHost({owner:'a1-retry-synthetic-owner',caller:failedCaller});
async function request(method,path,body,status=200){requests++;const response=await h.http(method,path,body);const data=await response.json();eq(response.status,status,`${method} ${path}: ${JSON.stringify(data.error??'')}`);return data;}
const mutation=(data={})=>({generation:1,operationId:op(),...data});
async function create(name,customSkills=[]){return request('POST','/workspaces',mutation({profileId:null,profileVersion:null,name,idea:'合成隔离测试',purpose:'验证原任务重试',situationTags:[],situationText:'仍在考虑，不作决定。',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation',...customSkills.map(x=>x.id)],customSkills,place:'atelier',color:'#558DA1',outfit:'everyday'}));}
async function start(selfId,text,skillId,materialIds=[]){const s=(await request('GET','/world')).selves.find(x=>x.id===selfId);return (await request('POST','/runs',mutation({selfId,baseVersion:s.version,kind:'talk',text,materialIds,capabilityPolicy:'none',...(skillId?{skillId}:{})}))).run;}
async function patch(w,changes){const s=(await request('GET','/world')).selves.find(x=>x.id===w.selfId);const {id,selfId,version,createdAt,updatedAt,profileSnapshot,...rest}=w;return(await request('PATCH','/workspaces/'+id,mutation({baseVersion:version,baseSelfVersion:s.version,...rest,...changes}))).workspace;}
const retry=(id,operationId=op(),status=200)=>request('POST','/runs/'+id+'/retry',{generation:1,operationId},status);
const raw=async id=>(await request('GET','/export')).data.runs.find(x=>x.id===id);
try{
  const method={id:'user-a1-method',name:'先问限制',description:'合成方法',instructions:'只问当前限制，不把考虑当决定。'};
  let {self:A,workspace:WA}=await create('合成A',[method]);
  const material=(await request('POST','/materials',mutation({selfId:A.id,title:'合成原材料',text:'只考虑工作日，不能周末。',attitude:'reference'}))).material;
  const original=await start(A.id,'原输入：仍在考虑，不接受周末。','situation',[material.id]);eq(original.status,'failed');
  const retryOp=op(),before=calls;const retried=(await retry(original.id,retryOp)).run;
  eq(retried.id,original.id,'retry keeps Run identity');eq(retried.attempt,2,'actual attempt increments');eq(calls,before+1);
  eq(contexts.at(-1).activeSkill.id,'situation');eq(contexts.at(-1).materials.find(x=>x.id===material.id).text,material.text);
  const world=await request('GET','/world');eq(world.runs.filter(x=>x.selfId===A.id).length,1,'one Run');eq(world.events.filter(x=>x.runId===original.id&&x.type==='user').length,1,'one original user event');
  await retry(original.id,retryOp);eq(calls,before+1,'same operation replay never calls provider twice');eq((await raw(original.id)).attempt,2);
  await retry(original.id);eq(calls,before+2,'explicit new attempt uses new operation');eq((await raw(original.id)).attempt,3);
  await request('PATCH','/materials/'+material.id,mutation({baseVersion:material.version,attitude:'different'}));
  let n=calls;let rejected=await retry(original.id,op(),409);eq(rejected.error.code,'material_selection_changed');eq(calls,n);

  const custom=await start(A.id,'按原方法重试。',method.id);eq(custom.status,'failed');
  WA=await patch(WA,{customSkills:[{...method,instructions:'新版方法，尚未确认采用。'}]});
  n=calls;rejected=await retry(custom.id,op(),409);eq(rejected.error.code,'skill_selection_changed');eq(calls,n,'changed method is never silently supplied');eq((await raw(custom.id)).attempt,1);
  const removed=await start(A.id,'失败后停用方法。','situation');
  WA=await patch(WA,{skills:WA.skills.filter(x=>x!=='situation')});
  n=calls;rejected=await retry(removed.id,op(),403);eq(rejected.error.code,'skill_not_enabled');eq(calls,n);

  const legacy=await start(A.id,'没有指定方法的旧式输入。');eq(legacy.status,'failed');
  // Historical pre-version-field representation, injected only into isolated SQLite.
  h.sql.prepare("UPDATE island_objects SET data=json_remove(data,'$._workspaceVersion','$._skillId') WHERE kind='run' AND id=?").run(legacy.id);
  const legacyRetry=(await retry(legacy.id)).run;eq(legacyRetry.id,legacy.id);eq(legacyRetry.attempt,2,'no-skill Run remains compatible');
  const {self:B}=await create('合成B');const other=await start(B.id,'B的原任务。','situation');
  let enter,release;const started=new Promise(r=>enter=r),gate=new Promise(r=>release=r);
  h.setCaller(async body=>{calls++;enter();await gate;throw Error('synthetic pending cancelled');});
  const inFlight=start(A.id,'A的新任务');await started;
  n=calls;rejected=await retry(legacy.id,op(),409);eq(rejected.error.code,'run_active');eq(calls,n,'same-self active task blocks retry');
  h.setCaller(failedCaller);await retry(other.id);eq(calls,n+1,'another self can retry independently');
  const pending=(await request('GET','/world')).runs.find(x=>x.selfId===A.id&&x.status==='planning');
  await request('POST','/runs/'+pending.id+'/stop',mutation());release();await inFlight;
  eq((await raw(pending.id)).status,'cancelled','late provider failure cannot revive cancelled task');
  const result={passed:true,checks,httpRequests:requests,syntheticProviderAttempts:calls,realProviderRequests:0,productionWrites:0,scope:'actual HTTP/service/isolated SQLite; no live provider or browser'};
  mkdirSync('outputs/a1',{recursive:true});writeFileSync('outputs/a1/f04-server-result.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}finally{h.cleanup();}
