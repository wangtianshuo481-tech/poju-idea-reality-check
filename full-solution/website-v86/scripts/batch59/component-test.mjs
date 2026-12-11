import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {webcrypto} from 'node:crypto';
const {tableGrid,gridText}=await import('../../lib/unified/table-grid.ts'),{parseTable}=await import('../../lib/unified/table-check.ts'),{learningEvidence}=await import('../../lib/unified/learning-evidence.ts'),{recoveryPath}=await import('../../lib/unified/operations.ts'),{LANGS}=await import('../../lib/i18n/core.ts');
let checks=0;const plain=v=>v===undefined?null:JSON.parse(JSON.stringify(v)),eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const text=v=>Array.isArray(v)?v.map(text).join(''):v&&typeof v==='object'?text(v.props?.children):String(v??''),nodes=v=>Array.isArray(v)?v.flatMap(nodes):v&&typeof v==='object'?[v,...nodes(v.props?.children)]:[];
function mount(file,name,props,transport={}){
 const slots=[],effects=[],storage=new Map(),calls=[],cache=new Map();let slot=0,tree,key=0;
 const scope=(kind,id)=>'poju:'+kind+':b59-owner:real:'+id;
 const hooks={useState(v){const i=slot++;if(!(i in slots))slots[i]=typeof v==='function'?v():v;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},useRef(v){const i=slot++;return slots[i]??={current:v};},useId:()=>String(slot++),useEffect(fn,deps=[]){const i=slot++,old=slots[i];if(!old||deps.some((v,j)=>v!==old.deps[j])){slots[i]={deps};effects.push(fn);}}};
 const jsx=(type,props)=>({type,props}),noop=()=>null;
 const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const api={localDraftScope:scope,newKey:()=> 'component-operation-'+(++key),currentProduct:()=> 'poju',u:async(method,path,body,opt)=>{calls.push({method,path,body,opt});return transport.u?.(method,path,body,opt);},readStoredPdf:async(...args)=>transport.readStoredPdf?.(...args),useU:path=>({data:transport.responses?.[path]??null,error:null,loading:false,reload:async()=>{}})};
 const stubs={react:hooks,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({},{get:()=>noop}),'../poju/poju-i18n':{t:(s,p={})=>s.replace(/\{(\w+)\}/g,(_,k)=>p[k]??''),tx:s=>s,keep:s=>s,currentLang:()=> 'zh'},'./u-api':api,'./u-kit':{ErrorBox:noop},'../../lib/unified/operations':{recoveryPath},'../../lib/unified/table-grid':{tableGrid,gridText},'../../lib/unified/table-check':{parseTable},'../../lib/unified/learning-evidence':{learningEvidence},'../../lib/i18n/core':{LANGS}};
 stubs['./poju-i18n']=stubs['../poju/poju-i18n'];
 function load(file){if(cache.has(file))return cache.get(file);const out={};cache.set(file,out);const source=ts.transpileModule(readFileSync(new URL('../../components/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext('(function(require,exports){'+source+'})',{localStorage,crypto:webcrypto,TextEncoder,Date,JSON,Set,Map,Error,URLSearchParams})(key=>{if(stubs[key])return stubs[key];if(key==='./u-shelf-write')return load('unified/u-shelf-write.ts');if(key==='./u-operation-journal')return load('unified/u-operation-journal.ts');return{};},out);return out;}
 const component=load(file)[name];const render=()=>{slot=0;tree=component(props);for(const e of effects.splice(0))e();};render();render();return{render,props,calls,storage,api,all:p=>nodes(tree).filter(p),find:p=>nodes(tree).find(p),button:s=>nodes(tree).find(n=>n.type==='button'&&text(n)===s),text:()=>text(tree)};
}
{
 let value='';const h=mount('unified/u-table-editor.tsx','TableEditor',{id:'grid',label:'表',value,onChange:v=>{value=v;h.props.value=v;},rule:{type:'table_format',columns:[{name:'sample'},{name:'note'}]}});
 h.find(n=>n.type==='input'&&n.props.id==='grid').props.onChange({target:{value:'A,1'}});h.render();eq(tableGrid(value).rows,[['sample','note'],['A,1','']]);h.all(n=>n.type==='input').at(-1).props.onChange({target:{value:'quoted "value"\nnext line'}});h.render();eq(tableGrid(value).rows[1][1],'quoted "value"\nnext line');ok(value.includes('"A,1"'));const before=value;h.render();eq(value,before,'rendering does not rewrite draft');
 h.props.value='id,note\nA,"broken';h.render();ok(h.find(n=>n.type==='textarea'),'malformed CSV remains editable as raw text');eq(h.find(n=>n.type==='textarea').props.value,h.props.value);eq(tableGrid('id,note\na,"two\nlines"\nb,three').lines,[1,2,4],'visible row numbers match exact source feedback lines');const preserved='id,note\n1,2,extra';eq(tableGrid(preserved).problem,true,'extra cells never silently dropped');
 const round=[['id','note'],['a','مرحبا, नमस्ते\n"ไทย"']];eq(tableGrid(gridText(round)).rows,round,'multilingual matrix roundtrip');
}
{
 const seen=[],h=mount('poju/poju-language-choices.tsx','LanguageChoices',{searchLabel:'Search',noResults:'Empty',pending:null,onChoose:l=>seen.push(l)});
 h.find(n=>n.type==='input').props.onChange({target:{value:'日语'}});h.render();eq(h.all(n=>n.type==='button').length,1);h.all(n=>n.type==='button')[0].props.onClick();eq(seen,['ja']);h.find(n=>n.type==='input').props.onChange({target:{value:'英语'}});h.render();h.all(n=>n.type==='button')[0].props.onClick();eq(seen,['ja','en']);
}
{
 let receipt=false,posts=0,done=0;const imported=[];
 const tr={u:async(method,path,body,opt)=>{if(path.startsWith('/operations/receipt'))return{state:receipt?'recorded':'not_found',status:receipt?200:undefined};if(path==='/materials/from-url'){posts++;if(posts===1)throw Object.assign(new Error('lost ACK'),{code:'NETWORK',status:0});return{material:{id:'url-doc',title:'Page',license:'own_work'},needsBrowserText:false};}throw Error(path);}};
 const h=mount('unified/u-shell.tsx','UrlImport',{license:'own_work',onDone:()=>done++,onImported:id=>imported.push(id)},tr);h.find(n=>n.type==='input').props.onChange({target:{value:'https://example.org/source'}});h.render();await h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.render();eq(posts,1);ok(h.button('确认上次操作结果'));await h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.render();eq(posts,1,'not-found receipt never resends URL creation');receipt=true;await h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.render();eq(posts,2,'known committed operation reads the exact immutable response');eq(h.calls.filter(c=>c.path==='/materials/from-url').map(c=>c.opt.idem),['component-operation-1','component-operation-1']);eq(imported,['url-doc']);eq(done,1);
}
{
 let reads=0,creates=0,processes=0;const imported=[],m={id:'pdf-doc',title:'Paper',mime:'application/pdf',license:'own_work',source:{url:'https://example.org/p.pdf'},parse:{state:'uploaded'}};
 const tr={readStoredPdf:async(mat,extract,key,write)=>{reads++;if(reads===1)throw Error('local extraction interrupted');return write({text:'real extracted fixture',pages:[],truncated:false});},u:async(method,path)=>{if(path==='/materials/from-url'){creates++;return{material:m,needsBrowserText:true};}if(path==='/materials/pdf-doc')return{material:m};if(path==='/materials/pdf-doc/process'){processes++;if(processes===1)throw Object.assign(new Error('lost process ACK'),{code:'NETWORK',status:0});return{jobId:'parse-job'};}if(path.startsWith('/operations/receipt'))return{state:'recorded',status:200};throw Error(path);}};
 const h=mount('unified/u-shell.tsx','UrlImport',{license:'own_work',onDone(){},onImported:id=>imported.push(id)},tr);h.find(n=>n.type==='input').props.onChange({target:{value:'https://example.org/p.pdf'}});h.render();await h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.render();eq(creates,1);ok([...h.storage.keys()].some(k=>k.includes('url-import-pdf')),'saved material survives extraction failure');await h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.render();eq(reads,2);eq(processes,1);await h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.render();eq(creates,1,'PDF retry never creates another material');eq(reads,2,'uncertain parse is recovered without repeating extraction');eq(processes,2);eq(imported,['pdf-doc']);ok(new Set(h.calls.filter(c=>c.path==='/materials/pdf-doc/process').map(c=>c.opt.idem)).size===1,'recovery retains the same parse operation key');
}
{
 const e=learningEvidence([{id:'s',teaching:{},attempts:[{id:'a1',teachingEvidence:{task:'independent',status:'first_without_requested_support',scope:'platform_requests_only'}},{id:'a2',teachingEvidence:{task:'independent',status:'supported'}},{id:'a3',aiDrafted:true}]}]);eq(e.independentAttempts,1);eq(e.assistedAttempts,2);eq(e.learningEffect,'not_measured');ok(!JSON.stringify(e).includes('mastered'));
}
console.log(JSON.stringify({passed:true,checks,actualCallbacks:true,browser:false,realProviderCalls:0,productionWrites:0}));
