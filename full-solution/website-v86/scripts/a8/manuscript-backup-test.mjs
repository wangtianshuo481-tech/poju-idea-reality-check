import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,mkdtempSync,symlinkSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

// Only synthetic records. Real current import/export handlers and isolated
// SQLite validate immutable original speech references and v9 recovery.
let checks=0,calls=0,requests=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(a,m)=>{assert.ok(a,m);checks++;},id=()=>crypto.randomUUID(),hash=s=>createHash('sha256').update(s).digest('hex');
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const h=await createIslandHost({owner:'a8-backup-synthetic',caller:async body=>{calls++;const c=JSON.parse(body.input[1].content);return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成稿'+calls+'：仍在考虑，无额外事实。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
const op=extra=>({generation:1,operationId:id(),...extra});
async function yes(host,method,path,body){requests++;const response=await host.http(method,path,body),value=await response.json();eq(response.status,200,JSON.stringify(value.error));return value;}
const snapshot=host=>({owners:host.sql.prepare('SELECT * FROM island_owners').all(),objects:host.sql.prepare('SELECT * FROM island_objects ORDER BY owner,generation,kind,id').all(),ops:host.sql.prepare('SELECT * FROM island_operations ORDER BY owner,generation,id').all(),quota:host.sql.prepare('SELECT * FROM island_quota ORDER BY owner,day').all()});
let legacyDir;
try{
 const A=(await yes(h,'POST','/selves',op({name:'合成甲',idea:'仅作备份验收'}))).self,B=(await yes(h,'POST','/selves',op({name:'合成乙',idea:'其它分身隔离验收'}))).self;
 const speech=[];
 for(const selfId of [A.id,A.id,A.id,B.id]){
  const actor=(await yes(h,'GET','/world')).selves.find(s=>s.id===selfId);
  const run=(await yes(h,'POST','/runs',op({selfId,baseVersion:actor.version,kind:'talk',text:'合成原话：考虑中，未决定。',materialIds:[],capabilityPolicy:'none'}))).run;
  await yes(h,'POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));
  speech.push((await yes(h,'GET','/world')).events.find(e=>e.type==='speech'&&e.runId===run.id));
 }
 const stamp=new Date().toISOString(),r1={id:id(),sourceEventId:speech[0].id,sourceHash:hash(speech[0].text),parentRevisionId:null,designation:'kept',createdAt:stamp};
 const r2={id:id(),sourceEventId:speech[1].id,sourceHash:hash(speech[1].text),parentRevisionId:r1.id,designation:'final',createdAt:stamp};
 const r3={id:id(),sourceEventId:speech[2].id,sourceHash:hash(speech[2].text),parentRevisionId:r2.id,designation:'kept',createdAt:stamp};
 const restored={id:id(),sourceEventId:r2.sourceEventId,sourceHash:r2.sourceHash,parentRevisionId:r3.id,restoredFromRevisionId:r2.id,designation:r2.designation,createdAt:stamp};
 const manuscript={id:id(),selfId:A.id,title:'合成介绍：本人保留第二版',currentRevisionId:restored.id,version:5,revisions:[r1,r2,r3,restored],createdAt:stamp,updatedAt:stamp};
 h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,1,?,?,?,?,?,?)').run(h.owner,'manuscript',manuscript.id,A.id,manuscript.version,stamp,JSON.stringify(manuscript));
 const backup=await yes(h,'GET','/export');eq(backup.version,23);eq(backup.data.manuscripts,[manuscript]);
 const beforeEvents=canonical(backup.data.events),beforeCalls=calls;
 const recovered=await verifyIslandBackup(backup);ok(recovered.passed);eq(calls,beforeCalls,'Complete recovery adds no provider call');eq(canonical((await yes(h,'GET','/export')).data.events),beforeEvents,'Export/recovery never rewrites original chat messages');
 const badHost=await createIslandHost({owner:'a8-negative-recovery'});
 const negatives=[
 ['missing-v9-manuscripts',b=>delete b.data.manuscripts],
 ['old-label-with-manuscripts',b=>b.version=8],
 ['old-label-with-empty-manuscripts',b=>{b.version=8;b.data.manuscripts=[];}],
 ['dangling-source',b=>b.data.manuscripts[0].revisions[0].sourceEventId='missing-source'],
 ['changed-source-hash',b=>b.data.manuscripts[0].revisions[0].sourceHash='0'.repeat(64)],
 ['foreign-self-source',b=>{const r=b.data.manuscripts[0].revisions[0];r.sourceEventId=speech[3].id;r.sourceHash=hash(speech[3].text);}],
 ['user-message-source',b=>{const e=b.data.events.find(e=>e.type==='user');const r=b.data.manuscripts[0].revisions[0];r.sourceEventId=e.id;r.sourceHash=hash(e.text);}],
 ['missing-self',b=>b.data.manuscripts[0].selfId='missing-self'],
 ['current-not-last',b=>b.data.manuscripts[0].currentRevisionId=r2.id],
 ['wrong-parent',b=>b.data.manuscripts[0].revisions[1].parentRevisionId=r3.id],
 ['duplicate-revision',b=>b.data.manuscripts[0].revisions[1].id=r1.id],
 ['revision-object-id-collision',b=>b.data.manuscripts[0].revisions[1].id=b.data.manuscripts[0].id],
 ['restore-future',b=>b.data.manuscripts[0].revisions[1].restoredFromRevisionId=r3.id],
 ['restore-different-source',b=>b.data.manuscripts[0].revisions[3].restoredFromRevisionId=r1.id],
 ['restore-different-designation',b=>b.data.manuscripts[0].revisions[3].designation='kept'],
 ['backwards-time',b=>b.data.manuscripts[0].revisions[2].createdAt='2020-01-01T00:00:00.000Z'],
 ['low-version',b=>b.data.manuscripts[0].version=1],
 ['unknown-manuscript-field',b=>b.data.manuscripts[0].copiedText='must-not-smuggle'],
 ['unknown-revision-field',b=>b.data.manuscripts[0].revisions[0].verified=true],
 ['cross-manuscript-revision-id',b=>{const m=structuredClone(b.data.manuscripts[0]);m.id=id();b.data.manuscripts.push(m);}],
 ['per-self-limit',b=>{b.data.manuscripts=Array.from({length:33},()=>{const revision={...r1,id:id()};return {...manuscript,id:id(),version:1,revisions:[revision],currentRevisionId:revision.id};});}]
 ];
 try{
  await yes(badHost,'GET','/export');const before=snapshot(badHost);
  for(const [label,change]of negatives){const bad=structuredClone(backup);change(bad);requests++;const response=await badHost.http('POST','/import',op({backup:bad}));eq(response.status,400,label);eq(snapshot(badHost),before,label+' rejects atomically');}
 }finally{badHost.cleanup();}
 // Source withdrawal is retained as historical read-only material; restoring a
 // backup does not silently grant current supply or mutate original speech.
 const origin=backup.data.events.find(e=>e.type==='user'&&e.selfId===A.id);
 const memory=(await yes(h,'POST','/memories',op({selfId:A.id,sourceEventId:origin.id,text:origin.text,subject:'self',kind:'consideration'}))).memory;
 await yes(h,'PATCH',`/memories/${memory.id}`,op({baseVersion:memory.version,active:false}));
 const historical=await yes(h,'GET','/export'),historyRecovered=await verifyIslandBackup(historical);ok(historyRecovered.passed);
 const historicalHost=await createIslandHost({owner:'a8-historical-source'});
 try{
  await yes(historicalHost,'POST','/import',op({backup:historical}));
  const detail=await yes(historicalHost,'GET',`/selves/${A.id}/manuscripts/${manuscript.id}?revisionId=${r1.id}`);
  eq(detail.source.event.text,speech[0].text);eq(detail.source.record.canContinue,false,'Withdrawn original source remains read-only after import');
 }finally{historicalHost.cleanup();}
 // Export must reject an over-cap collection, never silently drop manuscripts.
 for(let n=1;n<129;n++){const m={...manuscript,id:id()};h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,1,?,?,?,?,?,?)').run(h.owner,'manuscript',m.id,A.id,m.version,stamp,JSON.stringify(m));}
 requests++;eq((await h.http('GET','/export')).status,413,'Full export refuses the129th manuscript instead of truncating');
 eq(h.sql.prepare("SELECT count(*) n FROM island_objects WHERE owner=? AND kind='manuscript'").get(h.owner).n,129);
 // Apply only the new schema trigger to an actual v8 owner and preserve all
 // original revision/generation/operation fields while rejecting old writers.
 const db=new DatabaseSync(':memory:');
 try{
  for(const file of readdirSync('drizzle').filter(f=>/^000[0-7].*\.sql$/.test(f)).sort())db.exec(readFileSync('drizzle/'+file,'utf8').replace(/--> statement-breakpoint/g,''));
  db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at,contract_version,writer_proof) VALUES('old',3,9,'old-op','2026-01-01T00:00:00Z',8,'studio-v8:old-op:9:3')").run();
  db.exec(readFileSync('drizzle/0008_manuscript_contract.sql','utf8').replace(/--> statement-breakpoint/g,''));
  eq({...db.prepare("SELECT generation,revision,last_op,contract_version,writer_proof FROM island_owners WHERE owner='old'").get()},{generation:3,revision:9,last_op:'old-op',contract_version:9,writer_proof:'studio-v9:old-op:9:3'});
  assert.throws(()=>db.prepare("UPDATE island_owners SET revision=revision+1,contract_version=8,writer_proof='studio-v8:'||last_op||':'||(revision+1)||':'||generation WHERE owner='old'").run(),/manuscript_writer_incompatible/);checks++;
  db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at) VALUES('virgin',1,0,'','2026-01-01T00:00:00Z')").run();
  assert.throws(()=>db.prepare("UPDATE island_owners SET revision=1,last_op='old-write',contract_version=8,writer_proof='studio-v8:old-write:1:1' WHERE owner='virgin'").run(),/manuscript_writer_incompatible/);checks++;
  db.prepare("UPDATE island_owners SET revision=1,last_op='new-write',contract_version=9,writer_proof='studio-v9:new-write:1:1' WHERE owner='virgin'").run();eq(db.prepare("SELECT contract_version v FROM island_owners WHERE owner='virgin'").get().v,9);
 }finally{db.close();}
 // Actual source from the immediately preceding v8 commit produces this old
 // backup. No current v9 file is relabelled to simulate compatibility.
 const legacySHA='12dfd932f736af049550021cca797e96bee5e1d7';
 legacyDir=mkdtempSync(join(tmpdir(),'a8-true-v8-'));execFileSync('tar',['-xf','-','-C',legacyDir],{input:execFileSync('git',['archive',legacySHA,'lib','drizzle','app/api','package.json'],{maxBuffer:32*1024*1024})});symlinkSync(resolve('node_modules'),join(legacyDir,'node_modules'),'dir');
 const old=await createIslandHost({rootPath:legacyDir,owner:'a8-real-v8-source'});
 let trueV8;
 try{await yes(old,'POST','/selves',op({name:'旧版合成分身',idea:'真正v8源码备份'}));trueV8=await yes(old,'GET','/export');eq(trueV8.version,8);eq(Object.hasOwn(trueV8.data,'manuscripts'),false);}
 finally{old.cleanup();}
 mkdirSync('outputs/a8',{recursive:true});writeFileSync('outputs/a8/true-v8-backup.json',JSON.stringify(trueV8,null,2)+'\n');
 const legacyRecovery=await verifyIslandBackup(trueV8);ok(legacyRecovery.passed,'Genuine previous v8 source backup remains recoverable by v9');
 console.log(JSON.stringify({passed:true,checks,httpRequests:requests,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,recoveryChecks:recovered.checks,historicalRecoveryChecks:historyRecovered.checks,trueV8RecoveryChecks:legacyRecovery.checks,trueV8Source:legacySHA,negativeCases:negatives.length,scope:'Actual current HTTP/import/export and isolated SQLite; immutable manuscript revision roundtrips, revoked-source read-only recovery, v8-to-v9 guard and genuine previous-source compatibility. Not production disaster recovery or model semantics.'}));
}finally{h.cleanup();if(legacyDir)rmSync(legacyDir,{recursive:true,force:true});}
