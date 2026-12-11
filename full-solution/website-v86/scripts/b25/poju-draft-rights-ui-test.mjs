// New UI (破局AI) current draft under restricted rights, 2026-11-07 status review findings:
//  1 full export must follow the terms the owner got (it only looked at the save state before);
//  2 the read-only note must show the server's reason (it read restriction.message from a string and always fell back).
// Controlled React with a mocked server; no browser, no model, no writes.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {webcrypto} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),native=createRequire(import.meta.url);
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},stamp='2026-11-07T00:00:00.000Z';
const world={ownerKey:'synthetic-owner',generation:1,selves:[],workspaces:[],events:[],runs:[],memories:[],materials:[],drafts:[],ai:{configured:true}};
const text=node=>node==null||typeof node==='boolean'?'':typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.props?.children);
const all=(tree,p,result=[])=>{if(Array.isArray(tree)){tree.forEach(n=>all(n,p,result));return result;}if(!tree||typeof tree!=='object')return result;if(p(tree))result.push(tree);all(tree.props?.children,p,result);return result;};
const exportsOf=t=>all(t,n=>typeof n.type==='function'&&n.type.name==='FileExport');
function harness(props){const state=[],refs=[],effects=[],queue=[],store=new Map();let si=0,ri=0,ei=0,tree,responder=async()=>{throw Error('Unexpected request');};const calls=[];
 const react={...React,useState(value){const n=si++;if(!(n in state))state[n]=typeof value==='function'?value():value;return[state[n],next=>state[n]=typeof next==='function'?next(state[n]):next];},useRef(value){const n=ri++;return refs[n]??(refs[n]={current:value});},useEffect(fn,deps){const n=ei++,old=effects[n];if(!old||!deps||deps.some((v,i)=>!Object.is(v,old.deps?.[i]))){effects[n]={deps,cleanup:old?.cleanup};queue.push(()=>{old?.cleanup?.();effects[n].cleanup=fn();});}}};
 const cache=new Map();function load(path){path=resolve(path);if(cache.has(path))return cache.get(path);const mod={exports:{}};cache.set(path,mod.exports);const env={exports:mod.exports,module:mod,console,Date,Map,Set,Object,JSON,Error,Promise,URL,URLSearchParams,Blob,TextEncoder,setTimeout,clearTimeout,setInterval,clearInterval,crypto:webcrypto,document:{querySelector:()=>null,createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},confirm:()=>true,navigator:{clipboard:{writeText:async()=>{}}}};
  env.require=name=>{if(name==='react')return react;if(name==='react/jsx-runtime')return JSX;if(name==='lucide-react')return new Proxy({},{get:(_,key)=>p=>React.createElement('svg',{'data-icon':String(key),...p})});if(name.endsWith('.css'))return{};if(name.startsWith('.')){let next=resolve(dirname(path),name);if(!extname(next))next+=existsSync(next+'.ts')?'.ts':'.tsx';return load(next);}return native(name);};
  vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,env);return mod.exports;}
 const exp=load(resolve(root,'components/poju/poju-draft.tsx')),request=async(...args)=>{calls.push(args);return responder(...args);};
 const render=()=>{si=ri=ei=0;tree=exp.PojuDraft({...props,request});return tree;};
 return{calls,setResponder:fn=>responder=fn,render,runEffects:()=>{while(queue.length)queue.shift()();}};
}
const hash=async t=>[...new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].map(v=>v.toString(16).padStart(2,'0')).join('');
const AI='## 1. 计划\n第一段：按方法整理。',OWN='我自己补充的话。',CONTENT=AI+'\n'+OWN;
async function scenario(label,{readOnly,restriction,rights,ownText}){
 const taskId=crypto.randomUUID(),rev={id:crypto.randomUUID(),parentRevisionId:null,content:CONTENT,contentHash:await hash(CONTENT),editor:'owner',createdAt:stamp};
 const artifact={id:crypto.randomUUID(),taskId,title:'受限稿',sourceMessageId:crypto.randomUUID(),sourceHash:rev.contentHash,currentRevisionId:rev.id,version:1,revisions:[rev],suggestions:[],createdAt:stamp,updatedAt:stamp};
 const envelope={ownerKey:world.ownerKey,generation:1,taskId,artifact,readOnly,restriction,rights,...ownText!==undefined?{ownText}:{}};
 const task={id:taskId,title:'受限稿',version:1,intentVersion:1,draft:'',messages:[],materials:[],createdAt:stamp,updatedAt:stamp};
 const noop=()=>{},h=harness({world,task,envelope,request:null,onSaved:async()=>{},onInfo:noop,onError:noop,onCompose:noop,onUpdateFromUpstream:noop,onCheck:noop,onUnlink:noop,onOpen:noop});
 let posts=0;h.setResponder(async(path,body)=>{if(body){posts++;throw Error('No write expected');}return envelope;});
 h.render();h.runEffects();const tree=h.render();
 return{tree,envelope,posts:()=>posts,label};
}
// 1 Terms do not allow full export: blocked, with the reason; own lines offered; the export re-checks the server.
{const reason='原成果的方法已取消选择或使用权已结束：当时条款不允许修改输出，仅供回看；可以只导出你亲手写的文字。';
 const s=await scenario('no full export',{readOnly:true,restriction:reason,rights:{ownerEdit:false,fullExport:false,ownTextExport:true,aiActions:false,basis:'按你获得时第1号报价的条款'},ownText:OWN});
 const t=text(s.tree),ex=exportsOf(s.tree);
 ok(t.includes(reason),'the server reason is shown, not the fallback');ok(!t.includes('使用条件已变化'),'no fallback text');
 ok(t.includes('依据：按你获得时第1号报价的条款'),'the basis is shown');ok(t.includes('不能导出全文'),'says full export is not allowed');
 eq(ex.length,2,'full export plus own-lines export');eq(ex[0].props.blocked,true,'full export blocked by the terms');ok(ex[0].props.blockedNote.includes('条款不允许下载全文'),'blocked note names the terms');
 await assert.rejects(ex[0].props.load(),/条款不允许/);checks++;
 eq(ex[1].props.snapshot.text,OWN,'own-lines export carries only the owner lines');ok(ex[1].props.snapshot.title.endsWith('（本人文字）'),'own-lines file is named as such');
 const own=await ex[1].props.load();eq(own.text,OWN,'own-lines export loads the owner lines from the server');eq(s.posts(),0,'no writes');}
// 2 Terms allow full export: not blocked; own lines still offered.
{const s=await scenario('full export allowed',{readOnly:true,restriction:'原成果的方法已取消选择或使用权已结束：按当时条款仍可亲手修改；AI修改和原方法不再提供。',rights:{ownerEdit:true,fullExport:true,ownTextExport:true,aiActions:false,basis:'按你获得时第2号报价的条款'},ownText:OWN});
 const ex=exportsOf(s.tree),t=text(s.tree);eq(ex[0].props.blocked,false,'full export allowed by the terms');eq(ex.length,2,'own-lines export still offered');
 ok(t.includes('可以导出全文'),'says full export is allowed');ok(t.includes('按条款可以亲手修改，这类稿暂时只能在这里查看')&&!t.includes('完整版'),'says editing is allowed by the terms but this kind of draft is view-only here, without sending the owner to the old interface');
 const full=await ex[0].props.load();eq(full.text,CONTENT,'full export loads the current version');}
// 3 Not restricted: as before.
{const s=await scenario('active',{readOnly:false,restriction:'',rights:{ownerEdit:true,fullExport:true,ownTextExport:true,aiActions:true,basis:''}});
 const ex=exportsOf(s.tree);eq(ex.length,1,'one export');eq(ex[0].props.blocked,false,'export available');ok(!text(s.tree).includes('只能查看'),'no read-only note');}
// 4 Read-only without readable rights: fails closed.
{const s=await scenario('missing rights',{readOnly:true,restriction:'原回复依赖的任务资料已取消选择或无法核对，仅供回看。'});
 const ex=exportsOf(s.tree),t=text(s.tree);eq(ex.length,1,'no own-lines export without rights');eq(ex[0].props.blocked,true,'full export blocked when rights are missing');ok(t.includes('原回复依赖的任务资料已取消选择'),'reason shown');}
console.log(JSON.stringify({passed:true,checks,scope:'破局AI current draft: full export follows the terms (blocked unless allowed; re-checked on export); own-lines export; read-only note shows the server reason and basis. Controlled React, mocked server; not browser.',realProviderCalls:0,productionWrites:0}));
