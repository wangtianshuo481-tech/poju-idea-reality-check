import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

// Batch 3: A result -> owner feedback -> conditional experience E -> different task B (applicable / pending / excluded)
// -> adoption actually supplied to the model -> revision / withdrawal / repair / outcome; backups keep the same boundaries.
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const id=()=>crypto.randomUUID(),op=x=>({generation:1,operationId:id(),...x}),hash=x=>createHash('sha256').update(x).digest('hex');
const seen=[];let calls=0;
const answer=t=>({status:'completed',usage:{input_tokens:5,output_tokens:5,total_tokens:10},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]});
const h=await createIslandHost({owner:'b17-experience',caller:async body=>{calls++;seen.push(body);return answer('合成回复第'+calls+'次：按你的条件整理。');}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const code=async(method,path,body,status,expected)=>{const v=await req(method,path,body,status);eq(v.error.code,expected,path+' -> '+expected);return v;};
const lastContext=()=>JSON.parse(seen.at(-1).input[1].content);
async function newTask(text){let t=(await req('POST','/temporary-tasks',op({text}))).task;t=(await req('POST',`/temporary-tasks/${t.id}/send`,op({baseVersion:t.version,text}))).task;return t;}
const send=async(t,text)=>(await req('POST',`/temporary-tasks/${t.id}/send`,op({baseVersion:t.version,text}))).task;
const all=async()=>req('GET','/experiences?generation=1');
const appOf=async(expId,taskId)=>(await all()).applications.find(a=>a.experienceId===expId&&a.taskId===taskId);
const quote=(text,part)=>{const start=text.indexOf(part);assert.ok(start>=0,'quote present: '+part);return{start,end:start+part.length,quoteHash:hash(part)};};
const fields=(over={})=>({title:'第一次联系老师先说明来意',context:'给不认识的研究室老师写第一封邮件。',approach:'第一段写清自己是谁、为什么找这位老师，再提一个具体问题。',interpretation:'老师回复快，可能因为一开始就看得懂来意。',helped:'当天收到回复。',failed:'',limits:'只来自一次经历；不保证别的老师也会回复。',conditions:[{id:'c1',kind:'required',text:'对方是第一次联系、还不认识我的老师'},{id:'c2',kind:'counter',text:'对方已经明确拒绝过我'}],unknowns:['不知道和邮件长度有没有关系'],counterexamples:[],...over});

try{
 // ---- A: a result, an owner edit, and feedback on that exact version
 let A=await newTask('帮我写一封第一次联系王老师的邮件，我还没决定要不要附成绩单。');
 const aReply=A.messages.find(m=>m.role==='assistant');let art=(await req('POST',`/temporary-tasks/${A.id}/artifacts`,op({messageId:aReply.id}))).artifact;
 art=(await req('POST',`/temporary-tasks/${A.id}/artifacts/${art.id}/edit`,op({baseRevisionId:art.currentRevisionId,content:'王老师您好：我是……（本人改过的终稿）'}))).artifact;
 const rev=art.revisions.at(-1);
 const fbBody={taskId:A.id,artifactId:art.id,revisionId:rev.id,text:'我按这版发了，王老师当天回复，约了下周面谈。',origin:'owner_report',outcome:'helped',occurredOn:'2026-11-01'};
 let fb=(await req('POST','/experiences/feedback',op(fbBody))).feedback;eq(fb.contentHash,rev.contentHash,'Feedback is bound to the exact result version');
 const other=await newTask('另一项任务：整理实验记录。');
 await code('POST','/experiences/feedback',op({...fbBody,taskId:other.id}),409,'experience_feedback_scope');
 await code('POST','/experiences/feedback',op({...fbBody,revisionId:id()}),409,'experience_feedback_scope');
 await code('POST','/experiences/feedback',op({...fbBody,origin:'ai_suggestion'}),400,'experience_input');
 fb=(await req('POST',`/experiences/feedback/${fb.id}/correct`,op({baseVersion:1,text:'更正：王老师第二天才回复，约了下周面谈。',origin:'owner_report',outcome:'helped'}))).feedback;
 eq([fb.version,fb.versions.length],[2,2],'A correction is a new version of the same report');
 eq((await all()).feedback.length,1,'A correction does not create a second independent sample');
 await code('POST',`/experiences/feedback/${fb.id}/correct`,op({baseVersion:1,text:'过期的更正',origin:'owner_report',outcome:'helped'}),409,'experience_changed');

 // ---- E: owner-written conditional experience; candidate first, never applied automatically
 await code('POST','/experiences',op({feedbackIds:[fb.id],fields:fields({conditions:[{id:'c1',kind:'counter',text:'只有反条件'}]})}),400,'experience_input');
 let E=(await req('POST','/experiences',op({feedbackIds:[fb.id],fields:fields()}))).experience;
 eq([E.status,E.sourceTaskId,E.revisions[0].basis[0].feedbackVersion,E.revisions[0].simulated],['candidate',A.id,2,false],'Experience starts as an owner candidate bound to the corrected feedback');
 let B=await newTask('我要第一次给李老师发邮件，问能不能参加组会。');
 const bUser=()=>B.messages.find(m=>m.role==='user');
 const ev=(m,part,kind='message')=>({kind,sourceId:m.id,...quote(m.text,part)});
 const judge=(c1,c2)=>({taskId:B.id,experienceVersion:E.version,judgements:[c1,c2]});
 const metC1={conditionId:'c1',verdict:'met',evidence:ev(bUser(),'第一次给李老师发邮件')},unknownC2={conditionId:'c2',verdict:'unknown'};
 await code('POST',`/experiences/${E.id}/check`,op(judge(metC1,unknownC2)),409,'experience_not_active');
 const setStatus=async(e,status,reason='',expect=200)=>{const v=await req('POST',`/experiences/${e.id}/status`,op({baseVersion:e.version,baseStatus:e.status,status,reason}),expect);return expect===200?v.experience:v;};
 E=await setStatus(E,'active','本人确认可以在条件满足时复用');
 eq((await req('GET',`/temporary-tasks/${B.id}`)).task.messages.every(m=>!m.experienceRefs),true,'Activating an experience does not apply it anywhere by itself');
 await code('POST',`/experiences/${E.id}/check`,op({...judge(metC1,unknownC2),taskId:A.id}),409,'experience_same_task');

 // ---- B: per-condition check with B's own evidence
 await code('POST',`/experiences/${E.id}/check`,op(judge({conditionId:'c1',verdict:'met'},unknownC2)),400,'experience_input');
 const bAnswer=B.messages.find(m=>m.role==='assistant');
 await code('POST',`/experiences/${E.id}/check`,op(judge({conditionId:'c1',verdict:'met',evidence:{kind:'message',sourceId:bAnswer.id,...quote(bAnswer.text,'合成回复')}},unknownC2)),409,'experience_evidence');
 await code('POST',`/experiences/${E.id}/check`,op(judge({conditionId:'c1',verdict:'met',evidence:{...metC1.evidence,quoteHash:hash('别的话')}},unknownC2)),409,'experience_evidence');
 await code('POST',`/experiences/${E.id}/check`,op({taskId:B.id,experienceVersion:E.version,judgements:[metC1]}),400,'experience_input');
 let app=(await req('POST',`/experiences/${E.id}/check`,op(judge(metC1,unknownC2)))).application;
 eq(app.checks[0].result,'pending','An unknown condition leaves the experience pending');
 eq((await appOf(E.id,B.id)).state,'pending');
 await code('POST',`/experience-applications/${app.id}/decide`,op({baseVersion:app.version,decision:'adopted',reason:'想用'}),409,'experience_not_applicable');
 B=await send(B,'补充：李老师之前没有拒绝过我，我们从来没联系过。');
 const notRejected=B.messages.filter(m=>m.role==='user').at(-1);
 app=(await req('POST',`/experiences/${E.id}/check`,op({...judge(metC1,{conditionId:'c2',verdict:'not_met',evidence:ev(notRejected,'李老师之前没有拒绝过我')}),applicationVersion:app.version}))).application;
 eq(app.checks.at(-1).result,'applicable','All conditions satisfied with B evidence');
 await code('POST',`/experiences/${E.id}/check`,op({...judge(metC1,unknownC2),applicationVersion:1}),409,'experience_changed');
 eq((await req('GET',`/temporary-tasks/${B.id}`)).task.messages.every(m=>!m.experienceRefs),true,'Applicable is not yet adopted: nothing supplied');
 const before=calls;B=await send(B,'先帮我列一下邮件要点。');eq(lastContext().experiences,undefined,'Not adopted -> not supplied to the model');ok(calls===before+1);
 app=(await req('POST',`/experience-applications/${app.id}/decide`,op({baseVersion:app.version,decision:'adopted',reason:'情况相同：第一次联系、对方没拒绝过。'}))).application;
 eq((await appOf(E.id,B.id)).state,'adopted');
 B=await send(B,'按这个思路写第一段。');
 const ctx=lastContext();eq(ctx.experiences.length,1,'Adopted experience is actually supplied');eq(ctx.experiences[0].version,E.version);
 ok(seen.at(-1).input[0].content.includes('experiences是本人从另一项任务'),'Prompt explains the boundary of a conditional experience');
 const raw=JSON.stringify(seen.at(-1));ok(!raw.includes('我按这版发了')&&!raw.includes('更正：王老师')&&!raw.includes('帮我写一封第一次联系王老师'),'A\'s chat and feedback text are not shared with B');
 const refMsg=B.messages.filter(m=>m.role==='user').at(-1);eq(refMsg.experienceRefs,[{experienceId:E.id,experienceVersion:1,applicationId:app.id,checkNumber:2}],'The owner message records the supplied experience version');
 const bReply=B.messages.at(-1);const bArt=(await req('POST',`/temporary-tasks/${B.id}/artifacts`,op({messageId:bReply.id}))).artifact;
 const infl=(await appOf(E.id,B.id)).influence;eq(infl.replies,[bReply.id]);eq(infl.artifacts.map(a=>a.artifactId),[bArt.id],'One-hop influence: the reply and the result made from it');

 // ---- C: a counter-condition hits -> excluded, never supplied
 let Ct=await newTask('我想再给张老师发邮件，他上周已经明确拒绝过我。');
 const cUser=Ct.messages.find(m=>m.role==='user');
 let capp=(await req('POST',`/experiences/${E.id}/check`,op({taskId:Ct.id,experienceVersion:E.version,judgements:[{conditionId:'c1',verdict:'unknown'},{conditionId:'c2',verdict:'met',evidence:{kind:'message',sourceId:cUser.id,...quote(cUser.text,'他上周已经明确拒绝过我')}}]}))).application;
 eq(capp.checks[0].result,'excluded','A matched counter-condition excludes, even with other conditions unknown');
 await code('POST',`/experience-applications/${capp.id}/decide`,op({baseVersion:capp.version,decision:'adopted',reason:'还是想用'}),409,'experience_not_applicable');
 Ct=await send(Ct,'帮我想想怎么回复。');eq(lastContext().experiences,undefined,'Excluded -> not supplied');

 // ---- New feedback narrows E: old checks stop counting, exclusions stay
 E=(await req('POST',`/experiences/${E.id}/revise`,op({baseVersion:E.version,fields:fields({limits:'只来自一次经历；老师很忙时不一定有效。',counterexamples:['同学按同样写法联系另一位老师，一周没回复']}),reason:'同学的反例让我收窄了说法'}))).experience;
 eq(E.version,2);eq((await appOf(E.id,B.id)).state,'needs_recheck','After a revision B must re-check before it is supplied again');
 eq((await appOf(E.id,Ct.id)).state,'excluded','An exclusion is not cancelled by an upgrade');
 B=await send(B,'再改一下第二段。');eq(lastContext().experiences,undefined,'Needs re-check -> not supplied');
 let a2=await appOf(E.id,B.id);
 a2=(await req('POST',`/experience-applications/${a2.id}/repair`,op({baseVersion:a2.version,repair:'kept',reason:'之前那段回复按当时的情况写，保留历史。'}))).application;
 eq(a2.repairs.at(-1).action,'kept','Keeping history is a valid repair; nothing is forced to change');
 a2=(await req('POST',`/experiences/${E.id}/check`,op({taskId:B.id,experienceVersion:2,applicationVersion:a2.version,judgements:[metC1,{conditionId:'c2',verdict:'not_met',evidence:ev(notRejected,'李老师之前没有拒绝过我')}]}))).application;
 eq(a2.repairs.at(-1).action,'rechecked');eq((await appOf(E.id,B.id)).state,'applicable','Re-check needs a fresh adoption decision');
 a2=(await req('POST',`/experience-applications/${a2.id}/decide`,op({baseVersion:a2.version,decision:'no_change',reason:'新版适用，但现在的稿子不需要改。'}))).application;
 eq((await appOf(E.id,B.id)).state,'no_change');B=await send(B,'好的。');eq(lastContext().experiences,undefined,'No change -> not supplied');
 await code('POST',`/experience-applications/${a2.id}/decide`,op({baseVersion:a2.version,decision:'adopted',reason:'x',target:{artifactId:bArt.id,revisionId:bArt.currentRevisionId,start:0,end:3,selectionHash:hash('别的')}}),409,'experience_target');
 const bText=bArt.revisions.at(-1).content;a2=(await req('POST',`/experience-applications/${a2.id}/decide`,op({baseVersion:a2.version,decision:'adopted',reason:'决定还是按新版写第一段。',target:{artifactId:bArt.id,revisionId:bArt.currentRevisionId,start:0,end:Math.min(8,bText.length),selectionHash:hash(bText.slice(0,Math.min(8,bText.length)))}}))).application;
 eq((await appOf(E.id,B.id)).state,'adopted');
 a2=(await req('POST',`/experience-applications/${a2.id}/outcome`,op({baseVersion:a2.version,verdict:'wrong_transfer',text:'李老师其实更喜欢简短的邮件，这次用错了。'}))).application;
 eq(a2.outcomes.at(-1).verdict,'wrong_transfer','A wrong transfer is recorded as such, not as success');
 await code('POST',`/experience-applications/${capp.id}/outcome`,op({baseVersion:capp.version,verdict:'helped',text:'没用过'}),409,'experience_not_adopted');

 // ---- Withdrawal is final and stops supply
 await setStatus(E,'withdrawn','',400);
 E=await setStatus(E,'withdrawn','发现只是运气好，不再复用。');
 eq((await appOf(E.id,B.id)).state,'withdrawn');B=await send(B,'继续。');eq(lastContext().experiences,undefined,'Withdrawn -> never supplied');
 await code('POST',`/experiences/${E.id}/status`,op({baseVersion:E.version,baseStatus:'withdrawn',status:'active',reason:'想恢复'}),409,'experience_status');
 await code('POST',`/experiences/${E.id}/revise`,op({baseVersion:E.version,fields:fields(),reason:'想改回来'}),409,'experience_withdrawn');
 const a3=await appOf(E.id,B.id);eq((await req('POST',`/experience-applications/${a3.id}/repair`,op({baseVersion:a3.version,repair:'excluded',reason:'经验已撤回，本任务不再参考。'}))).application.decisions.at(-1).decision,'excluded');

 // ---- Simulation stays labelled; adoption limit never silently drops
 const simFb=(await req('POST','/experiences/feedback',op({...fbBody,text:'设想：如果附上成绩单，老师可能更快回复。',origin:'simulation',outcome:'unknown'}))).feedback;
 let S=(await req('POST','/experiences',op({feedbackIds:[simFb.id],fields:fields({title:'附成绩单（设想）'})}))).experience;eq(S.revisions[0].simulated,true,'Simulated feedback is labelled');
 S=await setStatus(S,'active','只作设想参考');
 let D=await newTask('第一次给赵老师写信，他之前没拒绝过我。');const dUser=D.messages.find(m=>m.role==='user');
 const dJudge=e=>({taskId:D.id,experienceVersion:e.version,judgements:[{conditionId:'c1',verdict:'met',evidence:{kind:'message',sourceId:dUser.id,...quote(dUser.text,'第一次给赵老师写信')}},{conditionId:'c2',verdict:'not_met',evidence:{kind:'message',sourceId:dUser.id,...quote(dUser.text,'他之前没拒绝过我')}}]});
 const many=[S];for(let i=0;i<3;i++){const fbi=(await req('POST','/experiences/feedback',op({...fbBody,text:'第'+i+'次反馈'}))).feedback;many.push(await setStatus((await req('POST','/experiences',op({feedbackIds:[fbi.id],fields:fields({title:'经验'+i})}))).experience,'active','ok'));}
 const dApps=[];for(const e of many){const a=(await req('POST',`/experiences/${e.id}/check`,op(dJudge(e)))).application;dApps.push(a);}
 for(const a of dApps.slice(0,3))await req('POST',`/experience-applications/${a.id}/decide`,op({baseVersion:a.version,decision:'adopted',reason:'条件都满足'}));
 await code('POST',`/experience-applications/${dApps[3].id}/decide`,op({baseVersion:dApps[3].version,decision:'adopted',reason:'第四条'}),409,'experience_adopted_limit');
 D=await send(D,'帮我起草。');const dctx=lastContext();eq(dctx.experiences.length,3,'Exactly the adopted three are supplied');ok(dctx.experiences.some(x=>x.basis.includes('模拟')),'Simulated basis is stated to the model');

 // ---- Backup: round trip keeps boundaries; tampering and downgrade are refused
 const backup=await req('GET','/export');ok(backup.data.experiences.length===5&&backup.data.experienceApplications.length>=6&&backup.data.experienceFeedback.length===5);
 ok((await verifyIslandBackup(backup)).passed,'Backup with experiences verifies and restores identically');
 const restored=(await req('GET','/export')).data.experiences.find(x=>x.id===E.id);eq(restored.status,'withdrawn');
 const tamper=async(change,expected)=>{const b=structuredClone(backup);change(b);const v=await req('POST','/import',op({backup:b}),400);if(process.env.B17_DEBUG&&v.error.code!==expected)(await import('node:fs')).writeFileSync(process.env.B17_DEBUG,JSON.stringify(b));eq(v.error.code,expected,'tamper -> '+expected+' got '+v.error.code+': '+v.error.message);};
 await tamper(b=>{b.version=22;delete b.data.guidanceChanges;},'backup_contract');
 await tamper(b=>{b.data.experienceApplications.find(a=>a.checks.at(-1).result==='excluded').checks.at(-1).result='applicable';},'backup_experience');
 await tamper(b=>{const a=b.data.experienceApplications[0];a.taskId=b.data.experiences.find(e=>e.id===a.experienceId).sourceTaskId;},'backup_experience');
 await tamper(b=>{const e=b.data.experiences.find(x=>x.id===E.id);e.status='active';e.statusHistory.push({status:'active',reason:'复活',at:new Date().toISOString()});},'invalid_input'/* refused by the record contract itself: withdrawal is final */);
 await tamper(b=>{b.data.experiences.find(x=>x.id===S.id).revisions[0].simulated=false;},'backup_experience');
 await tamper(b=>{b.data.temporaryTasks.find(t=>t.id===B.id).messages.find(m=>m.experienceRefs).experienceRefs[0].checkNumber=9;},'backup_experience');
 await tamper(b=>{b.data.experienceFeedback[0].contentHash='0'.repeat(64);},'backup_experience');
 const plain=structuredClone(backup);for(const k of ['experienceFeedback','experiences','experienceApplications'])delete plain.data[k];for(const t of plain.data.temporaryTasks)for(const m of t.messages)delete m.experienceRefs;
 ok((await verifyIslandBackup(plain)).passed,'A backup without experiences still restores (keys are optional when empty)');
 await req('GET','/experiences?generation=2',undefined,409);

 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Batch 3 conditional experience loop: feedback on exact A version, owner-written E, per-condition B/C checks with B evidence, adoption actually supplied, revision/withdrawal/repair/outcome, adoption cap, simulation label, backup boundaries; isolated SQLite and synthetic provider'}));
}finally{h.cleanup();}
