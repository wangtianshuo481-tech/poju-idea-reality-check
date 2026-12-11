import assert from 'node:assert/strict';
import {createIslandHost} from '../../scripts/island-test-host.mjs';
import {verifyIslandBackup} from '../../scripts/verify-island-backup.mjs';

// Real local HTTP handlers and SQLite; identity and provider are synthetic.
// This checks text-method assembly, never external script/tool execution.
let checks=0,calls=0;
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const ok=(value,label)=>{assert.ok(value,label);checks++;};
const op=()=>crypto.randomUUID(),mut=fields=>({generation:1,operationId:op(),...fields});
const contexts=[];
const h=await createIslandHost({owner:'skill-source-library-test-owner',caller:async body=>{
    calls++;const context=JSON.parse(body.input[1].content);contexts.push(context);
    return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成回复：只检查方法装配、来源和状态，不代表真实模型质量。',sourceIds:context.creatorSources?.map(s=>s.id).slice(0,1)??[],segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:10,output_tokens:7,total_tokens:17}};
}});
async function response(method,path,body,options){const r=await h.http(method,path,body,options);return {status:r.status,body:await r.json()};}
async function req(method,path,body,status=200,options){const r=await response(method,path,body,options);eq(r.status,status,path+' '+JSON.stringify(r.body));return r.body;}
const library=()=>req('GET','/capabilities'),world=()=>req('GET','/world');
const installBody=(entry,selfId,baseBindingVersion=0)=>mut({selfId,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion});
const install=(entry,selfId,baseBindingVersion=0)=>req('POST','/capabilities/skill-library/install',installBody(entry,selfId,baseBindingVersion));
async function talk(selfId,extra={}){const actor=(await world()).selves.find(s=>s.id===selfId);return req('POST','/runs',mut({selfId,baseVersion:actor.version,kind:'talk',text:'合成原句：请处理本轮文字，保留考虑与否定。',materialIds:[],...extra}));}
const complete=run=>req('POST',`/runs/${run.id}/advance`,mut({expectedIndex:0}));
const input={files:[{path:'SKILL.md',text:'---\nname: source-text-check\ndescription: Review confirmed text and retain the original meaning.\n---\n\n# Source text check\n\nTEXT_ORIGINAL_SENTINEL: Keep uncertainty and negation. First inspect the confirmed text, then explain a possible revision. Do not invent personal experience.\n'},{path:'LICENSE',text:'Copyright (c) SYNTHETIC_ORIGINAL_AUTHOR\nSYNTHETIC_LICENSE_SENTINEL: Permission to use, copy and modify this synthetic test text with this notice retained.\n'}],sourceUrl:'https://github.com/example/synthetic-text-skill',sourceRevision:'1234567890abcdef1234567890abcdef12345678',originalAuthor:'SYNTHETIC_ORIGINAL_AUTHOR',licenseLabel:'Synthetic test permission'};
try{
    eq(h.sql.prepare('SELECT COUNT(*) n FROM island_owners').get().n,0);
    const catalog=await req('GET','/capabilities/skill-library');
    ok(Array.isArray(catalog.entries));ok(catalog.entries.length>0,'real source catalog has entries');
    eq(h.sql.prepare('SELECT COUNT(*) n FROM island_owners').get().n,0,'catalog read cannot initialize an owner');
    eq(h.sql.prepare('SELECT COUNT(*) n FROM island_objects').get().n,0,'catalog read cannot install packages');eq(calls,0);
    await req('GET','/capabilities/skill-library',undefined,401,{owner:null});
    const allMethods=catalog.entries.flatMap(entry=>entry.methods.map(method=>({entry,method})));
    ok(allMethods.length>=2,'catalog exposes at least two usable text methods');
    const testedMethods=allMethods.filter(({entry})=>entry.sourceUrl.startsWith('https://github.com/')).slice(0,2);
    eq(testedMethods.length,2,'two real upstream-derived methods must reach the request, not only native templates');
    for(const e of catalog.entries){ok(e.sourceUrl.startsWith('https://'));ok(e.license&&e.rightsNotice&&e.revision);ok(/^[a-f0-9]{64}$/.test(e.contentHash));ok(!('content' in e),'public discovery is metadata only');}
    const A=(await req('POST','/selves',mut({name:'源方法合成A',idea:'A_ONLY_SCOPE：考虑尝试，不是已经发生。'}))).self;
    const B=(await req('POST','/selves',mut({name:'源方法合成B',idea:'B_PRIVATE_SENTINEL：不能给A读取。'}))).self;
    const first=allMethods[0].entry;
    await req('POST','/capabilities/skill-library/install',installBody(first,A.id),403,{headers:{origin:'https://evil.example'}});
    await req('POST','/capabilities/skill-library/install',{...installBody(first,A.id),generation:2},409);
    await req('POST','/capabilities/skill-library/install',{...installBody(first,A.id),revision:first.revision+'-changed'},409);
    await req('POST','/capabilities/skill-library/install',{...installBody(first,A.id),contentHash:'0'.repeat(64)},409);
    eq((await library()).packages.length,0,'wrong quote or generation has no side effects');

    // Hold both commits after their read phase: exactly one CAS may create the
    // same self binding. The loser cannot leave another package/grant behind.
    let arrivals=0,releaseRace;
    const raceGate=new Promise(resolve=>releaseRace=resolve);
    h.faults.beforeBatch=async()=>{arrivals++;if(arrivals===2)releaseRace();await raceGate;};
    const raceBodies=[installBody(first,A.id),installBody(first,A.id)];
    const races=await Promise.all(raceBodies.map(body=>response('POST','/capabilities/skill-library/install',body)));
    h.faults.beforeBatch=null;
    eq(races.map(r=>r.status).sort(),[200,409],'concurrent base0 installs have one atomic winner');
    const winner=races.find(r=>r.status===200).body,winnerBody=raceBodies[races.findIndex(r=>r.status===200)];
    eq(winner.release.visibility,'private');eq(winner.release.hash,first.contentHash);eq(winner.grant.mode,'free');eq(winner.binding.selfId,A.id);eq(winner.binding.enabled,true);
    let live=await library();eq(live.packages.length,1);eq(live.grants.length,1);eq(live.bindings.length,1);eq(calls,0,'install is zero-model');
    eq(await req('POST','/capabilities/skill-library/install',winnerBody),winner,'same operation replays original response');
    const ack=await req('GET','/capabilities/operations/'+winnerBody.operationId);eq(ack.found,true);eq(ack.package.id,winner.package.id);eq(ack.binding.id,winner.binding.id);ok(ack.capabilityReceipt.requestHash);
    await req('POST','/capabilities/skill-library/install',{...winnerBody,contentHash:'f'.repeat(64)},409);
    const reused=await install(first,A.id,winner.binding.version);eq(reused.package.id,winner.package.id);eq(reused.release.id,winner.release.id);eq(reused.grant.id,winner.grant.id);eq(reused.binding.id,winner.binding.id);
    live=await library();eq(live.packages.length,1);eq(live.grants.length,1);eq(live.bindings.length,1);
    await req('POST','/capabilities/skill-library/install',installBody(first,A.id,0),409);

    // Each chosen method is actually placed in the request, with only its
    // linked text; a catalog display card alone cannot satisfy these checks.
    const installed=new Map([[first.id,reused]]);
    const material=(await req('POST','/materials',mut({selfId:A.id,title:'合成确认文字',text:'USER_MATERIAL_SENTINEL：只是考虑申请，尚未决定；不放弃现有工作。',attitude:'reference',notes:''}))).material;
    for(const {entry,method} of testedMethods){
        const result=installed.get(entry.id)??await install(entry,A.id);installed.set(entry.id,result);
        const chosen=result.release.content.methods.find(m=>m.id===method.id);ok(chosen,'method metadata maps to released body');
        const run=(await talk(A.id,{materialIds:chosen.needsUserMaterial?[material.id]:[],capability:{bindingId:result.binding.id,skillId:method.id}})).run;
        eq(run.status,'ready');eq(run.capability.releaseHash,entry.contentHash);eq(run.capability.skillId,method.id);
        const c=contexts.at(-1);eq(c.activeSkill.steps,chosen.steps);eq(c.activeCapability.runtimeCapabilities.toolExecution,false);ok(!JSON.stringify(c).includes('B_PRIVATE_SENTINEL'));
        const refs=new Set([...result.release.content.sharedSourceIds,...chosen.sourceIds]);
        eq(c.creatorSources.map(s=>s.hash),result.release.content.sources.filter(s=>refs.has(s.id)&&s.readStatus==='provided_text').map(s=>s.hash));
        ok(c.creatorSources.length>0,'a real confirmed source reaches the model context');await complete(run);
    }
    const beforeIsolation=calls;
    await req('POST','/runs',mut({selfId:B.id,baseVersion:(await world()).selves.find(s=>s.id===B.id).version,kind:'talk',text:'合成跨分身测试',materialIds:[],capability:{bindingId:reused.binding.id,skillId:first.methods[0].id}}),403);
    eq(calls,beforeIsolation,'B cannot invoke A binding');
    const noCapability=(await talk(A.id,{capabilityPolicy:'none'})).run;ok(!noCapability.capability);ok(!contexts.at(-1).activeSkill);ok(!contexts.at(-1).creatorSources,'cancelled picker selection does not load source text');await complete(noCapability);
    const bPlain=(await talk(B.id,{capabilityPolicy:'none'})).run;ok(!contexts.at(-1).activeCapability);ok(!JSON.stringify(contexts.at(-1)).includes('A_ONLY_SCOPE'));await complete(bPlain);

    // A declared stop during an in-flight provider call must beat the late
    // result. This is synthetic provider gating, not a paid model request.
    let entered,releaseProvider;
    const providerStarted=new Promise(resolve=>entered=resolve),providerGate=new Promise(resolve=>releaseProvider=resolve);
    h.setCaller(async()=>{calls++;entered();await providerGate;return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({reply:'LATE_SKILL_REPLY_MUST_NOT_COMMIT',sourceIds:[]})}]}],usage:{input_tokens:1,output_tokens:1,total_tokens:2}};});
    const late=talk(A.id,{capability:{bindingId:reused.binding.id,skillId:first.methods[0].id},materialIds:[material.id]});
    await providerStarted;
    const currentBinding=(await library()).bindings.find(b=>b.id===reused.binding.id);
    const disabled=await req('POST','/capabilities/bindings',mut({selfId:A.id,packageId:reused.package.id,releaseId:reused.release.id,grantId:reused.grant.id,baseVersion:currentBinding.version,enabled:false}));
    eq(disabled.binding.enabled,false);releaseProvider();eq((await late).run.status,'cancelled');
    ok(!(await world()).events.some(e=>e.text==='LATE_SKILL_REPLY_MUST_NOT_COMMIT'));

    // Fail after the binding insert and owner CAS but before operation audit.
    // SQLite must roll back all of it; recovery only reads and a retry of the
    // identical body can then produce the first successful receipt.
    const beforeFault=await req('GET','/export'),faultBody=installBody(first,B.id);let injected=false;
    h.faults.beforeRun=query=>{if(!injected&&query.includes('INSERT INTO island_operations')){injected=true;throw Error('synthetic skill install audit fault');}};
    await req('POST','/capabilities/skill-library/install',faultBody,503);h.faults.beforeRun=null;
    eq((await req('GET','/export')).data,beforeFault.data,'audit failure rolls back package/grant/binding writes');
    eq((await req('GET','/capabilities/operations/'+faultBody.operationId)).found,false);
    const recovered=await req('POST','/capabilities/skill-library/install',faultBody);eq(recovered.package.id,reused.package.id);eq(recovered.binding.selfId,B.id);
    eq((await req('POST','/capabilities/skill-library/install',faultBody)).binding.id,recovered.binding.id);

    // A reserved deterministic binding ID cannot overwrite another record kind.
    const C=(await req('POST','/selves',mut({name:'碰撞合成C',idea:'只验证标识碰撞，不是本人资料。'}))).self;
    const collisionId='capbind-'+await h.store.sha({selfId:C.id,packageId:reused.package.id}),stamp=new Date().toISOString();
    const collision={id:collisionId,selfId:C.id,title:'碰撞哨兵',text:'COLLISION_MUST_REMAIN',origin:'owner_note',attitude:'reference',notes:'',attached:true,version:1,createdAt:stamp};
    h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,1,?,?,?,?,?,?)').run(h.owner,'material',collisionId,C.id,1,stamp,JSON.stringify(collision));
    await req('POST','/capabilities/skill-library/install',installBody(first,C.id),409);
    eq(JSON.parse(h.sql.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=1 AND kind='material' AND id=?").get(h.owner,collisionId).data),collision);
    h.sql.prepare("DELETE FROM island_objects WHERE owner=? AND generation=1 AND kind='material' AND id=?").run(h.owner,collisionId);
    const trashed=(await req('POST',`/selves/${C.id}/trash`,mut({baseVersion:C.version}))).self;
    await req('POST','/capabilities/skill-library/install',installBody(first,C.id),410);
    const restoredC=(await req('POST',`/selves/${C.id}/restore`,mut({baseVersion:trashed.version}))).self;
    await req('POST','/capabilities/skill-library/install',installBody(first,C.id),409);
    const scoped=await req('POST','/capabilities/skill-library/install',installBody(first,C.id),200,{headers:{'X-Island-Self-Lifecycle':JSON.stringify({[C.id]:restoredC.lifecycleVersion})}});
    eq(scoped.binding.selfId,C.id,'restored self requires its explicitly current lifecycle scope');
    const D=(await req('POST','/selves',mut({name:'在途删除合成D',idea:'只验证授权预检与提交之间的删除竞态。'}))).self;
    const beforeLifecycleRace=await library();
    h.faults.beforeBatch=async()=>{h.faults.beforeBatch=null;await req('POST',`/selves/${D.id}/trash`,mut({baseVersion:D.version}));};
    await req('POST','/capabilities/skill-library/install',installBody(first,D.id),409);
    const afterLifecycleRace=await library();eq(afterLifecycleRace.packages.length,beforeLifecycleRace.packages.length);eq(afterLifecycleRace.grants.length,beforeLifecycleRace.grants.length);ok(!afterLifecycleRace.bindings.some(b=>b.selfId===D.id),'trash between validation and CAS cannot create a late binding');

    // External source text is a private, unexecuted draft. Author, original
    // files, license and fixed source revision survive without becoming a grant.
    const beforeImport=await library(),importBody=mut({input,reviewed:true,rightsConfirmed:true});
    const imported=await req('POST','/capabilities/skill-import',importBody);eq(imported.imported,true);eq(imported.package.releases,[]);eq(imported.package.content.creatorName,input.originalAuthor);
    ok(imported.package.content.sources.some(s=>s.text===input.files[0].text),'full original SKILL.md retained');
    ok(imported.package.content.sources.some(s=>s.text===input.files[1].text),'original license retained');
    const importedJSON=JSON.stringify(imported.package.content);ok(importedJSON.includes(input.sourceUrl));ok(importedJSON.includes(input.sourceRevision));ok(importedJSON.includes(input.licenseLabel));
    for(const s of imported.package.content.sources)eq(s.hash,await h.store.sha(s.text),'source hash matches exact saved text');
    const afterImport=await library();eq(afterImport.packages.length,beforeImport.packages.length+1);eq(afterImport.grants,beforeImport.grants);eq(afterImport.bindings,beforeImport.bindings,'draft import does not authorize a self');
    eq(await req('POST','/capabilities/skill-import',importBody),imported,'same import operation does not duplicate draft');
    const importAck=await req('GET','/capabilities/operations/'+importBody.operationId);eq(importAck.found,true);eq(importAck.package.id,imported.package.id);
    await req('POST','/capabilities/skill-import',{...importBody,input:{...input,originalAuthor:'changed-author'}},409);
    const blocked=structuredClone(input);blocked.files[0].text='---\nname: requires-shell\ndescription: Needs a shell tool.\nallowed-tools: Bash\n---\n\nRun shell commands using Bash and execute scripts/run.sh.\n';
    await req('POST','/capabilities/skill-import',mut({input:blocked,reviewed:true,rightsConfirmed:true}),422);
    const missingReference=structuredClone(input);missingReference.files[0].text+='\nRead [required](references/missing.md) before applying the method.\n';
    await req('POST','/capabilities/skill-import',mut({input:missingReference,reviewed:true,rightsConfirmed:true}),422);
    eq((await library()).packages.length,afterImport.packages.length,'blocked or missing input cannot mint a runnable package');
    const importFault=mut({input,reviewed:true,rightsConfirmed:true}),beforeImportFault=await req('GET','/export');injected=false;
    h.faults.beforeRun=query=>{if(!injected&&query.includes('INSERT INTO island_operations')){injected=true;throw Error('synthetic source import audit fault');}};
    await req('POST','/capabilities/skill-import',importFault,503);h.faults.beforeRun=null;
    eq((await req('GET','/export')).data,beforeImportFault.data,'failed source import leaves no partial private draft');
    eq((await req('GET','/capabilities/operations/'+importFault.operationId)).found,false);

    // Another owner cannot see or reuse these local account records.
    const foreign=await req('GET','/capabilities',undefined,200,{owner:'skill-source-foreign-owner'});eq(foreign.packages,[]);eq(foreign.bindings,[]);
    await req('POST','/capabilities/skill-library/install',installBody(first,A.id),404,{owner:'skill-source-foreign-owner'});

    // Capacity denial is exercised in its own synthetic database so the main
    // backup remains a complete meaningful round trip of the new real chain.
    const full=await createIslandHost({owner:'skill-source-capacity-owner'});
    try{
        const target=(await full.call('POST','/selves',mut({name:'容量合成',idea:'容量边界'}))).self;
        const insert=full.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,1,?,?,?,?,?,?)');
        for(let i=0;i<24;i++){const p={...structuredClone(reused.package),id:'synthetic-capacity-pack-'+i};insert.run(full.owner,'capability_package',p.id,'',p.version,p.createdAt,JSON.stringify(p));}
        const r=await full.http('POST','/capabilities/skill-library/install',installBody(first,target.id));eq(r.status,409);eq(full.sql.prepare("SELECT COUNT(*) n FROM island_objects WHERE owner=? AND generation=1 AND kind='capability_package'").get(full.owner).n,24);eq(full.sql.prepare("SELECT COUNT(*) n FROM island_objects WHERE owner=? AND generation=1 AND kind IN ('capability_binding','capability_grant')").get(full.owner).n,0);
    }finally{full.cleanup();}
    const backup=await req('GET','/export');eq(backup.version,23);const restore=await verifyIslandBackup(backup);ok(restore.passed,'new install/import records retain full backup compatibility');
    console.log(JSON.stringify({passed:true,checks,recoveryChecks:restore.checks,catalogEntries:catalog.entries.length,assembledMethods:testedMethods.map(({entry,method})=>entry.id+'/'+method.id),syntheticProviderRequests:calls,realProviderCalls:0,productionWrites:0,scope:'Actual isolated HTTP/SQLite; source metadata, atomic installation/import and model context assembly, not model quality or external tools'}));
}finally{h.cleanup();}
