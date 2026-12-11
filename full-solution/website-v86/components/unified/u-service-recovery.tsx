'use client';
import {useEffect,useId,useRef,useState,useSyncExternalStore,type FormEvent} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {OPS_PAGE,OPS_STATUS,type ServiceIssueView,type ServiceIssueList as ServiceIssuesPage} from '../../lib/unified/operations';
import {looksLikeServiceCredential,serviceIssueHref,serviceIssueIdFromHash,serviceReasonLabels,serviceRecoveryMessage,serviceRecoveryReason,type ServiceHealth,type ServiceReason} from '../../lib/unified/service-recovery';
import {localDraftScope,useU} from './u-api';
import {ErrorBox,Loading,When} from './u-kit';
import {clearOperation,operationReceipt} from './u-operation-journal';
import {readShelfNote,rememberShelfNote,useShelfWrite} from './u-shelf-write';
import './u-service-recovery.css';

const endpoint='/operations/service-issues';
const writer='service-issue';
const validIssueId=(id:unknown):id is string=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id);
const noteKey=(thread:string|undefined,reason:ServiceReason)=>localDraftScope('service-issue-note',(thread??'home')+':'+reason);
type ReportProps={reason?:ServiceReason;thread?:string;onRecorded:(id:string)=>void};

export function ServiceRecovery({health,loading=false,onRefresh,thread,compact=false,usageUnconfirmed=false,serviceUnavailable=false,onUsage,showReporter=true}:{
 health?:ServiceHealth|null;loading?:boolean;onRefresh:()=>unknown;thread?:string;compact?:boolean;usageUnconfirmed?:boolean;serviceUnavailable?:boolean;onUsage?:()=>void;showReporter?:boolean;
}){
 const reason=serviceRecoveryReason(health,usageUnconfirmed,serviceUnavailable);
 const usageLabel=reason==='usage_unconfirmed'?'查看用量':'查看原因与可用额度';
 const usageRelated=reason==='usage_unconfirmed'||reason==='access_blocked'||!!health?.configured&&(!health.priced||!health.budgeted);
 if(!reason)return null;
 if(loading&&!health&&!usageUnconfirmed&&!serviceUnavailable)return <p className="sr-service-loading" role="status">{t('正在确认 AI 服务状态…')}</p>;
 return <section className={'sr-service'+(compact?' sr-compact':'')} aria-label={t(serviceReasonLabels[reason])}>
  <p className="sr-heading" role="status"><strong>{t(serviceReasonLabels[reason])}</strong></p>
  <p>{tx(serviceRecoveryMessage(reason,health))}</p>
  <div className="sr-actions">
   <button className="pj-btn" type="button" disabled={loading} onClick={()=>void onRefresh()}>{t('刷新服务状态')}</button>
   {usageRelated?(onUsage?<button type="button" className="pj-link" onClick={onUsage}>{t(usageLabel)}</button>:<a href="#/settings/usage">{t(usageLabel)}</a>):<a href="#/tasks">{t('继续任务')}</a>}
  </div>
  {showReporter?<IssueReporter key={localDraftScope('service-issue-inline',(thread??'home')+':'+reason)} reason={reason} thread={thread}/>:null}
 </section>;
}

function IssueReporter({reason,thread,afterRecorded}:{reason?:ServiceReason;thread?:string;afterRecorded?:()=>void}){
 const [saved,setSaved]=useState<string|null>(null);
 return <>{saved?<p className="sr-saved" role="status">{t('已保存到本账户处理记录')} · <a href={serviceIssueHref(saved)}>{saved}</a></p>:null}
  <ServiceIssueForm key={saved??'initial'} reason={reason} thread={thread} onRecorded={id=>{setSaved(id);afterRecorded?.();}}/>
 </>;
}

export function ServiceIssueForm({reason,thread,onRecorded}:ReportProps){
 const action=useShelfWrite(writer),scope=localDraftScope('library-write',writer);
 const mounted=useRef(true),[open,setOpen]=useState(false),[choice,setChoice]=useState<ServiceReason>(reason??'service_unavailable');
 const [note,setNote]=useState(()=>readShelfNote(noteKey(thread,choice))??''),[checking,setChecking]=useState(false);
 const [checkError,setCheckError]=useState<Error|null>(null),[notFoundFor,setNotFoundFor]=useState<string|null>(null),[recordedOther,setRecordedOther]=useState(false);
 const recoveryLock=useRef(false);
 const formId=useId(),pending=action.uncertain?action.pendingRequest:null;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const isCurrent=(ownerScope:string)=>mounted.current&&localDraftScope('library-write',writer)===ownerScope;
 const secret=looksLikeServiceCredential(note);
 const clearNote=(originalThread:string|undefined,r:ServiceReason,value:string|undefined)=>{
  const key=noteKey(originalThread,r),current=readShelfNote(key);
  if(current!==null&&current.trim()===(value??'').trim())rememberShelfNote(key,null);
 };
 const submit=async(event:FormEvent)=>{
  event.preventDefault();
  if(!open||action.busy||action.uncertain||secret)return;
  const value=note.trim(),originalScope=scope;
  const result=await action.run({method:'POST',path:endpoint,body:{reason:choice,...(thread?{thread}:{}),...(value?{note:value}:{})}});
  if(!isCurrent(originalScope)||!validIssueId(result?.id))return;
  clearNote(thread,choice,value);onRecorded(result.id);
 };
 const check=async()=>{
  if(recoveryLock.current||action.busy||!pending||pending.path!==endpoint||pending.method!=='POST')return;
  const originalScope=scope;
  recoveryLock.current=true;setChecking(true);setNotFoundFor(null);setRecordedOther(false);setCheckError(null);
  try{
   const receipt=await operationReceipt(originalScope,pending);
   if(!isCurrent(originalScope))return;
   if(receipt.state==='not_found'){setNotFoundFor(pending.key);return;}
   if(receipt.state!=='recorded'||!receipt.status||receipt.status<200||receipt.status>=300||!validIssueId(receipt.serviceIssueId)){setRecordedOther(true);return;}
   clearOperation(originalScope,pending);
   const body=pending.body as {thread?:string;reason:ServiceReason;note?:string};
   clearNote(body.thread,body.reason,body.note);onRecorded(receipt.serviceIssueId);
  }catch(error){if(isCurrent(originalScope))setCheckError(error as Error);}
  finally{recoveryLock.current=false;if(isCurrent(originalScope))setChecking(false);}
 };
 if(pending)return <div className="sr-record">
  <p role="status">{t('上次记录结果尚未确认。')}</p>
  <div className="sr-actions"><button type="button" className="pj-btn" disabled={checking||action.busy} onClick={()=>void check()}>{t('核对原回执')}</button>
   <a href="#/settings/usage">{t('本账户问题记录')}</a></div>
  {notFoundFor===pending.key?<><p role="status">{t('暂未查到原回执，请稍后再核对。')}</p>
   <button type="button" className="pj-btn" disabled={checking||action.busy} onClick={()=>void check()}>{t('再次核对原回执')}</button></>:null}
  {recordedOther?<p role="status">{t('服务器已有这次操作的保存回执。')}</p>:null}<ErrorBox error={checkError}/>
 </div>;
 if(!open)return <><ErrorBox error={action.error}/><button type="button" className="pj-link sr-open" aria-expanded={false} onClick={()=>setOpen(true)}>{t('记录服务问题')}</button></>;
 return <form className="sr-record" aria-label={t('记录服务问题')} onSubmit={event=>void submit(event)}>
  {reason?<p><strong>{t('记录服务问题')}</strong> · {t(serviceReasonLabels[reason])}</p>:
   <label>{t('问题类别')}<select value={choice} disabled={action.busy} onChange={e=>{const r=e.target.value as ServiceReason;setChoice(r);setNote(readShelfNote(noteKey(thread,r))??'');}}>
    {(Object.keys(serviceReasonLabels) as ServiceReason[]).map(r=><option value={r} key={r}>{t(serviceReasonLabels[r])}</option>)}</select></label>}
  <label htmlFor={formId}>{t('补充说明（选填，请勿填写密钥或资料正文）')}</label>
  <textarea id={formId} value={note} rows={2} maxLength={1200} disabled={action.busy} aria-invalid={secret} onChange={e=>{
   const value=e.target.value;setNote(value);rememberShelfNote(noteKey(thread,choice),value&&!looksLikeServiceCredential(value)?value:null);
  }}/>
  {secret?<p role="alert">{t('说明中疑似含有密钥，请先删除。')}</p>:null}
  <ErrorBox error={action.error}/>
  <div className="sr-actions"><button type="submit" className="pj-btn primary" disabled={action.busy||secret}>{t(action.busy?'正在保存…':'确认记录')}</button>
   <button type="button" className="pj-link" disabled={action.busy} onClick={()=>setOpen(false)}>{t('取消')}</button></div>
 </form>;
}

const currentIssueId=()=>typeof window==='undefined'?null:serviceIssueIdFromHash(window.location.hash);
function subscribeRoute(change:()=>void){
 window.addEventListener('hashchange',change);
 window.addEventListener('popstate',change);
 return ()=>{window.removeEventListener('hashchange',change);window.removeEventListener('popstate',change);};
}
export function ServiceIssues({thread,initialId}:{thread?:string;initialId?:string|null}){
 const routeId=useSyncExternalStore(subscribeRoute,currentIssueId,()=>null),selected=initialId??routeId;
 const [offset,setOffset]=useState(0),[refresh,setRefresh]=useState(0);
 const scope=localDraftScope('service-issues',thread??'home');
 return <section className="sr-service-list" aria-label={t('本账户问题记录')}>
  <h3>{t('本账户问题记录')}</h3>
  {selected?<ServiceIssueDetail key={scope+':'+selected} id={selected}/>:
   <>
    <IssueReporter key={scope} thread={thread} afterRecorded={()=>{setOffset(0);setRefresh(v=>v+1);}}/>
    <ServiceIssueList key={scope+':'+offset} offset={offset} refresh={refresh} onPage={setOffset}/>
   </>}
 </section>;
}

function ServiceIssueList({offset,refresh,onPage}:{offset:number;refresh:number;onPage:(offset:number)=>void}){
 const list=useU<ServiceIssuesPage>(endpoint+'?offset='+offset,[refresh]);
 return <div className="sr-issue-list"><button className="pj-link" type="button" disabled={list.loading} onClick={()=>void list.reload()}>{t('刷新记录')}</button>
  <ErrorBox error={list.error} onRetry={list.reload}/>{list.loading&&!list.data?<Loading/>:null}
  {!list.error&&list.data?.offset===offset&&list.data.items.length?<ul>{list.data.items.map(item=><li key={item.id}><a href={serviceIssueHref(item.id)}>{t(serviceReasonLabels[item.reason])} · {item.id}</a>
   <span>{t(item.restored?'已归档':OPS_STATUS[item.status])} · <When at={item.createdAt}/></span></li>)}</ul>:list.data?.offset===offset&&!list.error?<p>{t('暂无服务问题记录。')}</p>:null}
  {offset>0||list.data?.nextOffset!=null?<div className="sr-actions">
   <button type="button" className="pj-btn" disabled={!offset||list.loading} onClick={()=>onPage(Math.max(0,offset-OPS_PAGE))}>{t('上一页')}</button>
   <button type="button" className="pj-btn" disabled={list.loading||list.data?.nextOffset==null} onClick={()=>{if(list.data?.nextOffset!=null)onPage(list.data.nextOffset);}}>{t('下一页')}</button></div>:null}
 </div>;
}
function ServiceIssueDetail({id}:{id:string}){
 const detail=useU<ServiceIssueView>(endpoint+'/'+encodeURIComponent(id)),item=!detail.error&&detail.data?.id===id?detail.data:null;
 return <div className="sr-detail">
  <div className="sr-actions"><a href="#/settings/usage">{t('返回问题列表')}</a>
   <button type="button" className="pj-link" disabled={detail.loading} onClick={()=>void detail.reload()}>{t('刷新记录')}</button></div>
  <ErrorBox error={detail.error} onRetry={detail.reload}/>{detail.loading&&!item?<Loading/>:null}
  {item?<><h4>{t(serviceReasonLabels[item.reason])} · {item.id}</h4>
   <p>{t('处理状态')} · {t(item.restored?'已归档':OPS_STATUS[item.status])} · <When at={item.createdAt}/></p>
   {item.note?<div className="sr-observation"><b>{t('说明')}</b><p className="sr-personal" dir="auto">{item.note}</p></div>:null}
   {item.review?<div className="sr-observation"><b>{t('处理记录')}</b> · <When at={item.review.at}/><p className="sr-personal" dir="auto">{item.review.note}</p></div>:null}
   {item.restored||item.review?.restored?<p>{t('恢复的处理记录需要重新核对。')}</p>:null}
   <a href={item.href}>{t(item.href==='#/'?'新任务':'打开任务')}</a>
  </>:null}
 </div>;
}
