'use client';
// 关于我 (2026-11-07): which of the owner's selves this task uses, and exactly what that self brings to this task —
// confirmed goals, attached materials, and the methods enabled in it (used only when picked here). The owner can leave
// any goal or material out for this task, switch to another self, or stop using one. Nothing here changes the self.
import {useCallback,useEffect,useState} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {opId,assignmentState,type Request} from './poju-api';
import {t,tx,currentLang} from './poju-i18n';

type Scope={self:{id:string;name:string;version:number;lifecycleVersion:number};linked:boolean;
 goals:{id:string;text:string;role:string;deadline:string|null;used:boolean;overLimit:boolean}[];
 materials:{id:string;title:string;chars:number;used:boolean;overLimit:boolean}[];
 methods:{bindingId:string;selection:any;label:string;description:string;available:boolean;reason?:string;inUse:boolean}[];
 notSent:{unconfirmed:number;understandings:number};limits:{goals:number;materials:number}};

export const ABOUT_NOTE='选一个分身用于这件事后，AI 会参考：它的名称和设定、你在分身里确认过的目标和条件、分身里的资料，以及你在这里为这件事选用的分身方法。不会读取这个分身的聊天记录、还在考虑的想法和 AI 整理的理解，也不会读取其他分身。你在这件事里新说的条件只用于这件事，不会改动分身。不选分身也可以直接开始。';

/** A method label made on the server as "creator · method name": each known part in the current language. */
const names=(s:string)=>String(s??'').split(' · ').map(x=>tx(x)).join(' · ');
/** A sentence with one link marked [like this] in the catalog text: [before, link, after]. */
const withLink=(s:string)=>{const [a='',b='',c='']=s.split(/\[|\]/);return [a,b,c] as const;};
/** A title in the quotation marks of the current language. */
const book=(s:string)=>{const l=currentLang();return l==='en'?`"${s}"`:l==='ja'?`『${s}』`:`《${s}》`;};

export function selfSummary(scope:Pick<Scope,'goals'|'materials'|'methods'>){const g=scope.goals.filter(x=>x.used).length,m=scope.materials.filter(x=>x.used),k=scope.methods.find(x=>x.inUse);
 return [t('目标和条件 {n} 条',{n:g}),m.length?t('资料{titles}',{titles:m.map(x=>book(x.title)).join('')}):t('资料：无'),k?t('方法：{label}',{label:names(k.label)}):t('方法：未选用')].join(' · ');}

export function About({world,task,request,accept,onError,onInfo}:{world:StudioWorld;task:any;request:Request;accept:(v:any)=>Promise<void>;onError:(s:string)=>void;onInfo:(s:string)=>void}){
 const linked=task.assignment?.selfId as string|undefined,link=assignmentState(task,world.selves as any);
 const [preview,setPreview]=useState<string|null>(null),[switching,setSwitching]=useState(false),[scope,setScope]=useState<Scope|null>(null),[busy,setBusy]=useState(false),[loadError,setLoadError]=useState('');
 const shown=preview??(switching?null:linked??null),running=task.run?.status==='planning';
 const load=useCallback(async()=>{if(!shown||link.missing&&shown===linked){setScope(null);return;}try{const v=await request(`/api/temporary-tasks/${task.id}/self-context?generation=${world.generation}${shown!==linked?`&selfId=${encodeURIComponent(shown)}`:''}`);setScope(v.scope);setLoadError('');}catch(e:any){setScope(null);setLoadError(e.message);}},[request,task.id,world.generation,shown,linked,link.missing]);
 // Reload when the task changes (a toggle, a method, a new link).
 useEffect(()=>{void load();},[load,task.version]);
 const act=async(path:string,body:any,done?:string)=>{setBusy(true);try{await accept(await request(`/api/temporary-tasks/${task.id}/${path}`,{generation:world.generation,operationId:opId(),baseVersion:task.version,...body}));if(done)onInfo(done);return true;}catch(e:any){onError(e.message);return false;}finally{setBusy(false);}};
 const name=(id?:string|null)=>world.selves.find(s=>s.id===id)?.name??t('原分身');
 const use=async(s:any,replace=false)=>{if(replace&&!confirm(t('改用「{name}」？\n之后的回复只参考「{name}」；之前参考「{old}」写的回复仍保留在这里，但不再交给 AI。从「{old}」选用的方法会一起停用。',{name:s.name,old:name(linked)})))return;
  if(await act('assign',{selfId:s.id,selfVersion:s.version,lifecycleVersion:s.lifecycleVersion??0,...replace?{replace:true}:{}},t('这件事已关联「{name}」。可以在下面选择这件事用不用它的每一项。',{name:s.name}))){setPreview(null);setSwitching(false);}};
 const unlink=async()=>{if(!confirm(t('这件事不再使用「{name}」？\n之后的回复不参考任何分身；之前参考它写的回复仍保留在这里，但不再交给 AI。分身本身不变。',{name:name(linked)})))return;if(await act('unlink',{},t('已解除关联。之后的回复不参考任何分身。')))setPreview(null);};
 const toggle=(id:string,on:boolean)=>act('self-scope',{sourceId:id,use:on});
 const method=(m:Scope['methods'][number],on:boolean)=>act('methods',on?{selection:m.selection,fromSelf:{bindingId:m.bindingId}}:{selection:null},on?t('这件事改用“{label}”。',{label:names(m.label)}):t('这件事不再使用这个方法。'));
 const editable=!!scope&&scope.linked&&!link.stale;
 const [noSelfA,noSelfLink,noSelfB]=withLink(t('还没有个人分身，[在“关于我”里建一个]。'));
 const [longA,longLink,longB]=withLink(t('这件事里说的新条件（比如截止日期提前）只改这件事里的回答和稿子。要改分身的长期目标，请在[“关于我”]里调整。'));

 return <div className="pj-about">
  <p className="pj-muted">{t(ABOUT_NOTE)}</p>
  {linked&&!switching&&<section className="pj-about-current" aria-label={t('当前分身')}>
   <h3>{t('当前分身：{name}',{name:link.missing?t('（已不可用）'):name(linked)})}</h3>
   {link.missing?<p className="pj-warn">{t('这件事关联的分身已不可用（可能已移到回收站）。')}</p>
    :link.stale&&<p className="pj-warn">{t('这个分身的设定改过。点“重新确认”，这件事就按它现在的设定继续；确认前不会发送。')}</p>}
   <div className="pj-row">
    {link.stale&&!link.missing&&<button className="pj-btn primary" disabled={busy||running} onClick={()=>{const s=world.selves.find(x=>x.id===linked);if(s)void act('assign',{selfId:s.id,selfVersion:s.version,lifecycleVersion:s.lifecycleVersion??0},t('已按分身现在的设定重新确认。'));}}>{t('重新确认')}</button>}
    {world.selves.length>1&&!link.missing&&<button className="pj-btn" disabled={busy||running} onClick={()=>{setSwitching(true);setPreview(null);}}>{t('更换分身')}</button>}
    <button className="pj-btn" disabled={busy||running} onClick={()=>void unlink()}>{t('解除关联')}</button>
   </div>
  </section>}
  {(!linked||switching)&&<section aria-label={t('选择分身')}>
   {switching&&<p className="pj-row"><strong>{t('改用哪个分身？')}</strong><button className="pj-link" onClick={()=>{setSwitching(false);setPreview(null);}}>{t('取消，继续用「{name}」',{name:name(linked)})}</button></p>}
   {!world.selves.length&&<p className="pj-muted">{noSelfA}<a className="pj-link" href="#/me">{noSelfLink}</a>{noSelfB}</p>}
   <ul className="pj-list">{world.selves.filter(s=>s.id!==linked).map(s=><li key={s.id}><div><strong>{s.name}</strong><span>{(s as any).idea??''}</span></div><div className="pj-row">
    <button className="pj-link" aria-pressed={preview===s.id} onClick={()=>setPreview(preview===s.id?null:s.id)}>{preview===s.id?t('收起'):t('看看会带入什么')}</button>
    <button className="pj-btn" disabled={busy||running} onClick={()=>void use(s,!!linked)}>{linked?t('改用这个'):t('用于这件事')}</button></div></li>)}</ul>
  </section>}
  {loadError&&<p className="pj-error" role="alert">{loadError}</p>}
  {scope&&<ScopeView scope={scope} editable={editable} busy={busy||running} onToggle={toggle} onMethod={method} title={scope.linked?t('这件事会用到'):t('「{name}」会带入',{name:scope.self.name})}/>}
  <p className="pj-muted">{longA}<a className="pj-link" href="#/me">{longLink}</a>{longB}</p>
  <a className="pj-link" href="#/me">{t('管理分身的目标和资料')}</a>
 </div>;
}

/** What is never sent: one sentence for each combination of the counts. */
function notSentText(n:Scope['notSent']){
 const vars={a:n.unconfirmed,b:n.understandings};
 return n.unconfirmed&&n.understandings?t('不会带入：分身的聊天记录、还在考虑的想法 {a} 条、AI 整理的理解 {b} 条、其他分身的任何内容。',vars)
  :n.unconfirmed?t('不会带入：分身的聊天记录、还在考虑的想法 {a} 条、其他分身的任何内容。',vars)
  :n.understandings?t('不会带入：分身的聊天记录、AI 整理的理解 {b} 条、其他分身的任何内容。',vars)
  :t('不会带入：分身的聊天记录、其他分身的任何内容。');
}

export function ScopeView({scope,editable,busy,onToggle,onMethod,title}:{scope:Scope;editable:boolean;busy:boolean;onToggle:(id:string,on:boolean)=>void;onMethod:(m:Scope['methods'][number],on:boolean)=>void;title:string}){
 const check=(id:string,used:boolean,label:string)=>editable?<input type="checkbox" checked={used} disabled={busy} aria-label={t('这件事使用：{label}',{label})} onChange={e=>onToggle(id,e.target.checked)}/>:null;
 return <section className="pj-scope" aria-label={title}>
  <h3>{title}</h3>
  <h4>{t('你确认过的目标和条件')}</h4>
  {scope.goals.length?<ul className="pj-scope-list">{scope.goals.map(g=><li key={g.id} data-used={g.used?'yes':'no'}><label>{check(g.id,g.used,g.text)}<span><small>{tx(({反馈:'现实反馈',选择:'正在比较的选择'} as Record<string,string>)[g.role]??g.role)}{g.deadline?' · '+t('截止 {deadline}',{deadline:g.deadline}):''}</small>{g.text}</span></label>{g.overLimit&&<em>{t('超过本次 {n} 条上限，未带入',{n:scope.limits.goals})}</em>}</li>)}</ul>:<p className="pj-muted">{t('这个分身里还没有你确认过的目标。')}</p>}
  <h4>{t('资料')}</h4>
  {scope.materials.length?<ul className="pj-scope-list">{scope.materials.map(m=><li key={m.id} data-used={m.used?'yes':'no'}><label>{check(m.id,m.used,m.title)}<span>{book(m.title)}<small> · {t('{n} 字',{n:m.chars})}</small></span></label>{m.overLimit&&<em>{t('超过本次 {n} 份上限，未带入',{n:scope.limits.materials})}</em>}</li>)}</ul>:<p className="pj-muted">{t('这个分身里没有可用的资料。')}</p>}
  <h4>{t('方法（选用后才会用）')}</h4>
  {scope.methods.length?<ul className="pj-scope-list">{scope.methods.map(m=><li key={m.bindingId+(m.selection?.methodId??'')}><span><strong>{names(m.label)}</strong><small>{m.available?tx(m.description):t('不可用：{reason}',{reason:tx(m.reason??'')})}</small></span>
   {editable&&m.available&&<button type="button" className={m.inUse?'pj-btn primary':'pj-btn'} aria-pressed={m.inUse} disabled={busy} onClick={()=>onMethod(m,!m.inUse)}>{m.inUse?t('正在使用 · 停用'):t('用于这件事')}</button>}</li>)}</ul>:<p className="pj-muted">{t('这个分身里没有启用的方法。')}</p>}
  <p className="pj-muted">{notSentText(scope.notSent)}{editable?(currentLang()==='en'?' ':'')+t('取消勾选的只是这件事不用，分身本身不变。'):''}</p>
 </section>;
}
