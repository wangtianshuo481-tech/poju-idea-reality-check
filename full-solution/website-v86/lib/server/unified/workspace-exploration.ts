// Explicit bridge: original task -> bounded exploration -> one reviewed next action in the original task.
import {z} from 'zod';
import {addRoutes,parse} from './api';
import {commit,get,need,recordVersionGuard,sha256,uid,at,type Ctx,type Plan,type Rec} from './db';
import {currentTask,taskMaterialSnapshot} from './task-materials';
import {createForUnderstanding} from './explore';
import {caseContext} from './cases';
import {enqueueStmt,jobsOfTarget} from './jobs';
import {runSpend,budgetConfig} from './budget';
import {KIND,type MaterialData,type SnapshotData} from '../../unified/domain';
import {contextDraft,contextDraftSchema} from '../../unified/workspace-context';
import type {ExploreRun,ExploreCandidate} from '../../unified/explore-schemas';
import {taskGrantsCover} from '../../unified/task-materials';
import {uFail} from '../../unified/errors';
import {pageCursor,readPageCursor} from './workspace-pages';
const ORIGIN=KIND.workspaceExplorationOrigin,ADOPT=KIND.workspaceExplorationAdoption;
const key=z.string().regex(/^[\w-]{1,100}$/),base=z.object({version:z.number().int().positive(),statement:z.string().trim().min(2).max(4000),materialIds:z.array(key).max(6),requested:z.number().int().min(10).max(500),budget:z.object({maxCalls:z.number().int().min(3).max(120),maxSearches:z.number().int().min(0).max(60),deadlineMinutes:z.number().int().min(5).max(60),money:z.number().int().positive().nullable()}).strict()}).strict();
async function preparation(c:Ctx,thread:string){
 const {row,context}=await currentTask(c,thread),snap=await taskMaterialSnapshot(c,context.taskMaterials),cfg=(await budgetConfig(c)).value;
 const permitted=snap.materials.filter(m=>m.available&&m.usage?.source==='own_work');
 const entries=context.allowAI?context.entries.filter(e=>e.allowAI):[];
 const statement=[context.goal||context.title,...entries.map(e=>e.kind+': '+e.text),...(context.weeklyMinutes!==null?['每周可用分钟：'+context.weeklyMinutes]:[])].join('\n').slice(0,4000);
 return{row,context,snap,cfg,view:{thread,version:row.version,statement,materials:permitted,requested:10,budget:{maxCalls:12,maxSearches:4,deadlineMinutes:10,money:cfg.runLimit},currency:cfg.currency,excluded:snap.materials.length-permitted.length}};
}
async function checked(c:Ctx,thread:string,body:unknown){const p=parse(base,body),v=await preparation(c,thread);if(p.version!==v.row.version)uFail('VERSION_CONFLICT','资料更新了，请先刷新后再确认。');
 const selected=v.snap.grants.filter(m=>p.materialIds.includes(m.id));if(selected.length!==new Set(p.materialIds).size||selected.some(m=>m.usage?.source!=='own_work'))uFail('VALIDATION_FAILED','请重新核对资料版本和许可范围。');
 const guards=[recordVersionGuard(c.owner,KIND.workspaceContext,thread,p.version),...v.snap.guards];
 const hash=await sha256({thread,p,selected});return{...v,p,selected,guards,hash};}
async function start(c:Ctx,thread:string,body:unknown,op:Plan['op']){
 const {hash,...b}=parse(base.extend({hash:z.string().length(64)}).strict(),body),v=await checked(c,thread,b);if(hash!==v.hash)uFail('VERSION_CONFLICT','资料更新了，请先刷新后再确认。');
 return createForUnderstanding(c,{statement:v.p.statement,title:v.context.title.slice(0,120),constraints:[],avoid:[],resources:'',requested:v.p.requested,budget:v.p.budget},op,{workspaceThread:thread,guards:v.guards,records:(caseId,runId)=>[
  {kind:ORIGIN,id:caseId,parentId:caseId,caseId,data:{thread,version:v.row.version,privacyRevision:v.context.privacyRevision,runId,materialPins:v.selected,createdAt:at(c)}},
  ...v.selected.map(m=>({kind:KIND.consent,id:uid(),parentId:caseId,caseId,data:{objectKind:'material',objectId:m.id,caseId,purpose:'本人明确允许将所选本人资料用于这次有界探索',grantedAt:at(c),revokedAt:null}})),
 ]});
}
async function origin(c:Ctx,runId:string){const run=await need<ExploreRun>(c,KIND.run,runId),o=await get<any>(c,ORIGIN,run.data.caseId);return{run,o};}
export async function workspaceExploreAccess(c:Ctx,run:ExploreRun){
 const link=await get<any>(c,ORIGIN,run.caseId);if(!link)return{readable:!run.workspaceOrigin,active:!run.workspaceOrigin};
 if(link.data.restored)return{readable:false,active:false};
 try{const {context}=await currentTask(c,link.data.thread),snapshot=await taskMaterialSnapshot(c,context.taskMaterials);const consents=(await c.db.prepare("SELECT json_extract(data,'$.objectId') id FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL AND json_extract(data,'$.revokedAt') IS NULL").bind(c.owner,KIND.consent,run.caseId).all<{id:string}>()).results;const readable=context.privacyRevision===link.data.privacyRevision&&taskGrantsCover(snapshot.grants,link.data.materialPins)&&link.data.materialPins.every((p:any)=>consents.some(s=>s.id===p.id));return{readable,active:readable&&context.state==='active'};}catch{return{readable:false,active:false};}
}
export async function assertWorkspaceExploreReadable(c:Ctx,id:string){const run=await get<ExploreRun>(c,KIND.run,id);if(run&&!(await workspaceExploreAccess(c,run.data)).readable)uFail('STATE_CONFLICT','请重新核对资料版本和许可范围。');}
async function adoptPreview(c:Ctx,runId:string,candidateId:string){
 const {run,o}=await origin(c,runId);await assertWorkspaceExploreReadable(c,runId);if(!o)uFail('NOT_FOUND','请选择一个事项。');const cand=await need<ExploreCandidate>(c,KIND.candidate,candidateId);if(cand.parentId!==runId)uFail('NOT_FOUND','请选择一个事项。');
 if(!['completed','completed_with_gaps','cancelled'].includes(run.data.state)||cand.data.dropped||cand.data.mergedInto||cand.data.constraint==='fail')uFail('STATE_CONFLICT','当前状态不允许这项操作。请刷新查看最新状态。');
 const {row,context}=await currentTask(c,o.data.thread),snap=await taskMaterialSnapshot(c,context.taskMaterials);
 if(!taskGrantsCover(snap.grants,o.data.materialPins))uFail('STATE_CONFLICT','请重新核对资料版本和许可范围。');
 const task={id:'explore-'+candidateId,title:cand.data.firstValidation.action.slice(0,300),minutes:Math.min(10080,Math.max(0,cand.data.firstValidation.minutes??0)),state:'active' as const,deadline:'',dependsOn:null,waitingFor:'',mergedInto:null};
 if(!task.title||context.tasks.length>=24||context.state!=='active')uFail('STATE_CONFLICT','当前状态不允许这项操作。请刷新查看最新状态。');
 const existing=context.tasks.find(t=>t.id===task.id),hash=await sha256({runId,runVersion:run.version,candidateId,candidateVersion:cand.version,thread:row.id,version:row.version,task});
 return{run,o,cand,row,context,snap,task,hash,view:{thread:row.id,version:row.version,runId,candidateId,hash,task,existing:existing??null,goal:context.goal,method:context.taskMethod??null,selves:context.taskSelves??[],artifact:cand.data.firstValidation.artifact,doneWhen:cand.data.firstValidation.doneWhen,exitWhen:cand.data.firstValidation.exitWhen,cost:cand.data.firstValidation.cost,minutesKnown:cand.data.firstValidation.minutes!==null,contextChanged:row.version!==o.data.version,sourceCount:snap.grants.length}};
}
async function adopt(c:Ctx,runId:string,candidateId:string,body:unknown,op:Plan['op']){
 const p=parse(z.object({hash:z.string().length(64)}).strict(),body),v=await adoptPreview(c,runId,candidateId);if(p.hash!==v.hash)uFail('VERSION_CONFLICT','资料更新了，请先刷新后再确认。');
 if(v.view.existing){const response={thread:v.row.id,taskId:v.task.id,existing:true};const r=await commit(c,{op},()=>response);return r.replayed?r.response:response;}
 const data={...v.context,tasks:[...v.context.tasks,v.task]},decisionId=uid();parse(contextDraftSchema,contextDraft(data));
 const result=await commit(c,{op,guards:[recordVersionGuard(c.owner,KIND.run,runId,v.run.version),recordVersionGuard(c.owner,KIND.candidate,candidateId,v.cand.version),...v.snap.guards],change:[{rec:v.row,data,state:data.state}],create:[{kind:ADOPT,id:uid(),parentId:v.row.id,data:{runId,candidateId,decisionId,taskId:v.task.id,at:at(c),preview:v.view}},{kind:KIND.workspaceContextDecision,id:decisionId,parentId:v.row.id,data:{thread:v.row.id,fromVersion:v.row.version,toVersion:v.row.version+1,at:at(c),reason:'本人确认从探索候选采用下一步；完成标准与停止条件保留在来源记录。',before:contextDraft(v.context),after:contextDraft(data)}}],audit:[{action:'workspace.exploration_adopt',kind:KIND.workspaceContext,id:v.row.id}]},()=>({thread:v.row.id,taskId:v.task.id,decisionId}));return result.replayed?result.response:{thread:v.row.id,taskId:v.task.id,decisionId};
}
const recordedAction=z.object({thread:key,runId:key,candidateId:key,task:z.object({id:key,title:z.string().max(300),minutes:z.number().finite().min(0).max(10080)}),goal:z.string().max(4000),artifact:z.string().max(4000),doneWhen:z.string().max(4000),exitWhen:z.string().max(4000),cost:z.string().max(4000),minutesKnown:z.boolean()});
/** Frozen adoption criteria remain readable only through the live original task/source authority. */
async function adoptedActions(c:Ctx,thread:string,query:URLSearchParams){
 const {row,context}=await currentTask(c,thread),cursor=readPageCursor(query.get('cursor'),c.owner,'adopted-actions:'+thread,'');
 const rows=(await c.db.prepare(`SELECT id,data,created_at FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL ${cursor?'AND (created_at<? OR (created_at=? AND id<?))':''} ORDER BY created_at DESC,id DESC LIMIT 21`).bind(c.owner,ADOPT,thread,...(cursor?[cursor.stamp,cursor.stamp,cursor.id]:[])).all<{id:string;data:string;created_at:string}>()).results;
 const items=[],reads=new Map<string,Promise<Rec<any>|null>>(),authorities=new Map<string,ReturnType<typeof workspaceExploreAccess>>();
 const read=<T=any>(kind:string,id:string)=>{const key=kind+':'+id;if(!reads.has(key))reads.set(key,get(c,kind,id));return reads.get(key)! as Promise<Rec<T>|null>;};
 for(const record of rows.slice(0,20)){
  const data=JSON.parse(record.data),safe={id:record.id,at:record.created_at,available:false};
  const parsed=recordedAction.safeParse(data.preview);if(data.restored||!parsed.success){items.push(safe);continue;}
  const p=parsed.data,run=await read<ExploreRun>(KIND.run,data.runId),candidate=await read<ExploreCandidate>(KIND.candidate,data.candidateId);
  const link=run?await read(ORIGIN,run.data.caseId):null,sourceCase=run?await read(KIND.case,run.data.caseId):null;
  if(!run||!sourceCase||!candidate||candidate.parentId!==run.id||!link||link.data.restored||link.data.thread!==thread||link.data.runId!==run.id||p.thread!==thread||p.runId!==run.id||p.candidateId!==candidate.id||p.task.id!==data.taskId){items.push(safe);continue;}
  if(!authorities.has(run.id))authorities.set(run.id,workspaceExploreAccess(c,run.data));if(!(await authorities.get(run.id)!).readable){items.push(safe);continue;}
  // Whitelist the approved criteria, never expose the rest of an archived preview or an arbitrary saved href.
  items.push({...safe,available:true,taskId:p.task.id,inCurrentArrangement:context.tasks.some(t=>t.id===p.task.id),recorded:{action:p.task.title,goal:p.goal,artifact:p.artifact,doneWhen:p.doneWhen,exitWhen:p.exitWhen,cost:p.cost,minutes:p.minutesKnown?p.task.minutes:null},explorationHref:'#/explore/'+run.id,candidateHref:'#/explore/'+run.id+'?candidate='+candidate.id});
 }
 return{thread,version:row.version,items,nextCursor:rows.length>20?pageCursor(c.owner,'adopted-actions:'+thread,'',rows[19]):null};
}
async function resumeCheck(c:Ctx,id:string){
 const run=await need<ExploreRun>(c,KIND.run,id),d=run.data,spend=await runSpend(c,id),jobs=await jobsOfTarget(c,id),guards:NonNullable<Plan['guards']>=[];
 const snap=d.snapshotId?await get<SnapshotData>(c,KIND.snapshot,d.snapshotId):null;let sources=false;
 if(snap){const live=await caseContext(c,d.caseId),materials=[];for(const m of live.materials.filter((m:any)=>m.parse.state==='parsed')){const row=await need<MaterialData>(c,KIND.material,m.id);materials.push({id:row.id,title:row.data.title,hash:row.data.hash??'',chars:row.data.parse.chars??0});guards.push(recordVersionGuard(c.owner,KIND.material,row.id,row.version));if(m.consentId){const consent=await need<any>(c,KIND.consent,m.consentId);guards.push(recordVersionGuard(c.owner,KIND.consent,consent.id,consent.version));}}
  for(const f of live.facts){const row=await need<any>(c,KIND.fact,f.id);guards.push(recordVersionGuard(c.owner,KIND.fact,row.id,row.version));if(f.consentId){const consent=await need<any>(c,KIND.consent,f.consentId);guards.push(recordVersionGuard(c.owner,KIND.consent,consent.id,consent.version));}}
  const facts=live.facts.map((f:any)=>({id:f.id,text:f.text,kind:f.kind,confirmed:!!f.confirmedAt}));sources=await sha256({caseId:d.caseId,purpose:snap.data.purpose,facts,materials})===snap.data.hash;
 }
 sources=sources&&(await workspaceExploreAccess(c,d)).active;
 const unsafeAttempts=d.jobId?await c.db.prepare("SELECT COUNT(*) n FROM u_job_attempts WHERE owner=? AND job_id=? AND outcome IN ('lease_lost','retry_scheduled')").bind(c.owner,d.jobId).first<{n:number}>():null;const lostCheckpoint=jobs.some(j=>j.id===d.jobId&&JSON.parse(j.checkpoint||'{}').step==='lost');
 const allowed=!unsafeAttempts?.n&&!lostCheckpoint&&d.state==='cancelled'&&d.resumeSafe===true&&!!d.startedAt&&sources&&!spend.unknown&&!spend.open&&spend.calls<d.budget.maxCalls&&jobs.some(j=>j.id===d.jobId&&j.state==='cancelled')&&!jobs.some(j=>['queued','running'].includes(j.state));
 const hash=await sha256({id,version:run.version,spend,unsafeAttempts:unsafeAttempts?.n??0,lostCheckpoint,snapshot:snap?.data.hash??null,jobs:jobs.map(j=>({id:j.id,state:j.state,updatedAt:j.updated_at})),sources});
 const pins=guards.map(g=>({owner:g.vals[0],kind:g.vals[1],id:g.vals[2],version:g.vals[3]}));const compact:NonNullable<Plan['guards']>=guards.length?[{sql:"NOT EXISTS(SELECT 1 FROM json_each(?) p WHERE NOT EXISTS(SELECT 1 FROM u_records r WHERE r.owner=? AND r.kind=json_extract(p.value,'$.kind') AND r.id=json_extract(p.value,'$.id') AND r.version=json_extract(p.value,'$.version') AND r.deleted_at IS NULL))",vals:[JSON.stringify(pins),c.owner]}]:[];
 return{run,guards:compact,hash,view:{allowed,hash,stage:d.stage,calls:spend.calls,spent:spend.spent,held:spend.held,budget:d.budget,counts:d.counts,sourcesCurrent:sources}};
}
async function resume(c:Ctx,id:string,body:unknown,op:Plan['op']){
 const p=parse(z.object({hash:z.string().length(64)}).strict(),body),v=await resumeCheck(c,id);if(p.hash!==v.hash)uFail('VERSION_CONFLICT','资料更新了，请先刷新后再确认。');if(!v.view.allowed)uFail('STATE_CONFLICT','当前状态不允许这项操作。请刷新查看最新状态。');
 v.guards.push({sql:"NOT EXISTS(SELECT 1 FROM u_job_attempts WHERE owner=? AND job_id=? AND outcome IN ('lease_lost','retry_scheduled'))",vals:[c.owner,v.run.data.jobId]});
 const link=await get<any>(c,ORIGIN,v.run.data.caseId);if(link){const task=await currentTask(c,link.data.thread);v.guards.push(recordVersionGuard(c.owner,KIND.workspaceContext,task.row.id,task.row.version));}
 const data={...v.run.data,state:'queued' as const,cancelRequested:false,resumeSafe:false,endedAt:null,stopReason:null,deadlineAt:new Date((c.now?c.now():Date.now())+v.run.data.budget.deadlineMinutes*60000).toISOString(),starts:v.run.data.starts+1},job=enqueueStmt(c,{kind:'exploration.run',targetId:id,idempotencyKey:'resume:'+id+':'+v.run.version});data.jobId=job.id;
 const result=await commit(c,{op,change:[{rec:v.run,data,state:data.state}],guards:[...v.guards,{sql:"NOT EXISTS(SELECT 1 FROM u_jobs WHERE owner=? AND target_id=? AND state IN ('queued','running'))",vals:[c.owner,id]},{sql:"NOT EXISTS(SELECT 1 FROM u_ledger WHERE owner=? AND run_id=? AND state IN ('reserved','dispatched','unknown'))",vals:[c.owner,id]}],extra:[job.stmt],audit:[{action:'exploration.resume',kind:KIND.run,id,meta:{fromVersion:v.run.version,stage:data.stage}}]},()=>({runId:id,jobId:job.id}));return result.replayed?result.response:{runId:id,jobId:job.id};
}
addRoutes([
 {method:'GET',path:'/workspace/conversations/:thread/exploration/adopted-actions',handler:(c,r)=>adoptedActions(c,r.params.thread,r.query)},
 {method:'GET',path:'/explorations/:id/resume-preview',handler:async(c,r)=>(await resumeCheck(c,r.params.id)).view},
 {method:'POST',path:'/explorations/:id/resume',idempotency:'required',handler:(c,r)=>resume(c,r.params.id,r.body,r.op!)},
 {method:'GET',path:'/workspace/conversations/:thread/exploration',handler:async(c,r)=>(await preparation(c,r.params.thread)).view},
 {method:'POST',path:'/workspace/conversations/:thread/exploration/preview',handler:async(c,r)=>{const v=await checked(c,r.params.thread,r.body);return{...v.view,...v.p,hash:v.hash};}},
 {method:'POST',path:'/workspace/conversations/:thread/exploration/start',idempotency:'required',handler:(c,r)=>start(c,r.params.thread,r.body,r.op!)},
 {method:'GET',path:'/explorations/:id/workspace-origin',handler:async(c,r)=>{const v=await origin(c,r.params.id);return{thread:v.o?.data.thread??null};}},
 {method:'GET',path:'/explorations/:id/candidates/:candidateId/workspace-preview',handler:async(c,r)=>(await adoptPreview(c,r.params.id,r.params.candidateId)).view},
 {method:'POST',path:'/explorations/:id/candidates/:candidateId/workspace-adopt',idempotency:'required',handler:(c,r)=>adopt(c,r.params.id,r.params.candidateId,r.body,r.op!)},
]);
