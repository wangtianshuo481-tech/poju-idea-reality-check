import {z} from 'zod';
const text=(n:number)=>z.string().max(n),id=z.string().regex(/^[\w-]{1,100}$/),hash=z.string().regex(/^[a-f0-9]{64}$/);
export const EVIDENCE_SCOPE_KEYS=['schoolCode','unit','programme','degree','intake','selection','round'] as const;
export const evidenceScopeSchema=z.object({schoolCode:text(100).nullable(),school:text(200).nullable(),unit:text(200).nullable(),programme:text(200).nullable(),degree:z.enum(['bachelor','master','doctor','research-student','professional']).nullable(),intake:text(7).nullable(),selection:text(160).nullable(),round:text(100).nullable()}).strict();
export type EvidenceScope=z.infer<typeof evidenceScopeSchema>;
export type EvidenceDocument={id:string;schoolCode:string;school:string;title:string;url:string;format:'pdf'|'html';role:'main'|'supplement'|'correction'|'directory';checkedOn:string;scope:EvidenceScope;coverage:string;notes:string[];state:'active'|'withdrawn';reviewedHash?:string|null};
export type EvidenceFact={id:string;documentId:string;kind:'eligibility_review'|'application'|'post_arrival'|'online'|'fee'|'documents'|'supervisor'|'language'|'exam'|'scope';label:string;value:string;quote:string;quoteFragments?:{quote:string;physicalPage:number|null;location:string}[];page:number|null;location:string;scope:EvidenceScope;startsAt:string|null;endsAt:string|null;deadlineMode:'arrival'|'postmark'|'online'|'unspecified';conditions:string;relatedIds:string[];relation:'supplements'|'replaces'|'conflicts'|null};
export const evidencePinSchema=z.object({documentId:id,releaseHash:hash,checkVersion:z.number().int().nonnegative(),checkHash:hash.optional()}).strict();
export type EvidencePin=z.infer<typeof evidencePinSchema>;
export const evidenceCheckSchema=z.object({documentId:id,releaseHash:hash,authorityHash:hash.optional(),baselineHash:hash.nullable(),latestHash:hash.nullable(),state:z.enum(['unverified','matched','changed','missing_quote','unreadable','unavailable']),checkedAt:text(40).nullable(),matchedIds:z.array(id).max(100),totalPages:z.number().int().nonnegative().nullable(),readPages:z.array(z.number().int().positive()).max(60),unreadablePages:z.array(z.number().int().positive()).max(60),partial:z.boolean(),code:text(100).nullable()}).strict();
export type EvidenceCheck=z.infer<typeof evidenceCheckSchema>;
const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
/** Empty target fields stay unknown. A school domain or a keyword never supplies the missing programme scope. */
export function compareEvidenceScope(target:Partial<EvidenceScope>,scope:EvidenceScope){
 const missing:string[]=[],mismatched:string[]=[];
 for(const key of EVIDENCE_SCOPE_KEYS){const a=target[key],b=scope[key];if(!a||!b)missing.push(key);else if(norm(a)!==norm(b))mismatched.push(key);}
 return{state:mismatched.length?'scope_mismatch':missing.length?'scope_pending':'applicable',missing,mismatched};
}
export function evidenceDeadline(fact:Pick<EvidenceFact,'endsAt'>,now:string){return fact.endsAt&&Date.parse(fact.endsAt)<Date.parse(now)?'elapsed':'open_or_unspecified';}
export function evidenceConflicts(facts:EvidenceFact[]){
 const rows:{left:string;right:string;kind:'explicit'|'different_values'}[]=[];
 for(let i=0;i<facts.length;i++)for(let j=i+1;j<facts.length;j++){
  const a=facts[i],b=facts[j];if(a.relation==='conflicts'&&a.relatedIds.includes(b.id)||b.relation==='conflicts'&&b.relatedIds.includes(a.id))rows.push({left:a.id,right:b.id,kind:'explicit'});
  else if(a.kind===b.kind&&JSON.stringify(a.scope)===JSON.stringify(b.scope)&&a.value!==b.value&&!((a.relation==='supplements'||a.relation==='replaces')&&a.relatedIds.includes(b.id))&&!((b.relation==='supplements'||b.relation==='replaces')&&b.relatedIds.includes(a.id)))rows.push({left:a.id,right:b.id,kind:'different_values'});
 }return rows;
}
export const quoteMatches=(body:string,quote:string)=>!!quote.trim()&&norm(body).includes(norm(quote));
export function sourceLocation(text:string,quote:string,pageMap:{page:number;start:number}[]=[]){
 const start=text.indexOf(quote);if(start<0)return null;const page=[...pageMap].sort((a,b)=>a.start-b.start).filter(x=>x.start<=start).at(-1)?.page??null;
 return{start,end:start+quote.length,page,paragraph:text.slice(0,start).split(/\n\s*\n|\n/).length};
}
