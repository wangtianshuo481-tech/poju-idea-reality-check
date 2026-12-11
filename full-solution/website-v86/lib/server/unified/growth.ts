// Three durable conversations per project. Only explicit common notes cross roles.
// Uses the existing owner-scoped, atomic CAS/idempotency store and existing AI ledger.
import {z} from 'zod';
import {BREAKTHROUGH_METHODS,METHOD_BUNDLE_VERSION} from '../../breakthrough-method-catalog';
import {addRoutes,parse} from './api';
import {at,commit,get,list,need,recordVersionGuard,uid,type Ctx,type Plan,type Rec} from './db';
import {KIND} from '../../unified/domain';
import {emptyWorkspaceContext,type WorkspaceContext} from '../../unified/workspace-context';
import {uFail} from '../../unified/errors';
import {GROWTH_ROLES,growthProjectDraft,growthProjectSchema,growthMethodDraft,growthMethodSchema,growthActionSchema,growthReviewSchema,growthHandoffSchema,type GrowthProject,type GrowthMethod,type GrowthRole} from '../../growth/domain';

const version=z.number().int().positive(),id=z.string().regex(/^[\w-]{1,100}$/);
const view=(r:Rec)=>({id:r.id,version:r.version,createdAt:r.createdAt,updatedAt:r.updatedAt,...r.data});
async function project(c:Ctx,projectId:string){const row=await need<GrowthProject>(c,KIND.growthProject,projectId,'这个成长项目');parse(growthProjectSchema,row.data);return row;}
function checkVersion(row:Rec,v:number){if(row.version!==v)uFail('VERSION_CONFLICT','内容已在其他页面更新，请重新查看后再保存。');}
const guard=(c:Ctx,row:Rec)=>recordVersionGuard(c.owner,row.kind,row.id,row.version);
async function result(c:Ctx,p:Rec<GrowthProject>){
 const [methods,actions,reviews,handoffs]=await Promise.all([
  list(c,KIND.growthMethod,{parentId:p.id,limit:100}),list(c,KIND.growthAction,{parentId:p.id,limit:200}),
  list(c,KIND.growthReview,{parentId:p.id,limit:201}),list(c,KIND.growthHandoff,{parentId:p.id,limit:101})]);
 return{project:view(p),methods:methods.map(view),actions:actions.map(view),reviews:reviews.slice(0,200).map(view),handoffs:handoffs.slice(0,100).map(view),partial:reviews.length>200||handoffs.length>100};
}
async function create(c:Ctx,body:unknown,op:Plan['op']){
 const input=parse(z.object({title:z.string().trim().min(1).max(160),goal:z.string().trim().max(1200).default('')}).strict(),body);
 const projectId=uid(),threads={breakthrough:uid(),practice:uid(),review:uid()};
 const data:GrowthProject={...input,summary:'',allowAI:true,weeklyMinutes:null,state:'active',threads,privacyRevision:0,activeMethod:null};
 const saved=await commit(c,{op,create:[{kind:KIND.growthProject,id:projectId,data,state:'active'},...GROWTH_ROLES.map(role=>({kind:KIND.workspaceContext,id:threads[role],parentId:threads[role],caseId:projectId,state:'active',data:{...emptyWorkspaceContext(input.title),standalone:true,growth:{projectId,role}}}))],audit:[{action:'growth.project_create',kind:KIND.growthProject,id:projectId}]},()=>({project:{id:projectId,version:1,...data}}));
 return saved.replayed?saved.response:{project:{id:projectId,version:1,...data}};
}
async function update(c:Ctx,projectId:string,body:unknown,op:Plan['op']){
 const input=parse(z.object({version,draft:growthProjectDraft}).strict(),body),p=await project(c,projectId);checkVersion(p,input.version);
 const withdrawn=p.data.allowAI&&!input.draft.allowAI;
 const data={...p.data,...input.draft,privacyRevision:p.data.privacyRevision+(withdrawn?1:0)};
 const change:NonNullable<Plan['change']>=[{rec:p,data,state:data.state}];
 for(const role of GROWTH_ROLES){const context=await need<WorkspaceContext>(c,KIND.workspaceContext,p.data.threads[role]);
  change.push({rec:context,state:data.state==='active'?'active':'paused',data:{...context.data,state:data.state==='active'?'active':'paused'}});
 }
 const saved=await commit(c,{op,change,audit:[{action:'growth.project_update',kind:KIND.growthProject,id:projectId}]},()=>({version:p.version+1}));return saved.replayed?saved.response:{version:p.version+1};
}
async function saveMethod(c:Ctx,projectId:string,body:unknown,op:Plan['op']){
 const input=parse(z.object({id:id.optional(),version:z.number().int().nonnegative(),draft:growthMethodDraft}).strict(),body),p=await project(c,projectId);
 const old=input.id?await need<GrowthMethod>(c,KIND.growthMethod,input.id):null;
 if(old&&old.parentId!==p.id)uFail('NOT_FOUND','这个 Skill 不属于当前项目。');
 if(old?old.version!==input.version:input.version!==0)uFail('VERSION_CONFLICT','Skill 已更新，请重新打开后再修改。');
 if(!old&&await list(c,KIND.growthMethod,{parentId:p.id,limit:101}).then(v=>v.length)>=100)uFail('VALIDATION_FAILED','当前项目已有100个 Skill，请先使用或编辑已有 Skill。');
 const methodId=old?.id??uid(),next=(old?.version??0)+1,data:GrowthMethod={...input.draft,projectId:p.id,status:'draft'};
 const saved=await commit(c,{op,change:[{rec:p,data:p.data},...(old?[{rec:old,data}]:[])],create:[...(!old?[{kind:KIND.growthMethod,id:methodId,parentId:p.id,data}]:[]),{kind:KIND.growthMethodVersion,id:methodId+'_v'+next,parentId:methodId,caseId:p.id,data:{...data,revision:next}}],audit:[{action:'growth.method_save',kind:KIND.growthMethod,id:methodId}]},()=>({id:methodId,version:next}));return saved.replayed?saved.response:{id:methodId,version:next};
}
async function adopt(c:Ctx,projectId:string,body:unknown,op:Plan['op']){
 const input=parse(z.object({version,method:z.object({id,version}).strict().nullable()}).strict(),body),p=await project(c,projectId);checkVersion(p,input.version);
 const guards:NonNullable<Plan['guards']>=[];
 if(input.method){const m=await need(c,KIND.growthMethodVersion,input.method.id+'_v'+input.method.version);if(m.caseId!==p.id)uFail('NOT_FOUND','这个 Skill 不属于当前项目。');guards.push(guard(c,m));}
 const data={...p.data,activeMethod:input.method};
 const saved=await commit(c,{op,guards,change:[{rec:p,data}],audit:[{action:'growth.method_adopt',kind:KIND.growthProject,id:p.id}]},()=>({version:p.version+1}));return saved.replayed?saved.response:{version:p.version+1};
}
async function addAction(c:Ctx,projectId:string,body:unknown,op:Plan['op']){
 const input=parse(growthActionSchema.omit({projectId:true,state:true,method:true}),body),p=await project(c,projectId);
 if((await list(c,KIND.growthAction,{parentId:p.id,limit:201})).length>=200)uFail('VALIDATION_FAILED','当前项目已有200项行动，请先整理已有行动。');
 const actionId=uid(),data={...input,projectId:p.id,state:'active',method:p.data.activeMethod};
 const saved=await commit(c,{op,change:[{rec:p,data:p.data}],create:[{kind:KIND.growthAction,id:actionId,parentId:p.id,data}],audit:[{action:'growth.action_create',kind:KIND.growthAction,id:actionId}]},()=>({id:actionId,version:1}));return saved.replayed?saved.response:{id:actionId,version:1};
}
async function review(c:Ctx,projectId:string,actionId:string,body:unknown,op:Plan['op']){
 const input=parse(growthReviewSchema.omit({projectId:true,actionId:true,method:true}).extend({version,state:z.enum(['active','paused','done','cancelled'])}),body),p=await project(c,projectId),action=await need(c,KIND.growthAction,actionId);
 if(action.parentId!==p.id)uFail('NOT_FOUND','这个行动不属于当前项目。');checkVersion(action,input.version);
 const reviewId=uid(),{version:_,state,...details}=input;
 const data={...details,projectId:p.id,actionId,method:action.data.method};
 const saved=await commit(c,{op,change:[{rec:p,data:p.data},{rec:action,data:{...action.data,state}}],create:[{kind:KIND.growthReview,id:reviewId,parentId:p.id,caseId:actionId,data}],audit:[{action:'growth.action_review',kind:KIND.growthAction,id:actionId}]},()=>({id:reviewId,version:action.version+1}));return saved.replayed?saved.response:{id:reviewId,version:action.version+1};
}
async function handoff(c:Ctx,projectId:string,body:unknown,op:Plan['op']){
 const input=parse(growthHandoffSchema.omit({projectId:true,basis:true}),body),p=await project(c,projectId);if(input.from===input.to)uFail('VALIDATION_FAILED','请选择另一个 Agent。');
 if((await list(c,KIND.growthHandoff,{parentId:p.id,limit:101})).length>=100)uFail('VALIDATION_FAILED','共享记录已满，请先整理已有共享内容。');
 const noteId=uid(),data={...input,projectId:p.id,basis:'user_summary'};
 const saved=await commit(c,{op,create:[{kind:KIND.growthHandoff,id:noteId,parentId:p.id,data}],change:[{rec:p,data:p.data}],audit:[{action:'growth.handoff',kind:KIND.growthHandoff,id:noteId}]},()=>({id:noteId,thread:p.data.threads[input.to]}));return saved.replayed?saved.response:{id:noteId,thread:p.data.threads[input.to]};
}
async function forget(c:Ctx,projectId:string,noteId:string,body:unknown,op:Plan['op']){
 const input=parse(z.object({version}).strict(),body),p=await project(c,projectId),note=await need(c,KIND.growthHandoff,noteId);checkVersion(note,input.version);
 if(note.parentId!==p.id)uFail('NOT_FOUND','这条共享内容不属于当前项目。');
 const saved=await commit(c,{op,change:[{rec:note,deleted:true},{rec:p,data:{...p.data,privacyRevision:p.data.privacyRevision+1}}],audit:[{action:'growth.handoff_forget',kind:KIND.growthHandoff,id:noteId}]},()=>({forgotten:true}));return saved.replayed?saved.response:{forgotten:true};
}
/** Resolve only the exact owning group. No scan of any other role's conversation. */
export async function growthContext(c:Ctx,thread:string,binding:{projectId:string;role:GrowthRole}|undefined){
 if(!binding)return null;
 const p=await project(c,binding.projectId);if(p.data.threads[binding.role]!==thread)uFail('STATE_CONFLICT','对话与项目的关系不匹配。');
 const guards=[guard(c,p)],actions=await list(c,KIND.growthAction,{parentId:p.id,limit:200}),reviews=await list(c,KIND.growthReview,{parentId:p.id,limit:20}),notes=await list(c,KIND.growthHandoff,{parentId:p.id,limit:100});
 let method:null|Record<string,unknown>=null;
 if(p.data.allowAI&&p.data.activeMethod){const ref=p.data.activeMethod,m=await need(c,KIND.growthMethodVersion,ref.id+'_v'+ref.version);if(m.caseId!==p.id)uFail('STATE_CONFLICT','Skill 版本与项目不匹配。');guards.push(guard(c,m));method={id:ref.id,version:ref.version,...m.data};}
 const visible=p.data.allowAI;
 // Display titles can be derived from the first private message; only explicit goal/summary enters another role.
 const context={projectId:p.id,role:binding.role,state:p.data.state,title:'',goal:visible?p.data.goal:'',summary:visible?p.data.summary:'',weeklyMinutes:visible?p.data.weeklyMinutes:null,activeMethod:method,actions:visible?actions.filter(a=>a.data.state==='active').slice(0,10).map(view):[],recentReviews:visible?reviews.slice(0,5).map(view):[],actionsPartial:visible&&actions.filter(a=>a.data.state==='active').length>10,activeMinutesAll:visible?actions.filter(a=>a.data.state==='active').reduce((n,a)=>n+a.data.minutes,0):0,reviewsPartial:visible&&reviews.length>5,handoffs:visible?notes.filter(n=>n.data.to===binding.role).slice(0,6).map(view):[]};
 return{context,guards,privacy:p.data.privacyRevision,state:p.data.state};
}

addRoutes([
 {method:'GET',path:'/growth/methods',handler:async()=>({version:METHOD_BUNDLE_VERSION,methods:BREAKTHROUGH_METHODS.filter(m=>m.audience==='user').map(m=>({id:m.id,title:m.title,description:m.description,phase:m.phase}))})},
 {method:'GET',path:'/growth/projects',handler:async c=>({projects:(await list(c,KIND.growthProject,{limit:200})).map(view)})},
 {method:'POST',path:'/growth/projects',idempotency:'required',handler:(c,r)=>create(c,r.body,r.op!)},
 {method:'GET',path:'/growth/projects/:id',handler:async(c,r)=>result(c,await project(c,r.params.id))},
 {method:'POST',path:'/growth/projects/:id',idempotency:'required',handler:(c,r)=>update(c,r.params.id,r.body,r.op!)},
 {method:'GET',path:'/growth/projects/:id/export',handler:async(c,r)=>{const p=await project(c,r.params.id),data=await result(c,p);return{format:'poju-growth-export',version:1,exportedAt:at(c),...data,methodVersions:(await list(c,KIND.growthMethodVersion,{caseId:p.id,limit:2000})).map(view)};}},
 {method:'POST',path:'/growth/projects/:id/methods',idempotency:'required',handler:(c,r)=>saveMethod(c,r.params.id,r.body,r.op!)},
 {method:'GET',path:'/growth/projects/:id/methods/:method/versions',handler:async(c,r)=>{const p=await project(c,r.params.id),m=await need(c,KIND.growthMethod,r.params.method);if(m.parentId!==p.id)uFail('NOT_FOUND','找不到这个 Skill。');return{versions:(await list(c,KIND.growthMethodVersion,{parentId:m.id,limit:200})).map(view)};}},
 {method:'POST',path:'/growth/projects/:id/adopt',idempotency:'required',handler:(c,r)=>adopt(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/growth/projects/:id/actions',idempotency:'required',handler:(c,r)=>addAction(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/growth/projects/:id/actions/:action/review',idempotency:'required',handler:(c,r)=>review(c,r.params.id,r.params.action,r.body,r.op!)},
 {method:'POST',path:'/growth/projects/:id/handoffs',idempotency:'required',handler:(c,r)=>handoff(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/growth/projects/:id/handoffs/:note/forget',idempotency:'required',handler:(c,r)=>forget(c,r.params.id,r.params.note,r.body,r.op!)},
]);
