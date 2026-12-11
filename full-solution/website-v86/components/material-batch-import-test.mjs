import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {webcrypto,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const nodeRequire=createRequire(import.meta.url);
const materialModule={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../lib/material-provenance.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:materialModule,exports:materialModule.exports,require:nodeRequire,crypto:webcrypto,TextEncoder,Uint8Array});
let checks=0;
const json=v=>JSON.parse(JSON.stringify(v));
const eq=(a,b,m)=>{assert.deepEqual(json(a),json(b),m);checks++;};
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const hash=text=>createHash('sha256').update(text).digest('hex');
const project='appgprj_6ae6151636a48191ab10f6bab3298873';
const stamp='2026-11-01T00:00:00.000Z';
const actor=id=>({id,name:`合成分身${id}`,idea:'合成构想',boundaries:[],place:'atelier',color:'#558DA1',outfit:'everyday',position:'door',activity:'rest',sceneNote:'',lastLine:'',version:1,paused:false,createdAt:stamp,updatedAt:stamp});
const world=(ownerKey='synthetic-owner',generation=1)=>({ownerKey,generation,revision:1,selves:[actor('A'),actor('B')],materials:[],memories:[],events:[],runs:[],drafts:[],profiles:[],workspaces:[],ai:{configured:false,model:'synthetic',dailyLimit:50,usedToday:0},sourceCatalog:[]});
const document=(id,text=`合成确认文字${id}；只是考虑，不是决定。`)=>({id,name:`合成文字${id}.txt`,text,hash:hash(text),characters:text.length,origin:'owner_confirmed_text',createdAt:stamp});
function find(node,predicate){if(!node)return null;if(Array.isArray(node)){for(const child of node){const match=find(child,predicate);if(match)return match;}return null;}if(typeof node!=='object')return null;if(predicate(node))return node;return find(node.props?.children,predicate);}
function text(node){if(node===null||node===undefined||typeof node==='boolean')return '';if(typeof node==='string'||typeof node==='number')return String(node);if(Array.isArray(node))return node.map(text).join('');return text(node.props?.children);}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function receipt(body){const materials=body.items.map((item,index)=>({id:`synthetic-material-${body.operationId}-${index}`,selfId:body.selfId,title:item.title,text:item.text,...(item.url?{url:item.url}:{}),...(item.provenance?{provenance:item.provenance}:{}),origin:'owner_note',attitude:'reference',notes:'',attached:true,version:1,createdAt:stamp}));return {kind:'material-batch',operationId:body.operationId,generation:body.generation,selfId:body.selfId,materials,receipts:body.items.map((item,index)=>({clientItemId:item.clientItemId,materialId:materials[index].id,title:item.title,characters:item.text.length,contentHash:hash(item.text)}))};}
function harness({storage=new Map(),initialWorld=world(),selfId='A'}={}){
 let cells=[],cursor=0,pendingEffects=[],dirty=true,mounted=true,tree,currentProps,storageFails=false,unconfirmed=false,timerId=0;
 const timers=new Map(),listeners=new Map();
 const requests=[],notices=[],refreshes=[],lateStateWrites=[];
 let responder=async()=>({found:false}),refresh=async()=>initialWorld;
 const sameDeps=(a,b)=>Boolean(a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i])));
 const react={...React,
  useState(initial){const index=cursor++;if(!cells[index])cells[index]={kind:'state',value:typeof initial==='function'?initial():initial};const cell=cells[index];return [cell.value,value=>{if(!mounted){lateStateWrites.push(value);return;}const next=typeof value==='function'?value(cell.value):value;if(!Object.is(next,cell.value)){cell.value=next;dirty=true;}}];},
  useRef(value){const index=cursor++;if(!cells[index])cells[index]={kind:'ref',value:{current:value}};return cells[index].value;},
  useEffect(effect,deps){const index=cursor++;const prev=cells[index];if(!prev||!sameDeps(prev.deps,deps)){cells[index]={kind:'effect',deps,cleanup:prev?.cleanup};pendingEffects.push({index,effect});}},
  useLayoutEffect(effect,deps){return react.useEffect(effect,deps);},
  useMemo(factory,deps){const index=cursor++;if(!cells[index]||!sameDeps(cells[index].deps,deps))cells[index]={kind:'memo',deps,value:factory()};return cells[index].value;},
  useCallback(callback,deps){return react.useMemo(()=>callback,deps);},
 };
 const localStorage={getItem:key=>{if(storageFails)throw Error('synthetic storage denied');return storage.get(key)??null;},setItem:(key,value)=>{if(storageFails)throw Error('synthetic storage denied');storage.set(key,value);},removeItem:key=>{if(storageFails)throw Error('synthetic storage denied');storage.delete(key);}};
 const context={exports:{},console,crypto:webcrypto,TextEncoder,TextDecoder,Date,Map,Set,Promise,URL,URLSearchParams,JSON,Error,AbortController,setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),localStorage,sessionStorage:localStorage,window:{localStorage,sessionStorage:localStorage,addEventListener:(name,fn)=>{if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},removeEventListener:(name,fn)=>listeners.get(name)?.delete(fn)},document:{visibilityState:'visible',addEventListener(){},removeEventListener(){}}};
 context.module={exports:context.exports};context.require=name=>name==='react'?react:name==='react/jsx-runtime'?JSX:name==='lucide-react'?nodeRequire(name):name==='../lib/material-provenance'?materialModule.exports:(()=>{throw Error('Unexpected component import '+name);})();
 vm.runInNewContext(ts.transpileModule(readFileSync(new URL('./material-batch-import.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,context);
 function DocumentInput(){return null;}
 currentProps={world:initialWorld,actor:actor(selfId),DocumentInput,request:async(path,body,method)=>{const call={path,body:body===undefined?undefined:json(body),method:method??(body===undefined?'GET':'POST')};requests.push(call);return responder(call);},refresh:async()=>{refreshes.push(true);return refresh();},notify:message=>notices.push(message)};
 function render(next){if(next)currentProps={...currentProps,...next};if(!mounted)throw Error('render after unmount');cursor=0;pendingEffects=[];dirty=false;tree=context.exports.MaterialBatchImport(currentProps);if(tree.props?.ref&&typeof tree.props.ref==='object')tree.props.ref.current={querySelector:()=>unconfirmed?{}:null};for(const {index,effect}of pendingEffects){cells[index].cleanup?.();cells[index].cleanup=effect();}return tree;}
 async function settle(){for(let index=0;index<30;index++){await Promise.resolve();await new Promise(resolve=>setTimeout(resolve,1));if(dirty)render();else if(index>8)return tree;}throw Error('component did not settle');}
 const button=label=>find(tree,node=>node.type==='button'&&text(node).includes(label));
 async function waitFor(predicate,message='component reaches expected visible state'){const limit=Date.now()+1500;while(Date.now()<limit){if(dirty)render();if(predicate())return tree;await new Promise(resolve=>setTimeout(resolve,1));}assert.fail(message+'; rendered: '+text(tree)+'; requests: '+JSON.stringify(requests));}
 return {exports:context.exports,storage,requests,notices,refreshes,lateStateWrites,DocumentInput,
  get tree(){return tree;},get props(){return currentProps;},render,settle,waitFor,button,timers,emitStorage(key,newValue,oldValue=null){for(const fn of listeners.get('storage')||[])fn({key,newValue,oldValue,storageArea:localStorage});},setUnconfirmed(value){unconfirmed=value;},
  docs(){return find(tree,node=>node.type===DocumentInput)?.props.documents;},
  setDocs(documents){const input=find(tree,node=>node.type===DocumentInput);assert.ok(input,'real injected DocumentInput is present');input.props.onChange(documents);},
  setResponder(fn){responder=fn;},setRefresh(fn){refresh=fn;},failStorage(value=true){storageFails=value;},
  unmount(){for(const cell of cells)if(cell?.kind==='effect')cell.cleanup?.();mounted=false;},
 };
}

const h=harness();h.render();await h.settle();eq(h.requests,[],'mounting an empty queue makes no request');
const docs=[document('first'),document('second')];h.setDocs(docs);await h.settle();eq(h.docs(),docs,'confirmed extraction queue is the actual save queue');
const save=h.button('将这2份文字收入材料库');ok(save,'save action names the exact number of confirmed texts');
const network=deferred();h.setResponder(()=>network.promise);h.setRefresh(async()=>{throw Error('synthetic refresh failure after committed save');});
const saving=save.props.onClick();await save.props.onClick();await h.waitFor(()=>h.requests.length===1,'first save reaches POST after async hashing');await h.settle();eq(h.requests.length,1,'same rendered double click acquires one operation lease');
const posted=h.requests[0];eq(posted.path,'/api/materials/batch');eq(posted.method,'POST');eq(posted.body.selfId,'A');eq(posted.body.generation,1);ok(typeof posted.body.operationId==='string'&&posted.body.operationId.length>=8);
eq(posted.body.items.map(item=>({title:item.title,text:item.text})),docs.map(doc=>({title:doc.name,text:doc.text})));eq(new Set(posted.body.items.map(item=>item.clientItemId)).size,2,'each confirmation gets a stable client item ID');
network.resolve(receipt(posted.body));await saving;await h.settle();eq(h.docs(),[],'valid committed receipt clears all confirmed texts');eq(h.refreshes.length,1,'committed save attempts one refresh');eq(h.requests.filter(call=>call.method==='POST').length,1,'refresh failure cannot create a second operation');ok(!h.button('核对这次保存'),'committed receipt is not left in an unknown state');

const unknown=harness();unknown.render();await unknown.settle();unknown.setDocs([document('unknown')]);await unknown.settle();
unknown.setResponder(async call=>{if(call.method==='POST')throw Error('synthetic lost reply');return {found:false};});
await unknown.button('将这1份文字收入材料库').props.onClick();await unknown.settle();eq(unknown.requests.length,1,'unknown POST does not automatically send or query again');ok(unknown.button('核对这次保存'),'unknown transport offers a read-only check');
const frozen=json(unknown.requests[0].body);await unknown.button('核对这次保存').props.onClick();await unknown.settle();eq(unknown.requests.length,2);eq(unknown.requests[1].method,'GET');ok(unknown.requests[1].path.startsWith('/api/operations/'+frozen.operationId));ok(unknown.requests[1].path.includes('generation=1')&&unknown.requests[1].path.includes('selfId=A')&&unknown.requests[1].path.includes('kind=material-batch'));
ok(unknown.button('继续同一次保存'),'found:false needs explicit same-operation continuation');eq(unknown.requests.filter(call=>call.method==='POST').length,1);
unknown.setResponder(async call=>receipt(call.body));await unknown.button('继续同一次保存').props.onClick();await unknown.settle();eq(unknown.requests.filter(call=>call.method==='POST').map(call=>call.body),[frozen,frozen],'explicit continuation freezes the exact original operation and texts');eq(unknown.docs(),[]);

const bufferKey=h.exports.importBufferKey('synthetic-owner',1,'A');
ok(bufferKey.includes(project)&&bufferKey.includes('synthetic-owner')&&bufferKey.includes('A'),'device buffer key includes project, owner and self');
ok(bufferKey!==h.exports.importBufferKey('synthetic-owner',2,'A')&&bufferKey!==h.exports.importBufferKey('synthetic-owner',1,'B')&&bufferKey!==h.exports.importBufferKey('other-owner',1,'A'),'generation, self and owner have independent buffers');
const queue=harness();queue.render();await queue.settle();const beforeQueue=Date.now();queue.setDocs([document('device-only')]);await queue.settle();
const storedQueue=JSON.parse(queue.storage.get(bufferKey));eq(storedQueue.version,1);eq(storedQueue.project,project);eq(storedQueue.ownerKey,'synthetic-owner');eq(storedQueue.generation,1);eq(storedQueue.selfId,'A');eq(storedQueue.documents,[document('device-only')]);eq(storedQueue.pending,null);
ok(storedQueue.expiresAt>=beforeQueue+24*60*60*1000-1000&&storedQueue.expiresAt<=Date.now()+24*60*60*1000+1000,'confirmed device text has a bounded 24-hour lifetime');
const queuedUnknown=JSON.parse(unknown.storage.get(bufferKey)||'null');ok(!queuedUnknown||queuedUnknown.documents.length===0,'confirmed save removes its device text buffer');
const recoverDocs=[document('restore')],restoreBody={operationId:'synthetic-restored-operation',generation:1,selfId:'A',items:[{clientItemId:'restore',title:recoverDocs[0].name,text:recoverDocs[0].text}]};
const frozenRestore={...restoreBody,hashes:{'restore':hash(recoverDocs[0].text)}};
const buffer=(documents,pending=null,overrides={})=>({version:1,project,ownerKey:'synthetic-owner',generation:1,selfId:'A',expiresAt:Date.now()+24*60*60*1000,documents,pending,...overrides});
const recoveryStorage=new Map([[bufferKey,JSON.stringify(buffer(recoverDocs,frozenRestore))]]);
const restored=harness({storage:recoveryStorage});restored.render();await restored.waitFor(()=>Boolean(restored.button('继续同一次保存')),'pending buffer GET finishes');await restored.settle();eq(restored.requests.length,1,'pending device recovery first checks the existing operation');eq(restored.requests[0].method,'GET');ok(restored.requests[0].path.includes(restoreBody.operationId));eq(restored.docs(),recoverDocs);ok(restored.button('继续同一次保存'));eq(restored.requests.filter(call=>call.method==='POST').length,0,'restoring text never resends automatically');
restored.setResponder(async call=>receipt(call.body));await restored.button('继续同一次保存').props.onClick();await restored.settle();eq(restored.requests.filter(call=>call.method==='POST').map(call=>call.body),[restoreBody],'recovered continuation keeps original operation and client IDs');eq(restored.docs(),[]);
const plainRecovery=harness({storage:new Map([[bufferKey,JSON.stringify(buffer(recoverDocs))]])});plainRecovery.render();await plainRecovery.waitFor(()=>Boolean(plainRecovery.button('继续同一次保存')),'confirmed buffer freezes and GET finishes');await plainRecovery.settle();eq(plainRecovery.requests.length,1,'restoring confirmed text freezes an operation and checks it before any POST');eq(plainRecovery.requests[0].method,'GET');eq(plainRecovery.requests.filter(call=>call.method==='POST').length,0);ok(plainRecovery.button('继续同一次保存'));
const recoveredPending=JSON.parse(plainRecovery.storage.get(bufferKey)).pending;ok(recoveredPending.operationId.length>=8);eq(recoveredPending.items.map(item=>item.text),recoverDocs.map(doc=>doc.text));eq(recoveredPending.hashes[recoveredPending.items[0].clientItemId],hash(recoverDocs[0].text));
const committed=harness({storage:new Map([[bufferKey,JSON.stringify(buffer(recoverDocs,frozenRestore))]])});committed.setResponder(async()=>({found:true,...receipt(restoreBody)}));committed.render();await committed.waitFor(()=>committed.requests.length===1&&committed.docs()?.length===0&&committed.refreshes.length===1,'found receipt clears recovered text');await committed.settle();eq(committed.requests.length,1);eq(committed.requests[0].method,'GET');eq(committed.docs(),[],'found:true valid receipt clears recovered queue without POST');eq(committed.refreshes.length,1);
for(const invalidBuffer of [
 buffer(recoverDocs,frozenRestore,{expiresAt:Date.now()-1}),
 buffer(recoverDocs,frozenRestore,{project:'different-project'}),
 buffer(recoverDocs,frozenRestore,{ownerKey:'other-owner'}),
 buffer(recoverDocs,frozenRestore,{generation:2}),
 buffer(recoverDocs,frozenRestore,{selfId:'B'}),
 buffer([{...recoverDocs[0],hash:'0'.repeat(64)}],frozenRestore),
 buffer(recoverDocs,{...frozenRestore,hashes:{'restore':'0'.repeat(64)}}),
]){
 const invalid=harness({storage:new Map([[bufferKey,JSON.stringify(invalidBuffer)]])});invalid.render();await invalid.waitFor(()=>find(invalid.tree,node=>node.type==='fieldset')?.props.disabled===false,'invalid buffer finishes local validation');await invalid.settle();eq(invalid.docs(),[],'invalid or expired device payload never restores confirmed text');eq(invalid.requests,[],'invalid scope/hash/TTL never reaches operation lookup');invalid.unmount();
}
const denied=harness();denied.failStorage();denied.render();await denied.settle();denied.setDocs([document('page-only')]);await denied.settle();eq(denied.docs(),[document('page-only')],'denied storage preserves the current-page confirmation');ok((text(denied.tree)+denied.notices.join(' ')).includes('仅当前页面保留'),'storage failure states the actual recovery boundary');eq(denied.requests,[]);

// A valid-looking response is not a commit receipt if its content hash changed.
const damaged=harness();damaged.render();await damaged.settle();damaged.setDocs([document('damaged')]);await damaged.settle();damaged.setResponder(async call=>{const value=receipt(call.body);value.receipts[0].contentHash='0'.repeat(64);return value;});
await damaged.button('将这1份文字收入材料库').props.onClick();await damaged.settle();eq(damaged.docs(),[document('damaged')]);ok(damaged.button('核对这次保存'),'unbound receipt remains unknown and recoverable');eq(damaged.refreshes,[],'unvalidated receipt cannot refresh as confirmed success');

// Unmount suppresses both visible completion and state writes from old requests.
const late=harness();late.render();await late.settle();late.setDocs([document('late')]);await late.settle();const held=deferred();late.setResponder(async()=>held.promise);const lateSave=late.button('将这1份文字收入材料库').props.onClick();await late.waitFor(()=>late.requests.length===1);await late.settle();const oldBody=late.requests[0].body;late.unmount();held.resolve(receipt(oldBody));await lateSave;eq(late.notices,[],'unmounted save cannot notify a new panel');eq(late.refreshes,[],'unmounted completion cannot refresh a new scope');eq(late.lateStateWrites,[],'unmounted callback does not even attempt a state update');
// Re-entering the same owner/generation/self after B is a new scope epoch.
const aba=harness();aba.render();await aba.settle();aba.setDocs([document('aba')]);await aba.settle();const oldTransport=deferred();aba.setResponder(async call=>call.method==='POST'?oldTransport.promise:{found:false});const oldSave=aba.button('将这1份文字收入材料库').props.onClick();await aba.waitFor(()=>aba.requests.length===1);await aba.settle();const oldOperation=aba.requests[0].body;
aba.render({actor:actor('B')});await aba.settle();eq(aba.docs(),[],'B does not inherit A confirmed text');aba.render({actor:actor('A')});await aba.settle();ok(aba.button('继续同一次保存'),'return to A recovers by GET and requires explicit continuation');oldTransport.resolve(receipt(oldOperation));await oldSave;await aba.settle();eq(aba.docs(),[document('aba')],'late first-A reply cannot clear returned-A confirmation');eq(aba.notices,[],'late first-A reply cannot notify the current epoch');eq(aba.refreshes,[]);ok(aba.button('继续同一次保存'));

const preview=harness();preview.render();await preview.settle();preview.setDocs([document('confirmed-beside-preview')]);await preview.settle();preview.setUnconfirmed(true);
await preview.button('将这1份文字收入材料库').props.onClick();await preview.settle();eq(preview.requests,[],'an unconfirmed extracted preview prevents a partial confirmed-queue save');eq(preview.docs(),[document('confirmed-beside-preview')]);ok(text(preview.tree).includes('未确认'),'preview guard explains how to complete or cancel the pending extraction');
preview.setUnconfirmed(false);preview.setResponder(async call=>receipt(call.body));await preview.button('将这1份文字收入材料库').props.onClick();await preview.settle();eq(preview.requests.length,1);eq(preview.docs(),[],'explicitly resolving the preview allows the whole queue to save');
const valid=receipt(restoreBody);eq(await h.exports.validateMaterialBatchReceipt(valid,frozenRestore),valid.receipts,'helper returns the exact bounded receipts after content verification');
for(const damage of [
 value=>{value.operationId='different-operation';},value=>{value.generation=2;},value=>{value.selfId='B';},
 value=>{value.receipts[0].clientItemId='different-client';},value=>{value.receipts[0].materialId='different-material';},
 value=>{value.receipts[0].title='different title';},value=>{value.receipts[0].characters++;},value=>{value.receipts[0].contentHash='0'.repeat(64);},
 value=>{value.materials[0].selfId='B';},value=>{value.materials[0].text+='changed';},value=>{value.materials[0].title='changed';},
 value=>{value.receipts.push({...value.receipts[0]});},value=>{value.materials=[];},
]){
 const corrupted=structuredClone(valid);damage(corrupted);await assert.rejects(()=>h.exports.validateMaterialBatchReceipt(corrupted,frozenRestore));checks++;
}

for(const [status,code]of [[409,'material_limit'],[400,'invalid_input'],[400,'material_content'],[400,'material_url']]){
 const rejected=harness();rejected.render();await rejected.settle();const originals=[document(`rejected-${code}`)];rejected.setDocs(originals);await rejected.settle();rejected.setResponder(async()=>{throw Object.assign(new Error('合成的明确未保存业务拒绝'),{status,code});});
 await rejected.button('将这1份文字收入材料库').props.onClick();await rejected.settle();eq(rejected.docs(),originals,'definite business rejection retains editable confirmed text');ok(!rejected.button('核对这次保存'),'allowlisted 4xx releases the frozen pending operation');eq(find(rejected.tree,node=>node.type==='fieldset').props.disabled,false);eq(JSON.parse(rejected.storage.get(bufferKey)).pending,null);
 const rejectedOperation=rejected.requests[0].body.operationId;rejected.setDocs([]);await rejected.settle();eq(rejected.docs(),[],'explicit server rejection permits removing confirmed items');rejected.setDocs([document(`reduced-${code}`)]);await rejected.settle();rejected.setResponder(async call=>receipt(call.body));await rejected.button('将这1份文字收入材料库').props.onClick();await rejected.settle();ok(rejected.requests[1].body.operationId!==rejectedOperation,'explicitly edited queue can start a new operation after definite refusal');eq(rejected.docs(),[]);
}
for(const [status,code]of [[503,'storage_error'],[503,'invalid_input'],[400,'unknown_business']]){
 const uncertain=harness();uncertain.render();await uncertain.settle();uncertain.setDocs([document(`uncertain-${status}-${code}`)]);await uncertain.settle();uncertain.setResponder(async()=>{throw Object.assign(new Error('合成的未知保存结果'),{status,code});});
 await uncertain.button('将这1份文字收入材料库').props.onClick();await uncertain.settle();ok(uncertain.button('核对这次保存'),'non-allowlisted or 5xx failure remains unknown');eq(find(uncertain.tree,node=>node.type==='fieldset').props.disabled,true);ok(JSON.parse(uncertain.storage.get(bufferKey)).pending,'unknown outcome keeps the frozen operation');eq(uncertain.requests.length,1);
}
// A second tab can change this exact buffer without changing the current scope.
// The current page keeps its own text and never silently overwrites that tab.
const conflict=harness();conflict.render();await conflict.settle();const localDocuments=[document('tab-local')];conflict.setDocs(localDocuments);await conflict.settle();const localRaw=conflict.storage.get(bufferKey),foreignRaw=JSON.stringify(buffer([document('tab-other')]));conflict.storage.set(bufferKey,foreignRaw);conflict.emitStorage(bufferKey,foreignRaw,localRaw);await conflict.settle();eq(conflict.docs(),localDocuments,'storage conflict preserves current-page confirmations');ok(text(conflict.tree).includes('另一个页面'),'another-tab conflict is explicit');eq(conflict.storage.get(bufferKey),foreignRaw,'storage event never overwrites the other tab');
const conflictSave=conflict.button('将这1份文字收入材料库');if(conflictSave)await conflictSave.props.onClick();await conflict.settle();eq(conflict.requests,[],'conflict blocks save until a person resolves which queue to use');eq(conflict.storage.get(bufferKey),foreignRaw);
const compared=harness();compared.render();await compared.settle();compared.setDocs([document('compare-local')]);await compared.settle();compared.storage.set(bufferKey,foreignRaw);compared.setDocs([document('compare-local'),document('compare-added')]);await compared.settle();ok(compared.docs().some(doc=>doc.id==='compare-local'),'pre-write compare preserves local text even before a storage event');ok(text(compared.tree).includes('另一个页面'));eq(compared.storage.get(bufferKey),foreignRaw,'pre-write compare detects and preserves an externally changed queue');
const comparedSave=compared.button('将这2份文字收入材料库')||compared.button('将这1份文字收入材料库');if(comparedSave)await comparedSave.props.onClick();await compared.settle();eq(compared.requests,[]);eq(compared.storage.get(bufferKey),foreignRaw);

const operationConflict=harness({storage:new Map([[bufferKey,JSON.stringify(buffer(recoverDocs,frozenRestore))]])});operationConflict.render();await operationConflict.waitFor(()=>Boolean(operationConflict.button('继续同一次保存')));await operationConflict.settle();const priorOperationRaw=operationConflict.storage.get(bufferKey),otherOperationRaw=JSON.stringify(buffer(recoverDocs,{...frozenRestore,operationId:'synthetic-other-tab-operation'}));operationConflict.storage.set(bufferKey,otherOperationRaw);operationConflict.emitStorage(bufferKey,otherOperationRaw,priorOperationRaw);await operationConflict.settle();eq(operationConflict.docs(),recoverDocs,'same-text operation conflict still retains current confirmations');ok(text(operationConflict.tree).includes('另一个页面'),'same text with another operation ID is a real conflict');const continueAfterConflict=operationConflict.button('继续同一次保存');if(continueAfterConflict)await continueAfterConflict.props.onClick();await operationConflict.settle();eq(operationConflict.requests.filter(call=>call.method==='POST'),[],'another operation ID never silently replaces or continues the current one');eq(operationConflict.storage.get(bufferKey),otherOperationRaw);

// PDF metadata is part of the frozen save/receipt/recovery identity, not a
// decoration that can silently change when the text hash happens to match.
const pdfText='合成PDF原句：不接受周末。',pdfDocument={...document('pdf-provenance',pdfText),provenance:{version:1,format:'pdf',fileHash:'c'.repeat(64),parser:{name:'pdfjs',version:'synthetic-ui'},pageCount:1,pages:[{page:1,status:'text',characters:pdfText.length,textHash:hash(pdfText)}],segments:[{id:'pdf-p1-0-'+pdfText.length,page:1,start:0,end:pdfText.length,outputStart:0,outputEnd:pdfText.length,textHash:hash(pdfText)}],knownLimitations:['text_only','images_not_read','tables_not_structured','original_file_not_stored']}};
{
 const pdf=harness();pdf.render();await pdf.settle();pdf.setDocs([pdfDocument]);await pdf.settle();pdf.setResponder(async call=>receipt(call.body));await pdf.button('将这1份文字收入材料库').props.onClick();await pdf.settle();eq(pdf.requests[0].body.items[0].provenance,pdfDocument.provenance,'confirmed PDF page metadata is sent atomically with the preserved text');eq(pdf.docs(),[],'matching metadata and text receipt commits once');eq(pdf.requests.length,1);
}
{
 const pdf=harness();pdf.render();await pdf.settle();pdf.setDocs([pdfDocument]);await pdf.settle();pdf.setResponder(async call=>{const value=receipt(call.body);value.materials[0].provenance={...value.materials[0].provenance,fileHash:'d'.repeat(64)};return value;});await pdf.button('将这1份文字收入材料库').props.onClick();await pdf.settle();eq(pdf.docs(),[pdfDocument],'same text hash with changed PDF provenance is not a valid receipt');ok(pdf.button('核对这次保存'));eq(pdf.refreshes,[]);
}
{
 const corrupt=json(pdfDocument);corrupt.provenance.segments[0].textHash='a'.repeat(64);const pdf=harness();pdf.render();await pdf.settle();pdf.setDocs([corrupt]);await pdf.settle();await pdf.button('将这1份文字收入材料库').props.onClick();await pdf.settle();eq(pdf.requests,[],'invalid preserved segment hash fails before any POST');eq(pdf.docs(),[corrupt],'invalid provenance leaves the current-page text visible');
}
{
 const frozen={operationId:'pdf-restore-operation',generation:1,selfId:'A',items:[{clientItemId:pdfDocument.id,title:pdfDocument.name,text:pdfText,provenance:pdfDocument.provenance}],hashes:{[pdfDocument.id]:hash(pdfText)}};const pdf=harness({storage:new Map([[bufferKey,JSON.stringify(buffer([pdfDocument],frozen))]])});pdf.render();await pdf.waitFor(()=>Boolean(pdf.button('继续同一次保存')));eq(pdf.requests.length,1);eq(pdf.requests[0].method,'GET','PDF recovery is read-only before explicit continuation');eq(pdf.docs()[0].provenance,pdfDocument.provenance);pdf.setResponder(async call=>receipt(call.body));await pdf.button('继续同一次保存').props.onClick();await pdf.settle();eq(pdf.requests[1].body.items[0].provenance,pdfDocument.provenance);eq(pdf.requests[1].body.operationId,frozen.operationId);eq(pdf.docs(),[]);
}
{
 const frozen={operationId:'pdf-bad-restore',generation:1,selfId:'A',items:[{clientItemId:pdfDocument.id,title:pdfDocument.name,text:pdfText,provenance:{...pdfDocument.provenance,fileHash:'f'.repeat(64)}}],hashes:{[pdfDocument.id]:hash(pdfText)}};const pdf=harness({storage:new Map([[bufferKey,JSON.stringify(buffer([pdfDocument],frozen))]])});pdf.render();await pdf.waitFor(()=>find(pdf.tree,node=>node.type==='fieldset')?.props.disabled===false);eq(pdf.requests,[],'same text with mismatched frozen provenance cannot restore or query an operation');eq(pdf.docs(),[]);
}

console.log(JSON.stringify({passed:true,checks,scope:'Actual React handlers with controlled hooks/effects/storage and synthetic request; no browser/provider/production calls'}));
