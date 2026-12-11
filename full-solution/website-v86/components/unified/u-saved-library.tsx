'use client';
import {createContext,useContext,useEffect,useId,useState,type ReactNode} from 'react';
import {Bookmark,BookmarkCheck,Folder,Pin} from 'lucide-react';
import {t,tx} from '../poju/poju-i18n';
import {useU,localDraftScope} from './u-api';
import {ErrorBox,Loading,Empty,When,DemoBanner} from './u-kit';
import {shelfTargetKey,type ShelfTarget} from '../../lib/unified/library-shelf';
import {useShelfWrite,readShelfNote,rememberShelfNote} from './u-shelf-write';
import {AddReferenceSkill,openWorkspacePlan} from './u-add-reference';
import './u-saved-library.css';

type Index={items:{id:string;version:number;target:ShelfTarget}[]};
type Collection={id:string;version:number;name:string};
type SavedItem={id:string;version:number;target:ShelfTarget;note:string;pinned:boolean;collectionIds:string[];savedAt:string;title:string;subtitle:string;type:string;state:string;href:string|null;
 resume:{id:string;title:string;state:string;href:string}|null;revision:number|null;latestRevision:number|null;versionLabel?:string;builtin:boolean};
const SavedContext=createContext<{data:Index|null;reload:()=>Promise<void>}|null>(null);
export function SavedLibraryProvider({children}:{children:ReactNode}){
 const scope=localDraftScope('library','index'),q=useU<Index>('/library/saved/index',[scope]);
 useEffect(()=>{const refresh=()=>void q.reload();window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[q.reload]);
 return <SavedContext.Provider value={{data:q.data,reload:q.reload}}>{children}</SavedContext.Provider>;
}
export function SaveToLibrary({target}:{target:ShelfTarget}){
 const shared=useContext(SavedContext),fallback=useU<Index>(shared?null:'/library/saved/index');const index=shared??fallback;
 const write=useShelfWrite('save:'+shelfTargetKey(target));
 const saved=index.data?.items.some(item=>shelfTargetKey(item.target)===shelfTargetKey(target));
 const add=async()=>{const result=await write.run({method:'POST',path:'/library/saved',body:{target}});if(result!==undefined)await index.reload();};
 return <span className="usv-save-control">
  {saved&&!write.uncertain?<a href="#/library/saved" className="pj-btn quiet usv-save"><BookmarkCheck size={15} aria-hidden="true"/>{t('已收藏')}</a>
   :<button type="button" className="pj-btn quiet usv-save" disabled={write.busy} onClick={()=>void add()}><Bookmark size={15} aria-hidden="true"/>{write.busy?t('正在保存…'):write.uncertain?t('确认上次收藏结果'):t('加入收藏')}</button>}
  {write.error?<span role="alert" className="pj-warn us-small">{write.error.message}</span>:null}
 </span>;
}
const typeLabel=(target:ShelfTarget)=>target.kind==='reference'?({'jp_school':'大学资料卡','jp_lab':'研究室资料卡','jp_faculty':'导师资料卡'} as const)[target.refKind]:target.kind==='share'?'老师分享的 Skill':'可执行教学 Skill';
const stateLabel=(state:string)=>({available:'可以打开',withdrawn:'版本已撤回',retired:'目录条目已归档',unavailable:'原内容暂不可用'} as Record<string,string>)[state]??'原内容暂不可用';
export function SavedLibrary(){
 const context=useContext(SavedContext);
 const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[collection,setCollection]=useState('all'),[kind,setKind]=useState('all'),[sort,setSort]=useState('recent'),[pinned,setPinned]=useState(false),[offset,setOffset]=useState(0);
 const args=new URLSearchParams({q:query,collection,type:kind,sort,pinned:pinned?'1':'0',offset:String(offset)});
 const scope=localDraftScope('library','saved'),q=useU<any>('/library/saved?'+args,[scope]);
 const data=q.data,groups:Collection[]=data?.collections??[];
 const refresh=async()=>{await Promise.all([q.reload(),context?.reload()]);};
 const change=(set:(value:any)=>void,value:any)=>{set(value);setOffset(0);};
 return <section className="usv-library" aria-labelledby="usv-title">
  <DemoBanner/>
  <header className="usv-heading"><div><h2 id="usv-title">{t('我的收藏')}</h2><p className="pj-muted">{t('把想用的资料和 Skill 放在一起，分组、记笔记，再接着做。')}</p></div><div className="u-actions"><a className="pj-btn quiet" href="#/paths">{t('组合学习路线')}</a><a className="pj-btn quiet" href="#/library/installs">{t('查看已安装的 Skill')}</a></div></header>
  <p className="us-small pj-muted">{t('收藏保留你选中的版本。开始使用时，再确认任务、工具和资料权限。')}</p>
  <div className="usv-layout">
   <aside className="usv-groups" aria-label={t('收藏分组')}>
    <nav aria-label={t('按收藏分组查看')}>
     <button type="button" aria-pressed={collection==='all'} onClick={()=>change(setCollection,'all')}>{t('全部收藏')}{data?' · '+data.allTotal:''}</button>
     <button type="button" aria-pressed={collection==='unfiled'} onClick={()=>change(setCollection,'unfiled')}>{t('未分组')}</button>
     {groups.map(g=><button type="button" key={g.id} aria-pressed={collection===g.id} onClick={()=>change(setCollection,g.id)}><Folder size={14} aria-hidden="true"/>{g.name}</button>)}
    </nav>
    <CollectionEditor reload={refresh} maxed={groups.length>=40}/>
    {groups.length?<details><summary>{t('管理分组')}</summary>{groups.map(group=><CollectionEditor key={group.id+':'+group.version} group={group} reload={async()=>{if(collection===group.id)setCollection('all');await refresh();}}/>)}</details>:null}
    <p className="pj-muted us-small">{t('同一项可以放进多个分组，内容只收藏一份。')}</p>
   </aside>
   <div className="usv-content">
    <form className="usv-filters" onSubmit={e=>{e.preventDefault();setQuery(search.trim());setOffset(0);}}>
     <label><span>{t('搜索收藏标题或笔记')}</span><input maxLength={100} value={search} onChange={e=>setSearch(e.target.value)}/></label>
     <label><span>{t('收藏类型')}</span><select value={kind} onChange={e=>change(setKind,e.target.value)}>
      <option value="all">{t('全部类型')}</option><option value="version">{t('可执行教学 Skill')}</option><option value="share">{t('老师分享的 Skill')}</option><option value="jp_school">{t('大学资料卡')}</option><option value="jp_lab">{t('研究室资料卡')}</option><option value="jp_faculty">{t('导师资料卡')}</option>
     </select></label>
     <label><span>{t('收藏排序')}</span><select value={sort} onChange={e=>change(setSort,e.target.value)}><option value="recent">{t('最近收藏优先')}</option><option value="name">{t('按标题排序')}</option></select></label>
     <label className="u-check"><input type="checkbox" checked={pinned} onChange={e=>change(setPinned,e.target.checked)}/>{t('只看常用')}</label>
     <button type="submit" className="pj-btn">{t('查找')}</button>
     {query||collection!=='all'||kind!=='all'||pinned?<button type="button" className="pj-link" onClick={()=>{setSearch('');setQuery('');setCollection('all');setKind('all');setPinned(false);setOffset(0);}}>{t('清除收藏筛选')}</button>:null}
    </form>
    <ErrorBox error={q.error} onRetry={q.reload}/>{q.loading&&!data?<Loading/>:null}
    {data?<p className="pj-muted us-small" role="status">{t('找到 {n} 项收藏',{n:data.total})}</p>:null}
    {data&&!data.items.length?<Empty title={data.allTotal?t('没有符合条件的收藏'):t('还没有收藏')}><p>{data.allTotal?t('换个关键词或清除筛选，已保存的内容仍在。'):t('在大学、研究室、导师或教学 Skill 旁点击“加入收藏”，以后就能在这里找到。')}</p><a className="pj-btn" href="#/library">{t('浏览 Skill 库')}</a></Empty>:null}
    <ul className="usv-items">{data?.items.map((item:SavedItem)=><SavedCard key={item.id+':'+item.version} item={item} groups={groups} reload={refresh}/>)}</ul>
    {data&&(offset>0||offset+data.items.length<data.total)?<nav className="usv-pager" aria-label={t('收藏分页')}><button type="button" className="pj-btn quiet" disabled={!offset||q.loading} onClick={()=>setOffset(Math.max(0,offset-20))}>{t('上一页')}</button><button type="button" className="pj-btn quiet" disabled={q.loading||offset+data.items.length>=data.total} onClick={()=>setOffset(offset+20)}>{t('下一页')}</button></nav>:null}
   </div>
  </div>
 </section>;
}
function SavedCard({item,groups,reload}:{item:SavedItem;groups:Collection[];reload:()=>Promise<void>}){
 const key=localDraftScope('library-note',item.id),[note,setNote]=useState(()=>readShelfNote(key)??item.note),[pinned,setPinned]=useState(item.pinned),[ids,setIds]=useState(item.collectionIds),[removing,setRemoving]=useState(false);
 const write=useShelfWrite('item:'+item.id),heading=useId(),noteId=useId();
 const pendingBody=write.uncertain?write.pendingRequest?.body as {note?:string;pinned?:boolean;collectionIds?:string[]}|undefined:undefined;
 const shownNote=pendingBody?.note??note,shownPinned=pendingBody?.pinned??pinned,shownIds=pendingBody?.collectionIds??ids;
 const dirty=note!==item.note||pinned!==item.pinned||JSON.stringify(ids)!==JSON.stringify(item.collectionIds);
 const save=async()=>{const result=await write.run({method:'PATCH',path:'/library/saved/'+item.id,body:{version:item.version,note,pinned,collectionIds:ids}});if(result!==undefined){rememberShelfNote(key,null);await reload();}};
 const remove=async()=>{const result=await write.run({method:'POST',path:'/library/saved/'+item.id+'/remove',body:{version:item.version}});if(result!==undefined){rememberShelfNote(key,null);await reload();}};
 return <li className="usv-card" aria-labelledby={heading}>
  <div className="usv-card-head"><span className="usv-type">{t(typeLabel(item.target))}</span>{item.pinned?<span className="usv-pin"><Pin size={13} aria-hidden="true"/>{t('常用')}</span>:null}<span className={item.state==='available'?'pj-muted':'pj-warn'}>{t(stateLabel(item.state))}</span></div>
  <h3 id={heading}>{item.builtin?tx(item.title):item.title||t('原内容暂不可用')}</h3>{item.subtitle?<p className="pj-muted us-small">{item.subtitle}</p>:null}
  <p className="pj-muted us-small">{t('收藏于')} <When at={item.savedAt}/>{item.revision?' · '+t('固定资料第 {r} 版',{r:item.revision}):null}{item.versionLabel?' · '+t('版本 {version}',{version:item.versionLabel}):null}</p>
  {item.latestRevision&&item.revision&&item.latestRevision>item.revision?<p className="us-small pj-warn">{t('目录已有新版本，当前收藏仍保留第 {r} 版。',{r:item.revision})}</p>:null}
  {item.state==='unavailable'?<p className="us-small pj-muted">{t('原内容暂不可用，自己的笔记仍保留。')}</p>:null}
  {item.note?<p className="usv-note">{item.note}</p>:null}
  <div className="u-actions usv-actions">
   {item.resume?item.target.kind==='reference'?<button type="button" className="pj-btn primary" onClick={()=>openWorkspacePlan(item.resume!.id)}>{t(item.resume.state==='completed'?'查看已完成的任务':item.resume.state==='paused'?'查看暂缓的任务':'继续已有任务')}</button>:<a className="pj-btn primary" href={item.resume.href}>{t(item.resume.state==='completed'?'查看已完成的任务':item.resume.state==='paused'?'查看暂缓的任务':'继续已有任务')}</a>:null}
   {item.target.kind==='reference'&&item.state==='available'&&!item.resume?<AddReferenceSkill ref={{kind:item.target.refKind,id:item.target.id,rev:item.target.rev}}/>:null}
   {item.href?<a className="pj-btn quiet" href={item.href}>{t(item.type==='reference'?'查看资料与准备入口':item.type==='share'?'查看分享与使用权限':'查看 Skill 与开始入口')}</a>:null}
  </div>
  <details className="usv-edit" open={write.uncertain||undefined}>
   <summary>{t('分组与私人笔记')}</summary>
   <label className="usv-note-editor" htmlFor={noteId}>{t('只有自己可见的笔记')}<textarea id={noteId} rows={3} maxLength={2000} value={shownNote} disabled={write.busy||write.uncertain} onChange={e=>{setNote(e.target.value);rememberShelfNote(key,e.target.value);}}/></label>
   <fieldset disabled={write.busy||write.uncertain}><legend>{t('放入分组')}</legend>
    {groups.map(g=><label key={g.id} className="u-check"><input type="checkbox" checked={shownIds.includes(g.id)} disabled={!shownIds.includes(g.id)&&shownIds.length>=12} onChange={e=>setIds(e.target.checked?[...ids,g.id]:ids.filter(id=>id!==g.id))}/>{g.name}</label>)}
    {!groups.length?<p className="pj-muted us-small">{t('先在左侧新建分组，也可以只保存笔记。')}</p>:null}
    <label className="u-check"><input type="checkbox" checked={shownPinned} onChange={e=>setPinned(e.target.checked)}/>{t('设为常用，排在前面')}</label>
   </fieldset>
   <div className="u-actions"><button type="button" className="pj-btn" disabled={write.busy||(!dirty&&!write.uncertain)} onClick={()=>void save()}>{write.uncertain?t('确认上次保存结果'):t('保存收藏整理')}</button>
    <button type="button" className="pj-link" disabled={write.busy||write.uncertain} onClick={()=>setRemoving(!removing)}>{t('从收藏移除')}</button></div>
   {removing?<div className="usv-remove"><p>{t('移除收藏也会删除这条收藏的笔记，已有任务和原资料保留。')}</p><button type="button" className="pj-btn quiet" disabled={write.busy||write.uncertain} onClick={()=>void remove()}>{t('确认移除收藏')}</button> <button type="button" className="pj-link" disabled={write.busy} onClick={()=>setRemoving(false)}>{t('取消')}</button></div>:null}
   <ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?reload:undefined}/>
  </details>
 </li>;
}
function CollectionEditor({group,reload,maxed=false}:{group?:Collection;reload:()=>Promise<void>;maxed?:boolean}){
 const [name,setName]=useState(group?.name??''),[removing,setRemoving]=useState(false),write=useShelfWrite('collection:'+(group?.id??'new')),id=useId();
 const save=async()=>{const result=await write.run({method:group?'PATCH':'POST',path:'/library/collections'+(group?'/'+group.id:''),body:{version:group?.version??0,name:name.trim()}});if(result!==undefined){if(!group)setName('');await reload();}};
 const remove=async()=>{if(!group)return;const result=await write.run({method:'POST',path:'/library/collections/'+group.id+'/remove',body:{version:group.version}});if(result!==undefined)await reload();};
 const shownName=write.uncertain?(write.pendingRequest?.body as {name?:string}|undefined)?.name??name:name;
 return <div className="usv-group-editor">
  <form onSubmit={e=>{e.preventDefault();void save();}}><label htmlFor={id}>{t(group?'分组名称':'新建收藏分组')}{maxed?' (40/40)':''}</label><input id={id} value={shownName} maxLength={60} disabled={write.busy||write.uncertain||maxed} placeholder={t('例如：研究计划准备')} onChange={e=>setName(e.target.value)}/>
   <div className="u-actions"><button type="submit" className="pj-btn quiet" disabled={write.busy||(!write.uncertain&&(maxed||!name.trim()||name.trim()===group?.name))}>{write.uncertain?t('确认上次保存结果'):group?t('保存分组名称'):t('创建分组')}</button>
    {group?<button type="button" className="pj-link" disabled={write.busy||write.uncertain} onClick={()=>setRemoving(!removing)}>{t('删除分组')}</button>:null}</div>
  </form>
  {removing?<div className="usv-remove"><p>{t('删除分组后，收藏和笔记仍会保留在“全部收藏”。')}</p><button type="button" className="pj-btn quiet" disabled={write.busy||write.uncertain} onClick={()=>void remove()}>{t('只删除这个分组')}</button> <button type="button" className="pj-link" disabled={write.busy} onClick={()=>setRemoving(false)}>{t('取消')}</button></div>:null}
  <ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?reload:undefined}/>
 </div>;
}
