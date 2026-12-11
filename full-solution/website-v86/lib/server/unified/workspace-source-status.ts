import {TASK_MATERIAL_EXCERPT_LIMIT} from '../../unified/task-materials';
import {sourceLanguageTag} from '../../unified/source-review';
// Metadata-only impact view plus exact permitted citation excerpts. No fetching or model calls on GET.
import {addRoutes} from './api';
import {get,need,type Ctx} from './db';
import {currentTask,taskMaterialSnapshot} from './task-materials';
import {KIND,type ChunkData,type MaterialData} from '../../unified/domain';
import {workspaceMessageAuthority} from './student-admissions';
import {workspaceArtifactReadable} from './workspace-artifacts';
import {quoteMatches} from '../../unified/professional-evidence';
import {evidenceDocuments,professionalEvidencePinsCurrent} from './professional-evidence';
import {uFail} from '../../unified/errors';
import {pageCursor,readPageCursor} from './workspace-pages';

async function sourceStatus(c:Ctx,thread:string,query:URLSearchParams){
 const {row,context}=await currentTask(c,thread),snapshot=await taskMaterialSnapshot(c,context.taskMaterials),cursor=readPageCursor(query.get('cursor'),c.owner,'source-status:'+thread,'');
 const messages=(await c.db.prepare(`SELECT id,version,data,created_at FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL ${cursor?'AND (created_at<? OR (created_at=? AND id<?))':''} ORDER BY created_at DESC,id DESC LIMIT 21`).bind(c.owner,KIND.workspaceMessage,thread,...(cursor?[cursor.stamp,cursor.stamp,cursor.id]:[])).all<any>()).results;
 const items=[];const checks=new Map<string,Promise<unknown>>();
 const selectedById=new Map((context.taskMaterials??[]).map(p=>[p.id,p]));
 for(const r of messages.slice(0,20)){const m=JSON.parse(r.data);let readable=false;try{await workspaceMessageAuthority(c,m,m.archiveHash);readable=true;}catch{}
  const saved=(await c.db.prepare('SELECT id,data FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL AND json_extract(data,\'$.messageId\')=?').bind(c.owner,KIND.workspaceArtifact,thread,r.id).all<any>()).results;
  let blockedSaved=0;for(const a of saved)if(!await workspaceArtifactReadable(c,JSON.parse(a.data),checks))blockedSaved++;
  // Versions and scope changes are safe metadata; withdrawn original titles/quotes/bodies never enter this view.
  const sourceChanges=[];
  for(const old of m.taskMaterials??[]){const current=selectedById.get(old.id),view=snapshot.materials.find(p=>p.id===old.id);if(!current||current.grantId!==old.grantId||current.version!==old.version||!view?.available)sourceChanges.push({id:old.id,oldVersion:old.version,currentVersion:current?.version??null,available:!!view?.available,reason:!current?'withdrawn':current.version!==old.version?'version_changed':current.grantId!==old.grantId?'scope_changed':'unavailable'});}
  for(const pin of m.agent?.evidencePins??[]){const cacheKey='source-review:'+JSON.stringify(pin);if(!checks.has(cacheKey))checks.set(cacheKey,professionalEvidencePinsCurrent(c,[pin]));if(!await checks.get(cacheKey)){const live=await get<any>(c,KIND.workspaceEvidenceCheck,'pec-'+pin.documentId);sourceChanges.push({id:pin.documentId,oldVersion:pin.checkVersion,currentVersion:live?.version??null,available:false,reason:'reference_changed'});}}
  items.push({messageId:r.id,at:r.created_at,state:m.state,readable,blockedSaved,sourceChanges,artifacts:(m.deliverables??[]).map((a:any,index:number)=>({index,available:readable,...(readable?{title:a.title}:{})})),citations:readable?m.answer?.citations?.length??0:0});
 }
 return{version:row.version,materials:snapshot.materials.map(m=>({...m,title:m.available?m.title:''})),canReview:snapshot.materials.every(m=>m.available),items,nextCursor:messages.length>20?pageCursor(c.owner,'source-status:'+thread,'',messages[19]):null};
}
async function evidence(c:Ctx,thread:string,messageId:string){
 await currentTask(c,thread);const message=await need<any>(c,KIND.workspaceMessage,messageId);if(message.parentId!==thread)return{available:false,citations:[]};
 try{await workspaceMessageAuthority(c,message.data,message.data.archiveHash);}catch{return{available:false,citations:[]};}
 const citations=[];
 let observations:any[]=[];
 if(message.data.jobId){const job=await c.db.prepare('SELECT checkpoint FROM u_jobs WHERE owner=? AND id=? AND target_id=?').bind(c.owner,message.data.jobId,messageId).first<{checkpoint:string}>();if(job)try{observations=JSON.parse(job.checkpoint)?.observations??[];}catch{}}
 for(const cite of message.data.answer?.citations??[]){
  let text='',page:number|null=null,url:string|null=null,at:string|null=null,version:number|null=null,hash:string|null=null,partial=true,language:string|null=null;
  if(cite.sourceId.startsWith('material:')){
   const id=cite.sourceId.slice(9),pin=message.data.taskMaterials?.find((p:any)=>p.id===id),m=pin?await get<MaterialData>(c,KIND.material,id):null;
   if(m&&m.version===pin.version){const chunks=(await c.db.prepare('SELECT data FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL ORDER BY CAST(json_extract(data,\'$.index\') AS INTEGER)').bind(c.owner,KIND.chunk,id).all<{data:string}>()).results.map(r=>JSON.parse(r.data) as ChunkData);text=chunks.map(x=>x.text).join('').slice(0,TASK_MATERIAL_EXCERPT_LIMIT);page=chunks.find(x=>quoteMatches(x.text,cite.quote))?.page??null;url=m.data.source?.finalUrl??m.data.source?.url??null;at=m.data.source?.fetchedAt??m.createdAt;version=m.version;hash=m.data.hash;partial=m.data.parse.truncated||(m.data.parse.chars??0)>text.length;}
  }else{
   const observation=observations.find(o=>o.status==='completed'&&o.sources?.some((s:any)=>s.id===cite.sourceId)),source=observation?.sources?.find((s:any)=>s.id===cite.sourceId),link=observation?.links?.find((s:any)=>s.id===cite.sourceId);
   if(source&&link){text=source.text;url=link.url;at=link.fetchedAt;partial=link.partial;}
  }
  // An unlocatable quote is never presented as verified, even if a model supplied it.
  const matched=!!text&&quoteMatches(text,cite.quote);
  if(matched&&cite.sourceId.startsWith('material:')){const material=await get<MaterialData>(c,KIND.material,cite.sourceId.slice(9));language=sourceLanguageTag(material?.data.parse.language);}
  citations.push({sourceId:cite.sourceId,title:cite.title,quote:matched?cite.quote:null,matched,page,url,at,version,hash,partial,language,scope:'quoted_excerpt_only'});
 }
 return{available:true,messageId,citations};
}
async function impact(c:Ctx,id:string,query:URLSearchParams){
 if(!evidenceDocuments.some(d=>d.id===id))uFail('NOT_FOUND','当前状态不允许这项操作。请刷新查看最新状态。');
 const cursor=readPageCursor(query.get('cursor'),c.owner,'evidence-impact:'+id,'');
 const rows=(await c.db.prepare(`SELECT r.id,r.parent_id,r.data,r.created_at FROM u_records r WHERE r.owner=? AND r.kind=? AND r.deleted_at IS NULL AND EXISTS (SELECT 1 FROM json_each(json_extract(r.data,'$.agent.evidencePins')) p WHERE json_extract(p.value,'$.documentId')=?) ${cursor?'AND (r.created_at<? OR (r.created_at=? AND r.id<?))':''} ORDER BY r.created_at DESC,r.id DESC LIMIT 21`).bind(c.owner,KIND.workspaceMessage,id,...(cursor?[cursor.stamp,cursor.stamp,cursor.id]:[])).all<any>()).results;
 const items=[];for(const r of rows.slice(0,20)){const data=JSON.parse(r.data);let readable=false;try{await workspaceMessageAuthority(c,data,data.archiveHash);readable=true;}catch{}items.push({thread:r.parent_id,messageId:r.id,at:r.created_at,readable,artifacts:readable?data.deliverables?.length??0:0});}
 return{documentId:id,items,nextCursor:rows.length>20?pageCursor(c.owner,'evidence-impact:'+id,'',rows[19]):null};
}
addRoutes([
 {method:'GET',path:'/workspace/evidence/:documentId/impact',handler:(c,r)=>impact(c,r.params.documentId,r.query)},
 {method:'GET',path:'/workspace/conversations/:thread/source-status',handler:(c,r)=>sourceStatus(c,r.params.thread,r.query)},
 {method:'GET',path:'/workspace/conversations/:thread/:messageId/evidence',handler:(c,r)=>evidence(c,r.params.thread,r.params.messageId)},
]);
