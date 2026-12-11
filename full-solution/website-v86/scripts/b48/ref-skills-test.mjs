// 日本大学与研究室逐个独立 Skill (续五, 2026-11-16): the chunked import of SKILL.md files into the shared library — school
// merge, lab records by Skill ID, directories, the mapping of an old lab card to its Skill, search by Japanese name,
// alias and Skill ID, same-name labs told apart, the same chunk again (answered from its record), a chunk that fails and
// is sent again, a labelled test change batch (add, change, retire, old revision still readable), and D1's 100 bound
// values a statement. With REF_SKILLS_DIR (the unpacked package) and REF_BASE_DB (a data copy's D1 file, read only) it
// also loads the real library and imports all 6,185 real Skills twice.
// In-memory database, synthetic identity and clock; no network, no model.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let now=Date.parse('2026-11-16T09:00:00.000Z');const clock={now:()=>now};
const ENV={ISLAND_ALLOWED_ACCOUNTS:'operator-a,learner-b'};
const sha=b=>createHash('sha256').update(b).digest('hex');
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};
/** D1 takes at most 100 bound values a statement: every statement the server makes is checked. */
function guardParams(h){let max=0;const orig=h.db.prepare.bind(h.db);h.db.prepare=q=>{const st=orig(q);const b=st.bind.bind(st);st.bind=(...v)=>{max=Math.max(max,v.length);if(v.length>100)throw new Error(`more than 100 bound values (${v.length}): ${q.slice(0,80)}`);return b(...v);};return st;};return()=>max;}

async function newHost(){const h=await createUnifiedHost({owner:'operator-a',clock});h.state.env={...h.state.env,...ENV};return h;}

// ——— a small package shaped like the real one ———————————————————————————————————————————
const SCHOOLS=[
 {id:'F115110105046',name:'新潟大学',prefectureCode:'15',prefecture:'新潟',ownership:'national'},
 {id:'F101110100010',name:'北海道大学',prefectureCode:'01',prefecture:'北海道',ownership:'national'},
 {id:'F127210111989',name:'大阪公立大学',prefectureCode:'27',prefecture:'大阪',ownership:'public'},
 {id:'F127210107878',name:'大阪市立大学',prefectureCode:'27',prefecture:'大阪',ownership:'public'},
];
const SITES={F115110105046:{sourceUrl:'https://ror.org/04ww21r56',url:'https://www.niigata-u.ac.jp/'},F101110100010:{sourceUrl:'https://www.dnc.ac.jp/kyotsu/daigaku_jouhou.html',url:'https://www.hokudai.ac.jp/'},F127210111989:{sourceUrl:'https://www.dnc.ac.jp/',url:'https://www.omu.ac.jp/'}};
const LEGACY={F127210107878:'F127210111989'};
const CARDS=[
 {id:'niigata-optical-properties',university:'新潟大学',name:'光物性研究室',field:'光电材料',scope:'研究室主页。',url:'https://www.eng.niigata-u.ac.jp/~tsuboi/',admissionsUrl:'https://www.niigata-u.ac.jp/admissions/',kind:'lab',checkedOn:'2026-11-15'},
 {id:'hokkaido-information',university:'北海道大学',name:'大学院情報科学院 コース・分野一覧',field:'情報',scope:'目录。',url:'https://www.ist.hokudai.ac.jp/divisions/',admissionsUrl:'',kind:'directory',checkedOn:'2026-11-15'},
];
const DOC={coverage:'测试。',usageDefinitions:{'link-only':'只保存链接。'},sources:[{id:'mext-school-codes',category:'open-data',title:'学校コード',url:'https://www.mext.go.jp/b_menu/toukei/mext_01087.html',publisher:'文部科学省',authority:'primary',usage:'link-only',scope:'ID',limitations:'',checkedOn:'2026-11-16'}]};

function skillMd({id,code,entity,evidence,title,when='何时使用的说明。',confirmed=[],steps=['第一步。','第二步。'],standard=['交付一页简报。','学生原话和官方事实分开。'],sources}){
 return `---\nname: ${id}\ndescription: "${when}"\nmetadata:\n  version: "2026-11-16"\n  school_code: "${code}"\n  entity_key: "${id.replace(/^jp-(lab|university)-/,'')}"\n  evidence_depth: "${evidence}"\n---\n\n# ${title}\n\n学校：x（${code}）\n核对日期：2026-11-16（日本时间）\n\n## 何时使用\n\n${when}\n\n## 这次已确认到哪里\n\n- 实体：${entity}\n${confirmed.map(x=>'- '+x).join('\n')}\n\n## 工作步骤\n\n${steps.map((x,i)=>`${i+1}. ${x}`).join('\n')}\n\n## 交付与完成标准\n\n${standard.join('\n\n')}\n\n## 官方出处\n\n${sources.map(s=>`- ${s.role} · [${s.title}](<${s.url}>)`).join('\n')}\n`;
}
function row(x){const md=x.md??skillMd(x);return{id:x.id,category:x.category,schoolCode:x.code,university:x.university,entity:x.entity,evidence:x.evidence,checkedOn:'2026-11-16',mainUrl:x.mainUrl??'',path:`skills/${x.id}/SKILL.md`,markdown:md,sha256:sha(md)};}
const U_NIIGATA={id:'jp-university-f115110105046',category:'university',code:'F115110105046',university:'新潟大学',entity:'新潟大学',evidence:'institution-record',title:'新潟大学 升学资料核对',mainUrl:'https://www.niigata-u.ac.jp/',
 sources:[{role:'identity',title:'学校コード',url:'https://www.mext.go.jp/b_menu/toukei/mext_01087.html'},{role:'university',title:'新潟大学 机构入口',url:'https://www.niigata-u.ac.jp/'},{role:'directory',title:'工学部 研究室一覧',url:'https://www.eng.niigata-u.ac.jp/labs/'}]};
const U_HOKUDAI={id:'jp-university-f101110100010',category:'university',code:'F101110100010',university:'北海道大学',entity:'北海道大学',evidence:'institution-record',title:'北海道大学 升学资料核对',mainUrl:'https://www.hokudai.ac.jp/',
 sources:[{role:'university',title:'北海道大学 机构入口',url:'https://www.hokudai.ac.jp/'},{role:'directory',title:'大学院情報科学院 コース・分野一覧',url:'https://www.ist.hokudai.ac.jp/divisions/'},{role:'admissions',title:'校方招生入口',url:'https://www.ist.hokudai.ac.jp/examinfo/'}]};
const U_OSAKA_CITY={id:'jp-university-f127210107878',category:'university',code:'F127210107878',university:'大阪市立大学',entity:'大阪市立大学',evidence:'institution-record',title:'大阪市立大学 升学资料核对',mainUrl:'https://www.osaka-cu.ac.jp/',
 sources:[{role:'history',title:'大阪公立大学 沿革',url:'https://www.omu.ac.jp/about/history/'}]};
const lab=(id,code,university,entity,evidence,field,research,extra={})=>({id,category:'lab',code,university,entity,evidence,title:`${entity} · ${university}`,confirmed:[`研究领域线索：${field}`,`校方出处范围：${evidence==='official-detail'?'已核对校方具名的独立研究室条目。':'只核到校方目录中的列名。'}`,...(extra.path?[`目录内定位：${extra.path}`]:[])],
 sources:[{role:'research',title:`${entity} 研究入口`,url:research},{role:'admissions',title:'招生入口',url:'https://www.niigata-u.ac.jp/admissions/'},{role:'university',title:`${university} 机构入口`,url:'https://www.niigata-u.ac.jp/'},...(extra.dir?[{role:'directory',title:'目录',url:extra.dir}]:[])],...extra});
const L_OPTICAL=lab('jp-lab-niigata-optical-properties','F115110105046','新潟大学','光物性研究室','official-detail','工学部 材料科学プログラム','https://www.eng.niigata-u.ac.jp/~tsuboi/');
const L_SAME1=lab('jp-lab-niigata-lab-design-a','F115110105046','新潟大学','システムデザイン研究室','official-directory','工学部 機械システム工学プログラム','https://www.eng.niigata-u.ac.jp/labs/',{dir:'https://www.eng.niigata-u.ac.jp/labs/',path:'工学部 → システムデザイン研究室'});
const L_SAME2=lab('jp-lab-niigata-lab-design-b','F115110105046','新潟大学','システムデザイン研究室','official-directory','創生学部 創生学修課程','https://www.create.niigata-u.ac.jp/labs/');
const L_BADCODE=lab('jp-lab-nowhere-lab-1','F999999999999','どこにもない大学','X研究室','official-detail','x','https://x.example.jp/');
const BROKEN={...lab('jp-lab-niigata-broken','F115110105046','新潟大学','壊れた研究室','official-detail','x','https://y.example.jp/'),md:'# no front matter\n'};
const SKILLS=[U_NIIGATA,U_HOKUDAI,U_OSAKA_CITY,L_OPTICAL,L_SAME1,L_SAME2,L_BADCODE,BROKEN];
const COVERAGE=[{code:'F115110105046',school:'新潟大学',prefecture:'新潟',skillId:U_NIIGATA.id,category:'verified-research-source',labs:3,directories:1,complete:'待逐院系对照',mainUrl:'https://www.niigata-u.ac.jp/',newLabs:2,detail:1,directoryListed:2},
 {code:'F101110100010',school:'北海道大学',prefecture:'北海道',skillId:U_HOKUDAI.id,category:'website-only',labs:0,directories:1,complete:'尚未入库独立研究室',mainUrl:'https://www.hokudai.ac.jp/',newLabs:0,detail:0,directoryListed:0}];
const RESEARCH=[{code:'F115110105046',school:'新潟大学',url:'https://www.eng.niigata-u.ac.jp/labs/',skills:2,detail:0,scope:'已收录可定位的条目，来源本身的完整性待对照'}];
const digestOf=rows=>sha(rows.map(r=>r.id+':'+r.sha256).join('\n'));
async function seedLibrary(h){
 const b=(await h.ok('POST','/ref/imports',{label:'学校名录'})).batch;
 await h.ok('POST',`/ref/imports/${b.id}/schools`,{schools:SCHOOLS,sites:SITES,legacy:LEGACY});
 await h.ok('POST',`/ref/imports/${b.id}/labs`,{cards:CARDS});await h.ok('POST',`/ref/imports/${b.id}/sources`,{doc:DOC});
 await h.ok('POST',`/ref/imports/${b.id}/finish`,{complete:['jp_school','jp_lab','jp_source']});
}
async function sendSkills(h,label,skills,{size=3,complete=[],cov=COVERAGE,res=RESEARCH}={}){
 const rows=[...skills.filter(x=>x.category==='university'),...skills.filter(x=>x.category!=='university')].map(row);
 const b=(await h.ok('POST','/ref/imports',{label})).batch;const out=[];
 for(let i=0,seq=0;i<rows.length;i+=size,seq++){const part=rows.slice(i,i+size);const codes=new Set(part.filter(r=>r.category==='university').map(r=>r.schoolCode));
  out.push(await h.ok('POST',`/ref/imports/${b.id}/skills`,{seq,of:Math.ceil(rows.length/size),digest:digestOf(part),rows:part,coverage:cov.filter(x=>codes.has(x.code)),research:res.filter(x=>codes.has(x.code))}));}
 const fin=(await h.ok('POST',`/ref/imports/${b.id}/finish`,{complete})).batch;return{batch:b.id,chunks:out,fin,rows};
}

// ——— first import ——————————————————————————————————————————————————————————————————
const h=await newHost();const maxParams=guardParams(h);
await seedLibrary(h);
now+=60_000;
let r=await sendSkills(h,'独立 Skill 第 1 批',SKILLS);
const sum=r.fin.report.parts.skills;
eq([sum.received,r.chunks.length],[8,3],'8 rows sent in 3 chunks');
const res=Object.assign({},...r.chunks.map(c=>c.chunk.results));
eq([res['jp-university-f115110105046'],res['jp-lab-niigata-optical-properties'],res['jp-lab-niigata-lab-design-a'],res['jp-lab-nowhere-lab-1'],res['jp-lab-niigata-broken']],['modified','added','added','invalid','invalid'],'per record: a school merged (new revision), labs added, a lab of an unknown school and a broken file left out');
eq(res['niigata-optical-properties'],'alias','the old card with the same official page is mapped to the Skill');
const probs=r.chunks.flatMap(c=>c.chunk.problems);
ok(probs.some(p=>p.id==='jp-lab-niigata-broken'&&/front matter/.test(p.message)),'a file without front matter is reported, not imported');
ok(probs.some(p=>p.id==='jp-lab-nowhere-lab-1'&&/不在资料库/.test(p.message)),'a school code not in the library is reported');
eq(r.fin.report.retired,{},'the first import merges: nothing retired');
ok(maxParams()<=100,'no statement had more than 100 bound values');

// school: identity kept, Skill and coverage merged
let one=await h.ok('GET','/ref/items/jp_school/F115110105046');
eq([one.item.rev,one.item.data.name,one.item.data.site.url,one.item.data.skill.id,one.item.data.skill.evidence,one.item.data.coverage.labs,one.item.data.researchSources.length],[2,'新潟大学','https://www.niigata-u.ac.jp/','jp-university-f115110105046','institution-record',3,1],'the school keeps its identity and site entry and gains its Skill, coverage and research sources');
eq((await h.ok('GET','/ref/items/jp_school/F115110105046?rev=1')).item.data.skill,undefined,'the revision before the Skill stays readable as it was');
eq([one.item.labCount,one.item.directoryCount],[3,1],'the school counts its lab Skills and its directory');
// the old lab card: an alias that points at the Skill; its first revision stays
one=await h.ok('GET','/ref/items/jp_lab/niigata-optical-properties');
eq([one.mergedInto,one.revisions.map(x=>x.state)],['jp-lab-niigata-optical-properties',['superseded','alias']],'the old card now points at its Skill');
eq((await h.ok('GET','/ref/items/jp_lab/niigata-optical-properties?rev=1')).item.data.name,'光物性研究室','a task that used the old card still opens it');
one=await h.ok('GET','/ref/items/jp_lab/jp-lab-niigata-optical-properties');
eq([one.item.data.aliases,one.item.data.evidence,one.item.data.skill.steps.length,one.item.data.field],[['niigata-optical-properties'],'official-detail',2,'工学部 材料科学プログラム'],'the lab Skill carries the old id, its evidence, its steps and its department');
// directories: an old card keeps its id; a new one gets a stable id
one=await h.ok('GET','/ref/items/jp_lab/hokkaido-information');
eq([one.item.rev,one.item.data.fromSkill,one.item.data.evidence,one.item.data.field],[2,'jp-university-f101110100010','official-directory','情報'],'the old directory card keeps its id and fields and gains the Skill that names it');
let s=await h.ok('GET','/ref/search?kind=jp_lab&lkind=directory&school=F115110105046');
eq([s.total,/^jp-dir-f115110105046-[0-9a-f]{12}$/.test(s.items[0].id),s.items[0].labsInDirectory],[1,true,1],'a new directory: a stable id from its address, and the lab Skills listed in it');
// search: Japanese name, Skill ID, old id, department; same-name labs told apart
s=await h.ok('GET','/ref/search?kind=jp_lab&lkind=lab&q='+encodeURIComponent('システムデザイン研究室'));
eq([s.total,s.items.map(x=>x.data.field).sort()],[2,['创生学部 創生学修課程'.replace('创','創'),'工学部 機械システム工学プログラム'].sort()],'two labs with the same name in one school are both found, with their departments');
eq(s.items[0].sameName.length,1,'each says there is another lab with the same name');
s=await h.ok('GET','/ref/search?kind=jp_lab&q=niigata-optical-properties');eq(s.items.map(x=>x.id),['jp-lab-niigata-optical-properties'],'the old card id finds the Skill (the alias is not listed twice)');
s=await h.ok('GET','/ref/search?kind=jp_school&q=jp-university-f101110100010');eq(s.items[0].id,'F101110100010','a university Skill ID finds its school');
s=await h.ok('GET','/ref/search?kind=jp_lab&ev=official-detail');eq(s.items.map(x=>x.id),['jp-lab-niigata-optical-properties'],'by evidence: labs checked to an official detail page');
s=await h.ok('GET','/ref/search?kind=jp_school&has=nolabs');eq(s.items.map(x=>x.id),['F101110100010','F127210107878'],'schools with a Skill but no lab Skill yet');
let st=await h.ok('GET','/ref/stats');
eq([st.counts.jp_lab.active,st.counts.jp_lab.alias,st.labEvidence['official-detail'],st.labEvidence['official-directory'],st.schoolSkills.skill],[5,1,1,4,3],'what the library holds: 3 lab Skills + 2 directories active, 1 alias');
eq(st.catalogSkillCounts,{school:3,lab:3,directory:2},'skill display counts separate independent Skills from directories');
eq((await h.ok('GET','/ref/search?kind=jp_lab&lkind=lab&has=skill')).total,st.catalogSkillCounts.lab,'the displayed lab Skill total matches the discovery scope');
eq((await h.ok('GET','/ref/search?kind=jp_school&has=skill')).total,st.catalogSkillCounts.school,'the displayed university Skill total matches the discovery scope');
// the merged (legacy) school keeps its successor, and a task cannot start from it
one=await h.ok('GET','/ref/items/jp_school/F127210107878');eq([one.item.data.successor.code,one.item.data.skill.sources[0].role],['F127210111989','history'],'a legacy school keeps its successor and its history source');

// ——— the same package again: nothing new ———————————————————————————————————————————————
now+=60_000;r=await sendSkills(h,'独立 Skill 第 1 批（重复）',SKILLS);
eq([r.fin.report.parts.skills.added,r.fin.report.parts.skills.modified,r.fin.report.parts.skills.unchanged],[0,0,8],'importing it again: nothing added or changed (3 schools, 3 labs, 2 directories unchanged)');
eq(Object.values(Object.assign({},...r.chunks.map(c=>c.chunk.results))).filter(x=>x==='alias').length,0,'the old card is not mapped again');
eq((await h.ok('GET','/ref/stats')).counts.jp_lab,st.counts.jp_lab,'lab counts are the same before and after');

// ——— a chunk sent twice, and one sent with other content ——————————————————————————————————
now+=60_000;{const rows=[row(L_OPTICAL)];const b=(await h.ok('POST','/ref/imports',{label:'续传测试'})).batch;
 const body={seq:0,of:2,digest:digestOf(rows),rows};
 const a1=await h.ok('POST',`/ref/imports/${b.id}/skills`,body);const a2=await h.ok('POST',`/ref/imports/${b.id}/skills`,body);
 eq([a1.replayed,a2.replayed,a2.chunk.digest],[false,true,a1.chunk.digest],'the same chunk again is answered from its record');
 eq(await code(h.ok('POST',`/ref/imports/${b.id}/skills`,{...body,rows:[row(L_SAME1)],digest:digestOf([row(L_SAME1)])})),'STATE_CONFLICT','a done chunk number with other content is refused');
 // a chunk that fails (the database refuses the write once) is recorded as failed; the batch cannot finish until it is sent again
 let fail=1;h.faults.beforeBatch=async()=>{if(fail-->0)throw new Error('simulated D1 failure');};
 const body2={seq:1,of:2,digest:digestOf([row(L_SAME2)]),rows:[row(L_SAME2)]};
 ok(await code(h.ok('POST',`/ref/imports/${b.id}/skills`,body2))!=='OK','a write failure comes back as an error');
 let bb=(await h.ok('GET',`/ref/imports/${b.id}`)).batch;eq([bb.report.chunks['0'].state,bb.report.chunks['1'].state,!!bb.report.chunks['1'].error],['done','failed',true],'the failed chunk is recorded apart from the done one');
 eq(await code(h.ok('POST',`/ref/imports/${b.id}/finish`,{})),'STATE_CONFLICT','a batch with a failed chunk cannot finish');
 h.faults.beforeBatch=null;const again=await h.ok('POST',`/ref/imports/${b.id}/skills`,body2);eq([again.replayed,again.chunk.state],[false,'done'],'sent again, it goes through');
 bb=(await h.ok('POST',`/ref/imports/${b.id}/finish`,{})).batch;eq(bb.state,'finished','and the batch finishes');}

// ——— a labelled test change batch: one Skill changed, one added, one gone (complete for labs) ——————————————
now+=60_000;
const CHANGED={...L_SAME1,standard:['交付一页简报（测试变更：标准改了一句）。','学生原话和官方事实分开。']};
const ADDED=lab('jp-lab-niigata-test-added','F115110105046','新潟大学','テスト追加研究室','official-directory','工学部 テスト','https://www.eng.niigata-u.ac.jp/test-added/');
r=await sendSkills(h,'测试变更批次（不是真实资料）',[U_NIIGATA,U_HOKUDAI,U_OSAKA_CITY,L_OPTICAL,CHANGED,ADDED],{complete:['jp_lab']});
const rc=Object.assign({},...r.chunks.map(c=>c.chunk.results));
eq([rc['jp-lab-niigata-lab-design-a'],rc['jp-lab-niigata-test-added']],['modified','added'],'the changed Skill is a new revision; the new one is added');
eq(r.fin.report.retired.jp_lab,1,'the lab Skill missing from a complete batch is retired (only that one: the alias and the merged directory are not touched)');
one=await h.ok('GET','/ref/items/jp_lab/jp-lab-niigata-lab-design-b');eq(one.item.state,'retired','the missing one is retired, not deleted');
one=await h.ok('GET','/ref/items/jp_lab/jp-lab-niigata-lab-design-a');eq([one.item.rev,one.revisions.map(x=>x.state)],[2,['superseded','active']],'the changed one: revision 2, revision 1 kept');
eq((await h.ok('GET','/ref/items/jp_lab/jp-lab-niigata-lab-design-a?rev=1')).item.data.skill.standard[0],'交付一页简报。','the old revision reads as it was (a task that used it is unchanged)');
eq((await h.ok('GET','/ref/search?kind=jp_lab&q='+encodeURIComponent('システムデザイン'))).total,1,'a retired Skill is not offered any more');
// the manifest another site can sync from
const man=await h.ok('GET',`/ref/imports/${r.batch}/manifest`);ok(man.records.some(x=>x.id==='jp-lab-niigata-lab-design-a'&&x.rev===2&&x.hash.length===64),'the sync manifest lists each record with revision and hash');
// reading is for every account; importing is the operator's
eq((await h.ok('GET','/ref/items/jp_lab/jp-lab-niigata-optical-properties',undefined,{owner:'learner-b'})).item.id,'jp-lab-niigata-optical-properties','a learner reads the same record');
eq(await code(h.ok('POST','/ref/imports',{label:'x'},{owner:'learner-b'})),'FORBIDDEN','and cannot import');
eq(await code(h.ok('GET',`/ref/imports/${r.batch}`,undefined,{owner:'learner-b'})),'FORBIDDEN','nor read a batch report');
ok(maxParams()<=100,`no statement had more than 100 bound values (max ${maxParams()})`);

// ——— review fixes (续五) ——————————————————————————————————————————————————————————————————
// the base package sent again (complete) after the Skills: what the Skills added stays
now+=60_000;await seedLibrary(h);
one=await h.ok('GET','/ref/items/jp_school/F115110105046');ok(one.item.data.skill?.id==='jp-university-f115110105046'&&one.item.data.coverage,'the base package again: the school keeps its Skill and coverage');
eq((await h.ok('GET','/ref/items/jp_lab/jp-lab-niigata-optical-properties')).item.state,'active','the lab Skills are not retired by a base-package batch');
eq((await h.ok('GET','/ref/items/jp_lab/niigata-optical-properties')).mergedInto,'jp-lab-niigata-optical-properties','the mapped old card stays mapped');
eq((await h.ok('GET','/ref/items/jp_lab/hokkaido-information')).item.data.fromSkill,'jp-university-f101110100010','the directory keeps its source Skill');
// the digests are checked by the server; a batch finishes only when every chunk arrived (or it says it is partial)
{const rows=[row(L_OPTICAL)];const b=(await h.ok('POST','/ref/imports',{label:'指纹检查'})).batch;
 eq(await code(h.ok('POST',`/ref/imports/${b.id}/skills`,{seq:0,of:2,digest:'0'.repeat(64),rows})),'VALIDATION_FAILED','a chunk whose digest does not add up is refused');
 eq(await code(h.ok('POST',`/ref/imports/${b.id}/skills`,{seq:0,of:2,digest:digestOf([{...rows[0],sha256:'1'.repeat(64)}]),rows:[{...rows[0],sha256:'1'.repeat(64)}]})),'VALIDATION_FAILED','a row whose sha256 is not its text’s is refused');
 await h.ok('POST',`/ref/imports/${b.id}/skills`,{seq:0,of:2,digest:digestOf(rows),rows});
 eq(await code(h.ok('POST',`/ref/imports/${b.id}/finish`,{})),'STATE_CONFLICT','one of two chunks sent: the batch does not finish');
 eq((await h.ok('POST',`/ref/imports/${b.id}/finish`,{partial:true,complete:['jp_lab']})).batch.report.retired,{jp_lab:0},'as a partial batch it finishes, and retires nothing');}
// an old card on a page several labs share is not mapped to a Skill with another name
{const h3=await newHost();const b=(await h3.ok('POST','/ref/imports',{label:'学校'})).batch;
 await h3.ok('POST',`/ref/imports/${b.id}/schools`,{schools:SCHOOLS,sites:SITES,legacy:LEGACY});
 await h3.ok('POST',`/ref/imports/${b.id}/labs`,{cards:[{id:'shared-page-card',university:'新潟大学',name:'Aラボ',field:'',scope:'',url:'https://www.eng.niigata-u.ac.jp/labs/',admissionsUrl:'',kind:'lab',checkedOn:'2026-11-15'}]});
 await h3.ok('POST',`/ref/imports/${b.id}/finish`,{});
 const two=[lab('jp-lab-niigata-b-lab','F115110105046','新潟大学','Bラボ','official-directory','工学部','https://www.eng.niigata-u.ac.jp/labs/'),lab('jp-lab-niigata-c-lab','F115110105046','新潟大学','Cラボ','official-directory','工学部','https://www.eng.niigata-u.ac.jp/labs/')];
 const r3=await sendSkills(h3,'共用页面',two,{size:5});
 eq([Object.values(Object.assign({},...r3.chunks.map(c=>c.chunk.results))).filter(x=>x==='alias').length,(await h3.ok('GET','/ref/items/jp_lab/shared-page-card')).item.state],[0,'active'],'a page two labs share maps the old card to neither (names differ)');
 const r4=await sendSkills(h3,'共用页面（重复）',two,{size:5});eq([r4.fin.report.parts.skills.added,r4.fin.report.parts.skills.modified],[0,0],'and importing again changes nothing');}

// ——— the real package and the real library, when given ————————————————————————————————————————
let real=null;
if(process.env.REF_SKILLS_DIR&&process.env.REF_BASE_DB){
 const D=process.env.REF_SKILLS_DIR;const h2=await newHost();const max2=guardParams(h2);
 // the data copy's library, read only, copied row by row into the test database
 const base=new DatabaseSync(process.env.REF_BASE_DB,{readOnly:true});const ins=h2.sql.prepare('INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
 for(const x of base.prepare('SELECT * FROM ref_items').all())ins.run(x.kind,x.id,x.rev,x.hash,x.state,x.batch_id,x.seen_batch,x.search,x.facets,x.data,x.created_at,x.updated_at);base.close();
 const csv=t=>{const rows=[];let row=[],cur='',q=false;for(let i=0;i<t.length;i++){const ch=t[i];if(q){if(ch=='"'){if(t[i+1]=='"'){cur+='"';i++;}else q=false;}else cur+=ch;}else if(ch=='"')q=true;else if(ch==','){row.push(cur);cur='';}else if(ch=='\n'){row.push(cur.replace(/\r$/,''));rows.push(row);row=[];cur='';}else cur+=ch;}if(cur||row.length){row.push(cur);rows.push(row);}const hd=rows.shift().map(x=>x.replace(/^﻿/,''));return rows.filter(r=>r.length>1).map(r=>Object.fromEntries(hd.map((k,i)=>[k,(r[i]??'').trim()])));};
 const idx=csv(readFileSync(join(D,'Skill索引.csv'),'utf8'));const n=v=>Number(v)||0;
 const cov=csv(readFileSync(join(D,'学校逐校覆盖表.csv'),'utf8')).map(r=>({code:r['代码'],school:r['学校'],prefecture:r['都道府县'],skillId:r['学校 Skill'],category:r['在册类别'],labs:n(r['核实研究室数']),directories:n(r['官方研究目录数']),complete:r['研究室总数是否核实'],mainUrl:r['学校入口'],newLabs:n(r['本轮新增研究室数']),detail:n(r['证据到详情']),directoryListed:n(r['证据到官方列名'])}));
 const rsr=csv(readFileSync(join(D,'官方研究来源核对表.csv'),'utf8')).map(r=>({code:r['学校代码'],school:r['学校'],url:r['研究来源'],skills:n(r['来源内已生成的独立 Skill 数']),detail:n(r['其中证据到详情']),scope:r['核验口径']}));
 const rows=idx.map(r=>{const b=readFileSync(join(D,r['独立 Skill 路径']));return{id:r['Skill ID'],category:r['类别'],schoolCode:r['日本大学代码'],university:r['大学'],entity:r['研究室或学校'],evidence:r['数据证据'],checkedOn:r['核对日期'],mainUrl:r['校方主要入口'],path:r['独立 Skill 路径'],markdown:b.toString('utf8'),sha256:sha(b)};});
 const ordered=[...rows.filter(r=>r.category==='university'),...rows.filter(r=>r.category!=='university')];
 const run=async label=>{const b=(await h2.ok('POST','/ref/imports',{label})).batch;const all={};const probs=[];
  for(let i=0,seq=0;i<ordered.length;i+=100,seq++){const part=ordered.slice(i,i+100);const codes=new Set(part.filter(r=>r.category==='university').map(r=>r.schoolCode));
   const x=await h2.ok('POST',`/ref/imports/${b.id}/skills`,{seq,of:Math.ceil(ordered.length/100),digest:digestOf(part),rows:part,coverage:cov.filter(c=>codes.has(c.code)),research:rsr.filter(c=>codes.has(c.code))});Object.assign(all,x.chunk.results);probs.push(...x.chunk.problems);}
  const fin=(await h2.ok('POST',`/ref/imports/${b.id}/finish`,{})).batch;return{fin,all,probs};};
 const t0=Date.now();const a=await run('真实 6,185 份');const t1=Date.now();const b=await run('真实 6,185 份（重复）');
 const tally=o=>Object.values(o).reduce((m,v)=>(m[v]=(m[v]??0)+1,m),{});
 const st2=await h2.ok('GET','/ref/stats');
 eq([a.fin.report.parts.skills.received,tally(a.all).invalid??0],[6185,0],'all 6,185 real Skills are read; none is rejected');
 eq([b.fin.report.parts.skills.added,b.fin.report.parts.skills.modified,tally(b.all).alias??0],[0,0,0],'importing the real package again changes nothing');
 eq([st2.labEvidence['official-detail'],st2.labKinds.lab,st2.labKinds.directory],[683,5360,105],'683 labs to an official detail page; 5,360 lab Skills; 105 directories');
 eq(st2.schoolSkills.skill,825,'every school record carries its university Skill');
 eq(st2.catalogSkillCounts,{school:825,lab:5360,directory:105},'actual reference package displays 6,185 independent school and lab Skills apart from 105 directories');
 eq(st2.schoolSkills.nolabs,746,'746 schools without a lab Skill yet');
 eq(st2.counts.jp_lab.alias,5,'the 5 old lab cards point at their Skills');
 ok(max2()<=100,`real import: no statement over 100 bound values (max ${max2()})`);
 // a labelled test change batch on the real data (in this test database only): one real lab Skill changed, one test Skill
 // added, one real lab Skill left out of a complete batch, and one chunk that fails once and is sent again
 const LABS=ordered.filter(r=>r.category==='lab');const changedId=LABS[0].id,goneId=LABS[1].id;
 const md2=LABS[0].markdown.replace('## 交付与完成标准\n\n','## 交付与完成标准\n\n（测试变更批次：多了这一句。）');
 const added=skillMd({id:'jp-lab-test-change-added',code:LABS[0].schoolCode,entity:'テスト追加研究室',evidence:'official-directory',title:'テスト追加研究室',confirmed:['研究领域线索：测试'],sources:[{role:'research',title:'测试',url:'https://example.ac.jp/test-added/'}]});
 const changed=[...ordered.filter(r=>r.id!==goneId).map(r=>r.id===changedId?{...r,markdown:md2,sha256:sha(md2)}:r),{id:'jp-lab-test-change-added',category:'lab',schoolCode:LABS[0].schoolCode,university:LABS[0].university,entity:'テスト追加研究室',evidence:'official-directory',checkedOn:'2026-11-16',mainUrl:'',path:'skills/jp-lab-test-change-added/SKILL.md',markdown:added,sha256:sha(added)}];
 const tb=(await h2.ok('POST','/ref/imports',{label:'测试变更批次（不是真实资料：改一份、加一份、少一份）'})).batch;let failOnce=1;const chunks=Math.ceil(changed.length/100);
 for(let i=0,seq=0;i<changed.length;i+=100,seq++){const part=changed.slice(i,i+100);const codes=new Set(part.filter(r=>r.category==='university').map(r=>r.schoolCode));
  const body={seq,of:chunks,digest:digestOf(part),rows:part,coverage:cov.filter(c=>codes.has(c.code)),research:rsr.filter(c=>codes.has(c.code))};
  if(seq===20&&failOnce){h2.faults.beforeBatch=async()=>{if(failOnce-->0)throw new Error('simulated failure');};ok(await code(h2.ok('POST',`/ref/imports/${tb.id}/skills`,body))!=='OK','a real chunk that fails is reported');h2.faults.beforeBatch=null;
   eq((await h2.ok('GET',`/ref/imports/${tb.id}`)).batch.report.chunks['20'].state,'failed','and recorded as failed, apart from the done ones');}
  await h2.ok('POST',`/ref/imports/${tb.id}/skills`,body);}
 const tf=(await h2.ok('POST',`/ref/imports/${tb.id}/finish`,{complete:['jp_lab']})).batch;
 eq([tf.report.parts.skills.added,tf.report.parts.skills.modified,tf.report.retired.jp_lab],[1,1,1],'the change batch: one added, one changed (new revision), one retired');
 eq([(await h2.ok('GET','/ref/items/jp_lab/'+changedId)).item.rev,(await h2.ok('GET','/ref/items/jp_lab/'+changedId+'?rev=1')).item.data.skill.standard.join('').includes('测试变更批次'),(await h2.ok('GET','/ref/items/jp_lab/'+goneId)).item.state],[2,false,'retired'],'the old revision reads as it was; the missing one is retired, not deleted');
 real={first:tally(a.all),second:tally(b.all),problems:a.probs.reduce((m,p)=>(m[p.code]=(m[p.code]??0)+1,m),{}),counts:st2.counts,labEvidence:st2.labEvidence,schoolSkills:st2.schoolSkills,ms:t1-t0,maxParams:max2(),changeBatch:{added:1,modified:1,retired:tf.report.retired.jp_lab}};
}
console.log(JSON.stringify({passed:true,checks,real,maxParams:maxParams(),realProviderCalls:0,networkRequests:0}));
