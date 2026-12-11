// 提醒 (2026-11-12): off by default; only an explicit subscription creates one. Each reminder has a channel, an IANA time
// zone, a rule (once / daily / weekly), optional quiet hours and an end condition (a date, a number of times, or when the
// step or plan is done). Only the in-site inbox is connected: email and push are refused with a clear message and never
// shown as sent. Saving a time is not a reminder service: a driver tick (registerTick) finds due reminders across owners,
// checks the latest plan and step state first (paused, done, ended or unsubscribed → no notice), claims the delivery with
// INSERT OR IGNORE so two workers never deliver the same time twice, writes the inbox notice and moves to the next time in
// one atomic write. Times missed while the computer was off are not all delivered at once: at most one catch-up goes out
// and the rest are recorded as skipped. Daylight-saving and quiet-hour rules are those of lib/unified/reminder-rules.ts.
import {z} from 'zod';
import type {Database} from '../store';
import {type Ctx,type Env,type Rec,get,need,list,commit,uid,audit,DEMO_PREFIX} from './db';
import {addRoutes,parse} from './api';
import {registerTick} from './jobs';
import {channelStatus,CHANNELS} from './providers';
import {uFail} from '../../unified/errors';
import {KIND,type SelfData} from '../../unified/domain';
import {reminderRuleSchema,quietSchema,isTimeZone,nextRun,localText} from '../../unified/reminder-rules';
import {type ReminderX,type NoticeX,type PlanX,type StepX,catchUp,quietState,untilMs} from '../../unified/guide-logic';
import {reminderIcs} from '../../unified/calendar-ics';
import {translate} from '../../i18n/core';
import {CATALOG} from '../../i18n/catalog';

const s=(n:number)=>z.string().trim().max(n);
const idS=z.string().regex(/^[\w-]{1,100}$/);
const iso=(ms:number)=>new Date(ms).toISOString();
const nowOf=(c:Ctx)=>c.now?c.now():Date.now();
const untilSchema=z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/),z.string().datetime()]).nullable();
const STOP=['step_completed','plan_completed','never'] as const;
/** A late delivery (the computer was off, or quiet hours held it) is labelled with the time it was meant for. */
const LATE_MS=15*60_000;
/** A claim older than this was left by a worker that stopped before writing; another worker may take it over. */
const CLAIM_STALE_MS=2*60_000;

const createSchema=z.object({planId:idS.nullable().default(null),stepId:idS.nullable().default(null),selfId:idS.nullable().default(null),title:s(120).min(1),channel:z.enum(CHANNELS),timezone:s(64).min(1),rule:reminderRuleSchema,
 quiet:quietSchema.default(null),until:untilSchema.default(null),maxCount:z.number().int().min(1).max(1000).nullable().default(null),stopWhen:z.enum(STOP).optional()}).strict();
const patchSchema=z.object({version:z.number().int().positive(),action:z.enum(['pause','resume']).optional(),title:s(120).min(1).optional(),timezone:s(64).min(1).optional(),rule:reminderRuleSchema.optional(),
 quiet:quietSchema.optional(),until:untilSchema.optional(),maxCount:z.number().int().min(1).max(1000).nullable().optional(),stopWhen:z.enum(STOP).optional()}).strict();

function channelGate(ch:typeof CHANNELS[number]){
 if(channelStatus(ch).connected)return;
 uFail('VALIDATION_FAILED',ch==='email'?'邮件提醒还没有接通，没有创建这条提醒。目前只有站内提醒可用。':'推送提醒还没有接通，没有创建这条提醒。目前只有站内提醒可用。',{fields:['channel']});
}
function zoneGate(tz:string){if(!isTimeZone(tz))uFail('VALIDATION_FAILED','不认识这个时区：请用 IANA 时区名，例如 Asia/Tokyo。',{fields:['timezone']});}
async function target(c:Ctx,planId:string|null,stepId:string|null,stopWhen:typeof STOP[number]){
 if(stepId&&!planId)uFail('VALIDATION_FAILED','提醒某一步时，也要指明它属于哪个计划。',{fields:['planId']});
 if(stopWhen==='step_completed'&&!stepId)uFail('VALIDATION_FAILED','“这一步完成后停止”需要先选一个步骤。',{fields:['stopWhen']});
 if(stopWhen==='plan_completed'&&!planId)uFail('VALIDATION_FAILED','“计划完成后停止”需要先选一个计划。',{fields:['stopWhen']});
 let plan:Rec<PlanX>|null=null;
 if(planId){plan=await need<PlanX>(c,KIND.plan,planId,'这个计划');if(plan.data.state==='completed'||plan.data.state==='archived')uFail('STATE_CONFLICT','这个计划已经结束，不需要提醒。');
  if((plan.data as {trial?:boolean}).trial)uFail('VALIDATION_FAILED','试学不设提醒。');}
 if(stepId){const st=await need<StepX>(c,KIND.step,stepId,'这一步');if(st.parentId!==planId)uFail('NOT_FOUND','这一步不存在，或不属于这个计划。');
  if(stopWhen==='step_completed'&&(st.data.state==='completed'||st.data.skipped))uFail('STATE_CONFLICT','这一步已经完成或跳过，不需要提醒。');}
 return plan;
}
const firstRun=(d:Pick<ReminderX,'rule'|'timezone'|'quiet'|'until'>,from:number)=>nextRun(d.rule,d.timezone,from,d.quiet,d.until?Date.parse(d.until):null);

/** The plan a 分身 leads now: the one the person chose if it is still open, otherwise its latest active (or paused)
 *  plan. Plans of a 分身 are the plans of its own matter. */
export async function activePlanOf(c:Ctx,self:Rec<SelfData>):Promise<Rec<PlanX>|null>{
 const open=(p:Rec<PlanX>|null)=>!!p&&(p.data.state==='active'||p.data.state==='paused')&&p.data.caseId===self.data.caseId;
 if(self.data.activePlanId){const p=await get<PlanX>(c,KIND.plan,self.data.activePlanId);if(open(p))return p;}
 const all=(await list<PlanX>(c,KIND.plan,{caseId:self.data.caseId,limit:200})).filter(p=>open(p)).sort((a,b)=>(a.data.state==='active'?0:1)-(b.data.state==='active'?0:1)||b.updatedAt.localeCompare(a.updatedAt));
 return all[0]??null;
}
export async function subscribe(c:Ctx,body:unknown){
 const p=parse(createSchema,body,'提醒的设置不完整：请检查渠道、时间、时区和结束条件。');
 channelGate(p.channel);zoneGate(p.timezone);
 // a 分身's reminder follows whatever plan it leads that day, so it names no plan or step of its own
 let self:Rec<SelfData>|null=null;
 if(p.selfId){if(p.planId||p.stepId)uFail('VALIDATION_FAILED','分身的提醒跟着它当天的计划走，不再单独指定计划或步骤。',{fields:['planId']});
  self=await need<SelfData>(c,KIND.self,p.selfId,'这个分身');if(self.data.state==='archived')uFail('STATE_CONFLICT','这个分身已经归档，不需要提醒。');}
 const stopWhen=self?'never':p.stopWhen??(p.stepId?'step_completed':p.planId?'plan_completed':'never');
 const plan=await target(c,p.planId,p.stepId,stopWhen);
 const until=p.until?untilMs(p.until,p.timezone):null;
 const d:ReminderX={planId:p.planId,stepId:p.stepId,selfId:self?.id??null,title:p.title,channel:'in_app',timezone:p.timezone,rule:p.rule,quiet:p.quiet,until:until!==null?iso(until):null,maxCount:p.maxCount,sent:0,
  state:'active',nextRunAt:null,lastFiredAt:null,stopWhen,endedReason:null,missedSkipped:0,deferred:null,lastResult:null};
 const next=firstRun(d,nowOf(c));
 if(next===null)uFail('VALIDATION_FAILED','按这个规则以后不会再提醒（时间已经过去，或晚于结束日期）。',{fields:['rule','until']});
 d.nextRunAt=iso(next);
 const rid=uid();
 const r=await commit(c,{create:[{kind:KIND.reminder,id:rid,parentId:self?.id??p.planId??'',caseId:self?.data.caseId??plan?.data.caseId??'',state:'active',data:d}],
  audit:[{action:'reminder.subscribe',kind:KIND.reminder,id:rid,meta:{planId:p.planId,stepId:p.stepId,selfId:self?.id??null,channel:'in_app',timezone:p.timezone,rule:p.rule.kind}},...(p.planId?[{action:'reminder.subscribe',kind:KIND.plan,id:p.planId,meta:{rule:p.rule.kind}}]:[]),...(self?[{action:'reminder.subscribe',kind:KIND.self,id:self.id,meta:{rule:p.rule.kind}}]:[])]});
 return{reminder:await view(c,(r as any).created[0])};
}
async function patch(c:Ctx,id:string,body:unknown){
 const p=parse(patchSchema,body,'提醒的修改不完整，没有保存。');
 const r=await need<ReminderX>(c,KIND.reminder,id,'这条提醒');
 if(r.version!==p.version)uFail('VERSION_CONFLICT','这条提醒已经有新的变化，请刷新后再改；你的输入还在。');
 if(r.data.state==='unsubscribed'||r.data.state==='ended')uFail('STATE_CONFLICT','这条提醒已经退订或结束，不能再修改；需要的话请重新订阅。');
 if(p.timezone)zoneGate(p.timezone);
 const tz=p.timezone??r.data.timezone;
 const d:ReminderX={...r.data,...(p.title?{title:p.title}:{}),timezone:tz,...(p.rule?{rule:p.rule}:{}),...(p.quiet!==undefined?{quiet:p.quiet}:{}),...(p.maxCount!==undefined?{maxCount:p.maxCount}:{}),
  ...(p.until!==undefined?{until:p.until?iso(untilMs(p.until,tz)!):null}:{})};
 if(p.stopWhen){await target(c,d.planId,d.stepId,p.stopWhen);d.stopWhen=p.stopWhen;}
 if(p.action==='pause')d.state='paused';
 if(p.action==='resume')d.state='active';
 if(d.state==='paused'){d.nextRunAt=null;d.deferred=null;}
 else{
  // Resuming or editing starts from now: times that passed while paused are not delivered afterwards.
  const next=firstRun(d,nowOf(c));if(next===null)uFail('VALIDATION_FAILED','按这个规则以后不会再提醒（时间已经过去，或晚于结束日期）。',{fields:['rule','until']});
  d.nextRunAt=iso(next);d.deferred=null;
  if(d.maxCount!==null&&d.sent>=d.maxCount)uFail('VALIDATION_FAILED','这条提醒已经达到设定的次数；请调高次数上限。',{fields:['maxCount']});
 }
 const res=await commit(c,{change:[{rec:r,data:d,state:d.state}],audit:[{action:p.action?`reminder.${p.action}`:'reminder.edit',kind:KIND.reminder,id:r.id}]});
 return{reminder:await view(c,(res as any).changed[0])};
}
async function unsubscribe(c:Ctx,id:string){
 const r=await need<ReminderX>(c,KIND.reminder,id,'这条提醒');
 if(r.data.state==='unsubscribed')return{reminder:await view(c,r)};
 const res=await commit(c,{change:[{rec:r,data:{...r.data,state:'unsubscribed',nextRunAt:null,deferred:null,endedReason:'unsubscribed'},state:'unsubscribed'}],audit:[{action:'reminder.unsubscribe',kind:KIND.reminder,id:r.id}]});
 return{reminder:await view(c,(res as any).changed[0])};
}
/** v3 G07 (2026-11-14): each delivery with what is actually known of it, layer by layer — the time it was planned for,
 *  what the check before sending decided (sent, or skipped and why), the in-site notice (this channel uses no outside
 *  service, so there is no provider receipt to show), when the person opened it, and whether the step it pointed at was
 *  done afterwards. A layer that did not happen stays empty; nothing is inferred. */
async function deliveries(c:Ctx,id:string,limit=12){
 const ds=(await c.db.prepare('SELECT fire_at,state,created_at FROM u_deliveries WHERE owner=? AND reminder_id=? ORDER BY fire_at DESC LIMIT ?').bind(c.owner,id,limit).all<{fire_at:string;state:string;created_at:string}>()).results;
 const notes=(await list<NoticeX>(c,KIND.notice,{parentId:id,limit:500})).sort((a,b)=>a.data.firedAt.localeCompare(b.data.firedAt));const used=new Set<string>();
 const out=[];
 for(const x of [...ds].reverse()){
  const n=x.state.startsWith('delivered')?notes.find(m=>!used.has(m.id)&&(m.data.scheduledAt?m.data.scheduledAt===x.fire_at:m.data.firedAt>=x.fire_at))??null:null;if(n)used.add(n.id);
  let acted:string|null=null;
  if(n?.data.stepId){const st=await get<StepX>(c,KIND.step,n.data.stepId);const doneAt=st?.data.completion?.at??null;if(doneAt&&doneAt>=n.data.firedAt)acted=doneAt;}
  out.push({fireAt:x.fire_at,state:x.state,at:x.created_at,layers:{planned:x.fire_at,decided:{state:x.state,at:x.created_at},channel:'in_app',delivered:n?n.data.firedAt:null,opened:n?.data.openedAt??null,acted}});
 }
 return out.reverse();
}
async function view(c:Ctx,r:Rec<ReminderX>){
 const d=r.data;const ch=channelStatus(d.channel);
 return{id:r.id,version:r.version,...d,channelStatus:{connected:ch.connected,label:ch.label},
  nextRunLocal:d.nextRunAt?localText(Date.parse(d.nextRunAt),d.timezone):null,untilLocal:d.until?localText(Date.parse(d.until),d.timezone):null,
  lastFiredLocal:d.lastFiredAt?localText(Date.parse(d.lastFiredAt),d.timezone):null,deliveries:await deliveries(c,r.id),createdAt:r.createdAt,updatedAt:r.updatedAt};
}
/** Reminders of one plan (for the plan page), newest first. */
export {view as reminderView};
export async function remindersFor(c:Ctx,planId:string){
 return Promise.all((await list<ReminderX>(c,KIND.reminder,{parentId:planId,limit:100})).map(r=>view(c,r)));
}

// ——— the tick ——————————————————————————————————————————————————————————————————
async function endReminder(c:Ctx,r:Rec<ReminderX>,reason:string){
 await commit(c,{change:[{rec:r,data:{...r.data,state:'ended',nextRunAt:null,deferred:null,endedReason:reason,lastResult:'ended'},state:'ended'}],audit:[{action:'reminder.end',kind:KIND.reminder,id:r.id,meta:{reason}}]});
 return 1;
}
const record=(c:Ctx,id:string,fires:number[],state:string,nowMs:number)=>fires.slice(-50).map(f=>(g:string,gv:unknown[])=>c.db.prepare(`INSERT OR IGNORE INTO u_deliveries(owner,reminder_id,fire_at,state,created_at) SELECT ?,?,?,?,? WHERE ${g}`).bind(c.owner,id,iso(f),state,iso(nowMs),...gv));
async function claim(c:Ctx,id:string,fireAt:number,nowMs:number){
 const r=await c.db.prepare("INSERT OR IGNORE INTO u_deliveries(owner,reminder_id,fire_at,state,created_at) VALUES(?,?,?,'claimed',?)").bind(c.owner,id,iso(fireAt),iso(nowMs)).run();
 if(r.meta.changes)return true;
 const t=await c.db.prepare("UPDATE u_deliveries SET created_at=? WHERE owner=? AND reminder_id=? AND fire_at=? AND state='claimed' AND created_at<?").bind(iso(nowMs),c.owner,id,iso(fireAt),iso(nowMs-CLAIM_STALE_MS)).run();
 return !!t.meta.changes;
}
/** One due reminder. Returns 1 when something was decided (delivered, skipped, held or ended), 0 when not due or when
 *  another worker has it. */
export async function fireOne(c:Ctx,id:string,nowMs:number):Promise<number>{
 const r=await get<ReminderX>(c,KIND.reminder,id);if(!r||r.data.state!=='active'||!r.data.nextRunAt)return 0;
 const d=r.data;const due=Date.parse(r.data.nextRunAt);if(due>nowMs)return 0;
 // 1 the latest state of what it reminds about
 let plan:Rec<PlanX>|null=null,step:Rec<StepX>|null=null,self:Rec<SelfData>|null=null;
 if(d.selfId){
  // a 分身's reminder: the plan it leads now (none is fine: the notice says to give it a task)
  self=await get<SelfData>(c,KIND.self,d.selfId);
  if(!self)return endReminder(c,r,'self_missing');
  if(self.data.state==='archived')return endReminder(c,r,'self_archived');
  plan=await activePlanOf(c,self);
 }
 else if(d.planId){plan=await get<PlanX>(c,KIND.plan,d.planId);
  if(!plan)return endReminder(c,r,'plan_missing');
  if(plan.data.state==='completed')return endReminder(c,r,'plan_completed');
  if(plan.data.state==='archived')return endReminder(c,r,'plan_ended');}
 if(d.stepId){step=await get<StepX>(c,KIND.step,d.stepId);
  if(!step)return endReminder(c,r,'step_missing');
  if(d.stopWhen==='step_completed'&&(step.data.state==='completed'||step.data.skipped))return endReminder(c,r,'step_completed');}
 if(d.maxCount!==null&&d.sent>=d.maxCount)return endReminder(c,r,'max_count');
 // 2 which time is delivered now
 const until=d.until?Date.parse(d.until):null;
 let fireAt:number,skipped:number[],missed:number,next:number|null;
 if(d.deferred){fireAt=Date.parse(d.deferred.fireAt);skipped=[];missed=d.deferred.missed;next=nextRun(d.rule,d.timezone,Math.max(nowMs,fireAt),d.quiet,until);}
 else{const cu=catchUp(d.rule,d.timezone,due,nowMs,d.quiet,until);fireAt=cu.deliver??due;skipped=cu.skipped;missed=cu.skipped.length;next=cu.next;}
 // 3 a paused plan (or paused 分身): these times pass without a notice; reminders continue after it resumes
 if(plan?.data.state==='paused'||self?.data.state==='paused'){
  await commit(c,{change:[{rec:r,data:{...d,nextRunAt:next===null?null:iso(next),state:next===null?'ended':'active',endedReason:next===null?'no_more_times':null,deferred:null,lastResult:'skipped_plan_paused'},state:next===null?'ended':'active'}],
   extra:record(c,r.id,[...skipped,fireAt],'skipped_plan_paused',nowMs),audit:[{action:'reminder.skip',kind:KIND.reminder,id:r.id,meta:{reason:'plan_paused',times:skipped.length+1}}]});
  return 1;
 }
 // 4 quiet hours now (only a late catch-up can land in them): hold it until they end
 const q=quietState(nowMs,d.timezone,d.quiet);
 if(q.quiet&&q.endsAt!==null){
  await commit(c,{change:[{rec:r,data:{...d,nextRunAt:iso(q.endsAt),deferred:{fireAt:iso(fireAt),missed},missedSkipped:(d.missedSkipped??0)+(d.deferred?0:skipped.length),lastResult:'held_quiet_hours'}}],
   extra:record(c,r.id,skipped,'skipped_missed',nowMs),audit:[{action:'reminder.hold',kind:KIND.reminder,id:r.id,meta:{until:iso(q.endsAt),missed}}]});
  return 1;
 }
 // 5 claim this time; a second worker gets nothing here
 if(!await claim(c,r.id,fireAt,nowMs))return 0;
 const sent=d.sent+1;
 const ended=next===null?'no_more_times':d.maxCount!==null&&sent>=d.maxCount?'max_count':null;
 const cur=step??(plan?.data.currentStepId?await get<StepX>(c,KIND.step,plan.data.currentStepId):null);
 const body=self?(plan&&cur?`分身「${self.data.name}」今天的一步（计划「${plan.data.title}」）：${cur.data.instruction}`:plan?`分身「${self.data.name}」的计划「${plan.data.title}」步骤都已处理，可以去结束它，或安排下一项任务。`:`分身「${self.data.name}」现在没有进行中的计划：去给它安排一项任务。`)
  :plan&&cur?`计划「${plan.data.title}」现在要做的一步：${cur.data.instruction}`:plan?`计划「${plan.data.title}」的步骤都已处理，可以去结束这个计划。`:'这是你订阅的站内提醒。';
 const late=nowMs-fireAt>LATE_MS||missed>0?{scheduledAt:iso(fireAt),timezone:d.timezone,missed}:null;
 const link=self?(plan?`#/act/${plan.id}`:`#/selves/${self.id}`):d.planId?`#/act/${d.planId}`:null;
 const notice:NoticeX={reminderId:r.id,title:d.title,body,link,firedAt:iso(nowMs),readAt:null,planId:plan?.id??d.planId,stepId:cur?.id??null,late,channel:'in_app',scheduledAt:iso(fireAt),openedAt:null};
 try{
  await commit(c,{change:[{rec:r,data:{...d,sent,lastFiredAt:iso(fireAt),nextRunAt:ended?null:iso(next!),state:ended?'ended':'active',endedReason:ended,deferred:null,
    missedSkipped:(d.missedSkipped??0)+(d.deferred?0:skipped.length),lastResult:late?'delivered_late':'delivered'},state:ended?'ended':'active'}],
   create:[{kind:KIND.notice,parentId:r.id,caseId:r.caseId,state:'unread',data:notice}],
   extra:[(g,gv)=>c.db.prepare(`UPDATE u_deliveries SET state='delivered' WHERE owner=? AND reminder_id=? AND fire_at=? AND ${g}`).bind(c.owner,r.id,iso(fireAt),...gv),...record(c,r.id,skipped,'skipped_missed',nowMs)],
   audit:[{action:'reminder.fire',kind:KIND.reminder,id:r.id,meta:{fireAt:iso(fireAt),missed,late:!!late,ended}}]});
 }catch(e){
  // Nothing was written (the person paused or edited it at this moment): free the claim so the next tick decides again.
  await c.db.prepare("DELETE FROM u_deliveries WHERE owner=? AND reminder_id=? AND fire_at=? AND state='claimed'").bind(c.owner,r.id,iso(fireAt)).run();
  throw e;
 }
 return 1;
}
/** Every driver tick: due reminders of every owner (each in its own owner context). Idempotent across workers. */
export async function reminderTick(db:Database,env:Env,nowMs:number,deps?:Ctx['deps']){
 const rows=(await db.prepare("SELECT owner,id FROM u_records WHERE kind=? AND state='active' AND deleted_at IS NULL AND json_extract(data,'$.nextRunAt')<=? ORDER BY json_extract(data,'$.nextRunAt') LIMIT 200").bind(KIND.reminder,iso(nowMs)).all<{owner:string;id:string}>()).results;
 let n=0;
 for(const row of rows){
  const demo=row.owner.startsWith(DEMO_PREFIX);
  const c:Ctx={db,owner:row.owner,account:demo?row.owner.slice(DEMO_PREFIX.length):row.owner,demo,lang:'zh',env,requestId:'tick:reminders',now:()=>nowMs,deps};
  // One reminder's failure (e.g. edited at this moment) does not stop the others; it is decided again next tick.
  try{n+=await fireOne(c,row.id,nowMs);}
  catch(e){try{await audit(c,'reminder.error','reminder',row.id,{error:String((e as any)?.code??'internal')});}catch{}}
 }
 return n;
}
registerTick('reminders',reminderTick);

/** 续十: one reminder as a calendar file (.ics) the person imports into their own phone or computer calendar. The event
 *  only says which 分身 or plan to open; the step itself is read on the site, because a calendar file cannot change
 *  after it is imported. Nothing is sent anywhere: the file is returned to the page, which saves it. */
const LOOPBACK=/^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/;
async function calendar(c:Ctx,id:string,headers:Headers){
 const rec=await need<ReminderX>(c,KIND.reminder,id,'这条提醒');const d=rec.data;
 if(d.state!=='active')uFail('STATE_CONFLICT',d.state==='paused'?'这条提醒暂停了：先恢复，再加到日历。':'这条提醒已经结束，不能再加到日历。');
 // the regular schedule from now, not nextRunAt (which may hold a one-off catch-up or quiet-hours shift)
 const now=nowOf(c);const start=firstRun(d,now);
 if(start===null||!Number.isFinite(start))uFail('STATE_CONFLICT','这条提醒没有以后的时间了。');
 const T=(m:string,v?:Record<string,string|number>)=>translate(CATALOG,c.lang,m,v);
 const self=d.selfId?await get<SelfData>(c,KIND.self,d.selfId):null;
 const host=headers.get('host')??'';const origin=LOOPBACK.test(host)?'http://'+host:null;
 const link=self?'#/selves/'+self.id:d.planId?'#/act/'+d.planId:'#/inbox';const url=origin?origin+'/selves'+link:null;// 分身指导 has its own address (2026-11-13)
 const summary=self?T('分身「{name}」：今天的一步',{name:self.data.name}):d.title;
 const description=[self?T('分身「{name}」每天提醒你今天的一步。具体是哪一步，以个人行动指导页面上的为准。',{name:self.data.name}):T('个人行动指导的提醒：{title}',{title:d.title}),
  url?T('打开：{url}',{url}):T('在个人行动指导里打开：{path}',{path:'/selves'+link}),
  T('这个日历事件只在你的设备上提醒，不会把内容发到任何外部服务。个人行动指导里的提醒改了以后，要重新导出一次。')].join('\n');
 const remaining=d.maxCount?Math.max(1,d.maxCount-(d.sent??0)):null;
 const text=reminderIcs({id:rec.id,rule:d.rule,timezone:d.timezone,startMs:start!,until:d.until,remaining,quiet:d.quiet??null,sequence:rec.version},{summary,description,url,stampMs:now,lang:c.lang});
 const safe=summary.replace(/[\\/:*?"<>|\r\n]+/g,' ').trim().slice(0,60)||'reminder';
 return{filename:safe+'.ics',mime:'text/calendar',text,firstAt:iso(start),firstLocal:localText(start,d.timezone),timezone:d.timezone};
}

addRoutes([
 {method:'GET',path:'/reminders',handler:async(c,r)=>{const planId=r.query.get('planId');
  const rows=planId?await list<ReminderX>(c,KIND.reminder,{parentId:planId,limit:200}):await list<ReminderX>(c,KIND.reminder,{limit:500});
  return{reminders:await Promise.all(rows.map(x=>view(c,x))),channels:CHANNELS.map(ch=>({channel:ch,...channelStatus(ch)})),defaultOff:true};}},
 {method:'POST',path:'/reminders',handler:(c,r)=>subscribe(c,r.body)},
 {method:'PATCH',path:'/reminders/:id',handler:(c,r)=>patch(c,r.params.id,r.body)},
 {method:'DELETE',path:'/reminders/:id',handler:(c,r)=>unsubscribe(c,r.params.id)},
 {method:'GET',path:'/reminders/:id/calendar',handler:(c,r)=>calendar(c,r.params.id,r.headers)},
]);
