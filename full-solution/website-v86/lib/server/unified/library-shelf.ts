// Private saved references, immutable teaching versions and received shares. Saving never installs or starts work.
import {z} from 'zod';
import {addRoutes,parse} from './api';
import {at,commit,count,get,list,need,recordVersionGuard,type Ctx,type Plan,type Rec} from './db';
import {KIND,type SkillVersionData} from '../../unified/domain';
import {uFail} from '../../unified/errors';
import {refCurrent,refRevision} from './reflib';
import {grantForRecipient,grantedVersion,grantStatus,withGrant,type SharedFrom} from './grants';
import {POJU_CHECK_GUIDANCE,POJU_CHECK_VERSION_ID} from '../../unified/poju-reality-check';
import {shelfTargetSchema,shelfRecordId,savedShelfSchema,shelfPatchSchema,shelfQuerySchema,collectionNameKey,SHELF_LIMIT,COLLECTION_LIMIT,
 type ShelfTarget,type SavedShelf,type ShelfCollection} from '../../unified/library-shelf';

type Guards=NonNullable<Plan['guards']>;
type Source={title:string;subtitle:string;type:'reference'|'version'|'share';state:string;href:string|null;resume:{id:string;title:string;state:string;href:string}|null;revision:number|null;latestRevision:number|null;version:string|null;guards:Guards;builtin:boolean};
const missing=(target:ShelfTarget):Source=>({title:'',subtitle:'',type:target.kind,state:'unavailable',href:target.kind==='share'?'#/shared/'+target.id:null,resume:null,revision:null,latestRevision:null,version:null,guards:[],builtin:false});
async function resume(c:Ctx,target:ShelfTarget,versionId?:string){
 const ref=target.kind==='reference';
 const criteria=ref?`EXISTS(SELECT 1 FROM json_each(p.data,'$.japan.refs') r WHERE json_extract(r.value,'$.kind')=? AND json_extract(r.value,'$.id')=? AND json_extract(r.value,'$.rev')=?)`
  :`EXISTS(SELECT 1 FROM u_records s WHERE s.owner=p.owner AND s.kind=? AND s.parent_id=p.id AND s.deleted_at IS NULL AND json_extract(s.data,'$.ref.skillVersionId')=?)`;
 const values=ref?[target.refKind,target.id,target.rev]:[KIND.step,versionId??target.id];
 const row=await c.db.prepare(`SELECT p.id,json_extract(p.data,'$.title') title,json_extract(p.data,'$.state') state FROM u_records p
  WHERE p.owner=? AND p.kind=? AND p.deleted_at IS NULL AND p.state IN ('active','paused','completed') AND COALESCE(json_extract(p.data,'$.trial'),0)=0 AND ${criteria}
  ORDER BY CASE p.state WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,p.updated_at DESC,p.id LIMIT 1`).bind(c.owner,KIND.plan,...values).first<{id:string;title:string;state:string}>();
 return row?{...row,href:(ref?'#/japan/plan/':'#/act/')+row.id}:null;
}
export async function sourceOf(c:Ctx,target:ShelfTarget,withResume=true):Promise<Source>{
 if(target.kind==='reference'){
  const r=await refRevision(c,target.refKind,target.id,target.rev),latest=await refCurrent(c,target.refKind,target.id);
  if(!r||r.data.cardKind==='directory')return missing(target);
  return{title:String(r.data.name??r.data.skill?.title??target.id).slice(0,400),subtitle:String(r.data.university??r.data.prefecture??'').slice(0,400),type:'reference',
   state:latest?.state==='active'?'available':'retired',href:`#/japan/ref/${target.refKind}/${encodeURIComponent(target.id)}?rev=${target.rev}`,
   resume:withResume?await resume(c,target):null,revision:target.rev,latestRevision:latest?.rev??null,version:null,guards:[],builtin:false};
 }
 if(target.kind==='share'){
  const g=await grantForRecipient(c,target.id);if(!g||grantStatus(g.rec.data,at(c))!=='active'||!g.rec.data.allowedActions.includes('open'))return missing(target);
  const v=await grantedVersion<SkillVersionData>(c,g);if(!v||v.data.state==='disabled')return missing(target);
  const state=v.data.state==='published'?'available':'withdrawn';
  return{title:g.rec.data.title.slice(0,400),subtitle:g.rec.data.authorName.slice(0,400),type:'share',state,href:'#/shared/'+target.id,
   resume:withResume&&g.rec.data.allowedActions.includes('start')?await resume(c,target,'sv-'+target.id):null,revision:null,latestRevision:null,version:g.rec.data.version,
   guards:[recordVersionGuard(g.owner,KIND.grant,g.rec.id,g.rec.version),recordVersionGuard(g.owner,KIND.skillVersion,v.id,v.version)],builtin:false};
 }
 const original=await get<SkillVersionData&{sharedFrom?:SharedFrom;sharedCopy?:boolean}>(c,KIND.skillVersion,target.id);
 if(!original&&target.id===POJU_CHECK_VERSION_ID&&!await get(c,KIND.skillVersion,target.id,{deleted:true}))return{title:POJU_CHECK_GUIDANCE.title,subtitle:'',type:'version',state:'available',href:'#/library/free',resume:null,revision:null,latestRevision:null,version:POJU_CHECK_GUIDANCE.version,guards:[],builtin:true};
 if(!original||original.data.sharedCopy)return missing(target);
 const guards:Guards=[recordVersionGuard(c.owner,KIND.skillVersion,original.id,original.version)],v=await withGrant(c,original,guards);
 if(!v||v.data.state==='disabled'||!v.data.guidance?.title)return missing(target);
 return{title:v.data.guidance.title.slice(0,400),subtitle:(v.data.guidance.author?.display_name??'').slice(0,400),type:'version',state:v.data.state==='published'?'available':'withdrawn',href:'#/learn/'+target.id,
  resume:withResume?await resume(c,target):null,revision:null,latestRevision:null,version:v.data.version,guards,builtin:target.id===POJU_CHECK_VERSION_ID};
}
const collectionRows=(c:Ctx)=>list<ShelfCollection>(c,KIND.shelfCollection,{limit:COLLECTION_LIMIT});
async function itemView(c:Ctx,r:Rec<SavedShelf>,groups:Set<string>){
 const valid=savedShelfSchema.safeParse(r.data);if(!valid.success)return null;
 const source=await sourceOf(c,valid.data.target);const {guards:_g,version:versionLabel,...visible}=source;
 return{id:r.id,version:r.version,target:valid.data.target,note:valid.data.note,pinned:valid.data.pinned,collectionIds:valid.data.collectionIds.filter(id=>groups.has(id)),savedAt:valid.data.savedAt,versionLabel,...visible};
}
async function index(c:Ctx){
 const rows=await list<SavedShelf>(c,KIND.shelfItem,{limit:SHELF_LIMIT});
 return{items:rows.flatMap(r=>{const data=savedShelfSchema.safeParse(r.data);return data.success?[{id:r.id,version:r.version,target:data.data.target}]:[];})};
}
export async function shelf(c:Ctx,query:URLSearchParams){
 const entries=Object.fromEntries(query.entries());delete entries.space;
 const q=parse(shelfQuerySchema,entries),groups=await collectionRows(c),ids=new Set(groups.map(g=>g.id));
 const where=['s.owner=?','s.kind=?','s.deleted_at IS NULL'],values:unknown[]=[c.owner,KIND.shelfItem];
 if(q.q){where.push("(instr(lower(json_extract(s.data,'$.label')),lower(?))>0 OR instr(lower(json_extract(s.data,'$.note')),lower(?))>0)");values.push(q.q,q.q);}
 if(q.type==='practice')where.push("json_extract(s.data,'$.target.kind') IN ('version','share')");
 else if(q.type!=='all'){where.push("json_extract(s.data,'$.target.kind')=?");values.push(q.type.startsWith('jp_')?'reference':q.type);
  if(q.type.startsWith('jp_')){where.push("json_extract(s.data,'$.target.refKind')=?");values.push(q.type);}}
 if(q.pinned==='1')where.push("json_extract(s.data,'$.pinned')=1");
 if(q.collection==='unfiled'){
  where.push("NOT EXISTS(SELECT 1 FROM json_each(s.data,'$.collectionIds') m JOIN u_records g ON g.id=m.value AND g.owner=s.owner AND g.kind=? AND g.deleted_at IS NULL)");values.push(KIND.shelfCollection);
 }else if(q.collection!=='all'){
  if(!ids.has(q.collection))uFail('NOT_FOUND','这个收藏分组不存在，或不属于当前账户。');
  where.push("EXISTS(SELECT 1 FROM json_each(s.data,'$.collectionIds') m WHERE m.value=?)");values.push(q.collection);
 }
 const found=(await c.db.prepare(`SELECT s.id FROM u_records s WHERE ${where.join(' AND ')} ORDER BY json_extract(s.data,'$.pinned') DESC,${q.sort==='name'?"json_extract(s.data,'$.label') COLLATE NOCASE":"json_extract(s.data,'$.savedAt') DESC"},s.id LIMIT ? OFFSET ?`).bind(...values,q.limit,q.offset).all<{id:string}>()).results;
 const total=Number((await c.db.prepare(`SELECT COUNT(*) n FROM u_records s WHERE ${where.join(' AND ')}`).bind(...values).first<{n:number}>())?.n??0);
 const items=[];for(const f of found){const r=await get<SavedShelf>(c,KIND.shelfItem,f.id);if(r){const item=await itemView(c,r,ids);if(item)items.push(item);}}
 return{items,total,offset:q.offset,limit:q.limit,allTotal:await count(c,KIND.shelfItem),collections:groups.map(g=>({id:g.id,version:g.version,name:g.data.name})),demo:c.demo};
}
async function save(c:Ctx,body:unknown,op:Plan['op']){
 const {target}=parse(z.object({target:shelfTargetSchema}).strict(),body);
 const id=await shelfRecordId(target),old=await get<SavedShelf>(c,KIND.shelfItem,id,{deleted:true});
 if(old&&!old.deletedAt){const result={id:old.id,version:old.version,target:old.data.target,existing:true};await commit(c,{op},()=>result);return result;}
 const source=await sourceOf(c,target,false);if(source.state==='unavailable')uFail('NOT_FOUND','这份内容目前不可收藏，请先确认来源和使用权限。');
 const data:SavedShelf={target,label:source.title,note:'',collectionIds:[],pinned:false,savedAt:at(c)};
 const guards:Guards=[...source.guards,{sql:'(SELECT COUNT(*) FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL)<?',vals:[c.owner,KIND.shelfItem,SHELF_LIMIT]}];
 const answer={id,version:old?old.version+1:1,target,existing:false};
 try{const r=await commit(c,{...(old?{change:[{rec:{...old,deletedAt:null},data,state:'saved'}]}:{create:[{kind:KIND.shelfItem,id,state:'saved',data}]}),guards,op,
   audit:[{action:'library.save',kind:KIND.shelfItem,id,meta:{targetKind:target.kind}}]},()=>answer);
  // A removed row is restored explicitly, without retaining its deleted annotations.
  return r.replayed?r.response:answer;
 }catch(error){const again=await get<SavedShelf>(c,KIND.shelfItem,id);if(again){const response={id:again.id,version:again.version,target:again.data.target,existing:true};const r=await commit(c,{op},()=>response);return r.replayed?r.response:response;}throw error;}
}
async function patch(c:Ctx,id:string,body:unknown,op:Plan['op']){
 const p=parse(shelfPatchSchema,body),r=await need<SavedShelf>(c,KIND.shelfItem,id,'这项收藏');
 if(r.version!==p.version)uFail('VERSION_CONFLICT','收藏已经更新，请刷新后再保存。');
 const groups=await collectionRows(c),byId=new Map(groups.map(g=>[g.id,g])),guards:Guards=[];
 for(const id of p.collectionIds){const g=byId.get(id);if(!g)uFail('NOT_FOUND','这个收藏分组不存在，或不属于当前账户。');guards.push(recordVersionGuard(c.owner,KIND.shelfCollection,g.id,g.version));}
 const data={...r.data,note:p.note,pinned:p.pinned,collectionIds:p.collectionIds};
 const result=await commit(c,{change:[{rec:r,data}],guards,op,audit:[{action:'library.annotate',kind:KIND.shelfItem,id,meta:{pinned:p.pinned,collections:p.collectionIds.length}}]},()=>({id,version:r.version+1}));
 return result.replayed?result.response:{id,version:r.version+1};
}
async function remove(c:Ctx,id:string,body:unknown,op:Plan['op']){
 const p=parse(z.object({version:z.number().int().positive()}).strict(),body),r=await need<SavedShelf>(c,KIND.shelfItem,id,'这项收藏');
 if(r.version!==p.version)uFail('VERSION_CONFLICT','收藏已经更新，请刷新后再保存。');
 const result=await commit(c,{change:[{rec:r,data:{...r.data,note:'',collectionIds:[],pinned:false},deleted:true,state:'removed'}],op,audit:[{action:'library.remove',kind:KIND.shelfItem,id}]},()=>({removed:true}));
 return result.replayed?result.response:{removed:true};
}
async function collection(c:Ctx,id:string|null,body:unknown,op:Plan['op']){
 const p=parse(z.object({name:z.string().trim().min(1).max(60),version:z.number().int().nonnegative()}).strict(),body),key=collectionNameKey(p.name);
 const old=id?await need<ShelfCollection>(c,KIND.shelfCollection,id,'这个收藏分组'):null;
 if((old?.version??0)!==p.version)uFail('VERSION_CONFLICT','分组已经更新，请刷新后再保存。');
 const all=await collectionRows(c);if(all.some(g=>g.id!==id&&g.data.nameKey===key))uFail('VALIDATION_FAILED','已经有同名收藏分组，请使用现有分组或换个名字。');
 const data:ShelfCollection={name:p.name,nameKey:key};
 const guards:Guards=[{sql:"NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id<>? AND json_extract(data,'$.nameKey')=? AND deleted_at IS NULL)",vals:[c.owner,KIND.shelfCollection,id??'',key]},
  ...(!old?[{sql:'(SELECT COUNT(*) FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL)<?',vals:[c.owner,KIND.shelfCollection,COLLECTION_LIMIT]}]:[])];
 const result=await commit(c,{...(old?{change:[{rec:old,data}]}:{create:[{kind:KIND.shelfCollection,state:'active',data}]}),guards,op,audit:[{action:old?'library.collection_rename':'library.collection_create',kind:KIND.shelfCollection,id:id??''}]},r=>({collection:{id:old?.id??r.created[0].id,version:(old?.version??0)+1,name:p.name}}));
 return result.replayed?result.response:{collection:{id:old?.id??result.created[0].id,version:(old?.version??0)+1,name:p.name}};
}
async function removeCollection(c:Ctx,id:string,body:unknown,op:Plan['op']){
 const p=parse(z.object({version:z.number().int().positive()}).strict(),body),r=await need(c,KIND.shelfCollection,id,'这个收藏分组');
 if(r.version!==p.version)uFail('VERSION_CONFLICT','分组已经更新，请刷新后再保存。');
 const result=await commit(c,{change:[{rec:r,deleted:true,state:'removed'}],op,audit:[{action:'library.collection_remove',kind:KIND.shelfCollection,id}]},()=>({removed:true}));
 return result.replayed?result.response:{removed:true};
}
addRoutes([
 {method:'GET',path:'/library/saved/index',handler:c=>index(c)},
 {method:'GET',path:'/library/saved',handler:(c,r)=>shelf(c,r.query)},
 {method:'POST',path:'/library/saved',idempotency:'required',handler:(c,r)=>save(c,r.body,r.op!)},
 {method:'PATCH',path:'/library/saved/:id',idempotency:'required',handler:(c,r)=>patch(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/library/saved/:id/remove',idempotency:'required',handler:(c,r)=>remove(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/library/collections',idempotency:'required',handler:(c,r)=>collection(c,null,r.body,r.op!)},
 {method:'PATCH',path:'/library/collections/:id',idempotency:'required',handler:(c,r)=>collection(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/library/collections/:id/remove',idempotency:'required',handler:(c,r)=>removeCollection(c,r.params.id,r.body,r.op!)},
]);
