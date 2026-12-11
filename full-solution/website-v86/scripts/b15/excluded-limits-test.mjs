// Batch 4: when a listing includes only some sub-methods, the seller is told which limits written
// in the left-out sub-methods buyers will not see. Buyers never receive this seller-only field.
// Actual HTTP + isolated SQLite; no provider call.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {productFixture,op} from '../b12/market-fixture.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const h=await createIslandHost({owner:'buyer',caller:async()=>{throw Error('No model call expected');}});
async function req(owner,method,path,body,status=200){const r=await h.http(method,path,body,{owner}),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error??''));return v;}
try{
 const {product,content}=await productFixture(req);const left=content.methods.filter(m=>!product.draft.methodIds.includes(m.id)&&m.limits.trim());ok(left.length>0,'Fixture leaves out a sub-method with limits');
 let mine=(await req('seller','GET','/market/seller')).products.find(p=>p.id===product.id);
 eq(mine.excludedLimits.map(x=>x.methodId),left.map(m=>m.id),'Seller sees left-out limits');eq(mine.excludedLimits[0].limits,left[0].limits.trim());
 const buyerView=(await req('buyer','GET',`/market/products/${product.id}`)).product;ok(!('excludedLimits' in buyerView),'Buyer never receives the seller-only field');
 const listed=(await req('buyer','GET','/market/catalog')).products.find(p=>p.id===product.id);ok(listed&&!listed.methods.some(m=>m.id===left[0].id),'Left-out sub-method is not in the public listing');
 // Listing every sub-method clears the notice.
 const revised=(await req('seller','PATCH',`/market/products/${product.id}`,op({baseVersion:mine.version,draft:{...mine.draft,methodIds:content.methods.map(m=>m.id)}}))).product;
 mine=(await req('seller','GET','/market/seller')).products.find(p=>p.id===product.id);eq(mine.excludedLimits,[],'No notice when all sub-methods are listed');ok(revised.version>product.version);
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite: seller-only notice of limits in left-out sub-methods; absent for buyers; cleared when all sub-methods are listed.'}));
}finally{h.cleanup();}
