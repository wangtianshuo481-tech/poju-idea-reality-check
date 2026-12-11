import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {createIslandHost} from '../../scripts/island-test-host.mjs';

// Real product dispatcher and isolated SQLite. Authorization and provider are
// synthetic boundaries: these are not live AI or production-user assertions.
let checks=0,providerCalls=0;const supplied=[];
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const eq=(actual,expected,message)=>{assert.deepEqual(actual,expected,message);checks++;};
const op=()=>crypto.randomUUID();
const h=await createIslandHost({owner:'ux03-catalog-owner',caller:async body=>{
  providerCalls++;const context=JSON.parse(body.input[1].content);supplied.push(context);
  return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成回答，仅核对本分身所选方法。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:10,output_tokens:5,total_tokens:15}};
}});
try{
  const {PURPOSE_CHOICES,HELP_CHOICES,DEFAULT_SKILLS,SKILL_CATALOG,toggleHelpSkills,helpChoiceEnabled}=await import(pathToFileURL(join(h.dir,'studio-types.mjs')).href);
  eq(PURPOSE_CHOICES.map(x=>x.label),['就业求职','升学申请','研究学习','创业探索','职业转向','自定义方向'],'new choices describe concrete directions');
  eq(PURPOSE_CHOICES[0].name,'求职分身');eq(PURPOSE_CHOICES[1].name,'升学分身');
  ok(PURPOSE_CHOICES.every(x=>x.description&&x.helpLabels.length),'every suggestion explains purpose and help');
  eq(PURPOSE_CHOICES.at(-1).purpose,'','custom direction does not invent a user purpose');
  ok(PURPOSE_CHOICES.at(-1).description.includes('不是全部'),'suggestions are not a closed universe');
  ok(PURPOSE_CHOICES.every(x=>new Set(x.suggestedSkills).size===x.suggestedSkills.length),'template suggestions have no duplicated skill');
  ok(PURPOSE_CHOICES.every(x=>x.suggestedSkills.every(id=>SKILL_CATALOG.some(s=>s.id===id&&s.available))),'only implemented method definitions are suggested');
  eq(DEFAULT_SKILLS.length,9,'new optional writing does not silently alter default9');
  eq(SKILL_CATALOG.filter(x=>x.available).length,27);eq(SKILL_CATALOG.filter(x=>x.available).length+6,33,'all supported methods plus6custom fit the new bounded contract');
  const desired=['对话探讨','写作整理','材料分析','面试／表达练习','条件对照','记录／回看'];
  eq(HELP_CHOICES.filter(x=>x.available).map(x=>x.name),desired);
  ok(HELP_CHOICES.filter(x=>x.available&&x.action==='talk').every(x=>x.requiresAI),'AI help does not claim offline execution');
  eq(HELP_CHOICES.find(x=>x.id==='records').requiresAI,false,'manual record review is directly available');
  ok(HELP_CHOICES.filter(x=>!x.available).every(x=>x.action==='unavailable'),'unconnected software is not an executable help choice');
  const selected=toggleHelpSkills(['situation','history'],'writing');eq(selected,['situation','history','writing']);ok(helpChoiceEnabled(selected,'writing'));
  eq(toggleHelpSkills(selected,'writing'),['situation','history'],'removing writing keeps unrelated choices');
  eq(toggleHelpSkills(selected,'expression-practice'),['situation','history','writing','rehearse'],'writing and interview have independent primary methods');
  for(const id of ['daily-reminder','cloud-files','personal-calendar','made-up'])eq(toggleHelpSkills(selected,id),selected,'unknown or unavailable choice cannot grant a method');

  const profile=async(sentinel)=>{
    const fields={label:sentinel+'身份',roles:['业余制琴师','跨界照护者'],stage:'我自己填写的阶段，不在建议选项里',region:'不愿公开的合成地点',interests:['昆虫声音采样'],strengths:['每周只有一小时，但有现成录音'],constraints:['不夜间离家，今天不作决定'],about:sentinel+' 自由补充：我只是考虑，不是已经决定。',communication:'natural',documents:[]};
    const out=(await h.call('POST','/profiles',{generation:1,operationId:op(),...fields})).profile;
    for(const field of ['roles','stage','region','interests','strengths','constraints','about'])eq(out[field],fields[field],'custom '+field+' survives exact persistence');
    return out;
  };
  const PA=await profile('A_PRIVATE_CUSTOM_SENTINEL'),PB=await profile('B_PRIVATE_CUSTOM_SENTINEL');
  const make=async(template,p,fields={})=>h.call('POST','/workspaces',{generation:1,operationId:op(),profileId:p?.id??null,profileVersion:p?.version??null,name:template.name,idea:'合成用例，不是本人经历：'+(template.purpose||'自由聊天'),purpose:template.purpose||'我自己定义的方向：研究古琴声学',situationTags:[],situationText:'自由写的想法：只考虑，不报名，不辞职。',situationKind:'considering',publicTopics:[],autoResearch:false,skills:template.suggestedSkills,customSkills:[],place:template.place,color:'#558DA1',outfit:'everyday',...fields});
  let {self:A,workspace:WA}=await make(PURPOSE_CHOICES[0],PA);
  const {self:B,workspace:WB}=await make(PURPOSE_CHOICES[1],PB,{skills:['situation','history']});
  const {self:C,workspace:WC}=await make(PURPOSE_CHOICES.at(-1),null,{skills:[]});
  eq(A.name,'求职分身');eq(B.name,'升学分身');eq(WC.purpose,'我自己定义的方向：研究古琴声学');eq(WC.skills,[],'custom self can opt out of all suggested methods');
  eq(providerCalls,0,'creating roles/profiles/workspaces never calls a provider');
  const existing=(await h.call('POST','/selves',{generation:1,operationId:op(),name:'旧名字保留，不由模板重标',idea:'原有合成构想，必须完整保留。'})).self;
  const linked=await make(PURPOSE_CHOICES[0],null,{existingSelfId:existing.id,baseSelfVersion:existing.version,name:'这个模板名不得覆盖旧名字',idea:'这句也不得覆盖原构想'});
  eq(linked.self.id,existing.id);eq(linked.self.name,existing.name);eq(linked.self.idea,existing.idea,'explicit linking keeps historical source');
  const current=async id=>(await h.call('GET','/world')).selves.find(s=>s.id===id);
  const talk=async(id,skillId)=>{const actor=await current(id);return (await h.call('POST','/runs',{generation:1,operationId:op(),selfId:id,baseVersion:actor.version,kind:'talk',text:'合成请求：请按本轮所选帮助讨论，不编造本人经历。',materialIds:[],skillId})).run;};
  let run=await talk(A.id,'writing');eq(run.status,'ready');let context=supplied.at(-1);
  eq(context.activeSkill.id,'writing');eq(context.workspace.profile.id,PA.id);eq(context.workspace.profile.roles,PA.roles);ok(JSON.stringify(context).includes('A_PRIVATE_CUSTOM_SENTINEL'));ok(!JSON.stringify(context).includes('B_PRIVATE_CUSTOM_SENTINEL'),'A cannot see B profile');
  await h.call('POST','/runs/'+run.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});
  const actorA=await current(A.id),{id:workspaceId,selfId,profileSnapshot,createdAt,updatedAt,version,...saved}=WA;
  WA=(await h.call('PATCH','/workspaces/'+workspaceId,{generation:1,operationId:op(),baseVersion:version,baseSelfVersion:actorA.version,...saved,skills:toggleHelpSkills(saved.skills,'writing')})).workspace;
  eq(WA.selfId,A.id,'help changes do not replace actor identity');ok(!WA.skills.includes('writing'));eq((await h.call('GET','/world')).workspaces.find(x=>x.selfId===B.id).skills,WB.skills,'A configuration cannot change B');
  const callsBefore=providerCalls;await assert.rejects(()=>talk(A.id,'writing'),e=>e.status===403&&e.code==='skill_not_enabled');checks++;eq(providerCalls,callsBefore,'removed method cannot reach provider');
  await assert.rejects(()=>talk(B.id,'writing'),e=>e.status===403&&e.code==='skill_not_enabled');checks++;eq(providerCalls,callsBefore,'another self never inherits writing');
  run=await talk(B.id,'situation');context=supplied.at(-1);eq(context.workspace.profile.id,PB.id);ok(!JSON.stringify(context).includes('A_PRIVATE_CUSTOM_SENTINEL'),'B cannot see A profile');eq(context.workspace.purpose,WB.purpose);
  await h.call('POST','/runs/'+run.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});
  const foreign=await h.call('GET','/world',undefined,{owner:'unrelated-owner'});eq(foreign.selves,[]);eq(foreign.profiles,[]);eq(foreign.workspaces,[]);
  await assert.rejects(()=>h.call('PATCH','/profiles/'+PA.id,{generation:1,operationId:op(),baseVersion:PA.version,label:'unauthorized',roles:[],stage:'',region:'',interests:[],strengths:[],constraints:[],about:'',communication:'natural',documents:[]},{owner:'unrelated-owner'}),e=>e.status===404);checks++;
  const backup=await h.call('GET','/export');const restore=await createIslandHost({owner:'ux03-restored-owner'});
  try{
    await restore.call('POST','/import',{generation:1,operationId:op(),backup});const copy=await restore.call('GET','/export');
    eq(copy.data.profiles,backup.data.profiles,'all custom profile text round-trips');eq(copy.data.workspaces,backup.data.workspaces,'per-self help choices round-trip');eq(copy.data.selves,backup.data.selves,'all existing names and stable IDs round-trip');eq((await restore.call('GET','/world')).ai.usedToday,0,'restore cannot call provider');
  }finally{restore.cleanup();}
  console.log(JSON.stringify({passed:true,checks,directionTemplates:PURPOSE_CHOICES.length,availableHelpChoices:HELP_CHOICES.filter(x=>x.available).length,unconnectedHelpChoices:HELP_CHOICES.filter(x=>!x.available).length,database:'actual isolated SQLite',identity:'synthetic',provider:'synthetic',simulatedProviderCalls:providerCalls,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
