// Batch 1 regression (F05): long-report section limit is the same in the system prompt,
// the section instruction and the server check; failures name their real cause.
// Actual HTTP + isolated SQLite + synthetic provider only.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';

let checks=0,calls=0,mode='plan-ok';const systems=[];
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const answer=t=>({status:'completed',usage:{input_tokens:11,output_tokens:7,total_tokens:18},output:[{type:'message',content:[{type:'output_text',text:t}]}]});
const section=t=>answer(JSON.stringify({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[]}],nextActions:[]}));
const plan=(n=2,req='交付本节，保持尚未决定。')=>answer(JSON.stringify({sections:Array.from({length:n},(_,i)=>({title:'第'+(i+1)+'个主题',requirements:req}))}));
const h=await createIslandHost({owner:'b13-long-limits',caller:async body=>{calls++;systems.push(body.input[0].content);const isPlan=body.text?.format?.name==='long_report_plan_v1';
 if(isPlan)return mode==='plan-too-long'?plan(2,'要求'.repeat(300)):mode==='plan-truncated'?answer('{"sections":[{"title":"第1'):plan();
 if(mode==='section-long')return section('合成内容，尚未决定。'.repeat(220));
 if(mode==='section-heading')return section('## 2. 第2个主题\n混入了下一节。');
 return section('本节合成内容：只是在考虑，尚未决定。');}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,JSON.stringify(v.error));return v;};
const newReport=async task=>{const made=await req('POST',`/temporary-tasks/${task.id}/long-reports`,op({baseVersion:task.version,text:'合成两节报告，尚未决定。',maxCalls:8}));return {a:made.artifact,task:made.task};};
const step=async(task,a)=>(await req('POST',`/temporary-tasks/${task.id}/artifacts/${a.id}/long/step`,op({baseVersion:a.version}))).artifact;
const lastError=a=>a.longReport.attempts.at(-1)?.error?.code;
try{
 let task=(await req('POST','/temporary-tasks',op({text:'合成任务：两节报告。'}))).task,r=await newReport(task),a=r.a;task=r.task;
 a=await step(task,a);eq(a.longReport.sections.length,2,'Plan saved');

 // Section system prompt states the same 1800 limit the server enforces.
 mode='section-long';const before=systems.length;a=await step(task,a);
 ok(systems[before].includes('最多1800个系统字符'),'Section system prompt says 1800');ok(!systems[before].includes('最多3000个系统字符'),'Section system prompt no longer says 3000');
 eq(a.longReport.phase,'failed');eq(lastError(a),'long_report_section_length','Over-long section has its own code');
 mode='section-heading';a=await step(task,a);eq(lastError(a),'long_report_section_heading','Repeated heading has its own code');
 mode='ok';a=await step(task,a);a=await step(task,a);eq(a.longReport.phase,'completed','Report completes after failed sections are retried explicitly');

 // Plan output problems are model-output failures, not user-input errors.
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;
 mode='plan-too-long';r=await newReport(task);task=r.task;let b=await step(task,r.a);eq(b.longReport.phase,'failed');eq(lastError(b),'long_report_plan','Over-long plan requirements are a model-output failure');
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;
 mode='plan-truncated';r=await newReport(task);task=r.task;b=await step(task,r.a);eq(b.longReport.phase,'failed');eq(lastError(b),'long_report_plan','Truncated plan JSON is a model-output failure');
 ok(b.longReport.attempts.at(-1).usage,'Failed plan keeps its reported usage');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite long report: 1800-char section limit consistent across prompt/instruction/server; distinct codes for long section, repeated heading and invalid/truncated plan. Not real model output.'}));
}finally{h.cleanup();}
