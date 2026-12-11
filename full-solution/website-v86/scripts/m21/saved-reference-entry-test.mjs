import * as operationContracts from '../../lib/unified/operations.ts';
// Actual saved/detail components and existing write hook, with isolated transport/storage only.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const logic=await import('../../lib/unified/library-shelf.ts');
let checks=0;const plain=x=>JSON.parse(JSON.stringify(x)),eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const text=n=>n==null||typeof n==='boolean'?'':Array.isArray(n)?n.map(text).join(''):typeof n==='object'?text(n.props?.children):String(n);
const nodes=(n,p)=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>nodes(x,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)];
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function host({scope='owner-a:real',storage=new Map(),caller=async()=>({planId:'created-plan'}),record=null}={}){
 const cache=new Map(),buckets=new Map(),calls=[],paths=[],window={location:{hash:'#/library/saved'},addEventListener(){},removeEventListener(){}};
 let active,tree;
 const react={createContext:value=>({value}),useContext:ctx=>ctx.value,
  useState(initial){const i=active.si++;if(!(i in active.states))active.states[i]=typeof initial==='function'?initial():initial;const bucket=active;return[bucket.states[i],v=>bucket.states[i]=typeof v==='function'?v(bucket.states[i]):v];},
  useRef(initial){return active.refs[active.ri++]??={current:initial};},useId:()=>active.key+':'+active.ii++,
  useEffect(fn,deps){const i=active.ei++,old=active.effects[i];if(!old||deps.some((v,j)=>!Object.is(v,old.deps[j])))active.pending.push({i,fn,deps});}};
 const jsx=(type,props)=>({type,props:props??{}}),Stub=function Stub(){};
 const context=vm.createContext({crypto,Number,Map,Set,Date,JSON,Promise,URLSearchParams,encodeURIComponent,window,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
 const load=file=>{if(cache.has(file))return cache.get(file);const module={exports:{}};cache.set(file,module.exports);
  const extra=file==='u-saved-library.tsx'?'\nexport {SavedCard as TestSavedCard};':file==='u-faculty-detail.tsx'?'\nexport {CatalogLab as TestCatalogLab};':'';
  const code=ts.transpileModule(readFileSync(new URL('../../components/unified/'+file,import.meta.url),'utf8')+extra,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
  const require=name=>{
   if(name==='react')return react;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};
   if(name==='lucide-react')return{Bookmark:Stub,BookmarkCheck:Stub,Folder:Stub,Pin:Stub,Plus:Stub};
   if(name.endsWith('poju-i18n'))return{t:(k,v={})=>k.replace(/\{(\w+)\}/g,(_,n)=>String(v[n]??'{'+n+'}')),tx:s=>s,currentLang:()=> 'zh'};
   if(name.endsWith('i18n/core'))return{contentLanguage:x=>x};
   if(name.endsWith('library-shelf'))return logic;
   if(name.endsWith('u-api'))return{localDraftScope:(kind,id)=>scope+':'+kind+':'+id,newKey:()=>crypto.randomUUID(),useU(path){paths.push(path);return{data:path?record:null,error:null,loading:false,reload:async()=>{}};},async u(method,path,body,opts){const call={method,path,body:structuredClone(body),opts};calls.push(call);return caller(call);}};
   if(name.endsWith('unified/operations'))return operationContracts;
   if(name.endsWith('u-operation-journal'))return load('u-operation-journal.ts');
   if(name.endsWith('u-shelf-write'))return load('u-shelf-write.ts');if(name.endsWith('u-add-reference'))return load('u-add-reference.tsx');
   if(name.endsWith('u-kit'))return{ErrorBox:Stub,Loading:Stub,Empty:Stub,When:Stub,DemoBanner:Stub};
   if(name.endsWith('.css'))return{};throw Error('Unknown import '+name);
  };
  vm.runInContext('(function(require,module,exports){'+code+'})',context)(require,module,module.exports);cache.set(file,module.exports);return module.exports;
 };
 return{calls,paths,storage,window,
  render(file,name,props,key=name){const bucket=buckets.get(key)??{key,states:[],refs:[],effects:[]};buckets.set(key,bucket);active=bucket;Object.assign(bucket,{si:0,ri:0,ei:0,ii:0,pending:[]});tree=load(file)[name](props);for(const e of bucket.pending){bucket.effects[e.i]?.cleanup?.();bucket.effects[e.i]={deps:e.deps,cleanup:e.fn()};}return tree;},
  all:p=>nodes(tree,p),find:p=>nodes(tree,p)[0],get text(){return text(tree);}};
}
const file='u-saved-library.tsx',labFile='u-faculty-detail.tsx';
const base={id:'saved-ref',version:2,note:'My original private note',pinned:false,collectionIds:[],savedAt:'2026-11-18T00:00:00Z',title:'Saved original source',subtitle:'',type:'reference',state:'available',resume:null,revision:3,latestRevision:7,builtin:false};
const cardProps=item=>({item,groups:[],reload:async()=>{}});
for(const kind of ['jp_school','jp_lab','jp_faculty']){
 const target={kind:'reference',refKind:kind,id:kind+'-saved-original',rev:3},item={...base,target,href:'#/japan/ref/'+kind+'/'+target.id+'?rev=3'},h=host();
 h.render(file,'TestSavedCard',cardProps(item));const add=h.find(n=>typeof n.type==='function'&&n.type.name==='AddReferenceSkill');
 eq(add.props.ref,{kind,id:target.id,rev:3},kind+': saved entry pins the original revision, never latest');
 eq(h.find(n=>n.type==='a').props.href,item.href,kind+': read-only detail keeps its original revision');
 eq(h.calls.length,0,kind+': rendering a saved card does not add a task');
 ok(h.text.includes('My original private note'),kind+': adding an entry does not replace private annotations');
 h.render('u-add-reference.tsx','AddReferenceSkill',add.props);h.find(n=>n.type==='button').props.onClick();await flush();
 eq(h.calls[0].body,{ref:{kind,id:target.id,rev:3}},kind+': actual existing add handler receives the exact saved reference');
 eq(h.calls[0].path,'/workspace/skills/add',kind+': plus uses the existing workspace operation');
 eq(h.window.location.hash,'#/japan/plan/created-plan',kind+': confirmed add opens the same professional plan');
 eq(h.storage.get('owner-a:real:workspace:selected-plan'),'created-plan',kind+': confirmed actual plan is selected');
}
for(const state of ['active','paused','completed']){
 const target={kind:'reference',refKind:'jp_school',id:'saved-school',rev:3},item={...base,target,href:'#/japan/ref/jp_school/saved-school?rev=3',resume:{id:'existing-'+state,state,href:'#/japan/plan/existing-'+state}},h=host();
 h.render(file,'TestSavedCard',cardProps(item));
 eq(h.all(n=>typeof n.type==='function'&&n.type.name==='AddReferenceSkill').length,0,state+': existing reference work offers continuation instead of a second add');
 const label=state==='active'?'继续已有任务':state==='paused'?'查看暂缓的任务':'查看已完成的任务',button=h.find(n=>n.type==='button'&&text(n)===label);
 ok(button,state+': continuation remains explicit');button.props.onClick();
 eq(h.window.location.hash,'#/japan/plan/existing-'+state,state+': continuation opens its preserved plan');
 eq(h.storage.get('owner-a:real:workspace:selected-plan'),'existing-'+state,state+': selects the existing task unchanged');eq(h.calls.length,0,state+': continuation creates no task or mutation');
}
for(const state of ['unavailable','retired','withdrawn']){
 const h=host();h.render(file,'TestSavedCard',cardProps({...base,state,target:{kind:'reference',refKind:'jp_lab',id:'retired-lab',rev:3},href:null}));
 eq(h.all(n=>typeof n.type==='function'&&n.type.name==='AddReferenceSkill').length,0,state+': non-available reference never offers a new add');ok(h.text.includes(base.note),state+': original private note remains available');
}
for(const kind of ['version','share']){
 const h=host(),href=kind==='share'?'#/shared/s1':'#/learn/v1',resumeHref='#/act/teaching-plan';
 h.render(file,'TestSavedCard',cardProps({...base,target:{kind,id:'source-1'},type:kind,href,resume:{id:'teaching-plan',state:'active',href:resumeHref}}));
 eq(h.all(n=>typeof n.type==='function'&&n.type.name==='AddReferenceSkill').length,0,kind+': teaching/share entry is not converted into a reference');
 eq(h.find(n=>n.type==='a'&&text(n)==='继续已有任务').props.href,resumeHref,kind+': existing continuation path remains unchanged');
 eq(h.find(n=>n.type==='a'&&n.props.href===href).props.href,href,kind+': permission/detail entry remains unchanged');
}
const linked={kind:'jp_lab',id:'same-lab',rev:5,state:'active',data:{name:'Verified same-school lab',url:'https://example.ac.jp/lab/',schoolCode:'F111111111111',cardKind:'lab'}};
const labProps={id:'same-lab',schoolCode:'F111111111111'};
{
 const h=host({record:{item:linked}});h.render(labFile,'TestCatalogLab',labProps);eq(h.paths.at(-1),null,'collapsed relation does not request the lab record');
 h.find(n=>n.type==='details').props.onToggle({currentTarget:{open:true}});h.render(labFile,'TestCatalogLab',labProps);
 eq(h.paths.at(-1),'/ref/items/jp_lab/same-lab','expanded relation reads only the exact catalog lab ID');
 const add=h.find(n=>typeof n.type==='function'&&n.type.name==='AddReferenceSkill');eq(add.props.ref,{kind:'jp_lab',id:'same-lab',rev:5},'validated relation adds the actual returned lab revision');
 eq(h.find(n=>n.type==='a'&&text(n)==='看这份 Skill').props.href,'#/japan/ref/jp_lab/same-lab?rev=5','related lab detail pins the validated revision');
 eq(h.calls.length,0,'expanding verified metadata does not add a task');
 h.render('u-add-reference.tsx','AddReferenceSkill',add.props);h.find(n=>n.type==='button').props.onClick();await flush();eq(h.calls[0].body,{ref:{kind:'jp_lab',id:'same-lab',rev:5}},'actual relation plus sends the validated same-school lab');
}
for(const [name,item] of Object.entries({wrongKind:{...linked,kind:'jp_school'},wrongId:{...linked,id:'other-lab'},wrongSchool:{...linked,data:{...linked.data,schoolCode:'F222222222222'}},directory:{...linked,data:{...linked.data,cardKind:'directory'}},inactive:{...linked,state:'retired'},noRevision:{...linked,rev:undefined},zeroRevision:{...linked,rev:0},fractionalRevision:{...linked,rev:1.5}})){
 const h=host({record:{item}});h.render(labFile,'TestCatalogLab',labProps);h.find(n=>n.type==='details').props.onToggle({currentTarget:{open:true}});h.render(labFile,'TestCatalogLab',labProps);
 eq(h.all(n=>typeof n.type==='function'&&n.type.name==='AddReferenceSkill').length,0,name+': invalid related record does not become addable');
 eq(h.all(n=>n.type==='a'&&String(n.props.href).startsWith('#/japan/ref/')).length,0,name+': invalid related record does not acquire a guessed internal detail link');
 ok(h.text.includes('这条研究室记录暂不可用，请查校方原文。'),name+': unavailable relation is explained');eq(h.calls.length,0,name+': invalid relation cannot cause a task mutation');
}
console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0,productionWrites:0}));
