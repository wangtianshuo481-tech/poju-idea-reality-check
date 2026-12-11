import {z} from 'zod';
import {OWNERSHIPS,normSearch} from '../../unified/ref-library';
import type {CoverageDetail,CoveragePage,RosterScope,RosterScopeView,SchoolCoverageView} from '../../unified/ref-coverage';
import {uFail} from '../../unified/errors';
import {addRoutes,parse,Raw} from './api';
import type {Ctx} from './db';
import {facultyRecord,facultySummary} from './faculty-pilot';
import {facultyInDatabase,isOperator} from './reflib';
import {ensureRosterReference,getRosterRelease,revertRosterRelease,platformReleaseId,rosterIdentity,rosterScopes} from './ref-roster';
import {curationScopes} from './roster-curation';

async function scopeMap(c:Ctx,code?:string){const scopesBySchool=new Map<string,RosterScope[]>();
const combined=new Map(rosterScopes.map(scope=>[scope.id,scope]));for(const scope of await curationScopes(c,{schoolCode:code,summary:!code}))combined.set(scope.id,scope);
for(const scope of combined.values()){
 const current=scopesBySchool.get(scope.schoolCode);
 if(current)current.push(scope);else scopesBySchool.set(scope.schoolCode,[scope]);
}
return scopesBySchool;}
const identityBySchool=new Map(rosterIdentity.verified.map(row=>[row.code,row]));
const schoolCode=z.string().regex(/^F\d{12}$/);
const tableQuery=z.object({q:z.string().trim().max(100).default(''),own:z.enum(OWNERSHIPS).optional(),
 mode:z.enum(['all','scoped','missing']).default('all'),limit:z.coerce.number().int().min(1).max(50).default(25),
 offset:z.coerce.number().int().min(0).max(10000).default(0)}).strict();

type SchoolRow=Omit<SchoolCoverageView,'successor'|'hasSkill'|'labs'|'labDetails'|'directories'|'faculty'|'rosterScopes'|'checkedScopes'|'identity'>&{
 successor:string|null;hasSkill:number;search:string;
};
type LabCounts={code:string;labs:number;labDetails:number;directories:number};
const schoolFields=`id code,search,json_extract(data,'$.name') name,json_extract(data,'$.prefecture') prefecture,
 json_extract(data,'$.prefectureCode') prefectureCode,json_extract(data,'$.ownership') ownership,json_extract(data,'$.site.url') site,
 json_extract(data,'$.successor') successor,facets LIKE '%|skill|%' hasSkill`;
const labFields=`json_extract(data,'$.schoolCode') code,
 SUM(facets LIKE '%|lkind:lab|%' AND facets LIKE '%|skill|%') labs,
 SUM(facets LIKE '%|lkind:lab|%' AND facets LIKE '%|skill|%' AND facets LIKE '%|ev:official-detail|%') labDetails,
 SUM(facets LIKE '%|lkind:directory|%') directories`;

async function coverageRows(c:Ctx,code?:string){
 const scopesBySchool=await scopeMap(c,code);
 const schoolsSql=`SELECT ${schoolFields} FROM ref_items WHERE kind='jp_school' AND state='active'`;
 const labsSql=`SELECT ${labFields} FROM ref_items WHERE kind='jp_lab' AND state='active'`;
 const schoolStmt=code?c.db.prepare(schoolsSql+' AND id=?').bind(code):c.db.prepare(schoolsSql);
 const labStmt=code?c.db.prepare(labsSql+" AND json_extract(data,'$.schoolCode')=? GROUP BY code").bind(code):c.db.prepare(labsSql+' GROUP BY code');
 const [{results:schools},{results:labs},faculty]=await Promise.all([schoolStmt.all<SchoolRow>(),labStmt.all<LabCounts>(),facultyInDatabase(c,code)]);
 const counts=new Map((labs??[]).map(row=>[row.code,row]));
 const people=new Map(facultySummary(faculty).facultySchools.map(row=>[row.code,row.count]));
 return (schools??[]).map(({search,successor,hasSkill,...row}):{search:string;school:SchoolCoverageView}=>{
  const current=counts.get(row.code),scopes=scopesBySchool.get(row.code)??[];
  return{search,school:{...row,successor:successor?JSON.parse(successor):null,hasSkill:Boolean(hasSkill),
   labs:current?.labs??0,labDetails:current?.labDetails??0,directories:current?.directories??0,faculty:people.get(row.code)??0,
   rosterScopes:scopes.length,checkedScopes:scopes.filter(scope=>scope.expected!==null).length,identity:identityBySchool.get(row.code)??null}};
 });
}

async function overview(c:Ctx,query:URLSearchParams):Promise<CoveragePage>{
 const q=parse(tableQuery,Object.fromEntries(query),'查询条件不对。');
 await ensureRosterReference(c.db);
 const [all,release]=await Promise.all([coverageRows(c),getRosterRelease(c.db)]);
 const known=all.map(row=>row.school),term=normSearch(q.q);
 const matches=all.filter(({search,school})=>(!q.own||school.ownership===q.own)&&
  (q.mode==='all'||(q.mode==='scoped'?school.rosterScopes>0:school.rosterScopes===0))&&
  (!term||term.split(' ').every(word=>normSearch(search+' '+(school.identity?.officialName??'')).includes(word))));
 matches.sort((a,b)=>Number(b.school.code.toLowerCase()===term||normSearch(b.school.name)===term)-
  Number(a.school.code.toLowerCase()===term||normSearch(a.school.name)===term)||a.school.code.localeCompare(b.school.code));
 return {canCurate:isOperator(c),rows:matches.slice(q.offset,q.offset+q.limit).map(row=>row.school),total:matches.length,limit:q.limit,offset:q.offset,release,
  totals:{schools:known.length,universitySkills:known.filter(x=>x.hasSkill).length,successors:known.filter(x=>x.successor).length,
   schoolsWithLabs:known.filter(x=>x.labs>0).length,schoolsWithFaculty:known.filter(x=>x.faculty>0).length,
   labs:known.reduce((n,x)=>n+x.labs,0),labDetails:known.reduce((n,x)=>n+x.labDetails,0),directories:known.reduce((n,x)=>n+x.directories,0),
   faculty:known.reduce((n,x)=>n+x.faculty,0),scopedSchools:known.filter(x=>x.rosterScopes>0).length,
   scopes:known.reduce((n,x)=>n+x.rosterScopes,0),verifiedIdentities:known.filter(x=>x.identity!==null).length},
  identitySources:rosterIdentity.sources,officialTotal:rosterIdentity.officialTotal,registry:rosterIdentity.registry??null};
}

async function detail(c:Ctx,code:string):Promise<CoverageDetail>{
 if(!schoolCode.safeParse(code).success)uFail('NOT_FOUND','资料库里没有这一条。');
 await ensureRosterReference(c.db);
 const [rows,active]=await Promise.all([coverageRows(c,code),c.db.prepare(`SELECT id FROM ref_items WHERE state='active'
  AND kind IN ('jp_lab','jp_faculty') AND facets LIKE ?`).bind('%|school:'+code+'|%').all<{id:string}>()]);
 const school=rows[0]?.school;
 if(!school)uFail('NOT_FOUND','资料库里没有这一条。');
 const ids=new Set((active.results??[]).map(row=>row.id));
 const scopesBySchool=await scopeMap(c,code);
 const scopes:RosterScopeView[]=await Promise.all((scopesBySchool.get(code)??[]).map(async({schoolCode:_code,schoolName:_name,entries,...scope})=>{
  const items=await Promise.all(entries.map(async entry=>({...entry,available:Boolean(entry.refId&&(ids.has(entry.refId)||
   (scope.kind==='faculty'&&entry.match==='existing'&&(await facultyRecord(entry.refId))?.state==='active')))})));
  const available=new Set(items.filter(item=>item.available).map(item=>item.refId)).size;
  return{...scope,listed:items.length,available,missing:scope.expected===null?null:Math.max(0,scope.expected-available),entries:items};
 }));
 return {school,scopes,identitySources:rosterIdentity.sources.filter(source=>school.identity?.sourceIds.includes(source.id))};
}

async function exportCoverage(c:Ctx){
 await ensureRosterReference(c.db);
 const [rows,release]=await Promise.all([coverageRows(c),getRosterRelease(c.db)]);
 const cells=(values:unknown[])=>values.map(value=>{
  let text=String(value??'');
  if(/^[=+\-@\t\r]/.test(text))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
 }).join(',');
 const lines=[cells(['school_code','official_name','prefecture','ownership','university_skill','lab_skills','lab_detail_pages',
  'faculty_skills','research_directories','checked_roster_sections','university_wide_total','official_registry_as_of','checked_on'])];
 for(const {school} of rows.sort((a,b)=>a.school.code.localeCompare(b.school.code)))lines.push(cells([
  school.code,school.identity?.officialName??school.name,school.prefecture,school.ownership,school.hasSkill?1:0,
  school.labs,school.labDetails,school.faculty,school.directories,school.checkedScopes,'unknown',
  rosterIdentity.registry?.source.asOf??'',release.checkedOn]));
 return new Raw(new Response('\uFEFF'+lines.join('\r\n')+'\r\n',{headers:{'Content-Type':'text/csv; charset=utf-8',
  'Content-Disposition':`attachment; filename="poju-japan-catalog-coverage-${release.checkedOn}.csv"`,
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}}));
}

addRoutes([
 {method:'GET',path:'/ref/coverage',handler:(c,r)=>overview(c,r.query)},
 {method:'GET',path:'/ref/coverage/export',handler:exportCoverage},
 {method:'GET',path:'/ref/coverage/:code',handler:(c,r)=>detail(c,r.params.code)},
 {method:'POST',path:'/ref/coverage/revert',handler:async(c,r)=>{
  if(!isOperator(c))uFail('FORBIDDEN','只有运维账户可以操作目录导入。');
  const input=parse(z.object({confirm:z.literal(true),releaseId:z.literal(platformReleaseId).optional()}).strict(),r.body);
  const release=await revertRosterRelease(c,input.releaseId!==undefined);
  const result=input.releaseId?release.supplements?.find(row=>row.id===input.releaseId):release;
  if(result?.state!=='reverted')uFail('STATE_CONFLICT','目录发布后已有变化或另有导入，未进行回滚。');
  return{release};
 }},
]);
