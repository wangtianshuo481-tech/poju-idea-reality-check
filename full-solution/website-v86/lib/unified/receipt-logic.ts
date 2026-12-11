// v3 B08 (2026-11-14): a receipt — something that actually came back from outside (a written reply, an approval, a
// payment, a decision) — and what it changes, re-evaluated locally without any model call. Only the claims the person
// links it to, and the routes resting on those claims, are recomputed: claim status with the same rule as for web
// sources (claimStatus, the receipt counting as one more direct source of its own), route evidence coverage with the
// same rule as before (coverageOf). Nothing else moves; the frozen package stays as it was until the person adopts the
// new judgment. Pure: no I/O.
import {claimStatus,coverageOf,type EvidenceForStatus} from './explore-logic';

export const RECEIPT_KINDS=['written_reply','approval','payment','decision','other'] as const;
export type ReceiptKind=typeof RECEIPT_KINDS[number];
export type ReceiptLink={claimId:string;effect:'supports'|'contradicts'};
/** 2026-11-15: the person's answer to an institutional gate — whether they meet what the rule asks of them */
export type GateAnswer={claimId:string;met:boolean};
/** 2026-11-16: the person's answer to one of a route's conditions — what it says holds, or not */
export type ConditionAnswer={routeId:string;conditionId:string;holds:boolean;/** it holds from now on too */lasting?:boolean};
export type ReceiptData={runId:string;caseId:string;kind:ReceiptKind;summary:string;receivedAt:string;links:ReceiptLink[];materialId:string|null;
 /** recorded → applied (a new package frozen with it) or withdrawn (no longer counted) */
 status:'recorded'|'applied'|'withdrawn';appliedPackageId:string|null;basePackageId:string|null;
 /** 2026-11-16 (review): 'status' — its condition answers say 已满足 / 卡住 for the route (receipts recorded before
  *  this have none: their answers are read as the text being true, through the condition's polarity) */
 answerMeaning?:'status';
 /** 2026-11-15: answers to institutional gates; they move only the routes that depend on the rule */
 gateAnswers?:GateAnswer[];
 /** 2026-11-16: answers to routes' own conditions; each moves that route only */
 conditionAnswers?:ConditionAnswer[];
 /** 2026-11-16: the period the observation covers, what it rests on, and the weekly hours actually available */
 period?:{from:string;to:string}|null;basis?:'self_record'|'verifiable'|'inferred';weeklyHours?:number|null;
 /** v3 D5: sent from a step of a plan made from this exploration's route */
 fromPlan?:{planId:string;stepId:string}|null};

/** A receipt as one more source for the claim it is linked to: direct, its own origin, checked (the person recorded it). */
export function receiptSource(receiptId:string,r:Pick<ReceiptData,'summary'>,l:ReceiptLink):EvidenceForStatus{
 return{id:'receipt:'+receiptId,url:'receipt:'+receiptId,excerpt:r.summary.slice(0,400),stance:l.effect,access:'ok',checked:true,stale:false,reprintOf:null,directness:'direct'};
}

export type ClaimIn={id:string;text:string;status:string;conflict?:boolean;independent?:number;evidence:EvidenceForStatus[]};
export type RouteIn={id:string;title:string;claimIds:string[];evidenceCoverage:number;dropped:boolean};
/** A claim as it stands after the receipts: status, whether supporting and refuting sources both remain, and how many
 *  independent sources support it — the same three things the research step stores. */
export type ClaimAfter={status:string;conflict:boolean;independent:number};
export type ReceiptEffect={
 claims:{id:string;text:string;before:string;after:string;/** sources both ways (shown as such) */beforeConflict?:boolean;afterConflict?:boolean}[];
 /** every route resting on a changed claim, dropped routes included (their stored coverage is kept true as well) */
 routes:{id:string;title:string;coverageBefore:number;coverageAfter:number;claimIds:string[];dropped:boolean}[];
 unchangedRoutes:number;
 /** 2026-11-15: gates whose answer changes (to_check / met / blocked) */
 gates?:{id:string;rule:string;before:string;after:string}[];
 /** 2026-11-16: route conditions whose status the receipt's answers change */
 conditions?:{routeId:string;routeTitle:string;id:string;text:string;polarity:'need'|'obstacle';before:string;after:string;basis?:string;lasting?:boolean;shared?:boolean}[];
 /** 2026-11-16 (review): records this receipt carries that do not change the judgment, and why (a system inference next
  *  to a counted record, or a period older than the one already recorded); each names the record that stays in force */
 kept?:string[];
 /** claim id → how it stands after, for every claim (changed or not) */
 after:Record<string,ClaimAfter>;
};

/** What the given receipts (already applied ones plus the new one) change, against the claims as they are now. */
export function receiptEffect(claims:ClaimIn[],routes:RouteIn[],receipts:{id:string;data:Pick<ReceiptData,'summary'|'links'|'status'>}[]):ReceiptEffect{
 const extra=new Map<string,EvidenceForStatus[]>();
 for(const r of receipts){if(r.data.status==='withdrawn')continue;for(const l of r.data.links){const xs=extra.get(l.claimId)??[];xs.push(receiptSource(r.id,r.data,l));extra.set(l.claimId,xs);}}
 const after:Record<string,ClaimAfter>={};const changed:ReceiptEffect['claims']=[];
 for(const c of claims){
  const more=extra.get(c.id);
  const st=more?claimStatus([...c.evidence,...more]):null;
  after[c.id]=st?{status:st.status,conflict:st.conflict,independent:st.independent}:{status:c.status,conflict:!!c.conflict,independent:c.independent??0};
  // the standing a route condition reads: a refuted claim that now also has support is "conflict" (2026-11-15 review)
  const was=c.status==='contradicted'&&c.conflict?'conflict':c.status,is=after[c.id].status==='contradicted'&&after[c.id].conflict?'conflict':after[c.id].status;
  if(was!==is)changed.push({id:c.id,text:c.text,before:c.status,after:after[c.id].status,...(c.conflict||after[c.id].conflict?{beforeConflict:!!c.conflict,afterConflict:after[c.id].conflict}:{})});
 }
 const touched=new Set(changed.map(c=>c.id));const out:ReceiptEffect['routes']=[];let unchanged=0;
 for(const r of routes){
  const hit=r.claimIds.filter(id=>touched.has(id));
  if(!hit.length){unchanged++;continue;}
  out.push({id:r.id,title:r.title,coverageBefore:r.evidenceCoverage,coverageAfter:coverageOf(r.claimIds.map(id=>after[id]?.status??'unverified')),claimIds:hit,dropped:r.dropped});
 }
 return{claims:changed,routes:out,unchangedRoutes:unchanged,after};
}

/** The fingerprint of a preview: applying is refused when the claims, routes or receipts it was computed from changed. */
export function scopeOf(runId:string,packageId:string|null,receiptId:string,e:ReceiptEffect){
 return JSON.stringify({runId,packageId,receiptId,claims:e.claims.map(c=>[c.id,c.before,c.after]),routes:e.routes.map(r=>[r.id,r.coverageBefore,r.coverageAfter]),...(e.gates?.length?{gates:e.gates.map(g=>[g.id,g.before,g.after])}:{}),...(e.conditions?.length?{conditions:e.conditions.map(k=>[k.routeId,k.id,k.before,k.after])}:{}),...(e.kept?.length?{kept:e.kept}:{})});
}
