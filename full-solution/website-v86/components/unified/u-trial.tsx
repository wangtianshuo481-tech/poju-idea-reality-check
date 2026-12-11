'use client';
// v3 D4 (2026-11-14), screens G01 一句话入口 and G02 试做与反馈 in 个人行动指导. "你想做到什么？" → 试一次指导 gives one concrete
// action at once and a place to try it, with immediate feedback (the program check; an AI review against the action's
// own done signal when AI is connected). Nothing lasting is made until 继续这个目标: the person confirms the goal and its
// done signal, then makes a new goal starting from this action or adds the action to a goal they already have; the try
// and its feedback go with it as that step's first attempt. A trial is kept for 7 days, then deleted.
import {useEffect,useRef,useState} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU,newKey,ownMaterials,type UError} from './u-api';
import {ErrorBox,Loading,Badge,Section,FeedbackSaid} from './u-kit';

type Go=(hash:string)=>void;
const EXAMPLE='我想练英语面试，开口容易卡';

/** The first card of 个人行动指导: one sentence starts a try; unfinished tries can be picked up again. */
export function TrialStart({go}:{go:Go}){
 const [goal,setGoal]=useState('');const [busy,setBusy]=useState(false);const [err,setErr]=useState<UError|null>(null);const key=useRef<string|null>(null);
 const recent=useU<any>('/guidance/trials');
 const mats=useU<any>('/materials');const own:any[]=ownMaterials<any>(mats.data?.materials??[]).filter((m:any)=>m.parse?.state==='parsed');
 const [useMat,setUseMat]=useState('');
 const start=async()=>{if(busy||goal.trim().length<2)return;setBusy(true);setErr(null);key.current=key.current??newKey();
  try{const r=await u<any>('POST','/guidance/trials',{goal:goal.trim(),...(useMat?{materialIds:[useMat]}:{})},{idem:key.current});key.current=null;go('#/try/'+r.trial.id);}
  catch(e){if((e as UError).code!=='NETWORK')key.current=null;setErr(e as UError);}finally{setBusy(false);}};
 return <section className="pd-card ug-trial-start" aria-labelledby="ug-trial-h">
  <h2 id="ug-trial-h">{t('你想做到什么？')}</h2>
  <p className="pj-muted">{t('一句话就行。先试一次：马上给你一个能做的动作和反馈，不会建计划，也不会设提醒。')}</p>
  <input className="ug-trial-input" value={goal} maxLength={300} onChange={e=>{setGoal(e.target.value);key.current=null;}} onKeyDown={e=>{if(e.key==='Enter')void start();}} placeholder={t('例如：{x}',{x:t(EXAMPLE)})} aria-label={t('你想做到什么？')}/>
  {own.length?<label className="pj-field"><span>{t('用一份我的资料（只用于这一次试做）')}</span><select value={useMat} onChange={e=>{setUseMat(e.target.value);key.current=null;}}><option value="">{t('不用')}</option>{own.map((m:any)=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>:null}
  <ErrorBox error={err}/>
  <p className="ug-trial-actions"><button type="button" className="pj-btn primary" disabled={busy||goal.trim().length<2} onClick={()=>void start()}>{busy?t('正在准备…'):t('试一次指导')}</button>{' '}
   <button type="button" className="pj-link" onClick={()=>setGoal(t(EXAMPLE))}>{t('先看示例')}</button></p>
  <DefaultMaterials own={own}/>
  {recent.data?.trials?.length?<p className="us-small">{t('接着上次的试做：')} {recent.data.trials.slice(0,3).map((x:any,i:number)=><span key={x.id}>{i?' · ':''}<a href={'#/try/'+x.id} onClick={e=>{e.preventDefault();go('#/try/'+x.id);}}>{x.goal}</a></span>)}</p>:null}
 </section>;
}

/** v3 G06 个人默认: up to five of the person's own materials that every new goal starts with and every try reads. Set
 *  here explicitly; changing them does not touch goals already made. */
function DefaultMaterials({own}:{own:any[]}){
 const q=useU<any>('/guidance/defaults');const [pick,setPick]=useState<string[]|null>(null);const [busy,setBusy]=useState(false);const [err,setErr]=useState<UError|null>(null);const [ok,setOk]=useState(false);
 const d=q.data;if(!d||(!own.length&&!d.materials.length))return null;
 const gone=new Set(d.materials.filter((m:any)=>m.gone).map((m:any)=>m.id));
 const cur:string[]=(pick??d.materialIds).filter((id:string)=>!gone.has(id));
 // every default is listed — also one being read again or added elsewhere — so it can be unticked; a deleted one is dropped
 const extra=d.materials.filter((m:any)=>!m.gone&&!own.some((o:any)=>o.id===m.id));
 const save=async()=>{setBusy(true);setErr(null);setOk(false);try{await u('PUT','/guidance/defaults',{version:d.version,materialIds:cur});setPick(null);setOk(true);q.reload();}catch(e){setErr(e as UError);}finally{setBusy(false);}};
 return <details className="ug-defaults"><summary className="us-small">{t('我的默认资料（{n}）',{n:d.materialIds.length})}</summary>
  <p className="pj-muted us-small">{t('新建的目标和每次试做都会用到这些资料；改了以后，已经建好的目标不变。最多 5 份。')}</p>
  {gone.size?<p className="pj-muted us-small">{t('有一份默认资料已删除，不再使用；保存时会去掉。')}</p>:null}
  <fieldset className="ug-impact-scope">{extra.map((m:any)=><label key={m.id} className="u-check"><input type="checkbox" checked={cur.includes(m.id)} onChange={e=>{setOk(false);setPick(e.target.checked?[...cur,m.id]:cur.filter(x=>x!==m.id));}}/>{m.title} <span className="pj-muted">{m.state!=='parsed'?t('（正在读取）'):t('（来自别处）')}</span></label>)}{own.map((m:any)=><label key={m.id} className="u-check"><input type="checkbox" checked={cur.includes(m.id)} disabled={!cur.includes(m.id)&&cur.length>=5} onChange={e=>{setOk(false);setPick(e.target.checked?[...cur,m.id]:cur.filter(x=>x!==m.id));}}/>{m.title}</label>)}</fieldset>
  <ErrorBox error={err}/>{ok?<p role="status" className="us-small">{t('默认资料已保存。')}</p>:null}
  <p className="ug-trial-actions"><button type="button" className="pj-btn" disabled={busy||(pick===null&&!gone.size)} onClick={()=>void save()}>{busy?t('正在保存…'):t('保存默认资料')}</button></p>
 </details>;
}

export function TrialPage({id,go}:{id:string;go:Go}){
 const q=useU<any>('/guidance/trials/'+id,[id]);
 const [fields,setFields]=useState<Record<string,string>>({});const [busy,setBusy]=useState<string|null>(null);const [err,setErr]=useState<UError|null>(null);const key=useRef<string|null>(null);const tryKey=useRef<string|null>(null);
 const [goal,setGoal]=useState<string|null>(null);const [doneWhen,setDoneWhen]=useState('');const [join,setJoin]=useState('');
 const goals=useU<any>('/guidance');const active=(goals.data?.plans??[]).filter((p:any)=>p.state==='active');
 const d=q.data?.trial;
 // while the action or the review is being prepared, look again every two seconds
 useEffect(()=>{if(!d||(d.state!=='drafting'&&d.state!=='reviewing'))return;const h=setInterval(()=>void q.reload(),2000);return()=>clearInterval(h);},[d?.state]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(d?.submission&&!Object.keys(fields).length)setFields(d.submission.fields);},[d?.submission?.n]);// eslint-disable-line react-hooks/exhaustive-deps
 if(q.error)return <div className="pj-page ug-page"><ErrorBox error={q.error} onRetry={q.reload}/><p><a href="#/" onClick={e=>{e.preventDefault();go('#/');}}>{t('← 我的分身')}</a></p></div>;
 if(!d)return <div className="pj-page ug-page"><Loading/></div>;
 const a=d.action;const c=(s:string)=>d.sample||d.origin==='template'?tx(s):s;
 const submit=async()=>{setBusy('try');setErr(null);tryKey.current=tryKey.current??newKey();
  try{await u('POST','/guidance/trials/'+id+'/try',{fields},{idem:tryKey.current});tryKey.current=null;await q.reload();}
  catch(e){if((e as UError).code!=='NETWORK')tryKey.current=null;setErr(e as UError);}finally{setBusy(null);}};
 const g=(goal??d.goal).trim();
 const cont=async()=>{setBusy('continue');setErr(null);key.current=key.current??newKey();
  try{const r=await u<any>('POST','/guidance/trials/'+id+'/continue',join?{joinPlanId:join}:{goal:g,...(doneWhen.trim()?{doneWhen:doneWhen.trim()}:{})},{idem:key.current});key.current=null;go('#/act/'+r.plan.id);}
  catch(e){if((e as UError).code!=='NETWORK')key.current=null;setErr(e as UError);}finally{setBusy(null);}};
 const fb=d.feedback;const RESULT:Record<string,string>={pass:t('达到了这一次的要求'),needs_revision:t('还差一点'),unscored:t('AI 不能判断，需要人看')};
 return <div className="pj-page ug-page ug-trial">
  <p className="us-crumb"><a href="#/" onClick={e=>{e.preventDefault();go('#/');}}>{t('← 我的分身')}</a></p>
  <header><h1>{d.goal}</h1><p className="pj-muted">{t('这是一次试做：不会建计划，也不设提醒。保留 7 天：7 天内可以把它变成一个目标，过期后自动删除。')}</p></header>
  {d.expired?<p className="pj-warn" role="status">{t('这次试做已经过期，可以重新试一次。')}</p>:null}
  {d.state==='continued'&&d.planId?<p role="status">{t('这次试做已经变成计划了。')} <a href={'#/act/'+d.planId} onClick={e=>{e.preventDefault();go('#/act/'+d.planId);}}>{t('到计划里接着做')}</a></p>:null}
  {!a?<Loading what={t('正在准备这一次的动作…')}/>:<Section title={t('先做这一步')}>
   <p className="ug-trial-action"><b>{c(a.action)}</b></p>
   <dl className="u-kv"><dt>{t('为什么')}</dt><dd>{c(a.why)}</dd><dt>{t('完成信号')}</dt><dd>{c(a.done_when)}</dd><dt>{t('做不下去时')}</dt><dd>{c(a.exit_when)}</dd></dl>
   {d.origin==='template'?<p className="pj-muted us-small">{d.error?tx(d.error):t('AI 没有连接：先用一个通用的第一步。')}</p>:null}
   {d.state!=='continued'&&!d.expired?<>
    {a.fields.map((f:string)=><label key={f} className="pj-field"><span>{c(f)}</span><textarea rows={3} maxLength={8000} value={fields[f]??''} onChange={e=>{const v=e.target.value;tryKey.current=null;setFields(x=>({...x,[f]:v}));}}/></label>)}
    <ErrorBox error={err}/>
    <p className="ug-trial-actions"><button type="button" className="pj-btn" disabled={!!busy} onClick={()=>void submit()}>{busy==='try'?t('正在检查…'):d.submission?t('再交一次'):t('交出这一次')}</button></p>
   </>:null}
  </Section>}
  {fb?<Section title={t('反馈')}>
   <p><Badge state={fb.result==='pass'?'ok':'paused'} label={RESULT[fb.result]??fb.result}/> <span className="pj-muted us-small">{fb.by==='model_review'?t('AI 按完成信号看过'):t('程序检查')}</span></p>
   {fb.message?<p>{tx(fb.message)}</p>:null}
   <FeedbackSaid achieved={fb.achieved} focus={fb.focus} loc={c} text={c}/>
   {fb.findings?.length?<ul>{fb.findings.map((x:any,i:number)=><li key={i}>{x.quote?<q>{x.quote}</q>:null} {x.problem}{x.suggestion?<><br/><span className="us-small">{t('建议：{x}',{x:x.suggestion})}</span></>:null}</li>)}</ul>:null}
   {fb.notes?.map((n:string,i:number)=><p key={i} className="pj-muted us-small">{tx(n)}</p>)}
  </Section>:null}
  {d.state==='reviewing'?<Loading what={t('正在请 AI 按完成信号看…')}/>:null}
  {a&&d.state!=='continued'&&!d.expired?<Section title={t('接下来')}>
   <p className="pj-muted us-small">{t('觉得有用，就把它变成一个目标：会建一个计划，第一步就是这个动作，这次写的内容和反馈都会带过去。')}</p>
   {active.length?<label className="pj-field"><span>{t('放到哪里')}</span><select value={join} onChange={e=>{setJoin(e.target.value);key.current=null;}}>
    <option value="">{t('新目标')}</option>{active.map((p:any)=><option key={p.id} value={p.id}>{t('加到已有目标：{x}',{x:p.title})}</option>)}</select></label>:null}
   {join?<p className="pj-muted us-small">{t('这个动作会成为那个目标的下一步，这次写的内容和反馈一起带过去。')}</p>:<>
    <label className="pj-field"><span>{t('目标')}</span><input value={goal??d.goal} maxLength={300} onChange={e=>{setGoal(e.target.value);key.current=null;}}/></label>
    <label className="pj-field"><span>{t('怎样算做到（可空）')}</span><input value={doneWhen} maxLength={600} placeholder={t('例如：能不看稿讲完一个项目')} onChange={e=>{setDoneWhen(e.target.value);key.current=null;}}/></label></>}
   {d.state==='reviewing'?<p className="pj-muted us-small" role="status">{t('等 AI 看完这一次再继续，反馈会一起带过去。')}</p>:null}
   <p className="ug-trial-actions"><button type="button" className="pj-btn primary" disabled={!!busy||d.state==='reviewing'||(!join&&g.length<2)} onClick={()=>void cont()}>{busy==='continue'?t('正在建立…'):t('继续这个目标')}</button></p>
  </Section>:null}
 </div>;
}
