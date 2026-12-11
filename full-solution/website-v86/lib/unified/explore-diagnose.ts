// v3 D2 (2026-11-14): what may stand from the exploration's diagnose step — S04 (破局诊断: competing bottleneck
// hypotheses, the observation that tells them apart and which step it changes) and S12 (案例重建: a decision episode
// rebuilt from sources). The model's answer is a draft; these rules decide. Pure: no I/O.
//  · S04 keeps at most four hypotheses. External requirements are typed as such and never blamed on the person
//    (guardS04). A basis must be a claim of this run or something the person said. "必须先解决" needs a basis that was
//    checked — a claim with a supporting or contradicting source, or what the person said themself (in their own
//    words, or confirmed or edited by them; a quote from an uploaded document does not count) — otherwise it becomes
//    "证据不足".
//  · S12 may cite only sources whose excerpt was found in the page that was read. A case left with no such source is
//    not kept, and "照做就会成功" is marked (guardS12). Missing parts stay as the model left them, never filled in.
import {guardS04,guardS12,copySuccessClaim,BLOCKER_TYPES} from './methods';
import {fill} from '../i18n/core';
import {guardVerifyFirst,type VerifyFirst,type VerifyFirstDraft} from './route-view';

export const DIAG_STATUS=['must','optional','none_found','insufficient'] as const;
export type DiagStatus=typeof DIAG_STATUS[number];
export type DiagnoseDraft={main:string;
 bottlenecks:{text:string;type:typeof BLOCKER_TYPES[number];status:DiagStatus;explanations:string[];test:string;changes:string;basis_claim_ids:string[]}[];
 cases:{evidence_ids:string[];episode:string;conditions:string[];actions:string[];result:string;causal_limits:string[];transferable_if:string[];unknowns:string[]}[];
 /** v3 Q01 (2026-11-15): the one check to do first, and what each outcome does to which route */
 verify_first?:VerifyFirstDraft|null};
export type Bottleneck={id:string;text:string;type:typeof BLOCKER_TYPES[number];status:DiagStatus;explanations:string[];test:string;changes:string;basisIds:string[];notes:string[]};
export type CaseRecon={id:string;episode:string;conditions:string[];actions:string[];result:string;causalLimits:string[];transferableIf:string[];unknowns:string[];evidenceIds:string[];copyClaim:boolean};
/** skipped: there was not enough budget left for it and for writing the routes; the routes come first. */
export type Diagnosis={state:'done'|'failed'|'skipped';at:string;main:string|null;bottlenecks:Bottleneck[];cases:CaseRecon[];readSources:number;notes:string[];
 /** v3 Q01 (2026-11-15); route ids are branch ids of this run (absent in diagnoses made before) */verifyFirst?:VerifyFirst|null};

/** Basis the diagnosis may point at: this run's claims (with their checked status) and the person's own statements. */
export type DiagBasis={claims:{id:string;status:string}[];facts:{id:string;stated:boolean}[]};
const CHECKED=new Set(['supported','verified','contradicted']);
export const MAX_BOTTLENECKS=4;

export function guardDiagnosis(v:DiagnoseDraft,ctx:DiagBasis&{read:Set<string>;routes?:Set<string>}):Omit<Diagnosis,'state'|'at'|'readSources'>{
 const notes:string[]=[];
 const claim=new Map(ctx.claims.map(x=>[x.id,x.status])),fact=new Map(ctx.facts.map(x=>[x.id,x.stated]));
 const given=v.bottlenecks.filter(b=>b.text.trim());
 if(given.length>MAX_BOTTLENECKS)notes.push(fill('只保留前 {n} 个卡点假说。',{n:MAX_BOTTLENECKS}));
 const kept=given.slice(0,MAX_BOTTLENECKS);
 const typed=kept.length?guardS04({blockers:kept.map(b=>({text:b.text,type:b.type,explanations:b.explanations.length?b.explanations:['-'],test:b.test||'-'}))}):{value:{blockers:[]},notes:[]};
 for(const n of typed.notes)if(!notes.includes(n.message))notes.push(n.message);
 const bottlenecks:Bottleneck[]=kept.map((b,i)=>{
  const g=typed.value.blockers[i];const own:string[]=[];
  const basisIds=[...new Set(b.basis_claim_ids)].filter(id=>claim.has(id)||fact.has(id));
  if(basisIds.length<new Set(b.basis_claim_ids).size)own.push('引用了不存在的依据，已删除。');
  const checked=basisIds.some(id=>CHECKED.has(String(claim.get(id)??''))||fact.get(id)===true);
  let status=b.status;
  if(status==='must'&&!checked){status='insufficient';own.push('没有核对过的依据，也不是本人说过的情况，“必须先解决”改为“证据不足”。');}
  return{id:'d'+(i+1),text:b.text,type:g.type,status,explanations:g.explanations.filter(e=>e!=='-'),test:g.test==='-'?'':g.test,changes:b.changes,basisIds,notes:own};
 });
 let dropped=0,unread=0;
 const cases:CaseRecon[]=[];
 for(const k of v.cases){
  const cited=[...new Set(k.evidence_ids)];const evidenceIds=cited.filter(id=>ctx.read.has(id));
  if(!evidenceIds.length){dropped++;continue;}
  unread+=cited.length-evidenceIds.length;
  const g=guardS12({conditions:k.conditions,actions:k.actions,result:k.result,causal_limits:k.causal_limits,transferable_if:k.transferable_if,evidence_ids:evidenceIds});
  cases.push({id:'k'+(cases.length+1),episode:k.episode,conditions:k.conditions,actions:k.actions,result:k.result,causalLimits:k.causal_limits,transferableIf:k.transferable_if,unknowns:k.unknowns,evidenceIds,copyClaim:g.notes.some(n=>n.code==='copy_claim')||copySuccessClaim([k.episode,...k.actions,...k.conditions].join('\n'))});
 }
 if(dropped)notes.push(fill('{n} 个案例没有引用读到原文的来源，没有采用。',{n:dropped}));
 if(unread)notes.push(fill('案例里有 {n} 个来源没有读到原文，已去掉。',{n:unread}));
 const vf=guardVerifyFirst(v.verify_first,ctx.routes??new Set());notes.push(...vf.notes);
 return{main:v.main.trim()||null,bottlenecks,cases,notes,verifyFirst:vf.value};
}
