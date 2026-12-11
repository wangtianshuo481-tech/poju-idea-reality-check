import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import * as icons from 'lucide-react';
import * as viewPosition from '../../components/products/workspace-view-position.ts';

// Exercise the actual shell's React callbacks and event effects. Child views and
// /api/world are synthetic; no browser session, production data or model is used.
const source=readFileSync(new URL('../../components/products/workspace-shell.tsx',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const nodes=value=>Array.isArray(value)?value.flatMap(nodes):value&&typeof value==='object'?[value,...nodes(value.props?.children)]:[];
const same=(a,b)=>a?.length===b?.length&&a.every((value,index)=>Object.is(value,b[index]));
let checks=0;
const eq=(actual,expected,why)=>{assert.deepEqual(actual,expected,why);checks++;};
const ok=(actual,why)=>{assert.ok(actual,why);checks++;};

export async function mount(initialHash,{initialState=null,space='real',mainFactory,onView}={}){
 const hooks=[],pending=[];
 let cursor=0,tree,dirty=true,allowed=true,guardCalls=0;
 const window=new EventTarget(),document=Object.assign(new EventTarget(),{title:''});
 const main=mainFactory?.(document)??null;
 const location=new URL('https://navigation.test/'+initialHash);
 const history={state:initialState,pushes:[],replacements:[],goCalls:[],
  pushState(state,_unused,url){this.state=state;this.pushes.push({state,url});if(url)location.href=new URL(url,location).href;},
  replaceState(state,_unused,url){this.state=state;this.replacements.push({state,url});if(url)location.href=new URL(url,location).href;},
  go(delta){this.goCalls.push(delta);},
 };
 const React={
  useState(initial){const index=cursor++;if(!(index in hooks))hooks[index]=typeof initial==='function'?initial():initial;
   return[hooks[index],next=>{const value=typeof next==='function'?next(hooks[index]):next;if(!Object.is(value,hooks[index])){hooks[index]=value;dirty=true;}}];},
  useRef(initial){const index=cursor++;return hooks[index]??={current:initial};},
  useCallback(fn,deps){const index=cursor++;if(!hooks[index]||!same(hooks[index].deps,deps))hooks[index]={fn,deps};return hooks[index].fn;},
  useEffect(fn,deps){const index=cursor++;if(!hooks[index]||!same(hooks[index].deps,deps)){
   const old=hooks[index];hooks[index]={deps,cleanup:old?.cleanup};pending.push(()=>{old?.cleanup?.();hooks[index].cleanup=fn();});
  }},
 };
 const marker=name=>Object.defineProperty(()=>null,'name',{value:name});
 const Frame=marker('WorkspaceFrame'),Settings=marker('SettingsPage');
 const empty=()=>null;
 const context={Provider:marker('Provider')};
 const worldReads=[];
 const i18n={bootLang:empty,useLang:()=>({ready:true,lang:'zh'}),t:s=>s,tx:s=>s,currentLang:()=> 'zh',locale:()=> 'zh-CN'};
 const modules={
  react:React,'react/jsx-runtime':jsx,'lucide-react':icons,
  '../../lib/product-brand':{PRODUCT_NAME:'Plan & Progress'},
  '../poju/poju-api':{registerPageI18n:empty,makeRequest:()=>async path=>{worldReads.push(path);assert.equal(path,'/api/world');return{ownerKey:'navigation-owner'};}},
  '../poju/poju-i18n':i18n,'../poju/poju-first-language':{LanguagePending:marker('LanguagePending')},
  '../unified/u-api':{setOwnerKey:empty,setProduct:empty,useSpace:()=>space,setSpace:empty},
  '../unified/u-desktop':{DesktopNotices:marker('DesktopNotices')},
  '../unified/u-guide':{Inbox:marker('Inbox')},
  '../unified/u-experience':{ExperienceDetail:marker('ExperienceDetail')},
  '../unified/u-market':{MarketCenter:marker('MarketCenter'),MarketDetail:marker('MarketDetail')},
  '../unified/u-shell':{SettingsPage:Settings},
  '../unified/u-saved-library':{SavedLibraryProvider:marker('SavedLibraryProvider')},
  '../unified/u-navigation-guard':{canNavigateWithinWorkspace:()=>{guardCalls++;return allowed;}},
  './product-context':{ownerOf:hash=>hash.startsWith('#/studio')?'teach':hash.startsWith('#/explore')?'poju':'selves',ProductCtx:context,WorkspaceCtx:context},
  './selves-product':{SelvesView:marker('SelvesView')},
  './poju-product':{PojuDraftProvider:marker('PojuDraftProvider'),PojuView:marker('PojuView')},
  './teach-product':{TeachView:marker('TeachView')},
  './workspace-start':{WorkspaceStart:marker('WorkspaceStart')},
  './workspace-admissions-home':{WorkspaceHome:marker('WorkspaceHome')},
  './workspace-language':{WorkspaceLanguage:marker('WorkspaceLanguage')},
  './workspace-sidebar':{WorkspaceFrame:Frame},
  './workspace-view-position':viewPosition,
 };
 const exports={};
 const globals={window,document,location,history,AbortController,Event,Date,URL,setTimeout,clearTimeout,requestAnimationFrame:fn=>fn()};
 vm.runInNewContext('(function(require,exports){'+compiled+'})',globals)(name=>{
  if(name.endsWith('.css'))return{};
  assert.ok(name in modules,'Unexpected shell dependency: '+name);return modules[name];
 },exports);
 function render(){
  let remaining=20;
  do{assert.ok(remaining-->0,'shell must settle without a render loop');dirty=false;cursor=0;tree=exports.default({initialHash});const frame=nodes(tree).find(node=>node.type===Frame);if(frame){frame.props.main.current=main;onView?.(frame.props.hash,document,main);}for(const effect of pending.splice(0))effect();}while(dirty);
  return tree;
 }
 render();await new Promise(resolve=>setImmediate(resolve));render();
 const frame=()=>nodes(tree).find(node=>node.type===Frame)?.props;
 assert.ok(frame(),'synthetic world loaded into the real shell');
 return{
  location,history,window,document,main,worldReads,render,frame,
  setSpace(value){space=value;render();},
  settings:()=>nodes(tree).find(node=>node.type===Settings)?.props,
  guardCalls:()=>guardCalls,setAllowed:value=>{allowed=value;},
  go(route){const current=nodes(tree).find(node=>typeof node.props?.go==='function');assert.ok(current,'the current real view receives the navigation callback');const result=current.props.go(route);render();return result;},
  deleted(detail){const event=new Event('poju:task-deleted');Object.defineProperty(event,'detail',{value:detail});window.dispatchEvent(event);render();},
  dispose(){for(const value of hooks)if(value&&typeof value==='object'&&typeof value.cleanup==='function')value.cleanup();},
 };
}

const id='same-imported-id';
const routes=['#/task/'+id,'#/act/'+id,'#/japan/plan/'+id];
for(const route of routes){
 const h=await mount(route);
 try{
  eq(h.frame().hash,route,'opens the exact task route');
  eq(h.go('#/library/methods'),true,'opens methods through the shell callback');
  eq(h.frame().returnRoute,route,'methods retain the exact task kind and ID');
  eq(h.history.state.pojuTaskOrigin.route,route,'history retains the task route for continuation');
  eq(h.go('#/settings/data'),true);
  eq(h.frame().returnRoute,route,'opening materials keeps the same originating task');
  eq(h.go('#/settings/usage/service-issues/synthetic-issue'),true);
  eq(h.frame().returnRoute,route,'the service issue keeps the task origin');
  eq(h.settings().serviceThread,id,'Japan plan paths pass the ID rather than the literal plan segment');
  eq(h.go(h.frame().returnRoute),true);
  eq(h.location.hash,route,'return resumes the original route rather than substituting a task kind');
  eq(h.frame().returnRoute,null,'the task itself does not show a redundant return link');
  eq(h.history.state.pojuTaskOrigin,undefined,'return removes the temporary origin');
  eq(h.worldReads,['/api/world'],'navigation uses no extra world or model requests');
 }finally{h.dispose();}
}

for(const route of routes){
 const h=await mount(route),custom=route.startsWith('#/task/');
 try{
  const pushes=h.history.pushes.length;
  h.deleted({id:'unrelated-task',custom});
  eq(h.location.hash,route,'deleting another task does not change the current task');
  h.deleted({id,custom:!custom});
  eq(h.location.hash,route,'same imported ID of the other record kind is unrelated');
  for(const detail of [null,{id,custom:'true'},{id:'invalid/id',custom},{custom}])h.deleted(detail);
  eq(h.history.pushes.length,pushes,'unrelated and malformed events add no navigation history');
  const checked=h.guardCalls();h.setAllowed(false);
  h.deleted({id,custom});
  eq(h.location.hash,'#/','a confirmed deletion of the current task leaves the missing task page');
  eq(h.frame().hash,'#/','the displayed route follows deletion immediately');
  eq(h.history.pushes.length,pushes+1,'an acknowledged current deletion navigates once');
  eq(h.history.state.pojuTaskOrigin,undefined,'current deletion clears any task origin');
  eq(h.guardCalls(),checked,'confirmed deletion does not ask the unsaved-work question a second time');
 }finally{h.dispose();}
}

for(const route of routes){
 const h=await mount(route),custom=route.startsWith('#/task/');
 try{
  h.go('#/library/methods');h.go('#/settings/usage');
  const pushes=h.history.pushes.length;
  h.deleted({id,custom:!custom});
  eq(h.frame().returnRoute,route,'deleting a different kind with the same ID preserves the return link');
  h.deleted({id:'another-task',custom});
  eq(h.frame().returnRoute,route,'unrelated deletion preserves the return link');
  h.deleted({id,custom});
  eq(h.location.hash,'#/settings/usage','deleting the origin does not throw the user out of an unrelated tools page');
  eq(h.frame().returnRoute,null,'deleting the saved origin removes the stale return link');
  eq(h.settings().serviceThread,undefined,'the tools page stops referring to a deleted task');
  eq(h.history.state.pojuTaskOrigin,undefined,'the stale origin is removed from the actual history entry');
  eq(h.history.pushes.length,pushes,'clearing an origin does not create a navigation entry');
  h.go('#/library/methods');
  eq(h.frame().returnRoute,null,'subsequent tools navigation cannot resurrect the deleted origin');
 }finally{h.dispose();}
}

for(const otherScope of ['different-owner:real','navigation-owner:demo']){
 const h=await mount('#/library/methods',{initialState:{pojuWorkspaceIndex:0,pojuTaskOrigin:{route:routes[0],scope:otherScope}}});
 try{
  eq(h.frame().returnRoute,null,'return origins cannot cross account or sample-space boundaries');
  h.deleted({id,custom:true});
  eq(h.location.hash,'#/library/methods','an out-of-scope origin cannot navigate this workspace');
 }finally{h.dispose();}
}

const guarded=await mount(routes[2]);
try{
 guarded.setAllowed(false);
 eq(guarded.go('#/library/methods'),false,'ordinary navigation continues to respect unsaved work');
 eq(guarded.location.hash,routes[2],'refused ordinary navigation keeps the current task');
 eq(guarded.history.state.pojuTaskOrigin,undefined,'refused navigation does not save a false origin');
}finally{guarded.dispose();}

console.log(JSON.stringify({checks,actualShellHandlers:true,routeKinds:3,sameIdKindIsolation:true,confirmedDeletionNavigation:true,networkCalls:0,productionWrites:0}));
