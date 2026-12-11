'use client';
// 关于我 (2026-11-10): the owner's selves inside 破局AI — create and edit a self, the goals and conditions the owner
// confirms for it, and the materials it brings. No AI call anywhere on this page. A goal keeps its provenance: the
// owner's own sentence is first saved as their note in that self, then recorded as a confirmed goal from that note.
import {useState} from 'react';
import type {FormEvent} from 'react';
import type {StudioWorld,ProfileDocument} from '../../lib/studio-types';
import {DocumentInput} from '../studio-app';
import {opId,local,type Request} from './poju-api';
import {GUIDANCE_ROLES} from '../../lib/guidance-types';
import {t,keep,currentLang} from './poju-i18n';

type Props={world:StudioWorld;request:Request;onChanged:()=>Promise<void>};
const COLORS=['#244E91','#2E7D4F','#9A6F4C','#6E5BA8','#B0563D','#3F7F8C'];
const ROLE:Record<string,string>=GUIDANCE_ROLES;
/** A title in the quotation marks of the current language. */
const book=(s:string)=>{const l=currentLang();return l==='en'?`"${s}"`:l==='ja'?`『${s}』`:`《${s}》`;};

export function AboutMe({world,request,onChanged}:Props){
 const selves=(world.selves as any[]).filter(s=>!s.trashedAt),trashed=((world as any).trashedSelves??[]) as any[];
 const [pick,setPick]=useState<string|null>(null),[creating,setCreating]=useState(false),[msg,setMsg]=useState(''),[err,setErr]=useState('');
 const current=selves.find(s=>s.id===pick)??selves[0]??null;
 const done=async(text:string,id?:string)=>{await onChanged();if(id)setPick(id);setMsg(text);setErr('');};
 const restore=async(s:any)=>{setErr('');try{await request(`/api/selves/${s.id}/restore`,{generation:world.generation,operationId:opId(),baseVersion:s.version});await done(t('「{name}」已恢复。',{name:s.name}),s.id);}catch(e:any){setErr(e.message);}};
 return <div className="pj-page pj-me">
  <h1>{t('关于我')}</h1>
  <p className="pj-muted">{t('分身是你在某一方面的自己，比如「求职中的我」「写论文的我」。开始一件事时可以选一个分身，AI 会参考它的设定、你在这里确认的目标和条件、以及它的资料；不会读取其他分身。不选分身也可以直接开始。')}</p>
  {(msg||err)&&<p className={err?'pj-error':'pj-info'} role="status">{err||msg}</p>}
  {selves.length>0&&<div className="pj-me-tabs" role="tablist" aria-label={t('我的分身')}>
   {selves.map(s=><button key={s.id} role="tab" aria-selected={!creating&&current?.id===s.id} onClick={()=>{setCreating(false);setPick(s.id);setMsg('');}}><i style={{background:s.color??'#244E91'}}/>{s.name}</button>)}
   {selves.length<8&&<button role="tab" aria-selected={creating} className="pj-me-new" onClick={()=>{setCreating(true);setMsg('');}}>＋ {t('新建分身')}</button>}
  </div>}
  {creating||!selves.length?<NewSelf world={world} request={request} first={!selves.length} onCancel={selves.length?()=>setCreating(false):undefined} onDone={async(id,name)=>{setCreating(false);await done(t('已建立「{name}」。接下来可以写下它的目标、加上资料。',{name}),id);}}/>
   :current&&<SelfDetail key={current.id+':'+current.version} world={world} self={current} request={request} onDone={done} onError={setErr}/>}
  {trashed.length>0&&<details className="pj-me-trash"><summary>{t('回收站（{n}）',{n:trashed.length})}</summary><ul className="pj-list">{trashed.map(s=><li key={s.id}><div><strong>{s.name}</strong><span>{s.idea}</span></div><button className="pj-btn" onClick={()=>void restore(s)}>{t('恢复')}</button></li>)}</ul></details>}
 </div>;
}

function NewSelf({world,request,first,onCancel,onDone}:{world:StudioWorld;request:Request;first:boolean;onCancel?:()=>void;onDone:(id:string,name:string)=>Promise<void>}){
 const [name,setName]=useState(''),[idea,setIdea]=useState(''),[purpose,setPurpose]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 const submit=async(e:FormEvent)=>{e.preventDefault();if(!name.trim()||!idea.trim()||!purpose.trim()||busy)return;setBusy(true);setErr('');
  try{const v=await request('/api/workspaces',{generation:world.generation,operationId:opId(),profileId:null,profileVersion:null,name:name.trim(),idea:idea.trim(),place:'atelier',color:COLORS[world.selves.length%COLORS.length],purpose:purpose.trim(),situationTags:[],situationText:'',situationKind:'real',publicTopics:[],publicKeywords:'',publicKeywordConsent:false,autoResearch:false,customSkills:[],skills:[]});
   await onDone(v.self.id,v.self.name);}catch(e:any){setErr(e.message);}finally{setBusy(false);}};
 return <form className="pj-card pj-me-form" onSubmit={submit}>
  <h2>{first?t('建立你的第一个分身'):t('新建分身')}</h2>
  {first&&<p className="pj-muted">{t('不建分身也能用：首页直接说你的事就好。建一个分身，以后同一方面的事就不用每次重新交代背景。')}</p>}
  <label>{t('名称')}<input value={name} maxLength={50} onChange={e=>setName(e.target.value)} placeholder={t('例如：求职中的我')}/></label>
  <label>{t('它是谁、现在是什么处境')}<textarea value={idea} maxLength={3000} rows={4} onChange={e=>setIdea(e.target.value)} placeholder={t('例如：2027 届硕士，想做用户研究；做过两个研究项目，没有实习经历。')}/></label>
  <label>{t('想用它做什么')}<input value={purpose} maxLength={500} onChange={e=>setPurpose(e.target.value)} placeholder={t('例如：找到第一份用户研究工作')}/></label>
  {err&&<p className="pj-error" role="alert">{err} {t('你填的内容还在。')}</p>}
  <div className="pj-row"><button className="pj-btn primary" disabled={busy||!name.trim()||!idea.trim()||!purpose.trim()}>{busy?t('正在建立…'):t('建立分身')}</button>{onCancel&&<button type="button" className="pj-btn quiet" onClick={onCancel}>{t('取消')}</button>}</div>
 </form>;
}

export function SelfDetail({world,self,request,onDone,onError}:{world:StudioWorld;self:any;request:Request;onDone:(text:string,id?:string)=>Promise<void>;onError:(s:string)=>void}){
 const g=world.generation,workspace=((world as any).workspaces??[]).find((w:any)=>w.selfId===self.id);
 const goals=(world.memories as any[]).filter(m=>m.selfId===self.id&&m.active!==false&&m.guidance?.state==='confirmed').sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
 const considering=(world.memories as any[]).filter(m=>m.selfId===self.id&&m.active!==false&&m.guidance&&m.guidance.state!=='confirmed').length;
 const materials=(world.materials as any[]).filter(m=>m.selfId===self.id&&m.attached&&!m.deletion);
 const [busy,setBusy]=useState(false),[edit,setEdit]=useState(false),[name,setName]=useState(self.name),[idea,setIdea]=useState(self.idea);
 const [goal,setGoal]=useState(''),[role,setRole]=useState<'goal'|'observation'>('goal'),[deadline,setDeadline]=useState('');
 const [docs,setDocs]=useState<ProfileDocument[]>([]),[pasteTitle,setPasteTitle]=useState(''),[pasteText,setPasteText]=useState(''),[adding,setAdding]=useState(false);
 const run=async(f:()=>Promise<void>,text:string)=>{if(busy)return;setBusy(true);try{await f();await onDone(text,self.id);}catch(e:any){onError(e.message);}finally{setBusy(false);}};
 const save=(e:FormEvent)=>{e.preventDefault();void run(async()=>{await request(`/api/selves/${self.id}`,{generation:g,operationId:opId(),baseVersion:self.version,name:name.trim(),idea:idea.trim()},'PATCH');setEdit(false);},t('已保存。正在进行的事项会提示你按新设定重新确认。'));};
 const addGoal=(e:FormEvent)=>{e.preventDefault();const text=goal.trim();if(!text||!workspace)return;void run(async()=>{
  const note=await request(`/api/workspaces/${workspace.id}/notes`,{generation:g,operationId:opId(),baseVersion:workspace.version,text});
  await request('/api/memories',{generation:g,operationId:opId(),selfId:self.id,sourceEventId:note.event.id,text,subject:'self',kind:role==='goal'?'preference':'fact',guidance:{role,state:'confirmed',...role==='goal'&&deadline?{deadline}:{}}});
  setGoal('');setDeadline('');},role==='goal'?t('已记下这个目标。'):t('已记下这条现实反馈。'));};
 const dropGoal=(m:any)=>{if(confirm(t('不再把这一条交给 AI？\n“{text}”\n原话仍保留在记录里。',{text:m.text})))void run(()=>request(`/api/memories/${m.id}`,{generation:g,operationId:opId(),baseVersion:m.version,active:false},'PATCH'),t('已移除这一条。'));};
 const addMaterials=()=>{const items=[...docs.filter(d=>d.text?.trim()).map(d=>({title:d.name||t('资料'),text:d.text})),...(pasteText.trim()?[{title:pasteTitle.trim()||t('粘贴的文字'),text:pasteText.trim()}]:[])];if(!items.length)return;
  void run(async()=>{for(const it of items)await request('/api/materials',{generation:g,operationId:opId(),selfId:self.id,title:it.title.slice(0,200),text:it.text.slice(0,12000),attitude:'reference',notes:''});setDocs([]);setPasteTitle('');setPasteText('');setAdding(false);},t('已加入 {n} 份资料。',{n:items.length}));};
 const dropMaterial=(m:any)=>{if(confirm(t('把《{title}》移出「{name}」？\n之后的事项不再带入它；资料本身不删除。',{title:m.title,name:self.name})))void run(()=>request(`/api/materials/${m.id}`,{generation:g,operationId:opId(),baseVersion:m.version,attached:false},'PATCH'),t('已移出。'));};
 const trash=()=>{if(confirm(t('把「{name}」移到回收站？\n用到它的事项会提示它已不可用；可以在回收站里恢复。',{name:self.name})))void run(()=>request(`/api/selves/${self.id}/trash`,{generation:g,operationId:opId(),baseVersion:self.version}),t('「{name}」已移到回收站。',{name:self.name}));};

 return <div className="pj-me-detail">
  <section className="pj-card">
   {edit?<form className="pj-me-form" onSubmit={save}>
     <label>{t('名称')}<input value={name} maxLength={50} onChange={e=>setName(e.target.value)}/></label>
     <label>{t('它是谁、现在是什么处境')}<textarea value={idea} maxLength={3000} rows={4} onChange={e=>setIdea(e.target.value)}/></label>
     <div className="pj-row"><button className="pj-btn primary" disabled={busy||!name.trim()||!idea.trim()}>{t('保存')}</button><button type="button" className="pj-btn quiet" onClick={()=>{setEdit(false);setName(self.name);setIdea(self.idea);}}>{t('取消')}</button></div>
    </form>
    :<><header className="pj-me-head"><h2><i style={{background:self.color??'#244E91'}}/>{self.name}</h2><div className="pj-row"><button className="pj-btn" onClick={()=>setEdit(true)}>{t('修改')}</button><a className="pj-btn primary" href="#/ask" onClick={()=>local.set(`poju:home-self:${world.ownerKey}:${world.generation}`,self.id)}>{t('用它开始一件事')}</a></div></header>
     <p>{self.idea}</p>{workspace?.purpose&&<p className="pj-muted">{t('想用它做的事：{purpose}',{purpose:workspace.purpose})}</p>}</>}
  </section>

  <section className="pj-card">
   <h3>{t('目标和条件')} <small className="pj-muted">{t('你确认过的才会交给 AI；一件事最多带入 8 条')}</small></h3>
   {goals.length?<ul className="pj-me-list">{goals.map(m=><li key={m.id}><span className="pj-tag">{t(ROLE[m.guidance.role]??'条件')}</span><span>{m.text}{m.guidance.deadline&&<small> · {t('截止 {deadline}',{deadline:m.guidance.deadline})}</small>}</span><button className="pj-link" disabled={busy} onClick={()=>dropGoal(m)}>{t('移除')}</button></li>)}</ul>:<p className="pj-muted">{t('还没有。写下一条，比如「2027 年 3 月底前拿到用户研究岗位的 offer」。')}</p>}
   {considering>0&&<p className="pj-muted">{t('另有 {n} 条还在考虑或暂缓的，不会交给 AI。',{n:considering})}</p>}
   {workspace?<form className="pj-me-add" onSubmit={addGoal}>
     <select value={role} onChange={e=>setRole(e.target.value as any)} aria-label={t('类型')}><option value="goal">{t('目标')}</option><option value="observation">{t('现实反馈')}</option></select>
     <input value={goal} maxLength={2000} onChange={e=>setGoal(e.target.value)} placeholder={role==='goal'?t('你想达成什么'):t('比如：每周只有 10 小时')} aria-label={t('目标或条件')}/>
     {role==='goal'&&<input type="date" value={deadline} onChange={e=>setDeadline(e.target.value)} aria-label={t('截止日期（可不填）')}/>}
     <button className="pj-btn" disabled={busy||!goal.trim()}>{t('记下')}</button>
    </form>:<p className="pj-muted">{t('这个分身还没有可写入的记录本，暂时不能在这里加目标。')}</p>}
  </section>

  <section className="pj-card">
   <h3>{t('资料')} <small className="pj-muted">{t('一件事最多带入 3 份，可以按事项取消')}</small></h3>
   {materials.length?<ul className="pj-me-list">{materials.map(m=><li key={m.id}><span className="pj-tag">{t('资料')}</span><span>{book(String(m.title).replace(keep('为这个分身找到的材料 · '),''))}<small> · {m.origin==='model_search_summary'?t('研究室找到的公开摘要')+' · ':''}{t('{n} 字',{n:String(m.text??'').length})}</small></span><button className="pj-link" disabled={busy} onClick={()=>dropMaterial(m)}>{t('移出')}</button></li>)}</ul>:<p className="pj-muted">{t('还没有。可以上传简历、投递记录、作品说明这类文件，或直接粘贴文字。')}</p>}
   {adding?<div className="pj-me-materials">
     <DocumentInput documents={docs} onChange={setDocs}/>
     <label>{t('或者粘贴文字')}<input value={pasteTitle} maxLength={200} onChange={e=>setPasteTitle(e.target.value)} placeholder={t('标题，比如：投递记录')}/></label>
     <textarea value={pasteText} maxLength={12000} rows={5} onChange={e=>setPasteText(e.target.value)} placeholder={t('把文字贴在这里')}/>
     <div className="pj-row"><button className="pj-btn primary" disabled={busy||(!docs.some(d=>d.text?.trim())&&!pasteText.trim())} onClick={addMaterials}>{t('加入这个分身')}</button><button className="pj-btn quiet" onClick={()=>{setAdding(false);setDocs([]);}}>{t('取消')}</button></div>
    </div>:<button className="pj-btn" onClick={()=>setAdding(true)}>{t('添加资料')}</button>}
  </section>

  <section className="pj-card pj-me-more">
   <h3>{t('方法')}</h3>
   <p className="pj-muted">{t('可以在「发现指导」里把平台方法加进这个分身，开始事项时在「指导」里选用。')}</p>
   <a className="pj-link" href="#/discover">{t('去发现指导')}</a>
   <hr/>
   <button className="pj-link pj-danger" disabled={busy} onClick={trash}>{t('把这个分身移到回收站')}</button>
  </section>
 </div>;
}
