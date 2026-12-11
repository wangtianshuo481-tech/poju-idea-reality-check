import {researchTopicQuery} from '../../unified/research-topics';
// 日本升学资料库 (2026-11-16): the shared reference library — import (operator only), counts, search and one record.
// An import is a batch: open it, send each kind (schools with their site entries and successors, lab cards, discovery
// sources), then finish it. Sending the same data again adds nothing (same hash → only marked as seen); a changed
// record gets a new revision and the old one stays (a student's task keeps pointing at the revision it used); a record
// missing from a finished complete batch is marked retired, not deleted. Every skipped, failed or source-less record is
// in the batch report. Reading needs no model and works for every signed-in account.
// 2026-11-16 (续五): the 逐个独立 Skill package comes in the same way, in numbered chunks (the `skills` part): university
// Skills merge into their school records, lab Skills become lab records keyed by Skill ID, the directories university
// Skills name become directory records, and an old lab card whose official page is a Skill's research page is mapped to
// that Skill (its last revision becomes an alias that points there; older revisions stay readable). Each chunk is
// recorded with its digest and per-record result; a chunk sent again with the same digest is answered from the record
// (so an interrupted import continues where it stopped), and a failed chunk is recorded as failed.
import {z} from 'zod';
import {type Ctx,type Plan,at,uid,sha256} from './db';
import {addRoutes,parse} from './api';
import {uFail} from '../../unified/errors';
import {REF_KINDS,schoolItems,labItems,sourceItems,planUpsert,canonicalJson,normSearch,schoolIndexBase,PREFECTURES,OWNERSHIPS,type RefKind,type RefItem,type RefProblem,type Latest,type SchoolData,type LabData} from '../../unified/ref-library';
import {parseSkill,mergeSchool,schoolIndex,labFromSkill,labSearch,labFacets,directoriesFromSkill,urlKey,EVIDENCE,type SkillRow,type CoverageRow,type ResearchSourceRow,type LabWithSkill,type SchoolWithSkill} from '../../unified/ref-skills';
import {FACULTY_CLUSTERS,FACULTY_EVIDENCE,facultyDiscovery,facultyRecord,facultyRevisions,facultySearch,facultySummary,type FacultyRow} from './faculty-pilot';
import {ensureRosterReference} from './ref-roster';
import {resolveUniversityQuery,partialUniversityCodes,academicTermForms} from '../../unified/university-search';

const s=(n:number)=>z.string().trim().max(n);
export type RefReadKind=RefKind|'jp_faculty';
export type RefRow={kind:RefReadKind;id:string;rev:number;hash:string;state:string;batch:string;data:any;updatedAt:string;facets?:string};
type ChunkRecord={seq:number;of:number;digest:string;state:'done'|'failed';rows:number;added:number;modified:number;unchanged:number;restored:number;aliased:number;results:Record<string,string>;problems:RefProblem[];error?:string;at:string};
type BatchReport={parts:Record<string,{received:number;added:number;modified:number;unchanged:number;restored:number;problems:RefProblem[]}>;retired:Record<string,number>;coverage?:string|null;rules?:string[];
 counts?:Record<string,{active:number;retired:number;revisions:number}>;chunks?:Record<string,ChunkRecord>;partial?:boolean};

// ——— who may import ——————————————————————————————————————————————————————————————
const list=(v:unknown)=>String(v??'').split(/[\s,;]+/).filter(Boolean);
/** The operator: REF_LIBRARY_OPERATORS, else the first account on the instance's allow list. With no allow list at all
 *  the only way in is a local development server with its single account (the access gate refuses everyone else). */
export function isOperator(c:Ctx){
 if(c.demo)return false;
 const env=c.env as Record<string,unknown>;const proc=(globalThis as any).process?.env??{};
 const email=c.accountEmail?.toLowerCase();
 const matches=(entry:string)=>entry.includes('@')?email===entry.toLowerCase():c.account===entry;
 const ops=list(env.REF_LIBRARY_OPERATORS??proc.REF_LIBRARY_OPERATORS);if(ops.length)return ops.some(matches);
 const allowed=list(env.ISLAND_ALLOWED_ACCOUNTS??proc.ISLAND_ALLOWED_ACCOUNTS);
 return allowed.length?matches(allowed[0]):true;
}
const mustOperate=(c:Ctx)=>{if(!isOperator(c))uFail('FORBIDDEN',c.demo?'示例空间不能导入资料库。':'只有这个实例的运维账户可以导入资料库；其他账户可以查询。');};

// ——— reading ———————————————————————————————————————————————————————————————————
const rowOf=(r:any):RefRow=>({kind:r.kind,id:r.id,rev:Number(r.rev),hash:r.hash,state:r.state,batch:r.batch_id,data:JSON.parse(r.data),updatedAt:r.updated_at,facets:typeof r.facets==='string'?r.facets:''});
export async function refCurrent(c:Ctx,kind:RefReadKind,id:string):Promise<RefRow|null>{
 if(kind==='jp_faculty'){const retained=await facultyRecord(id);if(retained)return retained;}
 const r=await c.db.prepare("SELECT * FROM ref_items WHERE kind=? AND id=? ORDER BY rev DESC LIMIT 1").bind(kind,id).first<any>();return r?rowOf(r):null;}
/** The record as it stands now, following an alias (an old card mapped to a Skill) to the record it points at. */
export async function refLive(c:Ctx,kind:RefReadKind,id:string):Promise<RefRow|null>{
 const r=await refCurrent(c,kind,id);
 if(r&&r.state==='alias'&&typeof r.data?.mergedInto==='string')return refCurrent(c,kind,r.data.mergedInto);
 return r;
}
export async function refRevision(c:Ctx,kind:RefReadKind,id:string,rev:number):Promise<RefRow|null>{
 if(kind==='jp_faculty'){const retained=await facultyRecord(id,rev);if(retained)return retained;}
 const r=await c.db.prepare("SELECT * FROM ref_items WHERE kind=? AND id=? AND rev=?").bind(kind,id,rev).first<any>();return r?rowOf(r):null;}

/** An explicitly selected fixed revision stays usable while this same entity is currently active.
 * Superseded is historical content, not a withdrawn entity; never silently advance it to the latest revision. */
export async function refForNewTask(c:Ctx,kind:RefReadKind,id:string,rev?:number,guards?:NonNullable<Plan['guards']>):Promise<RefRow|null>{
 const row=rev===undefined?await refLive(c,kind,id):await refRevision(c,kind,id,rev);
 if(!row)return null;
 if(row.state==='active')return row;
 if(rev===undefined||row.state!=='superseded')return null;
 const latest=await refCurrent(c,kind,id);
 if(!latest||latest.state!=='active'||latest.rev<=row.rev)return null;
 // Bundled faculty revisions are immutable within a deployment; mutable database revisions get commit-time guards.
 if(guards&&!(kind==='jp_faculty'&&await facultyRecord(id,rev))){
  guards.push({sql:"EXISTS(SELECT 1 FROM ref_items WHERE kind=? AND id=? AND rev=? AND state='superseded' AND hash=? AND json(data)=json(?))",vals:[kind,id,row.rev,row.hash,JSON.stringify(row.data)]},
   {sql:"EXISTS(SELECT 1 FROM ref_items r WHERE kind=? AND id=? AND rev=? AND state='active' AND hash=? AND json(data)=json(?) AND rev=(SELECT MAX(rev) FROM ref_items x WHERE x.kind=r.kind AND x.id=r.id))",vals:[kind,id,latest.rev,latest.hash,JSON.stringify(latest.data)]});
 }
 return row;
}

/** Roster teachers share the revision history with labs. The separately checked older profiles keep their original IDs. */
export async function facultyInDatabase(c:Ctx,school?:string):Promise<FacultyRow[]>{
 const query="SELECT * FROM ref_items WHERE kind='jp_faculty' AND state='active'";
 const prepared=school?c.db.prepare(query+" AND json_extract(data,'$.schoolCode')=?").bind(school):c.db.prepare(query);
 const {results}=await prepared.all();
 return (results??[]).map(rowOf) as FacultyRow[];
}
/** The latest revision of the given records (90 ids a query: D1 allows 100 bound values). */
async function latestFor(c:Ctx,kind:RefKind,ids:string[]){
 const out=new Map<string,Latest>();
 for(let i=0;i<ids.length;i+=90){const part=ids.slice(i,i+90);if(!part.length)continue;
  const rows=(await c.db.prepare(`SELECT id,rev,hash,state FROM ref_items r WHERE kind=? AND id IN (${part.map(()=>'?').join(',')}) AND rev=(SELECT MAX(rev) FROM ref_items x WHERE x.kind=r.kind AND x.id=r.id)`).bind(kind,...part).all<any>()).results??[];
  for(const r of rows)out.set(r.id,{rev:Number(r.rev),hash:r.hash,state:r.state});}
 return out;
}
/** The latest record (state and data) of the given ids, 90 a query. */
async function currentData(c:Ctx,kind:RefKind,ids:string[]){
 const out=new Map<string,{state:string;data:any}>();
 for(let i=0;i<ids.length;i+=90){const part=ids.slice(i,i+90);if(!part.length)continue;
  const rows=(await c.db.prepare(`SELECT id,state,data FROM ref_items r WHERE kind=? AND id IN (${part.map(()=>'?').join(',')}) AND rev=(SELECT MAX(rev) FROM ref_items x WHERE x.kind=r.kind AND x.id=r.id)`).bind(kind,...part).all<any>()).results??[];
  for(const r of rows)out.set(r.id,{state:r.state,data:JSON.parse(r.data)});}
 return out;
}
async function counts(c:Ctx){
 const rows=(await c.db.prepare("SELECT kind,state,COUNT(*) n FROM ref_items GROUP BY kind,state").all<any>()).results??[];
 const out:Record<string,{active:number;retired:number;revisions:number;alias?:number}>={};
 for(const k of REF_KINDS)out[k]={active:0,retired:0,revisions:0};
 for(const r of rows){const o=out[r.kind];if(!o)continue;o.revisions+=Number(r.n);if(r.state==='active')o.active=Number(r.n);if(r.state==='retired')o.retired=Number(r.n);if(r.state==='alias')o.alias=Number(r.n);}
 return out;
}

// ——— importing ——————————————————————————————————————————————————————————————————
async function openBatch(c:Ctx,body:unknown){
 mustOperate(c);
 const p=parse(z.object({label:s(200).min(1),digest:s(128).optional()}).strict(),body,'请写这批资料的名称。');
 const id=uid();
 const saved=await c.db.prepare(`INSERT INTO ref_batches(id,label,digest,operator,state,started_at,report)
  SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM ref_catalog_imports WHERE state IN ('open','ready'))`)
  .bind(id,p.label,p.digest??null,c.account,'open',at(c),JSON.stringify({parts:{},retired:{}})).run();
 if(!saved.meta.changes)uFail('STATE_CONFLICT','有一批目录等待预验或发布，请先处理该批次。');
 return{batch:{id,label:p.label,state:'open'}};
}
async function batchRow(c:Ctx,id:string){
 const r=await c.db.prepare("SELECT * FROM ref_batches WHERE id=?").bind(id).first<any>();if(!r)uFail('NOT_FOUND','没有这批资料。');
 return{id:r.id as string,label:r.label as string,digest:r.digest as string|null,operator:r.operator as string,state:r.state as string,startedAt:r.started_at as string,finishedAt:r.finished_at as string|null,report:JSON.parse(r.report) as BatchReport};
}
const CHUNK=8;// 12 values a row: 8 rows stay under D1's 100 bound parameters
/** Statements that bring the given records to their new data: unchanged → seen, changed → a new revision. */
async function writeItems(c:Ctx,batchId:string,kind:RefKind,items:RefItem[],exec=true){
 const hashed=await Promise.all(items.map(async x=>({...x,hash:await sha256(canonicalJson(x.data))})));
 const plan=planUpsert(hashed.map(x=>({id:x.id,hash:x.hash})),await latestFor(c,kind,hashed.map(x=>x.id)));
 const stamp=at(c);const byId=new Map(hashed.map(x=>[x.id,x]));const st:any[]=[];
 for(let i=0;i<plan.supersede.length;i+=90){const ids=plan.supersede.slice(i,i+90);
  st.push(c.db.prepare(`UPDATE ref_items SET state='superseded',updated_at=? WHERE kind=? AND state IN ('active','retired','alias') AND id IN (${ids.map(()=>'?').join(',')})`).bind(stamp,kind,...ids));}
 for(let i=0;i<plan.insert.length;i+=CHUNK){const rows=plan.insert.slice(i,i+CHUNK);const vals:unknown[]=[];
  for(const r of rows){const x=byId.get(r.id)!;vals.push(kind,r.id,r.rev,r.hash,'active',batchId,batchId,x.search,x.facets,JSON.stringify(x.data),stamp,stamp);}
  st.push(c.db.prepare(`INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES ${rows.map(()=>'(?,?,?,?,?,?,?,?,?,?,?,?)').join(',')}`).bind(...vals));}
 for(const [ids,state] of [[plan.touch,null],[plan.restore,'active']] as [string[],string|null][])
  for(let i=0;i<ids.length;i+=90){const part=ids.slice(i,i+90);
   st.push(c.db.prepare(`UPDATE ref_items SET seen_batch=?${state?",state='active',updated_at=?":''} WHERE kind=? AND rev=(SELECT MAX(rev) FROM ref_items x WHERE x.kind=ref_items.kind AND x.id=ref_items.id) AND id IN (${part.map(()=>'?').join(',')})`).bind(batchId,...(state?[stamp]:[]),kind,...part));}
 if(exec)for(let i=0;i<st.length;i+=50)await c.db.batch(st.slice(i,i+50));
 const results:Record<string,string>={};for(const x of plan.insert)results[x.id]=x.why;for(const id of plan.touch)results[id]='unchanged';for(const id of plan.restore)results[id]='restored';
 return{added:plan.insert.filter(x=>x.why==='added').length,modified:plan.insert.filter(x=>x.why==='modified').length,unchanged:plan.touch.length,restored:plan.restore.length,results,statements:st};
}
const partInput={
 schools:z.object({schools:z.array(z.unknown()).max(5000),sites:z.record(z.string(),z.unknown()).default({}),legacy:z.record(z.string(),z.unknown()).default({}),dataset:z.object({id:s(80),version:s(80).nullable()}).strict().optional()}).strict(),
 labs:z.object({cards:z.array(z.unknown()).max(2000)}).strict(),
 sources:z.object({doc:z.object({sources:z.array(z.unknown()).max(2000)}).passthrough()}).strict(),
};
type Part=keyof typeof partInput;
const KIND_OF:Record<Part,RefKind>={schools:'jp_school',labs:'jp_lab',sources:'jp_source'};
async function sendPart(c:Ctx,batchId:string,part:string,body:unknown){
 mustOperate(c);
 if(part==='skills')return sendSkills(c,batchId,body);
 if(!(part in partInput))uFail('NOT_FOUND','没有这一类资料。');
 const b=await batchRow(c,batchId);if(b.state!=='open')uFail('STATE_CONFLICT','这批资料已经完成，不能再加。请开一批新的。');
 const p=parse(partInput[part as Part] as z.ZodTypeAny,body,'资料格式不对，没有导入。');
 let r:{items:RefItem[];problems:RefProblem[]};let extra:Partial<BatchReport>={};
 if(part==='schools')r=schoolItems(p.schools,p.sites,p.legacy,p.dataset??{id:'mext-school-codes',version:null});
 else if(part==='labs'){
  const schools=(await c.db.prepare("SELECT id,data FROM ref_items WHERE kind='jp_school' AND state='active'").all<any>()).results??[];
  const byName=new Map<string,string>();for(const x of schools){const d=JSON.parse(x.data) as SchoolData;if(!d.successor)byName.set(d.name,x.id);}
  r=labItems(p.cards,byName);
 }else{const x=sourceItems(p.doc);r=x;extra={coverage:x.coverage,rules:x.rules};}
 // 续五 (review): the base package sent again after the Skills keeps what the Skills added — a school keeps its Skill,
 // coverage and research sources; a directory card keeps its source Skill; an old card mapped to a Skill stays mapped
 if(part==='schools'||part==='labs'){const kind=KIND_OF[part as Part];const cur=await currentData(c,kind,r.items.map(x=>x.id));const keep:RefItem[]=[];
  for(const it of r.items){const now=cur.get(it.id);
   if(now?.state==='alias'){r.problems.push({kind,id:it.id,code:'note',message:'这张卡已经映射到对应的独立 Skill，保持映射，没有重新启用。'});continue;}
   if(part==='schools'&&now?.data?.skill){const d={...(it.data as SchoolData),skill:now.data.skill,coverage:now.data.coverage,researchSources:now.data.researchSources} as SchoolWithSkill;
    keep.push({...it,data:d,...schoolIndex(d,schoolIndexBase(it.data as SchoolData))});continue;}
   if(part==='labs'&&(now?.data?.skill||now?.data?.fromSkill)){const d={...(it.data as LabWithSkill),...Object.fromEntries(['evidence','fromSkill','skill','aliases','path','directoryUrl'].filter(k=>now.data[k]!==undefined).map(k=>[k,now.data[k]])),
    schoolCode:(it.data as LabData).schoolCode??now.data.schoolCode,checkedOn:[(it.data as LabData).checkedOn,now.data.checkedOn].filter(Boolean).sort().at(-1)??null} as LabWithSkill;
    keep.push({...it,data:d,search:labSearch(d),facets:labFacets(d)});continue;}
   keep.push(it);}
  r={...r,items:keep};}
 const {statements:_s,results:_r,...w}=await writeItems(c,batchId,KIND_OF[part as Part],r.items);
 const report:BatchReport={...b.report,...extra,parts:{...b.report.parts,[part]:{received:Array.isArray((p as any).schools??(p as any).cards??(p as any).doc?.sources)?((p as any).schools??(p as any).cards??(p as any).doc.sources).length:0,...w,problems:r.problems}}};
 await c.db.prepare("UPDATE ref_batches SET report=? WHERE id=?").bind(JSON.stringify(report),batchId).run();
 return{part,...report.parts[part],imported:r.items.length};
}

// ——— the 逐个独立 Skill package, chunk by chunk ——————————————————————————————————————————
const skillRow=z.object({id:z.string().regex(/^jp-(university|lab)-[a-z0-9-]{2,90}$/),category:s(20),schoolCode:s(20),university:s(200),entity:s(400),evidence:s(40),checkedOn:s(10),mainUrl:s(500),path:s(200),
 markdown:z.string().max(20000),sha256:z.string().regex(/^[0-9a-f]{64}$/)}).strict();
const coverageRow=z.object({code:s(20),school:s(200),prefecture:s(20),skillId:s(100),category:s(60),labs:z.number().int().min(0).max(100000),directories:z.number().int().min(0).max(10000),complete:s(60),mainUrl:s(500),
 newLabs:z.number().int().min(0).max(100000),detail:z.number().int().min(0).max(100000),directoryListed:z.number().int().min(0).max(100000)}).strict();
const researchRow=z.object({code:s(20),school:s(200),url:s(500),skills:z.number().int().min(0).max(100000),detail:z.number().int().min(0).max(100000),scope:s(300)}).strict();
const skillsInput=z.object({seq:z.number().int().min(0).max(5000),of:z.number().int().min(1).max(5000),digest:z.string().regex(/^[0-9a-f]{16,64}$/),rows:z.array(skillRow).min(1).max(120),
 coverage:z.array(coverageRow).max(200).default([]),research:z.array(researchRow).max(1500).default([])}).strict();
async function sendSkills(c:Ctx,batchId:string,body:unknown){
 const b=await batchRow(c,batchId);if(b.state!=='open')uFail('STATE_CONFLICT','这批资料已经完成，不能再加。请开一批新的。');
 const p=parse(skillsInput,body,'Skill 分批格式不对，这一批没有导入。');
 // 续五 (review): the digests are checked here, not taken on trust — each row's sha256 is its text's, and the chunk's is
 // the one over its rows; a chunk that does not add up is refused as a whole
 for(const r of p.rows)if(await sha256(r.markdown)!==r.sha256)uFail('VALIDATION_FAILED',`${r.id} 的 SKILL.md 和它的 sha256 对不上，这一块没有导入。`);
 if(await sha256(p.rows.map(r=>r.id+':'+r.sha256).join('\n'))!==p.digest)uFail('VALIDATION_FAILED','这一块的指纹和它的内容对不上，没有导入。');
 const seen=b.report.chunks?.[String(p.seq)];
 // the same chunk again (an interrupted import continuing): answered from the record, nothing written twice
 if(seen&&seen.state==='done'&&seen.digest===p.digest)return{part:'skills',chunk:seen,replayed:true};
 if(seen&&seen.state==='done'&&seen.digest!==p.digest)uFail('STATE_CONFLICT',`这批里的第 ${p.seq+1} 块已经用别的内容导入过；请开一批新的。`);
 try{const r=await skillsChunk(c,batchId,p);
  const rec:ChunkRecord={seq:p.seq,of:p.of,digest:p.digest,state:'done',...r,at:at(c)};
  await saveChunk(c,batchId,rec);return{part:'skills',chunk:rec,replayed:false};}
 catch(e){
  const msg=e instanceof Error?e.message.slice(0,300):'unknown';
  await saveChunk(c,batchId,{seq:p.seq,of:p.of,digest:p.digest,state:'failed',rows:p.rows.length,added:0,modified:0,unchanged:0,restored:0,aliased:0,results:{},problems:[],error:msg,at:at(c)}).catch(()=>{});
  throw e;}
}
async function saveChunk(c:Ctx,batchId:string,rec:ChunkRecord){
 const b=await batchRow(c,batchId);const chunks={...(b.report.chunks??{}),[String(rec.seq)]:rec};
 const sum={received:0,added:0,modified:0,unchanged:0,restored:0,problems:[] as RefProblem[]};
 for(const x of Object.values(chunks))if(x.state==='done'){sum.received+=x.rows;sum.added+=x.added;sum.modified+=x.modified;sum.unchanged+=x.unchanged;sum.restored+=x.restored;sum.problems.push(...x.problems);}
 const report:BatchReport={...b.report,chunks,parts:{...b.report.parts,skills:sum}};
 await c.db.prepare("UPDATE ref_batches SET report=? WHERE id=?").bind(JSON.stringify(report),batchId).run();
}
async function skillsChunk(c:Ctx,batchId:string,p:z.infer<typeof skillsInput>){
 const problems:RefProblem[]=[];const results:Record<string,string>={};
 const docs=p.rows.map(r=>{const x=parseSkill(r as SkillRow);for(const m of x.problems)problems.push({kind:r.category==='lab'?'jp_lab':'jp_school',id:r.id,code:x.doc?'note':'invalid',message:m});if(!x.doc)results[r.id]='invalid';return{row:r,doc:x.doc};});
 const schoolItemsNew:RefItem[]=[],labItemsNew:RefItem[]=[];const aliasOps:{oldId:string;to:string}[]=[];
 // schools: the latest record of each school named in the chunk
 const codes=[...new Set(docs.filter(x=>x.doc).map(x=>x.doc!.schoolCode))];
 const schoolRows=new Map<string,RefRow>();
 for(let i=0;i<codes.length;i+=90){const part=codes.slice(i,i+90);
  const rows=(await c.db.prepare(`SELECT * FROM ref_items r WHERE kind='jp_school' AND id IN (${part.map(()=>'?').join(',')}) AND rev=(SELECT MAX(rev) FROM ref_items x WHERE x.kind=r.kind AND x.id=r.id)`).bind(...part).all<any>()).results??[];
  for(const r of rows)schoolRows.set(r.id,rowOf(r));}
 // directories and old lab cards already in the library, by their official address
 // (review) only what can match: directories, and old cards that are not Skills (mapped or not) — not every lab Skill
 const labRows=(await c.db.prepare("SELECT id,state,data FROM ref_items r WHERE kind='jp_lab' AND state IN ('active','alias') AND rev=(SELECT MAX(rev) FROM ref_items x WHERE x.kind=r.kind AND x.id=r.id) AND (facets LIKE '%|lkind:directory|%' OR state='alias' OR (id NOT LIKE 'jp-lab-%' AND facets NOT LIKE '%|skill|%'))").all<any>()).results??[];
 const dirs=new Map<string,LabWithSkill>(),oldCards=new Map<string,{id:string;state:string;data:LabWithSkill}>();
 const skillAliasOps:{id:string;to:string;data:LabWithSkill}[]=[];
 // 2026-11-17 (review): a target that is itself merged into another in this chunk would make a chain or a cycle
 const merging=new Set(docs.filter(x=>x.doc?.mergedInto).map(x=>x.doc!.id));
 for(const r of labRows){const d=JSON.parse(r.data) as LabWithSkill;
  if(d.cardKind==='directory')dirs.set(urlKey(d.url),d);
  else if(!d.skill&&!String(r.id).startsWith('jp-lab-'))oldCards.set(urlKey(d.url),{id:r.id,state:r.state,data:d});}
 const cov=new Map(p.coverage.map(x=>[x.code,x as CoverageRow]));
 for(const {row,doc} of docs){if(!doc)continue;
  const sch=schoolRows.get(doc.schoolCode);
  if(!sch){problems.push({kind:doc.category==='lab'?'jp_lab':'jp_school',id:doc.id,code:'invalid',message:`学校代码 ${doc.schoolCode} 不在资料库的学校名录里，没有导入。`});results[doc.id]='invalid';continue;}
  const sd=sch.data as SchoolWithSkill;
  if(doc.category==='university'){
   const base:SchoolData={code:sd.code,name:sd.name,prefectureCode:sd.prefectureCode,prefecture:sd.prefecture,ownership:sd.ownership,site:sd.site,successor:sd.successor,dataset:sd.dataset};
   const m=mergeSchool(sd,doc,cov.get(doc.schoolCode)??null,p.research as ResearchSourceRow[],row.mainUrl);problems.push(...m.problems);
   schoolItemsNew.push({kind:'jp_school',id:sd.code,data:m.data,...schoolIndex(m.data,schoolIndexBase(base))});
   const d=directoriesFromSkill(doc,base,dirs);problems.push(...d.problems);
   for(const x of d.items){if(labItemsNew.some(y=>y.id===x.id)){problems.push({kind:'jp_lab',id:x.id,code:'note',message:'同一个研究目录出现在这块的两份大学 Skill 里，按第一份收录。'});continue;}
    labItemsNew.push(x);dirs.set(urlKey((x.data as LabData).url),x.data as LabWithSkill);}
  }else{
   const l=labFromSkill(doc,sd.name);problems.push(...l.problems);
   const data=l.item.data as LabWithSkill;const old=oldCards.get(urlKey(data.url));
   // an old card is the same lab only when its official page is this Skill's research page AND the Skill is named for it
   // (its Skill ID is jp-lab-<old id>, or it has the same name): a page many labs share does not map one card to several
   // Skills (review); a card already mapped to another Skill stays where it is
   const sameLab=!!old&&old.id!==doc.id&&(doc.id==='jp-lab-'+old.id||normSearch(old.data.name).replace(/\s/g,'')===normSearch(data.name).replace(/\s/g,''));
   const free=!!old&&(old.state!=='alias'||old.data.mergedInto===doc.id);
   if(old&&sameLab&&free&&!aliasOps.some(a=>a.oldId===old.id&&a.to!==doc.id)){data.aliases=[old.id];l.item.search=labSearch(data);l.item.facets=labFacets(data);
    if(!(old.state==='alias'&&old.data.mergedInto===doc.id))aliasOps.push({oldId:old.id,to:doc.id});}
   if(sd.successor)problems.push({kind:'jp_lab',id:doc.id,code:'note',message:`所属学校「${sd.name}」已并入「${sd.successor.name}」；研究室按 Skill 原样收录，申请请看继承学校。`});
   // 主线 2026-11-17: the same lab under two Skill IDs — this one points at the other (an active lab Skill of the same
   // school, already in the library or in this chunk); otherwise it is kept as it is and the problem is reported
   if(doc.mergedInto){const inChunk=labItemsNew.find(x=>x.id===doc.mergedInto)?.data as LabWithSkill|undefined;
    const db=inChunk?null:await c.db.prepare("SELECT state,data FROM ref_items WHERE kind='jp_lab' AND id=? ORDER BY rev DESC LIMIT 1").bind(doc.mergedInto).first<any>();
    const target=inChunk??(db?.state==='active'?JSON.parse(db.data) as LabWithSkill:null);
    if(target&&target.schoolCode===doc.schoolCode&&target.skill&&!merging.has(doc.mergedInto)&&!target.mergedInto){skillAliasOps.push({id:doc.id,to:doc.mergedInto,data:{...data,mergedInto:doc.mergedInto}});continue;}
    problems.push({kind:'jp_lab',id:doc.id,code:'note',message:`merged_into 指向的「${doc.mergedInto}」不是资料库里同校的有效研究室 Skill；这份按原样收录，没有改成映射。`});}
   labItemsNew.push(l.item);
  }}
 const ws=await writeItems(c,batchId,'jp_school',schoolItemsNew,false);
 const wl=await writeItems(c,batchId,'jp_lab',labItemsNew,false);
 // the alias revisions: the old card's latest record points at the Skill; its earlier revisions stay as they were
 const st:any[]=[...ws.statements,...wl.statements];const stamp=at(c);
 if(aliasOps.length){const lat=await latestFor(c,'jp_lab',aliasOps.map(x=>x.oldId));
  for(const a of aliasOps){const l=lat.get(a.oldId);if(!l)continue;const cur=oldCardsData(labRows,a.oldId);if(!cur)continue;
   const data={...cur,mergedInto:a.to};const hash=await sha256(canonicalJson(data));
   st.push(c.db.prepare("UPDATE ref_items SET state='superseded',updated_at=? WHERE kind='jp_lab' AND id=? AND state IN ('active','retired','alias')").bind(stamp,a.oldId));
   st.push(c.db.prepare("INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind('jp_lab',a.oldId,l.rev+1,hash,'alias',batchId,batchId,'','|alias|',JSON.stringify(data),stamp,stamp));
   results[a.oldId]='alias';}}
 // a Skill that is the same lab as another: its latest revision becomes an alias of that one (unchanged when it already is,
 // with the same content); its earlier revisions stay readable for the tasks that used them
 let skillAliased=0;
 if(skillAliasOps.length){const lat=await latestFor(c,'jp_lab',skillAliasOps.map(x=>x.id));
  for(const a of skillAliasOps){const l=lat.get(a.id);const hash=await sha256(canonicalJson(a.data));
   if(l&&l.state==='alias'&&l.hash===hash){results[a.id]='unchanged';continue;}
   if(l)st.push(c.db.prepare("UPDATE ref_items SET state='superseded',updated_at=? WHERE kind='jp_lab' AND id=? AND state IN ('active','retired','alias')").bind(stamp,a.id));
   st.push(c.db.prepare("INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind('jp_lab',a.id,(l?.rev??0)+1,hash,'alias',batchId,batchId,'','|alias|',JSON.stringify(a.data),stamp,stamp));
   results[a.id]='alias';skillAliased++;}}
 // one chunk is written together (≤ 50 statements a D1 batch; a 100-row chunk makes about 20)
 for(let i=0;i<st.length;i+=50)await c.db.batch(st.slice(i,i+50));
 // results by Skill ID (a school record is reported under its university Skill), and by id for directories and aliases
 const skillOfSchool=new Map(docs.filter(x=>x.doc?.category==='university').map(x=>[x.doc!.schoolCode,x.doc!.id]));
 for(const [id,v] of Object.entries(ws.results))results[skillOfSchool.get(id)??id]=v;
 Object.assign(results,wl.results);
 return{rows:p.rows.length,added:ws.added+wl.added,modified:ws.modified+wl.modified,unchanged:ws.unchanged+wl.unchanged+skillAliasOps.length-skillAliased,restored:ws.restored+wl.restored,aliased:aliasOps.length+skillAliased,results,problems};
}
const oldCardsData=(rows:any[],id:string)=>{const r=rows.find(x=>x.id===id);return r?JSON.parse(r.data) as LabWithSkill:null;};
async function finishBatch(c:Ctx,batchId:string,body:unknown){
 mustOperate(c);
 const p=parse(z.object({complete:z.array(z.enum(REF_KINDS)).max(3).default([]),partial:z.boolean().default(false)}).strict(),body??{});
 const b=await batchRow(c,batchId);if(b.state!=='open')uFail('STATE_CONFLICT','这批资料已经完成。');
 const failed=Object.values(b.report.chunks??{}).filter(x=>x.state==='failed');
 if(failed.length)uFail('STATE_CONFLICT',`这批里还有 ${failed.length} 块没有导入成功（第 ${failed.map(x=>x.seq+1).join('、')} 块）；重新发送这些块后再完成。`);
 // 续五 (review): a chunked batch finishes when every chunk it announced has arrived, unless it says it is a partial one
 const done=Object.values(b.report.chunks??{}).filter(x=>x.state==='done');const of=Math.max(0,...done.map(x=>x.of));
 if(done.length&&done.length<of&&!p.partial)uFail('STATE_CONFLICT',`这批里还有 ${of-done.length} 块没有发送；发完再完成，或者按“部分批次”完成。`);
 // only a kind the batch says it sent completely retires what it did not see; a partial batch retires nothing
 const sent=new Set(Object.keys(b.report.parts).flatMap(k=>k==='skills'?['jp_school','jp_lab']:[KIND_OF[k as Part]]));const retired:Record<string,number>={};
 for(const k of p.complete){if(!sent.has(k)||p.partial){retired[k]=0;continue;}
  // a base-package batch (no Skills in it) does not retire the Skills' records (review): they come from another package
  const skillSafe=!b.report.parts.skills?" AND facets NOT LIKE '%|skill|%'":'';
  const r=await c.db.prepare(`UPDATE ref_items SET state='retired',updated_at=? WHERE kind=? AND state='active' AND seen_batch<>?${skillSafe}`).bind(at(c),k,batchId).run();retired[k]=Number(r.meta?.changes??0);}
 const report:BatchReport={...b.report,retired,counts:await counts(c),...(p.partial?{partial:true}:{})};
 await c.db.prepare("UPDATE ref_batches SET state='finished',finished_at=?,report=? WHERE id=?").bind(at(c),JSON.stringify(report),batchId).run();
 return{batch:{...(await batchRow(c,batchId))}};
}

// ——— views ———————————————————————————————————————————————————————————————————
async function stats(c:Ctx){
 await ensureRosterReference(c.db);
 const k=await counts(c);
 const last=await c.db.prepare("SELECT * FROM ref_batches WHERE state='finished' ORDER BY finished_at DESC,rowid DESC LIMIT 1").first<any>();
 // One compact projection feeds every facet and school/lab relationship count.
 const facetRows=(await c.db.prepare("SELECT kind,id,facets FROM ref_items WHERE state='active'").all<{kind:string;id:string;facets:string}>()).results??[];
 const facet=(kind:RefKind,re:RegExp)=>{const m:Record<string,number>={};
  for(const r of facetRows)if(r.kind===kind)for(const f of String(r.facets).split('|')){const x=f.match(re);if(x)m[x[1]]=(m[x[1]]??0)+1;}return m;};
 const lastRep=last?JSON.parse(last.report):null;
 const labKinds=await facet('jp_lab',/^lkind:(\w+)$/);
 const schoolSkills=await facet('jp_school',/^(skill|labs|nolabs)$/);
 const labSchools=new Set(facetRows.filter(r=>r.kind==='jp_lab'&&r.facets.includes('|lkind:lab|')&&r.facets.includes('|skill|')).map(r=>r.facets.match(/\|school:([^|]+)\|/)?.[1]).filter(Boolean));
 const schoolsWithLabs=facetRows.filter(r=>r.kind==='jp_school'&&r.facets.includes('|skill|')&&labSchools.has(r.id)).length;
 schoolSkills.labs=schoolsWithLabs;
 schoolSkills.nolabs=(schoolSkills.skill??0)-schoolsWithLabs;
 const labSkills=facetRows.filter(r=>r.kind==='jp_lab'&&r.facets.includes('|lkind:lab|')&&r.facets.includes('|skill|')).length;
 return{counts:k,prefectures:await facet('jp_school',/^pref:(\d\d)$/),ownership:await facet('jp_school',/^own:(\w+)$/),legacy:(await facet('jp_school',/^(legacy)$/)).legacy??0,sites:(await facet('jp_school',/^(site|http|nosource)$/)),
  labKinds,labEvidence:await facet('jp_lab',/^ev:([\w-]+)$/),schoolSkills,sourceCategories:await facet('jp_source',/^cat:([\w-]+)$/),
  catalogSkillCounts:{school:schoolSkills.skill??0,lab:labSkills,directory:labKinds.directory??0},
  batch:last?{id:last.id,label:last.label,finishedAt:last.finished_at,coverage:lastRep.coverage??null,rules:lastRep.rules??[]}:null,
  // the latest batch that brought Skills in (its label and date), for the line under the search
  skillBatch:await (async()=>{const r=await c.db.prepare("SELECT id,label,finished_at,digest FROM ref_batches WHERE state='finished' AND report LIKE '%\"skills\":{%' ORDER BY finished_at DESC,rowid DESC LIMIT 1").first<any>();return r?{id:r.id,label:r.label,finishedAt:r.finished_at,digest:r.digest}:null;})(),
  canImport:isOperator(c),...facultySummary(await facultyInDatabase(c))};
}
const READ_KINDS=[...REF_KINDS,'jp_faculty'] as const;
const searchInput=z.object({kind:z.enum(READ_KINDS).default('jp_school'),q:s(100).default(''),pref:z.string().regex(/^\d{2}$/).optional(),own:z.enum(OWNERSHIPS).optional(),cat:s(40).optional(),lkind:s(20).optional(),school:s(20).optional(),
 ev:z.enum(EVIDENCE).optional(),has:z.enum(['labs','nolabs','skill']).optional(),
 cluster:z.enum(FACULTY_CLUSTERS).optional(),facultyEvidence:z.enum(FACULTY_EVIDENCE).optional(),
 limit:z.coerce.number().int().min(1).max(50).default(20),offset:z.coerce.number().int().min(0).max(20000).default(0)}).strict();
const esc=(t:string)=>t.replace(/[\\%_]/g,m=>'\\'+m);
/** A visible, current school identity even when a filtered catalogue has no matching rows. */
async function searchSchoolContext(c:Ctx,selected:string|undefined,resolved:readonly string[]){
 const code=selected||(resolved.length===1?resolved[0]:null);if(!code)return null;
 const row=await c.db.prepare("SELECT id,state,data FROM ref_items WHERE kind='jp_school' AND id=? ORDER BY rev DESC LIMIT 1").bind(code).first<{id:string;state:string;data:string}>();
 if(!row||row.state!=='active')return null;
 const data=JSON.parse(row.data) as SchoolData;
 return{code:row.id,name:data.name,siteUrl:data.site?.url??null,origin:selected?'filter' as const:'query' as const};
}
export async function referenceSearch(c:Ctx,q:URLSearchParams){
 const p=parse(searchInput,Object.fromEntries(q),'查询条件不对。');
 await ensureRosterReference(c.db);
 const resolved=p.kind==='jp_source'?{schoolCodes:[],remainder:p.q}:resolveUniversityQuery(p.q);
 if(p.kind==='jp_faculty'){
  if(p.pref||p.own||p.cat||p.lkind||p.ev||p.has)uFail('VALIDATION_FAILED','查询条件不对。');
  return{...facultySearch(p,await facultyInDatabase(c,p.school)),schoolContext:await searchSchoolContext(c,p.school,resolved.schoolCodes)};
 }
 if(p.cluster||p.facultyEvidence)uFail('VALIDATION_FAILED','查询条件不对。');
 const where=["kind=?","state='active'"],vals:unknown[]=[p.kind];
 if(resolved.schoolCodes.length){
  where.push(`${p.kind==='jp_school'?'id':"json_extract(data,'$.schoolCode')"} IN (SELECT value FROM json_each(?))`);
  vals.push(JSON.stringify(resolved.schoolCodes));
 }
 const topic=p.kind==='jp_source'?researchTopicQuery(''):researchTopicQuery(resolved.remainder);
 const textWhere:string[]=[],textVals:string[]=[];
 for(const group of topic.groups){textWhere.push('('+group.forms.map(()=>"search LIKE ? ESCAPE '\\'").join(' OR ')+')');textVals.push(...group.forms.map(form=>'%'+esc(form)+'%'));}
 for(const w of normSearch(p.kind==='jp_source'?resolved.remainder:topic.remainder).split(' ').filter(Boolean).slice(0,6)){
  const forms=p.kind==='jp_source'?[w]:academicTermForms(w);
  textWhere.push('('+forms.map(()=>"search LIKE ? ESCAPE '\\'").join(' OR ')+')');textVals.push(...forms.map(form=>'%'+esc(form)+'%'));
 }
 const partial=p.kind==='jp_source'||resolved.schoolCodes.length?[]:partialUniversityCodes(p.q);
 if(textWhere.length){
  const partialWhere=partial.length?` OR ${p.kind==='jp_school'?'id':"json_extract(data,'$.schoolCode')"} IN (SELECT value FROM json_each(?))`:'';
  where.push('('+textWhere.join(' AND ')+partialWhere+')');vals.push(...textVals,...(partial.length?[JSON.stringify(partial)]:[]));
 }
 const f=(x:string)=>{where.push("facets LIKE ? ESCAPE '\\'");vals.push('%|'+esc(x)+'|%');};
 if(p.pref)f('pref:'+p.pref);if(p.own)f('own:'+p.own);if(p.cat)f('cat:'+p.cat);if(p.lkind)f('lkind:'+p.lkind);
 if(p.school){if(p.kind==='jp_school'){where.push('id=?');vals.push(p.school);}else f('school:'+p.school);}if(p.ev)f('ev:'+p.ev);
 if(p.kind==='jp_school'&&(p.has==='labs'||p.has==='nolabs')){
  f('skill');
  where.push(`${p.has==='nolabs'?'NOT ':''}EXISTS (SELECT 1 FROM ref_items lab
   WHERE lab.kind='jp_lab' AND lab.state='active' AND lab.facets LIKE '%|lkind:lab|%' AND lab.facets LIKE '%|skill|%'
    AND lab.facets LIKE '%|school:'||ref_items.id||'|%')`);
 }else if(p.has)f(p.has);
 const total=Number((await c.db.prepare(`SELECT COUNT(*) n FROM ref_items WHERE ${where.join(' AND ')}`).bind(...vals).first<any>())?.n??0);
 // an exact name, code or Skill ID comes first (whatever page it would fall on), then by id
 const exact=normSearch(p.q);
 const order=exact?`CASE WHEN lower(id)=? OR json_extract(data,'$.name')=? OR json_extract(data,'$.skill.id')=? THEN 0 ELSE 1 END, id`:'id';
 const rows=(await c.db.prepare(`SELECT * FROM ref_items WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...vals,...(exact?[exact,p.q.trim(),exact]:[]),p.limit,p.offset).all<any>()).results??[];
 return{searchMode:topic.mode,expandedTerms:topic.expandedTerms,kind:p.kind,total,offset:p.offset,limit:p.limit,items:await listItemViews(c,rows.map(rowOf)),schoolContext:await searchSchoolContext(c,p.school,resolved.schoolCodes)};
}
/** Page enrichment uses at most three reads, independent of page size. Single-item views retain full history. */
async function listItemViews(c:Ctx,rows:RefRow[]){
 if(!rows.length)return [];
 const schools=new Map<string,any>();
 const schoolIds=[...new Set(rows.flatMap(r=>r.kind==='jp_school'?(r.data.successor?[r.data.successor.code]:[]):r.data.schoolCode?[r.data.schoolCode]:[]))];
 if(schoolIds.length){
  const result=(await c.db.prepare(`SELECT id,data FROM ref_items r WHERE kind='jp_school' AND id IN(SELECT value FROM json_each(?))
   AND rev=(SELECT MAX(rev) FROM ref_items x WHERE x.kind=r.kind AND x.id=r.id)`).bind(JSON.stringify(schoolIds)).all<any>()).results??[];
  for(const r of result)schools.set(r.id,JSON.parse(r.data));
 }
 if(rows[0].kind!=='jp_school'&&rows[0].kind!=='jp_lab')return rows.map(r=>({kind:r.kind,id:r.id,rev:r.rev,state:r.state,updatedAt:r.updatedAt,data:r.data}));
 if(rows[0].kind==='jp_school'){
  const summary=(await c.db.prepare(`SELECT json_extract(data,'$.schoolCode') school,
   SUM(facets LIKE '%|lkind:lab|%') labs,SUM(facets LIKE '%|lkind:directory|%') dirs FROM ref_items
   WHERE kind='jp_lab' AND state='active' GROUP BY json_extract(data,'$.schoolCode')`).all<any>()).results??[];
  const counts=new Map(summary.map(x=>[x.school,x]));
  const facultyCounts=new Map(facultySummary(await facultyInDatabase(c)).facultySchools.map(x=>[x.code,x.count]));
  return rows.map(r=>{const n=counts.get(r.id),succ=schools.get(r.data.successor?.code),labs=Number(n?.labs??0),dirs=Number(n?.dirs??0);
   return {kind:r.kind,id:r.id,rev:r.rev,state:r.state,updatedAt:r.updatedAt,data:r.data,
    successor:succ?{code:r.data.successor.code,name:succ.name,site:succ.site}:null,labs:labs+dirs,labCount:labs,directoryCount:dirs,facultyCount:facultyCounts.get(r.id)??0};});
 }
 const directoryKeys=rows.filter(r=>r.data.cardKind==='directory').map(r=>String(r.facets??'').match(/dirurl:(\w+)/)?.[1]??'none');
 const peers=(await c.db.prepare(`SELECT id,facets,json_extract(data,'$.schoolCode') school,json_extract(data,'$.name') name,
  json_extract(data,'$.field') field,json_extract(data,'$.evidence') ev FROM ref_items WHERE kind='jp_lab' AND state='active'
  AND (json_extract(data,'$.schoolCode') IN(SELECT value FROM json_each(?)) OR EXISTS(SELECT 1 FROM json_each(?) d WHERE facets LIKE '%|dirurl:'||d.value||'|%')) ORDER BY id`).bind(JSON.stringify(schoolIds),JSON.stringify(directoryKeys)).all<any>()).results??[];
 return rows.map(r=>{const d=r.data,sch=schools.get(d.schoolCode);
  const same=d.cardKind==='lab'&&d.schoolCode?peers.filter(x=>x.id!==r.id&&x.school===d.schoolCode&&x.name===d.name).slice(0,6).map(x=>({id:x.id,field:x.field??'',evidence:x.ev??null})):[];
  const dir=String(r.facets??'').match(/dirurl:(\w+)/)?.[1]??'none';
  return {kind:r.kind,id:r.id,rev:r.rev,state:r.state,updatedAt:r.updatedAt,data:r.data,
   school:sch?{code:d.schoolCode,name:sch.name,prefecture:sch.prefecture,site:sch.site,successor:sch.successor}:null,
   sameName:same,labsInDirectory:d.cardKind==='directory'?peers.filter(x=>x.facets.includes('|lkind:lab|')&&x.facets.includes('|dirurl:'+dir+'|')).length:null};
 });
}
export async function itemView(c:Ctx,r:RefRow){
 const base={kind:r.kind,id:r.id,rev:r.rev,state:r.state,updatedAt:r.updatedAt,data:r.data};
 if(r.kind==='jp_faculty')return{...base,discovery:facultyDiscovery(r.data)};
 if(r.kind==='jp_school'){const d=r.data as SchoolWithSkill;
  // a merged school: the successor's record, so the page can send the applicant there
  const succ=d.successor?await refCurrent(c,'jp_school',d.successor.code):null;
  const n=async(kind:string)=>Number((await c.db.prepare("SELECT COUNT(*) n FROM ref_items WHERE kind='jp_lab' AND state='active' AND facets LIKE ? AND facets LIKE ?").bind('%|school:'+r.id+'|%','%|lkind:'+kind+'|%').first<any>())?.n??0);
  const labs=await n('lab'),dirs=await n('directory');
  return{...base,successor:succ?{code:succ.id,name:(succ.data as SchoolData).name,site:(succ.data as SchoolData).site}:null,labs:labs+dirs,labCount:labs,directoryCount:dirs,facultyCount:facultySummary(await facultyInDatabase(c,r.id)).facultySchools.find(x=>x.code===r.id)?.count??0};}
 if(r.kind==='jp_lab'){const d=r.data as LabWithSkill;const sch=d.schoolCode?await refCurrent(c,'jp_school',d.schoolCode):null;
  // labs of the same school with the same name (different departments, or not yet checked to be one): told apart by department
  const same=d.cardKind==='lab'&&d.schoolCode?((await c.db.prepare("SELECT id,json_extract(data,'$.field') field,json_extract(data,'$.evidence') ev FROM ref_items WHERE kind='jp_lab' AND state='active' AND id<>? AND facets LIKE ? AND json_extract(data,'$.name')=? LIMIT 6").bind(r.id,'%|school:'+d.schoolCode+'|%',d.name).all<any>()).results??[]).map((x:any)=>({id:x.id,field:x.field??'',evidence:x.ev??null})):[];
  const inDir=d.cardKind==='directory'?Number((await c.db.prepare("SELECT COUNT(*) n FROM ref_items WHERE kind='jp_lab' AND state='active' AND facets LIKE ? AND facets LIKE '%|lkind:lab|%'").bind('%|dirurl:'+(String(r.facets??'').match(/dirurl:(\w+)/)?.[1]??'none')+'|%').first<any>())?.n??0):null;
  return{...base,school:sch?{code:sch.id,name:(sch.data as SchoolData).name,prefecture:(sch.data as SchoolData).prefecture,site:(sch.data as SchoolData).site,successor:(sch.data as SchoolData).successor}:null,sameName:same,labsInDirectory:inDir};}
 return base;
}
async function oneItem(c:Ctx,kind:string,id:string,q:URLSearchParams){
 if(!(READ_KINDS as readonly string[]).includes(kind))uFail('NOT_FOUND','没有这一类资料。');
 await ensureRosterReference(c.db);
 const rev=q.get('rev');
 if(kind==='jp_faculty'&&rev!==null&&!/^\d{1,6}$/.test(rev))uFail('VALIDATION_FAILED','查询条件不对。');
 const r=rev&&/^\d{1,6}$/.test(rev)?await refRevision(c,kind as RefReadKind,id,Number(rev)):await refCurrent(c,kind as RefReadKind,id);
 if(!r)uFail('NOT_FOUND','资料库里没有这一条。');
 const retained=kind==='jp_faculty'?facultyRevisions(id):[];
 if(retained.length)return{item:await itemView(c,r),mergedInto:null,revisions:retained};
 // a card mapped to a Skill: say where it went (its older revisions stay readable with ?rev=)
 const mergedInto=r.state==='alias'?String(r.data?.mergedInto??''):null;
 const revs=(await c.db.prepare("SELECT rev,state,batch_id,updated_at FROM ref_items WHERE kind=? AND id=? ORDER BY rev").bind(kind,id).all<any>()).results??[];
 return{item:await itemView(c,r),mergedInto,revisions:revs.map((x:any)=>({rev:Number(x.rev),state:x.state,batch:x.batch_id,updatedAt:x.updated_at}))};
}
async function batches(c:Ctx){
 const rows=(await c.db.prepare("SELECT * FROM ref_batches ORDER BY started_at DESC LIMIT 20").all<any>()).results??[];
 // the list keeps each chunk's counts; the per-record results are in one batch's own view
 return{batches:rows.map((r:any)=>{const rep=JSON.parse(r.report) as BatchReport;const chunks=rep.chunks?Object.values(rep.chunks).map(({results:_r,problems,...x})=>({...x,problems:problems.length})):undefined;
  return{id:r.id,label:r.label,digest:r.digest,operator:r.operator===c.account?'you':'operator',state:r.state,startedAt:r.started_at,finishedAt:r.finished_at,report:{...rep,chunks}};})};
}
async function oneBatch(c:Ctx,id:string){
 mustOperate(c);const b=await batchRow(c,id);return{batch:{...b,operator:b.operator===c.account?'you':'operator'}};
}
/** The records one batch confirmed (added, changed, unchanged or mapped), with revision and hash: a list another site can
 *  sync from without reading the package again. */
async function manifest(c:Ctx,id:string){
 mustOperate(c);const b=await batchRow(c,id);
 const rows=(await c.db.prepare("SELECT kind,id,rev,hash,state FROM ref_items r WHERE (batch_id=? OR seen_batch=?) AND rev=(SELECT MAX(rev) FROM ref_items x WHERE x.kind=r.kind AND x.id=r.id) ORDER BY kind,id").bind(id,id).all<any>()).results??[];
 return{batch:{id:b.id,label:b.label,digest:b.digest,state:b.state,finishedAt:b.finishedAt},records:rows.map((r:any)=>({kind:r.kind,id:r.id,rev:Number(r.rev),hash:r.hash,state:r.state})),count:rows.length};
}

addRoutes([
 {method:'GET',path:'/ref/stats',handler:c=>stats(c)},
 {method:'GET',path:'/ref/search',handler:(c,r)=>referenceSearch(c,r.query)},
 {method:'GET',path:'/ref/items/:kind/:id',handler:(c,r)=>oneItem(c,r.params.kind,r.params.id,r.query)},
 {method:'GET',path:'/ref/imports',handler:c=>batches(c)},
 {method:'POST',path:'/ref/imports',handler:(c,r)=>openBatch(c,r.body)},
 {method:'GET',path:'/ref/imports/:id',handler:(c,r)=>oneBatch(c,r.params.id)},
 {method:'GET',path:'/ref/imports/:id/manifest',handler:(c,r)=>manifest(c,r.params.id)},
 {method:'POST',path:'/ref/imports/:id/finish',handler:(c,r)=>finishBatch(c,r.params.id,r.body)},
 {method:'POST',path:'/ref/imports/:id/:part',handler:(c,r)=>sendPart(c,r.params.id,r.params.part,r.body)},
]);
export {PREFECTURES};
