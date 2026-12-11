// Italian and Spanish No is a valid native translation, not an English fallback. All other equality checks remain.
// Every new skill-release label is available through the real selected-locale loader, including error/export text.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
const {CAT}=await import('../../lib/i18n/cat-skill-release.ts');
const {CATALOG}=await import('../../lib/i18n/catalog.ts');
const {LANGS}=await import('../../lib/i18n/languages.ts');
const {getLocaleMessages}=await import('../../lib/i18n/locale-messages.ts');
const {fill,translate,translateText}=await import('../../lib/i18n/core.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const placeholders=text=>[...new Set([...text.matchAll(/\{(\w+)(?::[^{}]*)?\}/g)].map(m=>m[1]))].sort();
const keys=Object.keys(CAT).sort(),ownerText='作者自写材料：保留我在原文里的实际论证。';
for(const language of LANGS){
 const {id}=language;const messages=await getLocaleMessages(id);
 const direct=['zh','en','ja'].includes(id)?null:(await import('../../lib/i18n/skill-release/'+id+'.ts')).MESSAGES;
 if(direct)eq(Object.keys(direct).sort(),keys,id+': exact translation coverage');
 for(const key of keys){
  const expected=id==='zh'?key:id==='en'?CAT[key][0]:id==='ja'?CAT[key][1]:direct[key];
  ok(typeof expected==='string'&&expected.trim(),id+': nonempty '+key);
  eq(placeholders(expected),placeholders(key),id+': placeholders '+key);
  const vars=Object.fromEntries(placeholders(key).map((name,i)=>[name,String(i+1)]));
  eq(translate(CATALOG,id,key,vars,messages),fill(expected,vars),id+': actual selected-locale rendering '+key);
  if(direct&&!['it:否','es:否'].includes(id+':'+key))ok(expected!==CAT[key][0],id+': not silent English fallback '+key);
 }
 eq(translateText(CATALOG,id,ownerText,0,messages),ownerText,id+': authored source is not rewritten as interface text');
}
eq(LANGS.find(lang=>lang.id==='ar').dir,'rtl','Arabic keeps the existing right-to-left direction');
console.log(JSON.stringify({passed:true,checks,languages:LANGS.length,newKeys:keys.length,realProviderCalls:0,networkRequests:0,browserAutomation:false}));
