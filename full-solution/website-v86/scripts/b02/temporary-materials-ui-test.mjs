import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {webcrypto,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {createIslandHost} from '../island-test-host.mjs';
const requireNode=createRequire(import.meta.url),hash=text=>createHash('sha256').update(text).digest('hex'),json=x=>JSON.parse(JSON.stringify(x));
let checks=0;const ok=(x,m)=>{assert.ok(x,m);checks++},eq=(a,b,m)=>{assert.deepEqual(json(a),json(b),m);checks++};
function find(node,p){if(!node)return null;if(Array.isArray(node)){for(const x of node){const r=find(x,p);if(r)return r;}return null;}if(typeof node!=='object')return null;if(p(node))return node;return find(node.props?.children,p);}
const text=n=>n==null||typeof n==='boolean'?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const transpile=file=>ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const prov={exports:{}};vm.runInNewContext(transpile('../../lib/material-provenance.ts'),{module:prov,exports:prov.exports,require:requireNode,crypto:webcrypto,TextEncoder,Uint8Array});
const libModule=(rel,deps={})=>{const m={exports:{}};vm.runInNewContext(transpile('../../lib/'+rel+'.ts'),{module:m,exports:m.exports,require:name=>deps[name]??requireNode(name)});return m.exports;};
const grounding=libModule('grounding-types'),reliability=libModule('reply-reliability-types',{'./grounding-types':grounding}),evidence=libModule('reply-evidence-schema',{'./grounding-types':grounding,'./reply-reliability-types':reliability}),methods=libModule('task-method-types'),ruleTypes=libModule('rule-check-types'),navigatorTypes=libModule('task-navigator-types',{'./task-method-types':methods,'./rule-check-types':ruleTypes});
const types={exports:{}};vm.runInNewContext(transpile('../../lib/temporary-task-types.ts'),{module:types,exports:types.exports,require:name=>name==='./material-provenance'?prov.exports:name==='./task-method-types'?methods:name==='./task-navigator-types'?navigatorTypes:name==='./reply-evidence-schema'?evidence:requireNode(name)});
function harness(host,world,task,storage=new Map()){
 let cells=[],cursor=0,effects=[],dirty=true,tree,blocked=false,loseAfterCommit=false,storageFail=false;const requests=[];
 const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
 const hooks={...React,useState(initial){let i=cursor++;if(!cells[i])cells[i]={value:typeof initial==='function'?initial():initial};return[cells[i].value,next=>{const value=typeof next==='function'?next(cells[i].value):next;if(!Object.is(value,cells[i].value)){cells[i].value=value;dirty=true;}}];},useRef(value){let i=cursor++;if(!cells[i])cells[i]={value:{current:value}};return cells[i].value;},useEffect(fn,deps){let i=cursor++,old=cells[i];if(!old||!same(old.deps,deps)){cells[i]={deps,cleanup:old?.cleanup};effects.push({i,fn});}}};
 const sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(storageFail)throw Error('storage blocked');storage.set(k,v);},removeItem:k=>storage.delete(k)};
 const component={exports:{}};const context={module:component,exports:component.exports,require:name=>name==='react'?hooks:name==='react/jsx-runtime'?JSX:name==='../lib/temporary-task-types'?types.exports:name==='../lib/material-provenance'?prov.exports:requireNode(name),crypto:webcrypto,TextEncoder,Uint8Array,Date,JSON,Map,Set,Promise,sessionStorage,console};
 vm.runInNewContext(transpile('../../components/temporary-task-materials.tsx'),context);
 const onBlockedChange=value=>{blocked=value;},DocumentInput=()=>null;
 let props={world,task,DocumentInput,disabled:false,onBlockedChange,onAccept:async value=>{props.task=value;dirty=true;},request:async(path,body,method)=>{requests.push({path,body:body?json(body):null,method:method??(body?'POST':'GET')});const r=await host.http(body?(method??'POST'):'GET',path.replace(/^\/api/,''),body);const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error.message),{status:r.status,code:data.error.code});if(loseAfterCommit&&body){loseAfterCommit=false;throw Error('合成回执丢失');}return data;}};
 function render(){cursor=0;effects=[];dirty=false;tree=component.exports.TemporaryTaskMaterials(props);tree.props.ref.current={querySelector:()=>null};for(const {i,fn}of effects){cells[i].cleanup?.();cells[i].cleanup=fn();}return tree;}
 async function settle(){for(let i=0;i<80;i++){await new Promise(r=>setTimeout(r,0));if(dirty)render();else if(i>2)return;}throw Error('UI did not settle');}
 const button=label=>find(tree,n=>n.type==='button'&&text(n)===label);
 const setDocuments=docs=>{const input=find(tree,n=>n.type===DocumentInput);assert.ok(input);input.props.onChange(docs);};
 return{render,settle,button,setDocuments,requests,storage,get tree(){return tree},setTask(next){props.task=next;dirty=true;},get task(){return props.task},get blocked(){return blocked},loseOnce(){loseAfterCommit=true},failStorage(){storageFail=true}};
}
async function waitFor(h,predicate,message){for(let i=0;i<100;i++){await h.settle();if(predicate())return;await new Promise(r=>setTimeout(r,2));}throw Error(message);}
const host=await createIslandHost({owner:'b02-temp-ui',caller:async()=>{throw Error('Unexpected model call');}});
try{
 const world=await host.call('GET','/world'),base=(await host.call('POST','/temporary-tasks',{generation:1,operationId:crypto.randomUUID(),text:'问题原话。'})).task;
 const makeDoc=text=>({id:crypto.randomUUID(),name:'合成文件.txt',text,hash:hash(text),characters:text.length,origin:'owner_confirmed_text',createdAt:new Date().toISOString()});
 const h=harness(host,world,base);h.render();await h.settle();const first=makeDoc('合成资料原文。');h.setDocuments([first]);await h.settle();ok(h.blocked,'Unconfirmed save prevents a message being sent');h.button('保存并加入本次消息').props.onClick();await waitFor(h,()=>h.task.materials?.length===1,'First material save did not settle');eq(h.requests.filter(x=>x.method==='POST').length,1);eq(h.task.materials[0].text,first.text);eq(h.task.materials[0].selected,true);eq(h.blocked,false);eq(h.storage.size,0);
 const second=makeDoc('第二份合成资料。');h.setDocuments([second]);await h.settle();h.loseOnce();h.button('保存并加入本次消息').props.onClick();await waitFor(h,()=>h.requests.filter(x=>x.method==='POST').length===2&&!!h.button('核对这次保存'),'Lost receipt did not settle');await new Promise(r=>setTimeout(r,20));await h.settle();ok(h.button('核对这次保存'),'Unknown acknowledgement keeps a check action');eq(h.blocked,true);eq(h.requests.filter(x=>x.method==='POST').length,2);const stored=[...h.storage.values()][0];ok(stored.includes(second.text),'Confirmed text is preserved locally during uncertain acknowledgement');
 const recovered=harness(host,world,h.task,h.storage);recovered.render();await recovered.settle();eq(recovered.requests.length,0,'Opening a pending batch does not send or retry');recovered.button('核对这次保存').props.onClick();await waitFor(recovered,()=>recovered.task.materials?.length===2,'Read-only recovery did not settle');eq(recovered.requests.map(x=>x.method),['GET']);eq(recovered.task.materials.length,2);eq(recovered.blocked,false);eq(recovered.storage.size,0);
 const third=makeDoc('设备暂存失败的资料。');const blocked=harness(host,world,recovered.task);blocked.render();await blocked.settle();blocked.setDocuments([third]);await blocked.settle();blocked.failStorage();blocked.button('保存并加入本次消息').props.onClick();await waitFor(blocked,()=>blocked.blocked,'Storage block did not settle');await new Promise(r=>setTimeout(r,20));await blocked.settle();eq(blocked.requests.length,0,'No mutation occurs without an operation recovery marker');eq(blocked.blocked,true,'Input remains blocked for review');
 {const sent=harness(host,world,blocked.task);sent.render();await sent.settle();sent.setDocuments([makeDoc('发送前的合成资料。')]);await sent.settle();sent.button('保存并加入本次消息').props.onClick();await waitFor(sent,()=>JSON.stringify(sent.tree).includes('尚未发送给AI'),'Saved status did not appear');sent.setTask({...sent.task,messages:[...(sent.task.messages??[]),{id:crypto.randomUUID(),role:'user',text:'合成发送',createdAt:new Date().toISOString()}]});await sent.settle();ok(!JSON.stringify(sent.tree).includes('尚未发送给AI'),'After a message is sent the materials no longer say they are unsent');}
 console.log(JSON.stringify({passed:true,checks,scope:'Actual temporary material handlers, synthetic browser storage and isolated HTTP/SQLite; no real browser/provider'}));
}finally{host.cleanup();}
