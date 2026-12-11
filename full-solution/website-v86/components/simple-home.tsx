'use client';

import {useEffect, useRef, useState} from 'react';
import type {FormEvent, KeyboardEvent, ReactNode} from 'react';
import {ArrowUp, ChevronRight, MoreHorizontal, Paperclip, Plus, UserRound} from 'lucide-react';
import type {Self} from '../lib/world-types';
import type {RecentHomeTask} from '../lib/home-tasks';
import './simple-home.css';

export type SimpleHomeSelf = Pick<Self, 'id'|'name'|'idea'|'color'|'outfit'> & {purpose?: string};
export interface SimpleHomeProps {
  selves: readonly SimpleHomeSelf[];
  selectedId: string|null;
  ownerKey?:string;
  generation?:number;
  hasAI: boolean;
  recent?:readonly RecentHomeTask[];
  startBusy?:boolean;
  startError?:string;
  pendingStart?:boolean;
  onStart?: (text:string, action:'send'|'attachment'|'long_report', selfId:string|null) => Promise<boolean>;
  onRecoverStart?: () => void;
  onRecent?: (task:RecentHomeTask) => void;
  onTargetSelect?: (id:string) => void;
  onChoose: (id: string) => void;
  onCreate: () => void;
  onProfile: () => void;
  onManage: (id: string, action?: 'trash') => void;
  onWorkspace: (id: string, view: 'materials'|'skills'|'background'|'appearance') => void;
  renderPortrait: (self: SimpleHomeSelf) => ReactNode;
}
/** Avoid repeating the title when a task's latest text is the same sentence. */
export function recentSubtitle(item: Pick<RecentHomeTask,'title'|'description'>) {
  const title=item.title.trim().replace(/\s+/g,' '),description=item.description.trim();
  return description&&description!==title&&!title.startsWith(description)?description:'打开继续';
}
function closeMenu(element: HTMLElement) {element.closest('details')?.removeAttribute('open');}
function dismissMenu(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== 'Escape' || !event.currentTarget.open) return;
  event.preventDefault(); event.stopPropagation(); event.currentTarget.removeAttribute('open'); event.currentTarget.querySelector('summary')?.focus();
}

function HomeComposer({scope, actor, selves, hasAI, busy, error, pending, onStart, onRecover, onTargetSelect}:{scope:string;actor:SimpleHomeSelf|null;selves:readonly SimpleHomeSelf[];hasAI:boolean;busy:boolean;error:string;pending:boolean;onStart?:SimpleHomeProps['onStart'];onRecover?:()=>void;onTargetSelect?:SimpleHomeProps['onTargetSelect']}) {
  const [text,setText]=useState(''),[deviceSaved,setDeviceSaved]=useState(false),[ready,setReady]=useState(false);
  const [temporary,setTemporary]=useState(!actor),targetChosen=useRef(false);
  const current=useRef(''); current.current=text;
  const key=`studio:home-input:appgprj_6ae6151636a48191ab10f6bab3298873:${scope}`;
  useEffect(()=>{try{const value=JSON.parse(sessionStorage.getItem(key)||'null');if(value&&typeof value.text==='string'&&value.text.length<=4000&&Number.isFinite(value.expiresAt)&&value.expiresAt>Date.now()&&value.expiresAt<=Date.now()+86410000){current.current=value.text;setText(value.text);setDeviceSaved(true);}else if(value)sessionStorage.removeItem(key);}catch{}setReady(true);},[key]);
  const update=(value:string)=>{current.current=value;setText(value);try{if(value){sessionStorage.setItem(key,JSON.stringify({text:value,expiresAt:Date.now()+86400000}));setDeviceSaved(true);}else{sessionStorage.removeItem(key);setDeviceSaved(false);}}catch{setDeviceSaved(false);}};
  useEffect(()=>{if(actor&&!targetChosen.current)setTemporary(false);},[actor?.id]);
  const start=async(action:'send'|'attachment'|'long_report')=>{if(!onStart||busy||pending||!ready||action!=='attachment'&&!text.trim())return;const value=text;const ok=await onStart(value,action,temporary?null:actor?.id??null);if(ok&&current.current===value)update('');};
  return <div className="home-intent">
    <div className="home-intent-intro"><span className="home-intent-kicker">你的工作空间</span><h1 id="simple-home-title">今天想完成什么？</h1><p>告诉我你现在想做的事，我们一起开始。</p></div>
    <form className="home-composer" onSubmit={(e:FormEvent)=>{e.preventDefault();void start('send');}}>
      <label className="home-input-label" htmlFor="home-task-input">想完成的事</label>
      <textarea id="home-task-input" aria-label="想完成的事" value={text} maxLength={4000} onChange={e=>update(e.target.value)} placeholder="例如：帮我梳理这篇论文的研究方法" rows={3}/>
      <div className="home-composer-footer"><div className="home-composer-tools"><button type="button" className="home-attach" disabled={busy||pending} onClick={()=>void start('attachment')}><Paperclip size={17} aria-hidden="true"/>添加资料</button><button type="button" className="home-attach" disabled={!text.trim()||busy||pending} title="分段报告使用所选分身的设定，资料在新任务中明确选择" onClick={()=>void start('long_report')}>分段报告</button><label className="home-actor">协助分身 <select aria-label="选择协助分身" value={temporary||!actor?'__temporary__':actor.id} disabled={busy||pending} onChange={e=>{targetChosen.current=true;if(e.target.value==='__temporary__')setTemporary(true);else{setTemporary(false);onTargetSelect?.(e.target.value);}}}><option value="__temporary__">暂不选择</option>{selves.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div><button type="submit" className="home-send" aria-label="开始处理" disabled={!text.trim()||busy||pending}>{busy?'正在准备':<><span>开始</span><ArrowUp size={17} aria-hidden="true"/></>}</button></div>
    </form>
    <div className="home-composer-under"><span>{text?(deviceSaved?'输入暂存在本设备':'输入仅保留在当前页面'):'可以先说一件小事，不必填写完整资料。'}</span><span>{text.length}/4000</span></div>
    {temporary&&<p className="home-message">可以先开始或添加资料，之后再选择分身。</p>}
    {!hasAI&&<p className="home-message">AI 尚未连接。可以先保存任务输入，连接后继续。</p>}
    {error&&<p className="home-message home-error" role="alert">{error}</p>}
    {pending&&<div className="home-pending" role="status"><span>上次建立任务的结果尚未确认，原输入保留。</span><button type="button" onClick={onRecover}>核对上次操作</button></div>}
  </div>;
}

/** Navigation forwards exact owner/self scope; data and AI calls remain with the parent. */
export function SimpleHome({selves, selectedId, ownerKey='', generation=1, hasAI, recent=[], startBusy=false, startError='', pendingStart=false, onStart, onRecoverStart, onRecent, onTargetSelect, onChoose, onCreate, onProfile, onManage, onWorkspace, renderPortrait}: SimpleHomeProps) {
  const selected=selves.find(s=>s.id===selectedId)??null;
  return <section className="simple-home" aria-labelledby="simple-home-title"><div className="simple-home-content">
    <div className="home-top-actions"><button type="button" onClick={onProfile}><UserRound size={16} aria-hidden="true"/>我的资料</button><button type="button" onClick={onCreate}><Plus size={17} aria-hidden="true"/>创建分身</button></div>
    <HomeComposer key={`${ownerKey}:${generation}`} scope={`${ownerKey}:${generation}`} actor={selected} selves={selves} hasAI={hasAI} busy={startBusy} error={startError} pending={pendingStart} onStart={onStart} onRecover={onRecoverStart} onTargetSelect={onTargetSelect}/>
    <section className="home-section" aria-labelledby="recent-title"><div className="home-section-heading"><div><h2 id="recent-title">继续正在做的事</h2><p>从上次停下的地方继续。</p></div></div>
      {recent.length?<><div className="home-recent-list">{recent.slice(0,5).map(item=><button className="home-recent" key={`${item.selfId}:${item.temporaryTaskId??item.topicId??'legacy'}`} type="button" onClick={()=>onRecent?.(item)}><span className="home-recent-main"><strong>{item.title}</strong><span>{recentSubtitle(item)}</span></span><span className="home-recent-aside">{item.selfName}<ChevronRight size={17} aria-hidden="true"/></span></button>)}</div>{recent.length>5&&<details className="home-more-tasks"><summary>查看全部工作（{recent.length}）</summary><div className="home-recent-list">{recent.slice(5).map(item=><button className="home-recent" key={`${item.selfId}:${item.temporaryTaskId??item.topicId??'legacy'}`} type="button" onClick={()=>onRecent?.(item)}><span className="home-recent-main"><strong>{item.title}</strong><span>{recentSubtitle(item)}</span></span><span className="home-recent-aside">{item.selfName}<ChevronRight size={17} aria-hidden="true"/></span></button>)}</div></details>}</>:<p className="home-empty-recent">还没有开始的任务。写下你想做的事，就会出现在这里。</p>}
    </section>
    <section className="home-section home-selves" aria-labelledby="selves-title"><div className="home-section-heading"><div><h2 id="selves-title">我的分身</h2><p>也可以直接和熟悉的分身聊天。</p></div></div>
      {selves.length ? <div className="simple-home-grid">{selves.map(self=>{const active=self.id===selectedId,purpose=self.purpose?.trim()||self.idea;return <article key={self.id} className="simple-home-card" data-self-id={self.id} data-current={active||undefined} aria-current={active?'true':undefined}>
        <button type="button" className="simple-home-portrait" tabIndex={-1} aria-hidden="true" title={`与${self.name}开始聊天`} onClick={()=>onChoose(self.id)}>{renderPortrait(self)}</button><div className="simple-home-card-copy"><h3>{self.name}{active&&<span className="simple-home-current">当前</span>}</h3>{purpose&&<p>{purpose}</p>}<button type="button" className="simple-home-chat" aria-label={`与${self.name}开始聊天`} onClick={()=>onChoose(self.id)}>开始聊天<ChevronRight size={15} aria-hidden="true"/></button></div>
        <details className="simple-home-menu" name="simple-home-self-menu" onKeyDown={dismissMenu}><summary aria-label={`管理${self.name}`} title={`管理${self.name}`}><MoreHorizontal size={21} aria-hidden="true"/></summary><div className="simple-home-menu-items"><button type="button" onClick={event=>{closeMenu(event.currentTarget);onWorkspace(self.id,'materials');}}>资料与技能</button><button type="button" onClick={event=>{closeMenu(event.currentTarget);onManage(self.id);}}>分身设置</button><button type="button" onClick={event=>{closeMenu(event.currentTarget);onManage(self.id,'trash');}}>移入回收站</button></div></details>
      </article>;})}</div>:<div className="simple-home-empty"><p>还没有分身，可以按你的需要创建。</p><button type="button" className="simple-home-chat" onClick={onCreate}><Plus size={16} aria-hidden="true"/>创建第一个分身</button></div>}
    </section>
  </div></section>;
}
export default SimpleHome;
