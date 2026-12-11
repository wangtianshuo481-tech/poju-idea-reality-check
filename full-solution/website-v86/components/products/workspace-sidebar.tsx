'use client';

import {useCallback,useEffect,useRef,useState,useSyncExternalStore,type ReactNode,type RefObject} from 'react';
import {PRODUCT_NAME,PRODUCT_MARK} from '../../lib/product-brand';
import {ChevronDown,ChevronLeft,ChevronRight,Menu,PanelLeftClose,PanelLeftOpen,Pin,RefreshCw,UserRound,X,type LucideIcon} from 'lucide-react';
import {fmtDate,locale,t} from '../poju/poju-i18n';
import {localDraftScope,useU} from '../unified/u-api';
import {WorkspaceLanguage} from './workspace-language';
import {WorkspaceTaskActions,WorkspaceTaskManager,workspaceTaskHref,workspaceTaskTitle,type WorkspaceTaskRow} from './workspace-task-actions';

export type WorkspaceLink={hash:string;label:string;icon:LucideIcon;match:(hash:string)=>boolean};
type TaskRow=WorkspaceTaskRow&{custom:boolean;updatedAt:string};
type TaskHistory={tasks:TaskRow[];nextCursor?:string|null};
const historyPath='/workspace?view=history';
const mobileQuery='(max-width: 800px)';
const compactKey='poju:workspace-sidebar-collapsed';

function listenForNarrow(change:()=>void){
 const media=window.matchMedia(mobileQuery);media.addEventListener('change',change);
 return ()=>media.removeEventListener('change',change);
}
const narrow=()=>window.matchMedia(mobileQuery).matches;
const desktop=()=>false;
function rowHref(task:TaskRow){
 return workspaceTaskHref(task);
}
function taskDate(at:string){
 const stamp=Date.parse(at);if(!Number.isFinite(stamp))return '';
 const minutes=Math.max(0,Math.floor((Date.now()-stamp)/60000));
 const rel=new Intl.RelativeTimeFormat(locale(),{numeric:'auto',style:'short'});
 if(minutes<60)return rel.format(-minutes,'minute');
 if(minutes<1440)return rel.format(-Math.floor(minutes/60),'hour');
 if(minutes<43200)return rel.format(-Math.floor(minutes/1440),'day');
 return new Intl.DateTimeFormat(locale(),{month:'short',day:'numeric',...(new Date(stamp).getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})}).format(stamp);
}

type ChromeProps={
 hash:string;links:WorkspaceLink[];sectionTitle:string;main:RefObject<HTMLElement|null>;
 drawer:boolean;setDrawer:(open:boolean)=>void;account:boolean;setAccount:(open:boolean)=>void;
 accountMenu:RefObject<HTMLDivElement|null>;accountLinks:ReactNode;returnRoute:string|null;children:ReactNode;
};
export function WorkspaceFrame({hash,links,sectionTitle,main,drawer,setDrawer,account,setAccount,accountMenu,accountLinks,returnRoute,children}:ChromeProps){
 const isMobile=useSyncExternalStore(listenForNarrow,narrow,desktop);
 const [collapsed,setCollapsed]=useState(()=>{try{return localStorage.getItem(compactKey)==='true';}catch{return false;}});
 const sidebar=useRef<HTMLElement>(null),trigger=useRef<HTMLButtonElement>(null),closer=useRef<HTMLButtonElement>(null);
 const drawerOpen=isMobile&&drawer,sidebarVisible=isMobile?drawer:!collapsed;
 const [pages,setPages]=useState<string[]>([]);
 const cursor=pages.at(-1);
 const data=useU<TaskHistory>(historyPath+(cursor?'&after='+encodeURIComponent(cursor):''));
 const lastRoute=useRef(hash);
 const reload=data.reload;
 useEffect(()=>{
  if(lastRoute.current!==hash){lastRoute.current=hash;void reload();}
 },[hash,reload]);
 useEffect(()=>{
  let queued:ReturnType<typeof setTimeout>|undefined;
  const sync=()=>{if(document.visibilityState==='hidden')return;clearTimeout(queued);queued=setTimeout(()=>{setPages([]);void reload();},100);};
  const prefix=localDraftScope('library-write','');
  const onStorage=(e:StorageEvent)=>{if(e.key?.startsWith(prefix)&&e.newValue===null)sync();};
  window.addEventListener('focus',sync);document.addEventListener('visibilitychange',sync);
  window.addEventListener('poju:task-history-changed',sync);window.addEventListener('storage',onStorage);
  return()=>{clearTimeout(queued);window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync);
   window.removeEventListener('poju:task-history-changed',sync);window.removeEventListener('storage',onStorage);};
 },[reload]);
 const candidate=/^#\/(task|act|japan\/plan)\/([\w-]{1,100})(?:\?.*)?$/.exec(hash);
 const matchesTask=(row:TaskRow)=>!!candidate&&row.id===candidate[2]&&row.custom===(candidate[1]==='task');
 const growth=useU<{projects:{id:string;title:string;threads:Record<string,string>}[]}>('/growth/projects',[hash]);
 const growthThreads=new Set((growth.data?.projects??[]).flatMap(p=>Object.values(p.threads)));
 const rows=(data.error?[]:data.data?.tasks??[]).filter(r=>!growthThreads.has(r.id)),current=rows.find(matchesTask);
 const selected=useU<{tasks:TaskRow[]}>(candidate&&!current&&(data.data||data.error)?'/workspace?selected='+encodeURIComponent(candidate[2]):null);
 const currentTask=current??(!selected.error?selected.data?.tasks.find(matchesTask):null);
 const title=currentTask?workspaceTaskTitle(currentTask):t(sectionTitle);
 useEffect(()=>{
  const sync=()=>{if(candidate)void selected.reload();};
  window.addEventListener('poju:task-history-changed',sync);
  return()=>window.removeEventListener('poju:task-history-changed',sync);
 },[candidate?.[2],selected.reload]);
 const prevVisible=useRef(sidebarVisible),restoreToggle=useRef(false);
 useEffect(()=>{
  if(drawerOpen)closer.current?.focus({preventScroll:true});
  else if(restoreToggle.current){restoreToggle.current=false;trigger.current?.focus({preventScroll:true});}
  else if(!isMobile&&prevVisible.current!==sidebarVisible)(sidebarVisible?closer:trigger).current?.focus({preventScroll:true});
  prevVisible.current=sidebarVisible;
 },[drawerOpen,isMobile,sidebarVisible]);
 useEffect(()=>{
  const media=window.matchMedia(mobileQuery);
  const reset=()=>setDrawer(false);
  media.addEventListener('change',reset);return()=>media.removeEventListener('change',reset);
 },[setDrawer]);
 const closeDrawer=useCallback(()=>{restoreToggle.current=true;setDrawer(false);},[setDrawer]);
 useEffect(()=>{
  if(!drawerOpen)return;
  // The workspace action manager opens its own native dialog outside the drawer.
  // End this navigation modal first, without moving focus away from the new dialog.
  const action=()=>{restoreToggle.current=false;setDrawer(false);};
  window.addEventListener('poju:task-action',action);
  return()=>window.removeEventListener('poju:task-action',action);
 },[drawerOpen,setDrawer]);
 const toggle=()=>{
  if(isMobile){if(drawer)closeDrawer();else setDrawer(true);return;}
  setAccount(false);setCollapsed(!collapsed);try{localStorage.setItem(compactKey,String(!collapsed));}catch{}
 };
 const sideKey=(e:React.KeyboardEvent<HTMLElement>)=>{
  if(!drawerOpen||e.defaultPrevented)return;
  if(e.key==='Escape'){e.preventDefault();closeDrawer();return;}
  if(e.key!=='Tab'||!sidebar.current)return;
  const controls=[...sidebar.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),summary,[tabindex="0"]')].filter(n=>n.getClientRects().length>0);
  const first=controls[0],last=controls.at(-1);
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
  if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
 };
 return <div className={'pw-frame'+(collapsed?' pw-collapsed':'')+(drawerOpen?' pw-drawer-open':'')}>
  {drawerOpen?<div className="pw-scrim" aria-hidden="true" onClick={closeDrawer}/>:null}
  <aside id="pw-sidebar" ref={sidebar} className="pw-side" role={drawerOpen?'dialog':undefined} aria-modal={drawerOpen||undefined}
   aria-label={t('主导航')} inert={!sidebarVisible} onKeyDown={sideKey}>
   <div className="pw-side-head"><a href="#/" className="pw-brand" lang="en"><span className="pw-brand-symbol" aria-hidden="true">{PRODUCT_MARK}</span><bdi>{PRODUCT_NAME}</bdi></a>
    <button type="button" className="pw-icon-button" ref={closer} aria-label={t('关闭导航')} title={t('关闭导航')} aria-controls="pw-sidebar" aria-expanded={sidebarVisible} onClick={toggle}>
     {isMobile?<X size={18}/>:<PanelLeftClose size={18}/>}</button>
   </div>
   <div className="pw-side-scroll">
    <nav className="pw-side-links" aria-label={t('主导航')}>
     {links.map(({hash:target,label,icon:Icon,match})=><a key={target} href={target} aria-current={match(hash)?'page':undefined}>
      <Icon size={18} strokeWidth={1.65} aria-hidden="true"/><span>{t(label)}</span></a>)}
    </nav>
    <details className="pw-side-more"><summary>{t('更多功能')}<ChevronDown size={14} aria-hidden="true"/></summary>
     <div>{([['#/library','Skill 与资料'],['#/act','个人行动指导'],['#/paths','我的学习路线'],['#/japan','准备日本升学'],['#/explore','破局探索'],['#/library/shared','老师给你的练习']] as const).map(([target,label])=><a key={target} href={target} aria-current={hash===target?'page':undefined}>{t(label)}</a>)}</div>
    </details>
    <section className="pw-recent" aria-label={t('我的项目')}><div className="pw-recent-head"><h2>{t('我的项目')}</h2></div>{growth.error?<p>{growth.error.message}</p>:null}<ul>{(growth.data?.projects??[]).slice(0,12).map(p=><li key={p.id}><a href={'#/growth/breakthrough/'+p.id} aria-current={hash.endsWith('/'+p.id)?'page':undefined}><span dir="auto">{p.title}</span></a></li>)}</ul></section>
    <section className="pw-recent" aria-label={t('最近的任务')}>
     <div className="pw-recent-head"><h2>{t('最近的任务')}</h2><button type="button" disabled={data.loading} className="pw-icon-button" aria-label={t('刷新记录')} title={t('刷新记录')} onClick={()=>{setPages([]);void reload();}}><RefreshCw size={14}/></button></div>
     {data.error?<p role="status">{data.error.message}</p>:null}
     {!data.error&&data.loading&&!data.data?<p role="status">{t('正在载入…')}</p>:null}
     {!data.error&&data.data&&!rows.length?<p>{t(pages.length?'没有更多任务。':'还没有任务。')}</p>:null}
     <ul>{rows.map(row=><li key={rowHref(row)} className={'pw-task-item'+(matchesTask(row)?' pw-task-current':'')}><a href={rowHref(row)} aria-current={matchesTask(row)?'page':undefined} title={workspaceTaskTitle(row)}>
      {row.pinned?<Pin className="wt-pin" size={12} aria-label={t('已置顶')}/>:null}<span dir="auto">{workspaceTaskTitle(row)}</span><time dateTime={row.updatedAt} title={fmtDate(row.updatedAt,true)}>{taskDate(row.updatedAt)}</time>
     </a><WorkspaceTaskActions task={row} compact/></li>)}</ul>
     {pages.length||data.data?.nextCursor?<div className="pw-recent-pager">
      <button type="button" disabled={!pages.length||data.loading} onClick={()=>setPages(old=>old.slice(0,-1))}><ChevronLeft size={15}/>{t('上一页')}</button>
      <button type="button" disabled={!data.data?.nextCursor||data.loading} onClick={()=>{const next=data.data?.nextCursor;if(next)setPages(old=>old.at(-1)===next?old:[...old,next]);}}>{t('下一页')}<ChevronRight size={15}/></button>
     </div>:null}
    </section>
    <a className="pw-archived-link" href="#/tasks?status=archived">{t('查看已归档任务')}</a>
   </div>
   <footer className="pw-side-footer">
    <div className="pd-account pw-account" ref={accountMenu} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))setAccount(false);}}
     onKeyDown={e=>{if(e.key==='Escape'&&account){e.preventDefault();e.stopPropagation();setAccount(false);accountMenu.current?.querySelector('button')?.focus();}}}>
     <button type="button" className="pw-account-trigger" aria-expanded={account} aria-controls="pw-account-menu" onClick={()=>setAccount(!account)}><UserRound size={18}/><span>{t('我的账户')}</span></button>
     {account?<div className="pd-menu" id="pw-account-menu">{accountLinks}</div>:null}
    </div>
    <WorkspaceLanguage/>
   </footer>
  </aside>
  <div className="pw-stage" inert={drawerOpen}>
   <header className="pw-header">
    {!sidebarVisible||isMobile?<button type="button" className="pw-icon-button" ref={trigger} aria-expanded={drawerOpen||sidebarVisible} aria-controls="pw-sidebar" aria-label={t('打开导航')} title={t('打开导航')} onClick={toggle}>
     {isMobile?<Menu size={20}/>:<PanelLeftOpen size={18}/>}</button>:null}
    <span className="pw-page-title" title={title} dir="auto">{title}</span>
    {returnRoute?<a className="pw-return" href={returnRoute}>{t(returnRoute==='#/'?'返回任务草稿':'返回原任务')}</a>:null}
   </header>
   <main className="pj-main pd-main pw-main" id="pj-main" tabIndex={-1} ref={main}>{children}</main>
  </div>
  <WorkspaceTaskManager/>
 </div>;
}
