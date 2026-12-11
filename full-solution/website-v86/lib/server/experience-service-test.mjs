import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../../scripts/island-test-host.mjs';

// Synthetic identities and text only. These exercise the actual HTTP route,
// current service source and isolated SQLite transactions, with no network.
let checks=0, providerCalls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const ok=(a,m)=>{assert.ok(a,m);checks++;};
const id=()=>crypto.randomUUID();
const hash=text=>createHash('sha256').update(text).digest('hex');
async function request(h,method,path,body,options={}){
 const response=await h.http(method,path,body,options);
 return {status:response.status,data:await response.json()};
}
async function success(h,method,path,body,options={}){
 const result=await request(h,method,path,body,options);
 eq(result.status,200,`${method} ${path}: ${JSON.stringify(result.data)}`);
 return result.data;
}
async function failure(h,method,path,body,code,options={}){
 const result=await request(h,method,path,body,options);
 ok(result.status>=400&&result.status<500,`${method} ${path} rejects: ${JSON.stringify(result.data)}`);
 if(code)eq(result.data.error?.code,code);
 return result;
}
const batch=(selfId,items)=>({generation:1,operationId:id(),selfId,items});
const item=(n)=>({clientItemId:`client-item-${n}`,title:`合成材料 ${n}`,text:`SYNTHETIC-MATERIAL-${n}：保留否定，不是真实个人信息。`});
const lookup=p=>`/operations/${p.operationId}?generation=${p.generation}&selfId=${p.selfId}&kind=material-batch`;
const snapshot=h=>({
 owners:h.sql.prepare('SELECT * FROM island_owners ORDER BY owner').all(),
 objects:h.sql.prepare('SELECT * FROM island_objects ORDER BY owner,generation,kind,id').all(),
 operations:h.sql.prepare('SELECT * FROM island_operations ORDER BY owner,generation,id').all(),
 quotas:h.sql.prepare('SELECT * FROM island_quota ORDER BY owner,day').all(),
});
async function actor(h,name='合成分身'){
 return (await success(h,'POST','/selves',{generation:1,operationId:id(),idea:'探索合成文字，非本人事实',name})).self;
}
function seedMaterials(h,selfId,count,start=0){
 const time=new Date().toISOString();
 const q=h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)');
 for(let n=start;n<start+count;n++){
  const material={id:`seed-${selfId}-${n}`,selfId,title:`合成库存${n}`,text:`SYNTHETIC-STOCK-${n}`,origin:'owner_note',attitude:'reference',notes:'',attached:n%2===0,version:1,createdAt:time};
  q.run(h.owner,1,'material',material.id,selfId,1,time,JSON.stringify(material));
 }
}
async function workspace(h){
 return success(h,'POST','/workspaces',{generation:1,operationId:id(),profileId:null,profileVersion:null,name:'合成公开研究分身',idea:'合成研究',purpose:'查找公开写作材料',situationTags:[],situationText:'不含私人原话',situationKind:'considering',publicTopics:['writing'],autoResearch:false,skills:['sources'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'});
}
const h=await createIslandHost({caller:async()=>{providerCalls++;throw Error('Provider must not run in deterministic contract tests');}});
try{
 const A=await actor(h), B=await actor(h,'另一个合成分身');
 const body=batch(A.id,[item(1),{...item(2),url:'https://example.org/synthetic'},item(3)]);
 const initial=snapshot(h);
 const saved=await success(h,'POST','/materials/batch',body);
 eq(saved.kind,'material-batch');eq(saved.operationId,body.operationId);eq(saved.generation,1);eq(saved.selfId,A.id);
 eq(saved.materials.length,3);eq(saved.receipts.length,3);
 saved.receipts.forEach((receipt,n)=>{
  const material=saved.materials.find(x=>x.id===receipt.materialId);
  ok(material,'receipt resolves an actual saved material');
  eq(receipt,{clientItemId:body.items[n].clientItemId,materialId:material.id,title:body.items[n].title,characters:body.items[n].text.length,contentHash:hash(body.items[n].text)});
  eq(material.selfId,A.id);eq(material.text,body.items[n].text);eq(material.title,body.items[n].title);
  eq(material.origin,'owner_note');eq(material.attached,true);
 });
 const current=snapshot(h);
 eq(current.owners[0].revision,initial.owners[0].revision+1,'all batch materials share one mutation');
 eq(current.operations.length,initial.operations.length+1,'one operation receipt per batch');
 eq(current.objects.filter(x=>x.kind==='material').length,3);
 const savedEvents=current.objects.filter(x=>x.kind==='event').map(x=>JSON.parse(x.data)).filter(e=>e.type==='material');
 ok(savedEvents.length>=1,'atomic batch creates source-linked material event');
 const eventSources=new Set(savedEvents.flatMap(x=>x.sourceIds||[]));
 ok(saved.receipts.every(x=>eventSources.has(x.materialId)),'each actual material is linked to a material event');
 eq(await success(h,'POST','/materials/batch',body),saved,'same operation replays the exact receipt');
 eq(snapshot(h),current,'replay makes no data changes');
 const concurrent=await Promise.all([success(h,'POST','/materials/batch',body),success(h,'POST','/materials/batch',body)]);
 eq(concurrent,[saved,saved]);eq(snapshot(h),current);
 await failure(h,'POST','/materials/batch',{...body,items:[{...body.items[0],text:'changed'},...body.items.slice(1)]},'operation_changed');
 eq(snapshot(h),current,'operation binding rejects changed text');
 // Both requests must pass their first read and reach mutate before either CAS
 // executes. Replaying an already completed operation does not prove this race.
 const firstConcurrent=batch(A.id,[item('first-race-1'),item('first-race-2')]);
 const beforeFirstConcurrent=snapshot(h);let arrivals=0,release;
 const gate=new Promise(resolve=>{release=resolve;});
 const gateTimeout=setTimeout(()=>release(),2000);
 h.faults.beforeBatch=async()=>{arrivals++;if(arrivals===2)release();await gate;};
 try{
  const firstResults=await Promise.all([success(h,'POST','/materials/batch',firstConcurrent),success(h,'POST','/materials/batch',firstConcurrent)]);
  eq(arrivals,2,'both first attempts reached CAS');eq(firstResults[0],firstResults[1],'simultaneous first attempts return identical actual material IDs');
  const afterFirstConcurrent=snapshot(h);
  eq(afterFirstConcurrent.owners[0].revision,beforeFirstConcurrent.owners[0].revision+1);
  eq(afterFirstConcurrent.operations.length,beforeFirstConcurrent.operations.length+1);
  eq(afterFirstConcurrent.objects.filter(x=>x.kind==='material').length,beforeFirstConcurrent.objects.filter(x=>x.kind==='material').length+2);
 }finally{clearTimeout(gateTimeout);h.faults.beforeBatch=null;}

 const invalidCases=[
  batch(A.id,[item('valid'),{...item('bad'),text:''}]),
  batch(A.id,[item('valid'),{...item('bad'),text:'字'.repeat(4001)}]),
  batch(A.id,[item('one'),item('two'),item('three'),item('four')]),
  batch(A.id,[]),
  batch(A.id,[item('duplicate'),item('duplicate')]),
  batch(A.id,[{...item('url'),url:'javascript:alert(1)'}]),
 ];
 for(const invalid of invalidCases){
  const before=snapshot(h);await failure(h,'POST','/materials/batch',invalid);eq(snapshot(h),before,'entire invalid batch rolls back before mutation');
 }
 const fault=batch(A.id,[item('fault-first'),item('fault-second'),item('fault-third')]);
 const beforeFault=snapshot(h);let materialInserts=0;
 h.faults.beforeRun=(query,values)=>{if(query.startsWith('INSERT INTO island_objects')&&values[2]==='material'&&++materialInserts===2)throw Error('injected second material write failure');};
 try{const failed=await request(h,'POST','/materials/batch',fault);eq(failed.status,503);}finally{h.faults.beforeRun=null;}
 eq(snapshot(h),beforeFault,'SQLite rollback includes prior material, event, owner revision and operation');
 const retry=await success(h,'POST','/materials/batch',fault);eq(retry.materials.length,3,'same pending operation can succeed after transaction fault');

 let writes=0;h.faults.beforeRun=()=>{writes++;};
 const beforeRead=snapshot(h);
 try{
  eq(await success(h,'GET',lookup(body)),{found:true,...saved});
  eq(await success(h,'GET',lookup({...body,operationId:id()})),{found:false});
  const wrongSelf=await request(h,'GET',lookup({...body,selfId:B.id}));
  ok(wrongSelf.status===404||wrongSelf.status===200&&wrongSelf.data.found===false,'receipt is bound to the original self');
  const wrongOwner=await request(h,'GET',lookup(body),undefined,{owner:'unrelated-synthetic-owner'});
  ok(wrongOwner.status===404||wrongOwner.status===200&&wrongOwner.data.found===false,'receipt is owner scoped');
  await failure(h,'GET',lookup({...body,generation:2}),undefined,'generation_changed');
  const wrongKind=await request(h,'GET',lookup(body).replace('kind=material-batch','kind=run'));
  ok(wrongKind.status>=400||wrongKind.data.found===false,'unsupported kind cannot expose another operation');
  eq(writes,0,'operation GET performs zero writes, even for unknown owner');
  eq(snapshot(h),beforeRead,'operation reads do not initialize an owner or reserve quota');
 }finally{h.faults.beforeRun=null;}
 const unrelated=await success(h,'POST','/materials',{generation:1,operationId:id(),selfId:A.id,title:'旧单份接口',text:'LEGACY-SINGLE-MATERIAL'});
 ok(unrelated.material.id);eq(unrelated.material.text,'LEGACY-SINGLE-MATERIAL');
 const singleOperation=h.sql.prepare('SELECT id FROM island_operations WHERE owner=? AND data LIKE ?').get(h.owner,'%LEGACY-SINGLE-MATERIAL%');
 eq(await success(h,'GET',lookup({...body,operationId:singleOperation.id})),{found:false},'single-material operation is not a batch receipt');
 await failure(h,'POST','/materials/batch',batch(A.id,[item('wrong-owner')]),'not_found',{owner:'different-synthetic-owner'});
 await failure(h,'POST','/materials/batch',{...batch(A.id,[item('wrong-gen')]),generation:2},'generation_changed');

 // The stored request hash must be checked; merely trusting response.selfId leaks
 // a valid-looking receipt if operation response data is stale or damaged.
 const stored=h.sql.prepare('SELECT request_hash,data FROM island_operations WHERE owner=? AND generation=1 AND id=?').get(h.owner,body.operationId);
 h.sql.prepare('UPDATE island_operations SET request_hash=? WHERE owner=? AND generation=1 AND id=?').run('0'.repeat(64),h.owner,body.operationId);
 try{await failure(h,'GET',lookup(body));}finally{h.sql.prepare('UPDATE island_operations SET request_hash=?,data=? WHERE owner=? AND generation=1 AND id=?').run(stored.request_hash,stored.data,h.owner,body.operationId);}

 const full=await createIslandHost({caller:async()=>{providerCalls++;throw Error('full library must reject before provider');}});
 try{
  const {self:actor,workspace:ws}=await workspace(full);seedMaterials(full,actor.id,79);
  const before=snapshot(full);
  await failure(full,'POST','/materials/batch',batch(actor.id,[item('80'),item('81'),item('82')]),'material_limit');
  eq(snapshot(full),before,'79+3 does not partially save or change revision');
  const last=await success(full,'POST','/materials/batch',batch(actor.id,[item('80')]));eq(last.receipts.length,1);
  eq(full.sql.prepare("SELECT count(*) AS n FROM island_objects WHERE owner=? AND kind='material' AND self_id=?").get(full.owner,actor.id).n,80);
  const beforeSearch=snapshot(full);
  await failure(full,'POST','/research',{generation:1,operationId:id(),selfId:actor.id,workspaceVersion:ws.version},'material_limit');
  eq(snapshot(full),beforeSearch,'full-library plan reserves no run, quota or operation');eq(providerCalls,0);
  const time=new Date().toISOString(),failedSearch={id:id(),selfId:actor.id,otherSelfId:null,kind:'search',status:'failed',input:'合成公开写作材料',version:2,index:0,beats:[],sceneNote:'',createdAt:time,updatedAt:time,generation:1,operationId:id(),attempt:1,error:{code:'model_error',message:'合成的先前失败'},_versions:{[actor.id]:actor.version},_materials:{},_memories:{},_requestHash:hash('synthetic-public-query'),_startedAt:time,_selectedMaterialIds:[],_researchRequested:true};
  full.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)').run(full.owner,1,'run',failedSearch.id,actor.id,failedSearch.version,time,JSON.stringify(failedSearch));
  const beforeRetry=snapshot(full);
  await failure(full,'POST',`/runs/${failedSearch.id}/retry`,{generation:1,operationId:id()},'material_limit');
  eq(snapshot(full),beforeRetry,'full-library search retry reserves no quota, operation or changed run');eq(providerCalls,0);
 }finally{full.cleanup();}
 const capacityRace=await createIslandHost({caller:async()=>{providerCalls++;throw Error('batch races must not call provider');}});
 try{
  const racer=await actor(capacityRace,'合成容量竞争分身');seedMaterials(capacityRace,racer.id,79);
  const beforeRace=snapshot(capacityRace),first=batch(racer.id,[item('capacity-first')]),second=batch(racer.id,[item('capacity-second')]);
  let arrivals=0,release;const gate=new Promise(resolve=>{release=resolve;});const timer=setTimeout(()=>release(),2000);
  capacityRace.faults.beforeBatch=async()=>{arrivals++;if(arrivals===2)release();await gate;};
  try{
   const results=await Promise.all([request(capacityRace,'POST','/materials/batch',first),request(capacityRace,'POST','/materials/batch',second)]);
   eq(arrivals,2,'both competing operations pass preflight before CAS');eq(results.map(x=>x.status).sort(),[200,409]);
   eq(results.find(x=>x.status===409).data.error.code,'world_changed','losing different operation cannot replay the winner');
   const afterRace=snapshot(capacityRace);
   eq(afterRace.objects.filter(x=>x.kind==='material').length,80,'only one final slot is filled');
   eq(afterRace.operations.length,beforeRace.operations.length+1);eq(afterRace.owners[0].revision,beforeRace.owners[0].revision+1);
   eq(results.find(x=>x.status===200).data.materials.length,1);eq(providerCalls,0);
  }finally{clearTimeout(timer);capacityRace.faults.beforeBatch=null;}
 }finally{capacityRace.cleanup();}
 const filledAfterPlan=await createIslandHost({caller:async()=>{providerCalls++;throw Error('capacity change must reject before provider');}});
 try{
  const {self:actor,workspace:ws}=await workspace(filledAfterPlan);seedMaterials(filledAfterPlan,actor.id,79);
  const planned=await success(filledAfterPlan,'POST','/research',{generation:1,operationId:id(),selfId:actor.id,workspaceVersion:ws.version});
  eq(planned.run.status,'planning');seedMaterials(filledAfterPlan,actor.id,1,79);
  const beforeExecute=snapshot(filledAfterPlan);
  await failure(filledAfterPlan,'POST',`/research/${planned.run.id}/execute`,{generation:1,operationId:id()},'material_limit');
  eq(snapshot(filledAfterPlan),beforeExecute,'library filled after plan rejects execute without quota, operation or run changes');eq(providerCalls,0);
 }finally{filledAfterPlan.cleanup();}
 // Seed a genuine stored-run shape rather than calling even the synthetic model:
 // dependency closure intentionally contains more IDs than model citations.
 const time=new Date().toISOString();
 const put=(kind,value)=>h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)').run(h.owner,1,kind,value.id,value.selfId,value.version||1,value.createdAt||time,JSON.stringify(value));
 const input={id:id(),selfId:A.id,runId:null,type:'user',text:'合成来源问题，不是本人经历',createdAt:time,fictional:false,sourceIds:[saved.materials[0].id,saved.materials[1].id]};
 const memory={id:id(),selfId:A.id,text:'合成可撤回理解',subject:'self',kind:'consideration',sourceEventId:input.id,active:true,version:1,createdAt:time};
 const line='合成回答只声明引用第一份材料。';
 const run={id:id(),selfId:A.id,otherSelfId:null,kind:'talk',status:'completed',input:input.text,version:3,index:1,beats:[{actorId:A.id,action:'look',target:'door',line,reason:'合成来源合同',sourceIds:[saved.materials[0].id]}],sceneNote:'',createdAt:time,updatedAt:time,generation:1,operationId:id(),attempt:1,_versions:{[A.id]:A.version},_materials:{[saved.materials[0].id]:1,[saved.materials[1].id]:1},_memories:{[memory.id]:1},_requestHash:hash('synthetic-source-context'),_startedAt:time,_inputEventId:input.id,_selectedMaterialIds:[saved.materials[0].id]};
 input.runId=run.id;
 const speech={id:id(),selfId:A.id,runId:run.id,type:'speech',text:line,createdAt:time,fictional:true,actorId:A.id,sourceIds:[saved.materials[0].id,saved.materials[1].id,memory.id,input.id],version:A.version};
 put('event',input);put('memory',memory);put('run',run);put('event',speech);
 const sourcesPath=(selfId,eventId,generation=1)=>`/selves/${selfId}/sources?generation=${generation}&eventId=${eventId}`;
 writes=0;h.faults.beforeRun=()=>{writes++;};
 const beforeSources=snapshot(h);
 try{
  const sources=await success(h,'GET',sourcesPath(A.id,speech.id));
  eq(sources.generation,1);eq(sources.selfId,A.id);eq(sources.eventId,speech.id);eq(sources.citationStatus,'matched');
  eq(sources.modelDeclared.map(x=>x.id),[saved.materials[0].id],'only Run.beats is model-declared citation evidence');
  eq(new Set(sources.dependencies.map(x=>x.id)),new Set(speech.sourceIds),'all dependency IDs remain separate');
  ok(sources.provided.some(x=>x.id===input.id&&x.type==='event'));
  ok(sources.provided.some(x=>x.id===memory.id&&x.type==='memory'));
  const selected=sources.provided.find(x=>x.id===saved.materials[0].id);
  eq(selected.type,'material');eq(selected.title,saved.materials[0].title);eq(selected.text,saved.materials[0].text);eq(selected.historicalState,'version_matches');eq(selected.bodyProvided,true);
  const unselected=sources.provided.find(x=>x.id===saved.materials[1].id);
  eq(unselected.bodyProvided,false,'material metadata does not mean its body was provided');
  ok(typeof selected.readScope==='string'&&selected.readScope.length>0,'read scope is explicit');
  await failure(h,'GET',sourcesPath(B.id,speech.id),undefined,'not_found');
  await failure(h,'GET',sourcesPath(A.id,speech.id,2),undefined,'generation_changed');
  const other=await request(h,'GET',sourcesPath(A.id,speech.id),undefined,{owner:'source-other-owner'});
  eq(other.status,404);
  eq(writes,0,'source resolver never writes, including unknown owner');eq(snapshot(h),beforeSources);
 }finally{h.faults.beforeRun=null;}
 // Current mutable understanding is never relabelled as an exact historical body.
 const changedMemory={...memory,text:'合成理解的当前修订',version:2,active:false};
 h.sql.prepare("UPDATE island_objects SET version=2,data=? WHERE owner=? AND generation=1 AND kind='memory' AND id=?").run(JSON.stringify(changedMemory),h.owner,memory.id);
 const changedSources=await success(h,'GET',sourcesPath(A.id,speech.id));
 const historicalMemory=changedSources.provided.find(x=>x.id===memory.id);
 eq(historicalMemory.historicalState,'current_only');eq(historicalMemory.boundVersion,1);eq(historicalMemory.version,2);eq(historicalMemory.availableForNextRun,false);
 const unknownSpeech={...speech,id:id(),runId:id(),text:'无可重建Run的旧发言'};put('event',unknownSpeech);
 const unknownSources=await success(h,'GET',sourcesPath(A.id,unknownSpeech.id));eq(unknownSources.citationStatus,'unknown');eq(unknownSources.modelDeclared,[]);ok(unknownSources.unknown.length>0);
 const mismatchedSpeech={...speech,id:id(),text:'与Run拍次不匹配的旧发言'};put('event',mismatchedSpeech);
 const mismatchedSources=await success(h,'GET',sourcesPath(A.id,mismatchedSpeech.id));eq(mismatchedSources.citationStatus,'unknown');eq(mismatchedSources.modelDeclared,[],'do not guess a citation beat from event.sourceIds');
 const foreignEvent={...input,id:id(),selfId:B.id,runId:null,text:'PRIVATE-FOREIGN-SELF-SENTINEL'};put('event',foreignEvent);
 const crossDependency={...speech,id:id(),sourceIds:[foreignEvent.id]};put('event',crossDependency);
 const scopeSafe=await success(h,'GET',sourcesPath(A.id,crossDependency.id));
 const hidden=scopeSafe.dependencies.find(x=>x.id===foreignEvent.id);eq(hidden.type,'unknown');eq(hidden.text,'');eq(hidden.historicalState,'missing');
 ok(!JSON.stringify(scopeSafe).includes(foreignEvent.text),'resolving a dependency never expands to another self');
 const staleRun={...run,id:id(),generation:2};put('run',staleRun);
 const staleSpeech={...speech,id:id(),runId:staleRun.id};put('event',staleSpeech);
 await failure(h,'GET',sourcesPath(A.id,staleSpeech.id),undefined,'source_scope');
 const duetRun={...run,id:id(),kind:'duet',otherSelfId:B.id};put('run',duetRun);
 const duetSpeech={...speech,id:id(),runId:duetRun.id};put('event',duetSpeech);
 await failure(h,'GET',sourcesPath(A.id,duetSpeech.id),undefined,'source_scope');
 eq(providerCalls,0);
 console.log(JSON.stringify({passed:true,checks,database:'actual isolated SQLite',routes:'actual HTTP route',identity:'synthetic',providerCalls,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
