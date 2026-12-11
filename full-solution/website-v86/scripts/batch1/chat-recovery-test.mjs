import * as productBrand from '../../lib/product-brand.ts';
import {receiptCrypto} from '../batch1/recovery-receipt-fixture.mjs';
import * as opsContracts from '../../lib/unified/operations.ts';
// Actual React event handlers with isolated hook/storage fixtures. No browser, network or production records.
import '../b34/ts-hooks.mjs';import assert from 'node:assert/strict';import ts from 'typescript';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const sourceReviewContracts=await import('../../lib/unified/source-review.ts');
const mergeContracts=await import('../../lib/unified/workspace-merge.ts');
const workspaceFileExports=await import('../../lib/workspace-file-export.ts');
const contracts=await import('../../lib/unified/student-admissions.ts'),agentContracts=await import('../../lib/unified/student-agent.ts'),deliveryContracts=await import('../../lib/unified/workspace-delivery.ts');
let checks=0;const plain=x=>JSON.parse(JSON.stringify(x)),eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},flush=async()=>{for(let i=0;i<12;i++)await new Promise(setImmediate);};
const until=async test=>{const end=Date.now()+5000;while(!test()&&Date.now()<end)await new Promise(r=>setTimeout(r,5));assert.ok(test(),'asynchronous export completed');};
const nodes=(n,p)=>n==null||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>nodes(x,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)],text=n=>n==null||typeof n==='boolean'?'':Array.isArray(n)?n.map(text).join(''):typeof n==='object'?text(n.props?.children):String(n);
function host({storage=new Map(),scope='owner-a:real',caller=async()=>({}),receiptCaller=async()=>({state:'recorded',status:200}),responses={},storageFailure=false}={}){let si=0,ri=0,ei=0,states=[],refs=[],effects=[],tree,currentProps;const copies=[],downloads=[],urls=new Map();const calls=[],receiptCalls=[],timers=new Map(),reloads=[],closed=[],components={},cache=new Map();const React={useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],x=>states[i]=typeof x==='function'?x(states[i]):x];},useRef(v){return refs[ri++]??={current:v};},useEffect(fn,deps){const i=ei++;if(!effects[i]||deps.some((d,j)=>!Object.is(d,effects[i].deps[j])))effects[i]={fn,deps,pending:true};}};const icon=()=>null,jsx=(type,props)=>({type,props}),localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(storageFailure)throw Error('storage full');storage.set(k,v);},removeItem:k=>storage.delete(k)},window={location:{hash:''},addEventListener(){},removeEventListener(){},dispatchEvent(){}};
 const navigator={clipboard:{writeText:async text=>copies.push(text)}},document={body:{appendChild(){}},createElement:()=>({click(){downloads.push({name:this.download,blob:urls.get(this.href)});},remove(){}}),getElementById:()=>({focus(){}})},FakeURL=class extends URL{static createObjectURL(blob){const id='blob:fixture-'+urls.size;urls.set(id,blob);return id;}static revokeObjectURL(id){urls.delete(id);}};
 const load=f=>{if(cache.has(f))return cache.get(f);const module={exports:{}},src=readFileSync(new URL('../../'+f,import.meta.url),'utf8'),code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext('(function(require,module,exports){'+code+'})',{crypto:receiptCrypto,TextEncoder,URLSearchParams,Event,window,localStorage,Date,JSON,Error,navigator,document,Blob,URL:FakeURL,setTimeout:(fn,ms)=>ms===60000?0:setTimeout(fn,ms),clearTimeout,confirm:()=>true,setInterval:fn=>{const id=timers.size+1;timers.set(id,fn);return id;},clearInterval:id=>timers.delete(id)})(name=>{
  if(name.endsWith('unified/source-review'))return sourceReviewContracts;if(name.endsWith('product-brand'))return productBrand;if(name==='react')return React;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};if(name==='lucide-react')return new Proxy({},{get:()=>icon});if(name.endsWith('poju-i18n'))return{t:(k,vars={})=>k.replace(/\{(\w+)\}/g,(_,key)=>vars[key]??''),tx:k=>k};if(name.endsWith('unified/student-admissions'))return contracts;if(name.endsWith('unified/student-agent'))return agentContracts;
  if(name.endsWith('u-api'))return{localDraftScope:(kind,id)=>scope+':'+kind+':'+id,newKey:()=> 'original-operation-0001',u:async(method,path,body,opts)=>{const call={method,path,body:plain(body??null),opts};if(method==='GET'&&path.startsWith('/operations/receipt?')){receiptCalls.push(call);return receiptCaller(call);}calls.push(call);return caller(call);},useU:path=>({data:responses[path]??responses[path?.split('?')[0]]??(path==='/materials'?{materials:[]}:null),error:null,loading:false,reload:async()=>reloads.push(path)})};
  if(name.endsWith('workspace-merge'))return mergeContracts;if(name.endsWith('u-workspace-continuity'))return{TaskHistory:icon};
  if(name.endsWith('workspace-delivery'))return deliveryContracts;if(name.endsWith('workspace-file-export'))return workspaceFileExports;if(name.endsWith('u-artifact-delivery'))return load('components/unified/u-artifact-delivery.tsx');if(name.endsWith('u-artifact-store'))return load('components/unified/u-artifact-store.ts');if(name.endsWith('u-operation-journal'))return load('components/unified/u-operation-journal.ts');if(name.endsWith('unified/operations'))return opsContracts;if(name.endsWith('u-shelf-write'))return load('components/unified/u-shelf-write.ts');
  if(name.endsWith('u-navigation-guard'))return{registerNavigationGuard:()=>()=>{},canNavigateWithinWorkspace:()=>true};if(name.endsWith('u-add-reference'))return{workspaceSelectionKey:()=>scope+':workspace:selected-plan'};if(name.endsWith('u-service-recovery'))return{ServiceRecovery:()=>null};if(name.endsWith('u-kit'))return{ErrorBox:icon,Loading:icon,When:icon};if(name.endsWith('.css'))return{};
  for(const [suffix,n]of [['u-task-evidence','TaskEvidenceCitation'],['u-workspace-exploration','TaskExploration'],['u-agent-setup','BudgetQuickSetup'],['u-student-profile','StudentProfileForm'],['u-student-chat','StudentChat'],['u-guide','GuidePlan'],['u-shell','SettingsPage']])if(name.endsWith(suffix)){components[n]??=function Placeholder(){};return{[n]:components[n]};}throw Error(name);
 },module,module.exports);cache.set(f,module.exports);return module.exports;};let component;
 return{setScope(value){scope=value;},calls,receiptCalls,copies,downloads,storage,reloads,timers,components,closed,render(file,name,props){component=load(file)[name];currentProps=props;return this.rerender();},rerender(){si=ri=ei=0;tree=component(currentProps);for(const e of effects)if(e.pending){e.pending=false;e.fn();}return tree;},all:p=>nodes(tree,p),find:p=>nodes(tree,p)[0],button(label){return nodes(tree,n=>n.type==='button'&&text(n)===label)[0];},get text(){return text(tree);}};
}

const file='components/unified/u-student-chat.tsx',path='/workspace/conversations/general',scope='owner-a:real:student-chat:general';
const props={thread:'general',title:'Synthetic recovery test',profileVersion:2,health:{configured:true,priced:true,budgeted:true},onBudget(){},onFiles(){}};
const frozen={key:'original-chat-operation',at:Date.now(),body:{text:'Original question, keep my edits',profileVersion:1}};
const saved=()=>new Map([[scope+':pending',JSON.stringify(frozen)],[scope,JSON.stringify({text:frozen.body.text,at:Date.now()})]]);
const responses=()=>({[path]:{messages:[]},[path+'/artifacts']:{items:[],nextOffset:null}});
const submit=h=>h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});

// All uncertain receipt states, including a read error, leave the original request untouched and make zero POSTs.
for(const receipt of [{state:'not_found'},{state:'processing'},{state:'unknown'},{state:'recorded'},{state:'recorded',status:503},null]){
 const storage=saved(),h=host({storage,responses:responses(),receiptCaller:async()=>{if(receipt===null)throw Object.assign(Error('synthetic receipt outage'),{code:'NETWORK',status:0});return receipt;}});
 h.render(file,'StudentChat',props);submit(h);await flush();h.rerender();
 eq(h.calls,[],'unconfirmed receipt never sends the original operation again');eq(h.receiptCalls.length,1);eq(JSON.parse(storage.get(scope+':pending')).body,frozen.body);eq(h.find(n=>n.props?.id==='sa-question').props.value,frozen.body.text);
 ok(h.button('确认上次发送结果'),'unknown request stays visibly recoverable');
}

// Unlike an ordinary local draft, an unconfirmed operation never expires after seven days.
{
 const at=Date.now()-8*86400000,old={...frozen,at},storage=new Map([[scope+':pending',JSON.stringify(old)],[scope,JSON.stringify({text:'Expired ordinary draft',at})]]);
 const h=host({storage,responses:responses(),receiptCaller:async()=>({state:'not_found'})});h.render(file,'StudentChat',props);
 eq(h.find(n=>n.props?.id==='sa-question').props.value,frozen.body.text,'expired ordinary draft does not hide the unconfirmed original request');
 ok(h.button('确认上次发送结果'));submit(h);await flush();h.rerender();eq(h.calls,[],'an eight-day-old unknown request only checks its receipt');eq(h.receiptCalls.length,1);
 eq(new URL('https://fixture.test'+h.receiptCalls[0].path).searchParams.get('key'),frozen.key);eq(JSON.parse(storage.get(scope+':pending')),old,'confirmation retains the original key, body and timestamp');
}

// Corrupt or invalid pending records remain intact and block a new operation, even when a valid draft is present.
for(const raw of ['broken JSON','null',JSON.stringify({...frozen,key:'short'}),JSON.stringify({...frozen,body:null}),JSON.stringify({...frozen,body:{text:'Invalid version',profileVersion:-1}}),JSON.stringify({...frozen,at:1.5}),JSON.stringify({...frozen,body:{text:'x'.repeat(4001),profileVersion:1}})]){
 const text='Keep this newer local input',storage=new Map([[scope+':pending',raw],[scope,JSON.stringify({text,at:Date.now()})]]),h=host({storage,responses:responses()});
 h.render(file,'StudentChat',props);submit(h);await flush();h.rerender();eq(h.calls,[],'invalid pending data cannot be overwritten with a new POST');eq(h.receiptCalls,[],'invalid metadata is not sent as a receipt query');eq(storage.get(scope+':pending'),raw);eq(h.find(n=>n.props?.id==='sa-question').props.value,text);
 ok(h.find(n=>n.props?.error?.code==='STATE_CONFLICT'),'blocked storage conflict is visible');
}

// Another tab's pending request appearing after the initial render cannot be overwritten by the first submission.
{
 const storage=new Map(),h=host({storage,responses:responses()});h.render(file,'StudentChat',props);h.find(n=>n.props?.id==='sa-question').props.onChange({target:{value:'New local draft before another tab submits'}});h.rerender();
 const other={...frozen,key:'other-tab-operation',body:{text:'Another tab original request',profileVersion:1}},raw=JSON.stringify(other);storage.set(scope+':pending',raw);submit(h);await flush();h.rerender();
 eq(h.calls,[]);eq(h.receiptCalls,[]);eq(storage.get(scope+':pending'),raw,'another tab retains its original operation');eq(h.find(n=>n.props?.id==='sa-question').props.value,'New local draft before another tab submits');ok(h.find(n=>n.props?.error?.code==='STATE_CONFLICT'));
}

// A committed receipt only reads the original cached response, even when the current profile version has changed.
{
 const storage=saved(),h=host({storage,responses:responses(),caller:async()=>({messageId:'original-message',state:'queued'})});
 h.render(file,'StudentChat',props);submit(h);await flush();h.rerender();
 eq(h.receiptCalls.length,1);eq(h.calls.length,1);eq(h.calls[0],{method:'POST',path,body:frozen.body,opts:{idem:frozen.key}});ok(!storage.has(scope+':pending'));
 eq(h.find(n=>n.props?.id==='sa-question').props.value,'','an unchanged submitted question may clear after confirmation');
}

// A first submission whose network result is unknown is never automatically sent again on the next attempt.
{
 const storage=new Map(),h=host({storage,responses:responses(),caller:async()=>{throw Object.assign(Error('synthetic connection lost'),{code:'NETWORK',status:0});},receiptCaller:async()=>({state:'not_found'})});
 h.render(file,'StudentChat',props);h.find(n=>n.props?.id==='sa-question').props.onChange({target:{value:'Keep first-attempt input'}});h.rerender();submit(h);await flush();h.rerender();const original=h.calls[0];
 submit(h);await flush();h.rerender();eq(h.calls.length,1,'only the first explicit submission dispatches a POST');eq(h.receiptCalls.length,1);eq(JSON.parse(storage.get(scope+':pending')).key,original.opts.idem);eq(JSON.parse(storage.get(scope+':pending')).body,original.body);
}

// Changed account scope between GET dispatch and its response prevents the cached-response POST as well.
{
 const storage=saved();let h;h=host({storage,responses:responses(),receiptCaller:async()=>{h.setScope('other-owner:real');return{state:'recorded',status:200};}});
 h.render(file,'StudentChat',props);submit(h);await flush();eq(h.receiptCalls.length,1);eq(h.calls,[]);eq(JSON.parse(storage.get(scope+':pending')).key,frozen.key);
}

// A newer local draft or edits entered in another tab survive confirmation of an older submitted request.
for(const timing of ['already-newer','during-confirmation']){
 const storage=saved(),newer='Newer manual input must remain';if(timing==='already-newer')storage.set(scope,JSON.stringify({text:newer,at:Date.now()}));
 const h=host({storage,responses:responses(),caller:async()=>{if(timing==='during-confirmation')storage.set(scope,JSON.stringify({text:newer,at:Date.now()}));return{messageId:'original-message',state:'queued'};}});
 h.render(file,'StudentChat',props);submit(h);await flush();h.rerender();eq(h.calls[0].body,frozen.body);eq(h.find(n=>n.props?.id==='sa-question').props.value,newer);eq(JSON.parse(storage.get(scope)).text,newer);ok(!storage.has(scope+':pending'));
}

// Source-change review returns to the current composer and never overwrites or silently submits unsent work.
{
 const thread='source-review-task',taskPath='/workspace/conversations/'+thread,taskScope='owner-a:real:student-chat:'+thread,request=sourceReviewContracts.sourceReviewRequest('original-turn');
 function fixture(question,{pending=false,revision=false,caller}={}){
  const storage=new Map([[taskScope,JSON.stringify({text:question,at:Date.now()})],[taskScope+':view',JSON.stringify({view:'materials',at:Date.now()})]]);let materialControls,methodControls;
  if(pending)storage.set(taskScope+':pending',JSON.stringify({key:'source-review-pending-operation',at:Date.now(),body:{text:question,profileVersion:0}}));
  if(revision)storage.set(taskScope+':revision-target',JSON.stringify({value:{title:'Revision already in progress',target:{messageId:'existing-turn',index:0,baseVersion:0,originHash:'a'.repeat(64)}},at:Date.now()}));
  const h=host({storage,...(caller?{caller}:{}),responses:{[taskPath]:{messages:[],materials:[]},[taskPath+'/artifacts']:{items:[],nextOffset:null}}});
  h.render(file,'StudentChat',{...props,thread,profileVersion:0,personalProject:true,renderMaterials:c=>{materialControls=c;return null;},renderMethods:c=>{methodControls=c;return null;}});h.rerender();return{h,storage,material:()=>materialControls,method:()=>methodControls,question:()=>h.find(n=>n.props?.id==='sa-question').props.value};
 }
 const before='未发送原稿\n日本語と العربية 123',f=fixture(before);eq(f.question(),before);ok(typeof f.material().onSourceReview==='function');ok(f.material().onSourceReview===f.method().onSourceReview,'materials and methods use the same guarded composer action');eq(f.h.calls,[],'opening source views does not submit a review');
 // Even an already-created callback appends to the newest controlled input through questionRef.
 const review=f.material().onSourceReview,newer=before+'\n更晚输入';f.h.find(n=>n.props?.id==='sa-question').props.onChange({target:{value:newer}});f.h.rerender();review('original-turn');f.h.rerender();eq(f.question(),newer+'\n\n'+request);eq(JSON.parse(f.storage.get(taskScope)).text,newer+'\n\n'+request);eq(JSON.parse(f.storage.get(taskScope+':view')).view,'chat');eq(f.h.calls,[],'review click only prepares an editable composer draft');eq(f.h.receiptCalls,[]);
 const empty=fixture('');empty.material().onSourceReview('original-turn');empty.h.rerender();eq(empty.question(),request,'empty composer has no added separator');
 // Inspect actual JSX ancestor hidden attributes: a notice in the old hidden results panel is not visible.
 function visibleAlerts(h){function walk(n,hidden=false){if(n==null||typeof n!=='object')return[];if(Array.isArray(n))return n.flatMap(v=>walk(v,hidden));const blocked=hidden||n.props?.hidden===true||n.props?.['aria-hidden']===true;return[...(!blocked&&n.props?.role==='alert'?[text(n)]:[]),...walk(n.props?.children,blocked)];}return walk(h.find(()=>true));}
 for(const state of [{pending:true},{revision:true}]){const f=fixture(before,state),pendingBefore=f.storage.get(taskScope+':pending'),revisionBefore=f.storage.get(taskScope+':revision-target');f.material().onSourceReview('original-turn');f.h.rerender();eq(f.question(),before,'pending/revision work cannot be replaced by source review');eq(f.storage.get(taskScope+':pending')??null,pendingBefore??null);eq(f.storage.get(taskScope+':revision-target')??null,revisionBefore??null);eq(f.h.calls,[]);ok(visibleAlerts(f.h).includes('请先结束当前修改或确认上次操作，再核对来源变化。'),'pending/revision refusal is visible from the current materials panel');eq(JSON.parse(f.storage.get(taskScope+':view')).view,'materials','refusal preserves the current panel');}
 const exact=fixture('x'.repeat(4000-2-request.length));exact.material().onSourceReview('original-turn');exact.h.rerender();eq(exact.question().length,4000,'exact composer limit remains valid');ok(exact.question().endsWith(request));eq(exact.h.calls,[]);
 const overText='x'.repeat(4001-2-request.length),over=fixture(overText);over.material().onSourceReview('original-turn');over.h.rerender();eq(over.question(),overText,'one character over the limit preserves the existing input');eq(JSON.parse(over.storage.get(taskScope)).text,overText);eq(over.h.calls,[]);ok(visibleAlerts(over.h).includes('请先保存或缩短当前输入，再加入核对要求。'),'length refusal is visible from materials rather than hidden results');eq(JSON.parse(over.storage.get(taskScope+':view')).view,'materials');
 const invalid=fixture(before);invalid.material().onSourceReview('../not-an-id');invalid.h.rerender();eq(invalid.question(),before);eq(invalid.h.calls,[]);
 // A source/artifact can become unreadable after its metadata was listed. The click must resolve safely.
 for(const code of ['NETWORK','STATE_CONFLICT']){const f=fixture(before,{caller:async()=>{throw Object.assign(Error('synthetic locate refusal'),{code,status:code==='NETWORK'?0:409});}});ok(f.material().onLocateSourceArtifact===f.method().onLocateSourceArtifact,'both source views use the same safe locator');await f.material().onLocateSourceArtifact('original-turn',0);f.h.rerender();eq(f.question(),before,'failed lookup preserves unsent input');eq(JSON.parse(f.storage.get(taskScope)).text,before);eq(JSON.parse(f.storage.get(taskScope+':view')).view,'materials','failed lookup does not move away from the original panel');ok(visibleAlerts(f.h).includes('暂时无法读取成果，已有输入仍保留。'),'failed lookup reports a visible error without an unhandled rejection');eq(f.h.calls.map(c=>[c.method,c.path]),[['GET',taskPath+'/original-turn/artifacts/0']],'failed lookup never submits or regenerates the artifact');}
 let emptyLookup;emptyLookup=fixture(before,{caller:async()=>{emptyLookup.h.setScope('another-owner:real');return{key:'original-turn:0',messageId:'original-turn',index:0,title:'must-not-open',body:'must-not-open'};}});await emptyLookup.material().onLocateSourceArtifact('original-turn',0);emptyLookup.h.setScope('owner-a:real');emptyLookup.h.rerender();eq(emptyLookup.question(),before);eq(JSON.parse(emptyLookup.storage.get(taskScope+':view')).view,'materials','scope-discarded lookup cannot open the returned artifact');ok(visibleAlerts(emptyLookup.h).includes('暂时无法读取成果，已有输入仍保留。'),'empty/scope-discarded locator result is reported');ok(!emptyLookup.h.text.includes('must-not-open'));eq(emptyLookup.h.calls.length,1);
}

// The precise conversation receipt whitelist works against the actual owner-bound API, not only the VM transport.
const {createUnifiedHost}=await import('../b34/unified-host.mjs'),{sha256}=await import('../../lib/server/unified/db.ts');
const api=await createUnifiedHost({owner:'receipt-owner'});
try{
 const request={text:'你在干什么？',profileVersion:0},key='actual-chat-read-receipt',answer=await api.ok('POST',path,request,{idem:key});
 eq(answer.state,'ready');const query='/operations/receipt?'+new URLSearchParams({method:'POST',path,key,requestHash:await sha256(request)});
 eq(await api.ok('GET',query),{state:'recorded',status:200});eq((await api.ok('GET',query,undefined,{owner:'foreign-owner'})).state,'not_found');eq((await api.ok('GET',query,undefined,{demo:true})).state,'not_found');
 eq((await api.http('GET','/operations/receipt?'+new URLSearchParams({method:'POST',path:'/account/import',key,requestHash:await sha256(request)}))).status,400,'receipt support does not allow arbitrary route recovery');
 eq(api.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n,0);eq(api.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,0);
}finally{api.cleanup();}
console.log(JSON.stringify({checks,actualReactHandlers:true,realReceiptAPI:true,realProviderCalls:0,productionWrites:0,networkRequests:0}));

