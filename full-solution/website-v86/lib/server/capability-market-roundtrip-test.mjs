import assert from 'node:assert/strict';
import {createIslandHost} from '../../scripts/island-test-host.mjs';

// Actual authenticated HTTP route and isolated SQLite. Identity is synthetic;
// no provider, payment, network or production data is used by this regression.
const baseline=process.argv.includes('--baseline');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(x,m)=>{assert.ok(x,m);checks++;};
const mut=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const h=await createIslandHost();
async function req(owner,method,path,body,status=200){const r=await h.http(method,path,body,{owner}),v=await r.json();eq(r.status,status,path+' '+JSON.stringify(v));return v;}
const seller='roundtrip-seller',buyer='roundtrip-buyer',other='roundtrip-other';
const content={name:'合成许可原包',description:'只验证许可边界',audience:'合成用户',creatorName:'合成作者',sharedSourceIds:[],sources:[],methods:[{id:'method-one',name:'原句核对',description:'先核对限定再分析',appliesTo:'有明确原句',inputs:'待核对原句',steps:['保留考虑与否定'],output:'限定和未知',limits:'不替本人决定',sourceIds:[],dependencies:['conversation'],needsUserMaterial:false}],priceYen:0,license:'只可按商品许可使用，不转移作者身份。'};
const draftFor=(pack,release,name,terms)=>({packageId:pack.id,releaseId:release.id,methodIds:[content.methods[0].id],name,creatorName:'合成作者',creatorBio:'合成测试',tagline:'核对限定',audience:'合成用户',category:'writing',coverTone:'#427765',example:'合成示例',inputs:'测试原句',instructions:'授权给自己的分身后使用',amount:0,currency:'jpy',charge:'free',trial:{enabled:false,days:1,requests:1},terms:{durationDays:null,updates:'pinned_version',allowDownload:true,allowModify:false,allowRedistribute:false,afterSale:'免费测试，仅允许下载阅读，不允许修改或再分发。',...terms}});
async function listing(name,terms={}){const pack=(await req(seller,'POST','/capabilities/packages',mut({content:{...content,name}}))).package,release=(await req(seller,'POST',`/capabilities/packages/${pack.id}/release`,mut({baseVersion:1,visibility:'private',reviewed:true}))).release;let product=(await req(seller,'POST','/market/products',mut({draft:draftFor(pack,release,name,terms)}))).product;product=(await req(seller,'POST',`/market/products/${product.id}/publish`,mut({baseVersion:product.version}))).product;return {pack,release,product};}
async function delivery(product,owner=buyer,exportStatus=200){const right=(await req(owner,'POST',`/market/products/${product.id}/claim`,mut({offerId:product.offerId}))).entitlement,self=(await req(owner,'POST','/selves',mut({name:'合成使用者',idea:'仅用于测试'}))).self;await req(owner,'POST',`/market/entitlements/${right.id}/connect`,mut({selfId:self.id,baseVersion:0}));const library=await req(owner,'GET','/capabilities'),pack=library.packages.find(p=>p.marketDelivery?.entitlementId===right.id),bundle=await req(owner,'GET',`/capabilities/packages/${pack.id}/export/${pack.releases[0].id}`,undefined,exportStatus);return {right,self,pack,bundle};}
try{
 for(const [id,text] of [['selected-source','合成选中原件：保留否定'],['private-other-method','不属于本商品子能力的资料']])content.sources.push({id,title:id,kind:'template',text,readStatus:'provided_text',hash:await h.store.sha(text)});
 content.methods[0].sourceIds=['selected-source'];content.methods.push({...content.methods[0],id:'other-private-method',name:'原包另一方法',sourceIds:['private-other-method']});
 const {product}=await listing('合成允许下载但不可再分发'),{pack,bundle}=await delivery(product);
 eq(pack.marketDelivery.allowDownload,true);eq(pack.marketDelivery.allowRedistribute,false);
 if(baseline){
  eq('marketOrigin' in bundle,false,'old official export drops marketplace provenance');
  const imported=(await req(buyer,'POST','/capabilities/import',mut({bundle}))).package;eq(imported.marketDelivery,undefined);
  const r=(await req(buyer,'POST',`/capabilities/packages/${imported.id}/release`,mut({baseVersion:1,visibility:'private',reviewed:true}))).release;
  const grant=(await req(buyer,'POST',`/capabilities/packages/${imported.id}/acquire`,mut({releaseId:r.id,mode:'author'}))).grant;eq(grant.mode,'author');
  const relisted=(await req(buyer,'POST','/market/products',mut({draft:draftFor(imported,r,'买家重上架的合成副本',{})}))).product;
  eq((await req(buyer,'POST',`/market/products/${relisted.id}/publish`,mut({baseVersion:relisted.version}))).product.status,'listed');
  console.log(JSON.stringify({passed:true,baselineCounterexample:true,checks,officialExportLostMarketOrigin:true,importedWithoutMarketDelivery:true,authorGrantCreated:true,relisted:true,scope:'Actual HTTP/isolated SQLite; synthetic identities, no provider/payment/production writes'}));
  process.exitCode=0;
 }else{
  eq(bundle.version,2);eq(bundle.marketOrigin.version,1);eq(bundle.marketOrigin.productId,product.id);eq(bundle.marketOrigin.offerId,product.offerId);eq(bundle.marketOrigin.allowDownload,true);eq(bundle.marketOrigin.allowModify,false);eq(bundle.marketOrigin.allowRedistribute,false);ok(!('entitlementId'in bundle.marketOrigin));ok(!('buyerOwner'in bundle.marketOrigin));
  eq(bundle.content.methods.map(x=>x.id),['method-one']);eq(bundle.content.sources.map(x=>x.id),['selected-source']);ok(!JSON.stringify(bundle).includes('private-other-method'));eq(await h.store.sha(bundle.content),bundle.contentHash);const official=JSON.parse(h.sql.prepare("SELECT data FROM island_market_records WHERE kind='product' AND id=?").get(product.id).data).offers.find(o=>o.id===product.offerId);eq(JSON.stringify(bundle.content),JSON.stringify(official.content));eq(bundle.contentHash,official.hash);
  const before=(await req(buyer,'GET','/capabilities')).packages.length,ledgerBefore=await req(buyer,'GET','/market/mine');
  const denied=await req(buyer,'POST','/capabilities/import',mut({bundle}),403);eq(denied.error.code,'capability_market_license');
  const {marketOrigin,...unmarkedV2}=bundle,oldBundle={...unmarkedV2,version:1};
  await req(buyer,'POST','/capabilities/import',mut({bundle:unmarkedV2}),400);
  eq((await req(buyer,'POST','/capabilities/import',mut({bundle:oldBundle}),403)).error.code,'capability_market_license','older official exports remain recognized without marker');
  eq((await req(other,'POST','/capabilities/import',mut({bundle:oldBundle}),403)).error.code,'capability_market_license','marker is not authorization and another account cannot turn it into authorship');
  const reordered=structuredClone(oldBundle);reordered.content=Object.fromEntries(Object.entries(reordered.content).reverse());reordered.contentHash=await h.store.sha(reordered.content);await req(buyer,'POST','/capabilities/import',mut({bundle:reordered}),403);
  const forged=structuredClone(bundle);forged.marketOrigin.allowModify=true;forged.marketOrigin.allowRedistribute=true;
  await req(buyer,'POST','/capabilities/import',mut({bundle:forged}),403);
  const misbound=structuredClone(bundle);misbound.marketOrigin.offerId=crypto.randomUUID();await req(buyer,'POST','/capabilities/import',mut({bundle:misbound}),409);
  eq((await req(buyer,'GET','/capabilities')).packages.length,before);eq(await req(buyer,'GET','/market/mine'),ledgerBefore,'rejected import cannot mint or alter commercial rights');
  // Author-owned official bundles keep the original private import contract.
  const original=(await req(seller,'GET','/capabilities')).packages.find(p=>!p.marketDelivery),own=await req(seller,'GET',`/capabilities/packages/${original.id}/export/${original.releases[0].id}`);
  const ownImported=(await req(other,'POST','/capabilities/import',mut({bundle:own}))).package;eq(ownImported.content,own.content);eq(ownImported.marketDelivery,undefined);
  // An official product origin is never a payment entitlement, even when its
  // license permits redistribution. Full authoring derivation is not supported.
  const open=await listing('合成允许外部分发',{allowModify:true,allowRedistribute:true}),od=await delivery(open.product,other);
  const noMint=await req(other,'POST','/capabilities/import',mut({bundle:od.bundle}),403);eq(noMint.error.code,'capability_market_license');ok(noMint.error.message.includes('原外部许可不变'));
  // Actual server seller ownership is allowed. Payload creator names alone are
  // not proof. Neither branch adds an order or a commercial entitlement.
  const authorLedger=await req(seller,'GET','/market/mine');const authorImported=(await req(seller,'POST','/capabilities/import',mut({bundle}))).package;eq(authorImported.marketDelivery,undefined);eq(authorImported.content,bundle.content);eq(await req(seller,'GET','/market/mine'),authorLedger);
  const authorOld=(await req(seller,'POST','/capabilities/import',mut({bundle:oldBundle}))).package;eq(authorOld.content,bundle.content);
  // An already saved current-account author draft remains importable even
  // when another seller lists the same exact work. This exception is
  // server ownership evidence, not a user-provided "I am the author" marker.
  const earlierAuthor='independent-original-author';await req(earlierAuthor,'POST','/capabilities/packages',mut({content:oldBundle.content}));const earlierImported=(await req(earlierAuthor,'POST','/capabilities/import',mut({bundle:oldBundle}))).package;eq(earlierImported.content,oldBundle.content);
  // A newly edited draft cannot broaden the pinned offer's export license.
  await req(seller,'PATCH',`/market/products/${product.id}`,mut({baseVersion:product.version,draft:{...(await req(seller,'GET','/market/products/'+product.id)).product.draft,terms:{durationDays:null,updates:'pinned_version',allowDownload:true,allowModify:true,allowRedistribute:true,afterSale:'仅新草稿说明，不变更已购版本'}}}));
  const pinned=await req(buyer,'GET',`/capabilities/packages/${pack.id}/export/${pack.releases[0].id}`);eq(pinned.marketOrigin,bundle.marketOrigin);eq(pinned.content,bundle.content);
  // Export permissions come from the immutable server offer, even if a local
  // pointer's copied flags were changed. A personal pointer is not a license.
  const closed=await listing('合成不可下载商品',{allowDownload:false}),closedOwner='no-download-buyer',closedDelivery=await delivery(closed.product,closedOwner,403);eq(closedDelivery.bundle.error.code,'market_download');
  const row=h.sql.prepare("SELECT data FROM island_objects WHERE owner=? AND kind='capability_package' AND id=?").get(closedOwner,closedDelivery.pack.id),forgedPointer=JSON.parse(row.data);forgedPointer.marketDelivery.allowDownload=true;h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND kind='capability_package' AND id=?").run(JSON.stringify(forgedPointer),closedOwner,closedDelivery.pack.id);
  eq((await req(closedOwner,'GET',`/capabilities/packages/${closedDelivery.pack.id}/export/${closedDelivery.pack.releases[0].id}`,undefined,403)).error.code,'market_download');
  // Existing entitlement remains usable through the original official pointer.
  const library=await req(buyer,'GET','/capabilities');ok(library.packages.find(p=>p.id===pack.id)?.marketAccess.active);
  // Candidate matching is bounded and fails conservatively without returning
  // product bodies, source text or another owner's identity in diagnostics.
  const crowded={...content,name:'同名候选上限合成'},crowdedBundle={format:'possible-selves-capability',version:1,content:crowded,contentHash:await h.store.sha(crowded)};
  for(let i=0;i<65;i++)h.sql.prepare('INSERT INTO island_market_records(kind,id,owner,version,data,created_at) VALUES(?,?,?,?,?,?)').run('product','crowded-'+i,'crowded-private-seller',1,JSON.stringify({id:'crowded-'+i,sellerOwner:'crowded-private-seller',offers:[{id:'offer-'+i,content:{...crowded,description:'不匹配完整内容-'+i}}]}),new Date().toISOString());
  const limited=await req('crowded-importer','POST','/capabilities/import',mut({bundle:crowdedBundle}),409);eq(limited.error.code,'capability_market_origin');ok(!JSON.stringify(limited).includes('crowded-private-seller'));ok(!JSON.stringify(limited).includes('合成选中原件'));
  await req('crowded-existing-author','POST','/capabilities/packages',mut({content:crowded}));eq((await req('crowded-existing-author','POST','/capabilities/import',mut({bundle:crowdedBundle}))).package.content,crowded);
  console.log(JSON.stringify({passed:true,checks,baselineCounterexample:false,officialMarketImportsRestricted:true,selfAuthoredImportCompatible:true,commercialRightsMinted:0,realModelCalls:0,realStripeRequests:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite with synthetic identities; known official content only, not prevention of manual copying or other-platform execution'}));
 }
}finally{h.cleanup();}
