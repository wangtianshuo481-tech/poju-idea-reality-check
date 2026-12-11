import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {createIslandHost} from '../../scripts/island-test-host.mjs';

// Current actual product dispatcher and SQLite. Identity and provider are
// synthetic; these checks do not establish model semantics or production use.
let checks=0,providerCalls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=()=>crypto.randomUUID();
const supplied=[];
const h=await createIslandHost({owner:'skill-library-synthetic-owner',caller:async body=>{
  providerCalls++;
  const c=JSON.parse(body.input[1].content);supplied.push(c);
  return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成回答：保留选择，不作成功保证。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:10,output_tokens:5,total_tokens:15}};
}});
try{
  const {CORE_SKILL_IDS,DEFAULT_SKILLS,SKILL_CATALOG}=await import(pathToFileURL(join(h.dir,'studio-types.mjs')).href);
  eq(CORE_SKILL_IDS,['breakthrough','forecast','growth'],'three explicitly named core methods');
  ok(CORE_SKILL_IDS.every(id=>DEFAULT_SKILLS.includes(id)),'new default selection includes each core method');
  const legacyIds=['situation','perspectives','sources','source-check','compare','rehearse','history','memory'];
  ok(legacyIds.every(id=>SKILL_CATALOG.some(s=>s.id===id)),'earlier saved IDs are retained');
  eq(SKILL_CATALOG.find(s=>s.id==='situation').name,'想做的事情与突破点','old identity has current user-facing name');
  ok(!JSON.stringify(SKILL_CATALOG).includes('当下处境'),'catalog no longer displays rejected terminology');
  const make=async(label,skills)=>h.call('POST','/workspaces',{generation:1,operationId:op(),profileId:null,profileVersion:null,name:label,idea:label+'，纯合成构想。',purpose:label,situationTags:[],situationText:label+'：只是考虑，不是决定。',situationKind:'imagined',publicTopics:[],autoResearch:false,skills,customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'});
  let {self:A,workspace:WA}=await make('A_ONLY_GOAL',DEFAULT_SKILLS);
  const {self:B}=await make('B_PRIVATE_GOAL_SENTINEL',DEFAULT_SKILLS);
  eq(WA.skills,DEFAULT_SKILLS,'new workspace persists the explicit default choice');
  const actor=async id=>(await h.call('GET','/world')).selves.find(x=>x.id===id);
  const speak=async(selfId,skillId)=>{
    const a=await actor(selfId);
    return (await h.call('POST','/runs',{generation:1,operationId:op(),selfId,baseVersion:a.version,kind:'talk',text:'合成提问：请按本次选择的方法聊聊。',materialIds:[],skillId})).run;
  };
  for(const id of CORE_SKILL_IDS){
    const r=await speak(A.id,id),c=supplied.at(-1);
    eq(r.status,'ready','supported method creates a pending reply, not an unsupported tool');
    eq(c.activeSkill.id,id,'explicit method actually reaches request context');
    ok(c.workspace.skills.some(s=>s.id===id),'enabled core method is in the same self workspace');
    ok(!JSON.stringify(c).includes('B_PRIVATE_GOAL_SENTINEL'),'other self content is not supplied');
    const definition=SKILL_CATALOG.find(s=>s.id===id);
    eq(c.activeSkill.prompt,definition.prompt,'the selected procedure is supplied, not only a display badge');
    await h.call('POST','/runs/'+r.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});
  }
  const currentA=await actor(A.id);
  const {id:wid,selfId,version,profileSnapshot,createdAt,updatedAt,...fields}=WA;
  WA=(await h.call('PATCH','/workspaces/'+wid,{generation:1,operationId:op(),baseVersion:version,baseSelfVersion:currentA.version,...fields,skills:WA.skills.filter(id=>id!=='forecast')})).workspace;
  ok(!WA.skills.includes('forecast'),'owner can remove a default method');
  const beforeRejected=providerCalls;
  await assert.rejects(()=>speak(A.id,'forecast'),e=>e.status===403&&e.code==='skill_not_enabled');checks++;
  eq(providerCalls,beforeRejected,'removed method cannot initiate a provider call');
  const refreshed=await h.call('GET','/world');
  ok(!refreshed.workspaces.find(w=>w.selfId===A.id).skills.includes('forecast'),'refresh cannot silently add the removed default back');
  ok(refreshed.workspaces.find(w=>w.selfId===B.id).skills.includes('forecast'),'removal does not alter another self');
  const bRun=await speak(B.id,'forecast');
  eq(supplied.at(-1).activeSkill.id,'forecast','another self can still use its own enabled method');
  ok(!JSON.stringify(supplied.at(-1)).includes('A_ONLY_GOAL'),'B request cannot read A goal');
  await h.call('POST','/runs/'+bRun.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});
  const backup=await h.call('GET','/export');
  const restored=await createIslandHost({owner:'skill-library-restored-owner'});
  try{
    await restored.call('POST','/import',{generation:1,operationId:op(),backup});
    const copy=await restored.call('GET','/export');
    eq(copy.data.workspaces,backup.data.workspaces,'full backup preserves per-self enabled and removed methods');
    eq((await restored.call('GET','/world')).ai.usedToday,0,'restore does not call a model');
    const legacy=structuredClone(copy);
    for(const w of legacy.data.workspaces)w.skills=['situation','history'];
    await restored.call('POST','/import',{generation:2,operationId:op(),backup:legacy});
    const old=await restored.call('GET','/world');
    eq(old.workspaces[0].skills,['situation','history'],'existing saved selection is not force-migrated to new defaults');
    ok(old.workspaces.every(w=>!w.skills.includes('breakthrough')),'new core methods are not silently re-added to historical workspaces');
  }finally{restored.cleanup();}
  console.log(JSON.stringify({passed:true,checks,coreMethods:[...CORE_SKILL_IDS],defaultCount:DEFAULT_SKILLS.length,simulatedProviderCalls:providerCalls,realProviderCalls:0,productionWrites:0,scope:'actual isolated service/SQLite, synthetic identity/provider; not model semantics'}));
}finally{h.cleanup();}
