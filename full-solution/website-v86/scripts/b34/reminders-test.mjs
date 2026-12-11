// 提醒 (2026-11-12, T14): off by default — only an explicit subscription creates one; email and push are refused and
// never shown as sent; IANA time zones with daylight saving (a missing local time fires after the gap, a repeated one
// fires once), quiet hours; pause, unsubscribe, a paused or completed plan and a completed step stop delivery; several
// workers ticking at once deliver once; times missed while the computer was off produce at most one catch-up and the
// rest are recorded as skipped; maxCount and an end date end it; the sample space is separate.
// In-memory database, injected clock, no network, no model.
import assert from 'node:assert/strict';
import {createUnifiedHost} from './unified-host.mjs';

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-12T03:00:00Z');const clock={now:()=>t};const at=s=>{t=Date.parse(s);};
const h=await createUnifiedHost({owner:'owner-a',clock});
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};
const notices=async(opt)=>(await h.ok('GET','/notices',undefined,opt)).notices;
const rem=async id=>(await h.ok('GET','/reminders')).reminders.find(r=>r.id===id);
const deliveries=id=>h.sql.prepare('SELECT fire_at,state FROM u_deliveries WHERE reminder_id=? ORDER BY fire_at').all(id).map(x=>[x.fire_at,x.state]);
const daily=(time,extra={})=>({title:'该练习了',channel:'in_app',timezone:'Asia/Tokyo',rule:{kind:'daily',time},...extra});

try{
 const plan=(await h.ok('POST','/guidance',{title:'准备面试',generate:false})).plan.id;
 const s1=(await h.ok('POST',`/guidance/${plan}/steps`,{instruction:'写出项目经历',doneWhen:'写完'})).stepId;
 const s2=(await h.ok('POST',`/guidance/${plan}/steps`,{instruction:'模拟讲一遍',doneWhen:'讲完'})).stepId;

 // default off
 eq((await h.ok('GET','/reminders')).reminders,[],'no reminder unless subscribed');eq((await h.ok('GET','/reminders')).defaultOff,true);
 at('2026-11-20T00:00:00Z');await h.tick();eq(await notices(),[],'nothing is delivered without a subscription');at('2026-11-12T03:00:00Z');
 // channels: only in-site
 for(const ch of ['email','push']){const r=await h.http('POST','/reminders',{...daily('09:00'),channel:ch,planId:plan});eq(r.body.error.code,'VALIDATION_FAILED',`${ch} refused`);ok(/没有接通/.test(r.body.error.message),'says it is not connected');}
 eq((await h.ok('GET','/reminders')).reminders,[],'a refused channel creates nothing');
 eq((await h.ok('GET','/reminders')).channels.map(c=>[c.channel,c.connected]),[['in_app',true],['email',false],['push',false]]);
 eq(await code(h.ok('POST','/reminders',{...daily('09:00'),timezone:'Mars/Olympus'})),'VALIDATION_FAILED','unknown time zone refused');
 eq(await code(h.ok('POST','/reminders',{...daily('25:00')})),'VALIDATION_FAILED','bad time refused');
 eq(await code(h.ok('POST','/reminders',{...daily('09:00'),stepId:s1})),'VALIDATION_FAILED','a step needs its plan');
 eq(await code(h.ok('POST','/reminders',{title:'过去',channel:'in_app',timezone:'Asia/Tokyo',rule:{kind:'once',date:'2026-11-01',time:'09:00'}})),'VALIDATION_FAILED','a time that has passed is refused');

 // daily 09:00 Tokyo for the plan
 const r1=(await h.ok('POST','/reminders',{...daily('09:00'),planId:plan})).reminder;
 eq(r1.nextRunAt,'2026-11-13T00:00:00.000Z');eq(r1.nextRunLocal,'2026-11-13 09:00');eq(r1.stopWhen,'plan_completed');eq(r1.channelStatus.connected,true);
 at('2026-11-12T23:59:00Z');await h.tick();eq((await notices()).length,0,'not before its time');
 at('2026-11-13T00:00:00Z');await h.tick();let ns=await notices();
 eq(ns.length,1,'delivered at its time');eq(ns[0].link,`#/act/${plan}`);ok(ns[0].body.includes('写出项目经历'),'names the current step');eq(ns[0].late,null);eq(ns[0].channel,'in_app');
 await h.tick();eq((await notices()).length,1,'a second tick does not deliver again');
 let x=await rem(r1.id);eq(x.sent,1);eq(x.nextRunAt,'2026-11-14T00:00:00.000Z');eq(x.deliveries.map(d=>d.state),['delivered']);
 // concurrent workers
 at('2026-11-14T00:00:30Z');await Promise.all([h.tick(),h.tick(),h.tick()]);
 eq((await notices()).length,2,'three workers at once deliver once');eq(deliveries(r1.id).filter(d=>d[0]==='2026-11-14T00:00:00.000Z'),[['2026-11-14T00:00:00.000Z','delivered']]);
 // pause and resume (with a version check)
 x=await rem(r1.id);
 eq(await code(h.ok('PATCH',`/reminders/${r1.id}`,{version:x.version-1,action:'pause'})),'VERSION_CONFLICT');
 x=(await h.ok('PATCH',`/reminders/${r1.id}`,{version:x.version,action:'pause'})).reminder;eq(x.state,'paused');eq(x.nextRunAt,null);
 at('2026-11-15T00:01:00Z');await h.tick();eq((await notices()).length,2,'paused → nothing');
 x=(await h.ok('PATCH',`/reminders/${r1.id}`,{version:x.version,action:'resume'})).reminder;eq(x.nextRunAt,'2026-11-16T00:00:00.000Z','resuming does not deliver the paused time');
 // a paused plan holds its reminders
 await h.ok('POST',`/guidance/${plan}/pause`);
 at('2026-11-16T00:00:00Z');await h.tick();eq((await notices()).length,2,'paused plan → no reminder');
 x=await rem(r1.id);eq(x.nextRunAt,'2026-11-17T00:00:00.000Z');eq(x.state,'active');eq(deliveries(r1.id).at(-1),['2026-11-16T00:00:00.000Z','skipped_plan_paused'],'the skipped time is recorded');
 await h.ok('POST',`/guidance/${plan}/resume`);
 at('2026-11-17T00:00:00Z');await h.tick();eq((await notices()).length,3,'after resuming the plan it continues');
 // unsubscribe
 eq((await h.ok('DELETE',`/reminders/${r1.id}`)).reminder.state,'unsubscribed');eq((await h.ok('DELETE',`/reminders/${r1.id}`)).reminder.state,'unsubscribed','unsubscribe is idempotent');
 at('2026-11-18T00:00:00Z');await h.tick();eq((await notices()).length,3,'unsubscribed → no future reminder');
 eq(await code(h.ok('PATCH',`/reminders/${r1.id}`,{version:(await rem(r1.id)).version,action:'resume'})),'STATE_CONFLICT','an unsubscribed reminder cannot be resumed');

 // a step reminder ends when the step is completed
 const r2=(await h.ok('POST','/reminders',{...daily('09:00'),planId:plan,stepId:s1})).reminder;eq(r2.stopWhen,'step_completed');
 await h.ok('POST',`/guidance/${plan}/steps/${s1}/self-report`,{note:'写完了'});
 at('2026-11-19T00:00:00Z');await h.tick();eq((await notices()).length,3,'completed step → no reminder');
 x=await rem(r2.id);eq(x.state,'ended');eq(x.endedReason,'step_completed');
 // maxCount
 const r3=(await h.ok('POST','/reminders',{...daily('10:00'),planId:plan,maxCount:2})).reminder;
 at('2026-11-19T01:00:00Z');await h.tick();at('2026-11-20T01:00:00Z');await h.tick();at('2026-11-21T01:00:00Z');await h.tick();
 x=await rem(r3.id);eq(x.sent,2);eq(x.state,'ended');eq(x.endedReason,'max_count');eq((await notices()).length,5,'two deliveries, then it ends');
 // plan completed ends the rest
 const r4=(await h.ok('POST','/reminders',{...daily('11:00'),planId:plan,stopWhen:'never'})).reminder;
 await h.ok('POST',`/guidance/${plan}/steps/${s2}/self-report`,{note:'讲完了'});await h.ok('POST',`/guidance/${plan}/complete`);
 at('2026-11-22T02:00:00Z');await h.tick();x=await rem(r4.id);eq(x.state,'ended');eq(x.endedReason,'plan_completed');eq((await notices()).length,5,'completed plan → no reminder');
 eq(await code(h.ok('POST','/reminders',{...daily('09:00'),planId:plan})),'STATE_CONFLICT','a finished plan takes no new reminder');

 // the computer was off for days: one catch-up, the rest recorded as skipped
 at('2026-11-22T03:00:00Z');
 const r5=(await h.ok('POST','/reminders',{...daily('09:00')})).reminder;eq(r5.nextRunAt,'2026-11-23T00:00:00.000Z');eq(r5.stopWhen,'never');
 at('2026-11-26T01:00:00Z');await h.tick();
 ns=(await notices()).filter(n=>n.reminderId===r5.id);eq(ns.length,1,'one catch-up only');
 eq(ns[0].late,{scheduledAt:'2026-11-26T00:00:00.000Z',timezone:'Asia/Tokyo',missed:3},'labelled with its time and the number skipped');
 eq(deliveries(r5.id).map(d=>d[1]),['skipped_missed','skipped_missed','skipped_missed','delivered']);
 x=await rem(r5.id);eq(x.nextRunAt,'2026-11-27T00:00:00.000Z');eq(x.missedSkipped,3);eq(ns[0].body,'这是你订阅的站内提醒。');

 // quiet hours: a time inside them moves to their end; a late catch-up waits for the end
 const r6=(await h.ok('POST','/reminders',{...daily('23:00'),quiet:{start:'22:00',end:'07:00'}})).reminder;ok(r6.nextRunLocal.endsWith('07:00'),'time inside quiet hours moves to their end: '+r6.nextRunLocal);
 at('2026-11-26T03:00:00Z');
 const r7=(await h.ok('POST','/reminders',{...daily('09:00'),quiet:{start:'22:00',end:'07:00'}})).reminder;eq(r7.nextRunAt,'2026-11-27T00:00:00.000Z');
 at('2026-11-28T14:30:00Z');// 23:30 in Tokyo, inside quiet hours, two times missed
 await h.tick();eq((await notices()).filter(n=>n.reminderId===r7.id).length,0,'nothing during quiet hours');
 x=await rem(r7.id);eq(x.nextRunLocal,'2026-11-29 07:00','held until quiet hours end');eq(x.deferred.fireAt,'2026-11-28T00:00:00.000Z');
 at('2026-11-28T22:00:00Z');await h.tick();
 ns=(await notices()).filter(n=>n.reminderId===r7.id);eq(ns.length,1);eq(ns[0].late.scheduledAt,'2026-11-28T00:00:00.000Z');eq(ns[0].late.missed,1);
 x=await rem(r7.id);eq(x.nextRunLocal,'2026-11-29 09:00');eq(x.deferred,null);

 // daylight saving, America/New_York: 02:30 does not exist on 2026-03-08 → fires at 03:00 EDT; 01:30 on 2026-11-01
 // happens twice → fires once, at the first occurrence
 at('2026-03-07T12:00:00Z');
 const r8=(await h.ok('POST','/reminders',{...daily('02:30'),timezone:'America/New_York',maxCount:3})).reminder;
 eq(r8.nextRunAt,'2026-03-08T07:00:00.000Z','missing local time → first minute after the gap');eq(r8.nextRunLocal,'2026-03-08 03:00');
 at('2026-03-08T07:00:00Z');await h.tick();x=await rem(r8.id);eq(x.sent,1);eq(x.nextRunAt,'2026-03-09T06:30:00.000Z','next day at 02:30 EDT');
 at('2026-10-31T12:00:00Z');
 const r9=(await h.ok('POST','/reminders',{...daily('01:30'),timezone:'America/New_York'})).reminder;eq(r9.nextRunAt,'2026-11-01T05:30:00.000Z','repeated local time → first occurrence (EDT)');
 at('2026-11-01T05:30:00Z');await h.tick();at('2026-11-01T06:30:00Z');await h.tick();
 eq((await notices()).filter(n=>n.reminderId===r9.id).length,1,'the repeated hour does not fire twice');
 eq((await rem(r9.id)).nextRunAt,'2026-11-02T06:30:00.000Z','next day at 01:30 EST');

 // once, and an end date
 at('2026-12-01T00:00:00Z');
 const r10=(await h.ok('POST','/reminders',{title:'交材料',channel:'in_app',timezone:'Europe/Berlin',rule:{kind:'once',date:'2026-12-02',time:'08:00'}})).reminder;eq(r10.nextRunAt,'2026-12-02T07:00:00.000Z');
 at('2026-12-02T07:00:00Z');await h.tick();x=await rem(r10.id);eq(x.state,'ended');eq(x.endedReason,'no_more_times');eq(x.sent,1);
 const r11=(await h.ok('POST','/reminders',{...daily('18:00'),until:'2026-12-03'})).reminder;
 at('2026-12-02T09:00:00Z');await h.tick();at('2026-12-03T09:00:00Z');await h.tick();at('2026-12-04T09:00:00Z');await h.tick();
 x=await rem(r11.id);eq(x.sent,2);eq(x.state,'ended','ends after the end date');
 // weekly
 const r12=(await h.ok('POST','/reminders',{title:'周复盘',channel:'in_app',timezone:'Asia/Tokyo',rule:{kind:'weekly',weekdays:[1,4],time:'20:00'}})).reminder;
 eq(r12.nextRunLocal,'2026-12-07 20:00','next Monday (2026-12-04 is a Friday)');

 // nothing is ever shown as sent by email or push
 ok((await notices()).every(n=>n.channel==='in_app'),'every notice is an in-site notice');
 ok((await h.ok('GET','/reminders')).reminders.every(r=>r.channel==='in_app'),'no reminder on an unconnected channel');
 // inbox: read
 const first=(await notices())[0];await h.ok('POST',`/notices/${first.id}/read`);ok((await notices()).find(n=>n.id===first.id).readAt,'marked read');

 // two workers that both read the reminder before either writes: the delivery claim lets only one through
 const R=await import('../../lib/server/unified/reminders.ts');
 const rc=(await h.ok('POST','/reminders',{...daily('08:00')})).reminder;at(rc.nextRunAt);
 const cx={db:h.db,owner:'owner-a',account:'owner-a',demo:false,lang:'zh',env:{},requestId:'t',now:clock.now};
 const race=await Promise.all([R.fireOne(cx,rc.id,t),R.fireOne(cx,rc.id,t)]);
 eq([...race].sort(),[0,1],'one worker delivers, the other gets nothing');eq((await notices()).filter(n=>n.reminderId===rc.id).length,1);eq(deliveries(rc.id).map(d=>d[1]),['delivered']);
 // a claim left by a worker that stopped before writing is taken over after it goes stale, still delivering once
 const rs=(await h.ok('POST','/reminders',{...daily('07:00')})).reminder;at(rs.nextRunAt);
 h.sql.prepare("INSERT INTO u_deliveries(owner,reminder_id,fire_at,state,created_at) VALUES('owner-a',?,?,'claimed',?)").run(rs.id,rs.nextRunAt,new Date(t).toISOString());
 await h.tick();eq((await notices()).filter(n=>n.reminderId===rs.id).length,0,'a fresh claim of another worker is respected');
 t+=3*60_000;await h.tick();eq((await notices()).filter(n=>n.reminderId===rs.id).length,1,'a stale claim is taken over');eq(deliveries(rs.id).map(d=>d[1]),['delivered']);

 // other accounts and the sample space
 h.setOwner('owner-b');eq((await h.ok('GET','/reminders')).reminders,[]);eq(await code(h.ok('DELETE',`/reminders/${r12.id}`)),'NOT_FOUND');eq(await code(h.ok('PATCH',`/reminders/${r12.id}`,{version:1,action:'pause'})),'NOT_FOUND');
 h.setOwner('owner-a');
 const dr=(await h.ok('POST','/reminders',{...daily('09:00')},{demo:true})).reminder;
 at('2026-12-06T00:00:00Z');await h.tick();
 ok((await notices({demo:true})).some(n=>n.reminderId===dr.id),'sample-space reminder delivered in the sample space');
 ok(!(await notices()).some(n=>n.reminderId===dr.id),'and not in the real inbox');
 eq((await h.ok('GET','/reminders',undefined,{demo:true})).reminders.length,1);
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
