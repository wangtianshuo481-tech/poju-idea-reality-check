'use client';
// Shared pieces of the unified pages (2026-11-12): the sample-space banner (always shown inside the sample space), an
// error box that says what to do next, status labels, empty states. No endless "thinking" animation: loading text only.
import {useEffect,useRef,type ReactNode} from 'react';
import {t,tx,fmtDate} from '../poju/poju-i18n';
import {useSpace,setSpace,type UError} from './u-api';
import {japanTargetArtifactLabel} from './u-japan-target-options';
import './unified.css';

export function DemoBanner({onExit}:{onExit?:()=>void}={}){
 const sp=useSpace();if(sp!=='demo')return null;
 return <div className="u-demo" role="status"><b>{t('示例空间')}</b><span>{t('这里的内容都是示例，不是 AI 的真实结果，也不计入用量和效果统计。')}</span><button type="button" className="pj-btn" onClick={()=>{onExit?.();setSpace('real');}}>{t('回到我的空间')}</button></div>;
}
export function ErrorBox({error,onRetry}:{error:UError|Error|null;onRetry?:()=>void}){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(error&&ref.current){try{ref.current.scrollIntoView({block:'center',behavior:'smooth'});ref.current.focus({preventScroll:true});}catch{}}},[error]);
 if(!error)return null;const e=error as UError;
 const message=e.sourceText?tx(e.sourceText.message):e.message;
 const next=e.sourceText?tx(e.sourceText.next):e.next;
 return <div className="u-error" role="alert" tabIndex={-1} ref={ref}><p>{message}</p>{next?<p className="u-next">{next}</p>:null}{onRetry?<button type="button" className="pj-btn" onClick={onRetry}>{t('重试')}</button>:null}</div>;
}
export function Loading({what}:{what?:string}){return <p className="u-loading" aria-live="polite">{what??t('正在载入…')}</p>;}
export function Empty({title,children}:{title:string;children?:ReactNode}){return <div className="u-empty"><p className="u-empty-t">{title}</p>{children}</div>;}
const TONE:Record<string,'ok'|'warn'|'bad'|'info'|'mute'>={
 completed:'ok',succeeded:'ok',pass:'ok',parsed:'ok',published:'ok',active:'info',kept:'ok',recommended:'ok',
 completed_with_gaps:'warn',unknown:'warn',needs_revision:'warn',needs_human:'warn',blocked:'warn',paused:'mute',needs_critical_input:'warn',awaiting_feedback:'info',awaiting_submission:'info',
 failed:'bad',fail:'bad',rejected:'bad',cancelled:'mute',withdrawn:'mute',disabled:'bad',duplicate:'mute',screened_out:'mute',
};
export function Badge({state,label}:{state:string;label:string}){return <span className={'u-badge u-'+(TONE[state]??'info')}>{label}</span>;}
export function When({at}:{at:string|null|undefined}){return at?<time dateTime={at}>{fmtDate(at,true)}</time>:null;}
export function HandInReference({id}:{id:string}){
 return <span className="us-small">{t('提交编号')} <code className="ug-receipt-code" data-receipt-id={id}>{id}</code></span>;
}
const SAMPLE_FIELD_LABELS:readonly Record<string,string>[]=[
 {copy_name:'工作副本名称'},{duplicate_keys:'疑似重复的组合'},{result_table:'整理后的表格'},{explanation:'说明'},
 {phenomenon:'观察到的现象',unknown:'未知点',reason:'研究意义'},
 {evidence:'证据',unknown_condition:'待查证的条件'},
 {sample_email_subject:'邮件标题',sample_email_body:'邮件正文'},
];
/** Translate the default result and bundled practice field groups. An author's other labels are their own. */
export function artifactFieldLabel(field:string,fields?:readonly string[]):string|null{
 const targetLabel=japanTargetArtifactLabel(field,fields);if(targetLabel)return targetLabel;
 if(field==='result'&&(!fields||(fields.length===1&&fields[0]==='result')))return t('成果');
 if(!fields)return null;
 for(const labels of SAMPLE_FIELD_LABELS){
  const keys=Object.keys(labels);
  if(Object.hasOwn(labels,field)&&keys.length===fields.length&&keys.every(key=>fields.includes(key)))return t(labels[field]);
 }
 return null;
}
/** 2026-11-16 (spec 03 反馈): what this version already does, and the one place that matters most for the next step in the
 *  person's own words. The model's sentences are shown as written; `loc` names the field in the reader's language. */
export function FeedbackSaid({achieved,focus,loc=(s:string)=>s,text=(s:string)=>s}:{achieved?:string|null;focus?:{location:string;quote:string|null;point:string;next:string}|null;loc?:(s:string)=>string;text?:(s:string)=>string}){
 // a record from an import may not have this shape: show only what is text
 if(typeof achieved!=='string')achieved=null;
 if(!focus||typeof focus!=='object'||typeof focus.point!=='string'||typeof focus.next!=='string'||typeof focus.location!=='string')focus=null;
 else if(typeof focus.quote!=='string')focus={...focus,quote:null};
 if(!achieved&&!focus)return null;
 return <div className="ug-said">
  {achieved?<p><b>{t('这一版已经做到：')}</b>{text(achieved)}</p>:null}
  {focus?<div className="ug-focus"><p><b>{t('最影响下一步的一点')}</b> · {loc(focus.location)}</p>{focus.quote?<blockquote>{focus.quote}</blockquote>:null}<p>{text(focus.point)}</p><p><b>{t('下一次：')}</b>{text(focus.next)}</p></div>:null}
 </div>;
}
export function Section({title,children,aside}:{title:string;children:ReactNode;aside?:ReactNode}){return <section className="u-sec"><div className="u-sec-h"><h2>{title}</h2>{aside}</div>{children}</section>;}
