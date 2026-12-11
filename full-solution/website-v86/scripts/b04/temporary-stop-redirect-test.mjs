import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0,calls=0;
const eq=(actual,expected,message)=>{assert.deepEqual(actual,expected,message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const op=value=>({generation:1,operationId:crypto.randomUUID(),...value});
const result=(text,input,output)=>({status:'completed',usage:{input_tokens:input,output_tokens:output,total_tokens:input+output},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text,sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]});
let firstStarted,releaseFirst,secondStarted,releaseSecond;
const firstEntered=new Promise(resolve=>firstStarted=resolve),firstGate=new Promise(resolve=>releaseFirst=resolve);
const secondEntered=new Promise(resolve=>secondStarted=resolve),secondGate=new Promise(resolve=>releaseSecond=resolve);
const host=await createIslandHost({owner:'b04-cancel-and-redirect',caller:async()=>{
 calls++;
 if(calls===1){firstStarted();await firstGate;return result('旧方向迟到的回复',11,22);}
 if(calls===2){secondStarted();await secondGate;return result('新方向的回复',7,5);}
 throw Error('Unexpected provider call');
}});
try{
 let task=(await host.call('POST','/temporary-tasks',op({text:'先写一份完整计划'}))).task;
 const firstOp=op({baseVersion:task.version,text:task.draft});
 const oldRequest=host.http('POST',`/temporary-tasks/${task.id}/send`,firstOp);
 await firstEntered;
 task=(await host.call('GET',`/temporary-tasks/${task.id}`)).task;
 const firstRun=task.run.id;
 task=(await host.call('POST',`/temporary-tasks/${task.id}/stop`,op({baseVersion:task.version,runId:firstRun}))).task;
 eq(task.run.status,'cancelled','A stop is confirmed before the next request');
 const newRequest=host.http('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'先带我一步一步修改'}));
 await secondEntered;
 task=(await host.call('GET',`/temporary-tasks/${task.id}`)).task;
 eq(task.run.status,'planning');
 eq(task.pastRuns?.find(x=>x.id===firstRun)?.status,'cancelled','The previous request is retained when a new one starts');
 ok(!task.pastRuns.find(x=>x.id===firstRun).usage,'Unreturned usage remains unknown, not zero');
 const newRun=task.run.id;
 releaseFirst();await oldRequest;
 task=(await host.call('GET',`/temporary-tasks/${task.id}`)).task;
 eq(task.run.id,newRun);eq(task.run.status,'planning','An old reply cannot complete the new request');
 eq(task.pastRuns.find(x=>x.id===firstRun).usage,{inputTokens:11,outputTokens:22,totalTokens:33},'Late known usage remains associated with the stopped request');
 ok(!task.messages.some(x=>x.text==='旧方向迟到的回复'),'A stopped result cannot appear in the task');
 releaseSecond();await newRequest;
 task=(await host.call('GET',`/temporary-tasks/${task.id}`)).task;
 eq(task.run.status,'completed');eq(task.run.usage,{inputTokens:7,outputTokens:5,totalTokens:12});
 eq(task.messages.filter(x=>x.role==='user').map(x=>x.text),['先写一份完整计划','先带我一步一步修改'],'Original and changed direction are each saved once');
 eq(task.messages.filter(x=>x.role==='assistant').map(x=>x.text),['新方向的回复']);
 eq(calls,2,'No automatic retry or extra provider request');
 const backup=await host.call('GET','/export');eq(backup.version,23);
 ok((await verifyIslandBackup(backup)).passed,'Backup preserves the request history and known usage');
 const bad=structuredClone(backup);bad.data.temporaryTasks[0].pastRuns[0].id=bad.data.temporaryTasks[0].run.id;
 await assert.rejects(()=>host.call('POST','/import',op({backup:bad})),e=>e.status===400);checks++;
 const forged=structuredClone(backup);forged.version=16;delete forged.productContracts;delete forged.aiUsageEvidence;delete forged.data.timePlans;delete forged.data.guidanceChanges;for(const t of forged.data.temporaryTasks??[])for(const m of t.messages)delete m.replyEvidence;
 await assert.rejects(()=>host.call('POST','/import',op({backup:forged})),e=>e.status===400&&e.code==='backup_contract');checks++;
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/SQLite: stop, immediate changed direction, late response isolation and late known usage'}));
}finally{releaseFirst();releaseSecond();host.cleanup();}
