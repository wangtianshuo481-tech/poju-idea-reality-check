import assert from 'node:assert/strict';
import {createIslandHost} from '../../scripts/island-test-host.mjs';

let checks=0,providerCalls=0;
const eq=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const op=()=>crypto.randomUUID();
const h=await createIslandHost({owner:'source-profile-synthetic-owner',caller:async()=>{providerCalls++;throw Error('Sources must not call a provider');}});
async function request(method,path,body,options){const response=await h.http(method,path,body,options);const value=await response.json();if(!response.ok)throw Object.assign(Error(value.error?.message),value.error,{status:response.status});return value;}
const snapshot=()=>JSON.stringify({owners:h.sql.prepare('SELECT * FROM island_owners ORDER BY owner').all(),objects:h.sql.prepare('SELECT * FROM island_objects ORDER BY owner,generation,kind,id').all(),operations:h.sql.prepare('SELECT * FROM island_operations ORDER BY owner,generation,id').all(),quota:h.sql.prepare('SELECT * FROM island_quota ORDER BY owner,day').all()});
const inspect=(selfId,eventId,generation=1)=>request('GET',`/selves/${selfId}/sources?generation=${generation}&eventId=${eventId}`);
const world=()=>request('GET','/world');
async function note(selfId,text){const w=await world(),workspace=w.workspaces.find(x=>x.selfId===selfId);return(await request('POST',`/workspaces/${workspace.id}/notes`,{generation:1,operationId:op(),baseVersion:workspace.version,text})).event;}
async function understand(selfId,source,text){return(await request('POST','/memories',{generation:1,operationId:op(),selfId,sourceEventId:source.id,text,subject:'self',kind:'consideration'})).memory;}
async function memoryEvent(memory){return(await world()).events.find(e=>e.type==='memory'&&e.sourceIds?.includes(memory.id));}

try{
 const profile=(await request('POST','/profiles',{generation:1,operationId:op(),label:'合成资料A',roles:['合成身份'],stage:'考虑中',region:'',interests:[],strengths:[],constraints:['合成资料的限制'],about:'只作隔离测试',communication:'natural',documents:[]})).profile;
 const initial=(await request('POST','/workspaces',{generation:1,operationId:op(),profileId:profile.id,profileVersion:profile.version,name:'合成A',idea:'只是构想',purpose:'核对授权来源',situationTags:[],situationText:'只是考虑，不是决定',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation'],customSkills:[],place:'atelier',color:'#558DA1'}));
 const A=initial.self,B=(await request('POST','/selves',{generation:1,operationId:op(),idea:'合成B独立范围'})).self;
 const original=await note(A.id,'我正在考虑一个合成方向，还没有决定。');
 const memory=await understand(A.id,original,'只是考虑，尚未决定。'),record=await memoryEvent(memory);
 ok(record,'actual memory route leaves an inspectable dependency record');
 const before=await inspect(A.id,record.id),sourceBefore=before.dependencies.find(item=>item.id===memory.id);
 eq(sourceBefore.availableForNextRun,true,'active memory with current-scope source is available');
 eq(sourceBefore.text,memory.text,'source text is preserved');
 eq(sourceBefore.bodyProvided,null,'a dependency without a matching Run is not invented supplied body');
 eq(before.citationStatus,'not_applicable','memory change event is not a model citation');
 eq(before.modelDeclared.length,0,'dependencies do not become model declarations');
 const material=(await request('POST','/materials',{generation:1,operationId:op(),selfId:A.id,title:'独立授权材料',text:'合成材料仍独立授权，不是原资料的副本。',attitude:'reference',notes:''})).material;
 const materialEvent=(await world()).events.find(e=>e.type==='material'&&e.sourceIds?.includes(material.id));
 eq((await inspect(A.id,materialEvent.id)).dependencies.find(item=>item.id===material.id).availableForNextRun,true);

 const prior=(await world()).workspaces.find(w=>w.selfId===A.id),actor=(await world()).selves.find(s=>s.id===A.id);
 const {id,selfId,version,createdAt,updatedAt,profileSnapshot,profileContextVersion,...fields}=prior;
 const detached=await request('PATCH',`/workspaces/${prior.id}`,{...fields,generation:1,operationId:op(),baseVersion:prior.version,baseSelfVersion:actor.version,profileId:null,profileVersion:null});
 eq(detached.workspace.profileContextVersion,2,'actual unlink creates a new authorization epoch');
 const preserved=(await world()).memories.find(item=>item.id===memory.id);eq(preserved.active,true,'record is not falsely rewritten as withdrawn');eq(preserved.version,1);
 const after=await inspect(A.id,record.id),oldMemory=after.dependencies.find(item=>item.id===memory.id),oldEvent=after.dependencies.find(item=>item.id===original.id);
 eq(oldMemory.availableForNextRun,false,'active old-profile memory cannot be labelled available');
 ok(oldMemory.readScope.includes('旧资料授权范围'),'paused cause is explicit');
 eq(oldMemory.text,memory.text,'history still shows original saved understanding');
 eq(oldMemory.version,1,'readonly scope computation does not rewrite memory version');
 eq(oldEvent.availableForNextRun,false,'historical original cannot be labelled future supply');
 ok(oldEvent.readScope.includes('仅供回看'),'original is explicitly historical');
 eq((await inspect(A.id,materialEvent.id)).dependencies.find(item=>item.id===material.id).availableForNextRun,true,'independent material remains authorized after unlink');

 const current=await note(A.id,'当前新范围里，我只是考虑，尚未决定。'),currentMemory=await understand(A.id,current,'当前条件仍未决定。'),currentRecord=await memoryEvent(currentMemory);
 eq((await inspect(A.id,currentRecord.id)).dependencies.find(item=>item.id===currentMemory.id).availableForNextRun,true,'new current-scope source is usable');
 // Synthetic legacy fixture: an old event with no recorded authorization epoch
 // must not be promoted into a workspace's current epoch merely by reading it.
 const withoutEpoch={...current};delete withoutEpoch.profileContextVersion;
 h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='event' AND id=?").run(JSON.stringify(withoutEpoch),h.owner,current.id);
 const legacy=(await inspect(A.id,currentRecord.id)).dependencies.find(item=>item.id===currentMemory.id);
 eq(legacy.availableForNextRun,false,'unknown legacy epoch is historical when a workspace exists');
 eq(legacy.text,currentMemory.text,'legacy scope check does not rewrite the saved understanding');
 h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='event' AND id=?").run(JSON.stringify(current),h.owner,current.id);
 const standaloneSource=(await world()).events.find(e=>e.selfId===B.id&&e.type==='change');
 const standaloneMemory=(await request('POST','/memories',{generation:1,operationId:op(),selfId:B.id,sourceEventId:standaloneSource.id,text:'仅是合成构想，不是现实经历。',subject:'scenario',kind:'simulation'})).memory;
 const standaloneRecord=await memoryEvent(standaloneMemory);
 eq((await inspect(B.id,standaloneRecord.id)).dependencies.find(item=>item.id===standaloneMemory.id).availableForNextRun,true,'direct legacy actor without a workspace keeps compatible scope');
 const storedBefore=snapshot();let writes=0;h.faults.beforeRun=sql=>{if(!/^SELECT\b/.test(sql))writes++;};
 await inspect(A.id,record.id);await inspect(A.id,currentRecord.id);
 const other=await h.http('GET',`/selves/${B.id}/sources?generation=1&eventId=${record.id}`);eq(other.status,404,'another self cannot open this history');
 const foreign=await h.http('GET',`/selves/${A.id}/sources?generation=1&eventId=${record.id}`,undefined,{owner:'other-synthetic-owner'});eq(foreign.status,404,'another account cannot open this history');
 const wrongGeneration=await h.http('GET',`/selves/${A.id}/sources?generation=2&eventId=${record.id}`);eq(wrongGeneration.status,409,'old generation lookup fails closed');
 h.faults.beforeRun=null;eq(writes,0,'source lookup stays pure readonly');eq(snapshot(),storedBefore,'source inspection cannot initialize accounts, alter active records or reserve quota');

 // Corrupted/missing historical source is not assumed to remain authorized.
 h.sql.prepare("DELETE FROM island_objects WHERE owner=? AND generation=1 AND kind='event' AND id=?").run(h.owner,current.id);
 const absent=(await inspect(A.id,currentRecord.id)).dependencies.find(item=>item.id===currentMemory.id);
 eq(absent.availableForNextRun,false);ok(absent.readScope.includes('无法'),'missing source is disclosed');eq(absent.text,currentMemory.text,'original understanding remains available as historical text');
 eq(providerCalls,0,'all source/profile route checks use zero provider requests');
 console.log(JSON.stringify({passed:true,checks,providerCalls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/profile unlink and isolated SQLite provenance availability, not model semantics'}));
}finally{h.faults.beforeRun=null;h.cleanup();}
