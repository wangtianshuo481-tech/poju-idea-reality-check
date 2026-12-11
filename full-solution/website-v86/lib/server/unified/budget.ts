// Money ledger (2026-11-12): reserve → dispatch → settle / release / unknown. The reservation is one conditional INSERT,
// so concurrent workers can never both read the same remaining budget and overspend: SQLite runs writes one at a time
// and the sum is checked inside the same statement. A call whose outcome is unknown keeps its full reservation (it may
// have been billed). Cancelling stops new reservations; it never removes a call that was sent.
import {type Ctx,at,uid,setting,putSetting} from './db';
import {uFail} from '../../unified/errors';
import {z} from 'zod';
import {funding,reservationGuards,reconcileRound} from './usage-entitlements';
import {isOperator} from './reflib';
import {type BudgetConfig,EMPTY_BUDGET,budgetConfigSchema,priceSchema,priceFor,maxCost,actualCost,canReserve} from '../../unified/budget-logic';

export const BUDGET_SETTING='budget';
const PRICE_PREFIX='budget.price.';
const priceSnapshotSchema=z.object({release:z.literal(1),ledgerId:z.string(),callKey:z.string(),priceVersion:z.number().int().nonnegative(),requestedModel:z.string(),currency:z.string(),price:priceSchema}).strict();
export async function budgetConfig(c:Ctx){return funding(c);}
export async function saveBudget(c:Ctx,expected:number,value:unknown){
 if(!isOperator(c))uFail('FORBIDDEN','只有站点运营者可以管理资金和体验政策。');
 const p=budgetConfigSchema.safeParse(value);if(!p.success)uFail('VALIDATION_FAILED','价格表或上限的格式不对，没有保存。',{issues:p.error.issues.slice(0,5).map(i=>i.path.join('.'))});
 if(p.data.currency!=='USD')uFail('VALIDATION_FAILED','当前模型费用只使用USD，不进行跨币种合并。');
 const cur=await budgetConfig(c);if(cur.version!==expected)uFail('VERSION_CONFLICT','设置已经被改过，请刷新后再改。');
 return putSetting(c,BUDGET_SETTING,expected,{...p.data,version:expected+1,updatedAt:at(c)});
}
/** Held money: reservations still open (reserved / dispatched / unknown) at their reserved amount, settled at actual. */
const HELD="COALESCE(SUM(CASE WHEN state IN ('reserved','dispatched','unknown') THEN reserved WHEN state='settled' THEN settled ELSE 0 END),0)";
export async function held(c:Ctx,runId:string,currency='USD'){
 const month=at(c).slice(0,7);
 const r=await c.db.prepare(`SELECT (SELECT ${HELD} FROM u_ledger WHERE owner=? AND run_id=? AND currency=?) run,(SELECT ${HELD} FROM u_ledger WHERE owner=? AND month=? AND currency=?) month`).bind(c.owner,runId,currency,c.owner,month,currency).first<{run:number;month:number}>();
 return{run:Number(r?.run??0),month:Number(r?.month??0)};
}
export type Reservation={id:string;callKey:string;amount:number;model:string;priceVersion:number;currency:string};
/** Reserve the largest possible cost of one call. Throws BUDGET_* without sending anything. A call key that was already
 *  used is refused: the earlier call may have been sent, so it is never re-sent silently. */
export async function reserve(c:Ctx,a:{runId:string;jobId:string;callKey:string;provider:string;model:string;maxInput:number;maxOutput:number;searches?:number;audioSeconds?:number;cap?:number|null}):Promise<Reservation>{
 // The run's own amount (when it has one) is checked here as well as the deployer's limits, so no call — a repair, an
 // understand call — can pass it, whatever the stage admitted (2026-11-15).
 const f=await funding(c),base=f.value;const cfg=a.cap!=null&&base.runLimit!==null?{...base,runLimit:Math.min(base.runLimit,a.cap)}:base;const p=priceFor(cfg,a.model);
 const amount=p?maxCost(p,a.maxInput,a.maxOutput,a.searches??0,a.audioSeconds??0):0;
 const refused=canReserve(cfg,a.model,amount,await held(c,a.runId,cfg.currency),a.searches??0,a.audioSeconds??0);if(refused)uFail(refused.code,refused.message);
 const unconfirmed=async()=>!!await c.db.prepare("SELECT 1 x FROM u_ledger WHERE owner=? AND run_id=? AND state='unknown'").bind(c.owner,a.runId).first();
 if(await unconfirmed())uFail('STATE_CONFLICT','AI 请求结果尚未确认，没有自动重发。请先查看用量记录。',{unknown:true,retry:false});
 const guards=reservationGuards(c,f,a.runId,amount);
 const dup=await c.db.prepare('SELECT state FROM u_ledger WHERE owner=? AND call_key=?').bind(c.owner,a.callKey).first<{state:string}>();
 if(dup)uFail('STATE_CONFLICT','这次调用之前已经登记过，可能已经发出；为免重复收费，没有再次发送。',{ledgerState:dup.state});
 const id=uid(),stamp=at(c),month=stamp.slice(0,7);
 const condition=[{sql:`(SELECT ${HELD} FROM u_ledger WHERE owner=? AND run_id=? AND currency=?)+?<=?`,vals:[c.owner,a.runId,cfg.currency,amount,cfg.runLimit]},
 {sql:`(SELECT ${HELD} FROM u_ledger WHERE owner=? AND month=? AND currency=?)+?<=?`,vals:[c.owner,month,cfg.currency,amount,cfg.monthlyLimit]},
 {sql:"NOT EXISTS(SELECT 1 FROM u_ledger WHERE owner=? AND run_id=? AND state='unknown')",vals:[c.owner,a.runId]},
 {sql:"NOT EXISTS(SELECT 1 FROM u_jobs WHERE owner=? AND id=? AND cancel_requested=1)",vals:[c.owner,a.jobId]},...guards];
 const statement=c.db.prepare(`INSERT INTO u_ledger(id,owner,run_id,job_id,call_key,provider,model,state,reserved,settled,currency,input_tokens,cached_tokens,output_tokens,searches,price_version,month,created_at,updated_at)
 SELECT ?,?,?,?,?,?,?,'reserved',?,NULL,?,NULL,NULL,NULL,0,?,?,?,? WHERE ${condition.map(g=>'('+g.sql+')').join(' AND ')}`)
 .bind(id,c.owner,a.runId,a.jobId,a.callKey,a.provider,a.model,amount,cfg.currency,cfg.version,month,stamp,stamp,...condition.flatMap(g=>g.vals));
 // Immutable financial metadata, using the existing key/value table. Both rows commit before any provider request.
 const frozen=JSON.stringify({release:1,ledgerId:id,callKey:a.callKey,priceVersion:cfg.version,requestedModel:a.model,currency:cfg.currency,price:p});
 const snapshot=c.db.prepare("INSERT INTO u_settings(owner,name,version,data,updated_at) SELECT ?,?,1,?,? WHERE EXISTS(SELECT 1 FROM u_ledger WHERE owner=? AND id=? AND call_key=? AND state='reserved')").bind(c.owner,PRICE_PREFIX+id,frozen,stamp,c.owner,id,a.callKey);
 const result=await c.db.batch([statement,snapshot]);
 if(!result[0].meta.changes){if(await unconfirmed())uFail('STATE_CONFLICT','AI 请求结果尚未确认，没有自动重发。请先查看用量记录。',{unknown:true,retry:false});uFail('BUDGET_EXCEEDED','额度、资金或执行状态已变化，没有发起这次调用。');}
 if(result[1].meta.changes!==1)uFail('STATE_CONFLICT','价格快照未保存，没有发起这次调用。');
 return{id,callKey:a.callKey,amount,model:a.model,priceVersion:cfg.version,currency:cfg.currency};
}
export async function dispatched(c:Ctx,r:Reservation,guards:{sql:string;vals:unknown[]}[]=[]){
 const f=await funding(c);let permitted=true;
 if(!f.operator)permitted=!!f.grant&&f.grant.expiresAt>at(c)&&!!f.program.value?.enabled&&f.program.version===r.priceVersion;
 // One JSON binding keeps arbitrary bounded source pins within D1's 100-parameter limit.
 const values:unknown[]=[];
 let cursor=0;const exact=guards.map(g=>{let local=0;return '('+g.sql.replace(/\?/g,()=>{values[cursor]=g.vals[local++];return "json_extract((SELECT value FROM dispatch_context),'$["+(cursor++)+"]')";})+')';});
 const result=permitted?await c.db.prepare("WITH dispatch_context(value) AS (SELECT ?) UPDATE u_ledger SET state='dispatched',updated_at=? WHERE owner=? AND id=? AND state='reserved' AND NOT EXISTS(SELECT 1 FROM u_jobs j WHERE j.owner=u_ledger.owner AND j.id=u_ledger.job_id AND j.cancel_requested=1)"+(exact.length?' AND '+exact.join(' AND '):'')).bind(JSON.stringify(values),at(c),c.owner,r.id).run():null;
 if(!result?.meta.changes){await release(c,r);uFail('STATE_CONFLICT','执行条件已变化，这次调用没有发出。',{notSent:true,retry:false});}
}
/** Settle once using this call's database-frozen rates. Never reconstruct old prices from current settings. */
export async function settle(c:Ctx,r:Reservation,u:{input:number;cached:number;output:number;searches:number;audioSeconds?:number;model?:string}){
 const row=await c.db.prepare('SELECT state,settled,model,currency,price_version,run_id FROM u_ledger WHERE owner=? AND id=? AND call_key=?').bind(c.owner,r.id,r.callKey).first<{state:string;settled:number|null;model:string;currency:string;price_version:number;run_id:string}>();
 if(row?.state==='settled'&&row.settled!==null)return row.settled;
 const raw=await c.db.prepare('SELECT version,data FROM u_settings WHERE owner=? AND name=?').bind(c.owner,PRICE_PREFIX+r.id).first<{version:number;data:string}>();
 let decoded:unknown;try{decoded=raw?JSON.parse(raw.data):null;}catch{decoded=null;}const parsed=priceSnapshotSchema.safeParse(decoded);
 if(!row||!['reserved','dispatched','unknown'].includes(row.state)||raw?.version!==1||!parsed.success||parsed.data.ledgerId!==r.id||parsed.data.callKey!==r.callKey||parsed.data.priceVersion!==row.price_version||parsed.data.requestedModel!==row.model||!(row.model===parsed.data.price.model||row.model.startsWith(parsed.data.price.model+'-'))||parsed.data.currency!==row.currency||parsed.data.price.currency!==row.currency){await unknown(c,r);uFail('STATE_CONFLICT','AI 请求结果尚未确认，没有自动重发。请先查看用量记录。',{unknown:true,retry:false});}
 const cost=actualCost(parsed.data.price,u);
 const result=await c.db.prepare("UPDATE u_ledger SET state='settled',settled=?,input_tokens=?,cached_tokens=?,output_tokens=?,searches=?,updated_at=? WHERE owner=? AND id=? AND call_key=? AND state IN ('reserved','dispatched','unknown')").bind(cost,u.input,u.cached,u.output,u.searches,at(c),c.owner,r.id,r.callKey).run();
 if(result.meta.changes){await reconcileRound(c,row.run_id);return cost;}
 const done=await c.db.prepare("SELECT settled FROM u_ledger WHERE owner=? AND id=? AND call_key=? AND state='settled'").bind(c.owner,r.id,r.callKey).first<{settled:number}>();if(done)return done.settled;
 uFail('STATE_CONFLICT','AI 请求结果尚未确认，没有自动重发。请先查看用量记录。',{unknown:true,retry:false});
}
/** Not processed at all (refused before the network, or turned away by the provider before any work: auth, rate
 *  limit): the reservation is released, also after it was marked dispatched. */
export async function release(c:Ctx,r:Reservation){await c.db.prepare("UPDATE u_ledger SET state='released',settled=0,updated_at=? WHERE owner=? AND id=? AND state IN ('reserved','dispatched')").bind(at(c),c.owner,r.id).run();}
/** Sent, outcome unknown (timeout, dropped connection, missing usage): stays held at the reserved amount. */
export async function unknown(c:Ctx,r:Reservation){await c.db.prepare("UPDATE u_ledger SET state='unknown',updated_at=? WHERE owner=? AND id=? AND state IN ('reserved','dispatched')").bind(at(c),c.owner,r.id).run();}

export async function runSpend(c:Ctx,runId:string){
 const r=await c.db.prepare(`SELECT COUNT(*) calls,COALESCE(SUM(state='settled'),0) settled,COALESCE(SUM(state='unknown'),0) unknown,COALESCE(SUM(state IN ('reserved','dispatched')),0) open,COALESCE(SUM(CASE WHEN state='settled' THEN settled ELSE 0 END),0) spent,${HELD} held,COALESCE(SUM(input_tokens),0) input,COALESCE(SUM(output_tokens),0) output,COALESCE(SUM(searches),0) searches FROM u_ledger WHERE owner=? AND run_id=?`).bind(c.owner,runId).first<any>();
 const {value:cfg}=await budgetConfig(c);
 return{calls:Number(r?.calls??0),settled:Number(r?.settled??0),unknown:Number(r?.unknown??0),open:Number(r?.open??0),spent:Number(r?.spent??0),held:Number(r?.held??0),inputTokens:Number(r?.input??0),outputTokens:Number(r?.output??0),searches:Number(r?.searches??0),currency:cfg.currency,runLimit:cfg.runLimit};
}
export async function monthSpend(c:Ctx){
 const month=at(c).slice(0,7);const r=await c.db.prepare(`SELECT COUNT(*) calls,${HELD} held,COALESCE(SUM(CASE WHEN state='settled' THEN settled ELSE 0 END),0) spent,COALESCE(SUM(state='unknown'),0) unknown FROM u_ledger WHERE owner=? AND month=?`).bind(c.owner,month).first<any>();
 const {value:cfg,version}=await budgetConfig(c);
 return{month,calls:Number(r?.calls??0),held:Number(r?.held??0),spent:Number(r?.spent??0),unknown:Number(r?.unknown??0),config:cfg,version};
}
export async function ledgerRows(c:Ctx,runId?:string,limit=100){
 const r=await c.db.prepare(`SELECT id,run_id,call_key,provider,model,state,reserved,settled,currency,input_tokens,cached_tokens,output_tokens,searches,price_version,created_at,updated_at,(SELECT data FROM u_settings s WHERE s.owner=u_ledger.owner AND s.name='budget.price.'||u_ledger.id) price_snapshot FROM u_ledger WHERE owner=?${runId?' AND run_id=?':''} ORDER BY created_at DESC LIMIT ?`).bind(...(runId?[c.owner,runId,limit]:[c.owner,limit])).all<any>();
 return r.results;
}
