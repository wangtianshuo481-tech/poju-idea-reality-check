// Actual invited trial rights and platform funding. Financial authority stays outside account backups/deletion.
import {z} from 'zod';
import {type Ctx,type Plan,setting,at,uid,commit,sha256} from './db';
import {addRoutes,parse} from './api';
import {isOperator} from './reflib';
import {uFail} from '../../unified/errors';
import {budgetConfigSchema,EMPTY_BUDGET,type BudgetConfig} from '../../unified/budget-logic';
import {trialPolicyInput,TRIAL_DEFAULT} from '../../unified/usage-entitlements';

export const PLATFORM='@agent-trial-platform',POLICY='budget.program',GRANT='budget.entitlement',ROUND='budget.round.';
const held="COALESCE(SUM(CASE WHEN state='settled' THEN settled WHEN state IN ('reserved','dispatched','unknown') THEN reserved ELSE 0 END),0)";
const policySchema=trialPolicyInput.extend({sponsor:z.string(),budget:budgetConfigSchema,priceVersion:z.number().int(),publishedAt:z.string()}).strict();
type Policy=z.infer<typeof policySchema>;
type Grant={id:string;rounds:number;moneyLimit:number;currency:'USD';createdAt:string;expiresAt:string;policyVersion:number};
const platform=(c:Ctx)=>({...c,owner:PLATFORM});
export async function trialPolicy(c:Ctx){const r=await setting<Policy|null>(platform(c),POLICY,null);const p=policySchema.safeParse(r.value);return{version:r.version,value:p.success?p.data:null};}
export async function ownBudget(c:Ctx){return setting<BudgetConfig>(c,'budget',EMPTY_BUDGET);}
export async function trialGrant(c:Ctx){return setting<Grant|null>(c,GRANT,null);}
const mustOperate=(c:Ctx)=>{if(!isOperator(c))uFail('FORBIDDEN','只有站点运营者可以管理资金和体验政策。');};
// Durable jobs lack the sign-in email. Bind a server-issued billing attestation to the exact account and operator
// configuration when queuing the job; never accept an email or role from the request or backup.
const operatorProof=async(c:Ctx)=>{const proc=(globalThis as any).process?.env??{};return sha256([c.account,String(c.env.REF_LIBRARY_OPERATORS??proc.REF_LIBRARY_OPERATORS??''),String(c.env.ISLAND_ALLOWED_ACCOUNTS??proc.ISLAND_ALLOWED_ACCOUNTS??'')]);};
export async function billingOperator(c:Ctx){if(c.demo)return false;if(isOperator(c))return true;if(c.accountEmail!==undefined){await c.db.prepare("DELETE FROM u_settings WHERE owner=? AND name='budget.operator'").bind(c.owner).run();return false;}if(!c.requestId.startsWith('job:'))return false;const row=await setting<any>(c,'budget.operator',null);return row.value?.proof===await operatorProof(c);}
async function attestOperator(c:Ctx){if(!c.accountEmail||!isOperator(c))return;const proof=await operatorProof(c),old=await setting<any>(c,'budget.operator',null);if(old.value?.proof===proof)return;await c.db.prepare("INSERT INTO u_settings(owner,name,version,data,updated_at) VALUES(?,'budget.operator',1,?,?) ON CONFLICT(owner,name) DO UPDATE SET version=version+1,data=excluded.data,updated_at=excluded.updated_at").bind(c.owner,JSON.stringify({proof}),at(c)).run();}
const policyGuard=(p:{version:number})=>({sql:"EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=? AND version=? AND json_extract(data,'$.enabled')=1)",vals:[PLATFORM,POLICY,p.version]});
const grantGuard=(c:Ctx,g:{version:number})=>({sql:"EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=? AND version=?)",vals:[c.owner,GRANT,g.version]});
async function spentGrant(c:Ctx,g:Grant){const r=await c.db.prepare(`SELECT ${held} held FROM u_ledger WHERE owner=? AND currency='USD' AND run_id IN (SELECT json_extract(data,'$.runId') FROM u_settings WHERE owner=? AND name LIKE 'budget.round.%' AND json_extract(data,'$.grantId')=?)`).bind(c.owner,c.owner,g.id).first<any>();return Number(r?.held??0);}
export async function poolRoom(c:Ctx,p:Awaited<ReturnType<typeof trialPolicy>>){
 if(!p.value)return{trial:0,platform:0,ready:false};const month=at(c).slice(0,7),cfg=await setting<BudgetConfig>({...c,owner:p.value.sponsor},'budget',EMPTY_BUDGET);
 const all=await c.db.prepare(`SELECT ${held} held FROM u_ledger WHERE currency='USD' AND month=? AND owner NOT LIKE 'demo::%'`).bind(month).first<any>();
 const trial=await c.db.prepare(`SELECT ${held} held FROM u_ledger WHERE currency='USD' AND month=? AND EXISTS(SELECT 1 FROM u_settings r WHERE r.owner=u_ledger.owner AND r.name='budget.round.'||u_ledger.run_id)`).bind(month).first<any>();
 return{trial:Math.max(0,p.value.poolLimit-Number(trial?.held??0)),platform:Math.max(0,(cfg.value.monthlyLimit??0)-Number(all?.held??0)),ready:cfg.version===p.value.priceVersion&&cfg.value.currency==='USD'};
}
async function roundCounts(c:Ctx,g:Grant){const r=await c.db.prepare("SELECT COALESCE(SUM(json_extract(data,'$.state')='consumed'),0) used,COALESCE(SUM(json_extract(data,'$.state')='reserved'),0) pending,COALESCE(SUM(json_extract(data,'$.state')='unknown'),0) unknown,COALESCE(SUM(json_extract(data,'$.state')='released'),0) released FROM u_settings WHERE owner=? AND name LIKE 'budget.round.%' AND json_extract(data,'$.grantId')=?").bind(c.owner,g.id).first<any>();return{used:Number(r?.used??0),pending:Number(r?.pending??0),unknown:Number(r?.unknown??0),released:Number(r?.released??0)};}
/** No currency conversion, no implicit provisioning of a student price table. */
export async function funding(c:Ctx){
 const p=await trialPolicy(c);if(await billingOperator(c)){await attestOperator(c);const b=await ownBudget(c);return{...b,operator:true,budgetOwner:c.owner,program:p,grant:null,grantVersion:0};}
 const g=await trialGrant(c);if(!p.value?.enabled||!g.value)return{version:0,value:EMPTY_BUDGET,operator:false,budgetOwner:PLATFORM,program:p,grant:null,grantVersion:g.version};
 return{version:p.version,value:{...p.value.budget,version:p.version,runLimit:Math.min(p.value.budget.runLimit??0,g.value.moneyLimit),monthlyLimit:g.value.moneyLimit},operator:false,budgetOwner:PLATFORM,program:p,grant:g.value,grantVersion:g.version};
}
/** Conditions are repeated inside the reservation INSERT, so parallel work cannot spend the last room twice. */
export function reservationGuards(c:Ctx,f:Awaited<ReturnType<typeof funding>>,runId:string,amount:number){
 const p=f.program,g=f.grant,month=at(c).slice(0,7);const guards:NonNullable<Plan['guards']>=[];
 if(f.operator){
  guards.push({sql:"EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name='budget' AND version=?)",vals:[c.owner,f.version]});
  if(p.value?.sponsor===c.owner)guards.push({sql:`(SELECT ${held} FROM u_ledger WHERE currency='USD' AND month=? AND owner NOT LIKE 'demo::%')+?<=?`,vals:[month,amount,f.value.monthlyLimit]});
  return guards;
 }
 if(!g||!p.value?.enabled||g.expiresAt<=at(c))uFail('BUDGET_EXCEEDED','体验暂不可用或已到期，已有成果仍保留。');
 guards.push(policyGuard(p),grantGuard(c,{version:f.grantVersion}),{sql:"EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name='budget' AND version=?)",vals:[p.value.sponsor,p.value.priceVersion]},
  {sql:"EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=? AND json_extract(data,'$.grantId')=? AND json_extract(data,'$.state')='reserved')",vals:[c.owner,ROUND+runId,g.id]},
  {sql:`(SELECT ${held} FROM u_ledger WHERE owner=? AND currency='USD' AND run_id IN (SELECT json_extract(data,'$.runId') FROM u_settings WHERE owner=? AND name LIKE 'budget.round.%' AND json_extract(data,'$.grantId')=?))+?<=?`,vals:[c.owner,c.owner,g.id,amount,g.moneyLimit]},
  {sql:`(SELECT ${held} FROM u_ledger WHERE currency='USD' AND month=? AND EXISTS(SELECT 1 FROM u_settings r WHERE r.owner=u_ledger.owner AND r.name='budget.round.'||u_ledger.run_id))+?<=?`,vals:[month,amount,p.value.poolLimit]},
  {sql:`(SELECT ${held} FROM u_ledger WHERE currency='USD' AND month=? AND owner NOT LIKE 'demo::%')+?<=?`,vals:[month,amount,p.value.budget.monthlyLimit]});
 return guards;
}
export async function trialStatus(c:Ctx){
 if(c.demo)return{kind:'demo',allowed:true,reason:'示例空间不产生真实用量。',canClaim:false,grant:null,remaining:0,program:null};
 if(await billingOperator(c))return{kind:'operator',allowed:true,reason:null,canClaim:false,grant:null,remaining:null,program:null};
 const p=await trialPolicy(c),g=await trialGrant(c),room=await poolRoom(c,p);const members=Number((await c.db.prepare("SELECT COUNT(*) n FROM u_settings WHERE name=?").bind(GRANT).first<any>())?.n??0);
 const program=p.value?{rounds:p.value.rounds,days:p.value.days,enabled:p.value.enabled}:null;
 if(!g.value)return{kind:'trial',allowed:false,reason:p.value?.enabled&&room.ready&&room.trial>0&&room.platform>0?'领取体验后即可开始。':'体验尚未开放，可申请继续体验。',canClaim:!!p.value?.enabled&&room.ready&&room.trial>0&&room.platform>0&&members<p.value.members,grant:null,remaining:0,program};
 await reconcileRounds(c);const counts=await roundCounts(c,g.value),money=await spentGrant(c,g.value),remaining=Math.max(0,g.value.rounds-counts.used-counts.pending-counts.unknown);
 const expired=g.value.expiresAt<=at(c),costRemaining=Math.max(0,Math.min(g.value.moneyLimit-money,room.trial,room.platform)),allowed=!!p.value?.enabled&&room.ready&&!expired&&remaining>0&&!counts.unknown&&costRemaining>0;
 return{kind:'trial',allowed,reason:allowed?null:counts.unknown?'上次请求的用量尚未确认，请先查看用量记录。':expired?'体验已到期，已保存成果仍可使用。':!p.value?.enabled||!room.ready||!room.trial||!room.platform?'体验暂时暂停，已保存成果仍可使用。':'体验额度已用完，已保存成果仍可使用。',canClaim:false,grant:g.value,remaining,counts,costHeld:money,costRemaining,program};
}
/** One AI round, including its tool decisions/repairs, is reserved in the same transaction as the job. */
export async function trialAdmission(c:Ctx,runId:string,thread:string,kind:'generate'|'revise'):Promise<Pick<Plan,'guards'|'extra'>>{
 if(c.demo)return{};
 if(isOperator(c)){const proof=await operatorProof(c);return{extra:[(gate,gv)=>c.db.prepare(`INSERT INTO u_settings(owner,name,version,data,updated_at) SELECT ?,'budget.operator',1,?,? WHERE ${gate} ON CONFLICT(owner,name) DO UPDATE SET version=version+1,data=excluded.data,updated_at=excluded.updated_at`).bind(c.owner,JSON.stringify({proof}),at(c),...gv)]};}
 const status=await trialStatus(c);if(!status.allowed)uFail('BUDGET_EXCEEDED',status.reason??'体验额度暂不可用。');
 const p=await trialPolicy(c),g=await trialGrant(c);if(!p.value||!g.value)uFail('BUDGET_EXCEEDED','请先领取体验。');
 const countGuard={sql:"(SELECT COUNT(*) FROM u_settings WHERE owner=? AND name LIKE 'budget.round.%' AND json_extract(data,'$.grantId')=? AND json_extract(data,'$.state') IN ('reserved','consumed','unknown'))<?",vals:[c.owner,g.value.id,g.value.rounds]};
 const data={release:1,grantId:g.value.id,runId,thread,kind,state:'reserved',createdAt:at(c),updatedAt:at(c)};
 return{guards:[policyGuard(p),grantGuard(c,g),countGuard],extra:[(gate,gv)=>c.db.prepare(`INSERT INTO u_settings(owner,name,version,data,updated_at) SELECT ?,?,1,?,? WHERE ${gate}`).bind(c.owner,ROUND+runId,JSON.stringify(data),at(c),...gv)]};
}
/** Terminal round classification never deletes provider money. A known, paid failed round is still used. */
export async function reconcileRound(c:Ctx,runId:string){
 const r=await c.db.prepare('SELECT version,data FROM u_settings WHERE owner=? AND name=?').bind(c.owner,ROUND+runId).first<any>();if(!r)return;
 const d=JSON.parse(r.data);if(d.state==='consumed'||d.state==='released')return;
 const {KIND}=await import('../../unified/domain');const message=await c.db.prepare('SELECT state FROM u_records WHERE owner=? AND kind=? AND id=?').bind(c.owner,KIND.workspaceMessage,runId).first<any>();
 const l=await c.db.prepare("SELECT COUNT(*) n,COALESCE(SUM(state='unknown'),0) unknown,COALESCE(SUM(state IN ('reserved','dispatched')),0) pending,COALESCE(SUM(CASE WHEN state='settled' THEN settled ELSE 0 END),0) spent FROM u_ledger WHERE owner=? AND run_id=?").bind(c.owner,runId).first<any>();
 let state=d.state;if(l?.unknown)state='unknown';else if(l?.pending)state='reserved';else if(message?.state==='queued')return;else state=message?.state==='ready'||Number(l?.spent)>0?'consumed':'released';
 if(state===d.state)return;await c.db.prepare('UPDATE u_settings SET version=version+1,data=?,updated_at=? WHERE owner=? AND name=? AND version=?').bind(JSON.stringify({...d,state,updatedAt:at(c)}),at(c),c.owner,ROUND+runId,r.version).run();
}
async function reconcileRounds(c:Ctx){const rows=await c.db.prepare("SELECT json_extract(data,'$.runId') run FROM u_settings WHERE owner=? AND name LIKE 'budget.round.%' AND json_extract(data,'$.state') IN ('reserved','unknown') LIMIT 100").bind(c.owner).all<any>();for(const r of rows.results)await reconcileRound(c,r.run);}

async function savePolicy(c:Ctx,body:unknown,op:Plan['op']){
 mustOperate(c);const p=parse(z.object({version:z.number().int().nonnegative(),policy:trialPolicyInput}).strict(),body),b=await ownBudget(c),cur=await trialPolicy(c);
 if(cur.version!==p.version)uFail('VERSION_CONFLICT','体验政策已变化，请刷新。');
 if(b.value.currency!=='USD'||!b.value.runLimit||!b.value.monthlyLimit||!b.value.prices.length)uFail('BUDGET_UNCONFIGURED','请先核对运营价格和USD保护上限。');
 const {modelCredential}=await import('../model');if(p.policy.enabled&&!modelCredential(c.env)&&!c.deps?.caller)uFail('PROVIDER_UNAVAILABLE','平台尚未启用 AI 服务，请联系站点管理员。');
 if(p.policy.poolLimit>b.value.monthlyLimit||p.policy.memberLimit>p.policy.poolLimit)uFail('VALIDATION_FAILED','体验资金不能超过平台保护上限。');
 const value:Policy={...p.policy,sponsor:c.owner,budget:b.value,priceVersion:b.version,publishedAt:at(c)};
 const guard=cur.version?{sql:'EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=? AND version=?)',vals:[PLATFORM,POLICY,cur.version]}:{sql:'NOT EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=?)',vals:[PLATFORM,POLICY]};
 const done=await commit(c,{op,guards:[guard,{sql:"EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name='budget' AND version=?)",vals:[c.owner,b.version]}],extra:[(gate,gv)=>c.db.prepare(`INSERT INTO u_settings(owner,name,version,data,updated_at) SELECT ?,?,?,?,? WHERE ${gate} ON CONFLICT(owner,name) DO UPDATE SET version=excluded.version,data=excluded.data,updated_at=excluded.updated_at`).bind(PLATFORM,POLICY,p.version+1,JSON.stringify(value),at(c),...gv)],audit:[{action:'usage.trial_policy',kind:'setting',id:POLICY,meta:{enabled:value.enabled,rounds:value.rounds,poolLimit:value.poolLimit}}]},()=>({version:p.version+1}));return done.replayed?done.response:{version:p.version+1};
}
async function claim(c:Ctx,op:Plan['op']){
 if(c.demo||isOperator(c))uFail('FORBIDDEN','运营者使用已有运营预算；示例空间不能领取真实体验。');
 const p=await trialPolicy(c),existing=await trialGrant(c);if(existing.value) return{claimed:true};
 const room=await poolRoom(c,p);if(!p.value?.enabled||!room.ready||!room.platform||!room.trial)uFail('BUDGET_EXCEEDED','体验尚未开放。');
 const value:Grant={id:uid(),rounds:p.value.rounds,moneyLimit:p.value.memberLimit,currency:'USD',createdAt:at(c),expiresAt:new Date(Date.parse(at(c))+p.value.days*86400000).toISOString(),policyVersion:p.version};
 const done=await commit(c,{op,guards:[policyGuard(p),{sql:"EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name='budget' AND version=?)",vals:[p.value.sponsor,p.value.priceVersion]},{sql:'NOT EXISTS(SELECT 1 FROM u_settings WHERE owner=? AND name=?)',vals:[c.owner,GRANT]},{sql:'(SELECT COUNT(*) FROM u_settings WHERE name=?)<?',vals:[GRANT,p.value.members]}],extra:[(gate,gv)=>c.db.prepare(`INSERT INTO u_settings(owner,name,version,data,updated_at) SELECT ?,?,1,?,? WHERE ${gate}`).bind(c.owner,GRANT,JSON.stringify(value),at(c),...gv)],audit:[{action:'usage.trial_claim',kind:'setting',id:GRANT,meta:{rounds:value.rounds}}]},()=>({claimed:true}));return done.replayed?done.response:{claimed:true};
}
async function overview(c:Ctx){
 await reconcileRounds(c);const {usageSummary}=await import('./usage-summary');const trial=await trialStatus(c),summary=await usageSummary(c);return{...summary,access:trial,canManage:isOperator(c),request:(await setting<any>(c,'budget.request',null)).value};
}
addRoutes([
 {method:'GET',path:'/usage/overview',handler:overview},
 {method:'GET',path:'/usage/program',handler:async c=>{mustOperate(c);const p=await trialPolicy(c);return{version:p.version,policy:p.value?Object.fromEntries(Object.keys(TRIAL_DEFAULT).map(k=>[k,(p.value as any)[k]])):TRIAL_DEFAULT,grants:(await c.db.prepare("SELECT owner,version,data FROM u_settings WHERE name=? ORDER BY updated_at DESC LIMIT 20").bind(GRANT).all<any>()).results.map(r=>({owner:r.owner,version:r.version,...JSON.parse(r.data)})),requests:(await c.db.prepare("SELECT owner,data FROM u_settings WHERE name='budget.request' ORDER BY updated_at DESC LIMIT 20").all<any>()).results.map(r=>({owner:r.owner,...JSON.parse(r.data)}))};}},
 {method:'PUT',path:'/usage/program',idempotency:'required',handler:(c,r)=>savePolicy(c,r.body,r.op!)},
 {method:'POST',path:'/usage/trial',idempotency:'required',handler:(c,r)=>{parse(z.object({}).strict(),r.body);return claim(c,r.op!);}},
 {method:'POST',path:'/usage/request',idempotency:'required',handler:async(c,r)=>{parse(z.object({}).strict(),r.body);if(c.demo)uFail('DEMO_ONLY','示例空间不提交真实体验申请。');const prior=await setting<any>(c,'budget.request',null);const data={requestedAt:prior.value?.requestedAt??at(c),status:'pending'};const done=await commit(c,{op:r.op!,extra:[(gate,gv)=>c.db.prepare(`INSERT OR IGNORE INTO u_settings(owner,name,version,data,updated_at) SELECT ?,'budget.request',1,?,? WHERE ${gate}`).bind(c.owner,JSON.stringify(data),at(c),...gv)]},()=>({requested:true}));return done.replayed?done.response:{requested:true};}},
]);
