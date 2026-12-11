'use client';
// Learner routes share the workspace's navigation for tasks, Skills and reminders.
import {GuideHome,GuidePlan,SelfPage,Inbox} from '../unified/u-guide';
import {GuidanceLibrary,ResourceLibrary} from '../unified/u-resource-library';
import {LibraryHome} from '../unified/u-library';
import {LearningPaths,LearningPathPage} from '../unified/u-learning-path';
import {CatalogueCoverage} from '../unified/u-ref-coverage';
import {RosterCuration} from '../unified/u-roster-curation';
import {localDraftScope} from '../unified/u-api';
import {LessonPage,SharedPage} from '../unified/u-lesson';
import {TrialPage} from '../unified/u-trial';
import {JapanPage,OwnStartPage,type JapanRefKind} from '../unified/u-japan';
import type {Go} from './workspace-shell';
import {t} from '../poju/poju-i18n';

/** a link someone typed with a stray % does not break the page (review) */
const safeDecode=(x:string)=>{try{return decodeURIComponent(x);}catch{return x;}};
const relatedJapan=(hash:string)=>{
 const id=new URLSearchParams(hash.split('?')[1]??'').get('japanPlan');
 return id&&/^[\w-]{1,100}$/.test(id)?id:undefined;
};

export function SelvesView({hash,go}:{hash:string;go:Go}){
 const localGo:Go=next=>go(next==='#/'?'#/act':next);
 const self=hash.match(/^#\/selves\/([\w-]{1,100})/);
 if(self)return <SelfPage key={self[1]} id={self[1]} go={localGo}/>;
 const plan=hash.match(/^#\/act\/([\w-]{1,100})/);
 if(plan){
  const japan=relatedJapan(hash);
  const pathId=new URLSearchParams(hash.split('?')[1]??'').get('learningPath');
  return <div key={plan[1]}>
   {japan?<p className="pj-page uj-practice-return"><a className="pj-link" href={'#/japan/plan/'+japan}>{t('← 返回联系邮件')}</a></p>:null}
   {pathId&&/^[\w-]{1,100}$/.test(pathId)?<p className="pj-page"><a className="pj-link" href={'#/paths/'+pathId}>{t('返回学习路线')}</a></p>:null}
   <GuidePlan id={plan[1]} go={localGo}/>
  </div>;
 }
 const learningPath=hash.match(/^#\/paths\/([\w-]{1,100})$/);
 if(learningPath)return <LearningPathPage key={learningPath[1]} id={learningPath[1]} go={localGo}/>;
 if(hash==='#/paths')return <LearningPaths go={localGo}/>;
 const trial=hash.match(/^#\/try\/([\w-]{1,100})/);
 if(trial)return <TrialPage key={trial[1]} id={trial[1]} go={localGo}/>;
 const lesson=hash.match(/^#\/learn\/([\w-]{1,100})/);
 if(lesson)return <LessonPage key={lesson[1]} id={lesson[1]} go={localGo}/>;
 const share=hash.match(/^#\/shared\/([\w-]{1,100})/);
 if(share)return <SharedPage key={hash} id={share[1]} go={localGo} japanPlanId={relatedJapan(hash)}/>;
 // A task and a selected school or lab use the same Japan application page.
 const japanPlan=hash.match(/^#\/japan\/plan\/([\w-]{1,100})/);
 if(japanPlan)return <JapanPage key={'p'+japanPlan[1]} planId={japanPlan[1]} go={localGo}/>;
 const japanRef=hash.match(/^#\/japan\/ref\/(jp_school|jp_lab|jp_faculty)\/([\w%.-]{1,200})(?:\?rev=([1-9]\d{0,5}))?$/);
 if(japanRef)return <JapanPage key={hash} preset={{kind:japanRef[1] as JapanRefKind,id:safeDecode(japanRef[2]),rev:japanRef[3]?Number(japanRef[3]):undefined}} go={localGo}/>;
 if(hash==='#/japan/outreach')return <JapanPage key="outreach" go={localGo} outreach/>;
 if(hash==='#/japan/faculty')return <JapanPage key="faculty" go={localGo} initialKind="jp_faculty"/>;
 if(hash.startsWith('#/japan'))return <JapanPage go={localGo}/>;
 if(hash==='#/own'||hash.startsWith('#/own?')){
  const requested=new URLSearchParams(hash.split('?')[1]??'').get('method');
  const method=requested&&/^[a-z0-9-]{1,60}$/.test(requested)?requested:undefined;
  return <OwnStartPage key={method??'own'} go={localGo} initialMethodId={method}/>;
 }
 if(hash==='#/library'||hash==='#/library/')return <ResourceLibrary/>;
 if(hash==='#/library/methods')return <GuidanceLibrary/>;
 if(hash==='#/library/rosters')return <RosterCuration key={localDraftScope('roster-page','current')}/>;
 const coverage=hash.match(/^#\/library\/coverage(?:\/(F\d{12}))?$/);
 if(coverage)return <CatalogueCoverage schoolCode={coverage[1]}/>;
 if(hash.startsWith('#/library')){
  const [path,query]=hash.split('?');
  const section=path.split('/')[2];
  const requested=section==='objects'?new URLSearchParams(query).get('kind'):null;
  const kind=requested==='jp_school'||requested==='lab'||requested==='directory'||requested==='jp_faculty'?requested:undefined;
  const tab=section==='saved'||section==='shared'||section==='free'||section==='versions'||section==='system'||section==='installs'?section:'discover';
  return <LibraryHome key={hash} go={localGo} initialTab={tab} initialKind={kind} directCategory={!!kind} onTabChange={next=>localGo(next==='discover'?'#/library/objects':'#/library/'+next)}/>;
 }
 if(hash.startsWith('#/inbox'))return <Inbox go={localGo}/>;
 return <GuideHome go={localGo} selvesOnly={hash==='#/selves'||hash==='#/selves/'}/>;
}
