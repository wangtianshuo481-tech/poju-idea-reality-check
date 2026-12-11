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
function harness(component,props){const state=[],refs=[],effects=[],queue=[],storage=new Map(),calls=[];let si=0,ri=0,ei=0,tree,liveProps=props,responder=async()=>{throw Error('Unexpected request');};
 const react={...React,useState(value){const n=si++;if(!(n in state))state[n]=typeof value==='function'?value():value;return[state[n],next=>state[n]=typeof next==='function'?next(state[n]):next];},useRef(value){const n=ri++;return refs[n]??(refs[n]={current:value});},useEffect(fn,deps){const n=ei++,old=effects[n];if(!old||deps.some((v,i)=>!Object.is(v,old.deps[i]))){effects[n]={deps,cleanup:old?.cleanup};queue.push(()=>{old?.cleanup?.();effects[n].cleanup=fn();});}}};
 const cache=new Map();function load(path){path=resolve(path);if(cache.has(path))return cache.get(path);const mod={exports:{}};cache.set(path,mod.exports);const env={exports:mod.exports,module:mod,console,Date,Map,Set,Object,JSON,Error,Promise,URL,URLSearchParams,Blob,TextEncoder,crypto:webcrypto,document:{querySelector:()=>null},confirm:()=>true,sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},navigator:{clipboard:{writeText:async()=>{}}}};env.require=name=>{if(name==='react')return react;if(name==='react/jsx-runtime')return JSX;if(name==='lucide-react')return new Proxy({},{get:(_,key)=>props=>React.createElement('svg',{'data-icon':String(key),...props})});if(name.endsWith('.css'))return{};if(name==='./chat-reading')return{MessageSources:()=>React.createElement('span',null,'来源')};if(name.startsWith('.')){let next=resolve(dirname(path),name);if(!extname(next))next+=existsSync(next+'.ts')?'.ts':'.tsx';return load(next);}return native(name);};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,env);return mod.exports;}
 const exports=load(resolve(root,component==='SelfResults'?'components/workspace-index.tsx':'components/manuscript-workspace.tsx')),request=async(...args)=>{calls.push(args);return responder(...args);};liveProps={...props,request};
 const render=(patch={})=>{liveProps={...liveProps,...patch};si=ri=ei=0;tree=exports[component](liveProps);return tree;},runEffects=()=>{while(queue.length)queue.shift()();},rendered=()=>{render();return tree;};
 return{exports,load,calls,state,storage,setResponder:fn=>responder=fn,render,runEffects,rendered,get tree(){return tree;}};
}

// Batch 10 UI: a restricted kept manuscript shows exactly what its rights allow. Controlled React, mocked server, no writes.
const seed=harness('SaveManuscript',{world,actor,event:{},request(){}}),hash=seed.exports.manuscriptHash;
const AI='第一行：按方法整理的要点。\n第二行：仍在考虑。',OWN='第三行：我自己补充的话。',RESTRICTION='原来源已撤回、版本或授权已变化，仅供回看；请用新的表达重新说明。';
const event={id:'speech-a',selfId:'A',type:'speech',text:AI,createdAt:stamp,fictional:true};
const source=patch=>({ownerKey:world.ownerKey,generation:1,selfId:'A',event,record:{kind:'result',id:event.id,selfId:'A',selfName:actor.name,title:'AI回复',snippet:AI,createdAt:stamp,version:1,eventType:'speech',historical:false,readOnly:false,canContinue:true,restriction:'',...patch}});
const r1={id:'revision-1',sourceEventId:event.id,sourceHash:await hash(AI),parentRevisionId:null,designation:'kept',createdAt:stamp},content2=AI+'\n'+OWN;
const r2={id:'revision-2',sourceEventId:event.id,sourceHash:r1.sourceHash,parentRevisionId:r1.id,designation:'kept',content:content2,contentHash:await hash(content2),editor:'owner',createdAt:stamp};
const manuscript={id:'kept-a',selfId:'A',title:'受限稿件',currentRevisionId:r2.id,version:2,revisions:[r1,r2],createdAt:stamp,updatedAt:stamp};
const detail=(rights,selectedRevisionId=r2.id)=>({ownerKey:world.ownerKey,generation:1,selfId:'A',manuscript,selectedRevisionId,source:source(rights?{readOnly:true,canContinue:false,restriction:RESTRICTION}:{}),...(rights?{rights,ownText:selectedRevisionId===r2.id?OWN:''}:{rights:{ownerEdit:true,fullExport:true,ownTextExport:true,aiActions:true,basis:''}})});
const exportsOf=t=>all(t,n=>typeof n.type==='function'&&n.type.name==='FileExport');
async function scenario(rights,label){
 const record=harness('ManuscriptRecord',{world,actor,manuscriptId:manuscript.id,onBack(){},onContinue(){throw Error('Forbidden continuation');}});
 record.setResponder(async(path,body)=>{if(body)throw Error('No write expected');const rev=new URL('https://synthetic.invalid'+path).searchParams.get('revisionId')??r2.id;return detail(rights,rev);});
 record.render();record.runEffects();await flush();let tree=record.rendered();
 ok(text(tree).includes(manuscript.title),label+': manuscript shown');
 if(rights){ok(text(tree).includes('依据：'+rights.basis),label+': basis explained');ok(text(tree).includes(rights.ownerEdit?'可以亲手修改或恢复这版':'不能修改或恢复这版'),label+': edit right explained');ok(text(tree).includes('AI修改与带回聊天不再提供'));}
 const ex=exportsOf(tree);eq(ex[0].props.blocked,!(rights?.fullExport??true),label+': full export follows fullExport');
 eq(!!button(tree,'复制这版文字'),rights?.fullExport??true,label+': copy-all follows fullExport');
 eq(!!button(tree,'带回聊天继续修改'),!rights,label+': continuing in chat only when active');
 if(rights){eq(ex.length,2,label+': own-lines export offered');eq(ex[1].props.snapshot.text,OWN,label+': own-lines export contains only the owner lines');eq(ex[1].props.blocked,false);}
 else eq(ex.length,1,label+': no own-lines split while active');
 if(rights&&!rights.fullExport)await assert.rejects(()=>ex[0].props.load(),/不允许导出/),checks++;
 // An older version: restore follows ownerEdit.
 field(tree,'查看保留版本').props.onChange({target:{value:r1.id}});await flush();tree=record.rendered();
 eq(!!button(tree,'将这版恢复为当前稿'),rights?rights.ownerEdit:true,label+': restore follows ownerEdit');
 eq(record.calls.filter(c=>c[1]).length,0,label+': no writes');
 // The editor offers editing only when ownerEdit allows it.
 const editor=harness('ManuscriptEditor',{world,actor,detail:detail(rights),onReload:async()=>{}});editor.setResponder(async()=>{throw Error('No request expected');});editor.render();editor.runEffects();const et=editor.rendered();
 eq(!!button(et,'编辑这份稿件'),rights?rights.ownerEdit:true,label+': edit button follows ownerEdit');
 if(button(et,'编辑这份稿件')){button(et,'编辑这份稿件').props.onClick();const opened=editor.rendered();ok(field(opened,'编辑稿件正文'),label+': clicking edit actually opens the editor');eq(field(opened,'编辑稿件正文').props.value,content2,label+': editor starts from the current version');ok(button(opened,'保存为新版本')&&!button(opened,'保存为新版本').props.disabled,label+': save is available');}
}
await scenario({ownerEdit:false,fullExport:false,ownTextExport:true,aiActions:false,basis:'按你获得该方法时的条款'},'no-modify/no-download');
await scenario({ownerEdit:true,fullExport:true,ownTextExport:true,aiActions:false,basis:'按你获得该方法时的条款'},'modify+download');
await scenario({ownerEdit:false,fullExport:true,ownTextExport:true,aiActions:false,basis:'原来源已撤回、范围已变化或无法核对：不恢复为当前可用稿'},'withdrawn');
await scenario(null,'active');
// Malformed rights are rejected before use.
const bad={...detail({ownerEdit:'yes',fullExport:true,ownTextExport:true,aiActions:false,basis:''})};await assert.rejects(()=>seed.exports.checkedManuscriptDetail(bad,world,actor,manuscript.id),/可做事项/);checks++;
const lying={...detail(null),source:source({readOnly:true,canContinue:false,restriction:RESTRICTION})};await assert.rejects(()=>seed.exports.checkedManuscriptDetail(lying,world,actor,manuscript.id),/可做事项/,'AI rights on a read-only source are rejected');checks++;
console.log(JSON.stringify({passed:true,checks,scope:'Controlled React: restricted kept manuscript shows edit/restore/copy/export controls exactly as its rights allow; own-lines export carries only owner lines; malformed rights rejected; no writes. Not browser.',realProviderCalls:0,productionWrites:0}));
