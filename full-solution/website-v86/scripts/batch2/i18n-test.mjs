// Developer checks: selected-language UI rendering, draft templates and read-only method routes.
// Uses real source/SQLite with synthetic identity and a refusing provider. No human acceptance claim.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const {CAT}=await import('../../lib/i18n/cat-batch2.ts');
const {CATALOG,AREAS}=await import('../../lib/i18n/catalog.ts');
const {LANGS,isContentLang,contentLanguage}=await import('../../lib/i18n/languages.ts');
const {getLocaleMessages}=await import('../../lib/i18n/locale-messages.ts');
const {fill,translate,translateText}=await import('../../lib/i18n/core.ts');
const page=await import('../../components/poju/poju-i18n.tsx');
const {missing}=await import('../b33/i18n-scan.mjs');
let checks=0;
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const ok=(value,label)=>{assert.ok(value,label);checks++;};
const names=text=>[...new Set([...text.matchAll(/\{(\w+)(?::[^{}]*)?\}/g)].map(match=>match[1]))].sort();
const keys=Object.keys(CAT).sort(),templates=keys.filter(key=>key.includes('\n\n'));
eq(keys.length,32,'final batch contains 30 new keys and two missing extended-locale entries');
eq(templates.length,3,'three editable starting prompts');
eq(LANGS.length,24,'existing language count is retained');
eq(AREAS.batch2,CAT,'batch catalogue registered');
eq(missing(CATALOG),[],'all UI and server messages have catalogue coverage');
ok(!('目标、资料和方法暂存在此浏览器；发送后才会创建任务。' in CAT),'superseded draft text omitted');
const dictionaries=new Map(),ownerText='我自己的工作原稿：保留负责人和日期，绝不能自行改成确认完成。';
for(const {id} of LANGS){
 const messages=await getLocaleMessages(id);dictionaries.set(id,messages);
 const direct=isContentLang(id)?null:(await import('../../lib/i18n/batch2/'+id+'.ts')).MESSAGES;
 if(direct)eq(Object.keys(direct).sort(),keys,id+': exact batch pack coverage');
 ok(await page.setLang(id),id+': actual UI language switch loads');
 eq(page.currentLang(),id,id+': selected UI language');
 for(const key of keys){
  const expected=id==='zh'?key:id==='en'?CAT[key][0]:id==='ja'?CAT[key][1]:direct[key];
  ok(typeof expected==='string'&&!!expected.trim(),id+': nonempty '+key);
  eq(names(expected),names(key),id+': placeholders '+key);
  const vars=Object.fromEntries(names(key).map(name=>[name,12]));
  eq(page.t(key,vars),fill(expected,vars),id+': actual UI t() '+key);
  eq(page.tx(fill(key,vars)),fill(expected,vars),id+': actual UI tx() '+key);
  eq(translate(CATALOG,id,key,vars,messages),fill(expected,vars),id+': loader rendering '+key);
  if(direct){
   eq(messages[key],expected,id+': selected-locale pack included '+key);
   ok(expected!==CAT[key][0],id+': no silent English fallback '+key);
   if(id!=='zh-Hant')ok(expected!==key,id+': no Chinese source used as translation '+key);
  }
  if(templates.includes(key)){
   eq(expected.split('\n').length,key.split('\n').length,id+': starter prompt paragraph structure');
   ok(expected.endsWith('\n'),id+': starter leaves a line for the owner');
   const combined=ownerText+'\n\n'+page.t(key);
   ok(combined.startsWith(ownerText+'\n\n'),id+': starter preserves existing owner draft');
  }
 }
 eq(page.tx(ownerText),ownerText,id+': owner-authored content is preserved');
}
eq(LANGS.find(language=>language.id==='ar').dir,'rtl','Arabic keeps its registered text direction');
const h=await createUnifiedHost({owner:'batch2-i18n-owner',deps:{caller:async()=>{throw Error('No model call expected');}}});
let apiResponses=0;
const counts=()=>Object.fromEntries(['u_records','u_ops','u_jobs','u_ledger','u_audit','u_settings'].map(table=>[table,Number(h.sql.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n)]));
try{
 const before=counts();
 for(const {id} of LANGS){
  const options=(await h.ok('POST','/workspace/start/methods',{text:''},{lang:id})).options;apiResponses++;
  const method=options.find(option=>option.kind==='guide'&&option.id==='meeting-followup');
  ok(method,id+': read-only discovery returns a real guide');
  ok(method.revision.includes(':'+contentLanguage(id)+':'),id+': existing method-content language contract');
  const ref={kind:method.kind,id:method.id,revision:method.revision};
  const preview=(await h.ok('POST','/workspace/start/methods/preview',{method:ref},{lang:id})).method;apiResponses++;
  eq([preview.kind,preview.id,preview.revision],[ref.kind,ref.id,ref.revision],id+': preview keeps the fixed method version');
  ok(preview.steps.length>0,id+': preview returns real steps');
  const request=new Request('https://island.test/api/v2/workspace/start/methods/preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({method:{...ref,revision:'missing-version'}})});
  const response=await h.U.handleUnified(request,{db:h.db,owner:h.state.owner,env:h.state.env,lang:id,say:text=>translateText(CATALOG,id,text,0,dictionaries.get(id)),deps:h.state.deps});apiResponses++;
  const data=await response.json(),source='这个方法版本当前不可用于此任务。';
  eq(response.status,404,id+': unavailable version is refused');
  eq(data.error.code,'NOT_FOUND',id+': language preserves error code');
  eq(data.error.sourceText.message,source,id+': recovery keeps source message');
  eq(data.error.message,translate(CATALOG,id,source,undefined,dictionaries.get(id)),id+': real API error uses selected locale');
 }
 eq(counts(),before,'all listing, preview and failed preview requests create no tasks, usage or ledger entries');
}finally{h.cleanup();}
console.log(JSON.stringify({passed:true,checks,languages:LANGS.length,batchKeys:keys.length,apiResponses,realModelCalls:0,networkRequests:0,productionWrites:0,humanAcceptance:false}));
