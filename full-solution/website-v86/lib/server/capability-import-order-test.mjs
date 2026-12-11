import assert from 'node:assert/strict';
import {createIslandHost} from '../../scripts/island-test-host.mjs';
import {verifyIslandBackup} from '../../scripts/verify-island-backup.mjs';
const baseline=process.argv.includes('--baseline');let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(x,m)=>{assert.ok(x,m);checks++;};
const h=await createIslandHost({owner:'import-order-original-author'}),mut=(generation,x)=>({generation,operationId:crypto.randomUUID(),...x});
async function req(method,path,body,status=200){const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,path+' '+JSON.stringify(v));return v;}
try{
 const source={id:'original-source',title:'合成原件',kind:'template',text:'保留否定与考虑。',readStatus:'provided_text',hash:await h.store.sha('保留否定与考虑。')},method={id:'original-method',name:'合成原方法',description:'核对原句',appliesTo:'有原句',inputs:'原句',steps:['保留限定'],output:'反馈',limits:'不替本人决定',sourceIds:[source.id],dependencies:['conversation'],needsUserMaterial:false},content={name:'合成历史原包',description:'仅验证旧字段顺序',audience:'合成作者',creatorName:'本人原作者',sharedSourceIds:[],sources:[source],methods:[method],priceYen:0,license:'合成自制许可'};
 const pack=(await req('POST','/capabilities/packages',mut(1,{content}))).package;await req('POST',`/capabilities/packages/${pack.id}/release`,mut(1,{baseVersion:1,visibility:'private',reviewed:true}));
 const backup=await req('GET','/export'),release=backup.data.capabilityPackages[0].releases[0];
 release.content=Object.fromEntries(Object.entries(release.content).reverse());release.content.methods=release.content.methods.map(m=>Object.fromEntries(Object.entries(m).reverse()));release.hash=await h.store.sha(release.content);
 const originalJSON=JSON.stringify(release.content),originalHash=release.hash;await req('POST','/import',mut(1,{backup}));
 const exported=await req('GET',`/capabilities/packages/${pack.id}/export/${release.id}`);eq(exported.version,1);eq(JSON.stringify(exported.content),originalJSON);eq(exported.contentHash,originalHash);
 const result=await req('POST','/capabilities/import',mut(2,{bundle:exported}),baseline?400:200);
 if(baseline){eq(result.error.code,'capability_hash');console.log(JSON.stringify({passed:true,baselineCounterexample:true,checks,ownOfficialV1NoncanonicalImportRejected:true,realModelCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite restore then official export/import, synthetic historical raw key order'}));}
 else{
  eq(JSON.stringify(result.package.content),originalJSON);const copied=(await req('POST',`/capabilities/packages/${result.package.id}/release`,mut(2,{baseVersion:1,visibility:'private',reviewed:true}))).release;eq(copied.hash,originalHash);eq(JSON.stringify(copied.content),originalJSON);
  for(const change of [b=>{b.content.extra=true;},b=>{b.content.name=' '+b.content.name;},b=>{b.contentHash='0'.repeat(64);},b=>{b.content.sources[0].text='篡改';}]){const bad=structuredClone(exported);change(bad);await req('POST','/capabilities/import',mut(2,{bundle:bad}),400);}
  const after=await req('GET','/export');eq(after.data.capabilityPackages.length,2);const restored=await verifyIslandBackup(after);ok(restored.passed);console.log(JSON.stringify({passed:true,checks,recoveryChecks:restored.checks,baselineCounterexample:false,rawOrderAndOriginalHashRetained:true,realModelCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite and full backup recovery; legacy own bundle retains raw order, strict shape/values and full original SHA'}));
 }
}finally{h.cleanup();}
