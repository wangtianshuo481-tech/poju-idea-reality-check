// Batch 9: earlier result versions linked to the selected one (priorArtifacts) are quotable with
// honest identities, the request records exactly which versions were supplied, and the saved
// evidence resolves in the source view and backup restore. Actual HTTP + isolated SQLite +
// synthetic provider only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0,calls=0,next;const contexts=[];
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const hash=t=>createHash('sha256').update(t).digest('hex'),op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const resp=obj=>({status:'completed',usage:{input_tokens:20,output_tokens:30,total_tokens:50},output:[{type:'message',content:[{type:'output_text',text:typeof obj==='string'?obj:JSON.stringify(obj)}]}]});
const blk=(text,kind,quotes=[],sourceIds=[])=>({kind:'paragraph',text,sourceIds,segmentIds:[],grounding:{kind,quotes}});
const h=await createIslandHost({owner:'b13-prior-artifact-quote',caller:async body=>{calls++;contexts.push(JSON.parse(body.input[1].content));return next(body);}});
const req=async(m,p,b,status=200)=>{const r=await h.http(m,p,b),v=await r.json();eq(r.status,status,m+' '+p+' '+JSON.stringify(v.error));return v;};
const marker=(artifactId,rev)=>`请继续处理这份任务成果（成果 ${artifactId}，版本 ${rev}）。`;
try{
 let task=(await req('POST','/temporary-tasks',op({text:'合成任务：申请说明'}))).task;
 const sendRaw=async(text,blocks)=>{next=()=>resp({blocks,nextActions:[]});task=(await req('GET',`/temporary-tasks/${task.id}`)).task;task=(await req('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text}))).task;return task.run;};
 const lastReply=()=>task.messages.filter(m=>m.role==='assistant').at(-1),lastAsk=()=>task.messages.filter(m=>m.role==='user').at(-1);

 // A: AI draft, then edited by the owner (keeps one AI sentence, adds the owner's own words).
 await sendRaw('请写一段申请说明草稿。',[blk('第一行：我独立带领过三个项目。\n第二行：每周可以投入很多时间。','inference')]);
 let A=(await req('POST',`/temporary-tasks/${task.id}/artifacts`,op({messageId:lastReply().id}))).artifact;const aiRevA=A.currentRevisionId;
 const editedA='第一行：我独立带领过三个项目。\n第二行：我还没有决定是否申请，每周最多投入6小时。';
 A=(await req('POST',`/temporary-tasks/${task.id}/artifacts/${A.id}/edit`,op({baseRevisionId:A.currentRevisionId,content:editedA}))).artifact;const revA=A.currentRevisionId,draftA='draft-'+revA;
 // B: made from a reply to a request that used A.
 let run=await sendRaw('请把这份稿子整理成提纲。\n\n'+marker(A.id,revA),[blk('提纲：一、背景；二、时间安排。','inference')]);eq(run.status,'completed',JSON.stringify(run.error));
 ok(!lastAsk().priorArtifactRefs,'A request with no earlier linked versions records none');
 const B=(await req('POST',`/temporary-tasks/${task.id}/artifacts`,op({messageId:lastReply().id}))).artifact,revB=B.currentRevisionId;
 const fromB=async(blocks,ask='请根据提纲给建议。')=>sendRaw(ask+'\n\n'+marker(B.id,revB),blocks);

 // The earlier owner-edited version is supplied with its own id and is quotable as the owner's words.
 run=await fromB([blk('你在早前稿件里写过还没有决定是否申请。','owner_statement',[{sourceId:draftA,text:'我还没有决定是否申请'}],[draftA])]);
 eq(run.status,'completed','Owner sentence in an earlier linked version is quotable: '+JSON.stringify(run.error));
 const sent=contexts.at(-1);eq(sent.temporaryArtifact.priorArtifacts.map(p=>[p.revisionId,p.sourceId,p.editor]),[[revA,draftA,'owner']],'Model is told the earlier version id');
 ok(sent.sourceIds.includes(draftA),'Earlier version joins the allowed sources');ok(!('aiTexts' in sent.temporaryArtifact.priorArtifacts[0]),'Server-only identity data is not sent');
 eq(lastAsk().priorArtifactRefs,[{artifactId:A.id,revisionId:revA,contentHash:hash(editedA)}],'Request records exactly which earlier version was supplied');
 let q=lastReply().replyEvidence.blocks[0].grounding.quotes[0];eq([q.sourceId,q.sourceKind,q.sourceHash],[draftA,'owner',hash(editedA)]);eq(editedA.slice(q.start,q.end),'我还没有决定是否申请');
 const ownerReplyId=lastReply().id;
 let view=await req('GET',`/temporary-tasks/${task.id}/messages/${ownerReplyId}/evidence?generation=1`);
 eq([view.grounding.blocks[0].quotes[0].text,view.grounding.blocks[0].quotes[0].title],['我还没有决定是否申请','早前本人修改的成果'],'Source view resolves the earlier version');
 // A quote cited as "this turn's input" is bound to the earlier version it really came from.
 run=await fromB([blk('你写过每周最多投入6小时。','owner_statement',[{sourceId:null,text:'每周最多投入6小时'}])]);
 eq(run.status,'completed',JSON.stringify(run.error));q=lastReply().replyEvidence.blocks[0].grounding.quotes[0];eq([q.sourceId,q.sourceKind],[draftA,'owner']);
 // An AI sentence the owner merely kept in the earlier version is not the owner's words…
 run=await fromB([blk('你说你独立带领过三个项目。','owner_statement',[{sourceId:draftA,text:'我独立带领过三个项目'}],[draftA])]);
 // Owner decision 2026-11-06 (after live G01): a mislabelled statement is saved as an inference, not refused.
 eq(run.status,'completed',JSON.stringify(run.error));eq(lastReply().replyEvidence.blocks[0].grounding.kind,'inference','Kept AI sentence in an earlier version is saved only as an inference');eq(lastReply().replyEvidence.blocks[0].grounding.quotes,[],'and its quote is not stored (review G1)');
 // …but can be quoted as what that version says.
 run=await fromB([blk('早前稿件写着独立带领三个项目，需要你核实。','inference',[{sourceId:draftA,text:'我独立带领过三个项目'}],[draftA])]);eq(run.status,'completed',JSON.stringify(run.error));eq(lastReply().replyEvidence.blocks[0].grounding.quotes,[],'kept AI sentence not stored as a quote of the owner\'s version (review G1)');
 // The AI version of A was never linked, so it is not quotable here; nor are words in no supplied text.
 run=await fromB([blk('原稿写了每周可以投入很多时间。','inference',[{sourceId:'draft-'+aiRevA,text:'每周可以投入很多时间'}],['draft-'+aiRevA])]);eq(run.status,'failed');eq(run.error.code,'source_out_of_scope','Unlinked versions stay out of scope');
 run=await fromB([blk('你说已经决定申请。','owner_statement',[{sourceId:draftA,text:'我已经决定申请'}],[draftA])]);eq(run.status,'failed');eq(run.error.code,'quote_not_exact');
 const failedAskId=lastAsk().id;ok(lastAsk().priorArtifactRefs,'A failed request still records what was supplied');

 // Backup restores the evidence; the recorded list is what makes it checkable.
 const backup=await req('GET','/export');ok((await verifyIslandBackup(backup)).passed,'Evidence citing an earlier version restores');
 const importErr=async(bad,code,why)=>{const r=await h.http('POST','/import',op({backup:bad}));eq(r.status,400,why);const e=(await r.json()).error;eq(e.code,code,why+': '+e.message);return e.message;};
 const askOf=b=>b.data.temporaryTasks.find(t=>t.id===task.id).messages.find(m=>m.runId===backup.data.temporaryTasks.find(t=>t.id===task.id).messages.find(x=>x.id===ownerReplyId).runId&&m.role==='user');
 let bad=structuredClone(backup);delete askOf(bad).priorArtifactRefs;await importErr(bad,'backup_grounding','Without the recorded list the quote is out of scope');
 // A request without saved quotes is checked on its own: the claimed versions must match what earlier requests linked.
 const failedAsk=b=>b.data.temporaryTasks.find(t=>t.id===task.id).messages.find(m=>m.id===failedAskId);
 bad=structuredClone(backup);const aiA=bad.data.temporaryArtifacts.find(x=>x.id===A.id).revisions.find(r=>r.id===aiRevA);failedAsk(bad).priorArtifactRefs=[{artifactId:A.id,revisionId:aiRevA,contentHash:aiA.contentHash}];
 await importErr(bad,'backup_temporary_artifact_scope','A version no earlier request linked cannot be claimed');
 bad=structuredClone(backup);failedAsk(bad).priorArtifactRefs[0].contentHash=hash('别的文字');await importErr(bad,'backup_temporary_artifact_scope','A changed fingerprint is caught');
 bad=structuredClone(backup);bad.version=22;delete bad.data.guidanceChanges;ok((await importErr(bad,'backup_contract','An older backup version cannot carry the new field')).includes('早前成果引用'),'Rejected by the earlier-version rule itself');
 eq((await req('GET','/export')).data,backup.data,'Rejected imports change nothing');

 // Long report started from B: the earlier version is quotable there too.
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;
 const made=await req('POST',`/temporary-tasks/${task.id}/long-reports`,op({baseVersion:task.version,text:'合成两节报告。\n\n'+marker(B.id,revB),maxCalls:6}));let lr=made.artifact;task=made.task;
 const step=async()=>(await req('POST',`/temporary-tasks/${task.id}/artifacts/${lr.id}/long/step`,op({baseVersion:lr.version}))).artifact;
 next=body=>body.text?.format?.name==='long_report_plan_v1'?resp({sections:[{title:'第1个主题',requirements:'保留尚未决定'},{title:'第2个主题',requirements:'保留尚未决定'}]}):resp({blocks:[blk('本节：仍未决定是否申请。','owner_statement',[{sourceId:draftA,text:'我还没有决定是否申请'}],[draftA])],nextActions:[]});
 lr=await step();lr=await step();eq(lr.longReport.attempts.at(-1).status,'completed','Long-report section quoting an earlier version is accepted: '+JSON.stringify(lr.longReport.attempts.at(-1).error));
 eq(contexts.at(-1).longReport.selectedArtifact.priorArtifacts.map(p=>p.sourceId),[draftA],'Long report is told the earlier version id');
 next=()=>resp({blocks:[blk('本节引用早前稿件。','owner_statement',[{sourceId:draftA,text:'我独立带领过三个项目'}],[draftA])],nextActions:[]});
 lr=await step();eq(lr.longReport.attempts.at(-1).status,'completed','Kept AI sentence in a long report is kept only as an inference '+JSON.stringify(lr.longReport.attempts.at(-1).error));
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite: earlier linked result versions quotable in task continuation and long reports with owner/AI identities; requests record supplied versions; source view and backup restore resolve them; tampered lists rejected. Not real model output.'}));
}finally{h.cleanup();}
