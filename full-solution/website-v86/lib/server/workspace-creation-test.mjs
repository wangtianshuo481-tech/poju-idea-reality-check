import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../../scripts/island-test-host.mjs';
import {verifyIslandBackup} from '../../scripts/verify-island-backup.mjs';

// Actual HTTP handlers/SQLite. All owners and source text are synthetic; no
// network or real provider is used. Restore checks remain isolated as well.
let checks=0,providerCalls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const ok=(a,m)=>{assert.ok(a,m);checks++;};
const id=()=>crypto.randomUUID();
const canonical=value=>JSON.stringify(value,(_k,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
const hash=value=>createHash('sha256').update(typeof value==='string'?value:canonical(value)).digest('hex');
const item=n=>({clientItemId:`create-item-${n}`,title:`合成材料${n}`,text:`材料${n}：只考虑，不申请。末尾限定-${n}。`});
const body=(patch={})=>({generation:1,operationId:id(),profileId:null,profileVersion:null,name:'合成建立分身',idea:'合成构想，不是本人经历',purpose:'先比较，不决定',situationTags:['合成关注点'],situationText:'正在考虑；不是决定，不申请。',situationKind:'imagined',publicTopics:[],publicKeywords:'',publicKeywordConsent:false,autoResearch:false,skills:['situation','job-fit'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday',...patch});
const lookup=p=>`/workspaces/operations/${p.operationId}?generation=${p.generation}&requestHash=${hash(p)}`;
const snapshot=h=>({owners:h.sql.prepare('SELECT * FROM island_owners ORDER BY owner').all(),objects:h.sql.prepare('SELECT * FROM island_objects ORDER BY owner,generation,kind,id').all(),operations:h.sql.prepare('SELECT * FROM island_operations ORDER BY owner,generation,id').all(),quotas:h.sql.prepare('SELECT * FROM island_quota ORDER BY owner,day').all()});
async function req(h,method,path,p,options={}){const r=await h.http(method,path,p,options);return{status:r.status,data:await r.json()};}
async function success(h,method,path,p,options={}){const r=await req(h,method,path,p,options);eq(r.status,200,`${method} ${path}: ${JSON.stringify(r.data)}`);return r.data;}
async function fail(h,method,path,p,code,options={}){const r=await req(h,method,path,p,options);ok(r.status>=400&&r.status<500,`${method} rejects: ${JSON.stringify(r.data)}`);if(code)eq(r.data.error?.code,code);ok(!r.data.self&&!r.data.workspace,'error cannot leak a valid-looking creation response');return r;}
const host=()=>createIslandHost({caller:async()=>{providerCalls++;throw Error('Creation/receipt must never call provider');}});
function seedMaterials(h,selfId,count){const at=new Date().toISOString(),q=h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)');for(let i=0;i<count;i++){const m={id:`seed-${i}`,selfId,title:`库存${i}`,text:`合成库存${i}`,origin:'owner_note',attitude:'reference',notes:'',attached:i%2===0,version:1,createdAt:at};q.run(h.owner,1,'material',m.id,selfId,1,at,JSON.stringify(m));}}

const h=await host();
try{
 const profile=(await success(h,'POST','/profiles',{generation:1,operationId:id(),label:'合成原点',roles:['学生'],stage:'只考虑',region:'',interests:[],strengths:[],constraints:['不离开学业'],about:'合成原点，不是真实本人。',communication:'natural',documents:[]})).profile;
 const p=body({profileId:profile.id,profileVersion:1,initialMaterials:[item(1),{...item(2),url:'https://example.org/synthetic-reference'},item(3)]});
 const before=snapshot(h),saved=await success(h,'POST','/workspaces',p),after=snapshot(h);
 eq(saved.self.version,1);eq(saved.self.boundaries,[],'profile constraints are not copied into independent boundaries');eq(saved.self.boundaryContractVersion,1);
 eq(saved.workspace.selfId,saved.self.id);eq(saved.workspace.profileSnapshot.id,profile.id);eq(saved.workspace.profileContextVersion,1);
 eq(saved.creationReceipt,{operationId:p.operationId,generation:1,requestHash:hash(p)});
 eq(saved.initialMaterialBatch.selfId,saved.self.id);eq(saved.initialMaterialBatch.operationId,p.operationId);eq(saved.initialMaterialBatch.generation,1);eq(saved.initialMaterialBatch.materials.length,3);eq(saved.initialMaterialBatch.receipts.length,3);
 saved.initialMaterialBatch.receipts.forEach((r,i)=>{const m=saved.initialMaterialBatch.materials[i];eq(m.selfId,saved.self.id);eq(m.text,p.initialMaterials[i].text);eq(m.title,p.initialMaterials[i].title);eq(m.origin,'owner_note');eq(m.attitude,'reference');eq(r,{clientItemId:p.initialMaterials[i].clientItemId,materialId:m.id,title:m.title,characters:m.text.length,contentHash:hash(m.text)});});
 eq(after.owners[0].revision,before.owners[0].revision+1,'self, workspace, materials, events and receipt share one CAS');eq(after.operations.length,before.operations.length+1);eq(after.quotas.length,0);eq(providerCalls,0);
 ok(!Object.hasOwn(saved,'request')&&!Object.hasOwn(saved,'submittedRequest'),'private creation audit is not the public result');
 eq(await success(h,'POST','/workspaces',p),saved);eq(snapshot(h),after,'same operation does not duplicate any object or event');
 eq(await success(h,'GET',lookup(p)),{found:true,...saved});eq(snapshot(h),after,'receipt lookup is strictly read-only');
 await fail(h,'POST','/workspaces',{...p,initialMaterials:[{...p.initialMaterials[0],text:'changed'},...p.initialMaterials.slice(1)]},'operation_changed');eq(snapshot(h),after);
 // Same raw fields in different object-key order have the same client digest;
 // original whitespace is bound even though server validation normalizes it.
 eq(hash({...p,initialMaterials:p.initialMaterials.map(x=>Object.fromEntries(Object.entries(x).reverse()))}),hash(p));
 const whitespace=body({name:'  合成空白名字  ',initialMaterials:[{clientItemId:'white-item',title:'  标题  ',text:'  完整否定：不申请。  '}]});
 const whiteSaved=await success(h,'POST','/workspaces',whitespace);eq(whiteSaved.self.name,'合成空白名字');eq(whiteSaved.initialMaterialBatch.materials[0].text,'完整否定：不申请。');eq(whiteSaved.creationReceipt.requestHash,hash(whitespace));eq((await success(h,'GET',lookup(whitespace))).creationReceipt,whiteSaved.creationReceipt);
 const legacy=body();const legacySaved=await success(h,'POST','/workspaces',legacy);ok(legacySaved.self&&legacySaved.workspace,'old requests without initialMaterials retain usable fields');ok(!Object.hasOwn(legacySaved,'initialMaterialBatch'));eq((await success(h,'GET',lookup(legacy))).self.id,legacySaved.self.id);
 const invalid=[{initialMaterials:[]},{initialMaterials:[item(1),item(2),item(3),item(4)]},{initialMaterials:[item(1),item(1)]},{initialMaterials:[{...item(1),text:'字'.repeat(4001)}]},{initialMaterials:[{...item(1),text:''}]},{initialMaterials:[{...item(1),title:'字'.repeat(201)}]},{initialMaterials:[{...item(1),url:'javascript:alert(1)'}]},{initialMaterials:[{...item(1),selfId:saved.self.id}]},{initialMaterials:[{...item(1),contentHash:'0'.repeat(64)}]}];
 for(const patch of invalid){const before=snapshot(h);await fail(h,'POST','/workspaces',body(patch),'studio_input');eq(snapshot(h),before,'invalid batch cannot save a partial self/workspace');}
 const security=snapshot(h);
 await fail(h,'POST','/workspaces',body({profileId:profile.id,profileVersion:2,initialMaterials:[item(1)]}),'profile_version');eq(snapshot(h),security);
 await fail(h,'POST','/workspaces',body({generation:2,initialMaterials:[item(1)]}),'generation_changed');eq(snapshot(h),security);
 await fail(h,'POST','/workspaces',body({profileId:profile.id,profileVersion:1,initialMaterials:[item(1)]}),'not_found',{owner:'different-creation-owner'});
 const anon=await req(h,'POST','/workspaces',body({initialMaterials:[item(1)]}),{owner:null});eq(anon.status,401);
 const origin=await req(h,'POST','/workspaces',body({initialMaterials:[item(1)]}),{headers:{origin:'https://foreign.example'}});eq(origin.status,403);
 let writes=0;h.faults.beforeRun=()=>writes++;const beforeReads=snapshot(h);
 try{
  const wrongHash=lookup(p).replace(hash(p),'0'.repeat(64));await fail(h,'GET',wrongHash,undefined,'creation_receipt_invalid');
  eq(await success(h,'GET',lookup({...p,operationId:id()})),{found:false});
  eq(await success(h,'GET',lookup(p),undefined,{owner:'unseen-receipt-owner'}),{found:false});
  await fail(h,'GET',lookup(p).replace('generation=1','generation=2'),undefined,'generation_changed');
  await fail(h,'GET',lookup(p).replace(hash(p),'bad'),undefined,'studio_input');
  eq(writes,0,'GET does not initialize owners, allocate IDs, reserve quota or write');eq(snapshot(h),beforeReads);
 }finally{h.faults.beforeRun=null;}
 const opRow=h.sql.prepare('SELECT request_hash,data FROM island_operations WHERE owner=? AND generation=1 AND id=?').get(h.owner,p.operationId);
 const audit=JSON.parse(opRow.data);
 eq(audit.self.id,saved.self.id,'writer3 legacy replay keeps top-level self usable');eq(audit.workspace.id,saved.workspace.id,'writer3 legacy replay keeps top-level workspace usable');ok(audit._workspaceCreation&&!Object.hasOwn(saved,'_workspaceCreation'),'new public response does not expose the full request audit');
 const corruptions=[
  ['raw-request',x=>x._workspaceCreation.submittedRequest.initialMaterials[0].text+=' 原文篡改'],
  ['normalized-request',x=>x._workspaceCreation.request.purpose='变更原绑定'],
  ['result-receipt-hash',x=>x.creationReceipt.requestHash='0'.repeat(64)],
  ['material-text',x=>x.initialMaterialBatch.materials[0].text+=' 丢失限定'],
  ['material-hash',x=>x.initialMaterialBatch.receipts[0].contentHash='0'.repeat(64)],
  ['wrong-self',x=>x.self.id=legacySaved.self.id],
  ['wrong-context',x=>x.workspace.profileContextVersion=2],
  ['missing-batch',x=>delete x.initialMaterialBatch],
  ['forged-profile',x=>x.workspace.profileSnapshot.about+=' 伪造本人事实'],
  ['unknown-field',x=>x.evil='ignore authorization'],
 ];
 for(const [label,change]of corruptions){const damaged=structuredClone(audit);change(damaged);h.sql.prepare('UPDATE island_operations SET data=? WHERE owner=? AND generation=1 AND id=?').run(JSON.stringify(damaged),h.owner,p.operationId);try{await fail(h,'GET',lookup(p),undefined,'creation_receipt_invalid');}catch(error){error.message=label+': '+error.message;throw error;}finally{h.sql.prepare('UPDATE island_operations SET data=? WHERE owner=? AND generation=1 AND id=?').run(opRow.data,h.owner,p.operationId);}}
 h.sql.prepare('UPDATE island_operations SET request_hash=? WHERE owner=? AND generation=1 AND id=?').run('0'.repeat(64),h.owner,p.operationId);try{await fail(h,'GET',lookup(p),undefined,'creation_receipt_invalid');}finally{h.sql.prepare('UPDATE island_operations SET request_hash=? WHERE owner=? AND generation=1 AND id=?').run(opRow.request_hash,h.owner,p.operationId);}
 // A historical plain result has no complete request audit: never infer a match.
 h.sql.prepare('UPDATE island_operations SET data=? WHERE owner=? AND generation=1 AND id=?').run(JSON.stringify(saved),h.owner,p.operationId);try{eq(await success(h,'GET',lookup(p)),{found:false});}finally{h.sql.prepare('UPDATE island_operations SET data=? WHERE owner=? AND generation=1 AND id=?').run(opRow.data,h.owner,p.operationId);}
 const backup=await success(h,'GET','/export');const recovery=await verifyIslandBackup(backup);ok(recovery.passed);eq(recovery.selves,3);eq(recovery.runs,0);
 await success(h,'POST','/import',{generation:1,operationId:id(),backup});await fail(h,'GET',lookup(p),undefined,'generation_changed');eq((await success(h,'GET','/world')).ai.usedToday,0);eq(providerCalls,0);
}finally{h.cleanup();}

const fault=await host();try{
 const p=body({initialMaterials:[item(1),item(2),item(3)]});await success(fault,'GET','/world');const before=snapshot(fault);let n=0;
 fault.faults.beforeRun=(sql,values)=>{if(sql.startsWith('INSERT INTO island_objects')&&values[2]==='material'&&++n===2)throw Error('injected second material insert fault');};
 try{eq((await req(fault,'POST','/workspaces',p)).status,503);}finally{fault.faults.beforeRun=null;}
 eq(snapshot(fault),before,'storage failure rolls back self, workspace, previous materials/events, revision and operation');
 eq(await success(fault,'GET',lookup(p)),{found:false});const retried=await success(fault,'POST','/workspaces',p);eq(retried.initialMaterialBatch.materials.length,3);eq((await success(fault,'GET','/world')).selves.length,1);
}finally{fault.cleanup();}

for(const sameOperation of [true,false]){const race=await host();try{
 await success(race,'GET','/world');const before=snapshot(race),first=body({initialMaterials:[item(1),item(2)]}),second=sameOperation?first:body({initialMaterials:[item(3)]});let arrivals=0,release;const gate=new Promise(r=>release=r),timer=setTimeout(()=>release(),2000);race.faults.beforeBatch=async()=>{arrivals++;if(arrivals===2)release();await gate;};
 try{const values=await Promise.all([req(race,'POST','/workspaces',first),req(race,'POST','/workspaces',second)]);eq(arrivals,2);eq(values.map(x=>x.status).sort(),sameOperation?[200,200]:[200,409]);if(sameOperation)eq(values[0].data,values[1].data,'simultaneous first attempts recover the same IDs and full receipt');const after=snapshot(race);eq(after.owners[0].revision,before.owners[0].revision+1);eq(after.operations.length,before.operations.length+1);eq(after.objects.filter(x=>x.kind==='self').length,1);eq(after.objects.filter(x=>x.kind==='workspace').length,1);eq(after.objects.filter(x=>x.kind==='material').length,sameOperation?2:values.find(x=>x.status===200).data.initialMaterialBatch.materials.length);}finally{clearTimeout(timer);race.faults.beforeBatch=null;}
}finally{race.cleanup();}}

const existing=await host();try{
 const actor=(await success(existing,'POST','/selves',{generation:1,operationId:id(),idea:'原有独立构想',name:'原有分身',boundaries:['本人独立条件，不急着作决定']})).self;seedMaterials(existing,actor.id,79);
 const p=body({existingSelfId:actor.id,baseSelfVersion:actor.version,initialMaterials:[item(1),item(2)]});const before=snapshot(existing);await fail(existing,'POST','/workspaces',p,'material_limit');eq(snapshot(existing),before,'79+2 cannot partially initialize an old self');
 await fail(existing,'POST','/workspaces',{...p,operationId:id(),baseSelfVersion:99,initialMaterials:[item(1)]},'self_version');eq(snapshot(existing),before);
 const valid={...p,operationId:id(),initialMaterials:[item(1)]};const saved=await success(existing,'POST','/workspaces',valid);eq(saved.self.id,actor.id);eq(saved.self.version,actor.version+1);eq(saved.self.boundaries,actor.boundaries);eq(saved.self.name,actor.name,'existing stable identity is not replaced by wizard values');eq((await success(existing,'GET','/world')).selves.length,1);eq(existing.sql.prepare("SELECT count(*) n FROM island_objects WHERE owner=? AND kind='material'").get(existing.owner).n,80);eq((await success(existing,'GET',lookup(valid))).self.id,actor.id);
 await fail(existing,'POST','/workspaces',{...valid,operationId:id(),baseSelfVersion:saved.self.version},'workspace_exists');
}finally{existing.cleanup();}

eq(providerCalls,0);
console.log(JSON.stringify({passed:true,checks,actualHTTP:true,isolatedSQLite:true,realProviderCalls:0,providerCalls,productionWrites:0,scope:'Atomic workspace+initial materials, exact creation receipt, replay/concurrency/authorization/fault and complete isolated backup recovery.'}));
