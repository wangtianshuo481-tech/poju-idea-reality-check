// 主线 (2026-11-17): what the program itself can settle about official facts, with no model. Pure: no I/O.
// 1. factLines / checkFacts — the student's 「引用的校方事实」 box: each line is a fact with the official words quoted in
//    「…」 and where they come from. Each quoted piece is looked up word for word (width, spacing and case ignored) in the
//    task's materials: found in which material, paragraph and sentence, or not found. A line without a quote is said to
//    be unchecked, not judged.
// 2. targetTerms / evidenceFor — a document added for a 待核 item: the paragraph that speaks to the item (its keywords),
//    and whether the document is for the task's year, degree and admission category. The item may turn 已核对 only when
//    the paragraph is there and all three are found; a different year written, or one of them missing or not yet decided
//    by the student, keeps it 待核 and says which.
import {pinpoint,type Pin} from './pinpoint';

const norm=(s:string)=>String(s??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const cut=(s:string,n:number)=>s.length>n?s.slice(0,n-1)+'…':s;

// ——— 1. quoted official facts ———
export type FactLine={line:number;text:string;quotes:string[];source:string|null};
export function factLines(text:string):FactLine[]{
 const out:FactLine[]=[];
 String(text??'').replace(/\r\n?/g,'\n').split('\n').forEach((raw,i)=>{const l=raw.trim();if(!l||/^[-|:\s]+$/.test(l))return;
  const quotes=[...l.matchAll(/[「『“"]([^」』”"]{2,400})[」』”"]/g)].map(m=>m[1].trim()).filter(q=>norm(q).length>=4);
  const url=l.match(/https?:\/\/[^\s)|）」』]+/)?.[0]??null;
  const named=l.match(/(?:出处|出典|来源|source)\s*[:：]\s*(.+)$/i)?.[1]?.trim()??null;
  out.push({line:i+1,text:cut(l,300),quotes,source:url??named});});
 return out;
}
export type Doc={id:string;title:string;url?:string|null;text:string};
export type FactResult={line:number;text:string;quote:string|null;note:'found'|'not_found'|'no_quote';doc:{id:string;title:string;url:string|null}|null;pin:Pin|null};
export function checkFacts(text:string,docs:Doc[]):FactResult[]{
 const out:FactResult[]=[];
 for(const l of factLines(text)){
  if(!l.quotes.length){out.push({line:l.line,text:l.text,quote:null,note:'no_quote',doc:null,pin:null});continue;}
  // the source the line names (its link or the material's title) first, then any material of the task
  const src=l.source?norm(l.source):'';
  const named=docs.filter(d=>!!src&&((!!d.url&&src.includes(norm(d.url)))||(norm(d.title).length>=4&&src.includes(norm(d.title)))));
  const order=[...named,...docs.filter(d=>!named.includes(d))];
  for(const q of l.quotes){
   const d=order.find(x=>norm(x.text).includes(norm(q)));
   out.push(d?{line:l.line,text:l.text,quote:cut(q,200),note:'found',doc:{id:d.id,title:d.title,url:d.url??null},pin:pinpoint(d.text,q)}
    :{line:l.line,text:l.text,quote:cut(q,200),note:'not_found',doc:null,pin:null});}
 }
 return out;
}

/** 2026-11-17 (review): which of a student's materials can stand as an official original — not a library card (our
 *  summary of it), not a teacher's file, not the student's own draft, and not something the student wrote themself
 *  (their own text, unless it was imported from a link). Gives the reason it cannot, or null. */
export type MaterialLike={refKey?:string|null;origin?:string|null;license?:string|null;source?:{type?:string;url?:string|null;finalUrl?:string|null}|null};
export function notOriginal(m:MaterialLike,id:string,draftId:string|null|undefined):'card'|'teach'|'draft'|'own'|null{
 if(m.refKey)return'card';if(m.origin==='teach')return'teach';if(draftId&&id===draftId)return'draft';
 if(m.license==='own_work'&&!(m.source&&(m.source.type==='url'||m.source.url||m.source.finalUrl)))return'own';return null;
}
/** The fields of a 日本升学 task's first step (the application target), in each language. */
export const TARGET_FIELDS:Record<'zh'|'ja'|'en',string[]>={zh:['入学年月','学位','研究方向','选拔类别'],ja:['入学時期','課程','研究テーマ','選抜区分'],en:['Entry term','Degree','Research direction','Admission category']};
/** The target a version of that step says, or null when the fields are not the target's. */
export function targetFrom(fields:Record<string,string>):{targetYear:string;degree:string;direction:string;category:string}|null{
 for(const l of ['zh','ja','en'] as const){const f=TARGET_FIELDS[l];if(!f.every(k=>k in fields))continue;
  return{targetYear:String(fields[f[0]]??'').trim(),degree:String(fields[f[1]]??'').trim(),direction:String(fields[f[2]]??'').trim(),category:String(fields[f[3]]??'').trim()};}
 return null;
}
export const sameTarget=(a:{targetYear:string;degree:string;category:string},b:{targetYear:string;degree:string;category:string})=>norm(a.targetYear)===norm(b.targetYear)&&norm(a.degree)===norm(b.degree)&&norm(a.category)===norm(b.category);

// ——— 2. a document for a 待核 item ———
export type CheckKey='admission'|'accept'|'topic';
export const CHECK_KEYS:CheckKey[]=['admission','accept','topic'];
/** What each item is about, and the words a paragraph about it uses (Japanese first: the documents are Japanese). The
 *  first three name the item itself: a paragraph counts as being about the item only when it holds one of them. */
export const CHECK_DEF:Record<CheckKey,{label:Record<'zh'|'ja'|'en',string>;words:string[];byTarget:boolean}>={
 admission:{label:{zh:'招生时间和选拔类别（出愿期间、募集要项）',ja:'募集時期と選抜区分（出願期間・募集要項）',en:'Admission dates and category (application period, guidelines)'},
  words:['出願期間','出願期限','出願受付','募集要項','学生募集','入学試験','試験日','選抜','募集人員','application period','application guidelines','admission'],byTarget:true},
 accept:{label:{zh:'老师是否接收学生、出愿前要不要先联系',ja:'教員の受け入れ・出願前の事前連絡',en:'Whether the supervisor takes students; contact before applying'},
  words:['指導教員','指導予定教員','事前','受験許可','内諾','受入','受け入れ','受入れ','prospective supervisor','consult'],byTarget:true},
 topic:{label:{zh:'具体研究主题',ja:'具体的な研究テーマ',en:'Research topics'},
  words:['研究テーマ','研究内容','研究概要','研究分野','研究紹介','research'],byTarget:false},
};
/** The application target of a task; for research topics, who the lab is (its names and its official site). */
export type Target={targetYear:string;degree:string;category:string;lab?:{names:string[];urls:string[]}|null;faculty?:{name:string;profileUrl:string}|null};
/** 2026-11-17 (review): what can stand for the target in a document — an entry year written as such (年度, …月入学, 令和),
 *  with the month when the target has one; a 課程; a whole category name. Loose words (a bare year in a phone number,
 *  「修士の学位」 under 出願資格, 一般 in 一般教養) do not count. */
export function targetTerms(t:Target){
 const tn=norm(t.targetYear);const ad=Number(tn.match(/(20\d\d)/)?.[1]??NaN),rw=Number(tn.match(/令和(\d{1,2})/)?.[1]??NaN);
 const year=Number.isFinite(ad)?ad:Number.isFinite(rw)?rw+2018:null;
 // The option form saves English intakes as YYYY-MM. This is a student target
 // spelling only; source evidence still needs an explicit official entry term.
 const iso=tn.match(/^(20\d\d)-(0[1-9]|1[0-2])$/);
 const mm=Number(iso?.[2]??tn.replace(/20\d\d|令和\d{1,2}/,'').match(/(\d{1,2})月/)?.[1]??NaN);const month=Number.isFinite(mm)&&mm>=1&&mm<=12?mm:null;
 const n=year!==null?year-2018:null;
 const yearTerms=year===null?[]:[...(month?[`${year}年${month}月入学`,`令和${n}年${month}月入学`,`${year}年度${month}月入学`,`令和${n}年度${month}月入学`]:[]),
  // an April (or unmonthed) entry is the academic year itself; an autumn entry is named as such
  ...(!month||month<=4?[`${year}年度`,`令和${n}年度`]:[]),...(month&&month>=9?[`${year}年度秋`,`${year}年秋`,`令和${n}年度秋`]:[])];
 const d=norm(t.degree);
 const degree=/博士(?:[課课]程)?[後后]期|後期課程|doctor|ph[.\s]*d|^d$|^博士(?:課程|课程)?$/.test(d)?['博士後期課程','博士課程後期','後期課程','博士課程','doctoralprogram','doctoralcourse']
  :/修士|硕士|博士前期|前期|master/.test(d)?['修士課程','博士前期課程','博士課程前期','前期課程',"master'sprogram",'master’sprogram','mastercourse','master’scourse']
  // Only the explicit non-degree option is an alias: bare Chinese 研究生 can
  // mean a master's/doctoral student and must not infer a non-degree course.
  :/^(?:研究生\((?:非学位|非學位)\)|researchstudent\(non-degree\))$/.test(d)?['研究生','non-degreeresearchstudent','nondegreeresearchstudent']
  :/^(?:专业学位|專業學位|専門職学位|professionaldegree)$/.test(d)?['専門職学位課程','専門職大学院','専門職課程','professionaldegreeprogram','professionaldegreeprogramme']:[];
 const c=norm(t.category);
 const category:string[]|null=!c||/不确定|不確定|未定|不明|unsure|unknown/.test(c)?null
  :/留学生|international|foreign|外国人/.test(c)?['外国人留学生特別選抜','外国人留学生入試','外国人留学生選抜','私費外国人留学生','留学生特別選抜','留学生入試','internationalstudent']
  :/社会人/.test(c)||/^working-?adult(?:(?:selection|admissions?))?$/.test(c)?['社会人特別選抜','社会人選抜','社会人入試']:/推薦|推荐|recommend/.test(c)?['推薦入試','推薦選抜','推薦入学']:/一般/.test(c)||c==='普通选拔'||/^general(?:selection|admissions?)?$/.test(c)?['一般選抜','一般入試','general selection','general admission','general admissions']:[t.category.trim()];
 return{year,month,yearTerms,degree,category};
}
const paragraphs=(t:string)=>{const s=String(t??'').replace(/\r\n?/g,'\n');return(/\n\s*\n/.test(s)?s.split(/\n\s*\n/):s.split('\n')).map(x=>x.trim()).filter(Boolean);};
/** Entry years a document names (西暦 or 令和, with 年度 or …月入学), where they are in the NFKC text. */
const ENTRY_RE=/(20\d\d)\s*年\s*(?:度|\d{1,2}\s*月\s*入学)|令和\s*(\d{1,2})\s*年\s*(?:度|\d{1,2}\s*月\s*入学)/g;
function entryYears(t:string){return[...String(t??'').normalize('NFKC').matchAll(ENTRY_RE)].map(m=>({year:m[1]?Number(m[1]):Number(m[2])+2018,at:m.index??0}));}
function yearsIn(t:string){return[...new Set(entryYears(t).map(x=>x.year))].sort();}
export type Match={key:'year'|'degree'|'category';need:string;found:string|null;note:string|null};
/** A term counts only in a sentence that does not rule it out (「※留学生は出願できません」, 「…については別途募集要項」,
 *  「実施しません」); a degree also not in a sentence about who may apply (「修士の学位を有する者」). */
const NEGATION=/できません|できない|不可|対象外|対象としない|除く|除きます|含まない|実施しません|実施しない|募集しません|募集しない|行いません|行わない|別途|別に定める|not eligible|cannot apply|not accepted|not offered/i;
const QUALIFY=/学位を有する|学位を取得|学位取得見込|修了した者|修了見込|卒業した者|卒業見込|在籍した者|在籍していた者/;
function sentencesOf(t:string){return String(t??'').normalize('NFKC').split(/(?<=[。！？!?])|\n|(?=※)/).map(x=>x.trim()).filter(Boolean);}
function findTerm(text:string,terms:string[],skip:RegExp|null=null):{found:string|null;excluded:string|null}{
 let excluded:string|null=null;
 for(const x of terms){const q=norm(x);for(const sn of sentencesOf(text)){if(!norm(sn).includes(q))continue;if(NEGATION.test(sn)||(skip&&skip.test(sn))){excluded??=x;continue;}return{found:x,excluded:null};}}
 return{found:null,excluded};
}
/** A year-only heading may stand for an unspecified intake, but it cannot mask a
 * different explicit month. Keep the existing annual fallback only when this
 * source stretch does not name a month for the selected entry year. */
function findTargetYear(text:string,tt:ReturnType<typeof targetTerms>){
 const entry=/(20\d\d)\s*年(?:\s*度)?\s*[（(]?\s*(\d{1,2})\s*月\s*入学|令和\s*(\d{1,2})\s*年(?:\s*度)?\s*[（(]?\s*(\d{1,2})\s*月\s*入学/g;
 const explicitMonth=tt.month!==null&&[...text.normalize('NFKC').matchAll(entry)].some(m=>
  (m[1]?Number(m[1]):Number(m[3])+2018)===tt.year&&Number(m[2]??m[4])>=1&&Number(m[2]??m[4])<=12);
 return findTerm(text,explicitMonth?tt.yearTerms.filter(term=>term.endsWith('月入学')):tt.yearTerms).found;
}
const paraOf=(paras:string[],piece:string)=>{const q=norm(piece).slice(0,12);const i=paras.findIndex(p=>norm(p).includes(q));return i>=0?i+1:null;};
function sameLabPage(candidate:string,known:string){
 try{
  const a=new URL(candidate),b=new URL(known);
  if(a.origin!==b.origin)return false;
  const path=b.pathname.replace(/\/+$/,'');
  return a.pathname.replace(/\/+$/,'')===path&&a.search===b.search ||
   !!path&&!b.search&&a.pathname.startsWith(path+'/');
 }catch{return false;}
}
/** The words of a lab's name that identify it (「ナノフォトニクス領域｜藤田研究室」 → ナノフォトニクス, 藤田). */
export function labTokens(names:string[]){return[...new Set(names.flatMap(n=>String(n??'').normalize('NFKC').replace(/（[^）]*）|\([^)]*\)/g,' ').split(/[｜|・/\s,、]+/))
 .map(x=>x.replace(/(研究室|研究グループ|研究分野|領域|講座|ラボ|lab\.?|laboratory|group)$/i,'').trim()).filter(x=>x.length>=2))];}
export type Evidence={status:'checked'|'pending';para:number|null;excerpt:string|null;matches:Match[];reasons:string[]};
export function evidenceFor(key:CheckKey,text:string,target:Target,docUrl:string|null=null):Evidence{
 const def=CHECK_DEF[key];const paras=paragraphs(text);const tt=targetTerms(target);const s=String(text??'').normalize('NFKC');
 const reasons:string[]=[];const matches:Match[]=[];
 const other=yearsIn(text).filter(y=>y!==tt.year);
 // a page listing several intakes names 出願期間 for one of them (大阪大学工学研究科「留学生入試情報」: 「博士後期 外国人留学生
 // 特別選抜 (2026年10月入学）【出願期間終了】」): the application period counts only where the entry year written just before
 // it is the student's, with their 課程 and category in the same stretch
 if(key==='admission'&&tt.year!==null&&other.length&&yearsIn(text).includes(tt.year)){
  const ys=entryYears(text);let hit:{from:number;at:number;d:string|null;c:string|null}|null=null,seen=false,first=-1;
  for(const k of def.words.slice(0,3)){const w=k.normalize('NFKC');let i=s.indexOf(w);
   while(i>=0&&!hit){seen=true;if(first<0)first=i;const before=ys.filter(y=>y.at<i&&i-y.at<=200).at(-1);
    if(before&&before.year===tt.year){const win=s.slice(before.at,i+w.length);const yf=findTargetYear(win,tt);const d=findTerm(win,tt.degree,QUALIFY).found;const c=tt.category?findTerm(win,tt.category).found:null;
     if(yf&&d&&(c||!tt.category))hit={from:before.at,at:i,d,c};}
    i=s.indexOf(w,i+1);}
   if(hit)break;}
  const at=hit?hit.at:first,excerpt=hit?cut(s.slice(hit.from,hit.at+80),260):first>=0?cut(s.slice(Math.max(0,first-100),first+60),260):null;
  matches.push({key:'year',need:target.targetYear,found:hit?String(tt.year):null,note:hit?null:'not_here'},{key:'degree',need:target.degree,found:hit?.d??null,note:null},{key:'category',need:target.category,found:hit?.c??null,note:tt.category?null:'no_target'});
  if(!seen)reasons.push('no_paragraph');else if(!hit)reasons.push('year_not_here');
  if(!tt.degree.length)reasons.push('degree_unset');if(!tt.category)reasons.push('category_unset');
  return{status:reasons.length?'pending':'checked',para:at>=0?paraOf(paras,s.slice(at,at+60)):null,excerpt,matches,reasons};
 }
 // a document for one intake (a 募集要項, a lab page): the paragraph holding one of the item's own words — among those, the
 // one about the student's intake — and the year, 課程 and category in the document's heading or near that paragraph
 const main=def.words.slice(0,3),more=def.words.slice(3);const has=(n:string,xs:string[])=>xs.some(x=>n.includes(norm(x)));
 let best=-1,score=0;paras.forEach((p,i)=>{const n=norm(p);if(!has(n,main))return;
  const sc=10+more.filter(x=>n.includes(norm(x))).length+(def.byTarget?(has(n,tt.yearTerms)?3:0)+(has(n,tt.degree)?1:0)+(tt.category&&has(n,tt.category)?1:0):0);if(sc>score){score=sc;best=i;}});
 const para=best>=0?best+1:null;
 const excerpt=best>=0?(()=>{const p=paras[best].normalize('NFKC');const w=main.find(x=>norm(p).includes(norm(x)))!;const at=Math.max(0,p.indexOf(w.normalize('NFKC'))-60);return cut(p.slice(at,at+260),260);})():null;
 if(para===null)reasons.push('no_paragraph');
 if(def.byTarget){
  // where the target may be read: the document's heading (its first lines) and the paragraph found with the three before it
  const scope=[paras.slice(0,3).join('\n').slice(0,600),best>=0?paras.slice(Math.max(0,best-3),best+1).join('\n'):''].join('\n');
  const yf=findTargetYear(scope,tt);
  matches.push({key:'year',need:target.targetYear,found:yf,note:tt.year===null?'no_target':!yf&&other.length?`other:${other.join('/')}`:null});
  if(tt.year===null)reasons.push('year_unset');else if(!yf)reasons.push(other.length&&!yearsIn(text).includes(tt.year)?'year_other':'year_missing');
  const df=findTerm(scope,tt.degree,QUALIFY).found;
  matches.push({key:'degree',need:target.degree,found:df,note:tt.degree.length?null:'no_target'});
  if(!tt.degree.length)reasons.push('degree_unset');else if(!df)reasons.push('degree_missing');
  const cr=tt.category?findTerm(scope,tt.category):{found:null,excluded:null};const cf=cr.found;
  matches.push({key:'category',need:target.category,found:cf,note:tt.category?(cr.excluded?`excluded:${cr.excluded}`:null):'no_target'});
  if(!tt.category)reasons.push('category_unset');else if(!cf)reasons.push(cr.excluded?'category_excluded':'category_missing');
 }else if(target.faculty){
  const {name,profileUrl}=target.faculty;
  const identified=docUrl&&sameLabPage(docUrl,profileUrl)||s.includes(profileUrl)&&best>=0&&norm(paras[best]).includes(norm(name));
  if(!identified)reasons.push('faculty_missing');
 }else{
  // research topics: the document must be the lab's own (its site, or its name in the text)
  const lab=target.lab;const toks=labTokens(lab?.names??[]);
  const byPage=!!docUrl&&!!lab?.urls.some(url=>sameLabPage(docUrl,url)),byName=toks.find(x=>norm(s).includes(norm(x)))??null;
  if(!lab||(!byPage&&!byName))reasons.push('lab_missing');
 }
 return{status:reasons.length?'pending':'checked',para,excerpt,matches,reasons};
}
/** One sentence per reason, for the student (and the export). */
export const REASON_TEXT:Record<string,Record<'zh'|'ja'|'en',string>>={
 faculty_missing:{zh:'请补上所选导师的校方档案，或明确指向这份档案的研究原件。',ja:'選んだ教員の大学公式プロフィール、またはそのプロフィールを明示する研究資料の原本を追加してください。',en:'Add the university’s profile for the selected faculty member, or a research document that explicitly identifies that profile.'},
 faculty_acceptance_manual:{zh:'导师接收情况仍需你按目标年度的正式要求及导师或校方答复核实。',ja:'教員の受け入れは、対象年度の正式な要件と教員または大学からの回答に基づいて確認してください。',en:'Confirm this faculty member’s acceptance separately using the requirements for your intake and a response from the supervisor or university.'},
 source_unconfirmed:{zh:'内容与申请对象相符，但还无法确认这是该校的官方来源。请从校方入口导入同一份资料。',ja:'内容は出願条件に一致しますが、対象大学の公式資料か確認できません。同じ資料を大学の公式ページから取り込んでください。',en:'The text matches the application target, but this university’s official source is unconfirmed. Import the same document from the university website.'},
 no_paragraph:{zh:'这份资料里没找到讲这一项的段落',ja:'この資料にこの項目について書かれた段落が見つからない',en:'no paragraph about this item was found in the document'},
 year_unset:{zh:'任务里还没写入学年份',ja:'タスクに入学年がまだない',en:'the task has no entry year yet'},
 year_missing:{zh:'资料里没找到目标年度',ja:'資料に対象年度が見つからない',en:'the target year is not in the document'},
 lab_missing:{zh:'这份资料看不出是这个研究室的（没有研究室的名字，也不是研究室的官方网站）',ja:'この資料がこの研究室のものだと確認できない（研究室名も公式サイトもない）',en:'the document cannot be tied to this lab (neither its name nor its official site)'},
 target_changed:{zh:'申请对象改过了：这份原件是按原来的对象核对的，要按新的对象重新核对',ja:'出願の条件が変わった。この原本は前の条件で確認したので、新しい条件で確認し直す',en:'the application target changed: this original was checked against the old one; check again for the new one'},
 year_not_here:{zh:'这份资料列了好几个年度，找到的招生段落不是目标年度的',ja:'資料に複数の年度があり、見つかった募集の段落は対象年度のものではない',en:'the document lists several years, and the admission paragraph found is not for the target year'},
 year_other:{zh:'资料写的是别的年度',ja:'資料は別の年度のもの',en:'the document is for another year'},
 degree_unset:{zh:'任务里还没写学位',ja:'タスクに課程がまだない',en:'the task has no degree yet'},
 degree_missing:{zh:'资料里没找到目标学位',ja:'資料に対象の課程が見つからない',en:'the target degree is not in the document'},
 category_unset:{zh:'选拔类别还没定（写了「不确定」或没写），不能据此确认',ja:'選抜区分が未定（「不確定」または空欄）なので確認済みにできない',en:'the admission category is not decided yet, so this cannot be confirmed'},
 category_excluded:{zh:'资料写明这个选拔类别不能用它出愿（例如「留学生は出願できません」）',ja:'資料にこの選抜区分では出願できないと書かれている（例：「留学生は出願できません」）',en:'the document says this category cannot apply under it (e.g. “留学生は出願できません”)'},
 category_missing:{zh:'资料里没找到目标选拔类别',ja:'資料に対象の選抜区分が見つからない',en:'the target admission category is not in the document'},
};
