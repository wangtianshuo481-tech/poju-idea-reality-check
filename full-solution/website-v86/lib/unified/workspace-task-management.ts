import {z} from 'zod';

/** Sidebar organization is separate from guidance execution and context permissions. */
export const taskManagementSchema=z.object({
 targetKind:z.enum(['task','plan']),
 targetId:z.string().regex(/^[\w-]{1,100}$/),
 titleOverride:z.string().trim().min(1).max(160).nullable(),
 pinned:z.boolean(),
 archived:z.boolean(),
}).strict();
export type TaskManagement=z.infer<typeof taskManagementSchema>;
export const taskManagementKey=(targetKind:TaskManagement['targetKind'],targetId:string)=>({targetKind,targetId});
