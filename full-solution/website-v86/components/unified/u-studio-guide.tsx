'use client';
// 教学 Skill 制作 · 续五 (2026-11-16): the teacher's way through the current workbench, one stage at a time — 看资料 →
// 改练习和标准 → 试学 → 发布固定版本 → 分享与学员交来的作品 — with the next click said at the top; what a student will see
// (each step's practice, example and standard, from the draft as it is now, and how it differs from the latest published
// version); the versions learners chose to send back (交给老师看), read against the version's own criteria; and the shared
// 日本升学 Skills to look at and draft a practice from (the library's records; a practice made from one keeps its source,
// and the package states no licence, so passing it on needs the teacher's own statement, as for any adapted skill).
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {t,tx,currentLang} from '../poju/poju-i18n';
import type {FeedbackData,TeacherReview} from '../../lib/unified/domain';
import {u,useU,useSpace,newKey,type UError} from './u-api';
import {ErrorBox,Loading,Section,Empty,Badge,When,HandInReference,artifactFieldLabel} from './u-kit';
import {Finder,SkillDetail,type JapanRefKind} from './u-japan';
import {CatalogImport} from './u-ref-catalog-import';
import {TeachingAttemptEvidence} from './u-teaching-support';
import type {TeachingEvidence} from '../../lib/unified/skill-quality';

type Go=(h:string)=>void;
const BY_LABEL:Record<string,string>={machine_rule:'程序检查',model_review:'AI 复核',human:'人工确认'};
const RESULT_LABEL:Record<FeedbackData['result'],string>={pass:'通过',needs_revision:'需要修改',needs_human:'待人工复核',unscored:'未评分'};
type HandInFeedback=Pick<FeedbackData,'by'|'result'|'achieved'|'focus'> & {
 findings?:Pick<FeedbackData['findings'][number],'criterion'|'problem'|'quote'>[];message?:string|null;
};
export type HandIn={id:string;learner:string;n:number;aiDrafted:boolean;sentAt:string;instruction:string;fields:Record<string,string>;
 teachingEvidence?:TeachingEvidence;
 criteria?:{id:string;criterion:string}[];feedback?:HandInFeedback[];teacherReview?:TeacherReview|null};
type ReturnHandInInput={comment:string;field:string|null};
type OnReturnHandIn=(handinId:string,input:ReturnHandInInput)=>Promise<TeacherReview>;
export type StudioPart=string;

/** Where the teacher is and the one next click. */
export function StageBar({skill,view,draft,part,setPart,teach}:{skill:any;view:any;draft:any;part:StudioPart;setPart:(p:StudioPart)=>void;teach:boolean}){
 const steps:any[]=draft?.steps??[];const rubric:any[]=draft?.rubric??[];
 const stages:{key:string;label:string;go:StudioPart;done:boolean;hint:string}[]=[
  {key:'look',label:'看资料',go:teach?'ai':'materials',done:(skill.materialIds?.length??0)>0||skill.origin==='import'||skill.origin==='library'||skill.origin==='sample',hint:'先把讲义、已授权的 ZIP 或资料库里的 Skill 带进来'},
  {key:'edit',label:'改练习和标准',go:steps.length?'step:'+steps[steps.length-1].id:'overview',done:steps.length>0&&rubric.length>0&&steps.every((s:any)=>s.instruction?.trim()),hint:'每一步写清学生做什么、交什么、示范和完成标准'},
  ...(draft?.teaching?[{key:'quality',label:'指导检查',go:'quality',done:!!view.quality&&view.quality.sections.filter((section:any)=>['audience','paths','steps','independence','trials'].includes(section.id)).every((section:any)=>section.state==='configured'),hint:'完善学生起点、独立练习和分层试学'}]:[]),
  {key:'try',label:'试学',go:'student',done:!!view.gate?.ok,hint:'看学生看到的样子，跑一遍沙盒测试，确认反馈对得上标准'},
  {key:'publish',label:'发布固定版本',go:'publish',done:!!skill.latestVersionId,hint:'发布后内容固定，学生用的就是这个版本'},
  {key:'share',label:'分享与学员交来的作品',go:'handins',done:false,hint:'把固定版本分享给学员，查看学员主动交来的版本'},
 ];
 const cur=stages.find(s=>!s.done)??stages[stages.length-1];
 return <div className="usg-bar" role="navigation" aria-label={t('制作进度')}>
  <ol className="uj-stages">{stages.map(s=><li key={s.key} className={s.done?'is-done':s===cur?'is-now':''} aria-current={s===cur?'step':undefined}><button type="button" className="usg-stage" onClick={()=>setPart(s.go)}>{t(s.label)}</button></li>)}</ol>
  <p className="us-small usg-next"><b>{t('下一步：')}</b>{t(cur.hint)} {part!==cur.go?<button type="button" className="pj-btn primary usg-go" onClick={()=>setPart(cur.go)}>{t('去「{x}」',{x:t(cur.label)})}</button>:<span className="pj-muted">{t('（就在下面）')}</span>}</p>
 </div>;
}

/** What a student sees in each step: from the draft as it is now (unsaved edits included), and what changed since the
 *  latest published version. */
export function StudentView({skill,draft,savedOnly=false}:{skill:any;draft:any;savedOnly?:boolean}){
 const pub=useU<any>(skill.latestVersionId?`/skill-versions/${skill.latestVersionId}`:null,[skill.latestVersionId]);
 const g=pub.data?.guidance;const steps:any[]=draft?.steps??[];const rubric:any[]=draft?.rubric??[];
 const crit=(st:any,R:any[])=>st?.completion_rule?.type==='rubric'?(st.completion_rule.rubric_ids??[]).map((id:string)=>R.find(r=>r.id===id)).filter(Boolean):[];
 // the differences a student would meet: criteria (by id), step texts and examples
 const diffs:ReactNode[]=[];
 if(g){const oldR:any[]=g.rubric??[];
  for(const r of rubric){const o=oldR.find(x=>x.id===r.id);if(!o)diffs.push(<li key={'a'+r.id}>{t('新增标准 {id}：',{id:r.id})}<q>{r.criterion}</q></li>);else if(o.criterion!==r.criterion)diffs.push(<li key={'c'+r.id}>{t('标准 {id} 改了：',{id:r.id})}<del>{o.criterion}</del> → <ins>{r.criterion}</ins></li>);}
  for(const o of oldR)if(!rubric.some(r=>r.id===o.id))diffs.push(<li key={'d'+o.id}>{t('去掉了标准 {id}：',{id:o.id})}<del>{o.criterion}</del></li>);
  for(const s of steps){const o=(g.steps??[]).find((x:any)=>x.id===s.id);if(!o){diffs.push(<li key={'s'+s.id}>{t('新增一步：{x}',{x:s.instruction.slice(0,80)})}</li>);continue;}
   if(o.instruction!==s.instruction)diffs.push(<li key={'i'+s.id}>{t('第「{id}」步的说明改了',{id:s.id})}</li>);if((o.example??'')!==(s.example??''))diffs.push(<li key={'e'+s.id}>{t('第「{id}」步的示范改了',{id:s.id})}</li>);}}
 return <div className="usg-student">
  <h2 className="us-h2">{t('学生看到的样子')}</h2>
  <p className="pj-muted us-small">{savedOnly?<>{t('草稿')} · {t('已保存')}</>:t('按现在的草稿显示（没保存的修改也算）。学员打开分享给他的版本时，每一步就是这样：先看练习、示范和完成标准，交出作品后在同一步下面拿到逐条对应标准的反馈。')}</p>
  {skill.latestVersionId?<div className="usg-diff"><p className="us-small"><b>{t('和已发布的版本相比：')}</b></p>{pub.error?<ErrorBox error={pub.error}/>:!g?<Loading/>:diffs.length?<ul className="us-small">{diffs}</ul>:<p className="us-small pj-muted">{t('学生看到的内容和已发布的版本一样。')}</p>}
   {diffs.length?<p className="us-small pj-warn">{t('这些改动要发布新版本、再分享给学员后，学员才看得到；已经发布的版本和学员的记录不变。')}</p>:null}</div>:null}
  <ol className="usg-steps">{steps.map((s:any,i:number)=><li key={s.id} className="usg-step">
   <p className="ug-eyebrow">{t('第 {n} 步',{n:i+1})}{draft.teaching?.independent_steps.includes(s.id)?' · '+t('独立练习'):''}</p>
   <p><b>{s.instruction||t('（还没写这一步要做什么）')}</b></p>
   {s.why?<p className="us-small"><b>{t('为什么：')}</b>{s.why}</p>:null}
   <p className="us-small"><b>{t('交什么：')}</b>{(s.expected_artifact?.fields as string[]|undefined)?.map((field,_i,fields)=>artifactFieldLabel(field,fields)??field).join(currentLang()==='en'?', ':'、')||'—'}</p>
   {s.example&&!draft.teaching?.independent_steps.includes(s.id)?<div className="us-small"><b>{t('示范：')}</b><pre className="ug-pre">{s.example}</pre></div>:null}
   {crit(s,rubric).length?<div className="us-small"><b>{t('完成标准：')}</b><ol>{crit(s,rubric).map((r:any)=><li key={r.id}>{r.criterion}</li>)}</ol></div>:<p className="us-small pj-muted">{t('这一步按程序检查（必填项或表格），不按评分标准复核。')}</p>}
   {s.failure_help?<p className="us-small"><b>{t('做不下去时：')}</b>{s.failure_help}</p>:null}
  </li>)}</ol>
 </div>;
}

/** The versions learners chose to send back, for each published version, read against that version's criteria. */
export function HandIns({skill}:{skill:any}){
 const vs:any[]=(skill.versions??[]).filter((v:any)=>!v.sharedFrom);
 if(!vs.length)return <Empty title={t('还没有发布的版本')}><p>{t('发布一个固定版本并分享给学员后，学员主动交来的作品会在这里。')}</p></Empty>;
 return <div className="usg-handins"><h2 className="us-h2">{t('学员交来的作品')}</h2>
  <p className="pj-muted us-small">{t('学员的作品和反馈都在学员自己的空间里；只有学员点了「交给老师看」的那一版会出现在这里，你看不到别的。')}</p>
  {vs.map(v=><VersionHandIns key={v.id} v={v}/>)}</div>;
}
function VersionHandIns({v}:{v:any}){
 const r=useU<{handins:HandIn[]}>(`/skill-versions/${v.id}/handins`,[v.id]);
 const {reload}=r;
 useEffect(()=>{const refresh=()=>void reload();window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[reload]);
 const returnHandIn:OnReturnHandIn=async(handinId,input)=>{
  const result=await u<{teacherReview:TeacherReview}>('POST',`/skill-versions/${v.id}/handins/${handinId}/review`,input);
  return result.teacherReview;
 };
 return <Section title={t('版本 {v}',{v:v.version})}>
  <ErrorBox error={r.error} onRetry={()=>void r.reload()}/>{!r.data&&!r.error?<Loading/>:null}
  {r.data?<TeacherHandInList handins={r.data.handins} teachingVersion={v.version} onReturn={returnHandIn} onRefresh={reload}/>:null}
 </Section>;
}

export function TeacherHandInList({handins,teachingVersion,onReturn,onRefresh,workLang,renderResponse}:{
 handins:HandIn[];teachingVersion:string;onReturn:OnReturnHandIn;onRefresh?:()=>Promise<void>;workLang?:string;renderResponse?:(handin:HandIn)=>ReactNode;
}){
 if(!handins.length)return <p className="pj-muted us-small">{t('这个版本还没有学员交来作品。')}</p>;
 return <ul className="usg-hand-list">{handins.map(x=>{
   const feedback=x.feedback??[];
   const fields=Object.keys(x.fields);
   const rubricReviews=feedback.filter(f=>f.by!=='machine_rule');
   const rubricFindings=rubricReviews.flatMap(f=>f.findings??[]);
   // A hand-in keeps the feedback at the time of sending. It does not include individual rubric levels.
   const reviewed=rubricReviews.some(f=>f.result==='pass'||f.result==='needs_revision');
   return <li key={x.id} className="usg-hand">
   <p><b>{t('学员 {who}',{who:x.learner})}</b> · {t('第 {n} 版',{n:x.n})}{x.aiDrafted?' · '+t('标为 AI 代拟'):''} <span className="pj-muted us-small">{t('收到这一版')} <When at={x.sentAt}/></span></p>
   <p className="pj-muted us-small">{t('教学版本 {v}',{v:teachingVersion})} · <HandInReference id={x.id}/></p>
   <p className="us-small pj-muted">{x.instruction}</p>
   <TeachingAttemptEvidence attempt={x}/>
   <dl className="u-kv">{Object.entries(x.fields).filter(([,val])=>String(val).trim()).map(([k,val])=><div key={k} className="ug-kvrow"><dt>{artifactFieldLabel(k,fields)??k}</dt><dd className="ug-pre" lang={workLang}>{val}</dd></div>)}</dl>
   {x.criteria?.length?<div className="us-small"><b>{t('交来时的评分标准与反馈')}</b><ol>{x.criteria.map(c=>{
    const finding=rubricFindings.find(f=>f.criterion===c.criterion);
    return <li key={c.id}>{c.criterion} — {finding?<span className="pj-warn">{t('还差：')}{finding.problem}{finding.quote?<> <q>{finding.quote}</q></>:null}</span>:<span className="pj-muted">{reviewed?t('未记录此项评价'):t('未评分')}</span>}</li>;
   })}</ol></div>:null}
   {[...feedback].sort((a,b)=>(a.by==='model_review'?0:1)-(b.by==='model_review'?0:1)).map((f,i)=><p key={i} className="us-small"><b>{t(BY_LABEL[f.by]??f.by)}</b> <Badge state={f.result} label={t(RESULT_LABEL[f.result]??'状态未知')}/> {f.message&&f.result!=='pass'?<span>{tx(f.message)}</span>:null}{f.achieved?<>{t('这一版已经做到：')}{f.achieved}</>:null}{f.focus?<> · {t('最影响下一步的一点：')}{f.focus.point}</>:null}</p>)}
   {renderResponse?renderResponse(x):<ReturnHandIn handin={x} onReturn={onReturn} onRefresh={onRefresh}/>}
  </li>;})}</ul>
}

function ReturnHandIn({handin,onReturn,onRefresh}:{handin:HandIn;onReturn:OnReturnHandIn;onRefresh?:()=>Promise<void>}){
 const [open,setOpen]=useState(false);
 const [field,setField]=useState('');
 const [comment,setComment]=useState('');
 const [saving,setSaving]=useState(false);
 const [saved,setSaved]=useState<TeacherReview|null>(null);
 const [err,setErr]=useState<UError|null>(null);
 const input=useRef<HTMLTextAreaElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const fields=Object.keys(handin.fields);
 const review=handin.teacherReview??saved;
 useEffect(()=>{if(open)input.current?.focus();},[open]);
 const cancel=()=>{setOpen(false);setErr(null);requestAnimationFrame(()=>trigger.current?.focus());};
 const submit=async(e:FormEvent)=>{
  e.preventDefault();
  if(saving||!comment.trim())return;
  setSaving(true);setErr(null);
  try{
   const review=await onReturn(handin.id,{field:field||null,comment});
   setSaved(review);setOpen(false);await onRefresh?.();
  }catch(x){setErr(x as UError);await onRefresh?.();}
  finally{setSaving(false);}
 };
 if(review)return <section className="usg-returned" aria-label={t('退回意见')}>
  <p className="us-small" role="status"><b>{t('已退回第 {n} 版',{n:handin.n})}</b> · <When at={review.returnedAt}/></p>
  {review.field?<p className="us-small pj-muted">{t('对应字段：{field}',{field:artifactFieldLabel(review.field,fields)??review.field})}</p>:null}
  <p className="ug-pre">{review.comment}</p>
 </section>;
 return <div className="usg-returned">
  {open?<form className="ug-form" onSubmit={e=>void submit(e)}>
   <label className="pj-field"><span>{t('对应的作品字段')}</span>
    <select value={field} onChange={e=>setField(e.target.value)} disabled={saving}>
     <option value="">{t('整份作品')}</option>
     {fields.map(k=><option key={k} value={k}>{artifactFieldLabel(k,fields)??k}</option>)}
    </select>
   </label>
   <label className="pj-field"><span>{t('给学生的修改意见')}</span>
    <textarea ref={input} rows={4} required maxLength={2000} value={comment} disabled={saving} onChange={e=>setComment(e.target.value)}/>
   </label>
   <p className="pj-muted us-small">{t('意见会显示在学生的第 {n} 版下。学生在原练习里修改后，可以选择再交一版。',{n:handin.n})}</p>
   <div className="u-actions">
    <button type="submit" className="pj-btn primary" disabled={saving||!comment.trim()}>{saving?t('正在退回…'):t('退回第 {n} 版',{n:handin.n})}</button>
    <button type="button" className="pj-btn quiet" disabled={saving} onClick={cancel}>{t('取消')}</button>
   </div>
   <ErrorBox error={err}/>
  </form>:<button ref={trigger} type="button" className="pj-btn" onClick={()=>setOpen(true)}>{t('写意见并退回')}</button>}
 </div>;
}

/** 续五: the shared 日本升学 Skills, for a teacher to look at and draft a practice from. */
export function TeachRefs({go}:{go:Go}){
 const [busy,setBusy]=useState<string|null>(null),[err,setErr]=useState<UError|null>(null);
 const [refreshKey,setRefreshKey]=useState(0);
 const space=useSpace();
 const stats=useU<{canImport:boolean}>(space==='real'?'/ref/stats':null);
 const draft=async(kind:JapanRefKind,id:string,rev?:number)=>{setBusy(id);setErr(null);try{const r=await u<{skillId:string}>('POST','/skills/drafts',{from:'library',ref:{kind,id,rev}},{idem:newKey()});go('#/studio/'+r.skillId);}catch(e){setErr(e as UError);}finally{setBusy(null);}};
 return <div className="pj-page uj-page">
  <p className="us-crumb"><a href="#/" onClick={e=>{e.preventDefault();go('#/');}}>{t('← 我的教学技能')}</a></p>
  <header><h1>{t('共享的日本升学 Skill')}</h1>
   <p className="pj-muted">{t('和学生端使用同一批院校与研究室资料。用它起草练习时，保留来源和版本。发布给学员前，请确认自己有权使用相关资料。')}</p></header>
  {space==='real'&&stats.data?.canImport?<CatalogImport onCatalogChange={()=>setRefreshKey(n=>n+1)}/>:null}
  <ErrorBox error={err}/>{busy?<p role="status" className="us-small">{t('正在起草…')}</p>:null}
  <Finder pickSkill refreshKey={refreshKey} label={t('用它起草我的练习')} onChoose={r=>void draft(r.kind,r.id,r.rev)} allowFaculty/>
  <p className="pj-muted us-small">{t('学生端看同一条：在「准备日本升学」里按校名、研究室名或 Skill ID 查。')}</p>
 </div>;
}
export {SkillDetail};
