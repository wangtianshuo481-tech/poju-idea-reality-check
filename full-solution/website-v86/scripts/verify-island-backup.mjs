import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {createHash} from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createIslandHost } from './island-test-host.mjs';

// Complete file rehearsal only: the production Site is never contacted. All
// records are replayed through its current actual handlers into isolated SQLite.
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
const byId=xs=>[...xs].sort((a,b)=>(a.id??a.selfId+':'+(a.topicId??'legacy')).localeCompare(b.id??b.selfId+':'+(b.topicId??'legacy')));
const deletionLedger=xs=>(xs??[]).map(record=>({...record,retainedMaterialIds:[...(record.retainedMaterialIds??[])].sort()})).sort((a,b)=>a.materialId.localeCompare(b.materialId));
export async function verifyIslandBackup(backup){
 let checks=0;const check=(value,label)=>{assert.ok(value,label);checks++;};
 check(backup?.format==='island-world'&&[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23].includes(backup.version),'Expected complete island-world v1—v23 backup');
 check(Buffer.byteLength(JSON.stringify(backup),'utf8')<=8*1024*1024,'Backup exceeds complete-file limit');
 const h=await createIslandHost({owner:'isolated-private-backup-owner'});let providerCalls=0;h.setCaller(async()=>{providerCalls++;throw new Error('Unexpected provider request in recovery');});
 try{
  const before=await h.call('GET','/export');const operationId='backup-import-fixed-operation';
  const restored=await h.call('POST','/import',{generation:1,operationId,backup});check(restored.generation===2,'Restore must advance current generation');
  const exported=await h.call('GET','/export');check(exported.generation===2,'Export uses restored generation');
  check(canonical(deletionLedger(exported.materialDeletions))===canonical(deletionLedger(backup.materialDeletions)),'Cross-generation material deletion ledger changed outside optional empty retained-ID normalization');
  for(const key of ['selves','materials','memories','events','drafts','profiles','workspaces','creators','capabilityPackages','capabilityGrants','capabilityBindings','capabilityReviews','manuscripts','topics','timePlans','guidanceChanges','experienceFeedback','experiences','experienceApplications']){
   check((exported.data[key]??[]).length===(backup.data[key]??[]).length,'Restored record count changed: '+key);
   check(canonical(byId(exported.data[key]??[]))===canonical(byId(backup.data[key]??[])),'Restored full record changed: '+key);
  }
  check(exported.data.temporaryArtifacts.length===(backup.data.temporaryArtifacts??[]).length,'Restored temporary artifact count changed');
  for(const source of backup.data.temporaryArtifacts??[]){const live=exported.data.temporaryArtifacts.find(x=>x.id===source.id);check(Boolean(live),'Temporary artifact missing');if(source.suggestions.some(s=>s.status==='planning')||source.longReport?.attempts.some(x=>x.status==='planning')){check(live.version===source.version+1&&live.suggestions.every(s=>s.status!=='planning'),'Interrupted artifact suggestions must stop');check(canonical(live.revisions)===canonical(source.revisions),'Artifact revisions cannot change during recovery');if(source.longReport?.attempts.some(x=>x.status==='planning')){check(live.longReport?.phase==='paused'&&live.longReport.intentVersion===source.longReport.intentVersion+1,'Interrupted long report must pause and invalidate its old intent');const expected={...source.longReport,phase:'paused',intentVersion:source.longReport.intentVersion+1,attempts:source.longReport.attempts.map(x=>x.status==='planning'?{...x,status:'cancelled',finishedAt:live.longReport.attempts.find(y=>y.id===x.id)?.finishedAt}:x)};check(canonical(live.longReport)===canonical(expected)&&live.longReport.attempts.every(x=>x.status!=='planning'),'Restore must preserve long-report budget, completed results and instructions without restarting requests');}}else check(canonical(live)===canonical(source),'Temporary artifact changed during recovery');}
  check(exported.data.manuscriptSuggestions.length===(backup.data.manuscriptSuggestions??[]).length,'Restored manuscript suggestion count changed');
  for(const source of backup.data.manuscriptSuggestions??[]){const live=exported.data.manuscriptSuggestions.find(x=>x.id===source.id);check(Boolean(live),'Manuscript suggestion ID missing');if(source.status==='planning')check(live.status==='failed'&&live.error?.code==='restored_interrupted'&&live.version===source.version+1,'Interrupted suggestion must stop without requesting a model');else check(canonical(live)===canonical(source),'Manuscript suggestion changed during restore');}
  check(exported.data.temporaryTasks.length===(backup.data.temporaryTasks??[]).length,'Restored temporary task count changed');
  for(const source of backup.data.temporaryTasks??[]){const live=exported.data.temporaryTasks.find(x=>x.id===source.id);check(Boolean(live),'Temporary task ID missing');if(source.run?.status==='planning'){check(live.run.status==='failed'&&live.run.error?.code==='restored_interrupted'&&live.version===source.version+1&&live.intentVersion===source.intentVersion+1&&canonical(live.messages)===canonical(source.messages),'Interrupted temporary task must stop without losing messages');}else check(canonical(live)===canonical(source),'Temporary task changed during restore');}
  check(exported.data.runs.length===backup.data.runs.length,'Restored run count changed');
  for(const run of backup.data.runs){const live=exported.data.runs.find(x=>x.id===run.id);check(Boolean(live),'Run ID missing');const interrupted=['planning','ready','running'].includes(run.status);const expected={...run,generation:2,...(interrupted?{status:'failed',error:{code:'restored_interrupted',message:'从备份恢复的未结束场景已停止，不会自动请求模型。'},version:run.version+1}:{})};check(canonical(live)===canonical(expected),'Run changed outside explicit recovery normalization');}
  const repeated=await h.call('POST','/import',{generation:1,operationId,backup});check(repeated.generation===2,'Same import retry must acknowledge original completed import');
  check((await h.call('GET','/export')).generation===2,'Import retry cannot advance generation again');
  const w=await h.call('GET','/world?topics=1');check(w.generation===2,'World uses restored generation');check(providerCalls===0,'Recovery or world read must never call model');
  const expectedActive=backup.data.selves.filter(s=>!s.trashedAt),expectedTrash=backup.data.selves.filter(s=>s.trashedAt);
  const expectedDisplay=expectedActive.map(s=>({...s,...(w.selves.find(x=>x.id===s.id)?.lastLine===''?{lastLine:''}:{})}));check(canonical(byId(w.selves))===canonical(byId(expectedDisplay)),'Restored active self list changed outside conservative display-only lastLine suppression; exact original self data checked in export above');
  check(canonical(byId(w.trashedSelves??[]))===canonical(byId(expectedTrash)),'Restored recycle-bin self list changed');
  const trashIds=new Set(expectedTrash.map(s=>s.id));
  for(const key of ['materials','memories','events','runs','drafts','workspaces','topics'])check(!(w[key]??[]).some(x=>trashIds.has(x.selfId)||key==='runs'&&trashIds.has(x.otherSelfId)),'Default world exposes recycle-bin '+key);
  const oldObjects=h.sql.prepare('SELECT COUNT(*) n FROM island_objects WHERE owner=? AND generation=1').get(h.owner);check(oldObjects.n===before.data.selves.length+before.data.materials.length+before.data.memories.length+before.data.events.length+before.data.runs.length+before.data.drafts.length,'Prior generation recovery rows changed');
  await assert.rejects(()=>h.call('POST','/drafts',{generation:1,operationId:'old-generation-rejected',selfId:'__new__',baseVersion:0,text:'旧代际不得写回'}),e=>e.code==='generation_changed');checks++;
  if(backup.data.selves.length){const s=backup.data.selves[0];await assert.rejects(()=>h.call('GET','/selves/'+s.id+'/history',undefined,{owner:'other-isolated-owner'}),e=>e.status===404);checks++;}
  const second=await h.call('POST','/import',{generation:2,operationId:'backup-second-round-trip',backup:exported});check(second.generation===3,'Second complete-file round trip advances once');
  const exportedTwice=await h.call('GET','/export');for(const key of ['selves','materials','memories','events','drafts','profiles','workspaces','creators','capabilityPackages','capabilityGrants','capabilityBindings','capabilityReviews','manuscripts','topics'])check(canonical(byId(exportedTwice.data[key]))===canonical(byId(exported.data[key])),'Second full round trip changed '+key);
  check(canonical(byId(exportedTwice.data.temporaryTasks))===canonical(byId(exported.data.temporaryTasks)),'Second recovery changed temporary tasks');
  check(canonical(deletionLedger(exportedTwice.materialDeletions))===canonical(deletionLedger(exported.materialDeletions)),'Second round trip changed cross-generation deletion ledger');
  check(providerCalls===0,'Second recovery must not invoke provider');
  return {passed:true,checks,selves:backup.data.selves.length,messagesAndEvents:backup.data.events.length,runs:backup.data.runs.length,scope:'Current actual handlers, isolated SQLite, synthetic authorization/provider boundary; complete original records except explicitly documented run interruption normalization. Not production DB disaster recovery.'};
 }finally{h.cleanup();}
}

async function syntheticBackup(){
 const h=await createIslandHost({owner:'synthetic-recovery-fixture',caller:async body=>{const c=JSON.parse(body.input[1].content);return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(c.kind==='talk'?{blocks:[{kind:'paragraph',text:'这里是合成角色的一句话。',sourceIds:c.materials.filter(x=>x.bodyProvided).map(x=>x.id).slice(0,1),segmentIds:[]}],nextActions:[]}:{sceneNote:'固定合成场景，不是本人事实。',beats:[{actorId:c.actors[0].id,action:'read',target:'books',line:'这里是合成角色的一句话。',reason:'本人明确选择的合成阅读片段。',sourceIds:c.materials.map(x=>x.id).slice(0,1)}]})}]}],usage:{input_tokens:10,output_tokens:5,total_tokens:15}};}});
 try{
  const a=(await h.call('POST','/selves',{generation:1,operationId:'fixture-create-self-A',idea:'合成构想A：保留工作，看看周日阅读的生活。',name:'合成A',place:'atelier'})).self;
  const b=(await h.call('POST','/selves',{generation:1,operationId:'fixture-create-self-B',idea:'合成构想B：看看林间生活。',name:'合成B',place:'garden'})).self;
  await h.call('POST','/materials',{generation:1,operationId:'fixture-material-A',selfId:a.id,catalogId:'kleon-day-job-2012',attitude:'different',notes:'合成说明：资源不同，不采用原作者方向。'});
  const talk=(await h.call('POST','/runs',{generation:1,operationId:'fixture-run-A-talk',selfId:a.id,baseVersion:1,kind:'talk',text:'合成自述：我考虑周日看看书，但尚未决定。',materialIds:[]})).run;
  const source=(await h.call('GET','/world?topics=1')).events.find(e=>e.runId===talk.id&&e.type==='user');
  await h.call('POST','/runs/'+talk.id+'/advance',{generation:1,operationId:'fixture-advance-A',expectedIndex:0});
  const memory=(await h.call('POST','/memories',{generation:1,operationId:'fixture-memory-A',selfId:a.id,sourceEventId:source.id,text:'合成自述：我考虑周日看看书，但尚未决定。',subject:'self',kind:'consideration'})).memory;
  await h.call('PATCH','/memories/'+memory.id,{generation:1,operationId:'fixture-withdraw-A',baseVersion:1,active:false});
  await h.call('POST','/drafts',{generation:1,operationId:'fixture-draft-B',selfId:b.id,text:'合成B尚未发送输入，不能自动发送。',baseVersion:0});
  const current=(await h.call('GET','/world?topics=1')).selves.find(s=>s.id===b.id);
  await h.call('POST','/runs',{generation:1,operationId:'fixture-active-B',selfId:b.id,baseVersion:current.version,kind:'explore',text:'合成演示：看一小段，不是本人经历。',materialIds:[]});
  return await h.call('GET','/export');
 }finally{h.cleanup();}
}
async function selfTest(){
 const b=await syntheticBackup();const result=await verifyIslandBackup(b);let negativeChecks=0;
 const negatives=[['duplicate-id',x=>x.data.selves.push({...x.data.selves[0]})],['missing-memory-source',x=>x.data.memories[0].sourceEventId='does-not-exist'],['changed-memory-source',x=>x.data.events.find(e=>e.id===x.data.memories[0].sourceEventId).text+=' 合成篡改'],['self-memory-from-fiction',x=>{const speech=x.data.events.find(e=>e.type==='speech');x.data.memories[0].sourceEventId=speech.id;x.data.memories[0].sourceHash=createHash('sha256').update(speech.text).digest('hex');}],['stripped-source-hash',x=>delete x.data.memories[0].sourceHash],['stripped-text-origin',x=>delete x.data.memories[0].textOrigin],['non-duet-other-self',x=>{const r=x.data.runs.find(r=>r.kind==='talk');r.otherSelfId=x.data.selves.find(s=>s.id!==r.selfId).id;}],['foreign-beat-actor',x=>{const r=x.data.runs.find(r=>r.kind==='talk');r.beats[0].actorId=x.data.selves.find(s=>s.id!==r.selfId).id;}],['dangling-draft-scope',x=>x.data.drafts[0].selfId='does-not-exist'],['catalog-original-altered',x=>x.data.materials[0].text+=' 合成篡改']];
 for(const [label,change] of negatives){const bad=structuredClone(b);change(bad);const h=await createIslandHost({owner:'negative-'+label});try{const before=await h.call('GET','/export');await assert.rejects(()=>h.call('POST','/import',{generation:1,operationId:'negative-import-'+label,backup:bad}),e=>e.status===400,label);negativeChecks++;const after=await h.call('GET','/export');assert.equal(canonical(after.data),canonical(before.data),label+' must not partially write');assert.equal(after.generation,1);negativeChecks+=2;}finally{h.cleanup();}}
 const sizeHost=await createIslandHost({owner:'utf8-size-boundary-owner'});let utf8Boundary;
 try{const actor=(await sizeHost.call('POST','/selves',{generation:1,operationId:'utf8-size-create-actor',idea:'合成中文容量边界'})).self;const stamp=new Date().toISOString();const stmt=sizeHost.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,1,?,?,?,?,?,?)');for(let i=0;i<300;i++){const e={id:'utf8-size-event-'+i,selfId:actor.id,type:'user',text:'合'.repeat(10000),createdAt:stamp,fictional:true};stmt.run(sizeHost.owner,'event',e.id,actor.id,1,stamp,JSON.stringify(e));}await assert.rejects(()=>sizeHost.call('GET','/export'),e=>e.status===413&&e.code==='backup_limit');negativeChecks++;assert.equal(sizeHost.sql.prepare("SELECT COUNT(*) n FROM island_objects WHERE owner=? AND generation=1 AND kind='event'").get(sizeHost.owner).n,301);negativeChecks++;utf8Boundary={passed:true,sameFailureFixture:'300x10000ChineseEvents',expected:'413 backup_limit without truncation',allEventsPreserved:true};}finally{sizeHost.cleanup();}
 return {...result,negativeChecks,negativeCases:negatives.map(x=>x[0]),utf8Boundary,syntheticFixture:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{const result=process.argv.includes('--self-test')?await selfTest():await verifyIslandBackup(JSON.parse(readFileSync(process.argv[2],'utf8')));console.log(JSON.stringify(result));}catch(e){console.error('Isolated backup verification failed: '+e.message);process.exitCode=1;}}
