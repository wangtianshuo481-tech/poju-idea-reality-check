import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';import {resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';import vm from 'node:vm';import ts from 'typescript';import React from 'react';import * as JSX from 'react/jsx-runtime';import {webcrypto} from 'node:crypto';import {createIslandHost} from '../island-test-host.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),requireNode=createRequire(import.meta.url);let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const label=n=>n==null||typeof n==='boolean'?'':['string','number'].includes(typeof n)?String(n):Array.isArray(n)?n.map(label).join(''):label(n.props?.children);function find(n,p){if(!n||typeof n!=='object')return null;if(Array.isArray(n)){for(const c of n){const v=find(c,p);if(v)return v;}return null;}return p(n)?n:find(n.props?.children,p);}const button=(tree,t)=>find(tree,n=>n.type==='button'&&label(n)===t);async function until(p){for(let i=0;i<200;i++){if(p())return;await new Promise(r=>setTimeout(r,0));}throw Error('UI did not settle');}
function harness(){let si=0,ri=0,ei=0;const states=[],refs=[],deps=[],pending=[],cleanups=[],timers=new Map();let tid=0;const hooks={...React,useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];},useRef(v){const i=ri++;if(!(i in refs))refs[i]={current:v};return refs[i];},useEffect(fn,d){const i=ei++;if(!deps[i]||d.some((v,k)=>!Object.is(v,deps[i][k]))){deps[i]=d;pending.push(fn);}}};const cache=new Map();function load(file){file=resolve(file);if(cache.has(file))return cache.get(file);const box={exports:{},crypto:webcrypto,TextEncoder,Date,Intl,URLSearchParams,console,setTimeout:(fn,ms)=>{timers.set(++tid,{fn,ms});return tid;},clearTimeout:id=>timers.delete(id)};box.module={exports:box.exports};box.require=name=>{if(name==='react')return hooks;if(name==='react/jsx-runtime')return JSX;if(name.endsWith('.css'))return{};if(!name.startsWith('.'))return requireNode(name);let target=resolve(dirname(file),name);if(!existsSync(target))target+=existsSync(target+'.ts')?'.ts':'.tsx';return load(target);};cache.set(file,box.exports);vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,box);return box.exports;}
 const exports=load(root+'/components/goal-change.tsx');return{exports,states,timers,render(props){si=ri=ei=0;return exports.GoalChangePanel(props);},effects(){for(const effect of pending.splice(0)){const cleanup=effect();if(cleanup)cleanups.push(cleanup);}}};}
// Batch 2 UI: the goal change panel in controlled React against actual HTTP/SQLite handlers.
const h=await createIslandHost({owner:'b14-goal-ui',caller:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成界面回复。',sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]})});const requests=[];async function req(path,body,method){requests.push({path,body,method});const r=await h.http(method??(body?'POST':'GET'),path.replace(/^\/api/,''),body),v=await r.json();if(!r.ok)throw Object.assign(Error(v.error.message),{status:r.status});return v;}
const all=(node,p)=>{if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(n=>all(n,p));return[...(p(node)?[node]:[]),...all(node.props?.children,p)];};
try{
 const a=(await req('/api/selves',op({name:'界面合成分身',idea:'仅用于受控交互'}),'POST')).self;
 const talk=async text=>{const w0=await req('/api/world');const run=(await req('/api/runs',op({selfId:a.id,baseVersion:w0.selves.find(s=>s.id===a.id).version,kind:'talk',text,materialIds:[]}),'POST')).run;await req(`/api/runs/${run.id}/advance`,op({expectedIndex:0}),'POST');return (await req('/api/world')).events.find(e=>e.runId===run.id&&e.type==='user');};
 const first=await talk('合成：我在考虑申请硕士；每周学Python三小时。');
 const g1=(await req('/api/memories',op({selfId:a.id,sourceEventId:first.id,text:'考虑申请硕士',subject:'self',kind:'consideration',guidance:{role:'goal',state:'considering',deadline:'2027-03-31'}}),'POST')).memory;
 const g2=(await req('/api/memories',op({selfId:a.id,sourceEventId:first.id,text:'每周学Python三小时',subject:'self',kind:'consideration',guidance:{role:'next_step',state:'confirmed'}}),'POST')).memory;
 const news=await talk('合成：调岗了，今年先不申请，Python先停。');
 let world=await req('/api/world');requests.length=0;
 const props=()=>({world,actor:world.selves.find(s=>s.id===a.id),sources:world.events.filter(e=>e.selfId===a.id),request:req,refresh:async()=>{world=await req('/api/world');return world;},disabled:false});
 const H=harness();let tree=H.render(props());H.effects();
 eq(requests.length,0,'Opening the panel calls nothing');ok(label(tree).includes('考虑申请硕士')&&label(tree).includes('每周学Python三小时'));
 const msg=()=>H.states.find(s=>typeof s==='string'&&/预览|采用|请|记录/.test(s))??'';
 // Guard rails before any request.
 button(tree,'查看影响').props.onClick();await until(()=>msg().includes('请先选择'));eq(requests.length,0);
 const selects=t=>all(t,n=>n.type==='select');selects(tree)[0].props.onChange({target:{value:news.id}});tree=H.render(props());
 button(tree,'查看影响').props.onClick();await until(()=>msg().includes('至少为一个目标'));eq(requests.length,0);
 const article=(t,text)=>all(t,n=>n.type==='article').find(x=>label(x).includes(text));
 const fieldIn=(t,text,type)=>all(article(t,text),n=>n.type==='label').find(l=>label(l).startsWith(type));
 const input=(lab)=>all(lab,n=>['select','input','textarea'].includes(n.type))[0];
 input(fieldIn(tree,'考虑申请硕士','这项怎么处理')).props.onChange({target:{value:'revise'}});tree=H.render(props());
 input(fieldIn(tree,'考虑申请硕士','理由')).props.onChange({target:{value:'调岗后今年先不申请'}});tree=H.render(props());
 input(fieldIn(tree,'考虑申请硕士','修订后的文字')).props.onChange({target:{value:'明年再决定是否申请硕士'}});tree=H.render(props());
 input(fieldIn(tree,'考虑申请硕士','截止日期')).props.onChange({target:{value:''}});tree=H.render(props());
 input(fieldIn(tree,'每周学Python三小时','这项怎么处理')).props.onChange({target:{value:'pause'}});tree=H.render(props());
 button(tree,'查看影响').props.onClick();await until(()=>msg().includes('请为每个要处理的目标写一句理由'));eq(requests.length,0,'A missing reason is caught before any request');
 input(fieldIn(tree,'每周学Python三小时','理由')).props.onChange({target:{value:'先停'}});tree=H.render(props());
 button(tree,'查看影响').props.onClick();await until(()=>msg().includes('只是预览'));tree=H.render(props());
 const shown=label(tree);ok(shown.includes('修订')&&shown.includes('明年再决定是否申请硕士')&&shown.includes('暂缓'),'Preview shows before and after');ok(shown.includes('截止日由2027-03-31改为无'),'Deadline change is surfaced');
 eq(requests.filter(r=>r.path==='/api/guidance/changes').length,0,'Nothing saved by preview');eq(world.memories.find(m=>m.id===g1.id).version,1);
 button(tree,'采用这些调整').props.onClick();await until(()=>msg().startsWith('已采用'));await until(()=>world.memories.find(m=>m.id===g1.id).version===2);tree=H.render(props());
 const m1=world.memories.find(m=>m.id===g1.id),m2=world.memories.find(m=>m.id===g2.id);
 eq([m1.text,m1.guidance.deadline,m1.version],['明年再决定是否申请硕士',undefined,2]);eq(m2.guidance.state,'paused');eq(m1.guidanceHistory[0].text,'考虑申请硕士');
 ok(!requests.some(r=>r.path==='/api/runs'),'No model call');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,productionWrites:0,scope:'Controlled React GoalChangePanel with actual HTTP/SQLite: trigger/action/reason guards, revise+pause preview with deadline note, adopt and refreshed goals; not a real browser.'}));
}finally{h.cleanup();}