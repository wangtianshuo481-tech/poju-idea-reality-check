// Batch 2: weekly shared capacity 240→120 across two goals, owner-decided change sets,
// edge cases, model context, backup v23 and writer23. Actual HTTP + isolated SQLite +
// synthetic provider. Synthetic data only; not a real person's schedule.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0,calls=0;const contexts=[];
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const reply=text=>({status:'completed',usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]});
const h=await createIslandHost({owner:'b14-capacity',caller:async body=>{calls++;contexts.push(JSON.parse(body.input[1].content));return reply('合成回复：只是聊天，不新建待办。');}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10),at=ms=>new Date(Date.now()+ms).toISOString();
const H=3600000,D=86400000;
try{
 const A=(await req('POST','/selves',op({name:'合成论文分身',idea:'合成目标：完成论文第一章'}))).self;
 const B=(await req('POST','/selves',op({name:'合成求职分身',idea:'合成目标：准备两份申请'}))).self;
 const alloc=(s,minutes,extra={})=>({selfId:s.id,lifecycleVersion:s.lifecycleVersion??0,minutes,shareDeadline:false,...extra});
 const week=(allocations,extra={})=>({active:true,windowStart:at(-H),windowEnd:at(6*D),timeZone:'Asia/Tokyo',period:'week',totalMinutes:240,allocations,...extra});
 const save=async(payload,status=200)=>{const cur=(await req('GET','/guidance/time-plan?generation=1')).plan;return req('POST','/guidance/time-plan',op({baseVersion:cur?.version??0,payload}),status);};
 const preview=async(toTotal,order=[],status=200)=>{const cur=(await req('GET','/guidance/time-plan?generation=1')).plan;return req('POST','/guidance/time-plan/capacity-preview',{generation:1,baseVersion:cur?.version??1,toTotal,order},status);};
 const decide=async(toTotal,order,proposalHash,decision,status=200,baseVersion)=>{const cur=(await req('GET','/guidance/time-plan?generation=1')).plan;return req('POST','/guidance/time-plan/capacity-decision',op({baseVersion:baseVersion??cur.version,toTotal,order,proposalHash,decision}),status);};

 // No time information: nothing to adjust, no plan is invented.
 let r=await preview(120,[],404);eq(r.error.code,'time_plan_missing');

 // Contract: the old short window keeps its limits; a week allows up to 7 days.
 r=await save({...week([]),period:undefined,windowEnd:at(3*D)},400);eq(r.error.code,'time_budget','A 3-day window without period=week is still rejected');
 r=await save({...week([]),period:undefined,windowEnd:at(D),totalMinutes:1500},400);eq(r.error.code,'time_budget','A short window still caps at 1440 minutes');
 r=await save({...week([]),windowEnd:at(8*D)},400);eq(r.error.code,'time_budget','A week window longer than 7 days is rejected');

 // Two goals across days share 240 minutes this week; A already spent 30.
 r=await save(week([alloc(A,150,{deadline:day(3),spentMinutes:30}),alloc(B,90)]));
 let plan=r.plan;eq(plan.version,1);eq(plan.revisions[0].payload.period,'week');

 // Free chat with A sees the week budget and creates no to-dos or plan changes.
 const memBefore=(await req('GET','/world')).memories.length;
 const run=async s=>{const live=(await req('GET','/world')).selves.find(x=>x.id===s.id);const r=(await req('POST','/runs',op({selfId:s.id,baseVersion:live.version,kind:'talk',text:'随便聊聊这周的感受。',materialIds:[],capabilityPolicy:'none'}))).run;if(r.status==='ready')await req('POST',`/runs/${r.id}/advance`,op({expectedIndex:0}));return r;};
 let ra=await run(A);eq(ra.status,'ready',JSON.stringify(ra.error));
 const ctxA=contexts.at(-1).timeBudget;eq(ctxA.period,'week');eq(ctxA.totalMinutes,240);eq(ctxA.ownMinutes,150);eq(ctxA.ownSpentMinutes,30);eq(ctxA.reservedOtherMinutes,90);
 eq((await req('GET','/world')).memories.length,memBefore,'Free chat does not create goals or to-dos');
 eq((await req('GET','/guidance/time-plan?generation=1')).plan.version,1,'Chat never changes the plan');

 // Capacity halves to 120. Default order: nearer deadline first.
 const before=JSON.stringify((await req('GET','/guidance/time-plan?generation=1')).plan);
 r=await preview(120);let p=r.proposal;const defaultHash=r.proposalHash;
 eq(JSON.stringify((await req('GET','/guidance/time-plan?generation=1')).plan),before,'Preview writes nothing');
 ok(r.note.includes('没有保存'),'Preview says it is only a proposal');
 eq(p.feasible,true);eq(p.order,[A.id,B.id]);
 const dA=p.decisions.find(d=>d.selfId===A.id),dB=p.decisions.find(d=>d.selfId===B.id);
 eq([dA.action,dA.fromMinutes,dA.toMinutes,dA.spentMinutes],['reduce',150,120,30],'A keeps its spent 30 and gets 90 of the remaining 120');
 eq([dB.action,dB.toMinutes,dB.status],['pause',0,'paused'],'B is paused, not cancelled');
 ok(dB.reason.includes('不顺延到明天'),'Pause is not pushed to tomorrow');
 ok(p.warnings.some(w=>w.code==='deadline_risk'&&w.selfId===A.id&&w.text.includes(day(3))),'Deadline risk is explained and the deadline is unchanged');

 // Owner prefers B first: a different, explainable proposal.
 r=await preview(120,[B.id,A.id]);const altHash=r.proposalHash;p=r.proposal;
 eq(p.decisions.find(d=>d.selfId===B.id).action,'keep');eq(p.decisions.find(d=>d.selfId===A.id).action,'pause');eq(p.decisions.find(d=>d.selfId===A.id).toMinutes,30,'Spent time is never reclaimed');
 // Reject it: recorded, plan untouched.
 r=await decide(120,[B.id,A.id],altHash,'reject');eq(r.change.status,'rejected');eq(r.plan.version,1);eq(r.plan.revisions.length,1);eq(r.plan.changeSets.length,1);eq(r.plan.updatedAt,JSON.parse(before).updatedAt,'Rejection does not touch the saved plan');
 // Adopting with a hash the owner did not see for these inputs is refused.
 r=await decide(120,[],altHash,'adopt',409);eq(r.error.code,'capacity_changed');
 // Adopt the default proposal.
 const adoptOp=op({baseVersion:1,toTotal:120,order:[],proposalHash:defaultHash,decision:'adopt'});
 r=await req('POST','/guidance/time-plan/capacity-decision',adoptOp);plan=r.plan;
 eq(plan.version,2);eq(r.change.resultVersion,2);eq(plan.changeSets.map(c=>c.status),['rejected','adopted']);
 const now2=plan.revisions.at(-1).payload,nA=now2.allocations.find(a=>a.selfId===A.id),nB=now2.allocations.find(a=>a.selfId===B.id);
 eq(now2.totalMinutes,120);eq([nA.minutes,nA.spentMinutes,nA.deadline],[120,30,day(3)],'A reduced, spent and deadline kept');eq([nB.minutes,nB.status],[0,'paused']);
 eq((await req('POST','/guidance/time-plan/capacity-decision',adoptOp)).plan.version,2,'Replaying the same operation does not adopt twice');
 // Stale base version.
 r=await decide(100,[],defaultHash,'adopt',409,1);eq(r.error.code,'time_plan_version');

 // Model context after adoption: B is paused with no new time; A sees the reduced week.
 let rb=await run(B);eq(contexts.at(-1).timeBudget.ownStatus,'paused');eq(contexts.at(-1).timeBudget.ownMinutes,0);
 ra=await run(A);eq(contexts.at(-1).timeBudget.ownMinutes,120);eq(contexts.at(-1).timeBudget.version,2);

 // No solution: new capacity below already-spent time.
 r=await preview(20);eq(r.proposal.feasible,false);ok(r.proposal.warnings.some(x=>x.code==='infeasible'));
 const inf=r.proposalHash;r=await decide(20,[],inf,'adopt',409);eq(r.error.code,'capacity_infeasible');
 r=await decide(20,[],inf,'reject');eq(r.change.status,'rejected','An infeasible proposal can still be declined and recorded');

 // Edge cases through real saves.
 r=await save(week([]));r=await preview(120);eq(r.proposal.decisions,[]);ok(r.proposal.warnings.some(x=>x.code==='no_allocations'),'Zero goals');
 r=await save(week([alloc(A,100)]));r=await preview(60);eq(r.proposal.decisions[0].action,'reduce');eq(r.proposal.decisions[0].toMinutes,60,'Single goal');
 r=await save(week([alloc(A,60)]));r=await preview(0);eq(r.proposal.feasible,true);eq(r.proposal.decisions[0].action,'pause','Zero capacity pauses without cancelling');
 r=await save(week([alloc(A,60,{status:'waiting'}),alloc(B,60)]));r=await preview(90);
 eq(r.proposal.decisions.find(d=>d.selfId===A.id).action,'unchanged','Waiting for others keeps its reservation');eq(r.proposal.decisions.find(d=>d.selfId===B.id).toMinutes,30);
 r=await save(week([alloc(A,60),alloc(B,60)],{totalMinutes:150}));r=await preview(200);ok(r.proposal.decisions.every(d=>d.action==='keep'&&d.toMinutes===60),'Increase does not auto-allocate');ok(r.proposal.warnings.some(x=>x.code==='increase'));
 r=await save(week([alloc(A,60)],{fixedMinutes:160}));r=await preview(180);eq(r.proposal.decisions[0].toMinutes,20,'Fixed commitments are respected');
 r=await save({...week([alloc(A,60)]),timeZone:'America/Los_Angeles'});ra=await run(A);eq(contexts.at(-1).timeBudget.timeZone,'America/Los_Angeles');eq(contexts.at(-1).timeBudget.windowStart,r.plan.revisions.at(-1).payload.windowStart,'Cross-timezone plan keeps absolute instants');
 r=await save({...week([alloc(A,60)]),period:undefined,windowEnd:at(20*H)});r=await preview(1500,[],400);eq(r.error.code,'capacity_limit','Short window cannot exceed 1440 after the fact');
 r=await save({...week([alloc(A,60)]),windowStart:at(-3*H),windowEnd:at(-H),totalMinutes:60});r=await preview(30,[],409);eq(r.error.code,'time_plan_expired','Expired plan is not silently reused');
 r=await save({...week([alloc(A,60)]),active:false});r=await preview(30,[],409);eq(r.error.code,'time_plan_inactive');

 // Backup v23 round trip, tamper and legacy disguise.
 r=await save(week([alloc(A,150,{deadline:day(3),spentMinutes:30}),alloc(B,90)]));
 r=await preview(120);r=await decide(120,[],r.proposalHash,'adopt');
 const backup=await req('GET','/export');eq(backup.version,23);const vr=await verifyIslandBackup(backup);if(!vr.passed)console.error('VERIFY',JSON.stringify(vr).slice(0,1500));ok(vr.passed,'v23 backup with change sets restores');
 const tampered=structuredClone(backup),tp=tampered.data.timePlans[0];tp.changeSets.at(-1).decisions[0].toMinutes=150;
 r=await req('POST','/import',op({backup:tampered}),400);eq(r.error.code,'backup_time_plan_change','Edited change record is not restored');
 const disguised=structuredClone(backup);disguised.version=22;r=await req('POST','/import',op({backup:disguised}),400);eq(r.error.code,'backup_contract','Weekly fields cannot pass as a v22 backup');

 // Old writer cannot write the new database.
 assert.throws(()=>h.sql.prepare("UPDATE island_owners SET contract_version=22,writer_proof='studio-v22:'||last_op||':'||revision||':'||generation WHERE owner=?").run(h.owner),/capacity_writer_incompatible/);checks++;
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite: week plan 240→120 for two goals with spent time and deadline, owner-ordered proposals, reject/adopt/replay/stale/hash, infeasible, zero goals/single/zero capacity/waiting/increase/fixed/timezone/expired/inactive/no plan, model context, free chat creates no to-dos, backup v23 tamper/legacy, writer23 guard. Not a real user schedule or calendar sync.'}));
}finally{h.cleanup();}
