// 个人行动指导 feedback (2026-11-16; 用户：「反馈是否引用本人原话」; v3 spec/03 G02 「第一次反馈尽量指出最有用的一处，引用本人刚写的句子」,
// §反馈「反馈首先回答『这次你已经做到什么』『最影响下一步的一点』『下一次为什么这样安排』」). Found in the real run: a try whose
// done signal was met got a review with nothing in it — no quote, nothing for the next step. Now every AI review says
// what the version already does and the one place that matters most next, in the person's own words:
//  A a passed try still gets 已经做到 and 最影响下一步的一点, quoting the person verbatim; the review sees the goal
//  B a quote the person did not write is removed (the place stays); C a place that is not in the work is removed
//  D the try carried into the goal keeps it; a later version's review sees the goal and its done standard, and says it too
//  E the export has it; F an older answer without these fields still reads; G the model is asked for both every time
// In-memory database, synthetic identity, clock and model; no network, no real model.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let now=Date.parse('2026-11-16T10:00:00.000Z');const clock={now:()=>now};
const h=await createUnifiedHost({owner:'learner-f',clock});
const calls=[];
const TRY={action:'用中文先写出一个项目的 3 句说明：做了什么、你负责什么、结果是什么',why:'先把内容想清楚，再转成英语',inputs:[],artifact:'项目三句话草稿',fields:['做了什么','我负责什么','结果是什么'],done_when:'三句话都写出来，每句都能读懂',exit_when:'想不起来就只写一个最简单的项目事实',kind:'try'};
const STEPS=[{action:'把三句说明改成英文，结果那句写成能核实的变化',why:'面试官要能核对',inputs:[],artifact:'英文三句',fields:['英文三句'],done_when:'三句英文里有角色、做法和一个能核实的结果',exit_when:'写不出结果就先写谁在用它',kind:'try'}];
const GOAL='我想在英语面试里把做过的项目讲清楚，一开口就卡';
let review=null;let trialSteps=null;
const caller=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);calls.push({name,input,schema:body.text?.format?.schema,system:String(body.instructions??body.input.filter(m=>m.role==='system'||m.role==='developer').map(m=>typeof m.content==='string'?m.content:JSON.stringify(m.content)).join('\n'))});
 if(name==='guide_steps')return reply({steps:/只需要第一个/.test(input.note??'')?trialSteps??[TRY]:STEPS});
 if(name==='guide_review')return reply(typeof review==='function'?review(input):review);
 throw new Error('unexpected model call '+name);};
h.setDeps({caller});
await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-16'}]}});
const WORK={做了什么:'I cleaned the data.',我负责什么:'I built the charts.',结果是什么:'It was useful for the team.'};
const passed=(focus,achieved='三句话都写出来了：做了什么、负责什么和结果各一句。')=>({issues:[],levels:[{criterion_id:'done_when',level:2}],state:'completed',basis:'三句都在',achieved,focus});
let n=0;
const tryOnce=async(rev,fields=WORK)=>{review=rev;n++;
 let tr=(await h.ok('POST','/guidance/trials',{goal:GOAL},{idem:'ff-trial-000'+n})).trial;await h.drain();
 tr=(await h.ok('POST',`/guidance/trials/${tr.id}/try`,{fields},{idem:'ff-try-000'+n})).trial;await h.drain();
 return (await h.ok('GET','/guidance/trials/'+tr.id)).trial;};

// ——— A a passed try still says what matters most next, in the person's words ————————————————
const FOCUS={location:'结果是什么',quote:'It was useful for the team.',point:'结果这句没说谁用了、改变了什么，面试官没法核实。',next:'下一次把结果写成谁在用、省了什么，用你自己的数字。'};
let tr=await tryOnce(passed(FOCUS));
eq(tr.feedback.result,'pass','the try met its done signal');
eq(tr.feedback.achieved,'三句话都写出来了：做了什么、负责什么和结果各一句。','it says what this version already does');
eq(tr.feedback.focus,FOCUS,'and the one place that matters most next, quoting the person verbatim');
eq(tr.feedback.notes,[],'nothing was removed');
const rin=calls.filter(c=>c.name==='guide_review').at(-1).input;
eq(rin.goal,{goal:GOAL,done_when:null},'the review is measured against the person’s goal, not only the try’s done signal');
const firstTrial=tr;

// ——— B a quote the person did not write is removed; the place stays ————————————————————
tr=await tryOnce(passed({...FOCUS,quote:'It was very helpful for everyone.'}));
eq([tr.feedback.focus.location,tr.feedback.focus.quote,tr.feedback.focus.point],['结果是什么',null,FOCUS.point],'a quote that is not in the work is dropped, the place and the point stay');
ok(tr.feedback.notes.includes('「最影响下一步的一点」引用的原文在作品里找不到，去掉了引用。'),'and the page says so');
// spacing and full-width forms do not count as a different quote (same rule as issue quotes)
tr=await tryOnce(passed({...FOCUS,quote:'It  was useful   for the team.'}));
eq(tr.feedback.focus.quote,'It  was useful   for the team.','the same words with other spacing are the person’s words');
// quote marks the model wraps around the words do not make them someone else's (review: the issue rule ignores them too)
tr=await tryOnce(passed({...FOCUS,quote:'「It was useful for the team.」'}));
eq([tr.feedback.focus.quote,tr.feedback.notes],['「It was useful for the team.」',[]],'a quote in 「」 is still the person’s words');
tr=await tryOnce(passed({location:'结果是什么',quote:'我觉得还行',point:'结果说得太虚',next:'写出谁用了它'}),{...WORK,结果是什么:'我觉得“还行”，但说不清楚。'});
eq(tr.feedback.focus.quote,'我觉得还行','quote marks inside the person’s words do not count either');
// the quote decides the field when the model named another one (review)
tr=await tryOnce(passed({...FOCUS,location:'做了什么'}));
eq([tr.feedback.focus.location,tr.feedback.focus.quote],['结果是什么','It was useful for the team.'],'a real quote moves the focus to the field it is in');
tr=await tryOnce(passed({...FOCUS,location:'我负责什么和结果是什么'}));
eq([tr.feedback.focus.location,tr.feedback.focus.quote],['结果是什么','It was useful for the team.'],'of two named fields, the one holding the quote');

// ——— N numbers: the feedback is shown as the model wrote it; there is no program check for made-up numbers (three
// reviews found every pattern rule misleading both ways) — the prompt asks the model not to, and that is reported
const NEXT='下一次写成「每周省了 2 小时，快了 20%」，用 2 句话说完。';
tr=await tryOnce(passed({...FOCUS,next:NEXT},'三句都写了。'));
eq([tr.feedback.focus.next,tr.feedback.notes],[NEXT,[]],'the feedback’s words are not changed and no note claims anything about its numbers');
ok(/不要替本人编造数字/.test(calls.filter(c=>c.name==='guide_review').at(-1).system??''),'the review is told not to make up numbers for the person');

// ——— L too long is cut, not a failed review (review) ————————————————————————————————————
tr=await tryOnce(passed({...FOCUS,point:'很'.repeat(450)},'做'.repeat(350)));
eq([tr.feedback.result,tr.feedback.achieved.length,tr.feedback.focus.point.length],['pass',300,400],'an over-long sentence is cut; the result stands');

// ——— C a place that is not in the work is removed ——————————————————————————————————
tr=await tryOnce(passed({location:'整体',quote:'helpful for everyone',point:'要更具体',next:'多写一点'}));
eq(tr.feedback.focus,null,'a focus that points nowhere in the work is not shown');
ok(tr.feedback.notes.includes('「最影响下一步的一点」没有指出作品里的具体位置，已删除。'),'and the page says so');
tr=await tryOnce(passed({location:'结果是什么',quote:'',point:'  ',next:'x'}));
eq(tr.feedback.focus,null,'an empty point is not a focus');
ok(tr.feedback.notes.includes('「最影响下一步的一点」没有写清为什么或下一次怎么做，已删除。'),'and that is said, not dropped silently');
// a quote alone finds its field when the location names none
tr=await tryOnce(passed({location:'第三句',quote:'I built the charts.',point:'职责只说了做图',next:'说清你在团队里的角色'}));
eq(tr.feedback.focus.location,'我负责什么','the quote locates the field');

// ——— D carried into the goal; a later version's review sees the goal and says it too ——————————
const cont=await h.ok('POST',`/guidance/trials/${firstTrial.id}/continue`,{goal:'英语面试里能不看稿讲清楚两个做过的项目',doneWhen:'换一个项目也能不看稿讲清楚：角色、做法、能核实的结果'},{idem:'ff-cont-0001'});await h.drain();
const PID=cont.plan.id;let pv=await h.ok('GET','/guidance/'+PID);
const s1=pv.steps[0];const fb1=s1.attempts[0].feedback.find(f=>f.by==='model_review');
eq([s1.state,fb1.result,fb1.focus,fb1.achieved],['completed','pass',FOCUS,firstTrial.feedback.achieved],'the try’s feedback came along with what it already does and the one place for next time');
eq(pv.plan.fromTrial.feedback.focus,FOCUS,'the plan keeps the try as it was');
const s2=pv.steps.find(s=>s.instruction===STEPS[0].action);
const pvNothingYet=structuredClone(pv);// step 2 is current and has nothing of its own yet (rendered at the end)
const V2={英文三句:'I led the sales dashboard project. I cleaned three years of order data and built six weekly charts. The team now finishes its Monday report in 30 minutes instead of 3 hours.'};
review=input=>({issues:[{criterion_id:'done_when',location:'英文三句',quote:'built six weekly charts',problem:'做法没说为什么是六张图',suggestion:'补一句你为什么这样做'}],levels:[{criterion_id:'done_when',level:1}],state:'needs_revision',basis:'结果可核实，做法还缺理由',
 achieved:'结果那句已经能核实：每周报告从 3 小时变成 30 分钟。',focus:{location:'英文三句',quote:'I cleaned three years of order data and built six weekly charts.',point:'做法这句只列了做了什么，没说为什么这样做，面试官会追问。',next:'下一次在做法后面补半句理由，再练一遍不看稿说。'}});
await h.ok('POST',`/guidance/${PID}/attempts`,{stepId:s2.id,fields:V2},{idem:'ff-att-0002'});await h.drain();
const rin2=calls.filter(c=>c.name==='guide_review').at(-1).input;
eq(rin2.goal,{goal:'英语面试里能不看稿讲清楚两个做过的项目',done_when:'换一个项目也能不看稿讲清楚：角色、做法、能核实的结果'},'a step’s review sees the goal and its done standard');
pv=await h.ok('GET','/guidance/'+PID);const fb2=pv.steps.find(s=>s.id===s2.id).attempts[0].feedback.find(f=>f.by==='model_review');
eq([fb2.result,fb2.achieved,fb2.focus.quote,fb2.findings[0].quote],['needs_revision','结果那句已经能核实：每周报告从 3 小时变成 30 分钟。','I cleaned three years of order data and built six weekly charts.','built six weekly charts'],'the version’s feedback quotes the person; the person’s own numbers stay');
// the one most useful guidance is that same place, not a second one (review)
const tip=pv.steps.find(s=>s.id===s2.id).tip;
eq([tip.kind,tip.location,tip.quote,tip.text,tip.criterion],['revise','英文三句','I cleaned three years of order data and built six weekly charts.','下一次在做法后面补半句理由，再练一遍不看稿说。',STEPS[0].done_when],'「先改这一处」 is the 最影响下一步的一点');
// a point about the previous version, which this version already changed, is not used (2026-11-16 walk: the review
// kept saying the email ended with two questions after the second version had one)
{const V3={英文三句:'I led the sales dashboard project. I cleaned three years of order data and built six weekly charts so the team could see each region on one page. The team now finishes its Monday report in 30 minutes instead of 3 hours.'};
 review=input=>({issues:[{criterion_id:'done_when',location:'英文三句',quote:'built six weekly charts. The team',problem:'做法没说为什么是六张图',suggestion:'补一句理由'},
   {criterion_id:'done_when',location:'英文三句',quote:'so the team could see each region on one page',problem:'理由还可以更具体',suggestion:'说出哪个地区'}],levels:[{criterion_id:'done_when',level:1}],state:'needs_revision',basis:'理由补上了',
  achieved:'做法后面补了理由。',focus:{location:'英文三句',quote:'built six weekly charts. The team',point:'做法这句没说为什么',next:'补理由'}});
 await h.ok('POST',`/guidance/${PID}/attempts`,{stepId:s2.id,fields:V3},{idem:'ff-att-0003'});await h.drain();
 const rin3=calls.filter(c=>c.name==='guide_review').at(-1);
 eq(rin3.input.previous_versions.map(x=>x.version),[1],'the review sees the previous version, to say what changed');
 ok(rin3.system.includes('只评 submission（这一版）'),'and is told to judge this version only');
 const fb3=(await h.ok('GET','/guidance/'+PID)).steps.find(s=>s.id===s2.id).attempts[1].feedback.find(f=>f.by==='model_review');
 eq([fb3.findings.map(x=>x.quote),fb3.focus],[['so the team could see each region on one page'],null],'a point quoting only the previous version is dropped; one about this version stays');
 ok(fb3.notes.includes('有 1 条意见引用的是上一版里的原文（这一版已经改了），没有采用。')&&fb3.notes.includes('「最影响下一步的一点」引用的是上一版里的原文（这一版已经改了），没有采用。'),'and the page says so');
 // review: when the only point was about the previous version and every criterion is at its pass level, nothing is left to revise
 const V4={英文三句:V3.英文三句.replace('six weekly charts','six weekly regional charts')};
 review=input=>({issues:[{criterion_id:'done_when',location:'英文三句',quote:'I led the sales dashboard project. I cleaned three years of order data and built six weekly charts so',problem:'旧问题',suggestion:'旧建议'}],levels:[{criterion_id:'done_when',level:2}],state:'needs_revision',basis:'都达到',
  achieved:'结果和理由都在。',focus:{location:'英文三句',quote:'six weekly regional charts',point:'可以说出哪个地区',next:'下一次说出一个地区'}});
 await h.ok('POST',`/guidance/${PID}/attempts`,{stepId:s2.id,fields:V4},{idem:'ff-att-0004'});await h.drain();
 const fb4=(await h.ok('GET','/guidance/'+PID)).steps.find(s=>s.id===s2.id).attempts[2].feedback.find(f=>f.by==='model_review');
 eq([fb4.result,fb4.findings.length],['pass',0],'with only a point about the previous version and every criterion met, the version passes');}

// ——— E the export has it ——————————————————————————————————————————————————————————
const md=(await h.ok('GET','/guidance/'+PID+'/export')).markdown;
ok(md.includes('  - 这一版已经做到：三句话都写出来了：做了什么、负责什么和结果各一句。'),'the export says what the try already did');
ok(md.includes('  - 最影响下一步的一点（结果是什么）：「It was useful for the team.」结果这句没说谁用了、改变了什么，面试官没法核实。'),'and the one place, in the person’s words');
ok(md.includes('  - 下一次：下一次把结果写成谁在用、省了什么，用你自己的数字。'),'and what to do next time');
ok(md.includes('（英文三句）：「I cleaned three years of order data and built six weekly charts.」做法这句只列了做了什么'),'the second version too');

// ——— F an older answer without these fields still reads ————————————————————————————————
tr=await tryOnce({issues:[],levels:[{criterion_id:'done_when',level:2}],state:'completed',basis:'三句都在'});
eq([tr.feedback.result,tr.feedback.achieved,tr.feedback.focus],['pass',null,null],'an answer without them is read as before');

// ——— G the model is asked for both every time —————————————————————————————————————————
const schema=calls.filter(c=>c.name==='guide_review').at(-1).schema;
ok(schema&&['achieved','focus'].every(k=>schema.required.includes(k)),'the review schema requires achieved and focus');
eq(schema.properties.focus.required,['location','quote','point','next'],'focus has the place, the person’s words, why, and what next');

// ——— H the try is something the person can do now (2026-11-16 real run) ——————————————————————————————
const SKELETON={action:'先用中文写出项目的 5 句骨架：项目、职责、问题、做法、结果',why:'先有内容再翻译',inputs:['你做过的一个项目'],artifact:'项目 5 句骨架',fields:['项目','职责','问题','做法','结果'],done_when:'5 句都写出来',exit_when:'想不起来就先写 3 句',kind:'prepare'};
const TRANSLATE={action:'把这 5 句各翻成一句最简单的英语，只求能说出口',why:'先准备短句能让你立刻开口',inputs:['项目 5 句骨架'],artifact:'英文开口稿',fields:['Project','My role','Problem','Action','Result'],done_when:'5 句英语都能直接念出来',exit_when:'不会翻的保留中文',kind:'try'};
// the account allows 50 AI requests a day (per real date): the tries below are another person's
const h2=await createUnifiedHost({owner:'learner-g',clock});h2.setDeps({caller});
await h2.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-16'}]}});
const startTry=async steps=>{trialSteps=steps;n++;let t=(await h2.ok('POST','/guidance/trials',{goal:GOAL},{idem:'ff-trial-000'+n})).trial;await h2.drain();return (await h2.ok('GET','/guidance/trials/'+t.id)).trial;};
let t2=await startTry([SKELETON,TRANSLATE]);
eq(t2.action.action,SKELETON.action,'a try that works on an earlier step’s artifact (「这 5 句」) is not offered first: the step that makes it is');
t2=await startTry([SKELETON,{...TRANSLATE,inputs:[],action:'把项目 5 句骨架念一遍，再翻成英语'}]);
eq(t2.action.action,SKELETON.action,'also when only the action names the earlier artifact');
// pointing back without the name (review): 「这 5 句」, 「上一步写的内容」
t2=await startTry([SKELETON,{...TRANSLATE,inputs:[]}]);
eq(t2.action.action,SKELETON.action,'「把这 5 句各翻成英语」 with no inputs still needs the earlier step');
t2=await startTry([SKELETON,{...TRANSLATE,inputs:['上一步写的内容'],action:'把骨架翻成英语，只求能说出口'}]);
eq(t2.action.action,SKELETON.action,'「上一步写的内容」 points back');
// something the person brings themselves is not the earlier step's artifact just because that name contains it (review)
const RESUME_LIST={action:'对照岗位要求列出简历要改的三处',why:'先知道改哪里',inputs:['岗位描述'],artifact:'简历修改清单',fields:['要改的地方'],done_when:'列出三处',exit_when:'没有岗位描述就列一处',kind:'prepare'};
const TELL={action:'用英语讲一遍简历上的第一个项目',why:'先开口',inputs:['简历'],artifact:'项目讲述',fields:['讲述要点'],done_when:'讲完一遍',exit_when:'卡住就只讲角色',kind:'try'};
t2=await startTry([RESUME_LIST,TELL]);
eq(t2.action.action,TELL.action,'「简历」 is the person’s own, not 「简历修改清单」');
// ordinary words are not pointing back (third review): the try that needs nothing earlier is still offered
for(const action of ['用英语讲你刚做完的一个项目，录下来','选一个项目，用 3 句话讲清这一个项目的结果','把这一点讲给朋友听：你最得意的一次改进','Tell a story from your previous job in 3 sentences','Describe a decision you made earlier this year, going above the basics']){
 t2=await startTry([RESUME_LIST,{...TELL,inputs:[],action}]);eq(t2.action.action,action,'self-contained: '+action);}
// wording that can only mean the earlier step's output does point back
// a list right after the words, and this exercise's own last step, are not pointing back (fourth review)
for(const action of ['想一个你做过的项目，用英语说出这三句：我做了什么、我负责什么、结果怎样','用这两句开场：Hi, I am…；然后讲一个项目','この3つの質問に英語で答えてください：自己紹介、強み、志望動機','Write 3 sentences about one project; as the last step, read them aloud without notes']){
 t2=await startTry([RESUME_LIST,{...TELL,inputs:[],action}]);eq(t2.action.action,action,'self-contained: '+action);}
// a colon after a longer instruction is not a list: still pointing back (fifth review)
for(const action of ['把这 5 句各翻成英语：只求能说出口','把这5句翻成英语：每句一行','这三句改成英文：先写结果那句','この3つの文を英語に直してください：一文ずつ']){
 t2=await startTry([RESUME_LIST,{...TELL,inputs:[],action}]);eq(t2.action.action,RESUME_LIST.action,'points back: '+action);}
for(const action of ['把这几句改成英文','Turn the sentences above into English','Read your previous step notes aloud','前のステップで書いた文を英語にする','把这两条练熟']){
 t2=await startTry([RESUME_LIST,{...TELL,inputs:[],action}]);eq(t2.action.action,RESUME_LIST.action,'points back: '+action);}
const READ={action:'读一遍岗位描述，圈出他们最在意的两点',why:'知道对方要听什么',inputs:['岗位描述'],artifact:'两点关注',fields:['关注一','关注二'],done_when:'圈出两点',exit_when:'没有岗位描述就跳过',kind:'prepare'};
t2=await startTry([READ,TRY]);
eq(t2.action.action,TRY.action,'a try that does not need the earlier step is still the one offered');
t2=await startTry([TRY,TRANSLATE]);
eq(t2.action.action,TRY.action,'the first try stays when it comes first');
trialSteps=null;

// ——— X a conflict the AI does not see is still the person's call (2026-11-16 real run) ——————————————————————
// the model saw no conflict in 「面试改到明天上午了，今晚只剩 20 分钟」 and wrote 「时间不够就先只做骨架」 into a step
{const h3=await createUnifiedHost({owner:'learner-x',clock});let revise=null;
 h3.setDeps({caller:async body=>{const r=await caller(body);return r;}});
 const c2=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);calls.push({name,input,system:String(body.instructions??body.input.filter(m=>m.role==='system'||m.role==='developer').map(m=>typeof m.content==='string'?m.content:JSON.stringify(m.content)).join('\n'))});
  if(name==='guide_revise')return reply(revise(input));return caller(body);};
 h3.setDeps({caller:c2});
 await h3.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-16'}]}});
 review=passed(FOCUS);trialSteps=null;
 let t3=(await h3.ok('POST','/guidance/trials',{goal:GOAL},{idem:'ff-x-trial-0001'})).trial;await h3.drain();
 await h3.ok('POST',`/guidance/trials/${t3.id}/try`,{fields:WORK},{idem:'ff-x-try-0001'});await h3.drain();
 const P3=(await h3.ok('POST',`/guidance/trials/${t3.id}/continue`,{goal:'英语面试里能不看稿讲清楚两个做过的项目',doneWhen:'换一个项目也能不看稿讲清楚：角色、做法、能核实的结果'},{idem:'ff-x-cont-0001'})).plan.id;await h3.drain();
 const SIT='面试改到明天上午了，今晚只剩 20 分钟能准备，而且还是不能出声，只能打字。';
 revise=input=>({changes:[{index:0,action:'把三句改成英文，结果那句写成能核实的变化；用打字完成',why:'不能出声',done_when:STEPS[0].done_when,fields:['英文三句'],quote:'只能打字',reason:'不能出声，改成打字'}],conflict:{exists:false,quote:'',reason:'',time_option:'',scope_option:''}});
 const im=(await h3.ok('POST',`/guidance/${P3}/material-impacts`,{condition:SIT,scope:'goal'},{idem:'ff-x-pv-0001'})).impact;await h3.drain();
 const sys=calls.filter(c=>c.name==='guide_revise').at(-1).system;
 ok(/不是缩小目标的范围/.test(sys)&&/截止提前/.test(sys)&&/时间不够就先只做/.test(sys),'the model is told: shrink a session, not the goal; a deadline before the work can be done is a conflict');
 const pv3=(await h3.ok('GET',`/guidance/${P3}`));const before3=pv3.plan.doneWhen;
 eq(await (async()=>{try{await h3.ok('POST',`/guidance/${P3}/material-impacts/${im.id}/apply`,{choice:'scope'},{idem:'ff-x-ap0-0001'});return 'OK';}catch(e){return e.code;}})(),'REQUIRES_USER_INPUT','choosing without saying what it means is refused');
 const ap=await h3.ok('POST',`/guidance/${P3}/material-impacts/${im.id}/apply`,{choice:'scope',own:'今晚只把第一个项目的结果那句练熟'},{idem:'ff-x-ap1-0001'});
 eq([ap.decision.kind,ap.decision.by,ap.decision.text,ap.decision.quote,ap.decision.before],['scope','person','今晚只把第一个项目的结果那句练熟',SIT,before3],'the AI saw no conflict, the person did: their choice, their words, the situation they gave');
 const after3=await h3.ok('GET',`/guidance/${P3}`);
 eq(after3.plan.doneWhen,'这次先做到：今晚只把第一个项目的结果那句练熟','缩小范围 narrows the done standard to what the person wrote; the confirmed one is kept in the decision');
 const md3=(await h3.ok('GET',`/guidance/${P3}/export`)).markdown;
 ok(md3.includes('缩小范围——今晚只把第一个项目的结果那句练熟')&&md3.includes('冲突：你判断这个变化和目标本身冲突（AI 没有判断为冲突）。')&&md3.includes('原来确认的完成标准（留到以后）：'+before3),'the export says it was the person’s decision and keeps the standard they had confirmed');
 // without a choice, the previewed change applies as before; a choice on a material preview is refused
 revise=input=>({changes:[{index:0,action:'把三句改成英文，用打字完成，结果那句写成能核实的变化',why:'不能出声',done_when:STEPS[0].done_when,fields:['英文三句'],quote:'只能打字',reason:'不能出声'}],conflict:{exists:false,quote:'',reason:'',time_option:'',scope_option:''}});
 const im2=(await h3.ok('POST',`/guidance/${P3}/material-impacts`,{condition:'这周还是不能出声，只能打字。',scope:'goal'},{idem:'ff-x-pv2-0001'})).impact;await h3.drain();
 const ap2=await h3.ok('POST',`/guidance/${P3}/material-impacts/${im2.id}/apply`,{},{idem:'ff-x-ap2-0001'});
 ok(!ap2.decision,'no choice, no decision: the previewed change alone');}

// ——— R the page (2026-11-16 real run: 回来能接着上次的稿子做) ———————————————————————————————————————
// rendered with the API answers recorded above: u-api is replaced by a stub that returns them, stylesheets by empty modules
{const {registerHooks}=await import('node:module');const fix=new Map();globalThis.__ugFix=fix;
 const stub='export const useU=p=>({data:globalThis.__ugFix.get(p)??null,error:null,loading:false,reload:async()=>{},setData(){}});export const u=async()=>null;export const newKey=()=>"k";export const ownMaterials=l=>l;export const setProduct=()=>{};export const currentProduct=()=>null;export const useSpace=()=>"real";export const setSpace=()=>{};export const currentSpace=()=>"real";export const setOwnerKey=()=>{};export const localDraftScope=(kind,id)=>["ssr",kind,id].join(":");export const downloadStoredMaterial=async()=>{};export const uploadFile=async()=>({});export const importFromUrl=async()=>({});export const readStoredPdf=async()=>({});';
 registerHooks({resolve(spec,ctx,next){
  if(spec==='./u-api'&&ctx.parentURL?.includes('/components/unified/'))return{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true};
  if(spec.endsWith('.css'))return{url:'data:text/javascript,export%20default%20%7B%7D',shortCircuit:true};
  return next(spec,ctx);}});
 Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}},configurable:true,writable:true});
 const React=await import('react');const {renderToString}=await import('react-dom/server');const G=await import('../../components/unified/u-guide.tsx');
 const page=v=>{fix.clear();fix.set(`/guidance/${v.plan.id}`,v);fix.set('/materials',{materials:[]});fix.set(`/reminders?planId=${v.plan.id}`,{reminders:[],channels:[],defaultOff:true});return renderToString(React.createElement(G.GuidePlan,{id:v.plan.id,go:()=>{}}));};
 const strip=h=>h.replace(/<!-- -->/g,'');
 const html=strip(page(pvNothingYet));
 ok(html.includes('接着你上次的成果：第 1 步第 1 版'),'a step with nothing of its own yet shows the latest own work above its form');
 ok(['I cleaned the data.','I built the charts.','It was useful for the team.'].every(x=>html.includes(x)),'every field of it, not one line');
 ok(html.indexOf('接着你上次的成果')<html.indexOf('提交这一步的内容'),'above 交出你的作品');
 // a later step done out of order is not what this step builds on (fifth review)
 const ooo=structuredClone(pvNothingYet);const cur=ooo.steps.find(x=>x.id===ooo.plan.currentStepId);const lastStep={...structuredClone(cur),id:'later-step',instruction:'一个后面的步骤'};ooo.steps.push(lastStep);lastStep.attempts=[{...ooo.steps[0].attempts[0],id:'later',n:1,submittedAt:'2099-01-01T00:00:00.000Z',fields:{[lastStep.artifact.fields[0]]:'A LATER STEP DONE OUT OF ORDER'},feedback:[]}];
 const oooHtml=strip(page(ooo));
 ok(oooHtml.includes('接着你上次的成果：第 1 步第 1 版')&&!oooHtml.includes('A LATER STEP DONE OUT OF ORDER'),'only the steps before this one are carried from');
 const after=strip(page(pv));
 ok(!after.includes('接着你上次的成果'),'once the step has its own version, its form starts from that instead');
 ok(after.includes('这一版已经做到：')&&after.includes('最影响下一步的一点'),'the step’s feedback shows what is done and the one place for next time');}

console.log(`feedback-focus-test: ${checks} checks passed`);
