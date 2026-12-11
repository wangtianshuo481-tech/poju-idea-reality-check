import {z} from 'zod';
const text=(max:number,min=0)=>z.string().trim().min(min).max(max),id=z.string().regex(/^[\w-]{1,100}$/);
export const MARKET_SCENARIOS={study:'升学与申请',research:'研究与写作',project:'职业与个人项目'} as const;
export const MARKET_BLOCKERS={clarity:'方向还不清楚',materials:'资料还不齐全',quality:'结果不够好',cost:'担心使用费用',time:'时间不够',other:'其他阻碍'} as const;
export const MARKET_READINESS={ready:'资料已经准备好',partial:'只有部分资料',missing:'还没有准备资料'} as const;
export const MARKET_TIMEFRAMES={soon:'近期就要开始',month:'一个月内考虑',exploring:'先了解能做什么'} as const;
export const MARKET_BUDGETS={undecided:'暂未决定预算',free:'希望先免费体验',paidReview:'愿意了解收费方案'} as const;
export const MARKET_STATES={recorded:'已登记意向',preparing:'正在准备体验',tried:'本人记录已尝试',closed:'已结束意向'} as const;
export const marketState=z.enum(['recorded','preparing','tried','closed']);
export const marketInputSchema=z.object({scenario:z.enum(['study','research','project']),goal:text(800,8),deliverable:text(800,8),blocker:z.enum(['clarity','materials','quality','cost','time','other']),readiness:z.enum(['ready','partial','missing']),timeframe:z.enum(['soon','month','exploring']),budget:z.enum(['undecided','free','paidReview']),consent:z.literal(true)}).strict();
export const marketInterestSchema=marketInputSchema.extend({scope:z.enum(['self','demo']),state:marketState,sequence:z.number().int().nonnegative(),planId:id.nullable(),consentedAt:z.string().datetime(),restored:z.boolean()}).strict().superRefine((d,c)=>{if(d.restored&&d.state!=='closed')c.addIssue({code:z.ZodIssueCode.custom,message:'Restored interests must be closed.'});});
export const marketEventSchema=z.object({interestId:id,sequence:z.number().int().positive(),type:z.enum(['status','start']),planId:id.nullable(),from:marketState,state:marketState,note:text(2000,8),at:z.string().datetime(),restored:z.boolean()}).strict().superRefine((d,c)=>{if(d.type==='status'&&d.from===d.state)c.addIssue({code:z.ZodIssueCode.custom,message:'State must change.'});if(d.type==='start'?(d.state!=='preparing'||!d.planId):d.planId!==null)c.addIssue({code:z.ZodIssueCode.custom,message:'Invalid task link.'});});
export type MarketInput=z.infer<typeof marketInputSchema>;export type MarketInterest=z.infer<typeof marketInterestSchema>;export type MarketEvent=z.infer<typeof marketEventSchema>;
/** Deterministic preparation advice. It does not invoke a model, assess admission prospects, or quote a price. */
export function marketGuidance(d:Pick<MarketInput,'scenario'|'blocker'|'readiness'>){
 const primary=d.readiness==='missing'?{href:'#/settings/data',label:'我的资料'}:d.blocker==='cost'?{href:'#/settings/usage',label:'用量与预算'}:d.blocker==='clarity'?{href:'#/explore',label:'帮我探索'}:d.scenario==='study'?{href:'#/library',label:'Skill 库'}:{href:'#/act',label:'带我完成'};
 return {primary,preparation:[d.readiness==='missing'?'先准备一份与你的目标相关、允许使用的资料。':d.readiness==='partial'?'先列出已有资料与仍然缺少的条件。':'选定这次任务实际要用的资料与范围。',d.scenario==='study'?'写清申请对象、官方要求与仍待核实的问题。':d.scenario==='research'?'写清原始材料、预期读者与需要人工核实的结论。':'写清目标、时间限制与可以判断完成的交付物。','先确定一个能观察的完成标准，再进入实际任务。']};
}
