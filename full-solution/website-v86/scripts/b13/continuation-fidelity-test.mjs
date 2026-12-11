// Batch 1 regression (F06): continuing a saved temporary-task result keeps the owner's
// undecided state and explicit limits. Actual HTTP + isolated SQLite + synthetic provider.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';

let checks=0,calls=0,next;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const resp=text=>({status:'completed',usage:{input_tokens:20,output_tokens:30,total_tokens:50},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]});
const h=await createIslandHost({owner:'b13-fidelity',caller:async()=>{calls++;return next();}});
const call=async(m,p,b,status=200)=>{const r=await h.http(m,p,b),v=await r.json();eq(r.status,status,JSON.stringify(v.error));return v;};
try{
 let task=(await call('POST','/temporary-tasks',op({text:'合成任务：申请说明'}))).task;
 next=()=>resp('第一行：我独立带领过三个项目。\n第二行：每周可以投入很多时间。');
 task=(await call('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'请写一段申请说明草稿。'}))).task;
 const reply=task.messages.filter(m=>m.role==='assistant').at(-1);
 let a=(await call('POST',`/temporary-tasks/${task.id}/artifacts`,op({messageId:reply.id}))).artifact;
 const edited='第一行：我还没有决定是否申请。\n第二行：每周最多投入6小时。';
 a=(await call('POST',`/temporary-tasks/${task.id}/artifacts/${a.id}/edit`,op({baseRevisionId:a.currentRevisionId,content:edited}))).artifact;
 const marker=()=>`请继续处理这份任务成果（成果 ${a.id}，版本 ${a.currentRevisionId}）。`;
 const cont=async text=>{next=()=>resp(text);task=(await call('GET',`/temporary-tasks/${task.id}`)).task;task=(await call('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'请改得更简洁。\n\n'+marker()}))).task;return task.run;};

 let run=await cont('改好了：我已决定申请，每周可以投入很多时间。');
 eq(run.status,'failed','Dropping the owner-written undecided state and limit is not saved as complete');eq(run.error.code,'reply_condition_mismatch');eq(run.usage?.totalTokens,50,'Usage of the rejected reply is kept');
 run=await cont('我还没有决定是否申请；每周最多投入6小时。');
 eq(run.status,'completed','A faithful shorter revision is accepted: '+JSON.stringify(run.error));
 run=await cont('我仍在考虑是否申请，每周最多6小时。');
 eq(run.status,'completed','Paraphrased undecided state with the same limit is accepted: '+JSON.stringify(run.error));
 run=await cont('我还没有决定是否申请，每周最多投入10小时。');
 eq(run.status,'failed','A changed numeric limit is rejected');eq(run.error.code,'reply_condition_mismatch');

 // A question about the result (not a rewrite) is not held to the rewrite checks.
 next=()=>resp('第二段的时间安排写得很清楚。');task=(await call('GET',`/temporary-tasks/${task.id}`)).task;task=(await call('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'第二段写得清楚吗？\n\n'+marker()}))).task;
 eq(task.run.status,'completed','Discussing the result is not treated as a rewrite: '+JSON.stringify(task.run.error));

 // When the owner later edits the result to say they decided, that newer owner text wins.
 a=(await call('GET',`/temporary-tasks/${task.id}/artifacts`)).items.find(x=>x.artifact.id===a.id).artifact;
 a=(await call('POST',`/temporary-tasks/${task.id}/artifacts/${a.id}/edit`,op({baseRevisionId:a.currentRevisionId,content:'我现在已经决定申请。每周最多投入6小时。'}))).artifact;
 run=await cont('我已经决定申请，每周最多投入6小时。');
 eq(run.status,'completed','Owner\'s newer decision is respected: '+JSON.stringify(run.error));

 // An unedited AI draft is not treated as the owner's conditions.
 next=()=>resp('AI草稿：我还没有决定，每周最多2小时。');
 task=(await call('GET',`/temporary-tasks/${task.id}`)).task;task=(await call('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'再写一版。'}))).task;
 const r2=task.messages.filter(m=>m.role==='assistant').at(-1);let b=(await call('POST',`/temporary-tasks/${task.id}/artifacts`,op({messageId:r2.id}))).artifact;
 next=()=>resp('我会申请，每周投入5小时。');task=(await call('GET',`/temporary-tasks/${task.id}`)).task;
 task=(await call('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'改一下。\n\n'+`请继续处理这份任务成果（成果 ${b.id}，版本 ${b.currentRevisionId}）。`}))).task;
 eq(task.run.status,'completed','AI draft text alone does not become a binding owner condition: '+JSON.stringify(task.run.error));
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite temporary-task continuation of a saved result: explicit undecided/limit checks from owner-written text; newer owner edits win; AI drafts are not owner conditions. Narrow pattern checks, not semantic verification.'}));
}finally{h.cleanup();}
