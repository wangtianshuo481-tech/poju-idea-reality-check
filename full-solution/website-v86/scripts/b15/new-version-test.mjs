// Batch 4: an owner of an older fixed offer can explicitly get the newer offer of the same
// product; the old right, its receipts and results stay on the old version. Actual HTTP +
// isolated SQLite + synthetic provider; free claims only, no real payment.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {productFixture,op} from '../b12/market-fixture.mjs';

let checks=0,calls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const h=await createIslandHost({owner:'buyer',caller:async()=>{calls++;return{status:'completed',usage:{input_tokens:10,output_tokens:20,total_tokens:30},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成结果，仍在考虑。',sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]};}});
async function req(owner,method,path,body,status=200){const r=await h.http(method,path,body,{owner}),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error??''));return v;}
const buyer=(m,p,b,s)=>req('buyer',m,p,b,s),seller=(m,p,b,s)=>req('seller',m,p,b,s);
try{
 let {product}=await productFixture(req);const offer1=product.offerId;
 const right1=(await buyer('POST',`/market/products/${product.id}/claim`,op({offerId:offer1}))).entitlement;eq(right1.offerId,offer1);eq(right1.mode,'free');
 // Use version 1 in a task and keep a result.
 let task=(await buyer('POST','/temporary-tasks',op({text:'合成任务：按方法整理。'}))).task;const path='/temporary-tasks/'+task.id;
 const selection=(await buyer('GET',path+'/methods?generation=1')).options.find(o=>o.selection.kind==='market'&&o.selection.offerId===offer1).selection;
 task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection}))).task;task=(await buyer('POST',path+'/send',op({baseVersion:task.version,text:task.draft}))).task;eq(task.run.status,'completed');
 // The author publishes version 2 of the same product.
 const live=(await seller('GET','/market/seller')).products?.find?.(p=>p.id===product.id)??product;
 const revised=(await seller('PATCH',`/market/products/${product.id}`,op({baseVersion:live.version,draft:{...live.draft,instructions:'新版：增加一个检查步骤'}}))).product;
 product=(await seller('POST',`/market/products/${product.id}/publish`,op({baseVersion:revised.version}))).product;const offer2=product.offerId;ok(offer2!==offer1,'A new fixed offer exists');
 // The old owner sees that they own the old version and that the new one is separate.
 let detail=(await buyer('GET',`/market/products/${product.id}`)).product;eq(detail.offerId,offer2);eq(detail.viewer.entitlement.offerId,offer1,'Viewer shows the old right before getting the new one');
 // Explicitly get version 2: a new right; version 1 stays active.
 const before=calls;const got=await buyer('POST',`/market/products/${product.id}/claim`,op({offerId:offer2}));ok(!got.alreadyOwned,'Owning an older offer does not block the newer one');
 const right2=got.entitlement;eq(right2.offerId,offer2);ok(right2.id!==right1.id);eq(calls,before,'Getting a right calls no model');
 const mine=(await buyer('GET','/market/mine')).entitlements;eq(mine.filter(r=>r.productId===product.id&&r.status==='active').map(r=>r.offerId).sort(),[offer1,offer2].sort(),'Both versions are held, nothing replaced');
 eq((await buyer('POST',`/market/products/${product.id}/claim`,op({offerId:offer2}))).alreadyOwned,true,'Same offer again is already owned');
 eq((await buyer('POST',`/market/products/${product.id}/claim`,op({offerId:offer1}))).alreadyOwned,true,'Old offer stays owned, no duplicate order');
 eq((await buyer('GET','/market/mine')).orders.filter(o=>o.productId===product.id).length,2,'Exactly one order per offer');
 detail=(await buyer('GET',`/market/products/${product.id}`)).product;eq(detail.viewer.entitlement.offerId,offer2,'Viewer now shows the current offer right');
 // The old task continues on version 1; its receipt does not silently switch.
 task=(await buyer('GET',path)).task;task=(await buyer('POST',path+'/send',op({baseVersion:task.version,text:'继续。'}))).task;eq(task.run.status,'completed');eq(task.run.method.selection.offerId,offer1,'Old draft keeps its original version');
 // The seller's views never show buyer task text.
 const sellerView=JSON.stringify(await seller('GET','/market/seller'));ok(!sellerView.includes('合成任务：按方法整理。'),'Seller does not see buyer task text');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,realStripeRequests:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite: owner of offer 1 explicitly claims offer 2 of the same product; old right, orders and task receipts stay on version 1; repeat claims are idempotent per offer; seller sees no buyer task text. Free claims only.'}));
}finally{h.cleanup();}
