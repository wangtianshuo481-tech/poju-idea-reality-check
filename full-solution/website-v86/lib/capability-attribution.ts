import {z} from 'zod';
import type {CapabilityContent} from './capability-types';
const hash=z.string().regex(/^[a-f0-9]{64}$/);
export const attributionSchema=z.object({format:z.literal(1),notice:z.literal('process_record_not_authorship_proof'),changes:z.array(z.object({version:z.number().int().positive(),at:z.string().datetime(),operationId:z.string().min(8).max(100).regex(/^[\w-]+$/),fields:z.array(z.object({path:z.string().min(1).max(200).regex(/^[\w/-]+$/),valueHash:hash.nullable(),origin:z.enum(['author_input','ai_draft','imported_unknown','legacy_unknown','system']),sources:z.array(z.object({id:z.string().min(1).max(100),hash}).strict()).max(8)}).strict()).min(1).max(500)}).strict()).min(1).max(64)}).strict();
export type CapabilityAttribution=z.infer<typeof attributionSchema>;
export type AttributionOrigin=CapabilityAttribution['changes'][number]['fields'][number]['origin'];
export function capabilityFields(content:CapabilityContent){
 const fields:Record<string,unknown>={};
 for(const key of ['name','description','audience','creatorName','sharedSourceIds','priceYen','license'] as const)fields[key]=content[key];
 for(const source of content.sources)for(const key of ['title','kind','url','text','readStatus','hash'] as const)fields[`sources/${source.id}/${key}`]=source[key]??null;
 for(const method of content.methods)for(const key of ['name','description','appliesTo','inputs','steps','output','limits','sourceIds','dependencies','needsUserMaterial'] as const)fields[`methods/${method.id}/${key}`]=method[key];
 return fields;
}
export const ORIGIN_LABELS:Record<AttributionOrigin,string>={author_input:'作者输入或确认修改（可承接已有内容）',ai_draft:'AI整理候选',imported_unknown:'导入内容，原作者/AI过程未知',legacy_unknown:'旧内容，原过程未记录',system:'系统设置'};
export function latestAttribution(attribution?:CapabilityAttribution){const out=new Map<string,CapabilityAttribution['changes'][number]['fields'][number]&{at:string;version:number}>();for(const change of attribution?.changes??[])for(const field of change.fields){if(field.valueHash===null)out.delete(field.path);else out.set(field.path,{...field,at:change.at,version:change.version});}return out;}
export function attributionFieldLabel(content:CapabilityContent,path:string){
 const labels:Record<string,string>={name:'名称',description:'说明',audience:'适用人群',creatorName:'作者署名',sharedSourceIds:'共同资料',priceYen:'参考价格',license:'许可',title:'标题',kind:'资料类型',url:'网址',text:'确认文字',readStatus:'读取状态',hash:'文字指纹',appliesTo:'适用条件',inputs:'需要的输入',steps:'指导步骤',output:'预期成果',limits:'限制与禁止条件',sourceIds:'关联资料',dependencies:'运行依赖',needsUserMaterial:'需使用者资料'};
 const [group,id,key]=path.split('/');if(!key)return labels[group]??path;const item=group==='methods'?content.methods.find(m=>m.id===id):content.sources.find(s=>s.id===id);return `${group==='methods'?'方法':'资料'}「${(item as any)?.name??(item as any)?.title??id}」· ${labels[key]??key}`;
}
