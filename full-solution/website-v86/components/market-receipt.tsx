'use client';
import {useEffect,useRef,useState} from 'react';
import type {MarketEntitlement,MarketReceipt} from '../lib/market-types';
import type {CapabilityPackage} from '../lib/capability-types';
import {DELIVERY_TARGETS} from '../lib/capability-adapters';
import {CapabilityDelivery,boundedDelivery} from './capability-delivery';
type Props={ownerKey:string;generation:number;right:MarketEntitlement;request:(path:string,body?:any,method?:string)=>Promise<any>;blocked?:boolean;onPrepare:(right:MarketEntitlement,contentHash:string)=>Promise<void>};
export function checkedMarketReceipt(value:any,props:Pick<Props,'ownerKey'|'generation'|'right'>):MarketReceipt{
 const r=props.right,s=value?.scope,e=value?.entitlement,o=value?.offer;
 if(s?.ownerKey!==props.ownerKey||s.generation!==props.generation||s.entitlementId!==r.id||e?.id!==r.id||e.productId!==r.productId||e.offerId!==r.offerId||e.packageId!==r.packageId||e.releaseId!==r.releaseId||o?.id!==r.offerId||!Number.isInteger(o.number)||o.number<1||!/^[a-f0-9]{64}$/.test(o.contentHash)||!Array.isArray(o.methods)||o.methods.length!==r.methodIds.length||new Set(o.methods.map((m:any)=>m.id)).size!==o.methods.length||o.methods.length>12||o.methods.some((m:any)=>!r.methodIds.includes(m.id))||!o.listing?.terms||typeof o.license!=='string'||typeof value.delivery?.packageReady!=='boolean'||typeof value.delivery.downloadAvailable!=='boolean'||value.delivery.requiresExplicitConnection!==true)throw Error('原版本回执的账户、使用权、方法或固定报价无法核对。');
 return value;
}
export function MarketCompatibility({allowDownload}:{allowDownload:boolean}){
 return <details className="mk-record-details"><summary>在其他平台使用：七端逐项状态</summary><p>{allowDownload?'本商品许可允许下载，可按原许可个人携带。':'此报价许可不含方法下载，不能因网站已有格式转换而获得下载权。'} 本站AI用量与外部平台账号、模型和工具费用分别计算；外部账号由本人管理。</p><ul>{DELIVERY_TARGETS.map(t=><li key={t.id}>{t.name}：{allowDownload?'可生成目标格式；实际安装与任务未验证':'本报价不提供下载；实际运行未验证'}</li>)}</ul></details>;
}
export function MarketReceiptCard(props:Props){
 const {ownerKey,generation,right,request}=props;
 const [saved,setSaved]=useState<{scope:string;epoch:number;receipt:MarketReceipt;pack:CapabilityPackage|null}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const scope=JSON.stringify([ownerKey,generation,right.id,right.offerId,right.packageId,right.releaseId,right.version]),live=useRef({scope,epoch:0}),alive=useRef(true),lock=useRef(false),ticket=useRef(0);
 if(live.current.scope!==scope)live.current={scope,epoch:live.current.epoch+1};const epoch=live.current.epoch,current=()=>alive.current&&live.current.scope===scope&&live.current.epoch===epoch;
 const value=saved?.scope===scope&&saved.epoch===epoch?saved:null;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;ticket.current++;};},[]);
 useEffect(()=>{ticket.current++;lock.current=false;setBusy(false);setSaved(null);setError('');},[scope]);
 const read=async()=>{
  if(!current())throw Error('交付范围已变化，请重新打开原版本。');
  const receipt=checkedMarketReceipt(await request(`/api/market/entitlements/${right.id}/receipt?generation=${generation}`,undefined,'GET'),props);
  if(!current())throw Error('交付范围已变化。');
  let pack:CapabilityPackage|null=null;
  if(receipt.delivery.packageReady&&receipt.delivery.downloadAvailable){const library=await request('/api/capabilities',undefined,'GET');if(!current())throw Error('交付范围已变化。');pack=library.packages?.find((p:CapabilityPackage)=>p.id===right.packageId)??null;if(!pack||pack.marketDelivery?.entitlementId!==right.id||pack.marketDelivery.offerId!==right.offerId||pack.marketDelivery.productId!==right.productId||pack.marketDelivery.contentHash!==receipt.offer.contentHash||!pack.releases.some(r=>r.id===right.releaseId))throw Error('已登记交付，但当前下载包来源无法核对；未使用其它商品包。');}
  return {scope,epoch,receipt,pack};
 };
 const perform=async(prepare=false)=>{if(!current()||lock.current||props.blocked)return;lock.current=true;const id=++ticket.current;setBusy(true);setError('');try{const next=await boundedDelivery((async()=>{if(prepare){if(!value?.receipt.delivery.downloadAvailable)throw Error('原许可或使用权不允许下载。');await props.onPrepare(value.receipt.entitlement,value.receipt.offer.contentHash);if(!current())throw Error('交付范围已变化。');}return read();})());if(current()&&id===ticket.current)setSaved(next);}catch(e){if(current()&&id===ticket.current)setError((e as Error).message);}finally{if(current()&&id===ticket.current){lock.current=false;setBusy(false);}}};
 return <section className="mk-receipt" aria-label="我获得的固定版本">
  <button type="button" className="st-btn" disabled={busy||props.blocked} onClick={()=>perform()}>{value?'重新核对原版本':'查看我获得的版本与下载'}</button>
  {error&&<p role="alert">{error}</p>}
  {value&&<div><h4>{value.receipt.offer.listing.name} · 我获得的销售报价第{value.receipt.offer.number}版</h4>
   <p>{value.receipt.currentListing.offerId!==right.offerId?'当前在售版本已变化；这里仍是取得使用权时的原版本、方法与许可。':'这里是这项使用权对应的固定版本。'}{value.receipt.currentListing.status==='stopped'?' 商品已停售，已有权益按原约定处理。':''}</p>
   <p>原报价：{value.receipt.offer.listing.amount===0?'免费':`¥${value.receipt.offer.listing.amount.toLocaleString()} JPY`}{right.mode==='trial'?'；本次为试用，没有购买或自动收费。':right.mode==='paid_test'?'；Stripe测试权益，不是正式消费或作者收入。':'；免费领取没有付款。'}</p>
   <p>使用权：{value.receipt.entitlement.status==='revoked'?'已撤销':value.receipt.entitlement.expiresAt&&value.receipt.entitlement.expiresAt<=new Date().toISOString()?'已到期':value.receipt.delivery.invocationAvailable?'当前可调用':'试用调用次数已用完'}；原有个人材料和成果保留，不因此恢复调用授权。</p>
   <p>原作者许可：{value.receipt.offer.license}</p><p>下载：{value.receipt.offer.listing.terms.allowDownload?'允许':'不包含'}；修改：{value.receipt.offer.listing.terms.allowModify?'按原许可允许':'不包含'}；再分发：{value.receipt.offer.listing.terms.allowRedistribute?'按原许可允许':'不允许'}。{value.receipt.offer.listing.terms.afterSale}</p>
   <details><summary>原版方法与固定编号</summary>{value.receipt.offer.methods.map(m=><p key={m.id}>{m.name}：需要{m.inputs}；预期输出{m.output}；限制{m.limits}</p>)}<p>原报价 {value.receipt.offer.id}；内容 SHA256：{value.receipt.offer.contentHash}</p></details>
   <MarketCompatibility allowDownload={value.receipt.offer.listing.terms.allowDownload}/>
   {value.receipt.delivery.downloadAvailable&&!value.receipt.delivery.packageReady&&<><p>可以不建立分身，单独准备本人账户的下载包；不会接入分身、读取私聊或调用AI。</p><button type="button" className="st-btn" disabled={busy||props.blocked} onClick={()=>perform(true)}>准备此版本下载（不接入分身）</button></>}
   {!value.receipt.delivery.downloadAvailable&&<p>此使用权或原许可目前不允许下载；这里只保留原版凭据。站外已有合法副本仍受原许可约束。</p>}
   {value.pack&&value.receipt.delivery.downloadAvailable&&<CapabilityDelivery key={`${scope}:${epoch}`} ownerKey={ownerKey} generation={generation} pack={value.pack} request={request} blocked={busy||props.blocked}/>}
  </div>}
 </section>;
}
