'use client';
// The current draft. Default: a readable view by sections, where the latest change is marked in place (with the
// reason from the real revision record), method evidence sits next to the section it affected, and any section can
// be rewritten alone. "编辑全文" switches to direct editing (autosave as your revision; IME composition never
// interrupted). Saved, confirmed by you, and based-on-an-older-upstream are separate, visible facts.
import {useEffect,useRef,useState} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {DIAGNOSIS_LABELS} from '../../lib/task-navigator-types';
import {FileExport} from '../file-export';
import {ResponseText} from '../response-text';
import {opId,sha256,local,type Request} from './poju-api';
import {parseSections,diffSections,type Fixed} from './poju-sections';
import {revisedBy} from './poju-office-model';
import {t,tx,keep,currentLang} from './poju-i18n';
import {fill} from '../../lib/i18n/core';

const EDITOR:Record<string,string>={original:'AI 初稿',feedback:'按新情况修订（AI）',ai:'采用了 AI 改写',owner:'你的修改',outline:'提纲',section:'分节生成'};
export type Upstream={undone?:boolean;same?:boolean;artifactId:string;title:string;fromN:number;toN:number;changed:string[];stale:boolean;checkedByOwner:boolean};
/** A list in the current language: 、 in Chinese and Japanese, commas in English ("；" lists become "; "). */
export const joinList=(items:string[],zh='、')=>items.join(currentLang()==='en'?(zh==='、'?', ':'; '):currentLang()==='ja'&&zh==='；'?'、':zh);
/** Sentence end between two elements: 。 in Chinese and Japanese, a full stop in English. */
const stop=()=>currentLang()==='en'?'. ':'。';
/** Space between two sentences shown side by side (none in Chinese and Japanese). */
export const gap=()=>currentLang()==='en'?' ':'';
/** Read-only note, what may still be exported (bits: full export blocked 1, own text 2, owner may edit 4). */
const EXPORT_TERMS=['可以导出全文。','不能导出全文。','可以导出全文；可以只导出你亲手写的文字。','不能导出全文；可以只导出你亲手写的文字。','可以导出全文。按条款可以亲手修改，这类稿暂时只能在这里查看。','不能导出全文。按条款可以亲手修改，这类稿暂时只能在这里查看。','可以导出全文；可以只导出你亲手写的文字。按条款可以亲手修改，这类稿暂时只能在这里查看。','不能导出全文；可以只导出你亲手写的文字。按条款可以亲手修改，这类稿暂时只能在这里查看。'];
export type Capacity={total:number;draftTotal:number|null;fixed:Fixed[];changed:{fixed:Fixed;found:string;hours:number}[];missing:Fixed[]};

export function PojuDraft({world,task,envelope,target,methodLabel,upstream,capacity,kept=[],request,onSaved,onInfo,onError,onCompose,onUpdateFromUpstream,onCheck,onUnlink,onOpen,locked}:{world:StudioWorld;task:any;envelope:any;target?:any;methodLabel?:string;upstream?:Upstream|null;capacity?:Capacity|null;kept?:{line:string;because:string}[];request:Request;onSaved:()=>Promise<void>;onInfo:(s:string)=>void;onError:(s:string)=>void;onCompose:(s:string)=>void;onUpdateFromUpstream:()=>void;onCheck:()=>void;onUnlink:()=>void;onOpen:(id:string)=>void;locked:boolean}){
 const a=envelope.artifact,rev=a.revisions.find((r:any)=>r.id===a.currentRevisionId)??a.revisions.at(-1),n=a.revisions.indexOf(rev)+1;
 const key=`poju:edit:${world.ownerKey}:${world.generation}:${a.id}`;
 const [mode,setMode]=useState<'read'|'edit'>('read');
 const [text,setText]=useState<string>(rev.content),[base,setBase]=useState<string>(rev.id),[state,setState]=useState<'saved'|'dirty'|'saving'|'failed'|'conflict'>('saved');
 const [sel,setSel]=useState<{start:number;end:number}|null>(null),[instruction,setInstruction]=useState(''),[suggestionId,setSuggestionId]=useState<string|null>(null),[busy,setBusy]=useState('');
 const [compare,setCompare]=useState<Record<number,boolean>>({}),[why,setWhy]=useState(false),[askFor,setAskFor]=useState<number|null>(null);
 const composing=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),textRef=useRef(text),baseRef=useRef(base),area=useRef<HTMLTextAreaElement>(null),saving=useRef(false);
 textRef.current=text;baseRef.current=base;
 const readOnly=!!envelope.readOnly;
 // Read-only drafts follow the terms the owner got: no full export unless the terms allow it (fails closed when rights are missing).
 const rights=envelope.rights,fullBlocked=readOnly&&rights?.fullExport!==true,ownOnly=readOnly&&rights?.ownTextExport===true&&typeof envelope.ownText==='string'&&!!envelope.ownText.trim();
 const reason=(typeof envelope.restriction==='string'?envelope.restriction:envelope.restriction?.message)||'使用条件已变化。';

 // Restore an unsaved local copy after refresh (and open the editor on it).
 useEffect(()=>{const b=local.get<{base:string;text:string}>(key);if(!b||b.text===rev.content)return;setText(b.text);setMode('edit');if(b.base===rev.id){setState('dirty');onInfo('已恢复你上次没保存完的修改。');}else setState('conflict');
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 // A new revision arrived from elsewhere (AI rewrite, revision, restore): follow it unless the owner has unsaved words.
 useEffect(()=>{if(rev.id===baseRef.current)return;if(state==='saved'){setText(rev.content);setBase(rev.id);setSel(null);setCompare({});}else if(state!=='saving')setState('conflict');
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[rev.id]);

 const save=async(force=false)=>{if(readOnly||saving.current||composing.current)return;const value=textRef.current;if(!value.trim()){setState('failed');onError('当前稿不能为空；你的内容没有提交。');return;}if(value===rev.content&&!force){setState('saved');local.set(key,null);return;}
  saving.current=true;setState('saving');
  try{const r=await request(`/api/temporary-tasks/${task.id}/artifacts/${a.id}/edit`,{generation:world.generation,operationId:opId(),baseRevisionId:force?a.currentRevisionId:baseRef.current,content:value});const next=r.artifact;baseRef.current=next.currentRevisionId;setBase(next.currentRevisionId);local.set(key,null);setState(textRef.current===value?'saved':'dirty');await onSaved();}
  catch(e:any){setState(e.code==='temporary_artifact_version'?'conflict':'failed');if(e.code!=='temporary_artifact_version')onError(fill('这次修改还没保存成功，你写的内容仍保留在这里。（{message}）',{message:e.message}));}
  finally{saving.current=false;}};
 const changed=(v:string)=>{setText(v);setSel(null);if(state!=='conflict')setState('dirty');local.set(key,{base:baseRef.current,text:v});clearTimeout(timer.current);timer.current=setTimeout(()=>{if(!composing.current&&state!=='conflict')void save();},2500);};
 useEffect(()=>()=>clearTimeout(timer.current),[]);

 // AI rewrite of one passage: a selection in the editor, or a whole section in the reading view.
 const pickSel=()=>{const t=area.current;if(!t||readOnly||state!=='saved')return setSel(null);const s=t.selectionStart,e=t.selectionEnd;setSel(e>s&&e-s<=1800?{start:s,end:e}:null);};
 const suggestion=suggestionId?a.suggestions.find((s:any)=>s.id===suggestionId):null;
 useEffect(()=>{if(suggestion?.status!=='planning')return;const t=setInterval(()=>void onSaved(),2000);return()=>clearInterval(t);},[suggestion?.status,onSaved]);
 const ask=async(range:{start:number;end:number}|null=sel)=>{if(!range||!instruction.trim())return;setBusy('ask');try{const selected=rev.content.slice(range.start,range.end);const r=await request(`/api/temporary-tasks/${task.id}/artifacts/${a.id}/suggest`,{generation:world.generation,operationId:opId(),baseRevisionId:rev.id,start:range.start,end:range.end,selectionHash:await sha256(selected),instruction:instruction.trim()});const s=[...r.artifact.suggestions].reverse().find((x:any)=>x.start===range.start&&x.end===range.end);setSuggestionId(s?.id??null);await onSaved();}catch(e:any){onError(e.message);}finally{setBusy('');}};
 const applySuggestion=async()=>{if(!suggestion)return;setBusy('apply');try{await request(`/api/temporary-tasks/${task.id}/artifacts/${a.id}/apply`,{generation:world.generation,operationId:opId(),suggestionId:suggestion.id});setSuggestionId(null);setSel(null);setInstruction('');setAskFor(null);await onSaved();onInfo('已替换这一段，其他文字不变。可以撤销。');}catch(e:any){onError(e.message);}finally{setBusy('');}};
 const dropSuggestion=async()=>{if(suggestion?.status==='planning'){try{await request(`/api/temporary-tasks/${task.id}/artifacts/${a.id}/stop`,{generation:world.generation,operationId:opId(),suggestionId:suggestion.id});}catch{}}setSuggestionId(null);setAskFor(null);await onSaved();};

 const parent=rev.parentRevisionId?a.revisions.find((r:any)=>r.id===rev.parentRevisionId):null;
 const restoreTo=async(target:any,label:string)=>{setBusy('undo');try{await request(`/api/temporary-tasks/${task.id}/artifacts/${a.id}/restore`,{generation:world.generation,operationId:opId(),baseRevisionId:rev.id,revisionId:target.id});await onSaved();onInfo(fill('{label}：回到第{n}版的内容（另存为新的一版，记录都在）。',{label,n:a.revisions.indexOf(target)+1}));}catch(e:any){onError(e.message);}finally{setBusy('');}};
 const confirmIt=async()=>{setBusy('confirm');try{await request(`/api/temporary-tasks/${task.id}/artifacts/${a.id}/confirm`,{generation:world.generation,operationId:opId(),revisionId:rev.id});await onSaved();onInfo(fill('你确认了第{n}版。之后仍可继续修改。',{n}));}catch(e:any){onError(e.message);}finally{setBusy('');}};
 const resolve=async(mine:boolean)=>{if(mine){await save(true);}else{setText(rev.content);setBase(rev.id);local.set(key,null);setState('saved');}};

 // What the latest revision changed, from the real revision record.
 const sections=parseSections(rev.content),diff=parent?diffSections(parent.content,rev.content):[];
 const fb=rev.editor==='feedback'?task.navigator?.feedback?.find((f:any)=>f.id===rev.feedbackId):null;
 const sug=rev.editor==='ai'?a.suggestions.find((s:any)=>s.id===rev.suggestionId):null;
 const restored=rev.restoredFromRevisionId?a.revisions.find((r:any)=>r.id===rev.restoredFromRevisionId):null;
 const cause=restored?t('恢复到第{n}版的内容',{n:a.revisions.indexOf(restored)+1}):fb?tx(revisedBy(fb.text,28))+(fb.proposal?.diagnosis?t('（判断：{label}）',{label:t(DIAGNOSIS_LABELS[fb.proposal.diagnosis as keyof typeof DIAGNOSIS_LABELS])}):''):sug?t('AI 改写了一段（{instruction}）',{instruction:sug.instruction.slice(0,24)}):rev.editor==='owner'?t('你的修改'):'';
 const changedList=diff.filter(d=>d.changed),reasonOf=(d:{title:string;beforeTitle:string|null})=>fb?.proposal?.sections?.find((s:any)=>s.title===d.beforeTitle||s.newTitle===d.title)?.reason??'';
 const showChange=!!parent&&!!cause&&changedList.length>0;
 const judgementsAt=(i:number)=>(target?.judgements??[]).filter((j:any)=>j.sectionRef==='s'+(i+1));
 const loose=(target?.judgements??[]).filter((j:any)=>!j.sectionRef);

 const confirmed=a.confirmed,confirmedN=confirmed?a.revisions.findIndex((r:any)=>r.id===confirmed.revisionId)+1:0;
 const stateLabel=state==='saving'?t('正在保存…'):state==='dirty'?t('有修改未保存（已暂存在本设备）'):state==='failed'?t('没保存成功'):state==='conflict'?t('另一处有新版本'):t('{who} · 已保存（第{n}版）',{who:target?.source&&(rev.id===a.revisions[0].id||rev.restoredFromRevisionId===a.revisions[0].id)?t('你的原稿'):t(EDITOR[rev.editor]??'当前稿'),n});
 const snapshot={title:a.title,text:rev.content,revisionId:rev.id,revisionNumber:n,contentHash:rev.contentHash};
 const Judgement=({j}:{j:any})=><div className="pj-basis"><p><b>{t('方法这一步：')}</b>{j.step}</p><p><b>{t(j.quote?({material:'你的资料里写着：',draft:'所依据的稿子里写着：',request:'你说过：',message:'你说过：'} as Record<string,string>)[j.quoteFrom]??'原话：':'依据：')}</b>{j.quote?`“${j.quote}”`:t('没在原话里找到对应句子，请当作推断来核对。')}</p><p><b>{t('因此：')}</b>{j.decision}</p><button type="button" className="pj-link" onClick={()=>onCompose(t('关于“{decision}”这条判断：',{decision:j.decision.slice(0,24)}))}>{t('这条不对或改过头')}</button></div>;

 return <div className="pj-draft" data-mode={mode}>
  <div className="pj-draft-head">
   <div><h2>{a.title}</h2><p className="pj-save" role="status" aria-live="polite" data-state={state}>{stateLabel}{confirmed?(confirmed.revisionId===rev.id?' · '+t('✓ 你已确认这一版'):' · '+t('你确认过第{n}版，之后有改动',{n:confirmedN})):' · '+t('尚未经你确认')}</p></div>
   <div className="pj-draft-actions">
    {state==='failed'&&<button className="pj-btn" onClick={()=>void save()}>{t('重试保存')}</button>}
    {!readOnly&&<button className="pj-btn" onClick={()=>{if(mode==='edit'&&state==='dirty'){clearTimeout(timer.current);void save();}setMode(mode==='read'?'edit':'read');setSel(null);}}>{mode==='read'?t('编辑全文'):t('完成编辑')}</button>}
    {n>1&&state==='saved'&&!readOnly&&parent&&<button className="pj-btn" disabled={!!busy||locked} onClick={()=>void restoreTo(parent,'已撤销')}>{t('撤销上一步')}</button>}
    {state==='saved'&&!readOnly&&confirmed?.revisionId!==rev.id&&<button className="pj-btn" disabled={!!busy} onClick={()=>void confirmIt()} title={t('表示你已核对并采用这一版；不影响继续修改')}>{t('确认这一版')}</button>}
   </div>
  </div>
  {methodLabel&&<p className="pj-method-line"><span className="pj-ico" aria-hidden="true">◆</span>{t('用“{method}”写成',{method:methodLabel})}{target?.judgements?.length?<> · <button type="button" className="pj-link" aria-expanded={why} onClick={()=>setWhy(v=>!v)}>{why?t('收起依据'):t('查看依据（{n}）',{n:target.judgements.length})}</button></>:null}<span className="pj-muted">{' · '+t('方法只说明这份稿怎么写，不代表效果已被验证')}</span></p>}
  {target?.source&&<p className="pj-method-line pj-source"><span className="pj-ico" aria-hidden="true">◇</span>{t('你的原稿（来自资料《{title}》）。没有经 AI 改动；要修订时直接说。',{title:target.source.title})}</p>}
  {upstream?.stale&&upstream.same&&!upstream.undone?<div className="pj-upstream same" role="status"><p><b>{t('请核对：')}</b>{t('《{title}》中间改过又撤回，现在的正文和这份稿依据的第{n}版相同，相关内容和依据一致。',{title:upstream.title,n:upstream.fromN})}</p><div className="pj-review-actions"><button className="pj-btn primary" disabled={locked} onClick={onCheck}>{t('核对后沿用')}</button><button className="pj-btn" disabled={locked} onClick={onUpdateFromUpstream}>{t('仍按新版本更新')}</button><button className="pj-link" onClick={()=>onOpen(upstream.artifactId)}>{t('打开《{title}》',{title:upstream.title})}</button></div><p className="pj-muted">{t('“核对后沿用”不调用 AI，会记入变更记录。')}</p></div>
  :upstream&&(upstream.stale?<div className="pj-upstream stale" role="status"><p><b>{t('需要更新：')}</b>{upstream.undone&&upstream.fromN===upstream.toN?t('你撤回了按《{title}》第{n}版做的更新，现在的内容可能和它不一致。',{title:upstream.title,n:upstream.toN}):upstream.changed.length?t('这份稿依据《{title}》第{from}版写成；它现在是第{to}版，变化在：{changed}。',{title:upstream.title,from:upstream.fromN,to:upstream.toN,changed:joinList(upstream.changed)}):t('这份稿依据《{title}》第{from}版写成；它现在是第{to}版，但正文和第{from}版相同（中间改过又撤回），通常可以直接标为已核对。',{title:upstream.title,from:upstream.fromN,to:upstream.toN})}</p><div className="pj-review-actions"><button className="pj-btn primary" disabled={locked} onClick={onUpdateFromUpstream}>{t('按新版本更新这份稿')}</button><button className="pj-btn" disabled={locked} onClick={onCheck}>{t('我已核对，不用改')}</button><button className="pj-link" onClick={()=>onOpen(upstream.artifactId)}>{t('打开《{title}》',{title:upstream.title})}</button></div><p className="pj-muted">{t('更新会调用一次 AI，只改受影响的节；“不用改”不调用 AI。')}</p></div>
   :<p className="pj-muted pj-upstream ok">{t('依据《{title}》第{n}版',{title:upstream.title,n:upstream.toN})}{upstream.checkedByOwner?t('（你已核对）'):''} · <button type="button" className="pj-link" onClick={()=>onOpen(upstream.artifactId)}>{t('打开')}</button> · <button type="button" className="pj-link" disabled={locked} onClick={onUnlink}>{t('移出关联')}</button></p>)}
  {target?.log?.length?<details className="pj-log"><summary>{t('变更记录（{n}）',{n:target.log.length})}</summary><ol>{target.log.map((l:any,i:number)=>{const k=a.revisions.findIndex((r:any)=>r.id===l.revisionId)+1;return <li key={i}><b>{k?t('第{n}版',{n:k}):'—'}</b> {tx(l.text)}</li>;})}</ol></details>:null}
  {capacity&&<div className={capacity.changed.length||capacity.missing.length||capacity.draftTotal!==null&&capacity.draftTotal!==capacity.total||capacity.fixed.reduce((s,f)=>s+f.hours,0)>capacity.total?'pj-capacity warn':'pj-capacity'}>
   <p><b>{t('每周 {n} 小时',{n:capacity.total})}</b>{capacity.fixed.length?t('，其中你固定的：{fixed}（不随总量缩小），其余约 {n} 小时可调',{fixed:joinList(capacity.fixed.map(f=>f.key+f.hours+keep('小时'))),n:Math.max(0,capacity.total-capacity.fixed.reduce((s,f)=>s+f.hours,0))}):null}{stop()}<span className="pj-muted">{t('按你写的数字计算，是估算，不是实际用时。')}</span></p>
   {capacity.draftTotal!==null&&capacity.draftTotal!==capacity.total&&<p>{t('⚠ 当前稿按每周 {draft} 小时安排，和你最近说的每周 {total} 小时不同。',{draft:capacity.draftTotal,total:capacity.total})}<button type="button" className="pj-link" onClick={()=>onCompose(t('现在每周只有{n}小时，请按这个总量调整安排。',{n:capacity.total}))}>{t('按 {n} 小时修订',{n:capacity.total})}</button></p>}
   {capacity.fixed.reduce((s,f)=>s+f.hours,0)>capacity.total&&<p>{t('⚠ 固定安排合计已超过每周总量，需要取舍：缩减、替换或暂缓其中一项。')}</p>}
   {capacity.changed.map(c=><p key={c.found}>{t('⚠ 当前稿写的是“{found}”，你原来说的是“{phrase}”。固定安排不应按比例缩小——',{found:c.found,phrase:c.fixed.phrase})}<button type="button" className="pj-link" onClick={()=>onCompose(t('{what}仍是{n}小时，不要缩小；请只压缩其他部分。',{what:c.fixed.key,n:c.fixed.hours}))}>{t('让 AI 改回')}</button></p>)}
   {capacity.missing.map(f=><p key={f.key}>{t('⚠ 你说过“{phrase}”，当前稿的安排里没有写到它。',{phrase:f.phrase})}<button type="button" className="pj-link" onClick={()=>onCompose(t('我说过“{phrase}”，这是固定安排，请在时间安排里原样写出，其余部分按剩下的时间安排。',{phrase:f.phrase}))}>{t('让 AI 补上')}</button></p>)}
  </div>}
  {kept.length>0&&<div className="pj-kept">{kept.map(k=><p key={k.line}>{t('你保留了自己写的“{line}”，它可能与“{because}”不一致。需要时直接改。',{line:k.line,because:k.because.slice(0,30)})}</p>)}</div>}
  {showChange&&<div className="pj-change-card" role="status"><p><b>{t('第{n}版 · {label}',{n,label:cause})}</b>{t(diff.length>changedList.length?'：改了 {n} 节（{list}）；其余 {rest} 节没动。':'：改了 {n} 节（{list}）。',{n:changedList.length,list:joinList(changedList.map(d=>d.beforeTitle&&d.beforeTitle!==d.title?`${d.beforeTitle} → ${d.title}`:d.title||t('正文'))),rest:diff.length-changedList.length})}</p>
   <div className="pj-review-actions"><button type="button" className="pj-link" onClick={()=>{const all=changedList.every(d=>compare[d.index]);setCompare(Object.fromEntries(changedList.map(d=>[d.index,!all])));setMode('read');}}>{changedList.every(d=>compare[d.index])?t('收起对照'):t('逐节对照')}</button>{!readOnly&&state==='saved'&&<button type="button" className="pj-link" disabled={!!busy||locked} onClick={()=>void restoreTo(parent,'已撤销这次修改')}>{t('撤销这次修改')}</button>}</div></div>}
  {state==='conflict'&&<div className="pj-conflicts" role="alert"><strong>{t('这份稿在别处有了新版本，你这里还有没保存的文字。')}</strong><div className="pj-review-actions"><button className="pj-btn primary" onClick={()=>void resolve(true)}>{t('用我这里的文字作为新的一版')}</button><button className="pj-btn" onClick={()=>void resolve(false)}>{t('放弃我的文字，看最新版')}</button></div></div>}
  {readOnly&&<p className="pj-muted">{t('这份稿目前只能查看：{reason}',{reason:tx(reason)})}{typeof rights?.basis==='string'&&rights.basis?' '+t('依据：{basis}。',{basis:tx(rights.basis)}):''}{gap()}{t(EXPORT_TERMS[(fullBlocked?1:0)+(ownOnly?2:0)+(rights?.ownerEdit?4:0)])}</p>}
  {why&&loose.length>0&&<div className="pj-why-list">{loose.map((j:any,i:number)=><Judgement key={i} j={j}/>)}</div>}

  {mode==='read'?<div className="pj-read">{sections.map(s=>{const d=diff[s.index],isChanged=showChange&&!!d?.changed,js=judgementsAt(s.index),reason=d?reasonOf(d):'',canAsk=!readOnly&&state==='saved'&&!locked&&s.body.length>0&&s.bodyEnd-s.bodyStart<=1800,mine=suggestion&&suggestion.start===s.bodyStart&&suggestion.end===s.bodyEnd;
    return <section key={s.index} className="pj-sec" data-changed={isChanged?'yes':undefined} id={`pj-sec-${a.id}-${s.index}`}>
     {s.title&&<h3><span className="pj-sec-n">{s.index+1}</span>{s.title}</h3>}
     {isChanged&&<p className="pj-sec-tag"><span aria-hidden="true">✎</span>{' '+(reason?t('本次修改：{reason}',{reason:tx(reason)}):t('本次修改'))} · <button type="button" className="pj-link" aria-expanded={!!compare[s.index]} onClick={()=>setCompare(c=>({...c,[s.index]:!c[s.index]}))}>{compare[s.index]?t('收起原文'):t('看原文')}</button></p>}
     {isChanged&&compare[s.index]&&<div className="pj-diff"><div><small>{t('原文')}{d.beforeTitle&&d.beforeTitle!==s.title?t('（标题：{title}）',{title:d.beforeTitle}):''}</small><pre>{d.before??t('（新增的一节）')}</pre></div><div className="after"><small>{t('现在')}</small><pre>{s.body}</pre></div></div>}
     <div className="pj-sec-body"><ResponseText text={s.body}/></div>
     {js.length>0&&<details className="pj-sec-basis" open={why||undefined}><summary><span aria-hidden="true">◆</span>{' '+t('依据：{method} · 第{steps}步',{method:methodLabel??t('所选方法'),steps:joinList(js.map((j:any)=>String(j.stepIndex+1)))})}{js.some((j:any)=>!j.quote)?' · '+t('有一条待核'):''}</summary>{js.map((j:any,i:number)=><Judgement key={i} j={j}/>)}</details>}
     {mine?<SuggestionCard suggestion={suggestion} original={s.body} busy={busy} onApply={()=>void applySuggestion()} onDrop={()=>void dropSuggestion()}/>
      :askFor===s.index?<div className="pj-rewrite" role="group" aria-label={t('让AI改写第{n}节',{n:s.index+1})}><label className="pj-sr" htmlFor={`pj-ins-${s.index}`}>{t('怎么改这一节')}</label><input id={`pj-ins-${s.index}`} autoFocus value={instruction} maxLength={1000} onChange={e=>setInstruction(e.target.value)} placeholder={t('怎么改这一节？例如：更具体、缩短一半')} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void ask({start:s.bodyStart,end:s.bodyEnd});}if(e.key==='Escape')setAskFor(null);}}/><button className="pj-btn primary" disabled={!instruction.trim()||!!busy} onClick={()=>void ask({start:s.bodyStart,end:s.bodyEnd})}>{busy==='ask'?t('正在请求…'):t('让AI改这一节')}</button><button className="pj-btn quiet" onClick={()=>setAskFor(null)}>{t('取消')}</button></div>
      :canAsk&&!suggestion&&<button type="button" className="pj-sec-ask pj-link" onClick={()=>{setAskFor(s.index);setInstruction('');}}>{t('改这一节')}</button>}
    </section>;})}</div>
  :<>
   <label className="pj-sr" htmlFor={`pj-ed-${a.id}`}>{t('当前稿正文，可以直接修改')}</label>
   <textarea id={`pj-ed-${a.id}`} ref={area} className="pj-editor" aria-label={t('当前稿全文')} value={text} readOnly={readOnly} spellCheck={false}
    onChange={e=>changed(e.target.value)} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}
    onBlur={()=>{if(state==='dirty'){clearTimeout(timer.current);void save();}}} onSelect={pickSel} onKeyUp={pickSel} onMouseUp={pickSel}/>
   {sel&&!suggestion&&<div className="pj-rewrite" role="group" aria-label={t('让AI改写选中的一段')}><span>{t('已选 {n} 字',{n:sel.end-sel.start})}</span><label className="pj-sr" htmlFor="pj-ins">{t('怎么改')}</label><input id="pj-ins" value={instruction} maxLength={1000} onChange={e=>setInstruction(e.target.value)} placeholder={t('怎么改？例如：更具体、删掉空话')} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void ask();}}}/><button className="pj-btn primary" disabled={!instruction.trim()||!!busy} onClick={()=>void ask()}>{busy==='ask'?t('正在请求…'):t('让AI改这段')}</button></div>}
   {!sel&&state==='saved'&&!readOnly&&!suggestion&&<p className="pj-hint">{t('直接修改会自动保存为“你的修改”。选中一段文字，可以只让 AI 改这一段。')}</p>}
   {suggestion&&<SuggestionCard suggestion={suggestion} original={rev.content.slice(suggestion.start,suggestion.end)} busy={busy} onApply={()=>void applySuggestion()} onDrop={()=>void dropSuggestion()}/>}
  </>}
  {confirmed?.revisionId===rev.id&&<p className="pj-done">{t('✓ 你确认了第{n}版。可以下载带走，或继续修改——确认只是记录，不代表已经提交或执行。',{n})}</p>}
  <div className="pj-export" id={`pj-export-${a.id}`}><FileExport scope={`poju:${world.ownerKey}:${a.id}`} snapshot={snapshot} blocked={state!=='saved'||fullBlocked} blockedNote={fullBlocked?(ownOnly?t('当时的条款不允许下载全文；可以在下方只导出你亲手写的文字。'):t('当时的条款不允许下载全文。')):t('先等修改保存完成，再导出。')} dirty={()=>state!=='saved'} load={async()=>{const v=await request(`/api/temporary-tasks/${task.id}/artifacts/${a.id}`);if(v.readOnly&&v.rights?.fullExport!==true)throw Error(t('当时的条款不允许导出这份稿的全文；可以只导出你亲手写的文字。'));const x=v.artifact,r=x.revisions.find((y:any)=>y.id===x.currentRevisionId);return{title:x.title,text:r.content,revisionId:r.id,revisionNumber:x.revisions.indexOf(r)+1,contentHash:r.contentHash};}}/>
    {ownOnly&&<div className="pj-own-text"><p className="pj-muted">{t('只导出你亲手写的文字（不含 AI 生成或方法产出的行）：')}</p><FileExport scope={`poju:${world.ownerKey}:${a.id}:own`} snapshot={{...snapshot,title:t('{title}（本人文字）',{title:snapshot.title}),text:envelope.ownText}} blocked={state!=='saved'} dirty={()=>state!=='saved'} load={async()=>{const v=await request(`/api/temporary-tasks/${task.id}/artifacts/${a.id}`);const x=v.artifact,r=x.revisions.find((y:any)=>y.id===x.currentRevisionId);if(!r||r.id!==rev.id||typeof v.ownText!=='string')throw Error(t('这份稿已有变化，请刷新后再导出。'));return{title:t('{title}（本人文字）',{title:x.title}),text:v.ownText,revisionId:r.id,revisionNumber:x.revisions.indexOf(r)+1,contentHash:r.contentHash};}}/></div>}</div>
 </div>;
}

function SuggestionCard({suggestion,original,busy,onApply,onDrop}:{suggestion:any;original:string;busy:string;onApply:()=>void;onDrop:()=>void}){
 return <div className="pj-suggest" aria-live="polite"><strong>{suggestion.status==='planning'?t('AI 正在改写这一段…'):suggestion.status==='completed'?t('AI 改写建议（只替换这一段）'):suggestion.status==='cancelled'?t('已停止'):t('没有完成：{message}',{message:tx(suggestion.error?.message??'')})}</strong>
  <div className="pj-diff"><div><small>{t('原文')}</small><pre>{original}</pre></div>{suggestion.result&&<div className="after"><small>{t('改写后')}</small><pre>{suggestion.result}</pre></div>}</div>
  <div className="pj-review-actions">{suggestion.status==='completed'&&<button className="pj-btn primary" disabled={!!busy} onClick={onApply}>{t('替换这一段')}</button>}<button className="pj-btn" onClick={onDrop}>{suggestion.status==='planning'?t('停止'):t('不用了')}</button></div></div>;
}
