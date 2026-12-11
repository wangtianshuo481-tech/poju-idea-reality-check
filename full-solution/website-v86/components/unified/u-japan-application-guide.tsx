'use client';
// One question or concrete action at a time. School research and the checklist are produced by the platform;
// only explicit personal choices are written here. Opening the page never starts research or an AI request.
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU,newKey,localDraftScope,uploadFile,downloadStoredMaterial,type UploadState,type UError} from './u-api';
import {extractUpload,UPLOAD_ACCEPT} from './u-shell';
import {Badge,ErrorBox,Loading,When} from './u-kit';
import {StudentAgentPanel} from './u-student-agent-panel';
import './u-japan-application-guide.css';

type Option={id:string;label:string;description?:string;url?:string|null;scope?:string;groupId?:string;courseScope?:readonly ('master'|'doctor'|'professional')[]|null;checkedOn?:string;sourceUrl?:string};
export type JapanApplicationGuideView={
 planId:string;version:number;stage:'choose_program'|'choose_goal'|'act'|'review';
 question:null|{key:'program'|'goal';prompt:string;help:string;options:Option[]};
 currentAction:null|{id:string;title:string;why:string;instructions:string[];kind:'choice'|'research_retry'|'personal_work';options:Option[];valueRequired:boolean;help:string|null;allowText?:boolean;textPrompt?:string;previousText?:string};
 nextPersonalAction?:JapanApplicationGuideView['currentAction'];reviewMessage?:string|null;
 checklist:{key:string;label:string;status:'checked'|'pending'|'personal_done';detail:string;sourceUrl?:string|null;quote?:string|null}[];
 research:null|{id:string;version:number;state:'queued'|'running'|'ready'|'partial'|'failed'|'stale';error:null|{code:string;message:string}};
 progress:{done:number;total:number;deferred:number};
 sourceDetails:{sources:{title:string;url:string;scope?:string|null;origin?:string;checkedOn?:string|null}[];identity:{title:string;field?:string|null;scope?:string|null}[];target:{targetYear:string;degree:string;direction:string;category:string}};
 ai:{available:boolean;sample:boolean};
 learnerProfile?:{program?:{label:string};goal?:{label:string};personalAnswers?:{question:string;valueLabel:string}[];latestOwnDraft?:{text:string;materialTitle:string|null}|null};
 personalWork?:{id:string;outcome:string;value?:string;personalText?:string;at:string}[];
};
type Pending={key:string;at:number;kind:'answer'|'action';actionId:string|null;body:Record<string,unknown>};
const readPending=(cacheKey:string):Pending|null=>{try{const value=JSON.parse(localStorage.getItem(cacheKey)||'null');return value&&Date.now()-value.at<7*86400000&&typeof value.key==='string'&&['answer','action'].includes(value.kind)&&value.body&&typeof value.body==='object'&&(value.kind==='answer'||typeof value.actionId==='string'&&/^[a-z0-9_-]{1,100}$/i.test(value.actionId))?value:null;}catch{return null;}};
const rememberPending=(cacheKey:string,value:Pending|null)=>{try{if(value)localStorage.setItem(cacheKey,JSON.stringify(value));else localStorage.removeItem(cacheKey);}catch{}};
const pendingOutcome=(pending:Pending|null)=>pending?.kind==='action'?pending.body.outcome:null;
const pendingChoice=(pending:Pending|null)=>typeof pending?.body.optionId==='string'?pending.body.optionId:typeof pending?.body.value==='string'?pending.body.value:'';
type WorkDraft={at:number;actionId:string;text:string;materialId:string};
const readWorkDraft=(key:string):WorkDraft|null=>{try{const value=JSON.parse(localStorage.getItem(key)||'null');return value&&Date.now()-value.at<7*86400000&&typeof value.actionId==='string'&&typeof value.text==='string'&&typeof value.materialId==='string'?value:null;}catch{return null;}};

export function JapanApplicationGuide({plan,step,ai,reloadPlan,disabled,previous,onPreviousChange,history,recordsOnly=false}:{
 plan:any;step:any;ai:any;reloadPlan:()=>Promise<void>;disabled:boolean;
 previous:Record<string,string>;onPreviousChange:(value:Record<string,string>)=>void;history?:ReactNode;recordsOnly?:boolean;
}){
 const base=`/guidance/${plan.id}/japan/application-guide`;
 const guide=useU<JapanApplicationGuideView>(base,[plan.id,plan.version]);
 const cacheKey=localDraftScope('japan-application-choice',plan.id);
 const workKey=localDraftScope('japan-application-work',plan.id);
 const pending=useRef<Pending|null>(readPending(cacheKey)),locked=useRef(false);
 const [editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<UError|null>(null),[choice,setChoice]=useState(()=>pendingChoice(pending.current)),[legacy,setLegacy]=useState(previous),[personalText,setPersonalText]=useState(''),[uploading,setUploading]=useState(false);
 const uploadState=useRef<{signature:string;state:UploadState}|null>(null);
 const promptRef=useRef<string|null>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{pending.current=readPending(cacheKey);setChoice(pendingChoice(pending.current));setError(null);},[cacheKey]);
 const d=guide.data?{...guide.data,currentAction:guide.data.currentAction??(editing?guide.data.nextPersonalAction??null:null)}:null,working=!!d&&['queued','running'].includes(d.research?.state??'');
 useEffect(()=>{if(!working)return;const timer=setInterval(()=>void guide.reload(),3000);return()=>clearInterval(timer);},[working,guide.reload]);
 const promptKey=d?.question?`question:${d.question.key}`:d?.currentAction?`action:${d.currentAction.id}`:d?.stage;
 useEffect(()=>{
  if(!promptKey||promptRef.current===promptKey)return;
  if(!pending.current){const draft=readWorkDraft(workKey),sameWork=!!draft&&!!d?.currentAction&&(draft.actionId===d.currentAction.id||d.currentAction.kind==='personal_work'&&draft.actionId.replace(/\d+$/,'')===d.currentAction.id.replace(/\d+$/,''));setChoice(sameWork?draft?.materialId??'':'');setPersonalText(sameWork?draft?.text??'':d?.currentAction?.previousText??'');}
  promptRef.current=promptKey;
 },[promptKey,workKey,d?.currentAction?.id,d?.currentAction?.previousText]);
 const rememberWork=(text:string,materialId:string)=>{const actionId=d?.currentAction?.id;if(!actionId)return;try{localStorage.setItem(workKey,JSON.stringify({at:Date.now(),actionId,text,materialId}));}catch{}};
 const selectChoice=(value:string)=>{setChoice(value);if(d?.currentAction?.kind==='personal_work')rememberWork(personalText,value);};
 const send=async(kind:'answer'|'action',outcome?:'done'|'need_help'|'later')=>{
  if(!d||disabled||locked.current||uploading)return;
  const question=d.question,action=d.currentAction;
  const personalWork=action?.kind==='personal_work';
  if(!pending.current&&((kind==='answer'&&(!question||!choice))||(kind==='action'&&(!action||outcome==='done'&&(personalWork?!choice&&!personalText.trim():action.valueRequired&&!choice)))))return;
  if(!pending.current){const body=kind==='answer'?{baseVersion:d.version,questionKey:question!.key,optionId:choice}:{baseVersion:d.version,outcome,...(outcome==='done'&&choice?{value:choice}:{}),...(outcome==='done'&&personalWork&&personalText.trim()?{personalText}:{})};pending.current={key:newKey(),at:Date.now(),kind,actionId:kind==='action'?action!.id:null,body};}
  const request=pending.current;rememberPending(cacheKey,request);locked.current=true;setBusy(true);setError(null);
  try{
   const path=request.kind==='answer'?base+'/answers':base+'/actions/'+request.actionId+'/result';
   const result=await u<JapanApplicationGuideView>('POST',path,request.body,{idem:request.key});
   pending.current=null;rememberPending(cacheKey,null);guide.setData(result);setEditing(false);setChoice('');if(kind==='action'&&outcome==='done'&&personalWork){try{localStorage.removeItem(workKey);}catch{}}
   await reloadPlan();heading.current?.focus();
  }catch(error){const failure=error as UError;if(!['NETWORK','UNKNOWN','IDEMPOTENCY_CONFLICT'].includes(failure.code)){pending.current=null;rememberPending(cacheKey,null);}setError(failure);if(failure.code==='VERSION_CONFLICT')await guide.reload();}
  finally{locked.current=false;setBusy(false);}
 };
 const retry=()=>pending.current?void send(pending.current.kind,pendingOutcome(pending.current) as 'done'|'need_help'|'later'|undefined):void guide.reload();
 const blocked=disabled||busy||guide.loading||uploading;
 const options=d?.question?.options??d?.currentAction?.options??[];
 const programQuestion=d?.question?.key==='program';
 const selectedProgram=programQuestion?options.find(option=>option.id===choice):null;
 const needsChoice=!!d?.question||!!d?.currentAction?.valueRequired;
 const exactPending=!!pending.current;
 const personalWork=d?.currentAction?.kind==='personal_work';
 const upload=async(file:File)=>{
  if(blocked||exactPending||!personalWork)return;setUploading(true);setError(null);
  const signature=[file.name,file.size,file.lastModified].join(':');if(uploadState.current?.signature!==signature)uploadState.current={signature,state:{}};
  try{await uploadFile(file,'own_work',extractUpload,uploadState.current.state);const materialId=uploadState.current.state.materialId;if(materialId){setChoice(materialId);rememberWork(personalText,materialId);}await guide.reload();}
  catch(error){setError(error as UError);}finally{setUploading(false);}
 };
 const mainHeading=d?.question?.prompt??d?.currentAction?.title??t('我的申请准备');
 const updateLegacy=(field:string,value:string)=>{const next={...legacy,[field]:value};setLegacy(next);onPreviousChange(next);};
 const RecordContainer=recordsOnly?'div':'details';
 return <article className="ujag-guide" aria-label={t('我的申请准备')}>
  <header className="ujag-context"><p className="ug-eyebrow">{t('我的申请准备')}</p>{d?<div className="ujag-target"><b>{d.sourceDetails.identity[0]?.title??plan.title}</b><span>{[d.sourceDetails.target.degree,d.sourceDetails.target.targetYear].filter(Boolean).join(' · ')}</span></div>:null}</header>
  {!recordsOnly?<StudentAgentPanel key={plan.id} plan={plan}/>:null}
  <RecordContainer className="ujag-details ujag-preparation-record">{!recordsOnly?<summary>{t('查看申请准备记录')}</summary>:null}
  {!d&&!guide.error?<Loading/>:null}<ErrorBox error={guide.error} onRetry={()=>void guide.reload()}/>
  {d?<>
   <section className="ujag-current" aria-live="polite">
    <h2 id={'ujag-heading-'+step.id} ref={heading} tabIndex={-1}>{mainHeading}</h2>
    {d.question?.help?<p id={'ujag-help-'+step.id} className="ujag-help">{d.question.help}</p>:null}
    {d.currentAction?.why?<p className="ujag-help">{d.currentAction.why}</p>:null}
    {d.currentAction?.instructions?.length?<ol className="ujag-instructions">{d.currentAction.instructions.map((instruction,i)=><li key={i}>{instruction}</li>)}</ol>:null}
    {d.currentAction?.help?<div className="ujag-coach-note" role="note">{d.currentAction.help}</div>:null}
    {programQuestion?<div className="ujag-program"><label className="ujag-sr-only" htmlFor={'ujag-program-'+step.id}>{mainHeading}</label><select id={'ujag-program-'+step.id} aria-labelledby={'ujag-heading-'+step.id} aria-describedby={d?.question?.help?'ujag-help-'+step.id:undefined} value={choice} disabled={blocked||exactPending} onChange={event=>selectChoice(event.target.value)}><option value="">{t('请选择')}</option>{options.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}</select>{selectedProgram?.description?<p className="pj-muted us-small">{selectedProgram.description}</p>:null}</div>:options.length?<fieldset className="ujag-options" disabled={blocked||exactPending}><legend className="ujag-sr-only">{mainHeading}</legend>{options.map(option=><label key={option.id} className={'ujag-option'+(choice===option.id?' is-selected':'')}><input type="radio" name={'application-choice-'+step.id} value={option.id} checked={choice===option.id} onChange={()=>selectChoice(option.id)}/><span><b>{option.label}</b>{option.description?<small>{option.description}</small>:null}</span></label>)}</fieldset>:null}
    {personalWork?<div className="ujag-personal-work"><label className="ujag-upload">{t('上传文件')}<input type="file" accept={UPLOAD_ACCEPT} disabled={blocked||exactPending} onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file);}}/></label>{uploading?<p className="pj-muted us-small" role="status">{t('正在上传…')}</p>:null}{d.currentAction?.allowText?<label>{d.currentAction.textPrompt}<textarea rows={3} maxLength={2000} value={personalText} disabled={blocked||exactPending} onChange={event=>{setPersonalText(event.target.value);rememberWork(event.target.value,choice);}}/></label>:null}</div>:null}
    {d.question?<button type="button" className="pj-btn primary ujag-confirm" disabled={blocked||!exactPending&&!choice} onClick={()=>void send('answer')}>{busy?t('正在保存你的选择…'):t('确认选择')}</button>:null}
    {d.currentAction?<div className="ujag-feedback" role="group" aria-label={t('这一步可以这样做')}><button type="button" className="pj-btn primary" disabled={blocked||(!exactPending&&(personalWork?!choice&&!personalText.trim():needsChoice&&!choice))||exactPending&&pendingOutcome(pending.current)!=='done'} onClick={()=>void send('action','done')}>{busy?t('正在保存你的选择…'):t(d.currentAction.kind==='choice'?'确认选择':d.currentAction.kind==='research_retry'?'继续准备':'我已完成')}</button><button type="button" className="pj-btn" disabled={blocked||exactPending&&pendingOutcome(pending.current)!=='need_help'} onClick={()=>void send('action','need_help')}>{t('我需要帮助')}</button><button type="button" className="pj-link" disabled={blocked||exactPending&&pendingOutcome(pending.current)!=='later'} onClick={()=>void send('action','later')}>{t('暂时跳过')}</button></div>:null}
    {d.stage==='review'&&!d.currentAction?<p className="ujag-help">{d.reviewMessage??t('继续后，未核实的事项仍会保留。')}</p>:null}
    {!d.currentAction&&d.nextPersonalAction?<button type="button" className="pj-btn" disabled={blocked||exactPending} onClick={()=>setEditing(true)}>{d.nextPersonalAction.title}</button>:null}
    <ErrorBox error={error} onRetry={retry}/>
    {exactPending&&!busy&&!error?<p role="status"><span>{t('结果尚未确认')}</span> <button type="button" className="pj-btn" disabled={disabled||guide.loading} onClick={retry}>{t('继续准备')}</button></p>:null}
   </section>
   {working?<p className="ujag-research" role="status"><span aria-hidden="true"/>{t('正在查看学校官方资料…')}</p>:null}
   {d.progress.total>0?<div className="ujag-progress"><div><span>{t('个人情况确认')}</span><b>{d.progress.done}/{d.progress.total}</b></div><progress max={d.progress.total} value={d.progress.done} aria-label={t('个人情况确认')}/></div>:null}
   <details className="ujag-details"><summary>{t('查看已整理的申请清单')}</summary><ul className="ujag-checklist">{d.checklist.map(item=><li key={item.key}><div><b>{item.label}</b><Badge state={item.status==='checked'?'completed':item.status==='personal_done'?'in_progress':'awaiting_feedback'} label={item.status==='checked'?t('已核对'):item.status==='personal_done'?t('已保存'):t('待核')}/></div><p>{item.detail}</p>{item.quote?<blockquote>{item.quote}</blockquote>:null}{item.sourceUrl?<a href={item.sourceUrl} target="_blank" rel="noreferrer noopener">{t('查看原文')}</a>:null}</li>)}</ul></details>
   <details className="ujag-details"><summary>{t('资料来源')}</summary><ul className="ujag-sources">{d.sourceDetails.sources.map((source,i)=><li key={`${source.url}-${i}`}><a href={source.url} target="_blank" rel="noreferrer noopener">{source.title}</a>{source.scope?<p className="pj-muted us-small">{source.scope}</p>:null}{source.origin==='platform_update'?<small className="pj-muted">{t('平台补充资料')}</small>:null}{source.checkedOn?<small className="pj-muted"> · {source.checkedOn}</small>:null}</li>)}</ul>{d.research?.error?<p className="pj-warn us-small">{tx(d.research.error.message)}</p>:null}</details>
  </>:null}
  {Object.values(legacy).some(value=>value.trim())||history||d?.personalWork?.length?<details className="ujag-details"><summary>{t('以前填写的内容')}</summary>{d?.personalWork?.length?<ol className="ujag-own-history">{[...d.personalWork].reverse().map(work=><li key={work.id}><p className="pj-muted us-small"><When at={work.at}/></p>{work.personalText?<pre className="ug-pre">{work.personalText}</pre>:null}{work.value?<button type="button" className="pj-link" onClick={()=>void downloadStoredMaterial({id:work.value!,title:d.currentAction?.options.find(option=>option.id===work.value)?.label??d.learnerProfile?.latestOwnDraft?.materialTitle??t('上传文件')}).catch(error=>setError(error as UError))}>{t('上传文件')}</button>:null}</li>)}</ol>:null}{Object.values(legacy).some(value=>value.trim())?<div className="ug-form">{Object.entries(legacy).map(([field,value])=><label key={field}>{tx(field)}<textarea rows={3} maxLength={8000} value={value} onChange={event=>updateLegacy(field,event.target.value)}/></label>)}</div>:null}{history}</details>:null}
  </RecordContainer>
 </article>;
}
