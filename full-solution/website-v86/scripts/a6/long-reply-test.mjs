import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

// The response is an independent, deterministic five-section fixture. Only the
// external model is synthetic; HTTP, authorization, persistence and restore
// use the application's actual handlers and isolated SQLite.
let checks=0,calls=0,lastRequest;
const equal=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const ok=(value,label)=>{assert.ok(value,label);checks++;};
const id=()=>crypto.randomUUID();
const text='仍是合成角色。请给一份约1500字的完整说明，分五节：已有事实、可迁移经验、需核对的条件、自我介绍示例、目前未知。不要替她决定，不编造经历。';
const sections=['已有事实','可迁移经验','需核对的条件','自我介绍示例','目前未知'].map((title,i)=>`${i+1}. ${title}\n${'合成内容，保持考虑而不代替决定。'.repeat(18)}`);
const document=sections.join('\n\n');
const h=await createIslandHost({owner:'a6-long-synthetic',caller:async body=>{calls++;lastRequest=body;return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:document,sourceIds:[],segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:100,output_tokens:1000,total_tokens:1100}};}});
async function request(method,path,body){const response=await h.http(method,path,body),data=await response.json();return {status:response.status,data};}
async function success(method,path,body){const r=await request(method,path,body);equal(r.status,200,JSON.stringify(r.data.error));return r.data;}
try{
 const self=(await success('POST','/selves',{generation:1,operationId:id(),name:'合成分身',idea:'仅为验收构造'})).self;
 await success('POST','/drafts',{generation:1,operationId:id(),selfId:self.id,baseVersion:0,text});
 const p={generation:1,selfId:self.id,baseVersion:self.version,kind:'talk',text,materialIds:[],capabilityPolicy:'none',responseMode:'long_v1'};
 const before=(await success('GET','/world')).ai.usedToday;
 const preflight=(await success('POST','/runs/preflight',p)).preflight;
 equal(preflight.replyLimit,3000,'long response preflight must disclose its actual bound');
 equal(calls,0,'preflight does not call the model');
 equal((await success('GET','/world')).ai.usedToday,before,'preflight does not consume quota');
 const run=(await success('POST','/runs',{...p,operationId:id(),expectedContextHash:preflight.contextHash})).run;
 equal(run.status,'ready');equal(run.responseMode,'long_v1');equal(calls,1);ok(lastRequest.max_output_tokens>1400,'long mode has a separately bounded output budget');
 equal(run.beats.length,1);equal(run.beats[0].line,document);ok(document.length>1200&&document.length<=3000);
 const advanced=await success('POST',`/runs/${run.id}/advance`,{generation:1,operationId:id(),expectedIndex:0});
 equal(advanced.run.status,'completed');
 const world=await success('GET','/world'),events=world.events.filter(e=>e.runId===run.id&&e.type==='speech');
 equal(events.length,1);equal(events[0].text,document,'all five sections survive as one reply');
 equal(world.drafts.find(d=>d.selfId===self.id)?.text,'','consumed draft cleared only after completion');
 const backup=await success('GET','/export');equal(backup.version,23);equal(backup.data.runs.find(r=>r.id===run.id).beats[0].line,document);
 const recovery=await verifyIslandBackup(backup);ok(recovery.passed,'long document survives isolated export/import round trip');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,documentChars:document.length,recoveryChecks:recovery.checks}));
}finally{h.cleanup();}
