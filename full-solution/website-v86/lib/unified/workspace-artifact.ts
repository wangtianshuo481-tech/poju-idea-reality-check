import {z} from 'zod';
import {DELIVERY_KINDS,artifactProvenanceSchema} from './workspace-delivery';
const id=z.string().regex(/^[\w-]{1,100}$/),hash=z.string().regex(/^[a-f0-9]{64}$/);
const content={title:z.string().min(1).max(160),body:z.string().max(12000)};
const identity={thread:id,messageId:id,index:z.number().int().min(0).max(2),originHash:hash};
export const workspaceArtifactSchema=z.object({...identity,...content,currentRevisionId:id,authorityHash:hash.optional(),kind:z.enum(DELIVERY_KINDS),provenance:artifactProvenanceSchema.optional()}).strict();
export const workspaceArtifactRevisionSchema=z.object({...identity,...content,artifactId:id,revision:z.number().int().nonnegative(),reason:z.enum(['manual','restore','agent','ai']),restoredFrom:z.number().int().nonnegative().nullable(),savedAt:z.string().max(40),provenance:artifactProvenanceSchema.optional(),proposalMessageId:id.optional()}).strict();
export type WorkspaceArtifact=z.infer<typeof workspaceArtifactSchema>;
export type WorkspaceArtifactRevision=z.infer<typeof workspaceArtifactRevisionSchema>;
export const artifactKey=(messageId:string,index:number)=>messageId+':'+index;
export async function artifactRecordId(messageId:string,index:number){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([messageId,index])));
 return'wa-'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

