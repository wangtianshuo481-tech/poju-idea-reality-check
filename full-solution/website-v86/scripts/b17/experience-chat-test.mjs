import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

// Batch 3 extension: an experience from task A, checked and adopted in ONE avatar conversation (Self + topic).
// Evidence must come from the owner's words in that conversation or that Self's materials; only adoption supplies it;
// preflight and send agree; retry never swaps experiences; other conversations, Selves and tasks stay untouched; backups keep the bounds.
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const id=()=>crypto.randomUUID(),op=x=>({generation:1,operationId:id(),...x}),hash=x=>createHash('sha256').update(x).digest('hex');
const seen=[];let calls=0;
const answer=t=>({status:'completed',usage:{input_tokens:5,output_tokens:5,total_tokens:10},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]});
const caller=async body=>{calls++;seen.push(body);return answer('合成分身回复第'+calls+'次。');};
const h=await createIslandHost({owner:'b17-experience-chat',caller});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const code=async(method,path,body,status,expected)=>{const v=await req(method,path,body,status);eq(v.error.code,expected,path+' -> '+expected);return v;};
const ctxOf=b=>JSON.parse(b.input[1].content),lastContext=()=>ctxOf(seen.at(-1)),lastPrompt=()=>seen.at(-1).input[0].content;
const all=()=>req('GET','/experiences?generation=1');
const world=()=>req('GET','/world?topics=1');
const quote=(text,part)=>{const start=text.indexOf(part);assert.ok(start>=0,'quote present: '+part);return{start,end:start+part.length,quoteHash:hash(part)};};
const fields={title:'第一次联系老师先说明来意',context:'给不认识的老师写第一封邮件。',approach:'第一段写清自己是谁、为什么找这位老师。',interpretation:'对方一开始就看得懂来意。',helped:'当天收到回复。',failed:'',limits:'只来自一次经历。',conditions:[{id:'c1',kind:'required',text:'对方是第一次联系的老师'},{id:'c2',kind:'counter',text:'对方明确拒绝过我'}],unknowns:[],counterexamples:[]};
async function talk(selfId,text,topic,extra={}){const s=(await world()).selves.find(x=>x.id===selfId);return(await req('POST','/runs',op({selfId,baseVersion:s.version,kind:'talk',text,materialIds:[],capabilityPolicy:'none',...(topic?{topicId:topic.id,topicEpoch:topic.epoch}:{}),...extra}))).run;}
const advance=run=>req('POST','/runs/'+run.id+'/advance',op({expectedIndex:0}));
const userEvent=async text=>(await world()).events.filter(e=>e.type==='user'&&e.text===text).at(-1);

try{
 // ---- A: a temporary task with a result, feedback, and an active experience E
 let A=(await req('POST','/temporary-tasks',op({text:'帮我写第一次联系王老师的邮件。'}))).task;A=(await req('POST',`/temporary-tasks/${A.id}/send`,op({baseVersion:A.version,text:'帮我写第一次联系王老师的邮件。'}))).task;
 const art=(await req('POST',`/temporary-tasks/${A.id}/artifacts`,op({messageId:A.messages.find(m=>m.role==='assistant').id}))).artifact;
 const fb=(await req('POST','/experiences/feedback',op({taskId:A.id,artifactId:art.id,revisionId:art.currentRevisionId,text:'按这版发了，王老师当天回复。',origin:'owner_report',outcome:'helped'}))).feedback;
 let E=(await req('POST','/experiences',op({feedbackIds:[fb.id],fields}))).experience;E=(await req('POST',`/experiences/${E.id}/status`,op({baseVersion:1,baseStatus:'candidate',status:'active',reason:''}))).experience;

 // ---- B: one avatar, one topic conversation; plus its legacy conversation and another avatar
 const S=(await req('POST','/selves',op({name:'合成求学分身',idea:'合成测试用途，不是真人资料'}))).self,O=(await req('POST','/selves',op({name:'另一个合成分身',idea:'合成'}))).self;
 const T=(await req('POST',`/selves/${S.id}/topics`,op({title:'联系李老师'}))).topic,OT=(await req('POST',`/selves/${O.id}/topics`,op({title:'别的分身'}))).topic;
 const said='我要第一次给李老师写信，她从没拒绝过我。';
 await advance(await talk(S.id,said,T));ok(!lastContext().experiences,'Nothing is supplied before any check');
 await advance(await talk(S.id,'旧对话里我说：我是第一次联系张老师。'));
 const mine=await userEvent(said),legacyMine=await userEvent('旧对话里我说：我是第一次联系张老师。');
 const reply=(await world()).events.find(e=>e.type==='speech'&&e.topicId===T.id);
 const mat=(await req('POST','/materials',op({selfId:S.id,title:'备忘',text:'李老师今年刚来系里，我们没有往来。',attitude:'reference',notes:''}))).material;
 const otherMat=(await req('POST','/materials',op({selfId:O.id,title:'别人的资料',text:'李老师拒绝过我一次。',attitude:'reference',notes:''}))).material;
 const scope={selfId:S.id,topicId:T.id};
 const ev=(kind,src,text,part)=>({kind,sourceId:src,...quote(text,part)});
 const good=[{conditionId:'c1',verdict:'met',evidence:ev('message',mine.id,said,'第一次给李老师写信')},{conditionId:'c2',verdict:'not_met',evidence:ev('material',mat.id,mat.text,'我们没有往来')}];
 const check=(chat,judgements,extra={})=>op({chat,experienceVersion:E.version,judgements,...extra});

 // Evidence and scope boundaries
 await code('POST',`/experiences/${E.id}/check`,check(scope,[{...good[0],evidence:ev('message',reply.id,reply.text,reply.text.slice(0,6))},good[1]]),409,'experience_evidence');
 await code('POST',`/experiences/${E.id}/check`,check(scope,[{...good[0],evidence:ev('message',legacyMine.id,legacyMine.text,'第一次联系张老师')},good[1]]),409,'experience_evidence');
 await code('POST',`/experiences/${E.id}/check`,check(scope,[good[0],{...good[1],evidence:ev('material',otherMat.id,otherMat.text,'拒绝过我')}]),409,'experience_evidence');
 await code('POST',`/experiences/${E.id}/check`,check({selfId:S.id,topicId:OT.id},good),404,'experience_chat');
 await code('POST',`/experiences/${E.id}/check`,check(scope,good,{taskId:A.id}),400,'experience_input');
 eq((await all()).applications.length,0,'Refused checks save nothing');

 // Pending first (unknown), then applicable with quotes from this conversation and this Self's material
 let app=(await req('POST',`/experiences/${E.id}/check`,check(scope,[good[0],{conditionId:'c2',verdict:'unknown'}]))).application;
 eq([app.chat,app.taskId],[scope,undefined],'The application belongs to this conversation, not to a task');
 eq((await all()).applications[0].state,'pending');
 await code('POST',`/experiences/${E.id}/check`,check(scope,good),409,'experience_changed');
 app=(await req('POST',`/experiences/${E.id}/check`,check(scope,good,{applicationVersion:app.version}))).application;
 eq((await all()).applications[0].state,'applicable');
 await advance(await talk(S.id,'先别用，帮我想想开头。',T));ok(!lastContext().experiences,'Applicable is not adopted: still not supplied');

 // Adopt with a target paragraph in a kept draft of this Self
 const draft=(await req('POST',`/selves/${S.id}/manuscripts`,op({title:'给李老师的信',eventId:reply.id,designation:'kept'}))).manuscript,dr=draft.revisions.at(-1),dtext=reply.text;
 const target={artifactId:draft.id,revisionId:dr.id,start:0,end:4,selectionHash:hash(dtext.slice(0,4))};
 await code('POST',`/experience-applications/${app.id}/decide`,op({baseVersion:app.version,decision:'adopted',reason:'情况一样',target:{...target,selectionHash:hash('别的')}}),409,'experience_target');
 const oReply=(await advance(await talk(O.id,'另一个分身的话',OT)),(await world()).events.find(e=>e.type==='speech'&&e.selfId===O.id));
 const oDraft=(await req('POST',`/selves/${O.id}/manuscripts`,op({title:'别人的稿',eventId:oReply.id,designation:'kept'}))).manuscript;
 await code('POST',`/experience-applications/${app.id}/decide`,op({baseVersion:app.version,decision:'adopted',reason:'情况一样',target:{...target,artifactId:oDraft.id,revisionId:oDraft.revisions[0].id,selectionHash:hash(oReply.text.slice(0,4))}}),409,'experience_target');
 app=(await req('POST',`/experience-applications/${app.id}/decide`,op({baseVersion:app.version,decision:'adopted',reason:'情况一样',target}))).application;
 eq((await all()).applications[0].state,'adopted');

 // Supplied in this conversation only; preflight and send see the same context
 const body={selfId:S.id,baseVersion:(await world()).selves.find(x=>x.id===S.id).version,kind:'talk',text:'按我采用的经验改开头。',materialIds:[],capabilityPolicy:'none',topicId:T.id,topicEpoch:T.epoch};
 const pre=(await req('POST','/runs/preflight',{generation:1,...body})).preflight;
 eq(pre.experiences,[{experienceId:E.id,version:1,title:fields.title}],'The pre-send check names the adopted experience it will include');
 const run=(await req('POST','/runs',op({...body,expectedContextHash:pre.contextHash}))).run;await advance(run);
 eq(lastContext().experiences.map(x=>[x.experienceId,x.version]),[[E.id,1]],'Adopted experience is supplied, with its version');
 ok(lastContext().experiences[0].approach===fields.approach&&!JSON.stringify(lastContext()).includes('按这版发了'),'Only the experience itself: not A\'s feedback or chat');
 ok(lastPrompt().includes('这段分身对话里逐条核对条件'),'Chat-specific boundary prompt');
 const sent=await userEvent('按我采用的经验改开头。');eq(sent.experienceRefs,[{experienceId:E.id,experienceVersion:1,applicationId:app.id,checkNumber:2}],'Owner message records which version was used');
 await advance(await talk(S.id,'旧对话：再写一版。'));ok(!lastContext().experiences,'Not supplied in the other conversation of the same avatar');
 await advance(await talk(O.id,'另一个分身：再写一版。',OT));ok(!lastContext().experiences,'Not supplied to another avatar');
 let B=(await req('POST','/temporary-tasks',op({text:'另一项任务。'}))).task;B=(await req('POST',`/temporary-tasks/${B.id}/send`,op({baseVersion:B.version,text:'另一项任务。'}))).task;ok(!lastContext().experiences,'Not supplied to a temporary task');
 {const a=(await all()).applications[0];ok(a.influence.replies.length===1&&a.influence.artifacts.some(x=>x.artifactId===draft.id&&x.via==='target'),'One-hop influence: the reply to that message and the target draft');}

 // Retry keeps exactly the same experiences, or refuses
 h.setCaller(async()=>{calls++;throw new Error('合成运输失败');});
 const failed=await talk(S.id,'这次会失败。',T);eq(failed.status,'failed');
 h.setCaller(caller);
 const okRetry=(await req('POST','/runs/'+failed.id+'/retry',op({}))).run;eq(okRetry.status,'ready');eq(lastContext().experiences.length,1,'Retry re-supplies the same adopted experience');await advance(okRetry);
 h.setCaller(async()=>{calls++;throw new Error('合成运输失败');});
 const failed2=await talk(S.id,'这次也会失败。',T);eq(failed2.status,'failed');h.setCaller(caller);
 app=(await all()).applications[0];
 // Revision after the failure: the original message referred to v1, so a retry must not silently use v2 or drop it.
 E=(await req('POST',`/experiences/${E.id}/revise`,op({baseVersion:E.version,fields:{...fields,limits:'只来自一次经历；不保证。'},reason:'收窄'}))).experience;
 const before=calls;await code('POST','/runs/'+failed2.id+'/retry',op({}),409,'experience_retry_changed');eq(calls,before,'Refused retry calls no model');
 eq((await all()).applications[0].state,'needs_recheck');
 await advance(await talk(S.id,'新版之后再发一条。',T));ok(!lastContext().experiences,'A new version is not supplied until re-checked');

 // Withdrawal: not supplied, repair is offered and recorded
 E=(await req('POST',`/experiences/${E.id}/status`,op({baseVersion:E.version,baseStatus:'active',status:'withdrawn',reason:'只是运气'}))).experience;
 app=(await all()).applications[0];eq(app.state,'withdrawn');
 await code('POST',`/experiences/${E.id}/check`,check(scope,good,{applicationVersion:app.version,experienceVersion:E.version}),409,'experience_not_active');
 app=(await req('POST',`/experience-applications/${app.id}/repair`,op({baseVersion:app.version,repair:'kept',reason:''}))).application;eq(app.repairs.at(-1).action,'kept');
 await advance(await talk(S.id,'撤回之后。',T));ok(!lastContext().experiences,'Withdrawn: never supplied again');

 // ---- Backup round trip and tampering
 const backup=await req('GET','/export');ok(backup.data.events.some(e=>e.experienceRefs)&&backup.data.experienceApplications.some(a=>a.chat),'Export carries chat applications and message refs');
 ok((await verifyIslandBackup(backup)).passed,'Backup with chat applications verifies and restores identically');
 const tamper=async(change,expected)=>{const b=structuredClone(backup);change(b);const v=await req('POST','/import',op({backup:b}),400);eq(v.error.code,expected,'tamper -> '+expected+' got '+v.error.code+': '+v.error.message);};
 await tamper(b=>{b.version=22;delete b.data.guidanceChanges;delete b.data.experienceFeedback;delete b.data.experiences;delete b.data.experienceApplications;for(const t of b.data.temporaryTasks??[])for(const m of t.messages)delete m.experienceRefs;},'backup_contract');
 await tamper(b=>{b.data.events.find(e=>e.experienceRefs).topicId=undefined;},'backup_experience');
 await tamper(b=>{b.data.events.find(e=>e.experienceRefs).experienceRefs[0].checkNumber=9;},'backup_experience');
 await tamper(b=>{b.data.experienceApplications.find(a=>a.chat).chat.selfId=O.id;},'backup_experience');
 await tamper(b=>{const a=b.data.experienceApplications.find(a=>a.chat);a.taskId=B.id;},'invalid_input');
 await tamper(b=>{b.data.experienceApplications.find(a=>a.chat).decisions.find(d=>d.target).target.selectionHash=hash('x');},'backup_experience');

 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Batch 3 extension: conditional experience checked/adopted in one avatar conversation (Self+topic); evidence from that conversation or Self materials; supplied only after adoption; preflight=send; retry never swaps experiences; isolation from other conversations/avatars/tasks; one-hop influence; backup bounds; isolated SQLite and synthetic provider'}));
}finally{h.cleanup();}
