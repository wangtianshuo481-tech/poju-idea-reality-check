'use client';
import {useEffect,useRef,useState} from 'react';
import {t} from '../poju/poju-i18n';
import {u,useU,newKey,localDraftScope,type UError} from './u-api';
import {useShelfWrite} from './u-shelf-write';
import {ContextArtifactHandoff} from './u-workspace-continuity';
import {ErrorBox,Loading} from './u-kit';
import {lighterContextPlan} from '../../lib/unified/workspace-context';
import {registerNavigationGuard,canNavigateWithinWorkspace as canNavigate} from './u-navigation-guard';
import {CONTEXT_KINDS,ACTION_STATES,contextDraft,contextDraftSchema,contextImpact,type ContextDraft,type WorkspaceContext} from '../../lib/unified/workspace-context';
import './u-workspace-context.css';
const kinds={self_judgment:'个人自述',fact:'事实线索',preference:'个人偏好',constraint:'现实限制',inference:'尚属推断',unknown:'需要核实'} as const;
const states={active:'继续推进',waiting:'等待外部',paused:'暂缓安排',done:'记录完成',cancelled:'取消安排'} as const;
type Saved={thread:string;version:number;context:WorkspaceContext;used?:any;history:any[];more:boolean};
function readDraft(key:string){try{const v=JSON.parse(localStorage.getItem(key)||'null');return v&&Date.now()-v.at<7*86400000&&Number.isInteger(v.version)&&contextDraftSchema.safeParse(v.draft).success?v:null;}catch{return null;}}
export function WorkspaceContextPanel({thread,onSelect,onSaved,onContinue}:{thread:string;onSelect:(id:string)=>void;onSaved:()=>void;onContinue?:()=>void}){
 const [shared,setShared]=useState(false),current=shared?'shared':thread;
 return <section className="wc-panel"><header className="wc-header"><p className="wc-eyebrow">{t('持续推进')}</p><h1>{t('背景与安排')}</h1><p>{t('把现在的情况留下来，事情变化时调整安排，接着已有成果往前走。')}</p></header>
  <div className="wc-scopes" role="group" aria-label={t('背景使用范围')}>{[[false,'当前事项'],[true,'跨事项背景']].map(([v,label])=><button key={String(v)} type="button" aria-pressed={shared===v} onClick={()=>{if(shared!==v&&canLeave())setShared(v as boolean);}}>{t(label as string)}</button>)}</div>
  <ContextEditor key={localDraftScope('context',current)} thread={current} onSaved={onSaved} onContinue={onContinue}/>
  {!shared?<ProjectCreator onSelect={onSelect}/>:null}
 </section>;
}
function canLeave(){return canNavigate();}
export function ContextEditor({thread,onSaved,onContinue}:{thread:string;onSaved:()=>void;onContinue?:()=>void}){
 const q=useU<Saved>('/workspace/context/'+thread),scope=localDraftScope('context-draft',thread),initial=useRef(readDraft(scope));
 const [draft,setDraft]=useState<ContextDraft|null>(initial.current?.draft??null),[version,setVersion]=useState(initial.current?.version??0),[reason,setReason]=useState(initial.current?.reason??''),[dirty,setDirty]=useState(!!initial.current),[preview,setPreview]=useState<any>(null),[previewBusy,setPreviewBusy]=useState(false),[error,setError]=useState<UError|null>(null);
 const write=useShelfWrite('context:'+thread),lock=useRef(false),dirtyRef=useRef(dirty);dirtyRef.current=dirty||write.uncertain;
 const saved=q.data?.thread===thread?q.data:null;
 useEffect(()=>{if(saved&&!draft&&saved.version>=version){setDraft(contextDraft(saved.context));setVersion(saved.version);}},[saved,draft,version]);
 useEffect(()=>registerNavigationGuard(()=>!dirtyRef.current||confirm(t('背景与安排尚未保存，仍要离开吗？'))),[]);
 useEffect(()=>{const f=(e:BeforeUnloadEvent)=>{if(dirtyRef.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',f);return()=>window.removeEventListener('beforeunload',f);},[]);
 const change=(d:ContextDraft,r=reason)=>{setDraft(d);setReason(r);setDirty(true);setPreview(null);try{localStorage.setItem(scope,JSON.stringify({at:Date.now(),draft:d,version,reason:r}));}catch{}};
 const reset=async()=>{if(dirty&&!confirm(t('放弃未保存的修改，重新读取账户内容？')))return;try{localStorage.removeItem(scope);}catch{}q.setData(null);setDraft(null);setDirty(false);setReason('');setPreview(null);await q.reload();};
 const look=async()=>{if(lock.current||!draft||!reason.trim())return;lock.current=true;setPreviewBusy(true);setError(null);try{setPreview(await u('POST','/workspace/context/'+thread+'/preview',{version,draft,reason}));}catch(e){setError(e as UError);}finally{lock.current=false;setPreviewBusy(false);}};
 const apply=async(recover=false)=>{if(!recover&&!preview)return;const result=await write.run(recover?undefined:{method:'POST',path:'/workspace/context/'+thread+'/apply',body:{version,draft,reason,hash:preview.hash}});if(result){try{localStorage.removeItem(scope);}catch{}setDirty(false);dirtyRef.current=false;setVersion(result.version);setDraft(null);setPreview(null);setReason('');await q.reload();onSaved();}};
 if(!saved||!draft)return <><ErrorBox error={q.error} onRetry={q.reload}/>{!q.error?<Loading/>:null}</>;
 const disabled=write.busy||write.uncertain||previewBusy,set=(key:keyof ContextDraft,value:any)=>change({...draft,[key]:value});
 const entry=(i:number,key:string,value:any)=>set('entries',draft.entries.map((e,j)=>i===j?{...e,[key]:value}:e));
 const task=(i:number,key:string,value:any)=>set('tasks',draft.tasks.map((e,j)=>i===j?{...e,[key]:value}:e));
 const now=contextImpact(saved.context,draft,new Date().toISOString().slice(0,10));
 return <div className="wc-editor"><div className="wc-save-line"><span>{dirty?t('本机有未保存修改'):t('账户已保存 · 版本 {n}',{n:version})}</span><button type="button" disabled={disabled} onClick={()=>void reset()}>{t('重新读取')}</button></div>
  {saved.version!==version?<p className="wc-warning" role="status">{t('另一处已更新，请保留输入并重新读取后修改。')}</p>:null}
  {saved.used?<details className="wc-card"><summary>{t('本轮可使用的背景')}</summary>{(['shared','project'] as const).map(area=><section key={area}><h3>{t(area==='shared'?'跨事项背景':'当前事项')}</h3>{saved.used[area]?.map((e:any)=><p key={e.id}><b>{t(kinds[e.kind as keyof typeof kinds])}</b> · {e.text}</p>)}</section>)}</details>:null}
  <fieldset disabled={disabled}>
   <section className="wc-card"><h2>{t(thread==='shared'?'跨事项背景':'这件事要做到什么')}</h2><p>{t(thread==='shared'?'这里只放你明确同意多个事项共用的背景。':'这里的背景和安排只用于当前事项，其他事项分别保存。')}</p>
    {thread!=='shared'?<><label>{t('事项名称')}<input maxLength={160} value={draft.title} onChange={e=>set('title',e.target.value)}/></label><label>{t('现在的目标')}<textarea rows={2} maxLength={1000} value={draft.goal} onChange={e=>set('goal',e.target.value)}/></label><div className="wc-grid"><label>{t('事项状态')}<select value={draft.state} onChange={e=>set('state',e.target.value)}><option value="active">{t('继续推进')}</option><option value="paused">{t('暂缓整个事项')}</option><option value="cancelled">{t('结束这个事项')}</option></select></label><label>{t('每周可用时间（分钟）')}<input type="number" min={0} max={10080} placeholder={t('尚未确定')} value={draft.weeklyMinutes??''} onChange={e=>set('weeklyMinutes',e.target.value===''?null:Number(e.target.value))}/></label></div></>:null}
    <label className="wc-check"><input type="checkbox" checked={draft.allowAI} onChange={e=>set('allowAI',e.target.checked)}/>{t(thread==='shared'?'允许 Agent 使用这些跨事项背景':'允许 Agent 使用此事项的目标与安排')}</label>
    <p className="wc-note">{t('保存和预览不调用 AI。暂停后停止后续处理；已发出的调用仍按实际用量记录。')}</p>
   </section>
   <section className="wc-card"><h2>{t('逐条管理背景')}</h2><p>{t('自述、偏好、限制、推断与待核分别记录；事实线索也不代表平台已核实。')}</p>
    {!draft.entries.length?<p className="wc-empty">{t('只记录对这件事有帮助的信息，不必一开始就把自己想清楚。')}</p>:null}
    {draft.entries.map((e,i)=><div className="wc-entry" key={e.id}><label>{t('信息类型')}<select value={e.kind} onChange={x=>entry(i,'kind',x.target.value)}>{CONTEXT_KINDS.map(k=><option key={k} value={k}>{t(kinds[k])}</option>)}</select></label><label>{t('背景内容')}<textarea rows={2} value={e.text} maxLength={800} onChange={x=>entry(i,'text',x.target.value)}/></label><div className="wc-entry-bottom"><label className="wc-check"><input type="checkbox" checked={e.allowAI} onChange={x=>entry(i,'allowAI',x.target.checked)}/>{t('供 Agent 使用')}</label><button type="button" onClick={()=>set('entries',draft.entries.filter((_,j)=>j!==i))}>{t('撤下这条背景')}</button></div></div>)}
    <button type="button" className="pj-btn" disabled={draft.entries.length>=24} onClick={()=>set('entries',[...draft.entries,{id:newKey(),kind:'self_judgment',text:'',allowAI:false}])}>{t('添加背景')}</button>
    <p className="wc-note">{t('关闭使用或撤下后，后续 AI 不再读取这条记录；旧决定保留在本人历史中，历史不会自动送给 AI。')}</p>
   </section>
   {thread!=='shared'?<section className="wc-card"><h2>{t('自己的下一步安排')}</h2><p>{t('安排可以合并、替换、暂缓或取消。已完成的成果和 Skill 原步骤保留。')}</p><div className="wc-capacity"><b>{t('当前推进：{n} 分钟',{n:now.minutesAfter})}</b><span>{draft.weeklyMinutes===null?t('每周时间待确定'):t('每周可用：{n} 分钟',{n:draft.weeklyMinutes})}</span></div>
    {draft.weeklyMinutes!==null?<button type="button" className="pj-btn" onClick={()=>change(lighterContextPlan(draft),reason||t('可用时间减少，先暂缓较后的安排。'))}>{t('按可用时间生成减负安排')}</button>:null}
    {now.warnings.map(w=><p key={w} className="wc-warning">{t(w)}</p>)}
    {draft.tasks.map((e,i)=><div className="wc-task" key={e.id}><label>{t('安排内容')}<input maxLength={300} value={e.title} onChange={x=>task(i,'title',x.target.value)}/></label><div className="wc-grid"><label>{t('推进状态')}<select value={e.state} onChange={x=>task(i,'state',x.target.value)}>{ACTION_STATES.map(k=><option key={k} value={k}>{t(states[k])}</option>)}</select></label><label>{t('预计所需分钟')}<input type="number" min={0} max={10080} value={e.minutes} onChange={x=>task(i,'minutes',Number(x.target.value))}/></label><label>{t('固定日期')}<input type="date" value={e.deadline} onInput={x=>task(i,'deadline',x.currentTarget.value)} onChange={x=>task(i,'deadline',x.target.value)}/></label><label>{t('前置安排')}<select value={e.dependsOn??''} onChange={x=>task(i,'dependsOn',x.target.value||null)}><option value="">{t('无')}</option>{draft.tasks.filter(x=>x.id!==e.id).map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label></div>
     {e.state==='waiting'?<label>{t('等待谁或什么结果')}<input maxLength={300} value={e.waitingFor} onChange={x=>task(i,'waitingFor',x.target.value)}/></label>:null}
     <label>{t('合并到另一安排')}<select value={e.mergedInto??''} onChange={x=>{const target=x.target.value;set('tasks',draft.tasks.map((v,j)=>i===j?{...v,mergedInto:target||null,state:target?'cancelled':v.state}:target&&v.dependsOn===e.id?{...v,dependsOn:target}:v));}}><option value="">{t('保持独立')}</option>{draft.tasks.filter(x=>x.id!==e.id&&!x.mergedInto&&x.state!=='cancelled').map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
     {!saved.context.tasks.some(x=>x.id===e.id)?<button type="button" onClick={()=>set('tasks',draft.tasks.filter(x=>x.id!==e.id))}>{t('移除尚未保存的安排')}</button>:null}
    </div>)}
    <button type="button" className="pj-btn" disabled={draft.tasks.length>=24} onClick={()=>set('tasks',[...draft.tasks,{id:newKey(),title:'',state:'active',minutes:30,deadline:'',dependsOn:null,waitingFor:'',mergedInto:null}])}>{t('添加安排')}</button>
   </section>:null}
   <section className="wc-card"><h2>{t('这次为什么调整')}</h2><label>{t('变化或决定的原因')}<textarea rows={2} value={reason} maxLength={1000} onChange={e=>change(draft,e.target.value)} placeholder={t('例如：每周只剩两小时，先保留最重要的准备。')}/></label><button type="button" className="pj-btn" disabled={!reason.trim()||!dirty} onClick={()=>void look()}>{t(previewBusy?'正在预览…':'预览变化与影响')}</button></section>
  </fieldset>
  <ErrorBox error={error??write.error}/>
  {write.uncertain?<div className="wc-warning"><p>{t('上次保存结果尚未确认，先确认原操作。')}</p><button type="button" className="pj-btn" disabled={write.busy} onClick={()=>void apply(true)}>{t('确认上次背景保存结果')}</button></div>:null}
  {preview?<section className="wc-preview" aria-label={t('调整预览')}><h2>{t('确认后才会生效')}</h2><p>{t('预计推进时间：{before} → {after} 分钟',{before:preview.impact.minutesBefore,after:preview.impact.minutesAfter})}</p><p>{t('已有作品、原始任务和版本历史保留。这里记录自己的安排，不改写专家方法。')}</p>
   {preview.impact.backgroundChanged?<><p>{t('背景记录将更新；新对话按你允许使用的当前记录继续。')}</p><BackgroundDiff before={saved.context} after={draft}/></>:null}{preview.impact.goalChanged?<p>{t('当前目标将更新，旧决定保留。')}</p>:null}{preview.impact.stateChanged?<p>{t('事项状态将调整，暂停或结束会阻止后续 AI 处理。')}</p>:null}{preview.impact.withdrawn?<p className="wc-warning">{t('使用许可将收回；含旧授权的 AI 成果会停止展示，以免继续使用已撤回信息。')}</p>:null}
   <div className="wc-diffs">{preview.impact.rows.map((r:any)=><article key={r.id}><b>{t(r.action)}</b>{r.before?<p><span>{t('原安排')}</span> {r.before.title} · {t(states[r.before.state as keyof typeof states])} · {r.before.minutes} min</p>:null}<p><span>{t('调整后')}</span> {r.after.title} · {t(states[r.after.state as keyof typeof states])} · {r.after.minutes} min</p>{r.after.mergedInto?<p>{t('合并到另一安排')}：{draft.tasks.find(x=>x.id===r.after.mergedInto)?.title}</p>:null}</article>)}</div>
   {preview.impact.warnings.map((w:string)=><p className="wc-warning" key={w}>{t(w)}</p>)}<p className="wc-note">{t('时间是本人估算；仍有冲突时可以修改，也可以明确采用当前安排。')}</p><button type="button" className="pj-btn pj-primary" disabled={disabled} onClick={()=>void apply()}>{t(write.busy?'正在保存…':'确认保存这次调整')}</button>
  </section>:null}
  {thread!=='shared'&&onContinue&&!dirty&&!disabled&&saved.version===version&&saved.context.state==='active'?<ContextArtifactHandoff thread={thread} onReady={onContinue}/>:null}
  <section className="wc-card"><h2>{t('决定与变化记录')}</h2>{saved.history.length?saved.history.map(h=><details key={h.id}><summary>{h.at.slice(0,16).replace('T',' ')} UTC · {t('版本 {n}',{n:h.toVersion})} · {h.reason}</summary><p>{h.before.goal||t('尚未确定')} → {h.after.goal||t('尚未确定')}</p><BackgroundDiff before={h.before} after={h.after}/>{contextImpact({...h.before,standalone:false,privacyRevision:0},h.after,h.at.slice(0,10)).rows.filter(r=>r.action!=='保留安排').map(r=><p key={r.id}>{t(r.action)}：{r.before?.title??''} → {r.after.title}</p>)}</details>):<p className="wc-empty">{t('每次确认调整，都会留下原因和之前的安排。')}</p>}{saved.more?<p>{t('这里只显示最近二十次决定；完整记录随账户导出保留。')}</p>:null}</section>
 </div>;
}
export function ProjectCreator({onSelect}:{onSelect:(id:string)=>void}){
 const [title,setTitle]=useState(''),[goal,setGoal]=useState(''),write=useShelfWrite('context:new-project');
 const create=async(recover=false)=>{if(!recover&&!canNavigate())return;const r=await write.run(recover?undefined:{method:'POST',path:'/workspace/projects',body:{title,goal}});if(r){setTitle('');setGoal('');onSelect(r.thread);}};
 return <details className="wc-card wc-new"><summary>{t('新建一个独立事项')}</summary><p>{t('升学、研究、求职或自己的项目，都可以分别推进。')}</p><fieldset disabled={write.busy||write.uncertain}><label>{t('事项名称')}<input value={title} maxLength={160} onChange={e=>setTitle(e.target.value)}/></label><label>{t('现在的目标')}<textarea rows={2} value={goal} maxLength={1000} onChange={e=>setGoal(e.target.value)}/></label><button type="button" className="pj-btn" disabled={!title.trim()} onClick={()=>void create()}>{t('创建事项')}</button></fieldset><ErrorBox error={write.error}/>{write.uncertain?<button type="button" className="pj-btn" onClick={()=>void create(true)}>{t('确认上次事项创建结果')}</button>:null}</details>;
}

function BackgroundDiff({before,after}:{before:ContextDraft;after:ContextDraft}){
 const ids=[...new Set([...before.entries,...after.entries].map(e=>e.id))];return <div className="wc-diffs">{ids.map(id=>{const old=before.entries.find(e=>e.id===id),next=after.entries.find(e=>e.id===id);if(JSON.stringify(old)===JSON.stringify(next))return null;return <article key={id}><b>{old?t(kinds[old.kind]):'—'} → {next?t(kinds[next.kind]):'—'}</b><p>{old?.text??'—'} → {next?.text??'—'}</p><label className="wc-check"><input type="checkbox" checked={!!after.allowAI&&!!next?.allowAI} disabled readOnly/>{t('供 Agent 使用')}</label></article>;})}</div>;
}
