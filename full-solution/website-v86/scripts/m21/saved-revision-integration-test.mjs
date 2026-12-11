// Real import, saved-library, workspace and Japan handlers; historical states come from actual imports.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const h=await createUnifiedHost({owner:'m21-fixed-source-student'});
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=r=>r.body?.error?.code,school='F101110100010',other='F115110105046',lab='m21-original-lab',aliasLab='m21-alias-lab';
const schools=[{id:school,name:'北海道大学',prefectureCode:'01',prefecture:'北海道',ownership:'national'},{id:other,name:'新潟大学',prefectureCode:'15',prefecture:'新潟',ownership:'national'}];
const url=n=>`https://www.hokudai.ac.jp/synthetic-school-v${n}/`,labUrl=n=>`https://www.hokudai.ac.jp/synthetic-lab-v${n}/`;
const cards=n=>[{id:lab,university:'北海道大学',name:'Synthetic Original Laboratory',field:'Synthetic field version '+n,scope:'Synthetic fixed-reference fixture',url:labUrl(n),admissionsUrl:'',kind:'lab',checkedOn:'2026-11-18'},
 {id:aliasLab,university:'北海道大学',name:'Synthetic Alias Laboratory',field:'Synthetic alias fixture',scope:'Synthetic fixed-reference fixture',url:'https://www.hokudai.ac.jp/synthetic-alias/',admissionsUrl:'',kind:'lab',checkedOn:'2026-11-18'}];
async function importRevision(n){
 const b=(await h.ok('POST','/ref/imports',{label:'Synthetic actual revision '+n})).batch;
 const schoolResult=await h.ok('POST',`/ref/imports/${b.id}/schools`,{schools,sites:{[school]:{url:url(n),sourceUrl:null},[other]:{url:'https://www.niigata-u.ac.jp/',sourceUrl:null}},legacy:{}});
 const labResult=await h.ok('POST',`/ref/imports/${b.id}/labs`,{cards:cards(n)});
 await h.ok('POST',`/ref/imports/${b.id}/finish`,{});return{schoolResult,labResult};
}
const ref=(kind,id,rev=1)=>({kind,id,rev}),target=r=>({kind:'reference',refKind:r.kind,id:r.id,rev:r.rev}),input=r=>({refs:[r],intent:'application',methodIds:['japan-grad-application'],own:{}});
const oldRefs=[ref('jp_school',school),ref('jp_lab',lab)];
const oldRefRows=()=>h.sql.prepare('SELECT kind,id,rev,state,hash,data FROM ref_items WHERE (kind=? AND id=?) OR (kind=? AND id=?) ORDER BY kind,id,rev').all('jp_school',school,'jp_lab',lab);
try{
 await importRevision(1);const oldContent=oldRefRows().map(({state,...r})=>r);
 const saves=[];for(const r of oldRefs)saves.push(await h.ok('POST','/library/saved',{target:target(r)},{idem:'m21-save-before-upgrade-'+r.kind}));
 const upgraded=await importRevision(2);eq([upgraded.schoolResult.modified,upgraded.labResult.modified],[1,1],'real import writes one new university and one new lab revision');
 eq(oldRefRows().map(r=>[r.kind,r.rev,r.state]),[['jp_lab',1,'superseded'],['jp_lab',2,'active'],['jp_school',1,'superseded'],['jp_school',2,'active']],'actual imports supersede old revisions rather than leaving them artificially active');
 eq(oldRefRows().filter(r=>r.rev===1).map(({state,...r})=>r),oldContent,'new import preserves the old exact source data and hash');
 let saved=await h.ok('GET','/library/saved');
 for(const [i,r] of oldRefs.entries()){
  const s=saved.items.find(x=>x.id===saves[i].id);eq([s.state,s.revision,s.latestRevision,s.target.rev],['available',1,2,1],'saved fixed revision stays available without silently advancing');
  const preview=await h.ok('POST','/japan/preview',input(r));eq(preview.cards[0].rev,1,'preview uses the explicit historical revision');
  eq(preview.cards[0].url,r.kind==='jp_school'?url(1):labUrl(1),'preview retains the historical official URL');
  const added=await h.ok('POST','/workspace/skills/add',{ref:r},{idem:'m21-add-fixed-'+r.kind});
  const plan=(await h.ok('GET','/guidance/'+added.planId)).plan;eq(plan.japan.refs[0].rev,1,'workspace plus creates its real task from the saved revision');
  eq(plan.japan.refs[0].id,r.id,'workspace plus preserves original entity');
  const material=h.sql.prepare("SELECT data FROM u_records WHERE owner=? AND kind='material' AND id=?").get(h.state.owner,plan.japan.refs[0].materialId);
  eq(JSON.parse(material.data).refKey,`${r.kind}:${r.id}:1`,'material snapshot is pinned to the historical reference key');
  eq(JSON.parse(material.data).source.url,r.kind==='jp_school'?url(1):labUrl(1),'material snapshot carries the historical source URL');
  const sources=await h.ok('GET',`/guidance/${added.planId}/japan/source-read`);
  ok(sources.identity.some(x=>x.id===r.id&&x.rev===1),'later source guidance reads the pinned historical identity');
  ok(sources.sources.some(x=>x.origin==='pinned_skill'&&x.ref.id===r.id&&x.ref.rev===1&&x.url===(r.kind==='jp_school'?url(1):labUrl(1))),'later source guidance does not substitute current revision URLs');
  eq((await h.ok('POST','/workspace/skills/add',{ref:r},{idem:'m21-add-repeat-'+r.kind})).planId,added.planId,'another plus resumes the same pinned task');
  const started=await h.ok('POST','/japan/start',input(r),{idem:'m21-start-fixed-'+r.kind});eq((await h.ok('GET','/guidance/'+started.plan.id)).plan.japan.refs[0].rev,1,'ordinary Start also accepts the exact valid historical revision');
  eq((await h.http('GET','/guidance/'+added.planId,undefined,{owner:'other-student'})).status,404,'another account cannot read the created private task');
 }
 const current=await h.ok('POST','/japan/preview',{...input(oldRefs[0]),refs:[{kind:'jp_school',id:school}]});eq(current.cards[0].rev,2,'omitting a revision retains the existing latest-revision behavior');
 eq((await h.ok('GET','/library/saved',undefined,{owner:'other-student'})).items,[],'fixed-source favorites remain owner private');
 eq(code(await h.http('POST','/workspace/skills/add',{ref:ref('jp_school',school,999)},{idem:'m21-missing-fixed'})),'NOT_FOUND','a nonexistent fixed revision is rejected');
 // A real Skill import maps the separate old lab card to an alias; it must not become eligible as a fixed source.
 const id='jp-lab-m21-merged-source',md=`---\nname: ${id}\ndescription: "Synthetic fixture usage."\nmetadata:\n  version: "2026-11-18"\n  school_code: "${school}"\n  entity_key: "m21-merged-source"\n  evidence_depth: "official-detail"\n---\n\n# Synthetic Alias Laboratory\n\n学校：北海道大学（${school}）\n核对日期：2026-11-18（日本时间）\n\n## 何时使用\n\nSynthetic fixture usage.\n\n## 这次已确认到哪里\n\n- 实体：Synthetic Alias Laboratory\n\n## 工作步骤\n\n1. Check the original.\n2. Record the original.\n\n## 交付与完成标准\n\nKeep original facts separate from student work.\n\n## 官方出处\n\n- research · [Synthetic source](<https://www.hokudai.ac.jp/synthetic-alias/>)\n`;
 const sha=s=>createHash('sha256').update(s).digest('hex'),skill={id,category:'lab',schoolCode:school,university:'北海道大学',entity:'Synthetic Alias Laboratory',evidence:'official-detail',checkedOn:'2026-11-18',mainUrl:'https://www.hokudai.ac.jp/synthetic-alias/',path:`skills/${id}/SKILL.md`,markdown:md,sha256:sha(md)};
 const aliasBatch=(await h.ok('POST','/ref/imports',{label:'Synthetic real alias import'})).batch;
 await h.ok('POST',`/ref/imports/${aliasBatch.id}/skills`,{seq:0,of:1,digest:sha(skill.id+':'+skill.sha256),rows:[skill],coverage:[],research:[]});await h.ok('POST',`/ref/imports/${aliasBatch.id}/finish`,{});
 const aliasRecord=await h.ok('GET','/ref/items/jp_lab/'+aliasLab);eq(aliasRecord.item.state,'alias','the real import creates an alias latest revision');
 for(const r of [ref('jp_lab',aliasLab,1),ref('jp_lab',aliasLab,aliasRecord.item.rev)]){
  eq(code(await h.http('POST','/workspace/skills/add',{ref:r},{idem:'m21-alias-add-'+r.rev})),'NOT_FOUND','a pinned alias or superseded predecessor of an alias cannot create a task');
  eq(code(await h.http('POST','/japan/preview',input(r))),'NOT_FOUND','a pinned alias cannot be previewed as the original active entity');
 }
 // Retirement between validation and the first snapshot commit must not create a task or snapshot.
 const learner='m21-retirement-race';h.faults.beforeBatch=()=>{h.faults.beforeBatch=null;h.sql.prepare("UPDATE ref_items SET state='retired' WHERE kind='jp_school' AND id=? AND rev=2").run(school);};
 eq(code(await h.http('POST','/workspace/skills/add',{ref:oldRefs[0]},{owner:learner,idem:'m21-source-retirement-race'})),'VERSION_CONFLICT','commit guards stop a source withdrawn after validation');
 eq(h.sql.prepare('SELECT count(*) n FROM u_records WHERE owner=?').get(learner).n,0,'retirement race creates no private task or source snapshot');
 h.sql.prepare("UPDATE ref_items SET state='active' WHERE kind='jp_school' AND id=? AND rev=2").run(school);
 // A complete actual import omitting the entity retires its latest revision, blocking future new operations.
 const retiredBatch=(await h.ok('POST','/ref/imports',{label:'Synthetic actual retirement'})).batch;
 await h.ok('POST',`/ref/imports/${retiredBatch.id}/schools`,{schools:schools.filter(x=>x.id===other),sites:{[other]:{url:'https://www.niigata-u.ac.jp/',sourceUrl:null}},legacy:{}});
 await h.ok('POST',`/ref/imports/${retiredBatch.id}/labs`,{cards:[]});await h.ok('POST',`/ref/imports/${retiredBatch.id}/finish`,{complete:['jp_school','jp_lab']});
 for(const r of oldRefs){
  eq(code(await h.http('POST','/workspace/skills/add',{ref:r},{idem:'m21-retired-add-'+r.kind})),'NOT_FOUND','retired latest entity blocks a new historical plus');
  eq(code(await h.http('POST','/japan/preview',input(r))),'NOT_FOUND','retired latest entity blocks historical preview');
  eq(code(await h.http('POST','/japan/start',input(r),{idem:'m21-retired-start-'+r.kind})),'NOT_FOUND','retired latest entity blocks a new historical start');
 }
 saved=await h.ok('GET','/library/saved');ok(saved.items.every(x=>x.state==='retired'&&x.revision===1),'saved sources accurately report entity retirement while retaining the chosen revision');
 const existing=saved.items[0].resume;ok(existing,'existing private work stays linked after source retirement');
 eq((await h.ok('GET','/guidance/'+existing.id)).plan.japan.refs[0].rev,1,'source retirement never rewrites or destroys existing learner work');
 eq(h.sql.prepare('SELECT count(*) n FROM u_ledger').get().n,0,'fixed references incur no model usage');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,realNetworkRequests:0,productionWrites:0}));
}finally{h.cleanup();}
