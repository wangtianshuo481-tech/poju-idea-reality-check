'use client';

import {useRef,useState,type FormEvent} from 'react';
import {keep,t} from '../poju/poju-i18n';
import {HandInReceipt,StudentHandIn,TeacherReturnedWork,type HandInWork} from '../unified/u-guide';
import {TeacherHandInList,type HandIn} from '../unified/u-studio-guide';
import type {TeacherHandInReceipt,TeacherReview} from '../../lib/unified/domain';
import '../unified/u-studio.css';
import './review-demo.css';

const EXAMPLE={
 sample_email_subject:keep('研究室見学のお願い'),
 sample_email_body:keep('青海研究室 ご担当の先生\n\n大学院で薄膜材料について研究したいと考えています。研究室について詳しく教えていただけますか。\n\nどうぞよろしくお願いいたします。\n学習者 A'),
};
const TEACHING_VERSION='1.0.0';
type Role='learner'|'teacher';
type ExampleField=keyof typeof EXAMPLE;

// Everything below lives in this rehearsal's component state. Both roles are views over the sample, not identities.
export default function ReviewDemo(){
 const [role,setRole]=useState<Role>('learner');
 const [draft,setDraft]=useState({...EXAMPLE});
 const [editing,setEditing]=useState(true);
 const [versions,setVersions]=useState<HandInWork[]>([]);
 const subject=useRef<HTMLInputElement>(null);
 const body=useRef<HTMLTextAreaElement>(null);
 const savedHeading=useRef<HTMLHeadingElement>(null);
 const latest=versions.at(-1);
 const sent=versions.filter(a=>a.handIn!==null);
 const lastSent=sent.at(-1);
 const returned=lastSent?.handIn?.teacherReview?lastSent:undefined;
 const next=(latest?.n??0)+1;
 const method={version:TEACHING_VERSION,author:t('演练老师')};
 const workTitle=t('给研究室写第一封邮件');
 const inbox:HandIn[]=sent.toReversed().flatMap(a=>a.handIn?[{
  id:a.handIn.id,learner:t('学生 A（演练）'),n:a.n,aiDrafted:false,sentAt:a.handIn.sentAt,
  instruction:workTitle,fields:a.fields,teacherReview:a.handIn.teacherReview,
 }]:[]);

 function reset(){
  setDraft({...EXAMPLE});setVersions([]);setEditing(true);setRole('learner');
  requestAnimationFrame(()=>subject.current?.focus());
 }
 function change(field:ExampleField,value:string){setDraft(current=>({...current,[field]:value}));}
 function save(e:FormEvent){
  e.preventDefault();
  if(!editing||!draft.sample_email_subject.trim()||!draft.sample_email_body.trim())return;
  setVersions(current=>[...current,{id:`practice-version-${next}`,n:next,fields:{...draft},handIn:null}]);
  setEditing(false);
  requestAnimationFrame(()=>savedHeading.current?.focus());
 }
 async function send(a:HandInWork):Promise<TeacherHandInReceipt>{
  if(a.handIn)return a.handIn;
  const receipt={id:`PRACTICE-${a.n}`,sentAt:new Date().toISOString(),teacherName:method.author,teachingVersion:method.version,teacherReview:null};
  setVersions(current=>current.map(v=>v.id===a.id?{...v,handIn:receipt}:v));
  return receipt;
 }
 async function returnWork(id:string,input:{comment:string;field:string|null}):Promise<TeacherReview>{
  const review={id:`review-${id}`,comment:input.comment.trim(),field:input.field,returnedAt:new Date().toISOString()};
  setVersions(current=>current.map(a=>a.handIn?.id===id?{...a,handIn:{...a.handIn,teacherReview:review}}:a));
  return review;
 }
 async function revise(a:HandInWork){
  setDraft({sample_email_subject:a.fields.sample_email_subject,sample_email_body:a.fields.sample_email_body});
  setEditing(true);
  const field=a.handIn?.teacherReview?.field;
  requestAnimationFrame(()=>{(field==='sample_email_subject'?subject:body).current?.focus();});
 }

 return <div className="pj-page pd-home rd-page">
  <header className="rd-heading">
   <a href="#/studio">{t('← 我的教学技能')}</a>
   <h1>{t('体验师生评阅')}</h1>
   <p><strong>{t('演练样例')}</strong> · {t('用一封日文研究室联系邮件走完交件、退回和再交。')}</p>
   <p className="pj-muted us-small">{t('两个视角共用这份虚构样例。内容只保留在本页，离开或刷新后清空。')}</p>
  </header>
  <div className="rd-toolbar">
   <div className="rd-roles" role="group" aria-label={t('切换演练视角')}>
    <button type="button" className="pj-btn quiet" aria-pressed={role==='learner'} onClick={()=>setRole('learner')}>{t('学生视角')}</button>
    <button type="button" className="pj-btn quiet" aria-pressed={role==='teacher'} onClick={()=>setRole('teacher')}>{t('老师视角')}</button>
   </div>
   <button type="button" className="pj-link" onClick={reset}>{t('重新开始演练')}</button>
  </div>
  {role==='learner'?<section className="pd-card rd-panel" aria-labelledby="rd-learner-heading">
   <h2 id="rd-learner-heading">{workTitle}</h2>
   {returned?<TeacherReturnedWork a={returned} onRevise={!editing&&latest?.id===returned.id?()=>revise(returned):undefined}/>:null}
   {editing?<form className="ug-form rd-compose" onSubmit={save}>
    <label className="pj-field"><span>{t('邮件标题')}</span>
     <input ref={subject} lang="ja" value={draft.sample_email_subject} onChange={e=>change('sample_email_subject',e.target.value)} required maxLength={200}/>
    </label>
    <label className="pj-field"><span>{t('邮件正文')}</span>
     <textarea ref={body} lang="ja" value={draft.sample_email_body} onChange={e=>change('sample_email_body',e.target.value)} required rows={7} maxLength={4000}/>
    </label>
    <button type="submit" className="pj-btn primary" disabled={!draft.sample_email_subject.trim()||!draft.sample_email_body.trim()}>{t('保存第 {n} 版',{n:next})}</button>
   </form>:null}
   {latest&&!editing?<section className="rd-delivery" aria-labelledby="rd-delivery-heading">
    <h3 id="rd-delivery-heading" tabIndex={-1} ref={savedHeading}>{t('给老师的作品')}</h3>
    {!latest.handIn?<p className="pj-muted us-small">{t('第 {n} 版已保存在本次演练里，还没交给老师。',{n:latest.n})}</p>:null}
    <StudentHandIn key={latest.id} a={latest} method={method} onSend={()=>send(latest)} workLang="ja"/>
    {latest.handIn?<p className="rd-next"><button type="button" className="pj-btn" onClick={()=>setRole('teacher')}>{t('去老师视角看收件')}</button></p>:null}
   </section>:null}
   {sent.some(a=>a.id!==latest?.id)?<details className="rd-history"><summary>{t('此前提交的版本')}</summary>
    {sent.map(a=>a.id!==latest?.id&&a.handIn?<div key={a.id}>
     <HandInReceipt a={a} receipt={a.handIn} showWork workLang="ja"/>
     {a.id!==returned?.id?<TeacherReturnedWork a={a}/>:null}
    </div>:null)}
   </details>:null}
  </section>:<section className="pd-card rd-panel" aria-labelledby="rd-teacher-heading">
   <h2 id="rd-teacher-heading">{t('学员交来的作品')}</h2>
   {inbox.length?<>
    {!inbox[0].teacherReview?<p className="pj-muted us-small">{t('试着选「邮件正文」，请学生把想问的事写成一个具体问题。')}</p>:<p className="rd-next"><button type="button" className="pj-btn" onClick={()=>setRole('learner')}>{t('去学生视角看意见')}</button></p>}
    <TeacherHandInList handins={inbox} teachingVersion={TEACHING_VERSION} onReturn={returnWork} workLang="ja"/>
   </>:<p className="pj-muted">{t('还没有收到作品。学生确认交给老师后，这里才会显示那一版。')}</p>}
  </section>}
 </div>;
}
