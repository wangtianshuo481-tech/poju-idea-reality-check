// Deterministic table reconciliation (2026-11-14, v3 D1: 「可确定的核对，例如表格唯一行和总金额，使用确定性检查」,
// spec/02 §4 and the synthetic Excel order lesson in docs/Three_Product_Handoff_v3/tests/example-teaching-skill/).
// The learner's result table is compared with the author's frozen original: every key combination appears once, none of
// the original combinations is lost or added, and the amount removed equals the confirmed duplicate amount. Any method
// that produces such a table passes (formula, Power Query, by hand), in any row order. No model is involved. Pure: no I/O.
// After the D1 review: quotes only open at the start of a cell; CR-only line ends; tab preferred when the header has
// one; currency signs and accounting brackets in amounts; exact decimal sums; keys compared as tuples; repeated column
// names reported; findings capped; and a check, before publishing, that the confirmed amount is reachable at all.

export type Table={columns:string[];rows:{line:number;cells:Record<string,string>}[];repeated:string[];unclosedQuote:number|null;/** the line the header is on */headerLine?:number};
/** `at`: where in the table, for a finding about particular rows — the pasted text's lines and, when the table has a row
 *  number column (row, 行号, #…), the row numbers it carries, so the learner finds the rows in their own sheet. */
export type TableFinding={code:'no_table'|'missing_column'|'repeated_column'|'unclosed_quote'|'not_number'|'duplicate'|'lost'|'added'|'difference'|'expected'|'more';message:string;at?:string};
/** Longest table text a learner may submit for this rule (the original may be up to 20,000 characters). */
export const TABLE_TEXT_MAX=24000;
const MAX_PER_KIND=20,MAX_LINES=12;
// exact decimals: integers in millionths (BigInt() calls, not literals: the build targets ES2019)
const ZERO=BigInt(0),MILLION=BigInt(1000000);

/** CSV (or tab-separated) text with a header row. A cell that starts with a quote may hold separators, quotes ("") and
 *  line breaks; a quote elsewhere in a cell is plain text (Excel copies 27" unquoted). */
export function parseTable(text:string,opts:{keepSpaces?:boolean}={}):Table|null{
 const src=text.replace(/^﻿/,'').replace(/\r\n?/g,'\n');if(!src.trim())return null;
 const firstLine=src.split('\n').find(l=>l.trim()!=='')??'';const sep=firstLine.includes('\t')?'\t':',';
 const records:{line:number;cells:string[]}[]=[];let row:string[]=[],cell='',q=false,atStart=true,line=1,start=1,quoteLine=0;
 const end=()=>{row.push(cell);cell='';atStart=true;if(row.some(c=>c.trim()!==''))records.push({line:start,cells:row});row=[];};
 for(let i=0;i<src.length;i++){const ch=src[i];
  if(q){if(ch==='"'){if(src[i+1]==='"'){cell+='"';i++;}else q=false;}else{if(ch==='\n')line++;cell+=ch;}continue;}
  if(ch==='"'&&atStart&&cell.trim()===''){q=true;quoteLine=line;cell='';atStart=false;continue;}
  if(ch===sep){row.push(cell);cell='';atStart=true;}
  else if(ch==='\n'){end();line++;start=line;}
  else{cell+=ch;if(ch!==' ')atStart=false;}}
 const unclosedQuote=q?quoteLine:null;
 if(cell!==''||row.length)end();
 if(records.length<1)return null;
 const columns=records[0].cells.map(c=>c.trim());if(!columns.some(Boolean))return null;
 const seen=new Set<string>(),repeated=new Set<string>();for(const c of columns){if(c&&seen.has(c))repeated.add(c);seen.add(c);}
 const rows=records.slice(1).map(r=>{const cells:Record<string,string>=Object.create(null);columns.forEach((c,i)=>{if(!(c in cells))cells[c]=opts.keepSpaces?(r.cells[i]??''):(r.cells[i]??'').trim();});return{line:r.line,cells};});
 return{columns,rows,repeated:[...repeated],unclosedQuote,headerLine:records[0].line};
}

/** An amount as an exact integer in millionths, or null. Accepts thousands separators, currency signs, a minus sign or
 *  accounting brackets: "¥1,240", "$1,234.00", "(10)", "240 円". */
export function amountOf(s:string):bigint|null{
 let x=s.replace(/[,，\s]/g,'').replace(/\u2212/g,'-').replace(/^[¥￥$€£]|[円元]$|^(JPY|USD|EUR|CNY)|(JPY|USD|EUR|CNY)$/gi,'');
 let neg=false;if(/^\(.*\)$/.test(x)){neg=true;x=x.slice(1,-1);}
 if(x.startsWith('-')){neg=!neg;x=x.slice(1);}else if(x.startsWith('+'))x=x.slice(1);
 x=x.replace(/^[¥￥$€£]/,'');
 const m=x.match(/^(\d*)(?:\.(\d{0,6}))?$/);if(!m||(!m[1]&&!m[2]))return null;
 const v=BigInt(m[1]||'0')*MILLION+BigInt(((m[2]??'')+'000000').slice(0,6));return neg?-v:v;
}
const show=(v:bigint)=>{const neg=v<ZERO,a=neg?-v:v;const i=a/MILLION,f=(a%MILLION).toString().padStart(6,'0').replace(/0+$/,'');return(neg?'-':'')+i.toString()+(f?'.'+f:'');};
const keyOf=(cells:Record<string,string>,keys:readonly string[])=>JSON.stringify(keys.map(k=>cells[k]??''));
const keyText=(k:string)=>(JSON.parse(k) as string[]).join(' / ');
const lineList=(ls:number[])=>ls.slice(0,MAX_LINES).join('、')+(ls.length>MAX_LINES?'…':'');
/** A column holding the sheet's own row numbers (Excel's row, 行号, #), when the table has one besides its key and amount
 *  columns. Its values are quoted back so feedback points at the row the learner sees in their sheet (spec/02 §5 已有稿). */
const ROW_COL=/^(row|row ?no\.?|rownum|#|行|行号|序号)$/i;
export function rowColumn(t:Table,used:readonly string[]){return t.columns.find(c=>ROW_COL.test(c)&&!used.includes(c)&&!t.repeated.includes(c))??null;}
const rowList=(vs:string[])=>{const xs=vs.map(v=>v.trim());if(!xs.some(Boolean))return null;return xs.slice(0,MAX_LINES).map(v=>v||'?').join('、')+(xs.length>MAX_LINES?'…':'');};

export function reconcileTable(o:{result:string;reference:string;keyColumns:readonly string[];amountColumn:string;expectedDifference:number}):{ok:boolean;findings:TableFinding[];removed:string|null}{
 const res=parseTable(o.result),ref=parseTable(o.reference);
 if(!ref)return{ok:false,removed:null,findings:[{code:'no_table',message:'原表读不出来：第一行要是列名。'}]};
 if(!res)return{ok:false,removed:null,findings:[{code:'no_table',message:'没有读到表格：第一行要是列名，下面每行一条记录。'}]};
 const need=[...o.keyColumns,o.amountColumn];
 const missingCols=need.filter(c=>!res.columns.includes(c));
 if(missingCols.length)return{ok:false,removed:null,findings:missingCols.map(c=>({code:'missing_column' as const,message:`表格里缺少列「${c}」。`}))};
 const twice=need.filter(c=>res.repeated.includes(c));
 if(twice.length)return{ok:false,removed:null,findings:twice.map(c=>({code:'repeated_column' as const,message:`表格里有两列都叫「${c}」，分不清用哪一列。`}))};
 const byKind=new Map<TableFinding['code'],TableFinding[]>();const cap:Record<string,number>={};
 const push=(f:TableFinding)=>{cap[f.code]=(cap[f.code]??0)+1;if(cap[f.code]<=MAX_PER_KIND){const a=byKind.get(f.code);if(a)a.push(f);else byKind.set(f.code,[f]);}};
 if(res.unclosedQuote!==null)push({code:'unclosed_quote',message:`第 ${res.unclosedQuote} 行有一个引号没有闭合，后面的内容都被当成了同一格。`,at:`第 ${res.unclosedQuote} 行`});
 const resRow=rowColumn(res,need),refRow=rowColumn(ref,need);
 const rowsOf=(lines:number[])=>resRow?rowList(lines.map(l=>res.rows.find(r=>r.line===l)?.cells[resRow]??'')):null;
 let before=ZERO,after=ZERO;
 for(const r of ref.rows){const v=amountOf(r.cells[o.amountColumn]??'');if(v!==null)before+=v;}
 for(const r of res.rows){const v=amountOf(r.cells[o.amountColumn]??'');if(v===null)push({code:'not_number',message:`第 ${r.line} 行的「${o.amountColumn}」不是数字。`,at:`第 ${r.line} 行`});else after+=v;}
 // duplicates in the result
 const seen=new Map<string,number[]>();
 for(const r of res.rows){const k=keyOf(r.cells,o.keyColumns);const ls=seen.get(k);if(ls)ls.push(r.line);else seen.set(k,[r.line]);}
 for(const [k,lines] of seen)if(lines.length>1){const rows=rowsOf(lines);
  push({code:'duplicate',message:rows?`组合 ${keyText(k)} 出现了 ${lines.length} 次（第 ${lineList(lines)} 行，表中行号 ${rows}），还有重复。`:`组合 ${keyText(k)} 出现了 ${lines.length} 次（第 ${lineList(lines)} 行），还有重复。`,
   at:rows?`第 ${lineList(lines)} 行（表中行号 ${rows}）`:`第 ${lineList(lines)} 行`});}
 // lost or added combinations
 const refByKey=new Map<string,{line:number;amount:string;row:string|null}>();
 for(const r of ref.rows){const k=keyOf(r.cells,o.keyColumns);if(!refByKey.has(k))refByKey.set(k,{line:r.line,amount:r.cells[o.amountColumn]??'',row:refRow?(r.cells[refRow]??'').trim()||null:null});}
 for(const [k,x] of refByKey)if(!seen.has(k))push({code:'lost',message:x.row?`少了 ${keyText(k)}（原表第 ${x.line} 行，金额 ${x.amount}，原表行号 ${x.row}）：原表里有这个组合，结果里没有了。不同商品的记录要保留，把这一行恢复到结果里。`:`少了 ${keyText(k)}（原表第 ${x.line} 行，金额 ${x.amount}）：原表里有这个组合，结果里没有了。不同商品的记录要保留。`,
  at:x.row?`原表第 ${x.line} 行（原表行号 ${x.row}）`:`原表第 ${x.line} 行`});
 for(const [k,lines] of seen)if(!refByKey.has(k)){const rows=rowsOf(lines);
  push({code:'added',message:rows?`多出 ${keyText(k)}（第 ${lineList(lines)} 行，表中行号 ${rows}）：原表里没有这个组合。`:`多出 ${keyText(k)}（第 ${lineList(lines)} 行）：原表里没有这个组合。`,at:rows?`第 ${lineList(lines)} 行（表中行号 ${rows}）`:`第 ${lineList(lines)} 行`});}
 const MORE:Partial<Record<TableFinding['code'],(n:number)=>string>>={not_number:n=>`还有 ${n} 行的金额不是数字，没有一一列出。`,duplicate:n=>`还有 ${n} 个重复的组合没有一一列出。`,lost:n=>`还有 ${n} 个少了的组合没有一一列出。`,added:n=>`还有 ${n} 个多出的组合没有一一列出。`};
 const findings:TableFinding[]=[];
 for(const [code,list] of byKind){findings.push(...list);const n=(cap[code]??0)-MAX_PER_KIND;const more=MORE[code];if(n>0&&more)findings.push({code:'more',message:more(n)});}
 const expected=amountOf(String(o.expectedDifference));
 // a rule whose confirmed amount cannot be read never lets a table pass unchecked (publishing refuses it too)
 if(expected===null)findings.push({code:'expected',message:'这一步的确认重复金额读不出来，没法核对金额。请告诉作者。'});
 else if(!cap.not_number&&before-after!==expected)
  findings.push({code:'difference',message:`删掉的金额是 ${show(before-after)}，应该等于确认的重复金额 ${show(expected)}。`});
 return{ok:!findings.length,findings,removed:cap.not_number?null:show(before-after)};
}

/** Before publishing: can a learner pass at all? Every amount in the original must be a number, and the confirmed
 *  duplicate amount must be one that removing extra rows of repeated combinations can produce. */
export type ReferenceProblem={code:'unreadable'}|{code:'column'|'repeated';column:string}|{code:'too_many';rows:number}|{code:'amount';lines:string}|{code:'expected_nan'|'expected_zero'}|{code:'expected_range';lo:string;hi:string};
export function referenceProblems(o:{reference:string;keyColumns:readonly string[];amountColumn:string;expectedDifference:number}):ReferenceProblem[]{
 const ref=parseTable(o.reference);if(!ref)return[{code:'unreadable'}];
 const out:ReferenceProblem[]=[];
 for(const c of [...o.keyColumns,o.amountColumn])if(!ref.columns.includes(c))out.push({code:'column',column:c});
 for(const c of [...o.keyColumns,o.amountColumn])if(ref.repeated.includes(c))out.push({code:'repeated',column:c});
 if(ref.rows.length>500)out.push({code:'too_many',rows:ref.rows.length});
 if(out.length)return out;
 const bad=ref.rows.filter(r=>amountOf(r.cells[o.amountColumn]??'')===null).map(r=>r.line);
 if(bad.length)return[{code:'amount',lines:lineList(bad)}];
 const groups=new Map<string,bigint[]>();
 for(const r of ref.rows){const k=keyOf(r.cells,o.keyColumns);const v=amountOf(r.cells[o.amountColumn]??'')!;const g=groups.get(k);if(g)g.push(v);else groups.set(k,[v]);}
 // removing all but one row of each repeated combination: the least and the most that can be removed
 let lo=ZERO,hi=ZERO,dup=false;
 for(const g of groups.values())if(g.length>1){dup=true;const sum=g.reduce((a,b)=>a+b,ZERO);const mx=g.reduce((a,b)=>a>b?a:b),mn=g.reduce((a,b)=>a<b?a:b);lo+=sum-mx;hi+=sum-mn;}
 const exp=amountOf(String(o.expectedDifference));
 if(exp===null)out.push({code:'expected_nan'});
 else if(!dup&&exp!==ZERO)out.push({code:'expected_zero'});
 else if(dup&&(exp<lo||exp>hi))out.push({code:'expected_range',lo:show(lo),hi:show(hi)});
 return out;
}
