// Discovery-only aliases. Original reference records, display names and hashes remain untouched.
// NIC-Japan supplies the Japanese/English institution names. Separately labelled CC0 Wikidata
// Chinese names are included only after both Japanese and English identity checks.
import universityData from './university-search-data.json' with {type:'json'};
import glyphData from './search-glyph-data.json' with {type:'json'};

type AliasSchool={code:string;ja:string;en?:string;labels?:Record<string,string>};
const schools=universityData.schools as AliasSchool[];
const jp=glyphData.jp as Record<string,string>,ts=glyphData.ts as Record<string,string>;
const foldCharacter=(character:string)=>ts[jp[character]??character]??jp[character]??character;

/** Search equivalence only: OpenCC Japanese/Chinese glyphs, width, Latin accents and kana. */
function foldAcademicGlyphs(value:string):string{
 return Array.from(value.normalize('NFKC'),foldCharacter).join('').normalize('NFD')
  .replace(/(\p{Script=Latin})\p{M}+/gu,'$1').normalize('NFC').toLowerCase()
  .replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60))
  .replace(/新泻/g,'新潟') // spelling search alias; original institution text is never rewritten
  .replace(/\s+/g,' ').trim();
}
export const foldAcademicSearch=(value:string)=>foldAcademicGlyphs(value).replace(/[\p{P}\s]+/gu,' ').trim();

// A few useful search spellings are explicitly alternatives, not official entity names.
// In particular 新泻 is a common Chinese input for official 新潟; 東京情報大学's official
// English name remains Tokyo University of Information Sciences in the pinned source.
const searchAlternatives:Record<string,string[]>={
 F115110105046:['新泻大学'],
 F113110102700:['東大'],
 F112310102538:['Tokyo Information University'],
};
const compact=(value:string)=>value.replace(/\s/g,'');
type Alias={text:string;code:string;abbreviation:boolean};
const aliases:Alias[]=[];
for(const school of schools){
 const values=[school.code,school.ja,school.en??'',...(Object.values(school.labels??{})),
  ...(school.en?[school.en.replace(/^the\s+/i,'')]:[]),
  // Word translations are search variants, never replacements for an official name.
  school.ja.replace(/情報/g,'信息'),school.ja.replace(/情報/g,'資訊'),
  ...(searchAlternatives[school.code]??[])];
 const seen=new Set<string>();
 for(const value of values){
  const text=compact(foldAcademicSearch(value));if(!text||seen.has(text))continue;seen.add(text);
  aliases.push({text,code:school.code,abbreviation:value==='東大'});
 }
}
aliases.sort((a,b)=>b.text.length-a.text.length||a.code.localeCompare(b.code));

export type UniversityQuery={schoolCodes:string[];remainder:string;matched:string|null};
/** Resolve one longest, bounded institution phrase; retain the rest as topic/person terms.
 * Ambiguous aliases retain all candidate codes. An explicit selected school must intersect them.
 * A short abbreviation is a whole token: 東大 never consumes the start of 東大阪大学.
 */
export function resolveUniversityQuery(input:string):UniversityQuery{
 const query=foldAcademicGlyphs(input.slice(0,100));
 const offsets:number[]=[];let joined='';
 for(let i=0;i<query.length;i++)if(!/[\p{P}\s]/u.test(query[i])){joined+=query[i];offsets.push(i);}
 let best:{start:number;end:number;text:string;codes:Set<string>}|undefined;
 for(const alias of aliases){
  if(best&&alias.text.length<best.text.length)break;
  const start=joined.indexOf(alias.text);if(start<0)continue;
  const from=offsets[start],to=offsets[start+alias.text.length-1]+1;
  const before=query[from-1]??'',after=query[to]??'';
  if(alias.abbreviation&&((before&&!/[\p{P}\s]/u.test(before))||(after&&!/[\p{P}\s]/u.test(after))))continue;
  if((/[a-z0-9]/.test(alias.text[0])&&/[a-z0-9]/.test(before))||
   (/[a-z0-9]/.test(alias.text.at(-1)??'')&&/[a-z0-9]/.test(after)))continue;
  if(!best)best={start:from,end:to,text:alias.text,codes:new Set([alias.code])};
  else if(from===best.start&&to===best.end&&alias.text===best.text)best.codes.add(alias.code);
 }
 if(!best)return {schoolCodes:[],remainder:input.slice(0,100).trim(),matched:null};
 return {schoolCodes:[...best.codes].sort(),remainder:(query.slice(0,best.start)+' '+query.slice(best.end)).trim(),matched:query.slice(best.start,best.end)};
}

/** Partial names supplement ordinary text search; they never force one institution or
 * override a selected school. Geographic text can therefore still match the prefecture.
 * Only a whole bounded word/name query is expanded, never LIKE wildcard/symbol syntax.
 */
export function partialUniversityCodes(input:string):string[]{
 const query=foldAcademicGlyphs(input.slice(0,100));
 if(!/^[\p{L}\p{N}\s.\-]+$/u.test(query))return [];
 const needle=compact(foldAcademicSearch(query));
 if(needle.length<(/\p{Script=Han}/u.test(needle)?2:3))return [];
 return [...new Set(aliases.filter(alias=>!alias.abbreviation&&alias.text.includes(needle)).map(alias=>alias.code))].sort();
}

// Stored search strings are intentionally not regenerated. A small set of equivalent query
// spellings lets SQLite match existing Japanese and Chinese text with bound LIKE parameters.
const traditional=new Map<string,string>(),japanese=new Map<string,string>();
for(const [character] of Object.entries(ts)){
 const key=foldCharacter(character);if(!traditional.has(key))traditional.set(key,character);
}
for(const [character] of Object.entries(jp))japanese.set(foldCharacter(character),character);
const spell=(text:string,table:Map<string,string>)=>Array.from(text,c=>table.get(c)??c).join('');
export function academicTermForms(value:string):string[]{
 const original=value.normalize('NFKC').toLowerCase().trim(),folded=foldAcademicGlyphs(value);
 const old=spell(folded,traditional),modern=Array.from(old,c=>japanese.get(foldCharacter(c))??c).join('');
 return [...new Set([original,folded,old,modern])].filter(Boolean).slice(0,4);
}

export const UNIVERSITY_SEARCH_COVERAGE=universityData.coverage;
