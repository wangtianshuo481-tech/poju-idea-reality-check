'use client';
// v3 D3 (2026-11-14), screen M06 学员打开: #/learn/<versionId> in 分身指导. One fixed version of a teaching skill as the
// learner meets it: what it is for, where they can start from what they already have (nothing yet, a version of their
// own, already fluent, only looking on a phone — each starts at the step the author chose), their own plans with it
// and where each stands, and whether it can still be started (a withdrawn or disabled version cannot; a newer version
// is pointed to). Starting creates a plan in 分身指导 (POST /guidance with the entry); the steps before the entry are
// recorded as not done, with the reason — never as passed. Nothing is installed or granted without the person's tick.
import {useRef,useState} from 'react';
import {t,tx,fmtDate} from '../poju/poju-i18n';
import {u,useU,newKey,type UError} from './u-api';
import {useShelfWrite} from './u-shelf-write';
import {DemoBanner,ErrorBox,Loading,Badge,When,Section} from './u-kit';
import {ENTRY_LABEL} from '../../lib/unified/skill-schema';
import {LearnerContextFields,emptyLearnerContext,hasLearnerContext} from './u-learner-context';
import {SaveToLibrary} from './u-saved-library';
import {POJU_CHECK_GUIDANCE,POJU_CHECK_VERSION_ID} from '../../lib/unified/poju-reality-check';
import './u-studio.css';

type Go=(hash:string)=>void;
/** What each entry means to the learner, and what happens first. */
const ENTRY_HELP:Record<string,string>={blank:'从第一步做起。',has_work:'从作者为“已经有一版”指定的那一步开始，用你手上的那一版来做；前面的步骤记为“没有做”，不算通过。',advanced:'从作者为“已经熟练”指定的那一步开始；前面的步骤记为“没有做”，不算通过。',mobile_preview:'从作者为“先在手机上看看”指定的那一步开始；以后在电脑上打开同一个计划，从上次继续。'};

/** v3 D3: a version someone shared with this account. Open while the grant lives; starting makes a frozen copy in
 *  this account's own space and a plan from it. After revoking or expiry nothing of it is shown; one's own plans stay. */
export function SharedPage({id,go,japanPlanId,onOpenPlan}:{id:string;go:Go;japanPlanId?:string;onOpenPlan?:(planId:string)=>void}){
 const [learnerContext,setLearnerContext]=useState(emptyLearnerContext);
 const fromJapan=japanPlanId?'?japanPlan='+encodeURIComponent(japanPlanId):'';
 const back=japanPlanId?'#/japan/plan/'+encodeURIComponent(japanPlanId):'#/library';
 const frame=onOpenPlan?'us-page ul-lesson ul-embedded':'pj-page us-page ul-lesson';
 const backLink=onOpenPlan?null:<p className="us-crumb"><a href={back} onClick={e=>{e.preventDefault();go(back);}}>{t(japanPlanId?'← 返回联系邮件':'← 技能')}</a></p>;
 const q=useU<any>('/shared-skills/'+id+fromJapan),write=useShelfWrite('shared-lesson-start:'+id+':'+(japanPlanId??''));const [entry,setEntry]=useState(''),[agree,setAgree]=useState(false);const busy=write.busy,err=write.error,uncertain=write.uncertain;
 if(q.error)return <div className={frame}>{backLink}<ErrorBox error={q.error} onRetry={q.reload}/></div>;
 if(!q.data)return <div className={frame}>{japanPlanId?backLink:null}<Loading/></div>;
 const d=q.data,g=d.grant,L=d.lesson;const chosen=entry||L?.entries?.[0]?.kind||'';const needTools=!!L&&L.tools.length>0;const canStart=!!L&&g.allowedActions.includes('start');
 const practiceHref=(planId:string)=>'#/act/'+planId+fromJapan;
 const linkedPlan=japanPlanId&&d.planId?d.planId:null;
 const start=async()=>{const r=await write.run(write.uncertain?undefined:{method:'POST',path:'/shared-skills/'+id+'/start',body:{entry:chosen,grantTools:needTools&&agree?L.tools:[],...(hasLearnerContext(learnerContext)?{learnerContext}:{}),...(japanPlanId?{japanPlanId}:{})}}) as any;if(r){if(onOpenPlan)onOpenPlan(r.plan.id);else go(practiceHref(r.plan.id));}};
 return <div className={frame}>
  {backLink}
  <header className="us-top"><h1>{g.title}</h1><p className="pj-muted us-small">{t('来自：{who} · 用途：{why}',{who:g.authorName,why:g.purpose})} · v{g.version} · {t('到期：{d}',{d:fmtDate(g.expiresAt,true)})}</p>{d.available?<SaveToLibrary target={{kind:'share',id}}/>:null}</header>
  {g.status!=='active'?<p className="pj-warn" role="status">{g.status==='revoked'?t('对方已经撤回这次分享。'):t('这次分享已经到期。')}{g.revokeReason?' '+t('原因：{r}',{r:g.revokeReason}):''} {t('你自己的计划和作品还在。')}</p>
   :!d.available?<p className="pj-warn" role="status">{t('作者已经撤回或停用这个版本，不能再开始。你自己的计划和作品还在。')}</p>:null}
  {linkedPlan?<p>{onOpenPlan?<button type="button" className="pj-btn primary" onClick={()=>onOpenPlan(linkedPlan)}>{t('接着做，看反馈')}</button>
   :<a className="pj-btn primary" href={practiceHref(linkedPlan)} onClick={e=>{e.preventDefault();go(practiceHref(linkedPlan));}}>{t('接着做，看反馈')}</a>}</p>
   :!japanPlanId&&d.copyId?<p><a className="pj-btn" href={'#/learn/'+d.copyId} onClick={e=>{e.preventDefault();go('#/learn/'+d.copyId);}}>{t('我的进度')}</a></p>:null}
  {L?<>
   <p>{L.description}</p>
   {canStart&&!linkedPlan?<Section title={t('从哪里开始')}>
    <fieldset className="ul-entries"><legend className="pj-sr">{t('从哪里开始')}</legend>
     {L.entries.map((x:any)=><label key={x.kind} className="u-check ul-entry"><input type="radio" name="ul-sh-entry" checked={chosen===x.kind} disabled={busy||uncertain} onChange={()=>setEntry(x.kind)}/>
      <span><b>{t(ENTRY_LABEL[x.kind as keyof typeof ENTRY_LABEL])}</b> <span className="pj-muted us-small">{t('从第 {n} 步开始',{n:x.n})}</span><br/><span className="us-small">{L?.teaching?.entry_guidance?.[x.kind]??t(ENTRY_HELP[x.kind])}</span></span></label>)}
    </fieldset>
    <details className="ut-context-panel"><summary>{t('按我的情况开始（可选）')}</summary><LearnerContextFields prefix={'shared-learner-'+id} value={learnerContext} onChange={setLearnerContext} disabled={busy||uncertain}/></details>
    {needTools?<label className="u-check"><input type="checkbox" checked={agree} disabled={busy||uncertain} onChange={e=>setAgree(e.target.checked)}/>{t('同意它在这个计划里使用：{tools}',{tools:L.tools.join('、')})}</label>:null}
    <ErrorBox error={err}/>
    <p><button type="button" className="pj-btn primary" disabled={busy||!chosen||(needTools&&!agree)} onClick={()=>void start()}>{busy?t('正在建立…'):uncertain?t('确认上次开始结果'):t('开始')}</button></p>
    <p className="pj-muted us-small">{t('开始后，这个固定版本会存一份在你自己的空间里，你的计划、作品和反馈都只在你这里；分享撤回或到期后，它的步骤会停下。')}</p>
   </Section>:!canStart?<p className="pj-muted">{t('这次分享只允许打开看。')}</p>:null}
   {L.materials.length?<Section title={t('一起分享的资料')}><ul>{L.materials.map((m:any)=><li key={m.id}><b>{m.title}</b>{m.excerpt?<p className="us-small">{m.excerpt}</p>:null}</li>)}</ul></Section>:null}
   <Section title={t('步骤')}><ol className="ul-steps">{L.steps.map((s:any)=><li key={s.id}>{s.instruction}</li>)}</ol></Section>
  </>:null}
 </div>;
}
export function LessonPage({id,go}:{id:string;go:Go}){
 const [learnerContext,setLearnerContext]=useState(emptyLearnerContext);
 const q=useU<any>('/skill-versions/'+id+'/lesson');
 const [entry,setEntry]=useState(''),[agree,setAgree]=useState(false);const write=useShelfWrite('own-lesson-start:'+id),busy=write.busy,err=write.error,uncertain=write.uncertain;
 if(q.error)return <div className="pj-page us-page"><ErrorBox error={q.error} onRetry={q.reload}/>
  <p>{t('打不开这个学习入口。你的计划和记录都还在：')} <a href="#/" onClick={e=>{e.preventDefault();go('#/');}}>{t('我的分身')}</a> · <a href="#/library" onClick={e=>{e.preventDefault();go('#/library');}}>{t('技能')}</a></p></div>;
 if(!q.data)return <div className="pj-page us-page"><Loading/></div>;
 const d=q.data,v=d.version;
 const pojuCheck=v.id===POJU_CHECK_VERSION_ID;
 const c=(s:string)=>v.sample||pojuCheck?tx(s):s;
 const chosen=entry||d.entries[0]?.kind||'';const needTools=v.tools.length>0;
 const start=async()=>{const r=await write.run(write.uncertain?undefined:{method:'POST',path:'/guidance',body:{title:v.title,goal:v.goals[0]??'',skillVersionId:v.id,grantTools:needTools&&agree?v.tools:[],entry:chosen,generate:false,...(hasLearnerContext(learnerContext)?{learnerContext}:{})}}) as any;if(r)go('#/act/'+r.plan.id);};
 return <div className="pj-page us-page ul-lesson">
  <DemoBanner/>
  <p className="us-crumb"><a href="#/library" onClick={e=>{e.preventDefault();go('#/library');}}>{t('← 技能')}</a></p>
  <header className="us-top"><h1>{c(v.title)}</h1>
   <div className="us-meta"><Badge state={v.state==='published'?'ok':'paused'} label={v.state==='published'?t('可以使用'):v.state==='withdrawn'?t('已撤回'):t('已停用')}/><span className="pj-muted us-small">v{v.version}</span>{v.sample?<Badge state="paused" label={t('示例内容')}/>:null}</div>
   <p>{c(v.description)}</p>{v.state!=='disabled'?<SaveToLibrary target={{kind:'version',id:v.id}}/>:null}</header>
  {v.state==='withdrawn'?<p className="pj-warn" role="status">{t('作者已撤回这个版本：已经开始的计划和你自己的记录都还在，可以继续看；不能用它开始新的。')}{v.withdrawn?.reason?' '+t('原因：{r}',{r:v.withdrawn.reason}):''}</p>:null}
  {v.state==='disabled'?<p className="pj-warn" role="status">{t('这个版本因安全原因停用：不能再用它开始或继续做。')}</p>:null}
  {d.newer?<p className="pj-muted" role="status">{t('有更新的版本 v{v}。',{v:d.newer.version})} <a href={'#/learn/'+d.newer.id} onClick={e=>{e.preventDefault();go('#/learn/'+d.newer.id);}}>{t('打开新版本')}</a></p>:null}
  {d.mine.length?<Section title={t('你的进度')}>
   <ul className="ul-mine">{d.mine.map((p:any)=><li key={p.id}>
    <a href={'#/act/'+p.id} onClick={e=>{e.preventDefault();go('#/act/'+p.id);}}><b>{v.sample||pojuCheck&&p.title===POJU_CHECK_GUIDANCE.title?tx(p.title):p.title}</b></a>{' '}
    <span className="pj-muted us-small">{p.version&&p.versionId!==v.id?t('用的是 v{v}',{v:p.version})+' · ':''}{t('已完成 {done} / {total} 步',{done:p.done,total:p.total})}{p.skipped?' · '+t('{n} 步没有做',{n:p.skipped}):''} · <When at={p.updatedAt}/></span>
    {p.current?<p className="us-small">{t('进行到：{x}',{x:v.sample||pojuCheck&&POJU_CHECK_GUIDANCE.steps.some(step=>step.instruction===p.current.instruction)?tx(p.current.instruction):p.current.instruction})}</p>:null}
    {(p.state==='active'||p.state==='paused')&&p.versionState!=='disabled'?<p><a className="pj-btn primary" href={'#/act/'+p.id} onClick={e=>{e.preventDefault();go('#/act/'+p.id);}}>{t('从上次继续')}</a></p>:null}
   </li>)}</ul></Section>:null}
  {v.state==='published'?<Section title={d.mine.length?t('再开始一次'):t('从哪里开始')}>
   <fieldset className="ul-entries"><legend className="pj-sr">{t('从哪里开始')}</legend>
    {d.entries.map((x:any)=><label key={x.kind} className="u-check ul-entry"><input type="radio" name="ul-entry" checked={chosen===x.kind} disabled={busy||uncertain} onChange={()=>setEntry(x.kind)}/>
     <span><b>{t(ENTRY_LABEL[x.kind as keyof typeof ENTRY_LABEL])}</b> <span className="pj-muted us-small">{t('从第 {n} 步开始',{n:x.n})}</span><br/><span className="us-small">{v.teaching?.entry_guidance?.[x.kind]??t(ENTRY_HELP[x.kind])}</span></span></label>)}
   </fieldset>
   <details className="ut-context-panel"><summary>{t('按我的情况开始（可选）')}</summary><LearnerContextFields prefix={'lesson-learner-'+id} value={learnerContext} onChange={setLearnerContext} disabled={busy||uncertain}/></details>
   {needTools?<label className="u-check"><input type="checkbox" checked={agree} disabled={busy||uncertain} onChange={e=>setAgree(e.target.checked)}/>{t('同意它在这个计划里使用：{tools}',{tools:v.tools.join('、')})}</label>:null}
   <ErrorBox error={err}/>
   <p><button type="button" className="pj-btn primary" disabled={busy||!chosen||(needTools&&!agree)} onClick={()=>void start()}>{busy?t('正在建立…'):uncertain?t('确认上次开始结果'):t('开始')}</button></p>
   <p className="pj-muted us-small">{t('开始后会在“我的分身”里建一个计划，用的是这个固定版本；作者以后改了方法，你的计划不会跟着变。')}</p>
  </Section>:null}
  {d.moreMine?<p className="pj-muted us-small">{t('这里只列最近的 50 个计划；其余在“我的分身”里。')}</p>:null}
  {v.steps.length?<Section title={t('步骤')}><ol className="ul-steps">{v.steps.map((s:any)=><li key={s.id}>{c(s.instruction)}</li>)}</ol>
   {v.goals.length?<><h3 className="ux-h3">{t('目标')}</h3><ul>{v.goals.map((g:string,i:number)=><li key={i}>{c(g)}</li>)}</ul></>:null}
   {v.prerequisites.length?<><h3 className="ux-h3">{t('开始前需要')}</h3><ul>{v.prerequisites.map((g:string,i:number)=><li key={i}>{c(g)}</li>)}</ul></>:null}
  </Section>:null}
 </div>;
}
