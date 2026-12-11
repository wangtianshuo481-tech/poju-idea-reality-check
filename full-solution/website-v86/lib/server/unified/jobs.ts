// Persistent job queue (2026-11-12). A web request only creates a job and returns its id; workers run it in bounded
// slices. Claiming is one atomic UPDATE (a job is queued and due, or its lease expired); the claimant holds a lease and
// renews it with heartbeats; a crashed worker's job is taken over when the lease runs out and continues from the last
// checkpoint. Each slice records an attempt. Recoverable failures back off exponentially, at most 3 times; auth,
// permission, schema and budget failures are not retried. Cancelling stops new work at the next check; it does not undo
// a call already sent. Drivers: worker/index.ts `scheduled` (platform cron) and scripts/job-ticker.mjs (local).
import type {Database,Statement} from '../store';
import {type Ctx,type Env,DEMO_PREFIX,uid} from './db';
import {UnifiedError} from '../../unified/errors';
import type {Lang} from '../../i18n/core';

export type JobRow={id:string;owner:string;kind:string;target_id:string;state:'queued'|'running'|'succeeded'|'failed'|'cancelled';run_after:string;lease_token:string|null;lease_expires_at:string|null;heartbeat_at:string|null;attempts:number;cancel_requested:number;slices:number;max_attempts:number;idempotency_key:string;checkpoint:string;error_class:string|null;error_message:string|null;lang:string;demo:number;created_at:string;updated_at:string};
export type SliceTools={
 /** Renew the lease. False means another worker took the job over: stop and write nothing more. */
 heartbeat():Promise<boolean>;
 cancelled():Promise<boolean>;
 checkpoint:any;slice:number;attemptId:string;
};
export type SliceResult={done:true;outcome?:'succeeded'|'cancelled'}|{done:false;checkpoint:unknown;delayMs?:number};
export type JobHandler={
 slice(c:Ctx,job:JobRow,t:SliceTools):Promise<SliceResult>;
 /** Called once when the job ends as failed, so the target record can show why. */
 failed?(c:Ctx,job:JobRow,error:{class:string;message:string}):Promise<void>;
};
const HANDLERS=new Map<string,JobHandler>();
export function registerJob(kind:string,h:JobHandler){HANDLERS.set(kind,h);}
/** A longer lease for a kind whose one slice may wait on a slow paid call and its repair (2026-11-16 review): taken
 *  over only when that much time has passed, so a paid result is not thrown away by a second worker. */
const LEASES=new Map<string,number>();
export function setLease(kind:string,ms:number){LEASES.set(kind,ms);}
/** Work that runs on every driver tick before queued jobs (e.g. reminders that are due). Must be idempotent: several
 *  workers may tick at once. */
const TICKS=new Map<string,(db:Database,env:Env,nowMs:number,deps?:Ctx['deps'])=>Promise<number>>();
export function registerTick(name:string,fn:(db:Database,env:Env,nowMs:number,deps?:Ctx['deps'])=>Promise<number>){TICKS.set(name,fn);}
export const LEASE_MS=120_000;
const iso=(ms:number)=>new Date(ms).toISOString();

/** Statement that enqueues a job inside a commit(); the unique idempotency key makes a repeat a no-op. */
export function enqueueStmt(c:Ctx,j:{id?:string;kind:string;targetId:string;idempotencyKey:string;checkpoint?:unknown;runAfterMs?:number}){
 const id=j.id??uid(),stamp=iso(c.now?c.now():Date.now());
 return{id,stmt:(gate:string,gv:unknown[])=>c.db.prepare(`INSERT INTO u_jobs(id,owner,kind,target_id,state,run_after,attempts,cancel_requested,slices,max_attempts,idempotency_key,checkpoint,lang,demo,created_at,updated_at) SELECT ?,?,?,?,'queued',?,0,0,0,3,?,?,?,?,?,? WHERE ${gate} ON CONFLICT(owner,idempotency_key) DO NOTHING`)
  .bind(id,c.owner,j.kind,j.targetId,j.runAfterMs?iso(j.runAfterMs):stamp,j.idempotencyKey,JSON.stringify(j.checkpoint??{}),c.lang,c.demo?1:0,stamp,stamp,...gv)};
}
export async function jobFor(c:Ctx,id:string){return c.db.prepare('SELECT * FROM u_jobs WHERE owner=? AND id=?').bind(c.owner,id).first<JobRow>();}
export async function jobsOfTarget(c:Ctx,targetId:string){return (await c.db.prepare('SELECT * FROM u_jobs WHERE owner=? AND target_id=? ORDER BY created_at DESC').bind(c.owner,targetId).all<JobRow>()).results;}
export async function attemptsOf(c:Ctx,jobId:string){return (await c.db.prepare('SELECT id,worker_id,slice,started_at,ended_at,outcome,error_class FROM u_job_attempts WHERE owner=? AND job_id=? ORDER BY started_at').bind(c.owner,jobId).all<any>()).results;}
/** Stop new work. A queued job ends at once; a running one stops at its next check. Idempotent. */
export async function requestCancel(c:Ctx,jobId:string){
 const stamp=iso(c.now?c.now():Date.now());
 await c.db.prepare("UPDATE u_jobs SET cancel_requested=1,state=CASE WHEN state='queued' THEN 'cancelled' ELSE state END,updated_at=? WHERE owner=? AND id=? AND state IN ('queued','running')").bind(stamp,c.owner,jobId).run();
 return jobFor(c,jobId);
}

/** Claim one due job, or take over one whose lease expired. Atomic: two workers never get the same job. */
export async function claim(db:Database,workerId:string,nowMs:number,kinds?:string[],scope?:{owner?:string;targetId?:string}):Promise<JobRow|null>{
 const token=workerId+':'+uid(),now=iso(nowMs),until=iso(nowMs+LEASE_MS);
 const due=`((state='queued' AND run_after<=?) OR (state='running' AND lease_expires_at<?))${kinds?` AND kind IN (${kinds.map(()=>'?').join(',')})`:''}${scope?.owner!==undefined?' AND owner=?':''}${scope?.targetId!==undefined?' AND target_id=?':''}`;
 const scopeValues=[...(scope?.owner!==undefined?[scope.owner]:[]),...(scope?.targetId!==undefined?[scope.targetId]:[])];
 const r=await db.prepare(`UPDATE u_jobs SET state='running',lease_token=?,lease_expires_at=?,heartbeat_at=?,attempts=attempts+1,updated_at=? WHERE id=(SELECT id FROM u_jobs WHERE ${due} ORDER BY run_after,created_at LIMIT 1) AND ${due}`)
  .bind(token,until,now,now,now,now,...(kinds??[]),...scopeValues,now,now,...(kinds??[]),...scopeValues).run();
 if(!r.meta.changes)return null;
 return db.prepare('SELECT * FROM u_jobs WHERE lease_token=?').bind(token).first<JobRow>();
}
function classify(e:unknown):{class:string;message:string;retry:boolean}{
 if(e instanceof UnifiedError){const retry=e.detail?.retry===true||e.code==='RATE_LIMITED';return{class:e.code,message:e.message,retry};}
 const m=String((e as any)?.message??e);
 if(/timeout|aborted/i.test(m))return{class:'timeout',message:'处理超时。',retry:true};
 // Only a busy or locked database is worth another try. Any other database error (a limit, a constraint) happens again
 // the same way, and a retry would re-send the paid calls of the slice first (2026-11-15).
 // Cloudflare lists these D1 errors as transient and worth retrying (second review, 2026-11-15).
 if(/SQLITE_BUSY|database is locked|Network connection lost|overloaded|transient issue|reset because its code was updated|storage caused object to be reset|Internal error in D1/i.test(m))return{class:'storage',message:'存储暂时繁忙。',retry:true};
 if(/D1_ERROR|SQLITE_/i.test(m)){console.error('[jobs] storage error:',m.slice(0,300));return{class:'storage_error',message:'保存时出错，没有重试。',retry:false};}
 return{class:'internal',message:'处理时出现内部错误。',retry:false};
}
export function jobCtx(db:Database,env:Env,job:JobRow,now?:()=>number,deps?:Ctx['deps']):Ctx{
 const demo=!!job.demo;return{db,owner:job.owner,account:demo?job.owner.slice(DEMO_PREFIX.length):job.owner,demo,lang:(job.lang||'zh') as Lang,env,requestId:'job:'+job.id,now,deps};
}

/** Run one claimed job's next slice and record the outcome. Returns what happened, for the driver's log. */
export async function runSlice(db:Database,env:Env,job:JobRow,workerId:string,opts:{now?:()=>number;deps?:Ctx['deps']}={}){
 const nowMs=()=>opts.now?opts.now():Date.now();const c=jobCtx(db,env,job,opts.now,opts.deps);
 const attemptId=uid();
 await db.prepare('INSERT INTO u_job_attempts(id,job_id,owner,worker_id,slice,started_at) VALUES(?,?,?,?,?,?)').bind(attemptId,job.id,job.owner,workerId,job.slices,iso(nowMs())).run();
 const end=async(outcome:string,errorClass:string|null=null)=>{await db.prepare('UPDATE u_job_attempts SET ended_at=?,outcome=?,error_class=? WHERE id=?').bind(iso(nowMs()),outcome,errorClass,attemptId).run();};
 const handler=HANDLERS.get(job.kind);
 const mine=(sql:string,...v:unknown[])=>db.prepare(sql+' WHERE id=? AND lease_token=?').bind(...v,job.id,job.lease_token).run();
 if(!handler){await mine("UPDATE u_jobs SET state='failed',error_class='unknown_kind',error_message=?,lease_token=NULL,updated_at=?",'没有这种任务的处理程序。',iso(nowMs()));await end('failed','unknown_kind');return'failed';}
 if(job.attempts>job.max_attempts+1){const err={class:'too_many_attempts',message:'这一段处理已多次中断，停止自动重试。'};await mine("UPDATE u_jobs SET state='failed',error_class=?,error_message=?,lease_token=NULL,updated_at=?",err.class,err.message,iso(nowMs()));await handler.failed?.(c,job,err);await end('failed',err.class);return'failed';}
 const tools:SliceTools={
  slice:job.slices,attemptId,checkpoint:JSON.parse(job.checkpoint||'{}'),
  async heartbeat(){const r=await mine('UPDATE u_jobs SET heartbeat_at=?,lease_expires_at=?',iso(nowMs()),iso(nowMs()+(LEASES.get(job.kind)??LEASE_MS)));return !!r.meta.changes;},
  async cancelled(){const r=await db.prepare('SELECT cancel_requested FROM u_jobs WHERE id=?').bind(job.id).first<{cancel_requested:number}>();return !!r?.cancel_requested;},
 };
 try{
  const res=await handler.slice(c,job,tools);
  if(res.done){const r=await mine("UPDATE u_jobs SET state=?,lease_token=NULL,lease_expires_at=NULL,attempts=0,slices=slices+1,updated_at=?",res.outcome==='cancelled'?'cancelled':'succeeded',iso(nowMs()));await end(r.meta.changes?(res.outcome??'succeeded'):'lease_lost');return res.outcome??'succeeded';}
  const r=await mine("UPDATE u_jobs SET state='queued',run_after=?,checkpoint=?,lease_token=NULL,lease_expires_at=NULL,attempts=0,slices=slices+1,updated_at=?",iso(nowMs()+(res.delayMs??0)),JSON.stringify(res.checkpoint??{}),iso(nowMs()));
  await end(r.meta.changes?'continued':'lease_lost');return r.meta.changes?'continued':'lease_lost';
 }catch(e){
  const err=classify(e);
  if(err.retry&&job.attempts<=job.max_attempts){
   const delay=Math.min(5*60_000,5000*2**(job.attempts-1));
   await mine("UPDATE u_jobs SET state='queued',run_after=?,error_class=?,error_message=?,lease_token=NULL,lease_expires_at=NULL,updated_at=?",iso(nowMs()+delay),err.class,err.message,iso(nowMs()));
   await end('retry_scheduled',err.class);return'retry';
  }
  await mine("UPDATE u_jobs SET state='failed',error_class=?,error_message=?,lease_token=NULL,lease_expires_at=NULL,updated_at=?",err.class,err.message,iso(nowMs()));
  await handler.failed?.(c,job,err);await end('failed',err.class);return'failed';
 }
}

/** One driver tick: run due slices until none is due, the slice limit or the time budget is reached. */
export async function runDueJobs(db:Database,env:Env,opts:{workerId?:string;maxSlices?:number;budgetMs?:number;now?:()=>number;kinds?:string[];deps?:Ctx['deps'];owner?:string;targetId?:string}={}){
 const workerId=opts.workerId??'w-'+uid().slice(0,8),start=Date.now(),out:{job:string;kind:string;result:string}[]=[];
 if(!opts.kinds)for(const [name,fn] of TICKS){try{const n=await fn(db,env,opts.now?opts.now():Date.now(),opts.deps);if(n)out.push({job:'tick',kind:name,result:String(n)});}catch(e){out.push({job:'tick',kind:name,result:'error'});}}
 for(let i=0;i<(opts.maxSlices??8)&&Date.now()-start<(opts.budgetMs??25_000);i++){
  const job=await claim(db,workerId,opts.now?opts.now():Date.now(),opts.kinds,{owner:opts.owner,targetId:opts.targetId});if(!job)break;
  out.push({job:job.id,kind:job.kind,result:await runSlice(db,env,job,workerId,opts)});
 }
 return out;
}
export type {Statement};
