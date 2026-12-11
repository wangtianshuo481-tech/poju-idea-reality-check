import {z} from 'zod';
import {type Database,type Meta,fail,generation,list,object,sha,now,uuid,replay,mutate,put} from './store';
import type {TemporaryTask} from '../temporary-task-types';
import type {TemporaryArtifact} from '../temporary-artifact-types';
import type {WorldEvent,Material} from '../world-types';
import type {Manuscript} from '../manuscript-types';
import {topicIdOf,LEGACY_TOPIC} from '../topic-types';
import {
 experienceFeedbackSchema,experienceSchema,experienceApplicationSchema,experienceFieldsSchema,conditionJudgementSchema,applicationTargetSchema,chatScopeSchema,
 checkResult,scopeKey,APPLICATION_STATE_TEXT,MAX_ADOPTED_PER_TASK,
 type Experience,type ExperienceApplication,type ExperienceFeedback,type ApplicationState,type ExperienceRef,type ChatScope,
} from '../experience-types';

type C={db:Database;owner:string};
const operationId=z.string().min(8).max(100).regex(/^[\w-]+$/),gen=z.number().int().positive(),uid=z.string().uuid(),positive=z.number().int().positive();
const LIMITS={feedback:256,experiences:128,applications:512};

async function readMeta(c:C,expected?:number){const m=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();if(!m)fail(404,'not_found','当前账户尚未建立内容。');if(expected!==undefined)generation(m,expected);return{...m!,...(c.db.requestLifecycle?{requestLifecycle:c.db.requestLifecycle}:{})};}
const ownerKey=async(c:C)=>(await sha('island-owner:'+c.owner)).slice(0,32);
function read<S extends z.ZodTypeAny>(s:S,v:unknown,message='内容不完整或超出范围；没有保存。'):z.output<S>{const p=s.safeParse(v);if(!p.success)fail(400,'experience_input',message);return p.data;}
const versionCondition=(c:C,m:Meta,kind:string,id:string,version:number)=>({sql:"EXISTS(SELECT 1 FROM island_objects WHERE owner=? AND generation=? AND kind=? AND id=? AND version=?)",values:[c.owner,m.generation,kind,id,version]});
const experienceCondition=(c:C,m:Meta,e:Experience)=>({sql:"EXISTS(SELECT 1 FROM island_objects WHERE owner=? AND generation=? AND kind='experience' AND id=? AND version=? AND json_extract(data,'$.updatedAt')=?)",values:[c.owner,m.generation,e.id,e.version,e.updatedAt]});
async function count(c:C,m:Meta,kind:string){return (await c.db.prepare('SELECT COUNT(*) AS n FROM island_objects WHERE owner=? AND generation=? AND kind=?').bind(c.owner,m.generation,kind).first<{n:number}>())?.n??0;}
async function loadTask(c:C,m:Meta,id:string){const t=await object<TemporaryTask>(c.db,m,'temporary_task',id);if(!t)fail(404,'experience_task','没有找到这项任务。');return t!;}
async function loadArtifact(c:C,m:Meta,id:string){const a=await object<TemporaryArtifact>(c.db,m,'temporary_artifact',id);if(!a)fail(404,'experience_artifact','没有找到这份成果。');return a!;}
async function loadExperience(c:C,m:Meta,id:string){const e=await object<Experience>(c.db,m,'experience',id);if(!e)fail(404,'experience_missing','没有找到这条经验。');return e!;}
async function loadApplication(c:C,m:Meta,id:string){const a=await object<ExperienceApplication>(c.db,m,'experience_application',id);if(!a)fail(404,'experience_application_missing','没有找到这条适用记录。');return a!;}
const current=(e:Experience)=>e.revisions.at(-1)!;

/** Reads the text a B quote points at: only the owner's own words in B, or a material saved in B. */
export type Resolve=(kind:'message'|'material',id:string)=>Promise<string|undefined>;
export const taskResolver=(task:TemporaryTask):Resolve=>async(kind,id)=>kind==='message'?task.messages.find(x=>x.id===id&&x.role==='user')?.text:(task.materials??[]).find(x=>x.id===id)?.text;
/** Avatar chat: an owner message of this Self in this very conversation, or a live material of this Self. */
export const chatResolver=(c:C,m:Meta,s:ChatScope):Resolve=>async(kind,id)=>{
 if(kind==='message'){const e=await object<WorldEvent>(c.db,m,'event',id);return e&&e.type==='user'&&e.selfId===s.selfId&&topicIdOf(e)===s.topicId?e.text:undefined;}
 const x=await object<Material>(c.db,m,'material',id);return x&&x.selfId===s.selfId&&!x.deletion?x.text:undefined;};
async function resolverFor(c:C,m:Meta,app:{taskId?:string;chat?:ChatScope}):Promise<Resolve|null>{
 if(app.taskId){const t=await object<TemporaryTask>(c.db,m,'temporary_task',app.taskId);return t?taskResolver(t):null;}
 return await object(c.db,m,'self',app.chat!.selfId)?chatResolver(c,m,app.chat!):null;}
const here=(a:{taskId?:string})=>a.taskId?'本任务':'这段对话';
async function evidenceValid(resolve:Resolve,e:{kind:'message'|'material';sourceId:string;start:number;end:number;quoteHash:string}){
 const text=await resolve(e.kind,e.sourceId);
 return !!text&&e.end<=text.length&&await sha(text.slice(e.start,e.end))===e.quoteHash;
}

/** One place decides what an application means now; send, display and backup all use it. */
export async function applicationState(app:ExperienceApplication,exp:Experience|null,resolve:Resolve|null):Promise<ApplicationState>{
 if(!exp||exp.status==='withdrawn')return'withdrawn';
 const check=app.checks.at(-1)!,decision=app.decisions.filter(d=>d.checkNumber===check.number).at(-1);
 // An exclusion stays an exclusion when the experience is updated; only an explicit re-check changes it.
 if(check.result==='excluded'||decision?.decision==='excluded')return'excluded';
 if(check.experienceVersion!==exp.version||exp.status!=='active')return'needs_recheck';
 if(!resolve)return'evidence_missing';
 for(const j of check.judgements)if(j.evidence&&!await evidenceValid(resolve,j.evidence))return'evidence_missing';
 if(check.result==='pending')return'pending';
 if(decision?.decision==='adopted')return'adopted';
 if(decision?.decision==='no_change')return'no_change';
 return'applicable';
}

async function everything(c:C,m:Meta){
 const [feedback,experiences,applications,tasks,artifacts]=await Promise.all([
  list<ExperienceFeedback>(c.db,m,'experience_feedback',undefined,LIMITS.feedback+1),
  list<Experience>(c.db,m,'experience',undefined,LIMITS.experiences+1),
  list<ExperienceApplication>(c.db,m,'experience_application',undefined,LIMITS.applications+1),
  list<TemporaryTask>(c.db,m,'temporary_task',undefined,65),
  list<TemporaryArtifact>(c.db,m,'temporary_artifact',undefined,257)]);
 if(feedback.length>LIMITS.feedback||experiences.length>LIMITS.experiences||applications.length>LIMITS.applications||tasks.length>64||artifacts.length>256)fail(413,'experience_limit','经验记录超过本版完整读取范围，没有截断。');
 return{feedback,experiences,applications,tasks,artifacts};
}

/** Experiences actually supplied to the model for one B: adopted, current, evidence still valid. */
async function suppliedFor(c:C,m:Meta,key:string,resolve:Resolve){
 const apps=(await list<ExperienceApplication>(c.db,m,'experience_application',undefined,LIMITS.applications+1)).filter(a=>scopeKey(a)===key);
 const out:{ref:ExperienceRef;exp:Experience;check?:ExperienceApplication['checks'][number]}[]=[];
 for(const app of apps){const exp=await object<Experience>(c.db,m,'experience',app.experienceId);if(await applicationState(app,exp,resolve)!=='adopted')continue;
  out.push({ref:{experienceId:exp!.id,experienceVersion:exp!.version,applicationId:app.id,checkNumber:app.checks.at(-1)!.number},exp:exp!,check:app.checks.at(-1)});}
 if(out.length>MAX_ADOPTED_PER_TASK)fail(409,'experience_adopted_limit','这里采用的经验超过上限，没有发送；请先排除一条。');
 return out;
}
export const suppliedExperiences=(c:C,m:Meta,task:TemporaryTask)=>suppliedFor(c,m,scopeKey({taskId:task.id}),taskResolver(task));
export const suppliedChatExperiences=(c:C,m:Meta,s:ChatScope)=>suppliedFor(c,m,scopeKey({chat:s}),chatResolver(c,m,s));
/** Same refs (application, check, experience version) in any order. */
export const sameExperienceRefs=(a:ExperienceRef[]|undefined,b:ExperienceRef[])=>{const k=(r:ExperienceRef)=>`${r.applicationId}:${r.checkNumber}:${r.experienceId}:${r.experienceVersion}`,x=(a??[]).map(k).sort(),y=b.map(k).sort();return x.length===y.length&&x.every((v,i)=>v===y[i]);};
/** Model-facing view: only the owner-written experience, never the source task's chat or feedback text. */
// 2026-11-06 review: the model also sees the owner's own verdict for each condition (not the quoted text),
// so it knows what the owner checked; verdicts are the owner's judgement, not external fact.
export function experienceContext(items:{ref:ExperienceRef;exp:Experience;check?:ExperienceApplication['checks'][number]}[]){
 return items.map(({ref,exp,check})=>{const r=current(exp),verdict=(id:string)=>check?.judgements.find(j=>j.conditionId===id)?.verdict;return{experienceId:ref.experienceId,version:ref.experienceVersion,title:r.fields.title,approach:r.fields.approach,interpretation:r.fields.interpretation,limits:r.fields.limits,counterexamples:r.fields.counterexamples,unknowns:r.fields.unknowns,conditions:r.fields.conditions.map(x=>({kind:x.kind,text:x.text,...(verdict(x.id)?{ownerVerdict:verdict(x.id)}:{})})),basis:r.simulated?'含模拟或设想的反馈，不是现实结果':'来自本人记录的实际反馈',feedbackCount:r.basis.length};});
}
export const EXPERIENCE_PROMPT=' experiences是本人从另一项任务的反馈中整理、并已在本任务逐条核对条件后决定采用的有条件经验。conditions里的ownerVerdict是本人在本任务核对时的结论（met满足、not_met不满足、unknown未知），是本人的判断，不是外部事实。使用规则：①本人在本任务的明确要求优先：经验做法与之冲突时按本人要求，并用一句话说明这次没有按该经验做及原因；②本人之后新说的情况使某条件不再成立时，不按经验做，并用一句话说明；③不冲突且条件仍成立时，按approach执行，并用一句话点明依据了哪条经验（写title）。它不是本任务的事实，不能说本人在本任务做过或得到过这些结果；basis写明含模拟的不得当作现实结果；有反例或未知时不要把它说成普遍规律。';

export const CHAT_EXPERIENCE_PROMPT=' experiences是本人从某项任务的实际反馈中整理、并已在这段分身对话里逐条核对条件后决定采用的有条件经验。conditions里的ownerVerdict是本人在这段对话核对时的结论（met满足、not_met不满足、unknown未知），是本人的判断，不是外部事实。使用规则：①本人在这段对话的明确要求优先：经验做法与之冲突时按本人要求，并用一句话说明这次没有按该经验做及原因；②本人之后新说的情况使某条件不再成立时，不按经验做，并用一句话说明；③不冲突且条件仍成立时，按approach执行，并用一句话点明依据了哪条经验（写title）。它不是分身设定、这段对话或本人在这里的事实，不能说本人或分身做过或得到过这些结果；basis写明含模拟的不得当作现实结果；有反例或未知时不要把它说成普遍规律。';

/** Applications whose experience was withdrawn or whose use here was excluded. Replies written while
 * they were supplied stop reaching the AI (live G01, 2026-11-06: after a withdrawal the model copied
 * the earlier experience-based reply). The owner's own messages and all saved text are kept. */
export async function experienceApplicationsOff(c:C,m:Meta){
 const apps=await list<ExperienceApplication>(c.db,m,'experience_application',undefined,LIMITS.applications+1),off=new Set<string>();if(!apps.length)return off;
 const exps=new Map((await list<Experience>(c.db,m,'experience',undefined,LIMITS.experiences+1)).map(e=>[e.id,e]));
 for(const a of apps){const s=await applicationState(a,exps.get(a.experienceId)??null,null);if(s==='withdrawn'||s==='excluded')off.add(a.id);}
 return off;
}
const carriesOff=(refs:ExperienceRef[]|undefined,off:Set<string>)=>!!refs?.some(r=>off.has(r.applicationId));
/** Avatar chats: AI events of runs whose owner message carried an application that is now off, plus AI events citing them. */
export async function experienceHiddenSources(c:C,m:Meta){
 const hidden=new Set<string>(),off=await experienceApplicationsOff(c,m);if(!off.size)return hidden;
 const events=(await c.db.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='event'").bind(c.owner,m.generation).all<{data:string}>()).results.map(r=>JSON.parse(r.data) as WorldEvent);
 const runs=new Set(events.filter(e=>e.type==='user'&&e.runId&&carriesOff(e.experienceRefs,off)).map(e=>e.runId!));if(!runs.size)return hidden;
 for(const e of events)if(e.type!=='user'&&e.runId&&runs.has(e.runId))hidden.add(e.id);
 let changed=true;while(changed){changed=false;for(const e of events)if(e.type!=='user'&&!hidden.has(e.id)&&(e.sourceIds??[]).some(id=>hidden.has(id))){hidden.add(e.id);changed=true;}}
 return hidden;
}
/** Temporary tasks: run ids whose assistant reply was written with an application that is now off. */
export function taskRunsWithOffExperience(task:TemporaryTask,off:Set<string>){return new Set(task.messages.filter(x=>x.role==='user'&&carriesOff((x as any).experienceRefs,off)).map(x=>x.runId));}

/** One hop in an avatar chat: replies to owner messages that carried this application, and kept drafts from those replies or chosen as target. */
async function chatInfluence(c:C,m:Meta,app:ExperienceApplication){
 const s=app.chat!,rows=async(sql:string,...v:unknown[])=>(await c.db.prepare(sql).bind(c.owner,m.generation,s.selfId,...v).all<{data:string}>()).results.map(r=>JSON.parse(r.data));
 const users=(await rows("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='event' AND self_id=? AND instr(data,?)>0 LIMIT 200",app.id) as WorldEvent[]).filter(e=>e.type==='user'&&topicIdOf(e)===s.topicId&&e.experienceRefs?.some(r=>r.applicationId===app.id)).map(e=>e.id);
 const replies:string[]=[];
 for(const u of users)for(const e of await rows("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='event' AND self_id=? AND json_extract(data,'$.type')='speech' AND instr(data,?)>0 LIMIT 40",u) as WorldEvent[])if(e.sourceIds?.includes(u)&&!replies.includes(e.id))replies.push(e.id);
 const targets=new Set(app.decisions.flatMap(d=>d.target?[d.target.artifactId]:[]));
 const drafts=await rows("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='manuscript' AND self_id=? LIMIT 200") as Manuscript[];
 return{replies,artifacts:drafts.filter(x=>targets.has(x.id)||x.revisions.some(r=>replies.includes(r.sourceEventId))).map(x=>({artifactId:x.id,title:x.title,via:targets.has(x.id)?'target' as const:'reply' as const}))};
}
/** Text of a kept chat draft revision: the owner/AI edit if any, otherwise the reply it was kept from. */
async function draftText(c:C,m:Meta,selfId:string,artifactId:string,revisionId:string){
 const d=await object<Manuscript>(c.db,m,'manuscript',artifactId),r=d?.selfId===selfId?d.revisions.find(x=>x.id===revisionId):undefined;if(!r)return undefined;
 return r.content??(await object<WorldEvent>(c.db,m,'event',r.sourceEventId))?.text;
}

function influence(app:ExperienceApplication,task:TemporaryTask|undefined,artifacts:TemporaryArtifact[]){
 if(!task)return{replies:[],artifacts:[]};
 const runs=new Set(task.messages.filter(x=>x.role==='user'&&(x as any).experienceRefs?.some((r:ExperienceRef)=>r.applicationId===app.id)).map(x=>x.runId));
 const replies=task.messages.filter(x=>x.role==='assistant'&&runs.has(x.runId)).map(x=>x.id);
 const targets=new Set(app.decisions.flatMap(d=>d.target?[d.target.artifactId]:[]));
 const affected=artifacts.filter(a=>a.taskId===task.id&&(replies.includes(a.sourceMessageId)||targets.has(a.id))).map(a=>({artifactId:a.id,title:a.title,via:targets.has(a.id)?'target' as const:'reply' as const}));
 return{replies,artifacts:affected};
}

const fieldsInput=experienceFieldsSchema;
const feedbackInput={text:z.string(),origin:z.enum(['owner_report','external_receipt','simulation']),outcome:z.enum(['helped','failed','mixed','unknown']),occurredOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()};

export async function experienceDispatch(c:C,method:string,path:string,data:unknown,url:URL){
 if(!/^\/(experiences|experience-applications)(\/|$)/.test(path))return{handled:false as const};
 const key=await ownerKey(c);
 if(method==='GET'&&path==='/experiences'){
  if([...url.searchParams.keys()].some(k=>k!=='generation')||url.searchParams.getAll('generation').length!==1)fail(400,'experience_scope','请重新核对当前账户。');
  const m=await readMeta(c,Number(url.searchParams.get('generation'))),all=await everything(c,m);
  const tasks=new Map(all.tasks.map(t=>[t.id,t])),exps=new Map(all.experiences.map(e=>[e.id,e]));
  const applications=await Promise.all(all.applications.map(async a=>{const t=a.taskId?tasks.get(a.taskId):undefined,state=await applicationState(a,exps.get(a.experienceId)??null,a.taskId?(t?taskResolver(t):null):await resolverFor(c,m,a));return{...a,state,stateText:APPLICATION_STATE_TEXT[state],influence:a.taskId?influence(a,t,all.artifacts):await chatInfluence(c,m,a)};}));
  return{handled:true as const,result:{ownerKey:key,generation:m.generation,feedback:all.feedback,experiences:all.experiences,applications}};
 }
 if(method!=='POST')fail(405,'method','这项操作不支持。');
 const done=async(m:Meta,op:string,binding:unknown,response:Record<string,unknown>,puts:ReturnType<typeof put>[],condition?:{sql:string;values:unknown[]})=>({handled:true as const,result:await mutate(c.db,m,op,binding,{ownerKey:key,generation:m.generation,...response},puts,condition?{condition}:{})});

 // A: record what actually happened after using an exact result version.
 if(path==='/experiences/feedback'){
  const p=read(z.object({generation:gen,operationId,taskId:uid,artifactId:uid,revisionId:uid,...feedbackInput}).strict(),data),m=await readMeta(c,p.generation),binding={route:'experience-feedback',...p},old=await replay(c.db,m,p.operationId,binding);if(old)return{handled:true as const,result:old};
  const task=await loadTask(c,m,p.taskId),artifact=await loadArtifact(c,m,p.artifactId),revision=artifact.revisions.find(r=>r.id===p.revisionId);
  if(artifact.taskId!==task.id||!revision)fail(409,'experience_feedback_scope','反馈必须对应这项任务里一份成果的具体版本。');
  if(await count(c,m,'experience_feedback')>=LIMITS.feedback)fail(413,'experience_limit','反馈记录已达本版上限，已有记录保留。');
  const stamp=now(),fb:ExperienceFeedback={id:uuid(),taskId:task.id,artifactId:artifact.id,revisionId:revision!.id,contentHash:revision!.contentHash,version:1,versions:[{version:1,text:p.text.trim(),origin:p.origin,outcome:p.outcome,...p.occurredOn?{occurredOn:p.occurredOn}:{},createdAt:stamp}],createdAt:stamp,updatedAt:stamp};
  if(!experienceFeedbackSchema.safeParse(fb).success)fail(400,'experience_input','反馈内容不完整或超出范围；没有保存。');
  return done(m,p.operationId,binding,{feedback:fb},[put('experience_feedback',fb,'')]);
 }
 const correct=path.match(/^\/experiences\/feedback\/([\w-]+)\/correct$/);
 if(correct){
  const p=read(z.object({generation:gen,operationId,baseVersion:positive,...feedbackInput}).strict(),data),m=await readMeta(c,p.generation),binding={route:'experience-feedback-correct',id:correct[1],...p},old=await replay(c.db,m,p.operationId,binding);if(old)return{handled:true as const,result:old};
  const fb=await object<ExperienceFeedback>(c.db,m,'experience_feedback',correct[1]);if(!fb)fail(404,'experience_feedback_missing','没有找到这条反馈。');
  if(fb!.version!==p.baseVersion)fail(409,'experience_changed','这条反馈已有更新，请重新查看；没有保存。');
  const stamp=now(),next:ExperienceFeedback={...fb!,version:fb!.version+1,versions:[...fb!.versions,{version:fb!.version+1,text:p.text.trim(),origin:p.origin,outcome:p.outcome,...p.occurredOn?{occurredOn:p.occurredOn}:{},createdAt:stamp}],updatedAt:stamp};
  if(!experienceFeedbackSchema.safeParse(next).success)fail(400,'experience_input','更正内容不完整，或已达16次更正上限；没有保存。');
  return done(m,p.operationId,binding,{feedback:next},[put('experience_feedback',next,'')],versionCondition(c,m,'experience_feedback',fb!.id,fb!.version));
 }
 const basisFor=async(m:Meta,ids:string[])=>{const items:ExperienceFeedback[]=[];for(const id of ids){const fb=await object<ExperienceFeedback>(c.db,m,'experience_feedback',id);if(!fb)fail(409,'experience_basis','所选反馈不存在。');items.push(fb!);}
  if(new Set(items.map(f=>f.taskId)).size!==1)fail(409,'experience_basis','一条经验只依据同一项任务的反馈整理；不同任务的反馈请分别整理。');
  return{taskId:items[0].taskId,basis:items.map(f=>({feedbackId:f.id,feedbackVersion:f.version})),simulated:items.some(f=>f.versions.at(-1)!.origin==='simulation')};};
 // E: an owner-written conditional experience; starts as a candidate and is never applied automatically.
 if(path==='/experiences'){
  const p=read(z.object({generation:gen,operationId,feedbackIds:z.array(uid).min(1).max(8),fields:fieldsInput}).strict(),data,'经验内容不完整：需要做法、解释、限制和至少一条必要条件。'),m=await readMeta(c,p.generation),binding={route:'experience-create',...p},old=await replay(c.db,m,p.operationId,binding);if(old)return{handled:true as const,result:old};
  if(new Set(p.feedbackIds).size!==p.feedbackIds.length)fail(400,'experience_input','反馈重复。');
  if(await count(c,m,'experience')>=LIMITS.experiences)fail(413,'experience_limit','经验已达本版上限，已有记录保留。');
  const b=await basisFor(m,p.feedbackIds),stamp=now(),exp:Experience={id:uuid(),sourceTaskId:b.taskId,version:1,status:'candidate',revisions:[{version:1,fields:p.fields,basis:b.basis,simulated:b.simulated,reason:'',createdAt:stamp}],statusHistory:[{status:'candidate',reason:'',at:stamp}],createdAt:stamp,updatedAt:stamp};
  if(!experienceSchema.safeParse(exp).success)fail(400,'experience_input','经验内容无法核对；没有保存。');
  return done(m,p.operationId,binding,{experience:exp},[put('experience',exp,'')]);
 }
 const revise=path.match(/^\/experiences\/([\w-]+)\/revise$/);
 if(revise){
  const p=read(z.object({generation:gen,operationId,baseVersion:positive,fields:fieldsInput,reason:z.string().trim().min(1).max(500),feedbackIds:z.array(uid).min(1).max(8).optional()}).strict(),data,'修改内容不完整：请写明修改原因。'),m=await readMeta(c,p.generation),binding={route:'experience-revise',id:revise[1],...p},old=await replay(c.db,m,p.operationId,binding);if(old)return{handled:true as const,result:old};
  const exp=await loadExperience(c,m,revise[1]);if(exp.version!==p.baseVersion)fail(409,'experience_changed','这条经验已有更新，请重新查看；没有保存。');
  if(exp.status==='withdrawn')fail(409,'experience_withdrawn','已撤回的经验不能再修改或重新启用；需要时请依据反馈另行整理。');
  const b=p.feedbackIds?await basisFor(m,p.feedbackIds):{taskId:exp.sourceTaskId,basis:current(exp).basis.map(x=>x),simulated:current(exp).simulated};
  if(b.taskId!==exp.sourceTaskId)fail(409,'experience_basis','修改时只能依据原任务的反馈。');
  // Refresh basis to the latest corrected feedback versions.
  const basis=[];let simulated=false;for(const item of b.basis){const fb=await object<ExperienceFeedback>(c.db,m,'experience_feedback',item.feedbackId);if(!fb)fail(409,'experience_basis','依据的反馈已不存在。');basis.push({feedbackId:fb!.id,feedbackVersion:fb!.version});simulated||=fb!.versions.at(-1)!.origin==='simulation';}
  const stamp=now(),next:Experience={...exp,version:exp.version+1,revisions:[...exp.revisions,{version:exp.version+1,fields:p.fields,basis,simulated,reason:p.reason,createdAt:stamp}],updatedAt:stamp};
  if(!experienceSchema.safeParse(next).success)fail(400,'experience_input','修改后的经验无法核对，或已达32次修改上限；没有保存。');
  return done(m,p.operationId,binding,{experience:next},[put('experience',next,'')],experienceCondition(c,m,exp));
 }
 const status=path.match(/^\/experiences\/([\w-]+)\/status$/);
 if(status){
  const p=read(z.object({generation:gen,operationId,baseVersion:positive,baseStatus:z.enum(['candidate','active','rejected','withdrawn']),status:z.enum(['candidate','active','rejected','withdrawn']),reason:z.string().trim().max(500)}).strict(),data),m=await readMeta(c,p.generation),binding={route:'experience-status',id:status[1],...p},old=await replay(c.db,m,p.operationId,binding);if(old)return{handled:true as const,result:old};
  const exp=await loadExperience(c,m,status[1]);if(exp.version!==p.baseVersion||exp.status!==p.baseStatus)fail(409,'experience_changed','这条经验已有更新，请重新查看；没有保存。');
  const allowed:Record<Experience['status'],Experience['status'][]>={candidate:['active','rejected','withdrawn'],active:['withdrawn'],rejected:['candidate','withdrawn'],withdrawn:[]};
  if(!allowed[exp.status].includes(p.status))fail(409,'experience_status',exp.status==='withdrawn'?'已撤回的经验不能重新启用。':'当前状态不能这样改。');
  if(p.status==='withdrawn'&&!p.reason)fail(400,'experience_input','撤回时请写明原因。');
  // Status does not add a content version, so the write is guarded by the exact previous record time.
  const stamp=now(),next:Experience={...exp,status:p.status,statusHistory:[...exp.statusHistory,{status:p.status,reason:p.reason,at:stamp}],updatedAt:stamp};
  if(!experienceSchema.safeParse(next).success)fail(409,'experience_status','状态记录已满或不一致；没有保存。');
  return done(m,p.operationId,binding,{experience:next},[put('experience',next,'')],experienceCondition(c,m,exp));
 }
 // B: per-condition check in a different task, using B's own words or B's own materials.
 const check=path.match(/^\/experiences\/([\w-]+)\/check$/);
 if(check){
  const p=read(z.object({generation:gen,operationId,taskId:uid.optional(),chat:chatScopeSchema.optional(),experienceVersion:positive,applicationVersion:positive.optional(),judgements:z.array(conditionJudgementSchema).min(1).max(8)}).strict().refine(x=>(x.taskId===undefined)!==(x.chat===undefined)),data,'每条条件都要判断；“满足”或“不满足”需要引用这里你说过的话或保存的资料。'),m=await readMeta(c,p.generation),binding={route:'experience-check',id:check[1],...p},old=await replay(c.db,m,p.operationId,binding);if(old)return{handled:true as const,result:old};
  const exp=await loadExperience(c,m,check[1]),scope=p.taskId?{taskId:p.taskId}:{chat:p.chat!};let resolve:Resolve;
  if(p.taskId){const task=await loadTask(c,m,p.taskId);resolve=taskResolver(task);if(task.id===exp.sourceTaskId)fail(409,'experience_same_task','这是整理出这条经验的原任务；在原任务里改标题或重做，不算把经验用到另一项任务。');}
  else{const s=p.chat!,self=await object<{id:string;trashedAt?:string}>(c.db,m,'self',s.selfId);if(!self||self.trashedAt)fail(404,'experience_chat','没有找到这个分身，或它已移到回收站。');
   if(s.topicId!==LEGACY_TOPIC){const topic=await object<{selfId:string}>(c.db,m,'topic',s.topicId);if(!topic||topic.selfId!==s.selfId)fail(404,'experience_chat','没有找到这段对话。');}
   resolve=chatResolver(c,m,s);}
  if(exp.status!=='active')fail(409,'experience_not_active',exp.status==='withdrawn'?'这条经验已撤回，不能再用到其他任务或对话。':'只有你已采用为可复用的经验才能核对是否适用。');
  if(exp.version!==p.experienceVersion)fail(409,'experience_changed','经验已有新版，请按新版条件重新核对；没有保存。');
  const fields=current(exp).fields,ids=fields.conditions.map(x=>x.id);
  if(p.judgements.length!==ids.length||new Set(p.judgements.map(j=>j.conditionId)).size!==ids.length||p.judgements.some(j=>!ids.includes(j.conditionId)))fail(400,'experience_input','每条条件都要判断一次。');
  for(const j of p.judgements)if(j.evidence&&!await evidenceValid(resolve,j.evidence))fail(409,'experience_evidence',`依据必须原样引用${here(scope)}里你本人说过的话或保存的资料；AI回复和其他任务或对话的内容不能作为依据。`);
  const key=scopeKey(scope),apps=(await list<ExperienceApplication>(c.db,m,'experience_application',undefined,LIMITS.applications+1)).filter(a=>a.experienceId===exp.id&&scopeKey(a)===key);
  const existing=apps[0],stamp=now(),result=checkResult(fields,p.judgements);
  if(existing){
   if(existing.version!==p.applicationVersion)fail(409,'experience_changed','适用记录已有更新，请重新查看；没有保存。');
   const before=await applicationState(existing,exp,resolve),wasAdopted=existing.decisions.some(d=>d.decision==='adopted');
   const next:ExperienceApplication={...existing,version:existing.version+1,checks:[...existing.checks,{number:existing.checks.length+1,experienceVersion:exp.version,judgements:p.judgements,result,checkedAt:stamp}],repairs:wasAdopted&&(before==='needs_recheck'||before==='evidence_missing')?[...existing.repairs,{experienceVersion:exp.version,experienceStatus:exp.status,action:'rechecked',note:'',at:stamp}]:existing.repairs,updatedAt:stamp};
   if(!experienceApplicationSchema.safeParse(next).success)fail(409,'experience_input','这条适用记录已达核对次数上限；没有保存。');
   return done(m,p.operationId,binding,{application:next,result},[put('experience_application',next,'')],versionCondition(c,m,'experience_application',existing.id,existing.version));
  }
  if(p.applicationVersion!==undefined)fail(409,'experience_changed','适用记录不存在，请重新查看。');
  if(await count(c,m,'experience_application')>=LIMITS.applications)fail(413,'experience_limit','适用记录已达本版上限。');
  const app:ExperienceApplication={id:uuid(),experienceId:exp.id,...scope,version:1,checks:[{number:1,experienceVersion:exp.version,judgements:p.judgements,result,checkedAt:stamp}],decisions:[],outcomes:[],repairs:[],createdAt:stamp,updatedAt:stamp};
  if(!experienceApplicationSchema.safeParse(app).success)fail(400,'experience_input','适用核对内容无法保存。');
  const unique=p.taskId?{sql:"NOT EXISTS(SELECT 1 FROM island_objects WHERE owner=? AND generation=? AND kind='experience_application' AND json_extract(data,'$.experienceId')=? AND json_extract(data,'$.taskId')=?)",values:[c.owner,m.generation,exp.id,p.taskId]}
   :{sql:"NOT EXISTS(SELECT 1 FROM island_objects WHERE owner=? AND generation=? AND kind='experience_application' AND json_extract(data,'$.experienceId')=? AND json_extract(data,'$.chat.selfId')=? AND json_extract(data,'$.chat.topicId')=?)",values:[c.owner,m.generation,exp.id,p.chat!.selfId,p.chat!.topicId]};
  return done(m,p.operationId,binding,{application:app,result},[put('experience_application',app,'')],unique);
 }
 const appRoute=path.match(/^\/experience-applications\/([\w-]+)\/(decide|outcome|repair)$/);
 if(appRoute){
  const [,appId,action]=appRoute;
  const p=read(z.object({generation:gen,operationId,baseVersion:positive,decision:z.enum(['adopted','no_change','excluded']).optional(),reason:z.string().trim().max(500).optional(),target:applicationTargetSchema.optional(),verdict:z.enum(['helped','no_help','wrong_transfer','harmful']).optional(),text:z.string().trim().max(1000).optional(),repair:z.enum(['kept','excluded']).optional()}).strict(),data),m=await readMeta(c,p.generation),binding={route:'experience-application-'+action,id:appId,...p},old=await replay(c.db,m,p.operationId,binding);if(old)return{handled:true as const,result:old};
  const app=await loadApplication(c,m,appId);if(app.version!==p.baseVersion)fail(409,'experience_changed','适用记录已有更新，请重新查看；没有保存。');
  const exp=await object<Experience>(c.db,m,'experience',app.experienceId),resolve=await resolverFor(c,m,app),state=await applicationState(app,exp,resolve),stamp=now(),check=app.checks.at(-1)!;
  let next:ExperienceApplication;
  if(action==='decide'){
   if(!p.decision||!p.reason)fail(400,'experience_input','请选择怎样处理，并写明理由。');
   if(p.decision!=='excluded'&&!['applicable','adopted','no_change'].includes(state))fail(409,'experience_not_applicable',`当前状态是“${APPLICATION_STATE_TEXT[state]}”，不能采用；请先重新核对条件。`);
   if(p.decision==='adopted'){
    const key=scopeKey(app),others=(await list<ExperienceApplication>(c.db,m,'experience_application',undefined,LIMITS.applications+1)).filter(a=>scopeKey(a)===key&&a.id!==app.id);let adopted=0;
    for(const o of others)if(await applicationState(o,await object<Experience>(c.db,m,'experience',o.experienceId),resolve)==='adopted')adopted++;
    if(adopted>=MAX_ADOPTED_PER_TASK)fail(409,'experience_adopted_limit',`${app.taskId?'一项任务':'一段对话'}最多同时采用${MAX_ADOPTED_PER_TASK}条经验，不会静默少用；请先排除一条。`);
    if(p.target){let text:string|undefined;
     if(app.taskId){const a=await object<TemporaryArtifact>(c.db,m,'temporary_artifact',p.target.artifactId);text=a?.taskId===app.taskId?a.revisions.find(x=>x.id===p.target!.revisionId)?.content:undefined;}
     else text=await draftText(c,m,app.chat!.selfId,p.target.artifactId,p.target.revisionId);
     if(text===undefined||p.target.end>text.length||await sha(text.slice(p.target.start,p.target.end))!==p.target.selectionHash)fail(409,'experience_target',app.taskId?'受影响的段落必须来自本任务成果的这个版本。':'受影响的段落必须来自这个分身保留稿的这个版本。');}
   }else if(p.target)fail(400,'experience_input','只有采用时才记录影响的段落。');
   next={...app,version:app.version+1,decisions:[...app.decisions,{decision:p.decision,checkNumber:check.number,reason:p.reason,...p.target?{target:p.target}:{},at:stamp}],updatedAt:stamp};
  }else if(action==='outcome'){
   if(!p.verdict||!p.text)fail(400,'experience_input','请选择结果，并写下实际发生了什么。');
   if(!app.decisions.some(d=>d.decision==='adopted'))fail(409,'experience_not_adopted',`这条经验没有在${here(app)}采用过，没有可记录的迁移结果。`);
   next={...app,version:app.version+1,outcomes:[...app.outcomes,{verdict:p.verdict,text:p.text,at:stamp}],updatedAt:stamp};
  }else{
   if(!p.repair)fail(400,'experience_input','请选择处理方式。');
   if(!['needs_recheck','withdrawn','evidence_missing'].includes(state)||!app.decisions.some(d=>d.decision==='adopted'))fail(409,'experience_repair_scope','这条经验没有变化需要处理。');
   next={...app,version:app.version+1,repairs:[...app.repairs,{experienceVersion:exp?.version??0,experienceStatus:exp?.status??'withdrawn',action:p.repair,note:p.reason??'',at:stamp}],...p.repair==='excluded'?{decisions:[...app.decisions,{decision:'excluded' as const,checkNumber:check.number,reason:p.reason||'来源变化后由本人排除',at:stamp}]}:{},updatedAt:stamp};
  }
  if(!experienceApplicationSchema.safeParse(next).success)fail(409,'experience_input','记录已达上限或不一致；没有保存。');
  return done(m,p.operationId,binding,{application:next},[put('experience_application',next,'')],versionCondition(c,m,'experience_application',app.id,app.version));
 }
 return fail(404,'not_found','没有这项经验操作。');
}

/** Restore only records whose references still match the backup; never revive withdrawn experiences. */
type ChatBackup={selves:{id:string}[];topics?:{id:string;selfId:string}[];events:WorldEvent[];manuscripts?:Manuscript[]};
export async function validateExperienceBackup(d:{experienceFeedback?:ExperienceFeedback[];experiences?:Experience[];experienceApplications?:ExperienceApplication[]},tasks:TemporaryTask[],artifacts:TemporaryArtifact[],chat:ChatBackup={selves:[],events:[]}){
 const bad=(why:string)=>fail(400,'backup_experience',`经验记录与备份中的任务或成果无法核对（${why}），尚未恢复。`);
 const T=new Map(tasks.map(t=>[t.id,t])),A=new Map(artifacts.map(a=>[a.id,a]));
 const F=new Map<string,ExperienceFeedback>(),E=new Map<string,Experience>(),pairs=new Set<string>();
 for(const fb of d.experienceFeedback??[]){if(!experienceFeedbackSchema.safeParse(fb).success||F.has(fb.id))bad('反馈格式');const a=A.get(fb.artifactId),r=a?.revisions.find(x=>x.id===fb.revisionId);if(!T.has(fb.taskId)||!a||a.taskId!==fb.taskId||!r||r.contentHash!==fb.contentHash)bad('反馈对应的成果版本');F.set(fb.id,fb);}
 for(const e of d.experiences??[]){if(!experienceSchema.safeParse(e).success||E.has(e.id)||!T.has(e.sourceTaskId))bad('经验格式');
  for(const r of e.revisions){let simulated=false;for(const b of r.basis){const fb=F.get(b.feedbackId),v=fb?.versions.find(x=>x.version===b.feedbackVersion);if(!fb||fb.taskId!==e.sourceTaskId||!v)bad('经验依据');simulated||=v!.origin==='simulation';}if(r.simulated!==simulated)bad('模拟标记');}
  E.set(e.id,e);}
 const S=new Set(chat.selves.map(s=>s.id)),TP=new Map((chat.topics??[]).map(t=>[t.id,t])),EV=new Map(chat.events.map(e=>[e.id,e])),MS=new Map((chat.manuscripts??[]).map(x=>[x.id,x]));
 for(const a of d.experienceApplications??[]){if(!experienceApplicationSchema.safeParse(a).success)bad('适用记录格式');const e=E.get(a.experienceId);
  if(a.taskId){const t=T.get(a.taskId);if(!e||!t||t.id===e.sourceTaskId)bad('适用任务');}
  else{const s=a.chat!;if(!e||!S.has(s.selfId)||s.topicId!==LEGACY_TOPIC&&TP.get(s.topicId)?.selfId!==s.selfId)bad('适用的分身对话');}
  const key=a.experienceId+':'+scopeKey(a);if(pairs.has(key))bad('重复的适用记录');pairs.add(key);
  for(const ch of a.checks){const rev=e!.revisions.find(r=>r.version===ch.experienceVersion);if(!rev||checkResult(rev.fields,ch.judgements)!==ch.result||ch.judgements.length!==rev.fields.conditions.length)bad('条件判断');}
  for(const dec of a.decisions)if(dec.target){let text:string|undefined;
   if(a.taskId){const art=A.get(dec.target.artifactId);text=art?.taskId===a.taskId?art.revisions.find(x=>x.id===dec.target!.revisionId)?.content:undefined;}
   else{const ms=MS.get(dec.target.artifactId),r=ms?.selfId===a.chat!.selfId?ms.revisions.find(x=>x.id===dec.target!.revisionId):undefined;text=r?r.content??EV.get(r.sourceEventId)?.text:undefined;}
   if(text===undefined||dec.target.end>text.length||await sha(text.slice(dec.target.start,dec.target.end))!==dec.target.selectionHash)bad('受影响段落');}}
 const apps=new Map((d.experienceApplications??[]).map(a=>[a.id,a]));
 const refOk=(ref:ExperienceRef,a:ExperienceApplication|undefined)=>{const e=E.get(ref.experienceId);return!!a&&!!e&&a.experienceId===e.id&&a.checks.some(c=>c.number===ref.checkNumber&&c.experienceVersion===ref.experienceVersion);};
 for(const t of tasks)for(const msg of t.messages)for(const ref of ((msg as any).experienceRefs??[]) as ExperienceRef[]){const a=apps.get(ref.applicationId);if(!refOk(ref,a)||a!.taskId!==t.id)bad('消息中的经验引用');}
 for(const ev of chat.events)for(const ref of ev.experienceRefs??[]){const a=apps.get(ref.applicationId);if(ev.type!=='user'||!refOk(ref,a)||a!.chat?.selfId!==ev.selfId||a!.chat?.topicId!==topicIdOf(ev))bad('分身对话中的经验引用');}
}
