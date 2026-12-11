import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
const h=await createIslandHost({owner:'b02-delete-compat'}),id=()=>crypto.randomUUID(),op=x=>({generation:1,operationId:id(),...x}),sha=x=>createHash('sha256').update(x).digest('hex');let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(x,m)=>{assert.ok(x,m);checks++};
try{
 const self=(await h.call('POST','/selves',op({name:'合成分身',idea:'仅用于权限测试'}))).self;
 const original=(await h.call('POST','/materials',op({selfId:self.id,title:'合成材料',text:'两份独立保存的合成原文。',attitude:'reference'}))).material;
 let task=(await h.call('POST','/temporary-tasks',op({text:'合成问题'}))).task;const item={id:id(),title:'独立任务副本',text:original.text,hash:sha(original.text)};
 task=(await h.call('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[item]}))).task;
 const preview=await h.call('GET',`/materials/${original.id}/deletion-preview?generation=1`);eq(preview.counts.retainedCopies,1);eq(preview.retainedCopies[0].materialId,item.id);eq(preview.retainedCopies[0].scope,'temporary-task');eq(preview.canDelete,true);
 await h.call('DELETE',`/materials/${original.id}`,op({baseVersion:preview.version,baseRevision:preview.baseRevision,contentHash:preview.contentHash,confirmTitle:preview.title}));
 eq((await h.call('GET',`/temporary-tasks/${task.id}`)).task.materials[0].text,item.text,'An explicitly disclosed independent copy is preserved');
 const another=(await h.call('POST','/temporary-tasks',op({text:'另一个任务'}))).task;await assert.rejects(()=>h.call('POST',`/temporary-tasks/${another.id}/materials`,op({baseVersion:another.version,items:[{...item,id:id()}]})),e=>e.code==='material_text_purged');checks++;
 const backup=await h.call('GET','/export');const ledger=backup.materialDeletions.find(x=>x.materialId===original.id);ok(ledger.retainedMaterialIds.includes(item.id));const verified=await verifyIslandBackup(backup);ok(verified.passed);
 const forged=structuredClone(backup);forged.data.temporaryTasks.find(x=>x.id===task.id).materials[0].id=id();await assert.rejects(()=>h.call('POST','/import',op({backup:forged})),e=>e.code==='backup_material_deleted');checks++;
 console.log(JSON.stringify({passed:true,checks,backupChecks:verified.checks,scope:'Independent task copy is disclosed and retained, purged text cannot be reimported under a new ID; isolated SQLite only'}));
}finally{h.cleanup();}
