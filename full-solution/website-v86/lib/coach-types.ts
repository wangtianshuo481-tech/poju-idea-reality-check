// 分身指导 (product B, 2026-11-11): a goal (and/or materials) → an honest starting point → steps, each with what the learner
// hands in, a pass standard, a worked example and three hints that go from a nudge to a full demonstration → graded
// attempts whose feedback cites the standard → "passed with help" and "passed on my own" kept apart → a new task done
// without any hint → a later check. The same step format is what 教学制作台 (product C) publishes.
// Pure: no I/O.
import {z} from 'zod';
import {productId as id,isoAt as at,productRunSchema,productSourceSchema,quoteIn} from './product-types';

const text=(n:number)=>z.string().trim().max(n);
// Step, check, grading and starting-point text is written by the model (or by an author editing it). It accepts three
// times the Chinese size (2026-11-11): written for an English page the same content takes that many characters. The
// server still cuts a Chinese answer at the original size. Verbatim quotes keep their limit.

export const criterionSchema=z.object({id,text:text(600).min(1)}).strict();
export const branchSchema=z.object({id,when:text(600).min(1),say:text(1800).min(1)}).strict();
export const sourceRefSchema=z.object({sourceId:id,quote:text(300).min(1)}).strict();
/** hints[0] a nudge, hints[1] part of the way, hints[2] a full worked demonstration. */
export const stepSchema=z.object({
 id,title:text(240).min(1),task:text(3600).min(1),product:text(900),criteria:z.array(criterionSchema).min(1).max(5),
 example:text(6000),hints:z.tuple([text(4500),text(4500),text(4500)]),branches:z.array(branchSchema).max(6),sourceRefs:z.array(sourceRefSchema).max(3),
}).strict();
export type CoachStep=z.infer<typeof stepSchema>;
export const checkTaskSchema=z.object({task:text(3600).min(1),criteria:z.array(criterionSchema).min(1).max(5)}).strict();
export type CheckTask=z.infer<typeof checkTaskSchema>;

export const HINT_LABELS=['先不看提示','给我一点方向','带我走一半','直接看示范'] as const;
export type HintLevel=0|1|2|3;
export const MODES={do:'做成一件事',learn:'学会这项本事'} as const;
export const LEVELS={new:'刚开始接触',some:'有一些基础',good:'比较熟练'} as const;

export const progressSchema=z.object({
 maxHint:z.number().int().min(0).max(3),
 status:z.enum(['not_started','trying','passed_with_help','passed_independent']),
 attempts:z.number().int().nonnegative(),passedAt:at.nullable(),
}).strict();
export type StepProgress=z.infer<typeof progressSchema>;
export const STEP_STATUS={not_started:'还没开始',trying:'正在练',passed_with_help:'看了提示后通过',passed_independent:'自己独立通过'} as const;

export const resultSchema=z.object({criterionId:id,met:z.boolean(),note:text(1200),cite:text(900)}).strict();
export const attemptSchema=z.object({
 id,target:z.enum(['step','transfer','retention']),stepId:id.nullable(),text:z.string().max(8000),hintLevel:z.number().int().min(0).max(3),
 verdict:z.enum(['pending','pass','revise','unscored']),results:z.array(resultSchema).max(5),feedback:text(6000),branchId:id.nullable(),
 shared:z.object({note:text(500),at}).strict().nullable(),at,
}).strict();
export type Attempt=z.infer<typeof attemptSchema>;

export const originSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('own')}).strict(),
 z.object({kind:z.literal('method'),methodId:id,versionId:id,number:z.number().int().positive(),hash:z.string().regex(/^[a-f0-9]{64}$/),title:text(80)}).strict(),
 z.object({kind:z.literal('preview'),methodId:id,draftVersion:z.number().int().positive(),title:text(80)}).strict(),
]);
export type CoachOrigin=z.infer<typeof originSchema>;

export const coachingSchema=z.object({
 id,version:z.number().int().positive(),createdAt:at,updatedAt:at,
 goal:text(600),mode:z.enum(['do','learn']),level:z.enum(['new','some','good']),
 selfId:id.nullable(),selfName:text(60).nullable(),origin:originSchema,
 sources:z.array(productSourceSchema).max(6),
 start:z.object({summary:text(2400),basis:z.array(sourceRefSchema).max(4),assumptions:z.array(text(600)).max(4)}).strict().nullable(),
 steps:z.array(stepSchema).max(8),transfer:checkTaskSchema.nullable(),retentionTask:checkTaskSchema.nullable(),
 progress:z.record(id,progressSchema),attempts:z.array(attemptSchema).max(240),
 retention:z.object({days:z.number().int().min(1).max(60),dueAt:at}).strict().nullable(),
 archived:z.boolean(),runs:z.array(productRunSchema).max(60),
}).strict();
export type Coaching=z.infer<typeof coachingSchema>;

export class CoachRuleError extends Error{code:string;constructor(code:string,message:string){super(message);this.code=code;}}
export const emptyProgress=():StepProgress=>({maxHint:0,status:'not_started',attempts:0,passedAt:null});
export const progressOf=(c:Pick<Coaching,'progress'>,stepId:string)=>c.progress[stepId]??emptyProgress();

/** Showing a hint is recorded; it can be raised any time (a demonstration is always available), never lowered. */
export function showHint(c:Pick<Coaching,'steps'|'progress'>,stepId:string,level:HintLevel){
 if(!c.steps.some(s=>s.id===stepId))throw new CoachRuleError('step_missing','这一步已经不在了，请刷新。');
 if(level<1||level>3)throw new CoachRuleError('hint_level','提示只有三级。');
 const p=progressOf(c,stepId);
 return {...c.progress,[stepId]:{...p,maxHint:Math.max(p.maxHint,level),status:p.status==='not_started'?'trying':p.status}};
}
/** The steps before this one are passed (either way). */
export const allStepsPassed=(c:Pick<Coaching,'steps'|'progress'>)=>c.steps.length>0&&c.steps.every(s=>progressOf(c,s.id).status.startsWith('passed'));
/** What a grading may claim: only criteria of this step, cited from the standard or the example; anything else is dropped. */
/** `clip` cuts the model's prose to a Chinese-sized limit (the server passes one scaled for an English or Japanese page);
 *  `citeMax` is the length kept of a verbatim cite (a plain cut, so it stays an exact quote). */
export type Clip=(text:string,n:number)=>string;
const sliceClip:Clip=(t,n)=>t.slice(0,n);
export function cleanResults(criteria:{id:string;text:string}[],example:string,raw:{criterionId:string;met:boolean;note:string;cite:string}[],clip:Clip=sliceClip,citeMax=300){
 const out:Attempt['results']=[];
 for(const c of criteria){const r=raw.find(x=>x.criterionId===c.id);if(!r)continue;
  const cite=quoteIn(c.text,r.cite)||quoteIn(example,r.cite)?String(r.cite).trim().slice(0,citeMax):c.text;
  out.push({criterionId:c.id,met:!!r.met,note:clip(String(r.note??'').trim(),400),cite});}
 return out;
}
/** Pass only when every criterion of the step was judged and met. Missing judgements make the attempt unscored. */
export function verdictOf(criteria:{id:string}[],results:Attempt['results']):Attempt['verdict']{
 if(results.length!==criteria.length)return 'unscored';return results.every(r=>r.met)?'pass':'revise';}
/** Record a graded step attempt: hints seen before passing decide "with help" vs "on my own". Once passed on one's own
 *  it stays so; a later pass after hints never downgrades an earlier independent pass. */
export function recordStepAttempt(c:Pick<Coaching,'progress'>,stepId:string,verdict:Attempt['verdict'],at:string){
 const p=progressOf(c as any,stepId);
 const passed=verdict==='pass';
 let status=p.status;
 if(passed){status=p.status==='passed_independent'?'passed_independent':p.maxHint>0?'passed_with_help':'passed_independent';}
 else if(status==='not_started')status='trying';
 return {...c.progress,[stepId]:{...p,attempts:p.attempts+1,status,passedAt:passed?(p.passedAt??at):p.passedAt}};
}
/** Fading: after a step passed on one's own, suggest starting the next one without hints; after help, one level less. */
export function suggestedHint(c:Pick<Coaching,'steps'|'progress'>,stepId:string):HintLevel{
 const i=c.steps.findIndex(s=>s.id===stepId);if(i<=0)return 0;const prev=progressOf(c,c.steps[i-1].id);
 return (prev.status==='passed_independent'?0:Math.max(0,prev.maxHint-1)) as HintLevel;
}
export function canAttempt(c:Pick<Coaching,'steps'|'progress'|'transfer'|'retentionTask'|'retention'|'attempts'>,target:Attempt['target'],stepId:string|null,at=Date.now()){
 if(target==='step'){if(!stepId||!c.steps.some(s=>s.id===stepId))throw new CoachRuleError('step_missing','这一步已经不在了，请刷新。');return;}
 if(!allStepsPassed(c))throw new CoachRuleError('steps_not_done','先把每一步都通过，再做独立新任务。');
 if(target==='transfer'){if(!c.transfer)throw new CoachRuleError('no_transfer','这次指导没有独立新任务。');return;}
 if(!c.retentionTask)throw new CoachRuleError('no_retention','这次指导没有隔段时间再测的题。');
 if(!c.attempts.some(a=>a.target==='transfer'&&a.verdict!=='pending'))throw new CoachRuleError('transfer_first','先完成一次独立新任务，再约隔段时间再测。');
 if(!c.retention)throw new CoachRuleError('retention_not_set','先约好几天后再测。');
 if(Date.parse(c.retention.dueAt)>at)throw new CoachRuleError('retention_not_due','还没到约好的再测时间；隔开时间才看得出是不是真的记住了。');
}
/** One line per result kind; "with help" and "on my own" are never added together. */
export function summary(c:Pick<Coaching,'steps'|'progress'|'attempts'>){
 const st=c.steps.map(s=>progressOf(c,s.id).status);
 const lastOf=(t:Attempt['target'])=>[...c.attempts].reverse().find(a=>a.target===t&&a.verdict!=='pending'&&a.verdict!=='unscored')??null;
 return {steps:c.steps.length,independent:st.filter(x=>x==='passed_independent').length,withHelp:st.filter(x=>x==='passed_with_help').length,
  open:st.filter(x=>!x.startsWith('passed')).length,transfer:lastOf('transfer')?.verdict??null,retention:lastOf('retention')?.verdict??null,
  demoSteps:c.steps.filter(s=>progressOf(c,s.id).maxHint>=3).length};
}
/** Ids for model-produced steps; criteria and branches get stable ids. */
export function normalizeSteps(raw:{title:string;task:string;product:string;criteria:{text:string}[];example:string;hints:string[];branches?:{when:string;say:string}[];sourceRefs?:{sourceId:string;quote:string}[]}[],newId:()=>string,sources:{id:string;text:string}[]=[],clip:Clip=sliceClip):CoachStep[]{
 return raw.slice(0,8).map(s=>({
  id:newId(),title:clip(String(s.title??'').trim(),80)||'这一步',task:clip(String(s.task??'').trim(),1200)||clip(String(s.title??''),1200),product:clip(String(s.product??'').trim(),300),
  criteria:(s.criteria??[]).map(c=>String(c.text??'').trim()).filter(Boolean).slice(0,5).map(t=>({id:newId(),text:clip(t,200)})),
  example:clip(String(s.example??'').trim(),2000),
  hints:[0,1,2].map(i=>clip(String(s.hints?.[i]??'').trim(),1500)) as [string,string,string],
  branches:(s.branches??[]).filter(b=>String(b.when??'').trim()&&String(b.say??'').trim()).slice(0,6).map(b=>({id:newId(),when:clip(String(b.when).trim(),200),say:clip(String(b.say).trim(),600)})),
  sourceRefs:(s.sourceRefs??[]).filter(r=>quoteIn(sources.find(x=>x.id===r.sourceId)?.text??'',r.quote)).slice(0,3).map(r=>({sourceId:r.sourceId,quote:String(r.quote).trim().slice(0,300)})),
 })).filter(s=>s.criteria.length>0);
}
export const normalizeCheck=(raw:{task:string;criteria:{text:string}[]}|null|undefined,newId:()=>string,clip:Clip=sliceClip):CheckTask|null=>{
 if(!raw||!String(raw.task??'').trim())return null;const criteria=(raw.criteria??[]).map(c=>String(c.text??'').trim()).filter(Boolean).slice(0,5).map(t=>({id:newId(),text:clip(t,200)}));
 return criteria.length?{task:clip(String(raw.task).trim(),1200),criteria}:null;};
