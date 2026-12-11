'use client';
// 分身工作室 (2026-11-10): one self's own room inside 破局AI — talk with it (one model call per message, through the same
// run/advance contract the island used, so every line is kept in the self's history), the tasks and drafts done with it,
// its goals and materials, and its own time line.
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {opId,local,when,type Request} from './poju-api';
import {plazaModel,tasksOf,taskStatus} from './poju-plaza-model';
import {Feed} from './poju-plaza';
import {SelfDetail} from './poju-me';
import {Research} from './poju-research';
import {t,tx} from './poju-i18n';

type Tab='talk'|'research'|'tasks'|'about'|'feed';
const TABS:[Tab,string][]=[['talk','对话'],['research','研究室'],['tasks','事项和成果'],['about','目标和资料'],['feed','动态']];

export function SelfStudio({world,request,tasks,selfId,tab,onChanged}:{world:StudioWorld;request:Request;tasks:any[]|null;selfId:string;tab:Tab;onChanged:()=>Promise<void>}){
 const self=(world.selves as any[]).find(s=>s.id===selfId&&!s.trashedAt);
 const m=useMemo(()=>plazaModel(world,tasks??[]),[world,tasks]);
 const me=m.selves.find(s=>s.id===selfId);
 const [msg,setMsg]=useState(''),[err,setErr]=useState('');
 if(!self||!me)return <div className="pj-page"><h1>{t('分身工作室')}</h1><p className="pj-muted">{t('这个分身不存在或已移到回收站。')}</p><a className="pj-btn" href="#/plaza">{t('回到分身广场')}</a></div>;
 const start=()=>local.set(`poju:home-self:${world.ownerKey}:${world.generation}`,self.id);
 return <div className="pj-page pj-studio" style={{['--c' as any]:me.color}}>
  <a className="pj-link pj-studio-back" href="#/plaza">← {t('分身广场')}</a>
  <header className="pj-studio-head">
   <div className="pj-studio-avatar" aria-hidden="true"><i/><b/></div>
   <div><h1>{self.name}</h1><p>{self.idea}</p><p className="pj-studio-doing" data-state={me.state}>{tx(me.doing)}</p></div>
   <div className="pj-row"><a className="pj-btn primary" href="#/ask" onClick={start}>{t('用它开始一件事')}</a></div>
  </header>
  <nav className="pj-studio-tabs" role="tablist">{TABS.map(([k,label])=><a key={k} role="tab" aria-selected={tab===k} href={`#/self/${self.id}${k==='talk'?'':'/'+k}`}>{t(label)}{k==='tasks'&&me.tasks.length?` ${me.tasks.length}`:''}</a>)}</nav>
  {(msg||err)&&<p className={err?'pj-error':'pj-info'} role="status">{err||msg}</p>}
  {tab==='talk'&&<Talk world={world} self={self} request={request} onChanged={onChanged}/>}
  {tab==='research'&&<Research world={world} self={self} request={request} onChanged={onChanged}/>}
  {tab==='tasks'&&<section className="pj-card"><h3>{t('用它做过的事')}</h3>
   {me.tasks.length?<ul className="pj-list">{[...tasksOf(self.id,tasks??[])].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(x=><li key={x.id}><a href={`#/task/${x.id}`}><strong>{x.title}</strong><span>{tx(taskStatus(x))}</span><small>{when(x.updatedAt)}</small></a></li>)}</ul>
    :<p className="pj-muted">{t('还没有用它做过事。点上面「用它开始一件事」，它会带着自己的目标和资料来帮你。')}</p>}</section>}
  {tab==='about'&&<SelfDetail world={world} self={self} request={request} onDone={async(text)=>{await onChanged();setMsg(text);setErr('');}} onError={e=>{setErr(e);setMsg('');}}/>}
  {tab==='feed'&&<section className="pj-card"><h3>{t('{name}的动态',{name:self.name})}</h3><Feed items={m.feed.filter(f=>f.selfId===self.id)} showSelf={false} empty={t('还没有动态。和它说句话，或用它开始一件事。')}/></section>}
 </div>;
}

function Talk({world,self,request,onChanged}:{world:StudioWorld;self:any;request:Request;onChanged:()=>Promise<void>}){
 const [lines,setLines]=useState<any[]|null>(null),[cursor,setCursor]=useState<string|null>(null),[text,setText]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 const mats=(world.materials as any[]).filter(m=>m.selfId===self.id&&m.attached&&!m.deletion);
 const [withMats,setWithMats]=useState(true);
 const end=useRef<HTMLDivElement>(null);
 const notes=new Set((world.memories as any[]).filter(m=>m.selfId===self.id).map(m=>m.sourceEventId));
 // Imagined scenes (展开一幕 / 两个分身对话) live on the plaza, not in this conversation.
 const scenes=new Set(((world as any).runs??[]).filter((r:any)=>r.kind==='explore'||r.kind==='duet'||r.kind==='search').map((r:any)=>r.id));
 const keep=(evs:any[])=>evs.filter(e=>!scenes.has(e.runId)&&((e.type==='user'&&!notes.has(e.id))||e.type==='speech'));
 const load=useCallback(async()=>{try{const v=await request(`/api/selves/${self.id}/history`);setLines(keep(v.events));setCursor(v.nextCursor);}catch(e:any){setErr(e.message);setLines([]);}},[request,self.id]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{end.current?.scrollIntoView({block:'end'});},[lines?.length,busy]);
 const older=async()=>{if(!cursor)return;try{const v=await request(`/api/selves/${self.id}/history?cursor=${encodeURIComponent(cursor)}`);setLines(l=>[...keep(v.events),...(l??[])]);setCursor(v.nextCursor);}catch(e:any){setErr(e.message);}};
 const send=async(e?:FormEvent)=>{e?.preventDefault();const value=text.trim();if(!value||busy)return;setBusy(true);setErr('');
  setLines(l=>[...(l??[]),{id:'pending',type:'user',text:value,createdAt:new Date().toISOString()}]);
  try{let run=(await request('/api/runs',{operationId:opId(),generation:world.generation,selfId:self.id,baseVersion:self.version,kind:'talk',text:value,materialIds:withMats?mats.slice(0,4).map(m=>m.id):[]})).run;
   setText('');
   for(let i=0;run&&['ready','running'].includes(run.status)&&run.index<run.beats.length&&i<6;i++)run=(await request(`/api/runs/${encodeURIComponent(run.id)}/advance`,{generation:world.generation,expectedIndex:run.index,operationId:`advance-${run.id}-${run.index}`})).run;
   if(run?.status==='failed')throw Error(run.error?.message||'这次没有回答完成，你的话已保留。');
   await load();await onChanged();
  }catch(e:any){setErr(e.code==='model_not_configured'?'AI 还没有连接，这句话没有发出。':e.message);await load();}finally{setBusy(false);}};
 return <section className="pj-card pj-talk">
  {cursor&&<button className="pj-link" onClick={()=>void older()}>{t('看更早的对话')}</button>}
  {lines===null?<p className="pj-muted">{t('正在载入…')}</p>:!lines.length&&!busy?<p className="pj-muted">{mats.length?t('还没有说过话。可以问它任何事，比如「按我现在的情况，这周最该做什么？」它会参考自己的设定、你确认过的目标和资料。'):t('还没有说过话。可以问它任何事，比如「按我现在的情况，这周最该做什么？」它会参考自己的设定、你确认过的目标。')}</p>:null}
  <div className="pj-talk-lines">{(lines??[]).map(l=><div key={l.id} className="pj-talk-line" data-who={l.type==='user'?'you':'self'}><p>{l.text}</p><small>{l.type==='user'?t('你'):self.name} · {when(l.createdAt)}</small></div>)}
   {busy&&<div className="pj-talk-line" data-who="self"><p className="pj-talk-typing"><i/><i/><i/></p><small>{t('{name} 正在想',{name:self.name})}</small></div>}<div ref={end}/></div>
  {err&&<p className="pj-error" role="alert">{tx(err)}</p>}
  <form className="pj-composer pj-talk-composer" onSubmit={send}>
   <label className="pj-sr" htmlFor="pj-talk-input">{t('对{name}说',{name:self.name})}</label>
   <textarea id="pj-talk-input" value={text} maxLength={4000} rows={3} placeholder={t('对「{name}」说点什么…',{name:self.name})} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))void send();}}/>
   <div className="pj-composer-bar">{mats.length>0&&<label className="pj-talk-mats"><input type="checkbox" checked={withMats} onChange={e=>setWithMats(e.target.checked)}/>{t('带上它的资料（{n} 份）',{n:Math.min(4,mats.length)})}</label>}<small className="pj-muted">{t('每发一句调用一次 AI')}</small><button className="pj-btn primary" disabled={busy||!text.trim()}>{busy?t('等它回答…'):t('发送')}</button></div>
  </form>
 </section>;
}
