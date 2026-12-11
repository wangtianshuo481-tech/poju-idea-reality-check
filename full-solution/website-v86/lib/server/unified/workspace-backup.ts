// Server-held fingerprints permit a deliberately narrow, same-account historical restore.
// Neither the export JSON nor a client-supplied hash can mint a fingerprint. No draft text is retained here.
import {KIND} from '../../unified/domain';
import {canonical} from '../../unified/skill-schema';
import {at,commit,get,recordVersionGuard,sha256,type Ctx,type Plan} from './db';
import {taskMethodSnapshot} from './task-methods';
import type {Statement} from '../store';

export const WORKSPACE_BACKUP_PREFIX='workspace.backup.v1.';
/** A later privacy grant/withdrawal must not be reset by replaying a pre-change export. */
export function invalidateWorkspaceBackupContext(c:Ctx,thread:string):NonNullable<Plan['extra']>[number]{
 return(gate,vals)=>c.db.prepare(`DELETE FROM u_settings WHERE owner=? AND substr(name,1,?)=?${thread==='shared'?'':" AND json_extract(data,'$.thread')=?"} AND ${gate}`)
  .bind(c.owner,WORKSPACE_BACKUP_PREFIX.length,WORKSPACE_BACKUP_PREFIX,...(thread==='shared'?[]:[thread]),...vals);
}
type Row={kind:string;id:string;parent_id:string;case_id:string;version:number;state:string;created_at?:string;updated_at?:string;deleted_at?:string|null;data:any};
type Fingerprint={thread:string;messageId:string;messageHash:string;method?:{kind:'guide';id:string;revision:string;grantId:string};localPrivacy:number;sharedPrivacy:number};
type Group={message:Row;artifacts:Row[];rows:Row[]};
const proofName=(hash:string)=>WORKSPACE_BACKUP_PREFIX+'read.'+hash;
const manifestName=(hash:string)=>WORKSPACE_BACKUP_PREFIX+'graph.'+hash;
const digest=(value:unknown)=>sha256(canonical(value));
function groups(rows:Row[]):Group[]{
 const messages=new Map(rows.filter(r=>r.kind===KIND.workspaceMessage).map(r=>[r.id,r]));
 const byArtifact=new Map<string,Row[]>(),histories=new Map<string,Row[]>();
 for(const row of rows)if(row.kind===KIND.workspaceArtifactRevision){const history=histories.get(row.parent_id)??[];history.push(row);histories.set(row.parent_id,history);}
 for(const row of rows)if(row.kind===KIND.workspaceArtifact)byArtifact.set(row.id,[row,...(histories.get(row.id)??[])]);
 return [...byArtifact.values()].flatMap(artifacts=>{const message=messages.get(artifacts[0].data.messageId);return message?[{message,artifacts,rows:[message,...artifacts].sort((a,b)=>(a.kind+':'+a.id).localeCompare(b.kind+':'+b.id))}]:[];});
}
function cleanContext(data:any){return !!data&&!data.allowAI&&!(data.entries??[]).some((e:any)=>e.allowAI)&&!(data.taskMaterials??[]).length&&!(data.taskSelves??[]).length;}
function cleanMessage(message:any){
 return message.state==='ready'&&!message.sample&&!(message.taskMaterials??[]).length&&(!message.taskMethod||message.taskMethod.kind==='guide')&&
  !(message.agent?.references??[]).length&&!(message.agent?.evidencePins??[]).length&&!(message.agent?.sources??[]).length&&!(message.answer?.citations??[]).length&&
  !(message.agent?.receipts??[]).length&&
  !message.revisionTarget&&!message.revisionProposal&&!message.appliedRevision;
}
function privacyIndex(rows:Row[]){
 const contexts=new Map<string,Row>(),blocked=new Set<string>();
 for(const row of rows){
  if(row.kind===KIND.workspaceContext){contexts.set(row.id,row);if(row.deleted_at||!cleanContext(row.data))blocked.add(row.id);}
  if(row.kind===KIND.workspaceContextDecision&&(!cleanContext(row.data.before)||!cleanContext(row.data.after)))blocked.add(row.parent_id);
 }
 const values=new Map<string,{localPrivacy:number;sharedPrivacy:number}>();
 if(blocked.has('shared'))return values;
 const sharedPrivacy=Number(contexts.get('shared')?.data.privacyRevision??0);
 for(const [thread,row]of contexts)if(row.data.standalone&&!blocked.has(thread))values.set(thread,{localPrivacy:Number(row.data.privacyRevision??0),sharedPrivacy});
 return values;
}
function immutableFingerprint(row:Fingerprint){return{thread:row.thread,messageId:row.messageId,messageHash:row.messageHash,...(row.method?{method:row.method}:{}),localPrivacy:row.localPrivacy,sharedPrivacy:row.sharedPrivacy};}
function settingStatement(c:Ctx,name:string,value:Fingerprint,manifest:{name:string;version:number;data:string},importMark:string){
 // Privacy changes can invalidate a manifest after prepare but before this import batch. They must never be followed
 // by an unconditional proof re-creation. The owner lock also binds this write to the import that checked the graph.
 return c.db.prepare(`INSERT OR IGNORE INTO u_settings(owner,name,version,data,updated_at) SELECT ?,?,1,?,?
  WHERE EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=? AND version=? AND data=?)
   AND EXISTS(SELECT 1 FROM u_ops WHERE owner=? AND scope='account.import' AND key='lock' AND request_hash=?)`)
  .bind(c.owner,name,JSON.stringify(immutableFingerprint(value)),at(c),c.owner,manifest.name,manifest.version,manifest.data,c.owner,importMark);
}
async function currentContexts(c:Ctx,thread:string,expected?:Pick<Fingerprint,'localPrivacy'|'sharedPrivacy'>){
 const local=await get<any>(c,KIND.workspaceContext,thread),shared=await get<any>(c,KIND.workspaceContext,'shared');
 if(!local?.data.standalone||!cleanContext(local.data)||shared&&!cleanContext(shared.data))return null;
 const localPrivacy=Number(local.data.privacyRevision??0),sharedPrivacy=Number(shared?.data.privacyRevision??0);
 if(expected&&(expected.localPrivacy!==localPrivacy||expected.sharedPrivacy!==sharedPrivacy))return null;
 const guards:NonNullable<Plan['guards']>=[recordVersionGuard(c.owner,KIND.workspaceContext,thread,local.version),shared?recordVersionGuard(c.owner,KIND.workspaceContext,'shared',shared.version):{sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL)',vals:[c.owner,KIND.workspaceContext,'shared']}];
 return{localPrivacy,sharedPrivacy,guards};
}

/** Only artifact reads provide this server-issued hash; it never re-enables the model's current conversation. */
export async function restoredWorkspaceAuthority(c:Ctx,message:any,archiveHash?:string){
 if(c.demo||!archiveHash||!/^[a-f0-9]{64}$/.test(archiveHash)||!cleanMessage(message))return null;
 const name=proofName(archiveHash),stored=await c.db.prepare('SELECT version,data FROM u_settings WHERE owner=? AND name=?').bind(c.owner,name).first<{version:number;data:string}>();
 if(!stored)return null;
 const proof=JSON.parse(stored.data) as Fingerprint;
 if(proof.thread!==message.thread||proof.messageHash!==await digest(message)||canonical(proof.method??null)!==canonical(message.taskMethod??null))return null;
 const contexts=await currentContexts(c,message.thread,proof);if(!contexts)return null;
 if(proof.method&&!(await taskMethodSnapshot(c,proof.method)).method)return null;
 return{archiveHash,contextCurrent:false,guards:[...contexts.guards,{sql:'EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=? AND version=? AND data=?)',vals:[c.owner,name,stored.version,stored.data]}]};
}

/** Called only with the final, permission-filtered account export. Store hashes, never the graph's text. */
export async function rememberWorkspaceBackup(c:Ctx,rows:Row[]){
 if(c.demo)return;
 const privacyByThread=privacyIndex(rows),contextsByThread=new Map<string,ReturnType<typeof currentContexts>>();
 for(const group of groups(rows)){
  const message=group.message.data,privacy=privacyByThread.get(message.thread);
  if(!privacy||!cleanMessage(message)||group.artifacts.some(r=>(r.data.provenance??[]).length))continue;
  let pending=contextsByThread.get(message.thread);if(!pending){pending=currentContexts(c,message.thread);contextsByThread.set(message.thread,pending);}const contexts=await pending;if(!contexts)continue;
  if(message.taskMethod&&!(await taskMethodSnapshot(c,message.taskMethod)).method)continue;
  const saved=group.artifacts.find(r=>r.kind===KIND.workspaceArtifact)!;
  // A restored proof can be exported again after a legitimate save; it remains subject to current privacy guards.
  const restored=await restoredWorkspaceAuthority(c,message,saved.data.authorityHash);
  if(!restored&&(privacy.localPrivacy||privacy.sharedPrivacy))continue;
  let authority;try{authority=await(await import('./student-admissions')).workspaceMessageAuthority(c,message,saved.data.authorityHash);}catch{continue;}
  const graphHash=await digest({owner:c.owner,rows:group.rows});
  const value:Fingerprint={thread:message.thread,messageId:group.message.id,messageHash:await digest(message),...(message.taskMethod?{method:message.taskMethod}:{}),localPrivacy:privacy.localPrivacy,sharedPrivacy:privacy.sharedPrivacy};
  const name=manifestName(graphHash),data=JSON.stringify(immutableFingerprint(value)),guards=[...authority.guards,...contexts.guards,...group.rows.map(r=>recordVersionGuard(c.owner,r.kind,r.id,r.version))];
  try{await commit(c,{guards,extra:[(gate,vals)=>c.db.prepare(`INSERT OR IGNORE INTO u_settings(owner,name,version,data,updated_at) SELECT ?,?,1,?,? WHERE ${gate}`).bind(c.owner,name,data,at(c),...vals)]});}catch{/* A concurrent privacy/source change cannot issue a restore fingerprint. */}
 }
}

/** The caller inserts the returned statements with the import, then exposes the restored records. */
export async function prepareWorkspaceBackupRestore(c:Ctx,original:Row[],prepared:Row[],importMark?:string){
 const statements:Statement[]=[],allowed=new Set<string>();
 if(c.demo)return{statements,allowed};
 const preparedById=new Map(prepared.map(row=>[row.kind+':'+row.id,row])),privacyByThread=privacyIndex(prepared);
 for(const group of groups(original)){
  if(!cleanMessage(group.message.data)||group.artifacts.some(r=>(r.data.provenance??[]).length))continue;
  const graphHash=await digest({owner:c.owner,rows:group.rows}),name=manifestName(graphHash);
  const stored=await c.db.prepare('SELECT version,data FROM u_settings WHERE owner=? AND name=?').bind(c.owner,name).first<{version:number;data:string}>();
  if(!stored)continue;
  const manifest=JSON.parse(stored.data) as Fingerprint;
  if(manifest.messageHash!==await digest(group.message.data)||manifest.thread!==group.message.parent_id||manifest.messageId!==group.message.id)continue;
  if(manifest.method&&!(await taskMethodSnapshot(c,manifest.method)).method)continue;
  const privacy=privacyByThread.get(manifest.thread),message=preparedById.get(KIND.workspaceMessage+':'+manifest.messageId);
  if(!privacy||!message)continue;
  // originHash includes the original basisHash. Keep it only for a server-verified complete graph.
  message.data.basisHash=group.message.data.basisHash;
  const proof:Fingerprint={...manifest,...privacy,messageHash:await digest(message.data)},proofHash=await digest({owner:c.owner,graphHash,proof});
  if(importMark)statements.push(settingStatement(c,proofName(proofHash),proof,{name,...stored},importMark));
  for(const row of group.artifacts){const target=preparedById.get(row.kind+':'+row.id);if(target&&row.kind===KIND.workspaceArtifact)target.data.authorityHash=proofHash;}
  allowed.add(manifest.messageId);
 }
 return{statements,allowed};
}
