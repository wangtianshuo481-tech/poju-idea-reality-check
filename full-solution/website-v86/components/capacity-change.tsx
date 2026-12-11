'use client';
import {useEffect,useRef,useState} from 'react';
import type {StudioWorld} from '../lib/studio-types';
import {creationRequestHash} from '../lib/studio-types';
import {CAPACITY_ACTIONS,ALLOCATION_STATUS,TIME_PLAN_LIMITS,capacityProposalSchema,defaultCapacityOrder,timePlanSchema,type CapacityProposal,type TimePlan} from '../lib/guidance-types';

type Request=(path:string,body?:any,method?:string)=>Promise<any>;
type Props={world:Pick<StudioWorld,'ownerKey'|'generation'>;plan:TimePlan;request:Request;disabled?:boolean;names:(selfId:string)=>string;onPlan:(plan:TimePlan)=>void};
type Pending={operationId:string;body:Record<string,unknown>};

const bounded=<T,>(work:Promise<T>,ms=30000)=>{let t:ReturnType<typeof setTimeout>;return Promise.race([work,new Promise<T>((_,reject)=>{t=setTimeout(()=>reject(Object.assign(Error('核对超时。保存是否成功仍未知；请核对原操作，不自动重发。'),{unknown:true})),ms);})]).finally(()=>clearTimeout(t!));};
const when=(s:string)=>new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Tokyo'});

/** Owner-decided response to a change in shared capacity. Nothing is saved until the
 * owner adopts or declines the exact proposal shown; no AI, calendar or deadline change. */
export function CapacityChange({world,plan,request,disabled,names,onPlan}:Props){
 const payload=plan.revisions.at(-1)!.payload,limit=TIME_PLAN_LIMITS[payload.period??'window'];
 const [toTotal,setToTotal]=useState(payload.totalMinutes),[order,setOrder]=useState<string[]>(()=>defaultCapacityOrder(payload));
 const [shown,setShown]=useState<{proposal:CapacityProposal;proposalHash:string}|null>(null),[pending,setPending]=useState<Pending|null>(null),[missing,setMissing]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 // A different saved version makes any shown proposal stale.
 useEffect(()=>{setShown(null);setOrder(defaultCapacityOrder(plan.revisions.at(-1)!.payload));setToTotal(plan.revisions.at(-1)!.payload.totalMinutes);},[plan.version]);
 const active=order.filter(id=>payload.allocations.some(a=>a.selfId===id));
 const move=(i:number,d:number)=>{const next=[...active];const j=i+d;if(j<0||j>=next.length)return;[next[i],next[j]]=[next[j],next[i]];setOrder(next);setShown(null);};
 const preview=async()=>{if(busy)return;setBusy(true);setMessage('');try{const r=await bounded(request('/api/guidance/time-plan/capacity-preview',{generation:world.generation,baseVersion:plan.version,toTotal,order:active},'POST'));if(r?.ownerKey!==world.ownerKey||r?.generation!==world.generation)throw Error('提案的账户无法核对，没有显示。');const proposal=capacityProposalSchema.parse(r.proposal);if(proposal.baseVersion!==plan.version||await creationRequestHash(proposal)!==r.proposalHash)throw Error('提案与当前安排版本无法核对，没有显示。');if(alive.current){setShown({proposal,proposalHash:r.proposalHash});setMessage('这只是提案：没有保存、没有调用AI，也不改日历或截止日。');}}catch(e){if(alive.current){setShown(null);setMessage((e as Error).message);}}finally{if(alive.current)setBusy(false);}};
 const accept=async(p:Pending,r:any)=>{const decision=p.body.decision;if(r?.ownerKey!==world.ownerKey||r?.generation!==world.generation||!timePlanSchema.safeParse(r?.plan).success||r?.change?.proposalHash!==p.body.proposalHash||r?.change?.status!==(decision==='adopt'?'adopted':'rejected'))throw Error('保存回执与这次决定不一致，没有更新页面。');if(!alive.current)return;setPending(null);setMissing(false);setShown(null);onPlan(r.plan as TimePlan);setMessage(decision==='adopt'?`已采用：共同容量改为${r.change.toTotal}分钟，生成第${r.plan.version}版。截止日、目标和日历都没有改动。`:'已记录“不采用”；共同安排保持不变。');};
 const send=async(p:Pending)=>{if(busy)return;setBusy(true);setPending(p);setMissing(false);try{await accept(p,await bounded(request('/api/guidance/time-plan/capacity-decision',p.body,'POST')));}catch(e){if(!alive.current)return;const status=(e as any).status;if(status>=400&&status<500){setPending(null);setShown(null);}setMessage((e as Error).message);}finally{if(alive.current)setBusy(false);}};
 const decide=(decision:'adopt'|'reject')=>{if(!shown||pending)return;const operationId=crypto.randomUUID();void send({operationId,body:{operationId,generation:world.generation,baseVersion:plan.version,toTotal:shown.proposal.toTotal,order:shown.proposal.order,proposalHash:shown.proposalHash,decision}});};
 const reconcile=async()=>{if(!pending||busy)return;setBusy(true);try{const r=await bounded(request(`/api/guidance/operations/${pending.operationId}?generation=${world.generation}`));if(r?.ownerKey!==world.ownerKey||r?.generation!==world.generation||typeof r?.found!=='boolean')throw Error('原操作归属无法核对。');if(!r.found){setMissing(true);setMessage('暂未找到原操作。仍不能确认未保存；可以稍后再核对，或按原内容重试同一次操作。');return;}await accept(pending,r.result);}catch(e){if(alive.current)setMessage((e as Error).message);}finally{if(alive.current)setBusy(false);}};
 const off=disabled||busy||!!pending;
 return <section className="capacity-change" aria-label="共同容量变化">
  <h4>可用时间变了？</h4>
  <p>输入新的共同容量，先看一份调整提案，再由你决定采用或不采用。已完成的时间不会被收回，不会自动取消任何目标、改截止日或顺延到明天。</p>
  {disabled&&!pending&&<p>请先保存或放弃上方未保存的修改，再调整容量。</p>}
  <fieldset disabled={off}>
   <label>新的共同容量（分钟）<input type="number" min={0} max={limit.maxTotal} value={toTotal} onChange={e=>{setToTotal(Number(e.target.value));setShown(null);}}/></label>
   {active.length>1&&<div className="capacity-order"><p>优先顺序（靠前的先保留时间；默认按截止日更近的在前）</p><ol>{active.map((id,i)=><li key={id}>{names(id)}<button type="button" aria-label={`把${names(id)}上移`} disabled={i===0} onClick={()=>move(i,-1)}>↑</button><button type="button" aria-label={`把${names(id)}下移`} disabled={i===active.length-1} onClick={()=>move(i,1)}>↓</button></li>)}</ol></div>}
   <button type="button" className="st-btn" onClick={()=>void preview()}>查看调整提案</button>
  </fieldset>
  {message&&<p role="status" className="guidance-notice">{message}</p>}
  {pending&&<p>这次决定仍在核对中。<button type="button" className="st-btn" disabled={busy} onClick={()=>void reconcile()}>核对原操作</button>{missing&&<button type="button" className="st-btn" disabled={busy} onClick={()=>void send(pending)}>按原内容重试同一次操作</button>}</p>}
  {shown&&<div className="capacity-proposal" aria-live="polite">
   <p><strong>共同容量 {shown.proposal.fromTotal} → {shown.proposal.toTotal} 分钟</strong>{shown.proposal.feasible?'':'（按这个容量无法保留现有安排）'}</p>
   {shown.proposal.decisions.length>0&&<table><thead><tr><th>事项</th><th>建议</th><th>分配（分钟）</th><th>已完成</th><th>理由</th></tr></thead><tbody>{shown.proposal.decisions.map(d=><tr key={d.selfId}><td>{names(d.selfId)}</td><td>{CAPACITY_ACTIONS[d.action]}{d.action==='unchanged'&&d.status!=='active'?`（${ALLOCATION_STATUS[d.status]}）`:''}</td><td>{d.fromMinutes} → {d.toMinutes}</td><td>{d.spentMinutes}</td><td>{d.reason}</td></tr>)}</tbody></table>}
   {shown.proposal.warnings.length>0&&<ul>{shown.proposal.warnings.map((w,i)=><li key={i}>{w.selfId?`${names(w.selfId)}：`:''}{w.text}</li>)}</ul>}
   <div className="capacity-actions"><button type="button" className="st-btn st-primary" disabled={off||!shown.proposal.feasible} onClick={()=>decide('adopt')}>采用这个调整</button><button type="button" className="st-btn" disabled={off} onClick={()=>decide('reject')}>不采用</button></div>
  </div>}
  {(plan.changeSets?.length??0)>0&&<details><summary>容量变化记录 · {plan.changeSets!.length}次</summary>{plan.changeSets!.slice().reverse().map(c=><p key={c.id}>{when(c.decidedAt)} · {c.fromTotal}→{c.toTotal}分钟 · {c.status==='adopted'?`已采用（第${c.resultVersion}版）`:'未采用'}</p>)}</details>}
 </section>;
}
export default CapacityChange;
