import assert from 'node:assert/strict';
import {createIslandHost} from '../../scripts/island-test-host.mjs';
let checks=0,providerCalls=0;const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const h=await createIslandHost({caller:async()=>{providerCalls++;throw Error('Preview must not call provider');}});
const seller='preview-synthetic-seller',buyer='preview-synthetic-buyer',mut=x=>({generation:1,operationId:crypto.randomUUID(),...x});
async function req(owner,method,path,body,status=200){const r=await h.http(method,path,body,{owner}),v=await r.json();eq(r.status,status,path);return v;}
try{
 const sources=await Promise.all(['first','second'].map(async n=>{const text='PRIVATE_SOURCE_BODY_'+n;return{id:'preview-'+n,title:'合成原件'+n,kind:'template',text,hash:await h.store.sha(text),readStatus:'provided_text'};}));
 const methods=sources.map((s,i)=>({id:'preview-method-'+i,name:'合成能力'+i,description:'明确用途'+i,appliesTo:'合成测试',inputs:'合成原句',steps:['PRIVATE_METHOD_STEP_'+i],output:'可核对反馈',limits:'不是本人经历',sourceIds:[s.id],dependencies:['conversation'],needsUserMaterial:false}));
 const content={name:'合成双能力',description:'仅用于隔离预览验证',audience:'合成用户',creatorName:'合成创作者',sharedSourceIds:[],sources,methods,priceYen:0,license:'合成许可'};
 const pack=(await req(seller,'POST','/capabilities/packages',mut({content}))).package;
 const release=(await req(seller,'POST',`/capabilities/packages/${pack.id}/release`,mut({baseVersion:pack.version,visibility:'private',reviewed:true}))).release;
 const draft={packageId:pack.id,releaseId:release.id,methodIds:methods.map(m=>m.id),name:'已保存初版介绍',creatorName:'合成创作者',creatorBio:'隔离测试',tagline:'两个明确能力',audience:'合成用户',category:'writing',coverTone:'#427765',example:'合成示例，非用户评价',inputs:'合成原句',instructions:'选择能力后讨论',amount:0,currency:'jpy',charge:'free',trial:{enabled:true,days:1,requests:1},terms:{durationDays:null,updates:'pinned_version',allowDownload:false,allowModify:false,allowRedistribute:false,afterSale:'免费领取'}};
 let product=(await req(seller,'POST','/market/products',mut({draft}))).product;
 eq(product.methods.map(x=>x.id),methods.map(x=>x.id),'saved draft preview contains both selected methods before first publish');
 eq(product.sourceSummary.map(x=>x.title),sources.map(x=>x.title),'saved draft sources align selected methods');
 const privatePreview=(await req(seller,'GET','/market/products/'+product.id)).product;eq(privatePreview.methods,product.methods,'unpublished private detail uses saved draft');eq(privatePreview.draftPreview,true);eq(privatePreview.offerId,undefined);
 await req(buyer,'GET','/market/products/'+product.id,undefined,404);eq((await req(buyer,'GET','/market/catalog')).products.length,0,'unpublished draft absent from catalog');
 product=(await req(seller,'POST',`/market/products/${product.id}/publish`,mut({baseVersion:product.version}))).product;const originalOfferId=product.offerId;
 const revisedDraft={...draft,name:'尚未发布的新介绍',tagline:'只选择第二项',amount:1500,charge:'one_time',methodIds:[methods[1].id]};
 product=(await req(seller,'PATCH','/market/products/'+product.id,mut({baseVersion:product.version,draft:revisedDraft}))).product;
 eq(product.draft.name,revisedDraft.name);eq(product.methods.map(x=>x.id),[methods[1].id],'seller draft summary not mixed with old offer');eq(product.sourceSummary.map(x=>x.title),[sources[1].title],'unselected private source omitted from draft preview');
 const sellerDetail=(await req(seller,'GET','/market/products/'+product.id+'?preview=1')).product;eq(sellerDetail.methods,product.methods);eq(sellerDetail.sourceSummary,product.sourceSummary);eq(sellerDetail.draft.amount,1500);eq(sellerDetail.draftPreview,true);eq(sellerDetail.offerId,undefined);await req(buyer,'GET','/market/products/'+product.id+'?preview=1',undefined,404);
 const sellerList=(await req(seller,'GET','/market/seller')).products.find(x=>x.id===product.id);eq(sellerList.methods,product.methods);eq(sellerList.sourceSummary,product.sourceSummary);
 const publicDetail=(await req(buyer,'GET','/market/products/'+product.id)).product;
 eq(publicDetail.draft.name,draft.name,'buyer sees immutable published introduction');eq(publicDetail.methods.map(x=>x.id),methods.map(x=>x.id));eq(publicDetail.sourceSummary.map(x=>x.title),sources.map(x=>x.title));eq(publicDetail.offerId,originalOfferId);eq(publicDetail.draft.amount,0);eq(publicDetail.draftPreview,false);const sellerPublic=(await req(seller,'GET','/market/products/'+product.id)).product;eq(sellerPublic.draft,publicDetail.draft);eq(sellerPublic.methods,publicDetail.methods);eq(sellerPublic.offerId,originalOfferId);eq(sellerPublic.draftPreview,false);
 const publicCatalog=(await req(buyer,'GET','/market/catalog')).products[0];eq(publicCatalog.draft.name,draft.name);eq(publicCatalog.methods,publicDetail.methods);
 const sellerCatalog=(await req(seller,'GET','/market/catalog')).products[0];eq(sellerCatalog.draft.name,draft.name,'catalog always represents published offer, even for seller');eq(sellerCatalog.methods,publicDetail.methods);
 for(const response of [privatePreview,sellerDetail,sellerList,publicDetail,publicCatalog]){eq(JSON.stringify(response).includes('PRIVATE_SOURCE_BODY_'),false);eq(JSON.stringify(response).includes('PRIVATE_METHOD_STEP_'),false);}
 const trial=(await req(buyer,'POST',`/market/products/${product.id}/trial`,mut({offerId:originalOfferId}))).entitlement;
 h.sql.prepare("UPDATE island_market_records SET data=json_set(data,'$.requestsUsed',1) WHERE kind='entitlement' AND id=?").run(trial.id);
 const exhausted=(await req(buyer,'GET','/market/products/'+product.id)).product.viewer.entitlement;eq(exhausted.id,trial.id);eq(exhausted.requestsUsed,1,'exhausted trial stays visible for honest read-only state');
 h.sql.prepare("UPDATE island_market_records SET data=json_set(data,'$.expiresAt','2020-01-01T00:00:00.000Z') WHERE kind='entitlement' AND id=?").run(trial.id);
 const expired=(await req(buyer,'GET','/market/products/'+product.id)).product.viewer.entitlement;eq(expired.id,trial.id);eq(expired.expiresAt,'2020-01-01T00:00:00.000Z','expired prior trial does not become a fresh trial CTA');
 eq((await req(seller,'GET','/market/products/'+product.id)).product.viewer.entitlement,null,'other owner does not see buyer entitlement');
 eq(providerCalls,0);console.log(JSON.stringify({passed:true,checks,scope:'Actual HTTP and isolated SQLite, distinct synthetic identities; saved draft preview versus immutable public offer',realModelCalls:0,realStripeRequests:0,productionWrites:0}));
}finally{h.cleanup();}
