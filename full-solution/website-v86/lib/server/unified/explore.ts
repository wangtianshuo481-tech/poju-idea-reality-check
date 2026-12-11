import {breakthroughGuidance,BREAKTHROUGH_GUIDANCE_LIMIT} from '../../breakthrough-methods';
// 探索方向 (2026-11-12): one bounded exploration job from a sentence to a decision package.
//  - POST /explorations/understand creates the run (and the matter if none is given) as a draft and queues a short
//    understanding job (S01 + task understanding). Only missing facts that would change route screening or safety are
//    asked; everything else is explored under a stated assumption.
//  - The person reviews and edits the understanding, constraints, scale (10–500 logical branches) and run budget, sees an
//    estimate range (not a quote) and starts. Starting freezes a snapshot of the matter's linked materials.
//  - The job runs in bounded slices (one stage step or one wave of at most four parallel model calls): understand →
//    expand (S11 dimensions, then S07 branch batches of ≤25) → dedupe → screen (rule pre-check, then light model screening)
//    → research (S02 queries, search, fetch every cited page, S03 verdicts that stand only with an excerpt found in the
//    page) → constraints (candidate plans with needs as ranges, checked by rules) → review (S08) → merge → deliver.
//  - Progress lives in the records: each branch, claim, source and candidate is a record; counters are recomputed from
//    them and from the run's call log, never from a timer. Every slice re-reads state, so a crashed or repeated slice
//    does not apply its results twice.
//  - Cancel, budget limits, a missing provider, missing search or the deadline stop new work: what is done is delivered
//    as completed_with_gaps with the reasons and what was not processed, or the run fails when nothing useful exists.
//  - Results: report, re-ranking by the person's priorities (an ordering tool, not a probability), Markdown export, and
//    revision into a new run whose package shows the change summary and the affected routes.
import {z,type ZodType} from 'zod';
import {fitDimensions,fitInterval,hardOf,tallyClaims,monthsUntil,type FitRefs} from '../../unified/fit-range';
import {coreSkill} from '../../unified/core-skills';
import {type Ctx,type Rec,type Plan,type NewRec,type Change,get,need,list,commit,at,uid,sha256,appendEvent,eventStmt,events,replayOp} from './db';
import {parse,Raw} from './api';
import {addExplorationRoutes as addRoutes} from './exploration-route-guard';
import {registerJob,enqueueStmt,requestCancel,jobsOfTarget,type JobRow,type SliceTools} from './jobs';
import {modelFor,searchFor,safeFetch,callMaxInput,searchCallMaxInput,SEARCH_MAX_OUTPUT,SEARCH_TOOL_CALLS,type SearchHit} from './providers';
import {runSpend,budgetConfig,held} from './budget';
import {makeSnapshot,snapshotText,caseContext,fairCut} from './cases';
import {registerDemoSeed} from './account';
import {uFail,UnifiedError} from '../../unified/errors';
import {KIND,type CaseData,type SnapshotData,type StepData} from '../../unified/domain';
import {checkAll,rank,needsSchema,constraintSchema,DEFAULT_PRIORITIES,ZERO_COUNTS,SCALE,STAGE_STATE,TERMINAL,countsFrom,researchSize,planBatches,expansionStop,plannedCalls,defaultBudget,ruleScreen,pickForResearch,pickRecommended,claimStatus,coverageOf,isStale,toMinor,MAX_PARALLEL,SCREEN_BATCH,PLAN_BATCH,VERIFY_BATCH,type Constraint,type Needs,type Stage,type RunState,type BranchState,type Counts} from '../../unified/explore-logic';
import {guardS01,guardS03,guardS05,guardS08,guardS11,duplicateOf,fingerprint,branchDraftSchema,independentCount,METHODS,type BranchDraft} from '../../unified/methods';
import {excerptFound} from '../../unified/url-guard';
import {priceFor,maxCost,maxTokensOf,estimateRange,moneyText} from '../../unified/budget-logic';
import {fill,translate,translateText} from '../../i18n/core';
import {CATALOG} from '../../i18n/catalog';
import {PROMPTS,PROMPT_METHODS,type PromptName} from '../../unified/explore-prompts';
import {demoOutput,DEMO_SEED} from '../../unified/explore-demo';
import {buildMarkdown,describeConstraint} from '../../unified/explore-report';
import * as X from '../../unified/explore-schemas';
import {guardDiagnosis,type Diagnosis} from '../../unified/explore-diagnose';
import {receiptEffect,scopeOf,type ReceiptData,type ClaimAfter,type ReceiptEffect} from '../../unified/receipt-logic';
import {guardConditions,conditionStatus,conditionNow,answeredStatus,answerCounts,timeCondition,standingRecord,scopeMismatch,exclusionText,quoteLink,type CondBasis,type CondAnswer,type Capacity,type EvidenceBasis,type RouteCondition} from '../../unified/route-view';
import {sourceGroups} from '../../unified/methods';
import {isOfficial,dateOnPage,supersededBy,gateCurrency,passagesFor,termsOf,ruleKey,PASSAGE_JOIN} from '../../unified/gate-logic';

const CONFIG_VERSION='explore-1.0.0';
const VERIFY_MONEY_NOTE='剩下的金额不够按最高可能费用核对来源，这些主张有来源但没有核对。';
const LABEL='这次探索';
/** v3 B02: how a one-sentence run takes a route-changing unknown it was not told (one fixed text, so it can be translated). */
const SYSTEM_ASSUME='（系统暂定，待核）还不知道：先把几种可能的情况都考虑进去，你补充后会更准。';
const nowMs=(c:Ctx)=>c.now?c.now():Date.now();
const MODEL=(c:Ctx)=>String(c.env.OPENAI_MODEL||'gpt-5.4-mini');
const PRE:readonly string[]=['draft','needs_critical_input','ready'];
const isTerminal=(s:string)=>(TERMINAL as readonly string[]).includes(s);
const chunk=<T>(xs:T[],n:number)=>{const out:T[][]=[];for(let i=0;i<xs.length;i+=n)out.push(xs.slice(i,i+n));return out;};
/** Run `fn` over `xs` with at most `n` in flight. */
async function pool<T,R>(xs:T[],n:number,fn:(x:T,i:number)=>Promise<R>):Promise<R[]>{
 const out:R[]=new Array(xs.length);let next=0;
 await Promise.all(Array.from({length:Math.min(n,xs.length)},async()=>{while(next<xs.length){const i=next++;out[i]=await fn(xs[i],i);}}));
 return out;
}
const provider=(c:Ctx)=>modelFor(c,{demo:r=>demoOutput(r.name,r.input)});
/** The person's things to avoid count as hard constraints of kind "avoid". */
export const allConstraints=(d:X.ExploreRun):Constraint[]=>[...d.constraints,...d.avoid.filter(a=>!d.constraints.some(k=>k.kind==='avoid'&&k.tag===a)).map((a,i)=>({id:'avoid-'+(i+1),kind:'avoid' as const,tag:a.slice(0,60),label:''}))];
const criticalOpen=(d:X.ExploreRun)=>(d.understanding?.missing??[]).filter(m=>m.critical&&!(d.answers[m.id]?.answer||d.answers[m.id]?.assume));
const preStartState=(d:X.ExploreRun):RunState=>!d.understanding?'draft':criticalOpen(d).length?'needs_critical_input':'ready';

// ——— records ———————————————————————————————————————————————————————————
const loadBranches=async(c:Ctx,runId:string)=>(await list<X.ExploreBranch>(c,KIND.branch,{parentId:runId,limit:2000})).sort((a,b)=>a.data.index-b.data.index);
const loadCandidates=async(c:Ctx,runId:string)=>(await list<X.ExploreCandidate>(c,KIND.candidate,{parentId:runId,limit:200,order:'asc'}));
const loadClaims=async(c:Ctx,runId:string)=>(await list<X.ExploreClaim>(c,KIND.claim,{parentId:runId,limit:500,order:'asc'}));
const loadEvidence=async(c:Ctx,runId:string)=>(await list<X.ExploreEvidence>(c,KIND.evidence,{parentId:runId,limit:1000,order:'asc'}));

/** The core methods a call carries out, each with its version and the original file it follows (v3 D2, 2026-11-14). */
const methodsOf=(name:PromptName)=>(PROMPT_METHODS[name]??[]).map(id=>({id,version:METHODS[id as keyof typeof METHODS]?.version??null,original:coreSkill(id)?.originalId??null}));
async function stateCounts(c:Ctx,runId:string){
 const r=await c.db.prepare('SELECT state,COUNT(*) n FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL GROUP BY state').bind(c.owner,KIND.branch,runId).all<{state:string;n:number}>();
 return Object.fromEntries(r.results.map(x=>[x.state,Number(x.n)])) as Partial<Record<BranchState,number>>;
}
/** The run's call log: every model call and search that was sent, with its duration. Persisted events, not memory. */
async function callLog(c:Ctx,runId:string){
 const r=await c.db.prepare("SELECT COALESCE(SUM(CASE WHEN type='call' AND json_extract(data,'$.ok')=0 THEN 1 ELSE 0 END),0) failed,COALESCE(SUM(CASE WHEN type='call' THEN COALESCE(json_extract(data,'$.n'),1) ELSE 0 END),0) calls,COALESCE(SUM(CASE WHEN type='search' THEN 1 ELSE 0 END),0) searches,COALESCE(SUM(CASE WHEN type='call' THEN COALESCE(json_extract(data,'$.ms'),0) ELSE 0 END),0) ms FROM u_events WHERE owner=? AND stream=? AND type IN ('call','search')").bind(c.owner,runId).first<any>();
 return{calls:Number(r?.calls??0),searches:Number(r?.searches??0),modelMs:Number(r?.ms??0),failed:Number((r as {failed?:number}|null)?.failed??0)};
}
async function liveCounts(c:Ctx,d:X.ExploreRun,runId:string){return countsFrom(d.requested,await stateCounts(c,runId),await callLog(c,runId));}

type More={create?:NewRec[];change?:Change[];extra?:NonNullable<Plan['extra']>;events?:[string,unknown][];op?:Plan['op'];audit?:Plan['audit']};
/** Change the run record: read, apply, write with a version check; on a conflict (another writer, e.g. a cancel request)
 *  read again and re-apply. Other records and events in `more` land in the same atomic write. */
async function updateRun(c:Ctx,id:string,mutate:(d:X.ExploreRun)=>X.ExploreRun|null,more:(d:X.ExploreRun)=>More=()=>({}),response?:(rec:Rec<X.ExploreRun>)=>unknown):Promise<{rec:Rec<X.ExploreRun>;replay?:unknown}>{
 for(let i=0;;i++){
  const rec=await need<X.ExploreRun>(c,KIND.run,id,LABEL);
  const next=mutate(structuredClone(rec.data));if(!next)return{rec};
  const m=more(next);
  try{
   const r=await commit(c,{create:m.create,change:[{rec,data:next,state:next.state},...(m.change??[])],extra:[...(m.extra??[]),...(m.events??[]).map(([ty,v])=>eventStmt(c,id,ty,v))],op:m.op,audit:m.audit},({changed})=>response?response(changed[0] as Rec<X.ExploreRun>):null);
   if(r.replayed)return{rec,replay:r.response};
   return{rec:r.changed[0] as Rec<X.ExploreRun>};
  }catch(e){if(e instanceof UnifiedError&&e.code==='VERSION_CONFLICT'&&i<5)continue;throw e;}
 }
}
async function refreshCounts(c:Ctx,id:string){
 const rec=await get<X.ExploreRun>(c,KIND.run,id);if(!rec)return;
 const counts=await liveCounts(c,rec.data,id);
 await updateRun(c,id,d=>JSON.stringify(d.counts)===JSON.stringify(counts)?null:{...d,counts},()=>({events:[['counts',counts]]}));
}
const log=(text:string):[string,unknown]=>['log',{text}];

// ——— model calls and limits ——————————————————————————————————————————————
type Sl={jobId:string;tag:string;heartbeat():Promise<boolean>;cancelled():Promise<boolean>};
const sliceOf=(job:JobRow,t:SliceTools):Sl=>({jobId:job.id,tag:job.id.slice(0,8)+'-s'+t.slice+'a'+job.attempts,heartbeat:()=>t.heartbeat(),cancelled:()=>t.cancelled()});
async function registeredCall(c:Ctx,runId:string,semantic:string,sl:Sl){if(c.demo)return false;return!!await c.db.prepare("SELECT id FROM u_ledger WHERE owner=? AND run_id=? AND call_key LIKE ? AND state!='released' LIMIT 1").bind(c.owner,runId,`${runId}:${semantic}:${sl.jobId.slice(0,8)}-%`).first();}
type Fail={ok:false;kind:'stop'|'batch'|'cancelled'|'lost';code:string;message:string};
type Got<T>={ok:true;value:T}|Fail;
const STOP=new Set(['PROVIDER_UNAVAILABLE','BUDGET_EXCEEDED','BUDGET_UNCONFIGURED','PRICE_MISSING','DEMO_ONLY','FORBIDDEN']);
/** One structured model call. Checks cancellation and the lease before sending; logs every call that was sent. A rate
 *  limit is thrown so the job retries with backoff; a missing provider or exhausted money stops the run; a malformed
 *  output fails only its batch. */
async function callModel<T>(c:Ctx,runId:string,sl:Sl,p:{key:string;name:PromptName;input:unknown;json:Record<string,unknown>;schema:z.ZodTypeAny;maxOutput:number}):Promise<Got<T>>{
 if(await sl.cancelled())return{ok:false,kind:'cancelled',code:'CANCELLED',message:'已取消。'};
 if(!await sl.heartbeat())return{ok:false,kind:'lost',code:'LEASE_LOST',message:''};
 if(!(await(await import('./workspace-exploration')).workspaceExploreAccess(c,(await need<X.ExploreRun>(c,KIND.run,runId)).data)).active){await finishCancelled(c,runId,false,true);return{ok:false,kind:'cancelled',code:'SOURCE_CHANGED',message:'资料或目标已变化，请按最新情况继续对话。'};}
 if(await registeredCall(c,runId,p.key,sl))return{ok:false,kind:'stop',code:'USAGE_UNCONFIRMED',message:'AI 请求结果尚未确认，没有自动重发。请先查看用量记录。'};
 const t0=Date.now();
 // the run's own amount goes with every call, so the reservation (and a repair's) is refused past it
 const cap=(await get<X.ExploreRun>(c,KIND.run,runId))?.data.budget.money??null;
 try{
  const own=p.input as {question?:unknown;statement?:unknown;decide?:unknown};
  const methodRequest=[own?.question,own?.statement,own?.decide].filter(x=>typeof x==='string').join('\n');
  const guidance=['plans','diagnose','review'].includes(p.name)?breakthroughGuidance(methodRequest,p.name==='plans'?'paths':p.name==='diagnose'?'diagnose':'review'):'';
  const r=await provider(c).generateStructured<T>({callKey:`${runId}:${p.key}:${sl.tag}`,runId,jobId:sl.jobId,name:'explore_'+p.name,system:PROMPTS[p.name]+guidance,input:p.input,jsonSchema:p.json,schema:p.schema as unknown as ZodType<T>,maxOutput:p.maxOutput,cap});
  await appendEvent(c,runId,'call',{name:p.name,ms:Date.now()-t0,ok:true,n:r.repaired?2:1,methods:methodsOf(p.name)});
  if(!await sl.heartbeat())return{ok:false,kind:'lost',code:'LEASE_LOST',message:''};
  return{ok:true,value:r.value};
 }catch(e){
  const u=e instanceof UnifiedError?e:null;const code=u?.code??'INTERNAL';
  if(code==='VALIDATION_FAILED'||code==='RATE_LIMITED'||u?.detail?.unknown===true)await appendEvent(c,runId,'call',{name:p.name,ms:Date.now()-t0,ok:false,n:code==='VALIDATION_FAILED'&&!u?.detail?.repairRefused?2:1,code,methods:methodsOf(p.name)});
  if(code==='RATE_LIMITED')throw e;
  if(u&&STOP.has(code))return{ok:false,kind:'stop',code,message:u.message};
  if(u&&(code==='VALIDATION_FAILED'||code==='STATE_CONFLICT'))return{ok:false,kind:'batch',code,message:u.message};
  throw e;
 }
}
// Admission must not let a wave through that the reservations inside it would refuse (a refusal stops the run), so each
// call is bounded with the longest prompt and the largest schema any exploration call sends: never below the provider's
// own reservation for that call (2026-11-15).
const LONGEST=<T,>(xs:T[],size:(x:T)=>number)=>xs.reduce((a,b)=>size(b)>size(a)?b:a);
const FRAME_TOKENS=callMaxInput(LONGEST(Object.values(PROMPTS) as string[],p=>maxTokensOf(p)),'',LONGEST([X.understandJson,X.dimensionsJson,X.branchesJson,X.screenJson,X.queriesJson,X.verifyJson,X.diagnoseJson,X.planJson,X.reviewJson] as Record<string,unknown>[],j=>maxTokensOf(j)));
// Account for the complete bounded method supplement before a wave starts.
const METHOD_TOKENS=maxTokensOf(String.fromCodePoint(0x754c).repeat(BREAKTHROUGH_GUIDANCE_LIMIT));
const callBound=(input:unknown)=>FRAME_TOKENS+METHOD_TOKENS+maxTokensOf(input);
/** How many of the planned calls (or searches) may still be sent: deadline, call and search counts, and this run's money
 *  cap against what is already held plus each call's largest possible cost. Checked before a wave is dispatched. */
async function admit(c:Ctx,runId:string,d:X.ExploreRun,kind:'call'|'search',ests:{input:unknown;maxOutput:number}[]):Promise<{n:number;stop:{code:string;message:string}|null}>{
 if(d.deadlineAt&&nowMs(c)>Date.parse(d.deadlineAt))return{n:0,stop:{code:'DEADLINE',message:'到了这次探索设定的截止时间。'}};
 const used=await callLog(c,runId);let n=ests.length,stop:{code:string;message:string}|null=null;
 if(kind==='call'){const left=d.budget.maxCalls-used.calls;if(left<n){n=Math.max(0,left);stop={code:'CALL_LIMIT',message:fill('模型调用次数达到这次探索的上限（{n} 次）。',{n:d.budget.maxCalls})};}}
 else{const left=d.budget.maxSearches-used.searches;if(left<n){n=Math.max(0,left);stop={code:'SEARCH_LIMIT',message:fill('检索次数达到这次探索的上限（{n} 次）。',{n:d.budget.maxSearches})};}}
 if(!c.demo&&n>0){
  // Money (2026-11-15): the tighter of this run's own amount (when set) and the deployer's per-run and monthly limits —
  // the provider refuses a reservation past any of them, so a wave sized here never meets a refusal inside it. Each
  // call counts at the largest cost it can have; a wave that does not fit whole is sent in smaller parts, the rest
  // waits for the next slice, when the calls sent now have settled at their real cost. The run stops only when not
  // even one call fits.
  const {value:cfg}=await budgetConfig(c);const p=priceFor(cfg,MODEL(c));
  const runCap=Math.min(d.budget.money??Infinity,cfg.runLimit??Infinity),monthCap=cfg.monthlyLimit??Infinity;
  if(p&&(runCap<Infinity||monthCap<Infinity)){
   const cost=(e:{input:unknown;maxOutput:number})=>kind==='search'?maxCost(p,searchCallMaxInput(String(e.input??'')),SEARCH_MAX_OUTPUT,SEARCH_TOOL_CALLS):maxCost(p,callBound(e.input),e.maxOutput);
   const h=await held(c,runId);let run=h.run,month=h.month,k=0;
   for(const e of ests.slice(0,n)){const x=cost(e);if(run+x>runCap||month+x>monthCap)break;run+=x;month+=x;k++;}
   if(k<n){n=k;
    if(!k){const x=cost(ests[0]);stop=h.run+x<=runCap?{code:'BUDGET_EXCEEDED',message:'本月的金额上限已经用完。'}
     :{code:'BUDGET_EXCEEDED',message:fill('这次探索的金额上限（{limit}）不够再发起新的调用。',{limit:moneyText(runCap,cfg.currency)})};}}
  }
 }
 return{n,stop};
}
/** Stop new work: the run goes on to merge and deliver what exists. */
async function stopRun(c:Ctx,id:string,reason:{code:string;message:string}){
 await updateRun(c,id,d=>d.stopReason||isTerminal(d.state)?null:{...d,stopReason:{...reason,at:at(c)}},()=>({events:[log(fill('停止新的工作：{reason}',{reason:reason.message}))]}));
}
async function toStage(c:Ctx,id:string,stage:Stage,more:(d:X.ExploreRun)=>More=()=>({}),patch:(d:X.ExploreRun)=>X.ExploreRun=d=>d){
 await updateRun(c,id,d=>isTerminal(d.state)?null:{...patch(d),stage,state:STAGE_STATE[stage]},d=>{const m=more(d);return{...m,events:[...(m.events??[]),['stage',{stage}],['state',{state:STAGE_STATE[stage]}]]};});
 await refreshCounts(c,id);
}

// ——— context for the model ————————————————————————————————————————————————
function context(d:X.ExploreRun){
 return{question:d.question,statement:d.statement.slice(0,3000),decide:d.understanding?.decide??'',
  situation:(d.situation??[]).filter(s=>s.kind!=='inference'||s.important||s.confirmed).slice(0,30).map(s=>({kind:s.kind,text:s.text,confirmed:s.confirmed})),
  answers:(d.understanding?.missing??[]).map(m=>({question:m.text,answer:d.answers[m.id]?.answer??null,assumption:d.answers[m.id]?.answer?null:(d.answers[m.id]?.assume??m.assumption)})).filter(x=>x.answer||x.assumption),
  hard_constraints:allConstraints(d).map(k=>k.label||describeConstraint(k,fill)),avoid:d.avoid,resources:d.resources,compare:d.understanding?.compare??[]};
}
/** What the person said themself: their own words, or an item they confirmed or edited (a quote from an uploaded
 *  document is a source, not them). */
const statedByPerson=(s:X.SituationItem)=>s.confirmed||s.editedByUser||(s.source.type==='user'&&!!s.source.quote);
const FACT_KINDS=new Set(['fact','constraint','preference','self_judgment']);
/** What route conditions may rest on (v3 Q01): this run's claims as they stand, and the person's statements. */
const basisOf=(d:X.ExploreRun,claims:{id:string;status:string;conflict?:boolean}[]):CondBasis=>({claims:new Map(claims.map(x=>[x.id,x.status==='contradicted'&&x.conflict?'conflict':x.status])),facts:new Map((d.situation??[]).filter(s=>FACT_KINDS.has(s.kind)).map(s=>[s.id,statedByPerson(s)]))});
async function materialsFor(c:Ctx,d:X.ExploreRun,budget:number){
 if(d.snapshotId){const snap=await get<SnapshotData>(c,KIND.snapshot,d.snapshotId);if(snap)return snapshotText(c,snap.data,budget);}
 try{const ctx=await caseContext(c,d.caseId);const mats=ctx.materials.filter((m:any)=>m.parse.state==='parsed').map((m:any)=>({id:m.id,title:m.title,hash:'',chars:0}));
  return snapshotText(c,{caseId:d.caseId,purpose:'',facts:[],materials:mats,hash:''},budget);}catch{return[];}
}
const planCurrency=(c:Ctx,d:X.ExploreRun)=>(allConstraints(d).find(k=>k.kind==='budget_max'||k.kind==='income_floor') as any)?.currency??(c.lang==='ja'?'JPY':c.lang==='en'?'USD':'CNY');

// ——— S01: understanding ————————————————————————————————————————————————————
/** Numbers in the person's words, with 万 / 千 / k read as multipliers ("5万" → 50000, "1,200" → 1200). The two
 *  characters are written as code points: they are not interface text. */
const WAN=String.fromCharCode(0x4e07),QIAN=String.fromCharCode(0x5343);
function numbersIn(text:string):number[]{
 const out:number[]=[];for(const m of text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(万|千|k|K)?/g)){const v=Number(m[1].replace(/,/g,''));if(Number.isFinite(v))out.push(v*(m[2]===WAN?10000:m[2]===QIAN||m[2]==='k'||m[2]==='K'?1000:1));}
 return out;
}
/** A suggested limit is grounded when its number (or the year of its date) appears in what the person wrote. */
function groundedIn(sg:X.UnderstandOut['constraint_suggestions'][number],text:string):boolean{
 const ns=numbersIn(text);const has=(v:number|null)=>v!==null&&ns.some(n=>Math.abs(n-v)<1e-9);
 if(sg.kind==='budget_max'||sg.kind==='income_floor')return has(sg.amount);
 if(sg.kind==='weekly_hours_max')return has(sg.hours);
 if(sg.kind==='deadline')return!!sg.date&&/^\d{4}/.test(sg.date)&&text.includes(sg.date.slice(0,4));
 return false;
}
function toConstraint(sg:X.UnderstandOut['constraint_suggestions'][number],i:number):Constraint|null{
 const id='sg'+(i+1),label=sg.label;const cur=(sg.currency??'').toUpperCase();
 const raw=sg.kind==='budget_max'?{id,kind:sg.kind,amount:sg.amount===null?NaN:toMinor(sg.amount,cur),currency:cur,label}
  :sg.kind==='weekly_hours_max'?{id,kind:sg.kind,hours:sg.hours,label}
  :sg.kind==='deadline'?{id,kind:sg.kind,date:sg.date,label}
  :sg.kind==='income_floor'?{id,kind:sg.kind,amount:sg.amount===null?NaN:toMinor(sg.amount,cur),currency:cur,per:sg.per??'month',label}
  :sg.kind==='eligibility'?{id,kind:sg.kind,requirement:sg.requirement,status:'unknown',label}
  :{id,kind:sg.kind,tag:sg.tag??label.slice(0,60),label};
 const p=constraintSchema.safeParse(raw);return p.success?p.data:null;
}
async function doUnderstand(c:Ctx,run:Rec<X.ExploreRun>,sl:Sl):Promise<{ok:true;patch:Partial<X.ExploreRun>}|Fail>{
 const d=run.data;const mats=await materialsFor(c,d,60000);
 const answered=(d.understanding?.missing??[]).map(m=>d.answers[m.id]?.answer).filter(Boolean) as string[];
 const input={statement:d.statement,title:d.title,resources:d.resources,avoid:d.avoid,constraints:allConstraints(d).map(k=>k.label||describeConstraint(k,fill)),answers:answered,
  // 2026-11-16 (review after the real run): 12,000 characters shared fairly, so a later material is not left out
  materials:fairCut(mats,12000).map(m=>({material_id:m.id,title:m.title,text:m.text})).filter(m=>m.text)};
 const r=await callModel<X.UnderstandOut>(c,run.id,sl,{key:'understand',name:'understand',input,json:X.understandJson,schema:X.understandOut,maxOutput:4000});
 if(!r.ok)return r;
 const v=r.value;
 const userText=[d.statement,d.resources,...d.avoid,...answered].join('\n');
 const raw={items:v.items.filter(i=>i.text).map(i=>({text:i.text,kind:i.kind,source:{type:i.source_type,...(i.quote?{quote:i.quote}:{}),...(i.material_id?{materialId:i.material_id}:{})},important:i.important}))};
 const g=guardS01(raw,{user:userText,materials:Object.fromEntries(mats.map(m=>[m.id,m.text]))});
 const situation:X.SituationItem[]=g.value.items.map((it,k)=>({id:'s'+(k+1),text:it.text,kind:it.kind,source:{type:it.source.type,...(it.source.quote?{quote:it.source.quote}:{}),...(it.source.materialId?{materialId:it.source.materialId}:{})},important:!!it.important,confirmed:false,editedByUser:false}));
 let critical=0;const notes=g.notes.map(n=>n.message);
 const missing:X.MissingItem[]=v.missing.filter(m=>m.text).map((m,k)=>{let crit=m.critical;if(crit&&++critical>3){crit=false;notes.push(fill('「{text}」改为带着假设探索：一次最多问 3 个关键问题。',{text:m.text}));}
  return{id:'m'+(k+1),text:m.text,critical:crit,why:m.why,assumption:crit?null:(m.assumption??'先按未知处理，结果里会说明影响。')};});
 const have=allConstraints(d);
 const suggestions=v.constraint_suggestions.map(toConstraint).filter((x):x is Constraint=>!!x).filter(s=>!have.some(k=>k.kind===s.kind&&JSON.stringify({...k,id:'',label:''})===JSON.stringify({...s,id:'',label:''})));
 // v3 B02 (D2 review): which suggested limits can be found in the person's own words — their number (budget, income,
 // weekly hours) or their year (deadline). Only these are adopted without asking; the rest wait for the person.
 const grounded=v.constraint_suggestions.map((sg,i)=>groundedIn(sg,userText)?'sg'+(i+1):null).filter((x):x is string=>!!x);
 return{ok:true,patch:{situation,situationNotes:g.notes,notes:[...d.notes,...notes.filter(n=>!g.notes.some(x=>x.message===n))],
  understanding:{decide:v.decide||d.question,constraints:v.hard_constraints,compare:v.compare,missing},suggestions,groundedSuggestions:grounded,
  title:d.title||v.title||d.statement.slice(0,30),question:d.title?d.question:(v.title||d.question),understandState:'done',understandError:null}};
}

// ——— stages ————————————————————————————————————————————————————————————
type Step='continue'|'done'|'cancelled'|'lost';
const failStep=async(c:Ctx,id:string,f:Fail,batchNote?:string):Promise<Step|null>=>{
 if(f.kind==='lost')return'lost';
 if(f.kind==='cancelled')return'continue';
 if(f.kind==='stop'){await stopRun(c,id,f);return'continue';}
 if(batchNote)await updateRun(c,id,d=>({...d,notes:[...d.notes,batchNote]}),()=>({events:[log(batchNote)]}));
 return null;
};

async function stageUnderstand(c:Ctx,run:Rec<X.ExploreRun>,sl:Sl):Promise<Step>{
 if(run.data.understanding){await toStage(c,run.id,'expand');return'continue';}
 const adm=await admit(c,run.id,run.data,'call',[{input:{statement:run.data.statement,resources:run.data.resources},maxOutput:4000}]);if(!adm.n){await stopRun(c,run.id,adm.stop!);return'continue';}
 const r=await doUnderstand(c,run,sl);
 if(!r.ok){const s=await failStep(c,run.id,r,'处境理解的输出不合格，没有采用。');if(s)return s;await stopRun(c,run.id,{code:'VALIDATION_FAILED',message:'处境理解没有完成，无法继续展开路线。'});return'continue';}
 const after={...run.data,...r.patch};
 // v3 B02: a one-sentence start does not stop. Route-changing unknowns are taken provisionally (the understanding guard
 // keeps the model from guessing them, so the run considers several possible answers) and marked 待核; the limits the
 // person stated in their own words (budget, deadline, income floor, …) become the run's hard conditions at once, so the
 // routes are screened against them. Both are listed, and can be changed after the run in a new version.
 if(after.firstRound==='continue'){
  const open=criticalOpen(after);const answers={...after.answers};
  for(const m of open)answers[m.id]={answer:null,assume:SYSTEM_ASSUME,at:at(c),auto:true};
  const ok=new Set(r.patch.groundedSuggestions??[]);const all=r.patch.suggestions??[];const adopted=all.filter(k=>ok.has(k.id)),waiting=all.filter(k=>!ok.has(k.id));const events:[string,unknown][]=[];
  if(open.length)events.push(log(fill('有 {n} 个会改变路线的条件还不知道：先把几种可能的情况都考虑进去继续推演，结果里标为待核；跑完以后可以补充，生成新版本。',{n:open.length})));
  if(adopted.length)events.push(log(fill('按你说的话整理出 {n} 条硬条件，已经用来筛选路线：{list}。跑完以后可以在新版本里修改。',{n:adopted.length,list:adopted.map(k=>k.label).join('；')})));
  if(waiting.length)events.push(log(fill('还有 {n} 条可能的条件在你的原话里核对不到具体数字或日期，没有当作硬条件：{list}。',{n:waiting.length,list:waiting.map(k=>k.label).join('；')})));
  await toStage(c,run.id,'expand',()=>({events}),d=>({...d,...r.patch,answers,constraints:[...d.constraints,...adopted.filter(k=>!d.constraints.some(x=>x.id===k.id))],suggestions:waiting}));
  return'continue';
 }
 if(criticalOpen(after).length){
  await updateRun(c,run.id,d=>({...d,...r.patch,state:'needs_critical_input'}),()=>({events:[['state',{state:'needs_critical_input'}],log('有会改变路线筛选的关键信息缺失，先请你回答，再继续。')]}));
  return'done';
 }
 await toStage(c,run.id,'expand',()=>({}),d=>({...d,...r.patch}));
 return'continue';
}

const toDraft=(b:X.ExploreBranch|BranchDraft):BranchDraft=>'key_resources' in b?b:{title:b.title,hypothesis:b.hypothesis,mechanism:b.mechanism,key_resources:b.keyResources,tradeoff:b.tradeoff,premise:b.premise,dimension:b.dimension,questions:b.questions};
/** Duplicates in index order: each branch against the earlier branches that are not duplicates themselves. */
function duplicatesOf(items:{id:string;draft:BranchDraft}[]){
 const kept:{id:string;fp:ReturnType<typeof fingerprint>}[]=[];const marks=new Map<string,{of:string;score:number}>();
 for(const x of items){const d=duplicateOf(x.draft,kept.map(k=>k.fp));if(d.index>=0)marks.set(x.id,{of:kept[d.index].id,score:Math.round(d.score*1000)/1000});else kept.push({id:x.id,fp:fingerprint(x.draft)});}
 return marks;
}
function laterCalls(requested:number,generated:number,maxSearches:number){const k=researchSize(requested),kv=maxSearches>0?Math.min(k,maxSearches):0;return Math.ceil(generated*0.9/SCREEN_BATCH)+(maxSearches>0?1:0)+Math.ceil(kv*2/VERIFY_BATCH)+Math.ceil(k/PLAN_BATCH)+1;}

async function stageExpand(c:Ctx,run:Rec<X.ExploreRun>,sl:Sl):Promise<Step>{
 const d=run.data;
 if(!d.dims){
  const a=await admit(c,run.id,d,'call',[{input:context(d),maxOutput:3000}]);if(!a.n){await stopRun(c,run.id,a.stop!);return'continue';}
  const r=await callModel<z.output<typeof X.dimensionsOut>>(c,run.id,sl,{key:'dims',name:'dimensions',input:context(d),json:X.dimensionsJson,schema:X.dimensionsOut,maxOutput:3000});
  let dims:{name:string;why:string}[]=[],goals:X.ExploreRun['goals']=[],probes:X.ExploreRun['probes']=[];const notes:string[]=[];
  if(r.ok){const g=guardS11({goal_hypotheses:r.value.goal_hypotheses,probes:r.value.probes});dims=r.value.dimensions.filter(x=>x.name);goals=g.value.goal_hypotheses;probes=g.value.probes.map(p=>({action:p.action,reversible:p.reversible,cost:p.cost}));notes.push(...g.notes.map(n=>n.message));}
  else{const s=await failStep(c,run.id,r);if(s)return s;notes.push('策略维度没有生成成功，改为按任务理解里的比较方面展开。');}
  if(!dims.length)dims=(d.understanding?.compare.length?d.understanding.compare:['综合']).map(n=>({name:n.slice(0,60),why:''}));
  dims=dims.filter((x,i)=>dims.findIndex(y=>y.name===x.name)===i).slice(0,10);
  const batches=planBatches(d.requested,dims.map(x=>x.name));
  await updateRun(c,run.id,x=>({...x,dims,goals,probes,expand:{batches,done:[],failed:[],waves:0,stopped:null},notes:[...x.notes,...notes]}),
   ()=>({events:[...notes.map(log),log(fill('展开 {n} 个策略维度，计划分 {b} 批生成，每批最多 25 个分支。',{n:dims.length,b:batches.length}))]}));
  return'continue';
 }
 const ex=d.expand!;
 const pending=ex.batches.filter(b=>!ex.done.includes(b.no)&&!ex.failed.includes(b.no));
 const branches=await loadBranches(c,run.id);
 if(!pending.length||ex.stopped){
  const note=!ex.stopped&&branches.length<d.requested?fill('计划 {requested} 个分支，实际生成 {generated} 个：没有为凑数量重复生成。',{requested:d.requested,generated:branches.length}):null;
  await toStage(c,run.id,'dedupe',()=>({events:note?[log(note)]:[]}),x=>note?{...x,notes:[...x.notes,note]}:x);return'continue';
 }
 // keep enough calls for screening, research, plans and review
 const used=await callLog(c,run.id);const room=d.budget.maxCalls-used.calls-laterCalls(d.requested,branches.length+pending.slice(0,MAX_PARALLEL).reduce((n,b)=>n+b.size,0),d.budget.maxSearches);
 // With no branch yet, one batch is worth more than reserved later calls: generate it if a plan call still fits after it.
 const take=Math.min(MAX_PARALLEL,pending.length,Math.max(0,room,!branches.length&&d.budget.maxCalls-used.calls>=2?1:0));
 if(take<1){
  const note=fill('为后面的筛选、查证和比较保留调用次数，停止扩展：计划 {requested} 个，已生成 {generated} 个。',{requested:d.requested,generated:branches.length});
  await updateRun(c,run.id,x=>({...x,expand:{...x.expand!,stopped:{why:'budget',note}}}),()=>({events:[log(note)]}));return'continue';
 }
 const wave=pending.slice(0,take);
 const all=branches.map(b=>({title:b.data.title,mechanism:b.data.mechanism,dimension:b.data.dimension,duplicate:b.data.state==='duplicate'}));
 const ctx=context(d);
 const inputs=wave.map(b=>({...ctx,dimensions:d.dims,focus:b.dims,count:b.size,batch:b.no,
  existing:all.filter(x=>!x.duplicate&&b.dims.includes(x.dimension)).slice(-40).map(x=>({title:x.title,mechanism:x.mechanism})),existing_titles:all.filter(x=>!x.duplicate).slice(-120).map(x=>x.title)}));
 const a=await admit(c,run.id,d,'call',inputs.map((input,i)=>({input,maxOutput:Math.min(16000,600*wave[i].size+500)})));
 if(!a.n){await stopRun(c,run.id,a.stop!);return'continue';}
 const res=await pool(wave.slice(0,a.n),MAX_PARALLEL,(b,i)=>callModel<z.output<typeof X.branchesOut>>(c,run.id,sl,{key:'expand-'+b.no,name:'branches',input:inputs[i],json:X.branchesJson,schema:X.branchesOut,maxOutput:Math.min(16000,600*b.size+500)}));
 if(res.some(r=>!r.ok&&r.kind==='lost'))return'lost';
 const okNos:number[]=[],failNos:number[]=[],notes:string[]=[];const created:NewRec[]=[];let stop:Fail|null=a.stop&&a.n<wave.length?{ok:false,kind:'stop',...a.stop}:null;
 let index=branches.length?branches[branches.length-1].data.index+1:0;const newItems:{id:string;draft:BranchDraft}[]=[];
 res.forEach((r,i)=>{const b=wave[i];
  if(!r.ok){if(r.kind==='stop')stop=stop??r;else if(r.kind==='batch'){failNos.push(b.no);notes.push(fill('第 {no} 批分支的输出不合格，没有采用。',{no:b.no}));}return;}
  okNos.push(b.no);let bad=0;
  r.value.branches.slice(0,b.size).forEach((raw,j)=>{const p=branchDraftSchema.safeParse({...raw,dimension:raw.dimension||b.dims[0]||''});if(!p.success){bad++;return;}
   const id=`${run.id}-b${b.no}-${j}`;newItems.push({id,draft:p.data});
   created.push({kind:KIND.branch,id,parentId:run.id,caseId:d.caseId,state:'generated',data:{runId:run.id,parentId:null,index:index++,title:p.data.title,hypothesis:p.data.hypothesis,mechanism:p.data.mechanism,keyResources:p.data.key_resources,tradeoff:p.data.tradeoff,premise:p.data.premise,dimension:p.data.dimension,questions:p.data.questions,state:'generated',duplicateOf:null,similarity:null,rejection:null,evidenceIds:[],skillVersionId:null,callKey:`${run.id}:expand-${b.no}:${sl.tag}`,batch:b.no,fit:null,screen:null,screenTried:false,draftTried:false,candidateId:null,method:'S07@1.0.0'} satisfies X.ExploreBranch});});
  if(bad)notes.push(fill('第 {no} 批有 {n} 个分支缺少必要字段，没有采用。',{no:b.no,n:bad}));
 });
 // novelty of this wave against everything before it
 const marks=duplicatesOf([...branches.map(b=>({id:b.id,draft:toDraft(b.data)})),...newItems]);
 const waveUnique=newItems.filter(x=>!marks.has(x.id)).length;
 const generated=branches.length+newItems.length;
 const why=okNos.length||!failNos.length?expansionStop({generated,requested:d.requested,waveNew:newItems.length,waveUnique,waves:ex.waves+1}):null;
 const stopped=why?{why,note:why==='enough'?fill('已生成 {n} 个分支，达到计划容量。',{n:generated}):fill('第 {wave} 轮新增 {added} 个分支，其中只有 {unique} 个不重复，停止扩展：不为凑数量重复生成。',{wave:ex.waves+1,added:newItems.length,unique:waveUnique})}:null;
 await updateRun(c,run.id,x=>({...x,expand:{...x.expand!,done:[...x.expand!.done,...okNos],failed:[...x.expand!.failed,...failNos],waves:x.expand!.waves+1,stopped:x.expand!.stopped??stopped},notes:[...x.notes,...notes,...(stopped&&stopped.why==='novelty'?[stopped.note]:[])]}),
  ()=>({create:created,events:[['branch',{wave:ex.waves+1,added:newItems.length,unique:waveUnique}],...notes.map(log),...(stopped?[log(stopped.note)]:[])]}));
 if(stop)await stopRun(c,run.id,stop);
 await refreshCounts(c,run.id);
 return'continue';
}

async function stageDedupe(c:Ctx,run:Rec<X.ExploreRun>):Promise<Step>{
 const bs=await loadBranches(c,run.id);
 const marks=duplicatesOf(bs.map(b=>({id:b.id,draft:toDraft(b.data)})));
 const todo=bs.filter(b=>b.data.state==='generated'&&marks.has(b.id)).slice(0,100);
 if(todo.length){
  await commit(c,{change:todo.map(b=>{const m=marks.get(b.id)!;return{rec:b,state:'duplicate',data:{...b.data,state:'duplicate' as const,duplicateOf:m.of,similarity:m.score}};})});
  await refreshCounts(c,run.id);return'continue';
 }
 const dup=bs.filter(b=>b.data.state==='duplicate').length+0;
 await toStage(c,run.id,'screen',()=>({events:[log(fill('去重完成：{n} 个分支与前面的分支实质相同，单独计数，不算作不同路线。',{n:dup}))]}));
 return'continue';
}

const compact=(b:Rec<X.ExploreBranch>)=>({id:b.id,title:b.data.title,mechanism:b.data.mechanism,key_resources:b.data.keyResources,tradeoff:b.data.tradeoff,premise:b.data.premise,dimension:b.data.dimension});
async function stageScreen(c:Ctx,run:Rec<X.ExploreRun>,sl:Sl):Promise<Step>{
 const d=run.data;const bs=await loadBranches(c,run.id);const cons=allConstraints(d);
 const gen=bs.filter(b=>b.data.state==='generated');
 // 1 rule pre-check on numbers the branch states itself
 const ruled:{b:Rec<X.ExploreBranch>;reason:string}[]=[];
 for(const b of gen){if(b.data.screen)continue;const r=ruleScreen(b.data,cons);if(r)ruled.push({b,reason:fill(r.reason,r.vars)});if(ruled.length>=100)break;}
 if(ruled.length){
  await commit(c,{change:ruled.map(({b,reason})=>({rec:b,state:'screened_out',data:{...b.data,state:'screened_out' as const,screen:{by:'rule' as const,reason},rejection:reason}})),extra:[eventStmt(c,run.id,'log',{text:fill('按分支自己写明的数字排除了 {n} 个违反硬约束的分支。',{n:ruled.length})})]});
  await refreshCounts(c,run.id);return'continue';
 }
 // 2 light model screening
 const pending=gen.filter(b=>!b.data.screenTried);
 if(!pending.length){await toStage(c,run.id,'research');return'continue';}
 const ctx={question:d.question,decide:d.understanding?.decide??'',hard_constraints:cons.map(k=>k.label||describeConstraint(k,fill)),avoid:d.avoid,situation:context(d).situation};
 const batches=chunk(pending,SCREEN_BATCH).slice(0,MAX_PARALLEL).map(xs=>({xs,input:{...ctx,branches:xs.map(compact)}}));
 const a=await admit(c,run.id,d,'call',batches.map(b=>({input:b.input,maxOutput:80*b.xs.length+400})));
 if(!a.n){await stopRun(c,run.id,a.stop!);return'continue';}
 let stop:Fail|null=null;const notes:string[]=[];
 const res=await pool(batches.slice(0,a.n),MAX_PARALLEL,async(b,i)=>{
  const r=await callModel<z.output<typeof X.screenOut>>(c,run.id,sl,{key:`screen-${b.xs[0].data.index}`,name:'screen',input:b.input,json:X.screenJson,schema:X.screenOut,maxOutput:80*b.xs.length+400});
  if(!r.ok){if(r.kind==='stop')stop=r;if(r.kind!=='batch')return r.kind;
   notes.push(fill('一批 {n} 个分支的筛选输出不合格，这些分支没有筛选。',{n:b.xs.length}));
   await commit(c,{change:b.xs.map(x=>({rec:x,data:{...x.data,screenTried:true}}))});return'batch';}
  const by=new Map(r.value.results.map(x=>[x.branch_id,x]));
  await commit(c,{change:b.xs.map(x=>{const v=by.get(x.id);
   if(!v)return{rec:x,data:{...x.data,screenTried:true}};
   if(v.verdict==='out')return{rec:x,state:'screened_out',data:{...x.data,state:'screened_out' as const,screenTried:true,fit:v.fit,screen:{by:'model' as const,reason:v.reason},rejection:v.reason}};
   return{rec:x,state:'evaluated',data:{...x.data,state:'evaluated' as const,screenTried:true,fit:v.fit,screen:{by:'model' as const,reason:v.reason}}};}),
   extra:[eventStmt(c,run.id,'log',{text:fill('筛选了 {n} 个分支：保留 {kept} 个，排除 {out} 个。',{n:b.xs.length,kept:b.xs.filter(x=>by.get(x.id)?.verdict==='keep').length,out:b.xs.filter(x=>by.get(x.id)?.verdict==='out').length})})]});
  return'ok';
 });
 if(res.includes('lost'))return'lost';
 if(notes.length)await updateRun(c,run.id,x=>({...x,notes:[...x.notes,...notes]}),()=>({events:notes.map(log)}));
 if(stop)await stopRun(c,run.id,stop);else if(a.stop&&a.n<batches.length)await stopRun(c,run.id,a.stop);
 await refreshCounts(c,run.id);
 return'continue';
}

async function stageResearch(c:Ctx,run:Rec<X.ExploreRun>,sl:Sl):Promise<Step>{
 const d=run.data;
 if(!d.researchIds){
  const bs=await loadBranches(c,run.id);const ev=bs.filter(b=>b.data.state==='evaluated');
  const pick=pickForResearch(ev.map(b=>({id:b.id,fit:b.data.fit,dimension:b.data.dimension,index:b.data.index})),researchSize(d.requested));
  const recs=new Map(bs.map(b=>[b.id,b]));
  const note=pick.length?fill('选出 {n} 个分支做深入查证：每个策略维度先选一个，再按契合度补足。',{n:pick.length}):'没有通过筛选的分支，跳过查证和路线比较。';
  await updateRun(c,run.id,x=>({...x,researchIds:pick.map(p=>p.id),queriesDone:!pick.length}),()=>({change:pick.map(p=>{const b=recs.get(p.id)!;return{rec:b,state:'kept',data:{...b.data,state:'kept' as const}};}),events:[log(note)]}));
  if(!pick.length)await toStage(c,run.id,'merge');else await refreshCounts(c,run.id);
  return'continue';
 }
 if(!d.queriesDone){
  const kept=(await loadBranches(c,run.id)).filter(b=>d.researchIds!.includes(b.id));
  const input={question:d.question,hard_constraints:allConstraints(d).map(k=>k.label||describeConstraint(k,fill)),branches:kept.map(b=>({...compact(b),questions:b.data.questions}))};
  let items:{branchId:string;claims:{text:string;conditions:string;query:string;check?:'public'|'private';gate_rule?:string|null;person_conditions?:string[]}[]}[]=[];let note:string|null=null;
  // No searches allowed: a query plan would be a paid call with nothing to use it for (2026-11-12 live retest). The
  // premises below become the claims to check, marked as not searched.
  if(d.budget.maxSearches<=0)note='这次不做网页检索：把每个分支的成立前提列为待核对的主张。';
  else{
  // room for a gate on every branch as well (a cut-off plan falls back to premises, without any gate)
  const qMax=Math.min(8000,700*kept.length+1000);
  const a=await admit(c,run.id,d,'call',[{input,maxOutput:qMax}]);if(!a.n){await stopRun(c,run.id,a.stop!);return'continue';}
  const r=await callModel<z.output<typeof X.queriesOut>>(c,run.id,sl,{key:'queries',name:'queries',input,json:X.queriesJson,schema:X.queriesOut,maxOutput:qMax});
  if(r.ok)items=r.value.items.filter(x=>kept.some(b=>b.id===x.branch_id)).map(x=>({branchId:x.branch_id,claims:x.claims.filter(cl=>cl.text&&(cl.query||cl.check==='private'))}));
  else{const s=await failStep(c,run.id,r);if(s)return s;note='检索计划的输出不合格，改用每个分支的成立前提作为待查主张。';}
  }
  // a branch with no claim at all checks its premise; a branch whose only check is private keeps just that one (a
  // premise search next to it found nothing usable in the walkthrough and only spent a search)
  for(const b of kept)if(!items.some(x=>x.branchId===b.id&&x.claims.length))items.push({branchId:b.id,claims:[{text:b.data.premise,conditions:'',query:`${b.data.title} ${b.data.premise}`.slice(0,200),check:'public' as const}]});
  // at most two public claims and one private one per branch; a private one is settled only by a receipt (v3 Q03)
  const PRIVATE_NOTE='要靠你或对方的书面回复核对，不做公开检索。';
  // 2026-11-15 (after B-T06): institutional gates first (at most two per branch), then up to two other public claims
  const isGate=(cl:{check?:string;gate_rule?:string|null})=>cl.check!=='private'&&!!cl.gate_rule;
  const ruleBranches=new Map<string,string[]>();
  for(const it of items)for(const cl of it.claims.filter(isGate).slice(0,2)){const k=ruleKey(cl.gate_rule!);const bs=ruleBranches.get(k)??[];if(!bs.includes(it.branchId))bs.push(it.branchId);ruleBranches.set(k,bs);}
  const ownsRule=(it:{branchId:string},cl:{gate_rule?:string|null})=>ruleBranches.get(ruleKey(cl.gate_rule!))?.[0]===it.branchId;
  const create:NewRec[]=items.flatMap(it=>[...it.claims.filter(isGate).slice(0,2).filter(cl=>ownsRule(it,cl)),...it.claims.filter(cl=>cl.check!=='private'&&!isGate(cl)).slice(0,2),...it.claims.filter(cl=>cl.check==='private').slice(0,1)].map((cl,j)=>{const priv=cl.check==='private';
   const gate=isGate(cl)?{rule:cl.gate_rule!,personConditions:cl.person_conditions??[],branchIds:ruleBranches.get(ruleKey(cl.gate_rule!))??[it.branchId]}:null;
   return{kind:KIND.claim,id:`${it.branchId}-c${j}`,parentId:run.id,caseId:d.caseId,state:'unverified',
   data:{text:cl.text,conditions:cl.conditions,status:'unverified',evidenceIds:[],runId:run.id,branchId:it.branchId,query:priv?'':cl.query,search:priv?'private':'pending',verify:'pending',conflict:false,independent:0,note:priv?PRIVATE_NOTE:null,check:priv?'private':'public',gate} satisfies X.ExploreClaim};}));
  await updateRun(c,run.id,x=>({...x,queriesDone:true,notes:note?[...x.notes,note]:x.notes}),()=>({create,events:[...(note?[log(note)]:[]),log(fill('列出 {n} 条需要用公开来源核对的主张。',{n:create.filter(x=>(x.data as X.ExploreClaim).check!=='private').length})),...(create.some(x=>(x.data as X.ExploreClaim).check==='private')?[log(fill('另有 {n} 条只能靠你或对方的书面回复核对，不做公开检索。',{n:create.filter(x=>(x.data as X.ExploreClaim).check==='private').length}))]:[])]}));
  return'continue';
 }
 const claims=await loadClaims(c,run.id);
 const pendingSearch=claims.filter(x=>x.data.search==='pending');
 if(pendingSearch.length){
  const sp=searchFor(c);
  const markAll=async(state:'not_connected'|'skipped',note:string,patch:(x:X.ExploreRun)=>X.ExploreRun=x=>x)=>updateRun(c,run.id,x=>({...patch(x),notes:[...x.notes,note]}),()=>({change:pendingSearch.map(cl=>({rec:cl,data:{...cl.data,search:state,note}})),events:[log(note)]}));
  if(c.demo||sp.kind==='none'){await markAll('not_connected',c.demo?'示例空间不联网检索：来源没有核对，证据覆盖为 0，主张保持“未核对”。':'检索没有连接：来源没有核对，证据覆盖为 0，主张保持“未核对”。',x=>({...x,searchStatus:'not_connected'}));return'continue';}
  // A search is charged per call: with no such price its largest cost is unknown and the provider refuses it. The
  // searches are skipped with the reason and the run goes on to write the routes (2026-11-15).
  if(sp.kind==='openai_web_search'){const {value:cfg}=await budgetConfig(c);const p=priceFor(cfg,MODEL(c));
   if(p&&p.searchPerCall===null){await markAll('skipped',fill('价格表里没有检索的价格，{m} 条主张没有检索。',{m:pendingSearch.length}));return'continue';}}
  // first claim of every branch before any second claim
  // gates first (in B-T06 every visa claim was a second claim and the search limit cut them all), then the first
  // claim of every branch before any second claim
  // ... but at most half of all searches go to gates (shared rules first); further gates queue with the first claims
  const gateRoom=Math.max(0,Math.ceil(d.budget.maxSearches/2)-claims.filter(x=>x.data.gate&&x.data.search!=='pending').length);
  const gatesFirst=new Set(pendingSearch.filter(x=>x.data.gate).sort((a,b)=>(b.data.gate!.branchIds?.length??1)-(a.data.gate!.branchIds?.length??1)).slice(0,gateRoom).map(x=>x.id));
  const rankOf=(x:Rec<X.ExploreClaim>)=>gatesFirst.has(x.id)?-1:Number(x.id.slice(-1));
  const order=[...pendingSearch].sort((a,b)=>rankOf(a)-rankOf(b));
  const a=await admit(c,run.id,d,'search',order.slice(0,MAX_PARALLEL).map(cl=>({input:cl.data.query,maxOutput:SEARCH_MAX_OUTPUT})));
  if(!a.n){
   if(a.stop?.code==='SEARCH_LIMIT'){await markAll('skipped',fill('达到检索次数上限（{n} 次），{m} 条主张没有检索。',{n:d.budget.maxSearches,m:pendingSearch.length}));return'continue';}
   // Not even one search fits what is left when reserved at its largest possible cost (the pages it reads are billed
   // too). Routes come first: the searches are skipped and the run goes on; later calls stop by themselves if money
   // runs out (2026-11-15).
   if(a.stop?.code==='BUDGET_EXCEEDED'){await markAll('skipped',fill('剩下的金额不够按最高可能费用预留一次检索，{m} 条主张没有检索。',{m:pendingSearch.length}));return'continue';}
   await stopRun(c,run.id,a.stop!);await markAll('skipped',fill('探索提前停止，{m} 条主张没有检索。',{m:pendingSearch.length}));return'continue';
  }
  let stop:{code:string;message:string}|null=null;const notes:string[]=[];
  const res=await pool(order.slice(0,a.n),MAX_PARALLEL,async cl=>{
   if(await sl.cancelled())return'cancelled';if(!await sl.heartbeat())return'lost';
   let hits:SearchHit[];
   if(await registeredCall(c,run.id,'search:'+cl.id,sl)){await stopRun(c,run.id,{code:'USAGE_UNCONFIRMED',message:'AI 请求结果尚未确认，没有自动重发。请先查看用量记录。'});return'continue';}
   try{hits=await sp.search(c,{query:cl.data.query,runId:run.id,jobId:sl.jobId,callKey:`${run.id}:search:${cl.id}:${sl.tag}`,cap:d.budget.money});await appendEvent(c,run.id,'search',{query:cl.data.query,ok:true,hits:hits.length});}
   catch(e){const u=e instanceof UnifiedError?e:null;
    if(u?.code==='RATE_LIMITED')throw e;
    if(!u||u.detail?.unknown||u.code==='SOURCE_UNAVAILABLE')await appendEvent(c,run.id,'search',{query:cl.data.query,ok:false,code:u?.code??'INTERNAL'});
    if(u&&STOP.has(u.code)){stop={code:u.code,message:u.message};return'stop';}
    const note=u?.code==='SOURCE_UNAVAILABLE'?u.message:'检索失败。';
    await commit(c,{change:[{rec:cl,data:{...cl.data,search:'failed' as const,note}}]});notes.push(note);return'failed';}
   const seen=new Set<string>();const pages=hits.filter(h=>{if(seen.has(h.url))return false;seen.add(h.url);return true;}).slice(0,3);
   // one page at a time, renewing the lease after each (a long PDF can take a while; a lost lease would re-run a paid search)
   const fetched:Awaited<ReturnType<typeof safeFetch>>[]=[];for(const h of pages){fetched.push(await safeFetch(c,h.url));if(!await sl.heartbeat())return'lost';}
   const create:NewRec[]=pages.map((h,i)=>{const f=fetched[i];let host='';try{host=new URL(h.url).hostname;}catch{}
    return{kind:KIND.evidence,id:`${cl.id}-e${i}`,parentId:run.id,caseId:d.caseId,state:f.ok?'ok':'failed',data:{url:h.url,materialId:null,location:null,title:h.title||host,publisher:host||null,fetchedAt:f.fetchedAt,publishedAt:null,excerpt:null,stance:'unknown',access:f.ok?'ok':'failed',accessDetail:f.ok?null:f.detail,checkedAgainstOriginal:false,reprintOf:null,credibility:'',
     runId:run.id,claimId:cl.id,query:cl.data.query,directness:null,boundary:null,stale:false,notes:[],pageText:f.ok?passagesFor(f.text,termsOf(cl.data),100_000):null} as X.ExploreEvidence&{pageText:string|null}};});
   await commit(c,{create,change:[{rec:cl,data:{...cl.data,search:'done' as const,evidenceIds:create.map(x=>x.id!),note:pages.length?null:'检索没有找到可以打开的网页。'}}]});
   return'ok';
  });
  if(res.includes('lost'))return'lost';
  await updateRun(c,run.id,x=>({...x,searchStatus:'connected',notes:notes.length?[...x.notes,...notes]:x.notes}),()=>({events:notes.map(log)}));
  if(stop)await stopRun(c,run.id,stop);
  await refreshCounts(c,run.id);
  return'continue';
 }
 const pendingVerify=claims.filter(x=>x.data.search==='done'&&x.data.verify==='pending');
 if(pendingVerify.length){
  const evs=await loadEvidence(c,run.id);const byClaim=new Map<string,Rec<X.ExploreEvidence&{pageText?:string|null}>[]>();
  for(const e of evs){const xs=byClaim.get(e.data.claimId)??[];xs.push(e);byClaim.set(e.data.claimId,xs);}
  const open=(cl:Rec<X.ExploreClaim>)=>(byClaim.get(cl.id)??[]).filter(e=>e.data.access==='ok'&&e.data.pageText);
  const closed=pendingVerify.filter(cl=>!open(cl).length);
  if(closed.length){
   await commit(c,{change:closed.map(cl=>{const st=claimStatus((byClaim.get(cl.id)??[]).map(evStatus));return{rec:cl,state:st.status,data:{...cl.data,verify:'done' as const,status:st.status,note:cl.data.note??'来源打不开，没有核对。'}};})});
   return'continue';
  }
  const batches=chunk(pendingVerify,VERIFY_BATCH).slice(0,MAX_PARALLEL).map(xs=>({xs,input:{claims:xs.map(cl=>({claim:cl.data.text,conditions:cl.data.conditions,pages:open(cl).map(e=>({evidence_id:e.id,title:e.data.title,url:e.data.url,page_text:passagesFor(e.data.pageText??'',termsOf(cl.data))}))}))}}));
  const a=await admit(c,run.id,d,'call',batches.map(b=>({input:b.input,maxOutput:2500})));
  // Not even one check fits what is left at its largest possible cost: routes come first, so the checks are skipped
  // with the reason and the run goes on to write them (2026-11-15).
  if(!a.n&&a.stop?.code==='BUDGET_EXCEEDED'){await commit(c,{change:pendingVerify.map(cl=>({rec:cl,data:{...cl.data,verify:'done' as const,note:VERIFY_MONEY_NOTE}}))});
   await updateRun(c,run.id,x=>({...x,notes:[...x.notes,VERIFY_MONEY_NOTE]}),()=>({events:[log(VERIFY_MONEY_NOTE)]}));return'continue';}
  if(!a.n){await stopRun(c,run.id,a.stop!);await commit(c,{change:pendingVerify.map(cl=>({rec:cl,data:{...cl.data,verify:'done' as const,note:'探索提前停止，没有核对。'}}))});return'continue';}
  let stop:Fail|null=null;
  const res=await pool(batches.slice(0,a.n),MAX_PARALLEL,async b=>{
   const r=await callModel<z.output<typeof X.verifyOut>>(c,run.id,sl,{key:'verify-'+b.xs[0].id,name:'verify',input:b.input,json:X.verifyJson,schema:X.verifyOut,maxOutput:2500});
   if(!r.ok){if(r.kind==='stop')stop=r;if(r.kind!=='batch')return r.kind;
    await commit(c,{change:b.xs.map(cl=>({rec:cl,data:{...cl.data,verify:'done' as const,note:'核验输出不合格，没有采用。'}}))});return'batch';}
   const by=new Map(r.value.results.map(x=>[x.evidence_id,x]));const changes:Change[]=[];
   for(const cl of b.xs){
    const list=byClaim.get(cl.id)??[];const after:X.ExploreEvidence[]=[];const pos=new Map<number,number>();
    for(const e of list){
     const v=by.get(e.id);const text=e.data.pageText??null;
     if(!v||e.data.access!=='ok'){after.push(e.data);if(e.data.pageText)changes.push({rec:e,data:{...e.data,pageText:null}});continue;}
     const g=guardS03({verdict:v.verdict,directness:v.directness,boundary:v.boundary,...(v.date?{date:v.date}:{}),...(v.excerpt?{excerpt:v.excerpt}:{})},text);
     const notes=g.notes.map(n=>n.message);let verdict=g.value.verdict,checked=g.value.checkedAgainstOriginal;
     if(checked&&!excerptFound(text??'',v.excerpt??'')){verdict='unknown';checked=false;notes.push('摘录太短，不能算作原文核对，判断改为“不能确定”。');}
     // a long page is kept as passages joined by a marker: an excerpt across one is not a verbatim quote
     if(checked&&/\[(…|\.\.\.)\]/.test((v.excerpt??'').normalize('NFKC'))){verdict='unknown';checked=false;notes.push('摘录跨过了两段原文，不能算作逐字核对，判断改为“不能确定”。');}
     const dateOk=!!(v.date&&text&&text.includes(v.date));
     if(v.date&&!dateOk)notes.push('页面上找不到模型给出的日期，没有采用。');
     let reprint:string|null=null;if(v.reprint_of){try{reprint=new URL(v.reprint_of).toString();}catch{reprint=null;}}
     const stale=dateOk&&isStale(v.date,at(c));if(stale)notes.push('页面日期较旧（超过 3 年），不作为当前依据。');
     // v3 Q02: a page that states another region, period or group counts neither way — only when it says so itself
     // the date a rule takes effect counts only when it is written on the page (in any usual form, era dates included)
     const eff=v.effective_from&&dateOnPage(v.effective_from,text)?v.effective_from:null;if(v.effective_from&&!eff)notes.push('页面上找不到模型给出的生效日期，没有采用。');
     const sc=scopeMismatch(v.applies,v.page_scope,text,cl.data.conditions);if(sc.note)notes.push(sc.note);
     const scope={applies:v.applies,pageScope:v.page_scope,outOfScope:checked&&sc.out};
     const data:X.ExploreEvidence={...e.data,stance:verdict,excerpt:checked?(v.excerpt??null):(v.excerpt??null),checkedAgainstOriginal:checked,directness:v.directness,boundary:v.boundary,publishedAt:dateOk?v.date:null,reprintOf:reprint,stale,notes,credibility:checked?(stale?'已核对原文，但页面较旧':'已在原文中核对到摘录'):'摘录没有在原文中核对到，不作为依据',
      ...scope,effectiveFrom:eff,official:isOfficial(e.data.url),superseded:null,exclusion:checked?exclusionText({stale,publishedAt:dateOk?v.date:null,...scope},cl.data.conditions):null};
     after.push(data);pos.set(after.length-1,changes.length);changes.push({rec:e,state:e.state,data:{...data,pageText:null}});
    }
    // a gate: once an official page states the current rule and when it took effect, a page describing the rule
    // before that date is the earlier rule — kept and shown, counted neither way
    if(cl.data.gate){const sup=supersededBy(after.map(x=>({effectiveFrom:x.effectiveFrom??null,publishedAt:x.publishedAt??null,official:!!x.official,checked:!!x.checkedAgainstOriginal,stance:x.stance,excluded:!!x.stale||(!!x.outOfScope&&x.applies!=='other_time'),otherTime:x.applies==='other_time'})),at(c).slice(0,10));
     sup.dates.forEach((dt,i)=>{if(!dt||!sup.cur)return;const reason=fill('这是 {date} 时的规定；现行规则自 {cur} 起施行，这页说的是之前的规定，不计入。',{date:dt,cur:sup.cur});
      after[i]={...after[i],superseded:sup.cur,outOfScope:true,exclusion:[...(after[i].exclusion??[]),reason]};const k=pos.get(i);if(k!==undefined)changes[k]={...changes[k],data:{...after[i],pageText:null}};});}
    const st=claimStatus(after.map((x,i)=>evStatus({id:list[i].id,data:x} as any)));
    changes.push({rec:cl,state:st.status,data:{...cl.data,verify:'done' as const,status:st.status,conflict:st.conflict,independent:st.independent,note:st.conflict?'来源相互矛盾：支持和反对的证据都保留。':cl.data.note}});
   }
   await commit(c,{change:changes});return'ok';
  });
  if(res.includes('lost'))return'lost';
  if(stop)await stopRun(c,run.id,stop);else if(a.stop&&a.n<batches.length)await stopRun(c,run.id,a.stop);
  return'continue';
 }
 await toStage(c,run.id,'diagnose');
 return'continue';
}
const evStatus=(e:{id:string;data:X.ExploreEvidence}):Parameters<typeof claimStatus>[0][number]=>({id:e.id,url:e.data.url??'',excerpt:e.data.excerpt,stance:e.data.stance,access:e.data.access,checked:e.data.checkedAgainstOriginal,stale:!!e.data.stale,reprintOf:e.data.reprintOf,directness:e.data.directness??null,outOfScope:!!e.data.outOfScope});

// ——— S04 + S12: diagnose ————————————————————————————————————————————————————
/** v3 D2 (2026-11-14): one call after research. S04 names 2–4 competing bottleneck hypotheses, the observation that
 *  tells them apart and the step it changes; S12 rebuilds decision episodes, only from sources whose excerpt was found
 *  in the page that was read (none read → no cases are asked for). guardDiagnosis decides what stands. A malformed
 *  answer is noted and the run goes on without a diagnosis; a stop (budget, provider) stops the run as elsewhere. */
async function stageDiagnose(c:Ctx,run:Rec<X.ExploreRun>,sl:Sl):Promise<Step>{
 const d=run.data;
 if(d.diagnosis){await toStage(c,run.id,'constraints');return'continue';}
 const [claims,evs,allBranches]=await Promise.all([loadClaims(c,run.id),loadEvidence(c,run.id),loadBranches(c,run.id)]);
 const keptRoutes=allBranches.filter(b=>b.data.state==='kept');
 const read=evs.filter(e=>e.data.checkedAgainstOriginal&&!!e.data.excerpt&&!e.data.outOfScope&&!e.data.stale).slice(0,20);
 const facts=(d.situation??[]).filter(s=>s.kind==='fact'||s.kind==='constraint'||s.kind==='preference').slice(0,30);
 // the person's own words (or what they confirmed or edited); a quote from an uploaded document is a source, not them
 const stated=statedByPerson;
 const input={question:d.question,decide:d.understanding?.decide??'',hard_constraints:allConstraints(d).map(k=>k.label||describeConstraint(k,fill)),answers:context(d).answers,
  facts:facts.map(s=>({id:s.id,kind:s.kind,text:s.text,from:s.source.type,stated_by_person:stated(s)})),
  claims:claims.map(cl=>({id:cl.id,text:cl.data.text,conditions:cl.data.conditions,status:cl.data.status,gate:cl.data.gate?.rule??null})),
  sources:read.map(e=>({evidence_id:e.id,claim_id:e.data.claimId,title:e.data.title,url:e.data.url,excerpt:e.data.excerpt,stance:e.data.stance,published:e.data.publishedAt})),
  cases_allowed:read.length>0,routes:keptRoutes.map(b=>({id:b.id,title:b.data.title,premise:b.data.premise}))};
 // The routes still have to be written after this: the diagnosis is made only when the calls (and money) for writing
 // them fit as well; otherwise it is skipped with a note and the routes come first (D2 review).
 const todo=keptRoutes.filter(b=>!b.data.candidateId&&!b.data.draftTried).length;
 const planCalls=Math.min(MAX_PARALLEL,Math.ceil(todo/PLAN_BATCH));
 const a=await admit(c,run.id,d,'call',[{input,maxOutput:3500},...Array.from({length:planCalls},()=>({input,maxOutput:1800*PLAN_BATCH}))]);
 if(a.stop?.code==='DEADLINE'){await stopRun(c,run.id,a.stop);return'continue';}
 if(a.n<1+planCalls){const skip:Diagnosis={state:'skipped',at:at(c),main:null,bottlenecks:[],cases:[],readSources:read.length,notes:['为了给写路线留出调用和费用，这次没有做卡点诊断。']};
  await toStage(c,run.id,'constraints',()=>({events:skip.notes.map(log)}),x=>({...x,diagnosis:skip}));return'continue';}
 const r=await callModel<z.output<typeof X.diagnoseOut>>(c,run.id,sl,{key:'diagnose',name:'diagnose',input,json:X.diagnoseJson,schema:X.diagnoseOut,maxOutput:3500});
 let diag:Diagnosis;
 if(r.ok){const g=guardDiagnosis(r.value,{claims:claims.map(cl=>({id:cl.id,status:cl.data.status})),facts:facts.map(s=>({id:s.id,stated:stated(s)})),read:new Set(read.map(e=>e.id)),routes:new Set(keptRoutes.map(b=>b.id))});
  diag={state:'done',at:at(c),readSources:read.length,...g};}
 else{const s=await failStep(c,run.id,r);if(s)return s;diag={state:'failed',at:at(c),main:null,bottlenecks:[],cases:[],readSources:read.length,notes:['卡点诊断的输出不合格，没有采用。']};}
 const events:[string,unknown][]=diag.notes.map(log);
 if(diag.state==='done')events.push(log(fill('卡点诊断：{n} 个卡点假说，{m} 个案例（只用读到原文的 {k} 个来源）。',{n:diag.bottlenecks.length,m:diag.cases.length,k:read.length})));
 if(!read.length)events.push(log('没有读到原文的来源，不做案例重建。'));
 await toStage(c,run.id,'constraints',()=>({events}),x=>({...x,diagnosis:diag}));
 return'continue';
}

function toNeeds(n:X.PlanOut['needs'],cur:string):Needs{
 const c=/^[A-Z]{3}$/.test((n.currency||'').toUpperCase())?n.currency.toUpperCase():cur;
 const m=(v:number|null)=>v===null?null:toMinor(v,c);
 const pair=(a:number|null,b:number|null)=>a!==null&&b!==null&&a>b?{min:b,max:a}:{min:a,max:b};
 // Weekly hours above 84 are not a plausible weekly load; they are read as unknown, not as a failed limit (2026-11-12 live check: totals came back as weekly).
 const wk=(v:number|null)=>v===null||v>84?null:v;
 const raw={cost:{...pair(m(n.cost_min),m(n.cost_max)),currency:c},weeklyHours:pair(wk(n.weekly_hours_min),wk(n.weekly_hours_max)),
  earliestDone:n.earliest_done&&/^\d{4}-\d{2}-\d{2}$/.test(n.earliest_done)?n.earliest_done:null,incomeDuring:{...pair(m(n.income_min),m(n.income_max)),currency:c,per:n.income_per},
  requires:n.requires.filter(Boolean),tags:n.tags.filter(Boolean),reversibility:n.reversibility,months:pair(n.months_min,n.months_max)};
 const p=needsSchema.safeParse(raw);
 return p.success?p.data:{cost:{min:null,max:null,currency:c},weeklyHours:{min:null,max:null},earliestDone:null,incomeDuring:{min:null,max:null,currency:c,per:'month'},requires:[],tags:[],reversibility:'unknown',months:{min:null,max:null}};
}
async function stageConstraints(c:Ctx,run:Rec<X.ExploreRun>,sl:Sl):Promise<Step>{
 const d=run.data;const bs=await loadBranches(c,run.id);
 const todo=bs.filter(b=>b.data.state==='kept'&&!b.data.candidateId&&!b.data.draftTried);
 if(!todo.length){await toStage(c,run.id,'review');return'continue';}
 const claims=await loadClaims(c,run.id);const evs=await loadEvidence(c,run.id);const evById=new Map(evs.map(e=>[e.id,e]));
 const cons=allConstraints(d);const cur=planCurrency(c,d);
 const evidenceFor=(b:Rec<X.ExploreBranch>)=>claims.filter(cl=>cl.data.branchId===b.id||(cl.data.gate?.branchIds??[]).includes(b.id)).map(cl=>({claim_id:cl.id,claim:cl.data.text,status:cl.data.status,check:cl.data.check??'public',gate:cl.data.gate?.rule??null,
  sources:cl.data.evidenceIds.map(id=>evById.get(id)).filter(e=>e&&e.data.checkedAgainstOriginal&&!e.data.stale&&!e.data.outOfScope).map(e=>({title:e!.data.title,stance:e!.data.stance,excerpt:e!.data.excerpt}))}));
 const facts=(d.situation??[]).filter(s=>FACT_KINDS.has(s.kind)).slice(0,30).map(s=>({id:s.id,kind:s.kind,text:s.text,stated_by_person:statedByPerson(s)}));
 const ctx={...context(d),currency:cur,bottlenecks:(d.diagnosis?.bottlenecks??[]).map(b=>({text:b.text,status:b.status,test:b.test})),avoid_tags:cons.filter(k=>k.kind==='avoid').map(k=>(k as any).tag),eligibility:cons.filter(k=>k.kind==='eligibility').map(k=>(k as any).requirement),facts};
 const batches=chunk(todo,PLAN_BATCH).slice(0,MAX_PARALLEL).map(xs=>({xs,input:{...ctx,branches:xs.map(b=>({...compact(b),hypothesis:b.data.hypothesis,evidence:evidenceFor(b)}))}}));
 const a=await admit(c,run.id,d,'call',batches.map(b=>({input:b.input,maxOutput:1800*b.xs.length})));
 if(!a.n){await stopRun(c,run.id,a.stop!);return'continue';}
 let stop:Fail|null=null;const notes:string[]=[];
 const res=await pool(batches.slice(0,a.n),MAX_PARALLEL,async b=>{
  const r=await callModel<z.output<typeof X.planOut>>(c,run.id,sl,{key:'plans-'+b.xs[0].id,name:'plans',input:b.input,json:X.planJson,schema:X.planOut,maxOutput:1800*b.xs.length});
  if(!r.ok){if(r.kind==='stop')stop=r;if(r.kind!=='batch')return r.kind;
   notes.push(fill('{n} 个分支没有写成候选路线：输出不合格。',{n:b.xs.length}));
   await commit(c,{change:b.xs.map(x=>({rec:x,data:{...x.data,draftTried:true}}))});return'batch';}
  const create:NewRec[]=[],change:Change[]=[],events:((g:string,gv:unknown[])=>any)[]=[];
  for(const br of b.xs){
   const p=r.value.plans.find(x=>x.branch_id===br.id);
   if(!p||!p.title){change.push({rec:br,data:{...br.data,draftTried:true}});continue;}
   const needs=toNeeds(p.needs,cur);const ck=checkAll(cons,needs);
   const fv=p.first_validation;const s05=guardS05({action:fv.action||'-',why:fv.why||'-',inputs:fv.inputs,artifact:fv.artifact||'-',done_when:fv.done_when||'-',exit_when:fv.exit_when||'-',...(fv.minutes&&fv.minutes>=5&&fv.minutes<=600?{minutes:fv.minutes}:{})});
   const myClaims=claims.filter(cl=>cl.data.branchId===br.id);
   const evidenceIds=myClaims.flatMap(cl=>cl.data.evidenceIds);
   // v3 Q01: conditions may rest only on this route's claims or on what the person said
   const cg=guardConditions(p.conditions??[],basisOf(d,myClaims.map(cl=>({id:cl.id,status:cl.data.status,conflict:cl.data.conflict}))));
   const id=`${br.id}-p`;
   const data:X.ExploreCandidate={runId:run.id,branchIds:[br.id],title:p.title,summary:p.summary,whyFits:p.why_fits,premises:p.premises,needs,dependencies:p.dependencies,risks:p.risks,counterexamples:p.counterexamples,
    unknowns:p.unknowns,failureConditions:p.failure_conditions,firstValidation:{action:fv.action,artifact:fv.artifact,doneWhen:fv.done_when,cost:fv.cost,why:fv.why,inputs:fv.inputs,exitWhen:fv.exit_when,minutes:fv.minutes,vague:'rejected' in s05},
    fallback:p.fallback,evidenceIds,constraint:ck.status,checks:ck.checks,evidenceCoverage:coverageOf(myClaims.map(cl=>cl.data.status)),recommended:false,dropped:null,
    branchId:br.id,dimension:br.data.dimension,mechanism:br.data.mechanism,keyResources:br.data.keyResources,tradeoff:br.data.tradeoff,premise:br.data.premise,entryConditions:p.entry_conditions,
    claimIds:myClaims.map(cl=>cl.id),counterEvidenceIds:evidenceIds.filter(id=>{const e=evById.get(id)?.data;return e?.stance==='contradicts'&&e.checkedAgainstOriginal&&!e.stale&&!e.outOfScope;}),mergedInto:null,review:null,notes:[...('rejected' in s05?[s05.rejected.message]:[]),...cg.notes],conditions:cg.value};
   create.push({kind:KIND.candidate,id,parentId:run.id,caseId:d.caseId,state:ck.status,data});
   for(const k of ck.checks)create.push({kind:KIND.check,id:`${id}-${k.constraintId}`.slice(0,100),parentId:id,caseId:d.caseId,state:k.status,data:{...k,candidateId:id,runId:run.id}});
   change.push({rec:br,data:{...br.data,draftTried:true,candidateId:id}});
   events.push(eventStmt(c,run.id,'candidate',{id,title:p.title,constraint:ck.status}));
  }
  await commit(c,{create,change,extra:events});return'ok';
 });
 if(res.includes('lost'))return'lost';
 if(notes.length)await updateRun(c,run.id,x=>({...x,notes:[...x.notes,...notes]}),()=>({events:notes.map(log)}));
 if(stop)await stopRun(c,run.id,stop);else if(a.stop&&a.n<batches.length)await stopRun(c,run.id,a.stop);
 return'continue';
}

/** Apply review decisions; failing hard constraints are rejected whatever the decision; counter-evidence stays attached. */
function decide(cands:Rec<X.ExploreCandidate>[],decisions:{branch_id:string;action:'keep'|'merge'|'reject';into?:string|null;reason:string}[],by:'model'|'rule',extraNotes:Record<string,string[]>={}){
 const out=new Map<string,{action:'keep'|'merge'|'reject';reason:string;into:string|null}>();
 const failBasis=(x:Rec<X.ExploreCandidate>)=>x.data.checks.filter(k=>k.status==='fail').map(k=>k.basis).join(' ');
 for(const x of cands){
  const dcs=decisions.find(y=>y.branch_id===x.id);
  if(x.data.constraint==='fail'){out.set(x.id,{action:'reject',reason:fill('硬约束没有通过：{basis}',{basis:failBasis(x)}),into:null});continue;}
  if(dcs?.action==='reject')out.set(x.id,{action:'reject',reason:dcs.reason,into:null});
  else if(dcs?.action==='merge'&&dcs.into&&dcs.into!==x.id&&cands.some(y=>y.id===dcs.into&&y.data.constraint!=='fail'))out.set(x.id,{action:'merge',reason:dcs.reason,into:dcs.into});
  else out.set(x.id,{action:'keep',reason:dcs?.reason??(by==='rule'?'没有经过模型复核，按规则保留。':'保留比较。'),into:null});
 }
 // a route merged into one that is itself merged or rejected is kept instead
 for(const [id,v] of out)if(v.action==='merge'&&out.get(v.into!)?.action!=='keep')out.set(id,{action:'keep',reason:v.reason,into:null});
 return cands.map(x=>{const v=out.get(x.id)!;const title=cands.find(y=>y.id===v.into)?.data.title??'';
  const data:X.ExploreCandidate={...x.data,review:{action:v.action,reason:v.reason,by},mergedInto:v.into,notes:[...x.data.notes,...(extraNotes[x.id]??[])],
   dropped:v.action==='keep'?null:{reason:v.action==='merge'?fill('与「{title}」实质相同，合并：{reason}',{title,reason:v.reason}):v.reason}};
  return{x,data,branch:v.action==='keep'?'completed' as const:v.action==='merge'?'merged' as const:'rejected' as const};});
}
async function applyDecisions(c:Ctx,run:Rec<X.ExploreRun>,decided:ReturnType<typeof decide>,stage:Stage,conflicts:X.ExploreRun['conflicts'],note:string|null){
 const bs=await loadBranches(c,run.id);const brById=new Map(bs.map(b=>[b.id,b]));
 const change:Change[]=[];
 for(const v of decided){change.push({rec:v.x,state:v.data.dropped?'dropped':v.data.constraint,data:v.data});const br=brById.get(v.x.data.branchId);if(br&&br.data.state!==v.branch)change.push({rec:br,state:v.branch,data:{...br.data,state:v.branch}});}
 await updateRun(c,run.id,x=>({...x,stage,state:STAGE_STATE[stage],conflicts,notes:note?[...x.notes,note]:x.notes}),()=>({change,events:[...(note?[log(note)]:[]),['stage',{stage}],log(fill('复核：保留 {kept} 条，合并 {merged} 条，淘汰 {rejected} 条。',{kept:decided.filter(v=>v.branch==='completed').length,merged:decided.filter(v=>v.branch==='merged').length,rejected:decided.filter(v=>v.branch==='rejected').length}))]}));
 await refreshCounts(c,run.id);
}
async function stageReview(c:Ctx,run:Rec<X.ExploreRun>,sl:Sl):Promise<Step>{
 const d=run.data;const cands=(await loadCandidates(c,run.id)).filter(x=>!x.data.review);
 if(!cands.length){await toStage(c,run.id,'merge');return'continue';}
 const evs=await loadEvidence(c,run.id);const evById=new Map(evs.map(e=>[e.id,e]));
 const input={question:d.question,hard_constraints:allConstraints(d).map(k=>k.label||describeConstraint(k,fill)),candidates:cands.map(x=>({id:x.id,title:x.data.title,dimension:x.data.dimension,mechanism:x.data.mechanism,summary:x.data.summary,premises:x.data.premises,first_step:x.data.firstValidation?.action??'',constraint:x.data.constraint,
  failing:x.data.checks.filter(k=>k.status==='fail').map(k=>k.basis),unknown:x.data.checks.filter(k=>k.status==='unknown').map(k=>k.basis),evidence_coverage:x.data.evidenceCoverage,risks:x.data.risks,
  counter_evidence:x.data.counterEvidenceIds.map(id=>evById.get(id)).filter(Boolean).map(e=>({title:e!.data.title,excerpt:e!.data.excerpt}))}))};
 const a=await admit(c,run.id,d,'call',[{input,maxOutput:4000}]);
 if(!a.n){await stopRun(c,run.id,a.stop!);await applyDecisions(c,run,decide(cands,[],'rule'),'merge',d.conflicts,'复核没有完成，按规则处理：硬约束不通过的淘汰，其余保留。');return'continue';}
 const r=await callModel<z.output<typeof X.reviewOut>>(c,run.id,sl,{key:'review',name:'review',input,json:X.reviewJson,schema:X.reviewOut,maxOutput:4000});
 if(!r.ok){
  if(r.kind==='lost')return'lost';if(r.kind==='cancelled')return'continue';
  if(r.kind==='stop')await stopRun(c,run.id,r);
  await applyDecisions(c,run,decide(cands,[],'rule'),'merge',d.conflicts,'复核没有完成，按规则处理：硬约束不通过的淘汰，其余保留。');return'continue';
 }
 const hardFailed=new Set(cands.filter(x=>x.data.constraint==='fail').map(x=>x.id));
 const counter=Object.fromEntries(cands.map(x=>[x.id,x.data.counterEvidenceIds]));
 const g=guardS08({decisions:r.value.decisions.map(x=>({branch_id:x.branch_id,action:x.action,...(x.into?{into:x.into}:{}),reason:x.reason||'-'})),conflicts:r.value.conflicts.filter(x=>x.branches.length>=2&&x.about)},{hardFailed,counterEvidence:counter});
 const notesById:Record<string,string[]>={};for(const n of g.notes){const id=cands.find(x=>n.message.includes(x.id))?.id;if(id)(notesById[id]??=[]).push('复核想保留这条路线，但它没有通过硬约束，已淘汰。');}
 await applyDecisions(c,run,decide(cands,g.value.decisions,'model',notesById),'merge',g.value.conflicts,null);
 return'continue';
}

async function stageMerge(c:Ctx,run:Rec<X.ExploreRun>):Promise<Step>{
 const d=run.data;let cands=await loadCandidates(c,run.id);
 const unreviewed=cands.filter(x=>!x.data.review);
 if(unreviewed.length){await applyDecisions(c,run,decide(unreviewed,[],'rule'),'merge',d.conflicts,d.stopReason?null:'复核没有完成，按规则处理：硬约束不通过的淘汰，其余保留。');return'continue';}
 const live=cands.filter(x=>!x.data.dropped);
 const ranked=rank(live.map(x=>({...x.data,id:x.id})),d.priorities??DEFAULT_PRIORITIES);
 const picked=new Set(pickRecommended(ranked,x=>({mechanism:x.mechanism,key_resources:x.keyResources,tradeoff:x.tradeoff,premise:x.premise}),x=>x.dimension).map(x=>x.id));
 const change:Change[]=cands.filter(x=>x.data.recommended!==picked.has(x.id)).map(x=>({rec:x,data:{...x.data,recommended:picked.has(x.id)}}));
 const note=live.length&&picked.size<3?fill('只找到 {n} 条实质不同、没有违反硬约束的路线；不为凑数增加相似方案。',{n:picked.size}):null;
 // Near-duplicate routes are merged by the review step, which groups routes by their first move (confirmed in the
 // 2026-11-12 live rerun). A "same strategy dimension" warning was tried and removed: dimensions come back as contrast
 // axes ("内部转岗 vs 外部跳槽"), so two routes on one axis are usually opposite choices, not duplicates.
 const added=note?[note]:[];
 await updateRun(c,run.id,x=>({...x,stage:'deliver',state:STAGE_STATE.deliver,notes:added.length?[...x.notes,...added]:x.notes}),()=>({change,events:[...added.map(n=>log(n)),['stage',{stage:'deliver'}]]}));
 return'continue';
}

function gapsOf(d:X.ExploreRun,bs:Rec<X.ExploreBranch>[],claims:Rec<X.ExploreClaim>[],cands:Rec<X.ExploreCandidate>[]):string[]{
 const g:string[]=[];
 if(d.stopReason)g.push(fill('探索提前停止：{reason}',{reason:d.stopReason.message}));
 const ex=d.expand;
 if(ex){const left=ex.batches.filter(b=>!ex.done.includes(b.no)&&!ex.failed.includes(b.no)).length;
  if(left&&ex.stopped?.why!=='novelty'&&ex.stopped?.why!=='enough')g.push(fill('还有 {n} 批分支没有生成。',{n:left}));
  if(ex.failed.length)g.push(fill('{n} 批分支生成失败（输出不合格），没有采用。',{n:ex.failed.length}));
  if(ex.stopped?.why==='budget')g.push(ex.stopped.note);}
 else if(d.startedAt&&d.understanding)g.push('分支还没有开始生成。');
 const unscreened=bs.filter(b=>b.data.state==='generated').length;if(unscreened)g.push(fill('{n} 个分支没有完成筛选。',{n:unscreened}));
 if(!d.researchIds){const ev=bs.filter(b=>b.data.state==='evaluated').length;if(ev)g.push(fill('{n} 个通过筛选的分支没有深入查证。',{n:ev}));}
 if(d.searchStatus==='not_connected')g.push(d.demo?'示例空间不联网检索：来源没有核对，证据覆盖为 0。':'检索没有连接：来源没有核对，证据覆盖为 0。');
 const n=(f:(x:Rec<X.ExploreClaim>)=>boolean)=>claims.filter(f).length;
 if(n(x=>x.data.search==='skipped'))g.push(fill('{n} 条主张没有检索（检索次数上限、金额不够或提前停止）。',{n:n(x=>x.data.search==='skipped')}));
 if(n(x=>x.data.note===VERIFY_MONEY_NOTE))g.push(fill('{n} 条主张有来源但没有核对：剩下的金额不够。',{n:n(x=>x.data.note===VERIFY_MONEY_NOTE)}));
 if(n(x=>x.data.search==='failed'))g.push(fill('{n} 条主张检索失败，没有来源。',{n:n(x=>x.data.search==='failed')}));
 if(n(x=>x.data.search==='pending'||(x.data.search==='done'&&x.data.verify==='pending')))g.push(fill('{n} 条主张没有完成核对。',{n:n(x=>x.data.search==='pending'||(x.data.search==='done'&&x.data.verify==='pending'))}));
 const undrafted=bs.filter(b=>b.data.state==='kept'&&!b.data.candidateId).length;if(undrafted)g.push(fill('{n} 个分支没有写成候选路线（输出不合格或提前停止）。',{n:undrafted}));
 if(cands.some(x=>x.data.review?.by==='rule'))g.push('复核没有完成，按规则处理：硬约束不通过的淘汰，其余保留。');
 if(d.diagnosis?.state==='failed')g.push('卡点诊断的输出不合格，没有采用。');
 if(d.diagnosis?.state==='skipped')g.push('为了给写路线留出调用和费用，这次没有做卡点诊断。');
 return g;
}

/** What a decision package keeps of each route (at delivery, and again when a receipt is adopted). */
/** v3 Q03 (2026-11-15): also the route's conditions as they stood, its trade-off, and depHash — a fingerprint of everything
 *  the route's judgment rests on (its claims' standing, hard checks, conditions, first step). A receipt that does not touch
 *  a route leaves its entry, and so its depHash, as it was. */
/** 2026-11-16: a route's minimum weekly hours against the recorded hours (one shared record for every route). */
const timeOf=(x:Pick<X.ExploreCandidate,'needs'>,cap?:Capacity|null)=>timeCondition(x.needs?.weeklyHours?.min??null,cap);
/** 2026-11-16: the route cannot go ahead as written: the person answered 卡住 for one of its conditions (on a basis that
 *  counts), or the recorded weekly hours are fewer than it needs. */
const needAnsweredNo=(x:Pick<X.ExploreCandidate,'conditions'|'conditionAnswers'|'needs'>,cap?:Capacity|null)=>(x.conditions??[]).some(k=>{const a=x.conditionAnswers?.[k.id];return answerCounts(a)&&answeredStatus(k,a)==='blocked';})||timeOf(x,cap)?.status==='blocked';
const BASIS_LABEL:Record<EvidenceBasis,string>={self_record:'本人记录',verifiable:'可核对的结果',inferred:'系统推断'};
/** What an answered condition says about itself: the answer, its period and basis; whether it lasts is still to check. */
function answerNotes(a:CondAnswer,k:Pick<RouteCondition,'polarity'>){const basis=BASIS_LABEL[a.basis??'self_record'];const met=answeredStatus(k,a)==='met';
 const head=a.from&&a.to?fill(met?'按你 {date} 记的回执：已满足（{from} 至 {to}，{basis}）。':'按你 {date} 记的回执：卡住（{from} 至 {to}，{basis}）。',{date:a.receivedAt,from:a.from,to:a.to,basis})
  :fill(met?'按你 {date} 记的回执：已满足（{basis}）。':'按你 {date} 记的回执：卡住（{basis}）。',{date:a.receivedAt,basis});
 return[head,...(a.basis==='inferred'?['系统推断不算依据，这一条仍待核。']:a.lasting?[]:['这是这段期间的情况；以后能否持续仍待核。'])];}
/** 2026-11-16 (review): a record that does not replace the one in force, said with the one that stays. */
const recordSpan=(r:{from?:string|null;to?:string|null;receivedAt:string;basis?:EvidenceBasis})=>r.from&&r.to?fill('{from} 至 {to}，{basis}',{from:r.from,to:r.to,basis:BASIS_LABEL[r.basis??'self_record']}):fill('{date} 记，{basis}',{date:r.receivedAt,basis:BASIS_LABEL[r.basis??'self_record']});
function keptLine(what:string,nu:{basis?:EvidenceBasis},stays:string,span:string){
 return nu.basis==='inferred'?fill('不改变判断：{what}这次是系统推断，不算依据；仍按 {stays}（{span}）。',{what,stays,span})
  :fill('不改变判断：{what}这次记录的期间早于已有的记录；仍按 {stays}（{span}）。',{what,stays,span});}
/** The shared time condition of a route, as it stands, with the record it rests on and the alternatives when it is short. */
function liveTime(x:Pick<X.ExploreCandidate,'needs'>,cap?:Capacity|null){const k=timeOf(x,cap);if(!k)return[];const notes:string[]=[];
 if(cap){const basis=BASIS_LABEL[cap.basis];
  notes.push(cap.from&&cap.to?fill('按 {from} 至 {to} 的记录：每周能投入 {h} 小时（{basis}）。',{from:cap.from,to:cap.to,h:cap.weeklyHours,basis}):fill('按 {date} 的记录：每周能投入 {h} 小时（{basis}）。',{date:cap.receivedAt,h:cap.weeklyHours,basis}));
  if(cap.basis==='inferred')notes.push('系统推断不算依据，这一条仍待核。');
  else{if(k.status==='blocked')notes.push(fill('按目前记录，每周 {h} 小时不够这条路线的 {n} 小时：可以延后到每周能有 {n} 小时再开始，或先只做其中一条线，把每周投入降到 {h} 小时以内。',{h:cap.weeklyHours,n:k.minHours}));
   notes.push('这只是这段期间的记录；以后每周能否持续有这么多时间，仍待核。');}}
 else notes.push('还没有记录你每周实际能投入多少时间。');
 return[{id:k.id,text:k.text,polarity:k.polarity,status:k.status,basis:null,notes,lasting:cap&&cap.basis!=='inferred'?'to_check' as const:null,shared:true}];}
const LASTING_PREFIX='长期待核：';
/** Open points a period record leaves: whether what held for the period lasts (recommended routes only). */
function lastingOpen(cands:Rec<X.ExploreCandidate>[],rec:string[],cap:Capacity|null|undefined,answersFor:(x:Rec<X.ExploreCandidate>)=>Record<string,CondAnswer>|undefined){
 const out:string[]=[];for(const id of rec){const x=cands.find(y=>y.id===id);if(!x)continue;const ans=answersFor(x)??{};
  for(const k of x.data.conditions??[]){const a=ans[k.id];if(answerCounts(a)&&answeredStatus(k,a)==='met'&&!a.lasting)out.push(fill('长期待核：「{route}」{text}',{route:x.data.title,text:k.text}));}
  const tk=timeOf(x.data,cap);if(tk&&cap&&cap.basis!=='inferred'&&tk.status==='met')out.push(fill('长期待核：「{route}」以后每周能否持续有 {n} 小时',{route:x.data.title,n:tk.minHours}));}
 return out;}
async function freeze(x:X.ExploreCandidate&{id:string},b:CondBasis,gates:[string,string][]=[],cap?:Capacity|null){
 const tk=cap?timeOf(x,cap):null;
 const conditions=[...(x.conditions??[]).map(k=>({id:k.id,text:k.text,status:conditionNow(k,b,x.conditionAnswers)})),...(tk?[{id:tk.id,text:tk.text,status:tk.status}]:[])];
 const rests={claims:x.claimIds.map(id=>[id,b.claims.get(id)??'']),checks:x.checks.map(k=>[k.constraintId,k.status]),conditions:conditions.map(k=>[k.id,k.status]),constraint:x.constraint,first:x.firstValidation?.action??'',...(gates.length?{gates}:{})};
 const blocked=gates.some(([,s])=>s==='blocked');const condBlocked=needAnsweredNo(x,cap);
 return{id:x.id,title:x.title,summary:x.summary,constraint:x.constraint,needs:x.needs,recommended:x.recommended&&!blocked&&!condBlocked,...(blocked?{blockedByGate:true}:{}),...(condBlocked?{blockedByCondition:true}:{}),evidenceCoverage:x.evidenceCoverage,firstValidation:x.firstValidation,checks:x.checks,tradeoff:x.tradeoff,conditions,depHash:await sha256(rests)};
}
/** An open point of a package: a claim of a recommended route that no checked source supports — refuted, or not checked. */
const openClaimLine=(text:string,status:string)=>status==='contradicted'?fill('有反证的主张：{claim}',{claim:text}):fill('未核对的主张：{claim}',{claim:text});
async function stageDeliver(c:Ctx,run:Rec<X.ExploreRun>):Promise<Step>{
 const d=run.data;const [bs,claims,cands]=await Promise.all([loadBranches(c,run.id),loadClaims(c,run.id),loadCandidates(c,run.id)]);
 const live=cands.filter(x=>!x.data.dropped);
 const ranked=rank(live.map(x=>({...x.data,id:x.id})),d.priorities??DEFAULT_PRIORITIES);
 const rec=ranked.filter(r=>r.item.recommended).map(r=>r.item);const also=ranked.filter(r=>!r.item.recommended).map(r=>r.item);
 const gather:{text:string;from:string}[]=[];
 if(!rec.length){
  for(const x of also)if(!x.firstValidation.vague&&x.firstValidation.action)gather.push({text:x.firstValidation.action,from:x.title});
  for(const p of d.probes)if(p.reversible)gather.push({text:p.action,from:'S11'});
  for(const cl of claims)if(cl.data.status==='unverified'||cl.data.status==='unknown')gather.push(cl.data.check==='private'?{text:fill('请对方书面确认：{claim}',{claim:cl.data.text}),from:'receipt'}:{text:fill('查证：{claim}',{claim:cl.data.text}),from:'S02'});
 }
 const assumptions=(d.understanding?.missing??[]).filter(m=>!d.answers[m.id]?.answer).map(m=>fill('按假设探索：{text}——{assumption}',{text:m.text,assumption:d.answers[m.id]?.assume??m.assumption??''}));
 const unknowns=[...new Set([...assumptions,...rec.flatMap(x=>x.unknowns.slice(0,3)),...claims.filter(cl=>rec.some(x=>x.claimIds.includes(cl.id))&&cl.data.status!=='verified'&&cl.data.status!=='supported').map(cl=>openClaimLine(cl.data.text,cl.data.status))])].slice(0,30);
 const sources=[...new Set([...rec,...also].flatMap(x=>x.evidenceIds))];
 const gaps=gapsOf(d,bs,claims,cands);
 const useful=live.length>0||bs.some(b=>b.data.state!=='duplicate');
 const state:RunState=!useful?'failed':gaps.length?'completed_with_gaps':'completed';
 const counts=await liveCounts(c,d,run.id);
 const snap=d.snapshotId?await get<SnapshotData>(c,KIND.snapshot,d.snapshotId):null;
 let create:NewRec[]=[];let pkgId:string|null=null;
 if(state!=='failed'){
  const cb=basisOf(d,claims.map(cl=>({id:cl.id,status:cl.data.status,conflict:cl.data.conflict})));
  const frozen={candidates:await Promise.all([...rec,...also].map(x=>freeze(x,cb,gateStateOf(x,claims))))};
  const body={runId:run.id,question:d.question,snapshotHash:snap?.data.hash??'',frozen,diagnosis:d.diagnosis??null,dropped:cands.filter(x=>x.data.dropped).map(x=>({id:x.id,title:x.data.title,reason:x.data.dropped!.reason}))};
  pkgId=uid();
  const pkg:X.ExplorePackage={runId:run.id,caseId:d.caseId,version:d.version,frozenAt:at(c),question:d.question,snapshotHash:snap?.data.hash??'',candidates:rec.map(x=>x.id),dropped:body.dropped,unknowns,sources,
   firstAction:rec[0]?.firstValidation.action??gather[0]?.text??null,counts,gaps,diffFrom:d.revision?{packageId:d.revision.fromPackageId,summary:d.revision.summary,affected:d.revision.affected,fromRunId:d.revision.fromRunId}:null,
   diagnosis:d.diagnosis??null,alsoConsidered:also.map(x=>x.id),gatherActions:gather.slice(0,8),contentHash:await sha256(body),note:!rec.length?(live.length?'没有完全满足条件的路线：下面是最值得先做的补证动作。':'没有找到可行的路线：下面是最值得先做的补证动作。'):null,frozen,demo:c.demo};
  create=[{kind:KIND.pkg,id:pkgId,parentId:run.id,caseId:d.caseId,state:'frozen',data:pkg}];
 }
 await updateRun(c,run.id,x=>isTerminal(x.state)?null:{...x,state,stage:'deliver',endedAt:at(c),gaps,counts,packageId:pkgId,error:state==='failed'?(d.stopReason?.message??'没有得到可用的结果。'):null},
  ()=>({create,events:[['counts',counts],['state',{state}],['done',{state,packageId:pkgId}]],audit:[{action:'exploration.deliver',kind:KIND.run,id:run.id,meta:{state,candidates:rec.length,package:pkgId}}]}));
 return'done';
}

async function finishCancelled(c:Ctx,id:string,resumeSafe=false,sourceChanged=false){
 const [bs,claims,cands]=await Promise.all([loadBranches(c,id),loadClaims(c,id),loadCandidates(c,id)]);
 await updateRun(c,id,d=>isTerminal(d.state)?null:{...d,state:'cancelled',cancelRequested:true,resumeSafe,...(sourceChanged?{stopReason:{code:'SOURCE_CHANGED',message:'资料或目标已变化，请按最新情况继续对话。',at:at(c)}}:{}),endedAt:at(c),gaps:[sourceChanged?'资料或目标已变化，请按最新情况继续对话。':'已取消：停止了新的调用，已经完成的部分保留，已经发生的费用照实记录。',...(PRE.includes(d.state)?[]:gapsOf(d,bs,claims,cands))]},()=>({events:[['state',{state:'cancelled'}],['done',{state:'cancelled'}]],audit:[{action:'exploration.cancelled',kind:KIND.run,id}]}));
 await refreshCounts(c,id);
}
async function finishFailed(c:Ctx,id:string,err:{class:string;message:string}){
 const [bs,claims,cands]=await Promise.all([loadBranches(c,id),loadClaims(c,id),loadCandidates(c,id)]);
 await updateRun(c,id,d=>isTerminal(d.state)?null:{...d,state:'failed',endedAt:at(c),error:err.message,gaps:gapsOf(d,bs,claims,cands)},()=>({events:[['state',{state:'failed'}],['done',{state:'failed'}]]}));
 await refreshCounts(c,id);
}

/** One bounded step of a started run. */
async function advance(c:Ctx,id:string,sl:Sl):Promise<Step>{
 const run=await get<X.ExploreRun>(c,KIND.run,id);if(!run)return'done';const d=run.data;
 if(isTerminal(d.state)||PRE.includes(d.state))return'done';
 if(!(await(await import('./workspace-exploration')).workspaceExploreAccess(c,d)).active){await finishCancelled(c,id,false,true);return'cancelled';}
 if(!d.stopReason){const spend=await runSpend(c,id);if(spend.unknown||spend.open){await stopRun(c,id,{code:'USAGE_UNCONFIRMED',message:'AI 请求结果尚未确认，没有自动重发。请先查看用量记录。'});return'continue';}}
 if(d.cancelRequested||await sl.cancelled()){await finishCancelled(c,id,true);return'cancelled';}
 if(d.state==='queued'){await updateRun(c,id,x=>x.state!=='queued'?null:{...x,state:STAGE_STATE[x.stage??'understand']},x=>({events:[['state',{state:x.state}],['stage',{stage:x.stage}]]}));return'continue';}
 if(!d.stopReason&&d.deadlineAt&&nowMs(c)>Date.parse(d.deadlineAt)){await stopRun(c,id,{code:'DEADLINE',message:'到了这次探索设定的截止时间。'});return'continue';}
 if(d.stopReason&&d.stage!=='merge'&&d.stage!=='deliver'){await toStage(c,id,'merge');return'continue';}
 switch(d.stage){
  case 'understand':return stageUnderstand(c,run,sl);
  case 'expand':return stageExpand(c,run,sl);
  case 'dedupe':return stageDedupe(c,run);
  case 'screen':return stageScreen(c,run,sl);
  case 'research':return stageResearch(c,run,sl);
  case 'diagnose':return stageDiagnose(c,run,sl);
  case 'constraints':return stageConstraints(c,run,sl);
  case 'review':return stageReview(c,run,sl);
  case 'merge':return stageMerge(c,run);
  default:return stageDeliver(c,run);
 }
}

registerJob('exploration.understand',{
 async slice(c,job,t){
  const run=await get<X.ExploreRun>(c,KIND.run,job.target_id);if(!run||run.data.state!=='draft')return{done:true};if(!(await(await import('./workspace-exploration')).workspaceExploreAccess(c,run.data)).active){await finishCancelled(c,run.id,false,true);return{done:true,outcome:'cancelled'};}
  if(await t.cancelled())return{done:true,outcome:'cancelled'};
  const r=await doUnderstand(c,run,sliceOf(job,t));
  if(!r.ok){
   if(r.kind==='lost')return{done:false,checkpoint:{}};if(r.kind==='cancelled')return{done:true,outcome:'cancelled'};
   await updateRun(c,run.id,d=>d.state!=='draft'?null:{...d,understandState:'failed',understandError:{code:r.code,message:r.message}},()=>({events:[log(fill('处境理解没有完成：{reason}',{reason:r.message}))]}));
   return{done:true};
  }
  await updateRun(c,run.id,d=>{if(d.state!=='draft')return null;const n={...d,...r.patch} as X.ExploreRun;n.state=preStartState(n);return n;},n=>({events:[['state',{state:n.state}]]}));
  return{done:true};
 },
 async failed(c,job,err){await updateRun(c,job.target_id,d=>d.state!=='draft'?null:{...d,understandState:'failed',understandError:{code:err.class,message:err.message}});},
});
registerJob('exploration.run',{
 async slice(c,job,t){
  const r=await advance(c,job.target_id,sliceOf(job,t));
  if(r==='continue'||r==='lost')return{done:false,checkpoint:{step:r}};
  return r==='cancelled'?{done:true,outcome:'cancelled'}:{done:true};
 },
 async failed(c,job,err){await finishFailed(c,job.target_id,err);},
});

// ——— requests ——————————————————————————————————————————————————————————
function newRunData(c:Ctx,p:{caseId:string;title?:string;statement:string;constraints:Constraint[];avoid:string[];resources:string;requested?:number;budget?:z.output<typeof X.budgetInput>;mode?:'confirm'|'continue'},currency:string):X.ExploreRun{
 const requested=p.requested??SCALE.default;const def=defaultBudget(requested);
 return{caseId:p.caseId,snapshotId:'',question:(p.title||p.statement).slice(0,200),understanding:null,constraints:p.constraints,requested,scaleCap:SCALE.max,
  budget:{money:p.budget?.money??def.money,currency,maxCalls:p.budget?.maxCalls??def.maxCalls,maxSearches:p.budget?.maxSearches??def.maxSearches,deadlineMinutes:p.budget?.deadlineMinutes??def.deadlineMinutes},
  state:'draft',stage:'understand',counts:{...ZERO_COUNTS,requested},cancelRequested:false,jobId:null,configVersion:CONFIG_VERSION,revisionOf:null,version:1,gaps:[],error:null,startedAt:null,endedAt:null,priorities:DEFAULT_PRIORITIES,lang:c.lang,
  title:p.title??'',statement:p.statement,avoid:p.avoid,resources:p.resources,situation:null,situationNotes:[],suggestions:[],answers:{},understandState:'pending',understandError:null,understandRuns:1,
  dims:null,goals:[],probes:[],expand:null,researchIds:null,queriesDone:false,searchStatus:'not_started',notes:[],stopReason:null,packageId:null,deadlineAt:null,starts:0,conflicts:[],revision:null,seed:null,demo:c.demo,
  ...(p.mode?{firstRound:p.mode}:{})};
}
const uniqueIds=(cs:Constraint[])=>{if(new Set(cs.map(k=>k.id)).size!==cs.length)uFail('VALIDATION_FAILED','两条硬约束用了同一个编号。');return cs;};
/** v3 B08 (2026-11-15) 私有引用动态重核: a reference to one of the person's materials is checked again whenever it is
 *  read, not only when it was made. Which of these materials still exist for this account. */
async function liveMaterials(c:Ctx,ids:(string|null|undefined)[]){
 const out=new Set<string>();for(const id of new Set(ids.filter((x):x is string=>!!x)))if(await get(c,KIND.material,id))out.add(id);return out;
}
/** A run as the person may see it now: a situation item quoting a material deleted since keeps its summary, but the
 *  material's words are no longer shown and it says the source is gone. */
async function checkedView(c:Ctx,v:ReturnType<typeof view>){
 const items=(v.situation??[]) as X.SituationItem[];const alive=await liveMaterials(c,items.map(s=>s.source?.materialId));
 return{...v,situation:v.situation?items.map(s=>{const m=s.source?.materialId;if(!m||alive.has(m))return s;const {quote:_q,...src}=s.source;return{...s,source:{...src,gone:true}};}):v.situation};
}
function view(rec:Rec<X.ExploreRun>,counts?:Counts){const d=rec.data;
 return{id:rec.id,version:rec.version,runVersion:d.version,demo:rec.demo,createdAt:rec.createdAt,updatedAt:rec.updatedAt,caseId:d.caseId,snapshotId:d.snapshotId||null,title:d.title||d.question,question:d.question,statement:d.statement,
  state:d.state,stage:d.stage,counts:counts??d.counts,requested:d.requested,scaleCap:d.scaleCap,budget:d.budget,constraints:d.constraints,avoid:d.avoid,resources:d.resources,
  situation:d.situation,situationNotes:d.situationNotes,understanding:d.understanding,suggestions:d.suggestions,answers:d.answers,openQuestions:criticalOpen(d).map(m=>m.id),
  understandState:d.understandState,understandError:d.understandError,priorities:d.priorities??DEFAULT_PRIORITIES,gaps:d.gaps,notes:d.notes,error:d.error,stopReason:d.stopReason,
  startedAt:d.startedAt,endedAt:d.endedAt,deadlineAt:d.deadlineAt,revisionOf:d.revisionOf,revision:d.revision,packageId:d.packageId,searchStatus:d.searchStatus,cancelRequested:d.cancelRequested,
  dims:d.dims,goals:d.goals,probes:d.probes,configVersion:d.configVersion,seed:d.seed};}

export async function createForUnderstanding(c:Ctx,body:unknown,op:Plan['op']|null,seed?:{workspaceThread?:string;guards:NonNullable<Plan['guards']>;records:(caseId:string,runId:string)=>NewRec[]}){
 const p=parse(X.understandInput,body);uniqueIds(p.constraints);
 const runId=uid();let caseId=p.caseId??'';const create:NewRec[]=[];
 if(caseId)await need<CaseData>(c,KIND.case,caseId,'这个事项');
 else{caseId=uid();create.push({kind:KIND.case,id:caseId,state:'active',data:{title:(p.title||p.statement).slice(0,60),goal:p.statement.slice(0,2000),status:'active',createdFrom:{kind:'exploration',id:runId}} satisfies CaseData});}
 if(seed)create.push(...seed.records(caseId,runId));
 const {value:cfg}=await budgetConfig(c);
 const data=newRunData(c,{...p,caseId},cfg.currency);if(seed?.workspaceThread)data.workspaceOrigin=true;
 create.push({kind:KIND.run,id:runId,caseId,state:'draft',data});
 const job=enqueueStmt(c,{kind:'exploration.understand',targetId:runId,idempotencyKey:`understand:${runId}:1`});
 const resp=()=>({run:view({kind:KIND.run,id:runId,parentId:'',caseId,version:1,state:'draft',demo:c.demo,createdAt:at(c),updatedAt:at(c),deletedAt:null,data}),jobId:job.id});
 const r=await commit(c,{create,guards:seed?.guards,extra:[job.stmt,eventStmt(c,runId,'state',{state:'draft'}),eventStmt(c,runId,'log',{text:'已收到你的陈述，正在整理处境。'})],op:op??undefined,audit:[{action:'exploration.create',kind:KIND.run,id:runId,meta:{caseCreated:!p.caseId,requested:data.requested}}]},resp);
 return r.replayed?r.response:resp();
}
async function reunderstand(c:Ctx,id:string,op:Plan['op']|null){
 const rec=await need<X.ExploreRun>(c,KIND.run,id,LABEL);
 if(!PRE.includes(rec.data.state))uFail('STATE_CONFLICT','探索已经开始或已经结束，不能重新整理；可以用“有了新信息”生成新版本。');
 if(rec.data.understandState==='pending'&&rec.data.state==='draft'){const jobs=await jobsOfTarget(c,id);if(jobs.some(j=>j.kind==='exploration.understand'&&(j.state==='queued'||j.state==='running')))uFail('STATE_CONFLICT','还在整理你的处境，请稍候。');}
 const n=(rec.data.understandRuns??1)+1;const job=enqueueStmt(c,{kind:'exploration.understand',targetId:id,idempotencyKey:`understand:${id}:${n}`});
 const r=await updateRun(c,id,d=>({...d,state:'draft',understandState:'pending',understandError:null,understandRuns:n}),()=>({extra:[job.stmt],events:[['state',{state:'draft'}],log('重新整理处境。')],op:op??undefined}),x=>({run:view(x),jobId:job.id}));
 return r.replay??{run:view(r.rec),jobId:job.id};
}
async function patchRun(c:Ctx,id:string,body:unknown){
 const p=parse(X.patchInput,body);const rec=await need<X.ExploreRun>(c,KIND.run,id,LABEL);
 if(rec.version!==p.version)uFail('VERSION_CONFLICT','这次探索已经有新的变化，请刷新后再改；你的输入还在。');
 if(!PRE.includes(rec.data.state))uFail('STATE_CONFLICT','探索已经开始或已经结束，不能再改；可以用“有了新信息”生成新版本。');
 const d=structuredClone(rec.data);
 if(p.title!==undefined)d.title=p.title;if(p.question!==undefined)d.question=p.question;
 if(p.situation){const prev=new Map((d.situation??[]).map(s=>[s.id,s]));let next=Math.max(0,...(d.situation??[]).map(s=>Number(s.id.slice(1))||0));
  d.situation=p.situation.map(s=>{const o=s.id?prev.get(s.id):undefined;
   if(o&&o.text===s.text&&o.kind===s.kind)return{...o,confirmed:s.confirmed??o.confirmed};
   return{id:o?.id??'s'+(++next),text:s.text,kind:s.kind,source:o&&o.text===s.text?o.source:{type:'user' as const},important:o?.important??true,confirmed:s.confirmed??true,editedByUser:true};});}
 if(p.understanding){if(!d.understanding)uFail('STATE_CONFLICT','处境还没有整理完，请稍候再改任务理解。');d.understanding={...d.understanding,...p.understanding};}
 if(p.answers){const ids=new Set((d.understanding?.missing??[]).map(m=>m.id));
  for(const a of p.answers){if(!ids.has(a.id))uFail('VALIDATION_FAILED','回答的问题不在这次的问题列表里。');
   if(!a.answer&&!a.assume)delete d.answers[a.id];else d.answers[a.id]={answer:a.answer??null,assume:a.assume??null,at:at(c)};}}
 if(p.constraints)d.constraints=uniqueIds(p.constraints);
 if(p.avoid)d.avoid=p.avoid;if(p.resources!==undefined)d.resources=p.resources;
 if(p.requested!==undefined)d.requested=p.requested;
 if(p.budget)d.budget={...d.budget,...Object.fromEntries(Object.entries(p.budget).filter(([,v])=>v!==undefined))};
 const dismissed=[...(p.dismissSuggestion?[p.dismissSuggestion]:[]),...(p.dismissSuggestions??[])];
 if(dismissed.length)d.suggestions=d.suggestions.filter(s=>!dismissed.includes(s.id));
 if(d.state!=='draft'||d.understandState!=='pending')d.state=preStartState(d);
 d.counts={...d.counts,requested:d.requested};
 const r=await commit(c,{change:[{rec,data:d,state:d.state}],extra:[eventStmt(c,id,'state',{state:d.state})],audit:[{action:'exploration.edit',kind:KIND.run,id,meta:{fields:Object.keys(p).filter(k=>k!=='version')}}]});
 return{run:await checkedView(c,view((r as any).changed[0]))};
}
async function startRun(c:Ctx,body:unknown,op:Plan['op']|null){
 const p=parse(X.startInput,body);let runId:string;
 if('runId' in p)runId=p.runId;
 else{
  // a direct start (v3 B01) is one atomic write — the run, already queued, its job and the idempotency key — so two
  // identical requests can never leave a second, startable run behind (the D2 review)
  await need<CaseData>(c,KIND.case,p.caseId,'这个事项');uniqueIds(p.constraints);
  if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return again.response;}
  const {value:cfg}=await budgetConfig(c);const id=uid();
  const snap=await makeSnapshot(c,p.caseId,'exploration');
  const data=newRunData(c,p,cfg.currency);
  const job=enqueueStmt(c,{kind:'exploration.run',targetId:id,idempotencyKey:`run:${id}:1`});
  Object.assign(data,{understandState:'pending',state:'queued',stage:'understand',snapshotId:snap.id,startedAt:at(c),deadlineAt:new Date(nowMs(c)+data.budget.deadlineMinutes*60_000).toISOString(),starts:1,jobId:job.id});
  const made=await commit(c,{create:[{kind:KIND.run,id,caseId:p.caseId,state:'queued',data}],extra:[job.stmt],op:op??undefined,
   audit:[{action:'exploration.create',kind:KIND.run,id,meta:{direct:true}},{action:'exploration.start',kind:KIND.run,id,meta:{requested:data.requested,snapshot:snap.id,maxCalls:data.budget.maxCalls,money:data.budget.money}}]},
   ({created})=>({run:view(created[0] as Rec<X.ExploreRun>),jobId:job.id}));
  if(made.replayed)return made.response;
  await updateRun(c,id,d=>d,()=>({events:[['state',{state:'queued'}],log(fill('冻结资料快照：{m} 份资料，指纹 {hash}。开始探索，计划 {n} 个逻辑分支。',{m:snap.materials.length,hash:snap.hash.slice(0,12),n:data.requested}))]}));
  return{run:view(made.created[0] as Rec<X.ExploreRun>),jobId:job.id};
 }
 const rec=await need<X.ExploreRun>(c,KIND.run,runId,LABEL);await(await import('./workspace-exploration')).assertWorkspaceExploreReadable(c,runId);
 const check=(d:X.ExploreRun)=>{
  if(d.state==='needs_critical_input')uFail('REQUIRES_USER_INPUT','还有关键问题没有回答：回答它们，或写下先按什么假设探索。',{questions:criticalOpen(d).map(m=>m.text.slice(0,120))});
  if(d.state==='draft'&&d.understandState==='pending')uFail('STATE_CONFLICT','还在整理你的处境，请等整理完成再启动。');
  if(isTerminal(d.state))uFail('STATE_CONFLICT','这次探索已经结束；可以用“有了新信息”生成新版本。');
  if(!PRE.includes(d.state))uFail('STATE_CONFLICT','这次探索已经在运行。');
 };
 check(rec.data);
 const snap=await makeSnapshot(c,rec.data.caseId,'exploration');
 const job=enqueueStmt(c,{kind:'exploration.run',targetId:runId,idempotencyKey:`run:${runId}:${rec.data.starts+1}`});
 const r=await updateRun(c,runId,d=>{check(d);return{...d,state:'queued',stage:d.understanding?'expand':'understand',snapshotId:snap.id,startedAt:at(c),deadlineAt:new Date(nowMs(c)+d.budget.deadlineMinutes*60_000).toISOString(),starts:d.starts+1,jobId:job.id,cancelRequested:false,stopReason:null};},
  d=>({extra:[job.stmt],events:[['state',{state:'queued'}],log(fill('冻结资料快照：{m} 份资料，指纹 {hash}。开始探索，计划 {n} 个逻辑分支。',{m:snap.materials.length,hash:snap.hash.slice(0,12),n:d.requested}))],op:op??undefined,
   audit:[{action:'exploration.start',kind:KIND.run,id:runId,meta:{requested:d.requested,snapshot:snap.id,maxCalls:d.budget.maxCalls,money:d.budget.money}}]}),x=>({run:view(x),jobId:job.id}));
 return r.replay??{run:view(r.rec),jobId:job.id};
}
async function cancelRun(c:Ctx,id:string){
 const rec=await need<X.ExploreRun>(c,KIND.run,id,LABEL);const d=rec.data;
 if(!isTerminal(d.state)){
  if(PRE.includes(d.state)){for(const j of await jobsOfTarget(c,id))if(j.state==='queued'||j.state==='running')await requestCancel(c,j.id);await finishCancelled(c,id);}
  else{const j=d.jobId?await requestCancel(c,d.jobId):null;
   if(!j||j.state==='cancelled'||j.state==='succeeded'||j.state==='failed')await finishCancelled(c,id,j?.state==='cancelled'||j?.state==='succeeded');
   else await updateRun(c,id,x=>x.cancelRequested||isTerminal(x.state)?null:{...x,cancelRequested:true},()=>({events:[log('已请求取消：正在进行的调用结束后停止，不再发起新的调用。')]}));}
 }
 const now=await need<X.ExploreRun>(c,KIND.run,id,LABEL);
 return{run:view(now,await liveCounts(c,now.data,id)),spend:await runSpend(c,id)};
}

async function health(c:Ctx){const m=await provider(c).healthCheck();const s=searchFor(c);
 // a real search needs a search price too, or it is skipped (2026-11-15)
 const p=s.kind==='openai_web_search'?priceFor((await budgetConfig(c)).value,MODEL(c)):null;
 return{model:m,search:{kind:s.kind,connected:s.kind!=='none',priced:s.kind!=='openai_web_search'||(!!p&&p.searchPerCall!==null)}};}
/** v3 B03 (2026-11-14): the counters the spec names, each from stored records — branches by state, the deep-look set,
 *  call events, fetched sources and the run's own start and end times — never from a timer or a page animation. After the
 *  D2 review: the deep look is shown as selected / finished, not as a guessed "in progress". */
async function v3Progress(c:Ctx,d:X.ExploreRun,id:string,evs:Rec<X.ExploreEvidence>[],st:Partial<Record<BranchState,number>>,log:{failed:number}){
 const deep=d.researchIds??[];
 let finished=0;if(deep.length){const r=await c.db.prepare(`SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL AND state IN ('completed','merged','rejected') AND id IN (${deep.map(()=>'?').join(',')})`).bind(c.owner,KIND.branch,id,...deep).first<{n:number}>();finished=Number(r?.n??0);}
 const read=evs.filter(e=>e.data.access==='ok');
 const running=!isTerminal(d.state)&&!PRE.includes(d.state);
 const end=d.endedAt?Date.parse(d.endedAt):running?nowMs(c):null;
 return{pruned:st.screened_out??0,deduped:st.duplicate??0,selected:deep.length,finished,failedCalls:log.failed,
  sourcesRead:read.length,sourceGroups:independentCount(read.map(e=>({id:e.id,url:e.data.url??'',excerpt:e.data.checkedAgainstOriginal?(e.data.excerpt??undefined):undefined,reprintOf:e.data.reprintOf??null}))),
  maxParallel:MAX_PARALLEL,elapsedMs:d.startedAt&&end!==null?Math.max(0,end-Date.parse(d.startedAt)):null};
}
async function getRun(c:Ctx,id:string){
 const rec=await need<X.ExploreRun>(c,KIND.run,id,LABEL);const d=rec.data;
 const [st,clog,spend,jobs,cs,cands,claims,evs,runs]=await Promise.all([stateCounts(c,id),callLog(c,id),runSpend(c,id),jobsOfTarget(c,id),get<CaseData>(c,KIND.case,d.caseId),loadCandidates(c,id),loadClaims(c,id),loadEvidence(c,id),list<X.ExploreRun>(c,KIND.run,{limit:200})]);
 const counts=countsFrom(d.requested,st,clog);
 let materials:any[]=[];try{materials=(await caseContext(c,d.caseId)).materials;}catch{materials=[];}
 const checked=claims.filter(x=>['supported','verified','contradicted'].includes(x.data.status)).length;
 const prev=d.revisionOf?runs.find(r=>r.id===d.revisionOf):null;
 return{run:await checkedView(c,view(rec,counts)),spend,health:await health(c),case:cs?{id:cs.id,title:cs.data.title}:null,materials,
  jobs:jobs.map(j=>({id:j.id,kind:j.kind,state:j.state,attempts:j.attempts,slices:j.slices,cancelRequested:!!j.cancel_requested,error:j.error_message,errorClass:j.error_class,runAfter:j.run_after,updatedAt:j.updated_at})),
  v3:await v3Progress(c,d,id,evs,st,clog),
  progress:{candidates:cands.filter(x=>!x.data.dropped).length,recommended:cands.filter(x=>x.data.recommended&&!x.data.dropped).length,dropped:cands.filter(x=>x.data.dropped).length,claims:claims.length,claimsChecked:checked,coverage:claims.length?Math.round(checked/claims.length*100)/100:0,sources:evs.length,sourcesOk:evs.filter(e=>e.data.access==='ok').length},
  revisions:runs.filter(r=>r.data.revisionOf===id).map(r=>({id:r.id,runVersion:r.data.version,state:r.data.state,createdAt:r.createdAt})),
  previous:prev?{id:prev.id,runVersion:prev.data.version,state:prev.data.state}:null};
}
async function estimate(c:Ctx,id:string){
 const rec=await need<X.ExploreRun>(c,KIND.run,id,LABEL);const d=rec.data;
 const calls=plannedCalls(d.requested,!!d.understanding,d.budget.maxSearches);
 const base={calls,searches:d.budget.maxSearches,maxCalls:d.budget.maxCalls,deadlineMinutes:d.budget.deadlineMinutes,money:d.budget.money,health:await health(c),
  note:'这是估算范围，不是报价：实际费用按调用后报告的用量结算；结果未知的调用按预留金额保留。重复的修复调用会让次数增加。'};
 if(c.demo)return{...base,demo:true,priced:true,budgeted:true,range:{low:0,high:0,currency:d.budget.currency},note:'示例空间不发起付费调用，不产生费用。'};
 const {value:cfg}=await budgetConfig(c);const p=priceFor(cfg,MODEL(c));
 const budgeted=cfg.runLimit!==null&&cfg.monthlyLimit!==null;
 if(!p)return{...base,demo:false,priced:false,budgeted,reason:'价格未配置',range:null,currency:cfg.currency};
 const avg={input:2500,output:1500},ceil={input:9000,output:10000};
 const low=estimateRange(p,calls.min,avg,ceil).low,high=estimateRange(p,calls.max,avg,ceil).high+d.budget.maxSearches*maxCost(p,searchCallMaxInput('x'.repeat(300)),SEARCH_MAX_OUTPUT,SEARCH_TOOL_CALLS);
 return{...base,demo:false,priced:true,budgeted,range:{low,high,currency:p.currency},runLimit:cfg.runLimit,monthlyLimit:cfg.monthlyLimit,priceCheckedOn:p.checkedOn};
}

const STATES_FOR_LIST=new Set<string>(['planned','generated','duplicate','screened_out','evaluated','rejected','kept','merged','completed']);
async function branches(c:Ctx,id:string,q:URLSearchParams){
 await need(c,KIND.run,id,LABEL);
 const state=q.get('state')||'';if(state&&!STATES_FOR_LIST.has(state))uFail('VALIDATION_FAILED','没有这种分支状态。');
 const limit=Math.min(200,Math.max(1,Number(q.get('limit'))||50)),offset=Math.max(0,Math.floor(Number(q.get('offset'))||0));
 const where='owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL'+(state?' AND state=?':''),vals:unknown[]=[c.owner,KIND.branch,id,...(state?[state]:[])];
 const total=Number((await c.db.prepare(`SELECT COUNT(*) n FROM u_records WHERE ${where}`).bind(...vals).first<{n:number}>())?.n??0);
 const rows=(await c.db.prepare(`SELECT id,state,data FROM u_records WHERE ${where} ORDER BY CAST(json_extract(data,'$.index') AS INTEGER) LIMIT ? OFFSET ?`).bind(...vals,limit,offset).all<{id:string;state:string;data:string}>()).results;
 const items=rows.map(r=>({id:r.id,...JSON.parse(r.data) as X.ExploreBranch}));
 const refs=[...new Set(items.map(b=>b.duplicateOf).filter(Boolean))] as string[];const titles=new Map<string,string>();
 for(const ref of refs){const b=await get<X.ExploreBranch>(c,KIND.branch,ref);if(b)titles.set(ref,b.data.title);}
 return{total,offset,limit,state:state||null,branches:items.map(b=>({id:b.id,index:b.index,batch:b.batch,title:b.title,hypothesis:b.hypothesis,mechanism:b.mechanism,keyResources:b.keyResources,tradeoff:b.tradeoff,premise:b.premise,dimension:b.dimension,questions:b.questions,
  state:b.state,duplicateOf:b.duplicateOf,duplicateOfTitle:b.duplicateOf?titles.get(b.duplicateOf)??null:null,similarity:b.similarity,rejection:b.rejection,fit:b.fit,screen:b.screen,candidateId:b.candidateId}))};
}

const SSE_MAP:Record<string,string>={call:'log',search:'log'};
/** Stored events after Last-Event-ID (or ?after=), then a look at the database about once a second for up to `waitMs`;
 *  then the stream closes and the browser reconnects with the last id it saw. */
function sse(c:Ctx,runId:string,after:number,waitMs:number){
 const enc=new TextEncoder();
 const stream=new ReadableStream<Uint8Array>({async start(ctrl){
  let last=after;const t0=Date.now();
  try{
   ctrl.enqueue(enc.encode('retry: 3000\n\n'));
   for(;;){
    const evs=await events(c,runId,last,200);
    for(const e of evs){const data=e.data&&typeof e.data==='object'?e.data:{value:e.data};ctrl.enqueue(enc.encode(`id: ${e.seq}\nevent: ${SSE_MAP[e.type]??e.type}\ndata: ${JSON.stringify({type:e.type,at:e.at,...data})}\n\n`));last=e.seq;}
    if(evs.length===200)continue;
    const run=await get<X.ExploreRun>(c,KIND.run,runId);
    if(!run||isTerminal(run.data.state)||Date.now()-t0>=waitMs)break;
    await new Promise(r=>setTimeout(r,1000));
    ctrl.enqueue(enc.encode(': waiting\n\n'));
   }
  }catch{/* the page went away or the database is busy: the browser reconnects */}
  try{ctrl.close();}catch{}
 }});
 return new Raw(new Response(stream,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'}}));
}

const RANK_EXPLAIN='排序分只用来在同一档里排先后：按你设定的权重，把费用、时间、可逆性和证据充分程度折算后加权平均。它不是成功概率。硬约束未通过的路线永远排在最后，不会进入推荐。';
/** The person's own yardsticks for the fit range (v3 B-T04 after the D2 review): the budget cap and the deadline they
 *  stated, and whether route-changing unknowns are still only provisional. */
function fitRefs(c:Ctx,d:X.ExploreRun):FitRefs{
 const cs=allConstraints(d);let budget:FitRefs['budget']=null,deadline:string|null=null;
 for(const k of cs){if(k.kind==='budget_max'&&Number.isFinite(k.amount)&&!budget)budget={amount:k.amount,currency:k.currency};if(k.kind==='deadline'&&!deadline)deadline=k.date;}
 return{budget,monthsAvailable:monthsUntil(deadline,nowMs(c))};
}
const provisionalOf=(d:X.ExploreRun)=>(d.understanding?.missing??[]).some(m=>m.critical&&!d.answers[m.id]?.answer);
function fitFor(c:Ctx,d:X.ExploreRun,item:X.ExploreCandidate,claims:Rec<X.ExploreClaim>[],weights:X.ExploreRun['priorities']){
 const status=new Map(claims.map(x=>[x.id,x.data.status]));
 const dims=fitDimensions(item,fitRefs(c,d),tallyClaims(item.claimIds.map(id=>String(status.get(id)??'')).filter(Boolean)),weights??DEFAULT_PRIORITIES);
 // a dropped or review-rejected route gets no number
 const out=!!item.dropped||item.review?.action==='reject';
 return{dims,fit:out?null:fitInterval(dims,hardOf(item.constraint,provisionalOf(d)))};
}
async function buildReport(c:Ctx,rec:Rec<X.ExploreRun>){
 const d=rec.data,id=rec.id;
 const [counts,spend,cands,evs,claims,byState]=await Promise.all([liveCounts(c,d,id),runSpend(c,id),loadCandidates(c,id),loadEvidence(c,id),loadClaims(c,id),stateCounts(c,id)]);
 const ranked=rank(cands.map(x=>({...x.data,id:x.id})),d.priorities??DEFAULT_PRIORITIES);
 const screened=(await c.db.prepare("SELECT id,data FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND state='screened_out' AND deleted_at IS NULL ORDER BY CAST(json_extract(data,'$.index') AS INTEGER) LIMIT 300").bind(c.owner,KIND.branch,id).all<{id:string;data:string}>()).results.map(r=>{const b=JSON.parse(r.data) as X.ExploreBranch;return{id:r.id,title:b.title,reason:b.rejection,by:b.screen?.by??null};});
 const pkg=d.packageId?await get<X.ExplorePackage>(c,KIND.pkg,d.packageId):null;
 const snap=d.snapshotId?await get<SnapshotData>(c,KIND.snapshot,d.snapshotId):null;
 const docs=await list<X.ExportDoc>(c,KIND.exportDoc,{parentId:id,limit:20});const quoted=await liveMaterials(c,docs.flatMap(x=>x.data.quotedMaterials??[]));
 const exports=docs.map(x=>exportMeta(id,x.id,x.data,x.createdAt,quoted));
 const live=!isTerminal(d.state);
 const [bs]=live?[await loadBranches(c,id)]:[[]];
 const {value:cfg}=await budgetConfig(c);
 const cb=basisOf(d,claims.map(cl=>({id:cl.id,status:cl.data.status,conflict:cl.data.conflict})));
 const shown=await checkedView(c,view(rec,counts));
 const gmap=new Map(ranked.map(r=>[r.item.id,gatesOf(r.item,cands,claims,evs,at(c).slice(0,10))]));
 // 2026-11-15: a route whose own gate the person said they cannot meet is shown as blocked, not recommended
 const blockedIds=new Set([...gmap].filter(([,gs])=>gs.some(g=>!g.inherited&&g.answer&&!g.answer.met)).map(([id])=>id));
 // 2026-11-16: and one with a condition the person answered 卡住
 const condBlocked=new Set(ranked.filter(r=>needAnsweredNo(r.item,d.capacity)).map(r=>r.item.id));
 const shownRanked=ranked.map(r=>({...r.item,recommended:r.item.recommended&&!blockedIds.has(r.item.id)&&!condBlocked.has(r.item.id),blockedByGate:blockedIds.has(r.item.id),blockedByCondition:condBlocked.has(r.item.id)}));
 const vf=answeredFirst(verifyFirstOf(pkg?(pkg.data.diagnosis??null):(d.diagnosis??null),cands,shownRanked,gmap),gmap);
 return{run:shown,spend,spendText:{spent:moneyText(spend.spent,spend.currency),held:moneyText(spend.held,spend.currency)},package:pkg?{id:pkg.id,...pkg.data}:null,
  candidates:ranked.map(r=>{const f=fitFor(c,d,r.item,claims,d.priorities??DEFAULT_PRIORITIES);return{...r.item,recommended:r.item.recommended&&!blockedIds.has(r.item.id)&&!condBlocked.has(r.item.id),blockedByGate:blockedIds.has(r.item.id),blockedByCondition:condBlocked.has(r.item.id),tier:r.tier,score:r.score,parts:r.parts,fit:d.prioritiesSetAt?f.fit:null,fitDims:f.dims,gates:gmap.get(r.item.id)??[],conditionsLive:[...liveConditions(r.item.conditions??[],cb,claims,evs,(shown.situation??[]) as X.SituationItem[],r.item.conditionAnswers),...liveTime(r.item,d.capacity),...gateConditions(gmap.get(r.item.id)??[])]};}),
  verifyFirst:vf,
  fitConfirmed:!!d.prioritiesSetAt,
  evidence:evs.map(e=>{const {pageText,...rest}=e.data as X.ExploreEvidence&{pageText?:unknown};return{id:e.id,...rest,link:e.data.checkedAgainstOriginal?quoteLink(e.data.url,e.data.excerpt):null};}),
  claims:claims.map(x=>({id:x.id,...x.data,groups:groupsOfClaim(x,evs)})),
  constraints:allConstraints(d),branchStates:byState,screenedOut:screened,screenedOutMore:Math.max(0,(byState.screened_out??0)-screened.length),
  snapshot:snap?{id:snap.id,hash:snap.data.hash,materials:snap.data.materials.map(m=>({id:m.id,title:m.title})),facts:snap.data.facts.length}:null,
  gaps:live?gapsOf(d,bs,claims,cands):d.gaps,partial:!(d.state==='completed'||d.state==='completed_with_gaps'),conflicts:d.conflicts,dims:d.dims,goals:d.goals,probes:d.probes,
  priorities:d.priorities??DEFAULT_PRIORITIES,explain:RANK_EXPLAIN,exports,currency:cfg.currency,
  // a frozen package shows the diagnosis it was delivered with; a running or package-less run shows the live one
  diagnosis:pkg?(pkg.data.diagnosis??null):(d.diagnosis??null),
  ...(await receiptsOf(c,id))};
}
/** 2026-11-15 (after B-T06): the institutional gates of a route: those of its own branch (a rule shared by several
 *  routes is one claim naming all their branches) and, for information only, those of branches merged into it — never
 *  another route's. Per gate: the rule, how far its current text is known and since when it applies, the original
 *  passages, the sources set aside as an earlier version, and what the person still has to confirm. */
function gatesOf(cand:X.ExploreCandidate&{id:string},cands:Rec<X.ExploreCandidate>[],claims:Rec<X.ExploreClaim>[],evs:Rec<X.ExploreEvidence>[],today:string){
 const merged=new Set(cands.filter(x=>x.data.mergedInto===cand.id).map(x=>x.data.branchId));
 const whose=(cl:Rec<X.ExploreClaim>)=>{const bs=[cl.data.branchId,...(cl.data.gate?.branchIds??[])];return bs.includes(cand.branchId)?'own':bs.some(b=>merged.has(b))?'inherited':null;};
 const seen=new Set<string>();
 return claims.filter(cl=>cl.data.gate&&whose(cl)).sort((a,b)=>(whose(a)==='own'?0:1)-(whose(b)==='own'?0:1)).flatMap(cl=>{const g=cl.data.gate!;if(seen.has(g.rule))return[];seen.add(g.rule);
  const mine=evs.filter(e=>cl.data.evidenceIds.includes(e.id)&&e.data.access==='ok');
  const {currency,from,official}=gateCurrency(mine.map(e=>({effectiveFrom:e.data.effectiveFrom??null,publishedAt:e.data.publishedAt??null,official:!!e.data.official,checked:!!e.data.checkedAgainstOriginal,stance:e.data.stance,excluded:!!e.data.stale||!!e.data.outOfScope})),today);
  const live=(e:Rec<X.ExploreEvidence>)=>e.data.checkedAgainstOriginal&&!e.data.outOfScope&&!e.data.stale&&(e.data.stance==='supports'||e.data.stance==='contradicts');
  const sources=mine.filter(live).sort((a,b)=>Number(!!b.data.official)-Number(!!a.data.official)||Number(!!b.data.effectiveFrom)-Number(!!a.data.effectiveFrom)).slice(0,3)
   .map(e=>({url:e.data.url,title:e.data.title,excerpt:e.data.excerpt,official:!!e.data.official,publishedAt:e.data.publishedAt??null,effectiveFrom:e.data.effectiveFrom??null,stance:e.data.stance,link:quoteLink(e.data.url,e.data.excerpt)}));
  return[{claimId:cl.id,rule:g.rule,text:cl.data.text,claimStatus:cl.data.status,currency,effectiveFrom:from,officialUndated:currency==='unconfirmed'&&official,inherited:whose(cl)==='inherited',personConditions:g.personConditions,answer:g.answer??null,
   source:sources[0]??null,sources,setAside:mine.filter(e=>e.data.superseded).map(e=>({title:e.data.title,url:e.data.url,date:e.data.effectiveFrom??e.data.publishedAt??null,exclusion:e.data.exclusion??[]}))}];});
}
/** 2026-11-15: when the first check is about a gate the person has since answered (its rule named in the check), it says
 *  so and points at the outcome that answer matches: "met" the one that raises a route depending on the rule, "cannot"
 *  one that lowers or switches it. */
function answeredFirst<V extends {from:string;unknown:string;action:string;outcomes:{effect:string;routes:{id:string}[]}[]}>(v:V|null,gmap:Map<string,ReturnType<typeof gatesOf>>):(V&{answered?:{rule:string;met:boolean;receivedAt:string;outcome:number|null}})|null{
 if(!v)return v;const core=(r:string)=>/「([^」]+)」/.exec(r)?.[1]??r;const said=v.unknown+' '+v.action;
 const names=(r:string)=>said.includes(r)||(core(r).replace(/[\s・·]/g,'').length>=4&&said.includes(core(r)));
 for(const [routeId,gs] of gmap)for(const g of gs){if(g.inherited||!g.answer||!names(g.rule))continue;
  const gated=new Set([...gmap].filter(([,xs])=>xs.some(y=>!y.inherited&&y.rule===g.rule)).map(([id])=>id));gated.add(routeId);
  const i=v.outcomes.findIndex(o=>o.routes.some(r=>gated.has(r.id))&&(g.answer!.met?o.effect==='up':o.effect!=='up'));
  return{...v,answered:{rule:g.rule,met:g.answer.met,receivedAt:g.answer.receivedAt,outcome:i>=0?i:null}};}
 return v;
}
/** A gate of the route's own as one of its conditions: to check — the rule can be confirmed from its text, but whether
 *  the person meets it only they can say. A gate inherited from a merged branch is shown, not counted. */
function gateConditions(gs:ReturnType<typeof gatesOf>){
 return gs.filter(g=>!g.inherited).map(g=>({id:'gate-'+g.claimId,text:fill('满足{rule}的现行条件',{rule:g.rule}),polarity:'need' as const,status:(g.answer?(g.answer.met?'met':'blocked'):'to_check') as 'met'|'blocked'|'to_check',basis:{kind:'gate',claimId:g.claimId,rule:g.rule},
  notes:[...(g.answer?[fill(g.answer.met?'按你 {date} 记的回执：这几项都能满足。':'按你 {date} 记的回执：有一项做不到。',{date:g.answer.receivedAt})]:[]),
   g.currency==='current'?fill(g.answer?'现行规则已在官方原文核对，自 {date} 起施行。':'现行规则已在官方原文核对，自 {date} 起施行；你是否满足还没有确认。',{date:g.effectiveFrom!})
   :g.currency==='outdated'?fill(g.answer?'官方原文写明自 {date} 起施行的规定和这条说法不同，要按原文重新核对。':'官方原文写明自 {date} 起施行的规定和这条说法不同，要按原文重新核对；你是否满足还没有确认。',{date:g.effectiveFrom!})
   :g.currency==='unconfirmed'?(g.officialUndated?'读到了官方页面，但页面没有写明这条规定从何时起施行，是否仍是现行规则待核。':'只读到非官方或较旧的说法，现行官方规则还没有核对。'):'还没有读到这条规则的原文。']}));
}
/** v3 Q02: the sources that count for a claim, grouped by origin (an original and its reprints are one group). */
function groupsOfClaim(cl:Rec<X.ExploreClaim>,evs:Rec<X.ExploreEvidence>[]){
 const counted=evs.filter(e=>cl.data.evidenceIds.includes(e.id)&&e.data.access==='ok'&&e.data.checkedAgainstOriginal&&!e.data.stale&&!e.data.outOfScope&&e.data.stance==='supports'&&e.data.directness==='direct');
 return sourceGroups(counted.map(e=>({id:e.id,url:e.data.url??'',excerpt:e.data.excerpt??undefined,reprintOf:e.data.reprintOf??null})));
}
/** v3 Q01: a route's conditions as they stand now, each with what it rests on and, for a claim, the first source that
 *  counts for it (with a link that opens the original at the quoted words). */
function liveConditions(xs:RouteCondition[],b:CondBasis,claims:Rec<X.ExploreClaim>[],evs:Rec<X.ExploreEvidence>[],situation:X.SituationItem[],answers?:Record<string,CondAnswer>|null){
 const cl=new Map(claims.map(x=>[x.id,x])),sit=new Map(situation.map(s=>[s.id,s]));
 const counts=(v:Rec<X.ExploreEvidence>)=>v.data.access==='ok'&&v.data.checkedAgainstOriginal&&!v.data.stale&&!v.data.outOfScope;
 return xs.map(k=>{const ans=answers?.[k.id];const status=conditionNow(k,b,answers);let basis:Record<string,unknown>|null=null;
  if(k.basis?.kind==='claim'){const x=cl.get(k.basis.id);if(x){const mine=evs.filter(v=>x.data.evidenceIds.includes(v.id)&&counts(v));
   const e=mine.find(v=>v.data.stance==='supports'&&v.data.directness==='direct')??(x.data.status==='contradicted'?mine.find(v=>v.data.stance==='contradicts'):undefined);
   basis={kind:'claim',id:x.id,text:x.data.text,status:x.data.status,check:x.data.check??'public',receipts:(x.data.receiptIds??[]).length,source:e?{url:e.data.url,title:e.data.title,excerpt:e.data.excerpt,stance:e.data.stance,link:quoteLink(e.data.url,e.data.excerpt)}:null};}}
  else if(k.basis?.kind==='fact'){const s=sit.get(k.basis.id);
   // whose words: the person's own, or an uploaded material's (shown only while the material is still there)
   if(s)basis={kind:'fact',id:s.id,text:s.text,stated:statedByPerson(s),from:s.source.type,gone:!!s.source.gone,quote:s.source.gone?null:(s.source.quote??null)};}
  return{id:k.id,text:k.text,polarity:k.polarity,status,basis,notes:ans?[...answerNotes(ans,k),...k.notes]:k.notes,...(ans?{answer:{holds:ans.holds,receivedAt:ans.receivedAt,lasting:!!ans.lasting,from:ans.from??null,to:ans.to??null,basis:ans.basis??'self_record'},lasting:answerCounts(ans)?(ans.lasting?status:'to_check'):null}:{})};});
}
/** v3 Q01: the check to do first. The diagnosis's own when it points at routes that are still there (a merged route is
 *  followed to the one it was merged into); otherwise the top route's first step, with its done and exit rules. */
function verifyFirstOf(diag:Diagnosis|null,cands:Rec<X.ExploreCandidate>[],ranked:(X.ExploreCandidate&{id:string;blockedByGate?:boolean;blockedByCondition?:boolean})[],gates:Map<string,ReturnType<typeof gatesOf>>=new Map()){
 const byBranch=new Map(cands.map(x=>[x.data.branchId,x]));const byId=new Map(cands.map(x=>[x.id,x]));
 const route=(branchId:string)=>{let x=byBranch.get(branchId);for(let i=0;x&&x.data.mergedInto&&i<5;i++)x=byId.get(x.data.mergedInto);return x&&!(x.data.dropped&&!x.data.mergedInto)?{id:x.id,title:x.data.title,dropped:false}:null;};
 const v=diag?.verifyFirst;
 if(v){const outcomes=v.outcomes.map(o=>({if:o.if,then:o.then,effect:o.effect,routes:[...new Map(o.routeIds.map(route).filter((r):r is NonNullable<typeof r>=>!!r).map(r=>[r.id,r])).values()]})).filter(o=>o.routes.length);
  if(outcomes.length)return{from:'diagnosis' as const,unknown:v.unknown,whyFirst:v.whyFirst,action:v.action,steps:v.steps,minutes:v.minutes,cost:v.cost,deadlineDays:v.deadlineDays,outcomes};}
 // 2026-11-15 (after B-T06): without a usable diagnosis, a route's own unconfirmed institutional gate comes first — a
 // recommended route's, else any route still in the report, in rank order (one the person named can sit lower). It
 // decides whether that route (and any other route depending on the same rule) is open at all.
 const own=(id:string)=>(gates.get(id)??[]).filter(g=>!g.inherited&&!g.answer);
 const hasGate=(x:X.ExploreCandidate&{id:string;blockedByCondition?:boolean})=>!x.dropped&&!x.blockedByCondition&&own(x.id).length>0;
 const gated=ranked.find(x=>x.recommended&&hasGate(x))??ranked.find(hasGate);
 if(gated){const g=own(gated.id)[0];const ref=(x:X.ExploreCandidate&{id:string})=>({id:x.id,title:x.title,dropped:false});
  const shares=(x:X.ExploreCandidate&{id:string})=>own(x.id).some(y=>y.rule===g.rule);
  const sharing=ranked.filter(x=>!x.dropped&&!x.blockedByCondition&&x.id!==gated.id&&shares(x)).map(ref);
  const others=ranked.filter(x=>x.recommended&&!x.dropped&&x.id!==gated.id&&!shares(x)).slice(0,2).map(ref);
  const routes=[ref(gated),...sharing];
  return{from:'gate' as const,unknown:fill('你是否满足{rule}的现行条件',{rule:g.rule}),
   whyFirst:sharing.length?fill('「{title}」等 {n} 条路线能不能走，取决于这条规则；不依赖它的路线不受影响。对照原文逐条确认，几天内就能有答案。',{title:gated.title,n:routes.length}):fill('「{title}」能不能走，取决于这条规则；不依赖它的路线不受影响。对照原文逐条确认，几天内就能有答案。',{title:gated.title}),
   action:g.currency==='current'?fill('对照{rule}的官方原文，逐条确认下面几项。',{rule:g.rule}):fill('先找到{rule}的现行官方原文，再逐条确认下面几项。',{rule:g.rule}),
   steps:g.personConditions.length?g.personConditions.map(x=>fill('确认：{x}',{x})):['逐条确认这条规则的每一项要求，你是否都能满足。'],minutes:60,cost:'',deadlineDays:7,
   outcomes:[{if:'这几项都能满足',then:fill('「{title}」可以继续，按它自己的条件比较。',{title:gated.title}),effect:'up' as const,routes},
    {if:'有一项做不到',then:others.length?fill('「{title}」先放下，优先比较：{x}。',{title:gated.title,x:others.map(o=>o.title).join('、')}):fill('「{title}」先放下。',{title:gated.title}),effect:'switch' as const,routes:[...routes,...others]}]};}
 const open=(x:X.ExploreCandidate&{blockedByGate?:boolean;blockedByCondition?:boolean})=>!x.dropped&&!x.blockedByGate&&!x.blockedByCondition;
 const top=ranked.find(x=>x.recommended&&open(x)&&x.firstValidation?.action&&!x.firstValidation.vague)??ranked.find(x=>open(x)&&x.firstValidation?.action);
 if(!top)return null;const f=top.firstValidation;const r={id:top.id,title:top.title,dropped:false};
 return{from:'route' as const,unknown:'',whyFirst:f.why??'',action:f.action,steps:(f.inputs??[]).map(i=>fill('准备：{x}',{x:i})),minutes:f.minutes??null,cost:f.cost,deadlineDays:null,
  outcomes:[...(f.doneWhen?[{if:f.doneWhen,then:fill('继续「{title}」。',{title:top.title}),effect:'up' as const,routes:[r]}]:[]),...(f.exitWhen?[{if:f.exitWhen,then:top.fallback?fill('换到备选：{x}',{x:top.fallback}):fill('「{title}」先放下。',{title:top.title}),effect:'down' as const,routes:[r]}]:[])]};
}
const exportMeta=(runId:string,id:string,x:X.ExportDoc,createdAt:string,alive?:Set<string>)=>({id,filename:x.filename,chars:x.chars,hash:x.hash,partial:x.partial,createdAt,url:`/api/v2/explorations/${runId}/exports/${id}`,
 stale:!!alive&&(x.quotedMaterials??[]).some(m=>!alive.has(m))});
const lx=(c:Ctx)=>({t:(s:string,v?:Record<string,string|number>)=>translate(CATALOG,c.lang,s,v),x:(s:string)=>translateText(CATALOG,c.lang,s),date:(iso:string)=>iso.slice(0,16).replace('T',' ')+' UTC',
 sep:c.lang==='en'?': ':'：',paren:(v:string)=>c.lang==='en'?' ('+v+')':'（'+v+'）'});
async function exportRun(c:Ctx,id:string,op:Plan['op']|null){
 const rec=await need<X.ExploreRun>(c,KIND.run,id,LABEL);
 if(PRE.includes(rec.data.state))uFail('STATE_CONFLICT','探索还没有开始，没有可以导出的结果。');
 const rep=await buildReport(c,rec);
 let text:string;try{text=buildMarkdown(rep,lx(c));}catch{uFail('STATE_CONFLICT','这次没有生成导出文件；结构化结果没有受影响，可以重试导出。');}
 const safe=(rec.data.title||rec.data.question).replace(/[\\/:*?"<>|\r\n]+/g,' ').trim().slice(0,60)||'exploration';
 const quotedMaterials=[...new Set(((rep.run.situation??[]) as X.SituationItem[]).filter(s=>s.source?.materialId&&s.source.quote).map(s=>s.source.materialId!))];
 const data:X.ExportDoc={runId:id,packageId:rec.data.packageId,format:'markdown',filename:`${safe}-v${rec.data.version}${rep.partial?'-partial':''}.md`,chars:text.length,hash:await sha256(text),text,partial:rep.partial,quotedMaterials};
 const expId=uid();
 const r=await commit(c,{create:[{kind:KIND.exportDoc,id:expId,parentId:id,caseId:rec.data.caseId,state:'ready',data}],op:op??undefined,audit:[{action:'exploration.export',kind:KIND.run,id,meta:{chars:text.length,partial:rep.partial}}]},({created})=>({export:exportMeta(id,expId,data,created[0].createdAt)}));
 return r.replayed?r.response:{export:exportMeta(id,expId,data,r.created[0].createdAt)};
}
async function download(c:Ctx,id:string,expId:string){
 const x=await need<X.ExportDoc>(c,KIND.exportDoc,expId,'这份导出');if(x.parentId!==id)uFail('NOT_FOUND','这份导出不存在，或不属于当前账户。');
 // a file that quotes a material deleted since is not handed out again: a new export leaves those words out
 const q=x.data.quotedMaterials??[];if(q.length&&(await liveMaterials(c,q)).size<q.length)uFail('STATE_CONFLICT','这份导出引用的资料已经删除：请重新导出一份（新的一份不再包含那份资料的原文）。');
 return new Raw(new Response(x.data.text,{headers:{'Content-Type':'text/markdown; charset=utf-8','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(x.data.filename)}`}}));
}
async function setPriorities(c:Ctx,id:string,body:unknown){
 const p=parse(X.prioritiesInput,body);await need(c,KIND.run,id,LABEL);
 // the person set these themself: from now on the report shows a fit range (v3 B-T04)
 await updateRun(c,id,d=>({...d,priorities:p,prioritiesSetAt:at(c)}));
 const [cands,claims,rec]=await Promise.all([loadCandidates(c,id),loadClaims(c,id),need<X.ExploreRun>(c,KIND.run,id,LABEL)]);const items=cands.map(x=>({...x.data,id:x.id}));const ranked=rank(items,p);
 return{priorities:p,explain:RANK_EXPLAIN,fitConfirmed:true,ranked:ranked.map(r=>{const f=fitFor(c,rec.data,r.item,claims,p);return{id:r.item.id,tier:r.tier,score:r.score,parts:r.parts,fit:f.fit,fitDims:f.dims};})};
}

/** "有了新信息": a new run next to the old one (which stays as it was), with what changed and which earlier routes the
 *  change affects: every earlier route is checked again against the new hard constraints. */
async function reviseRun(c:Ctx,id:string,body:unknown,op:Plan['op']|null){
 const p=parse(X.reviseInput,body);const old=await need<X.ExploreRun>(c,KIND.run,id,LABEL);const o=old.data;
 if(!isTerminal(o.state))uFail('STATE_CONFLICT','这次探索还没有结束；结束或取消后才能带着新信息生成新版本。');
 if(!p.info&&!p.constraints&&!p.avoid&&p.resources===undefined&&p.requested===undefined&&!p.budget)uFail('VALIDATION_FAILED','请写下新信息，或至少修改一项限制、规模或预算。');
 const constraints=p.constraints?uniqueIds(p.constraints):o.constraints,avoid=p.avoid??o.avoid;
 const next:X.ExploreRun={...structuredClone(o),constraints,avoid,resources:p.resources??o.resources,requested:p.requested??o.requested};
 const desc=(k:Constraint)=>k.label||describeConstraint(k,fill);
 const summary:string[]=[];
 if(p.info)summary.push(fill('新信息：{text}',{text:p.info.slice(0,200)}));
 for(const k of constraints){const was=o.constraints.find(x=>x.id===k.id);if(!was)summary.push(fill('新增硬约束：{label}',{label:desc(k)}));else if(JSON.stringify(was)!==JSON.stringify(k))summary.push(fill('修改硬约束：{before} → {after}',{before:describeConstraint(was,fill),after:describeConstraint(k,fill)}));}
 for(const k of o.constraints)if(!constraints.some(x=>x.id===k.id))summary.push(fill('删除硬约束：{label}',{label:desc(k)}));
 for(const a of avoid)if(!o.avoid.includes(a))summary.push(fill('新增想避免的结果：{text}',{text:a}));
 for(const a of o.avoid)if(!avoid.includes(a))summary.push(fill('不再避免：{text}',{text:a}));
 if(p.resources!==undefined&&p.resources!==o.resources)summary.push('可投入资源有变化。');
 if(p.requested!==undefined&&p.requested!==o.requested)summary.push(fill('规模：{a} → {b}',{a:o.requested,b:p.requested}));
 if(p.budget)summary.push('运行预算有变化（金额上限、调用或检索次数、时限）。');
 const affected:X.Revision['affected']=[];const newAll=allConstraints(next);
 for(const x of await loadCandidates(c,id)){if(x.data.mergedInto)continue;const ck=checkAll(newAll,x.data.needs);
  const changed=ck.checks.filter(k=>x.data.checks.find(y=>y.constraintId===k.constraintId)?.status!==k.status).map(k=>{const cons=newAll.find(y=>y.id===k.constraintId);return cons?desc(cons):k.constraintId;});
  const gone=x.data.checks.filter(k=>!ck.checks.some(y=>y.constraintId===k.constraintId)).map(k=>{const cons=allConstraints(o).find(y=>y.id===k.constraintId);return cons?desc(cons):k.constraintId;});
  if(changed.length||gone.length||ck.status!==x.data.constraint)affected.push({candidateId:x.id,title:x.data.title,before:x.data.constraint,after:ck.status,constraints:[...changed,...gone]});}
 if(p.info)summary.push('新信息会在新一轮探索里重新理解；它会影响哪些路线，要看新一轮的结果。');
 const newId=uid();const {value:cfg}=await budgetConfig(c);
 const answered=(o.understanding?.missing??[]).filter(m=>o.answers[m.id]?.answer).map(m=>fill('（补充）{q}：{a}',{q:m.text,a:o.answers[m.id]!.answer!}));
 const base=newRunData(c,{caseId:o.caseId,title:o.title,statement:p.info?[o.statement,...answered,fill('（新信息）{text}',{text:p.info})].join('\n'):o.statement,constraints,avoid,resources:next.resources,requested:next.requested,budget:{...o.budget,...(p.budget??{})}},cfg.currency);
 const data:X.ExploreRun={...base,...(o.workspaceOrigin?{workspaceOrigin:true}:{}),question:o.question,version:o.version+1,revisionOf:id,revision:{fromRunId:id,fromPackageId:o.packageId,summary,affected},priorities:o.priorities,
  ...(p.info?{}:{understanding:o.understanding,situation:o.situation,situationNotes:o.situationNotes,answers:Object.fromEntries(Object.entries(o.answers).filter(([,a])=>!a.auto)),suggestions:o.suggestions,understandState:'done' as const})};
 if(!p.info)data.state=preStartState(data);
 const job=p.info?enqueueStmt(c,{kind:'exploration.understand',targetId:newId,idempotencyKey:`understand:${newId}:1`}):null;
 const resp=()=>({run:view({kind:KIND.run,id:newId,parentId:'',caseId:o.caseId,version:1,state:data.state,demo:c.demo,createdAt:at(c),updatedAt:at(c),deletedAt:null,data}),revision:data.revision});
 const r=await commit(c,{create:[{kind:KIND.run,id:newId,caseId:o.caseId,state:data.state,data}],extra:[...(job?[job.stmt]:[]),eventStmt(c,newId,'state',{state:data.state}),eventStmt(c,newId,'log',{text:fill('由第 {v} 版修订而来：{n} 项变化，{m} 条之前的路线受影响。',{v:o.version,n:summary.length,m:affected.length})})],op:op??undefined,
  audit:[{action:'exploration.revise',kind:KIND.run,id:newId,meta:{from:id,changes:summary.length,affected:affected.length}}]},resp);
 return r.replayed?r.response:resp();
}

// ——— B08: receipts and local re-evaluation ——————————————————————————————————
/** v3 B08 (2026-11-14): what actually came back from outside, recorded by the person and linked to the claims it bears
 *  on. Its effect is recomputed locally (receipt-logic.ts: no model call, nothing else moves) and shown before anything
 *  changes, with what stays open. Adopting it is the person's choice and freezes a new decision package next to the old
 *  one, which stays readable and downloadable; adopting is one write that either lands whole or not at all, and the
 *  preview's fingerprint must still hold (VERSION_CONFLICT otherwise: another receipt was adopted in between, or the
 *  results changed). Only a receipt that has not been adopted can be withdrawn. */
const RECEIPT_LABEL='这条回执',PKG_LABEL='这份决策包';
async function receiptBasis(c:Ctx,runId:string){
 const [claims,evs,cands,receipts]=await Promise.all([loadClaims(c,runId),loadEvidence(c,runId),loadCandidates(c,runId),list<ReceiptData>(c,KIND.receipt,{parentId:runId,limit:1000,order:'asc'})]);
 const byClaim=new Map<string,ReturnType<typeof evStatus>[]>();
 for(const e of evs){const xs=byClaim.get(e.data.claimId)??[];xs.push(evStatus(e));byClaim.set(e.data.claimId,xs);}
 return{claims,cands,receipts,
  claimIn:claims.map(cl=>({id:cl.id,text:cl.data.text,status:cl.data.status,conflict:cl.data.conflict,independent:cl.data.independent,evidence:byClaim.get(cl.id)??[]})),
  routeIn:cands.filter(x=>!x.data.mergedInto).map(x=>({id:x.id,title:x.data.title,claimIds:x.data.claimIds,evidenceCoverage:x.data.evidenceCoverage,dropped:!!x.data.dropped}))};
}
/** What stays open in a package once the claims stand as `after`: the delivery rule (claims of recommended routes not
 *  supported by a checked source) applied again, so a settled claim leaves the list and a refuted one joins it. */
function unknownsAfter(old:X.ExplorePackage,cands:Rec<X.ExploreCandidate>[],claims:Rec<X.ExploreClaim>[],after:Record<string,ClaimAfter>){
 const rec=new Set(old.candidates);const onRec=new Set(cands.filter(x=>rec.has(x.id)).flatMap(x=>x.data.claimIds));
 const open=new Set<string>(),settled=new Set<string>();
 for(const cl of claims){const st=after[cl.id]?.status??cl.data.status;const forms=[openClaimLine(cl.data.text,'unverified'),openClaimLine(cl.data.text,'contradicted')];
  if(st==='verified'||st==='supported'){forms.forEach(x=>settled.add(x));continue;}
  const l=openClaimLine(cl.data.text,st);if(onRec.has(cl.id))open.add(l);forms.filter(x=>x!==l).forEach(x=>settled.add(x));}
 // 2026-11-16 (review): the 长期待核 lines are worked out again from the answers and hours in force (lastingOpen)
 const kept=old.unknowns.filter(u=>!u.startsWith(LASTING_PREFIX)&&(open.has(u)||!settled.has(u)));
 return[...kept,...[...open].filter(u=>!kept.includes(u))].slice(0,30);
}
async function needReceipt(c:Ctx,runId:string,rid:string){
 const r=await need<ReceiptData>(c,KIND.receipt,rid,RECEIPT_LABEL);
 if(r.parentId!==runId)uFail('NOT_FOUND','这条回执不存在，或不属于这次探索。');
 return r;
}
async function packageOf(c:Ctx,runId:string,pkgId:string){
 await need(c,KIND.run,runId,LABEL);const p=await need<X.ExplorePackage>(c,KIND.pkg,pkgId,PKG_LABEL);
 if(p.parentId!==runId)uFail('NOT_FOUND','这份决策包不存在，或不属于当前账户。');
 return p;
}
async function packageDownload(c:Ctx,runId:string,pkgId:string){
 const p=await packageOf(c,runId,pkgId);const name=`decision-package-${runId.slice(0,8)}-r${p.data.receiptRevision??0}.json`;
 return new Raw(new Response(JSON.stringify({id:p.id,...p.data},null,1),{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':`attachment; filename="${name}"`}}));
}
const receiptView=(r:Rec<ReceiptData>)=>({id:r.id,...r.data,createdAt:r.createdAt,updatedAt:r.updatedAt});
async function previewReceipt(c:Ctx,runId:string,rid:string,extra?:{id:string;data:ReceiptData}){
 const run=await need<X.ExploreRun>(c,KIND.run,runId,LABEL);const r=extra?null:await needReceipt(c,runId,rid);
 const b=await receiptBasis(c,runId);
 const counted=[...b.receipts.filter(x=>x.data.status==='applied'||x.id===rid).map(x=>({id:x.id,data:x.data})),...(extra?[extra]:[])];
 const effect=receiptEffect(b.claimIn,b.routeIn,counted);
 // 2026-11-15: gate answers come from the receipt being previewed (exactly what adopting it writes); a changed answer
 // moves every route that depends on the rule, no other
 const target=extra??r;const ans=new Map<string,boolean>();
 if(target&&target.data.status!=='withdrawn')for(const g of target.data.gateAnswers??[])ans.set(g.claimId,g.met);
 const gates=b.claims.filter(cl=>cl.data.gate&&ans.has(cl.id)).map(cl=>({cl,before:gateState(cl),after:ans.get(cl.id)?'met':'blocked'})).filter(g=>g.before!==g.after);
 if(gates.length){effect.gates=gates.map(g=>({id:g.cl.id,rule:g.cl.data.gate!.rule,before:g.before,after:g.after}));
  for(const g of gates)for(const x of b.cands.filter(x=>!x.data.mergedInto&&gateBranches(g.cl).includes(x.data.branchId)))if(!effect.routes.some(r=>r.id===x.id)){
   effect.routes.push({id:x.id,title:x.data.title,coverageBefore:x.data.evidenceCoverage,coverageAfter:x.data.evidenceCoverage,claimIds:x.data.claimIds,dropped:!!x.data.dropped});effect.unchangedRoutes=Math.max(0,effect.unchangedRoutes-1);}}
 // 2026-11-16: answers to a route's own conditions move that route, no other
 const live=target&&target.data.status!=='withdrawn'?target:null;const cas=live?(live.data.conditionAnswers??[]):[];
 const asAnswer=(a:{holds:boolean;lasting?:boolean}):CondAnswer=>({holds:a.holds,lasting:!!a.lasting,...(live!.data.answerMeaning==='status'?{means:'status' as const}:{}),receiptId:rid,receivedAt:live!.data.receivedAt,from:live!.data.period?.from??null,to:live!.data.period?.to??null,basis:live!.data.basis??'self_record',observed:live!.data.summary.slice(0,200)});
 const capNew:Capacity|null=live&&typeof live.data.weeklyHours==='number'?{weeklyHours:live.data.weeklyHours,from:live.data.period?.from??null,to:live.data.period?.to??null,basis:live.data.basis??'self_record',receiptId:rid,receivedAt:live.data.receivedAt}:null;
 // the hours in force: the new figure, unless it is a system inference next to a counted one or an older period
 const capOld=run.data.capacity??null;const capStands=capNew?standingRecord(capOld,capNew):capOld;
 const capAfter=capStands;const conds:NonNullable<ReceiptEffect['conditions']>=[];const kept:string[]=[];
 if(capNew&&capOld&&capStands===capOld)kept.push(keptLine(fill('每周 {h} 小时：',{h:capNew.weeklyHours}),capNew,fill('每周 {h} 小时',{h:capOld.weeklyHours}),recordSpan(capOld)));
 if(cas.length){const cb=basisOf(run.data,b.claims.map(cl=>({id:cl.id,status:cl.data.status,conflict:cl.data.conflict})));
  for(const a of cas){const x=b.cands.find(y=>y.id===a.routeId);const k=x?.data.conditions?.find(y=>y.id===a.conditionId);if(!x||!k)continue;
   // an answer that leaves the status as it was still counts when it is new: it is what the route is judged on from now on
   const na=asAnswer(a);const old=x.data.conditionAnswers?.[k.id];
   // a system inference never replaces a counted answer, nor an older period a newer one: the answer in force stays
   if(old&&standingRecord(old,na)===old){kept.push(keptLine(fill('路线「{route}」的条件「{text}」：',{route:x.data.title,text:k.text}),na,answeredStatus(k,old)==='met'?'已满足':'卡住',recordSpan(old)));continue;}
   const before=conditionNow(k,cb,x.data.conditionAnswers),after=answerCounts(na)?answeredStatus(k,na):conditionStatus(k,cb);
   if(before===after&&!!old&&answeredStatus(k,old)===answeredStatus(k,na)&&!!old?.lasting===!!na.lasting&&(old?.basis??'self_record')===na.basis)continue;
   conds.push({routeId:x.id,routeTitle:x.data.title,id:k.id,text:k.text,polarity:k.polarity,before,after,basis:na.basis,lasting:!!na.lasting});
   if(!effect.routes.some(r=>r.id===x.id)){effect.routes.push({id:x.id,title:x.data.title,coverageBefore:x.data.evidenceCoverage,coverageAfter:x.data.evidenceCoverage,claimIds:x.data.claimIds,dropped:!!x.data.dropped});effect.unchangedRoutes=Math.max(0,effect.unchangedRoutes-1);}}
 }
 // the weekly hours are one record for every route: each route whose time condition moves is listed
 if(capNew&&capStands===capNew)for(const x of b.cands.filter(y=>!y.data.mergedInto&&!y.data.dropped)){const was=timeOf(x.data,capOld),now=timeOf(x.data,capNew);if(!was||!now||was.status===now.status)continue;
  conds.push({routeId:x.id,routeTitle:x.data.title,id:now.id,text:now.text,polarity:'need',before:was.status,after:now.status,basis:capNew.basis,shared:true});
  if(!effect.routes.some(r=>r.id===x.id)){effect.routes.push({id:x.id,title:x.data.title,coverageBefore:x.data.evidenceCoverage,coverageAfter:x.data.evidenceCoverage,claimIds:x.data.claimIds,dropped:!!x.data.dropped});effect.unchangedRoutes=Math.max(0,effect.unchangedRoutes-1);}}
 if(conds.length)effect.conditions=conds;if(kept.length)effect.kept=kept;
 const pkg=run.data.packageId?await get<X.ExplorePackage>(c,KIND.pkg,run.data.packageId):null;
 // 2026-11-16 (review): the recommended routes that leave the recommendation once this is adopted — a gate answered
 // "cannot meet", a condition answered 卡住 — leave the package's own list, so its first action and open points follow
 const gaMap=new Map(((target&&target.data.status!=='withdrawn'?target.data.gateAnswers:null)??[]).map(g=>[g.claimId,g.met] as const));
 const claimsAfter=b.claims.map(cl=>cl.data.gate&&gaMap.has(cl.id)?{...cl,data:{...cl.data,gate:{...cl.data.gate,answer:{met:gaMap.get(cl.id)!,receiptId:rid,receivedAt:target!.data.receivedAt}}}}:cl);
 const answersAfter=(x:Rec<X.ExploreCandidate>)=>{const cur={...(x.data.conditionAnswers??{})};for(const a of cas)if(a.routeId===x.id)cur[a.conditionId]=standingRecord(cur[a.conditionId],asAnswer(a));return cur;};
 const leaves=(id:string)=>{const x=b.cands.find(y=>y.id===id);return!!x&&(gateStateOf(x.data,claimsAfter).some(([,s])=>s==='blocked')||needAnsweredNo({conditions:x.data.conditions,conditionAnswers:answersAfter(x),needs:x.data.needs},capAfter));};
 // from the routes recommended at delivery, in their order: one that a later answer puts back returns to the list
 const delivered=pkg?.data.deliveredCandidates??pkg?.data.candidates??[];
 const recAfter=delivered.filter(id=>!leaves(id));
 const remaining=pkg?[...new Set([...unknownsAfter({...pkg.data,candidates:recAfter},b.cands,b.claims,effect.after),...lastingOpen(b.cands,recAfter,capAfter,answersAfter)])].slice(0,30):[];
 return{run,r,b,effect,pkg,remaining,recAfter,capNew:capNew&&capStands===capNew?capNew:null,answersAfter,scopeHash:await sha256(scopeOf(runId,run.data.packageId,rid,effect))};
}
const shownEffect=(e:ReturnType<typeof receiptEffect>)=>({claims:e.claims,routes:e.routes,unchangedRoutes:e.unchangedRoutes,gates:e.gates??[],conditions:e.conditions??[],kept:e.kept??[]});
/** A gate's state from the person's adopted answer: to check until they say. */
const gateState=(cl:Rec<X.ExploreClaim>)=>cl.data.gate?.answer?(cl.data.gate.answer.met?'met':'blocked'):'to_check';
const gateBranches=(cl:Rec<X.ExploreClaim>)=>[cl.data.branchId,...(cl.data.gate?.branchIds??[])];
/** The gates a route depends on, with their state, for its fingerprint (empty for a route without gates: unchanged hash). */
const gateStateOf=(x:{branchId:string},claims:Rec<X.ExploreClaim>[])=>claims.filter(cl=>cl.data.gate&&gateBranches(cl).includes(x.branchId)).map(cl=>[cl.id,gateState(cl)] as [string,string]);
async function previewOut(c:Ctx,runId:string,rid:string){
 const p=await previewReceipt(c,runId,rid);const r=p.r!;
 return{receipt:receiptView(r),effect:shownEffect(p.effect),remaining:p.remaining,scopeHash:p.scopeHash,basePackageId:p.run.data.packageId,applicable:r.data.status==='recorded'&&!!p.run.data.packageId};
}
async function recordReceipt(c:Ctx,runId:string,body:unknown,op:Plan['op']|null,fromPlan:{planId:string;stepId:string}|null=null){
 const p=parse(X.receiptInput,body);
 if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return again.response;}
 const day=new Date(p.receivedAt+'T00:00:00Z');
 if(Number.isNaN(day.getTime())||day.toISOString().slice(0,10)!==p.receivedAt)uFail('VALIDATION_FAILED','收到的日期不存在，请按“年-月-日”填写。');
 // one day of slack: the person's calendar day can be ahead of the server's UTC day
 if(day.getTime()>Date.parse(at(c))+86_400_000)uFail('VALIDATION_FAILED','收到的日期不能晚于今天。');
 const run=await need<X.ExploreRun>(c,KIND.run,runId,LABEL);
 if(!isTerminal(run.data.state)||!run.data.packageId)uFail('STATE_CONFLICT','这次探索还没有交付决策包；交付以后才能记录回执。');
 const ids=new Set((await loadClaims(c,runId)).map(x=>x.id));
 if(p.links.some(l=>!ids.has(l.claimId)))uFail('VALIDATION_FAILED','回执关联的主张不属于这次探索。');
 if(new Set(p.links.map(l=>l.claimId)).size<p.links.length)uFail('VALIDATION_FAILED','同一条主张只能关联一次。');
 const gateIds=new Set((await loadClaims(c,runId)).filter(x=>x.data.gate).map(x=>x.id));const ga=p.gateAnswers??[];
 if(ga.some(g=>!gateIds.has(g.claimId))||new Set(ga.map(g=>g.claimId)).size<ga.length)uFail('VALIDATION_FAILED','回答的制度门槛不属于这次探索，或同一个门槛回答了两次。');
 if(p.period&&(p.period.from>p.period.to||Date.parse(p.period.to+'T00:00:00Z')>Date.parse(at(c))+86_400_000))uFail('VALIDATION_FAILED','适用期间不对：开始日期要早于结束日期，结束日期不能晚于今天。');
 const ca=p.conditionAnswers??[];
 if(ca.length){const cands=new Map((await loadCandidates(c,runId)).filter(x=>!x.data.mergedInto).map(x=>[x.id,x]));
  if(ca.some(a=>!(cands.get(a.routeId)?.data.conditions??[]).some(k=>k.id===a.conditionId)))uFail('VALIDATION_FAILED','回答的条件不属于这次探索的路线。');
  if(new Set(ca.map(a=>a.routeId+'\u0000'+a.conditionId)).size<ca.length)uFail('VALIDATION_FAILED','同一个条件只能回答一次。');}
 if(p.materialId)await need(c,KIND.material,p.materialId,'这份资料');
 const rid=uid();const now=at(c);
 const data:ReceiptData={runId,caseId:run.data.caseId,kind:p.kind,summary:p.summary,receivedAt:p.receivedAt,links:p.links,materialId:p.materialId??null,status:'recorded',appliedPackageId:null,basePackageId:run.data.packageId,...(ga.length?{gateAnswers:ga}:{}),...(ca.length?{conditionAnswers:ca,answerMeaning:'status' as const}:{}),...(p.period?{period:p.period}:{}),...(p.basis?{basis:p.basis}:{}),...(p.weeklyHours!==undefined?{weeklyHours:p.weeklyHours}:{}),...(fromPlan?{fromPlan}:{})};
 // the preview is worked out before writing, so a repeat of the same request gets exactly the same answer back
 const pv=await previewReceipt(c,runId,rid,{id:rid,data});
 const resp={receipt:{id:rid,...data,createdAt:now,updatedAt:now},effect:shownEffect(pv.effect),remaining:pv.remaining,scopeHash:pv.scopeHash,basePackageId:run.data.packageId,applicable:true};
 const r=await commit(c,{create:[{kind:KIND.receipt,id:rid,parentId:runId,caseId:run.data.caseId,state:'recorded',data}],extra:[eventStmt(c,runId,'log',{text:fill('记录了一条回执（{date}）：{summary}',{date:p.receivedAt,summary:p.summary.slice(0,120)})})],op:op??undefined,
  audit:[{action:'exploration.receipt',kind:KIND.receipt,id:rid,meta:{run:runId,links:p.links.length,gates:ga.length,conditions:ca.length}}]},()=>resp);
 return r.replayed?r.response:resp;
}
const CHANGED='回执的影响已经变了：期间有别的回执被采用，或结果有更新。请看过新的影响再确认。';
async function applyReceipt(c:Ctx,runId:string,rid:string,body:unknown,op:Plan['op']|null){
 const p=parse(X.applyReceiptInput,body);
 if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return again.response;}
 const pv=await previewReceipt(c,runId,rid);const r=pv.r!,e=pv.effect;
 if(r.data.status!=='recorded')uFail('STATE_CONFLICT',r.data.status==='applied'?'这条回执已经采用过了。':'这条回执已经撤回，不能采用。');
 const old=pv.pkg;if(!old)uFail('STATE_CONFLICT','这次探索还没有交付决策包；交付以后才能记录回执。');
 if(p.scopeHash!==pv.scopeHash)uFail('VERSION_CONFLICT',CHANGED);
 // every claim whose standing moves: status, conflict and independent sources, as the research step stores them
 const linked=new Set(r.data.links.map(l=>l.claimId));const change:Change[]=[];
 for(const cl of pv.b.claims){const a=e.after[cl.id];if(!a)continue;
  const moved=a.status!==cl.data.status||a.conflict!==cl.data.conflict||a.independent!==cl.data.independent;if(!moved&&!linked.has(cl.id))continue;
  change.push({rec:cl,state:a.status,data:{...cl.data,status:a.status as X.ExploreClaim['status'],conflict:a.conflict,independent:a.independent,note:a.conflict?'来源相互矛盾：支持和反对的证据都保留。':cl.data.note,
   ...(linked.has(cl.id)?{receiptIds:[...(cl.data.receiptIds??[]),rid]}:{})}});}
 // 2026-11-15: this receipt's gate answers are stored on the gate claims (merged into a change already listed)
 for(const g of r.data.gateAnswers??[]){const cl=pv.b.claims.find(x=>x.id===g.claimId);if(!cl||!cl.data.gate)continue;const answer={met:g.met,receiptId:rid,receivedAt:r.data.receivedAt};
  const ch=change.find(x=>x.rec.id===cl.id);if(ch)ch.data={...(ch.data as X.ExploreClaim),gate:{...cl.data.gate,answer}};else change.push({rec:cl,data:{...cl.data,gate:{...cl.data.gate,answer}}});}
 const claimsNow=pv.b.claims.map(cl=>{const ch=change.find(x=>x.rec.id===cl.id);return ch?{...cl,data:ch.data as X.ExploreClaim}:cl;});
 const cov=new Map(e.routes.map(x=>[x.id,x.coverageAfter]));
 // 2026-11-16: this receipt's answers to route conditions are stored on the routes they belong to
 const answered=new Map<string,Record<string,CondAnswer>>();
 for(const a of r.data.conditionAnswers??[]){const x=pv.b.cands.find(y=>y.id===a.routeId);if(!x||!(x.data.conditions??[]).some(k=>k.id===a.conditionId))continue;
  const nx=pv.answersAfter(x);if(JSON.stringify(nx)!==JSON.stringify(x.data.conditionAnswers??{}))answered.set(x.id,nx);}
 const capAfter=pv.capNew??pv.run.data.capacity??null;
 for(const x of pv.b.cands){const moved=cov.has(x.id)&&cov.get(x.id)!==x.data.evidenceCoverage;const ans=answered.get(x.id);
  if(moved||ans)change.push({rec:x,data:{...x.data,...(moved?{evidenceCoverage:cov.get(x.id)!}:{}),...(ans?{conditionAnswers:ans}:{})}});}
 // the new package: the same routes and recommendation, frozen again with the recomputed coverage; the revision diff it
 // came with (diffFrom) is kept, the receipt's own change goes next to it
 const now=new Map(pv.b.cands.map(x=>[x.id,{...x.data,id:x.id,evidenceCoverage:cov.get(x.id)??x.data.evidenceCoverage,...(answered.has(x.id)?{conditionAnswers:answered.get(x.id)}:{})}]));
 // only the routes the receipt touches are frozen again; every other route keeps its entry (and depHash) unchanged
 const touched=new Set(e.routes.map(x=>x.id));const cb=basisOf(pv.run.data,pv.b.claims.map(cl=>({id:cl.id,status:e.after[cl.id]?.status??cl.data.status,conflict:e.after[cl.id]?.conflict??cl.data.conflict})));
 const frozen={candidates:await Promise.all(old.data.frozen.candidates.map(async f=>{const x=now.get(String(f.id));return x&&touched.has(x.id)?freeze(x,cb,gateStateOf(x,claimsNow),capAfter):f;}))};
 const line=e.conditions?.length?fill('采用了 {date} 的回执：{n} 条主张、{k} 个路线条件、{m} 条路线有变化，其余不变。',{date:r.data.receivedAt,n:e.claims.length,k:e.conditions.length,m:e.routes.length})
  :fill('采用了 {date} 的回执：{n} 条主张、{m} 条路线有变化，其余不变。',{date:r.data.receivedAt,n:e.claims.length,m:e.routes.length});
 const receipt={id:rid,kind:r.data.kind,summary:r.data.summary,receivedAt:r.data.receivedAt,basePackageId:old.id,line,claims:e.claims,routes:e.routes,...(e.gates?.length?{gates:e.gates}:{}),...(e.conditions?.length?{conditions:e.conditions}:{})};
 const pkgId=uid();
 // the package's own recommendation: without the routes that leave it; the first action follows when its route left
 const delivered=old.data.deliveredCandidates??old.data.candidates;const recIds=pv.recAfter;const out=delivered.filter(id=>!recIds.includes(id));
 // a route out of the recommendation is still listed as considered (a plan made from it finds this package)
 const alsoConsidered=[...out,...(old.data.alsoConsidered??[]).filter(id=>!recIds.includes(id)&&!out.includes(id))];
 // the first action: the first recommended route's; with none left, the package's own next evidence step
 let firstAction=recIds.length?(now.get(recIds[0])?.firstValidation?.action??old.data.firstAction):(old.data.gatherActions?.[0]?.text??null);
 // 2026-11-16 (walk, review): the next step is never one already done — in any plan this exploration's results came
 // back from (this receipt's, then every adopted one's), on every adoption: when the route's first action is a step
 // such a plan has completed, the next step is that plan's next unfinished step (or the package's next evidence step)
 const planIds=[...new Set([r.data.fromPlan?.planId,...pv.b.receipts.filter(x=>x.data.status==='applied'&&x.data.fromPlan).map(x=>x.data.fromPlan!.planId)].filter((x):x is string=>!!x))];
 const norm=(s:string)=>s.replace(/\s+/g,'').trim();
 for(const pid of firstAction?planIds:[]){const steps=(await list<StepData>(c,KIND.step,{parentId:pid,limit:200})).sort((a,b)=>a.data.order-b.data.order);
  const done=new Set(steps.filter(s=>s.data.state==='completed').map(s=>norm(s.data.instruction)));if(!done.has(norm(firstAction!)))continue;
  const nx=steps.find(s=>s.data.state!=='completed'&&!(s.data as StepData&{skipped?:unknown}).skipped);
  const plan=nx?null:await get<{title:string}>(c,KIND.plan,pid);
  firstAction=nx?fill('在行动计划里接着做：{step}',{step:nx.data.instruction}):(old.data.gatherActions??[]).map(g=>g.text).find(x=>!done.has(norm(x)))??fill('这一步已经做完：回到行动计划「{plan}」定下一步。',{plan:plan?.data.title??''});break;}
 const note=recIds.length?old.data.note:(old.data.note??'没有完全满足条件的路线：下面是最值得先做的补证动作。');
 const pkg:X.ExplorePackage={...old.data,candidates:recIds,deliveredCandidates:delivered,alsoConsidered,firstAction,note,frozenAt:at(c),frozen,unknowns:pv.remaining,diffFrom:old.data.diffFrom,
  contentHash:await sha256({runId,question:old.data.question,snapshotHash:old.data.snapshotHash,frozen,diagnosis:old.data.diagnosis??null,receipt}),receipt,receiptRevision:(old.data.receiptRevision??0)+1};
 const resp={packageId:pkgId,basePackageId:old.id,receipt:{...receiptView(r),status:'applied' as const,appliedPackageId:pkgId},effect:shownEffect(e),remaining:pv.remaining};
 // one write: the run, the claims, the routes, the receipt and the new package land together or not at all
 let res:Awaited<ReturnType<typeof commit>>;
 try{res=await commit(c,{create:[{kind:KIND.pkg,id:pkgId,parentId:runId,caseId:old.data.caseId,state:'frozen',data:pkg}],
  change:[{rec:pv.run,data:{...pv.run.data,packageId:pkgId,...(pv.capNew?{capacity:pv.capNew}:{})}},...change,{rec:r,state:'applied',data:{...r.data,status:'applied' as const,appliedPackageId:pkgId}}],extra:[eventStmt(c,runId,'log',{text:line})],op:op??undefined,
  audit:[{action:'exploration.receipt.apply',kind:KIND.receipt,id:rid,meta:{run:runId,package:pkgId,claims:e.claims.length,routes:e.routes.length,conditions:e.conditions?.length??0}}]},()=>resp);}
 catch(x){if(x instanceof UnifiedError&&x.code==='VERSION_CONFLICT')uFail('VERSION_CONFLICT',CHANGED);throw x;}
 return res.replayed?res.response:resp;
}
async function withdrawReceipt(c:Ctx,runId:string,rid:string){
 const r=await needReceipt(c,runId,rid);
 if(r.data.status==='withdrawn')return{receipt:receiptView(r)};
 if(r.data.status==='applied')uFail('STATE_CONFLICT','已经采用的回执不能撤回：它已写进新的决策包，新旧两版都保留。');
 const x=await commit(c,{change:[{rec:r,state:'withdrawn',data:{...r.data,status:'withdrawn' as const}}],extra:[eventStmt(c,runId,'log',{text:fill('撤回了一条回执（{date}）。',{date:r.data.receivedAt})})],
  audit:[{action:'exploration.receipt.withdraw',kind:KIND.receipt,id:rid,meta:{run:runId}}]});
 return{receipt:receiptView(x.replayed?r:x.changed[0] as Rec<ReceiptData>)};
}
async function receiptsOf(c:Ctx,runId:string){
 await need(c,KIND.run,runId,LABEL);
 const [rs,pkgs]=await Promise.all([list<ReceiptData>(c,KIND.receipt,{parentId:runId,limit:1000,order:'asc'}),list<X.ExplorePackage>(c,KIND.pkg,{parentId:runId,limit:500,order:'asc'})]);
 // oldest first; receipt revisions of one run are numbered in order, so they sort even within one clock tick
 const alive=await liveMaterials(c,rs.map(r=>r.data.materialId));
 return{receipts:rs.map(r=>({...receiptView(r),...(r.data.materialId&&!alive.has(r.data.materialId)?{materialGone:true}:{})})),packages:pkgs.sort((a,b)=>(a.data.receiptRevision??0)-(b.data.receiptRevision??0)||a.data.frozenAt.localeCompare(b.data.frozenAt)).map(p=>({id:p.id,version:p.data.version,receiptRevision:p.data.receiptRevision??0,frozenAt:p.data.frozenAt,contentHash:p.data.contentHash,receiptId:p.data.receipt?.id??null}))};
}

addRoutes([
 {method:'GET',path:'/explorations',handler:async c=>({runs:(await list<X.ExploreRun>(c,KIND.run,{limit:200})).map(r=>({id:r.id,title:r.data.title||r.data.question,state:r.data.state,stage:r.data.stage,counts:r.data.counts,requested:r.data.requested,createdAt:r.createdAt,updatedAt:r.updatedAt,endedAt:r.data.endedAt,revisionOf:r.data.revisionOf,runVersion:r.data.version,demo:r.demo,seed:r.data.seed,caseId:r.data.caseId}))})},
 {method:'POST',path:'/explorations/sample',handler:async c=>({id:await demoReport(c)})},
 {method:'POST',path:'/explorations/understand',idempotency:'optional',handler:(c,r)=>createForUnderstanding(c,r.body,r.op)},
 {method:'POST',path:'/explorations',idempotency:'required',handler:(c,r)=>startRun(c,r.body,r.op)},
 {method:'GET',path:'/explorations/:id',handler:(c,r)=>getRun(c,r.params.id)},
 {method:'PATCH',path:'/explorations/:id',handler:(c,r)=>patchRun(c,r.params.id,r.body)},
 {method:'POST',path:'/explorations/:id/understand',idempotency:'optional',handler:(c,r)=>reunderstand(c,r.params.id,r.op)},
 {method:'GET',path:'/explorations/:id/estimate',handler:(c,r)=>estimate(c,r.params.id)},
 {method:'POST',path:'/explorations/:id/cancel',handler:(c,r)=>cancelRun(c,r.params.id)},
 {method:'GET',path:'/explorations/:id/branches',handler:(c,r)=>branches(c,r.params.id,r.query)},
 {method:'GET',path:'/explorations/:id/events',handler:async(c,r)=>{await need(c,KIND.run,r.params.id,LABEL);
  const last=Number(r.headers.get('last-event-id')??r.query.get('after')??0);const wait=r.query.get('wait');
  return sse(c,r.params.id,Number.isFinite(last)&&last>0?Math.floor(last):0,Math.min(25_000,Math.max(0,wait===null?25_000:Number(wait)*1000||0)));}},
 {method:'GET',path:'/explorations/:id/report',handler:async(c,r)=>buildReport(c,await need<X.ExploreRun>(c,KIND.run,r.params.id,LABEL))},
 {method:'POST',path:'/explorations/:id/priorities',handler:(c,r)=>setPriorities(c,r.params.id,r.body)},
 {method:'POST',path:'/explorations/:id/export',idempotency:'optional',handler:(c,r)=>exportRun(c,r.params.id,r.op)},
 {method:'GET',path:'/explorations/:id/exports/:exportId',handler:(c,r)=>download(c,r.params.id,r.params.exportId)},
 {method:'POST',path:'/explorations/:id/revise',idempotency:'required',handler:(c,r)=>reviseRun(c,r.params.id,r.body,r.op)},
 // v3 B08: receipts (the contract's reviseExploration with report_id / receipt_id / scope_hash is the apply route)
 {method:'GET',path:'/explorations/:id/receipts',handler:(c,r)=>receiptsOf(c,r.params.id)},
 {method:'POST',path:'/explorations/:id/receipts',idempotency:'required',handler:(c,r)=>recordReceipt(c,r.params.id,r.body,r.op)},
 {method:'GET',path:'/explorations/:id/receipts/:receiptId/preview',handler:(c,r)=>previewOut(c,r.params.id,r.params.receiptId)},
 {method:'POST',path:'/explorations/:id/receipts/:receiptId/apply',idempotency:'required',handler:(c,r)=>applyReceipt(c,r.params.id,r.params.receiptId,r.body,r.op)},
 {method:'POST',path:'/explorations/:id/receipts/:receiptId/withdraw',handler:(c,r)=>withdrawReceipt(c,r.params.id,r.params.receiptId)},
 // v3 B08: every decision package of a run stays readable and downloadable as it was frozen
 {method:'GET',path:'/explorations/:id/packages/:packageId',handler:async(c,r)=>{const p=await packageOf(c,r.params.id,r.params.packageId);return{package:{id:p.id,...p.data}};}},
 {method:'GET',path:'/explorations/:id/packages/:packageId/download',handler:(c,r)=>packageDownload(c,r.params.id,r.params.packageId)},
]);

// ——— sample space ———————————————————————————————————————————————————————
/** One finished sample run, made by the same pipeline with the sample generator (no AI, no network, no cost). */
const preparingDemoReports=new Map<string,Promise<string>>();
async function demoReport(c:Ctx){
 if(!c.demo)uFail('DEMO_ONLY','示例内容只能放进示例空间。');
 const existing=preparingDemoReports.get(c.owner);
 if(existing)return existing;
 const preparation=prepareDemoReport(c);
 preparingDemoReports.set(c.owner,preparation);
 try{return await preparation;}finally{preparingDemoReports.delete(c.owner);}
}

async function prepareDemoReport(c:Ctx):Promise<string>{
 const stored=(await list<X.ExploreRun>(c,KIND.run,{limit:200})).find(r=>r.data.seed===DEMO_SEED.seed&&r.data.packageId);
 if(stored)return stored.id;
 const caseId=uid(),runId=uid();
 const data=newRunData(c,{caseId,title:DEMO_SEED.title,statement:DEMO_SEED.statement,constraints:DEMO_SEED.constraints,avoid:DEMO_SEED.avoid,resources:DEMO_SEED.resources,requested:DEMO_SEED.requested},'USD');
 data.seed=DEMO_SEED.seed;
 await commit(c,{create:[{kind:KIND.case,id:caseId,state:'active',data:{title:DEMO_SEED.caseTitle,goal:DEMO_SEED.statement,status:'active',createdFrom:{kind:'exploration',id:runId}} satisfies CaseData},{kind:KIND.run,id:runId,caseId,state:'draft',data}]});
 const sl:Sl={jobId:'sample',tag:'sample',heartbeat:async()=>true,cancelled:async()=>false};
 const run=await need<X.ExploreRun>(c,KIND.run,runId,LABEL);
 const u=await doUnderstand(c,run,sl);if(!u.ok)uFail('STATE_CONFLICT','示例报告生成没有完成，请重试。');
 const snap=await makeSnapshot(c,caseId,'exploration');
 await updateRun(c,runId,d=>{const n={...d,...u.patch} as X.ExploreRun;for(const m of n.understanding?.missing??[])if(m.critical)n.answers[m.id]={answer:DEMO_SEED.answer,assume:null,at:at(c)};
  return{...n,state:'queued',stage:'expand',snapshotId:snap.id,startedAt:at(c),deadlineAt:new Date(nowMs(c)+60*60_000).toISOString(),starts:1};},()=>({events:[['state',{state:'queued'}]]}));
 for(let i=0;i<300;i++){const s=await advance(c,runId,sl);if(s==='done'||s==='cancelled')break;}
 const ready=await need<X.ExploreRun>(c,KIND.run,runId,LABEL);
 if(!ready.data.packageId)uFail('STATE_CONFLICT','示例报告生成没有完成，请重试。');
 return runId;
}
registerDemoSeed('explore',async c=>{await demoReport(c);});
export {advance as _advanceForTests};
/** v3 D5: a plan made from one of this exploration's routes records what it found here as a receipt. */
export {recordReceipt as recordExplorationReceipt};
/** 2026-11-16: a route's own conditions as they stand now, for a plan made from the route to answer them (gates are
 *  answered as gates and are not among them). */
export async function routeConditionsFor(c:Ctx,runId:string,candId:string){
 const run=await get<X.ExploreRun>(c,KIND.run,runId);const x=await get<X.ExploreCandidate>(c,KIND.candidate,candId);if(!run||!x||x.parentId!==runId)return[];
 const claims=await loadClaims(c,runId);const cb=basisOf(run.data,claims.map(cl=>({id:cl.id,status:cl.data.status,conflict:cl.data.conflict})));
 return(x.data.conditions??[]).map(k=>({id:k.id,text:k.text,polarity:k.polarity,status:conditionNow(k,cb,x.data.conditionAnswers),answer:x.data.conditionAnswers?.[k.id]??null}));
}
