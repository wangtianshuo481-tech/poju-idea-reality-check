// T19 性能 — load / concurrency test (2026-11-12). SYNTHETIC ONLY: one Node process, one in-memory SQLite database built
// from every migration, the real /api/v2 handler and the real job runner, a synthetic model / search / web pages, and a
// synthetic clock. It is NOT a real-model or real-traffic load test and its numbers are not production capacity.
//  - 6 accounts in one database. Each sets a money budget, creates 2 matters, uploads and processes 2 materials, starts 2
//    explorations (scale 100 and 30), creates a guidance plan with a step and 2 attempts, and subscribes 1 reminder.
//    One account has a tight monthly money limit so concurrent reservations actually hit it.
//  - 4 workers run `runDueJobs({maxSlices:1})` in parallel loops on one event loop: slices interleave at every await
//    (the synthetic model, search and pages yield several macrotasks per call).
//  - Meanwhile readers call GET /workbench, GET /explorations/:id and GET /usage for every account, and sample wrong-owner
//    reads; one running exploration is cancelled from inside a model call; idempotent writes are sent twice at once and
//    once more later with the same Idempotency-Key.
//  Checks: every job terminal with no live lease; per job, attempts never overlap in time and each slice number has
//  exactly one completing attempt; ledger (settled + held) never above the run or monthly limit — sampled during the load
//  and at the end; GET /explorations/:id counts = branch records; no cross-account reads; no record of an unknown owner;
//  idempotent repeats return the same ids; a cancelled run reserves nothing after the cancel; 4 workers ticking at the
//  same reminder time deliver once.
//  Late-twin probe (after the load): the same Idempotency-Key is sent a second time so that it passes the replay check,
//  then waits at its first record read while the first request finishes. Writes known to answer the twin differently
//  are checked too (fixed 2026-11-12 in api.ts and cases.ts: any mismatch fails the test); all late twins must get the first answer.
//  The clock advances 1 ms on every read, so every stored timestamp is unique and attempt intervals order exactly; it
//  jumps forward only when no slice is running and nothing is due (retry back-off). Delays come from a seeded generator;
//  record ids are random UUIDs and WebCrypto hashing completes off-thread, so the exact interleaving can differ a little
//  between runs — the checks do not depend on it.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createUnifiedHost,reply} from './unified-host.mjs';

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
const T0=Date.parse('2026-11-12T03:00:00Z');let t=T0,nowCalls=0;
const clock={now:()=>{nowCalls++;return ++t;}};
const peek=()=>t;
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};
const tick=()=>new Promise(r=>setImmediate(r));
const spin=async n=>{for(let i=0;i<n;i++)await tick();};
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let x=Math.imul(seed^seed>>>15,1|seed);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296;};}
const hash=s=>{let h=2166136261;for(const ch of s)h=Math.imul(h^ch.codePointAt(0),16777619);return h>>>0;};
const WALL_LIMIT_MS=170_000;
const started=performance.now();
const W={workers:4,busy:0,done:false,scriptsDone:false,failed:null,slices:0,clockJumps:0,results:{}};
const guard=()=>{if(W.failed)throw new Error('stopped: another loop failed');if(performance.now()-started>WALL_LIMIT_MS)throw new Error('load test exceeded its wall-time cap');};

// ——— synthetic world ————————————————————————————————————————————————————————
const POOL='天地人和日月山水风云花草树木江河湖海春夏秋冬东西南北上下左右前后大小多少长短高低远近新旧黑白红黄蓝绿金银铜铁石土火光电声色香味心手口耳目足头身衣食住行车船马牛羊鸡鱼鸟虫书画琴棋诗酒茶米面油盐糖果豆瓜菜肉蛋奶门窗桌椅床灯笔纸墨砚刀剑弓箭旗鼓钟铃';
const sampleText=(r,n)=>Array.from({length:n},()=>POOL[Math.floor(r()*POOL.length)]).join('');
const PLAIN='公开资料显示，这一方向的入门门槛主要是作品和面试表现，没有硬性的学历要求。';
const PLAIN_EXCERPT='这一方向的入门门槛主要是作品和面试表现，没有硬性的学历要求';
const delay=rng(20261112);
const M={calls:0,inFlight:0,maxInFlight:0,names:{},onBranches:null,searches:0,fetches:0};
const perRun=new Map();
const runState=statement=>{let s=perRun.get(statement);if(!s){s={r:rng(hash(statement)),made:[],copies:0};perRun.set(statement,s);}return s;};
function answer(name,input){
 switch(name){
  case 'explore_understand':return{title:'容量测试',items:[{text:'容量测试',kind:'fact',source_type:'user',quote:'容量测试',material_id:null,important:true}],
   decide:'选哪条路线',hard_constraints:[],compare:['费用','时间'],missing:[{text:'每周可投入时间',critical:false,why:'影响周期',assumption:'按每周 8 小时'}],constraint_suggestions:[]};
  case 'explore_dimensions':return{goal_hypotheses:[{goal:'正式转岗',values:'成长',would_mean:'补技术'},{goal:'留任加数据',values:'稳定',would_mean:'职位不变'}],
   dimensions:[{name:'留任调整',why:'风险低'},{name:'同行转岗',why:'经验可迁移'},{name:'学习后转',why:'补基础'},{name:'副业试水',why:'真实反馈'}],
   probes:[{action:'约前辈聊 30 分钟',reversible:true,cost:'低',tells_apart:[0,1]}]};
  case 'explore_branches':{
   const s=runState(input.statement??'');const out=[];const dims=input.focus?.length?input.focus:['留任调整'];
   for(let i=0;i<input.count;i++){
    if(s.made.length&&(s.made.length+s.copies)%5===4){const src=s.made[Math.floor(s.r()*s.made.length)];s.copies++;out.push({...src,title:src.title+'（另一种说法）'});continue;}
    const k=s.made.length;
    const b={title:`路线${k}-${sampleText(s.r,4)}`,hypothesis:'假设'+sampleText(s.r,20),mechanism:'机制'+sampleText(s.r,30),key_resources:'资源'+sampleText(s.r,24),tradeoff:'取舍'+sampleText(s.r,20),premise:'前提'+sampleText(s.r,20),dimension:dims[k%dims.length],questions:['问题'+sampleText(s.r,8)]};
    s.made.push(b);out.push(b);
   }
   return{branches:out};}
  case 'explore_screen':return{results:input.branches.map(b=>{const k=Number(/路线(\d+)/.exec(b.title)?.[1]??0);return k%7===6?{branch_id:b.id,verdict:'out',fit:0,reason:'与本人想避免的结果冲突'}:{branch_id:b.id,verdict:'keep',fit:3-(k%4),reason:'与目标相关'};})};
  case 'explore_queries':return{items:input.branches.map((b,i)=>({branch_id:b.id,claims:[{text:'主张'+i,conditions:'日本',query:`cap-${b.id}`}]}))};
  case 'explore_verify':return{results:input.claims.flatMap(cl=>cl.pages.map(p=>({evidence_id:p.evidence_id,verdict:'supports',directness:'direct',boundary:'日本的招聘市场',date:null,excerpt:PLAIN_EXCERPT,reprint_of:null})))};
  case 'explore_plans':return{plans:input.branches.map((b,n)=>({branch_id:b.id,title:'候选'+b.title,summary:'概要'+n,why_fits:'因为本人说过“容量测试”',premises:['前提'+n],
   needs:{cost_min:50000*(n%5),cost_max:100000+50000*(n%5),currency:'JPY',weekly_hours_min:4,weekly_hours_max:8,earliest_done:'2027-06-30',income_min:null,income_max:null,income_per:'month',requires:[],tags:[],reversibility:n%3===0?'easy':'partial',months_min:3+n,months_max:6+n},
   entry_conditions:['作品集'],dependencies:['先访谈'],risks:['风险'+n],counterexamples:['反例'+n],unknowns:['未知'+n],failure_conditions:['三个月没有反馈'],
   first_validation:{action:'约两位从业者各聊 30 分钟并记录门槛',why:'成本最低',inputs:['联系人'],artifact:'一页访谈记录',done_when:'两次访谈都记录了门槛和花费',exit_when:'两周约不到人',minutes:120,cost:'几乎为零'},fallback:'退回留任调整'}))};
  case 'explore_diagnose':return{main:'主判断',bottlenecks:[{text:'还缺信息',type:'information',status:'insufficient',explanations:['解释一'],test:'检验一下',changes:'第一步',basis_claim_ids:[]}],cases:[]};
  case 'explore_review':{const cs=input.candidates;return{decisions:cs.map(x=>({branch_id:x.id,action:'keep',into:null,reason:'保留'})),conflicts:[]};}
  case 'guide_steps':return{steps:[
   {action:'用一句话写下要交出的作品，以及它给谁看',why:'先说清作品和读者，后面的步骤才有标准',inputs:[],artifact:'一句话目标',fields:['目标','读者'],done_when:'目标和读者都写清楚，别人读了能复述',exit_when:'写不出读者时，先标为未知',kind:'prepare'},
   {action:'按目标做出第一版，并标出最没把握的一处',why:'本人尝试之后，反馈才有具体对象',inputs:[],artifact:'第一版和没把握的地方',fields:['第一版','没把握的地方'],done_when:'交出完整第一版，并指出一处没把握的地方',exit_when:'做不完时，交出已完成的部分并说明卡点',kind:'try'}]};
  case 'guide_review':{const ids=(input.rubric??[]).map(x=>x.id);return{issues:[],levels:ids.map(id=>({criterion_id:id,level:1})),state:'needs_human',basis:'合成复核'};}
 }
 throw new Error('unexpected model call '+name);
}
/** Synthetic model: no network. Yields 1–8 macrotasks so other workers and requests run while a call is "in flight". */
const caller=async body=>{
 const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);
 M.calls++;M.names[name]=(M.names[name]??0)+1;M.inFlight++;M.maxInFlight=Math.max(M.maxInFlight,M.inFlight);
 try{
  if(name==='explore_branches'&&M.onBranches)await M.onBranches(input);
  sampleLedger();// this call's reservation is held right now
  await spin(1+Math.floor(delay()*8));
  return reply(answer(name,input));
 }finally{M.inFlight--;}
};
const search=async(c,q)=>{M.searches++;await spin(1+Math.floor(delay()*3));return[{url:`https://${q.query.replace(/[^a-z0-9]/gi,'').slice(0,40)}.example.org/p`,title:'页面',snippet:''}];};
const fetcher=async url=>{M.fetches++;await spin(1+Math.floor(delay()*3));const okPage=/example\.org\/p$/.test(url);
 return new Response(okPage?`<html><body><p>${PLAIN}</p></body></html>`:'not found',{status:okPage?200:404,headers:{'content-type':'text/html; charset=utf-8'}});};

const h=await createUnifiedHost({owner:'lt-nobody',clock,deps:{caller,search,fetch:fetcher}});
const env=h.state.env,deps=h.state.deps;
const OWNERS=Array.from({length:6},(_,i)=>`lt-owner-${i}`);
const TIGHT=OWNERS[5];
const PRICE={model:'synthetic-test-model',currency:'USD',inputPerMillion:1_000_000,cachedInputPerMillion:null,outputPerMillion:2_000_000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-12'};
const LIMITS=Object.fromEntries(OWNERS.map(o=>[o,o===TIGHT?{runLimit:20_000_000,monthlyLimit:60_000}:{runLimit:20_000_000,monthlyLimit:200_000_000}]));
const HELD="COALESCE(SUM(CASE WHEN state IN ('reserved','dispatched','unknown') THEN reserved WHEN state='settled' THEN settled ELSE 0 END),0)";
const q1=(sql,...v)=>h.sql.prepare(sql).get(...v);const qa=(sql,...v)=>h.sql.prepare(sql).all(...v);
const n1=(sql,...v)=>Number(Object.values(q1(sql,...v))[0]);

// ——— shared state ——————————————————————————————————————————————————————————
const lat={workbench:[],exploration:[],usage:[]};
const reg=Object.fromEntries(OWNERS.map(o=>[o,{cases:[],materials:[],runs:[],plan:null,step:null,reminder:null}]));
const idem={pairs:0,sequential:0,mismatches:[]};
const crossDuringLoad={tried:0,refused:0};
const peak={run:{},month:{}};
const cancelInfo={owner:OWNERS[2],runId:null,requestedAt:null,returnedAt:null,stateAtCancel:null};

function sampleLedger(){
 for(const r of qa(`SELECT owner,run_id,${HELD} held FROM u_ledger GROUP BY owner,run_id`)){const k=r.owner+'|'+r.run_id;peak.run[k]=Math.max(peak.run[k]??0,Number(r.held));}
 for(const r of qa(`SELECT owner,month,${HELD} held FROM u_ledger GROUP BY owner,month`)){const k=r.owner+'|'+r.month;peak.month[k]=Math.max(peak.month[k]??0,Number(r.held));}
}
const timed=async(bucket,p)=>{const s=performance.now();try{return await p;}finally{lat[bucket].push(performance.now()-s);}};
/** Same Idempotency-Key twice at once, then once more after: all three answers must carry the same id. */
async function idemTriple(label,pick,send){
 const [a,b]=await Promise.all([send(),send()]);idem.pairs++;
 const c=await send();idem.sequential++;
 const ids=[a,b,c].map(pick);
 if(!(ids[0]&&ids[0]===ids[1]&&ids[1]===ids[2]))idem.mismatches.push({label,ids});
 return a;
}
/** A client retries a write that lost a version race (the person would press again). */
async function retryVersion(fn){for(let i=0;;i++){try{return await fn();}catch(e){if(e.code==='VERSION_CONFLICT'&&i<8){await spin(3);continue;}throw e;}}}

// ——— one account's session ———————————————————————————————————————————————————
async function ownerScript(oi){
 const owner=OWNERS[oi],R=reg[owner];const as={owner};
 const k=s=>`lt${oi}-${s}`.padEnd(12,'0');
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',...LIMITS[owner],updatedAt:null,prices:[PRICE]}},as);
 // matters
 for(const n of [1,2]){
  const r=await idemTriple(`${owner} case ${n}`,x=>x?.case?.id,()=>h.ok('POST','/cases',{title:`事项 ${n}（${owner}）`,goal:'压力测试'},{...as,idem:k('case'+n)}));
  R.cases.push(r.case.id);
 }
 // materials: upload-url → PUT bytes → process (idempotent)
 await Promise.all([1,2].map(async n=>{
  const bytes=new TextEncoder().encode(`# 资料 ${n}\n${owner} 的第 ${n} 份资料。${sampleText(rng(oi*10+n),400)}\n月收入 28 万日元。`);
  const up=await h.ok('POST','/materials/upload-url',{filename:`资料${n}.md`,size:bytes.length},as);
  await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),bytes,as);
  const p=await idemTriple(`${owner} process ${n}`,x=>x?.jobId,()=>h.ok('POST',`/materials/${up.material.id}/process`,{},{...as,idem:k('parse'+n)}));
  ok(p.jobId,'process returns a job');
  R.materials.push(up.material.id);
  await h.ok('POST',`/cases/${R.cases[n-1]}/links`,{objectKind:'material',objectId:up.material.id,purpose:'压力测试'},as);
 }));
 // explorations at scale 100 and 30
 const made=[];
 for(const [n,scale] of [[1,100],[2,30]]){
  const statement=`容量测试：${owner} 第 ${n} 次，规模 ${scale}${oi===2&&n===1?'（取消目标）':''}`;
  const u=await idemTriple(`${owner} understand ${n}`,x=>x?.run?.id,()=>h.ok('POST','/explorations/understand',{caseId:R.cases[n-1],statement,requested:scale},{...as,idem:k('und'+n)}));
  made.push({id:u.run.id,scale,statement});R.runs.push({id:u.run.id,scale,jobId:null});
  if(oi===2&&n===1)cancelInfo.runId=u.run.id;
 }
 // wait until the understanding jobs have run
 for(let i=0;;i++){guard();
  const runs=await Promise.all(made.map(m=>h.ok('GET',`/explorations/${m.id}`,undefined,as).then(x=>x.run)));
  if(runs.every(r=>r.state!=='draft'||r.understandState==='failed'))break;await spin(5);
 }
 for(const [i,m] of made.entries()){
  const s=await idemTriple(`${owner} start ${i+1}`,x=>x?.jobId,()=>h.ok('POST','/explorations',{runId:m.id},{...as,idem:k('start'+(i+1))}));
  R.runs[i].jobId=s.jobId;
 }
 // guidance plan: AI step generation (a job), an own step, a failing then a passing attempt
 const pl=await idemTriple(`${owner} plan`,x=>x?.plan?.id,()=>h.ok('POST','/guidance',{caseId:R.cases[0],title:`准备面试（${owner}）`,goal:'能讲清两个项目',doneWhen:'模拟面试讲完'},{...as,idem:k('plan')}));
 R.plan=pl.plan.id;
 const st=await retryVersion(()=>h.ok('POST',`/guidance/${R.plan}/steps`,{instruction:'写出两个项目经历',fields:['项目一','项目二'],doneWhen:'两个项目都写出目标、做法、结果'},as));
 R.step=st.stepId;
 const a1=await retryVersion(()=>idemTriple(`${owner} attempt 1`,x=>x?.attemptId,()=>h.ok('POST',`/guidance/${R.plan}/attempts`,{stepId:R.step,fields:{项目一:'做了客服回复模板，回复时间从 10 分钟降到 3 分钟'}},{...as,idem:k('att1')})));
 eq(a1.result,'needs_revision','a missing field fails the machine rule under load');
 const a2=await retryVersion(()=>idemTriple(`${owner} attempt 2`,x=>x?.attemptId,()=>h.ok('POST',`/guidance/${R.plan}/attempts`,{stepId:R.step,fields:{项目一:'做了客服回复模板，回复时间从 10 分钟降到 3 分钟',项目二:'整理销售数据，做了周报'}},{...as,idem:k('att2')})));
 eq(a2.stepState,'completed','a complete attempt passes under load');
 // reminder (in-site, daily 12:30 Tokyo = 03:30Z)
 R.reminder=(await h.ok('POST','/reminders',{planId:R.plan,title:'该练习了',channel:'in_app',timezone:'Asia/Tokyo',rule:{kind:'daily',time:'12:30'}},as)).reminder.id;
}

// ——— workers ——————————————————————————————————————————————————————————————
const openJobs=()=>n1("SELECT COUNT(*) n FROM u_jobs WHERE state IN ('queued','running')");
async function worker(i){
 const workerId='w'+i;let mine=0;
 for(let loop=0;;loop++){
  guard();if(loop>200_000)throw new Error('worker loop cap reached');
  W.busy++;let r;try{r=await h.jobs.runDueJobs(h.db,env,{workerId,maxSlices:1,deps,now:clock.now});}finally{W.busy--;}
  sampleLedger();
  const ran=r.filter(x=>x.job!=='tick');
  if(ran.length){mine+=ran.length;W.slices+=ran.length;for(const x of ran)W.results[x.result]=(W.results[x.result]??0)+1;continue;}
  const open=openJobs();
  if(!open&&W.scriptsDone&&!W.busy)break;
  if(open&&!W.busy){
   // nothing due and nothing running anywhere: only back-off waits remain → jump the clock to the next due job
   const next=q1("SELECT MIN(run_after) a FROM u_jobs WHERE state='queued'")?.a;const running=n1("SELECT COUNT(*) n FROM u_jobs WHERE state='running'");
   if(next&&!running&&Date.parse(next)>peek()){t=Date.parse(next);W.clockJumps++;}
  }
  await spin(1);
 }
 return mine;
}

// ——— readers ———————————————————————————————————————————————————————————————
async function reader(ri){
 for(let i=0;!W.done;i++){
  guard();const owner=OWNERS[(i+ri*3)%OWNERS.length],R=reg[owner],as={owner};
  await timed('workbench',h.ok('GET','/workbench',undefined,as));
  const run=R.runs[i%Math.max(1,R.runs.length)];
  if(run)await timed('exploration',h.ok('GET',`/explorations/${run.id}`,undefined,as));
  await timed('usage',h.ok('GET','/usage',undefined,as));
  if(run&&i%5===0){const other=OWNERS[(OWNERS.indexOf(owner)+1)%OWNERS.length];crossDuringLoad.tried++;
   if(await code(h.ok('GET',`/explorations/${run.id}`,undefined,{owner:other}))==='NOT_FOUND')crossDuringLoad.refused++;}
  sampleLedger();
  await spin(2);
 }
}

// ——— cancel one running exploration from inside one of its model calls ————————————————
M.onBranches=async input=>{
 if(cancelInfo.requestedAt||!String(input.statement??'').includes('取消目标'))return;
 cancelInfo.requestedAt=peek();
 const r=await h.ok('POST',`/explorations/${cancelInfo.runId}/cancel`,undefined,{owner:cancelInfo.owner});
 cancelInfo.returnedAt=peek();cancelInfo.stateAtCancel=r.run.state;
};

// ——— run ———————————————————————————————————————————————————————————————————
try{
 const loadStart=performance.now();
 const fail=e=>{W.failed??=e;throw e;};
 const scripts=Promise.all(OWNERS.map((_,i)=>ownerScript(i))).catch(fail).finally(()=>{W.scriptsDone=true;});
 const workers=Promise.all(Array.from({length:W.workers},(_,i)=>worker(i))).catch(fail).finally(()=>{W.done=true;});
 const readers=Promise.all([0,1].map(reader)).catch(fail);
 // wait for every loop to stop before reading results (or before closing the database on a failure)
 const settled=await Promise.allSettled([scripts,workers,readers]);
 if(W.failed)throw W.failed;
 const perWorker=settled[1].value;
 const loadMs=performance.now()-loadStart;

 // ——— jobs: terminal, no live lease, no overlapping or doubled slice ————————————————————
 const jobs=qa('SELECT id,owner,kind,state,lease_token,lease_expires_at,slices,error_class FROM u_jobs');
 eq(jobs.length,6*7,`7 jobs per account: 2 parses, 2 understandings, 2 runs, 1 step generation (${jobs.length})`);
 const bad=jobs.filter(j=>!['succeeded','failed','cancelled'].includes(j.state));eq(bad.map(j=>j.id+':'+j.state),[],'every job ends succeeded, failed or cancelled');
 eq(jobs.filter(j=>j.lease_token!==null||j.lease_expires_at!==null).length,0,'no job keeps a lease');
 const failed=jobs.filter(j=>j.state==='failed');
 eq(failed.filter(j=>!(j.owner===TIGHT&&/^BUDGET_/.test(j.error_class??''))).map(j=>`${j.kind}:${j.error_class}`),[],'no job failed except on the tight money limit');
 const atts=qa('SELECT id,job_id,worker_id,slice,started_at,ended_at,outcome FROM u_job_attempts ORDER BY job_id,started_at');
 eq(atts.filter(a=>!a.ended_at||!a.outcome).length,0,'every attempt ended with an outcome');
 eq(atts.filter(a=>a.outcome==='lease_lost').length,0,'no slice lost its lease (no takeover happened)');
 const byJob=new Map();for(const a of atts){if(!byJob.has(a.job_id))byJob.set(a.job_id,[]);byJob.get(a.job_id).push(a);}
 let overlaps=0,sliceProblems=[];const COMPLETE=new Set(['continued','succeeded','cancelled','failed']);
 for(const j of jobs){
  const xs=byJob.get(j.id)??[];
  for(let i=1;i<xs.length;i++)if(xs[i].started_at<xs[i-1].ended_at)overlaps++;
  const done=xs.filter(a=>COMPLETE.has(a.outcome));
  const per=new Map();for(const a of done)per.set(a.slice,(per.get(a.slice)??0)+1);
  if([...per.values()].some(n=>n!==1))sliceProblems.push(j.id+' doubled slice');
  const advanced=done.filter(a=>a.outcome!=='failed').length;
  if(advanced!==j.slices)sliceProblems.push(`${j.id} slices=${j.slices} completing=${advanced}`);
  for(let s=0;s<j.slices;s++)if(per.get(s)!==1)sliceProblems.push(`${j.id} slice ${s} missing`);
 }
 eq(overlaps,0,'no two attempts of one job overlap in time (no slice ran on two workers at once)');
 eq(sliceProblems,[],'each slice number has exactly one completing attempt');
 const workersUsed=new Set(atts.map(a=>a.worker_id));eq(workersUsed.size,W.workers,'all 4 workers ran slices');
 const switched=[...byJob.values()].filter(xs=>new Set(xs.map(a=>a.worker_id)).size>1).length;
 ok(switched>0,'jobs moved between workers between slices');
 // timestamps are unique, so the attempt intervals give the exact number of slices that were in progress at once
 let live=0,maxConcurrentSlices=0;for(const [,d] of atts.flatMap(a=>[[a.started_at,1],[a.ended_at,-1]]).sort((x,y)=>x[0]<y[0]?-1:x[0]>y[0]?1:x[1]-y[1])){live+=d;maxConcurrentSlices=Math.max(maxConcurrentSlices,live);}
 ok(maxConcurrentSlices>=2&&maxConcurrentSlices<=W.workers,`slices of different jobs really overlapped (${maxConcurrentSlices} at once, at most one per worker)`);

 // ——— money: never above the run or monthly limit (peaks sampled during the load, and at the end) ——————
 sampleLedger();
 for(const [key,v] of Object.entries(peak.run)){const [owner]=key.split('|');ok(v<=LIMITS[owner].runLimit,`run ${key} held ${v} ≤ run limit`);}
 for(const [key,v] of Object.entries(peak.month)){const [owner]=key.split('|');ok(v<=LIMITS[owner].monthlyLimit,`month ${key} held ${v} ≤ monthly limit`);}
 eq(n1("SELECT COUNT(*) n FROM u_ledger WHERE state IN ('reserved','dispatched','unknown')"),0,'no reservation is left open');
 const tightHeld=peak.month[`${TIGHT}|2026-11`]??0;
 if(process.env.LOAD_DEBUG)console.error(JSON.stringify({peakMonth:peak.month,peakRun:peak.run,ledger:qa(`SELECT owner,run_id,COUNT(*) n,SUM(reserved) reserved,SUM(settled) settled,${HELD} held FROM u_ledger GROUP BY owner,run_id`)},null,1));
 ok(tightHeld>LIMITS[TIGHT].monthlyLimit*0.5,`the tight account used most of its monthly limit (${tightHeld}/${LIMITS[TIGHT].monthlyLimit})`);
 for(const r of reg[TIGHT].runs){const x=await h.ok('GET',`/explorations/${r.id}`,undefined,{owner:TIGHT});ok(['completed','completed_with_gaps','failed'].includes(x.run.state),`tight run ends (${x.run.state})`);}
 const tightStops=reg[TIGHT].runs.length?(await Promise.all(reg[TIGHT].runs.map(r=>h.ok('GET',`/explorations/${r.id}`,undefined,{owner:TIGHT})))).filter(x=>x.run.stopReason?.code==='BUDGET_EXCEEDED'||/BUDGET/.test(x.run.understandError?.code??'')).length:0;
 // 2026-11-16: since search and verification that cannot be paid for are skipped while routes are still written
 // (2026-11-15), the tight limit shows either as a stopped run or as work skipped for money — which one depends on how the
 // concurrent jobs interleave, so either counts (the limit itself is checked above, at every sampled peak)
 const moneySkips=n1("SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='claim' AND json_extract(data,'$.note') LIKE '%金额不够%'",TIGHT)+n1("SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='exploration_run' AND json_extract(data,'$.notes') LIKE '%金额不够%'",TIGHT);
 ok(tightStops>=1||moneySkips>=1,`the tight monthly limit stopped a run or skipped work it could not pay for (stops ${tightStops}, skips ${moneySkips})`);

 // ——— runs: counts = records; cancel; idempotency ——————————————————————————————
 const runStates={};
 for(const owner of OWNERS){runStates[owner]=[];
  for(const r of reg[owner].runs){
   const x=await h.ok('GET',`/explorations/${r.id}`,undefined,{owner});const c=x.run.counts;
   const db=(st)=>n1(`SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='branch' AND parent_id=? AND deleted_at IS NULL${st?' AND state=?':''}`,...[owner,r.id,...(st?[st]:[])]);
   eq(c.generated,db(),`${owner} ${r.scale}: generated = branch records`);
   eq(c.duplicates,db('duplicate'),`${owner} ${r.scale}: duplicates = records`);
   eq((await h.ok('GET',`/explorations/${r.id}/branches?limit=1`,undefined,{owner})).total,c.generated,`${owner} ${r.scale}: page total = counts`);
   eq(c.calls,n1('SELECT COUNT(*) n FROM u_ledger WHERE owner=? AND run_id=?',owner,r.id),`${owner} ${r.scale}: calls shown = ledger rows`);
   ok(c.generated<=r.scale,`${owner} ${r.scale}: never more than requested`);
   eq(x.jobs.find(j=>j.kind==='exploration.run')?.id,r.jobId,'the run job is the one the start returned');
   const expected=r.id===cancelInfo.runId?['cancelled']:owner===TIGHT?['completed','completed_with_gaps','failed']:['completed','completed_with_gaps'];
   ok(expected.includes(x.run.state),`${owner} ${r.scale}: ${x.run.state} (${JSON.stringify(x.run.gaps).slice(0,200)})`);
   runStates[owner].push({scale:r.scale,state:x.run.state,generated:c.generated,duplicates:c.duplicates,calls:c.calls,held:x.spend.held});
  }
 }
 ok(cancelInfo.requestedAt&&cancelInfo.returnedAt,'the cancel was sent while a model call of that run was in flight');
 eq(n1('SELECT COUNT(*) n FROM u_ledger WHERE run_id=? AND created_at>?',cancelInfo.runId,new Date(cancelInfo.returnedAt).toISOString()),0,'no money reserved for the cancelled run after the cancel returned');
 eq(q1("SELECT state FROM u_jobs WHERE target_id=? AND kind='exploration.run'",cancelInfo.runId).state,'cancelled','the cancelled run job ends cancelled');
 eq(idem.mismatches,[],'idempotent repeats (two at once, one later) return the same id');
 for(const owner of OWNERS)eq(n1("SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='case'",owner),2,`${owner}: repeats created no extra matter`);
 eq(n1("SELECT COUNT(*) n FROM u_jobs WHERE kind='exploration.run'"),12,'one run job per started exploration');
 eq(n1("SELECT COUNT(*) n FROM u_jobs WHERE kind='material.parse'"),12,'one parse job per material');
 eq(n1("SELECT COUNT(*) n FROM u_records WHERE kind='exploration_run'"),12,'one record per exploration');
 eq(n1("SELECT COUNT(*) n FROM u_records WHERE kind='guidance_plan'"),6,'one plan per account');
 eq(n1("SELECT COUNT(*) n FROM u_records WHERE kind='attempt'"),12,'two attempts per account');
 for(const owner of OWNERS)for(const id of reg[owner].materials)eq((await h.ok('GET',`/materials/${id}`,undefined,{owner})).material.parse.state,'parsed','material parsed');

 // ——— accounts are separate ——————————————————————————————————————————————————————
 const cross=[];
 for(const [i,owner] of OWNERS.entries()){
  const R=reg[OWNERS[(i+1)%OWNERS.length]],as={owner};
  for(const [m,p,b] of [['GET',`/explorations/${R.runs[0].id}`],['GET',`/explorations/${R.runs[1].id}/report`],['GET',`/explorations/${R.runs[0].id}/branches`],['POST',`/explorations/${R.runs[1].id}/cancel`],
   ['GET',`/cases/${R.cases[0]}`],['GET',`/materials/${R.materials[0]}`],['GET',`/guidance/${R.plan}`],['PATCH',`/reminders/${R.reminder}`,{version:1,action:'pause'}],['GET',`/jobs/of/${R.runs[0].id}`]]){
   const got=m==='GET'&&p.startsWith('/jobs/of/')?((await h.ok(m,p,b,as)).jobs.length?'LEAK':'NOT_FOUND'):await code(h.ok(m,p,b,as));
   if(got!=='NOT_FOUND')cross.push(`${owner} ${m} ${p} → ${got}`);
  }
  const mine=new Set(qa("SELECT id FROM u_records WHERE owner=? AND kind='exploration_run'",owner).map(x=>x.id));
  ok((await h.ok('GET','/explorations',undefined,as)).runs.every(r=>mine.has(r.id)),`${owner}: the run list holds only own runs`);
  ok((await h.ok('GET','/workbench',undefined,as)).cases.every(c=>reg[owner].cases.includes(c.id)),`${owner}: workbench holds only own matters`);
  ok((await h.ok('GET','/usage',undefined,as)).calls.every(c=>n1('SELECT COUNT(*) n FROM u_ledger WHERE owner=? AND id=?',owner,c.id)===1),`${owner}: usage lists only own calls`);
 }
 eq(cross,[],'wrong-owner reads and writes are refused as NOT_FOUND');
 eq(crossDuringLoad.refused,crossDuringLoad.tried,'wrong-owner reads during the load are refused');
 const known=new Set(OWNERS);
 for(const table of ['u_records','u_jobs','u_job_attempts','u_ledger','u_events','u_ops','u_audit','u_deliveries','u_blobs','u_settings']){
  const strangers=qa(`SELECT DISTINCT owner FROM ${table}`).map(x=>x.owner).filter(o=>!known.has(o));eq(strangers,[],`${table}: no row of an owner outside the 6 test accounts`);
 }
 eq(n1("SELECT COUNT(*) n FROM u_records b WHERE kind='branch' AND NOT EXISTS(SELECT 1 FROM u_records r WHERE r.kind='exploration_run' AND r.id=b.parent_id AND r.owner=b.owner)"),0,'every branch belongs to a run of the same owner');
 eq(n1('SELECT COUNT(*) n FROM u_jobs j WHERE NOT EXISTS(SELECT 1 FROM u_records r WHERE r.owner=j.owner AND r.id=j.target_id)'),0,'every job targets a record of its own owner');
 eq(n1('SELECT COUNT(*) n FROM u_ledger l WHERE NOT EXISTS(SELECT 1 FROM u_records r WHERE r.owner=l.owner AND r.id=l.run_id)'),0,'every ledger row belongs to a run or plan of its own owner');
 eq(n1('SELECT COUNT(*) n FROM u_job_attempts a JOIN u_jobs j ON j.id=a.job_id WHERE a.owner!=j.owner'),0,'attempts carry their job owner');

 // ——— 4 workers tick at the same reminder time: one notice per account ————————————————
 const fire=Date.parse('2026-11-12T03:30:00Z');if(peek()<fire+1000)t=fire+1000;
 await Promise.all(Array.from({length:4},(_,i)=>h.jobs.runDueJobs(h.db,env,{workerId:'rw'+i,maxSlices:1,deps,now:clock.now})));
 await Promise.all(Array.from({length:4},(_,i)=>h.jobs.runDueJobs(h.db,env,{workerId:'rw'+i,maxSlices:1,deps,now:clock.now})));
 for(const owner of OWNERS){
  eq(n1("SELECT COUNT(*) n FROM u_deliveries WHERE owner=? AND reminder_id=? AND state='delivered'",owner,reg[owner].reminder),1,`${owner}: one delivery`);
  eq((await h.ok('GET','/notices',undefined,{owner})).notices.length,1,`${owner}: one notice`);
 }

 // ——— late twin: the same Idempotency-Key, where the second request passes the replay check, then waits at its first
 //     record read while the first request finishes. A correct write returns the first answer to both. ——————————————
 async function lateTwin(label,method,path,body,owner,key,pick){
  let release,engaged;const gate=new Promise(r=>{release=r;}),hit=new Promise(r=>{engaged=r;});let armed=true;
  const orig=h.db.prepare;
  h.db.prepare=q=>{const st=orig(q);if(!armed||!/^\s*SELECT/i.test(q)||!/FROM u_records/.test(q))return st;
   const bind=st.bind.bind(st);st.bind=(...v)=>{const x=bind(...v);if(armed&&v[0]===owner){armed=false;engaged();for(const m of ['first','all']){const f=x[m].bind(x);x[m]=async()=>{await gate;return f();};}}return x;};return st;};
  const late=h.http(method,path,body,{owner,idem:key});
  const held=await Promise.race([hit.then(()=>true),late.then(()=>false)]);
  h.db.prepare=orig;
  const early=await h.http(method,path,body,{owner,idem:key});release();const second=await late;
  const show=r=>r.body?.error?'error '+r.body.error.code:String(pick(r.body.data));
  return{label,held,first:show(early),second:show(second),same:show(early)===show(second)&&!early.body?.error};
 }
 const P=OWNERS[0],PR=reg[P],pa={owner:P};
 const twins=[];
 twins.push(await lateTwin('POST /explorations/understand','POST','/explorations/understand',{caseId:PR.cases[0],statement:'容量测试：late twin',requested:10},P,'twin-understand',d=>d?.run?.id));
 const twinRun=twins[0].first;
 for(let i=0;i<50&&(await h.ok('GET',`/explorations/${twinRun}`,undefined,pa)).run.state==='draft';i++)await h.jobs.runDueJobs(h.db,env,{workerId:'w0',maxSlices:1,deps,now:clock.now});
 eq((await h.ok('GET',`/explorations/${twinRun}`,undefined,pa)).run.state,'ready','probe run is ready');
 twins.push(await lateTwin('POST /guidance','POST','/guidance',{caseId:PR.cases[1],title:'late twin',goal:'',doneWhen:'',generate:false},P,'twin-plan-01',d=>d?.plan?.id));
 twins.push(await lateTwin('POST /explorations (start)','POST','/explorations',{runId:twinRun},P,'twin-start-01',d=>d?.jobId));
 const tb=new TextEncoder().encode('# late twin\n一份资料。');const tu=await h.ok('POST','/materials/upload-url',{filename:'twin.md',size:tb.length},pa);await h.ok('PUT',tu.uploadUrl.replace('/api/v2',''),tb,pa);
 twins.push(await lateTwin('POST /materials/:id/process','POST',`/materials/${tu.material.id}/process`,{},P,'twin-parse-01',d=>d?.jobId));
 const ts=(await h.ok('POST',`/guidance/${PR.plan}/steps`,{instruction:'写一句结论',fields:['结论'],doneWhen:'写出一句结论'},pa)).stepId;
 twins.push(await lateTwin('POST /guidance/:id/attempts','POST',`/guidance/${PR.plan}/attempts`,{stepId:ts,fields:{结论:'先做内部项目'}},P,'twin-attempt-1',d=>d?.attemptId));
 for(const x of twins.slice(0,2))ok(x.held&&x.same,`late twin of ${x.label} gets the first answer (${x.first} / ${x.second})`);
 const knownIssues=twins.filter(x=>!x.same).map(x=>`${x.label}: first ${x.first}, late twin with the same Idempotency-Key ${x.second}`);
 eq(knownIssues,[],'every late twin gets the first answer');

 // ——— report ———————————————————————————————————————————————————————————————————
 const pct=(xs,p)=>{if(!xs.length)return null;const s=[...xs].sort((a,b)=>a-b);return Math.round(s[Math.min(s.length-1,Math.ceil(p/100*s.length)-1)]*100)/100;};
 const allReads=[...lat.workbench,...lat.exploration,...lat.usage];
 const wallMs=performance.now()-started;
 const byKind={};for(const j of jobs){const k=byKind[j.kind]??={};k[j.state]=(k[j.state]??0)+1;}
 console.log(JSON.stringify({passed:true,checks,
  scope:'SYNTHETIC — not a real-model or real-traffic load test. One Node process, in-memory SQLite (node:sqlite), synthetic model/search/pages that yield a few event-loop turns per call, synthetic clock (+1 ms per read). 4 workers and 2 readers are cooperative async loops on one event loop, so "concurrent" means interleaved at every await, not parallel threads. Numbers below say nothing about production latency, throughput or provider limits.',
  accounts:OWNERS.length,workers:W.workers,
  wallMs:Math.round(wallMs),loadMs:Math.round(loadMs),
  slices:W.slices,slicesPerSecond:Math.round(W.slices/(loadMs/1000)*10)/10,sliceResults:W.results,slicesPerWorker:perWorker,maxConcurrentSlices,jobsMovedBetweenWorkers:switched,clockJumps:W.clockJumps,
  apiReads:{count:allReads.length,p50Ms:pct(allReads,50),p95Ms:pct(allReads,95),workbench:{n:lat.workbench.length,p50Ms:pct(lat.workbench,50),p95Ms:pct(lat.workbench,95)},exploration:{n:lat.exploration.length,p50Ms:pct(lat.exploration,50),p95Ms:pct(lat.exploration,95)},usage:{n:lat.usage.length,p50Ms:pct(lat.usage,50),p95Ms:pct(lat.usage,95)}},
  model:{calls:M.calls,maxConcurrentInFlight:M.maxInFlight,byName:M.names,searches:M.searches,pageFetches:M.fetches},
  jobs:byKind,attempts:atts.length,
  money:{tightAccount:TIGHT,tightMonthlyLimit:LIMITS[TIGHT].monthlyLimit,tightPeakHeld:tightHeld,maxRunPeak:Math.max(...Object.values(peak.run)),runLimit:20_000_000},
  idempotency:{concurrentPairs:idem.pairs,laterRepeats:idem.sequential,mismatches:idem.mismatches.length},
  crossAccount:{duringLoad:crossDuringLoad,afterLoadProbes:OWNERS.length*9},
  cancel:{owner:cancelInfo.owner,stateAtCancel:cancelInfo.stateAtCancel},
  runs:runStates,
  lateTwin:twins.map(x=>({label:x.label,held:x.held,same:x.same})),knownIssues,
  syntheticClockReads:nowCalls,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
