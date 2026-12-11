// A03: real API + temporary in-memory SQLite. Every fixture and model reply is synthetic.
// The account delete endpoint below only touches the host's :memory: database.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const {KIND}=await import('../../lib/unified/domain.ts');

let serial=0,checks=0,syntheticCalls=0;
const failures=[],stages=[];
const key=label=>'batch1-backup-'+label+'-'+(++serial);
const eq=(actual,expected,label)=>{checks++;try{assert.deepEqual(actual,expected,label);}catch(e){failures.push({label,message:e.message});}};
const ok=(value,label)=>{checks++;try{assert.ok(value,label);}catch(e){failures.push({label,message:e.message});}};
async function stage(label,fn){try{await fn();stages.push({label,completed:true});}catch(e){failures.push({label,message:e.message});stages.push({label,completed:false});}}
const pin=({kind,id,revision})=>({kind,id,revision});
const rows=(h,owner=h.state.owner)=>h.sql.prepare('SELECT kind,id,parent_id,case_id,version,state,data FROM u_records WHERE owner=? ORDER BY kind,id').all(owner);
const readRow=(h,kind,id)=>{const row=h.sql.prepare('SELECT * FROM u_records WHERE owner=? AND kind=? AND id=?').get(h.state.owner,kind,id);return row?{...row,data:JSON.parse(row.data)}:null;};
const inBackup=(backup,kind,id)=>backup.records.find(row=>row.kind===kind&&row.id===id);
async function setup(owner){
 const h=await createUnifiedHost({owner});
 h.state.env.pojuai='synthetic';h.state.env.ISLAND_ALLOWED_ACCOUNTS=owner;
 const price={model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'Synthetic A03 fixture',checkedOn:'2026-11-20'};
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:100000,monthlyLimit:10000000,updatedAt:null,prices:[price]}});
 h.setDeps({caller:async()=>{
  syntheticCalls++;
  return reply({mode:'explain',explanation:'合成会议稿，待本人核对。',nextAction:'核对责任人。',checkQuestion:'',citations:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[{kind:'summary',title:'合成会议稿',body:'A03-SYNTHETIC-ORIGINAL\n责任人：待核对。'}]});
 }});
 return h;
}
async function choose(h,path,method){const panel=await h.ok('GET',path+'/methods');return h.ok('POST',path+'/methods',{action:'select',version:panel.version,method:pin(method)},{idem:key('select')});}
async function fixture(owner,{background=false,method=true}={}){
 const h=await setup(owner);
 const started=await h.ok('POST','/workspace/start',{text:'请整理本周项目会议纪要，核对责任人。'},{idem:key('start')});await h.drain();
 const path='/workspace/conversations/'+started.thread,panel=await h.ok('GET',path+'/methods');
 let methodA=panel.options.find(m=>m.kind==='guide'&&m.id==='meeting-followup');const methodB=panel.options.find(m=>m.kind==='guide'&&m.id!==methodA?.id);
 assert.ok(methodA&&methodB,'fixture needs two actual platform methods');
 if(method==='owned'){
  const {skillId}=await h.ok('POST','/skills/drafts',{from:'blank',title:'A03 owned synthetic method'},{idem:key('own-method')});
  const guidance={...JSON.parse(await readFile(new URL('../../examples/unified/sample-guidance-skill.json',import.meta.url),'utf8')),is_demo:false,skill_id:skillId,materials:[]};
  const {contentHash}=await import('../../lib/unified/skill-schema.ts'),contentDigest=await contentHash(guidance),versionId='a03-own-fixed-'+(++serial),at=new Date().toISOString();
  const version={skillId,version:guidance.version,guidance,contentHash:contentDigest,state:'published',publishedAt:at,testRunIds:[],withdrawn:null,disabled:null,changelog:'Synthetic fixed-version fixture',system:false,demo:false,visibility:'private'};
  h.sql.prepare('INSERT INTO u_records(owner,kind,id,parent_id,state,created_at,updated_at,data) VALUES(?,?,?,?,?,?,?,?)').run(owner,KIND.skillVersion,versionId,skillId,'published',at,at,JSON.stringify(version));
  h.sql.prepare("UPDATE u_records SET state='published',data=json_set(data,'$.latestVersionId',?,'$.state','published') WHERE owner=? AND kind=? AND id=?").run(versionId,owner,KIND.skill,skillId);
  methodA=(await h.ok('GET',path+'/methods')).options.find(m=>m.kind==='owned'&&m.id===versionId);assert.ok(methodA,'synthetic owned method is actually selectable');
 }
 if(background){
  const contextThread=background==='shared'?'shared':started.thread;
  const current=await h.ok('GET','/workspace/context/'+contextThread);
  const {contextDraft}=await import('../../lib/unified/workspace-context.ts');
  const request={version:current.version,draft:{...contextDraft(current.context),allowAI:true,entries:[{id:'restricted-background',kind:'fact',text:'A03-PRIVATE-BACKGROUND-'+owner,allowAI:true}]},reason:'Synthetic explicitly permitted personal background'};
  const preview=await h.ok('POST','/workspace/context/'+contextThread+'/preview',request);
  await h.ok('POST','/workspace/context/'+contextThread+'/apply',{...request,hash:preview.hash},{idem:key('background')});
 }
 if(method)await choose(h,path,methodA);
 const generated=await h.ok('POST',path,{text:'按刚确认的方法整理会议纪要。',profileVersion:0},{idem:key('generate')});await h.drain();
 const artifactPath=path+'/'+generated.messageId+'/artifacts/0',initial=await h.ok('GET',artifactPath);
 const marker1='A03-MANUAL-UNIQUE-FIRST-'+owner,marker2='A03-MANUAL-UNIQUE-LATEST-'+owner;
 await h.ok('POST',artifactPath+'/revisions',{baseVersion:0,originHash:initial.originHash,title:'手改会议稿',body:initial.body+'\n'+marker1},{idem:key('save-1')});
 await h.ok('POST',artifactPath+'/revisions',{baseVersion:1,originHash:initial.originHash,title:'第二次手改会议稿',body:initial.body+'\n'+marker1+'\n'+marker2},{idem:key('save-2')});
 const saved=await h.ok('GET',artifactPath),backup=await h.ok('GET','/account/export');
 assert.ok(inBackup(backup,KIND.workspaceArtifact,saved.id),'fixture exports the current authorized artifact');
 return{h,path,artifactPath,methodA,methodB,saved,backup,marker1,marker2,messageId:generated.messageId,thread:started.thread};
}
async function clear(h){await h.ok('POST','/account/delete',{phrase:'删除统一工作台数据'});assert.equal(rows(h).length,0,'fixture clears only its synthetic account');}
async function restore(h,backup){const preview=await h.ok('POST','/account/import-preview',backup);assert.equal(preview.problemCount,0,JSON.stringify(preview.problems));assert.equal(preview.canImport,true);return h.ok('POST','/account/import',{confirm:true,export:backup});}
async function expectWithheld(h,f,label){
 const r=await h.http('GET',f.artifactPath);
 ok(r.status>=400,label+' refuses the artifact');ok(!JSON.stringify(r.body).includes(f.marker2),label+' response contains no manual text');
 const snapshots=await h.http('GET',f.artifactPath+'/export-snapshot?revision=2');
 ok(snapshots.status>=400,label+' refuses snapshots');
 const backup=await h.ok('GET','/account/export');
 ok(!backup.records.some(row=>[KIND.workspaceArtifact,KIND.workspaceArtifactRevision].includes(row.kind)&&row.data.messageId===f.messageId),label+' cannot re-export the artifact graph');
}

let main;
await stage('legal historical graph enters export after A→B→A',async()=>{
 main=await fixture('a03-same-owner');
 const {h,path,methodA,methodB,saved}=main;
 await choose(h,path,methodB);await choose(h,path,methodA);
 const switched=await h.http('GET',main.artifactPath);eq(switched.status,200,'A01 prerequisite: switching methods preserves legal history');
 if(switched.status===200)eq(switched.body.data.body,saved.body,'the manual body survives A→B→A');
 main.afterSwitch=await h.ok('GET','/account/export');
 const archived=inBackup(main.afterSwitch,KIND.workspaceArtifact,saved.id);
 ok(!!archived,'A03 exports the saved artifact after a method switch');
 if(archived){eq(archived.data.body,saved.body,'latest manual text is in the account backup');eq(archived.version,2,'the exported current version is two');}
 const revisions=main.afterSwitch.records.filter(r=>r.kind===KIND.workspaceArtifactRevision&&r.parent_id===saved.id);
 eq(revisions.map(r=>r.data.revision).sort((a,b)=>a-b),[0,1,2],'the full original/manual history is exported together');
 ok(JSON.stringify(main.afterSwitch).includes(main.marker1)&&JSON.stringify(main.afterSwitch).includes(main.marker2),'both fixed manual markers enter the backup');
});

await stage('same owner clears and restores IDs, versions, relations, then continues',async()=>{
 assert.ok(main,'main fixture exists');const {h,saved,artifactPath}=main;
 // The pre-switch archive isolates A03 from an unfixed A01 prerequisite; failures above remain visible.
 const backup=inBackup(main.afterSwitch??main.backup,KIND.workspaceArtifact,saved.id)?main.afterSwitch:main.backup;
 main.restoredFromPreSwitch=!inBackup(main.afterSwitch??main.backup,KIND.workspaceArtifact,saved.id);
 const expected=backup.records.filter(r=>[KIND.workspaceMessage,KIND.workspaceArtifact,KIND.workspaceArtifactRevision].includes(r.kind));
 const fingerprints=h.sql.prepare("SELECT data FROM u_settings WHERE owner=? AND name LIKE 'workspace.backup.v1.%'").all(h.state.owner);
 ok(fingerprints.length>0,'a legal account export creates a server-held fingerprint');
 ok(!JSON.stringify(fingerprints).includes(main.marker1)&&!JSON.stringify(fingerprints).includes(main.marker2)&&!JSON.stringify(fingerprints).includes(saved.originalBody),'server fingerprints contain no original or manual body');
 const deletion=await h.ok('GET','/account/deletion-preview');ok(deletion.keeps.some(text=>text.includes('校验指纹')),'deletion preview explicitly discloses retained fingerprints');
 await clear(h);const ledgerBefore=h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,jobsBefore=h.sql.prepare('SELECT COUNT(*) n FROM u_jobs WHERE owner=?').get(h.state.owner).n,callsBefore=syntheticCalls;
 await restore(h,backup);
 for(const before of expected){const after=readRow(h,before.kind,before.id);ok(!!after,'restored '+before.kind+' retains ID '+before.id);if(!after)continue;
  eq([after.parent_id,after.case_id,after.version],[before.parent_id,before.case_id,before.version],'restored '+before.kind+' retains parent/case/version');
  if(before.kind!==KIND.workspaceMessage)eq([after.data.thread,after.data.messageId,after.data.originHash,after.data.body],[before.data.thread,before.data.messageId,before.data.originHash,before.data.body],'artifact identity and complete text remain exact');
 }
 const current=readRow(h,KIND.workspaceArtifact,saved.id);eq(current.data.currentRevisionId,inBackup(backup,KIND.workspaceArtifact,saved.id).data.currentRevisionId,'current revision pointer remains exact');
 eq((await h.ok('GET',main.path+'/methods')).selected,null,'restoring history does not select a method for later execution');
 const context=await h.ok('GET','/workspace/context/'+main.thread);eq(context.context.allowAI,false,'restore does not recreate background AI permission');
 eq(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs WHERE owner=?').get(h.state.owner).n,jobsBefore,'restore creates no jobs');
 eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,ledgerBefore,'restore creates no money authority');eq(syntheticCalls,callsBefore,'restore performs no model calls');
 const restored=await h.http('GET',artifactPath);eq(restored.status,200,'same-owner legal manual history remains usable after restore');
 if(restored.status!==200)return;
 eq(restored.body.data.body,saved.body,'same-owner restore exposes the exact saved manual body');eq(restored.body.data.version,2,'restored current version remains two');
 const history=await h.ok('GET',artifactPath+'/revisions');eq(history.items.map(r=>r.revision),[2,1,0],'all three exact revisions remain addressable');
 eq((await h.ok('GET',artifactPath+'/export-snapshot?revision=1')).text,saved.originalBody+'\n'+main.marker1,'the prior manual revision exports exactly');
 const countBefore=rows(h).length;
 const duplicate=await h.http('POST','/account/import',{confirm:true,export:backup});eq(duplicate.status,400,'a nonempty workspace is not silently mixed with a backup');eq(rows(h).length,countBefore,'a conflicting account restore makes no changes');
 const stale=await h.http('POST',artifactPath+'/revisions',{baseVersion:1,originHash:saved.originHash,title:saved.title,body:'STALE-OVERWRITE'},{idem:key('stale')});eq(stale.status,409,'a stale client cannot overwrite the restored version');
 const continued=saved.body+'\nA03-CONTINUED-AFTER-RESTORE';
 const receipt=await h.ok('POST',artifactPath+'/revisions',{baseVersion:2,originHash:saved.originHash,title:saved.title,body:continued},{idem:key('continue')});eq(receipt.version,3,'continuing the restored artifact appends version three');
 eq((await h.ok('GET',artifactPath)).body,continued,'the continued text is account-saved');eq((await h.ok('GET',artifactPath+'/revisions/2')).body,saved.body,'continuing leaves prior manual version unchanged');
 const again=await h.ok('GET','/account/export');await clear(h);await restore(h,again);const second=await h.http('GET',artifactPath);eq(second.status,200,'a second legitimate export/restore remains usable');if(second.status===200)eq(second.body.data.body,continued,'second restore retains continued body');
});

await stage('cross owner cannot carry historical method authority',async()=>{
 assert.ok(main);const other=await setup('a03-other-owner');try{
  const forged=structuredClone(main.backup);forged.owner=other.state.owner;forged.account=other.state.owner;
  await restore(other,forged);eq((await other.ok('GET',main.path+'/methods')).selected,null,'cross-owner restore creates no current method grant');
  await expectWithheld(other,main,'cross-owner restore with forged owner fields');
 }finally{other.cleanup();}
});

await stage('removing a platform method is only a future configuration change',async()=>{
 const f=await fixture('a03-configuration-owner');try{
  const panel=await f.h.ok('GET',f.path+'/methods');await f.h.ok('POST',f.path+'/methods',{action:'remove',version:panel.version},{idem:key('revoke')});
  eq((await f.h.http('GET',f.artifactPath)).status,200,'removing a platform method retains otherwise legal saved work');
  await clear(f.h);await restore(f.h,f.backup);eq((await f.h.http('GET',f.artifactPath)).status,200,'an earlier legal platform-only backup survives later configuration removal');
 }finally{f.h.cleanup();}
});

for(const background of [true,'shared'])await stage((background==='shared'?'shared':'personal')+' background permission cannot be restored as historical authority',async()=>{
 const f=await fixture('a03-background-'+background,{background});try{
  const fingerprints=f.h.sql.prepare("SELECT data FROM u_settings WHERE owner=? AND name LIKE 'workspace.backup.v1.%'").all(f.h.state.owner);
  eq(fingerprints.length,0,'a background-dependent artifact receives no restore fingerprint');
  const contextThread=background==='shared'?'shared':f.thread,current=await f.h.ok('GET','/workspace/context/'+contextThread);
  const {contextDraft}=await import('../../lib/unified/workspace-context.ts');
  const request={version:current.version,draft:{...contextDraft(current.context),allowAI:false,entries:current.context.entries.map(e=>({...e,allowAI:false}))},reason:'Synthetic real background permission withdrawal'};
  const preview=await f.h.ok('POST','/workspace/context/'+contextThread+'/preview',request);
  await f.h.ok('POST','/workspace/context/'+contextThread+'/apply',{...request,hash:preview.hash},{idem:key('withdraw-background')});
  await expectWithheld(f.h,f,'withdrawn background before restore');
  await clear(f.h);await restore(f.h,f.backup);await expectWithheld(f.h,f,'background-dependent restore');
 }finally{f.h.cleanup();}
});

await stage('pure saved work without a method has the same restore continuity',async()=>{
 const f=await fixture('a03-no-method-owner',{method:false});try{
  await clear(f.h);await restore(f.h,f.backup);
  const current=await f.h.http('GET',f.artifactPath);eq(current.status,200,'a pure task with no adopted method restores');
  if(current.status===200)eq(current.body.data.body,f.saved.body,'a pure task without a method preserves the exact manual body');
 }finally{f.h.cleanup();}
});

await stage('owned method withdrawal cannot acquire authority from an older backup',async()=>{
 const f=await fixture('a03-owned-withdrawal-owner',{method:'owned'});try{
  eq(f.h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE owner=? AND name LIKE 'workspace.backup.v1.%'").get(f.h.state.owner).n,0,'owned-method work receives no pure-task restore fingerprint');
  await f.h.ok('POST','/skill-versions/'+f.methodA.id+'/withdraw',{reason:'Synthetic author withdrawal of the fixed method'});
  await expectWithheld(f.h,f,'withdrawn owned method before restore');
  await clear(f.h);await restore(f.h,f.backup);await expectWithheld(f.h,f,'old backup of withdrawn owned method');
 }finally{f.h.cleanup();}
});

await stage('restored proof fails permanently after later background withdrawal',async()=>{
 const f=await fixture('a03-later-background-owner');try{
  await clear(f.h);await restore(f.h,f.backup);eq((await f.h.http('GET',f.artifactPath)).status,200,'fixture starts with an admitted restored artifact');
  const {contextDraft}=await import('../../lib/unified/workspace-context.ts');
  for(const allowAI of [true,false]){
   const current=await f.h.ok('GET','/workspace/context/'+f.thread),request={version:current.version,draft:{...contextDraft(current.context),allowAI,entries:[{id:'later-background',kind:'fact',text:'LATER-BACKGROUND-NEVER-IN-ORIGINAL',allowAI}]},reason:'Synthetic later background permission '+allowAI};
   const preview=await f.h.ok('POST','/workspace/context/'+f.thread+'/preview',request);
   await f.h.ok('POST','/workspace/context/'+f.thread+'/apply',{...request,hash:preview.hash},{idem:key('later-background')});
   await expectWithheld(f.h,f,'restored proof after background flag '+allowAI);
  }
 }finally{f.h.cleanup();}
});

for(const scope of ['local','shared'])await stage('old pure backup cannot reset later '+scope+' background withdrawal',async()=>{
 const f=await fixture('a03-old-pure-'+scope);try{
  const {contextDraft}=await import('../../lib/unified/workspace-context.ts'),thread=scope==='shared'?'shared':f.thread;
  for(const allowAI of [true,false]){
   const current=await f.h.ok('GET','/workspace/context/'+thread),request={version:current.version,draft:{...contextDraft(current.context),allowAI,entries:[{id:'lifecycle-background',kind:'fact',text:'BACKGROUND-AFTER-OLD-BACKUP',allowAI}]},reason:'Synthetic lifetime background change '+allowAI};
   const preview=await f.h.ok('POST','/workspace/context/'+thread+'/preview',request);
   await f.h.ok('POST','/workspace/context/'+thread+'/apply',{...request,hash:preview.hash},{idem:key('old-pure-lifecycle')});
  }
  eq(f.h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE owner=? AND name LIKE 'workspace.backup.v1.%'").get(f.h.state.owner).n,0,'later '+scope+' privacy change invalidates both graph and read fingerprints');
  await expectWithheld(f.h,f,'later '+scope+' withdrawal before restore');
  await clear(f.h);const preview=await f.h.ok('POST','/account/import-preview',f.backup);eq(preview.readableSavedMessages,0,'old pure backup has no authority after '+scope+' withdrawal');
  await restore(f.h,f.backup);await expectWithheld(f.h,f,'old pure backup after '+scope+' withdrawal');
 }finally{f.h.cleanup();}
});

await stage('a failed context CAS cannot invalidate a valid backup fingerprint',async()=>{
 const f=await fixture('a03-context-cas');try{
  const {contextDraft}=await import('../../lib/unified/workspace-context.ts'),current=await f.h.ok('GET','/workspace/context/'+f.thread);
  const request={version:current.version,draft:{...contextDraft(current.context),allowAI:true},reason:'Synthetic losing background grant'};
  const preview=await f.h.ok('POST','/workspace/context/'+f.thread+'/preview',request),countBefore=f.h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE owner=? AND name LIKE 'workspace.backup.v1.%'").get(f.h.state.owner).n;
  f.h.faults.beforeBatch=()=>{f.h.faults.beforeBatch=null;f.h.sql.prepare('UPDATE u_records SET version=version+1 WHERE owner=? AND kind=? AND id=?').run(f.h.state.owner,KIND.workspaceContext,f.thread);};
  eq((await f.h.http('POST','/workspace/context/'+f.thread+'/apply',{...request,hash:preview.hash},{idem:key('cas-background')})).status,409,'stale context permission update loses the existing CAS');
  eq(f.h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE owner=? AND name LIKE 'workspace.backup.v1.%'").get(f.h.state.owner).n,countBefore,'failed privacy commit rolls back fingerprint deletion');
  await clear(f.h);await restore(f.h,f.backup);eq((await f.h.http('GET',f.artifactPath)).status,200,'a failed privacy commit does not revoke the valid backup');
 }finally{f.h.cleanup();}
});

await stage('a concurrent privacy commit cannot re-create a prepared restore proof',async()=>{
 const f=await fixture('a03-import-privacy-race');try{
  await clear(f.h);eq((await f.h.ok('POST','/account/import-preview',f.backup)).readableSavedMessages,1,'preview can observe a valid fingerprint before the race');
  const {contextDraft}=await import('../../lib/unified/workspace-context.ts');let raced=false;
  f.h.faults.beforeBatch=async()=>{
   f.h.faults.beforeBatch=null;const current=await f.h.ok('GET','/workspace/context/shared');
   const request={version:current.version,draft:{...contextDraft(current.context),allowAI:true,entries:[{id:'concurrent-shared',kind:'fact',text:'CONCURRENT-PRIVATE-BACKGROUND',allowAI:true}]},reason:'Synthetic separate client changes privacy after import preparation'};
   const preview=await f.h.ok('POST','/workspace/context/shared/preview',request);
   await f.h.ok('POST','/workspace/context/shared/apply',{...request,hash:preview.hash},{idem:key('concurrent-import-privacy')});raced=true;
  };
  const imported=await f.h.http('POST','/account/import',{confirm:true,export:f.backup});ok(raced,'the privacy commit actually occurred between import preparation and its first write');
  eq(f.h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE owner=? AND name LIKE 'workspace.backup.v1.%'").get(f.h.state.owner).n,0,'an invalidated graph cannot be followed by a newly minted read proof');
  if(imported.status<300)await expectWithheld(f.h,f,'import after concurrent privacy invalidation');else ok(imported.status>=400,'the racing import safely refuses to complete');
 }finally{f.h.cleanup();}
});

for(const [name,mutate]of[
 ['forged grant identity',backup=>{for(const r of backup.records)if(r.kind===KIND.workspaceMessage&&r.data.taskMethod)r.data.taskMethod.grantId='forged-grant-identity';}],
 ['unavailable guide revision',backup=>{for(const r of backup.records)if(r.kind===KIND.workspaceMessage&&r.data.taskMethod)r.data.taskMethod.revision='obsolete:zh:'+'0'.repeat(64);}],
 ['structurally valid modified artifact graph',backup=>{for(const r of backup.records)if(r.kind===KIND.workspaceArtifact||r.kind===KIND.workspaceArtifactRevision&&r.data.revision===2)r.data.body+='\nUNTRUSTED-FILE-EDIT';}],
])await stage(name+' cannot recover authority',async()=>{
 const f=await fixture('a03-'+name.replaceAll(' ','-'));try{
  const forged=structuredClone(f.backup);mutate(forged);await clear(f.h);
  const result=await f.h.http('POST','/account/import',{confirm:true,export:forged});
  if(result.status>=400){ok(true,name+' import refuses the invalid authority');eq(rows(f.h).length,0,name+' rejected import leaves no records');}
  else await expectWithheld(f.h,f,name+' imported history');
 }finally{f.h.cleanup();}
});

main?.h.cleanup();
console.log(JSON.stringify({checks,failures,stages,usedPreSwitchArchiveToIsolateA03:main?.restoredFromPreSwitch??null,syntheticProviderCalls:syntheticCalls,realProviderCalls:0,networkRequests:0,realSQLiteTransactions:true,productionWrites:0,notCovered:['real sign-in/browser/multiple physical devices','real provider output quality','shared method withdrawal and source-material revocation','server-state loss / backup portability across server replacement']}));
if(failures.length)process.exitCode=1;
