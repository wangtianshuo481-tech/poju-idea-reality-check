import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0,calls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(x,m)=>{assert.ok(x,m);checks++;},id=()=>crypto.randomUUID();
const response=(reply,sourceIds=[])=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:reply,sourceIds,segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:10,output_tokens:20,total_tokens:30}});
const h=await createIslandHost({owner:'a6-guards-owner',caller:async()=>{calls++;return response('合成正文');}});
const req=async(method,path,body,options)=>{const r=await h.http(method,path,body,options);return {status:r.status,data:await r.json()};};
const yes=async(method,path,body)=>{const r=await req(method,path,body);eq(r.status,200,JSON.stringify(r.data.error));return r.data;};
const op=extra=>({generation:1,operationId:id(),...extra});
try{
 let actor=(await yes('POST','/selves',op({name:'合成',idea:'合成条件'}))).self;
 const base={generation:1,selfId:actor.id,baseVersion:actor.version,kind:'talk',text:'请生成一篇五节说明。',materialIds:[],capabilityPolicy:'none'};
 const standard=(await yes('POST','/runs/preflight',base)).preflight,long=(await yes('POST','/runs/preflight',{...base,responseMode:'long_v1'})).preflight;
 eq(standard.replyLimit,1200);eq(long.replyLimit,3000);ok(standard.contextHash!==long.contextHash,'Contract change is bound into the server preflight hash');
 const prior=(await yes('GET','/world')).ai.usedToday;
 const changed=await req('POST','/runs',op({...base,responseMode:'long_v1',expectedContextHash:standard.contextHash}));
 eq(changed.data.error?.code,'context_preflight_changed');eq(calls,0);eq((await yes('GET','/world')).ai.usedToday,prior,'Mismatch cannot spend quota');
 h.setCaller(async()=>{calls++;return response('字'.repeat(1201));});
 const ordinary=(await yes('POST','/runs',op(base))).run;eq(ordinary.status,'failed');eq(ordinary.error.code,'reply_too_long');
 eq((await yes('GET','/world')).events.filter(e=>e.runId===ordinary.id&&e.type==='speech').length,0,'Ordinary contract remains at 1200');
 h.setCaller(async()=>{calls++;return response('字'.repeat(3001));});
 const tooLong=(await yes('POST','/runs',op({...base,responseMode:'long_v1'}))).run;eq(tooLong.status,'failed');eq(tooLong.error.code,'reply_too_long');
 eq((await yes('GET','/world')).events.filter(e=>e.runId===tooLong.id&&e.type==='speech').length,0,'Oversize long reply is never silently truncated');
 h.setCaller(async()=>{calls++;return response('合成回复', ['foreign-source']);});
 const badSource=(await yes('POST','/runs',op({...base,responseMode:'long_v1'}))).run;eq(badSource.status,'failed');eq(badSource.error.code,'source_out_of_scope');
 h.setCaller(async()=>{calls++;return {status:'incomplete',incomplete_details:{reason:'max_output_tokens'},output:[]};});
 const incomplete=(await yes('POST','/runs',op({...base,responseMode:'long_v1'}))).run;eq(incomplete.status,'failed');eq(incomplete.error.code,'model_output_limit');
 let retryBody;h.setCaller(async body=>{calls++;retryBody=body;return response('长'.repeat(3000));});
 const retried=(await yes('POST',`/runs/${incomplete.id}/retry`,op({}))).run;eq(retried.id,incomplete.id);eq(retried.attempt,2);eq(retried.responseMode,'long_v1');eq(retried.status,'ready');eq(retried.beats[0].line.length,3000);eq(JSON.parse(retryBody.input[1].content).responseMode,'long_v1');
 const originalMessages=(await yes('GET','/world')).events.filter(e=>e.runId===retried.id&&e.type==='user');eq(originalMessages.length,1,'Retry does not duplicate the original question');
 const legacy=structuredClone(await yes('GET','/export'));legacy.version=7;/* Fields added after v7 (product contracts v22, AI usage v21, guidance/time v20, tasks v13+, suggestions v15, provenance v12, preparation v11). */delete legacy.productContracts;delete legacy.aiUsageEvidence;delete legacy.data.timePlans;delete legacy.data.guidanceChanges;delete legacy.data.temporaryTasks;delete legacy.data.temporaryArtifacts;delete legacy.data.manuscriptSuggestions;legacy.data.memories=legacy.data.memories.map(({guidance,guidanceHistory,...m})=>m);legacy.data.materials=legacy.data.materials.map(({provenance,deletion,...m})=>m);legacy.data.drafts=legacy.data.drafts.map(({preparation,...d})=>d);delete legacy.materialDeletions;delete legacy.data.manuscripts;delete legacy.data.topics;legacy.data.runs=legacy.data.runs.filter(r=>!r.responseMode).map(({contextReceipt,replyEvidence,sourceSegments,...oldRun})=>oldRun);legacy.data.events=legacy.data.events.filter(e=>!e.runId||legacy.data.runs.some(r=>r.id===e.runId));
 const legacyRoundtrip=await verifyIslandBackup(legacy);ok(legacyRoundtrip.passed,'A genuinely old-shaped v7 backup still restores');
 const advanceOp=op({expectedIndex:0}),advanced=await yes('POST',`/runs/${retried.id}/advance`,advanceOp);eq(advanced.run.status,'completed');
 await yes('POST',`/runs/${retried.id}/advance`,advanceOp);
 let world=await yes('GET','/world');eq(world.events.filter(e=>e.runId===retried.id&&e.type==='speech').length,1,'Advance replay does not duplicate the long document');
 const speech=world.events.find(e=>e.runId===retried.id&&e.type==='speech');eq(speech.text.length,3000);actor=world.selves.find(s=>s.id===actor.id);ok(actor.lastLine.length<=1200,'Legacy self summary remains within its bound');
 const results=await yes('GET',`/selves/${actor.id}/results`);ok(results.items.some(item=>item.id===speech.id&&item.canContinue),'Long result is indexed and can be continued');
 const record=await yes('GET',`/selves/${actor.id}/records/${speech.id}`);eq(record.event.text,speech.text);ok(record.record.canContinue);
 const backup=await yes('GET','/export'),pretendOld=structuredClone(backup);pretendOld.version=7;
 const target=await createIslandHost({owner:'a6-backup-target'});
 try{await assert.rejects(()=>target.call('POST','/import',op({backup:pretendOld})),e=>e.status===400);checks++;eq((await target.call('GET','/world')).generation,1,'Mislabelled long backup is rejected atomically');}
 finally{target.cleanup();}
 assert.throws(()=>h.sql.prepare("UPDATE island_owners SET contract_version=7,writer_proof='studio-v7:'||last_op||':'||revision||':'||generation WHERE owner=?").run(h.owner),/(?:completion|delivery|capacity)_writer_incompatible/);checks++;
 // A provider completing after a stop must never publish its document.
 let release,started;const startedPromise=new Promise(r=>started=r);h.setCaller(async()=>{calls++;started();return await new Promise(r=>release=()=>r(response('迟到的长文'.repeat(200))));});
 const latePromise=req('POST','/runs',op({...base,baseVersion:actor.version,responseMode:'long_v1',text:'合成延迟长文'}));await startedPromise;
 world=await yes('GET','/world');const pending=world.runs.find(r=>r.status==='planning'&&r.input==='合成延迟长文');ok(pending);
 await yes('POST',`/runs/${pending.id}/stop`,op({}));release();const late=await latePromise;eq(late.status,200);eq(late.data.run.status,'cancelled');
 world=await yes('GET','/world');eq(world.events.filter(e=>e.runId===pending.id&&e.type==='speech').length,0,'Late long response is not written after stop');
 const foreign=await req('POST','/runs/preflight',{...base,responseMode:'long_v1'},{owner:'other-owner'});eq(foreign.status,404,'Preflight cannot access another owner');
 // Exercise the new migration against an existing v7 owner, not only a new database.
 const db=new DatabaseSync(':memory:');try{for(const f of readdirSync('drizzle').filter(f=>/^000[0-6].*\.sql$/.test(f)).sort())db.exec(readFileSync('drizzle/'+f,'utf8').replace(/--> statement-breakpoint/g,''));
  db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at,contract_version,writer_proof) VALUES('old-owner',3,9,'old-op','2026-01-01T00:00:00Z',7,'studio-v7:old-op:9:3')").run();
  db.exec(readFileSync('drizzle/0007_long_reply_contract.sql','utf8').replace(/--> statement-breakpoint/g,''));
  const old=db.prepare("SELECT generation,revision,last_op,contract_version,writer_proof FROM island_owners WHERE owner='old-owner'").get();eq({...old},{generation:3,revision:9,last_op:'old-op',contract_version:8,writer_proof:'studio-v8:old-op:9:3'});
  assert.throws(()=>db.prepare("UPDATE island_owners SET contract_version=7,writer_proof='studio-v7:'||last_op||':'||revision||':'||generation WHERE owner='old-owner'").run(),/document_writer_incompatible/);checks++;
 }finally{db.close();}
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'actual HTTP and isolated SQLite; includes v7-to-v8 writer guard and stop/retry/backup checks'}));
}finally{h.cleanup();}
