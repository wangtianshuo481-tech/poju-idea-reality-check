import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../../scripts/island-test-host.mjs';

// Actual product routes and SQLite, with synthetic identities and provider only.
// No live credential, provider or production data is read by this test.
let checks=0;
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const ok=(a,label)=>{assert.ok(a,label);checks++;};
const op=()=>crypto.randomUUID();
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const requests=[];
let failNext=false;
const mock=async body=>{
  const context=JSON.parse(body.input[1].content);
  requests.push(context);
  if(failNext){failNext=false;throw Error('synthetic transport failure');}
  return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成回答：保留当前限制，不把考虑当决定。',sourceIds:context.materials.filter(m=>m.bodyProvided).map(m=>m.id).slice(0,1),segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:10,output_tokens:5,total_tokens:15}};
};
const h=await createIslandHost({owner:'chat-readiness-owner',caller:mock});
const profile=(label,about)=>({generation:1,operationId:op(),label,roles:['上班族'],stage:'只是好奇',region:'',interests:['写作与表达'],strengths:[],constraints:['保留当前工作'],about,communication:'natural',documents:[]});
const methodA={id:'user-one-question',name:'一次只问一句',description:'A的合成方法',instructions:'A_METHOD_ONLY:一次只问一个问题，不制定任务。'};
const methodB={...methodA,instructions:'B_PRIVATE_METHOD_SENTINEL:只属于B，不得供给A。'};
const fields=(purpose,methods)=>({purpose,situationTags:['有件事想聊聊'],situationText:purpose+'；只是考虑，不是决定。',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation','source-check',...methods.map(m=>m.id)],customSkills:methods});
async function createWorkspace(p,purpose,methods){return h.call('POST','/workspaces',{generation:1,operationId:op(),profileId:p.id,profileVersion:p.version,name:purpose,idea:purpose,place:'atelier',color:'#558DA1',outfit:'everyday',...fields(purpose,methods)});}
const rawRun=async id=>(await h.call('GET','/export')).data.runs.find(r=>r.id===id);
const current=async id=>(await h.call('GET','/world')).selves.find(s=>s.id===id);
async function start(selfId,skillId,text,materialIds=[]){const a=await current(selfId);return (await h.call('POST','/runs',{generation:1,operationId:op(),selfId,baseVersion:a.version,kind:'talk',text,materialIds,...(skillId?{skillId}:{})})).run;}
async function patchWorkspace(w,changes){const actor=await current(w.selfId);const {id,selfId,version,createdAt,updatedAt,profileSnapshot,...rest}=w;return (await h.call('PATCH','/workspaces/'+id,{generation:1,operationId:op(),baseVersion:version,baseSelfVersion:actor.version,...rest,...changes})).workspace;}
async function expectError(fn,code){await assert.rejects(fn,e=>e.code===code,code);checks++;}
try{
  const pa=(await h.call('POST','/profiles',profile('合成身份A','A_PROFILE_CURRENT_ONLY'))).profile;
  const pb=(await h.call('POST','/profiles',profile('合成身份B','B_PRIVATE_PROFILE_SENTINEL'))).profile;
  let {self:A,workspace:WA}=await createWorkspace(pa,'A_CURRENT_SITUATION_ONLY',[methodA]);
  const {self:B}=await createWorkspace(pb,'B_PRIVATE_SITUATION_SENTINEL',[methodB]);
  const ma=(await h.call('POST','/materials',{generation:1,operationId:op(),selfId:A.id,title:'A合成原件',text:'A_SELECTED_MATERIAL_ONLY，不作本人经历。',attitude:'different'})).material;
  await h.call('POST','/materials',{generation:1,operationId:op(),selfId:B.id,title:'B_PRIVATE_MATERIAL_SENTINEL',text:'B_PRIVATE_MATERIAL_SENTINEL，不得跨分身供给。'});
  const pc=(await h.call('POST','/profiles',profile('合成身份C','C_UNAUTHORIZED_OWNER_SENTINEL'),{owner:'other-chat-owner'})).profile;
  ok(pc.id,'separate owner fixture exists');

  failNext=true;
  let run=await start(A.id,'situation','合成原话：我只考虑周末写作，不辞职。',[ma.id]);
  eq(run.status,'failed','transport failure is persisted, not a fake reply');
  eq(requests.at(-1).activeSkill.id,'situation','first request has explicitly chosen skill');
  const firstHash=(await rawRun(run.id))._requestHash;
  const firstInput=(await h.call('GET','/world')).events.find(e=>e.runId===run.id&&e.type==='user');
  ok(firstInput,'failed request retains original input event');
  run=(await h.call('POST','/runs/'+run.id+'/retry',{generation:1,operationId:op()})).run;
  const retried=requests.at(-1),retriedRaw=await rawRun(run.id);
  console.log(JSON.stringify({fixture:'selected-skill-transport-retry',retrySkillRestored:retried.activeSkill?.id==='situation',retryContextHashMatches:retriedRaw._requestHash===hash(retried)}));
  eq(retried.activeSkill?.id,'situation','same-run retry must retain the explicitly chosen skill');
  eq(retriedRaw._requestHash,hash(retried),'stored context fingerprint matches actual retry supply');
  ok(retriedRaw._requestHash!==firstHash,'retry context fingerprint changes when persisted original enters context');
  eq(retriedRaw._skillId,'situation','chosen skill survives private persistence');
  ok(!('_skillId' in run),'internal skill binding is not public Run data');
  eq(retried.workspace.profile.id,pa.id,'current authorized identity supplied');
  eq(retried.workspace.situation.text,WA.situationText,'current situation supplied');
  eq(retried.materials.find(m=>m.id===ma.id).text,ma.text,'explicit selected material supplied');
  eq(retried.materials.find(m=>m.id===ma.id).attitude,'different','different attitude preserved');
  for(const sentinel of ['B_PRIVATE_PROFILE_SENTINEL','B_PRIVATE_SITUATION_SENTINEL','B_PRIVATE_METHOD_SENTINEL','B_PRIVATE_MATERIAL_SENTINEL','C_UNAUTHORIZED_OWNER_SENTINEL'])ok(!JSON.stringify(retried).includes(sentinel),'other self/owner not supplied: '+sentinel);
  eq((await h.call('GET','/world')).events.filter(e=>e.runId===run.id&&e.type==='user').length,1,'retry cannot duplicate original input');
  await h.call('POST','/runs/'+run.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});
  let refreshed=await h.call('GET','/world');
  eq(refreshed.events.filter(e=>e.runId===run.id&&e.type==='speech').length,1,'accepted reply persists for refresh');
  eq(refreshed.events.find(e=>e.id===firstInput.id).text,firstInput.text,'refresh preserves original');

  failNext=true;
  const customFailed=await start(A.id,methodA.id,'合成原话：请按我的方法先问一句。');
  eq(customFailed.status,'failed');
  eq(requests.at(-1).activeSkill.instructions,methodA.instructions);
  const customRetry=(await h.call('POST','/runs/'+customFailed.id+'/retry',{generation:1,operationId:op()})).run;
  eq(requests.at(-1).activeSkill.instructions,methodA.instructions,'custom method stays in A across retry');
  eq((await rawRun(customRetry.id))._skillId,methodA.id);
  eq((await rawRun(customRetry.id))._requestHash,hash(requests.at(-1)));
  ok(!JSON.stringify(requests.at(-1)).includes('B_PRIVATE_METHOD_SENTINEL'));
  await h.call('POST','/runs/'+customRetry.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});

  failNext=true;
  const removedBuiltin=await start(A.id,'situation','合成原话：失败后移除这个技能。');
  WA=await patchWorkspace(WA,{skills:WA.skills.filter(id=>id!=='situation')});
  const beforeRemovedCalls=requests.length,beforeRemovedQuota=(await h.call('GET','/world')).ai.usedToday;
  await expectError(()=>h.call('POST','/runs/'+removedBuiltin.id+'/retry',{generation:1,operationId:op()}),'skill_not_enabled');
  eq(requests.length,beforeRemovedCalls,'removed builtin never reaches provider');
  eq((await h.call('GET','/world')).ai.usedToday,beforeRemovedQuota,'rejected retry does not reserve quota');
  eq((await rawRun(removedBuiltin.id)).attempt,1,'rejected retry leaves original failed attempt intact');

  failNext=true;
  const removedCustom=await start(A.id,methodA.id,'合成原话：失败后移除本人方法。');
  WA=await patchWorkspace(WA,{skills:WA.skills.filter(id=>id!==methodA.id),customSkills:[]});
  const beforeCustomCalls=requests.length;
  await expectError(()=>h.call('POST','/runs/'+removedCustom.id+'/retry',{generation:1,operationId:op()}),'skill_not_enabled');
  eq(requests.length,beforeCustomCalls,'removed custom method never reaches provider');
  const beforeOtherCalls=requests.length;
  await expectError(()=>h.call('GET','/runs/'+run.id,undefined,{owner:'other-chat-owner'}),'not_found');
  eq(requests.length,beforeOtherCalls,'unauthorized owner cannot trigger provider by reading a Run');
  const bRun=await start(B.id,'situation','合成B：只考虑观察，不作决定。');
  const bContext=requests.at(-1);
  eq(bContext.workspace.profile.id,pb.id);
  ok(!JSON.stringify(bContext).includes('A_PROFILE_CURRENT_ONLY'),'B request does not read A profile');
  ok(!JSON.stringify(bContext).includes('A_SELECTED_MATERIAL_ONLY'),'B request does not read A material');
  ok(!JSON.stringify(bContext).includes('A_METHOD_ONLY'),'B request does not read A custom method');
  await h.call('POST','/runs/'+bRun.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});

  failNext=true;
  const legacyRun=await start(A.id,undefined,'合成原话：没有选中特定技能的旧式请求。');
  eq(legacyRun.status,'failed');
  ok(!('_skillId' in await rawRun(legacyRun.id)),'requests without selected skill keep old representation');
  const backup=await h.call('GET','/export');
  const restored=await createIslandHost({owner:'chat-readiness-restored-owner',caller:mock});
  try{
    const callsBeforeRestore=requests.length;
    await restored.call('POST','/import',{generation:1,operationId:op(),backup});
    eq(requests.length,callsBeforeRestore,'restore cannot call provider');
    const copy=await restored.call('GET','/export');
    eq(copy.generation,2);
    for(const source of backup.data.runs){
      const saved=copy.data.runs.find(r=>r.id===source.id);
      eq(saved._skillId,source._skillId,'selected skill survives full export/import');
      eq(saved._requestHash,source._requestHash,'attempt fingerprint survives full export/import');
      eq(saved.generation,2,'restored Run belongs to new generation');
    }
    eq(copy.data.workspaces,backup.data.workspaces,'restore preserves current method scope');
    const publicWorld=await restored.call('GET','/world');
    ok(publicWorld.runs.every(r=>!('_skillId' in r)),'public restored Runs do not expose private skill field');
    await expectError(()=>restored.call('POST','/runs/'+removedCustom.id+'/retry',{generation:2,operationId:op()}),'skill_not_enabled');
    eq(requests.length,callsBeforeRestore,'historical removed method cannot run after restore');
    const retriedLegacy=(await restored.call('POST','/runs/'+legacyRun.id+'/retry',{generation:2,operationId:op()})).run;
    eq(retriedLegacy.status,'ready','old failed Run without skill binding remains retryable');
    eq(requests.at(-1).activeSkill,undefined,'unknown old method is not fabricated');
    const legacyRaw=(await restored.call('GET','/export')).data.runs.find(r=>r.id===legacyRun.id);
    eq(legacyRaw._requestHash,hash(requests.at(-1)),'legacy retry records actual new fingerprint');
  }finally{restored.cleanup();}
  const legacyBackup=structuredClone(backup);
  for(const r of legacyBackup.data.runs){delete r._skillId;delete r.contextReceipt;delete r.replyEvidence;delete r.sourceSegments;}
  const old=await createIslandHost({owner:'chat-readiness-old-format'});
  try{
    await old.call('POST','/import',{generation:1,operationId:op(),backup:legacyBackup});
    eq((await old.call('GET','/export')).data.runs.length,backup.data.runs.length,'strict schema accepts earlier Runs without new optional field');
  }finally{old.cleanup();}
  // Inject only the isolated stored start time; exercise the real HTTP expiry route
  // without waiting 90 wall-clock seconds or contacting a provider.
  let expireRelease,expireStarted,expireCalls=0;
  const expireGate=new Promise(r=>expireRelease=r),expireReady=new Promise(r=>expireStarted=r);
  const expiry=await createIslandHost({owner:'chat-expiry-isolated-owner',caller:async body=>{expireCalls++;expireStarted();await expireGate;return mock(body);}});
  try{
    const actor=(await expiry.call('POST','/selves',{generation:1,operationId:op(),name:'合成中断角色',idea:'合成中断原话，不是本人经历。'})).self;
    const pending=expiry.call('POST','/runs',{generation:1,operationId:op(),selfId:actor.id,baseVersion:actor.version,kind:'talk',text:'合成中断原话，刷新后核对原请求。',materialIds:[]});
    await expireReady;
    const interrupted=(await expiry.call('GET','/export')).data.runs[0];
    const oldTime=new Date(Date.now()-91000).toISOString();
    expiry.sql.prepare("UPDATE island_objects SET data=json_set(data,'$._startedAt',?) WHERE owner=? AND kind='run' AND id=?").run(oldTime,expiry.owner,interrupted.id);
    const checked=await expiry.http('GET','/runs/'+interrupted.id);eq(checked.status,200,'actual HTTP point check accepted for synthetic owner');
    const expired=(await checked.json()).run;eq(expired.status,'failed','actual route expires an interrupted planning Run');eq(expired.error.code,'interrupted','actual route returns explicit retryable reason');
    eq(expireCalls,1,'point check cannot restart provider');
    expireRelease();const late=await pending;eq(late.run.status,'failed','late original response cannot revive expired Run');
    const afterExpiry=await expiry.call('GET','/world');eq(afterExpiry.events.filter(e=>e.type==='user'&&e.runId===interrupted.id).length,1,'expiry keeps exactly one original');eq(afterExpiry.events.filter(e=>e.type==='speech'&&e.runId===interrupted.id).length,0,'late original cannot add a speech');eq(afterExpiry.ai.usedToday,1,'expiry does not reserve another call');
  }finally{expiry.cleanup();}
  console.log(JSON.stringify({passed:true,checks,database:'actual isolated SQLite',identity:'synthetic',provider:'synthetic',simulatedProviderCalls:requests.length,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
