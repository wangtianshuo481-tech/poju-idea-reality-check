'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {BookOpen,ChevronDown,Search,X} from 'lucide-react';
import {currentLang,t,tx,useLang} from '../poju/poju-i18n';
import {localDraftScope,u,type UError} from '../unified/u-api';
import {ErrorBox,Loading} from '../unified/u-kit';
import type {TaskMethodRef} from '../../lib/unified/task-methods';
import './workspace-start-methods.css';

export type StartMethodSelection=TaskMethodRef&{title:string;versionLabel?:string};
type Candidate=StartMethodSelection&{description:string;reason:string;matched:boolean};
type Details=StartMethodSelection&{description:string;steps:string[];criteria:string[];cautions:string[];preparation?:string[];inputs?:string[];goals?:string[];intended_users?:string[];author?:string;example?:{situation:string;finishedWork:string}};
type Identity={scope:string;lang:string};
type ListState=Identity&{text:string;query:string;loading:boolean;options:Candidate[]|null;error:UError|null};
type DetailState=Identity&{key:string;loading:boolean;method:Details|null;error:UError|null};
type Props={
 text:string;
 selected:StartMethodSelection|null;
 disabled?:boolean;
 existingTask?:boolean;
 onSelect:(method:StartMethodSelection)=>void;
 onClose:()=>void;
};
const keyOf=(method:TaskMethodRef)=>JSON.stringify([method.kind,method.id,method.revision]);
const wording=(method:StartMethodSelection,value:string)=>method.kind==='guide'?tx(value):value;
const validEntry=(value:any):value is StartMethodSelection=>!!value&&(value.kind==='guide'||value.kind==='owned'||value.kind==='shared')&&typeof value.id==='string'&&/^[\w-]{1,100}$/.test(value.id)&&typeof value.revision==='string'&&/^[a-zA-Z0-9.:-]{1,128}$/.test(value.revision)&&typeof value.title==='string'&&(value.versionLabel===undefined||typeof value.versionLabel==='string');
const invalidResult=()=>Object.assign(new Error(t('没有得到可用的结果。')),{code:'UNKNOWN',status:502,next:''}) as UError;

/** Read-only discovery. Looking at a recommendation never selects a method or creates a task. */
export function WorkspaceStartMethods({text,selected,disabled=false,existingTask=false,onSelect,onClose}:Props){
 const {lang}=useLang(),scope=localDraftScope('task-start-methods','picker');
 const [form,setForm]=useState(()=>({scope,search:'',query:'',choice:selected?keyOf(selected):''}));
 const formState=form.scope===scope?form:{scope,search:'',query:'',choice:selected?keyOf(selected):''};
 const {search,query,choice}=formState;
 const changeForm=(patch:Partial<typeof formState>)=>setForm({...formState,...patch});
 const [list,setList]=useState<ListState|null>(null),[detail,setDetail]=useState<DetailState|null>(null);
 const [reload,setReload]=useState(0),[reloadDetail,setReloadDetail]=useState(0);
 const searchInput=useRef<HTMLInputElement>(null),listSequence=useRef(0),detailSequence=useRef(0);
 const heading=useId(),searchId=useId(),pickerId=useId(),hintId=useId();
 const current=(identity:Identity)=>identity.scope===localDraftScope('task-start-methods','picker')&&identity.lang===currentLang();
 useEffect(()=>{searchInput.current?.focus();},[]);
 useEffect(()=>{
  const identity={scope,lang},sequence=++listSequence.current,controller=new AbortController();
  setList({...identity,text,query,loading:true,options:null,error:null});
  void(async()=>{
   try{
    const result=await u<{options:Candidate[]}>('POST','/workspace/start/methods',{text,query},{signal:controller.signal});
    if(!Array.isArray(result?.options)||!result.options.every(option=>validEntry(option)&&typeof option.description==='string'&&typeof option.reason==='string'&&typeof option.matched==='boolean'))throw invalidResult();
    if(!controller.signal.aborted&&sequence===listSequence.current&&current(identity))setList({...identity,text,query,loading:false,options:result.options,error:null});
   }catch(error){if(!controller.signal.aborted&&sequence===listSequence.current&&current(identity))setList({...identity,text,query,loading:false,options:null,error:error as UError});}
  })();
  return()=>{controller.abort();listSequence.current++;};
 },[text,query,scope,lang,reload]);
 const shownList=list&&list.scope===scope&&list.lang===lang&&list.text===text&&list.query===query?list:null;
 const options=shownList?.options??[];
 const candidate=options.find(method=>keyOf(method)===choice)
  ??options.find(method=>selected&&keyOf(method)===keyOf(selected))
  ??options.find(method=>method.matched)??options[0];
 const candidateKey=candidate?keyOf(candidate):'';
 useEffect(()=>{
  const identity={scope,lang},sequence=++detailSequence.current,controller=new AbortController();
  if(!candidate){setDetail(null);return()=>{controller.abort();detailSequence.current++;};}
  const ref={kind:candidate.kind,id:candidate.id,revision:candidate.revision};
  setDetail({...identity,key:candidateKey,loading:true,method:null,error:null});
  void(async()=>{
   try{
    const result=await u<{method:Details}>('POST','/workspace/start/methods/preview',{method:ref},{signal:controller.signal});
    if(!validEntry(result?.method)||keyOf(result.method)!==candidateKey||typeof result.method.description!=='string'||![result.method.steps,result.method.criteria,result.method.cautions].every(items=>Array.isArray(items)&&items.every(item=>typeof item==='string')))throw invalidResult();
    if(!controller.signal.aborted&&sequence===detailSequence.current&&current(identity))setDetail({...identity,key:candidateKey,loading:false,method:result.method,error:null});
   }catch(error){if(!controller.signal.aborted&&sequence===detailSequence.current&&current(identity))setDetail({...identity,key:candidateKey,loading:false,method:null,error:error as UError});}
  })();
  return()=>{controller.abort();detailSequence.current++;};
 },[candidateKey,scope,lang,reloadDetail]);
 const shownDetail=detail&&detail.scope===scope&&detail.lang===lang&&detail.key===candidateKey?detail:null;
 const method=shownDetail?.method&&keyOf(shownDetail.method)===candidateKey?shownDetail.method:null;
 const searching=!shownList||shownList.loading;
 const select=()=>{
  if(disabled||!method||!candidate||!current({scope,lang})||keyOf(method)!==candidateKey)return;
  onSelect({kind:method.kind,id:method.id,revision:method.revision,title:method.title,versionLabel:method.versionLabel});
 };
 const sameDescription=candidate&&method&&wording(candidate,candidate.reason).trim()===wording(method,method.description).trim();
 return <section className="ws-method-picker" aria-labelledby={heading} onKeyDown={event=>{
  if(event.key==='Escape'&&!event.nativeEvent.isComposing&&event.keyCode!==229&&event.nativeEvent.keyCode!==229){event.preventDefault();event.stopPropagation();onClose();}
 }}>
  <div className="ws-method-heading"><h2 id={heading}><BookOpen size={19} aria-hidden="true"/>{t('选择方法')}</h2>
   <button type="button" className="pj-btn quiet" onClick={onClose}>{t(existingTask?'回到对话':'返回任务草稿')}</button>
  </div>
  <p id={hintId}>{t(existingTask?'更换方法只影响后续处理，仍有权读取的历史成果会保留。':'确认后从第一轮采用这个固定版本，返回或取消不会改变当前草稿。')}</p>
  <form className="ws-method-search" role="search" aria-label={t('搜索方法')} onSubmit={event=>{event.preventDefault();if(disabled||!current({scope,lang}))return;changeForm({choice:'',query:search.trim()});setReload(value=>value+1);}}>
   <label className="sa-sr" htmlFor={searchId}>{t('按名称或用途搜索方法')}</label>
   <div><Search size={17} aria-hidden="true"/><input ref={searchInput} id={searchId} type="search" value={search} maxLength={160} disabled={disabled}
    placeholder={t('按名称或用途搜索方法')} onChange={event=>{if(!disabled&&current({scope,lang}))changeForm({search:event.target.value});}}/></div>
   {search||query?<button type="button" className="pj-btn quiet" disabled={disabled} aria-label={t('清除搜索')} onClick={()=>{if(disabled||!current({scope,lang}))return;changeForm({search:'',query:'',choice:''});setReload(value=>value+1);searchInput.current?.focus();}}><X size={17} aria-hidden="true"/></button>:null}
   <button type="submit" className="pj-btn" disabled={disabled}>{t('搜索')}</button>
  </form>
  <div className="ws-method-results" aria-busy={searching}>
   <ErrorBox error={shownList?.error??null} onRetry={()=>setReload(value=>value+1)}/>
   {searching?<Loading/>:options.length?<>
    <label className="ws-method-choice" htmlFor={pickerId}>{t('选择方法')}<span>
     <select id={pickerId} value={candidateKey} disabled={disabled} aria-describedby={hintId} onChange={event=>{if(!disabled&&current({scope,lang}))changeForm({choice:event.currentTarget.value});}}>
      {options.map(option=><option key={keyOf(option)} value={keyOf(option)}>{option.matched?t('推荐')+' · ':''}{wording(option,option.title)} · {option.versionLabel||option.revision}</option>)}
     </select><ChevronDown size={16} aria-hidden="true"/>
    </span></label>
    <ErrorBox error={shownDetail?.error??null} onRetry={()=>setReloadDetail(value=>value+1)}/>
    {method?<article className="ws-method-detail">
     <h3>{wording(method,method.title)}</h3>
     {method.description?<p>{wording(method,method.description)}</p>:null}
     {candidate.matched&&candidate.reason&&!sameDescription?<p><strong>{t('与任务目标相关的方法说明')}</strong> · {wording(candidate,candidate.reason)}</p>:null}
     <dl><dt>{t('来源与许可')}</dt><dd>{t(method.kind==='guide'?'平台方法目录':method.kind==='shared'?'别人分享给我的':'本账户发布的方法')}<small>{t('本任务可使用该版本的方法步骤和判断标准。')}</small></dd>
      {method.author?<><dt>{t('作者')}</dt><dd>{method.author}</dd></>:null}<dt>{t('固定版本')}</dt><dd>{method.versionLabel||method.revision}</dd></dl>
     {method.inputs?.length?<><h4>{t('需要的输入')}</h4><ul>{method.inputs.map((s,i)=><li key={i}>{wording(method,s)}</li>)}</ul></>:null}{method.preparation?.length?<><h4>{t('准备')}</h4><ul>{method.preparation.map((s,i)=><li key={i}>{wording(method,s)}</li>)}</ul></>:null}
     {method.goals?.length?<><h4>{t('目标')}</h4><p>{method.goals.map(s=>wording(method,s)).join(' · ')}</p></>:null}{method.intended_users?.length?<><h4>{t('适用范围')}</h4><p>{method.intended_users.map(s=>wording(method,s)).join(' · ')}</p></>:null}{method.example?<details><summary>{t('示例')}</summary><p>{wording(method,method.example.situation)}</p><pre style={{whiteSpace:'pre-wrap'}}>{wording(method,method.example.finishedWork)}</pre></details>:null}
     <h4>{t('查看方法步骤')}</h4><ol>{method.steps.map((step,index)=><li key={index}>{wording(method,step)}</li>)}</ol>
     {method.criteria.length?<><h4>{t('完成标准')}</h4><ul>{method.criteria.map((criterion,index)=><li key={index}>{wording(method,criterion)}</li>)}</ul></>:null}
     {method.cautions.length?<><h4>{t('使用限制')}</h4><ul>{method.cautions.map((caution,index)=><li key={index}>{wording(method,caution)}</li>)}</ul></>:null}
    </article>:!shownDetail?.error?<Loading/>:null}
   </>:!shownList?.error?<p role="status">{t(query?'未找到匹配的方法，可以换个词或清除搜索。':'暂无可用方法。')}</p>:null}
  </div>
  <footer className="ws-method-footer"><p>{t('方法查询不会创建任务，也不消耗 AI 回合。')}</p>
   <button type="button" className="pj-btn primary" disabled={disabled||searching||!method} onClick={select}>{t('确认采用此方法')}</button>
  </footer>
 </section>;
}
