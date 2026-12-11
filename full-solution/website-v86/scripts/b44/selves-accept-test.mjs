// 个人行动指导, end to end (2026-11-15; 用户：「用户进来就能试做，拿到反馈后决定是否继续。下次回来能接着自己的成果做，时间或
// 条件变了，系统能据此调整下一步。」; v3 spec/03, G-T01, G-T02, G-T03).
//  A 试做: one sentence gives one action at once; the try gets feedback that quotes the person's own sentence; nothing
//    lasting is made until 继续这个目标.
//  B 继续: the goal is made from the try, which is kept as the first version with its feedback; the next version passes.
//  C 下次回来: two days later the next step is offered, the days away are not counted as failure, and the person's own
//    latest work is where they continue.
//  D 时间变了: “只有 3 分钟” gives a short version of the same step.
//  E 条件变了 (new): the person says what changed; the steps not started yet are rewritten for it — previewed with before
//    and after and the words each change rests on, applied only when they say so, and reversible until started. A change
//    that the person's words do not support is not used. Without AI it says so and changes nothing.
// In-memory database, synthetic identity, clock and model; no network, no real model.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};
let now=Date.parse('2026-11-16T10:00:00.000Z');const clock={now:()=>now};
const h=await createUnifiedHost({owner:'learner-a',clock});
const calls=[];
const TRY_STEP={action:'用两三句英语讲一个你做过的项目：你负责什么、做了什么、结果怎样',why:'面试官最先问这个；先说出来才知道卡在哪',inputs:[],artifact:'项目介绍',fields:['项目介绍'],done_when:'两三句话里有你的角色、你做的事和一个能核实的结果',exit_when:'卡住超过五分钟就先只写角色那一句',kind:'try'};
const PLAN_STEPS=[TRY_STEP,
 {action:'对着手机录一段一分钟的项目介绍，不看稿',why:'面试时没有稿子，要练开口',inputs:[],artifact:'录音要点',fields:['录音时长','卡住的地方'],done_when:'录完一分钟，记下卡住的那一句',exit_when:'实在开不了口就先读一遍稿再录',kind:'try'},
 {action:'准备两道追问的回答：为什么这样做、遇到什么困难',why:'面试官会追问',inputs:[],artifact:'追问回答',fields:['追问一','追问二'],done_when:'每道追问两三句，有一个具体例子',exit_when:'想不出例子就先写一个最近的小事',kind:'prepare'},
 {action:'换一个项目，不看稿讲一遍，录下来',why:'能换个项目讲才算会了',inputs:[],artifact:'新项目介绍',fields:['新项目介绍'],done_when:'不看稿讲完，角色、做法、结果都有',exit_when:'卡住就回到第一步的结构',kind:'transfer'}];
let reviseReply=null;
const caller=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);calls.push({name,input});
 if(name==='guide_steps')return reply({steps:/只需要第一个/.test(input.note??'')?[TRY_STEP]:PLAN_STEPS.slice(1)});
 if(name==='guide_review'){const text=Object.values(input.submission??{}).join('\n');
  return reply(/\d/.test(text)?{issues:[],levels:[{criterion_id:'done_when',level:2}],state:'completed',basis:'角色、做法和一个能核实的结果都有'}
   :{issues:[{criterion_id:'done_when',location:'项目介绍',quote:'It was useful for the team.',problem:'结果这句没说谁从中受益、改变了什么，面试官没法核实',suggestion:'用一句能核实的结果收尾：谁用它做了什么，省了多少时间'}],levels:[{criterion_id:'done_when',level:1}],state:'needs_revision',basis:'结果不能核实'});}
 if(name==='guide_revise')return reply(reviseReply);
 throw new Error('unexpected model call '+name);};
h.setDeps({caller});
await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-15'}]}});
const kinds=()=>Object.fromEntries(h.sql.prepare("SELECT kind,COUNT(*) n FROM u_records WHERE owner='learner-a' GROUP BY kind").all().map(r=>[r.kind,Number(r.n)]));

// ——— A 试做 ————————————————————————————————————————————————————————————————————
const k0=kinds();
let tr=(await h.ok('POST','/guidance/trials',{goal:'我想在英语面试里把做过的项目讲清楚，一开口就卡'},{idem:'p3-trial-0001'})).trial;
eq(tr.state,'drafting','the action is being drafted');await h.drain();
tr=(await h.ok('GET','/guidance/trials/'+tr.id)).trial;
eq([tr.state,tr.action.action,tr.origin],['ready',TRY_STEP.action,'model'],'one concrete action to try at once');
const FIRST='I worked on a data dashboard project. I built the charts and cleaned the data. It was useful for the team.';
tr=(await h.ok('POST',`/guidance/trials/${tr.id}/try`,{fields:{项目介绍:FIRST}},{idem:'p3-try-0001'})).trial;await h.drain();
tr=(await h.ok('GET','/guidance/trials/'+tr.id)).trial;
eq(tr.feedback.result,'needs_revision','feedback on the try');
eq(tr.feedback.findings[0].quote,'It was useful for the team.','it quotes the person’s own sentence');
ok(tr.feedback.findings[0].suggestion.includes('能核实的结果'),'and says what to do next');
eq(Object.keys(kinds()).filter(k=>!(k in k0)),['guidance_trial'],'nothing lasting yet: no goal, plan or reminder');

// ——— B 继续这个目标 ——————————————————————————————————————————————————————————————
const cont=await h.ok('POST',`/guidance/trials/${tr.id}/continue`,{goal:'英语面试里能不看稿讲清楚两个项目',doneWhen:'换一个项目也能不看稿讲清楚'},{idem:'p3-cont-0001'});await h.drain();
const PID=cont.plan.id;let pv=await h.ok('GET','/guidance/'+PID);
eq(pv.steps.length,4,'the plan: the tried action first, then the steps made for the goal');
const s1=pv.steps[0];eq([s1.attempts.length,s1.attempts[0].fields.项目介绍,s1.state],[1,FIRST,'needs_revision'],'the try is kept as version 1, with its feedback');
ok(s1.attempts[0].feedback.some(f=>f.findings?.some(x=>x.quote==='It was useful for the team.')),'its feedback came along');
const SECOND='I led the data dashboard project for our sales team. I built the charts and cleaned three years of data. The sales team now uses it every Monday and their weekly report takes 30 minutes instead of 3 hours.';
await h.ok('POST',`/guidance/${PID}/attempts`,{stepId:s1.id,fields:{项目介绍:SECOND}},{idem:'p3-att-0002'});await h.drain();
pv=await h.ok('GET','/guidance/'+PID);
eq(pv.steps[0].state,'completed','the second version passes');eq(pv.plan.currentStepId,pv.steps[1].id,'the next step is now current');

// ——— C 下次回来 ————————————————————————————————————————————————————————————————————
now+=2*86_400_000+3_600_000;
let today=await h.ok('GET','/guidance/today');
eq(today.primary.stepId,pv.steps[1].id,'two days later the next step is offered');
eq([today.primary.resume?.record,/不算失败/.test(today.primary.resume?.note??'')],['unknown',true],'days away are recorded as unknown, not as failure');
const firstStep=(await h.ok('GET','/guidance/'+PID)).steps[0];
eq(firstStep.attempts.at(-1).fields.项目介绍,SECOND,'the person’s own latest work is there to build on');
eq([today.primary.previous?.stepId,today.primary.previous?.n,today.primary.previous?.excerpt],[firstStep.id,2,SECOND.slice(0,200)],'today’s card shows it: the next step picks up from the person’s latest version');

// ——— D 时间变了：只有 3 分钟 ————————————————————————————————————————————————————————
const short=await h.ok('GET','/guidance/today?minutes=3');
ok(short.primary.short&&short.primary.short.text,'a short version for 3 minutes');
eq(short.primary.stepId,today.primary.stepId,'of the same step: the goal’s requirement stays');
eq(short.primary.short.field,'卡住的地方','the short version starts on the field that holds the work, not on a duration');

// ——— E 条件变了 ————————————————————————————————————————————————————————————————————
eq(await code(h.ok('POST',`/guidance/${PID}/material-impacts`,{condition:'晚上',scope:'goal'})),'VALIDATION_FAILED','a few words at least');
eq(await code(h.ok('POST',`/guidance/${PID}/material-impacts`,{scope:'goal'})),'VALIDATION_FAILED','a material or a situation');
const SAY='这周和人合租，晚上不能出声练习，只能打字；面试也提前到了周五。';
reviseReply={changes:[
 {index:0,action:'把一分钟的项目介绍打成文字，限时一分钟不回看，再用默读检查哪一句卡住',why:'晚上不能出声，先用限时打字练不看稿的组织',done_when:'一分钟内打完，标出卡住的那一句',fields:['打字稿','卡住的地方'],quote:'晚上不能出声练习，只能打字',reason:'这周不能出声，录音换成限时打字'},
 {index:1,action:'把两道追问的回答压缩成每道一句话，周五前背熟',why:'面试提前，先保住最常被问的两道',done_when:'每道一句话，能不看稿复述',fields:['追问一','追问二'],quote:'面试也提前到了周五',reason:'时间变短，先做最关键的'},
 {index:2,action:'找一个朋友模拟面试',why:'更真实',done_when:'模拟一次',fields:['模拟记录'],quote:'朋友有空的时候',reason:'没有依据的改动'}]};
let im=(await h.ok('POST',`/guidance/${PID}/material-impacts`,{condition:SAY,scope:'goal'},{idem:'p3-cond-0001'})).impact;
eq(im.state,'queued','the adjustment is prepared in the background');await h.drain();
im=(await h.ok('GET',`/guidance/${PID}/material-impacts/${im.id}`)).impact;
const changed=im.changes.filter(x=>x.after);
eq(changed.length,2,'two steps change');
eq(changed.map(x=>x.quote),['晚上不能出声练习，只能打字','面试也提前到了周五'],'each rests on the person’s own words');
ok(changed[0].before.instruction.includes('录')&&changed[0].after.instruction.includes('打成文字'),'before and after are both shown');
ok(/找不到依据/.test(im.note??''),'a change the person’s words do not support is not used, and said so');
const g=calls.filter(c=>c.name==='guide_revise').at(-1).input;
eq([g.situation?.text,g.material],[SAY,undefined],'the model got the person’s words as the situation (as data), not a material');
// nothing changes until the person says so
eq((await h.ok('GET','/guidance/'+PID)).steps[1].instruction,PLAN_STEPS[1].action,'the preview changed nothing yet');
const ap=await h.ok('POST',`/guidance/${PID}/material-impacts/${im.id}/apply`,{},{idem:'p3-apply-0001'});
eq(ap.revisedStepIds.length,2,'applied');
pv=await h.ok('GET','/guidance/'+PID);
eq(pv.steps[1].instruction,changed[0].after.instruction,'the next step is now the typed version');
eq([pv.steps[1].revisedFrom.condition,pv.steps[1].revisedFrom.quote],[SAY,'晚上不能出声练习，只能打字'],'the step says what it was changed for');
eq(pv.steps[0].attempts.length,2,'finished work and its feedback are kept');
today=await h.ok('GET','/guidance/today');eq(today.primary.instruction,changed[0].after.instruction,'today’s step follows the change');
// reversible until started
await h.ok('POST',`/guidance/${PID}/steps/${pv.steps[2].id}/revert-material`,{},{idem:'p3-revert-001'});
pv=await h.ok('GET','/guidance/'+PID);eq(pv.steps[2].instruction,PLAN_STEPS[2].action,'a changed step goes back to what it was');
// the plan changed since an older preview: it cannot be applied
reviseReply={changes:[]};
const im2=(await h.ok('POST',`/guidance/${PID}/material-impacts`,{condition:'下周开始每天只有 15 分钟',scope:'step'},{idem:'p3-cond-0002'})).impact;await h.drain();
const im2v=(await h.ok('GET',`/guidance/${PID}/material-impacts/${im2.id}`)).impact;
ok(/不用改/.test(im2v.note??''),'when nothing needs to change, it says so');
await h.ok('POST',`/guidance/${PID}/material-impacts/${im2.id}/dismiss`,{});
// 2026-11-16: a change that conflicts with the goal itself waits for the person's choice (time or scope); the confirmed
// done signal stays; the choice is recorded on the goal and in its export
reviseReply={changes:[],conflict:{exists:true,quote:'面试提前到明天上午',reason:'按完成标准，两个项目都要不看稿讲清楚，至少要三天练习',time_option:'把这个目标的终点推到下周三，仍按原标准练完两个项目',scope_option:'明天前只把第一个项目练到不看稿能讲，第二个项目留到面试之后'}};
const imC=(await h.ok('POST',`/guidance/${PID}/material-impacts`,{condition:'公司刚通知：面试提前到明天上午。',scope:'goal'},{idem:'p3-conflict-01'})).impact;await h.drain();
const vC=(await h.ok('GET',`/guidance/${PID}/material-impacts/${imC.id}`)).impact;
eq([vC.state,vC.conflict?.quote],['ready','面试提前到明天上午'],'the conflict is shown, resting on the person’s own words');
eq(await code(h.ok('POST',`/guidance/${PID}/material-impacts/${imC.id}/apply`,{},{idem:'p3-conflict-02'})),'REQUIRES_USER_INPUT','nothing applies until the person chooses');
const doneBeforeC=(await h.ok('GET','/guidance/'+PID)).plan.doneWhen;
const apC=await h.ok('POST',`/guidance/${PID}/material-impacts/${imC.id}/apply`,{choice:'scope'},{idem:'p3-conflict-03'});
eq(apC.decision?.kind,'scope','the person’s choice is applied');
pv=await h.ok('GET','/guidance/'+PID);eq([pv.plan.decisions?.length,pv.plan.decisions?.[0]?.quote,pv.plan.decisions?.[0]?.before],[1,'面试提前到明天上午',doneBeforeC],'recorded on the goal, with the words it rests on and the done signal as it was confirmed');
eq(pv.plan.doneWhen,'这次先做到：明天前只把第一个项目练到不看稿能讲，第二个项目留到面试之后','缩小范围 narrows the done signal the next steps and reviews follow (review 2026-11-16)');
// a conflict whose words the person did not say is not offered
reviseReply={changes:[],conflict:{exists:true,quote:'老板要求周末加班',reason:'没有依据',time_option:'延后',scope_option:'缩小'}};
const imD=(await h.ok('POST',`/guidance/${PID}/material-impacts`,{condition:'这周只有周末能练。',scope:'goal'},{idem:'p3-conflict-04'})).impact;await h.drain();
eq((await h.ok('GET',`/guidance/${PID}/material-impacts/${imD.id}`)).impact.conflict??null,null,'a conflict not resting on the person’s words is dropped');
await h.ok('POST',`/guidance/${PID}/material-impacts/${imD.id}/dismiss`,{});
// without AI: said plainly, nothing changed
h.setDeps({caller:undefined});
const im3=(await h.ok('POST',`/guidance/${PID}/material-impacts`,{condition:'这周出差，没有电脑',scope:'goal'},{idem:'p3-cond-0003'})).impact;
eq(im3.state,'unavailable','without AI nothing is rewritten');ok(/AI 尚未连接/.test(im3.message??''),'and it says so, with what can be done instead');
eq(await code(h.ok('POST',`/guidance/${PID}/material-impacts/${im3.id}/apply`,{},{idem:'p3-apply-0003'})),'STATE_CONFLICT','nothing to apply');
// the plan's history records the person's own action
const hist=h.sql.prepare("SELECT action FROM u_audit WHERE owner='learner-a' AND action LIKE 'plan.condition%'").all().map(r=>r.action);
ok(hist.includes('plan.condition_preview')&&hist.includes('plan.condition_apply'),'previews and applying are recorded as the person’s own actions');
// G08 目标导出: the person's own record of this goal
const ex=await h.ok('GET','/guidance/'+PID+'/export');
// walk 2026-11-16: the export writes days in the time zone the page sends (getTimezoneOffset minutes); an impossible
// offset is ignored (UTC)
{const day=async q=>(await h.ok('GET','/guidance/'+PID+'/export'+q)).markdown.match(/导出于：(\d{4}-\d{2}-\d{2})/)?.[1];
 const want=o=>new Date(now-o*60_000).toISOString().slice(0,10);
 eq([await day(''),await day('?tz=-540'),await day('?tz=-840'),await day('?tz=600'),await day('?tz=9999')],[want(0),want(-540),want(-840),want(600),want(0)],'days follow the page’s offset');
 ok(new Set([want(-840),want(600)]).size===2,'(the two far offsets fall on different days at this hour)');}
ok(ex.filename.endsWith('.md')&&ex.markdown.startsWith('# '),'a Markdown file named after the goal');
ok([FIRST,SECOND,'It was useful for the team.','晚上不能出声练习，只能打字'].every(w=>ex.markdown.includes(w)),'every version, the feedback that quoted it, and the words a step was changed for');
ok(ex.markdown.includes('缩小范围')&&ex.markdown.includes('面试提前到明天上午'),'and the decision made when the situation conflicted with the goal');
ok(ex.markdown.includes('原来确认的完成标准（留到以后）：'+doneBeforeC),'with the standard that was put off');
ok(/按你 \d{4}-\d{2}-\d{2} 说的情况改过/.test(ex.markdown),'with when it was changed');
h.setOwner('someone-else');eq(await code(h.ok('GET','/guidance/'+PID+'/export')),'NOT_FOUND','another account cannot export it');h.setOwner('learner-a');
h.cleanup();
console.log(JSON.stringify({passed:true,checks,modelCalls:calls.length,realProviderCalls:0,networkRequests:0}));

// ——— review fixes (independent review, 2026-11-15) ———————————————————————————————————————
{const {workField}=await import('../../lib/unified/guide-logic.ts');
 eq(['录音时长','卡住的地方','account','update','meeting time','Duration','时间线'].map(workField),[false,true,true,true,false,false,true],'a count, duration or date field is told from a field holding the work');
 const h2=await createUnifiedHost({owner:'learner-b',clock});h2.setDeps({caller:async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);
   if(name==='guide_steps')return reply({steps:PLAN_STEPS.slice(1)});
   if(name==='guide_revise')return reply({changes:(input.steps??[]).map((s,index)=>({index,action:'每天只做五分钟：'+s.action,why:'出差期间时间很少',done_when:s.done_when,fields:s.fields,quote:index===0?'week':'travelling all next week',reason:'时间少'}))});
   throw new Error('unexpected '+name);}});
 await h2.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-15'}]}},{owner:'learner-b'});
 const pl=await h2.ok('POST','/guidance',{title:'英语面试',goal:'讲清楚项目'},{owner:'learner-b'});await h2.drain();
 let x=(await h2.ok('POST',`/guidance/${pl.plan.id}/material-impacts`,{condition:'I am travelling all next week',scope:'goal'},{owner:'learner-b',idem:'p3-rev-cond-001'})).impact;await h2.drain();
 x=(await h2.ok('GET',`/guidance/${pl.plan.id}/material-impacts/${x.id}`,undefined,{owner:'learner-b'})).impact;
 eq(x.changes.filter(c=>c.after).map(c=>c.quote),['travelling all next week','travelling all next week'],'a single English word is not enough to rest a change on; a whole phrase is');
 ok(x.changes[0].after===null,'the change resting on “week” alone was not used');
 ok(String(x.note).split('\n').length>=1&&!/。 /.test(String(x.note)),'notes are separate lines, each translated on its own');
 h2.cleanup();}
console.log(JSON.stringify({reviewFixes:true,checks}));
