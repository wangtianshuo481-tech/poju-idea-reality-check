import {z} from 'zod';
const id=z.string().min(1).max(100).regex(/^[\w-]+$/),version=z.number().int().positive();
export const calendarDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s);
export const memoryGuidanceSchema=z.object({role:z.enum(['goal','choice','observation','next_step','temporary']),state:z.enum(['considering','confirmed','unknown','done','paused']),validFrom:z.string().datetime().optional(),expiresAt:z.string().datetime().optional(),deadline:calendarDate.optional()}).strict().refine(g=>g.role!=='temporary'||!!g.expiresAt,'临时条件必须有失效时间').refine(g=>!g.validFrom||!g.expiresAt||Date.parse(g.validFrom)<Date.parse(g.expiresAt));
export type MemoryGuidance=z.infer<typeof memoryGuidanceSchema>;
export const memorySnapshotSchema=z.object({version,text:z.string().trim().min(1).max(2000),subject:z.enum(['self','scenario','unknown']),kind:z.enum(['fact','preference','consideration','simulation','hypothesis']),active:z.boolean(),guidance:memoryGuidanceSchema.optional(),changedAt:z.string().datetime()}).strict();
export type MemorySnapshot=z.infer<typeof memorySnapshotSchema>;
export function memoryAvailable(m:{active:boolean;guidance?:MemoryGuidance},at=Date.now()){
 const g=m.guidance;return m.active&&(!g||!['done','paused'].includes(g.state)&&(!g.validFrom||Date.parse(g.validFrom)<=at)&&(!g.expiresAt||Date.parse(g.expiresAt)>at));
}
export const GUIDANCE_ROLES={goal:'目标',choice:'正在比较的选择',observation:'现实反馈',next_step:'下一步',temporary:'临时条件'};
export const GUIDANCE_STATES={considering:'仍在考虑',confirmed:'本人已确认',unknown:'仍未知',done:'本人标为完成',paused:'暂缓'};
/** writer23: a plan is either a short window (≤2 days, ≤1440 min, the original contract)
 * or a week (≤7 days, ≤10080 min). New fields are optional so older revisions project
 * and hash exactly as before. */
export const TIME_PLAN_LIMITS={window:{maxDuration:2880,maxTotal:1440},week:{maxDuration:10080,maxTotal:10080}} as const;
export const ALLOCATION_STATUS={active:'进行中',paused:'暂缓',waiting:'等待他人回复'} as const;
const minutes=z.number().int().min(0).max(10080);
export const timeAllocationSchema=z.object({selfId:id,lifecycleVersion:z.number().int().nonnegative(),minutes,deadline:calendarDate.optional(),shareDeadline:z.boolean(),spentMinutes:minutes.optional(),status:z.enum(['active','paused','waiting']).optional()}).strict();
export type TimeAllocation=z.infer<typeof timeAllocationSchema>;
export const timePlanPayloadSchema=z.object({active:z.boolean(),windowStart:z.string().datetime(),windowEnd:z.string().datetime(),timeZone:z.string().min(1).max(80).refine(s=>{try{new Intl.DateTimeFormat('en',{timeZone:s});return true;}catch{return false;}}),period:z.enum(['window','week']).optional(),totalMinutes:minutes,fixedMinutes:minutes.optional(),allocations:z.array(timeAllocationSchema).max(8)}).strict().superRefine((p,c)=>{
 const limit=TIME_PLAN_LIMITS[p.period??'window'],duration=(Date.parse(p.windowEnd)-Date.parse(p.windowStart))/60000;
 if(duration<=0||duration>limit.maxDuration||p.totalMinutes>limit.maxTotal||p.totalMinutes>duration||(p.fixedMinutes??0)+p.allocations.reduce((s,a)=>s+a.minutes,0)>p.totalMinutes||new Set(p.allocations.map(a=>a.selfId)).size!==p.allocations.length)c.addIssue({code:'custom',message:'固定安排与各项分配合计不能超过共同时间；单次时间窗最长两天，按周安排最长7天；分身不能重复'});
});
export type TimePlanPayload=z.infer<typeof timePlanPayloadSchema>;
export const timePlanRevisionSchema=z.object({version,createdAt:z.string().datetime(),payload:timePlanPayloadSchema}).strict();

/** A capacity change is proposed deterministically (no AI) and decided by the owner. */
export const CAPACITY_ACTIONS={keep:'保留',reduce:'缩减',pause:'暂缓',unchanged:'不变'} as const;
const capacityDecisionSchema=z.object({selfId:id,lifecycleVersion:z.number().int().nonnegative(),action:z.enum(['keep','reduce','pause','unchanged']),fromMinutes:minutes,toMinutes:minutes,spentMinutes:minutes,status:z.enum(['active','paused','waiting']),reason:z.string().min(1).max(200)}).strict();
const capacityWarningSchema=z.object({code:z.enum(['deadline_risk','infeasible','no_allocations','increase','unchanged_total']),selfId:id.optional(),text:z.string().min(1).max(200)}).strict();
export const capacityProposalSchema=z.object({baseVersion:version,fromTotal:minutes,toTotal:minutes,order:z.array(id).max(8),decisions:z.array(capacityDecisionSchema).max(8),warnings:z.array(capacityWarningSchema).max(16),feasible:z.boolean()}).strict();
export type CapacityProposal=z.infer<typeof capacityProposalSchema>;
export const capacityChangeSchema=capacityProposalSchema.extend({id:z.string().min(8).max(100).regex(/^[\w-]+$/),proposalHash:z.string().regex(/^[a-f0-9]{64}$/),status:z.enum(['adopted','rejected']),decidedAt:z.string().datetime(),resultVersion:version.optional()}).strict().refine(c=>(c.status==='adopted')===(c.resultVersion!==undefined)&&(c.status!=='adopted'||c.feasible));
export type CapacityChange=z.infer<typeof capacityChangeSchema>;

export const timePlanSchema=z.object({id:z.literal('shared-time-plan'),version,createdAt:z.string().datetime(),updatedAt:z.string().datetime(),revisions:z.array(timePlanRevisionSchema).min(1).max(64),changeSets:z.array(capacityChangeSchema).max(64).optional()}).strict().refine(p=>p.revisions.at(-1)?.version===p.version&&p.revisions.every((r,i)=>r.version===i+1&&(!i||r.createdAt>=p.revisions[i-1].createdAt))&&p.createdAt===p.revisions[0].createdAt&&p.updatedAt===p.revisions.at(-1)?.createdAt&&(p.changeSets??[]).every(c=>c.baseVersion<=p.version&&(c.resultVersion===undefined||c.resultVersion===c.baseVersion+1&&c.resultVersion<=p.version)));
export type TimePlan=z.infer<typeof timePlanSchema>;

/** Owner-chosen priority first, then nearer deadline, then the saved order. */
export function defaultCapacityOrder(payload:TimePlanPayload,order:readonly string[]=[]):string[]{
 const active=payload.allocations.map((a,i)=>({a,i})).filter(x=>(x.a.status??'active')==='active');
 const chosen=order.filter((v,i)=>order.indexOf(v)===i&&active.some(x=>x.a.selfId===v));
 const rest=active.filter(x=>!chosen.includes(x.a.selfId)).sort((x,y)=>(x.a.deadline??'9999-12-31').localeCompare(y.a.deadline??'9999-12-31')||x.i-y.i).map(x=>x.a.selfId);
 return [...chosen,...rest];
}
/** Deterministic proposal. Spent time is never reclaimed, no goal is cancelled, deadlines
 * are not moved and paused work is not pushed to "tomorrow". */
export function proposeCapacityChange(payload:TimePlanPayload,baseVersion:number,toTotal:number,order:readonly string[]=[]):CapacityProposal{
 const ordered=defaultCapacityOrder(payload,order),warnings:CapacityProposal['warnings']=[];
 const others=payload.allocations.filter(a=>(a.status??'active')!=='active'),active=ordered.map(id=>payload.allocations.find(a=>a.selfId===id)!);
 const spent=(a:TimeAllocation)=>a.spentMinutes??0,reservedOthers=others.reduce((n,a)=>n+a.minutes,0),fixed=payload.fixedMinutes??0;
 let left=toTotal-fixed-reservedOthers-active.reduce((n,a)=>n+spent(a),0);const feasible=left>=0;
 if(!payload.allocations.length)warnings.push({code:'no_allocations',text:'没有分配给分身的时间，只更新总容量。'});
 if(toTotal===payload.totalMinutes)warnings.push({code:'unchanged_total',text:'总容量没有变化；以下只按当前优先级核对。'});
 if(toTotal>payload.totalMinutes)warnings.push({code:'increase',text:'容量增加；新增时间不会自动分给任何事项，可以之后手动分配。'});
 if(!feasible)warnings.push({code:'infeasible',text:`新容量${toTotal}分钟少于已完成耗时、固定安排和暂缓/等待中预留的合计${toTotal-left}分钟；不能按此容量保留现有安排。可以换一个容量，或手动调整后保存。`});
 const decisions:CapacityProposal['decisions']=[];
 for(const a of active){
  const need=Math.max(0,a.minutes-spent(a)),grant=feasible?Math.min(need,left):0;left-=grant;
  const action=need===0||grant===need?'keep':grant===0?'pause':'reduce',to=spent(a)+grant;
  const reason=need===0?'已完成耗时达到原分配，不再预留新时间。':action==='keep'?`剩余${need}分钟可以完整保留。`:action==='reduce'?`剩余需求${need}分钟，新容量只够安排${grant}分钟。`:feasible?`按优先级，前面的事项已用完新容量；这项暂缓，不顺延到明天，也不取消。`:'新容量不足以覆盖已完成耗时，无法再安排。';
  decisions.push({selfId:a.selfId,lifecycleVersion:a.lifecycleVersion,action,fromMinutes:a.minutes,toMinutes:Math.min(10080,to),spentMinutes:spent(a),status:action==='pause'?'paused':'active',reason});
  if(a.deadline&&(action==='reduce'||action==='pause'))warnings.push({code:'deadline_risk',selfId:a.selfId,text:`截止日${a.deadline}不变；这项被${CAPACITY_ACTIONS[action]}，可能来不及，需要你决定是否另作安排。`});
 }
 for(const a of others)decisions.push({selfId:a.selfId,lifecycleVersion:a.lifecycleVersion,action:'unchanged',fromMinutes:a.minutes,toMinutes:a.minutes,spentMinutes:spent(a),status:a.status??'active',reason:a.status==='waiting'?'等待他人回复，保留原预留，不改动。':'已暂缓，保留原记录，不改动。'});
 return{baseVersion,fromTotal:payload.totalMinutes,toTotal,order:ordered,decisions,warnings:warnings.slice(0,16),feasible};
}
/** The payload an adopted proposal produces; validated again by the caller. */
export function applyCapacityProposal(payload:TimePlanPayload,proposal:CapacityProposal):TimePlanPayload{
 return{...payload,totalMinutes:proposal.toTotal,allocations:payload.allocations.map(a=>{const d=proposal.decisions.find(x=>x.selfId===a.selfId);if(!d||d.action==='unchanged')return a;return{...a,minutes:d.toMinutes,...(d.action==='pause'?{status:'paused' as const}:{})};})};
}

export const timeBudgetContextSchema=z.object({id:z.literal('shared-time-plan'),version,selfId:id,lifecycleVersion:z.number().int().nonnegative(),windowStart:z.string().datetime(),windowEnd:z.string().datetime(),timeZone:z.string(),period:z.enum(['window','week']).optional(),totalMinutes:minutes,fixedMinutes:minutes.optional(),ownMinutes:minutes,ownSpentMinutes:minutes.optional(),ownStatus:z.enum(['active','paused','waiting']).optional(),ownDeadline:calendarDate.optional(),reservedOtherMinutes:minutes,sharedDeadlines:z.array(calendarDate).max(8)}).strict().refine(b=>(b.fixedMinutes??0)+b.ownMinutes+b.reservedOtherMinutes<=b.totalMinutes);
export type TimeBudgetContext=z.infer<typeof timeBudgetContextSchema>;
export function projectTimeBudget(plan:TimePlan|null|undefined,self:{id:string;lifecycleVersion?:number;paused?:boolean;trashedAt?:string},at=Date.now()):TimeBudgetContext|null{
 const p=plan?.revisions.at(-1)?.payload;if(!plan||!p||!p.active||self.paused||self.trashedAt||at<Date.parse(p.windowStart)||at>=Date.parse(p.windowEnd))return null;
 const own=p.allocations.find(a=>a.selfId===self.id&&a.lifecycleVersion===(self.lifecycleVersion??0));if(!own)return null;
 // Optional fields appear only when saved, so writer22-era revisions hash identically.
 return{id:plan.id,version:plan.version,selfId:self.id,lifecycleVersion:self.lifecycleVersion??0,windowStart:p.windowStart,windowEnd:p.windowEnd,timeZone:p.timeZone,...(p.period?{period:p.period}:{}),totalMinutes:p.totalMinutes,...(p.fixedMinutes!==undefined?{fixedMinutes:p.fixedMinutes}:{}),ownMinutes:own.minutes,...(own.spentMinutes!==undefined?{ownSpentMinutes:own.spentMinutes}:{}),...(own.status?{ownStatus:own.status}:{}),...(own.deadline?{ownDeadline:own.deadline}:{}),reservedOtherMinutes:p.allocations.filter(a=>a!==own).reduce((n,a)=>n+a.minutes,0),sharedDeadlines:[...new Set(p.allocations.filter(a=>a.shareDeadline&&a.deadline).map(a=>a.deadline!))]};
}
/** Expiration changes current time availability; revoking access to another
 * domain's shared dates also blocks old dependent replies from reuse. */
export function timeSharingAllowed(plan:TimePlan|null|undefined,run:{selfId:string;contextReceipt?:{timeBudget?:{version:number;lifecycleVersion:number}}}){
 const ref=run.contextReceipt?.timeBudget;if(!ref)return true;const old=plan?.revisions.find(r=>r.version===ref.version)?.payload,current=plan?.revisions.at(-1)?.payload,own=current?.allocations.find(a=>a.selfId===run.selfId);
 if(!old||!current?.active||!own||own.lifecycleVersion!==ref.lifecycleVersion)return false;
 const visible=new Set(current.allocations.filter(a=>a.selfId!==run.selfId&&a.shareDeadline&&a.deadline).map(a=>a.deadline));return old.allocations.filter(a=>a.selfId!==run.selfId&&a.shareDeadline&&a.deadline).every(a=>visible.has(a.deadline));
}

/** Goal change set (writer23, unreleased): after new information, the owner decides per goal
 * of ONE self whether to keep, revise, merge, replace, pause or cancel it. The server only
 * previews the deterministic effect; nothing is applied until the owner adopts it. */
export const GOAL_CHANGE_ACTIONS={keep:'保留',revise:'修订',merge:'合并到另一目标',replace:'替换为新目标',pause:'暂缓',cancel:'取消'} as const;
export type GoalChangeAction=keyof typeof GOAL_CHANGE_ACTIONS;
const goalText=z.string().trim().min(1).max(2000);
export const goalChangeItemSchema=z.object({memoryId:id,baseVersion:version,action:z.enum(['keep','revise','merge','replace','pause','cancel']),reason:z.string().trim().min(1).max(300),text:goalText.optional(),guidance:memoryGuidanceSchema.optional(),mergeInto:id.optional()}).strict().superRefine((x,c)=>{
 const bad=(message:string)=>c.addIssue({code:'custom',message});
 if(x.action==='revise'&&x.text===undefined&&x.guidance===undefined)bad('修订需要新的文字或状态');
 if(x.action==='replace'&&(x.text===undefined||x.guidance===undefined))bad('替换需要新目标的文字和性质');
 if(x.action==='merge'&&(!x.mergeInto||x.mergeInto===x.memoryId))bad('合并需要选择另一个目标');
 if(x.action!=='merge'&&x.mergeInto!==undefined)bad('只有合并可以指定另一个目标');
 if((x.action==='keep'||x.action==='pause'||x.action==='cancel')&&(x.text!==undefined||x.guidance!==undefined))bad('保留、暂缓和取消不改写文字');
});
export type GoalChangeItem=z.infer<typeof goalChangeItemSchema>;
export const goalSnapshotSchema=z.object({memoryId:id,version:z.number().int().nonnegative(),text:z.string().max(2000),active:z.boolean(),guidance:memoryGuidanceSchema.optional(),created:z.boolean().optional()}).strict();
export type GoalSnapshot=z.infer<typeof goalSnapshotSchema>;
const goalWarningSchema=z.object({code:z.enum(['deadline_changed','time_plan_allocation','affected_replies','affected_manuscripts','no_change','confirmed_by_owner']),memoryId:id.optional(),text:z.string().min(1).max(240)}).strict();
// Kept drafts that are usable now but become "仅供回看" once the change is saved (their text is never changed).
const affectedManuscriptSchema=z.object({manuscriptId:id,title:z.string().min(1).max(120)}).strict();
export const goalChangePreviewSchema=z.object({selfId:id,triggerEventId:id,triggerHash:z.string().regex(/^[a-f0-9]{64}$/),items:z.array(goalChangeItemSchema).min(1).max(16),before:z.array(goalSnapshotSchema).max(32),after:z.array(goalSnapshotSchema).max(32),warnings:z.array(goalWarningSchema).max(40),affectedReplies:z.number().int().nonnegative().max(4000),affectedManuscripts:z.array(affectedManuscriptSchema).min(1).max(20).optional()}).strict();
export type GoalChangePreview=z.infer<typeof goalChangePreviewSchema>;
export const goalChangeSchema=goalChangePreviewSchema.extend({id,proposalHash:z.string().regex(/^[a-f0-9]{64}$/),status:z.enum(['adopted','rejected']),decidedAt:z.string().datetime(),createdAt:z.string().datetime(),createdMemoryIds:z.array(id).max(16).optional()}).strict().refine(c=>{const replaces=c.items.filter(i=>i.action==='replace').length;return c.status==='adopted'?(c.createdMemoryIds??[]).length===replaces:c.createdMemoryIds===undefined;});
export type GoalChange=z.infer<typeof goalChangeSchema>;
/** Subject and kind follow the guidance state, exactly as the goal form does. */
export function guidanceMeaning(g:MemoryGuidance):{subject:'self'|'unknown';kind:'fact'|'preference'|'consideration'|'hypothesis'}{
 return{subject:g.state==='unknown'?'unknown':'self',kind:g.state==='unknown'?'hypothesis':g.state==='considering'?'consideration':g.role==='observation'?'fact':g.role==='goal'?'preference':'consideration'};
}