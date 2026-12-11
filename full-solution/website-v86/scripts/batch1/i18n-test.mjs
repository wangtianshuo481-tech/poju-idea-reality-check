// Batch 1 interface and recovery text through the real 24-language loader and API error formatter.
// Isolated SQLite; no network, model calls or production writes.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const {CAT}=await import('../../lib/i18n/cat-batch1.ts');
const {CATALOG,AREAS}=await import('../../lib/i18n/catalog.ts');
const {LANGS,isContentLang}=await import('../../lib/i18n/languages.ts');
const {getLocaleMessages}=await import('../../lib/i18n/locale-messages.ts');
const {fill,translate,translateText}=await import('../../lib/i18n/core.ts');
const {missing}=await import('../b33/i18n-scan.mjs');
let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const names=text=>[...new Set([...text.matchAll(/\{(\w+)(?::[^{}]*)?\}/g)].map(m=>m[1]))].sort();
const keys=Object.keys(CAT).sort();
eq(LANGS.length,24,'existing language count');
eq(keys.length,102,'frozen batch includes interface, helper, export, recovery and historical edit status keys');
eq(AREAS.batch1,CAT,'registered catalogue area');
for(const key of keys){eq(CATALOG[key],CAT[key],'merged catalogue includes '+key);}
const ui=['components/products/workspace-start.tsx','components/products/workspace-task-actions.tsx','components/unified/u-task-materials.tsx','components/unified/u-task-methods.tsx','components/unified/u-guide.tsx','components/unified/u-self-reminder-recovery.ts','components/unified/u-usage-center.tsx','components/unified/u-shelf-write.ts','components/unified/u-service-recovery.tsx','components/unified/u-shell.tsx','components/unified/u-student-chat.tsx'];
const server=['lib/server/unified/task-materials.ts','lib/server/unified/student-admissions.ts','lib/server/unified/student-workspace.ts','lib/server/unified/account.ts','lib/server/unified/selves.ts'];
eq(missing(CATALOG,ui,server),[],'all shown text in the changed surfaces has a catalogue entry');
const ownerText='本人原稿测试：这段话由我写下，不能当成界面标签翻译。';
const dictionaries=new Map();
for(const {id} of LANGS){
 const messages=await getLocaleMessages(id);dictionaries.set(id,messages);
 const direct=isContentLang(id)?null:(await import('../../lib/i18n/batch1/'+id+'.ts')).MESSAGES;
 if(direct)eq(Object.keys(direct).sort(),keys,id+': exact batch key coverage');
 for(const key of keys){
  const expected=id==='zh'?key:id==='en'?CAT[key][0]:id==='ja'?CAT[key][1]:direct[key];
  ok(typeof expected==='string'&&!!expected.trim(),id+': nonempty '+key);
  eq(names(expected),names(key),id+': placeholder names '+key);
  const vars=Object.fromEntries(names(key).map(name=>[name,name==='n'?2:name==='time'?'20:00':name==='tz'?'Asia/Tokyo':'2026-11-21 20:00']));
  eq(translate(CATALOG,id,key,vars,messages),fill(expected,vars),id+': selected-locale rendering '+key);
  eq(translateText(CATALOG,id,fill(key,vars),0,messages),fill(expected,vars),id+': finished server/template text '+key);
  if(direct){
   eq(messages[key],direct[key],id+': loader includes batch pack '+key);
   ok(expected!==CAT[key][0],id+': no silent English fallback '+key);
   if(id!=='zh-Hant')ok(expected!==key,id+': no untranslated Chinese '+key);
  }
 }
 eq(translateText(CATALOG,id,ownerText,0,messages),ownerText,id+': owner-authored text preserved');
}
eq(LANGS.find(lang=>lang.id==='ar').dir,'rtl','Arabic retains existing text direction');
const h=await createUnifiedHost({owner:'batch1-i18n-owner',deps:{caller:async()=>{throw Error('No model call expected');}}});
let apiResponses=0;
try{
 const uploaded=(await h.ok('POST','/materials/upload-url',{filename:'unconfirmed.txt',size:1,license:'unknown'},{idem:'batch1-i18n-material'})).material;
 const material=(await h.ok('GET','/materials/'+uploaded.id)).material;
 const self=(await h.ok('POST','/selves',{name:'I18n reminder fixture',role:'writing',purpose:'Isolated translation fixture',materialIds:[]},{idem:'batch1-i18n-self'})).self;
 const raw=async(lang,method,path,body)=>{
  const messages=dictionaries.get(lang),request=new Request('https://island.test/api/v2'+path,{method,headers:{'content-type':'application/json','idempotency-key':crypto.randomUUID()},body:JSON.stringify(body)});
  const response=await h.U.handleUnified(request,{db:h.db,owner:h.state.owner,env:h.state.env,lang,say:text=>translateText(CATALOG,lang,text,0,messages),deps:h.state.deps});
  apiResponses++;return{status:response.status,body:await response.json()};
 };
 const cases=[
  ['POST','/workspace/start',{text:'Check an unavailable material',materials:[{id:material.id,version:material.version}]},'这份资料的使用权尚不确定，不能交给 AI 处理。'],
  ['PUT','/selves/'+self.id+'/reminder',{time:'20:00',timezone:'Mars/Base',version:null,reminderId:null},'不认识这个时区：请用 IANA 时区名，例如 Asia/Tokyo。'],
 ];
 for(const {id} of LANGS)for(const [method,path,body,key] of cases){
  const r=await raw(id,method,path,body);
  eq(r.status,400,id+': real API rejects invalid request');
  eq(r.body.error.code,'VALIDATION_FAILED',id+': language preserves code');
  eq(r.body.error.sourceText.message,key,id+': source error preserved for recovery');
  eq(r.body.error.message,translate(CATALOG,id,key,undefined,dictionaries.get(id)),id+': real API error uses selected locale');
 }
 eq(h.sql.prepare("SELECT COUNT(*) n FROM u_ledger WHERE owner=?").get(h.state.owner).n,0,'validation makes no model ledger entry');
}finally{h.cleanup();}
console.log(JSON.stringify({passed:true,checks,languages:LANGS.length,batchKeys:keys.length,apiResponses,realModelCalls:0,networkRequests:0,productionWrites:0}));
