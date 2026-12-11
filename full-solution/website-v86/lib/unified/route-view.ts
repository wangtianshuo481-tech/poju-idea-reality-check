// v3 Q01–Q04 (2026-11-15): what the breakthrough report puts first, worked out from what the run stored. Pure: no I/O.
//  · Route conditions (written with the routes): each condition a route needs, or an obstacle it meets, with what it
//    rests on — something the person said, or one of this run's claims. A condition is 已满足 only when its basis
//    holds: the person said it, or a source read in the original supports the claim. 卡住 needs a basis that holds as
//    well. Everything else is 待核. A claim-based condition follows its claim each time it is read, so a receipt the
//    person adopts moves exactly the conditions resting on the claims it touched, and nothing else.
//  · Verify first (written with the diagnosis): the one check to do before choosing — the unknown, why it comes first,
//    how, time and cost, and what each outcome does to which route. Outcomes may only point at routes of this run;
//    without a usable one the report falls back to the first step of the top route, with its done and exit rules.
//  · Why a read source does not count: a date over three years old, or a scope (region, period, group) the page itself
//    states that is not the claim's. A scope reason counts only when the page's own words for it were found in the page.
import {fill} from '../i18n/core';

export const COND_STATUS=['met','blocked','to_check'] as const;
export type CondStatus=typeof COND_STATUS[number];
/** kind: need = the route needs it (met when its basis holds); obstacle = it stands in the way (blocked when its basis
 *  holds). Without a kind (older answers) a "blocked" draft is an obstacle and anything else a need. Polarity is how the
 *  condition relates to its basis only; the person's own answer says 已满足 / 卡住 directly (answeredStatus). */
export type CondDraft={text:string;status:CondStatus;basis_id:string|null;kind?:'need'|'obstacle'|null};
/** need: something the route needs (met when its basis holds); obstacle: something in the way (blocked when it holds). */
export type RouteCondition={id:string;text:string;polarity:'need'|'obstacle';basis:{kind:'claim'|'fact';id:string}|null;notes:string[]};
/** claims: id → status; a claim with sources both for and against is passed as 'conflict' and settles nothing. */
export type CondBasis={claims:Map<string,string>;facts:Map<string,boolean>};
const HOLDS=new Set(['supported','verified']);
export const MAX_CONDITIONS=8;

/** 2026-11-16: the person's own answer to a condition, from a receipt they adopted: what it says holds, or not. */
export type EvidenceBasis='self_record'|'verifiable'|'inferred';
/** lasting: the answer says it holds from now on too (else only for the period recorded); basis: 本人记录 / 可核对的结果 /
 *  系统推断 — a system inference never settles a condition. */
/** means 'status' (answers recorded from 2026-11-16 on): holds = 已满足 for the route, not = 卡住. Without it (recorded
 *  before): holds = the text is true, read through the condition's polarity as it was meant then. */
export type CondAnswer={holds:boolean;receiptId:string;receivedAt:string;lasting?:boolean;from?:string|null;to?:string|null;basis?:EvidenceBasis;observed?:string;means?:'status'};
export const answerCounts=(a?:CondAnswer|null):a is CondAnswer=>!!a&&a.basis!=='inferred';
/** The person's recorded weekly hours (shared by every route that states its minimum hours). */
export type Capacity={weeklyHours:number;from:string|null;to:string|null;basis:EvidenceBasis;receiptId:string;receivedAt:string};
export const TIME_COND_ID='time-hours';
/** A route's own minimum weekly hours held against the recorded hours: met / not met for now; to check without a record
 *  (or with only a system inference). */
export function timeCondition(minHours:number|null|undefined,cap?:Capacity|null){
 if(!minHours||minHours<=0)return null;const counts=!!cap&&cap.basis!=='inferred';
 const status:CondStatus=!counts?'to_check':cap!.weeklyHours>=minHours?'met':'blocked';
 return{id:TIME_COND_ID,text:fill('每周至少能投入 {n} 小时',{n:minHours}),polarity:'need' as const,status,minHours};
}
/** 2026-11-16 (review): which of two records stands. One that counts beats one that does not (a system inference never
 *  replaces what the person recorded or what can be checked); between two of the same standing, the later period, then
 *  the later receipt. A tie goes to the new one, so a correction for the same period replaces the old answer. */
export function standingRecord<T extends {basis?:EvidenceBasis;to?:string|null;receivedAt:string}>(old:T|null|undefined,nu:T):T{
 if(!old)return nu;const oc=old.basis!=='inferred',nc=nu.basis!=='inferred';
 if(oc!==nc)return nc?nu:old;
 return(nu.to??nu.receivedAt)>=(old.to??old.receivedAt)?nu:old;
}
/** A condition answered by the person. 2026-11-16 (walk): the answer says what the condition is for this route now —
 *  holds = 已满足, not = 卡住 — whichever way it was written (need or obstacle). Asking "属实 / 不属实" of the text made
 *  the answer depend on a polarity the person cannot see, and a route model wrote a need as an obstacle ("你的签证支持
 *  是否可行") turned 卡住 on a yes. */
export function answeredStatus(x:Pick<RouteCondition,'polarity'>,a:{holds:boolean;means?:'status'|null}):CondStatus{
 if(a.means==='status')return a.holds?'met':'blocked';
 return x.polarity==='need'?(a.holds?'met':'blocked'):(a.holds?'blocked':'met');}
/** A condition's status now: the person's adopted answer when there is one, otherwise from its basis. */
export function conditionNow(x:RouteCondition,b:CondBasis,answers?:Record<string,CondAnswer>|null):CondStatus{const a=answers?.[x.id];return answerCounts(a)?answeredStatus(x,a):conditionStatus(x,b);}
/** The status a condition has now, from its basis as it stands now. */
export function conditionStatus(x:RouteCondition,b:CondBasis):CondStatus{
 if(!x.basis)return'to_check';
 if(x.basis.kind==='fact')return b.facts.get(x.basis.id)===true?(x.polarity==='need'?'met':'blocked'):'to_check';
 const s=b.claims.get(x.basis.id)??'';
 if(x.polarity==='need')return HOLDS.has(s)?'met':s==='contradicted'?'blocked':'to_check';
 return HOLDS.has(s)?'blocked':'to_check';
}
/** Conditions as written with a route: basis ids checked against this run, and a note where a claimed status does not
 *  stand (it shows as 待核 until its basis holds). */
export function guardConditions(xs:CondDraft[],b:CondBasis):{value:RouteCondition[];notes:string[]}{
 const notes:string[]=[];const value:RouteCondition[]=[];
 const given=xs.filter(x=>x.text.trim());
 if(given.length>MAX_CONDITIONS)notes.push(fill('只保留前 {n} 个条件。',{n:MAX_CONDITIONS}));
 for(const x of given.slice(0,MAX_CONDITIONS)){
  const own:string[]=[];
  const id=x.basis_id&&(b.claims.has(x.basis_id)||b.facts.has(x.basis_id))?x.basis_id:null;
  if(x.basis_id&&!id)own.push('引用了不存在的依据，已删除。');
  // "met" / "blocked" say what the basis shows, so they fix the polarity; kind only decides for a condition still to check
  const polarity:RouteCondition['polarity']=x.status==='met'?'need':x.status==='blocked'?'obstacle':(x.kind??'need');
  const c:RouteCondition={id:'k'+(value.length+1),text:x.text.trim().slice(0,300),polarity,basis:id?{kind:b.claims.has(id)?'claim':'fact',id}:null,notes:own};
  const now=conditionStatus(c,b);
  if(x.status!=='to_check'&&now!==x.status)own.push(whyChanged(x.status,now,c.basis?.kind==='claim'?b.claims.get(c.basis.id)??'':null));
  value.push(c);
 }
 return{value,notes};
}

function whyChanged(said:CondStatus,now:CondStatus,claim:string|null):string{
 if(claim==='conflict')return'它依据的主张既有来源支持也有反证，先列为待核。';
 if(claim==='contradicted')return now==='blocked'?'它依据的主张有反证，列为卡住。':'它依据的主张有反证，先列为待核。';
 return said==='blocked'?'没有你说过的话或读到原文的来源支持“卡住”，先列为待核。':'没有你说过的话或读到原文的来源支持，先列为待核。';
}
export type OutcomeDraft={if:string;then:string;route_ids:string[];effect:'up'|'down'|'switch'};
export type VerifyFirstDraft={unknown:string;why_first:string;action:string;steps:string[];minutes:number|null;cost:string;deadline_days:number|null;outcomes:OutcomeDraft[]};
export type VerifyFirst={unknown:string;whyFirst:string;action:string;steps:string[];minutes:number|null;cost:string;deadlineDays:number|null;
 outcomes:{if:string;then:string;routeIds:string[];effect:'up'|'down'|'switch'}[]};
/** routeIds: the routes (branch ids) the diagnosis was shown. */
export function guardVerifyFirst(v:VerifyFirstDraft|null|undefined,routeIds:Set<string>):{value:VerifyFirst|null;notes:string[]}{
 if(!v||!v.action?.trim())return{value:null,notes:v?['“先验证”没有写出具体动作，没有采用。']:[]};
 const notes:string[]=[];let bad=0;
 const outcomes=v.outcomes.filter(o=>o.if.trim()&&o.then.trim()).slice(0,3).map(o=>{const ids=[...new Set(o.route_ids)].filter(id=>routeIds.has(id));bad+=new Set(o.route_ids).size-ids.length;return{if:o.if.trim(),then:o.then.trim(),routeIds:ids,effect:o.effect};}).filter(o=>o.routeIds.length);
 if(bad)notes.push(fill('“先验证”的结果里有 {n} 处指向这次没有的路线，已删除。',{n:bad}));
 if(!outcomes.length)return{value:null,notes:[...notes,'“先验证”没有说清结果会怎样改变哪条路线，没有采用。']};
 const minutes=v.minutes!=null&&v.minutes>=5&&v.minutes<=600?Math.round(v.minutes):null;
 const days=v.deadline_days!=null&&v.deadline_days>=1&&v.deadline_days<=90?Math.round(v.deadline_days):null;
 return{value:{unknown:v.unknown.trim(),whyFirst:v.why_first.trim(),action:v.action.trim(),steps:v.steps.map(s=>s.trim()).filter(Boolean).slice(0,5),minutes,cost:v.cost.trim(),deadlineDays:days,outcomes},notes};
}

const norm=(t:string)=>t.normalize('NFKC').replace(/[\s　]+/g,'').toLowerCase();
export const OTHER_SCOPE=['other_region','other_time','other_group'] as const;
export type Applies='yes'|typeof OTHER_SCOPE[number]|'unclear';
/** A page whose own scope is not the claim's: only when the words naming that scope are on the page. */
export function scopeMismatch(applies:Applies|null|undefined,pageScope:string|null|undefined,pageText:string|null,claimConditions=''):{out:boolean;note:string|null}{
 if(!applies||!(OTHER_SCOPE as readonly string[]).includes(applies))return{out:false,note:null};
 const s=(pageScope??'').trim();
 // the page names the claim's own scope (e.g. "日本" for a claim about Japan): not a mismatch
 if(s.length>=2&&claimConditions&&norm(claimConditions).includes(norm(s)))return{out:false,note:'模型说这个来源的适用范围不同，但页面写的范围和这条主张要的相同，照常计。'};
 if(s.length>=2&&pageText&&norm(pageText).includes(norm(s)))return{out:true,note:null};
 return{out:false,note:'模型说这个来源的适用范围不同，但页面上找不到它说的范围，仍按普通来源计。'};
}
/** The reason a read source is not counted, in the person's terms. */
export function exclusionText(e:{stale?:boolean;publishedAt?:string|null;outOfScope?:boolean;pageScope?:string|null;applies?:string|null},claimConditions:string):string[]|null{
 // the date (checked on the page by the program) first, then the scope the page states
 const parts:string[]=[];
 if(e.stale)parts.push(fill('页面日期 {date}，早于三年前，已经过时，不计入支持或反对。',{date:e.publishedAt??'—'}));
 if(e.outOfScope)parts.push(fill(e.applies==='other_time'?'适用时间不符：页面写的是「{page}」，这条主张要的是「{claim}」。不计入支持或反对。':e.applies==='other_group'?'适用人群不符：页面写的是「{page}」，这条主张要的是「{claim}」。不计入支持或反对。':'适用地区不符：页面写的是「{page}」，这条主张要的是「{claim}」。不计入支持或反对。',{page:e.pageScope??'',claim:claimConditions||'—'}));
 return parts.length?parts:null;
}

/** Text-fragment link that opens the original page at the quoted words (browsers without support open the page). */
export function quoteLink(url:string|null,excerpt:string|null):string|null{
 if(!url||!/^https?:\/\//.test(url))return null;
 const q=(excerpt??'').replace(/\s+/g,' ').trim();if(q.length<8)return url;
 const words=[...q];const start=words.slice(0,Math.min(words.length,40)).join('');
 return url.split('#')[0]+'#:~:text='+encodeURIComponent(start).replace(/-/g,'%2D');
}
