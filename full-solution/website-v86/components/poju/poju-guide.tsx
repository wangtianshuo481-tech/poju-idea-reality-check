'use client';
// Guidance detail (platform method or the owner's own pack shown as a buyer would see it). Honest about who provides
// it (AI following a written method; no human review), what you get, what to prepare, limits and licence.
// Actions: try it on my own question, or use it in an existing task. No price, sales or reviews are invented.
import {useEffect,useState} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {SKILL_LIBRARY_CATALOG_DEFINITIONS} from '../../lib/skill-library-catalog';
import {installPlatform,installedMethods,applyTaskMethod,local,type Request} from './poju-api';
import {SelfPicker,installSelf} from './poju-self-picker';
import {t,tx,currentLang} from './poju-i18n';

type Method={id:string;name:string;description?:string;appliesTo?:string;inputs?:string;steps?:string[];output?:string;limits?:string};
type Guide={kind:'platform'|'own';id:string;name:string;description:string;creator:string;audience?:string;license?:string;rights?:string;limits?:string;methods:Method[];entry?:any};

export function GuideDetail({world,request,id,own,tasks}:{world:StudioWorld;request:Request;id:string;own?:boolean;tasks:any[]|null}){
 const [guide,setGuide]=useState<Guide|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(''),[msg,setMsg]=useState(''),[target,setTarget]=useState(''),[pick,setPick]=useState<string|null>(null);
 useEffect(()=>{(async()=>{try{
  if(own){const v=await request('/api/capabilities');const p=(v.packages??[]).find((x:any)=>x.id===id);if(!p)throw Error('没有找到这份方法包。');const c=p.content;setGuide({kind:'own',id,name:c.name,description:c.description,creator:c.creatorName||'',audience:c.audience,license:c.license,methods:c.methods??[]});return;}
  const lib=await request('/api/capabilities/skill-library');const e=(lib.entries??[]).find((x:any)=>x.id===id);if(!e)throw Error('没有找到这份指导。');
  const def:any=(SKILL_LIBRARY_CATALOG_DEFINITIONS as any[]).find(d=>d.entry?.id===id)?.content;
  setGuide({kind:'platform',id,name:e.name,description:e.description,creator:e.creatorName||'',audience:def?.audience,license:e.license,rights:e.rightsNotice,limits:e.limits,methods:(def?.methods??e.methods??[]) as Method[],entry:e});
 }catch(err:any){setError(err.message);}})();},[request,id,own]);
 if(error)return <div className="pj-page"><p className="pj-error">{tx(error)}</p><a className="pj-link" href="#/discover">{t('回到发现指导')}</a></div>;
 if(!guide)return <div className="pj-page"><p className="pj-muted">{t('正在载入…')}</p></div>;
 // Platform text (the reviewed catalog) is shown in the current language; the owner's own pack is shown as written.
 const L=(s?:string)=>s&&guide.kind==='platform'?t(s):s??'';
 // Added to the self the owner picked, else the one linked to the chosen task, else the only/first self.
 const ensure=async(methodId:string,linked?:string|null)=>{const {methods}=await installedMethods(request);if(methods.some(m=>m.methodId===methodId))return true;const self=installSelf(world,pick,linked);if(guide.kind!=='platform'||!self)return false;await installPlatform(world,request,guide.entry,self.id);return true;};
 const tryIt=async(m:Method)=>{setBusy('try');setMsg('');try{if(!await ensure(m.id)){setMsg('这份方法还没有加入你的方法库，无法试用。');return;}local.set(`poju:guide:${world.ownerKey}:${world.generation}`,{methodId:m.id,name:m.name});location.hash='#/ask';}catch(e:any){setMsg(e.message);}finally{setBusy('');}};
 const useIn=async(m:Method)=>{const t=tasks?.find(x=>x.id===target);if(!t)return;setBusy('use');setMsg('');try{if(!await ensure(m.id,t.assignment?.selfId)){setMsg('这份方法还没有加入你的方法库。');return;}const next=await applyTaskMethod(world,request,t,m.id);if(!next){setMsg('这件事里暂时不能选用这份方法（例如事项正在处理中）。');return;}location.hash=`#/task/${t.id}`;}catch(e:any){setMsg(e.message);}finally{setBusy('');}};
 return <div className="pj-page pj-guide">
  {guide.kind==='own'&&<p className="pj-info">{t('这是买家会看到的样子（预览）。它没有上架，也不会公开。')}</p>}
  <a className="pj-link" href={guide.kind==='own'?'#/mine':'#/discover'}>‹ {guide.kind==='own'?t('我的方法包'):t('发现指导')}</a>
  <h1>{L(guide.name)}</h1>
  <p className="pj-lead">{L(guide.description)}</p>
  <p className="pj-muted">{t('由 AI 按“{creator}”编写的方法提供指导',{creator:guide.creator?L(guide.creator):t(guide.kind==='own'?'你':'平台')})} · {guide.kind==='platform'?t('免费 · 平台方法，不是真人专家'):t('作者本人的方法包')} · {t('不含真人点评或在线答疑')}</p>
  {guide.audience&&<><h2>{t('适合谁')}</h2><p>{L(guide.audience)}</p></>}
  {guide.methods.map(m=><section key={m.id} className="pj-guide-method"><h2>{L(m.name)}</h2>{m.description&&<p>{L(m.description)}</p>}
   <dl>{m.appliesTo&&<><dt>{t('什么时候用')}</dt><dd>{L(m.appliesTo)}</dd></>}{m.inputs&&<><dt>{t('你需要准备')}</dt><dd>{L(m.inputs)}</dd></>}{m.output&&<><dt>{t('你会得到')}</dt><dd>{t('{output}（可直接编辑的当前稿）',{output:L(m.output)})}</dd></>}{m.limits&&<><dt>{t('不做什么')}</dt><dd>{L(m.limits)}</dd></>}</dl>
   {!!m.steps?.length&&<details><summary>{t('看看它怎么判断（{n} 步）',{n:m.steps.length})}</summary><ol>{m.steps.map((s,i)=><li key={i}>{L(s)}</li>)}</ol></details>}
   <div className="pj-review-actions"><button className="pj-btn primary" disabled={!!busy} onClick={()=>void tryIt(m)}>{t('用我的问题试一试')}</button>
    {!!tasks?.length&&<span className="pj-use-in"><label className="pj-sr" htmlFor={`pj-t-${m.id}`}>{t('选择已有事项')}</label><select id={`pj-t-${m.id}`} value={target} onChange={e=>setTarget(e.target.value)}><option value="">{t('用在已有的事项里…')}</option>{tasks.slice(0,20).map(x=><option key={x.id} value={x.id}>{x.title.slice(0,40)}</option>)}</select><button className="pj-btn" disabled={!target||!!busy} onClick={()=>void useIn(m)}>{t('用在这件事')}</button></span>}</div>
   {guide.kind==='platform'&&<SelfPicker world={world} value={installSelf(world,pick,tasks?.find(x=>x.id===target)?.assignment?.selfId)?.id??null} onChange={setPick} disabled={!!busy}/>}
  </section>)}
  {(guide.license||guide.rights||guide.limits)&&<details className="pj-guide-legal"><summary>{t('许可、来源与整体限制')}</summary>{guide.limits&&<p>{L(guide.limits)}</p>}{guide.rights&&<p>{L(guide.rights)}</p>}{guide.license&&<pre>{L(guide.license).slice(0,1500)}</pre>}</details>}
  {msg&&<p className="pj-info" role="status">{tx(msg)}</p>}
 </div>;
}

export function MyPacks({request}:{request:Request}){
 const [packs,setPacks]=useState<any[]|null>(null),[err,setErr]=useState('');
 useEffect(()=>{request('/api/capabilities').then(v=>setPacks((v.packages??[]).filter((p:any)=>!String(p.id).startsWith('skillpack-')))).catch(e=>{setErr(e.message);setPacks([]);});},[request]);
 return <div className="pj-page"><h1>{t('我的方法包')}</h1><p className="pj-muted">{t('你自己整理的方法：可以看买家预览、用自己的问题试一试。')}</p>
  {err&&<p className="pj-error">{err}</p>}
  {packs===null?<p className="pj-muted">{t('正在载入…')}</p>:!packs.length?<div className="pj-empty"><p>{t('还没有你自己的方法包。')}</p></div>
   :<ul className="pj-list">{packs.map(p=><li key={p.id}><a href={`#/preview/${p.id}`}><strong>{p.content?.name}</strong><span>{p.content?.description}</span><small>{(p.content?.methods??[]).map((m:any)=>m.name).join(currentLang()==='en'?', ':'、')}</small></a></li>)}</ul>}
  </div>;
}
