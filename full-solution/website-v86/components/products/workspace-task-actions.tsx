'use client';

import {useEffect,useId,useRef,useState,type KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import {Archive,ArchiveRestore,Ellipsis,Pin,PinOff,Pencil,Trash2,X} from 'lucide-react';
import {t} from '../poju/poju-i18n';
import {localDraftScope,u} from '../unified/u-api';
import {useShelfWrite} from '../unified/u-shelf-write';
import {canNavigateWithinWorkspace} from '../unified/u-navigation-guard';
import {ErrorBox} from '../unified/u-kit';
import './workspace-task-actions.css';

export type WorkspaceTaskRow={id:string;title:string;referenceTitle:string|null;custom?:boolean;state?:string;updatedAt?:string;
 displayTitle?:string;managementVersion?:number;pinned?:boolean;archived?:boolean};
type TaskAction='rename'|'pin'|'unpin'|'archive'|'unarchive'|'delete';
type Selection={task:WorkspaceTaskRow;action:TaskAction;title:string};
type Managed={id:string;custom:boolean;version:number;action:TaskAction;displayTitle:string;pinned:boolean;archived:boolean;deleted:boolean};
export const workspaceTaskTitle=(task:WorkspaceTaskRow)=>task.displayTitle||task.referenceTitle||task.title;
export const workspaceTaskHref=(task:WorkspaceTaskRow)=>(task.custom?'#/task/':task.referenceTitle?'#/japan/plan/':'#/act/')+task.id;
const kind=(task:WorkspaceTaskRow)=>task.custom?'task':'plan';
const actionTitle=(action:TaskAction)=>({rename:'重命名任务',pin:'置顶任务',unpin:'取消置顶',archive:'归档任务',unarchive:'恢复任务',delete:'删除任务'}[action]);
const currentTask=(task:WorkspaceTaskRow)=>{
 const match=/^#\/(task|act|japan\/plan)\/([\w-]{1,100})(?:\?.*)?$/.exec(window.location.hash);
 return !!match&&match[2]===task.id&&(match[1]==='task')===!!task.custom;
};

/** The row menu only selects an action. The one workspace manager owns durable writes. */
export function WorkspaceTaskActions({task,compact=false}:{task:WorkspaceTaskRow;compact?:boolean}){
 const [position,setPosition]=useState<{top:number;left:number}|null>(null),button=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null),id=useId();
 const close=(focus=false)=>{setPosition(null);if(focus)button.current?.focus();};
 useEffect(()=>{
  if(!position)return;
  const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!button.current?.contains(e.target)&&!menu.current?.contains(e.target))close();};
  const hide=()=>close();
  const scroll=(event:Event)=>{if(event.target instanceof Node&&menu.current?.contains(event.target))return;close();};
  document.addEventListener('pointerdown',outside);window.addEventListener('resize',hide);window.addEventListener('scroll',scroll,true);
  const box=menu.current?.getBoundingClientRect();
  if(box){const height=box.height??box.bottom-box.top,width=box.width??box.right-box.left;
   setPosition(current=>{if(!current)return current;const top=Math.max(8,Math.min(current.top,window.innerHeight-height-8)),left=Math.max(8,Math.min(current.left,window.innerWidth-width-8));return top===current.top&&left===current.left?current:{top,left};});}
  menu.current?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});
  return()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('resize',hide);window.removeEventListener('scroll',scroll,true);};
 },[position]);
 const open=()=>{
  if(position){close(true);return;}
  const box=button.current?.getBoundingClientRect();if(!box)return;
  setPosition({top:Math.max(8,Math.min(box.bottom+5,window.innerHeight-218)),left:Math.max(8,Math.min(box.right-208,window.innerWidth-216))});
 };
 const pick=(action:TaskAction)=>{
  close(true);window.dispatchEvent(new CustomEvent('poju:task-action',{detail:{task,action,title:workspaceTaskTitle(task)}}));
 };
 const keys=(e:KeyboardEvent<HTMLDivElement>)=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
  if(e.key==='Tab'){close(true);return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  e.preventDefault();const options=[...menu.current?.querySelectorAll<HTMLButtonElement>('button')??[]];
  const at=options.indexOf(document.activeElement as HTMLButtonElement);
  const next=e.key==='Home'?0:e.key==='End'?options.length-1:(at+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;
  options[next]?.focus();
 };
 const options=[['rename',Pencil],[(task.pinned?'unpin':'pin'),task.pinned?PinOff:Pin],[(task.archived?'unarchive':'archive'),task.archived?ArchiveRestore:Archive],['delete',Trash2]] as const;
 return <div className={'wt-actions'+(compact?' wt-actions-compact':'')}>
  <button type="button" ref={button} className="wt-menu-trigger" aria-label={t('管理任务《{title}》',{title:workspaceTaskTitle(task)})}
   title={t('管理任务')} aria-haspopup="menu" aria-expanded={!!position} aria-controls={position?id:undefined}
   onClick={e=>{e.preventDefault();e.stopPropagation();open();}}><Ellipsis size={17} aria-hidden="true"/></button>
  {position&&typeof document!=='undefined'?createPortal(<div ref={menu} className="wt-menu" id={id} role="menu" aria-label={t('管理任务')}
   style={position} onKeyDown={keys}>
   {options.map(([action,Icon])=><button key={action} type="button" role="menuitem" className={action==='delete'?'wt-danger':undefined}
    onClick={()=>pick(action)}><Icon size={16} aria-hidden="true"/>{t(actionTitle(action))}</button>)}
  </div>,button.current?.closest('[role="dialog"][aria-modal="true"]')??document.body):null}
 </div>;
}

function recoverSelection(pending:ReturnType<typeof useShelfWrite>['pendingRequest']):Selection|null{
 if(!pending)return null;
 const match=/^\/workspace\/tasks\/(task|plan)\/([\w-]{1,100})\/manage$/.exec(pending.path);
 const body=pending.body as {action?:TaskAction;version?:number;title?:string}|null;
 if(!match||!body?.action||!['rename','pin','unpin','archive','unarchive','delete'].includes(body.action))return null;
 let stored:Selection|null=null;
 try{stored=JSON.parse(pending.localSnapshot?.body??'null');}catch{}
 const task:WorkspaceTaskRow=stored?.task?.id===match[2]&&!!stored.task.custom===(match[1]==='task')?stored.task:
  {id:match[2],custom:match[1]==='task',title:body.title||t('任务'),referenceTitle:null,managementVersion:body.version};
 return{task,action:body.action,title:body.title??stored?.title??workspaceTaskTitle(task)};
}

/** Survives row removal, pagination and routing, including an unconfirmed archive/delete. */
export function WorkspaceTaskManager(){
 const write=useShelfWrite('task-management'),[selection,setSelection]=useState<Selection|null>(()=>recoverSelection(write.pendingRequest)),[postponed,setPostponed]=useState(false);
 const [notice,setNotice]=useState(''),[refreshing,setRefreshing]=useState(false),[localError,setLocalError]=useState<Error|null>(null),[attempted,setAttempted]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),name=useRef<HTMLInputElement>(null),returnFocus=useRef<HTMLElement|null>(null);
 const pending=recoverSelection(write.pendingRequest),active=selection??pending,frozen=write.busy||write.uncertain;
 const visible=!!active&&!postponed&&(active.action==='rename'||active.action==='delete'||write.uncertain||attempted&&!!write.error);
 useEffect(()=>{
  const select=(event:Event)=>{
   if(write.busy||write.uncertain){setPostponed(false);return;}
   const next=(event as CustomEvent<Selection>).detail;
   if(!next?.task||!['rename','pin','unpin','archive','unarchive','delete'].includes(next.action))return;
   returnFocus.current=document.activeElement as HTMLElement;setLocalError(null);setNotice('');setAttempted(false);setSelection(next);setPostponed(false);
   if(next.action!=='rename'&&next.action!=='delete')void send(next);
  };
  window.addEventListener('poju:task-action',select);return()=>window.removeEventListener('poju:task-action',select);
 },[write.busy,write.uncertain]);
 useEffect(()=>{
  if(!visible)return;
  const el=dialog.current;if(el&&!el.open){el.showModal();if(active?.action==='rename'){name.current?.focus();name.current?.select();}}
 },[visible,active?.action]);
 const close=()=>{
  if(write.busy)return;
  if(write.uncertain)setPostponed(true);else setSelection(null);
  dialog.current?.close();returnFocus.current?.isConnected&&returnFocus.current.focus({preventScroll:true});
 };
 const finish=(result:Managed,chosen:Selection)=>{
  const task=chosen.task;
  setSelection(null);setPostponed(false);setLocalError(null);
  const label=result.action==='rename'?'任务名称已更新。':result.action==='pin'?'任务已置顶。':result.action==='unpin'?'已取消置顶。':result.action==='archive'?'任务已归档，可在已归档任务中恢复。':result.action==='unarchive'?'任务已恢复。':'任务已删除。';
  setNotice(t(label));dialog.current?.close();
  window.dispatchEvent(new CustomEvent('poju:task-history-changed',{detail:{task:{...task,displayTitle:result.displayTitle,managementVersion:result.version,pinned:result.pinned,archived:result.archived},action:result.action,deleted:result.deleted}}));
  if(result.deleted)window.dispatchEvent(new CustomEvent('poju:task-deleted',{detail:{id:task.id,custom:!!task.custom}}));
  else if(returnFocus.current?.isConnected)returnFocus.current.focus({preventScroll:true});
 };
 async function send(chosen:Selection,recover=false){
  if(write.busy||!recover&&write.uncertain)return;
  if(!recover&&chosen.action==='delete'&&currentTask(chosen.task)&&!canNavigateWithinWorkspace())return;
  const title=chosen.title.trim();if(chosen.action==='rename'&&!title)return;
  const body={version:chosen.task.managementVersion??0,action:chosen.action,...(chosen.action==='rename'?{title}:{})};
  setAttempted(true);
  const result=await write.run(recover?undefined:{method:'POST',path:'/workspace/tasks/'+kind(chosen.task)+'/'+chosen.task.id+'/manage',body,
   localSnapshot:{key:localDraftScope('task-management-dialog','current'),body:JSON.stringify(chosen)}});
  if(result)finish(result as Managed,chosen);
 }
 const submit=async(recover=false)=>{if(active)await send(active,recover);};
 const refresh=async()=>{
  if(!active||frozen)return;setRefreshing(true);setLocalError(null);
  try{
   const data=await u<WorkspaceTaskRow>('GET','/workspace/tasks/'+kind(active.task)+'/'+active.task.id);
   setSelection({...active,task:data});window.dispatchEvent(new Event('poju:task-history-changed'));
  }catch(error){setLocalError(error as Error);}finally{setRefreshing(false);}
 };
 return <>
  {notice?<div className="wt-notice" role="status"><span>{notice}</span><button type="button" aria-label={t('关闭提示')} onClick={()=>setNotice('')}><X size={15}/></button></div>:null}
  {write.busy&&!visible?<div className="wt-notice" role="status">{t('正在保存…')}</div>:null}
  {write.uncertain&&postponed?<div className="wt-recovery" role="status"><p>{t('有一项任务操作尚未确认。')}</p><button type="button" onClick={()=>setPostponed(false)}>{t('继续处理')}</button></div>:null}
  {visible&&active?<dialog ref={dialog} className="wt-dialog" aria-labelledby="wt-dialog-title" aria-describedby="wt-dialog-description"
   onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget){const box=e.currentTarget.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)close();}}}>
   <form onSubmit={e=>{e.preventDefault();void submit();}}>
    <div className="wt-dialog-head"><h2 id="wt-dialog-title">{t(actionTitle(active.action))}</h2><button type="button" disabled={write.busy} aria-label={t('关闭')} onClick={close}><X size={19}/></button></div>
    <p className="wt-task-name" dir="auto">{workspaceTaskTitle(active.task)}</p>
    <p id="wt-dialog-description">{t(active.action==='delete'?'删除后，这个任务及其对话和成果将无法再打开。共享资料和专业技能不会被删除。':active.action==='archive'?'归档后，任务会移到“已归档”，可以随时恢复。':active.action==='unarchive'?'恢复后，任务将重新出现在任务列表中。':active.action==='rename'?'给任务起一个容易找到的名称。':active.action==='pin'?'置顶后，任务会显示在列表前面。':'取消置顶后，任务按最近活动排序。')}</p>
    {active.action==='rename'?<label className="wt-name-field">{t('任务名称')}<input ref={name} value={active.title} maxLength={160} required disabled={frozen||refreshing}
     onChange={e=>setSelection({...active,title:e.target.value})}/></label>:null}
    <ErrorBox error={localError??(attempted||write.uncertain?write.error:null)}/>
    {attempted&&write.error?.code==='VERSION_CONFLICT'&&!write.uncertain?<button className="pj-btn" type="button" disabled={refreshing} onClick={()=>void refresh()}>{t(refreshing?'正在载入…':'重新载入任务')}</button>:null}
    {write.uncertain?<p className="wt-uncertain" role="status">{t('上次操作结果尚未确认，请先核对。不会重复创建或删除。')}</p>:null}
    <div className="wt-dialog-buttons">
     <button type="button" className="pj-btn" disabled={write.busy} onClick={close} autoFocus={active.action!=='rename'}>{t(write.uncertain?'稍后处理':'取消')}</button>
     {write.uncertain?<button className="pj-btn primary" type="button" disabled={write.busy} onClick={()=>void submit(true)}>{t(write.busy?'正在确认…':'确认上次操作')}</button>:
      <button className={'pj-btn '+(active.action==='delete'?'wt-delete-button':'primary')} type="submit" disabled={write.busy||refreshing||active.action==='rename'&&!active.title.trim()}>{t(write.busy?'正在保存…':active.action==='rename'?'保存':actionTitle(active.action))}</button>}
    </div>
   </form>
  </dialog>:null}
 </>;
}
