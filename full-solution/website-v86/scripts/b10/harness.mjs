import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {webcrypto} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(import.meta.url);
export function harness(file='components/market-receipt.tsx',exportName='MarketReceiptCard'){
 let si=0,ri=0,ei=0,ci=0,tid=0;const callbacks=[];const states=[],refs=[],deps=[],pending=[],cleanups=[],timers=new Map(),downloads=[],cache=new Map();
 const hooks={...React,useCallback(fn,deps){const i=ci++,old=callbacks[i];if(!old||deps.some((v,k)=>!Object.is(v,old.deps[k])))callbacks[i]={fn,deps};return callbacks[i].fn;},useState(value){const i=si++;if(!(i in states))states[i]=typeof value==='function'?value():value;return[states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];},useRef(value){const i=ri++;return refs[i]??(refs[i]={current:value});},useEffect(fn,d){const i=ei++;if(!deps[i]||d.some((v,k)=>!Object.is(v,deps[i][k]))){deps[i]=d;pending.push({i,fn});}}};
 const blobs=new Map(),storage=new Map();let href='https://example.org/';const box={get location(){return {href,search:new URL(href).search};},history:{replaceState(_a,_b,url){href=String(url);}},confirm:()=>true,sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},structuredClone,crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,Blob,Date,Intl,URLSearchParams,console,setTimeout:(fn,ms)=>{timers.set(++tid,{fn,ms});return tid;},clearTimeout:id=>timers.delete(id),URL:Object.assign(class extends URL {},{createObjectURL:b=>{const id='blob:synthetic-'+blobs.size;blobs.set(id,b);return id;},revokeObjectURL:id=>blobs.delete(id)}),document:{createElement:()=>{const a={click(){downloads.push({name:a.download,blob:blobs.get(a.href)});}};return a;}}};
 function load(file){file=resolve(root,file);if(cache.has(file))return cache.get(file);const c={...box,exports:{}};c.module={exports:c.exports};c.require=name=>{if(name==='react')return hooks;if(name==='react/jsx-runtime')return JSX;if(name.endsWith('.css'))return{};if(!name.startsWith('.'))return require(name);let path=resolve(dirname(file),name);if(!existsSync(path))path+=existsSync(path+'.ts')?'.ts':'.tsx';return load(path);};cache.set(file,c.exports);vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,c);return c.exports;}
 const exports=load(file);
 return {exports,load,states,timers,downloads,storage,render(props){si=ri=ei=ci=0;return exports[exportName](props);},effects(){for(const{i,fn}of pending.splice(0)){cleanups[i]?.();cleanups[i]=fn();}},unmount(){for(const fn of cleanups)fn?.();},timeout(){for(const timer of [...timers.values()].filter(t=>t.ms===15000))timer.fn();}};
}
export const label=n=>n==null||typeof n==='boolean'?'':['string','number'].includes(typeof n)?String(n):Array.isArray(n)?n.map(label).join(''):label(n.props?.children);
export function find(n,p){if(!n||typeof n!=='object')return null;if(Array.isArray(n)){for(const c of n){const v=find(c,p);if(v)return v;}return null;}return p(n)?n:find(n.props?.children,p);}
export const button=(tree,t)=>find(tree,n=>n.type==='button'&&label(n)===t);
export function selects(tree){const result=[];function visit(n){if(!n||typeof n!=='object')return;if(Array.isArray(n))return n.forEach(visit);if(n.type==='select')result.push(n);visit(n.props?.children);}visit(tree);return result;}
