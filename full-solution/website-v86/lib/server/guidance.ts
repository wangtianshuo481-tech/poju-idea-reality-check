import {z} from 'zod';
import {creationRequestHash} from '../studio-types';
import type {Memory,Self,WorldEvent,Run} from '../world-types';
import {memoryAvailable,memoryGuidanceSchema,timePlanPayloadSchema,timePlanSchema,projectTimeBudget,proposeCapacityChange,applyCapacityProposal,capacityChangeSchema,TIME_PLAN_LIMITS,type TimePlan,type TimeBudgetContext,type CapacityChange} from '../guidance-types';
import {type Database,type Meta,fail,generation,list,object,required,parse,sha,now,uuid,replay,mutate,put} from './store';
type C={db:Database;owner:string};
const operationId=z.string().min(8).max(100).regex(/^[\w-]+$/),gen=z.number().int().positive();
export function validateGuidanceMemory(m:Memory){
 if(m.guidance){if(!memoryGuidanceSchema.safeParse(m.guidance).success||m.subject==='scenario'||m.kind==='simulation'||m.guidance.state==='considering'&&m.kind!=='consideration'||m.guidance.state==='unknown'&&(m.subject!=='unknown'||m.kind!=='hypothesis'))fail(400,'guidance_meaning','目标、考虑、未知和现实反馈的性质不一致，没有保存。');}
 const history=m.guidanceHistory??[];if(history.length>32||history.some((h,i)=>h.version>=m.version||i>0&&h.version<=history[i-1].version))fail(400,'guidance_history','理解的历史版本不完整，没有保存。');
}
async function readMeta(c:C,expected?:number){const m=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();if(!m)fail(404,'not_found','当前账户尚未建立内容。');if(expected!==undefined)generation(m,expected);return{...m,...(c.db.requestLifecycle?{requestLifecycle:c.db.requestLifecycle}:{})};}
export async function timePlanFor(c:C,m:Meta,self:Self){const plan=await object<TimePlan>(c.db,m,'time_plan','shared-time-plan');for(const a of plan?.revisions.at(-1)?.payload.allocations??[]){const current=await object<Self>(c.db,m,'self',a.selfId);if(!current||current.trashedAt||(current.lifecycleVersion??0)!==a.lifecycleVersion)return null;}return projectTimeBudget(plan,self);}
export async function timeBudgetReference(value:TimeBudgetContext|null){return value?{id:value.id,version:value.version,selfId:value.selfId,lifecycleVersion:value.lifecycleVersion,expiresAt:value.windowEnd,hash:await creationRequestHash(value)}:undefined;}
export async function timeBudgetValid(c:C,m:Meta,selfId:string,reference?:unknown){const actor=await object<Self>(c.db,m,'self',selfId);if(!actor||actor.trashedAt)return false;return JSON.stringify(await timeBudgetReference(await timePlanFor(c,m,actor)))===JSON.stringify(reference);}
/** Only managed state is superseded. Original text remains readable; unrelated
 * sources are not shared or deleted. Bounded by the existing backup ceilings. */
export async function guidanceHiddenSources(c:C,m:Meta){
 const memories=(await c.db.prepare("SELECT json_remove(data,'$.guidanceHistory') AS data FROM island_objects WHERE owner=? AND generation=? AND kind='memory' AND json_extract(data,'$.guidance') IS NOT NULL").bind(m.owner,m.generation).all<{data:string}>()).results.map(r=>parse<Memory>(r.data)),hidden=new Set<string>(),plan=await object<TimePlan>(c.db,m,'time_plan','shared-time-plan');if(!memories.length&&!plan)return hidden;
 const map=new Map(memories.map(x=>[x.id,x]));for(const memory of memories){hidden.add(memory.sourceEventId);if(!memoryAvailable(memory))hidden.add(memory.id);}
 const rows=(await c.db.prepare("SELECT kind,id,data FROM island_objects WHERE owner=? AND generation=? AND kind IN ('run','event')").bind(m.owner,m.generation).all<{kind:string;id:string;data:string}>()).results;
 const actors=new Map((await list<Self>(c.db,m,'self',undefined,33)).map(s=>[s.id,s])),planUsable=(plan?.revisions.at(-1)?.payload.allocations??[]).every(a=>actors.has(a.selfId)&&!actors.get(a.selfId)!.trashedAt&&(actors.get(a.selfId)!.lifecycleVersion??0)===a.lifecycleVersion),references=new Map<string,Awaited<ReturnType<typeof timeBudgetReference>>>();
 for(const actor of actors.values())references.set(actor.id,await timeBudgetReference(planUsable?projectTimeBudget(plan,actor):null));
 for(const row of rows)if(row.kind==='run'){const run=parse<Run&{_memories?:Record<string,number>}>(row.data),ref=run.contextReceipt?.timeBudget;if(Object.entries(run._memories??{}).some(([id,v])=>map.has(id)&&(!memoryAvailable(map.get(id)!)||map.get(id)!.version!==v))||ref&&references.get(run.selfId)?.hash!==ref.hash)hidden.add(run.id);}
 const events=rows.filter(r=>r.kind==='event').map(r=>parse<WorldEvent>(r.data));let changed=true;while(changed){changed=false;for(const e of events)if(!hidden.has(e.id)&&(e.type!=='user'&&e.runId&&hidden.has(e.runId)||(e.sourceIds??[]).some(id=>hidden.has(id)))){hidden.add(e.id);changed=true;}}
 // Live G01 (2026-11-06): the owner's message that triggered an adopted goal change IS the new
 // situation. It must stay visible to the AI even though it was sent while the old goals were in
 // context; otherwise the AI sees neither the old goals nor the change. Old AI replies stay hidden.
 const adopted=(await c.db.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='guidance_change'").bind(m.owner,m.generation).all<{data:string}>()).results.map(r=>parse<{status?:string;triggerEventId?:string}>(r.data));
 for(const ch of adopted)if(ch.status==='adopted'&&ch.triggerEventId&&events.find(e=>e.id===ch.triggerEventId)?.type==='user')hidden.delete(ch.triggerEventId);
 return hidden;
}
export async function guidanceDispatch(c:C,method:string,path:string,data:unknown,url:URL){
 const receipt=path.match(/^\/guidance\/operations\/([\w-]{8,100})$/);
 if(receipt&&method==='GET'){if([...url.searchParams.keys()].some(k=>k!=='generation')||url.searchParams.getAll('generation').length!==1)fail(400,'guidance_scope','请重新核对当前账户。');const m=await readMeta(c,Number(url.searchParams.get('generation'))),row=await c.db.prepare('SELECT data FROM island_operations WHERE owner=? AND generation=? AND id=?').bind(m.owner,m.generation,receipt[1]).first<{data:string}>(),result=row?parse<any>(row.data):null;if(result?._purgedSelf||result?._purgedMaterial)fail(410,'guidance_purged','这次操作的来源已清除，旧内容不再重放。');if(result&&!result.memory&&!result.plan&&!result.goalChange)fail(404,'guidance_operation','这不是目标或共同安排的保存操作。');return{handled:true as const,result:{ownerKey:(await sha('island-owner:'+c.owner)).slice(0,32),generation:m.generation,found:!!result,...(result?{result}:{})}};}
 if(path==='/guidance/time-plan/capacity-preview'||path==='/guidance/time-plan/capacity-decision')return capacityDispatch(c,method,path,data);
 if(path!=='/guidance/time-plan')return{handled:false as const};
 if(method==='GET'){if([...url.searchParams.keys()].some(k=>k!=='generation')||url.searchParams.getAll('generation').length!==1)fail(400,'guidance_scope','请重新核对当前账户。');const m=await readMeta(c,Number(url.searchParams.get('generation'))),plan=await object<TimePlan>(c.db,m,'time_plan','shared-time-plan'),fresh=await readMeta(c,m.generation);if(fresh.revision!==m.revision)fail(409,'guidance_changed','共同安排刚有更新，请重新读取。');return{handled:true as const,result:{ownerKey:(await sha('island-owner:'+c.owner)).slice(0,32),generation:m.generation,plan}};}
 if(method!=='POST')fail(405,'method','这项操作不支持。');
 const parsed=z.object({operationId,generation:gen,baseVersion:z.number().int().nonnegative(),payload:timePlanPayloadSchema}).strict().safeParse(data);if(!parsed.success)fail(400,'time_budget','共同时间与分配不完整，合计不能超过总时间；原输入保留。');const p=parsed.data,m=await readMeta(c,p.generation),binding={route:'time-plan',...p},previous=await replay(c.db,m,p.operationId,binding);if(previous)return{handled:true as const,result:previous};
 const old=await object<TimePlan>(c.db,m,'time_plan','shared-time-plan');if((old?.version??0)!==p.baseVersion)fail(409,'time_plan_version','另一处已更新共同安排；请核对新版本，当前修改保留。');if((old?.revisions.length??0)>=64)fail(409,'time_plan_limit','共同安排已有64个版本，原记录保留，本版暂不再追加。');
 for(const allocation of p.payload.allocations){const actor=await required<Self>(c.db,m,'self',allocation.selfId);if((actor.lifecycleVersion??0)!==allocation.lifecycleVersion)fail(409,'time_plan_scope','分身已经删除或恢复过，请重新选择。');}
 const stamp=now(),revision={version:(old?.version??0)+1,createdAt:stamp,payload:p.payload},plan:TimePlan={id:'shared-time-plan',version:revision.version,createdAt:old?.createdAt??stamp,updatedAt:stamp,revisions:[...(old?.revisions??[]),revision],...(old?.changeSets?{changeSets:old.changeSets}:{})};
 return{handled:true as const,result:await mutate(c.db,m,p.operationId,binding,{ownerKey:(await sha('island-owner:'+c.owner)).slice(0,32),generation:m.generation,plan},[put('time_plan',plan)])};
}
const capacityFields={generation:gen,baseVersion:z.number().int().positive(),toTotal:z.number().int().min(0).max(10080),order:z.array(z.string().min(1).max(100).regex(/^[\w-]+$/)).max(8).default([])};
/** Recompute the proposal from the saved plan; never from client-supplied minutes. */
async function capacityProposal(c:C,m:Meta,input:{baseVersion:number;toTotal:number;order:string[]}){
 const plan=await object<TimePlan>(c.db,m,'time_plan','shared-time-plan');
 if(!plan)fail(404,'time_plan_missing','还没有共同安排；没有时间资料时不做调整，可以先建立共同时间。');
 if(plan!.version!==input.baseVersion)fail(409,'time_plan_version','另一处已更新共同安排；请核对新版本，当前修改保留。');
 const payload=plan!.revisions.at(-1)!.payload;
 if(!payload.active)fail(409,'time_plan_inactive','共同安排已撤回；请先重新启用或建立新的安排。');
 if(Date.now()>=Date.parse(payload.windowEnd))fail(409,'time_plan_expired','共同安排已到期，不会自动沿用；请先建立新的时间窗。');
 const limit=TIME_PLAN_LIMITS[payload.period??'window'],duration=(Date.parse(payload.windowEnd)-Date.parse(payload.windowStart))/60000;
 if(input.toTotal>limit.maxTotal||input.toTotal>duration)fail(400,'capacity_limit',payload.period==='week'?'按周安排的容量不能超过10080分钟或时间窗长度。':'单次时间窗的容量最多1440分钟；需要更长请改为按周安排。');
 for(const a of payload.allocations){const s=await object<Self>(c.db,m,'self',a.selfId);if(!s||s.trashedAt||(s.lifecycleVersion??0)!==a.lifecycleVersion)fail(409,'time_plan_scope','安排中有已删除或恢复过的分身；请先在共同时间中移除失效项。');}
 const proposal=proposeCapacityChange(payload,plan!.version,input.toTotal,input.order);
 return{plan:plan!,payload,proposal,proposalHash:await creationRequestHash(proposal)};
}
async function capacityDispatch(c:C,method:string,path:string,data:unknown){
 if(method!=='POST')fail(405,'method','这项操作不支持。');
 const ownerKey=(await sha('island-owner:'+c.owner)).slice(0,32);
 if(path.endsWith('/capacity-preview')){
  const parsed=z.object(capacityFields).strict().safeParse(data);if(!parsed.success)fail(400,'capacity_input','新的容量或优先级不完整；原安排保留。');
  const m=await readMeta(c,parsed.data!.generation),{proposal,proposalHash}=await capacityProposal(c,m,parsed.data!);
  return{handled:true as const,result:{ownerKey,generation:m.generation,proposal,proposalHash,note:'只是提案：没有保存、没有调用AI、没有改日历或截止日。'}};
 }
 const parsed=z.object({...capacityFields,operationId,proposalHash:z.string().regex(/^[a-f0-9]{64}$/),decision:z.enum(['adopt','reject'])}).strict().safeParse(data);if(!parsed.success)fail(400,'capacity_input','采用或拒绝的内容不完整；原安排保留。');
 const p=parsed.data!,m=await readMeta(c,p.generation),binding={route:'time-plan-capacity',...p},previous=await replay(c.db,m,p.operationId,binding);if(previous)return{handled:true as const,result:previous};
 const {plan,payload,proposal,proposalHash}=await capacityProposal(c,m,p);
 if(proposalHash!==p.proposalHash)fail(409,'capacity_changed','安排或优先级已变化，你看到的提案已不是最新；没有保存，请重新查看提案。');
 if((plan.changeSets?.length??0)>=64)fail(409,'time_plan_limit','共同安排的变更记录已满64条，原记录保留。');
 const stamp=now();let next:TimePlan,change:CapacityChange;
 if(p.decision==='adopt'){
  if(!proposal.feasible)fail(409,'capacity_infeasible','这个容量无法保留现有安排；可以换一个容量，或手动调整后保存。没有保存。');
  if(plan.revisions.length>=64)fail(409,'time_plan_limit','共同安排已有64个版本，原记录保留，本版暂不再追加。');
  const adopted=timePlanPayloadSchema.safeParse(applyCapacityProposal(payload,proposal));if(!adopted.success)fail(409,'capacity_infeasible','按提案调整后的安排不完整，没有保存。');
  const revision={version:plan.version+1,createdAt:stamp,payload:adopted.data!};
  change={...proposal,id:uuid(),proposalHash,status:'adopted',decidedAt:stamp,resultVersion:revision.version};
  next={...plan,version:revision.version,updatedAt:stamp,revisions:[...plan.revisions,revision],changeSets:[...(plan.changeSets??[]),change]};
 }else{
  // Rejecting records the decision only; the saved plan, version and updatedAt are untouched.
  change={...proposal,id:uuid(),proposalHash,status:'rejected',decidedAt:stamp};
  next={...plan,changeSets:[...(plan.changeSets??[]),change]};
 }
 if(!capacityChangeSchema.safeParse(change).success||!timePlanSchema.safeParse(next).success)fail(409,'capacity_record','变更记录无法核对，没有保存。');
 return{handled:true as const,result:await mutate(c.db,m,p.operationId,binding,{ownerKey,generation:m.generation,plan:next,change},[put('time_plan',next)])};
}const canon=(v:unknown)=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export function validateTimePlanBackup(plans:TimePlan[],selves:Self[]){if(plans.length>1||plans.some(p=>!timePlanSchema.safeParse(p).success))fail(400,'backup_time_plan','共同安排版本不完整，尚未恢复。');const map=new Map(selves.map(s=>[s.id,s]));for(const plan of plans)for(const r of plan.revisions)for(const a of r.payload.allocations){const s=map.get(a.selfId);if(s&&(s.lifecycleVersion??0)<a.lifecycleVersion)fail(400,'backup_time_plan_scope','共同安排的历史身份无法核对，尚未恢复。');}
 // A capacity change must be exactly reproducible from its base version, and an adopted one must
 // have produced exactly its result version. Edited records are not restored.
 for(const plan of plans)for(const ch of plan.changeSets??[]){const base=plan.revisions[ch.baseVersion-1]?.payload;const again=base&&proposeCapacityChange(base,ch.baseVersion,ch.toTotal,ch.order);const {id:_i,proposalHash:_h,status:_s,decidedAt:_d,resultVersion:_r,...stored}=ch;if(!again||canon(again)!==canon(stored)||ch.resultVersion!==undefined&&canon(applyCapacityProposal(base,again))!==canon(plan.revisions[ch.resultVersion-1]?.payload))fail(400,'backup_time_plan_change','共同安排的容量变更记录与版本无法核对，尚未恢复。');}}
export async function validateTimeBudgetBackup(plan:TimePlan|undefined,run:Run){const ref=run.contextReceipt?.timeBudget;if(!ref)return;const revision=plan?.revisions.find(r=>r.version===ref.version);if(!plan||!revision||ref.id!==plan.id||ref.selfId!==run.selfId||ref.lifecycleVersion!==((run as Run&{_lifecycleVersions?:Record<string,number>})._lifecycleVersions?.[run.selfId]??0)||Date.parse(revision.createdAt)>Date.parse(run.createdAt))fail(400,'backup_time_budget','运行的共同时间依据无法核对。');const projected=projectTimeBudget({...plan,version:revision.version,revisions:plan.revisions.slice(0,revision.version),updatedAt:revision.createdAt},{id:run.selfId,lifecycleVersion:ref.lifecycleVersion},Date.parse(run.createdAt));if(!projected||ref.expiresAt!==projected.windowEnd||await creationRequestHash(projected)!==ref.hash)fail(400,'backup_time_budget','运行的时间额度、版本或授权无法核对。');}
