import {z} from 'zod';
import {creationRequestHash} from './studio-types';
import type {WorldEvent,Draft} from './world-types';
import type {WorkspaceIndexItem} from './workspace-index-types';

const id=z.string().min(1).max(100).regex(/^[\w-]+$/),hash=z.string().regex(/^[a-f0-9]{64}$/),count=z.number().int().nonnegative(),version=z.number().int().positive();
const textRef=z.object({id,hash,chars:count}).strict();
/** Exact supplied references, not copied conversation text or a claim of understanding. */
export const contextReceiptSchema=z.object({
 version:z.literal(1),contextHash:hash,contextChars:count.max(18000),input:z.object({hash,chars:count.max(4000)}).strict(),
 actors:z.array(z.object({id,version,hash}).strict()).min(1).max(2),
 workspace:z.object({version,profileContextVersion:version,profileId:id.nullable(),profileVersion:version.nullable(),hash}).strict().nullable(),
 history:z.array(textRef.extend({type:z.enum(['user','speech','action','change','material','memory','system'])}).strict()).max(18),
 selectedHistory:z.array(textRef).max(4),memories:z.array(textRef.extend({version}).strict()).max(100),
 materials:z.array(textRef.extend({version,bodyProvided:z.boolean()}).strict()).max(80),
 method:z.object({id,name:z.string().min(1).max(500),hash}).strict().nullable(),creatorSources:z.array(textRef.extend({id:z.string().min(1).max(145).regex(/^[\w-]+$/)}).strict()).max(24),
 timeBudget:z.object({id:z.literal('shared-time-plan'),version,selfId:id,lifecycleVersion:z.number().int().nonnegative(),expiresAt:z.string().datetime(),hash}).strict().optional(),
 revision:z.object({targets:z.array(textRef).max(4),ownerInputs:z.array(textRef).max(40)}).strict().nullable()
}).strict().superRefine((value,ctx)=>{
 const groups=[value.actors,value.history,value.selectedHistory,value.memories,value.materials,value.creatorSources,value.revision?.targets??[],value.revision?.ownerInputs??[]];
 if(groups.some(items=>new Set(items.map(item=>item.id)).size!==items.length))ctx.addIssue({code:z.ZodIssueCode.custom,message:'Duplicate context receipt references.'});
 if(value.workspace&&(value.workspace.profileId===null)!==(value.workspace.profileVersion===null))ctx.addIssue({code:z.ZodIssueCode.custom,message:'Incomplete profile receipt.'});
 if(value.materials.some(item=>!item.bodyProvided&&item.chars!==0))ctx.addIssue({code:z.ZodIssueCode.custom,message:'Unavailable body cannot count as supplied text.'});
});
export type ContextReceiptV1=z.infer<typeof contextReceiptSchema>;
export interface HistoryRecallItem {id:string;selfId:string;topicId?:string;hash:string;text:string;createdAt:string;canUse:boolean;restriction:string;}
export interface HistoryRecallPage {ownerKey:string;generation:number;selfId:string;topicId?:string;items:HistoryRecallItem[];hasMore:boolean;nextCursor:string|null;scopeNote:string;}
export interface ContinuityOverview {ownerKey:string;generation:number;selfId:string;topicId?:string;lifecycleVersion:number;profileContextVersion:number;profile:{id:string;authorizedVersion:number;latestVersion:number}|null;draft:Draft|null;manuscripts:WorkspaceIndexItem[];lastRun:{id:string;createdAt:string;receipt:ContextReceiptV1|null;eventId?:string;canContinue:boolean;restriction:string}|null;scopeNote:string;}
export const HISTORY_QUOTE_HEADING='请参考这条已保存原话（记录 ';
export function buildHistoryQuote(event:Pick<WorldEvent,'id'|'text'>){return `${HISTORY_QUOTE_HEADING}${event.id}）：\n${event.text}`;}
async function rawHash(text:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return [...new Uint8Array(bytes)].map(value=>value.toString(16).padStart(2,'0')).join('');}
/** Called on the final authorized model context, before reservation/dispatch.
 * These hashes identify what was supplied. They do not certify source truth. */
export async function createContextReceipt(context:Record<string,any>):Promise<ContextReceiptV1>{
 const ref=async(id:string,text:string)=>({id,hash:await rawHash(text),chars:text.length}),workspace=context.workspace,revision=context.revision;
 const budget=context.timeBudget;
 const receipt:ContextReceiptV1={...(budget?{timeBudget:{id:budget.id,version:budget.version,selfId:budget.selfId,lifecycleVersion:budget.lifecycleVersion,expiresAt:budget.windowEnd,hash:await creationRequestHash(budget)}}:{}),version:1,contextHash:await rawHash(JSON.stringify(context)),contextChars:JSON.stringify(context).length,input:{hash:await rawHash(context.input),chars:context.input.length},
  actors:await Promise.all((context.actors??[]).map(async(actor:any)=>({id:actor.id,version:actor.version,hash:await creationRequestHash(actor)}))),
  workspace:workspace?{version:workspace.workspaceVersion,profileContextVersion:workspace.profileContextVersion??1,profileId:workspace.profile?.id??null,profileVersion:workspace.profile?.version??null,hash:await creationRequestHash(workspace)}:null,
  history:await Promise.all((context.events??[]).map(async(event:any)=>({...await ref(event.id,event.text),type:event.type}))),
  selectedHistory:await Promise.all((context.selectedHistory??[]).map((event:any)=>ref(event.id,event.text))),
  memories:await Promise.all((context.memories??[]).map(async(memory:any)=>({...await ref(memory.id,memory.text),version:memory.version}))),
  materials:await Promise.all((context.materials??[]).map(async(material:any)=>({...await ref(material.id,material.text),version:material.version,bodyProvided:material.bodyProvided===true}))),
  method:context.activeSkill?{id:context.activeSkill.id,name:context.activeCapability?.label??context.activeSkill.name,hash:await creationRequestHash(context.activeSkill)}:null,
  creatorSources:await Promise.all((context.creatorSources??[]).map((source:any)=>ref(source.id,source.text))),
  revision:revision?{targets:revision.targets.map((target:any)=>({id:target.manuscript?.revisionId??target.eventId,hash:target.hash,chars:target.text.length})),ownerInputs:revision.ownerInputs.map((source:any)=>({id:source.eventId,hash:source.hash,chars:source.spans.reduce((sum:number,span:any)=>sum+span.text.length,0)}))}:null};
 return contextReceiptSchema.parse(receipt);
}
