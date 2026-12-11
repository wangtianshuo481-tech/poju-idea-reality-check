import {readWebhookBytes,signedTestEvent} from './webhook-signature';
import {reconcileMarketWebhook} from './market';
import {fail,now,sha,uuid,ApiError,type Database} from './store';
import type {MarketPaymentEnv} from './market-payments';
const types=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired','charge.refunded','refund.created','refund.updated','refund.failed']);
export async function paymentWebhook(request:Request,env:MarketPaymentEnv&{DB?:Database}){
 if(request.method!=='POST')fail(405,'webhook_method','POST required');if(!env.DB)fail(503,'storage_unavailable','Webhook storage unavailable');
 const bytes=await readWebhookBytes(request),event=await signedTestEvent(bytes,request.headers.get('stripe-signature'),env.STRIPE_TEST_WEBHOOK_SECRET),hash=await sha(new TextDecoder().decode(bytes)),db=env.DB;
 const existing=await db.prepare('SELECT * FROM island_payment_events WHERE id=?').bind(event.id).first<any>();if(existing?.payload_hash&&existing.payload_hash!==hash)fail(409,'webhook_event_changed','Event payload changed');if(existing&&['applied','ignored'].includes(existing.state))return{received:true,mode:'test',duplicate:true};
 const stamp=now(),token=uuid();await db.prepare("INSERT OR IGNORE INTO island_payment_events(id,payload_hash,event_type,state,received_at,updated_at) VALUES(?,?,?,'received',?,?)").bind(event.id,hash,event.type,stamp,stamp).run();
 const acquired=await db.prepare("UPDATE island_payment_events SET state='processing',process_token=?,attempts=attempts+1,updated_at=?,error_code=NULL WHERE id=? AND payload_hash=? AND (state='received' OR state='processing' AND updated_at<?)").bind(token,stamp,event.id,hash,new Date(Date.now()-120000).toISOString()).run();if(!acquired.meta.changes)fail(503,'webhook_busy','Original event processing is still pending');
 try{
  const obj=event.data.object,session=event.type.startsWith('checkout.session.')&&typeof obj.id==='string'?obj.id:null,pi=typeof obj.payment_intent==='string'?obj.payment_intent:obj.payment_intent?.id,orderId=typeof obj.client_reference_id==='string'?obj.client_reference_id:obj.metadata?.order_id;
  if(!types.has(event.type)){await finish('ignored');return{received:true,mode:'test',ignored:true};}
  // A signed event only identifies a candidate. Current provider objects verify
  // amount/currency/order hash/refunds again before any rights can be issued.
  const rows=await db.prepare("SELECT id,data FROM island_market_records WHERE kind='order' AND ((? IS NOT NULL AND id=?) OR (? IS NOT NULL AND json_extract(data,'$.paymentSessionId')=?) OR (? IS NOT NULL AND json_extract(data,'$.paymentIntentId')=?)) LIMIT 2").bind(typeof orderId==='string'?orderId:null,typeof orderId==='string'?orderId:null,session,session,typeof pi==='string'?pi:null,typeof pi==='string'?pi:null).all<{id:string;data:string}>();
  if(rows.results.length>1)fail(409,'webhook_order_ambiguous','Event does not identify a single order');if(!rows.results.length){await finish('ignored');return{received:true,mode:'test',ignored:true};}const order=JSON.parse(rows.results[0].data);if(order.mode!=='paid_test'){await finish('ignored');return{received:true,mode:'test',ignored:true};}
  const result=await reconcileMarketWebhook(db,env,order.id,session??undefined,'webhook-'+(await sha({id:event.id,token})).slice(0,48));
  if(result.order.status==='pending')fail(503,'webhook_provider_pending','Provider state is not final; retry the same event');await finish('applied',order.id);return{received:true,mode:'test'};
 }catch(e){const code=e instanceof ApiError?e.code:'webhook_storage_unconfirmed';await db.prepare("UPDATE island_payment_events SET state='received',error_code=?,updated_at=? WHERE id=? AND process_token=? AND state='processing'").bind(code,now(),event.id,token).run();throw e;}
 async function finish(state:'applied'|'ignored',orderId?:string){const done=await db.prepare("UPDATE island_payment_events SET state=?,order_id=?,updated_at=? WHERE id=? AND process_token=? AND state='processing'").bind(state,orderId??null,now(),event.id,token).run();if(!done.meta.changes)fail(503,'webhook_claim_changed','Event processing claim changed');}
}
