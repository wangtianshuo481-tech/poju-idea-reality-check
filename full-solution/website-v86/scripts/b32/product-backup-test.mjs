// 2026-11-11 backup of the three products: the owner's download includes decisions, guidances, methods and published
// versions (backup version 24 only when there are any); restoring brings them back with links intact and stops
// unfinished steps without calling the model; an older backup cannot smuggle them in. Synthetic model, no network.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=(g,x)=>({generation:g,operationId:crypto.randomUUID(),...x});
const reply=obj=>({status:'completed',usage:{input_tokens:5,output_tokens:5,total_tokens:10},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(obj)}]}]});
let calls=0;
const h=await createIslandHost({owner:'b32-backup-a',caller:async()=>{calls++;return reply({});}});
const refused=async(p,code,m)=>{try{await p;assert.fail('expected '+code);}catch(e){eq(e.code,code,m);}};
try{
 const empty=await h.call('GET','/export');eq(empty.version,23,'without product data the backup format is unchanged');ok(!('decisions' in empty.data),'and has no product keys');
 const d=(await h.call('POST','/decisions',op(1,{situation:'要不要换城市工作'}))).decision;
 const step={id:'st1',title:'写事实',task:'写下发生了什么',product:'三行事实',criteria:[{id:'cr1',text:'只写事实'}],example:'例：周一面试，问了三个问题。',hints:['想想时间','按时间写','示范：……'],branches:[],sourceRefs:[]};
 let meth=(await h.call('POST','/teach/methods',op(1,{title:'复盘法',learners:'应届生',outcome:'能复盘'}))).method;
 meth=(await h.call('POST',`/teach/methods/${meth.id}/edit`,op(1,{baseVersion:meth.version,content:{...meth.content,steps:[step]}}))).method;
 const pub=await h.call('POST',`/teach/methods/${meth.id}/publish`,op(1,{baseVersion:meth.version,audience:'owner'}));
 const learner=(await h.call('POST','/coachings/from-method',op(1,{versionId:pub.published.id}))).coaching;
 const backup=await h.call('GET','/export');
 eq(backup.version,24,'with product data the backup is version 24');
 eq([backup.data.decisions.length,backup.data.coachings.length,backup.data.teachMethods.length,backup.data.teachVersions.length],[1,1,1,1],'all three products are in the download');
 // restore into a fresh account
 h.setOwner('b32-backup-b');
 await h.call('GET','/world');
 const restored=await h.call('POST','/import',{operationId:crypto.randomUUID(),generation:1,backup});ok(restored.generation===2,'restored into a new generation');
 const list=await h.call('GET','/decisions');eq(list.decisions.map(x=>x.id),[d.id],'the matter is back');
 const L=await h.call('GET',`/coachings/${learner.id}`);eq([L.coaching.origin.versionId,L.coaching.steps[0].id],[pub.published.id,'st1'],'the learner is still on the same published version');
 const v=await h.call('GET',`/teach/versions/${pub.published.id}`);eq(v.version.hash,pub.published.hash,'the published version is identical');
 // an older backup cannot carry product records; broken links are refused
 h.setOwner('b32-backup-c');await h.call('GET','/world');
 await refused(h.call('POST','/import',{operationId:crypto.randomUUID(),generation:1,backup:{...backup,version:23}}),'backup_contract','a version 23 backup with product records is refused');
 await refused(h.call('POST','/import',{operationId:crypto.randomUUID(),generation:1,backup:{...backup,data:{...backup.data,teachVersions:[]}}}),'backup_product_links','a guidance pointing to a missing version is refused');
 eq(calls,0,'no model call anywhere in backup and restore');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup?.();}
