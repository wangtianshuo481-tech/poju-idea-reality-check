import assert from 'node:assert/strict';
import {createIslandHost} from './island-test-host.mjs';
import {verifyIslandBackup} from './verify-island-backup.mjs';

// Only the actual current product routes and SQLite are used. Identity and the
// provider boundary are synthetic; nothing contacts production or a real model.
let checks=0;
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const ok=(value,label)=>{assert.ok(value,label);checks++;};
const op=()=>crypto.randomUUID();
const h=await createIslandHost({owner:'synthetic-trash-recovery-owner'});
let providerCalls=0;h.setCaller(async()=>{providerCalls++;throw new Error('Recovery must never call a provider');});
try{
 const profile=(await h.call('POST','/profiles',{generation:1,operationId:op(),label:'合成共用身份，不是真人',roles:[],stage:'',region:'',interests:[],strengths:[],constraints:[],about:'仅供隔离删除与恢复核对。',communication:'gentle',documents:[]})).profile;
 const create=(name,purpose)=>({generation:1,operationId:op(),profileId:profile.id,profileVersion:profile.version,name,idea:purpose,purpose,situationTags:[],situationText:'合成构想：考虑，不是决定；不申请。',situationKind:'imagined',publicTopics:[],autoResearch:false,skills:['situation','history','memory'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'});
 const pairA=await h.call('POST','/workspaces',create('合成回收站A','只讨论A的合成问题'));
 const pairB=await h.call('POST','/workspaces',create('合成回收站B','只讨论B的不同问题'));
 const A=pairA.self,B=pairB.self;
 await h.call('POST','/materials',{generation:1,operationId:op(),selfId:A.id,title:'仅A的材料',text:'A_ONLY_MATERIAL；尚未决定，不代表真实经历。',attitude:'later',notes:'不采用原件方向。'});
 await h.call('POST','/materials',{generation:1,operationId:op(),selfId:B.id,title:'仅B的材料',text:'B_ONLY_MATERIAL，不能串给A。',attitude:'different',notes:''});
 const note=(await h.call('POST','/workspaces/'+pairA.workspace.id+'/notes',{generation:1,operationId:op(),baseVersion:1,text:'合成原句：我只是考虑，还不申请。'})).event;
 await h.call('POST','/memories',{generation:1,operationId:op(),selfId:A.id,sourceEventId:note.id,text:'合成原句：我只是考虑，还不申请。',subject:'scenario',kind:'simulation'});
 await h.call('POST','/drafts',{generation:1,operationId:op(),selfId:A.id,baseVersion:0,text:'A_DRAFT_UNSENT，不得自动发送。'});
 const before=await h.call('GET','/export');
 const trashed=(await h.call('POST','/selves/'+A.id+'/trash',{generation:1,operationId:op(),baseVersion:A.version})).self;
 ok(trashed.trashedAt,'Actual trash route must mark the same self');
 eq(trashed.id,A.id,'Trash preserves identity');
 const archived=await h.call('GET','/export');eq(archived.version,23,'Current complete export preserves review records');
 const world=await h.call('GET','/world');eq(world.selves.map(s=>s.id),[B.id],'Only B remains active');eq(world.trashedSelves.map(s=>s.id),[A.id],'A is recoverable');
 for(const key of ['materials','memories','events','drafts','workspaces'])ok(!world[key].some(x=>x.selfId===A.id),'Trash scope absent from current '+key);
 for(const key of ['materials','memories','events','drafts','workspaces'])for(const old of before.data[key].filter(x=>x.selfId===A.id)){
  const live=archived.data[key].find(x=>(x.id??x.selfId)===(old.id??old.selfId));ok(live,'Soft deletion preserves '+key);
  for(const field of ['text','notes','sourceEventId','subject','kind','profileId','profileSnapshot','purpose','situationText','skills'])if(field in old)eq(live[field],old[field],'Soft deletion does not rewrite '+key+'.'+field);
 }
 const archivedRestore=await verifyIslandBackup(archived);ok(archivedRestore.passed,'Complete recycle-bin backup restores through actual import');
 const toFormat3=backup=>{const b=structuredClone(backup);b.version=3;for(const key of ['productContracts','aiUsageEvidence','materialDeletions','marketEvidence','restoredMarketEvidence'])delete b[key];for(const key of ['timePlans','guidanceChanges','temporaryTasks','temporaryArtifacts','manuscriptSuggestions','manuscripts','topics'])delete b.data[key];return b;};
 const downgraded=toFormat3(archived);ok(downgraded.data.selves.some(s=>s.trashedAt&&s.lifecycleVersion),'Downgrade fixture keeps only the lifecycle fields under test');
 await assert.rejects(()=>h.call('POST','/import',{generation:1,operationId:op(),backup:downgraded}),error=>error.status===400&&error.code==='backup_contract'&&error.message.includes('生命周期字段'),'Trash fields cannot be smuggled into an older backup contract');checks++;
 const withoutLifecycle=toFormat3(archived);for(const self of withoutLifecycle.data.selves){delete self.trashedAt;delete self.lifecycleVersion;}for(const run of withoutLifecycle.data.runs)delete run._lifecycleVersions;
 ok((await verifyIslandBackup(withoutLifecycle)).passed,'Control: the same format3 backup without lifecycle fields restores, so the rejection above comes from the lifecycle rule');
 eq((await h.call('GET','/export')).data,archived.data,'Rejected downgrade cannot partially restore or relabel current records');
 const currentVersion=(await h.call('GET','/world')).trashedSelves.find(s=>s.id===A.id).version;
 const restored=(await h.call('POST','/selves/'+A.id+'/restore',{generation:1,operationId:op(),baseVersion:currentVersion})).self;
 eq(restored.id,A.id,'Restore retains original ID');ok(!restored.trashedAt,'Restore reactivates the self');
 eq((await h.call('GET','/world')).selves.length,2,'Restore does not create a third self');
 const afterRestore=await h.call('GET','/export');
 for(const key of ['materials','memories','events','drafts','workspaces'])for(const old of before.data[key].filter(x=>x.selfId===B.id))eq(afterRestore.data[key].find(x=>(x.id??x.selfId)===(old.id??old.selfId)),old,'A lifecycle leaves B '+key+' unchanged');
 const legacy=structuredClone(before);legacy.version=3;delete legacy.productContracts;delete legacy.aiUsageEvidence;delete legacy.data.timePlans;delete legacy.data.guidanceChanges;delete legacy.data.temporaryTasks;delete legacy.data.temporaryArtifacts;delete legacy.data.manuscriptSuggestions;delete legacy.materialDeletions;delete legacy.data.manuscripts;delete legacy.data.topics;delete legacy.marketEvidence;delete legacy.restoredMarketEvidence;for(const self of legacy.data.selves){delete self.trashedAt;delete self.lifecycleVersion;}
 const legacyRestore=await verifyIslandBackup(legacy);ok(legacyRestore.passed,'Original format3 remains accepted without fabricating trash');
 const trashAgain=(await h.call('POST','/selves/'+A.id+'/trash',{generation:1,operationId:op(),baseVersion:restored.version})).self;
 const preview=await h.call('GET','/selves/'+A.id+'/deletion');eq(preview.canPurge,true,'Independent fixture has no cross-self dependency');eq(preview.sharedProfilesPreserved,true,'Shared original profile is outside deletion');
 const purged=await h.call('DELETE','/selves/'+A.id,{generation:1,operationId:op(),baseVersion:trashAgain.version,confirmName:A.name});eq(purged.deletedSelfId,A.id,'Purge acknowledges only selected self');
 const afterPurge=await h.call('GET','/export');
 ok(!afterPurge.data.selves.some(s=>s.id===A.id),'Purged self absent');
 for(const key of ['materials','memories','events','drafts','workspaces','runs'])ok(!afterPurge.data[key].some(x=>x.selfId===A.id),'Purged own '+key+' absent');
 eq(afterPurge.data.selves.find(s=>s.id===B.id),B,'B itself unchanged');
 eq(afterPurge.data.profiles,[profile],'Shared profile is retained');
 const purgeRestore=await verifyIslandBackup(afterPurge);ok(purgeRestore.passed,'Purge leaves a complete recoverable backup');
 const linked=await createIslandHost({owner:'synthetic-linked-trash-recovery'});let dependencyRestore;
 try{
  const parent=(await linked.call('POST','/selves',{generation:1,operationId:op(),name:'合成分支原点',idea:'仅用于分支关系恢复。'})).self;
  const child=(await linked.call('POST','/selves',{generation:1,operationId:op(),name:'合成独立分支',idea:'保留原点引用，不改写旧来源。',sourceSelfId:parent.id})).self;
  const held=(await linked.call('POST','/selves/'+parent.id+'/trash',{generation:1,operationId:op(),baseVersion:parent.version})).self;
  const linkedPreview=await linked.call('GET','/selves/'+parent.id+'/deletion');eq(linkedPreview.canPurge,false,'A linked child prevents a dangling permanent deletion');
  await assert.rejects(()=>linked.call('DELETE','/selves/'+parent.id,{generation:1,operationId:op(),baseVersion:held.version,confirmName:held.name}),error=>error.status===409&&error.code==='self_referenced');checks++;
  const linkedBackup=await linked.call('GET','/export');eq(linkedBackup.data.selves.find(s=>s.id===child.id).parentId,parent.id,'Blocked purge preserves child relation');
  dependencyRestore=await verifyIslandBackup(linkedBackup);ok(dependencyRestore.passed,'A recycle-bin parent and active child restore with their original relation');
 }finally{linked.cleanup();}
 const capacity=await createIslandHost({owner:'synthetic-trash-total-capacity'});let capacityRestore;
 try{
  // Every write is legal through the product routes: one archived self and
  // eight active selves, each below its individual material limit. The total
  // must remain exportable and restorable rather than inheriting v3's 8-self
  // aggregate limit after a recycle bin was added.
  for(let i=0;i<9;i++){
   const actor=(await capacity.call('POST','/selves',{generation:1,operationId:op(),name:'合成容量'+i,idea:'仅用于回收站与当前资料的总量恢复。'})).self;
   for(let n=0;n<72;n++)await capacity.call('POST','/materials',{generation:1,operationId:op(),selfId:actor.id,title:'合成材料'+n,text:'总量恢复核对，不是真人资料。',attitude:'reference',notes:''});
   if(i===7)await capacity.call('POST','/selves/'+actor.id+'/trash',{generation:1,operationId:op(),baseVersion:actor.version});
  }
  const complete=await capacity.call('GET','/export');eq(complete.data.selves.length,9,'Active capacity is separate from recoverable trash');eq(complete.data.materials.length,648,'Complete export includes archived material');
  const activeWorld=await capacity.call('GET','/world');eq(activeWorld.materials.length,576,'Archived records cannot consume the active material read window');
  capacityRestore=await verifyIslandBackup(complete);ok(capacityRestore.passed,'A legal active plus recycle-bin aggregate restores intact');
 }finally{capacity.cleanup();}
 const replay=await h.call('POST','/workspaces',create('新的合成分身','新操作仍能创建'));ok(replay.self.id!==A.id,'A new deliberate operation is a different self');
 eq(providerCalls,0,'Lifecycle and backup never invoke model');
 console.log(JSON.stringify({passed:true,checks,recycleBinRestoreChecks:archivedRestore.checks,legacy3RestoreChecks:legacyRestore.checks,purgeRestoreChecks:purgeRestore.checks,linkedParentRestoreChecks:dependencyRestore.checks,activeAndTrashAggregateRestoreChecks:capacityRestore.checks,scope:'Actual current handlers and isolated SQLite; synthetic identities/provider. No production writes or real model calls.',realModelCalls:0,productionWrites:0}));
}finally{h.cleanup();}
