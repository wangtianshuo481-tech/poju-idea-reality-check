// Deterministic table format check (2026-11-15, 教学 Skill 制作 with a real lesson: Data Carpentry, "Data Organization
// in Spreadsheets for Ecologists", CC-BY 4.0). The author states the columns a tidy result table has — name, kind,
// allowed values, ranges — and how missing values are written; a learner's pasted table is checked cell by cell against
// that, and every finding names the row and column in the learner's own sheet and says how to fix it (spec/02 §4:
// 「能用确定性校验判别时避免模型猜测」「展示可指向原稿的可改反馈」). Valid alternatives pass: a date may be one
// YYYY-MM-DD column or separate year / month / day columns (the lesson recommends either). No model. Pure: no I/O.
import {parseTable,rowColumn,type Table} from './table-check';

export const TABLE_COLUMN_KINDS=['text','code','integer','number','date'] as const;
export type TableColumnKind=typeof TABLE_COLUMN_KINDS[number];
export type TableColumn={name:string;kind:TableColumnKind;optional?:boolean;allowed?:string[];min?:number;max?:number;from?:string;to?:string};
export type FormatRule={columns:TableColumn[];missing:'empty'|'NA'};
export type FormatFinding={code:'no_table'|'unclosed_quote'|'missing_column'|'column_name'|'repeated_column'|'header_again'|'title_row'|'missing_marker'|'sentinel'|'unit'|'not_number'|'not_integer'|'out_of_range'|'date_format'|'date_range'|'multi_value'|'not_allowed'|'spaces'|'case'|'more';message:string;at?:string};

const MAX_PER_KIND=8;
/** Words people write for "no value" (the lesson's "Using problematic null values"). */
const NULL_WORDS=/^(na|n\/a|n\.a\.|null|none|nan|nil|missing|unknown|-|--|\?|\.|无|空|缺|未测|不详)$/i;
/** Numbers used to mean "not measured" (the lesson names -999 and 0; 0 can be a real value, so only the negatives). */
const SENTINELS=new Set(['-999','-9999','-99','-999.0','-9999.0']);
/** Text columns hold notes: only the usual missing-value codes count as markers there. */
const NULL_CODES=/^(na|n\/a|null|nan)$/i;
/** A cell value quoted back in a message, shortened (an unclosed quote can swallow the rest of the table). */
const cut=(s:string)=>s.length>40?s.slice(0,40)+'…':s;
const ISO=/^(\d{4})-(\d{2})-(\d{2})$/;
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9一-鿿]+/g,'');

/** A real calendar day written YYYY-MM-DD. */
export function isoDateOk(s:string){const m=ISO.exec(s);if(!m)return false;const y=+m[1],mo=+m[2],d=+m[3];if(mo<1||mo>12||d<1)return false;return d<=new Date(Date.UTC(y,mo,0)).getUTCDate();}
/** A plain number, or null. Thousands separators and a decimal point; nothing else. */
function numberOf(s:string):number|null{const x=s.replace(/(\d)[,，](?=\d{3}(?!\d))/g,'$1');if(!/^[-+]?(\d+(\.\d+)?|\.\d+)$/.test(x))return null;const n=Number(x);return Number.isFinite(n)?n:null;}
/** "10g", "12 kg", "37.5°C", "5%": a number followed by a unit. */
function unitOf(s:string):{n:string;unit:string}|null{const m=/^([-+]?\d+(?:\.\d+)?)\s*([a-zA-Zµ°%℃㎏㎎㎝㎜克斤米个只]+\.?)$/.exec(s.trim());return m?{n:m[1],unit:m[2]}:null;}
/** Two values in one cell: "M and F", "M/F", "3, 4", "雄、雌". */
function multiOf(s:string,allowed?:string[]):boolean{
 const parts=s.split(/\s*(?:,|，|、|;|；|\/|&|\band\b|\bor\b|和|与|及|\+)\s*/i).map(x=>x.trim()).filter(Boolean);
 if(parts.length<2)return false;
 if(allowed?.length)return parts.filter(p=>allowed.some(a=>a.toLowerCase()===p.toLowerCase())).length>=2||parts.every(p=>numberOf(p)!==null);
 return true;
}

/** Problems with the rule itself, before publishing: a rule nobody could pass, or one that cannot be read. */
export type FormatRuleProblem={code:'column_repeated'|'range'|'date'|'date_range'|'allowed_empty';column:string};
export function formatRuleProblems(r:FormatRule):FormatRuleProblem[]{
 const out:FormatRuleProblem[]=[];const seen=new Set<string>();
 for(const c of r.columns){const k=c.name.trim().toLowerCase();if(seen.has(k))out.push({code:'column_repeated',column:c.name});seen.add(k);
  if(c.min!==undefined&&c.max!==undefined&&c.min>c.max)out.push({code:'range',column:c.name});
  if([c.from,c.to].some(d=>d!==undefined&&!isoDateOk(d)))out.push({code:'date',column:c.name});
  else if(c.from&&c.to&&c.from>c.to)out.push({code:'date_range',column:c.name});
  if(c.allowed&&!c.allowed.some(a=>a.trim()))out.push({code:'allowed_empty',column:c.name});}
 return out;
}

/** The date of a row given as separate year / month / day columns (the lesson's other recommended form). */
function splitDateColumns(t:Table,name:string){
 const find=(part:string)=>t.columns.find(c=>[part,`${name}_${part}`,`${name}${part}`].map(norm).includes(norm(c)))??null;
 const y=find('year'),m=find('month'),d=find('day');return y&&m&&d?{y,m,d}:null;
}

export function formatTable(o:{result:string}&FormatRule):{ok:boolean;findings:FormatFinding[]}{
 const t=parseTable(o.result,{keepSpaces:true});
 if(!t)return{ok:false,findings:[{code:'no_table',message:'没有读到表格：第一行要是列名，下面每行一条记录。'}]};
 // a semicolon-separated export reads as one column
 if(t.columns.length===1&&t.columns[0].includes(';'))return{ok:false,findings:[{code:'no_table',message:'这张表好像是用分号分隔的：请用逗号或制表符分隔，或者直接从表格软件里复制整张表再粘贴。'}]};
 const hl=t.headerLine??1;
 const findings:FormatFinding[]=[];const count:Record<string,number>={};
 const push=(f:FormatFinding)=>{count[f.code]=(count[f.code]??0)+1;if(count[f.code]<=MAX_PER_KIND)findings.push(f);};
 if(t.unclosedQuote!==null)push({code:'unclosed_quote',message:`第 ${t.unclosedQuote} 行有一个引号没有闭合，后面的内容都被当成了同一格。`,at:`第 ${t.unclosedQuote} 行`});
 // columns: present (exactly, or nearly — then the name itself is the problem), not twice
 const header=new Map<string,string>();const dateSplit=new Map<string,{y:string;m:string;d:string}>();
 for(const c of o.columns){
  const exact=t.columns.find(h=>h.trim().toLowerCase()===c.name.trim().toLowerCase());
  if(exact){if(t.repeated.includes(exact))push({code:'repeated_column',message:`表格里有两列都叫「${exact}」，分不清用哪一列：一个变量只占一列。`,at:`第 ${hl} 行`});else header.set(c.name,exact);continue;}
  if(c.kind==='date'){const sp=splitDateColumns(t,c.name);if(sp){dateSplit.set(c.name,sp);continue;}}
  const near=t.columns.find(h=>{const n=norm(h);return!!n&&(n===norm(c.name)||(n.startsWith(norm(c.name))&&/[\s(（]/.test(h)));});
  if(near)push({code:'column_name',message:`第 ${hl} 行的列名「${near}」应该写成「${c.name}」：列名里不要有空格、括号和特殊符号，单位可以写进列名（例如 weight_g）。`,at:`第 ${hl} 行 · 「${near}」列`});
  else if(!c.optional)push({code:'missing_column',message:c.kind==='date'?`表格里缺少列「${c.name}」：日期写成一列（YYYY-MM-DD），或者分成 year、month、day 三列。`:`表格里缺少列「${c.name}」：每个变量单独一列。`,at:`第 ${hl} 行`});
 }
 const rowCol=rowColumn(t,[...header.values()]);
 const where=(line:number,col:string,cells:Record<string,string>)=>{const rid=rowCol?(cells[rowCol]??'').trim():'';return rid?`第 ${line} 行（表中行号 ${rid}） · 「${col}」列`:`第 ${line} 行 · 「${col}」列`;};
 const markWord=o.missing==='NA'?'NA':'空白';
 const headerKey=t.columns.map(c=>c.trim().toLowerCase()).join('\u0001');
 for(const r of t.rows){
  const vals=t.columns.map(c=>(r.cells[c]??'').trim());
  // another table's header or title inside this one (the lesson's "Multiple tables")
  if(vals.map(v=>v.toLowerCase()).join('\u0001')===headerKey){push({code:'header_again',message:`第 ${r.line} 行又是一行列名：两张表接在了一起。删掉这一行，整张表只有第 1 行是列名；两张表的差别（例如年份）放进单独的一列。`,at:`第 ${r.line} 行`});continue;}
  const filled=vals.filter(Boolean);
  if(t.columns.length>=3&&filled.length===1&&vals[0]===filled[0]&&/[^\d.\-\s]/.test(filled[0])){push({code:'title_row',message:`第 ${r.line} 行只有「${cut(filled[0])}」一格：看起来是另一段数据的标题。一张表只放一种数据，把它变成一列（例如年份列）或删掉这一行。`,at:`第 ${r.line} 行`});continue;}
  for(const c of o.columns){
   const col=header.get(c.name);
   if(!col){const sp=dateSplit.get(c.name);if(!sp)continue;
    const y=(r.cells[sp.y]??'').trim(),m=(r.cells[sp.m]??'').trim(),d=(r.cells[sp.d]??'').trim();
    if(!y&&!m&&!d)continue;
    const iso=`${y.padStart(4,'0')}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`;
    if(!/^\d{4}$/.test(y)||!/^\d{1,2}$/.test(m)||!/^\d{1,2}$/.test(d)||!isoDateOk(iso)){push({code:'date_format',message:`第 ${r.line} 行的 ${sp.y}/${sp.m}/${sp.d} 是「${cut(y)||'?'}/${cut(m)||'?'}/${cut(d)||'?'}」，拼不成一个日期：年写四位数，月、日各填一个数字。`,at:where(r.line,sp.y,r.cells)});continue;}
    if((c.from&&iso<c.from)||(c.to&&iso>c.to))push({code:'date_range',message:`第 ${r.line} 行的日期是 ${iso}，不在 ${c.from??'…'} 到 ${c.to??'…'} 之间：没写年份的日期，表格软件常会自动补成录入那一年。回到原始记录核对年份。`,at:where(r.line,sp.y,r.cells)});
    continue;}
   const raw=r.cells[col]??'',v=raw.trim();
   if(!v){if(o.missing==='NA')push({code:'missing_marker',message:`第 ${r.line} 行「${col}」是空的：这张表约定缺失值写 NA。空着分不清是没测还是漏填。`,at:where(r.line,col,r.cells)});continue;}
   if(c.kind==='code'&&c.allowed?.some(a=>a.toLowerCase()===v.toLowerCase())&&!(o.missing==='NA'&&v==='NA')){if(c.allowed.includes(v)&&raw===v)continue;}
   else if(c.kind==='text'?NULL_CODES.test(v):NULL_WORDS.test(v)){if(o.missing==='NA'&&v==='NA')continue;
    push({code:'missing_marker',message:o.missing==='NA'?`第 ${r.line} 行「${col}」写成了「${cut(v)}」：这张表约定缺失值统一写 NA，整张表要用同一种写法。`:`第 ${r.line} 行「${col}」写成了「${cut(v)}」：这张表约定缺失值留空，整张表要用同一种写法。`,at:where(r.line,col,r.cells)});continue;}
   if(c.kind==='integer'||c.kind==='number'){
    if(SENTINELS.has(v)&&!(c.min!==undefined&&Number(v)>=c.min)){push({code:'sentinel',message:`第 ${r.line} 行「${col}」是 ${v}：用 ${v} 表示没测到，会被当成真实数值算进平均值。改成${markWord}。`,at:where(r.line,col,r.cells)});continue;}
    const n=numberOf(v);
    if(n===null){const u=unitOf(v);
     if(/^-?\d+,\d{1,2}$/.test(v))push({code:'not_number',message:`第 ${r.line} 行「${col}」写成了「${cut(v)}」：小数点要用英文句点，写成 ${v.replace(',','.')}。`,at:where(r.line,col,r.cells)});
     else if(u)push({code:'unit',message:`第 ${r.line} 行「${col}」写成了「${cut(v)}」，单元格里带了单位「${u.unit}」：单位写进列名，这一格只留数字 ${u.n}。`,at:where(r.line,col,r.cells)});
     else if(multiOf(v))push({code:'multi_value',message:`第 ${r.line} 行「${col}」写成了「${cut(v)}」，一格里放了不止一个值：每格只放一个数，多出来的观测另起一行。`,at:where(r.line,col,r.cells)});
     else push({code:'not_number',message:`第 ${r.line} 行「${col}」是「${cut(v)}」，不是一个数字：备注和说明放到单独的一列，这一格只留数值。`,at:where(r.line,col,r.cells)});
     continue;}
    if(c.kind==='integer'&&!Number.isInteger(n)){push({code:'not_integer',message:`第 ${r.line} 行「${col}」是 ${v}，这一列应该是整数。`,at:where(r.line,col,r.cells)});continue;}
    if((c.min!==undefined&&n<c.min)||(c.max!==undefined&&n>c.max))push({code:'out_of_range',message:`第 ${r.line} 行「${col}」是 ${v}，不在 ${c.min??'…'} 到 ${c.max??'…'} 之间：核对是不是录错了或换了单位。`,at:where(r.line,col,r.cells)});
    continue;}
   if(c.kind==='date'){
    if(!isoDateOk(v)){push({code:'date_format',message:/\d{4}/.test(v)?`第 ${r.line} 行「${col}」写成了「${cut(v)}」：日期按 年-月-日（YYYY-MM-DD，例如 2014-03-07）写，也可以分成 year、month、day 三列。`:`第 ${r.line} 行「${col}」写成了「${cut(v)}」：这一格没有年份，回到原始记录补上；日期按 年-月-日（YYYY-MM-DD，例如 2014-03-07）写。`,at:where(r.line,col,r.cells)});continue;}
    if((c.from&&v<c.from)||(c.to&&v>c.to))push({code:'date_range',message:`第 ${r.line} 行「${col}」是 ${v}，不在 ${c.from??'…'} 到 ${c.to??'…'} 之间：没写年份的日期，表格软件常会自动补成录入那一年。回到原始记录核对年份。`,at:where(r.line,col,r.cells)});
    continue;}
   if(c.kind==='code'){
    if(raw!==v)push({code:'spaces',message:`第 ${r.line} 行「${col}」是「${cut(raw)}」，前后多了空格：排序和筛选时会被当成另一种取值。删掉空格。`,at:where(r.line,col,r.cells)});
    if(!c.allowed?.length){if(multiOf(v))push({code:'multi_value',message:`第 ${r.line} 行「${col}」写成了「${cut(v)}」，一格里放了不止一项：每格只放一个值。`,at:where(r.line,col,r.cells)});continue;}
    if(c.allowed.includes(v))continue;
    const ci=c.allowed.find(a=>a.toLowerCase()===v.toLowerCase());
    if(ci){push({code:'case',message:`第 ${r.line} 行「${col}」是「${cut(v)}」，和约定的「${ci}」大小写不同：统一写成「${ci}」，否则会被当成两种取值。`,at:where(r.line,col,r.cells)});continue;}
    if(multiOf(v,c.allowed)){push({code:'multi_value',message:`第 ${r.line} 行「${col}」写成了「${cut(v)}」，一格里放了不止一项：每格只放一个值，每个观测单独一行。`,at:where(r.line,col,r.cells)});continue;}
    push({code:'not_allowed',message:`第 ${r.line} 行「${col}」是「${cut(v)}」，不在约定的取值里（${c.allowed.join('、')}）：改成其中一个；确实不知道就按缺失值写。`,at:where(r.line,col,r.cells)});
   }
  }
 }
 const MORE:Partial<Record<FormatFinding['code'],string>>={missing_marker:'缺失值写法',sentinel:'用数字代替缺失值',unit:'单元格里带单位',not_number:'不是数字',not_integer:'不是整数',out_of_range:'超出范围',date_format:'日期写法',date_range:'日期超出范围',multi_value:'一格放了不止一项',not_allowed:'不在约定取值里',spaces:'前后多了空格',case:'大小写不一致',header_again:'重复的列名行',title_row:'标题行'};
 for(const [code,n] of Object.entries(count)){const what=MORE[code as FormatFinding['code']];if(n>MAX_PER_KIND&&what)findings.push({code:'more',message:`还有 ${n-MAX_PER_KIND} 处「${what}」的问题没有一一列出，改完上面这些再提交一次会看到。`});}
 return{ok:!findings.length,findings};
}
