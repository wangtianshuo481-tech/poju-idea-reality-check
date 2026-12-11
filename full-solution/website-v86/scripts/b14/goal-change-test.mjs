// Batch 2: goal change sets. New owner information → owner chooses keep/revise/merge/
// replace/pause/cancel per goal of one self → deterministic preview → adopt or reject.
// Actual HTTP + isolated SQLite + synthetic provider; synthetic goals only.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0,calls=0;const contexts=[];
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const reply=text=>({status:'completed',usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]});
const h=await createIslandHost({owner:'b14-goal-change',caller:async body=>{calls++;contexts.push(JSON.parse(body.input[1].content));return reply('合成回复：只是聊天，不新建或修改目标。');}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const world=()=>req('GET','/world');
try{
 const S=(await req('POST','/selves',op({name:'合成升学分身',idea:'合成目标：申请研究生'}))).self;
 const T=(await req('POST','/selves',op({name:'合成工作分身',idea:'合成目标：工作安排'}))).self;
 const talk=async(self,text)=>{const live=(await world()).selves.find(x=>x.id===self.id);const run=(await req('POST','/runs',op({selfId:self.id,baseVersion:live.version,kind:'talk',text,materialIds:[],capabilityPolicy:'none'}))).run;if(run.status==='ready')await req('POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));const w=await world();return {run,user:w.events.find(e=>e.runId===run.id&&e.type==='user'),speech:w.events.find(e=>e.runId===run.id&&e.type==='speech')};};
 const goal=async(self,source,text,guidance)=>{const kind=guidance.state==='unknown'?'hypothesis':guidance.state==='considering'?'consideration':guidance.role==='observation'?'fact':guidance.role==='goal'?'preference':'consideration';return (await req('POST','/memories',op({selfId:self.id,sourceEventId:source.id,text,subject:guidance.state==='unknown'?'unknown':'self',kind,guidance}))).memory;};
 const mem=async id=>(await world()).memories.find(x=>x.id===id);

 // Existing goals from the owner's own words.
 const first=await talk(S,'我在考虑申请人机交互硕士，希望明年三月前完成作品集；每周学Python三小时。');
 let G1=await goal(S,first.user,'考虑申请人机交互硕士，作品集明年三月前完成',{role:'goal',state:'considering',deadline:'2027-03-31'});
 let G2=await goal(S,first.user,'每周学Python三小时',{role:'next_step',state:'confirmed'});
 let G3=await goal(S,first.user,'考虑申请奖学金',{role:'goal',state:'considering'});
 let G4=await goal(S,first.user,'作品集需要两个项目',{role:'observation',state:'confirmed'});
 const tFirst=await talk(T,'我的工作每周有固定加班。');const TG=await goal(T,tFirst.user,'每周固定加班',{role:'temporary',state:'confirmed',expiresAt:new Date(Date.now()+30*86400000).toISOString()});
 await talk(S,'帮我看看这周怎么安排。');// a reply that relied on these goals
 eq((await req('GET',`/guidance/changes?generation=1&selfId=${S.id}`)).changes,[],'Chat alone creates no change sets');
 // Shared time gives S an allocation, so stopping goals should mention it.
 await req('POST','/guidance/time-plan',op({baseVersion:0,payload:{active:true,windowStart:new Date(Date.now()-3600000).toISOString(),windowEnd:new Date(Date.now()+6*86400000).toISOString(),timeZone:'Asia/Tokyo',period:'week',totalMinutes:300,allocations:[{selfId:S.id,lifecycleVersion:S.lifecycleVersion??0,minutes:180,shareDeadline:false}]}}));

 // New information from the owner.
 const news=await talk(S,'公司给了我海外调岗机会，今年可能先不申请了，作品集先放一放，奖学金也不考虑了。');
 const items=[
  {memoryId:G1.id,baseVersion:G1.version,action:'revise',reason:'调岗后申请时间不确定',text:'是否申请人机交互硕士推迟到明年再决定',guidance:{role:'goal',state:'considering'}},
  {memoryId:G2.id,baseVersion:G2.version,action:'pause',reason:'作品集先放一放'},
  {memoryId:G3.id,baseVersion:G3.version,action:'cancel',reason:'本人说奖学金也不考虑了'},
  {memoryId:G4.id,baseVersion:G4.version,action:'keep',reason:'作品集要求本身没有变'}];
 const body={generation:1,selfId:S.id,triggerEventId:news.user.id,items};
 const before=JSON.stringify((await world()).memories);
 let r=await req('POST','/guidance/changes/preview',body);const pv=r.preview,hash=r.proposalHash;
 eq(JSON.stringify((await world()).memories),before,'Preview writes nothing');ok(r.note.includes('没有保存'));
 eq(pv.before.map(b=>b.memoryId),[G1.id,G2.id,G3.id,G4.id]);
 const after=id=>pv.after.find(a=>a.memoryId===id);
 eq(after(G1.id).text,'是否申请人机交互硕士推迟到明年再决定');eq(after(G1.id).guidance.deadline,undefined);eq(after(G2.id).guidance.state,'paused');eq(after(G3.id).active,false);eq(after(G4.id).version,G4.version,'Kept goal unchanged');
 ok(pv.warnings.some(w=>w.code==='deadline_changed'&&w.memoryId===G1.id&&w.text.includes('2027-03-31')),'Deadline change is surfaced as the owner\'s explicit edit');
 ok(pv.warnings.some(w=>w.code==='time_plan_allocation'&&w.text.includes('180')),'Shared time allocation is not changed automatically');
 ok(pv.affectedReplies>=1&&pv.warnings.some(w=>w.code==='affected_replies'),'Earlier replies relying on these goals are counted');

 // Reject: recorded, nothing changes.
 r=await req('POST','/guidance/changes',op({...body,proposalHash:hash,decision:'reject'}));eq(r.goalChange.status,'rejected');eq(r.memories,[]);eq(JSON.stringify((await world()).memories),before,'Rejection changes no goal');
 // A stale or different proposal cannot be adopted.
 r=await req('POST','/guidance/changes',op({...body,items:items.slice(0,2),proposalHash:hash,decision:'adopt'}),409);eq(r.error.code,'goal_change_changed');
 // Adopt exactly what was previewed.
 const adoptOp=op({...body,proposalHash:hash,decision:'adopt'});r=await req('POST','/guidance/changes',adoptOp);
 eq(r.goalChange.status,'adopted');eq(r.memories.length,3,'Three goals changed, one kept');
 const g1=await mem(G1.id),g2=await mem(G2.id),g3=await mem(G3.id),g4=await mem(G4.id);
 eq([g1.version,g1.text,g1.guidance.deadline,g1.guidance.state],[2,'是否申请人机交互硕士推迟到明年再决定',undefined,'considering']);
 eq(g1.guidanceHistory.at(-1).text,'考虑申请人机交互硕士，作品集明年三月前完成','Original wording stays in history');
 eq([g2.guidance.state,g2.active],['paused',true]);eq([g3.active,g3.version],[false,2],'Cancelled goal is withdrawn, record kept');eq(g4.version,1);
 eq((await req('POST','/guidance/changes',adoptOp)).goalChange.id,r.goalChange.id,'Replaying the same operation does not apply twice');eq((await mem(G1.id)).version,2);
 const listed=(await req('GET',`/guidance/changes?generation=1&selfId=${S.id}`)).changes;eq(listed.map(c=>c.status).sort(),['adopted','rejected']);
 const w1=await world();ok(w1.events.some(e=>e.selfId===S.id&&e.type==='memory'&&e.text.includes('按新情况调整了3项')),'A visible note records the adoption');
 eq((await req('GET','/guidance/time-plan?generation=1')).plan.revisions.at(-1).payload.allocations[0].minutes,180,'Shared time unchanged');
 // Next chat no longer supplies the paused or cancelled goals.
 await talk(S,'继续聊。');const ids=contexts.at(-1).memories.map(m=>m.id);ok(ids.includes(G1.id)&&ids.includes(G4.id)&&!ids.includes(G2.id)&&!ids.includes(G3.id),'Paused/cancelled goals are not supplied');

 // Merge and replace.
 const second=await talk(S,'我想先做两个小项目。');
 let M1=await goal(S,second.user,'做一个小项目',{role:'next_step',state:'considering'}),M2=await goal(S,second.user,'再做一个小项目',{role:'next_step',state:'considering'}),R1=await goal(S,second.user,'报名线下课程',{role:'next_step',state:'considering'});
 const news2=await talk(S,'两个小项目合成一个就好；线下课改成看网课。');
 const b2={generation:1,selfId:S.id,triggerEventId:news2.user.id,items:[{memoryId:M2.id,baseVersion:M2.version,action:'merge',mergeInto:M1.id,reason:'本人说合成一个',text:'做一个合并的小项目'},{memoryId:R1.id,baseVersion:R1.version,action:'replace',reason:'改为网课',text:'看网课学交互设计',guidance:{role:'next_step',state:'confirmed'}}]};
 r=await req('POST','/guidance/changes/preview',b2);ok(r.preview.after.some(a=>a.created&&a.memoryId==='new-1'),'Replacement is previewed with a placeholder');ok(r.preview.warnings.some(w=>w.code==='confirmed_by_owner'),'Confirmation is labelled as the owner\'s, not external fact');
 r=await req('POST','/guidance/changes',op({...b2,proposalHash:r.proposalHash,decision:'adopt'}));
 const created=r.goalChange.createdMemoryIds;eq(created.length,1);const nm=await mem(created[0]);eq([nm.text,nm.sourceEventId,nm.guidance.state,nm.selfId],['看网课学交互设计',news2.user.id,'confirmed',S.id]);
 eq((await mem(M2.id)).active,false);eq((await mem(M1.id)).text,'做一个合并的小项目');eq((await mem(R1.id)).active,false);

 // Keep-only records a judgement without writes.
 const news3=await talk(S,'其实没什么变化。');const k=(await mem(G4.id));
 r=await req('POST','/guidance/changes/preview',{generation:1,selfId:S.id,triggerEventId:news3.user.id,items:[{memoryId:k.id,baseVersion:k.version,action:'keep',reason:'没有变化'}]});ok(r.preview.warnings.some(w=>w.code==='no_change'));
 r=await req('POST','/guidance/changes',op({generation:1,selfId:S.id,triggerEventId:news3.user.id,items:[{memoryId:k.id,baseVersion:k.version,action:'keep',reason:'没有变化'}],proposalHash:r.proposalHash,decision:'adopt'}));eq(r.memories,[]);eq((await mem(G4.id)).version,k.version);

 // Counterexamples.
 const g1now=await mem(G1.id),item=(x={})=>({memoryId:g1now.id,baseVersion:g1now.version,action:'pause',reason:'测试',...x});
 const bad=async(extra,code,status)=>{const v=await req('POST','/guidance/changes/preview',{generation:1,selfId:S.id,triggerEventId:news3.user.id,items:[item()],...extra},status);eq(v.error.code,code);};
 await bad({triggerEventId:news3.speech.id},'goal_change_trigger',409);// AI reply is not the owner's new information
 await bad({triggerEventId:tFirst.user.id},'goal_change_trigger',409);// another self's words
 await bad({items:[item({memoryId:TG.id,baseVersion:TG.version})]},'goal_change_scope',409);// another self's goal
 await bad({items:[item(),item({action:'keep'})]},'goal_change_duplicate',400);
 await bad({items:[item({baseVersion:1})]},'goal_change_version',409);
 await bad({items:[item({memoryId:G3.id,baseVersion:2,action:'cancel'})]},'goal_change_inactive',409);
 await bad({items:[item({action:'revise'})]},'goal_change_input',400);// revise without any change
 await bad({items:[item({action:'merge',mergeInto:G3.id})]},'goal_change_inactive',409);// merge into withdrawn goal

 // Backup v23: records restore; edited records and legacy disguise are rejected.
 const backup=await req('GET','/export');eq(backup.version,23);eq(backup.data.guidanceChanges.length,4);
 ok((await verifyIslandBackup(backup)).passed,'Goal change records restore with their goals');
 const edited=structuredClone(backup);edited.data.guidanceChanges.find(c=>c.status==='adopted'&&c.items.length===4).after[0].text='被改过的结果';
 r=await req('POST','/import',op({backup:edited}),400);eq(r.error.code,'backup_goal_change');
 const disguised=structuredClone(backup);disguised.version=22;r=await req('POST','/import',op({backup:disguised}),400);eq(r.error.code,'backup_contract');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite: owner new information → per-goal keep/revise/merge/replace/pause/cancel preview (deadline, confirmation, shared-time and affected-reply notes) → reject/stale/adopt/replay; history kept, paused/cancelled goals no longer supplied; trigger/scope/version/duplicate/inactive counterexamples; backup v23 restore, tamper and legacy disguise. Owner-composed; no AI proposal and no real user data.'}));
}finally{h.cleanup();}
