'use client';

import {useRef,useState} from 'react';
import {t} from '../poju/poju-i18n';
import {u,useU,useSpace,newKey,localDraftScope,type UError} from '../unified/u-api';
import {DemoBanner,ErrorBox,Loading,Empty,Badge,When} from '../unified/u-kit';
import {StudioSkill,STATE_LABEL,Versions} from '../unified/u-studio';
import {CreatorIntake,CreatedSkillReview,type CreatedSkill} from './creator-intake';
import {GuidePlan} from '../unified/u-guide';
import {HandIns,StudentView,TeachRefs} from '../unified/u-studio-guide';
import type {Go} from './workspace-shell';
import type {Draft} from '../../lib/unified/skill-draft';
import ReviewDemo from './review-demo';
import {TeachingInbox,TeachingInboxWork} from '../unified/u-teaching-inbox';
import {SkillReleasePage} from '../unified/u-skill-release';
import {MethodDelivery,PlatformMethodCreate,type DeliveryPart} from '../unified/u-method-delivery';
import {TeachingPlanPage} from '../unified/u-teaching-plan';
import './workspace-creator.css';

type SkillSummary={
 id:string;
 title:string;
 state:string;
 latestVersion:{id:string;version:string;state:string}|null;
 isDemoContent:boolean;
 updatedAt:string;
 schemaProblems:number;
};

export function TeachView({hash,go}:{hash:string;go:Go}){
 const localGo:Go=next=>go(next==='#/'?'#/studio':next);
 if(hash==='#/review-demo')return <ReviewDemo/>;
 const delivery=hash.match(/^#\/studio\/([\w-]{1,100})\/delivery(?:\/(trials|release|feedback))?$/);
 if(delivery)return <MethodDelivery key={localDraftScope('method-delivery',hash)} id={delivery[1]} initialPart={delivery[2] as DeliveryPart|undefined} go={localGo}/>;
 const plan=hash.match(/^#\/studio\/([\w-]{1,100})\/teaching-plan$/);
 if(plan)return <TeachingPlanPage key={localDraftScope('teaching-plan-page',plan[1])} id={plan[1]}/>;
 const release=hash.match(/^#\/studio\/([\w-]{1,100})\/release(?:\?(.*))?$/);
 if(release)return <SkillReleasePage key={localDraftScope('release-page',release[1])+':'+hash} id={release[1]} search={release[2]??''} go={localGo}/>;
 const publishing=hash.match(/^#\/studio\/([\w-]{1,100})\/publish$/);
 if(publishing)return <StudioSkill key={publishing[1]+'-publish'} id={publishing[1]} go={localGo} initialPart="publish"/>;
 const inbox=hash.match(/^#\/studio\/inbox(?:\/([\w-]{1,100})\/([\w-]{1,100}))?(?:\?(.*))?$/);
 if(inbox)return inbox[1]?<TeachingInboxWork key={inbox[1]+':'+inbox[2]} versionId={inbox[1]} handinId={inbox[2]} search={inbox[3]??''}/>:<TeachingInbox key={hash} search={inbox[3]??''} go={localGo}/>;
 if(hash.startsWith('#/refs'))return <TeachRefs go={localGo}/>;
 const managed=hash.match(/^#\/studio\/([\w-]{1,100})\/(versions|review)\/?$/);
 if(managed)return <ManageSkill key={hash} id={managed[1]} part={managed[2]==='versions'?'versions':'review'}/>;
 const learnerPreview=hash.match(/^#\/studio\/([\w-]{1,100})\/preview\/?$/);
 if(learnerPreview)return <CreatorPreview key={localDraftScope('creator-preview',learnerPreview[1])} id={learnerPreview[1]}/>;
 const quality=hash.match(/^#\/studio\/([\w-]{1,100})\/quality\/?$/);
 if(quality)return <StudioSkill key={quality[1]+'-quality'} id={quality[1]} go={localGo} initialPart="quality"/>;
 const skill=hash.match(/^#\/studio\/([\w-]{1,100})/);
 if(skill)return <StudioSkill key={skill[1]} id={skill[1]} go={localGo}/>;
 const trial=hash.match(/^#\/trial\/([\w-]{1,100})/);
 if(trial)return <GuidePlan key={trial[1]} id={trial[1]} go={localGo}/>;
 return <Home go={localGo}/>;
}

function Home({go}:{go:Go}){
 const list=useU<{skills:SkillSummary[]}>('/skills');
 const space=useSpace();
 const [sampleBusy,setSampleBusy]=useState(false);
 const [sampleErr,setSampleErr]=useState<UError|null>(null);
 const [preview,setPreview]=useState<(CreatedSkill&{space:'real'|'demo'})|null>(null);
 const sampleKey=useRef<string|null>(null);
 const imported=(result:CreatedSkill)=>{setPreview({...result,space});void list.reload();requestAnimationFrame(()=>document.getElementById('creator-result-title')?.scrollIntoView({block:'center',behavior:'smooth'}));};
 const createSample=async()=>{
  if(sampleBusy)return;setSampleBusy(true);setSampleErr(null);sampleKey.current??=newKey();
  try{const result=await u<CreatedSkill>('POST','/skills/drafts',{from:'sample'},{idem:sampleKey.current});sampleKey.current=null;imported(result);}
  catch(error){setSampleErr(error as UError);}finally{setSampleBusy(false);}
 };
 const skills=list.data?.skills??[];
 const drafts=skills.filter(skill=>!skill.latestVersion);
 const published=skills.filter(skill=>skill.latestVersion);
 return <div className="pj-page creator-hub">
  <DemoBanner/>
  <header className="creator-heading creator-home-heading"><div>
   <h1>{t('创作台')}</h1>
   <p>{t('用教材制作 Skill，管理要分享的版本，评阅学员交来的作品。')}</p></div>
   <a className="pj-btn quiet" href="#/studio/inbox">{t('打开作品收件箱')}</a>
  </header>

  <CreatorIntake key={space} skills={skills} onDone={imported} onOpen={id=>go('#/studio/'+id)}/>
  {preview&&preview.space===space?<CreatedSkillReview key={preview.skillId} result={preview} onOpen={()=>go('#/studio/'+preview.skillId)} onPreview={()=>go('#/studio/'+preview.skillId+'/preview')} onClose={()=>setPreview(null)}/>:null}
  <ErrorBox error={list.error} onRetry={list.reload}/>
  {!list.data&&!list.error?<Loading/>:null}
  {list.data?<div className="creator-collections">
   <section aria-labelledby="creator-drafts-title">
    <h2 id="creator-drafts-title">{t('教学草稿')}</h2>
    {drafts.length?<SkillList skills={drafts}/>:<p className="creator-empty">{t('还没有教学草稿。')}</p>}
   </section>
   <section aria-labelledby="creator-published-title">
    <h2 id="creator-published-title">{t('已发布过的 Skill')}</h2>
    {published.length?<SkillList skills={published}/>:<p className="creator-empty">{t('还没有发布过版本。')}</p>}
   </section>
  </div>:null}

  <section className="creator-resources" aria-labelledby="creator-resources-title">
   <h2 id="creator-resources-title">{t('创作参考')}</h2>
   <PlatformMethodCreate go={go}/>
   <div className="creator-actions">
    <a className="pj-btn" href="#/refs">{t('共享的日本升学 Skill')}</a>
    <a className="pj-btn" href="#/review-demo">{t('体验师生评阅')}</a>
    <button type="button" className="pj-btn" disabled={sampleBusy} onClick={()=>void createSample()}>{sampleBusy?t('正在建立…'):t('先看一个完整的示例')}</button>
   </div>
   <ErrorBox error={sampleErr}/>
  </section>
 </div>;
}

function SkillList({skills}:{skills:SkillSummary[]}){
 const labels=STATE_LABEL();
 return <ul className="creator-skills">{skills.map(skill=>{
  const path='#/studio/'+skill.id;
  const titleId='creator-skill-'+skill.id;
  const version=skill.latestVersion;
  return <li key={skill.id}>
   <div className="creator-skill-heading">
    <h3 id={titleId}>{skill.title||t('（未命名）')}</h3>
    <Badge state={skill.state} label={labels[skill.state]??skill.state}/>
    {skill.isDemoContent?<Badge state="paused" label={t('示例内容')}/>:null}
   </div>
   <div className="creator-skill-meta">
    {version?<span>{t('最新版本 {version}（{state}）',{version:version.version,state:labels[version.state]??version.state})}</span>:null}
    {skill.updatedAt?<span>{t('更新于')} <When at={skill.updatedAt}/></span>:null}
    {skill.schemaProblems?<span>{t('还有 {n} 处要填写或修正',{n:skill.schemaProblems})}</span>:null}
   </div>
   <div className="creator-actions">
    <a className="pj-btn primary" href={path+'/preview'} aria-describedby={titleId}>{t('学生视角预览')}</a>
    <a className="pj-btn" href={path} aria-describedby={titleId}>{t('继续编辑')}</a>
    <a className="pj-btn quiet" href={path+'/delivery'} aria-describedby={titleId}>{t('进入方法交付台')}</a>
    {version?<a className="pj-btn quiet" href={path+'/versions'} aria-describedby={titleId}>{t('版本与分享')}</a>:null}
    {version?<a className="pj-btn quiet" href={path+'/review'} aria-describedby={titleId}>{t('学员作品')}</a>:null}
   </div>
  </li>;
 })}</ul>;
}

function CreatorPreview({id}:{id:string}){
 const view=useU<{skill:SkillSummary & {draft:Draft;latestVersionId:string|null}}>('/skills/'+id,[id]);
 const skill=!view.error&&view.data?.skill.id===id?view.data.skill:null;
 const path='#/studio/'+id;
 return <div className="pj-page us-page creator-managed creator-preview">
  <DemoBanner/>
  <a className="creator-back" href="#/studio">{t('返回创作台')}</a>
  <ErrorBox error={view.error} onRetry={view.reload}/>
  {!skill&&!view.error?<Loading/>:null}
  {skill?<><header className="creator-heading"><h1>{skill.draft.title||t('（未命名）')}</h1>
   <div className="creator-actions"><a className="pj-btn" href={path}>{t('继续编辑')}</a>
    <a className="pj-btn primary" href={path+'/delivery/trials'}>{t('进入作品试用')}</a></div></header>
   <StudentView skill={skill} draft={skill.draft} savedOnly/>
  </>:null}
 </div>;
}

function ManageSkill({id,part}:{id:string;part:'versions'|'review'}){
 const view=useU<{skill:SkillSummary;versions:unknown[]}>('/skills/'+id,[id]);
 const space=useSpace();
 const data=view.data;
 const path='#/studio/'+id;
 return <div className="pj-page us-page creator-managed">
  <DemoBanner/>
  <a className="creator-back" href="#/studio">{t('返回创作台')}</a>
  <header className="creator-heading">
   <h1>{part==='versions'?t('版本与分享'):t('学员作品')}</h1>
   {data?<p>{data.skill.title||t('（未命名）')}</p>:null}
  </header>
  <ErrorBox error={view.error} onRetry={view.reload}/>
  {!data&&!view.error?<Loading/>:null}
  {data?<div className="creator-actions">
   <a className="pj-btn" href={path}>{t('继续编辑')}</a>
   <a className="pj-btn quiet" href={path+'/release'}>{t('审阅变更并发布')}</a>
   <a className="pj-btn quiet" href={path+(part==='versions'?'/review':'/versions')}>{part==='versions'?t('学员作品'):t('版本与分享')}</a>
  </div>:null}
  {data&&part==='versions'?<Versions view={data} reload={view.reload} space={space}/>:null}
  {data&&part==='review'?<HandIns skill={{...data.skill,versions:data.versions}}/>:null}
  {data&&part==='review'?<p><a className="pj-btn quiet" href={'#/studio/inbox?skill='+id}>{t('在收件箱评阅这个 Skill')}</a></p>:null}
 </div>;
}
