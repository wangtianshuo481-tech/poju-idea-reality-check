'use client';

import {useCallback,useEffect,useRef,useState,type MouseEvent} from 'react';
import {PRODUCT_NAME} from '../../lib/product-brand';
import type {StudioWorld} from '../../lib/studio-types';
import {makeRequest,registerPageI18n} from '../poju/poju-api';
import {bootLang,useLang,t,tx,currentLang,locale} from '../poju/poju-i18n';
import {LanguagePending} from '../poju/poju-first-language';
import {setOwnerKey,setProduct,useSpace,setSpace} from '../unified/u-api';
import {DesktopNotices} from '../unified/u-desktop';
import {Inbox} from '../unified/u-guide';
import {ExperienceDetail} from '../unified/u-experience';
import {MarketCenter,MarketDetail} from '../unified/u-market';
import {SettingsPage} from '../unified/u-shell';
import {SavedLibraryProvider} from '../unified/u-saved-library';
import {canNavigateWithinWorkspace} from '../unified/u-navigation-guard';
import {ownerOf,ProductCtx,WorkspaceCtx} from './product-context';
import {SelvesView} from './selves-product';
import {PojuDraftProvider,PojuView} from './poju-product';
import {TeachView} from './teach-product';
import {GrowthWorkspace,GrowthMethods} from './growth-workspace';
import {WorkspaceStart} from './workspace-start';
import {WorkspaceHome} from './workspace-admissions-home';
import {WorkspaceLanguage} from './workspace-language';
import {BookOpen,FolderOpen,ListChecks,PanelsTopLeft,SquarePen,UsersRound,Compass,NotebookPen} from 'lucide-react';
import {WorkspaceFrame,type WorkspaceLink} from './workspace-sidebar';
import {captureWorkspacePosition,restoreWorkspacePosition,type WorkspaceViewPosition} from './workspace-view-position';
import '../poju/poju.css';
import './products.css';
import './workspace-shell.css';

registerPageI18n({t,tx,currentLang,locale});
export type Go=(hash:string)=>void;

const TAB_LABEL={market:'产品与试用',experience:'试用与反馈',operations:'运营验收台',data:'资料与授权',reminders:'提醒',usage:'用量与预算',account:'导出与删除',demo:'示例空间'};
const TABS=Object.keys(TAB_LABEL) as (keyof typeof TAB_LABEL)[];
const HOME='#/';
const HISTORY_KEY='pojuWorkspaceIndex';
const TASK_ORIGIN='pojuTaskOrigin';
const TASK_ROUTE=/^#\/(task|act|japan\/plan)\/([\w-]{1,100})(?:\?artifact=[\w%:-]{1,210})?$/;
const canReturnToTask=(route:string)=>/^#\/library(?:[/?]|$)/.test(route)||route==='#/settings'||TABS.some(tab=>route==='#/settings/'+tab)||/^#\/settings\/usage\/service-issues\/[\w-]{1,100}$/.test(route);
function returnTask(scope:string) {
 const entry=history.state?.[TASK_ORIGIN];
 return entry?.scope===scope&&typeof entry.route==='string'&&(entry.route===HOME||TASK_ROUTE.test(entry.route))?entry.route:null;
}
const STARTUP_TIMEOUT_MS=12_000;
const historyIndex=()=>typeof history.state?.[HISTORY_KEY]==='number'?history.state[HISTORY_KEY] as number:null;
const historyData=(index:number)=>({...history.state,[HISTORY_KEY]:index});
const NAV:WorkspaceLink[]=[
 {hash:HOME,label:'破局 Agent',icon:Compass,match:h=>h===HOME||h.startsWith('#/growth/breakthrough')},
 {hash:'#/growth/practice',label:'学习与实践 Agent',icon:BookOpen,match:h=>h.startsWith('#/growth/practice')},
 {hash:'#/growth/review',label:'复盘与 Skill 制作 Agent',icon:NotebookPen,match:h=>h.startsWith('#/growth/review')},
 {hash:'#/settings/data',label:'我的资料',icon:FolderOpen,match:h=>h==='#/settings/data'},
 {hash:'#/growth-methods',label:'Skill 库',icon:PanelsTopLeft,match:h=>h==='#/growth-methods'},
 {hash:'#/tasks',label:'历史任务',icon:ListChecks,match:h=>/^#\/tasks(?:\?|$)/.test(h)},
];
function routeTitle(hash:string,settings:keyof typeof TAB_LABEL|null){
 if(settings)return TAB_LABEL[settings];
 const direct=NAV.find(link=>link.match(hash));if(direct)return direct.label;
 if(hash.startsWith('#/japan'))return '准备日本升学';
 if(hash.startsWith('#/paths'))return '我的学习路线';
 if(hash.startsWith('#/library')||hash.startsWith('#/learn')||hash.startsWith('#/shared'))return 'Skill 与资料';
 if(hash.startsWith('#/act'))return '个人行动指导';
 if(ownerOf(hash)==='poju')return '破局探索';
 if(hash.startsWith('#/market'))return TAB_LABEL.market;
 if(hash.startsWith('#/experience/'))return TAB_LABEL.experience;
 return '继续任务';
}

export default function Workspace({initialHash=HOME}:{initialHash?:string}){
 const [world,setWorld]=useState<StudioWorld|null>(null);
 const [login,setLogin]=useState(false),[error,setError]=useState('');
 const [timedOut,setTimedOut]=useState(false);
 const [hash,setHash]=useState(initialHash),[account,setAccount]=useState(false),[drawer,setDrawer]=useState(false);
 const [,refreshTaskOrigin]=useState(0);
 const current=useRef(initialHash);
 const position=useRef(0);
 const undoingHistory=useRef(false);
 const main=useRef<HTMLElement>(null);
 const accountMenu=useRef<HTMLDivElement>(null);
 const previous=useRef('');
 const viewPositions=useRef(new Map<string,{scope:string;route:string;position:WorkspaceViewPosition}>());
 const startup=useRef<AbortController|null>(null);
 const {ready,lang}=useLang();
 const space=useSpace();
 const workspaceScope=(world?.ownerKey??'')+':'+space;
 const rememberView=useCallback(()=>{
  const position=captureWorkspacePosition(main.current);if(!position)return;
  const key=JSON.stringify([workspaceScope,current.current]),views=viewPositions.current;
  views.delete(key);views.set(key,{scope:workspaceScope,route:current.current,position});
  if(views.size>40)views.delete(views.keys().next().value!);
 },[workspaceScope]);
 useEffect(()=>{bootLang();},[]);
 // Each owner uses one private material library. Sharing still requires an explicit grant and separate permissions.
 setProduct(null);
 const load=useCallback(async()=>{
  startup.current?.abort();
  const attempt=new AbortController();
  startup.current=attempt;
  const delay=setTimeout(()=>{attempt.abort();if(startup.current===attempt)setTimedOut(true);},STARTUP_TIMEOUT_MS);
  setError('');setLogin(false);setTimedOut(false);
  try{
   const next=await makeRequest(null,()=>{if(startup.current===attempt)setLogin(true);},attempt.signal)('/api/world') as StudioWorld;
   if(startup.current===attempt&&!attempt.signal.aborted){setOwnerKey(next.ownerKey);setWorld(next);}
  }catch(error){
   const result=error as Error&{status?:number};
   if(startup.current===attempt&&!attempt.signal.aborted&&result.status!==401)setError(result.message);
  }finally{
   clearTimeout(delay);
   if(startup.current===attempt)startup.current=null;
  }
 },[]);
 useEffect(()=>{
  if(ready)void load();
  return()=>{const attempt=startup.current;startup.current=null;attempt?.abort();};
 },[load,ready]);

 const show=useCallback((next:string)=>{current.current=next;setHash(next);setAccount(false);setDrawer(false);},[]);
 useEffect(()=>{
  const read=()=>location.hash.startsWith('#/')?location.hash:initialHash;
  position.current=historyIndex()??0;
  if(historyIndex()===null)history.replaceState(historyData(position.current),'');
  show(read());
  const fromBrowser=()=>{
   const raw=location.hash;
   if(raw&&raw!=='#'&&!raw.startsWith('#/'))return;
   const next=read();
   const nextPosition=historyIndex();
   if(undoingHistory.current){if(nextPosition===position.current)undoingHistory.current=false;return;}
   if(next===current.current)return;
   if(!canNavigateWithinWorkspace()){
    if(nextPosition!==null&&nextPosition!==position.current){
     undoingHistory.current=true;
     history.go(position.current-nextPosition);
    }else history.replaceState(historyData(position.current),'',location.pathname+location.search+current.current);
    return;
   }
   position.current=nextPosition??position.current+1;
   if(nextPosition===null)history.replaceState(historyData(position.current),'');
   rememberView();
   show(next);
  };
  window.addEventListener('hashchange',fromBrowser);
  window.addEventListener('popstate',fromBrowser);
  return()=>{window.removeEventListener('hashchange',fromBrowser);window.removeEventListener('popstate',fromBrowser);};
 },[initialHash,show,rememberView]);
 const go=useCallback((next:string)=>{
  if(!next.startsWith('#/'))return false;
  if(next===current.current){setAccount(false);setDrawer(false);requestAnimationFrame(()=>main.current?.focus({preventScroll:true}));return true;}
  if(!canNavigateWithinWorkspace())return false;
  rememberView();
  position.current+=1;
  const origin=current.current===HOME?HOME:TASK_ROUTE.test(current.current)?current.current:canReturnToTask(current.current)?returnTask(workspaceScope):null;
  const state=historyData(position.current);
  if(origin&&canReturnToTask(next))state[TASK_ORIGIN]={route:origin,scope:workspaceScope};
  else delete state[TASK_ORIGIN];
  history.pushState(state,'',location.pathname+location.search+next);
  show(next);
  return true;
 },[show,workspaceScope,rememberView]);
 useEffect(()=>{
  const deleted=(event:Event)=>{
   const detail=(event as CustomEvent<{id:string;custom:boolean}>).detail;
   if(!detail||typeof detail.id!=='string'||!/^[\w-]{1,100}$/.test(detail.id)||typeof detail.custom!=='boolean')return;
   const matches=(route:string|null)=>{const match=route?TASK_ROUTE.exec(route):null;return !!match&&match[2]===detail.id&&(match[1]==='task')===detail.custom;};
   for(const[key,view]of viewPositions.current)if(view.scope===workspaceScope&&matches(view.route))viewPositions.current.delete(key);
   if(matches(current.current)){
    // The task manager has already checked unsaved work before the confirmed write.
    // The deleted page cannot remain active, including after an acknowledgement recovery.
    position.current+=1;const state=historyData(position.current);delete state[TASK_ORIGIN];
    history.pushState(state,'',location.pathname+location.search+HOME);show(HOME);
   }else if(matches(returnTask(workspaceScope))){
    const state=historyData(position.current);delete state[TASK_ORIGIN];
    history.replaceState(state,'');refreshTaskOrigin(n=>n+1);
   }
  };
  window.addEventListener('poju:task-deleted',deleted);
  return()=>window.removeEventListener('poju:task-deleted',deleted);
 },[show,workspaceScope]);
 const follow=(e:MouseEvent<HTMLDivElement>)=>{
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.button!==0||!(e.target instanceof Element))return;
  const link=e.target.closest('a[href]');
  if(!link||link.hasAttribute('download')||(link.getAttribute('target')&&link.getAttribute('target')!=='_self'))return;
  const to=link.getAttribute('href');
  if(!to?.startsWith('#/'))return;
  e.preventDefault();go(to);
 };
 useEffect(()=>{
  const key=JSON.stringify([workspaceScope,hash]);
  if(previous.current===key)return;
  previous.current=key;
  return restoreWorkspacePosition(main.current,viewPositions.current.get(key)?.position??null);
 },[hash,workspaceScope]);
 useEffect(()=>{document.title=ready?`${PRODUCT_NAME} · ${t('我的工作台')}`:PRODUCT_NAME;},[lang,ready]);
 useEffect(()=>{
  if(!account)return;
  const closeOutside=(e:PointerEvent)=>{if(e.target instanceof Node&&!accountMenu.current?.contains(e.target))setAccount(false);};
  document.addEventListener('pointerdown',closeOutside);
  return()=>document.removeEventListener('pointerdown',closeOutside);
 },[account]);

 if(!ready)return <LanguagePending/>;
 if(!world&&!login&&!error&&!timedOut)return <LanguagePending/>;
 if(!world)return <main className="pj-gate pw-startup"><section className="pw-startup-card" aria-labelledby="pw-startup-title">
  <h1 id="pw-startup-title" lang="en">{PRODUCT_NAME}</h1>
  <p role={login?'status':'alert'}>{login?t('这是你的私人空间，登录后进入。'):timedOut?t('打开工作台超时，请重试。'):tx(error)}</p>
  <div className="pw-startup-actions">
   {login?<a className="pj-btn primary" href={'/signin-with-chatgpt?return_to='+encodeURIComponent('/'+hash)}>{t('用ChatGPT继续')}</a>:<button type="button" className="pj-btn primary" onClick={()=>void load()}>{t('重新打开')}</button>}
   <WorkspaceLanguage/>
  </div>
 </section>
 </main>;

 const owner=ownerOf(hash);
 const active=owner==='teach'||owner==='poju'?owner:'selves';
 const settings=selectedSettings(hash);
 const taskOrigin=typeof window!=='undefined'&&canReturnToTask(hash)?returnTask(workspaceScope):null;
 return <WorkspaceCtx.Provider value><ProductCtx.Provider value={settings?'all':active}><SavedLibraryProvider key={world.ownerKey+':'+space}><PojuDraftProvider>
  <div className="pj-app pd-app pw-shell" data-product={active} onClick={follow}>
   <a className="pw-skip" href="#pj-main" onClick={e=>{e.preventDefault();main.current?.focus();}}>{t('跳到当前内容')}</a>
   <WorkspaceFrame key={workspaceScope} hash={hash} links={NAV} sectionTitle={routeTitle(hash,settings)} main={main}
    drawer={drawer} setDrawer={setDrawer} account={account} setAccount={setAccount} accountMenu={accountMenu} returnRoute={taskOrigin}
    accountLinks={<>{TABS.filter(tab=>active!=='teach'||tab!=='operations').map(tab=><a key={tab} href={'#/settings/'+tab} aria-current={settings===tab?'page':undefined}>{t(TAB_LABEL[tab])}</a>)}
     {space==='demo'?<button type="button" onClick={()=>{if(go(HOME))setSpace('real');}}>{t('回到我的空间')}</button>:null}</>}>
    <DesktopNotices/>
    {/^#\/tasks(?:\?|$)/.test(hash)?<WorkspaceStart key={world.ownerKey+':'+space+':tasks'} go={go} listing historyStatus={new URLSearchParams(hash.split('?')[1]??'').get('status')==='archived'?'archived':'active'}/>: /^#\/task\/[\w-]+(?:\?artifact=[\w%:-]{1,210})?$/.test(hash)||hash==='#/conversation/general'?<WorkspaceHome key={hash+':'+world.ownerKey+':'+space} initialThread={hash.split('/')[2]?.split('?')[0]} go={go}/>:hash==='#/market'?<MarketCenter key={world.ownerKey+':'+space} go={go}/>: /^#\/market\/[\w-]+$/.test(hash)?<MarketDetail key={hash+':'+world.ownerKey+':'+space} id={hash.split('/')[2]} go={go}/>: /^#\/experience-work\/[\w-]+$/.test(hash)?<WorkspaceHome key={hash+':'+world.ownerKey+':'+space} initialThread={hash.split('/')[2]?.split('?')[0]} go={go}/>: /^#\/experience\/[\w-]+$/.test(hash)?<ExperienceDetail key={hash} id={hash.split('/')[2]} go={go}/>:settings?<SettingsPage tab={settings} serviceThread={taskOrigin?TASK_ROUTE.exec(taskOrigin)?.[2]:undefined} go={go} tabs={TABS} reminders={<Inbox go={go}/>}/>
     :hash==='#/growth-methods'?<GrowthMethods/>:hash===HOME||/^#\/growth(?:\/|$)/.test(hash)?<GrowthWorkspace key={world.ownerKey+':'+space} hash={hash} go={go}/>
     :owner==='teach'?<TeachView hash={hash} go={go}/>
     :owner==='poju'?<PojuView hash={hash} go={go}/>
     :owner==='selves'?<SelvesView hash={hash} go={go}/>
     :<div className="pj-page"><h1>{t('找不到这个工作区内容')}</h1><p><a className="pj-btn primary" href={HOME}>{t('回到我的工作台')}</a> <a className="pj-btn" href={'/all'+hash}>{t('在旧版工作区打开链接')}</a></p></div>}
   </WorkspaceFrame>
  </div>
 </PojuDraftProvider></SavedLibraryProvider></ProductCtx.Provider></WorkspaceCtx.Provider>;
}

function selectedSettings(hash:string):keyof typeof TAB_LABEL|null{
 if(/^#\/settings\/usage\/service-issues\/[\w-]{1,100}$/.test(hash))return 'usage';
 const match=hash.match(/^#\/settings(?:\/(\w+))?$/);
 if(!match)return null;
 return TABS.find(tab=>tab===match[1])??'data';
}
