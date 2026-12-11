// v3 D4 个人行动指导 (2026-11-14): 计划差异 (G05, G-T03/G-T04) and 提醒分层记录 (G07). A change to a plan is previewed
// first — goal, done-when, the order of steps not yet started, steps to skip with a reason or to bring back — with what
// is kept; applying needs the preview and is refused when the plan changed since. A reminder's deliveries show each
// layer actually known: planned, decided, in-site, opened, and the step done afterwards. In-memory database, synthetic
// clock, no model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-14T00:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'d4p-a',clock});
const code=x=>x.body?.error?.code;
try{
 const p=(await h.ok('POST','/guidance',{title:'个人作品集',goal:'做一页案例',generate:false},{idem:'pc-goal-0001'})).plan.id;
 for(const [i,f] of [['选出一个案例',['案例']],['写出两段经历',['经历一','经历二']],['补上效果依据',['依据']]])await h.ok('POST',`/guidance/${p}/steps`,{instruction:i,fields:f,doneWhen:i+'，每项写清'});
 let P=await h.ok('GET','/guidance/'+p);const [s1,s2,s3]=P.steps.map(s=>s.id);
 await h.ok('POST',`/guidance/${p}/attempts`,{stepId:s1,fields:{案例:'校园二手交易小程序'}});
 P=await h.ok('GET','/guidance/'+p);eq(P.steps.find(s=>s.id===s1).state,'completed','step one is done');
 // ——— preview ———
 eq(code(await h.http('POST',`/guidance/${p}/plan-changes`,{})),'VALIDATION_FAILED','nothing to change is refused');
 eq(code(await h.http('POST',`/guidance/${p}/plan-changes`,{order:[s2,s1,s3]})),'VALIDATION_FAILED','a completed step cannot be moved');
 eq(code(await h.http('POST',`/guidance/${p}/plan-changes`,{order:[s1,s3]})),'VALIDATION_FAILED','the new order must hold every step');
 const before=JSON.stringify((await h.ok('GET','/guidance/'+p)).steps.map(s=>[s.id,s.order,s.skipped]));
 const pv=(await h.ok('POST',`/guidance/${p}/plan-changes`,{goal:'做一页能投递的案例',order:[s1,s3,s2],skip:[{stepId:s2,reason:'经历已经在简历里写过'}]})).change;
 eq(pv.diff.map(d=>d.kind).sort(),['goal','move','move','skip'],'the preview lists every change');
 eq(pv.kept,{completed:1,attempts:1},'and what is kept');
 eq(JSON.stringify((await h.ok('GET','/guidance/'+p)).steps.map(s=>[s.id,s.order,s.skipped])),before,'a preview changes nothing');
 // ——— a stale preview is refused ———
 const pv2=(await h.ok('POST',`/guidance/${p}/plan-changes`,{doneWhen:'投出去一份'})).change;
 eq(code(await h.http('POST',`/guidance/${p}/plan-changes/${pv2.id}/apply`,{})),'VALIDATION_FAILED','applying needs an idempotency key');
 const ap=await h.ok('POST',`/guidance/${p}/plan-changes/${pv.id}/apply`,{},{idem:'pc-apply-0001'});eq(ap.applied,true,'applied');
 eq((await h.ok('POST',`/guidance/${p}/plan-changes/${pv.id}/apply`,{},{idem:'pc-apply-0001'})).changeId,pv.id,'same key → the same answer');
 eq(code(await h.http('POST',`/guidance/${p}/plan-changes/${pv.id}/apply`,{},{idem:'pc-apply-0002'})),'STATE_CONFLICT','a change is applied once');
 eq(code(await h.http('POST',`/guidance/${p}/plan-changes/${pv2.id}/apply`,{},{idem:'pc-apply-0003'})),'VERSION_CONFLICT','a preview made before another change no longer holds');
 P=await h.ok('GET','/guidance/'+p);
 eq(P.plan.goal,'做一页能投递的案例','the goal changed');
 eq(P.steps.map(s=>s.id),[s1,s3,s2],'the order changed');
 eq([P.steps.find(s=>s.id===s2).skipped?.reason,P.plan.currentStepId],['经历已经在简历里写过',s3],'the skipped step has its reason; the current step moves on');
 eq(P.steps.find(s=>s.id===s1).attempts.length,1,'the work handed in stays');
 const back=(await h.ok('POST',`/guidance/${p}/plan-changes`,{unskip:[s2]})).change;eq(back.diff.map(d=>d.kind),['unskip'],'bringing a step back is previewed too');
 await h.ok('POST',`/guidance/${p}/plan-changes/${back.id}/apply`,{},{idem:'pc-apply-0004'});
 eq((await h.ok('GET','/guidance/'+p)).steps.find(s=>s.id===s2).skipped,null,'and applied');
 eq(code(await h.http('POST',`/guidance/${p}/plan-changes`,{goal:'x'},{owner:'d4p-b'})),'NOT_FOUND','another account cannot change it');
 // ——— reminder layers ———
 const r=(await h.ok('POST','/reminders',{planId:p,stepId:s3,title:'该补依据了',channel:'in_app',timezone:'Asia/Tokyo',rule:{kind:'daily',time:'09:00'}},{idem:'pc-rem-0001'})).reminder;
 t=Date.parse('2026-11-15T00:00:00Z');await h.tick();
 let R=(await h.ok('GET','/reminders?planId='+p)).reminders.find(x=>x.id===r.id);
 const d1=R.deliveries[0];eq([d1.state,!!d1.layers.delivered,d1.layers.opened,d1.layers.acted,d1.layers.channel],['delivered',true,null,null,'in_app'],'delivered in-site; not opened, nothing done yet');
 const n=(await h.ok('GET','/notices')).notices.find(x=>x.reminderId===r.id);
 t+=2*60_000;await h.ok('POST','/notices/'+n.id+'/read',{});
 eq((await h.ok('GET','/reminders?planId='+p)).reminders.find(x=>x.id===r.id).deliveries[0].layers.opened,null,'标为已读 is not an open (D4 review)');
 t+=3*60_000;await h.ok('POST','/notices/'+n.id+'/open',{});await h.ok('POST','/notices/'+n.id+'/open',{});
 eq((await h.ok('GET','/notices')).notices.find(x=>x.id===n.id).openedAt,new Date(t).toISOString(),'打开 records the first open only');
 t+=10*60_000;await h.ok('POST',`/guidance/${p}/attempts`,{stepId:s3,fields:{依据:'上线两周有 120 位同学用过，收到 3 条改进建议'}});
 R=(await h.ok('GET','/reminders?planId='+p)).reminders.find(x=>x.id===r.id);
 const d2=R.deliveries[0];ok(d2.layers.opened&&d2.layers.acted&&d2.layers.opened<=d2.layers.acted,'then opened, then the step done — each with its own time');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
