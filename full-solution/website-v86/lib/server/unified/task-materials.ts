// A grant pins one readable document and its permitted use to one task. No source text is copied into the grant.
import {z} from 'zod';
import {KIND,type MaterialData} from '../../unified/domain';
import {TASK_MATERIAL_EXCERPT_LIMIT,TASK_MATERIAL_LIMIT,taskMaterialProblem,taskMaterialUsageSchema,type TaskMaterialGrant,type TaskMaterialRef,type TaskMaterialUsage} from '../../unified/task-materials';
import {workspaceContextSchema,type WorkspaceContext} from '../../unified/workspace-context';
import {uFail} from '../../unified/errors';
import {addRoutes,parse} from './api';
import {commit,need,recordVersionGuard,uid,type Ctx,type Plan} from './db';

const key=z.string().regex(/^[\w-]{1,100}$/);
const positive=z.number().int().positive();
const mutation=z.discriminatedUnion('action',[
 z.object({action:z.literal('attach'),version:positive,materialId:key,materialVersion:positive,usage:taskMaterialUsageSchema.optional()}).strict(),
 z.object({action:z.literal('replace'),version:positive,materialId:key,materialVersion:positive,usage:taskMaterialUsageSchema.optional()}).strict(),
 z.object({action:z.literal('detach'),version:positive,materialId:key}).strict(),
]);
type SourceRow={id:string;version:number;data:string};
type SourceView={id:string;title:string;version:number;latestVersion:number|null;available:boolean;reason:string|null;usage?:TaskMaterialUsage};
type TaskDocument={id:string;title:string;text:string;partial:boolean;kind:'task_material';usage:TaskMaterialUsage};

export function grantTaskMaterials(refs:TaskMaterialRef[]):TaskMaterialGrant[]{
 return refs.map(ref=>({...ref,grantId:uid()}));
}

/** The material record and chunks share an atomic version on extraction/deletion. Read only selected IDs. */
export async function taskMaterialSnapshot(c:Ctx,selected:TaskMaterialGrant[]=[]){
 const materials:SourceView[]=[],grants:TaskMaterialGrant[]=[],documents:TaskDocument[]=[],guards:NonNullable<Plan['guards']>=[];
 if(!selected.length)return{materials,grants,documents,guards};
 const ids=selected.map(item=>item.id),placeholders=ids.map(()=>'?').join(',');
 const rows=await c.db.prepare(`SELECT id,version,data FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL AND id IN (${placeholders})`)
  .bind(c.owner,KIND.material,...ids).all<SourceRow>();
 const sourceById=new Map(rows.results.map(row=>[row.id,{version:row.version,data:JSON.parse(row.data) as MaterialData}]));
 const eligible=selected.filter(pin=>{
  const source=sourceById.get(pin.id);
  return source?.version===pin.version&&!taskMaterialProblem(source.data,pin.usage);
 });
 const excerpts=new Map<string,string>();
 if(eligible.length){
  const marks=eligible.map(()=>'?').join(',');
  const chunks=await c.db.prepare(`SELECT parent_id, json_extract(data,'$.text') AS text FROM u_records
   WHERE owner=? AND kind=? AND deleted_at IS NULL AND parent_id IN (${marks}) AND json_extract(data,'$.start') < ?
   ORDER BY parent_id, CAST(json_extract(data,'$.index') AS INTEGER)`)
   .bind(c.owner,KIND.chunk,...eligible.map(pin=>pin.id),TASK_MATERIAL_EXCERPT_LIMIT).all<{parent_id:string;text:string}>();
  for(const chunk of chunks.results)excerpts.set(chunk.parent_id,((excerpts.get(chunk.parent_id)??'')+chunk.text).slice(0,TASK_MATERIAL_EXCERPT_LIMIT));
 }
 for(const pin of selected){
  const source=sourceById.get(pin.id),text=excerpts.get(pin.id);
  const reason=!source?'资料不存在，已删除，或不属于当前账户。':source.version!==pin.version?'资料版本已变化，请重新查看后选择。':taskMaterialProblem(source.data,pin.usage)||(!text?.trim()?'这份资料没有可读取的正文，请重新读取后再采用。':null);
  materials.push({id:pin.id,version:pin.version,latestVersion:source?.version??null,title:source?.data.title??'',available:!reason,reason,...(pin.usage?{usage:pin.usage}:{})});
  if(!source||!text?.trim())continue;
  grants.push(pin);
  documents.push({id:'material:'+pin.id,title:source.data.title.slice(0,300),text,partial:source.data.parse.truncated||(source.data.parse.chars??0)>text.length,kind:'task_material',usage:pin.usage??{source:'own_work',allowAI:true,scope:'current_task',purpose:'本人选择供当前任务使用',permissionBasis:'本人材料（旧版任务选择）'}});
  guards.push(recordVersionGuard(c.owner,KIND.material,pin.id,pin.version));
 }
 return{materials,grants,documents,guards};
}

export async function currentTask(c:Ctx,thread:string){
 const row=await need<WorkspaceContext>(c,KIND.workspaceContext,thread);
 if(!row.data.standalone||thread==='shared'||thread==='general')uFail('NOT_FOUND','请选择一个事项。');
 return{row,context:parse(workspaceContextSchema,row.data)};
}

export async function taskIdleGuards(c:Ctx,thread:string){
  const queued={sql:"NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL AND state='queued')",vals:[c.owner,KIND.workspaceMessage,thread]};
  const held={sql:"NOT EXISTS(SELECT 1 FROM u_ledger l JOIN u_records r ON r.id=l.run_id AND r.owner=l.owner AND r.kind=? WHERE l.owner=? AND r.parent_id=? AND l.state IN ('reserved','dispatched','unknown'))",vals:[KIND.workspaceMessage,c.owner,thread]};
  const free=await c.db.prepare(`SELECT 1 AS free WHERE ${queued.sql} AND ${held.sql}`).bind(...queued.vals,...held.vals).first();
  if(!free)uFail('STATE_CONFLICT','任务正在处理，请等本次回复完成后再修改。');
  return [queued,held];
}

async function update(c:Ctx,thread:string,body:unknown,op:Plan['op']){
 const request=parse(mutation,body,'资料使用声明不完整或超出当前任务范围，没有保存。'),{row,context}=await currentTask(c,thread);
 if(row.version!==request.version)uFail('VERSION_CONFLICT','资料已在其他页面修改，请重新查看后保存。');
 const guards:NonNullable<Plan['guards']>=[];
 const selected=context.taskMaterials??[];
 const existing=selected.some(item=>item.id===request.materialId);
 let next:TaskMaterialGrant[];
 if(request.action==='attach'||request.action==='replace'){
  if(request.action==='attach'?existing:!existing)uFail('VERSION_CONFLICT','资料已在其他页面修改，请重新查看后保存。');
  if(request.action==='attach'&&selected.length>=TASK_MATERIAL_LIMIT)uFail('VALIDATION_FAILED',`最多选择 ${TASK_MATERIAL_LIMIT} 份资料。`);
  const idle=await taskIdleGuards(c,thread);
  const added=grantTaskMaterials([{id:request.materialId,version:request.materialVersion,...(request.usage?{usage:request.usage}:{})}]),snapshot=await taskMaterialSnapshot(c,added);
  if(!snapshot.grants.length)uFail('VALIDATION_FAILED',snapshot.materials[0]?.reason??'这份资料暂不可用，请重新查看后选择。');
  next=request.action==='replace'?selected.map(pin=>pin.id===request.materialId?added[0]:pin):[...selected,...added];guards.push(...idle,...snapshot.guards);
 }else{
  if(!existing)uFail('VERSION_CONFLICT','资料已在其他页面修改，请重新查看后保存。');
  next=selected.filter(item=>item.id!==request.materialId);
 }
 const response={version:row.version+1};
 const result=await commit(c,{op,guards,change:[{rec:row,data:{...context,taskMaterials:next}}],audit:[{action:'workspace.material_'+request.action,kind:KIND.workspaceContext,id:thread,meta:{materialId:request.materialId}}]},()=>response);
 return result.replayed?result.response:response;
}

addRoutes([
 {method:'GET',path:'/workspace/conversations/:thread/materials',handler:async(c,r)=>{
  const {row,context}=await currentTask(c,r.params.thread);
  return{version:row.version,materials:(await taskMaterialSnapshot(c,context.taskMaterials)).materials};
 }},
 {method:'POST',path:'/workspace/conversations/:thread/materials',idempotency:'required',handler:(c,r)=>update(c,r.params.thread,r.body,r.op!)},
]);
