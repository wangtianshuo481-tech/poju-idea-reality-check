import {z} from 'zod';

export const TASK_MATERIAL_LIMIT=5;
export const TASK_MATERIAL_EXCERPT_LIMIT=4000;
const materialId=z.string().regex(/^[\w-]{1,100}$/);
export const TASK_MATERIAL_SOURCES=['own_work','licensed','permission_granted','public'] as const;
/** A source label is not a licence. This declaration records the owner's task-specific permitted use. */
export const taskMaterialUsageSchema=z.object({
 source:z.enum(TASK_MATERIAL_SOURCES),allowAI:z.literal(true),scope:z.literal('current_task'),
 purpose:z.string().trim().min(1).max(300),permissionBasis:z.string().trim().min(1).max(800),
}).strict();
export type TaskMaterialUsage=z.infer<typeof taskMaterialUsageSchema>;
const ref=z.object({id:materialId,version:z.number().int().positive(),usage:taskMaterialUsageSchema.optional()}).strict();
const grant=ref.extend({grantId:materialId}).strict();
const uniqueIds=(items:{id:string}[])=>new Set(items.map(item=>item.id)).size===items.length;
export const taskMaterialRefs=z.array(ref).max(TASK_MATERIAL_LIMIT).refine(uniqueIds);
export const taskMaterialGrants=z.array(grant).max(TASK_MATERIAL_LIMIT).refine(uniqueIds);
export type TaskMaterialRef=z.infer<typeof ref>;
export type TaskMaterialGrant=z.infer<typeof grant>;

type MaterialRights={license:string;parse?:{state:string;chars?:number|null}|null};
export function taskMaterialSourceProblem(material:MaterialRights):string|null{
 if(!TASK_MATERIAL_SOURCES.some(source=>source===material.license))return '这份资料的使用权尚不确定，不能交给 AI 处理。';
 if(material.parse?.state==='failed')return '这份资料解析失败，请先重新读取正文。';
 if(material.parse?.state!=='parsed')return '这份资料尚未完成解析，请读取正文后再采用。';
 if(!(material.parse.chars&&material.parse.chars>0))return '这份资料没有可读取的正文，请补充文字后再采用。';
 return null;
}
/** Old own-work grants retain their existing meaning. Other sources never gain permission implicitly. */
export function taskMaterialProblem(material:MaterialRights,usage?:TaskMaterialUsage):string|null{
 const problem=taskMaterialSourceProblem(material);if(problem)return problem;
 if(!usage)return material.license==='own_work'?null:'请确认许可允许 AI 处理，并写明本任务用途与许可依据。';
 const declared=taskMaterialUsageSchema.safeParse(usage);
 if(!declared.success)return '资料使用声明不完整或超出当前任务范围，请重新确认。';
 if(declared.data.source!==material.license)return '来源声明与资料库记录不一致，请按真实来源重新确认。';
 return null;
}

/** Added sources do not invalidate older work. Withdrawal/replacement invalidates every dependent turn. */
export function taskGrantsCover(current:TaskMaterialGrant[],used:TaskMaterialGrant[]=[]){
 return used.every(pin=>current.some(item=>item.id===pin.id&&item.version===pin.version&&item.grantId===pin.grantId&&JSON.stringify(item.usage??null)===JSON.stringify(pin.usage??null)));
}
