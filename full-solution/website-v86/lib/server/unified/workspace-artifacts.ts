import {unresolvedWorkspaceMerge} from '../../unified/workspace-merge';
// Permanent user edits, immutable revisions and read-only discovery of older generated deliverables.
// All writes reuse the host's atomic CAS/op guards. No model, tools, jobs or new database tables.
import {z} from 'zod';
import {addRoutes,parse} from './api';
import {at,commit,get,need,recordVersionGuard,sha256,uid,type Ctx,type Plan,type Rec} from './db';
import {KIND} from '../../unified/domain';
import {workspaceMessageSchema} from '../../unified/student-admissions';
import {artifactKey,artifactRecordId,workspaceArtifactSchema,workspaceArtifactRevisionSchema,type WorkspaceArtifact,type WorkspaceArtifactRevision} from '../../unified/workspace-artifact';
import {workspaceMessageAuthority} from './student-admissions';
import {revisionTargetInputSchema,type ArtifactProvenance,type RevisionTarget} from '../../unified/workspace-delivery';
import type {AgentReference} from '../../unified/student-agent';
import type {EvidencePin} from '../../unified/professional-evidence';
import {uFail} from '../../unified/errors';
type Message=z.infer<typeof workspaceMessageSchema>;
const indexS=z.string().regex(/^[0-2]$/),base=z.number().int().nonnegative();
const identityS={baseVersion:base,originHash:z.string().regex(/^[a-f0-9]{64}$/)};
const editS=z.object({...identityS,title:z.string().min(1).max(160),body:z.string().max(12000)}).strict();
const restoreS=z.object({...identityS,revision:base}).strict();
const page=(raw:string|null)=>raw===null?0:parse(z.string().regex(/^\d{1,5}$/).transform(Number).refine(n=>n<=10000),raw);
const mergeRefs=(a:AgentReference[],b:AgentReference[])=>[...new Map([...a,...b].map(p=>[[p.kind,p.id,p.rev,p.hash].join(':'),p])).values()];
const mergeEvidence=(a:EvidencePin[],b:EvidencePin[])=>[...new Map([...a,...b].map(p=>[p.documentId,p])).values()];
async function provenance(c:Ctx,entries:ArtifactProvenance=[],guards:NonNullable<Plan['guards']>=[]){
 let references:AgentReference[]=[],evidencePins:EvidencePin[]=[];
 for(const pin of entries){const row=await need<Message>(c,KIND.workspaceMessage,pin.messageId);
  if(row.data.state!=='ready'||!row.data.revisionProposal)uFail('STATE_CONFLICT','这份成果已不可用，请按最新资料重新生成。');
  const authority=await workspaceMessageAuthority(c,row.data,pin.authorityHash);guards.push(...authority.guards,recordVersionGuard(c.owner,KIND.workspaceMessage,row.id,row.version));
  references=mergeRefs(references,row.data.agent?.references??[]);evidencePins=mergeEvidence(evidencePins,row.data.agent?.evidencePins??[]);
 }return{references,evidencePins};
}

async function origin(c:Ctx,thread:string,messageId:string,index:number){
 const message=await need<Message>(c,KIND.workspaceMessage,messageId);
 if(message.parentId!==thread||message.data.thread!==thread||message.data.state!=='ready'||!message.data.deliverables[index])uFail('NOT_FOUND','找不到这条对话。');
 const id=await artifactRecordId(messageId,index),saved=await get<WorkspaceArtifact>(c,KIND.workspaceArtifact,id);
 const authority=await workspaceMessageAuthority(c,message.data,saved?.data.authorityHash),guards=authority.guards;guards.push(recordVersionGuard(c.owner,KIND.workspaceMessage,message.id,message.version));
 const original=message.data.deliverables[index],originHash=await sha256({thread,messageId,index,original,basisHash:message.data.basisHash});
 if(saved&&(saved.data.originHash!==originHash||saved.data.thread!==thread||saved.parentId!==thread))uFail('STATE_CONFLICT','这份成果已不可用，请按最新资料重新生成。');
 const extra=await provenance(c,saved?.data.provenance,guards);
 return{message,original,originHash,id,saved,guards,index,thread,authorityHash:authority.archiveHash,contextCurrent:authority.contextCurrent,references:mergeRefs(message.data.agent?.references??[],extra.references),evidencePins:mergeEvidence(message.data.agent?.evidencePins??[],extra.evidencePins)};
}
type Origin=Awaited<ReturnType<typeof origin>>;
function view(o:Origin){return{key:artifactKey(o.message.id,o.index),id:o.id,messageId:o.message.id,index:o.index,originHash:o.originHash,version:o.saved?.version??0,kind:o.original.kind,title:o.saved?.data.title??o.original.title,body:o.saved?.data.body??o.original.body,originalTitle:o.original.title,originalBody:o.original.body,savedAt:o.saved?.updatedAt??null,createdAt:o.message.createdAt,contextCurrent:o.contextCurrent};}
export async function workspaceArtifactReadable(c:Ctx,d:{messageId?:string;thread?:string;index?:number;originHash?:string;provenance?:ArtifactProvenance},checks=new Map<string,Promise<unknown>>()){
 try{if(typeof d.messageId!=='string'||typeof d.thread!=='string'||!Number.isInteger(d.index)||(d.index??-1)<0||(d.index??3)>2)return false;
  const key=c.owner+':origin:'+d.thread+':'+d.messageId+':'+d.index;
  let pending=checks.get(key);if(!pending){pending=origin(c,d.thread,d.messageId,d.index!);checks.set(key,pending);}const o=await pending as Origin;
  for(const pin of d.provenance??[]){const k=c.owner+':provenance:'+JSON.stringify(pin);let checked=checks.get(k);if(!checked){checked=provenance(c,[pin]);checks.set(k,checked);}await checked;}return o.originHash===d.originHash;
 }catch{return false;}
}
/** Include the student's saved text in later model context; concurrent saves invalidate that context's commit. */
export async function currentArtifactDeliverables(c:Ctx,message:Rec<Message>){
 const guards:NonNullable<Plan['guards']>=[],deliverables=[],pins:{id:string;version:number}[]=[];let references:AgentReference[]=[],evidencePins:EvidencePin[]=[];
 for(const [i,d]of(message.data.deliverables??[]).entries()){
  let o:Origin;try{o=await origin(c,message.data.thread,message.id,i);}catch{continue;}guards.push(...o.guards);references=mergeRefs(references,o.references);evidencePins=mergeEvidence(evidencePins,o.evidencePins);
  const id=o.id,a=o.saved;
  if(a){const expected=await sha256({thread:message.data.thread,messageId:message.id,index:i,original:d,basisHash:message.data.basisHash});
   if(a.data.originHash!==expected)continue;pins.push({id,version:a.version});guards.push(recordVersionGuard(c.owner,KIND.workspaceArtifact,id,a.version));deliverables.push({...d,title:a.data.title,body:a.data.body});
  }else{pins.push({id,version:0});guards.push({sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL)',vals:[c.owner,KIND.workspaceArtifact,id]});deliverables.push(d);}
 }
 return{deliverables,guards,pins,references,evidencePins};
}
/** The client supplies identity/version only. The exact body and all dependency pins come from this account. */
export async function readArtifactForRevision(c:Ctx,thread:string,input:z.infer<typeof revisionTargetInputSchema>|RevisionTarget){
 const o=await origin(c,thread,input.messageId,input.index),v=view(o);
 if(input.originHash!==o.originHash||input.baseVersion!==v.version)uFail('VERSION_CONFLICT','目标版本已变化，请重新选择当前成果再修改。');
 const contentHash=await sha256({title:v.title,body:v.body});
 if('contentHash' in input&&input.contentHash!==contentHash)uFail('VERSION_CONFLICT','目标版本已变化，请重新选择当前成果再修改。');
 const guard=o.saved?recordVersionGuard(c.owner,KIND.workspaceArtifact,o.id,o.saved.version):{sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL)',vals:[c.owner,KIND.workspaceArtifact,o.id]};
 if(o.references.length>64||o.evidencePins.length>20)uFail('STATE_CONFLICT','来源依赖较多，请缩小这次修改范围。');
 return{target:{messageId:input.messageId,index:input.index,baseVersion:v.version,originHash:o.originHash,contentHash},artifact:{kind:v.kind,title:v.title,body:v.body},guards:[...o.guards,guard],pins:[{id:o.id,version:v.version}],references:o.references,evidencePins:o.evidencePins};
}
export async function artifactPinsCurrent(c:Ctx,pins:{id:string;version:number}[]=[],guards:NonNullable<Plan['guards']>=[]){
 for(const p of pins){const row=await get(c,KIND.workspaceArtifact,p.id);if((row?.version??0)!==p.version)return false;
  guards.push(row?recordVersionGuard(c.owner,KIND.workspaceArtifact,p.id,p.version):{sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL)',vals:[c.owner,KIND.workspaceArtifact,p.id]});
 }return true;
}
async function all(c:Ctx,thread:string,offset:number){
 // Independent of the recent-50-turn chat window. Scan a bounded page of messages containing deliverables.
 const rows=(await c.db.prepare("SELECT id FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND state='ready' AND deleted_at IS NULL AND json_array_length(data,'$.deliverables')>0 ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET ?").bind(c.owner,KIND.workspaceMessage,thread,offset).all<{id:string}>()).results;
 const items=[];
 for(const r of rows.slice(0,20)){const m=await get<Message>(c,KIND.workspaceMessage,r.id);if(!m)continue;
  for(let i=0;i<(m.data.deliverables??[]).length;i++){try{items.push(view(await origin(c,thread,m.id,i)));}catch{/* A source changed during the read: withhold this result. */}}
 }
 return{items,nextOffset:rows.length>20?offset+20:null};
}
async function history(c:Ctx,o:Origin,offset:number){
 if(!o.saved)return{items:[{id:null,revision:0,title:o.original.title,body:o.original.body,reason:'agent',savedAt:o.message.data.finishedAt??o.message.createdAt,restoredFrom:null}],nextOffset:null};
 const rows=(await c.db.prepare('SELECT id,data FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL ORDER BY CAST(json_extract(data,\'$.revision\') AS INTEGER) DESC LIMIT 21 OFFSET ?').bind(c.owner,KIND.workspaceArtifactRevision,o.id,offset).all<{id:string;data:string}>()).results;
 const items=[];for(const r of rows.slice(0,20)){const d=parse(workspaceArtifactRevisionSchema,JSON.parse(r.data));await provenance(c,d.provenance);items.push({id:r.id,...d});}return{items,nextOffset:rows.length>20?offset+20:null};
}
async function revision(c:Ctx,o:Origin,n:number){
 if(n===0)return{revision:0,title:o.original.title,body:o.original.body,reason:'agent',restoredFrom:null};
 const row=await c.db.prepare("SELECT data FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL AND json_extract(data,'$.revision')=? LIMIT 1").bind(c.owner,KIND.workspaceArtifactRevision,o.id,n).first<{data:string}>();
 if(!row)uFail('NOT_FOUND','找不到这个成果版本。');const d=parse(workspaceArtifactRevisionSchema,JSON.parse(row.data));await provenance(c,d.provenance);return d;
}
async function save(c:Ctx,o:Origin,p:z.infer<typeof editS>,op:Plan['op'],restoredFrom:number|null=null,extra:{provenance?:ArtifactProvenance;proposal?:Rec<Message>;guards?:Plan['guards']}={}){
 p=parse(editS,p);
 if(p.originHash!==o.originHash)uFail('STATE_CONFLICT','这份成果已不可用，请按最新资料重新生成。');
 if(p.baseVersion!==(o.saved?.version??0))uFail('VERSION_CONFLICT','成果已在其他页面更新，请先查看账户中的最新版本。');
 const revision=p.baseVersion+1,revisionId=uid(),now=at(c),identity={thread:o.thread,messageId:o.message.id,index:o.index,originHash:o.originHash};
 const inherited=extra.provenance??o.saved?.data.provenance??[];
 const data:WorkspaceArtifact={...identity,title:p.title,body:p.body,kind:o.original.kind,currentRevisionId:revisionId,authorityHash:o.authorityHash,provenance:inherited};
 const entry:WorkspaceArtifactRevision={...identity,artifactId:o.id,revision,title:p.title,body:p.body,reason:extra.proposal?'ai':restoredFrom===null?'manual':'restore',restoredFrom,savedAt:now,provenance:inherited,...(extra.proposal?{proposalMessageId:extra.proposal.id}:{})};
 const create:NonNullable<Plan['create']>=[{kind:KIND.workspaceArtifactRevision,id:revisionId,parentId:o.id,data:entry,state:'saved'}],guards=[...o.guards,...(extra.guards??[])];
 if(!o.saved){guards.push({sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=?)',vals:[c.owner,KIND.workspaceArtifact,o.id]});
  create.push({kind:KIND.workspaceArtifact,id:o.id,parentId:o.thread,data,state:'active'},{kind:KIND.workspaceArtifactRevision,parentId:o.id,state:'saved',data:{...identity,artifactId:o.id,revision:0,title:o.original.title,body:o.original.body,reason:'agent',restoredFrom:null,savedAt:o.message.data.finishedAt??o.message.createdAt}});
 }
 // API idempotent replay happens before a fresh source check. Its stored receipt therefore contains no draft text.
 const response={key:artifactKey(o.message.id,o.index),id:o.id,messageId:o.message.id,index:o.index,version:revision,savedAt:now};
 const change:NonNullable<Plan['change']>=o.saved?[{rec:o.saved,data}]:[];if(extra.proposal)change.push({rec:extra.proposal,data:{...extra.proposal.data,appliedRevision:revision}});
 const r=await commit(c,{op,guards,create,change,audit:[{action:'student.artifact_revision',kind:KIND.workspaceArtifact,id:o.id,meta:{revision,reason:entry.reason}}]},()=>response);
 return r.replayed?r.response:response;
}
async function proposal(c:Ctx,o:Origin,id:string){
 const row=await need<Message>(c,KIND.workspaceMessage,id),target=row.data.revisionTarget,draft=row.data.revisionProposal;
 if(row.parentId!==o.thread||row.data.thread!==o.thread||row.data.state!=='ready'||!target||target.messageId!==o.message.id||target.index!==o.index||target.originHash!==o.originHash||!draft||draft.kind!==o.original.kind)uFail('NOT_FOUND','找不到这个修改建议。');
 const authority=await workspaceMessageAuthority(c,row.data);if(!authority.contextCurrent)uFail('STATE_CONFLICT','资料或目标已变化，请重新生成修改建议。');
 const original=await revision(c,o,target.baseVersion);if(target.contentHash!==await sha256({title:original.title,body:original.body}))uFail('STATE_CONFLICT','修改建议的基准版本不一致。');
 return{row,draft,target,authority,view:{id:row.id,target:{messageId:o.message.id,index:o.index,originHash:o.originHash},proposalVersion:row.version,title:draft.title,body:draft.body,kind:draft.kind,baseTitle:original.title,baseBody:original.body,sources:[...new Map([...(o.message.data.agent?.sources??[]),...(row.data.agent?.sources??[])].map(s=>[s.id,s])).values()],baseVersion:target.baseVersion,currentVersion:o.saved?.version??0,appliedRevision:row.data.appliedRevision??null,createdAt:row.createdAt,canApply:!row.data.appliedRevision&&target.baseVersion===(o.saved?.version??0)}};
}
async function proposals(c:Ctx,o:Origin,offset:number){
 const rows=(await c.db.prepare("SELECT id FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND state='ready' AND deleted_at IS NULL AND json_extract(data,'$.revisionTarget.messageId')=? AND json_extract(data,'$.revisionTarget.index')=? ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET ?").bind(c.owner,KIND.workspaceMessage,o.thread,o.message.id,o.index,offset).all<{id:string}>()).results;const items=[];
 for(const r of rows.slice(0,20)){try{const p=await proposal(c,o,r.id);const {body,baseBody,...summary}=p.view;items.push(summary);}catch{/* Withdrawn proposals are not readable. */}}return{items,nextOffset:rows.length>20?offset+20:null};
}
async function accept(c:Ctx,o:Origin,id:string,body:unknown,op:Plan['op']){
 const p=parse(z.object({...identityS,proposalVersion:z.number().int().positive(),merge:z.object({title:z.string().trim().min(1).max(160),body:z.string().trim().min(1).max(12000)}).strict().optional()}).strict(),body),found=await proposal(c,o,id);
 if(p.proposalVersion!==found.row.version||found.row.data.appliedRevision||p.originHash!==o.originHash||p.baseVersion!==(o.saved?.version??0)||(!p.merge&&(!found.view.canApply||p.baseVersion!==found.target.baseVersion)))uFail('VERSION_CONFLICT','目标版本已变化，请重新选择当前成果再修改。');
 if(p.merge&&unresolvedWorkspaceMerge(p.merge.body))uFail('VALIDATION_FAILED','两边修改有重叠，请在正文中保留所需内容并移除冲突标记。');
 const inherited=[...(o.saved?.data.provenance??[]),{messageId:id,authorityHash:found.authority.archiveHash}];if(inherited.length>16)uFail('STATE_CONFLICT','修改依赖较多，请另存新的任务成果。');
 return save(c,o,{baseVersion:p.baseVersion,originHash:p.originHash,title:p.merge?.title??found.draft.title,body:p.merge?.body??found.draft.body},op,null,{provenance:inherited,proposal:found.row,guards:found.authority.guards});
}
async function exportSnapshot(c:Ctx,o:Origin,raw:string|null){
 const n=raw===null?(o.saved?.version??0):parse(z.string().regex(/^\d{1,9}$/).transform(Number),raw),v=await revision(c,o,n);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v.body));
 return{title:v.title,text:v.body,revisionId:o.id+'-r'+n,revisionNumber:n,contentHash:[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('')};
}
addRoutes([
 {method:'GET',path:'/workspace/conversations/:thread/:messageId/artifacts/:index/export-snapshot',handler:async(c,r)=>exportSnapshot(c,await origin(c,r.params.thread,r.params.messageId,Number(parse(indexS,r.params.index))),r.query.get('revision'))},
 {method:'GET',path:'/workspace/conversations/:thread/:messageId/artifacts/:index/proposals',handler:async(c,r)=>proposals(c,await origin(c,r.params.thread,r.params.messageId,Number(parse(indexS,r.params.index))),page(r.query.get('offset')))},
 {method:'GET',path:'/workspace/conversations/:thread/:messageId/artifacts/:index/proposals/:proposalId',handler:async(c,r)=>(await proposal(c,await origin(c,r.params.thread,r.params.messageId,Number(parse(indexS,r.params.index))),r.params.proposalId)).view},
 {method:'POST',path:'/workspace/conversations/:thread/:messageId/artifacts/:index/proposals/:proposalId/accept',idempotency:'required',handler:async(c,r)=>accept(c,await origin(c,r.params.thread,r.params.messageId,Number(parse(indexS,r.params.index))),r.params.proposalId,r.body,r.op!)},
 {method:'GET',path:'/workspace/conversations/:thread/artifacts',handler:(c,r)=>all(c,r.params.thread,page(r.query.get('offset')))},
 {method:'GET',path:'/workspace/conversations/:thread/:messageId/artifacts/:index',handler:async(c,r)=>view(await origin(c,r.params.thread,r.params.messageId,Number(parse(indexS,r.params.index))))},
 {method:'GET',path:'/workspace/conversations/:thread/:messageId/artifacts/:index/revisions',handler:async(c,r)=>history(c,await origin(c,r.params.thread,r.params.messageId,Number(parse(indexS,r.params.index))),page(r.query.get('offset')))},
 {method:'GET',path:'/workspace/conversations/:thread/:messageId/artifacts/:index/revisions/:revision',handler:async(c,r)=>revision(c,await origin(c,r.params.thread,r.params.messageId,Number(parse(indexS,r.params.index))),Number(parse(z.string().regex(/^\d{1,9}$/),r.params.revision)))},
 {method:'POST',path:'/workspace/conversations/:thread/:messageId/artifacts/:index/revisions',idempotency:'required',handler:async(c,r)=>save(c,await origin(c,r.params.thread,r.params.messageId,Number(parse(indexS,r.params.index))),parse(editS,r.body),r.op!)},
 {method:'POST',path:'/workspace/conversations/:thread/:messageId/artifacts/:index/restore',idempotency:'required',handler:async(c,r)=>{
  const p=parse(restoreS,r.body),o=await origin(c,r.params.thread,r.params.messageId,Number(parse(indexS,r.params.index)));
  let title=o.original.title,body=o.original.body,restoredProvenance:ArtifactProvenance=[];const restoredGuards:NonNullable<Plan['guards']>=[];
  if(p.revision){const row=await c.db.prepare("SELECT data FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL AND json_extract(data,'$.revision')=? LIMIT 1").bind(c.owner,KIND.workspaceArtifactRevision,o.id,p.revision).first<{data:string}>();
   if(!row)uFail('NOT_FOUND','找不到这个成果版本。');const old=parse(workspaceArtifactRevisionSchema,JSON.parse(row.data));await provenance(c,old.provenance,restoredGuards);title=old.title;body=old.body;restoredProvenance=old.provenance??[];
  }
  return save(c,o,{baseVersion:p.baseVersion,originHash:p.originHash,title,body},r.op!,p.revision,{provenance:restoredProvenance,guards:restoredGuards});
 }},
]);

/** Metadata-only safe source for a person's experience record; never archives the deliverable body. */
export async function artifactExperienceSource(c:Ctx,target:{thread:string;messageId:string;index:number}){
 const o=await origin(c,target.thread,target.messageId,target.index),v=view(o),checked=await readArtifactForRevision(c,target.thread,{messageId:target.messageId,index:target.index,baseVersion:v.version,originHash:v.originHash});
 return{hash:checked.target.contentHash,revision:v.version,recordId:o.id,guards:checked.guards,title:v.title,sample:!!(o.message.data as any).sample};
}
