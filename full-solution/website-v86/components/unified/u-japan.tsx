'use client';
// 学生主入口 (2026-11-16): three things a student does — 准备日本升学, 使用老师的 Skill and 用我的材料开始.
// 续五 (2026-11-16): 准备日本升学 is one page, in stages that open as the student gets there — 查学校或研究室 → 选我要做的事
// → 加上我的资料 → 开始写或接着已有稿 → 看反馈、修改、导出. The school, the lab and the task can be changed on the page; each
// stage has one main action and one example of what to write; what the page asks for (入学年月、学位、选拔类别、初稿) is
// asked when it is needed, with what it is used for. The library is the shared one (6,185 independent Skills): every
// school, lab or directory shows how far its evidence goes, when it was checked and its official sources; a lab only
// listed in a directory keeps 待核 for what the listing cannot tell. Once started, the task's own page (the same steps,
// work, feedback and versions as everywhere) is shown in place, at #/japan/plan/<id>, so a refresh or an old link comes
// back to it. Official pages open in a new tab; nothing on this page is lost by opening one. Nothing needs a model to
// search, choose or start. Official names and quoted text stay as written; everything else follows the page language.
import {AddReferenceSkill} from './u-add-reference';
import {JapanTargetOptions} from './u-japan-target-options';
import type {TargetContentLanguage,TargetField} from '../../lib/unified/japan-target-options';
import {useCatalogueQuery} from './u-catalogue-query';
import {useCatalogueDiscoveryState,type CatalogueDiscoveryState} from './u-catalogue-discovery-state';
import {useEffect,useId,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {t,tx,fmtDate,keep,currentLang} from '../poju/poju-i18n';
import {u,useU,useSpace,newKey,ownMaterials,uploadFile,type UError} from './u-api';
import {SaveToLibrary} from './u-saved-library';
import {ErrorBox,Loading,Section,Empty,Badge,artifactFieldLabel} from './u-kit';
import {UrlImport,extractUpload,UPLOAD_ACCEPT} from './u-shell';
import {withMedia} from './u-media';
import {GuidePlan,WorkExport} from './u-guide';
import {StudentAgentPanel} from './u-student-agent-panel';
import {japanApplicationGuideStepLanguage} from '../../lib/unified/japan-application-guide';
import {SharedPage} from './u-lesson';
import {ReferenceCompare,compareKey,type CompareCandidate} from './u-reference-compare';
import {FacultyDetail,facultyField} from './u-faculty-detail';
import {FacultyShortlistButton,FacultyShortlistPanel,useFacultyShortlist} from './u-faculty-shortlist';
import {ManualCheck,manualCheckText,type CheckDraft} from '../products/poju-manual-check';
import './u-japan.css';

type Go=(h:string)=>void;
const OWN_LABEL:Record<string,string>={national:'国立',public:'公立',private:'私立'};
const targetUiLanguage=():TargetContentLanguage=>currentLang()==='ja'?'ja':currentLang()==='en'?'en':'zh';
const labLabel=()=>currentLang()==='zh'?keep('研究室'):t('研究室（升学目录）');
const SOURCE_ROLE:Record<string,string>={identity:'学校身份来源',university:'学校官网',research:'研究室官网',directory:'研究目录',admissions:'招生入口',history:'学校沿革'};
const EVIDENCE:Record<string,{label:string;tone:string}>={'institution-record':{label:'学校身份记录',tone:'paused'},'official-detail':{label:'已核到校方详情页',tone:'completed'},'official-directory':{label:'只核到校方目录列名',tone:'awaiting_feedback'},'official-faculty':{label:'校方教员档案已核对',tone:'completed'},'official-faculty-roster':{label:'校方具名教员名录',tone:'awaiting_feedback'}};
const hostOf=(x:string)=>{try{return new URL(x).hostname.replace(/^www\./,'');}catch{return x;}};
const Ext=({href,children}:{href:string;children?:ReactNode})=><a href={href} target="_blank" rel="noreferrer noopener">{children??hostOf(href)}</a>;
const EvidenceBadge=({ev}:{ev?:string|null})=>ev&&EVIDENCE[ev]?<Badge state={EVIDENCE[ev].tone} label={t(EVIDENCE[ev].label)}/>:null;
function OfficialSourceTitle({title}:{title:string}){
 // Source notes in the catalog may append a Chinese description to an official Japanese name.
 const suffix=title.match(/^(.*?)(\s+(?:研究室详情入口|校方公布的研究入口|机构入口|网址来源)|设立与学生募集停止公告)$/);
 if(suffix)return <><span lang="ja">{suffix[1]}</span><span lang="zh">{suffix[2]}</span></>;
 const lookup=/(?:校方|官方).*(?:入口|目录)$/.test(title);
 return <span lang={lookup?'zh':'ja'}>{title}</span>;
}

/** The three things a student starts from, each with what they take away. */
export function StudentActions({go}:{go:Go}){
 return <section className="pd-card uj-actions" aria-labelledby="uj-act-h"><h2 id="uj-act-h">{t('现在要做什么？')}</h2>
  <div className="uj-outreach-entry">
   <p>{t('已经有日文草稿？带着原稿查研究室、核对联系要求，然后接着改。')}</p>
   <button type="button" className="pj-btn primary" onClick={()=>go('#/japan/outreach')}>{t('联系研究室，写第一封邮件')}</button>
  </div>
  <div className="uj-action-grid">
   <button type="button" className="uj-action" onClick={()=>go('#/japan')}><b>{t('准备日本升学')}</b><span>{t('查学校或研究室，在同一页写联系邮件、申请核对表或志望理由书')}</span><small>{t('做完带走：一份能直接用的稿子，每条要求都带官方出处或标「待核」')}</small></button>
   <button type="button" className="uj-action" onClick={()=>go('#/library/shared')}><b>{t('找老师布置的练习')}</b><span>{t('打开老师分享给你的练习，看示范和完成标准，交作品拿反馈')}</span><small>{t('做完带走：按老师的标准改好的作品和每一版的反馈')}</small></button>
   <button type="button" className="uj-action" onClick={()=>go('#/own')}><b>{t('用我的材料开始')}</b><span>{t('用自己的文档、草稿或记录，选一种方法，从已有的稿子开始改')}</span><small>{t('做完带走：首稿和修订稿都保留，导出时带上用的方法')}</small></button>
  </div></section>;
}

/** 续五: what the student can go on with — each task's current step and how many versions they handed in. */
export function ContinueWork({go}:{go:Go}){
 const r=useU<any>('/guidance');
 const xs:any[]=(r.data?.plans??[]).filter((p:any)=>p.state==='active'&&!p.sample).slice(0,5);
 if(!xs.length)return null;
 return <section className="pd-card uj-continue" aria-labelledby="uj-cont-h"><h2 id="uj-cont-h">{t('接着上次的作品')}</h2>
  <ul className="uj-cont-list">{xs.map(p=><li key={p.id}>
   <button type="button" className="uj-cont" onClick={()=>go(p.japan?'#/japan/plan/'+p.id:'#/act/'+p.id)}>
    <b>{p.title}</b>
    <span className="pj-muted us-small">{p.current?t('现在：{step}',{step:p.current.instruction.split('\n')[0].slice(0,80)}):t('所有步骤都已处理')} · {p.work?.versions?t('已在本站提交 {n} 版',{n:p.work.versions}):t('还没交过')}</span>
   </button></li>)}</ul></section>;
}

/** 续五: a teacher's practice shared with this student, opened at once — the practice, its example, its standard and
 *  where the feedback is. Only shares that are live; the author's private material never comes here. */
export function TeacherShared({go,onOpenPractice}:{go:Go;onOpenPractice?:(grantId:string,trigger:HTMLButtonElement)=>void}){
 const list=useU<any>('/shared-skills');
 const live:any[]=(list.data?.shared??[]).filter((g:any)=>g.status==='active');
 if(onOpenPractice)return <details className="pd-card uj-stage uj-linked-practice">
  <summary>{t('用老师的练习')}</summary>
  <p className="pj-muted us-small">{t('练习使用老师分享的版本。返回后可以接着改邮件，原稿和资料由你保管。')}</p>
  {list.error?<ErrorBox error={list.error} onRetry={()=>void list.reload()}/>:!list.data?<Loading/>:live.length?<ul>
   {live.map(g=><li key={g.id}>
    <div><b>{g.title}</b> <span className="pj-muted us-small">v{g.version}</span></div>
    <button type="button" className="pj-btn" aria-haspopup="dialog" onClick={e=>onOpenPractice(g.id,e.currentTarget)}>{t('打开练习')}</button>
   </li>)}
  </ul>:<p className="us-small">{t('目前没有老师分享给你的练习。可以继续核对资料和修改邮件。')}</p>}
 </details>;
 if(!live.length)return null;
 return <section className="pd-card uj-shared" aria-labelledby="uj-sh-h"><h2 id="uj-sh-h">{t('老师给你的练习')}</h2>
  {live.slice(0,3).map(g=><SharedPractice key={g.id} id={g.id} go={go}/>)}</section>;
}

/** An assigned exercise opens above the email so the email's form and scroll stay in place. */
function LinkedPractice({grantId,japanPlanId,go,onBack}:{grantId:string;japanPlanId:string;go:Go;onBack:()=>void}){
 const [practicePlanId,setPracticePlanId]=useState<string|null>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const body=useRef<HTMLDivElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const labelId=useId();
 useEffect(()=>{const el=dialog.current;if(el&&!el.open)el.showModal();},[]);
 const back=()=>{dialog.current?.close();onBack();};
 const openPlan=(id:string)=>{
  setPracticePlanId(id);
  body.current?.scrollTo({top:0});
  heading.current?.focus({preventScroll:true});
 };
 return <dialog className="uj-practice-dialog" ref={dialog} aria-labelledby={labelId} onCancel={e=>{e.preventDefault();back();}}>
  <header className="uj-practice-header"><h2 id={labelId} ref={heading} tabIndex={-1}>{t('老师给你的练习')}</h2>
   <button type="button" className="pj-btn" onClick={back}>{t('← 返回联系邮件')}</button></header>
  <div className="uj-practice-body" ref={body}>
   {practicePlanId?<GuidePlan id={practicePlanId} go={go} embedded/>
    :<SharedPage id={grantId} go={go} japanPlanId={japanPlanId} onOpenPlan={openPlan}/>}
  </div>
 </dialog>;
}
function SharedPractice({id,go}:{id:string;go:Go}){
 const v=useU<any>(`/shared-skills/${id}`,[id]);const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);const key=useRef<string|null>(null);
 const d=v.data;if(!d)return v.error?<ErrorBox error={v.error}/>:<Loading/>;
 const L=d.lesson;
 const hand=L?.steps?.find((s:any)=>s.id===L.entries?.[0]?.stepId)??L?.steps?.[0]??null;
 const fields:string[]=hand?.fields??[];
 const start=async()=>{setBusy(true);setErr(null);key.current??=newKey();try{const r=await u<any>('POST',`/shared-skills/${id}/start`,{},{idem:key.current});go('#/act/'+r.plan.id);}catch(e){if((e as UError).code!=='NETWORK')key.current=null;setErr(e as UError);}finally{setBusy(false);}};
 return <article className="uj-practice">
  <p className="uj-name"><b>{d.grant.title}</b> <span className="pj-muted">v{d.grant.version} · {t('老师：{name}',{name:d.grant.authorName})}</span></p>
  {!d.available?<p className="pj-warn us-small">{t('这份练习现在不能打开（授权到期、撤回或作者停用）。你已经交的作品和反馈还在。')}</p>:<>
   {hand?<dl className="u-kv uj-practice-kv">
    <dt>{t('练习')}</dt><dd>{hand.instruction}</dd>
    {hand.example?<><dt>{t('示范')}</dt><dd className="ug-pre">{hand.example}</dd></>:null}
    {hand.criteria?.length?<><dt>{t('完成标准')}</dt><dd><ol className="us-small">{hand.criteria.map((c:any)=><li key={c.id}>{c.criterion}</li>)}</ol></dd></>:null}
    <dt>{t('交什么')}</dt><dd>{fields.map(field=>artifactFieldLabel(field,fields)??field).join(currentLang()==='en'?', ':'、')||t('作品')}</dd>
   </dl>:null}
   <ErrorBox error={err}/>
   <p className="ug-trial-actions">{d.planId?<button type="button" className="pj-btn primary" onClick={()=>go('#/act/'+d.planId)}>{t('接着做，看反馈')}</button>
    :d.grant.allowedActions.includes('start')?<button type="button" className="pj-btn primary" disabled={busy} onClick={()=>void start()}>{busy?t('正在建立…'):t('开始这份练习')}</button>:null}
    {' '}<button type="button" className="pj-link" onClick={()=>go('#/shared/'+id)}>{t('看全部步骤和教材')}</button></p>
  </>}
 </article>;
}

/** 续五: while any of the student's materials is still being read, the list is fetched again every 3 seconds. */
function useReading(mine:any[],reload:()=>Promise<void>|void){
 const reading=mine.filter((m:any)=>m.parse?.state==='queued'||m.parse?.state==='processing').map((m:any)=>m.id).join(',');
 useEffect(()=>{if(!reading)return;const h=setInterval(()=>void reload(),3000);return()=>clearInterval(h);},[reading]);// eslint-disable-line react-hooks/exhaustive-deps
}

// ——— 准备日本升学 (one page) ——————————————————————————————————————————————————————————
export type JapanRefKind='jp_school'|'jp_lab'|'jp_faculty';
type Ref={kind:JapanRefKind;id:string;rev?:number;title:string;field?:string|null;cardKind?:string;evidence?:string|null;schoolCode?:string|null;schoolName?:string|null;aliases?:string[]};
export type FinderKind='jp_school'|'lab'|'directory'|'jp_faculty';
type Preset={kind:JapanRefKind;id:string;rev?:number};
type Task='outreach'|'application'|'statement';
const TASKS:{key:Task;title:string;takes:string;example:string;methods:string[]}[]=[
 {key:'outreach',title:'联系研究室的邮件',takes:'做完带走：一封可修改的日文邮件草稿，发不发由你决定',example:'例如：「先生の○○に関する論文を拝読し…」写清你读过的一篇和你自己做过的一件事',methods:['lab-outreach']},
 {key:'application',title:'申请核对表',takes:'做完带走：一页按选拔类别核对的清单，分「已从当年官网核对 / 本人提供 / 待核」',example:'例如：「出愿期间｜待核｜下一步：募集要项 PDF 第 2 页」',methods:['japan-grad-application']},
 {key:'statement',title:'志望理由书',takes:'做完带走：一版志望理由书，首稿和每次修改都保留',example:'例如：从「我在本科做过的一个实验」写起，接到想在这个研究室做的问题',methods:['statement-of-purpose']},
];
/** What the page asks before starting, and what each answer is used for. */
const NEED:{key:'targetYear'|'degree'|'direction'|'category';label:string;ph:string;why:Record<Task,string>}[]=[
 {key:'targetYear',label:'入学年月',ph:'例如：2027年4月',why:{application:'用来找对应年度的募集要项',outreach:'写进邮件，老师知道你打算何时入学',statement:'志望理由书里写清入学时间'}},
 {key:'degree',label:'学位',ph:'例如：修士',why:{application:'不同学位的要求不同',outreach:'说明你申请的是修士还是博士',statement:'写清申请的课程'}},
 {key:'direction',label:'研究方向',ph:'例如：薄膜光学测量',why:{application:'核对研究科和专攻是否对得上',outreach:'邮件里的研究关联从这里开始',statement:'志望理由书的主线'}},
 {key:'category',label:'选拔类别',ph:'例如：一般选拔（不确定写「不确定」）',why:{application:'资格和材料按选拔类别查',outreach:'不确定也可以写「不确定」',statement:'不确定也可以写「不确定」'}},
];

export function JapanPage({go,planId,preset,outreach=false,initialKind='jp_school'}:{go:Go;planId?:string|null;preset?:Preset|null;outreach?:boolean;initialKind?:FinderKind}){
 const space=useSpace();
 if(planId)return <JapanWork key={planId} planId={planId} go={go}/>;
 return <JapanStart key={space} go={go} preset={preset??null} outreach={outreach} initialKind={initialKind}/>;
}

/** Stages 1–3 and the start: before a task exists. */
function JapanStart({go,preset,outreach,initialKind}:{go:Go;preset:Preset|null;outreach:boolean;initialKind:FinderKind}){
 const [refs,setRefs]=useState<Ref[]>([]);const [finder,setFinder]=useState(true);
 const [finderKind,setFinderKind]=useState<FinderKind>(initialKind);
 const shortlist=useFacultyShortlist(initialKind==='jp_faculty'||preset?.kind==='jp_faculty');
 const [candidates,setCandidates]=useState<CompareCandidate[]>([]);
 const [compareKind,setCompareKind]=useState<CompareCandidate['kind']|null>(null);
 const compareTrigger=useRef<HTMLButtonElement|null>(null);
 const [selectedTask,setTask]=useState<Task|null>(null);
 const [original,setOriginal]=useState('');
 const [own,setOwn]=useState({targetYear:'',degree:'',direction:'',category:'',note:''});
 const [mats,setMats]=useState<string[]>([]),[draftId,setDraftId]=useState('');
 const [preview,setPreview]=useState<{signature:string;result:any}|null>(null);
 const [err,setErr]=useState<UError|null>(null),[busy,setBusy]=useState(false);const key=useRef<{signature:string;value:string}|null>(null);
 const plans=useU<any>('/guidance');
 // a link from the teacher's page or the reconciliation table opens with that record chosen
 useEffect(()=>{if(!preset)return;u<any>('GET',`/ref/items/${preset.kind}/${encodeURIComponent(preset.id)}${preset.rev?'?rev='+preset.rev:''}`).then(r=>{const live=r.mergedInto?{kind:preset.kind,id:r.mergedInto}:null;
  if(live)return u<any>('GET',`/ref/items/${live.kind}/${encodeURIComponent(live.id)}`).then(x=>choose(refOf(x.item)));choose(refOf(r.item));}).catch(()=>{});},[preset?.kind,preset?.id,preset?.rev]);// eslint-disable-line react-hooks/exhaustive-deps
 const choose=(r:Ref)=>{
  // A plan has one target. Selecting a person or lab replaces the previous target.
  setRefs(xs=>[...xs.filter(x=>r.kind==='jp_school'
   ?x.kind!=='jp_school'&&(!x.schoolCode||x.schoolCode===r.id)
   :x.kind==='jp_school'&&(!r.schoolCode||x.id===r.schoolCode)),r]);
  setFinder(false);key.current=null;
 };
 const isCompared=(candidate:CompareCandidate)=>candidates.some(x=>compareKey(x)===compareKey(candidate));
 const canCompare=(candidate:CompareCandidate)=>!busy&&candidates.filter(x=>x.kind===candidate.kind).length<3;
 const toggleCompare=(candidate:CompareCandidate)=>setCandidates(items=>{
  if(items.some(x=>compareKey(x)===compareKey(candidate)))return items.filter(x=>compareKey(x)!==compareKey(candidate));
  return items.filter(x=>x.kind===candidate.kind).length<3?[...items,candidate]:items;
 });
 const closeCompare=()=>{
  setCompareKind(null);
  requestAnimationFrame(()=>compareTrigger.current?.focus());
 };
 const chooseCompared=(candidate:CompareCandidate)=>{
  setCompareKind(null);
  choose(refOf(candidate));
  requestAnimationFrame(()=>document.getElementById('uj-s1')?.focus());
 };
 const lab=refs.find(x=>x.kind==='jp_lab'&&x.cardKind==='lab')??null;
 const faculty=refs.find(x=>x.kind==='jp_faculty')??null;
 const target=faculty??lab;
 const task=outreach?(target?'outreach':null):selectedTask;
 const schoolRef=refs.find(x=>x.kind==='jp_school')??target??refs[0];
 const school=schoolRef?.schoolCode&&schoolRef?.schoolName?{code:schoolRef.schoolCode,name:schoolRef.schoolName}:null;
 const openFinder=(k:FinderKind)=>{if(k==='jp_faculty')shortlist.enable();setFinderKind(k);setFinder(true);};
 const canTask=(k:Task)=>k!=='outreach'||!!target;
 useEffect(()=>{if(!outreach&&task&&!canTask(task))setTask(null);},[target?.id]);// eslint-disable-line react-hooks/exhaustive-deps
 // a checklist does not start from a draft (review: a draft chosen for an email or a statement is dropped when switching)
 useEffect(()=>{if(task==='application')setDraftId('');},[task]);
 const hasOriginal=outreach&&original.trim().length>0;
 const originalReady=!hasOriginal||original.replace(/\s/g,'').length>=4;
 const useDraft=task!=='application'&&!hasOriginal&&!!draftId;
 const body=task&&refs.length?{refs:refs.map(({kind,id,rev})=>({kind,id,rev})),intent:task,methodIds:TASKS.find(x=>x.key===task)!.methods,own:{...own,materialIds:mats,...(useDraft?{draftMaterialId:draftId}:{})}}:null;
 const sig=JSON.stringify(body);
 const pv=preview?.signature===sig?preview.result:null;
 const facultyAdmissions=pv?.cards?.find((card:{kind:string})=>card.kind==='jp_faculty')?.admissionsUrl;
 useEffect(()=>{
  if(!body)return;
  setErr(null);
  let current=true;
  const h=setTimeout(()=>u<any>('POST','/japan/preview',body).then(result=>{
   if(current)setPreview({signature:sig,result});
  }).catch(e=>{if(current){setPreview(null);setErr(e as UError);}}),350);
  return()=>{current=false;clearTimeout(h);};
 },[sig]);// eslint-disable-line react-hooks/exhaustive-deps
 const start=async()=>{if(!body||!pv||busy||!originalReady)return;setBusy(true);setErr(null);
  const request=hasOriginal?{...body,own:{...body.own,draftText:original}}:body;
  const signature=JSON.stringify(request);
  if(key.current?.signature!==signature)key.current={signature,value:newKey()};
  try{const r=await u<any>('POST','/japan/start',request,{idem:key.current.value});go('#/japan/plan/'+r.plan.id);}catch(e){if((e as UError).code!=='NETWORK')key.current=null;setErr(e as UError);}finally{setBusy(false);}};
 // the student's tasks for this school or lab: to go on with instead of starting again
 const mine:any[]=(plans.data?.plans??[]).filter((p:any)=>{
  if(!p.japan||p.state==='archived')return false;
  if(outreach&&!target)return false;
  if(outreach&&p.japan.intent!=='outreach')return false;
  const selected=faculty?[faculty]:outreach&&lab?[lab]:refs;
  return p.japan.refs.some((r:any)=>selected.some(x=>x.kind===r.kind&&(x.id===r.id||x.aliases?.includes(r.id))));
 });
 const stage=!refs.length?1:!task?2:3;
 return <div className="pj-page uj-page uj-work">
  <p className="us-crumb"><a href="#/" onClick={e=>{e.preventDefault();go('#/');}}>{t('← 返回')}</a></p>
  <header><h1>{t(outreach?(faculty?'联系导师，写第一封邮件':'联系研究室，写第一封邮件'):'准备日本升学')}</h1>
   <p className="pj-muted">{t(outreach?'选研究室或导师，核对联系要求，再准备第一封日文邮件。':'在这里查大学、研究室和导师，继续准备首封邮件、申请核对表或志望理由书。')}</p></header>
  {outreach?<section className="pd-card uj-stage uj-original" aria-labelledby="uj-original-h">
   <h2 id="uj-original-h">{t('从手头的原稿开始')}</h2>
   <label className="pj-field"><span>{t('我的日文原稿')}</span>
    <small className="pj-muted">{t('可选。开始后会保留原文，并把能识别的部分放进编辑框。没有原稿也可以继续。')}</small>
    <textarea lang="ja" rows={5} maxLength={20000} value={original} onChange={e=>setOriginal(e.target.value)} disabled={busy}/></label>
   {!originalReady?<p className="pj-warn us-small">{t('原稿至少需要四个非空白字符，也可以留空从头写。')}</p>:null}
  </section>:<Stages at={stage}/>}
  <section className="pd-card uj-stage" aria-labelledby="uj-s1"><h2 id="uj-s1" tabIndex={-1}>{t('1. 查学校、研究室或导师')}</h2>
   {refs.length?<div className="uj-chosen">{refs.map(r=><span key={r.kind+r.id} className="ug-pill uj-chip"><b lang="ja">{r.title}</b>{r.field?<small lang="ja">{r.field}</small>:null} <EvidenceBadge ev={r.evidence}/> <button type="button" className="pj-link" aria-label={t('去掉')} onClick={()=>setRefs(xs=>xs.filter(x=>x!==r))}>×</button></span>)}
    {!finder?<><button type="button" className="pj-btn" onClick={()=>openFinder('lab')}>{school?t('查 {school} 的研究室',{school:school.name}):t('查研究室')}</button>
     <button type="button" className="pj-btn" onClick={()=>openFinder('jp_faculty')}>{t(faculty?'查其他导师':'查导师')}</button>
     <button type="button" className="pj-btn quiet" onClick={()=>openFinder('jp_school')}>{t('换一个或再加一个')}</button></>:null}</div>:null}
   <FacultyShortlistPanel list={shortlist} onChoose={item=>choose(refOf(item))} onCompare={toggleCompare} isCompared={isCompared} canCompare={canCompare}/>
   {candidates.length>0?<div className="uj-compare-tray" role="group" aria-label={t('比较候选')}>
    {(['jp_school','jp_lab','jp_faculty'] as const).map(kind=>{
     const list=candidates.filter(x=>x.kind===kind);
     return list.length?<div className="uj-compare-group" key={kind}>
      <p className="us-small"><b>{t(kind==='jp_school'?'大学候选':kind==='jp_lab'?'研究室候选':'导师候选')}</b> · {t(list.length===3?'最多比较 3 个':'已选 {n} 个',{n:list.length})}</p>
      <button type="button" className="pj-btn" aria-haspopup="dialog" onClick={e=>{compareTrigger.current=e.currentTarget;setCompareKind(kind);}}>{t(list.length===1?'查看已选（{n}）':'比较已选（{n}）',{n:list.length})}</button>
      {list.length===1?<small className="pj-muted">{t('再加一个即可比较')}</small>:null}
     </div>:null;
    })}
   </div>:null}
   {finder?<Finder key={(school?.code??'all')+':'+finderKind} initialKind={finderKind} school={school} onChoose={choose} onCompare={toggleCompare} isCompared={isCompared} canCompare={canCompare} allowDirectoryChoice={!outreach} allowFaculty shortlist={shortlist} onFacultyTab={shortlist.enable}/>:null}
   {refs.map(r=><ChosenDetail key={r.kind+r.id} r={r}/>)}
   {compareKind?<ReferenceCompare kind={compareKind} candidates={candidates.filter(x=>x.kind===compareKind)} busy={busy} onChoose={chooseCompared} onClose={closeCompare} onRemove={candidate=>{
    if(candidates.filter(x=>x.kind===compareKind).length===1){setCompareKind(null);requestAnimationFrame(()=>document.getElementById('uj-s1')?.focus());}
    toggleCompare(candidate);
   }}/>:null}
  </section>
  {refs.length&&(!outreach||mine.length)?<section className="pd-card uj-stage" aria-labelledby="uj-s2"><h2 id="uj-s2">{t(outreach?(faculty?'这位导师的已有邮件':'这个研究室的已有邮件'):'2. 选我要做的事')}</h2>
   {mine.length?<div className="uj-mine">{!outreach?<p className="us-small"><b>{t('你已经为这里开始过：')}</b></p>:null}<ul className="uj-cont-list">{mine.slice(0,4).map(p=><li key={p.id}><button type="button" className="uj-cont" onClick={()=>go('#/japan/plan/'+p.id)}><b>{p.title}</b><span className="pj-muted us-small">{p.current?t('现在：{step}',{step:p.current.instruction.split('\n')[0].slice(0,60)}):t('所有步骤都已处理')} · {p.work?.versions?t('已交 {n} 版',{n:p.work.versions}):t('还没交过')}</span></button></li>)}</ul></div>:null}
   {outreach?null:
   <div className="uj-task-grid" role="radiogroup" aria-label={t('要做的事')}>{TASKS.map(x=>{const ok=canTask(x.key);return <label key={x.key} className={'uj-task'+(task===x.key?' is-on':'')+(ok?'':' is-off')}>
    <input type="radio" name="uj-task" checked={task===x.key} disabled={!ok} onChange={()=>setTask(x.key)}/>
    <span><b>{t(x.key==='outreach'&&faculty?'写给这位导师的邮件':x.title)}</b><small>{t(x.takes)}</small><small className="pj-muted">{t(x.example)}</small>{!ok?<small className="pj-warn">{t('先选一个研究室或一位导师')}</small>:null}</span></label>;})}</div>}
  </section>:null}
  {task?<section className="pd-card uj-stage" aria-labelledby="uj-s3"><h2 id="uj-s3">{t(outreach?'2. 填写申请信息':'3. 加上我的资料')}</h2>
   <p className="pj-muted us-small">{t('只问这件事用得上的：每一栏下面写着它用在哪里。')}</p>
   <div className="uj-grid2">{NEED.map((n,i)=><div key={n.key}><JapanTargetOptions id={'uj-start-'+n.key} label={t(n.label)} field={(['term','degree','direction','category'] as TargetField[])[i]} value={own[n.key]} contentLanguage={targetUiLanguage()} maxLength={n.key==='direction'?200:n.key==='category'?80:40} onChange={value=>setOwn(o=>({...o,[n.key]:value}))}/></div>)}</div>
   {outreach?<details className="uj-add"><summary className="us-small">{t('加上其他资料（可选）')}</summary>
    <MyMaterials mats={mats} setMats={setMats} draftId={draftId} setDraftId={setDraftId} allowDraft={!hasOriginal}/>
   </details>:<MyMaterials mats={mats} setMats={setMats} draftId={draftId} setDraftId={setDraftId} allowDraft={task!=='application'}/>}
   <ErrorBox error={err}/>
   {pv?<div className="uj-preview" aria-live="polite">
    <p className="us-small"><b>{t('开始后会有：')}</b>{pv.title}</p>
    <ApplicationContext references={pv.cards.map((card:any)=>({...card,source:officialSource(card.kind,card.faculty??{...card,site:card.school?.site})}))} methods={pv.methods}/>
    {pv.recipient?<p className="us-small"><b>{t('拟联系的教员')}</b> · <span lang="ja">{pv.recipient.salutation}</span> · <Ext href={pv.recipient.profileUrl}>{t('打开校方档案')}</Ext></p>:null}
    {facultyAdmissions?<p className="us-small"><Ext href={facultyAdmissions}>{t('打开招生入口')}</Ext></p>:null}
    <ol className="us-small">{pv.steps.map((s:any,i:number)=><li key={i}>{s.instruction.split('\n')[0]} <span className="pj-muted">{t('交：{f}',{f:s.fields.join('、')})}</span></li>)}</ol>
    {pv.missing.length?<p className="pj-warn us-small">{t(hasOriginal?'还缺：{x}。可以先改稿，再在核对项补充。':'还缺：{x}。可以先开始，第一步里再补。',{x:pv.missing.join('、')})}</p>:<p className="us-small">{t('你填的申请对象会作为第一步的第 1 版保存。')}</p>}
    {!pv.ai.available?<p className="pj-muted us-small">{t('AI 现在不能用：照样可以开始、保存和交作品；需要 AI 的复核会如实标为未评分。')}</p>:null}
   </div>:body&&!err?<Loading what={t('正在准备预览…')}/>:null}
   <p className="ug-trial-actions"><button type="button" className="pj-btn primary" disabled={busy||!pv||!originalReady} onClick={()=>void start()}>{busy?t('正在建立…'):hasOriginal?t('用这份原稿开始'):useDraft?t('用这份稿开始'):t('建立写作任务')}</button></p>
  </section>:null}
 </div>;
}
const refOf=(x:any):Ref=>x.kind==='jp_school'?{kind:'jp_school',id:x.id,rev:x.rev,title:x.data.name,evidence:x.data.skill?.evidence??null,schoolCode:x.id,schoolName:x.data.name}
 :{kind:x.kind,id:x.id,rev:x.rev,title:`${x.data.name}（${x.data.university}）`,field:x.kind==='jp_lab'?x.data.field??null:null,cardKind:x.data.cardKind,evidence:x.data.evidence??null,schoolCode:x.data.schoolCode??null,schoolName:x.data.university,aliases:x.data.aliases??[]};

function Stages({at}:{at:number}){
 const xs=['查升学对象','选要做的事','加上资料','写和改','导出'];
 return <ol className="uj-stages" aria-label={t('进度')}>{xs.map((x,i)=><li key={x} className={i+1<at?'is-done':i+1===at?'is-now':''} aria-current={i+1===at?'step':undefined}>{t(x)}</li>)}</ol>;
}

/** Search the shared library: schools, labs and directories, a page at a time. */
type FinderCompare={onCompare?:(x:any)=>void;isCompared?:(x:any)=>boolean;canCompare?:(x:any)=>boolean};
type FacultySchool={code:string;name:string;count:number};
type FinderSchool={code:string;name:string;siteUrl?:string|null};
type FacultyShortlist=ReturnType<typeof useFacultyShortlist>;
type FacetCount={count:number;schools:Record<string,number>};
const FACULTY_FIELDS:Record<string,string>={
 'optics-electronics':'光学与电子','materials-physics':'材料与物性','mechanical-energy':'机械与能源',
 'civil-architecture':'土木与建筑','computing-information':'计算机与信息','chemistry-environment':'化学与环境',other:'其他研究领域',
};
const FACULTY_EVIDENCE={
 'named-master-guidance':'校方具名修士指导记录','exact-linked-lab':'有精确关联的站内研究室',
};
export function Finder({onChoose,label,initialKind='jp_school',directCategory=false,school,allowDirectoryChoice=true,allowFaculty=false,library=false,objectDirectory=false,pickSkill=false,refreshKey=0,onCompare,isCompared,canCompare,shortlist,onFacultyTab,onOpenFaculty}:{onChoose:(r:Ref)=>void;label?:string;initialKind?:FinderKind;directCategory?:boolean;school?:{code:string;name:string}|null;allowDirectoryChoice?:boolean;allowFaculty?:boolean;library?:boolean;objectDirectory?:boolean;pickSkill?:boolean;refreshKey?:number;shortlist?:FacultyShortlist;onFacultyTab?:()=>void;onOpenFaculty?:()=>void}&FinderCompare){
 const onlySkills=pickSkill||(library&&!objectDirectory);
 const initial=new URLSearchParams({kind:initialKind==='lab'||initialKind==='directory'?'jp_lab':initialKind,limit:'20',offset:'0'});
 if(onlySkills&&(initialKind==='jp_school'||initialKind==='lab'))initial.set('has','skill');
 if(initialKind==='lab'||initialKind==='directory')initial.set('lkind',initialKind);
 if(school)initial.set('school',school.code);
 const [finderState,setFinderState]=useCatalogueDiscoveryState({kind:initialKind,q:'',pref:'',ownership:'',ev:'',offset:0,pageSize:20,scopeSchool:school??null,cluster:'',facultyEvidence:'',query:initial.toString()},library,!directCategory);
 const {kind,q,pref,ownership,ev,offset,pageSize,scopeSchool,cluster,facultyEvidence}=finderState;
 // A saved search keeps its keyword, school and page when moving between the object and Skill catalogues.
 const submitted=new URLSearchParams(finderState.query);
 if(onlySkills&&(kind==='jp_school'||kind==='lab'))submitted.set('has','skill');else submitted.delete('has');
 const query=submitted.toString();
 const edit=<K extends keyof CatalogueDiscoveryState>(key:K,value:CatalogueDiscoveryState[K])=>setFinderState(state=>({...state,[key]:value}));
 const setKind=(v:FinderKind)=>edit('kind',v),setQ=(v:string)=>edit('q',v),setPref=(v:string)=>edit('pref',v),setOwnership=(v:string)=>edit('ownership',v),setEv=(v:string)=>edit('ev',v),setOffset=(v:number)=>edit('offset',v),setPageSize=(v:number)=>edit('pageSize',v),setScopeSchool=(v:FinderSchool|null)=>edit('scopeSchool',v),setCluster=(v:string)=>edit('cluster',v),setFacultyEvidence=(v:string)=>edit('facultyEvidence',v),setQuery=(v:string)=>edit('query',v);
 const facultySchool=scopeSchool?.code??'';const pageLock=useRef(false);
 const searchInput=useRef<HTMLInputElement>(null);
 const build=(o:Partial<CatalogueDiscoveryState>={})=>{const v={...finderState,...o};
  const p=new URLSearchParams({kind:v.kind==='lab'||v.kind==='directory'?'jp_lab':v.kind,limit:String(v.pageSize),offset:String(v.offset)});if(v.q.trim())p.set('q',v.q.trim());
  if(onlySkills&&(v.kind==='jp_school'||v.kind==='lab'))p.set('has','skill');
  if(v.scopeSchool)p.set('school',v.scopeSchool.code);
  if(v.kind==='lab'||v.kind==='directory'){
   p.set('lkind',v.kind);
  }
  if(v.kind==='jp_faculty'){
   if(v.cluster)p.set('cluster',v.cluster);
   if(v.facultyEvidence)p.set('facultyEvidence',v.facultyEvidence);
  }
  if(v.kind==='jp_school'){if(v.pref)p.set('pref',v.pref);if(v.ownership)p.set('own',v.ownership);}
  if(v.ev&&v.kind==='lab')p.set('ev',v.ev);return p.toString();};
 const res=useCatalogueQuery<any>('/ref/search?'+query,[refreshKey]);const stats=useCatalogueQuery<any>('/ref/stats',[refreshKey]);
 useEffect(()=>{if(!res.loading)pageLock.current=false;},[res.loading,res.dataPath,res.error]);
 const items:any[]=res.data?.items??[];const total=res.data?.total??0;
 const search=(e?:FormEvent)=>{e?.preventDefault();setOffset(0);const next=build({offset:0});if(next===query)void res.reload();else setQuery(next);};
 const switchKind=(k:typeof kind)=>{if(k===kind)return;if(k==='jp_faculty')onFacultyTab?.();setKind(k);setOffset(0);setQuery(build({kind:k,offset:0}));};
 const findSuccessor=(code:string)=>{
  setKind('jp_school');setQ(code);setScopeSchool(null);setPref('');setOwnership('');setEv('');setOffset(0);
  setQuery(build({kind:'jp_school',q:code,scopeSchool:null,pref:'',ownership:'',offset:0}));
  searchInput.current?.focus();
 };
 const findSchoolLabs=(scope:FinderSchool)=>{
  const reset=scope.code!==scopeSchool?.code?{pref:'',ownership:''}:{};if(reset.pref!==undefined){setPref('');setOwnership('');}
  setScopeSchool(scope);setKind('lab');setQ('');setEv('');setOffset(0);
  setQuery(build({kind:'lab',q:'',ev:'',offset:0,scopeSchool:scope,...reset}));
  searchInput.current?.focus();
 };
 const findSchoolFaculty=(scope:FinderSchool)=>{const reset=scope.code!==scopeSchool?.code?{pref:'',ownership:''}:{};if(reset.pref!==undefined){setPref('');setOwnership('');}setScopeSchool(scope);setKind('jp_faculty');setQ('');setOffset(0);setQuery(build({kind:'jp_faculty',q:'',offset:0,scopeSchool:scope,cluster:'',facultyEvidence:'',...reset}));setCluster('');setFacultyEvidence('');searchInput.current?.focus();};
 const findSchoolDirectory=(scope:FinderSchool)=>{const reset=scope.code!==scopeSchool?.code?{pref:'',ownership:''}:{};if(reset.pref!==undefined){setPref('');setOwnership('');}setScopeSchool(scope);setKind('directory');setQ('');setOffset(0);setQuery(build({kind:'directory',q:'',offset:0,scopeSchool:scope,...reset}));searchInput.current?.focus();};
 const clearSchool=()=>{setScopeSchool(null);setOffset(0);setQuery(build({scopeSchool:null,offset:0}));};
 const clearKeyword=()=>{setQ('');setOffset(0);setQuery(build({q:'',offset:0}));};
 const expandNational=()=>{const next={scopeSchool:null,q:'',pref:'',ownership:'',ev:'',cluster:'',facultyEvidence:'',offset:0};setFinderState(state=>({...state,...next,query:build(next)}));};
 const page=(o:number,size=res.data?.limit??pageSize)=>{if(pageLock.current||res.loading)return;pageLock.current=true;const submitted=new URLSearchParams(query);submitted.set('offset',String(o));submitted.set('limit',String(size));setPageSize(size);setOffset(o);const next=submitted.toString();if(next===query)void res.reload();else setQuery(next);};
 const shownOffset=res.data?.offset??0,shownLimit=res.data?.limit??pageSize;
 const pages=Math.max(1,Math.ceil(total/shownLimit)),shownPage=Math.floor(shownOffset/shownLimit)+1;
 const pager=()=>res.data?<nav className="uj-pager" aria-label={t('第 {page} / {pages} 页',{page:shownPage,pages})}>
  <span>{t('第 {page} / {pages} 页',{page:shownPage,pages})}</span>
  <label>{t('每页条数')} <select value={shownLimit} disabled={res.loading} onChange={e=>page(0,Number(e.target.value))}>{[20,50].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
  <button type="button" className="pj-btn quiet" disabled={res.loading||shownOffset===0} onClick={()=>page(0)}>{t('第一页')}</button>
  <button type="button" className="pj-btn quiet" disabled={res.loading||shownOffset===0} onClick={()=>page(Math.max(0,shownOffset-shownLimit))}>{t('上一页')}</button>
  <select aria-label={t('第 {p} 页',{p:shownPage})} value={shownPage} disabled={res.loading} onChange={e=>page((Number(e.target.value)-1)*shownLimit)}>{Array.from({length:pages},(_,i)=><option key={i} value={i+1}>{t('第 {p} 页',{p:i+1})}</option>)}</select>
  <button type="button" className="pj-btn quiet" disabled={res.loading||shownOffset+items.length>=total} onClick={()=>page(shownOffset+shownLimit)}>{t('下一页')}</button>
  <button type="button" className="pj-btn quiet" disabled={res.loading||shownOffset+items.length>=total} onClick={()=>page((pages-1)*shownLimit)}>{t('最后一页')}</button>
 </nav>:null;
 const s=stats.data;
 const facultySchools:FacultySchool[]=s?.facultySchools??[];
 const fields:(FacetCount&{id:string})[]=s?.facultyFacets?.clusters??[];
 const evidenceCounts:Record<string,FacetCount>=s?.facultyFacets?.evidence??{};
 const facetAvailable=(f?:FacetCount)=>!!f&&(facultySchool?(f.schools[facultySchool]??0)>0:f.count>0);
 const unlistedFacultySchool=scopeSchool&&!facultySchools.some(x=>x.code===scopeSchool.code)?scopeSchool:null;
 const responseSchool=res.data?.schoolContext as (FinderSchool&{origin:'filter'|'query'})|null|undefined;
 // Session memory identifies the selected university, but only this response can vouch for its current official URL.
 const emptySchool=scopeSchool?{...scopeSchool,siteUrl:responseSchool?.code===scopeSchool.code?responseSchool.siteUrl:null}:responseSchool;
 const tabs:[FinderKind,string][]=[['jp_school',t('学校')],['lab',labLabel()],['directory',t('研究目录')]];
 if(allowFaculty)tabs.push(['jp_faculty',t('导师')]);
 const searchingFaculty=kind==='jp_faculty';
 const counts=objectDirectory?(s?.counts?.jp_school&&s?.labKinds?{school:s.counts.jp_school.active,lab:s.labKinds.lab??0,directory:s.labKinds.directory??0}:null):s?.catalogSkillCounts;
 const count=(n:number)=>n.toLocaleString(currentLang());
 return <div className="uj-finder">
  {library?<><CatalogueReadError error={stats.error} retry={stats.reload}/>{counts?<div className="ul-catalog-summary" aria-label={t('全库数量')}>
   <p><strong>{objectDirectory?<>{t('已收录的大学和研究室')} · {count(counts.school+counts.lab)}</>:t('{n} 份大学与研究室 Skill',{n:count(counts.school+counts.lab)})}</strong></p>
   <p className="pj-muted us-small">{t('大学')} {count(counts.school)} · {t('研究室')} {count(counts.lab)} · {t('导师')} {count(s.facultyCount??0)} · {t('研究目录')} {count(counts.directory)}</p>
  </div>:null}</>:s&&!searchingFaculty?<p className="pj-muted us-small">{t('资料库：学校 {a} 所，研究室 {b} 个（核到详情页 {d} 个），研究目录 {c} 个。',{a:s.counts.jp_school.active,b:s.labKinds?.lab??0,c:s.labKinds?.directory??0,d:s.labEvidence?.['official-detail']??0})}{s.skillBatch?' '+t('数据版本「{l}」，导入于 {d}。',{l:tx(s.skillBatch.label),d:fmtDate(s.skillBatch.finishedAt,true)}):''}</p>:null}
  <div className="uj-tabs" role="tablist" aria-label={library?t('学校与导师'):undefined}>{tabs.map(([k,l])=><button key={k} type="button" role="tab" aria-selected={kind===k} className={kind===k?'is-on':''} onClick={()=>switchKind(k)}>{l}</button>)}</div>
  {scopeSchool?<div className="uj-school-context" role="group" aria-label={t('所属大学')}><strong>{t('当前大学：{school}',{school:scopeSchool.name})}</strong><button type="button" className="pj-btn quiet" onClick={clearSchool}>{t('清除大学限制')}</button></div>
   :responseSchool?.origin==='query'?<p className="pj-muted us-small uj-query-school">{t('关键词匹配的大学：{school}',{school:responseSchool.name})}</p>:null}
  {searchingFaculty&&s?<p className="pj-muted us-small">{t('导师资料卡')} {count(s.facultyCount??0)} · {t('分布在 {n} 所学校',{n:count(facultySchools.length)})}</p>:null}
  {searchingFaculty&&onOpenFaculty?<p className="us-small"><a href="#/japan/faculty" onClick={e=>{
   if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;
   e.preventDefault();onOpenFaculty();
  }}>{t('导师比较与备选名单')}</a></p>:null}
  <form className="uj-search" onSubmit={search}>
   <label className="pj-field uj-q"><span>{kind==='jp_school'?t('名称或学校代码'):kind==='directory'?t('目录名称、大学或院系'):searchingFaculty?t('导师姓名、大学、研究方向或院系'):t('研究室名、大学、学部或方向')}</span>
    <input ref={searchInput} value={q} maxLength={100} onChange={e=>setQ(e.target.value)} placeholder={kind==='jp_school'?keep('东京大学 / University of Tokyo'):kind==='lab'?keep('光物性 / 東北大学'):searchingFaculty?keep('菅原 晃 / 材料'):keep('研究室一覧')}/></label>
   {searchingFaculty?<label className="pj-field"><span>{t('所属大学')}</span>
    <select aria-label={t('所属大学')} value={facultySchool} onChange={e=>{
     const value=e.target.value,selected=facultySchools.find(x=>x.code===value),scope=selected?{code:selected.code,name:selected.name}:value===scopeSchool?.code?scopeSchool:null;
     const reset=scope&&scope.code!==scopeSchool?.code?{pref:'',ownership:''}:{};if(reset.pref!==undefined){setPref('');setOwnership('');}
     setScopeSchool(scope);setOffset(0);setQuery(build({scopeSchool:scope,offset:0,...reset}));
    }}>
     <option value="">{t('全部已收录的大学')}</option>
     {facultySchools.map(x=><option key={x.code} value={x.code} lang="ja">{x.name} ({x.count})</option>)}
     {unlistedFacultySchool?<option value={unlistedFacultySchool.code} lang="ja">{unlistedFacultySchool.name} (0)</option>:null}
    </select></label>:null}
   {searchingFaculty&&fields.length?<label className="pj-field"><span>{t('导师研究领域')}</span>
    <select aria-label={t('导师研究领域')} value={cluster} onChange={e=>{
     const value=e.target.value;setCluster(value);setOffset(0);setQuery(build({cluster:value,offset:0}));
    }}>
     <option value="">{t('全部研究领域')}</option>
     {fields.map(f=><option key={f.id} value={f.id} disabled={f.id!==cluster&&!facetAvailable(f)}>{t(FACULTY_FIELDS[f.id]??FACULTY_FIELDS.other)}</option>)}
    </select></label>:null}
   {searchingFaculty&&fields.length?<label className="pj-field"><span>{t('可核查的导师资料')}</span>
    <select aria-label={t('可核查的导师资料')} value={facultyEvidence} onChange={e=>{
     const value=e.target.value;setFacultyEvidence(value);setOffset(0);setQuery(build({facultyEvidence:value,offset:0}));
    }}>
     <option value="">{t('全部')}</option>
     {Object.entries(FACULTY_EVIDENCE).map(([id,label])=><option key={id} value={id} disabled={id!==facultyEvidence&&!facetAvailable(evidenceCounts[id])}>{t(label)}</option>)}
    </select></label>:null}
   {kind==='jp_school'?<label className="pj-field"><span>{t('地区')}</span><select aria-label={t('地区')} value={pref} onChange={e=>setPref(e.target.value)}><option value="">{t('全部')}</option>{PREFS.map((n,i)=><option key={i} lang="ja" value={String(i+1).padStart(2,'0')}>{n}</option>)}</select></label>:null}
   {kind==='jp_school'?<label className="pj-field"><span>{t('办学类型')}</span><select aria-label={t('办学类型')} value={ownership} onChange={e=>setOwnership(e.target.value)}><option value="">{t('全部')}</option>{Object.entries(OWN_LABEL).map(([value,name])=><option key={value} value={value}>{t(name)}</option>)}</select></label>:null}
   {kind==='lab'?<label className="pj-field"><span>{t('证据范围')}</span><select aria-label={t('证据范围')} value={ev} onChange={e=>setEv(e.target.value)}><option value="">{t('全部')}</option><option value="official-detail">{t('已核到校方详情页')}</option><option value="official-directory">{t('只核到校方目录列名')}</option></select></label>:null}
   <p className="ug-trial-actions"><button className="pj-btn primary" type="submit">{t('查找')}</button>
    {searchingFaculty&&(q||facultySchool||cluster||facultyEvidence)?<button type="button" className="pj-btn quiet" onClick={()=>{
     setQ('');setScopeSchool(null);setCluster('');setFacultyEvidence('');setOffset(0);
     setQuery(build({q:'',scopeSchool:null,cluster:'',facultyEvidence:'',offset:0}));
    }}>{t('清除导师筛选')}</button>:null}
   </p>
  </form>
  <p className="pj-muted us-small">{t('大学名称可用中文、日文或英文；研究室和导师按已收录名称查询。')}</p>
  <CatalogueReadError error={res.error} retry={res.reload} retained={!!res.data}/>
  {res.loading&&!res.data?<Loading/>:null}
  {res.data?.searchMode==='direction_candidates'?<p className="pj-muted us-small">{t('这些是方向候选，仍需打开原文核对，不代表已确认匹配。')} <span dir="auto">{res.data.expandedTerms?.join(' · ')}</span></p>:null}
  {res.data?<p className="pj-muted us-small" role="status">{items.length?t('第 {a}–{b} 条，共 {n} 条',{a:shownOffset+1,b:shownOffset+items.length,n:total}):t('没有找到')}</p>:null}
  {res.data&&!items.length?<Empty title={t('没有找到')}><p>{emptySchool?t('尚未收录不代表学校没有，可以查看同校目录或学校官网。'):t('试试大学的其他名称、学校代码或更短的关键词；也可查看研究目录。')}</p><div className="ug-trial-actions uj-empty-actions">
   {q.trim()||new URLSearchParams(query).get('q')?<button type="button" className="pj-btn" onClick={clearKeyword}>{t('清除关键词')}</button>:null}
   {emptySchool&&kind!=='directory'?<button type="button" className="pj-btn" onClick={()=>findSchoolDirectory(emptySchool)}>{t('查看同校研究目录')}</button>:null}
   {emptySchool&&kind==='directory'?<button type="button" className="pj-btn" onClick={()=>findSchoolLabs(emptySchool)}>{t('查同校研究室')}</button>:null}
   {scopeSchool||q.trim()||pref||ownership||ev||cluster||facultyEvidence?<button type="button" className="pj-btn quiet" onClick={expandNational}>{t('扩大到全国')}</button>:null}
   {emptySchool?.siteUrl?<Ext href={emptySchool.siteUrl}>{t('学校官网')}</Ext>:null}
  </div></Empty>:null}
  {res.loading&&res.data?<p role="status">{t('正在读取新结果，当前列表保留。')}</p>:null}
  {pager()}
  <ul className="uj-results" aria-busy={res.loading}>{items.map(x=><li key={x.kind+x.id} className="uj-item"><ResultItem x={x} onChoose={onChoose} onSuccessor={findSuccessor} onFindLabs={findSchoolLabs} onFindFaculty={findSchoolFaculty} label={label} allowDirectoryChoice={allowDirectoryChoice} library={library} objectDirectory={objectDirectory} pickSkill={pickSkill} onCompare={onCompare} isCompared={isCompared} canCompare={canCompare} shortlist={shortlist}/></li>)}</ul>
  {pager()}
 </div>;
}
export function CatalogueReadError({error,retry,retained=false}:{error:UError|null;retry:()=>unknown;retained?:boolean}){
 if(!error)return null;
 if(['AUTH_REQUIRED','FORBIDDEN','VALIDATION_FAILED'].includes(error.code))return <ErrorBox error={error}/>;
 return <div className="us-warnbox" role="alert"><p>{t(retained?'新结果未能读取，当前仍显示上次成功的列表。':'目录暂时无法读取，请重试。')}</p><button type="button" className="pj-btn quiet" onClick={()=>void retry()}>{t('重试')}</button></div>;
}
// official Japanese prefecture names: shown as they are in every language
const PREFS=keep(['北海道','青森','岩手','宮城','秋田','山形','福島','茨城','栃木','群馬','埼玉','千葉','東京','神奈川','新潟','富山','石川','福井','山梨','長野','岐阜','静岡','愛知','三重','滋賀','京都','大阪','兵庫','奈良','和歌山','鳥取','島根','岡山','広島','山口','徳島','香川','愛媛','高知','福岡','佐賀','長崎','熊本','大分','宮崎','鹿児島','沖縄'].join('|')).split('|');

type OfficialReferenceSource={label:string;url?:string|null};
function officialSource(kind:JapanRefKind,data:any):OfficialReferenceSource{
 if(kind==='jp_school')return {label:'学校官网',url:data.site?.url??data.skill?.sources?.find((s:any)=>s.role==='university')?.url};
 if(kind==='jp_faculty')return data.roster?.url?{label:'校方具名教员名录',url:data.roster.url}:{label:'校方导师档案原文',url:data.profileUrl};
 const directory=data.cardKind==='directory'||data.evidence==='official-directory';
 return {label:directory?'校方研究目录':'研究室官网',url:data.url??(directory?data.directoryUrl:null)};
}
function OfficialSource({source}:{source:OfficialReferenceSource}){
 if(!source.url||!/^https?:\/\/[^\s]+$/i.test(source.url))return <span className="pj-muted">{t('原文入口待核')}</span>;
 return <Ext href={source.url}>{t(source.label)} · {hostOf(source.url)}</Ext>;
}
function PinnedSource({reference}:{reference:Ref}){
 const path=reference.rev?`/ref/items/${reference.kind}/${encodeURIComponent(reference.id)}?rev=${reference.rev}`:null;
 const row=useU<any>(path),item=row.data?.item;
 if(path&&!row.error&&!row.data)return <Loading/>;
 if(row.error)return <ErrorBox error={row.error} onRetry={row.reload}/>;
 if(!item||item.kind!==reference.kind||item.id!==reference.id||item.rev!==reference.rev)return <span className="pj-muted">{t('原文入口待核')}</span>;
 return <OfficialSource source={officialSource(item.kind,item.data)}/>;
}
function ApplicationContext({references,methods}:{references:(Ref&{source?:OfficialReferenceSource})[];methods:{id:string;title:string;release?:number}[]}){
 if(!references.length)return null;
 return <dl className="uj-task-context us-small">
  <div><dt>{t('申请对象')}</dt><dd>{references.map(r=><div key={r.kind+r.id}><b lang="ja">{r.title}</b>{r.kind!=='jp_faculty'&&r.field?<> · <span lang="ja">{r.field}</span></>:null}{r.rev?<> · <span className="pj-muted">{t('资料库第 {r} 版',{r:r.rev})}</span></>:null}</div>)}</dd></div>
  <div><dt>{t('校方来源')}</dt><dd>{references.map(r=><div key={r.kind+r.id+r.rev}>{references.length>1?<><span lang="ja">{r.title}</span> · </>:null}{r.source?<OfficialSource source={r.source}/>:<PinnedSource reference={r}/>}</div>)}</dd></div>
  {methods.length?<div><dt>{t('申请指导方法')}</dt><dd>{methods.map(m=><div key={m.id}>{m.title}{m.release?<> · <span className="pj-muted">{t('版本 {v}',{v:m.release})}</span></>:null}</div>)}</dd></div>:null}
 </dl>;
}

function ResultItem({x,onChoose,onSuccessor,onFindLabs,onFindFaculty,label,allowDirectoryChoice,library,objectDirectory,pickSkill,onCompare,isCompared,canCompare,shortlist}:{x:any;onChoose:(r:Ref)=>void;onSuccessor:(code:string)=>void;onFindLabs:(school:FinderSchool)=>void;onFindFaculty:(school:FinderSchool)=>void;label?:string;allowDirectoryChoice:boolean;library:boolean;objectDirectory?:boolean;pickSkill?:boolean;shortlist?:FacultyShortlist}&FinderCompare){
 const d=x.data;const [open,setOpen]=useState(false);
 const school=x.kind==='jp_school',directory=d.cardKind==='directory',faculty=x.kind==='jp_faculty';
 const successor=school?(x.successor??d.successor):x.school?.successor;
 const scoped=school?{code:x.id,name:d.name,siteUrl:d.site?.url??null}:d.schoolCode?{code:d.schoolCode,name:d.university,siteUrl:x.school?.site?.url??null}:null;
 const source=officialSource(x.kind,d);
 const sourceLine=<p className="uj-origin us-small"><b>{t('校方来源')}</b>{' · '}<OfficialSource source={source}/></p>;
 const addToWorkspace=library&&!pickSkill;
 const canChoose=(objectDirectory||!addToWorkspace)&&(!pickSkill||!!d.skill&&!directory);
 const compared=isCompared?.(x)??false;
 const compare=onCompare&&!successor&&(school||faculty||d.cardKind==='lab')?<button type="button" className="pj-btn quiet uj-compare-action" aria-pressed={compared} disabled={!compared&&canCompare?.(x)===false} onClick={()=>onCompare(x)}>{t(compared?'取消比较':'加入比较')}</button>:null;
 if(faculty){
  const field=facultyField(d);
  const proofs=(Object.keys(FACULTY_EVIDENCE) as (keyof typeof FACULTY_EVIDENCE)[]).filter(id=>x.discovery?.evidence?.includes(id));
  return <>
   <div className="uj-index-identity"><p className="uj-name"><b lang="ja">{d.name}</b></p><p className="uj-kind-line"><span className="ug-pill uj-index-kind">{t('导师资料卡')}</span> <EvidenceBadge ev={d.evidence}/></p></div>
   <p className="pj-muted us-small" lang="ja">{d.university} · {d.title}{d.labName?' · '+d.labName:''}</p>
   <p className="us-small" lang={field.lang}>{field.text}</p>
   {sourceLine}
   {proofs.length?<p className="uj-kind-line us-small">{proofs.map(id=><Badge key={id} state="active" label={t(FACULTY_EVIDENCE[id])}/>)}</p>:null}
   <p className="ug-trial-actions uj-index-actions">{canChoose?<button type="button" className="pj-btn" onClick={()=>onChoose(refOf(x))}>{label??t('选这位导师')}</button>:null}{addToWorkspace?<AddReferenceSkill ref={{kind:'jp_faculty',id:x.id,rev:x.rev}}/>:null}{shortlist?<FacultyShortlistButton item={x} list={shortlist}/>:null}{compare}<SaveToLibrary target={{kind:'reference',refKind:'jp_faculty',id:x.id,rev:x.rev}}/></p>
   <details className="uj-record-detail"><summary>{t('原文与核对日期')}</summary><FacultyDetail item={x}/></details>
   {d.skill?<details className="uj-record-detail"><summary>{t('查看随附的 Skill')}</summary><SkillDetail skill={d.skill}/></details>:null}
  </>;
 }
 return <>
  <div className="uj-index-identity"><p className="uj-name"><b lang="ja">{d.name}</b></p><p className="uj-kind-line"><span className="ug-pill uj-index-kind">{t(school?'大学资料卡':directory?'校方研究目录':'研究室资料卡')}</span> <EvidenceBadge ev={d.evidence??d.skill?.evidence}/></p></div>
  {school?<p className="pj-muted us-small">{d.code} · <span lang="ja">{d.prefecture}</span> · {t(OWN_LABEL[d.ownership]??d.ownership)}</p>
   :<p className="pj-muted us-small"><span lang="ja">{d.university}</span>{d.field?<> · <span lang="ja">{d.field}</span></>:<span> · {t('院系待核')}</span>}</p>}
  {school?<p className="us-small">{t('已收录研究室 {a} · 导师 {b} · 目录 {c}',{a:x.labCount??0,b:x.facultyCount??0,c:x.directoryCount??0})}{d.coverage?.complete===keep('待逐院系对照')?<> · {t('院系覆盖待核对')}</>:null}</p>:null}
  {sourceLine}
  {school?<p className="pj-muted us-small">{t('尚未收录不代表学校没有，可以查看同校目录或学校官网。')}</p>:null}
  {directory?<p className="pj-muted us-small">{t('从目录继续查研究室')}{typeof x.labsInDirectory==='number'?<> · {t('研究室资料卡')} {x.labsInDirectory.toLocaleString(currentLang())}</>:null}</p>:null}
  {successor?<p className="uj-legacy" role="note">{school?t('这所学校已并入「{n}」（{c}），旧校停止大学院招生。申请请看继承学校。',{n:successor.name,c:successor.code}):t('所属学校已并入「{n}」：申请条件看继承学校的要项。',{n:successor.name})}{' '}<button type="button" className="pj-link" onClick={()=>onSuccessor(successor.code)}>{t('查看继承学校')}</button></p>:null}
  {x.sameName?.length?<p className="us-small pj-warn">{t('同校有同名条目，请在详情里按院系和原文区分。')}</p>:null}
  <p className="ug-trial-actions uj-index-actions">
   {school&&library&&!successor&&scoped?<><button type="button" className="pj-btn quiet" onClick={()=>onFindLabs(scoped)}>{t('研究室')} · {x.labCount??0}</button><button type="button" className="pj-btn quiet" onClick={()=>onFindFaculty(scoped)}>{t('导师')} · {x.facultyCount??0}</button></>:null}
   {directory&&scoped&&!successor&&(!label||library)?<button type="button" className="pj-btn uj-directory-next" onClick={()=>onFindLabs(scoped)}>{t('查同校研究室')}</button>:null}
   {canChoose&&!(school&&successor)&&(!directory||allowDirectoryChoice)?<button type="button" className={directory&&!label?'pj-link':'pj-btn'} onClick={()=>onChoose(refOf(x))}>{label??t(school?'选这所学校':directory?'选这个目录':'选这个研究室')}</button>:null}
   {addToWorkspace&&!directory&&!successor?<AddReferenceSkill ref={{kind:school?'jp_school':'jp_lab',id:x.id,rev:x.rev}}/>:null}
   {compare}
   {!directory?<SaveToLibrary target={{kind:'reference',refKind:school?'jp_school':'jp_lab',id:x.id,rev:x.rev}}/>:null}
   {d.skill?<button type="button" className="pj-link" aria-expanded={open} onClick={()=>setOpen(o=>!o)}>{t(open?'收起':'查看随附的 Skill')}</button>:null}
  </p>
  <details className="uj-record-detail"><summary>{t('原文与核对日期')}</summary><RecordEvidence x={x}/>{!d.skill&&d.fromSkill?<SkillDetail skill={null} fromSkill={d.fromSkill}/>:null}</details>
  {open?<SkillDetail skill={d.skill} fromSkill={d.fromSkill}/>:null}
 </>;
}

/** The lookup's check date and its links say what was inspected; they do not stand for this year's admission rules. */
function RecordEvidence({x,showRelated=true}:{x:any;showRelated?:boolean}){
 const d=x.data,school=x.kind==='jp_school',directory=d.cardKind==='directory';
 const main=school?d.site?.url:d.url;
 const checked=d.checkedOn??d.skill?.checkedOn;
 const aids=[{label:school?'学校官网':directory||d.evidence==='official-directory'?'校方研究目录':'研究室官网',url:main},
  {label:'学校身份来源',url:school?d.skill?.sources?.find((s:any)=>s.role==='identity')?.url:null},
  {label:'官网地址出处',url:school?d.site?.sourceUrl:null},
  {label:'校方研究目录',url:d.directoryUrl},
  {label:'招生入口',url:d.admissionsUrl??d.skill?.sources?.find((s:any)=>s.role==='admissions')?.url}];
 const links=aids.filter((s,i)=>s.url&&aids.findIndex(t=>t.url===s.url)===i);
 return <div className="uj-record-proof">
  <p className="pj-muted us-small">{checked?<time dateTime={checked}>{t('核对于 {d}',{d:checked})}</time>:t('核对日期待核')} · {t('资料库第 {r} 版',{r:x.rev})}</p>
  {d.field?<p className="us-small">{t('学部或方向：')}<span lang="ja">{d.field}</span></p>:null}
  {d.path?<p className="us-small">{t('目录内定位：')}<span lang="ja">{d.path}</span></p>:null}
  {links.length?<ul className="uj-record-sources">{links.map(s=><li key={s.url}><Ext href={s.url}>{t(s.label)}</Ext> <small className="pj-muted">{hostOf(s.url)}</small></li>)}</ul>:<p className="pj-muted us-small">{t('原文入口待核')}</p>}
  {directory?<p className="us-small">{t('这份目录用于找研究室；招生和接收请查对应年度的校方要项。')}</p>:d.evidence==='official-directory'?<PendingList/>:<p className="pj-muted us-small">{t('申请资格、日期和导师接收情况请以对应年度的校方要项为准。')}</p>}
  {showRelated&&x.sameName?.length?<div className="uj-related"><p className="us-small"><b>{t('同校的其他同名条目')}</b></p><ul>{x.sameName.map((same:any)=><RelatedRecord key={same.id} item={same}/>)}</ul></div>:null}
 </div>;
}
function RelatedRecord({item}:{item:{id:string;field:string;evidence:string|null}}){
 const [open,setOpen]=useState(false);
 const r=useU<any>(open?`/ref/items/jp_lab/${encodeURIComponent(item.id)}`:null);
 return <li><details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{item.field?<span lang="ja">{item.field}</span>:t('院系待核')} <EvidenceBadge ev={item.evidence}/></summary>
  {open?r.data?<RecordEvidence x={r.data.item} showRelated={false}/>:r.error?<ErrorBox error={r.error} onRetry={r.reload}/>:<Loading/>:null}
 </details></li>;
}
const PendingList=()=><ul className="us-small uj-pending"><li>{t('老师是否接收学生：待核（目录只列名称）')}</li><li>{t('招生时间和选拔类别：待核（看对应年度的募集要项）')}</li><li>{t('具体研究主题：待核（打开目录和详情页）')}</li></ul>;
/** The parts of a SKILL.md a student or teacher needs, as written (Chinese in the package). */
export function SkillDetail({skill,extra,fromSkill}:{skill:any;extra?:ReactNode;fromSkill?:string|null}){
 if(!skill)return fromSkill?<p className="us-small pj-muted">{t('这个目录来自 {id}（大学 Skill）。',{id:fromSkill})}</p>:null;
 const original=<>{skill.when?<p className="us-small"><b>{t('何时使用：')}</b><span lang="zh">{skill.when}</span></p>:null}
  {skill.confirmed?.length?<><p className="us-small"><b>{t('这次已确认到哪里：')}</b></p><ul className="us-small" lang="zh">{skill.confirmed.map((x:string,i:number)=><li key={i}>{x}</li>)}</ul></>:null}
  {skill.steps?.length?<><p className="us-small"><b>{t('工作步骤：')}</b></p><ol className="us-small" lang="zh">{skill.steps.map((x:string,i:number)=><li key={i}>{x}</li>)}</ol></>:null}
  {skill.standard?.length?<><p className="us-small"><b>{t('交付与完成标准：')}</b></p>{skill.standard.map((x:string,i:number)=><p key={i} className="us-small" lang="zh">{x}</p>)}</>:null}</>;
 return <div className="uj-skill">
  <p className="us-small pj-muted">{t('资料卡所附的 Skill')} · <code>{skill.id}</code>{/^[0-9a-f]{64}$/.test(skill.sha256??'')?<> · <code>SKILL.md</code></>:null}{skill.version?<> · {t('版本 {v}',{v:skill.version})}</>:null}{skill.checkedOn?<> · {t('核对于 {d}',{d:skill.checkedOn})}</>:null}</p>
  {currentLang()==='zh'?original:<>
   <EvidenceBadge ev={skill.evidence}/>
   <ol className="us-small"><li>{t('先确认这条记录对应的学校、院系或研究室。')}</li><li>{t('通过下方官方入口找适用年度与选拔类别的原件。')}</li><li>{t('把有原件支持的事项与待核事项分开记录。')}</li></ol>
   <details><summary className="us-small">{t('查看中文资料库原文')}</summary>{original}</details>
  </>}
  {extra}
  {skill.sources?.length?<><p className="us-small"><b>{t('官方出处：')}</b></p><ul className="us-small">{skill.sources.map((s:any,i:number)=><li key={i}><span className="ug-pill">{t(SOURCE_ROLE[s.role]??s.role)}</span> <Ext href={s.url}><OfficialSourceTitle title={s.title}/></Ext></li>)}</ul></>:null}
 </div>;
}
function ChosenDetail({r}:{r:Ref}){
 const [open,setOpen]=useState(false);
 const one=useU<any>(open?`/ref/items/${r.kind}/${encodeURIComponent(r.id)}${r.rev?'?rev='+r.rev:''}`:null);
 const item=one.data?.item;
 const matches=item&&item.kind===r.kind&&item.id===r.id&&(!r.rev||item.rev===r.rev);
 return <details className="uj-chosen-detail uj-record-detail" onToggle={e=>setOpen(e.currentTarget.open)}><summary className="us-small">{t('原文与核对日期')} · <span lang="ja">{r.title}</span></summary>
  {open?(matches?<>{r.kind==='jp_faculty'?<FacultyDetail item={item}/>:<RecordEvidence x={item}/>}
   {item.data.skill?<details className="uj-record-detail"><summary>{t('查看随附的 Skill')}</summary><SkillDetail skill={item.data.skill}/></details>:<SkillDetail skill={null} fromSkill={item.data.fromSkill}/>}</>:
   one.error?<ErrorBox error={one.error} onRetry={one.reload}/>:<Loading/>):null}
 </details>;
}

/** The student's own materials for a task, and (for an email or a statement) the draft to start from. */
function MyMaterials({mats,setMats,draftId,setDraftId,allowDraft}:{mats:string[];setMats:(f:(x:string[])=>string[])=>void;draftId:string;setDraftId:(x:string)=>void;allowDraft:boolean}){
 const materials=useU<any>('/materials');
 // the student's own materials: not the library's cards and not a teaching package's files (an author's, origin teach)
 const mine=ownMaterials<any>(materials.data?.materials??[]).filter((m:any)=>!m.refKey&&m.origin!=='teach');
 const parsed=mine.filter((m:any)=>m.parse?.state==='parsed');
 // a material still being read is looked at again every few seconds, so a draft just pasted can be chosen once read
 useReading(mine,materials.reload);
 const [paste,setPaste]=useState(''),[file,setFile]=useState<File|null>(null),[msg,setMsg]=useState(''),[err,setErr]=useState<UError|null>(null);
 const add=async(id:string)=>{setMats(x=>x.includes(id)?x:[...x,id]);await materials.reload();};
 const savePaste=async()=>{if(paste.trim().length<4)return;setErr(null);try{const r:any=await uploadFile(new File([paste],t('我的草稿')+'.txt',{type:'text/plain'}),'own_work');await add(r.material.id);setPaste('');setMsg(t('已保存为你的资料。'));}catch(x){setErr(x as UError);}};
 const upload=async(e:FormEvent)=>{e.preventDefault();if(!file)return;setErr(null);try{const r:any=await uploadFile(file,'own_work',withMedia(extractUpload));await add(r.material.id);setFile(null);setMsg(t('已上传，正在读取。'));}catch(x){setErr(x as UError);}};
 return <div className="uj-mats">
  <fieldset className="ug-impact-scope"><legend>{t('这次要用的资料（可多选，也可以不选）')}</legend>
   {mine.length?mine.slice(0,30).map((m:any)=><label key={m.id} className="u-check"><input type="checkbox" checked={mats.includes(m.id)} onChange={e=>setMats(x=>e.target.checked?[...x,m.id]:x.filter(y=>y!==m.id))}/>{m.title}{m.parse?.state!=='parsed'?<span className="pj-muted"> {t('（正在读取）')}</span>:null}</label>)
    :<p className="pj-muted us-small">{t('还没有资料。可以贴上草稿、上传文件或填网址。')}</p>}
  </fieldset>
  {allowDraft?<label className="pj-field"><span>{t('已经有一稿？选它，从交稿开始')}</span><small className="pj-muted">{t('用处：开始后它会放进交稿的框里，你改好再交；前面的准备步骤记为「已经有稿，没有做」。')}</small>
   <select value={draftId} onChange={e=>setDraftId(e.target.value)}><option value="">{t('没有，从头写')}</option>{parsed.map((m:any)=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>:null}
  <details className="uj-add"><summary className="us-small">{t('加资料：贴上、上传或填网址')}</summary>
   <label className="pj-field"><span>{t('贴上草稿、笔记或记录')}</span><textarea rows={4} maxLength={20000} value={paste} onChange={e=>setPaste(e.target.value)}/></label>
   <p><button type="button" className="pj-btn" disabled={paste.trim().length<4} onClick={()=>void savePaste()}>{t('保存为我的资料')}</button></p>
   <form className="u-upload" onSubmit={upload}><label className="u-grow">{t('上传文件')}<input type="file" accept={UPLOAD_ACCEPT} onChange={e=>setFile(e.target.files?.[0]??null)}/></label><button className="pj-btn" disabled={!file}>{t('上传')}</button></form>
   <UrlImport license="own_work" onDone={()=>void materials.reload()} onImported={add}/>
  </details>
  {msg?<p role="status" className="us-small">{msg}</p>:null}<ErrorBox error={err}/>
 </div>;
}

// ——— 主线 2026-11-17: 此刻该改稿还是补证据 · 待核 → 补资料 → 重新核对 ———————————————————————————
/** The latest hand-in of the task's main deliverable and what its feedback says, so the page can say what comes first. */
function latestHandIn(steps:any[]){
 const hand=steps.filter((s:any)=>s.rule?.type==='rubric'||s.kind==='try');
 for(const s of [...hand].reverse()){const a=s.attempts.filter((x:any)=>!String(x.rulesVersion??'').endsWith(':preview')).at(-1);if(a)return{s,a};}
 return null;
}
/** One line at the top: what to do right now — write, revise the draft, or add evidence — and where on the page. */
function NowWhat({steps,checks,currentId}:{steps:any[];checks:any;currentId:string|null}){
 const last=latestHandIn(steps);const known=!!checks?.counts;const pend=checks?.counts?.pending??0;
 const current=steps.find(s=>s.id===currentId);
 const fb=last?.a.feedback??[];const revise=fb.some((f:any)=>f.result==='needs_revision'&&f.state!=='superseded');
 const waiting=last?.a.review?.state==='queued';const lost=(last?.a.facts??[]).filter((f:any)=>f.note==='not_found').length;
 const jump=(target:string)=>{const el=document.querySelector<HTMLElement>(target)??document.querySelector<HTMLElement>('#uj-plan .ug-instr');
  el?.focus({preventScroll:true});el?.scrollIntoView({block:'start'});};
 const draftTarget='#uj-plan .ug-submit > h3';
 const rows:{key:string;text:string;target:string;act:string}[]=[];
 if(!last&&current?.kind==='prepare')rows.push({key:'prepare',text:t('先完成下面的准备，再写第一稿。'),target:draftTarget,act:t('去做当前一步')});
 else if(!last)rows.push({key:'write',text:t('还没交第一稿：先在下面写好并提交，这就是你的第 1 版。'),target:draftTarget,act:t('去写第一稿')});
 else if(waiting)rows.push({key:'wait',text:t('第 {n} 版正在等 AI 复核；等结果时可以先补证据。',{n:last.a.n}),target:'#uj-plan',act:t('看这一版')});
 else if(lost)rows.push({key:'quote',text:t('第 {n} 版有 {k} 处引用程序没在资料原文里找到：先补原件或照原文改引用。',{n:last.a.n,k:lost}),target:'#uj-checks',act:t('去补证据')});
 else if(revise)rows.push({key:'revise',text:t('第 {n} 版的反馈要你改稿：按反馈里标出的位置改，再交第 {m} 版。',{n:last.a.n,m:last.a.n+1}),target:draftTarget,act:t('去改稿')});
 if(pend)rows.push({key:'evidence',text:t('还有 {k} 项待核：补原件前，邮件和清单里不要把它们写成已确认。',{k:pend}),target:'#uj-checks',act:t('去补证据')});
 if(known&&last&&!revise&&!waiting&&!lost&&!pend)rows.push({key:'done',text:t('这一版没有要改的地方，待核项也都核对了：可以导出，自己核对后再决定发不发。'),target:'#uj-s5',act:t('去导出')});
 if(!rows.length)return null;
 return <section className="pd-card uj-now" aria-labelledby="uj-now-h"><h2 id="uj-now-h">{t('此刻先做')}</h2>
  <ol>{rows.map((r,i)=><li key={r.key} className={i===0?'is-first':''}><span>{r.text}</span> <button type="button" className={'pj-btn'+(i===0?' primary':'')} onClick={()=>jump(r.target)}>{r.act}</button></li>)}</ol>
  {rows.length>1?<p className="pj-muted us-small">{t('改稿看下面「交出你的作品」和每一版的反馈；补证据看「核对项」。两件事互不影响，先做第一条。')}</p>:null}
 </section>;
}
const MATCH_LABEL:Record<string,string>={year:'年度',degree:'申请课程',category:'申请方式'};
/** The 待核 items of the task: each with its state, the paragraph a document showed and whether it is for the right year,
 *  degree and category, where to look next, and how to add a document or say none was found. */
function JapanChecks({planId,version,draftId,onChange}:{planId:string;version?:number;draftId?:string|null;onChange:()=>void}){
 const v=useU<any>(`/guidance/${planId}/japan/checks`,[planId,version]);
 const materials=useU<any>('/materials');
 // 2026-11-17 (review): originals only — not a library card, a teacher's file, the student's draft, or their own text
 const mine=ownMaterials<any>(materials.data?.materials??[]).filter((m:any)=>!m.refKey&&m.origin!=='teach'&&m.id!==draftId&&!(m.license==='own_work'&&!(m.source?.url||m.source?.finalUrl||m.source?.type==='url')));
 useReading(mine,materials.reload);
 if(v.error&&!v.data)return <ErrorBox error={v.error} onRetry={()=>void v.reload()}/>;
 if(!v.data)return <Loading/>;
 const d=v.data;
 return <section className="pd-card uj-stage uj-checks" id="uj-checks" aria-labelledby="uj-checks-h" tabIndex={-1}><h2 id="uj-checks-h">{t('核对项：哪些已按原件核对，哪些还待核')}</h2>
  <p className="pj-muted us-small">{d.targetIncomplete?t('申请对象有待确定。你可以先保存校方入口，找到对应的原件后再核对。'):t('程序核对校方来源和段落是否与 {y} 入学、{d}、{k} 相符。特定研究科或导师的适用性请阅读原文确认。',{y:d.target.targetYear,d:d.target.degree,k:d.target.category})}</p>
  <p className="us-small"><b>{t('已核对 {a} 项 · 待核 {b} 项',{a:d.counts.checked,b:d.counts.pending})}</b></p>
  <TargetEdit planId={planId} target={d.target} onDone={async()=>{await v.reload();onChange();}}/>
  <ul className="uj-checklist">{d.items.map((x:any)=><CheckItem key={x.key} planId={planId} x={x} version={d.version} mine={mine} reloadMats={materials.reload} onDone={async()=>{await v.reload();onChange();}}/>)}</ul>
 </section>;
}
function CheckItem({planId,x,version,mine,reloadMats,onDone}:{planId:string;x:any;version:number;mine:any[];reloadMats:()=>Promise<void>|void;onDone:()=>Promise<void>|void}){
 const [mat,setMat]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null),[open,setOpen]=useState<'add'|'none'|null>(null);
 const parsed=mine.filter((m:any)=>m.parse?.state==='parsed'),reading=mine.filter((m:any)=>m.parse?.state==='queued'||m.parse?.state==='processing');
 const run=async(f:()=>Promise<unknown>)=>{setBusy(true);setErr(null);try{await f();setOpen(null);setNote('');await onDone();}catch(e){setErr(e as UError);}finally{setBusy(false);}};
 const ev=x.evidence;
 return <li className={'uj-check is-'+x.status}>
  <p><Badge state={x.status==='checked'?'completed':'awaiting_feedback'} label={x.status==='checked'?t('已核对'):t('待核')}/> <b>{x.label}</b>{x.tries?<span className="pj-muted us-small"> · {t('补过 {n} 次',{n:x.tries})}</span>:null}</p>
  {ev?<div className="uj-ev us-small">
   <p>{t(ev.reasons?.includes('source_unconfirmed')?'待核资料：':'原件：')}<b lang="ja">{ev.title}</b>{ev.url?<> · <Ext href={ev.url}/></>:null}{ev.para?' · '+t('第 {p} 段',{p:ev.para}):''}</p>
   {ev.excerpt?<blockquote lang="ja">{ev.excerpt}</blockquote>:null}
   {ev.matches?.length?<ul className="uj-matches">{ev.matches.map((m:any)=><li key={m.key}>{m.found?'✓':'✗'} {t(MATCH_LABEL[m.key]??m.key)}：{t('任务里是「{need}」',{need:m.need||'—'})}{m.found?<> · {t('原件里有「{f}」',{f:m.found})}</>:m.note?.startsWith('other:')?<> · {t('原件写的是 {y} 年',{y:m.note.slice(6)})}</>:<> · {t('原件里没找到')}</>}</li>)}</ul>:null}
   {ev.reasonText?.length?<p className="pj-warn">{t('还不能记为已核对：')}{ev.reasonText.join('；')}</p>:null}
  </div>:null}
  {x.note?<p className="us-small">{t('你的说明：')}{x.note}</p>:null}
  {x.status!=='checked'?<p className="us-small"><b>{t('下一步：')}</b>{x.next}{x.nextUrl?<> · <Ext href={x.nextUrl}/></>:null}</p>:null}
  <p className="ug-trial-actions">
   <button type="button" className="pj-btn" onClick={()=>setOpen(open==='add'?null:'add')}>{x.status==='checked'?t('换一份原件重新核对'):t('补原件，重新核对')}</button>
   {x.status!=='checked'?<button type="button" className="pj-link" onClick={()=>setOpen(open==='none'?null:'none')}>{t('还找不到原件')}</button>:null}
  </p>
  {open==='add'?<div className="uj-addev">
   <label className="pj-field"><span>{t('选一份已读好的资料')}</span><select value={mat} onChange={e=>setMat(e.target.value)}><option value="">{t('选资料…')}</option>{parsed.map((m:any)=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
   {reading.length?<p className="pj-muted us-small">{t('正在读取：{x}（读好后会出现在上面）',{x:reading.map((m:any)=>m.title).join('、')})}</p>:null}
   <p><button type="button" className="pj-btn primary" disabled={!mat||busy} onClick={()=>void run(()=>u('POST',`/guidance/${planId}/japan/checks/${x.key}/evidence`,{materialId:mat,baseVersion:version}))}>{busy?t('正在核对…'):t('用这份资料核对')}</button></p>
   <details><summary className="us-small">{t('还没有这份资料：按网址导入或上传文件')}</summary>
    <UrlImport license="unknown" onDone={()=>void reloadMats()} onImported={async id=>{setMat(id);await reloadMats();}}/>
    <UploadOne onDone={async id=>{setMat(id);await reloadMats();}}/>
   </details>
  </div>:null}
  {open==='none'?<form className="ug-form" onSubmit={e=>{e.preventDefault();void run(()=>u('POST',`/guidance/${planId}/japan/checks/${x.key}/unfound`,{note,baseVersion:version}));}}>
   <label>{t('找过哪里、为什么还找不到（这一项仍是待核）')}<textarea rows={2} required minLength={2} maxLength={400} value={note} onChange={e=>setNote(e.target.value)} placeholder={t('例如：招生入口只有 2026年度的要项，2027年度的还没公布')}/></label>
   <div className="u-actions"><button type="submit" className="pj-btn" disabled={busy||note.trim().length<2}>{t('记下来')}</button></div>
  </form>:null}
  <ErrorBox error={err}/>
 </li>;
}
/** 2026-11-17 (review): the application target of a started task can change (a category decided later); items checked
 *  against the old target read 待核 again. */
function TargetEdit({planId,target,onDone}:{planId:string;target:any;onDone:()=>Promise<void>|void}){
 const [open,setOpen]=useState(false),[v,setV]=useState<any>(target),[busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 if(!open)return <p className="us-small"><button type="button" className="pj-link" onClick={()=>{setV(target);setOpen(true);}}>{t('修改申请信息')}</button></p>;
 const F:[string,string][]=[['targetYear','入学年月'],['degree','学位'],['direction','研究方向'],['category','选拔类别']];
 return <form className="ug-form" onSubmit={async e=>{e.preventDefault();setBusy(true);setErr(null);try{await u('POST',`/guidance/${planId}/japan/target`,{targetYear:v.targetYear??'',degree:v.degree??'',direction:v.direction??'',category:v.category??''});setOpen(false);await onDone();}catch(x){setErr(x as UError);}finally{setBusy(false);}}}>
  <div className="uj-grid2">{F.map(([k,l],i)=><JapanTargetOptions key={k} id={'uj-edit-'+planId+'-'+k} label={t(l)} field={(['term','degree','direction','category'] as TargetField[])[i]} value={v[k]??''} contentLanguage={targetUiLanguage()} maxLength={k==='direction'?200:80} onChange={value=>setV((o:any)=>({...o,[k]:value}))}/>)}</div>
  <p className="pj-muted us-small">{t('改了以后，按原来的对象核对过的项会回到待核，要按新的对象重新核对。')}</p>
  <div className="u-actions"><button type="submit" className="pj-btn" disabled={busy}>{t('保存申请对象')}</button><button type="button" className="pj-btn quiet" onClick={()=>setOpen(false)}>{t('取消')}</button></div><ErrorBox error={err}/></form>;
}
function UploadOne({onDone}:{onDone:(id:string)=>Promise<void>|void}){
 const [file,setFile]=useState<File|null>(null),[err,setErr]=useState<UError|null>(null),[busy,setBusy]=useState(false);
 return <form className="u-upload" onSubmit={async e=>{e.preventDefault();if(!file)return;setBusy(true);setErr(null);try{const r:any=await uploadFile(file,'unknown',withMedia(extractUpload));setFile(null);await onDone(r.material.id);}catch(x){setErr(x as UError);}finally{setBusy(false);}}}>
  <label className="u-grow">{t('上传原件（PDF 或网页另存的文件）')}<input type="file" accept={UPLOAD_ACCEPT} onChange={e=>setFile(e.target.files?.[0]??null)}/></label><button className="pj-btn" disabled={!file||busy}>{t('上传')}</button><ErrorBox error={err}/></form>;
}

type SavedCheck=CheckDraft&{at:string};
function OutreachCheck({planId,title,version,stored,reload,editable}:{planId:string;title:string;version:number;stored?:SavedCheck|null;reload:()=>Promise<void>;editable:boolean}){
 const [editor,setEditor]=useState<{value:CheckDraft;version:number}|null>(null);
 const [recent,setRecent]=useState<SavedCheck|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState<UError|null>(null);
 const text=manualCheckText();
 const saved=recent&&(!stored||recent.at>stored.at)?recent:stored;
 const newerVersion=!!editor&&editor.version!==version;
 const save=async()=>{
  if(!editor||!editable||busy)return;
  setBusy(true);setError(null);
  try{
   const result=await u<{manualCheck:SavedCheck}>('POST',`/guidance/${planId}/japan/manual-check`,{...editor.value,baseVersion:editor.version});
   setRecent(result.manualCheck);setEditor(null);
   await reload();
  }catch(x){setError(x as UError);if((x as UError).code==='VERSION_CONFLICT')void reload();}
  finally{setBusy(false);}
 };
 return <section className="pd-card uj-stage uj-outreach-check" aria-labelledby="uj-outreach-check-h">
  <h2 id="uj-outreach-check-h">{t('破局核查')}</h2>
  {saved?<div className="uj-check-note">
   <p className="us-small" role="status">{t('已保存到这件事。')}{' '}{text.status}</p>
   <dl className="u-kv uj-note-kv"><dt>{text.question}</dt><dd>{saved.question}</dd>
    {saved.source?<><dt>{text.source}</dt><dd>{saved.source}</dd></>:null}
    <dt>{text.action}</dt><dd>{saved.action}</dd></dl>
  </div>:<p className="pj-muted us-small">{t('如果不确定能否直接联系，先记下哪条规则会改变选择、去哪里查、现在能做什么。')}</p>}
  {editable?(!editor?<button type="button" className="pj-btn" onClick={()=>{setError(null);setEditor({value:saved?{question:saved.question,source:saved.source,action:saved.action}:{question:'',source:'',action:''},version});}}>{saved?t('编辑核查记录'):text.open}</button>:<>
   <ManualCheck value={editor.value} onChange={value=>setEditor(e=>e?{...e,value}:null)} situation={title} constraints="" resources="" save={{onSave:()=>void save(),busy:busy||newerVersion}}/>
   {newerVersion?<p className="us-small" role="status">{t('事项有新版本。你输入的内容还在。检查上面的已保存记录后，可以接着保存。')}{' '}
    <button type="button" className="pj-link" disabled={busy} onClick={()=>{setError(null);setEditor(e=>e?{...e,version}:null);}}>{t('按当前版本继续编辑')}</button></p>:null}
   <button type="button" className="pj-link" disabled={busy} onClick={()=>{setEditor(null);setError(null);}}>{t('取消')}</button>
  </>):null}
  <ErrorBox error={error}/>
 </section>;
}

/** Stages 4–5: the task once started — its own page in place, and the work to take away. */
function JapanWork({planId,go}:{planId:string;go:Go}){
 const p=useU<any>(`/guidance/${planId}`,[planId]);
 const plan=p.data?.plan;const j=plan?.japan;
 const [practiceGrantId,setPracticeGrantId]=useState<string|null>(null);
 const practiceTrigger=useRef<HTMLButtonElement>(null);
 const openPractice=(grantId:string,trigger:HTMLButtonElement)=>{
  practiceTrigger.current=trigger;
  setPracticeGrantId(grantId);
 };
 const closePractice=()=>{
  setPracticeGrantId(null);
  practiceTrigger.current?.focus({preventScroll:true});
 };
 const checkEditable=plan?.state!=='archived'&&plan?.state!=='completed';
 // 主线: the 待核 items, read here too so the line at the top can say whether evidence comes first
 const ck=useU<any>(j?`/guidance/${planId}/japan/checks`:null,[planId,plan?.version]);
 useEffect(()=>{const h=setInterval(()=>{if(document.visibilityState==='visible')void p.reload();},6000);return()=>clearInterval(h);},[planId]);// eslint-disable-line react-hooks/exhaustive-deps
 if(p.error&&!p.data)return <div className="pj-page uj-page"><p className="us-crumb"><a href="#/japan" onClick={e=>{e.preventDefault();go('#/japan');}}>{t('← 准备日本升学')}</a></p><ErrorBox error={p.error} onRetry={()=>void p.reload()}/></div>;
 // the application target entered before starting is not a hand-in (review)
 const any=(p.data?.steps??[]).some((s:any)=>s.attempts.some((a:any)=>!String(a.rulesVersion??'').endsWith(':preview')));
 const lastRef=j?.refs.find((r:any)=>r.kind==='jp_faculty')??j?.refs.at(-1);
 // Only the exact built-in admissions guide opts into the Agent workbench.
 // Custom and teacher-authored methods retain their original working surface and rules.
 const agentWorkbench=!!j&&!plan.trial&&!p.data?.lesson&&(p.data?.steps??[]).some((s:any)=>!!japanApplicationGuideStepLanguage(plan,s));
 const records=<>
  <Stages at={any?5:4}/>
  {j?<section className="pd-card uj-stage uj-target">
   {j.intent==='outreach'&&plan.draftFrom?<details className="uj-add"><summary>{t('查看保留的日文原稿')}</summary><pre className="ug-pre uj-kept-original" lang="ja">{plan.draftFrom.text}</pre></details>:null}
   <p className="ug-trial-actions">{lastRef?<button type="button" className="pj-link" onClick={()=>go('#/japan/ref/'+lastRef.kind+'/'+encodeURIComponent(lastRef.id)+(lastRef.kind==='jp_faculty'?'?rev='+lastRef.rev:''))}>{t('为同一对象做另一件事')}</button>:null} <button type="button" className="pj-link" onClick={()=>go(lastRef?.kind==='jp_faculty'?'#/japan/faculty':'#/japan')}>{t(lastRef?.kind==='jp_faculty'?'换一位导师':'换一所学校或研究室')}</button></p></section>:null}
  {j?<NowWhat steps={p.data?.steps??[]} checks={ck.data} currentId={plan?.currentStepId??null}/>:null}
  {j?.intent==='outreach'&&(checkEditable||j.manualCheck)?<OutreachCheck planId={planId} title={plan.title} version={plan.version} stored={j.manualCheck} reload={p.reload} editable={checkEditable}/>:null}
  {j?.intent==='outreach'&&plan.state!=='archived'?<TeacherShared go={go} onOpenPractice={openPractice}/>:null}
  <div id="uj-plan" tabIndex={-1}><GuidePlan id={planId} go={go} embedded recordsOnly={agentWorkbench}/></div>
  {j?<JapanChecks planId={planId} version={plan?.version} draftId={plan?.draftFrom?.materialId??null} onChange={()=>{void ck.reload();void p.reload();}}/>:null}
  <section className="pd-card uj-stage" aria-labelledby="uj-s5"><h2 id="uj-s5" tabIndex={-1}>{t('5. 导出')}</h2>
   <WorkExport id={planId}/>
  </section>
 </>;
 return <div className={'pj-page uj-page uj-work'+(agentWorkbench?' uj-agent-work':'')}>
  {practiceGrantId?<LinkedPractice grantId={practiceGrantId} japanPlanId={planId} go={go} onBack={closePractice}/>:null}
  <p className="us-crumb"><a href="#/japan" onClick={e=>{e.preventDefault();go('#/japan');}}>{t('← 准备日本升学')}</a></p>
  {j?.refs.length?<ApplicationContext references={j.refs} methods={plan.guideMethods??[]}/>:null}
  {agentWorkbench?<><StudentAgentPanel key={planId} plan={plan}/><details className="ujag-details ujag-preparation-record"><summary>{t('查看申请准备记录')}</summary><div>{records}</div></details></>:records}
 </div>;
}

// ——— 用我的材料开始 ————————————————————————————————————————————————————————————
export function OwnStartPage({go,initialMethodId}:{go:Go;initialMethodId?:string}){
 const catalogue=useU<any>('/guide-methods');const materials=useU<any>('/materials');
 const [methodId,setMethodId]=useState(initialMethodId??''),[title,setTitle]=useState(''),[goal,setGoal]=useState(''),[mats,setMats]=useState<string[]>([]),[startAt,setStartAt]=useState<'beginning'|'deliverable'>('beginning');
 const [draftId,setDraftId]=useState('');
 const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);const key=useRef<string|null>(null);
 const [file,setFile]=useState<File|null>(null),[paste,setPaste]=useState(''),[upMsg,setUpMsg]=useState('');
 const mine=ownMaterials<any>(materials.data?.materials??[]).filter((m:any)=>!m.refKey&&m.origin!=='teach');
 const parsed=mine.filter((m:any)=>m.parse?.state==='parsed');
 // a material still being read is looked at again every few seconds, so a draft just pasted can be chosen once read
 useReading(mine,materials.reload);
 const methods:any[]=catalogue.data?.methods??[];const groups=['application','learning','research','general'];
 const m=methods.find(x=>x.id===methodId);
 const attach=async(id:string)=>{setMats(x=>x.includes(id)?x:[...x,id]);await materials.reload();};
 const upload=async(e:FormEvent)=>{e.preventDefault();if(!file)return;setUpMsg('');setErr(null);try{const r:any=await uploadFile(file,'own_work',withMedia(extractUpload));await attach(r.material.id);setFile(null);setUpMsg(t('已上传，正在读取。'));}catch(x){setErr(x as UError);}};
 const savePaste=async()=>{if(paste.trim().length<4)return;setErr(null);try{const name=(title.trim()||t('我的草稿'))+'.txt';const r:any=await uploadFile(new File([paste],name,{type:'text/plain'}),'own_work');await attach(r.material.id);setPaste('');setUpMsg(t('已保存为我的资料。'));}catch(x){setErr(x as UError);}};
 const start=async()=>{if(!m||!title.trim())return;setBusy(true);setErr(null);key.current=key.current??newKey();
  try{const r=await u<any>('POST','/guidance/with-method',{methodId,title:title.trim(),goal:goal.trim(),materialIds:mats,startAt,...(startAt==='deliverable'&&draftId?{draftMaterialId:draftId}:{})},{idem:key.current});go('#/act/'+r.plan.id);}
  catch(x){if((x as UError).code!=='NETWORK')key.current=null;setErr(x as UError);}finally{setBusy(false);}};
 return <div className="pj-page uj-page">
  <p className="us-crumb"><a href="#/" onClick={e=>{e.preventDefault();go('#/');}}>{t('← 返回')}</a></p>
  <header><h1>{t('用我的材料开始')}</h1><p className="pj-muted">{t('用自己的文档、草稿、记录和目标完成眼前的一件事：选一种方法，第一步就能做；交出作品后按方法的标准拿到反馈，首稿和修订稿都保留。')}</p></header>
  <Section title={t('1. 我的材料')}>
   {mine.length?<fieldset className="ug-impact-scope"><legend className="us-small">{t('选这次要用的（可多选，也可以不选）')}</legend>
    {mine.slice(0,40).map((x:any)=><label key={x.id} className="u-check"><input type="checkbox" checked={mats.includes(x.id)} onChange={e=>setMats(v=>e.target.checked?[...v,x.id]:v.filter(y=>y!==x.id))}/>{x.title}{x.parse?.state!=='parsed'?<span className="pj-muted"> {t('（正在读取）')}</span>:null}</label>)}</fieldset>:<p className="pj-muted">{t('还没有资料。上传文件、填网址，或直接贴上你的草稿。')}</p>}
   <form className="u-upload" onSubmit={upload}><label className="u-grow">{t('上传文件')}<input type="file" accept={UPLOAD_ACCEPT} onChange={e=>setFile(e.target.files?.[0]??null)}/></label><button className="pj-btn" disabled={!file}>{t('上传')}</button></form>
   <UrlImport license="own_work" onDone={()=>void materials.reload()} onImported={attach}/>
   <label className="pj-field"><span>{t('或者直接贴上草稿、笔记或记录')}</span><textarea rows={4} maxLength={20000} value={paste} onChange={e=>setPaste(e.target.value)}/></label>
   <p><button type="button" className="pj-btn" disabled={paste.trim().length<4} onClick={()=>void savePaste()}>{t('保存为我的资料')}</button></p>
   {upMsg?<p role="status" className="us-small">{upMsg}</p>:null}
  </Section>
  <Section title={t('2. 选一种方法')}>
   {catalogue.error?<ErrorBox error={catalogue.error}/>:!methods.length?<Loading/>:groups.map(g=>{const xs=methods.filter(x=>x.purpose===g);if(!xs.length)return null;
    return <fieldset key={g} className="ug-impact-scope"><legend>{xs[0].purposeLabel}</legend>{xs.map(x=><label key={x.id} className="u-check uj-method"><input type="radio" name="uj-method" checked={methodId===x.id} onChange={()=>{setMethodId(x.id);key.current=null;if(!title)setTitle(x.title);}}/><span><b>{x.title}</b> <span className="pj-muted us-small">{x.description}</span></span></label>)}</fieldset>;})}
   {m?<details className="uj-method-detail" open><summary className="us-small">{t('这个方法怎么做')}</summary><ol className="us-small">{m.steps.map((s:string,i:number)=><li key={i}>{s}</li>)}</ol>
    <p className="us-small"><b>{t('完成标准：')}</b>{m.criteria.join(' ')}</p><p className="us-small"><b>{t('要交的：')}</b>{m.deliverable.join('、')}</p>
    <p className="us-small pj-muted">{m.cautions}</p></details>:null}
  </Section>
  <Section title={t('3. 这次要做成什么')}>
   <label className="pj-field"><span>{t('任务名')}</span><input value={title} maxLength={160} onChange={e=>{setTitle(e.target.value);key.current=null;}}/></label>
   <label className="pj-field"><span>{t('目标（可空）')}</span><textarea rows={2} maxLength={2000} value={goal} onChange={e=>{setGoal(e.target.value);key.current=null;}}/></label>
   <fieldset className="ug-impact-scope"><legend>{t('从哪里开始')}</legend>
    <label className="u-check"><input type="radio" name="uj-start" checked={startAt==='beginning'} onChange={()=>{setStartAt('beginning');key.current=null;}}/>{t('从第一步开始')}</label>
    <label className="u-check"><input type="radio" name="uj-start" checked={startAt==='deliverable'} onChange={()=>{setStartAt('deliverable');key.current=null;}}/>{t('我已经有稿：直接交稿，前面的步骤记为没做')}</label>
   </fieldset>
   {startAt==='deliverable'?<label className="pj-field"><span>{t('哪一份是你的稿子')}</span><small className="pj-muted">{t('用处：开始后它会放进交稿的框里，你改好再交。')}</small>
    <select value={draftId} onChange={e=>{setDraftId(e.target.value);key.current=null;}}><option value="">{t('不选，我自己贴进去')}</option>{parsed.map((x:any)=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>:null}
   <ErrorBox error={err}/>
   <p className="ug-trial-actions"><button type="button" className="pj-btn primary" disabled={busy||!m||!title.trim()} onClick={()=>void start()}>{busy?t('正在建立…'):t('开始')}</button></p>
  </Section>
 </div>;
}

/** On a task's page: the methods it was made from and, for a 日本升学 task, the cards it carries at the revision used. */
export function PlanContext({plan}:{plan:any}){
 const j=plan.japan,ms:any[]=plan.guideMethods??[];if(!j&&!ms.length&&!plan.draftFrom)return null;
 return <Section title={j?t('日本升学资料'):t('所用方法')}>
  {ms.length?<p className="us-small">{t('方法：')}{ms.map((m:any)=>m.title).join('、')} <span className="pj-muted">{t('（Guidary 第 {r} 版的方法）',{r:ms[0].release})}</span></p>:null}
  {plan.draftFrom?<p className="us-small">{t('从你的初稿开始：{x}',{x:plan.draftFrom.title})}</p>:null}
  {j?<><p className="us-small">{t('申请对象：{y} · {d} · {r} · {c}',{y:j.targetYear||t('未填'),d:j.degree||t('未填'),r:j.direction||t('未填'),c:j.category||t('未填')})}</p>
   <ul className="us-small">{j.refs.map((r:any)=><li key={r.kind+r.id}><b lang="ja">{r.title}</b> · {t('资料库第 {r} 版',{r:r.rev})}{r.materialId?' · '+t('已存为你的资料'):''}</li>)}</ul>
   <p className="pj-muted us-small">{t('资料库以后更新时，这个任务仍按上面的版本；要用新版本，就重新带入。')}</p></>:null}
 </Section>;
}
