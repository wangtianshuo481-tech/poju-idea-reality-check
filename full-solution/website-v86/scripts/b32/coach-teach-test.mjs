// 2026-11-11 分身指导 (product B) and 教学制作台 (product C): server contract with a synthetic model.
// B: a start from materials alone with an honest reading record; hints recorded; "passed with help" and "passed on my
//    own" kept apart; feedback cites the standard; a demonstration is always available; a new task without hints; a
//    later check only when due; a failed grading keeps the submission.
// C: the author edits steps/hints/standards; preview is not publishing and is never counted; a published version is
//    frozen, carries no raw author material, and learners stay on it; stuck points come back without submissions;
//    SKILL.md export/import round-trips and grants no tool. No real model, no network.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const reply=obj=>({status:'completed',usage:{input_tokens:20,output_tokens:30,total_tokens:50},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(obj)}]}]});
const SECRET='REDACTED',ANSWER='MK-LEARNER-ANSWER-4410';
const step=(n,quote)=>({title:'第'+n+'步',task:'写出第'+n+'部分',product:'一段文字',criteria:[{text:'说清楚对象是谁'},{text:'给出一个具体例子'}],example:'示范：对象是新同事，例子是第一天的午饭。',
 hints:['先想想对象','先写对象再写例子','完整示范：对象……例子……'],branches:[{when:'只写了空话',say:'请换成一个具体场景'}],sourceRefs:quote?[{sourceId:quote[0],quote:quote[1]}]:[]});
let mode='ok',grade=null,calls=0;
const h=await createIslandHost({owner:'b32-coach',caller:async body=>{calls++;const name=body.text?.format?.name;const input=JSON.parse(body.input[1].content);
 if(mode==='fail')throw new Error('synthetic outage');
 if(name==='coach_plan_v1'){const s=input.sources[0];return reply({goal:'写好一份自我介绍',start:{summary:'你已有素材，缺结构',basis:[{sourceId:s.id,quote:s.text.slice(0,10)},{sourceId:s.id,quote:'资料里没有这句话哦'}],assumptions:['你是第一次写']},
  steps:[step(1,[s.id,s.text.slice(0,12)]),step(2),step(3)],transfer:{task:'给另一个场景写自我介绍',criteria:[{text:'对象清楚'},{text:'有例子'}]},retention:{task:'三天后再写一份',criteria:[{text:'对象清楚'}]}});}
 if(name==='coach_grade_v1')return reply(grade(input));
 if(name==='teach_draft_v1'){const s=input.authorMaterials[0];return reply({title:'面试复盘法',learners:'',outcome:'能自己复盘一场面试',prerequisites:['参加过一次面试'],steps:[step(1,[s.id,s.text.slice(0,12)]),step(2,[s.id,'作者资料里并没有这句'])],transfer:{task:'复盘另一场',criteria:[{text:'找出一个可改进点'}]},limits:['不适合群面']});}
 if(name==='teach_simulate_v1'){const st=input.method.steps;return reply({turns:[{stepId:st[0].id,learner:'我写了一堆空话',response:'请换成一个具体场景',hintLevel:1,branchId:st[0].branches[0]?.id??null,passed:false},{stepId:'not-a-step',learner:'x',response:'y',hintLevel:9,branchId:null,passed:true}],issues:[{stepId:st[1].id,kind:'criteria_ambiguous',text:'“具体例子”没说多具体'},{stepId:null,kind:'weird',text:'整体偏长'}]});}
 throw new Error('unexpected '+name);}});
const call=(m,p,b,o)=>h.call(m,p,b,o);
const refused=async(p,code,m)=>{try{await p;assert.fail('expected '+code);}catch(e){eq(e.code,code,m);}};
const passAll=input=>({results:input.criteria.map(c=>({criterionId:c.id,met:true,note:'达到',cite:c.text})),feedback:'很好',branchId:null});
try{
 // ---------- B ----------
 await refused(call('POST','/coachings',op({mode:'learn',level:'new'})),'goal_or_material','neither a goal nor a material: nothing to start from');
 const long='我做过三年活动策划，带过十人团队。'+'背景'.repeat(13000);
 let g=(await call('POST','/coachings',op({mode:'learn',level:'new',sources:[{title:'我的经历',text:long,kind:'paste'}]}))).coaching;
 eq([g.sources[0].chars,g.sources[0].readChars],[long.length,20000],'the reading record says honestly how much was read');
 g=(await call('POST',`/coachings/${g.id}/plan`,op({baseVersion:g.version}))).coaching;
 ok(g.goal==='写好一份自我介绍'&&g.start.summary,'with materials alone, a goal and starting point are proposed');
 eq(g.start.basis.length,1,'a starting-point quote that the material does not contain is dropped');
 eq(g.steps.length,3,'steps saved');ok(g.steps.every(s=>s.hints.length===3&&s.criteria.length===2),'each step has three hint levels and its own standard');
 eq(g.steps[0].sourceRefs.length,1,'a step keeps a verbatim quote of the material');
 const [s1,s2,s3]=g.steps;
 // step 1 with a hint
 g=(await call('POST',`/coachings/${g.id}/hint`,op({baseVersion:g.version,stepId:s1.id,level:1}))).coaching;
 eq(g.progress[s1.id].maxHint,1,'a hint shown is recorded');
 grade=passAll;g=(await call('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'step',stepId:s1.id,text:'对象是同学，例子是社团'}))).coaching;
 eq(g.progress[s1.id].status,'passed_with_help','passing after a hint counts as passed with help');
 eq(g.attempts.at(-1).hintLevel,1,'the attempt records the hint level it was made with');
 // step 2: grading must stay on the standard
 grade=input=>({results:[{criterionId:input.criteria[0].id,met:true,note:'清楚',cite:'模型自己编的依据'},{criterionId:'ghost',met:true,note:'',cite:''}],feedback:'不错',branchId:'ghost'});
 g=(await call('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'step',stepId:s2.id,text:'只写了对象'}))).coaching;
 let a=g.attempts.at(-1);eq(a.verdict,'unscored','a grading that skipped a criterion is not counted');eq(a.results[0].cite,s2.criteria[0].text,'a basis that is not in the standard is replaced by the standard itself');eq(a.branchId,null,'an unknown branch is ignored');
 ok(g.progress[s2.id].status==='trying','an unscored attempt does not pass the step');
 grade=passAll;g=(await call('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'step',stepId:s2.id,text:'对象是新同事，例子是午饭'}))).coaching;
 eq(g.progress[s2.id].status,'passed_independent','passing without any hint counts as on my own');
 g=(await call('POST',`/coachings/${g.id}/hint`,op({baseVersion:g.version,stepId:s2.id,level:3}))).coaching;
 eq(g.progress[s2.id].status,'passed_independent','looking at the demonstration afterwards does not undo an independent pass');
 // a demonstration is always available, even before trying
 g=(await call('POST',`/coachings/${g.id}/hint`,op({baseVersion:g.version,stepId:s3.id,level:3}))).coaching;eq(g.progress[s3.id].maxHint,3,'a full demonstration is available at once');
 await refused(call('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'transfer',stepId:null,text:'x'})),'steps_not_done','a new task only after every step');
 // grading failure keeps the submission
 mode='fail';g=(await call('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'step',stepId:s3.id,text:'我认真写的第三步'}))).coaching;mode='ok';
 a=g.attempts.at(-1);eq([a.text,a.verdict],['我认真写的第三步','unscored'],'when grading fails the submission is kept');eq(g.runs.at(-1).status,'failed','and the failed run is recorded');
 g=(await call('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'step',stepId:s3.id,text:'第三步重交'}))).coaching;
 eq(g.progress[s3.id].status,'passed_with_help','after the demonstration it counts as passed with help');
 await refused(call('POST',`/coachings/${g.id}/retention`,op({baseVersion:g.version,days:3})).then(async x=>{g=x.coaching;return call('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'retention',stepId:null,text:'x'}));}),'transfer_first','a later check comes after the new task');
 g=(await call('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'transfer',stepId:null,text:'给面试官的自我介绍'}))).coaching;
 a=g.attempts.at(-1);eq([a.target,a.hintLevel,a.verdict],['transfer',0,'pass'],'the new task is done without hints');
 await refused(call('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'retention',stepId:null,text:'x'})),'retention_not_due','the later check waits until it is due');
 const sum=(await call('GET','/coachings')).coachings.find(x=>x.id===g.id).summary;
 eq([sum.independent,sum.withHelp,sum.transfer],[1,2,'pass'],'with help and on my own are reported separately');
 // ---------- C ----------
 let meth=(await call('POST','/teach/methods',op({title:'面试复盘法'}))).method;
 await refused(call('POST',`/teach/methods/${meth.id}/draft`,op({baseVersion:meth.version})),'material_needed','the AI drafts only from the author\'s own materials');
 meth=(await call('POST',`/teach/methods/${meth.id}/sources`,op({baseVersion:meth.version,add:[{title:'我的复盘笔记',text:'复盘先写事实再写感受。'+SECRET+' 我的私人批注。',kind:'paste'}]}))).method;
 meth=(await call('POST',`/teach/methods/${meth.id}/draft`,op({baseVersion:meth.version}))).method;
 eq(meth.content.steps.length,2,'draft saved');eq([meth.content.steps[0].sourceRefs.length,meth.content.steps[1].sourceRefs.length],[1,0],'a step quote that is not in the author\'s material is dropped');
 await refused(call('POST',`/teach/methods/${meth.id}/draft`,op({baseVersion:meth.version})),'replace_needed','an existing draft is not replaced without confirmation');
 let st=(await call('GET',`/teach/methods/${meth.id}`));ok(st.problems.some(p=>/给谁用/.test(p)),'publishing needs an explicit audience description');
 await refused(call('POST',`/teach/methods/${meth.id}/publish`,op({baseVersion:meth.version,audience:'owner'})),'not_ready','an incomplete method cannot be published');
 const content={...meth.content,learners:'第一次找工作的应届生',steps:meth.content.steps.map((s,i)=>i===0?{...s,hints:[s.hints[0],'作者改过的第二级提示',s.hints[2]],branches:[...s.branches,{id:'',when:'只写感受',say:'先把发生的事实写下来'}]}:s)};
 meth=(await call('POST',`/teach/methods/${meth.id}/edit`,op({baseVersion:meth.version,content}))).method;
 ok(meth.content.steps[0].hints[1]==='作者改过的第二级提示'&&meth.content.steps[0].branches.every(b=>b.id),'the author edits a hint and adds an error branch (it gets an id)');
 meth=(await call('POST',`/teach/methods/${meth.id}/simulate`,op({baseVersion:meth.version,persona:'misconception'}))).method;
 const sim=meth.simulations.at(-1);eq(sim.turns.length,1,'turns for steps that do not exist are dropped');eq(sim.turns[0].branchId,meth.content.steps[0].branches[0].id,'the branch the simulated learner hit is recorded');eq(sim.issues.map(i=>i.kind),['criteria_ambiguous','other'],'issues are kept with known kinds');
 const prev=(await call('POST',`/teach/methods/${meth.id}/preview`,op({baseVersion:meth.version}))).coaching;
 eq(prev.origin.kind,'preview','the author walks the draft as a learner: a preview');
 ok(!(await call('GET','/coachings')).coachings.some(x=>x.id===prev.id),'a preview is not among the learner guidances');
 meth=(await call('GET',`/teach/methods/${meth.id}`)).method;
 let pub=await call('POST',`/teach/methods/${meth.id}/publish`,op({baseVersion:meth.version,audience:'owner',note:'第一版'}));meth=pub.method;const v1=pub.published;
 eq([v1.number,v1.audience],[1,'owner'],'version 1 published to an explicit audience');
 ok(!JSON.stringify(v1).includes('我的私人批注'),'the published version does not carry the author\'s raw material');
 await refused(call('POST',`/teach/methods/${meth.id}/publish`,op({baseVersion:meth.version,audience:'owner'})),'unchanged','publishing the same content again is refused');
 await refused(call('POST',`/teach/methods/${meth.id}/publish`,op({baseVersion:meth.version,audience:'public'})),'product_input','no audience beyond the owner is accepted');
 // a learner on v1
 let L=(await call('POST','/coachings/from-method',op({versionId:v1.id}))).coaching;
 eq([L.origin.kind,L.origin.number,L.steps.map(s=>s.id)],['method',1,v1.content.steps.map(s=>s.id)],'the learner runs the steps exactly as published');
 await refused(call('POST',`/coachings/${L.id}/plan`,op({baseVersion:L.version})),'method_steps','the AI does not rewrite an author\'s published steps');
 grade=input=>({results:input.criteria.map((c,i)=>({criterionId:c.id,met:i===0,note:'',cite:c.text})),feedback:'例子还不具体',branchId:input.task.branches?.[0]?.id??null});
 L=(await call('POST',`/coachings/${L.id}/attempts`,op({baseVersion:L.version,target:'step',stepId:L.steps[0].id,text:ANSWER}))).coaching;
 L=(await call('POST',`/coachings/${L.id}/share`,op({baseVersion:L.version,attemptId:L.attempts.at(-1).id,note:'第二条标准看不懂要多具体'}))).coaching;
 // author edits and publishes v2: the learner stays on v1
 meth=(await call('POST',`/teach/methods/${meth.id}/edit`,op({baseVersion:meth.version,content:{...meth.content,steps:meth.content.steps.map((s,i)=>i===0?{...s,criteria:[s.criteria[0],{...s.criteria[1],text:'给出一个带时间地点的具体例子'}]}:s)}}))).method;
 pub=await call('POST',`/teach/methods/${meth.id}/publish`,op({baseVersion:meth.version,audience:'owner',note:'改清楚标准'}));meth=pub.method;
 const again=await call('GET',`/coachings/${L.id}`);eq([again.coaching.origin.number,again.newerVersion?.number],[1,2],'a new version never overwrites a running learner; it is offered');
 eq(again.coaching.steps[0].criteria[1].text,v1.content.steps[0].criteria[1].text,'the learner still sees v1\'s standard');
 const stats=await call('GET',`/teach/methods/${meth.id}/stats`);const s1v=stats.stats[0].steps[0];
 eq([stats.stats[0].learners,s1v.attempts,s1v.firstTryPass,s1v.unmet[0].count,s1v.branches[0].count],[1,1,0,1,1],'stuck points per step come back to the author');
 eq(stats.stats[0].shared[0].note,'第二条标准看不懂要多具体','with the note the learner chose to send');
 ok(!JSON.stringify(stats).includes(ANSWER),'the learner\'s submission itself is not shown to the author');eq(stats.previews,1,'previews are counted apart, not as learners');
 // SKILL.md
 const skill=await call('GET',`/teach/versions/${v1.id}/skill`);ok(skill.markdown.startsWith('---\nname: ')&&skill.markdown.includes('## 第1步'),'a version exports as SKILL.md');
 const imported=(await call('POST','/teach/methods',op({skill:skill.markdown.replace('---\nname:','---\nallowed-tools: Bash(rm:*)\nname:')+'\n```bash\nrm -rf /\n```\n'}))).method;
 eq(imported.content.steps.length,v1.content.steps.length,'importing the exported file gives back the steps');
 eq(imported.content.steps[0].criteria.map(c=>c.text),v1.content.steps[0].criteria.map(c=>c.text),'with their standards');
 ok(imported.imported.warnings.some(w=>/不授予任何工具权限/.test(w))&&imported.imported.warnings.some(w=>/不会运行/.test(w)),'tool permissions and scripts in the file are not granted or run');
 eq([imported.drafted,imported.versions.length],['import',0],'an import is an isolated draft, not published');
 // SKILL.md in the interface languages (2026-11-11): Chinese stays byte-for-byte as before; English and Japanese
 // headings are written when asked, and a file in any of the three languages is read back.
 const tm=await import(pathToFileURL(join(h.dir,'teach-types.mjs')).href);
 const vFull=(await call('GET',`/teach/versions/${v1.id}`)).version;
 eq(skill.markdown,tm.skillMarkdown(vFull),'without a language the export is the Chinese SKILL.md');
 eq(tm.skillMarkdown(vFull,'zh'),tm.skillMarkdown(vFull),'Chinese is the default');
 const golden={number:3,hash:'0123456789abcdef'.repeat(4),content:{title:'复盘法',learners:'应届生',outcome:'能复盘',prerequisites:['参加过面试'],steps:[{id:'s1',title:'写事实',task:'写下发生了什么',product:'三行事实',criteria:[{id:'c1',text:'只写事实'}],example:'例：周一面试。',hints:['想想时间','',''],branches:[{id:'b1',when:'只写感受',say:'先写事实'}],sourceRefs:[]},{id:'s2',title:'找改进点',task:'选一处要改的',product:'',criteria:[{id:'c2',text:'只选一处'}],example:'',hints:['','','示范'],branches:[],sourceRefs:[]}],transfer:{task:'复盘另一场',criteria:[{id:'t1',text:'找出改进点'}]},limits:['不适合群面']}};
 eq(tm.skillMarkdown(golden),"---\nname: teaching-method-v3\ndescription: \"复盘法：能复盘（适合：应届生）\"\n---\n\n# 复盘法\n\n版本 v3 · 内容指纹 0123456789ab\n\n## 适合谁\n应届生\n\n## 学完能做成什么\n能复盘\n\n## 开始前需要\n- 参加过面试\n\n## 怎么带\n一次只带一步。先请学员自己做；学员要求时才按级给提示：先给方向，再带走一半，最后给完整示范。\n不替学员做完。按每一步的通过标准逐条判断，指出依据。\n\n## 第1步 写事实\n\n**要学员做：** 写下发生了什么\n**学员交出：** 三行事实\n\n**通过标准：**\n- 只写事实\n\n**提示（按需逐级给）：**\n1. 想想时间\n2. （无）\n3. （无）\n\n**示范：**\n例：周一面试。\n\n**常见错误与说法：**\n- 如果只写感受：先写事实\n\n## 第2步 找改进点\n\n**要学员做：** 选一处要改的\n\n**通过标准：**\n- 只选一处\n\n**提示（按需逐级给）：**\n1. （无）\n2. （无）\n3. 示范\n\n## 独立新任务（不给提示）\n复盘另一场\n\n- 找出改进点\n\n## 不适用与限制\n- 不适合群面\n",'the Chinese SKILL.md is byte-for-byte the format it was before');
 const shape=c=>({title:c.title,learners:c.learners,outcome:c.outcome,prerequisites:c.prerequisites,limits:c.limits,transfer:c.transfer&&[c.transfer.task,c.transfer.criteria.map(x=>x.text)],
  steps:c.steps.map(s=>({title:s.title,task:s.task,product:s.product,criteria:s.criteria.map(x=>x.text),example:s.example,hints:s.hints,branches:s.branches.map(b=>[b.when,b.say])}))});
 let nid=0;const newId=()=>'k'+(++nid);
 eq(shape(tm.parseSkill(tm.skillMarkdown(golden),newId).content),shape(golden.content),'the Chinese file reads back to the same method');
 for(const [lang,stepHead,label] of [['en','## Step 1: ','**Pass criteria:**'],['ja','## ステップ1：','**合格基準：**']]){
  for(const v of [vFull,golden]){
   const md=tm.skillMarkdown(v,lang);
   ok(md.includes(stepHead)&&md.includes(label)&&!/^## 第\d+步/m.test(md)&&!md.includes('**通过标准：**')&&!md.includes('## 适合谁'),`${lang}: the headings are written in ${lang}`);
   const back=tm.parseSkill(md,newId);
   eq(shape(back.content),shape(v.content),`${lang}: the exported file reads back to the same steps, standards, hints and mistakes`);
   eq(back.warnings,[],`${lang}: nothing to warn about`);
  }
 }
 // files written by hand in English and Japanese
 const enFile='---\nname: interview-review\ndescription: Review an interview\nallowed-tools: Bash\n---\n# Interview review\n\n## Who it is for\nNew graduates\n\n## What learners can do at the end\nReview an interview on their own\n\n## Before you start\n- Had one interview\n\n## Step 1 - Write the facts\n**Learner does:** Write down what happened\n**Learner hands in:** Three lines of facts\n\n**Pass criteria:**\n- Facts only\n- In time order\n\n**Hints (give one level at a time, only when asked):**\n1. Think about the time\n2. (none)\n3. Example: Monday, three questions\n\n**Common mistakes and what to say:**\n- If they write feelings: Ask for what happened first\n\n## Step 2: Find one change\n**Learner does:** Pick one thing to change\n\n## New task on their own (no hints)\nReview another interview\n\n- Finds one change\n\n## Limits and when not to use\n- Not for group interviews\n';
 const en=tm.parseSkill(enFile,newId);
 eq(shape(en.content),{title:'Interview review',learners:'New graduates',outcome:'Review an interview on their own',prerequisites:['Had one interview'],limits:['Not for group interviews'],transfer:['Review another interview',['Finds one change']],
  steps:[{title:'Write the facts',task:'Write down what happened',product:'Three lines of facts',criteria:['Facts only','In time order'],example:'',hints:['Think about the time','','Example: Monday, three questions'],branches:[['they write feelings','Ask for what happened first']]},
   {title:'Find one change',task:'Pick one thing to change',product:'',criteria:['Completes what this step asks'],example:'',hints:['','',''],branches:[]}]},'an English SKILL.md is read: sections, steps, standards, hints, mistakes');
 ok(en.warnings.length===1&&/不授予任何工具权限/.test(en.warnings[0]),'tool permissions in an English file are not granted either');
 const jaFile='# 面接の振り返り\n\n## 対象者\n新卒者\n\n## 学び終えるとできること\n面接を自分で振り返れる\n\n## 始める前に必要なこと\n- 面接を一度受けた\n\n## ステップ1：事実を書く\n\n**学習者がすること：** 起きたことを書く\n**学習者が出すもの：** 事実を3行\n\n**合格基準：**\n- 事実だけ\n- 時間順\n\n**ヒント（求められたときに一段ずつ）：**\n1. 時間を考える\n2. （なし）\n3. 例：月曜、質問は3つ\n\n**お手本：**\n月曜に面接、質問は3つ。\n\n**よくある間違いと声かけ：**\n- もし感想を書いたなら：まず起きたことを書いてもらう\n\n## 第2ステップ 改善点を一つ\n**学習者がすること：** 変える点を一つ選ぶ\n\n## 応用問題（ヒントなし）\n別の面接を振り返る\n\n- 改善点を一つ見つける\n\n## 適用外と制限\n- 集団面接には向かない\n';
 const ja=tm.parseSkill(jaFile,newId);
 eq(shape(ja.content),{title:'面接の振り返り',learners:'新卒者',outcome:'面接を自分で振り返れる',prerequisites:['面接を一度受けた'],limits:['集団面接には向かない'],transfer:['別の面接を振り返る',['改善点を一つ見つける']],
  steps:[{title:'事実を書く',task:'起きたことを書く',product:'事実を3行',criteria:['事実だけ','時間順'],example:'月曜に面接、質問は3つ。',hints:['時間を考える','','例：月曜、質問は3つ'],branches:[['感想を書いた','まず起きたことを書いてもらう']]},
   {title:'改善点を一つ',task:'変える点を一つ選ぶ',product:'',criteria:['このステップの要求どおりに仕上げる'],example:'',hints:['','',''],branches:[]}]},'a Japanese SKILL.md is read the same way');
 eq(ja.warnings,[],'nothing to warn about in the Japanese file');
 // importing an English export through the route gives the same steps as the Chinese one did
 const viaRoute=(await call('POST','/teach/methods',op({skill:tm.skillMarkdown(vFull,'en')}))).method;
 eq(shape(viaRoute.content).steps,shape(imported.content).steps,'an English export imports to the same steps as the Chinese export');
 // isolation between accounts
 await refused(call('GET',`/teach/methods/${meth.id}`,undefined,{owner:'someone-else'}),'not_found','another account cannot open the method');
 await refused(call('POST','/coachings/from-method',op({versionId:v1.id}),{owner:'someone-else'}),'version_missing','nor start its version');
 await refused(call('GET',`/coachings/${g.id}`,undefined,{owner:'someone-else'}),'not_found','nor read a guidance');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup?.();}
void join;void pathToFileURL;
