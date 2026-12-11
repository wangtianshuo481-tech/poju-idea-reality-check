import {receiptCrypto} from '../batch1/recovery-receipt-fixture.mjs';
import * as opsContracts from '../../lib/unified/operations.ts';
// Actual component handlers and actual mutation hook; synthetic transport/storage, not browser automation.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
const logic=await import('../../lib/unified/learning-path.ts');
const {ENTRY_LABEL}=await import('../../lib/unified/skill-schema.ts');
let checks=0;const plain=x=>JSON.parse(JSON.stringify(x)),eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const text=n=>n==null?'':typeof n!=='object'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const nodes=(n,p)=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>nodes(x,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)];
function harness({storage=new Map(),scope='owner-a:real',caller=async()=>({id:'path-new'}),dataFor=()=>({items:[],collections:[],total:0})}={}){
 const values=[],refs=[],slots=[],effects=[],cache=new Map(),calls=[],receiptCalls=[],paths=[];let si=0,ri=0,ei=0,tree,id=0;
 const jsx=(type,props)=>({type,props:props??{}}),Stub=function Stub(){};
 const react={useState(initial){const i=si++;if(!(i in values))values[i]=typeof initial==='function'?initial():initial;return[values[i],v=>values[i]=typeof v==='function'?v(values[i]):v];},
  useRef(initial){return refs[ri++]??=({current:initial});},useId:()=>String(++id),
  useEffect(fn,deps){const i=ei++,old=slots[i];if(!old||deps.some((v,j)=>!Object.is(v,old.deps[j])))effects.push({i,fn,deps});}};
 const context=vm.createContext({crypto:receiptCrypto,Map,Set,Date,JSON,Promise,TextEncoder,URLSearchParams,window:{addEventListener(){},removeEventListener(){}},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});
 const load=file=>{if(cache.has(file))return cache.get(file);const module={exports:{}};cache.set(file,module.exports);
  const source=readFileSync(new URL('../../components/unified/'+file,import.meta.url),'utf8')+(file==='u-learning-path.tsx'?'\nexport {PathUnitCard as TestPathUnitCard,LinkPathUnit as TestLinkPathUnit};':'');
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const require=name=>{
   if(name==='react')return react;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};
   if(name.endsWith('poju-i18n'))return{t:(key,vars={})=>key.replace(/\{(\w+)\}/g,(_,n)=>String(vars[n]??'{'+n+'}')),tx:s=>s};
   if(name.endsWith('u-api'))return{localDraftScope:(kind,key)=>scope+':'+kind+':'+key,newKey:()=>crypto.randomUUID(),async u(method,path,body,opts){const call={method,path,body:structuredClone(body),opts};if(method==='GET'&&path.startsWith('/operations/receipt?')){receiptCalls.push(call);return{state:'recorded',status:200};}calls.push(call);return caller(call);},useU(path){paths.push(path);return{data:path===null?null:dataFor(path),error:null,loading:false,reload:async()=>{}};}};
   if(name.endsWith('learning-path'))return logic;if(name.endsWith('skill-schema'))return{ENTRY_LABEL};if(name.endsWith('u-operation-journal'))return load('u-operation-journal.ts');if(name.endsWith('unified/operations'))return opsContracts;if(name.endsWith('u-shelf-write'))return load('u-shelf-write.ts');
   if(name.endsWith('u-kit'))return{ErrorBox:Stub,Loading:Stub,Empty:Stub,When:Stub,DemoBanner:Stub};
   if(name.endsWith('u-learner-context'))return{LearnerContextFields:Stub,emptyLearnerContext:()=>({goal:'',startingPoint:'',constraints:'',minutes:null}),hasLearnerContext:value=>Object.values(value).some(Boolean)};
   if(name.endsWith('.css'))return{};throw Error('Unexpected import '+name);
  };
  vm.runInContext('(function(require,module,exports){'+compiled+'\n})',context)(require,module,module.exports);cache.set(file,module.exports);return module.exports;
 };
 const api=load('u-learning-path.tsx');
 const find=p=>{const n=nodes(tree,p)[0];assert.ok(n,'Expected control');return n;};
 return{storage,calls,receiptCalls,paths,render(name,props){si=ri=ei=0;effects.length=0;tree=api[name](props);for(const {i,fn,deps}of effects){slots[i]?.cleanup?.();slots[i]={deps,cleanup:fn()};}return tree;},find,all:p=>nodes(tree,p),button:label=>find(n=>n.type==='button'&&text(n)===label),get text(){return text(tree);}};
}
const path={id:'path-one',version:4,title:'Research plan',goal:'Finish my own proposal',mode:'ordered',state:'active'};
const unit={id:'unit-one',target:{kind:'version',id:'version-one'},note:'Private stage note',skipped:null,hasLink:false,state:'not_started',locked:false,canStart:true,canContinue:false,plan:null,
 source:{title:'Research reading',description:'Own teaching source',version:'1.0.0',state:'available',builtin:false,href:'#/learn/version-one',tools:['form','artifact_check'],entries:[{kind:'has_work'},{kind:'blank'}]}};
const options={items:[{id:'saved-one',title:'Research reading',target:unit.target,canSelect:true},{id:'saved-two',title:'Proposal writing',target:{kind:'version',id:'version-two'},canSelect:true},{id:'saved-closed',title:'Unavailable',target:{kind:'share',id:'revoked'},canSelect:false}],collections:[],total:3};
{
 const storage=new Map(),calls=[],go=[];let drop=true,release;
 const caller=async call=>{calls.push(call);if(drop){await new Promise(resolve=>release=resolve);drop=false;throw Object.assign(Error('ack lost'),{code:'NETWORK'});}return{id:'path-new'};};
 let h=harness({storage,caller,dataFor:()=>options});const render=()=>h.render('PathBuilder',{onDone:id=>go.push(id)});render();eq(calls.length,0,'opening a builder does not start work');ok(h.button('创建学习路线').props.disabled,'empty selection cannot create a route');
 h.find(n=>n.type==='input'&&n.props.maxLength===160).props.onChange({target:{value:'My own path'}});h.all(n=>n.type==='input'&&n.props.type==='checkbox')[0].props.onChange({target:{checked:true}});render();h.all(n=>n.type==='input'&&n.props.type==='checkbox')[1].props.onChange({target:{checked:true}});render();
 ok(h.all(n=>n.type==='input'&&n.props.type==='checkbox')[2].props.disabled,'unavailable source cannot be selected');h.all(n=>n.type==='button'&&text(n)==='上移')[1].props.onClick();render();
 h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(calls.length,1,'rapid submits use one route operation');eq(calls[0].body.savedIds,['saved-two','saved-one'],'explicit stage order reaches API');eq(calls[0].path,'/learning-paths','builder creates a route rather than stage tasks');release();await flush();render();
 ok(h.find(n=>n.type==='input'&&n.props.maxLength===160).props.disabled,'unknown creation freezes original data');
 h=harness({storage,caller,dataFor:()=>options});render();eq(calls.length,1,'refresh never resends route creation');eq(h.find(n=>n.type==='input'&&n.props.maxLength===160).props.value,'My own path','pending route title remains visible');
 h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(h.receiptCalls.length,1,'recovery checks the original committed receipt before cached confirmation');eq(calls[1].opts.idem,calls[0].opts.idem,'creation confirmation retains original key');eq(calls[1].body,calls[0].body,'creation confirmation retains original stages');eq(go,['path-new'],'confirmed route opens once');
 const other=harness({storage,scope:'owner-b:real',dataFor:()=>options});other.render('PathBuilder',{onDone(){}});eq(other.find(n=>n.type==='input'&&n.props.maxLength===160).props.value,'','other accounts do not inherit route drafts');
}
{
 const calls=[];const h=harness({caller:async call=>{calls.push(call);return{id:path.id};},dataFor:()=>options});h.render('PathBuilder',{path:{...path,units:[unit]},onDone(){}});ok(h.all(n=>n.type==='input'&&n.props.type==='checkbox')[0].props.disabled,'the exact existing version cannot be appended twice');h.all(n=>n.type==='input'&&n.props.type==='checkbox')[1].props.onChange({target:{checked:true}});h.render('PathBuilder',{path:{...path,units:[unit]},onDone(){}});h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(calls[0].body,{version:4,savedIds:['saved-two']},'append sends only selection and CAS version');eq(calls[0].path,'/learning-paths/path-one/units','append stays within the existing route');
}
{
 const storage=new Map(),calls=[],go=[];let drop=true,reloads=0,current=unit,currentPath=path;
 const caller=async call=>{calls.push(call);if(drop){drop=false;throw Object.assign(Error('ack lost'),{code:'NETWORK'});}return{plan:{id:'own-work'}};};
 let h=harness({storage,caller});const render=()=>h.render('StartPathUnit',{path:currentPath,unit:current,reload:async()=>{reloads++;},go:href=>go.push(href)});render();ok(h.button('建立本阶段任务').props.disabled,'tool permission must be explicitly granted');eq(calls.length,0,'showing stage entry does not start a task');
 h.find(n=>n.type==='select').props.onChange({target:{value:'blank'}});h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});h.find(n=>typeof n.type==='function'&&'prefix'in n.props).props.onChange({goal:'Prepare my first proposal',startingPoint:'',constraints:'',minutes:null});render();h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();render();
 eq(calls[0].body,{version:4,entry:'blank',grantTools:['form','artifact_check'],learnerContext:{goal:'Prepare my first proposal',startingPoint:'',constraints:'',minutes:null}},'start contains selected entry, stage permissions and optional own context');ok(h.button('确认上次阶段开始结果'),'unknown start has explicit confirmation');
 currentPath={...path,version:5};current={...unit,canStart:false,hasLink:true,source:{...unit.source,state:'unavailable',tools:[],entries:[]}};h=harness({storage,caller});render();eq(calls.length,1,'refresh never auto-replays stage start');eq(h.find(n=>n.type==='select').props.value,'blank','unavailable source retains original pending entry');ok(h.all(n=>n.type==='option').some(n=>n.props.value==='blank'),'original entry remains visible when current source options disappear');ok(h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.checked,'original granted tools stay visible during recovery');
 h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(h.receiptCalls.length,1,'recovery checks the original committed receipt before cached confirmation');eq(calls[1].opts.idem,calls[0].opts.idem,'stage confirmation retains operation identity');eq(calls[1].body,calls[0].body,'stage confirmation retains original CAS and permissions');eq(calls.length,2,'confirmation never starts a later stage');eq(go,['#/act/own-work?learningPath=path-one'],'task retains return link to route');eq(reloads,1,'confirmed task reloads route once');
 const demo=harness({storage,scope:'owner-a:demo'});eq(demo.render('StartPathUnit',{path,currentPath,unit:current,reload:async()=>{},go(){}}),null,'example space does not inherit real pending start');
}
{
 const storage=new Map(),calls=[];let drop=true,current={path,units:[unit,{...unit,id:'unit-two',note:'Second note',source:{...unit.source,title:'Proposal'}}]};
 const caller=async call=>{calls.push(call);if(drop){drop=false;throw Object.assign(Error('ack lost'),{code:'NETWORK'});}return{id:path.id};};
 let h=harness({storage,caller});const render=()=>h.render('PathEditor',{data:current,reload:async()=>{}});render();h.find(n=>n.type==='input').props.onChange({target:{value:'Revised private path'}});render();h.all(n=>n.type==='button'&&text(n)==='上移')[1].props.onClick();render();h.all(n=>n.type==='button'&&text(n)==='移出路线')[1].props.onClick();render();h.button('保存路线调整').props.onClick();await flush();render();
 eq(calls[0].method,'PATCH','organizing route only patches its own record');eq(calls[0].body.units,[{id:'unit-two',note:'Second note'}],'editor sends only surviving stage IDs and private notes, not task mutations');
 current={path:{...path,version:5},units:[...current.units,{...unit,id:'unit-three',note:'New server stage'}]};h=harness({storage,caller});render();eq(h.find(n=>n.type==='input').props.value,'Revised private path','unknown edit visibly restores original title');h.button('确认上次路线操作结果').props.onClick();await flush();eq(calls[1].body.version,4,'changed server path version cannot rewrite pending CAS');eq(h.receiptCalls.length,1,'recovery checks the original committed receipt before cached confirmation');eq(calls[1].opts.idem,calls[0].opts.idem,'edit recovery retains original key');eq(calls[1].body,calls[0].body,'edit recovery never absorbs new server stages');
 const unsent=new Map();let old=harness({storage:unsent});old.render('PathEditor',{data:{path,units:[unit]},reload:async()=>{}});old.find(n=>n.type==='input').props.onChange({target:{value:'Older unsent draft'}});old.render('PathEditor',{data:{path,units:[unit]},reload:async()=>{}});
 const fresh=harness({storage:unsent});fresh.render('PathEditor',{data:current,reload:async()=>{}});fresh.button('保存路线调整').props.onClick();await flush();eq(fresh.calls[0].body.version,4,'old unsent drafts retain their original version for server conflict protection');
}
{
 const storage=new Map(),calls=[];let drop=true,current=unit;
 const caller=async call=>{calls.push(call);if(drop){drop=false;throw Object.assign(Error('ack lost'),{code:'NETWORK'});}return{id:path.id};};
 let h=harness({storage,caller});const render=()=>h.render('TestPathUnitCard',{path,unit:current,index:0,reload:async()=>{},go(){}});render();h.find(n=>n.type==='textarea').props.onChange({target:{value:'Waiting for my equipment'}});render();h.button('记录跳过，不记为完成').props.onClick();await flush();h=harness({storage,caller});render();eq(h.find(n=>n.type==='textarea').props.value,'Waiting for my equipment','unknown skip reason is visible after refresh');h.button('确认上次阶段操作结果').props.onClick();await flush();eq(calls[1].body,calls[0].body,'skip recovery keeps the reason and original version');eq(h.receiptCalls.length,1,'recovery checks the original committed receipt before cached confirmation');eq(calls[1].opts.idem,calls[0].opts.idem,'skip recovery keeps original operation key');ok(!('state'in calls[0].body),'skipping cannot be submitted as task completion');
}
{
 const storage=new Map(),calls=[];let drop=true,current=unit;
 const caller=async call=>{calls.push(call);if(drop){drop=false;throw Object.assign(Error('ack lost'),{code:'NETWORK'});}return{id:path.id};};
 let h=harness({storage,caller,dataFor:()=>({plans:[{id:'own-existing',title:'My work',state:'active'}]})});const render=()=>h.render('TestLinkPathUnit',{path,unit:current,reload:async()=>{}});render();ok(h.paths.every(p=>p===null),'candidates are loaded only when requested');h.find(n=>n.type==='details').props.onToggle({currentTarget:{open:true}});render();ok(h.paths.at(-1).endsWith('/candidates'),'opening association loads existing task candidates');h.find(n=>n.type==='select').props.onChange({target:{value:'own-existing'}});render();h.button('关联此任务').props.onClick();await flush();
 current={...unit,hasLink:true};h=harness({storage,caller,dataFor:()=>({plans:[]})});render();eq(h.find(n=>n.type==='select').props.value,'own-existing','unknown link survives even if its candidate is no longer listed');ok(h.all(n=>n.type==='option').some(n=>n.props.value==='own-existing'),'pending link stays visibly identifiable after its candidate disappears');h.button('确认上次阶段操作结果').props.onClick();await flush();eq(calls[1].body,calls[0].body,'link recovery never selects a different task');eq(h.receiptCalls.length,1,'recovery checks the original committed receipt before cached confirmation');eq(calls[1].opts.idem,calls[0].opts.idem,'link recovery retains original operation key');
}
console.log(JSON.stringify({passed:true,checks,browserAutomation:false,realProviderCalls:0,networkRequests:0,productionWrites:0}));
