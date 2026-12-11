// Actual useShelfWrite hook + real isolated API/SQLite. Faults affect transport only; no network or paid model.
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;
const plain=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
const eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;};
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const store=new Map();
globalThis.localStorage={get length(){return store.size;},key:i=>[...store.keys()][i]??null,getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
const api=await import('../../components/unified/u-api.ts');
const journal=await import('../../components/unified/u-operation-journal.ts');
const {contextDraft}=await import('../../lib/unified/workspace-context.ts');
const h=await createUnifiedHost({owner:'recovery-owner'});
api.setOwnerKey('recovery-owner');api.setSpace('real');
const originalFetch=globalThis.fetch;
let transport='normal',receiptState=null,holdReceipt=null,calls=[];
globalThis.fetch=async(url,init)=>{
 const method=init.method,path=String(url).replace(/^\/api\/v2/,''),headers=new Headers(init.headers),body=init.body===undefined?undefined:JSON.parse(init.body);
 calls.push({method,path,body:body??null,key:headers.get('idempotency-key')});
 if(method!=='GET'&&transport==='before'){transport='normal';throw Error('synthetic disconnect before server');}
 if(method==='GET'&&path.startsWith('/operations/receipt?')){
  if(holdReceipt)await holdReceipt;
  if(transport==='receipt-error')throw Error('synthetic receipt outage');
  if(receiptState)return new Response(JSON.stringify({data:receiptState,error:null}),{status:200});
 }
 const out=await h.http(method,path,body,{owner:headers.get('X-Island-Expected-Owner'),headers:Object.fromEntries(headers)});
 if(method!=='GET'&&transport==='after'&&out.status===200){transport='normal';throw Error('synthetic lost acknowledgement after commit');}
 return new Response(JSON.stringify(out.body),{status:out.status});
};
function hook(id){
 let si=0,ri=0,ei=0,states=[],refs=[],effects=[],current;
 const React={useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],x=>states[i]=typeof x==='function'?x(states[i]):x];},useRef:v=>refs[ri++]??={current:v},useEffect(fn,deps){const i=ei++;if(!effects[i]||deps.some((d,j)=>!Object.is(d,effects[i].deps[j])))effects[i]={fn,deps,pending:true};}};
 const source=readFileSync(new URL('../../components/unified/u-shelf-write.ts',import.meta.url),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};
 vm.runInNewContext('(function(require,module,exports){'+code+'})',{localStorage,Date,JSON,Error})(name=>name==='react'?React:name.endsWith('u-api')?api:name.endsWith('u-operation-journal')?journal:name.endsWith('poju-i18n')?{tx:x=>x}:(()=>{throw Error(name);})(),module,module.exports);
 const render=()=>{si=ri=ei=0;current=module.exports.useShelfWrite(id);for(const e of effects)if(e.pending){e.pending=false;e.fn();}return current;};
 return{render,run:r=>render().run(r),get value(){return render();}};
}
const projectCount=()=>h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='workspace_context'").get().n;
const request=title=>({method:'POST',path:'/workspace/projects',body:{title,goal:'Synthetic original input'},localSnapshot:{key:'editor-local',body:'Original manual text'}});
try{
 // A committed write with a lost response is first located, then reads only its original cached result.
 let w=hook('lost-project'),input=request('Original project');transport='after';
 eq(await w.run(input),undefined);eq(projectCount(),1);ok(w.value.uncertain);const original=w.value.pendingRequest;
 input.body.title='Changed visible title';input.localSnapshot.body='Newer manual text';
 eq(original.body.title,'Original project');eq(original.localSnapshot.body,'Original manual text');
 const before=calls.length,result=await w.run(input),recovery=calls.slice(before);
 eq(recovery.map(c=>c.method),['GET','POST']);ok(recovery[0].path.startsWith('/operations/receipt?'));
 eq(recovery[1].body,original.body);eq(recovery[1].key,original.key);eq(projectCount(),1,'cached confirmation never creates another project');
 eq(input.localSnapshot.body,'Newer manual text','confirmation never replaces a newer visible edit');ok(!w.value.uncertain);ok(!w.value.pendingRequest);

 // A later account edit survives confirmation of the earlier successfully committed revision.
 const current=await h.ok('GET','/workspace/context/'+result.thread),draft={...contextDraft(current.context),goal:'First saved manual text'},change={version:1,draft,reason:'Synthetic first manual edit'};
 const preview=await h.ok('POST','/workspace/context/'+result.thread+'/preview',change);
 w=hook('lost-context');transport='after';await w.run({method:'POST',path:'/workspace/context/'+result.thread+'/apply',body:{...change,hash:preview.hash}});ok(w.value.uncertain);
 const newer={version:2,draft:{...draft,goal:'Newer manual text from another client'},reason:'Synthetic newer edit'},pv=await h.ok('POST','/workspace/context/'+result.thread+'/preview',newer);
 await h.ok('POST','/workspace/context/'+result.thread+'/apply',{...newer,hash:pv.hash},{idem:'newer-context-edit'});
 eq((await w.run()).version,2,'confirmation returns the old immutable acknowledgement');
 eq((await h.ok('GET','/workspace/context/'+result.thread)).context.goal,newer.draft.goal,'old acknowledgement never overwrites the latest saved manual text');
 const stale=hook('known-version-conflict');await stale.run({method:'POST',path:'/workspace/context/'+result.thread+'/apply',body:{...change,hash:preview.hash}});
 eq(stale.value.error.code,'VERSION_CONFLICT');ok(!stale.value.uncertain,'explicit failure is distinct from unknown');eq(stale.value.pendingRequest,null);

 // Not found, processing, unknown, malformed receipts and receipt errors are all read-only and retain input.
 w=hook('not-found');transport='before';await w.run(request('Still local'));ok(w.value.uncertain);const pending=JSON.stringify(w.value.pendingRequest);
 for(const state of [null,{state:'processing'},{state:'unknown'},{state:'recorded'},{state:'recorded',status:500}]){
  receiptState=state;const n=calls.length;eq(await w.run(request('Do not replace original')),undefined);eq(calls.slice(n).map(c=>c.method),['GET']);eq(JSON.stringify(w.value.pendingRequest),pending);ok(w.value.uncertain);
 }
 receiptState=null;transport='receipt-error';let n=calls.length;await w.run();eq(calls.slice(n).map(c=>c.method),['GET']);eq(JSON.stringify(w.value.pendingRequest),pending);transport='normal';

 // Matching operation keys in another account or demo space cannot read the original owner's receipt.
 const p=JSON.parse(pending),hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(p.body))),requestHash=[...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
 const receipt='/operations/receipt?'+new URLSearchParams({method:p.method,path:p.path,key:p.key,requestHash});
 eq((await h.ok('GET',receipt,undefined,{owner:'foreign-owner'})).state,'not_found');eq((await h.ok('GET',receipt,undefined,{demo:true})).state,'not_found');

 // Switching space while a confirmed receipt is in flight must not dispatch the cached-response request.
 w=hook('scope-race');transport='after';await w.run(request('Scope original'));let release,started;const entered=new Promise(r=>started=r);holdReceipt=new Promise(r=>release=r);
 const fetchBefore=globalThis.fetch;globalThis.fetch=async(url,init)=>{if(init.method==='GET')started();return fetchBefore(url,init);};
 n=calls.length;const run=w.run();await entered;api.setSpace('demo');w.render();release();await run;globalThis.fetch=fetchBefore;holdReceipt=null;
 eq(calls.slice(n).map(c=>c.method),['GET']);ok(!w.value.busy,'new space does not inherit old busy state');eq(w.value.pendingRequest,null);api.setSpace('real');w.render();ok(w.value.pendingRequest,'original space keeps its pending operation');
 eq(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n,0);eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,0);
 console.log(JSON.stringify({checks,scope:'actual hook + isolated API/SQLite; controlled lost acknowledgements, receipt states, CAS and space changes',realProviderCalls:0,productionWrites:0,networkRequests:0}));
}finally{globalThis.fetch=originalFetch;h.cleanup();}
