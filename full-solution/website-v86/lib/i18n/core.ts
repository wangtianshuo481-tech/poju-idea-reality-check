import {getLanguage,type Lang} from './languages';
export {LANGS,CONTENT_LANGS,contentLanguage,getLanguage,isLang,isContentLang,type Lang,type ContentLang,type ExtendedLang} from './languages';
/** Request header that carries the page's language to the server (error messages, AI output language). */
export const LANG_HEADER='x-poju-lang';

/** [English, Japanese] for one Chinese source text. */
export type Entry=readonly [en:string,ja:string];
export type Catalog=Readonly<Record<string,Entry>>;
export type LocaleMessages=Readonly<Record<string,string>>;
export type Vars=Readonly<Record<string,string|number|null|undefined>>;

/** `{name}` takes a value; `{n:one|other}` picks a form by n (1 → one), for English plurals. Unknown names stay as written. */
export function fill(text:string,vars?:Vars){
 if(!vars)return text;
 return text.replace(/\{(\w+)(?::([^{}|]*)\|([^{}]*))?\}/g,(whole,name:string,one?:string,other?:string)=>{
  if(!(name in vars)||vars[name]==null)return whole;
  return one!==undefined?(Number(vars[name])===1?one:other!):String(vars[name]);
 });
}
const translated=(cat:Catalog|null,lang:Lang,key:string,messages?:LocaleMessages|null)=>{
 if(lang==='zh')return undefined;
 const message=messages&&Object.hasOwn(messages,key)?messages[key]:undefined;
 if(message)return message;
 const entry=cat&&Object.hasOwn(cat,key)?cat[key]:undefined;
 return entry?.[lang==='ja'?1:0];
};

/** UI text written in the code: the catalog's English or Japanese for `src`, else `src` itself. */
export function translate(cat:Catalog|null,lang:Lang,src:string,vars?:Vars,messages?:LocaleMessages|null){
 return fill(translated(cat,lang,src,messages)??src,vars);
}

const HAN=/[㐀-鿿]/;
type Template={re:RegExp;names:string[];key:string;fixed:number};
const templateCache=new WeakMap<Catalog,Template[]>();
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
/** The Chinese a key keeps once its `{…}` parts are taken out. */
export const fixedText=(key:string)=>key.replace(/\{\w+(?::[^{}]*)?\}/g,'');
/** Counts — `{n}`, `{count}`, `{num}` and any `{x:one|other}` — only match a number, so a key like `{n} 分钟` cannot
 *  swallow the owner's own sentence ("今天只剩 10 分钟"). */
const NUMBER='(-?\\d[\\d,，.]*)',isCount=(name:string,plural:boolean)=>plural||name==='n'||name==='count'||name==='num';
/** Catalog keys with `{name}` parts, as patterns that match the finished Chinese text. Longer fixed text first. A key
 *  with no Chinese of its own outside the `{…}` parts is never a pattern (it would match anything). */
function templates(cat:Catalog){
 let list=templateCache.get(cat);
 if(!list){
  list=Object.keys(cat).filter(k=>/\{\w+(?::[^{}]*)?\}/.test(k)&&HAN.test(fixedText(k))).map(key=>{
   const names:string[]=[];
   const body=key.split(/(\{\w+(?::[^{}]*)?\})/).map(part=>{const m=part.match(/^\{(\w+)(:[^{}]*)?\}$/);if(m){names.push(m[1]);return isCount(m[1],!!m[2])?NUMBER:'([\\s\\S]+?)';}return escape(part);}).join('');
   return {re:new RegExp('^'+body+'$'),names,key,fixed:(fixedText(key).match(/[㐀-鿿]/g)??[]).length};
  }).sort((a,b)=>fixedText(b.key).length-fixedText(a.key).length);
  templateCache.set(cat,list);
 }
 return list;
}

/** A value put into an English sentence that the Chinese code had wrapped in Chinese punctuation: a list of 「names」
 *  becomes "names", and a value with no Chinese of its own ("Quit and study：Tuition") gets English punctuation. */
function englishValue(v:string){
 if(/^(?:「[^「」]*」[、，,]?\s*)+$/.test(v))return v.match(/「[^「」]*」/g)!.map(x=>'"'+x.slice(1,-1)+'"').join(', ');
 if(HAN.test(v))return v;
 return v.replace(/\s*：\s*/g,': ').replace(/\s*[，、]\s*/g,', ').replace(/\s*（\s*/g,' (').replace(/\s*）/g,')').replace(/「([^「」]*)」/g,'"$1"');
}

/** Text made somewhere else in Chinese (a server message, a stored status line, a computed label): the catalog's
 *  translation when the whole text, or a `{name}` pattern of it, is known; the values inside are translated too when
 *  they are known. Anything else (the owner's own words, AI text) comes back unchanged. */
export function translateText(cat:Catalog|null,lang:Lang,text:string,depth=0,messages?:LocaleMessages|null):string{
 if(lang==='zh'||!cat||typeof text!=='string'||!text||!HAN.test(text))return text;
 const e=translated(cat,lang,text,messages);if(e)return e;
 const trimmed=text.trim();const inline=trimmed!==text?translated(cat,lang,trimmed,messages):undefined;
 if(inline)return text.replace(trimmed,()=>inline);
 if(depth>2)return text;
 for(const t of templates(cat)){
  // a value inside a message is often the owner's words: only a pattern with plenty of its own text may rewrite it
  if(depth>0&&t.fixed<6)continue;
  const m=text.match(t.re);if(!m)continue;
  const vars:Record<string,string>={};t.names.forEach((n,i)=>{const v=translateText(cat,lang,m[i+1],depth+1,messages);vars[n]=lang==='en'?englishValue(v):v;});
  return fill(translated(cat,lang,t.key,messages)??t.key,vars);
 }
 return text;
}

/** Marker words the Chinese task instructions tell the model to write literally into text for the person. A model
 *  copies such a literal even when told to write in another language (seen with 【待确认：……】 on 2026-11-11), so on
 *  English and Japanese pages the instruction itself carries the page language's marker. Only system instructions are
 *  changed, never the owner's words. Longer forms first. */
export const AI_TEXT_MARKERS:readonly (readonly [zh:string,en:string,ja:string])[]=[
 ['【待确认：……】','[To confirm: …]','【要確認：…】'],
 ['“待确认（原为某值）”','“to confirm (was: …)”','「要確認（元は…）」'],
 ['“待确认”','“to confirm”','「要確認」'],
 ['写成待确认','写成“to confirm”','写成「要確認」'],
];
export function localizeMarkers(text:string,lang:Exclude<Lang,'zh'>){
 if(lang==='en'||lang==='ja'){
  let out=text;for(const [zh,en,ja] of AI_TEXT_MARKERS)out=out.split(zh).join(lang==='en'?en:ja);return out;
 }
 const marker=getLanguage(lang).confirm;
 return text.replaceAll('【待确认：……】',`[${marker}: …]`).replaceAll('“待确认”',`“${marker}”`).replaceAll('写成待确认',`写成“${marker}”`);
}

/** Added to every model request when the page is in English or Japanese. The task instructions stay in Chinese. */
export const AI_LANGUAGE_RULE:Record<'en'|'ja',string>={
 en:'Output language: the person is using the English interface. Write every piece of text meant for the person in natural, plain English, even though the instructions above are written in Chinese and even when their materials are in another language. Three exceptions: (1) anything the instructions say to quote, cite or copy from the person\'s own words or materials is copied exactly, in its original language; (2) ids, codes, enum values and field names stay exactly as specified, while labels or markers the instructions ask you to write into the text for the person (such as 【待确认：…】 or 待确认) are written in English, e.g. [To confirm: …]; (3) text that revises, replaces or continues an existing draft or document keeps that draft\'s language unless the person asks for a translation. Length limits written in Chinese characters (字) mean roughly the same amount of content in English, not the same number of letters.',
 ja:'Output language: the person is using the Japanese interface. Write every piece of text meant for the person in natural Japanese (です・ます調 for sentences), even though the instructions above are written in Chinese and even when their materials are in another language. Three exceptions: (1) anything the instructions say to quote, cite or copy from the person\'s own words or materials is copied exactly, in its original language; (2) ids, codes, enum values and field names stay exactly as specified, while labels or markers the instructions ask you to write into the text for the person (such as 【待确认：…】 or 待确认) are written in Japanese, e.g. 【要確認：…】; (3) text that revises, replaces or continues an existing draft or document keeps that draft\'s language unless the person asks for a translation. Length limits written in Chinese characters (字) mean roughly the same amount of content in Japanese.',
};

export function outputLanguageRule(lang:Exclude<Lang,'zh'>){
 if(lang==='en'||lang==='ja')return AI_LANGUAGE_RULE[lang];
 const {id,english,confirm}=getLanguage(lang);
 return `Output language: write all user-facing prose in natural ${english} (${id}). Preserve exact quotations, source names, user-provided text, JSON keys and enum values. When revising existing user text, keep that text's language unless the user requests translation. Use [${confirm}: …] for output markers that flag unconfirmed statements. The system directions may be written in Chinese; follow the specified output language for summaries, questions and guidance.`;
}
