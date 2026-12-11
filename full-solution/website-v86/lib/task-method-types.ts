import {z} from 'zod';
const id=z.string().min(1).max(100).regex(/^[\w-]+$/),hash=z.string().regex(/^[a-f0-9]{64}$/);
export const taskMethodSelectionSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('library'),grantId:id,packageId:id,releaseId:id,releaseHash:hash,methodId:id}).strict(),
 z.object({kind:z.literal('market'),entitlementId:id,offerId:id,contentHash:hash,methodId:id}).strict()
]);
export const taskMethodReceiptSchema=z.object({selection:taskMethodSelectionSchema,label:z.string().min(1).max(200),methodHash:hash,sources:z.array(z.object({id:z.string().min(1).max(180),title:z.string().max(180),hash,chars:z.number().int().min(0).max(8000),restricted:z.literal(true)}).strict()).max(8)}).strict();
export type TaskMethodSelection=z.infer<typeof taskMethodSelectionSchema>;
export type TaskMethodReceipt=z.infer<typeof taskMethodReceiptSchema>;
export interface TaskMethodOption{selection:TaskMethodSelection;label:string;description:string;needsUserMaterial:boolean;}
