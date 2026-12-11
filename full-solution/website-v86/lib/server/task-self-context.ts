// A task linked to one of the owner's selves (2026-11-07): what that self may bring to this task's requests.
// Same rules as the self's own chat (lib/server/service.ts contextFor): nothing hidden by the self's lifecycle, deleted
// materials, withdrawn guidance or experiences; memories only when their source still belongs to the self's current
// profile scope. Narrower than the self's chat on purpose:
//  - goals: only goals/conditions the owner confirmed (guidance.state 'confirmed'), not AI-extracted understandings;
//  - materials: the self's attached materials with text, at most SELF_MATERIAL_LIMIT;
//  - methods: listed from the self's enabled bindings and used only when the owner picks one for the task, through the
//    task-method checks (licence, pinned version, revocation) in task-methods.ts;
//  - never: the self's chats, topics, drafts, unconfirmed memories, or anything of another self.
// The owner can leave out any goal or material for this task (assignment.exclude). Nothing here writes to the self.
import type {Memory,Material,Self,WorldEvent} from '../world-types';
import type {TemporaryTask,SelfContextReceipt} from '../temporary-task-types';
import {eventInProfileContext,type SelfWorkspace} from '../studio-types';
import {memoryAvailable} from '../guidance-types';
import type {CapabilityBinding,CapabilityPackage} from '../capability-types';
import type {TaskMethodSelection} from '../task-method-types';
import {chosenTaskMethod} from './task-methods';
import {lifecycleHiddenSources} from './self-lifecycle';
import {guidanceHiddenSources} from './guidance';
import {experienceHiddenSources} from './experiences';
import {continuationContextHidden} from './workspace-index';
import {fail,list,object,sha,type Database,type Meta} from './store';

type C={db:Database;owner:string;lifecycleHeader?:string|null};
export const SELF_GOAL_LIMIT=8,SELF_MATERIAL_LIMIT=3;
const ROLE_ORDER=['goal','choice','next_step','observation','temporary'];
export const GOAL_ROLE_LABELS:Record<string,string>={goal:'目标',choice:'选择',next_step:'下一步',observation:'反馈',temporary:'临时条件'};

export type SelfMethodOption={bindingId:string;selection:TaskMethodSelection|null;label:string;description:string;available:boolean;reason?:string};
export interface SelfScope{
 self:Self;
 goals:{memory:Memory;used:boolean;overLimit?:boolean}[];
 materials:{material:Material;used:boolean;overLimit?:boolean}[];
 methods:SelfMethodOption[];
 /** What the self has that is never sent from a task, as counts for the owner's view. */
 notSent:{unconfirmed:number;understandings:number};
}

async function hiddenSources(c:C,m:Meta){const hidden=await lifecycleHiddenSources(c,m);for(const f of [guidanceHiddenSources,experienceHiddenSources,continuationContextHidden])for(const id of await f(c as any,m))hidden.add(id);return hidden;}

/** Everything the self could bring, with what is used for this task. Read only. */
export async function selfScope(c:C,m:Meta,selfId:string,exclude:readonly string[]=[]):Promise<SelfScope|null>{
 const self=await object<Self>(c.db,m,'self',selfId);if(!self||self.trashedAt)return null;
 const workspace=(await list<SelfWorkspace>(c.db,m,'workspace',self.id,1))[0],hidden=await hiddenSources(c,m),off=new Set(exclude);
 const goals:SelfScope['goals']=[],notSent={unconfirmed:0,understandings:0};
 for(const memory of await list<Memory>(c.db,m,'memory',self.id,100)){
  if(memory.selfId!==self.id||hidden.has(memory.id)||!memoryAvailable(memory))continue;
  if(!memory.guidance){notSent.understandings++;continue;}
  if(memory.guidance.state!=='confirmed'){notSent.unconfirmed++;continue;}
  const source=await object<WorldEvent>(c.db,m,'event',memory.sourceEventId);if(!source||source.selfId!==self.id||!eventInProfileContext(source,workspace))continue;
  goals.push({memory,used:!off.has(memory.id)});
 }
 goals.sort((a,b)=>ROLE_ORDER.indexOf(a.memory.guidance!.role)-ROLE_ORDER.indexOf(b.memory.guidance!.role)||a.memory.createdAt.localeCompare(b.memory.createdAt));
 let n=0;for(const g of goals)if(g.used&&++n>SELF_GOAL_LIMIT){g.used=false;g.overLimit=true;}
 const materials:SelfScope['materials']=(await list<Material>(c.db,m,'material',self.id,80)).filter(x=>x.selfId===self.id&&x.attached&&!!x.text?.trim()&&!x.deletion&&!hidden.has(x.id)).map(material=>({material,used:!off.has(material.id)}));
 n=0;for(const x of materials)if(x.used&&++n>SELF_MATERIAL_LIMIT){x.used=false;x.overLimit=true;}
 const methods:SelfMethodOption[]=[];
 for(const b of (await list<CapabilityBinding>(c.db,m,'capability_binding',self.id,24)).filter(b=>b.enabled&&b.selfId===self.id)){
  const pack=await object<CapabilityPackage>(c.db,m,'capability_package',b.packageId),release=pack?.releases.find(r=>r.id===b.releaseId);
  if(!pack||!release){methods.push({bindingId:b.id,selection:null,label:'已停用的方法版本',description:'',available:false,reason:'方法版本已不可核对。'});continue;}
  for(const method of release.content.methods){const selection:TaskMethodSelection={kind:'library',grantId:b.grantId,packageId:b.packageId,releaseId:b.releaseId,releaseHash:release.hash,methodId:method.id};
   try{const v=await chosenTaskMethod(c,m,selection,false);methods.push({bindingId:b.id,selection,label:v.receipt.label,description:v.method.description,available:true});}
   catch(e:any){methods.push({bindingId:b.id,selection,label:release.content.creatorName+' · '+method.name,description:method.description,available:false,reason:e?.message??'使用权不可用。'});}}
 }
 return{self,goals,materials,methods,notSent};
}

/** Assistant replies written while another self (or a self at all, when none is linked now) was supplying context. */
export function runsFromOtherSelf(t:TemporaryTask){const current=t.assignment?.selfId,out=new Set<string>();for(const x of t.messages)if(x.role==='user'&&x.selfContext&&x.selfContext.selfId!==current)out.add(x.runId);return out;}
/** The task's own history as the model may see it now: the owner's words stay, replies made with another self's context do not. */
export function messagesForCurrentSelf(t:TemporaryTask){const other=runsFromOtherSelf(t);return t.messages.filter(x=>x.role==='user'||!other.has(x.runId));}

/** Deadlines the owner confirmed on the linked self's goals, with days left from today in the same time zone as timeContext.
 * Sent as their own list: in the live run of 2026-11-07 the model read a deadline kept only in guidance.deadline as "not provided"
 * (a method step says not to fill in unprovided deadlines). */
export function selfDeadlines(goals:readonly Memory[],now=new Date()){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo'}).format(now),base=Date.parse(today+'T00:00:00Z');
 return goals.filter(g=>g.guidance?.deadline).map(g=>({goalId:g.id,goal:g.text,deadline:g.guidance!.deadline!,daysLeft:Math.round((Date.parse(g.guidance!.deadline!+'T00:00:00Z')-base)/86400000)}));
}
export const SELF_TASK_PROMPT=' 本事项关联了本人的一个分身：memories里是本人在该分身中确认过的目标和条件，materials里来自该分身的资料是本人保存的原文，可直接据此结合本人情况回答，不要求本人重新提供。本事项对话里本人新说的条件（时间、截止日期、范围等变化）只作用于本事项，优先于分身里保存的旧条件；按新条件调整时保留本人已确认的进展，并说明按哪条新条件调整。不要说已经修改分身的目标或记忆；这类长期修改由本人另行确认。selfDeadlines是本人在分身目标里给自己定的截止日期（daysLeft是距今天的天数），是本人提供的时间条件，方法步骤里“未提供的截止日期不补写”不适用于它们。安排今天和之后的步骤时按它倒排，在回答或成稿里写出这个日期或剩余天数，并据此说明今天做多少；学校或研究室的官方截止日可能不同时，可以另外建议本人核实，但不要因此不用本人的日期。本事项里本人后来说截止日期变了时，以本事项里的新说法为准，不再把旧日期当作现行截止日期。';
/** A short note placed right before the turn (2026-11-07 live run 2: a deadline only in the context was still treated as unverified). */
export function selfDeadlineNote(deadlines:readonly {goal:string;deadline:string;daysLeft:number}[]){return '本轮时间条件（来自本人在分身目标里确认的截止日期）：'+deadlines.map(d=>`“${d.goal}”截止 ${d.deadline}，${d.daysLeft>=0?`距今天还有 ${d.daysLeft} 天`:`已过去 ${-d.daysLeft} 天`}`).join('；')+'。安排今天和之后的步骤时按这个日期倒排，在回答或成稿里写出日期或剩余天数；可以另外建议核实学校官方日期，但不要因此不用它。若本事项里本人说截止日期变了，以新说法为准。';}

/** What a linked self supplies to one request, checked now. null when the task has no self. */
export async function selfContextFor(c:C,m:Meta,t:TemporaryTask){
 if(!t.assignment)return null;
 const scope=await selfScope(c,m,t.assignment.selfId,t.assignment.exclude);
 if(!scope)fail(409,'temporary_assignment_changed','这件事关联的分身已不可用；请在“关于我”里重新选择或本次不使用。没有调用AI。');
 let method:string|undefined;
 // Only when the method in use is the one taken from the self (a deliverable may carry its own method).
 const b=t.selfMethod?await object<CapabilityBinding>(c.db,m,'capability_binding',t.selfMethod.bindingId):null,fromSelf=!!t.selfMethod&&!!t.method&&(!b||t.method.kind==='library'&&t.method.grantId===b.grantId&&t.method.releaseId===b.releaseId);
 if(fromSelf){const option=scope!.methods.find(x=>x.bindingId===t.selfMethod!.bindingId&&x.available&&JSON.stringify(x.selection)===JSON.stringify(t.method));
  if(t.selfMethod!.selfId!==t.assignment.selfId||!option)fail(409,'task_self_method_inactive','这件事用的是分身里的方法，它已在分身里停用、换了版本或不再可用；请在“关于我”里重新选择，或改为不用指导。没有调用AI。');method=option!.label.slice(0,160);}
 const goals=scope!.goals.filter(g=>g.used).map(g=>g.memory),materials=scope!.materials.filter(x=>x.used).map(x=>x.material);
 const receipt:SelfContextReceipt={selfId:scope!.self.id,selfVersion:scope!.self.version,name:scope!.self.name.slice(0,80),
  goals:await Promise.all(goals.map(async g=>({id:g.id,version:g.version,hash:await sha(g.text),chars:g.text.length}))),
  materials:await Promise.all(materials.map(async x=>({id:x.id,version:x.version,title:x.title.slice(0,180),hash:await sha(x.text),chars:x.text.length}))),
  ...method?{method}:{}};
 return{scope:scope!,goals,materials,receipt,deadlines:selfDeadlines(goals)};
}

/** Current text of the sources a request recorded, only where it is unchanged (for the owner's evidence view). */
export async function selfSourceTexts(c:C,m:Meta,receipts:(SelfContextReceipt|undefined)[]){
 const out=new Map<string,string>();
 for(const r of receipts){if(!r)continue;
  for(const g of r.goals){const v=await object<Memory>(c.db,m,'memory',g.id);if(v&&v.selfId===r.selfId&&await sha(v.text)===g.hash)out.set(g.id,v.text);}
  for(const x of r.materials){const v=await object<Material>(c.db,m,'material',x.id);if(v&&v.selfId===r.selfId&&!v.deletion&&await sha(v.text)===x.hash)out.set(x.id,v.text);}}
 return out;
}

/** The owner's view of a self for this task (about panel). */
export function selfScopeView(scope:SelfScope,t:TemporaryTask){
 const inUse=t.assignment?.selfId===scope.self.id;
 return{self:{id:scope.self.id,name:scope.self.name,version:scope.self.version,lifecycleVersion:scope.self.lifecycleVersion??0},linked:inUse,
  goals:scope.goals.map(g=>({id:g.memory.id,text:g.memory.text,role:GOAL_ROLE_LABELS[g.memory.guidance!.role]??'目标',deadline:g.memory.guidance!.deadline??null,used:g.used,overLimit:!!g.overLimit})),
  materials:scope.materials.map(x=>({id:x.material.id,title:x.material.title,chars:x.material.text.length,used:x.used,overLimit:!!x.overLimit})),
  methods:scope.methods.map(x=>({...x,inUse:inUse&&t.selfMethod?.bindingId===x.bindingId&&JSON.stringify(x.selection)===JSON.stringify(t.method)})),
  notSent:scope.notSent,limits:{goals:SELF_GOAL_LIMIT,materials:SELF_MATERIAL_LIMIT}};
}
