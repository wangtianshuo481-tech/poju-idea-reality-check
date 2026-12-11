// 分身指导 server (product B, 2026-11-11). Routes under /api/coachings. One object per guidance, kind 'coaching'.
//   create (goal and/or materials; optionally led by one of the owner's selves)
//   → plan (AI: honest starting point, steps with criteria/example/3 hints/branches, a new task and a later check)
//   → hint (recorded, no AI; a full demonstration is always available) → attempts (AI grades each criterion with a cited
//   basis; the submission is kept even if grading fails) → transfer (new task, no hints) → retention (only when due).
// A guidance can also start from a published 教学制作台 version; it stays on that version.
import {z} from 'zod';
import {C,begin,save,aiStep,meta,ownerKey,load,all,read,writeBase,S,fail,now,uuid,resolveSource,generation,replay,aiText,aiClip,aiSize} from './product-kit';
import {object} from './store';
import {
 coachingSchema,showHint,cleanResults,verdictOf,recordStepAttempt,canAttempt,summary,normalizeSteps,normalizeCheck,allStepsPassed,CoachRuleError,progressOf,
 type Coaching,type HintLevel,
} from '../coach-types';
import {methodVersionSchema,type MethodVersion} from '../teach-types';
import {sourceInputSchema,snapshotSource,activeRun} from '../product-types';

const KIND='coaching',KEY='coaching',LABEL='次指导';
const valid=(d:Coaching)=>coachingSchema.safeParse(d).success;
function rule<T>(f:()=>T):T{try{return f();}catch(e){if(e instanceof CoachRuleError)fail(409,e.code,e.message);throw e;}}
const idSchema=z.string().regex(/^[\w-]{1,100}$/);
const base=z.object(writeBase);
const versioned=base.extend({baseVersion:z.number().int().positive()});
export const coachSummary=(d:Coaching)=>({id:d.id,goal:d.goal,mode:d.mode,level:d.level,selfName:d.selfName,origin:d.origin,updatedAt:d.updatedAt,createdAt:d.createdAt,archived:d.archived,
 planned:d.steps.length>0,summary:summary(d),retentionDue:d.retention?.dueAt??null,running:!!activeRun(d.runs)});

const PLAN_SYSTEM='任务：设计一次一对一的分身指导。mode=do 表示用户要做成一件具体的事（最后交出成果）；mode=learn 表示用户想学会这项本事（以后能自己再做）。level 是用户自己说的基础。先判断起点：start.summary 写用户现在大概在哪里、最缺什么；start.basis 只能逐字摘录资料原文（sourceId 用资料 id，摘录不超过80字），摘不出就给空数组；start.assumptions 写你做的假设（最多3条）。如果没写目标，从资料推断一个最可能的目标写进 goal，否则 goal 原样返回。再设计3到6步 steps，一次只让用户亲手做一件事：title；task（要用户做的具体事）；product（这一步交出什么）；criteria（2到4条能逐条判断的通过标准）；example（一个完整示范，最好用相近但不同的例子，不要直接替用户把这一步做完）；hints（正好三级：第一级只给方向，第二级带着走一半，第三级给出完整示范步骤）；branches（这一步常见的错误：when=学员出现什么情况，say=该怎么回应）；sourceRefs（这一步依据的资料原文，逐字摘录，可以为空）。transfer：一道相似但不同的新任务，用来检验能不能不看提示独立完成，附2到3条标准。retention：再出一道不同的题，用于隔几天后再测，附标准。按 level 调整难度。不要编造用户的经历或资料里没有的事实。';
const stepJson=S.obj({title:S.str,task:S.str,product:S.str,criteria:S.arr(S.obj({text:S.str})),example:S.str,hints:S.arr(S.str),branches:S.arr(S.obj({when:S.str,say:S.str})),sourceRefs:S.arr(S.obj({sourceId:S.str,quote:S.str}))});
const checkJson=S.obj({task:S.str,criteria:S.arr(S.obj({text:S.str}))});
const planSchema=S.obj({goal:S.str,start:S.obj({summary:S.str,basis:S.arr(S.obj({sourceId:S.str,quote:S.str})),assumptions:S.arr(S.str)}),steps:S.arr(stepJson),transfer:checkJson,retention:checkJson});
const GRADE_SYSTEM='任务：按通过标准逐条判断学员交上来的内容。results：每条标准一项（criterionId 用给出的 id，不能漏），met=是否达到，note 具体指出哪里达到或差在哪里（可以引用学员原话），cite 逐字引用这条标准或示范里的一句话作为判断依据。feedback：先说做对了什么，再指出最需要改的一处和怎么改；不要替学员重写整份答案。hintLevel 为0（独立作答）或任务是 transfer、retention 时，不给出答案本身。branchId：学员的情况符合作者列出的某个常见错误时填它的 id，并按它 say 的意思回应；否则填 null。';
const gradeSchema=S.obj({results:S.arr(S.obj({criterionId:S.str,met:S.bool,note:S.str,cite:S.str})),feedback:S.str,branchId:S.nstr});

export async function coachingDispatch(c:C,method:string,path:string,body:unknown,url:URL):Promise<{handled:boolean;result?:unknown}>{
 if(!path.startsWith('/coachings'))return{handled:false};
 const r=(x:unknown)=>({handled:true,result:x});
 if(method==='GET'&&path==='/coachings'){const m=await meta(c);const list=(await all<Coaching>(c,m,KIND)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));return r({ownerKey:await ownerKey(c),generation:m.generation,coachings:list.filter(x=>x.origin.kind!=='preview').map(coachSummary)});}
 if(method==='POST'&&path==='/coachings')return r(await create(c,body));
 if(method==='POST'&&path==='/coachings/from-method')return r(await fromMethod(c,body));
 const one=path.match(/^\/coachings\/([\w-]{1,100})$/);
 if(method==='GET'&&one){const m=await meta(c);const d=await load<Coaching>(c,m,KIND,one[1],LABEL);
  let newer:{number:number;versionId:string}|null=null;
  if(d.origin.kind==='method'){const meth=await object<any>(c.db,m,'teach_method',d.origin.methodId);const last=meth?.versions?.at(-1);if(last&&last.number>d.origin.number)newer={number:last.number,versionId:last.id};}
  return r({ownerKey:await ownerKey(c),generation:m.generation,coaching:d,newerVersion:newer});}
 const sub=path.match(/^\/coachings\/([\w-]{1,100})\/(plan|hint|attempts|retention|share|archive)$/);
 if(method!=='POST'||!sub)return{handled:false};
 const id=sub[1];
 switch(sub[2]){
  case 'plan':return r(await plan(c,id,body));
  case 'hint':return r(await hint(c,id,body));
  case 'attempts':return r(await attempt(c,id,body));
  case 'retention':return r(await retention(c,id,body));
  case 'share':return r(await share(c,id,body));
  case 'archive':return r(await archive(c,id,body));
 }
 return{handled:false};
}

async function selfInfo(c:C,m:any,selfId:string|null){
 if(!selfId)return{selfId:null,selfName:null};
 const s=await object<any>(c.db,m,'self',selfId);if(!s||s.trashedAt)fail(404,'self_missing','这个分身已经不在了，请重新选择。');
 return{selfId,selfName:String(s.name??'分身').slice(0,60)};
}
async function create(c:C,body:unknown){
 const p=read(base.extend({goal:z.string().trim().max(600).default(''),mode:z.enum(['do','learn']),level:z.enum(['new','some','good']),selfId:idSchema.nullable().default(null),sources:z.array(sourceInputSchema).max(6).default([])}).strict(),body,'请写下目标或添加资料；资料最多6份。');
 if(!p.goal&&!p.sources.length)fail(400,'goal_or_material','写下想做成或想学会的事，或者至少添加一份资料。');
 const m=await meta(c);generation(m,p.generation);const binding={route:'create-coaching',...p};
 const old=await replay<any>(c.db,m,p.operationId,binding);if(old)return old;
 const existing=await all<Coaching>(c,m,KIND,200);if(existing.filter(x=>!x.archived).length>=120)fail(409,'too_many','进行中的指导已经很多了；先归档一些再新建。');
 const at=now(),who=await selfInfo(c,m,p.selfId);const sources=[];for(const s of p.sources)sources.push(snapshotSource(await resolveSource(c,m,s),uuid(),at));
 const d:Coaching={id:uuid(),version:1,createdAt:at,updatedAt:at,goal:p.goal,mode:p.mode,level:p.level,...who,origin:{kind:'own'},sources,start:null,steps:[],transfer:null,retentionTask:null,progress:{},attempts:[],retention:null,archived:false,runs:[]};
 if(!valid(d))fail(400,'product_input','内容超出范围，没有保存。');
 return save(c,m,p.operationId,binding,KIND,KEY,d);
}
/** Start learning a published teaching version. The steps are the author's, as published; nothing is regenerated. */
async function fromMethod(c:C,body:unknown){
 const p=read(base.extend({versionId:idSchema,selfId:idSchema.nullable().default(null),goal:z.string().trim().max(600).default('')}).strict(),body);
 const m=await meta(c);generation(m,p.generation);const binding={route:'coaching-from-method',...p};
 const old=await replay<any>(c.db,m,p.operationId,binding);if(old)return old;
 const v=await object<MethodVersion>(c.db,m,'teach_version',p.versionId);if(!v||!methodVersionSchema.safeParse(v).success)fail(404,'version_missing','这个发布版本不存在。');
 if(v.audience!=='owner')fail(403,'audience','这个版本没有对你开放。');
 const at=now(),who=await selfInfo(c,m,p.selfId);
 const d:Coaching={id:uuid(),version:1,createdAt:at,updatedAt:at,goal:p.goal||v.content.outcome||v.content.title,mode:'learn',level:'some',...who,
  origin:{kind:'method',methodId:v.methodId,versionId:v.id,number:v.number,hash:v.hash,title:v.content.title.slice(0,80)},sources:[],start:null,
  steps:v.content.steps,transfer:v.content.transfer,retentionTask:null,progress:{},attempts:[],retention:null,archived:false,runs:[]};
 if(!valid(d))fail(400,'product_input','这个版本的内容无法开始，没有保存。');
 return save(c,m,p.operationId,binding,KIND,KEY,d);
}
async function plan(c:C,id:string,body:unknown){
 return aiStep<Coaching,typeof versioned>(c,{kind:KIND,key:KEY,label:LABEL,id,body,schema:versioned,route:'coaching-plan',runKind:'plan',validate:valid,
  prepare:d=>{if(d.origin.kind!=='own')fail(409,'method_steps','这次指导用的是作者发布的方法，步骤不由 AI 重写。');
   if(d.attempts.length)fail(409,'already_started','已经开始练习了；要换一套步骤，请新建一次指导，原来的记录保留。');
   return {call:{system:PLAN_SYSTEM,name:'coach_plan_v1',schema:planSchema,maxTokens:9000,input:{goal:d.goal,mode:d.mode,level:d.level,coach:d.selfName,sources:d.sources.map(s=>({id:s.id,title:s.title,text:s.text.slice(0,s.readChars)}))}}};},
  apply:(d,json)=>{
   const steps=normalizeSteps(json.steps??[],uuid,d.sources,aiClip(c));if(steps.length<2)throw new CoachRuleError('plan_too_short','AI 没有给出至少两步可用的步骤，没有保存；可以补充目标或资料后重试。');
   const basis=(json.start?.basis??[]).filter((b:any)=>{const s=d.sources.find(x=>x.id===b.sourceId);return s&&String(b.quote??'').trim().length>=4&&s.text.replace(/\s+/g,'').includes(String(b.quote).replace(/\s+/g,''));}).slice(0,4).map((b:any)=>({sourceId:String(b.sourceId),quote:String(b.quote).trim().slice(0,300)}));
   return {...d,goal:d.goal||aiText(c,json.goal,600,false),start:{summary:aiText(c,json.start?.summary,800),basis,assumptions:(json.start?.assumptions??[]).map((x:any)=>aiText(c,x,200)).filter(Boolean).slice(0,4)},
    steps,transfer:normalizeCheck(json.transfer,uuid,aiClip(c)),retentionTask:normalizeCheck(json.retention,uuid,aiClip(c)),progress:{}};
  }});
}
async function hint(c:C,id:string,body:unknown){
 const schema=versioned.extend({stepId:idSchema,level:z.number().int().min(1).max(3)}).strict();
 const b=await begin<Coaching,typeof schema>(c,KIND,id,LABEL,body,schema,'coaching-hint');if(b.old)return b.old;
 const progress=rule(()=>showHint(b.doc,b.p.stepId,b.p.level as HintLevel));
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,{...b.doc,progress,version:b.doc.version+1,updatedAt:now()});
}
async function attempt(c:C,id:string,body:unknown){
 const schema=versioned.extend({target:z.enum(['step','transfer','retention']),stepId:idSchema.nullable(),text:z.string().trim().min(1).max(8000)}).strict();
 let attemptId='';
 return aiStep<Coaching,typeof schema>(c,{kind:KIND,key:KEY,label:LABEL,id,body,schema,route:'coaching-attempt',runKind:'grade',validate:valid,
  prepare:(d,p)=>{
   rule(()=>canAttempt(d,p.target,p.stepId));
   if(d.attempts.length>=240)fail(409,'too_many','这次指导的练习记录已经满了；可以新建一次继续。');
   const step=p.target==='step'?d.steps.find(s=>s.id===p.stepId)!:null;
   const check=p.target==='transfer'?d.transfer!:p.target==='retention'?d.retentionTask!:null;
   // transfer and retention are done without any hint, whatever was seen before
   const hintLevel=step?progressOf(d,step.id).maxHint:0;
   attemptId=uuid();
   const reserved:Coaching={...d,attempts:[...d.attempts,{id:attemptId,target:p.target,stepId:step?.id??null,text:p.text,hintLevel,verdict:'pending',results:[],feedback:'',branchId:null,shared:null,at:now()}]};
   const criteria=(step?.criteria??check!.criteria).map(x=>({id:x.id,text:x.text}));
   return {reserved,call:{system:GRADE_SYSTEM,name:'coach_grade_v1',schema:gradeSchema,maxTokens:3500,input:{goal:d.goal,mode:d.mode,level:d.level,target:p.target,hintLevel,
    task:step?{title:step.title,task:step.task,product:step.product,example:step.example,branches:step.branches.map(x=>({id:x.id,when:x.when,say:x.say}))}:{task:check!.task},criteria,submission:p.text}}};
  },
  apply:(d,json,p)=>{
   const a=d.attempts.find(x=>x.id===attemptId);if(!a)throw new CoachRuleError('attempt_missing','这次提交的记录不在了。');
   const step=a.target==='step'?d.steps.find(s=>s.id===a.stepId):null;const check=a.target==='transfer'?d.transfer:a.target==='retention'?d.retentionTask:null;
   const criteria=step?.criteria??check?.criteria??[];
   const results=cleanResults(criteria,step?.example??'',(json.results??[]).map((x:any)=>({criterionId:String(x.criterionId??''),met:!!x.met,note:String(x.note??''),cite:String(x.cite??'')})),aiClip(c),aiSize(c,300));
   const verdict=verdictOf(criteria,results);const branchId=step&&json.branchId&&step.branches.some(b=>b.id===json.branchId)?String(json.branchId):null;
   const feedback=verdict==='unscored'?'这次评估没有逐条对上每一条标准，不计入通过与否；可以再提交一次。':aiText(c,json.feedback,2000);
   const attempts=d.attempts.map(x=>x.id===attemptId?{...x,verdict,results,feedback,branchId}:x);
   const progress=step?recordStepAttempt(d,step.id,verdict,now()):d.progress;
   void p;return {...d,attempts,progress};
  },
  onFail:(d,_p,e)=>({...d,attempts:d.attempts.map(x=>x.id===attemptId&&x.verdict==='pending'?{...x,verdict:'unscored' as const,feedback:'这次没有评上：'+e.message.slice(0,200)+' 你写的内容已经保存。'}:x)})});
}
async function retention(c:C,id:string,body:unknown){
 const schema=versioned.extend({days:z.number().int().min(1).max(60)}).strict();
 const b=await begin<Coaching,typeof schema>(c,KIND,id,LABEL,body,schema,'coaching-retention');if(b.old)return b.old;
 if(!b.doc.retentionTask)fail(409,'no_retention','这次指导没有隔段时间再测的题。');
 if(!allStepsPassed(b.doc))fail(409,'steps_not_done','先把每一步都通过，再约再测。');
 const dueAt=new Date(Date.now()+b.p.days*86400000).toISOString();
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,{...b.doc,retention:{days:b.p.days,dueAt},version:b.doc.version+1,updatedAt:now()});
}
async function share(c:C,id:string,body:unknown){
 const schema=versioned.extend({attemptId:idSchema,note:z.string().trim().min(1).max(500).nullable()}).strict();
 const b=await begin<Coaching,typeof schema>(c,KIND,id,LABEL,body,schema,'coaching-share');if(b.old)return b.old;
 if(b.doc.origin.kind!=='method')fail(409,'no_author','这次指导不是来自作者的方法，没有作者可以告诉。');
 if(!b.doc.attempts.some(a=>a.id===b.p.attemptId))fail(404,'attempt_missing','这次练习记录不在了。');
 const attempts=b.doc.attempts.map(a=>a.id===b.p.attemptId?{...a,shared:b.p.note===null?null:{note:b.p.note,at:now()}}:a);
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,{...b.doc,attempts,version:b.doc.version+1,updatedAt:now()});
}
async function archive(c:C,id:string,body:unknown){
 const schema=versioned.extend({archived:z.boolean()}).strict();
 const b=await begin<Coaching,typeof schema>(c,KIND,id,LABEL,body,schema,'coaching-archive');if(b.old)return b.old;
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,{...b.doc,archived:b.p.archived,version:b.doc.version+1,updatedAt:now()});
}
void read;
