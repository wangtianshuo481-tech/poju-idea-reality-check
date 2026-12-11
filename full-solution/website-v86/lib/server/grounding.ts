import type {ModelGrounding,BoundGrounding,GroundingSource,GroundingView} from '../grounding-types';
import type {ReplyEvidence} from '../reply-reliability-types';
import {boundGroundingSchema} from '../grounding-types';
import {fail,sha} from './store';
const splitPair=(text:string,at:number)=>at>0&&at<text.length&&text.charCodeAt(at-1)>=0xD800&&text.charCodeAt(at-1)<=0xDBFF&&text.charCodeAt(at)>=0xDC00&&text.charCodeAt(at)<=0xDFFF;
/** Catalog only text actually supplied in this request. Never fetch a URL here. */
export function groundingCatalog(context:any):GroundingSource[]{
 const allowed=new Set(context.sourceIds??[]),out:GroundingSource[]=[{id:null,kind:'input',text:typeof context.quoteInput==='string'?context.quoteInput:context.input,title:'本轮本人原话'}];
 for(const s of context.quoteSources??[])if(allowed.has(s.id)&&typeof s.text==='string'&&!out.some(x=>x.id===s.id))out.push({id:s.id,kind:s.kind,text:s.text,title:s.title,rebindNull:true,...(Array.isArray(s.aiTexts)&&s.aiTexts.length?{aiTexts:s.aiTexts}:{})});
 for(const e of context.events??[])if(allowed.has(e.id)&&typeof e.text==='string')out.push({id:e.id,kind:e.type==='user'?'owner':'ai',text:e.text});
 for(const e of context.selectedHistory??[])if(allowed.has(e.id)&&typeof e.text==='string'&&!out.some(s=>s.id===e.id))out.push({id:e.id,kind:'owner',text:e.text});
 for(const m of context.memories??[])if(allowed.has(m.id)&&m.active&&typeof m.text==='string')out.push({id:m.id,kind:'memory',text:m.text});
 for(const m of context.materials??[])if(allowed.has(m.id)&&m.bodyProvided&&typeof m.text==='string')out.push({id:m.id,kind:'source',text:m.text});
 for(const m of context.creatorSources??[])if(allowed.has(m.id)&&typeof m.text==='string')out.push({id:m.id,kind:'creator',text:m.text});
 return out;
}
// Layout-only differences a model introduces when copying text: line breaks/spaces
// (PDF hard wraps), full/half-width forms and curly vs straight quotes. Words,
// punctuation identity, order and omissions still have to match the source.
const QUOTE_FOLD:Record<string,string>={'“':'"','”':'"','„':'"','‟':'"','″':'"','‘':"'",'’':"'",'‚':"'",'‛':"'",'′':"'"};
function folded(text:string){
 let out='';const at:number[]=[],to:number[]=[];
 for(let i=0;i<text.length;){const cp=text.codePointAt(i)!,ch=String.fromCodePoint(cp),next=i+ch.length;
  if(!/\s/u.test(ch)){const piece=QUOTE_FOLD[ch]??ch.normalize('NFKC');for(const c of piece)if(!/\s/u.test(c)){for(let k=0;k<c.length;k++){at.push(i);to.push(next);}out+=c;}}
  i=next;}
 return{out,at,to};
}
/** Locate a model quote in supplied text. Returns the ORIGINAL source slice range, never the model's wording. */
export function locateQuote(source:string,quote:string):{start:number;end:number}|null{
 if(!quote.trim())return null;
 const exact=source.indexOf(quote);
 if(exact>=0)return splitPair(source,exact)||splitPair(source,exact+quote.length)?null:{start:exact,end:exact+quote.length};
 const s=folded(source),q=folded(quote).out;if(!q)return null;
 const hit=s.out.indexOf(q);if(hit<0)return null;
 const start=s.at[hit],end=s.to[hit+q.length-1];
 return splitPair(source,start)||splitPair(source,end)?null:{start,end};
}
/**
 * Selection-rewrite paths send a JSON bundle as `input` and keep only the replacement
 * text (no evidence is persisted). Give their quotes honest identities: the owner's own
 * words for this turn, and each draft as owner edit or AI text. Not serialized to the model.
 */
export function draftSourceId(revisionId:string){return 'draft-'+revisionId.replace(/[^\w-]/g,'').slice(0,120);}
type ExtraSource={id:string;kind:GroundingSource['kind'];text:string;title:string;aiTexts?:string[]};
/** Add quotable sources that were actually supplied in context fields. Kept off the serialized
 * context (no duplicate text to the model); their ids join the allowed source list. */
export function addQuoteSources(context:any,sources:ExtraSource[]){
 const merged=[...(context.quoteSources??[]) as ExtraSource[]];for(const s of sources)if(!merged.some(x=>x.id===s.id))merged.push(s);
 Object.defineProperty(context,'quoteSources',{value:merged,enumerable:false,configurable:true});
 for(const s of sources)if(!context.sourceIds.includes(s.id))context.sourceIds.push(s.id);
}
export function draftQuoteSource(d:{revisionId:string;editor?:string;text:string;aiTexts?:string[]}):ExtraSource{return{id:draftSourceId(d.revisionId),kind:d.editor==='owner'?'owner':'ai',text:d.text,title:d.editor==='owner'?'本人修改的成果':'AI成果稿',...(d.editor==='owner'&&d.aiTexts?.length?{aiTexts:d.aiTexts}:{})};}
export function attachRewriteQuoteSources(context:any,ownerWords:string[],drafts:{revisionId:string;editor?:string;text:string;aiTexts?:string[]}[]){
 const sources:ExtraSource[]=[];
 for(const d of drafts){const s=draftQuoteSource(d);if(!sources.some(x=>x.id===s.id))sources.push(s);}
 // A visible barrier keeps quotes from being stitched across separate statements.
 Object.defineProperty(context,'quoteInput',{value:ownerWords.filter(x=>typeof x==='string'&&x.trim()).join('\n¶\n'),enumerable:false,configurable:true});
 addQuoteSources(context,sources);
}
export async function bindGrounding(g:ModelGrounding,ids:string[],catalog:GroundingSource[]):Promise<BoundGrounding>{
 // Inference/unknown blocks claim no one's words: a supporting quote that cannot be located is
 // dropped (nothing unverified is stored) instead of discarding the whole reply. Statement quotes must still be exact.
 const soft=g.kind==='inference'||g.kind==='unknown';
 let mislabelled=false;const quotes=[];for(const q of g.quotes){let source=catalog.find(s=>s.id===q.sourceId);if(!source||q.sourceId!==null&&!ids.includes(q.sourceId)&&!source.rebindNull){if(soft)continue;fail(502,'quote_out_of_scope','引用原句不在本轮实际供给的正文中，回复未保存。');}
  let range=locateQuote(source!.text,q.text);
  // Rewrite paths only: a draft sentence cited as "this turn's input" is bound to the
  // draft it really came from, so its true identity (owner edit or AI draft) is checked.
  if(!range&&q.sourceId===null)for(const s of catalog)if(s.rebindNull){const r=locateQuote(s.text,q.text);if(r){source=s;range=r;break;}}
  // Live G01 (2026-11-06): the model copied this turn's words exactly but labelled them with
  // another supplied id (e.g. the only id it saw). Bind to where the bytes really are: this
  // turn's input (id null). Identity checks below still apply; nothing else is searched.
  if(!range&&q.sourceId!==null){const input=catalog.find(s=>s.id===null&&s.kind==='input');const r=input?locateQuote(input.text,q.text):null;if(r){source=input;range=r;}}
  if(!range){if(soft)continue;fail(502,'quote_not_exact','引用原句与已供给正文不符，未把改写或省略号冒充原话。');}
  const {start,end}=range!;
  // An AI sentence the owner merely kept in their edited version is still AI text, not the owner's words.
  // Its quote would point at the owner's version and display as the owner's expression, so it is not
  // stored at all (2026-11-06, review G1). A statement citing it is saved as an inference.
  if(source!.kind==='owner'&&source!.aiTexts?.some(t=>locateQuote(t,source!.text.slice(start,end)))){if(g.kind==='owner_statement'||g.kind==='source_statement')mislabelled=true;continue;}
  quotes.push({sourceId:source!.id,sourceKind:source!.kind,sourceHash:await sha(source!.text),start,end,textHash:await sha(source!.text.slice(start,end))});
 }
 // Owner decision (2026-11-06, after live G01): a block labelled as the owner's words or a material
 // statement whose exactly-located quotes belong to someone else (AI text, a material, an AI sentence
 // kept in the owner's edit) or that has no quote is saved as an inference — a weaker claim — instead of
 // discarding the whole reply. Quote positions stay exact; invented or altered quotes are still refused above.
 let bound={kind:g.kind,quotes},parsed=boundGroundingSchema.safeParse(bound);
 if((mislabelled||!parsed.success)&&(g.kind==='owner_statement'||g.kind==='source_statement')){bound={kind:'inference',quotes};parsed=boundGroundingSchema.safeParse(bound);}
 if(!parsed.success)fail(502,'quote_identity','原话、资料、AI旧稿或推断的身份无法核对，回复未保存。');return parsed.data;
}
/** Reconstruct only the exact, currently readable saved bytes. No quote text is persisted twice. */
export async function projectGrounding(evidence:ReplyEvidence|undefined,sources:GroundingSource[],pages:{sourceId:string;start:number;end:number;page?:number}[]=[]):Promise<GroundingView>{
 const blocks:GroundingView['blocks']=[];
 if(evidence?.version!==2)return{blocks};
 for(const [index,b]of evidence.blocks.entries())if(b.grounding){const quotes:GroundingView['blocks'][number]['quotes']=[];
  for(const q of b.grounding.quotes){const s=sources.find(s=>s.id===q.sourceId);let exact=!!s&&s.readable!==false&&!splitPair(s.text,q.start)&&!splitPair(s.text,q.end)&&q.end<=s.text.length&&await sha(s.text)===q.sourceHash&&await sha(s.text.slice(q.start,q.end))===q.textHash;const page=pages.find(p=>p.sourceId===q.sourceId&&p.start<=q.start&&p.end>=q.end)?.page;
   quotes.push({reference:q,title:s?.title??'历史来源',text:exact?s!.text.slice(q.start,q.end):null,...exact?{before:s!.text.slice(Math.max(0,q.start-80),q.start),after:s!.text.slice(q.end,q.end+80)}:{},note:exact?((s?.note??'仅确认原句位置；是否支持结论仍待人工核对。')+(s!.text.indexOf(s!.text.slice(q.start,q.end),q.start+1)>=0?' 该原句在来源中出现多处，此处定位第一处；请对照上下文，不据此认定支持结论。':'')):'原版本或读取权限无法核对，不用当前文字替代历史原句。',...exact&&page?{page}:{}});
  }blocks.push({index,grounding:b.grounding,quotes});
 }return{blocks};
}
/** Import verifies provenance pointers, never the truth of the model's classification. */
export async function validateGrounding(e:ReplyEvidence,resolver:(id:string|null)=>Promise<{hash:string;chars:number;kind:GroundingSource['kind'];text?:string}|undefined>){
 if(e.version!==2)return;
 for(const b of e.blocks)for(const q of b.grounding?.quotes??[]){const s=await resolver(q.sourceId);if(!s||s.hash!==q.sourceHash||s.kind!==q.sourceKind||q.end>s.chars||q.sourceId!==null&&!b.sourceIds.includes(q.sourceId)||s.text!==undefined&&(splitPair(s.text,q.start)||splitPair(s.text,q.end)||await sha(s.text.slice(q.start,q.end))!==q.textHash))fail(400,'backup_grounding','引用原句的来源身份、范围或指纹无法核对，尚未恢复。');}
}
