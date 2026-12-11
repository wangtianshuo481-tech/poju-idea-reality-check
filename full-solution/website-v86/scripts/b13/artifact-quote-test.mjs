// Batch 1 (P10): text the model is actually given — the selected result version, earlier owner
// requests and long-report goals — can be quoted, with honest identities, and the saved evidence
// still resolves in the source view and in backup restore. Actual HTTP + isolated SQLite +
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
const h=await createIslandHost({owner:'b13-artifact-quote',caller:async body=>{calls++;contexts.push(JSON.parse(body.input[1].content));return next(body);}});
const req=async(m,p,b,status=200)=>{const r=await h.http(m,p,b),v=await r.json();eq(r.status,status,m+' '+p+' '+JSON.stringify(v.error));return v;};
try{
 let task=(await req('POST','/temporary-tasks',op({text:'合成任务：申请说明'}))).task;
 const firstAsk='请写一段申请说明草稿，我还在考虑方向。';
 next=()=>resp({blocks:[blk('第一行：我独立带领过三个项目。\n第二行：每周可以投入很多时间。','inference')],nextActions:[]});
 task=(await req('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:firstAsk}))).task;
 const reply=task.messages.filter(m=>m.role==='assistant').at(-1);
 let a=(await req('POST',`/temporary-tasks/${task.id}/artifacts`,op({messageId:reply.id}))).artifact;const aiRevision=a.currentRevisionId;
 const edited='第一行：我独立带领过三个项目。\n第二行：我还没有决定是否申请，每周最多投入6小时。';
 a=(await req('POST',`/temporary-tasks/${task.id}/artifacts/${a.id}/edit`,op({baseRevisionId:a.currentRevisionId,content:edited}))).artifact;
 const draftId='draft-'+a.currentRevisionId,marker=rev=>`请继续处理这份任务成果（成果 ${a.id}，版本 ${rev}）。`;
 const send=async(blocks,rev=a.currentRevisionId,ask='请根据这份稿子给我建议。')=>{next=()=>resp({blocks,nextActions:[]});task=(await req('GET',`/temporary-tasks/${task.id}`)).task;task=(await req('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:ask+'\n\n'+marker(rev)}))).task;return task.run;};
 const lastEvidence=()=>task.messages.filter(m=>m.role==='assistant').at(-1);

 // The model is told which id names the selected version; the server catalog is not serialized.
 let run=await send([blk('你写过还没有决定是否申请。','owner_statement',[{sourceId:draftId,text:'我还没有决定是否申请'}],[draftId])]);
 eq(run.status,'completed','Owner-written sentence in the selected version is quotable: '+JSON.stringify(run.error));
 const sent=contexts.at(-1);eq(sent.temporaryArtifact.sourceId,draftId);ok(sent.sourceIds.includes(draftId));ok(!('quoteSources' in sent),'Server-only catalog is not sent');
 let q=lastEvidence().replyEvidence.blocks[0].grounding.quotes[0];eq([q.sourceId,q.sourceKind],[draftId,'owner']);eq(q.sourceHash,hash(edited));eq(edited.slice(q.start,q.end),'我还没有决定是否申请');
 // Source view resolves the saved quote to the exact version text.
 let view=await req('GET',`/temporary-tasks/${task.id}/messages/${lastEvidence().id}/evidence?generation=1`);
 eq(view.grounding.blocks[0].quotes[0].text,'我还没有决定是否申请');eq(view.grounding.blocks[0].quotes[0].title,'本人修改的成果');
 // A quote cited as "this turn's input" is bound to the version it really came from.
 run=await send([blk('你写过每周最多投入6小时。','owner_statement',[{sourceId:null,text:'每周最多投入6小时'}])]);
 eq(run.status,'completed',JSON.stringify(run.error));q=lastEvidence().replyEvidence.blocks[0].grounding.quotes[0];eq([q.sourceId,q.sourceKind],[draftId,'owner']);
 // An AI sentence the owner merely kept is not the owner's words…
 run=await send([blk('你说你独立带领过三个项目。','owner_statement',[{sourceId:draftId,text:'我独立带领过三个项目'}],[draftId])]);
 // Owner decision 2026-11-06 (after live G01): a mislabelled statement is saved as an inference, not refused.
 eq(run.status,'completed',JSON.stringify(run.error));eq(lastEvidence().replyEvidence.blocks[0].grounding.kind,'inference','Kept AI sentence is not recorded as the owner\'s words: saved as an inference');eq(lastEvidence().replyEvidence.blocks[0].grounding.quotes,[],'and its quote is not stored, so it never shows as the owner\'s expression (review G1)');
 // …but it can be quoted as what the draft says (inference).
 run=await send([blk('稿件里写着独立带领三个项目，这点需要你核实。','inference',[{sourceId:draftId,text:'我独立带领过三个项目'}],[draftId])]);
 eq(run.status,'completed',JSON.stringify(run.error));eq(lastEvidence().replyEvidence.blocks[0].grounding,{kind:'inference',quotes:[]},'An inference may mention it, but the kept AI sentence is not stored as a quote of the owner\'s version (review G1)');
 // An earlier owner request is quotable as owner words with its own message id.
 const firstMsg=task.messages.find(m=>m.role==='user'&&m.text===firstAsk);
 run=await send([blk('你最初说还在考虑方向。','owner_statement',[{sourceId:firstMsg.id,text:'我还在考虑方向'}],[firstMsg.id])]);
 eq(run.status,'completed',JSON.stringify(run.error));
 // Selecting the unedited AI version: its text is AI text.
 run=await send([blk('你写过每周可以投入很多时间。','owner_statement',[{sourceId:'draft-'+aiRevision,text:'每周可以投入很多时间'}],['draft-'+aiRevision])],aiRevision);
 eq(run.status,'completed',JSON.stringify(run.error));eq(lastEvidence().replyEvidence.blocks[0].grounding.kind,'inference','AI draft is not owner text: saved as an inference');eq(lastEvidence().replyEvidence.blocks[0].grounding.quotes[0].sourceKind,'ai');
 run=await send([blk('原稿写了每周可以投入很多时间，需要核实。','inference',[{sourceId:'draft-'+aiRevision,text:'每周可以投入很多时间'}],['draft-'+aiRevision])],aiRevision);
 eq(run.status,'completed',JSON.stringify(run.error));q=lastEvidence().replyEvidence.blocks[0].grounding.quotes[0];eq(q.sourceKind,'ai');
 view=await req('GET',`/temporary-tasks/${task.id}/messages/${lastEvidence().id}/evidence?generation=1`);eq(view.grounding.blocks[0].quotes[0].title,'AI成果稿');
 // Still rejected: words not in any supplied text.
 run=await send([blk('你说已经决定申请。','owner_statement',[{sourceId:draftId,text:'我已经决定申请'}],[draftId])]);eq(run.status,'failed');eq(run.error.code,'quote_not_exact');

 // Backup restores evidence that points at result versions; tampering a version is caught.
 const backup=await req('GET','/export');ok((await verifyIslandBackup(backup)).passed,'Evidence citing result versions restores');
 const bad=structuredClone(backup),art=bad.data.temporaryArtifacts.find(x=>x.id===a.id),r=art.revisions.find(x=>x.id===a.currentRevisionId);r.content=r.content.replace('6小时','8小时');r.contentHash=hash(r.content);
 const imported=await h.http('POST','/import',op({backup:bad}));eq(imported.status,400);eq((await imported.json()).error.code,'backup_grounding','A changed version no longer matches saved quotes');

 // Long report: the goal and the current draft are quotable with honest identities.
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;
 const made=await req('POST',`/temporary-tasks/${task.id}/long-reports`,op({baseVersion:task.version,text:'合成两节报告，我还没有决定是否申请。',maxCalls:6}));let lr=made.artifact;task=made.task;
 const step=async()=>(await req('POST',`/temporary-tasks/${task.id}/artifacts/${lr.id}/long/step`,op({baseVersion:lr.version}))).artifact;
 next=body=>body.text?.format?.name==='long_report_plan_v1'?resp({sections:[{title:'第1个主题',requirements:'保留尚未决定'},{title:'第2个主题',requirements:'保留尚未决定'}]}):resp({blocks:[blk('本节：仍在考虑，尚未决定。','owner_statement',[{sourceId:null,text:'我还没有决定是否申请'}])],nextActions:[]});
 lr=await step();lr=await step();eq(lr.longReport.attempts.at(-1).status,'completed','Section quoting the owner\'s goal is accepted: '+JSON.stringify(lr.longReport.attempts.at(-1).error));
 const sectionCtx=contexts.at(-1);ok(sectionCtx.longReport.currentDraftSourceId.startsWith('draft-'),'Model is told the current draft id');
 next=body=>{const id=JSON.parse(body.input[1].content).longReport.currentDraftSourceId;return resp({blocks:[blk('本节引用提纲。','owner_statement',[{sourceId:id,text:'第1个主题'}],[id])],nextActions:[]});};
 lr=await step();eq(lr.longReport.attempts.at(-1).status,'completed','System outline is not the owner\'s words: the section is kept as an inference '+JSON.stringify(lr.longReport.attempts.at(-1).error));
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite: selected result version and earlier owner requests quotable in task continuation with owner/AI identities (kept AI sentences not owner words), source view and backup restore resolve them; long-report goal and draft quotable with honest identities. Not real model output.'}));
}finally{h.cleanup();}
