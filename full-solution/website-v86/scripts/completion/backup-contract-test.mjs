import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdtempSync,symlinkSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

// Actual HTTP/service/SQLite. All identities, text and provider results are synthetic.
let checks=0,requests=0,calls=0;const id=()=>crypto.randomUUID(),hash=text=>createHash('sha256').update(text).digest('hex');
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;},ok=(value,label)=>{assert.ok(value,label);checks++;};
const operation=extra=>({generation:1,operationId:id(),...extra});
const text='合成PDF原文：仍未确定，不接受周末，每周最多三小时。';
const provenance={version:1,format:'pdf',fileHash:hash('synthetic original bytes'),parser:{name:'pdfjs',version:'synthetic-test'},pageCount:2,pages:[{page:1,status:'text',characters:text.length,textHash:hash(text)},{page:2,status:'empty',characters:0}],segments:[{id:'page-one',page:1,start:0,end:text.length,outputStart:0,outputEnd:text.length,textHash:hash(text)}],knownLimitations:['text_only','images_not_read','tables_not_structured','original_file_not_stored']};
const h=await createIslandHost({owner:'completion-backup-owner',caller:async body=>{calls++;const context=JSON.parse(body.input[1].content),segment=context.sourceSegments?.[0],creatorSource=context.creatorSources?.[0];return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:creatorSource?'  合成创作者原文答复。\n':'合成建议：保持尚未确定的状态，继续核对所选原文。',sourceIds:segment?[segment.sourceId]:creatorSource?[creatorSource.id]:[],segmentIds:segment?[segment.id]:[]}],nextActions:['review_sources']})}]}],usage:{input_tokens:10,output_tokens:10,total_tokens:20}};}});
const snapshot=host=>JSON.stringify(['island_owners','island_objects','island_operations','island_quota','island_material_deletions'].map(table=>host.sql.prepare('SELECT * FROM '+table+' ORDER BY 1,2').all()));
async function http(host,method,path,body,status=200){requests++;const result=await host.http(method,path,body),value=await result.json();eq(result.status,status,JSON.stringify(value.error));return value;}
try{
 const profileInput={label:'合成身份',roles:[],stage:'',region:'',interests:[],strengths:[],constraints:[],about:'仅用于隔离恢复',communication:'natural',documents:[{id:'synthetic-pdf-document',name:'合成确认.pdf',text,hash:hash(text),characters:text.length,origin:'owner_confirmed_text',createdAt:new Date().toISOString(),provenance}]};
 const profile=(await http(h,'POST','/profiles',operation(profileInput))).profile;
 const creation=operation({profileId:profile.id,profileVersion:profile.version,name:'合成甲',idea:'保留原文与出处',purpose:'隔离备份验证',situationTags:[],situationText:'',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',initialMaterials:[{clientItemId:'initial-pdf',title:'合成PDF',text,provenance}]});
 const created=await http(h,'POST','/workspaces',creation),A=created.self,material=created.initialMaterialBatch.materials[0];eq(material.provenance,provenance);eq(created.workspace.profileSnapshot.documents[0].provenance,provenance);
 const receipt=await http(h,'GET',`/workspaces/operations/${creation.operationId}?generation=1&requestHash=${await (await import(pathToFileURL(join(h.dir,'studio-types.mjs')).href)).creationRequestHash(creation)}`);ok(receipt.found,'Creation receipt supports confirmed provenance');
 const B=(await http(h,'POST','/selves',operation({name:'合成乙',idea:'不得混入甲的依据'}))).self;
 const foreign=(await http(h,'POST','/materials',operation({selfId:B.id,title:'乙原件',text:'合成其他分身材料'}))).material;
 const topic=(await http(h,'POST',`/selves/${A.id}/topics`,operation({title:'合成独立话题'}))).topic;
 const run=(await http(h,'POST','/runs',operation({selfId:A.id,baseVersion:A.version,topicId:topic.id,topicEpoch:topic.epoch,kind:'talk',text:'按选择的确认原文给建议。',materialIds:[material.id],skillId:'writing',capabilityPolicy:'none'}))).run;
 eq(run.status,'ready');eq(run.replyEvidence.contract,'blocks_v3');eq(run.sourceSegments[0].page,1);eq(run.sourceSegments[0].sourceId,material.id);eq(run.contextReceipt.materials[0].hash,hash(text));
 await http(h,'POST',`/runs/${run.id}/advance`,operation({expectedIndex:0}));
 const initialEvents=(await http(h,'GET','/world?topics=1')).events,firstInput=initialEvents.find(value=>value.runId===run.id&&value.type==='user'),firstSpeech=initialEvents.find(value=>value.runId===run.id&&value.type==='speech');
 const memory=(await http(h,'POST','/memories',operation({selfId:A.id,sourceEventId:firstInput.id,text:firstInput.text,subject:'self',kind:'consideration'}))).memory;
 const currentA=async()=>((await http(h,'GET','/world?topics=1')).selves.find(value=>value.id===A.id));
 const selection=(await http(h,'POST','/runs',operation({selfId:A.id,baseVersion:(await currentA()).version,topicId:topic.id,topicEpoch:topic.epoch,kind:'talk',text:`请参考这条已保存原话（记录 ${firstInput.id}）：\n${firstInput.text}`,materialIds:[material.id],capabilityPolicy:'none'}))).run;
 eq(selection.contextReceipt.selectedHistory,[{id:firstInput.id,hash:hash(firstInput.text),chars:firstInput.text.length}]);eq(selection.contextReceipt.memories[0].version,memory.version);ok(selection.contextReceipt.history.length>0);await http(h,'POST',`/runs/${selection.id}/advance`,operation({expectedIndex:0}));
 const revision=(await http(h,'POST','/runs',operation({selfId:A.id,baseVersion:(await currentA()).version,topicId:topic.id,topicEpoch:topic.epoch,kind:'talk',text:`请继续修改这份成果（原记录 ${firstSpeech.id}）：\n${firstSpeech.text}`,materialIds:[],capabilityPolicy:'none'}))).run;
 eq(revision.status,'ready');eq(revision.contextReceipt.revision.targets[0].id,firstSpeech.id);ok(revision.contextReceipt.revision.ownerInputs.some(value=>value.id===firstInput.id));await http(h,'POST',`/runs/${revision.id}/advance`,operation({expectedIndex:0}));
 let backup=await http(h,'GET','/export');eq(backup.version,23);eq(backup.materialDeletions,[]);const stored=backup.data.runs.find(value=>value.id===run.id);eq(stored.replyEvidence,run.replyEvidence);eq(stored.sourceSegments,run.sourceSegments);eq(stored.contextReceipt,run.contextReceipt);
 const recoveryCalls=calls,recovery=await verifyIslandBackup(backup);ok(recovery.passed);eq(calls,recoveryCalls,'Complete recovery never requests another model response');
 const badHost=await createIslandHost({owner:'completion-backup-negatives'});let negativeCases=0;
 const target=b=>b.data.runs.find(value=>value.id===run.id),manifest=b=>b.data.materials.find(value=>value.id===material.id).provenance;
 const negatives=[
  ['missing-v12-ledger',b=>delete b.materialDeletions],
  ['unknown-envelope',b=>b.hiddenAuthority=true],
  ['pdf-output-offset',b=>manifest(b).segments[0].outputStart=1],
  ['pdf-output-hash',b=>manifest(b).segments[0].textHash='0'.repeat(64)],
  ['pdf-missing-page',b=>manifest(b).pages.pop()],
  ['pdf-extra-original-body',b=>manifest(b).originalBytes='forbidden duplicate source'],
  ['profile-provenance-hash',b=>b.data.profiles[0].documents[0].provenance.segments[0].textHash='0'.repeat(64)],
  ['snapshot-provenance-offset',b=>b.data.workspaces[0].profileSnapshot.documents[0].provenance.segments[0].outputEnd--],
  ['receipt-input-hash',b=>target(b).contextReceipt.input.hash='0'.repeat(64)],
  ['receipt-context-hash',b=>target(b).contextReceipt.contextHash='0'.repeat(64)],
  ['receipt-future-actor',b=>target(b).contextReceipt.actors[0].version=1000],
  ['receipt-other-actor',b=>target(b).contextReceipt.actors[0].id=B.id],
  ['receipt-unknown-body',b=>target(b).contextReceipt.text='duplicate private text'],
  ['receipt-material-hash',b=>target(b).contextReceipt.materials[0].hash='0'.repeat(64)],
  ['receipt-material-version',b=>target(b).contextReceipt.materials[0].version=1000],
  ['receipt-foreign-material',b=>target(b).contextReceipt.materials[0].id=foreign.id],
  ['receipt-foreign-history',b=>{const event=b.data.events.find(value=>value.selfId===B.id);target(b).contextReceipt.history.push({id:event.id,type:event.type,hash:hash(event.text),chars:event.text.length});}],
  ['receipt-other-topic-history',b=>{const event=b.data.events.find(value=>value.selfId===A.id&&!value.topicId);target(b).contextReceipt.history.push({id:event.id,type:event.type,hash:hash(event.text),chars:event.text.length});}],
  ['receipt-selection-unbound',b=>{const r=b.data.runs.find(value=>value.id===selection.id);b.data.events.find(value=>value.id===r._inputEventId).sourceIds=[];}],
  ['receipt-selection-hash',b=>b.data.runs.find(value=>value.id===selection.id).contextReceipt.selectedHistory[0].hash='0'.repeat(64)],
  ['receipt-memory-hash',b=>b.data.runs.find(value=>value.id===selection.id).contextReceipt.memories[0].hash='0'.repeat(64)],
  ['receipt-memory-future-version',b=>b.data.runs.find(value=>value.id===selection.id).contextReceipt.memories[0].version=1000],
  ['receipt-revision-target-hash',b=>b.data.runs.find(value=>value.id===revision.id).contextReceipt.revision.targets[0].hash='0'.repeat(64)],
  ['receipt-revision-input-hash',b=>b.data.runs.find(value=>value.id===revision.id).contextReceipt.revision.ownerInputs[0].hash='0'.repeat(64)],
  ['reply-block-hash',b=>target(b).replyEvidence.blocks[0].textHash='0'.repeat(64)],
  ['reply-block-uncovered',b=>target(b).replyEvidence.blocks[0].end--],
  ['reply-unknown-segment',b=>target(b).replyEvidence.blocks[0].segmentIds=['seg_'+'0'.repeat(32)]],
  ['reply-source-union',b=>target(b).replyEvidence.blocks[0].sourceIds=[]],
  ['new-receipt-result-without-evidence',b=>delete target(b).replyEvidence],
  ['new-receipt-without-segment-whitelist',b=>delete target(b).sourceSegments],
  ['segment-id-forgery',b=>target(b).sourceSegments[0].id='seg_'+'0'.repeat(32)],
  ['segment-page-forgery',b=>target(b).sourceSegments[0].page=2],
  ['segment-text-forbidden',b=>target(b).sourceSegments[0].text='duplicate original body'],
  ['segment-receipt-removed',b=>delete target(b).contextReceipt],
  ['v11-new-fields-smuggled',b=>{b.version=11;delete b.materialDeletions;}]
 ];
 try{await http(badHost,'GET','/export');const before=snapshot(badHost);for(const [label,mutate]of negatives){const bad=structuredClone(backup);mutate(bad);await http(badHost,'POST','/import',operation({backup:bad}),400);eq(snapshot(badHost),before,label+' rejects without partial writes');negativeCases++;}}finally{badHost.cleanup();}
 // Updating mutable source metadata keeps the original supplied segment receipt inert.
 await http(h,'PATCH',`/materials/${material.id}`,operation({baseVersion:material.version,notes:'合成后续备注'}));
 await http(h,'PATCH',`/memories/${memory.id}`,operation({baseVersion:memory.version,active:false}));
 backup=await http(h,'GET','/export');const historicalRecovery=await verifyIslandBackup(backup);ok(historicalRecovery.passed);eq(backup.data.runs.find(value=>value.id===run.id).sourceSegments,run.sourceSegments);

 // Creator entity IDs retain their existing limits; only composed source
 // reference IDs receive a wider bound in response and backup metadata.
 const capability=await import(pathToFileURL(join(h.dir,'capabilities.mjs')).href),reliability=await import(pathToFileURL(join(h.dir,'reply-reliability.mjs')).href),continuity=await import(pathToFileURL(join(h.dir,'continuity-types.mjs')).href);
 const sourceId='s'.repeat(50),source={id:sourceId,title:'最长合法合成来源',kind:'document',text:'合成不可变方法参考',hash:hash('合成不可变方法参考'),readStatus:'provided_text'},method={id:'editing',name:'合成方法',description:'核对原话',appliesTo:'需要时',inputs:'一段文字',steps:['保留原条件'],output:'建议',limits:'不是本人',sourceIds:[sourceId],dependencies:['conversation'],needsUserMaterial:false},content={name:'合成长来源方法包',description:'隔离验证',audience:'合成测试',creatorName:'合成作者',sharedSourceIds:[],sources:[source],methods:[method],priceYen:0,license:'合成测试许可'};
 eq(capability.capabilitySourceSchema.safeParse({...source,id:'s'.repeat(51)}).success,false,'Entity source IDs remain max50');
 let pack=(await http(h,'POST','/capabilities/packages',operation({content}))).package;const released=await http(h,'POST',`/capabilities/packages/${pack.id}/release`,operation({baseVersion:pack.version,visibility:'private',reviewed:true}));pack=released.package;const release=released.release,grant=(await http(h,'POST',`/capabilities/packages/${pack.id}/acquire`,operation({releaseId:release.id,mode:'free'}))).grant,binding=(await http(h,'POST','/capabilities/bindings',operation({selfId:B.id,packageId:pack.id,releaseId:release.id,grantId:grant.id,baseVersion:0,enabled:true}))).binding;
 const creatorRun=(await http(h,'POST','/runs',operation({selfId:B.id,baseVersion:B.version,kind:'talk',text:'按明确方法核对。',materialIds:[],capability:{bindingId:binding.id,skillId:method.id},capabilityPolicy:'auto'}))).run;eq(creatorRun.status,'ready');eq(creatorRun.beats[0].line,'  合成创作者原文答复。\n','Reply bytes retain leading spaces and trailing newline through full restore');const composed='cap-'+release.id+'-'+sourceId;eq(creatorRun.replyEvidence.blocks[0].sourceIds,[composed]);await http(h,'POST',`/runs/${creatorRun.id}/advance`,operation({expectedIndex:0}));
 const creatorBackup=await http(h,'GET','/export'),creatorStored=creatorBackup.data.runs.find(value=>value.id===creatorRun.id),creatorSpeech=creatorBackup.data.events.find(value=>value.runId===creatorRun.id&&value.type==='speech');eq(creatorStored.contextReceipt.creatorSources[0].id,composed);eq((await verifyIslandBackup(creatorBackup)).passed,true);
 const sources=await http(h,'GET',`/selves/${B.id}/sources?generation=1&eventId=${creatorSpeech.id}`);ok(JSON.stringify(sources).includes(source.text),'Composed IDs still resolve authorized creator source detail');
 const longest='c'.repeat(145),tooLong='c'.repeat(146);eq(capability.capabilityUseSchema.safeParse({...creatorStored.capability,sourceIds:[longest]}).success,true);eq(capability.capabilityUseSchema.safeParse({...creatorStored.capability,sourceIds:[tooLong]}).success,false);
 eq(reliability.replyBlockSchema.safeParse({kind:'paragraph',text:'合成',sourceIds:[longest],segmentIds:[]}).success,true);eq(reliability.replyBlockSchema.safeParse({kind:'paragraph',text:'合成',sourceIds:[tooLong],segmentIds:[]}).success,false);
 const receiptLong={...creatorStored.contextReceipt,creatorSources:[{id:longest,hash:hash(source.text),chars:source.text.length}]};eq(continuity.contextReceiptSchema.safeParse(receiptLong).success,true);eq(continuity.contextReceiptSchema.safeParse({...receiptLong,creatorSources:[{...receiptLong.creatorSources[0],id:tooLong}]}).success,false);

 // The live batch and initial-material paths share the same tombstone hashes
 // as restore. A rejected item must not partially create a self or batch.
 const purgeHost=await createIslandHost({owner:'completion-purged-input-contract'});try{
  const s=(await http(purgeHost,'POST','/selves',operation({name:'合成清除入口',idea:'验证当前写入与备份一致'}))).self,purgedText='合成清除文本，不得换ID从批次恢复。',material=(await http(purgeHost,'POST','/materials',operation({selfId:s.id,title:'合成待清除',text:purgedText}))).material;
  const preview=await http(purgeHost,'GET',`/materials/${material.id}/deletion-preview?generation=1`);await http(purgeHost,'DELETE',`/materials/${material.id}`,operation({baseVersion:preview.version,baseRevision:preview.baseRevision,contentHash:preview.contentHash,confirmTitle:preview.title}));const before=snapshot(purgeHost);
  const deniedBatch=await http(purgeHost,'POST','/materials/batch',operation({selfId:s.id,items:[{clientItemId:'allowed-first',title:'合成新文',text:'应该因第二项一起拒绝。'},{clientItemId:'deleted-second',title:'原件不能换ID',text:'  '+purgedText+'  '}]}),410);eq(deniedBatch.error.code,'material_text_purged');eq(snapshot(purgeHost),before,'Deleted text batch is atomic after final text normalization');
  const newSelf=operation({profileId:null,profileVersion:null,name:'不应建立的合成分身',idea:'初始材料已清除',purpose:'零写验证',situationTags:[],situationText:'',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',initialMaterials:[{clientItemId:'deleted-initial',title:'不应复活原文',text:purgedText}]});const deniedInitial=await http(purgeHost,'POST','/workspaces',newSelf,410);eq(deniedInitial.error.code,'material_text_purged');eq(snapshot(purgeHost),before,'Deleted initial text cannot partially create self/workspace or receipts');
  await http(purgeHost,'POST','/materials/batch',operation({selfId:s.id,items:[{clientItemId:'genuinely-new',title:'明确不同的新材料',text:'与已清除材料不同的新文字。'}]}));const recoverable=await http(purgeHost,'GET','/export');ok((await verifyIslandBackup(recoverable)).passed,'Accepted different text with deleted ledger remains fully recoverable');
 }finally{purgeHost.cleanup();}
 // Build the previous writer from its real deployed source, never relabel v12.
 const legacySHA='5170bc617f7718b4f78dfccccf539f24cf4aa547',legacyDir=mkdtempSync(join(tmpdir(),'completion-true-v11-'));
 execFileSync('tar',['-xf','-','-C',legacyDir],{input:execFileSync('git',['archive',legacySHA,'lib','drizzle','app/api','package.json'],{maxBuffer:32*1024*1024})});symlinkSync(resolve('node_modules'),join(legacyDir,'node_modules'),'dir');
 const old=await createIslandHost({rootPath:legacyDir,owner:'completion-genuine-v11'});let oldBackup;
 try{const actor=(await http(old,'POST','/selves',operation({name:'合成旧版',idea:'真实旧v11来源'}))).self;await http(old,'POST','/drafts',operation({selfId:actor.id,baseVersion:0,text:'旧版准备原文',preparation:{version:1,lifecycleVersion:0,profileContextVersion:1,profileId:null,profileVersion:null,materials:[],policy:'none'}}));oldBackup=await http(old,'GET','/export');eq(oldBackup.version,11);eq(oldBackup.materialDeletions,undefined);ok(!Object.hasOwn(oldBackup.data.drafts[0],'sourceSegments'));}finally{old.cleanup();}
 mkdirSync('outputs/completion',{recursive:true});writeFileSync('outputs/completion/true-v11-backup.json',JSON.stringify(oldBackup,null,2)+'\n');writeFileSync('outputs/completion/true-v11-source-path.txt',legacyDir+'\n');
 const oldRecovery=await verifyIslandBackup(oldBackup);ok(oldRecovery.passed);
 const smugglingHost=await createIslandHost({owner:'completion-true-v11-smuggling'});try{await http(smugglingHost,'GET','/export');const before=snapshot(smugglingHost);const bad=structuredClone(oldBackup);bad.materialDeletions=[];await http(smugglingHost,'POST','/import',operation({backup:bad}),400);eq(snapshot(smugglingHost),before);}finally{smugglingHost.cleanup();}

 // A once-only migration preserves original owner/generation/revision/objects,
 // rejects previous writers, and accepts only the current proof format.
 const db=new DatabaseSync(':memory:');try{
  for(const file of readdirSync('drizzle').filter(file=>/^\d+.*\.sql$/.test(file)&&file.slice(0,4)<'0011').sort())db.exec(readFileSync('drizzle/'+file,'utf8').replace(/--> statement-breakpoint/g,''));
  db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at,contract_version,writer_proof) VALUES('old',3,9,'previous-op','2026-01-01T00:00:00Z',11,'studio-v11:previous-op:9:3')").run();
  db.prepare("INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES('old',3,'draft','draft-fixture','self-fixture',1,'2026-01-01T00:00:00Z','{\"text\":\"synthetic immutable bytes\"}')").run();const object=db.prepare('SELECT * FROM island_objects').all();
  db.exec(readFileSync('drizzle/0011_completion_contract.sql','utf8').replace(/--> statement-breakpoint/g,''));
  eq({...db.prepare("SELECT generation,revision,last_op,contract_version,writer_proof FROM island_owners WHERE owner='old'").get()},{generation:3,revision:9,last_op:'previous-op',contract_version:12,writer_proof:'studio-v12:previous-op:9:3'});eq(db.prepare('SELECT * FROM island_objects').all(),object);eq(db.prepare('SELECT count(*) n FROM island_material_deletions').get().n,0);
  assert.throws(()=>db.prepare("UPDATE island_owners SET revision=revision+1,contract_version=11,writer_proof='studio-v11:'||last_op||':'||(revision+1)||':'||generation WHERE owner='old'").run(),/completion_writer_incompatible/);checks++;
  db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at) VALUES('virgin',1,0,'','2026-01-01T00:00:00Z')").run();assert.throws(()=>db.prepare("UPDATE island_owners SET revision=1,last_op='old-write',contract_version=11,writer_proof='studio-v11:old-write:1:1' WHERE owner='virgin'").run(),/completion_writer_incompatible/);checks++;
  db.prepare("UPDATE island_owners SET revision=1,last_op='new-write',contract_version=12,writer_proof='studio-v12:new-write:1:1' WHERE owner='virgin'").run();eq(db.prepare("SELECT contract_version v FROM island_owners WHERE owner='virgin'").get().v,12);
 }finally{db.close();}
 console.log(JSON.stringify({passed:true,checks,httpRequests:requests,negativeCases,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,currentRecoveryChecks:recovery.checks,historicalRecoveryChecks:historicalRecovery.checks,trueV11RecoveryChecks:oldRecovery.checks,trueV11Source:legacySHA,trueV11SourcePath:legacyDir,scope:'Actual current HTTP/SQLite round trips including v12 metadata, invalid provenance/receipt/reply/source relationships reject atomically, old mutable versions remain inert, genuine archived v11 writer, and once-only writer12 migration. No real-model semantics or production recovery claim.'}));
}finally{h.cleanup();}
