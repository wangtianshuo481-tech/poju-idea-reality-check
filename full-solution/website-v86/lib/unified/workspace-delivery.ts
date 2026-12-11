import {z} from 'zod';
export const DELIVERY_KINDS=['email','checklist','comparison','research','summary','document'] as const;
const id=z.string().regex(/^[\w-]{1,100}$/),hash=z.string().regex(/^[a-f0-9]{64}$/);
export const revisionTargetInputSchema=z.object({messageId:id,index:z.number().int().min(0).max(2),baseVersion:z.number().int().nonnegative(),originHash:hash}).strict();
export const revisionTargetSchema=revisionTargetInputSchema.extend({contentHash:hash});
export type RevisionTarget=z.infer<typeof revisionTargetSchema>;
export const artifactProvenanceSchema=z.array(z.object({messageId:id,authorityHash:hash.optional()}).strict()).max(16);
export type ArtifactProvenance=z.infer<typeof artifactProvenanceSchema>;
export function isWorkspaceStatusQuestion(text:string){return /^(?:你(?:现在)?在(?:干|做)什么|现在(?:在)?做什么|当前进度|任务进度|任务状态|what are you doing|(?:current |task )?status|今何をしていますか|現在の進捗|タスクの状態)$/i.test(text.trim().replace(/[？?。.!！]+$/,''));}
export type DeliveryBlock={kind:'text';text:string;literal?:boolean}|{kind:'table';headers:string[];rows:string[][]};
function cells(line:string){
 let s=line.trim();if(s.startsWith('|'))s=s.slice(1);if(s.endsWith('|')&&!s.endsWith('\\|'))s=s.slice(0,-1);
 const out:string[]=[];let cell='',escape=false;for(const ch of s){if(escape){cell+=(ch==='|'||ch==='\\')?ch:'\\'+ch;escape=false;}else if(ch==='\\')escape=true;else if(ch==='|'){out.push(cell.trim());cell='';}else cell+=ch;}if(escape)cell+='\\';out.push(cell.trim());return out;
}
/** Recognise actual Markdown tables, never HTML or fenced-code contents. */
export function deliveryBlocks(body:string):DeliveryBlock[]{
 const lines=body.replace(/\r\n?/g,'\n').split('\n'),blocks:DeliveryBlock[]=[];let fence:{char:string;length:number}|null=null;
 for(let i=0;i<lines.length;i++){
  const marker=lines[i].match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);let literal=!!fence;
  if(marker){literal=true;if(!fence)fence={char:marker[1][0],length:marker[1].length};else if(marker[1][0]===fence.char&&marker[1].length>=fence.length&&!marker[2].trim())fence=null;}
  const headers=cells(lines[i]),separator=i+1<lines.length?cells(lines[i+1]):[];
  if(!literal&&lines[i].includes('|')&&headers.length>=2&&headers.length<=16&&separator.length===headers.length&&separator.every(s=>/^:?-{3,}:?$/.test(s))){
   const rows:string[][]=[];i++;while(i+1<lines.length&&lines[i+1].includes('|')){const row=cells(lines[i+1]);if(row.length!==headers.length)break;rows.push(row);i++;}
   blocks.push({kind:'table',headers,rows});
  }else blocks.push({kind:'text',text:lines[i],literal});
 }return blocks;
}
export function deliveryReview(body:string,kind:string,urls:string[]=[],before?:string){
 const notes:string[]=[];
 if(/\[(?:待|请|TODO|TBD|your |insert |name|氏名)|待补充|待确认|待核实|TODO|TBD/i.test(body))notes.push('请核对待补内容');
 const known=new Set(urls.map(u=>u.replace(/#.*$/,'')));
 if([...body.matchAll(/https?:\/\/[^\s<>\])）。，]+/g)].some(m=>!known.has(m[0].replace(/#.*$/,''))))notes.push('此稿含有无法由已读来源确认的链接。');
 if(before!==undefined){const numbers=(s:string)=>[...s.matchAll(/\d+(?:[.,]\d+)*/g)].map(m=>m[0]).sort().join('|');if(numbers(body)!==numbers(before))notes.push('新稿中的数字发生变化，请核对本人经历和日期。');}
 const reminder=({email:'邮件请核对主题、收件人和署名。',checklist:'清单请核对负责人、期限、状态和依据。',comparison:'比较稿请核对共同维度、差异和依据。',research:'研究稿请核对问题、方法、限制和依据。'} as Record<string,string>)[kind]??'请人工核对事实、数字、出处与待补项。';
 return{notes,reminder,tableCount:deliveryBlocks(body).filter(b=>b.kind==='table').length,characters:body.length};
}
export type DiffLine={kind:'same'|'added'|'removed';text:string};
/** Bounded line diff. Large changed regions use a valid whole-region replacement. */
export function deliveryDiff(before:string,after:string){
 const a=before.split('\n'),b=after.split('\n'),out:DiffLine[]=[];let start=0,endA=a.length,endB=b.length;
 while(start<endA&&start<endB&&a[start]===b[start]){out.push({kind:'same',text:a[start]});start++;}
 while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}
 const x=a.slice(start,endA),y=b.slice(start,endB);
 if(x.length*y.length<=160000){const dp=Array.from({length:x.length+1},()=>new Uint16Array(y.length+1));for(let i=x.length-1;i>=0;i--)for(let j=y.length-1;j>=0;j--)dp[i][j]=x[i]===y[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);let i=0,j=0;while(i<x.length||j<y.length){if(i<x.length&&j<y.length&&x[i]===y[j])out.push({kind:'same',text:x[i++]}),j++;else if(j<y.length&&(i===x.length||dp[i][j+1]>dp[i+1][j]))out.push({kind:'added',text:y[j++]});else out.push({kind:'removed',text:x[i++]});}}
 else{out.push(...x.map(text=>({kind:'removed' as const,text})),...y.map(text=>({kind:'added' as const,text})));}
 for(let i=endA;i<a.length;i++)out.push({kind:'same',text:a[i]});
 return{lines:out,added:out.filter(l=>l.kind==='added').length,removed:out.filter(l=>l.kind==='removed').length};
}

export {shouldSubmitComposer} from './composer-shortcut';
