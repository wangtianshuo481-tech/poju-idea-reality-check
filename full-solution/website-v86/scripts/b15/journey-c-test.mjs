// Journey C (batch 4): a buyer trials a published method with their own material, edits the
// result, gets the same fixed version formally and continues the same draft; a newer offer of the
// same product does not silently take over the old draft; the seller never sees the buyer's
// material or chat. Actual HTTP + isolated SQLite + synthetic provider; free claims only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {productFixture,op} from '../b12/market-fixture.mjs';

let checks=0,calls=0;const contexts=[];
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const hash=t=>createHash('sha256').update(t).digest('hex');
const SECRET='REDACTED';
const h=await createIslandHost({owner:'buyer',caller:async body=>{calls++;contexts.push(JSON.parse(body.input[1].content));return{status:'completed',usage:{input_tokens:10,output_tokens:20,total_tokens:30},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成结果：仍在考虑，尚未决定。',sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]};}});
async function req(owner,method,path,body,status=200){const r=await h.http(method,path,body,{owner}),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error??''));return v;}
const buyer=(m,p,b,s)=>req('buyer',m,p,b,s),seller=(m,p,b,s)=>req('seller',m,p,b,s);
try{
 let {product}=await productFixture(req);const offer1=product.offerId;
 // Discover by purpose in the catalog, then trial.
 ok((await buyer('GET','/market/catalog')).products.some(p=>p.id===product.id),'Listed product is discoverable');
 const trial=(await buyer('POST',`/market/products/${product.id}/trial`,op({offerId:offer1}))).entitlement;eq(trial.mode,'trial');
 // Trial with the buyer's own material.
 let task=(await buyer('POST','/temporary-tasks',op({text:'合成任务：用我的材料整理申请说明。'}))).task;const path='/temporary-tasks/'+task.id,mid=crypto.randomUUID(),mtext=SECRET+'，每周最多6小时。';
 task=(await buyer('POST',path+'/materials',op({baseVersion:task.version,items:[{id:mid,title:'本人材料',text:mtext,hash:hash(mtext)}]}))).task;
 const options=async()=>(await buyer('GET',path+'/methods?generation=1')).options.filter(o=>o.selection.kind==='market');
 let sel=(await options()).find(o=>o.selection.entitlementId===trial.id).selection;
 task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection:sel}))).task;
 task=(await buyer('POST',path+'/send',op({baseVersion:task.version,text:task.draft}))).task;eq(task.run.status,'completed');
 let ctx=contexts.at(-1);ok(ctx.activeSkill,'The bought method is applied');ok(ctx.materials.some(m=>m.text===mtext),'The buyer\'s own material is supplied in the trial');
 // Keep and edit a result.
 const reply=task.messages.filter(m=>m.role==='assistant').at(-1);let a=(await buyer('POST',path+'/artifacts',op({messageId:reply.id}))).artifact;
 const edited='我的修改：仍在考虑申请，每周最多6小时。';a=(await buyer('POST',`${path}/artifacts/${a.id}/edit`,op({baseRevisionId:a.currentRevisionId,content:edited}))).artifact;
 // Get the same fixed version formally; no new self, no re-setup.
 const selvesBefore=(await buyer('GET','/world')).selves.length,callsBefore=calls;
 const formal=(await buyer('POST',`/market/products/${product.id}/claim`,op({offerId:offer1}))).entitlement;eq(formal.offerId,offer1);eq(formal.mode,'free');eq(calls,callsBefore,'Getting the right calls no model');
 sel=(await options()).find(o=>o.selection.entitlementId===formal.id).selection;task=(await buyer('GET',path)).task;
 task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection:sel}))).task;eq((await buyer('GET','/world')).selves.length,selvesBefore,'No new self or onboarding');
 // Continue the same edited draft under the formal right.
 task=(await buyer('POST',path+'/send',op({baseVersion:task.version,text:`请继续处理这份任务成果（成果 ${a.id}，版本 ${a.currentRevisionId}）。`}))).task;eq(task.run.status,'completed',JSON.stringify(task.run.error));
 ctx=contexts.at(-1);eq(ctx.temporaryArtifact.text,edited,'The edited draft continues');ok(ctx.materials.some(m=>m.text===mtext),'The buyer\'s material still applies');eq(task.run.method.selection.entitlementId,formal.id);
 // The seller's views never contain the buyer's material, draft or chat.
 const sellerSeen=JSON.stringify([await seller('GET','/market/seller'),await seller('GET','/market/catalog')]);ok(!sellerSeen.includes('BUYER_PRIVATE_MATERIAL')&&!sellerSeen.includes('我的修改'),'Seller sees no buyer material or draft');
 // The same product republished as offer 2 does not take over the old draft.
 const live=(await seller('GET','/market/seller')).products?.find?.(p=>p.id===product.id)??product;
 const revised=(await seller('PATCH',`/market/products/${product.id}`,op({baseVersion:live.version,draft:{...live.draft,instructions:'新版：增加步骤'}}))).product;
 product=(await seller('POST',`/market/products/${product.id}/publish`,op({baseVersion:revised.version}))).product;const offer2=product.offerId;ok(offer2!==offer1);
 const right2=(await buyer('POST',`/market/products/${product.id}/claim`,op({offerId:offer2}))).entitlement;eq(right2.offerId,offer2);
 sel=(await options()).find(o=>o.selection.entitlementId===right2.id).selection;task=(await buyer('GET',path)).task;
 task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection:sel}))).task;
 const blocked=calls;const r=await h.http('POST',path+'/send',op({baseVersion:task.version,text:`请继续处理这份任务成果（成果 ${a.id}，版本 ${a.currentRevisionId}）。`}),{owner:'buyer'});ok(r.status>=400,'Offer 2 is not silently applied to the offer-1 draft');eq(calls,blocked,'No model call');
 const env=await buyer('GET',`${path}/artifacts/${a.id}`);eq(env.readOnly,true);eq(env.artifact.revisions.at(-1).content,edited,'The draft stays readable');eq(env.rights.ownerEdit,false,'Fixture terms do not allow modifying outputs under a different version');
 // Switching back to the offer-1 right continues the old draft.
 sel=(await options()).find(o=>o.selection.entitlementId===formal.id).selection;task=(await buyer('GET',path)).task;task=(await buyer('POST',path+'/methods',op({baseVersion:task.version,selection:sel}))).task;
 task=(await buyer('POST',path+'/send',op({baseVersion:task.version,text:`请继续处理这份任务成果（成果 ${a.id}，版本 ${a.currentRevisionId}）。`}))).task;eq(task.run.status,'completed','Old version still continues the old draft');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,realStripeRequests:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite journey C: discover → trial with buyer material → edit → same-offer formal claim → continue same draft with material; seller sees no buyer material/draft; offer 2 not applied to offer-1 draft (no model call), switching back continues. Free claims; not real payment or real users.'}));
}finally{h.cleanup();}
