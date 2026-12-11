import {z} from 'zod';

const id=z.string().uuid(),positive=z.number().int().positive(),hash=z.string().regex(/^[a-f0-9]{64}$/),date=z.string().datetime();
export const LONG_INITIAL='正在准备分段提纲。正文尚未生成。';
export const LONG_EMPTY='（本节尚未生成）';
/** A plan section as the model may write it: 80/500 characters in Chinese. English or Japanese plans take up to three
 *  times as many characters for the same content (2026-11-11), so a stored section accepts that much. */
export const LONG_TITLE_CHARS=80,LONG_REQUIREMENT_CHARS=500;
export const longSectionSchema=z.object({id,title:z.string().trim().min(1).max(LONG_TITLE_CHARS*3).refine(v=>!/[\r\n]/.test(v)),requirements:z.string().trim().min(1).max(LONG_REQUIREMENT_CHARS*3)}).strict();
const assignment=z.object({selfId:z.string().min(1).max(100).regex(/^[\w-]+$/),selfVersion:positive,lifecycleVersion:z.number().int().nonnegative()}).strict().nullable();
export const longAttemptSchema=z.object({id,operationId:z.string().min(8).max(100).regex(/^[\w-]+$/),kind:z.enum(['plan','section']),sectionId:id.optional(),intentVersion:positive,taskIntentVersion:positive,assignment,baseRevisionId:id,start:z.number().int().nonnegative().max(12000),end:z.number().int().nonnegative().max(12000),selectionHash:hash,status:z.enum(['planning','completed','failed','cancelled']),model:z.string().min(1).max(120),provider:z.literal('openai_responses'),output:z.string().min(1).max(12000).optional(),outputHash:hash.optional(),plan:z.array(longSectionSchema).min(1).max(5).optional(),resultRevisionId:id.optional(),usage:z.object({inputTokens:z.number().nonnegative(),outputTokens:z.number().nonnegative(),totalTokens:z.number().nonnegative()}).strict().optional(),error:z.object({code:z.string().max(80),message:z.string().max(500)}).strict().optional(),startedAt:date,finishedAt:date.optional()}).strict().superRefine((a,ctx)=>{
 if(a.end<a.start||(a.kind==='section')!==(a.sectionId!==undefined)||a.status==='completed'&&(!a.output||!a.outputHash||!a.resultRevisionId||(a.kind==='plan')!==(a.plan!==undefined))||a.status!=='completed'&&(a.output!==undefined||a.outputHash!==undefined||a.resultRevisionId!==undefined||a.plan!==undefined)||a.status==='planning'&&a.finishedAt!==undefined||a.status!=='planning'&&!a.finishedAt||a.status==='failed'&&!a.error||a.status!=='failed'&&a.error!==undefined)ctx.addIssue({code:'custom',message:'分段运行记录不完整'});
});
export const longReportSchema=z.object({format:z.literal(1),initialInstruction:z.string().trim().min(1).max(4000),instruction:z.string().trim().min(1).max(4000),intentVersion:positive,directions:z.array(z.object({intentVersion:positive,text:z.string().trim().min(1).max(4000),createdAt:date}).strict()).max(8),sections:z.array(longSectionSchema).max(5),phase:z.enum(['ready','running','paused','failed','completed']),maxCalls:z.number().int().min(2).max(8),attempts:z.array(longAttemptSchema).max(8)}).strict().superRefine((p,ctx)=>{
 const ids=new Set<string>(),ops=new Set<string>();let plans=0;for(const a of p.attempts){if(ids.has(a.id)||ops.has(a.operationId)||a.intentVersion>p.intentVersion||a.kind==='section'&&!p.sections.some(s=>s.id===a.sectionId))ctx.addIssue({code:'custom',message:'分段运行范围不一致'});ids.add(a.id);ops.add(a.operationId);if(a.kind==='plan'&&a.status==='completed')plans++;}
 if(p.attempts.length>p.maxCalls||new Set(p.sections.map(s=>s.id)).size!==p.sections.length||new Set(p.sections.map(s=>s.title)).size!==p.sections.length||plans>1||(p.sections.length>0)!==(plans===1)||p.attempts.filter(a=>a.status==='planning').length>(p.phase==='running'?1:0)||p.phase==='running'&&!p.attempts.some(a=>a.status==='planning'))ctx.addIssue({code:'custom',message:'分段计划、预算或状态不完整'});
 let prior=1;for(const d of p.directions){if(d.intentVersion<=prior||d.intentVersion>p.intentVersion)ctx.addIssue({code:'custom',message:'新要求顺序不完整'});prior=d.intentVersion;}if(p.instruction!==(p.directions.at(-1)?.text??p.initialInstruction))ctx.addIssue({code:'custom',message:'当前要求与变更记录不一致'});
});
export type LongReport=z.infer<typeof longReportSchema>;
export type LongAttempt=z.infer<typeof longAttemptSchema>;
export type LongSection=z.infer<typeof longSectionSchema>;
export function longHeading(section:LongSection,index:number){return `## ${index+1}. ${section.title}`;}
export function longOutline(sections:LongSection[]){return sections.map((s,i)=>`${longHeading(s,i)}\n\n${LONG_EMPTY}`).join('\n\n');}
export function longRanges(sections:LongSection[],content:string){
 const headings=sections.map(longHeading),positions=headings.map(h=>content.indexOf(h));
 if(positions.some((p,i)=>p<0||content.indexOf(headings[i],p+1)>=0||i>0&&p<=positions[i-1]||content.slice(p+headings[i].length,p+headings[i].length+2)!=='\n\n'))throw Error('章节标题或结构已修改；请保留当前文字，核对原提纲后再继续分段。');
 return sections.map((section,i)=>{const start=positions[i]+headings[i].length+2,end=i+1<sections.length?positions[i+1]-2:content.length;if(end<start)throw Error('章节范围不完整。');const text=content.slice(start,end);return{section,start,end,text,pending:!text.trim()||text.trim()===LONG_EMPTY};});
}
export function pauseLongReport(p:LongReport,stamp:string):LongReport{return{...p,intentVersion:p.intentVersion+1,phase:'paused',attempts:p.attempts.map(a=>a.status==='planning'?{...a,status:'cancelled',finishedAt:stamp}:a)};}
