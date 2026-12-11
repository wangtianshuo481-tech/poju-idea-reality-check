import bundle from './ref-roster-payload.json' with {type:'json'};
import information from './ref-roster-information.json' with {type:'json'};
import supplement from './ref-roster-supplement.json' with {type:'json'};
import {canonicalJson} from '../../unified/ref-library';
import {labFacets,labSearch,type LabWithSkill} from '../../unified/ref-skills';
import type {CoverageRelease,IdentityAudit,RosterScope} from '../../unified/ref-coverage';
import {facultyFromRoster} from './faculty-pilot';
import {sha256,type Ctx} from './db';

import {labFromRoster} from './ref-roster-lab';
import {platformRoster,installPlatformRoster} from './ref-platform-expansion';
export {labFromRoster} from './ref-roster-lab';

type RosterBatch={version:string;checkedOn:string;scopes:RosterScope[];identity:IdentityAudit};
const pack=bundle as RosterBatch;
export const {version:rosterReleaseId,identity:rosterIdentity}=pack;
export const rosterSupplement=supplement as Omit<RosterBatch,'identity'>;
export const informationRoster=information as Omit<RosterBatch,'identity'>;
export const rosterScopes=[...pack.scopes,...rosterSupplement.scopes,...informationRoster.scopes,...platformRoster.scopes];
export const platformReleaseId=platformRoster.version;
export const rosterReleaseIds=[pack.version,rosterSupplement.version,informationRoster.version,platformRoster.version];

/** This projection adds only independently named entities. Older IDs and revisions are never updated. */
let projection:Promise<{digest:string;chunks:string[]}>|null=null;
function preparedRows(){
 return projection??=(async()=>{
  const items=new Map<string,{kind:'jp_lab'|'jp_faculty';id:string;schoolCode:string;nameKey:string;search:string;facets:string;data:string;hash:string}>();
  for(const scope of pack.scopes)for(const entry of scope.entries){
   if(entry.match!=='new'||!entry.refId||items.has(entry.refId))continue;
   const {refId:id}=entry;
   const nameKey=entry.name.toLowerCase().replace(/[ \u3000]/g,'');
   if(scope.kind==='lab'){
    const lab=labFromRoster(scope,{...entry,refId:id});
    lab.skill!.sha256=await sha256(canonicalJson(lab.skill));
    items.set(id,{kind:'jp_lab',id,schoolCode:scope.schoolCode,nameKey,search:labSearch(lab),facets:labFacets(lab),
     data:JSON.stringify(lab),hash:await sha256(canonicalJson(lab))});
   }else if(entry.role){
    const faculty=facultyFromRoster(scope,{...entry,refId:id,role:entry.role});
    const data=JSON.stringify(faculty);
    items.set(id,{kind:'jp_faculty',id,schoolCode:scope.schoolCode,nameKey,search:'',facets:`|school:${scope.schoolCode}|skill|`,
     data,hash:await sha256(canonicalJson(JSON.parse(data)))});
   }
  }
  const all=[...items.values()],chunks:string[]=[];
  for(let i=0;i<all.length;i+=40)chunks.push(JSON.stringify(all.slice(i,i+40)));
  return {digest:await sha256(canonicalJson(pack)),chunks};
 })().catch(error=>{projection=null;throw error;});
}

const schoolCodes=[...new Set(pack.scopes.map(scope=>scope.schoolCode))];
const necessarySchools=JSON.stringify(schoolCodes);
const quiet=`NOT EXISTS (SELECT 1 FROM ref_batches WHERE state='open')
 AND NOT EXISTS (SELECT 1 FROM ref_catalog_imports WHERE state IN ('open','ready'))`;
type Db=Ctx['db'];
const inFlight=new WeakMap<Db,Promise<void>>();

async function install(db:Db){
 if(!schoolCodes.length)return;
 const readiness=await db.prepare(`SELECT
  EXISTS (SELECT 1 FROM ref_batches WHERE id=?) done,
  (SELECT COUNT(DISTINCT id) FROM ref_items WHERE kind='jp_school' AND state='active' AND id IN (SELECT value FROM json_each(?))) schools,
  (${quiet}) ready`).bind(rosterReleaseId,necessarySchools).first<{done:number;schools:number;ready:number}>();
 if(readiness?.done||!readiness?.ready||readiness.schools!==schoolCodes.length)return;
 const {digest,chunks}=await preparedRows();
 if(!chunks.length)return;
 const stamp=new Date().toISOString();
 const op=crypto.randomUUID();
 // A fixed, bundled publication. Claim, add-only projection and its receipt commit together. A failed or repeated GET
 // can safely retry, and an open curator import prevents a second writer from claiming the batch.
 const owned=`EXISTS (SELECT 1 FROM ref_batches WHERE id=? AND json_extract(report,'$.operation')=? AND state='finished')`;
 await db.batch([
  db.prepare(`INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report)
   SELECT ?,?,?,'reference-roster','finished',?,?,? WHERE ${quiet}
    AND (SELECT COUNT(DISTINCT id) FROM ref_items WHERE kind='jp_school' AND state='active' AND id IN (SELECT value FROM json_each(?)))=?
    ON CONFLICT(id) DO NOTHING`).bind(rosterReleaseId,'日本大学官方名录 · 增量',digest,stamp,stamp,JSON.stringify({operation:op,parts:{},retired:{},partial:true}),necessarySchools,schoolCodes.length),
  ...chunks.map(chunk=>db.prepare(`WITH records AS (SELECT
     json_extract(value,'$.kind') kind, json_extract(value,'$.id') id, json_extract(value,'$.schoolCode') school,
     json_extract(value,'$.nameKey') nameKey, json_extract(value,'$.hash') hash, json_extract(value,'$.search') search,
     json_extract(value,'$.facets') facets, json_extract(value,'$.data') data FROM json_each(?))
   INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at)
   SELECT r.kind,r.id,1,r.hash,'active',?,?,r.search,r.facets,r.data,?,? FROM records r WHERE ${owned}
    AND NOT EXISTS(SELECT 1 FROM ref_items old WHERE old.kind=r.kind AND old.id=r.id)
    AND NOT EXISTS(SELECT 1 FROM ref_items old WHERE old.kind=r.kind AND old.state='active'
     AND old.facets LIKE '%|school:'||r.school||'|%' AND (old.kind='jp_faculty' OR old.facets LIKE '%|lkind:lab|%')
     AND replace(replace(lower(json_extract(old.data,'$.name')),' ',''),'　','')=r.nameKey)
   ON CONFLICT(kind,id,rev) DO NOTHING`).bind(chunk,rosterReleaseId,rosterReleaseId,stamp,stamp,rosterReleaseId,op)),
  db.prepare(`UPDATE ref_batches SET report=json_set(report,'$.roster',json_object(
   'labs',(SELECT COUNT(*) FROM ref_items WHERE batch_id=? AND kind='jp_lab'),
   'faculty',(SELECT COUNT(*) FROM ref_items WHERE batch_id=? AND kind='jp_faculty')))
   WHERE id=? AND json_extract(report,'$.operation')=?`).bind(rosterReleaseId,rosterReleaseId,rosterReleaseId,op),
 ]);
}

export async function ensureRosterReference(db:Db){
 const running=inFlight.get(db);
 if(running)return running;
 const pending=install(db).then(()=>installSupplement(db)).then(()=>installInformation(db)).then(()=>installPlatformRoster(db,platformRoster)).finally(()=>inFlight.delete(db));
 inFlight.set(db,pending);
 return pending;
}

async function installSupplement(db:Db){
 const codes=JSON.stringify([...new Set(rosterSupplement.scopes.map(scope=>scope.schoolCode))]),id=rosterSupplement.version;
 const gate=`${quiet} AND EXISTS(SELECT 1 FROM ref_batches WHERE id=? AND state='finished')
  AND (SELECT COUNT(DISTINCT id) FROM ref_items WHERE kind='jp_school' AND state='active' AND id IN(SELECT value FROM json_each(?)))=json_array_length(?)`;
 const ready=await db.prepare(`SELECT EXISTS(SELECT 1 FROM ref_batches WHERE id=?) done,(${gate}) ready`).bind(id,rosterReleaseId,codes,codes).first<{done:number;ready:number}>();
 if(ready?.done||!ready?.ready)return;
 const stamp=new Date().toISOString(),op=crypto.randomUUID(),records=[];
 for(const scope of rosterSupplement.scopes)for(const entry of scope.entries){
  if(entry.match!=='new'||!entry.refId||!entry.role)continue;
  const data=facultyFromRoster(scope,{...entry,refId:entry.refId,role:entry.role});
  records.push({id:entry.refId,school:scope.schoolCode,name:entry.name.toLowerCase().replace(/[ \u3000]/g,''),hash:await sha256(canonicalJson(data)),data:JSON.stringify(data)});
 }
 const owned=`EXISTS(SELECT 1 FROM ref_batches WHERE id=? AND state='finished' AND json_extract(report,'$.operation')=?)`;
 const statements=[db.prepare(`INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report)
  SELECT ?,?,?,'reference-roster','finished',?,?,? WHERE ${gate} ON CONFLICT(id) DO NOTHING`).bind(id,'日本大学官方名录 · 教员补全',await sha256(canonicalJson(rosterSupplement)),stamp,stamp,JSON.stringify({operation:op,parts:{},retired:{},partial:true}),rosterReleaseId,codes,codes)];
 for(let i=0;i<records.length;i+=30)statements.push(db.prepare(`INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at)
  SELECT 'jp_faculty',json_extract(value,'$.id'),1,json_extract(value,'$.hash'),'active',?,?,'','|school:'||json_extract(value,'$.school')||'|skill|',json_extract(value,'$.data'),?,?
  FROM json_each(?) WHERE ${owned} AND NOT EXISTS(SELECT 1 FROM ref_items WHERE kind='jp_faculty' AND id=json_extract(value,'$.id'))
   AND NOT EXISTS(SELECT 1 FROM ref_items WHERE kind='jp_faculty' AND state='active' AND json_extract(data,'$.schoolCode')=json_extract(value,'$.school')
    AND replace(replace(lower(json_extract(data,'$.name')),' ',''),'　','')=json_extract(value,'$.name'))`).bind(id,id,stamp,stamp,JSON.stringify(records.slice(i,i+30)),id,op));
 statements.push(db.prepare(`UPDATE ref_batches SET report=json_set(report,'$.roster',json_object('labs',0,'faculty',(SELECT COUNT(*) FROM ref_items WHERE batch_id=?))) WHERE id=? AND ${owned}`).bind(id,id,id,op));
 await db.batch(statements);
}

async function installInformation(db:Db){
 const id=informationRoster.version,codes=JSON.stringify([...new Set(informationRoster.scopes.map(scope=>scope.schoolCode))]);
 const gate=`${quiet} AND (SELECT COUNT(DISTINCT id) FROM ref_items WHERE kind='jp_school' AND state='active' AND id IN(SELECT value FROM json_each(?)))=json_array_length(?)`;
 const readiness=await db.prepare(`SELECT EXISTS(SELECT 1 FROM ref_batches WHERE id=?) done,(${gate}) ready`).bind(id,codes,codes).first<{done:number;ready:number}>();
 if(readiness?.done||!readiness?.ready)return;
 const rows:{kind:string;id:string;school:string;name:string;data:string;hash:string;search:string;facets:string}[]=[];
 for(const scope of informationRoster.scopes)for(const entry of scope.entries){
  if(!entry.refId)continue;
  const data=scope.kind==='lab'?labFromRoster(scope,{...entry,refId:entry.refId}):facultyFromRoster(scope,{...entry,refId:entry.refId,role:entry.role??''});
  if(scope.kind==='lab')(data as LabWithSkill).skill!.sha256=await sha256(canonicalJson((data as LabWithSkill).skill));
  rows.push({kind:scope.kind==='lab'?'jp_lab':'jp_faculty',id:entry.refId,school:scope.schoolCode,name:entry.name.toLowerCase().replace(/[ \u3000]/g,''),
   data:JSON.stringify(data),hash:await sha256(canonicalJson(data)),search:scope.kind==='lab'?labSearch(data as LabWithSkill):'',facets:scope.kind==='lab'?labFacets(data as LabWithSkill):'|school:'+scope.schoolCode+'|skill|'});
 }
 const stamp=new Date().toISOString(),op=crypto.randomUUID();
 const owned=`EXISTS(SELECT 1 FROM ref_batches WHERE id=? AND state='finished' AND json_extract(report,'$.operation')=?)`;
 await db.batch([
  db.prepare(`INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report)
   SELECT ?,?,?,'reference-roster','finished',?,?,? WHERE ${gate} ON CONFLICT(id) DO NOTHING`)
   .bind(id,'情報大学 · 官方名录补全',await sha256(canonicalJson(informationRoster)),stamp,stamp,JSON.stringify({operation:op,parts:{},retired:{},partial:true}),codes,codes),
  ...Array.from({length:Math.ceil(rows.length/20)},(_,i)=>db.prepare(`INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at)
   SELECT json_extract(value,'$.kind'),json_extract(value,'$.id'),1,json_extract(value,'$.hash'),'active',?,?,json_extract(value,'$.search'),json_extract(value,'$.facets'),json_extract(value,'$.data'),?,?
   FROM json_each(?) WHERE ${owned} AND NOT EXISTS(SELECT 1 FROM ref_items old WHERE old.kind=json_extract(value,'$.kind') AND old.id=json_extract(value,'$.id'))
    AND NOT EXISTS(SELECT 1 FROM ref_items old WHERE old.kind=json_extract(value,'$.kind') AND old.state='active'
     AND json_extract(old.data,'$.schoolCode')=json_extract(value,'$.school') AND replace(replace(lower(json_extract(old.data,'$.name')),' ',''),'　','')=json_extract(value,'$.name'))`)
    .bind(id,id,stamp,stamp,JSON.stringify(rows.slice(i*20,i*20+20)),id,op)),
  db.prepare(`UPDATE ref_batches SET report=json_set(report,'$.roster',json_object('labs',(SELECT COUNT(*) FROM ref_items WHERE batch_id=? AND kind='jp_lab'),'faculty',(SELECT COUNT(*) FROM ref_items WHERE batch_id=? AND kind='jp_faculty'))) WHERE id=? AND ${owned}`).bind(id,id,id,id,op),
 ]);
}

export async function getRosterRelease(db:Db):Promise<CoverageRelease>{
 const releases=[pack,rosterSupplement,informationRoster,...(platformRoster.scopes.length?[platformRoster]:[])];
 const query=await db.prepare(`SELECT id,state,json_extract(report,'$.roster.labs') labs,json_extract(report,'$.roster.faculty') faculty
  FROM ref_batches WHERE id IN(SELECT value FROM json_each(?))`).bind(JSON.stringify(releases.map(r=>r.version)))
  .all<{id:string;state:string;labs:number|null;faculty:number|null}>();
 const byId=new Map(query.results.map(row=>[row.id,row]));
 const [base,...supplements]=releases.map((r):Omit<CoverageRelease,'supplements'>=>{
  const prior=byId.get(r.version);
  return {id:r.version,checkedOn:r.checkedOn,labs:prior?.labs??0,faculty:prior?.faculty??0,
   state:prior?.state==='finished'?'published':prior?.state==='reverted'?'reverted':'waiting'};
 });
 return {...base,supplements};
}

/** Retiring a supplement keeps references to its revisions readable and leaves every other batch untouched. */
export async function revertRosterRelease(c:Ctx,platform=false){
 const id=platform?platformReleaseId:rosterReleaseId;
 const stamp=new Date().toISOString(),op=crypto.randomUUID();
 await c.db.batch([
  c.db.prepare(`UPDATE ref_batches SET state='reverted',finished_at=?,report=json_set(report,'$.revertedBy',?)
   WHERE id=? AND state='finished' AND ${quiet}
    AND NOT EXISTS (SELECT 1 FROM ref_items original JOIN ref_items later
     ON original.kind=later.kind AND original.id=later.id AND later.rev>original.rev WHERE original.batch_id=?)`)
   .bind(stamp,op,id,id),
  c.db.prepare(`UPDATE ref_items SET state='retired',updated_at=? WHERE batch_id=? AND rev=1 AND state='active'
   AND EXISTS (SELECT 1 FROM ref_batches WHERE id=? AND state='reverted' AND json_extract(report,'$.revertedBy')=?)`)
   .bind(stamp,id,id,op),
 ]);
 return getRosterRelease(c.db);
}
