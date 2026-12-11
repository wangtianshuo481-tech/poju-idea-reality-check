import {z} from 'zod';
import {addRoutes,parse} from './api';
import {need,list,recordVersionGuard,at,type Ctx,type Plan} from './db';
import {KIND,type SkillVersionData} from '../../unified/domain';
import type {PlanX,StepX,AttemptX,FeedbackX} from '../../unified/guide-logic';
import {practiceFromSchema} from '../../unified/work-growth';
import {startPlan,guardLearningMethod} from './guide';
import {withGrant} from './grants';
import {uFail} from '../../unified/errors';
const id=z.string().regex(/^[\w-]{1,100}$/),txt=(n:number,min:number)=>z.string().trim().min(min).max(n);
export const practiceRequest=z.object({version:z.number().int().positive(),stepVersion:z.number().int().positive(),stepId:id,attemptId:id,feedbackId:id,title:txt(100,2),context:txt(1000,8),task:txt(1200,16),criterion:txt(600,16),difference:txt(1000,16)}).strict();
async function practice(c:Ctx,planId:string,body:unknown,op:Plan['op']){
 const p=parse(practiceRequest,body),plan=await need<PlanX>(c,KIND.plan,planId),step=await need<StepX>(c,KIND.step,p.stepId),a=await need<AttemptX>(c,KIND.attempt,p.attemptId),f=await need<FeedbackX>(c,KIND.feedback,p.feedbackId);
 if(step.parentId!==plan.id||a.parentId!==step.id||a.data.planId!==plan.id||f.parentId!==step.id||f.data.attemptId!==a.id)uFail('NOT_FOUND','所选作品或反馈不属于当前任务。');
 if(plan.version!==p.version||step.version!==p.stepVersion)uFail('VERSION_CONFLICT','作品或任务已经变化，请重新选择当前版本。');
 if(!['active','completed'].includes(plan.data.state))uFail('STATE_CONFLICT','原任务已暂停或结束，先处理原任务状态再建立复练。');
 const all=await list<AttemptX>(c,KIND.attempt,{parentId:step.id,limit:500});if(all.some(x=>x.data.n>a.data.n))uFail('VERSION_CONFLICT','请依据最新作品建立复练，旧版反馈保留在历史中。');
 const guards:NonNullable<Plan['guards']>=[recordVersionGuard(c.owner,KIND.plan,plan.id,plan.version),recordVersionGuard(c.owner,KIND.step,step.id,step.version),recordVersionGuard(c.owner,KIND.attempt,a.id,a.version),recordVersionGuard(c.owner,KIND.feedback,f.id,f.version)];
 await guardLearningMethod(c,step.data,true,guards);
 if(step.data.ref.skillVersionId){const raw=await need<SkillVersionData>(c,KIND.skillVersion,step.data.ref.skillVersionId),v=await withGrant(c,raw,guards);if(!v||v.data.state!=='published')uFail('STATE_CONFLICT','原方法已撤回或停用，不能据此新建复练。');guards.push(recordVersionGuard(c.owner,KIND.skillVersion,raw.id,raw.version));}
 const provenance=practiceFromSchema.parse({format:'poju-practice/v1',planId:plan.id,stepId:step.id,attemptId:a.id,attemptN:a.data.n,feedbackId:f.id,context:p.context,difference:p.difference,at:at(c)});
 // This is the person's new task and standard. No method body, old work, teacher rubric, files, grants or AI context travel.
 const lead:StepX={planId:'',order:0,ref:{installId:null,skillVersionId:null,stepId:null},instruction:p.task+'\n'+p.context,why:p.difference,inputs:[],artifact:{type:'text',fields:['独立作品','差异说明']},rule:{type:'human_review',message:p.criterion},doneWhen:p.criterion,failureHelp:'',state:'not_started',completion:null,block:null,origin:'manual',kind:'transfer',hints:[],example:null,skipped:null,teaching:{independent:true,entryNote:'',transferNote:p.difference,help:{hints:0,example:false,ai:false},assisted:false}};
 return startPlan(c,{title:p.title,goal:p.context,doneWhen:p.criterion,mode:'coach',learning:true,caseId:plan.data.caseId,trial:!!plan.data.trial,materialIds:[],method:null,source:null,frozen:null,lead:[lead],generate:false,guards,extra:{practiceFrom:provenance}},op);
}
addRoutes([{method:'POST',path:'/guidance/:id/practice',idempotency:'required',handler:(c,r)=>practice(c,r.params.id,r.body,r.op!)}]);
