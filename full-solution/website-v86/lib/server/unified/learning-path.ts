// Student-owned organization of fixed Skills. No generated curriculum, automatic enrolment or inferred mastery.
import {z} from 'zod';
import {addRoutes,parse} from './api';
import {at,commit,count,get,list,need,recordVersionGuard,uid,sha256,type Ctx,type Plan,type Rec} from './db';
import {KIND,type SkillVersionData} from '../../unified/domain';
import type {PlanX,StepX} from '../../unified/guide-logic';
import {guidanceSchema,entryTargets,ENTRY_KINDS,unknownTools,type Guidance} from '../../unified/skill-schema';
import {learnerContextSchema} from '../../unified/guide-tutor';
import {savedShelfSchema,type SavedShelf} from '../../unified/library-shelf';
import {learningPathSchema,pathCreateSchema,pathEditSchema,pathProgress,pathTargetSchema,pathTargetVersion,PATH_LIMIT,type LearningPathData,type PathTarget,type PathUnit} from '../../unified/learning-path';
import {uFail} from '../../unified/errors';
import {sourceOf,shelf} from './library-shelf';
import {grantForRecipient,grantedVersion} from './grants';
import {createDirect,type StartInput} from './guide';
import {startShared} from './sharing';
import {installPojuCheck} from './poju-reality-check';
import {POJU_CHECK_GUIDANCE,POJU_CHECK_VERSION_ID} from '../../unified/poju-reality-check';
import {CATALOG} from '../../i18n/catalog';
import {getLocaleMessages} from '../../i18n/locale-messages';
import {translate} from '../../i18n/core';
import {learningFollowthrough} from '../../unified/learning-evidence';
import {assessmentBasis} from '../../unified/work-growth';
import {teacherReviewJoin} from './teacher-reviews';

const versionSchema=z.object({version:z.number().int().positive()}).strict();
const pathOf=(c:Ctx,id:string)=>need<LearningPathData>(c,KIND.learningPath,id,'这条学习路线');
function versionOk(path:Rec<LearningPathData>,version:number){if(path.version!==version)uFail('VERSION_CONFLICT','学习路线已经更新，请刷新后再操作。');}
function unitOf(path:Rec<LearningPathData>,id:string){const unit=path.data.units.find(u=>u.id===id);if(!unit)uFail('NOT_FOUND','这个阶段不属于当前学习路线。');return unit;}
async function pathSource(c:Ctx,target:PathTarget){
 const source=await sourceOf(c,target,false);let guidance:Guidance|null=null,canStart=false,canContinue=false;
 if(source.state!=='unavailable'){
  if(target.kind==='share'){const g=await grantForRecipient(c,target.id);const v=g?await grantedVersion<SkillVersionData>(c,g):null;
   if(g&&v){const parsed=guidanceSchema.safeParse(v.data.guidance);guidance=parsed.success?parsed.data:null;canContinue=g.rec.data.allowedActions.includes('start');}}
  else{const v=await get<SkillVersionData>(c,KIND.skillVersion,target.id);const parsed=guidanceSchema.safeParse(v?.data.guidance??(source.builtin?POJU_CHECK_GUIDANCE:null));guidance=parsed.success?parsed.data:null;canContinue=true;}
  canStart=source.state==='available'&&canContinue&&!!guidance&&!guidance.permissions.network&&!unknownTools(guidance.permissions.tools).length;
 }
 return{source,guidance,canStart,canContinue:canContinue&&!!guidance};
}
async function matchingPlan(c:Ctx,unit:PathUnit,id=unit.planId){
 if(!id)return null;const plan=await get<PlanX>(c,KIND.plan,id);if(!plan||plan.data.trial)return null;
 const row=await c.db.prepare("SELECT id FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND json_extract(data,'$.ref.skillVersionId')=? AND deleted_at IS NULL LIMIT 1")
  .bind(c.owner,KIND.step,id,pathTargetVersion(unit.target)).first<{id:string}>();
 const step=row?await get<StepX>(c,KIND.step,row.id):null;return step?{plan,step}:null;
}
async function unitLearning(c:Ctx,unit:PathUnit,bound:Awaited<ReturnType<typeof matchingPlan>>,permitted:boolean){
 if(!permitted)return{available:false,scope:'platform_requests_only',learningEffect:'not_measured',observations:[],suggestions:[]};
 if(!bound)return learningFollowthrough([]);
 const steps=(await list<StepX>(c,KIND.step,{parentId:bound.plan.id,limit:200})).filter(s=>s.data.teaching&&s.data.ref.skillVersionId===pathTargetVersion(unit.target)),current=[];
 for(const st of steps){
  const row=await c.db.prepare("SELECT id,data FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL ORDER BY CAST(json_extract(data,'$.n') AS INTEGER) DESC,created_at DESC,id DESC LIMIT 1").bind(c.owner,KIND.attempt,st.id).first<{id:string;data:string}>();
  if(!row){current.push({id:st.id,currentAttempt:null});continue;}
  const a=JSON.parse(row.data);if(a.planId!==bound.plan.id||a.stepId!==st.id)continue;
  const currentBasis=!!a.assessmentBasis&&a.assessmentBasis===await sha256(assessmentBasis(st.data));
  const feedbackRows=(await c.db.prepare("SELECT id,state,data FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND json_extract(data,'$.attemptId')=? AND deleted_at IS NULL").bind(c.owner,KIND.feedback,st.id,row.id).all<{id:string;state:string;data:string}>()).results;
  const feedback=feedbackRows.flatMap(f=>{const d=JSON.parse(f.data);return d.stepId===st.id&&d.planId===bound.plan.id?[{id:f.id,state:f.state,by:d.by,result:d.result}]:[];});
  const review=await c.db.prepare(`SELECT r.id FROM u_records h ${teacherReviewJoin} WHERE h.owner=? AND h.kind=? AND h.id=? AND h.deleted_at IS NULL AND json_extract(h.data,'$.planId')=? AND json_extract(h.data,'$.stepId')=? AND json_extract(h.data,'$.attemptId')=? AND r.id IS NOT NULL LIMIT 1`).bind(c.owner,KIND.handin,'h-'+row.id,bound.plan.id,st.id,row.id).first<{id:string}>();
  current.push({id:st.id,currentBasis,currentAttempt:{id:row.id,n:a.n,submittedAt:a.submittedAt,teachingEvidence:a.teachingEvidence,aiDrafted:!!a.aiDrafted,restoredGrowth:!!a.restoredGrowth,feedback,teacherReturned:!!review}});
 }
 return learningFollowthrough(current);
}
async function listPaths(c:Ctx,q:URLSearchParams){
 const rows=await list<LearningPathData>(c,KIND.learningPath,{limit:PATH_LIMIT});
 const linked=rows.flatMap(p=>p.data.units.filter(u=>u.planId).map(u=>({key:p.id+':'+u.id,planId:u.planId,versionId:pathTargetVersion(u.target)})));
 const states=new Map<string,string>();
 if(linked.length){const plans=(await c.db.prepare(`SELECT json_extract(d.value,'$.key') key,p.state FROM json_each(?) d JOIN u_records p ON p.id=json_extract(d.value,'$.planId')
  WHERE p.owner=? AND p.kind=? AND p.deleted_at IS NULL AND COALESCE(json_extract(p.data,'$.trial'),0)=0 AND EXISTS(SELECT 1 FROM u_records s WHERE s.owner=p.owner AND s.kind=? AND s.parent_id=p.id AND s.deleted_at IS NULL AND json_extract(s.data,'$.ref.skillVersionId')=json_extract(d.value,'$.versionId'))`)
  .bind(JSON.stringify(linked),c.owner,KIND.plan,KIND.step).all<{key:string;state:string}>()).results;for(const p of plans)states.set(p.key,p.state);}
 return{paths:rows.filter(p=>q.get('state')==='archived'?p.data.state==='archived':p.data.state!=='archived').sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(p=>({id:p.id,version:p.version,title:p.data.title,goal:p.data.goal,mode:p.data.mode,state:p.data.state,updatedAt:p.updatedAt,progress:pathProgress(p.data,new Map(p.data.units.flatMap(u=>{const state=states.get(p.id+':'+u.id);return state?[[u.id,state]]:[];})))})),demo:c.demo};
}
async function viewPath(c:Ctx,id:string){
 const path=await pathOf(c,id),states=new Map<string,string>(),units=[];let previousDone=true;
 for(const unit of path.data.units){const src=await pathSource(c,unit.target),bound=await matchingPlan(c,unit);if(bound)states.set(unit.id,bound.plan.data.state);
  const locked=path.data.mode==='ordered'&&!previousDone&&!bound;
  const targets=src.guidance?entryTargets(src.guidance):null;
  const state=unit.skipped?'skipped':bound?bound.plan.data.state:unit.planId?'missing':'not_started';
  units.push({id:unit.id,target:unit.target,note:unit.note,skipped:unit.skipped,hasLink:!!unit.planId,state,locked,
   source:{title:src.source.title,subtitle:src.source.subtitle,version:src.source.version,builtin:src.source.builtin,state:src.source.state,href:src.source.href,
    description:src.guidance?.description??'',tools:src.guidance?.permissions.tools??[],entries:targets?ENTRY_KINDS.filter(k=>targets[k]).map(kind=>({kind})):[]},
   plan:bound?{id:bound.plan.id,state:bound.plan.data.state,href:'#/act/'+bound.plan.id+'?learningPath='+path.id}:null,
   canStart:path.data.state==='active'&&!locked&&!unit.skipped&&!unit.planId&&src.canStart,
   canContinue:!!bound&&src.canContinue&&bound.plan.data.state!=='archived',learning:await unitLearning(c,unit,bound,src.canContinue)});
  previousDone=previousDone&&(state==='completed'||state==='skipped');
 }
 return{path:{id:path.id,version:path.version,title:path.data.title,goal:path.data.goal,mode:path.data.mode,state:path.data.state,createdAt:path.data.createdAt},units,progress:pathProgress(path.data,states),demo:c.demo};
}
async function chosenUnits(c:Ctx,savedIds:string[],existing:PathUnit[]=[]){
 const units:PathUnit[]=[],guards:NonNullable<Plan['guards']>=[];
 for(const id of savedIds){const saved=await need<SavedShelf>(c,KIND.shelfItem,id,'这项收藏');const parsed=savedShelfSchema.safeParse(saved.data);
  const target=parsed.success?pathTargetSchema.safeParse(parsed.data.target):null;
  if(!target?.success)uFail('VALIDATION_FAILED','学习路线只能组合可执行的教学 Skill；资料卡可以单独用于申请准备。');
  if(existing.some(u=>u.target.kind===target.data.kind&&u.target.id===target.data.id))uFail('VALIDATION_FAILED','这个固定 Skill 版本已经在路线里，请继续已有阶段。');
  const src=await pathSource(c,target.data);if(!src.canStart)uFail('STATE_CONFLICT','所选 Skill 目前不能开始，请先查看版本状态和使用权限。');
  guards.push(recordVersionGuard(c.owner,KIND.shelfItem,saved.id,saved.version),...src.source.guards);
  units.push({id:uid(),target:target.data,label:src.source.title,note:'',planId:null,skipped:null});
 }
 return{units,guards};
}
async function options(c:Ctx,query:URLSearchParams){const params=new URLSearchParams(query);params.set('type','practice');const result=await shelf(c,params),items=[];
 for(const item of result.items){const source=await pathSource(c,item.target as PathTarget);items.push({id:item.id,title:item.title,target:item.target,versionLabel:item.versionLabel,builtin:item.builtin,canSelect:source.canStart});}
 return{...result,items};
}
async function createPath(c:Ctx,body:unknown,op:Plan['op']){
 const p=parse(pathCreateSchema,body);
 if(await count(c,KIND.learningPath)>=PATH_LIMIT)uFail('STATE_CONFLICT','学习路线已达到 100 条上限，请先整理现有路线。');
 const {units,guards}=await chosenUnits(c,p.savedIds);
 const data:LearningPathData={title:p.title,goal:p.goal,mode:p.mode,state:'active',units,createdAt:at(c)};
 guards.push({sql:'(SELECT COUNT(*) FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL)<?',vals:[c.owner,KIND.learningPath,PATH_LIMIT]});
 const result=await commit(c,{create:[{kind:KIND.learningPath,state:'active',data}],guards,op,audit:[{action:'learning_path.create',kind:KIND.learningPath,id:'',meta:{units:units.length}}]},r=>({id:r.created[0].id}));
 return result.replayed?result.response:{id:result.created[0].id};
}
async function appendUnits(c:Ctx,id:string,body:unknown,op:Plan['op']){
 const p=parse(versionSchema.extend({savedIds:pathCreateSchema.shape.savedIds}).strict(),body),path=await pathOf(c,id);versionOk(path,p.version);
 if(path.data.units.length+p.savedIds.length>12)uFail('VALIDATION_FAILED','一条学习路线最多包含 12 个阶段。');
 const {units,guards}=await chosenUnits(c,p.savedIds,path.data.units);
 const result=await commit(c,{change:[{rec:path,data:{...path.data,units:[...path.data.units,...units]}}],guards,op,audit:[{action:'learning_path.append',kind:KIND.learningPath,id,meta:{units:units.length}}]},()=>({id,version:path.version+1}));
 return result.replayed?result.response:{id,version:path.version+1};
}
async function editPath(c:Ctx,id:string,body:unknown,op:Plan['op']){
 const p=parse(pathEditSchema,body),path=await pathOf(c,id);versionOk(path,p.version);
 // Targets and linked work are server-held. Editing organizes stages without rewriting a Skill or its task.
 const units=p.units.map(unit=>({...unitOf(path,unit.id),note:unit.note}));
 const data={...path.data,title:p.title,goal:p.goal,mode:p.mode,units};
 const result=await commit(c,{change:[{rec:path,data}],op,audit:[{action:'learning_path.edit',kind:KIND.learningPath,id}]},()=>({id,version:path.version+1}));
 return result.replayed?result.response:{id,version:path.version+1};
}
async function setState(c:Ctx,id:string,body:unknown,op:Plan['op']){
 const p=parse(versionSchema.extend({state:z.enum(['active','paused','archived'])}).strict(),body),path=await pathOf(c,id);versionOk(path,p.version);
 const result=await commit(c,{change:[{rec:path,data:{...path.data,state:p.state},state:p.state}],op,audit:[{action:'learning_path.state',kind:KIND.learningPath,id,meta:{state:p.state}}]},()=>({id,state:p.state,version:path.version+1}));
 return result.replayed?result.response:{id,state:p.state,version:path.version+1};
}
async function startGuards(c:Ctx,path:Rec<LearningPathData>,unit:PathUnit){
 if(path.data.state!=='active')uFail('STATE_CONFLICT','请先恢复学习路线，再开始新的阶段。');
 // The path itself is changed by the same batch, so its CAS is enforced by alsoChange, not an old-version read guard.
 const guards:NonNullable<Plan['guards']>=[];
 if(path.data.mode==='ordered')for(const prior of path.data.units.slice(0,path.data.units.findIndex(u=>u.id===unit.id))){if(prior.skipped)continue;
  const bound=await matchingPlan(c,prior);if(bound?.plan.data.state!=='completed')uFail('STATE_CONFLICT','前面的阶段尚未完成。可以先继续、明确跳过，或改成自由顺序。');
  guards.push(recordVersionGuard(c.owner,KIND.plan,bound.plan.id,bound.plan.version),recordVersionGuard(c.owner,KIND.step,bound.step.id,bound.step.version));
 }
 return guards;
}
const startSchema=versionSchema.extend({entry:z.enum(ENTRY_KINDS).optional(),grantTools:z.array(z.string().max(60)).max(12).default([]),learnerContext:learnerContextSchema.nullable().optional()}).strict();
async function startUnit(c:Ctx,id:string,unitId:string,body:unknown,op:Plan['op']){
 const p=parse(startSchema,body),path=await pathOf(c,id),unit=unitOf(path,unitId);versionOk(path,p.version);
 if(unit.planId){const bound=await matchingPlan(c,unit);if(!bound)uFail('STATE_CONFLICT','关联的任务已不可用，请先解除关联再选择。');
  const response={plan:{id:bound.plan.id},existing:true};const result=await commit(c,{op},()=>response);return result.replayed?result.response:response;}
 if(unit.skipped)uFail('STATE_CONFLICT','请先取消跳过，再开始这个阶段。');
 const guards=await startGuards(c,path,unit);let src=await pathSource(c,unit.target);
 if(!src.canStart||!src.guidance)uFail('STATE_CONFLICT','所选 Skill 目前不能开始，请先查看版本状态和使用权限。');
 if(src.source.builtin&&unit.target.id===POJU_CHECK_VERSION_ID){await installPojuCheck(c);src=await pathSource(c,unit.target);}
 guards.push(...src.source.guards);
 const alsoChange:StartInput['alsoChange']=planId=>[{rec:path,data:{...path.data,units:path.data.units.map(u=>u.id===unit.id?{...u,planId}:u)}}];
 const context=p.learnerContext?{learnerContext:p.learnerContext}:{};
 if(unit.target.kind==='share')return startShared(c,unit.target.id,{entry:p.entry,grantTools:p.grantTools,...context},op??null,{guards,alsoChange});
 return createDirect(c,{title:src.guidance!.title.slice(0,160),goal:src.guidance!.goals[0]??'',skillVersionId:unit.target.id,grantTools:p.grantTools,entry:p.entry,generate:false,...context},op,guards,alsoChange);
}
async function candidates(c:Ctx,id:string,unitId:string){
 const path=await pathOf(c,id),unit=unitOf(path,unitId),source=await pathSource(c,unit.target);
 if(!source.canContinue)return{plans:[]};
 const plans=(await c.db.prepare(`SELECT DISTINCT p.id,json_extract(p.data,'$.title') title,p.state FROM u_records p JOIN u_records s ON s.owner=p.owner AND s.parent_id=p.id AND s.kind=? AND s.deleted_at IS NULL
  WHERE p.owner=? AND p.kind=? AND p.deleted_at IS NULL AND p.state IN ('active','paused','completed') AND COALESCE(json_extract(p.data,'$.trial'),0)=0 AND json_extract(s.data,'$.ref.skillVersionId')=? ORDER BY p.updated_at DESC,p.id LIMIT 20`)
  .bind(KIND.step,c.owner,KIND.plan,pathTargetVersion(unit.target)).all<{id:string;title:string;state:string}>()).results;
 return{plans};
}
async function linkUnit(c:Ctx,id:string,unitId:string,body:unknown,op:Plan['op']){
 const p=parse(versionSchema.extend({planId:z.string().regex(/^[\w-]{1,100}$/).nullable()}).strict(),body),path=await pathOf(c,id),unit=unitOf(path,unitId);versionOk(path,p.version);
 const guards:NonNullable<Plan['guards']>=[];
 if(p.planId){if(unit.planId&&unit.planId!==p.planId)uFail('STATE_CONFLICT','请先解除原任务关联，再选择另一个任务。');
  const src=await pathSource(c,unit.target),bound=await matchingPlan(c,unit,p.planId);
  if(!src.canContinue||!bound||bound.plan.data.state==='archived')uFail('NOT_FOUND','这个任务不属于你，或没有使用本阶段的固定 Skill 版本。');
  guards.push(...src.source.guards,recordVersionGuard(c.owner,KIND.plan,bound.plan.id,bound.plan.version),recordVersionGuard(c.owner,KIND.step,bound.step.id,bound.step.version));}
 const result=await commit(c,{change:[{rec:path,data:{...path.data,units:path.data.units.map(u=>u.id===unit.id?{...u,planId:p.planId}:u)}}],guards,op,
  audit:[{action:p.planId?'learning_path.link':'learning_path.unlink',kind:KIND.learningPath,id,meta:{unitId}}]},()=>({id,version:path.version+1}));
 return result.replayed?result.response:{id,version:path.version+1};
}
async function skipUnit(c:Ctx,id:string,unitId:string,body:unknown,op:Plan['op']){
 const p=parse(versionSchema.extend({reason:z.string().trim().min(3).max(600).nullable()}).strict(),body),path=await pathOf(c,id),unit=unitOf(path,unitId);versionOk(path,p.version);
 const skipped=p.reason?{reason:p.reason,at:at(c)}:null;
 const result=await commit(c,{change:[{rec:path,data:{...path.data,units:path.data.units.map(u=>u.id===unit.id?{...u,skipped}:u)}}],op,
  audit:[{action:skipped?'learning_path.skip':'learning_path.unskip',kind:KIND.learningPath,id,meta:{unitId}}]},()=>({id,version:path.version+1}));
 return result.replayed?result.response:{id,version:path.version+1};
}
async function exportPath(c:Ctx,id:string){
 const view=await viewPath(c,id),messages=await getLocaleMessages(c.lang);const T=(key:string)=>translate(CATALOG,c.lang,key,undefined,messages);
 const lines=['# '+view.path.title,'',view.path.goal,'',T('路线记录的是任务进度，不代表已经掌握，也不会生成学历或证书。'),''];
 for(const [i,unit]of view.units.entries()){
  lines.push('## '+(i+1)+'. '+(unit.source.title||T('原内容暂不可用')),'',unit.note,'',T('阶段状态')+': '+T(({not_started:'尚未开始',active:'进行中',paused:'已暂缓',completed:'任务已完成',archived:'任务已归档',skipped:'已明确跳过',missing:'关联任务不可用'} as Record<string,string>)[unit.state]??'关联任务不可用'));
  if(unit.skipped)lines.push(T('跳过原因')+': '+unit.skipped.reason);
  if(unit.plan)lines.push(T('任务记录')+': '+unit.plan.href);
  lines.push('');
 }
 return{filename:'learning-path-'+id+'.md',markdown:lines.join('\n')};
}
addRoutes([
 {method:'GET',path:'/learning-paths',handler:(c,r)=>listPaths(c,r.query)},
 {method:'GET',path:'/learning-paths/options',handler:(c,r)=>options(c,r.query)},
 {method:'POST',path:'/learning-paths',idempotency:'required',handler:(c,r)=>createPath(c,r.body,r.op!)},
 {method:'GET',path:'/learning-paths/:id',handler:(c,r)=>viewPath(c,r.params.id)},
 {method:'PATCH',path:'/learning-paths/:id',idempotency:'required',handler:(c,r)=>editPath(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/learning-paths/:id/state',idempotency:'required',handler:(c,r)=>setState(c,r.params.id,r.body,r.op!)},
 {method:'GET',path:'/learning-paths/:id/export',handler:(c,r)=>exportPath(c,r.params.id)},
 {method:'POST',path:'/learning-paths/:id/units',idempotency:'required',handler:(c,r)=>appendUnits(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/learning-paths/:id/units/:unitId/start',idempotency:'required',handler:(c,r)=>startUnit(c,r.params.id,r.params.unitId,r.body,r.op!)},
 {method:'GET',path:'/learning-paths/:id/units/:unitId/candidates',handler:(c,r)=>candidates(c,r.params.id,r.params.unitId)},
 {method:'POST',path:'/learning-paths/:id/units/:unitId/link',idempotency:'required',handler:(c,r)=>linkUnit(c,r.params.id,r.params.unitId,r.body,r.op!)},
 {method:'POST',path:'/learning-paths/:id/units/:unitId/skip',idempotency:'required',handler:(c,r)=>skipUnit(c,r.params.id,r.params.unitId,r.body,r.op!)},
]);
