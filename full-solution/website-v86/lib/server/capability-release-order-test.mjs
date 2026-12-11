import assert from 'node:assert/strict';
import {createIslandHost} from '../../scripts/island-test-host.mjs';
import {verifyIslandBackup} from '../../scripts/verify-island-backup.mjs';
let checks=0;const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;},ok=(v,label)=>{assert.ok(v,label);checks++;},mut=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const h=await createIslandHost({owner:'release-order-synthetic-owner',caller:async()=>{throw Error('No provider call in immutable restore');}});
try{
 const source={id:'release-order-source',title:'合成来源',kind:'case',text:'保留否定和考虑',readStatus:'provided_text'};source.hash=await h.store.sha(source.text);
 const method={id:'release-order-method',name:'限定反馈',description:'先核对条件',appliesTo:'有原句',inputs:'合成原句',steps:['保留否定再解释'],output:'可修正反馈',limits:'不替本人决定',sourceIds:[source.id],dependencies:['conversation'],needsUserMaterial:false};
 const content={name:'合成方法',description:'字段顺序兼容测试',audience:'合成用户',creatorName:'本人合成作者',sharedSourceIds:[],sources:[source],methods:[method],priceYen:0,license:'合成许可'};
 const pack=(await h.call('POST','/capabilities/packages',mut({content}))).package;await h.call('POST',`/capabilities/packages/${pack.id}/release`,mut({baseVersion:1,visibility:'preview',reviewed:true}));
 const backup=await h.call('GET','/export'),release=backup.data.capabilityPackages[0].releases[0],{sharedSourceIds,sources,methods,...rest}=release.content;
 release.content={...rest,sources,sharedSourceIds,methods:methods.map(({id,...fields})=>({...fields,id}))};release.hash=await h.store.sha(release.content);
 const originalJSON=JSON.stringify(release.content),originalHash=release.hash;
 const recovery=await verifyIslandBackup(backup);ok(recovery.passed);
 await h.call('POST','/import',{generation:1,operationId:'restore-order-round-one',backup});
 let exported=await h.call('GET','/export'),restored=exported.data.capabilityPackages[0].releases[0];eq(restored.hash,originalHash);eq(JSON.stringify(restored.content),originalJSON,'immutable raw field order must survive first restore');eq(await h.store.sha(restored.content),originalHash,'restored release retains complete original SHA');
 await h.call('POST','/import',{generation:2,operationId:'restore-order-round-two',backup:exported});exported=await h.call('GET','/export');restored=exported.data.capabilityPackages[0].releases[0];eq(JSON.stringify(restored.content),originalJSON);eq(restored.hash,originalHash);eq(await h.store.sha(restored.content),originalHash);
 async function reject(name,change,code){const b=structuredClone(backup);await change(b.data.capabilityPackages[0].releases[0]);await assert.rejects(()=>h.call('POST','/import',{generation:3,operationId:'reject-order-'+name,backup:b}),e=>e.status===400&&e.code===code);checks++;eq((await h.call('GET','/export')).generation,3,'rejected restore cannot advance generation');}
 await reject('hash',r=>{r.hash='0'.repeat(64);},'capability_backup');
 await reject('unknown',async r=>{r.content.unrecognized=true;r.hash=await h.store.sha(r.content);},'invalid_input');
 await reject('normalization',async r=>{r.content.methods[0].name=' '+r.content.methods[0].name;r.hash=await h.store.sha(r.content);},'invalid_input');
 await reject('source',async r=>{r.content.sources[0].text='被篡改的原件';r.hash=await h.store.sha(r.content);},'capability_source');
 console.log(JSON.stringify({passed:true,checks,recoveryChecks:recovery.checks,realModelCalls:0,productionWrites:0,scope:'Actual isolated restore, strict shape/values plus exact immutable serialization and full original SHA; no hash rewriting on import'}));
}finally{h.cleanup();}
