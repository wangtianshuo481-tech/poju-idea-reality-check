'use client';
// 分身指导 pages (product B, 2026-11-11): #/coach (list, new, published methods to learn) and #/coach/:id (one guidance).
// Start point (with what was read) → one step at a time: the pass standard, hints on request (a demonstration is always
// available), hand in, criterion-by-criterion feedback with its basis → a new task without hints → a later check.
// Interface text goes through t(); text the server wrote (rule messages, an ungraded attempt's note, default step titles)
// through tx(). The learner's own words, the author's method and AI feedback are shown as they are.
import {useEffect,useState} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {opId,when,type Request} from './poju-api';
import {useProductDoc,SourcesInput,toSourceInput,Reading,RunState,Empty,type SourceDraft} from './poju-product-kit';
import {t,tx,fmtDate,currentLang} from './poju-i18n';
import {HINT_LABELS,MODES,LEVELS,STEP_STATUS,progressOf,suggestedHint,allStepsPassed,summary,type Coaching,type Attempt,type CoachStep,type CheckTask} from '../../lib/coach-types';

const RUN_LABEL={plan:'AI 正在设计这次指导',grade:'正在按标准逐条看你交的内容'};
const runLabel=()=>({plan:t(RUN_LABEL.plan),grade:t(RUN_LABEL.grade)});
/** A title in the language's usual marks: 《…》, "…", 『…』. */
const book=(s:string)=>currentLang()==='en'?`"${s}"`:currentLang()==='ja'?`『${s}』`:`《${s}》`;
const VERDICT={pending:'正在看',pass:'通过',revise:'还要改',unscored:'没有评上'} as const;

export function CoachList({world,request}:{world:StudioWorld;request:Request}){
 const [list,setList]=useState<any[]|null>(null),[lib,setLib]=useState<any[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[archived,setArchived]=useState(false);
 const [goal,setGoal]=useState(''),[mode,setMode]=useState<'do'|'learn'>('learn'),[level,setLevel]=useState<'new'|'some'|'good'>('some'),[selfId,setSelfId]=useState(''),[sources,setSources]=useState<SourceDraft[]>([]);
 useEffect(()=>{(async()=>{try{const [v,l]=await Promise.all([request('/api/coachings'),request('/api/teach/library')]);if(v.ownerKey!==world.ownerKey)throw Error(t('账户已改变，请刷新。'));setList(v.coachings);setLib(l.versions??[]);}catch(e:any){setError(e.message);}})();},[request,world.ownerKey]);
 const create=async()=>{setBusy(true);setError('');try{const v=await request('/api/coachings',{generation:world.generation,operationId:opId(),goal:goal.trim(),mode,level,selfId:selfId||null,sources:sources.map(toSourceInput)});location.hash='#/coach/'+v.coaching.id;}catch(e:any){setError(e.message);}finally{setBusy(false);}};
 const learn=async(versionId:string)=>{setBusy(true);setError('');try{const v=await request('/api/coachings/from-method',{generation:world.generation,operationId:opId(),versionId,selfId:selfId||null});location.hash='#/coach/'+v.coaching.id;}catch(e:any){setError(e.message);}finally{setBusy(false);}};
 const shown=(list??[]).filter(c=>archived?c.archived:!c.archived);
 return <div className="pj-page pj-product">
  <header className="pj-product-head"><p className="pj-eyebrow">{t('分身指导')}</p><h1>{t('一步步做成，并且真的学会')}</h1>
   <p className="pj-muted">{t('每一步都有清楚的通过标准。你先自己做；卡住了可以要提示，从一点方向到完整示范都可以。看了提示通过和自己独立通过分开记。最后用一道没见过的新题、隔几天再测一次，确认你能自己做。')}</p></header>
  <section className="pj-card pj-new">
   <h3>{t('新的指导')}</h3>
   <div className="pj-seg" role="radiogroup" aria-label={t('这次想要')}>{(Object.keys(MODES) as ('do'|'learn')[]).map(k=><button key={k} role="radio" aria-checked={mode===k} onClick={()=>setMode(k)}>{t(MODES[k])}</button>)}</div>
   <textarea className="pj-big" rows={3} value={goal} maxLength={600} onChange={e=>setGoal(e.target.value)} placeholder={mode==='do'?t('想做成什么？例如：写好一封申请研究助理的邮件'):t('想学会什么？例如：自己能把一场面试复盘清楚')}/>
   <div className="pj-row"><label className="pj-inline">{t('基础')} <select value={level} onChange={e=>setLevel(e.target.value as any)}>{Object.entries(LEVELS).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select></label>
    {world.selves.length>0&&<label className="pj-inline">{t('由哪个分身带')} <select value={selfId} onChange={e=>setSelfId(e.target.value)}><option value="">{t('不指定')}</option>{world.selves.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}</div>
   <details open={!goal.trim()}><summary>{t('附上资料（可选；只有资料、没写目标也能开始）')}</summary><SourcesInput world={world} value={sources} onChange={setSources}/></details>
   <div className="pj-row"><button className="pj-btn primary" disabled={busy||(!goal.trim()&&!sources.length)} onClick={()=>void create()}>{busy?t('正在建立…'):t('开始')}</button><span className="pj-muted">{t('建立不调用 AI；下一步由你点「设计步骤」。')}</span></div>
   {error&&<p className="pj-error">{error}</p>}
  </section>
  {lib.length>0&&<section className="pj-card"><h3>{t('用教学制作台发布的方法来学')} <small className="pj-muted">{t('步骤和标准由作者写定，固定在发布的版本上')}</small></h3>
   <ul className="pj-plist">{lib.map(v=><li key={v.methodId}><div className="pj-row pj-spread"><span><strong>{tx(v.title)}</strong> <small className="pj-muted">v{v.latest.number} · {t('{n} 步',{n:v.steps})}{v.learners?' · '+t('适合：{learners}',{learners:v.learners}):''}</small><br/><small className="pj-muted">{v.outcome}</small></span><button className="pj-btn" disabled={busy} onClick={()=>void learn(v.latest.id)}>{t('开始学')}</button></div></li>)}</ul></section>}
  <div className="pj-row pj-list-head"><h2>{archived?t('已归档'):t('我的指导')}</h2><button className="pj-link" onClick={()=>setArchived(v=>!v)}>{archived?t('回到进行中'):t('看已归档')}</button></div>
  {list===null?<Empty>{t('正在载入…')}</Empty>:shown.length?<ul className="pj-plist">{shown.map(c=><li key={c.id}><a href={'#/coach/'+c.id}><strong>{c.goal||t('（还没写目标）')}</strong>
   <span className="pj-muted">{t(MODES[c.mode as 'do'|'learn'])}{c.selfName?' · '+t('「{name}」带',{name:c.selfName}):''}{c.origin.kind==='method'?' · '+t('方法《{title}》v{n}',{title:tx(c.origin.title),n:c.origin.number}):''}{c.running?' · '+t('AI 处理中'):''}</span>
   <small className="pj-muted">{c.planned?t('{n} 步：独立通过 {independent} · 看提示通过 {withHelp} · 未完成 {open}',{n:c.summary.steps,independent:c.summary.independent,withHelp:c.summary.withHelp,open:c.summary.open})+(c.summary.transfer?' · '+(c.summary.transfer==='pass'?t('新题通过'):t('新题未过')):'')+(c.retentionDue?' · '+t('再测 {date}',{date:fmtDate(c.retentionDue,true)}):''):t('还没设计步骤')} · {when(c.updatedAt)}</small></a></li>)}</ul>
   :<Empty>{archived?t('没有归档的指导。'):t('还没有。写一个想做成或想学会的事开始。')}</Empty>}
 </div>;
}

export function CoachView({world,request,id}:{world:StudioWorld;request:Request;id:string}){
 const P=useProductDoc<Coaching>(world,request,'/api/coachings/'+id,'coaching');
 const c=P.doc;const [sel,setSel]=useState<string>('');
 // stay on the step the learner is working on: after a pass, the feedback stays in view until they choose 下一步
 useEffect(()=>{if(!c||sel||!c.steps.length)return;const open=c.steps.find(x=>!progressOf(c,x.id).status.startsWith('passed'))?.id;setSel(open??(allStepsPassed(c)&&c.transfer?'transfer':c.steps[0].id));},[c,sel]);
 if(!c)return <div className="pj-page"><a className="pj-back" href="#/coach">← {t('分身指导')}</a>{P.error?<p className="pj-error">{P.error}</p>:<Empty>{t('正在打开…')}</Empty>}</div>;
 const busy=!!P.busy||!!P.running,sum=summary(c);
 const firstOpen=c.steps.find(s=>!progressOf(c,s.id).status.startsWith('passed'))?.id;
 const done=allStepsPassed(c);
 const current=sel||(firstOpen??(done?(c.transfer?'transfer':c.steps.at(-1)?.id):c.steps[0]?.id)??'');
 const back=c.origin.kind==='preview'?`#/teach/${c.origin.methodId}`:'#/coach';
 const newer=P.extra?.newerVersion;
 return <div className="pj-page pj-product pj-coach">
  <a className="pj-back" href={back}>← {c.origin.kind==='preview'?t('回到教学制作台'):t('分身指导')}</a>
  <header className="pj-product-head"><h1>{c.goal||t('这次指导')}</h1>
   <p className="pj-muted">{t(MODES[c.mode])} · {t('基础：{level}',{level:t(LEVELS[c.level])})}{c.selfName?' · '+t('由「{name}」带你',{name:c.selfName}):''}{c.origin.kind==='method'?' · '+t('用《{title}》v{n}',{title:tx(c.origin.title),n:c.origin.number}):''}</p></header>
  {c.origin.kind==='preview'&&<p className="pj-warn">{t('这是作者试走草稿（预览）：不是发布版本，不计入学员数据。')}</p>}
  {newer&&<p className="pj-warn">{t('作者已发布 v{newer}。你会一直留在 v{current}，进度不受影响；想用新版可以回到列表重新开始。',{newer:newer.number,current:(c.origin as any).number})}</p>}
  <RunState running={P.running} busy={P.busy} error={P.error} note={P.note} label={runLabel()}/>
  {!c.steps.length?<section className="pj-card"><h3>{t('起点')}</h3><Reading sources={c.sources}/><p>{c.goal?t('目标：{goal}',{goal:c.goal}):t('还没写目标：AI 会根据资料推断一个最可能的目标，你可以之后新建一次改掉。')}</p>
   <button className="pj-btn primary" disabled={busy} onClick={()=>void P.act('/plan',{},t('AI 正在设计这次指导'),t('步骤设计好了，从第一步开始。'))}>{t('设计步骤')}</button></section>:<>
  <div className="pj-sum"><span>{t('独立通过')} <b>{sum.independent}</b></span><span>{t('看提示后通过')} <b>{sum.withHelp}</b></span><span>{t('还没通过')} <b>{sum.open}</b></span><span>{t('独立新题')} <b>{sum.transfer==='pass'?t('通过'):sum.transfer==='revise'?t('还没过'):'—'}</b></span>{c.retentionTask&&<span>{t('隔段时间再测')} <b>{sum.retention==='pass'?t('通过'):sum.retention==='revise'?t('还没过'):c.retention?fmtDate(c.retention.dueAt,true):'—'}</b></span>}</div>
  <div className="pj-coach-grid">
   <nav className="pj-steps" aria-label={t('步骤')}>
    {c.start&&<button aria-current={current==='start'} onClick={()=>setSel('start')}><span className="pj-dotst" data-s="start"/>{t('起点')}</button>}
    {c.steps.map((s,i)=>{const p=progressOf(c,s.id);return <button key={s.id} aria-current={current===s.id} onClick={()=>setSel(s.id)}><span className="pj-dotst" data-s={p.status}/>{i+1}. {tx(s.title)}<small>{t(STEP_STATUS[p.status])}</small></button>;})}
    {c.transfer&&<button aria-current={current==='transfer'} disabled={!done} onClick={()=>setSel('transfer')}><span className="pj-dotst" data-s={sum.transfer==='pass'?'passed_independent':'not_started'}/>{t('独立新题')}<small>{done?t('不给提示'):t('先通过每一步')}</small></button>}
    {c.retentionTask&&<button aria-current={current==='retention'} disabled={!done} onClick={()=>setSel('retention')}><span className="pj-dotst" data-s={sum.retention==='pass'?'passed_independent':'not_started'}/>{t('隔段时间再测')}</button>}
   </nav>
   <div className="pj-stage">
    {current==='start'&&c.start&&<section className="pj-card"><h3>{t('起点')}</h3><p>{c.start.summary}</p>
     {c.start.basis.length>0&&<ul className="pj-ev">{c.start.basis.map((b,i)=><li key={i}>“{b.quote}” <small className="pj-muted">——{book(c.sources.find(s=>s.id===b.sourceId)?.title??'')}</small></li>)}</ul>}
     {c.start.assumptions.length>0&&<><h4>{t('做了这些假设')}</h4><ul>{c.start.assumptions.map((a,i)=><li key={i}>{a}</li>)}</ul></>}<Reading sources={c.sources}/></section>}
    {c.steps.map((s,i)=>s.id===current&&<StepPanel key={s.id} c={c} s={s} i={i} P={P} busy={busy} next={()=>setSel(c.steps[i+1]?.id??(c.transfer?'transfer':''))}/>)}
    {current==='transfer'&&c.transfer&&<CheckPanel c={c} P={P} busy={busy} target="transfer" task={c.transfer}/>}
    {current==='retention'&&c.retentionTask&&<CheckPanel c={c} P={P} busy={busy} target="retention" task={c.retentionTask}/>}
   </div>
  </div></>}
  <div className="pj-row pj-foot"><button className="pj-link" disabled={busy} onClick={()=>void P.act('/archive',{archived:!c.archived},t('正在保存'),c.archived?t('已放回进行中。'):t('已归档。'))}>{c.archived?t('放回进行中'):t('归档这次指导')}</button></div>
 </div>;
}
type PC=ReturnType<typeof useProductDoc<Coaching>>;

function StepPanel({c,s,i,P,busy,next}:{c:Coaching;s:CoachStep;i:number;P:PC;busy:boolean;next:()=>void}){
 const p=progressOf(c,s.id),suggest=suggestedHint(c,s.id);
 const [text,setText]=useState('');
 const tries=c.attempts.filter(a=>a.target==='step'&&a.stepId===s.id);
 const passed=p.status.startsWith('passed');
 return <section className="pj-card pj-stepcard">
  <p className="pj-eyebrow">{t('第 {n} 步',{n:i+1})} · {t(STEP_STATUS[p.status])}</p>
  <h2>{tx(s.title)}</h2>
  <p className="pj-task">{s.task}</p>
  {s.product&&<p className="pj-muted">{t('要交出：{product}',{product:s.product})}</p>}
  <div className="pj-criteria"><h4>{t('怎样算通过')}</h4><ul>{s.criteria.map(x=><li key={x.id}>{x.text}</li>)}</ul></div>
  {s.sourceRefs.length>0&&<details><summary className="pj-small">{t('这一步的依据')}</summary><ul className="pj-ev">{s.sourceRefs.map((r,k)=><li key={k}>“{r.quote}”</li>)}</ul></details>}
  {i>0&&!passed&&p.maxHint===0&&suggest===0&&<p className="pj-hintnote">{t('上一步你自己做到了，这一步先不看提示试试。')}</p>}
  <div className="pj-hints">
   {[1,2,3].map(l=>l<=p.maxHint?<div key={l} className="pj-hint" data-level={l}><h4>{t(HINT_LABELS[l])}</h4><p className="pj-pre">{l===3?(s.hints[2]||s.example):s.hints[l-1]}</p>{l===3&&s.example&&s.hints[2]&&<details><summary className="pj-small">{t('另一个示范')}</summary><p className="pj-pre">{s.example}</p></details>}</div>:null)}
   <div className="pj-row">{[1,2,3].filter(l=>l>p.maxHint).map(l=><button key={l} className={'pj-btn'+(l===3?'':' quiet')} disabled={busy} onClick={()=>void P.act('/hint',{stepId:s.id,level:l},t('正在打开提示'))}>{t(HINT_LABELS[l])}</button>)}{p.maxHint>0&&!passed&&<span className="pj-muted pj-small">{t('看过提示，这一步通过会记为“看提示后通过”。')}</span>}</div>
  </div>
  <label className="pj-answer"><span>{t('我的作答')}</span><textarea rows={7} value={text} maxLength={8000} onChange={e=>setText(e.target.value)} placeholder={t('自己先做，写在这里。')}/></label>
  <div className="pj-row"><button className="pj-btn primary" disabled={busy||!text.trim()} onClick={async()=>{const v=await P.act('/attempts',{target:'step',stepId:s.id,text},t('正在按标准逐条看你交的内容'));if(v)setText('');}}>{t('交上去看看')}</button>{passed&&<button className="pj-btn" onClick={next}>{t('下一步 →')}</button>}</div>
  <Attempts c={c} list={tries} criteria={s.criteria} branches={s.branches} P={P} busy={busy}/>
 </section>;
}
function CheckPanel({c,P,busy,target,task}:{c:Coaching;P:PC;busy:boolean;target:'transfer'|'retention';task:CheckTask}){
 const [text,setText]=useState(''),[days,setDays]=useState(3);
 const tries=c.attempts.filter(a=>a.target===target);
 const transferDone=c.attempts.some(a=>a.target==='transfer'&&a.verdict!=='pending');
 const due=c.retention?Date.parse(c.retention.dueAt)<=Date.now():false;
 if(target==='retention'&&(!transferDone||!c.retention||!due))return <section className="pj-card"><h2>{t('隔段时间再测')}</h2>
  <p className="pj-muted">{t('隔开几天再做一道新题，才看得出是不是真的记住了。')}</p>
  {!transferDone?<p>{t('先完成“独立新题”。')}</p>:c.retention?<p>{due?t('已约好：{date} 之后回来做。',{date:fmtDate(c.retention.dueAt,true)}):t('已约好：{date} 之后回来做。现在还没到。',{date:fmtDate(c.retention.dueAt,true)})}</p>:null}
  {transferDone&&<div className="pj-row"><label className="pj-inline">{t('几天后')} <select value={days} onChange={e=>setDays(Number(e.target.value))}>{[1,3,7,14].map(d=><option key={d} value={d}>{t('{n} 天',{n:d})}</option>)}</select></label><button className="pj-btn" disabled={busy} onClick={()=>void P.act('/retention',{days},t('正在保存'),t('已约好 {n} 天后再测。',{n:days}))}>{c.retention?t('改约'):t('约好再测')}</button></div>}
 </section>;
 return <section className="pj-card pj-stepcard">
  <p className="pj-eyebrow">{target==='transfer'?t('独立新题 · 不给提示'):t('隔段时间再测 · 不给提示')}</p>
  <h2>{target==='transfer'?t('换一道没见过的题，自己做'):t('几天后，再做一道')}</h2>
  <p className="pj-task">{task.task}</p>
  <div className="pj-criteria"><h4>{t('怎样算通过')}</h4><ul>{task.criteria.map(x=><li key={x.id}>{x.text}</li>)}</ul></div>
  <label className="pj-answer"><span>{t('我的作答')}</span><textarea rows={7} value={text} maxLength={8000} onChange={e=>setText(e.target.value)}/></label>
  <button className="pj-btn primary" disabled={busy||!text.trim()} onClick={async()=>{const v=await P.act('/attempts',{target,stepId:null,text},t('正在按标准逐条看你交的内容'));if(v)setText('');}}>{t('交上去看看')}</button>
  <Attempts c={c} list={tries} criteria={task.criteria} branches={[]} P={P} busy={busy}/>
 </section>;
}
function Attempts({c,list,criteria,branches,P,busy}:{c:Coaching;list:Attempt[];criteria:{id:string;text:string}[];branches:{id:string;when:string}[];P:PC;busy:boolean}){
 if(!list.length)return null;
 return <div className="pj-attempts"><h4>{t('交过 {n} 次',{n:list.length})}</h4><ol reversed>{[...list].reverse().map(a=><li key={a.id} data-verdict={a.verdict}>
  <p className="pj-small pj-muted">{fmtDate(a.at,true)} · {a.hintLevel?t('看过提示（{hint}）',{hint:t(HINT_LABELS[a.hintLevel as 1|2|3])}):t('没看提示')} · <b>{t(VERDICT[a.verdict])}</b></p>
  <details><summary className="pj-small">{t('我交的内容')}</summary><p className="pj-pre">{a.text}</p></details>
  {a.results.length>0&&<ul className="pj-results">{a.results.map(r=><li key={r.criterionId} className={r.met?'good':'bad'}>{r.met?'✓':'✗'} {criteria.find(x=>x.id===r.criterionId)?.text}{r.note&&<span> —— {r.note}</span>}<small className="pj-muted"> {t('依据：“{cite}”',{cite:r.cite})}</small></li>)}</ul>}
  {a.branchId&&<p className="pj-small pj-muted">{t('这是常见的情况：{when}',{when:branches.find(b=>b.id===a.branchId)?.when??''})}</p>}
  {a.feedback&&<p className="pj-feedback">{tx(a.feedback)}</p>}
  {c.origin.kind==='method'&&<ShareNote c={c} a={a} P={P} busy={busy}/>}
 </li>)}</ol></div>;
}
function ShareNote({c,a,P,busy}:{c:Coaching;a:Attempt;P:PC;busy:boolean}){
 const [open,setOpen]=useState(false),[note,setNote]=useState('');void c;
 if(a.shared)return <p className="pj-small pj-muted">{t('已告诉作者：“{note}”',{note:a.shared.note})} <button className="pj-link" disabled={busy} onClick={()=>void P.act('/share',{attemptId:a.id,note:null},t('正在撤回'),t('已撤回。'))}>{t('撤回')}</button></p>;
 return open?<div className="pj-add"><input value={note} maxLength={500} onChange={e=>setNote(e.target.value)} placeholder={t('卡在哪里？作者只会看到这句话和统计，看不到你交的内容')}/><button className="pj-btn" disabled={busy||!note.trim()} onClick={async()=>{const v=await P.act('/share',{attemptId:a.id,note:note.trim()},t('正在发送'),t('作者能在“学员反馈”里看到这句话。'));if(v)setOpen(false);}}>{t('告诉作者')}</button><button className="pj-btn quiet" onClick={()=>setOpen(false)}>{t('取消')}</button></div>
  :<button className="pj-link pj-small" onClick={()=>setOpen(true)}>{t('告诉作者我卡在这')}</button>;
}
