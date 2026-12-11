// v3 D4 个人行动指导 (2026-11-14): 今日 (G03, G-T02). One step for today across goals: feedback to act on comes first,
// then a step under way, then the goal touched most recently; blocked steps are set aside with what they wait for;
// paused goals and trials are not today's step. "Only 3 minutes" gives a short version of the same step (the step and
// what completes it do not change). Days away are said and are not failure. In-memory database, synthetic clock, no
// model (AI not connected), no network.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-14T06:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'d4t-a',clock});
const code=x=>x.body?.error?.code;
const goal=async(title,steps,key)=>{const p=(await h.ok('POST','/guidance',{title,goal:title,generate:false},{idem:key})).plan.id;
 for(const s of steps)await h.ok('POST',`/guidance/${p}/steps`,s);return p;};
try{
 eq((await h.ok('GET','/guidance/today')).primary,null,'no goals: nothing for today');
 const a=await goal('英语面试',[{instruction:'写出两个项目经历',fields:['项目一','项目二'],doneWhen:'两个项目都写出目标、做法、结果'}],'td-goal-0001');
 t+=60_000;
 const b=await goal('个人作品集',[{instruction:'选出一个要写的案例',fields:['案例'],doneWhen:'写下案例名称和为什么选它'}],'td-goal-0002');
 let d=await h.ok('GET','/guidance/today');
 eq([d.primary.planId,d.primary.why],[b,'这是这个目标现在能做的一步。'],'with nothing under way, the goal touched most recently');
 eq(d.alternatives.map(x=>x.planId),[a],'the other goal is offered as an alternative');
 // feedback to act on comes first
 const pa=await h.ok('GET','/guidance/'+a);const sa=pa.steps[0].id;
 await h.ok('POST',`/guidance/${a}/attempts`,{stepId:sa,fields:{项目一:'做过一个数据看板',项目二:''}});
 d=await h.ok('GET','/guidance/today');
 eq([d.primary.planId,d.primary.state,d.primary.why],[a,'needs_revision','上一版还差一点：先按反馈改这一处。'],'a step with feedback to act on comes first');
 // a short version of the same step
 const s3=await h.ok('GET','/guidance/today?minutes=3');
 // v3 Q09 (2026-11-15): version 1 is kept, so the short version starts from the field it left empty
 eq([s3.primary.stepId,s3.primary.doneWhen,s3.short?.field??s3.primary.short.field,s3.primary.short.keepsVersion],[sa,'两个项目都写出目标、做法、结果','项目二',1],'only 3 minutes: the same step, the same done signal, one field first — the one version 1 left empty');
 ok(s3.primary.short.text.includes('3 分钟'),'and it says so');
 eq((await h.ok('GET','/guidance/today?minutes=30')).primary.short,null,'with more time no short version is made');
 eq((await h.ok('GET','/guidance/today?minutes=abc')).minutes,null,'a minutes value that is not a number is ignored');
 // days away are not failure
 t+=3*86_400_000;
 d=await h.ok('GET','/guidance/today');
 eq(d.primary.resume?.days,3,'after three days away it says so');ok(d.primary.resume.note.includes('不算失败'),'and does not call it failure');
 // blocked and paused goals are set aside
 const pb=await h.ok('GET','/guidance/'+b);
 await h.ok('POST',`/guidance/${b}/steps/${pb.steps[0].id}/block`,{type:'external_wait',note:'等导师回复选题'});
 d=await h.ok('GET','/guidance/today');
 eq(d.waiting.map(w=>[w.planId,w.blockType,w.blockNote]),[[b,'external_wait','等导师回复选题']],'a step waiting on someone outside is listed with what it waits for');
 ok(!d.alternatives.some(x=>x.planId===b)&&d.primary.planId===a,'and is not today\'s step');
 await h.ok('POST',`/guidance/${a}/pause`,{});
 d=await h.ok('GET','/guidance/today');
 eq(d.primary,null,'a paused goal is not today\'s step');
 // trials are not goals
 const sk=await h.ok('POST','/guidance/trials',{goal:'想试试写周报'},{idem:'td-trial-0001'});
 eq((await h.ok('GET','/guidance/today')).goals,2,'a try is not counted as a goal');
 ok(sk.trial.id,'(the try exists)');
 eq(code(await h.http('GET','/guidance/today',undefined,{owner:'d4t-b'}))??'ok','ok','another account gets its own (empty) today');
 eq((await h.ok('GET','/guidance/today',undefined,{owner:'d4t-b'})).goals,0,'with none of these goals');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
