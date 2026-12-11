import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdtempSync,symlinkSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

// Actual current handlers, synthetic identities/provider, isolated SQLite only.
let checks=0,requests=0,calls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(a,m)=>{assert.ok(a,m);checks++;},id=()=>crypto.randomUUID();
const op=(extra={})=>({generation:1,operationId:id(),...extra});
const snapshot=h=>({owners:h.sql.prepare('SELECT * FROM island_owners ORDER BY owner').all(),objects:h.sql.prepare('SELECT * FROM island_objects ORDER BY owner,generation,kind,id').all(),ops:h.sql.prepare('SELECT * FROM island_operations ORDER BY owner,generation,id').all(),quota:h.sql.prepare('SELECT * FROM island_quota ORDER BY owner,day').all()});
async function yes(h,method,path,body){requests++;const response=await h.http(method,path,body),data=await response.json();eq(response.status,200,JSON.stringify(data.error));return data;}
const h=await createIslandHost({owner:'a10-preparation-backup',caller:async()=>{calls++;return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成回复：考虑中，不是本人事实。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
try{
 const {draftMaterialRef,draftSkillHash,makeDraftReference,draftSnapshotHash}=await import(pathToFileURL(join(h.dir,'draft-types.mjs')).href);
 const {self:A,workspace}=(await yes(h,'POST','/workspaces',op({profileId:null,profileVersion:null,name:'合成甲',idea:'保存准备状态',purpose:'合成备份验收',situationTags:[],situationText:'',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1'})));
 const B=(await yes(h,'POST','/selves',op({name:'合成乙',idea:'无资料库也能保留空准备'}))).self;
 const topic=(await yes(h,'POST',`/selves/${A.id}/topics`,op({title:'合成独立准备'}))).topic;
 const material=(await yes(h,'POST','/materials',op({selfId:A.id,title:'合成材料甲',text:'只考虑申请，尚未决定。',attitude:'different',notes:'不是最终决定'}))).material;
 const foreign=(await yes(h,'POST','/materials',op({selfId:B.id,title:'合成材料乙',text:'不得跨分身恢复选择。'}))).material;
 const source={id:'reference-source',title:'合成方法参考',kind:'document',text:'合成说明，不是真人资料。',hash:await h.store.sha('合成说明，不是真人资料。'),readStatus:'provided_text'};
 const method={id:'editing',name:'合成方法',description:'逐句核对',appliesTo:'需要讨论时',inputs:'一段文字',steps:['保留原话条件'],output:'可核对的建议',limits:'不是创作者本人',sourceIds:['reference-source'],dependencies:['conversation'],needsUserMaterial:false};
 const content={name:'合成方法包',description:'用于备份范围测试',audience:'隔离测试',creatorName:'合成作者',sharedSourceIds:[],sources:[source],methods:[method],priceYen:0,license:'仅合成测试'};
 let pack=(await yes(h,'POST','/capabilities/packages',op({content}))).package;
 const released=await yes(h,'POST',`/capabilities/packages/${pack.id}/release`,op({baseVersion:pack.version,visibility:'private',reviewed:true}));pack=released.package;const release=released.release;
 const grant=(await yes(h,'POST',`/capabilities/packages/${pack.id}/acquire`,op({releaseId:release.id,mode:'free'}))).grant;
 const binding=(await yes(h,'POST','/capabilities/bindings',op({selfId:A.id,packageId:pack.id,releaseId:release.id,grantId:grant.id,baseVersion:0,enabled:true}))).binding;
 const foreignBinding=(await yes(h,'POST','/capabilities/bindings',op({selfId:B.id,packageId:pack.id,releaseId:release.id,grantId:grant.id,baseVersion:0,enabled:true}))).binding;
 const empty={version:1,lifecycleVersion:0,profileContextVersion:1,profileId:null,profileVersion:null,materials:[],policy:'none'};
 const builtIn={...empty,materials:[await draftMaterialRef(material)],skillId:'writing',skillHash:await draftSkillHash(workspace,'writing')};ok(builtIn.skillHash);
 let legacyDraft=(await yes(h,'POST','/drafts',op({selfId:A.id,text:'合成尚未发送的文字',baseVersion:0,preparation:builtIn}))).draft;
 const draftRef=await makeDraftReference(legacyDraft);
 const run=(await yes(h,'POST','/runs',op({selfId:A.id,baseVersion:A.version,kind:'talk',text:legacyDraft.text,materialIds:[material.id],skillId:'writing',capabilityPolicy:'none',draftRef}))).run;
 await yes(h,'POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));
 legacyDraft=(await yes(h,'GET',`/drafts?selfId=${A.id}`)).draft;
 legacyDraft=(await yes(h,'POST','/drafts',op({selfId:A.id,text:'合成保留的本次准备',baseVersion:legacyDraft.version,preparation:builtIn}))).draft;
 const cap={...empty,materials:[await draftMaterialRef(material)],capability:{bindingId:binding.id,bindingVersion:binding.version,grantId:grant.id,grantVersion:grant.version,packageId:pack.id,releaseId:release.id,releaseHash:release.hash,skillId:'editing'},policy:'auto'};
 const topicDraft=(await yes(h,'POST','/drafts',op({selfId:A.id,topicId:topic.id,topicEpoch:topic.epoch,text:'合成话题准备',baseVersion:0,preparation:cap}))).draft;
 const noWorkspaceDraft=(await yes(h,'POST','/drafts',op({selfId:B.id,text:'没有资料库的空准备',baseVersion:0,preparation:empty}))).draft;
 const currentActor=(await yes(h,'GET','/world?topics=1')).selves.find(value=>value.id===A.id);
 const currentRun=(await yes(h,'POST','/runs',op({selfId:A.id,baseVersion:currentActor.version,kind:'talk',text:legacyDraft.text,materialIds:[material.id],skillId:'writing',capabilityPolicy:'none',draftRef:await makeDraftReference(legacyDraft)}))).run;
 const activeBackup=await yes(h,'GET','/export');eq(activeBackup.version,23);eq(activeBackup.data.runs.find(value=>value.id===run.id)._draftRef,draftRef);
 eq(activeBackup.data.drafts.find(value=>value.selfId===B.id),noWorkspaceDraft);ok(!(JSON.stringify(topicDraft.preparation).includes(source.text)));
 const recovered=await verifyIslandBackup(activeBackup);ok(recovered.passed);
 // Genuine legal old selections survive updates and lifecycle transitions as inert snapshots.
 await yes(h,'PATCH',`/materials/${material.id}`,op({baseVersion:material.version,notes:'合成新说明'}));
 await yes(h,'POST','/capabilities/bindings',op({selfId:A.id,packageId:pack.id,releaseId:release.id,grantId:grant.id,baseVersion:binding.version,enabled:false}));
 let current=(await yes(h,'GET','/world?topics=1')).selves.find(value=>value.id===A.id);
 current=(await yes(h,'POST',`/selves/${A.id}/trash`,op({baseVersion:current.version}))).self;
 const archived=await yes(h,'GET','/export');const legacyArchived=archived.data.drafts.find(value=>value.selfId===A.id&&!value.topicId);eq(legacyArchived.preparation,builtIn,'Legacy lifecycle keeps full preparation snapshot');
 const archivedRecovery=await verifyIslandBackup(archived);ok(archivedRecovery.passed);
 current=(await yes(h,'POST',`/selves/${A.id}/restore`,op({baseVersion:current.version}))).self;
 const backup=await yes(h,'GET','/export');eq(backup.data.drafts.find(value=>value.topicId===topic.id).preparation,cap,'Topic lifecycle keeps full preparation snapshot');
 const staleRecovery=await verifyIslandBackup(backup);ok(staleRecovery.passed);
 const exactReference=activeBackup.data.runs.find(value=>value.id===currentRun.id);eq(exactReference._draftRef.version,legacyDraft.version,'Same-version submitted reference round trips');
 const badHost=await createIslandHost({owner:'a10-preparation-negative'});
 const prep=b=>b.data.drafts.find(value=>value.selfId===A.id&&!value.topicId).preparation;
 const capPrep=b=>b.data.drafts.find(value=>value.topicId===topic.id).preparation;
 const negatives=[
  ['old-v10-preparation',b=>b.version=10],
  ['old-v10-run-reference',b=>{b.version=10;for(const draft of b.data.drafts)delete draft.preparation;}],
  ['preparation-body',b=>prep(b).body='private body must never be serialized'],
  ['material-body',b=>prep(b).materials[0].text='not metadata'],
  ['duplicate-material',b=>prep(b).materials.push({...prep(b).materials[0]})],
  ['too-many-materials',b=>prep(b).materials=Array.from({length:5},(_,n)=>({...prep(b).materials[0],id:'fake-'+n}))],
  ['foreign-material',b=>prep(b).materials=[{id:foreign.id,version:foreign.version,hash:'a'.repeat(64)}]],
  ['missing-material',b=>prep(b).materials[0].id='missing-material'],
  ['future-material-version',b=>prep(b).materials[0].version=1000],
  ['same-version-material-hash',b=>{const ref=prep(b).materials[0];ref.version=b.data.materials.find(value=>value.id===ref.id).version;ref.hash='a'.repeat(64);}],
  ['malformed-material-hash',b=>prep(b).materials[0].hash='not-a-hash'],
  ['future-lifecycle',b=>prep(b).lifecycleVersion=1000],
  ['future-profile-context',b=>prep(b).profileContextVersion=1000],
  ['profile-pair',b=>prep(b).profileId='missing-profile'],
  ['profile-reference',b=>{prep(b).profileId='missing-profile';prep(b).profileVersion=1;}],
  ['preparation-version',b=>prep(b).version=2],
  ['unknown-preparation-policy',b=>prep(b).policy='run-scripts'],
  ['method-fingerprint-pair',b=>delete prep(b).skillHash],
  ['two-method-sources',b=>prep(b).capability=capPrep(b).capability],
  ['foreign-capability',b=>{const ref=capPrep(b).capability;ref.bindingId=foreignBinding.id;ref.bindingVersion=foreignBinding.version;}],
  ['future-capability-binding',b=>capPrep(b).capability.bindingVersion=1000],
  ['future-capability-grant',b=>capPrep(b).capability.grantVersion=1000],
  ['immutable-release-hash',b=>capPrep(b).capability.releaseHash='b'.repeat(64)],
  ['capability-method-missing',b=>capPrep(b).capability.skillId='missing'],
  ['run-reference-missing-draft',b=>b.data.drafts=b.data.drafts.filter(value=>value.selfId!==A.id||value.topicId)],
  ['run-reference-future-version',b=>b.data.runs.find(value=>value._draftRef)._draftRef.version=1000],
  ['run-reference-current-hash',b=>{const r=b.data.runs.find(value=>value._draftRef),draft=b.data.drafts.find(value=>value.selfId===r.selfId&&value.topicId===r.topicId);r._draftRef={version:draft.version,hash:'a'.repeat(64)};}],
  ['run-reference-current-input',async b=>{const r=b.data.runs.find(value=>value._draftRef),draft=b.data.drafts.find(value=>value.selfId===r.selfId&&value.topicId===r.topicId);draft.text='另一段未发送原话';r._draftRef={version:draft.version,hash:await draftSnapshotHash(draft)};}],
  ['run-reference-current-materials',async b=>{const r=b.data.runs.find(value=>value._draftRef),draft=b.data.drafts.find(value=>value.selfId===r.selfId&&value.topicId===r.topicId);draft.text=r.input;draft.preparation.materials=[];r._draftRef={version:draft.version,hash:await draftSnapshotHash(draft)};}],
  ['run-reference-current-method',async b=>{const r=b.data.runs.find(value=>value._draftRef),draft=b.data.drafts.find(value=>value.selfId===r.selfId&&value.topicId===r.topicId);draft.text=r.input;delete draft.preparation.skillId;delete draft.preparation.skillHash;r._draftRef={version:draft.version,hash:await draftSnapshotHash(draft)};}],
  ['run-reference-body',b=>b.data.runs.find(value=>value._draftRef)._draftRef.text='private'],
  ['run-reference-kind',b=>{const r=b.data.runs.find(value=>value._draftRef);r.kind='explore';}],
  ['new-self-preparation',b=>{const draft=structuredClone(b.data.drafts.find(value=>value.selfId===B.id));draft.selfId='__new__';b.data.drafts.push(draft);}],
 ];
 try{await yes(badHost,'GET','/export');const before=snapshot(badHost);for(const [label,change]of negatives){const b=structuredClone(backup);await change(b);requests++;const response=await badHost.http('POST','/import',op({backup:b}));eq(response.status,400,label);eq(snapshot(badHost),before,label+' must not partially write');}}finally{badHost.cleanup();}
 const db=new DatabaseSync(':memory:');try{
  for(const file of readdirSync('drizzle').filter(file=>/^000\d.*\.sql$/.test(file)).sort())db.exec(readFileSync('drizzle/'+file,'utf8').replace(/--> statement-breakpoint/g,''));
  db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at,contract_version,writer_proof) VALUES('old',3,9,'old-op','2026-01-01T00:00:00Z',10,'studio-v10:old-op:9:3')").run();
  db.exec(readFileSync('drizzle/0010_draft_preparation_contract.sql','utf8').replace(/--> statement-breakpoint/g,''));
  eq({...db.prepare("SELECT generation,revision,last_op,contract_version,writer_proof FROM island_owners WHERE owner='old'").get()},{generation:3,revision:9,last_op:'old-op',contract_version:11,writer_proof:'studio-v11:old-op:9:3'});
  assert.throws(()=>db.prepare("UPDATE island_owners SET revision=revision+1,contract_version=10,writer_proof='studio-v10:'||last_op||':'||(revision+1)||':'||generation WHERE owner='old'").run(),/draft_preparation_writer_incompatible/);checks++;
  db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at) VALUES('virgin',1,0,'','2026-01-01T00:00:00Z')").run();
  assert.throws(()=>db.prepare("UPDATE island_owners SET revision=1,last_op='old-write',contract_version=10,writer_proof='studio-v10:old-write:1:1' WHERE owner='virgin'").run(),/draft_preparation_writer_incompatible/);checks++;
  db.prepare("UPDATE island_owners SET revision=1,last_op='new-write',contract_version=11,writer_proof='studio-v11:new-write:1:1' WHERE owner='virgin'").run();eq(db.prepare("SELECT contract_version v FROM island_owners WHERE owner='virgin'").get().v,11);
 }finally{db.close();}
 const legacySHA='7ebc0b139f964a0eae75e85cff0b95ee698231cc',legacyDir=mkdtempSync(join(tmpdir(),'a10-true-v10-'));
 execFileSync('tar',['-xf','-','-C',legacyDir],{input:execFileSync('git',['archive',legacySHA,'lib','drizzle','app/api','package.json'],{maxBuffer:32*1024*1024})});symlinkSync(resolve('node_modules'),join(legacyDir,'node_modules'),'dir');
 const old=await createIslandHost({rootPath:legacyDir,owner:'a10-genuine-v10'});let oldBackup;
 try{const actor=(await yes(old,'POST','/selves',op({name:'合成旧版',idea:'真实v10备份'}))).self,t=(await yes(old,'POST',`/selves/${actor.id}/topics`,op({title:'旧版独立话题'}))).topic;await yes(old,'POST','/drafts',op({selfId:actor.id,text:'旧版本正文草稿',baseVersion:0}));await yes(old,'POST','/drafts',op({selfId:actor.id,topicId:t.id,topicEpoch:t.epoch,text:'旧话题正文草稿',baseVersion:0}));oldBackup=await yes(old,'GET','/export');eq(oldBackup.version,10);ok(oldBackup.data.drafts.every(value=>!Object.hasOwn(value,'preparation')));}finally{old.cleanup();}
 mkdirSync('outputs/a10',{recursive:true});writeFileSync('outputs/a10/true-v10-backup.json',JSON.stringify(oldBackup,null,2)+'\n');writeFileSync('outputs/a10/true-v10-source-path.txt',legacyDir+'\n');
 const oldRecovery=await verifyIslandBackup(oldBackup);ok(oldRecovery.passed);
 console.log(JSON.stringify({passed:true,checks,httpRequests:requests,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,currentRecoveryChecks:recovered.checks,archivedRecoveryChecks:archivedRecovery.checks,staleRecoveryChecks:staleRecovery.checks,trueV10RecoveryChecks:oldRecovery.checks,trueV10Source:legacySHA,trueV10SourcePath:legacyDir,negativeCases:negatives.length,scope:'Current HTTP+isolated SQLite round trips full drafts/metadata and private consumption references; genuine prior v10 source; old/inactive selections remain inert. Not production disaster recovery or model semantics.'}));
}finally{h.cleanup();}
