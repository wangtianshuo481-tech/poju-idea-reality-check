'use client';
import {useEffect,useRef,useState} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU,newKey,localDraftScope,type UError} from './u-api';
import {ErrorBox,When} from './u-kit';
import './u-tutor.css';

const STATE=()=>({queued:t('正在准备答复'),ready:t('已答复'),failed:t('答疑未完成'),cancelled:t('已取消'),unknown:t('结果尚未确认')});
const questionDraft=(key:string)=>{try{const saved=JSON.parse(localStorage.getItem(key)||'null');return typeof saved?.text==='string'&&Date.now()-saved.at<7*86400000?saved.text:'';}catch{return'';}};
function rememberQuestion(key:string,text:string){try{if(text.trim())localStorage.setItem(key,JSON.stringify({text,at:Date.now()}));else localStorage.removeItem(key);}catch{}}
type PendingQuestion={key:string;body:{version:number;question:string;draftFields:Record<string,string>;acceptAssisted:boolean;intent?:'application_guide';applicationVersion?:number}};
function readPending(key:string):PendingQuestion|null{try{const v=JSON.parse(localStorage.getItem(key+':pending')||'null');return v&&Date.now()-v.at<7*86400000&&typeof v.key==='string'&&typeof v.body?.question==='string'&&Number.isInteger(v.body.version)&&v.body.version>0?v:null;}catch{return null;}}
function storePending(key:string,value:PendingQuestion|null){try{if(value)localStorage.setItem(key+':pending',JSON.stringify({...value,at:Date.now()}));else localStorage.removeItem(key+':pending');}catch{}}
export function StepTutor({plan,step,ai,getDraft,reloadPlan,disabled,guidedMode}:{plan:any;step:any;ai:any;getDraft:()=>Record<string,string>;reloadPlan:()=>Promise<void>;disabled:boolean;guidedMode?:{question:string;applicationVersion:number}}){
 const path=`/guidance/${plan.id}/steps/${step.id}/tutor`,q=useU<any>(path,[plan.id,step.id]);
 const cacheKey=localDraftScope('tutor-question',plan.id+':'+step.id);
 const pending=useRef<PendingQuestion|null>(readPending(cacheKey));
 const [question,setQuestion]=useState(()=>pending.current?.body.question??questionDraft(cacheKey)),[attach,setAttach]=useState(!!pending.current&&!!Object.keys(pending.current.body.draftFields??{}).length),[accept,setAccept]=useState(!!pending.current?.body.acceptAssisted),[busy,setBusy]=useState(false),[error,setError]=useState<UError|null>(null);
 const locked=useRef(false),cancelKeys=useRef(new Map<string,string>());
 useEffect(()=>{pending.current=readPending(cacheKey);setQuestion(pending.current?.body.question??questionDraft(cacheKey));setAttach(!!pending.current&&!!Object.keys(pending.current.body.draftFields??{}).length);setAccept(!!pending.current?.body.acceptAssisted);setError(null);},[cacheKey]);
 const rows:any[]=q.data?.questions??[],queued=rows.some(row=>row.state==='queued');
 useEffect(()=>{if(!queued)return;const timer=setInterval(()=>void q.reload(),3000);return()=>clearInterval(timer);},[queued,q.reload]);
 const independent=step.teaching?.independent&&!step.teaching?.assisted;
 const change=(text:string)=>{setQuestion(text);rememberQuestion(cacheKey,text);};
 const send=async()=>{if(locked.current)return;locked.current=true;setBusy(true);setError(null);
  pending.current??={key:newKey(),body:{version:step.version,question:guidedMode?.question??question,draftFields:guidedMode?{}:attach?{...getDraft()}:{},acceptAssisted:!!accept,...(guidedMode?{intent:'application_guide' as const,applicationVersion:guidedMode.applicationVersion}:{})}};storePending(cacheKey,pending.current);
  try{await u('POST',path,pending.current.body,{idem:pending.current.key});pending.current=null;storePending(cacheKey,null);change('');setAttach(false);setAccept(false);await Promise.all([q.reload(),reloadPlan()]);}
  catch(e){const err=e as UError;if(err.code!=='NETWORK'&&err.code!=='IDEMPOTENCY_CONFLICT'){pending.current=null;storePending(cacheKey,null);}setError(err);}finally{locked.current=false;setBusy(false);}
 };
 const cancel=async(id:string)=>{if(locked.current)return;locked.current=true;setBusy(true);setError(null);const key=cancelKeys.current.get(id)??newKey();cancelKeys.current.set(id,key);
  try{await u('POST',path+'/'+id+'/cancel',{}, {idem:key});cancelKeys.current.delete(id);await q.reload();}catch(e){setError(e as UError);}finally{locked.current=false;setBusy(false);}
 };
 const download=async()=>{setError(null);try{const data=await u('GET',path+'/export');const url=URL.createObjectURL(new Blob([data.markdown],{type:'text/markdown;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=data.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e as UError);}};
 const blocked=disabled||!ai?.available||!!q.data?.usageUnconfirmed||queued;
 return <section className="ut-tutor" aria-labelledby={'tutor-heading-'+step.id}>
  <header><h3 id={'tutor-heading-'+step.id}>{t(guidedMode?'AI 申请指导':'按目标获取指导')}</h3>{!guidedMode?<p className="pj-muted us-small">{t('结合你的目标和当前任务提供建议；勾选后才会附上正在编辑的内容。')}</p>:null}</header>
  {!ai?.available?<p className="pj-muted us-small">{t(ai?.configured===false||ai?.kind==='none'?'平台尚未启用 AI 服务，请联系站点管理员。':ai?.budgeted===false?'平台尚未设置 AI 服务费用上限，请联系站点管理员。':'平台暂时无法提供 AI 指导，请稍后再试。')}</p>:null}
  {q.data?.usageUnconfirmed?<p className="pj-warn us-small">{t('本步上次答疑的用量尚未确认，请先查看用量记录，不要重复发送。')} <a href="#/settings/usage">{t('用量与预算')}</a></p>:null}
  {!disabled?<form className="ut-question" onSubmit={e=>{e.preventDefault();void send();}}>
   {!guidedMode?<><label htmlFor={'tutor-question-'+step.id}>{t('你希望达成什么目标？')}</label><textarea id={'tutor-question-'+step.id} rows={3} minLength={3} maxLength={2000} value={question} disabled={busy||!!pending.current} placeholder={t('写下你想完成的事、希望达到的结果，或希望获得的帮助。')} onChange={e=>change(e.target.value)}/>
   <label className="u-check"><input type="checkbox" checked={attach} disabled={busy||!!pending.current} onChange={e=>setAttach(e.target.checked)}/>{t('附上当前草稿（只用于本次答疑）')}</label></>:null}
   {independent?<label className="u-check"><input type="checkbox" checked={accept} disabled={busy||!!pending.current} onChange={e=>setAccept(e.target.checked)}/>{t('我确认：本次提问会记录为请求过 AI 帮助。')}</label>:null}
   <div className="u-actions"><button className="pj-btn" type="submit" disabled={busy||(!pending.current&&(blocked||(guidedMode?.question??question).trim().length<3||!!independent&&!accept))}>{busy?t('正在发送…'):pending.current?t('确认上次提问结果'):t(guidedMode?'请 AI 指导这一步':'获取指导')}</button></div>
   {ai?.available?<p className="pj-muted us-small">{t('答疑按账户已设置的模型和预算计费；不会自动提交作品。')}</p>:null}
  </form>:null}
  <ErrorBox error={error} onRetry={error?.code==='VERSION_CONFLICT'?()=>void Promise.all([q.reload(),reloadPlan()]):undefined}/><ErrorBox error={q.error} onRetry={q.reload}/>
  {rows.length?<div className="ut-thread"><h4>{t('本步答疑记录')}</h4><p className="pj-muted us-small">{t('问题、附稿和答复保留在你的空间，不会自动交给老师。')}</p>
   {[...rows].reverse().map(row=><article className="ut-turn" key={row.id}>
    <div className="ut-turn-head"><b>{t('我的问题')}</b><When at={row.askedAt}/><span className="pj-muted">{(STATE() as Record<string,string>)[row.state]??row.state}</span></div>
    <p className="ut-prose">{row.question}</p>
    {Object.keys(row.draftFields).length?<details><summary>{t('查看提问时附上的草稿')}</summary>{Object.entries(row.draftFields as Record<string,string>).map(([field,value])=><pre className="ut-prose" key={field}>{value}</pre>)}</details>:null}
    {row.state==='queued'?<><p>{t('答复在后台准备，离开页面后可以回来查看。')} <button type="button" className="pj-link" disabled={busy} onClick={()=>void cancel(row.id)}>{t('取消这次答疑')}</button></p><p className="pj-muted us-small">{t('取消只停止后续处理，已发出的请求仍可能计费。')}</p></>:null}
    {row.message?<p className="pj-muted us-small">{tx(row.message)}</p>:null}
    {row.answer?<div className="ut-answer"><b>{row.sample?t('示例答疑（未调用真实 AI）'):t('AI 答复')}</b>
     <p className="ut-prose">{row.sample||row.answer.mode==='unverified'?tx(row.answer.explanation):row.answer.explanation}</p>
     {row.answer.nextAction?<p><b>{t('你可以先做：')}</b>{row.sample?tx(row.answer.nextAction):row.answer.nextAction}</p>:null}
     {row.answer.checkQuestion?<p><b>{t('检查一下理解：')}</b>{row.sample?tx(row.answer.checkQuestion):row.answer.checkQuestion}</p>:null}
     {row.answer.citations.length?<details><summary>{t('查看对照过的原文')}</summary>{row.answer.citations.map((s:any,i:number)=><blockquote key={i}>{s.quote}<footer>{s.title}</footer></blockquote>)}<p className="pj-muted us-small">{t('引用已对照提供的原文；这不代表内容、时效或推理已经核实。')}</p></details>:null}
    </div>:null}
    {row.learnerContext?<details><summary>{t('提问时的目标和起点')}</summary>{[row.learnerContext.goal,row.learnerContext.startingPoint,row.learnerContext.constraints].filter(Boolean).map((s:string,i:number)=><p className="ut-prose" key={i}>{s}</p>)}{row.learnerContext.minutes?<p>{t('本次可用 {n} 分钟',{n:row.learnerContext.minutes})}</p>:null}</details>:null}
   </article>)}
   {q.data.more?<p className="pj-muted us-small">{t('这里只展示最近 50 条答疑。')}</p>:null}
   <button type="button" className="pj-link" onClick={()=>void download()}>{t('导出本步答疑（含你的提问和附稿）')}</button>
  </div>:null}
  {!guidedMode?<p className="pj-muted us-small">{t('答疑只提供解释和建议，不改变评分，也不代表已经掌握。')}</p>:null}
 </section>;
}
