import assert from 'node:assert/strict';
import {createIslandHost} from './island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const h=await createIslandHost(),seller='commerce-author',buyer='commerce-owner',other='commerce-other';
const mut=x=>({generation:1,operationId:crypto.randomUUID(),...x});
async function req(owner,method,path,body,status=200){const response=await h.http(method,path,body,{owner}),value=await response.json();eq(response.status,status,path+' '+JSON.stringify(value));return value;}
try{
 const before=h.sql.prepare('SELECT COUNT(*) AS n FROM island_owners').get().n;
 let readiness=await req('readiness-reader','GET','/market/readiness');eq(readiness.status,'blocked');eq(readiness.livePayments,false);eq(readiness.creatorSettlement,false);eq(readiness.checks.find(x=>x.id==='test_checkout').status,'missing');eq(h.sql.prepare('SELECT COUNT(*) AS n FROM island_owners').get().n,before,'readiness does not initialize owner or write records');
 h.env.STRIPE_TEST_SECRET_KEY='sk_test_SYNTHETIC_CONFIG_NOT_SECRET';h.setCaller(undefined);readiness=await req('readiness-reader','GET','/market/readiness');eq(readiness.checks.find(x=>x.id==='test_checkout').status,'ready');eq(readiness.checks.find(x=>x.id==='connect').status,'blocked');ok(!JSON.stringify(readiness).includes(h.env.STRIPE_TEST_SECRET_KEY));h.env.STRIPE_TEST_SECRET_KEY='sk_live_SYNTHETIC_REJECTED';h.setCaller(undefined);eq((await req('readiness-reader','GET','/market/readiness')).checks.find(x=>x.id==='test_checkout').status,'missing');delete h.env.STRIPE_TEST_SECRET_KEY;
 const method={id:'commerce-method',name:'申请邮件检查',description:'逐项核对邮件的目的与事实',appliesTo:'已有初稿',inputs:'本人邮件初稿',steps:['保留原文事实和未决定条件'],output:'检查清单和可修改段落',limits:'不保证录取，不冒充导师',sourceIds:[],dependencies:['conversation'],needsUserMaterial:false};
 const content={name:'合成任务包',description:'一份围绕任务的合成指导',audience:'测试使用者',creatorName:'合成作者',sharedSourceIds:[],sources:[],methods:[method],priceYen:9900,license:'仅测试许可'};
 const pack=(await req(seller,'POST','/capabilities/packages',mut({content}))).package,release=(await req(seller,'POST',`/capabilities/packages/${pack.id}/release`,mut({baseVersion:1,visibility:'private',reviewed:true}))).release;
 const draft={packageId:pack.id,releaseId:release.id,methodIds:[method.id],name:'合成商品',creatorName:'合成作者',creatorBio:'自行填写，未认证',tagline:'核对邮件',audience:'测试使用者',category:'admissions',coverTone:'#427765',example:'合成示范',inputs:'原文',instructions:'接入个人分身后明确选择方法',amount:0,currency:'jpy',charge:'free',trial:{enabled:true,days:1,requests:2},terms:{durationDays:null,updates:'pinned_version',allowDownload:false,allowModify:false,allowRedistribute:false,afterSale:'测试条款，不保证结果'}};
 let product=(await req(seller,'POST','/market/products',mut({draft}))).product;product=(await req(seller,'POST',`/market/products/${product.id}/publish`,mut({baseVersion:product.version}))).product;
 const trial=(await req(buyer,'POST',`/market/products/${product.id}/trial`,mut({offerId:product.offerId}))).entitlement;
 const a=(await req(buyer,'POST','/selves',mut({name:'任务A',idea:'合成'}))).self,b=(await req(buyer,'POST','/selves',mut({name:'任务B',idea:'合成B'}))).self;
 const trialA=(await req(buyer,'POST',`/market/entitlements/${trial.id}/connect`,mut({selfId:a.id,baseVersion:0}))).binding,trialB=(await req(buyer,'POST',`/market/entitlements/${trial.id}/connect`,mut({selfId:b.id,baseVersion:0}))).binding;
 const oldOffer=product.offerId;
 product=(await req(seller,'PATCH',`/market/products/${product.id}`,mut({baseVersion:product.version,draft:{...draft,name:'新版正式商品',trial:{...draft.trial,requests:3}}}),200)).product;
 const saved=(await req(seller,'GET','/market/seller')).products.find(p=>p.id===product.id);eq(saved.publishedOffer.id,oldOffer);eq(saved.publishedOffer.listing.amount,0,'reference price never becomes a charged price');eq(saved.draft.name,'新版正式商品');eq(saved.publishedOffer.listing.name,'合成商品','draft edits preserve live immutable offer');
 product=(await req(seller,'POST',`/market/products/${product.id}/publish`,mut({baseVersion:product.version}))).product;ok(product.offerId!==oldOffer);
 const formal=(await req(buyer,'POST',`/market/products/${product.id}/claim`,mut({offerId:product.offerId}))).entitlement;
 const upgrade=mut({selfId:a.id,baseVersion:0,trialEntitlementId:trial.id,baseTrialBindingVersion:trialA.version}),path=`/market/entitlements/${formal.id}/replace-trial`;
 const snapshot=await req(buyer,'GET','/capabilities');await req(other,'POST',path,upgrade,404);eq((await req(buyer,'GET','/capabilities')).bindings,snapshot.bindings,'other account cannot alter bindings');
 await req(buyer,'POST',path,{...upgrade,operationId:crypto.randomUUID(),baseTrialBindingVersion:trialA.version+1},409);eq((await req(buyer,'GET','/capabilities')).bindings,snapshot.bindings,'stale trial CAS is atomic');
 h.faults.beforeBatch=()=>{throw Error('synthetic transaction failure');};await req(buyer,'POST',path,upgrade,503);h.faults.beforeBatch=null;eq((await req(buyer,'GET','/capabilities')).bindings,snapshot.bindings,'failed commit changes neither old nor new binding');
 // Simulate a provider-side revocation between validation and transaction. It
 // doesn't advance the buyer's ordinary object revision; the right gate must.
 h.faults.beforeBatch=()=>{h.faults.beforeBatch=null;h.sql.prepare("UPDATE island_market_records SET version=version+1,data=json_set(data,'$.version',version+1,'$.status','revoked') WHERE kind='entitlement' AND id=?").run(formal.id);};await req(buyer,'POST',path,upgrade,409);h.faults.beforeBatch=null;eq((await req(buyer,'GET','/capabilities')).bindings,snapshot.bindings,'revoked formal right cannot revive authorization');
 await req(buyer,'POST',path,{...upgrade,operationId:crypto.randomUUID()},403);
 // Restore this synthetic ledger solely to continue the successful-path test.
 h.sql.prepare("UPDATE island_market_records SET version=version+1,data=json_set(data,'$.version',version+1,'$.status','active') WHERE kind='entitlement' AND id=?").run(formal.id);
 const rightBefore=(await req(buyer,'GET','/market/mine')).entitlements;eq(rightBefore.find(r=>r.id===trial.id).offerSummary.number,1);eq(rightBefore.find(r=>r.id===formal.id).offerSummary.number,2);eq(rightBefore.find(r=>r.id===trial.id).offerSummary.terms.afterSale,draft.terms.afterSale);eq(rightBefore.find(r=>r.id===formal.id).offerSummary.methodNames,[method.name]);
 const committed=await req(buyer,'POST',path,upgrade);eq(committed.binding.enabled,true);eq(committed.binding.selfId,a.id);eq(committed.binding.releaseId,formal.releaseId);eq(committed.retiredTrialBinding.enabled,false);eq(committed.retiredTrialBinding.version,trialA.version+1);
 const final=await req(buyer,'GET','/capabilities');eq(final.bindings.find(x=>x.id===trialB.id),trialB,'other self remains exactly unchanged');eq(final.bindings.find(x=>x.id===trialA.id).enabled,false);eq(final.bindings.filter(x=>x.selfId===a.id&&x.enabled).length,1);eq((await req(buyer,'GET','/market/mine')).entitlements,rightBefore,'rights, trial counters and history survive replacement');
 // A lost acknowledgement is resolved by reading the original operation; the
 // exact write can also be replayed without incrementing either binding twice.
 const receipt=await req(buyer,'GET','/market/operations/'+upgrade.operationId);eq(receipt.found,true);eq(receipt.binding.id,committed.binding.id);eq(receipt.retiredTrialBinding.id,trialA.id);eq((await req(buyer,'POST',path,upgrade)).binding.version,committed.binding.version);eq((await req(buyer,'GET','/capabilities')).bindings,final.bindings);
 await req(buyer,'POST',path,{...upgrade,trialEntitlementId:'different-trial'},409);
 h.sql.prepare("UPDATE island_market_records SET version=version+1,data=json_set(data,'$.version',version+1,'$.status','revoked') WHERE kind='entitlement' AND id=?").run(formal.id);
 await req(buyer,'POST',path,mut({selfId:b.id,baseVersion:0,trialEntitlementId:trial.id,baseTrialBindingVersion:trialB.version}),403);eq((await req(buyer,'GET','/capabilities')).bindings.find(x=>x.id===trialB.id).enabled,true);
 const all=(await req(buyer,'GET','/export'));eq(all.data.runs.length,0,'commerce actions never send chat or invoke model');
 console.log(JSON.stringify({passed:true,checks,scope:'Actual HTTP and SQLite; synthetic distinct owners, two selves, atomic failure/revocation race and original operation read. No external provider calls.',realModelCalls:0,realStripeRequests:0,realCharges:0,productionWrites:0}));
}finally{h.cleanup();}
