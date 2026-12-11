import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const {installPlatformRoster,platformRefId,platformSkillMarkdown,preparePlatformRows}=await import('../../lib/server/unified/ref-platform-expansion.ts');
const {canonicalJson}=await import('../../lib/unified/ref-library.ts');

const h=await createUnifiedHost();
const day='2026-11-20',code='F100000000001',site='https://sample.ac.jp',sum=s=>createHash('sha256').update(s).digest('hex');
const scope={id:'test-scope',kind:'faculty',schoolName:'試験大学',schoolCode:code,unit:'情報系',expected:null,
 source:{title:'Synthetic faculty roster',url:site+'/people',checkedOn:day},discovery:[{platform:'jpss',url:'https://www.jpss.jp/ja/example/'}],entries:[]};
const identified=async(s,e)=>({...e,refId:await platformRefId(s,e),match:'new'});
for(const [name,path] of [['山口 千明','a'],['大江 誠','b'],['山田 Ａ','c'],['森田 啓','d']]){
 scope.entries.push(await identified(scope,{name,role:'教授',url:site+'/'+path,unit:'情報系',topic:'群論',topicSourceUrl:site+'/topics/'+path,educationContext:'undergraduate-seminar'}));
}
const pack={version:'test-platform-release-v1',checkedOn:day,scopes:[scope]};
const save=h.sql.prepare("INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES(?,?,1,'original','active','test','test','','',?,'a','a')");
const receipt=()=>h.sql.prepare('SELECT * FROM ref_batches WHERE id=?').get(pack.version);
const count=()=>h.sql.prepare('SELECT COUNT(*) n FROM ref_items WHERE batch_id=?').get(pack.version).n;
const install=()=>installPlatformRoster(h.db,pack);
try{
 await install();assert.equal(receipt(),undefined,'no live school means waiting');
 save.run('jp_school',code,JSON.stringify({name:scope.schoolName,code,site:{url:site},successor:null}));
 save.run('jp_faculty','old-matching',JSON.stringify({schoolCode:code,name:'大江　誠',affiliations:['情報系'],profileUrl:site+'/b',roster:{url:site+'/old'}}));
 save.run('jp_faculty','old-same-name',JSON.stringify({schoolCode:code,name:'山田 A',affiliations:['別の所属'],profileUrl:site+'/unrelated',roster:{url:site+'/old'}}));
 save.run('jp_faculty','other-person',JSON.stringify({schoolCode:code,name:'別人',affiliations:['情報系'],profileUrl:site+'/d',roster:{url:site+'/old'}}));
 const foreign={...scope,source:{...scope.source,url:'https://different.ac.jp/roster'}};
 await installPlatformRoster(h.db,{...pack,scopes:[foreign]});
 assert.equal(receipt(),undefined,'a changed campus domain defers the supplement without failing reads of older records');
 const existing=h.sql.prepare("SELECT * FROM ref_items WHERE batch_id='test' ORDER BY id").all();
 h.sql.prepare("INSERT INTO ref_batches(id,label,operator,state,started_at) VALUES('opened','legacy','sample','open','a')").run();
 await install();assert.equal(receipt(),undefined,'open legacy writer fences reads');
 h.sql.prepare("UPDATE ref_batches SET state='finished' WHERE id='opened'").run();
 h.sql.prepare("INSERT INTO ref_catalog_imports(id,operator,manifest_sha,source_sha,manifest,state,started_at) VALUES('stage','sample','','','{}','ready','a')").run();
 await install();assert.equal(receipt(),undefined,'staged import also fences reads');
 h.sql.prepare("UPDATE ref_catalog_imports SET state='canceled' WHERE id='stage'").run();
 h.sql.exec("CREATE TRIGGER test_fault BEFORE INSERT ON ref_items WHEN NEW.batch_id='test-platform-release-v1' BEGIN SELECT RAISE(ABORT,'synthetic insertion fault'); END;");
 await assert.rejects(install(),/synthetic insertion fault/);assert.equal(receipt(),undefined,'transaction rolls back batch receipt');assert.equal(count(),0);
 h.sql.exec('DROP TRIGGER test_fault');
 h.faults.beforeBatch=()=>{h.faults.beforeBatch=null;save.run('jp_source','concurrent-row',JSON.stringify({name:'another publication'}));};
 await install();assert.equal(receipt(),undefined,'concurrent writer invalidates the identity snapshot');
 await Promise.all([install(),install()]);await install();assert.equal(count(),1,'concurrent and repeated runs converge');
 const batch=receipt(),report=JSON.parse(batch.report);
 assert.equal(batch.digest,sum(canonicalJson(pack)));assert.deepEqual(report.roster,{labs:0,faculty:1});assert.equal(report.skipped.filter(d=>d.action==='existing').length,1);
 assert.deepEqual(report.skipped.filter(d=>d.action==='review').flatMap(d=>d.candidates).sort(),['old-same-name','other-person']);
 assert.deepEqual(h.sql.prepare("SELECT * FROM ref_items WHERE batch_id='test' AND id!='concurrent-row' ORDER BY id").all(),existing);
 const planned=await preparePlatformRows(pack),actual=JSON.parse(h.sql.prepare('SELECT data FROM ref_items WHERE batch_id=?').get(pack.version).data);
 assert.equal(actual.skill.sha256,sum(canonicalJson({...actual.skill,sha256:''})));assert.equal(actual.eligibility,'pending');assert.equal(actual.authorship,'platform-curated');
 const md=platformSkillMarkdown(planned[0]);assert.match(md,/## 官方出处/);assert.match(md,/## 第三方发现线索/);assert.match(md,/群論/);assert.match(md,/学部ゼミ/);assert.doesNotMatch(md.split('## 官方出处')[1].split('## 第三方')[0],/jpss/);
 assert.equal(actual.skill.id,scope.entries[0].refId);assert.equal(actual.skill.sha256,planned[0].skill.sha256);
 await assert.rejects(preparePlatformRows({...pack,scopes:[{...scope,publicationState:'internal_review_only'}]}),/not cleared/);
 await assert.rejects(preparePlatformRows({...pack,scopes:[{...scope,source:{...scope.source,url:scope.discovery[0].url}}]}),/cannot establish official/);
 const oldRole={...scope.entries[0],sourceYear:2023,evidenceNote:'2023年度活动报道记录此人，现行身份待核。'};
 await assert.rejects(preparePlatformRows({...pack,scopes:[{...scope,entries:[oldRole]}]}),/Historical role lacks current faculty source/);
 const datedLab={...scope,kind:'lab'};
 const labEntry=await identified(datedLab,{name:'試験ゼミ',sourceYear:2023,evidenceNote:'2023年度学部活动报道记录此ゼミ，是否在本年度开设尚待核对。',educationContext:'undergraduate-seminar'});
 const [lab]=await preparePlatformRows({...pack,scopes:[{...datedLab,entries:[labEntry]}]});
 assert.equal(JSON.parse(lab.data).sourceYear,2023);assert.equal(lab.skill.checkedOn,day);assert.ok(platformSkillMarkdown(lab).includes(labEntry.evidenceNote));
 assert.ok(lab.skill.confirmed[0].includes('校方资料记载'));assert.ok(!lab.skill.confirmed[0].includes('校方名单列有'));
 h.sql.prepare("UPDATE ref_batches SET state='reverted' WHERE id=?").run(pack.version);await install();assert.equal(receipt().state,'reverted');
 console.log(JSON.stringify({passed:true,oldRows:existing.length,added:1,pendingIdentityReview:2,linked:1,productionWrites:0}));
}finally{h.cleanup();}
