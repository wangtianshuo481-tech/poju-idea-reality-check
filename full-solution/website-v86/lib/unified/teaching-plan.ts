// Source excerpts and author-designed learning activities remain distinct. No model or implicit permission changes.
import {z} from 'zod';
import {draftSchema,emptyStep,type Draft} from './skill-draft';
import {canonical,type EntryKind} from './skill-schema';
const text=(max:number,min=1)=>z.string().trim().min(min).max(max);
const key=z.string().regex(/^[a-z0-9][a-z0-9-]{1,42}$/);
export const teachingQuoteSchema=z.object({materialId:text(100),revision:z.number().int().positive(),quote:text(400,4),start:z.number().int().nonnegative().optional()}).strict();
export const teachingPlanItemSchema=z.object({key,role:z.enum(['guided','independent']),instruction:text(1200,6),why:text(600,4),
 field:z.string().regex(/^[a-z][a-z0-9_]{0,40}$/),artifactType:z.enum(['text','number','checklist','file']),standard:text(600,8),
 requiredInputs:z.array(text(60)).max(12),help:text(800,4),hints:z.array(z.string().max(600)).max(3),example:z.string().trim().max(1600),
 quotes:z.array(teachingQuoteSchema).min(1).max(4)}).strict();
export const teachingPlanSchema=z.object({version:z.number().int().positive(),draftHash:z.string().regex(/^[a-f0-9]{64}$/),
 audience:text(200,4),goal:text(300,6),transferNote:text(400,8),
 insertion:z.discriminatedUnion('kind',[z.object({kind:z.literal('empty')}).strict(),z.object({kind:z.literal('after'),stepId:text(63),transition:z.number().int().min(0).max(5)}).strict()]),
 items:z.array(teachingPlanItemSchema).min(2).max(12),
 entries:z.object({blank:z.object({key,advice:text(600,4)}).strict().optional(),has_work:z.object({key,advice:text(600,4)}).strict().optional(),
  advanced:z.object({key,advice:text(600,4)}).strict().optional(),mobile_preview:z.object({key,advice:text(600,4)}).strict().optional()}).strict(),
}).strict();
export type TeachingPlanInput=z.infer<typeof teachingPlanSchema>;
const loose=(max:number)=>z.string().max(max);
export const teachingPlanLocalSchema=teachingPlanSchema.extend({audience:loose(200),goal:loose(300),transferNote:loose(400),
 insertion:z.union([z.object({kind:z.literal('empty')}).strict(),z.object({kind:z.literal('after'),stepId:loose(63),transition:z.number().int().min(0).max(5)}).strict()]),
 items:z.array(teachingPlanItemSchema.extend({instruction:loose(1200),why:loose(600),field:loose(41),standard:loose(600),help:loose(800),quotes:z.array(teachingQuoteSchema).max(4)})).min(2).max(12),
 entries:z.object(Object.fromEntries(['blank','has_work','advanced','mobile_preview'].map(entry=>[entry,z.object({key,advice:loose(600)}).strict().optional()]))).strict(),
});
export type VerifiedTeachingQuote=Draft['steps'][number]['sources'] extends (infer T)[]|undefined?T:never;
export type TeachingPlanSource={id:string;title:string;revision:number;hash:string|null;license:string;quotes:number};
export const teachingPlanStepId=(key:string)=>'lesson-'+key;
export const emptyTeachingDraft=(draft:Draft)=>draft.steps.length<=1&&draft.steps.every(step=>canonical(step)===canonical(emptyStep(step.id)))&&
 !Object.keys(draft.entries??{}).length&&!(draft.teaching?.independent_steps.length)&&!Object.values(draft.teaching?.entry_guidance??{}).some(value=>value?.trim());
export function teachingPlanProblems(draft:Draft,input:TeachingPlanInput){
 const problems:string[]=[];const independent=input.items.filter(item=>item.role==='independent');
 if(!independent.length||!input.items.some(item=>item.role==='guided'))problems.push('请同时安排指导练习和独立任务。');
 if(independent.length+(draft.teaching?.independent_steps.length??0)>3)problems.push('整份 Skill 最多安排三个独立任务。');
 if(new Set(input.items.map(item=>item.key)).size!==input.items.length)problems.push('每个教学步骤需要独立的编号。');
 const existing=new Set(draft.steps.map(step=>step.id));if(input.items.some(item=>existing.has(teachingPlanStepId(item.key))))problems.push('新增步骤与现有步骤编号重复，请重新载入编排。');
 if(input.insertion.kind==='empty'&&!emptyTeachingDraft(draft))problems.push('这份草稿已有教学内容，请选择接入现有步骤。');
 if(input.insertion.kind==='after'){
  const insertion=input.insertion,step=draft.steps.find(step=>step.id===insertion.stepId),transition=step?.transitions[insertion.transition];
  if(!transition||transition.next!=='END'||!['valid','approved','always'].includes(transition.condition))problems.push('请指定一个现有步骤的完成出口作为接入位置。');
  if(input.entries.blank)problems.push('追加单元保留原来的初学起点；其他起点可以明确选择新步骤。');
 }
 const count=input.insertion.kind==='empty'?0:draft.steps.length;if(count+input.items.length>20)problems.push('整份 Skill 最多二十步，请先精简步骤。');
 const inputNames=new Set(Object.keys(draft.input_schema.properties));
 for(const item of input.items){
  if(item.requiredInputs.some(name=>name!=='previous_artifact'&&!inputNames.has(name)))problems.push('步骤使用了草稿里没有定义的输入。');
  if(item===input.items[0]&&input.insertion.kind==='empty'&&item.requiredInputs.includes('previous_artifact'))problems.push('第一个步骤还没有上一步产物。');
  if(item.role==='independent'&&(item.example.trim()||item.hints.length))problems.push('独立任务不要附上示范答案或分级提示。');
 }
 const newKeys=new Set(input.items.map(item=>item.key));for(const [entry,target] of Object.entries(input.entries)){
  if(!newKeys.has(target.key))problems.push('学习起点指向了不存在的新步骤。');
  if(entry==='blank'&&target.key!==input.items[0].key)problems.push('初学起点应从本流程的第一步开始。');
 }
 if(input.insertion.kind==='empty'&&!input.entries.blank)problems.push('新教学流程需要初学起点的指导说明。');
 if((draft.teaching?.transfer_note?draft.teaching.transfer_note+'\n\n':'') .length+input.transferNote.length>600)problems.push('合并后的独立任务说明超过六百字，请先在编辑器精简原说明。');
 return [...new Set(problems)];
}
export function assembleTeachingPlan(draft:Draft,input:TeachingPlanInput,sources:Record<string,VerifiedTeachingQuote[]>){
 const newSteps:Draft['steps']=input.items.map((item,index)=>({id:teachingPlanStepId(item.key),instruction:item.instruction,why:item.why,
  required_inputs:item.requiredInputs,expected_artifact:{type:item.artifactType,fields:[item.field]},completion_rule:{type:'human_review',message:item.standard},
  transitions:[{condition:'approved',next:index===input.items.length-1?'END':teachingPlanStepId(input.items[index+1].key)},{condition:'rejected',next:teachingPlanStepId(item.key)}],
  failure_help:item.help,...(item.role==='guided'?{hints:item.hints.map(hint=>hint.trim()).filter(Boolean),example:item.example}:{}),sources:sources[item.key]}));
 let steps=input.insertion.kind==='empty'?[]:structuredClone(draft.steps);
 if(input.insertion.kind==='after'){const insertion=input.insertion;steps=steps.map(step=>step.id===insertion.stepId?{...step,transitions:step.transitions.map((transition,index)=>index===insertion.transition?{...transition,next:newSteps[0].id}:transition)}:step);}
 const teaching={entry_guidance:{...(draft.teaching?.entry_guidance??{})},independent_steps:[...(draft.teaching?.independent_steps??[]),...input.items.filter(item=>item.role==='independent').map(item=>teachingPlanStepId(item.key))],
  transfer_note:[draft.teaching?.transfer_note,input.transferNote].filter(Boolean).join('\n\n')};
 const entries={...draft.entries};for(const [entry,target] of Object.entries(input.entries)){entries[entry as EntryKind]=teachingPlanStepId(target.key);teaching.entry_guidance[entry as EntryKind]=target.advice;}
 const add=(values:string[],value:string,max:number)=>values.includes(value)?values:values.length>=max?values:[...values,value];
 return draftSchema.parse({...draft,steps:[...steps,...newSteps],teaching,entries,intended_users:add(draft.intended_users,input.audience,8),goals:add(draft.goals,input.goal,8)});
}
