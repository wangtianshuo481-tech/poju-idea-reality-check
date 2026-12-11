'use client';
// 处境与路径: understand the situation, compare paths, choose, get a deliverable, and revise it from real feedback.
// Every AI step is one explicit button; nothing changes the plan or the artifact until the owner applies it.
import {useState} from 'react';
import type {StudioWorld} from '../lib/studio-types';
import type {TemporaryTask} from '../lib/temporary-task-types';
import {SITUATION_KINDS,SITUATION_LABELS,ORIGIN_LABELS,PATH_KIND_LABELS,DELIVERABLE_KINDS,DELIVERABLE_LABELS,FEEDBACK_LABELS,type TaskNavigator,type NavigatorFeedback,type SituationItem} from '../lib/task-navigator-types';
import './task-navigator.css';

type Request=(path:string,body?:unknown,method?:string)=>Promise<any>;
const id=()=>crypto.randomUUID();
const STATUS:Record<string,string>={revised:'已按新情况修改',withdrawn:'不再成立'};

function Item({item}:{item:SituationItem}){
 const [open,setOpen]=useState(false);
 return <li className={'nav-item nav-'+item.status}>
  <span className="nav-text">{item.text}</span>
  <span className={'nav-origin nav-origin-'+item.origin}>{ORIGIN_LABELS[item.origin]}</span>
  {item.status!=='current'&&<span className="nav-status">{STATUS[item.status]}</span>}
  {item.quote&&<q className="nav-quote" title={item.quote.sourceTitle}>{item.quote.text}<small> — {item.quote.sourceTitle}</small></q>}
  {item.note&&<small className="nav-note">{item.note}</small>}
  {item.history.length>0&&<button type="button" className="nav-link" onClick={()=>setOpen(!open)}>{open?'收起':'查看'}原来的说法</button>}
  {open&&<ol className="nav-history">{item.history.map((h,i)=><li key={i}><s>{h.text}</s></li>)}</ol>}
 </li>;
}

type Excluded={items:string[];paths:string[];sections:string[]};
const NONE:Excluded={items:[],paths:[],sections:[]};
function Pick({on,toggle}:{on:boolean;toggle:()=>void}){return <input type="checkbox" className="nav-pick" checked={on} onChange={toggle} aria-label={on?'采用这一条（点一下取消）':'不采用这一条（点一下恢复）'}/>;}
function Proposal({nav,f,ex,toggle,merge,toggleMerge}:{nav:TaskNavigator;f:NavigatorFeedback;ex:Excluded;toggle:(k:keyof Excluded,ref:string)=>void;merge:string[];toggleMerge:(ref:string)=>void}){
 const p=f.proposal!;const text=(ref:string)=>nav.items.find(i=>i.ref===ref)?.text??ref;const path=(ref:string)=>nav.paths.find(x=>x.ref===ref)?.title??ref;
 return <div className="nav-proposal">
  <p className="nav-explain">{p.explanation}</p>
  {p.kept.length>0&&<><h5>仍然成立</h5><ul>{p.kept.map((k,i)=><li key={i}>{k}</li>)}</ul></>}
  <p className="nav-hint">每条修改前都有勾选框；取消勾选的修改不会采用。</p>
  {p.items.length>0&&<><h5>需要改变的判断</h5><ul>{p.items.map(x=><li key={x.ref} className={ex.items.includes(x.ref)?'nav-off':''}><Pick on={!ex.items.includes(x.ref)} toggle={()=>toggle('items',x.ref)}/>{x.action==='add'?<><b>新增{SITUATION_LABELS[x.kind]}：</b>{x.after}{x.quote&&<q className="nav-quote">{x.quote.text}<small> — {x.quote.sourceTitle}</small></q>}</>:x.action==='withdraw'?<><b>不再成立：</b><s>{x.before??text(x.ref)}</s></>:<><b>修改：</b><s>{x.before}</s> → {x.after}</>}<small className="nav-reason">理由：{x.reason}</small></li>)}</ul></>}
  {p.paths.filter(x=>x.action!=='keep').length>0&&<><h5>受影响的路径</h5><ul>{p.paths.filter(x=>x.action!=='keep').map(x=><li key={x.ref} className={ex.paths.includes(x.ref)?'nav-off':''}><Pick on={!ex.paths.includes(x.ref)} toggle={()=>toggle('paths',x.ref)}/><b>{x.action==='withdraw'?'不再可行：':'调整：'}</b>{path(x.ref)}{x.after&&<span> → {x.after.summary}（代价：{x.after.cost}）</span>}<small className="nav-reason">理由：{x.reason}</small></li>)}</ul></>}
  {p.sections.length>0&&<><h5>成果里要改的段落</h5>{p.sections.map(s=><div key={s.ref} className={'nav-section nav-section-'+s.action+(ex.sections.includes(s.ref)?' nav-off':'')}>{s.action==='revise'&&<Pick on={!ex.sections.includes(s.ref)} toggle={()=>toggle('sections',s.ref)}/>}<b>{s.title}</b>{s.action==='blocked'?<span className="nav-status">不会自动改</span>:<span className="nav-status">将修改</span>}<small className="nav-reason">{s.reason}</small><div className="nav-diff"><div><small>现在</small><pre>{s.before}</pre></div><div><small>{s.action==='blocked'?'AI建议（供你手动参考）':'修改后'}</small><pre>{s.after}</pre></div></div>{s.ownerLines.length>0&&<small className="nav-owner">你亲手写的句子：{s.ownerLines.join(' / ')}{s.action==='revise'?'（已原样保留）':''}</small>}{s.action==='blocked'&&s.after&&<label className="nav-merge"><input type="checkbox" checked={merge.includes(s.ref)} onChange={()=>toggleMerge(s.ref)}/> 采用改写，并把我写的句子原样保留在这一节{merge.includes(s.ref)?'（你写的句子会接在改写后面）':''}</label>}</div>)}</>}
  {p.ownerConflicts&&p.ownerConflicts.length>0&&<div className="nav-conflicts"><h5>你亲手写的句子可能与新情况不一致</h5><p className="nav-hint">系统不会改你写的句子；采用后它们仍在原处，请你决定是否修改。</p><ul>{p.ownerConflicts.map((c,i)=><li key={i}><q className="nav-quote">{c.line}</q><small className="nav-reason">{c.reason}</small></li>)}</ul></div>}
  {!p.sections.length&&nav.deliverable&&<p className="nav-hint">成果不需要修改。</p>}
 </div>;
}

export function TaskNavigatorPanel({world,task,request,onAccept,onOpenArtifact,disabled}:{world:StudioWorld;task:TemporaryTask;request:Request;onAccept:(t:TemporaryTask)=>Promise<void>|void;onOpenArtifact:(artifactId:string,messageId:string)=>void;disabled:boolean}){
 const nav=task.navigator,[busy,setBusy]=useState(''),[error,setError]=useState(''),[kind,setKind]=useState<typeof DELIVERABLE_KINDS[number]>('plan'),[extra,setExtra]=useState(''),[fbKind,setFbKind]=useState<'reply'|'constraint'|'counter'>('reply'),[fbText,setFbText]=useState(''),[answers,setAnswers]=useState<Record<string,string>>({}),[ex,setEx]=useState<Excluded>(NONE),[merge,setMerge]=useState<string[]>([]);
 const toggleMerge=(ref:string)=>setMerge(old=>old.includes(ref)?old.filter(x=>x!==ref):[...old,ref]);
 const toggle=(k:keyof Excluded,ref:string)=>setEx(old=>({...old,[k]:old[k].includes(ref)?old[k].filter(x=>x!==ref):[...old[k],ref]}));
 const lastUser=[...task.messages].reverse().find(m=>m.role==='user')?.text??task.draft;
 const [ask,setAsk]=useState(nav?.request??lastUser??'');
 const running=nav?.runs.find(r=>r.status==='planning'),lastRun=nav?.runs.at(-1);
 const off=disabled||!!busy||!!running||task.run?.status==='planning';
 const call=async(label:string,path:string,body:Record<string,unknown>)=>{setBusy(label);setError('');try{const r=await request(`/api/temporary-tasks/${task.id}/navigator/${path}`,{generation:world.generation,operationId:id(),baseVersion:task.version,...body});await onAccept(r.task);return r.task as TemporaryTask;}catch(e){setError((e as Error).message);try{const r=await request(`/api/temporary-tasks/${task.id}`);await onAccept(r.task);}catch{}}finally{setBusy('');}};
 const pending=nav?.feedback.find(f=>f.status==='proposed');
 const deliverable=nav?.deliverable;
 const deliverMessage=deliverable?task.messages.find(m=>m.role==='assistant'&&task.messages.some(u=>u.role==='user'&&u.runId===m.runId)&&nav!.runs.some(r=>r.id===m.runId&&r.kind==='deliver')):undefined;
 const itemText=(ref:string)=>nav?.items.find(i=>i.ref===ref)?.text??ref;
 const aiOff=!world.ai.configured;
 return <section className="task-navigator" aria-label="处境与路径">
  <header><h3>处境与路径</h3><p>把你的问题和已选资料整理成：已知事实、限制、待核信息和卡点假设，再比较几条有区别的路径。选择后生成可直接用的成果；带回新情况时，只修改受影响的部分。每一步都由你决定。</p></header>
  {aiOff&&<p className="nav-hint">AI尚未连接；可以先写下问题和选资料。</p>}
  {error&&<p className="temporary-error" role="alert">{error}</p>}
  {busy&&<p className="temporary-info" role="status">{busy}…（会调用一次AI，结果核对后才保存）</p>}
  {lastRun?.status==='failed'&&!busy&&<p className="temporary-error" role="status">上一次{lastRun.kind==='analyze'?'整理':lastRun.kind==='deliver'?'生成成果':'影响分析'}没有完成：{lastRun.error?.message}（原输入已保留）</p>}

  <div className="nav-step">
   <label htmlFor="nav-ask">要整理的问题</label>
   <textarea id="nav-ask" value={ask} maxLength={2000} onChange={e=>setAsk(e.target.value)} placeholder="例如：我在考虑今年申请还是先工作，还没决定。"/>
   <p className="nav-hint">{(task.materials??[]).filter(m=>m.selected).length?`会一起读取已选资料：${(task.materials??[]).filter(m=>m.selected).map(m=>m.title).join('、')}`:'还没有选资料；可以在下方“资料”里添加并选择。'}{task.method?' 会按所选方法比较。':''}</p>
   <div className="nav-actions"><button type="button" disabled={off||aiOff||!ask.trim()} onClick={()=>void call('正在整理处境与路径','analyze',{request:ask.trim()})}>{nav?.items.length?'按最新情况重新整理':'整理处境与路径'}</button>
   {!deliverable&&<button type="button" className="nav-secondary" disabled={off||aiOff} onClick={()=>void call('正在直接生成成果','deliver',{kind,...extra.trim()?{request:extra.trim()}:{}})}>不比较，直接交付</button>}</div>
  </div>

  {nav&&nav.items.length>0&&<>
   {nav.method&&<div className="nav-method"><h4>所用方法：{nav.method.label}</h4><p><b>为什么用它：</b>{nav.method.why}</p><p><b>它帮了哪里：</b></p><ul>{nav.method.contributions.map((x,i)=><li key={i}><b>{x.part}</b>：{x.effect}</li>)}</ul></div>}
   <div className="nav-grid">{SITUATION_KINDS.map(k=>{const list=nav.items.filter(i=>i.kind===k);return <div key={k} className={'nav-col nav-col-'+k}><h4>{SITUATION_LABELS[k]} <small>{list.filter(i=>i.status!=='withdrawn').length}</small></h4>{list.length?<ul>{list.map(i=><Item key={i.ref} item={i}/>)}</ul>:<p className="nav-hint">暂无</p>}</div>;})}</div>
   {nav.questions.length>0&&<div className="nav-questions"><h4>只问影响下一步的问题 <small>可以不回答，直接比较路径</small></h4><ul>{nav.questions.map(q=><li key={q.ref}><b>{q.text}</b><small>为什么问：{q.why}</small>{q.answeredBy?<span className="nav-status">已回答：{nav.feedback.find(f=>f.id===q.answeredBy)?.text}</span>:<form onSubmit={e=>{e.preventDefault();const a=(answers[q.ref]??'').trim();if(a)void call('正在核对这个回答的影响','feedback',{kind:'answer',text:a,questionRef:q.ref}).then(t=>{if(t)setAnswers({...answers,[q.ref]:''});});}}><input value={answers[q.ref]??''} maxLength={2000} onChange={e=>setAnswers({...answers,[q.ref]:e.target.value})} placeholder="你的回答"/><button type="submit" disabled={off||aiOff||!!pending||!(answers[q.ref]??'').trim()}>回答</button></form>}</li>)}</ul></div>}
   <div className="nav-paths"><h4>值得考虑的路径</h4>{nav.paths.map(p=><article key={p.ref} className={'nav-path nav-'+p.status+(nav.choice?.pathRef===p.ref?' nav-chosen':'')}>
    <header><span className={'nav-kind nav-kind-'+p.kind}>{PATH_KIND_LABELS[p.kind]}</span><b>{p.title}</b>{p.status!=='current'&&<span className="nav-status">{STATUS[p.status]}</span>}{nav.choice?.pathRef===p.ref&&<span className="nav-status">你的选择</span>}</header>
    <p>{p.summary}</p>
    <dl><dt>依据</dt><dd>{p.basis.length?p.basis.map(b=>itemText(b)).join('；'):'未列出'}</dd><dt>代价</dt><dd>{p.cost}</dd><dt>前提</dt><dd>{p.prerequisites}</dd><dt>不确定</dt><dd>{p.uncertainty}</dd>{p.methodUse&&<><dt>方法体现</dt><dd>{p.methodUse}</dd></>}{p.note&&<><dt>变化原因</dt><dd>{p.note}</dd></>}</dl>
    {p.status!=='withdrawn'&&<button type="button" disabled={off||nav.choice?.pathRef===p.ref} onClick={()=>void call('正在记录你的选择','choose',{decision:p.kind==='path'?'path':p.kind,pathRef:p.ref})}>{p.kind==='path'?'选这条':`选择${PATH_KIND_LABELS[p.kind]}`}</button>}
   </article>)}
    <div className="nav-actions nav-standing"><span>也可以：</span>{(['defer','simplify','drop'] as const).map(d=><button key={d} type="button" className="nav-secondary" disabled={off||nav.choice?.decision===d&&!nav.choice.pathRef} onClick={()=>void call('正在记录你的决定','choose',{decision:d,pathRef:null})}>{PATH_KIND_LABELS[d]}</button>)}</div>
    {nav.choice?.pathRef&&nav.paths.find(p=>p.ref===nav.choice!.pathRef)?.status==='withdrawn'&&<p className="temporary-error" role="status">你选的路径已因新情况不再成立；可以从仍可行的路径里重新选择。成果已按反馈修订，不会因此丢失。</p>}
    {nav.choice&&<p className="nav-choice">你的选择：{nav.choice.pathRef?nav.paths.find(p=>p.ref===nav.choice!.pathRef)?.title:nav.choice.decision==='direct'?'直接交付':PATH_KIND_LABELS[nav.choice.decision as 'defer']}</p>}
   </div>
  </>}

  {(nav?.choice||nav?.items.length)&&!deliverable&&<div className="nav-step"><h4>把选择变成成果</h4><div className="nav-actions"><label>成果类型 <select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{DELIVERABLE_KINDS.map(k=><option key={k} value={k}>{DELIVERABLE_LABELS[k]}</option>)}</select></label><input value={extra} maxLength={1000} onChange={e=>setExtra(e.target.value)} placeholder="补充要求（可不填）"/><button type="button" disabled={off||aiOff} onClick={()=>void call('正在生成成果','deliver',{kind,...extra.trim()?{request:extra.trim()}:{}})}>生成{DELIVERABLE_LABELS[kind]}</button></div>{!nav?.choice&&<p className="nav-hint">还没选路径也可以生成，会按你的问题直接交付。</p>}</div>}

  {deliverable&&<div className="nav-step"><h4>成果：{DELIVERABLE_LABELS[deliverable.kind]}</h4><p className="nav-hint">成果放在下方的成果区，可以直接编辑、下载或继续修改；分节：{deliverable.sections.map(s=>s.title).join('、')}。</p><button type="button" onClick={()=>deliverMessage&&onOpenArtifact(deliverable.artifactId,deliverMessage.id)} disabled={!deliverMessage}>打开成果</button></div>}

  {nav&&(nav.items.length>0||deliverable)&&<div className="nav-step nav-feedback">
   <h4>带回新情况</h4><p className="nav-hint">收到回复、出现新限制或发现与判断不符时，在这里说明。会先列出哪些判断要改、哪些仍成立、成果里哪些段落要改；你确认后才修改。你亲手写的句子不会被改掉。</p>
   {pending?<><h5>待你决定：{FEEDBACK_LABELS[pending.kind]} — {pending.text}</h5><Proposal nav={nav} f={pending} ex={ex} toggle={toggle} merge={merge} toggleMerge={toggleMerge}/><div className="nav-actions"><button type="button" disabled={off} onClick={()=>void call('正在采用修改',`feedback/${pending.id}/apply`,{...ex.items.length||ex.paths.length||ex.sections.length?{exclude:ex}:{},...merge.length?{merge}:{}}).then(t=>{if(t){setEx(NONE);setMerge([]);}const f=t?.navigator?.feedback.find(x=>x.id===pending.id);const msg=t?.messages.find(m=>m.role==='assistant'&&t.navigator!.runs.some(r=>r.id===m.runId&&r.kind==='deliver'));if(f?.appliedRevisionId&&t?.navigator?.deliverable&&msg)onOpenArtifact(t.navigator.deliverable.artifactId,msg.id);})}>采用这些修改</button><button type="button" className="nav-secondary" disabled={off} onClick={()=>void call('正在记录','feedback/'+pending.id+'/decline',{}).then(t=>{if(t){setEx(NONE);setMerge([]);}})}>不采用</button></div></>:
   <form onSubmit={e=>{e.preventDefault();if(fbText.trim())void call('正在分析新情况的影响','feedback',{kind:fbKind,text:fbText.trim()}).then(t=>{if(t)setFbText('');});}}><div className="nav-actions"><label>类型 <select value={fbKind} onChange={e=>setFbKind(e.target.value as typeof fbKind)}>{(['reply','constraint','counter'] as const).map(k=><option key={k} value={k}>{FEEDBACK_LABELS[k]}</option>)}</select></label></div><textarea value={fbText} maxLength={2000} onChange={e=>setFbText(e.target.value)} placeholder="例如：推荐老师回复说今年无法写推荐信。"/><button type="submit" disabled={off||aiOff||!fbText.trim()}>分析影响</button></form>}
   {nav.feedback.filter(f=>f.status!=='proposed').length>0&&<details className="nav-log"><summary>反馈记录（{nav.feedback.filter(f=>f.status!=='proposed').length}）</summary><ol>{nav.feedback.filter(f=>f.status!=='proposed').map(f=><li key={f.id}>{FEEDBACK_LABELS[f.kind]}：{f.text} · {f.status==='applied'?'已采用'+(f.excluded?'（部分）':'')+(f.appliedRevisionId?'，成果生成新版本':''):f.status==='declined'?'未采用':f.status==='failed'?'分析未完成：'+(f.error?.message??''):'处理中'}</li>)}</ol></details>}
  </div>}
  {nav&&nav.runs.some(r=>r.usage)&&<details className="temporary-usage"><summary>处境与路径的请求与用量</summary><ol>{nav.runs.map(r=><li key={r.id}>{r.kind==='analyze'?'整理':r.kind==='deliver'?'生成成果':'影响分析'} · {r.status==='planning'?'处理中':r.status==='completed'?'已完成':'未完成'} · {r.usage?`共 ${r.usage.totalTokens} token`:'用量未知'}</li>)}</ol></details>}
 </section>;
}
