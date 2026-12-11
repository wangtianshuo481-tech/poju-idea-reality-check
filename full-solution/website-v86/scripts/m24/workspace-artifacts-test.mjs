// Actual API, SQLite transactions, account export/import and model-context integration; no external network or paid model.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const {KIND}=await import('../../lib/unified/domain.ts');
const {get,commit}=await import('../../lib/server/unified/db.ts');
const {emptyStudentProfile}=await import('../../lib/unified/student-admissions.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const h=await createUnifiedHost({owner:'artifact-owner'}),ctx=()=>({db:h.db,owner:h.state.owner,account:h.state.owner,demo:false,lang:'zh',env:h.state.env,requestId:'artifact-fixture',deps:h.state.deps});
h.state.env.pojuai='synthetic-key';const calls=[];
await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:1000000,monthlyLimit:20000000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'Synthetic fixture price',checkedOn:'2026-11-19'}]}});
h.setDeps({caller:async body=>{calls.push(JSON.parse(body.input.at(-1).content));return reply({mode:'explain',explanation:'合成邮件草稿。',nextAction:'请核对本人经历。',checkQuestion:'',citations:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[{kind:'email',title:'合成联系邮件',body:'Original\nStudent facts only.'}]});}});
await h.ok('PUT','/workspace/profile',{version:0,profile:{...emptyStudentProfile(),allowAI:true}},{idem:'artifact-profile-grant'});
const thread='/workspace/conversations/general';
const start=await h.ok('POST',thread,{text:'Write a synthetic email',profileVersion:1},{idem:'artifact-first-model'});await h.drain();
eq(calls.length,1,'fixture uses exactly one synthetic model reply');
const path=thread+'/'+start.messageId+'/artifacts/0';
const original=await h.ok('GET',path);eq(original.version,0,'old generated messages need no migration/write');eq(original.body,'Original\nStudent facts only.');
eq(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE kind=?').get(KIND.workspaceArtifact).n,0,'GET never creates a saved artifact');
const beforeCalls=calls.length,beforeJobs=h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n,beforeLedger=h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n;
const edit={baseVersion:0,originHash:original.originHash,title:original.title,body:'  私の修正版\n\n保持空白  '};
const saved=await h.ok('POST',path+'/revisions',edit,{idem:'artifact-save-one'});eq(saved.version,1);ok(!('body'in saved)&&!('title'in saved),'idempotent operation receipts never cache derived text');
eq(await h.ok('POST',path+'/revisions',edit,{idem:'artifact-save-one'}),saved,'lost acknowledgement replays exactly one version');
eq((await h.http('POST',path+'/revisions',{...edit,body:'Different'},{idem:'artifact-save-one'})).status,409,'same key different input rejected');
const current=await h.ok('GET',path);eq(current.body,edit.body,'second client gets exact whitespace-preserving saved body');eq(current.version,1);
eq((await h.ok('GET',thread+'/artifacts')).items[0].body,edit.body,'independent result list shows the saved text');
const two=await h.ok('POST',path+'/revisions',{...edit,baseVersion:1,body:'Second reviewed version'},{idem:'artifact-save-two'});eq(two.version,2);
eq((await h.http('POST',path+'/revisions',{...edit,baseVersion:1,body:'Stale second client'},{idem:'artifact-stale-client'})).status,409,'stale client cannot overwrite a newer edit');
eq((await h.ok('GET',path+'/revisions/1')).body,edit.body,'exact immutable version remains readable after later saves');
eq((await h.http('GET',path+'/revisions/999')).status,404);
let history=await h.ok('GET',path+'/revisions');eq(history.items.map(x=>x.revision),[2,1,0],'original plus immutable manual revisions');
await h.ok('POST',path+'/restore',{baseVersion:2,originHash:original.originHash,revision:1},{idem:'artifact-restore-first'});
eq((await h.ok('GET',path)).body,edit.body);history=await h.ok('GET',path+'/revisions');eq(history.items.map(x=>x.revision),[3,2,1,0],'restore appends and preserves the version it replaced');eq(history.items[0].restoredFrom,1);
await h.ok('POST',path+'/restore',{baseVersion:3,originHash:original.originHash,revision:0},{idem:'artifact-restore-original'});eq((await h.ok('GET',path)).body,original.body);
eq((await h.http('GET',path,undefined,{owner:'other-owner'})).status,404,'other account cannot read guessed origin');
eq((await h.http('GET',path,undefined,{demo:true})).status,404,'demo and real artifacts stay isolated');
eq((await h.http('GET',thread+'/other-id/artifacts/0')).status,404);eq((await h.http('GET',thread+'/'+start.messageId+'/artifacts/9')).status,400);
eq((await h.http('POST',path+'/revisions',{...edit,baseVersion:4,originHash:'a'.repeat(64)},{idem:'artifact-wrong-origin'})).status,409,'forged original hash rejected');
eq((await h.http('POST',path+'/revisions',{...edit,baseVersion:4,body:'x'.repeat(12001)},{idem:'artifact-too-long'})).status,400,'maximum editable body enforced');
eq((await h.http('POST',path+'/restore',{baseVersion:4,originHash:original.originHash,revision:900},{idem:'artifact-no-revision'})).status,404);
// Force a source-message version change immediately before the batch; no pointer or immutable history may commit.
const countBefore=h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE kind=?').get(KIND.workspaceArtifactRevision).n;
h.faults.beforeBatch=async ss=>{if(ss.some(s=>s.v.includes(KIND.workspaceArtifact))){h.faults.beforeBatch=null;h.sql.prepare('UPDATE u_records SET version=version+1 WHERE owner=? AND kind=? AND id=?').run(h.state.owner,KIND.workspaceMessage,start.messageId);}};
eq((await h.http('POST',path+'/revisions',{...edit,baseVersion:4,body:'Must roll back'},{idem:'artifact-origin-race'})).status,409,'source race rejects whole transaction');
eq((await h.ok('GET',path)).version,4);eq(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE kind=?').get(KIND.workspaceArtifactRevision).n,countBefore,'no orphan revision after atomic guard failure');
// More than one history page, with all old revisions still readable.
for(let v=4;v<23;v++)await h.ok('POST',path+'/revisions',{...edit,baseVersion:v,body:'Version '+(v+1)},{idem:'artifact-page-'+v});
history=await h.ok('GET',path+'/revisions');eq(history.items.length,20);eq(history.nextOffset,20);const older=await h.ok('GET',path+'/revisions?offset=20');eq(older.items.at(-1).revision,0);eq(older.nextOffset,null);
const backup=await h.ok('GET','/account/export');ok(backup.records.some(r=>r.kind===KIND.workspaceArtifactRevision&&r.data.body===edit.body),'authorized account export contains revision contents');
const imported=await createUnifiedHost({owner:'imported-owner'});const preview=await imported.ok('POST','/account/import-preview',backup);eq(preview.problems?.length??0,0,'exported revision graph passes strict import validation');
const forged=structuredClone(backup);forged.records.find(r=>r.kind===KIND.workspaceArtifact).data.currentRevisionId='foreign-revision';const invalid=await imported.ok('POST','/account/import-preview',forged);ok(invalid.problems.length>0,'forged revision pointer rejected');
await imported.ok('POST','/account/import',{confirm:true,export:backup});
eq(imported.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE kind=?').get(KIND.workspaceArtifactRevision).n,24,'account restore retains immutable history');
eq((await imported.http('GET',path)).status,409,'backup restore never restores source or model authorization');
// Saved student text reaches subsequent model context rather than the immutable original.
await h.ok('POST',thread,{text:'Revise my previous saved draft',profileVersion:1},{idem:'artifact-context-call'});await h.drain();ok(calls.at(-1).previous.some(x=>x.deliverables.some(d=>d.body==='Version 23')),'later AI receives current account-saved text');
// A user edit during generation invalidates the generated reply's pinned draft snapshot.
h.setDeps({caller:async body=>{calls.push(JSON.parse(body.input.at(-1).content));await h.ok('POST',path+'/revisions',{...edit,baseVersion:23,body:'Human edit during generation'},{idem:'artifact-model-race-edit'});return reply({mode:'explain',explanation:'Synthetic stale result',nextAction:'',checkQuestion:'',citations:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[{kind:'email',title:'Must not deliver',body:'Based on outdated text'}]});}});
const raced=await h.ok('POST',thread,{text:'Synthetic generation race',profileVersion:1},{idem:'artifact-model-race'});await h.drain();
const stale=(await h.ok('GET',thread)).messages.find(m=>m.id===raced.messageId);ok(stale.state!=='ready'&&!stale.deliverables.length,'old model context cannot publish after a student save');eq((await h.ok('GET',path)).body,'Human edit during generation','new student version survives the model race');
// Results remain discoverable after the recent-50-chat window.
const message=await get(ctx(),KIND.workspaceMessage,start.messageId);const copies=[];
for(let n=0;n<55;n++)copies.push({kind:KIND.workspaceMessage,id:'older-window-'+String(n).padStart(3,'0'),parentId:'general',state:'ready',data:{...message.data,question:'Synthetic later message '+n,jobId:null}});
await commit(ctx(),{create:copies});let next=0,found=false,pages=0;
do{const p=await h.ok('GET',thread+'/artifacts?offset='+next);found ||=p.items.some(x=>x.messageId===start.messageId);next=p.nextOffset;pages++;}while(next!==null);
ok(found&&pages===3,'all generated results can be found across independent bounded pages');
// Ordinary personal edits preserve archived work without reusing it as current AI evidence.
await h.ok('PUT','/workspace/profile',{version:1,profile:{...emptyStudentProfile(),allowAI:true,constraints:'My circumstances have changed'}},{idem:'artifact-update-profile'});
const archived=await h.ok('GET',path);eq(archived.body,'Human edit during generation');eq(archived.contextCurrent,false,'old facts are explicitly historical');
const historicalExport=await h.ok('GET','/account/export');ok(historicalExport.records.some(r=>r.kind===KIND.workspaceArtifact),'ordinary profile edits keep saved work exportable');
const historicalPreview=await imported.ok('POST','/account/import-preview',historicalExport);eq(historicalPreview.problems?.length??0,0,'historical backup retains the original message required by its revisions');
await h.ok('POST',path+'/revisions',{...edit,baseVersion:24,body:'Preserved after profile edit'},{idem:'artifact-after-profile-change'});
eq((await h.ok('GET',path)).body,'Preserved after profile edit');
// Explicit profile AI-grant revocation hides every independent revision and excludes bodies from account export.
await h.ok('PUT','/workspace/profile',{version:2,profile:emptyStudentProfile()},{idem:'artifact-revoke-profile'});
eq((await h.http('GET',path)).status,409);eq((await h.http('GET',path+'/revisions')).status,409);eq((await h.http('POST',path+'/revisions',{...edit,baseVersion:23},{idem:'artifact-after-revoke'})).status,409);
eq((await h.ok('GET',thread+'/artifacts')).items,[],'stale derivative list is withheld');
const redacted=await h.ok('GET','/account/export');ok(!redacted.records.some(r=>[KIND.workspaceArtifact,KIND.workspaceArtifactRevision].includes(r.kind)),'account export cannot leak independent historical bodies after revocation');
const replay=await h.ok('POST',path+'/revisions',edit,{idem:'artifact-save-one'});ok(!('body'in replay),'old op replay cannot bypass current source redaction');
eq(calls.length,3,'all saves/history/restores/export do not call a model');eq(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n,beforeJobs+2,'only explicit followup requests add jobs');eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,beforeLedger+2,'only explicit followup requests add model usage');
await h.ok('POST','/account/delete',{phrase:'删除统一工作台数据'});eq(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind IN (?,?)').get(h.state.owner,KIND.workspaceArtifact,KIND.workspaceArtifactRevision).n,0,'account deletion removes artifact pointers and history');
imported.cleanup();h.cleanup();console.log('workspace artifact lifecycle:',checks,'checks passed');
