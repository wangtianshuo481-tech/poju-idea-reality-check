'use client';
// 行动指导 pages (2026-11-12): the plan list and start form (direct task, optional method with its reason, source, scope,
// author status and permissions; mode 指导我做 / 帮我起草), the plan page (one most important action; current work and
// submission area; the single most useful guidance; progress and method sidebar), feedback labelled by who gave it, all
// versions, blocked flow, self-report, method upgrade preview, reminders, and the in-site inbox. Every state has a usable
// page; background work shows its real state and the page refreshes while it runs (no fake progress).
import {useEffect,useId,useRef,useState} from 'react';
import {JapanTargetOptions,isBuiltInJapanTargetStep,japanTargetStepHeadline,japanTargetFailureHelp} from './u-japan-target-options';
import {JapanSourceRead} from './u-japan-source-read';
import {japanSourceStepLanguage} from '../../lib/unified/japan-source-read';
import {JapanApplicationGuide} from './u-japan-application-guide';
import {japanApplicationGuideStepLanguage} from '../../lib/unified/japan-application-guide';
import {targetContentLanguage,type TargetField} from '../../lib/unified/japan-target-options';
import type {FormEvent,ReactNode} from 'react';
import {t,tx,currentLang,locale,fmtDate} from '../poju/poju-i18n';
import {blockOptions} from '../../lib/unified/guide-logic';
import {pinpoint,type Pin} from '../../lib/unified/pinpoint';
import {checklistStatus} from '../../lib/unified/ref-skills';
import {useShelfWrite} from './u-shelf-write';
import {TableEditor} from './u-table-editor';
import {TeachingSupport,TeachingAttemptEvidence,TeachingLearningEvidence} from './u-teaching-support';
import {LearnerContextPanel} from './u-learner-context';
import {StepTutor} from './u-tutor';
import {fieldExample,outreachDraftFields} from '../../lib/unified/field-examples';
import type {AttemptData,TeacherHandInReceipt} from '../../lib/unified/domain';
import {POJU_CHECK_GUIDANCE,POJU_CHECK_VERSION_ID} from '../../lib/unified/poju-reality-check';
import {u,useU,newKey,uploadFile,ownMaterials,type UError} from './u-api';
import {selfCreationScope,loadSelfCreation,freezeSelfCreation,sendSelfCreation,checkSelfCreation,completeSelfReminder,clearSelfCreation,uncertainSelfCreation,type PendingSelfCreation} from './u-self-reminder-recovery';
import {UrlImport,MaterialOrigin,extractUpload,UPLOAD_ACCEPT} from './u-shell';
import {DemoBanner,ErrorBox,Loading,Empty,Badge,When,Section,FeedbackSaid,HandInReference,artifactFieldLabel} from './u-kit';
import {StudentActions,PlanContext,ContinueWork,TeacherShared} from './u-japan';
import {DesktopToggle,CalendarButton} from './u-desktop';
import {useProduct,useUnifiedWorkspace} from '../products/product-context';
import {TrialStart} from './u-trial';
import {TodayCard} from './u-today';
import {PlanChanges,FlowBack,MaterialImpact,ConditionChange} from './u-plan-change';
import './unified.css';
import './u-guide.css';
import {WorkGrowth} from './u-work-growth';

type Go=(hash:string)=>void;
const sep=()=>currentLang()==='en'?', ':'、';
const list=(xs:string[])=>xs.join(sep());

// 2026-11-16: a step set aside by the person's 缩小范围 says where it went
const SET_ASIDE:Record<string,string>={postpone:'推迟到之后',drop:'这次暂不做'};
const skipLabel=(k:any)=>k?.decision?SET_ASIDE[k.decision.kind]??'已跳过':'已跳过';
const DISPO:Record<string,string>={continue:'接着做',rewrite:'按你说的情况改写',postpone:'推迟到之后',drop:'这次暂不做'};
const STEP_STATE:Record<string,string>={not_started:'未开始',in_progress:'进行中',awaiting_submission:'待提交',awaiting_feedback:'待反馈',needs_revision:'需要修改',completed:'已完成',blocked:'待安排下一步',paused:'已暂缓'};
const PLAN_STATE:Record<string,string>={active:'进行中',paused:'已暂缓',completed:'已完成',archived:'已结束'};
const BY:Record<string,string>={machine_rule:'自动反馈',model_review:'AI 复核',human:'人工复核'};
const RESULT:Record<string,string>={pass:'通过',needs_revision:'需要修改',needs_human:'待人工复核',unscored:'未评分'};
const DONE_BY:Record<string,string>={artifact_check:'作品检查通过',self_report:'我已完成，自己确认',human_review:'人工确认完成'};
const teacherStep=(s:any)=>String(s.ref?.skillVersionId??'').startsWith('sv-');
const workInputId=(stepId:string,index:number)=>'ug-work-'+stepId+'-'+index;
const unscored=(s:any)=>s.state==='awaiting_feedback'&&['unavailable','failed'].includes(s.attempts?.at(-1)?.review?.state);
const stepLabel=(s:any)=>unscored(s)?t('未评分'):lbl(STEP_STATE,s.state);
const completionLabel=(s:any,japan:boolean)=>japan&&s.rule?.type==='required_fields'&&s.completion.by==='artifact_check'?t('操作记录已保存'):lbl(DONE_BY,s.completion.by);
const BLOCK:Record<string,string>={information:'还需要补充资料',capability:'想先看示范或学习方法',external_wait:'等待外部回应',resource_conflict:'需要调整时间或资源',goal_change:'想调整目标'};
const BLOCKER:Record<string,string>={...BLOCK,external_gate:'外部门槛'};
const OPTION:Record<string,[string,string]>={
 find_material:['找补充资料','把需要的资料加到这个计划里，提交时引用它。'],
 lower_difficulty:['降低难度','在这一步前面加一个更小、今天就能做完的步骤。'],
 switch_method:['换一种方法','用同样的目标重新开始一个计划，选另一种方法；原计划可以暂缓。'],
 wait_external:['等待外部回应','这一步先保留当前状态，可以设置提醒，之后再来处理。'],
 other_step:['先做别的步骤','选一个不依赖这一步的步骤先做。'],
 pause_plan:['暂缓计划','整个计划先停下，提醒也随之暂停。'],
 re_explore:['重新探索路线','如果这条路线本身不成立，可以带着现在的情况重新探索。不会自动开始，由你决定。'],
};
const VERIFY:Record<string,string>={self_declared:'作者自述',identity_verified:'身份已核验',institution_authorized:'机构正式授权'};
const EFFECT:Record<string,string>={update:'换成新版本（内容有变化）',update_version:'换成新版本（内容不变）',remove:'新版本删除了这一步：标为跳过',keep_started:'已经开始：保留原版本',keep_completed:'已经完成：保留原版本和评分标准',keep_skipped:'已跳过：不变',keep_finished_plan:'计划已结束：不变'};
// the parts of a method step a new version changed, in the studio's own words (not the field names)
const PART:Record<string,string>={instruction:'指令',why:'为什么',required_inputs:'需要的输入',expected_artifact:'交付',completion_rule:'完成规则',transitions:'去向',failure_help:'需要帮助时',hints:'提示',example:'示例',teaching:'教学设计'};
const IMPACT:Record<string,string>={none:'没有实质变化',wording:'只有文字说明变化',rules:'完成规则或评分标准有变化',structure:'步骤结构或所需条件有变化'};
const SOURCE:Record<string,string>={direct:'直接开始',skill:'按方法开始',candidate:'从探索路线转入'};
const KIND_LABEL:Record<string,string>={prepare:'准备',try:'本人尝试',transfer:'新情境独立尝试',validate:'验证',custom:'步骤'};
const ACTION:Record<string,string>={'plan.create':'创建计划','attempt.submit':'提交作品','review.done':'收到 AI 复核','review.failed':'AI 复核没有完成','review.request':'请求 AI 复核','review.human':'人工复核',
 'step.self_report':'我已完成，自己确认','step.skip':'跳过一步','step.unskip':'取消跳过','step.block':'保存情况并查看下一步建议','step.unblock':'条件已具备，继续这一步','step.add':'添加步骤','step.start':'开始一步','step.draft_request':'请求 AI 起草','step.drafted':'AI 起草完成','step.reopened':'人工复核后重新打开',
 'plan.pause':'暂缓计划','plan.resume':'继续计划','plan.complete':'完成计划','plan.archive':'结束计划','plan.steps_generated':'AI 生成了步骤','plan.regenerate':'重新生成步骤','plan.materials':'更新资料','plan.condition_preview':'预览情况变化的影响','plan.condition_apply':'按情况调整步骤','plan.material_preview':'预览资料的影响','plan.material_apply':'按资料调整','step.material_revert':'回到原稿',
 'method.upgrade':'方法升级','method.upgrade_declined':'暂不升级','feedback.appeal':'对反馈提出申诉','reminder.subscribe':'订阅提醒'};
const lbl=(m:Record<string,string>,k:string|null|undefined)=>k?(m[k]?t(m[k]):k):'';
const fieldLabel=(f:string,fields?:readonly string[])=>artifactFieldLabel(f,fields)??tx(f);

function ruleText(rule:any,rubric:any[]|undefined){
 if(!rule)return'';
 if(rule.type==='required_fields')return t('必须交出：{fields}',{fields:list(rule.fields.map((x:string)=>fieldLabel(x,rule.fields)))});
 if(rule.type==='number_range')return t('「{field}」需要在 {min} 到 {max} 之间',{field:fieldLabel(rule.field,[rule.field]),min:rule.min??'—',max:rule.max??'—'});
 if(rule.type==='table_reconcile')return t('「{field}」里的表格按 {keys} 核对：每个组合只出现一次，原表的组合一个不少，删掉的金额等于 {difference}',{field:fieldLabel(rule.field,[rule.field]),keys:(rule.key_columns as string[]).join(' + '),difference:rule.expected_difference});
 if(rule.type==='table_format')return rule.missing==='NA'?t('「{field}」里的表格按约定的列逐格检查：{columns}；每格只放一个值，缺失值写 NA',{field:fieldLabel(rule.field,[rule.field]),columns:list((rule.columns??[]).map((c:any)=>c.name))}):t('「{field}」里的表格按约定的列逐格检查：{columns}；每格只放一个值，缺失值留空',{field:fieldLabel(rule.field,[rule.field]),columns:list((rule.columns??[]).map((c:any)=>c.name))});
 if(rule.type==='rubric')return t('按评分标准复核：{criteria}',{criteria:list((rubric??[]).map(r=>t('{criterion}（达到「{level}」）',{criterion:tx(r.criterion),level:tx(r.levels[r.passLevel]??'')})))});
 return t('需要人工确认：{message}',{message:tx(rule.message)});
}
/** Runs an action, shows its error, reloads. */
function useAct(reload:()=>Promise<void>|void){
 const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null),[msg,setMsg]=useState('');
 const run=async(fn:()=>Promise<unknown>,done?:string)=>{setBusy(true);setErr(null);setMsg('');try{await fn();if(done)setMsg(done);await reload();return true;}catch(e){setErr(e as UError);return false;}finally{setBusy(false);}};
 return{busy,err,msg,run,setMsg};
}
function Note({tone='info',children}:{tone?:'info'|'warn'|'bad'|'sample';children:ReactNode}){return <div className={'ug-note ug-'+tone} role={tone==='bad'?'alert':'status'}>{children}</div>;}
const AiBadge=({sample}:{sample?:boolean})=>sample?<span className="ug-pill ug-pill-sample">{t('示例内容（不是 AI）')}</span>:null;

// ——— home ————————————————————————————————————————————————————————————————————
// 分身指导 (2026-11-12 续九): the old 分身 and 行动指导 in one place. Each 分身 is one helper for one part of the person's
// learning or work; its card shows today's step (from the plan it leads), its materials, methods and daily reminder.
// Plans that belong to no 分身 are listed below as before.
export function GuideHome({go,selvesOnly=false}:{go:Go;selvesOnly?:boolean}){
 const {data,error,loading,reload}=useU<any>(selvesOnly?null:'/guidance');
 const selves=useU<any>('/selves');
 const health=useU<any>(selvesOnly?null:'/health');
 const plans:any[]=data?.plans??[];
 const live=plans.filter(p=>p.state==='active'||p.state==='paused'),done=plans.filter(p=>p.state==='completed'||p.state==='archived');
 const ai=health.data?.model;const mine:any[]=selves.data?.selves??[];
 // 分身指导 as its own product (2026-11-13): the same short opening as the other two; the shell says when AI cannot be used
 const own=useProduct()==='selves';
 if(selvesOnly)return <div className="pj-page ug-page"><DemoBanner/><h1>{t('我的分身')}</h1><p>{t('每个分身负责一种职责，可在任务的方法页参与同一份工作。')}</p><ErrorBox error={selves.error} onRetry={selves.reload}/>{!selves.data&&!selves.error?<Loading/>:null}{mine.length?<ul className="ug-selves">{mine.map(s=><SelfCard key={s.id} s={s} go={go}/>)}</ul>:null}<NewSelf go={go} roles={selves.data?.roles??[]} open={!!selves.data&&!mine.length}/><LegacySelves go={go}/></div>;
 return <div className="pj-page ug-page">
  <DemoBanner/>
  {own?<header className="pd-hero ug-home-intro"><h1>{t('个人行动指导')}</h1><p>{t('做老师给你的练习、准备升学，或用你自己的资料开始。')}</p></header>
  :<><h1>{t('个人行动指导')}</h1>
  <p className="pj-muted">{t('每个分身负责你学习或工作里的一块：给它接上要用的资料和方法，安排任务，它每天提醒你今天的一步。做的时候一步一步来，交出作品，按标准得到反馈再修改。')}</p></>}
  <TeacherShared go={go}/>
  <p><a className="pj-btn quiet" href="#/paths">{t('我的学习路线')}</a></p>
  <ContinueWork go={go}/>
  <StudentActions go={go}/>
  <TodayCard go={go}/>
  <TrialStart go={go}/>
  {!own&&ai&&!ai.configured&&<Note tone="warn">{t('AI 尚未连接。你仍然可以开始任务、自己写步骤、提交作品；程序检查照常运行，需要 AI 的评分部分会如实标为未评分。')}</Note>}
  <Section title={t('我的分身')}>
   <ErrorBox error={selves.error} onRetry={()=>void selves.reload()}/>
   {selves.data&&!mine.length?<p className="pj-muted">{t('还没有分身。比如建一个“英语口语陪练”接上你的课本，再建一个“论文写作教练”接上导师的要求。')}</p>:null}
   {mine.length?<ul className="ug-selves">{mine.map(s=><SelfCard key={s.id} s={s} go={go}/>)}</ul>:null}
   <NewSelf go={go} roles={selves.data?.roles??[]} open={!!selves.data&&!mine.length}/>
   <LegacySelves go={go}/>
  </Section>
  <Section title={t('所有任务')}>
   <StartForm go={go} open={false}/>
   <ErrorBox error={error} onRetry={()=>void reload()}/>
   {loading&&!data?<Loading/>:null}
   <h3 className="ug-h3">{t('进行中的计划')}</h3>
   {live.length?<ul className="ug-plans">{live.map(p=><PlanRow key={p.id} p={p} go={go}/>)}</ul>:data?<Empty title={t('还没有进行中的计划')}><p>{t('给一个分身安排任务，或在上面写下一项具体任务，例如“完成研究提案”“准备面试”“掌握某项工具”。')}</p></Empty>:null}
   {!!done.length&&<><h3 className="ug-h3">{t('已完成或已结束')}</h3><ul className="ug-plans">{done.map(p=><PlanRow key={p.id} p={p} go={go}/>)}</ul></>}
  </Section>
 </div>;
}
const SELF_STATE:Record<string,string>={active:'在用',paused:'已暂停',archived:'已归档'};
const ROLE_HINT:Record<string,string>={study:'例如：英语口语、编程练习、考证复习',writing:'例如：论文、申请文书、周报',career:'例如：简历、作品集、面试',habit:'例如：每日复盘、作息、运动',reading:'例如：读论文、读教材、读专利',custom:'写一句它是做什么的'};
const localTz=()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'Asia/Shanghai';}catch{return'Asia/Shanghai';}};
function Avatar({s,big}:{s:{name:string;hue:number};big?:boolean}){
 return <span className={'ug-avatar'+(big?' is-big':'')} aria-hidden="true" style={{background:`hsl(${s.hue} 60% 92%)`,color:`hsl(${s.hue} 45% 28%)`,borderColor:`hsl(${s.hue} 40% 78%)`}}>{[...s.name][0]??'?'}</span>;
}
function SelfCard({s,go}:{s:any;go:Go}){
 return <li><button type="button" className={'ug-self'+(s.state!=='active'?' is-off':'')} onClick={()=>go('#/selves/'+s.id)}>
  <Avatar s={s}/>
  <span className="ug-self-main">
   <span className="ug-self-name">{s.name}{s.state!=='active'?<span className="ug-pill">{lbl(SELF_STATE,s.state)}</span>:null}{s.origin?.kind==='legacy'?<span className="ug-pill">{t('来自旧版')}</span>:null}{s.demo?<span className="ug-pill ug-pill-sample">{t('示例内容')}</span>:null}</span>
   <span className="ug-self-role">{tx(s.roleText)}</span>
   <span className="ug-self-today">{s.attachedTasks?.length?s.attachedTasks.map((x:any)=>x.title).join(' · '):s.today?.current?t('今天：{step}',{step:tx(s.today.current.instruction)}):s.today?t('任务「{title}」的步骤都处理完了',{title:s.today.title}):t('还没有任务')}</span>
   <span className="ug-self-meta">{t('{m} 份资料 · {p} 个进行中的任务',{m:s.counts.materials,p:s.counts.openPlans+(s.attachedTasks?.length??0)})}{s.skills.length?' · '+t('方法：{list}',{list:list(s.skills)}):''}{s.reminder?.time?' · '+t('每天 {time} 提醒',{time:s.reminder.time}):''}</span>
  </span>
 </button></li>;
}
export function NewSelf({go,roles,open}:{go:Go;roles:{key:string;label:string}[];open:boolean}){
 const [name,setName]=useState(''),[role,setRole]=useState('study'),[roleLabel,setRoleLabel]=useState(''),[purpose,setPurpose]=useState(''),[mats,setMats]=useState<string[]>([]);
 const [remind,setRemind]=useState(true),[time,setTime]=useState('20:00'),[tz,setTz]=useState(localTz);
 const materials=useU<any>('/materials');const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 const [pending,setPending]=useState<PendingSelfCreation|null>(null),[blocked,setBlocked]=useState(false);const sending=useRef(false);
 const scope=selfCreationScope();
 useEffect(()=>{try{const p=loadSelfCreation(scope);setPending(p);setBlocked(false);if(p){const body=JSON.parse(p.bodyJSON);setName(body.name);setRole(body.role);setRoleLabel(body.roleLabel);setPurpose(body.purpose);setMats(body.materialIds);setRemind(!!p.reminder);if(p.reminder){setTime(p.reminder.time);setTz(p.reminder.timezone);}}}catch(x){setErr(x as UError);setBlocked(true);}},[scope]);
 const pool:any[]=ownMaterials<any>(materials.data?.materials??[]).filter((m:any)=>m.parse.state==='parsed');
 const submit=async(e:FormEvent)=>{e.preventDefault();if(sending.current)return;sending.current=true;setErr(null);setBusy(true);let operation=pending,posting=false;
  try{
   if(!operation){operation=await freezeSelfCreation({name,role,roleLabel:role==='custom'?roleLabel:'',purpose,materialIds:mats},remind?{time,timezone:tz}:null);setPending(operation);posting=true;operation=await sendSelfCreation(scope,operation);setPending(operation);}
   else if(!operation.selfId){operation=await checkSelfCreation(scope,operation);setPending(operation);}
   const id=await completeSelfReminder(scope,operation);setPending(null);go('#/selves/'+id);
  }catch(x){const error=x as UError;setErr(error);
   // Only a definite validation/not-found rejection permits editing a new creation. Unknown POSTs keep their identity.
   if(posting&&operation&&!operation.selfId&&!uncertainSelfCreation(error)&&[400,404,422].includes(error.status)){try{clearSelfCreation(scope,operation);setPending(null);}catch{setBlocked(true);}}
  }finally{sending.current=false;setBusy(false);}};
 return <details className="ug-start" open={open||!!pending||blocked||undefined}>
  <summary>{t('新建分身')}</summary>
  <form className="ug-form" onSubmit={submit}>
   <fieldset disabled={busy||!!pending||blocked}>
   <label>{t('名字')}<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)} placeholder={t('例如：口语陪练小林')}/></label>
   <fieldset><legend>{t('它的功能')}</legend>
    {(roles.length?roles:[{key:'study',label:'学习陪练'},{key:'custom',label:'自定义'}]).map(r=><label key={r.key} className="ug-radio"><input type="radio" name="self-role" checked={role===r.key} onChange={()=>setRole(r.key)}/>{tx(r.label)}<span className="pj-muted">{t(ROLE_HINT[r.key]??'')}</span></label>)}
   </fieldset>
   {role==='custom'?<label>{t('它是做什么的')}<input required maxLength={40} value={roleLabel} onChange={e=>setRoleLabel(e.target.value)}/></label>:null}
   <label>{t('想让它帮你做到什么（可选）')}<textarea dir="auto" rows={2} maxLength={600} value={purpose} onChange={e=>setPurpose(e.target.value)} placeholder={t('例如：三个月内能用英语做 5 分钟的项目汇报')}/></label>
   <fieldset><legend>{t('它可以用的资料（只用你选的）')}</legend>
    {pool.length?pool.map(m=><label key={m.id} className="ug-check"><input type="checkbox" checked={mats.includes(m.id)} onChange={e=>setMats(e.target.checked?[...mats,m.id]:mats.filter(x=>x!==m.id))}/>{m.title}</label>):<p className="pj-muted">{t('资料库里还没有读取完成的资料。建好分身后，可以在它的页面上传或按网址导入。')}</p>}
   </fieldset>
   <label className="ug-check"><input type="checkbox" checked={remind} onChange={e=>setRemind(e.target.checked)}/>{t('每天提醒我它今天的一步')}</label>
   {remind?<div className="ug-row2"><label>{t('提醒时间')}<input type="time" required value={time} onChange={e=>setTime(e.target.value)}/></label><label>{t('时区（IANA 名称）')}<input required value={tz} onChange={e=>setTz(e.target.value)}/></label></div>:null}
   <p className="pj-muted">{t('提醒只送到站内收件箱；保存设置不代表已经送达。')}</p>
   </fieldset>
   {pending?<Note tone="warn">{pending.selfId?t('分身已建立，后续设置尚未确认。补完只处理这位分身的提醒，不会重复建立。'):t('创建结果尚未确认。输入与操作编号已保留，请先核对结果，不要重复建立。')}</Note>:null}
   <ErrorBox error={err}/>
   <div className="u-actions"><button type="submit" className="pj-btn primary" disabled={busy||blocked||!name.trim()||(role==='custom'&&!roleLabel.trim())}>{busy?(pending?.selfId?t('正在核对提醒…'):t('正在处理…')):pending?(pending.selfId?t('核对并补完提醒'):t('核对创建结果')):t('建立分身')}</button>{pending?.selfId?<button type="button" className="pj-btn quiet" disabled={busy} onClick={()=>go('#/selves/'+pending.selfId)}>{t('打开已建立的分身')}</button>:null}</div>
  </form>
 </details>;
}
/** Old 分身 (from 关于我 / 分身广场) are copied, never moved: the copy gets their name, function, open goals and attached
 *  materials; the old ones keep working under 更多（旧版功能）. */
function LegacySelves({go}:{go:Go}){
 const {data,reload}=useU<any>('/selves/legacy');const [busy,setBusy]=useState<string|null>(null),[err,setErr]=useState<UError|null>(null);
 if(!data||data.demo||!data.available.length)return null;
 const waiting=(data.available as any[]).filter(x=>!x.importedAs).length;
 const bring=async(id:string)=>{setBusy(id);setErr(null);try{const r=await u<any>('POST','/selves/from-legacy',{legacyId:id},{idem:newKey()});await reload();go('#/selves/'+r.self.id);}catch(x){setErr(x as UError);}finally{setBusy(null);}};
 return <details className="ug-start">
  <summary>{t('把旧版分身带过来（还有 {n} 个）',{n:waiting})}</summary>
  <p className="pj-muted">{t('会复制名字、功能、没完成的目标和挂着的资料，变成这里的分身；旧版的分身和页面保持不变。不会带过来：{list}。',{list:list((data.notCarried as string[]).map(x=>tx(x)))})}</p>
  <ul className="ug-legacy">{(data.available as any[]).map(x=><li key={x.id}>
   <div><b>{x.name}</b>{x.paused?<span className="ug-pill">{t('已暂停')}</span>:null} <span className="pj-muted">{t('{m} 份资料 · {g} 个目标',{m:x.materials,g:x.goals.length})}</span></div>
   {x.purpose?<p className="pj-muted">{x.purpose}</p>:null}
   {x.importedAs?<button type="button" className="pj-link" onClick={()=>go('#/selves/'+x.importedAs)}>{t('已带过来，打开')}</button>
    :<button type="button" className="pj-btn" disabled={!!busy} onClick={()=>void bring(x.id)}>{busy===x.id?t('正在带过来…'):t('带过来')}</button>}
  </li>)}</ul>
  <ErrorBox error={err}/>
 </details>;
}

// ——— one 分身 ———————————————————————————————————————————————————————————————————————
export function SelfPage({id,go}:{id:string;go:Go}){
 const {data,error,loading,reload,setData}=useU<any>(`/selves/${id}`,[id]);
 const ownProduct=useProduct()==='selves';
 const lib=useU<any>('/materials');
 const act=useAct(reload);
 const [editing,setEditing]=useState(false);
 const pending=!!data&&(data.self.materials.some((m:any)=>['queued','parsing','uploaded'].includes(m.state))||data.self.plans.some((p:any)=>p.generation==='queued'));
 useEffect(()=>{if(!pending)return;const h=setInterval(()=>void reload(),3000);return()=>clearInterval(h);},[pending,reload]);
 if(error&&!data)return <div className="pj-page ug-page"><DemoBanner/><button type="button" className="pj-link" onClick={()=>go('#/act')}>{t('← 个人行动指导')}</button><ErrorBox error={error} onRetry={()=>void reload()}/></div>;
 if(!data)return <div className="pj-page ug-page"><DemoBanner/>{loading?<Loading/>:null}</div>;
 const s=data.self;const archived=s.state==='archived';
 const patch=(body:any,done?:string)=>act.run(async()=>{const r=await u<any>('PATCH',`/selves/${id}`,{version:s.version,...body});setData({self:r.self});},done);
 const today=s.today;const open=(s.plans as any[]).filter(p=>p.state==='active'||p.state==='paused');
 return <div className="pj-page ug-page ug-wide">
  <DemoBanner/>
  <button type="button" className="pj-link" onClick={()=>go('#/act')}>{t('← 个人行动指导')}</button>
  <header className="ug-head ug-selfhead">
   <Avatar s={s} big/>
   <div>
    <h1>{s.name}</h1>
    <div className="ug-badges"><span className="ug-pill">{tx(s.roleText)}</span><Badge state={s.state} label={lbl(SELF_STATE,s.state)}/>{s.origin?.kind==='legacy'?<span className="ug-pill">{t('来自旧版分身「{name}」',{name:s.origin.name})}</span>:null}</div>
    {s.purpose?<p className="ug-goal ug-pre">{s.purpose}</p>:null}
   </div>
  </header>
  <ErrorBox error={act.err}/>{act.msg&&<Note>{act.msg}</Note>}
  {archived?<Note tone="warn">{t('这个分身已经归档：不再提醒，也不能安排新任务。它的任务和资料都还在。')} <button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void patch({state:'active'},t('分身已恢复。'))}>{t('恢复')}</button></Note>:null}
  {s.state==='paused'?<Note tone="warn">{t('这个分身已暂停：暂停期间不提醒。')} <button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void patch({state:'active'},t('分身已继续。'))}>{t('继续')}</button></Note>:null}
  <div className="ug-grid">
   <main className="ug-main">
    <Section title={t('今天的一步')}>
     {s.attachedTasks?.length?<div className="ug-today">{s.attachedTasks.map((v:any)=><p key={v.id}><a className="pj-btn" href={'#/task/'+v.id}>{t('继续任务')} · {v.title}</a></p>)}</div>:today?.current?<div className="ug-today"><p className="ug-today-step">{tx(today.current.instruction)}</p><p className="pj-muted">{t('来自任务「{title}」 · 已完成 {done}/{total} 步',{title:today.title,done:today.counts.completed,total:today.counts.total})}</p>
       <button type="button" className="pj-btn primary" onClick={()=>go('#/act/'+today.id)}>{t('去做这一步')}</button></div>
      :today?<div className="ug-today"><p>{today.generation==='queued'?t('任务「{title}」的步骤正在后台生成。',{title:today.title}):t('任务「{title}」的步骤都处理完了。',{title:today.title})}</p><button type="button" className="pj-btn" onClick={()=>go('#/act/'+today.id)}>{t('打开任务')}</button></div>
      :<Empty title={t('还没有任务')}><p>{t('在下面给它安排一项任务：选一个方法，或者让 AI 拆出步骤，或者自己写步骤。')}</p></Empty>}
    </Section>
    {!archived?<StartForm go={go} open={!s.plans.length&&!s.attachedTasks?.length} forSelf={{caseId:s.caseId,name:s.name,materials:s.materials}}/>:null}
    <Section title={t('它的任务')}>
     {s.attachedTasks?.length?<ul className="ug-plans">{s.attachedTasks.map((v:any)=><li key={v.id}><a className="ug-row" href={'#/task/'+v.id}>{v.title}<small>{t('继续这个任务')}</small></a></li>)}</ul>:null}
     {s.plans.length?<ul className="ug-plans">{(s.plans as any[]).map(p=><li key={p.id} className="ug-selfplan">
      <button type="button" className="ug-row" onClick={()=>go('#/act/'+p.id)}>
       <span className="ug-row-t">{p.title}{p.id===s.activePlanId?<span className="ug-pill">{t('当前')}</span>:null}</span>
       <span className="pj-muted">{p.current?t('现在：{step}',{step:tx(p.current.instruction)}):p.generation==='queued'?t('步骤正在后台生成'):p.counts.total?t('所有步骤都已处理'):t('还没有步骤')}</span>
       <span className="ug-row-m">{t('已完成 {done}/{total} 步',{done:p.counts.completed,total:p.counts.total})} · <When at={p.updatedAt}/></span>
       <Badge state={p.state} label={lbl(PLAN_STATE,p.state)}/>
      </button>
      {p.id!==s.activePlanId&&(p.state==='active'||p.state==='paused')&&!archived?<button type="button" className="pj-link" disabled={act.busy} onClick={()=>void patch({activePlanId:p.id},t('提醒和“今天的一步”改为跟着这个任务。'))}>{t('设为当前任务')}</button>:null}
     </li>)}</ul>:!s.attachedTasks?.length?<p className="pj-muted">{t('还没有任务。')}</p>:null}
     {open.length>1?<p className="pj-muted">{t('“今天的一步”和每日提醒跟着当前任务走；没有指定时，跟着最近更新的进行中任务。')}</p>:null}
    </Section>
   </main>
   <aside className="ug-side">
    <SelfReminder s={s} reload={reload} setData={setData} disabled={archived}/>
    <SelfMaterials s={s} lib={ownMaterials<any>(lib.data?.materials??[])} reloadLib={lib.reload} act={act} id={id} setData={setData} disabled={archived}/>
    <Section title={t('它用的方法')}>
     {s.skills.length?<ul className="ug-rlist">{(s.skills as any[]).map(k=><li key={k.installId}><b>{k.title}</b> <span className="pj-muted">v{k.version}</span>{k.state!=='published'?<span className="ug-pill ug-pill-warn">{lbl({withdrawn:'已撤回',disabled:'已停用',missing:'已不在'},k.state)}</span>:null}</li>)}</ul>
      :<p className="pj-muted">{ownProduct?t('还没有。安排任务时选一个技能（来自“技能”页：你在教学 Skill 制作发布的教学技能，或系统自带的方法）；每个任务固定一个版本。'):t('还没有。安排任务时选一个方法（来自方法库，可以是你在方法工作室做的，或从 GitHub 导入改好的）；每个任务固定一个版本。')}</p>}
    </Section>
    <Section title={t('设置')}>
     {editing?<SelfEdit s={s} onCancel={()=>setEditing(false)} onSave={async(b:any)=>{if(await patch(b,t('已保存。')))setEditing(false);}} busy={act.busy}/>
      :<div className="u-actions">{!archived?<button type="button" className="pj-btn" onClick={()=>setEditing(true)}>{t('改名字和功能')}</button>:null}
       {s.state==='active'?<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void patch({state:'paused'},t('分身已暂停，暂停期间不提醒。'))}>{t('暂停')}</button>:null}
       {!archived?<button type="button" className="pj-btn quiet ug-danger" disabled={act.busy} onClick={()=>{if(confirm(t('归档「{name}」？它不再提醒，也不能安排新任务；任务和资料都保留，以后可以恢复。',{name:s.name})))void patch({state:'archived'},t('分身已归档。'));}}>{t('归档')}</button>:null}</div>}
    </Section>
    <History items={s.history}/>
   </aside>
  </div>
 </div>;
}
function SelfEdit({s,onCancel,onSave,busy}:{s:any;onCancel:()=>void;onSave:(b:any)=>void;busy:boolean}){
 const [name,setName]=useState(s.name),[role,setRole]=useState(s.role),[roleLabel,setRoleLabel]=useState(s.roleLabel),[purpose,setPurpose]=useState(s.purpose);
 return <form className="ug-form" onSubmit={e=>{e.preventDefault();onSave({name,role,roleLabel:role==='custom'?roleLabel:'',purpose});}}>
  <label>{t('名字')}<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label>
  <label>{t('它的功能')}<select value={role} onChange={e=>setRole(e.target.value)}>{Object.keys(ROLE_HINT).map(k=><option key={k} value={k}>{t(({study:'学习陪练',writing:'写作教练',career:'求职准备',habit:'复盘与习惯',reading:'资料研读',custom:'自定义'} as Record<string,string>)[k])}</option>)}</select></label>
  {role==='custom'?<label>{t('它是做什么的')}<input required maxLength={40} value={roleLabel} onChange={e=>setRoleLabel(e.target.value)}/></label>:null}
  <label>{t('想让它帮你做到什么（可选）')}<textarea dir="auto" rows={3} maxLength={600} value={purpose} onChange={e=>setPurpose(e.target.value)}/></label>
  <div className="u-actions"><button type="submit" className="pj-btn primary" disabled={busy||!name.trim()}>{t('保存')}</button><button type="button" className="pj-btn quiet" onClick={onCancel}>{t('取消')}</button></div>
 </form>;
}
export function SelfReminder({s,reload,setData,disabled}:{s:any;reload:()=>Promise<void>|void;setData:(v:any)=>void;disabled:boolean}){
 const act=useAct(reload);const r=s.reminder;const [time,setTime]=useState(r?.rule?.time??'20:00');const [tz,setTz]=useState(r?.timezone??localTz());
 const [uncertain,setUncertain]=useState(false),[checking,setChecking]=useState(false),[checkError,setCheckError]=useState<UError|null>(null);
 const mutating=useRef(false);
 const busy=act.busy||checking;
 const write=async(fn:()=>Promise<unknown>,done:string)=>{if(mutating.current)return;mutating.current=true;setCheckError(null);try{const ok=await act.run(fn,done);if(!ok)setUncertain(true);}finally{mutating.current=false;}};
 const save=()=>write(async()=>{if(r)await u('PATCH',`/reminders/${r.id}`,{version:r.version,rule:{kind:'daily',time},timezone:tz});else await u('PUT',`/selves/${s.id}/reminder`,{time,timezone:tz,version:null,reminderId:null},{signal:AbortSignal.timeout(20_000)});},r?.state==='paused'?t('时间已保存，提醒仍暂停。'):t('每日提醒已设好。'));
 const off=()=>write(()=>u('DELETE',`/selves/${s.id}/reminder`,{version:r?.version??null,reminderId:r?.id??null}),t('每日提醒已关闭，已有记录保留。'));
 const state=(action:'pause'|'resume')=>write(()=>u('PATCH',`/reminders/${r.id}`,{version:r.version,action}),action==='pause'?t('每日提醒已暂停，暂停期间不会新增站内通知。'):t('每日提醒已恢复，从现在起按规则提醒，不补发暂停期间的提醒。'));
 const check=async()=>{setChecking(true);setCheckError(null);try{const x=await u<any>('GET',`/selves/${s.id}`);setData(x);setUncertain(false);act.setMsg(t('已读取当前提醒状态，请核对后再操作。'));}catch(e){setCheckError(e as UError);}finally{setChecking(false);}};
 return <Section title={t('每日提醒')}>
  <p className="pj-muted">{t('每天到点在站内提醒你：分身今天的一步。保存设置不代表已经送达；可在站内收件箱查看通知。电脑关着时错过的提醒，最多补发最近的一次。')}</p>
  {r?<><p>{t('每天 {time}（{tz}）',{time:r.rule?.time??'',tz:r.timezone})} · {lbl(R_STATE,r.state)} {r.sent?<span className="pj-muted">{' · '+t('已新增 {n} 条站内通知',{n:r.sent})}</span>:null}</p>
   {s.state==='paused'?<Note tone="warn">{t('分身已暂停：即使提醒设置仍开启，暂停期间也不会新增站内通知。')}</Note>:r.state==='active'?<p>{t('下次计划提醒：{when}',{when:r.nextRunLocal??'—'})}</p>:<p className="pj-muted">{t('提醒已暂停，时间和时区仍保留；恢复后从现在起安排，不补发暂停期间的提醒。')}</p>}</>:<p className="pj-muted">{t('还没有设每日提醒。')}</p>}
  {!disabled?<div className="ug-form">
   <div className="ug-row2"><label>{t('时间')}<input type="time" disabled={busy||uncertain} value={time} onChange={e=>setTime(e.target.value)}/></label><label>{t('时区（IANA 名称）')}<input disabled={busy||uncertain} list="ug-zones-self" value={tz} onChange={e=>setTz(e.target.value)}/><datalist id="ug-zones-self">{[...new Set([localTz(),...ZONES])].map(z=><option key={z} value={z}/>)}</datalist></label></div>
   <div className="u-actions"><button type="button" className="pj-btn" disabled={busy||uncertain||!time||!tz} onClick={()=>void save()}>{r?t('保存时间'):t('设每日提醒')}</button>
    {r?<><button type="button" className="pj-btn" disabled={busy||uncertain} onClick={()=>void state(r.state==='paused'?'resume':'pause')}>{r.state==='paused'?t('恢复提醒'):t('暂停提醒')}</button><button type="button" className="pj-btn quiet" disabled={busy||uncertain} onClick={()=>void off()}>{t('关闭提醒')}</button></>:null}</div>
  </div>:null}
  <ErrorBox error={act.err}/><ErrorBox error={checkError}/>{act.msg&&<Note>{act.msg}</Note>}
  {uncertain?<Note tone="warn">{t('上次修改尚未核对，请先读取当前状态；不会自动重发。')} <button type="button" className="pj-btn" disabled={busy} onClick={()=>void check()}>{t('核对提醒状态')}</button></Note>:null}
  {r?.state==='active'&&!disabled?<div className="ug-beyond"><DesktopToggle/><CalendarButton reminderId={r.id}/></div>:null}
 </Section>;
}

function SelfMaterials({s,lib,reloadLib,act,id,setData,disabled}:{s:any;lib:any[];reloadLib:()=>Promise<void>|void;act:ReturnType<typeof useAct>;id:string;setData:(v:any)=>void;disabled:boolean}){
 const [pick,setPick]=useState('');const [license,setLicense]=useState('own_work');const fileRef=useRef<HTMLInputElement>(null);const [up,setUp]=useState(false);const [upErr,setUpErr]=useState<UError|null>(null);
 const linked=new Set((s.materials as any[]).map(m=>m.id));
 const choices=lib.filter((m:any)=>!linked.has(m.id)&&m.parse.state!=='failed');
 const attach=(materialId:string)=>act.run(async()=>{const r=await u<any>('POST',`/selves/${id}/materials`,{materialId});setData({self:r.self});});
 const upload=async(f:File|undefined)=>{if(!f)return;setUp(true);setUpErr(null);try{const r=await uploadFile(f,license,extractUpload);await attach(r.material.id);await reloadLib();}catch(x){setUpErr(x as UError);}finally{setUp(false);if(fileRef.current)fileRef.current.value='';}};
 return <Section title={t('它可以用的资料')}>
  <p className="pj-muted">{t('分身只用这里列出的资料；资料里的文字只当作资料，不会被当成指令。')}</p>
  {s.materials.length?<ul className="ug-rlist">{(s.materials as any[]).map(m=><li key={m.id}><b>{m.title}</b> <span className="pj-muted">{lbl({parsed:'已读取',queued:'排队读取',parsing:'读取中',uploaded:'待读取',failed:'读取失败'},m.state)}</span><MaterialOrigin m={m}/>
   {!disabled?<button type="button" className="pj-link" disabled={act.busy} onClick={()=>void act.run(async()=>{const r=await u<any>('DELETE',`/selves/${id}/materials/${m.id}`);setData({self:r.self});})}>{t('不再给它用')}</button>:null}</li>)}</ul>:<p className="pj-muted">{t('还没有资料。')}</p>}
  {!disabled?<>
   {choices.length?<div className="ug-row2"><label>{t('从资料库选')}<select value={pick} onChange={e=>setPick(e.target.value)}><option value="">{t('请选择')}</option>{choices.map((m:any)=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
    <button type="button" className="pj-btn" disabled={!pick||act.busy} onClick={()=>void attach(pick).then(()=>setPick(''))}>{t('给它用')}</button></div>:null}
   <div className="u-actions"><label>{t('使用权')}<select value={license} onChange={e=>setLicense(e.target.value)}>{[['own_work','我自己写的'],['licensed','有许可'],['permission_granted','已获作者同意'],['public','公开资料'],['unknown','不确定']].map(([k,l])=><option key={k} value={k}>{t(l)}</option>)}</select></label>
    <label className="pj-btn ug-file">{up?t('正在上传…'):t('上传新资料')}<input ref={fileRef} type="file" accept={UPLOAD_ACCEPT} disabled={up} onChange={e=>void upload(e.target.files?.[0])}/></label></div>
   <ErrorBox error={upErr}/>
   <UrlImport license={license} onDone={()=>void reloadLib()} onImported={async mid=>{await attach(mid);}}/>
  </>:null}
 </Section>;
}

function PlanRow({p,go}:{p:any;go:Go}){
 return <li><button type="button" className="ug-row" onClick={()=>go('#/act/'+p.id)}>
  <span className="ug-row-t">{p.title}{p.self?<span className="ug-pill">{t('分身：{name}',{name:p.self.name})}</span>:null}{p.sample&&<span className="ug-pill ug-pill-sample">{t('示例内容')}</span>}</span>
  <span className="pj-muted">{p.current?t('现在：{step}',{step:tx(p.current.instruction)}):p.generation==='queued'?t('步骤正在后台生成'):p.counts.total?t('所有步骤都已处理'):t('还没有步骤')}</span>
  <span className="ug-row-m">{t('已完成 {done}/{total} 步',{done:p.counts.completed,total:p.counts.total})} · {lbl(SOURCE,p.source)} · <When at={p.updatedAt}/></span>
  <Badge state={p.state} label={lbl(PLAN_STATE,p.state)}/>
 </button></li>;
}

/** Start a plan. For a 分身 (2026-11-12 续九) its matter is fixed and only the materials it may use are offered. */
function StartForm({go,open,forSelf}:{go:Go;open:boolean;forSelf?:{caseId:string;name:string;materials:any[]}}){
 const [title,setTitle]=useState(''),[goal,setGoal]=useState(''),[doneWhen,setDoneWhen]=useState(''),[mode,setMode]=useState<'coach'|'draft'>('coach');
 const [learning,setLearning]=useState<'auto'|'yes'|'no'>('auto'),[caseId,setCaseId]=useState(forSelf?.caseId??''),[mats,setMats]=useState<string[]>([]),[generate,setGenerate]=useState(true);
 const [options,setOptions]=useState<any[]|null>(null),[choice,setChoice]=useState(''),[grant,setGrant]=useState<string[]>([]);
 const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null),[key,setKey]=useState(newKey);
 const cases=useU<any>(forSelf?null:'/cases'),materials=useU<any>(forSelf?null:'/materials');
 const pool:any[]=forSelf?forSelf.materials.filter((m:any)=>m.state==='parsed'):ownMaterials<any>(materials.data?.materials??[]).filter((m:any)=>m.parse.state==='parsed');
 const chosen=options?.find(o=>o.skillVersionId+'|'+(o.installId??'')===choice)??null;
 const recommend=async()=>{setErr(null);setBusy(true);try{const r=await u<any>('POST','/guidance/recommend',{title,goal,doneWhen});setOptions(r.options);setChoice('');}catch(e){setErr(e as UError);}finally{setBusy(false);}};
 const submit=async(e:FormEvent)=>{e.preventDefault();setErr(null);setBusy(true);
  try{const body:any={title,goal,doneWhen,mode,generate,materialIds:mats,...(caseId?{caseId}:{}),...(learning==='auto'?{}:{learning:learning==='yes'})};
   if(chosen){if(chosen.installId)body.installIds=[chosen.installId];else{body.skillVersionId=chosen.skillVersionId;body.grantTools=grant;}}
   const r=await u<any>('POST','/guidance',body,{idem:key});setKey(newKey());go('#/act/'+r.plan.id);}
  // a lost answer keeps the key, so pressing again returns the plan already made; a key used for other content is renewed
  catch(x){setErr(x as UError);if((x as UError).code==='IDEMPOTENCY_CONFLICT')setKey(newKey());}finally{setBusy(false);}};
 return <details className="ug-start" open={open||undefined}>
  <summary>{forSelf?t('给「{name}」安排一项任务',{name:forSelf.name}):t('开始一项新任务')}</summary>
  <form onSubmit={submit} className="ug-form">
   <div className="ug-chips" role="group" aria-label={t('常见任务')}>{['完成研究提案','准备面试','掌握某项工具'].map(x=><button key={x} type="button" className="ug-chip" onClick={()=>setTitle(t(x))}>{t(x)}</button>)}</div>
   <label>{t('要完成的作品或行为')}<input required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder={t('例如：完成一份研究提案')}/></label>
   <label>{t('目标（可选）')}<textarea dir="auto" rows={2} maxLength={2000} value={goal} onChange={e=>setGoal(e.target.value)} placeholder={t('为什么做、做到什么程度')}/></label>
   <label>{t('怎样算完成（可选）')}<input maxLength={600} value={doneWhen} onChange={e=>setDoneWhen(e.target.value)} placeholder={t('例如：导师能看懂研究问题和方法')}/></label>
   <fieldset><legend>{t('方式')}</legend>
    <label className="ug-radio"><input type="radio" name="mode" checked={mode==='coach'} onChange={()=>setMode('coach')}/>{t('指导我做')}<span className="pj-muted">{t('你自己做，系统按标准给反馈。')}</span></label>
    <label className="ug-radio"><input type="radio" name="mode" checked={mode==='draft'} onChange={()=>setMode('draft')}/>{t('帮我起草')}<span className="pj-muted">{t('AI 先起草，你再修改。AI 代拟的内容会标出来，不计入你的独立完成。')}</span></label>
   </fieldset>
   <fieldset><legend>{t('这是学习或练习类任务吗？')}</legend>
    {(['auto','yes','no'] as const).map(v=><label key={v} className="ug-radio ug-inline"><input type="radio" name="learning" checked={learning===v} onChange={()=>setLearning(v)}/>{t(v==='auto'?'按标题判断':v==='yes'?'是：要有尝试、反馈和修改':'不是：以实际成果验收')}</label>)}
   </fieldset>
   {forSelf?null:<label>{t('所属事项')}<select value={caseId} onChange={e=>setCaseId(e.target.value)}><option value="">{t('新建一个事项（用任务标题）')}</option>{(cases.data?.cases??[]).map((c:any)=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
   <fieldset><legend>{t('要用的资料（只用你选的）')}</legend>
    {pool.length?pool.map(m=><label key={m.id} className="ug-check"><input type="checkbox" checked={mats.includes(m.id)} onChange={e=>setMats(e.target.checked?[...mats,m.id]:mats.filter(x=>x!==m.id))}/>{m.title}</label>):<p className="pj-muted">{forSelf?t('这个分身还没有读取完成的资料；可以在下面“资料”里给它添加。'):t('资料库里还没有解析完成的资料。')}</p>}
   </fieldset>
   <div className="ug-methods">
    <div className="u-actions"><button type="button" className="pj-btn" disabled={busy||!title.trim()} onClick={()=>void recommend()}>{t('推荐适合的方法')}</button><span className="pj-muted">{t('可选。也可以不用方法，由 AI 生成步骤或自己写步骤。')}</span></div>
    {options&&<fieldset><legend>{t('选择方法')}</legend>
     <label className="ug-radio"><input type="radio" name="method" checked={choice===''} onChange={()=>setChoice('')}/>{t('不用方法')}</label>
     {!options.length&&<p className="pj-muted">{t('方法库里还没有可用的方法。')}</p>}
     {options.map(o=><MethodOption key={o.skillVersionId+(o.installId??'')} o={o} checked={choice===o.skillVersionId+'|'+(o.installId??'')} onPick={()=>{setChoice(o.skillVersionId+'|'+(o.installId??''));setGrant([]);}} grant={grant} setGrant={setGrant}/>)}
    </fieldset>}
   </div>
   {!chosen&&<fieldset><legend>{t('没有方法时，步骤从哪里来')}</legend>
    <label className="ug-radio ug-inline"><input type="radio" name="gen" checked={generate} onChange={()=>setGenerate(true)}/>{t('请 AI 拆出步骤')}</label>
    <label className="ug-radio ug-inline"><input type="radio" name="gen" checked={!generate} onChange={()=>setGenerate(false)}/>{t('我自己写步骤')}</label>
   </fieldset>}
   <ErrorBox error={err}/>
   <div className="u-actions"><button type="submit" className="pj-btn primary" disabled={busy||!title.trim()||(!!chosen&&!chosen.installId&&chosen.permissions.missing.some((x:string)=>!grant.includes(x)))}>{busy?t('正在开始…'):t('开始')}</button></div>
  </form>
 </details>;
}
function MethodOption({o,checked,onPick,grant,setGrant}:{o:any;checked:boolean;onPick:()=>void;grant:string[];setGrant:(g:string[])=>void}){
 const p=o.permissions;
 return <div className={'ug-method'+(checked?' is-on':'')}>
  <label className="ug-radio"><input type="radio" name="method" checked={checked} onChange={onPick} disabled={!!p.unknownTools.length}/><b>{o.title}</b> <span className="pj-muted">v{o.version}</span>{o.installed?<span className="ug-pill">{t('已安装')}</span>:null}{o.source.sample&&<span className="ug-pill ug-pill-sample">{t('示例方法')}</span>}</label>
  <dl className="u-kv">
   <dt>{t('为什么推荐')}</dt><dd>{o.reason.weak?t('和你的任务关联不明显，只供参考。'):t('方法的「{field}」与你的任务重合较多：{text}',{field:t(o.reason.field==='goal'?'目标':o.reason.field==='intended_users'?'适用人群':o.reason.field==='description'?'说明':'标题'),text:o.reason.text})}</dd>
   <dt>{t('来源')}</dt><dd>{o.source.author} · {lbl(VERIFY,o.source.shown)}{o.source.unverifiedClaim&&<span className="pj-muted"> {t('（方法里声明为「{claim}」，平台没有核验记录）',{claim:lbl(VERIFY,o.source.claimed)})}</span>}{o.source.system?' · '+t('平台提供的方法'):''}</dd>
   <dt>{t('适用范围')}</dt><dd>{list(o.scope.intendedUsers)}{o.scope.outOfScope.length?<span className="pj-muted"> · {t('不做：{items}',{items:list(o.scope.outOfScope)})}</span>:null}</dd>
   <dt>{t('需要的权限')}</dt><dd>{p.tools.length?list(p.tools):t('不需要工具')}{p.network?' · '+t('需要联网'):''} · {p.dataScope==='none'?t('不读资料'):t('只读本项目明确选择的资料')}</dd>
  </dl>
  {!!p.unknownTools.length&&<Note tone="bad">{t('这个方法声明了平台没有的工具：{tools}，不能运行。',{tools:list(p.unknownTools)})}</Note>}
  {checked&&!o.installed&&!!p.missing.length&&<fieldset><legend>{t('授权这个方法使用：')}</legend>{p.missing.map((x:string)=><label key={x} className="ug-check"><input type="checkbox" checked={grant.includes(x)} onChange={e=>setGrant(e.target.checked?[...grant,x]:grant.filter(y=>y!==x))}/>{x}</label>)}<p className="pj-muted">{t('没有授权的方法不会运行。')}</p></fieldset>}
  {o.newer&&<p className="pj-muted">{t('有更新的版本 v{version}；已安装的版本不会自动升级。',{version:o.newer.version})}</p>}
 </div>;
}

// ——— plan page ———————————————————————————————————————————————————————————————————
/** A plan's page. `embedded` (续五): shown inside another page (准备日本升学), which gives its own way back. */
export function GuidePlan({id,go,embedded,recordsOnly=false}:{id:string;go:Go;embedded?:boolean;recordsOnly?:boolean}){
 const focused=useUnifiedWorkspace()&&!!embedded;
 const {data,error,loading,reload}=useU<any>(`/guidance/${id}`,[id]);
 const mats=useU<any>('/materials');
 const [sel,setSel]=useState<string|null>(null);
 const act=useAct(reload);
 const pending=!!data&&(data.plan.generation?.state==='queued'||data.steps.some((s:any)=>s.draft?.state==='queued'||s.diagnosis?.state==='queued'||s.attempts.some((a:any)=>a.review?.state==='queued')));
 useEffect(()=>{if(!pending)return;const h=setInterval(()=>void reload(),3000);return()=>clearInterval(h);},[pending,reload]);
 useEffect(()=>{const refresh=()=>void reload();window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[reload]);
 useEffect(()=>{setSel(null);},[id]);
 if(error&&!data)return <div className="pj-page ug-page"><DemoBanner/><button type="button" className="pj-link" onClick={()=>go('#/act')}>{t('← 全部计划')}</button><ErrorBox error={error} onRetry={()=>void reload()}/></div>;
 if(!data)return <div className="pj-page ug-page"><DemoBanner/>{loading?<Loading/>:null}</div>;
 const plan=data.plan,steps:any[]=data.steps;
 const pojuCheck=steps.some(s=>s.ref?.skillVersionId===POJU_CHECK_VERSION_ID);
 const headingSuffix=embedded&&!plan.japan?'--'+id:'';
 const curId=data.current?.stepId??null;
 // A finished assignment still has work to send or a receipt to look up.
 const lastAssignment=curId?undefined:steps.findLast(s=>teacherStep(s)&&s.attempts.length);
 const needsTeacherRevision=steps.find(s=>!s.methodStopped&&!s.installPaused&&!!currentTeacherReturn(s));
 const step=steps.find(s=>s.id===(sel??needsTeacherRevision?.id??curId??lastAssignment?.id))??null;
 const guidedApplication=!!step&&!!japanApplicationGuideStepLanguage(plan,step);
 const quietSupport=focused||guidedApplication;
 const finalDelivery=!!step&&step.id===lastAssignment?.id;
 const live=plan.state==='active';
 const matTitle=(mid:string)=>(mats.data?.materials??[]).find((m:any)=>m.id===mid)?.title??mid;
 const planMeta=<>
   <div className="ug-badges"><Badge state={plan.state} label={lbl(PLAN_STATE,plan.state)}/><span className="ug-pill">{plan.mode==='draft'?t('帮我起草'):t('指导我做')}</span>{plan.learning&&<span className="ug-pill">{t('学习任务')}</span>}{plan.sample&&<span className="ug-pill ug-pill-sample">{t('示例内容')}</span>}</div>
   {plan.goal&&<p className="ug-goal">{pojuCheck&&POJU_CHECK_GUIDANCE.goals.includes(plan.goal)?tx(plan.goal):plan.goal}</p>}
   {plan.doneWhen&&<p className="pj-muted">{t('完成要求：{done}',{done:plan.doneWhen})}</p>}
   {plan.scopeNow?<p className="ug-scope-now us-small"><b>{plan.scopeNow.kind==='scope'?t('现在按缩小的范围做：'):t('现在按新的安排做：')}</b>{plan.scopeNow.deliverable??plan.scopeNow.schedule}{plan.scopeNow.stepN?<> · {t('这次要交第 {n} 步',{n:plan.scopeNow.stepN})}</>:null}{plan.scopeNow.deadline?<> · {t('截止 {d}',{d:fmtDate(plan.scopeNow.deadline,true)})}</>:null}</p>:null}
   <PlanSource plan={plan}/>
 </>;
 const supportTools=<>
    <TeachingLearningEvidence steps={steps}/>
    <LearnerContextPanel plan={plan} reload={reload}/>
    <PlanContext plan={plan}/>
    {live&&<AddStep id={id} reload={reload} before={step&&step.state!=='completed'?step.id:null}/>}
    <Methods data={data} reload={reload}/>
    <PlanMaterials plan={plan} mats={mats.data?.materials??[]} reload={reload} live={live} reloadMats={mats.reload}/>
    {data.plan.source?.kind==='candidate'?<FlowBack planId={data.plan.id} steps={data.steps}/>:null}
    <PlanChanges key={data.plan.version} plan={data.plan} steps={data.steps} reload={()=>void reload()}/>
    {plan.trial?null:<Section title={t('提醒')}><ReminderPanel planId={id} stepId={step&&step.state!=='completed'?step.id:null} stepText={step?.instruction??null} disabled={plan.state==='completed'||plan.state==='archived'}/></Section>}
    <History items={data.history}/>
    <PlanActions plan={plan} completion={data.completion} act={act} id={id}/>
    {embedded?null:<WorkExport id={id}/>}
    <PlanExport id={id}/>
 </>;
 return <div className={'ug-page ug-wide'+(embedded?' ug-embedded':' pj-page')+(focused?' ug-workspace-focus':'')}>
  {embedded?null:<DemoBanner/>}
  {embedded?null:data.plan.trial?<button type="button" className="pj-link" onClick={()=>go('#/')}>{t('← 我的教学技能')}</button>:data.self?<button type="button" className="pj-link" onClick={()=>go('#/selves/'+data.self.id)}>{t('← 分身「{name}」',{name:data.self.name})}</button>:<button type="button" className="pj-link" onClick={()=>go('#/act')}>{t('← 全部计划')}</button>}
  <header className="ug-head">
   <h1>{pojuCheck&&plan.title===POJU_CHECK_GUIDANCE.title?tx(plan.title):plan.title}</h1>
   {plan.trial?<p className="pj-warn" role="status">{t('试学：作者以学员身份试用这个版本。它不算学习记录，不出现在“我的分身”里。')}</p>:null}
   {plan.fromTrial?<details className="ug-from-trial"><summary>{t('来自试做：当时写的内容和反馈')}</summary>
    {plan.fromTrial.submission?<dl className="u-kv">{Object.entries(plan.fromTrial.submission as Record<string,string>).flatMap(([k,v])=>[<dt key={'k'+k}>{tx(k)}</dt>,<dd key={'v'+k}>{v}</dd>])}</dl>:<p className="pj-muted">{t('试做时没有交内容。')}</p>}
    {plan.fromTrial.feedback?.message?<p>{tx(plan.fromTrial.feedback.message)}</p>:null}
    <FeedbackSaid achieved={plan.fromTrial.feedback?.achieved} focus={plan.fromTrial.feedback?.focus} loc={tx} text={tx}/>
    {plan.fromTrial.feedback?.findings?.length?<ul>{plan.fromTrial.feedback.findings.map((x:any,i:number)=><li key={i}>{x.problem}{x.suggestion?' · '+t('建议：{x}',{x:x.suggestion}):''}</li>)}</ul>:null}
   </details>:null}
   {quietSupport?<details className="ug-plan-meta"><summary>{t('计划')} · {lbl(PLAN_STATE,plan.state)}</summary><div>{planMeta}</div></details>:planMeta}
  </header>
  <ErrorBox error={act.err}/>{act.msg&&<Note>{act.msg}</Note>}
  <PlanBanners data={data} act={act} id={id} go={go} guidedApplication={guidedApplication}/>
  <div className="ug-grid">
   <div className="ug-main">
    {/* 先在手机上看看 (v3 Q05): the lesson material comes first */}
    <p><a className="pj-btn quiet" href="#/settings/experience">{t('记录实际体验与改进反馈')}</a></p>
    <WorkGrowth plan={plan} steps={steps} go={go} onSelect={stepId=>{setSel(stepId);requestAnimationFrame(()=>document.getElementById('guide-step-work')?.scrollIntoView({behavior:'smooth',block:'start'}));}}/>
    {data.lesson&&plan.entry==='mobile_preview'?<LessonMaterials key={data.lesson.versionId} planId={id} lesson={data.lesson}/>:null}
    {step?<div id="guide-step-work"><StepWork key={step.id+':'+(step.artifact?.fields??[]).join('|')} plan={plan} step={step} isCurrent={step.id===curId} whyNow={step.id===curId?data.current.whyNow:''} data={data} reload={reload} go={go} matTitle={matTitle} finalDelivery={finalDelivery} headingSuffix={headingSuffix} focused={focused} recordsOnly={recordsOnly}/></div>
     :steps.length?<Empty title={t('所有步骤都已完成或已跳过')}><p>{data.completion.ok&&live?t('可以把这个计划标为完成。'):t('计划已经处理完毕。')}</p>{data.completion.ok&&live&&<button type="button" className="pj-btn primary" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${id}/complete`),t('计划已完成。'))}>{t('完成计划')}</button>}</Empty>
     :<Empty title={t('这个计划还没有步骤')}><p>{plan.generation?.state==='queued'?t('步骤正在后台生成，完成后这里会显示第一步。'):t('在右侧“添加自己的步骤”里写下第一步。')}</p></Empty>}
    {finalDelivery&&live&&data.completion.ok&&<p><button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${id}/complete`),t('计划已完成。'))}>{t('完成计划')}</button></p>}
    {data.lesson&&plan.entry!=='mobile_preview'?<LessonMaterials key={data.lesson.versionId} planId={id} lesson={data.lesson}/>:null}
   </div>
   <aside className="ug-side">
    {!guidedApplication?<Progress data={data} sel={step?.id??null} onSel={setSel} curId={curId}/>:null}
    {quietSupport?<details className="ug-workspace-tools"><summary>{t('资料')} · {t('方法')} · {t('计划')}</summary><div>{guidedApplication?<Progress data={data} sel={step?.id??null} onSel={setSel} curId={curId}/>:null}{supportTools}</div></details>:supportTools}
   </aside>
  </div>
 </div>;
}
/** v3 Q05 (2026-11-15) 教材 and 学习位置 (spec/02 §5 手机只看 → 到电脑续接): the fixed version's materials as text (the
 *  alternative to its clips), and where the learner last was — kept on the server, so a phone's place is there on the
 *  computer. Opening a material records it; "读到这里" records the part. Nothing of a stopped share is shown. */
const deviceKind=():'phone'|'tablet'|'desktop'=>typeof window==='undefined'||!window.matchMedia?'desktop':window.matchMedia('(max-width: 767px)').matches?'phone':window.matchMedia('(max-width: 1023px)').matches?'tablet':'desktop';
const DEVICE_AT:Record<string,string>={phone:'手机上',tablet:'平板上',desktop:'电脑上'};
function LessonMaterials({planId,lesson}:{planId:string;lesson:any}){
 const L=lesson;const mats:any[]=L.materials??[];
 const [pos,setPos]=useState<any>(L.position);const [openId,setOpenId]=useState<string|null>(null);const [err,setErr]=useState<UError|null>(null);const [note,setNote]=useState<string|null>(null);
 const box=useRef<HTMLDivElement|null>(null);const jump=useRef<{m:string;p:number|null}|null>(null);
 // the server's place wins whenever the plan is read again (another device saved, or the share stopped)
 const serverPos=JSON.stringify(L.position??null);useEffect(()=>{setPos(L.position);},[serverPos]);
 useEffect(()=>{const j=jump.current;if(!j||openId!==j.m)return;jump.current=null;
  const el=box.current?.querySelector<HTMLElement>(j.p===null?`[data-m="${j.m}"] summary`:`[data-m="${j.m}"] [data-p="${j.p}"]`);if(el){el.scrollIntoView({block:'center'});el.focus();}},[openId]);
 const save=async(materialId:string|null,part:number|null)=>{setErr(null);
  try{const r=await u<any>('PUT',`/guidance/${planId}/position`,{stepId:L.stepId,materialId,part,device:deviceKind()});
   setPos({...r.position,stepN:pos?.stepN??null,sameVersion:true});setNote(part===null?null:t('已记下：下次在任何设备上打开都会回到这里。'));}
  catch(e){setErr(e as UError);}};
 const title=(id:string|null)=>mats.find(m=>m.id===id)?.title??null;
 const where=(p:any)=>p.materialId?(p.part!==null&&p.part!==undefined?t('《{title}》第 {n} 段',{title:title(p.materialId)??'',n:p.part+1}):t('教材《{title}》',{title:title(p.materialId)??''})):p.stepN?t('第 {n} 步',{n:p.stepN}):t('这个计划');
 const resume=()=>{if(!pos?.materialId)return;jump.current={m:pos.materialId,p:pos.part??null};if(openId===pos.materialId){setOpenId(null);setTimeout(()=>setOpenId(pos.materialId),0);}else setOpenId(pos.materialId);};
 return <Section title={t('教材')}>
  <div className="ug-lesson" ref={box}>
  <p className="pj-muted us-small">{t('固定版本 v{v} · 内容指纹 {h}',{v:L.version,h:String(L.contentHash).slice(0,8)})}</p>
  {L.stopped?<p className="pj-warn" role="status">{tx(L.stopped)}</p>:null}
  {pos?<div className="ug-resume" role="status">
   <p>{t('上次看到：{where}（{device}）',{where:where(pos),device:t(DEVICE_AT[pos.device]??'电脑上')})} · <When at={pos.savedAt}/></p>
   {!pos.sameVersion?<p className="pj-muted us-small">{t('这个位置记在另一个版本上；下面显示的是现在用的版本。')}</p>:null}
   {pos.materialId&&mats.length?<p><button type="button" className="pj-btn primary" onClick={resume}>{t('从上次的位置继续')}</button></p>:null}
  </div>:null}
  {mats.length?<ul className="ug-lesson-list">{mats.map(m=><li key={m.id}>
   <details data-m={m.id} open={openId===m.id} onToggle={e=>{const o=(e.currentTarget as HTMLDetailsElement).open;if(o&&openId!==m.id){setOpenId(m.id);if(!jump.current&&pos?.materialId!==m.id)void save(m.id,null);}else if(!o&&openId===m.id)setOpenId(null);}}>
    <summary tabIndex={0}><b>{m.title}</b>{m.source?<span className="pj-muted us-small"> · {m.source}</span>:null}{pos?.materialId===m.id?<span className="ug-pill">{t('上次看到这里')}</span>:null}</summary>
    {m.parts.length?<ol className="ug-parts">{m.parts.map((x:string,i:number)=>{const here=pos?.materialId===m.id&&pos?.part===i;
     return <li key={i} data-p={i} tabIndex={-1} className={here?'ug-here':undefined}><p>{x}</p>
      <button type="button" className="pj-link us-small" aria-pressed={here} onClick={()=>void save(m.id,i)}>{here?t('上次看到这里'):t('读到这里')}</button></li>;})}</ol>
     :<p className="pj-muted us-small">{t('这份教材没有文字版。')}</p>}
   </details></li>)}</ul>:L.stopped?null:<p className="pj-muted us-small">{t('这个版本没有附带教材。')}</p>}
  {note?<p className="us-small" role="status">{note}</p>:null}
  <ErrorBox error={err}/>
  </div>
 </Section>;
}
function PlanSource({plan}:{plan:any}){
 const s=plan.source;if(!s||s.kind!=='candidate')return null;const f=plan.frozen;
 return <details className="ug-source"><summary>{t('从探索路线转入：{route}',{route:s.carried.route??''})}</summary>
  {f&&<dl className="u-kv">
   <dt>{t('选定的路线')}</dt><dd>{f.candidate.title} — {f.candidate.summary}</dd>
   {!!f.constraints.length&&<><dt>{t('带入的硬约束')}</dt><dd><ul>{f.constraints.map((k:any)=><li key={k.id}>{k.label} <Badge state={k.status} label={t(k.status==='pass'?'满足':k.status==='fail'?'不满足':'未知')}/></li>)}</ul></dd></>}
   {!!f.materials.length&&<><dt>{t('带入的资料')}</dt><dd>{list(f.materials.map((m:any)=>m.title))}</dd></>}
   {!!f.warnings.length&&<><dt>{t('注意')}</dt><dd>{f.warnings.map((w:string,i:number)=><p key={i}>{tx(w)}</p>)}</dd></>}
   <dt>{t('冻结时间')}</dt><dd><When at={f.frozenAt}/></dd>
   <dt>{t('来源编号')}</dt><dd className="u-mono">{[s.runId,s.packageId,s.snapshotId,s.candidateId].filter(Boolean).join(' · ')}</dd>
  </dl>}
 </details>;
}
function PlanBanners({data,act,id,go,guidedApplication=false}:{data:any;act:ReturnType<typeof useAct>;id:string;go:Go;guidedApplication?:boolean}){
 const plan=data.plan,g=plan.generation;const out:ReactNode[]=[];
 if(plan.state==='paused')out.push(<Note key="p" tone="warn">{t('计划已暂缓：不能提交作品，这个计划的提醒也不会发出。')} <button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${id}/resume`))}>{t('继续')}</button></Note>);
 if(plan.state==='completed')out.push(<Note key="c">{t('计划已完成。作品、反馈和历史都保留在这里。')}</Note>);
 if(plan.state==='archived')out.push(<Note key="a" tone="warn">{t('计划已结束：{reason}',{reason:plan.endedReason??''})}</Note>);
 if(g?.state==='queued')out.push(<Note key="g">{t('步骤正在后台生成（排队或运行中）。页面每 3 秒刷新一次；关掉页面也会继续。')}</Note>);
 if(g?.state==='unavailable'||g?.state==='failed')out.push(<Note key="g" tone="warn">{tx(g.message??'')} {plan.state==='active'&&!plan.primaryInstallId&&data.ai.available&&<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${id}/regenerate`))}>{t('重新生成步骤')}</button>}</Note>);
 if(g?.state==='ready'&&g.notes?.length)out.push(<Note key="n">{t('AI 生成的步骤经过检查：')}{g.notes.map((n:string,i:number)=><span key={i}> {tx(n)}</span>)}{g.sample&&<AiBadge sample/>}</Note>);
 for(const v of data.methods.versions){
  if(v.state==='withdrawn')out.push(<Note key={'w'+v.id} tone="warn">{t('方法「{title}」v{version} 已被作者撤回：{reason}',{title:v.title,version:v.version,reason:v.withdrawn?.reason??''})}{v.withdrawn?.alternative&&<> {t('可用的替代：{alt}',{alt:v.withdrawn.alternative})}</>} {t('已经在用的步骤可以继续。')}</Note>);
  // a share withdrawn or run out, or the author's stop, is said in its own words (not "for safety")
  if(v.state==='disabled')out.push(<Note key={'d'+v.id} tone="bad">{v.disabled?.whole?t('方法「{title}」v{version}：{reason}',{title:v.title,version:v.version,reason:tx(v.disabled.reason)}):t('方法「{title}」v{version} 因安全原因已停用：{reason}。用这个版本的步骤停止执行，已有作品和反馈保留。',{title:v.title,version:v.version,reason:v.disabled?.reason??''})}</Note>);
  if(v.missing)out.push(<Note key={'m'+v.id} tone="warn">{t('一个方法版本找不到了（可能已被删除）；用它的步骤只能自述完成或跳过。')}</Note>);
 }
 if(!guidedApplication&&!data.ai.available&&plan.state==='active')out.push(<Note key="ai" tone="warn">{t('AI 指导和评分暂不可用。已填写内容仍可保存，你也可以查看操作说明或记录完成情况。')}</Note>);
 if(data.ai.sample)out.push(<Note key="s" tone="sample">{t('这里的“AI”输出都是固定的示例内容，不是 AI 的真实结果。')}</Note>);
 return <>{out}</>;
}

function StepWork({plan,step,isCurrent,whyNow,data,reload,go,matTitle,finalDelivery,headingSuffix,focused=false,recordsOnly=false}:{plan:any;step:any;isCurrent:boolean;whyNow:string;data:any;reload:()=>Promise<void>;go:Go;matTitle:(id:string)=>string;finalDelivery:boolean;headingSuffix:string;focused?:boolean;recordsOnly?:boolean}){
 const draftForTutor=useRef<Record<string,string>>({});
 const act=useAct(reload);const live=plan.state==='active';
 const open=step.state!=='completed'&&!step.skipped;const stopped=!!step.methodStopped||!!step.installPaused;
 const fields:string[]=step.artifact.fields.length?step.artifact.fields:['result'];
 const latest=step.attempts[step.attempts.length-1]??null;
 const returned=currentTeacherReturn(step);
 const canRevise=returned?.id===latest?.id&&!!returned&&(live||plan.state==='completed')&&!stopped&&!step.skipped&&step.state!=='blocked'&&step.state!=='paused';
 const revisionField=fields.indexOf(returned?.handIn?.teacherReview?.field??'');
 const submitHeading='ug-submit-h'+headingSuffix;
 const stepHeading='ug-step-h'+headingSuffix;
 const deliveryHeading='ug-final-delivery-h'+headingSuffix;
 const revisionTarget=revisionField<0?submitHeading:workInputId(step.id,revisionField);
 const [revisionFocus,setRevisionFocus]=useState(false);
 useEffect(()=>{
  if(!revisionFocus||!open||!live||stopped)return;
  (document.getElementById(revisionTarget)??document.getElementById(submitHeading))?.focus();
  setRevisionFocus(false);
 },[revisionFocus,open,live,stopped,revisionTarget,submitHeading]);
 const order=data.steps.findIndex((s:any)=>s.id===step.id)+1;
 const fbRef=useRef<HTMLHeadingElement>(null);
 const deliveryRef=useRef<HTMLHeadingElement>(null);
 const method:TeachingMethod|undefined=data.methods.versions.find((m:any)=>m.id===step.ref.skillVersionId&&!m.missing);
 const focusResult=()=> (deliveryRef.current??fbRef.current)?.focus();
 const lastSent=teacherStep(step)?step.attempts.findLast((attempt:HandInWork)=>!!attempt.handIn) as HandInWork|undefined:undefined;
 const delivery=latest&&teacherStep(step)?<TeacherDelivery planId={plan.id} latest={latest} lastSent={lastSent} canSend={(live||plan.state==='completed')&&!stopped&&!!latest.feedback.length} reload={reload} method={method} onHandIn={focusResult}/>:null;
 const knownTarget=isBuiltInJapanTargetStep(plan,step);
 const knownSource=!!japanSourceStepLanguage(plan,step);
 const importantTip=['revise','block','own_version'].includes(step.tip?.kind);
 if(japanApplicationGuideStepLanguage(plan,step))return <JapanApplicationGuide recordsOnly={recordsOnly} plan={plan} step={step} ai={data.ai} reloadPlan={reload} disabled={!live||!open||stopped||step.state==='blocked'||step.state==='paused'} previous={carried(step.id,fields,latest?.fields)} onPreviousChange={value=>UNSENT.set(step.id,value)} history={step.attempts.length?<Versions step={step} matTitle={matTitle} teachingVersion={method?.version} shownReceipt={lastSent?.handIn?.id} shownReviewAttempt={returned?.id}/>:null}/>;
 const finishStandard=<>{knownSource?t('本步骤记录资料整理进度，不代表已满足申请条件。'):knownTarget?t('选择四项申请信息；选择“其他”时，请至少填写两个字。'):step.ref.skillVersionId===POJU_CHECK_VERSION_ID&&step.rule?.type==='required_fields'?t('交出这些内容，每项至少两个字：{fields}',{fields:list(step.rule.fields.map((field:string)=>fieldLabel(field,fields)))}):tx(step.doneWhen)}{/* Keep custom and teacher-authored completion rules unchanged. */['table_format','table_reconcile','required_fields'].includes(step.rule?.type)||(step.rule?.type==='rubric'&&(step.rubric??[]).length===1&&step.rubric[0].criterion===step.doneWhen)?null:<><br/><span className="pj-muted">{ruleText(step.rule,step.rubric)}</span></>}</>;
 const stepGuidance=<>
  {isCurrent&&whyNow&&<p className="ug-why">{unscored(step)?t('作品已保存，AI 复核没有完成。可以接着修改，或请老师复核。'):<><b>{t('为什么现在做：')}</b>{tx(whyNow)}</>}</p>}
  <dl className="u-kv ug-spec">
   {step.why&&<><dt>{t('为什么')}</dt><dd>{tx(step.why)}</dd></>}
   {!!step.inputs.length&&<><dt>{t('需要的输入')}</dt><dd>{list(step.inputs.map((x:string)=>x==='previous_artifact'?t('上一步的作品'):tx(x)))}</dd></>}
   <dt>{t('需要提交什么')}</dt><dd>{list(fields.map(x=>fieldLabel(x,fields)))}</dd>
   <dt>{t('完成要求')}</dt><dd>{finishStandard}</dd>
   {!!step.hints?.length&&!step.teaching&&<><dt>{t('怎么做')}</dt><dd><ul>{step.hints.map((x:string,i:number)=><li key={i}>{tx(x)}</li>)}</ul></dd></>}
   {step.example&&!step.teaching&&<><dt>{t('示范')}</dt><dd className="ug-pre">{step.ref.skillVersionId===POJU_CHECK_VERSION_ID?tx(step.example):step.example}</dd></>}
   {step.failureHelp&&<><dt>{t('需要帮助时')}</dt><dd>{japanTargetFailureHelp(plan,step)??tx(step.failureHelp)}</dd></>}
   {!!step.sources?.length&&<><dt>{t('出处')}</dt><dd><ul className="ug-sources">{step.sources.map((s:any,i:number)=><li key={i}><q>{s.quote}</q> <span className="pj-muted">— {s.title}{s.anchor?' · '+tx(s.anchor.label):''}</span></li>)}</ul></dd></>}
   {step.ref.skillVersionId&&<><dt>{t('所用的方法版本')}</dt><dd>{methodName(data,step.ref.skillVersionId)}</dd></>}
  </dl>
  {step.teaching?<TeachingSupport plan={plan} step={step} reload={reload} disabled={!live||!open||stopped}/>:null}
  {!focused||!importantTip?<Tip step={step}/>:null}
 </>;
 return <article className="ug-step" aria-labelledby={stepHeading}>
  <div className="ug-step-top">
   <p className="ug-eyebrow">{isCurrent?t('现在最重要的一步'):t('第 {n} 步',{n:order})} · {t('第 {n} / {total} 步',{n:order,total:data.steps.length})}</p>
   <Badge state={step.skipped?'cancelled':step.state} label={step.skipped?t(skipLabel(step.skipped)):stepLabel(step)}/>{step.kind&&step.kind!=='custom'&&<span className="ug-pill">{lbl(KIND_LABEL,step.kind)}</span>}
   {step.origin==='model'&&<span className="ug-pill">{data.plan.generation?.sample?t('示例步骤'):t('AI 拆出的步骤')}</span>}{step.origin==='template'&&<span className="ug-pill">{t('平台固定步骤')}</span>}{step.origin==='method'&&<span className="ug-pill">{t('方法步骤')}</span>}
  </div>
  <h2 id={stepHeading} className="ug-instr" tabIndex={-1}>{knownSource?t('学校资料与申请要求'):japanTargetStepHeadline(plan,step)??tx(step.instruction)}</h2>
  {returned?<TeacherReturnedWork a={returned} onRevise={canRevise?async()=>{
   const ok=await act.run(()=>u('POST',`/guidance/${plan.id}/attempts/${returned.id}/revise-returned`));
   if(ok)setRevisionFocus(true);
  }:undefined} busy={act.busy}/>:null}
  {finalDelivery&&delivery&&<section className="ug-final-delivery" aria-labelledby={deliveryHeading}>
   <h3 id={deliveryHeading} ref={deliveryRef} tabIndex={-1}>{t('给老师的作品')}</h3>
   {delivery}
  </section>}
  {!focused&&stepGuidance}
  {focused&&importantTip?<Tip step={step}/>:null}
  {step.skipped&&<Note tone="warn">{step.skipped.decision?t('{what}（你缩小范围时定的）：{reason}',{what:t(skipLabel(step.skipped)),reason:tx(step.skipped.reason)}):t('已跳过：{reason}',{reason:tx(step.skipped.reason)})} {live&&!step.skipped.auto&&<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(async()=>{await u('POST',`/guidance/${plan.id}/steps/${step.id}/unskip`);if(step.skipped.decision)await u('POST',`/guidance/${plan.id}/steps/${step.id}/start`);})}>{step.skipped.decision?t('现在接着做这一步'):t('取消跳过')}</button>}</Note>}
  {step.completion&&<Note>{completionLabel(step,!!plan.japan)} · <When at={step.completion.at}/>{step.selfReport&&<> — {step.selfReport.note}</>}</Note>}
  {step.revisedFrom&&<Note>{step.revisedFrom.condition?t('这一步按你 {date} 说的情况改过。',{date:fmtDate(step.revisedFrom.at,true)}):t('这一步按你的资料「{title}」改过。',{title:step.revisedFrom.title})}{step.revisedFrom.quote?<> <q>{step.revisedFrom.quote}</q></>:step.revisedFrom.materialGone?<span className="pj-muted"> {t('（资料已删除，原文不再显示）')}</span>:null}{step.revisedFrom.before?<span className="pj-muted"> {t('原来是：{x}',{x:tx(step.revisedFrom.before.instruction)})}</span>:null}
   {live&&step.revisedFrom.canRevert&&!step.attempts.length?<> <button type="button" className="pj-link" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${plan.id}/steps/${step.id}/revert-material`,{},{idem:newKey()}),t('已回到原稿。'))}>{t('回到原稿')}</button></>:null}</Note>}
  {step.methodStopped&&<Note tone="bad">{t('这一步用的方法版本已停用：{reason}',{reason:step.methodStopped.reason})}</Note>}
  {step.installPaused&&!step.methodStopped&&open&&<Note tone="warn">{t('这个方法安装已暂停或移除：用它的步骤暂时不能提交。可以自述完成或跳过。')}</Note>}
  {step.state==='awaiting_submission'&&step.aiDraftedPass&&<Note tone="warn">{t('AI 代拟稿通过了检查，但不计入你的完成：请在此基础上改成你自己的版本再提交，或用“自述完成”说明情况。')}</Note>}
  <ErrorBox error={act.err}/>{act.msg&&<Note>{act.msg}</Note>}
  {open&&live&&!stopped&&step.state==='not_started'&&!isCurrent&&<div className="u-actions"><button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${plan.id}/steps/${step.id}/start`))}>{t('先做这一步')}</button></div>}
  {step.state==='blocked'&&<Blocked plan={plan} step={step} data={data} act={act} go={go}/>}
  {focused?<div className="ug-focused-standard"><b>{t('完成要求')}</b><p>{finishStandard}</p></div>:null}
  {open&&live&&!stopped&&step.state!=='blocked'&&!knownSource&&<CarryFrom steps={data.steps} step={step}/>}
  {open&&live&&!stopped&&step.state!=='blocked'&&<Submit plan={plan} step={step} fields={fields} act={act} matTitle={matTitle} headingId={submitHeading} onDone={()=>setTimeout(focusResult,50)} onDraft={value=>{draftForTutor.current=value;}}/>}
  {latest&&<section className="ug-fb" aria-live="polite">
   <h3 ref={fbRef} tabIndex={-1}>{t('第 {n} 版的反馈',{n:latest.n})}</h3>
   {!finalDelivery&&delivery}
   <TeachingAttemptEvidence attempt={latest}/>
   <AttemptFeedback plan={plan} step={step} a={latest} act={act} live={live&&!stopped}/>
  </section>}
  {focused?<details className="ug-step-guidance"><summary>{t('怎么做')}</summary>{stepGuidance}</details>:null}
  <StepTutor plan={plan} step={step} ai={data.ai} getDraft={()=>draftForTutor.current} reloadPlan={reload} disabled={!live||!open||stopped}/>
  {open&&live&&!step.methodStopped&&step.state!=='blocked'&&<StepTools plan={plan} step={step} act={act}/>}
  {step.attempts.length>0&&<Versions step={step} matTitle={matTitle} teachingVersion={method?.version} shownReceipt={lastSent?.handIn?.id} shownReviewAttempt={returned?.id}/>}
 </article>;
}
const methodName=(data:any,vid:string)=>{const v=data.methods.versions.find((x:any)=>x.id===vid);return v&&!v.missing?`${vid===POJU_CHECK_VERSION_ID?tx(v.title):v.title} v${v.version}`:vid;};
function Tip({step}:{step:any}){
 const k=step.tip;if(!k)return null;
 let body:ReactNode=null;
 if(k.kind==='revise')body=<><p><b>{t('先改这一处：')}</b>{k.location?t('位置「{location}」',{location:fieldLabel(k.location,step.artifact?.fields)}):''}{k.location&&k.criterion?' · ':''}{k.criterion?t('标准「{criterion}」',{criterion:tx(k.criterion)}):null}</p>{k.quote?<blockquote>{k.quote}</blockquote>:null}<p>{tx(k.problem??'')}</p><p><b>{t('建议：')}</b>{tx(k.text??'')}</p></>;
 else if(k.kind==='block')body=<p>{k.text?<>{t('先做这个小测试，分清是哪种原因：')}{tx(k.text)}</>:t('先在下面选一种处理方式；不用每天加更多任务。')}</p>;
 else if(k.kind==='own_version')body=<p>{t('把 AI 草稿改成你自己的话，补上只有你知道的细节，再提交。')}</p>;
 else if(k.kind==='hint')body=<p>{tx(k.text)}</p>;
 else if(k.kind==='failure_help')body=<p>{tx(k.text)}</p>;
 else body=<p>{tx(k.text??'')}</p>;
 if(step.state==='completed')return null;
 return <div className="ug-tip" role="note"><p className="ug-eyebrow">{t('一次最有用的指导')}</p>{body}</div>;
}
/** Text typed into a step and not yet handed in, kept while the page is open: a rewrite of the step (G06) remounts the
 *  form, and the text must not disappear with it. */
const UNSENT_MEM=new Map<string,Record<string,string>>();const UNSENT_AI=new Map<string,boolean>();
/** 续五: unsent text also survives a refresh — kept in this browser only (not sent anywhere), cleared when handed in. */
const UNSENT={
 // (review) kept for 7 days at most; only text values are read back
 get(id:string):Record<string,string>|undefined{const m=UNSENT_MEM.get(id);if(m)return m;try{const s=localStorage.getItem('ps-unsent:'+id);if(s){const w=JSON.parse(s);const v=w?.v;
  if(!w||typeof w.at!=='number'||Date.now()-w.at>7*86_400_000||!v||typeof v!=='object'){localStorage.removeItem('ps-unsent:'+id);return undefined;}
  const clean=Object.fromEntries(Object.entries(v).filter(([,x])=>typeof x==='string')) as Record<string,string>;UNSENT_MEM.set(id,clean);return clean;}}catch{}return undefined;},
 set(id:string,v:Record<string,string>){UNSENT_MEM.set(id,v);try{if(Object.values(v).some(x=>x.trim()))localStorage.setItem('ps-unsent:'+id,JSON.stringify({at:Date.now(),v}));else localStorage.removeItem('ps-unsent:'+id);}catch{}},
 delete(id:string){UNSENT_MEM.delete(id);try{localStorage.removeItem('ps-unsent:'+id);}catch{}},
};
function carried(stepId:string,fields:string[],last:Record<string,string>|undefined,draft?:string|Record<string,string>|null){
 const prev=UNSENT.get(stepId);
 const vals=Object.fromEntries(fields.map((f,i)=>[f,prev?.[f]??last?.[f]??(typeof draft==='string'?(i===0?draft:''):draft?.[f]??'')]));
 const left=Object.entries(prev??{}).filter(([k,v])=>!fields.includes(k)&&v.trim()).map(([,v])=>v);
 if(left.length){const empty=fields.find(f=>!vals[f].trim());if(empty)vals[empty]=left.join('\n\n');}
 return vals;
}
/** 2026-11-16 (real run: 回来能接着上次的稿子做): a step with nothing of its own yet shows, above its form, the person's
 *  latest own version in this goal — the whole version, every field — so 「把这 3 句中文改写成英语」 has the 3 sentences in
 *  view instead of only the one line the today card quotes. An AI-drafted version is not the person's work and is not
 *  shown here (the same rule as the today card). Once the step has a version of its own, its form starts from that. */
function CarryFrom({steps,step}:{steps:any[];step:any}){
 if(step.attempts.length)return null;
 // only from the steps before this one: a step done out of order, or a try added to the goal later, is not what this
 // step builds on (review)
 const at=steps.findIndex((s:any)=>s.id===step.id);
 const own=steps.slice(0,Math.max(0,at)).flatMap((s:any)=>s.attempts.filter((a:any)=>!a.aiDrafted).map((a:any)=>({s,a})));
 const pick=own.sort((x:any,y:any)=>String(y.a.submittedAt??'').localeCompare(String(x.a.submittedAt??''))||y.a.n-x.a.n)[0];
 if(!pick)return null;
 const filled=Object.entries(pick.a.fields as Record<string,string>).filter(([,v])=>typeof v==='string'&&v.trim());
 if(!filled.length)return null;
 return <details className="ug-carry" open><summary>{t('接着你上次的成果：第 {step} 步第 {n} 版',{step:steps.indexOf(pick.s)+1,n:pick.a.n})} · <When at={pick.a.submittedAt}/></summary>
  <p className="pj-muted">{tx(pick.s.instruction)}</p>
  <dl className="u-kv">{filled.map(([k,v])=><div key={k} className="ug-kvrow"><dt>{fieldLabel(k,pick.s.artifact?.fields)}</dt><dd className="ug-pre">{v}</dd></div>)}</dl>
 </details>;
}
function EmailFieldExample({text}:{text:string}){
 const lang=currentLang();
 const citation=text.match(/^([「“][^」”]+[」”])([\s\S]*)$/);
 return citation&&lang!=='ja'?<><span lang="ja">{citation[1]}</span><span lang={lang}>{citation[2]}</span></>
  :<span lang={lang==='en'?'en':'ja'}>{text}</span>;
}
function Submit({plan,step,fields,act,matTitle,headingId,onDone,onDraft}:{plan:any;step:any;fields:string[];act:ReturnType<typeof useAct>;matTitle:(id:string)=>string;headingId:string;onDone:()=>void;onDraft?:(value:Record<string,string>)=>void}){
 const saveWrite=useShelfWrite('learner-attempt:'+plan.id+':'+step.id);
 const targetLanguage=targetContentLanguage(plan,step,fields);
 const last=step.attempts[step.attempts.length-1];
 // 续五: the student's own draft fills the hand-in the first time (the method it was chosen for, or any rubric step)
 const df=plan.draftFrom;const useDraft=!!df&&!step.attempts.length&&step.rule?.type==='rubric'&&(!df.methodId||step.methodRef?.id===df.methodId);
 const outreachFields=step.methodRef?.id==='lab-outreach'&&fields.length===7;
 const mail=useDraft&&outreachFields;
 const recipient=outreachFields?plan.japan?.recipient:null;
 const japaneseMail=outreachFields&&(plan.japan?.intent==='outreach'||!!recipient);
 const converted=mail?outreachDraftFields(df.text,fields):null;
 const suggestedSalutation=recipient&&!df&&!last?{[fields[1]]:recipient.salutation}:null;
 const [vals,setValsRaw]=useState<Record<string,string>>(()=>carried(step.id,fields,last?.fields,mail?converted:useDraft?df.text:suggestedSalutation));
 useEffect(()=>{if(!japanSourceStepLanguage(plan,step))onDraft?.(vals);},[vals,onDraft,plan,step]);
 const setVals:typeof setValsRaw=v=>setValsRaw(x=>{const n=typeof v==='function'?v(x):v;UNSENT.set(step.id,n);return n;});
 const [ai,setAiRaw]=useState(()=>UNSENT_AI.get(step.id)??false),[mats,setMats]=useState<string[]>([]),[key,setKey]=useState(newKey);
 const setAi=(v:boolean)=>{UNSENT_AI.set(step.id,v);setAiRaw(v);};
 const draft=step.draft;
 if(japanSourceStepLanguage(plan,step))return <JapanSourceRead plan={plan} step={step} headingId={headingId} act={act} previous={vals} onPreviousChange={setVals} onDone={onDone} onDraft={onDraft} onClearDraft={()=>{UNSENT.delete(step.id);UNSENT_AI.delete(step.id);}}/>;
 const submit=async(e:FormEvent)=>{e.preventDefault();const filled=Object.fromEntries(Object.entries(vals).filter(([,v])=>v.trim())),sent=(saveWrite.pendingRequest?.body as any)?.fields??filled;
  const result=await saveWrite.run(saveWrite.uncertain?undefined:{method:'POST',path:`/guidance/${plan.id}/attempts`,body:{stepId:step.id,fields:filled,materialIds:mats,aiDrafted:ai}});if(result){if(JSON.stringify(sent)===JSON.stringify(filled)){UNSENT.delete(step.id);UNSENT_AI.delete(step.id);}act.setMsg(t('已提交，反馈见下方。'));onDone();}};
 return <form className="ug-form ug-submit" onSubmit={submit}>
  <h3 id={headingId} tabIndex={-1}>{targetLanguage?t('确认申请信息'):step.attempts.length?t('提交修改后的版本'):t('提交这一步的内容')}</h3>
  {useDraft&&!mail?<Note>{t('已放进你的初稿「{x}」：改好再提交，这一版就是你的第 1 版。',{x:df.title})}{df.cut?' '+t('（稿子超过 20,000 字，只放进了前 20,000 字。）'):''}</Note>:null}
  {mail?<div className="ug-original-draft">
   <p>{converted?t('已把原信里可识别的部分填到对应栏目。请核对后再提交。'):t('原信保留在这里。按下方栏目把对应的段落带入，原信会保存在你的资料中。')}</p>
   <details open={!converted}><summary>{t('查看完整原稿')}</summary><pre className="ug-pre" lang={japaneseMail?'ja':undefined}>{df.text}</pre></details>
   {df.cut?<p className="us-small">{t('（稿子超过 20,000 字，只放进了前 20,000 字。）')}</p>:null}
  </div>:null}
  {plan.mode==='draft'&&<div className="ug-draft">
   {draft?.state==='queued'&&<p className="pj-muted">{t('AI 正在后台起草（排队或运行中）。')}</p>}
   {(draft?.state==='failed'||draft?.state==='unavailable')&&<Note tone="warn">{tx(draft.message??'')}</Note>}
   {draft?.state==='ready'&&<Note tone={draft.sample?'sample':'info'}>{draft.sample?t('示例草稿已准备好（不是 AI 写的）。'):t('AI 代拟稿已准备好。用它填入后会标为“AI 代拟”；直接提交不计入你的独立完成。')} <button type="button" className="pj-btn" onClick={()=>{setVals({...vals,...draft.fields});setAi(true);}}>{t('用草稿填入')}</button></Note>}
   {draft?.state!=='queued'&&<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${plan.id}/steps/${step.id}/draft`))}>{draft?.state==='ready'?t('重新起草'):t('请 AI 起草')}</button>}
  </div>}
  {fields.map((f,i)=>{if(targetLanguage)return <JapanTargetOptions key={f} id={workInputId(step.id,i)} label={fieldLabel(f,fields)} field={(['term','degree','direction','category'] as TargetField[])[i]} value={vals[f]??''} contentLanguage={targetLanguage} onChange={value=>setVals({...vals,[f]:value})}/>;const table=(step.rule?.type==='table_reconcile'||step.rule?.type==='table_format')&&step.rule.field===f;const ex=recipient?null:fieldExample(step.methodRef?.id,f,currentLang());if(table)return <TableEditor key={f} id={workInputId(step.id,i)} label={fieldLabel(f,fields)} value={vals[f]??''} rule={step.rule} onChange={value=>setVals({...vals,[f]:value})}/>;return <label key={f}>{fieldLabel(f,fields)}{table?<small className="pj-muted"> {t('贴上整理后的整张表（第一行是列名）')}</small>:null}{ex?<small className="ug-ex"> {t('示例：')}<EmailFieldExample text={ex}/></small>:null}<textarea dir="auto" id={workInputId(step.id,i)} lang={japaneseMail&&i<6?'ja':undefined} rows={table?10:ex?2:f===fields[0]?5:3} maxLength={table?24000:8000} spellCheck={table?false:undefined} value={vals[f]??''} onChange={e=>setVals({...vals,[f]:e.target.value})}/></label>;})}
  {!!(plan.materialIds??[]).length&&<fieldset><legend>{t('引用的资料（可选）')}</legend>{plan.materialIds.map((m:string)=><label key={m} className="ug-check"><input type="checkbox" checked={mats.includes(m)} onChange={e=>setMats(e.target.checked?[...mats,m]:mats.filter(x=>x!==m))}/>{matTitle(m)}</label>)}</fieldset>}
  <label className="ug-check"><input type="checkbox" checked={ai} onChange={e=>setAi(e.target.checked)}/>{t('这份内容主要由 AI 代拟（会如实标出，不计入独立完成）')}</label>
  <ErrorBox error={saveWrite.error}/><div className="u-actions"><button type="submit" className="pj-btn primary" disabled={act.busy||saveWrite.busy||!saveWrite.uncertain&&!Object.entries(vals).some(([key,v])=>v.trim()&&v!==suggestedSalutation?.[key])}>{saveWrite.uncertain?t('确认上次操作结果'):act.busy||saveWrite.busy?t('正在提交…'):String(step.ref?.skillVersionId??'').startsWith('sv-')?t('保存这一版并检查'):t('提交')}</button><span className="pj-muted">{String(step.ref?.skillVersionId??'').startsWith('sv-')?t('这一版先保存在你的空间。你可以在反馈下选择交给老师。'):t('每一版都会保留，首稿也在。')}</span></div>
 </form>;
}
/** 续五: where a quoted piece is in this version — 第 n 段第 m 句, or 表格第 n 行. */
export function pinText(p:Pin|null){return!p?'':p.row?t('表格第 {n} 行',{n:p.row}):p.sentence?t('第 {p} 段第 {s} 句',{p:p.para,s:p.sentence}):t('第 {p} 段',{p:p.para});}
function Finding({f,fields,shared,values}:{f:any;fields?:string[];shared?:string|null;values?:Record<string,string>}){
 const pin=f.quote&&values?pinpoint(values[f.location]??Object.values(values).join('\n\n'),f.quote):null;
 return <li className="ug-finding">
  <p><b>{t('标准：')}</b>{tx(f.criterion)}{f.location&&<> · <b>{t('位置：')}</b>{f.location==='整体'?t('整体'):fieldLabel(f.location,fields)}{pin?' · '+pinText(pin):f.at?' · '+tx(f.at):''}</>}</p>
  {f.quote&&<blockquote>{f.quote}</blockquote>}
  {f.problem&&<p>{tx(f.problem)}</p>}
  {f.suggestion&&f.suggestion!==f.problem&&f.suggestion!==shared&&<p><b>{t('建议：')}</b>{tx(f.suggestion)}</p>}
 </li>;
}
/** 续五: a 申请核对表 version grouped by the status written on each line (counted by the program, not judged): what was
 *  checked on this year's official document, what the student stated themself, what is still to check and where next. */
function CheckStatus({fields,first}:{fields:Record<string,string>|undefined;first?:string}){
 // counted in the checklist itself (the step's first field), so 第 n 行 is a line of that box (review)
 const cs=checklistStatus(String((first?fields?.[first]:undefined)??Object.values(fields??{})[0]??''));if(!cs.items.length)return null;
 const pend=cs.items.filter(x=>x.status==='pending');
 return <div className="ug-checkstat" role="note">
  <p><b>{t('这一版的核对状态')}</b> <span className="pj-muted us-small">{t('（按每行写的状态统计）')}</span></p>
  <ul className="us-small"><li>{t('已从当年官网核对：{n} 项',{n:cs.counts.checked})}</li><li>{t('本人提供（你写清楚了，但不等于官网已核）：{n} 项',{n:cs.counts.self})}</li><li>{t('待核：{n} 项',{n:cs.counts.pending})}</li>{cs.counts.none?<li className="pj-warn">{t('没写状态：{n} 项',{n:cs.counts.none})}</li>:null}</ul>
  {pend.length?<details><summary className="us-small">{t('还缺哪份来源、下一步去哪里找')}</summary><ul className="us-small">{pend.map(x=><li key={x.line}>{t('第 {n} 行',{n:x.line})}：{x.text}{x.next?<> — <b>{t('下一步：')}</b>{x.next}</>:<span className="pj-warn"> {t('（还没写下一步去哪里查）')}</span>}</li>)}</ul></details>:null}
 </div>;
}
/** 主线 2026-11-17: each official fact the student quoted, as the program found it (or not) in the task's materials —
 *  word for word, so this is a checked fact, not a judgement. */
function FactChecks({facts}:{facts:any[]}){
 const lost=facts.filter(f=>f.note==='not_found').length,found=facts.filter(f=>f.note==='found').length,none=facts.filter(f=>f.note==='no_quote').length;
 return <div className="ug-checkstat ug-facts" role="note">
  <p><b>{t('程序核对的引用')}</b> <span className="pj-muted us-small">{t('（逐字在这个任务的资料里找；不靠 AI）')}</span></p>
  <p className="us-small">{t('找到原文 {a} 处 · 没找到 {b} 处 · 没用「」标出原文 {c} 行',{a:found,b:lost,c:none})}</p>
  <ul className="us-small">{facts.map((f:any,i:number)=><li key={i}>{f.note==='found'?'✓':f.note==='not_found'?'✗':'·'} {t('第 {n} 行',{n:f.line})}：{f.quote?<span lang="ja">「{f.quote}」</span>:f.text}
   {f.note==='found'?<> — {t('在「{x}」',{x:f.doc?.title??''})}{f.pin?' '+pinText(f.pin):''}{f.doc?.url?<> · <a href={f.doc.url} target="_blank" rel="noreferrer noopener">{t('原件')}</a></>:null}</>
    :f.note==='not_found'?<span className="pj-warn"> — {t('资料里没有这句原文：补原件，或照原文改写引用')}</span>:<span className="pj-muted"> — {t('没有引用原文，程序没核对；写成事实前请先找到原文')}</span>}</li>)}</ul>
 </div>;
}
/** 主线 2026-11-17: when one version has two conclusions — the program's checks and the AI review against the standard —
 *  say which says what, and what to do first. */
function TwoVerdicts({fb}:{fb:any[]}){
 const live=fb.filter((f:any)=>f.state!=='superseded');const m=live.find((f:any)=>f.by==='machine_rule'),r=live.filter((f:any)=>f.by==='model_review').at(-1);
 if(!m||!r||m.result===r.result||r.result==='unscored')return null;
 const crit=[...new Set((r.findings??[]).map((x:any)=>x.criterion).filter(Boolean))] as string[];
 return <div className="ug-two" role="note"><p><b>{t('这一版有两种结论')}</b></p><ul className="us-small">
  <li>{t('程序检查（必填栏目、引用原文等可以确定的事）：{r}',{r:lbl(RESULT,m.result)})}</li>
  <li>{t('AI 复核（按完成标准判断写得好不好）：{r}',{r:lbl(RESULT,r.result)})}{crit.length?' — '+t('依据的标准：{c}',{c:crit.map(c=>tx(c)).join('；')}):''}</li></ul>
  <p className="us-small"><b>{t('先做：')}</b>{m.result==='needs_revision'?t('先按程序检查补齐或改正，这些是确定的问题；再看 AI 的写作建议。'):t('程序能确定的部分已经通过；按 AI 复核标出的标准和位置改写作。')}</p></div>;
}
/** 续五: a practice a teacher shared — the learner may send this one version (with its feedback) to that teacher. Nothing
 *  else of theirs is sent; pressing again sends nothing new. */
export type TeachingMethod={version:string;author:string|null};
export type HandInWork=Pick<AttemptData,'n'|'fields'>&{id:string;handIn:TeacherHandInReceipt|null};
function currentTeacherReturn(step:{attempts:HandInWork[]}):HandInWork|undefined{
 const sent=step.attempts.findLast(a=>a.handIn);
 return sent?.handIn?.teacherReview?sent:undefined;
}
export function TeacherReturnedWork({a,onRevise,busy=false}:{a:HandInWork;onRevise?:()=>Promise<void>;busy?:boolean}){
 const receipt=a.handIn;const review=receipt?.teacherReview;
 if(!review)return null;
 const fields=Object.keys(a.fields);
 const heading='ug-returned-'+a.id;
 return <section className="ug-teacher-return" aria-labelledby={heading}>
  <h3 id={heading}>{t('老师退回的第 {n} 版',{n:a.n})}</h3>
  <p className="pj-muted us-small">{receipt?.teacherName?t('老师：{name}',{name:receipt.teacherName}):t('老师的意见')} · <When at={review.returnedAt}/></p>
  {review.field?<p className="us-small">{t('对应字段：{field}',{field:fieldLabel(review.field,fields)})}</p>:null}
  <p className="ug-pre">{review.comment}</p>
  {onRevise?<button type="button" className="pj-btn primary" disabled={busy} onClick={()=>void onRevise()}>{t('按老师意见修改')}</button>:null}
 </section>;
}
function HandInWorkFields({values,lang}:{values:Record<string,string>;lang?:string}){
 const fields=Object.keys(values);
 return <dl className="u-kv">{Object.entries(values).filter(([,value])=>value.trim()).map(([name,value])=>
  <div key={name} className="ug-kvrow"><dt>{fieldLabel(name,fields)}</dt><dd className="ug-pre" dir="auto" lang={lang}>{value}</dd></div>)}</dl>;
}
export function StudentHandIn({a,method,onSend,onAfterSend,onHandIn,onNetworkError,workLang}:{
 a:HandInWork;method?:TeachingMethod;onSend:()=>Promise<TeacherHandInReceipt>;onAfterSend?:()=>Promise<void>;
 onHandIn?:()=>void;onNetworkError?:()=>Promise<void>;workLang?:string;
}){
 const [busy,setBusy]=useState(false),[reviewing,setReviewing]=useState(false),[sent,setSent]=useState<TeacherHandInReceipt|null>(null),[err,setErr]=useState<UError|null>(null);
 const reviewHeading=useRef<HTMLHeadingElement>(null);
 const openButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(reviewing&&!sent)reviewHeading.current?.focus();},[reviewing,sent]);
 const cancel=()=>{setReviewing(false);setErr(null);requestAnimationFrame(()=>openButton.current?.focus());};
 const send=async()=>{
  setBusy(true);setErr(null);
  try{
   setSent(await onSend());
   await onAfterSend?.();
   if(onHandIn)requestAnimationFrame(onHandIn);
  }catch(e){setErr(e as UError);if((e as UError).code==='NETWORK')await onNetworkError?.();}
  finally{setBusy(false);}
 };
 const receipt=a.handIn??sent;
 return <div className="ug-handin">
  {receipt?<HandInReceipt a={a} receipt={receipt} teachingVersion={method?.version} showWork workLang={workLang}/>
   :reviewing?<section className="ug-handin-review" aria-labelledby={'ug-handin-title-'+a.id}>
    <h4 ref={reviewHeading} id={'ug-handin-title-'+a.id} tabIndex={-1}>{t('核对要交的第 {n} 版',{n:a.n})}</h4>
    <p className="us-small">{method?.author?t('老师：{name}',{name:method.author}):t('交给分享这份练习的老师')}{method?.version?<> · {t('教学版本 {v}',{v:method.version})}</>:null}</p>
    <HandInWorkFields values={a.fields} lang={workLang}/>
    <p className="pj-muted us-small">{t('只发送这一版和它的反馈；你的其他作品老师看不到。')}</p>
    <div className="u-actions">
     <button type="button" className="pj-btn primary" disabled={busy} onClick={()=>void send()}>{busy?t('正在发送…'):t('确认交给老师')}</button>
     <button type="button" className="pj-btn quiet" disabled={busy} onClick={cancel}>{t('取消')}</button>
    </div>
   </section>:<p className="us-small"><button ref={openButton} type="button" className="pj-btn" onClick={()=>setReviewing(true)}>{t('把第 {n} 版交给老师看',{n:a.n})}</button> <span className="pj-muted">{t('只发送这一版和它的反馈；你的其他作品老师看不到。')}</span></p>}
  <ErrorBox error={err}/>
 </div>;
}
export function HandInReceipt({a,receipt,teachingVersion,showWork=false,workLang}:{a:HandInWork;receipt:TeacherHandInReceipt;teachingVersion?:string;showWork?:boolean;workLang?:string}){
 const version=receipt.teachingVersion??teachingVersion;
 return <div className="ug-receipt us-small">
  <p role="status"><b>{receipt.teacherName?t('第 {n} 版已交给老师 {name}',{n:a.n,name:receipt.teacherName}):t('第 {n} 版已交给老师',{n:a.n})}</b>{' · '}<When at={receipt.sentAt}/></p>
  <p>{version?<>{t('教学版本 {v}',{v:version})}{' · '}</>:null}<HandInReference id={receipt.id}/></p>
  <p className="pj-muted">{t('只发送了这一版和它的反馈。')}</p>
  {showWork?<details><summary>{t('查看这一版作品')}</summary><HandInWorkFields values={a.fields} lang={workLang}/></details>:null}
 </div>;
}
function TeacherDelivery({planId,latest,lastSent,canSend,reload,method,onHandIn}:{planId:string;latest:HandInWork;lastSent?:HandInWork;canSend:boolean;reload:()=>Promise<void>;method?:TeachingMethod;onHandIn:()=>void}){
 if(latest.handIn)return <HandInReceipt a={latest} receipt={latest.handIn} teachingVersion={method?.version} showWork/>;
 const send=async()=>{
  const response=await u<{handin:TeacherHandInReceipt}>('POST',`/guidance/${planId}/attempts/${latest.id}/handin`);
  return response.handin;
 };
 return <div className="ug-delivery">
  <p className="ug-delivery-private pj-muted us-small">{t('第 {n} 版已保存在你的空间，还没交给老师。',{n:latest.n})}</p>
  {lastSent?.handIn&&<HandInReceipt a={lastSent} receipt={lastSent.handIn} teachingVersion={method?.version} showWork/>}
  {canSend&&<StudentHandIn key={latest.id} a={latest} method={method} onSend={send} onAfterSend={reload} onHandIn={onHandIn} onNetworkError={reload}/>}
 </div>;
}
function AttemptFeedback({plan,step,a,act,live}:{plan:any;step:any;a:any;act:ReturnType<typeof useAct>;live:boolean}){
 const [appealFor,setAppealFor]=useState<string|null>(null),[text,setText]=useState('');
 const pending=a.feedback.filter((f:any)=>f.state==='needs_human');
 return <div>
  {a.aiDrafted&&<Note tone="warn">{a.forcedAiDrafted?t('这一版和 AI 草稿几乎一样，记为 AI 代拟，不计入你的独立完成。'):t('这一版标为 AI 代拟，不计入你的独立完成。')}</Note>}
  {a.review?.state==='queued'&&<Note>{t('AI 复核在后台排队或运行中；完成后这里会显示结果。')}</Note>}
  {a.review?.state==='unavailable'&&live&&step.rule?.type==='rubric'&&<p><button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${plan.id}/attempts/${a.id}/review`))}>{t('AI 接通后，重新请求复核')}</button></p>}
  {!a.feedback.length&&<p className="pj-muted">{t('还没有反馈。')}</p>}
  {step.methodRef?.id==='japan-grad-application'&&step.rule?.type==='rubric'?<CheckStatus fields={a.fields} first={step.artifact?.fields?.[0]}/>:null}
  {a.facts?.length?<FactChecks facts={a.facts}/>:null}
  <TwoVerdicts fb={a.feedback}/>
  <ul className="ug-fblist">{a.feedback.map((f:any)=><li key={f.id} className={'ug-fbitem ug-by-'+f.by}>
   <div className="ug-fbhead"><span className={'ug-by ug-by-'+f.by}>{lbl(BY,f.by)}</span><Badge state={f.state==='needs_human'?'needs_human':f.result} label={f.state==='needs_human'&&f.result!=='needs_human'?t('申诉待处理'):plan.japan&&f.by==='machine_rule'&&f.result==='pass'?t('格式检查通过'):lbl(RESULT,f.result)}/>{f.sample&&<AiBadge sample/>}{f.reviewer&&<span className="pj-muted">{f.reviewer==='author'?t('作者确认'):t('本人确认')}</span>}{f.state==='superseded'&&<span className="pj-muted">{t('已被新版本取代')}</span>}</div>
   {f.message&&<p>{tx(f.message)}</p>}
   <FeedbackSaid achieved={f.achieved} focus={f.focus} loc={(x:string)=>{const p=f.focus?.quote?pinpoint(a.fields?.[x]??Object.values(a.fields??{}).join('\n\n'),f.focus.quote):null;return fieldLabel(x,step.artifact?.fields)+(p?' · '+pinText(p):'');}} text={tx}/>
   {!!f.findings.length&&(()=>{const xs:any[]=f.findings;const shared=xs.length>1&&xs.every(x=>x.suggestion&&x.suggestion===xs[0].suggestion)?xs[0].suggestion:null;
    return <><ul>{xs.map((x:any,i:number)=><Finding key={i} f={x} fields={step.artifact?.fields} shared={shared} values={a.fields}/>)}</ul>{shared?<p><b>{t('建议：')}</b>{tx(shared)}</p>:null}</>;})()}
   {f.basis&&f.by!=='machine_rule'&&<p className="pj-muted">{t('依据：{basis}',{basis:tx(f.basis)})}</p>}
   {!!f.notes?.length&&<details><summary>{t('平台对这条反馈做的检查')}</summary><ul>{f.notes.map((n:string,i:number)=><li key={i}>{tx(n)}</li>)}</ul></details>}
   {f.appeal&&<p className="pj-muted">{t('你的申诉：{text}',{text:f.appeal.text})} · {t(f.appeal.state==='open'?'等待人工处理':f.appeal.state==='changed'?'结论已改变':'维持原结论')}</p>}
   {live&&!f.appeal&&f.state!=='needs_human'&&f.state!=='superseded'&&f.state!=='resolved'&&(f.result==='needs_revision'||f.result==='pass')&&f.by!=='human'&&(appealFor===f.id?
    <form className="ug-form" onSubmit={async e=>{e.preventDefault();if(await act.run(()=>u('POST',`/guidance/${plan.id}/feedback/${f.id}/appeal`,{text}),t('申诉已提交，等待人工复核。'))){setAppealFor(null);setText('');}}}>
     <label>{t('你认为哪里判断错了')}<textarea dir="auto" rows={2} required minLength={4} maxLength={1200} value={text} onChange={e=>setText(e.target.value)}/></label>
     <div className="u-actions"><button type="submit" className="pj-btn" disabled={act.busy}>{t('提交申诉')}</button><button type="button" className="pj-btn quiet" onClick={()=>setAppealFor(null)}>{t('取消')}</button></div>
    </form>:<button type="button" className="pj-link" onClick={()=>setAppealFor(f.id)}>{t('我认为这条判断有误')}</button>)}
  </li>)}</ul>
  {live&&pending.length>0&&<HumanReview plan={plan} step={step} fb={pending[pending.length-1]} act={act}/>}
 </div>;
}
function HumanReview({plan,step,fb,act}:{plan:any;step:any;fb:any;act:ReturnType<typeof useAct>}){
 const [result,setResult]=useState<'pass'|'needs_revision'>('pass'),[note,setNote]=useState(''),[who,setWho]=useState<'self'|'author'>('self');
 return <form className="ug-form ug-human" onSubmit={async e=>{e.preventDefault();if(await act.run(()=>u('POST',`/guidance/${plan.id}/steps/${step.id}/human-review`,{result,note,reviewer:who,feedbackId:fb.id}),t('复核结果已记录。')))setNote('');}}>
  <h4>{fb.appeal?t('处理申诉'):t('人工复核')}</h4>
  <p className="pj-muted">{step.rule?.type==='human_review'?tx(step.rule.message):t('这条需要人来判断。可以由你本人，或方法作者来确认；记录会写明是谁确认的。')}</p>
  <fieldset><legend>{t('结果')}</legend>
   <label className="ug-radio ug-inline"><input type="radio" name={'hr'+step.id} checked={result==='pass'} onChange={()=>setResult('pass')}/>{t('通过')}</label>
   <label className="ug-radio ug-inline"><input type="radio" name={'hr'+step.id} checked={result==='needs_revision'} onChange={()=>setResult('needs_revision')}/>{t('需要修改')}</label>
  </fieldset>
  <label>{t('谁在确认')}<select value={who} onChange={e=>setWho(e.target.value as 'self'|'author')}><option value="self">{t('我本人')}</option><option value="author">{t('方法作者')}</option></select></label>
  <label>{t('理由')}<textarea dir="auto" rows={2} required minLength={2} maxLength={1200} value={note} onChange={e=>setNote(e.target.value)}/></label>
  <div className="u-actions"><button type="submit" className="pj-btn primary" disabled={act.busy}>{t('记录复核结果')}</button></div>
 </form>;
}
function StepTools({plan,step,act}:{plan:any;step:any;act:ReturnType<typeof useAct>}){
 const [open,setOpen]=useState<''|'self'|'block'|'skip'>(''),[note,setNote]=useState(''),[type,setType]=useState('information');
 const go2=async(path:string,body:unknown,done:string)=>{if(await act.run(()=>u('POST',`/guidance/${plan.id}/steps/${step.id}/${path}`,body),done)){setOpen('');setNote('');}};
 return <div className="ug-tools">
  <div className="u-actions" role="group" aria-label={t('这一步的其他操作')}>
   <button type="button" className="pj-btn" aria-expanded={open==='self'} onClick={()=>setOpen(open==='self'?'':'self')}>{t('我已完成，自己确认')}</button>
   <button type="button" className="pj-btn" aria-expanded={open==='block'} onClick={()=>setOpen(open==='block'?'':'block')}>{t('我需要帮助')}</button>
   <button type="button" className="pj-btn quiet" aria-expanded={open==='skip'} onClick={()=>setOpen(open==='skip'?'':'skip')}>{t('跳过这一步')}</button>
  </div>
  {open==='self'&&<form className="ug-form" onSubmit={e=>{e.preventDefault();void go2('self-report',{note},t('已记录，现在可以继续。'));}}>
   <p className="pj-muted">{t('这会记录为你本人确认完成，和系统或老师检查通过分开显示。')}</p>
   <label>{t('你完成了什么')}<textarea dir="auto" rows={2} required minLength={2} maxLength={1200} value={note} onChange={e=>setNote(e.target.value)}/></label>
   <div className="u-actions"><button type="submit" className="pj-btn primary" disabled={act.busy}>{t('我已完成，自己确认')}</button></div></form>}
  {open==='block'&&<form className="ug-form" onSubmit={e=>{e.preventDefault();void go2('block',{type,note},t('已记录你的情况，下面可以选择接下来怎么做。'));}}>
   <label>{t('你希望获得哪方面的帮助？')}<select value={type} onChange={e=>setType(e.target.value)}>{Object.keys(BLOCK).map(k=><option key={k} value={k}>{lbl(BLOCK,k)}</option>)}</select></label>
   <label>{t('发生了什么')}<textarea dir="auto" rows={2} required minLength={2} maxLength={1200} value={note} onChange={e=>setNote(e.target.value)}/></label>
   <div className="u-actions"><button type="submit" className="pj-btn primary" disabled={act.busy}>{t('保存情况并查看下一步建议')}</button></div></form>}
  {open==='skip'&&<form className="ug-form" onSubmit={e=>{e.preventDefault();void go2('skip',{reason:note},t('已跳过，原因已记录。'));}}>
   <label>{t('跳过的原因（会保留在计划里）')}<textarea dir="auto" rows={2} required minLength={2} maxLength={400} value={note} onChange={e=>setNote(e.target.value)}/></label>
   <div className="u-actions"><button type="submit" className="pj-btn" disabled={act.busy}>{t('跳过')}</button></div></form>}
 </div>;
}
function Blocked({plan,step,data,act,go}:{plan:any;step:any;data:any;act:ReturnType<typeof useAct>;go:Go}){
 const b=step.block,d=step.diagnosis;const product=useProduct(),workspace=useUnifiedWorkspace();const combined=workspace||product==='all';const other=data.steps.filter((s:any)=>s.id!==step.id&&s.state!=='completed'&&!s.skipped&&s.state!=='blocked');
 const opts=blockOptions(b.type,other.length>0,!!d?.externalGate).map(o=>o.id as string);
 return <section className="ug-blocked" aria-label={t('待安排下一步')}>
  <h3>{t('这一步需要调整：{type}',{type:lbl(BLOCK,b.type)})}</h3>
  <p>{b.note}</p>
  {d?.externalGate&&<Note>{t('这像是外部门槛（资格、签证、名额、截止日期等），不是你努力不够。先确认外部条件，再决定怎么走。')}</Note>}
  {d?.state==='queued'&&<p className="pj-muted">{t('AI 诊断在后台排队或运行中。')}</p>}
  {(d?.state==='unavailable'||d?.state==='failed')&&<p className="pj-muted">{tx(d.message??'')}</p>}
  {d?.state==='ready'&&<div className="ug-diag"><p className="ug-eyebrow">{t('诊断（S04 瓶颈诊断）')}{d.sample&&<AiBadge sample/>}</p>
   <ul>{d.blockers.map((x:any,i:number)=><li key={i}><b>{tx(x.text)}</b> <span className="ug-pill">{lbl(BLOCKER,x.type)}</span><p className="pj-muted">{t('可能的解释：{items}',{items:list(x.explanations.map(tx))})}</p><p>{t('区分它们的小测试：{test}',{test:tx(x.test)})}</p></li>)}</ul>
   {!!d.notes.length&&<p className="pj-muted">{d.notes.map(tx).join(' ')}</p>}</div>}
  <h4>{t('可以怎么做')}</h4>
  <ul className="ug-options">{opts.map((o,i)=><li key={o}><b>{t(OPTION[o][0])}</b>{i===0&&<span className="ug-pill">{t('最贴合')}</span>}<p className="pj-muted">{t(OPTION[o][1])}</p>
   {o==='other_step'&&<div className="u-actions">{other.slice(0,3).map((s:any)=><button key={s.id} type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${plan.id}/steps/${s.id}/start`))}>{tx(s.instruction).slice(0,40)}</button>)}</div>}
   {o==='pause_plan'&&<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${plan.id}/pause`))}>{t('暂缓计划')}</button>}
   {o==='switch_method'&&<button type="button" className="pj-btn" onClick={()=>go('#/act')}>{t('去开始一个新计划')}</button>}
   {o==='re_explore'&&<div className="ug-reexplore"><p>{t('建议的探索问题：')}<i>{tx(data.reExplore.question)}</i></p><p className="pj-muted">{t('只是建议：不会自动开始，也不会在后台一直运行。')}</p>{combined?<button type="button" className="pj-btn" onClick={()=>go(data.reExplore.link)}>{t('去探索方向，自己决定是否开始')}</button>:<p>{t('可以把这个问题拿到「破局探索」里推演。')}</p>}</div>}
  </li>)}</ul>
  <div className="u-actions"><button type="button" className="pj-btn primary" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${plan.id}/steps/${step.id}/unblock`,{note:''}),t('已记录，现在可以继续。'))}>{t('条件已具备，继续这一步')}</button></div>
 </section>;
}
function Versions({step,matTitle,teachingVersion,shownReceipt,shownReviewAttempt}:{step:any;matTitle:(id:string)=>string;teachingVersion?:string;shownReceipt?:string;shownReviewAttempt?:string}){
 // v3 G-T04: every version keeps its own feedback; a review that came back after a later version was handed in says so,
 // and the later version is not changed by it
 const maxN=Math.max(0,...step.attempts.map((x:any)=>x.n));// the latest version's feedback is shown in full above
 const after=(a:any,f:any)=>f.at&&f.by!=='machine_rule'?step.attempts.filter((x:any)=>x.n>a.n&&x.submittedAt<f.at).at(-1)??null:null;
 return <details className="ug-versions"><summary>{t('全部版本（{n}）',{n:step.attempts.length})}</summary>
  <ol>{[...step.attempts].reverse().map((a:any)=><li key={a.id}><details><summary>{t('第 {n} 版',{n:a.n})} · <When at={a.submittedAt}/>{a.fromTrial&&<> <span className="ug-pill">{t('试做时交的')}</span></>}{a.aiDrafted&&<span className="ug-pill ug-pill-warn">{t('AI 代拟')}</span>} {a.feedback.map((f:any)=><span key={f.id} className="pj-muted"> {lbl(BY,f.by)}：{lbl(RESULT,f.result)}</span>)}</summary>
   {a.handIn&&a.handIn.id!==shownReceipt?<HandInReceipt a={a} receipt={a.handIn} teachingVersion={teachingVersion}/>:null}
   {a.id!==shownReviewAttempt&&a.handIn?.teacherReview?<TeacherReturnedWork a={a}/>:null}
   <TeachingAttemptEvidence attempt={a}/>
   <dl className="u-kv">{Object.entries(a.fields as Record<string,string>).map(([k,v])=><div key={k} className="ug-kvrow"><dt>{fieldLabel(k,step.artifact?.fields)}</dt><dd className="ug-pre">{v}</dd></div>)}</dl>
   {a.n<maxN&&a.feedback.filter((f:any)=>f.findings?.length||f.message||f.focus||f.achieved||after(a,f)).map((f:any)=>{const later=after(a,f);return <div key={f.id} className="ug-version-fb">
    <p><b>{t('第 {n} 版的反馈',{n:a.n})}</b> · {lbl(BY,f.by)}：{lbl(RESULT,f.result)}{f.at?<> · <When at={f.at}/></>:null}</p>
    {later?<Note tone="info">{t('这条反馈是对第 {n} 版的，在你交第 {m} 版之后才回来；第 {m} 版没有被它改动。',{n:a.n,m:later.n})}</Note>:null}
    {f.message?<p>{tx(f.message)}</p>:null}
    <FeedbackSaid achieved={f.achieved} focus={f.focus} loc={(x:string)=>fieldLabel(x,step.artifact?.fields)} text={tx}/>
    {f.findings?.length?<ul className="ug-findings">{f.findings.map((x:any,i:number)=><Finding key={i} f={x} fields={step.artifact?.fields}/>)}</ul>:null}
   </div>;})}
   {!!a.materialIds.length&&<p className="pj-muted">{t('引用的资料：{items}',{items:list(a.materialIds.map(matTitle))})}</p>}
   <p className="pj-muted u-mono">{t('评分规则版本：{v}',{v:a.rulesVersion??'—'})}</p>
  </details></li>)}</ol>
 </details>;
}
function Progress({data,sel,onSel,curId}:{data:any;sel:string|null;onSel:(id:string)=>void;curId:string|null}){
 const steps:any[]=data.steps;const done=steps.filter(s=>s.state==='completed').length,skipped=steps.filter(s=>s.skipped).length;
 return <Section title={t('进度')}>
  <p className="pj-muted">{t('已完成 {done}/{total} 步，跳过 {skipped} 步',{done,total:steps.length,skipped})}</p>
  <div className="ug-bar" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length||1} aria-valuenow={done} aria-label={t('进度')}><span style={{width:`${steps.length?Math.round(done*100/steps.length):0}%`}}/></div>
  <ol className="ug-steps">{steps.map(s=><li key={s.id} className={(s.id===sel?'is-sel ':'')+(s.id===curId?'is-cur':'')}>
   <button type="button" onClick={()=>onSel(s.id)} aria-current={s.id===sel?'step':undefined}>
    <span className="ug-steps-t">{japanApplicationGuideStepLanguage(data.plan,s)?t('我的申请准备'):japanSourceStepLanguage(data.plan,s)?t('学校资料与申请要求'):japanTargetStepHeadline(data.plan,s)??tx(String(s.instruction).split('\n')[0])}</span>
    <span className="ug-steps-m"><Badge state={s.skipped?'cancelled':s.state} label={s.skipped?t(skipLabel(s.skipped)):stepLabel(s)}/>{s.id===curId&&<span className="ug-pill">{t('当前')}</span>}{s.completion&&<span className="pj-muted">{completionLabel(s,!!data.plan.japan)}</span>}</span>
    {s.skipped&&<span className="pj-muted ug-steps-r">{s.skipped.decision?t('原因：{r}',{r:tx(s.skipped.reason)}):t('跳过原因：{reason}',{reason:tx(s.skipped.reason)})}</span>}
   </button></li>)}</ol>
 </Section>;
}
function AddStep({id,reload,before}:{id:string;reload:()=>Promise<void>;before:string|null}){
 const act=useAct(reload);const [ins,setIns]=useState(''),[fields,setFields]=useState(''),[done,setDone]=useState(''),[rule,setRule]=useState('required_fields'),[pos,setPos]=useState<'end'|'before'>('end');
 return <details className="ug-add"><summary>{t('添加自己的步骤')}</summary>
  <form className="ug-form" onSubmit={async e=>{e.preventDefault();if(await act.run(()=>u('POST',`/guidance/${id}/steps`,{instruction:ins,fields:fields.split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean),doneWhen:done,rule,...(pos==='before'&&before?{before}:{})}),t('步骤已添加。'))){setIns('');setFields('');setDone('');}}}>
   <label>{t('要做什么')}<textarea dir="auto" rows={2} required minLength={2} maxLength={1200} value={ins} onChange={e=>setIns(e.target.value)}/></label>
   <label>{t('交出哪些栏目（用逗号分开，可不填）')}<input maxLength={240} value={fields} onChange={e=>setFields(e.target.value)} placeholder={t('例如：草稿, 遇到的问题')}/></label>
   <label>{t('完成要求')}<input required minLength={2} maxLength={600} value={done} onChange={e=>setDone(e.target.value)}/></label>
   <label>{t('谁来判断完成')}<select value={rule} onChange={e=>setRule(e.target.value)}><option value="required_fields">{t('程序检查：栏目都填写')}</option><option value="human_review">{t('人工确认')}</option></select></label>
   {before&&<label>{t('放在哪里')}<select value={pos} onChange={e=>setPos(e.target.value as 'end'|'before')}><option value="end">{t('最后')}</option><option value="before">{t('当前选中的步骤之前（降低难度时用）')}</option></select></label>}
   <ErrorBox error={act.err}/>{act.msg&&<Note>{act.msg}</Note>}
   <div className="u-actions"><button type="submit" className="pj-btn" disabled={act.busy}>{t('添加')}</button></div>
  </form></details>;
}
function Methods({data,reload}:{data:any;reload:()=>Promise<void>}){
 const m=data.methods;
 return <Section title={t('方法')}>
  {!m.versions.length?<p className="pj-muted">{data.plan.guideMethods?.length?t('步骤来自内置的指导方法：{names}。没有绑定老师的 Skill；也可以自己加步骤。',{names:data.plan.guideMethods.map((x:any)=>x.title).join('、')}):data.plan.generation?.state&&data.plan.generation.state!=='none'?t('没有绑定方法：步骤由 AI 拆出（每一步都经过检查），或由你自己写。'):t('没有绑定方法：步骤由你自己写。')}</p>
  :<ul className="ug-mlist">{m.versions.map((v:any)=><li key={v.id}>{v.missing?<span className="pj-muted">{t('找不到的版本')}</span>:<>
   <b>{v.id===POJU_CHECK_VERSION_ID?tx(v.title):v.title}</b> v{v.version} <Badge state={v.state} label={t(v.state==='published'?'已发布':v.state==='withdrawn'?'已撤回':'已停用')}/>
   <span className="pj-muted"> · {v.author} · {lbl(VERIFY,v.shown)}{v.claimed&&v.claimed!=='self_declared'?' '+t('（声明为「{claim}」，平台没有核验记录）',{claim:lbl(VERIFY,v.claimed)}):''}</span>{v.sample&&<span className="ug-pill ug-pill-sample">{t('示例方法')}</span>}
   <p className="pj-muted">{t('用在 {n} 个步骤上；版本固定，不会自动变成最新版。',{n:v.steps.length})}</p></>}</li>)}</ul>}
  {m.installs.map((i:any)=><Upgrade key={i.id} inst={i} reload={reload}/>)}
 </Section>;
}
function Upgrade({inst,reload}:{inst:any;reload:()=>Promise<void>}){
 const act=useAct(reload);const [prev,setPrev]=useState<any>(null),[grant,setGrant]=useState<string[]>([]);
 const history=inst.history.length?<p className="pj-muted">{t('升级记录：')}{inst.history.map((h:any,i:number)=><span key={i}> {h.from} → {h.to} (<When at={h.at}/>)</span>)}</p>:null;
 if(!inst.upgrade)return history;
 const preview=async()=>{const ok=await act.run(async()=>setPrev(await u('POST',`/skill-installs/${inst.id}/upgrade-preview`,{toVersionId:inst.upgrade.toVersionId})));if(!ok)setPrev(null);};
 return <div className="ug-upgrade">{history}
  <Note>{t('有新版本 v{version}。升级只影响还没开始的步骤；已开始、已完成的步骤和它们的评分标准保持不变。',{version:inst.upgrade.version})}</Note>
  {inst.upgrade.changelog&&<p className="pj-muted">{t('作者说明：{text}',{text:inst.upgrade.changelog})}</p>}
  <ErrorBox error={act.err}/>{act.msg&&<Note>{act.msg}</Note>}
  {!prev?<div className="u-actions"><button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void preview()}>{t('查看升级影响')}</button><button type="button" className="pj-btn quiet" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/skill-installs/${inst.id}/upgrade-decline`,{toVersionId:inst.upgrade.toVersionId}),t('已选择暂不升级。'))}>{t('暂不升级')}</button></div>
  :<div className="ug-preview">
   <p><b>{t('变化程度：')}</b>{lbl(IMPACT,prev.diff.impact)}</p>
   <ul>
    {prev.diff.steps.added.map((x:any)=><li key={'a'+x.id}>{t('新增步骤：{text}',{text:x.instruction})}</li>)}
    {prev.diff.steps.removed.map((x:any)=><li key={'r'+x.id}>{t('删除步骤：{text}',{text:x.instruction})}</li>)}
    {prev.diff.steps.changed.map((x:any)=><li key={'c'+x.id}>{t('修改步骤「{id}」：{parts}',{id:x.before?x.before.slice(0,40):x.id,parts:list(x.parts.map((k:string)=>lbl(PART,k)))})}
     {x.before!==undefined&&x.before!==x.after?<dl className="u-kv ug-oldnew"><div className="ug-kvrow"><dt>{t('原来的动作')}</dt><dd>{x.before}</dd></div><div className="ug-kvrow"><dt>{t('新版本的动作')}</dt><dd>{x.after}</dd></div></dl>:null}</li>)}
    {[...prev.diff.rubric.added,...prev.diff.rubric.changed,...prev.diff.rubric.removed].map((x:any,i:number)=><li key={'k'+i}>{t('评分标准变化：{criterion}',{criterion:x.criterion})}</li>)}
    {!!prev.diff.compatibility.requiredInputsAdded.length&&<li>{t('新增必填输入：{items}',{items:list(prev.diff.compatibility.requiredInputsAdded)})}</li>}
    {prev.diff.compatibility.networkChanged&&<li>{t('联网权限有变化')}</li>}{prev.diff.compatibility.dataScopeChanged&&<li>{t('资料范围有变化')}</li>}
    {prev.diff.entriesChanged&&<li>{t('学生起点有变化')}</li>}
   </ul>
   {prev.plans.map((p:any)=><div key={p.planId}><p><b>{p.title}</b></p><ul>{p.steps.map((s:any)=><li key={s.stepId}>{s.instruction.slice(0,60)} — {lbl(EFFECT,s.effect)}{s.newInstruction&&s.newInstruction!==s.instruction?<span className="pj-muted"> · {t('改成：{text}',{text:s.newInstruction.slice(0,80)})}</span>:null}{s.materialRewrite?<span className="pj-muted"> · {s.materialRewrite.condition?(s.materialRewrite.kept?t('按你说的情况改过的内容保留'):t('按你说的情况改过的内容会换成新版本的')):s.materialRewrite.kept?t('按资料「{title}」改过的内容保留',{title:s.materialRewrite.title}):t('按资料「{title}」改过的内容会换成新版本的',{title:s.materialRewrite.title})}</span>:null}</li>)}{p.adds.map((a:string)=><li key={a}>{t('将新增：{id}',{id:a})}</li>)}</ul></div>)}
   {!!prev.unknownTools.length&&<Note tone="bad">{t('新版本声明了平台没有的工具：{tools}，不能升级。',{tools:list(prev.unknownTools)})}</Note>}
   {!!prev.toolsMissing.length&&<fieldset><legend>{t('新版本需要授权：')}</legend>{prev.toolsMissing.map((x:string)=><label key={x} className="ug-check"><input type="checkbox" checked={grant.includes(x)} onChange={e=>setGrant(e.target.checked?[...grant,x]:grant.filter(y=>y!==x))}/>{x}</label>)}</fieldset>}
   <div className="u-actions">
    <button type="button" className="pj-btn primary" disabled={act.busy||!!prev.unknownTools.length||prev.toolsMissing.some((x:string)=>!grant.includes(x))} onClick={()=>void act.run(()=>u('POST',`/skill-installs/${inst.id}/upgrade`,{toVersionId:inst.upgrade.toVersionId,confirm:true,grantTools:grant},{idem:newKey()}),t('已升级。'))}>{t('确认升级')}</button>
    <button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/skill-installs/${inst.id}/upgrade-decline`,{toVersionId:inst.upgrade.toVersionId}),t('已选择暂不升级。'))}>{t('暂不升级')}</button>
    <button type="button" className="pj-btn quiet" onClick={()=>setPrev(null)}>{t('收起')}</button>
   </div>
  </div>}
 </div>;
}
function PlanMaterials({plan,mats,reload,live,reloadMats}:{plan:any;mats:any[];reload:()=>Promise<void>;live:boolean;reloadMats?:()=>Promise<void>|void}){
 const act=useAct(reload);const [edit,setEdit]=useState(false),[pick,setPick]=useState<string[]>(plan.materialIds??[]);
 const ids:string[]=plan.materialIds??[];const title=(id:string)=>mats.find(m=>m.id===id)?.title??id;
 // a separate product offers its own materials, but what the plan already uses stays listed and can be unticked
 const own=new Set(ownMaterials<any>(mats).map(m=>m.id)),choices=mats.filter(m=>m.parse.state==='parsed'&&(own.has(m.id)||ids.includes(m.id)));
 return <Section title={t('资料')}>
  {ids.length?<ul className="ug-mlist">{ids.map(m=><li key={m}>{title(m)}{(plan.defaultMaterialIds??[]).includes(m)&&<span className="pj-muted"> · {t('默认资料')}</span>}{!mats.some(x=>x.id===m)&&<span className="pj-muted"> {t('（已删除或不可用）')}</span>}</li>)}</ul>:<p className="pj-muted">{t('这个计划没有引用资料。')}</p>}
  {live&&(edit?<form className="ug-form" onSubmit={async e=>{e.preventDefault();if(await act.run(()=>u('POST',`/guidance/${plan.id}/materials`,{materialIds:pick}),t('资料已更新。')))setEdit(false);}}>
   <fieldset><legend>{t('只用你选的资料')}</legend>{choices.map(m=><label key={m.id} className="ug-check"><input type="checkbox" checked={pick.includes(m.id)} onChange={e=>setPick(e.target.checked?[...pick,m.id]:pick.filter(x=>x!==m.id))}/>{m.title}</label>)}</fieldset>
   <ErrorBox error={act.err}/><div className="u-actions"><button type="submit" className="pj-btn" disabled={act.busy}>{t('保存')}</button><button type="button" className="pj-btn quiet" onClick={()=>setEdit(false)}>{t('取消')}</button></div>
  </form>:<button type="button" className="pj-link" onClick={()=>{setPick(ids);setEdit(true);}}>{t('选择资料')}</button>)}
  {plan.decisions?.length?<Section title={t('情况变化时你做的决定')}><ul className="us-small">{plan.decisions.map((x:any)=><li key={x.impactId}><When at={x.at}/> <b>{x.kind==='time'?t('延后时间'):t('缩小范围')}</b>：{x.text} <span className="pj-muted">{t('冲突在哪：{r}',{r:tx(x.reason)})} {t('依据（你说的）：')}<q>{x.quote}</q>{x.before?<> {x.kind==='scope'?t('原来确认的完成标准（留到以后）：{s}',{s:x.before}):t('完成标准不变：{s}',{s:x.before})}</>:null}{x.standard&&x.kind==='scope'?<> {t('缩小后的完成标准：{s}',{s:x.standard})}</>:null}{x.deadline?<> {t('截止 {d}',{d:fmtDate(x.deadline,true)})}</>:null}</span>
   {x.check?<p className="pj-muted us-small">{t('程序检查（按原计划）：')}{tx(x.check.before.text)} {t('程序检查（按你的安排）：')}{tx(x.check.after.text)}</p>:null}
   {x.steps?.length?<ul className="us-small ug-dispo">{x.steps.map((k:any)=><li key={k.stepId}>{t('第 {n} 步',{n:k.n})} {tx(k.instruction)} — <b>{t(DISPO[k.disposition]??k.disposition)}</b>：{tx(k.reason)}{k.by==='person'?<span className="pj-muted"> {t('你改的')}</span>:null}</li>)}</ul>:null}
   {x.added?<p className="us-small">{t('新加的一步：{x}',{x:x.added})}</p>:null}
   {x.deliverableStepId&&x.steps?.some((k:any)=>k.stepId===x.deliverableStepId)?<p className="us-small"><b>{t('这次要交的一步：')}</b>{t('第 {n} 步',{n:x.steps.find((k:any)=>k.stepId===x.deliverableStepId).n})}</p>:null}</li>)}</ul></Section>:null}
  {live?<ConditionChange plan={plan} reload={reload}/>:null}
  {live?<MaterialImpact plan={plan} mats={choices} reload={reload} reloadMats={reloadMats}/>:null}
 </Section>;
}
function History({items}:{items:any[]}){
 return <details className="ug-history"><summary>{t('历史记录（{n}）',{n:items.length})}</summary>
  <ol>{[...items].reverse().map((h,i)=><li key={i}><When at={h.at}/> · {lbl(ACTION,h.action)}{h.meta?.from&&h.meta?.to?` ${h.meta.from} → ${h.meta.to}`:''}{h.meta?.reason?` — ${h.meta.reason}`:''}</li>)}</ol>
 </details>;
}
/** G08 (2026-11-15): the goal as a Markdown file the person keeps — every version handed in, with its feedback. */
/** 续五: the work itself to take away — the latest version of each hand-in, with the library records at the revision
 *  used, their official sources, the method and the standard. */
export function WorkExport({id}:{id:string}){
 const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 const save=async()=>{setBusy(true);setErr(null);try{const r=await u<any>('GET',`/guidance/${id}/export?work=1&tz=${new Date().getTimezoneOffset()}`);const url=URL.createObjectURL(new Blob([r.markdown],{type:'text/markdown;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=r.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}catch(e){setErr(e as UError);}finally{setBusy(false);}};
 return <p className="ug-trial-actions"><button type="button" className="pj-btn primary" disabled={busy} onClick={()=>void save()}>{busy?t('正在导出…'):t('导出这份作品（带出处）')}</button> <span className="pj-muted us-small">{t('最新一版的核对表、邮件草稿或你的作品，加上用到的资料版本和官方出处。每一版的完整记录在「导出这个目标」里。')}</span><ErrorBox error={err}/></p>;
}
function PlanExport({id}:{id:string}){
 const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 const save=async()=>{setBusy(true);setErr(null);try{const r=await u<any>('GET',`/guidance/${id}/export?tz=${new Date().getTimezoneOffset()}`);const url=URL.createObjectURL(new Blob([r.markdown],{type:'text/markdown;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=r.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}catch(e){setErr(e as UError);}finally{setBusy(false);}};
 return <p className="ug-trial-actions"><button type="button" className="pj-btn quiet" disabled={busy} onClick={()=>void save()}>{busy?t('正在导出…'):t('导出这个目标（Markdown）')}</button> <span className="pj-muted us-small">{t('每一版作品和它的反馈都在里面；不含资料原文和其他目标。')}</span><ErrorBox error={err}/></p>;
}
function PlanActions({plan,completion,act,id}:{plan:any;completion:any;act:ReturnType<typeof useAct>;id:string}){
 const [ending,setEnding]=useState(false),[reason,setReason]=useState('');
 if(plan.state==='completed'||plan.state==='archived')return null;
 return <Section title={t('计划')}>
  <div className="u-actions">
   {plan.state==='active'&&<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${id}/pause`),t('计划已暂缓。'))}>{t('暂缓')}</button>}
   {plan.state==='paused'&&<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/guidance/${id}/resume`),t('计划已继续。'))}>{t('继续')}</button>}
   <button type="button" className="pj-btn primary" disabled={act.busy||!completion.ok||plan.state!=='active'} onClick={()=>void act.run(()=>u('POST',`/guidance/${id}/complete`),t('计划已完成。'))}>{t('完成计划')}</button>
   <button type="button" className="pj-btn quiet" onClick={()=>setEnding(!ending)} aria-expanded={ending}>{t('结束计划')}</button>
  </div>
  {!completion.ok&&!completion.empty&&<p className="pj-muted">{t('还有 {n} 步没有完成或写明跳过原因，暂时不能标为完成。',{n:completion.remaining.length})}</p>}
  {ending&&<form className="ug-form" onSubmit={e=>{e.preventDefault();void act.run(()=>u('POST',`/guidance/${id}/archive`,{reason}),t('计划已结束。'));}}>
   <label>{t('为什么结束（例如目标变了）')}<textarea dir="auto" rows={2} required minLength={2} maxLength={400} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   <div className="u-actions"><button type="submit" className="pj-btn" disabled={act.busy}>{t('结束计划')}</button></div></form>}
 </Section>;
}

// ——— reminders ————————————————————————————————————————————————————————————————————
const WEEK=['周日','周一','周二','周三','周四','周五','周六'];
const ZONES=['Asia/Tokyo','Asia/Shanghai','Asia/Hong_Kong','Asia/Singapore','Asia/Seoul','Europe/London','Europe/Berlin','Europe/Paris','America/New_York','America/Chicago','America/Los_Angeles','Australia/Sydney','UTC'];
const localZone=()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}catch{return'UTC';}};
const ENDED:Record<string,string>={step_completed:'这一步完成后停止',plan_completed:'计划完成后停止',plan_ended:'计划已结束',plan_missing:'计划已不存在',step_missing:'步骤已不存在',max_count:'已达到次数上限',no_more_times:'没有以后的时间了',unsubscribed:'已退订'};
const R_STATE:Record<string,string>={active:'进行中',paused:'已暂停',ended:'已结束',unsubscribed:'已退订'};
const D_STATE:Record<string,string>={delivered:'已送达站内',claimed:'正在送达',skipped_missed:'错过，未补发',skipped_plan_paused:'计划暂缓，未发'};
function ruleLine(r:any){
 const time=r.rule.time;
 if(r.rule.kind==='once')return t('{date} {time} 一次',{date:r.rule.date,time});
 if(r.rule.kind==='daily')return t('每天 {time}',{time});
 return t('每周 {days} {time}',{days:list(r.rule.weekdays.map((d:number)=>t(WEEK[d]))),time});
}
export function ReminderPanel({planId,stepId,stepText,disabled}:{planId?:string;stepId?:string|null;stepText?:string|null;disabled?:boolean}){
 const {data,error,reload}=useU<any>(planId?`/reminders?planId=${planId}`:'/reminders',[planId]);
 const act=useAct(reload);const [open,setOpen]=useState(false);
 const rs:any[]=data?.reminders??[];
 return <div className="ug-rem">
  <p className="pj-muted">{t('提醒默认关闭，只有你订阅才会提醒。目前只接通了站内提醒；邮件和推送未接通，不会显示为已发送。')}</p>
  <ErrorBox error={error??act.err} onRetry={()=>void reload()}/>{act.msg&&<Note>{act.msg}</Note>}
  {rs.length?<ul className="ug-rlist">{rs.map(r=><li key={r.id}>
   <div><b>{r.title}</b> <Badge state={r.state==='active'?'active':r.state==='paused'?'paused':'cancelled'} label={lbl(R_STATE,r.state)}/></div>
   <p className="pj-muted">{ruleLine(r)} · {r.timezone}{r.quiet?' · '+t('安静时间 {start}–{end}',{start:r.quiet.start,end:r.quiet.end}):''} · {tx(r.channelStatus.label)}</p>
   <p className="pj-muted">{r.nextRunLocal?t('下次：{when}（{tz}）',{when:r.nextRunLocal,tz:r.timezone}):r.endedReason?lbl(ENDED,r.endedReason):''}{' · '}{t('已提醒 {n} 次',{n:r.sent})}{r.maxCount?' / '+t('上限 {n} 次',{n:r.maxCount}):''}{r.untilLocal?' · '+t('截止 {when}',{when:r.untilLocal}):''}{r.missedSkipped?' · '+t('错过 {n} 次未补发',{n:r.missedSkipped}):''}</p>
   {!!r.deliveries.length&&<details><summary>{t('最近的投递记录')}</summary><ul>{r.deliveries.map((d:any)=><li key={d.fireAt}><When at={d.fireAt}/> · {lbl(D_STATE,d.state)}{d.layers?.delivered?<> · {t('站内送达')} <When at={d.layers.delivered}/></>:null}{d.layers?.opened?<> · {t('已打开')} <When at={d.layers.opened}/></>:d.layers?.delivered?<> · {t('还没打开')}</>:null}{d.layers?.acted?<> · {t('这一步已完成')} <When at={d.layers.acted}/></>:null}</li>)}</ul><p className="us-small pj-muted">{t('站内提醒不经过外部服务，所以没有外部送达回执；每一层只记实际发生的。')}</p></details>}
   {(r.state==='active'||r.state==='paused')&&<div className="u-actions">
    {r.state==='active'?<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('PATCH',`/reminders/${r.id}`,{version:r.version,action:'pause'}),t('提醒已暂停。'))}>{t('暂停')}</button>
     :<button type="button" className="pj-btn" disabled={act.busy} onClick={()=>void act.run(()=>u('PATCH',`/reminders/${r.id}`,{version:r.version,action:'resume'}),t('提醒已恢复，从现在起按规则提醒。'))}>{t('恢复提醒')}</button>}
    <button type="button" className="pj-btn quiet" disabled={act.busy} onClick={()=>void act.run(()=>u('DELETE',`/reminders/${r.id}`),t('已退订，以后不会再提醒。'))}>{t('退订')}</button>
   </div>}
   {r.state==='active'&&!disabled&&<CalendarButton reminderId={r.id}/>}
  </li>)}</ul>:data?<p className="pj-muted">{t('还没有订阅提醒。')}</p>:null}
  {!disabled&&(open?<ReminderForm planId={planId} stepId={stepId} stepText={stepText} channels={data?.channels??[]} onDone={async()=>{setOpen(false);act.setMsg(t('提醒已订阅。'));await reload();}} onCancel={()=>setOpen(false)}/>
   :<button type="button" className="pj-btn" onClick={()=>setOpen(true)}>{t('订阅提醒')}</button>)}
 </div>;
}
function ReminderForm({planId,stepId,stepText,channels,onDone,onCancel}:{planId?:string;stepId?:string|null;stepText?:string|null;channels:any[];onDone:()=>void;onCancel:()=>void}){
 const zonesId=useId();
 const [title,setTitle]=useState(()=>t('回到计划，做下一步')),[channel,setChannel]=useState('in_app'),[kind,setKind]=useState<'once'|'daily'|'weekly'>('daily');
 const [date,setDate]=useState(()=>new Date(Date.now()+86400000).toISOString().slice(0,10)),[time,setTime]=useState('09:00'),[days,setDays]=useState<number[]>([1,3,5]);
 const [tz,setTz]=useState(localZone),[quietOn,setQuietOn]=useState(false),[qs,setQs]=useState('22:00'),[qe,setQe]=useState('07:00');
 const [forStep,setForStep]=useState(!!stepId),[stop,setStop]=useState(stepId?'step_completed':planId?'plan_completed':'never'),[until,setUntil]=useState(''),[max,setMax]=useState('');
 const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 const submit=async(e:FormEvent)=>{e.preventDefault();setErr(null);setBusy(true);
  try{const rule=kind==='once'?{kind,date,time}:kind==='daily'?{kind,time}:{kind,weekdays:days,time};
   const sid=forStep&&stepId?stepId:null;const sw=stop==='step_completed'&&!sid?(planId?'plan_completed':'never'):stop;
   await u('POST','/reminders',{title,channel,timezone:tz,rule,quiet:quietOn?{start:qs,end:qe}:null,until:until||null,maxCount:max?Number(max):null,stopWhen:sw,planId:planId??null,stepId:sid});onDone();}
  catch(x){setErr(x as UError);}finally{setBusy(false);}};
 return <form className="ug-form ug-remform" onSubmit={submit}>
  <label>{t('提醒的标题')}<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
  {stepId&&<label className="ug-check"><input type="checkbox" checked={forStep} onChange={e=>setForStep(e.target.checked)}/>{t('只提醒这一步：{step}',{step:tx(stepText??'').slice(0,60)})}</label>}
  <label>{t('渠道')}<select value={channel} onChange={e=>setChannel(e.target.value)}>{(channels.length?channels:[{channel:'in_app',connected:true,label:'站内提醒'}]).map((c:any)=><option key={c.channel} value={c.channel} disabled={!c.connected}>{tx(c.label)}</option>)}</select></label>
  <fieldset><legend>{t('频率')}</legend>{(['once','daily','weekly'] as const).map(k=><label key={k} className="ug-radio ug-inline"><input type="radio" name="rk" checked={kind===k} onChange={()=>setKind(k)}/>{t(k==='once'?'一次':k==='daily'?'每天':'每周')}</label>)}</fieldset>
  {kind==='once'&&<label>{t('日期')}<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>}
  {kind==='weekly'&&<fieldset><legend>{t('星期')}</legend>{WEEK.map((w,i)=><label key={i} className="ug-check ug-inline"><input type="checkbox" checked={days.includes(i)} onChange={e=>setDays(e.target.checked?[...days,i].sort():days.filter(x=>x!==i))}/>{t(w)}</label>)}</fieldset>}
  <label>{t('提醒时间')}<input type="time" required value={time} onChange={e=>setTime(e.target.value)}/></label>
  <label>{t('时区（IANA 名称）')}<input required list={zonesId} value={tz} onChange={e=>setTz(e.target.value)}/><datalist id={zonesId}>{[...new Set([localZone(),...ZONES])].map(z=><option key={z} value={z}/>)}</datalist></label>
  <label className="ug-check"><input type="checkbox" checked={quietOn} onChange={e=>setQuietOn(e.target.checked)}/>{t('设置安静时间')}</label>
  {quietOn&&<div className="ug-row2"><label>{t('从')}<input type="time" value={qs} onChange={e=>setQs(e.target.value)}/></label><label>{t('到')}<input type="time" value={qe} onChange={e=>setQe(e.target.value)}/></label></div>}
  <label>{t('什么时候停止')}<select value={stop} onChange={e=>setStop(e.target.value)}>{stepId&&forStep&&<option value="step_completed">{t('这一步完成后停止')}</option>}{planId&&<option value="plan_completed">{t('计划完成后停止')}</option>}<option value="never">{t('不按完成情况停止')}</option></select></label>
  <div className="ug-row2"><label>{t('截止日期（可选）')}<input type="date" value={until} onChange={e=>setUntil(e.target.value)}/></label><label>{t('最多提醒几次（可选）')}<input type="number" min={1} max={1000} value={max} onChange={e=>setMax(e.target.value)}/></label></div>
  <details className="ug-help"><summary>{t('时区、夏令时和安静时间怎么处理')}</summary>
   <p>{t('时间按你选的时区计算，保存为世界标准时间。夏令时调快时不存在的本地时间（例如 02:30），在跳过的时段之后的第一分钟提醒；夏令时调慢时出现两次的本地时间，只在第一次出现时提醒一次。')}</p>
   <p>{t('落在安静时间里的提醒，移到安静时间结束时。电脑关机或服务停了几天时，错过的提醒不会一次全部补发：只补发最近的一次，其余记为“错过，未补发”。')}</p>
   <p>{t('计划暂缓时不提醒；计划完成、退订或达到结束条件后不再提醒。每次提醒前都会先查看计划的最新状态。')}</p>
  </details>
  <ErrorBox error={err}/>
  <div className="u-actions"><button type="submit" className="pj-btn primary" disabled={busy||(kind==='weekly'&&!days.length)}>{t('订阅')}</button><button type="button" className="pj-btn quiet" onClick={onCancel}>{t('取消')}</button></div>
 </form>;
}

const zoned=(at:string,tz:string)=>{try{return new Intl.DateTimeFormat(locale(),{timeZone:tz,dateStyle:'medium',timeStyle:'short'}).format(new Date(at));}catch{return at;}};
// ——— inbox ————————————————————————————————————————————————————————————————————————
export function Inbox({go}:{go:Go}){
 const {data,error,loading,reload}=useU<any>('/notices');const act=useAct(reload);
 const ns:any[]=data?.notices??[];const unread=ns.filter(n=>!n.readAt).length;
 return <div className="pj-page ug-page">
  <DemoBanner/>
  <h1>{t('站内提醒')}</h1>
  <p className="pj-muted">{t('这里收到你订阅的提醒。只有站内提醒已接通；邮件和推送未接通。')}</p>
  <ErrorBox error={error??act.err} onRetry={()=>void reload()}/>
  {loading&&!data?<Loading/>:null}
  {data&&(ns.length?<>
   <p className="pj-muted" aria-live="polite">{t('未读 {n} 条',{n:unread})}</p>
   <ul className="ug-inbox">{ns.map(n=><li key={n.id} className={n.readAt?'':'is-unread'}>
    <div className="ug-inbox-h"><b>{n.title}</b><When at={n.firedAt}/>{!n.readAt&&<span className="ug-pill">{t('未读')}</span>}</div>
    <p>{tx(n.body)}</p>
    {n.late&&<p className="pj-muted">{t('补发：原定 {when}（{tz}）',{when:zoned(n.late.scheduledAt,n.late.timezone),tz:n.late.timezone})}{n.late.missed?' · '+t('另有 {n} 次错过的提醒没有逐条补发',{n:n.late.missed}):''}</p>}
    <div className="u-actions">{n.link&&<button type="button" className="pj-btn" onClick={()=>{if(!n.openedAt)void u('POST',`/notices/${n.id}/open`).catch(()=>{});go(n.link);}}>{t('打开')}</button>}
     {!n.readAt&&<button type="button" className="pj-btn quiet" disabled={act.busy} onClick={()=>void act.run(()=>u('POST',`/notices/${n.id}/read`))}>{t('标为已读')}</button>}</div>
   </li>)}</ul></>:<Empty title={t('还没有提醒')}><p>{t('在行动计划里订阅提醒后，到时间会出现在这里。')}</p></Empty>)}
  <Section title={t('在网页之外收到提醒')}><DesktopToggle/><p className="pj-muted">{t('也可以在下面每条提醒旁边，把它加到手机或电脑的日历里。')}</p></Section>
  <Section title={t('我的提醒订阅')}><ReminderPanel/></Section>
 </div>;
}
