import type {CapabilityContent,CapabilityPackage,CapabilityGrant,CapabilityMethod} from '../capability-types';
import type {TemporaryTask} from '../temporary-task-types';
import type {TaskMethodSelection,TaskMethodReceipt,TaskMethodOption} from '../task-method-types';
import {marketRight,marketRequireRight,marketContent,type MarketDelivery} from './market-access';
import {fail,object,list,sha,now,type Database,type Meta} from './store';
type C={db:Database;owner:string};
export async function chosenTaskMethod(c:C,m:Meta,p:TaskMethodSelection,forCall:boolean){
 let content:CapabilityContent,delivery:MarketDelivery|undefined,releaseId:string;
 if(p.kind==='library'){
  const grant=await object<CapabilityGrant>(c.db,m,'capability_grant',p.grantId),pack=await object<CapabilityPackage>(c.db,m,'capability_package',p.packageId),release=pack?.releases.find(r=>r.id===p.releaseId);
  if(!grant||!pack||!release||grant.packageId!==pack.id||grant.releaseId!==release.id||release.hash!==p.releaseHash||grant.expiresAt&&grant.expiresAt<=now())fail(403,'task_method_inactive','原方法版本或本账户使用权不可用；原任务保留。');delivery=grant.marketDelivery??pack.marketDelivery;content=delivery?await marketContent(c.db,c.owner,delivery):release.content;releaseId=release.id;
 }else{
  const right=await marketRight(c.db,p.entitlementId);if(!right||right.buyerOwner!==c.owner||right.offerId!==p.offerId||!right.methodIds.includes(p.methodId))fail(403,'task_method_inactive','这项商品方法不属于本账户的原版本使用权。');
  delivery={entitlementId:right.id,productId:right.productId,offerId:right.offerId,contentHash:p.contentHash,sourceIdsBySkill:{},allowDownload:false,allowModify:false,allowRedistribute:false};content=await marketContent(c.db,c.owner,delivery);releaseId=right.offerId;
 }
 await marketRequireRight(c.db,c.owner,delivery,forCall);
 const method=content.methods.find(x=>x.id===p.methodId);if(!method)fail(409,'task_method_changed','所选子方法已不可核对。');
 const ids=new Set([...content.sharedSourceIds,...method.sourceIds]),sources=content.sources.filter(s=>ids.has(s.id)&&s.readStatus==='provided_text'),label=content.creatorName+' · '+method.name;
 const receipt:TaskMethodReceipt={selection:p,label,methodHash:await sha(method),sources:sources.map(s=>({id:'cap-'+releaseId+'-'+s.id,title:s.title,hash:s.hash,chars:s.text.length,restricted:true}))};
 return{method,content,delivery,receipt,unread:content.sources.filter(s=>ids.has(s.id)&&s.readStatus==='link_only').map(s=>({title:s.title,url:s.url,status:'未读取正文'})),sourceIds:receipt.sources.map(s=>s.id),sources:sources.map(s=>({id:'cap-'+releaseId+'-'+s.id,title:s.title,text:s.text,hash:s.hash,origin:'creator_provided_text',readScope:'本任务明确选择的方法参考文字，不代表创作者本人实时回应。'}))};
}
async function methodIdentity(c:C,m:Meta,p:TaskMethodSelection){
 if(p.kind==='market')return{kind:'market',offerId:p.offerId,contentHash:p.contentHash,methodId:p.methodId};
 const grant=await object<CapabilityGrant>(c.db,m,'capability_grant',p.grantId),pack=await object<CapabilityPackage>(c.db,m,'capability_package',p.packageId),release=pack?.releases.find(r=>r.id===p.releaseId);
 if(!grant||!pack||!release||grant.packageId!==pack.id||grant.releaseId!==release.id||release.hash!==p.releaseHash)return null;
 const delivery=grant.marketDelivery??pack.marketDelivery;
 return delivery?{kind:'market',offerId:delivery.offerId,contentHash:delivery.contentHash,methodId:p.methodId}:{kind:'library',packageId:p.packageId,releaseId:p.releaseId,releaseHash:p.releaseHash,methodId:p.methodId};
}
export async function taskMethodValid(c:C,m:Meta,receipt:TaskMethodReceipt|undefined,selected:TaskMethodSelection|undefined){
 if(!receipt)return true;if(!selected)return false;
 try{const prior=await methodIdentity(c,m,receipt.selection),current=await methodIdentity(c,m,selected);if(!prior||!current||await sha(prior)!==await sha(current))return false;
 // Entry paths may differ; only the same immutable offer and content lineage
 // can continue. Current rights, actual method and source versions still match.
 const v=await chosenTaskMethod(c,m,selected,false);return v.receipt.methodHash===receipt.methodHash&&await sha(v.receipt.sources)===await sha(receipt.sources);
 }catch{return false;}
}
export async function taskMethodOptions(c:C,m:Meta){
 const out:TaskMethodOption[]=[],seen=new Set<string>();
 for(const grant of await list<CapabilityGrant>(c.db,m,'capability_grant',undefined,81)){if(grant.expiresAt&&grant.expiresAt<=now())continue;const pack=await object<CapabilityPackage>(c.db,m,'capability_package',grant.packageId),release=pack?.releases.find(r=>r.id===grant.releaseId);if(!release)continue;for(const method of release.content.methods){const selection:TaskMethodSelection={kind:'library',grantId:grant.id,packageId:pack!.id,releaseId:release.id,releaseHash:release.hash,methodId:method.id};try{const v=await chosenTaskMethod(c,m,selection,true),key=(v.delivery?.entitlementId??grant.id)+':'+method.id;if(seen.has(key))continue;seen.add(key);out.push({selection,label:v.receipt.label,description:v.method.description,needsUserMaterial:v.method.needsUserMaterial});}catch{}}}
 const rights=await c.db.prepare("SELECT data FROM island_market_records WHERE owner=? AND kind='entitlement' ORDER BY created_at DESC LIMIT 193").bind(c.owner).all<{data:string}>();if(rights.results.length>192)fail(413,'task_method_limit','使用权超过完整读取范围，未截断方法。');
 for(const row of rights.results){const right=JSON.parse(row.data),product=await c.db.prepare("SELECT data FROM island_market_records WHERE kind='product' AND id=?").bind(right.productId).first<{data:string}>(),offer=product?JSON.parse(product.data).offers?.find((o:any)=>o.id===right.offerId):null;if(!offer)continue;for(const methodId of right.methodIds){if(seen.has(right.id+':'+methodId))continue;const selection:TaskMethodSelection={kind:'market',entitlementId:right.id,offerId:right.offerId,contentHash:offer.hash,methodId};try{const v=await chosenTaskMethod(c,m,selection,true);out.push({selection,label:v.receipt.label,description:v.method.description,needsUserMaterial:v.method.needsUserMaterial});seen.add(right.id+':'+methodId);}catch{}}}
 return out;
}
// Market library releases contain a public delivery summary, not the private
// method body that produced the receipt. Restore its pinned pointer and history;
// taskMethodValid must revalidate actual content/current rights before reuse.
export async function validateTaskMethodBackup(t:TemporaryTask,packages:CapabilityPackage[]){
 for(const receipt of [...t.messages.map(m=>m.method),t.run?.method,...(t.pastRuns??[]).map(r=>r.method)].filter(Boolean) as TaskMethodReceipt[]){if(new Set(receipt.sources.map(s=>s.id)).size!==receipt.sources.length)fail(400,'backup_task_method','方法来源重复。');const p=receipt.selection;if(p.kind==='library'){const pack=packages.find(v=>v.id===p.packageId),release=pack?.releases.find(r=>r.id===p.releaseId),method=release?.content.methods.find(x=>x.id===p.methodId);if(!release||release.hash!==p.releaseHash||!method)fail(400,'backup_task_method','原任务方法快照无法核对。');if(pack?.marketDelivery?release.id!==pack.marketDelivery.offerId:await sha(method)!==receipt.methodHash)fail(400,'backup_task_method','原任务方法快照无法核对。');}}
 for(const message of t.messages.filter(m=>m.method)){const run=[...(t.pastRuns??[]),...(t.run?[t.run]:[])].find(r=>r.id===message.runId);if(!run?.method||await sha(run.method)!==await sha(message.method))fail(400,'backup_task_method','回复和运行的方法版本不一致。');}
}

export function taskMethodCondition(c:C,condition:{sql:string;values:unknown[]},delivery:MarketDelivery|undefined){if(!delivery)return condition;return{sql:condition.sql+" AND EXISTS(SELECT 1 FROM island_market_records WHERE kind='entitlement' AND owner=? AND id=? AND json_extract(data,'$.status')='active' AND json_extract(data,'$.offerId')=? AND (json_extract(data,'$.expiresAt') IS NULL OR json_extract(data,'$.expiresAt')>?))",values:[...condition.values,c.owner,delivery.entitlementId,delivery.offerId,now()]};}
