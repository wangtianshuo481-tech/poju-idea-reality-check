'use client';
// v3 D4 (2026-11-14), screen G03 今日: one step for today across the person's goals, why this one, how they will know it
// is done, a short version when they only have a few minutes, and what waits on someone outside. Days away are said
// plainly and the step to resume from is offered; they are not counted as failure.
import {useRef,useState} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU} from './u-api';
import {ErrorBox} from './u-kit';

type Go=(hash:string)=>void;
export function TodayCard({go}:{go:Go}){
 const [minutes,setMinutes]=useState<number|null>(null);
 const q=useU<any>('/guidance/today'+(minutes?'?minutes='+minutes:''),[minutes]);
 // switching to 3 minutes and back keeps the card in place while the new answer loads (no flash, focus stays in the card)
 const kept=useRef<any>(null);if(q.data)kept.current=q.data;
 if(q.error)return <ErrorBox error={q.error} onRetry={q.reload}/>;
 const d=q.data??kept.current;if(!d||(!d.primary&&!d.waiting.length&&!d.awaitingFeedback.length&&!d.stopped?.length))return null;
 const p=d.primary;const open=(planId:string)=>go('#/act/'+planId);
 // a step offered while the goal's current step waits becomes the current step first, so the plan opens on it (D4 review)
 const begin=async(x:{planId:string;stepId:string;parallelFor?:unknown})=>{if(x.parallelFor)await u('POST',`/guidance/${x.planId}/steps/${x.stepId}/start`).catch(()=>{});open(x.planId);};
 return <section className="pd-card ug-today" aria-labelledby="ug-today-h">
  <h2 id="ug-today-h">{t('今天的一步')}</h2>
  {p?<>
   <p className="pj-muted us-small">{p.planTitle}</p>
   <p className="ug-today-step"><b>{tx(p.instruction)}</b></p>
   <p className="us-small">{tx(p.why)}</p>
   {p.doneWhen?<p className="us-small">{t('完成信号：{x}',{x:tx(p.doneWhen)})}</p>:null}
   {p.resume?<p className="pj-muted us-small">{tx(p.resume.note)}</p>:null}
   {p.last&&!p.short?<p className="pj-muted us-small">{t('第 {n} 版还在：打开这一步会从它接着写。',{n:p.last.n})}</p>:null}
   {p.previous?<p className="us-small ug-today-prev">{t('接着你上次的成果（「{step}」第 {n} 版）：',{step:tx(p.previous.instruction).slice(0,30),n:p.previous.n})}<q>{p.previous.excerpt}</q></p>:null}
   {p.short?<p className="ug-today-short">{tx(p.short.text)}</p>:null}
   <p className="ug-trial-actions"><button type="button" className="pj-btn primary" onClick={()=>void begin(p)}>{t('开始这一步')}</button>{' '}
    {minutes?<button type="button" className="pj-link" onClick={()=>setMinutes(null)}>{t('时间够，做完整的')}</button>:<button type="button" className="pj-link" onClick={()=>setMinutes(3)}>{t('今天只有 3 分钟')}</button>}{' '}
    <a className="pj-link" href={'#/act/'+p.planId} onClick={e=>{e.preventDefault();try{sessionStorage.setItem('ug:condition',p.planId);}catch{}open(p.planId);}}>{t('情况变了')}</a></p>
  </>:<p className="pj-muted">{t('现在没有能马上做的一步。')}</p>}
  {d.alternatives.length?<p className="us-small">{t('也可以：')} {d.alternatives.map((a:any,i:number)=><span key={a.stepId}>{i?' · ':''}<a href={'#/act/'+a.planId} onClick={e=>{e.preventDefault();void begin(a);}}>{a.planTitle}</a></span>)}</p>:null}
  {d.waiting.length?<p className="us-small pj-muted">{t('在等外部或受阻：')} {d.waiting.map((w:any,i:number)=><span key={w.stepId}>{i?' · ':''}{w.planTitle}{w.blockNote?'（'+w.blockNote+'）':''}</span>)}</p>:null}
  {d.awaitingFeedback.length?<p className="us-small pj-muted">{t('在等反馈：')} {d.awaitingFeedback.map((w:any)=>w.planTitle).join(' · ')}</p>:null}
  {d.stopped?.length?<ul className="us-small pj-muted" aria-label={t('暂时不能做')}>{d.stopped.map((w:any)=><li key={w.stepId}>{t('暂时不能做：{goal}。{why}',{goal:w.planTitle,why:tx(w.reason)})} <a href={'#/act/'+w.planId} onClick={e=>{e.preventDefault();open(w.planId);}}>{t('去看看')}</a></li>)}</ul>:null}
 </section>;
}
