// Real account import preview/import against in-memory SQLite. Authored fixtures are engineering cases, not students.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const {KIND}=await import('../../lib/unified/domain.ts');
const {platformMethodCases}=await import('../../lib/unified/platform-method-pack.ts');
let checks=0,serial=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const key=()=>`backup-method-${++serial}`;
const source=await createUnifiedHost({owner:'backup-author'}),target=await createUnifiedHost({owner:'backup-recipient'});
const read=id=>source.ok('GET',`/skills/${id}/delivery`);
async function publish(id,version){
 let v=await read(id);
 for(const item of platformMethodCases()){
  const base={version:v.skill.version,draftHash:v.skill.draftHash};
  const made=await source.ok('POST',`/skills/${id}/delivery/trials`,{...base,case:item},{idem:key()});
  v=await read(id);const row=v.delivery.trials.find(t=>t.id===made.trialId);
  await source.ok('POST',`/skills/${id}/delivery/trials/${row.id}/review`,{...base,trialVersion:row.version,decision:'accept',observation:'Synthetic author engineering review of the actual rule output; no learner outcome claim.'},{idem:key()});
 }
 await source.ok('POST',`/skills/${id}/tests`);v=await read(id);
 await source.ok('POST',`/skills/${id}/confirm`,{hash:v.skill.draftHash,rules:true,rights:true,statement:'Synthetic engineering fixture using platform-authored materials; not verified teacher or learner evidence.'});
 v=await read(id);
 const request={version,changelog:'Synthetic backup validation release',visibility:'private',group:[],acknowledgeRisks:false};
 const preview=await source.ok('POST',`/skills/${id}/release-preview`,request);
 const review=await source.ok('POST',`/skills/${id}/release-review`,{request,reviewHash:preview.reviewHash,statement:'Synthetic author checked the fixed contents, source scope and five rule cases.',confirm:true},{idem:key()});
 return source.ok('POST',`/skills/${id}/publish`,{...request,hash:v.skill.draftHash,reviewId:review.review.id},{idem:key()});
}
const count=host=>host.sql.prepare('SELECT COUNT(*) n FROM u_records').get().n;
try{
 const {skillId:id}=await source.ok('POST','/skills/platform-method',{}, {idem:key()});
 const first=await publish(id,'1.0.0');
 const issue=await source.ok('POST',`/skills/${id}/delivery/feedback`,{versionId:first.versionId,stepId:'reversible-action',observation:'Synthetic self-practice found the stopping condition needs a more explicit time check.',expected:'Clarify the time check and retain reversible actions in the next fixed release.'},{idem:key()});
 let v=await read(id);const draft=structuredClone(v.skill.draft);
 draft.steps.find(s=>s.id==='reversible-action').failure_help+=' Synthetic revision: confirm the available time before choosing the next action.';
 await source.ok('PATCH',`/skills/${id}/draft`,{version:v.skill.version,draft});
 const second=await publish(id,'1.0.1');v=await read(id);
 const feedback=v.delivery.feedback.find(f=>f.id===issue.feedbackId);
 await source.ok('POST',`/skills/${id}/delivery/feedback/${feedback.id}/resolve`,{version:feedback.version,versionId:second.versionId,note:'Synthetic follow-up release changes the stopping guidance and reruns the rule cases.'},{idem:key()});
 const legacy=await source.ok('POST','/skills/drafts',{from:'blank',title:'Incomplete legacy author draft'},{idem:key()});
 const backup=await source.ok('GET','/account/export');
 const row=(file,kind,rowId)=>file.records.find(r=>r.kind===kind&&(!rowId||r.id===rowId));
 eq((await target.ok('POST','/account/import-preview',backup)).problemCount,0,'legitimate creator backup including incomplete legacy draft is valid');
 const cases=[
  ['missing material ids',b=>delete row(b,KIND.skill,id).data.materialIds],
  ['null material ids',b=>row(b,KIND.skill,id).data.materialIds=null],
  ['invalid provenance',b=>row(b,KIND.skill,id).data.provenance={title:'verified_professor'}],
  ['missing draft version',b=>delete row(b,KIND.skill,id).data.draftVersion],
  ['invalid visibility',b=>row(b,KIND.skill,id).data.visibility='public'],
  ['invalid group',b=>row(b,KIND.skill,id).data.group='someone'],
  ['orphan latest version',b=>row(b,KIND.skill,id).data.latestVersionId='missing-version'],
  ['skill row state mismatch',b=>row(b,KIND.skill,id).state='disabled'],
  ['forged draft hash',b=>row(b,KIND.skill,id).data.draftHash='a'.repeat(64)],
  ['contract removal cannot hide malformed skill',b=>{const d=row(b,KIND.skill,id).data;delete d.deliveryContract;d.materialIds=null;}],
  ['contract removal cannot hide malformed fixed version',b=>{delete row(b,KIND.skill,id).data.deliveryContract;for(const r of b.records)if(r.kind===KIND.skillVersion)delete r.data.deliveryReceipt;b.records=b.records.filter(r=>![KIND.skillDeliveryTrial,KIND.skillDeliveryFeedback].includes(r.kind));row(b,KIND.skillVersion,first.versionId).data.guidance.steps=null;}],
  ['null historical test results',b=>row(b,KIND.skillTest).data.results=null],
  ['malformed historical test trace',b=>row(b,KIND.skillTest).data.results[0].trace=null],
  ['delivery category object is not old test category',b=>row(b,KIND.skillTest).data.results[0].category={category:'typical',inferred:false}],
  ['test sequence invalid',b=>row(b,KIND.skillTest).data.n=0],
  ['missing historical test draft version',b=>delete row(b,KIND.skillTest).data.draftVersion],
  ['unrestored blank test hash',b=>row(b,KIND.skillTest).data.contentHash=''],
  ['test parent mismatch',b=>row(b,KIND.skillTest).data.skillId='other-method'],
  ['test orphan parent',b=>{const r=row(b,KIND.skillTest);r.parent_id='missing-method';r.data.skillId='missing-method';}],
  ['feedback source version wrong parent',b=>row(b,KIND.skillVersion,first.versionId).parent_id=legacy.skillId],
  ['feedback step not in fixed source',b=>row(b,KIND.skillDeliveryFeedback).data.stepId='not-a-real-step'],
  ['addressed feedback needs a resolution',b=>row(b,KIND.skillDeliveryFeedback).data.resolution=null],
  ['open feedback cannot have a resolution',b=>{const r=row(b,KIND.skillDeliveryFeedback);r.state='open';r.data.state='open';}],
  ['resolution belongs to another method',b=>row(b,KIND.skillVersion,second.versionId).parent_id=legacy.skillId],
  ['same fixed version is not a revision',b=>row(b,KIND.skillDeliveryFeedback).data.resolution.versionId=first.versionId],
  ['resolution semver must increase',b=>{const d=row(b,KIND.skillVersion,second.versionId).data;d.version='0.9.9';d.guidance.version='0.9.9';}],
  ['resolution must be a fixed published lifecycle',b=>{const r=row(b,KIND.skillVersion,second.versionId);r.state='draft';r.data.state='draft';}],
 ];
 for(const [label,mutate]of cases){
  const forged=structuredClone(backup);mutate(forged);
  const preview=await target.ok('POST','/account/import-preview',forged);
  ok(preview.problemCount>0,label+' rejected by preview');
  eq(preview.canImport,false,label+' cannot import');
  const imported=await target.http('POST','/account/import',{confirm:true,export:forged});
  eq(imported.status,400,label+' rejected by import');
  eq(imported.body.error?.code,'VALIDATION_FAILED',label+' is a validation failure');
  eq(count(target),0,label+' writes no records');
 }
 // A later withdrawal does not erase an earlier addressed decision. Import creates history, not new approval.
 const withdrawn=structuredClone(backup),released=row(withdrawn,KIND.skillVersion,second.versionId),skill=row(withdrawn,KIND.skill,id);
 released.state=released.data.state='withdrawn';released.data.withdrawn={reason:'Synthetic later withdrawal',alternative:null,at:backup.exportedAt};
 skill.state=skill.data.state='withdrawn';
 eq((await target.ok('POST','/account/import-preview',withdrawn)).problemCount,0,'later-withdrawn revision remains valid historical evidence');
 const historyTarget=await createUnifiedHost({owner:'withdrawn-history-restore'});
 try{
  await historyTarget.ok('POST','/account/import',{confirm:true,export:withdrawn});
  const history=await historyTarget.ok('GET',`/skills/${id}/delivery`);
  eq(history.skill.state,'withdrawn','withdrawn method delivery page remains readable');
  eq(history.delivery.feedback[0].resolution.versionId,second.versionId,'withdrawn resolution remains associated');
  eq(history.delivery.feedback[0].restored,true,'historical feedback is visibly restored');
  eq(history.tests.current,null,'withdrawn history does not restore passing test authority');
  eq(history.delivery.ready,false,'withdrawn history cannot count as current delivery approval');
 }finally{historyTarget.cleanup();}
 await target.ok('POST','/account/import',{confirm:true,export:backup});
 const restored=await target.ok('GET',`/skills/${id}/delivery`);
 eq(restored.skill.authorConfirmation,null);eq(restored.tests.current,null);eq(restored.delivery.ready,false);
 ok(restored.delivery.trials.every(t=>!t.current),'imported author trials are historical');
 eq(restored.delivery.feedback[0].restored,true,'feedback is labelled restored');
 eq(restored.delivery.feedback[0].resolution.versionId,second.versionId,'authored resolution history is retained');
 eq((await target.ok('GET',`/skills/${legacy.skillId}`)).skill.draft.title,'Incomplete legacy author draft','legacy draft remains readable');
 const reexport=await target.ok('GET','/account/export'),again=await createUnifiedHost({owner:'second-restore'});
 try{
  eq((await again.ok('POST','/account/import-preview',reexport)).problemCount,0,'restored test history with empty authority hashes can be exported again');
  await again.ok('POST','/account/import',{confirm:true,export:reexport});
  eq((await again.ok('GET',`/skills/${id}/delivery`)).tests.current,null,'second restore still cannot mint current passing tests');
 }finally{again.cleanup();}
 eq(source.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,0);
 eq(target.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,0);
 console.log(JSON.stringify({checks,forgedBackupCases:cases.length,realProviderCalls:0,networkRequests:0,realSQLiteTransactions:true,productionWrites:0}));
}finally{source.cleanup();target.cleanup();}
