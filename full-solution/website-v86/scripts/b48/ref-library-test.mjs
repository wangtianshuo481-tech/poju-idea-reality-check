// 日本升学资料库 (2026-11-16): import, repeat import, a changed batch, a retired record, the problem list, search and the
// operator rule — with a small synthetic package shaped like the real one (schools.json / school-sites.json /
// legacy-schools.json / lab-cards.json / discovery-sources.json). With REF_DATA_DIR set to the real package's
// 数据/机器可读 folder it also imports the real files and checks their counts.
// In-memory database, synthetic identity and clock; no network, no model.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let now=Date.parse('2026-11-16T03:00:00.000Z');const clock={now:()=>now};
const ENV={ISLAND_ALLOWED_ACCOUNTS:'operator-a,learner-b'};
const h=await createUnifiedHost({owner:'operator-a',clock});h.state.env={...h.state.env,...ENV};
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};

const SCHOOLS=[
 {id:'F101110100010',name:'北海道大学',prefectureCode:'01',prefecture:'北海道',ownership:'national'},
 {id:'F113310103000',name:'例示工科大学',prefectureCode:'13',prefecture:'東京',ownership:'private'},
 {id:'F127210111989',name:'大阪公立大学',prefectureCode:'27',prefecture:'大阪',ownership:'public'},
 {id:'F127210107878',name:'大阪市立大学',prefectureCode:'27',prefecture:'大阪',ownership:'public'},
 {id:'F127210107887',name:'大阪府立大学',prefectureCode:'27',prefecture:'大阪',ownership:'public'},
 {id:'F115110105046',name:'新潟大学',prefectureCode:'15',prefecture:'新潟',ownership:'national'},
 {id:'BAD',name:'壊れた行',prefectureCode:'99',prefecture:'?',ownership:'national'},
];
const SITES={F101110100010:{sourceUrl:'https://www.dnc.ac.jp/kyotsu/daigaku_jouhou.html',url:'https://www.hokudai.ac.jp/'},
 F113310103000:{sourceUrl:'',url:'http://www.example-kodai.ac.jp/'},
 F127210111989:{sourceUrl:'https://www.dnc.ac.jp/kyotsu/daigaku_jouhou.html',url:'https://www.omu.ac.jp/'},
 F115110105046:{sourceUrl:'https://ror.org/04ww21r56',url:'https://www.niigata-u.ac.jp/'}};
const LEGACY={F127210107878:'F127210111989',F127210107887:'F127210111989'};
const CARDS=[
 {id:'niigata-optical-properties',university:'新潟大学',name:'光物性研究室',field:'光电材料 · 半导体薄膜',scope:'工学部材料科学项目的研究室主页。',url:'https://www.eng.niigata-u.ac.jp/~tsuboi/',admissionsUrl:'https://www.ias.niigata-u.ac.jp/admissions/guidelines/',kind:'lab',checkedOn:'2026-11-16'},
 {id:'hokudai-eng-directory',university:'北海道大学',name:'工学研究院 研究室一覧',field:'工学',scope:'研究室目录。',url:'https://www.eng.hokudai.ac.jp/',admissionsUrl:'',kind:'directory',checkedOn:'2026-11-16'},
 {id:'unknown-school-lab',university:'どこにもない大学',name:'X研究室',field:'',scope:'',url:'https://x.example.jp/',admissionsUrl:'',kind:'lab',checkedOn:''},
 {id:'no-url-lab',university:'新潟大学',name:'Y研究室',field:'',scope:'',url:'',kind:'lab',checkedOn:'2026-11-16'},
];
const DOC={schemaVersion:1,coverage:'收录已确认的入口和使用范围。',usageDefinitions:{'open-data':'按许可导入事实字段。','link-only':'平台保存链接和自编来源说明。'},evidenceRules:['学校身份以文部科学省台账为基础。'],
 sources:[{id:'mext-school-codes',category:'open-data',title:'文部科学省 学校コード',titleZh:'日本学校代码表',url:'https://www.mext.go.jp/b_menu/toukei/mext_01087.html',publisher:'文部科学省',authority:'primary',usage:'open-data',scope:'学校ID。',limitations:'暂定版。',checkedOn:'2026-11-16'},
  {id:'jasso-search',category:'institution-search',title:'JASSO 学校検索',url:'https://www.jasso.go.jp/',publisher:'JASSO',authority:'primary',usage:'mystery-use',scope:'',limitations:'',checkedOn:''}]};

async function importAll(label,{schools=SCHOOLS,sites=SITES,legacy=LEGACY,cards=CARDS,doc=DOC,complete=['jp_school','jp_lab','jp_source']}={}){
 const b=(await h.ok('POST','/ref/imports',{label})).batch;
 const r={schools:await h.ok('POST',`/ref/imports/${b.id}/schools`,{schools,sites,legacy}),labs:await h.ok('POST',`/ref/imports/${b.id}/labs`,{cards}),sources:await h.ok('POST',`/ref/imports/${b.id}/sources`,{doc})};
 r.finish=(await h.ok('POST',`/ref/imports/${b.id}/finish`,{complete})).batch;return r;}

// ——— first import ———
let r=await importAll('第 1 批');
eq([r.schools.received,r.schools.imported,r.schools.added],[7,6,6],'7 school rows sent, the broken one left out, 6 added');
ok(r.schools.problems.some(p=>p.id==='BAD'&&p.code==='invalid'),'the broken row is in the problem list');
ok(r.schools.problems.some(p=>p.id==='F113310103000'&&p.code==='missing_source'),'a site entry without its source is kept and reported');
eq([r.labs.imported,r.labs.added],[3,3],'3 lab cards imported; the one with no page is not');
ok(r.labs.problems.some(p=>p.id==='no-url-lab'&&p.code==='missing_source')&&r.labs.problems.some(p=>p.id==='unknown-school-lab'&&p.code==='note'),'no page → left out; a university not in the list → kept, not linked');
eq([r.sources.imported,r.sources.problems.map(p=>p.code).sort()],[2,['missing_source','note']],'2 sources; one has no check date and an undefined use');
eq(r.finish.report.counts,{jp_school:{active:6,retired:0,revisions:6},jp_lab:{active:3,retired:0,revisions:3},jp_source:{active:2,retired:0,revisions:2}},'what the library holds after the first batch');

// ——— the same data again: nothing new ———
now+=60_000;r=await importAll('第 1 批（重复）');
eq([r.schools.added,r.schools.modified,r.schools.unchanged,r.labs.unchanged,r.sources.unchanged],[0,0,6,3,2],'the same records again add nothing');
eq(r.finish.report.counts.jp_school,{active:6,retired:0,revisions:6},'counts are the same before and after');

// ——— reading ———
let st=await h.ok('GET','/ref/stats');
eq([st.counts.jp_school.active,st.prefectures['27'],st.ownership.national,st.legacy,st.labKinds.lab,st.labKinds.directory],[6,3,2,2,2,1],'counts by prefecture, type, merged schools and card kind');
let s=await h.ok('GET','/ref/search?kind=jp_school&q='+encodeURIComponent('大阪市立大学'));
eq([s.total,s.items[0].id,s.items[0].successor.name,s.items[0].successor.site.url],[1,'F127210107878','大阪公立大学','https://www.omu.ac.jp/'],'a merged school points to the school that took it over');
s=await h.ok('GET','/ref/search?kind=jp_school&pref=27&own=public');eq(s.total,3,'by prefecture and type');
s=await h.ok('GET','/ref/search?kind=jp_school&q=F115110105046');eq([s.items[0].data.name,s.items[0].labs],['新潟大学',1],'by school code, with its lab cards counted');
s=await h.ok('GET','/ref/search?kind=jp_school&q='+encodeURIComponent('工科'));eq([s.items[0].data.site.url,s.items[0].data.site.sourceUrl],['http://www.example-kodai.ac.jp/',null],'an http:// entry stays http://; no source → null');
s=await h.ok('GET','/ref/search?kind=jp_lab&q='+encodeURIComponent('薄膜'));eq([s.total,s.items[0].school.name,s.items[0].data.admissionsUrl],[1,'新潟大学','https://www.ias.niigata-u.ac.jp/admissions/guidelines/'],'a lab card by field, with its school');
s=await h.ok('GET','/ref/search?kind=jp_lab&lkind=directory');eq(s.items.map(x=>x.id),['hokudai-eng-directory'],'directory cards apart from single labs');
s=await h.ok('GET','/ref/search?kind=jp_source&cat=open-data');eq([s.items[0].data.usageText,s.items[0].data.checkedOn],['按许可导入事实字段。','2026-11-16'],'a source says what it may be used for and when it was checked');
s=await h.ok('GET','/ref/search?kind=jp_source&q=jasso');eq(s.items[0].data.usage,'link-only','an undefined use is read as link only');
s=await h.ok('GET','/ref/search?kind=jp_school&q='+encodeURIComponent('100%_'));eq(s.total,0,'% and _ are plain text in a search');
// a learner reads, but does not import
eq((await h.ok('GET','/ref/stats',undefined,{owner:'learner-b'})).canImport,false,'the learner reads the library');
eq(await code(h.ok('POST','/ref/imports',{label:'x'},{owner:'learner-b'})),'FORBIDDEN','and may not import');
eq(await code(h.ok('POST','/ref/imports',{label:'x'},{demo:true})),'FORBIDDEN','nor may the sample space');

// ——— a changed batch: one school renamed, one lab card gone ———
now+=60_000;
const renamed=SCHOOLS.map(x=>x.id==='F113310103000'?{...x,name:'例示工科大学（新）'}:x);
r=await importAll('第 2 批',{schools:renamed,cards:CARDS.filter(x=>x.id!=='hokudai-eng-directory')});
eq([r.schools.modified,r.schools.unchanged,r.finish.report.retired.jp_lab],[1,5,1],'one school changed, one lab card no longer in the batch');
let one=await h.ok('GET','/ref/items/jp_school/F113310103000');
eq([one.item.rev,one.item.data.name,one.revisions.map(x=>x.state)],[2,'例示工科大学（新）',['superseded','active']],'the change is a new revision; the old one stays');
eq((await h.ok('GET','/ref/items/jp_school/F113310103000?rev=1')).item.data.name,'例示工科大学','a task can still open the revision it used');
eq((await h.ok('GET','/ref/search?kind=jp_lab&lkind=directory')).total,0,'a retired card is not offered');
eq((await h.ok('GET','/ref/items/jp_lab/hokudai-eng-directory')).item.state,'retired','but can still be read');
// it comes back the next time
now+=60_000;r=await importAll('第 3 批',{schools:renamed});eq([r.labs.restored,r.labs.added],[1,0],'a card that returns is restored, not duplicated');
// a partial batch retires nothing
now+=60_000;r=await importAll('只更新来源',{complete:[]});eq(r.finish.report.retired,{},'a batch that is not complete retires nothing');
eq(await code(h.ok('POST',`/ref/imports/${r.finish.id}/schools`,{schools:SCHOOLS})),'STATE_CONFLICT','a finished batch takes no more data');
const list=(await h.ok('GET','/ref/imports')).batches;eq(list.length,5,'every batch is listed with its report');

// ——— the real package, when given ———
let real=null;
if(process.env.REF_DATA_DIR){const D=process.env.REF_DATA_DIR,J=f=>JSON.parse(readFileSync(join(D,f),'utf8'));
 const h2=await createUnifiedHost({owner:'operator-a',clock});h2.state.env={...h2.state.env,...ENV};
 const run=async label=>{const b=(await h2.ok('POST','/ref/imports',{label})).batch;const x={schools:await h2.ok('POST',`/ref/imports/${b.id}/schools`,{schools:J('schools.json'),sites:J('school-sites.json'),legacy:J('legacy-schools.json')}),labs:await h2.ok('POST',`/ref/imports/${b.id}/labs`,{cards:J('lab-cards.json')}),sources:await h2.ok('POST',`/ref/imports/${b.id}/sources`,{doc:J('discovery-sources.json')})};x.finish=(await h2.ok('POST',`/ref/imports/${b.id}/finish`,{complete:['jp_school','jp_lab','jp_source']})).batch;return x;};
 const a=await run('真实资料包');const b=await run('真实资料包（重复）');const st2=await h2.ok('GET','/ref/stats');
 eq([a.schools.imported,a.labs.imported,a.sources.imported],[825,36,110],'the real package: 825 schools, 36 lab cards, 110 sources');
 eq([b.schools.added,b.labs.added,b.sources.added],[0,0,0],'importing it again adds nothing');
 eq(Object.keys(st2.prefectures).length,47,'47 prefectures');
 const sites=(await h2.ok('GET','/ref/search?kind=jp_school&limit=1')).total;eq(sites,825,'every school is searchable');
 real={counts:st2.counts,legacy:st2.legacy,problems:Object.fromEntries(Object.entries(a.finish.report.parts).map(([k,v])=>[k,v.problems.reduce((m,p)=>(m[p.code]=(m[p.code]??0)+1,m),{})]))};
}
console.log(JSON.stringify({passed:true,checks,real,realProviderCalls:0,networkRequests:0}));
