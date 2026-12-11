import {receiptCrypto} from '../batch1/recovery-receipt-fixture.mjs';
import * as opsContracts from '../../lib/unified/operations.ts';
// Actual component handlers and actual mutation hook with synthetic transport/storage. Not browser automation.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
const logic=await import('../../lib/unified/library-shelf.ts');
let checks=0;const plain=x=>JSON.parse(JSON.stringify(x)),eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const text=n=>n==null?'':typeof n!=='object'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const nodes=(n,p)=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>nodes(x,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)];
function harness({storage=new Map(),scope='owner-a:real',caller=async()=>({ok:true}),index=null,library={items:[],collections:[],allTotal:0,total:0}}={}){
 const values=[],refs=[],slots=[],effects=[],cache=new Map(),calls=[],receiptCalls=[],paths=[];let si=0,ri=0,ei=0,tree,id=0,reloads=0;
 const jsx=(type,props)=>({type,props:props??{}}),Stub=function Stub(){};
 const react={createContext:value=>({value}),useContext:ctx=>index?{data:index,reload:async()=>{reloads++;}}:ctx.value,
  useState(initial){const i=si++;if(!(i in values))values[i]=typeof initial==='function'?initial():initial;return[values[i],v=>values[i]=typeof v==='function'?v(values[i]):v];},
  useRef(initial){return refs[ri++]??=( {current:initial});},useId:()=>String(++id),
  useEffect(fn,deps){const i=ei++,old=slots[i];if(!old||deps.some((v,j)=>!Object.is(v,old.deps[j])))effects.push({i,fn,deps});}};
 const context=vm.createContext({crypto:receiptCrypto,Map,Set,Date,JSON,Promise,TextEncoder,URLSearchParams,window:{location:{hash:'#/library/saved'},addEventListener(){},removeEventListener(){}},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});
 const load=file=>{if(cache.has(file))return cache.get(file);const module={exports:{}};cache.set(file,module.exports);
  const source=readFileSync(new URL('../../components/unified/'+file,import.meta.url),'utf8')+(file==='u-saved-library.tsx'?'\nexport {SavedCard as TestSavedCard,CollectionEditor as TestCollectionEditor};':'');
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const require=name=>{
   if(name==='react')return react;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};
   if(name==='lucide-react')return{Bookmark:Stub,BookmarkCheck:Stub,Folder:Stub,Pin:Stub,Plus:Stub};
   if(name.endsWith('poju-i18n'))return{t:(key,vars={})=>key.replace(/\{(\w+)\}/g,(_,n)=>String(vars[n]??'{'+n+'}')),tx:s=>s};
   if(name.endsWith('u-api'))return{localDraftScope:(kind,key)=>scope+':'+kind+':'+key,newKey:()=>crypto.randomUUID(),async u(method,path,body,opts){const call={method,path,body:structuredClone(body),opts};if(method==='GET'&&path.startsWith('/operations/receipt?')){receiptCalls.push(call);return{state:'recorded',status:200};}calls.push(call);return caller(call);},useU(path){paths.push(path);return{data:path===null?null:path==='/library/saved/index'?index:library,error:null,loading:false,reload:async()=>{reloads++;}};}};
   if(name.endsWith('library-shelf'))return logic;if(name.endsWith('u-operation-journal'))return load('u-operation-journal.ts');if(name.endsWith('unified/operations'))return opsContracts;if(name.endsWith('u-shelf-write'))return load('u-shelf-write.ts');if(name.endsWith('u-add-reference'))return load('u-add-reference.tsx');
   if(name.endsWith('u-kit'))return{ErrorBox:Stub,Loading:Stub,Empty:Stub,When:Stub,DemoBanner:Stub};
   if(name.endsWith('.css'))return{};throw Error('Unexpected import '+name);
  };
  vm.runInContext('(function(require,module,exports){'+compiled+'\n})',context)(require,module,module.exports);cache.set(file,module.exports);return module.exports;
 };
 const api=load('u-saved-library.tsx');
 const find=p=>{const n=nodes(tree,p)[0];assert.ok(n,'Expected control');return n;};
 return{storage,calls,receiptCalls,paths,render(name,props){si=ri=ei=0;effects.length=0;tree=api[name](props);for(const {i,fn,deps}of effects){slots[i]?.cleanup?.();slots[i]={deps,cleanup:fn()};}return tree;},find,all:p=>nodes(tree,p),button:label=>find(n=>n.type==='button'&&text(n)===label),get text(){return text(tree);},get reloads(){return reloads;}};
}
const target={kind:'version',id:'own-v1'};
{
 const h=harness({index:{items:[{id:'s1',target}]}});h.render('SaveToLibrary',{target});
 eq(h.find(n=>n.type==='a').props.href,'#/library/saved','already saved content opens the saved library');eq(h.calls.length,0,'known saves never create another operation');ok(!h.paths.some(Boolean),'shared index avoids one request per result card');
}
{
 const storage=new Map(),calls=[];let drop=true,release;
 const caller=async call=>{calls.push(call);if(drop){await new Promise(resolve=>release=resolve);drop=false;throw Object.assign(Error('ack lost'),{code:'NETWORK'});}return{id:'saved-1'};};
 let h=harness({storage,caller});const render=()=>h.render('SaveToLibrary',{target});render();
 h.button('加入收藏').props.onClick();h.button('加入收藏').props.onClick();await flush();eq(calls.length,1,'rapid clicks send one save');release();await flush();render();
 ok(h.button('确认上次收藏结果'),'unknown acknowledgement offers explicit confirmation');ok(storage.size>0,'original operation is persisted before dispatch');
 h=harness({storage,caller});render();eq(calls.length,1,'refresh never resends automatically');h.button('确认上次收藏结果').props.onClick();await flush();render();
 eq(h.receiptCalls.length,1,'recovery checks the original committed receipt before cached confirmation');eq(calls[1].opts.idem,calls[0].opts.idem,'confirmation after refresh retains the original operation key');eq(calls[1].body,calls[0].body,'confirmation retains the original target');eq(storage.size,0,'confirmed save clears pending recovery data');
 const other=harness({storage,scope:'owner-b:real'});other.render('SaveToLibrary',{target});ok(other.button('加入收藏'),'another account does not inherit the original operation');
}
const card={id:'saved-card',version:4,target,note:'Original private note',pinned:false,collectionIds:[],title:'<b>My authored title</b>',subtitle:'Own source',type:'version',state:'available',href:'#/learn/own-v1',resume:{id:'p1',state:'active',href:'#/act/p1'},savedAt:'2026-11-18T00:00:00Z',revision:null,latestRevision:null,builtin:false};
const groups=[{id:'c1',version:1,name:'My own collection'}];
{
 const storage=new Map(),calls=[];let drop=true;
 const caller=async call=>{calls.push(call);if(drop){drop=false;throw Object.assign(Error('ack lost'),{code:'NETWORK'});}return{id:card.id,version:5};};
 let reloads=0,h=harness({storage,caller});let item={...card};const render=()=>h.render('TestSavedCard',{item,groups,reload:async()=>reloads++});render();
 h.find(n=>n.type==='textarea').props.onChange({target:{value:'My unsubmitted private annotation'}});render();
 h.all(n=>n.type==='input'&&n.props.type==='checkbox')[0].props.onChange({target:{checked:true}});h.all(n=>n.type==='input'&&n.props.type==='checkbox')[1].props.onChange({target:{checked:true}});render();
 h.button('保存收藏整理').props.onClick();await flush();render();
 eq(calls[0].body,{version:4,note:'My unsubmitted private annotation',pinned:true,collectionIds:['c1']},'explicit save includes only private notes and chosen organization');
 ok(h.find(n=>n.type==='textarea').props.disabled,'unknown save freezes the original note');
 item={...card,version:5,note:'Different latest server text'};h=harness({storage,caller});render();
 eq(h.find(n=>n.type==='textarea').props.value,'My unsubmitted private annotation','recovery shows the original pending note after refresh');
 ok(h.all(n=>n.type==='input'&&n.props.type==='checkbox').every(n=>n.props.checked),'recovery shows the original grouping and pin');
 h.button('确认上次保存结果').props.onClick();await flush();eq(h.receiptCalls.length,1,'recovery checks the original committed receipt before cached confirmation');eq(calls[1].opts.idem,calls[0].opts.idem,'changed server version does not rewrite the pending operation');eq(calls[1].body.version,4,'original CAS version is reconciled, not overwritten');eq(reloads,1,'confirmed update refreshes data once');
 const demo=harness({storage,scope:'owner-a:demo'});demo.render('TestSavedCard',{item:card,groups,reload:async()=>{}});eq(demo.find(n=>n.type==='textarea').props.value,card.note,'example space does not adopt a real note draft');
}
{
 const h=harness();h.render('TestSavedCard',{item:{...card,title:'',state:'unavailable',href:null,resume:null},groups:[],reload:async()=>{}});
 ok(h.text.includes('Original private note'),'unavailable source preserves the person own note');eq(h.all(n=>n.type==='a').length,0,'unavailable source has no start or continuation link');
 h.button('从收藏移除').props.onClick();h.render('TestSavedCard',{item:card,groups:[],reload:async()=>{}});eq(h.calls.length,0,'removal first shows its consequences');ok(h.text.includes('也会删除这条收藏的笔记'),'note deletion is disclosed');h.button('确认移除收藏').props.onClick();await flush();eq(h.calls[0].path,'/library/saved/'+card.id+'/remove','explicit confirmation removes only the saved record');
}
{
 const storage=new Map(),calls=[];let drop=true;
 const caller=async call=>{calls.push(call);if(drop){drop=false;throw Object.assign(Error('ack lost'),{code:'NETWORK'});}return{collection:{id:'new-group'}};};
 let h=harness({storage,caller});const render=()=>h.render('TestCollectionEditor',{reload:async()=>{}});render();ok(h.button('创建分组').props.disabled,'empty collection names are disabled');
 h.find(n=>n.type==='input').props.onChange({target:{value:'Research preparation'}});render();h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();render();
 h=harness({storage,caller});render();eq(h.find(n=>n.type==='input').props.value,'Research preparation','pending group name survives refresh visibly');h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(h.receiptCalls.length,1,'recovery checks the original committed receipt before cached confirmation');eq(calls[1].opts.idem,calls[0].opts.idem,'group creation recovers the exact original key');eq(calls[1].body,calls[0].body,'group creation recovers the exact name and version');
 const limited=harness();limited.render('TestCollectionEditor',{maxed:true,reload:async()=>{}});ok(limited.button('创建分组').props.disabled&&limited.text.includes('40/40'),'full collection capacity is visible and cannot be submitted');
}
{
 const h=harness();h.render('SavedLibrary');h.find(n=>n.type==='input'&&n.props.maxLength===100).props.onChange({target:{value:'my saved note'}});h.render('SavedLibrary');
 ok(h.paths.at(-1).includes('q=&'),'editing search does not change results until submitted');h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.render('SavedLibrary');ok(h.paths.at(-1).includes('q=my+saved+note'),'submitted search is applied to the actual API path');
 h.button('清除收藏筛选').props.onClick();h.render('SavedLibrary');ok(h.paths.at(-1).includes('q=&'),'clear resets the applied filters');
}
console.log(JSON.stringify({passed:true,checks,browserAutomation:false,realProviderCalls:0,networkRequests:0,productionWrites:0}));
