'use client';
import {useEffect,useRef,useState} from 'react';
import type {Memory,Self,WorldEvent} from '../lib/world-types';
import type {StudioWorld} from '../lib/studio-types';
import {creationRequestHash} from '../lib/studio-types';
import {GOAL_CHANGE_ACTIONS,GUIDANCE_STATES,goalChangePreviewSchema,goalChangeSchema,type GoalChange,type GoalChangeAction,type GoalChangeItem,type GoalChangePreview,type MemoryGuidance} from '../lib/guidance-types';

type Request=(path:string,body?:any,method?:string)=>Promise<any>;
type Props={world:Pick<StudioWorld,'ownerKey'|'generation'|'memories'>;actor:Pick<Self,'id'>;sources:readonly WorldEvent[];request:Request;disabled?:boolean;refresh:()=>Promise<any>};
type Draft={action:GoalChangeAction|'none';reason:string;text:string;state:MemoryGuidance['state'];deadline:string;mergeInto:string};
type Pending={operationId:string;body:Record<string,unknown>};

const bounded=<T,>(work:Promise<T>,ms=30000)=>{let t:ReturnType<typeof setTimeout>;return Promise.race([work,new Promise<T>((_,reject)=>{t=setTimeout(()=>reject(Error('核对超时。保存是否成功仍未知；请核对原操作，不自动重发。')),ms);})]).finally(()=>clearTimeout(t!));};
const when=(s:string)=>new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Tokyo'});
const blank=(m:Memory):Draft=>({action:'none',reason:'',text:m.text,state:m.guidance!.state,deadline:m.guidance!.deadline??'',mergeInto:''});
function describe(s:{text:string;active:boolean;guidance?:MemoryGuidance}|undefined){if(!s)return '—';return `${s.active?'':'【已撤回】'}${s.text}${s.guidance?`（${GUIDANCE_STATES[s.guidance.state]}${s.guidance.deadline?`，截止${s.guidance.deadline}`:''}）`:''}`;}

/** Owner-composed change set for one self's goals after new information. Nothing is applied
 * until the owner adopts the exact preview; no AI call, no deadline or shared-time change. */
export function GoalChangePanel({world,actor,sources,request,disabled,refresh}:Props){
 const goals=world.memories.filter(m=>m.selfId===actor.id&&m.guidance&&m.active);
 const owners=sources.filter(s=>s.type==='user');
 const [trigger,setTrigger]=useState(''),[drafts,setDrafts]=useState<Record<string,Draft>>({}),[shown,setShown]=useState<{preview:GoalChangePreview;proposalHash:string;body:Record<string,unknown>}|null>(null),[pending,setPending]=useState<Pending|null>(null),[missing,setMissing]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[history,setHistory]=useState<GoalChange[]|null>(null);
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const draft=(m:Memory)=>drafts[m.id]??blank(m);
 const edit=(m:Memory,patch:Partial<Draft>)=>{setDrafts({...drafts,[m.id]:{...draft(m),...patch}});setShown(null);};
 const items=():GoalChangeItem[]=>{const out:GoalChangeItem[]=[];for(const m of goals){const d=draft(m),g=m.guidance!;if(d.action==='none')continue;if(!d.reason.trim())throw Error('请为每个要处理的目标写一句理由。');
  const nextGuidance:MemoryGuidance={...g,state:d.state,...(d.deadline?{deadline:d.deadline}:{})};if(!d.deadline)delete (nextGuidance as any).deadline;
  const guidanceChanged=nextGuidance.state!==g.state||(nextGuidance.deadline??'')!==(g.deadline??''),textChanged=d.text.trim()!==m.text;
  const base={memoryId:m.id,baseVersion:m.version,action:d.action,reason:d.reason.trim()};
  if(d.action==='revise'){if(!textChanged&&!guidanceChanged)throw Error('选择“修订”的目标需要改动文字、状态或截止日。');out.push({...base,...(textChanged?{text:d.text.trim()}:{}),...(guidanceChanged?{guidance:nextGuidance}:{})});}
  else if(d.action==='replace')out.push({...base,text:d.text.trim(),guidance:nextGuidance});
  else if(d.action==='merge'){if(!d.mergeInto)throw Error('请选择要合并进去的目标。');const target=goals.find(x=>x.id===d.mergeInto);const merged=d.text.trim()!==m.text&&d.text.trim()?{text:d.text.trim()}:{};out.push({...base,mergeInto:d.mergeInto,...(target&&'text' in merged?merged:{})});}
  else out.push(base);}
  if(!out.length)throw Error('请至少为一个目标选择处理方式。');return out;};
 const preview=async()=>{if(busy)return;setMessage('');try{if(!trigger)throw Error('请先选择你说出新情况的那句原话。');const body={generation:world.generation,selfId:actor.id,triggerEventId:trigger,items:items()};setBusy(true);const r=await bounded(request('/api/guidance/changes/preview',body,'POST'));if(r?.ownerKey!==world.ownerKey||r?.generation!==world.generation)throw Error('预览的账户无法核对，没有显示。');const p=goalChangePreviewSchema.parse(r.preview);if(p.selfId!==actor.id||await creationRequestHash(p)!==r.proposalHash)throw Error('预览与当前目标无法核对，没有显示。');if(alive.current){setShown({preview:p,proposalHash:r.proposalHash,body});setMessage('这只是预览：没有保存、没有调用AI，也不改截止日或共同时间。');}}catch(e){if(alive.current){setShown(null);setMessage((e as Error).message);}}finally{if(alive.current)setBusy(false);}};
 const accept=async(p:Pending,r:any)=>{const decision=p.body.decision;if(r?.ownerKey!==world.ownerKey||r?.generation!==world.generation||!goalChangeSchema.safeParse(r?.goalChange).success||r.goalChange.proposalHash!==p.body.proposalHash||r.goalChange.status!==(decision==='adopt'?'adopted':'rejected'))throw Error('保存回执与这次决定不一致，没有更新页面。');if(!alive.current)return;setPending(null);setMissing(false);setShown(null);setHistory(null);if(decision==='adopt')setDrafts({});setMessage(decision==='adopt'?`已采用：调整了${r.memories.length}项目标，原文字都保留在历史里。截止日只按你明确的修改变化，共同时间没有改动。`:'已记录“不采用”；目标保持不变。');try{await refresh();}catch{if(alive.current)setMessage('已保存，但页面更新失败。请重新读取当前页面，不要再次提交。');}};
 const send=async(p:Pending)=>{if(busy)return;setBusy(true);setPending(p);setMissing(false);try{await accept(p,await bounded(request('/api/guidance/changes',p.body,'POST')));}catch(e){if(!alive.current)return;const status=(e as any).status;if(status>=400&&status<500){setPending(null);setShown(null);}setMessage((e as Error).message);}finally{if(alive.current)setBusy(false);}};
 const decide=(decision:'adopt'|'reject')=>{if(!shown||pending)return;const operationId=crypto.randomUUID();void send({operationId,body:{...shown.body,operationId,proposalHash:shown.proposalHash,decision}});};
 const reconcile=async()=>{if(!pending||busy)return;setBusy(true);try{const r=await bounded(request(`/api/guidance/operations/${pending.operationId}?generation=${world.generation}`));if(r?.ownerKey!==world.ownerKey||r?.generation!==world.generation||typeof r?.found!=='boolean')throw Error('原操作归属无法核对。');if(!r.found){setMissing(true);setMessage('暂未找到原操作。仍不能确认未保存；可以稍后再核对，或按原内容重试同一次操作。');return;}await accept(pending,r.result);}catch(e){if(alive.current)setMessage((e as Error).message);}finally{if(alive.current)setBusy(false);}};
 const loadHistory=async()=>{try{const r=await bounded(request(`/api/guidance/changes?generation=${world.generation}&selfId=${encodeURIComponent(actor.id)}`));if(r?.ownerKey!==world.ownerKey||r?.selfId!==actor.id||!Array.isArray(r.changes)||r.changes.some((c:unknown)=>!goalChangeSchema.safeParse(c).success))throw Error('调整记录无法核对。');if(alive.current)setHistory(r.changes);}catch(e){if(alive.current)setMessage((e as Error).message);}};
 const off=disabled||busy||!!pending;
 if(!goals.length)return null;
 const label=(id:string)=>{const g=goals.find(x=>x.id===id)??world.memories.find(x=>x.id===id);return g?g.text.slice(0,40):id.startsWith('new-')?'新目标':'已不在当前列表的目标';};
 return <section className="goal-change" aria-label="按新情况调整目标">
  <h4>有新情况？逐项决定目标怎么变</h4>
  <p>先选你说出新情况的那句原话，再给相关目标选择处理方式；不涉及的不用选。只有你采用后才会改动，原来的文字都保留在历史里。</p>
  <fieldset disabled={off}>
   <label>新情况依据哪句原话<select value={trigger} onChange={e=>{setTrigger(e.target.value);setShown(null);}}><option value="">选择你说过的话</option>{owners.map(s=><option key={s.id} value={s.id}>{s.text.slice(0,80)}</option>)}</select></label>
   {goals.map(m=>{const d=draft(m);return <article key={m.id} data-action={d.action}><p><strong>{m.text}</strong>（{GUIDANCE_STATES[m.guidance!.state]}{m.guidance!.deadline?`，截止${m.guidance!.deadline}`:''}）</p>
    <label>这项怎么处理<select value={d.action} onChange={e=>edit(m,{action:e.target.value as Draft['action']})}><option value="none">不涉及</option>{(Object.keys(GOAL_CHANGE_ACTIONS) as GoalChangeAction[]).map(k=><option key={k} value={k}>{GOAL_CHANGE_ACTIONS[k]}</option>)}</select></label>
    {d.action!=='none'&&<label>理由<input value={d.reason} maxLength={300} onChange={e=>edit(m,{reason:e.target.value})} placeholder="例如：调岗后今年先不申请"/></label>}
    {(d.action==='revise'||d.action==='replace'||d.action==='merge')&&<label>{d.action==='merge'?'合并后的目标文字（可不改）':d.action==='replace'?'新目标文字':'修订后的文字'}<textarea value={d.text} maxLength={2000} rows={2} onChange={e=>edit(m,{text:e.target.value})}/></label>}
    {(d.action==='revise'||d.action==='replace')&&<div className="guidance-dates"><label>状态<select value={d.state} onChange={e=>edit(m,{state:e.target.value as MemoryGuidance['state']})}>{(Object.keys(GUIDANCE_STATES) as MemoryGuidance['state'][]).map(k=><option key={k} value={k}>{GUIDANCE_STATES[k]}</option>)}</select></label><label>截止日期（可空）<input type="date" value={d.deadline} onChange={e=>edit(m,{deadline:e.target.value})}/></label></div>}
    {d.action==='merge'&&<label>合并进哪个目标<select value={d.mergeInto} onChange={e=>edit(m,{mergeInto:e.target.value})}><option value="">选择目标</option>{goals.filter(x=>x.id!==m.id).map(x=><option key={x.id} value={x.id}>{x.text.slice(0,60)}</option>)}</select></label>}
   </article>;})}
   <button type="button" className="st-btn" onClick={()=>void preview()}>查看影响</button>
  </fieldset>
  {message&&<p role="status" className="guidance-notice">{message}</p>}
  {pending&&<p>这次决定仍在核对中。<button type="button" className="st-btn" disabled={busy} onClick={()=>void reconcile()}>核对原操作</button>{missing&&<button type="button" className="st-btn" disabled={busy} onClick={()=>void send(pending)}>按原内容重试同一次操作</button>}</p>}
  {shown&&<div className="goal-change-preview" aria-live="polite">
   <ul>{shown.preview.items.map(i=>{const b=shown.preview.before.find(x=>x.memoryId===i.memoryId),a=shown.preview.after.find(x=>x.memoryId===i.memoryId),t=i.mergeInto?shown.preview.after.find(x=>x.memoryId===i.mergeInto):undefined,created=i.action==='replace'?shown.preview.after.filter(x=>x.created)[shown.preview.items.filter(y=>y.action==='replace').indexOf(i)]:undefined;return <li key={i.memoryId}><strong>{GOAL_CHANGE_ACTIONS[i.action]}</strong>：{describe(b)} → {describe(a)}{t?<> ；合并进：{describe(t)}</>:null}{created?<> ；新目标：{describe(created)}</>:null}<br/><small>理由：{i.reason}</small></li>;})}</ul>
   {shown.preview.warnings.length>0&&<ul className="goal-change-warnings">{shown.preview.warnings.map((w,k)=><li key={k}>{w.memoryId?`${label(w.memoryId)}：`:''}{w.text}</li>)}</ul>}
   <div className="capacity-actions"><button type="button" className="st-btn st-primary" disabled={off} onClick={()=>decide('adopt')}>采用这些调整</button><button type="button" className="st-btn" disabled={off} onClick={()=>decide('reject')}>不采用</button></div>
  </div>}
  <details onToggle={e=>{if((e.currentTarget as HTMLDetailsElement).open&&!history)void loadHistory();}}><summary>按新情况调整的记录</summary>{history===null?<p>正在读取…</p>:!history.length?<p>还没有调整记录。</p>:history.map(c=><p key={c.id}>{when(c.decidedAt)} · {c.status==='adopted'?'已采用':'未采用'} · {c.items.map(i=>`${GOAL_CHANGE_ACTIONS[i.action]}「${label(i.memoryId)}」`).join('，')}</p>)}</details>
 </section>;
}
export default GoalChangePanel;
