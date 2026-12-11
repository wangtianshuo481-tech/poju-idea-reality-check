'use client';
import {useEffect,useRef,useState} from 'react';
import {Plus,MessageSquare,UserRound,ClipboardList,BookOpen,Link2,FolderOpen,Settings2} from 'lucide-react';
import {t} from '../poju/poju-i18n';
import {ProfessionalEvidence} from '../unified/u-professional-evidence';
import {u,useU,localDraftScope,type UError} from '../unified/u-api';
import {GuidePlan} from '../unified/u-guide';
import {SettingsPage} from '../unified/u-shell';
import {StudentProfileForm} from '../unified/u-student-profile';
import {WorkspaceContextPanel} from '../unified/u-workspace-context';
import {StudentChat} from '../unified/u-student-chat';
import {TaskExploration,AdoptedExplorationActions} from '../unified/u-workspace-exploration';
import {TaskMaterials} from '../unified/u-task-materials';
import {TaskMethods} from '../unified/u-task-methods';
import {BudgetQuickSetup} from '../unified/u-agent-setup';
import {workspaceSelectionKey} from '../unified/u-add-reference';
import {canNavigateWithinWorkspace} from '../unified/u-navigation-guard';
import {Loading,ErrorBox} from '../unified/u-kit';
import {ADMISSIONS_RESOURCES,ADMISSIONS_WORKFLOW,STUDENT_OPTIONS,type StudentProfile} from '../../lib/unified/student-admissions';
import './student-workspace.css';
import './task-room.css';
type Task={id:string;title:string;displayTitle?:string;state:string;referenceTitle:string|null;custom?:boolean};
type Pane='context'|'conversation'|'evidence'|'preparation'|'profile'|'files'|'budget'|'resources';
export function WorkspaceHome({go,initialThread}:{go:(hash:string)=>void;initialThread?:string}){
 const scope=localDraftScope('workspace','home');
 const [choice,setChoice]=useState(()=>{try{return{scope,id:(initialThread??localStorage.getItem(workspaceSelectionKey())??'general').match(/^[\w-]{1,100}$/)?.[0]??'general'};}catch{return{scope,id:'general'};}});
 const selected=choice.scope===scope?choice.id:'general';
 const q=useU<{tasks:Task[];limited:boolean}>('/workspace'+(selected!=='general'?'?selected='+encodeURIComponent(selected):''),[scope]);
 const tasks=q.data?.tasks??[],active=tasks.find(x=>x.id===selected),thread=selected;
 const profile=useU<{version:number;profile:StudentProfile}>(active?.custom||!q.data?null:'/workspace/profile',[scope]);
 const health=useU<any>('/health',[scope]);
 const [pane,setPane]=useState<Pane>('conversation');
 const [contextRevision,setContextRevision]=useState(0);
 const choose=(id:string)=>{if(!canNavigateWithinWorkspace())return;if(initialThread&&id!==selected){const task=tasks.find(t=>t.id===id);go((task?.custom?'#/task/':'#/act/')+id);return;}setChoice({scope,id});setPane('conversation');try{localStorage.setItem(workspaceSelectionKey(),id);}catch{}};
 const open=(p:Pane)=>{if(pane===p||canNavigateWithinWorkspace())setPane(p);};
 useEffect(()=>{
  const refresh=()=>{void q.reload();void health.reload();};
  const rename=()=>{void q.reload();};
  window.addEventListener('focus',refresh);window.addEventListener('poju:task-history-changed',rename);
  return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('poju:task-history-changed',rename);};
 },[q.reload,health.reload]);
 const doneProfile=async()=>{await profile.reload();await health.reload();setPane('conversation');};
 if(!q.data)return <div className="pj-page"><ErrorBox error={q.error} onRetry={q.reload}/>{!q.error?<Loading/>:null}</div>;
 if(initialThread&&initialThread!=='general'&&!active)return <div className="pj-page"><h1>{t('找不到这个工作区内容')}</h1><a href="#/">{t('新任务')}</a></div>;
 if(active?.custom){
  const returnToChat=()=>{if(canNavigateWithinWorkspace()){setPane('conversation');void health.reload();}};
  return <div className="pj-page task-room">
   <ErrorBox error={q.error} onRetry={q.reload}/>
   <div hidden={pane!=='conversation'}>
    <StudentChat key={scope+':'+thread} thread={thread} title={active.displayTitle||active.title} personalProject
     profileVersion={0} health={health.data?.model} healthFailed={!!health.error} onRefreshHealth={health.reload} onBudget={()=>open('budget')} onContext={()=>open('context')}
     contextRevision={contextRevision}
     renderMaterials={props=><TaskMaterials thread={thread} subject={active.referenceTitle} {...props} onChanged={()=>{props.onChanged?.();setContextRevision(n=>n+1);}}/>}
     renderMethods={props=><TaskMethods thread={thread} contextRevision={contextRevision} {...props}/>}/>
    <TaskExploration key={thread} thread={thread} go={go}/>
    <AdoptedExplorationActions key={thread+':adopted'} thread={thread} revision={contextRevision}/>
   </div>
   {pane==='context'||pane==='budget'?<section className="tr-settings">
    <header><button type="button" className="pj-link" onClick={returnToChat}>{t('回到对话')}</button><b>{active.displayTitle||active.title}</b></header>
    {pane==='context'?<WorkspaceContextPanel key={scope+':context:'+thread} thread={thread}
      onSelect={id=>go('#/task/'+id)} onContinue={()=>setPane('conversation')} onSaved={()=>{void q.reload();setContextRevision(n=>n+1);}}/>:
     <SettingsPage tab="usage" serviceThread={thread} go={go} tabs={['usage']}/>}
   </section>:null}
  </div>;
 }
 if(!profile.data)return <div className="pj-page"><ErrorBox error={profile.error} onRetry={profile.reload}/>{!profile.error?<Loading/>:null}</div>;

 const label=(key:keyof typeof STUDENT_OPTIONS,value:string)=>t(STUDENT_OPTIONS[key].find(x=>x[0]===value)?.[1]??'尚未确定');
 return <div className="pj-page sa-workspace"><div className="sa-layout">
  <aside className="sa-rail" aria-label={t('我的事项与项目')}>
   <a className="sa-rail-row" href="#/"><Plus size={18}/><span>{t('新任务')}</span></a>
   <a className="sa-rail-row sa-add" href="#/library/objects"><BookOpen size={18}/><span>{t('学校与导师')}</span></a>
   <button className={'sa-rail-row'+(pane==='context'?' is-active':'')} type="button" onClick={()=>open('context')}><ClipboardList size={18}/><span>{t('背景与安排')}</span></button><h2>{t('我的事项与项目')}</h2><nav className="sa-targets">{tasks.map(task=><button key={task.id} type="button" className={'sa-rail-row'+(active?.id===task.id?' is-active':'')} aria-pressed={active?.id===task.id} onClick={()=>choose(task.id)}><span><b>{task.displayTitle||task.referenceTitle||task.title}</b><small>{t(task.state==='paused'?'已暂停':task.state==='cancelled'?'已结束':task.custom?'独立事项':'申请与准备')}</small></span></button>)}</nav>
   {!tasks.length?<p className="sa-small pj-muted"><a href="#/library/objects">{t('查看资料与准备入口')}</a></p>:null}{q.data?.limited?<a href="#/tasks">{t('查看全部任务')}</a>:null}
   <div className="sa-rail-tools">{([['profile','我的升学档案',UserRound],['files','资料与文件',FolderOpen],['resources','资料来源与出愿入口',Link2],['budget','使用与额度',Settings2]] as const).filter(([id])=>!active?.custom||!['profile','resources'].includes(id)).map(([id,label,Icon])=><button type="button" key={id} aria-label={t(label)} title={t(label)} className={'sa-rail-row'+(pane===id?' is-active':'')} onClick={()=>open(id)}><Icon size={17}/><span>{t(label)}</span></button>)}
    <details><summary>{t('更多功能')}</summary><a href="#/paths">{t('我的学习路线')}</a><a href="#/explore">{t('破局探索')}</a><a href="#/library/shared">{t('老师给你的练习')}</a></details>
   </div>
  </aside>
  <div className="sa-main"><ErrorBox error={q.error} onRetry={q.reload}/>
   <div className="sa-main-tabs"><button type="button" aria-pressed={pane==='conversation'} onClick={()=>open('conversation')}><MessageSquare size={16}/>{t('对话')}</button>{!active?.custom?<><button type="button" aria-pressed={pane==='preparation'} disabled={!active||!!active.custom} onClick={()=>open('preparation')}><ClipboardList size={16}/>{t('申请准备')}</button><button type="button" aria-pressed={pane==='evidence'} onClick={()=>open('evidence')}><BookOpen size={16}/>{t('申请要求与依据')}</button></>:null}<button type="button" aria-pressed={pane==='context'} onClick={()=>open('context')}>{t('背景与安排')}</button><span className="sa-target-name">{active?.displayTitle||active?.referenceTitle||active?.title||t('综合规划')}</span></div>
   {pane==='context'?<WorkspaceContextPanel key={scope+':context:'+thread} thread={thread} onSelect={id=>{void q.reload();choose(id);setPane('context');}} onSaved={()=>{void q.reload();void health.reload();}}/>:null}
   {pane==='conversation'?<><div className="wc-context-strip"><span>{t('当前背景、目标与下一步可以持续更正。')}</span><button type="button" onClick={()=>open('context')}>{t('查看背景与安排')}</button></div><StudentChat key={scope+':'+thread} thread={thread} title={active?.displayTitle||active?.referenceTitle||active?.title||t('一起准备你的下一步')} personalProject={!!active?.custom} profileVersion={profile.data.version} health={health.data?.model} healthFailed={!!health.error} onRefreshHealth={health.reload} onBudget={()=>open('budget')} onFiles={()=>open('files')} setup={<BudgetQuickSetup compact model={health.data?.model?.model} onSaved={health.reload}/>}/></>:null}
   {pane==='evidence'?<ProfessionalEvidence key={scope+':evidence:'+thread} thread={thread}/>:null}
   {pane==='preparation'&&active?<GuidePlan key={scope+':'+active.id} id={active.id} embedded go={go}/>:null}
   {pane==='profile'?<StudentProfileForm key={scope} saved={profile.data} onDone={doneProfile} onFiles={()=>open('files')}/>:null}
   {pane==='files'?<div className="sa-inside-settings"><button type="button" className="pj-link" onClick={()=>open('conversation')}>{t('回到对话')}</button><SettingsPage tab="data" go={go} tabs={['data']}/></div>:null}
   {pane==='budget'?<div className="sa-inside-settings"><button type="button" className="pj-link" onClick={()=>{void health.reload();open('conversation');}}>{t('回到对话')}</button><SettingsPage tab="usage" serviceThread={thread} go={go} tabs={['usage']}/></div>:null}
   {pane==='resources'?<AdmissionsResources/>:null}
  </div>

 </div></div>;
}
function ConnectionCheck({health}:{health:any}){
 const [result,setResult]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState<UError|null>(null);
 const check=async()=>{if(busy)return;setBusy(true);setError(null);try{setResult(await u('POST','/workspace/connection',{}));}catch(e){setError(e as UError);}finally{setBusy(false);}};
 const messages:Record<string,string>={connected:'密钥与模型访问验证通过。',missing_key:'AI 密钥尚未配置。',authentication:'密钥验证未通过，请在站点密钥设置中检查。',model_access:'当前密钥不能访问所配置的模型。',rate_limit:'服务暂时限流，请稍后验证。',provider_unavailable:'模型服务暂不可用。',network:'暂时未连上模型服务，请稍后验证。'};
 return <section className="sa-connection"><h2>{t('AI 连接')}</h2><p>{t(health?.configured?'站点已读取保存的密钥。':'AI 密钥尚未配置。')}{health?.model?' '+health.model:''}</p><button type="button" className="pj-btn" disabled={busy} onClick={()=>void check()}>{t(busy?'正在验证…':'验证 AI 连接')}</button><p className="sa-small pj-muted">{t('仅验证模型访问，不发送个人资料，不生成付费答复。')}</p>{result?<><p role="status">{t(result.reason==='insufficient_permissions'?'模型访问检查需要额外读取权限；这不代表已验证实际生成。':messages[result.code]??'模型服务暂不可用。')}</p>{result.providerStatus?<p className="sa-small pj-muted">HTTP {result.providerStatus} · {result.reason} · {result.responseFormat}</p>:null}</>:null}<ErrorBox error={error}/></section>;
}
function AdmissionsResources(){return <section className="sa-resources"><h1>{t('资料来源与出愿入口')}</h1><p>{t('先在这里了解官方流程。具体学校的申请入口、年份和要求会在对应项目中单独核对。')}</p><div className="sa-resource-grid">{ADMISSIONS_RESOURCES.map(([name,label,url])=><a key={name} href={url} target="_blank" rel="noreferrer noopener"><b>{name}</b><span>{t(label)}</span><small>{new URL(url).hostname}</small></a>)}</div><p className="pj-muted">{t('这些是外部官方或专业平台入口，并非已连接的账号。平台不会代你登录、缴费或正式提交申请。')}</p></section>;}
