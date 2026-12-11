'use client';
// 教学制作台 pages (product C, 2026-11-11): #/teach (list, new, import SKILL.md) and #/teach/:id/(edit|test|publish|learners).
import {PRODUCT_NAME} from '../../lib/product-brand';
// 编辑: the author's materials (private to the draft), AI draft from them, every field editable.
// 试教: a simulated learner (labelled as simulation) or the author walking it as a learner (preview, not counted).
// 发布与版本: what still blocks publishing, explicit audience, frozen versions, learn a version, export SKILL.md.
// 学员反馈: per version and step — attempts, first-try passes, hints, branches hit, unmet standards, notes learners sent.
// Interface text goes through t(); text the server wrote (import warnings, publish problems, default titles, a failed
// run's message) through tx(). The author's method, learners' notes and AI text are shown as they are.
import {useEffect,useMemo,useState} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {opId,when,type Request} from './poju-api';
import {useProductDoc,SourcesInput,toSourceInput,Reading,RunState,lastFailure,Empty,type SourceDraft} from './poju-product-kit';
import {t,tx,fmtDate,currentLang} from './poju-i18n';
import {AUDIENCES,PERSONAS,ISSUE_KINDS,publishProblems,type TeachMethod,type MethodContent,type VersionStats} from '../../lib/teach-types';
import {HINT_LABELS,type CoachStep} from '../../lib/coach-types';

const RUN_LABEL={draft:'AI 正在按你的资料起草',simulate:'正在模拟一位学员走一遍'};
const runLabel=()=>({draft:t(RUN_LABEL.draft),simulate:t(RUN_LABEL.simulate)});
/** A title in the language's usual marks: 《…》, "…", 『…』; a learner's note after the step it is about; counted items. */
const book=(s:string)=>currentLang()==='en'?`"${s}"`:currentLang()==='ja'?`『${s}』`:`《${s}》`;
const said=(step:string,note:string)=>currentLang()==='en'?`"${step}": ${note}`:`「${step}」：${note}`;
const counted=(list:{label:string;count:number}[])=>currentLang()==='en'?list.map(x=>`${x.label} (${x.count})`).join('; '):list.map(x=>`${x.label}（${x.count}）`).join('；');
export type TeachTab='edit'|'test'|'publish'|'learners';

export function TeachList({world,request}:{world:StudioWorld;request:Request}){
 const [list,setList]=useState<any[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[archived,setArchived]=useState(false);
 const [title,setTitle]=useState(''),[learners,setLearners]=useState(''),[outcome,setOutcome]=useState(''),[sources,setSources]=useState<SourceDraft[]>([]),[skill,setSkill]=useState('');
 useEffect(()=>{(async()=>{try{const v=await request('/api/teach/methods');if(v.ownerKey!==world.ownerKey)throw Error(t('账户已改变，请刷新。'));setList(v.methods);}catch(e:any){setError(e.message);}})();},[request,world.ownerKey]);
 const create=async(body:Record<string,unknown>)=>{setBusy(true);setError('');try{const v=await request('/api/teach/methods',{generation:world.generation,operationId:opId(),...body});location.hash='#/teach/'+v.method.id+'/edit';}catch(e:any){setError(e.message);}finally{setBusy(false);}};
 const readFile=async(f:File|undefined)=>{if(!f)return;if(f.size>200000){setError(t('文件太大（超过 200KB）。'));return;}setSkill(await f.text());};
 const shown=(list??[]).filter(m=>archived?m.archived:!m.archived);
 return <div className="pj-page pj-product">
  <header className="pj-product-head"><p className="pj-eyebrow">{t('教学制作台')}</p><h1>{t('把你自己的方法，做成能一对一带人的指导')}</h1>
   <p className="pj-muted">{t('AI 按你的资料起草；你逐条改步骤、提示、常见错误的说法和通过标准。先模拟试教、再亲自走一遍；满意了发布一个固定版本。学员一直用他开始时的版本，卡在哪里会回到你这里，你改完再发新版。')}</p></header>
  <section className="pj-card pj-new">
   <h3>{t('新的方法')}</h3>
   <input className="pj-input" value={title} maxLength={80} onChange={e=>setTitle(e.target.value)} placeholder={t('方法名，比如：面试复盘三步法')}/>
   <input className="pj-input" value={learners} maxLength={300} onChange={e=>setLearners(e.target.value)} placeholder={t('给谁用（可以之后再写）')}/>
   <input className="pj-input" value={outcome} maxLength={300} onChange={e=>setOutcome(e.target.value)} placeholder={t('学完能做成什么（可以之后再写）')}/>
   <details open><summary>{t('你的资料：讲义、经验笔记、批改记录、常见问题……（AI 只按这些起草）')}</summary><SourcesInput world={world} value={sources} onChange={setSources}/></details>
   <div className="pj-row"><button className="pj-btn primary" disabled={busy||!title.trim()} onClick={()=>void create({title:title.trim(),learners:learners.trim(),outcome:outcome.trim(),sources:sources.map(toSourceInput)})}>{t('建立草稿')}</button><span className="pj-muted">{t('资料只留在你的草稿里，不会随发布版本给学员。')}</span></div>
   <details className="pj-import"><summary>{t('或者导入一个 SKILL.md')}</summary>
    <p className="pj-muted pj-small">{t('导入后是一份独立草稿。文件里写的工具权限不会被授予，脚本不会运行。')}</p>
    <input type="file" accept=".md,text/markdown,text/plain" onChange={e=>void readFile(e.target.files?.[0])}/>
    <textarea rows={4} value={skill} onChange={e=>setSkill(e.target.value)} placeholder={t('或把 SKILL.md 的内容粘贴在这里')}/>
    <button className="pj-btn" disabled={busy||!skill.trim()} onClick={()=>void create({skill,title:title.trim()})}>{t('导入为草稿')}</button>
   </details>
   {error&&<p className="pj-error">{error}</p>}
  </section>
  <div className="pj-row pj-list-head"><h2>{archived?t('已归档'):t('我的方法')}</h2><button className="pj-link" onClick={()=>setArchived(v=>!v)}>{archived?t('回到进行中'):t('看已归档')}</button></div>
  {list===null?<Empty>{t('正在载入…')}</Empty>:shown.length?<ul className="pj-plist">{shown.map(m=><li key={m.id}><a href={'#/teach/'+m.id+'/edit'}><strong>{tx(m.title)}</strong>
   <span className="pj-muted">{t('{n} 步',{n:m.steps})} · {m.lastVersion?t('已发布 v{n}（{date}）',{n:m.lastVersion.number,date:fmtDate(m.lastVersion.publishedAt,true)}):t('还没发布')}{m.changedSincePublish?' · '+t('草稿有未发布的修改'):''}{m.running?' · '+t('AI 处理中'):''}</span>
   <small className="pj-muted">{m.learners?t('给：{learners}',{learners:m.learners})+' · ':''}{when(m.updatedAt)}</small></a></li>)}</ul>
   :<Empty>{archived?t('没有归档的方法。'):t('还没有。建立第一套方法。')}</Empty>}
 </div>;
}

export function TeachView({world,request,id,tab}:{world:StudioWorld;request:Request;id:string;tab:TeachTab}){
 const P=useProductDoc<TeachMethod>(world,request,'/api/teach/methods/'+id,'method');
 const m=P.doc;
 if(!m)return <div className="pj-page"><a className="pj-back" href="#/teach">← {t('教学制作台')}</a>{P.error?<p className="pj-error">{P.error}</p>:<Empty>{t('正在打开…')}</Empty>}</div>;
 const busy=!!P.busy||!!P.running;const last=m.versions.at(-1);
 const tabs:[TeachTab,string][]=[['edit','编辑'],['test','试教'],['publish','发布与版本'],['learners','学员反馈']];
 return <div className="pj-page pj-product pj-teach">
  <a className="pj-back" href="#/teach">← {t('教学制作台')}</a>
  <header className="pj-product-head"><h1>{tx(m.content.title)}</h1><p className="pj-muted">{t('{n} 步',{n:m.content.steps.length})} · {last?t('已发布 v{n}',{n:last.number}):t('还没发布')}{m.drafted==='import'?' · '+t('由 SKILL.md 导入'):m.drafted==='ai'?' · '+t('AI 起草'):''}{m.editedAt?' · '+t('草稿改于 {date}',{date:fmtDate(m.editedAt,true)}):''}</p></header>
  <nav className="pj-tabs" aria-label={t('制作')}>{tabs.map(([k,v])=><a key={k} href={`#/teach/${m.id}/${k}`} aria-current={tab===k?'page':undefined}>{t(v)}</a>)}</nav>
  <RunState running={P.running} busy={P.busy} error={P.error} note={P.note} label={runLabel()}/>
  {m.imported&&m.imported.warnings.length>0&&tab==='edit'&&<div className="pj-warn"><p>{t('导入时注意到：')}</p><ul>{m.imported.warnings.map((w,i)=><li key={i}>{tx(w)}</li>)}</ul></div>}
  {tab==='edit'&&<Editor key={m.version} m={m} P={P} world={world} busy={busy}/>}
  {tab==='test'&&<TestRun m={m} P={P} world={world} request={request} busy={busy}/>}
  {tab==='publish'&&<Publish m={m} P={P} world={world} request={request} busy={busy}/>}
  {tab==='learners'&&<Learners m={m} request={request}/>}
  <div className="pj-row pj-foot"><button className="pj-link" disabled={busy} onClick={()=>void P.act('/archive',{archived:!m.archived},t('正在保存'),m.archived?t('已放回进行中。'):t('已归档。'))}>{m.archived?t('放回进行中'):t('归档这套方法')}</button></div>
 </div>;
}
type PM=ReturnType<typeof useProductDoc<TeachMethod>>;

// a new step's default title is written in the page's language when it is added
const blankStep=():CoachStep=>({id:'',title:t('新的一步'),task:'',product:'',criteria:[{id:'',text:''}],example:'',hints:['','',''],branches:[],sourceRefs:[]});
const lines=(x:string)=>x.split('\n').map(y=>y.trim()).filter(Boolean);
function Editor({m,P,world,busy}:{m:TeachMethod;P:PM;world:StudioWorld;busy:boolean}){
 const [c,setC]=useState<MethodContent>(m.content),[open,setOpen]=useState<number>(0),[adding,setAdding]=useState<SourceDraft[]>([]),[showAdd,setShowAdd]=useState(false);
 const dirty=JSON.stringify(c)!==JSON.stringify(m.content);
 const setStep=(i:number,s:Partial<CoachStep>)=>setC({...c,steps:c.steps.map((x,j)=>j===i?{...x,...s}:x)});
 const move=(i:number,d:number)=>{const s=[...c.steps];const [x]=s.splice(i,1);s.splice(i+d,0,x);setC({...c,steps:s});setOpen(i+d);};
 const clean=(x:MethodContent):MethodContent=>({...x,steps:x.steps.map(s=>({...s,criteria:s.criteria.filter(k=>k.text.trim()),branches:s.branches.filter(b=>b.when.trim()&&b.say.trim())})),transfer:x.transfer&&x.transfer.task.trim()?{...x.transfer,criteria:x.transfer.criteria.filter(k=>k.text.trim())}:null});
 const save=()=>P.act('/edit',{content:clean(c)},t('正在保存草稿'),t('草稿已保存。发布前它不会影响任何学员。'));
 const fail=lastFailure(m.runs,'draft');
 const srcTitle=(sid:string)=>{const title=m.sources.find(x=>x.id===sid)?.title;return title!=null?tx(title):t('已移除的资料');};
 return <>
  <section className="pj-card">
   <h3>{t('你的资料')} <small className="pj-muted">{t('只在草稿里供 AI 起草和你对照；发布的版本只带你写进步骤的短引文')}</small></h3>
   <Reading sources={m.sources}/>
   {m.sources.length>0&&<ul className="pj-src-list">{m.sources.map(s=><li key={s.id}><span className="pj-tag">{s.kind==='skill'?'SKILL.md':s.kind==='material'?t('关于我'):t('资料')}</span><span>{book(tx(s.title))}</span><button className="pj-link" disabled={busy} onClick={()=>void P.act('/sources',{remove:[s.id]},t('正在移除'),t('已移除。'))}>{t('移除')}</button></li>)}</ul>}
   {showAdd?<div className="pj-subcard"><SourcesInput world={world} value={adding} onChange={setAdding} max={6-m.sources.length}/><div className="pj-row"><button className="pj-btn" disabled={busy||!adding.length} onClick={async()=>{const v=await P.act('/sources',{add:adding.map(toSourceInput)},t('正在加入'),t('资料已加入。'));if(v){setAdding([]);setShowAdd(false);}}}>{t('加入')}</button><button className="pj-btn quiet" onClick={()=>setShowAdd(false)}>{t('取消')}</button></div></div>
    :<button className="pj-link" disabled={busy||m.sources.length>=6} onClick={()=>setShowAdd(true)}>{t('+ 添加资料')}</button>}
   <div className="pj-row pj-gap"><button className={'pj-btn'+(m.content.steps.length?'':' primary')} disabled={busy||!m.sources.length||dirty} onClick={()=>{const replace=m.content.steps.length>0;if(replace&&!confirm(t('用 AI 新稿替换现在的草稿？已发布的版本不受影响。')))return;void P.act('/draft',{replace},t('AI 正在按你的资料起草'),t('起草好了。请逐条核对：AI 写的地方以你的判断为准。'));}}>{m.content.steps.length?t('让 AI 按资料重新起草'):t('让 AI 按资料起草')}</button>
    {dirty&&<span className="pj-muted">{t('先保存或放弃当前修改。')}</span>}{!m.sources.length&&<span className="pj-muted">{t('先添加资料；也可以直接在下面自己写。')}</span>}{fail&&!P.busy&&<span className="pj-muted">{t('上次没有完成：{reason}',{reason:tx(fail)})}</span>}</div>
  </section>
  <section className="pj-card pj-editor">
   <div className="pj-editbar"><h3>{t('方法')}</h3><div className="pj-row"><button className="pj-btn primary" disabled={busy||!dirty} onClick={()=>void save()}>{t('保存草稿')}</button><button className="pj-btn quiet" disabled={!dirty} onClick={()=>setC(m.content)}>{t('放弃修改')}</button></div></div>
   <label className="pj-field"><span>{t('名称')}</span><input value={c.title} maxLength={80} onChange={e=>setC({...c,title:e.target.value})}/></label>
   <label className="pj-field"><span>{t('给谁用')}</span><input value={c.learners} maxLength={300} onChange={e=>setC({...c,learners:e.target.value})} placeholder={t('例如：第一次找工作的应届生')}/></label>
   <label className="pj-field"><span>{t('学完能做成什么')}</span><input value={c.outcome} maxLength={300} onChange={e=>setC({...c,outcome:e.target.value})}/></label>
   <label className="pj-field"><span>{t('开始前需要（每行一条）')}</span><textarea rows={2} value={c.prerequisites.join('\n')} onChange={e=>setC({...c,prerequisites:lines(e.target.value).slice(0,6)})}/></label>
   <h4>{t('步骤')} <small className="pj-muted">{t('一次只让学员做一件事')}</small></h4>
   <ol className="pj-steplist">{c.steps.map((s,i)=><li key={i} data-open={open===i?'yes':undefined}>
    <div className="pj-stephead"><button className="pj-link" onClick={()=>setOpen(open===i?-1:i)}>{i+1}. {s.title||t('（未命名）')}</button><small className="pj-muted">{t('{n} 条标准',{n:s.criteria.filter(k=>k.text.trim()).length})} · {t('{n} 种常见错误',{n:s.branches.length})}{s.sourceRefs.length?' · '+t('{n} 处依据',{n:s.sourceRefs.length}):''}</small>
     <span className="pj-row"><button className="pj-link" disabled={i===0} onClick={()=>move(i,-1)}>{t('上移')}</button><button className="pj-link" disabled={i===c.steps.length-1} onClick={()=>move(i,1)}>{t('下移')}</button><button className="pj-link" onClick={()=>{if(confirm(t('删掉这一步？')))setC({...c,steps:c.steps.filter((_,j)=>j!==i)});}}>{t('删除')}</button></span></div>
    {open===i&&<div className="pj-stepedit">
     <label className="pj-field"><span>{t('这一步叫')}</span><input value={s.title} maxLength={80} onChange={e=>setStep(i,{title:e.target.value})}/></label>
     <label className="pj-field"><span>{t('要学员做什么')}</span><textarea rows={3} value={s.task} maxLength={1200} onChange={e=>setStep(i,{task:e.target.value})}/></label>
     <label className="pj-field"><span>{t('学员交出什么')}</span><input value={s.product} maxLength={300} onChange={e=>setStep(i,{product:e.target.value})}/></label>
     <div className="pj-field"><span>{t('通过标准（逐条能判断）')}</span>{s.criteria.map((k,j)=><div key={j} className="pj-add"><input value={k.text} maxLength={200} onChange={e=>setStep(i,{criteria:s.criteria.map((x,q)=>q===j?{...x,text:e.target.value}:x)})}/><button className="pj-link" disabled={s.criteria.length<=1} onClick={()=>setStep(i,{criteria:s.criteria.filter((_,q)=>q!==j)})}>{t('删')}</button></div>)}{s.criteria.length<5&&<button className="pj-link" onClick={()=>setStep(i,{criteria:[...s.criteria,{id:'',text:''}]})}>{t('+ 标准')}</button>}</div>
     {[0,1,2].map(l=><label key={l} className="pj-field"><span>{t('提示 {n}：{label}',{n:l+1,label:t(HINT_LABELS[l+1])})}</span><textarea rows={l===2?4:2} value={s.hints[l]} maxLength={1500} onChange={e=>{const h=[...s.hints] as [string,string,string];h[l]=e.target.value;setStep(i,{hints:h});}}/></label>)}
     <label className="pj-field"><span>{t('示范（学员不会时能看到的完整例子）')}</span><textarea rows={4} value={s.example} maxLength={2000} onChange={e=>setStep(i,{example:e.target.value})}/></label>
     <div className="pj-field"><span>{t('常见错误 → 你会怎么说')}</span>{s.branches.map((b,j)=><div key={j} className="pj-branch"><input value={b.when} maxLength={200} placeholder={t('如果学员……')} onChange={e=>setStep(i,{branches:s.branches.map((x,q)=>q===j?{...x,when:e.target.value}:x)})}/><input value={b.say} maxLength={600} placeholder={t('就说……')} onChange={e=>setStep(i,{branches:s.branches.map((x,q)=>q===j?{...x,say:e.target.value}:x)})}/><button className="pj-link" onClick={()=>setStep(i,{branches:s.branches.filter((_,q)=>q!==j)})}>{t('删')}</button></div>)}{s.branches.length<6&&<button className="pj-link" onClick={()=>setStep(i,{branches:[...s.branches,{id:'',when:'',say:''}]})}>{t('+ 常见错误')}</button>}</div>
     {s.sourceRefs.length>0&&<div className="pj-field"><span>{t('依据（来自你的资料）')}</span><ul className="pj-ev">{s.sourceRefs.map((r,k)=><li key={k}>“{r.quote}” <small className="pj-muted">——{book(srcTitle(r.sourceId))}</small></li>)}</ul></div>}
    </div>}
   </li>)}</ol>
   {c.steps.length<8&&<button className="pj-btn" onClick={()=>{setC({...c,steps:[...c.steps,blankStep()]});setOpen(c.steps.length);}}>{t('+ 加一步')}</button>}
   <h4>{t('独立新题')} <small className="pj-muted">{t('学完后不给提示做的一道新题')}</small></h4>
   <label className="pj-field"><span>{t('题目')}</span><textarea rows={2} value={c.transfer?.task??''} maxLength={1200} onChange={e=>setC({...c,transfer:{task:e.target.value,criteria:c.transfer?.criteria??[{id:'',text:''}]}})}/></label>
   {c.transfer&&<div className="pj-field"><span>{t('标准')}</span>{c.transfer.criteria.map((k,j)=><div key={j} className="pj-add"><input value={k.text} maxLength={200} onChange={e=>setC({...c,transfer:{...c.transfer!,criteria:c.transfer!.criteria.map((x,q)=>q===j?{...x,text:e.target.value}:x)}})}/><button className="pj-link" disabled={c.transfer!.criteria.length<=1} onClick={()=>setC({...c,transfer:{...c.transfer!,criteria:c.transfer!.criteria.filter((_,q)=>q!==j)}})}>{t('删')}</button></div>)}{c.transfer.criteria.length<5&&<button className="pj-link" onClick={()=>setC({...c,transfer:{...c.transfer!,criteria:[...c.transfer!.criteria,{id:'',text:''}]}})}>{t('+ 标准')}</button>}</div>}
   <label className="pj-field"><span>{t('不适用的情况（每行一条）')}</span><textarea rows={2} value={c.limits.join('\n')} onChange={e=>setC({...c,limits:lines(e.target.value).slice(0,6)})}/></label>
   <div className="pj-row"><button className="pj-btn primary" disabled={busy||!dirty} onClick={()=>void save()}>{t('保存草稿')}</button></div>
  </section>
 </>;
}

function TestRun({m,P,world,request,busy}:{m:TeachMethod;P:PM;world:StudioWorld;request:Request;busy:boolean}){
 const [persona,setPersona]=useState<'new'|'misconception'|'skilled'>('misconception'),[err,setErr]=useState('');
 const sims=[...m.simulations].reverse();
 const stepName=(sid:string|null)=>{const i=m.content.steps.findIndex(s=>s.id===sid);return i<0?t('整体'):t('第 {n} 步「{title}」',{n:i+1,title:tx(m.content.steps[i].title)});};
 const issueLine=(sid:string|null,text:string)=>{const i=m.content.steps.findIndex(s=>s.id===sid);return i<0?t('整体：{text}',{text}):t('第 {n} 步「{title}」：{text}',{n:i+1,title:tx(m.content.steps[i].title),text});};
 const walk=async()=>{setErr('');try{const v=await request(`/api/teach/methods/${m.id}/preview`,{generation:world.generation,operationId:opId(),baseVersion:m.version});location.hash='#/coach/'+v.coaching.id;}catch(e:any){setErr(e.message);}};
 return <>
  <section className="pj-card"><h3>{t('亲自走一遍')} <small className="pj-muted">{t('你以学员身份用当前草稿练；这是预览，不算发布，也不计入学员数据')}</small></h3>
   <button className="pj-btn primary" disabled={busy||!m.content.steps.length} onClick={()=>void walk()}>{t('以学员身份试走草稿')}</button>{err&&<p className="pj-error">{err}</p>}</section>
  <section className="pj-card"><h3>{t('模拟试教')} <small className="pj-muted">{t('AI 扮演一类学员走一遍，帮你找方法本身的漏洞；这是模拟，不代表真实学员的表现')}</small></h3>
   <div className="pj-row"><label className="pj-inline">{t('学员类型')} <select value={persona} onChange={e=>setPersona(e.target.value as any)}>{Object.entries(PERSONAS).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select></label>
    <button className="pj-btn" disabled={busy||!m.content.steps.length} onClick={()=>void P.act('/simulate',{persona},t('正在模拟一位学员走一遍'),t('模拟完成。看看它在哪里卡住、你的方法有没有对应的说法。'))}>{t('开始模拟')}</button></div>
   {!sims.length?<Empty>{t('还没有模拟记录。')}</Empty>:sims.map(s=>{const steps=new Set(s.turns.map(x=>x.stepId));const allBranches=m.content.steps.reduce((n,x)=>n+x.branches.length,0);const hit=new Set(s.turns.map(x=>x.branchId).filter(Boolean)).size;
    return <details key={s.id} className="pj-sim" open={s===sims[0]}><summary><strong>{t(PERSONAS[s.persona])}</strong> <small className="pj-muted">{fmtDate(s.at,true)} · {t('走到 {done}/{total} 步',{done:steps.size,total:m.content.steps.length})} · {t('命中常见错误 {hit}/{total}',{hit,total:allBranches})} · {t('发现 {n} 个问题',{n:s.issues.length})}{s.draftVersion!==m.version?' · '+t('基于较早的草稿'):''}</small></summary>
     {s.issues.length>0&&<ul className="pj-issues">{s.issues.map((x,i)=><li key={i}><span className="pj-tag">{t(ISSUE_KINDS[x.kind])}</span> {issueLine(x.stepId,x.text)}</li>)}</ul>}
     <ol className="pj-turns">{s.turns.map((turn,i)=><li key={i}><p className="pj-small pj-muted">{stepName(turn.stepId)} · {turn.hintLevel?t(HINT_LABELS[turn.hintLevel as 1|2|3]):t('没用提示')}{turn.branchId?' · '+t('命中常见错误'):''} · {turn.passed?t('通过'):t('没通过')}</p><p><b>{t('学员：')}</b>{tx(turn.learner)}</p><p><b>{t('方法：')}</b>{tx(turn.response)}</p></li>)}</ol>
    </details>;})}
  </section>
 </>;
}

function Publish({m,P,world,request,busy}:{m:TeachMethod;P:PM;world:StudioWorld;request:Request;busy:boolean}){
 const problems=useMemo(()=>publishProblems(m.content),[m.content]);const [note,setNote]=useState(''),[err,setErr]=useState('');
 const last=m.versions.at(-1);
 const learn=async(versionId:string)=>{setErr('');try{const v=await request('/api/coachings/from-method',{generation:world.generation,operationId:opId(),versionId});location.hash='#/coach/'+v.coaching.id;}catch(e:any){setErr(e.message);}};
 // the server writes the file's headings in the page's language (sent with every request)
 const exportSkill=async(versionId:string)=>{setErr('');try{const v=await request(`/api/teach/versions/${versionId}/skill`);const url=URL.createObjectURL(new Blob([v.markdown],{type:'text/markdown'}));const a=document.createElement('a');a.href=url;a.download=`${v.folder}-SKILL.md`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}catch(e:any){setErr(e.message);}};
 return <>
  <section className="pj-card"><h3>{t('发布新版本')}</h3>
   {problems.length?<div className="pj-warn"><p>{t('还不能发布：')}</p><ul>{problems.map((p,i)=><li key={i}>{tx(p)}</li>)}</ul><a href={`#/teach/${m.id}/edit`}>{t('去编辑 →')}</a></div>:<p className="pj-info">{t('草稿完整，可以发布。发布后这一版就固定了；之后再改草稿，不会影响已经在学这一版的人。')}</p>}
   <fieldset className="pj-aud"><legend>{t('给谁')}</legend>
    <label><input type="radio" checked readOnly/> {t(AUDIENCES.owner)}</label>
    <p className="pj-muted pj-small">{t('开放给其他学员（链接或名单）需要你另外明确同意开放访问：现在整个{brand}只对你本人开放，这里不会替你打开。',{brand:PRODUCT_NAME})}</p></fieldset>
   <input className="pj-input" value={note} maxLength={300} onChange={e=>setNote(e.target.value)} placeholder={t('这一版改了什么（可不填）')}/>
   <button className="pj-btn primary" disabled={busy||problems.length>0} onClick={async()=>{const v=await P.act('/publish',{audience:'owner',note:note.trim()},t('正在发布'),t('已发布 v{n}。',{n:(last?.number??0)+1}));if(v)setNote('');}}>{t('发布 v{n}',{n:(last?.number??0)+1})}</button>
  </section>
  <section className="pj-card"><h3>{t('已发布的版本')}</h3>{err&&<p className="pj-error">{err}</p>}
   {m.versions.length?<ul className="pj-plist">{[...m.versions].reverse().map(v=><li key={v.id}><div className="pj-row pj-spread"><span><strong>v{v.number}</strong> <small className="pj-muted">{fmtDate(v.publishedAt,true)} · {t(AUDIENCES[v.audience])} · {t('指纹 {hash}',{hash:v.hash.slice(0,10)})}</small>{v.note&&<><br/><small>{v.note}</small></>}</span>
    <span className="pj-row"><button className="pj-btn" onClick={()=>void learn(v.id)}>{t('以学员身份学这一版')}</button><button className="pj-btn quiet" onClick={()=>void exportSkill(v.id)}>{t('导出 SKILL.md')}</button></span></div></li>)}</ul>:<Empty>{t('还没有发布过。')}</Empty>}
   <p className="pj-muted pj-small">{t('SKILL.md 是这套方法的文字说明，可以带到支持 Agent Skills 的工具里用；它本身不授予任何工具权限。')}</p>
  </section>
 </>;
}

function Learners({m,request}:{m:TeachMethod;request:Request}){
 const [data,setData]=useState<{stats:VersionStats[];previews:number}|null>(null),[err,setErr]=useState('');
 useEffect(()=>{(async()=>{try{setData(await request(`/api/teach/methods/${m.id}/stats`));}catch(e:any){setErr(e.message);}})();},[m.id,m.version,request]);
 if(err)return <p className="pj-error">{err}</p>;if(!data)return <Empty>{t('正在汇总…')}</Empty>;
 if(!data.stats.length)return <section className="pj-card"><Empty>{t('还没有发布版本，也就还没有学员。')}</Empty></section>;
 return <>{[...data.stats].reverse().map(v=><section key={v.versionId} className="pj-card"><h3>v{v.number} <small className="pj-muted">{t('{n} 位学员 · 学完 {finished} · 独立新题通过 {transfer}',{n:v.learners,finished:v.finished,transfer:v.transferPassed})}</small></h3>
  {v.learners===0?<Empty>{t('这一版还没有人学。')}</Empty>:<table className="pj-table"><thead><tr><th>{t('步骤')}</th><th>{t('练过')}</th><th>{t('交了')}</th><th>{t('第一次就通过')}</th><th>{t('独立通过')}</th><th>{t('看提示通过')}</th><th>{t('看了示范')}</th><th>{t('最常没达到的标准')}</th><th>{t('命中的常见错误')}</th></tr></thead>
   <tbody>{v.steps.map((s,i)=><tr key={s.stepId}><td>{i+1}. {tx(s.title)}</td><td>{s.learners}</td><td>{s.attempts}</td><td>{s.firstTryPass}</td><td>{s.passedIndependent}</td><td>{s.passedWithHelp}</td><td>{s.demoViews}</td><td>{counted(s.unmet.slice(0,2).map(u=>({label:u.text,count:u.count})))||'—'}</td><td>{counted(s.branches.slice(0,2).map(b=>({label:b.when,count:b.count})))||'—'}</td></tr>)}</tbody></table>}
  {v.shared.length>0&&<><h4>{t('学员告诉你的')}</h4><ul>{v.shared.map((x,i)=><li key={i}>{said(tx(x.stepTitle),x.note)} <small className="pj-muted">{fmtDate(x.at,true)}</small></li>)}</ul></>}
 </section>)}
 <p className="pj-muted pj-small">{t('只显示次数和学员主动发给你的话，看不到学员交的内容。你自己试走的 {n} 次预览不计入。',{n:data.previews})}</p></>;
}
