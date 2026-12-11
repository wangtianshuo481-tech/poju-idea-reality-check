import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createUnifiedHost} from '../b34/unified-host.mjs';

const h=await createUnifiedHost();
const {facultyDiscovery,facultyRecord,facultyReferenceId}=await import('../../lib/server/unified/faculty-pilot.ts');
const local='F115110105046',osaka='F127110107852',tohoku='F104110100856';
const masterEvidence='named-master-guidance',labEvidence='exact-linked-lab';
const known={
 [local]:['100000281','100000511','100000582','100000638','100000664','100000734','100000736','200000921','200001357','200001493','200002761','283','370','527','583','728','811','920','936','967'],
 [osaka]:['1ac1d42d2bae413c','2a5b5d8858cb3ffb','86bdc2b99fcbf6b2','91996af41f128848','a69e091dc2d131f2','b0e8890ffe248b57','c8e7ef1788069a17'],
 [tohoku]:['12bb18f99d05bc545a10420229807c13','3726eda33ad28cba2ade386c13d8e821','3924d586056cf5c56f13d5f04a8bc19b','4586e7a1fb0ccd13c8915e9afc2397ba','705cb5840b46b44893ef98015d4623e7','de89e708d563605043e11fae915937e5'],
};
let checks=0;
const eq=(actual,expected,why)=>{assert.deepEqual(actual,expected,why);checks++;};
const ok=(value,why)=>{assert.ok(value,why);checks++;};
const search=(params={})=>h.ok('GET','/ref/search?'+new URLSearchParams({kind:'jp_faculty',...params}));
const expectId=async(q,profileId,school=local)=>eq((await search({q,school})).items[0]?.id,facultyReferenceId(profileId,school),q+' finds the same profile');

try{
 const stats=await h.ok('GET','/ref/stats');
 const full=[];
 for(let offset=0;offset<stats.facultyCount;offset+=10){
  const page=await search({offset,limit:10});
  eq(page.total,stats.facultyCount,'pagination total is for all matches');
  full.push(...page.items);
 }
 eq([...new Set(full.map(x=>x.id))].length,stats.facultyCount,'pagination has no duplicates or dropped IDs');
 eq((await search({limit:10,offset:stats.facultyCount})).items.length,0,'a page after the end is empty');

 const released=Object.entries(known).flatMap(([code,ids])=>ids.map(id=>facultyReferenceId(id,code))).sort();
 const hashes=await Promise.all(released.map(async id=>[id,(await facultyRecord(id,1))?.hash]));
 eq(createHash('sha256').update(JSON.stringify(hashes)).digest('hex'),'a9ba752a15942191d46de9b45b11b731caf3b4a5f88d60e63946b04e78a30a04',
  'the published 33 identities and original fingerprints remain intact');

 const {clusters,evidence}=stats.facultyFacets;
 eq(clusters.reduce((sum,x)=>sum+x.count,0),full.length,'all profiles belong to exactly one discovery cluster');
 for(const facet of clusters){
  const rows=full.filter(r=>r.discovery.cluster===facet.id);
  eq(rows.length,facet.count,facet.id+' has the same statistics and item discovery labels');
  eq((await search({cluster:facet.id,limit:1,offset:1})).total,rows.length,facet.id+' counts all matched results in paged search');
  for(const [school,count] of Object.entries(facet.schools)){
   eq((await search({school,cluster:facet.id})).total,count,facet.id+' reports exact per-school counts');
  }
 }
 for(const id of [masterEvidence,labEvidence]){
  const rows=full.filter(r=>r.discovery.evidence.includes(id));
  eq((await search({facultyEvidence:id,limit:2})).total,rows.length,id+' results are deduced from actual linked evidence');
  eq(evidence[id].count,rows.length,id+' statistics match search results');
  for(const {code} of stats.facultySchools){
   const filtered=await search({school:code,facultyEvidence:id});
   eq(filtered.total,evidence[id].schools[code]??0,id+' per-school count agrees with the evidence filter');
   ok(filtered.items.every(x=>x.data.schoolCode===code&&x.discovery.evidence.includes(id)),'every returned person meets the scope and evidence');
  }
 }
 const scoped=await search({school:local,facultyEvidence:labEvidence,cluster:'optics-electronics',q:'坪井望'});
 eq(scoped.items.map(x=>x.id),[facultyReferenceId('811',local)],'name, institution, field group and documented lab intersect');
 const item=await h.ok('GET',`/ref/items/jp_faculty/${scoped.items[0].id}?rev=1`);
 eq(item.item.discovery,scoped.items[0].discovery,'search and pinned profile use the same discovery metadata');
 const unsupported='https://www.kyoto-u.ac.jp/';
 const altered={...item.item.data,labEvidenceUrl:unsupported};
 ok(!facultyDiscovery(altered).evidence.includes(labEvidence),'an ID without a matching university source cannot claim an exact lab link');

 await expectId('坪井　望','811');
 await expectId('ﾂﾎﾞｲ ﾉｿﾞﾑ','811');
 await expectId('つぼいのぞむ','811');
 await expectId('ＴＳＵＢＯＩ Ｎｏｚｏｍｕ','811');
 await expectId('Nozomu Tsuboi','811');
 await expectId('Kōro Kazuhiro','283');
 await expectId('Kouro Kazuhiro','283');
 await expectId('Ohshima Takuya','728');
 await expectId('Oshima Takuya','728');
 await expectId('なかむら りょうた','200001493');
 await expectId('Higurashi Eiji','de89e708d563605043e11fae915937e5',tohoku);

 for(const query of ['kind=jp_faculty&cluster=invalid','kind=jp_faculty&facultyEvidence=invalid','kind=jp_faculty&ev=official-detail','kind=jp_lab&facultyEvidence=exact-linked-lab','kind=jp_school&cluster=optics-electronics']){
  eq((await h.http('GET','/ref/search?'+query)).status,400,'invalid facet or use on another catalog is refused');
 }
 eq((await h.ok('GET','/ref/search?kind=jp_lab&ev=official-detail')).kind,'jp_lab','the original lab evidence parameter is preserved');
 console.log(JSON.stringify({passed:true,checks,faculty:stats.facultyCount,schools:stats.facultySchools.length,facets:stats.facultyFacets,productionWrites:0}));
}finally{h.cleanup();}
