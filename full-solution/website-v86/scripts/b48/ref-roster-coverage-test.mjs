import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createUnifiedHost} from '../b34/unified-host.mjs';

const json=url=>JSON.parse(readFileSync(url,'utf8'));
const release=json(new URL('../../lib/server/unified/ref-roster-payload.json',import.meta.url));
const platform=json(new URL('../../lib/server/unified/ref-platform-payload.json',import.meta.url));
const newCount=kind=>platform.scopes.filter(scope=>scope.kind===kind).reduce((n,scope)=>n+scope.entries.length,0);
const newLabs=newCount('lab'),newFaculty=newCount('faculty');
const newScopeSchools=(kind,prior)=>new Set(platform.scopes.filter(scope=>(!kind||scope.kind===kind)&&!prior.has(scope.schoolCode)).map(scope=>scope.schoolCode)).size;
const baselinePacks=[release,...['ref-roster-supplement','ref-roster-information'].map(name=>json(new URL('../../lib/server/unified/'+name+'.json',import.meta.url)))];
const scopedBefore=new Set(baselinePacks.flatMap(pack=>pack.scopes.map(s=>s.schoolCode)));
const newScoped=newScopeSchools(null,scopedBefore);
const manifestUrl=new URL('../../lib/server/unified/ref-catalog-payload/manifest.json',import.meta.url);
const manifest=json(manifestUrl);
const hash=value=>createHash('sha256').update(value).digest('hex');
let checks=0,network=0;
const eq=(actual,expected,why)=>{assert.deepEqual(actual,expected,why);checks++;};
const ok=(value,why)=>{assert.ok(value,why);checks++;};
const refuse=async()=>{network++;throw new Error('outbound connection in catalogue test');};
const host=await createUnifiedHost({deps:{fetch:refuse,caller:refuse}});
const get=(path,opts)=>host.ok('GET',path,undefined,opts);
const search=(q,opts)=>get('/ref/search?'+new URLSearchParams(q),opts);
const active=(kind,code)=>search({kind,school:code,limit:'50',...(kind==='jp_lab'?{lkind:'lab',has:'skill'}:{})});
const countRows=()=>host.sql.prepare('SELECT COUNT(*) n FROM ref_items').get().n;
const original=()=>host.sql.prepare('SELECT * FROM ref_items WHERE batch_id NOT IN(?,?,?,?) ORDER BY kind,id,rev').all(release.version,'jp-rosters-20261118-v2','jp-information-rosters-20261118-v1',platform.version);
const releaseRow=()=>host.sql.prepare('SELECT * FROM ref_batches WHERE id=?').get(release.version);

try{
 const empty=await get('/ref/coverage');
 eq([empty.release.state,empty.total,empty.registry.registered,empty.registry.ceased],['waiting',0,825,15],'official counts can be known separately from a missing catalogue');
 eq(countRows(),0,'a new database does not silently get partial roster data');

 const insert=host.sql.prepare('INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
 host.sql.exec('BEGIN');
 for(const part of manifest.chunks){
  const gzip=Buffer.from(readFileSync(new URL(part.path+'.b64',manifestUrl),'utf8'),'base64');
  const raw=gunzipSync(gzip);
  eq([hash(gzip),hash(raw)],[part.gzipSha256,part.sha256],part.path);
  for(const row of JSON.parse(raw))insert.run(row.kind,row.id,row.rev,row.hash,row.state,row.batch_id,row.seen_batch,row.search,row.facets,row.data,row.created_at,row.updated_at);
 }
 host.sql.exec('COMMIT');
 const before=original();
 eq(before.length,7266,'all initial versions are deployed');

 const batch=(await host.ok('POST','/ref/imports',{label:'Independent curator test'})).batch;
 const waiting=await get('/ref/coverage?own=national');
 eq([waiting.total,waiting.release.state,waiting.totals.verifiedIdentities],[85,'waiting',825],'an open curator import blocks additive publication');
 eq(releaseRow(),undefined,'there was no competing publication');
 await host.ok('POST',`/ref/imports/${batch.id}/finish`,{partial:true});

 host.faults.beforeBatch=()=>{throw Error('interrupted publication');};
 eq((await host.http('GET','/ref/coverage')).status,503,'an interrupted catalogue read is identified as temporarily unavailable');
 eq([countRows(),releaseRow()],[7266,undefined],'interrupted batch leaves the live baseline untouched');
 host.faults.beforeBatch=null;
 const [overview,stats,kit]=await Promise.all([get('/ref/coverage'),get('/ref/stats'),get('/ref/coverage/F117310105460')]);
 eq([overview.release.state,overview.release.labs,overview.release.faculty],['published',501,241],'the additive release has one recorded count');
 const oldSchoolSet=kind=>new Set(host.sql.prepare("SELECT DISTINCT json_extract(data,'$.schoolCode') code FROM ref_items WHERE kind=? AND batch_id<>? AND state='active' AND (kind='jp_faculty' OR (facets LIKE '%|lkind:lab|%' AND facets LIKE '%|skill|%'))").all(kind,platform.version).map(r=>r.code));
 const oldFacultySchools=oldSchoolSet('jp_faculty');
 const {facultySummary}=await import('../../lib/server/unified/faculty-pilot.ts');
 for(const s of facultySummary().facultySchools)oldFacultySchools.add(s.code);
 const newLabSchools=newScopeSchools('lab',oldSchoolSet('jp_lab')),newFacultySchools=newScopeSchools('faculty',oldFacultySchools);
 eq(countRows(),7266+742+266+82+newLabs+newFaculty,'concurrent requests publish the release at most once');
 eq(original(),before,'every prior record, state, revision, source and hash is unchanged');
 eq([overview.registry.registered,overview.registry.ceased,overview.registry.history.filter(x=>x.successorCode).length],[825,15,8],'registration and successors match the original MEXT file');
 eq([overview.officialTotal.total,overview.totals.schools,overview.totals.verifiedIdentities],[816,825,825],'survey and election of record types do not share a denominator');
 eq([overview.totals.labs,overview.totals.faculty,overview.totals.directories,overview.totals.schoolsWithLabs,overview.totals.schoolsWithFaculty,overview.totals.scopedSchools,overview.totals.scopes],
  [5872+newLabs,665+newFaculty,105,87+newLabSchools,13+newFacultySchools,17+newScoped,58+platform.scopes.length],'live coverage uses separate lab, person and directory counts');
 eq([stats.catalogSkillCounts.school,stats.catalogSkillCounts.lab,stats.facultyCount],[825,5872+newLabs,665+newFaculty],'the existing Skill library sees the same asset totals');
 eq([stats.schoolSkills.labs,stats.schoolSkills.nolabs],[87+newLabSchools,738-newLabSchools],'school facets use current lab coverage after the additive publication');
 eq((await search({kind:'jp_school',has:'labs',q:'金沢工業大学'})).total,1,'a newly covered school is discoverable through the existing lab filter');
 eq((await search({kind:'jp_school',has:'nolabs',q:'金沢工業大学'})).total,0,'a new lab is no longer hidden behind an old no-labs facet');
 eq([kit.school.labs,kit.school.checkedScopes,kit.scopes.reduce((sum,x)=>sum+x.available,0),kit.scopes.filter(x=>x.missing===0).length],
  [170,17,170,17],'one newly covered university has complete coverage in its published scopes');
 const beforeLab=await get('/ref/items/jp_lab/jp-lab-niigata-optical-properties?rev=1');
 ok(beforeLab.item.data.skill.sources.length,'the old pinned research reference remains readable');
 const nagaoka=await get('/ref/coverage/F115110105055');
 eq([nagaoka.scopes.length,nagaoka.scopes.reduce((sum,x)=>sum+x.missing,0)],[8,34],'unresolved matches remain counts within the official scopes');
 const withScope=await get('/ref/coverage?mode=scoped&q=%E9%87%91%E6%B2%A2%E5%B7%A5%E6%A5%AD');
 eq([withScope.total,withScope.rows[0].code],[1,'F117310105460'],'official Japanese names filter to the matching school');
 eq((await get('/ref/coverage?mode=missing&limit=1')).total,808-newScoped,'schools with unknown department coverage are findable');
 eq((await host.http('GET','/ref/coverage/F000000000000')).status,404,'an unknown school does not get a fake report');
 const csv=await host.http('GET','/ref/coverage/export');
 eq([csv.status,csv.headers.get('content-type')],[200,'text/csv; charset=utf-8'],'the live coverage table is downloadable');
 const csvText=new TextDecoder().decode(csv.body);
 eq(csvText.trim().split('\r\n').length,826,'the export includes one line for each verified university');
 ok(csvText.includes('"F117310105460","金沢工業大学"')&&csvText.includes('"170"'),'the export preserves official names and actual live counts');

 const lab=(await active('jp_lab','F117310105460')).items[0];
 eq([lab.data.evidence,lab.rev,lab.data.schoolCode],['official-directory',1,'F117310105460'],'a named lab has directory-level evidence and a stable revision');
 ok(lab.data.skill.sources.some(x=>x.url.startsWith('https://www.kitnet.jp/laboratories/')),'its official provenance is usable');
 const faculty=(await active('jp_faculty','F140310110758')).items[0];
 eq([faculty.data.evidence,faculty.data.acceptance,faculty.data.eligibility,faculty.data.priorContact],['official-faculty-roster','pending','pending','pending'],'named roles prove no admissions or contact rules');
 ok(faculty.data.roster.url.startsWith('https://www.grd.fit.ac.jp/'),'a roster-only individual has the exact official roster source');
 const facultyRead=await get(`/ref/items/jp_faculty/${faculty.id}?rev=1`);
 eq([facultyRead.item.id,facultyRead.revisions[0].batch],[faculty.id,release.version],'the prior faculty detail route reads the new stored revision');
 const {entry}=await host.ok('PUT',`/ref/faculty-shortlist/${faculty.id}`,{rev:1});
 eq(entry.item.id,faculty.id,'new roster teachers can be pinned');
 const draft=await host.ok('POST','/skills/drafts',{from:'library',ref:{kind:'jp_faculty',id:faculty.id,rev:1}});
 ok(draft.skillId,'teachers can reuse a new faculty Skill through the existing draft entry');
 const draftView=await get('/skills/'+draft.skillId);
 ok(JSON.stringify(draftView).includes(faculty.id),'the private teacher draft keeps the original reference');

 const own={targetYear:'2027年4月',degree:'修士',direction:'制御工学',category:'一般選抜'};
 const labBody={refs:[{kind:lab.kind,id:lab.id,rev:1}],own,intent:'application'};
 const facultyBody={refs:[{kind:faculty.kind,id:faculty.id,rev:1}],own,intent:'outreach'};
 const preview=await host.ok('POST','/japan/preview',facultyBody,{lang:'ja'});
 eq([preview.cards[0].admissionsUrl,preview.recipient.salutation],[null,`${faculty.data.name} 先生`],'the applicant gets the exact addressee without a fabricated admission URL');
 const made=[];
 for(const body of [labBody,facultyBody]){
  const {plan}=await host.ok('POST','/japan/start',body,{idem:`roster-test-${body.intent}`});
  made.push(plan.id);
  const saved=await get(`/guidance/${plan.id}`);
  eq([saved.plan.japan.refs[0].id,saved.plan.japan.refs[0].rev,saved.plan.generation.state],[body.refs[0].id,1,'none'],'learners use the new reference directly');
 }
 const unrelated={owner:'unlisted',env:{REF_LIBRARY_OPERATORS:'owner-a'}};
 eq((await host.http('POST','/ref/coverage/revert',{confirm:true},unrelated)).status,403,'a non-operator cannot withdraw a release');
 eq((await host.http('POST','/ref/coverage/revert',{confirm:false})).status,400,'a rollback requires confirmation');
 const item=host.sql.prepare("SELECT * FROM ref_items WHERE kind='jp_faculty' AND id=?").get(faculty.id);
 insert.run(item.kind,item.id,2,item.hash,'active','later-curator','later-curator',item.search,item.facets,item.data,item.created_at,item.updated_at);
 eq((await host.http('POST','/ref/coverage/revert',{confirm:true})).status,409,'a later curator revision prevents a stale rollback');
 host.sql.prepare("DELETE FROM ref_items WHERE kind='jp_faculty' AND id=? AND rev=2").run(faculty.id);
 eq((await host.ok('POST','/ref/coverage/revert',{confirm:true})).release.state,'reverted','rollback retires the supplement');
 eq((await host.ok('POST','/ref/coverage/revert',{confirm:true})).release.state,'reverted','a rollback replay is idempotent');
 const after=await get('/ref/coverage');
 eq([after.release.state,after.totals.labs,after.totals.faculty,countRows()],['reverted',5371+newLabs,424+newFaculty,8356+newLabs+newFaculty],'rollback preserves every version and does not reinstall on GET');
 eq(original(),before,'rollback changes no pre-existing records');
 eq((await get(`/ref/items/jp_faculty/${faculty.id}?rev=1`)).item.state,'retired','history keeps the exact withdrawn revision');
 eq((await get('/ref/faculty-shortlist')).items[0].item.state,'retired','a saved shortlist still identifies the historical teacher');
 eq((await host.http('POST','/japan/preview',facultyBody)).status,404,'no new use of the withdrawn revision');
 for(const id of made)ok((await get(`/guidance/${id}`)).plan.japan.refs.length,'existing work still reads its pinned snapshot');
 eq(network,0,'the whole workflow needs no model or network');
 console.log(JSON.stringify({passed:true,checks,schools:825,labs:5872+newLabs,faculty:665+newFaculty,scopes:58+platform.scopes.length,archivedCodes:15,network}));
}finally{host.cleanup();}
