// 破局值 / 方案贴合度 (2026-11-14, v3 D2: spec/01 §5, acceptance B-T04, fixtures tests/examples.json "fit").
// Weights come only from priorities the person set themself; with none confirmed there is no number, only the dimension
// comparison. Each dimension is scored 0–1 by a fixed function, or null when unknown — never imputed. With weights
// normalised to 1: L = Σ wᵢsᵢ over known dimensions, U = Σ wᵢ over unknown ones; the fit range is 100L to 100(L+U) and
// the coverage 1−U. A route that fails a hard constraint has no range ("当前受阻"). The range is a fit under the shown
// comparison, not a probability.
// After the D2 review: cost and time are scored against the person's own reference (their budget cap, their deadline),
// never against the other routes in the list — so adding an unrelated route changes nothing — and are unknown without
// one; evidence is the supported share of the claims actually checked (a refuted claim does not count as support, an
// unchecked one is not a zero); a route is only "conditional" while route-changing unknowns are provisional. Pure: no I/O.

export type FitKey='cost'|'time'|'reversibility'|'evidence';
export type FitDimension={key:FitKey;weight:number;score:number|null;basis:string};
export type HardStatus='feasible'|'conditional'|'blocked';
export type FitRange={low:number;high:number;coverage:number;single:boolean};

const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const pct=(x:number)=>Math.floor(x*100+1e-9);

/** The range itself, exactly as the handoff's fixtures define it (verify_examples.py fit_interval). */
export function fitInterval(dims:{weight:number;score:number|null}[]|null,hard:HardStatus):FitRange|null{
 if(hard==='blocked'||!dims||!dims.length)return null;
 const W=dims.reduce((a,d)=>a+Math.max(0,d.weight),0);if(!(W>0))return null;
 let L=0,U=0;for(const d of dims){const w=Math.max(0,d.weight)/W;if(d.score===null)U+=w;else L+=w*clamp(d.score);}
 const low=pct(L),high=pct(L+U),coverage=pct(1-U);
 return{low,high,coverage,single:low===high&&hard==='feasible'};
}

export type FitInput={needs:{cost:{min:number|null;max:number|null;currency:string};months:{min:number|null;max:number|null};reversibility:'easy'|'partial'|'hard'|'unknown'};constraint:'pass'|'unknown'|'fail'};
/** The person's own yardsticks: the budget cap they stated (minor units) and the months left to their deadline. */
export type FitRefs={budget:{amount:number;currency:string}|null;monthsAvailable:number|null};
/** Claims of one route by outcome: supported (incl. verified), contradicted, and those checked at all. */
export type ClaimTally={supported:number;checked:number};
const REVERSIBILITY:Record<string,number|null>={easy:1,partial:0.6,hard:0.1,unknown:null};

/** The four dimensions of one route, each by a fixed function of this route and the person's references only:
 *  cost = 1 − (most it may cost) / (their budget cap), same currency, else unknown;
 *  time = 1 − (longest it may take, months) / (months to their deadline), else unknown;
 *  reversibility by its stated grade (unknown stays unknown);
 *  evidence = supported / checked claims, unknown when none were checked. */
export function fitDimensions(item:FitInput,refs:FitRefs,claims:ClaimTally|null,weights:Record<FitKey,number>):FitDimension[]{
 const c=item.needs.cost.max,b=refs.budget;
 const costScore=c!==null&&b&&b.amount>0&&b.currency===item.needs.cost.currency?clamp(1-c/b.amount):null;
 const m=item.needs.months.max,avail=refs.monthsAvailable;
 const timeScore=m!==null&&avail!==null&&avail>0?clamp(1-m/avail):null;
 return[
  {key:'cost',weight:weights.cost,score:costScore,basis:costScore===null?(b?'no_upper_cost_or_other_currency':'no_budget_given'):'against_your_budget'},
  {key:'time',weight:weights.time,score:timeScore,basis:timeScore===null?(avail!==null?'no_upper_duration':'no_deadline_given'):'against_your_deadline'},
  {key:'reversibility',weight:weights.reversibility,score:REVERSIBILITY[item.needs.reversibility]??null,basis:item.needs.reversibility},
  {key:'evidence',weight:weights.evidence,score:claims&&claims.checked>0?clamp(claims.supported/claims.checked):null,basis:claims&&claims.checked>0?'supported_share_of_checked':'nothing_checked'},
 ];
}
/** fail → blocked; unknown constraint status, or route-changing unknowns that are only provisional → conditional. */
export const hardOf=(constraint:FitInput['constraint'],provisional=false):HardStatus=>constraint==='fail'?'blocked':constraint==='unknown'||provisional?'conditional':'feasible';
/** Claim outcomes → tally (supported / verified count as support; contradicted counts as checked, not as support). */
export function tallyClaims(statuses:readonly string[]):ClaimTally{
 const supported=statuses.filter(s=>s==='supported'||s==='verified').length;
 return{supported,checked:supported+statuses.filter(s=>s==='contradicted').length};
}
/** Months from `nowMs` to an ISO date (30.44-day months); null when there is no date, 0 when it has passed. */
export function monthsUntil(date:string|null|undefined,nowMs:number){if(!date)return null;const t=Date.parse(date);if(!Number.isFinite(t))return null;return Math.max(0,(t-nowMs)/(30.44*86400000));}
