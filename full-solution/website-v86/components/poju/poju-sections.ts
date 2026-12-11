// Read-only views over a draft's text: its "## n. 标题" sections, what changed between two revisions, and the
// owner's time commitments. Pure functions; nothing here calls the server or the model.
// The Chinese here is read from or rebuilt into the owner's own words, not interface text (keep() marks it for the
// i18n check; no imports, so node tests can load this file directly).
const keep=(s:string)=>s;

export type Section={index:number;title:string;body:string;bodyStart:number;bodyEnd:number};

/** Sections by numbered headings; a draft without headings is one untitled section. Offsets point at the trimmed body. */
export function parseSections(content:string):Section[]{
 const heads=[...content.matchAll(/^## (\d+)\. (.+)$/gm)];
 if(!heads.length){const s=content.length-content.trimStart().length;return[{index:0,title:'',body:content.trim(),bodyStart:s,bodyEnd:s+content.trim().length}];}
 return heads.map((h,i)=>{const from=h.index!+h[0].length,to=i+1<heads.length?heads[i+1].index!:content.length,raw=content.slice(from,to),lead=raw.length-raw.trimStart().length,body=raw.trim();return{index:i,title:h[2].trim(),body,bodyStart:from+lead,bodyEnd:from+lead+body.length};});
}

export type SectionChange={index:number;title:string;before:string|null;beforeTitle:string|null;changed:boolean};
/** Per current section: did it change since `before`? Matched by position when the count is the same, else by title. */
export function diffSections(before:string,after:string):SectionChange[]{
 const a=parseSections(before),b=parseSections(after),same=a.length===b.length;
 return b.map((s,i)=>{const o=same?a[i]:a.find(x=>x.title===s.title);return{index:i,title:s.title,before:o?.body??null,beforeTitle:o?.title??null,changed:!o||o.body!==s.body||o.title!==s.title};});
}

/** Weekly total the owner stated most recently, e.g. "每周只有5小时", "about 12 hours a week", "週に10時間". */
const WEEKLY=[/每周[^。，,；;\n\d]{0,6}?(\d+(?:\.\d+)?)\s*(?:个)?小时/g,
 /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\s*(?:a|per|each|every|\/)\s*week/gi,/\b(?:a|per|each|every)\s+week\b[^.;\n\d]{0,20}?(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/gi,
 /(?:毎週|週に?|1週間に?)[^。、，\n\d]{0,6}?(\d+(?:\.\d+)?)\s*時間/g];
export function statedWeeklyHours(text:string){let last:{at:number;hours:number}|null=null;for(const re of WEEKLY)for(const m of text.matchAll(re))if(!last||m.index>=last.at)last={at:m.index,hours:Number(m[1])};return last?last.hours:null;}

export type Fixed={phrase:string;key:string;hours:number};
/** Commitments the owner called fixed: "周末固定2小时", "每天固定1小时"… key is the words before the number. */
export function fixedCommitments(texts:string[]):Fixed[]{
 // phrase is the owner's words without a leading connective, plus what the time is for: "周末固定2小时做访谈".
 const out:Fixed[]=[];for(const t of texts)for(const m of t.matchAll(/([一-龥]{0,6}(?:固定|必须)[一-龥]{0,3}?)(\d+(?:\.\d+)?)\s*(?:个)?小时((?:做|用于|用来|来|给|写|读|练)[一-龥]{0,6})?/g)){const key=m[1].replace(/^(其中|另外|并且|而且|我|每周)/,'');if(!out.some(x=>x.key===key))out.push({phrase:key+m[2]+keep('小时')+(m[3]??''),key,hours:Number(m[2])});}
 return out;
}
/** Commitments the draft does not mention at all, e.g. a weekly plan with no "周末…2小时". Judged by the words before 固定/必须. */
export function missingCommitments(fixed:Fixed[],content:string){
 return fixed.filter(f=>{if(content.includes(f.key))return false;const base=f.key.replace(/固定|必须/g,'');if(!base)return false;
  const k=base.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return!new RegExp(k+'[^。\\n]{0,12}?\\d+(?:\\.\\d+)?\\s*(?:个)?小时').test(content);});
}
/** Does the draft carry a weekly plan (hours, or a schedule by weekday)? */
export function hasSchedule(content:string){return/小时|时间安排|每周安排|周[一二三四五六日末]/.test(content)||/\bhours?\b|\bschedule\b|\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b|\bweekends?\b|時間|スケジュール|[月火水木金土日]曜/i.test(content);}
/** Where the draft states one of those commitments with a different number (e.g. scaled down with the total). */
export function changedCommitments(fixed:Fixed[],content:string){
 const out:{fixed:Fixed;found:string;hours:number}[]=[];
 for(const f of fixed){const k=f.key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');for(const m of content.matchAll(new RegExp(k+'\\s*(?:留|做|用)?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:个)?小时','g'))){const h=Number(m[1]);if(h!==f.hours){out.push({fixed:f,found:m[0],hours:h});break;}}}
 return out;
}
