import * as opsContracts from '../../lib/unified/operations.ts';
// Real React server rendering in all supported interface languages; no browser/model/network writes.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';import ts from 'typescript';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import * as React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import * as jsxRuntime from 'react/jsx-runtime';
const {CATALOG}=await import('../../lib/i18n/catalog.ts'),{CAT}=await import('../../lib/i18n/cat-agent-delivery.ts'),{LANGS,translate}=await import('../../lib/i18n/core.ts'),{getLocaleMessages}=await import('../../lib/i18n/locale-messages.ts');
const deliveryContracts=await import('../../lib/unified/workspace-delivery.ts');
let lang='zh',messages=null,checks=0;const cache=new Map();
const item={key:'message-one:0',messageId:'message-one',index:0,originHash:'a'.repeat(64),version:1,kind:'email',title:'Research contact',body:'Reviewed account text',originalBody:'Original generated text',savedAt:'2026-11-19T10:00:00Z'};
const translateUI=(k,vars)=>translate(CATALOG,lang,k,vars,messages);
function load(file){if(cache.has(file))return cache.get(file);const module={exports:{}},src=readFileSync(new URL('../../'+file,import.meta.url),'utf8'),code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext('(function(require,module,exports){'+code+'})',{localStorage:{getItem:()=>null},Date,JSON,URL,Blob,window:{},Error,console})(name=>{
  if(name.endsWith('.css'))return{};if(name==='react')return React;if(name==='react/jsx-runtime')return jsxRuntime;if(name==='lucide-react')return new Proxy({},{get:()=>()=>null});
  if(name.endsWith('poju-i18n'))return{t:translateUI,tx:translateUI};
  if(name.endsWith('student-agent'))return{AGENT_TOOL_LABELS:{}};
  if(name.endsWith('u-api'))return{localDraftScope:(kind,id)=>'fixture:'+kind+':'+id,newKey:()=> 'fixture-operation',u:()=>{throw Error('SSR must not write');},useU:path=>({data:path?.endsWith('/artifacts')?{items:[item],nextOffset:null}:path?.includes('/revisions')?null:{messages:[{id:'message-one',question:'Prepare an email',state:'ready',askedAt:'2026-11-19',deliverables:[{kind:'email',title:item.title,body:item.originalBody}],answer:{explanation:'Prepared a draft.',citations:[]},sources:[]}]},reload:async()=>{},error:null})};
  if(name.endsWith('u-service-recovery'))return{ServiceRecovery:()=>null};if(name.endsWith('u-kit'))return{ErrorBox:()=>null,When:({at})=>React.createElement('time',null,at)};
  if(name.endsWith('u-navigation-guard'))return{registerNavigationGuard:()=>()=>{}};
  if(name.endsWith('workspace-delivery'))return deliveryContracts;if(name.endsWith('u-artifact-delivery'))return load('components/unified/u-artifact-delivery.tsx');if(name.endsWith('u-artifact-store'))return load('components/unified/u-artifact-store.ts');if(name.endsWith('u-operation-journal'))return load('components/unified/u-operation-journal.ts');if(name.endsWith('unified/operations'))return opsContracts;if(name.endsWith('u-shelf-write'))return load('components/unified/u-shelf-write.ts');throw Error(name);
 },module,module.exports);cache.set(file,module.exports);return module.exports;}
const Component=load('components/unified/u-student-chat.tsx').StudentChat;
for(const language of LANGS){lang=language.id;messages=await getLocaleMessages(lang);
 for(const key of Object.keys(CAT)){const value=translateUI(key);assert.ok(value);if(!['zh','en','ja'].includes(lang)){assert.ok(Object.hasOwn(messages,key),lang+':'+key);checks++;}assert.equal([...value.matchAll(/\{\w+\}/g)].map(m=>m[0]).sort().join(),[...key.matchAll(/\{\w+\}/g)].map(m=>m[0]).sort().join());checks++;}
 const html=renderToStaticMarkup(React.createElement(Component,{thread:'general',title:'Study preparation',profileVersion:0,health:{configured:true,priced:true,budgeted:true},onBudget(){},onFiles(){}}));
 for(const key of ['保存到账户','版本历史','已保存到账户','AI 修改建议','按当前正文导出','下载 Word','下载 PDF','下载 Excel']){assert.ok(html.includes(translateUI(key)),lang+':'+key);checks++;}
 assert.ok(html.includes(item.body)&&!html.includes('>Original generated text</textarea>'),'server-saved current draft renders');checks++;
}
console.log(JSON.stringify({checks,renders:LANGS.length,languages:LANGS.length,artifactLabels:Object.keys(CAT).length,realProviderCalls:0,networkWrites:0}));
