'use client';
import {ExploreWorkspaceOrigin,AdoptExploration,ResumeExploration} from './u-workspace-exploration';
import {useShelfWrite} from './u-shelf-write';
// 探索方向 pages (2026-11-12). ExploreHome: the list of explorations and the start form (one sentence is enough; matter,
// materials, hard constraints, things to avoid, scale and budget are optional). ExploreRun: one exploration through all
// its states — understanding review with editable facts and critical questions; start confirmation with scope, budget
// preset, estimate range and cancel; live progress from the server's real stages and counters (no timer); results with
// real trade-offs first, priority sliders that re-rank (hard-constraint failures always shown, never ranked above), each
// route expandable, dropped routes, sources with access status, export, revision with new information, and "转为行动项目"
// with a preview the person can trim. Every visible Chinese text goes through t(); server text through tx().
import {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import type {FormEvent,ReactNode} from 'react';
import {t,tx,fmtDate,currentLang} from '../poju/poju-i18n';
import {u,useU,useEvents,useSpace,newKey,ownMaterials,type UError} from './u-api';
import {DemoBanner,ErrorBox,Loading,Empty,Badge,When,Section} from './u-kit';
import {SelfTalk,Roundtable} from './u-explore-selves';
import {useProduct} from '../products/product-context';
import {moneyText} from '../../lib/unified/budget-logic';
import {SCALE,STAGES,toMinor,money,type Constraint} from '../../lib/unified/explore-logic';
import {describeConstraint,REVERSIBILITY,TIER,CLAIM_STATUS,STANCE,KIND_LABEL,STATE_TEXT,DIAG_LABEL,BLOCKER_LABEL,RECEIPT_KIND,RECEIPT_STATUS,FACT_LABEL,factSource,GATE_STATE} from '../../lib/unified/explore-report';
import './unified.css';
import './u-explore.css';

type Go=(hash:string)=>void;
const TERMINAL=['completed','completed_with_gaps','failed','cancelled'];
const PRE=['draft','needs_critical_input','ready'];
const STAGE_TEXT:Record<string,string>={understand:'理解条件',expand:'构造候选',dedupe:'去掉重复',screen:'筛除不可行',research:'查证信息',diagnose:'诊断卡点',constraints:'核对硬约束',review:'对抗复核',merge:'归并方案',deliver:'生成交付'};
const BRANCH_TEXT:Record<string,string>={planned:'计划中',generated:'已生成（未筛选）',duplicate:'重复',screened_out:'筛选排除',evaluated:'通过筛选',rejected:'复核淘汰',kept:'深入查证',merged:'已合并',completed:'有效候选'};
const STOP_TEXT:Record<string,string>={PROVIDER_UNAVAILABLE:'AI 服务不可用或尚未连接，探索在这里停下。',BUDGET_EXCEEDED:'金额上限已用完，没有再发起新的调用。',BUDGET_UNCONFIGURED:'还没有设置价格和金额上限，不能发起付费调用。',PRICE_MISSING:'价格表里没有当前模型的价格，不能发起付费调用。',
 CALL_LIMIT:'模型调用次数到了这次探索的上限。',SEARCH_LIMIT:'检索次数到了这次探索的上限。',DEADLINE:'到了这次探索设定的截止时间。',VALIDATION_FAILED:'AI 的输出不符合格式，没有采用。',DEMO_ONLY:'示例空间里没有这一步的示例。'};
const KINDS:[Constraint['kind'],string][]=[['budget_max','预算上限'],['weekly_hours_max','每周时间上限'],['deadline','最晚完成日期'],['income_floor','期间收入底线'],['eligibility','资格条件'],['avoid','想避免的结果']];
const CURRENCIES=['JPY','CNY','USD','EUR','KRW','GBP'];
const SITUATION_KINDS=['fact','preference','constraint','inference','unknown','self_judgment'];
const stateLabel=(s:string)=>t(STATE_TEXT[s]??s);
const desc=(k:Constraint)=>k.label||describeConstraint(k,t);
/** Sample-space content is stored in Chinese and has catalog entries, so it is shown in the page language. Real content
 *  (the person's own words, AI text) is shown exactly as written. */
const SampleCtx=createContext(false);
function useC(){const demo=useContext(SampleCtx);return useCallback((v:string|null|undefined)=>v==null?'':demo?tx(v):v,[demo]);}
const pct=(x:number)=>Math.round((x??0)*100)+'%';
const withSpace=(url:string,demo:boolean)=>demo?url+(url.includes('?')?'&':'?')+'space=demo':url;
function useBusy(){const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 const run=useCallback(async(fn:()=>Promise<unknown>)=>{setBusy(true);setErr(null);try{await fn();return true;}catch(e){setErr(e as UError);return false;}finally{setBusy(false);}},[]);return{busy,err,setErr,run};}
function range(a:number|null|undefined,b:number|null|undefined,f:(n:number)=>string){if(a==null&&b==null)return t('未知');if(a!=null&&b!=null)return a===b?f(a):f(a)+'–'+f(b);return a!=null?t('至少 {v}',{v:f(a)}):t('最多 {v}',{v:f(b!)});}
const costText=(x:any)=>range(x.needs.cost.min,x.needs.cost.max,n=>money(n,x.needs.cost.currency));
const monthsText=(x:any)=>range(x.needs.months.min,x.needs.months.max,n=>t('{n} 个月',{n}));
const hoursText=(x:any)=>range(x.needs.weeklyHours.min,x.needs.weeklyHours.max,n=>t('每周 {n} 小时',{n}));

// ——— home ————————————————————————————————————————————————————————————————
export function ExploreHome({go}:{go:Go}){
 return <div className="pj-page ux">
  <DemoBanner/>
  <header className="ux-head"><h1>{t('探索方向')}</h1>
   <p className="pj-muted">{t('说说你现在的处境和犹豫，一句话就可以开始。系统先整理你的话，你确认后，再在设定的预算里展开、查证、比较不同路线，最后交付一份可以下载的决策包。')}</p></header>
  <StartForm go={go}/>
  <RunList go={go}/>
 </div>;
}

function StartForm({go}:{go:Go}){
 const cases=useU<any>('/cases');const cfg=useU<any>('/settings/budget');
 const [statement,setStatement]=useState(''),[caseId,setCaseId]=useState(''),[title,setTitle]=useState('');
 const [constraints,setConstraints]=useState<Constraint[]>([]),[avoid,setAvoid]=useState<string[]>([]),[resources,setResources]=useState('');
 const [scale,setScale]=useState<Scale>({requested:SCALE.default,money:'',maxCalls:'',maxSearches:'',deadlineMinutes:''});
 const key=useRef<string|null>(null);const b=useBusy();
 const currency=cfg.data?.config?.currency??'USD';
 const submit=async(e:FormEvent)=>{e.preventDefault();if(statement.trim().length<2||b.busy)return;
  key.current=key.current??newKey();
  await b.run(async()=>{try{
   const r=await u<any>('POST','/explorations/understand',{statement:statement.trim(),...(caseId?{caseId}:{}),...(title.trim()?{title:title.trim()}:{}),constraints,avoid,resources,requested:scale.requested,...budgetBody(scale,currency)},{idem:key.current!});
   key.current=null;go('#/explore/'+r.run.id);
  }catch(x){if((x as UError).code!=='NETWORK')key.current=null;throw x;}});};
 return <form className="pj-card ux-start" onSubmit={submit} aria-labelledby="ux-start-h">
  <h2 id="ux-start-h">{t('开始一次探索')}</h2>
  <label className="pj-field"><span>{t('你的处境和犹豫')}</span>
   <textarea value={statement} onChange={e=>setStatement(e.target.value)} rows={4} maxLength={4000} required placeholder={t('例如：我做了三年运营，想转做数据分析，但不知道先学习还是直接换岗。')}/></label>
  <details className="ux-more"><summary>{t('可选：事项、资料、限制、规模和预算')}</summary>
   <div className="ux-grid2">
    <label className="pj-field"><span>{t('选择事项')}</span><select value={caseId} onChange={e=>setCaseId(e.target.value)}>
     <option value="">{t('新建一个事项（用这句话做标题）')}</option>{(cases.data?.cases??[]).map((c:any)=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
    <label className="pj-field"><span>{t('标题（可选）')}</span><input value={title} maxLength={120} onChange={e=>setTitle(e.target.value)}/></label>
   </div>
   {caseId?<CaseMaterials caseId={caseId}/>:<p className="pj-muted">{t('新事项建立后，可以在下一页为它选择资料。')}</p>}
   <ConstraintsEditor value={constraints} onChange={setConstraints}/>
   <ListEditor label={t('想避免的结果')} hint={t('例如：辞职、借钱、搬到别的城市。会作为硬约束检查。')} value={avoid} onChange={setAvoid} max={10}/>
   <label className="pj-field"><span>{t('可以投入的资源（可选）')}</span><textarea rows={2} maxLength={1000} value={resources} onChange={e=>setResources(e.target.value)} placeholder={t('例如：每周晚上有 6 小时，有少量储蓄。')}/></label>
   <ScaleBudget value={scale} onChange={setScale} currency={currency}/>
  </details>
  <ErrorBox error={b.err}/>
  <div className="u-actions"><button className="pj-btn primary" disabled={b.busy||statement.trim().length<2}>{b.busy?t('正在提交…'):t('整理我的处境')}</button>
   <span className="pj-muted">{t('这一步只整理你的话，不会开始探索；开始前你会看到范围、预算和估算。')}</span></div>
 </form>;
}

/** Also the list on the 破局AI home (2026-11-13), under its own title and empty text. */
export function RunList({go,title,empty}:{go:Go;title?:string;empty?:string}){
 const {data,error,reload}=useU<any>('/explorations');
 return <Section title={title??t('我的探索')}>
  <ErrorBox error={error} onRetry={reload}/>
  {!data&&!error&&<Loading/>}
  {data&&(data.runs.length?<ul className="u-list ux-runs">{data.runs.map((r:any)=><li key={r.id}>
   <a href={'#/explore/'+r.id} onClick={e=>{e.preventDefault();go('#/explore/'+r.id);}}><b>{r.demo?tx(r.title):r.title}</b></a>
   <span className="pj-muted">{r.runVersion>1?t('第 {v} 版',{v:r.runVersion})+' · ':''}{t('计划 {n}，已生成 {g}，有效候选 {c}',{n:r.requested,g:r.counts.generated,c:r.counts.completed})}</span>
   <Badge state={r.state} label={stateLabel(r.state)}/><When at={r.updatedAt}/></li>)}</ul>
   :<Empty title={empty??t('还没有探索')}><p>{t('在上面写一句话就能开始。想先看看完整流程，可以打开示例空间。')}</p></Empty>)}
 </Section>;
}

// ——— shared editors ——————————————————————————————————————————————————————
type Scale={requested:number;money:string;maxCalls:string;maxSearches:string;deadlineMinutes:string};
function budgetBody(s:Scale,currency:string){const b:any={};
 if(s.money.trim())b.money=Math.round(Number(s.money)*1e6);if(s.maxCalls.trim())b.maxCalls=Number(s.maxCalls);if(s.maxSearches.trim())b.maxSearches=Number(s.maxSearches);if(s.deadlineMinutes.trim())b.deadlineMinutes=Number(s.deadlineMinutes);
 void currency;return Object.keys(b).length?{budget:b}:{};}
function ScaleBudget({value,onChange,currency,preset}:{value:Scale;onChange:(s:Scale)=>void;currency:string;preset?:any}){
 const set=(k:keyof Scale,v:string|number)=>onChange({...value,[k]:v});
 return <fieldset className="ux-fieldset"><legend>{t('规模和这次的预算')}</legend>
  <label className="pj-field"><span>{t('逻辑分支数（{min}–{max}，默认 {d}）',{min:SCALE.min,max:SCALE.max,d:SCALE.default})}</span>
   <input type="number" min={SCALE.min} max={SCALE.max} step={10} value={value.requested} onChange={e=>set('requested',Math.max(SCALE.min,Math.min(SCALE.max,Number(e.target.value)||SCALE.default)))}/></label>
  <p className="pj-muted ux-small">{t('这是容量目标，不是要凑满的数量：新生成的分支大多重复时会提前停止。一个分支是一条有明确假设、机制和前提的探索任务。')}</p>
  <div className="ux-grid4">
   <label className="pj-field"><span>{t('金额上限（{c}，可空）',{c:currency})}</span><input type="number" min={0} step="0.01" value={value.money} placeholder={preset?.money!=null?String(preset.money/1e6):t('用账户的单次上限')} onChange={e=>set('money',e.target.value)}/></label>
   <label className="pj-field"><span>{t('最多模型调用次数')}</span><input type="number" min={3} max={200} value={value.maxCalls} placeholder={preset?String(preset.maxCalls):t('自动')} onChange={e=>set('maxCalls',e.target.value)}/></label>
   <label className="pj-field"><span>{t('最多检索次数')}</span><input type="number" min={0} max={60} value={value.maxSearches} placeholder={preset?String(preset.maxSearches):t('自动')} onChange={e=>set('maxSearches',e.target.value)}/></label>
   <label className="pj-field"><span>{t('最长运行（分钟）')}</span><input type="number" min={5} max={720} value={value.deadlineMinutes} placeholder={preset?String(preset.deadlineMinutes):'60'} onChange={e=>set('deadlineMinutes',e.target.value)}/></label>
  </div></fieldset>;
}
function ListEditor({label,hint,value,onChange,max}:{label:string;hint?:string;value:string[];onChange:(v:string[])=>void;max:number}){
 const [draft,setDraft]=useState('');
 const add=()=>{const v=draft.trim();if(!v||value.includes(v)||value.length>=max)return;onChange([...value,v]);setDraft('');};
 return <div className="pj-field"><span>{label}</span>{hint&&<small className="pj-muted">{hint}</small>}
  {!!value.length&&<ul className="ux-chips">{value.map(v=><li key={v}><span>{v}</span><button type="button" className="pj-link" aria-label={t('删除「{v}」',{v})} onClick={()=>onChange(value.filter(x=>x!==v))}>×</button></li>)}</ul>}
  <div className="ux-inline"><input value={draft} maxLength={60} aria-label={label} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add();}}}/><button type="button" className="pj-btn" onClick={add} disabled={!draft.trim()}>{t('添加')}</button></div></div>;
}
function ConstraintsEditor({value,onChange}:{value:Constraint[];onChange:(v:Constraint[])=>void}){
 const c=useC();
 const [kind,setKind]=useState<Constraint['kind']>('budget_max');const [amount,setAmount]=useState(''),[currency,setCurrency]=useState('JPY'),[hours,setHours]=useState(''),[date,setDate]=useState(''),[per,setPer]=useState<'month'|'year'>('month'),[req,setReq]=useState(''),[status,setStatus]=useState<'met'|'not_met'|'unknown'>('unknown'),[label,setLabel]=useState('');
 const [err,setErr]=useState('');
 const add=()=>{setErr('');const id='c'+Date.now().toString(36);let k:any;
  if(kind==='budget_max'||kind==='income_floor'){const n=Number(amount);if(!(n>=0)||!amount.trim()){setErr(t('请填写金额。'));return;}k={id,kind,amount:toMinor(n,currency),currency,...(kind==='income_floor'?{per}:{})};}
  else if(kind==='weekly_hours_max'){const n=Number(hours);if(!(n>=0&&n<=168)||!hours.trim()){setErr(t('请填写 0–168 之间的小时数。'));return;}k={id,kind,hours:n};}
  else if(kind==='deadline'){if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){setErr(t('请选择日期。'));return;}k={id,kind,date};}
  else if(kind==='eligibility'){if(!req.trim()){setErr(t('请写下需要的资格。'));return;}k={id,kind,requirement:req.trim(),status};}
  else{if(!req.trim()){setErr(t('请写下想避免的结果。'));return;}k={id,kind,tag:req.trim().slice(0,60)};}
  k.label=label.trim()||describeConstraint(k,t);onChange([...value,k]);setAmount('');setHours('');setDate('');setReq('');setLabel('');};
 return <fieldset className="ux-fieldset"><legend>{t('必须满足的条件（硬约束）')}</legend>
  <p className="pj-muted ux-small">{t('硬约束按规则逐条核对：不满足的路线不会被推荐，说不清的标为“未知”，不会算作满足。')}</p>
  {value.length?<ul className="ux-cons">{value.map(k=><li key={k.id}><span>{c(desc(k))}</span><button type="button" className="pj-link" onClick={()=>onChange(value.filter(x=>x.id!==k.id))}>{t('删除')}</button></li>)}</ul>:<p className="pj-muted ux-small">{t('还没有硬约束。')}</p>}
  <div className="ux-cons-add">
   <label className="pj-field"><span>{t('类型')}</span><select value={kind} onChange={e=>setKind(e.target.value as Constraint['kind'])}>{KINDS.map(([k,l])=><option key={k} value={k}>{t(l)}</option>)}</select></label>
   {(kind==='budget_max'||kind==='income_floor')&&<><label className="pj-field"><span>{t('金额')}</span><input type="number" min={0} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
    <label className="pj-field"><span>{t('币种')}</span><select value={currency} onChange={e=>setCurrency(e.target.value)}>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></label></>}
   {kind==='income_floor'&&<label className="pj-field"><span>{t('周期')}</span><select value={per} onChange={e=>setPer(e.target.value as 'month'|'year')}><option value="month">{t('每月')}</option><option value="year">{t('每年')}</option></select></label>}
   {kind==='weekly_hours_max'&&<label className="pj-field"><span>{t('每周最多小时数')}</span><input type="number" min={0} max={168} value={hours} onChange={e=>setHours(e.target.value)}/></label>}
   {kind==='deadline'&&<label className="pj-field"><span>{t('日期')}</span><input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>}
   {(kind==='eligibility'||kind==='avoid')&&<label className="pj-field ux-grow"><span>{kind==='eligibility'?t('需要的资格'):t('想避免的结果')}</span><input value={req} maxLength={kind==='avoid'?60:200} onChange={e=>setReq(e.target.value)}/></label>}
   {kind==='eligibility'&&<label className="pj-field"><span>{t('你是否满足')}</span><select value={status} onChange={e=>setStatus(e.target.value as any)}><option value="met">{t('已满足')}</option><option value="not_met">{t('不满足')}</option><option value="unknown">{t('还不确定')}</option></select></label>}
   <label className="pj-field ux-grow"><span>{t('你的说法（可空）')}</span><input value={label} maxLength={200} onChange={e=>setLabel(e.target.value)}/></label>
   <button type="button" className="pj-btn" onClick={add}>{t('加入')}</button>
  </div>{err&&<p className="pj-error" role="alert">{err}</p>}
 </fieldset>;
}
function CaseMaterials({caseId,readOnly}:{caseId:string;readOnly?:boolean}){
 const ctx=useU<any>('/cases/'+caseId+'/context',[caseId]);const all=useU<any>(readOnly?null:'/materials');
 const [pick,setPick]=useState('');const b=useBusy();
 const linked:any[]=ctx.data?.materials??[];
 const free=ownMaterials<any>(all.data?.materials??[]).filter((m:any)=>!linked.some(x=>x.id===m.id));
 const link=()=>pick&&b.run(async()=>{await u('POST','/cases/'+caseId+'/links',{objectKind:'material',objectId:pick,purpose:t('探索方向')});setPick('');await ctx.reload();});
 const unlink=(m:any)=>b.run(async()=>{await u('DELETE','/cases/'+caseId+'/links/'+m.consentId);await ctx.reload();});
 return <fieldset className="ux-fieldset"><legend>{t('这次使用的资料')}</legend>
  <p className="pj-muted ux-small">{t('只有你为这个事项选的资料会被读取。开始探索时会冻结一份快照；只有解析完成的资料会进入快照。')}</p>
  <ErrorBox error={ctx.error||b.err}/>
  {linked.length?<ul className="ux-cons">{linked.map(m=><li key={m.id}><span>{m.title}</span>{m.parse?.state!=='parsed'&&<Badge state="warn" label={t('还没有解析完')}/>}{!readOnly&&<button type="button" className="pj-link" onClick={()=>void unlink(m)}>{t('不再使用')}</button>}</li>)}</ul>:<p className="pj-muted ux-small">{t('这个事项还没有使用任何资料。')}</p>}
  {!readOnly&&(free.length?<div className="ux-inline"><label className="pj-field ux-grow"><span>{t('从资料库选择')}</span><select value={pick} onChange={e=>setPick(e.target.value)}><option value="">{t('请选择')}</option>{free.map((m:any)=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
   <button type="button" className="pj-btn" disabled={!pick||b.busy} onClick={()=>void link()}>{t('用于这个事项')}</button></div>:<p className="pj-muted ux-small">{t('资料库里没有别的资料。可以在「账户设置 → 资料与授权」上传。')}</p>)}
 </fieldset>;
}

// ——— one run ——————————————————————————————————————————————————————————————
export function ExploreRun({id,go}:{id:string;go:Go}){
 const q=useU<any>('/explorations/'+id,[id]);const sp=useSpace();
 const sampleBanner=<DemoBanner onExit={()=>go('#/')}/>;
 const run=q.data?.run;
 const watching=!!run&&!TERMINAL.includes(run.state)&&!(run.state!=='draft'&&PRE.includes(run.state))&&!(run.state==='draft'&&run.understandState!=='pending');
 const [log,setLog]=useState<any[]>([]);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const reloadSoon=useCallback(()=>{if(timer.current)return;timer.current=setTimeout(()=>{timer.current=null;void q.reload();},1200);},[q.reload]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 useEvents(watching?'/explorations/'+id+'/events':null,e=>{setLog(l=>l.some(x=>x.seq===e.seq)?l:[...l,e].slice(-60));if(e.type!=='log')reloadSoon();});
 // safety net when the event stream cannot connect: re-read the real state now and then
 useEffect(()=>{if(!watching)return;const h=setInterval(()=>void q.reload(),15000);return()=>clearInterval(h);},[watching,q.reload]);
 if(q.error&&!run)return <div className="pj-page ux">{sampleBanner}<Back go={go}/><ExploreWorkspaceOrigin id={id}/><ErrorBox error={q.error} onRetry={q.reload}/></div>;
 if(!run)return <div className="pj-page ux">{sampleBanner}<Back go={go}/><Loading/></div>;
 return <SampleCtx.Provider value={!!run.demo}><div className="pj-page ux">
  {sampleBanner}<Back go={go}/>
  <ExploreWorkspaceOrigin id={id}/><header className="ux-head"><h1>{run.demo?tx(run.title):run.title}</h1>
   <div className="ux-meta"><Badge state={run.state} label={stateLabel(run.state)}/>{run.stage&&!PRE.includes(run.state)&&!TERMINAL.includes(run.state)&&<span className="pj-muted">{t('阶段：{stage}',{stage:t(STAGE_TEXT[run.stage]??run.stage)})}</span>}
    {run.runVersion>1&&<span className="pj-tag">{t('第 {v} 版',{v:run.runVersion})}</span>}{run.demo&&<span className="pj-tag">{t('示例内容')}</span>}<When at={run.createdAt}/></div>
   {q.data.previous&&<p className="pj-muted">{t('由第 {v} 版修订而来。',{v:q.data.previous.runVersion})} <a href={'#/explore/'+q.data.previous.id}>{t('查看上一版')}</a></p>}
   {!!q.data.revisions?.length&&<p className="pj-muted">{t('这一版保持只读。之后的版本：')} {q.data.revisions.map((r:any)=><a key={r.id} href={'#/explore/'+r.id} className="ux-gap">{t('第 {v} 版',{v:r.runVersion})}</a>)}</p>}
  </header>
  <ErrorBox error={q.error} onRetry={q.reload}/>{run.state==='cancelled'?<ResumeExploration id={id} onDone={()=>void q.reload()}/>:null}
  {run.revision&&<RevisionNote revision={run.revision}/>}
  {run.state==='draft'&&<Understanding q={q}/>}
  {(run.state==='needs_critical_input'||run.state==='ready')&&<Review key={run.version} q={q}/>}
  {!PRE.includes(run.state)&&!TERMINAL.includes(run.state)&&run.understanding&&<CurrentUnderstanding run={run}/>}
  {!PRE.includes(run.state)&&!TERMINAL.includes(run.state)&&<><Progress data={q.data} log={log} reload={q.reload}/>
   <details className="ux-partial"><summary>{t('查看已经得到的部分结果')}</summary><Report id={id} run={run} go={go} demo={sp==='demo'}/></details></>}
  {TERMINAL.includes(run.state)&&(run.state==='completed'||run.state==='completed_with_gaps')&&run.startedAt?<><Report id={id} run={run} go={go} demo={sp==='demo'}/><Outcome data={q.data}/><Revise run={run} go={go}/></>:null}
  {TERMINAL.includes(run.state)&&!((run.state==='completed'||run.state==='completed_with_gaps')&&run.startedAt)?<><Outcome data={q.data}/>{run.startedAt&&<Report id={id} run={run} go={go} demo={sp==='demo'}/>}<Revise run={run} go={go}/></>:null}
 </div></SampleCtx.Provider>;
}
/** v3 B02 (2026-11-14): while the run goes on, what the system took the situation to be — the person's own words first,
 *  then what is being decided, the hard conditions, and the unknowns it is going ahead with (marked 待核). */
function CurrentUnderstanding({run}:{run:any}){
 const c=useC();const u=run.understanding;const missing:any[]=u?.missing??[];
 return <Section title={t('目前这样理解')}>
  <dl className="u-kv">
   <dt>{t('你说的')}</dt><dd className="ux-quote">{c(run.statement)}</dd>
   {u.decide?<><dt>{t('要决定的')}</dt><dd>{c(u.decide)}</dd></>:null}
   {run.constraints?.length||run.avoid?.length?<><dt>{t('当作硬条件的')}</dt><dd><ul className="ux-list">{(run.constraints??[]).map((k:any)=><li key={k.id}>{c(k.label||describeConstraint(k,(s:string,v?:Record<string,string|number>)=>t(s,v)))}</li>)}{(run.avoid??[]).map((a:string,i:number)=><li key={'a'+i}>{t('不想要：{x}',{x:c(a)})}</li>)}</ul></dd></>:<><dt>{t('当作硬条件的')}</dt><dd className="pj-muted">{t('没有从你的话里找到硬条件。')}</dd></>}
   {u.compare?.length?<><dt>{t('比较时看')}</dt><dd>{u.compare.map((x:string)=>c(x)).join(currentLang()==='en'?', ':'、')}</dd></>:null}
  </dl>
  {missing.length?<><h3 className="ux-h3">{t('还不知道的条件')}</h3><ul className="ux-list">{missing.map((m:any)=>{const a=run.answers?.[m.id];return <li key={m.id}><b>{c(m.text)}</b>{m.critical?<span className="pj-tag">{t('会改变路线')}</span>:null}
    <span className="pj-muted"> · {a?.answer?t('你的回答：{a}',{a:c(a.answer)}):a?.assume?(a.auto?tx(a.assume):c(a.assume)):m.assumption?t('暂按：{a}',{a:c(m.assumption)}):t('先不假设')}</span></li>;})}</ul>
   <p className="pj-muted">{t('这些条件先按暂定处理，报告里会标为待核。跑完以后可以补充新信息，生成新版本。')}</p></>:null}
 </Section>;
}
function Back({go}:{go:Go}){const own=useProduct()==='poju';return <p><a href="#/explore" onClick={e=>{e.preventDefault();go('#/explore');}}>{own?t('← 我的破局'):t('← 全部探索')}</a></p>;}
function RevisionNote({revision}:{revision:any}){
 const c=useC();
 return <Section title={t('这一版和上一版的差异')}><ul className="ux-list">{revision.summary.map((s:string,i:number)=><li key={i}>{tx(s)}</li>)}</ul>
  {revision.affected.length?<><p>{t('按新的条件重新核对，上一版里受影响的路线：')}</p><ul className="ux-list">{revision.affected.map((a:any)=><li key={a.candidateId}><b>{c(a.title)}</b>：{t(TIER[a.before]??a.before)} → {t(TIER[a.after]??a.after)} <span className="pj-muted">（{a.constraints.join('、')}）</span></li>)}</ul></>:<p className="pj-muted">{t('上一版的路线在硬约束核对上没有变化。')}</p>}</Section>;
}

function Understanding({q}:{q:any}){
 const run=q.data.run;const b=useBusy();
 const retry=()=>b.run(async()=>{await u('POST','/explorations/'+run.id+'/understand',{},{idem:newKey()});await q.reload();});
 const cancel=()=>{if(confirm(t('放弃这次探索？已经整理的内容会保留为已取消。')))void b.run(async()=>{await u('POST','/explorations/'+run.id+'/cancel');await q.reload();});};
 const job=(q.data.jobs??[]).find((j:any)=>j.kind==='exploration.understand');
 if(run.understandState==='failed'){const e=run.understandError??{};
  return <div className="pj-card ux-state" role="alert"><h2>{t('处境没有整理完')}</h2>
   <p>{t(STOP_TEXT[e.code]??'整理时出了问题。')}</p>{e.message&&<p className="pj-muted">{tx(e.message)}</p>}
   {e.code==='PROVIDER_UNAVAILABLE'&&<p>{t('AI 尚未连接时不会用预设文字冒充结果。可以先打开示例空间看看完整流程，或者在接通后重试。')}</p>}
   {(e.code==='BUDGET_UNCONFIGURED'||e.code==='PRICE_MISSING')&&<p><a href="#/settings/usage">{t('去「用量与预算」填写价格和上限')}</a></p>}
   <ErrorBox error={b.err}/><div className="u-actions"><button type="button" className="pj-btn primary" disabled={b.busy} onClick={()=>void retry()}>{t('重新整理')}</button><button type="button" className="pj-btn" onClick={cancel}>{t('放弃这次探索')}</button></div>
   <StartPanel q={q} dirty={false}/></div>;}
 return <div className="pj-card ux-state" aria-live="polite"><h2>{t('正在整理你的处境')}</h2>
  <p>{t('从你的话和选用的资料里分出事实、偏好、约束、推断和未知，并写出这次要决定什么。只问会改变路线筛选的关键问题。')}</p>
  <p className="pj-muted">{job?t('后台任务：{state}',{state:t(job.state==='running'?'正在运行':job.state==='queued'?'排队中':job.state)}):t('后台任务已登记。')}{job?.error&&<> · {tx(job.error)}</>}</p>
  <ErrorBox error={b.err}/><button type="button" className="pj-btn" onClick={cancel}>{t('放弃这次探索')}</button></div>;
}

function Review({q}:{q:any}){
 const run=q.data.run;const b=useBusy();const c=useC();
 const [sit,setSit]=useState<any[]>((run.situation??[]).map((x:any)=>run.demo?{...x,text:c(x.text)}:x));
 const [und,setUnd]=useState(run.understanding?{decide:c(run.understanding.decide),constraints:run.understanding.constraints,compare:run.understanding.compare.map(c)}:null);
 const [answers,setAnswers]=useState<Record<string,{answer:string;assume:string}>>(()=>Object.fromEntries((run.understanding?.missing??[]).map((m:any)=>[m.id,{answer:run.answers[m.id]?.answer??'',assume:run.answers[m.id]?.assume??''}])));
 const [cons,setCons]=useState<Constraint[]>(run.constraints),[avoid,setAvoid]=useState<string[]>(run.avoid),[resources,setResources]=useState(run.resources);
 const [scale,setScale]=useState<Scale>({requested:run.requested,money:run.budget.money!=null?String(run.budget.money/1e6):'',maxCalls:String(run.budget.maxCalls),maxSearches:String(run.budget.maxSearches),deadlineMinutes:String(run.budget.deadlineMinutes)});
 const [dirty,setDirty]=useState(false);const touch=<T,>(f:(v:T)=>void)=>(v:T)=>{f(v);setDirty(true);};
 const [dismiss,setDismiss]=useState<string[]>([]);
 const missing:any[]=run.understanding?.missing??[];
 const save=async()=>{const ok=await b.run(async()=>{
  const num=(v:string,fallback:number)=>v.trim()===''||!Number.isFinite(Number(v))?fallback:Number(v);
  const budget:any={maxCalls:num(scale.maxCalls,run.budget.maxCalls),maxSearches:num(scale.maxSearches,run.budget.maxSearches),deadlineMinutes:num(scale.deadlineMinutes,run.budget.deadlineMinutes),money:scale.money.trim()?Math.round(Number(scale.money)*1e6):null};
  await u('PATCH','/explorations/'+run.id,{version:run.version,situation:sit.map(s=>({id:s.id,text:s.text,kind:s.kind,confirmed:s.confirmed})),...(und?{understanding:und}:{}),
   answers:missing.map(m=>({id:m.id,answer:answers[m.id]?.answer.trim()||null,assume:answers[m.id]?.assume.trim()||null})),constraints:cons,avoid,resources,requested:scale.requested,budget,...(dismiss.length?{dismissSuggestions:dismiss}:{})});});
  if(ok){setDirty(false);await q.reload();}};
 const suggestions=(run.suggestions??[]).filter((s:Constraint)=>!dismiss.includes(s.id)&&!cons.some(k=>k.id===s.id));
 const conflict=b.err?.code==='VERSION_CONFLICT';
 return <>
  {missing.some(m=>m.critical)&&<Section title={t('需要你回答的关键问题')}>
   <p className="pj-muted">{t('只有会改变路线筛选或安全边界的问题才会问。不知道答案也可以：写下先按什么假设探索。')}</p>
   {missing.filter(m=>m.critical).map(m=><div key={m.id} className="pj-card ux-q"><p><b>{c(m.text)}</b></p>{m.why&&<p className="pj-muted ux-small">{t('为什么问：{why}',{why:c(m.why)})}</p>}
    <label className="pj-field"><span>{t('你的回答')}</span><textarea rows={2} maxLength={600} value={answers[m.id]?.answer??''} onChange={e=>touch(setAnswers)({...answers,[m.id]:{...answers[m.id],answer:e.target.value}})}/></label>
    <label className="pj-field"><span>{t('或者：先按这个假设探索')}</span><input maxLength={300} value={answers[m.id]?.assume??''} onChange={e=>touch(setAnswers)({...answers,[m.id]:{...answers[m.id],assume:e.target.value}})}/></label></div>)}
  </Section>}
  <Section title={t('系统对你处境的整理')}>
   <p className="pj-muted">{t('请检查。推断不是事实：没有逐字出处的内容只能是推断；你可以改正、确认、删除或补充。AI 不会替你确认任何一条。')}</p>
   {!!run.situationNotes?.length&&<ul className="ux-notes">{run.situationNotes.map((n:any,i:number)=><li key={i}>{tx(n.message)}</li>)}</ul>}
   <SituationEditor items={sit} onChange={touch(setSit)}/>
  </Section>
  {und&&<Section title={t('任务理解')}>
   <label className="pj-field"><span>{t('这次要决定什么')}</span><textarea rows={2} maxLength={400} value={und.decide} onChange={e=>touch(setUnd)({...und,decide:e.target.value})}/></label>
   <ListEditor label={t('优先比较的方面')} value={und.compare} onChange={v=>touch(setUnd)({...und,compare:v})} max={8}/>
   {!!missing.filter(m=>!m.critical).length&&<><h3 className="ux-h3">{t('带着假设探索的未知点')}</h3><ul className="ux-list">{missing.filter(m=>!m.critical).map(m=><li key={m.id}>{c(m.text)} — <span className="pj-muted">{t('假设：{a}',{a:answers[m.id]?.assume||c(m.assumption)||t('未写明')})}</span></li>)}</ul></>}
  </Section>}
  <Section title={t('限制和资源')}>
   {!!suggestions.length&&<div className="ux-suggest"><p>{t('从你的话里整理出的数字限制（采用后才会检查）：')}</p><ul className="ux-cons">{suggestions.map((s:Constraint)=><li key={s.id}><span>{c(desc(s))}</span>
    <button type="button" className="pj-link" onClick={()=>{touch(setCons)([...cons,s]);}}>{t('采用')}</button><button type="button" className="pj-link" onClick={()=>{touch(setDismiss)([...dismiss,s.id]);}}>{t('不采用')}</button></li>)}</ul></div>}
   <ConstraintsEditor value={cons} onChange={touch(setCons)}/>
   <ListEditor label={t('想避免的结果')} value={avoid} onChange={touch(setAvoid)} max={10}/>
   <label className="pj-field"><span>{t('可以投入的资源')}</span><textarea rows={2} maxLength={1000} value={resources} onChange={e=>touch(setResources)(e.target.value)}/></label>
   <CaseMaterials caseId={run.caseId}/>
   <ScaleBudget value={scale} onChange={touch(setScale)} currency={run.budget.currency} preset={run.budget}/>
  </Section>
  <div className="ux-savebar" role="region" aria-label={t('保存修改')}>
   <ErrorBox error={b.err}/>{conflict&&<button type="button" className="pj-btn" onClick={()=>void q.reload()}>{t('刷新（会丢掉这里没保存的修改）')}</button>}
   <button type="button" className="pj-btn primary" disabled={!dirty||b.busy} onClick={()=>void save()}>{b.busy?t('正在保存…'):dirty?t('保存修改'):t('已保存')}</button>
  </div>
  <StartPanel q={q} dirty={dirty}/>
 </>;
}
function SituationEditor({items,onChange}:{items:any[];onChange:(v:any[])=>void}){
 const [text,setText]=useState(''),[kind,setKind]=useState('fact');
 const set=(i:number,p:any)=>onChange(items.map((x,j)=>j===i?{...x,...p}:x));
 return <div className="ux-sit">
  {SITUATION_KINDS.map(k=>{const xs=items.map((x,i)=>({x,i})).filter(({x})=>x.kind===k);if(!xs.length)return null;
   return <div key={k} className="ux-sit-group"><h3 className="ux-h3">{t(KIND_LABEL[k])}</h3><ul>{xs.map(({x,i})=><li key={x.id??i} className={'ux-sit-item ux-k-'+x.kind}>
    <input aria-label={t('内容')} value={x.text} maxLength={400} onChange={e=>set(i,{text:e.target.value})}/>
    <select aria-label={t('类型')} value={x.kind} onChange={e=>set(i,{kind:e.target.value})}>{SITUATION_KINDS.map(s=><option key={s} value={s}>{t(KIND_LABEL[s])}</option>)}</select>
    <label className="u-check"><input type="checkbox" checked={!!x.confirmed} onChange={e=>set(i,{confirmed:e.target.checked})}/>{t('我确认')}</label>
    <button type="button" className="pj-link" onClick={()=>onChange(items.filter((_,j)=>j!==i))}>{t('删除')}</button>
    <span className="pj-muted ux-src">{x.source?.quote?t('出处：“{q}”',{q:x.source.quote}):x.source?.gone?t('出处的资料已删除，原文不再显示'):x.editedByUser?t('你写的'):t('没有逐字出处')}</span></li>)}</ul></div>;})}
  {!items.length&&<p className="pj-muted">{t('还没有整理出的条目。')}</p>}
  <div className="ux-inline"><label className="pj-field ux-grow"><span>{t('补充一条')}</span><input value={text} maxLength={400} onChange={e=>setText(e.target.value)}/></label>
   <label className="pj-field"><span>{t('类型')}</span><select value={kind} onChange={e=>setKind(e.target.value)}>{SITUATION_KINDS.map(s=><option key={s} value={s}>{t(KIND_LABEL[s])}</option>)}</select></label>
   <button type="button" className="pj-btn" disabled={!text.trim()} onClick={()=>{onChange([...items,{text:text.trim(),kind,confirmed:true,editedByUser:true}]);setText('');}}>{t('添加')}</button></div>
 </div>;
}

function StartPanel({q,dirty}:{q:any;dirty:boolean}){
 const c=useC();
 const run=q.data.run;const est=useU<any>('/explorations/'+run.id+'/estimate',[run.version]);const b=useBusy();const key=useRef<string|null>(null);
 const e=est.data;const model=e?.health?.model;
 const notConnected=!!model&&!model.configured;
 const notPriced=!!e&&!e.demo&&model?.kind==='openai'&&(!e.priced||!e.budgeted);
 const open=(run.openQuestions??[]).length>0;
 const disabled=b.busy||dirty||open||notConnected||notPriced||(run.state==='draft'&&run.understandState==='pending');
 const start=()=>b.run(async()=>{key.current=key.current??newKey();try{await u('POST','/explorations',{runId:run.id},{idem:key.current});key.current=null;await q.reload();}catch(x){if((x as UError).code!=='NETWORK')key.current=null;throw x;}});
 const cancel=()=>{if(confirm(t('放弃这次探索？已经整理的内容会保留为已取消。')))void b.run(async()=>{await u('POST','/explorations/'+run.id+'/cancel');await q.reload();});};
 const mats=(q.data.materials??[]).filter((m:any)=>m.parse?.state==='parsed').length;
 return <section className="pj-card ux-confirm" aria-labelledby="ux-confirm-h"><h2 id="ux-confirm-h">{t('开始前确认')}</h2>
  <dl className="u-kv">
   <dt>{t('要决定什么')}</dt><dd>{c(run.understanding?.decide||run.question)}</dd>
   <dt>{t('研究范围')}</dt><dd>{t('最多 {n} 个逻辑分支，先展开不同策略，再去重、筛选；其中最有希望的几条会检索公开来源并核对原文，写成候选路线，最后比较和复核。',{n:run.requested})}</dd>
   <dt>{t('硬约束')}</dt><dd>{run.constraints.length+run.avoid.length?[...run.constraints.map((k:Constraint)=>c(desc(k))),...run.avoid.map((a:string)=>t('避免：{tag}',{tag:c(a)}))].join('；'):t('没有')}</dd>
   <dt>{t('使用的资料')}</dt><dd>{t('{n} 份（开始时冻结快照）',{n:mats})}</dd>
   <dt>{t('预算预设')}</dt><dd>{[run.budget.money!=null?t('金额上限 {m}',{m:moneyText(run.budget.money,run.budget.currency)}):t('金额按账户的单次上限'),t('最多 {n} 次模型调用',{n:run.budget.maxCalls}),t('最多 {n} 次检索',{n:run.budget.maxSearches}),t('最长 {n} 分钟',{n:run.budget.deadlineMinutes})].join(' · ')}</dd>
   <dt>{t('估算')}</dt><dd>{!e?(est.error?<ErrorBox error={est.error}/>:t('正在估算…')):e.demo?t('示例空间不产生费用。'):!e.priced?t('价格未配置，无法估算费用。'):
    <>{t('约 {low} – {high}（预计 {a}–{b} 次调用）',{low:moneyText(e.range.low,e.range.currency),high:moneyText(e.range.high,e.range.currency),a:e.calls.min,b:e.calls.max})}<br/><small className="pj-muted">{tx(e.note)}</small></>}</dd>
  </dl>
  <p className="pj-muted">{t('这次只研究、生成和整理，不替你投递、交易或联系任何人。关掉页面不会停止；随时可以取消，取消后不再发起新的调用，已经发生的费用照实记录。')}</p>
  {notConnected&&<p className="pj-warn" role="alert">{t('AI 尚未连接：现在启动只会得到“失败”。可以先在示例空间看看完整流程。')}</p>}
  {notPriced&&<p className="pj-warn" role="alert">{t('还没有设置价格表或金额上限，不能发起付费调用。')} <a href="#/settings/usage">{t('去「用量与预算」设置')}</a></p>}
  {e&&!e.health?.search?.connected&&!e.demo&&<p className="pj-muted">{t('网页检索没有连接：来源不会被核对，结果里的证据覆盖会是 0。')}</p>}
  {open&&<p className="pj-warn">{t('还有关键问题没有回答。')}</p>}{dirty&&<p className="pj-warn">{t('先保存修改，再开始。')}</p>}
  <ErrorBox error={b.err}/>
  <div className="u-actions"><button type="button" className="pj-btn primary" disabled={disabled} onClick={()=>void start()}>{b.busy?t('正在启动…'):t('开始探索')}</button><button type="button" className="pj-btn" onClick={cancel}>{t('放弃这次探索')}</button></div>
 </section>;
}

function Progress({data,log,reload}:{data:any;log:any[];reload:()=>void}){
 const run=data.run,c=run.counts,p=data.progress,sp=data.spend,v3=data.v3;const b=useBusy();
 const cancel=()=>{if(confirm(t('取消这次探索？正在进行的调用结束后停止，不再发起新的调用；已经完成的部分保留。')))void b.run(async()=>{await u('POST','/explorations/'+run.id+'/cancel');reload();});};
 const at=STAGES.indexOf(run.stage);const job=(data.jobs??[]).find((j:any)=>j.kind==='exploration.run');
 const waiting=job&&job.state==='queued'&&job.errorClass;
 return <section className="pj-card ux-progress" aria-labelledby="ux-prog-h"><h2 id="ux-prog-h">{t('进度')}</h2>
  <ol className="ux-stages">{STAGES.map((s,i)=><li key={s} data-state={run.state==='queued'?'todo':i<at?'done':i===at?'now':'todo'} aria-current={i===at&&run.state!=='queued'?'step':undefined}>{t(STAGE_TEXT[s])}</li>)}</ol>
  {run.state==='queued'&&<p className="pj-muted">{t('已排队，等后台任务开始。')}</p>}
  <dl className="ux-counts" aria-live="polite">
   <div><dt>{t('计划视角')}</dt><dd>{c.requested}</dd></div><div><dt>{t('已生成')}</dt><dd>{c.generated}</dd></div><div><dt>{t('其中重复')}</dt><dd>{c.duplicates}</dd></div>
   <div><dt>{t('已处理')}</dt><dd>{c.evaluated}</dd></div><div><dt>{t('排除')}</dt><dd>{c.rejected}</dd></div><div><dt>{t('有效候选')}</dt><dd>{p.candidates}</dd></div>
   <div><dt>{t('证据覆盖')}</dt><dd>{p.claims?t('{a}/{b} 条主张',{a:p.claimsChecked,b:p.claims}):t('还没有')}</dd></div><div><dt>{t('来源')}</dt><dd>{t('{a}/{b} 个能打开',{a:p.sourcesOk,b:p.sources})}</dd></div>
   <div><dt>{t('模型调用')}</dt><dd>{c.calls} / {run.budget.maxCalls}</dd></div><div><dt>{t('检索')}</dt><dd>{c.searches} / {run.budget.maxSearches}</dd></div>
   <div><dt>{t('实际花费')}</dt><dd>{moneyText(sp.spent,sp.currency)}{sp.held>sp.spent?<small className="pj-muted"> {t('（占用 {m}）',{m:moneyText(sp.held,sp.currency)})}</small>:null}</dd></div>
   {v3?<>
    <div><dt>{t('规则裁掉')}</dt><dd>{v3.pruned}</dd></div>
    <div><dt>{t('深入评估')}</dt><dd>{t('已完成 {b} / 选出 {a} 条',{a:v3.selected,b:v3.finished})}</dd></div>
    <div><dt>{t('独立来源组')}</dt><dd>{t('{g} 组（读到 {n} 个来源）',{g:v3.sourceGroups,n:v3.sourcesRead})}</dd></div>
    <div><dt>{t('失败的调用')}</dt><dd>{v3.failedCalls}</dd></div>
    <div><dt>{t('并发上限')}</dt><dd>{v3.maxParallel}</dd></div>
    {v3.elapsedMs!==null?<div><dt>{t('用时')}</dt><dd>{t('{m} 分钟',{m:Math.max(0,Math.round(v3.elapsedMs/60000))})}</dd></div>:null}
   </>:null}
  </dl>
  <p className="pj-muted ux-small">{t('“已生成”只表示建立了探索任务，不表示已经核实。只有检索并在原文里核对到摘录的主张才算有来源支持。')}</p>
  {waiting&&<p className="pj-warn">{t('上一步暂时失败（{why}），会在 {at} 自动重试。',{why:tx(job.error??job.errorClass),at:fmtDate(job.runAfter,true)})}</p>}
  {run.cancelRequested?<p className="pj-warn" role="status">{t('正在取消：等正在进行的调用结束。')}</p>:<button type="button" className="pj-btn" disabled={b.busy} onClick={cancel}>{t('取消探索')}</button>}
  <ErrorBox error={b.err}/>
  {!!log.length&&<details className="ux-log"><summary>{t('运行记录（{n} 条）',{n:log.length})}</summary><ol>{log.slice().reverse().map(e=><li key={e.seq}><time>{fmtDate(e.data.at,true)}</time> {eventText(e)}</li>)}</ol></details>}
 </section>;
}
function eventText(e:any):ReactNode{const d=e.data;
 switch(d.type){
  case 'stage':return t('进入阶段：{stage}',{stage:t(STAGE_TEXT[d.stage]??d.stage)});
  case 'state':return t('状态：{state}',{state:stateLabel(d.state)});
  case 'counts':return t('已生成 {g}，重复 {d}，已处理 {e}',{g:d.generated,d:d.duplicates,e:d.evaluated});
  case 'branch':return t('第 {w} 轮：新增 {a} 个分支，其中 {u} 个不重复',{w:d.wave,a:d.added,u:d.unique});
  case 'candidate':return t('写成候选路线：{title}',{title:d.title});
  case 'call':return d.ok?t('模型调用完成（{ms} 毫秒）',{ms:d.ms}):t('模型调用没有成功（{code}）',{code:d.code});
  case 'search':return d.ok?t('检索“{q}”：{n} 个结果',{q:d.query,n:d.hits}):t('检索“{q}”失败',{q:d.query});
  case 'done':return t('结束：{state}',{state:stateLabel(d.state)});
  default:return d.text?tx(d.text):d.type;
 }}

function Outcome({data}:{data:any}){
 const run=data.run,sp=data.spend;
 const head=run.state==='completed'?t('探索完成。'):run.state==='completed_with_gaps'?t('探索完成，但有缺口：下面列出没有做完的部分和原因。'):run.state==='cancelled'?t('已取消。已经完成的部分保留在下面，已经发生的费用照实记录。'):t('探索没有完成。');
 const done=run.state==='completed'||run.state==='completed_with_gaps';
 return <section className={'pj-card ux-outcome ux-'+run.state} role="status" id="ux-outcome"><h2>{done?t('运行情况'):head}</h2>{done&&run.state==='completed_with_gaps'?<p>{head}</p>:null}
  {run.state==='failed'&&<>{run.stopReason&&<p>{t(STOP_TEXT[run.stopReason.code]??'探索提前停止。')}</p>}{run.error&&<p className="pj-muted">{tx(run.error)}</p>}
   {(run.stopReason?.code==='PROVIDER_UNAVAILABLE'||/AI/.test(run.error??''))&&<p>{t('AI 尚未连接时不会用预设文字冒充结果。可以先打开示例空间看看完整流程，或者在接通后重试。')}</p>}
   {(run.stopReason?.code==='BUDGET_UNCONFIGURED'||run.stopReason?.code==='PRICE_MISSING')&&<p><a href="#/settings/usage">{t('去「用量与预算」填写价格和上限')}</a></p>}</>}
  {run.state!=='failed'&&run.stopReason&&<p>{t(STOP_TEXT[run.stopReason.code]??'探索提前停止。')}</p>}
  {!!run.gaps?.length&&<ul className="ux-list">{run.gaps.map((g:string,i:number)=><li key={i}>{tx(g)}</li>)}</ul>}
  {(run.state==='completed'||run.state==='completed_with_gaps')&&<p>{t('这次推演了 {g} 个分身，留下 {c} 个。分身是分批生成的路线设想，不是 {g} 个同时运行的 AI；留下的分身可以单独对话，也可以开圆桌互相质疑。',{g:run.counts.generated,c:run.counts.completed})}</p>}
  <p className="pj-muted">{t('计划 {n} 个视角，生成 {g} 个，其中重复 {d} 个；筛选 {e} 个，排除 {r} 个；有效候选 {c} 个。',{n:run.counts.requested,g:run.counts.generated,d:run.counts.duplicates,e:run.counts.evaluated,r:run.counts.rejected,c:run.counts.completed})}
   {' '}{t('模型调用 {n} 次，检索 {s} 次，已结算 {m}。',{n:run.counts.calls,s:run.counts.searches,m:moneyText(sp.spent,sp.currency)})}{sp.unknown?' '+t('另有 {n} 次调用结果未知，按预留金额保留。',{n:sp.unknown}):''}</p>
 </section>;
}

// ——— results ——————————————————————————————————————————————————————————————
function Report({id,run,go,demo}:{id:string;run:any;go:Go;demo:boolean}){
 const r=useU<any>('/explorations/'+id+'/report',[run.updatedAt]);
 const [order,setOrder]=useState<Record<string,{score:number;tier:string;i:number;fit:any}>|null>(null);
 const [pr,setPr]=useState<any>(null);const debounce=useRef<ReturnType<typeof setTimeout>|null>(null);const [prErr,setPrErr]=useState<UError|null>(null);
 const [handoff,setHandoff]=useState<any>(null);const c=useC();const product=useProduct();const canHandoff=product==='all'||product==='poju';const narrow=useNarrow();
 useEffect(()=>{if(r.data&&!pr)setPr(r.data.priorities);},[r.data,pr]);
 const requestedCandidate=typeof window==='undefined'?null:new URLSearchParams(window.location.hash.split('?')[1]??'').get('candidate');
 const focusedCandidate=useRef<string|null>(null);
 useEffect(()=>{if(!requestedCandidate){focusedCandidate.current=null;return;}const key=id+':'+requestedCandidate;if(r.error||r.loading||!r.data||focusedCandidate.current===key||!r.data.candidates.some((x:any)=>x.id===requestedCandidate)||!/^[\w-]{1,100}$/.test(requestedCandidate))return;const frame=requestAnimationFrame(()=>{const target=document.getElementById('cand-'+requestedCandidate);if(!target)return;focusedCandidate.current=key;for(let node:HTMLElement|null=target;node;node=node.parentElement)if(node instanceof HTMLDetailsElement)node.open=true;target.scrollIntoView({block:'start'});target.querySelector('summary')?.focus({preventScroll:true});});return()=>cancelAnimationFrame(frame);},[id,r.data,r.error,r.loading,requestedCandidate]);
 const move=(k:string,v:number)=>{const next={...pr,[k]:v};setPr(next);if(debounce.current)clearTimeout(debounce.current);
  debounce.current=setTimeout(async()=>{try{const x=await u<any>('POST','/explorations/'+id+'/priorities',next);setOrder(Object.fromEntries(x.ranked.map((y:any,i:number)=>[y.id,{score:y.score,tier:y.tier,i,fit:y.fit}])));setPrErr(null);}catch(e){setPrErr(e as UError);}},400);};
 if(r.error)return <ErrorBox error={r.error} onRetry={r.reload}/>;
 if(!r.data)return <Loading/>;
 const rep=r.data;const pkg=rep.package;
 const all:any[]=rep.candidates.map((x:any,i:number)=>order?.[x.id]?{...x,score:order[x.id].score,fit:order[x.id].fit,_i:order[x.id].i}:{...x,_i:i}).sort((a:any,b:any)=>a._i-b._i);
 const shown=all.filter(x=>!x.mergedInto);const pass=shown.filter(x=>x.tier!=='fail'),fail=shown.filter(x=>x.tier==='fail');
 const evById=new Map<string,any>(rep.evidence.map((e:any)=>[e.id,e]));
 const live=[...pass.filter(x=>!x.dropped),...fail.filter(x=>!x.dropped)];
 return <div className="ux-report"><AdoptExploration id={id} candidates={all} go={go}/>
  {pkg?<p className="pj-muted">{t('决策包 v{v}，冻结于 {at}，资料快照指纹 {hash}。',{v:pkg.version,at:fmtDate(pkg.frozenAt,true),hash:String(pkg.snapshotHash).slice(0,12)})}{pkg.receiptRevision?' '+t('（回执修订 {n}）',{n:pkg.receiptRevision}):''}</p>:<p className="pj-warn">{t('部分结果：还没有冻结的决策包，内容会随运行变化。')}</p>}
  {TERMINAL.includes(run.state)&&rep.diagnosis?.main?<p className="ux-judgment"><b>{t('当前判断')}</b> {c(rep.diagnosis.main)}</p>:null}
  {run.state==='completed_with_gaps'&&<p className="pj-warn ux-small">{t('这份报告有没做完的部分：')} <a href="#ux-outcome" onClick={e=>{e.preventDefault();document.getElementById('ux-outcome')?.scrollIntoView({behavior:'smooth'});}}>{t('看运行情况')}</a></p>}
  {rep.package?.receipt?<BroughtBack rc={rep.package.receipt} full={(rep.receipts??[]).find((r:any)=>r.id===rep.package.receipt.id)} c={c} next={rep.package?.firstAction??null}/>:null}
  {rep.verifyFirst&&<VerifyFirstCard v={rep.verifyFirst} demo={!!run.demo}/>}
  {!!live.length&&<RouteGlance xs={live} claims={rep.claims} terminal={TERMINAL.includes(run.state)} canAct={(!run.demo||demo)&&canHandoff} onAct={x=>setHandoff(x)}/>}
  {!!run.notes?.length&&<details className="ux-notes-d"><summary>{t('运行说明（{n} 条）',{n:run.notes.length})}</summary><ul className="ux-list">{run.notes.map((n:string,i:number)=><li key={i}>{tx(n)}</li>)}</ul></details>}
  <DiagnosisView d={rep.diagnosis} ev={evById} claims={rep.claims} situation={run.situation} skipMain={TERMINAL.includes(run.state)}/>
  {pkg&&!pkg.candidates.length&&<Section title={t('没有找到满足条件的路线')}>
   <p>{pkg.note?tx(pkg.note):t('没有可以推荐的路线。')}</p>
   {pkg.gatherActions.length?<ol className="ux-list">{pkg.gatherActions.map((a:any,i:number)=><li key={i}>{a.from==='S02'||a.from==='receipt'||run.demo?tx(a.text):a.text} <span className="pj-muted">{a.from==='S11'?t('（可逆的试探）'):a.from==='S02'?t('（补查证据）'):a.from==='receipt'?t('（要对方书面回复）'):t('（来自：{r}）',{r:run.demo?tx(a.from):a.from})}</span></li>)}</ol>:<p className="pj-muted">{t('也没有可以建议的补证动作。')}</p>}</Section>}
  {!!shown.length&&<Section title={t('比较')} aside={<span className="pj-muted ux-small">{t('★ 推荐比较的路线（交付时冻结）')}</span>}>
   <fieldset className="ux-prio"><legend>{t('你更看重什么（调整后重新排序）')}</legend>
    {pr&&(['cost','time','reversibility','evidence'] as const).map(k=><label key={k} className="ux-slider"><span>{t({cost:'费用低',time:'时间短',reversibility:'容易回头',evidence:'证据充分'}[k])}</span>
     <input type="range" min={0} max={5} step={1} value={pr[k]} onChange={e=>move(k,Number(e.target.value))} aria-valuetext={String(pr[k])}/><output>{pr[k]}</output></label>)}
    <p className="pj-muted ux-small">{tx(rep.explain)}</p>{!rep.fitConfirmed&&!order?<p className="pj-muted ux-small">{t('还没有你自己定的取舍：调一下上面任意一项，才会算“方案贴合度”；现在只看各项对照。')}</p>:null}<ErrorBox error={prErr}/></fieldset>
   <details className="ux-matrix-d" open={!narrow}><summary>{narrow?t('逐项对照表（可以左右滑动）'):t('逐项对照表')}</summary>
   <div className="ux-table-wrap"><table className="pj-table ux-matrix"><caption className="pj-sr">{t('比较矩阵')}</caption>
    <thead><tr><th scope="col">{t('路线名称')}</th><th scope="col">{t('硬约束')}</th><th scope="col">{t('费用')}</th><th scope="col">{t('所需时间')}</th><th scope="col">{t('每周投入')}</th><th scope="col">{t('可逆性')}</th><th scope="col">{t('准入条件')}</th><th scope="col">{t('证据覆盖')}</th><th scope="col">{t('排序分')}</th><th scope="col">{t('方案贴合度')}</th></tr></thead>
    <tbody>{pass.map(x=><Row key={x.id} x={x}/>)}</tbody>
    {!!fail.length&&<tbody className="ux-fail"><tr><th colSpan={10} scope="rowgroup">{t('硬约束未通过：不进入推荐，无论排序分多高')}</th></tr>{fail.map(x=><Row key={x.id} x={x}/>)}</tbody>}
   </table></div></details>
  </Section>}
  {!!shown.length&&<Section title={t('候选路线')}>{TERMINAL.includes(run.state)&&<p className="pj-muted">{t('每条路线都是一个分身推演出来的：它是“选了这条路的你”。展开一条路线，可以和这个分身对话。')}</p>}{shown.map(x=><Candidate key={x.id} runId={id} x={x} ev={evById} canAct={(!run.demo||demo)&&canHandoff} terminal={TERMINAL.includes(run.state)} onAct={()=>setHandoff(x)}/>)}</Section>}
  {(run.state==='completed'||run.state==='completed_with_gaps')&&!!shown.length&&<Roundtable runId={id}/>}
  <Dropped rep={rep} all={all}/>
  <Branches id={id} total={rep.run.counts.generated}/>
  <Sources rep={rep}/>
  {TERMINAL.includes(run.state)&&pkg&&<Receipts id={id} rep={rep} reload={r.reload} demo={demo} c={c}/>}
  {TERMINAL.includes(run.state)&&run.startedAt&&<Export id={id} rep={rep} demo={demo}/>}
  {handoff&&<Handoff x={handoff} onClose={()=>setHandoff(null)} go={go}/>}
 </div>;
}
const DIAG_BADGE:Record<string,string>={must:'warn',optional:'mute',none_found:'ok',insufficient:'mute'};
/** v3 B04 / S04 + S12: what most affects the judgment — each hypothesis with what it rests on, the observation that
 *  tells it apart and the step it changes — and cases rebuilt only from sources read in the original. */
function DiagnosisView({d,ev,claims,situation,skipMain}:{d:any;ev:Map<string,any>;claims:any[];situation:any[]|null;skipMain?:boolean}){
 const c=useC();
 if(!d)return null;
 if(d.state==='failed')return <Section title={t('最影响判断的卡点')}><p className="pj-muted">{t('卡点诊断的输出不合格，没有采用。')}</p></Section>;
 if(d.state==='skipped')return <Section title={t('最影响判断的卡点')}><p className="pj-muted">{t('为了给写路线留出调用和费用，这次没有做卡点诊断。')}</p></Section>;
 const claim=new Map<string,any>(claims.map((x:any)=>[x.id,x])),fact=new Map<string,any>((situation??[]).map((s:any)=>[s.id,s]));
 const rows=(title:string,xs:string[])=>xs?.length?<><dt>{t(title)}</dt><dd><ul className="ux-list">{xs.map((s,i)=><li key={i}>{c(s)}</li>)}</ul></dd></>:null;
 return <Section title={t('最影响判断的卡点')}>
  {d.main&&!skipMain?<p className="ux-diag-main"><b>{t('当前判断')}</b> {c(d.main)}</p>:null}
  <ol className="ux-diag">{d.bottlenecks.map((b:any)=><li key={b.id}>
   <p><Badge state={DIAG_BADGE[b.status]??'mute'} label={t(DIAG_LABEL[b.status]??b.status)}/> <span className="pj-tag">{t(BLOCKER_LABEL[b.type]??b.type)}</span> {c(b.text)}</p>
   <dl className="u-kv">
    {rows('可能的解释',b.explanations)}
    {b.test?<><dt>{t('怎样分辨')}</dt><dd>{c(b.test)}</dd></>:null}
    {b.changes?<><dt>{t('会改变哪一步')}</dt><dd>{c(b.changes)}</dd></>:null}
    <dt>{t('依据')}</dt><dd>{b.basisIds.length?<ul className="ux-list">{b.basisIds.map((id:string)=>{const x=claim.get(id),f=fact.get(id);const src=x?firstSource(x,ev):null;
     return <li key={id}>{x?<>{c(x.text)} <span className="pj-muted ux-small">{claimLabel(x)}</span>{src?<> {src.stance==='contradicts'?<span className="pj-muted">{t('反证：')}</span>:null}<QuoteLink e={src}/></>:null} <a className="ux-small" href={'#claim-'+x.id}>{t('看核对')}</a></>:f?t(FACT_LABEL[factSource(f)],{x:c(f.text)}):id}</li>;})}</ul>:<span className="pj-muted">{t('没有')}</span>}</dd>
   </dl>
   {b.notes.map((n:string,i:number)=><p key={i} className="pj-muted ux-small">{tx(n)}</p>)}
  </li>)}</ol>
  {d.notes.length?<ul className="ux-list pj-muted ux-small">{d.notes.map((n:string,i:number)=><li key={i}>{tx(n)}</li>)}</ul>:null}
  <h3 className="ux-h3">{t('案例重建（只用读到原文的来源）')}</h3>
  {!d.readSources?<p className="pj-muted">{t('没有读到原文的来源，不做案例重建。')}</p>:!d.cases.length?<p className="pj-muted">{t('没有可以重建的案例。')}</p>:
   d.cases.map((k:any)=><div key={k.id} className="ux-case">
    <p><b>{c(k.episode)}</b></p>
    {k.copyClaim?<p className="pj-warn">{t('这个案例的结果不能直接推出照做就会成功。')}</p>:null}
    <dl className="u-kv">
     {rows('当时的条件',k.conditions)}{rows('实际做了什么',k.actions)}
     {k.result?<><dt>{t('报告的结果')}</dt><dd>{c(k.result)}</dd></>:null}
     {rows('为什么不能直接照搬',k.causalLimits)}{rows('在什么条件下可以借鉴',k.transferableIf)}{rows('摘录里没有的部分',k.unknowns)}
     <dt>{t('来源')}</dt><dd><ul className="ux-list">{k.evidenceIds.map((id:string)=>{const e=ev.get(id);return e?<li key={id}><SourceLine e={e}/></li>:null;})}</ul></dd>
    </dl>
   </div>)}
 </Section>;
}
/** v3 破局值: "方案贴合度" always next to its percentage; a range while dimensions are unknown, one number only when all
 *  are known and the hard constraints are met; nothing before the person has set their own priorities. */
function FitText({x}:{x:any}){
 if(x.tier==='fail')return <span className="pj-muted">{t('当前受阻')}</span>;
 if(!x.fit)return <span className="pj-muted">—</span>;
 const f=x.fit;
 return <span className="ux-fit" title={t('方案贴合度：按你设定的取舍，已知部分 {low}%，未知部分最多再加 {gap}%；覆盖 {cov}%。这是贴合程度，不是成功概率。',{low:f.low,gap:f.high-f.low,cov:f.coverage})}>{f.low===f.high?t('方案贴合度 {low}%',{low:f.low}):t('方案贴合度 {low}–{high}%',{low:f.low,high:f.high})}<small className="pj-muted"> {f.low===f.high&&!f.single?t('（有条件）')+' ':''}{t('覆盖 {cov}%',{cov:f.coverage})}</small></span>;
}
function Row({x}:{x:any}){
 const c=useC();
 return <tr data-tier={x.tier}><th scope="row">{x.recommended?<span aria-label={t('推荐')}>★ </span>:null}{c(x.title)}{x.dropped&&<small className="pj-muted"> · {t('已淘汰')}</small>}</th>
  <td><Badge state={x.tier} label={t(TIER[x.tier])}/></td><td>{costText(x)}</td><td>{monthsText(x)}</td><td>{hoursText(x)}</td><td>{t(REVERSIBILITY[x.needs.reversibility])}</td>
  <td>{[...(x.entryConditions??[]),...(x.needs.requires??[])].map(c).join('；')||t('未写明')}</td><td>{pct(x.evidenceCoverage)}</td><td>{x.score}</td><td><FitText x={x}/></td></tr>;
}
function Candidate({runId,x,ev,onAct,canAct,terminal}:{runId:string;x:any;ev:Map<string,any>;onAct:()=>void;canAct:boolean;terminal:boolean}){
// 转为行动项目 creates a plan in 分身指导, so it is offered only where the products are combined (/all).
 const c=useC();const combined=useProduct()!=='poju';const v=x.firstValidation;const list=(title:string,xs:string[]|undefined)=>xs?.length?<><h4>{t(title)}</h4><ul className="ux-list">{xs.map((s,i)=><li key={i}>{c(s)}</li>)}</ul></>:null;
 return <details className={'pj-card ux-cand ux-tier-'+x.tier} id={'cand-'+x.id}>
  <summary><b>{x.recommended?'★ ':''}{c(x.title)}</b> <Badge state={x.tier} label={t(TIER[x.tier])}/>{x.dropped&&<Badge state="rejected" label={t('已淘汰')}/>}<span className="pj-muted ux-small"> {c(x.dimension)}</span>
   <span className="ux-sum">{c(x.summary)}</span></summary>
  {x.dropped&&<p className="pj-warn">{t('淘汰原因：{r}',{r:tx(x.dropped.reason)})}</p>}
  <dl className="u-kv"><dt>{t('为什么适合')}</dt><dd>{c(x.whyFits)}</dd><dt>{t('费用')}</dt><dd>{costText(x)}</dd><dt>{t('所需时间')}</dt><dd>{monthsText(x)}</dd><dt>{t('每周投入')}</dt><dd>{hoursText(x)}</dd><dt>{t('可逆性')}</dt><dd>{t(REVERSIBILITY[x.needs.reversibility])}</dd><dt>{t('机制')}</dt><dd>{c(x.mechanism)}</dd>{x.tradeoff?<><dt>{t('关键取舍')}</dt><dd>{c(x.tradeoff)}</dd></>:null}</dl>
  <h4>{t('硬约束核对')}</h4>{x.checks.length?<ul className="ux-list">{x.checks.map((k:any)=><li key={k.constraintId}><Badge state={k.status} label={t(k.status==='pass'?'满足':k.status==='fail'?'不满足':'未知')}/> {tx(k.basis)}</li>)}</ul>:<p className="pj-muted">{t('没有设置硬约束。')}</p>}
  {list('前提',x.premises)}{list('准入条件',[...(x.entryConditions??[]),...(x.needs.requires??[])])}{list('依赖顺序',x.dependencies)}{list('主要风险',x.risks)}{list('反例',x.counterexamples)}{list('未知点',x.unknowns)}{list('失败或退出条件',x.failureConditions)}
  <h4>{t('最小验证动作')}</h4>
  <dl className="u-kv"><dt>{t('动作')}</dt><dd>{c(v.action)}</dd><dt>{t('为什么现在做')}</dt><dd>{c(v.why)}</dd><dt>{t('交出什么')}</dt><dd>{c(v.artifact)}</dd><dt>{t('完成标准')}</dt><dd>{c(v.doneWhen)}</dd><dt>{t('什么时候停下')}</dt><dd>{c(v.exitWhen)}</dd><dt>{t('花费')}</dt><dd>{c(v.cost)}</dd></dl>
  {v.vague&&<p className="pj-warn">{combined?t('这个验证动作写得太笼统，转为行动前请改具体。'):t('这个验证动作写得太笼统，动手前先把它改具体。')}</p>}
  <h4>{t('备选方案')}</h4><p>{c(x.fallback)}</p>
  <h4>{t('来源（证据覆盖 {p}）',{p:pct(x.evidenceCoverage)})}</h4>
  <p className="pj-muted ux-small">{t('证据覆盖 = 这条路线依据的主张里，已经有核对过的来源（支持或反驳都算）的条数 ÷ 这条路线依据的全部主张条数。')}</p>
  {x.evidenceIds.length?<ul className="ux-list">{x.evidenceIds.map((id:string)=>{const e=ev.get(id);return e?<li key={id}><SourceLine e={e}/></li>:null;})}</ul>:<p className="pj-muted">{t('没有核对过的来源。')}</p>}
  {!!x.counterEvidenceIds?.length&&<p className="pj-warn">{t('有反证：{n} 个来源与这条路线的前提相反，已保留。',{n:x.counterEvidenceIds.length})}</p>}
  {!!x.notes?.length&&<ul className="ux-notes">{x.notes.map((n:string,i:number)=><li key={i}>{tx(n)}</li>)}</ul>}
  {terminal&&!x.dropped&&canAct&&<div className="u-actions"><button type="button" className="pj-btn primary" onClick={onAct}>{t('转为个人行动')}</button></div>}
  {terminal&&!x.mergedInto&&<SelfTalk runId={runId} candId={x.id} canAsk={canAct}/>}
 </details>;
}
function SourceLine({e}:{e:any}){
 return <span className="ux-srcline"><a href={e.link||e.url} target="_blank" rel="noopener noreferrer nofollow">{e.title||e.url}</a>{' '}
  {e.access==='ok'?<Badge state="info" label={t('已打开')}/>:e.access==='failed'?<Badge state="bad" label={t('打不开')}/>:<Badge state="mute" label={t('没有打开')}/>}
  {e.access==='ok'&&<Badge state={e.stance==='contradicts'?'warn':'info'} label={t(STANCE[e.stance])}/>}{e.access==='ok'&&e.stance!=='unknown'&&e.directness!=='direct'&&<Badge state="mute" label={t('间接：要靠推论，不计入核实')}/>}{e.stale&&<Badge state="warn" label={t('已过时')}/>}{e.reprintOf&&<Badge state="mute" label={t('转载')}/>}
  {e.exclusion?<Badge state="mute" label={t('不计入')}/>:null}
  {e.access==='failed'&&e.accessDetail&&<small className="pj-muted"> {tx(e.accessDetail)}</small>}
  {e.exclusion?<small className="ux-excluded"> {(Array.isArray(e.exclusion)?e.exclusion:[e.exclusion]).map((x:string)=>tx(x)).join(" ")}</small>:null}
  {e.excerpt&&<q className={e.checkedAgainstOriginal?'ux-q-ok':'ux-q-no'}>{e.excerpt}</q>}{e.excerpt&&!e.checkedAgainstOriginal&&<small className="pj-muted"> {t('（摘录没有在原文中核对到，不作为依据）')}</small>}</span>;
}
function Dropped({rep,all}:{rep:any;all:any[]}){
 const c=useC();
 const dropped=all.filter(x=>x.dropped);
 if(!dropped.length&&!rep.screenedOut.length&&!rep.run.counts.duplicates)return null;
 return <Section title={t('附录：淘汰、合并和重复的路线')}>
  {!!dropped.length&&<details open><summary>{t('复核后淘汰或合并（{n}）',{n:dropped.length})}</summary><ul className="ux-list">{dropped.map(x=><li key={x.id}><b>{c(x.title)}</b>：{tx(x.dropped.reason)}</li>)}</ul></details>}
  {!!rep.screenedOut.length&&<details><summary>{t('筛选时排除（{n}）',{n:rep.screenedOut.length+rep.screenedOutMore})}</summary><ul className="ux-list">{rep.screenedOut.map((b:any)=><li key={b.id}><b>{c(b.title)}</b>：{tx(b.reason??'')} <span className="pj-muted">{b.by==='rule'?t('（按分支自己写明的数字）'):t('（轻量筛选）')}</span></li>)}</ul>
   {rep.screenedOutMore>0&&<p className="pj-muted">{t('另有 {n} 条没有列出，可在下面的分支列表里分页查看。',{n:rep.screenedOutMore})}</p>}</details>}
  <p className="pj-muted">{t('重复分支：{n} 条（与前面的分支机制、资源、取舍和前提实质相同，单独计数，不算作不同路线）。',{n:rep.run.counts.duplicates})}</p>
 </Section>;
}
function Branches({id,total}:{id:string;total:number}){
 const c=useC();
 const [state,setState]=useState(''),[offset,setOffset]=useState(0);const [open,setOpen]=useState(false);const L=20;
 const r=useU<any>(open?'/explorations/'+id+'/branches?limit='+L+'&offset='+offset+(state?'&state='+state:''):null,[open,state,offset]);
 return <Section title={t('全部分身（{n}）',{n:total})}>
  <details onToggle={e=>setOpen((e.target as HTMLDetailsElement).open)}><summary>{t('逐个查看分身：每个分身沿一条路线推演，写明假设、机制、关键资源、取舍和前提')}</summary>
   <label className="pj-field ux-inline"><span>{t('状态')}</span><select value={state} onChange={e=>{setState(e.target.value);setOffset(0);}}><option value="">{t('全部')}</option>{Object.entries(BRANCH_TEXT).map(([k,l])=><option key={k} value={k}>{t(l)}</option>)}</select></label>
   <ErrorBox error={r.error} onRetry={r.reload}/>{open&&!r.data&&<Loading/>}
   {r.data&&<>{r.data.branches.length?<ol className="ux-branches" start={offset+1}>{r.data.branches.map((b:any)=><li key={b.id}><p><b>{c(b.title)}</b> <Badge state={b.state} label={t(BRANCH_TEXT[b.state]??b.state)}/> <span className="pj-muted ux-small">{c(b.dimension)}</span></p>
     <dl className="u-kv ux-small"><dt>{t('假设')}</dt><dd>{c(b.hypothesis)}</dd><dt>{t('机制')}</dt><dd>{c(b.mechanism)}</dd><dt>{t('关键资源')}</dt><dd>{c(b.keyResources)}</dd><dt>{t('取舍')}</dt><dd>{c(b.tradeoff)}</dd><dt>{t('前提')}</dt><dd>{c(b.premise)}</dd></dl>
     {b.duplicateOf&&<p className="pj-muted ux-small">{t('与「{title}」实质相同（相似度 {s}）',{title:c(b.duplicateOfTitle??b.duplicateOf),s:b.similarity})}</p>}
     {b.rejection&&<p className="pj-muted ux-small">{t('排除原因：{r}',{r:tx(b.rejection)})}</p>}</li>)}</ol>:<p className="pj-muted">{t('没有这种状态的分支。')}</p>}
    <div className="u-actions"><button type="button" className="pj-btn" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-L))}>{t('上一页')}</button>
     <span className="pj-muted">{t('第 {a}–{b} 条，共 {n} 条',{a:r.data.total?offset+1:0,b:Math.min(offset+L,r.data.total),n:r.data.total})}</span>
     <button type="button" className="pj-btn" disabled={offset+L>=r.data.total} onClick={()=>setOffset(offset+L)}>{t('下一页')}</button></div></>}
  </details></Section>;
}
function Sources({rep}:{rep:any}){
 const c=useC();
 const claims:any[]=rep.claims;const ev=new Map<string,any>(rep.evidence.map((e:any)=>[e.id,e]));
 return <Section title={t('来源与核对')}>
  {rep.run.searchStatus==='not_connected'&&<p className="pj-warn">{rep.run.demo?t('示例空间不联网检索：来源没有核对，证据覆盖为 0。'):t('检索没有连接：来源没有核对，证据覆盖为 0。')}</p>}
  {claims.length?<ul className="ux-claims">{claims.map(cl=><li key={cl.id} id={'claim-'+cl.id}><p><b>{c(cl.text)}</b> <Badge state={cl.status==='verified'||cl.status==='supported'?'ok':cl.status==='contradicted'?'warn':'mute'} label={claimLabel(cl)}/>{cl.conditions&&<span className="pj-muted ux-small"> {t('适用：{c}',{c:c(cl.conditions)})}</span>}</p>
   <Groups cl={cl} ev={ev} c={c}/>
   {cl.note&&<p className="pj-muted ux-small">{tx(cl.note)}</p>}
   {cl.evidenceIds.length?<ul className="ux-list">{cl.evidenceIds.map((id:string)=>{const e=ev.get(id);return e?<li key={id}><SourceLine e={e}/></li>:null;})}</ul>:null}</li>)}</ul>:<p className="pj-muted">{t('还没有需要核对的主张。')}</p>}
  <p className="pj-muted ux-small">{t('“两个独立来源支持”需要两个不同来源的原文都核对到摘录；转载同一原文只算一个。“未核对”不代表不成立。')}</p>
 </Section>;
}
/** v3 B08: what actually came back from outside and what it changes — recomputed locally (no AI), shown before
 *  anything moves, adopted only by the person into a new decision package; the earlier one stays. */
function Receipts({id,rep,reload,demo,c}:{id:string;rep:any;reload:()=>void;demo:boolean;c:(v:string|null|undefined)=>string}){
 // the person's own calendar day, not UTC (before 09:00 in Japan the UTC date is still yesterday)
 const [openPkg,setOpenPkg]=useState<string|null>(null);const b=useBusy();const today=(()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);})();
 const [kind,setKind]=useState('written_reply'),[date,setDate]=useState(today),[summary,setSummary]=useState('');
 const [links,setLinks]=useState<Record<string,string>>({});const [gateAns,setGateAns]=useState<Record<string,string>>({});const [pv,setPv]=useState<any>(null);const key=useRef<string|null>(null);
 // 2026-11-16: the routes' own conditions (gates are answered above), answered 已满足 / 卡住 for the route
 const [condAns,setCondAns]=useState<Record<string,string>>({});
 // when the observation applies, what it rests on, and the weekly hours actually available in that period
 const [pFrom,setPFrom]=useState(''),[pTo,setPTo]=useState(''),[basis,setBasis]=useState('self_record'),[hours,setHours]=useState('');
 const hoursN=hours.trim()===''?null:Number(hours);const hoursOk=hoursN===null||(Number.isFinite(hoursN)&&hoursN>=0&&hoursN<=168);const periodOk=(!pFrom&&!pTo)||(!!pFrom&&!!pTo&&pFrom<=pTo);
 const condRoutes:any[]=(rep.candidates??[]).filter((x:any)=>!x.dropped&&(x.conditionsLive??[]).some((k:any)=>!String(k.id).startsWith('gate-')));
 const cAnswers=Object.entries(condAns).filter(([,v])=>v==='holds'||v==='holds_lasting'||v==='not').map(([key,v])=>{const [routeId,conditionId]=key.split('\u0000');return{routeId,conditionId,holds:v!=='not',...(v==='holds_lasting'?{lasting:true}:{})};});
 // 2026-11-15: the gates of this report (one per rule), for answering what the rule asks of the person
 const gateList:any[]=[...new Map((rep.candidates??[]).flatMap((x:any)=>(x.gates??[]).filter((g:any)=>!g.inherited).map((g:any)=>[g.claimId,{...g,route:x.title}]))).values()];
 const answers=Object.entries(gateAns).filter(([,v])=>v==='met'||v==='blocked').map(([claimId,v])=>({claimId,met:v==='met'}));
 // one key per adoption attempt, kept until it is answered: a retry after a lost answer gets the stored result
 const applyKey=useRef<string|null>(null);
 // a gate is answered in its own section below, never confirmed or refuted as a claim
 const claims:any[]=(rep.claims??[]).filter((cl:any)=>!cl.gate);const pct=(v:number)=>Math.round(v*100)+'%';
 // which route a claim belongs to, so that similar claims can be told apart
 const routeOf=(cl:any)=>(rep.candidates??[]).find((x:any)=>x.branchId===cl.branchId||(x.claimIds??[]).includes(cl.id));
 const chosen=Object.entries(links).filter(([,v])=>v==='supports'||v==='contradicts').map(([claimId,effect])=>({claimId,effect}));
 const preview=async(rid:string)=>{applyKey.current=null;setPv(await u<any>('GET','/explorations/'+id+'/receipts/'+rid+'/preview'));};
 const record=async(e:FormEvent)=>{e.preventDefault();key.current=key.current??newKey();
  await b.run(async()=>{try{const r=await u<any>('POST','/explorations/'+id+'/receipts',{kind,summary:summary.trim(),receivedAt:date,links:chosen,...(answers.length?{gateAnswers:answers}:{}),...(cAnswers.length?{conditionAnswers:cAnswers}:{}),...(pFrom&&pTo?{period:{from:pFrom,to:pTo}}:{}),basis,...(hoursN!==null?{weeklyHours:hoursN}:{})},{idem:key.current!});key.current=null;applyKey.current=null;setPv(r);setSummary('');setLinks({});setGateAns({});setCondAns({});setPFrom('');setPTo('');setHours('');reload();}
   catch(x){if((x as UError).code!=='NETWORK')key.current=null;throw x;}});};
 const apply=()=>b.run(async()=>{applyKey.current=applyKey.current??newKey();
  try{await u<any>('POST','/explorations/'+id+'/receipts/'+pv.receipt.id+'/apply',{scopeHash:pv.scopeHash},{idem:applyKey.current});applyKey.current=null;setPv(null);reload();}
  catch(x){const code=(x as UError).code;if(code!=='NETWORK')applyKey.current=null;if(code==='VERSION_CONFLICT')await preview(pv.receipt.id);throw x;}});
 const withdraw=(rid:string)=>b.run(async()=>{await u<any>('POST','/explorations/'+id+'/receipts/'+rid+'/withdraw',{});if(pv?.receipt.id===rid)setPv(null);reload();});
 return <Section title={t('结果与修订')}>
  <p className="pj-muted">{t('收到外部真实的回复、批准、付款或决定时记在这里。系统只重算它关联的主张和依赖这些主张的路线，不调用 AI；你确认以后才生成新的决策包，旧的一版保留。')}</p>
  {rep.packages?.length>1?<><h3 className="ux-h3">{t('决策包历史')}</h3><ol className="ux-list">{rep.packages.map((p:any)=><li key={p.id}>{p.receiptRevision?t('回执修订 {n}',{n:p.receiptRevision}):t('首次交付')} · <When at={p.frozenAt}/>{p.id===rep.package?.id?<b> {t('（当前）')}</b>:null} <span className="pj-muted ux-small">{String(p.contentHash).slice(0,12)}</span> <button type="button" className="pj-link" aria-expanded={openPkg===p.id} onClick={()=>setOpenPkg(openPkg===p.id?null:p.id)}>{openPkg===p.id?t('收起'):t('打开这一版')}</button> <a href={withSpace('/api/v2/explorations/'+id+'/packages/'+p.id+'/download',demo)} download>{t('下载（JSON）')}</a>
   {openPkg===p.id?<OldPackage runId={id} pkgId={p.id} current={rep.package} c={c}/>:null}</li>)}</ol></>:null}
  {rep.receipts?.length?<><h3 className="ux-h3">{t('已记录的回执')}</h3><ul className="ux-list">{rep.receipts.map((r:any)=><li key={r.id}>
   <Badge state={r.status==='applied'?'ok':r.status==='withdrawn'?'mute':'warn'} label={t(RECEIPT_STATUS[r.status]??r.status)}/> {r.receivedAt} · {t(RECEIPT_KIND[r.kind]??r.kind)} — {c(r.summary)}
   {r.fromPlan?.planId?<> <a className="ux-from-plan" href={'#/act/'+r.fromPlan.planId}>{t('来自行动计划')}</a></>:null}
   {r.materialGone?<span className="pj-muted"> {t('（附的资料已删除）')}</span>:null}
   {r.status==='recorded'?<> <button type="button" className="pj-link" disabled={b.busy} onClick={()=>void b.run(()=>preview(r.id))}>{t('查看影响')}</button> <button type="button" className="pj-link" disabled={b.busy} onClick={()=>void withdraw(r.id)}>{t('撤回')}</button></>:null}</li>)}</ul></>:null}
  {pv?<div className="pj-card ux-receipt-pv" role="region" aria-label={t('这条回执的影响')}>
   <h3 className="ux-h3">{t('这条回执的影响')}</h3>
   <p>{pv.receipt.receivedAt} · {t(RECEIPT_KIND[pv.receipt.kind]??pv.receipt.kind)} — {c(pv.receipt.summary)}</p>
   <p className="pj-muted ux-small">{pv.receipt.period?t('适用期间：{from} 至 {to}',{from:pv.receipt.period.from,to:pv.receipt.period.to})+' · ':''}{t('依据：{b}',{b:t(BASIS[pv.receipt.basis??'self_record'])})}{typeof pv.receipt.weeklyHours==='number'?' · '+t('每周实际能投入 {h} 小时',{h:pv.receipt.weeklyHours}):''}</p>
   {pv.effect.claims.length?<ul className="ux-list">{pv.effect.claims.map((x:any)=><li key={x.id}>{c(x.text)} — {t(CLAIM_STATUS[x.before==='contradicted'&&x.beforeConflict?'conflict':x.before]??x.before)} → <b>{t(CLAIM_STATUS[x.after==='contradicted'&&x.afterConflict?'conflict':x.after]??x.after)}</b></li>)}</ul>:<p className="pj-muted">{t('关联的主张状态没有变化。')}</p>}
   {pv.effect.gates?.length?<ul className="ux-list">{pv.effect.gates.map((g:any)=><li key={g.id}>{t('制度门槛：{rule}',{rule:c(g.rule)})} — {t(GATE_STATE[g.before]??g.before)} → <b>{t(GATE_STATE[g.after]??g.after)}</b></li>)}</ul>:null}
   {pv.effect.conditions?.length?<ul className="ux-list">{pv.effect.conditions.map((k:any)=><li key={k.routeId+k.id}>{t('路线条件：「{route}」{text}',{route:c(k.routeTitle),text:c(k.text)})} — {t(GATE_STATE[k.before]??k.before)} → <b>{t(GATE_STATE[k.after]??k.after)}</b>{k.before===k.after?<span className="pj-muted"> {k.basis==='inferred'?t('（系统推断不算依据，仍待核）'):t('（你的回答确认了这一点）')}</span>:null}{k.shared?<span className="pj-muted"> {t('（共用的时间记录）')}</span>:null}{k.after!=='to_check'&&!k.lasting&&k.basis!=='inferred'?<span className="pj-muted"> {t('（以后能否持续仍待核）')}</span>:null}{k.after==='blocked'?<span className="pj-warn"> {t('（采用后这条路线不再推荐）')}</span>:null}</li>)}</ul>:null}
   {pv.effect.kept?.length?<ul className="ux-list pj-muted ux-small ux-receipt-kept">{pv.effect.kept.map((n:string,i:number)=><li key={i}>{tx(n)}</li>)}</ul>:null}
   {pv.effect.routes.length?<ul className="ux-list">{pv.effect.routes.map((x:any)=><li key={x.id}>{c(x.title)} — {x.coverageBefore===x.coverageAfter&&(pv.effect.conditions??[]).some((k:any)=>k.routeId===x.id)?t('路线条件变了'):x.coverageBefore===x.coverageAfter&&pv.effect.gates?.length?t('依赖的制度门槛变了'):t('证据覆盖 {a} → {b}',{a:pct(x.coverageBefore),b:pct(x.coverageAfter)})}</li>)}</ul>:null}
   <p className="pj-muted ux-small">{t('决策包里其余 {n} 条现行路线不受影响（已合并或放弃的路线不参与）。',{n:pv.effect.unchangedRoutes})}</p>
   {pv.remaining?.length?<><p className="pj-muted ux-small">{t('采用以后还没有解决的未知：')}</p><ul className="ux-list ux-small">{pv.remaining.slice(0,8).map((x:string,i:number)=><li key={i}>{tx(x)}</li>)}</ul></>:null}
   {pv.applicable?<p className="ux-actions"><button type="button" className="pj-btn primary" disabled={b.busy} onClick={()=>void apply()}>{t('采用新判断，生成新的决策包')}</button> <button type="button" className="pj-btn" disabled={b.busy} onClick={()=>setPv(null)}>{t('先不采用')}</button></p>
    :<p className="pj-muted">{pv.receipt.status==='applied'?t('这条回执已经采用过了。'):t('这条回执已经撤回，不能采用。')}</p>}
  </div>:null}
  <ErrorBox error={b.err}/>
  <details className="ux-receipt-new"><summary><b>{t('记录一条回执')}</b></summary>
   <form onSubmit={record}>
    <label className="pj-field"><span>{t('类型')}</span><select value={kind} onChange={e=>setKind(e.target.value)}>{Object.keys(RECEIPT_KIND).map(k=><option key={k} value={k}>{t(RECEIPT_KIND[k])}</option>)}</select></label>
    <label className="pj-field"><span>{t('收到的日期')}</span><input type="date" value={date} max={today} onChange={e=>setDate(e.target.value)}/></label>
    <label className="pj-field"><span>{t('收到了什么（照原样写）')}</span><textarea rows={3} maxLength={600} value={summary} onChange={e=>setSummary(e.target.value)} placeholder={t('例如：对方书面确认试点预算 30 万日元，验收后付款。')}/></label>
    <fieldset className="ux-receipt-links"><legend>{t('它和哪些主张有关')}</legend>
     {claims.length?[...claims].sort((a:any,b:any)=>Number(b.check==='private')-Number(a.check==='private')).map((cl:any)=><label key={cl.id} className="ux-receipt-link"><span>{c(cl.text)} <span className="pj-muted ux-small">{claimLabel(cl)}{routeOf(cl)?' '+t('（来自：{r}）',{r:c(routeOf(cl).title)}):''}</span></span>
      <select value={links[cl.id]??''} onChange={e=>setLinks(l=>({...l,[cl.id]:e.target.value}))} aria-label={t('这条回执对它的作用')}><option value="">{t('无关')}</option><option value="supports">{t('证实')}</option><option value="contradicts">{t('推翻')}</option></select></label>)
      :<p className="pj-muted">{t('这次探索没有可以关联的主张。')}</p>}
    </fieldset>
    {gateList.length?<fieldset className="ux-receipt-links"><legend>{t('它回答了哪个制度门槛')}</legend>
     {gateList.map((g:any)=><label key={g.claimId} className="ux-receipt-link"><span>{t('制度门槛：{rule}',{rule:c(g.rule)})} <span className="pj-muted ux-small">{t('（来自：{r}）',{r:c(g.route)})}</span></span>
      <select value={gateAns[g.claimId]??''} onChange={e=>setGateAns(a=>({...a,[g.claimId]:e.target.value}))} aria-label={t('你的回答')}><option value="">{t('无关')}</option><option value="met">{t('这几项都能满足')}</option><option value="blocked">{t('有一项做不到')}</option></select></label>)}
    </fieldset>:null}
    {condRoutes.length?<details className="ux-receipt-conds"><summary>{t('它回答了路线上的哪些条件（可选）')}</summary>
     <p className="pj-muted ux-small">{t('按收到的或做到的实际情况，回答这一条对这条路线现在是“已满足”还是“卡住”。只改这条路线；答“卡住”，采用后这条路线不再推荐。')}</p>
     {condRoutes.map((x:any)=><fieldset key={x.id} className="ux-receipt-links"><legend>{c(x.title)}</legend>
      {(x.conditionsLive as any[]).filter((k:any)=>!String(k.id).startsWith('gate-')).map((k:any)=>{const key=x.id+'\u0000'+k.id;return <label key={key} className="ux-receipt-link"><span>{c(k.text)} <span className="pj-muted ux-small">{t('现在：{s}',{s:t(GATE_STATE[k.status]??k.status)})}</span></span>
       <select value={condAns[key]??''} onChange={e=>{const v=e.target.value;setCondAns(a=>({...a,[key]:v}));}} aria-label={t('按实际情况')}><option value="">{t('无关')}</option><option value="holds">{t('已满足（这段期间）')}</option><option value="holds_lasting">{t('已满足（以后也会如此）')}</option><option value="not">{t('卡住：挡住这条路线')}</option></select></label>;})}
     </fieldset>)}
    </details>:null}
    <fieldset className="ux-receipt-links"><legend>{t('适用期间和依据')}</legend>
     <label className="pj-field"><span>{t('从')}</span><input type="date" value={pFrom} max={today} onChange={e=>setPFrom(e.target.value)}/></label>
     <label className="pj-field"><span>{t('到')}</span><input type="date" value={pTo} max={today} onChange={e=>setPTo(e.target.value)}/></label>
     <label className="pj-field"><span>{t('依据')}</span><select value={basis} onChange={e=>setBasis(e.target.value)}><option value="self_record">{t('本人记录')}</option><option value="verifiable">{t('可核对的结果')}</option><option value="inferred">{t('系统推断')}</option></select></label>
     <label className="pj-field"><span>{t('这段期间每周实际能投入几小时（可空）')}</span><input type="number" min={0} max={168} step="any" value={hours} onChange={e=>setHours(e.target.value)}/></label>
     <p className="pj-muted ux-small">{t('系统推断不算依据：只按它不会改变任何条件。每周小时数会和每条路线自己的最低投入对比，影响几条路线就更新几条；这段期间的记录不能证明以后也能持续。')}</p>
     {!periodOk?<p className="pj-warn ux-small" role="alert">{t('开始和结束日期要都填，开始不晚于结束。')}</p>:null}
    </fieldset>
    <button className="pj-btn" disabled={b.busy||summary.trim().length<2||(!chosen.length&&!answers.length&&!cAnswers.length&&hoursN===null)||!date||!hoursOk||!periodOk}>{t('记录并查看影响')}</button>
   </form></details>
 </Section>;
}
function Export({id,rep,demo}:{id:string;rep:any;demo:boolean}){
 const b=useBusy();const [made,setMade]=useState<any[]>(rep.exports??[]);
 const make=()=>b.run(async()=>{const r=await u<any>('POST','/explorations/'+id+'/export',{},{idem:newKey()});setMade(m=>[r.export,...m.filter(x=>x.id!==r.export.id)]);});
 return <Section title={t('导出')}>
  <p className="pj-muted">{t('一份 Markdown 决策包：处境快照、比较矩阵、关键不确定性、来源清单、首个验证动作、全部候选和淘汰附录。导出失败不会影响上面的结构化结果，可以重试。')}</p>
  <ErrorBox error={b.err}/><button type="button" className="pj-btn" disabled={b.busy} onClick={()=>void make()}>{b.busy?t('正在生成…'):t('生成决策包文件')}</button>
  {!!made.length&&<ul className="ux-list">{made.map(x=><li key={x.id}>{x.stale?<span className="pj-muted">{x.filename} · {t('引用的资料已删除，请重新导出')}</span>:<a href={withSpace(x.url,demo)} download={x.filename}>{x.filename}</a>} <span className="pj-muted ux-small">{x.partial?t('部分结果'):''} <When at={x.createdAt}/></span></li>)}</ul>}
 </Section>;
}

function Revise({run,go}:{run:any;go:Go}){
 const [info,setInfo]=useState(''),[cons,setCons]=useState<Constraint[]>(run.constraints),[avoid,setAvoid]=useState<string[]>(run.avoid),[scale,setScale]=useState<Scale>({requested:run.requested,money:'',maxCalls:'',maxSearches:'',deadlineMinutes:''});
 const write=useShelfWrite('exploration-revise:'+run.id);
 const submit=async(e:FormEvent)=>{e.preventDefault();const r=await write.run(write.uncertain?undefined:{method:'POST',path:'/explorations/'+run.id+'/revise',body:{...(info.trim()?{info:info.trim()}:{}),constraints:cons,avoid,...(scale.requested!==run.requested?{requested:scale.requested}:{}),...budgetBody(scale,run.budget.currency)}}) as any;if(r)go('#/explore/'+r.run.id);};
 return <details className="pj-card ux-revise"><summary><b>{t('有了新信息')}</b> <span className="pj-muted">{t('在这份结果旁边生成新的一版；这一版保持不变。')}</span></summary>
  <form onSubmit={submit}>
   <label className="pj-field"><span>{t('新信息（可空）')}</span><textarea rows={3} maxLength={2000} value={info} onChange={e=>setInfo(e.target.value)} placeholder={t('例如：公司刚刚开放了内部转岗；预算可以提高到 80 万日元。')}/></label>
   <ConstraintsEditor value={cons} onChange={setCons}/>
   <ListEditor label={t('想避免的结果')} value={avoid} onChange={setAvoid} max={10}/>
   <ScaleBudget value={scale} onChange={setScale} currency={run.budget.currency} preset={run.budget}/>
   <ErrorBox error={write.error}/><button className="pj-btn primary" disabled={write.busy}>{write.busy?t('正在生成…'):write.uncertain?t('确认上次操作结果'):t('生成新版本')}</button>
   <p className="pj-muted ux-small">{t('新版本会重新冻结资料快照，并列出改变了什么、哪些旧路线受影响；需要你确认后再开始。')}</p>
  </form></details>;
}

// ——— v3 Q01–Q03 (2026-11-15): the top of the report, conditions, source groups, earlier versions ———————————————
/** A phone-width screen (one column): the matrix starts folded there. */
function useNarrow(){const q='(max-width: 719px)';const [n,setN]=useState(()=>typeof window!=='undefined'&&!!window.matchMedia?.(q).matches);
 useEffect(()=>{const m=window.matchMedia?.(q);if(!m)return;const f=()=>setN(m.matches);f();m.addEventListener?.('change',f);return()=>m.removeEventListener?.('change',f);},[]);return n;}
/** A claim's standing in words; a private claim waits for a receipt instead of a search. */
function claimLabel(cl:any){if(cl.check==='private'&&cl.status==='unverified')return t('待回执核对');return t(CLAIM_STATUS[cl.status]??cl.status);}
/** The source shown for a claim: direct support, or for a refuted claim a counter-source (same rule as the server). */
function firstSource(cl:any,ev:Map<string,any>){const mine=(cl.evidenceIds??[]).map((id:string)=>ev.get(id)).filter((e:any)=>e&&e.access==='ok'&&e.checkedAgainstOriginal&&!e.exclusion&&!e.stale&&!e.outOfScope);
 return mine.find((e:any)=>e.stance==='supports'&&e.directness==='direct')??(cl.status==='contradicted'?mine.find((e:any)=>e.stance==='contradicts')??null:null);}
function QuoteLink({e}:{e:any}){return e?.link||e?.url?<a className="ux-quote-link" href={e.link||e.url} target="_blank" rel="noopener noreferrer nofollow" title={e.excerpt?t('原文：“{q}”',{q:e.excerpt}):undefined}>{t('原文')}</a>:null;}
const EFFECT_TEXT:Record<string,string>={up:'变得更可行',down:'降为备选',switch:'换路线'};
function goRoute(id:string){const el=document.getElementById('route-'+id);el?.scrollIntoView({behavior:'smooth',block:'start'});}
/** 2026-11-15: what the person brought back, as adopted into the current package, and the routes it changed — on the
 *  first screen, above the check it answered. */
const BASIS:Record<string,string>={self_record:'本人记录',verifiable:'可核对的结果',inferred:'系统推断'};
/** 2026-11-16: what was brought back, with its period, basis and hours; old → new for each condition; the next step
 *  (in the plan it came from when that is where it goes on); the routes it changed. */
function BroughtBack({rc,full,c,next}:{rc:any;full?:any;c:(v:string|null|undefined)=>string;next?:string|null}){
 return <section className="pj-card ux-back" aria-labelledby="ux-back-h"><h2 id="ux-back-h">{t('你带回的新信息')}</h2>
  <p>{rc.receivedAt} · {c(rc.summary)}</p>
  {full?<p className="pj-muted ux-small">{full.period?t('适用期间：{from} 至 {to}',{from:full.period.from,to:full.period.to})+' · ':''}{t('依据：{b}',{b:t(BASIS[full.basis??'self_record'])})}{typeof full.weeklyHours==='number'?' · '+t('每周实际能投入 {h} 小时',{h:full.weeklyHours}):''}</p>:null}
  {(rc.gates??[]).map((g:any)=><p key={g.id}>{t('制度门槛：{rule}',{rule:c(g.rule)})} — {t(GATE_STATE[g.before]??g.before)} → <b>{t(GATE_STATE[g.after]??g.after)}</b></p>)}
  {(rc.conditions??[]).map((k:any)=><p key={k.routeId+k.id}>{t('路线条件：「{route}」{text}',{route:c(k.routeTitle),text:c(k.text)})} — {t(GATE_STATE[k.before]??k.before)} → <b>{t(GATE_STATE[k.after]??k.after)}</b></p>)}
  {(rc.claims??[]).length?<p className="ux-small">{t('{n} 条主张的状态变了',{n:rc.claims.length})}</p>:null}
  {next?<p><b>{t('下一步：')}</b>{tx(next)!==next?tx(next):c(next)}{full?.fromPlan?.planId?<> <a href={'#/act/'+full.fromPlan.planId}>{t('去行动计划')}</a></>:null}</p>:null}
  <p><b>{t('因此改变的路线：')}</b>{(rc.routes??[]).length?(rc.routes as any[]).map((r:any,i:number)=><span key={r.id}>{i?'、':''}<a href={'#route-'+r.id} onClick={e=>{e.preventDefault();goRoute(r.id);}}>{c(r.title)}</a></span>):t('没有')}</p>
  {rc.line?<p className="pj-muted ux-small">{tx(rc.line)}</p>:null}
 </section>;
}
function VerifyFirstCard({v,demo}:{v:any;demo:boolean}){
 const c=useC();void demo;
 // the system writes a gate's check (2026-11-15) and a route's fallback from fixed templates: those are translated
 const sys=v.from==='route'||v.from==='gate',T=(s:string)=>v.from==='gate'?tx(s):c(s);
 const cost=[v.minutes?t('约 {n} 分钟',{n:v.minutes}):null,v.cost?c(v.cost):null,v.deadlineDays?t('{n} 天内看结果',{n:v.deadlineDays}):null].filter(Boolean);
 return <section className="pj-card ux-vf" id="ux-verify-first" aria-labelledby="ux-vf-h">
  <h2 id="ux-vf-h">{t('建议先验证这件事')}</h2>
  {v.answered?<p className="pj-ok ux-vf-answered" role="status">{t(v.answered.met?'你在 {date} 带回了答案：这几项都能满足。':'你在 {date} 带回了答案：有一项做不到。',{date:v.answered.receivedAt})} {v.answered.outcome!==null?t('对应下面标出的那一种结果。'):null}</p>:null}
  {v.unknown?<p className="ux-vf-unknown">{T(v.unknown)}</p>:null}
  <dl className="u-kv">
   <dt>{t('怎么做')}</dt><dd><p className="ux-vf-action">{T(v.action)}</p>{v.steps?.length?<ol className="ux-list">{v.steps.map((x:string,i:number)=><li key={i}>{sys?tx(x):c(x)}</li>)}</ol>:null}</dd>
   {v.whyFirst?<><dt>{t('为什么先做它')}</dt><dd>{T(v.whyFirst)}</dd></>:null}
   {cost.length?<><dt>{t('要花多少')}</dt><dd>{cost.join(' · ')}</dd></>:null}
  </dl>
  <h3 className="ux-h3">{t('什么结果会改变路线判断')}</h3>
  <ul className="ux-vf-out">{v.outcomes.map((o:any,i:number)=><li key={i} data-effect={o.effect} className={v.answered?.outcome===i?'ux-vf-hit':undefined}>{v.answered?.outcome===i?<p><span className="pj-tag">{t('你的结果')}</span></p>:null}
   <p><b>{t('如果')}</b> {T(o.if)}</p><p>→ {sys?tx(o.then):c(o.then)}</p>
   <p className="ux-vf-routes">{o.routes.map((r:any)=><a key={r.id} href={'#route-'+r.id} className="pj-tag" onClick={e=>{e.preventDefault();goRoute(r.id);}}>{c(r.title)} · {t(EFFECT_TEXT[o.effect]??o.effect)}</a>)}</p></li>)}</ul>
  {v.from==='route'?<p className="pj-muted ux-small">{t('这是排在最前的路线自己的第一步：诊断没有给出跨路线的验证建议。')}</p>:null}
  {v.from==='gate'?<p className="pj-muted ux-small">{t('这是一条路线依赖的制度门槛：诊断没有给出可用的跨路线验证建议。')}</p>:null}
  <p className="pj-muted ux-small">{t('有了结果，在下面「结果与修订」记一条回执：只重算受它影响的路线，这一版报告保留。')}</p>
 </section>;
}
/** 2026-11-15 (after B-T06): the institutional gates this route depends on — its own, never another route's: the rule,
 *  since when it applies and its original text, sources set aside as an earlier rule, and what the person must confirm. */
function GateBlock({gs}:{gs:any[]}){
 const c=useC();
 return <div className="ux-gates">{gs.map((g:any)=><div key={g.claimId} className="ux-gate" data-currency={g.currency}>
  <h4>{t('制度门槛：{rule}',{rule:c(g.rule)})}</h4>
  {g.inherited?<p className="pj-muted ux-small">{t('来自合并进这条路线的分支，仅供参考，不计入它的条件。')}</p>:null}
  {g.answer?<p><span className="pj-tag">{g.answer.met?t('已满足'):t('卡住')}</span> {t(g.answer.met?'按你 {date} 记的回执：这几项都能满足。':'按你 {date} 记的回执：有一项做不到。',{date:g.answer.receivedAt})}</p>:null}
  <p><b>{g.currency==='current'?t('现行规则'):g.currency==='outdated'?t('官方现行规定与这条说法不同'):g.currency==='unconfirmed'?t('读到的说法（现行官方规则待核）'):t('还没有读到原文')}</b> {c(g.text)}{g.effectiveFrom?<> <span className="pj-tag">{t('{date} 起施行',{date:g.effectiveFrom})}</span></>:null}</p>
  {(g.sources??(g.source?[g.source]:[])).map((s:any,i:number)=><p key={i} className="ux-small">{s.official?t('官方原文：'):t('来源：')}{s.excerpt?<q>{c(s.excerpt)}</q>:null} <QuoteLink e={s}/> <span className="pj-muted">{c(s.title)}</span></p>)}
  {g.setAside?.length?<ul className="ux-small ux-excluded">{g.setAside.map((s:any,i:number)=><li key={i}><span className="pj-tag">{t('不计入')}</span> {c(s.title)}{s.exclusion?.length?<span className="pj-muted"> — {s.exclusion.map((n:string)=>tx(n)).join(' ')}</span>:null}</li>)}</ul>:null}
  {g.personConditions?.length?<><p className="ux-small"><b>{t('待你确认')}</b></p><ul className="ux-small">{g.personConditions.map((p:string,i:number)=><li key={i}>{c(p)}</li>)}</ul></>:null}
 </div>)}</div>;
}
/** The conditions of one route, grouped: met, blocked, to check (hard checks included, labelled as such). */
function routeConds(x:any){
 const xs:any[]=(x.conditionsLive??[]).map((k:any)=>({...k,hard:false}));
 for(const k of x.checks??[])xs.push({id:'hard-'+k.constraintId,text:k.basis,status:k.status==='pass'?'met':k.status==='fail'?'blocked':'to_check',basis:null,notes:[],hard:true});
 return{met:xs.filter(k=>k.status==='met'),blocked:xs.filter(k=>k.status==='blocked'),toCheck:xs.filter(k=>k.status==='to_check')};
}
function CondItem({k}:{k:any}){
 const c=useC();const b=k.basis;
  return <li>{k.hard?<span className="pj-tag">{t('硬条件')}</span>:null} {k.hard||b?.kind==='gate'?tx(k.text):c(k.text)}
  {b?.kind==='claim'?<span className="ux-cond-basis"> {b.source?(b.source.stance==='contradicts'?<><span className="pj-muted">{t('反证：')}</span><QuoteLink e={b.source}/></>:<QuoteLink e={b.source}/>):null} {b.receipts?<span className="pj-muted">{t('（回执已记录）')}</span>:b.check==='private'?<span className="pj-muted">{t('（要靠对方书面回复核对）')}</span>:!b.source?<span className="pj-muted">{t('（还没有读到原文支持）')}</span>:null} <a href={'#claim-'+b.id}>{t('看核对')}</a></span>:null}
  {b?.kind==='fact'?<span className="pj-muted ux-small"> {b.gone?t('出处的资料已删除，原文不再显示'):b.quote?(b.from==='material'?t('资料里写的：“{q}”',{q:b.quote}):t('你说的：“{q}”',{q:b.quote})):b.stated?t('你确认过的'):t('来自你的处境')}</span>:null}
  {k.lasting==='to_check'?<span className="pj-tag">{t('长期：待核')}</span>:null}
  {k.notes?.length?<span className="pj-muted ux-small ux-cond-note"> {k.notes.map((n:string)=>tx(n)).join(' ')}</span>:null}</li>;
}
function RouteGlance({xs,claims,terminal,canAct,onAct}:{xs:any[];claims:any[];terminal:boolean;canAct:boolean;onAct:(x:any)=>void}){
 const c=useC();void claims;
 const open=(id:string)=>{const d=document.getElementById('cand-'+id) as HTMLDetailsElement|null;if(d){d.open=true;d.scrollIntoView({behavior:'smooth',block:'start'});}};
 return <Section title={t('路线一览')} aside={<span className="pj-muted ux-small">{t('已满足、卡住、待核、关键取舍和第一步；★ 是推荐比较的路线')}</span>}>
  <ol className="ux-glance">{xs.map(x=>{const k=routeConds(x);const v=x.firstValidation??{};
   return <li key={x.id} id={'route-'+x.id} className={'pj-card ux-g ux-tier-'+x.tier}>
    <h3>{x.recommended?<span aria-label={t('推荐')}>★ </span>:null}{c(x.title)} {(x.checks??[]).length?<Badge state={x.tier} label={t(TIER[x.tier])}/>:null}{x.blockedByGate?<> <Badge state="fail" label={t('被制度门槛卡住')}/></>:null}{x.blockedByCondition?<> <Badge state="fail" label={t('有需要的条件不成立')}/></>:null}</h3>
    <p className="ux-sum">{c(x.summary)}</p>
    <div className="ux-conds">
     <div className="ux-cond ux-cond-met"><h4>{t('已满足（{n}）',{n:k.met.length})}</h4>{k.met.length?<ul>{k.met.map((y:any)=><CondItem key={y.id} k={y}/>)}</ul>:<p className="pj-muted ux-small">{t('还没有有依据的已满足条件')}</p>}</div>
     <div className="ux-cond ux-cond-blocked"><h4>{t('卡住（{n}）',{n:k.blocked.length})}</h4>{k.blocked.length?<ul>{k.blocked.map((y:any)=><CondItem key={y.id} k={y}/>)}</ul>:<p className="pj-muted ux-small">{t('没有发现')}</p>}</div>
     <div className="ux-cond ux-cond-check"><h4>{t('待核（{n}）',{n:k.toCheck.length})}</h4>{k.toCheck.length?<ul>{k.toCheck.map((y:any)=><CondItem key={y.id} k={y}/>)}</ul>:<p className="pj-muted ux-small">{t('没有')}</p>}</div>
    </div>
    {(x.gates??[]).length?<GateBlock gs={x.gates}/>:null}
    {x.tradeoff?<p><b>{t('关键取舍')}</b> {c(x.tradeoff)}</p>:null}
    {v.action?<p><b>{t('第一步')}</b> {c(v.action)}{v.doneWhen||v.exitWhen?<span className="pj-muted ux-small"> {v.doneWhen?t('做到：{x}',{x:c(v.doneWhen)}):''}{v.doneWhen&&v.exitWhen?' · ':''}{v.exitWhen?t('停下：{x}',{x:c(v.exitWhen)}):''}</span>:null}</p>:null}
    <p className="u-actions"><button type="button" className="pj-link" onClick={()=>open(x.id)}>{t('看完整推演')}</button>{terminal&&canAct?<button type="button" className="pj-btn" onClick={()=>onAct(x)}>{t('转为个人行动')}</button>:null}</p>
   </li>;})}</ol>
 </Section>;
}
/** Which read sources stand for a claim, by origin: an original and its reprints count once. */
function Groups({cl,ev,c}:{cl:any;ev:Map<string,any>;c:(v:string|null|undefined)=>string}){
 const gs:string[][]=cl.groups??[];if(!gs.length)return null;
 return <p className="pj-muted ux-small">{t('独立来源 {n} 组',{n:gs.length})}{gs.some(g=>g.length>1)?'：':''}{gs.filter(g=>g.length>1).map((g,i)=>{const first=ev.get(g[0]);return <span key={i}>{i?'；':''}{t('「{title}」和另外 {n} 个转载或同源网页算同一来源',{title:c(first?.title??g[0]),n:g.length-1})}</span>;})}</p>;
}
/** An earlier decision package, read-only, as it was frozen; routes whose fingerprint differs from now are marked. */
function OldPackage({runId,pkgId,current,c}:{runId:string;pkgId:string;current:any;c:(v:string|null|undefined)=>string}){
 const r=useU<any>('/explorations/'+runId+'/packages/'+pkgId,[pkgId]);
 if(r.error)return <ErrorBox error={r.error} onRetry={r.reload}/>;if(!r.data)return <Loading/>;
 const p=r.data.package;const now=new Map<string,any>((current?.frozen?.candidates??[]).map((x:any)=>[x.id,x]));const isCurrent=current?.id===p.id;
 return <div className="pj-card ux-oldpkg" role="region" aria-label={t('这一版报告')}>
  <p><b>{p.receiptRevision?t('回执修订 {n}',{n:p.receiptRevision}):t('首次交付')}</b> · {t('冻结于 {at}',{at:fmtDate(p.frozenAt,true)})}{isCurrent?' · '+t('（当前）'):''}</p>
  {p.receipt?<p className="pj-muted ux-small">{tx(p.receipt.line)}</p>:null}
  {p.diagnosis?.main?<p><b>{t('当时的判断')}</b> {c(p.diagnosis.main)}</p>:null}
  <ul className="ux-list">{(p.frozen?.candidates??[]).map((x:any)=>{const n=now.get(x.id);const same=!isCurrent&&n&&x.depHash&&n.depHash===x.depHash;
   return <li key={x.id}><b>{c(x.title)}</b> {(x.checks??[]).length?<Badge state={x.constraint} label={t(TIER[x.constraint]??x.constraint)}/>:null} <span className="pj-muted ux-small">{t('证据覆盖 {p}',{p:pct(x.evidenceCoverage)})}{x.depHash?' · '+t('依据指纹 {h}',{h:String(x.depHash).slice(0,8)}):''}{isCurrent?'':same?' · '+t('和当前版相同'):n&&x.depHash?' · '+t('和当前版不同'):''}</span>
    {x.conditions?.length?<ul className="ux-small">{x.conditions.map((k:any)=><li key={k.id}>{t(k.status==='met'?'已满足':k.status==='blocked'?'卡住':'待核')}：{c(k.text)}</li>)}</ul>:null}</li>;})}</ul>
 </div>;
}

// ——— 转为行动项目 ——————————————————————————————————————————————————————————
function Handoff({x,onClose,go}:{x:any;onClose:()=>void;go:Go}){
 const c=useC();
 const [pv,setPv]=useState<any>(null);const b=useBusy();const box=useRef<HTMLDivElement|null>(null);const key=useRef(newKey());
 const [cons,setCons]=useState<string[]>([]),[mats,setMats]=useState<string[]>([]),[first,setFirst]=useState(true),[skill,setSkill]=useState('');
 const [facts,setFacts]=useState<string[]>([]),[why,setWhy]=useState(true),[stale,setStale]=useState(false);
 useEffect(()=>{void b.run(async()=>{const r=await u<any>('POST','/guidance/from-candidate/preview',{candidateId:x.id});setPv(r.preview);setCons(r.preview.constraints.map((k:any)=>k.id));setMats(r.preview.materials.filter((m:any)=>m.available).map((m:any)=>m.id));setFacts((r.preview.facts??[]).map((f:any)=>f.id));});
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[x.id]);
 useEffect(()=>{box.current?.focus();const k=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',k);return()=>window.removeEventListener('keydown',k);},[onClose]);
 const confirmIt=()=>b.run(async()=>{const s=(pv.suggestedSkills??[]).find((y:any)=>y.skillVersionId===skill);
  // v3 B07: confirm exactly what was previewed; if it changed meanwhile, show the new preview instead
  try{const r=await u<any>('POST','/guidance/from-candidate/commit',{candidateId:x.id,scopeHash:pv.scopeHash,include:{constraintIds:cons,materialIds:mats,firstValidation:first,factIds:facts,whyFits:why,...(s?(s.installId?{installIds:[s.installId]}:{skillVersionId:s.skillVersionId}):{})}},{idem:key.current});
   onClose();go('#/act/'+r.plan.id);}
  catch(e){if((e as UError).code==='VERSION_CONFLICT'){const r2=await u<any>('POST','/guidance/from-candidate/preview',{candidateId:x.id});setPv(r2.preview);key.current=newKey();setStale(true);
   // the new preview decides what can still be carried: an item gone meanwhile is not kept ticked
   setFacts(f=>f.filter(id=>(r2.preview.facts??[]).some((y:any)=>y.id===id)));
   // keep only what the new preview still offers: a material deleted meanwhile would otherwise stay ticked and locked
   setMats(m=>m.filter(id=>r2.preview.materials.some((y:any)=>y.id===id&&y.available)));setCons(k=>k.filter(id=>r2.preview.constraints.some((y:any)=>y.id===id)));return;}throw e;}});
 const tog=(xs:string[],set:(v:string[])=>void,id:string)=>set(xs.includes(id)?xs.filter(y=>y!==id):[...xs,id]);
 return <div className="ux-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className="pj-card ux-dialog" role="dialog" aria-modal="true" aria-labelledby="ux-handoff-h" tabIndex={-1} ref={box}>
   <h2 id="ux-handoff-h">{t('转为个人行动：{title}',{title:c(x.title)})}</h2>
   {!pv&&!b.err&&<Loading what={t('正在准备预览…')}/>}<ErrorBox error={b.err}/>
   {pv&&<>
    {stale?<p className="pj-warn" role="alert">{t('刚才的预览已经过期（事项或路线在别处改过），没有建立任何东西。下面是新的预览，请看过再确认。')}</p>:null}
    <p className="pj-muted">{t('确认之前不会建立任何东西。下面是会带进个人行动指导的内容，可以去掉不想带的项目，尤其是私人信息。')}</p>
    {!!pv.warnings?.length&&<ul className="ux-notes">{pv.warnings.map((w:string,i:number)=><li key={i}>{tx(w)}</li>)}</ul>}
    <h3 className="ux-h3">{t('要转入的路线')}</h3><p><b>{c(pv.route.title)}</b> — {c(pv.route.summary)}</p>
    {(pv.facts??[]).length||pv.route.whyFits?<><h3 className="ux-h3">{t('你的处境（可以去掉私人信息）')}</h3>
     <p className="pj-muted ux-small">{t('去掉的条目不会出现在行动计划里，也不会发给生成步骤的 AI。')}</p>
     <ul className="ux-checks">{(pv.facts??[]).map((f:any)=><li key={f.id}><label className="u-check"><input type="checkbox" checked={facts.includes(f.id)} onChange={()=>tog(facts,setFacts,f.id)}/>{c(f.text)}{f.own?<span className="pj-muted ux-small"> {t('（你说的）')}</span>:null}</label></li>)}
      {pv.route.whyFits?<li><label className="u-check"><input type="checkbox" checked={why} onChange={e=>setWhy(e.target.checked)}/>{t('为什么适合你：{x}',{x:c(pv.route.whyFits)})}</label></li>:null}</ul></>:null}
    <h3 className="ux-h3">{t('约束')}</h3>{pv.constraints.length?<ul className="ux-checks">{pv.constraints.map((k:any)=><li key={k.id}><label className="u-check"><input type="checkbox" checked={cons.includes(k.id)} onChange={()=>tog(cons,setCons,k.id)}/>{c(k.label)} <Badge state={k.status} label={t(k.status==='pass'?'满足':k.status==='fail'?'不满足':'未知')}/></label></li>)}</ul>:<p className="pj-muted">{t('没有')}</p>}
    <h3 className="ux-h3">{t('资料')}</h3>{pv.materials.length?<ul className="ux-checks">{pv.materials.map((m:any)=><li key={m.id}><label className="u-check"><input type="checkbox" disabled={!m.available} checked={mats.includes(m.id)} onChange={()=>tog(mats,setMats,m.id)}/>{m.title}{!m.available&&<span className="pj-muted"> {t('（已删除，不能带入）')}</span>}</label></li>)}</ul>:<p className="pj-muted">{t('没有')}</p>}
    {pv.firstValidation?.action&&<><h3 className="ux-h3">{t('第一步')}</h3><label className="u-check"><input type="checkbox" checked={first} onChange={e=>setFirst(e.target.checked)}/>{c(pv.firstValidation.action)}</label></>}
    <h3 className="ux-h3">{t('建议的方法')}</h3>
    {(pv.suggestedSkills??[]).length?<ul className="ux-checks"><li><label className="u-check"><input type="radio" name="ux-skill" checked={skill===''} onChange={()=>setSkill('')}/>{t('先不用方法')}</label></li>
     {pv.suggestedSkills.map((s:any)=><li key={s.skillVersionId}><label className="u-check"><input type="radio" name="ux-skill" disabled={!s.permissions?.runnable} checked={skill===s.skillVersionId} onChange={()=>setSkill(s.skillVersionId)}/>{s.title} <span className="pj-muted ux-small">v{s.version}{s.reason?.text?' · '+s.reason.text:''}{!s.permissions?.runnable?' · '+t('需要先在行动指导里授权'):''}</span></label></li>)}</ul>
     :<p className="pj-muted">{t('方法库里没有合适的方法；可以先不用方法开始。')}</p>}
    {!!pv.notCarried?.length&&<p className="pj-muted ux-small">{t('不会带入：{list}',{list:pv.notCarried.map((s:string)=>tx(s)).join('；')})}</p>}
   </>}
   <div className="u-actions"><button type="button" className="pj-btn primary" disabled={!pv||b.busy} onClick={()=>void confirmIt()}>{b.busy&&pv?t('正在建立…'):t('确认并建立行动项目')}</button><button type="button" className="pj-btn" onClick={onClose}>{t('取消')}</button></div>
  </div></div>;
}
