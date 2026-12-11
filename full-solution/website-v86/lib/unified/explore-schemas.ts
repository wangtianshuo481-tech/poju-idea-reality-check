// 探索方向: what the model must return at each step of an exploration run, the stored record shapes, and the request
// bodies of /api/v2/explorations (2026-11-12). Model outputs are checked twice: a strict JSON schema sent with the call
// (every field required, optional ones nullable), then zod, which trims over-long text instead of rejecting the whole
// batch; the method guards in ./methods decide what may stand. Stored shapes extend lib/unified/domain.ts with
// optional detail fields; nothing there is renamed. Pure: no I/O.
import {z} from 'zod';
import {SITUATION_KINDS,VERDICTS,BLOCKER_TYPES,type Note} from './methods';
import {DIAG_STATUS,type Diagnosis} from './explore-diagnose';
import {RECEIPT_KINDS} from './receipt-logic';
import {COND_STATUS,type RouteCondition,type VerifyFirstDraft} from './route-view';
import {constraintSchema,type Constraint,type Needs,type Priorities} from './explore-logic';
import type {RunData,BranchData,CandidateData,EvidenceData,ClaimData,PackageData} from './domain';

// ——— JSON schema builders (strict structured output) ————————————————————————
type J=Record<string,unknown>;
const S:J={type:'string'},SN:J={type:['string','null']},B:J={type:'boolean'},I:J={type:'integer'},NN:J={type:['number','null']};
const E=(v:readonly string[]):J=>({type:'string',enum:[...v]});
const EN=(v:readonly string[]):J=>({type:['string','null'],enum:[...v,null]});
const A=(items:J,max:number,min=0):J=>({type:'array',items,maxItems:max,...(min?{minItems:min}:{})});
const O=(props:Record<string,J>):J=>({type:'object',properties:props,required:Object.keys(props),additionalProperties:false});

// ——— lenient zod: over-long text is cut, not refused —————————————————————————
const t=(n:number)=>z.string().transform(s=>s.trim().slice(0,n));
const tn=(n:number)=>z.string().nullable().transform(s=>s===null?null:(s.trim().slice(0,n)||null));
const list=<T extends z.ZodTypeAny>(x:T,n:number)=>z.array(x).transform(a=>a.slice(0,n));
const num=z.number().nullable().transform(v=>v===null||!Number.isFinite(v)||v<0?null:v);

export const CONSTRAINT_KINDS=['budget_max','weekly_hours_max','deadline','income_floor','eligibility','avoid'] as const;

// S01 + task understanding ———————————————————————————————————————————
export const understandOut=z.object({
 title:t(60),
 items:list(z.object({text:t(400),kind:z.enum(SITUATION_KINDS),source_type:z.enum(['user','material','none']),quote:tn(400),material_id:tn(80),important:z.boolean()}),40),
 decide:t(400),hard_constraints:list(t(200),8),compare:list(t(200),6),
 missing:list(z.object({text:t(300),critical:z.boolean(),why:t(300),assumption:tn(300)}),8),
 constraint_suggestions:list(z.object({kind:z.enum(CONSTRAINT_KINDS),label:t(200),amount:num,currency:tn(3),hours:num,date:tn(10),per:z.enum(['month','year']).nullable(),requirement:tn(200),tag:tn(60)}),6),
});
export type UnderstandOut=z.output<typeof understandOut>;
export const understandJson=O({
 title:S,
 items:A(O({text:S,kind:E(SITUATION_KINDS),source_type:E(['user','material','none']),quote:SN,material_id:SN,important:B}),40),
 decide:S,hard_constraints:A(S,8),compare:A(S,6),
 missing:A(O({text:S,critical:B,why:S,assumption:SN}),8),
 constraint_suggestions:A(O({kind:E(CONSTRAINT_KINDS),label:S,amount:NN,currency:SN,hours:NN,date:SN,per:EN(['month','year']),requirement:SN,tag:SN}),6),
});

// S11 / S07: strategy dimensions first ————————————————————————————————————
export const dimensionsOut=z.object({
 goal_hypotheses:list(z.object({goal:t(200),values:t(300),would_mean:t(300)}),6),
 dimensions:list(z.object({name:t(60),why:t(300)}),12),
 probes:list(z.object({action:t(300),reversible:z.boolean(),cost:t(160),tells_apart:list(z.number().int().min(0),6)}),8),
});
export const dimensionsJson=O({
 goal_hypotheses:A(O({goal:S,values:S,would_mean:S}),6,2),
 dimensions:A(O({name:S,why:S}),12,3),
 probes:A(O({action:S,reversible:B,cost:S,tells_apart:A(I,6)}),8,1),
});

// S07: branch drafts in batches ——————————————————————————————————————————
export const branchesOut=z.object({branches:list(z.object({title:t(120),hypothesis:t(400),mechanism:t(300),key_resources:t(300),tradeoff:t(300),premise:t(300),dimension:t(80),questions:list(t(200),4)}),25)});
export const branchesJson=O({branches:A(O({title:S,hypothesis:S,mechanism:S,key_resources:S,tradeoff:S,premise:S,dimension:S,questions:A(S,4)}),25)});

// light screening ———————————————————————————————————————————————————————
export const screenOut=z.object({results:list(z.object({branch_id:t(100),verdict:z.enum(['keep','out']),fit:z.number().int().min(0).max(3),reason:t(200)}),60)});
export const screenJson=O({results:A(O({branch_id:S,verdict:E(['keep','out']),fit:{type:'integer',minimum:0,maximum:3},reason:S}),60)});

// S02: what to check, and how to search for it ————————————————————————————
// 2026-11-15 (after B-T06): a claim may name an institutional gate — a legal status or eligibility rule the route depends
// on (gate_rule) — with the conditions the person must meet under it (person_conditions).
export const queriesOut=z.object({items:list(z.object({branch_id:t(100),claims:list(z.object({text:t(300),conditions:t(200),query:t(200),check:z.enum(['public','private']).default('public'),
 gate_rule:z.string().nullable().optional().transform(s=>s==null?null:(s.trim().slice(0,80)||null)),person_conditions:z.array(z.string()).optional().transform(xs=>(xs??[]).map(s=>s.trim().slice(0,160)).filter(Boolean).slice(0,6))}),5)}),12)});
export const queriesJson=O({items:A(O({branch_id:S,claims:A(O({text:S,conditions:S,query:S,check:E(['public','private']),gate_rule:SN,person_conditions:A(S,6)}),5,1)}),12)});

// S03: verdict per fetched page ——————————————————————————————————————————
const APPLIES=['yes','other_region','other_time','other_group','unclear'] as const;
export const verifyOut=z.object({results:list(z.object({evidence_id:t(120),verdict:z.enum(VERDICTS),directness:z.enum(['direct','indirect']),boundary:t(400),date:tn(40),excerpt:tn(1200),reprint_of:tn(800),
 applies:z.enum(APPLIES).default('yes'),page_scope:z.string().nullable().optional().transform(s=>s==null?null:(s.trim().slice(0,120)||null)),
 effective_from:z.string().nullable().optional().transform(s=>s==null?null:(/^\d{4}-\d{2}-\d{2}$/.test(s.trim())?s.trim():null))}),24)});
export const verifyJson=O({results:A(O({evidence_id:S,verdict:E(VERDICTS),directness:E(['direct','indirect']),boundary:S,date:SN,excerpt:SN,reprint_of:SN,applies:E(APPLIES),page_scope:SN,effective_from:SN}),24)});

// candidate plans (needs as ranges; S05 first validation) ————————————————————
export const planOut=z.object({plans:list(z.object({
 branch_id:t(100),title:t(120),summary:t(500),why_fits:t(500),premises:list(t(300),6),
 needs:z.object({cost_min:num,cost_max:num,currency:t(3),weekly_hours_min:num,weekly_hours_max:num,earliest_done:tn(10),income_min:num,income_max:num,income_per:z.enum(['month','year']),requires:list(t(200),8),tags:list(t(60),12),reversibility:z.enum(['easy','partial','hard','unknown']),months_min:num,months_max:num}),
 entry_conditions:list(t(200),6),dependencies:list(t(300),8),risks:list(t(300),6),counterexamples:list(t(300),4),unknowns:list(t(300),6),failure_conditions:list(t(300),5),
 first_validation:z.object({action:t(400),why:t(400),inputs:list(t(200),6),artifact:t(300),done_when:t(300),exit_when:t(300),minutes:z.number().int().nullable(),cost:t(160)}),
 fallback:t(400),
 conditions:list(z.object({text:t(300),status:z.enum(COND_STATUS),basis_id:tn(160),kind:z.enum(['need','obstacle']).nullable().optional()}),12).default([]),
}),6)});
export type PlanOut=z.output<typeof planOut>['plans'][number];
export const planJson=O({plans:A(O({
 branch_id:S,title:S,summary:S,why_fits:S,premises:A(S,6),
 needs:O({cost_min:NN,cost_max:NN,currency:S,weekly_hours_min:NN,weekly_hours_max:NN,earliest_done:SN,income_min:NN,income_max:NN,income_per:E(['month','year']),requires:A(S,8),tags:A(S,12),reversibility:E(['easy','partial','hard','unknown']),months_min:NN,months_max:NN}),
 entry_conditions:A(S,6),dependencies:A(S,8),risks:A(S,6),counterexamples:A(S,4),unknowns:A(S,6),failure_conditions:A(S,5),
 first_validation:O({action:S,why:S,inputs:A(S,6),artifact:S,done_when:S,exit_when:S,minutes:{type:['integer','null']},cost:S}),
 fallback:S,
 conditions:A(O({text:S,kind:E(['need','obstacle']),status:E(COND_STATUS),basis_id:SN}),8),
}),6)});

// S08: keep / merge / reject ————————————————————————————————————————————
export const reviewOut=z.object({decisions:list(z.object({branch_id:t(100),action:z.enum(['keep','merge','reject']),into:tn(100),reason:t(400)}),40),conflicts:list(z.object({branches:list(t(100),6),about:t(300)}),20)});
export const reviewJson=O({decisions:A(O({branch_id:S,action:E(['keep','merge','reject']),into:SN,reason:S}),40),conflicts:A(O({branches:A(S,6),about:S}),20)});

// S04 + S12 (v3 D2, 2026-11-14): competing bottleneck hypotheses, and decision episodes rebuilt from sources read in
// the original. More than four hypotheses may come back; the guard keeps four and says so.
const verifyFirstOut=z.object({unknown:t(300),why_first:t(400),action:t(400),steps:list(t(200),5),minutes:z.number().int().nullable(),cost:t(160),deadline_days:z.number().int().nullable(),
 outcomes:list(z.object({if:t(300),then:t(400),route_ids:list(t(120),6),effect:z.enum(['up','down','switch'])}),3)});
export const diagnoseOut=z.object({main:t(400),verify_first:verifyFirstOut.nullable().optional(),
 bottlenecks:list(z.object({text:t(400),type:z.enum(BLOCKER_TYPES),status:z.enum(DIAG_STATUS),explanations:list(t(300),4),test:t(400),changes:t(300),basis_claim_ids:list(t(120),6)}),6),
 cases:list(z.object({evidence_ids:list(t(120),6),episode:t(300),conditions:list(t(300),8),actions:list(t(300),10),result:t(400),causal_limits:list(t(300),6),transferable_if:list(t(300),6),unknowns:list(t(300),6)}),4)});
export const diagnoseJson=O({main:S,verify_first:O({unknown:S,why_first:S,action:S,steps:A(S,5),minutes:{type:['integer','null']},cost:S,deadline_days:{type:['integer','null']},outcomes:A(O({if:S,then:S,route_ids:A(S,6),effect:E(['up','down','switch'])}),3,1)}),bottlenecks:A(O({text:S,type:E(BLOCKER_TYPES),status:E(DIAG_STATUS),explanations:A(S,4,1),test:S,changes:S,basis_claim_ids:A(S,6)}),6,1),
 cases:A(O({evidence_ids:A(S,6,1),episode:S,conditions:A(S,8),actions:A(S,10),result:S,causal_limits:A(S,6,1),transferable_if:A(S,6),unknowns:A(S,6)}),4)});

// ——— stored records ———————————————————————————————————————————————————————
export type SituationItem={id:string;text:string;kind:typeof SITUATION_KINDS[number];source:{type:'user'|'material'|'none';quote?:string;materialId?:string;/** v3 B08: the material was deleted since; its words are not shown */gone?:boolean};important:boolean;confirmed:boolean;editedByUser:boolean};
export type MissingItem={id:string;text:string;critical:boolean;assumption:string|null;why:string};
/** auto: filled in by the system (v3 B02 continue mode), not by the person. */
export type Answer={answer:string|null;assume:string|null;at:string;auto?:boolean};
export type StopReason={code:string;message:string;at:string};
export type Budget={money:number|null;currency:string;maxCalls:number;maxSearches:number;deadlineMinutes:number};
export type ExpandProgress={batches:{no:number;dims:string[];size:number}[];done:number[];failed:number[];waves:number;stopped:null|{why:'enough'|'novelty'|'budget';note:string}};
export type Revision={fromRunId:string;fromPackageId:string|null;summary:string[];affected:{candidateId:string;title:string;before:string;after:string;constraints:string[]}[]};
export type ExploreRun=Omit<RunData,'understanding'|'budget'>&{
 /** 2026-11-16: the weekly hours the person recorded (from an adopted receipt), shared by every route */
 capacity?:import('./route-view').Capacity|null;
 understanding:{decide:string;constraints:string[];compare:string[];missing:MissingItem[]}|null;
 budget:Budget;
 /** v3 B02 (2026-11-14): 'continue' = a one-sentence start keeps going after understanding; key unknowns are taken as
  *  provisional assumptions marked 待核 instead of stopping. Absent / 'confirm' = the earlier ask-first behaviour. */
 firstRound?:'confirm'|'continue';
 /** v3 B-T04 (2026-11-14): when the person last set the priorities themself; only then is a fit range computed. */
 prioritiesSetAt?:string|null;
 /** Suggested limits whose number or date is in the person's own words (adopted at once in 'continue' mode). */
 groundedSuggestions?:string[];
 /** v3 D2 (2026-11-14): S04 bottlenecks and S12 cases from the diagnose step after research (explore-diagnose.ts). */
 diagnosis?:Diagnosis|null;
 title:string;statement:string;avoid:string[];resources:string;
 situation:SituationItem[]|null;situationNotes:Note[];suggestions:Constraint[];answers:Record<string,Answer>;
 understandState:'pending'|'done'|'failed';understandError:{code:string;message:string}|null;understandRuns:number;demo:boolean;
 dims:{name:string;why:string}[]|null;goals:{goal:string;values:string;would_mean:string}[];probes:{action:string;reversible:boolean;cost:string}[];
 expand:ExpandProgress|null;researchIds:string[]|null;queriesDone:boolean;
 searchStatus:'not_started'|'connected'|'not_connected'|'failed';
 notes:string[];stopReason:StopReason|null;packageId:string|null;deadlineAt:string|null;starts:number;
 conflicts:{branches:string[];about:string}[];revision:Revision|null;seed:string|null;
};
export type ExploreBranch=BranchData&{batch:number;fit:number|null;screen:{by:'rule'|'model';reason:string}|null;screenTried:boolean;draftTried:boolean;candidateId:string|null;method:string};
export type ExploreCandidate=CandidateData&{/** v3 Q01 (2026-11-15; absent before) */conditions?:RouteCondition[];
 /** 2026-11-16: the person's adopted answers to these conditions, by condition id */conditionAnswers?:Record<string,import('./route-view').CondAnswer>;branchId:string;dimension:string;mechanism:string;keyResources:string;tradeoff:string;premise:string;entryConditions:string[];
 firstValidation:CandidateData['firstValidation']&{why:string;inputs:string[];exitWhen:string;minutes:number|null;vague:boolean};
 claimIds:string[];counterEvidenceIds:string[];mergedInto:string|null;review:{action:'keep'|'merge'|'reject';reason:string;by:'model'|'rule'}|null;notes:string[]};
export type ExploreClaim=ClaimData&{branchId:string;query:string;search:'pending'|'done'|'failed'|'not_connected'|'skipped'|'private';
 /** v3 Q03 (2026-11-15): private = not searchable; only a receipt (the person's or the other side's written reply) settles it */check?:'public'|'private';
 /** 2026-11-15 (after B-T06): an institutional gate the route depends on, and what the person must meet under it */gate?:{rule:string;personConditions:string[];
  /** the person's answer from an adopted receipt */answer?:{met:boolean;receiptId:string;receivedAt:string}|null;
  /** every branch whose route depends on the same rule: one claim, searched once */branchIds?:string[]}|null;verify:'pending'|'done';conflict:boolean;independent:number;note:string|null;
 /** v3 B08: adopted receipts that bear on this claim */
 receiptIds?:string[]};
export type ExploreEvidence=EvidenceData&{runId:string;claimId:string;query:string;directness:'direct'|'indirect'|null;boundary:string|null;stale:boolean;notes:string[];
 /** v3 Q02 (2026-11-15): the page's own scope, and whether it is not the claim's (then it counts neither way) */applies?:string|null;pageScope?:string|null;outOfScope?:boolean;exclusion?:string[]|null;
 /** 2026-11-15 (after B-T06): the date the rule on the page takes effect (only when written on the page), whether the
  *  page is a government's own, and whether it describes a rule replaced by a later one */effectiveFrom?:string|null;official?:boolean;superseded?:string|null};
export type ExplorePackage=Omit<PackageData,'diffFrom'>&{
 diffFrom:{packageId:string|null;summary:string[];affected:Revision['affected'];fromRunId:string}|null;
 alsoConsidered:string[];gatherActions:{text:string;from:string}[];contentHash:string;note:string|null;
 /** 2026-11-16: the routes recommended at delivery, kept as the baseline when a receipt takes one out of the
  *  recommendation (and puts it back when a later receipt says it holds again); absent = `candidates` */
 deliveredCandidates?:string[];
 frozen:{candidates:Record<string,unknown>[]};demo:boolean;
 /** the diagnosis as it stood when the package was frozen (absent in packages frozen before 2026-11-14) */
 diagnosis?:Diagnosis|null;
 /** v3 B08: the receipt this package was frozen with, and how many receipt revisions lie behind it (0 / absent = first delivery) */
 receipt?:{id:string;kind:string;summary:string;receivedAt:string;basePackageId:string;line:string;claims:{id:string;text:string;before:string;after:string}[];routes:{id:string;title:string;coverageBefore:number;coverageAfter:number;claimIds:string[];dropped?:boolean}[]}|null;
 receiptRevision?:number};
export type ExportDoc={runId:string;packageId:string|null;format:'markdown';filename:string;chars:number;hash:string;text:string;partial:boolean;/** v3 B08: materials whose words this file quotes */quotedMaterials?:string[]};

// ——— request bodies ————————————————————————————————————————————————————————
const s=(n:number)=>z.string().trim().max(n);
export const budgetInput=z.object({money:z.number().int().nonnegative().max(1e12).nullable().optional(),maxCalls:z.number().int().min(3).max(200).optional(),maxSearches:z.number().int().min(0).max(60).optional(),deadlineMinutes:z.number().int().min(5).max(720).optional()}).strict();
export const understandInput=z.object({
 caseId:s(100).min(1).optional(),title:s(120).optional(),statement:s(4000).min(2),
 constraints:z.array(constraintSchema).max(20).default([]),avoid:z.array(s(60).min(1)).max(10).default([]),resources:s(1000).default(''),
 requested:z.number().int().min(10).max(500).optional(),budget:budgetInput.optional(),
}).strict();
export const patchInput=z.object({
 version:z.number().int().positive(),
 title:s(120).min(1).optional(),question:s(400).min(1).optional(),
 situation:z.array(z.object({id:s(40).optional(),text:s(400).min(1),kind:z.enum(SITUATION_KINDS),confirmed:z.boolean().optional()}).strict()).max(60).optional(),
 understanding:z.object({decide:s(400),constraints:z.array(s(200)).max(10),compare:z.array(s(200)).max(8)}).strict().optional(),
 answers:z.array(z.object({id:s(40).min(1),answer:s(600).nullable().optional(),assume:s(300).nullable().optional()}).strict()).max(12).optional(),
 constraints:z.array(constraintSchema).max(20).optional(),avoid:z.array(s(60).min(1)).max(10).optional(),resources:s(1000).optional(),
 requested:z.number().int().min(10).max(500).optional(),budget:budgetInput.optional(),dismissSuggestion:s(40).optional(),dismissSuggestions:z.array(s(40)).max(20).optional(),
}).strict();
export const startInput=z.union([
 z.object({runId:s(100).min(1)}).strict(),
 z.object({caseId:s(100).min(1),title:s(120).optional(),statement:s(4000).min(2),constraints:z.array(constraintSchema).max(20).default([]),avoid:z.array(s(60).min(1)).max(10).default([]),resources:s(1000).default(''),requested:z.number().int().min(10).max(500).optional(),budget:budgetInput.optional(),mode:z.enum(['confirm','continue']).optional()}).strict(),
]);
/** v3 B08 (2026-11-14): a receipt the person records, linked to the claims it bears on; adopting it needs the preview's fingerprint. */
export const receiptInput=z.object({kind:z.enum(RECEIPT_KINDS),summary:s(600).min(2),receivedAt:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
 links:z.array(z.object({claimId:s(160).min(1),effect:z.enum(['supports','contradicts'])}).strict()).max(10).default([]),materialId:s(100).min(1).nullable().optional(),
 // 2026-11-15: the person's answer to an institutional gate (meets what the rule asks, or not)
 gateAnswers:z.array(z.object({claimId:s(160).min(1),met:z.boolean()}).strict()).max(5).optional(),
 // 2026-11-16: the person's answer to a route's own condition (what it says holds, or not)
 conditionAnswers:z.array(z.object({routeId:s(160).min(1),conditionId:s(40).min(1),holds:z.boolean(),lasting:z.boolean().optional()}).strict()).max(16).optional(),
 // the period the observation covers, what it rests on, and the weekly hours actually available in it
 period:z.object({from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict().optional(),
 basis:z.enum(['self_record','verifiable','inferred']).optional(),weeklyHours:z.number().min(0).max(168).optional()}).strict()
 .refine(x=>x.links.length+(x.gateAnswers?.length??0)+(x.conditionAnswers?.length??0)+(x.weeklyHours!==undefined?1:0)>0,{message:'至少关联一条主张、回答一个制度门槛或一个路线条件，或者记录每周实际能投入的时间。'});
export const applyReceiptInput=z.object({scopeHash:z.string().regex(/^[a-f0-9]{64}$/),reportId:s(100).optional()}).strict();
export const prioritiesInput=z.object({cost:z.number().min(0).max(5),time:z.number().min(0).max(5),reversibility:z.number().min(0).max(5),evidence:z.number().min(0).max(5)}).strict();
export const reviseInput=z.object({info:s(2000).optional(),constraints:z.array(constraintSchema).max(20).optional(),avoid:z.array(s(60).min(1)).max(10).optional(),resources:s(1000).optional(),requested:z.number().int().min(10).max(500).optional(),budget:budgetInput.optional()}).strict();
export type {Priorities,Needs,VerifyFirstDraft};
