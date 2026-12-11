// 我来决定时间或范围 (2026-11-16; 交接 §5.1–5.2): when a change of situation makes the goal too late or too much, the person
// decides — with the model normal (whether it saw the conflict or missed it), without a model, and with no step left to
// rewrite. 延后时间 needs the new schedule (a deadline); 缩小范围 needs the new deliverable and its done standard, and every
// unfinished step goes somewhere (continue / rewrite / postpone / not now) with a reason the person can change. The program
// checks the time where it can (minutes available before the deadline against the minutes the person gives each step)
// and otherwise says what is missing. The decision preview writes nothing; confirming writes the decision, the deadline,
// the current scope, the standard and each step's disposition in one commit; cancelling leaves the plan as it was. The
// export keeps the standard as confirmed before and where each step went. Regression scenario (the one missed in the last
// real run): 「面试改到明天上午，今晚只剩 20 分钟，不能出声」, narrowed to the first project's result sentences.
// Also (§5.3): a try that works on what an earlier step makes is not offered first — by the plan's structured prerequisite
// (uses), with older steps by their wording; 「第一步还没写出五句」.
// In-memory database, synthetic identity, clock and model; no network, no real model.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};
const L=await import('../../lib/unified/guide-logic.ts');

// ——— pure: the time check ————————————————————————————————————————————————————————————
const NOW='2026-11-16T12:00:00.000Z',TOMORROW9='2026-11-17T00:00:00.000Z';// 09:00 in Tokyo
let t=L.timeCheck([{n:1,minutes:15},{n:2,minutes:20},{n:3,minutes:25}],20,TOMORROW9,NOW);
eq([t.state,t.need,t.have,t.missing],['late',60,20,[]],'known minutes exceed what is available: late');
t=L.timeCheck([{n:1,minutes:15},{n:2,minutes:null}],20,TOMORROW9,NOW);
eq([t.state,t.need,t.missing],['unknown',15,['第 2 步大约要多少分钟']],'one step without minutes: what is missing is said');
t=L.timeCheck([{n:1,minutes:30},{n:2,minutes:null}],20,TOMORROW9,NOW);
eq([t.state,/明显来不及/.test(t.text)],['late',true],'the known part alone is already too much: obviously late, even with a gap');
t=L.timeCheck([{n:1,minutes:15}],null,null,NOW);
eq([t.state,t.missing],['unknown',['截止前你能用多少分钟（或截止时间）']],'no minutes and no deadline: asked for');
t=L.timeCheck([{n:1,minutes:15}],600,'2026-11-16T12:10:00.000Z',NOW);
eq([t.state,t.have],['late',10],'the minutes before a deadline never exceed the time left until it');
eq(L.timeCheck([{n:1,minutes:5}],20,'2026-11-16T11:00:00.000Z',NOW).state,'late','a deadline already past is late');
eq(L.timeCheck([{n:1,minutes:15}],20,TOMORROW9,NOW).state,'fits','enough time: fits');

// ——— pure: where each step goes ————————————————————————————————————————————————————
const st=(id,order,extra={})=>({id,data:{order,state:'not_started',instruction:'第'+id+'步',skipped:null,...extra}});
const PS=[st('a',0,{state:'completed'}),st('b',1,{state:'needs_revision'}),st('c',2),st('d',3)];
let dp=L.planDecision(PS,{currentId:'b',doneWhen:'两个项目都能不看稿讲',rewrites:{c:'不能出声，改成打字'},started:new Set(['b'])},{kind:'scope',text:'只练第一个项目',standard:'五句结果句都能核实'},NOW);
eq(dp.rows.map(r=>[r.stepId,r.disposition,r.by]),[['b','continue','rule'],['c','postpone','rule'],['d','postpone','rule']],'缩小范围: the current step continues, the rest is postponed (a completed step is not listed)');
eq([dp.rows[0].reason,dp.rows[1].reason],[L.SCOPE_FIRST,L.DISPO_REASON.postpone],'each with a reason');
eq([dp.standard,dp.problems,dp.add],[{before:'两个项目都能不看稿讲',after:'五句结果句都能核实'},[],null],'the standard before and after; nothing wrong');
dp=L.planDecision(PS,{currentId:'b',doneWhen:'x',rewrites:{c:'不能出声，改成打字'},started:new Set(['b'])},{kind:'scope',text:'只练第一个项目',standard:'五句结果句都能核实',steps:[{stepId:'c',disposition:'rewrite'},{stepId:'d',disposition:'drop',reason:'面试后再说'},{stepId:'b',disposition:'rewrite'}]},NOW);
eq(dp.rows.map(r=>[r.disposition,r.by]),[['continue','rule'],['rewrite','person'],['drop','person']],'the person changes them; a step already started cannot take a rewrite');
eq([dp.rows[2].reason,dp.problems.length],['面试后再说',1],'their own reason is kept; the impossible rewrite is said');
dp=L.planDecision(PS,{currentId:'b',doneWhen:'x',rewrites:{c:'r'},started:new Set(['b'])},{kind:'time',text:'推迟到周五面试前',steps:[{stepId:'d',disposition:'postpone'}]},NOW);
eq([dp.rows.map(r=>r.disposition),dp.problems.length],[['continue','rewrite','continue'],2],'延后时间 keeps every step (rewrite where shown); postponing one is narrowing; a deadline is needed');
ok(dp.problems.includes('延后要写明新的安排：选新的截止时间。'),'the new schedule needs its time');
dp=L.planDecision(PS,{currentId:'b',doneWhen:'x',rewrites:{},started:new Set()},{kind:'scope',text:'短',standard:''},NOW);
eq(dp.problems.length,2,'缩小范围 needs the deliverable and its standard');
dp=L.planDecision([st('a',0,{state:'completed'})],{currentId:null,doneWhen:'x',rewrites:{},started:new Set()},{kind:'scope',text:'只交第一项的结果句',standard:'五句都有能核实的结果',newMinutes:15},NOW);
eq([dp.rows,dp.add],[[],{instruction:'只交第一项的结果句',doneWhen:'五句都有能核实的结果',minutes:15}],'no step left: a step for the new deliverable');

// review fixes (2026-11-16): a one-character reason, a past deadline for 延后, and a postponed step does not count as finished
eq(L.planDecision(PS,{currentId:'b',doneWhen:'x',rewrites:{},started:new Set()},{kind:'scope',text:'只练第一个项目',standard:'五句都能核实',steps:[{stepId:'d',disposition:'drop',reason:'无'}]},NOW).problems,['第 4 步的理由至少写两个字；不写就用程序给的理由。'],'a one-character reason is refused (a step set aside needs a stated reason)');
eq(L.planDecision(PS,{currentId:'b',doneWhen:'x',rewrites:{},started:new Set()},{kind:'time',text:'推迟到昨天',deadline:'2026-11-15T00:00:00.000Z'},NOW).problems,['新的截止时间已经过了：请选一个之后的时间。'],'延后 to a time already past is refused');
{const done=(id,o,sk)=>({id,data:{order:o,state:sk?'not_started':'completed',instruction:id,skipped:sk??null}});
 eq(L.canComplete([done('a',0),done('b',1,{reason:'推迟到面试之后',at:NOW,auto:false,decision:{kind:'postpone',at:NOW}})]).ok,false,'a postponed step is still to be done: the plan cannot be completed yet');
 eq(L.canComplete([done('a',0),done('b',1,{reason:'这次不需要了',at:NOW,auto:false,decision:{kind:'drop',at:NOW}})]).ok,true,'a step the person set aside for good can be left');}

// ——— pure (§5.3): the try works on nothing the person does not have yet ————————————————————
const S=(action,kind,extra={})=>({action,why:'面试时最先被问到这一部分',inputs:[],artifact:action.slice(0,6),fields:['作品'],done_when:'写完以后对照要求逐句检查一遍',exit_when:'卡住超过五分钟就先写一句',kind,...extra});
const five=S('用中文写出第一个项目的五句结果句','prepare',{artifact:'五句结果句'});
let shaped=L.shapeModelSteps([five,S('把它们各翻成英语，读出来录一遍','try',{uses:[0]})],false).steps;
eq(L.trialPick(shaped).action,five.action,'「第一步还没写出五句」: the try uses step 0 (structured) — the first step is offered, it can be done now');
shaped=L.shapeModelSteps([five,S('先用一句话说你最想讲清楚的项目','try',{uses:[]})],false).steps;
eq(L.trialPick(shaped).action,'先用一句话说你最想讲清楚的项目','a try that uses nothing earlier is offered first');
shaped=L.shapeModelSteps([S('写一句目标','prepare'),five,S('把这 5 句翻成英语','try')],false).steps;
eq(L.trialPick(shaped).action,'写一句目标','older steps without the structure: by their wording, as before');
shaped=L.shapeModelSteps([S('写出五句骨架','prepare',{artifact:'五句骨架'}),S('先写最卡的一句','try',{uses:[0]})],false).steps;
eq(shaped[1].after,['五句骨架'],'the structure is kept as the earlier step’s artifact (it survives steps being dropped)');
shaped=L.shapeModelSteps([S('写出一句你的面试目标','prepare'),S('写出这一步的五句骨架','try',{uses:[5,-1,1]})],false).steps;
eq(shaped[1].after,[],'an index that is not an earlier step is ignored');

// ——— the regression scenario through the API ————————————————————————————————————————
let now=Date.parse(NOW);const clock={now:()=>now};
const h=await createUnifiedHost({owner:'learner-d',clock});
const TRY={action:'用中文写出第一个项目的五句结果句：每句写谁用了、改变了什么',why:'面试最先问结果',inputs:[],artifact:'五句结果句',fields:['五句结果句'],done_when:'五句都有能核实的结果',exit_when:'写不出就先写一句',kind:'try',uses:[]};
const REST=[{action:'把五句结果句各翻成英语，对着手机录一分钟',why:'面试要开口',inputs:[],artifact:'英文录音',fields:['英文五句','录音要点'],done_when:'录完一分钟',exit_when:'开不了口就先读',kind:'try',uses:[0]},
 {action:'准备两道追问的回答：为什么这样做、遇到什么困难',why:'面试官会追问',inputs:[],artifact:'追问回答',fields:['追问一','追问二'],done_when:'每道两三句，有一个例子',exit_when:'先写一个小事',kind:'prepare',uses:[]},
 {action:'换第二个项目，不看稿讲一遍',why:'能换个项目讲才算会了',inputs:[],artifact:'第二个项目',fields:['第二个项目'],done_when:'不看稿讲完',exit_when:'回到第一步',kind:'transfer',uses:[]}];
let reviseReply=null,reviseFail=false;
const caller=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);
 if(name==='guide_steps')return reply({steps:/只需要第一个/.test(input.note??'')?[TRY]:REST});
 if(name==='guide_review')return reply({issues:[{criterion_id:'done_when',location:'五句结果句',quote:'第二句很有用。',problem:'这一句没说谁用了',suggestion:'写出谁在用'}],levels:[{criterion_id:'done_when',level:1}],state:'needs_revision',basis:'有一句不能核实'});
 if(name==='guide_revise'){if(reviseFail)throw Object.assign(new Error('synthetic provider outage'),{code:'PROVIDER_ERROR'});return reply(reviseReply);}
 throw new Error('unexpected model call '+name);};
h.setDeps({caller});
await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-15'}]}});
let tr=(await h.ok('POST','/guidance/trials',{goal:'英语面试里能不看稿讲清楚两个项目'},{idem:'dc-trial-0001'})).trial;await h.drain();
tr=(await h.ok('POST',`/guidance/trials/${tr.id}/try`,{fields:{五句结果句:'第一句：数据清洗。第二句很有用。'}},{idem:'dc-try-00001'})).trial;await h.drain();
const cont=await h.ok('POST',`/guidance/trials/${tr.id}/continue`,{goal:'英语面试里能不看稿讲清楚两个项目',doneWhen:'两个项目都能不看稿讲清楚，角色、做法、结果都有'},{idem:'dc-cont-0001'});await h.drain();
const PID=cont.plan.id;let pv=await h.ok('GET','/guidance/'+PID);
eq(pv.steps.map(s=>s.state),['needs_revision','not_started','not_started','not_started'],'the plan: the try (version 1 with feedback) and three more steps');
const ORIGINAL=pv.plan.doneWhen;const [s1,s2,s3,s4]=pv.steps.map(s=>s.id);
const SAY='面试改到明天上午，今晚只剩 20 分钟，不能出声';
// the model rewrites the recording step for 不能出声 but misses the conflict (as in the real run)
reviseReply={changes:[{index:0,action:'把五句结果句各翻成英语，打字写出来，默读一遍计时',why:'不能出声，先用打字和默读',done_when:'五句英文都打出来，默读一遍不超过一分钟',fields:['英文五句'],quote:'不能出声',reason:'今晚不能出声'}],
 conflict:{exists:false,quote:'',reason:'',time_option:'',scope_option:''}};
let im=(await h.ok('POST',`/guidance/${PID}/material-impacts`,{condition:SAY,scope:'goal'},{idem:'dc-cond-0001'})).impact;await h.drain();
im=(await h.ok('GET',`/guidance/${PID}/material-impacts/${im.id}`)).impact;
eq([im.state,im.conflict??null,im.changes.filter(x=>x.after).length],['ready',null,1],'AI normal, conflict missed: one rewrite, no conflict');
const DEC={kind:'scope',text:'今晚只练第一个项目的五句结果句',standard:'第一个项目的五句结果句每句都有谁用了、改变了什么，默读一遍不超过一分钟',deadline:TOMORROW9,minutes:20,
 steps:[{stepId:s1,minutes:15},{stepId:s2,minutes:20},{stepId:s3,minutes:25},{stepId:s4,minutes:30}]};
const v0=(await h.ok('GET','/guidance/'+PID)).plan.version;
let d=(await h.ok('POST',`/guidance/${PID}/material-impacts/${im.id}/decision`,DEC)).decision;
eq(d.rows.map(r=>[r.n,r.disposition]),[[1,'continue'],[2,'postpone'],[3,'postpone'],[4,'postpone']],'the person’s entry works although the AI saw no conflict: the first project’s step continues, the rest is postponed');
eq([d.check.before.state,d.check.before.need,d.check.before.have,d.check.after.state,d.check.after.need],['late',90,20,'fits',15],'the program sees it: 90 minutes of steps, 20 available — late; the narrowed scope fits');
eq([d.written,d.problems],[false,[]],'the preview writes nothing');
pv=await h.ok('GET','/guidance/'+PID);
eq([pv.plan.version,pv.plan.doneWhen,pv.steps.filter(s=>s.skipped).length,pv.plan.decisions??[]],[v0,ORIGINAL,0,[]],'goal, standard and steps unchanged before confirming');
// the person may take the rewrite instead of postponing the recording step
const DEC2={...DEC,steps:DEC.steps.map(x=>x.stepId===s2?{...x,disposition:'rewrite'}:x)};
const d2=(await h.ok('POST',`/guidance/${PID}/material-impacts/${im.id}/decision`,DEC2)).decision;
eq([d2.rows[1].disposition,d2.rows[1].reason,d2.check.after.need],['rewrite','今晚不能出声',35],'a rewrite the preview showed can be chosen, with its reason; the check follows (35 > 20)');
eq(d2.check.after.state,'late','and says the scope is still too much');
eq(await code(h.ok('POST',`/guidance/${PID}/material-impacts/${im.id}/apply`,{decision:DEC2,hash:d.hash},{idem:'dc-apply-0001'})),'VERSION_CONFLICT','confirming needs what was seen: another arrangement needs its own look');
eq(await code(h.ok('POST',`/guidance/${PID}/material-impacts/${im.id}/apply`,{decision:{...DEC,standard:''},hash:d.hash},{idem:'dc-apply-0002'})),'VALIDATION_FAILED','缩小范围 without a standard is refused');
eq(await code(h.ok('POST',`/guidance/${PID}/material-impacts/${im.id}/apply`,{decision:DEC},{idem:'dc-apply-0003'})),'VERSION_CONFLICT','and without having looked');
const ap=await h.ok('POST',`/guidance/${PID}/material-impacts/${im.id}/apply`,{decision:DEC,hash:d.hash},{idem:'dc-apply-0004'});
const again=await h.ok('POST',`/guidance/${PID}/material-impacts/${im.id}/apply`,{decision:DEC,hash:d.hash},{idem:'dc-apply-0004'});
eq(again,ap,'the same confirmation again is the same answer');
pv=await h.ok('GET','/guidance/'+PID);
eq(pv.plan.decisions.length,1,'one decision');
const x=pv.plan.decisions[0];
eq([x.kind,x.text,x.standard,x.before,x.deadline,x.minutes,x.by],['scope',DEC.text,DEC.standard,ORIGINAL,TOMORROW9,20,'person'],'saved together: the decision, its standard, the standard before, the deadline and minutes; the person judged it');
eq(x.steps.map(k=>[k.n,k.disposition]),[[1,'continue'],[2,'postpone'],[3,'postpone'],[4,'postpone']],'and where each step went');
eq([x.check.before.state,x.check.after.state],['late','fits'],'with the program’s check');
eq([pv.plan.doneWhen,pv.plan.scopeNow.deliverable,pv.plan.scopeNow.standard,pv.plan.scopeNow.deadline],[DEC.standard,DEC.text,DEC.standard,TOMORROW9],'the current scope and standard follow');
eq(pv.steps.map(s=>s.skipped?.decision?.kind??null),[null,'postpone','postpone','postpone'],'the steps beyond the scope are explicitly postponed in the current plan');
eq([pv.plan.currentStepId,pv.steps[0].attempts.length],[s1,1],'the current step is the first project’s; its version 1 and feedback are kept');
eq(pv.steps[1].instruction,REST[0].action,'a postponed step keeps its text (not rewritten)');
ok(h.sql.prepare("SELECT COUNT(*) n FROM u_audit WHERE owner='learner-d' AND action='plan.decision'").get().n===1,'recorded once as the person’s action');
const today=await h.ok('GET','/guidance/today');eq(today.primary.stepId,s1,'today’s step is in the narrowed scope');
// the export matches
let md=(await h.ok('GET','/guidance/'+PID+'/export')).markdown;
ok(md.includes('## 现在按这个范围做')&&md.includes('- 这次先交：'+DEC.text)&&md.includes('- 这次的完成标准：'+DEC.standard),'the export: the current scope');
ok(md.includes('原来确认的完成标准（留到以后）：'+ORIGINAL)&&md.includes('缩小后的完成标准：'+DEC.standard),'the standard before and after');
ok(md.includes('程序检查（决定前）：这些步骤要 90 分钟，能用的只有 20 分钟：来不及。'),'the program’s check');
ok(md.includes('第 2 步「'+REST[0].action+'」：推迟到之后——'+L.DISPO_REASON.postpone),'where each step went and why');
ok(md.includes('- 状态：推迟到之后（'+L.DISPO_REASON.postpone+'）'),'and the step itself says it is postponed');
// a postponed step can be brought back later (the existing change preview)
const ch=(await h.ok('POST',`/guidance/${PID}/plan-changes`,{unskip:[s2]})).change;eq(ch.diff.map(x=>x.kind),['unskip'],'a postponed step can be taken up again through the usual change preview');
eq((await h.ok('GET','/guidance/'+PID)).steps[1].skipped?.decision?.kind,'postpone','(only previewed: still postponed)');

// review fix: 延后时间 keeps the step the person was on as the current step
{const tp=(await h.ok('POST','/guidance/trials',{goal:'写完一份三段的研究计划'},{idem:'dc-trial-0009'})).trial;await h.drain();
 await h.ok('POST',`/guidance/trials/${tp.id}/try`,{fields:{五句结果句:'第一句。第二句很有用。'}},{idem:'dc-try-00009'});await h.drain();
 const P9=(await h.ok('POST',`/guidance/trials/${tp.id}/continue`,{goal:'写完一份三段的研究计划',doneWhen:'三段都写完'},{idem:'dc-cont-0009'})).plan.id;await h.drain();
 let v9=await h.ok('GET','/guidance/'+P9);const third=v9.steps[2].id;await h.ok('POST',`/guidance/${P9}/steps/${third}/start`,{});
 reviseReply={changes:[],conflict:{exists:false,quote:'',reason:'',time_option:'',scope_option:''}};
 const i9=(await h.ok('POST',`/guidance/${P9}/material-impacts`,{condition:'下周要出差三天，晚上没空',scope:'goal'},{idem:'dc-cond-0009'})).impact;await h.drain();
 const D9={kind:'time',text:'出差回来后按原标准做完',deadline:'2026-11-30T00:00:00.000Z'};const d9=(await h.ok('POST',`/guidance/${P9}/material-impacts/${i9.id}/decision`,D9)).decision;
 await h.ok('POST',`/guidance/${P9}/material-impacts/${i9.id}/apply`,{decision:D9,hash:d9.hash},{idem:'dc-apply-0009'});
 eq((await h.ok('GET','/guidance/'+P9)).plan.currentStepId,third,'延后时间 keeps the step the person was on as the current step');}

// ——— cancelling: nothing written ————————————————————————————————————————————————————————
reviseReply={changes:[],conflict:{exists:false,quote:'',reason:'',time_option:'',scope_option:''}};
const v1=(await h.ok('GET','/guidance/'+PID)).plan.version;
let imX=(await h.ok('POST',`/guidance/${PID}/material-impacts`,{condition:'明天上午还要先开一个会',scope:'goal'},{idem:'dc-cond-0002'})).impact;await h.drain();
await h.ok('POST',`/guidance/${PID}/material-impacts/${imX.id}/decision`,{kind:'time',text:'面试后再按原标准练',deadline:'2026-11-20T10:00:00.000Z'});
await h.ok('POST',`/guidance/${PID}/material-impacts/${imX.id}/dismiss`,{});
pv=await h.ok('GET','/guidance/'+PID);eq([pv.plan.version,pv.plan.decisions.length],[v1,1],'cancelled: the plan and its work stay as they were');
eq(await code(h.ok('POST',`/guidance/${PID}/material-impacts/${imX.id}/decision`,{kind:'time',text:'面试后再按原标准练',deadline:'2026-11-20T10:00:00.000Z'})),'STATE_CONFLICT','a dismissed preview takes no decision');

// ——— AI not connected: the entry is there, 延后时间 needs the new time ——————————————————————
h.setDeps({caller:undefined});
let imO=(await h.ok('POST',`/guidance/${PID}/material-impacts`,{condition:'面试又改回下周三',scope:'goal'},{idem:'dc-cond-0003'})).impact;
eq(imO.state,'unavailable','no AI: nothing rewritten');
d=(await h.ok('POST',`/guidance/${PID}/material-impacts/${imO.id}/decision`,{kind:'time',text:'下周三面试前按原标准练完'})).decision;
eq(d.problems,['延后要写明新的安排：选新的截止时间。'],'延后 without the new time says what is missing');
d=(await h.ok('POST',`/guidance/${PID}/material-impacts/${imO.id}/decision`,{kind:'time',text:'下周三面试前按原标准练完',deadline:'2026-11-25T01:00:00.000Z'})).decision;
eq([d.rows.map(r=>r.disposition),d.check.before.state,d.check.before.missing],[['continue'],'unknown',['截止前你能用多少分钟','第 1 步大约要多少分钟']],'no minutes given: the program says what it would need');
await h.ok('POST',`/guidance/${PID}/material-impacts/${imO.id}/apply`,{decision:{kind:'time',text:'下周三面试前按原标准练完',deadline:'2026-11-25T01:00:00.000Z'},hash:d.hash},{idem:'dc-apply-0005'});
pv=await h.ok('GET','/guidance/'+PID);
eq([pv.plan.decisions.length,pv.plan.decisions[1].reason,pv.plan.scopeNow.kind,pv.plan.scopeNow.schedule,pv.plan.doneWhen],[2,'AI 没有给出判断，你自己做的决定。','time','下周三面试前按原标准练完',DEC.standard],'recorded as the person’s own; 延后 keeps the standard in force');

// ——— a second goal with steps not started yet ——————————————————————————————————————————————
h.setDeps({caller});
let tr2=(await h.ok('POST','/guidance/trials',{goal:'英语面试里能讲清楚第二个项目'},{idem:'dc-trial-0002'})).trial;await h.drain();
tr2=(await h.ok('POST',`/guidance/trials/${tr2.id}/try`,{fields:{五句结果句:'第一句：做了报表。第二句很有用。'}},{idem:'dc-try-00002'})).trial;await h.drain();
const P2=(await h.ok('POST',`/guidance/trials/${tr2.id}/continue`,{goal:'英语面试里能讲清楚第二个项目',doneWhen:'第二个项目不看稿讲清楚'},{idem:'dc-cont-0002'})).plan.id;await h.drain();
let v2=await h.ok('GET','/guidance/'+P2);const ORIGINAL2=v2.plan.doneWhen;const t1=v2.steps[0].id;
eq(v2.steps.filter(s=>s.state==='not_started').length,3,'(three steps not started)');

// ——— the model fails: the entry is still there ———————————————————————————————————————————
reviseFail=true;
let imF=(await h.ok('POST',`/guidance/${P2}/material-impacts`,{condition:'下周三上午还要考试，时间更少了',scope:'goal'},{idem:'dc-cond-0004'})).impact;
for(let i=0;i<8&&(await h.ok('GET',`/guidance/${P2}/material-impacts/${imF.id}`)).impact.state==='queued';i++){await h.drain();now+=10*60_000;}
imF=(await h.ok('GET',`/guidance/${P2}/material-impacts/${imF.id}`)).impact;eq(imF.state,'failed','the model failed');
d=(await h.ok('POST',`/guidance/${P2}/material-impacts/${imF.id}/decision`,{kind:'scope',text:'只把第二个项目的五句结果句改完',standard:'五句结果句都有能核实的结果'})).decision;
eq([d.problems,d.rows.map(r=>r.disposition)],[[],['continue','postpone','postpone','postpone']],'the person can still decide');reviseFail=false;
await h.ok('POST',`/guidance/${P2}/material-impacts/${imF.id}/dismiss`,{});

// ——— the AI sees the conflict: its options are suggestions; the person's words are what is saved —————————
reviseReply={changes:[],conflict:{exists:true,quote:'今晚只剩 10 分钟',reason:'剩下的步骤做不完',time_option:'推迟到周四',scope_option:'只改第一句'}};
let imC=(await h.ok('POST',`/guidance/${P2}/material-impacts`,{condition:'今晚只剩 10 分钟，明早就要交',scope:'goal'},{idem:'dc-cond-0005'})).impact;await h.drain();
eq((await h.ok('GET',`/guidance/${P2}/material-impacts/${imC.id}`)).impact.conflict?.time,'推迟到周四','the AI’s options are there');
const DC={kind:'scope',text:'只把第一句改成能核实的结果',standard:'第一句写出谁用了、改变了什么',minutes:10,steps:[{stepId:t1,minutes:10}]};
d=(await h.ok('POST',`/guidance/${P2}/material-impacts/${imC.id}/decision`,DC)).decision;
eq(await code(h.ok('POST',`/guidance/${P2}/material-impacts/${imC.id}/apply`,{},{idem:'dc-apply-0006a'})),'REQUIRES_USER_INPUT','with a conflict nothing applies without the person’s choice');
await h.ok('POST',`/guidance/${P2}/material-impacts/${imC.id}/apply`,{decision:DC,hash:d.hash},{idem:'dc-apply-0006'});
v2=await h.ok('GET','/guidance/'+P2);const xc=v2.plan.decisions.at(-1);
eq([xc.text,xc.reason,xc.quote,xc.by??null,xc.before,xc.standard],[DC.text,'剩下的步骤做不完','今晚只剩 10 分钟',null,ORIGINAL2,DC.standard],'the AI’s judgement and the person’s own words (not the AI’s option) are saved');
eq(v2.steps.map(s=>s.skipped?.decision?.kind??null),[null,'postpone','postpone','postpone'],'the steps beyond follow');

// ——— no step left to rewrite (everything done or set aside): a step for the new deliverable ——————————
await h.ok('POST',`/guidance/${P2}/steps/${t1}/skip`,{reason:'已经在别处改完了'});
const imN=(await h.ok('POST',`/guidance/${P2}/material-impacts`,{condition:'面试官明天就出差，今晚必须交一版',scope:'goal'},{idem:'dc-cond-0006'})).impact;await h.drain();
const vN=(await h.ok('GET',`/guidance/${P2}/material-impacts/${imN.id}`)).impact;
eq([vN.state,vN.changes.length],['unavailable',0],'no step left to rewrite: nothing for the AI');
d=(await h.ok('POST',`/guidance/${P2}/material-impacts/${imN.id}/decision`,{kind:'scope',text:'今晚只交三句话的项目说明',standard:'三句话：做了什么、我负责什么、谁用了',newMinutes:15,minutes:30})).decision;
eq([d.rows,d.add?.instruction,d.check.after.state],[[],'今晚只交三句话的项目说明','fits'],'the entry is there; the new deliverable becomes a step');
const apN=await h.ok('POST',`/guidance/${P2}/material-impacts/${imN.id}/apply`,{decision:{kind:'scope',text:'今晚只交三句话的项目说明',standard:'三句话：做了什么、我负责什么、谁用了',newMinutes:15,minutes:30},hash:d.hash},{idem:'dc-apply-0007'});
v2=await h.ok('GET','/guidance/'+P2);
eq([v2.plan.currentStepId,v2.steps.at(-1).instruction,v2.steps.at(-1).doneWhen],[apN.addedStepId,'今晚只交三句话的项目说明','三句话：做了什么、我负责什么、谁用了'],'it is the current step, with the person’s standard');
eq(v2.plan.decisions.map(k=>k.before),[ORIGINAL2,DC.standard],'history keeps every earlier standard');

// ——— 续五: 「学生要先交第 2 步」 — the person picks the step handed in this time ———————————————————————
{now+=60_000;
 let t3=(await h.ok('POST','/guidance/trials',{goal:'英语面试里能不看稿讲清楚两个项目'},{idem:'dc-trial-0005'})).trial;await h.drain();
 t3=(await h.ok('POST',`/guidance/trials/${t3.id}/try`,{fields:{五句结果句:'第一句：数据清洗。第二句很有用。'}},{idem:'dc-try-00005'})).trial;await h.drain();
 const P3=(await h.ok('POST',`/guidance/trials/${t3.id}/continue`,{goal:'英语面试里能不看稿讲清楚两个项目',doneWhen:'两个项目都能不看稿讲清楚'},{idem:'dc-cont-0005'})).plan.id;await h.drain();
 const ids=(await h.ok('GET','/guidance/'+P3)).steps.map(s=>s.id);const ORIG3=(await h.ok('GET','/guidance/'+P3)).plan.doneWhen;
 reviseReply={changes:[],conflict:{exists:false,quote:'',reason:'',time_option:'',scope_option:''}};
 let i3=(await h.ok('POST',`/guidance/${P3}/material-impacts`,{condition:SAY,scope:'goal'},{idem:'dc-cond-0007'})).impact;await h.drain();
 i3=(await h.ok('GET',`/guidance/${P3}/material-impacts/${i3.id}`)).impact;
 eq(i3.conflict??null,null,'AI sees no conflict');
 // 55 minutes of work, 20 available; the person hands in step 2 this time
 const D3={kind:'scope',text:'今晚先交第 2 步：五句英文',standard:'五句英文都写出来，默读一遍不超过一分钟',deadline:TOMORROW9,minutes:20,deliverableStepId:ids[1],
  steps:[{stepId:ids[0],minutes:10},{stepId:ids[1],minutes:20},{stepId:ids[2],minutes:15},{stepId:ids[3],minutes:10}]};
 const d3=(await h.ok('POST',`/guidance/${P3}/material-impacts/${i3.id}/decision`,D3)).decision;
 eq([d3.check.before.state,d3.check.before.need,d3.check.before.have],['late',55,20],'55 minutes against 20: the program says it is late although the AI saw no conflict');
 eq([d3.deliverable.n,d3.deliverable.stepId,d3.rows.map(r=>[r.n,r.disposition])],[2,ids[1],[[1,'postpone'],[2,'continue'],[3,'postpone'],[4,'postpone']]],'step 2 is this time’s work; the rest is postponed by default');
 eq([d3.rows[1].reason,d3.check.after.state,d3.check.after.need,d3.problems],[L.DELIVER_REASON,'fits',20,[]],'its reason says it was chosen; 20 minutes are arranged and fit');
 // the chosen step cannot be postponed; keeping more than the time allows is refused when confirming
 const bad=(await h.ok('POST',`/guidance/${P3}/material-impacts/${i3.id}/decision`,{...D3,steps:D3.steps.map(x=>x.stepId===ids[1]?{...x,disposition:'postpone'}:x)})).decision;
 ok(bad.problems.some(p=>p.includes('不能推迟或暂不做')),'the step chosen to hand in cannot be postponed');
 const LATE={...D3,steps:D3.steps.map(x=>x.stepId===ids[0]?{...x,disposition:'continue'}:x)};
 const dl=(await h.ok('POST',`/guidance/${P3}/material-impacts/${i3.id}/decision`,LATE)).decision;
 ok(dl.check.after.state==='late'&&dl.problems.some(p=>p.startsWith('按这样安排还是来不及')),'keeping step 1 too (30 > 20 minutes) is said to be still late');
 eq(await code(h.ok('POST',`/guidance/${P3}/material-impacts/${i3.id}/apply`,{decision:LATE,hash:dl.hash},{idem:'dc-apply-0010'})),'VALIDATION_FAILED','and is not confirmed');
 // minutes not given for the chosen step: 待确认, still confirmable
 const UNK={...D3,steps:D3.steps.map(x=>x.stepId===ids[1]?{stepId:x.stepId}:x)};
 const du=(await h.ok('POST',`/guidance/${P3}/material-impacts/${i3.id}/decision`,UNK)).decision;
 eq([du.check.after.state,du.check.after.missing,du.problems],['unknown',['第 2 步大约要多少分钟'],[]],'a missing duration is marked to confirm, not guessed');
 const vBefore=(await h.ok('GET','/guidance/'+P3)).plan.version;
 const ap3=await h.ok('POST',`/guidance/${P3}/material-impacts/${i3.id}/apply`,{decision:D3,hash:d3.hash},{idem:'dc-apply-0011'});
 const p3=await h.ok('GET','/guidance/'+P3);
 eq([ap3.applied,p3.plan.currentStepId,p3.plan.scopeNow.stepId,p3.plan.scopeNow.stepN,p3.plan.version>vBefore],[true,ids[1],ids[1],2,true],'confirmed once: step 2 is the current step and this time’s work');
 eq(p3.steps.map(s=>s.skipped?.decision?.kind??null),['postpone',null,'postpone','postpone'],'the others are postponed as confirmed');
 eq([p3.plan.decisions.at(-1).deliverableStepId,p3.plan.decisions.at(-1).before,p3.steps[0].attempts.length],[ids[1],ORIG3,1],'history keeps the original standard and the step chosen; the first version of step 1 stays');
 md=(await h.ok('GET','/guidance/'+P3+'/export')).markdown;
 ok(md.includes('- 这次要交的一步：第 2 步')&&md.includes('  - 这次要交的一步：第 2 步「'),'the export says which step is handed in, in the scope and in the decision');
 eq(await code(h.ok('POST',`/guidance/${P3}/material-impacts/${i3.id}/decision`,D3)),'STATE_CONFLICT','the preview, once applied, cannot be used again');
}

console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
