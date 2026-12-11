// 行动指导与提醒的确定性部分 (2026-11-12): the record shapes this module adds to the shared ones (optional fields only),
// the step state machine (which step is current, where a decided outcome leads, when a plan may be completed), the
// learning-task guard (try → feedback → revise, then an independent attempt in a new situation), the method upgrade
// diff, method recommendation scoring (S10), and the reminder catch-up plan. A model never decides any of this.
// Pure: no I/O.
import type {PlanData,StepData,StepState,AttemptData,FeedbackData,FeedbackFocus,InstallData,ReminderData,NoticeData} from './domain';
import {fill} from '../i18n/core';
import {BLOCK_TYPES} from './domain';
import {type Guidance,type SkillStep,type CompletionRule,canonical} from './skill-schema';
import {nextStep as ruleNext} from './skill-runtime';
import {guardS05,type NextStep} from './methods';
import {nextRun,zonedToUtc,localText,type ReminderRule} from './reminder-rules';
import type {TeachingProgress,TeachingEvidence} from './skill-quality';
import type {SavedLearnerContext} from './guide-tutor';

// ——— record shapes (domain.ts types plus optional fields) ————————————————————————
export type FrozenRubric={id:string;criterion:string;levels:string[];passLevel:number};
export type StepOrigin='skill'|'model'|'manual'|'candidate'|'template'|'method';
export type StepKind='prepare'|'try'|'transfer'|'validate'|'custom';
export type Diagnosis={state:'queued'|'ready'|'failed'|'unavailable';blockers:{text:string;type:string;explanations:string[];test:string}[];notes:string[];message:string|null;jobId:string|null;sample:boolean;externalGate:boolean};
export type StepX=StepData&{
 teaching?:TeachingProgress;
 tutorRequestedAt?:string;
 /** The submitted version the learner is revising. Late results for it stay in that version's history. */
 returnedRevisionOf?:string;
 origin?:StepOrigin;kind?:StepKind;
 /** The method's own transitions (skill steps); other steps go in order. */
 transitions?:SkillStep['transitions'];
 /** Rubric frozen when the step was created; an upgrade never rewrites a step that has started. */
 rubric?:FrozenRubric[];
 hints?:string[];example?:string|null;exitWhen?:string|null;
 /** 2026-11-15 (M-T01): where a method step comes from in the author's material, as published */
 sources?:{material:string;title:string;quote:string}[]|null;
 /** 2026-11-16: `decision` — set aside by the person's 缩小范围 (postponed until after this scope, or not done for now) */
 skipped?:{reason:string;at:string;auto:boolean;decision?:{kind:'postpone'|'drop';at:string}|null}|null;
 prevState?:StepState|null;
 selfReport?:{note:string;at:string}|null;
 review?:{by:'self'|'author';note:string;at:string}|null;
 draft?:{state:'queued'|'ready'|'failed'|'unavailable';fields:Record<string,string>;at:string;jobId:string|null;message:string|null;sample:boolean;n:number}|null;
 diagnosis?:Diagnosis|null;
 /** The last passing attempt was AI-drafted: checked, but not the person's own completion. */
 aiDraftedPass?:boolean;
 upgradedFrom?:string|null;
 /** 2026-11-16: a step made from a built-in guidance method (its id and which of its steps) */
 methodRef?:{id:string;step:number}|null;
 /** v3 G06: this step was rewritten from a material of the person's own, after they saw the preview */
 revisedFrom?:{materialId:string;title:string;quote:string|null;reason:string|null;impactId:string;scope:'step'|'goal';at:string;
  /** 2026-11-15: rewritten from what the person said changed (their words), not from a material */
  condition?:string|null;before:{instruction:string;doneWhen:string;fields:string[]}|null;
  /** what the rewrite changed, to go back to while the step has not started (absent after a method upgrade) */
  prior?:{instruction:string;why:string;doneWhen:string;artifact:StepX['artifact'];rule:StepX['rule'];rubric:StepX['rubric']|null;previous:StepX['revisedFrom']|null}}|null;
};
export type Generation={state:'none'|'queued'|'ready'|'failed'|'unavailable';jobId:string|null;message:string|null;notes:string[];at:string;sample:boolean;n:number;added:number};
export type Frozen={/** v3 Q04 (2026-11-15): the person's statements they chose to carry, and how much they left out */facts?:{id:string;text:string}[];withheld?:{facts:number;whyFits:boolean};candidate:{id:string;title:string;summary:string;whyFits:string;premises:string[];dependencies:string[];risks:string[];failureConditions:string[];firstValidation:{action:string;artifact:string;doneWhen:string;cost:string}|null;fallback:string};
 constraints:{id:string;label:string;status:string;basis:string}[];materials:{id:string;title:string;hash:string}[];warnings:string[];frozenAt:string};
/** 2026-11-16: what the person chose when a change of situation conflicted with the goal (time or scope). */
/** 2026-11-16 (review): a 缩小范围 decision also narrows the plan's done standard (the steps planned and reviewed from
 *  then on follow it); `before` keeps the standard as the person had confirmed it. */
export type PlanDecision={at:string;kind:'time'|'scope';text:string;quote:string;reason:string;impactId:string;before?:string;
 /** 2026-11-16: 'person' when the person judged the conflict themselves (the AI saw none) */by?:'person';
 /** 2026-11-16 (本人决定, the full form): the standard after, the deadline that applies, the minutes the person said they
  *  have, the program's time check, where each unfinished step went and why, and the step added for a new deliverable */
 standard?:string|null;deadline?:string|null;minutes?:number|null;check?:{before:TimeCheck;after:TimeCheck}|null;
 steps?:{stepId:string;n:number;instruction:string;disposition:Disposition;reason:string;by:'rule'|'person'}[];added?:string|null;
 /** 续五: the step chosen to hand in this time */deliverableStepId?:string|null};

// ——— 2026-11-16 我来决定时间或范围 ————————————————————————————————————————————————————
/** When a change of situation makes the goal too late or too much, the person decides — whatever the model said, and
 *  also when no model is available or no step is left to rewrite. 延后时间 keeps the standard and needs the new schedule;
 *  缩小范围 needs the new deliverable and its done standard, and every unfinished step goes somewhere: it continues, is
 *  rewritten as the preview showed, is postponed to after this scope, or is not done for now — each with a reason the
 *  person can change. The program checks the time where it can (the minutes the person can use before the deadline
 *  against the minutes they give each step) and otherwise says what is missing. Nothing is written until they confirm. */
export type Disposition='continue'|'rewrite'|'postpone'|'drop';
export const DISPOSITIONS:readonly Disposition[]=['continue','rewrite','postpone','drop'];
export type DecisionIn={kind:'time'|'scope';
 /** 延后时间: the new schedule; 缩小范围: the new deliverable (what is handed in this time) */text:string;
 /** 缩小范围: the done standard of the narrowed scope */standard?:string|null;
 /** the deadline that applies (ISO) and the minutes the person can use before it */deadline?:string|null;minutes?:number|null;
 steps?:{stepId:string;disposition?:Disposition|null;reason?:string|null;minutes?:number|null}[];
 /** minutes for the step added for the new deliverable (when no unfinished step stays in the scope) */newMinutes?:number|null;
 /** 续五 (缩小范围): the existing step the person hands in this time — the scope starts there; it cannot be postponed */deliverableStepId?:string|null};
export type TimeCheck={state:'late'|'fits'|'unknown';need:number|null;have:number|null;missing:string[];text:string};
export type DecisionRow={stepId:string;n:number;instruction:string;state:string;disposition:Disposition;reason:string;by:'rule'|'person';canRewrite:boolean;minutes:number|null};
export type DecisionPlan={kind:'time'|'scope';text:string;standard:{before:string;after:string};deadline:string|null;minutes:number|null;rows:DecisionRow[];
 add:{instruction:string;doneWhen:string;minutes:number|null}|null;check:{before:TimeCheck;after:TimeCheck};problems:string[];
 /** 续五: the step chosen to hand in this time, as it is */deliverable:{stepId:string;n:number;instruction:string;fields:string[];doneWhen:string}|null};
export const DISPO_REASON:Record<Disposition,string>={continue:'按新安排接着做，完成标准不变。',rewrite:'按你说的情况改写（改动见上面）。',postpone:'超出这次先做的范围：推迟到之后再做。',drop:'这次的范围里暂不做。'};
export const SCOPE_FIRST='这次先做的范围从这一步开始。';
export const DELIVER_REASON='你选的这次要交的成果。';
const minutesOk=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=99999?v:null;
/** Whether the work fits the time: obviously late when the known minutes alone exceed what is available (or the deadline
 *  has passed); otherwise what is missing to tell. Minutes before a deadline never exceed the time left until it. */
export function timeCheck(xs:{n:number|null;minutes:number|null}[],have:number|null,deadline:string|null,nowIso:string):TimeCheck{
 const now=Date.parse(nowIso),end=deadline?Date.parse(deadline):NaN;
 const known=xs.filter(x=>x.minutes!==null),need=known.reduce((a,x)=>a+(x.minutes??0),0);
 if(Number.isFinite(end)&&end<=now)return{state:'late',need:known.length?need:null,have:0,missing:[],text:'截止时间已经过了。'};
 const left=Number.isFinite(end)?Math.floor((end-now)/60_000):null;
 const cap=have!==null?(left!==null?Math.min(have,left):have):null;
 const missing:string[]=[];
 if(cap===null)missing.push(left!==null?'截止前你能用多少分钟':'截止前你能用多少分钟（或截止时间）');
 for(const x of xs)if(x.minutes===null)missing.push(x.n?fill('第 {n} 步大约要多少分钟',{n:x.n}):'新的交付大约要多少分钟');
 if(cap!==null&&need>cap)return{state:'late',need,have:cap,missing,text:missing.length?fill('只算已经知道时长的步骤就要 {need} 分钟，能用的只有 {have} 分钟：明显来不及。',{need,have:cap}):fill('这些步骤要 {need} 分钟，能用的只有 {have} 分钟：来不及。',{need,have:cap})};
 if(missing.length)return{state:'unknown',need:known.length?need:null,have:cap,missing,text:fill('还不能算是否来得及，缺：{list}。',{list:missing.join('；')})};
 return{state:'fits',need,have:cap,missing,text:fill('这些步骤要 {need} 分钟，能用 {have} 分钟：按你的估计来得及。',{need,have:cap})};
}
/** The decision as it would be applied: every unfinished step with where it goes and why (the rule's default unless
 *  the person chose otherwise), the standard before and after, the time check before and after, and what is wrong. */
export function planDecision(steps:R<StepX>[],o:{currentId:string|null;doneWhen:string;rewrites:Record<string,string|null>;started:Set<string>},input:DecisionIn,nowIso:string):DecisionPlan{
 const ordered=byOrder(steps);const num=new Map(ordered.map((x,i)=>[x.id,i+1]));
 const open=ordered.filter(x=>isOpen(x.data));const problems:string[]=[];
 // 续五: the step the person chose to hand in this time; the scope starts there (without a choice: the current step)
 const pick=input.kind==='scope'&&input.deliverableStepId?open.find(x=>x.id===input.deliverableStepId)??null:null;
 if(input.kind==='scope'&&input.deliverableStepId&&!pick)problems.push('选的“这次要交的一步”已经完成、跳过或不在这个计划里：请重新选。');
 const firstId=pick?pick.id:(open.find(x=>x.id===o.currentId)??open[0])?.id??null;
 const given=new Map((input.steps??[]).map(x=>[x.stepId,x]));
 for(const k of given.keys())if(!open.some(x=>x.id===k))problems.push('有一步已经完成、跳过或不在这个计划里：请重新看一次。');
 const rows=open.map((x):DecisionRow=>{const n=num.get(x.id)!;
  const canRewrite=x.id in o.rewrites&&!o.started.has(x.id);
  const def:Disposition=input.kind==='time'||x.id===firstId?(canRewrite?'rewrite':'continue'):'postpone';
  const g=given.get(x.id);let disp:Disposition=g?.disposition??def;
  if(pick&&x.id===pick.id&&(disp==='postpone'||disp==='drop')){problems.push(fill('第 {n} 步是你选的这次要交的成果，不能推迟或暂不做：要换，就重新选这次交哪一步。',{n}));disp=def;}
  if(disp==='rewrite'&&!canRewrite){problems.push(fill('第 {n} 步没有可以用的改写：选接着做、推迟或暂不做。',{n}));disp=def==='rewrite'?'continue':def;}
  if(input.kind==='time'&&(disp==='postpone'||disp==='drop')){problems.push('延后时间是按原来的标准做完全部步骤：要推迟或暂不做某一步，请选缩小范围。');disp=def;}
  const own=g?.reason?.trim().slice(0,300)||'';if(own.length===1)problems.push(fill('第 {n} 步的理由至少写两个字；不写就用程序给的理由。',{n}));
  const reason=own||(disp==='rewrite'&&o.rewrites[x.id]?o.rewrites[x.id]!:disp==='continue'&&input.kind==='scope'&&x.id===firstId?(pick?DELIVER_REASON:SCOPE_FIRST):DISPO_REASON[disp]);
  return{stepId:x.id,n,instruction:x.data.instruction,state:x.data.state,disposition:disp,reason,by:disp!==def||own?'person':'rule',canRewrite,minutes:minutesOk(g?.minutes)};});
 const text=(input.text??'').trim();
 if(text.length<4)problems.push(input.kind==='time'?'写下新的安排：推迟到什么时候，按原来的标准做完（至少 4 个字）。':'写下这次先交什么（至少 4 个字）。');
 const after=input.kind==='scope'?(input.standard??'').trim():o.doneWhen;
 if(input.kind==='scope'&&after.length<4)problems.push('写下缩小后的完成标准：做到什么样算这次完成（至少 4 个字）。');
 let deadline:string|null=null;if(input.deadline){const t=Date.parse(input.deadline);if(Number.isNaN(t))problems.push('截止时间看不懂：请重新选。');else deadline=new Date(t).toISOString();}
 if(input.kind==='time'&&!deadline&&!input.deadline)problems.push('延后要写明新的安排：选新的截止时间。');
 if(input.kind==='time'&&deadline&&Date.parse(deadline)<=Date.parse(nowIso))problems.push('新的截止时间已经过了：请选一个之后的时间。');
 const have=minutesOk(input.minutes);
 const kept=rows.filter(r=>r.disposition==='continue'||r.disposition==='rewrite');
 const add=input.kind==='scope'&&!kept.length&&!pick&&text.length>=4&&after.length>=4?{instruction:text,doneWhen:after,minutes:minutesOk(input.newMinutes)}:null;
 const check={before:timeCheck(rows.map(r=>({n:r.n,minutes:r.minutes})),have,deadline,nowIso),
  after:timeCheck([...kept.map(r=>({n:r.n,minutes:r.minutes})),...(add?[{n:null,minutes:add.minutes}]:[])],have,deadline,nowIso)};
 // 续五: the time the person really has decides too — a decision that is still obviously late is not confirmed
 if(check.after.state==='late'&&check.after.need!==null)problems.push(fill('按这样安排还是来不及（要 {need} 分钟，能用 {have} 分钟）：再推迟或暂不做一些步骤，或者换更晚的截止。',{need:check.after.need,have:check.after.have??0}));
 const deliverable=pick?{stepId:pick.id,n:num.get(pick.id)!,instruction:pick.data.instruction,fields:pick.data.artifact?.fields??[],doneWhen:pick.data.doneWhen??''}:null;
 return{kind:input.kind,text,standard:{before:o.doneWhen,after},deadline,minutes:have,rows,add,problems:[...new Set(problems)],check,deliverable};
}
/** 2026-11-16: the built-in methods a plan was made from, and — for a 日本升学 task — the library records it carries (each
 *  at the revision used) and what the student told us about the application. */
export type PlanMethodRef={id:string;title:string;release:number;lang:string};
export type PlanJapan={intent:'application'|'outreach'|'statement';refs:{kind:string;id:string;rev:number;title:string;materialId:string|null;field?:string|null}[];
 schoolCode:string|null;labId:string|null;targetYear:string;degree:string;direction:string;category:string;
 facultyId?:string;recipient?:{name:string;title:string;salutation:string;profileUrl:string};
 applicationGuide?:import('./japan-application-guide').ApplicationGuideState;
 manualCheck?:{question:string;source:string;action:string;at:string};
 /** 主线 2026-11-17: the 待核 items and what was added for each (evidence-check.ts); absent = all still to check */checks?:Partial<Record<'admission'|'accept'|'topic',JapanCheck>>};
export type JapanCheck={status:'pending'|'checked';note:string|null;evidence:{materialId:string;title:string;url:string|null;para:number|null;excerpt:string|null;matches:{key:string;need:string;found:string|null;note:string|null}[];reasons:string[];at:string;
  /** the target the document was checked against (2026-11-17, review) */target?:{targetYear:string;degree:string;category:string}}|null;
 history:{at:string;status:'pending'|'checked';materialId:string|null;reasons:string[];note:string|null}[]};
/** 2026-11-16: what the plan works to now, after the person's latest decision: for 缩小范围 the deliverable and standard
 *  of this scope, for 延后时间 the new schedule; the deadline that applies. The plan's own doneWhen follows it. */
export type PlanScope={kind:'time'|'scope';deliverable:string|null;schedule:string|null;standard:string;deadline:string|null;at:string;
 /** 续五: the step handed in this time (缩小范围 with a chosen step) */stepId?:string|null;stepN?:number|null};
export type PlanX=PlanData&{practiceFrom?:import('./work-growth').PracticeFrom;learnerContext?:SavedLearnerContext|null;guideMethods?:PlanMethodRef[];japan?:PlanJapan|null;/** 续五: the student's own draft the hand-in starts from (text as it was when the task began) */draftFrom?:{materialId:string|null;title:string;text:string;cut:boolean;methodId:string|null}|null;decisions?:PlanDecision[];scopeNow?:PlanScope|null;/** v3 G02: the try this plan was continued from, kept as it was */fromTrial?:{trialId:string;goal:string;action:string;submission:Record<string,string>|null;feedback:TrialX['feedback'];note?:string}|null;/** v3 G06: which of materialIds came from the person's defaults when the goal was made */defaultMaterialIds?:string[];/** v3 D3: where the learner chose to start (absent: from the beginning) */entry?:string|null;/** v3 D3 (M04): an author trying a version as a learner; not a learning record */trial?:boolean;learning?:boolean;materialIds?:string[];generation?:Generation|null;frozen?:Frozen|null;sample?:boolean;endedReason?:string|null;completedAt?:string|null};
export type AttemptX=AttemptData&{assessmentBasis?:string;restoredGrowth?:boolean;teachingEvidence?:TeachingEvidence;forcedAiDrafted?:boolean;/** 主线 2026-11-17: the program's look-up of each quoted official fact (evidence-check.ts) */facts?:import('./evidence-check').FactResult[];/** v3 G02: the try this attempt was carried over from */fromTrial?:string|null;review?:{state:'not_needed'|'queued'|'done'|'unavailable'|'failed';jobId:string|null;n:number;message:string|null}};
export type FeedbackX=FeedbackData&{planId:string;notes?:string[];basis?:string|null;message?:string|null;aiDrafted?:boolean;sample?:boolean;reviewer?:'self'|'author'|null;resolvedAt?:string|null;resolves?:string|null};
export type InstallX=InstallData&{declined?:string[]};
export type ReminderX=ReminderData&{endedReason?:string|null;missedSkipped?:number;deferred?:{fireAt:string;missed:number}|null;lastResult?:string|null};
export type NoticeX=NoticeData&{planId?:string|null;stepId?:string|null;late?:{scheduledAt:string;timezone:string;missed:number}|null;channel?:'in_app';
 /** v3 G07 (D4 review): the delivery time this notice is for, and when the person actually opened it (not merely marked it read) */
 scheduledAt?:string;openedAt?:string|null};

export const LEARNING=/掌握|学会|学习|練習|练习|熟练|上手|入门|培养.{0,6}能力|learn|master|practi[cs]e|study|skill up|習得|身につけ|学ぶ|使いこな/i;
export const isLearning=(text:string)=>LEARNING.test(text);

// ——— steps ——————————————————————————————————————————————————————————————
const ARTIFACT_TYPES=['text','number','checklist','file'] as const;
/** The declarative shape the runtime checks; manual and model steps get one too. */
export function toSkillStep(s:StepX,id:string):SkillStep{
 const fields=s.artifact.fields.length?s.artifact.fields:['result'];
 const rule:CompletionRule=s.rule??{type:'required_fields',fields};
 const conds=rule.type==='human_review'?(['approved','rejected'] as const):(['valid','invalid'] as const);
 return{id:(s.ref.stepId&&/^[A-Za-z0-9][\w-]{0,62}$/.test(s.ref.stepId)?s.ref.stepId:'s'+id.replace(/[^\w-]/g,'').slice(0,40))||'step',instruction:s.instruction,why:s.why||'-',required_inputs:[],
  expected_artifact:{type:(ARTIFACT_TYPES as readonly string[]).includes(s.artifact.type)?s.artifact.type as typeof ARTIFACT_TYPES[number]:'text',fields},
  completion_rule:rule,transitions:s.transitions?.length?s.transitions:[{condition:conds[0],next:'END'}],failure_help:s.failureHelp||'-'};
}
/** Where a decided outcome goes: the method's transition for skill steps, otherwise simply on in order. */
export function forward(s:StepX,id:string,outcome:'valid'|'approved'):string|'END'|null{
 if(s.origin!=='skill'||!s.transitions?.length)return null;
 const k=toSkillStep(s,id);return ruleNext(k,outcome)??ruleNext(k,outcome==='valid'?'approved':'valid');
}
export const isOpen=(s:StepX)=>s.state!=='completed'&&!s.skipped;
type R<T>={id:string;data:T};
export const byOrder=<T extends {data:StepX}>(xs:T[])=>[...xs].sort((a,b)=>a.data.order-b.data.order);
/** The one most important step: the preferred one while it is still open, else the first open step in order. */
export function pickCurrent(steps:R<StepX>[],preferred:string|null):string|null{
 const pref=preferred?steps.find(s=>s.id===preferred):null;
 if(pref&&isOpen(pref.data))return pref.id;
 return byOrder(steps).find(s=>isOpen(s.data))?.id??null;
}
// ——— v3 G03 今日 (2026-11-14) ——————————————————————————————————————————————————————
/** One goal's current step, as today's choice sees it. */
export type TodayIn={planId:string;planTitle:string;planUpdatedAt:string;stepId:string;instruction:string;doneWhen:string;fields:string[];
 state:string;blockType:string|null;blockNote:string|null;
 /** why the step cannot be done now although it is open: its method was stopped, paused or removed (null: it can) */
 stopped:string|null;
 /** a step offered because this goal's current step is waiting: what that step waits for */
 parallelFor?:{instruction:string;blockType:string|null;blockNote:string|null}|null;
 /** the latest version handed in for this step (v3 Q09): it stays usable, and a short version builds on it */
 last?:{n:number;submittedAt:string;filled:string[];/** fields its feedback points at */flagged?:string[]}|null};
const BLOCK_WHAT:Record<string,string>={information:'信息缺口',capability:'能力缺口',external_wait:'等待外部回应',resource_conflict:'资源冲突',goal_change:'目标变化'};
const TODAY_WHY:Record<string,string>={needs_revision:'上一版还差一点：先按反馈改这一处。',awaiting_submission:'AI 代拟稿不计入完成：交出你自己的版本。',in_progress:'上次停在这一步，从这里接着做。'};
const TODAY_FIRST='这是这个目标现在能做的一步。';
/** Today's one step across goals. Order: what can be done now (not completed, not paused, the method not stopped; a
 *  step waiting on someone outside is kept with what it waits for and the goal offers another open step that does not
 *  depend on it, saying why; one waiting for feedback is listed; a goal whose method stopped says so); then
 *  what picks up where the person left off (feedback to act on, their own version owed, a step under way); then the
 *  goal touched most recently. Days away are not a failure: they are said, and the step to resume from is offered.
 *  A few minutes give a short version of the same step — the step and what completes it do not change. */
/** A field that holds the work itself, not a count, a duration or a date (2026-11-15). */
export const workField=(f:string)=>!(/(时长|次数|分钟|数量|日期|用时|耗时)$/.test(f.trim())||/\b(duration|count|minutes?|date|time|length)s?\b/i.test(f));
export function pickToday(items:TodayIn[],nowIso:string,minutes:number|null,lastActiveAt:string|null=null){
 const waiting=items.filter(i=>i.state==='blocked');
 const feedback=items.filter(i=>i.state==='awaiting_feedback');
 const doable=items.filter(i=>!i.stopped&&!['blocked','paused','completed','awaiting_feedback'].includes(i.state));
 const rank=(i:TodayIn)=>i.state==='needs_revision'?0:i.state==='awaiting_submission'?1:i.state==='in_progress'?2:3;
 doable.sort((a,b)=>rank(a)-rank(b)||b.planUpdatedAt.localeCompare(a.planUpdatedAt));
 const p=doable[0]??null;
 // days away count from the person's latest activity on any goal, not from the goal chosen today (D4 review)
 const since=lastActiveAt??p?.planUpdatedAt??null;
 const days=p&&since?Math.max(0,Math.floor((Date.parse(nowIso)-Date.parse(since))/86_400_000)):0;
 const why=(i:TodayIn)=>i.parallelFor?fill('「{step}」在等：{what}。先做这一步，不用干等。',{step:i.parallelFor.instruction.slice(0,40),what:i.parallelFor.blockNote||BLOCK_WHAT[i.parallelFor.blockType??'']||'外部条件'}):TODAY_WHY[i.state]??TODAY_FIRST;
 // v3 Q09: days with no record here are unknown, not "not done" — the person may have worked elsewhere; a short version
 // keeps the latest version handed in and starts from what it left empty (the step and its done signal stay the same)
 const last=p?.last??null;const gap=last?p!.fields.find(f=>!last.filled.includes(f))??null:null;
 // 2026-11-15: with nothing handed in yet, a short version starts on the field that holds the work itself, not on a count
 // or a duration ("录音时长")
 const field=p?.fields.length?gap??p.fields.find(f=>last?.flagged?.includes(f))??p.fields.find(workField)??p.fields[0]:null;
 const primary=p?{...p,why:why(p),
  resume:days>=2?{days,since,record:'unknown' as const,note:fill('过去 {n} 天这里没有记录。没有记录不等于没做：这几天做了什么，这里不知道，记为未知，也不算失败。从上次停下的地方接着做。',{n:days})}:null,
  short:minutes!==null&&minutes<=10&&field!==null?{minutes,field,keepsVersion:last?.n??null,text:!last?fill('今天只有 {m} 分钟：先写「{field}」这一项，交上去也可以；没写完的会标成“还差一点”，下次接着写。',{m:minutes,field})
   :fill(gap?'今天只有 {m} 分钟：第 {n} 版还在，在它上面先补「{field}」这一项，交上去也可以；没写完的会标成“还差一点”，下次接着写。':'今天只有 {m} 分钟：第 {n} 版还在，在它上面先改「{field}」这一项，交上去也可以；下次接着改别的。',{m:minutes,n:last.n,field})}:null}:null;
 return{primary,
  alternatives:doable.slice(1,4).map(i=>({planId:i.planId,planTitle:i.planTitle,stepId:i.stepId,instruction:i.instruction,why:why(i),parallelFor:i.parallelFor??null})),
  waiting:waiting.map(i=>({planId:i.planId,planTitle:i.planTitle,stepId:i.stepId,instruction:i.instruction,blockType:i.blockType,blockNote:i.blockNote})),
  awaitingFeedback:feedback.map(i=>({planId:i.planId,planTitle:i.planTitle,stepId:i.stepId,instruction:i.instruction})),
  stopped:items.filter(i=>i.stopped&&!['paused','completed'].includes(i.state)).map(i=>({planId:i.planId,planTitle:i.planTitle,stepId:i.stepId,instruction:i.instruction,reason:i.stopped}))};
}
export const AUTO_SKIP_END='方法在前一步已经结束，这一步不需要做。';
export const AUTO_SKIP_JUMP='方法的转移条件跳过了这一步。';
/** After a step is decided: steps the method jumps over are skipped (with the reason), and the next current step. */
export function advance(steps:R<StepX>[],doneId:string,outcome:'valid'|'approved',stamp:string):{skip:{id:string;reason:string}[];current:string|null}{
 const done=steps.find(s=>s.id===doneId);if(!done)return{skip:[],current:pickCurrent(steps,null)};
 const target=forward(done.data,done.id,outcome);const skip:{id:string;reason:string}[]=[];let preferred:string|null=null;
 if(target&&done.data.origin==='skill'){
  const same=byOrder(steps).filter(s=>s.data.origin==='skill'&&s.data.ref.installId===done.data.ref.installId&&s.data.order>done.data.order);
  if(target==='END'){for(const s of same)if(s.data.state==='not_started'&&!s.data.skipped)skip.push({id:s.id,reason:AUTO_SKIP_END});}
  else{const to=same.find(s=>s.data.ref.stepId===target);
   if(to){preferred=to.id;for(const s of same){if(s.id===to.id)break;if(s.data.state==='not_started'&&!s.data.skipped)skip.push({id:s.id,reason:AUTO_SKIP_JUMP});}}}
 }
 const after=steps.map(s=>skip.some(k=>k.id===s.id)?{...s,data:{...s.data,skipped:{reason:'x',at:stamp,auto:true}}}:s);
 return{skip,current:pickCurrent(after,preferred)};
}
/** A plan may be completed when it has steps and each is completed or skipped with a stated reason. */
export function canComplete(steps:R<StepX>[]){
 // 2026-11-16 (review): a step postponed by the person's 缩小范围 is still to be done later, so it does not count as finished
 const remaining=byOrder(steps).filter(s=>s.data.state!=='completed'&&!(s.data.skipped&&s.data.skipped.reason.trim().length>=2&&s.data.skipped.decision?.kind!=='postpone')).map(s=>({id:s.id,order:s.data.order,state:s.data.state,instruction:s.data.instruction}));
 return{ok:steps.length>0&&remaining.length===0,remaining,empty:steps.length===0};
}
/** Why this step is the one to do now (a fixed sentence; the step's own `why` is shown next to it). */
export function whyNow(steps:R<StepX>[],id:string):string{
 const s=steps.find(x=>x.id===id);if(!s)return'';
 const st=s.data.state;
 if(st==='blocked')return'这一步受阻：先处理阻塞，再继续。';
 if(st==='needs_revision')return'上一版还没有达到完成标准：先按反馈修改这一步。';
 if(st==='awaiting_feedback')return'作品已经提交，正在等待反馈；反馈回来前可以先看完成标准。';
 if(st==='awaiting_submission')return'AI 代拟稿不计入你的完成：请交出你自己修改后的版本。';
 if(st==='paused')return'计划已暂缓；继续之后从这一步接着做。';
 const before=byOrder(steps).filter(x=>x.data.order<s.data.order);
 if(!before.length)return'这是计划的第一步，后面的步骤都依赖它。';
 if(before.every(x=>!isOpen(x.data)))return'前面的步骤都已完成或已跳过，这是现在最靠前的一步。';
 return'你选择先做这一步；前面还有没完成的步骤。';
}
/** Rubric items of a skill step, frozen with their pass level (default: the highest level). */
export function freezeRubric(g:Guidance,rule:CompletionRule|null):FrozenRubric[]{
 if(!rule||rule.type!=='rubric')return[];
 return rule.rubric_ids.map(id=>g.rubric.find(r=>r.id===id)).filter((r):r is Guidance['rubric'][number]=>!!r)
  .map(r=>({id:r.id,criterion:r.criterion,levels:r.levels,passLevel:Math.min(r.levels.length-1,Math.max(0,rule.pass_level??r.levels.length-1))}));
}
export const MODEL_LEVELS=['没有达到','部分达到','达到'];

// ——— model steps (S05) and the learning guard ———————————————————————————————————
export type ModelStep={action:string;why:string;inputs:string[];artifact:string;fields:string[];done_when:string;exit_when:string;kind:'prepare'|'try'|'transfer';
 /** 2026-11-16: the earlier steps (0-based, as the model numbered them) whose artifacts this step works on — the plan's
  *  structured prerequisite; `after` is the same as those steps' artifacts, kept once the steps are shaped */
 uses?:number[];after?:string[]};
export const TEMPLATE_TRY:ModelStep={action:'用刚学的内容独立做一个小练习，交出结果，并写下卡住的地方。',why:'学习要本人尝试、得到反馈、再修改；只读材料不能确认学会。',inputs:[],artifact:'练习结果和遇到的问题',fields:['练习结果','遇到的问题'],done_when:'交出能检查的练习结果，并写清至少一个具体问题',exit_when:'做不出来时，写下卡在哪一步，再用“受阻”说明',kind:'try'};
/** v3 G01 (2026-11-14): the first try when no AI is connected — small, concrete, and it shows where to start. */
export const TRIAL_TEMPLATE:ModelStep={action:'用两三句话写下：你想做到的事里，现在已经能做到的一部分，和最卡的一处。',why:'先看清已经有的和卡住的地方，下一步才能对准。',inputs:[],artifact:'两三句话',fields:['已经能做到的','最卡的一处'],done_when:'两处都写了具体的事，不是“还行”“不太会”这类笼统的话',exit_when:'写不出来时，先写一个最近遇到的具体场景',kind:'try'};
/** A trial as it is kept (v3 G01/G02): no matter, plan or reminder until the person continues it. */
export type TrialX={goal:string;note:string;/** v3 G06 一次试做: materials for this try only */materialIds?:string[];state:'drafting'|'ready'|'reviewing'|'reviewed'|'continued';action:ModelStep|null;origin:'model'|'template'|null;
 submission:{fields:Record<string,string>;at:string;n:number}|null;
 feedback:{by:'machine_rule'|'model_review';result:'pass'|'needs_revision'|'unscored';missing:string[];findings:{criterion:string;location:string;quote?:string;problem:string;suggestion:string}[];levels:Record<string,number>;message:string|null;notes:string[];
  achieved?:string|null;focus?:FeedbackFocus|null}|null;
 jobId:string|null;n:number;expiresAt:string;planId:string|null;sample:boolean;error:string|null};
export const TEMPLATE_TRANSFER:ModelStep={action:'换一个新情境，不看提示，独立再做一次。',why:'在新情境里独立做成，才说明学会，而不只是被提示着做对。',inputs:[],artifact:'新情境下的独立成果',fields:['新情境','独立成果'],done_when:'不看提示完成，并说明和练习时有什么不同',exit_when:'独立做不出时，回到练习步骤再修改一次',kind:'transfer'};
/** 2026-11-16 (real run): the action of a try is one the person can do right now (spec 03: 试做时先允许一项可做的动作).
 *  The first 「try」 step is preferred, unless it works on what an earlier step makes: its inputs or its action name that
 *  step's artifact (「把这 5 句各翻成英语」 after 「写出 5 句骨架」), or point back at it (「这 5 句」「上一步写的」). The
 *  person has none of that yet, so the first step is the try instead. An input the person brings themselves (「简历」) is
 *  not the earlier step's artifact (「简历修改清单」) just because that name contains it (review). Template steps added by
 *  shaping are not tries of the person's task. */
// only wording that can mean nothing but "what an earlier step made" (review: 这一点 / 刚做完的项目 / "your previous job"
// are ordinary words for something the person already has)
const POINTS_BACK=new RegExp([
 // 「这三句：我做了什么、我负责什么…」 lists them right there — a colon right after (「这三句话：」「这两句开场：」) and
 // items split by 、 or ；. A colon after a longer instruction (「把这 5 句各翻成英语：只求能说出口」) is not a list (reviews 4–5)
 '这\\s*([2-9]|[1-9][0-9]|[二两三四五六七八九十])\\s*(句|条|段|项|份)(?![^，。；,.;!?！？\\n]{0,4}[：:][^。\\n]*[、；;])','这(些|几)\\s*(句|条|段|项|份)(?![^，。；,.;!?！？\\n]{0,4}[：:][^。\\n]*[、；;])',
 '上一步|前一步|上一个步骤|前面(写|列|整理)(的|好的)|刚才写的|刚写的|上面(写|列|整理)的',
 // "the last step" is often this exercise's own final step: only "previous / earlier step", or "last draft / notes …"
 '\\b(the|your|this)\\s+(previous|earlier)\\s+(step|draft|sentences?|list|notes?|outline)\\b','\\b(the|your)\\s+last\\s+(draft|sentences?|list|notes?|outline)\\b','\\b(sentences?|list|draft|notes?|outline)\\s+(above|from\\s+(the\\s+)?(previous|last|earlier)\\s+step)\\b',
 '前のステップ|さっき(書|作)いた|上で書いた','この\\s*[2-9２-９]\\s*(文|つ|項目)(?![^、。,.!?！？\\n]{0,20}[：:][^。\\n]*[、；;])'].join('|'),'i');
export function trialPick(steps:ModelStep[]):ModelStep|null{
 const real=steps.filter(x=>x!==TEMPLATE_TRY&&x!==TEMPLATE_TRANSFER);if(!real.length)return null;
 const n=(t:string)=>t.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
 const usesEarlier=(i:number)=>{if(i===0)return false;const me=real[i];const ins=me.inputs.map(n).filter(x=>x.length>=2),act=n(me.action);
  if([me.action,...me.inputs].some(x=>POINTS_BACK.test(x)))return true;
  // the plan's own structured prerequisite first (2026-11-16); steps without it (older data) by their wording
  if(Array.isArray(me.after))return me.after.length>0;
  return real.slice(0,i).some(e=>{const a=n(e.artifact);return a.length>=2&&(act.includes(a)||ins.some(x=>x===a||x.includes(a)));});};
 const t=real.findIndex(x=>x.kind==='try');
 return t>=0&&!usesEarlier(t)?real[t]:real[0];
}
/** Each step must be a concrete action with a deliverable and a completion standard (guardS05). A learning task also
 *  needs at least one attempt by the person (try → feedback → revise) and an independent attempt in a new situation. */
export function shapeModelSteps(steps:ModelStep[],learning:boolean):{steps:ModelStep[];notes:string[];rejected:number}{
 const notes:string[]=[];let rejected=0;const kept:ModelStep[]=[];
 // the structured prerequisite, by artifact, so it survives steps being dropped or added (2026-11-16)
 steps=steps.map((x,i)=>Array.isArray(x.uses)?{...x,after:[...new Set(x.uses.filter(j=>Number.isInteger(j)&&j>=0&&j<i).map(j=>steps[j].artifact))]}:x);
 for(const s of steps){
  const g=guardS05({action:s.action,why:s.why,inputs:s.inputs,artifact:s.artifact,done_when:s.done_when,exit_when:s.exit_when} as NextStep);
  if('rejected' in g){rejected++;continue;}
  const fields=[...new Set(s.fields.map(f=>f.trim()).filter(f=>f.length>=1&&f.length<=40))].slice(0,6);
  kept.push({...s,fields:fields.length?fields:['result']});
 }
 if(rejected)notes.push(`有 ${rejected} 个步骤太笼统（没有具体动作、产物或完成标准），没有采用。`);
 if(learning){
  if(!kept.some(s=>s.kind==='try')){kept.splice(Math.min(1,kept.length),0,TEMPLATE_TRY);notes.push('学习任务要有本人尝试：加入了一步练习。');}
  if(!kept.some(s=>s.kind==='transfer')){kept.push(TEMPLATE_TRANSFER);notes.push('学习任务要在新情境里独立做一次：加入了最后一步。');}
 }
 return{steps:kept.slice(0,10),notes,rejected};
}

// ——— attempts ——————————————————————————————————————————————————————————————
const grams=(t:string)=>{const x=t.normalize('NFKC').toLowerCase().replace(/[\s，。、；：！？,.;:!?"'“”‘’「」『』（）()[\]【】\-—_/]+/g,'');const g=new Set<string>();for(let i=0;i<x.length-1;i++)g.add(x.slice(i,i+2));return g;};
const overlap=(a:Set<string>,b:Set<string>)=>{if(!a.size||!b.size)return 0;let n=0;for(const x of a)if(b.has(x))n++;return n/Math.min(a.size,b.size);};
/** A submission that is (nearly) the AI draft is AI-drafted, whatever the checkbox says. */
export function looksLikeDraft(fields:Record<string,string>,draft:Record<string,string>|null|undefined){
 if(!draft)return false;const a=grams(Object.values(fields).join('\n')),b=grams(Object.values(draft).join('\n'));
 if(a.size<4||b.size<4)return false;
 return overlap(a,b)>=0.85;
}
/** The submission as one text with its field names, for review and quote checks. */
export const submissionText=(fields:Record<string,string>)=>Object.entries(fields).map(([k,v])=>`【${k}】\n${v}`).join('\n\n');
/** The field an issue points at: a field named in its location, or the one containing its quote. */
export function locate(fields:Record<string,string>,location:string,quote:string|undefined):string|null{
 const names=Object.keys(fields).sort((a,b)=>b.length-a.length);
 const named=names.find(f=>location.includes(f));if(named)return named;
 const norm=(t:string)=>t.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
 if(quote&&norm(quote).length>=2){const hit=names.find(f=>norm(fields[f]??'').includes(norm(quote)));if(hit)return hit;}
 return null;
}

// ——— blocked flow ————————————————————————————————————————————————————————————
export type BlockType=typeof BLOCK_TYPES[number];
export const BLOCK_OPTION_IDS=['find_material','lower_difficulty','switch_method','wait_external','other_step','pause_plan','re_explore'] as const;
export type BlockOption=typeof BLOCK_OPTION_IDS[number];
const ORDER:Record<BlockType,BlockOption[]>={
 information:['find_material','lower_difficulty','wait_external','switch_method','re_explore'],
 capability:['lower_difficulty','switch_method','find_material','other_step','re_explore'],
 external_wait:['wait_external','other_step','lower_difficulty','re_explore'],
 resource_conflict:['pause_plan','lower_difficulty','other_step','re_explore'],
 goal_change:['re_explore','switch_method','pause_plan'],
};
/** What the person can do about a block, most fitting first. None of them adds more tasks per day. */
export function blockOptions(type:BlockType,hasOtherOpenStep:boolean,externalGate:boolean):{id:BlockOption;recommended:boolean}[]{
 let ids=ORDER[type].filter(o=>o!=='other_step'||hasOtherOpenStep);
 if(externalGate&&!ids.includes('wait_external'))ids=['wait_external',...ids];
 return ids.map((id,i)=>({id,recommended:i===0}));
}

// ——— methods (S10) and upgrades ————————————————————————————————————————————————
/** How well a method's stated title, goals and intended users overlap the task. A ranking aid, not a fit guarantee. */
export function relevance(task:string,g:Pick<Guidance,'title'|'description'|'goals'|'intended_users'>){
 const q=grams(task);let best={field:'title' as 'title'|'description'|'goal'|'intended_users',text:g.title,score:0};
 const items:[typeof best.field,string][]=[['title',g.title],['description',g.description],...g.goals.map(x=>['goal',x] as [typeof best.field,string]),...g.intended_users.map(x=>['intended_users',x] as [typeof best.field,string])];
 for(const [field,text] of items){const t=grams(text);let n=0;for(const x of q)if(t.has(x))n++;const sc=q.size?n/q.size:0;if(sc>best.score)best={field,text,score:sc};}
 return{score:Math.round(best.score*1000)/1000,field:best.field,text:best.text};
}
export function semverCmp(a:string,b:string){const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++){if((x[i]??0)!==(y[i]??0))return(x[i]??0)-(y[i]??0);}return 0;}
const same=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
export type GuidanceDiff={
 teachingChanged:boolean;entriesChanged:boolean;
 steps:{added:{id:string;instruction:string}[];removed:{id:string;instruction:string}[];changed:{id:string;parts:string[];before:string;after:string}[]};
 rubric:{added:{id:string;criterion:string}[];removed:{id:string;criterion:string}[];changed:{id:string;criterion:string}[]};
 compatibility:{requiredInputsAdded:string[];toolsAdded:string[];networkChanged:boolean;dataScopeChanged:boolean;outOfScopeChanged:boolean};
 impact:'none'|'wording'|'rules'|'structure';
};
/** What changes between two versions of one method: steps, rubric and what the new version needs. */
export function diffGuidance(a:Guidance,b:Guidance):GuidanceDiff{
 const A=new Map(a.steps.map(s=>[s.id,s])),B=new Map(b.steps.map(s=>[s.id,s]));
 const added=b.steps.filter(s=>!A.has(s.id)).map(s=>({id:s.id,instruction:s.instruction}));
 const removed=a.steps.filter(s=>!B.has(s.id)).map(s=>({id:s.id,instruction:s.instruction}));
 const teachingChanged=!same(a.teaching??null,b.teaching??null),entriesChanged=!same(a.entries??{},b.entries??{});
 const changed:{id:string;parts:string[];before:string;after:string}[]=[];
 for(const s of b.steps){const o=A.get(s.id);if(!o)continue;const parts:string[]=(['instruction','why','required_inputs','expected_artifact','completion_rule','transitions','failure_help','hints','example'] as const).filter(k=>!same(o[k]??null,s[k]??null));if(teachingChanged)parts.push('teaching');if(parts.length)changed.push({id:s.id,parts,before:o.instruction,after:s.instruction});}
 const RA=new Map(a.rubric.map(r=>[r.id,r])),RB=new Map(b.rubric.map(r=>[r.id,r]));
 const rubric={added:b.rubric.filter(r=>!RA.has(r.id)).map(r=>({id:r.id,criterion:r.criterion})),removed:a.rubric.filter(r=>!RB.has(r.id)).map(r=>({id:r.id,criterion:r.criterion})),
  changed:b.rubric.filter(r=>RA.has(r.id)&&!same(RA.get(r.id),r)).map(r=>({id:r.id,criterion:r.criterion}))};
 const compatibility={requiredInputsAdded:b.input_schema.required.filter(x=>!a.input_schema.required.includes(x)),toolsAdded:b.permissions.tools.filter(x=>!a.permissions.tools.includes(x)),
  networkChanged:a.permissions.network!==b.permissions.network,dataScopeChanged:a.permissions.data_scope!==b.permissions.data_scope,outOfScopeChanged:!same(a.out_of_scope,b.out_of_scope)};
 const ruleChange=teachingChanged||changed.some(c=>c.parts.some(p=>p==='completion_rule'||p==='expected_artifact'||p==='transitions'))||rubric.added.length+rubric.removed.length+rubric.changed.length>0;
 const impact=entriesChanged||added.length||removed.length||compatibility.toolsAdded.length||compatibility.requiredInputsAdded.length?'structure':ruleChange?'rules':changed.length||compatibility.outOfScopeChanged?'wording':'none';
 return{steps:{added,removed,changed},rubric,compatibility,impact,teachingChanged,entriesChanged};
}

// ——— reminders ————————————————————————————————————————————————————————————
/** Missed reminder times are not all delivered when the computer was off: at most one (the latest) goes out, the
 *  rest are recorded as skipped. */
export function catchUp(rule:ReminderRule,tz:string,nextRunAtMs:number,nowMs:number,quiet:{start:string;end:string}|null,untilMs:number|null,cap=500){
 const fires:number[]=[];let f:number|null=nextRunAtMs;
 while(f!==null&&f<=nowMs&&fires.length<cap){fires.push(f);f=nextRun(rule,tz,f,quiet,untilMs);}
 if(f!==null&&f<=nowMs)f=nextRun(rule,tz,nowMs,quiet,untilMs);
 return{deliver:fires.length?fires[fires.length-1]:null,skipped:fires.slice(0,-1),next:f};
}
const mins=(s:string)=>{const [a,b]=s.split(':').map(Number);return a*60+b;};
/** Whether an instant falls in the quiet hours of the zone, and when those quiet hours end. */
export function quietState(ms:number,tz:string,quiet:{start:string;end:string}|null):{quiet:boolean;endsAt:number|null}{
 if(!quiet)return{quiet:false,endsAt:null};
 const lt=localText(ms,tz);const m=Number(lt.slice(11,13))*60+Number(lt.slice(14,16));
 const s=mins(quiet.start),e=mins(quiet.end);
 const inside=s===e?false:s<e?m>=s&&m<e:m>=s||m<e;
 if(!inside)return{quiet:false,endsAt:null};
 const [y,mo,d]=lt.slice(0,10).split('-').map(Number);
 let end=zonedToUtc(y,mo,d,Math.floor(e/60),e%60,tz);
 if(end<=ms){const nd=new Date(Date.UTC(y,mo-1,d+1));end=zonedToUtc(nd.getUTCFullYear(),nd.getUTCMonth()+1,nd.getUTCDate(),Math.floor(e/60),e%60,tz);}
 return{quiet:true,endsAt:end};
}
/** A date (YYYY-MM-DD, end of that day in the zone) or an instant, as UTC milliseconds. */
export function untilMs(until:string|null,tz:string):number|null{
 if(!until)return null;
 if(/^\d{4}-\d{2}-\d{2}$/.test(until)){const [y,m,d]=until.split('-').map(Number);return zonedToUtc(y,m,d,23,59,tz);}
 const t=Date.parse(until);return Number.isFinite(t)?t:null;
}
