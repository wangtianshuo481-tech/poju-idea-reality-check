// Real React server rendering across all selected locales. Does not measure browser layout or interactions.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
let checks=0,renders=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const path={id:'render-path',version:2,title:'My authored research route',goal:'My private <script>never execute</script> goal',mode:'ordered',state:'active',updatedAt:'2026-11-18T00:00:00Z'};
const unit={id:'render-unit',target:{kind:'version',id:'render-version'},note:'My private <script>never execute</script> note',hasLink:true,skipped:null,state:'active',locked:false,canStart:false,canContinue:true,
 source:{title:'Authored <b>teaching title</b>',description:'An authored teaching description.',builtin:false,version:'1.0.0',state:'available',href:'#/learn/render-version',tools:['form','artifact_check'],entries:[{kind:'blank'},{kind:'has_work'}]},
 plan:{id:'render-plan',state:'active',href:'#/act/render-plan?learningPath=render-path'}};
const progress={completed:0,skipped:0,total:1};
const options={items:[{id:'render-saved',target:unit.target,title:'Authored teaching title',canSelect:true,builtin:false,versionLabel:'1.0.0'}],collections:[],total:1};
globalThis.__pathFixtures={list:{paths:[{...path,progress}]},detail:{path,units:[unit],progress},options};
const stub=`export const useU=path=>({data:path===null?null:path.startsWith('/learning-paths/options?')?globalThis.__pathFixtures.options:path.startsWith('/learning-paths/render-path')?globalThis.__pathFixtures.detail:globalThis.__pathFixtures.list,error:null,loading:false,reload:async()=>{},setData(){}});export const u=async()=>{throw Error('No calls during SSR');};export const newKey=()=>'ssr-key';export const localDraftScope=(kind,id)=>['ssr-owner','real',kind,id].join(':');export const useSpace=()=>'real';export const setSpace=()=>{};`;
registerHooks({resolve(spec,ctx,next){if(spec==='./u-api'&&ctx.parentURL?.includes('/components/unified/'))return{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true};if(spec.endsWith('.css'))return{url:'data:text/javascript,export%20default%20%7B%7D',shortCircuit:true};return next(spec,ctx);}});
const React=await import('react'),{renderToString}=await import('react-dom/server');
const {LearningPaths,LearningPathPage,StartPathUnit,PathEditor}=await import('../../components/unified/u-learning-path.tsx');
const I=await import('../../components/poju/poju-i18n.tsx'),{LANGS}=await import('../../lib/i18n/languages.ts');
const render=(Component,props)=>{renders++;return renderToString(React.createElement(Component,props));};
for(const {id}of LANGS){
 ok(await I.setLang(id),'selected locale loads '+id);
 globalThis.__pathFixtures.list={paths:[{...path,progress}]};
 let html=render(LearningPaths,{go(){}});ok(html.includes(I.t('我的学习路线')),id+': actual path-list heading');ok(html.includes('href="#/paths/render-path"'),id+': opens existing path in workspace');ok(html.includes('&lt;script&gt;never execute&lt;/script&gt;'),id+': own goal is escaped');if(id==='en')ok(!/[\u3400-\u9fff]/.test(html),'English list has no Chinese interface text');
 globalThis.__pathFixtures.list={paths:[]};html=render(LearningPaths,{go(){}});ok(html.includes(I.t('还没有学习路线')),id+': empty state is localized');if(id==='en')ok(!/[\u3400-\u9fff]/.test(html),'English empty state has no Chinese interface text');
 globalThis.__pathFixtures.detail={path,units:[unit],progress};html=render(LearningPathPage,{id:path.id,go(){}});ok(html.includes('href="#/act/render-plan?learningPath=render-path"'),id+': existing own work retains return path');ok(html.includes('&lt;b&gt;teaching title&lt;/b&gt;'),id+': teaching title is escaped');ok(!html.includes('<script>never execute'),id+': authored notes cannot execute markup');if(id==='en')ok(!/[\u3400-\u9fff]/.test(html),'English detail has no Chinese interface text');
 const unavailable={...unit,source:{...unit.source,title:'',description:'',state:'unavailable',href:null,entries:[],tools:[]},canContinue:false};globalThis.__pathFixtures.detail={path,units:[unavailable],progress};html=render(LearningPathPage,{id:path.id,go(){}});ok(html.includes(I.t('查看已保留的任务记录')),id+': revoked source preserves own record access');ok(!html.includes('href="#/learn/render-version"'),id+': unavailable source has no start entry');ok(!html.includes('Authored &lt;b&gt;teaching title'),id+': unavailable source does not revive a cached title');if(id==='en')ok(!/[\u3400-\u9fff]/.test(html),'English unavailable state has no Chinese interface text');
 const locked={...unit,plan:null,hasLink:false,locked:true,canStart:false};const skipped={...unit,id:'skipped-unit',plan:null,hasLink:false,state:'skipped',canStart:false,skipped:{reason:'My own reason',at:'2026-11-18T00:00:00Z'}};globalThis.__pathFixtures.detail={path,units:[locked,skipped],progress:{...progress,total:2,skipped:1}};html=render(LearningPathPage,{id:path.id,go(){}});ok(html.includes(I.t('已明确跳过')),id+': skip is distinct from completed');ok(html.includes(I.t('先完成或明确跳过前面的阶段，或在路线调整里选择自由顺序。')),id+': blocked ordering is explained');if(id==='en')ok(!/[\u3400-\u9fff]/.test(html),'English locked and skipped state has no Chinese interface text');
 html=render(StartPathUnit,{path,unit:{...unit,plan:null,hasLink:false,canStart:true},reload:async()=>{},go(){}});ok(html.includes(I.t('建立本阶段任务')),id+': explicit stage start is rendered');ok(html.includes('type="checkbox"'),id+': tool grant requires a control');ok(html.includes('disabled=""'),id+': ungranted stage cannot submit');if(id==='en')ok(!/[\u3400-\u9fff]/.test(html),'English stage start has no Chinese interface text');
 html=render(PathEditor,{data:{path,units:[unit]},reload:async()=>{}});ok(html.includes(I.t('保存路线调整')),id+': actual editor controls');ok(html.includes('&lt;script&gt;never execute&lt;/script&gt;'),id+': own editor text is escaped');if(id==='en')ok(!/[\u3400-\u9fff]/.test(html),'English editor has no Chinese interface text');
}
await I.setLang('zh');
console.log(JSON.stringify({passed:true,checks,renders,languages:LANGS.length,browserAutomation:false,realProviderCalls:0,networkRequests:0,productionWrites:0}));
