'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {ArrowLeft,BookOpen} from 'lucide-react';
import {t,tx} from '../poju/poju-i18n';
import {useU} from './u-api';
import {ErrorBox,Loading} from './u-kit';
import {useShelfWrite} from './u-shelf-write';
import {TaskCollaborators} from './u-workspace-continuity';
import type {TaskMethodRef} from '../../lib/unified/task-methods';

type MethodEntry=TaskMethodRef&{title:string;versionLabel?:string};
type Candidate=MethodEntry&{description:string;reason:string;matched:boolean};
type Selection=MethodEntry&{available:boolean};
type MethodList={version:number;selected:Selection|null;options:Candidate[]};
type Props={
 thread:string;
 visible:boolean;
 contextRevision:number;
 onClose:()=>void;
 onChanged:()=>void;
 onBlockedChange:(blocked:boolean)=>void;
 returnLabel?:string;
};

const methodKey=(m:TaskMethodRef)=>JSON.stringify([m.kind,m.id,m.revision]);
const methodText=(m:MethodEntry,value:string)=>m.kind==='guide'?tx(value):value;

function Provenance({method}:{method:MethodEntry}){
 return <dl className="tr-method-facts">
  <dt>{t('来源与许可')}</dt>
  <dd>{t(method.kind==='guide'?'平台 Skill 库':method.kind==='shared'?'别人分享给我的':'我发布的 Skill')}<small>{t('这个对话可以使用此版本 Skill 的步骤和判断标准。')}</small></dd>
  <dt>{t('使用的版本')}</dt><dd>{method.versionLabel||method.revision}</dd>
 </dl>;
}

type MethodDetails=MethodEntry&{steps:string[];criteria:string[];cautions:string[];inputs?:string[];preparation?:string[]};

function MethodPreview({base,method}:{base:string;method:MethodEntry}){
 const [open,setOpen]=useState(false),id=useId();
 const path=base+'/'+method.kind+'/'+encodeURIComponent(method.id)+'?revision='+encodeURIComponent(method.revision);
 const details=useU<{method:MethodDetails}>(open?path:null);
 const entry=details.error?null:details.data?.method;
 const shown=entry&&methodKey(entry)===methodKey(method)?entry:null;
 return <div className="tr-method-preview">
  <button type="button" className="pj-link" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}>{t('查看 Skill 步骤')}</button>
  <div hidden={!open} id={id}>
   {open?<><ErrorBox error={details.error} onRetry={details.reload}/>
    {shown?<>{shown.inputs?.length?<><h4>{t('需要的输入')}</h4><ul>{shown.inputs.map((s,i)=><li key={i}>{methodText(shown,s)}</li>)}</ul></>:null}{shown.preparation?.length?<><h4>{t('准备')}</h4><ul>{shown.preparation.map((s,i)=><li key={i}>{methodText(shown,s)}</li>)}</ul></>:null}<ol>{shown.steps.map((s,i)=><li key={i}>{methodText(shown,s)}</li>)}</ol>
     {shown.criteria.length?<><strong>{t('完成标准')}</strong><ul>{shown.criteria.map((s,i)=><li key={i}>{methodText(shown,s)}</li>)}</ul></>:null}
     {shown.cautions.length?<><strong>{t('使用限制')}</strong><ul>{shown.cautions.map((s,i)=><li key={i}>{methodText(shown,s)}</li>)}</ul></>:null}
    </>:!details.error?<Loading/>:null}
   </>:null}
  </div>
 </div>;
}

export function TaskMethods({thread,visible,contextRevision,onClose,onChanged,onBlockedChange,returnLabel}:Props){
 const path='/workspace/conversations/'+encodeURIComponent(thread)+'/methods';
 const query=useU<MethodList>(visible?path:null,[contextRevision]);
 const write=useShelfWrite('task-method:'+thread);
 const [choice,setChoice]=useState(''),[showAll,setShowAll]=useState(false);
 const heading=useId(),picker=useId();
 const returnButton=useRef<HTMLButtonElement>(null),pickerInput=useRef<HTMLSelectElement>(null),headingNode=useRef<HTMLHeadingElement>(null);
 const [collaboratorsBlocked,setCollaboratorsBlocked]=useState(false);
 const blocked=write.busy||write.uncertain||collaboratorsBlocked;
 useEffect(()=>{onBlockedChange(blocked);},[blocked,onBlockedChange]);
 const result=query.error?null:query.data;
 const current=result?.selected;
 const all=result?.options??[];
 const options=all.filter(m=>!current||methodKey(m)!==methodKey(current));
 const hasRecommendations=all.some(m=>m.matched);
 const canExpand=hasRecommendations&&options.some(m=>!m.matched);
 const visibleOptions=!hasRecommendations||showAll?options:options.filter(m=>m.matched||methodKey(m)===choice);
 const candidate=options.find(m=>methodKey(m)===choice)??(!choice?options.find(m=>m.matched):undefined);
 const description=candidate?methodText(candidate,candidate.description):'';
 const reason=candidate?.matched?methodText(candidate,candidate.reason):'';
 const sameExplanation=reason.trim().replace(/\s+/g,' ')===description.trim().replace(/\s+/g,' ');
 const locked=blocked||query.loading||!result;
 useEffect(()=>{if(visible&&result&&typeof document!=='undefined'&&document.activeElement===headingNode.current)pickerInput.current?.focus();},[visible,!!result]);
 const apply=async(action?:'select'|'remove')=>{
  if(action&&(locked||action==='select'&&!candidate))return;
  const initiator=typeof document==='undefined'?null:document.activeElement;
  const r=await write.run(action&&result?{method:'POST',path,body:{
   action,version:result.version,...(action==='select'&&candidate?{method:{kind:candidate.kind,id:candidate.id,revision:candidate.revision}}:{}),
  }}:undefined);
  if(r){setChoice('');setShowAll(false);onChanged();}
  await query.reload();
  if(r&&action==='select'&&(typeof document==='undefined'||document.activeElement===initiator||document.activeElement===document.body||document.activeElement?.isConnected===false))returnButton.current?.focus();
 };
 if(!visible)return null;
 return <section className="tm-panel tr-method-panel" aria-labelledby={heading}>
  <div className="tm-heading"><h2 ref={headingNode} id={heading} tabIndex={-1}><BookOpen size={21} aria-hidden="true"/>{t('Skill')}</h2>
   <button ref={returnButton} type="button" className="pj-btn quiet" disabled={write.busy} onClick={onClose}><ArrowLeft size={16} aria-hidden="true"/>{returnLabel??t('回到对话')}</button>
  </div>
  <ErrorBox error={query.error} onRetry={query.reload}/>
  {!result&&!query.error?<Loading/>:null}
  {result?<><section className="tr-method-current" aria-live="polite">
   <h3>{t('已启用的 Skill')}</h3>
   {current?<><p><strong>{current.available?methodText(current,current.title):t('该版本已不可用。')}</strong></p>
    {current.available?<><Provenance method={current}/><MethodPreview key={methodKey(current)} base={path} method={current}/></>:null}
    {current.available?<p className="tm-hint">{t('更换 Skill 后，Agent 会在后续回复中使用新 Skill，已有内容会保留。')}{' '}{t('如果原资料或 Skill 的使用许可被撤回，相关历史内容将无法查看。')}</p>:null}
    <button type="button" className="pj-btn quiet" disabled={locked} onClick={()=>void apply('remove')}>{t('在这个对话中停用')}</button>
   </>:<p>{t('还没有启用 Skill。')}</p>}
  </section>
  {options.length?<section className="tr-method-choices">
   <div id={picker+'-list'}>{visibleOptions.length?<label className="tr-method-picker" htmlFor={picker}>{t('选择 Skill')}
    <select ref={pickerInput} data-task-focus id={picker} value={candidate?methodKey(candidate):''} disabled={locked} onChange={e=>setChoice(e.currentTarget.value)}>
     <option value="" disabled>{t('选择 Skill')}</option>
     {visibleOptions.map(m=><option key={methodKey(m)} value={methodKey(m)}>{m.matched?t('推荐')+' · ':''}{methodText(m,m.title)} · {m.versionLabel||m.revision}</option>)}
    </select>
   </label>:null}</div>
   {canExpand?<button type="button" className="pj-link tr-method-more" aria-expanded={showAll} aria-controls={picker+'-list'} onClick={()=>setShowAll(v=>!v)}>{t(showAll?'收起':'查看全部 Skill')}</button>:null}
   {candidate?<div className="tr-method-detail">
    <h3>{methodText(candidate,candidate.title)}</h3>
    {description&&!sameExplanation?<p>{description}</p>:null}
    {reason?<p><strong>{t('为什么推荐这个 Skill')}</strong> · {reason}</p>:null}
    <Provenance method={candidate}/>
    <MethodPreview key={methodKey(candidate)} base={path} method={candidate}/>
    <button type="button" className="pj-btn primary" disabled={locked} onClick={()=>void apply('select')}>{t(current?'更换 Skill':'启用这个 Skill')}</button>
   </div>:null}
  </section>:!current?<p>{t('暂无可用 Skill。')}</p>:null}</>:null}
  <TaskCollaborators refreshKey={result?.version} thread={thread} onBlockedChange={setCollaboratorsBlocked} onChanged={()=>{void query.reload();onChanged();}}/>
  <ErrorBox error={write.error}/>
  {write.uncertain?<div className="pj-warn" role="status"><p>{t('上次保存结果尚未确认，请先确认原请求。')}</p><button type="button" className="pj-btn" disabled={write.busy} onClick={()=>void apply()}>{t('确认上次保存结果')}</button></div>:null}
 </section>;
}
