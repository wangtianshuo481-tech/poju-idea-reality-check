import {z} from 'zod';

/**
 * Conditional experience loop (batch 3):
 * owner feedback on an exact result version (A) -> owner-written conditional experience (E)
 * -> per-condition check in a different task (B) -> explicit adoption / no change / exclusion
 * -> later feedback narrows, withdraws or repairs. Nothing here is applied automatically.
 */
const id=z.string().uuid(),hash=z.string().regex(/^[a-f0-9]{64}$/),timestamp=z.string().datetime(),positive=z.number().int().positive();
const line=(max:number)=>z.string().trim().min(1).max(max);
const optionalText=(max:number)=>z.string().trim().max(max);

export const FEEDBACK_ORIGINS={owner_report:'本人转述实际发生的事',external_receipt:'外部回执（本人粘贴的原文）',simulation:'模拟或设想，不是现实结果'} as const;
export const FEEDBACK_OUTCOMES={helped:'有帮助',failed:'没有帮助或失败',mixed:'有好有坏',unknown:'还不知道结果'} as const;
export const CONDITION_VERDICTS={met:'满足',not_met:'不满足',unknown:'未知'} as const;
export const APPLICATION_OUTCOMES={helped:'有帮助',no_help:'没有帮助',wrong_transfer:'用错了（不该迁移）',harmful:'有负作用'} as const;

export const feedbackVersionSchema=z.object({version:positive,text:line(2000),origin:z.enum(['owner_report','external_receipt','simulation']),outcome:z.enum(['helped','failed','mixed','unknown']),occurredOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),createdAt:timestamp}).strict();
/** One independent report about one exact result version. Corrections add versions, never extra samples. */
export const experienceFeedbackSchema=z.object({id,taskId:id,artifactId:id,revisionId:id,contentHash:hash,version:positive,versions:z.array(feedbackVersionSchema).min(1).max(16),createdAt:timestamp,updatedAt:timestamp}).strict().superRefine((f,c)=>{
 if(f.versions.some((v,i)=>v.version!==i+1)||f.version!==f.versions.length||f.createdAt!==f.versions[0].createdAt)c.addIssue({code:'custom',message:'反馈更正版本不连续'});
});

export const experienceConditionSchema=z.object({id:z.string().regex(/^c[1-9]\d?$/),kind:z.enum(['required','counter']),text:line(300)}).strict();
export const experienceFieldsSchema=z.object({
 title:line(80),
 context:line(1000),
 approach:line(1500),
 interpretation:line(1000),
 helped:optionalText(800),
 failed:optionalText(800),
 limits:line(800),
 conditions:z.array(experienceConditionSchema).min(1).max(8),
 unknowns:z.array(line(300)).max(6),
 counterexamples:z.array(line(300)).max(6),
}).strict().superRefine((e,c)=>{
 if(new Set(e.conditions.map(x=>x.id)).size!==e.conditions.length)c.addIssue({code:'custom',message:'条件编号重复'});
 if(!e.conditions.some(x=>x.kind==='required'))c.addIssue({code:'custom',message:'至少写一条必要条件'});
});
export const experienceBasisSchema=z.object({feedbackId:id,feedbackVersion:positive}).strict();
export const experienceRevisionSchema=z.object({version:positive,fields:experienceFieldsSchema,basis:z.array(experienceBasisSchema).min(1).max(8),simulated:z.boolean(),reason:optionalText(500),createdAt:timestamp}).strict();
export const experienceStatusEntrySchema=z.object({status:z.enum(['candidate','active','rejected','withdrawn']),reason:optionalText(500),at:timestamp}).strict();
export const experienceSchema=z.object({id,sourceTaskId:id,version:positive,status:z.enum(['candidate','active','rejected','withdrawn']),revisions:z.array(experienceRevisionSchema).min(1).max(32),statusHistory:z.array(experienceStatusEntrySchema).min(1).max(32),createdAt:timestamp,updatedAt:timestamp}).strict().superRefine((e,c)=>{
 if(e.revisions.some((r,i)=>r.version!==i+1)||e.version!==e.revisions.length)c.addIssue({code:'custom',message:'经验版本不连续'});
 if(e.statusHistory.at(-1)!.status!==e.status||e.statusHistory[0].status!=='candidate')c.addIssue({code:'custom',message:'经验状态记录不一致'});
 // Withdrawal is final: a withdrawn experience is never reopened (restore must not revive it).
 const w=e.statusHistory.findIndex(s=>s.status==='withdrawn');if(w>=0&&w!==e.statusHistory.length-1)c.addIssue({code:'custom',message:'已撤回的经验不能重新启用'});
});

/** Evidence quoted from B itself: an owner message or a material saved in B. */
export const conditionEvidenceSchema=z.object({kind:z.enum(['message','material']),sourceId:id,start:z.number().int().nonnegative().max(4000),end:z.number().int().positive().max(4000),quoteHash:hash}).strict().refine(e=>e.end>e.start&&e.end-e.start<=400);
export const conditionJudgementSchema=z.object({conditionId:z.string().regex(/^c[1-9]\d?$/),verdict:z.enum(['met','not_met','unknown']),evidence:conditionEvidenceSchema.optional(),note:optionalText(300).optional()}).strict().refine(j=>j.verdict==='unknown'?j.evidence===undefined:j.evidence!==undefined);
export const applicationCheckSchema=z.object({number:positive,experienceVersion:positive,judgements:z.array(conditionJudgementSchema).min(1).max(8),result:z.enum(['applicable','pending','excluded']),checkedAt:timestamp}).strict();
export const applicationTargetSchema=z.object({artifactId:id,revisionId:id,start:z.number().int().nonnegative().max(12000),end:z.number().int().positive().max(12000),selectionHash:hash}).strict().refine(t=>t.end>t.start&&t.end-t.start<=3000);
export const applicationDecisionSchema=z.object({decision:z.enum(['adopted','no_change','excluded']),checkNumber:positive,reason:line(500),target:applicationTargetSchema.optional(),at:timestamp}).strict().refine(d=>d.decision==='adopted'||d.target===undefined);
export const applicationOutcomeSchema=z.object({verdict:z.enum(['helped','no_help','wrong_transfer','harmful']),text:line(1000),at:timestamp}).strict();
export const applicationRepairSchema=z.object({experienceVersion:positive,experienceStatus:z.enum(['active','withdrawn','rejected','candidate']),action:z.enum(['kept','rechecked','excluded']),note:optionalText(500),at:timestamp}).strict();
/** B can also be one conversation with one avatar (Self + topic; 'legacy' is the conversation without a topic). */
const ident=z.string().min(1).max(100).regex(/^[\w-]+$/);
export const chatScopeSchema=z.object({selfId:ident,topicId:ident}).strict();
export const experienceApplicationSchema=z.object({id,experienceId:id,taskId:id.optional(),chat:chatScopeSchema.optional(),version:positive,checks:z.array(applicationCheckSchema).min(1).max(16),decisions:z.array(applicationDecisionSchema).max(16),outcomes:z.array(applicationOutcomeSchema).max(16),repairs:z.array(applicationRepairSchema).max(16),createdAt:timestamp,updatedAt:timestamp}).strict().superRefine((a,c)=>{
 if((a.taskId===undefined)===(a.chat===undefined))c.addIssue({code:'custom',message:'适用记录必须且只能属于一项任务或一段分身对话'});
 if(a.checks.some((x,i)=>x.number!==i+1))c.addIssue({code:'custom',message:'适用核对编号不连续'});
 for(const d of a.decisions){const check=a.checks.find(x=>x.number===d.checkNumber);if(!check||d.decision==='adopted'&&check.result!=='applicable')c.addIssue({code:'custom',message:'采用记录与核对结果不一致'});}
});

/** What a task message records when experiences were actually supplied to the model. */
export const experienceRefSchema=z.object({experienceId:id,experienceVersion:positive,applicationId:id,checkNumber:positive}).strict();

export type ExperienceFeedback=z.infer<typeof experienceFeedbackSchema>;
export type ExperienceFields=z.infer<typeof experienceFieldsSchema>;
export type Experience=z.infer<typeof experienceSchema>;
export type ExperienceApplication=z.infer<typeof experienceApplicationSchema>;
export type ConditionJudgement=z.infer<typeof conditionJudgementSchema>;
export type ExperienceRef=z.infer<typeof experienceRefSchema>;
export type ChatScope=z.infer<typeof chatScopeSchema>;
/** Same B? Used to keep one application per (experience, B) and to count adoptions per B. */
export const scopeKey=(a:{taskId?:string;chat?:ChatScope}):string=>a.taskId?'task:'+a.taskId:'chat:'+a.chat!.selfId+':'+a.chat!.topicId;
export const MAX_ADOPTED_PER_TASK=3;

export type ApplicationState='unchecked'|'applicable'|'pending'|'excluded'|'adopted'|'no_change'|'needs_recheck'|'withdrawn'|'evidence_missing';
export const APPLICATION_STATE_TEXT:Record<ApplicationState,string>={unchecked:'尚未核对',applicable:'适用，等你决定是否采用',pending:'有条件未知，待核',excluded:'不适用，已排除',adopted:'已采用，之后的回复会参考',no_change:'适用，但你决定无需改动',needs_recheck:'经验已有新版，需要重新核对；在此之前不再提供给AI',withdrawn:'经验已撤回，不再提供给AI',evidence_missing:'当初的依据已无法核对，待重新核对'};

/** Deterministic: counter-condition met or required not met excludes; any unknown is pending. */
export function checkResult(fields:ExperienceFields,judgements:ConditionJudgement[]):'applicable'|'pending'|'excluded'{
 const byId=new Map(judgements.map(j=>[j.conditionId,j]));let unknown=false;
 for(const cond of fields.conditions){const j=byId.get(cond.id);if(!j||j.verdict==='unknown'){unknown=true;continue;}
  if(cond.kind==='required'&&j.verdict==='not_met')return'excluded';if(cond.kind==='counter'&&j.verdict==='met')return'excluded';}
 return unknown?'pending':'applicable';
}
