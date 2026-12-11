// Interface language selection, canonical coverage and per-locale translation loading.
//  1 the translation functions (values, English plurals, text that arrives already written in Chinese);
//  2 the catalog: every entry has English and Japanese with the same {names}; no Chinese left in English; no
//    simplified-only characters in Japanese; one translation per Chinese text across the area files;
//  3 coverage: every Chinese text in the page code is a catalog key or goes through t(), and every message the server
//    can send has an entry;
//  4 the API answers in the page's language (x-poju-lang) and stays Chinese without it;
//  5 the page side: the choice is remembered on the device and the catalog loads only for English/Japanese.
// Isolated database, synthetic provider, no network.
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve,dirname,extname} from 'node:path';
import {createRequire} from 'node:module';
import {root,loadCatalog,missing,scanUI,scanServer,UI_FILES,SERVER_FILES,keyShape} from './i18n-scan.mjs';
import {createIslandHost} from '../island-test-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const {core,AREAS,CATALOG}=await loadCatalog();
const HAN=/[㐀-鿿]/;
const outsideMarkers=s=>s.replace(/【[^】]*】/g,'');

// 1 functions
{
 const {fill,translate,translateText}=core;
 eq(fill('还有 {n} 条',{n:3}),'还有 3 条','value');
 eq(fill('{n} {n:path|paths}',{n:1}),'1 path','plural one');
 eq(fill('{n} {n:path|paths}',{n:4}),'4 paths','plural other');
 eq(fill('{x} 和 {y}',{x:'a'}),'a 和 {y}','unknown name stays');
 const cat={'接着做':['Continue','続きから'],'还有 {n} 条路线待更新':['{n} {n:path needs|paths need} updating','あと{n}件のルートを更新'],'状态：{state}':['Status: {state}','状態：{state}'],'进行中':['in progress','進行中']};
 eq(translate(cat,'zh','接着做'),'接着做','zh is the source');
 eq(translate(cat,'en','接着做'),'Continue','en');
 eq(translate(cat,'ja','接着做'),'続きから','ja');
 eq(translate(cat,'en','没有的键'),'没有的键','unknown key falls back to Chinese');
 eq(translate(cat,'en','还有 {n} 条路线待更新',{n:1}),'1 path needs updating','vars and plural');
 eq(translateText(cat,'en','还有 2 条路线待更新'),'2 paths need updating','finished Chinese text matched by pattern');
 eq(translateText(cat,'ja','还有 2 条路线待更新'),'あと2件のルートを更新','ja pattern');
 eq(translateText(cat,'en','状态：进行中'),'Status: in progress','value inside a pattern is translated too');
 eq(translateText(cat,'en','我自己写的一句话'),'我自己写的一句话','owner text is left alone');
 eq(translateText(cat,'en','Already English'),'Already English','non-Chinese text is left alone');
 eq(translateText(cat,'zh','接着做'),'接着做','zh untouched');
 // counts only match numbers; a bare placeholder is never a pattern; owner words inside a message are not rewritten
 const cat2={'{n} 分钟':['{n} min','{n}分'],'{n:条判断|条判断}':['findings','判断'],'按“{text}”修订':['Revised per "{text}"','「{text}」に沿って修正'],'进行中':['in progress','進行中']};
 eq(translateText(cat2,'en','10 分钟'),'10 min','a count matches a number');
 eq(translateText(cat2,'en','今天只剩 10 分钟'),'今天只剩 10 分钟','a count does not swallow a sentence');
 eq(translateText(cat2,'en','随便一句话'),'随便一句话','a key that is only a placeholder matches nothing');
 eq(translateText(cat2,'en','按“今天只剩 10 分钟”修订'),'Revised per "今天只剩 10 分钟"','the owner\'s words inside a message stay as written');
 eq(translateText(cat2,'en','按“进行中”修订'),'Revised per "in progress"','a known label inside a message is translated');
 // marker words the Chinese instructions ask for literally, in the page language
 eq(core.localizeMarkers('不确定的地方，就地标注【待确认：……】。',  'en'),'不确定的地方，就地标注[To confirm: …]。','en marker');
 eq(core.localizeMarkers('相关处写“待确认”并保留原值作参考（例如“待确认（原为某值）”）','ja'),'相关处写「要確認」并保留原值作参考（例如「要確認（元は…）」）','ja markers, longer form first');
 eq(core.localizeMarkers('标出待确认项','en'),'标出待确认项','plain wording that is not a literal marker is left to the language rule');
 // English sentences do not inherit the Chinese punctuation around values
 const cat3={'依赖还没确认的前提：{items}。':['Relies on assumptions not confirmed yet: {items}.','未確認の前提に依存しています：{items}。'],'第 {week} 周「{label}」之后':['after "{label}" in week {week}','第 {week} 週の「{label}」のあと']};
 eq(translateText(cat3,'en','依赖还没确认的前提：「Is there a slot?」、「Do they accept me?」。'),'Relies on assumptions not confirmed yet: "Is there a slot?", "Do they accept me?".','a list of 「names」 becomes "names"');
 eq(translateText(cat3,'en','第 11 周「Quit and study：Tuition」之后'),'after "Quit and study: Tuition" in week 11','English value gets English punctuation');
 eq(translateText(cat3,'ja','依赖还没确认的前提：「枠はある？」、「受け入れる？」。'),'未確認の前提に依存しています：「枠はある？」、「受け入れる？」。','Japanese keeps 「」');
 eq(translateText(cat3,'en','第 11 周「辞职读书：学费」之后'),'after "辞职读书：学费" in week 11','a Chinese value (the owner\'s words) is left as written');
}

// 2 catalog
{
 const names=s=>[...new Set([...s.matchAll(/\{(\w+)(?::[^{}]*)?\}/g)].map(m=>m[1]))].sort();
 const SIMPLIFIED=/[资发设这们说时么还问题进过认应让处东车见话读选项页标确务调网级线达运远边产专识关开门间长动现经对实记习范导规则档录归链传译语种类显节输并从为]/;
 const bad=[],seen=new Map(),conflicts=[];
 for(const [area,cat] of Object.entries(AREAS)){
  for(const [key,v] of Object.entries(cat)){
   if(!Array.isArray(v)||v.length!==2||v.some(x=>typeof x!=='string'||!x.trim())){bad.push(`${area}: ${key} → not [en, ja]`);continue;}
   const [en,ja]=v;
   if(!HAN.test(core.fixedText(key)))bad.push(`${area}: key without Chinese of its own: ${key}`);
   if(names(key).join()!==names(en).join()||names(key).join()!==names(ja).join())bad.push(`${area}: {names} differ: ${key} | ${en} | ${ja}`);
   if(HAN.test(outsideMarkers(en)))bad.push(`${area}: Chinese left in English: ${key} → ${en}`);
   if(SIMPLIFIED.test(outsideMarkers(ja)))bad.push(`${area}: simplified Chinese in Japanese: ${key} → ${ja}`);
   const prev=seen.get(key);if(prev&&(prev.v[0]!==en||prev.v[1]!==ja))conflicts.push(`${key}: ${prev.area} ${JSON.stringify(prev.v)} vs ${area} ${JSON.stringify(v)}`);else if(!prev)seen.set(key,{area,v});
  }
 }
 if(bad.length)console.error(bad.slice(0,40).join('\n'));
 eq(bad.length,0,`catalog entries are complete and consistent (${bad.length} problems)`);
 if(conflicts.length)console.error(conflicts.slice(0,40).join('\n'));
 eq(conflicts.length,0,`one translation per Chinese text across areas (${conflicts.length} conflicts)`);
}

// 3 coverage
const keys=Object.keys(CATALOG).length;
{
 const report=missing(CATALOG);
 for(const r of report)console.error(`# ${r.file}\n`+r.lack.slice(0,8).map(x=>`  ${x.line} ${x.why}: ${JSON.stringify(x.text).slice(0,90)}`).join('\n'));
 eq(report.reduce((n,r)=>n+r.lack.length,0),0,'nothing shown to the owner is left without a translation');
 ok(keys>2500,`catalog is not a stub (${keys} keys)`);
}

// 4 the API in the page's language
let sample='';
{
 const h=await createIslandHost({owner:'b33-i18n',caller:async()=>{throw Error('no model call expected');}});
 try{
  const ask=async(lang,owner)=>{const r=await h.http('GET','/world',undefined,{owner,headers:lang?{'x-poju-lang':lang}:{}});return {status:r.status,body:await r.json()};};
  const zh=await ask(undefined,''),en=await ask('en',''),ja=await ask('ja',''),fr=await ask('fr',''),junk=await ask('xx-ZZ','');
  eq([zh.status,en.status,ja.status],[401,401,401],'signed-out request is refused in every language');
  eq(fr.status,401,'added French locale preserves authentication status');
  ok(HAN.test(zh.body.error.message),'no header: Chinese as before');
  ok(!HAN.test(en.body.error.message)&&en.body.error.message.length>10,'en: English message '+en.body.error.message);
  ok(ja.body.error.message!==zh.body.error.message,'ja: Japanese message '+ja.body.error.message);
  ok(fr.body.error.message!==zh.body.error.message&&fr.body.error.message!==en.body.error.message,'fr: French authentication message');
  eq(junk.body.error.message,zh.body.error.message,'an unknown language is treated as Chinese');
  eq(en.body.error.code,zh.body.error.code,'the error code does not change with the language');
  // a product error through dispatch
  const bad=async lang=>{const r=await h.http('POST','/decisions',{generation:1,operationId:crypto.randomUUID(),situation:'ab'},{headers:lang?{'x-poju-lang':lang}:{}});return {status:r.status,body:await r.json()};};
  const pz=await bad(undefined),pe=await bad('en');
  eq(pz.status,pe.status,'same status in both languages');eq(pz.body.error.code,pe.body.error.code,'same code');
  ok(HAN.test(pz.body.error.message)&&!HAN.test(pe.body.error.message),`decision error in English: ${pe.body.error.message}`);
  sample=pe.body.error.message;
  const raw={input:[{role:'system',content:'请用标记【待确认：……】。'},{role:'user',content:'本人原文'}]};
  const ar=h.model.withLanguage(raw,'ar');
  ok(ar.input[0].content.includes('للتأكيد')&&ar.input[1].content.includes('Arabic (ar)'),'model rule and marker use the requested Arabic language');
  eq(ar.input[2],raw.input[1],'the user text keeps its original language and content');
 }finally{h.cleanup();}
}

// 5 the page side (components/poju/poju-i18n.tsx) with a stored choice
{
 const native=createRequire(import.meta.url),cache=new Map(),store=new Map();
 let serverRender=false,failCatalog=false;
 const react={...native('react'),useSyncExternalStore:(_subscribe,onClient,onServer)=>serverRender?onServer():onClient()};
 const sandbox={localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},document:{documentElement:{lang:'en'}},setTimeout,clearTimeout};
 function load(file){
  file=resolve(file);if(cache.has(file))return cache.get(file).exports;
  const mod={exports:{}};cache.set(file,mod);
  const out=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const req=name=>{if(name==='react')return react;if(!name.startsWith('.'))return native(name);
   if(failCatalog&&name==='../../lib/i18n/catalog')throw Error('simulated catalog failure');
   const base=resolve(dirname(file),name);for(const c of [base,base+'.ts',base+'.tsx',join(base,'index.ts')])if(existsSync(c)&&extname(c))return load(c);throw Error('cannot load '+name);};
  vm.runInNewContext(out,{exports:mod.exports,module:mod,require:req,Promise,Intl,Map,Set,Object,JSON,Error,Number,String,Array,RegExp,...sandbox},{filename:file});
  return mod.exports;
 }
 const module=join(root,'components/poju/poju-i18n.tsx');
 const explicit='poju:lang-choice:v2',oldExplicit='poju:lang-choice:v1',legacy='poju:lang';
 const fresh=()=>{cache.delete(module);return load(module);};
 const state=page=>{const v=page.useLang();return[v.lang,v.ready,v.needsSelection,v.loadFailed];};
 let page=fresh();
 eq(state(page),['zh',false,false,false],'server and first client snapshot are neutral and not ready');
 await page.bootLang();
 eq(state(page),['zh',true,false,false],'first visit opens the product without a language gate');
 eq(store.size,0,'initialization stores no default');
 eq(sandbox.document.documentElement.lang,'zh-CN','the initial supported default has a real document language');
 for(const old of ['zh','en','ja']){
  store.set(legacy,old);
  store.set(oldExplicit,old);
  page=fresh();await page.bootLang();
  eq(state(page),[old,true,false,false],'legacy '+old+' preference restores without an onboarding prompt');
  eq(store.has(explicit),false,'legacy values are not signed as user choices');
 }
 store.set(explicit,'xx-ZZ');
 store.delete(legacy);
 page=fresh();await page.bootLang();
 eq(state(page),['zh',true,false,false],'an unrecognized value uses the supported default without a selector');
 store.delete(explicit);
 const ok1=await page.setLang('en');
 ok(ok1,'English loads');eq(state(page),['en',true,false,false],'English is active after explicit choice');
 eq(store.get(explicit),'en','explicit choice is remembered on this device');eq(store.get(legacy),'en','earlier route bundles can read the compatibility value');
 eq(sandbox.document.documentElement.lang,'en','<html lang> follows');
 serverRender=true;eq(state(page),['zh',false,false,false],'server always returns the neutral snapshot');serverRender=false;
 page=fresh();await page.bootLang();eq(state(page),['en',true,false,false],'an explicit English choice survives reload');
 const someKey=Object.keys(CATALOG).find(k=>!/\{/.test(k));
 eq(page.t(someKey),CATALOG[someKey][0],'t() gives English');
 // a server message that arrives finished, with values in it, comes out in English with the same values
 const tmpl=Object.keys(CATALOG).find(k=>/\{\w+\}/.test(k)&&!/\{\w+:/.test(k)&&!/\}\{/.test(k)&&!/^\{/.test(k));
 ok(tmpl,'catalog has message patterns');
 const vars=Object.fromEntries([...tmpl.matchAll(/\{(\w+)\}/g)].map((m,i)=>[m[1],'V'+i]));
 eq(page.tx(core.fill(tmpl,vars)),core.fill(CATALOG[tmpl][0],vars),'tx() matches a finished Chinese message: '+tmpl.slice(0,40));
 await page.setLang('ja');eq(page.currentLang(),'ja','Japanese');eq(page.t(someKey),CATALOG[someKey][1],'t() gives Japanese');
 eq(page.tx('我自己写的一句话'),'我自己写的一句话','owner text untouched in Japanese');
 page=fresh();failCatalog=true;await page.bootLang();
 eq(state(page),['zh',true,false,true],'failed restore opens the product in a safe available language');
 eq(store.get(explicit),'ja','failed restore retains the explicitly chosen language');
 eq(await page.setLang('en'),false,'a failed explicit selection can be retried');
 eq(store.get(explicit),'ja','a failed language selection does not overwrite an earlier choice');
 failCatalog=false;
 const older=page.setLang('en'),newer=page.setLang('zh');
 eq(await Promise.all([older,newer]),[false,true],'a late language load cannot override a newer explicit choice');
 eq(page.t(someKey),someKey,'back to Chinese');eq(store.get(explicit),'zh','explicit Chinese is remembered');
 page=fresh();await page.bootLang();eq(state(page),['zh',true,false,false],'an explicit Chinese choice survives reload');
 eq(core.LANGS.length,24,'all intended locales are registered');
 for(const language of core.LANGS.filter(l=>!core.isContentLang(l.id))){
  const dictionary=load(join(root,'lib/i18n/locales',language.id+'.ts')).MESSAGES;
  const admissions=load(join(root,'lib/i18n/admission',language.id+'.ts')).MESSAGES;
  ok(dictionary['工作台']&&dictionary['搜索语言']&&admissions['研究室（升学目录）'],'workspace, picker and admissions strings available for '+language.id);
  ok(await page.setLang(language.id),'added locale selected: '+language.id);
  eq(page.t('工作台'),dictionary['工作台'],'workspace translated in '+language.id);
  eq(page.t('搜索语言'),dictionary['搜索语言'],'language chooser translated in '+language.id);
  eq(page.t('研究室（升学目录）'),dictionary['研究室（升学目录）']??admissions['研究室（升学目录）'],'admissions translated in '+language.id);
  eq(sandbox.document.documentElement.dir,language.dir,'direction follows '+language.id);
  eq(sandbox.document.documentElement.lang,language.html,'html language follows '+language.id);
  eq(store.get(explicit),language.id,'explicit preference stored for '+language.id);
 }
 await page.setLang('ar');page=fresh();await page.bootLang();
 eq(state(page),['ar',true,false,false],'explicit Arabic choice survives reload');
 eq(sandbox.document.documentElement.dir,'rtl','Arabic is right-to-left after restore');
 await page.setLang('en');eq(sandbox.document.documentElement.dir,'ltr','direction resets when changing back');
 eq(core.contentLanguage('ne'),'en','older trilingual authoring and classroom material select English in an extended locale');
}

console.log(JSON.stringify({passed:true,checks,catalogKeys:keys,uiFiles:UI_FILES.length,serverFiles:SERVER_FILES.length,sampleEnglishError:sample,realProviderCalls:0,networkRequests:0}));
