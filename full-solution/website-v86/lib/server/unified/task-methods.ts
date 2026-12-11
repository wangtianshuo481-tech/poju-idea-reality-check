import {guidanceSchema} from '../../unified/skill-schema';
// A task uses one explicit version as advice. Its steps do not grant tools or access to lesson materials.
import {z} from 'zod';
import {CONTENT_LANGS,contentLanguage} from '../../i18n/core';
import {KIND} from '../../unified/domain';
import {uFail} from '../../unified/errors';
import {relevance} from '../../unified/guide-logic';
import {guideMethods,GUIDE_METHODS_ORIGIN,type GuideLang,type GuideMethod} from '../../unified/guide-methods';
import {taskMethodRef,type TaskMethodGrant,type TaskMethodRef} from '../../unified/task-methods';
import {addRoutes,parse} from './api';
import {at,commit,recordVersionGuard,uid,type Ctx,type Plan} from './db';
import {grantForRecipient,grantedVersion,grantStatus} from './grants';
import {currentTask,taskIdleGuards} from './task-materials';

type Guards=NonNullable<Plan['guards']>;
type Method=TaskMethodRef&{versionLabel:string;title:string;description:string;goals:string[];intended_users:string[];steps:string[];criteria:string[];cautions:string[];preparation?:string[];inputs?:string[];author?:string;example?:{situation:string;finishedWork:string}};
const version=z.number().int().positive();
const mutation=z.discriminatedUnion('action',[
 z.object({action:z.literal('select'),version,method:taskMethodRef}).strict(),
 z.object({action:z.literal('remove'),version}).strict(),
]);

function guideSource(m:GuideMethod,lang:GuideLang):Method{
 const origin=GUIDE_METHODS_ORIGIN;
 return{kind:'guide',id:m.id,revision:origin.release+':'+lang+':'+origin.sha256,versionLabel:'v'+origin.release,
  title:m.title,description:m.description,goals:[m.goal],intended_users:[m.applicability],steps:[...m.steps],criteria:[...m.criteria],cautions:[m.cautions],preparation:m.steps.slice(0,1),example:m.example};
}

type OwnRow={id:string;parentId:string;version:number;contentHash:string;label:string;title:string;description:string;goals:string;users:string;steps:string;criteria:string;cautions:string;inputSchema:string;preparation:string};
// Publish-time projection only. Never offer another person's teaching copy or an independent exercise.
// Limit columns to procedure and stated criteria; examples, source bodies and grading keys stay on the lesson route.
const pageSize=100;
async function ownMethodPage(c:Ctx,id?:string,after=''){
 const rows=await c.db.prepare(`SELECT v.id,v.parent_id parentId,v.version,
  json_extract(v.data,'$.contentHash') contentHash,json_extract(v.data,'$.version') label,
  json_extract(v.data,'$.guidance.title') title,json_extract(v.data,'$.guidance.description') description,
  json_extract(v.data,'$.guidance.goals') goals,json_extract(v.data,'$.guidance.intended_users') users,
  ${id?"(SELECT json_group_array(json_extract(s.value,'$.instruction')) FROM json_each(v.data,'$.guidance.steps') s)":"'[]'"} steps,
  ${id?"(SELECT json_group_array(json_extract(s.value,'$.criterion')) FROM json_each(v.data,'$.guidance.rubric') s)":"'[]'"} criteria,
  json_extract(v.data,'$.guidance.out_of_scope') cautions,
 ${id?"json_extract(v.data,'$.guidance.input_schema')":"'{}'"} inputSchema, ${id?"json_extract(v.data,'$.guidance.prerequisites')":"'[]'"} preparation
  FROM u_records v JOIN u_records a ON a.owner=v.owner AND a.kind=? AND a.id=v.parent_id AND a.deleted_at IS NULL
  WHERE v.owner=? AND v.kind=? AND v.deleted_at IS NULL AND v.state='published'
   AND json_extract(v.data,'$.state')='published' AND json_extract(v.data,'$.skillId')=a.id
   AND json_type(v.data,'$.guidance')='object' AND json_extract(v.data,'$.sharedFrom') IS NULL
   AND COALESCE(json_extract(v.data,'$.sharedCopy'),0)=0 AND substr(v.id,1,3)<>'sv-'
   AND COALESCE(json_extract(v.data,'$.system'),0)=0 AND COALESCE(json_extract(v.data,'$.guidance.permissions.network'),0)=0
   AND NOT EXISTS(SELECT 1 FROM json_each(v.data,'$.guidance.permissions.tools') t WHERE t.value NOT IN ('form','artifact_check'))
   AND COALESCE(json_array_length(v.data,'$.guidance.teaching.independent_steps'),0)=0
   ${id?'AND v.id=?':'AND v.id>?'} ORDER BY v.id LIMIT ?`)
  .bind(KIND.skill,c.owner,KIND.skillVersion,id??after,id?1:pageSize).all<OwnRow>();
 return rows.results.map(r=>{
  const input=JSON.parse(r.inputSchema??'{}');
  const method:Method={inputs:(input.required??[]).map((name:string)=>input.properties?.[name]?.description??name),preparation:JSON.parse(r.preparation??'[]'),kind:'owned',id:r.id,revision:r.label+':'+r.contentHash,versionLabel:r.label,title:r.title,description:r.description,
   goals:JSON.parse(r.goals),intended_users:JSON.parse(r.users),steps:JSON.parse(r.steps),criteria:JSON.parse(r.criteria),cautions:JSON.parse(r.cautions)};
  const parentExists={sql:'EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL)',vals:[c.owner,KIND.skill,r.parentId]};
  return{method,guards:[parentExists,recordVersionGuard(c.owner,KIND.skillVersion,r.id,r.version)]};
 });
}

function compatible(g:any){return !!g&&g.permissions?.network===false&&Array.isArray(g.permissions?.tools)&&g.permissions.tools.every((tool:string)=>['form','artifact_check'].includes(tool))&&!(g.teaching?.independent_steps??[]).length&&!(g.materials??[]).length;}
async function sharedMethod(c:Ctx,id:string){
 const gr=await grantForRecipient(c,id);if(!gr||grantStatus(gr.rec.data,at(c))!=='active'||!gr.rec.data.allowedActions.includes('start')||!gr.rec.data.allowedActions.includes('open'))return null;
 const v=await grantedVersion<any>(c,gr),parsed=guidanceSchema.safeParse(v?.data.guidance),g=parsed.success?parsed.data:null;if(!v||!g||v.data.state!=='published'||v.parentId!==gr.rec.data.skillId||v.data.skillId!==gr.rec.data.skillId||!compatible(g))return null;
 const method:Method={kind:'shared',id:gr.rec.id,revision:v.data.version+':'+v.data.contentHash,versionLabel:v.data.version,title:g.title,description:g.description,goals:g.goals??[],intended_users:g.intended_users??[],steps:g.steps.map((s:any)=>s.instruction),criteria:(g.rubric??[]).map((r:any)=>r.criterion),cautions:g.out_of_scope??[],author:gr.rec.data.authorName,preparation:g.prerequisites,inputs:g.input_schema.required.map(name=>g.input_schema.properties[name]?.description??name)};
 // This projection contains no lesson examples, grading keys, source materials or additional tool rights.
 return{method,guards:[recordVersionGuard(gr.owner,KIND.grant,gr.rec.id,gr.rec.version),recordVersionGuard(gr.owner,KIND.skillVersion,v.id,v.version),{sql:'EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL)',vals:[gr.owner,KIND.skill,v.parentId]}]};
}
async function resolve(c:Ctx,ref:TaskMethodRef){
 if(ref.kind==='shared'){const found=await sharedMethod(c,ref.id);return found?.method.revision===ref.revision?found:null;}
 if(ref.kind==='owned'){
  const found=(await ownMethodPage(c,ref.id))[0];
  return found?.method.revision===ref.revision?found:null;
 }
 const lang=ref.revision.split(':')[1];
 if(lang!=='zh'&&lang!=='en'&&lang!=='ja')return null;
 const source=guideMethods(lang).find(m=>m.id===ref.id);
 if(!source)return null;
 const method=guideSource(source,lang);
 return method.revision===ref.revision?{method,guards:[] as Guards}:null;
}

export async function taskMethodSnapshot(c:Ctx,pin?:TaskMethodGrant){
 const found=pin?await resolve(c,pin):null;
 const grant=found?pin:undefined;
 const method=found?.method;
 const selected=pin?{kind:pin.kind,id:pin.id,revision:pin.revision,versionLabel:method?.versionLabel??'',title:method?.title??'',available:!!method}:null;
 return {grant,selected,method,guards:found?.guards??[]};
}

/** Rank only already-permitted method metadata; this never writes a task, grants access or calls a model. */
async function candidateOptions(c:Ctx,goals:string[],query=''){
 const lang=contentLanguage(c.lang);
 const sources=guideMethods(lang).map(m=>guideSource(m,lang));
 if(!c.demo){let after='';for(;;){const grants=(await c.db.prepare("SELECT id FROM u_records WHERE kind=? AND json_extract(data,'$.recipient')=? AND owner<>? AND deleted_at IS NULL AND id>? ORDER BY id LIMIT 200").bind(KIND.grant,c.account,c.owner,after).all<{id:string}>()).results;for(const grant of grants){const shared=await sharedMethod(c,grant.id);if(shared)sources.push(shared.method);}if(grants.length<200)break;after=grants.at(-1)!.id;}}
 let cursor='';
 for(;;){
  const page=await ownMethodPage(c,undefined,cursor);
  sources.push(...page.map(item=>item.method));
  if(page.length<pageSize)break;
  cursor=page[page.length-1].method.id;
 }
 // The user can write the task in a different language from the interface. Score published
 // translations of the same fixed guide; keep the selectable version in the interface language.
 const translations=new Map<string,Method[]>();
 for(const {id} of CONTENT_LANGS){
  if(id===lang)continue;
  for(const m of guideMethods(id))translations.set(m.id,[...(translations.get(m.id)??[]),guideSource(m,id)]);
 }
 const candidates=sources.flatMap(m=>{
  const descriptions=m.kind==='guide'?[m,...(translations.get(m.id)??[])]:[m];
  const searchScore=query?Math.max(...descriptions.map(source=>relevance(query,source).score)):0;
  const exactSearch=query&&descriptions.some(source=>[source.title,source.description,...source.goals,...source.intended_users].some(value=>value.toLocaleLowerCase().includes(query.toLocaleLowerCase())));
  if(query&&!exactSearch&&searchScore<0.5)return[];
  const matches=descriptions.flatMap(source=>goals.map(goal=>relevance(goal,source)));
  const best=matches.sort((a,b)=>b.score-a.score)[0],matched=!!best&&best.score>=0.12;
  const reason=matched?best.text:'';
  return[{kind:m.kind,id:m.id,revision:m.revision,versionLabel:m.versionLabel,title:m.title,description:m.description,
   matched,reason,score:query?searchScore:best?.score??0}];
 });
 candidates.sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title));
 return candidates.map(({score,...option})=>option);
}

async function options(c:Ctx,thread:string){
 const {row,context}=await currentTask(c,thread);
 // Match the user's opening and latest requests, plus task goals explicitly shared with the assistant.
 const questions=await c.db.prepare(`WITH turns AS (
   SELECT created_at,id,json_extract(data,'$.question') question FROM u_records
   WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL
  ) SELECT question FROM (SELECT question FROM turns ORDER BY created_at,id LIMIT 1)
   UNION ALL SELECT question FROM (SELECT question FROM turns ORDER BY created_at DESC,id DESC LIMIT 1)`)
  .bind(c.owner,KIND.workspaceMessage,thread).all<{question:string}>();
 const goals=[...new Set([...questions.results.map(t=>t.question),...(context.allowAI?[context.goal,context.title]:[])].filter(Boolean))];
 return{version:row.version,selected:(await taskMethodSnapshot(c,context.taskMethod)).selected,options:await candidateOptions(c,goals)};
}

async function update(c:Ctx,thread:string,body:unknown,op:Plan['op']){
 const req=parse(mutation,body),{row,context}=await currentTask(c,thread);
 if(req.version!==row.version)uFail('VERSION_CONFLICT','事项已更新，请刷新后再选择方法。');
 const next={...context},guards:Guards=[];
 if(req.action==='select'){
  if(context.taskMethod?.kind===req.method.kind&&context.taskMethod.id===req.method.id&&context.taskMethod.revision===req.method.revision)uFail('VERSION_CONFLICT','此版本已用于当前任务。');
  guards.push(...await taskIdleGuards(c,thread));
  const found=await resolve(c,req.method);
  if(!found)uFail('VALIDATION_FAILED','这个方法版本当前不可用于此任务。');
  guards.push(...found.guards);
  next.taskMethod={...req.method,grantId:uid()};
 }else{
  if(!context.taskMethod)uFail('VERSION_CONFLICT','当前任务没有已采用的方法。');
  delete next.taskMethod;
 }
 const answer={version:row.version+1};
 const result=await commit(c,{op,guards,change:[{rec:row,data:next}],audit:[{action:'workspace.method_'+req.action,kind:KIND.workspaceContext,id:thread,meta:{methodId:next.taskMethod?.id??context.taskMethod?.id}}]},()=>answer);
 return result.replayed?result.response:answer;
}

async function preview(c:Ctx,thread:string,ref:TaskMethodRef){
 await currentTask(c,thread);
 return methodPreview(c,ref);
}

async function methodPreview(c:Ctx,ref:TaskMethodRef){
 const found=await resolve(c,ref);
 if(!found)uFail('NOT_FOUND','这个方法版本当前不可用于此任务。');
 return{method:found.method};
}

addRoutes([
 // Draft lookup stores no draft. POST keeps the goal out of URL logs and performs no mutations.
 {method:'POST',path:'/workspace/start/methods',handler:async(c,r)=>{const p=parse(z.object({text:z.string().trim().max(4000),query:z.string().trim().max(160).optional()}).strict(),r.body);return{options:await candidateOptions(c,p.text?[p.text]:[],p.query)};}},
 {method:'POST',path:'/workspace/start/methods/preview',handler:(c,r)=>methodPreview(c,parse(z.object({method:taskMethodRef}).strict(),r.body).method)},
 {method:'GET',path:'/workspace/conversations/:thread/methods/:kind/:id',handler:(c,r)=>preview(c,r.params.thread,parse(taskMethodRef,{kind:r.params.kind,id:r.params.id,revision:r.query.get('revision')}))},
 {method:'GET',path:'/workspace/conversations/:thread/methods',handler:(c,r)=>options(c,r.params.thread)},
 {method:'POST',path:'/workspace/conversations/:thread/methods',idempotency:'required',handler:(c,r)=>update(c,r.params.thread,r.body,r.op!)},
]);
