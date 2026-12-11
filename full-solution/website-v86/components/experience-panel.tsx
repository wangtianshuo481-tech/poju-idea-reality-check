'use client';
import {useEffect,useRef,useState} from 'react';
import type {StudioWorld} from '../lib/studio-types';
import type {TemporaryTask} from '../lib/temporary-task-types';
import {FEEDBACK_ORIGINS,FEEDBACK_OUTCOMES,CONDITION_VERDICTS,APPLICATION_OUTCOMES,MAX_ADOPTED_PER_TASK,scopeKey,type Experience,type ExperienceFeedback,type ExperienceApplication,type ApplicationState} from '../lib/experience-types';
import './experience-panel.css';

type Request=(path:string,body?:unknown,method?:string)=>Promise<any>;
type App=ExperienceApplication&{state:ApplicationState;stateText:string;influence:{replies:string[];artifacts:{artifactId:string;title:string;via:'reply'|'target'}[]}};
type Data={feedback:ExperienceFeedback[];experiences:Experience[];applications:App[]};
type ArtifactLite={id:string;title:string;currentRevisionId:string;revisions:{id:string;content:string}[]};
type Judge={verdict:'met'|'not_met'|'unknown';source:string;quote:string};
const opId=()=>crypto.randomUUID();
const errorText=(e:unknown)=>e instanceof Error?e.message:'未能确认操作，请刷新后核对。';
const lines=(s:string)=>s.split('\n').map(x=>x.trim()).filter(Boolean);
async function sha256(text:string){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}
const blankDraft={title:'',context:'',approach:'',interpretation:'',helped:'',failed:'',limits:'',required:'',counter:'',unknowns:'',counterexamples:''};
type Draft=typeof blankDraft;
function draftFields(d:Draft){
 const conditions=[...lines(d.required).map(text=>({kind:'required' as const,text})),...lines(d.counter).map(text=>({kind:'counter' as const,text}))].map((c,i)=>({id:'c'+(i+1),...c}));
 return{title:d.title.trim(),context:d.context.trim(),approach:d.approach.trim(),interpretation:d.interpretation.trim(),helped:d.helped.trim(),failed:d.failed.trim(),limits:d.limits.trim(),conditions,unknowns:lines(d.unknowns),counterexamples:lines(d.counterexamples)};
}
function draftFrom(e:Experience):Draft{const f=e.revisions.at(-1)!.fields;return{title:f.title,context:f.context,approach:f.approach,interpretation:f.interpretation,helped:f.helped,failed:f.failed,limits:f.limits,required:f.conditions.filter(c=>c.kind==='required').map(c=>c.text).join('\n'),counter:f.conditions.filter(c=>c.kind==='counter').map(c=>c.text).join('\n'),unknowns:f.unknowns.join('\n'),counterexamples:f.counterexamples.join('\n')};}
/** One choosable passage per non-empty line of a result version, with exact offsets (capped at the 3000-character target limit). */
export function resultParagraphs(content:string){const out:{start:number;end:number;text:string}[]=[],re=/[^\n]+/g;let m:RegExpExecArray|null;
 while((m=re.exec(content))){const raw=m[0],text=raw.trim();if(!text)continue;const start=m.index+(raw.length-raw.trimStart().length),end=Math.min(start+text.length,start+3000);out.push({start,end,text:content.slice(start,end)});}
 return out;}
const snip=(s:string,n=36)=>s.length>n?s.slice(0,n)+'…':s;
const STATUS_TEXT:Record<Experience['status'],string>={candidate:'候选：还没决定是否复用',active:'可复用：只在其他任务逐条核对条件后才会用',rejected:'不采用',withdrawn:'已撤回：不再用于任何任务'};

/** A quotable source in B: the owner's own words or a saved material. */
export type ExperienceSource={id:string;kind:'message'|'material';label:string;text:string};
/** B is either a temporary task or one avatar conversation (Self + topic; 'legacy' is the conversation without a topic). */
type Where={kind:'task';task:TemporaryTask}|{kind:'chat';selfId:string;topicId:string;sources:ExperienceSource[];refreshKey:number};

export function TaskExperiencePanel({world,task,request}:{world:StudioWorld;task:TemporaryTask;request:Request}){return ExperiencePanel({world,where:{kind:'task',task},request});}
export function ChatExperiencePanel({world,selfId,topicId,sources,refreshKey,request}:{world:StudioWorld;selfId:string;topicId:string;sources:ExperienceSource[];refreshKey:number;request:Request}){return ExperiencePanel({world,where:{kind:'chat',selfId,topicId,sources,refreshKey},request});}

function ExperiencePanel({world,where,request}:{world:StudioWorld;where:Where;request:Request}){
 const isTask=where.kind==='task',task=isTask?where.task:null,here=isTask?'本任务':'这段对话',bKey=isTask?scopeKey({taskId:where.task.id}):scopeKey({chat:{selfId:where.selfId,topicId:where.topicId}});
 const bBody=isTask?{taskId:where.task.id}:{chat:{selfId:where.selfId,topicId:where.topicId}},resultWord=isTask?'成果':'保留稿';
 const scope=`${world.ownerKey}:${world.generation}:${bKey}`,scopeRef=useRef(scope),busyRef=useRef(false);scopeRef.current=scope;
 const [open,setOpen]=useState(false),[data,setData]=useState<Data|null>(null),[artifacts,setArtifacts]=useState<ArtifactLite[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [fbArtifact,setFbArtifact]=useState(''),[fbText,setFbText]=useState(''),[fbOrigin,setFbOrigin]=useState<keyof typeof FEEDBACK_ORIGINS>('owner_report'),[fbOutcome,setFbOutcome]=useState<keyof typeof FEEDBACK_OUTCOMES>('helped'),[fbDate,setFbDate]=useState('');
 const [correcting,setCorrecting]=useState<string|null>(null),[correctText,setCorrectText]=useState('');
 const [basis,setBasis]=useState<string[]>([]),[draft,setDraft]=useState<Draft>(blankDraft),[revising,setRevising]=useState<string|null>(null),[reviseReason,setReviseReason]=useState(''),[statusReason,setStatusReason]=useState('');
 const [checking,setChecking]=useState<string|null>(null),[judges,setJudges]=useState<Record<string,Judge>>({}),[decisionReason,setDecisionReason]=useState(''),[outcomeVerdict,setOutcomeVerdict]=useState<keyof typeof APPLICATION_OUTCOMES>('helped'),[outcomeText,setOutcomeText]=useState('');
 const [targetArt,setTargetArt]=useState(''),[targetPara,setTargetPara]=useState(0);
 /** Results in B that a passage can be chosen from: task results, or this avatar's kept drafts (text = edit, else the kept reply). */
 const loadResults=async():Promise<ArtifactLite[]>=>{
  if(isTask)return((await request(`/api/temporary-tasks/${where.task.id}/artifacts`))?.items??[]).map((x:any)=>x.artifact).filter((a:any)=>a&&a.id&&Array.isArray(a.revisions));
  const page=await request(`/api/selves/${where.selfId}/manuscripts`),out:ArtifactLite[]=[];
  for(const item of (page?.items??[]).slice(0,20)){const d=await request(`/api/selves/${where.selfId}/manuscripts/${item.id}`),ms=d?.manuscript,fallback=d?.source?.event?.text;
   // The detail carries the kept reply of the current version only; an older version kept from another reply stays unknown here ('').
   const cur=ms?.revisions?.find((r:any)=>r.id===ms.currentRevisionId);
   if(ms?.id&&Array.isArray(ms.revisions))out.push({id:ms.id,title:ms.title,currentRevisionId:ms.currentRevisionId,revisions:ms.revisions.map((r:any)=>({id:r.id,content:r.content??(r.sourceEventId===cur?.sourceEventId?fallback:undefined)??''}))});}
  return out;};
 const load=async()=>{const at=scopeRef.current;try{const [all,list]=await Promise.all([request(`/api/experiences?generation=${world.generation}`),loadResults()]);if(at!==scopeRef.current)return;
   if(all?.ownerKey!==world.ownerKey||all?.generation!==world.generation||!Array.isArray(all.experiences)||!Array.isArray(all.applications)||!Array.isArray(all.feedback))throw Error('经验记录无法核对，请刷新。');
   setData({feedback:all.feedback,experiences:all.experiences,applications:all.applications});setArtifacts(list);if(!fbArtifact&&list[0])setFbArtifact(list[0].id);setError('');}catch(e){if(at===scopeRef.current)setError(errorText(e));}};
 useEffect(()=>{if(open)void load();},[open,scope,isTask?where.task.version:where.refreshKey]);
 const act=async(path:string,body:Record<string,unknown>,ok:string)=>{if(busyRef.current)return false;busyRef.current=true;setBusy(true);setNotice('');setError('');const at=scopeRef.current;
  try{await request(path,{generation:world.generation,operationId:opId(),...body},'POST');if(at!==scopeRef.current)return false;setNotice(ok);await load();return true;}catch(e){if(at===scopeRef.current)setError(errorText(e));return false;}finally{busyRef.current=false;setBusy(false);}};

 const title=isTask?'经验：记录用后反馈，或用上其他任务的经验':'经验：用上从任务里整理的经验';
 if(!open)return <details className="experience-panel" onToggle={e=>setOpen((e.currentTarget as HTMLDetailsElement).open)}><summary>{title}</summary></details>;
 const mine=task?(data?.feedback??[]).filter(f=>f.taskId===task.id):[],myExp=task?(data?.experiences??[]).filter(e=>e.sourceTaskId===task.id):[],appsHere=(data?.applications??[]).filter(a=>scopeKey(a)===bKey);
 const others=(data?.experiences??[]).filter(e=>e.sourceTaskId!==task?.id&&(e.status==='active'||appsHere.some(a=>a.experienceId===e.id)));
 const adoptedHere=appsHere.filter(a=>a.state==='adopted').length,unchecked=others.filter(e=>e.status==='active'&&!appsHere.some(a=>a.experienceId===e.id)).length;
 const ownSources:ExperienceSource[]=task?[...task.messages.filter(m=>m.role==='user').map(m=>({id:m.id,kind:'message' as const,label:'你说：'+m.text.slice(0,40),text:m.text})),...(task.materials??[]).map(m=>({id:m.id,kind:'material' as const,label:'资料：'+m.title,text:m.text}))]:(where as {sources:ExperienceSource[]}).sources;
 const effect=(e:Experience)=>{const apps=(data?.applications??[]).filter(a=>a.experienceId===e.id),out=apps.flatMap(a=>a.outcomes.map(o=>o.verdict)),ever=(d:'adopted'|'no_change')=>apps.filter(a=>a.decisions.some(x=>x.decision===d)).length,excluded=apps.filter(a=>a.checks.some(c=>c.result==='excluded')||a.decisions.some(x=>x.decision==='excluded')).length,pending=apps.filter(a=>['pending','needs_recheck','evidence_missing'].includes(a.state)).length;return `核对过${apps.length}处（任务或分身对话）：曾采用${ever('adopted')} · 适用但无需改动${ever('no_change')} · 判为不适用或排除${excluded} · 现在待核${pending}；用后结果：有帮助${out.filter(v=>v==='helped').length} · 没帮助${out.filter(v=>v==='no_help').length} · 用错${out.filter(v=>v==='wrong_transfer').length} · 负作用${out.filter(v=>v==='harmful').length}`;};

 const saveFeedback=async()=>{const a=artifacts.find(x=>x.id===fbArtifact);if(!a||!fbText.trim()){setError('请选择成果，并写下实际发生了什么。');return;}
  if(await act('/api/experiences/feedback',{taskId:task!.id,artifactId:a.id,revisionId:a.currentRevisionId,text:fbText.trim(),origin:fbOrigin,outcome:fbOutcome,...fbDate?{occurredOn:fbDate}:{}},'反馈已保存，对应这份成果当前版本；没有调用AI。'))setFbText('');};
 const saveExperience=async()=>{const fields=draftFields(draft);if(revising){const e=data!.experiences.find(x=>x.id===revising)!;if(!reviseReason.trim()){setError('请写明这次修改的原因。');return;}
   if(await act(`/api/experiences/${e.id}/revise`,{baseVersion:e.version,fields,reason:reviseReason.trim()},'经验已改为新版；已经用到的任务需要按新版重新核对。')){setRevising(null);setDraft(blankDraft);setReviseReason('');}return;}
  if(!basis.length){setError('请至少选一条反馈作为依据。');return;}
  if(await act('/api/experiences',{feedbackIds:basis,fields},'已保存为候选经验；在你采用之前不会用于任何任务。')){setDraft(blankDraft);setBasis([]);}};
 const setStatus=(e:Experience,status:Experience['status'],ok:string)=>act(`/api/experiences/${e.id}/status`,{baseVersion:e.version,baseStatus:e.status,status,reason:statusReason.trim()},ok).then(r=>{if(r)setStatusReason('');});
 const startCheck=(e:Experience)=>{const f=e.revisions.at(-1)!.fields;setChecking(e.id);setJudges(Object.fromEntries(f.conditions.map(c=>[c.id,{verdict:'unknown' as const,source:ownSources[0]?.id??'',quote:''}])));};
 const saveCheck=async(e:Experience)=>{const app=appsHere.find(a=>a.experienceId===e.id),f=e.revisions.at(-1)!.fields,judgements=[];
  for(const c of f.conditions){const j=judges[c.id]??{verdict:'unknown',source:'',quote:''};if(j.verdict==='unknown'){judgements.push({conditionId:c.id,verdict:'unknown'});continue;}
   const src=ownSources.find(s=>s.id===j.source),q=j.quote.trim(),start=src?src.text.indexOf(q):-1;
   if(!src||!q||start<0){setError(`“${c.text}”：请从${here}里你说过的话或资料中原样摘一句作为依据。`);return;}
   judgements.push({conditionId:c.id,verdict:j.verdict,evidence:{kind:src.kind,sourceId:src.id,start,end:start+q.length,quoteHash:await sha256(q)}});}
  if(await act(`/api/experiences/${e.id}/check`,{...bBody,experienceVersion:e.version,judgements,...app?{applicationVersion:app.version}:{}},'已保存这次核对；结果由条件自动判断，不会自动采用。'))setChecking(null);};
 const chosenArt=artifacts.find(x=>x.id===targetArt),chosenParas=chosenArt?resultParagraphs(chosenArt.revisions.find(r=>r.id===chosenArt.currentRevisionId)?.content??''):[];
 const decide=async(a:App,decision:'adopted'|'no_change'|'excluded',ok:string)=>{if(!decisionReason.trim()){setError('请写一句理由。');return;}
  let target:Record<string,unknown>|undefined;
  if(decision==='adopted'&&chosenArt){const p=chosenParas[targetPara];if(!p){setError(`请选择这条经验作用在${resultWord}的哪一段，或改为“不指定”。`);return;}
   target={artifactId:chosenArt.id,revisionId:chosenArt.currentRevisionId,start:p.start,end:p.end,selectionHash:await sha256(p.text)};}
  if(await act(`/api/experience-applications/${a.id}/decide`,{baseVersion:a.version,decision,reason:decisionReason.trim(),...target?{target}:{}},target?ok+`作用段落已记下，对应${resultWord}的当前版本。`:ok)){setDecisionReason('');setTargetArt('');setTargetPara(0);}};
 /** Where the latest adoption said it acts, read against the artifact as it is now. */
 const targetView=(a:App)=>{const t=a.decisions.filter(d=>d.decision==='adopted').at(-1)?.target;if(!t)return null;const art=artifacts.find(x=>x.id===t.artifactId),i=art?art.revisions.findIndex(r=>r.id===t.revisionId):-1;
  if(!art||i<0)return <p className="xp-muted">作用段落所在的{resultWord}已不在{here}里。</p>;
  const text=art.revisions[i].content.slice(t.start,t.end),cur=art.revisions.find(r=>r.id===art.currentRevisionId)?.content??'',changed=art.currentRevisionId!==t.revisionId;
  if(!text)return <p className="xp-muted">作用段落：「{art.title}」第{i+1}版（这一版的原文请打开{resultWord}查看）</p>;
  return <div className="xp-target" aria-label="作用段落"><p className="xp-muted">作用段落：「{art.title}」第{i+1}版</p><blockquote>{text}</blockquote>
   {changed&&<p className="xp-warn">{cur.includes(text)?`这份${resultWord}之后改过版本，这段文字仍原样在当前版本里。`:`这份${resultWord}之后改过，当前版本里已找不到这段原文。`}</p>}</div>;};
 const repair=(a:App,kind:'kept'|'excluded',ok:string)=>void act(`/api/experience-applications/${a.id}/repair`,{baseVersion:a.version,repair:kind,reason:decisionReason.trim()},ok);
 const outcome=(a:App)=>{if(!outcomeText.trim()){setError('请写下用后实际发生了什么。');return;}void act(`/api/experience-applications/${a.id}/outcome`,{baseVersion:a.version,verdict:outcomeVerdict,text:outcomeText.trim()},'用后结果已记录；失败和用错也会保留。').then(r=>{if(r)setOutcomeText('');});};
 const field=(k:keyof Draft,label:string,rows=2,hint='')=><label className="xp-field">{label}{hint&&<small>{hint}</small>}<textarea rows={rows} value={draft[k]} onChange={e=>{const v=e.target.value;setDraft(old=>({...old,[k]:v}));}} disabled={busy}/></label>;

 return <details className="experience-panel" open onToggle={e=>setOpen((e.currentTarget as HTMLDetailsElement).open)}><summary>{title}</summary>
  <p className="xp-muted">{isTask?'经验只在你逐条核对条件后才会用到另一项任务；':'在任务里整理的经验，只有你在这段对话里逐条核对条件并决定采用后，之后的回复才会参考；其他对话和其他分身不受影响。'}不会自动生效、不共享原任务的对话，也不会调用AI整理。 <button type="button" className="xp-link" disabled={busy} onClick={()=>void load()}>重新读取</button></p>
  {error&&<p role="alert" className="xp-error">{error}</p>}{notice&&<p role="status" className="xp-notice">{notice}</p>}
  {!data&&!error&&<p className="xp-muted">正在读取经验记录…</p>}
  {data&&<>
  {task&&<section aria-label="这项任务的成果用后怎样了"><h4>这项任务的成果用后怎样了</h4>
   {!artifacts.length?<p className="xp-muted">这项任务还没有成果；保存成果后可以记录实际反馈。</p>:<div className="xp-form">
    <label className="xp-field">对应的成果（当前版本）<select value={fbArtifact} onChange={e=>setFbArtifact(e.target.value)} disabled={busy}>{artifacts.map(a=><option key={a.id} value={a.id}>{a.title} · 第{a.revisions.findIndex(r=>r.id===a.currentRevisionId)+1}版</option>)}</select></label>
    <label className="xp-field">实际发生了什么（用你自己的话）<textarea rows={3} value={fbText} onChange={e=>setFbText(e.target.value)} disabled={busy}/></label>
    <div className="xp-row"><label className="xp-field">这条反馈是<select value={fbOrigin} onChange={e=>setFbOrigin(e.target.value as any)} disabled={busy}>{Object.entries(FEEDBACK_ORIGINS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
     <label className="xp-field">结果<select value={fbOutcome} onChange={e=>setFbOutcome(e.target.value as any)} disabled={busy}>{Object.entries(FEEDBACK_OUTCOMES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
     <label className="xp-field">发生日期（可空）<input type="date" value={fbDate} onChange={e=>setFbDate(e.target.value)} disabled={busy}/></label></div>
    <button type="button" className="st-btn" disabled={busy} onClick={()=>void saveFeedback()}>保存反馈</button></div>}
   {mine.map(f=>{const v=f.versions.at(-1)!;return <article key={f.id} className="xp-card"><p>{v.text}</p><small>{FEEDBACK_ORIGINS[v.origin]} · {FEEDBACK_OUTCOMES[v.outcome]}{v.occurredOn?' · '+v.occurredOn:''} · 第{f.version}次记录{f.version>1?'（含更正）':''}</small>
    <label className="xp-check"><input type="checkbox" checked={basis.includes(f.id)} disabled={busy||!!revising} onChange={e=>setBasis(e.target.checked?[...basis,f.id]:basis.filter(x=>x!==f.id))}/>作为整理经验的依据</label>
    {correcting===f.id?<div className="xp-form"><label className="xp-field">更正后的内容<textarea rows={2} value={correctText} onChange={e=>setCorrectText(e.target.value)} disabled={busy}/></label><button type="button" className="st-btn" disabled={busy} onClick={()=>void act(`/api/experiences/feedback/${f.id}/correct`,{baseVersion:f.version,text:correctText.trim(),origin:v.origin,outcome:v.outcome},'更正已保存为同一条反馈的新版本，不算新的样本。').then(r=>{if(r)setCorrecting(null);})}>保存更正</button><button type="button" className="st-btn" onClick={()=>setCorrecting(null)}>取消</button></div>:<button type="button" className="xp-link" disabled={busy} onClick={()=>{setCorrecting(f.id);setCorrectText(v.text);}}>更正</button>}
   </article>;})}
   {(mine.length>0||revising)&&<div className="xp-form" aria-label="整理成有条件的经验"><h5>{revising?'修改这条经验（会成为新版）':'整理成有条件的经验'}</h5>
    {!revising&&<p className="xp-muted">先勾选上面的反馈作为依据。只有一次经历时，请在“限制”里写明，不要写成普遍规律。</p>}
    <label className="xp-field">一句话标题<input value={draft.title} onChange={e=>{const v=e.target.value;setDraft(old=>({...old,title:v}));}} disabled={busy}/></label>
    {field('context','当时的情况')}{field('approach','具体做法')}{field('interpretation','你认为为什么有用（解释）')}
    {field('helped','哪里有帮助（可空）')}{field('failed','哪里没用或失败（可空）')}{field('limits','限制：不能保证什么')}
    {field('required','必要条件（每行一条，都满足才适用）',2)}{field('counter','反条件（每行一条，命中就不适用）',2)}
    {field('unknowns','还不确定的地方（每行一条，可空）',2)}{field('counterexamples','已知反例（每行一条，可空）',2)}
    {revising&&<label className="xp-field">修改原因<input value={reviseReason} onChange={e=>setReviseReason(e.target.value)} disabled={busy}/></label>}
    <button type="button" className="st-btn" disabled={busy} onClick={()=>void saveExperience()}>{revising?'保存为新版':'保存为候选经验'}</button>{revising&&<button type="button" className="st-btn" onClick={()=>{setRevising(null);setDraft(blankDraft);}}>取消修改</button>}</div>}
   {myExp.map(e=>{const r=e.revisions.at(-1)!;return <article key={e.id} className="xp-card" aria-label={'经验 '+r.fields.title}><strong>{r.fields.title}</strong> <small>第{e.version}版 · {STATUS_TEXT[e.status]}</small>
    {r.simulated&&<p className="xp-warn">依据含模拟或设想的反馈，不是现实结果。</p>}{r.basis.length===1&&<p className="xp-muted">只依据1条反馈。</p>}
    <p className="xp-muted">{effect(e)}</p>
    {e.status!=='withdrawn'&&<div className="xp-actions"><label className="xp-field">状态说明（撤回时必填）<input value={statusReason} onChange={x=>setStatusReason(x.target.value)} disabled={busy}/></label>
     {e.status==='candidate'&&<><button type="button" className="st-btn" disabled={busy} onClick={()=>void setStatus(e,'active','已采用为可复用经验；仍需在其他任务逐条核对后才会用到。')}>采用为可复用</button><button type="button" className="st-btn" disabled={busy} onClick={()=>void setStatus(e,'rejected','已记为不采用。')}>不采用</button></>}
     {e.status==='rejected'&&<button type="button" className="st-btn" disabled={busy} onClick={()=>void setStatus(e,'candidate','已改回候选。')}>重新考虑</button>}
     <button type="button" className="st-btn" disabled={busy} onClick={()=>void setStatus(e,'withdrawn','经验已撤回，不会再提供给任何任务；用过它的任务会提示处理。')}>撤回</button>
     <button type="button" className="xp-link" disabled={busy} onClick={()=>{setRevising(e.id);setDraft(draftFrom(e));}}>修改</button></div>}
   </article>;})}
  </section>}
  <section aria-label="其他任务的经验能否用在这里"><h4>{isTask?'其他任务的经验能否用在这里':'任务里整理的经验能否用在这段对话'}</h4>
   <p className="xp-muted">{here}已采用 {adoptedHere}/{MAX_ADOPTED_PER_TASK} 条。{unchecked>0?`还有${unchecked}条可复用经验尚未核对是否适用。`:''}</p>
   {!others.length&&<p className="xp-muted">还没有来自其他任务的可复用经验。</p>}
   {others.map(e=>{const r=e.revisions.at(-1)!,f=r.fields,a=appsHere.find(x=>x.experienceId===e.id),state:ApplicationState=a?.state??'unchecked',wasAdopted=!!a?.decisions.some(d=>d.decision==='adopted');
    return <article key={e.id} className="xp-card" aria-label={'可用经验 '+f.title}><strong>{f.title}</strong> <small>第{e.version}版</small>
     <p><b>状态：</b>{a?.stateText??'尚未核对'}</p>{r.simulated&&<p className="xp-warn">依据含模拟或设想的反馈，不是现实结果。</p>}
     <p>{f.approach}</p><p className="xp-muted">限制：{f.limits}{f.counterexamples.length?'；已知反例：'+f.counterexamples.join('；'):''}</p>
     <ul className="xp-conds">{f.conditions.map(c=><li key={c.id}>{c.kind==='required'?'必要':'反条件'}：{c.text}</li>)}</ul>
     {e.status==='active'&&checking!==e.id&&['unchecked','pending','needs_recheck','evidence_missing','applicable','excluded','no_change'].includes(state)&&<button type="button" className="st-btn" disabled={busy} onClick={()=>startCheck(e)}>{state==='unchecked'?'逐条核对是否适用':'重新核对'}</button>}
     {checking===e.id&&<div className="xp-form" aria-label="逐条核对">{f.conditions.map(c=>{const j=judges[c.id];return <fieldset key={c.id} className="xp-judge"><legend>{c.kind==='required'?'必要条件':'反条件'}：{c.text}</legend>
       <select aria-label={'判断 '+c.text} value={j?.verdict??'unknown'} onChange={x=>{const verdict=x.target.value as Judge['verdict'];setJudges(old=>({...old,[c.id]:{...old[c.id],verdict}}));}} disabled={busy}>{Object.entries(CONDITION_VERDICTS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
       {j&&j.verdict!=='unknown'&&<><select aria-label={'依据来源 '+c.text} value={j.source} onChange={x=>{const source=x.target.value;setJudges(old=>({...old,[c.id]:{...old[c.id],source}}));}} disabled={busy}>{ownSources.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select>
        <input aria-label={'原样摘一句 '+c.text} placeholder="从上面所选内容原样摘一句" value={j.quote} onChange={x=>{const quote=x.target.value;setJudges(old=>({...old,[c.id]:{...old[c.id],quote}}));}} disabled={busy}/></>}</fieldset>;})}
      {!ownSources.length&&<p className="xp-muted">{here}还没有你说过的话或资料，只能判断为“未知”。</p>}
      <button type="button" className="st-btn" disabled={busy} onClick={()=>void saveCheck(e)}>保存核对</button><button type="button" className="st-btn" onClick={()=>setChecking(null)}>取消</button></div>}
     {wasAdopted&&targetView(a!)}
     {a&&['applicable','no_change','adopted'].includes(state)&&<div className="xp-form"><label className="xp-field">理由<input value={decisionReason} onChange={x=>setDecisionReason(x.target.value)} disabled={busy}/></label>
      {state!=='adopted'&&artifacts.length>0&&<><label className="xp-field">作用在哪份{resultWord}（可不指定）<small>采用后若要据此修改{resultWord}，可以先记下它影响哪一段；以后经验撤回或改版时，会指给你看这一段。</small><select value={targetArt} onChange={x=>{setTargetArt(x.target.value);setTargetPara(0);}} disabled={busy}><option value="">不指定</option>{artifacts.map(r=><option key={r.id} value={r.id}>{r.title} · 第{r.revisions.findIndex(v=>v.id===r.currentRevisionId)+1}版（当前）</option>)}</select></label>
       {chosenArt&&(chosenParas.length?<><label className="xp-field">哪一段<select value={targetPara} onChange={x=>setTargetPara(Number(x.target.value))} disabled={busy}>{chosenParas.map((p,i)=><option key={p.start} value={i}>第{i+1}段：{snip(p.text)}</option>)}</select></label>
        {chosenParas[targetPara]&&<blockquote className="xp-target-preview" aria-label="所选段落全文">{chosenParas[targetPara].text}</blockquote>}</>:<p className="xp-muted">这份{resultWord}没有可选的段落。</p>)}</>}
      <div className="xp-actions">
      {state!=='adopted'&&<button type="button" className="st-btn" disabled={busy} onClick={()=>decide(a,'adopted',`已采用；之后在${here}发送时会参考这条经验，并在记录里写明版本。`)}>采用（之后的回复会参考）</button>}
      {state==='applicable'&&<button type="button" className="st-btn" disabled={busy} onClick={()=>decide(a,'no_change','已记录：适用，但无需改动。')}>无需改动</button>}
      <button type="button" className="st-btn" disabled={busy} onClick={()=>decide(a,'excluded','已排除；之后不会提供给AI。')}>排除</button></div></div>}
     {a&&state==='adopted'&&<div className="xp-form" aria-label="用后结果"><label className="xp-field">用后结果<select value={outcomeVerdict} onChange={x=>setOutcomeVerdict(x.target.value as any)} disabled={busy}>{Object.entries(APPLICATION_OUTCOMES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="xp-field">实际发生了什么<input value={outcomeText} onChange={x=>setOutcomeText(x.target.value)} disabled={busy}/></label><button type="button" className="st-btn" disabled={busy} onClick={()=>outcome(a)}>记录结果</button></div>}
     {a&&a.outcomes.length>0&&<p className="xp-muted">已记录结果：{a.outcomes.map(o=>APPLICATION_OUTCOMES[o.verdict]).join('、')}</p>}
     {a&&wasAdopted&&['needs_recheck','withdrawn','evidence_missing'].includes(state)&&<div className="xp-repair" aria-label="来源变化后的处理"><p><b>{state==='withdrawn'?'这条经验已撤回。':state==='needs_recheck'?'这条经验已有新版。':'当初的依据已无法核对。'}</b>它现在不会再提供给AI。受影响的内容：{a.influence.replies.length}条回复{a.influence.artifacts.length?'；'+resultWord+'：'+a.influence.artifacts.map(x=>'「'+x.title+'」').join('、'):''}。</p>
      <p className="xp-muted">{isTask?'需要修改成果里的某段时，在成果中选中那段，用“请AI提出修改建议”修订；':'需要修改保留稿里的某段时，打开那份保留稿，用“选一段文字，让分身提出修改建议”修订；'}建议要你确认后才应用，你自己改过的内容不会被覆盖。</p>
      <label className="xp-field">说明（可空）<input value={decisionReason} onChange={x=>setDecisionReason(x.target.value)} disabled={busy}/></label>
      <div className="xp-actions"><button type="button" className="st-btn" disabled={busy} onClick={()=>repair(a,'kept','已记录：保留原有回复和成果，不再参考这条经验。')}>保留历史，不再参考</button><button type="button" className="st-btn" disabled={busy} onClick={()=>repair(a,'excluded','已排除这条经验。')}>排除这条经验</button></div></div>}
    </article>;})}
  </section></>}
 </details>;
}
