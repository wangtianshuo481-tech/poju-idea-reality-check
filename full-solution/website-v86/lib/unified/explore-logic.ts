// 探索方向: deterministic parts of an exploration run (2026-11-12) — hard-constraint checks, comparison and ordering, the
// run's stage machine and its counters. Constraint checks are computed, never voted: unknown stays unknown and is not a
// pass; a route that fails a hard constraint never enters the recommendation, whatever its score. Pure: no I/O.
import {z} from 'zod';
import {fingerprint,similarity,independentCount,type SourceForCheck} from './methods';

const s=(n:number)=>z.string().trim().max(n);
const range=z.object({min:z.number().nonnegative().nullable(),max:z.number().nonnegative().nullable()}).strict();

/** A hard constraint the person stated or confirmed. Money is in minor units of `currency` (integers, no floats). */
export const constraintSchema=z.discriminatedUnion('kind',[
 z.object({id:s(40).min(1),kind:z.literal('budget_max'),amount:z.number().int().nonnegative(),currency:s(3).min(3),label:s(200)}).strict(),
 z.object({id:s(40).min(1),kind:z.literal('weekly_hours_max'),hours:z.number().nonnegative().max(168),label:s(200)}).strict(),
 z.object({id:s(40).min(1),kind:z.literal('deadline'),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),label:s(200)}).strict(),
 z.object({id:s(40).min(1),kind:z.literal('income_floor'),amount:z.number().int().nonnegative(),currency:s(3).min(3),per:z.enum(['month','year']),label:s(200)}).strict(),
 z.object({id:s(40).min(1),kind:z.literal('eligibility'),requirement:s(200).min(1),status:z.enum(['met','not_met','unknown']),label:s(200)}).strict(),
 z.object({id:s(40).min(1),kind:z.literal('avoid'),tag:s(60).min(1),label:s(200)}).strict(),
]);
export type Constraint=z.infer<typeof constraintSchema>;

/** What a candidate route needs, as ranges; null means not known. */
export const needsSchema=z.object({
 cost:range.extend({currency:s(3).min(3)}).strict(),
 weeklyHours:range,
 earliestDone:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
 incomeDuring:range.extend({currency:s(3).min(3),per:z.enum(['month','year'])}).strict(),
 requires:z.array(s(200)).max(8),
 tags:z.array(s(60)).max(12),
 reversibility:z.enum(['easy','partial','hard','unknown']),
 months:range,
}).strict();
export type Needs=z.infer<typeof needsSchema>;

export type CheckStatus='pass'|'fail'|'unknown';
export type ConstraintCheck={constraintId:string;status:CheckStatus;basis:string};
/** Decimal places of a currency's minor unit (JPY, KRW … have none). */
export const currencyDigits=(c:string)=>['JPY','KRW','VND','CLP','ISK','PYG','UGX','RWF','XAF','XOF'].includes(c.toUpperCase())?0:2;
export const toMinor=(major:number,c:string)=>Math.round(major*10**currencyDigits(c));
export const fromMinor=(minor:number,c:string)=>minor/10**currencyDigits(c);
export const money=(n:number,c:string)=>`${fromMinor(n,c).toLocaleString('en-US',{maximumFractionDigits:currencyDigits(c)})} ${c}`;

export function checkConstraint(c:Constraint,n:Needs):ConstraintCheck{
 const r=(status:CheckStatus,basis:string)=>({constraintId:c.id,status,basis});
 switch(c.kind){
  case 'budget_max':{
   if(n.cost.currency!==c.currency)return r('unknown',`路线费用的币种（${n.cost.currency}）和预算（${c.currency}）不同，没有换算。`);
   if(n.cost.min!==null&&n.cost.min>c.amount)return r('fail',`最低费用 ${money(n.cost.min,c.currency)} 超过预算 ${money(c.amount,c.currency)}。`);
   if(n.cost.max!==null&&n.cost.max<=c.amount)return r('pass',`最高费用 ${money(n.cost.max,c.currency)} 不超过预算。`);
   return r('unknown',n.cost.max===null?'费用上限未知。':`费用可能在 ${money(n.cost.min??0,c.currency)}–${money(n.cost.max,c.currency)} 之间，跨过了预算。`);}
  case 'weekly_hours_max':{
   if(n.weeklyHours.min!==null&&n.weeklyHours.min>c.hours)return r('fail',`每周至少要 ${n.weeklyHours.min} 小时，超过 ${c.hours} 小时。`);
   if(n.weeklyHours.max!==null&&n.weeklyHours.max<=c.hours)return r('pass',`每周最多 ${n.weeklyHours.max} 小时，在 ${c.hours} 小时以内。`);
   return r('unknown','每周所需时间不确定。');}
  case 'deadline':{
   if(!n.earliestDone)return r('unknown','最早完成时间未知。');
   return n.earliestDone<=c.date?r('pass',`最早 ${n.earliestDone} 完成，不晚于 ${c.date}。`):r('fail',`最早 ${n.earliestDone} 才能完成，晚于期限 ${c.date}。`);}
  case 'income_floor':{
   if(n.incomeDuring.currency!==c.currency||n.incomeDuring.per!==c.per)return r('unknown','收入的币种或周期不同，没有换算。');
   if(n.incomeDuring.max!==null&&n.incomeDuring.max<c.amount)return r('fail',`期间收入最多 ${money(n.incomeDuring.max,c.currency)}，低于底线 ${money(c.amount,c.currency)}。`);
   if(n.incomeDuring.min!==null&&n.incomeDuring.min>=c.amount)return r('pass',`期间收入至少 ${money(n.incomeDuring.min,c.currency)}，不低于底线。`);
   return r('unknown','期间收入不确定。');}
  case 'eligibility':{
   const needed=n.requires.some(x=>x===c.requirement);
   if(!needed)return r('pass','这条路线不需要这项资格。');
   return c.status==='met'?r('pass',`本人确认已满足：${c.requirement}。`):c.status==='not_met'?r('fail',`需要「${c.requirement}」，本人确认不满足。`):r('unknown',`需要「${c.requirement}」，是否满足还没确认。`);}
  case 'avoid':
   // Whether a route causes an outcome is the model's judgment, not a computed fact: unknown, never fail (2026-11-12).
   return n.tags.includes(c.tag)?r('unknown',`AI 判断这条路线可能带来你想避免的结果：${c.label||c.tag}。这是推断，需要你核对。`):r('pass','没有标出这项想避免的结果。');
 }
}
export function checkAll(cs:Constraint[],n:Needs){const checks=cs.map(c=>checkConstraint(c,n));return{checks,status:(checks.some(c=>c.status==='fail')?'fail':checks.some(c=>c.status==='unknown')?'unknown':'pass') as CheckStatus};}

/** Comparison weights the person can move. The score only orders routes inside the same tier; it is not a probability. */
export type Priorities={cost:number;time:number;reversibility:number;evidence:number};
export const DEFAULT_PRIORITIES:Priorities={cost:1,time:1,reversibility:1,evidence:1};
export type Ranked<T>={item:T;tier:'pass'|'unknown'|'fail';score:number;parts:Record<keyof Priorities,number>};
export function rank<T extends {needs:Needs;evidenceCoverage:number;constraint:CheckStatus}>(items:T[],p:Priorities):Ranked<T>[]{
 const maxCost=Math.max(1,...items.map(i=>i.needs.cost.max??i.needs.cost.min??0)),maxMonths=Math.max(1,...items.map(i=>i.needs.months.max??i.needs.months.min??0));
 const total=Math.max(1e-9,p.cost+p.time+p.reversibility+p.evidence);
 const out=items.map(item=>{
  const n=item.needs;const cost=n.cost.max??n.cost.min;const months=n.months.max??n.months.min;
  const parts={cost:cost===null?0.3:1-cost/maxCost,time:months===null?0.3:1-months/maxMonths,reversibility:{easy:1,partial:0.6,hard:0.1,unknown:0.3}[n.reversibility],evidence:Math.max(0,Math.min(1,item.evidenceCoverage))};
  const score=(parts.cost*p.cost+parts.time*p.time+parts.reversibility*p.reversibility+parts.evidence*p.evidence)/total;
  return{item,tier:item.constraint,score:Math.round(score*1000)/1000,parts};
 });
 const order={pass:0,unknown:1,fail:2};
 return out.sort((a,b)=>order[a.tier]-order[b.tier]||b.score-a.score);
}

// Run stages and counters ————————————————————————————————————————
export const RUN_STATES=['draft','needs_critical_input','ready','queued','researching','generating_candidates','checking_constraints','comparing','completed','completed_with_gaps','failed','cancelled'] as const;
export type RunState=typeof RUN_STATES[number];
export const STAGES=['understand','expand','dedupe','screen','research','diagnose','constraints','review','merge','deliver'] as const;
export type Stage=typeof STAGES[number];
export const STAGE_STATE:Record<Stage,RunState>={understand:'researching',expand:'generating_candidates',dedupe:'generating_candidates',screen:'checking_constraints',research:'researching',diagnose:'researching',constraints:'checking_constraints',review:'comparing',merge:'comparing',deliver:'comparing'};
export const TERMINAL:readonly RunState[]=['completed','completed_with_gaps','failed','cancelled'];
export type Counts={requested:number;generated:number;duplicates:number;evaluated:number;rejected:number;completed:number;calls:number;searches:number;modelMs:number};
export const ZERO_COUNTS:Counts={requested:0,generated:0,duplicates:0,evaluated:0,rejected:0,completed:0,calls:0,searches:0,modelMs:0};
export const SCALE={min:10,default:100,max:500} as const;
export const BRANCH_STATES=['planned','generated','duplicate','screened_out','evaluated','rejected','kept','merged','completed'] as const;
export type BranchState=typeof BRANCH_STATES[number];

// ——— run orchestration helpers (2026-11-12) ——————————————————————————
/** Branch states that went through screening (rule or model), and the ones counted as rejected. */
export const EVALUATED_STATES:readonly BranchState[]=['screened_out','evaluated','kept','completed','merged','rejected'];
export const REJECTED_STATES:readonly BranchState[]=['screened_out','rejected'];
/** Counters from persisted branch states plus the run's call log. Never from a timer or a page animation. */
export function countsFrom(requested:number,byState:Partial<Record<BranchState,number>>,log:{calls:number;searches:number;modelMs:number}):Counts{
 const n=(s:BranchState)=>byState[s]??0;
 return{requested,generated:BRANCH_STATES.reduce((a,s)=>a+n(s),0),duplicates:n('duplicate'),evaluated:EVALUATED_STATES.reduce((a,s)=>a+n(s),0),rejected:REJECTED_STATES.reduce((a,s)=>a+n(s),0),completed:n('completed'),calls:log.calls,searches:log.searches,modelMs:log.modelMs};
}

/** How many branches get the deep look (search, verification, a full plan). */
export const researchSize=(requested:number)=>requested<=30?8:requested<=150?10:12;
export const BATCH_SIZE=25;
export const SCREEN_BATCH=50;
export const PLAN_BATCH=5;
export const VERIFY_BATCH=4;
export const MAX_PARALLEL=4;
/** Expansion batches: at most 25 branches per model call, each focused on two strategy dimensions in turn. */
export function planBatches(requested:number,dims:string[]){
 const n=Math.ceil(requested/BATCH_SIZE),D=Math.max(1,dims.length),out:{no:number;dims:string[];size:number}[]=[];let left=requested;
 for(let i=0;i<n;i++){const size=Math.min(BATCH_SIZE,left);left-=size;const a=dims[(2*i)%D]??'',b=dims[(2*i+1)%D]??'';out.push({no:i+1,dims:[...new Set([a,b].filter(Boolean))],size});}
 return out;
}
/** Stop expanding when the capacity target is reached, or when a round adds few branches that are not duplicates. The
 *  target is a capacity, not a quota: nothing is padded. */
export function expansionStop(w:{generated:number;requested:number;waveNew:number;waveUnique:number;waves:number}):'enough'|'novelty'|null{
 if(w.generated>=w.requested)return'enough';
 if(w.waveNew===0)return'novelty';
 if(w.waves>=2&&w.waveUnique/w.waveNew<0.3)return'novelty';
 return null;
}
/** Model calls a run is expected to make, as a range (searches are counted separately). */
export function plannedCalls(requested:number,understood:boolean,maxSearches:number=researchSize(requested)){
 // Verification calls only happen when pages were searched (2026-11-12: a run with no searches reserved them anyway).
 const expand=Math.ceil(requested/BATCH_SIZE),k=researchSize(requested),kv=maxSearches>0?Math.min(k,maxSearches):0;
 const search=maxSearches>0?1:0;// query plan and at least one verification batch only when pages are searched
 const lo=(understood?0:1)+1+Math.max(1,Math.ceil(expand*0.5))+Math.max(1,Math.ceil(requested*0.5/SCREEN_BATCH))+search+search+Math.ceil(k/PLAN_BATCH)+1;
 const hi=(understood?0:1)+1+expand+Math.ceil(requested/SCREEN_BATCH)+search+Math.ceil(kv*2/VERIFY_BATCH)+Math.ceil(k/PLAN_BATCH)+1;
 // one diagnose call (S04 + S12) after research (v3 D2)
 return{min:lo+1,max:hi+1};
}
export function defaultBudget(requested:number){return{money:null as number|null,maxCalls:Math.min(60,plannedCalls(requested,false).max+4),maxSearches:researchSize(requested),deadlineMinutes:60};}

// Deterministic pre-screen: numbers a branch states about itself ————————————————
const CUR:[RegExp,string][]=[[/^(日元|日圆|日币|円|JPY|万円)$/i,'JPY'],[/^(美元|美金|USD|ドル)$/i,'USD'],[/^(人民币|元|CNY|RMB)$/i,'CNY'],[/^(欧元|EUR|ユーロ)$/i,'EUR']];
const MONEY=/(\d[\d,]*(?:\.\d+)?)\s*(万|千|k|K)?\s*(日元|日圆|日币|万円|円|美元|美金|人民币|元|USD|JPY|CNY|RMB|EUR|欧元|ドル|ユーロ)/g;
const HOURS=[/每周\s*(?:至少|大约|约)?\s*(\d+(?:\.\d+)?)\s*(?:个)?\s*(?:小时|h\b)/gi,/(\d+(?:\.\d+)?)\s*(?:个)?\s*(?:小时|hours?|h)\s*(?:每周|\/\s*周|\/\s*week|per week|a week)/gi,/週\s*(\d+(?:\.\d+)?)\s*時間/g];
const FULL=/全职|全職|full[- ]?time|フルタイム/i,NOT_FULL=/(不|非|无需|不用|不必|无须)(需要|要)?(全职|全職)|part[- ]?time|兼职|副业/i;
/** Money amounts (minor units) and weekly hours written in the text. */
export function statedNumbers(text:string){
 const out:{amount:number;currency:string}[]=[];const hours:number[]=[];
 for(const m of text.matchAll(MONEY)){const v=Number(m[1].replace(/,/g,''));if(!Number.isFinite(v))continue;const unit=m[3];const cur=CUR.find(([re])=>re.test(unit))?.[1];if(!cur)continue;
  const mult=/^万$/.test(m[2]??'')||/^万円$/.test(unit)?10000:/^(千|k|K)$/.test(m[2]??'')?1000:1;out.push({amount:toMinor(v*mult,cur),currency:cur});}
 for(const re of HOURS)for(const m of text.matchAll(re)){const v=Number(m[1]);if(Number.isFinite(v)&&v<=168)hours.push(v);}
 return{money:out,hours,fullTime:FULL.test(text)&&!NOT_FULL.test(text)};
}
/** A branch fails the pre-screen only on its own stated numbers: every amount it names for its key resources is above the
 *  budget, or every weekly time it names is above the limit (full time counts as at least 35 hours). Otherwise it goes on
 *  to the model screening; a missing number is not a pass, it is simply not decided here. */
export function ruleScreen(b:{keyResources:string;premise:string;tradeoff:string},cs:Constraint[]):{reason:string;vars:Record<string,string>}|null{
 const res=statedNumbers(b.keyResources),all=statedNumbers([b.keyResources,b.premise,b.tradeoff].join('\n'));
 for(const c of cs){
  if(c.kind==='budget_max'){const xs=res.money.filter(x=>x.currency===c.currency);if(xs.length&&Math.min(...xs.map(x=>x.amount))>c.amount)return{reason:'分支自己写明的资源需求（至少 {need}）超过预算上限 {limit}。',vars:{need:money(Math.min(...xs.map(x=>x.amount)),c.currency),limit:money(c.amount,c.currency)}};}
  if(c.kind==='weekly_hours_max'){
   if(all.hours.length&&Math.min(...all.hours)>c.hours)return{reason:'分支自己写明每周至少要 {need} 小时，超过上限 {limit} 小时。',vars:{need:String(Math.min(...all.hours)),limit:String(c.hours)}};
   if(all.fullTime&&c.hours<35)return{reason:'分支需要全职投入（按每周至少 35 小时计），超过上限 {limit} 小时。',vars:{limit:String(c.hours)}};
  }
 }
 return null;
}

/** Which evaluated branches get the deep look: best fit first, but one per strategy dimension before any dimension gets a
 *  second, so the deep look covers different strategies rather than variations of one. */
export function pickForResearch<T extends {id:string;fit:number|null;dimension:string;index:number}>(items:T[],k:number):T[]{
 const sorted=[...items].sort((a,b)=>(b.fit??-1)-(a.fit??-1)||a.index-b.index);
 const out:T[]=[],perDim=new Map<string,number>();
 for(let round=1;out.length<k&&round<=k;round++)for(const x of sorted){if(out.length>=k)break;if(out.includes(x))continue;const n=perDim.get(x.dimension)??0;if(n<round){out.push(x);perDim.set(x.dimension,n+1);}}
 return out;
}
/** Recommended routes: in ranked order, never from the failing tier, each substantially different from those already
 *  picked (difference fingerprint below `sameAt`) and at most two per strategy dimension. Fewer than three is allowed. */
export function pickRecommended<T>(ranked:Ranked<T>[],f:(x:T)=>{mechanism:string;key_resources:string;tradeoff:string;premise:string},dim:(x:T)=>string,max=5,sameAt=0.6):T[]{
 const out:T[]=[],fps:ReturnType<typeof fingerprint>[]=[],perDim=new Map<string,number>();
 for(const r of ranked){if(out.length>=max)break;if(r.tier==='fail')continue;
  const fp=fingerprint(f(r.item));if(fps.some(x=>similarity(fp,x)>=sameAt))continue;const d=dim(r.item);if((perDim.get(d)??0)>=2)continue;
  out.push(r.item);fps.push(fp);perDim.set(d,(perDim.get(d)??0)+1);}
 return out;
}

/** A claim's status from its sources, decided by rules: only sources whose excerpt was found in the fetched page count;
 *  stale ones do not; reprints of one original count once; "verified" needs two independent supporting sources and no
 *  counter-evidence. A model never sets it. */
export type EvidenceForStatus={id:string;url:string;excerpt:string|null;stance:'supports'|'contradicts'|'unknown';access:'ok'|'failed'|'not_fetched';checked:boolean;stale:boolean;reprintOf:string|null;
 /** direct: the excerpt itself states the claim; indirect: related, needs inference. Missing counts as indirect. */directness?:'direct'|'indirect'|null;
 /** v3 Q02: the page states a scope (region, period, group) that is not the claim's; set only by scopeMismatch. */outOfScope?:boolean};
export function claimStatus(evs:EvidenceForStatus[]):{status:'unverified'|'supported'|'contradicted'|'unknown'|'verified';conflict:boolean;independent:number}{
 const usable=evs.filter(e=>e.checked&&!e.stale&&!e.outOfScope&&e.access==='ok');
 const src=(e:EvidenceForStatus):SourceForCheck=>({id:e.id,url:e.url,excerpt:e.checked?(e.excerpt??undefined):undefined,reprintOf:e.reprintOf});
 // Only direct support counts (2026-11-12 live search test: an anecdote and an advert, both indirect, made a claim
 // "verified"). Indirect support alone leaves the claim unknown; contradiction counts whether direct or not.
 const sup=usable.filter(e=>e.stance==='supports'&&e.directness==='direct'),con=usable.filter(e=>e.stance==='contradicts');
 const independent=sup.length?independentCount(sup.map(src)):0;
 if(con.length)return{status:'contradicted',conflict:sup.length>0,independent};
 if(independent>=2)return{status:'verified',conflict:false,independent};
 if(sup.length)return{status:'supported',conflict:false,independent};
 return{status:evs.some(e=>e.access==='ok')?'unknown':'unverified',conflict:false,independent};
}
/** Evidence coverage of a route: share of its claims checked against an original page (supported, verified or
 *  contradicted). No claims, or no search, is 0. */
export function coverageOf(statuses:string[]){if(!statuses.length)return 0;return Math.round(statuses.filter(s=>s==='supported'||s==='verified'||s==='contradicted').length/statuses.length*100)/100;}
/** A date more than `years` before `nowIso`; a date that cannot be read is not called stale. */
export function isStale(date:string|null,nowIso:string,years=3){if(!date)return false;const m=date.match(/(\d{4})(?:[-/.年](\d{1,2}))?/);if(!m)return false;const y=Number(m[1]),mo=Number(m[2]??1);const now=new Date(nowIso);
 return y*12+mo<(now.getUTCFullYear()-years)*12+now.getUTCMonth()+1;}
