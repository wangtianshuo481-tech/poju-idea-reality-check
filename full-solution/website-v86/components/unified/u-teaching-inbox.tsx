'use client';
import {useEffect,useId,useState} from 'react';
import {t} from '../poju/poju-i18n';
import {useU,localDraftScope} from './u-api';
import {useShelfWrite} from './u-shelf-write';
import {DemoBanner,ErrorBox,Empty,Loading,When} from './u-kit';
import {TeacherHandInList} from './u-studio-guide';
import {inboxQueryFrom,inboxQueryString,inboxListHref,inboxWorkHref,reviewResponseSchema,type InboxQuery} from '../../lib/unified/teaching-inbox';
import './u-teaching-inbox.css';

const stateLabel=(state:string)=>state==='returned'?'已发回反馈':'待评阅';
type Go=(hash:string)=>void;
function useFocusRefresh(reload:()=>Promise<void>){useEffect(()=>{const refresh=()=>void reload();window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[reload]);}
export function TeachingInbox({search='',go}:{search?:string;go:Go}){
 const query=inboxQueryFrom(search),q=useU<any>('/teaching/inbox?'+inboxQueryString(query));useFocusRefresh(q.reload);
 const [filters,setFilters]=useState(query),data=q.data;
 const courses=[...new Map((data?.versions??[]).map((v:any)=>[v.skillId,{id:v.skillId,title:v.title}])).values()] as {id:string;title:string}[];
 const versions=(data?.versions??[]).filter((v:any)=>filters.skill==='all'||v.skillId===filters.skill);
 const apply=(next:InboxQuery)=>go(inboxListHref(next));
 return <div className="pj-page uti-page"><DemoBanner/>
  <p><a href="#/studio">{t('返回创作台')}</a></p><header className="uti-heading"><div><h1>{t('作品收件箱')}</h1><p className="pj-muted">{t('集中评阅学员主动交来的作品，按 Skill、固定版本和反馈状态查找。')}</p></div><button type="button" className="pj-btn quiet" onClick={()=>void q.reload()}>{t('刷新收件箱')}</button></header>
  <p className="pj-muted us-small">{t('只显示学员明确交给你的这一版作品；未提交的草稿、私人笔记和答疑不会显示。')}</p>
  {data?<div className="uti-counts" role="group" aria-label={t('当前筛选范围的作品统计')}>
   {(['pending','returned','all'] as const).map(status=><button type="button" key={status} className={'uti-count'+(query.status===status?' selected':'')} aria-pressed={query.status===status} onClick={()=>apply({...query,status,offset:0})}><span>{t(status==='all'?'已收到的作品':stateLabel(status))}</span><b>{status==='all'?data.stats.received:status==='pending'?data.stats.pending:data.stats.returned}</b></button>)}
   <div className="uti-count"><span>{t('主动提交的学员')}</span><b>{data.stats.learners}</b></div>
  </div>:null}
  <form className="uti-filters" onSubmit={e=>{e.preventDefault();apply({...filters,offset:0});}}>
   <label>{t('搜索学员、Skill 或步骤')}<input maxLength={100} value={filters.q} onChange={e=>setFilters({...filters,q:e.target.value})}/></label>
   <label>{t('教学 Skill')}<select value={filters.skill} onChange={e=>setFilters({...filters,skill:e.target.value,version:'all'})}><option value="all">{t('全部教学 Skill')}</option>{filters.skill!=='all'&&!courses.some(s=>s.id===filters.skill)?<option value={filters.skill}>{t('当前选择的 Skill')}</option>:null}{courses.map(skill=><option key={skill.id} value={skill.id}>{skill.title}</option>)}</select></label>
   <label>{t('固定教学版本')}<select value={filters.version} onChange={e=>setFilters({...filters,version:e.target.value})}><option value="all">{t('全部教学版本')}</option>{filters.version!=='all'&&!versions.some((v:any)=>v.id===filters.version)?<option value={filters.version}>{t('当前选择的版本')}</option>:null}{versions.map((version:any)=><option key={version.id} value={version.id}>{version.title} · v{version.label}</option>)}</select></label>
   <label>{t('评阅状态')}<select value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value as InboxQuery['status']})}><option value="pending">{t('待评阅')}</option><option value="returned">{t('已发回反馈')}</option><option value="all">{t('全部状态')}</option></select></label>
   <label>{t('收到时间顺序')}<select value={filters.sort} onChange={e=>setFilters({...filters,sort:e.target.value as InboxQuery['sort']})}><option value="oldest">{t('先处理最早收到的')}</option><option value="newest">{t('最新收到的在前')}</option></select></label>
   <div className="u-actions"><button className="pj-btn primary" type="submit">{t('筛选作品')}</button><button className="pj-btn quiet" type="button" onClick={()=>apply(inboxQueryFrom(''))}>{t('清除作品筛选')}</button></div>
  </form>
  {data?.optionsTruncated?<p className="pj-muted us-small">{t('版本筛选列出最近收到作品的 500 个版本，其他记录仍可通过搜索和分页查找。')}</p>:null}
  <p className="pj-muted us-small">{t('统计只覆盖已收到的作品，不代表全部学员的进度、成绩或学习效果。')}</p><ErrorBox error={q.error} onRetry={q.reload}/>{!data&&!q.error?<Loading/>:null}
  {data&&!data.items.length?<Empty title={t(query.status==='pending'?'当前没有待评阅作品':'当前筛选下没有作品')}><p>{t('学生用老师分享的固定 Skill 完成练习后，需要主动点击「交给老师看」。这里才会收到。')}</p><a href="#/studio">{t('管理教学 Skill 与分享')}</a></Empty>:null}
  <ul className="uti-work-list">{data?.items.map((item:any)=><li key={item.versionId+':'+item.id} className="uti-work"><div><span className={'uti-state '+item.status}>{t(stateLabel(item.status))}</span><h2><a href={inboxWorkHref(query,item.versionId,item.id)}>{item.title||t('（未命名）')}</a></h2><p>{t('学员 {who}',{who:item.learner})} · {t('第 {n} 版',{n:item.n})} · {t('教学版本 {v}',{v:item.versionLabel})}</p><p className="uti-instruction">{item.instruction}</p><p className="pj-muted us-small">{t('收到这一版')} <When at={item.sentAt}/>{item.returnedAt?<> · {t('反馈发回于')} <When at={item.returnedAt}/></>:null}</p></div><a className="pj-btn" href={inboxWorkHref(query,item.versionId,item.id)}>{t(item.status==='pending'?'打开并评阅':'查看作品与反馈')}</a></li>)}</ul>
  {data?<div className="uti-pagination"><p role="status">{t('符合条件的作品：{n} 份',{n:data.total})}</p><div className="u-actions"><button type="button" className="pj-btn quiet" disabled={!query.offset} onClick={()=>apply({...query,offset:Math.max(0,query.offset-data.limit)})}>{t('上一页')}</button><button type="button" className="pj-btn quiet" disabled={query.offset+data.items.length>=data.total||query.offset+data.limit>10000} onClick={()=>apply({...query,offset:query.offset+data.limit})}>{t('下一页')}</button></div></div>:null}
 </div>;
}
export function TeachingInboxWork({versionId,handinId,search=''}:{versionId:string;handinId:string;search?:string}){
 const query=inboxQueryFrom(search),q=useU<any>(`/teaching/inbox/${versionId}/${handinId}`);useFocusRefresh(q.reload);
 const data=q.error&&['NOT_FOUND','FORBIDDEN','UNAUTHENTICATED'].includes(q.error.code)?null:q.data;
 return <div className="pj-page uti-page"><DemoBanner/><p><a href={inboxListHref(query)}>{t('返回作品收件箱')}</a></p><header className="uti-heading"><div><h1>{t('评阅这一版作品')}</h1>{data?<p>{data.version.title} · v{data.version.label}</p>:null}</div><button type="button" className="pj-btn quiet" onClick={()=>void q.reload()}>{t('刷新收到的作品')}</button></header>
  <ErrorBox error={q.error} onRetry={q.reload}/>{!data&&!q.error?<Loading/>:null}
  {data?<><p className="pj-muted us-small">{t('作品与完成标准按交来时的记录展示；老师反馈不会自动改分或把任务标为完成。')}</p><TeacherHandInList handins={[data.handin]} teachingVersion={data.version.label} onReturn={async()=>{throw Error('Separate review response required');}} renderResponse={()=>null}/></>:null}
  <TeachingInboxResponse key={localDraftScope('teacher-response',versionId+':'+handinId)} versionId={versionId} handinId={handinId} data={data} reload={q.reload}/>
  {data?<p><a className="pj-btn quiet" href={'#/studio/'+data.version.skillId+'/versions'}>{t('查看这个 Skill 的版本与分享')}</a></p>:null}
 </div>;
}
type Draft={handinVersion:number;field:string|null;comment:string};
function readDraft(key:string):Draft|null{try{const v=JSON.parse(localStorage.getItem(key)||'null');return Date.now()-v?.at<7*86400000&&Number.isInteger(v.data?.handinVersion)&&v.data.handinVersion>0&&typeof v.data.comment==='string'&&v.data.comment.length<=2000&&(v.data.field===null||typeof v.data.field==='string'&&v.data.field.length<=80)?v.data:null;}catch{return null;}}
function storeDraft(key:string,data:Draft|null){try{if(data===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify({at:Date.now(),data}));}catch{}}
export function TeachingInboxResponse({versionId,handinId,data,reload}:{versionId:string;handinId:string;data:any;reload:()=>Promise<void>}){
 const write=useShelfWrite('teacher-response:'+versionId+':'+handinId),draftKey=localDraftScope('teacher-response-draft',versionId+':'+handinId),heading=useId();
 const original=():Draft=>({handinVersion:data?.handinVersion??0,field:null,comment:''});
 const [draft,setDraft]=useState<Draft>(()=>readDraft(draftKey)??original()),[preview,setPreview]=useState(false),[sent,setSent]=useState<any>(null);
 const pending=reviewResponseSchema.safeParse(write.pendingRequest?.body),shown=write.uncertain&&pending.success?pending.data:draft,fields=Object.keys(data?.handin.fields??{}),review=data?.handin.teacherReview??sent;
 useEffect(()=>{if(!draft.handinVersion&&data?.handinVersion)setDraft(value=>({...value,handinVersion:data.handinVersion}));},[data?.handinVersion,draft.handinVersion]);
 useEffect(()=>{if(!write.uncertain&&draft.handinVersion&&!review)storeDraft(draftKey,draft);},[draftKey,draft,write.uncertain,!!review]);
 const change=(value:Partial<Draft>)=>{setPreview(false);setDraft(d=>({...d,...value}));};
 const send=async()=>{const result=await write.run({method:'POST',path:`/teaching/inbox/${versionId}/${handinId}/review`,body:draft});if(result!==undefined){storeDraft(draftKey,null);setSent(result.teacherReview);setPreview(false);await reload();}};
 if(!data&&!write.uncertain)return null;
 if(review&&!write.uncertain)return <section className="uti-response uti-returned" aria-labelledby={heading}><h2 id={heading}>{t('已发回给学员的反馈')}</h2>{review.field?<p>{t('反馈对应字段')}：{review.field}</p>:null}<p className="uti-prose">{review.comment}</p><p className="pj-muted us-small">{t('反馈发回于')} <When at={review.returnedAt}/></p><p className="pj-muted us-small">{t('这条反馈对应这一版提交，不能覆盖改写。学员交来新一版后，可继续评阅新作品。')}</p></section>;
 const frozen=write.busy||write.uncertain||preview;
 return <section className="uti-response" aria-labelledby={heading}><h2 id={heading}>{t('给这一版写反馈')}</h2><form onSubmit={e=>{e.preventDefault();if(write.uncertain||preview)void send();else setPreview(true);}}>
  <label>{t('反馈对应字段')}<select value={shown.field??''} disabled={frozen} onChange={e=>change({field:e.target.value||null})}><option value="">{t('针对整份作品')}</option>{shown.field&&!fields.includes(shown.field)?<option value={shown.field}>{shown.field}</option>:null}{fields.map(field=><option key={field} value={field}>{field}</option>)}</select></label>
  <label>{t('老师的具体反馈')}<textarea rows={5} maxLength={2000} value={shown.comment} disabled={frozen} placeholder={t('指出已经做到的内容、最需要修改的一处，以及下一步怎么做。')} onChange={e=>change({comment:e.target.value})}/></label>
  <p className="pj-muted us-small">{t('未发出的反馈只保存在当前浏览器，七天后清理。')}</p>
  {preview||write.uncertain?<div className="uti-confirm"><h3>{t('确认要发回的反馈')}</h3><p>{t('对应：{field}',{field:shown.field??t('整份作品')})}</p><p className="uti-prose">{shown.comment}</p><p className="pj-muted us-small">{t('发回后学员会在原任务中看到；不会自动发邮件或改变完成状态。')}</p></div>:null}
  <div className="u-actions"><button className="pj-btn primary" type="submit" disabled={write.busy||(!write.uncertain&&(!data||!draft.comment.trim()||!draft.handinVersion))}>{t(write.uncertain?'确认上次反馈发送结果':preview?'确认并发回给学员':'预览要发回的反馈')}</button>{preview&&!write.uncertain?<button className="pj-btn quiet" type="button" disabled={write.busy} onClick={()=>setPreview(false)}>{t('继续修改反馈')}</button>:null}<button className="pj-link" type="button" disabled={write.busy||write.uncertain} onClick={()=>{storeDraft(draftKey,null);setDraft(original());setPreview(false);}}>{t('放弃未发出的反馈')}</button></div>
  <ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?reload:undefined}/>
 </form></section>;
}
