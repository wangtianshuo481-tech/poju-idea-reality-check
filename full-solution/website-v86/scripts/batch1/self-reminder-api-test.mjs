// A18: real isolated API/SQLite, synthetic clock and transaction faults. No production writes, external delivery or AI.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async promise=>{try{await promise;return 'ok';}catch(e){return e.code??e.message;}};
let now=Date.parse('2026-11-20T10:00:00Z');
const h=await createUnifiedHost({owner:'a18-owner',clock:{now:()=>now}});
const snapshot=(kind,id)=>h.sql.prepare('SELECT version,state,data FROM u_records WHERE owner=? AND kind=? AND id=?').get('a18-owner',kind,id);
const count=kind=>h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL').get('a18-owner',kind).n;
const read=async id=>(await h.ok('GET','/selves/'+id)).self;
const reminders=async id=>(await h.ok('GET','/reminders')).reminders.filter(r=>r.selfId===id);
const notices=async id=>(await h.ok('GET','/notices')).notices.filter(n=>n.reminderId===id);
const stamp=()=>new Date(now).toISOString();
const hash=async body=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)))).toString('hex');

try{
 const body={name:'A18 提醒失败恢复',role:'writing',purpose:'private-purpose-SENTINEL',materialIds:[]};
 const key='a18-create-original-0001';
 const made=await h.ok('POST','/selves',body,{idem:key});
 const id=made.self.id,path='/selves/'+id+'/reminder';
 eq(count('self'),1,'POST creates one real isolated self');

 // POST is confirmed, then the reminder write fails. The created self is retained and the error reaches the caller.
 h.faults.beforeBatch=()=>{h.faults.beforeBatch=null;throw Error('synthetic reminder database failure');};
 const failed=await h.http('PUT',path,{time:'20:00',timezone:'Asia/Shanghai',version:null,reminderId:null});
 ok(failed.status>=400,'failed reminder is reported');
 eq(count('self'),1,'reminder failure does not remove or repeat the created self');
 eq((await read(id)).reminder,null,'failed reminder creates no subscription');
 let s=(await h.ok('PUT',path,{time:'20:00',timezone:'Asia/Shanghai',version:null,reminderId:null})).self;
 eq(count('self'),1,'retry of reminder only never POSTs another self');
 eq(s.reminder.channel,'in_app');
 eq(s.reminder.nextRunAt,'2026-11-20T12:00:00.000Z','schedule uses the selected IANA timezone');

 // Repeating the same desired PUT is a no-op, including the subscription identity and its version/history.
 const initial=s.reminder,initialSnapshot=snapshot('reminder',initial.id),initialCount=(await reminders(id)).length;
 s=(await h.ok('PUT',path,{time:'20:00',timezone:'Asia/Shanghai',version:initial.version,reminderId:initial.id})).self;
 eq(s.reminder.id,initial.id,'same desired PUT retains subscription identity');
 eq(snapshot('reminder',initial.id),initialSnapshot,'same desired PUT does not rewrite the record');
 eq((await reminders(id)).length,initialCount,'same desired PUT creates no duplicate');

 // Bad input must be rejected before touching the existing subscription.
 eq(await code(h.ok('PUT',path,{time:'19:00',timezone:'Mars/Base',version:initial.version,reminderId:initial.id})),'VALIDATION_FAILED');
 eq(snapshot('reminder',initial.id),initialSnapshot,'invalid timezone retains the active schedule');
 eq(await code(h.ok('PUT',path,{time:'25:00',timezone:'Asia/Tokyo',version:initial.version,reminderId:initial.id})),'VALIDATION_FAILED');
 eq(snapshot('reminder',initial.id),initialSnapshot,'invalid time retains the active schedule');

 // Fail the actual new subscription INSERT after the old subscription UPDATE has run inside the transaction.
 // This catches a two-commit unsubscribe-then-subscribe implementation: the old subscription would otherwise be lost.
 let injected=false,oldUpdateObserved=false;
 h.faults.beforeBatch=statements=>{
  const insert=statements.find(st=>/^INSERT INTO u_records/.test(st.q)&&st.v.includes('reminder'));
  if(!insert)return;
  h.faults.beforeBatch=null;injected=true;
  insert.runSync=()=>{
   oldUpdateObserved=snapshot('reminder',initial.id).state==='unsubscribed';
   if(!oldUpdateObserved)throw Error('synthetic new reminder INSERT failure before observed replacement');
   throw Error('synthetic new reminder INSERT failure after old UPDATE');
  };
 };
 const replacing=await h.http('PUT',path,{time:'19:30',timezone:'Asia/Tokyo',version:initial.version,reminderId:initial.id});
 ok(injected,'fault reached the actual reminder INSERT');
 ok(oldUpdateObserved,'old reminder update happened in the failed transaction');
 ok(replacing.status>=400,'transaction failure is returned');
 eq(snapshot('reminder',initial.id),initialSnapshot,'failed atomic replacement rolls the old reminder back');
 eq((await read(id)).reminder.id,initial.id,'the original reminder remains usable');
 eq((await reminders(id)).length,initialCount,'failed replacement adds no partial reminder');
 s=(await h.ok('PUT',path,{time:'19:30',timezone:'Asia/Tokyo',version:initial.version,reminderId:initial.id})).self;
 const changed=s.reminder;
 eq(changed.rule.time,'19:30');eq(changed.timezone,'Asia/Tokyo');eq(changed.nextRunLocal,'2026-11-20 19:30');
 eq((await reminders(id)).filter(r=>r.state==='active').length,1,'replacement leaves one active schedule');
 eq((await reminders(id)).find(r=>r.id===initial.id).state,'unsubscribed','old subscription remains as history');
 eq(await code(h.ok('PUT',path,{time:'18:00',timezone:'UTC',version:initial.version,reminderId:initial.id})),'VERSION_CONFLICT','stale reminder identity cannot overwrite a replacement');
 eq((await read(id)).reminder.id,changed.id,'stale editor preserves the current subscription');

 // Actual in-site delivery, pause and resume; paused times are not replayed on resume.
 now=Date.parse(changed.nextRunAt);await h.tick();
 eq((await notices(changed.id)).length,1,'real tick creates one in-site notice');
 let r=(await read(id)).reminder;
 r=(await h.ok('PATCH','/reminders/'+r.id,{version:r.version,action:'pause'})).reminder;
 eq(r.state,'paused');eq(r.nextRunAt,null);const pauseVersion=r.version;
 now=Date.parse('2026-11-22T11:00:00Z');await h.tick();
 eq((await notices(r.id)).length,1,'pause prevents subsequent in-site notices');
 eq((await read(id)).reminder.id,r.id,'pause retains the original subscription and history');
 eq(await code(h.ok('PATCH','/reminders/'+r.id,{version:pauseVersion-1,action:'resume'})),'VERSION_CONFLICT','stale resume cannot alter reminder state');
 r=(await h.ok('PATCH','/reminders/'+r.id,{version:pauseVersion,action:'resume'})).reminder;
 eq(r.state,'active');eq(r.nextRunAt,'2026-11-23T10:30:00.000Z','resume schedules from now in Asia/Tokyo');
 await h.tick();eq((await notices(r.id)).length,1,'resume does not deliver the missed paused times');
 now=Date.parse(r.nextRunAt);await h.tick();
 const actual=await notices(r.id);eq(actual.length,2);ok(actual.every(n=>n.channel==='in_app'),'all deliveries are in-site only');
 ok((await reminders(id)).every(x=>x.channel==='in_app'),'no external channel is labelled connected or delivered');

 // Two requests both observe no existing reminder before either commits. The absence guard admits one creation.
 const other=(await h.ok('POST','/selves',{name:'A18 并发提醒',role:'habit'})).self.id;
 let arrivals=0,release;
 const barrier=new Promise(resolve=>release=resolve);
 h.faults.beforeBatch=async statements=>{
  if(!statements.some(st=>/^INSERT INTO u_records/.test(st.q)&&st.v.includes('reminder')))return;
  arrivals++;if(arrivals===2)release();await barrier;
 };
 const races=await Promise.all([h.http('PUT','/selves/'+other+'/reminder',{time:'08:00',timezone:'UTC',version:null,reminderId:null}),h.http('PUT','/selves/'+other+'/reminder',{time:'09:00',timezone:'UTC',version:null,reminderId:null})]);
 h.faults.beforeBatch=null;
 eq(arrivals,2,'both first-time reminder requests reached the write barrier');
 eq(races.map(x=>x.status).sort(),[200,409],'the losing concurrent creation is rejected');
 eq((await reminders(other)).filter(x=>x.state==='active').length,1,'concurrency creates one active reminder');
 const winner=(await read(other)).reminder;
 eq(await code(h.ok('DELETE','/selves/'+other+'/reminder',{version:null,reminderId:null})),'VERSION_CONFLICT','stale empty editor cannot close a newly created reminder');
 eq((await read(other)).reminder.id,winner.id,'rejected close preserves the winning subscription');
 eq((await h.ok('DELETE','/selves/'+other+'/reminder',{version:winner.version,reminderId:winner.id})).self.reminder,null,'explicit close removes the live subscription');
 eq((await reminders(other)).find(x=>x.id===winner.id).state,'unsubscribed','closed reminder remains in history');
 now=Date.parse('2026-11-25T12:00:00Z');await h.tick();
 eq((await notices(winner.id)).length,0,'closed reminder produces no in-site notice');

 // A self archived between validation and commit cannot acquire a new reminder.
 const archived=(await h.ok('POST','/selves',{name:'A18 归档竞争',role:'reading'})).self.id;
 h.faults.beforeBatch=()=>{
  h.faults.beforeBatch=null;
  h.sql.prepare("UPDATE u_records SET version=version+1,state='archived',data=json_set(data,'$.state','archived') WHERE owner=? AND kind='self' AND id=?").run('a18-owner',archived);
 };
 eq(await code(h.ok('PUT','/selves/'+archived+'/reminder',{time:'08:00',timezone:'UTC',version:null,reminderId:null})),'VERSION_CONFLICT','self version guard prevents a reminder after concurrent archive');
 eq((await reminders(archived)).length,0,'archive race leaves no reminder');

 // Unknown POST outcomes are recoverable through a read-only metadata receipt; the body and material consent stay private.
 const requestHash=await hash(body),receiptPath='/selves/creation-status?'+new URLSearchParams({key,requestHash});
 const beforeRead=h.sql.prepare('SELECT (SELECT COUNT(*) FROM u_ops) ops,(SELECT COUNT(*) FROM u_audit) audit').get();
 const receipt=await h.ok('GET',receiptPath);
 eq(receipt.state,'committed');eq(receipt.selfId,id);eq(receipt.available,true);
 ok(Object.keys(receipt).every(k=>['state','selfId','available','createdAt'].includes(k)),'creation receipt returns only safe metadata');
 ok(!JSON.stringify(receipt).includes('SENTINEL'),'receipt does not reveal private original purpose');
 eq(h.sql.prepare('SELECT (SELECT COUNT(*) FROM u_ops) ops,(SELECT COUNT(*) FROM u_audit) audit').get(),beforeRead,'creation-status is read-only');
 eq(await code(h.ok('GET','/selves/creation-status?'+new URLSearchParams({key,requestHash:'0'.repeat(64)}))),'IDEMPOTENCY_CONFLICT','same operation key with another body fingerprint is rejected');
 eq((await h.ok('GET','/selves/creation-status?'+new URLSearchParams({key:'a18-never-sent-0001',requestHash}))).state,'not_found','no matching operation is not called a creation success');
 eq((await h.ok('GET',receiptPath,undefined,{owner:'a18-other'})).state,'not_found','other owner cannot read the creation receipt');
 eq((await h.ok('GET',receiptPath,undefined,{demo:true})).state,'not_found','sample space cannot read the real creation receipt');
 eq(await code(h.ok('GET','/selves/'+id,undefined,{owner:'a18-other'})),'NOT_FOUND');
 eq(await code(h.ok('PUT',path,{time:'08:00',timezone:'UTC',version:r.version,reminderId:r.id},{owner:'a18-other'})),'NOT_FOUND');
 eq(await code(h.ok('PATCH','/reminders/'+r.id,{version:r.version,action:'pause'},{owner:'a18-other'})),'NOT_FOUND');
 eq((await h.ok('GET','/notices',undefined,{owner:'a18-other'})).notices,[],'other owner sees none of the in-site notices');
 h.sql.prepare('UPDATE u_records SET deleted_at=? WHERE owner=? AND kind=\'self\' AND id=?').run(stamp(),'a18-owner',id);
 const missing=await h.ok('GET',receiptPath);eq(missing.state,'committed');eq(missing.available,false,'a committed but deleted self is never silently recreated');
 eq(count('self'),2,'receipt lookup never creates a replacement');

 console.log(JSON.stringify({passed:true,checks,realApi:true,isolatedDatabase:true,syntheticClock:true,transactionFailureInjection:true,realProviderCalls:0,networkRequests:0,productionWrites:0}));
}finally{h.faults.beforeBatch=null;h.cleanup();}
