// Actual component callbacks with disposable hooks. Internal check, not browser/user acceptance.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a===undefined?null:JSON.parse(JSON.stringify(a)),b===undefined?null:b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const text=v=>Array.isArray(v)?v.map(text).join(''):v&&typeof v==='object'?text(v.props?.children):String(v??'');
const nodes=v=>Array.isArray(v)?v.flatMap(nodes):v&&typeof v==='object'?[v,...nodes(v.props?.children)]:[];
function host(name,props={},responses={}){
 let slot=0,tree;const state=[],effects=[],queries=[],calls=[],writes=[],storage=new Map(),events=[];
 const status={busy:false,uncertain:false,error:null};
 const hooks={useState(v){const i=slot++;if(!(i in state))state[i]=typeof v==='function'?v():v;return[state[i],v=>state[i]=typeof v==='function'?v(state[i]):v];},useId:()=>String(slot++),useRef(v){const i=slot++;return state[i]??={current:v};},useEffect(fn,deps){const i=slot++,old=state[i];if(!old||deps.some((v,j)=>v!==old.deps[j])){state[i]={deps};effects.push(fn);}}};
 const jsx=(type,props)=>({type,props}),icon=()=>null;
 const reload=async()=>{},api={localDraftScope:(kind,id)=>'owner:real:'+kind+':'+id,useU:path=>{queries.push(path);return{data:responses[path]??null,error:null,reload,loading:false};},u:async(method,path,body)=>{calls.push({method,path,body});return responses[path]??{};}};
 const modules={react:hooks,'react/jsx-runtime':{jsx,jsxs:jsx},'../poju/poju-i18n':{t:s=>s,tx:s=>s},'./u-api':api,'./u-kit':{ErrorBox:icon,Loading:icon,When:icon},'./u-shelf-write':{useShelfWrite:()=>({...status,run:async request=>{writes.push(request);return{changed:1,version:10};}})}};
 const out={},code=ts.transpileModule(readFileSync(new URL('../../components/unified/u-workspace-continuity.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext('(function(require,exports){'+code+'})',{window:{dispatchEvent:event=>events.push(event)},Event,CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail;}},URLSearchParams,JSON,Date,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}})(key=>key.endsWith('.css')?{}:modules[key],out);
 const render=()=>{slot=0;tree=out[name](props);for(const effect of effects.splice(0))effect();};render();render();
 return{render,queries,calls,writes,status,storage,responses,events,find:p=>nodes(tree).find(p),all:p=>nodes(tree).filter(p),button:label=>nodes(tree).find(n=>n.type==='button'&&text(n)===label),get text(){return text(tree);}};
}
{
 const selected=[],thread='history-task',base='/workspace/conversations/'+thread+'?q=',first={messages:[{id:'old-001',question:'Old question',askedAt:'2026-01-01',answer:{explanation:'Read only answer'},deliverables:[{title:'Original old work'}]}],nextCursor:'stable-old-cursor'};
 const h=host('TaskHistory',{thread,onArtifact:async(...args)=>selected.push(args)},{[base]:first,[base+'&cursor=stable-old-cursor']:{messages:[],nextCursor:null}});
 h.storage.set('current-input','Unfinished user writing');h.find(n=>n.type==='details').props.onToggle({currentTarget:{open:true}});h.render();ok(h.text.includes('Old question'));
 const paging=h.find(n=>typeof n.type==='function'&&n.type.name==='PageButtons');paging.props.onChange(['stable-old-cursor']);h.render();ok(h.queries.includes(base+'&cursor=stable-old-cursor'));
 h.find(n=>typeof n.type==='function'&&n.type.name==='SearchForm').props.onSearch('search phrase');h.render();ok(h.queries.includes('/workspace/conversations/history-task?q=search%20phrase'));eq(h.storage.get('current-input'),'Unfinished user writing');eq(h.writes,[]);eq(h.calls,[],'history is GET-only');
 h.responses['/workspace/conversations/history-task?q=search%20phrase']=first;h.render();await h.find(n=>n.type==='button'&&text(n).startsWith('打开草稿')).props.onClick();eq(selected,[['old-001',0]],'locates same immutable message/index');
}
{
 let changed=0;const h=host('TaskCollaborators',{thread:'t',onChanged:()=>changed++},{'/workspace/conversations/t/selves':{version:9,selected:[]},'/selves':{selves:[{id:'s1',name:'Evidence reviewer',roleText:'复核',purpose:'Separate facts',state:'active'},{id:'paused',name:'Paused role',state:'paused'}]}});
 ok(!h.text.includes('Paused role'),'paused self cannot be selected');h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});h.render();await h.button('确认保存这次调整').props.onClick();eq(h.writes[0],{method:'POST',path:'/workspace/conversations/t/selves',body:{version:9,selfIds:['s1']}});await new Promise(setImmediate);eq(changed,1);ok(!h.writes.some(w=>w.path==='/workspace/start'||w.path==='/guidance/start'),'collaboration never creates another task');
 h.status.uncertain=true;h.render();eq(h.find(n=>n.type==='fieldset').props.disabled,true);await h.button('确认上次保存结果').props.onClick();eq(h.writes.at(-1),undefined,'unknown write goes through original receipt recovery');
}
{
 const actions=[{id:'a',key:'t/a',thread:'t',project:'Research',projectState:'active',title:'Evidence',state:'active',minutes:60,deadline:'',dependsOn:null}];
 const preview={hash:'a'.repeat(64),before:180,after:60,minutes:90,canApply:true,changed:1,actions:[{...actions[0],afterState:'active'}]};
 const h=host('WorkspaceArrangement',{}, {'/workspace/arrangement':{minutes:180,dependencies:[],actions},'/workspace/arrangement/preview':preview});
 h.find(n=>n.type==='input'&&n.props.type==='number').props.onChange({target:{value:'90'}});h.render();await h.button('预览变化与影响').props.onClick();await new Promise(setImmediate);h.render();eq(h.calls[0],{method:'POST',path:'/workspace/arrangement/preview',body:{minutes:90,keep:[],dependencies:[]}});eq(h.writes,[],'preview does not apply');
 h.button('取消').props.onClick();h.render();eq(h.writes,[],'cancel preserves the plan');await h.button('预览变化与影响').props.onClick();await new Promise(setImmediate);h.render();await h.button('确认保存这次调整').props.onClick();eq(h.writes[0].body,{minutes:90,keep:[],dependencies:[],hash:preview.hash});await new Promise(setImmediate);ok(h.events.some(e=>e.type==='poju:task-history-changed'));
}
console.log(JSON.stringify({passed:true,checks,actualComponentCallbacks:true,realModelCalls:0,networkRequests:0,productionWrites:0,browserAcceptance:false}));
