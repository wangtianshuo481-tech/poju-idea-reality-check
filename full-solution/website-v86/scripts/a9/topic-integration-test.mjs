import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0,calls=0,captured;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const h=await createIslandHost({owner:'a9-cross-sources-synthetic',caller:async body=>{calls++;captured=JSON.parse(body.input[1].content);return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成保留稿第'+calls+'版：仅考虑，尚未决定，不接受周末；不代表本人事实。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
async function yes(method,path,body,options){const r=await h.http(method,path,body,options),d=await r.json();eq(r.status,200,JSON.stringify(d.error));return d;}
const world=()=>yes('GET','/world?topics=1');
async function talk(s,topic,text){const w=await world(),self=w.selves.find(x=>x.id===s.id),run=(await yes('POST','/runs',op({selfId:s.id,baseVersion:self.version,kind:'talk',text,materialIds:[],capabilityPolicy:'none',topicId:topic.id,topicEpoch:topic.epoch}))).run;eq(run.status,'ready',JSON.stringify(run.error));await yes('POST','/runs/'+run.id+'/advance',op({expectedIndex:0}));const current=await world();return current.events.find(e=>e.runId===run.id&&e.type==='speech');}
try{
 const self=(await yes('POST','/selves',op({name:'话题合成分身',idea:'合成用途，不是真实个人资料'}))).self;
 let A=(await yes('POST','/selves/'+self.id+'/topics',op({title:'合成申请A'}))).topic;
 const B=(await yes('POST','/selves/'+self.id+'/topics',op({title:'合成研究B'}))).topic;
 const eA=await talk(self,A,'合成A只考虑，不接受周末。');
 let record=(await yes('GET','/selves/'+self.id+'/records/'+eA.id));eq(record.record.topicId,A.id);eq(record.record.topicTitle,A.title);eq(record.record.canContinue,true);
 const keep=(await yes('POST','/selves/'+self.id+'/manuscripts',op({title:'跨话题明确引用的合成稿',eventId:eA.id,designation:'kept'}))).manuscript;
 const eB=await talk(self,B,'请在B中明确继续修改A的旧稿。\n\n请继续修改这份成果（原记录 '+eA.id+'）：\n'+eA.text);
 eq(eB.topicId,B.id);eq(captured.topic.id,B.id);eq(captured.revision.targets[0].eventId,eA.id,'Only an explicit checked wrapper includes the other topic draft');ok(!captured.events.some(e=>e.id===eA.id),'Other-topic AI draft is not ordinary history');
 await yes('POST','/drafts',op({selfId:self.id,topicId:A.id,topicEpoch:A.epoch,text:'A未发送文字',baseVersion:0}));
 await yes('POST','/drafts',op({selfId:self.id,topicId:B.id,topicEpoch:B.epoch,text:'B未发送文字',baseVersion:0}));
 A=(await yes('PATCH','/selves/'+self.id+'/topics/'+A.id,op({baseVersion:A.version,status:'archived'}))).topic;
 record=await yes('GET','/selves/'+self.id+'/records/'+eA.id);eq(record.record.canContinue,false);ok(record.record.restriction.includes('归档'));
 const saved=await yes('GET','/selves/'+self.id+'/manuscripts/'+keep.id);eq(saved.source.record.canContinue,false);eq(saved.source.event.text,eA.text);
 const callsBefore=calls;let w=await world();let r=await h.http('POST','/runs/preflight',{generation:1,selfId:self.id,baseVersion:w.selves[0].version,kind:'talk',text:'请继续修改这份成果（原记录 '+eA.id+'）：\n'+eA.text,topicId:B.id,topicEpoch:B.epoch,materialIds:[],capabilityPolicy:'none'});eq(r.status,409);eq(calls,callsBefore);
 A=(await yes('PATCH','/selves/'+self.id+'/topics/'+A.id,op({baseVersion:A.version,status:'active'}))).topic;eq(A.epoch,3);
 record=await yes('GET','/selves/'+self.id+'/records/'+eA.id);eq(record.record.canContinue,true,'Archive is a pause; completed source can be explicitly reused after reopening');
 const draftA=(await yes('GET','/drafts?selfId='+self.id+'&topicId='+A.id)).draft;eq(draftA.text,'A未发送文字');eq(draftA.topicEpoch,1,'Old unsent text remains readable after topic reopen');
 const draftB=(await yes('GET','/drafts?selfId='+self.id+'&topicId='+B.id)).draft;eq(draftB.text,'B未发送文字');
 const preview=await yes('GET','/selves/'+self.id+'/deletion');eq(preview.counts.topics,2);eq(preview.counts.manuscripts,1);
 w=await world();let actor=w.selves.find(x=>x.id===self.id);await yes('POST','/selves/'+self.id+'/trash',op({baseVersion:actor.version}));let trashed=(await world()).trashedSelves.find(s=>s.id===self.id);await yes('POST','/selves/'+self.id+'/restore',op({baseVersion:trashed.version}));actor=(await world()).selves.find(s=>s.id===self.id);
 const reopenedDraftA=(await yes('GET','/drafts?selfId='+self.id+'&topicId='+A.id)).draft,reopenedDraftB=(await yes('GET','/drafts?selfId='+self.id+'&topicId='+B.id)).draft;eq(reopenedDraftA.text,draftA.text);eq(reopenedDraftB.text,draftB.text);eq(reopenedDraftA.version,draftA.version+2);eq(reopenedDraftB.version,draftB.version+2);
 const before=h.sql.prepare('SELECT data FROM island_objects WHERE owner=? ORDER BY kind,id').all(h.owner);
 r=await h.http('POST','/drafts',op({selfId:self.id,topicId:A.id,topicEpoch:A.epoch,baseVersion:reopenedDraftA.version,text:'旧页不得覆盖'}));eq(r.status,409);eq((await r.json()).error.code,'self_lifecycle_changed');eq(h.sql.prepare('SELECT data FROM island_objects WHERE owner=? ORDER BY kind,id').all(h.owner),before);
 record=await yes('GET','/selves/'+self.id+'/records/'+eA.id);eq(record.record.canContinue,false,'Self lifecycle revocation stays distinct from topic pause');
 const legacy=await yes('GET','/world');eq(legacy.events.filter(e=>e.type==='speech').length,0);eq(legacy.drafts.filter(d=>d.topicId).length,0,'Old clients cannot render topic drafts into original chat');
 eq(calls,2);console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/SQLite explicit cross-topic quote, source/archive semantics, named draft, independent draft lifecycle and old-client world boundary'}));
}finally{h.cleanup();}
