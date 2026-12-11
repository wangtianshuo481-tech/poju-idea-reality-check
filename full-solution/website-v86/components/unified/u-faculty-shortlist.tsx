'use client';

import {useEffect,useRef,useState} from 'react';
import {t} from '../poju/poju-i18n';
import {currentSpace,u,useSpace,useU,type UError} from './u-api';
import {ErrorBox,Loading} from './u-kit';
import {FacultyDetail,facultyField,type FacultyItem} from './u-faculty-detail';
import type {CompareCandidate} from './u-reference-compare';
import './u-faculty-shortlist.css';

type Entry={id:string;rev:number;addedAt:string;item:(FacultyItem&{state:string})|null};
type Shortlist={limit:number;items:Entry[]};
const PATH='/ref/faculty-shortlist';

export function useFacultyShortlist(initiallyEnabled:boolean){
 const [enabled,setEnabled]=useState(initiallyEnabled);
 const space=useSpace();
 const list=useU<Shortlist>(enabled?PATH:null);
 const inFlight=useRef(new Set<string>());
 const [pending,setPending]=useState<string[]>([]);
 const [feedback,setFeedback]=useState<{space:typeof space;notice?:string;error?:UError}|null>(null);
 const {reload,setData}=list;
 useEffect(()=>{
  if(!enabled)return;
  const refresh=()=>void reload();
  window.addEventListener('focus',refresh);
  return()=>window.removeEventListener('focus',refresh);
 },[enabled,reload]);

 const entries=list.data?.items??[];
 const isSaving=(id:string)=>pending.includes(space+':'+id);
 const contains=(id:string)=>entries.some(entry=>entry.id===id);
 const write=async(id:string,rev?:number)=>{
  const key=space+':'+id;
  if(inFlight.current.has(key))return false;
  inFlight.current.add(key);
  setPending(xs=>[...xs,key]);
  setFeedback(null);
  const endpoint=PATH+'/'+encodeURIComponent(id);
  try{
   if(rev===undefined){
    await u<{removedId:string}>('DELETE',endpoint);
    if(currentSpace()!==space)return false;
    setData(current=>current?{...current,items:current.items.filter(x=>x.id!==id)}:current);
   }else{
    const {entry}=await u<{entry:Entry}>('PUT',endpoint,{rev});
    if(currentSpace()!==space)return false;
    setData(current=>current?{...current,items:[entry,...current.items.filter(x=>x.id!==id)]}:current);
   }
   setFeedback({space,notice:rev===undefined?'已从导师清单移除。':'已存入导师清单。'});
   await reload();
   return currentSpace()===space;
  }catch(error){
   if(currentSpace()===space){setFeedback({space,error:error as UError});await reload();}
   return false;
  }finally{
   inFlight.current.delete(key);
   setPending(xs=>xs.filter(x=>x!==key));
  }
 };
 return {enable:()=>setEnabled(true),entries,ready:!!list.data,reload,error:list.error,
  notice:feedback?.space===space?feedback.notice:undefined,
  writeError:feedback?.space===space?feedback.error??null:null,
  isSaving,contains,remove:(id:string)=>write(id),
  toggle:(item:{id:string;rev:number})=>write(item.id,contains(item.id)?undefined:item.rev)};
}

type ShortlistState=ReturnType<typeof useFacultyShortlist>;

export function FacultyShortlistButton({item,list}:{item:{id:string;rev:number};list:ShortlistState}){
 const saved=list.contains(item.id);
 return <button type="button" className="pj-btn quiet uj-save-faculty" aria-pressed={saved}
  disabled={!list.ready||list.isSaving(item.id)} onClick={()=>void list.toggle(item)}>
  {t(list.isSaving(item.id)?'正在更新清单…':saved?'移出导师清单':'存入导师清单')}
 </button>;
}

export function FacultyShortlistPanel({list,onChoose,onCompare,isCompared,canCompare}:{list:ShortlistState;
 onChoose:(item:FacultyItem)=>void;onCompare:(item:CompareCandidate)=>void;
 isCompared:(item:CompareCandidate)=>boolean;canCompare:(item:CompareCandidate)=>boolean}){
 const [open,setOpen]=useState(false);
 const summary=useRef<HTMLElement|null>(null);
 const remove=async(id:string,trigger:HTMLButtonElement)=>{
  if(await list.remove(id)&&(!trigger.isConnected||document.activeElement===trigger))summary.current?.focus();
 };
 return <div className="uj-shortlist">
  <details onToggle={e=>{setOpen(e.currentTarget.open);if(e.currentTarget.open)list.enable();}}>
   <summary ref={summary}>{list.ready?t('我的导师清单（{n}）',{n:list.entries.length}):t('我的导师清单')}</summary>
   {open?<div className="uj-shortlist-body">
    <ErrorBox error={list.error} onRetry={()=>void list.reload()}/>
    {!list.ready&&!list.error?<Loading/>:null}
    {list.ready&&!list.entries.length?<p className="pj-muted us-small">{t('从检索结果把感兴趣的导师存到这里。')}</p>:null}
    {list.entries.length?<ul className="uj-shortlist-results">{list.entries.map(entry=>{
     const item=entry.item;
     const active=item?.state==='active';
     const compared=item?isCompared(item):false;
     const field=item?facultyField(item.data):null;
     return <li key={entry.id} className="uj-shortlist-item">
      <p><b lang={item?'ja':undefined}>{item?item.data.name:t('这份导师档案已不可用')}</b>{item?<span lang="ja" className="pj-muted us-small"> · {item.data.university} · {item.data.title}</span>:null}</p>
      <p className="pj-muted us-small">{field?<><span lang={field.lang}>{field.text}</span> · </>:null}{t('资料库第 {r} 版',{r:entry.rev})}</p>
      {item&&!active?<p className="pj-warn us-small">{t('该版本已更新，可在检索中选择当前版本。')}</p>:null}
      <div className="uj-shortlist-actions">
       {active&&item?<><button type="button" className="pj-btn" onClick={()=>onChoose(item)}>{t('选这位导师')}</button>
        <button type="button" className="pj-btn quiet uj-compare-action" aria-pressed={compared} disabled={!compared&&!canCompare(item)} onClick={()=>onCompare(item)}>{t(compared?'取消比较':'加入比较')}</button></>:null}
       <button type="button" className="pj-btn quiet" disabled={list.isSaving(entry.id)} onClick={e=>void remove(entry.id,e.currentTarget)}>{t(list.isSaving(entry.id)?'正在更新清单…':'移出导师清单')}</button>
      </div>
      {item?<details className="uj-record-detail"><summary>{t('查看导师 Skill 与出处')}</summary><FacultyDetail item={item}/></details>:null}
     </li>;
    })}</ul>:null}
   </div>:null}
  </details>
  <ErrorBox error={list.writeError}/>
  {list.notice?<p role="status" className="pj-muted us-small uj-shortlist-notice">{t(list.notice)}</p>:null}
 </div>;
}
