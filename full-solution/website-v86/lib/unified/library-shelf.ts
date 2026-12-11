import {z} from 'zod';

const id=z.string().regex(/^[\w-]{1,100}$/);
export const shelfTargetSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('reference'),refKind:z.enum(['jp_school','jp_lab','jp_faculty']),id,rev:z.number().int().min(1).max(999999)}).strict(),
 z.object({kind:z.literal('version'),id}).strict(),
 z.object({kind:z.literal('share'),id}).strict(),
]);
export type ShelfTarget=z.infer<typeof shelfTargetSchema>;
/** A reference is one saved entity, pinned at the revision first chosen. Repeated saves never advance it. */
export const shelfTargetKey=(target:ShelfTarget)=>target.kind==='reference'?`reference:${target.refKind}:${target.id}`:`${target.kind}:${target.id}`;
export async function shelfRecordId(target:ShelfTarget){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(shelfTargetKey(target)));return'saved-'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');}
export const SHELF_LIMIT=2000,COLLECTION_LIMIT=40;
export const shelfFieldsSchema=z.object({note:z.string().max(2000),pinned:z.boolean(),collectionIds:z.array(id).max(12).transform(xs=>[...new Set(xs)])}).strict();
export const savedShelfSchema=shelfFieldsSchema.extend({target:shelfTargetSchema,label:z.string().max(400),savedAt:z.string().datetime()}).strict();
export type SavedShelf=z.infer<typeof savedShelfSchema>;
export const shelfCollectionSchema=z.object({name:z.string().trim().min(1).max(60),nameKey:z.string().min(1).max(2000)}).strict();
export type ShelfCollection=z.infer<typeof shelfCollectionSchema>;
export const collectionNameKey=(name:string)=>name.normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g,' ').trim();
export const shelfPatchSchema=shelfFieldsSchema.extend({version:z.number().int().positive()}).strict();
export const shelfQuerySchema=z.object({q:z.string().trim().max(100).default(''),collection:z.string().max(100).default('all'),
 type:z.enum(['all','practice','reference','version','share','jp_school','jp_lab','jp_faculty']).default('all'),
 sort:z.enum(['recent','name']).default('recent'),offset:z.coerce.number().int().min(0).max(SHELF_LIMIT).default(0),
 limit:z.coerce.number().int().min(1).max(40).default(20),pinned:z.enum(['0','1']).default('0')}).strict();
export const SHELF_UNAVAILABLE='原内容暂不可用，自己的笔记仍保留。';
