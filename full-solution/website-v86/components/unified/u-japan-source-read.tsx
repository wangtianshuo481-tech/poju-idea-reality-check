'use client';
// The university supplies the public facts; the student confirms their own application plan.
// Merely displaying this panel does not import documents or save a submission.
import {useEffect,useRef,useState} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU,newKey,importFromUrl,type UrlImportState,type UError} from './u-api';
import {extractLinked,UrlImport} from './u-shell';
import {Badge,ErrorBox,Loading} from './u-kit';
import './u-japan-source-read.css';

export type JapanSourceReadView={
 planId:string;version:number;stepId:string;lang:string;sourceHash:string;
 target:{targetYear:string;degree:string;direction:string;category:string};
 identity:{kind:string;id:string;rev:number;title:string;field?:string|null;scope?:string|null;checkedOn?:string|null}[];
 sources:{title:string;url:string;role:string;scope?:string;origin?:'pinned_skill'|'platform_update';checkedOn:string|null;ref:{kind:string;id:string;rev:number}}[];
 items:{key:string;label:string;status:'checked'|'pending';excerpt:string|null;url:string|null;materialId:string|null;reasons:string[];reasonText:string[]}[];
 fields:Record<string,string>;materialIds:string[];materials:{id:string;title:string;parseState:string}[];
};
type Action={busy:boolean;run:(fn:()=>Promise<unknown>,done?:string)=>Promise<boolean>};

/** This is also used by the legacy editor: previous drafts remain the student's own text. */
export function JapanSourceRead({plan,step,headingId,act,previous,onPreviousChange,onDone,onDraft,onClearDraft}:{
 plan:{id:string;version?:number};step:{id:string;artifact:{fields:string[]};attempts?:unknown[]};headingId:string;act:Action;
 previous:Record<string,string>;onPreviousChange:(value:Record<string,string>)=>void;onDone:()=>void;
 onDraft?:(value:Record<string,string>)=>void;onClearDraft:()=>void;
}){
 const [readingUrl,setReadingUrl]=useState<string|null>(null),[readError,setReadError]=useState<UError|null>(null),[message,setMessage]=useState('');
 const importStates=useRef(new Map<string,UrlImportState>());
 const attachmentStates=useRef(new Map<string,{key:string;baseVersion:number;confirmed:boolean}>());
 const [legacyKey,setLegacyKey]=useState(newKey);
 const pendingSave=useRef<{key:string;body:{stepId:string;fields:Record<string,string>;materialIds:string[];aiDrafted:boolean;sourceRead:{baseVersion:number;sourceHash:string}}}|null>(null);
 const query=new URLSearchParams({stepId:step.id});
 const source=useU<JapanSourceReadView>(`/guidance/${plan.id}/japan/source-read?${query}`,[plan.id,step.id,plan.version]);
 const waiting=(source.data?.materials??[]).filter(m=>['queued','parsing','processing'].includes(m.parseState));
 useEffect(()=>{if(!waiting.length)return;const timer=setInterval(()=>void source.reload(),3000);return()=>clearInterval(timer);},[waiting.map(m=>m.id).join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(source.data)onDraft?.(source.data.fields);},[source.data,onDraft]);
 const include=async(id:string)=>{
  if(!source.data)return;
  let attachment=attachmentStates.current.get(id);
  if(!attachment){attachment={key:newKey(),baseVersion:source.data.version,confirmed:false};attachmentStates.current.set(id,attachment);}
  if(!attachment.confirmed){try{await u('POST',`/guidance/${plan.id}/japan/source-read/material`,{materialId:id,baseVersion:attachment.baseVersion},{idem:attachment.key});attachment.confirmed=true;}catch(error){if((error as UError).code==='VERSION_CONFLICT'){attachmentStates.current.delete(id);await source.reload();}throw error;}}
  await source.reload();setMessage(t('已导入，正在读取正文…'));
 };
 const read=async(url:string)=>{
  if(readingUrl||act.busy)return;setReadingUrl(url);setReadError(null);setMessage('');
  let state=importStates.current.get(url);if(!state){state={};importStates.current.set(url,state);}
  try{const result=await importFromUrl(url,'unknown',extractLinked,state);await include(result.material.id);}
  catch(error){setReadError(error as UError);}
  finally{setReadingUrl(null);}
 };
 const d=source.data;
 // The append-only source import may make this panel newer than its parent plan; only an older package is stale.
 const stale=!!d&&typeof plan.version==='number'&&d.version<plan.version;
 const save=async()=>{
  if(!d||source.loading||stale||readingUrl||act.busy)return;
  const request=pendingSave.current??={key:newKey(),body:{stepId:step.id,fields:d.fields,materialIds:d.materialIds,aiDrafted:false,sourceRead:{baseVersion:d.version,sourceHash:d.sourceHash}}};
  let failure:UError|null=null;
  const ok=await act.run(async()=>{try{return await u('POST',`/guidance/${plan.id}/attempts`,request.body,{idem:request.key});}catch(error){failure=error as UError;throw error;}},t('已提交，反馈见下方。'));
  if(ok){pendingSave.current=null;onClearDraft();onDone();}
  else if(failure&&!['NETWORK','UNKNOWN'].includes((failure as UError).code)){pendingSave.current=null;if((failure as UError).code==='VERSION_CONFLICT')await source.reload();}
 };
 const savePrevious=async()=>{
  const fields=Object.fromEntries(Object.entries(previous).filter(([,value])=>value.trim()));
  if(!Object.keys(fields).length||act.busy)return;
  const ok=await act.run(()=>u('POST',`/guidance/${plan.id}/attempts`,{stepId:step.id,fields,materialIds:[],aiDrafted:false},{idem:legacyKey}),t('已提交，反馈见下方。'));
  if(ok){onClearDraft();setLegacyKey(newKey());onDone();}
 };
 const hasPrevious=Object.values(previous).some(value=>value.trim());
 const documents=d?[...d.sources].sort((a,b)=>Number(b.origin==='platform_update')-Number(a.origin==='platform_update')):[];
 const sourceCard=(doc:JapanSourceReadView['sources'][number],i:number)=><li key={`${doc.url}-${i}`}><div><a href={doc.url} target="_blank" rel="noreferrer noopener">{doc.title}</a>{doc.checkedOn?<span className="pj-muted us-small"> · {doc.checkedOn}</span>:null}{doc.origin==='platform_update'?<p className="pj-muted us-small">{t('平台补充资料')}</p>:null}{doc.scope?<p className="pj-muted us-small">{doc.scope}</p>:null}</div>{/^https:\/\//i.test(doc.url)?<button type="button" className="pj-btn" disabled={!!readingUrl||act.busy} onClick={()=>void read(doc.url)}>{readingUrl===doc.url?t('正在导入…'):t('读取这份官网资料')}</button>:null}</li>;
 return <section className="ug-source-read ug-submit" aria-labelledby={headingId}>
  <h3 id={headingId} tabIndex={-1}>{t('学校资料与申请要求')}</h3>
  <p className="pj-muted us-small">{t('已从这份 Skill 带入学校资料，无需重复填写。')}</p>
  {source.error?<ErrorBox error={source.error} onRetry={()=>void source.reload()}/>:null}
  {!d&&!source.error?<Loading/>:null}
  {d?<>
   <div className="ug-source-identity">{d.identity.map(ref=><div key={`${ref.kind}/${ref.id}/${ref.rev}`}><b>{ref.title}</b>{ref.field?<p>{ref.field}</p>:null}{ref.scope?<p className="pj-muted us-small">{ref.scope}</p>:null}</div>)}</div>
   <dl className="ug-source-target u-kv"><div className="ug-kvrow"><dt>{t('入学时间')}</dt><dd>{d.target.targetYear||t('还没确定')}</dd></div><div className="ug-kvrow"><dt>{t('申请课程')}</dt><dd>{d.target.degree||t('还没确定')}</dd></div><div className="ug-kvrow"><dt>{t('研究方向')}</dt><dd>{d.target.direction||t('还没确定')}</dd></div><div className="ug-kvrow"><dt>{t('申请方式')}</dt><dd>{d.target.category||t('还没确定')}</dd></div></dl>
   <h4>{t('学校公开资料')}</h4>
   <ul className="ug-source-docs">{documents.slice(0,3).map(sourceCard)}</ul>
   {documents.length>3?<details className="ug-source-other"><summary>{t('学校公开资料')} · {documents.length-3}</summary><ul className="ug-source-docs">{documents.slice(3).map(sourceCard)}</ul></details>:null}
   {message?<p className="us-small" role="status">{message}</p>:null}{waiting.length?<p className="pj-muted us-small" role="status">{t('已导入，正在读取正文…')}</p>:null}<ErrorBox error={readError}/>
   <ul className="ug-source-results">{d.items.map(item=><li key={item.key}><p><Badge state={item.status==='checked'?'completed':'awaiting_feedback'} label={item.status==='checked'?t('已按原件匹配'):t('仍需核实')}/> <b>{item.label}</b></p>{item.excerpt?<blockquote>{item.excerpt}</blockquote>:null}{item.url?<a href={item.url} target="_blank" rel="noreferrer noopener">{t('查看原文')}</a>:null}{item.reasonText.length?<p className="pj-muted us-small">{item.reasonText.map(tx).join('；')}</p>:null}</li>)}</ul>
   <details className="ug-source-summary"><summary>{t('已整理的资料')}</summary><dl className="u-kv">{Object.entries(d.fields).map(([field,value])=><div className="ug-kvrow" key={field}><dt>{tx(field)}</dt><dd className="ug-pre">{value}</dd></div>)}</dl></details>
   <p className="pj-muted us-small">{t('本步骤记录资料整理进度，不代表已满足申请条件。')} {t('继续后，未核实的事项仍会保留。')}</p>
   {stale?<p className="pj-warn" role="status">{t('资料更新了，请先刷新后再确认。')}</p>:null}
   <div className="u-actions"><button type="button" className="pj-btn primary" disabled={act.busy||source.loading||stale||!!readingUrl||waiting.length>0} onClick={()=>void save()}>{act.busy?t('正在提交…'):t('保存资料概览并继续')}</button><button type="button" className="pj-link" disabled={act.busy||source.loading||!!readingUrl} onClick={()=>void source.reload()}>{t('刷新资料')}</button></div>
  </>:null}
  <details className="ug-source-extra"><summary>{t('补充官方资料（可选）')}</summary><UrlImport license="unknown" onDone={()=>void source.reload()} onImported={include}/></details>
  {hasPrevious?<details className="ug-source-previous"><summary>{t('查看并编辑我之前填写的内容')}</summary><div className="ug-form">{step.artifact.fields.map((field,i)=><label key={field}>{tx(field)}<textarea id={`ug-work-${step.id}-${i}`} rows={3} maxLength={8000} value={previous[field]??''} onChange={event=>onPreviousChange({...previous,[field]:event.target.value})}/></label>)}<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void savePrevious()}>{t('提交修改后的版本')}</button></div></details>:null}
 </section>;
}
