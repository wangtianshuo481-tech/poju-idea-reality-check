'use client';
// Exploration start, past runs and built-in methods share the workspace's navigation.
import {createContext,useContext,useEffect,useRef,useState} from 'react';
import type {FormEvent,ReactNode,RefObject} from 'react';
import {t,tx,currentLang} from '../poju/poju-i18n';
import {u,useU,useSpace,setSpace,currentSpace,newKey,type UError} from '../unified/u-api';
import {DemoBanner,ErrorBox,Loading} from '../unified/u-kit';
import {ExploreRun,RunList} from '../unified/u-explore';
import {PRODUCTS} from './product-context';
import type {Go} from './workspace-shell';
import {ManualCheck,manualCheckText,type CheckDraft} from './poju-manual-check';
import {PojuRealityCheckCard} from './poju-reality-check-card';

/** Choices for the number of 分身; the server accepts 10–500 (explore-logic SCALE). */
export const COUNTS=[100,200,300,500] as const;
const MAX=4000;
type Draft={now:string;who:string;goal:string;count:number;avoid:string;resources:string;check:CheckDraft};
const EMPTY_DRAFT:Draft={now:'',who:'',goal:'',count:COUNTS[0],avoid:'',resources:'',check:{question:'',source:'',action:''}};
type PendingStart={c:string;r:string;caseBody:{title:string;goal:string};runBody:{statement:string;avoid:string[];resources:string;requested:number;mode:'continue'}};
type ExploreDraft={
 draft:Draft;setDraft:(draft:Draft)=>void;pending:RefObject<PendingStart|null>;caseId:RefObject<string|null>;
 sending:boolean;setSending:(sending:boolean)=>void;frozen:boolean;setFrozen:(frozen:boolean)=>void;
};

const PojuDraftContext=createContext<ExploreDraft|null>(null);
export function PojuDraftProvider({children}:{children:ReactNode}){
 const [draft,setDraft]=useState(EMPTY_DRAFT);
 const pending=useRef<PendingStart|null>(null),caseId=useRef<string|null>(null);
 const [sending,setSending]=useState(false),[frozen,setFrozen]=useState(false);
 // The draft and the in-flight operation stay together while the owner visits another area of the workspace.
 return <PojuDraftContext.Provider value={{draft,setDraft,pending,caseId,sending,setSending,frozen,setFrozen}}>{children}</PojuDraftContext.Provider>;
}

export function PojuView({hash,go}:{hash:string;go:Go}){
 const localGo:Go=next=>go(next==='#/'?'#/explore':next);
 const run=hash.match(/^#\/explore\/([\w-]{1,100})/);
 if(run)return <ExploreRun key={run[1]} id={run[1]} go={localGo}/>;
 if(hash==='#/methods')return <Methods/>;
 return <Home go={localGo}/>;
}

function Home({go}:{go:Go}){
 const workspace=useContext(PojuDraftContext);
 if(!workspace)throw new Error('PojuView requires a PojuDraftProvider');
 const space=useSpace();
 return <div className="pj-page pd-home">
  <DemoBanner/>
  <header className="pd-hero"><h1>{t('破局探索')}</h1><p>{t(PRODUCTS.poju.tagline)}</p>
   <ol className="pd-steps"><li>{t('说一句现在的处境')}</li><li>{t('系统先整理，边查边推演')}</li><li>{t('看破局报告，选下一步')}</li></ol>
   <a className="pj-btn" href="#/methods">{t('12 个方法')}</a></header>
  <Start key={space} go={go} workspace={workspace}/>
  <PojuRealityCheckCard go={go}/>
  <RunList go={go} title={t('我的破局')} empty={t('还没有破局记录')}/>
 </div>;
}

/** v3 B01: the person's own words stay first and unchanged; optional background is appended with labels. */
export function statementOf(p:{now:string;who:string;goal:string}){
 const extra=[p.who.trim()&&t('我的情况：{text}',{text:p.who.trim()}),p.goal.trim()&&t('想达到的目标：{text}',{text:p.goal.trim()})].filter(Boolean);
 return[p.now.trim(),...extra].filter(Boolean).join('\n');
}
const lines=(s:string)=>s.split(/[\n、,，;；]+/).map(x=>x.trim()).filter(Boolean).slice(0,10).map(x=>x.slice(0,60));
const EXAMPLE='我做了三年运营，想转做数据分析，但不知道先学习还是直接换岗。';

// v3 B01 (2026-11-14): one sentence is enough. 开始推演 creates the matter and the run in one go; the run continues in the
// background within the spending limits already set, takes unknowns as provisional assumptions (待核) instead of
// stopping, and after the run the person can correct or add in a new version. Two idempotency keys, so a double click creates nothing twice.
function Start({go,workspace}:{go:Go;workspace:ExploreDraft}){
 const {draft,setDraft,pending,caseId,sending,setSending,frozen:realFrozen,setFrozen}=workspace;
 const {now,who,goal,count,avoid,resources,check}=draft;
 const demo=useSpace()==='demo';
 const connection=useU<any>(demo?null:'/health');const model=connection.data?.model;
 const canStart=demo||!!(model?.configured&&model.priced&&model.budgeted);
 const [sampleBusy,setSampleBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 const [checking,setChecking]=useState(false);
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const busy=demo?sampleBusy:sending,setBusy=demo?setSampleBusy:setSending;
 const frozen=!demo&&realFrozen;
 const input=demo?t(EXAMPLE):now;
 const statement=statementOf({now,who,goal});
 const ok=input.trim().length>=2&&statement.length<=MAX;
 const submit=async(e:FormEvent)=>{e.preventDefault();if(((!ok||!canStart)&&!frozen)||busy)return;setErr(null);setBusy(true);
  if(demo){
   try{const result=await u<{id:string}>('POST','/explorations/sample');if(mounted.current&&currentSpace()==='demo')go('#/explore/'+result.id);}
   catch(x){setErr(x as UError);}finally{setBusy(false);}
   return;
  }
  const submittedSpace='real';
  pending.current??={c:newKey(),r:newKey(),caseBody:{title:input.trim().replace(/\s+/g,' ').slice(0,60),goal:goal.trim().slice(0,2000)},runBody:{statement,avoid:lines(avoid),resources:resources.trim().slice(0,1000),requested:count,mode:'continue'}};
  const p=pending.current;
  try{
   if(!caseId.current){const c=await u<any>('POST','/cases',p.caseBody,{idem:p.c});caseId.current=c.case.id;}
   if(currentSpace()!==submittedSpace){pending.current=null;caseId.current=null;setFrozen(false);return;}
   const r=await u<any>('POST','/explorations',{caseId:caseId.current,...p.runBody},{idem:p.r});
   pending.current=null;caseId.current=null;setFrozen(false);
   if(currentSpace()===submittedSpace){setDraft(EMPTY_DRAFT);if(mounted.current)go('#/explore/'+r.run.id);}}
  catch(x){const code=(x as UError).code;
   // a lost answer (or a busy server) may still have worked: keep the same request and keys for the retry
   // a refused request (4xx) is not retried as is; the matter it may already have created is reused by the next submit
   if(code==='NETWORK'||code==='STATE_CONFLICT'||(x as UError).status>=500){if(pending.current)setFrozen(true);}else{pending.current=null;setFrozen(false);}
   setErr(x as UError);}finally{setBusy(false);}};
 const discard=()=>{if(busy)return;if(!confirm(t('放弃上一次提交？如果它其实已经成功，“我的破局”里会有那一次推演。')))return;pending.current=null;caseId.current=null;setFrozen(false);setErr(null);};
 const n=(v:number)=>v.toLocaleString(currentLang()==='en'?'en':currentLang()==='ja'?'ja':'zh-CN');
 const unavailable=!demo&&!canStart&&!frozen;
 const canPrepare=!!model||!!connection.error;
 const checkText=manualCheckText();
 const sampleButton=<button type="button" className="pj-btn" disabled={busy} onClick={()=>setSpace('demo')}>{t('查看示例流程')}</button>;
 return <form className="pd-card" onSubmit={submit} aria-labelledby="pd-start-h">
  <h2 id="pd-start-h">{t('说说你现在的处境')}</h2>
  {unavailable?<div className="pd-offline">
   <p role="status">{model?checkText.unavailable:connection.error?checkText.unknown:t('正在核对推演服务是否可用。')}</p>
   <div className="pd-row">{canPrepare?<button type="button" className="pj-btn primary" aria-expanded={checking} aria-controls="pd-manual-check" onClick={()=>setChecking(v=>!v)}>{checkText.open}</button>:null}{sampleButton}{model?.configured&&(!model.priced||!model.budgeted)?<a href="#/settings/usage">{t('去「用量与预算」填写价格和上限')}</a>:null}</div>
  </div>:null}
  {frozen?<p className="pj-warn" role="status">{t('上一次提交没有收到回答，可能已经成功。再点“开始推演”会重发同一次提交，不会另开一次；内容先锁住。')} <button type="button" className="pj-link" disabled={busy} onClick={discard}>{t('放弃并重新填写')}</button></p>:null}
  <fieldset disabled={frozen} className="pd-lock">
  <label className="pd-field"><span className="pj-sr">{t('现在的处境')}</span><small>{t('一句话也能开始。补充你愿意说的背景，能帮我们把方案做得更贴合。')}</small>
   <textarea rows={4} maxLength={2400} value={input} readOnly={demo} onChange={e=>setDraft({...draft,now:e.target.value})} placeholder={t('例如：公司在裁员，我想转做数据分析，但不知道先学习还是直接换岗。')}/></label>
  {!demo?<details className="ux-more"><summary>{t('补充背景（选填）')}</summary>
   <label className="pd-field"><span>{t('我的情况')}</span><small>{t('背景、能力、手上的资源。')}</small>
    <textarea rows={2} maxLength={1300} value={who} onChange={e=>setDraft({...draft,who:e.target.value})} placeholder={t('例如：31 岁，做了三年运营，会一点 SQL，有 3 万元存款。')}/></label>
   <label className="pd-field"><span>{t('想达到的目标')}</span><small>{t('说不清也可以，写个大概方向。')}</small>
    <textarea rows={2} maxLength={1300} value={goal} onChange={e=>setDraft({...draft,goal:e.target.value})} placeholder={t('例如：一年内换到收入不降的数据岗位。')}/></label>
   <label className="pd-field"><span>{t('不想要的结果')}</span><small>{t('用逗号或换行隔开，最多 10 条，会当作硬条件检查。')}</small>
    <textarea rows={2} value={avoid} onChange={e=>setDraft({...draft,avoid:e.target.value})} placeholder={t('例如：辞职、借钱、搬到别的城市')}/></label>
   <label className="pd-field"><span>{t('可以投入的时间和钱')}</span>
    <textarea rows={2} maxLength={1000} value={resources} onChange={e=>setDraft({...draft,resources:e.target.value})} placeholder={t('例如：每周晚上有 6 小时，有少量储蓄。')}/></label>
   <fieldset className="pd-field"><legend><span>{t('分身数量')}</span></legend>
    <div className="pd-scale">{COUNTS.map(c=><label key={c}><input type="radio" name="pd-count" checked={count===c} onChange={()=>setDraft({...draft,count:c})}/>{t('{n} 个',{n:n(c)})}</label>)}</div>
    <small>{t('每个分身走一条不同的路。分身越多，看到的路越多，花的钱也越多。')}</small></fieldset>
  </details>:null}
  </fieldset>
  {statement.length>MAX?<p className="pj-warn" role="alert">{t('加起来超过 {max} 字，请删短一些。',{max:MAX})}</p>:null}
  <ErrorBox error={err}/>
  <div className="pd-row"><button className="pj-btn primary" disabled={busy||((!ok||!canStart)&&!frozen)}>{busy?t('正在提交…'):demo?t('查看免费示例报告'):t('开始推演')}</button>
   {!demo&&!frozen&&!unavailable?sampleButton:null}</div>
  {demo?<p className="pd-muted">{t('查看这个场景的方案、证据缺口和下一步。示例没有模型费用。')}</p>:
   canStart?<p className="pd-muted">{t('开始后系统先整理你的话，再在你设好的花费上限内查证和推演；你说过的限制会当作硬条件，不知道的条件先按暂定处理并标出来。跑完以后可以补充或纠正，生成新版本。会产生 AI 费用。')}</p>:null}
  {!demo&&!frozen&&checking?<ManualCheck value={check} onChange={value=>setDraft({...draft,check:value})} situation={statementOf(draft)}
   constraints={avoid} resources={resources}/>:null}
 </form>;
}

const WHERE:Record<string,string>={explore:'破局探索',guide:'个人行动指导',studio:'教学 Skill 制作'};
function Methods(){
 const lib=useU<any>('/library');
 return <div className="pj-page">
  <DemoBanner/>
  <header className="pd-hero"><h1>{t('系统自带的 12 个方法')}</h1>
   <p>{t('分身推演时按这些方法做事：先弄清处境，再查证、比较，最后给出现在就能做的一步。每个方法都有程序检查，AI 不能自己宣布“已核实”或“已完成”。')}</p></header>
  <ErrorBox error={lib.error} onRetry={lib.reload}/>
  {!lib.data&&!lib.error?<Loading/>:null}
  {lib.data?<ul className="pd-methods">{lib.data.system.map((m:any)=><li key={m.id}>
   <b><span className="pd-id">{m.id}</span>{tx(m.name)}</b>
   <p>{tx(m.purpose)}</p>
   {m.original?<small className="pd-orig" title={(m.original.files as {path:string;sha256:string}[]).map(f=>f.path+'  '+f.sha256).join('\n')}>{t('原件：{id}',{id:m.original.id})}</small>:null}
   <small>{t('用在：{where}',{where:(m.modules as string[]).map(x=>t(WHERE[x]??x)).join(currentLang()==='en'?', ':'、')})}</small>
  </li>)}</ul>:null}
 </div>;
}
