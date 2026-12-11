// Real React server rendering in every selected language. This does not verify browser layout or interaction.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const item={id:'saved-render',version:2,target:{kind:'version',id:'render-v1'},note:'My private <script>never execute</script> note',pinned:true,collectionIds:['collection-render'],savedAt:'2026-11-18T00:00:00Z',
 title:'Authored <b>title</b>',subtitle:'Author name',type:'version',state:'available',href:'#/learn/render-v1',resume:{id:'render-plan',state:'active',href:'#/act/render-plan'},revision:null,latestRevision:null,versionLabel:'1.0.0',builtin:false};
const base={items:[item],collections:[{id:'collection-render',version:1,name:'My own collection'}],allTotal:1,total:1,offset:0,limit:20};
globalThis.__shelfFixture=base;
const stub=`export const useU=path=>({data:path===null?null:path==='/library/saved/index'?{items:[]}:globalThis.__shelfFixture,error:null,loading:false,reload:async()=>{},setData(){}});export const u=async()=>{throw Error('No calls during SSR');};export const newKey=()=>'ssr-key';export const localDraftScope=(kind,id)=>['ssr-owner','real',kind,id].join(':');export const useSpace=()=>'real';export const setSpace=()=>{};`;
registerHooks({resolve(spec,ctx,next){if(spec==='./u-api'&&ctx.parentURL?.includes('/components/unified/'))return{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true};if(spec.endsWith('.css'))return{url:'data:text/javascript,export%20default%20%7B%7D',shortCircuit:true};return next(spec,ctx);}});
const React=await import('react'),{renderToString}=await import('react-dom/server');
const {SavedLibrary}=await import('../../components/unified/u-saved-library.tsx');
const I=await import('../../components/poju/poju-i18n.tsx');
const {LANGS}=await import('../../lib/i18n/languages.ts');
let renders=0;
for(const {id}of LANGS){
 ok(await I.setLang(id),'selected locale loads '+id);
 for(const state of ['available','unavailable','empty']){
  globalThis.__shelfFixture=state==='empty'?{...base,items:[],allTotal:0,total:0}:{...base,items:[state==='unavailable'?{...item,title:'',subtitle:'',state:'unavailable',href:null,resume:null}:item]};
  const html=renderToString(React.createElement(SavedLibrary));renders++;
  ok(html.includes(I.t('我的收藏')),id+': actual saved-library heading');
  if(state!=='empty'){ok(html.includes('&lt;script&gt;never execute&lt;/script&gt;'),id+': private authored notes are escaped and preserved');ok(!html.includes('<script>never execute'),id+': notes are not executable markup');}
  if(state==='available')ok(html.includes('href="#/act/render-plan"'),id+': own work continuation');
  if(state==='unavailable')ok(!html.includes('href="#/act/render-plan"')&&!html.includes('href="#/learn/render-v1"'),id+': unavailable source does not expose start actions');
  if(id==='en')ok(!/[\u3400-\u9fff]/.test(html),'English saved-library interface has no leftover Chinese');
 }
}
await I.setLang('zh');
console.log(JSON.stringify({passed:true,checks,renders,languages:LANGS.length,browserAutomation:false,realProviderCalls:0,networkRequests:0,productionWrites:0}));
