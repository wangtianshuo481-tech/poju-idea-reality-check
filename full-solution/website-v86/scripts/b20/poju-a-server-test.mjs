// Batch 2026-11-06 破局AI 批次A (server side): a direct draft with a licensed platform method carries checkable
// judgements (method step + the owner's own words + decision + section); the owner can mark the current draft as
// confirmed, which is not the same as saving. Actual HTTP + isolated SQLite + synthetic provider. No real model call.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const calls=[];let script={};
const reply=json=>({status:'completed',usage:{input_tokens:100,output_tokens:50,total_tokens:150},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(json)}]}]});
const h=await createIslandHost({owner:'b20-poju-a',caller:async body=>{const name=body.text?.format?.name??'chat';const ctx=JSON.parse(body.input[1].content);calls.push({name,ctx,system:body.input[0].content,schema:body.text?.format?.schema});const f=script[name];if(!f)throw Error('unexpected call '+name);return reply(f(ctx));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const L='【合成演示】';
try{
 const S=(await req('POST','/selves',op({name:L+'求学分身',idea:'合成测试，不是真人资料'}))).self;
 const catalog=await req('GET','/capabilities/skill-library'),entry=catalog.entries.find(e=>/study/.test(e.id));ok(entry,'platform study pack is in the free catalog');
 await req('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 const ask=L+'帮我写一份申请人机交互硕士的准备计划，我每周只有10小时。';
 let task=(await req('POST','/temporary-tasks',op({text:ask}))).task;
 const m1=L+'项目要求：提交作品集和两封推荐信，截止12月15日。我目前还没有作品集。';
 const mid=crypto.randomUUID();
 task=(await req('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:mid,title:L+'项目要求',text:m1,hash:hash(m1)}]}))).task;
 if(!task.materials.find(x=>x.id===mid).selected)task=(await req('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:mid,selected:true}))).task;
 const options=(await req('GET',`/temporary-tasks/${task.id}/methods?generation=1`)).options,opt=options.find(o=>o.selection.methodId==='study-program-fit');ok(opt,'项目条件对照 is selectable on the task');
 task=(await req('POST',`/temporary-tasks/${task.id}/methods`,op({baseVersion:task.version,selection:opt.selection}))).task;

 // ---- 1. Direct draft (no situation analysis first), with judgements from the method.
 let steps=[];
 script.navigator_deliverable_v1=ctx=>{steps=ctx.activeSkill.steps;eq(ctx.navigator.paths,[],'a writing task goes straight to the draft: no paths were forced');return{sections:[
   {title:'要求对照',body:'作品集：未有，需要新做。推荐信：两封，尚未联系。',basis:[]},
   {title:'每周安排',body:'每周10小时：前4周做一个完整案例。',basis:[]}],
  judgements:[
   {step:steps[0],quote:'我目前还没有作品集',decision:'先逐项对照项目要求，发现作品集是缺口，所以计划把前4周全部放在一个完整案例上，而不是平均分配。',section:'要求对照'},
   {step:steps[1]??steps[0],quote:'我已经有三个作品集案例',decision:'这条原话在材料中并不存在。',section:'每周安排'},
   {step:'凭经验判断即可',quote:'每周只有10小时',decision:'不是方法中的步骤，应被丢弃。',section:'每周安排'}]};};
 let r=await req('POST',`/temporary-tasks/${task.id}/navigator/deliver`,op({baseVersion:task.version,kind:'document'}));task=r.task;
 const call=calls.at(-1);ok(call.schema.required.includes('judgements'),'with a method attached the model must return judgements');
 ok(call.system.includes('破局AI')||!call.system.includes('另一种可能中当前分身'),'prompt no longer carries the old brand');
 ok(call.system.includes('judgements写1到3条'),'prompt asks for method-based judgements');
 const j=task.navigator.deliverable.judgements;
 eq(j.length,2,'a judgement whose step is not in the method is dropped');
 eq(j[0].quote,'我目前还没有作品集');eq(j[0].quoteFrom,'material','the quote is found verbatim in the owner material');eq(j[0].sectionRef,'s1');eq(j[0].step,steps[0]);
 eq(j[1].quote,null,'a quote not found in the owner words is not kept');eq(j[1].quoteFrom,null);
 const artifactId=task.navigator.deliverable.artifactId;
 let env=(await req('GET',`/temporary-tasks/${task.id}/artifacts/${artifactId}`)),art=env.artifact;ok(!art.confirmed,'an AI draft is saved but not confirmed by the owner');

 // ---- 2. Confirm != save; editing after confirmation keeps the confirmation on the old revision.
 const cpath=`/temporary-tasks/${task.id}/artifacts/${artifactId}/confirm`,cbody=op({revisionId:art.currentRevisionId});
 r=await req('POST',cpath,cbody);art=r.artifact;eq(art.confirmed.revisionId,art.currentRevisionId,'owner confirmed the current revision');
 const again=await req('POST',cpath,cbody);eq(again.artifact.confirmed,art.confirmed,'replaying the same operation does not re-confirm');
 const confirmedRev=art.currentRevisionId;
 r=await req('POST',`/temporary-tasks/${task.id}/artifacts/${artifactId}/edit`,op({baseRevisionId:art.currentRevisionId,content:art.revisions.at(-1).content+'\n本人补充：先问一位老师。'}));art=r.artifact;
 eq(art.confirmed.revisionId,confirmedRev,'the confirmation stays with the revision the owner confirmed');ok(art.currentRevisionId!==confirmedRev,'the new edit is not silently treated as confirmed');
 const stale=await req('POST',cpath,op({revisionId:confirmedRev}),409);eq(stale.error.code,'temporary_artifact_version','confirming a stale revision is refused');
 r=await req('POST',cpath,op({revisionId:art.currentRevisionId}));eq(r.artifact.confirmed.revisionId,r.artifact.currentRevisionId);

 // ---- 3. Backup still verifies with the new fields.
 const backup=await req('GET','/export');ok((await verifyIslandBackup(backup)).passed,'backup with confirmed artifact and judgements verifies');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls.length,realProviderCalls:0,scope:'破局AI A server: direct draft without forced paths, method judgements verified against owner words, owner confirmation separate from save, backup.'}));
}finally{await h.close?.();}
