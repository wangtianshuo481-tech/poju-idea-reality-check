import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

// Test actual authorized assembly and persistence, not the synthetic model's
// semantic quality. Expected original conditions never come from the reply.
let checks=0,calls=0,captured;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(a,m)=>{assert.ok(a,m);checks++;},id=()=>crypto.randomUUID();
const frozen=JSON.parse(readFileSync(new URL('../../docs/evidence/UX37-live-cases-2026-11-03.json',import.meta.url),'utf8'));
const original=frozen.find(item=>item.id==='L02').task;
const mistaken=frozen.find(item=>item.id==='L03').reply;
let reply=mistaken;
const h=await createIslandHost({owner:'a7-delivery-synthetic',caller:async body=>{calls++;captured=JSON.parse(body.input[1].content);return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:reply,sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
const op=extra=>({generation:1,operationId:id(),...extra});
async function yes(method,path,body){const r=await h.http(method,path,body),data=await r.json();eq(r.status,200,JSON.stringify(data.error));return data;}
async function current(){return(await yes('GET','/world')).selves[0];}
async function complete(run){eq(run.status,'ready',JSON.stringify(run.error));await yes('POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));return(await yes('GET','/world')).events.find(e=>e.type==='speech'&&e.runId===run.id);}
try{
 const self=(await yes('POST','/selves',op({name:'合成分身',idea:'仅作源文链验收'}))).self;
 const first=(await yes('POST','/runs',op({selfId:self.id,baseVersion:self.version,kind:'talk',text:original,materialIds:[],capabilityPolicy:'none'}))).run;
 let target=await complete(first);const source=(await yes('GET','/world')).events.find(e=>e.runId===first.id&&e.type==='user');ok(source);
 const insert=h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)');
 for(let n=0;n<24;n++){const e={id:'filler-'+n,selfId:self.id,type:'user',text:'合成无关闲聊'+n,createdAt:`2099-01-01T00:00:${String(n).padStart(2,'0')}.000Z`,fictional:false};insert.run(h.owner,1,'event',e.id,self.id,1,e.createdAt,JSON.stringify(e));}
 for(const instruction of [frozen.find(item=>item.id==='L03').task,'请再缩短，仍保留考虑与否定。','请翻译成英文，不增加新经历。']){
  const actor=await current(),input=instruction+'\n\n请继续修改这份成果（原记录 '+target.id+'）：\n'+target.text;
  const p={generation:1,selfId:self.id,baseVersion:actor.version,kind:'talk',text:input,materialIds:[],capabilityPolicy:'none'};
  const pre=(await yes('POST','/runs/preflight',p)).preflight;
  ok(!pre.basis.history.some(e=>e.id===source.id),'Original condition is outside the ordinary 18-record window');
  ok(pre.basis.revision?.ownerInputs.some(e=>e.eventId===source.id),'Revision preflight identifies the actual additional original input');
  const before=calls;reply='仍考虑，尚未决定；每周最多3小时，不接受周末，没有独立负责项目。';
  const run=(await yes('POST','/runs',op({...p,expectedContextHash:pre.contextHash}))).run;eq(calls,before+1,'One model call, no hidden judge/retry');
  const provenance=captured.revision;ok(provenance,'Actual provider context includes revision sources');
  eq(provenance.priorTargets,undefined,'Older AI versions are available for UI comparison but are not extra model context');
  eq(provenance.targets.map(t=>t.eventId),[target.id]);eq(provenance.targets[0].text,target.text);
  const origin=provenance.ownerInputs.find(e=>e.eventId===source.id);ok(origin);eq(origin.hash,createHash('sha256').update(original).digest('hex'));eq(origin.spans.map(s=>s.text).join(''),original);
  ok(!provenance.ownerInputs.flatMap(e=>e.spans).some(s=>s.text.includes('时间灵活')),'Quoted mistaken AI text is never promoted into original user conditions');
  ok(captured.sourceIds.includes(source.id),'Provided original user record can be cited within this run');
  const newlySaved=(await yes('GET','/world')).events.find(e=>e.runId===run.id&&e.type==='user');ok(newlySaved.sourceIds.includes(source.id),'Durable dependency retains original condition binding');
  target=await complete(run);
  const sources=await yes('GET',`/selves/${self.id}/sources?generation=1&eventId=${target.id}`);
  const suppliedOriginal=sources.provided.find(item=>item.id===source.id);ok(suppliedOriginal?.bodyProvided,'Original user condition is recorded as additional supplied text');eq(suppliedOriginal.text,original);
  ok(!sources.provided.filter(item=>item.title==='改稿关联的原始用户表达').some(item=>item.text.includes('时间灵活')),'Source display also excludes quoted model hallucinations from original conditions');
 }
 // A v3 response can be syntactically valid while dropping the original cap.
 // Preserve this negative case explicitly; the current guard must reject it.
 reply='合成候选：仍在考虑，未决定，不接受周末。';
 const failedActor=await current(),missingCap=(await yes('POST','/runs',op({selfId:self.id,baseVersion:failedActor.version,kind:'talk',text:'请继续修改这份成果（原记录 '+target.id+'）：\n'+target.text,materialIds:[],capabilityPolicy:'none'}))).run;
 eq(missingCap.status,'failed');eq(missingCap.error.code,'reply_condition_mismatch');ok(!(await yes('GET','/world')).events.some(e=>e.runId===missingCap.id&&e.type==='speech'),'Known missing-limit fixture is rejected, never accepted as completed');
 const detail=await yes('GET',`/selves/${self.id}/records/${target.id}`);ok(detail.revision.ownerInputs.some(e=>e.eventId===source.id));ok(detail.revision.priorTargets.length===1,'Current revision exposes its direct original draft for comparison');
 const backup=await yes('GET','/export');eq(backup.version,23,'Current complete backup includes the named-manuscript contract');const recovery=await verifyIslandBackup(backup);ok(recovery.passed);
 const memory=(await yes('POST','/memories',op({selfId:self.id,sourceEventId:source.id,text:original,subject:'self',kind:'consideration'}))).memory;
 await yes('PATCH',`/memories/${memory.id}`,op({baseVersion:memory.version,active:false}));
 const withdrawn=await yes('GET',`/selves/${self.id}/records/${target.id}`);eq(withdrawn.record.canContinue,false,'Withdrawn original source does not return through its descendant revision');
 const callsBefore=calls,actor=await current(),blocked=await h.http('POST','/runs/preflight',{generation:1,selfId:self.id,baseVersion:actor.version,kind:'talk',text:'请继续修改这份成果（原记录 '+target.id+'）：\n'+target.text,materialIds:[],capabilityPolicy:'none'});eq(blocked.status,409);eq(calls,callsBefore);
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,recoveryChecks:recovery.checks,scope:'actual HTTP/SQLite and model-request assembly; not semantic preservation proof'}));
}finally{h.cleanup();}
