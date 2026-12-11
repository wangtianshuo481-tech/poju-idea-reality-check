// Shared pieces of the three products (2026-11-11): 破局决策 (decisions), 分身指导 (coaching), 教学制作台 (teaching).
// Each product keeps its own objects, completion rules and pages; only these small contracts are shared.
import {z} from 'zod';

export const productId=z.string().min(1).max(100).regex(/^[\w-]+$/);
export const isoAt=z.string().datetime();

/** One model call on a product object: recorded as planning before the call, completed or failed after it. */
export const productRunSchema=z.object({
 id:productId,operationId:productId,kind:z.string().min(1).max(40),status:z.enum(['planning','completed','failed']),
 startedAt:isoAt,finishedAt:isoAt.optional(),
 error:z.object({code:z.string().max(80),message:z.string().max(400)}).strict().optional(),
 usage:z.object({inputTokens:z.number().int().nonnegative(),outputTokens:z.number().int().nonnegative(),totalTokens:z.number().int().nonnegative()}).strict().optional(),
}).strict();
export type ProductRun=z.infer<typeof productRunSchema>;
/** A run left in planning this long was interrupted (page closed, worker restarted); it no longer blocks new work. */
export const RUN_STALE_MS=180_000;
export const activeRun=(runs:readonly ProductRun[],at=Date.now())=>runs.find(r=>r.status==='planning'&&at-Date.parse(r.startedAt)<RUN_STALE_MS)??null;

/** A material as one product read it: a private snapshot with an honest record of how much was read. */
export const productSourceSchema=z.object({
 id:productId,title:z.string().trim().min(1).max(200),kind:z.enum(['paste','file','material','skill']),materialId:productId.nullable(),
 text:z.string().max(20000),chars:z.number().int().nonnegative(),readChars:z.number().int().nonnegative(),addedAt:isoAt,
}).strict();
export type ProductSource=z.infer<typeof productSourceSchema>;
export const SOURCE_READ_LIMIT=20000;
/** Input for a new source: text is cut at the read limit and the cut is recorded, never hidden. */
export const sourceInputSchema=z.object({title:z.string().trim().min(1).max(200),text:z.string().min(1).max(200000),kind:z.enum(['paste','file','material','skill']),materialId:productId.nullable().optional()}).strict();
export type SourceInput=z.infer<typeof sourceInputSchema>;
export function snapshotSource(input:SourceInput,id:string,at:string):ProductSource{
 const full=String(input.text),read=full.slice(0,SOURCE_READ_LIMIT);
 return {id,title:input.title.trim().slice(0,200),kind:input.kind,materialId:input.materialId??null,text:read,chars:full.length,readChars:read.length,addedAt:at};
}
/** "读了多少": shown wherever a product used a source. */
export const readingNote=(s:Pick<ProductSource,'chars'|'readChars'|'title'>)=>s.readChars>=s.chars?`《${s.title}》全文 ${s.chars} 字`:`《${s.title}》前 ${s.readChars} 字（共 ${s.chars} 字，后面没有读）`;

const squash=(s:string)=>String(s??'').replace(/\s+/g,'').replace(/[“”"「」『』‘’']/g,'');
/** The quote must appear in what was actually read. */
export function quoteIn(text:string,quote:string){const q=squash(quote);return q.length>=4&&squash(text).includes(q);}
