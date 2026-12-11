// Explicit user context: no conversation extraction, no source grants, no paid calls.
import {z} from 'zod';
import {addRoutes,parse} from './api';
import {at,commit,get,list,need,recordVersionGuard,sha256,uid,type Ctx,type Plan} from './db';
import {KIND} from '../../unified/domain';
import {contextDraft,contextDraftSchema,contextImpact,contextProblems,emptyWorkspaceContext,workspaceContextSchema,type WorkspaceContext} from '../../unified/workspace-context';
import {uFail} from '../../unified/errors';
import {invalidateWorkspaceBackupContext} from './workspace-backup';
const id=z.string().regex(/^[\w-]{1,100}$/),text=(n:number)=>z.string().trim().max(n);
export async function contextThread(c:Ctx,thread:string){
 parse(id,thread);if(thread==='shared')uFail('VALIDATION_FAILED','请选择一个事项。');
 if(thread==='general')return null;
 // Task and plan identifiers can collide in older imports. A deleted standalone thread must never silently turn
 // into the same-ID plan and expose its old conversation after deletion.
 const local=await get<WorkspaceContext>(c,KIND.workspaceContext,thread,{deleted:true});
 if(local?.data.standalone){if(local.deletedAt)uFail('NOT_FOUND','这个事项不存在，或不属于当前账户。');return{custom:local};}
 const plan=await need<any>(c,KIND.plan,thread,'这个事项');if(plan.data.trial||plan.data.state==='archived')uFail('STATE_CONFLICT','这个项目暂不可用。');return{plan};
}
async function load(c:Ctx,thread:string){
 const target=thread==='shared'?null:await contextThread(c,thread),row=await get<WorkspaceContext>(c,KIND.workspaceContext,thread);
 const data=row?parse(workspaceContextSchema,row.data):emptyWorkspaceContext(thread==='shared'?'跨事项背景':target?.plan?.data.title??'当前事项');
 return{row,data,target};
}
const guard=(c:Ctx,thread:string,row:any)=>row?recordVersionGuard(c.owner,KIND.workspaceContext,thread,row.version):{sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=?)',vals:[c.owner,KIND.workspaceContext,thread]};
export async function workspaceContextBasis(c:Ctx,thread:string,seed?:WorkspaceContext){
 const shared=await load(c,'shared'),local=seed?{row:null,data:parse(workspaceContextSchema,seed),target:null}:await load(c,thread),guards=[guard(c,'shared',shared.row),guard(c,thread,local.row)];
 const visible=(d:WorkspaceContext)=>(d.allowAI?d.entries:[]).filter(e=>e.allowAI).map(({id,kind,text})=>({id,kind,text}));
 const exists=!!seed||!!shared.row||!!local.row;
 const collaborators=[];
 for(const id of local.data.taskSelves??[]){const self=await get<any>(c,KIND.self,id);
  guards.push(self?recordVersionGuard(c.owner,KIND.self,id,self.version):{sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL)',vals:[c.owner,KIND.self,id]});
  if(self?.data.state==='active')collaborators.push({id,name:self.data.name,role:self.data.roleLabel||self.data.role,purpose:self.data.purpose});
 }
 return{local,guards,context:exists?{shared:visible(shared.data),project:visible(local.data),goal:local.data.allowAI?local.data.goal:'',state:local.data.state,weeklyMinutes:local.data.allowAI?local.data.weeklyMinutes:null,tasks:local.data.allowAI?local.data.tasks:[],title:local.data.allowAI?local.data.title:'',...(collaborators.length?{collaborators}: {})}:null,privacy:[shared.data.privacyRevision,local.data.privacyRevision],version:local.row?.version??0};
}
async function overview(c:Ctx,thread:string){
 const x=await load(c,thread),history=await list(c,KIND.workspaceContextDecision,{parentId:thread,limit:21});
 return{thread,version:x.row?.version??0,context:x.data,used:thread==='shared'?null:(await workspaceContextBasis(c,thread)).context,history:history.slice(0,20).map(r=>({id:r.id,...r.data})),more:history.length>20};
}
const updateSchema=z.object({version:z.number().int().nonnegative(),draft:contextDraftSchema,reason:text(1000).min(1)}).strict();
async function prepare(c:Ctx,thread:string,body:unknown){
 const p=parse(updateSchema,body),x=await load(c,thread);if((x.row?.version??0)!==p.version)uFail('VERSION_CONFLICT','背景或安排已更新，请重新查看后预览。');
 if(x.data.growth)uFail('STATE_CONFLICT','请打开项目详情，修改这个项目。');
 const problems=contextProblems(p.draft,x.data);if(problems.length)uFail('VALIDATION_FAILED',problems.join(''));
 if(thread==='shared'&&(p.draft.goal||p.draft.tasks.length||p.draft.weeklyMinutes!==null||p.draft.state!=='active'))uFail('VALIDATION_FAILED','跨事项背景只保存明确允许共用的信息。');
 const impact=contextImpact(x.data,p.draft,at(c).slice(0,10)),hash=await sha256({thread,version:p.version,draft:p.draft,reason:p.reason,date:at(c).slice(0,10)});
 return{p,x,impact,hash};
}
async function preview(c:Ctx,thread:string,body:unknown){const v=await prepare(c,thread,body);return{thread,version:v.p.version,hash:v.hash,impact:v.impact,written:false};}
async function apply(c:Ctx,thread:string,body:unknown,op:Plan['op']){
 const {hash,...input}=parse(updateSchema.extend({hash:z.string().regex(/^[a-f0-9]{64}$/)}),body),v=await prepare(c,thread,input);
 if(hash!==v.hash)uFail('VERSION_CONFLICT','内容在预览后有变化，请重新预览。');
 const decisionId=uid(),data:WorkspaceContext={...v.x.data,...v.p.draft,privacyRevision:v.x.data.privacyRevision+(v.impact.withdrawn?1:0)},guards:NonNullable<Plan['guards']>=[];
 if(!v.x.row)guards.push(guard(c,thread,null));
 if(v.x.target?.plan)guards.push(recordVersionGuard(c.owner,KIND.plan,thread,v.x.target.plan.version));
 const affectsBackupPrivacy=v.x.data.allowAI||v.p.draft.allowAI||[...v.x.data.entries,...v.p.draft.entries].some(entry=>entry.allowAI);
 const result=await commit(c,{op,guards,change:v.x.row?[{rec:v.x.row,data,state:data.state}]:[],create:[...(!v.x.row?[{kind:KIND.workspaceContext,id:thread,parentId:thread,data,state:data.state}]:[]),{kind:KIND.workspaceContextDecision,id:decisionId,parentId:thread,data:{thread,fromVersion:v.p.version,toVersion:v.p.version+1,at:at(c),reason:v.p.reason,before:contextDraft(v.x.data),after:v.p.draft}}],extra:affectsBackupPrivacy?[invalidateWorkspaceBackupContext(c,thread)]:[],audit:[{action:'workspace.context_apply',kind:KIND.workspaceContext,id:thread,meta:{version:v.p.version+1,withdrawn:v.impact.withdrawn}}]},()=>({thread,version:v.p.version+1,decisionId}));
 return result.replayed?result.response:{thread,version:v.p.version+1,decisionId};
}
async function createProject(c:Ctx,body:unknown,op:Plan['op']){
 const p=parse(z.object({title:text(160).min(1),goal:text(1000)}).strict(),body),thread=uid(),data={...emptyWorkspaceContext(p.title),goal:p.goal,standalone:true};
 const result=await commit(c,{op,create:[{kind:KIND.workspaceContext,id:thread,parentId:thread,data,state:'active'}],audit:[{action:'workspace.project_create',kind:KIND.workspaceContext,id:thread}]},()=>({thread,version:1}));return result.replayed?result.response:{thread,version:1};
}
addRoutes([
 {method:'GET',path:'/workspace/context/:thread',handler:(c,r)=>overview(c,r.params.thread)},
 {method:'POST',path:'/workspace/context/:thread/preview',handler:(c,r)=>preview(c,r.params.thread,r.body)},
 {method:'POST',path:'/workspace/context/:thread/apply',idempotency:'required',handler:(c,r)=>apply(c,r.params.thread,r.body,r.op!)},
 {method:'POST',path:'/workspace/projects',idempotency:'required',handler:(c,r)=>createProject(c,r.body,r.op!)},
]);
