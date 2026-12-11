import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {webcrypto} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),native=createRequire(import.meta.url);
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},stamp='2026-11-03T00:00:00.000Z';
const actor={id:'A',name:'合成A',version:1,lifecycleVersion:0},world={ownerKey:'synthetic-owner',generation:1,selves:[actor],workspaces:[],events:[],runs:[],memories:[],materials:[],drafts:[],ai:{configured:true}};
const text=node=>node==null||typeof node==='boolean'?'':typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.props?.children);
const all=(tree,p,result=[])=>{if(Array.isArray(tree)){tree.forEach(n=>all(n,p,result));return result;}if(!tree||typeof tree!=='object')return result;if(p(tree))result.push(tree);all(tree.props?.children,p,result);return result;};
const find=(t,p)=>all(t,p)[0],button=(t,s)=>find(t,n=>n.type==='button'&&text(n)===s),field=(t,s)=>find(t,n=>n.props?.['aria-label']===s),flush=()=>new Promise(r=>setTimeout(r,20));
function harness(component,props,storage=new Map()){const state=[],refs=[],effects=[],queue=[],calls=[];let si=0,ri=0,ei=0,tree,liveProps=props,responder=async()=>{throw Error('Unexpected request');};
 const react={...React,useState(value){const n=si++;if(!(n in state))state[n]=typeof value==='function'?value():value;return[state[n],next=>state[n]=typeof next==='function'?next(state[n]):next];},useRef(value){const n=ri++;return refs[n]??(refs[n]={current:value});},useEffect(fn,deps){const n=ei++,old=effects[n];if(!old||deps.some((v,i)=>!Object.is(v,old.deps[i]))){effects[n]={deps,cleanup:old?.cleanup};queue.push(()=>{old?.cleanup?.();effects[n].cleanup=fn();});}}};
 const cache=new Map();function load(path){path=resolve(path);if(cache.has(path))return cache.get(path);const mod={exports:{}};cache.set(path,mod.exports);const env={exports:mod.exports,module:mod,console,Date,Map,Set,Object,JSON,Error,Promise,URL,URLSearchParams,Blob,TextEncoder,setInterval,clearInterval,crypto:webcrypto,document:{querySelector:()=>null},confirm:()=>true,sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},navigator:{clipboard:{writeText:async()=>{}}}};env.require=name=>{if(name==='react')return react;if(name==='react/jsx-runtime')return JSX;if(name==='lucide-react')return new Proxy({},{get:(_,key)=>props=>React.createElement('svg',{'data-icon':String(key),...props})});if(name.endsWith('.css'))return{};if(name==='./chat-reading')return{MessageSources:()=>React.createElement('span',null,'来源')};if(name.startsWith('.')){let next=resolve(dirname(path),name);if(!extname(next))next+=existsSync(next+'.ts')?'.ts':'.tsx';return load(next);}return native(name);};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,env);return mod.exports;}
 const exports=load(resolve(root,'components/temporary-artifact-workspace.tsx')),request=async(...args)=>{calls.push(args);return responder(...args);};liveProps={...props,request};
 const render=(patch={})=>{liveProps={...liveProps,...patch};si=ri=ei=0;tree=exports[component](liveProps);return tree;},runEffects=()=>{while(queue.length)queue.shift()();},rendered=()=>{render();return tree;};
 return{exports,load,calls,state,storage,setResponder:fn=>responder=fn,render,runEffects,rendered,get tree(){return tree;}};
}
const until=async(predicate,label)=>{for(let i=0;i<500;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('Timed out: '+label);};
const nodeHash=async text=>[...new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x),requestHash=async v=>nodeHash(canonical(v)),uid=()=>crypto.randomUUID();
// Batch 4 UI: a restricted result shows exactly what its rights allow. Controlled React, mocked server.
const exportsOf=t=>all(t,n=>typeof n.type==='function'&&n.type.name==='FileExport');
const AI='第一段：按方法整理。\n第二段：仍在考虑。',OWN='第三段：我自己补充的话。';
async function scenario(rights,restriction,expectEdit){
 const taskId=uid(),msgId=uid(),runId=uid(),task={id:taskId,title:'受限成果',version:2,intentVersion:2,draft:'',messages:[{id:uid(),role:'user',text:'整理一下。',runId,createdAt:stamp},{id:msgId,role:'assistant',text:AI,runId,createdAt:stamp}],createdAt:stamp,updatedAt:stamp};
 const r1={id:uid(),parentRevisionId:null,content:AI,contentHash:await nodeHash(AI),editor:'original',createdAt:stamp},content2=AI+'\n'+OWN,r2={id:uid(),parentRevisionId:r1.id,content:content2,contentHash:await nodeHash(content2),editor:'owner',createdAt:stamp};
 const artifact={id:uid(),taskId,title:task.title,sourceMessageId:msgId,sourceHash:r1.contentHash,currentRevisionId:r2.id,version:2,revisions:[r1,r2],suggestions:[],createdAt:stamp,updatedAt:stamp},scope={ownerKey:world.ownerKey,generation:1,taskId};
 const env={...scope,artifact,readOnly:true,restriction,rights,ownText:OWN};let posts=0;
 const h=harness('TemporaryArtifactWorkspace',{world,task,intent:null,onIntentConsumed(){},onInsert(){}});
 h.setResponder(async(path,body)=>{if(body){posts++;throw Error('No write expected');}return path.endsWith('/artifacts')?{...scope,items:[env]}:env;});
 h.render();h.runEffects();await until(()=>text(h.rendered()).includes('受限成果 · 2个版本'),'list');find(h.rendered(),x=>x.type==='button'&&text(x).includes('受限成果')).props.onClick();h.runEffects();await until(()=>text(h.rendered()).includes(restriction),'restricted result shown');const tree=h.rendered();
 eq(!!button(tree,'编辑正文'),expectEdit,'Edit button follows ownerEdit');
 ok(text(tree).includes('依据：'+rights.basis),'Basis is explained');
 const ex=exportsOf(tree);eq(ex[0].props.blocked,!rights.fullExport,'Full export follows fullExport');
 eq(ex.length,2,'Own-lines export offered');eq(ex[1].props.snapshot.text,OWN,'Own-lines export contains only the owner lines');
 ok(!button(tree,'生成修改建议')||button(tree,'生成修改建议').props.disabled,'AI suggestion unavailable');eq(posts,0);
}
await scenario({ownerEdit:false,fullExport:false,ownTextExport:true,aiActions:false,basis:'按你获得时第1号报价的条款'},'原成果的方法已取消选择或使用权已结束：当时条款不允许修改输出，仅供回看；可以只导出你亲手写的文字。',false);
await scenario({ownerEdit:true,fullExport:true,ownTextExport:true,aiActions:false,basis:'按你获得时第2号报价的条款'},'原成果的方法已取消选择或使用权已结束：按当时条款仍可亲手修改；AI修改和原方法不再提供。',true);
console.log(JSON.stringify({passed:true,checks,scope:'Controlled React: restricted result shows edit/export controls exactly as its rights allow; own-lines export carries only owner lines; no writes. Not browser.',realProviderCalls:0,productionWrites:0}));