// Institutional gates (2026-11-15, after B-T06): a legal status or eligibility rule a route depends on — for example the
// residence status 「経営・管理」 a graduate needs to run a company in Japan. In B-T06 the product never checked one: no
// claim named the rule, the few visa claims were searched last and cut by the search limit, and official rules often
// sit in PDFs or deep in long pages. This file is pure: which hosts are official, whether a date is really written on the
// page, which rule version is the latest official one, which sources describe an earlier version, and which passages of
// a long page to read. No I/O.

/** Government hosts whose pages count as the official text of a rule. */
const OFFICIAL=/(^|\.)(go\.jp|lg\.jp|gov|gov\.[a-z]{2}|gc\.ca|gouv\.fr|europa\.eu|admin\.ch|bund\.de)$/i;
export function isOfficial(url:string|null|undefined){if(!url)return false;try{return OFFICIAL.test(new URL(url).hostname);}catch{return false;}}

const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const KANJI:Record<string,number>={'〇':0,'零':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
/** Kanji numerals before 年/月/日 as digits (令和七年十月十六日 → 令和7年10月16日), up to 99. */
function kanjiDates(t:string){
 return t.replace(/([〇零一二三四五六七八九十]{1,4})(?=[年月日])/g,s=>{
  if(!s.includes('十'))return [...s].map(ch=>String(KANJI[ch]??'')).join('');
  const [a,b]=s.split('十');return String((a?KANJI[a]??0:1)*10+(b?KANJI[b]??0:0));});
}
const plain=(text:string)=>kanjiDates(text.normalize('NFKC')).replace(/\s+/g,'').toLowerCase();
const esc=(s:string)=>s.replace(/[.*+?^${}()|[\]\\/]/g,'\\$&');
/** Whether an ISO date (YYYY-MM-DD) is written on the page: Western, Chinese and Japanese forms (era dates, full-width
 *  and kanji numerals, R7.10.16). A match inside a longer number does not count (2025-10-01 is not on "2025/10/16"). */
export function dateOnPage(iso:string|null|undefined,text:string|null|undefined):boolean{
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(iso??'');if(!m||!text)return false;
 const y=+m[1],mo=+m[2],d=+m[3];if(mo<1||mo>12||d<1||d>31)return false;
 const t=plain(text);
 const forms=[`${m[1]}-${m[2]}-${m[3]}`,`${y}/${mo}/${d}`,`${y}/${m[2]}/${m[3]}`,`${y}.${mo}.${d}`,`${y}.${m[2]}.${m[3]}`,`${y}年${mo}月${d}日`,`${y}年${m[2]}月${m[3]}日`,`${MONTHS[mo-1]}${d},${y}`,`${d}${MONTHS[mo-1]}${y}`];
 const era=(name:string,letter:string,n:number)=>forms.push(`${name}${n===1?'元':n}年${mo}月${d}日`,`${name}${n}年${mo}月${d}日`,`${letter}${n}.${mo}.${d}`,`${letter}${n}.${m[2]}.${m[3]}`);
 if(iso!>='2019-05-01')era('令和','r',y-2018);
 if(iso!<'2019-05-01'&&y>=1989)era('平成','h',y-1988);
 return forms.some(f=>new RegExp(`(?<!\\d)${esc(f.toLowerCase())}(?!\\d)`).test(t));
}

/** A page date as YYYY-MM-DD: ISO, Y/M/D, D/M/Y (only when the day is over 12, so it cannot be a month), Chinese and
 *  Japanese forms (era dates included), "Month D, YYYY". Anything else is null rather than guessed. */
export function toIsoDate(s:string|null|undefined):string|null{
 if(!s)return null;const t=kanjiDates(s.normalize('NFKC').trim());let m:RegExpExecArray|null;
 const iso=(y:number,mo:number,d:number)=>mo>=1&&mo<=12&&d>=1&&d<=31?`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`:null;
 if((m=/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(t)))return iso(+m[1],+m[2],+m[3]);
 if((m=/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t)))return +m[1]>12?iso(+m[3],+m[2],+m[1]):null;
 if((m=/(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(t)))return iso(+m[1],+m[2],+m[3]);
 if((m=/令和(元|\d{1,2})年(\d{1,2})月(\d{1,2})日/.exec(t)))return iso(2018+(m[1]==='元'?1:+m[1]),+m[2],+m[3]);
 if((m=/平成(元|\d{1,2})年(\d{1,2})月(\d{1,2})日/.exec(t)))return iso(1988+(m[1]==='元'?1:+m[1]),+m[2],+m[3]);
 if((m=/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(t))){const mo=MONTHS.findIndex(x=>x.toLowerCase()===m![1].toLowerCase());if(mo>=0)return iso(+m[3],mo+1,+m[2]);}
 return null;
}

/** One source of a gate claim. otherTime: the reader judged that the page describes a period that no longer applies.
 *  excluded: left out for another reason (stale, wrong region or group). */
export type RuleSource={effectiveFrom:string|null;publishedAt:string|null;official:boolean;checked:boolean;stance:string;excluded:boolean;otherTime?:boolean};
/** The latest official version found: the latest effective date (not after today) written on any checked official page,
 *  whatever it says about the claim, and that page's stance. A claim backed only by older official pages is not current. */
export function latestOfficial(xs:RuleSource[],today:string):{from:string;stance:string}|null{
 let best:{from:string;stance:string}|null=null;
 // only a page that takes a side on the claim can be its version (a notice about another amendment has stance unknown)
 for(const x of xs){const d=toIsoDate(x.effectiveFrom);if(!x.official||!x.checked||x.excluded||!d||d>today||(x.stance!=='supports'&&x.stance!=='contradicts'))continue;
  if(!best||d>best.from)best={from:d,stance:x.stance};else if(d===best.from&&x.stance==='contradicts')best={from:d,stance:'contradicts'};}
 return best;
}
/** For each source, the date of the earlier version it describes, when a later official version is known: a page with
 *  its own earlier effective date; or a page dated before that version that disagrees with it or was judged to describe a
 *  past period. A page that only announced the current version ahead of time keeps counting. null: not set aside. */
export function supersededBy(xs:RuleSource[],today:string):{cur:string|null;dates:(string|null)[]}{
 const latest=latestOfficial(xs,today);const cur=latest?.from??null;
 return{cur,dates:xs.map(x=>{
  if(!latest||!x.checked||(x.excluded&&!x.otherTime))return null;
  const own=toIsoDate(x.effectiveFrom);if(own)return own<latest.from?own:null;
  const pub=toIsoDate(x.publishedAt);return pub&&pub<latest.from&&(x.otherTime||x.stance!==latest.stance)?pub:null;})};
}
export type GateCurrency='current'|'outdated'|'unconfirmed'|'none';
/** How far the rule itself is known: current when the latest official version found supports the claim and states
 *  since when it applies; outdated when that version says otherwise; unconfirmed when the rule was read only elsewhere
 *  or without such a date (an official guide from before a change looks like this); none when nothing was read.
 *  Whether the person meets the rule is a separate question that only they can answer. */
export function gateCurrency(xs:RuleSource[],today:string):{currency:GateCurrency;from:string|null;official:boolean}{
 const latest=latestOfficial(xs,today);
 if(latest)return{currency:latest.stance==='supports'?'current':latest.stance==='contradicts'?'outdated':'unconfirmed',from:latest.from,official:true};
 const live=xs.filter(x=>x.checked&&!x.excluded);
 return{currency:live.length?'unconfirmed':'none',from:null,official:live.some(x=>x.official&&x.stance==='supports')};
}

/** What a model reads of a long page: the head, the last lines (a page's date and publisher often sit at the end), and
 *  the passages around the claim's terms, up to `max` characters. Windows are taken by weight — terms that are rare on
 *  the page and numbers count more, so a word used all over the page cannot crowd out the one passage with the rule —
 *  and shown in page order. */
export function passagesFor(text:string,terms:string[],max=5000):string{
 if(text.length<=max)return text;
 const TAIL=Math.min(600,Math.floor(max/8)),body=text.length-TAIL;
 const head=text.slice(0,Math.min(1500,Math.floor(max/3))),tail=text.slice(body);let left=max-head.length-tail.length;
 const low=text.toLowerCase(),qs=[...new Set(terms.map(t=>t.trim().toLowerCase()).filter(t=>t.length>=2))];
 const hits=new Map(qs.map(q=>{const at:number[]=[];let i=low.indexOf(q,head.length);while(i>=0&&i<body&&at.length<200){at.push(i);i=low.indexOf(q,i+q.length);}return[q,at];}));
 // a term counts less the more often it appears (1/√hits), a number twice; and every rare term (at most 3 hits) gets its
 // best window before any second window of a common one, so a recurring heading cannot crowd out the rule
 const weight=(q:string)=>(/\d/.test(q)?2:1)/Math.sqrt(Math.max(1,hits.get(q)?.length??1));
 const wins:{a:number;b:number;score:number;q:string}[]=[];
 for(const [q,at] of hits)for(const i of at){const a=Math.max(head.length,i-300),b=Math.min(body,i+q.length+500);const w=low.slice(a,b);wins.push({a,b,q,score:qs.reduce((s,x)=>s+(w.includes(x)?weight(x):0),0)});}
 wins.sort((x,y)=>y.score-x.score||x.a-y.a);
 const rare=[...hits].filter(([,at])=>at.length>0&&at.length<=3).sort((x,y)=>x[1].length-y[1].length).map(([q])=>wins.find(w=>w.q===q)!).filter(Boolean);
 const picked:{a:number;b:number}[]=[];
 for(const w of [...rare,...wins]){if(left<=50)break;
  // a window overlapping one already taken extends it (the rule can sit right after a passage taken for another term)
  const o=picked.find(p=>w.a<p.b&&p.a<w.b);
  if(o){const na=Math.min(o.a,w.a),nb=Math.max(o.b,w.b),extra=(o.a-na)+(nb-o.b);if(extra>0&&extra<=left){o.a=na;o.b=nb;left-=extra;}continue;}
  const b=Math.min(w.b,w.a+left);picked.push({a:w.a,b});left-=b-w.a;}
 picked.sort((x,y)=>x.a-y.a);const spans:{a:number;b:number}[]=[];
 for(const p of picked){const last=spans.at(-1);if(last&&p.a<=last.b)last.b=Math.max(last.b,p.b);else spans.push({...p});}
 return [head,...spans.map(p=>text.slice(p.a,p.b)),tail].join(PASSAGE_JOIN);
}
/** Joins the passages of a long page; an excerpt containing it spans two passages and is not a verbatim quote. */
export const PASSAGE_JOIN='\n[…]\n';
/** One name per rule for merging the same rule across routes: without words like 在留資格 / ビザ / visa and brackets
 *  (経営・管理ビザ and 在留資格「経営・管理」 are one rule), but with any qualifier kept (two 特定活動 programmes are two). */
export function ruleKey(rule:string){
 return rule.normalize('NFKC').replace(/在留資格|在留资格|ビザ|签证|visa|status of residence/gi,'').replace(/[\s「」『』()（）]/g,'').toLowerCase();
}
/** Search terms of a claim, for picking passages: the words of its query (not operators like site:), the rule's name,
 *  and the numbers in its text. */
export function termsOf(claim:{text:string;query:string;gate?:{rule:string}|null}):string[]{
 const q=claim.query.split(/\s+/).filter(w=>w&&!/^[a-z]+:/i.test(w)&&!/^(OR|AND)$/.test(w));
 const rule=(claim.gate?.rule??'').split(/[\s「」『』()（）・,，、]+/);
 const nums=claim.text.normalize('NFKC').match(/\d[\d,.]*\s*(万|億|千|million|yen|円|%)?/g)??[];
 return [...q,...rule,...nums.map(n=>n.trim())].filter(t=>t.length>=2);
}
