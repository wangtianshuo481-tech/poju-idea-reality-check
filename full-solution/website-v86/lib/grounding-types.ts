import {z} from 'zod';
export const GROUNDING_KINDS=['owner_statement','source_statement','inference','unknown'] as const;
export const SOURCE_KINDS=['input','owner','memory','source','creator','ai'] as const;
const hash=z.string().regex(/^[a-f0-9]{64}$/),sourceId=z.string().min(1).max(145).regex(/^[\w-]+$/).nullable();
export const modelGroundingSchema=z.object({kind:z.enum(GROUNDING_KINDS),quotes:z.array(z.object({sourceId,text:z.string().min(1).max(400).refine(t=>!!t.trim()&&!/[\uD800-\uDFFF]/u.test(t.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g,'')))}).strict()).max(2)}).strict();
export const boundQuoteSchema=z.object({sourceId,sourceKind:z.enum(SOURCE_KINDS),sourceHash:hash,start:z.number().int().nonnegative().max(120000),end:z.number().int().positive().max(120000),textHash:hash}).strict().refine(q=>q.end>q.start&&q.end-q.start<=400&&(q.sourceId===null)===(q.sourceKind==='input'));
export const boundGroundingSchema=z.object({kind:z.enum(GROUNDING_KINDS),quotes:z.array(boundQuoteSchema).max(2)}).strict().superRefine((g,c)=>{
 if((g.kind==='owner_statement'||g.kind==='source_statement')&&!g.quotes.length)c.addIssue({code:'custom',message:'原话声明缺少定位原句'});
 if(g.kind==='owner_statement'&&g.quotes.some(q=>!['input','owner','memory'].includes(q.sourceKind))||g.kind==='source_statement'&&g.quotes.some(q=>!['input','owner','memory','source','creator'].includes(q.sourceKind)))c.addIssue({code:'custom',message:'原句身份与声明不一致'});
});
export type ModelGrounding=z.infer<typeof modelGroundingSchema>;
export type BoundGrounding=z.infer<typeof boundGroundingSchema>;
export type GroundingSource={id:string|null;kind:typeof SOURCE_KINDS[number];text:string;title?:string;readable?:boolean;note?:string;rebindNull?:boolean;aiTexts?:string[]};
export type GroundingView={blocks:{index:number;grounding:BoundGrounding;quotes:{reference:BoundGrounding['quotes'][number];title:string;text:string|null;before?:string;after?:string;note:string;page?:number}[]}[]};
