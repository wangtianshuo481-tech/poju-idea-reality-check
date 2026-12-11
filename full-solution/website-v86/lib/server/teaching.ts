// 教学制作台 server (product C, 2026-11-11). Routes under /api/teach. Kinds: 'teach_method' (the author's draft, with
// the author's raw materials) and 'teach_version' (an immutable published snapshot without the raw materials).
//   create (or import a SKILL.md as an isolated draft) → draft (AI from the author's materials) → edit (author, no AI)
//   → simulate (AI plays a learner; labelled as simulation) / preview (the author walks it as a learner; not counted)
//   → publish (frozen version, explicit audience) → learners start a version in 分身指导 and stay on it
//   → stats (counts per step, branches hit, unmet criteria, notes learners chose to send; never raw submissions).
import {z} from 'zod';
import {C,begin,save,aiStep,meta,ownerKey,load,all,read,writeBase,S,fail,now,uuid,sha,resolveSource,generation,replay,mutate,put,aiText,aiClip} from './product-kit';
import {object} from './store';
import {methodSchema,methodContentSchema,methodVersionSchema,publishProblems,withIds,learnerStats,skillMarkdown,parseSkill,TeachRuleError,ISSUE_KINDS,
 type TeachMethod,type MethodVersion,type MethodContent,type Simulation} from '../teach-types';
import {coachingSchema,normalizeSteps,normalizeCheck,type Coaching} from '../coach-types';
import {sourceInputSchema,snapshotSource,activeRun} from '../product-types';

const KIND='teach_method',VKIND='teach_version',KEY='method',LABEL='套方法';
const valid=(d:TeachMethod)=>methodSchema.safeParse(d).success;
const idSchema=z.string().regex(/^[\w-]{1,100}$/);
const base=z.object(writeBase);
const versioned=base.extend({baseVersion:z.number().int().positive()});
const emptyContent=(title:string,learners='',outcome=''):MethodContent=>({title:title.slice(0,80)||'未命名方法',learners:learners.slice(0,300),outcome:outcome.slice(0,300),prerequisites:[],steps:[],transfer:null,limits:[]});
const methodSummary=(d:TeachMethod)=>({id:d.id,title:d.content.title,learners:d.content.learners,updatedAt:d.updatedAt,createdAt:d.createdAt,archived:d.archived,steps:d.content.steps.length,
 versions:d.versions.length,lastVersion:d.versions.at(-1)??null,drafted:d.drafted,changedSincePublish:d.versions.length>0&&!!d.editedAt&&d.editedAt>d.versions.at(-1)!.publishedAt,running:!!activeRun(d.runs)});

const DRAFT_SYSTEM='任务：把作者自己的资料整理成一套可以一对一带学员的教学方法草稿，供作者逐条修改。重点保留作者的判断：适用条件、怎样判断对错、常见错误和怎样纠正、什么才算通过。title（不超过20字）；learners（给谁用）；outcome（学完能做成什么）；prerequisites（开始前需要具备什么）；steps 3到7步，每步：title、task（要学员亲手做的事）、product（这一步交出什么）、criteria（2到4条能逐条判断的通过标准）、example（示范，尽量取自作者资料）、hints（正好三级：第一级只给方向，第二级带着走一半，第三级给出完整示范）、branches（学员常见错误 when → 作者会怎么说 say，尽量取自资料）、sourceRefs（逐字摘录作者资料原文，摘录不超过80字，可以为空）。transfer：一道检验学员能否不看提示独立完成的新任务，附标准。limits：这套方法不适用的情况。资料里没有的内容宁可少写，不要冒充作者的经验；需要补充的地方在 task 或 example 里写明“作者请补充”。';
const stepJson=S.obj({title:S.str,task:S.str,product:S.str,criteria:S.arr(S.obj({text:S.str})),example:S.str,hints:S.arr(S.str),branches:S.arr(S.obj({when:S.str,say:S.str})),sourceRefs:S.arr(S.obj({sourceId:S.str,quote:S.str}))});
const draftSchema=S.obj({title:S.str,learners:S.str,outcome:S.str,prerequisites:S.arr(S.str),steps:S.arr(stepJson),transfer:S.obj({task:S.str,criteria:S.arr(S.obj({text:S.str}))}),limits:S.arr(S.str)});
const SIM_SYSTEM='任务：做一次模拟试教，帮助作者发现这套方法本身的问题。你同时扮演学员和这套方法的执行者。persona 是学员类型。按步骤依次进行，每步最多两轮：learner 写学员的尝试（像这类学员那样可能出错）；response 写这套方法会怎样回应——只能使用方法里已经写了的提示、示范和常见错误说法，方法里没有对应说法时就如实写“方法里没有应对这种情况的说法”；hintLevel 是这一轮用到的提示级别（0到3）；branchId 是命中的常见错误 id，没有就填 null；passed 是按这一步的通过标准是否通过。最后列 issues：方法本身的问题（stepId 或 null，kind，text 写清问题和修改建议）。这是模拟，不代表真实学员的表现。';
const simSchema=S.obj({turns:S.arr(S.obj({stepId:S.str,learner:S.str,response:S.str,hintLevel:S.int,branchId:S.nstr,passed:S.bool})),issues:S.arr(S.obj({stepId:S.nstr,kind:S.enum(Object.keys(ISSUE_KINDS)),text:S.str}))});

export async function teachingDispatch(c:C,method:string,path:string,body:unknown,url:URL):Promise<{handled:boolean;result?:unknown}>{
 if(!path.startsWith('/teach/'))return{handled:false};
 const r=(x:unknown)=>({handled:true,result:x});
 if(method==='GET'&&path==='/teach/methods'){const m=await meta(c);const list=(await all<TeachMethod>(c,m,KIND)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));return r({ownerKey:await ownerKey(c),generation:m.generation,methods:list.map(methodSummary)});}
 if(method==='GET'&&path==='/teach/library'){const m=await meta(c);const ms=(await all<TeachMethod>(c,m,KIND)).filter(x=>!x.archived&&x.versions.length);
  return r({ownerKey:await ownerKey(c),generation:m.generation,versions:ms.map(x=>({methodId:x.id,title:x.content.title,learners:x.content.learners,outcome:x.content.outcome,steps:x.content.steps.length,latest:x.versions.at(-1)}))});}
 if(method==='POST'&&path==='/teach/methods')return r(await create(c,body));
 const one=path.match(/^\/teach\/methods\/([\w-]{1,100})$/);
 if(method==='GET'&&one){const m=await meta(c);const d=await load<TeachMethod>(c,m,KIND,one[1],LABEL);return r({ownerKey:await ownerKey(c),generation:m.generation,method:d,problems:publishProblems(d.content)});}
 const statsRoute=path.match(/^\/teach\/methods\/([\w-]{1,100})\/stats$/);
 if(method==='GET'&&statsRoute)return r(await stats(c,statsRoute[1]));
 const ver=path.match(/^\/teach\/versions\/([\w-]{1,100})(\/skill)?$/);
 if(method==='GET'&&ver){const m=await meta(c);const v=await object<MethodVersion>(c.db,m,VKIND,ver[1]);if(!v)fail(404,'version_missing','这个发布版本不存在。');
  return r(ver[2]?{ownerKey:await ownerKey(c),fileName:'SKILL.md',folder:(v.content.title.replace(/[\\/:*?"<>|\s]+/g,'-').slice(0,40)||'method')+'-v'+v.number,markdown:skillMarkdown(v,c.env._lang)}:{ownerKey:await ownerKey(c),version:v});}
 const sub=path.match(/^\/teach\/methods\/([\w-]{1,100})\/(draft|edit|sources|simulate|preview|publish|archive)$/);
 if(method!=='POST'||!sub)return{handled:false};
 const id=sub[1];
 switch(sub[2]){
  case 'draft':return r(await draft(c,id,body));
  case 'edit':return r(await edit(c,id,body));
  case 'sources':return r(await sources(c,id,body));
  case 'simulate':return r(await simulate(c,id,body));
  case 'preview':return r(await preview(c,id,body));
  case 'publish':return r(await publish(c,id,body));
  case 'archive':return r(await archive(c,id,body));
 }
 return{handled:false};
}

async function create(c:C,body:unknown){
 const p=read(base.extend({title:z.string().trim().max(80).default(''),learners:z.string().trim().max(300).default(''),outcome:z.string().trim().max(300).default(''),sources:z.array(sourceInputSchema).max(6).default([]),skill:z.string().max(200000).nullable().default(null)}).strict(),body,'请写下方法名称或导入一个 SKILL.md；资料最多6份。');
 const m=await meta(c);generation(m,p.generation);const binding={route:'create-teach-method',...p};
 const old=await replay<any>(c.db,m,p.operationId,binding);if(old)return old;
 const existing=await all<TeachMethod>(c,m,KIND,80);if(existing.filter(x=>!x.archived).length>=32)fail(409,'too_many','进行中的方法已经有32套；先归档一些再新建。');
 const at=now();const sources=[];for(const s of p.sources)sources.push(snapshotSource(await resolveSource(c,m,s),uuid(),at));
 let content=emptyContent(p.title,p.learners,p.outcome),drafted:TeachMethod['drafted']='empty',imported:TeachMethod['imported']=null;
 if(p.skill){
  const parsed=parseSkill(p.skill,uuid);content={...parsed.content,title:p.title||parsed.content.title,learners:p.learners||parsed.content.learners,outcome:p.outcome||parsed.content.outcome};
  // the file itself is kept as a private material of the draft (text only, nothing runs)
  sources.unshift(snapshotSource({title:'导入的 SKILL.md',text:p.skill,kind:'skill'},uuid(),at));
  drafted='import';imported={warnings:parsed.warnings.slice(0,8)};
 }
 if(!p.skill&&!p.title)fail(400,'title_needed','给这套方法起个名字。');
 const d:TeachMethod={id:uuid(),version:1,createdAt:at,updatedAt:at,sources:sources.slice(0,6),content,drafted,editedAt:null,imported,simulations:[],versions:[],archived:false,runs:[]};
 if(!valid(d))fail(400,'product_input','内容超出范围（例如步骤太多或文字太长），没有保存。');
 return save(c,m,p.operationId,binding,KIND,KEY,d);
}
async function draft(c:C,id:string,body:unknown){
 const schema=versioned.extend({replace:z.boolean().default(false)}).strict();
 return aiStep<TeachMethod,typeof schema>(c,{kind:KIND,key:KEY,label:LABEL,id,body,schema,route:'teach-draft',runKind:'draft',validate:valid,
  prepare:(d,p)=>{if(!d.sources.length)fail(409,'material_needed','先添加你自己的资料（讲义、经验笔记、批改记录等），AI 才能按你的方法起草。');
   if(d.content.steps.length&&!p.replace)fail(409,'replace_needed','现在的草稿已经有步骤；确认要用 AI 新稿替换，再点一次。已发布的版本不受影响。');
   return {call:{system:DRAFT_SYSTEM,name:'teach_draft_v1',schema:draftSchema,maxTokens:10000,input:{title:d.content.title,learners:d.content.learners,outcome:d.content.outcome,authorMaterials:d.sources.map(s=>({id:s.id,title:s.title,text:s.text.slice(0,s.readChars)}))}}};},
  apply:(d,json)=>{
   const steps=normalizeSteps(json.steps??[],uuid,d.sources,aiClip(c));if(steps.length<2)throw new TeachRuleError('draft_too_short','AI 没有给出至少两步可用的步骤，没有保存；可以补充资料后重试。');
   const list=(x:unknown,n:number)=>((x as any[])??[]).map(v=>String(v).trim()).filter(Boolean).slice(0,n).map(v=>aiText(c,v,200));
   const content:MethodContent={title:d.content.title&&d.content.title!=='未命名方法'?d.content.title:(aiText(c,json.title,80)||d.content.title),
    learners:d.content.learners||aiText(c,json.learners,300),outcome:d.content.outcome||aiText(c,json.outcome,300),
    prerequisites:list(json.prerequisites,6),steps,transfer:normalizeCheck(json.transfer,uuid,aiClip(c)),limits:list(json.limits,6)};
   return {...d,content,drafted:'ai',editedAt:now()};
  }});
}
async function edit(c:C,id:string,body:unknown){
 // New criteria, branches and steps arrive without ids. They get one derived from the operation and their position,
 // so that repeating the same operation sends exactly the same content.
 const opKey=String((body as any)?.operationId??'').replace(/[^\w-]/g,'').slice(0,12)||'edit';
 const fill=(x:any,where:string)=>x&&typeof x==='object'&&!Array.isArray(x)?{...x,id:typeof x.id==='string'&&/^[\w-]{1,100}$/.test(x.id)?x.id:`${opKey}-${where}`}:x;
 const raw:any=(body as any)?.content;
 const prepared=raw&&typeof raw==='object'?{...(body as any),content:{...raw,
  steps:Array.isArray(raw.steps)?raw.steps.map((st:any,i:number)=>{const s1=fill(st,'s'+i);return s1&&typeof s1==='object'?{...s1,criteria:Array.isArray(s1.criteria)?s1.criteria.map((x:any,j:number)=>fill(x,`s${i}c${j}`)):s1.criteria,branches:Array.isArray(s1.branches)?s1.branches.map((x:any,j:number)=>fill(x,`s${i}b${j}`)):s1.branches}:s1;}):raw.steps,
  transfer:raw.transfer&&Array.isArray(raw.transfer.criteria)?{...raw.transfer,criteria:raw.transfer.criteria.map((x:any,j:number)=>fill(x,'tc'+j))}:raw.transfer}}:body;
 const schema=versioned.extend({content:methodContentSchema}).strict();
 const b=await begin<TeachMethod,typeof schema>(c,KIND,id,LABEL,prepared,schema,'teach-edit');if(b.old)return b.old;
 const content=withIds(b.p.content,uuid);
 // a step's source quotes must still come from the author's materials
 const srcText=(sid:string)=>b.doc.sources.find(s=>s.id===sid)?.text??'';
 const steps=content.steps.map(s=>({...s,sourceRefs:s.sourceRefs.filter(r=>srcText(r.sourceId).replace(/\s+/g,'').includes(r.quote.replace(/\s+/g,'')))}));
 const d:TeachMethod={...b.doc,content:{...content,steps},drafted:b.doc.drafted==='empty'?'author':b.doc.drafted,editedAt:now(),version:b.doc.version+1,updatedAt:now()};
 if(!valid(d))fail(400,'product_input','内容超出范围，没有保存。');
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,d);
}
async function sources(c:C,id:string,body:unknown){
 const schema=versioned.extend({add:z.array(sourceInputSchema).max(6).default([]),remove:z.array(idSchema).max(6).default([])}).strict();
 const b=await begin<TeachMethod,typeof schema>(c,KIND,id,LABEL,body,schema,'teach-sources');if(b.old)return b.old;
 const at=now(),gone=new Set(b.p.remove);const added=[];for(const s of b.p.add)added.push(snapshotSource(await resolveSource(c,b.m,s),uuid(),at));
 const list=[...b.doc.sources.filter(s=>!gone.has(s.id)),...added];if(list.length>6)fail(409,'too_many_sources','一套方法最多6份资料。');
 const content={...b.doc.content,steps:b.doc.content.steps.map(s=>({...s,sourceRefs:s.sourceRefs.filter(r=>!gone.has(r.sourceId))}))};
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,{...b.doc,sources:list,content,version:b.doc.version+1,updatedAt:at});
}
async function simulate(c:C,id:string,body:unknown){
 const schema=versioned.extend({persona:z.enum(['new','misconception','skilled'])}).strict();
 return aiStep<TeachMethod,typeof schema>(c,{kind:KIND,key:KEY,label:LABEL,id,body,schema,route:'teach-simulate',runKind:'simulate',validate:valid,
  prepare:(d,p)=>{if(!d.content.steps.length)fail(409,'no_steps','先有步骤，才能试教。');
   const content={...d.content,steps:d.content.steps.map(s=>({id:s.id,title:s.title,task:s.task,product:s.product,criteria:s.criteria.map(x=>x.text),example:s.example,hints:s.hints,branches:s.branches.map(b=>({id:b.id,when:b.when,say:b.say}))}))};
   return {call:{system:SIM_SYSTEM,name:'teach_simulate_v1',schema:simSchema,maxTokens:8000,input:{persona:p.persona,method:content}}};},
  apply:(d,json,p)=>{
   const stepIds=new Set(d.content.steps.map(s=>s.id));const branchOf=(sid:string,bid:unknown)=>d.content.steps.find(s=>s.id===sid)?.branches.some(b=>b.id===bid)?String(bid):null;
   const turns=(json.turns??[]).filter((t:any)=>stepIds.has(String(t.stepId))).slice(0,24).map((t:any)=>({stepId:String(t.stepId),learner:aiText(c,t.learner,800)||'（空）',response:aiText(c,t.response,800)||'（空）',hintLevel:Math.max(0,Math.min(3,Math.round(Number(t.hintLevel)||0))),branchId:branchOf(String(t.stepId),t.branchId),passed:!!t.passed}));
   if(!turns.length)throw new TeachRuleError('sim_empty','模拟没有走到任何一步，没有保存；可以重试。');
   const issues=(json.issues??[]).slice(0,12).map((x:any)=>({stepId:x.stepId&&stepIds.has(String(x.stepId))?String(x.stepId):null,kind:Object.keys(ISSUE_KINDS).includes(x.kind)?x.kind:'other',text:aiText(c,x.text,300)})).filter((x:any)=>x.text);
   const sim:Simulation={id:uuid(),persona:p.persona,at:now(),draftVersion:d.version,turns,issues};
   return {...d,simulations:[...d.simulations,sim].slice(-10)};
  }});
}
/** The author walks the current draft as a learner. It is a separate guidance marked as preview, never counted. */
async function preview(c:C,id:string,body:unknown){
 const b=await begin<TeachMethod,typeof versioned>(c,KIND,id,LABEL,body,versioned,'teach-preview');if(b.old)return b.old;
 if(!b.doc.content.steps.length)fail(409,'no_steps','先有步骤，才能试走。');
 const at=now();
 const coach:Coaching={id:uuid(),version:1,createdAt:at,updatedAt:at,goal:b.doc.content.outcome||b.doc.content.title,mode:'learn',level:'some',selfId:null,selfName:null,
  origin:{kind:'preview',methodId:b.doc.id,draftVersion:b.doc.version,title:b.doc.content.title.slice(0,80)},sources:[],start:null,steps:b.doc.content.steps,transfer:b.doc.content.transfer,retentionTask:null,progress:{},attempts:[],retention:null,archived:false,runs:[]};
 if(!coachingSchema.safeParse(coach).success)fail(400,'product_input','草稿还不完整，不能试走。');
 return mutate(c.db,b.m,b.p.operationId,b.binding,{coaching:coach},[put('coaching',coach as any,'')]);
}
async function publish(c:C,id:string,body:unknown){
 const schema=versioned.extend({audience:z.literal('owner'),note:z.string().trim().max(300).default('')}).strict();
 const b=await begin<TeachMethod,typeof schema>(c,KIND,id,LABEL,body,schema,'teach-publish');if(b.old)return b.old;
 const d=b.doc;const problems=publishProblems(d.content);if(problems.length)fail(409,'not_ready','还不能发布：'+problems.slice(0,3).join(' '));
 if(activeRun(d.runs))fail(409,'run_active','AI 正在处理这套方法，等它结束再发布。');
 const hash=await sha(d.content);const last=d.versions.at(-1);if(last?.hash===hash)fail(409,'unchanged',`和 v${last.number} 的内容完全一样，没有新版本可发布。`);
 if(d.versions.length>=20)fail(409,'too_many_versions','这套方法已经有20个版本；请新建一套方法继续。');
 const at=now(),number=(last?.number??0)+1;
 const v:MethodVersion={id:uuid(),methodId:d.id,number,hash,audience:'owner',note:b.p.note,publishedAt:at,content:d.content,sourceTitles:d.sources.map(s=>({id:s.id,title:s.title}))};
 if(!methodVersionSchema.safeParse(v).success)fail(400,'product_input','这一版内容无法发布。');
 const next:TeachMethod={...d,versions:[...d.versions,{id:v.id,number,hash,audience:'owner',note:b.p.note,publishedAt:at}],version:d.version+1,updatedAt:at};
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,next,[put(VKIND,v,'')],{method:next,published:v});
}
async function stats(c:C,id:string){
 const m=await meta(c);const d=await load<TeachMethod>(c,m,KIND,id,LABEL);
 const versions:MethodVersion[]=[];for(const ref of d.versions){const v=await object<MethodVersion>(c.db,m,VKIND,ref.id);if(v)versions.push(v);}
 const coachings=(await all<Coaching>(c,m,'coaching',500)).filter(x=>x.origin.kind==='method'&&x.origin.methodId===id);
 return {ownerKey:await ownerKey(c),generation:m.generation,stats:learnerStats(versions,coachings),previews:(await all<Coaching>(c,m,'coaching',500)).filter(x=>x.origin.kind==='preview'&&x.origin.methodId===id).length};
}
async function archive(c:C,id:string,body:unknown){
 const schema=versioned.extend({archived:z.boolean()}).strict();
 const b=await begin<TeachMethod,typeof schema>(c,KIND,id,LABEL,body,schema,'teach-archive');if(b.old)return b.old;
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,{...b.doc,archived:b.p.archived,version:b.doc.version+1,updatedAt:now()});
}
void read;void normalizeCheck;void normalizeSteps;
