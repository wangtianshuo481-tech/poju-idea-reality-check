// Real source data + isolated SQLite/API harness; no production writes or network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const {resolveUniversityQuery,academicTermForms,foldAcademicSearch}=await import('../../lib/unified/university-search.ts');
const {facultySearch,facultyRecord,facultyReferenceId}=await import('../../lib/server/unified/faculty-pilot.ts');

const data=JSON.parse(readFileSync(new URL('../../lib/unified/university-search-data.json',import.meta.url),'utf8'));
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const niigata='F115110105046',tokyo='F113110102700',information='F112310102538',higashiosaka='F127310108278';
const groups=[
 [niigata,['新泻大学','新潟大学','Niigata University','NiigataUniversity','ＮＩＩＧＡＴＡ　ＵＮＩＶＥＲＳＩＴＹ']],
 [tokyo,['东京大学','東京大学','東京大學','The University of Tokyo','University of Tokyo','UniversityofTokyo','東大']],
 [information,['东京信息大学','東京情報大学','東京資訊大學','Tokyo University of Information Sciences','TokyoInformationUniversity']],
];
for(const [code,queries] of groups)for(const q of queries)eq(resolveUniversityQuery(q).schoolCodes,[code],q+' resolves to stable school code');
eq(resolveUniversityQuery('東大阪大学').schoolCodes,[higashiosaka],'a longer Japanese name is never interpreted as the 東大 abbreviation');
eq(resolveUniversityQuery('東大附属').schoolCodes,[],'short abbreviation cannot consume an adjacent word');
eq(resolveUniversityQuery('xNiigataUniversityx').schoolCodes,[],'English alias has word boundaries');
eq(resolveUniversityQuery('东京大学物理').remainder,'物理','unspaced CJK topic survives institution resolution');
eq(resolveUniversityQuery('University of Tokyo optics').remainder,'optics','English topic survives institution resolution');
eq(resolveUniversityQuery('Niigata University 100%_').remainder,'100%_','literal wildcard characters survive institution resolution');
eq(resolveUniversityQuery('西西大学').schoolCodes,[],'unidentified spoken university name is not guessed');
for(const school of data.schools){
 ok(resolveUniversityQuery(school.ja).schoolCodes.includes(school.code),'every original Japanese name retains its code');
 if(school.en)ok(resolveUniversityQuery(school.en).schoolCodes.includes(school.code),'every pinned NIC English name retains its code');
 for(const name of Object.values(school.labels??{}))ok(resolveUniversityQuery(name).schoolCodes.includes(school.code),'every checked Chinese label retains its code');
}
eq(foldAcademicSearch('東京大學'),foldAcademicSearch('东京大学'),'Chinese/Japanese glyph equivalence');
ok(academicTermForms('计算机').includes('計算機'),'Chinese topic can match stored Japanese glyphs');
eq(academicTermForms('１００％＿'),['100%_'],'query variants never erase punctuation into a broader search');

const h=await createUnifiedHost({owner:'m14-operator'});
h.state.env={...h.state.env,ISLAND_ALLOWED_ACCOUNTS:'m14-operator,m14-student'};
try{
 const root=new URL('../../lib/server/unified/ref-catalog-payload/',import.meta.url),manifest=JSON.parse(readFileSync(new URL('manifest.json',root),'utf8'));
 const rows=manifest.chunks.flatMap(chunk=>JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL(chunk.path+'.b64',root),'utf8'),'base64'))));
 const schools=rows.filter(row=>row.kind==='jp_school'&&row.state==='active').map(row=>{const d=JSON.parse(row.data);return{id:d.code,name:d.name,prefectureCode:d.prefectureCode,prefecture:d.prefecture,ownership:d.ownership};});
 eq(schools.length,825,'test imports the actual 825 original identities');
 const batch=(await h.ok('POST','/ref/imports',{label:'m14 isolated real university names'})).batch;
 await h.ok('POST',`/ref/imports/${batch.id}/schools`,{schools,sites:{},legacy:{}});
 const cards=[
  ['m14-niigata-computing','新潟大学','計算機研究室','計算機 optics'],
  ['m14-tokyo-computing','東京大学','計算機研究室','計算機 optics'],
  ['m14-information-computing','東京情報大学','情報研究室','計算機'],
  ['m14-higashiosaka','東大阪大学','比較研究室','比較'],
 ].map(([id,university,name,field])=>({id,university,name,field,scope:'Isolated test fixture',url:'https://example.ac.jp/'+id,admissionsUrl:'',kind:'lab',checkedOn:'2026-11-18'}));
 await h.ok('POST',`/ref/imports/${batch.id}/labs`,{cards});
 await h.ok('POST',`/ref/imports/${batch.id}/finish`,{complete:[]});
 // Warm the existing roster seed before recording immutable data. Search aliases never create revisions.
 await h.ok('GET','/ref/stats');
 const fingerprint=()=>JSON.stringify(h.sql.prepare('SELECT kind,id,rev,hash,data,search,facets FROM ref_items ORDER BY kind,id,rev').all());
 const before=fingerprint();
 const search=(kind,q,extra={})=>h.ok('GET','/ref/search?'+new URLSearchParams({kind,q,...extra}));
 for(const [code,queries] of groups)for(const q of queries){
  const result=await search('jp_school',q);
  eq([result.total,result.items[0]?.id],[1,code],q+' returns the actual university through API');
 }
 for(const q of ['新泻','新潟','Niigata'])ok((await search('jp_school',q)).items.some(x=>x.id===niigata),q+' partial search includes Niigata without forcing a unique geographic match');
 eq((await search('jp_school','東大')).items.map(x=>x.id),[tokyo],'東大 does not return 東大阪大学');
 eq((await search('jp_school','東大阪大学')).items.map(x=>x.id),[higashiosaka],'東大阪大学 stays reachable');
 eq((await search('jp_school','东京大学',{school:niigata})).total,0,'selected-school filter intersects a resolved university');
 eq((await search('jp_school','东京大学',{school:tokyo})).total,1,'same selected-school filter keeps the match');
 for(const q of ['新泻大学','NiigataUniversity','新潟大学']){
  const result=await search('jp_lab',q+' 计算机');
  eq(result.items.map(x=>x.id),['m14-niigata-computing'],q+' scopes labs and retains the translated-glyph topic');
 }
 eq((await search('jp_lab','东京大学計算機')).items.map(x=>x.id),['m14-tokyo-computing'],'unspaced CJK school+topic matches its own lab');
 const informationLabs=await search('jp_lab','TokyoInformationUniversity');
 ok(informationLabs.items.some(x=>x.id==='m14-information-computing')&&informationLabs.items.every(x=>x.data.schoolCode===information),'English information university scopes labs');
 eq((await search('jp_lab','University of Tokyo optics',{school:niigata})).total,0,'explicit lab school cannot be broadened by query alias');
 eq((await search('jp_lab','University of Tokyo missing-topic')).total,0,'institution alias does not discard unmatched topic');
 eq((await search('jp_lab','Niigata University 100%_')).total,0,'scoped LIKE search treats wildcard syntax literally');
 eq((await search('jp_school','100%_')).total,0,'existing literal wildcard protection remains');
 eq((await search('jp_school',"' OR 1=1 --")).total,0,'query remains a bound value');
 eq((await h.http('GET','/ref/search?'+new URLSearchParams({kind:'jp_school',q:'x'.repeat(101)}))).status,400,'API query length limit remains');
 const profile=facultyReferenceId('811',niigata);
 for(const q of ['新泻大学 坪井望','新潟大学坪井望','NiigataUniversity Nozomu Tsuboi']){
  const result=await search('jp_faculty',q);
  eq(result.items.map(x=>x.id),[profile],q+' scopes faculty and retains the person name');
 }
 eq((await search('jp_faculty','新泻大学 坪井望',{school:tokyo})).total,0,'explicit faculty school intersects alias school');
 const person=(await facultyRecord(profile)).data;
 const additional=[{kind:'jp_faculty',id:'jp-faculty-m14-information',rev:1,batch:'isolated-fixture',updatedAt:'2026-11-18T00:00:00Z',
  data:{...person,name:'検証教授',schoolCode:information,university:'東京情報大学',skill:{...person.skill,id:'jp-faculty-m14-information'}}}];
 eq(facultySearch({q:'东京信息大学 検証教授',limit:20,offset:0},additional).items.map(x=>x.id),['jp-faculty-m14-information'],'same resolver scopes additional roster faculty');
 eq(facultySearch({q:'TokyoInformationUniversity 検証教授',school:niigata,limit:20,offset:0},additional).total,0,'additional faculty never escape an explicit selected school');
 const first=await search('jp_lab','新泻大学',{limit:1,offset:0}),after=await search('jp_lab','新泻大学',{limit:1,offset:1});
 eq([first.total,after.total,after.items.length],[1,1,0],'pagination total and final empty page remain consistent');
 eq(fingerprint(),before,'search leaves all original revisions, hashes, source text and stored indices unchanged');
 eq((await search('jp_school','东京大学')).items[0].data.name,'東京大学','display keeps the original official Japanese name');
 console.log(JSON.stringify({passed:true,checks,coverage:data.coverage,productionWrites:0,networkRequests:0}));
}finally{h.cleanup();}
