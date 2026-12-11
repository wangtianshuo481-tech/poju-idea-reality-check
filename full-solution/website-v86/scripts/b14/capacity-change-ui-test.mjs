import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';import {resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';import vm from 'node:vm';import ts from 'typescript';import React from 'react';import * as JSX from 'react/jsx-runtime';import {webcrypto} from 'node:crypto';import {createIslandHost} from '../island-test-host.mjs';
// Batch 2 UI: CapacityChange in controlled React against the actual HTTP/SQLite handlers
// (isolated database, synthetic data, no AI). Not a real browser.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),requireNode=createRequire(import.meta.url);let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const label=n=>n==null||typeof n==='boolean'?'':['string','number'].includes(typeof n)?String(n):Array.isArray(n)?n.map(label).join(''):label(n.props?.children);
const all=(node,p)=>{if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(n=>all(n,p));return[...(p(node)?[node]:[]),...all(node.props?.children,p)];};
const button=(tree,t)=>all(tree,n=>n.type==='button'&&(label(n)===t||n.props['aria-label']===t))[0];
async function until(p,what='UI'){for(let i=0;i<400;i++){if(p())return;await new Promise(r=>setTimeout(r,0));}throw Error(what+' did not settle');}
function harness(){let si=0,ri=0,ei=0;const states=[],refs=[],deps=[],pending=[];const hooks={...React,useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];},useRef(v){const i=ri++;if(!(i in refs))refs[i]={current:v};return refs[i];},useEffect(fn,d){const i=ei++;if(!deps[i]||d.some((v,k)=>!Object.is(v,deps[i][k]))){deps[i]=d;pending.push(fn);}}};const cache=new Map();
 function load(file){file=resolve(file);if(cache.has(file))return cache.get(file);const box={exports:{},crypto:webcrypto,TextEncoder,Date,Intl,URLSearchParams,console,setTimeout:()=>0,clearTimeout:()=>{}};box.module={exports:box.exports};box.require=name=>{if(name==='react')return hooks;if(name==='react/jsx-runtime')return JSX;if(name.endsWith('.css'))return{};if(!name.startsWith('.'))return requireNode(name);let target=resolve(dirname(file),name);if(!existsSync(target))target+=existsSync(target+'.ts')?'.ts':'.tsx';return load(target);};cache.set(file,box.exports);vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,box);return box.exports;}
 const exports=load(root+'/components/capacity-change.tsx');return{states,render(props){si=ri=ei=0;return exports.CapacityChange(props);},effects(){for(const effect of pending.splice(0))effect();}};}

const h=await createIslandHost({owner:'b14-capacity-ui',caller:async()=>{throw Error('no model call expected');}});
const requests=[];let dropNextDecision=false;
async function req(path,body,method){requests.push({path,body,method});const r=await h.http(method??(body?'POST':'GET'),path.replace(/^\/api/,''),body),v=await r.json();
 if(dropNextDecision&&path.endsWith('/capacity-decision')){dropNextDecision=false;throw Error('网络中断，没有收到回执。');}// saved on the server, receipt lost
 if(!r.ok)throw Object.assign(Error(v.error.message),{status:r.status,code:v.error.code});return v;}
try{
 const at=ms=>new Date(Date.now()+ms).toISOString(),day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
 const A=(await req('/api/selves',op({name:'合成论文分身',idea:'仅用于受控交互'}),'POST')).self;
 const B=(await req('/api/selves',op({name:'合成求职分身',idea:'仅用于受控交互'}),'POST')).self;
 const alloc=(s,minutes,extra={})=>({selfId:s.id,lifecycleVersion:s.lifecycleVersion??0,minutes,shareDeadline:false,...extra});
 let plan=(await req('/api/guidance/time-plan',op({baseVersion:0,payload:{active:true,windowStart:at(-3600000),windowEnd:at(6*86400000),timeZone:'Asia/Tokyo',period:'week',totalMinutes:240,allocations:[alloc(A,150,{deadline:day(3),spentMinutes:30}),alloc(B,90)]}}),'POST')).plan;
 const w=await req('/api/world'),world={ownerKey:w.ownerKey,generation:w.generation};requests.length=0;
 const names=id=>id===A.id?'论文':id===B.id?'求职':'?';const seen=[];
 const props=()=>({world,plan,request:req,names,onPlan:p=>{seen.push(p.version);plan=p;}});
 const H=harness(),msg=()=>H.states[6]??'',shown=()=>H.states[2];let tree=H.render(props());H.effects();tree=H.render(props());
 const total=t=>all(t,n=>n.type==='input'&&n.props.type==='number')[0];

 // Opening: nothing requested; current capacity and default order (nearer deadline first).
 eq(requests.length,0,'Opening the panel calls nothing');eq(total(tree).props.value,240);
 eq(all(tree,n=>n.type==='li').map(label).map(s=>s.replace(/[↑↓]/g,'')),['论文','求职'],'default order: nearer deadline first');
 ok(button(tree,'把论文上移').props.disabled&&button(tree,'把求职下移').props.disabled,'ends of the list cannot move further');
 ok(label(tree).includes('不会自动取消任何目标、改截止日或顺延到明天'),'explains what will not happen');

 // 240 → 120: proposal only.
 total(tree).props.onChange({target:{value:'120'}});tree=H.render(props());
 button(tree,'查看调整提案').props.onClick();await until(()=>msg().includes('这只是提案'));tree=H.render(props());
 let text=label(tree);ok(text.includes('共同容量 240 → 120 分钟'),'proposal header');ok(text.includes('缩减')&&text.includes('150 → 120')&&text.includes('暂缓')&&text.includes('90 → 0'),'A reduced (keeps spent 30), B paused');
 eq(requests.map(r=>r.path),['/api/guidance/time-plan/capacity-preview'],'preview only, nothing saved');eq(plan.version,1);
 ok(!button(tree,'采用这个调整').props.disabled,'feasible proposal can be adopted');

 // Reordering clears the shown proposal; a new preview follows the owner's order.
 button(tree,'把求职上移').props.onClick();tree=H.render(props());eq(shown(),null,'changing the order hides the old proposal');
 eq(all(tree,n=>n.type==='li').map(label).map(s=>s.replace(/[↑↓]/g,'')),['求职','论文']);
 button(tree,'查看调整提案').props.onClick();await until(()=>shown()?.proposal.order[0]===B.id);tree=H.render(props());
 text=label(tree);ok(text.includes('保留')&&text.includes('90 → 90'),'B now kept');ok(text.includes('150 → 30'),'A paused but spent time not reclaimed');
 // Decline: recorded, plan unchanged.
 button(tree,'不采用').props.onClick();await until(()=>msg().includes('不采用'));tree=H.render(props());
 eq(plan.version,1,'declining keeps the version');eq(plan.changeSets.map(c=>c.status),['rejected']);ok(label(tree).includes('容量变化记录 · 1次'));eq(shown(),null);

 // Infeasible capacity: explained, cannot be adopted.
 total(tree).props.onChange({target:{value:'20'}});tree=H.render(props());
 button(tree,'查看调整提案').props.onClick();await until(()=>shown()?.proposal.toTotal===20);tree=H.render(props());
 ok(label(tree).includes('按这个容量无法保留现有安排'),'infeasible explained');ok(button(tree,'采用这个调整').props.disabled,'infeasible cannot be adopted');ok(!button(tree,'不采用').props.disabled,'but can be declined');

 // Adopt with a lost receipt: the save happened, the page does not guess; reconcile finds it.
 total(tree).props.onChange({target:{value:'120'}});tree=H.render(props());
 button(tree,'把论文上移').props.onClick();tree=H.render(props());
 button(tree,'查看调整提案').props.onClick();await until(()=>shown()?.proposal.toTotal===120&&shown()?.proposal.order[0]===A.id);tree=H.render(props());
 dropNextDecision=true;button(tree,'采用这个调整').props.onClick();await until(()=>msg().includes('网络中断'));tree=H.render(props());
 ok(label(tree).includes('这次决定仍在核对中'),'pending decision shown');eq(plan.version,1,'page does not assume success');
 ok(all(tree,n=>n.type==='fieldset')[0].props.disabled,'inputs locked while the outcome is unknown');
 const decisions=requests.filter(r=>r.path.endsWith('/capacity-decision')).length;
 button(tree,'核对原操作').props.onClick();await until(()=>msg().startsWith('已采用'));tree=H.render(props());
 eq(requests.filter(r=>r.path.endsWith('/capacity-decision')).length,decisions,'reconcile reads the original operation, it does not resend');
 ok(requests.some(r=>r.path.startsWith('/api/guidance/operations/')),'original operation looked up');
 eq(plan.version,2);eq(seen.at(-1),2);ok(msg().includes('共同容量改为120分钟，生成第2版')&&msg().includes('截止日、目标和日历都没有改动'));
 eq(plan.changeSets.map(c=>c.status),['rejected','adopted']);
 // New saved version: the effect resets the panel to the new capacity.
 H.effects();tree=H.render(props());eq(total(tree).props.value,120);ok(label(tree).includes('容量变化记录 · 2次'));eq(shown(),null);
 ok(!requests.some(r=>r.path==='/api/runs'),'no model call');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,productionWrites:0,scope:'Controlled React CapacityChange with actual HTTP/SQLite: default order, 240→120 proposal (spent time kept, pause not cancel), reorder hides stale proposal, decline recorded, infeasible cannot be adopted, lost receipt reconciled without resending, panel resets to new version; not a real browser.'}));
}finally{h.cleanup();}
