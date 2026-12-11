import {z} from 'zod';
import {addRoutes,parse} from './api';
import {at,commit,get,need,recordVersionGuard,sha256,type Ctx,type Plan,type Rec} from './db';
import {KIND} from '../../unified/domain';
import {uFail} from '../../unified/errors';
import {refForNewTask} from './reflib';
import {japanStart} from './japan';
import {japanSourceStepLanguage} from '../../unified/japan-source-read';
import {japanApplicationGuideStepLanguage} from '../../unified/japan-application-guide';
import {taskManagementSchema,taskManagementKey,type TaskManagement} from '../../unified/workspace-task-management';
const reference=z.object({kind:z.enum(['jp_school','jp_lab','jp_faculty']),id:z.string().regex(/^[\w-]{1,80}$/),rev:z.number().int().positive().max(999999)}).strict();
// Return to work by its latest activity, including an edit saved without sending a message.
const lastActivity = `MAX(p.updated_at,COALESCE((
 SELECT MAX(activity.updated_at) FROM u_records activity
 WHERE activity.owner=p.owner AND activity.kind IN ('${KIND.workspaceMessage}','${KIND.workspaceArtifact}')
 AND activity.parent_id=p.id AND activity.deleted_at IS NULL),p.updated_at))`;
const managementJoin=`LEFT JOIN u_records tm ON tm.owner=p.owner AND tm.kind='${KIND.workspaceTaskManagement}'
 AND tm.parent_id=p.id AND json_extract(tm.data,'$.targetKind')=CASE WHEN p.kind='${KIND.workspaceContext}' THEN 'task' ELSE 'plan' END
 AND tm.deleted_at IS NULL`;
const managementFields=`COALESCE(tm.version,0) managementVersion,COALESCE(json_extract(tm.data,'$.pinned'),0) pinned,
 COALESCE(json_extract(tm.data,'$.archived'),0) archived,
 COALESCE(json_extract(tm.data,'$.titleOverride'),json_extract(p.data,'$.japan.refs[0].title'),json_extract(p.data,'$.title')) displayTitle`;
const flags=(row:any)=>({...row,custom:!!row.custom,pinned:!!row.pinned,archived:!!row.archived});
const cursorS=z.string().refine(value=>{
 const fields=value.split('|'),legacy=fields.length===3,offset=legacy?0:1;
 if(!legacy&&(fields.length!==4||!['0','1'].includes(fields[0])))return false;
 const [stamp,id,custom]=fields.slice(offset),date=new Date(stamp);
 return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(stamp)&&Number.isFinite(date.getTime())&&date.toISOString()===stamp&&/^[\w-]{1,100}$/.test(id)&&['0','1'].includes(custom);
});

async function history(c:Ctx,query:URLSearchParams){
 const {after,status,q}=parse(z.object({
  view:z.literal('history'),
  after:cursorS.optional(),status:z.enum(['active','archived']).default('active'),q:z.string().trim().max(160).default(''),
 }).strict(),Object.fromEntries(query));
 const split=after?.split('|'),cursor=split?.length===3?['0',...split]:split;
 const pageSize=50;
 const rows=await c.db.prepare(`WITH task_history AS (
  SELECT p.id,${lastActivity} updatedAt,json_extract(p.data,'$.title') title,
    json_extract(p.data,'$.state') state,json_extract(p.data,'$.japan.refs[0].title') referenceTitle,
    (p.kind=?) custom,${managementFields}
  FROM u_records p ${managementJoin} WHERE p.owner=? AND p.deleted_at IS NULL AND (
    (p.kind=? AND json_extract(p.data,'$.standalone')=1 AND json_type(p.data,'$.growth') IS NULL) OR
    (p.kind=? AND COALESCE(json_extract(p.data,'$.trial'),0)=0 AND json_extract(p.data,'$.state')<>'archived')
  ))
  SELECT * FROM task_history WHERE archived=? AND (?='' OR instr(lower(displayTitle),lower(?))>0)
  ${cursor?'AND (pinned < ? OR (pinned = ? AND (updatedAt < ? OR (updatedAt = ? AND (id > ? OR (id = ? AND custom < ?))))))':''}
  ORDER BY pinned DESC,updatedAt DESC,id,custom DESC LIMIT ?`)
  .bind(KIND.workspaceContext,c.owner,KIND.workspaceContext,KIND.plan,
   status==='archived'?1:0,q,q,
   ...(cursor?[Number(cursor[0]),Number(cursor[0]),cursor[1],cursor[1],cursor[2],cursor[2],Number(cursor[3])]:[]),pageSize+1)
  .all<any>();
 const tasks=rows.results.slice(0,pageSize).map(flags);
 const last=tasks.at(-1);
 const nextCursor=rows.results.length>pageSize&&last?[...(last.pinned?[1]:[]),last.updatedAt,last.id,Number(last.custom)].join('|'):null;
 return {tasks,limited:!!nextCursor,nextCursor};
}
async function index(c:Ctx,query:URLSearchParams){
 if(query.get('view')==='history')return history(c,query);
 const {selected}=parse(z.object({selected:z.string().regex(/^[\w-]{1,100}$/).optional()}).strict(),Object.fromEntries(query));
 const touched=lastActivity;
 const {results}=await c.db.prepare(`SELECT p.id,p.version,${touched} updatedAt,
  json_extract(p.data,'$.title') title,json_extract(p.data,'$.state') state,
  json_extract(p.data,'$.japan.refs[0].title') referenceTitle,${managementFields},
  s.id stepId,json_extract(s.data,'$.instruction') instruction,s.state stepState,
  json_extract(p.data,'$.japan') japanContext,s.data stepData
  FROM u_records p ${managementJoin} LEFT JOIN u_records s ON s.owner=p.owner AND s.kind=? AND s.id=json_extract(p.data,'$.currentStepId') AND s.deleted_at IS NULL
  WHERE p.owner=? AND p.kind=? AND p.deleted_at IS NULL AND COALESCE(json_extract(p.data,'$.trial'),0)=0
   AND json_extract(p.data,'$.state')<>'archived' AND (COALESCE(json_extract(tm.data,'$.archived'),0)=0 OR p.id=?)
  ORDER BY CASE WHEN p.id=? THEN 0 ELSE 1 END,CASE json_extract(p.data,'$.state') WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,updatedAt DESC,p.id LIMIT 51`)
  .bind(KIND.step,c.owner,KIND.plan,selected??'',selected??'').all<any>();
 const custom=(await c.db.prepare(`SELECT p.id,p.version,${touched} updatedAt,json_extract(p.data,'$.title') title,json_extract(p.data,'$.state') state,${managementFields} FROM u_records p ${managementJoin} WHERE p.owner=? AND p.kind=? AND p.deleted_at IS NULL AND json_extract(p.data,'$.standalone')=1 AND (json_type(p.data,'$.growth') IS NULL OR p.id=?) AND (COALESCE(json_extract(tm.data,'$.archived'),0)=0 OR p.id=?) ORDER BY CASE WHEN p.id=? THEN 0 ELSE 1 END,updatedAt DESC,p.id LIMIT 51`).bind(c.owner,KIND.workspaceContext,selected??'',selected??'',selected??'').all<any>()).results;
 const tasks=(results??[]).slice(0,50).map(({japanContext,stepData,...task})=>{
  let sourceReadStep=false,applicationGuideStep=false;
  try{const plan={japan:typeof japanContext==='string'?JSON.parse(japanContext):japanContext},step=typeof stepData==='string'?JSON.parse(stepData):stepData??{};sourceReadStep=!!japanSourceStepLanguage(plan,step);applicationGuideStep=!!japanApplicationGuideStepLanguage(plan,step);}catch{/* An unavailable or older step keeps its original display. */}
  return {...flags({...task,custom:false}),sourceReadStep,applicationGuideStep};
 });
 return {tasks:[...custom.slice(0,50).map(x=>flags({...x,referenceTitle:null,custom:true})),...tasks],limited:(results?.length??0)>50||custom.length>50};
}
const kindS=z.enum(['task','plan']);
async function managed(c:Ctx,rawKind:string,id:string){
 const kind=parse(kindS,rawKind),root=await need<any>(c,kind==='task'?KIND.workspaceContext:KIND.plan,id,'这个任务');
 if(kind==='task'&&!root.data.standalone||kind==='plan'&&root.data.trial)uFail('NOT_FOUND','这个任务不存在，或不属于当前账户。');
 const metaId=await sha256(taskManagementKey(kind,id)),meta=await get<TaskManagement>(c,KIND.workspaceTaskManagement,metaId);
 const data=meta?parse(taskManagementSchema,meta.data):{targetKind:kind,targetId:id,titleOverride:null,pinned:false,archived:false} satisfies TaskManagement;
 return {kind,root,metaId,meta,data};
}
function taskView(x:Awaited<ReturnType<typeof managed>>){return{id:x.root.id,custom:x.kind==='task',version:x.meta?.version??0,managementVersion:x.meta?.version??0,
 title:x.root.data.title,referenceTitle:x.root.data.japan?.refs?.[0]?.title??null,displayTitle:x.data.titleOverride??x.root.data.japan?.refs?.[0]?.title??x.root.data.title,
 pinned:x.data.pinned,archived:x.data.archived,updatedAt:x.root.updatedAt,state:x.root.data.state};}
async function manage(c:Ctx,kind:string,id:string,body:unknown,op:Plan['op']){
 const input=parse(z.object({version:z.number().int().nonnegative(),action:z.enum(['rename','pin','unpin','archive','unarchive','delete']),title:z.string().trim().min(1).max(160).optional()}).strict(),body);
 if((input.action==='rename')!==!!input.title)uFail('VALIDATION_FAILED','请填写任务名称。');
 const x=await managed(c,kind,id);
 if(x.root.data.growth)uFail('STATE_CONFLICT','请打开项目详情，修改这个项目。');
 if(input.version!==(x.meta?.version??0))uFail('VERSION_CONFLICT','任务已在其他页面更新，请刷新后再试。');
 const data:TaskManagement={...x.data,...(input.action==='rename'?{titleOverride:input.title!}:{}),
  ...(input.action==='pin'||input.action==='unpin'?{pinned:input.action==='pin'}:{}),
  ...(input.action==='archive'||input.action==='unarchive'?{archived:input.action==='archive'}:{})};
 const deleting=input.action==='delete',change:NonNullable<Plan['change']>=[];
 // Renaming is presentation-only. Rewriting context/plan titles or their versions would invalidate the original
 // message's authority hash and hide existing generated answers and deliverables.
 if(deleting){
  change.push({rec:x.root,deleted:true});
  // A plan's local background is owned by that plan. A same-ID standalone task is a distinct root and is preserved.
  if(x.kind==='plan'){const context=await get<any>(c,KIND.workspaceContext,id);if(context&&!context.data.standalone)change.push({rec:context,deleted:true});}
 }
 const guards:NonNullable<Plan['guards']>=[...(!change.some(v=>v.rec.kind===x.root.kind&&v.rec.id===id)?[recordVersionGuard(c.owner,x.root.kind,id,x.root.version)]:[]),
  ...(!x.meta?[{sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=?)',vals:[c.owner,KIND.workspaceTaskManagement,x.metaId]}]:[])];
 const response={...taskView({...x,data}),version:(x.meta?.version??0)+1,managementVersion:(x.meta?.version??0)+1,action:input.action,deleted:deleting};
 const cancelJobs:NonNullable<Plan['extra']>=deleting?[(gate,vals)=>c.db.prepare(`UPDATE u_jobs SET cancel_requested=1,
  state=CASE WHEN state='queued' THEN 'cancelled' ELSE state END,updated_at=? WHERE owner=? AND state IN ('queued','running')
  AND ((?='plan' AND kind LIKE 'guide.%' AND target_id=?) OR target_id IN (SELECT r.id FROM u_records r WHERE r.owner=? AND (
   (r.kind='${KIND.workspaceMessage}' AND r.parent_id=?) OR
   (?='plan' AND r.kind IN ('${KIND.step}','${KIND.attempt}','${KIND.tutorQuestion}','${KIND.materialImpact}') AND (r.parent_id=? OR json_extract(r.data,'$.planId')=?))
  ))) AND ${gate}`).bind(at(c),c.owner,x.kind,id,c.owner,id,x.kind,id,id,...vals)]:[];
 const result=await commit(c,{op,guards,extra:cancelJobs,change:[...change,...(x.meta?[{rec:x.meta,data}]:[])],
  create:x.meta?[]:[{kind:KIND.workspaceTaskManagement,id:x.metaId,parentId:id,state:'active',data}],
  audit:[{action:'workspace.task_'+input.action,kind:x.root.kind,id}]},()=>response);
 return result.replayed?result.response:response;
}
async function add(c:Ctx,body:unknown,op:Plan['op']){
 const {ref}=parse(z.object({ref:reference}).strict(),body);
 const sourceGuards:NonNullable<Plan['guards']>=[],source=await refForNewTask(c,ref.kind,ref.id,ref.rev,sourceGuards);
 if(!source||source.data.cardKind==='directory')uFail('NOT_FOUND','资料库里没有这一条。');
 const previous=await c.db.prepare(`SELECT p.id,p.version,p.deleted_at deletedAt,json_extract(p.data,'$.state') state,
  COALESCE(json_extract(tm.data,'$.archived'),0) workspaceArchived,COALESCE(tm.version,0) managementVersion
  FROM u_records p ${managementJoin} WHERE p.owner=? AND p.kind=?
  AND COALESCE(json_extract(p.data,'$.trial'),0)=0 AND EXISTS(SELECT 1 FROM json_each(p.data,'$.japan.refs') r
   WHERE json_extract(r.value,'$.kind')=? AND json_extract(r.value,'$.id')=? AND json_extract(r.value,'$.rev')=?)
  ORDER BY CASE WHEN p.deleted_at IS NULL AND json_extract(p.data,'$.state')<>'archived' AND COALESCE(json_extract(tm.data,'$.archived'),0)=0 THEN 0 ELSE 1 END,
   CASE json_extract(p.data,'$.state') WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,p.updated_at DESC,p.id LIMIT 1`)
  .bind(c.owner,KIND.plan,ref.kind,ref.id,ref.rev).first<{id:string;version:number;deletedAt:string|null;state:string;workspaceArchived:number;managementVersion:number}>();
 const reusable=previous&&!previous.deletedAt&&previous.state!=='archived'&&!previous.workspaceArchived;
 const generation=reusable?'':previous?[previous.id,previous.version,previous.deletedAt??previous.state,previous.workspaceArchived?previous.managementVersion:''].join(':'):'';
 let planId=reusable?previous.id:undefined;
 if(!planId){
  const intent=ref.kind==='jp_faculty'?'outreach':'application';
  const input={refs:[ref],intent,methodIds:[intent==='outreach'?'lab-outreach':'japan-grad-application'],own:{}};
  // A target's stable inner operation makes concurrent plus clicks with different outer keys reuse one real plan.
  // The ordinary Japan starter retains its source snapshots, rights and deterministic first step, with no AI job.
  const started=await japanStart(c,input,{scope:'POST /workspace/skills/add:reference',key:await sha256([ref.kind,ref.id,ref.rev,generation]),request:input},{stableSnapshots:true,snapshotGeneration:generation}) as {plan:{id:string}};
  planId=started.plan.id;
 }
 const plan=await get(c,KIND.plan,planId);
 if(!plan)uFail('NOT_FOUND','当前任务暂不可用，请重新选择。');
 const response={planId,existing:!!reusable,at:at(c)};
 const result=await commit(c,{op,guards:sourceGuards,audit:[{action:'workspace.reference_add',kind:KIND.plan,id:planId,meta:{kind:ref.kind,id:ref.id,rev:ref.rev}}]},()=>response);
 return result.replayed?result.response:response;
}
addRoutes([
 {method:'GET',path:'/workspace',handler:(c,r)=>index(c,r.query)},
 {method:'GET',path:'/workspace/tasks/:kind/:id',handler:async(c,r)=>taskView(await managed(c,r.params.kind,r.params.id))},
 {method:'POST',path:'/workspace/tasks/:kind/:id/manage',idempotency:'required',handler:(c,r)=>manage(c,r.params.kind,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/workspace/skills/add',idempotency:'required',handler:(c,r)=>add(c,r.body,r.op!)},
]);
