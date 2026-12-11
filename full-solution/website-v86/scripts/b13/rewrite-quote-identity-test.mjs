// Batch 1 regression: selection rewrites on a saved artifact. Quotes in a rewrite are
// checked against honest identities (owner words vs owner-edited draft vs AI draft),
// and multi-line selections can be quoted. Actual HTTP + isolated SQLite + synthetic provider.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';

let checks=0,calls=0,next,lastContext;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const hash=t=>createHash('sha256').update(t).digest('hex'),op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const resp=obj=>({status:'completed',usage:{input_tokens:20,output_tokens:30,total_tokens:50},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(obj)}]}]});
const blk=(text,kind,quotes=[],sourceIds=[])=>({kind:'paragraph',text,sourceIds,segmentIds:[],grounding:{kind,quotes}});
const h=await createIslandHost({owner:'b13-rewrite-synthetic',caller:async body=>{calls++;lastContext=body.input?.[1]?.content;return next(body);}});
const call=async(m,p,b,status=200)=>{const r=await h.http(m,p,b),v=await r.json();eq(r.status,status,JSON.stringify(v.error));return v;};
try{
 let task=(await call('POST','/temporary-tasks',op({text:'合成任务：写一段申请说明'}))).task;
 const aiDraft='第一行：我独立带领过三个项目。\n第二行：每周可以投入很多时间。';
 next=()=>resp({blocks:[blk(aiDraft,'inference')],nextActions:[]});
 task=(await call('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'请写一段草稿。'}))).task;
 eq(task.run.status,'completed');
 const reply=task.messages.filter(m=>m.role==='assistant').at(-1);
 let a=(await call('POST',`/temporary-tasks/${task.id}/artifacts`,op({messageId:reply.id}))).artifact;
 const suggest=async(art,quotes,kind,instruction='更自然',start=0,end)=>{const cur=art.revisions.find(r=>r.id===art.currentRevisionId).content;end??=cur.length;
  next=()=>resp({blocks:[blk('改写后的选段。',kind,quotes)],nextActions:[]});
  const res=await call('POST',`/temporary-tasks/${task.id}/artifacts/${art.id}/suggest`,op({baseRevisionId:art.currentRevisionId,start,end,selectionHash:hash(cur.slice(start,end)),instruction}));
  return res.artifact.suggestions.at(-1);};

 // AI draft text cannot be passed off as the owner's own words (was accepted before).
 let s=await suggest(a,[{sourceId:null,text:'我独立带领过三个项目'}],'owner_statement');
 // Owner decision 2026-11-06 (after live G01): a mislabelled statement is saved as an inference, not refused.
 eq(s.status,'completed','AI draft quoted as owner words: the rewrite is kept, the quote is treated as an inference '+JSON.stringify(s.error));
 const sent=JSON.parse(lastContext);ok(!('quoteInput' in sent)&&!('quoteSources' in sent),'Server-only quote catalog is not sent to the model');
 const bundle=JSON.parse(sent.input);eq(bundle.currentDraftSourceId,'draft-'+a.currentRevisionId,'Model is told which id names the current draft');ok(sent.sourceIds.includes(bundle.currentDraftSourceId),'Draft id is an allowed source id');

 // A multi-line selection quoted as context for a rewrite (inference) no longer fails.
 s=await suggest(a,[{sourceId:null,text:'第一行：我独立带领过三个项目。\n第二行：每周可以投入很多时间。'}],'inference');
 eq(s.status,'completed',JSON.stringify(s.error));eq(s.result,'改写后的选段。');
 s=await suggest(a,[{sourceId:'draft-'+a.currentRevisionId,text:'第一行：我独立带领过三个项目。 第二行'}],'inference');
 eq(s.status,'completed','Explicit draft id with a line-wrapped quote works: '+JSON.stringify(s.error));

 // The owner's own instruction can be quoted as owner words.
 s=await suggest(a,[{sourceId:null,text:'不要写成已经决定'}],'owner_statement','请保持原意，不要写成已经决定');
 eq(s.status,'completed','Owner instruction quoted as owner words: '+JSON.stringify(s.error));

 // After the owner edits the draft, the owner's edited sentence is owner words.
 const edited='第一行：我还没有决定是否申请。\n第二行：每周最多投入6小时。';
 a=(await call('POST',`/temporary-tasks/${task.id}/artifacts/${a.id}/edit`,op({baseRevisionId:a.currentRevisionId,content:edited}))).artifact;
 s=await suggest(a,[{sourceId:'draft-'+a.currentRevisionId,text:'我还没有决定是否申请'}],'owner_statement');
 eq(s.status,'completed','Owner-edited draft quoted as owner words: '+JSON.stringify(s.error));
 s=await suggest(a,[{sourceId:null,text:'第二行：每周最多投入6小时'}],'owner_statement');
 eq(s.status,'completed','Owner-edited sentence cited as input is bound to the owner edit: '+JSON.stringify(s.error));

 // Still rejected: fabricated sentence, quote stitched across two separate owner statements.
 s=await suggest(a,[{sourceId:null,text:'我已经决定申请'}],'owner_statement');eq(s.status,'failed');eq(s.error.code,'quote_not_exact','Fabricated owner words rejected');
 s=await suggest(a,[{sourceId:null,text:'更自然请写一段草稿'}],'owner_statement');eq(s.status,'failed','Quote stitched across separate statements is rejected');
 // The saved artifact text is never changed by a suggestion.
 const latest=(await call('GET',`/temporary-tasks/${task.id}/artifacts`)).items?.find(x=>x.artifact.id===a.id)?.artifact??a;
 eq(latest.revisions.find(r=>r.id===latest.currentRevisionId).content,edited,'Suggestions do not change the saved draft');
 eq(calls,9,'One provider call per action (1 send + 8 suggestions); no automatic resend');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite temporary artifact suggest: honest quote identities for owner words, owner-edited and AI drafts; multi-line selection quotes; fabricated and stitched quotes rejected. Not real model output.'}));
}finally{h.cleanup();}
