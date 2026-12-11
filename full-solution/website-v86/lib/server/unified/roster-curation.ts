import {z} from 'zod';
import {addRoutes,parse,Raw} from './api';
import {at,commit,sha256,uid,type Ctx} from './db';
import {uFail} from '../../unified/errors';
import {canonicalJson} from '../../unified/ref-library';
import {labSearch,labFacets,type LabWithSkill} from '../../unified/ref-skills';
import type {RosterScope} from '../../unified/ref-coverage';
import {rosterInputSchema,rosterName,rosterCsv,type RosterInput,type CurationCandidate,type CurationLine,type CurationPreview,type CurationBatch} from '../../unified/roster-curation';
import {facultySearch,facultyFromRoster} from './faculty-pilot';
import {isOperator} from './reflib';
import {ensureRosterReference,labFromRoster,rosterScopes} from './ref-roster';

export const curationTag='poju-roster-curation-v1';
const operate=(c:Ctx)=>{if(c.demo||!isOperator(c))uFail('FORBIDDEN','只有运维账户可以操作目录导入。');};
const quiet={sql:"NOT EXISTS(SELECT 1 FROM ref_batches WHERE state='open') AND NOT EXISTS(SELECT 1 FROM ref_catalog_imports WHERE state IN ('open','ready'))",vals:[]};
// Pin the school in full and the exact identity fields used by matching. Aggregating whole biographies for large
// schools exceeds D1's2MB scalar limit (the current largest school already contains2.5MB of reference text).
const currentRows=`SELECT kind,id,rev,hash,state,CASE WHEN kind='jp_school' THEN data ELSE json_object(
 'name',json_extract(data,'$.name'),'title',json_extract(data,'$.title'),'affiliations',json_extract(data,'$.affiliations'),
 'field',json_extract(data,'$.field'),'profileUrl',json_extract(data,'$.profileUrl'),'url',json_extract(data,'$.url')) END data,facets
 FROM ref_items WHERE (kind='jp_school' AND id=?) OR
 (kind IN ('jp_lab','jp_faculty') AND json_extract(data,'$.schoolCode')=?) ORDER BY kind,id,rev`;
const snapshotSql=`SELECT COALESCE(json_group_array(json_array(kind,id,rev,hash,state,data,facets)),'[]') snapshot FROM (${currentRows})`;
const scopeSnapshotSql=`SELECT COALESCE(json_group_array(json_array(id,state,digest,finished_at,sequence)),'[]') snapshot FROM
 (SELECT id,state,digest,finished_at,COALESCE(json_extract(report,'$.sequence'),0) sequence FROM ref_batches WHERE json_extract(report,'$.format')=? AND json_extract(report,'$.curation.scope.schoolCode')=? ORDER BY sequence,id)`;
const profileKey=(value:string)=>{try{const u=new URL(value);u.hash='';return u.hostname.toLowerCase()+u.pathname.replace(/\/$/,'')+u.search;}catch{return value;}};
const candidate=(row:{id:string;rev:number;data:any}):CurationCandidate=>({id:row.id,rev:row.rev,name:row.data.name,
 unit:(row.data.affiliations??[row.data.field??'']).join(' / '),role:row.data.title??'',url:row.data.profileUrl??row.data.url??''});
type Stored={scope:RosterScope;lines:CurationLine[];added:string[];hash:string;statement:string;input:RosterInput;schoolName:string};
function stored(row:{report:string}):Stored|null{try{const report=JSON.parse(row.report);return report.format===curationTag?report.curation:null;}catch{return null;}}
export async function curationScopes(c:Ctx,opts:{schoolCode?:string;summary?:boolean}={}):Promise<RosterScope[]>{
 const projection=opts.summary?"json_remove(json_extract(b.report,'$.curation.scope'),'$.entries')":"json_extract(b.report,'$.curation.scope')";
 const {results}=await c.db.prepare(`SELECT ${projection} scope FROM ref_batches b WHERE b.state='finished' AND json_extract(b.report,'$.format')=?
  ${opts.schoolCode?"AND json_extract(b.report,'$.curation.scope.schoolCode')=?":''}
  AND NOT EXISTS(SELECT 1 FROM ref_batches n WHERE n.state='finished' AND json_extract(n.report,'$.format')=?
   AND json_extract(n.report,'$.curation.scope.id')=json_extract(b.report,'$.curation.scope.id')
   AND (COALESCE(json_extract(n.report,'$.sequence'),0)>COALESCE(json_extract(b.report,'$.sequence'),0)
    OR (COALESCE(json_extract(n.report,'$.sequence'),0)=COALESCE(json_extract(b.report,'$.sequence'),0) AND n.id>b.id)))
  ORDER BY b.id`).bind(curationTag,...(opts.schoolCode?[opts.schoolCode]:[]),curationTag).all<{scope:string}>();
 return results.map(row=>{const scope=JSON.parse(row.scope);return {...scope,entries:scope.entries??[]};});
}
const batchView=(row:any):CurationBatch=>{const data=stored(row)!;return{id:row.id,state:row.state,at:row.finished_at,schoolCode:data.scope.schoolCode,
 schoolName:data.schoolName,unit:data.scope.unit,kind:data.scope.kind,source:data.scope.source,listed:data.lines.length,added:data.added.length,
 linked:data.lines.filter(x=>x.status==='link').length,skipped:data.lines.filter(x=>x.status==='skip').length};};
async function batches(c:Ctx){operate(c);const {results}=await c.db.prepare(`SELECT id,state,finished_at at,
 json_extract(report,'$.curation.scope.schoolCode') schoolCode,json_extract(report,'$.curation.schoolName') schoolName,
 json_extract(report,'$.curation.scope.unit') unit,json_extract(report,'$.curation.scope.kind') kind,json_extract(report,'$.curation.scope.source') source,
 json_array_length(report,'$.curation.lines') listed,json_array_length(report,'$.curation.added') added,
 (SELECT COUNT(*) FROM json_each(report,'$.curation.lines') WHERE json_extract(value,'$.status')='link') linked,
 (SELECT COUNT(*) FROM json_each(report,'$.curation.lines') WHERE json_extract(value,'$.status')='skip') skipped
 FROM ref_batches WHERE json_extract(report,'$.format')=? ORDER BY finished_at DESC,rowid DESC LIMIT 100`).bind(curationTag).all<any>();
 return {batches:results.map(row=>({...row,source:JSON.parse(row.source)})) as CurationBatch[]};}

async function preview(c:Ctx,body:unknown){
 operate(c);const input=parse(rosterInputSchema,body,'官方名单字段不完整，请核对学校、来源和名单。');
 const day=input.source.checkedOn,valid=new Date(day+'T00:00:00Z');
 if(!Number.isFinite(valid.getTime())||valid.toISOString().slice(0,10)!==day||day>at(c).slice(0,10))uFail('VALIDATION_FAILED','核对日期须为已经发生的有效日期。');
 if(new Set(input.rows.map(row=>row.key)).size!==input.rows.length||input.expected!==null&&input.expected<input.rows.length)
  uFail('VALIDATION_FAILED','名单行号须唯一，范围总数不能少于名单行数。');
 if(new TextEncoder().encode(JSON.stringify(input)).length>650000)uFail('INVALID_FILE','名单文件无法读取，请使用模板列名并检查行数、引号和文件大小。');
 await ensureRosterReference(c.db);
 const [snapshot,scopeSnapshot,priorRow]=await Promise.all([
  c.db.prepare(snapshotSql).bind(input.schoolCode,input.schoolCode).first<{snapshot:string}>(),
  c.db.prepare(scopeSnapshotSql).bind(curationTag,input.schoolCode).first<{snapshot:string}>(),
  c.db.prepare("SELECT report FROM ref_batches WHERE state='finished' AND json_extract(report,'$.format')=? AND json_extract(report,'$.curation.scope.schoolCode')=? AND json_extract(report,'$.curation.scope.kind')=? AND json_extract(report,'$.curation.scope.unit')=? AND json_extract(report,'$.curation.scope.source.url')=? ORDER BY COALESCE(json_extract(report,'$.sequence'),0) DESC,id DESC LIMIT 1")
   .bind(curationTag,input.schoolCode,input.kind,input.unit,input.source.url).first<{report:string}>()]);
 const rows:any[]=JSON.parse(snapshot!.snapshot).map(([kind,id,rev,hash,state,data,facets]:unknown[])=>({kind,id,rev,hash,state,data,facets}));
 const schoolRow=rows.find(row=>row.kind==='jp_school'&&row.state==='active'),school=schoolRow&&JSON.parse(schoolRow.data);
 if(!school||school.successor)uFail('NOT_FOUND','这所学校当前不能接收新的官方名单。');
 const site=school.site?.url;if(!site)uFail('VALIDATION_FAILED','这所学校还没有可核对的官网入口。');
 const domain=new URL(site).hostname.toLowerCase().replace(/^www\./,'');const host=new URL(input.source.url).hostname.toLowerCase();
 const knownOfficial=rosterScopes.some(scope=>scope.schoolCode===input.schoolCode&&scope.source.url===input.source.url);
 if(host!==domain&&!host.endsWith('.'+domain)&&!knownOfficial)uFail('VALIDATION_FAILED','名单来源须属于所选学校的官网。研究平台可作为个人档案链接。');
 const live=rows.filter(row=>row.state==='active'&&(input.kind==='faculty'?row.kind==='jp_faculty':row.kind==='jp_lab'&&row.facets.includes('|lkind:lab|')))
  .map(row=>candidate({...row,data:JSON.parse(row.data)}));
 const all=input.kind==='faculty'?facultySearch({q:'',school:input.schoolCode,limit:100000,offset:0}).items.map(candidate):live;
 const candidates=[...new Map([...live,...all].map(row=>[row.id,row])).values()];
 const byName=new Map<string,number>();for(const row of input.rows)byName.set(rosterName(row.name),(byName.get(rosterName(row.name))??0)+1);
 const lines:CurationLine[]=[];
 for(const row of input.rows){
  const profile=row.url&&profileKey(row.url)!==profileKey(input.source.url)?profileKey(row.url):null;
  const matches=candidates.filter(item=>rosterName(item.name)===rosterName(row.name)||profile&&profileKey(item.url)===profile);
  const line:CurationLine={key:row.key,name:row.name,status:'resolve',refId:null,reason:'ambiguous',candidates:matches.slice(0,20)};
  if(row.decision==='skip'){line.status='skip';line.reason='skipped';}
  else if(row.decision==='link'){
   const exact=matches.find(item=>item.id===row.refId);if(exact){line.status='link';line.refId=exact.id;line.reason='chosen';}
  }else if((byName.get(rosterName(row.name))??0)>1&&!(row.decision==='add'&&profile&&row.reason.length>=10&&input.rows
   .filter(other=>other.key!==row.key&&rosterName(other.name)===rosterName(row.name)).every(other=>other.url&&profileKey(other.url)!==profile&&profileKey(other.url)!==profileKey(input.source.url)))){line.reason='duplicate';}
  else if(input.kind==='faculty'&&!row.role){line.reason='role';}
  else{
   const exact=profile?matches.filter(item=>profileKey(item.url)===profile&&rosterName(item.name)===rosterName(row.name)):[];
   if(row.decision==='auto'&&exact.length===1){line.status='link';line.refId=exact[0].id;line.reason='profile';}
   else if(!matches.length||row.decision==='add'&&profile&&row.reason.length>=10&&matches.every(item=>profileKey(item.url)!==profile)){
    const id=`jp-${input.kind}-${input.schoolCode.toLowerCase()}-${(await sha256(canonicalJson([rosterName(row.name),profile??'']))).slice(0,20)}`;
    if(rows.some(item=>item.id===id))line.reason='collision';else{line.status='add';line.refId=id;line.reason='new';}
   }else if(row.decision==='add')line.reason='evidence';
  }
  lines.push(line);
 }
 // The same live identity cannot inflate a list's coverage through repeated role/affiliation rows.
 const ids=new Set<string>();for(const line of lines){if(line.refId&&ids.has(line.refId)){line.status='resolve';line.reason='duplicate';line.refId=null;}else if(line.refId)ids.add(line.refId);}
 const scopeId='curated-'+(await sha256(canonicalJson([input.schoolCode,input.kind,input.unit,input.source.url]))).slice(0,32);
 const prior=(priorRow&&stored(priorRow)?.scope)||rosterScopes.find(scope=>scope.id===scopeId||scope.schoolCode===input.schoolCode&&scope.kind===input.kind&&scope.unit===input.unit&&scope.source.url===input.source.url);
 const present=new Set(lines.flatMap(line=>line.refId?[line.refId]:[]));
 const counts={listed:lines.length,add:lines.filter(x=>x.status==='add').length,link:lines.filter(x=>x.status==='link').length,
  skip:lines.filter(x=>x.status==='skip').length,resolve:lines.filter(x=>x.status==='resolve').length,available:present.size,missing:input.expected===null?null:Math.max(0,input.expected-present.size)};
 const hash=await sha256(canonicalJson({input,school:schoolRow,snapshot:snapshot?.snapshot,lines,prior}));
 const inputHash=await sha256(canonicalJson(input));
 const existing=await c.db.prepare("SELECT id,state FROM ref_batches WHERE json_extract(report,'$.format')=? AND json_extract(report,'$.inputHash')=? LIMIT 1").bind(curationTag,inputHash).first<{id:string;state:string}>();
 const result:CurationPreview={input,school:{code:input.schoolCode,name:school.name,site},hash,lines,counts,
  absent:candidates.filter(item=>item.unit.includes(input.unit)&&!present.has(item.id)).slice(0,100),
  priorScope:prior?{id:prior.id,checkedOn:prior.source.checkedOn,listed:prior.entries.length}:null,existingBatch:existing??null};
 const sequence=JSON.parse(scopeSnapshot!.snapshot).reduce((n:number,row:unknown[])=>Math.max(n,Number(row[4])||0),0)+1;
 return {result,snapshot:snapshot!.snapshot,scopeSnapshot:scopeSnapshot!.snapshot,inputHash,sequence,scopeId:prior?.id??scopeId};
}

async function publish(c:Ctx,body:unknown,op:any){
 operate(c);const request=parse(z.object({input:rosterInputSchema,previewHash:z.string().regex(/^[a-f0-9]{64}$/),confirm:z.literal(true),statement:z.string().trim().min(10).max(1000)}).strict(),body);
 const {result,snapshot,scopeSnapshot,inputHash,sequence,scopeId}=await preview(c,request.input);
 if(result.hash!==request.previewHash)uFail('VERSION_CONFLICT','目录或名单已变化，请重新预览后确认。');
 if(result.counts.resolve)uFail('VALIDATION_FAILED','先处理所有需要核对的名单项，再确认入库。');
 if(result.existingBatch)uFail('STATE_CONFLICT','这份名单已经处理过，请在入库记录中查看原结果。');
 const id=uid(),stamp=at(c),kind=result.input.kind==='faculty'?'jp_faculty':'jp_lab';
 const scope:RosterScope={id:scopeId,schoolCode:result.input.schoolCode,schoolName:result.school.name,unit:result.input.unit,
  kind:result.input.kind,source:result.input.source,expected:result.input.expected,
  entries:result.input.rows.map((row,i)=>({name:row.name,role:row.role||undefined,unit:row.unit||undefined,url:row.url||undefined,
   refId:result.lines[i].refId,match:result.lines[i].status==='add'?'new':result.lines[i].status==='link'?'existing':'pending'}))};
 const added=await Promise.all(scope.entries.filter(entry=>result.lines.find(line=>line.refId===entry.refId)?.status==='add').map(async entry=>{
  const data=scope.kind==='faculty'?facultyFromRoster(scope,{...entry,refId:entry.refId!,role:entry.role!}):labFromRoster(scope,{...entry,refId:entry.refId!});
  if(scope.kind==='lab')(data as any).skill.sha256=await sha256(canonicalJson((data as any).skill));
  return {id:entry.refId!,hash:await sha256(canonicalJson(data)),data:JSON.stringify(data),search:scope.kind==='lab'?labSearch(data as LabWithSkill):'',
   facets:scope.kind==='lab'?labFacets(data as LabWithSkill):`|school:${scope.schoolCode}|skill|`};
 }));
 const data:Stored={scope,lines:result.lines.map(line=>({...line,candidates:line.candidates.filter(item=>item.id===line.refId)})),added:added.map(x=>x.id),hash:result.hash,statement:request.statement,input:request.input,schoolName:result.school.name};
 const report=JSON.stringify({format:curationTag,inputHash,sequence,curation:data,parts:{},retired:{},partial:true});
 if(new TextEncoder().encode(report).length>1750000)uFail('INVALID_FILE','名单文件无法读取，请使用模板列名并检查行数、引号和文件大小。');
 const view:CurationBatch={id,state:'finished',at:stamp,schoolCode:scope.schoolCode,schoolName:scope.schoolName,unit:scope.unit,kind:scope.kind,
  source:scope.source,listed:result.counts.listed,added:added.length,linked:result.counts.link,skipped:result.counts.skip};
 const extras=[(gate:string,vals:unknown[])=>c.db.prepare(`INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report) SELECT ?,?,?,?,'finished',?,?,? WHERE ${gate}`)
  .bind(id,scope.schoolName+' · '+scope.unit,result.hash,c.account,stamp,stamp,report,...vals)];
 for(let i=0;i<added.length;i+=30){const chunk=JSON.stringify(added.slice(i,i+30));extras.push((gate,vals)=>c.db.prepare(`INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at)
   SELECT ?,json_extract(value,'$.id'),1,json_extract(value,'$.hash'),'active',?,?,json_extract(value,'$.search'),json_extract(value,'$.facets'),json_extract(value,'$.data'),?,?
   FROM json_each(?) WHERE ${gate}`).bind(kind,id,id,stamp,stamp,chunk,...vals));}
 const saved=await commit(c,{op,guards:[quiet,{sql:`(${snapshotSql})=?`,vals:[scope.schoolCode,scope.schoolCode,snapshot]},
  {sql:`(${scopeSnapshotSql})=?`,vals:[curationTag,scope.schoolCode,scopeSnapshot]},
  {sql:"NOT EXISTS(SELECT 1 FROM ref_batches WHERE json_extract(report,'$.format')=? AND json_extract(report,'$.inputHash')=?)",vals:[curationTag,inputHash]}],extra:extras,
  audit:[{action:'roster.publish',kind:'ref_batch',id,meta:{hash:result.hash,schoolCode:scope.schoolCode,added:added.length}}]},()=>({batch:view}));
 return saved.replayed?saved.response:{batch:view};
}

async function one(c:Ctx,id:string){operate(c);const row=await c.db.prepare("SELECT * FROM ref_batches WHERE id=? AND json_extract(report,'$.format')=?").bind(id,curationTag).first<any>();if(!row)uFail('NOT_FOUND','没有这批官方名单。');return row;}
async function withdraw(c:Ctx,id:string,body:unknown,op:any){
 const row=await one(c,id);parse(z.object({confirm:z.literal(true)}).strict(),body);const data=stored(row)!;
 if(row.state!=='finished')uFail('STATE_CONFLICT','这批名单已经撤回。');
 const added=JSON.stringify(data.added),stamp=at(c),guard={sql:`NOT EXISTS(SELECT 1 FROM ref_items WHERE kind=? AND id IN(SELECT value FROM json_each(?)) AND (rev<>1 OR batch_id<>? OR state<>'active'))
 AND (SELECT COUNT(*) FROM ref_items WHERE kind=? AND id IN(SELECT value FROM json_each(?)))=?`,vals:[data.scope.kind==='faculty'?'jp_faculty':'jp_lab',added,id,data.scope.kind==='faculty'?'jp_faculty':'jp_lab',added,data.added.length]};
 const saved=await commit(c,{op,guards:[quiet,guard,{sql:"EXISTS(SELECT 1 FROM ref_batches WHERE id=? AND state='finished' AND report=?)",vals:[id,row.report]},
  {sql:"NOT EXISTS(SELECT 1 FROM ref_batches WHERE id<>? AND state='finished' AND json_extract(report,'$.format')=? AND EXISTS(SELECT 1 FROM json_each(report,'$.curation.scope.entries') WHERE json_extract(value,'$.refId') IN (SELECT value FROM json_each(?))))",vals:[id,curationTag,added]}],extra:[
  (gate,vals)=>c.db.prepare(`UPDATE ref_batches SET state='reverted',report=json_set(report,'$.withdrawnAt',?) WHERE id=? AND ${gate}`).bind(stamp,id,...vals),
  (gate,vals)=>c.db.prepare(`UPDATE ref_items SET state='retired',updated_at=? WHERE batch_id=? AND ${gate}`).bind(stamp,id,...vals)],
  audit:[{action:'roster.withdraw',kind:'ref_batch',id}]},()=>({batch:{...batchView(row),state:'reverted'}}));return saved.replayed?saved.response:{batch:{...batchView(row),state:'reverted'}};
}
addRoutes([
 {method:'GET',path:'/ref/rosters',handler:async c=>{operate(c);await ensureRosterReference(c.db);return {scopes:rosterScopes,...await batches(c)};}},
 {method:'POST',path:'/ref/rosters/preview',handler:async(c,r)=>(await preview(c,r.body)).result},
 {method:'POST',path:'/ref/rosters/publish',idempotency:'required',handler:(c,r)=>publish(c,r.body,r.op)},
 {method:'GET',path:'/ref/rosters/batches/:id',handler:async(c,r)=>{const row=await one(c,r.params.id);return {batch:batchView(row),input:stored(row)!.input,lines:stored(row)!.lines};}},
 {method:'GET',path:'/ref/rosters/batches/:id/export',handler:async(c,r)=>{const row=await one(c,r.params.id),data=stored(row)!;
  return new Raw(new Response(rosterCsv([['school_code','school_name','scope','kind','source_url','checked_on','name','role','unit','profile_url','status','reference_id'],
   ...data.input.rows.map((item,i)=>[data.scope.schoolCode,data.schoolName,data.scope.unit,data.scope.kind,data.scope.source.url,data.scope.source.checkedOn,item.name,item.role,item.unit,item.url,data.lines[i].status,data.lines[i].refId])]),
   {headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="poju-roster-${row.id}.csv"`}}));}},
 {method:'POST',path:'/ref/rosters/batches/:id/withdraw',idempotency:'required',handler:(c,r)=>withdraw(c,r.params.id,r.body,r.op)},
]);
