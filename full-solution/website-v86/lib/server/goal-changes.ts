import {z} from 'zod';
import {creationRequestHash,eventInProfileContext,profileContextVersion,type SelfWorkspace} from '../studio-types';
import type {Memory,Self,WorldEvent,Run} from '../world-types';
import {goalChangeItemSchema,goalChangePreviewSchema,goalChangeSchema,guidanceMeaning,type GoalChange,type GoalChangePreview,type GoalSnapshot,type TimePlan,type MemoryGuidance} from '../guidance-types';
import {type Database,type Meta,fail,generation,list,object,sha,now,uuid,replay,mutate,put} from './store';
import {validateGuidanceMemory} from './guidance';
import {manuscriptsHiddenByGoalChange} from './workspace-index';

type C={db:Database;owner:string};
const operationId=z.string().min(8).max(100).regex(/^[\w-]+$/),gen=z.number().int().positive(),ident=z.string().min(1).max(100).regex(/^[\w-]+$/);
const proposalFields={generation:gen,selfId:ident,triggerEventId:ident,items:z.array(goalChangeItemSchema).min(1).max(16)};
const STATE_NAME:Record<MemoryGuidance['state'],string>={considering:'仍在考虑',confirmed:'本人已确认',unknown:'仍未知',done:'本人标为完成',paused:'暂缓'};
const canon=(v:unknown)=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);

async function readMeta(c:C,expected?:number){const m=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();if(!m)fail(404,'not_found','当前账户尚未建立内容。');if(expected!==undefined)generation(m!,expected);return{...m!,...(c.db.requestLifecycle?{requestLifecycle:c.db.requestLifecycle}:{})};}
const snap=(m:Memory):GoalSnapshot=>({memoryId:m.id,version:m.version,text:m.text,active:m.active,...(m.guidance?{guidance:m.guidance}:{})});

/** Deterministic preview from saved records only. Nothing is written here. */
async function buildPreview(c:C,m:Meta,input:{selfId:string;triggerEventId:string;items:z.infer<typeof goalChangeItemSchema>[]}){
 const self=await object<Self>(c.db,m,'self',input.selfId);if(!self||self.trashedAt)fail(404,'goal_change_self','这个分身不存在或已移入回收站。');
 const trigger=await object<WorldEvent>(c.db,m,'event',input.triggerEventId);
 if(!trigger||trigger.selfId!==self!.id||trigger.type!=='user')fail(409,'goal_change_trigger','新情况必须是这个分身里你本人说过的一句话；AI回复或其他分身的内容不能作为依据。');
 const workspace=(await list<SelfWorkspace>(c.db,m,'workspace',self!.id,1))[0];
 if(!eventInProfileContext(trigger!,workspace))fail(409,'goal_change_trigger_scope','这句话属于旧资料授权范围，不能作为新情况的依据。');
 const mems=new Map<string,Memory>(),seen=new Set<string>();
 for(const item of input.items)for(const mid of [item.memoryId,...(item.mergeInto?[item.mergeInto]:[])]){
  if(seen.has(mid))fail(400,'goal_change_duplicate','同一个目标在一次调整里只能出现一次（包括作为合并对象）。');seen.add(mid);
  const mem=await object<Memory>(c.db,m,'memory',mid);if(!mem||mem.selfId!==self!.id||!mem.guidance)fail(409,'goal_change_scope','只能调整这个分身里明确保存的目标或条件。');mems.set(mid,mem!);
 }
 const before:GoalSnapshot[]=[],after:GoalSnapshot[]=[],warnings:GoalChangePreview['warnings']=[],changed=new Set<string>();let created=0;
 const deadlineNote=(id:string,from?:string,to?:string)=>{if(from!==to)warnings.push({code:'deadline_changed',memoryId:id,text:`截止日由${from??'无'}改为${to??'无'}，这是你在本次调整中明确改动的。`});};
 const confirmNote=(id:string,from:MemoryGuidance['state'],to:MemoryGuidance['state'])=>{if(to==='confirmed'&&from!=='confirmed')warnings.push({code:'confirmed_by_owner',memoryId:id,text:`由“${STATE_NAME[from]}”改为“本人已确认”：只记录你的确认，不代表外部事实已核实。`});};
 const revised=(mem:Memory,text?:string,g?:MemoryGuidance):GoalSnapshot=>{if(g){deadlineNote(mem.id,mem.guidance!.deadline,g.deadline);confirmNote(mem.id,mem.guidance!.state,g.state);}changed.add(mem.id);return{...snap(mem),version:mem.version+1,text:text??mem.text,guidance:g??mem.guidance};};
 for(const item of input.items){
  const mem=mems.get(item.memoryId)!;
  if(mem.version!==item.baseVersion)fail(409,'goal_change_version','这个目标已经有较新修改，请重新查看；没有保存。');
  if(item.action!=='keep'&&!mem.active)fail(409,'goal_change_inactive','已撤回的目标不能再调整；原记录保留。');
  before.push(snap(mem));
  if(item.action==='keep')after.push(snap(mem));
  if(item.action==='pause'){changed.add(mem.id);after.push({...snap(mem),version:mem.version+1,guidance:{...mem.guidance!,state:'paused'}});}
  if(item.action==='cancel'){changed.add(mem.id);after.push({...snap(mem),version:mem.version+1,active:false});}
  if(item.action==='revise')after.push(revised(mem,item.text,item.guidance));
  if(item.action==='merge'){const target=mems.get(item.mergeInto!)!;if(!target.active)fail(409,'goal_change_inactive','要合并进去的目标已撤回。');before.push(snap(target));changed.add(mem.id);after.push({...snap(mem),version:mem.version+1,active:false});after.push(item.text!==undefined||item.guidance!==undefined?revised(target,item.text,item.guidance):snap(target));}
  if(item.action==='replace'){changed.add(mem.id);deadlineNote(mem.id,mem.guidance!.deadline,item.guidance!.deadline);confirmNote(mem.id,mem.guidance!.state,item.guidance!.state);after.push({...snap(mem),version:mem.version+1,active:false});after.push({memoryId:`new-${++created}`,version:1,text:item.text!,active:true,guidance:item.guidance!,created:true});}
 }
 if(!changed.size&&!created)warnings.push({code:'no_change',text:'全部保留：只记录这次判断，不改动任何目标。'});
 const stops=input.items.some(i=>i.action==='pause'||i.action==='cancel'||i.action==='merge'||i.action==='replace');
 const plan=await object<TimePlan>(c.db,m,'time_plan','shared-time-plan'),payload=plan?.revisions.at(-1)?.payload,allocation=payload?.active?payload.allocations.find(a=>a.selfId===self!.id&&a.minutes>0&&(a.status??'active')==='active'):undefined;
 if(stops&&allocation)warnings.push({code:'time_plan_allocation',text:`共同时间里这个分身仍有${allocation.minutes}分钟分配，没有自动改动；需要时请在共同时间中调整。`});
 const runs=(await c.db.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='run' AND self_id=?").bind(m.owner,m.generation,self!.id).all<{data:string}>()).results.map(r=>JSON.parse(r.data) as Run&{_memories?:Record<string,number>});
 const affectedReplies=runs.filter(r=>Object.keys(r._memories??{}).some(id=>changed.has(id))).length;
 if(affectedReplies)warnings.push({code:'affected_replies',text:`${affectedReplies}条旧回复曾依据这些目标；采用后它们不再作为当前依据，原文保留。`});
 // Same closure the product applies after saving: which kept drafts stop being usable.
 const nextMems=after.filter(s=>!s.created&&changed.has(s.memoryId)).map(s=>({...mems.get(s.memoryId)!,version:s.version,text:s.text,active:s.active,...(s.guidance?{guidance:s.guidance}:{})}) as Memory);
 const affectedManuscripts=await manuscriptsHiddenByGoalChange(c,m,self!.id,nextMems);
 if(affectedManuscripts.length){
  const names=affectedManuscripts.slice(0,3).map(x=>`「${x.title.length>20?x.title.slice(0,20)+'…':x.title}」`).join('')+(affectedManuscripts.length>3?'等':'');
  warnings.push({code:'affected_manuscripts',text:`采用后，${affectedManuscripts.length}份保留稿会变为仅供回看：${names}。它们依据的目标或原话已改变；原文保留、可以回看，但不能再继续或修改。需要新版本时，请按新情况重新说明。`});
 }
 const parsed=goalChangePreviewSchema.safeParse({selfId:self!.id,triggerEventId:trigger!.id,triggerHash:await sha(trigger!.text),items:input.items,before,after,warnings:warnings.slice(0,40),affectedReplies,...(affectedManuscripts.length?{affectedManuscripts:affectedManuscripts.slice(0,20)}:{})});
 if(!parsed.success)fail(400,'goal_change_input','调整内容超出范围或不完整；没有保存。');
 return{preview:parsed.data!,proposalHash:await creationRequestHash(parsed.data!),self:self!,trigger:trigger!,workspace,mems};
}

function bump(mem:Memory,patch:Partial<Memory>,stamp:string):Memory{
 if((mem.guidanceHistory?.length??0)>=32)fail(409,'guidance_history_limit','这条目标已保留32次修改，历史没有被截断；没有保存。');
 const next:Memory={...mem,...patch,version:mem.version+1,guidanceHistory:[...(mem.guidanceHistory??[]),{version:mem.version,text:mem.text,subject:mem.subject,kind:mem.kind,active:mem.active,...(mem.guidance?{guidance:mem.guidance}:{}),changedAt:stamp}]};
 validateGuidanceMemory(next);return next;
}
const withGuidance=(g:MemoryGuidance)=>({guidance:g,...guidanceMeaning(g)});

export async function goalChangeDispatch(c:C,method:string,path:string,data:unknown,url:URL){
 if(path!=='/guidance/changes'&&path!=='/guidance/changes/preview')return{handled:false as const};
 const ownerKey=(await sha('island-owner:'+c.owner)).slice(0,32);
 if(method==='GET'&&path==='/guidance/changes'){
  const keys=[...url.searchParams.keys()];if(keys.some(k=>k!=='generation'&&k!=='selfId')||url.searchParams.getAll('generation').length!==1||url.searchParams.getAll('selfId').length!==1)fail(400,'guidance_scope','请重新核对当前账户。');
  const m=await readMeta(c,Number(url.searchParams.get('generation'))),selfId=url.searchParams.get('selfId')!;
  const changes=(await list<GoalChange>(c.db,m,'guidance_change',selfId,64));return{handled:true as const,result:{ownerKey,generation:m.generation,selfId,changes}};
 }
 if(method!=='POST')fail(405,'method','这项操作不支持。');
 if(path==='/guidance/changes/preview'){
  const parsed=z.object(proposalFields).strict().safeParse(data);if(!parsed.success)fail(400,'goal_change_input','调整内容不完整；原目标保留。');
  const m=await readMeta(c,parsed.data!.generation),{preview,proposalHash}=await buildPreview(c,m,parsed.data!);
  return{handled:true as const,result:{ownerKey,generation:m.generation,preview,proposalHash,note:'只是预览：没有保存、没有调用AI，也没有改截止日或共同时间。'}};
 }
 const parsed=z.object({...proposalFields,operationId,proposalHash:z.string().regex(/^[a-f0-9]{64}$/),decision:z.enum(['adopt','reject'])}).strict().safeParse(data);if(!parsed.success)fail(400,'goal_change_input','采用或不采用的内容不完整；原目标保留。');
 const p=parsed.data!,m=await readMeta(c,p.generation),binding={route:'goal-change',...p},previous=await replay(c.db,m,p.operationId,binding);if(previous)return{handled:true as const,result:previous};
 const {preview,proposalHash,self,trigger,workspace,mems}=await buildPreview(c,m,p);
 if(proposalHash!==p.proposalHash)fail(409,'goal_change_changed','目标或旧回复已变化，你看到的预览已不是最新；没有保存，请重新查看。');
 const stamp=now(),puts=[];const memories:Memory[]=[],createdIds:string[]=[];
 if(p.decision==='adopt'){
  const existing=await list<Memory>(c.db,m,'memory',self.id,101),creating=p.items.filter(i=>i.action==='replace').length;
  if(existing.length+creating>100)fail(409,'memory_limit','这条生活已留下100项理解，请先整理；没有保存。');
  const check=async(next:Memory)=>{if(!next.active)return;const source=await object<WorldEvent>(c.db,m,'event',next.sourceEventId);if(!source||source.type!=='user')fail(409,'clarification_required','这个目标的原句不是本人表达，不能直接改成本人目标。');if(!eventInProfileContext(source!,workspace))fail(409,'memory_profile_scope','这个目标的来源属于旧资料授权范围，不能继续保存；原记录保留。');};
  for(const item of p.items){const mem=mems.get(item.memoryId)!;
   if(item.action==='keep')continue;
   if(item.action==='pause')memories.push(bump(mem,{guidance:{...mem.guidance!,state:'paused'}},stamp));
   if(item.action==='cancel'||item.action==='merge'||item.action==='replace')memories.push(bump(mem,{active:false},stamp));
   if(item.action==='revise')memories.push(bump(mem,{...(item.text!==undefined?{text:item.text}:{}),...(item.guidance?withGuidance(item.guidance):{})},stamp));
   if(item.action==='merge'&&(item.text!==undefined||item.guidance)){const target=mems.get(item.mergeInto!)!;memories.push(bump(target,{...(item.text!==undefined?{text:item.text}:{}),...(item.guidance?withGuidance(item.guidance):{})},stamp));}
   if(item.action==='replace'){const g=item.guidance!,mem2:Memory={id:uuid(),selfId:self.id,text:item.text!,...guidanceMeaning(g),sourceEventId:trigger.id,active:true,version:1,createdAt:stamp,guidance:g,guidanceHistory:[]};validateGuidanceMemory(mem2);createdIds.push(mem2.id);memories.push(mem2);puts.push(put('memory',{...mem2,sourceHash:await sha(trigger.text),textOrigin:'owner_explicit'} as Memory));}
  }
  for(const next of memories){await check(next);if(!createdIds.includes(next.id))puts.push(put('memory',next));}
  if(memories.length)puts.push(put('event',{id:uuid(),selfId:self.id,type:'memory',text:`你按新情况调整了${memories.length}项目标；原记录继续留存。`,createdAt:stamp,fictional:true,sourceIds:[...new Set([...memories.map(x=>x.id),trigger.id])].slice(0,16),profileContextVersion:profileContextVersion(workspace)} as WorldEvent));
 }
 const change:GoalChange={...preview,id:uuid(),proposalHash,status:p.decision==='adopt'?'adopted':'rejected',decidedAt:stamp,createdAt:stamp,...(p.decision==='adopt'?{createdMemoryIds:createdIds}:{})};
 if(!goalChangeSchema.safeParse(change).success)fail(409,'goal_change_record','调整记录无法核对，没有保存。');
 puts.push(put('guidance_change',change));
 return{handled:true as const,result:await mutate(c.db,m,p.operationId,binding,{ownerKey,generation:m.generation,goalChange:change,memories},puts)};
}

/** Restore only records whose references and recorded results still match the backup. */
export async function validateGoalChangesBackup(changes:GoalChange[],data:{selves:Self[];events:WorldEvent[];memories:Memory[]}){
 const selves=new Set(data.selves.map(s=>s.id)),events=new Map(data.events.map(e=>[e.id,e])),memories=new Map(data.memories.map(x=>[x.id,x]));
 const bad=()=>fail(400,'backup_goal_change','目标调整记录与备份中的原话或目标版本无法核对，尚未恢复。');
 for(const ch of changes){
  if(!goalChangeSchema.safeParse(ch).success||!selves.has(ch.selfId))bad();
  const trigger=events.get(ch.triggerEventId);if(!trigger||trigger.selfId!==ch.selfId||trigger.type!=='user'||await sha(trigger.text)!==ch.triggerHash)bad();
  for(const s of [...ch.before,...ch.after.filter(a=>!a.created)]){const mem=memories.get(s.memoryId);if(!mem)continue;if(mem.selfId!==ch.selfId)bad();
   if(ch.status!=='adopted'&&ch.after.includes(s))continue;
   const at=mem.version===s.version?mem:mem.guidanceHistory?.find(h=>h.version===s.version);if(mem.version<s.version||!at)bad();
   if(canon({text:at!.text,active:at!.active,guidance:at!.guidance})!==canon({text:s.text,active:s.active,guidance:s.guidance}))bad();}
  for(const id of ch.createdMemoryIds??[]){const mem=memories.get(id);if(mem&&(mem.selfId!==ch.selfId||mem.sourceEventId!==ch.triggerEventId))bad();}
 }
}
