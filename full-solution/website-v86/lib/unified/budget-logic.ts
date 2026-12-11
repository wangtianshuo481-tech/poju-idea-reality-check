// Money budgets for paid calls (2026-11-12). Amounts are integers in micro-units of the price table's currency
// (1 USD = 1,000,000). Prices come from a dated, versioned table the deployer enters; this file holds no prices. A call
// is refused when the table, the per-run limit or the monthly limit is missing. Before each call the largest possible
// cost is reserved; afterwards it is settled to the reported usage, or kept reserved while usage is unknown.
// Separate units stay separate: money, tokens, search calls and run time. Pure: no I/O.
import {z} from 'zod';

export const priceSchema=z.object({
 model:z.string().trim().min(1).max(80),
 currency:z.string().regex(/^[A-Z]{3}$/),
 inputPerMillion:z.number().int().nonnegative().max(1e9),
 cachedInputPerMillion:z.number().int().nonnegative().max(1e9).nullable(),
 outputPerMillion:z.number().int().nonnegative().max(1e9),
 searchPerCall:z.number().int().nonnegative().max(1e9).nullable(),
 /** 2026-11-16: a transcription model's price per minute of audio (absent for other models). */
 audioPerMinute:z.number().int().nonnegative().max(1e9).nullable().optional(),
 source:z.string().trim().min(1).max(300),
 checkedOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
}).strict();
export type Price=z.infer<typeof priceSchema>;
export const budgetConfigSchema=z.object({
 version:z.number().int().nonnegative(),
 prices:z.array(priceSchema).max(20),
 runLimit:z.number().int().positive().max(1e12).nullable(),
 monthlyLimit:z.number().int().positive().max(1e13).nullable(),
 currency:z.string().regex(/^[A-Z]{3}$/),
 updatedAt:z.string().datetime().nullable(),
}).strict();
export type BudgetConfig=z.infer<typeof budgetConfigSchema>;
export const EMPTY_BUDGET:BudgetConfig={version:0,prices:[],runLimit:null,monthlyLimit:null,currency:'USD',updatedAt:null};

export type Refusal={code:'BUDGET_UNCONFIGURED'|'PRICE_MISSING'|'BUDGET_EXCEEDED';message:string};
/** The model's price row; the reported model id may carry a date suffix (gpt-x-2026-03-17 → gpt-x). */
export function priceFor(cfg:BudgetConfig,model:string):Price|null{
 return cfg.prices.find(p=>p.model===model)??cfg.prices.find(p=>model.startsWith(p.model+'-'))??null;
}
const ceilDiv=(a:number,b:number)=>Math.ceil(a/b);
/** Framing tokens a request adds around its texts (roles, separators); generous on purpose. */
export const MESSAGE_OVERHEAD=64;
/** Upper bound on the input tokens of the given texts (2026-11-15). OpenAI's tokenizers are byte-level BPE: every token
 *  covers at least one UTF-8 byte, so the byte count bounds the token count in any language. The old estimate
 *  (characters / 2) was below the real count for Chinese and Japanese text. Non-strings are counted as their JSON. */
export function maxTokensOf(...parts:unknown[]):number{
 const enc=new TextEncoder();let n=MESSAGE_OVERHEAD;
 for(const p of parts)n+=enc.encode(typeof p==='string'?p:JSON.stringify(p??null)).length;
 return n;
}
/** Text the provider adds to every model turn after the request was measured: the page-language rule (about 1 KB, on
 *  English and Japanese pages) and the provider's own structured-output and hosted-tool instructions, which OpenAI does
 *  not document. 2,048 tokens per turn is the allowance reserved for it (2026-11-15). */
export const PROVIDER_TURN_ALLOWANCE=2048;
/** OpenAI documents the web search context window as limited to 128k tokens. */
export const SEARCH_CONTEXT_WINDOW=128_000;
/** Upper bound on the input tokens of one response that may use web search up to `toolCalls` times. On reasoning models
 *  the retrieved content is billed as input, and the model reads its context again after every search: there are at
 *  most toolCalls + 1 model turns; the first reads the prompt, each later one at most the window plus the prompt. */
export function searchMaxInput(promptTokens:number,toolCalls:number){return promptTokens+toolCalls*(SEARCH_CONTEXT_WINDOW+promptTokens);}
/** Largest cost one call can have: every input token uncached plus the full output allowance, plus searches. */
export function maxCost(p:Price,maxInputTokens:number,maxOutputTokens:number,searches=0,audioSeconds=0){
 return ceilDiv(maxInputTokens*Math.max(p.inputPerMillion,p.cachedInputPerMillion??p.inputPerMillion)+maxOutputTokens*p.outputPerMillion,1e6)+(searches&&p.searchPerCall?searches*p.searchPerCall:0)+(audioSeconds&&p.audioPerMinute?ceilDiv(audioSeconds*p.audioPerMinute,60):0);
}
export function actualCost(p:Price,u:{input:number;cached:number;output:number;searches:number;audioSeconds?:number}){
 const cached=Math.min(u.cached,u.input),fresh=u.input-cached;
 return ceilDiv(fresh*p.inputPerMillion+cached*(p.cachedInputPerMillion??p.inputPerMillion)+u.output*p.outputPerMillion,1e6)+(u.searches&&p.searchPerCall?u.searches*p.searchPerCall:0)+(u.audioSeconds&&p.audioPerMinute?ceilDiv(u.audioSeconds*p.audioPerMinute,60):0);
}
/** Whether a reservation may be made, given what is already held or spent. Checked again inside the database write. */
export function canReserve(cfg:BudgetConfig,model:string,amount:number,held:{run:number;month:number},searches=0,audioSeconds=0):Refusal|null{
 if(cfg.runLimit===null||cfg.monthlyLimit===null)return{code:'BUDGET_UNCONFIGURED',message:'还没有设置单次任务和每月的金额上限，不能发起付费调用。'};
 const p=priceFor(cfg,model);if(!p)return{code:'PRICE_MISSING',message:`价格表里没有模型「${model}」的价格，不能发起付费调用。`};
 if(p.currency!==cfg.currency)return{code:'PRICE_MISSING',message:'价格表的币种和预算币种不同，不能发起付费调用。'};
 // a search is charged per call: without that price its largest cost is not known (2026-11-15)
 if(searches>0&&p.searchPerCall===null)return{code:'PRICE_MISSING',message:'价格表里没有检索的价格，不能发起检索。'};
 // audio is charged per minute: without that price a transcription's largest cost is not known (2026-11-16)
 if(audioSeconds>0&&(p.audioPerMinute===null||p.audioPerMinute===undefined))return{code:'PRICE_MISSING',message:'价格表里没有这个转写模型每分钟的价格，不能转写。'};
 if(held.run+amount>cfg.runLimit)return{code:'BUDGET_EXCEEDED',message:'这次任务的金额上限已经用完。'};
 if(held.month+amount>cfg.monthlyLimit)return{code:'BUDGET_EXCEEDED',message:'本月的金额上限已经用完。'};
 return null;
}
/** Display only: micro-units to a short money text. */
export function moneyText(micros:number,currency:string){const v=micros/1e6;return `${currency==='USD'?'$':''}${v<0.01&&v>0?v.toFixed(4):v.toFixed(2)}${currency==='USD'?'':' '+currency}`;}
/** A budget estimate as a range, not a quote: low assumes short answers, high is the reservation ceiling. */
export function estimateRange(p:Price,calls:number,avg:{input:number;output:number},ceiling:{input:number;output:number}){
 return{low:calls*actualCost(p,{input:avg.input,cached:0,output:avg.output,searches:0}),high:calls*maxCost(p,ceiling.input,ceiling.output)};
}
