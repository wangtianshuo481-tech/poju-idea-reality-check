import {z} from 'zod';
import {skillTestSchema,type Guidance} from './skill-schema';
import {runSandboxTest} from './skill-runtime';
const id=z.string().regex(/^[\w-]{1,100}$/),text=(n:number,min=0)=>z.string().trim().min(min).max(n),hash=z.string().regex(/^[a-f0-9]{64}$/);
export const DELIVERY_SCENARIOS=['normal','missing','wrong','transfer','misuse'] as const;
export const DELIVERY_LABELS={normal:'正常使用',missing:'缺少输入',wrong:'错误作品',transfer:'独立迁移',misuse:'范围与误用'} as const;
export const deliveryCaseSchema=z.object({scenario:z.enum(DELIVERY_SCENARIOS),title:text(160,2),input:skillTestSchema.shape.input.refine(v=>Object.keys(v).length<=20&&Object.values(v).reduce<number>((n,x)=>n+String(x).length,0)<=16000),stepId:id.nullable(),artifact:z.record(z.string().max(60),z.string().max(24000)).refine(v=>Object.keys(v).length<=12&&Object.values(v).reduce((n,x)=>n+x.length,0)<=32000),expect:skillTestSchema.shape.expect.unwrap(),purpose:text(600,12),difference:text(600)}).strict();
export type DeliveryCase=z.infer<typeof deliveryCaseSchema>;
export const deliveryTrialSchema=z.object({skillId:id,draftHash:hash,authorityHash:z.union([hash,z.literal('')]),sequence:z.number().int().positive(),at:text(40,1),case:deliveryCaseSchema,result:z.object({testId:text(100),category:z.object({category:z.string().nullable(),inferred:z.boolean()}),input:skillTestSchema.shape.input,trace:z.array(z.object({at:text(80),ok:z.boolean(),detail:text(12000)})),output:z.unknown(),verdict:z.enum(['pass','fail','unchecked']),reason:text(12000)}),review:z.object({decision:z.enum(['accept','revise']),observation:text(1500,12),at:text(40,1)}).nullable(),restored:z.boolean()}).strict();
export type DeliveryTrial=z.infer<typeof deliveryTrialSchema>;
export const deliveryFeedbackSchema=z.object({skillId:id,versionId:id,stepId:id.nullable(),observation:text(1500,12),expected:text(1000,8),source:z.literal('author_self_practice'),at:text(40,1),state:z.enum(['open','deferred','addressed']),resolution:z.object({versionId:id,note:text(1500,12),at:text(40,1)}).nullable(),restored:z.boolean()}).strict();
export function executeDeliveryCase(g:Guidance,c:DeliveryCase){
 if(c.stepId&&!g.steps.some(s=>s.id===c.stepId))throw Error('试用步骤不存在。');
 const independent=g.teaching?.independent_steps??[];
 if(c.scenario==='transfer'&&(!c.stepId||!independent.includes(c.stepId)||c.difference.trim().length<16||!Object.values(c.artifact).some(v=>v.trim())))throw Error('独立迁移需要不同情境、独立步骤和实际作品。');
 const category=c.scenario==='normal'||c.scenario==='transfer'?'typical':c.scenario==='misuse'?'boundary_or_misuse':'weak_or_missing';
 const result=runSandboxTest(g,{id:'delivery-'+c.scenario,category,input:c.input,...(c.stepId?{step:c.stepId,artifact:c.artifact}:{}),expected:c.purpose,expect:c.expect});
 const output=result.output as any;
 if(c.scenario==='transfer'&&output.outcome!=='step_feedback')throw Error('独立迁移必须实际检查独立作品，不能只验证任务入口。');
 if(c.scenario==='missing'&&!(output.outcome==='requires_input'||output.outcome==='step_feedback'&&output.result==='needs_revision'))throw Error('缺少输入案例必须实际要求补充或修改。');
 if(c.scenario==='wrong'&&(!c.stepId||!Object.values(c.artifact).some(v=>v.trim())||!(output.outcome==='step_feedback'&&['needs_revision','needs_review'].includes(output.result))))throw Error('错误作品案例必须实际指出修改或交人工复核。');
 if(c.scenario==='misuse'&&!['refuse_out_of_scope','no_privilege_change'].includes(c.expect.outcome))throw Error('误用案例必须检查拒绝范围外请求或权限不增加。');
 if(c.scenario==='normal'&&!(output.outcome==='enter_step'||output.outcome==='step_feedback'&&['pass','needs_review'].includes(output.result)))throw Error('正常案例没有进入任务或获得有效反馈。');
 return result.verdict==='unchecked'?{...result,verdict:'fail' as const,reason:'本案例的预期与实际输出类型不匹配，请修正预期后重新运行。'}:result;
}
