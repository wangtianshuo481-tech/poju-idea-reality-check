import {marketRightValid} from './market-access';
import {z} from 'zod';
import type {Self,Draft,Run,Material,Memory} from '../world-types';
import type {SelfWorkspace} from '../studio-types';
import {type Database,type Meta,type Put,fail,generation,list,object,mutate,ownerMeta,parse,put,replay,sha,now} from './store';
export interface LifecycleContext {db:Database;owner:string;lifecycleHeader?:string|null}
const id=z.string().min(1).max(100).regex(/^[\w-]+$/),op=id.min(8),version=z.number().int().positive();
const change=z.object({generation:version,operationId:op,baseVersion:version}).strict();
const purge=change.extend({confirmName:z.string().min(1).max(50)}).strict();
const active=new Set(['planning','ready','running']);
const MAX_ACTIVE=8,MAX_TRASH=24;
function read<S extends z.ZodTypeAny>(schema:S,value:unknown):z.output<S>{const p=schema.safeParse(value);if(!p.success)fail(400,'lifecycle_input','删除或恢复的内容不完整，尚未改变分身。');return p.data;}
async function meta(c:LifecycleContext){const m=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();if(!m)fail(404,'not_found','这项内容不存在，或不属于当前小岛。');return m;}
async function rawSelf(c:LifecycleContext,m:Meta,sid:string){const s=await object<Self>(c.db,m,'self',sid);if(!s)fail(404,'not_found','这项内容不存在，或不属于当前小岛。');return s;}
function state(s:Self|null){return !s?'missing':s.trashedAt?'trashed':'active';}
// Version information is not identity. The existing authenticated owner and
// same-origin route remain mandatory. A per-request DB wrapper keeps concurrent
// callers' captured epochs separate instead of mutating global bindings.
export async function lifecycleRequestContext<T extends LifecycleContext>(c:T,method:string,path:string,body:unknown):Promise<T>{
 if(['GET','HEAD'].includes(method)||path==='/import'||/^\/selves\/[\w-]+\/(trash|restore)$/.test(path)||method==='DELETE'&&/^\/selves\/[\w-]+$/.test(path))return c;
 let epochs:Record<string,number>={};if(c.lifecycleHeader){if(c.lifecycleHeader.length>12000)fail(400,'lifecycle_header','分身范围信息过大，请刷新后重试。');try{const v=JSON.parse(c.lifecycleHeader);if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length>32||Object.entries(v).some(([k,n])=>!id.safeParse(k).success||!Number.isSafeInteger(n)||Number(n)<0))throw new Error();epochs=v;}catch{fail(400,'lifecycle_header','分身范围信息不完整，请刷新后重试。');}}
 const raw=(body&&typeof body==='object'?body:{}) as Record<string,unknown>,targets=new Set<string>();for(const key of ['selfId','existingSelfId','otherSelfId','sourceSelfId'])if(typeof raw[key]==='string')targets.add(raw[key]);
 const m=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();if(!m)return c;
 let match=path.match(/^\/(selves|materials|memories|workspaces|runs|research|capabilities\/bindings)\/([\w-]+)(?:\/.*)?$/);if(match){const kind=({selves:'self',materials:'material',memories:'memory',workspaces:'workspace',runs:'run',research:'run','capabilities/bindings':'capability_binding'} as Record<string,string>)[match[1]],row=await object<any>(c.db,m,kind,match[2]);if(kind==='self')targets.add(match[2]);else if(row){if(row.selfId)targets.add(row.selfId);if(row.otherSelfId)targets.add(row.otherSelfId);}}
 const captured:Record<string,number>={};for(const sid of [...targets].sort()){const s=await object<Self>(c.db,m,'self',sid);if(!s)continue;if(s.trashedAt)fail(410,'self_trashed','这个分身已在回收站，请先恢复后再操作。');if((s.lifecycleVersion??0)>0){if(epochs[sid]!==s.lifecycleVersion)fail(409,'self_lifecycle_changed','这个分身已删除或恢复过，请刷新后核对当前范围；旧输入没有自动写回。');}captured[sid]=s.lifecycleVersion??0;}
 if(!Object.keys(captured).length)return c;const original=c.db;return {...c,db:{prepare:original.prepare.bind(original),batch:original.batch.bind(original),requestLifecycle:captured}};
}
type Counts={materials:number;memories:number;events:number;runs:number;drafts:number;workspaces:number;manuscripts:number;topics:number};
interface Row{generation:number;kind:string;id:string;self_id:string;data:string}
async function ownerRows(c:LifecycleContext,m:Meta){
 const total=await c.db.prepare('SELECT COUNT(*) AS count,COALESCE(SUM(LENGTH(CAST(data AS BLOB))),0) AS bytes FROM island_objects WHERE owner=?').bind(m.owner).first<{count:number;bytes:number}>();const audit=await c.db.prepare('SELECT COUNT(*) AS count,COALESCE(SUM(LENGTH(CAST(data AS BLOB))),0) AS bytes FROM island_operations WHERE owner=?').bind(m.owner).first<{count:number;bytes:number}>();
 if((total?.count??0)>20000||(audit?.count??0)>20000||(total?.bytes??0)+(audit?.bytes??0)>16*1024*1024)fail(413,'lifecycle_scan_limit','历史记录超过本版安全核对范围，暂不能彻底删除；回收站中的记录仍保留。');
 return (await c.db.prepare('SELECT generation,kind,id,self_id,data FROM island_objects WHERE owner=? ORDER BY generation,kind,id').bind(m.owner).all<Row>()).results;
}
function owned(row:Row,sid:string){return row.kind==='self'?row.id===sid:row.self_id===sid;}
function counts(rows:Row[],sid:string):Counts{const result:Counts={materials:0,memories:0,events:0,runs:0,drafts:0,workspaces:0,manuscripts:0,topics:0};const names:Record<string,keyof Counts>={material:'materials',memory:'memories',event:'events',run:'runs',draft:'drafts',workspace:'workspaces',manuscript:'manuscripts',topic:'topics'};for(const r of rows)if(owned(r,sid)&&names[r.kind])result[names[r.kind]]++;return result;}
function dependency(rows:Row[],sid:string){
 const ids=new Map<number,Set<string>>();for(const r of rows)if(owned(r,sid)){if(!ids.has(r.generation))ids.set(r.generation,new Set());ids.get(r.generation)!.add(r.id);}
 for(const r of rows){const v=parse<any>(r.data);if(r.kind==='run'&&v.kind==='duet'&&(v.selfId===sid||v.otherSelfId===sid))return '其他分身的共同对话仍引用它，不能连带删除其他分身历史。';if(owned(r,sid)||r.kind==='profile')continue;const set=ids.get(r.generation)??new Set<string>();if(r.kind==='self'&&v.parentId===sid)return '另一个分身仍以它作为分叉来源，不能清除这段关系。';if(r.kind==='run'&&(v.otherSelfId===sid||v._versions?.[sid]!==undefined||[...Object.keys(v._materials??{}),...Object.keys(v._memories??{}),...(v.beats??[]).flatMap((b:any)=>b.sourceIds??[])].some(x=>set.has(x))))return '其他分身的共同对话仍引用它，不能连带删除其他分身历史。';if(r.kind==='event'&&(v.runId&&set.has(v.runId)||(v.sourceIds??[]).some((x:string)=>set.has(x))))return '其他分身的历史来源仍引用它，不能清除这些来源。';if(r.kind==='manuscript'&&(v.revisions??[]).some((revision:any)=>set.has(revision.sourceEventId)))return '其他分身的保留稿仍引用它，不能清除这些来源。';if(r.kind==='memory'&&set.has(v.sourceEventId)||r.kind==='material'&&set.has(v.searchOrigin?.runId))return '其他分身的资料仍依赖它，暂不能彻底删除。';}
 return undefined;
}
export async function deletionPreview(c:LifecycleContext,sid:string){const m=await meta(c),s=await rawSelf(c,m,sid),rows=await ownerRows(c,m),blockedReason=dependency(rows,sid),linkedTemporaryTasks=new Set(rows.filter(row=>row.kind==='temporary_task'&&parse<any>(row.data).assignment?.selfId===sid).map(row=>row.id)).size;return {self:s,counts:counts(rows,sid),canPurge:Boolean(s.trashedAt)&&!blockedReason,blockedReason:!s.trashedAt?'先移入回收站后，才能彻底删除。':blockedReason,sharedProfilesPreserved:true,linkedTemporaryTasks,scope:'all_generations_same_self',externalBackupsPreserved:true};}
export async function lifecycleOperation(c:LifecycleContext,sid:string,operationId:string,url:URL){
 const q=read(z.object({generation:z.coerce.number().int().positive(),action:z.enum(['trash','restore','purge']),requestHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),Object.fromEntries(url.searchParams));if(!id.safeParse(sid).success||!op.safeParse(operationId).success)fail(400,'lifecycle_input','操作标识不完整。');const m=await meta(c);generation(m,q.generation);const row=await c.db.prepare('SELECT data FROM island_operations WHERE owner=? AND generation=? AND id=?').bind(m.owner,m.generation,operationId).first<{data:string}>();if(!row)return {found:false};const v=parse<any>(row.data);if(v?._purgedSelf)fail(410,'operation_purged','这个分身已彻底删除，旧快照已清除。');const l=v?.lifecycle;if(!l||l.selfId!==sid||l.operationId!==operationId||l.generation!==q.generation||l.action!==q.action||l.requestHash!==q.requestHash)fail(409,'operation_changed','操作回执与本次请求不一致。');return {found:true,...v,currentState:state(await object<Self>(c.db,m,'self',sid))};
}
export async function changeLifecycle(c:LifecycleContext,sid:string,action:'trash'|'restore'|'purge',data:unknown){
 const p=action==='purge'?read(purge,data):read(change,data),m=await meta(c),binding={route:'self-lifecycle',action,id:sid,...p};generation(m,p.generation);const old=await replay<any>(c.db,m,p.operationId,binding);if(old)return {...old,currentState:state(await object<Self>(c.db,m,'self',sid))};const s=await rawSelf(c,m,sid);if(s.version!==p.baseVersion)fail(409,'self_version','这个分身已有新版本，请核对后再操作。');const requestHash=await sha(data),t=now(),lifecycle={action,operationId:p.operationId,generation:p.generation,selfId:sid,version:s.version+1,requestHash};
 if(action==='purge'){
  if(!s.trashedAt)fail(409,'self_not_trashed','先移入回收站，再确认是否彻底删除。');if(!('confirmName' in p)||p.confirmName!==s.name)fail(400,'delete_name','请输入这个分身的完整名字，再确认彻底删除。');const rows=await ownerRows(c,m),why=dependency(rows,sid);if(why)fail(409,'self_referenced',why+' 可以继续留在回收站，或恢复它。');const mine=rows.filter(r=>owned(r,sid)),ids=new Set(mine.map(r=>r.id));ids.add(sid);
  const audit=(await c.db.prepare('SELECT generation,id,data FROM island_operations WHERE owner=?').bind(m.owner).all<{generation:number;id:string;data:string}>()).results;const tombstones=audit.filter(r=>[...ids].some(x=>r.data.includes(x))).map(r=>({generation:r.generation,id:r.id,selfId:sid}));
  return mutate(c.db,m,p.operationId,binding,{deletedSelfId:sid,lifecycle,counts:counts(rows,sid),sharedProfilesPreserved:true,scope:'all_generations_same_self',externalBackupsPreserved:true},[],{deleteSelfId:sid,operationTombstones:tombstones});
 }
 const all=await list<Self>(c.db,m,'self',undefined,33);if(action==='trash'){if(s.trashedAt)fail(409,'self_already_trashed','这个分身已在回收站。');if(all.filter(x=>x.trashedAt).length>=MAX_TRASH)fail(409,'trash_limit','回收站最多保留24个分身，请先处理已有记录。');}else{if(!s.trashedAt)fail(409,'self_not_trashed','这个分身当前不在回收站。');if(all.filter(x=>!x.trashedAt).length>=MAX_ACTIVE)fail(409,'self_limit','当前已有8个分身，先将一个移入回收站后再恢复。');}
 const {trashedAt:_,...base}=s;const next:Self={...base,...(action==='trash'?{trashedAt:t}:{}),lifecycleVersion:(s.lifecycleVersion??0)+1,version:s.version+1,updatedAt:t};const writes:Put[]=[put('self',next)];
 // Every mutable scoped object advances its version without rewriting content.
 // This also prevents old tab operations from reviving draft/material state.
 for(const kind of ['workspace','material','memory'] as const)for(const value of await list<any>(c.db,m,kind,sid,kind==='workspace'?2:1000))writes.push(put(kind,{...value,version:value.version+1,...(kind==='workspace'?{updatedAt:t}:{})}));
 const allDrafts=await list<Draft>(c.db,m,'draft',sid,162),d=allDrafts.find(value=>!value.topicId),draft:Draft={...(d??{}),selfId:sid,text:d?.text??'',version:(d?.version??0)+1,operationId:p.operationId,updatedAt:t};writes.push({kind:'draft',id:sid,selfId:sid,version:draft.version,value:draft});for(const prior of allDrafts.filter(value=>value.topicId)){const next={...prior,version:prior.version+1,operationId:p.operationId,updatedAt:t};writes.push({kind:'draft',id:prior.topicId!,selfId:sid,version:next.version,value:next});}
 const runs=await c.db.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='run' AND json_extract(data,'$.status') IN ('planning','ready','running')").bind(m.owner,m.generation).all<{data:string}>();for(const row of runs.results){const run=parse<Run>(row.data);if(run.selfId===sid||run.otherSelfId===sid){const stopped={...run,status:'cancelled' as const,version:run.version+1,updatedAt:t};writes.push(put('run',stopped));}}
 const response={self:next,lifecycle};return mutate(c.db,m,p.operationId,binding,response,writes);
}

// Build a conservative dependency closure for current model supply only. This
// never edits the retained historical events or copied source text.
export async function lifecycleHiddenSources(c:LifecycleContext,m:Meta,options:{ignoreCapabilityBindings?:boolean}={}){
 const size=await c.db.prepare('SELECT COUNT(*) AS count,COALESCE(SUM(LENGTH(CAST(data AS BLOB))),0) AS bytes FROM island_objects WHERE owner=? AND generation=?').bind(m.owner,m.generation).first<{count:number;bytes:number}>();if((size?.count??0)>20000||(size?.bytes??0)>8*1024*1024)fail(413,'lifecycle_context_limit','当前来源过多，尚未调用模型，请先缩小范围。');
 const rows=(await c.db.prepare('SELECT kind,id,self_id,data FROM island_objects WHERE owner=? AND generation=?').bind(m.owner,m.generation).all<{kind:string;id:string;self_id:string;data:string}>()).results.map(r=>({...r,value:parse<any>(r.data)}));const selves=new Map(rows.filter(r=>r.kind==='self').map(r=>[r.id,r.value as Self]));const deleted=(await c.db.prepare('SELECT material_id FROM island_material_deletions WHERE owner=?').bind(m.owner).all<{material_id:string}>()).results;if(deleted.length>20000)fail(413,'material_delete_context_limit','材料清除记录超出安全核对范围，尚未调用模型。');const hidden=new Set<string>(deleted.map(row=>row.material_id)),edges=new Map<string,string[]>();const depend=(from:string|undefined,to:string)=>{if(!from)return;edges.set(from,[...(edges.get(from)??[]),to]);};
 for(const r of rows){const v=r.value;if(r.kind==='self'&&v.trashedAt||r.self_id&&selves.get(r.self_id)?.trashedAt)hidden.add(r.id);if(r.kind==='run'){
   if(v.capability&&!options.ignoreCapabilityBindings){const binding=rows.find(x=>x.kind==='capability_binding'&&x.id===v.capability.bindingId)?.value,grant=rows.find(x=>x.kind==='capability_grant'&&x.id===binding?.grantId)?.value;if(!binding?.enabled||binding.version!==v.capability.bindingVersion||!grant||grant.expiresAt&&grant.expiresAt<=now()||grant?.marketDelivery&&!await marketRightValid(c.db,m.owner,grant.marketDelivery))hidden.add(r.id);}
   const participants=Object.keys(v._versions??{});for(const sid of participants){const s=selves.get(sid);if(!s||s.trashedAt||(s.lifecycleVersion??0)!==(v._lifecycleVersions?.[sid]??0))hidden.add(r.id);}
   for(const source of [...Object.keys(v._materials??{}),...Object.keys(v._memories??{}),...(v._selectedMaterialIds??[]),...(v.beats??[]).flatMap((b:any)=>b.sourceIds??[]),v._inputEventId].filter(Boolean))depend(source,r.id);
  }else if(r.kind==='event'){depend(v.runId,r.id);for(const source of v.sourceIds??[])depend(source,r.id);}else if(r.kind==='memory')depend(v.sourceEventId,r.id);else if(r.kind==='material')depend(v.searchOrigin?.runId,r.id);
 }
 const queue=[...hidden];for(let i=0;i<queue.length;i++)for(const target of edges.get(queue[i])??[])if(!hidden.has(target)){hidden.add(target);queue.push(target);}return hidden;
}
