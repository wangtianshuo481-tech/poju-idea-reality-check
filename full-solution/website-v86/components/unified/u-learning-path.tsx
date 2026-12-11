'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU,localDraftScope,type UError} from './u-api';
import {useShelfWrite} from './u-shelf-write';
import {DemoBanner,ErrorBox,Empty,Loading,When} from './u-kit';
import {LearnerContextFields,emptyLearnerContext,hasLearnerContext} from './u-learner-context';
import {ENTRY_LABEL} from '../../lib/unified/skill-schema';
import {pathEditSchema} from '../../lib/unified/learning-path';
import './u-learning-path.css';

type Go=(hash:string)=>void;
type BuilderDraft={title:string;goal:string;mode:'ordered'|'flexible';savedIds:string[]};
function readDraft(key:string){try{const v=JSON.parse(localStorage.getItem(key)||'null');return Date.now()-v?.at<7*86400000?v.data:null;}catch{return null;}}
function storeDraft(key:string,data:unknown){try{if(data===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify({at:Date.now(),data}));}catch{}}
function builderDraft(value:any):BuilderDraft{return{title:typeof value?.title==='string'?value.title.slice(0,160):'',goal:typeof value?.goal==='string'?value.goal.slice(0,1000):'',mode:value?.mode==='flexible'?'flexible':'ordered',savedIds:Array.isArray(value?.savedIds)?value.savedIds.filter((x:unknown)=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x)).slice(0,12):[]};}
const unitLabel=(state:string)=>({not_started:'尚未开始',active:'进行中',paused:'已暂缓',completed:'任务已完成',archived:'任务已归档',skipped:'已明确跳过',missing:'关联任务不可用'} as Record<string,string>)[state]??'关联任务不可用';
const pathLabel=(state:string)=>({active:'路线进行中',paused:'路线已暂停',archived:'路线已归档'} as Record<string,string>)[state]??state;
const workHref=(planId:string,pathId:string)=>'#/act/'+planId+'?learningPath='+pathId;
export function LearningPaths({go}:{go:Go}){
 const [archived,setArchived]=useState(false),q=useU<any>('/learning-paths'+(archived?'?state=archived':''));
 return <div className="pj-page ulp-page"><DemoBanner/>
  <header className="ulp-heading"><div><h1>{t('我的学习路线')}</h1><p className="pj-muted">{t('把几个可执行 Skill 连成阶段，按自己的目标安排顺序，接着已有任务继续。')}</p></div><a className="pj-btn quiet" href="#/act">{t('返回我的任务')}</a></header>
  <PathBuilder onDone={id=>go('#/paths/'+id)}/>
  <div className="ulp-list-toolbar"><label className="u-check"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/>{t('查看归档路线')}</label><button type="button" className="pj-link" onClick={()=>void q.reload()}>{t('刷新任务进度')}</button></div>
  <ErrorBox error={q.error} onRetry={q.reload}/>{!q.data&&!q.error?<Loading/>:null}
  {q.data&&!q.data.paths.length?<Empty title={t(archived?'还没有归档路线':'还没有学习路线')}><p>{t('先收藏想用的教学 Skill，再在这里组合。大学、研究室和导师资料仍可单独用于准备任务。')}</p><a className="pj-btn" href="#/library/saved">{t('打开我的收藏')}</a></Empty>:null}
  <ul className="ulp-path-list">{q.data?.paths.map((p:any)=><li className="ulp-path-card" key={p.id}><span className="pj-muted us-small">{t(pathLabel(p.state))} · {t(p.mode==='ordered'?'按顺序开始':'自由选择阶段')}</span><h2><a href={'#/paths/'+p.id}>{p.title}</a></h2><p className="ulp-prose">{p.goal}</p><Progress progress={p.progress}/><p className="pj-muted us-small">{t('更新于')} <When at={p.updatedAt}/></p><a className="pj-btn" href={'#/paths/'+p.id}>{t('打开学习路线')}</a></li>)}</ul>
 </div>;
}
function Progress({progress}:{progress:any}){return <p className="ulp-progress" role="status">{t('任务完成 {done}/{total} · 明确跳过 {skipped} 个阶段',{done:progress.completed,total:progress.total,skipped:progress.skipped})}</p>;}
export function PathBuilder({path,onDone}:{path?:any;onDone:(id:string)=>void}){
 const append=!!path,write=useShelfWrite('path-builder:'+(path?.id??'new')),draftKey=localDraftScope('learning-path-draft',path?.id??'new');
 const [draft,setDraft]=useState(()=>builderDraft(write.pendingRequest?.body??readDraft(draftKey))),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[collection,setCollection]=useState('all'),[offset,setOffset]=useState(0);
 const names=useRef(new Map<string,string>()),heading=useId();
 const q=useU<any>('/learning-paths/options?'+new URLSearchParams({q:query,collection,offset:String(offset)}));
 for(const item of q.data?.items??[])names.current.set(item.id,item.builtin?tx(item.title):item.title);
 const shown=write.uncertain?builderDraft(write.pendingRequest?.body):draft,limit=12-(path?.units?.length??0),frozen=write.busy||write.uncertain;
 useEffect(()=>{if(!write.uncertain)storeDraft(draftKey,draft);},[draftKey,draft,write.uncertain]);
 const change=(key:keyof BuilderDraft,value:any)=>setDraft(d=>({...d,[key]:value}));
 const move=(id:string,direction:number)=>{const ids=[...draft.savedIds],i=ids.indexOf(id),j=i+direction;if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];change('savedIds',ids);};
 const submit=async()=>{const result=await write.run({method:'POST',path:append?'/learning-paths/'+path.id+'/units':'/learning-paths',body:append?{version:path.version,savedIds:draft.savedIds}:draft});if(result!==undefined){storeDraft(draftKey,null);setDraft(builderDraft(null));onDone(result.id);}};
 const existing=new Set((path?.units??[]).map((unit:any)=>unit.target.kind+':'+unit.target.id));
 return <details className="ulp-builder" open={write.uncertain||undefined}><summary>{t(append?'添加学习阶段':'组合一条学习路线')}</summary><form onSubmit={e=>{e.preventDefault();void submit();}} aria-labelledby={heading}>
  <h2 id={heading}>{t(append?'从收藏添加阶段':'从收藏选择教学 Skill')}</h2>
  {!append?<div className="ulp-fields"><label>{t('路线名称')}<input value={shown.title} maxLength={160} disabled={frozen} onChange={e=>change('title',e.target.value)} placeholder={t('例如：从阅读论文到完成研究提案')}/></label><label>{t('这条路线想做成什么？')}<textarea rows={2} value={shown.goal} maxLength={1000} disabled={frozen} onChange={e=>change('goal',e.target.value)}/></label><label>{t('阶段顺序')}<select value={shown.mode} disabled={frozen} onChange={e=>change('mode',e.target.value)}><option value="ordered">{t('按顺序开始')}</option><option value="flexible">{t('自由选择阶段')}</option></select></label></div>:null}
  <div className="ulp-picker-filters"><label>{t('搜索收藏标题或笔记')}<input value={search} maxLength={100} disabled={frozen} onChange={e=>setSearch(e.target.value)}/></label><button type="button" className="pj-btn quiet" disabled={frozen} onClick={()=>{setQuery(search.trim());setOffset(0);}}>{t('查找')}</button><label>{t('收藏分组')}<select value={collection} disabled={frozen} onChange={e=>{setCollection(e.target.value);setOffset(0);}}><option value="all">{t('全部收藏')}</option>{q.data?.collections.map((g:any)=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label></div>
  <ErrorBox error={q.error} onRetry={q.reload}/>{!q.data&&!q.error?<Loading/>:null}
  {q.data&&!q.data.items.length?<p>{t('还没有可选的教学 Skill 收藏。先到 Skill 库收藏可执行版本或老师分享的 Skill。')} <a href="#/library/saved">{t('打开我的收藏')}</a> · <a href="#/library/free">{t('免费 Skill')}</a></p>:null}
  <ul className="ulp-picker">{q.data?.items.map((item:any)=>{const added=existing.has(item.target.kind+':'+item.target.id),checked=shown.savedIds.includes(item.id);return <li key={item.id}><label className="u-check"><input type="checkbox" checked={checked} disabled={frozen||added||!item.canSelect||(!checked&&shown.savedIds.length>=limit)} onChange={e=>change('savedIds',e.target.checked?[...draft.savedIds,item.id]:draft.savedIds.filter(id=>id!==item.id))}/><span><b>{item.builtin?tx(item.title):item.title||t('原内容暂不可用')}</b>{item.versionLabel?' · v'+item.versionLabel:''}<br/><span className="pj-muted us-small">{t(added?'已在本路线':item.canSelect?'可加入路线':'当前不能开始，请查看版本和权限')}</span></span></label></li>;})}</ul>
  {q.data&&(offset>0||offset+q.data.items.length<q.data.total)?<div className="u-actions"><button type="button" className="pj-btn quiet" disabled={frozen||offset===0} onClick={()=>setOffset(Math.max(0,offset-20))}>{t('上一页')}</button><button type="button" className="pj-btn quiet" disabled={frozen||offset+q.data.items.length>=q.data.total} onClick={()=>setOffset(offset+20)}>{t('下一页')}</button></div>:null}
  <p className="pj-muted us-small">{t('已选择 {n}/{limit} 个阶段',{n:shown.savedIds.length,limit})}</p>
  {shown.savedIds.length?<ol className="ulp-selected">{shown.savedIds.map((id,i)=><li key={id}><span>{names.current.get(id)||t('已选择的教学 Skill')}</span><div><button type="button" className="pj-link" disabled={frozen||i===0} onClick={()=>move(id,-1)}>{t('上移')}</button> <button type="button" className="pj-link" disabled={frozen||i===shown.savedIds.length-1} onClick={()=>move(id,1)}>{t('下移')}</button> <button type="button" className="pj-link" disabled={frozen} onClick={()=>change('savedIds',draft.savedIds.filter(x=>x!==id))}>{t('移除')}</button></div></li>)}</ol>:null}
  <p className="pj-muted us-small">{t('组合路线不会开始任务、授予工具或调用 AI。每个阶段开始时再确认。')}</p>
  <button type="submit" className="pj-btn primary" disabled={write.busy||(!write.uncertain&&(!shown.savedIds.length||(!append&&!shown.title.trim())))}>{write.uncertain?t('确认上次路线操作结果'):t(append?'添加选中阶段':'创建学习路线')}</button><ErrorBox error={write.error}/>
 </form></details>;
}
export function LearningPathPage({id,go}:{id:string;go:Go}){
 const q=useU<any>('/learning-paths/'+id),write=useShelfWrite('path-state:'+id),[error,setError]=useState<UError|null>(null);
 useEffect(()=>{const refresh=()=>void q.reload();window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[q.reload]);
 if(!q.data)return <div className="pj-page ulp-page"><a href="#/paths">{t('返回学习路线')}</a><ErrorBox error={q.error} onRetry={q.reload}/>{!q.error?<Loading/>:null}</div>;
 const data=q.data,path=data.path;
 const state=async(value:string)=>{const result=await write.run({method:'POST',path:'/learning-paths/'+id+'/state',body:{version:path.version,state:value}});if(result!==undefined)await q.reload();};
 const download=async()=>{setError(null);try{const result=await u('GET','/learning-paths/'+id+'/export'),url=URL.createObjectURL(new Blob([result.markdown],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=result.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e as UError);}};
 return <div className="pj-page ulp-page"><DemoBanner/><p><a href="#/paths">{t('返回学习路线')}</a></p><header className="ulp-heading"><div><span className="pj-muted us-small">{t(pathLabel(path.state))} · {t(path.mode==='ordered'?'按顺序开始':'自由选择阶段')}</span><h1>{path.title}</h1><p className="ulp-prose">{path.goal}</p><Progress progress={data.progress}/></div><div className="u-actions"><button type="button" className="pj-btn quiet" onClick={()=>void q.reload()}>{t('刷新任务进度')}</button><button type="button" className="pj-btn quiet" disabled={write.busy} onClick={()=>void state(path.state==='active'?'paused':'active')}>{write.uncertain?t('确认上次路线操作结果'):t(path.state==='active'?'暂停路线':'恢复路线')}</button>{path.state!=='archived'?<button type="button" className="pj-link" disabled={write.busy||write.uncertain} onClick={()=>void state('archived')}>{t('归档路线')}</button>:null}</div></header>
  <p className="pj-muted us-small">{t('路线记录的是任务进度，不代表已经掌握，也不会生成学历或证书。')}</p>
  {path.state!=='active'?<p className="ulp-notice">{t('路线暂停或归档只停止新增阶段任务，已有任务不会被自动暂停或删除。')}</p>:null}
  <ErrorBox error={q.error} onRetry={q.reload}/><ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?q.reload:undefined}/>
  <PathEditor key={path.version} data={data} reload={q.reload}/>
  <ol className="ulp-units">{data.units.map((unit:any,index:number)=><PathUnitCard key={unit.id} path={path} units={data.units} unit={unit} index={index} reload={q.reload} go={go}/>)}</ol>
  {data.units.length<12?<PathBuilder path={{...path,units:data.units}} onDone={()=>void q.reload()}/>:null}
  <details className="ulp-export"><summary>{t('导出路线记录')}</summary><p>{t('导出包含路线目标、阶段备注和跳过原因，请在对外发送前检查。')}</p><button type="button" className="pj-btn quiet" onClick={()=>void download()}>{t('下载路线记录')}</button><ErrorBox error={error}/></details>
 </div>;
}
function PathUnitCard({path,units,unit,index,reload,go}:{path:any;units:any[];unit:any;index:number;reload:()=>Promise<void>;go:Go}){
 const write=useShelfWrite('path-unit:'+path.id+':'+unit.id),[reason,setReason]=useState('');
 const shownReason=write.uncertain?(write.pendingRequest?.body as {reason?:string}|undefined)?.reason??reason:reason;
 const action=async(type:'skip'|'link',body:unknown)=>{const result=await write.run({method:'POST',path:`/learning-paths/${path.id}/units/${unit.id}/${type}`,body:{version:path.version,...body as object}});if(result!==undefined)await reload();};
 return <li className="ulp-unit"><div className="ulp-unit-top"><span>{t('阶段 {n}',{n:index+1})}</span><b>{t(unitLabel(unit.state))}</b></div><h2>{unit.source.builtin?tx(unit.source.title):unit.source.title||t('原内容暂不可用')}</h2><p className="ulp-prose">{unit.note}</p>
  {unit.source.description?<p className="pj-muted us-small">{unit.source.builtin?tx(unit.source.description):unit.source.description}</p>:null}
  {unit.source.version?<p className="pj-muted us-small">{t('固定版本 {v}',{v:unit.source.version})}</p>:null}
  {unit.locked?<p className="ulp-notice">{t('先完成或明确跳过前面的阶段，或在路线调整里选择自由顺序。')}</p>:null}
  {unit.source.state!=='available'?<p className="pj-warn us-small">{t('Skill 状态或权限发生变化，请查看原入口；已有作品仍保留。')}</p>:null}
  {unit.plan?<p><a className="pj-btn primary" href={unit.plan.href}>{t(unit.canContinue?'继续已有任务':'查看已保留的任务记录')}</a></p>:null}
  <LearningAdjustment path={path} units={units} unit={unit} reload={reload}/>
  {unit.source.href?<p className="us-small"><a href={unit.source.href}>{t('查看 Skill 与开始入口')}</a></p>:null}
  <StartPathUnit path={path} unit={unit} reload={reload} go={go}/>
  <LinkPathUnit path={path} unit={unit} reload={reload}/>
  <details className="ulp-unit-actions" open={write.uncertain||undefined}><summary>{t('阶段安排')}</summary>
   {unit.skipped?<><p>{t('跳过原因')}：<span className="ulp-prose">{unit.skipped.reason}</span></p><button type="button" className="pj-btn quiet" disabled={write.busy||write.uncertain} onClick={()=>void action('skip',{reason:null})}>{t('取消跳过')}</button></>
    :<><label>{t('暂时跳过的原因')}<textarea rows={2} maxLength={600} disabled={write.busy||write.uncertain} value={shownReason} onChange={e=>setReason(e.target.value)}/></label><button type="button" className="pj-btn quiet" disabled={write.busy||write.uncertain||reason.trim().length<3} onClick={()=>void action('skip',{reason:reason.trim()})}>{t('记录跳过，不记为完成')}</button></>}
   {unit.hasLink?<p><span>{t('解除关联只整理路线，原任务和作品仍会保留。')}</span><button type="button" className="pj-link" disabled={write.busy||write.uncertain} onClick={()=>void action('link',{planId:null})}>{t('解除任务关联')}</button></p>:null}
   {write.uncertain?<button type="button" className="pj-btn" disabled={write.busy} onClick={()=>void write.run().then(result=>result!==undefined?reload():undefined)}>{t('确认上次阶段操作结果')}</button>:null}<ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?reload:undefined}/>
  </details>
 </li>;
}
const learningSuggestionLabel=(kind:string)=>({revise:'先修改当前作品',independent:'再做一次独立练习',review_basis:'先核对已变化的完成标准',review_feedback:'先查看教师对当前作品的反馈',narrow:'这轮先缩小到当前阶段',pause:'先暂停新增学习阶段'} as Record<string,string>)[kind]??'核对当前学习记录';
/** A read-only evidence summary followed by an explicit preview using the existing path-edit/state contracts. */
export function LearningAdjustment({path,units,unit,reload}:{path:any;units:any[];unit:any;reload:()=>Promise<void>}){
 const write=useShelfWrite('path-learning-adjustment:'+path.id+':'+unit.id),[choice,setChoice]=useState<string|null>(null);
 if((!unit.learning?.available||!unit.learning.observations?.length)&&!write.uncertain)return null;
 const observed=unit.learning?.available?unit.learning.observations??[]:[],kept=units.filter(u=>u.id===unit.id||u.state==='completed'||u.skipped),pending=write.uncertain?write.pendingRequest:null;
 const selected=pending?(pending.method==='PATCH'?'narrow':'pause'):choice;
 const apply=async()=>{const result=await write.run(write.uncertain?undefined:selected==='pause'?{method:'POST',path:'/learning-paths/'+path.id+'/state',body:{version:path.version,state:'paused'}}:{method:'PATCH',path:'/learning-paths/'+path.id,body:{version:path.version,title:path.title,goal:path.goal,mode:path.mode,units:kept.map(u=>({id:u.id,note:u.note}))}});if(result!==undefined){setChoice(null);await reload();}};
 return <details className="ulp-unit-actions" open={write.uncertain||undefined}><summary>{t('按当前作品调整学习安排')}</summary>
  <p>{t('这里只记录平台内的辅助请求与当前作品反馈，不把任务完成当作已经掌握。')}</p>
  <ul>{observed.map((o:any)=><li key={o.stepId}>{o.attemptId?t('作品第 {n} 版',{n:o.n}):t('尚未提交作品')} · {t(o.status==='basis_changed'?'完成标准已变化，旧反馈不用于本轮建议':o.teacherReturned?'教师已对这一版返回反馈':o.independent?'已记录一次未请求平台辅助的独立尝试':['supported','ai_drafted'].includes(o.status)?'这一版使用过平台辅助':'请到原任务核对这一版反馈')}</li>)}</ul>
  {(unit.learning?.available?unit.learning.suggestions??[]:[]).map((s:any)=><section key={s.kind}><p><strong>{t(learningSuggestionLabel(s.kind))}</strong></p>{['revise','independent','review_basis','review_feedback'].includes(s.kind)?unit.plan?<a href={unit.plan.href}>{t('回当前任务查看作品与反馈')}</a>:null:<button type="button" className="pj-btn quiet" disabled={write.busy||write.uncertain||path.state!=='active'} onClick={()=>setChoice(s.kind)}>{t('预览安排调整')}</button>}</section>)}
  {selected?<section><h3>{t(learningSuggestionLabel(selected))}</h3>{selected==='narrow'?<><p>{t('本轮保留当前阶段和已完成或明确跳过的阶段，其余移出路线；原任务、作品和反馈仍保留。')}</p>{write.uncertain?<p>{t('正在核对原版本的路线调整，确认回执前不改写请求。')}</p>:<><p>{t('调整前 {before} 个阶段，调整后 {after} 个阶段',{before:units.length,after:kept.length})}</p><ul>{units.map(u=><li key={u.id}><span dir="auto">{u.source?.builtin?tx(u.source.title):u.source?.title||t('原内容暂不可用')}</span> · {t(kept.some(k=>k.id===u.id)?'保留':'移出路线')}</li>)}</ul></>}<p>{t('移出路线不暂停既有任务或提醒；需要暂停时请回原任务确认。')}</p></>:<p>{t('暂停只停止新增阶段任务；已有任务和提醒不会自动停止。')}</p>}<p>{t('作品、完成标准和历史记录不会被改写。')}</p><button type="button" className="pj-btn" disabled={write.busy||!write.uncertain&&selected==='narrow'&&kept.length===units.length} onClick={()=>void apply()}>{t(write.uncertain?'确认上次路线操作结果':'确认路线调整')}</button><button type="button" className="pj-link" disabled={write.busy||write.uncertain} onClick={()=>setChoice(null)}>{t('取消')}</button></section>:null}
  <ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?reload:undefined}/>
 </details>;
}
export function StartPathUnit({path,unit,reload,go}:{path:any;unit:any;reload:()=>Promise<void>;go:Go}){
 const write=useShelfWrite('path-start:'+path.id+':'+unit.id),[entry,setEntry]=useState(''),[agree,setAgree]=useState(false),[context,setContext]=useState(emptyLearnerContext);
 const pending=write.uncertain?write.pendingRequest?.body as any:null,chosen=pending?.entry??(entry||unit.source.entries[0]?.kind||''),tools:string[]=pending?.grantTools??unit.source.tools;
 const entries=unit.source.entries.some((item:any)=>item.kind===chosen)||!pending?.entry?unit.source.entries:[{kind:pending.entry},...unit.source.entries];
 if(!unit.canStart&&!write.uncertain&&!write.error)return null;
 const start=async()=>{const result=await write.run({method:'POST',path:`/learning-paths/${path.id}/units/${unit.id}/start`,body:{version:path.version,entry:chosen,grantTools:agree?tools:[],...(hasLearnerContext(context)?{learnerContext:context}:{})}});if(result!==undefined){await reload();go(workHref(result.plan.id,path.id));}};
 return <details className="ulp-start" open={write.uncertain||undefined}><summary>{t('确认后开始这个阶段')}</summary><form onSubmit={e=>{e.preventDefault();void start();}}>
  <label>{t('从哪里开始')}<select value={chosen} disabled={write.busy||write.uncertain} onChange={e=>setEntry(e.target.value)}>{entries.map((item:any)=><option key={item.kind} value={item.kind}>{t(ENTRY_LABEL[item.kind as keyof typeof ENTRY_LABEL])}</option>)}</select></label>
  <details><summary>{t('按我的情况开始（可选）')}</summary><LearnerContextFields prefix={'path-context-'+unit.id} value={pending?.learnerContext??context} disabled={write.busy||write.uncertain} onChange={setContext}/></details>
  {tools.length?<label className="u-check"><input type="checkbox" checked={pending?!!pending.grantTools?.length:agree} disabled={write.busy||write.uncertain} onChange={e=>setAgree(e.target.checked)}/>{t('允许本阶段使用：{tools}',{tools:tools.map(tool=>t(({form:'填写表单',artifact_check:'检查作品',retrieval_project_materials:'读取已授权的任务资料'} as Record<string,string>)[tool]??tool)).join(' · ')})}</label>:null}
  <p className="pj-muted us-small">{t('这次只建立当前阶段的任务；不会自动开始后面的阶段，也不会把作品传给其他 Skill。')}</p><button className="pj-btn primary" type="submit" disabled={write.busy||(!write.uncertain&&(!unit.canStart||!chosen||!!tools.length&&!agree))}>{write.uncertain?t('确认上次阶段开始结果'):t('建立本阶段任务')}</button><ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?reload:undefined}/>
 </form></details>;
}
function LinkPathUnit({path,unit,reload}:{path:any;unit:any;reload:()=>Promise<void>}){
 const write=useShelfWrite('path-link:'+path.id+':'+unit.id),[open,setOpen]=useState(false),[selected,setSelected]=useState(''),q=useU<any>(open||write.uncertain?`/learning-paths/${path.id}/units/${unit.id}/candidates`:null);
 if(unit.hasLink&&!write.uncertain)return null;
 const id=write.uncertain?(write.pendingRequest?.body as any)?.planId??selected:selected;
 const link=async()=>{const result=await write.run({method:'POST',path:`/learning-paths/${path.id}/units/${unit.id}/link`,body:{version:path.version,planId:selected}});if(result!==undefined)await reload();};
 return <details className="ulp-link" open={write.uncertain||undefined} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('关联已经做过的任务')}</summary><p className="pj-muted us-small">{t('只列出你自己的、使用本阶段固定 Skill 版本的任务。关联不会复制作品或改变评分。')}</p><ErrorBox error={q.error} onRetry={q.reload}/>
  {q.loading&&!q.data?<Loading/>:null}{q.data&&!q.data.plans.length?<p>{t('没有符合条件的已有任务。')}</p>:null}
  <label>{t('选择已有任务')}<select value={id} disabled={write.busy||write.uncertain} onChange={e=>setSelected(e.target.value)}><option value="">{t('请选择')}</option>{write.uncertain&&id&&!q.data?.plans.some((p:any)=>p.id===id)?<option value={id}>{t('任务记录')} · {id}</option>:null}{q.data?.plans.map((p:any)=><option key={p.id} value={p.id}>{p.title} · {t(unitLabel(p.state))}</option>)}</select></label>
  <button type="button" className="pj-btn quiet" disabled={write.busy||(!write.uncertain&&!selected)} onClick={()=>void link()}>{write.uncertain?t('确认上次阶段操作结果'):t('关联此任务')}</button><ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?reload:undefined}/>
 </details>;
}
export function PathEditor({data,reload}:{data:any;reload:()=>Promise<void>}){
 const path=data.path,write=useShelfWrite('path-edit:'+path.id),key=localDraftScope('learning-path-edit',path.id);
 const original={version:path.version,title:path.title,goal:path.goal,mode:path.mode,units:data.units.map((unit:any)=>({id:unit.id,note:unit.note}))};
 const [draft,setDraft]=useState<any>(()=>{const parsed=pathEditSchema.safeParse(write.pendingRequest?.body??readDraft(key));return parsed.success?parsed.data:original;});
 const pendingDraft=pathEditSchema.safeParse(write.pendingRequest?.body),shown=write.uncertain&&pendingDraft.success?pendingDraft.data:draft;
 useEffect(()=>{if(!write.uncertain)storeDraft(key,draft);},[key,draft,write.uncertain]);
 const move=(index:number,delta:number)=>{const units=[...draft.units];[units[index],units[index+delta]]=[units[index+delta],units[index]];setDraft({...draft,units});};
 const save=async()=>{const result=await write.run({method:'PATCH',path:'/learning-paths/'+path.id,body:{...draft,version:draft.version??path.version}});if(result!==undefined){storeDraft(key,null);await reload();}};
 return <details className="ulp-editor" open={write.uncertain||undefined}><summary>{t('调整路线目标、顺序与备注')}</summary><div className="ulp-fields"><label>{t('路线名称')}<input maxLength={160} value={shown.title} disabled={write.busy||write.uncertain} onChange={e=>setDraft({...draft,title:e.target.value})}/></label><label>{t('这条路线想做成什么？')}<textarea rows={2} maxLength={1000} value={shown.goal} disabled={write.busy||write.uncertain} onChange={e=>setDraft({...draft,goal:e.target.value})}/></label><label>{t('阶段顺序')}<select value={shown.mode} disabled={write.busy||write.uncertain} onChange={e=>setDraft({...draft,mode:e.target.value})}><option value="ordered">{t('按顺序开始')}</option><option value="flexible">{t('自由选择阶段')}</option></select></label></div>
  <p className="pj-muted us-small">{t('调整只改变你自己的路线安排，不会改写 Skill、作品或完成标准。移出阶段后，原任务仍保留。')}</p>
  <ol className="ulp-edit-units">{shown.units.map((unit:any,index:number)=>{const source=data.units.find((u:any)=>u.id===unit.id)?.source;return <li key={unit.id}><b>{source?.builtin?tx(source.title):source?.title||t('原内容暂不可用')}</b><label>{t('本阶段的私人备注')}<textarea rows={2} maxLength={600} value={unit.note} disabled={write.busy||write.uncertain} onChange={e=>setDraft({...draft,units:draft.units.map((u:any)=>u.id===unit.id?{...u,note:e.target.value}:u)})}/></label><div className="u-actions"><button type="button" className="pj-link" disabled={write.busy||write.uncertain||index===0} onClick={()=>move(index,-1)}>{t('上移')}</button><button type="button" className="pj-link" disabled={write.busy||write.uncertain||index===shown.units.length-1} onClick={()=>move(index,1)}>{t('下移')}</button><button type="button" className="pj-link" disabled={write.busy||write.uncertain||shown.units.length===1} onClick={()=>setDraft({...draft,units:draft.units.filter((u:any)=>u.id!==unit.id)})}>{t('移出路线')}</button></div></li>;})}</ol>
  <div className="u-actions"><button type="button" className="pj-btn" disabled={write.busy||(!write.uncertain&&!draft.title.trim())} onClick={()=>void save()}>{write.uncertain?t('确认上次路线操作结果'):t('保存路线调整')}</button><button type="button" className="pj-link" disabled={write.busy||write.uncertain} onClick={()=>{setDraft(original);storeDraft(key,null);}}>{t('放弃未保存的调整')}</button></div><ErrorBox error={write.error} onRetry={write.error?.code==='VERSION_CONFLICT'?reload:undefined}/>
 </details>;
}
