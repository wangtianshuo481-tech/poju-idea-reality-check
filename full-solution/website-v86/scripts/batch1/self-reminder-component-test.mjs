// Actual NewSelf/SelfReminder handlers and their real client requests, against the isolated API/SQLite.
// React hooks/rendering are a synthetic deterministic harness. No browser, provider or production writes.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const api=await import('../../components/unified/u-api.ts'),recovery=await import('../../components/unified/u-self-reminder-recovery.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)),m);checks++;},ok=(x,m)=>{assert.ok(x,m);checks++;};
const storage=new Map();globalThis.localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
api.setOwnerKey('reminder-component-owner');api.setSpace('real');
const h=await createUnifiedHost({owner:'reminder-component-owner',clock:{now:()=>Date.parse('2026-11-20T00:00:00Z')}});
const originalFetch=globalThis.fetch,originalTimeout=AbortSignal.timeout;
let calls=[],mode=null;
AbortSignal.timeout=()=>originalTimeout(25);
globalThis.fetch=async(url,init)=>{
 const path=String(url).replace(/^\/api\/v2/,''),method=init.method,headers=new Headers(init.headers),body=init.body?JSON.parse(init.body):undefined;
 calls.push({method,path,body,key:headers.get('idempotency-key')});
 const isPut=method==='PUT'&&path.endsWith('/reminder'),isPost=method==='POST'&&path==='/selves';
 if(mode==='put-rejected'&&isPut){mode=null;return new Response(JSON.stringify({error:{code:'PROVIDER_UNAVAILABLE',message:'synthetic rejected reminder',next:''}}),{status:503});}
 if(mode==='post-never-reached'&&isPost){mode=null;throw Error('synthetic connection lost before dispatch');}
 const out=await h.http(method,path,body,{headers:Object.fromEntries(headers),demo:headers.get('x-poju-space')==='demo'});
 if(mode==='post-lost-response'&&isPost){mode=null;throw Error('synthetic POST response lost after commit');}
 if(mode==='put-timeout-after-commit'&&isPut){mode=null;await new Promise((resolve,reject)=>{const keepAlive=setTimeout(()=>{},100);const abort=()=>{clearTimeout(keepAlive);reject(init.signal.reason);};if(init.signal.aborted)abort();else init.signal.addEventListener('abort',abort,{once:true});});}
 return new Response(JSON.stringify(out.body),{status:out.status});
};
const text=n=>n==null||typeof n==='boolean'?'':Array.isArray(n)?n.map(text).join(''):typeof n==='object'?text(n.props?.children):String(n);
const nodes=(n,p)=>n==null||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>nodes(x,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)];
const translate=(s,v)=>s.replace(/\{(\w+)\}/g,(a,k)=>v?.[k]??a);
function component(name,props){
 let states=[],refs=[],effects=[],si=0,ri=0,ei=0,tree;const jsx=(type,props)=>({type,props}),empty=()=>null;
 const React={useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];},useRef(v){return refs[ri++]??={current:v};},useEffect(fn,deps){const i=ei++;if(!effects[i]||deps.some((v,j)=>!Object.is(v,effects[i].deps[j])))effects[i]={fn,deps,pending:true};},useId:()=> 'fixture-id'};
 const module={exports:{}},code=ts.transpileModule(readFileSync(new URL('../../components/unified/u-guide.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext('(function(require,module,exports){'+code+'})',{crypto,AbortSignal,Intl,Date,URLSearchParams,setTimeout,clearTimeout,setInterval,clearInterval,console})(name=>{
  if(name==='react')return React;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx,Fragment:'fragment'};
  if(name.endsWith('u-api'))return{...api,useU:()=>({data:{materials:[]},reload:async()=>{},error:null,loading:false})};
  if(name.endsWith('u-self-reminder-recovery'))return recovery;
  if(name.endsWith('poju-i18n'))return{t:translate,tx:s=>s,currentLang:()=> 'zh'};
  return new Proxy({},{get:()=>empty});
 },module,module.exports);
 const C=module.exports[name],fixture={render(){si=ri=ei=0;tree=C(props);for(const e of effects)if(e.pending){e.pending=false;e.fn();}return tree;},all:p=>nodes(tree,p),get text(){return text(tree);},field(label){const n=nodes(tree,n=>n.type==='label'&&text(n).startsWith(label))[0];return nodes(n,n=>n.type==='input'||n.type==='textarea')[0];},button(label){return nodes(tree,n=>n.type==='button'&&text(n)===label)[0];},async submit(){await nodes(tree,n=>n.type==='form')[0].props.onSubmit({preventDefault(){}});fixture.render();},async click(label){const b=fixture.button(label);ok(b,'button exists: '+label);b.props.onClick();await new Promise(r=>setTimeout(r,80));fixture.render();}};
 fixture.render();fixture.render();return fixture;
}
const count=(kind)=>h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind=?').get('reminder-component-owner',kind).n;
const postCalls=()=>calls.filter(c=>c.method==='POST'&&c.path==='/selves');
const putCalls=()=>calls.filter(c=>c.method==='PUT'&&c.path.endsWith('/reminder'));
function fresh(title){const routes=[],view=component('NewSelf',{go:s=>routes.push(s),roles:[],open:true});view.field('名字').props.onChange({target:{value:title}});view.field('提醒时间').props.onChange({target:{value:'09:30'}});view.field('时区').props.onChange({target:{value:'Asia/Tokyo'}});view.render();return{view,routes};}
try{
 // Definite reminder failure after a committed POST is visible, and only that reminder is retried.
 let {view,routes}=fresh('部分成功教练');mode='put-rejected';await view.submit();eq(count('self'),1);eq(count('reminder'),0);eq(routes,[]);ok(view.text.includes('分身已建立'));ok(view.button('核对并补完提醒'));eq(postCalls().length,1);
 // A page reload restores the exact saved identity and reminder intent.
 view=component('NewSelf',{go:s=>routes.push(s),roles:[],open:true});eq(view.field('名字').props.value,'部分成功教练');eq(view.field('时区').props.value,'Asia/Tokyo');await view.submit();eq(postCalls().length,1,'retry never re-POSTs');eq(putCalls().length,2);eq(count('self'),1);eq(count('reminder'),1);eq(routes.length,1);eq([...storage.keys()].filter(k=>k.includes(':self-creation:')).length,0);eq(putCalls().at(-1).body,{time:'09:30',timezone:'Asia/Tokyo',version:null,reminderId:null});
 // A successful reminder PUT whose response times out is reconciled by GET; no second PUT or POST.
 ({view,routes}=fresh('超时教练'));const pc=postCalls().length,uc=putCalls().length;mode='put-timeout-after-commit';await view.submit();ok(view.text.includes('分身已建立'));eq(routes,[]);eq(postCalls().length,pc+1);eq(putCalls().length,uc+1);await view.submit();eq(postCalls().length,pc+1);eq(putCalls().length,uc+1,'matching saved reminder resolves the timeout');eq(routes.length,1);eq(count('self'),2);eq(count('reminder'),2);
 // An unknown POST is only checked by GET before completing its missing reminder.
 ({view,routes}=fresh('回执教练'));const n=postCalls().length;mode='post-lost-response';await view.submit();ok(view.button('核对创建结果'));eq(routes,[]);eq(postCalls().length,n+1);const before=calls.length;await view.submit();eq(postCalls().length,n+1);ok(calls.slice(before).some(c=>c.method==='GET'&&c.path.startsWith('/selves/creation-status?')));eq(routes.length,1);eq(count('self'),3);
 // No receipt is not permission to issue another creation, including after reloading.
 ({view,routes}=fresh('未收到的请求'));mode='post-never-reached';await view.submit();const unknownN=postCalls().length;view=component('NewSelf',{go:s=>routes.push(s),roles:[],open:true});await view.submit();await view.submit();eq(postCalls().length,unknownN);eq(routes,[]);ok(view.text.includes('创建结果尚未确认'));const pending=recovery.loadSelfCreation(recovery.selfCreationScope());recovery.clearSelfCreation(recovery.selfCreationScope(),pending);
 // A different client's pause wins over an onboarding recovery: it must not silently resume or replace it.
 const partial=await recovery.freezeSelfCreation({name:'别处暂停',role:'study',roleLabel:'',purpose:'',materialIds:[]},{time:'09:30',timezone:'Asia/Tokyo'}),scope=recovery.selfCreationScope();let saved=await recovery.sendSelfCreation(scope,partial);await h.ok('PUT',`/selves/${saved.selfId}/reminder`,{time:'09:30',timezone:'Asia/Tokyo'});let s=(await h.ok('GET','/selves/'+saved.selfId)).self;await h.ok('PATCH','/reminders/'+s.reminder.id,{version:s.reminder.version,action:'pause'});const u=putCalls().length;await assert.rejects(()=>recovery.completeSelfReminder(scope,saved),e=>e.code==='VERSION_CONFLICT');checks++;eq(putCalls().length,u);eq((await h.ok('GET','/selves/'+saved.selfId)).self.reminder.state,'paused');recovery.clearSelfCreation(scope,saved);
 // Actual SelfReminder controls issue PATCH pause/resume with the displayed CAS version; editing preserves pause.
 s=(await h.ok('GET','/selves/'+saved.selfId)).self;const props={s,disabled:false,setData:x=>props.s=x.self,reload:async()=>{props.s=(await h.ok('GET','/selves/'+saved.selfId)).self;}};view=component('SelfReminder',props);ok(view.text.includes('Asia/Tokyo'));ok(view.text.includes('提醒已暂停'));await view.click('恢复提醒');eq(props.s.reminder.state,'active');await view.click('暂停提醒');eq(props.s.reminder.state,'paused');const v=props.s.reminder.version;view.field('时间').props.onChange({target:{value:'10:15'}});view.render();await view.click('保存时间');eq(props.s.reminder.state,'paused');eq(props.s.reminder.rule.time,'10:15');const patch=calls.filter(c=>c.method==='PATCH').at(-1);eq(patch.body.version,v);eq(patch.body.rule,{kind:'daily',time:'10:15'});ok(view.text.includes('时间已保存，提醒仍暂停'));
 // Scope change refuses saved work before sending a single request.
 const frozen=await recovery.freezeSelfCreation({name:'原账户',role:'study'},{time:'09:30',timezone:'Asia/Tokyo'}),oldScope=recovery.selfCreationScope();api.setSpace('demo');const callN=calls.length;await assert.rejects(()=>recovery.sendSelfCreation(oldScope,frozen));checks++;eq(calls.length,callN);api.setSpace('real');
 console.log(JSON.stringify({passed:true,checks,actualReactHandlers:true,realClientRequests:true,realApi:true,isolatedDatabase:true,timeoutAfterCommit:true,browserSession:false,realProviderCalls:0,networkRequests:0,productionWrites:0}));
}finally{globalThis.fetch=originalFetch;AbortSignal.timeout=originalTimeout;h.cleanup();}
