import {z} from 'zod';
import {boundGroundingSchema,boundQuoteSchema,type GroundingView} from './grounding-types';
import {replyEvidenceSchema} from './reply-evidence-schema';
import type {ReplyEvidence} from './reply-reliability-types';
const quote=z.object({reference:boundQuoteSchema,title:z.string().max(500),text:z.string().max(400).nullable(),before:z.string().max(80).optional(),after:z.string().max(80).optional(),note:z.string().max(4000),page:z.number().int().min(1).max(40).optional()}).strict();
const viewSchema=z.object({blocks:z.array(z.object({index:z.number().int().nonnegative().max(39),grounding:boundGroundingSchema,quotes:z.array(quote).max(2)}).strict()).max(40)}).strict();
const sha=async(t:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].map(x=>x.toString(16).padStart(2,'0')).join('');
/** UI receives no authority to mark facts verified; these checks bind the displayed excerpt only. */
export async function checkedGrounding(value:unknown,rawEvidence:unknown,text:string):Promise<{view:GroundingView;evidence:ReplyEvidence|null}>{
 const view=viewSchema.safeParse(value);if(!view.success)throw Error('原句对照结构无法核对，请重新读取。');
 if(rawEvidence==null){if(view.data.blocks.length)throw Error('旧回复没有相应依据记录。');return{view:view.data,evidence:null};}
 const parsed=replyEvidenceSchema.safeParse(rawEvidence);if(!parsed.success)throw Error('回复依据版本无法核对。');const e=parsed.data;
 let end=0;for(const [i,b]of e.blocks.entries()){if(b.start!==(i?end+2:0)||b.end<=b.start||b.end>text.length||await sha(text.slice(b.start,b.end))!==b.textHash)throw Error('依据与这条已保存回复不一致。');end=b.end;}if(end!==text.length)throw Error('依据未覆盖这条回复。');
 if(e.version===1){if(view.data.blocks.length)throw Error('不能给旧回复补造分类。');return{view:view.data,evidence:e};}
 if(view.data.blocks.length!==e.blocks.length)throw Error('缺少段落的原句对照。');
 for(const [i,b]of e.blocks.entries()){const v=view.data.blocks[i];if(v.index!==i||JSON.stringify(v.grounding)!==JSON.stringify(b.grounding)||v.quotes.length!==b.grounding.quotes.length)throw Error('段落或原句定位不一致。');
  for(const [j,q]of v.quotes.entries()){if(JSON.stringify(q.reference)!==JSON.stringify(b.grounding.quotes[j])||q.text!==null&&(q.text.length!==q.reference.end-q.reference.start||await sha(q.text)!==q.reference.textHash)||q.text===null&&(q.before!==undefined||q.after!==undefined||q.page!==undefined))throw Error('原句文字或范围无法核对，未显示替代内容。');}
 }
 return{view:view.data,evidence:e};
}

export async function readGrounding<T>(promise:Promise<T>):Promise<T>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('读取原句超时，请重新核对；没有调用AI或重复提交。')),15000);})]);}finally{clearTimeout(timer);}}
