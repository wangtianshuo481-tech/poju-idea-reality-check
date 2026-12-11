import {z} from 'zod';

const id=z.string().regex(/^[\w-]{1,100}$/);
export const taskMethodRef=z.object({
 kind:z.enum(['guide','owned','shared']),id,revision:z.string().regex(/^[a-zA-Z0-9.:-]{1,128}$/),
}).strict();
export const taskMethodGrant=taskMethodRef.extend({grantId:id}).strict();
export type TaskMethodRef=z.infer<typeof taskMethodRef>;
export type TaskMethodGrant=z.infer<typeof taskMethodGrant>;

// An execution pins the exact active selection. Re-selecting a version must not revive an in-flight
// request. Historical reading separately revalidates the consumed fixed version on the server.
export function taskMethodCovers(current:TaskMethodGrant|undefined,used:TaskMethodGrant|undefined){
 return !used||!!current&&used.grantId===current.grantId&&used.kind===current.kind&&used.id===current.id&&used.revision===current.revision;
}
