import {type Ctx,at} from './db';
import {addRoutes,parse} from './api';
import {z} from 'zod';
import {funding,trialStatus,poolRoom} from './usage-entitlements';
import {KIND} from '../../unified/domain';
import {uFail} from '../../unified/errors';
const sum=`COUNT(*) calls,COALESCE(SUM(CASE WHEN state='settled' THEN settled ELSE 0 END),0) spent,COALESCE(SUM(CASE WHEN state IN ('reserved','dispatched') THEN reserved ELSE 0 END),0) pending,COALESCE(SUM(CASE WHEN state='unknown' THEN reserved ELSE 0 END),0) unknown,COALESCE(SUM(state='unknown'),0) unknownCalls,COALESCE(SUM(state='released'),0) released`;
export async function usageSummary(c:Ctx){
 const month=at(c).slice(0,7),f=await funding(c);const groups=(await c.db.prepare(`SELECT currency,${sum},COUNT(DISTINCT run_id) tasks FROM u_ledger WHERE owner=? AND month=? GROUP BY currency`).bind(c.owner,month).all<any>()).results;
 const current=groups.find(g=>g.currency===f.value.currency)??{currency:f.value.currency,calls:0,tasks:0,spent:0,pending:0,unknown:0,unknownCalls:0,released:0};
 const access=f.grant?await trialStatus(c):null,pool=f.operator&&f.program.value?.sponsor===c.owner?await poolRoom(c,f.program):null;
 return{month,timezone:'UTC',groups,sharedBudget:!!pool,totals:{...current,remaining:access?.costRemaining??pool?.platform??(f.value.monthlyLimit===null?null:Math.max(0,f.value.monthlyLimit-current.spent-current.pending-current.unknown)),limit:f.value.monthlyLimit},runLimit:f.value.runLimit,currency:f.value.currency};
}
const pagination=(q:URLSearchParams)=>parse(z.coerce.number().int().min(0).max(10000),q.get('offset')??0);
addRoutes([
 {method:'GET',path:'/usage/tasks',handler:async(c,r)=>{const offset=pagination(r.query),month=r.query.get('month')??at(c).slice(0,7);parse(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),month);const rows=(await c.db.prepare(`SELECT run_id,currency,${sum},MIN(created_at) createdAt,MAX(updated_at) updatedAt FROM u_ledger WHERE owner=? AND month=? GROUP BY run_id,currency ORDER BY createdAt DESC,run_id,currency LIMIT 21 OFFSET ?`).bind(c.owner,month,offset).all<any>()).results;
 const items=[];for(const row of rows.slice(0,20)){const message=await c.db.prepare('SELECT state,parent_id,data FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL').bind(c.owner,KIND.workspaceMessage,row.run_id).first<any>();let m:any=null;try{m=message?JSON.parse(message.data):null;}catch{}items.push({...row,title:m?.question??null,state:message?.state??'other',kind:m?.revisionTarget?'revise':message?'generate':'other',thread:message?.parent_id??null});}return{items,nextOffset:rows.length>20?offset+20:null,month};}},
 {method:'GET',path:'/usage/tasks/:id',handler:async(c,r)=>{const offset=pagination(r.query),rows=(await c.db.prepare('SELECT id,run_id,call_key,provider,model,state,reserved,settled,currency,input_tokens,cached_tokens,output_tokens,price_version,created_at,updated_at FROM u_ledger WHERE owner=? AND run_id=? ORDER BY created_at,id LIMIT 21 OFFSET ?').bind(c.owner,r.params.id,offset).all<any>()).results;if(!rows.length&&offset===0)uFail('NOT_FOUND','找不到这项用量记录。');return{items:rows.slice(0,20),nextOffset:rows.length>20?offset+20:null};}},
]);
