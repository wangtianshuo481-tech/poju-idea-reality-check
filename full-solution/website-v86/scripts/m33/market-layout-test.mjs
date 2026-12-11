// Isolated static-layout QA only: actual React markup and CSS, synthetic records,
// no production sign-in, network, handler execution, or claims of E2E coverage.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import * as React from 'react';
import * as runtime from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import * as icons from 'lucide-react';
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {moneyText} from '../../lib/unified/budget-logic.ts';

const root=resolve(new URL('../..',import.meta.url).pathname),out=resolve(root,'../../m10-visual');
mkdirSync(out,{recursive:true});
const item={id:'fixture-interest',version:1,scenario:'research',goal:'把自己的研究资料整理成一份可核查的说明。',deliverable:'保留原始依据并写清仍然缺少的条件，由本人逐项人工核对。',blocker:'quality',readiness:'partial',timeframe:'month',budget:'undecided',consent:true,scope:'self',state:'recorded',sequence:0,planId:null,consentedAt:'2026-11-20T00:00:00Z',restored:false};
const module={exports:{}},source=readFileSync(resolve(root,'components/unified/u-market.tsx'),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const tr=(k,vals={})=>Object.entries(vals).reduce((s,[key,value])=>s.replaceAll('{'+key+'}',String(value)),k);
const dataFor=path=>path==='/usage/overview'?{currency:'USD',runLimit:100000,totals:{spent:2345}}:path.startsWith('/market/interests?')?{items:[item],total:1,counts:{recorded:1}}:{item,events:[],nextOffset:null};
vm.runInNewContext('(function(require,module,exports){'+code+'})',{URLSearchParams,Date,JSON,Error,localStorage:{getItem:()=>null},setTimeout,confirm:()=>false})(name=>{
 if(name==='react')return React;if(name==='react/jsx-runtime')return runtime;if(name==='lucide-react')return icons;
 if(name.endsWith('poju-i18n'))return{t:tr};if(name.endsWith('budget-logic'))return{moneyText};
 if(name.endsWith('u-api'))return{localDraftScope:(kind,id)=>'fixture:'+kind+':'+id,useU:path=>({data:dataFor(path),error:null,loading:false,reload:async()=>{}})};
 if(name.endsWith('u-shelf-write'))return{useShelfWrite:()=>({busy:false,uncertain:false,error:null,run(){throw Error('Static-layout QA cannot write');}})};
 if(name.endsWith('u-navigation-guard'))return{registerNavigationGuard:()=>()=>{}};
 if(name.endsWith('u-kit'))return{ErrorBox:()=>null,Loading:()=>null,DemoBanner:()=>null,When:()=>React.createElement('span',null,'2026-11-20')};
 if(name.endsWith('.css'))return{};throw Error('Unmocked dependency '+name);
},module,module.exports);
const css=['components/poju/poju.css','components/products/products.css','components/products/workspace-shell.css','components/unified/unified.css','components/unified/u-market.css'].map(p=>readFileSync(resolve(root,p),'utf8')).join('\n');
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
let checks=0;const results=[];
try{
 const context=await browser.newContext();
 await context.route('**/*',route=>route.abort());
 for(const [name,Component,props]of[['center',module.exports.MarketCenter,{go(){}}],['detail',module.exports.MarketDetail,{id:item.id,go(){}}]]){
  const markup=renderToStaticMarkup(React.createElement(Component,props));
  const html='<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>M10 isolated layout fixture</title><style>'+css+'\nbody{margin:0;font-family:"Noto Sans CJK SC",sans-serif}.fixture-notice{padding:8px 20px;background:#f2efff;color:#5b4c7d;font-size:14px}</style><body><div class="fixture-notice">静态布局检查 · 合成记录 · 不是生产环境</div><div class="pj-app pd-app pw-shell"><main class="pj-main pd-main pw-main">'+markup+'</main></div></body></html>';
  for(const width of [1440,390]){
   const page=await context.newPage();await page.setViewportSize({width,height:1000});await page.setContent(html,{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready);
   const metrics=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,fields:[...document.querySelectorAll('input,textarea,select')].map(e=>({type:e.tagName,width:e.getBoundingClientRect().width,font:getComputedStyle(e).fontSize,disabled:e.disabled})),headings:[...document.querySelectorAll('h1,h2,h3')].map(e=>({text:e.textContent,width:e.getBoundingClientRect().width}))}));
   assert.ok(metrics.scroll<=width,name+' '+width+' document overflow: '+metrics.scroll);checks++;
   for(const field of metrics.fields){assert.ok(field.width>0&&field.width<=width,name+' visible field bounds');assert.ok(parseFloat(field.font)>=16,name+' form font size');checks+=2;}
   if(name==='center'){assert.equal(await page.locator('input[type="checkbox"]').isChecked(),false);assert.equal(await page.getByRole('button',{name:'登记试用意向',exact:true}).isDisabled(),true);checks+=2;}
   const screenshot=resolve(out,name+'-'+width+'.png');await page.screenshot({path:screenshot,fullPage:true});results.push({name,width,screenshot,metrics});await page.close();
  }
 }
 await context.close();
 const report={scope:'Static rendered actual React markup/CSS; mocked data and hooks; no handlers or production authentication.',browser:browser.version(),checks,viewports:results,productionWrites:0,realProviderCalls:0};writeFileSync(resolve(out,'layout-results.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({scope:report.scope,browser:report.browser,checks,screenshots:results.map(x=>x.screenshot),productionWrites:0,realProviderCalls:0}));
}finally{await browser.close();}
