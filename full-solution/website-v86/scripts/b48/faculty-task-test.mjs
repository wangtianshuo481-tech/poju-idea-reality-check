import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
import baseFaculty from '../../lib/server/faculty-pilot.json' with {type:'json'};
import expansionFaculty from '../../lib/server/faculty-expansion.json' with {type:'json'};

const h=await createUnifiedHost({owner:'faculty-reader'});
const {commit}=await import('../../lib/server/unified/db.ts');
const {textMaterialParts}=await import('../../lib/server/unified/cases.ts');
const {facultyReferenceId,facultyRecord}=await import('../../lib/server/unified/faculty-pilot.ts');
const profileId='jp-faculty-niigata-811';
const sameLabId='jp-faculty-niigata-100000511';
const ref={kind:'jp_faculty',id:profileId,rev:1};
const master='https://www.ias.niigata-u.ac.jp/admissions/guidelines/';
const doctorate='https://www.gs.niigata-u.ac.jp/~gsweb/admission/schedule.html';
const overview='https://www.niigata-u.ac.jp/academics/graduate/science/';
const school='F115110105046';
const osaka='F127110107852',tohoku='F104110100856';
const osakaGeneral='https://www.eng.osaka-u.ac.jp/ja/entrance/g_admissions/';
const osakaInternational='https://www.eng.osaka-u.ac.jp/ja/entrance/f_admissions/';
const tohokuMaster='https://www.eng.tohoku.ac.jp/admission/grad/master.html';
const tohokuDoctorate='https://www.eng.tohoku.ac.jp/admission/grad/doctoral.html';
const legacyHashes={
 '100000281':'330f9711817ad20a27a517be3e9468e55ec0ff4b6cbdd48faebbbd32c5e499d1',
 '100000511':'972cb2c81228562c945e77b57f7762af31e3def1e14af4082b2089d3a11dce9c',
 '100000638':'ca3667a6151fc3d12521e0eb01ed0d02bbddc757d6f1c27d7305b4838de4ed10',
 '100000664':'827238d3e50c34e958dfb223081a1c59ecfe2ce067bc764e770732d4bc997710',
 '200000921':'9ce1b1a8d7d397e842e3c44ab3a970a24e461341dfffa084de2fa9a91d25da6d',
 '200001357':'4a00b327e906df2c574c07bd688b679dbdb298eb83dc17957979c296bc10cd91',
 '200002761':'076e13119cb2ab7bec01233cd8d3bebe9e6702739f1778f6d3f282ef963594f5',
 '583':'cf79d496148be19fec529dac69b97a77293891bdec437340400febaf8bf5c436',
 '811':'b572dcc7f74fd73cb621abec0dde28b365737211f75e6a827a0e6f4ab51d4774',
 '920':'7b522f8e7eb00564896466da0336817420e2fb9787259cef44c8a5e3ffeca52d',
 '936':'474d4f4bd29ac221fa45d53d69f2515be981d2c2be1d7541b4555414cdc0b982',
 '967':'1af4ca17c2db0ca85a03a19b4d56d92a96f0b73023ba2ddb6399e69b0aba5ff9',
};
let checks=0;
const eq=(actual,expected,text)=>{assert.deepEqual(actual,expected,text);checks++;};
const ok=(value,text)=>{assert.ok(value,text);checks++;};
const own={targetYear:'2027年4月',degree:'修士',category:'一般選抜',direction:'薄膜光学'};
const preview=(extra={},lang='zh')=>h.ok('POST','/japan/preview',{refs:[ref],own,...extra},{lang});

try{
 const stats=await h.ok('GET','/ref/stats');
 eq(stats.facultyCount,baseFaculty.length+expansionFaculty.length,'the independent multi-school count');
 const bySchool={[school]:['新潟大学',baseFaculty.length]};
 for(const person of expansionFaculty){
  bySchool[person.schoolCode]??=[person.university,0];
  bySchool[person.schoolCode][1]++;
 }
 eq(Object.fromEntries(stats.facultySchools.map(x=>[x.code,[x.name,x.count]])),bySchool,'school counts are separate from school and laboratory records');
 eq(Object.keys(stats.counts).sort(),['jp_lab','jp_school','jp_source'],'the published catalog counts are unchanged');
 const rows=[];
 for(let offset=0;offset<stats.facultyCount;offset+=50)rows.push(...(await h.ok('GET',`/ref/search?kind=jp_faculty&limit=50&offset=${offset}`)).items);
 eq(new Set(rows.map(x=>x.id)).size,stats.facultyCount,'one stable record per independently verified profile');
 for(const {code,count} of stats.facultySchools){
  const found=await h.ok('GET',`/ref/search?kind=jp_faculty&school=${code}`);
  ok(found.total===count&&found.items.every(x=>x.data.schoolCode===code),'school scope contains only local faculty');
 }
 const retained=await Promise.all(Object.entries(legacyHashes).map(async([id,hash])=>(await facultyRecord(`jp-faculty-niigata-${id}`,1))?.hash===hash));
 ok(retained.every(Boolean),'all twelve original revision-1 identities and hashes are unchanged');
 ok(facultyReferenceId('811',osaka)!==facultyReferenceId('811',school),'equal institutional record IDs remain distinct across campuses');
 const osakaPerson=rows.find(x=>x.data.profileId==='91996af41f128848');
 const tohokuPerson=rows.find(x=>x.data.profileId==='de89e708d563605043e11fae915937e5');
 eq(osakaPerson.id,facultyReferenceId(osakaPerson.data.profileId,osaka),'new profiles are institution-namespaced');
 eq((await h.ok('GET',`/ref/search?kind=jp_faculty&school=${tohoku}&q=松本龍介`)).total,0,'scoped search cannot pick this namesake from another institution');
 const forPerson=(person,degree,category='一般選抜')=>h.ok('POST','/japan/preview',{refs:[{kind:'jp_faculty',id:person.id,rev:1}],own:{...own,degree,category}});
 const osakaPreview=await forPerson(osakaPerson,'修士');
 eq([osakaPreview.cards[0].admissionsUrl,osakaPreview.cards[0].school.name], [osakaGeneral,'大阪大学'],'the Osaka graduate guide and school do not fall back to Niigata');
 eq((await forPerson(osakaPerson,'修士','外国人留学生特別選抜')).cards[0].admissionsUrl,osakaInternational,'explicit international selection opens its own official branch');
 eq((await forPerson(osakaPerson,'修士','英語による学位取得コース')).cards[0].admissionsUrl,osakaInternational,'explicit English degree course opens its official branch');
 eq((await forPerson(osakaPerson,'修士','未定')).cards[0].admissionsUrl,osakaGeneral,'an unknown selection remains on the neutral entry');
 eq((await forPerson(tohokuPerson,'博士課程前期2年の課程')).cards[0].admissionsUrl,tohokuMaster,'Tohoku’s full master heading does not route to the doctoral guide');
 eq((await forPerson(tohokuPerson,'博士課程後期3年の課程')).cards[0].admissionsUrl,tohokuDoctorate,'Tohoku’s full doctoral heading opens the doctoral guide');
 const tokyoPerson=rows.find(x=>x.data.schoolCode==='F113110102700'&&x.data.profileId==='material-404');
 ok(tokyoPerson,'the named University of Tokyo example is available');
 const tokyoSearch=await h.ok('GET','/ref/search?kind=jp_faculty&school=F113110102700&q=Takashi%20Kondo');
 eq(tokyoSearch.items[0]?.id,tokyoPerson.id,'the official English faculty name finds the same Tokyo identity');
 const tokyoInternational='https://www.t.u-tokyo.ac.jp/en/study-at-utokyo/soe/international-programs';
 for(const category of ['留学生国際選抜プログラム','外国人留学生特別選考','International Admission']){
  eq((await forPerson(tokyoPerson,'修士',category)).cards[0].admissionsUrl,tokyoInternational,'Tokyo international categories open the institution’s international overview');
 }
 eq((await h.ok('GET','/ref/search?kind=jp_faculty&school=F000000000000')).total,0,'scope includes only the selected university');
 const [a,b]=await Promise.all([h.ok('GET',`/ref/items/jp_faculty/${profileId}?rev=1`),h.ok('GET',`/ref/items/jp_faculty/${sameLabId}?rev=1`)]);
 ok(a.item.id!==b.item.id&&a.item.data.profileUrl!==b.item.data.profileUrl,'two people in the same catalogued lab retain separate identities');
 eq(a.item.data.catalogLabId,b.item.data.catalogLabId,'the verified lab connection is a relationship');
 eq([a.item.data.authorship,a.item.data.acceptance,a.item.data.eligibility,a.revisions.map(x=>x.rev)],['platform-curated','pending','pending',[1]],'profile evidence and admissions stay separately represented');
 eq((await h.ok('GET','/ref/search?kind=jp_faculty&q='+encodeURIComponent('坪井望'))).items[0].id,profileId,'search by the same full name with spaces omitted');
 eq((await h.http('GET',`/ref/items/jp_faculty/${profileId}?rev=2`)).status,404,'an unavailable revision is not replaced by latest');
 eq((await h.http('POST','/japan/preview',{refs:[{...ref,rev:2}]})).status,404,'preview refuses an unavailable pinned revision');
 eq((await h.http('POST','/japan/preview',{refs:[ref,{...ref,id:sameLabId}]})).status,400,'a draft takes only one faculty recipient');

 const pv=await preview({intent:'outreach'},'ja');
 eq([pv.cards[0].kind,pv.cards[0].rev,pv.cards[0].evidence,pv.recipient.profileUrl],['jp_faculty',1,'official-faculty',a.item.data.profileUrl],'preview pins the selected faculty address');
 eq([pv.methods[0].title,pv.recipient.salutation],['教員への連絡メール',`${a.item.data.name} 先生`],'native draft uses the person’s exact name');
 ok(pv.steps.at(-1).instruction.includes(pv.recipient.salutation),'the deliverable names the actual recipient');
 eq((await preview()).cards[0].admissionsUrl,master,'master scope routes to the master guidelines');
 eq((await preview({own:{...own,degree:'博士'}})).cards[0].admissionsUrl,doctorate,'doctor scope routes to the doctoral schedule');
 eq((await preview({own:{...own,degree:''}})).cards[0].admissionsUrl,overview,'unspecified scope routes to the official structural overview');
 eq((await preview({own:{...own,degree:'Ph.D.'}},'en')).cards[0].admissionsUrl,doctorate,'doctoral alias works in another language');
 eq((await preview({own:{...own,degree:'修士か博士'}})).cards[0].admissionsUrl,overview,'ambiguous degree remains general');

 const original='  件名：大学院進学のご相談\r\n\r\n坪井先生\r\n本人の原稿です。\r\n  ';
 const args={refs:[ref],intent:'outreach',own:{...own,draftText:original}};
 const made=await h.ok('POST','/japan/start',args,{idem:'faculty-test-start-1'});
 const plan=(await h.ok('GET','/guidance/'+made.plan.id)).plan;
 eq(plan.japan.recipient,pv.recipient,'the plan persists the selected faculty recipient');
 eq([plan.japan.facultyId,plan.japan.labId,plan.japan.refs[0].rev,plan.draftFrom.text,plan.generation.state],[profileId,null,1,original,'none'],'the person, original draft and precise revision survive start without a model');
 eq((await h.ok('POST','/japan/start',args,{idem:'faculty-test-start-1'})).plan.id,made.plan.id,'start remains idempotent');
 eq(h.sql.prepare("SELECT COUNT(*) n FROM u_jobs WHERE kind<>'material.parse'").get().n,0,'opening and starting the draft has no network or model job');
 eq((await h.http('GET','/guidance/'+made.plan.id,undefined,{owner:'someone-else'})).status,404,'another account cannot read the faculty plan');
 const base='/guidance/'+made.plan.id+'/japan';
 let status=await h.ok('GET',base+'/checks');
 eq(status.items.map(x=>[x.key,x.status,x.nextUrl]),[['admission','pending',master],['accept','pending',master],['topic','pending',a.item.data.profileUrl]],'master guidance and pending personal status');
 status=await h.ok('POST',base+'/target',{...own,degree:'博士'});
 eq(status.items[0].nextUrl,doctorate,'changing to doctorate changes the official source without changing the pinned person');
 status=await h.ok('POST',base+'/target',{...own,degree:''});
 eq(status.items[0].nextUrl,overview,'unsettled degree shows the overview');
 status=await h.ok('POST',base+'/target',own);
 const material=async(title,text,url)=>{
  const c={db:h.db,owner:h.state.owner,account:h.state.owner,demo:false,lang:'zh',env:h.state.env,requestId:'faculty-test'};
  const m=await textMaterialParts(c,{title,text,mime:'text/plain',license:'unknown',source:{type:'url',url,finalUrl:url,fetchedAt:'2026-11-17T00:00:00.000Z',contentType:'text/html'}});
  await commit(c,{create:[m.create],extra:m.extra,audit:[m.audit]});await h.drain();return m.id;
 };
 const topic=`研究内容\n\n${a.item.data.name} の研究テーマは薄膜の分光測定です。`;
 const otherProfile=await material('同名の別プロフィール',topic,b.item.data.profileUrl);
 status=await h.ok('POST',base+'/checks/topic/evidence',{materialId:otherProfile});
 eq(status.items[2].evidence.reasons,['faculty_missing'],'identical name in a different faculty profile is insufficient');
 const correct=await material('固定した本人の校方档案',topic,a.item.data.profileUrl);
 status=await h.ok('POST',base+'/checks/topic/evidence',{materialId:correct});
 eq(status.items[2].status,'checked','the exact university profile can verify a public topic');
 const guide=await material('対象年度の募集要項','2027年度 修士課程 一般選抜\n\n指導教員と事前連絡を取ってください。',master);
 status=await h.ok('POST',base+'/checks/accept/evidence',{materialId:guide});
 eq([status.items[1].status,status.items[1].evidence.reasons],['pending',['faculty_acceptance_manual']],'generic university guidance does not confirm individual acceptance');
 eq((await h.http('POST',base+'/checks/topic/evidence',{materialId:plan.japan.refs[0].materialId})).status,400,'a curated Skill is not its original page');
 const md=(await h.ok('GET','/guidance/'+made.plan.id+'/export?work=1')).markdown;
 ok(md.includes(`jp_faculty/${profileId}`)&&md.includes(a.item.data.profileUrl)&&md.includes('导师接收情况和事前联系要求'),'export carries the version, official provenance and pending checks');

 const other=await h.ok('POST','/japan/start',{
  refs:[{kind:'jp_faculty',id:tohokuPerson.id,rev:1}],intent:'application',own:{...own,degree:'博士課程前期2年の課程'},
 },{idem:'faculty-test-tohoku-1'});
 const otherPath=`/guidance/${other.plan.id}/japan/checks/admission/evidence`;
 const admissionText='2027年度 博士課程前期2年の課程 一般選抜\n\n出願期間 2026年12月1日から5日まで';
 for(const url of [osakaGeneral,'https://www.eng.tohoku.ac.jp/another-school/admission.html']){
  const wrongGuide=await material('他研究科の募集要項',admissionText,url);
  const result=await h.ok('POST',otherPath,{materialId:wrongGuide});
  eq([result.items[0].status,result.items[0].evidence.reasons],['pending',['source_unconfirmed']],'text from another institution or graduate school does not verify the admission check');
 }
 const correctGuide=await material('対象研究科の募集要項',admissionText,tohokuMaster);
 eq((await h.ok('POST',otherPath,{materialId:correctGuide})).items[0].status,'checked','the verified program source and exact intake terms qualify for the date check');
 const addSchool=h.sql.prepare(`INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,data,created_at,updated_at)
  VALUES('jp_school',?,1,'test','active','test','test',?,'2026-11-17','2026-11-17')`);
 addSchool.run(osaka,JSON.stringify({code:osaka,name:'大阪大学',prefecture:'大阪',ownership:'national',site:null,successor:null}));
 const paired={refs:[{kind:'jp_faculty',id:tohokuPerson.id,rev:1},{kind:'jp_school',id:osaka}],own};
 eq((await h.http('POST','/japan/preview',paired)).status,400,'a different institution’s school card cannot be attached to the faculty plan');
 h.sql.prepare("DELETE FROM ref_items WHERE kind='jp_school' AND id=?").run(osaka);

 const drafted=await h.ok('POST','/skills/drafts',{from:'library',ref},{idem:'faculty-creator-test-1'});
 const skill=(await h.ok('GET','/skills/'+drafted.skillId)).skill;
 eq([skill.visibility,skill.upstream.projectId,skill.upstream.url,skill.upstream.redistributable],['private',profileId,a.item.data.profileUrl,false],'teacher gets a private attributable practice draft');
 ok(skill.upstream.path.includes(`jp_faculty/${profileId} 第 1 版`)&&/^[a-f0-9]{64}$/.test(skill.upstream.commit),'teacher draft retains exact revision and fingerprint');
 eq(h.sql.prepare('SELECT COUNT(*) n FROM ref_items').get().n,0,'faculty reads and learning work leave the published catalog untouched');
 eq(h.sql.prepare("SELECT COUNT(*) n FROM u_jobs WHERE kind NOT LIKE '%material%' ").get().n,0,'faculty checks do not queue model or outreach work');
 console.log(JSON.stringify({passed:true,checks,faculty:stats.facultyCount,mode:'isolated no network'}));
}finally{h.cleanup();}
