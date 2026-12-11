import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {productFixture,op} from './market-fixture.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
let checks=0,calls=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},contexts=[];
const h=await createIslandHost({owner:'continuity-buyer',caller:async body=>{calls++;contexts.push(JSON.parse(body.input[1].content));return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成指导：仍在考虑。',sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}],usage:{input_tokens:10,output_tokens:20,total_tokens:30}};}});
async function req(owner,method,path,body,status=200){const r=await h.http(method,path,body,{owner}),v=await r.json();eq(r.status,status,JSON.stringify(v.error));return v;}const buyer=(m,p,b,s)=>req('continuity-buyer',m,p,b,s);
try{
 const{product}=await productFixture(req,{download:true});const trial=(await buyer('POST',`/market/products/${product.id}/trial`,op({offerId:product.offerId}))).entitlement;
 const receipt=await buyer('GET',`/market/entitlements/${trial.id}/receipt?generation=1`);await buyer('POST',`/market/entitlements/${trial.id}/prepare-download`,op({offerId:trial.offerId,contentHash:receipt.offer.contentHash,baseRightVersion:trial.version}));
 let task=(await buyer('POST','/temporary-tasks',op({text:'试用已加入方法库的方法，继续修改同一份稿。'}))).task;const path='/temporary-tasks/'+task.id;
 const options=(await buyer('GET',path+'/methods?generation=1')).options,library=options.find(o=>o.selection.kind==='library').selection;
 task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection:library}))).task;task=(await buyer('POST',path+'/send',op({baseVersion:task.version,text:task.draft}))).task;eq(task.run.status,'completed');
 const backup=await buyer('GET','/export');ok((await verifyIslandBackup(backup)).passed,'A library-delivered market method preserves its task receipt in a complete backup');
 let artifact=(await buyer('POST',path+'/artifacts',op({messageId:task.messages.at(-1).id}))).artifact;const ap=path+'/artifacts/'+artifact.id;
 artifact=(await buyer('POST',ap+'/edit',op({baseRevisionId:artifact.currentRevisionId,content:'本人已改：还未决定，保留这个版本。'}))).artifact;
 const complete=await buyer('GET','/export');ok((await verifyIslandBackup(complete)).passed,'Edited library-market artifacts also survive a full file restore');
 const restored=await createIslandHost({owner:'restored-continuity',caller:async()=>{throw Error('Restore must not grant a model call');}});try{
  const wrong=structuredClone(complete);delete wrong.data.capabilityPackages.find(p=>p.id===library.packageId).marketDelivery;
  const rejected=await restored.http('POST','/import',{generation:1,operationId:crypto.randomUUID(),backup:wrong});eq(rejected.status,400);eq((await rejected.json()).error.code,'market_backup','A market delivery cannot be relabeled as an ordinary author package');eq(restored.sql.prepare('SELECT COUNT(*) n FROM island_objects').get().n,0);
  await restored.call('POST','/import',{generation:1,operationId:crypto.randomUUID(),backup:complete});
  const view=await restored.call('GET',ap);eq(view.artifact.currentRevisionId,artifact.currentRevisionId);eq(view.readOnly,true,'Restored market data alone grants no current right');
  eq((await restored.call('GET',path+'/methods?generation=2')).options.length,0);
  const r=await restored.http('POST',path+'/send',{generation:2,operationId:crypto.randomUUID(),baseVersion:task.version,text:'恢复文件不能恢复商业授权。'});eq(r.status,403);eq(restored.sql.prepare('SELECT COUNT(*) n FROM island_ai_calls').get().n,0);
 }finally{restored.cleanup();}
 const formal=(await buyer('POST',`/market/products/${product.id}/claim`,op({offerId:product.offerId}))).entitlement;
 const direct=(await buyer('GET',path+'/methods?generation=1')).options.find(o=>o.selection.kind==='market'&&o.selection.entitlementId===formal.id).selection;
 task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection:direct}))).task;
 const renewed=await buyer('GET',ap);eq(renewed.readOnly,false,'Same licensed offer remains usable when choosing its direct formal right after a library trial');eq(renewed.artifact.currentRevisionId,artifact.currentRevisionId);eq(calls,1,'Choosing a formal right does not call the provider');
 const marker=`请继续处理这份任务成果（成果 ${artifact.id}，版本 ${artifact.currentRevisionId}）。\n按刚才的方法继续核对。`;
 task=(await buyer('POST',path+'/send',op({baseVersion:task.version,text:marker}))).task;eq(task.run.status,'completed');eq(contexts.at(-1).temporaryArtifact.text,'本人已改：还未决定，保留这个版本。');eq((await buyer('GET','/world')).selves.length,0);eq(calls,2);
 // The reverse entry path is the same original offer as well.
 let directArtifact=(await buyer('POST',path+'/artifacts',op({messageId:task.messages.at(-1).id}))).artifact;
 const formalReceipt=await buyer('GET',`/market/entitlements/${formal.id}/receipt?generation=1`);const formalPrepared=await buyer('POST',`/market/entitlements/${formal.id}/prepare-download`,op({offerId:formal.offerId,contentHash:formalReceipt.offer.contentHash,baseRightVersion:formalReceipt.entitlement.version}));
 const newOptions=(await buyer('GET',path+'/methods?generation=1')).options,newLibrary=newOptions.find(o=>o.selection.kind==='library'&&o.selection.grantId===formalPrepared.grant.id).selection;
 task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection:newLibrary}))).task;
 eq((await buyer('GET',path+'/artifacts/'+directArtifact.id)).readOnly,false,'Direct formal reply remains usable through its own library delivery');
 // An explicit new offer, even when its teaching text is unchanged, is not an automatic migration.
 const other=(await productFixture(req,{download:true})).product;
 const newer=(await buyer('POST',`/market/products/${other.id}/claim`,op({offerId:other.offerId}))).entitlement,newSelection=(await buyer('GET',path+'/methods?generation=1')).options.find(o=>o.selection.kind==='market'&&o.selection.entitlementId===newer.id).selection;
 task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection:newSelection}))).task;eq((await buyer('GET',ap)).readOnly,true,'Different offer remains a different permission lineage');const before=calls;await buyer('POST',path+'/send',op({baseVersion:task.version,text:marker}),403);eq(calls,before);
 // Reinstating the same old offer still requires a live right; withdrawing it must block every entry path.
 task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection:direct}))).task;
 h.sql.prepare("UPDATE island_market_records SET version=version+1,data=json_set(data,'$.status','revoked','$.version',version+1) WHERE kind='entitlement' AND id=?").run(formal.id);
 eq((await buyer('GET',ap)).readOnly,true);await buyer('POST',path+'/send',op({baseVersion:task.version,text:marker}),403);eq(calls,before);
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,realStripeRequests:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite: library trial → direct formal → library formal, same saved artifact, no self or automatic calls, new offer blocked, revoked right blocked, complete backup roundtrips and restored data grants no rights. Not real payment or browser.'}));
}finally{h.cleanup();}
