import {materialSourceSegments} from '../material-provenance';
import type {TemporaryTask} from '../temporary-task-types';
import type {GroundingSource} from '../grounding-types';
import {validateReplyEvidence} from './reply-reliability';
import {validateGrounding,projectGrounding,draftSourceId} from './grounding';
import type {TemporaryArtifact} from '../temporary-artifact-types';
import {fail,sha} from './store';
/** The linked self's goals and materials this request recorded (fingerprints only). Text is shown only when it is still unchanged. */
function selfSources(owner:TemporaryTask['messages'][number]|undefined,texts?:ReadonlyMap<string,string>):GroundingSource[]{
 const r=owner?.selfContext;if(!r)return[];const note='来自关联分身「'+r.name+'」；位置正确不代表支持结论。';
 return[...r.materials.map(x=>({id:x.id,kind:'source' as const,text:texts?.get(x.id)??'',title:'分身资料《'+x.title+'》',readable:texts?.has(x.id)??false,note})),...r.goals.map(x=>({id:x.id,kind:'memory' as const,text:texts?.get(x.id)??'',title:'分身里你确认的目标或条件',readable:texts?.has(x.id)??false,note}))];
}
function sources(task:TemporaryTask,message:TemporaryTask['messages'][number],artifacts:readonly TemporaryArtifact[]=[],texts?:ReadonlyMap<string,string>):GroundingSource[]{
 const index=task.messages.indexOf(message),owner=task.messages.find(m=>m.runId===message.runId&&m.role==='user');
 // The result version the owner explicitly sent with this request, with the same identity used when it was quoted.
 const ref=owner?.artifactRef,revision=ref?artifacts.find(a=>a.id===ref.artifactId)?.revisions.find(r=>r.id===ref.revisionId):undefined;
 const chosen:GroundingSource[]=revision?[{id:draftSourceId(revision.id),kind:revision.editor==='owner'?'owner':'ai',text:revision.content,title:revision.editor==='owner'?'本人修改的成果':'AI成果稿',note:'本次明确选择的成果版本；位置正确不代表支持结论。'}]:[];
 // Earlier result versions supplied with that request, recorded by version and fingerprint when it was sent.
 for(const p of owner?.priorArtifactRefs??[]){const r=artifacts.find(a=>a.id===p.artifactId)?.revisions.find(x=>x.id===p.revisionId&&x.contentHash===p.contentHash);if(r&&!chosen.some(s=>s.id===draftSourceId(r.id)))chosen.push({id:draftSourceId(r.id),kind:r.editor==='owner'?'owner':'ai',text:r.content,title:r.editor==='owner'?'早前本人修改的成果':'早前AI成果稿',note:'这次请求一并供给的早前成果版本；位置正确不代表支持结论。'});}
 return[...chosen,...selfSources(owner,texts),...(message.method?.sources.map(s=>({id:s.id,kind:'creator' as const,text:'',title:s.title,readable:false,note:'方法参考原文受限，仅核对指纹，不在本页披露。'}))??[]),...(owner?[{id:null,kind:'input' as const,text:owner.text,title:'本轮本人原话'}]:[]),...task.messages.slice(0,owner?task.messages.indexOf(owner):index).map(m=>({id:m.id,kind:m.role==='user'?'owner' as const:'ai' as const,text:m.text,title:m.role==='user'?'任务中的本人原话':'任务中的AI旧稿'})),...(task.materials??[]).map(m=>({id:m.id,kind:'source' as const,text:m.text,title:m.title,note:m.selected?'本任务保存的所选文字，不代表完整原件。':'已取消选择，原文仅供回看，不会因此重新供给模型。'}))];
}
export async function validateTaskEvidence(task:TemporaryTask,onlyMessageId?:string,artifacts:readonly TemporaryArtifact[]=[]){
 const selected=task.messages.filter(m=>m.replyEvidence&&(!onlyMessageId||m.id===onlyMessageId));
 const allSegments=(await Promise.all((task.materials??[]).filter(m=>selected.some(s=>s.materialIds?.includes(m.id))).map(m=>materialSourceSegments(m.id,m.text,m.provenance)))).flat();
 for(const message of selected)if(message.replyEvidence){if(message.role!=='assistant')fail(400,'backup_grounding','本人消息不能冒充AI依据记录。');await validateReplyEvidence(message.replyEvidence,message.text);
  const catalog=sources(task,message,artifacts);const segments=allSegments.filter(s=>message.materialIds?.includes(s.sourceId));
  for(const b of message.replyEvidence.blocks){if(b.sourceIds.some(id=>!catalog.some(s=>s.id===id)||(task.materials??[]).some(m=>m.id===id)&&!message.materialIds?.includes(id))||b.segmentIds.some(id=>!segments.some(s=>s.id===id&&b.sourceIds.includes(s.sourceId))))fail(400,'backup_grounding','任务依据引用不属于这条消息可核对的历史与资料范围。');}
  const own=task.messages.find(m=>m.runId===message.runId&&m.role==='user')?.selfContext;
  await validateGrounding(message.replyEvidence,async id=>{const restricted=message.method?.sources.find(s=>s.id===id);if(restricted)return{hash:restricted.hash,chars:restricted.chars,kind:'creator' as const};const fromSelf=own?.materials.find(x=>x.id===id)??own?.goals.find(x=>x.id===id);if(fromSelf)return{hash:fromSelf.hash,chars:fromSelf.chars,kind:own!.materials.some(x=>x.id===id)?'source' as const:'memory' as const};const s=catalog.find(s=>s.id===id);if(!s||s.kind==='source'&&!message.materialIds?.includes(id!))return;return{hash:await sha(s.text),chars:s.text.length,kind:s.kind,text:s.text};});
 }
 return allSegments;
}
export async function taskEvidence(task:TemporaryTask,messageId:string,artifacts:readonly TemporaryArtifact[]=[],selfTexts?:ReadonlyMap<string,string>){const m=task.messages.find(m=>m.id===messageId&&m.role==='assistant');if(!m)fail(404,'temporary_evidence_missing','没有找到这项任务内的AI回复。');const pages=await validateTaskEvidence(task,m.id,artifacts);return{messageId:m.id,text:m.text,evidence:m.replyEvidence??null,grounding:await projectGrounding(m.replyEvidence,sources(task,m,artifacts,selfTexts),pages),note:'本页可回看的原句不等于后续已授权；核对不会调用模型或发送消息。'};}
