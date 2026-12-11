import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';

// Public HTTP/service paths against isolated SQLite. All names and text are synthetic.
let checks=0, providerCalls=0, captured, requests=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(a,m)=>{assert.ok(a,m);checks++;},id=()=>crypto.randomUUID();
const h=await createIslandHost({owner:'a5-basis-owner',caller:async body=>{providerCalls++;captured=JSON.parse(body.input[1].content);return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成旧稿：只是考虑，不辞职。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
async function req(method,path,body,options){requests++;const response=await h.http(method,path,body,options),data=await response.json();return {status:response.status,data};}
async function yes(method,path,body){const r=await req(method,path,body);eq(r.status,200,JSON.stringify(r.data.error));return r.data;}
const mutation=x=>({generation:1,operationId:id(),...x});
const snapshot=()=>Object.fromEntries(['island_owners','island_objects','island_operations','island_quota'].map(table=>[table,h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
const materialRef=m=>({id:m.id,version:m.version,hash:createHash('sha256').update(JSON.stringify({attitude:m.attitude,id:m.id,notes:m.notes,text:m.text,version:m.version})).digest('hex')});
try {
 let self=(await yes('POST','/selves',mutation({name:'合成甲',idea:'只考虑，不决定'}))).self;
 const foreign=(await yes('POST','/selves',mutation({name:'合成乙',idea:'OTHER_PRIVATE_SELF'}))).self;
 const first=(await yes('POST','/runs',mutation({selfId:self.id,baseVersion:self.version,kind:'talk',text:'原始条件：不辞职。',materialIds:[],capabilityPolicy:'none'}))).run;
 eq(first.status,'ready');await yes('POST',`/runs/${first.id}/advance`,mutation({expectedIndex:0}));
 let world=await yes('GET','/world'),oldReply=world.events.find(e=>e.runId===first.id&&e.type==='speech');self=world.selves.find(s=>s.id===self.id);ok(oldReply);
 const selected=(await yes('POST','/materials',mutation({selfId:self.id,title:'已选合成材料',text:'PRIVATE_SELECTED_BODY_SENTINEL',attitude:'reference'}))).material;
 const unselected=(await yes('POST','/materials',mutation({selfId:self.id,title:'未选合成材料',text:'PRIVATE_UNSELECTED_BODY_SENTINEL',attitude:'later'}))).material;
 const other=(await yes('POST','/materials',mutation({selfId:foreign.id,title:'其他分身材料',text:'OTHER_SELF_BODY_SENTINEL',attitude:'reference'}))).material;
 // Independent fixture history: row 4 depends on an unselected source and is
 // suppressed; only the last 18 still-authorized records are supplied.
 const put=h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)');
 for(let n=1;n<=24;n++) { const event={id:`history-${String(n).padStart(2,'0')}`,selfId:self.id,type:'user',text:`PRIVATE_HISTORY_SENTINEL_${n}：只是考虑，不决定。`,createdAt:`2099-01-01T00:00:${String(n).padStart(2,'0')}.000Z`,fictional:false,...(n===4?{sourceIds:[unselected.id]}:{})};put.run(h.owner,1,'event',event.id,self.id,1,event.createdAt,JSON.stringify(event)); }
 const otherEvent={id:'foreign-history',selfId:foreign.id,type:'user',text:'OTHER_SELF_HISTORY_SENTINEL',createdAt:'2099-01-01T00:01:00.000Z',fictional:false};put.run(h.owner,1,'event',otherEvent.id,foreign.id,1,otherEvent.createdAt,JSON.stringify(otherEvent));
 const memory={id:'memory-a5',selfId:self.id,text:'PRIVATE_MEMORY_SENTINEL',subject:'self',kind:'consideration',sourceEventId:'history-20',active:true,version:1,createdAt:'2099-01-01T00:02:00.000Z',sourceHash:'a'.repeat(64),textOrigin:'owner_explicit'};put.run(h.owner,1,'memory',memory.id,self.id,1,memory.createdAt,JSON.stringify(memory));
 const text='请继续修改这份成果（原记录 '+oldReply.id+'）：\n'+oldReply.text+'\n合成：更简洁，不改变事实。';
 const p={generation:1,selfId:self.id,baseVersion:self.version,kind:'talk',text,materialIds:[selected.id],expectedMaterialRefs:[materialRef(selected)],capabilityPolicy:'none'};
 const before=snapshot(),beforeCalls=providerCalls;h.faults.beforeRun=()=>{throw Error('preflight attempted SQL write');};h.faults.beforeBatch=()=>{throw Error('preflight attempted transaction');};const check=(await yes('POST','/runs/preflight',p)).preflight;h.faults.beforeRun=null;h.faults.beforeBatch=null;
 eq(snapshot(),before,'Checking basis does not write or reserve quota');eq(providerCalls,beforeCalls);
 ok(check.basis,'Preflight exposes the prepared basis');eq(check.basis.version,1);eq(check.basis.history.length,18);eq(check.basis.history[0].id,'history-07');eq(check.basis.history.at(-1).id,'history-24');
 ok(!check.basis.history.some(e=>e.id==='history-04'));ok(!check.basis.history.some(e=>e.id==='foreign-history'));ok(check.basis.memories.some(m=>m.id==='memory-a5'));ok(!check.basis.history.some(e=>e.id===oldReply.id));ok(check.basis.explicitResults.includes(oldReply.id),'Older explicitly selected result is tracked as part of current input');
 eq(check.basis.materials.find(m=>m.id===selected.id).bodyProvided,true);eq(check.basis.materials.find(m=>m.id===unselected.id).bodyProvided,false);ok(!check.basis.materials.some(m=>m.id===other.id));eq(check.basis.method,null);
 for(const secret of ['PRIVATE_SELECTED_BODY_SENTINEL','PRIVATE_UNSELECTED_BODY_SENTINEL','PRIVATE_HISTORY_SENTINEL','PRIVATE_MEMORY_SENTINEL','OTHER_SELF','合成旧稿'])ok(!JSON.stringify(check).includes(secret),'Preflight receipt contains metadata, not private source bodies: '+secret);
 const result=(await yes('POST','/runs',{...p,operationId:id(),expectedContextHash:check.contextHash})).run;eq(result.status,'ready');eq(providerCalls,beforeCalls+1);
 eq(check.basis.history.map(e=>e.id),captured.events.map(e=>e.id),'Listed history is exactly the actual provider context');
 eq(check.basis.memories.map(e=>e.id),captured.memories.map(e=>e.id));eq(check.basis.materials.map(e=>[e.id,e.bodyProvided]),captured.materials.map(e=>[e.id,e.bodyProvided]));
 for(const event of captured.events)eq(check.basis.history.find(item=>item.id===event.id).hash,createHash('sha256').update(event.text).digest('hex'));
 eq(check.basis.memories[0].hash,createHash('sha256').update(captured.memories[0].text).digest('hex'));eq(check.basis.workspace,null);
 ok(captured.input.includes(oldReply.text));ok(!JSON.stringify(captured).includes('OTHER_SELF_BODY_SENTINEL'));ok(!JSON.stringify(captured).includes('PRIVATE_UNSELECTED_BODY_SENTINEL'));
 const isolated=await createIslandHost({owner:'a5-profile-synthetic'});
 try{
  const profile=(await isolated.call('POST','/profiles',mutation({label:'合成个人资料',roles:['学生'],stage:'考虑中',region:'',interests:[],strengths:[],constraints:[],about:'PROFILE_PRIVATE_SENTINEL',communication:'natural',documents:[]}))).profile;
  const created=await isolated.call('POST','/workspaces',mutation({profileId:profile.id,profileVersion:profile.version,name:'合成方法分身',idea:'合成构想',purpose:'合成用途',situationTags:[],situationText:'只考虑，不决定。',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}));
  const q=await isolated.call('POST','/runs/preflight',{generation:1,selfId:created.self.id,baseVersion:created.self.version,kind:'talk',text:'合成问题。',materialIds:[],skillId:'situation',capabilityPolicy:'none'});
  eq(q.preflight.basis.workspace,{workspaceVersion:created.workspace.version,profileId:profile.id,profileVersion:profile.version});eq(q.preflight.basis.method.kind,'built_in');ok(q.preflight.basis.method.name.length>0);ok(!JSON.stringify(q).includes('PROFILE_PRIVATE_SENTINEL'),'Preflight does not return profile body');
 }finally{isolated.cleanup();}
 const output={passed:true,checks,httpRequests:requests,syntheticProviderCalls:providerCalls,realProviderCalls:0,productionWrites:0};mkdirSync('outputs/a5',{recursive:true});writeFileSync('outputs/a5/context-basis-result.json',JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify(output));
} finally {h.cleanup();}
