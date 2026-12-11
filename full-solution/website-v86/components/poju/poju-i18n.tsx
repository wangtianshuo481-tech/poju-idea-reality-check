'use client';
import {useSyncExternalStore} from 'react';
import {LANG_HEADER,contentLanguage,getLanguage,isLang,translate,translateText,type Catalog,type Lang,type LocaleMessages,type Vars} from '../../lib/i18n/core';
import {preferredInterfaceLanguage} from '../../lib/i18n/languages';
import {forgetLocaleMessages,getLocaleMessages} from '../../lib/i18n/locale-messages';

export {LANG_HEADER,type Lang};
const KEY='poju:lang-choice:v2';
const LEGACY_KEY='poju:lang';
const LOAD_TIMEOUT_MS=12_000;
type LanguageState={lang:Lang;ready:boolean;needsSelection:boolean;loadFailed:boolean};
type Bundle={catalog:Catalog|null;messages:LocaleMessages|null};
const neutral:LanguageState={lang:'zh',ready:false,needsSelection:false,loadFailed:false};
const empty:Bundle={catalog:null,messages:null};
let state=neutral,bundle=empty,booted=false,change=0;
let base:Promise<Catalog>|null=null;
const subs=new Set<()=>void>();
const subscribe=(f:()=>void)=>{subs.add(f);return()=>{subs.delete(f);};};
const stored=():Lang|null=>{try{const v=localStorage.getItem(KEY);if(isLang(v))return v;const legacy=localStorage.getItem(LEGACY_KEY);return isLang(legacy)?legacy:null;}catch{return null;}};
const cache=new Map<string,string>();
async function load(lang:Lang):Promise<Bundle|null>{
 if(lang==='zh')return empty;
 const catalogLoad=base??=import('../../lib/i18n/catalog').then(module=>module.CATALOG);
 let timer:ReturnType<typeof setTimeout>|undefined;
 const timeout=new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),LOAD_TIMEOUT_MS);});
 try{
  const pending=Promise.all([catalogLoad,getLocaleMessages(lang)]).then(([catalog,messages])=>({catalog,messages}));
  const loaded=await Promise.race([pending,timeout]);
  if(loaded)return loaded;
 }catch{
  // Keep the current UI and let the language chooser retry a failed download.
 }finally{clearTimeout(timer);}
 if(base===catalogLoad)base=null;
 forgetLocaleMessages(lang);
 return null;
}
function publish(next:LanguageState){
 state=next;cache.clear();
 const language=next.ready?getLanguage(next.lang):null;
 try{
  document.documentElement.lang=language?.html??'und';
  document.documentElement.dir=language?.dir??'ltr';
 }catch{}
 subs.forEach(f=>f());
}
const apply=(lang:Lang,next:Bundle)=>{bundle=next;publish({lang,ready:true,needsSelection:false,loadFailed:false});};
/** Open without an onboarding chooser. Saved preference wins, then a supported browser language.
 * Automatic defaults are not explicit choices; a missing bundle falls back without blocking the workspace. */
export async function bootLang(){
 if(booted||state.ready)return;booted=true;
 let preferences:readonly string[]=[];try{if(typeof navigator!=='undefined')preferences=navigator.languages?.length?navigator.languages:[navigator.language];}catch{}
 const want=stored()??preferredInterfaceLanguage(preferences);
 const ticket=++change;
 const loaded=await load(want);
 if(ticket!==change)return;
 if(loaded)apply(want,loaded);else{bundle=empty;publish({...neutral,ready:true,loadFailed:true});}
}
/** Switch and remember an explicit choice after its catalog has loaded. */
export async function setLang(next:Lang){
 if(!isLang(next))return false;
 const ticket=++change;
 const loaded=await load(next);
 if(ticket!==change)return false;
 if(!loaded){if(!state.ready){bundle=empty;publish({...neutral,ready:true,loadFailed:true});}return false;}
 try{localStorage.setItem(KEY,next);localStorage.setItem(LEGACY_KEY,contentLanguage(next));}catch{}
 apply(next,loaded);return true;
}
/** The initial server render stays neutral, including for a stored choice restored after hydration. */
export function useLang(){return useSyncExternalStore(subscribe,()=>state,()=>neutral);}
export const currentLang=()=>state.lang;
/** Marks Chinese text in page code that is not shown as UI (a value compared with stored data, a pattern for Chinese
 *  input): the i18n check skips it. */
export const keep=(s:string)=>s;

/** UI text written in the code (Chinese source) in the current language. `{name}` takes vars; see lib/i18n/core. */
export function t(src:string,vars?:Vars){return translate(bundle.catalog,state.lang,src,vars,bundle.messages);}
/** Text that arrives already written in Chinese (server messages, stored status lines): translated when the catalog
 *  knows it, otherwise shown as it is (the owner's own words and AI text are never touched). */
export function tx(text:string){
 const {lang}=state;
 if(lang==='zh'||!text)return text;
 const hit=cache.get(text);if(hit!==undefined)return hit;
 const out=translateText(bundle.catalog,lang,text,0,bundle.messages);
 if(cache.size>4000)cache.clear();cache.set(text,out);return out;
}
export const locale=()=>getLanguage(state.lang).locale;
/** A date (and time when asked) in the current language's usual form. */
export function fmtDate(at:string|number|Date|undefined|null,withTime=false){
 if(at==null||at==='')return '';const d=new Date(at);if(Number.isNaN(d.getTime()))return '';
 return new Intl.DateTimeFormat(locale(),withTime?{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}:{year:'numeric',month:'short',day:'numeric'}).format(d);
}
/** A count in the current language's usual form. */
export const fmtNum=(n:number,opts?:Intl.NumberFormatOptions)=>new Intl.NumberFormat(locale(),opts).format(n);
