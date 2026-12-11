'use client';
import {useEffect,useState} from 'react';
import {Plus,BookOpen} from 'lucide-react';
import {t} from '../poju/poju-i18n';
import {useU,localDraftScope} from '../unified/u-api';
import {GuidePlan} from '../unified/u-guide';
import {japanTargetInstructionHeadline} from '../unified/u-japan-target-options';
import {workspaceSelectionKey} from '../unified/u-add-reference';
import {Loading,ErrorBox} from '../unified/u-kit';
import './workspace-home.css';
type Task={id:string;title:string;state:string;stepId:string|null;instruction:string|null;stepState:string|null;referenceTitle:string|null;sourceReadStep?:boolean;applicationGuideStep?:boolean};
export function WorkspaceHome({go}:{go:(hash:string)=>void}){
 const scope=localDraftScope('workspace','home');
 const [choice,setChoice]=useState(()=>{try{return {scope,id:(localStorage.getItem(workspaceSelectionKey())??'').match(/^[\w-]{1,100}$/)?.[0]??null};}catch{return {scope,id:null};}});
 const selected=choice.scope===scope?choice.id:null;
 const q=useU<{tasks:Task[];limited:boolean}>('/workspace'+(selected?'?selected='+encodeURIComponent(selected):''),[scope]);
 const tasks=q.data?.tasks??[],active=tasks.find(task=>task.id===selected)??tasks.find(task=>task.state==='active')??tasks[0];
 const choose=(id:string)=>{setChoice({scope,id});try{localStorage.setItem(workspaceSelectionKey(),id);}catch{}};
 useEffect(()=>{const refresh=()=>void q.reload();window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[q.reload]);
 return <div className="pj-page wsh-home wsh-guided">
  <header className="wsh-heading"><div><h1>{t('我的工作台')}</h1><p>{t(active?.applicationGuideStep?'我们会整理学校资料，你只需要确认自己的情况。':'提交后会显示反馈；完成后继续下一步。')}</p></div><a className="pj-btn primary" href="#/library"><Plus size={17} aria-hidden="true"/>{t('添加 Skill')}</a></header>
  <ErrorBox error={q.error} onRetry={q.reload}/>{!q.data&&!q.error?<Loading/>:null}
  {q.data?<div className="wsh-learning-layout">
   <aside className="wsh-skill-rail" aria-label={t('我的 Skill')}><h2>{t('我的 Skill')}</h2>
    {/* ThreadList row structure adapted from assistant-ui (MIT); see docs/vendor/assistant-ui-workspace.md. */}
    {tasks.length?<nav data-slot="thread-list" className="wsh-task-list">{tasks.map(task=><div key={task.id} className={'wsh-task-row'+(active?.id===task.id?' is-active':'')}>
     <button type="button" aria-pressed={active?.id===task.id} aria-current={active?.id===task.id?true:undefined} onClick={()=>choose(task.id)} title={task.referenceTitle||task.title}>
      <b className="wsh-task-title">{task.referenceTitle||task.title}</b><span className="wsh-task-action">{task.applicationGuideStep?t('我的申请准备'):task.sourceReadStep?t('学校资料与申请要求'):(task.instruction&&japanTargetInstructionHeadline(task.instruction))||task.instruction||task.title}</span>
     </button>
    </div>)}</nav>:<p>{t('从 Skill 库点“＋”，直接开始第一步。')}</p>}
    <a className="pj-btn quiet" href="#/library"><Plus size={15} aria-hidden="true"/>{t('添加 Skill')}</a>
    {q.data.limited?<p className="pj-muted us-small">{t('更多任务在“我的任务”中查看。')}</p>:null}
    <details><summary>{t('工作台其他功能')}</summary><a href="#/own">{t('用我的材料开始')}</a><a href="#/paths">{t('我的学习路线')}</a><a href="#/library/shared">{t('老师给你的练习')}</a><a href="#/explore">{t('破局探索')}</a></details>
   </aside>
   <section className="wsh-current" aria-label={t('当前这一步')}>
    {active?<GuidePlan key={scope+':'+active.id} id={active.id} embedded go={go}/>:<div className="wsh-empty"><BookOpen size={36} aria-hidden="true"/><h2>{t('从 Skill 库点“＋”，直接开始第一步。')}</h2><p>{t('选择左侧 Skill，在这里逐步完成任务。')}</p><a className="pj-btn primary" href="#/library"><Plus size={17} aria-hidden="true"/>{t('添加 Skill')}</a><a href="#/library/shared">{t('老师给你的练习')}</a></div>}
   </section>
  </div>:null}
 </div>;
}
