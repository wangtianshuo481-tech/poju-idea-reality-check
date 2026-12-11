'use client';
import {useU} from './u-api';
import {Loading,ErrorBox} from './u-kit';
import {StudentChat} from './u-student-chat';
import {BudgetQuickSetup} from './u-agent-setup';
export function StudentAgentPanel({plan}:{plan:any}){
 const profile=useU<any>('/workspace/profile',[plan.id]),health=useU<any>('/health',[plan.id]);
 if(!profile.data)return <><ErrorBox error={profile.error} onRetry={profile.reload}/>{!profile.error?<Loading/>:null}</>;
 return <StudentChat thread={plan.id} serviceThread={plan.trial?null:plan.id} title={plan.title} headingLevel={2} profileVersion={profile.data.version} health={health.data?.model} healthFailed={!!health.error} onRefreshHealth={health.reload}
  setup={<BudgetQuickSetup compact model={health.data?.model?.model} onSaved={health.reload}/>} onBudget={()=>{window.location.hash='#/settings/usage';}} onFiles={()=>{window.location.hash='#/settings/data';}}/>;
}
