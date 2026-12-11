// Actual React server rendering and translation coverage with isolated records.
// This checks markup/contracts; it does not claim browser layout or production E2E coverage.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync,existsSync} from 'node:fs';
import * as React from 'react';
import * as runtime from 'react/jsx-runtime';
import * as icons from 'lucide-react';
import {renderToStaticMarkup} from 'react-dom/server';
const [{moneyText},{CATALOG},{CAT},{LANGS,translate},{getLocaleMessages}]=await Promise.all([
 import('../../lib/unified/budget-logic.ts'),import('../../lib/i18n/catalog.ts'),import('../../lib/i18n/cat-market.ts'),import('../../lib/i18n/core.ts'),import('../../lib/i18n/locale-messages.ts'),
]);

let checks=0,renders=0,lang='zh',messages=null,fixture='normal',draftScenario='study';
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#x27;');
const placeholders=s=>[...s.matchAll(/\{(\w+)(?::[^{}]*)?\}/g)].map(x=>x[1]).sort();
const tr=(key,vars)=>translate(CATALOG,lang,key,vars,messages);
const item={id:'interest',version:1,scenario:'research',goal:'AUTHORED-GOAL',deliverable:'AUTHORED-DELIVERABLE',blocker:'quality',readiness:'partial',timeframe:'month',budget:'undecided',consent:true,scope:'self',state:'recorded',sequence:1,planId:null,consentedAt:'2026-11-20T00:00:00Z',restored:false};
const usage={currency:'USD',runLimit:100000,totals:{spent:2345}},event={id:'event',state:'preparing',note:'AUTHORED-NOTE',at:'2026-11-20T00:00:00Z',restored:false};
const source=readFileSync(new URL('../../components/unified/u-market.tsx',import.meta.url),'utf8');
const module={exports:{}},code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const dataFor=path=>{
 if(path==='/usage/overview')return fixture==='cost-unset'?{...usage,runLimit:null}:usage;
 if(path.startsWith('/market/interests?'))return{items:fixture==='empty'?[]:[item],total:fixture==='empty'?0:1};
 return{item:fixture==='restored'?{...item,state:'closed',restored:true}:fixture==='linked'?{...item,planId:'linked-plan'}:item,events:[{...event,restored:fixture==='restored'}],nextOffset:null};
};
const localStorage={getItem:key=>key.includes('market-draft')?JSON.stringify({at:Date.now(),value:{scenario:draftScenario,goal:'AUTHORED-DRAFT-GOAL',deliverable:'AUTHORED-DRAFT-DELIVERABLE',blocker:'clarity',readiness:'partial',timeframe:'exploring',budget:'undecided'}}):null};
vm.runInNewContext('(function(require,module,exports){'+code+'})',{URLSearchParams,Date,JSON,Error,localStorage,setTimeout,confirm:()=>false})(name=>{
 if(name==='react')return React;if(name==='react/jsx-runtime')return runtime;if(name==='lucide-react')return icons;
 if(name.endsWith('poju-i18n'))return{t:tr,tx:tr};if(name.endsWith('budget-logic'))return{moneyText};
 if(name.endsWith('u-api'))return{localDraftScope:(kind,id)=>'fixture:'+kind+':'+id,useU:path=>({data:fixture==='pending'||fixture==='error'?null:dataFor(path),error:fixture==='error'?new Error('FIXTURE-READ-ERROR'):null,loading:fixture==='pending',reload:async()=>{}})};
 if(name.endsWith('u-shelf-write'))return{useShelfWrite:id=>({busy:false,uncertain:fixture==='uncertain'||fixture==='start-uncertain'&&id.startsWith('market-start:'),error:null,run(){throw Error('SSR cannot write');}}),readShelfNote:()=>null,rememberShelfNote(){throw Error('SSR cannot save a draft');}};
 if(name.endsWith('u-navigation-guard'))return{registerNavigationGuard:()=>()=>{}};
 if(name.endsWith('u-kit'))return{ErrorBox:({error})=>error?React.createElement('p',{role:'alert'},error.message):null,Loading:()=>React.createElement('p',null,'FIXTURE-LOADING'),DemoBanner:()=>null,When:()=>React.createElement('time',null,'FIXTURE-TIME')};
 if(name.endsWith('.css'))return{};throw Error('Unmocked dependency: '+name);
},module,module.exports);
const {MarketCenter,MarketDetail,MarketCosts,MarketStateForm,MarketPreparation,MARKET_SCENARIOS}=module.exports;
const markup=(Component,props={})=>{renders++;return renderToStaticMarkup(React.createElement(Component,props));};
const contains=(html,key)=>ok(html.includes(esc(tr(key))),lang+' missing rendered translation: '+key);
const keys=new Set(Object.keys(CAT));
for(const relative of ['components/unified/u-market.tsx','lib/unified/market.ts','lib/server/unified/market.ts']){
 const text=readFileSync(new URL('../../'+relative,import.meta.url),'utf8'),ast=ts.createSourceFile(relative,text,ts.ScriptTarget.Latest,true,relative.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 const walk=node=>{if((ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))&&/[\u3400-\u9fff]/.test(node.text))keys.add(node.text);ts.forEachChild(node,walk);};walk(ast);
}
// Snapshot captures dynamic UI/domain labels as well as literal t() arguments.
const snapshot=new URL('../../../../m10-all-keys.json',import.meta.url);if(existsSync(snapshot))for(const key of JSON.parse(readFileSync(snapshot,'utf8')))keys.add(key);
for(const key of keys)ok(Object.hasOwn(CATALOG,key),'Chinese source missing from full catalog: '+key);

const selectedLanguages=process.env.M10_RENDER_LANGS?LANGS.filter(l=>process.env.M10_RENDER_LANGS.split(',').includes(l.id)):LANGS;
for(const l of selectedLanguages){
 lang=l.id;messages=await getLocaleMessages(lang);
 if(!['zh','en','ja'].includes(lang)){const {MESSAGES}=await import('../../lib/i18n/market/'+lang+'.ts');eq(Object.keys(MESSAGES).sort(),Object.keys(CAT).sort(),lang+' exact market key set');for(const key of Object.keys(CAT))eq(messages[key],MESSAGES[key],lang+' runtime locale composition '+key);}
 for(const key of keys){const value=tr(key);ok(typeof value==='string'&&value.trim().length>0,lang+' empty translation: '+key);eq(placeholders(value),placeholders(key),lang+' placeholders: '+key);if(lang!=='zh'&&lang!=='zh-Hant')ok(value!==key,lang+' untranslated source: '+key);}
 fixture='normal';for(const scenario of MARKET_SCENARIOS){draftScenario=scenario.id;const center=markup(MarketCenter,{go(){throw Error('SSR cannot navigate');}});contains(center,'把目标，变成看得见的进展。');contains(center,scenario.example);contains(center,'登记试用意向');ok(center.includes('AUTHORED-DRAFT-GOAL'));ok(center.includes('AUTHORED-GOAL'));ok(!/type="checkbox"[^>]*checked/.test(center),'consent stays unchecked');}
 const detail=markup(MarketDetail,{id:item.id,go(){}});for(const key of ['试用准备的处理轨迹','把这份需求变成任务','已保存你的试用意向。当前登记不构成购买或试用开通。'])contains(detail,key);for(const authored of ['AUTHORED-GOAL','AUTHORED-DELIVERABLE','AUTHORED-NOTE'])ok(detail.includes(authored),lang+' preserves authored source '+authored);eq(detail.split(esc(tr('刷新当前版本'))).length-1,1,'one refresh control');
 fixture='restored';const restored=markup(MarketDetail,{id:item.id,go(){}});contains(restored,'这是恢复的历史意向，保持关闭；如要继续，请重新登记当前需求。');ok(!restored.includes(esc(tr('把这份需求变成任务'))));ok(restored.includes('<fieldset disabled=""'),'restored state control disabled');
 fixture='linked';const linked=markup(MarketDetail,{id:item.id,go(){}});contains(linked,'继续关联任务');ok(linked.includes('#/act/linked-plan'));
 fixture='normal';const form=markup(MarketStateForm,{item,onSaved:async()=>{}});contains(form,'实际处理内容与下一步');ok(form.includes('type="submit" class="pj-btn primary" disabled=""'),'empty/same-state save disabled');
 for(const [readiness,blocker,timeframe,key]of[['missing','clarity','soon','先选一份有权使用的原始资料；没有资料时，先写清已知与未知。'],['partial','cost','month','先整理资料、手动写步骤与作品；需要 AI 时再查看额度。'],['ready','quality','exploring','核对资料版本、出处和使用权限，再选入具体任务。']])contains(markup(MarketPreparation,{value:{readiness,blocker,timeframe}}),key);
 const cost=markup(MarketCosts);contains(cost,'内部模型成本和预算上限不是用户售价。预留、待确认和其他币种请到用量页逐项核查。');ok(cost.includes('$0.10')&&cost.includes('$0.0023'),'costs derive from usage fixture');
 fixture='cost-unset';contains(markup(MarketCosts),'未设置');
 fixture='empty';contains(markup(MarketCenter,{go(){}}),'暂无意向记录。你可以先完成上面的需求诊断，或直接开始任务。');
 fixture='uncertain';contains(markup(MarketCenter,{go(){}}),'确认上次保存结果');contains(markup(MarketDetail,{id:item.id,go(){}}),'确认上次保存结果');
 fixture='start-uncertain';const recovering=markup(MarketDetail,{id:item.id,go(){}});contains(recovering,'确认上次保存结果');eq(recovering.split(esc(tr('确认上次保存结果'))).length-1,1,'one start recovery control');
 fixture='pending';contains(markup(MarketCosts),'尚未读取');ok(markup(MarketDetail,{id:item.id,go(){}}).includes('FIXTURE-LOADING'));
 fixture='error';ok(markup(MarketCosts).includes('FIXTURE-READ-ERROR'));ok(markup(MarketDetail,{id:item.id,go(){}}).includes('FIXTURE-READ-ERROR'));
}
console.log(JSON.stringify({checks,renders,languages:selectedLanguages.length,sourceKeys:keys.size,browserSession:false,realProviderCalls:0,productionWrites:0}));
