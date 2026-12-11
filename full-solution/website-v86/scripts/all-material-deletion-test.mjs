import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {createIslandHost} from './island-test-host.mjs';
import {verifyIslandBackup} from './verify-island-backup.mjs';
let checks=0,requests=0,providerCalls=0;const payloads=[];
const eq=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;},ok=(value,message)=>{assert.ok(value,message);checks++;};
const uuid=()=>crypto.randomUUID(),operation=(extra={})=>({generation:1,operationId:uuid(),...extra});
const sentinel='SYNTHETIC-MATERIAL-ONLY-PRIVATE-TEXT-7d4a9d';
const caller=async body=>{providerCalls++;const context=JSON.parse(body.input[1].content);payloads.push(context);return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成引用摘要，不是本人经历。',sourceIds:context.materials.filter(item=>item.bodyProvided).map(item=>item.id).slice(0,1),segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:10,output_tokens:6,total_tokens:16}};};
const h=await createIslandHost({owner:'all-material-delete-synthetic-owner',caller});
const snapshot=()=>JSON.stringify(['island_owners','island_objects','island_operations','island_quota','island_material_deletions'].map(table=>h.sql.prepare('SELECT * FROM '+table+' ORDER BY 1,2').all()));
async function http(method,path,body,status=200,options){requests++;const response=await h.http(method,path,body,options),value=await response.json();eq(response.status,status,JSON.stringify(value.error));return value;}
async function rejected(method,path,body,code,status=409,options){const before=snapshot(),calls=providerCalls,result=await http(method,path,body,status,options);eq(result.error.code,code);eq(snapshot(),before,'Rejected deletion-related action changes no rows');eq(providerCalls,calls,'Rejected action makes no provider request');}
const world=()=>http('GET','/world?topics=1');
async function run(sid,text,materials=[]){const actor=(await world()).selves.find(item=>item.id===sid);return(await http('POST','/runs',operation({selfId:sid,baseVersion:actor.version,kind:'talk',text,materialIds:materials,capabilityPolicy:'none'}))).run;}
async function preview(mid){return http('GET','/materials/'+mid+'/deletion-preview?generation=1');}
const removeBody=(p,extra={})=>operation({baseVersion:p.version,baseRevision:p.baseRevision,contentHash:p.contentHash,confirmTitle:p.title,...extra});
try{
 const {creationRequestHash}=await import(pathToFileURL(join(h.dir,'studio-types.mjs')).href);
 const A=(await http('POST','/selves',operation({name:'合成材料甲',idea:'只用于隔离删除验证，不是真人经历。'}))).self;
 const B=(await http('POST','/selves',operation({name:'合成材料乙',idea:'其他分身不可受影响。'}))).self;
 const original=operation({selfId:A.id,title:'合成待清除原件',text:sentinel,notes:'合成备注需一起清除',attitude:'reference'});
 const material=(await http('POST','/materials',original)).material;
 const survivor=(await http('POST','/materials',operation({selfId:B.id,title:'合成保留原件',text:'UNRELATED-SURVIVOR',notes:'不随甲删除',attitude:'reference'}))).material;
 const beforePreview=snapshot();let p=await preview(material.id);eq(snapshot(),beforePreview,'Impact preview is read-only');eq(p.canDelete,true);eq(p.counts.materialVersions,1);ok(!JSON.stringify(p).includes(sentinel));ok(!JSON.stringify(p).includes(material.notes));
 await rejected('GET','/materials/'+material.id+'/deletion-preview?generation=1',undefined,'not_found',404,{owner:'other-synthetic-owner'});
 await rejected('GET','/materials/'+material.id+'/deletion-preview?generation=1',undefined,'authentication_required',401,{owner:null});
 await rejected('DELETE','/materials/'+material.id,removeBody(p,{confirmTitle:'wrong title'}),'material_delete_title',400);
 await rejected('DELETE','/materials/'+material.id,removeBody(p,{contentHash:'a'.repeat(64)}),'material_delete_changed');
 await rejected('DELETE','/materials/'+material.id,removeBody(p,{generation:2}),'generation_changed');
 const first=await run(A.id,'合成：请讨论本次所选原件。',[material.id]);
 await http('POST','/runs/'+first.id+'/advance',operation({expectedIndex:0}));
 const speech=(await world()).events.find(item=>item.type==='speech'&&item.runId===first.id);
 const memory=(await http('POST','/memories',operation({selfId:A.id,sourceEventId:speech.id,text:'派生合成理解：与原件关联。',subject:'scenario',kind:'simulation'}))).memory;
 const oldBackup=await http('GET','/export');
 const stale=await preview(material.id);await http('PATCH','/materials/'+survivor.id,operation({baseVersion:survivor.version,notes:'合成别处新修改'}));
 await rejected('DELETE','/materials/'+material.id,removeBody(stale),'material_delete_changed');
 const keep=(await world()).materials.find(item=>item.id===survivor.id);
 let releaseProvider;h.setCaller(async body=>{providerCalls++;payloads.push(JSON.parse(body.input[1].content));return new Promise(resolve=>releaseProvider=()=>resolve({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'迟到结果不能重新写回。',sourceIds:[material.id],segmentIds:[]}],nextActions:[]})}]}] }));});
 const self=(await world()).selves.find(item=>item.id===A.id),pending=http('POST','/runs',operation({selfId:A.id,baseVersion:self.version,kind:'talk',text:'合成在途原件请求',materialIds:[material.id],capabilityPolicy:'none'}));
 for(let n=0;n<100&&!releaseProvider;n++)await new Promise(resolve=>setTimeout(resolve,5));ok(releaseProvider,'Synthetic provider is actually in-flight');
 p=await preview(material.id);eq(p.counts.activeRuns,1);ok(p.counts.retainedEvents>=2);ok(p.counts.retainedMemories>=1);
 const body=removeBody(p),receipt=await http('DELETE','/materials/'+material.id,body);eq(receipt.kind,'material-deletion');eq(receipt.requestHash,await creationRequestHash(body));eq(receipt.materialId,material.id);ok(!JSON.stringify(receipt).includes(material.title));ok(!JSON.stringify(receipt).includes(sentinel));eq(receipt.historyRetained,true);eq(receipt.externalBackupsPreserved,true);
 const afterDelete=snapshot();eq(await http('DELETE','/materials/'+material.id,body),receipt);eq(snapshot(),afterDelete,'Same operation is idempotent');
 const recovered=await http('GET','/materials/'+material.id+'/deletion-operations/'+body.operationId+'?generation=1&requestHash='+receipt.requestHash);eq(recovered.found,true);eq(recovered.materialId,material.id);eq(snapshot(),afterDelete,'Unknown-ACK recovery is read-only');
 await rejected('GET','/materials/'+material.id+'/deletion-operations/'+body.operationId+'?generation=1&requestHash='+'0'.repeat(64),undefined,'operation_changed');
 await rejected('GET','/materials/'+survivor.id+'/deletion-operations/'+body.operationId+'?generation=1&requestHash='+receipt.requestHash,undefined,'operation_changed');
 const currentMaterial=h.sql.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=1 AND kind='material' AND id=?").get(h.owner,material.id);const placeholder=JSON.parse(currentMaterial.data);eq(placeholder.text,'〔此材料原文已永久清除〕');eq(placeholder.title,'已清除材料');eq(placeholder.notes,'');eq(placeholder.attached,false);eq(placeholder.url,undefined);eq(placeholder.deletion.contentHash,p.contentHash);ok(!currentMaterial.data.includes(sentinel));ok(!JSON.stringify(h.sql.prepare('SELECT data FROM island_operations WHERE owner=?').all(h.owner)).includes(sentinel),'Original material body is absent from operation cache');
 releaseProvider();const late=(await pending).run;eq(late.status,'cancelled');ok(!(await world()).events.some(item=>item.runId===late.id&&item.type==='speech'));
 await rejected('PATCH','/materials/'+material.id,operation({baseVersion:placeholder.version,attached:true}),'material_purged',410);
 await rejected('POST','/materials',original,'material_purged',410);
 await rejected('DELETE','/materials/'+material.id,removeBody(p),'material_deleted',410);
 const actor=(await world()).selves.find(item=>item.id===A.id);await rejected('POST','/runs',operation({selfId:A.id,baseVersion:actor.version,kind:'talk',text:'不可供给被清原件',materialIds:[material.id]}),'material_scope',403);
 h.setCaller(caller);const fresh=await run(A.id,'清除后正常继续聊天。');const supplied=payloads.at(-1);ok(!JSON.stringify(supplied).includes(sentinel));ok(!supplied.events.some(item=>item.id===speech.id));ok(!supplied.memories.some(item=>item.id===memory.id));ok(!supplied.materials.some(item=>item.id===material.id));await http('POST','/runs/'+fresh.id+'/stop',operation());
 eq((await world()).materials.find(item=>item.id===keep.id),keep,'Other self material is unchanged by deletion');
 const backup=await http('GET','/export');eq(backup.version,23);eq(backup.materialDeletions.length,1);ok(!JSON.stringify(backup.data.materials).includes(sentinel));ok(backup.data.events.some(item=>item.id===speech.id),'History remains readable under disclosed policy');
 await rejected('POST','/import',operation({backup:oldBackup}),'backup_material_deleted');
 const badMarker=structuredClone(backup);badMarker.data.materials.find(item=>item.id===material.id).text=sentinel;await rejected('POST','/import',operation({backup:badMarker}),'backup_material_deleted',400);
 const wrongLedger=structuredClone(backup);wrongLedger.materialDeletions[0].contentHash='b'.repeat(64);await rejected('POST','/import',operation({backup:wrongLedger}),'backup_material_deleted',400);
 const recovery=await verifyIslandBackup(backup);ok(recovery.passed,'Deleted placeholder and ledger survive isolated complete recovery');
 // Cross-generation purge clears both original copies and their operation receipts.
 const g=await createIslandHost({owner:'all-material-delete-history'});try{let generation=1;const s=(await g.call('POST','/selves',{generation,operationId:uuid(),name:'合成跨代',idea:'只验证同ID历史清除'})).self;const source=(await g.call('POST','/materials',{generation,operationId:uuid(),selfId:s.id,title:'跨代原件',text:'ALL-GENERATIONS-SENTINEL',notes:'',attitude:'reference'})).material;const export1=await g.call('GET','/export');await g.call('POST','/import',{generation,operationId:uuid(),backup:export1});generation=2;const p2=await g.call('GET','/materials/'+source.id+'/deletion-preview?generation=2');eq(p2.counts.materialVersions,2);const d={generation,operationId:uuid(),baseVersion:p2.version,baseRevision:p2.baseRevision,contentHash:p2.contentHash,confirmTitle:p2.title};await g.call('DELETE','/materials/'+source.id,d);const all=g.sql.prepare("SELECT data FROM island_objects WHERE owner=? AND kind='material' AND id=?").all(g.owner,source.id);eq(all.length,2);ok(all.every(row=>!row.data.includes('ALL-GENERATIONS-SENTINEL')));ok(!JSON.stringify(g.sql.prepare('SELECT data FROM island_operations WHERE owner=?').all(g.owner)).includes('ALL-GENERATIONS-SENTINEL'));const after=await g.call('GET','/export');await g.call('POST','/import',{generation,operationId:uuid(),backup:after});eq(g.sql.prepare('SELECT count(*) AS n FROM island_material_deletions WHERE owner=?').get(g.owner).n,1,'Import cannot reset deletion ledger');let error;try{await g.call('POST','/import',{generation:3,operationId:uuid(),backup:export1});}catch(e){error=e;}eq(error?.code,'backup_material_deleted');}finally{g.cleanup();}
 console.log(JSON.stringify({passed:true,checks,httpRequests:requests,syntheticProviderCalls:providerCalls,realProviderCalls:0,productionWrites:0,recoveryChecks:recovery.checks,scope:'Actual HTTP/SQLite synthetic single-material deletion, immutable global ledger, cross-generation cache clearing, late provider suppression, source dependency exclusion, unchanged other material, explicit history retention and old-backup refusal. No production deletion or infrastructure-backup claim.'}));
}finally{h.cleanup();}
