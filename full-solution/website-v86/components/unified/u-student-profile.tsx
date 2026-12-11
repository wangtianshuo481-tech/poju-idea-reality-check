'use client';
import {useEffect,useRef,useState} from 'react';
import {t} from '../poju/poju-i18n';
import {u,useU,newKey,localDraftScope,type UError} from './u-api';
import {ErrorBox} from './u-kit';
import {registerNavigationGuard} from './u-navigation-guard';
import {studentProfileSchema,STUDENT_OPTIONS,emptyStudentProfile,type StudentProfile} from '../../lib/unified/student-admissions';
type Saved={version:number;profile:StudentProfile};
const read=(key:string)=>{try{const v=JSON.parse(localStorage.getItem(key)||'null');return v&&Date.now()-v.at<7*86400000?v:null;}catch{return null;}};
export function StudentProfileForm({saved,onDone,onFiles}:{saved:Saved;onDone:()=>Promise<void>;onFiles:()=>void}){
 const materials=useU<any>('/materials');
 const scope=localDraftScope('student-profile','primary'),initial=useRef(read(scope));
 const pending=useRef<{key:string;body:Saved}|null>((()=>{const p=read(scope+':pending');return p&&typeof p.key==='string'&&Number.isInteger(p.body?.version)&&studentProfileSchema.safeParse(p.body?.profile).success?p:null;})());
 const cached=studentProfileSchema.safeParse(initial.current?.draft),expected=useRef(pending.current?.body.version??(cached.success&&Number.isInteger(initial.current?.baseVersion)?initial.current.baseVersion:saved.version));
 const [value,setValue]=useState<StudentProfile>(()=>pending.current?studentProfileSchema.parse(pending.current.body.profile):cached.success?cached.data:saved.profile);
 const [page,setPage]=useState(0),[dirty,setDirty]=useState(cached.success),[busy,setBusy]=useState(false),[error,setError]=useState<UError|null>(null);
 const lock=useRef(false),dirtyRef=useRef(dirty);dirtyRef.current=dirty||!!pending.current;
 useEffect(()=>registerNavigationGuard(()=>!dirtyRef.current||confirm(t('资料尚未保存，仍要离开吗？'))),[]);
 useEffect(()=>{const fn=(e:BeforeUnloadEvent)=>{if(dirtyRef.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',fn);return()=>window.removeEventListener('beforeunload',fn);},[]);
 const change=(next:StudentProfile)=>{setValue(next);setDirty(true);try{localStorage.setItem(scope,JSON.stringify({at:Date.now(),baseVersion:expected.current,draft:next}));}catch{}};
 const set=(key:keyof StudentProfile,next:any)=>change({...value,[key]:next});
 const save=async()=>{
  if(lock.current)return false;lock.current=true;setBusy(true);setError(null);
  pending.current??={key:newKey(),body:{version:expected.current,profile:{...value,completed:true}}};
  try{localStorage.setItem(scope+':pending',JSON.stringify({...pending.current,at:Date.now()}));}catch{}
  try{await u('PUT','/workspace/profile',pending.current.body,{idem:pending.current.key});pending.current=null;setDirty(false);dirtyRef.current=false;try{localStorage.removeItem(scope);localStorage.removeItem(scope+':pending');}catch{}await onDone();return true;}
  catch(x){const e=x as UError;if(!['NETWORK','UNKNOWN','IDEMPOTENCY_CONFLICT'].includes(e.code)){pending.current=null;try{localStorage.removeItem(scope+':pending');}catch{}}setError(e);return false;}finally{lock.current=false;setBusy(false);}
 };
 const disabled=busy||!!pending.current;
 const select=(key:keyof StudentProfile,label:string,options:keyof typeof STUDENT_OPTIONS)=><label>{t(label)}<select value={String(value[key])} disabled={disabled} onChange={e=>set(key,e.target.value)}><option value="">{t('暂不填写')}</option>{STUDENT_OPTIONS[options].map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}</select></label>;
 const input=(key:keyof StudentProfile,label:string,max:number,type='text')=><label>{t(label)}<input type={type} value={String(value[key])} disabled={disabled} maxLength={max} onChange={e=>set(key,e.target.value)}/></label>;
 const steps=['升学方向','目前情况','成绩与经历','希望的条件'];
 return <section className="sa-profile" aria-labelledby="sa-profile-title">
  <header><p className="sa-eyebrow">{t('我的升学档案')}</p><h1 id="sa-profile-title">{t(saved.profile.completed?'更新你的准备情况':'从你的目标开始')}</h1><p>{t('知道的选一下，不确定的可以留空。以后随时修改，不需要先决定学校。')}</p></header>
  <nav className="sa-profile-tabs" aria-label={t('个人资料分区')}>{steps.map((label,i)=><button type="button" key={label} aria-current={page===i?'step':undefined} onClick={()=>setPage(i)}>{t(label)}</button>)}</nav>
  <form onSubmit={e=>{e.preventDefault();void save();}}>
   <fieldset disabled={disabled}><legend className="sa-sr">{t(steps[page])}</legend>
   {page===0?<div className="sa-fields">
    {select('target','你希望申请的课程','target')}{select('first','接下来想先做什么','first')}
    {select('field','感兴趣的学科方向','field')}{input('intake','希望入学的年月（可选）',7,'month')}
    {input('consideredSchool','已考虑的大学、研究室或导师（可选）',240)}
    <label className="sa-span">{t('你的目标或其他想法（可选）')}<textarea value={value.goal} rows={3} maxLength={1000} onChange={e=>set('goal',e.target.value)}/></label>
   </div>:null}
   {page===1?<div className="sa-fields">
    {select('education','目前在读或已完成的教育阶段','education')}{input('graduation','已毕业或预计毕业的年月（可选）',7,'month')}
    {input('currentSchool','目前或最近就读的学校（可选）',160)}{input('currentMajor','目前或最近就读的专业（可选）',160)}
    <p className="sa-span pj-muted">{t('这里记录的是你目前的情况；想申请的课程在“升学方向”里选择。')}</p>
   </div>:null}
   {page===2?<>
    <div className="sa-fields">{input('gpa','已有 GPA 或平均成绩（可选）',80)}{input('gpaScale','成绩满分或计分制（可选）',80)}</div>
    <h2>{t('语言与考试成绩')}</h2><p className="pj-muted">{t('尚未参加或等待出分也可以记录，不会影响进入工作台。')}</p>
    {value.exams.map((exam,i)=><div className="sa-exam" key={i}>
     <label>{t('考试')}<select value={exam.type} onChange={e=>set('exams',value.exams.map((x,j)=>j===i?{...x,type:e.target.value,score:''}:x))}>{STUDENT_OPTIONS.exam.map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}</select></label>
     <label>{t('准备情况')}<select value={exam.status} onChange={e=>set('exams',value.exams.map((x,j)=>j===i?{...x,status:e.target.value}:x))}>{STUDENT_OPTIONS.examState.map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}</select></label>
     <label>{t('成绩或等级（可选）')}{exam.type==='JLPT'?<select value={exam.score} onChange={e=>set('exams',value.exams.map((x,j)=>j===i?{...x,score:e.target.value}:x))}><option value="">{t('暂不填写')}</option>{['N1','N2','N3','N4','N5'].map(n=><option key={n}>{n}</option>)}</select>:<input value={exam.score} maxLength={200} onChange={e=>set('exams',value.exams.map((x,j)=>j===i?{...x,score:e.target.value}:x))}/>}</label>
     <label>{t('考试年月（可选）')}<input type="month" value={exam.date} onChange={e=>set('exams',value.exams.map((x,j)=>j===i?{...x,date:e.target.value}:x))}/></label>
     <button className="pj-btn quiet" type="button" onClick={()=>set('exams',value.exams.filter((_,j)=>j!==i))}>{t('移除')}</button>
    </div>)}
    <button type="button" className="pj-btn" disabled={value.exams.length>=10} onClick={()=>set('exams',[...value.exams,{type:'JLPT',status:'not-taken',score:'',date:''}])}>{t('添加一项考试')}</button>
    <div className="sa-fields sa-spaced"><label className="sa-span">{t('研究兴趣、技能或关键词（可选）')}<textarea rows={2} value={value.interests} maxLength={1000} onChange={e=>set('interests',e.target.value)}/></label>
     <label className="sa-span">{t('研究、工作、留学或作品经历（可选）')}<textarea rows={3} value={value.experience} maxLength={2000} onChange={e=>set('experience',e.target.value)}/></label></div>
    <h2>{t('用于指导的本人文件（最多 3 份）')}</h2><p className="pj-muted sa-small">{t('先在资料库上传成绩单或履历，再在这里选择；文件不会自动发给学校。')}</p>
    {(materials.data?.materials??[]).filter((m:any)=>m.license==='own_work'&&m.parse?.state==='parsed').map((m:any)=><label className="u-check sa-file-option" key={m.id}><input type="checkbox" checked={value.materialIds.includes(m.id)} disabled={disabled||!value.materialIds.includes(m.id)&&value.materialIds.length>=3} onChange={e=>set('materialIds',e.target.checked?[...value.materialIds,m.id]:value.materialIds.filter(id=>id!==m.id))}/>{m.title}</label>)}
    <ErrorBox error={materials.error} onRetry={materials.reload}/>
   </>:null}
   {page===3?<div className="sa-fields">
    {select('language','希望的授课语言','language')}{select('region','希望的地区','region')}{select('budget','可考虑的年度总预算','budget')}
    <label>{t('是否需要奖学金或学费支持')}<select value={value.funding} onChange={e=>set('funding',e.target.value)}><option value="">{t('暂不填写')}</option><option value="yes">{t('需要')}</option><option value="no">{t('暂不需要')}</option><option value="unsure">{t('尚未确定')}</option></select></label>
    <label className="sa-span">{t('时间、生活安排或其他需要考虑的条件（可选）')}<textarea rows={3} value={value.constraints} maxLength={1000} onChange={e=>set('constraints',e.target.value)}/></label>
   </div>:null}
   </fieldset>
   <label className="u-check sa-consent"><input type="checkbox" checked={value.allowAI} disabled={disabled} onChange={e=>set('allowAI',e.target.checked)}/>{t('在升学对话中使用这份资料，减少重复提问。')}</label>
   <p className="pj-muted sa-small">{t('资料只保存在你的账户。不会自动发送给大学、导师或报名系统。')}</p>
   {pending.current?<p role="status">{t('上次保存结果尚未确认，请先确认原请求。')}</p>:null}
   <ErrorBox error={error} onRetry={error?.code==='VERSION_CONFLICT'?async()=>{try{const current=await u<Saved>('GET','/workspace/profile');expected.current=current.version;setValue(current.profile);setDirty(false);setError(null);try{localStorage.removeItem(scope);}catch{}}catch(e){setError(e as UError);}}:undefined}/>
   <div className="sa-form-actions">
    {page>0?<button type="button" className="pj-btn" disabled={disabled} onClick={()=>setPage(page-1)}>{t('上一步')}</button>:null}
    {page<3?<button type="button" className="pj-btn" disabled={disabled} onClick={()=>setPage(page+1)}>{t('继续填写')}</button>:null}
    <button type="submit" className="pj-btn primary" disabled={busy}>{t(pending.current?'确认上次保存结果':'保存并进入工作台')}</button>
    {!saved.profile.completed?<button type="button" className="pj-link" disabled={disabled} onClick={()=>void save()}>{t('稍后完善，先进入工作台')}</button>:null}
   </div>
   <button type="button" className="pj-link sa-spaced" disabled={busy||!!pending.current} onClick={()=>void save().then(ok=>{if(ok)onFiles();})}>{t('保存并添加成绩单、履历或其他文件')}</button>
  </form>
 </section>;
}
