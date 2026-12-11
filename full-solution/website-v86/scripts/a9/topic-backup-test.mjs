import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdtempSync,symlinkSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

// Actual current routes/SQLite and immutable legacy source, entirely synthetic.
let checks=0,requests=0,calls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},id=()=>crypto.randomUUID();
const op=extra=>({generation:1,operationId:id(),...extra});
const snap=h=>({owners:h.sql.prepare('SELECT * FROM island_owners ORDER BY owner').all(),objects:h.sql.prepare('SELECT * FROM island_objects ORDER BY owner,generation,kind,id').all(),ops:h.sql.prepare('SELECT * FROM island_operations ORDER BY owner,generation,id').all(),quota:h.sql.prepare('SELECT * FROM island_quota ORDER BY owner,day').all()});
async function yes(h,method,path,body){requests++;const r=await h.http(method,path,body),d=await r.json();eq(r.status,200,JSON.stringify(d.error));return d;}
const h=await createIslandHost({owner:'a9-topic-backup-synthetic',caller:async body=>{calls++;return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成第'+calls+'稿：只考虑，不是本人事实。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
let legacyDir;
try{
 const A=(await yes(h,'POST','/selves',op({name:'合成甲',idea:'话题备份验收'}))).self,B=(await yes(h,'POST','/selves',op({name:'合成乙',idea:'跨分身拒绝验收'}))).self;
 const topics=[];for(const title of ['合成话题甲','合成话题乙'])topics.push((await yes(h,'POST',`/selves/${A.id}/topics`,op({title}))).topic);
 const speech=[],runs=[];
 for(const topic of [undefined,...topics]){
  const actor=(await yes(h,'GET','/world?topics=1')).selves.find(s=>s.id===A.id);
  const r=(await yes(h,'POST','/runs',op({selfId:A.id,baseVersion:actor.version,kind:'talk',text:'合成原话：'+(topic?.title??'原有对话'),materialIds:[],capabilityPolicy:'none',...(topic?{topicId:topic.id,topicEpoch:topic.epoch}:{})}))).run;
  await yes(h,'POST',`/runs/${r.id}/advance`,op({expectedIndex:0}));runs.push(r);
  speech.push((await yes(h,'GET','/world?topics=1')).events.find(e=>e.type==='speech'&&e.runId===r.id));
 }
 for(const topic of [undefined,...topics])await yes(h,'POST','/drafts',op({selfId:A.id,baseVersion:0,text:'尚未发送：'+(topic?.title??'原有对话'),...(topic?{topicId:topic.id,topicEpoch:topic.epoch}:{})}));
 const manuscript=(await yes(h,'POST',`/selves/${A.id}/manuscripts`,op({eventId:speech[1].id,title:'跨话题保留稿',designation:'kept'}))).manuscript;
 await yes(h,'POST',`/selves/${A.id}/manuscripts/${manuscript.id}/revisions`,op({baseVersion:manuscript.version,eventId:speech[2].id,designation:'final'}));
 const archived=(await yes(h,'PATCH',`/selves/${A.id}/topics/${topics[0].id}`,op({baseVersion:topics[0].version,status:'archived'}))).topic;eq(archived.epoch,2);
 const backup=await yes(h,'GET','/export');eq(backup.version,23);eq(backup.data.topics.length,2);eq(backup.data.drafts.filter(d=>d.selfId===A.id).length,3);
 const legacyEvent=backup.data.events.find(e=>e.runId===runs[0].id&&e.type==='user');eq(Object.hasOwn(legacyEvent,'topicId'),false,'Original legacy record is not rewritten');
 const original=JSON.stringify(backup.data.events),beforeCalls=calls,recovered=await verifyIslandBackup(backup);ok(recovered.passed);eq(calls,beforeCalls);
 eq(JSON.stringify((await yes(h,'GET','/export')).data.events),original,'Export/import rehearsal preserves original event bytes');
 const restored=await createIslandHost({owner:'a9-restored-topic-drafts'});
 try{
  await yes(restored,'POST','/import',op({backup}));
  const rows=restored.sql.prepare("SELECT id,data FROM island_objects WHERE owner=? AND generation=2 AND kind='draft' AND self_id=? ORDER BY id").all(restored.owner,A.id);
  eq(rows.length,3);eq(rows.find(r=>r.id===A.id)&&JSON.parse(rows.find(r=>r.id===A.id).data).text,'尚未发送：原有对话');
  for(const topic of topics)eq(JSON.parse(rows.find(r=>r.id===topic.id).data).text,'尚未发送：'+topic.title,'Composite draft key survives recovery');
  const list=await yes(restored,'GET',`/selves/${A.id}/topics`);eq(list.topics.find(t=>t.id===topics[0].id).status,'archived');eq(list.topics.find(t=>t.id===topics[0].id).epoch,2);
  const detail=await yes(restored,'GET',`/selves/${A.id}/manuscripts/${manuscript.id}`);eq(detail.source.event.topicId,topics[1].id);eq(detail.manuscript.revisions.length,2,'Same-self explicitly chosen sources can span topics');
 }finally{restored.cleanup();}
 const negatives=[
  ['missing-topics-v10',b=>delete b.data.topics],
  ['old-format-topics',b=>b.version=9],
  ['old-format-empty-topics',b=>{b.version=9;b.data.topics=[];}],
  ['old-format-topic-event',b=>{b.version=9;delete b.data.topics;}],
  ['missing-topic',b=>b.data.topics=b.data.topics.slice(1)],
  ['topic-missing-self',b=>b.data.topics[0].selfId='missing-self'],
  ['topic-foreign-self',b=>b.data.topics[0].selfId=B.id],
  ['topic-id-collision',b=>b.data.topics[0].id=A.id],
  ['reserved-legacy-topic',b=>b.data.topics[0].id='legacy'],
  ['unknown-topic-field',b=>b.data.topics[0].legacy=true],
  ['epoch-beyond-version',b=>b.data.topics[0].epoch=100],
  ['topic-reversed-time',b=>b.data.topics[0].updatedAt='2000-01-01T00:00:00.000Z'],
  ['duplicate-topic',b=>b.data.topics.push({...b.data.topics[0]})],
  ['future-run-epoch',b=>b.data.runs.find(r=>r.topicId).topicEpoch=100],
  ['partial-run-topic',b=>delete b.data.runs.find(r=>r.topicId).topicEpoch],
  ['run-input-mismatch',b=>{const r=b.data.runs.find(r=>r.topicId);b.data.events.find(e=>e.id===r._inputEventId).topicId=topics[1].id;}],
  ['run-speech-mismatch',b=>b.data.events.find(e=>e.type==='speech'&&e.topicId===topics[0].id).topicId=topics[1].id],
  ['legacy-run-event-topic',b=>b.data.events.find(e=>e.id===legacyEvent.id).topicId=topics[0].id],
  ['draft-missing-topic',b=>b.data.drafts.find(d=>d.topicId).topicId=id()],
  ['draft-future-epoch',b=>b.data.drafts.find(d=>d.topicId).topicEpoch=100],
  ['draft-partial-topic',b=>delete b.data.drafts.find(d=>d.topicId).topicId],
  ['duplicate-topic-draft',b=>b.data.drafts.push({...b.data.drafts.find(d=>d.topicId)})],
  ['duplicate-legacy-draft',b=>b.data.drafts.push({...b.data.drafts.find(d=>!d.topicId)})],
  ['new-self-draft-topic',b=>b.data.drafts.find(d=>d.topicId).selfId='__new__'],
  ['per-self-topic-cap',b=>{b.data.topics=Array.from({length:17},(_,n)=>n<2?b.data.topics[n]:{...b.data.topics[1],id:id()});}],
 ];
 const neg=await createIslandHost({owner:'a9-negative-topic-recovery'});
 try{await yes(neg,'GET','/export');const before=snap(neg);for(const [label,change]of negatives){const b=structuredClone(backup);change(b);requests++;const r=await neg.http('POST','/import',op({backup:b}));eq(r.status,400,label);eq(snap(neg),before,label+' rejects without partial writes');}}finally{neg.cleanup();}
 const db=new DatabaseSync(':memory:');
 try{
  for(const file of readdirSync('drizzle').filter(f=>/^000[0-8].*\.sql$/.test(f)).sort())db.exec(readFileSync('drizzle/'+file,'utf8').replace(/--> statement-breakpoint/g,''));
  db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at,contract_version,writer_proof) VALUES('old',3,9,'old-op','2026-01-01T00:00:00Z',9,'studio-v9:old-op:9:3')").run();
  db.exec(readFileSync('drizzle/0009_topic_contract.sql','utf8').replace(/--> statement-breakpoint/g,''));
  eq({...db.prepare("SELECT generation,revision,last_op,contract_version,writer_proof FROM island_owners WHERE owner='old'").get()},{generation:3,revision:9,last_op:'old-op',contract_version:10,writer_proof:'studio-v10:old-op:9:3'});
  assert.throws(()=>db.prepare("UPDATE island_owners SET revision=revision+1,contract_version=9,writer_proof='studio-v9:'||last_op||':'||(revision+1)||':'||generation WHERE owner='old'").run(),/topic_writer_incompatible/);checks++;
  db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at) VALUES('virgin',1,0,'','2026-01-01T00:00:00Z')").run();
  assert.throws(()=>db.prepare("UPDATE island_owners SET revision=1,last_op='old-write',contract_version=9,writer_proof='studio-v9:old-write:1:1' WHERE owner='virgin'").run(),/topic_writer_incompatible/);checks++;
  db.prepare("UPDATE island_owners SET revision=1,last_op='new-write',contract_version=10,writer_proof='studio-v10:new-write:1:1' WHERE owner='virgin'").run();eq(db.prepare("SELECT contract_version v FROM island_owners WHERE owner='virgin'").get().v,10);
 }finally{db.close();}
 // The genuine previously deployed source produces this legacy v9 file.
 const legacySHA='43a006543c142a8e1515b39efccc7f9ae098e60c';legacyDir=mkdtempSync(join(tmpdir(),'a9-true-v9-'));execFileSync('tar',['-xf','-','-C',legacyDir],{input:execFileSync('git',['archive',legacySHA,'lib','drizzle','app/api','package.json'],{maxBuffer:32*1024*1024})});symlinkSync(resolve('node_modules'),join(legacyDir,'node_modules'),'dir');
 const old=await createIslandHost({rootPath:legacyDir,owner:'a9-real-v9-source'});let trueV9;
 try{await yes(old,'POST','/selves',op({name:'旧版合成分身',idea:'真实v9源码备份'}));trueV9=await yes(old,'GET','/export');eq(trueV9.version,9);eq(Object.hasOwn(trueV9.data,'topics'),false);}finally{old.cleanup();}
 mkdirSync('outputs/a9',{recursive:true});writeFileSync('outputs/a9/true-v9-backup.json',JSON.stringify(trueV9,null,2)+'\n');const oldRecovery=await verifyIslandBackup(trueV9);ok(oldRecovery.passed);
 console.log(JSON.stringify({passed:true,checks,httpRequests:requests,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,recoveryChecks:recovered.checks,trueV9RecoveryChecks:oldRecovery.checks,trueV9Source:legacySHA,negativeCases:negatives.length,scope:'Actual current HTTP/import/export and isolated SQLite; separate topic drafts, immutable legacy originals, strict topic links and v9-to-v10 writer guard. Not production disaster recovery or model semantics.'}));
}finally{h.cleanup();if(legacyDir)rmSync(legacyDir,{recursive:true,force:true});}
