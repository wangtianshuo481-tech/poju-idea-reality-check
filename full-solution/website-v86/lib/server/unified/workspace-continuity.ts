// One work item, several explicitly chosen perspectives, and one reviewed capacity arrangement.
import {z} from 'zod';
import {addRoutes,parse} from './api';
import {at,commit,get,need,recordVersionGuard,setting,sha256,uid,type Ctx,type Plan} from './db';
import {KIND,type SelfData} from '../../unified/domain';
import {contextDraft,workspaceContextSchema,type WorkspaceContext} from '../../unified/workspace-context';
import {currentTask,taskIdleGuards} from './task-materials';
import {workspaceArtifactReadable} from './workspace-artifacts';
import {pageCursor,readPageCursor} from './workspace-pages';
import {uFail} from '../../unified/errors';
const id=z.string().regex(/^[\w-]{1,100}$/);
async function participants(c:Ctx,thread:string){
 const {row,context}=await currentTask(c,thread),selected=[];
 for(const selfId of context.taskSelves??[]){const s=await get<SelfData>(c,KIND.self,selfId);if(s)selected.push({id:s.id,version:s.version,name:s.data.name,role:s.data.roleLabel||s.data.role,purpose:s.data.purpose,state:s.data.state});}
 return{version:row.version,selected};
}
async function setParticipants(c:Ctx,thread:string,body:unknown,op:Plan['op']){
 const p=parse(z.object({version:z.number().int().positive(),selfIds:z.array(id).max(5)}).strict(),body),{row,context}=await currentTask(c,thread);
 if(p.version!==row.version||new Set(p.selfIds).size!==p.selfIds.length)uFail('VERSION_CONFLICT','内容已经有新的变化。请刷新后再改，你的输入还在。');
 const guards:NonNullable<Plan['guards']>=await taskIdleGuards(c,thread);
 for(const selfId of p.selfIds){const s=await need<SelfData>(c,KIND.self,selfId,'这个分身');if(s.data.state!=='active')uFail('STATE_CONFLICT','当前状态不允许这项操作。请刷新查看最新状态。');guards.push(recordVersionGuard(c.owner,KIND.self,selfId,s.version));}
 const answer={thread,version:row.version+1};
 const result=await commit(c,{op,guards,change:[{rec:row,data:{...context,taskSelves:p.selfIds}}],audit:[{action:'workspace.collaborators_change',kind:KIND.workspaceContext,id:thread,meta:{count:p.selfIds.length}}]},()=>answer);
 return result.replayed?result.response:answer;
}
async function workIndex(c:Ctx,q:URLSearchParams){
 const query=(q.get('q')??'').trim();if(query.length>160)uFail('VALIDATION_FAILED','搜索内容太长。');
 const cursor=readPageCursor(q.get('cursor'),c.owner,'work-index',query);
 const rows=(await c.db.prepare(`WITH work AS (
 SELECT r.id,r.kind,r.parent_id,r.data,r.created_at,r.kind||'--'||r.id page_id,
 COALESCE((SELECT json_extract(tm.data,'$.titleOverride') FROM u_records tm WHERE tm.owner=r.owner AND tm.kind='workspace_task_management' AND tm.parent_id=r.id AND tm.deleted_at IS NULL AND json_extract(tm.data,'$.targetKind')=CASE WHEN r.kind='workspace_context' THEN 'task' ELSE 'plan' END LIMIT 1),json_extract(r.data,'$.title'),json_extract(r.data,'$.goal'),'') title FROM u_records r
 WHERE owner=? AND deleted_at IS NULL AND ((kind=? AND json_extract(data,'$.standalone')=1) OR
 (kind=? AND COALESCE(json_extract(data,'$.trial'),0)=0 AND json_extract(data,'$.state')<>'archived') OR kind IN (?,?)))
 SELECT * FROM work WHERE (?='' OR instr(lower(title),lower(?))>0)
 ${cursor?'AND (created_at<? OR (created_at=? AND page_id<?))':''} ORDER BY created_at DESC,page_id DESC LIMIT 51`)
 .bind(c.owner,KIND.workspaceContext,KIND.plan,KIND.run,KIND.workspaceArtifact,query,query,...(cursor?[cursor.stamp,cursor.stamp,cursor.id]:[])).all<any>()).results;
 const checks=new Map<string,Promise<unknown>>(),items=[];
 for(const r of rows.slice(0,50)){const d=JSON.parse(r.data);if(r.kind===KIND.workspaceArtifact&&!await workspaceArtifactReadable(c,d,checks))continue;
  const type=r.kind===KIND.workspaceContext?'task':r.kind===KIND.plan?'plan':r.kind===KIND.run?'exploration':'artifact';
  const href=type==='task'?'#/task/'+r.id:type==='plan'?'#/act/'+r.id:type==='exploration'?'#/explore/'+r.id:'#/task/'+d.thread+'?artifact='+encodeURIComponent(d.messageId+':'+d.index);
  items.push({id:r.id,type,title:r.title||r.id,state:d.state??'ready',href,thread:type==='artifact'?d.thread:r.id,createdAt:r.created_at});
 }
 const last=rows.slice(0,50).at(-1);
 return{items,nextCursor:rows.length>50&&last?pageCursor(c.owner,'work-index',query,{created_at:last.created_at,id:last.page_id}):null};
}
async function arrangementBasis(c:Ctx){
 const rows=(await c.db.prepare(`SELECT id,data FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL AND id NOT IN ('shared','general') ORDER BY id`).bind(c.owner,KIND.workspaceContext).all<{id:string;data:string}>()).results;
 const contexts=[],guards:NonNullable<Plan['guards']>=[];
 for(const raw of rows){const value=workspaceContextSchema.safeParse(JSON.parse(raw.data));if(!value.success)continue;
  const row=await need<WorkspaceContext>(c,KIND.workspaceContext,raw.id),d=row.data;
  if(!d.standalone){const plan=await get<any>(c,KIND.plan,row.id);if(!plan||plan.data.trial||plan.data.state==='archived')continue;guards.push(recordVersionGuard(c.owner,KIND.plan,plan.id,plan.version));}
  contexts.push(row);
 }
 const capacity=await setting<number|null|{minutes:number;dependencies:{task:string;after:string}[]}>(c,'workspace-arrangement',null);
 guards.push({sql:"(SELECT COUNT(*) FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL AND id NOT IN ('shared','general'))=?",vals:[c.owner,KIND.workspaceContext,rows.length]});
 const existingKeys=new Set(contexts.flatMap(r=>r.data.tasks.map(t=>key(r.id,t.id))));
 const storedDependencies=typeof capacity.value==='object'?capacity.value?.dependencies??[]:[];
 return{contexts,capacity,guards,savedMinutes:typeof capacity.value==='object'?capacity.value?.minutes??null:capacity.value,savedDependencies:storedDependencies.filter(d=>existingKeys.has(d.task)&&existingKeys.has(d.after))};
}
const key=(thread:string,task:string)=>thread+'/'+task;
const scheduleKey=z.string().regex(/^[\w-]{1,100}\/[\w-]{1,100}$/);
const arrangementInput=z.object({dependencies:z.array(z.object({task:scheduleKey,after:scheduleKey}).strict()).max(100).optional(),minutes:z.number().int().min(0).max(10080),keep:z.array(z.string().regex(/^[\w-]{1,100}\/[\w-]{1,100}$/)).max(100).default([])}).strict();
async function prepareArrangement(c:Ctx,body:unknown){
 const input=parse(arrangementInput,body),b=await arrangementBasis(c),p={...input,dependencies:input.dependencies??b.savedDependencies};
 const actions=b.contexts.flatMap(r=>r.data.tasks.map(t=>({...t,key:key(r.id,t.id),thread:r.id,project:r.data.title,projectState:r.data.state}))),active=actions.filter(t=>t.projectState==='active'&&t.state==='active');
 const all=new Map(actions.map(t=>[t.key,t])),kept=new Set<string>();let used=0;
 const external=new Map(p.dependencies.map(d=>[d.task,d.after]));
 if(external.size!==p.dependencies.length||p.dependencies.some(d=>!all.has(d.task)||!all.has(d.after)||d.task===d.after))uFail('VALIDATION_FAILED','依赖的安排不存在或指向自己。');
 const parents=(t:typeof actions[number])=>[...(t.dependsOn?[key(t.thread,t.dependsOn)]:[]),...(external.has(t.key)?[external.get(t.key)!]:[])];
 const visited=new Set<string>(),visiting=new Set<string>();const visit=(k:string)=>{if(visiting.has(k))uFail('VALIDATION_FAILED','安排之间存在循环依赖。');if(visited.has(k))return;visiting.add(k);for(const k2 of parents(all.get(k)!))if(all.has(k2))visit(k2);visiting.delete(k);visited.add(k);};for(const k of all.keys())visit(k);
 const group=(t:typeof actions[number])=>{const out=new Map<string,typeof t>(),stack=[t];while(stack.length){const x=stack.pop()!;if(x.state!=='active'||x.projectState!=='active'||kept.has(x.key)||out.has(x.key))continue;out.set(x.key,x);for(const p of parents(x)){const parent=all.get(p);if(parent)stack.push(parent);}}return out;};
 for(const wanted of new Set(p.keep)){const t=active.find(t=>t.key===wanted);if(!t)uFail('VERSION_CONFLICT','背景或安排已更新，请重新查看后预览。');for(const [k,v] of group(t))if(!kept.has(k)){kept.add(k);used+=v.minutes;}}
 const over=used>p.minutes;
 for(const t of [...active].sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999')||a.key.localeCompare(b.key))){const g=group(t),minutes=[...g.values()].reduce((n,t)=>n+t.minutes,0);if(used+minutes<=p.minutes){for(const k of g.keys())kept.add(k);used+=minutes;}}
 const changes=b.contexts.map(row=>({row,after:{...row.data,tasks:row.data.tasks.map(t=>t.state==='active'&&row.data.state==='active'&&!kept.has(key(row.id,t.id))?{...t,state:'paused' as const}:t)}})).filter(v=>JSON.stringify(v.after)!==JSON.stringify(v.row.data));
 const hash=await sha256({p,capacity:b.capacity,versions:b.contexts.map(r=>[r.id,r.version]),date:at(c).slice(0,10)});
 const view={hash,minutes:p.minutes,before:active.reduce((n,t)=>n+t.minutes,0),after:used,canApply:!over,
  actions:actions.map(t=>({...t,afterState:t.state==='active'&&t.projectState==='active'&&!kept.has(t.key)?'paused':t.state,blocked:parents(t).some(k=>all.get(k)?.state!=='done')})),changed:changes.length};
 return{p,b,changes,view};
}
async function arrangement(c:Ctx){
 const b=await arrangementBasis(c),known=new Set(b.contexts.map(r=>r.id)),plans=(await c.db.prepare(`SELECT id,json_extract(data,'$.title') title FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL AND COALESCE(json_extract(data,'$.trial'),0)=0 AND json_extract(data,'$.state') IN ('active','paused') ORDER BY updated_at DESC`).bind(c.owner,KIND.plan).all<{id:string;title:string}>()).results;
 const unestimated=[...b.contexts.filter(r=>!r.data.tasks.length&&r.data.state==='active').map(r=>({id:r.id,title:r.data.title,href:(r.data.standalone?'#/task/':'#/act/')+r.id})),...plans.filter(p=>!known.has(p.id)).map(p=>({...p,href:'#/act/'+p.id}))];
 return{minutes:b.savedMinutes,dependencies:b.savedDependencies,unestimated,actions:b.contexts.flatMap(r=>r.data.tasks.map(t=>({...t,key:key(r.id,t.id),thread:r.id,project:r.data.title,projectState:r.data.state}))) };
}
async function applyArrangement(c:Ctx,body:unknown,op:Plan['op']){
 const {hash,...input}=parse(arrangementInput.extend({hash:z.string().regex(/^[a-f0-9]{64}$/)}),body),v=await prepareArrangement(c,input);
 if(hash!==v.view.hash||!v.view.canApply)uFail('VERSION_CONFLICT','内容在预览后有变化，请重新预览。');
 const changed=new Set(v.changes.map(x=>x.row.id)),guards=[...v.b.guards,...v.b.contexts.filter(r=>!changed.has(r.id)).map(r=>recordVersionGuard(c.owner,KIND.workspaceContext,r.id,r.version)),{sql:v.b.capacity.version?'EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=? AND version=?)':'NOT EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=?)',vals:[c.owner,'workspace-arrangement',...(v.b.capacity.version?[v.b.capacity.version]:[])]}];
 const answer={minutes:v.p.minutes,changed:v.changes.length};
 const result=await commit(c,{op,guards,change:v.changes.map(x=>({rec:x.row,data:x.after})),create:v.changes.map(x=>({kind:KIND.workspaceContextDecision,id:uid(),parentId:x.row.id,data:{thread:x.row.id,fromVersion:x.row.version,toVersion:x.row.version+1,at:at(c),reason:'跨事项时间安排',before:contextDraft(x.row.data),after:contextDraft(x.after)}})),extra:[(gate,vals)=>c.db.prepare(`INSERT INTO u_settings(owner,name,version,data,updated_at) SELECT ?,?,1,?,? WHERE ${gate} ON CONFLICT(owner,name) DO UPDATE SET version=version+1,data=excluded.data,updated_at=excluded.updated_at`).bind(c.owner,'workspace-arrangement',JSON.stringify({minutes:v.p.minutes,dependencies:v.p.dependencies}),at(c),...vals)],audit:[{action:'workspace.arrangement_apply',kind:'arrangement',id:'current',meta:answer}]},()=>answer);
 return result.replayed?result.response:answer;
}
addRoutes([
 {method:'GET',path:'/workspace/index',handler:(c,r)=>workIndex(c,r.query)},
 {method:'GET',path:'/workspace/arrangement',handler:c=>arrangement(c)},
 {method:'POST',path:'/workspace/arrangement/preview',handler:(c,r)=>prepareArrangement(c,r.body).then(v=>v.view)},
 {method:'POST',path:'/workspace/arrangement/apply',idempotency:'required',handler:(c,r)=>applyArrangement(c,r.body,r.op!)},
 {method:'GET',path:'/workspace/conversations/:thread/selves',handler:(c,r)=>participants(c,r.params.thread)},
 {method:'POST',path:'/workspace/conversations/:thread/selves',idempotency:'required',handler:(c,r)=>setParticipants(c,r.params.thread,r.body,r.op!)},
]);
