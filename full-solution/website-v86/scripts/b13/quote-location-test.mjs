// Batch 1 regression: first-attempt citation failures caused by layout-only quote
// differences. Actual HTTP handlers + isolated SQLite + synthetic provider only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';

let checks=0,calls=0,next;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const hash=t=>createHash('sha256').update(t).digest('hex'),op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const resp=obj=>({status:'completed',usage:{input_tokens:20,output_tokens:30,total_tokens:50},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(obj)}]}]});
const blk=(text,kind,quotes=[],sourceIds=[])=>({kind:'paragraph',text,sourceIds,segmentIds:[],grounding:{kind,quotes}});
const h=await createIslandHost({owner:'b13-synthetic',caller:async body=>{calls++;return next(body);}});
const call=async(m,p,b,status=200)=>{const r=await h.http(m,p,b),v=await r.json();eq(r.status,status,JSON.stringify(v.error));return v;};
try{
 let task=(await call('POST','/temporary-tasks',op({text:'合成任务：整理一份资料'}))).task;
 const mid=crypto.randomUUID(),mtext='林同学于10月12日参加两小时实验，\n目前仍在考虑，是否申请尚未确定。\r\n他说：“我想再看看。”';
 task=(await call('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:mid,title:'合成资料',text:mtext,hash:hash(mtext)}]}))).task;
 const send=async(quotes,kind='source_statement',sourceIds=[mid],text='合成段落。')=>{
  next=()=>resp({blocks:[blk(text,kind,quotes,sourceIds)],nextActions:[]});
  const r=await call('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'请整理这份合成资料。'}));task=r.task;return task.run;};
 const sliceCheck=(q,expected,label)=>{ok(q,label+': quote bound');eq(mtext.slice(q.start,q.end),expected,label+': stored range is the original source slice');eq(q.textHash,hash(expected),label+': hash is of the original slice, not the model wording');eq(q.sourceHash,hash(mtext),label+': source hash');};

 // Control: byte-exact quote still works exactly as before.
 let run=await send([{sourceId:mid,text:'林同学于10月12日参加两小时实验'}]);
 eq(run.status,'completed',JSON.stringify(run.error));
 const evidence=()=>task.messages.filter(m=>m.role==='assistant').at(-1)?.replyEvidence;
 let ev=evidence();ok(ev,'Evidence is attached to the saved reply');sliceCheck(ev.blocks[0].grounding.quotes[0],'林同学于10月12日参加两小时实验','exact');

 // Quote that runs across a hard line break (PDF wrap / pasted text).
 run=await send([{sourceId:mid,text:'实验，目前仍在考虑'}]);
 eq(run.status,'completed',JSON.stringify(run.error));sliceCheck(evidence().blocks[0].grounding.quotes[0],'实验，\n目前仍在考虑','line break');

 // Half-width comma for a full-width source comma.
 run=await send([{sourceId:mid,text:'林同学于10月12日参加两小时实验,'}]);
 eq(run.status,'completed',JSON.stringify(run.error));sliceCheck(evidence().blocks[0].grounding.quotes[0],'林同学于10月12日参加两小时实验，','width');

 // Straight quotes for curly source quotes, across CRLF.
 run=await send([{sourceId:mid,text:'尚未确定。 他说:"我想再看看。"'}]);
 eq(run.status,'completed',JSON.stringify(run.error));sliceCheck(evidence().blocks[0].grounding.quotes[0],'尚未确定。\r\n他说：“我想再看看。”','quotes+CRLF');

 // Supplied source used by the quote but missing from the block's own list: recorded, not failed.
 run=await send([{sourceId:mid,text:'目前仍在考虑'}],'source_statement',[]);
 eq(run.status,'completed',JSON.stringify(run.error));ev=evidence();eq(ev.blocks[0].sourceIds,[mid],'Block now names the supplied source it quotes');

 // Still rejected: paraphrase, ellipsis splice, changed words, wrong identity, one bad quote among good ones.
 run=await send([{sourceId:mid,text:'是否申请尚未决定'}]);eq(run.status,'failed');eq(run.error.code,'quote_not_exact','Changed word is still rejected');eq(run.usage?.totalTokens,50,'Rejected quote keeps reported usage');
 run=await send([{sourceId:mid,text:'林同学…尚未确定'}]);eq(run.status,'failed');eq(run.error.code,'quote_not_exact','Ellipsis splice is still rejected');
 run=await send([{sourceId:mid,text:'林同学 于 十月 参加'}]);eq(run.status,'failed');eq(run.error.code,'quote_not_exact','Rewritten date is still rejected');
 // Owner decision 2026-11-06 (after live G01): a mislabelled statement is saved as an inference, not refused.
 run=await send([{sourceId:mid,text:'目前仍在考虑'}],'owner_statement');eq(run.status,'completed',JSON.stringify(run.error));ev=evidence();eq(ev.blocks[0].grounding.kind,'inference','Material is not recorded as the owner\'s own words: saved as an inference');eq(ev.blocks[0].grounding.quotes[0].sourceKind,'source');
 run=await send([{sourceId:mid,text:'目前仍在考虑'},{sourceId:mid,text:'捏造的句子'}]);eq(run.status,'failed');eq(run.error.code,'quote_not_exact','One fabricated quote still fails the reply');
 run=await send([{sourceId:'not-supplied',text:'目前仍在考虑'}],'source_statement',[]);eq(run.status,'failed');ok(['quote_out_of_scope','model_schema'].includes(run.error.code),'Unsupplied source id is still rejected: '+run.error.code);
 run=await send([{sourceId:mid,text:'   \n  '}]);eq(run.status,'failed','Whitespace-only quote is rejected');

 // No automatic resend: every send above was one provider call.
 eq(calls,12,'Each send made exactly one provider call');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite temporary task: layout-tolerant quote location bound to the original source slice; paraphrase, ellipsis, wrong identity, unsupplied source and partial fabrication still rejected. Not real model output.'}));
}finally{h.cleanup();}
