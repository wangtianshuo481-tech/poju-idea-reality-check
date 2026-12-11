// 破局AI linked self, 2026-11-07: a reply that quotes the linked self's résumé is restorable from a backup (the request's
// selfContext receipt carries the fingerprint), and a changed fingerprint is refused. Synthetic provider, isolated database.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),RESUME='【合成】简历：做过两个人机交互课程项目；英语六级。',QUOTE='做过两个人机交互课程项目';
let resumeId=null,calls=0;
const h=await createIslandHost({owner:'b26-linked-self-backup',caller:async()=>{calls++;return{status:'completed',usage:{input_tokens:5,output_tokens:5,total_tokens:10},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'【合成】先用课程项目写研究兴趣。',sourceIds:[resumeId],segmentIds:[],grounding:{kind:'source_statement',quotes:[{sourceId:resumeId,text:QUOTE}]}}],nextActions:[]})}]}]};}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
try{
 const A=(await req('POST','/workspaces',op({profileId:null,profileVersion:null,name:'合成申请分身',idea:'合成设定',purpose:'合成用途',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}))).self;
 resumeId=(await req('POST','/materials',op({selfId:A.id,title:'合成简历',text:RESUME,attitude:'reference'}))).material.id;
 const self=(await req('GET','/world?topics=1')).selves.find(s=>s.id===A.id);
 let task=(await req('POST','/temporary-tasks',op({text:'我想申请这个研究室'}))).task;const T='/temporary-tasks/'+task.id;
 task=(await req('POST',T+'/assign',op({baseVersion:task.version,selfId:self.id,selfVersion:self.version,lifecycleVersion:self.lifecycleVersion??0}))).task;
 task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'今天做什么？',selfId:A.id}))).task;eq(calls,1,'one synthetic call');
 const ask=task.messages.at(-2),answer=task.messages.at(-1);eq(ask.selfContext.materials[0].id,resumeId,'the request records the résumé');eq(answer.replyEvidence.blocks[0].sourceIds,[resumeId],'the reply cites it');
 const backup=await req('GET','/export');ok((await verifyIslandBackup(backup)).passed,'a backup with a self receipt restores');
 const bad=structuredClone(backup);const bt=bad.data.temporaryTasks.find(x=>x.id===task.id);bt.messages.find(m=>m.id===ask.id).selfContext.materials[0].hash='0'.repeat(64);
 const r=await h.http('POST','/import',op({backup:bad}));eq(r.status,400,'a changed fingerprint is refused');eq((await r.json()).error.code,'backup_grounding','refused as evidence that cannot be checked');
 eq((await req('GET','/export')).data,backup.data,'the refused import changes nothing');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,scope:'Linked-self receipts survive backup and restore; a quote from the self\'s résumé is checked by fingerprint; a changed fingerprint is refused.'}));
}finally{await h.close?.();}
