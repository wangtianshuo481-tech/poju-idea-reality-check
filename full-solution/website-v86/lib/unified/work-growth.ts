// Evidence of revision, never an inferred learning score. No I/O or model.
import {z} from 'zod';
import {canonical} from './skill-schema';
export const practiceFromSchema=z.object({format:z.literal('poju-practice/v1'),planId:z.string().regex(/^[\w-]{1,100}$/),stepId:z.string().regex(/^[\w-]{1,100}$/),attemptId:z.string().regex(/^[\w-]{1,100}$/),attemptN:z.number().int().positive(),feedbackId:z.string().regex(/^[\w-]{1,100}$/),context:z.string().min(8).max(1000),difference:z.string().min(16).max(1000),at:z.string().datetime(),restored:z.boolean().optional()}).strict();
export type PracticeFrom=z.infer<typeof practiceFromSchema>;
export function assessmentBasis(step:any){return canonical({instruction:step.instruction,doneWhen:step.doneWhen,artifact:step.artifact,rule:step.rule,ref:step.ref,rubric:step.rubric??[]});}
const feedbackKey=(f:any)=>canonical([f.criterion,f.location??null,f.at??null]);
export const supportedWork=(a:any)=>!!(a?.aiDrafted||a?.forcedAiDrafted||a?.teachingEvidence?.status==='supported'||a?.teachingEvidence?.status==='ai_drafted'||a?.teachingEvidence?.hintsRequested||a?.teachingEvidence?.exampleRequested||a?.teachingEvidence?.aiRequested);
const own=(a:any)=>!supportedWork(a);
export function revisionComparison(step:any,before:any,after:any){
 const supported=['required_fields','number_range','table_format','table_reconcile'].includes(step.rule?.type)&&!(before?.facts?.length||after?.facts?.length);
 const basis=before&&after&&(before.assessmentBasis&&after.assessmentBasis?before.assessmentBasis===after.assessmentBasis:before.rulesVersion&&before.rulesVersion===after.rulesVersion&&!before.rulesVersion.startsWith('plan-step:'));
 const comparable=!!(supported&&basis&&!before?.restoredGrowth&&!after?.restoredGrowth),first=(before?.feedback??[]).find((f:any)=>f.by==='machine_rule'),last=(after?.feedback??[]).find((f:any)=>f.by==='machine_rule');
 const rows=comparable&&first&&last?(first.findings??[]).map((f:any)=>({...f,status:(last.findings??[]).some((x:any)=>feedbackKey(x)===feedbackKey(f))?'still_reported':'not_reported'})):[];
 const keys=[...new Set([...Object.keys(before?.fields??{}),...Object.keys(after?.fields??{})])];
 return{comparable:!!(comparable&&first&&last),rows,fields:keys.map(key=>({key,before:before?.fields?.[key]??'',after:after?.fields?.[key]??'',changed:(before?.fields?.[key]??'')!==(after?.fields?.[key]??'')})),beforeOwn:!!before&&own(before),afterOwn:!!after&&own(after),changed:keys.filter(k=>(before?.fields?.[k]??'')!==(after?.fields?.[k]??'')).length};
}
export const GROWTH_LABELS={machine_rule:'程序检查',model_review:'模型判断',human:'人工记录'} as const;
