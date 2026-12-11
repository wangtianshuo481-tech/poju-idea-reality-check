import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
const {CAT}=await import('../../lib/i18n/cat-batch34.ts');
const {CATALOG,AREAS}=await import('../../lib/i18n/catalog.ts');
const {LANGS,isContentLang}=await import('../../lib/i18n/languages.ts');
const {getLocaleMessages}=await import('../../lib/i18n/locale-messages.ts');
const {translate}=await import('../../lib/i18n/core.ts');
const {missing}=await import('../b33/i18n-scan.mjs');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
eq(missing(CATALOG),[],'full UI/server coverage');eq(AREAS.batch34,CAT);
for(const {id} of LANGS){const messages=await getLocaleMessages(id),pack=isContentLang(id)?null:(await import('../../lib/i18n/batch34/'+id+'.ts')).MESSAGES;if(pack)eq(Object.keys(pack).sort(),Object.keys(CAT).sort(),id+' full coverage');
 for(const key of Object.keys(CAT)){const expected=id==='zh'?key:id==='en'?CAT[key][0]:id==='ja'?CAT[key][1]:pack[key];eq(translate(CATALOG,id,key,undefined,messages),expected,id+': '+key);}}
console.log(JSON.stringify({passed:true,checks,languages:LANGS.length,newMessages:Object.keys(CAT).length}));
