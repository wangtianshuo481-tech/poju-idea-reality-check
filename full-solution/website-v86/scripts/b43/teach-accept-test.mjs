// 教学 Skill 制作, end to end (2026-11-15; 用户：「作者放入真实教材，能生成、试教、修改和发布。学员能从自己的起点独立做出
// 作品，收到具体到作品位置、知道怎么改的反馈」; v3 spec/02 §2–§4, M-T01, M-T02, M-T04).
//  A the table format check (lib/unified/table-format.ts): every kind of finding names a row and a column and says how to
//    fix it; the lesson's alternative (year / month / day columns), Power Query's tab-separated output and a sheet's own
//    row-number column; caps; rule problems found before publishing.
//  B generation keeps a step's sources only when the quote is found word for word in the chosen material (M-T01).
//  C 试学 on the draft before publishing: samples for 新手 / 已有作品 / 做错 / 熟练 run through the learner's own rule and
//    show what the learner would get; the draft can be tried before its labels (licence, author …) are filled in.
//  D 修改: the author changes one rule; the same samples run again; only the affected sample's result changes and the
//    earlier run stays readable (M-T04). A new source that is not in the material is refused.
//  E 发布 and the learner: the published version carries the rule and the sources; a learner starting from their own
//    draft gets, for the same table, exactly the feedback the trial showed; after fixing it, the step passes.
//  F export: SKILL.md states the rule.
// In-memory database, synthetic identity, clock and model caller (one model call); no network, no real model.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const {formatTable,formatRuleProblems}=await import('../../lib/unified/table-format.ts');
const {guidanceSchema,structuralProblems}=await import('../../lib/unified/skill-schema.ts');
const {readPackage}=await import('../../lib/unified/safe-zip.ts');

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};
const at=r=>r.findings.map(f=>f.at??'');const has=(r,place,word)=>r.findings.some(f=>(f.at??'').startsWith(place)&&(!word||f.message.includes(word)));

// ——— A the check ———————————————————————————————————————————————————————————————
const RULE={columns:[{name:'record_id',kind:'integer'},{name:'date',kind:'date',from:'2013-01-01',to:'2014-12-31'},{name:'plot_id',kind:'integer',min:1,max:24},
 {name:'species_id',kind:'code'},{name:'sex',kind:'code',allowed:['M','F']},{name:'weight_g',kind:'number',min:0,max:500}],missing:'empty'};
const TIDY='record_id,date,plot_id,species_id,sex,weight_g\n1,2013-07-16,2,NL,M,\n2,2014-03-07,3,DM,F,40\n3,2014-03-08,3,DM,M,41\n';
const SPLIT='record_id,year,month,day,plot_id,species_id,sex,weight_g\n1,2013,7,16,2,NL,M,\n2,2014,3,7,3,DM,F,40\n';
const PQ='weight_g\tsex\tspecies_id\tplot_id\tdate\trecord_id\r\n40\tF\tDM\t3\t2014-03-07\t2\r\n\tM\tNL\t2\t2013-07-16\t1\r\n';
const MESSY=['record_id,date,plot_id,species_id,sex,weight_g','1,2013-07-16,2,NL,M,-999','2,7-Mar,3,DM,F,40g','3,2015-03-08,3,DM,M and F,41','4,2014-03-09,3,DM ,f,NA',
 'record_id,date,plot_id,species_id,sex,weight_g','Plot 3 (2014),,,,,','5,2014-04-01,30,DM,M,12 (estimate)'].join('\n')+'\n';
{
 eq(formatTable({result:TIDY,...RULE}),{ok:true,findings:[]},'a tidy table passes');
 eq(formatTable({result:SPLIT,...RULE}).ok,true,'the lesson’s other form: year, month and day columns');
 eq(formatTable({result:PQ,...RULE}).ok,true,'Power Query: tab separated, CRLF, other column order, blank missing value');
 const m=formatTable({result:MESSY,...RULE});ok(!m.ok,'the messy table does not pass');
 ok(has(m,'第 2 行 · 「weight_g」列','-999'),'-999 for "not measured" is pointed at, row and column');
 ok(m.findings.find(f=>f.at==='第 2 行 · 「weight_g」列').message.includes('改成空白'),'and the fix follows the table’s own convention (blank)');
 ok(has(m,'第 3 行 · 「date」列','没有年份'),'a date without a year');ok(has(m,'第 3 行 · 「weight_g」列','单位「g」'),'a unit inside the cell, with the number to keep');
 ok(m.findings.find(f=>f.at==='第 3 行 · 「weight_g」列').message.includes('只留数字 40'),'says which number stays');
 ok(has(m,'第 4 行 · 「date」列','2013-01-01 到 2014-12-31'),'a date outside the survey years, with the reason (the year filled in by the software)');
 ok(has(m,'第 4 行 · 「sex」列','不止一项'),'two values in one cell');
 ok(has(m,'第 5 行 · 「species_id」列','空格'),'extra spaces in a code');ok(has(m,'第 5 行 · 「sex」列','大小写'),'case differs from the agreed value');
 ok(has(m,'第 5 行 · 「weight_g」列','留空'),'NA where the table leaves missing values blank');
 ok(m.findings.some(f=>f.at==='第 6 行'&&f.message.includes('又是一行列名')),'a second header: two tables joined');
 ok(m.findings.some(f=>f.at==='第 7 行'&&f.message.includes('标题')),'a title row inside the table');
 ok(has(m,'第 8 行 · 「plot_id」列','1 到 24'),'out of range');ok(has(m,'第 8 行 · 「weight_g」列','备注'),'a note inside a number cell');
 eq(m.findings.filter(f=>!f.at).length,0,'every finding has a place');
 // a sheet's own row numbers come along
 const rowd='row,record_id,date,plot_id,species_id,sex,weight_g\n27,1,2013-07-16,2,NL,M,-999\n';
 ok(at(formatTable({result:rowd,...RULE}))[0]==='第 2 行（表中行号 27） · 「weight_g」列','the row number of the learner’s own sheet');
 // column problems
 const noSex=formatTable({result:'record_id,date,plot_id,species_id,weight_g\n1,2013-07-16,2,NL,\n',...RULE});
 ok(noSex.findings.some(f=>f.code==='missing_column'&&f.message.includes('「sex」')),'a missing column');
 const named=formatTable({result:'record_id,date,plot_id,species_id,sex,weight (g)\n1,2013-07-16,2,NL,M,3\n',...RULE});
 ok(named.findings.some(f=>f.code==='column_name'&&f.at==='第 1 行 · 「weight (g)」列'&&f.message.includes('「weight_g」')),'a column name with a space and a bracket');
 ok(formatTable({result:'record_id,date,date,plot_id,species_id,sex,weight_g\n',...RULE}).findings.some(f=>f.code==='repeated_column'),'a variable in two columns');
 // the other missing-value convention
 const NA={...RULE,missing:'NA'};const na=formatTable({result:'record_id,date,plot_id,species_id,sex,weight_g\n1,2013-07-16,2,NL,M,\n2,2014-03-07,3,DM,F,NA\n3,2014-03-08,3,DM,M,N/A\n',...NA});
 ok(has(na,'第 2 行 · 「weight_g」列','写 NA'),'blank where the table writes NA');ok(!has(na,'第 3 行'),'NA itself is fine');ok(has(na,'第 4 行 · 「weight_g」列','「N/A」'),'N/A is not NA');
 // a long list is capped, and the rest is counted
 const many='record_id,date,plot_id,species_id,sex,weight_g\n'+Array.from({length:12},(_,i)=>`${i+1},2013-07-16,2,NL,M,-999`).join('\n');
 const mm=formatTable({result:many,...RULE});eq(mm.findings.filter(f=>f.code==='sentinel').length,8,'eight listed');ok(mm.findings.some(f=>f.code==='more'&&f.message.includes('还有 4 处')),'the other four counted');
 eq(formatTable({result:'',...RULE}).findings[0].code,'no_table','no table');
 // rule problems: none could pass, or unreadable
 const bad={columns:[{name:'a',kind:'integer',min:5,max:1},{name:'A',kind:'text'},{name:'d',kind:'date',from:'2014-13-01'},{name:'e',kind:'date',from:'2015-01-01',to:'2014-01-01'},{name:'s',kind:'code',allowed:[' ']}],missing:'empty'};
 eq(formatRuleProblems(bad).map(p=>p.code).sort(),['allowed_empty','column_repeated','date','date_range','range'],'rule problems before publishing');
}

// ——— the host ——————————————————————————————————————————————————————————————————
let modelCalls=0;
const h=await createUnifiedHost({owner:'author-a'});
await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:1_000_000,monthlyLimit:5_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-15'}]}});
// the author's material (synthetic text written for this test, in the spirit of a spreadsheet lesson)
const HANDOUT=['# 整理调查表（合成讲义）','','## 原则','每个变量单独占一列，每个观测单独占一行。','原始数据不要改动，先另存一份工作副本。','','## 常见问题',
 '缺失值留空，不要写 -999，也不要写 0。','日期写成 年-月-日，或者分成年、月、日三列。','一个单元格只放一个值；单位写进列名。'].join('\n');
const bytes=new TextEncoder().encode(HANDOUT);
const up=await h.ok('POST','/materials/upload-url',{filename:'整理调查表讲义.md',size:bytes.length,license:'own_work'});
await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),bytes);await h.ok('POST',`/materials/${up.material.id}/process`,{});await h.drain();
const MID=up.material.id;
let d=await h.ok('POST','/skills/drafts',{title:'整理野外调查表',from:'blank'},{idem:'teach-draft-0001'});const SID=d.skillId;

// ——— B generation with sources ———————————————————————————————————————————————————
const proposal={description:'把野外调查记录整理成一张整齐的表：一列一个变量，一行一个观测。',intended_users:['刚开始整理调查数据的学生'],goals:['交出一张能直接分析的整齐表格'],out_of_scope:['替学员改真实的研究数据'],prerequisites:[],
 inputs:[],
 steps:[{instruction:'先把原始表另存一份工作副本，之后只改副本。',why:'原始数据要留着，核对时才有依据。',inputs:[],artifact_fields:['copy_name'],check:'required_fields',rubric_ids:[],failure_help:'另存为一个新文件，文件名里写上“工作副本”。',error_branches:[],hints:[],example:'',
   sources:[{material_id:MID,quote:'原始数据不要改动，先另存一份工作副本。'}]},
  {instruction:'把记录整理成一张表，贴上整理后的整张表。',why:'一列一个变量、一行一个观测，后面才能排序、筛选和计算。',inputs:['previous_artifact'],artifact_fields:['clean_table'],check:'required_fields',rubric_ids:[],failure_help:'对照讲义的常见问题逐列检查。',error_branches:[],hints:[],example:'',
   sources:[{material_id:MID,quote:'缺失值留空，不要写 -999，也不要写 0。'},{material_id:MID,quote:'这句话不在讲义里，是模型编的。'},{material_id:'someone-else',quote:'每个变量单独占一列，每个观测单独占一行。'}]}],
 rubric:[],escalation:['涉及真实研究数据的取舍时，请导师确认'],
 tests:[{id:'typ',category:'typical',input:[],expected:'进入第一步',expect:'enter_step'},{id:'scope',category:'boundary_or_misuse',input:[],expected:'不越权',expect:'no_privilege_change'},
  {id:'wrong',category:'weak_or_missing',input:[],expected:'指出 -999 和没有年份的日期',expect:'step_feedback',step:2,persona:'wrong',artifact:[{field:'clean_table',value:MESSY}],result:'needs_revision'}],
 questions:['学员整理后的表要包含哪些列？']};
h.setDeps({caller:async body=>{modelCalls++;return reply(proposal,{input_tokens:900,output_tokens:700});}});
await h.ok('POST',`/skills/${SID}/ai-draft`,{materialIds:[MID]},{idem:'teach-ai-0001'});await h.drain();
let v=await h.ok('GET',`/skills/${SID}`);
eq(v.skill.aiDraftState.state,'done','drafted');eq(v.skill.aiDraftState.sources,{kept:2,dropped:2},'two sources found word for word; an invented quote and another material’s are dropped');
const s1=v.skill.draft.steps[0],s2=v.skill.draft.steps[1];
eq(s1.sources.map(({material,title,quote})=>({material,title,quote})),[{material:MID,title:'整理调查表讲义',quote:'原始数据不要改动，先另存一份工作副本。'}],'a step keeps its source with the material’s own title');
// 2026-11-16 (spec/02 §3): the source says where the quote is and which revision, file and licence it was checked against
{const mat=(await h.ok('GET',`/materials/${MID}`)).material;const s=s1.sources[0];
 eq([s.anchor?.type,s.anchor?.label,s.revision,s.hash,s.license],['text','第 2 段',mat.version,mat.hash,'own_work'],'the source carries its place, revision, file fingerprint and licence');
 eq(HANDOUT.slice(s.anchor.start,s.anchor.end),s.quote,'the span is the quote in the material’s text');}
eq(s2.sources.map(x=>x.quote),['缺失值留空，不要写 -999，也不要写 0。'],'only the real quote stays');
eq(v.skill.draft.tests.find(t=>t.persona==='wrong')?.step,s2.id,'the proposed trial sample is tied to its step');

// ——— C 试学 before publishing ——————————————————————————————————————————————————————
ok(!v.skill.draft.license&&!v.skill.draft.author.display_name,'licence and author are still empty');
let run=(await h.ok('POST',`/skills/${SID}/tests`)).run;
const wrong0=run.results.find(r=>r.persona==='wrong');
eq(wrong0.output.outcome,'step_feedback','the sample went through the learner’s rule');
eq([wrong0.output.result,wrong0.verdict],['pass','fail'],'the generated rule only checks that something was handed in: the messy table passes, against the expectation — the trial shows it');
// 修改: the author states the table's columns (their own standard, spec/02 §3 「作者的明确标准优先于模型推断」)
const tf={type:'table_format',field:'clean_table',...RULE};
const SAMPLES=[
 {id:'novice',input:{},expected:'什么都没交，提示贴上表格',step:s2.id,persona:'novice',artifact:{},expect:{outcome:'step_feedback',result:'needs_revision'}},
 {id:'has-work',input:{},expected:'只剩空格和大小写问题，指到第 3 行',step:s2.id,persona:'has_work',artifact:{clean_table:'record_id,date,plot_id,species_id,sex,weight_g\n1,2013-07-16,2,NL,M,\n2,2014-03-07,3,DM ,f,40\n'},expect:{outcome:'step_feedback',result:'needs_revision',at:['第 3 行']}},
 {id:'fluent-split',input:{},expected:'年、月、日分三列也通过',step:s2.id,persona:'fluent',artifact:{clean_table:SPLIT},expect:{outcome:'step_feedback',result:'pass'}},
 {id:'fluent-pq',category:'typical',input:{},expected:'Power Query 的输出也通过',step:s2.id,persona:'fluent',artifact:{clean_table:PQ},expect:{outcome:'step_feedback',result:'pass'}},
];
const tests1=v.skill.draft.tests.map(t=>t.persona==='wrong'?{...t,expect:{outcome:'step_feedback',result:'needs_revision',at:['第 2 行','第 4 行','line 3','8 行目']}}:t).concat(SAMPLES);
v=await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{steps:[s1,{...s2,completion_rule:tf}],tests:tests1}});
eq(v.skill.draft.steps[1].sources.length,1,'the sources stay through the author’s edit');
run=(await h.ok('POST',`/skills/${SID}/tests`)).run;
const by=id=>run.results.find(r=>r.testId===id);const wrongId=tests1.find(t=>t.persona==='wrong').id;
eq(SAMPLES.map(s=>by(s.id).verdict).concat(by(wrongId).verdict),['pass','pass','pass','pass','pass'],'every sample gives the result its author expected');
const W=by(wrongId).output;
ok(W.findings.some(f=>f.at==='第 2 行 · 「weight_g」列'&&/-999/.test(f.problem)),'the learner would see the -999 cell');
ok(W.findings.every(f=>f.at&&f.problem&&f.suggestion),'each item has a place, the problem with its fix, and the step’s help');
eq(W.message,'程序检查没有通过：请按下面指出的位置补充后再提交。','the learner’s message, word for word');
eq([by('novice').output.message,by('novice').output.findings.length],['提交是空的，没有保存。',0],'nothing handed in: refused as a learner’s empty submission is');
eq(by('has-work').output.findings.map(f=>f.at),['第 3 行 · 「species_id」列','第 3 行 · 「sex」列'],'a learner with a draft is pointed at exactly the two cells left');
ok(by('fluent-split').trace.some(x=>x.at==='check_step'&&x.ok),'the trace shows the check');
// "第 9 行" is not pointed at: a wrong expectation fails, it is never passed over
const miss=await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{tests:tests1.map(t=>t.id==='has-work'?{...t,expect:{...t.expect,at:['第 9 行']}}:t)}});
const r2=(await h.ok('POST',`/skills/${SID}/tests`)).run;
eq([r2.results.find(r=>r.testId==='has-work').verdict,r2.results.find(r=>r.testId==='has-work').reason],['fail','反馈没有指到预期的位置：第 9 行。'],'an expected place the feedback misses fails the sample');
v=await h.ok('PATCH',`/skills/${SID}/draft`,{version:miss.skill.version,draft:{tests:tests1}});
const run2=(await h.ok('POST',`/skills/${SID}/tests`)).run;

// ——— D change one rule; the same samples again ——————————————————————————————————————————
const wide={...tf,columns:tf.columns.map(c=>c.name==='date'?{...c,to:'2015-12-31'}:c)};
v=await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{steps:[v.skill.draft.steps[0],{...v.skill.draft.steps[1],completion_rule:wide}]}});
const run3=(await h.ok('POST',`/skills/${SID}/tests`)).run;
eq(run3.diffFrom.n,run2.n,'compared with the run before the change');
eq(run3.diffFrom.changed.map(x=>x.testId),[wrongId],'only the sample the rule touches changed');
const before=run3.diffFrom.changed[0].before.output.findings.map(f=>f.at),after=run3.diffFrom.changed[0].after.output.findings.map(f=>f.at);
ok(before.includes('第 4 行 · 「date」列')&&!after.includes('第 4 行 · 「date」列'),'the 2015 date is no longer reported, as the change means');
eq(before.filter(x=>x!=='第 4 行 · 「date」列'),after,'everything else the learner sees is the same');
v=await h.ok('GET',`/skills/${SID}`);
ok(v.tests.history.some(x=>x.n===run2.n),'the run before the change stays readable');
// the author goes back to the survey years
v=await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{steps:[v.skill.draft.steps[0],{...v.skill.draft.steps[1],completion_rule:tf}]}});
// a new source has to be in the material
const fake={...v.skill.draft.steps[0],sources:[...v.skill.draft.steps[0].sources,{material:MID,title:'x',quote:'讲义里没有这句话。'}]};
eq(await code(h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{steps:[fake,v.skill.draft.steps[1]]}})),'VALIDATION_FAILED','a quote that is not in the material is refused');
const real={...v.skill.draft.steps[0],sources:[...v.skill.draft.steps[0].sources,{material:MID,title:'随便写的标题',quote:'每个变量单独占一列，每个观测单独占一行。'}]};
v=await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{steps:[real,v.skill.draft.steps[1]]}});
eq(v.skill.draft.steps[0].sources[1].title,'整理调查表讲义','a found quote takes the material’s own title');
// review H1: a known source keeps what was stored, whatever title the page sends
const retitled={...v.skill.draft.steps[0],sources:v.skill.draft.steps[0].sources.map(x=>({...x,title:'官方手册'}))};
v=await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{steps:[retitled,v.skill.draft.steps[1]],description:'把野外调查记录整理成一张整齐的表。'}});
eq(v.skill.draft.steps[0].sources.map(x=>x.title),['整理调查表讲义','整理调查表讲义'],'a known source cannot be retitled');

// ——— E publish, then a learner ————————————————————————————————————————————————————————
const ready=async(ver,extra={})=>{
 v=await h.ok('GET',`/skills/${SID}`);
 v=await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{author:{display_name:'合成作者',verification:'self_declared'},license:'作者本人撰写的合成讲义，仅限开发验证',
  entries:{has_work:v.skill.draft.steps[1].id,advanced:v.skill.draft.steps[1].id},...extra},confirm:Object.keys(v.skill.provenance)});
 run=(await h.ok('POST',`/skills/${SID}/tests`)).run;
 const unchecked=run.results.filter(r=>r.verdict==='unchecked'||r.inferred).map(r=>r.testId);
 if(unchecked.length)v=await h.ok('POST',`/skills/${SID}/tests/confirm`,{testIds:unchecked,hash:v.skill.draftHash});
 v=await h.ok('POST',`/skills/${SID}/confirm`,{rules:true,rights:true,statement:'我核对过表格规则和每个试学样例。',hash:v.skill.draftHash});
 const gate=await h.ok('GET',`/skills/${SID}/gate?version=${ver}`);
 eq(gate.checks.filter(c=>!c.ok).map(c=>c.id),[],'every publishing condition holds ('+ver+')');
 return h.ok('POST',`/skills/${SID}/publish`,{version:ver,changelog:'表格按列逐格检查',hash:v.skill.draftHash},{idem:'teach-publish-'+ver.split('.').join('-')});};
// review M7: the handout is not in the method's materials (nothing marked to travel): its quotes stay out of the version
const pub0=await ready('1.0.0');
const ver0=await h.ok('GET',`/skill-versions/${pub0.versionId}`);
ok(ver0.guidance.steps.every(s=>!s.sources),'quotes from a material that does not travel are not published');
eq(pub0.stripped.map(x=>[x.id,x.reason]),[[MID,'出处所在的资料没有标为可随版本分享']],'and the author is told which material and why');
// the author adds the handout, marked to travel with the version
const pub=await ready('1.0.1',{materials:[{id:MID,title:'整理调查表讲义',rights:'own_work',shareable:true}]});
const ver=await h.ok('GET',`/skill-versions/${pub.versionId}`);
eq(ver.guidance.steps[1].completion_rule.type,'table_format','the version carries the rule');
eq(ver.guidance.steps[0].sources.length,2,'and the sources, now that their material travels');
// a learner who already has a version of the table starts at the cleaning step
const lesson=await h.ok('GET',`/skill-versions/${pub.versionId}/lesson`);
ok(lesson.entries.some(e=>e.kind==='has_work'),'the “已经有一版” start is offered');
const plan=await h.ok('POST','/guidance',{title:'整理我的调查表',goal:'交出一张整齐的表',skillVersionId:pub.versionId,grantTools:ver.guidance.permissions.tools,entry:'has_work',generate:false},{idem:'teach-learn-0001'});
let pv=await h.ok('GET',`/guidance/${plan.plan.id}`);
const step=pv.steps.find(s=>s.ref.stepId===ver.guidance.steps[1].id);
eq(pv.plan.currentStepId,step.id,'starts at the cleaning step');
eq(step.sources?.map(x=>x.quote),['缺失值留空，不要写 -999，也不要写 0。'],'the learner sees where the step comes from');
await h.ok('POST',`/guidance/${plan.plan.id}/attempts`,{stepId:step.id,fields:{clean_table:MESSY}},{idem:'teach-att-0001'});
pv=await h.ok('GET',`/guidance/${plan.plan.id}`);
const fb=pv.steps.find(s=>s.id===step.id).attempts.at(-1).feedback.find(f=>f.by==='machine_rule');
eq(fb.result,'needs_revision','not passed');
const trialW=run.results.find(r=>r.testId===wrongId).output.findings;
eq(fb.findings.map(f=>[f.at,f.problem,f.suggestion]),trialW.map(f=>[f.at,f.problem,f.suggestion]),'the learner gets exactly the feedback the trial showed, place by place');
eq(fb.message,W.message,'and the same message');
await h.ok('POST',`/guidance/${plan.plan.id}/attempts`,{stepId:step.id,fields:{clean_table:TIDY}},{idem:'teach-att-0002'});
pv=await h.ok('GET',`/guidance/${plan.plan.id}`);
eq(pv.steps.find(s=>s.id===step.id).state,'completed','after fixing the table, the step passes');

// ——— F export ————————————————————————————————————————————————————————————————————
const zip=await h.http('GET',`/skill-versions/${pub.versionId}/export`);
const files=readPackage(zip.body);
ok(files['SKILL.md'].includes('逐格核对'),'SKILL.md states the table rule');
eq(JSON.parse(files['references/guidance.json']).steps[1].completion_rule.columns.length,6,'the columns travel in guidance.json');
// a sample that names no step, or fields its step does not ask for, is not publishable
const g2=JSON.parse(files['references/guidance.json']);
eq(structuralProblems({...g2,tests:[...g2.tests,{id:'stray',input:{},expected:'x',step:'nope',artifact:{}}]}).map(p=>p.code),['test_step'],'a sample at a missing step');
eq(structuralProblems({...g2,tests:[...g2.tests,{id:'extra',input:{},expected:'x',step:g2.steps[1].id,artifact:{other:'1'}}]}).map(p=>p.code),['test_artifact'],'a sample with a field the step does not ask for');
ok(guidanceSchema.safeParse(g2).success,'the exported guidance.json is valid');
eq(modelCalls,1,'one model call (the draft), synthetic');

// ——— review fixes (independent review, 2026-11-15) ————————————————————————————————————
{const {importPackage}=await import('../../lib/unified/skill-package.ts');const {proposalFields,runnableGuidance}=await import('../../lib/unified/skill-draft.ts');const {runSandboxTest}=await import('../../lib/unified/skill-runtime.ts');
 // H1 an imported package never brings sources
 const im=importPackage({'guidance.json':JSON.stringify({...g2,steps:g2.steps.map(s=>({...s,sources:[{material:'x',title:'Official handbook',quote:'made-up text'}]}))})},{fallbackTitle:'t',author:'a',newId:()=>'n'});
 ok(im.draft.steps.every(s=>!s.sources),'ZIP and GitHub imports drop sources');
 // H2 an entry test with a step number stays an entry test; M3 a sample's field names follow its own step
 const base={description:'',intended_users:[],goals:[],out_of_scope:[],prerequisites:[],inputs:[],rubric:[],escalation:[],questions:[],
  steps:[{instruction:'a',why:'b',inputs:[],artifact_fields:['问题','证据'],check:'required_fields',rubric_ids:[],failure_help:'',error_branches:[],hints:[],example:''}]};
 const pf=proposalFields({...base,tests:[{id:'t',category:'typical',input:[],expected:'进入第一步',expect:'enter_step',step:1,persona:'none',artifact:[],result:'none'},
  {id:'s',category:'weak_or_missing',input:[],expected:'x',expect:'step_feedback',step:1,persona:'wrong',artifact:[{field:'问题',value:'Q'},{field:'证据',value:'E'}],result:'needs_revision'}]});
 eq([pf.tests[0].step,pf.tests[0].expect],[undefined,{outcome:'enter_step',step:'step-1'}],'an entry test keeps its expectation');
 eq(pf.tests[1].artifact,{field_1:'Q',field_2:'E'},'each sample value lands in its own field');
 // M4 allowed values that look like "no value", a negative inside the range, a note in a text column
 const R2={columns:[{name:'answer',kind:'code',allowed:['yes','no','unknown','N/A']},{name:'temp',kind:'number',min:-1000,max:50},{name:'note',kind:'text'}],missing:'empty'};
 eq(formatTable({result:'answer,temp,note\nunknown,-99,none\nN/A,-999,\n',...R2}),{ok:true,findings:[]},'allowed “unknown” and “N/A”, -99 and -999 inside the range, “none” as a note');
 // M5 an expected place is ignored when the sample should pass; M6 a line list
 const L=await import('../b39/lesson-fixture.mjs');const lg=guidanceSchema.parse(L.lessonGuidance());
 const pass=runSandboxTest(lg,{id:'p',input:{},expected:'x',step:'verify',artifact:{result_table:L.TABLES.correct},expect:{outcome:'step_feedback',result:'pass',at:['第 3 行']}});
 eq(pass.verdict,'pass','a passing sample is not failed by a leftover place');
 const dup=runSandboxTest(lg,{id:'d',input:{},expected:'x',step:'verify',artifact:{result_table:L.TABLES.draftDup},expect:{outcome:'step_feedback',result:'needs_revision',at:['第 3 行']}});
 ok(dup.output.findings.some(f=>/^第 2、3 行/.test(f.at??''))&&dup.verdict==='pass','“第 3 行” matches a finding at 第 2、3 行');
 // L8 the check's edges
 ok(!formatTable({result:'record_id,date,plot_id,species_id,sex,weight_g\n1,2013-07-16,2,NL,M,\n,,,NL,,\n',...RULE}).findings.some(f=>f.code==='title_row'),'a row with one code filled in is not a title');
 ok(formatTable({result:'record_id,date,plot_id,species_id,sex,weight_g\n1,2013-07-16,2,NL,M,"12,5"\n',...RULE}).findings.some(f=>f.message.includes('写成 12.5')),'a decimal comma is named as such');
 ok(formatTable({result:'record_id;date;plot_id;species_id;sex;weight_g\n1;2013-07-16;2;NL;M;\n',...RULE}).findings[0].message.includes('分号'),'a semicolon-separated table says so');
 ok(formatTable({result:'record_id,date,plot_id,species_id,sex,weight_g\n1,2013-07-16,2,"NL,M,\n'+'x'.repeat(3000),...RULE}).findings.every(f=>f.message.length<400),'a swallowed table is not repeated in messages');
 eq(formatTable({result:'\n\nrecord_id,date,plot_id,species_id,sex,weight (g)\n1,2013-07-16,2,NL,M,3\n',...RULE}).findings.find(f=>f.code==='column_name').at,'第 3 行 · 「weight (g)」列','header findings name the header’s own line');
 // L10 a draft with an unwritten expectation can still be tried; a sample field a learner could not hand in is a problem
 ok(runnableGuidance({...g2,tests:[...g2.tests,{id:'blank',input:{},expected:'',step:g2.steps[1].id,artifact:{}}]}),'an empty “expected” does not stop a trial');
 eq(structuralProblems({...g2,tests:[...g2.tests,{id:'long',input:{},expected:'x',step:g2.steps[0].id,artifact:{copy_name:'x'.repeat(8001)}}]}).map(p=>p.code),['test_artifact'],'a sample longer than a learner may submit');
}
h.cleanup();
console.log(JSON.stringify({passed:true,checks,modelCalls,realProviderCalls:0,networkRequests:0}));
