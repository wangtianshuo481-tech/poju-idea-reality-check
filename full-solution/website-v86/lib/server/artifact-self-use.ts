// Old drafts after switching selves (2026-11-08). A draft written while self A supplied context may carry
// text taken from A's materials (e.g. the project line of a résumé). Rules agreed with the owner:
//  - viewing a draft, its versions or old replies is always allowed and calls no model (nothing here runs on reads);
//  - sending a draft's text to the AI while another self, or no self, is linked needs the owner to confirm that draft once;
//    the confirmation is kept on the draft and covers the selves it names; a new version written with yet another self
//    asks again;
//  - after confirming, only the draft's text goes out: not the original material, not the other self's replies
//    (task-self-context.ts already leaves those out).
// Which selves wrote a version is worked out from records the task already keeps: the owner's request message for an AI
// original (selfContext), the feedback record for an applied revision (writtenWith), the classic suggestion or long-report
// attempt (assignment). The owner's own edits add no self.
import type {TemporaryTask} from '../temporary-task-types';
import type {TemporaryArtifact} from '../temporary-artifact-types';
import type {Self} from '../world-types';
import {fail,object,type Database,type Meta} from './store';

type C={db:Database;owner:string};
export type DraftWriter={selfId:string;name:string;materials:{id:string;title:string}[]};
export type SelfUse={revisionId:string;current:string|null;writers:DraftWriter[];needs:DraftWriter[]};

/** Selves whose context was in the requests that wrote this version and the versions before it. */
export function draftWriters(t:TemporaryTask,a:TemporaryArtifact,revisionId:string=a.currentRevisionId){
 const out=new Map<string,{name:string;materials:Map<string,string>}>();
 const add=(selfId:string|null|undefined,name='',materials:{id:string;title:string}[]=[])=>{if(!selfId)return;const w=out.get(selfId)??{name:'',materials:new Map<string,string>()};if(name&&!w.name)w.name=name;for(const x of materials)w.materials.set(x.id,x.title);out.set(selfId,w);};
 const at=a.revisions.findIndex(r=>r.id===revisionId),chain=a.revisions.slice(0,at<0?a.revisions.length:at+1);
 for(const r of chain){
  if(r.editor==='original'&&!a.sourceKind){const msg=t.messages.find(x=>x.id===a.sourceMessageId),ask=msg?t.messages.find(x=>x.role==='user'&&x.runId===msg.runId):undefined,sc=ask?.selfContext;if(sc)add(sc.selfId,sc.name,sc.materials.map(x=>({id:x.id,title:x.title})));}
  else if(r.editor==='feedback'){const w=t.navigator?.feedback.find(f=>f.id===r.feedbackId)?.writtenWith;if(w)add(w.selfId,w.name,w.materials);}
  else if(r.editor==='ai')add(a.suggestions.find(s=>s.id===r.suggestionId)?.assignment?.selfId);
  else if(r.editor==='section')add((a.longReport?.attempts.find(x=>x.id===r.attemptId) as {assignment?:{selfId:string}|null}|undefined)?.assignment?.selfId);
 }
 return out;
}

/** Who wrote the version, which self is linked now, and which writers still need the owner's confirmation. Read only. */
export async function selfUse(c:C,m:Meta,t:TemporaryTask,a:TemporaryArtifact,revisionId:string=a.currentRevisionId):Promise<SelfUse>{
 const current=t.assignment?.selfId??null,consented=new Set((a.selfConsents??[]).flatMap(x=>x.selfIds)),writers:DraftWriter[]=[];
 for(const [selfId,w] of draftWriters(t,a,revisionId)){let name=w.name;if(!name){const s=await object<Self>(c.db,m,'self',selfId);name=s&&!s.trashedAt?s.name:'已不在的分身';}
  writers.push({selfId,name:name.slice(0,80),materials:[...w.materials].map(([id,title])=>({id,title:title.slice(0,180)})).slice(0,3)});}
 return{revisionId,current,writers,needs:writers.filter(w=>w.selfId!==current&&!consented.has(w.selfId))};
}

export function selfUseMessage(title:string,needs:DraftWriter[]){
 const names=needs.map(w=>'「'+w.name+'」').join(''),mats=[...new Set(needs.flatMap(w=>w.materials.map(x=>'《'+x.title+'》')))];
 return `《${title}》是参考${names}写的，里面可能带有该分身里的目标${mats.length?`和资料${mats.join('')}`:''}的内容。交给 AI 前需要你先确认这份稿（每份稿确认一次）；确认后只交稿件正文，不附原始资料。这次没有调用 AI，旧稿没有发送。`;
}

/** Every AI request that carries a draft's text calls this before reserving the run. Refs without a revision use the current one. */
export async function requireSelfUse(c:C,m:Meta,t:TemporaryTask,refs:{artifactId:string;revisionId?:string}[]){
 const seen=new Set<string>();
 for(const r of refs){const key=r.artifactId+':'+(r.revisionId??'');if(seen.has(key))continue;seen.add(key);
  // A missing draft is refused by the caller's own checks.
  const a=await object<TemporaryArtifact>(c.db,m,'temporary_artifact',r.artifactId);if(!a||a.taskId!==t.id)continue;
  const u=await selfUse(c,m,t,a,r.revisionId??a.currentRevisionId);if(u.needs.length)fail(409,'artifact_self_consent',selfUseMessage(a.title,u.needs));}
}
