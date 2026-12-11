// 主线 (2026-11-17): the student's first email to a lab, through the API, and the program's own checks —
//  · pure: a quoted official fact found word for word in a material (段/句) or not; a document for a 待核 item checked
//    against the task's year, degree and admission category (another year, a missing category, a category not decided);
//    the email's parts with an example each and the email as one text;
//  · 联系研究室的邮件: the hand-in is the email in parts plus the facts it quotes; a quote that is not in the task's
//    materials sends the version back before any model is asked (no review queued); once the original is added, the
//    same quote is found (which material, which paragraph) and the version goes to the review;
//  · 待核 → 补资料 → 重新核对: a lab task has three items; last year's guidelines keep the admission item 待核 and say
//    why; the right year's guidelines check it with the paragraph; an item with no original stays 待核 with the note;
//    a note cannot undo a checked item; a library card is not an original; a material still being read is refused;
//    another account cannot see or change the items;
//  · the work export: the email as one text (件名 and body), the program's look-up of each quote, and the items with
//    their documents and what is still to check.
// In-memory database, synthetic identities, clock and model; no network.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};
const sha=b=>createHash('sha256').update(b).digest('hex');

// ——— pure ———
const E=await import('../../lib/unified/evidence-check.ts');
const F=await import('../../lib/unified/field-examples.ts');
const GUIDE='令和9年度（2027年度）新潟大学大学院自然科学研究科 博士前期課程 外国人留学生特別選抜 学生募集要項\n\n1. 出願期間 2026年11月4日（水）から11月10日（火）まで\n\n2. 出願前に指導予定教員と事前に連絡を取り、研究内容について相談すること。';
const OLD='令和8年度（2026年度）新潟大学大学院自然科学研究科 博士前期課程 一般選抜 学生募集要項\n\n出願期間 2025年7月1日から7月7日まで';
const T={targetYear:'2027年4月',degree:'修士',category:'外国人留学生特别选拔'};
{const a=E.evidenceFor('admission',GUIDE,T);
 eq([a.status,a.para,a.matches.map(m=>!!m.found),a.reasons],['checked',2,[true,true,true],[]],'the right year\'s guidelines: the 出願期間 paragraph, year, degree and category all found');
 ok(a.excerpt.includes('出願期間'),'the excerpt is the paragraph about the item');
 const b=E.evidenceFor('admission',OLD,T);
 eq([b.status,b.reasons,b.matches[0].note],['pending',['year_other','category_missing'],'other:2026'],'last year\'s general-admission guidelines: another year, and not the category');
 eq(E.evidenceFor('admission',GUIDE,{...T,category:'不确定'}).reasons,['category_unset'],'a category not decided yet cannot confirm anything');
 eq(E.evidenceFor('accept',GUIDE,T).para,3,'the prior-contact item finds its own paragraph');
 const LAB={names:['光物性研究室（新潟大学）'],urls:['https://www.eng.niigata-u.ac.jp/~tsuboi/']};
 eq([E.evidenceFor('topic','光物性研究室\n\n研究内容：薄膜の光応答',{...T,lab:LAB}).status],['checked'],'research topics are not tied to a year, but to the lab: its name in the page');
 eq(E.evidenceFor('topic','研究内容：薄膜の光応答',{...T,lab:LAB},'https://www.eng.niigata-u.ac.jp/~tsuboi/index.html').status,'checked','or its official site');
 eq(E.evidenceFor('topic','研究内容：薄膜の光応答',{...T,lab:LAB},'https://www.eng.niigata-u.ac.jp/~another-lab/index.html').reasons,['lab_missing'],'a different lab under the same university host does not identify this lab');
 eq(E.evidenceFor('topic','学生募集要項\n\n希望する研究室の研究内容を確認すること',{...T,lab:LAB}).reasons,['lab_missing'],'a guide that mentions research in general is not the lab\'s page (review)');
 // 2026-11-17 (independent review): documents that used to read 已核对 for the wrong target
 eq(E.evidenceFor('admission','2027年度 博士後期課程 一般選抜 学生募集要項\n\n出願資格：修士の学位を有する者\n\n出願期間 2026年12月1日から',{...T,category:'一般选拔'}).reasons,['degree_missing'],'a doctoral guide saying 「修士の学位を有する者」 is not for a 修士 target');
 eq(E.evidenceFor('admission','2027年度 博士前期課程 外国人留学生特別選抜 学生募集要項\n\n出願期間 2026年11月4日から',{...T,targetYear:'2026年10月'}).reasons.includes('year_other'),true,'dates written in 2026 do not make a 2027 guide a 2026 one');
 eq(E.evidenceFor('admission','2027年10月入学 博士前期課程 外国人留学生特別選抜 学生募集要項\n\n出願期間 2027年6月1日から',T).reasons.includes('year_missing'),true,'an October 2027 guide is not for April 2027');
 eq(E.evidenceFor('admission','2027年4月入学 博士前期課程 外国人留学生特別選抜 学生募集要項\n\n出願期間 2026年11月4日から',T).status,'checked','an April 2027 guide is');
 eq(E.evidenceFor('admission','2027年度 博士前期課程 外国人留学生特別選抜 学生募集要項\n\n一般教養科目の試験あり。出願期間 2026年11月4日から',{...T,category:'一般选拔'}).reasons,['category_missing'],'一般 in 一般教養 is not 一般選抜');
 eq(E.evidenceFor('admission','2027年度 博士前期課程 一般選抜 学生募集要項\n\n※外国人留学生特別選抜については別途募集要項を参照。\n\n出願期間 2026年8月1日から',T).reasons,['category_excluded'],'a guide that sends 外国人留学生 to separate guidelines is not theirs');
 eq(E.evidenceFor('admission','学生募集要項 博士前期課程 外国人留学生特別選抜 TEL 075-2027-0000\n\n出願期間 11月4日から',T).reasons,['year_missing'],'a bare 2027 in a phone number is not a year');
 eq(E.evidenceFor('accept','2027年度 博士前期課程 外国人留学生特別選抜 学生募集要項\n\n問い合わせ・連絡先：工学部学務係',T).reasons.includes('no_paragraph'),true,'a contact address is not about the supervisor (review)');
 eq(E.evidenceFor('admission','関係のない文章です。',T).reasons.includes('no_paragraph'),true,'a document about something else: no paragraph');
 eq(E.targetTerms({targetYear:'2027年10月',degree:'博士後期',category:'一般選抜'}).degree[0],'博士後期課程','a doctoral target looks for 博士後期課程');
 // a page that names the category only to rule it out does not confirm it (大阪大学工学研究科, 2026-11-17: 「※留学生は出願できません」)
 {const osaka='2027年4月入学博士前期課程（一般選抜）\n※留学生は出願できません';
  eq(E.evidenceFor('admission',osaka,T).reasons.includes('category_missing'),true,'「留学生は出願できません」 is not an admission category for 外国人留学生');
  const r=E.evidenceFor('admission','2027年度 博士前期課程 一般選抜 出願期間\n※外国人留学生特別選抜は実施しません。',T);
  eq([r.status,r.reasons.at(-1),r.matches[2].note],['pending','category_excluded','excluded:外国人留学生特別選抜'],'and a sentence that excludes the category says so (「実施しません」)');
  eq(E.evidenceFor('admission','2027年度 博士前期課程 一般選抜 出願期間',{...T,category:'一般选拔'}).status,'checked','the general admission on the same kind of page is checked');
  // a page listing several intakes: the application period found is the 2026 one, so the 2027 dates are not confirmed
  const multi=E.evidenceFor('admission','■2026年10月入学 博士後期課程\n\n【出願期間終了】外国人留学生特別選抜\n\n■2027年4月入学 博士前期課程 外国人留学生特別選抜 実施情報',T);
  eq([multi.status,multi.reasons,multi.para],['pending',['year_not_here'],2],'a page with several years: the dates must sit with the target year');}}
{const docs=[{id:'m1',title:'学生募集要項',url:'https://www.niigata-u.ac.jp/admissions/x.pdf',text:GUIDE}];
 const r=E.checkFacts('出愿前要「指導予定教員と事前に連絡を取り」— 出处：学生募集要項\n名额很多\n「研究室は留学生を毎年受け入れている」',docs);
 eq(r.map(x=>x.note),['found','no_quote','not_found'],'a quote found word for word, a line without a quote, a quote that is not there');
 eq([r[0].doc.id,r[0].pin],['m1',{para:3,sentence:2,row:null}],'and where it is: the material, its paragraph and sentence (the list number 「2.」 counts as a sentence, as everywhere)');
 eq(E.checkFacts('「指導予定教員と　事前に連絡を取り」',docs)[0].note,'found','width and spacing do not matter');}
eq(F.EMAIL_FIELDS.zh,['邮件主题','称呼','自我介绍','研究契合点','具体问题','结尾与署名','引用的校方事实与出处'],'the email in the parts a student edits, and the facts it quotes');
ok(F.fieldExample('lab-outreach','研究との接点','zh')?.includes('研究室の公開ページ'),'an example for each part, found by the field in any language');
eq(F.fieldExample('statement-of-purpose','志望理由书','zh'),null,'no example where the method has none');
eq(F.emailText({邮件主题:'件名です',称呼:'山田先生',自我介绍:'林です。',研究契合点:'接点。',具体问题:'質問？',结尾与署名:'林',引用的校方事实与出处:'x'}),{subject:'件名です',body:'山田先生\n\n林です。\n\n接点。\n\n質問？\n\n林'},'the email as one text: the subject, then the body parts in order (the facts are not part of the email)');

// a review that proposes the student's own sentence as the change (the walk's email v4, 2026-11-17): the program notices
{const G=await import('../../lib/server/unified/guide.ts');
 const q4='12月中に15分ほど、オンラインでご相談のお時間をいただけますでしょうか。';
 eq(G.sameProposal([q4],['例如“12月中にオンラインで15分ほどご相談のお時間をいただけますでしょうか”并保持全文不再追加第二个请求']),true,'the same words reordered are the same proposal');
 eq(G.sameProposal(['ご指導いただけますでしょうか。'],['例如“この研究室での修士研究として、このテーマに関連する指導を受けることは可能でしょうか。”']),false,'a real change is not');
 eq(G.sameProposal([null],['“12月中にオンラインで15分ほど”']),false,'nothing quoted, nothing compared');}

// ——— the library (one lab with a detail page) ———
let now=Date.parse('2026-11-17T01:00:00.000Z');const clock={now:()=>now};
const ENV={ISLAND_ALLOWED_ACCOUNTS:'student-s,other-o'};
const h=await createUnifiedHost({owner:'student-s',clock});h.state.env={...h.state.env,...ENV};
const {commit}=await import('../../lib/server/unified/db.ts');
const {textMaterialParts}=await import('../../lib/server/unified/cases.ts');
const ctx=owner=>({db:h.db,owner,account:owner,demo:false,lang:'zh',env:ENV,requestId:'t',now:clock.now});
const material=async(owner,title,text,url=null)=>{const c=ctx(owner);const m=await textMaterialParts(c,{title,text,mime:'text/plain',license:'unknown',source:url?{type:'url',url,finalUrl:url,fetchedAt:new Date(now).toISOString(),contentType:'text/html'}:null});await commit(c,{create:[m.create],extra:m.extra,audit:[m.audit]});return m.id;};
{const b=(await h.ok('POST','/ref/imports',{label:'学校'})).batch;
 await h.ok('POST',`/ref/imports/${b.id}/schools`,{schools:[{id:'F115110105046',name:'新潟大学',prefectureCode:'15',prefecture:'新潟',ownership:'national'}],sites:{F115110105046:{url:'https://www.niigata-u.ac.jp/',sourceUrl:'https://ror.org/04ww21r56'}},legacy:{}});
 await h.ok('POST',`/ref/imports/${b.id}/finish`,{});
 const md=`---\nname: jp-lab-niigata-detail\ndescription: "说明"\nmetadata:\n  version: "2026-11-16"\n  school_code: "F115110105046"\n  entity_key: "jp-lab-niigata-detail"\n  evidence_depth: "official-detail"\n---\n\n# 光物性研究室 · 新潟大学\n\n## 何时使用\n\n说明。\n\n## 这次已确认到哪里\n\n- 实体：光物性研究室\n- 研究领域线索：工学部\n- 校方出处范围：已核对校方具名的独立研究室条目。\n\n## 工作步骤\n\n1. 打开校方出处。\n\n## 交付与完成标准\n\n交付一页研究匹配简报。\n\n## 官方出处\n\n- research · [研究入口](<https://www.eng.niigata-u.ac.jp/~tsuboi/>)\n- admissions · [招生入口](<https://www.niigata-u.ac.jp/admissions/>)\n- university · [新潟大学](<https://www.niigata-u.ac.jp/>)\n`;
 const rows=[{id:'jp-lab-niigata-detail',category:'lab',schoolCode:'F115110105046',university:'新潟大学',entity:'jp-lab-niigata-detail',evidence:'official-detail',checkedOn:'2026-11-16',mainUrl:'https://www.niigata-u.ac.jp/',path:'skills/jp-lab-niigata-detail/SKILL.md',markdown:md,sha256:sha(md)}];
 const s=(await h.ok('POST','/ref/imports',{label:'Skill'})).batch;
 await h.ok('POST',`/ref/imports/${s.id}/skills`,{seq:0,of:1,digest:sha(rows.map(r=>r.id+':'+r.sha256).join('\n')),rows});
 await h.ok('POST',`/ref/imports/${s.id}/finish`,{});}
// ——— a second batch: one lab Skill found to be the same lab as another (merged_into), and one pointing at nothing ———
{const lab=(id,extra='')=>`---\nname: ${id}\ndescription: "说明"\nmetadata:\n  version: "2026-11-17"\n  school_code: "F115110105046"\n  entity_key: "${id}"\n  evidence_depth: "official-directory"\n${extra}---\n\n# 光物性研究室 · 新潟大学\n\n## 何时使用\n\n说明。\n\n## 这次已确认到哪里\n\n- 实体：光物性研究室\n\n## 工作步骤\n\n1. 打开校方出处。\n\n## 交付与完成标准\n\n交付简报。\n\n## 官方出处\n\n- research · [研究入口](<https://www.eng.niigata-u.ac.jp/labs/>)\n`;
 const row=(id,md)=>({id,category:'lab',schoolCode:'F115110105046',university:'新潟大学',entity:id,evidence:'official-directory',checkedOn:'2026-11-17',mainUrl:'https://www.niigata-u.ac.jp/',path:`skills/${id}/SKILL.md`,markdown:md,sha256:sha(md)});
 const send=async rows=>{const s=(await h.ok('POST','/ref/imports',{label:'第二批'})).batch;const r=(await h.ok('POST',`/ref/imports/${s.id}/skills`,{seq:0,of:1,digest:sha(rows.map(r=>r.id+':'+r.sha256).join('\n')),rows})).chunk;await h.ok('POST',`/ref/imports/${s.id}/finish`,{});return r;};
 await send([row('jp-lab-niigata-dup',lab('jp-lab-niigata-dup'))]);
 const r1=await send([row('jp-lab-niigata-dup',lab('jp-lab-niigata-dup','  merged_into: "jp-lab-niigata-detail"\n')),row('jp-lab-niigata-bad',lab('jp-lab-niigata-bad','  merged_into: "jp-lab-nowhere"\n'))]);
 eq([r1.aliased,r1.results['jp-lab-niigata-dup'],r1.results['jp-lab-niigata-bad']],[1,'alias','added'],'the same lab becomes an alias; one pointing at no lab Skill is kept as it is');
 ok(r1.problems.some(p=>p.id==='jp-lab-niigata-bad'&&p.message.includes('jp-lab-nowhere')),'and that is reported');
 const it=await h.ok('GET','/ref/items/jp_lab/jp-lab-niigata-dup');
 eq([it.mergedInto,it.revisions.map(x=>x.state)],['jp-lab-niigata-detail',['superseded','alias']],'the alias keeps its ID and its earlier revision');
 eq((await h.ok('GET','/ref/items/jp_lab/jp-lab-niigata-dup?rev=1')).item.data.name,'光物性研究室','which is still readable');
 const r2=await send([row('jp-lab-niigata-dup',lab('jp-lab-niigata-dup','  merged_into: "jp-lab-niigata-detail"\n')),row('jp-lab-niigata-bad',lab('jp-lab-niigata-bad','  merged_into: "jp-lab-nowhere"\n'))]);
 eq([r2.added,r2.modified,r2.aliased,r2.results['jp-lab-niigata-dup']],[0,0,0,'unchanged'],'the same package again changes nothing');
 const bad=await send([row('jp-lab-niigata-self',lab('jp-lab-niigata-self','  merged_into: "jp-lab-niigata-self"\n'))]);
 eq(bad.results['jp-lab-niigata-self'],'invalid','a Skill cannot point at itself');}

const calls=[];
h.setDeps({caller:async body=>{const name=body.text?.format?.name;calls.push(name);
 if(name==='guide_review')return reply({issues:[{criterion_id:'c3',location:'具体问题',quote:'ご指導いただけますか',problem:'问题太大，不容易回答',suggestion:'改成一个能用一两句回答的问题'}],levels:[{criterion_id:'c3',level:1}],state:'needs_revision',basis:'按方法的完成标准',
  achieved:'研究关联有出处。',focus:{location:'具体问题',quote:'ご指導いただけますか',point:'问题太大。',next:'改成一个具体问题。'}});
 throw new Error('unexpected '+name);}});
await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-17'}]}});

// ——— 联系研究室的邮件 ———
const OWN={targetYear:'2027年4月',degree:'修士',direction:'薄膜的光响应测量',category:'外国人留学生特别选拔'};
const st=await h.ok('POST','/japan/start',{refs:[{kind:'jp_lab',id:'jp-lab-niigata-detail'}],intent:'outreach',own:OWN},{idem:'main-jp-0001'});
let plan=await h.ok('GET','/guidance/'+st.plan.id);
const hand=plan.steps.find(s=>s.rule?.type==='rubric');
eq(hand.artifact.fields,['邮件主题','称呼','自我介绍','研究契合点','具体问题','结尾与署名','引用的校方事实与出处'],'the email is handed in as its parts plus the facts it quotes');
eq(hand.methodRef?.id,'lab-outreach','from the 研究室联系邮件 method');
// the steps before the email are done in the walk; here the email step is reached directly
for(const s of plan.steps.filter(s=>s.state!=='completed'&&s.id!==hand.id))await h.ok('POST',`/guidance/${st.plan.id}/attempts`,{stepId:s.id,fields:Object.fromEntries(s.artifact.fields.map(f=>[f,'已经做了这一步'])),materialIds:[],aiDrafted:false},{idem:'main-prep-'+s.id.slice(0,8)});
const EMAIL={邮件主题:'2027年4月修士入学に向けたご相談',称呼:'坪井先生',自我介绍:'初めてご連絡いたします。林と申します。学部で薄膜の光応答を測定しました。',研究契合点:'研究室のページで薄膜の光物性の研究を拝見しました。',具体问题:'ご指導いただけますか。',结尾与署名:'よろしくお願いいたします。\n林',
 引用的校方事实与出处:'「指導予定教員と事前に連絡を取り」— 出处：学生募集要項'};
const a1=await h.ok('POST',`/guidance/${st.plan.id}/attempts`,{stepId:hand.id,fields:EMAIL,materialIds:[],aiDrafted:false},{idem:'main-email-0001'});await h.drain();
plan=await h.ok('GET','/guidance/'+st.plan.id);let v1=plan.steps.find(s=>s.id===hand.id).attempts.at(-1);
eq([a1.result,v1.review?.state,v1.facts.map(f=>f.note)],['needs_revision','not_needed',['not_found']],'a quote not in the task\'s materials: sent back by the program, not to the review');
ok(v1.feedback[0].findings.some(f=>f.criterion.includes('程序核对')&&f.quote==='指導予定教員と事前に連絡を取り'),'the finding names the quote and that the program checked it');
eq(calls.length,0,'no model was asked');
// the original added to the task, the same email again
const guide=await material('student-s','2027年度 学生募集要項（外国人留学生特別選抜）',GUIDE,'https://www.niigata-u.ac.jp/admissions/2027-guide.pdf');await h.drain();
const old=await material('student-s','2026年度 学生募集要項（一般選抜）',OLD,'https://www.niigata-u.ac.jp/admissions/2026-guide.pdf');await h.drain();
// ——— 待核 → 补资料 → 重新核对 ———
let ck=await h.ok('GET',`/guidance/${st.plan.id}/japan/checks`);
eq([ck.items.map(x=>[x.key,x.status]),ck.counts],[[['admission','pending'],['accept','pending'],['topic','pending']],{checked:0,pending:3}],'a lab task: three items, all still to check');
ok(ck.items[0].next.includes('2027年4月')&&ck.items[0].nextUrl==='https://www.niigata-u.ac.jp/admissions/','each says where to look next, for this target');
ck=await h.ok('POST',`/guidance/${st.plan.id}/japan/checks/admission/evidence`,{materialId:old,baseVersion:ck.version});
let ad=ck.items.find(x=>x.key==='admission');
eq([ad.status,ad.evidence.reasons,ad.evidence.matches.find(m=>m.key==='year').note],['pending',['year_other','category_missing'],'other:2026'],'last year\'s guidelines keep it 待核 and say why');
ok(ad.evidence.reasonText.join().includes('别的年度'),'in the student\'s words');
const copy=await material('student-s','未注明出处的相同内容',GUIDE,'https://www.other-u.ac.jp/admissions/2027-guide.pdf');await h.drain();
ck=await h.ok('POST',`/guidance/${st.plan.id}/japan/checks/admission/evidence`,{materialId:copy,baseVersion:ck.version});
ad=ck.items.find(x=>x.key==='admission');
eq([ad.status,ad.evidence.reasons,ad.evidence.matches.every(x=>x.found)],['pending',['source_unconfirmed'],true],'even a full text match at another university stays pending');
const pendingExport=(await h.ok('GET',`/guidance/${st.plan.id}/export?work=1`,undefined,{lang:'en'})).markdown;
ok(pendingExport.includes('Application target: ')&&pendingExport.includes('Document to verify: ')&&pendingExport.includes('official source is unconfirmed'),'the export reports the same pending origin in the chosen language');
ck=await h.ok('POST',`/guidance/${st.plan.id}/japan/checks/admission/evidence`,{materialId:guide,baseVersion:ck.version});
ad=ck.items.find(x=>x.key==='admission');
eq([ad.status,ad.evidence.para,ad.evidence.title,ad.tries],['checked',2,'2027年度 学生募集要項（外国人留学生特別選抜）',3],'the right year\'s guidelines check it, with the paragraph');
eq(await code(h.ok('POST',`/guidance/${st.plan.id}/japan/checks/admission/unfound`,{note:'想改回待核',baseVersion:ck.version})),'STATE_CONFLICT','a note cannot undo a checked item');
ck=await h.ok('POST',`/guidance/${st.plan.id}/japan/checks/topic/unfound`,{note:'研究室页面打不开，换个时间再试',baseVersion:ck.version});
eq([ck.items.find(x=>x.key==='topic').status,ck.items.find(x=>x.key==='topic').note,ck.counts],['pending','研究室页面打不开，换个时间再试',{checked:1,pending:2}],'no original found: still 待核, with the note');
eq(await code(h.ok('POST',`/guidance/${st.plan.id}/japan/checks/accept/evidence`,{materialId:guide,baseVersion:1})),'VERSION_CONFLICT','a stale page cannot write');
eq(await code(h.ok('POST',`/guidance/${st.plan.id}/japan/checks/accept/evidence`,{materialId:plan.plan.japan.refs[0].materialId})),'VALIDATION_FAILED','a library card is not an original');
eq(await code(h.ok('POST',`/guidance/${st.plan.id}/japan/checks/visa/evidence`,{materialId:guide})),'VALIDATION_FAILED','no such item');
{const c=ctx('student-s');const m=await textMaterialParts(c,{title:'还在读',text:GUIDE,mime:'text/plain',license:'unknown',source:null});await commit(c,{create:[m.create],extra:m.extra,audit:[m.audit]});
 eq(await code(h.ok('POST',`/guidance/${st.plan.id}/japan/checks/accept/evidence`,{materialId:m.id})),'STATE_CONFLICT','a material still being read is refused');await h.drain();}
eq(await code(h.ok('GET',`/guidance/${st.plan.id}/japan/checks`,undefined,{owner:'other-o'})),'NOT_FOUND','another account cannot see the items');
eq(await code(h.ok('POST',`/guidance/${st.plan.id}/japan/checks/accept/evidence`,{materialId:guide},{owner:'other-o'})),'NOT_FOUND','or change them');
plan=await h.ok('GET','/guidance/'+st.plan.id);ok(plan.plan.materialIds.includes(guide),'the original is now one of the task\'s materials');
// v2: the same quote, now found; the version goes to the review
const a2=await h.ok('POST',`/guidance/${st.plan.id}/attempts`,{stepId:hand.id,fields:EMAIL,materialIds:[guide],aiDrafted:false},{idem:'main-email-0002'});await h.drain();
plan=await h.ok('GET','/guidance/'+st.plan.id);const v2=plan.steps.find(s=>s.id===hand.id).attempts.at(-1);
eq([a2.result,v2.facts.map(f=>[f.note,f.doc?.id,f.pin])],['pass',[['found',guide,{para:3,sentence:2,row:null}]]],'the same quote is found: which material, which paragraph');
eq([calls,v2.feedback.map(f=>[f.by,f.result])],[['guide_review'],[['machine_rule','pass'],['model_review','needs_revision']]],'and the version goes to the review against the standard');
// ——— the work export ———
const md=(await h.ok('GET',`/guidance/${st.plan.id}/export?work=1`)).markdown;
ok(md.includes('件名：2027年4月修士入学に向けたご相談\n\n坪井先生\n\n初めてご連絡いたします。'),'the email as one text: 件名, then the body');
const sourceLine=md.split('\n').find(line=>line.includes('「指導予定教員と事前に連絡を取り」')&&line.includes('第 3 段第 2 句'));
ok(md.includes('### 程序核对的引用')&&['2027年度 学生募集要項（外国人留学生特別選抜）','第 3 段第 2 句','https://www.niigata-u.ac.jp/admissions/2027-guide.pdf'].every(part=>sourceLine?.includes(part)),'each quote shares a line with its correct document, location and URL');
ok(md.includes('## 核对项')&&md.includes('- 招生时间和选拔类别（出愿期间、募集要项）：已核对')&&md.includes('第 2 段')&&md.includes('- 具体研究主题：待核')&&md.includes('本人说明：研究室页面打不开'),'the items: checked with its document and paragraph, still to check with the note');
ok(!md.includes('### 邮件主题'),'the email is not split back into its boxes');

// ——— 2026-11-17, independent review: what is not an original, a target that changes, other accounts ———
{const ownNote=await (async()=>{const c=ctx('student-s');const m=await textMaterialParts(c,{title:'我的笔记',text:'2027年度 博士前期課程 外国人留学生特別選抜 出願期間は11月。指導予定教員と事前に連絡を取り',mime:'text/plain',license:'own_work',source:null});await commit(c,{create:[m.create],extra:m.extra,audit:[m.audit]});return m.id;})();await h.drain();
 eq(await code(h.ok('POST',`/guidance/${st.plan.id}/japan/checks/accept/evidence`,{materialId:ownNote})),'VALIDATION_FAILED','the student\'s own notes are not an original');
 // a quote that is only in the student's own notes is not found (only originals are looked in)
 const plan0=await h.ok('GET','/guidance/'+st.plan.id);const fields={...EMAIL,引用的校方事实与出处:'「出願期間は11月。指導予定教員と事前に連絡を取り」— 出处：我的笔记'};
 const a3=await h.ok('POST',`/guidance/${st.plan.id}/attempts`,{stepId:hand.id,fields,materialIds:[ownNote],aiDrafted:false},{idem:'main-email-0003'});
 eq(a3.result,'needs_revision','a quote found only in the student\'s own notes counts as not found');
 // the target changes: the checked admission item reads 待核 again, saying why; the export says so too
 let ck2=await h.ok('POST',`/guidance/${st.plan.id}/japan/target`,{targetYear:'2027年10月',degree:'修士',direction:OWN.direction,category:OWN.category});
 const ad2=ck2.items.find(x=>x.key==='admission');
 eq([ad2.status,ad2.evidence.reasons.at(-1),ck2.target.targetYear],['pending','target_changed','2027年10月'],'a new target: the item checked for the old one is 待核 again');
 ok((await h.ok('GET',`/guidance/${st.plan.id}/export?work=1`)).markdown.includes('（申请对象改过了，要按新的对象重新核对）'),'and the export says so');
 ck2=await h.ok('POST',`/guidance/${st.plan.id}/japan/target`,{targetYear:'2027年4月',degree:'修士',direction:OWN.direction,category:OWN.category});
 eq(ck2.items.find(x=>x.key==='admission').status,'checked','back to the target it was checked for: checked again');
 eq(await code(h.ok('POST',`/guidance/${st.plan.id}/japan/target`,{targetYear:'2028年4月',degree:'修士',direction:'x',category:'y'},{owner:'other-o'})),'NOT_FOUND','another account cannot change the target');
 eq(await code(h.ok('POST',`/guidance/${st.plan.id}/japan/checks/topic/unfound`,{note:'别人的说明'},{owner:'other-o'})),'NOT_FOUND','or write a note');
 // an email of the earlier four parts is exported as written (its body is not lost)
 eq(F.emailText({邮件主题:'S',称呼:'先生',正文:'本文です',发送前待核对:'x'}),null,'an email of the earlier four parts is not read as the new one');}
// merged_into: two Skills pointing at each other in one chunk stay as they are (no cycle)
{const lab=(id,to)=>`---\nname: ${id}\ndescription: "说明"\nmetadata:\n  version: "2026-11-17"\n  school_code: "F115110105046"\n  entity_key: "${id}"\n  evidence_depth: "official-directory"\n  merged_into: "${to}"\n---\n\n# 光物性研究室 · 新潟大学\n\n## 何时使用\n\n说明。\n\n## 这次已确认到哪里\n\n- 实体：光物性研究室\n\n## 工作步骤\n\n1. 打开校方出处。\n\n## 交付与完成标准\n\n交付简报。\n\n## 官方出处\n\n- research · [研究入口](<https://www.eng.niigata-u.ac.jp/labs/>)\n`;
 const row=(id,md)=>({id,category:'lab',schoolCode:'F115110105046',university:'新潟大学',entity:id,evidence:'official-directory',checkedOn:'2026-11-17',mainUrl:'https://www.niigata-u.ac.jp/',path:`skills/${id}/SKILL.md`,markdown:md,sha256:sha(md)});
 const plain=id=>lab(id,'x').replace('  merged_into: "x"\n','');
 const pre=(await h.ok('POST','/ref/imports',{label:'环-前'})).batch;const rows0=[row('jp-lab-cyc-a',plain('jp-lab-cyc-a')),row('jp-lab-cyc-b',plain('jp-lab-cyc-b'))];
 await h.ok('POST',`/ref/imports/${pre.id}/skills`,{seq:0,of:1,digest:sha(rows0.map(r=>r.id+':'+r.sha256).join('\n')),rows:rows0});await h.ok('POST',`/ref/imports/${pre.id}/finish`,{});
 const b=(await h.ok('POST','/ref/imports',{label:'环'})).batch;const rows=[row('jp-lab-cyc-a',lab('jp-lab-cyc-a','jp-lab-cyc-b')),row('jp-lab-cyc-b',lab('jp-lab-cyc-b','jp-lab-cyc-a'))];
 const r=(await h.ok('POST',`/ref/imports/${b.id}/skills`,{seq:0,of:1,digest:sha(rows.map(r=>r.id+':'+r.sha256).join('\n')),rows})).chunk;
 eq([r.aliased,(await h.ok('GET','/ref/items/jp_lab/jp-lab-cyc-a')).mergedInto,(await h.ok('GET','/ref/items/jp_lab/jp-lab-cyc-b')).mergedInto],[0,null,null],'two Skills pointing at each other: neither becomes an alias (review)');}

console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
