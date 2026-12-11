import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
const {CAT}=await import('../../lib/i18n/cat-batch59.ts'),{CATALOG,AREAS}=await import('../../lib/i18n/catalog.ts'),{LANGS,isContentLang}=await import('../../lib/i18n/languages.ts'),{getLocaleMessages}=await import('../../lib/i18n/locale-messages.ts'),{translate}=await import('../../lib/i18n/core.ts'),{missing}=await import('../b33/i18n-scan.mjs');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
eq(missing(CATALOG),[],'UI/server literal coverage');eq(AREAS.batch59,CAT);
const placeholders=s=>(s.match(/\{\w+\}/g)??[]).sort();
for(const {id} of LANGS){const messages=await getLocaleMessages(id),pack=isContentLang(id)?null:(await import('../../lib/i18n/batch59/'+id+'.ts')).MESSAGES;if(pack)eq(Object.keys(pack).sort(),Object.keys(CAT).sort(),id+' complete');for(const key of Object.keys(CAT)){const expected=id==='zh'?key:id==='en'?CAT[key][0]:id==='ja'?CAT[key][1]:pack[key];eq(translate(CATALOG,id,key,undefined,messages),expected,id+': '+key);eq(placeholders(expected),placeholders(key),id+' placeholders');}}
console.log(JSON.stringify({passed:true,checks,languages:LANGS.length,newMessages:Object.keys(CAT).length}));
