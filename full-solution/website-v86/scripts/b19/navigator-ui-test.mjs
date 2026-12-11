// 处境与路径 panel: controlled React render of the real component with a fixed navigator (schema-checked),
// then button handlers called directly. Not a real browser; the live demo copy covers clicks and layout.
import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';import {resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';import vm from 'node:vm';import ts from 'typescript';import React from 'react';import * as JSX from 'react/jsx-runtime';import {webcrypto} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),requireNode=createRequire(import.meta.url);let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const label=n=>n==null||typeof n==='boolean'?'':['string','number'].includes(typeof n)?String(n):Array.isArray(n)?n.map(label).join(''):typeof n.type==='function'?label(render(n)):label(n.props?.children);
let hooksRef;const render=n=>n.type(n.props);
const all=(node,p)=>{if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(n=>all(n,p));if(typeof node.type==='function')return all(render(node),p);return[...(p(node)?[node]:[]),...all(node.props?.children,p)];};
const buttons=(tree,t)=>all(tree,n=>n.type==='button'&&label(n)===t);
function harness(){let si=0;const states=[];const hooks={...React,useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];}};hooksRef=hooks;const cache=new Map();
 function load(file){file=resolve(file);if(cache.has(file))return cache.get(file);const box={exports:{},crypto:webcrypto,TextEncoder,Date,Intl,console,setTimeout:()=>0,clearTimeout:()=>{}};box.module={exports:box.exports};box.require=name=>{if(name==='react')return hooks;if(name==='react/jsx-runtime')return JSX;if(name.endsWith('.css'))return{};if(!name.startsWith('.'))return requireNode(name);let target=resolve(dirname(file),name);if(!existsSync(target))target+=existsSync(target+'.ts')?'.ts':'.tsx';return load(target);};cache.set(file,box.exports);vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,box);return box.exports;}
 const mod=load(root+'/components/task-navigator.tsx'),types=load(root+'/lib/task-navigator-types.ts');return{states,types,render(props){si=0;return mod.TaskNavigatorPanel(props);}};}
const H=harness(),T=H.types;
const t0='2026-11-06T00:00:00.000Z',uid=()=>webcrypto.randomUUID(),fbId=uid(),artifactId=uid(),runA=uid(),runD=uid(),msgU=uid(),msgA=uid();
const hash='a'.repeat(64);
const nav={version:5,request:'【合成】要不要今年申请',items:[
 {ref:'i1',kind:'fact',text:'申请截止12月15日',origin:'material',quote:{sourceId:'m1',sourceTitle:'项目说明',start:0,end:9,text:'申请截止12月15日',textHash:hash},status:'current',history:[]},
 {ref:'i2',kind:'to_verify',text:'导师已同意写推荐信',origin:'inference',note:'说成事实，但没能在你的话或资料里逐字找到，先列为待核。',status:'withdrawn',history:[{text:'导师已同意写推荐信',kind:'to_verify',feedbackId:fbId,at:t0}]},
 {ref:'i3',kind:'constraint',text:'每周只剩6小时',origin:'owner',quote:{sourceId:fbId,sourceTitle:'你的反馈',start:0,end:7,text:'每周只剩6小时',textHash:hash},status:'current',history:[]},
 {ref:'i4',kind:'hypothesis',text:'卡点在准备时间',origin:'inference',status:'revised',history:[{text:'卡点在想不想读',kind:'hypothesis',feedbackId:fbId,at:t0}]}],
 questions:[{ref:'q1',text:'推荐人确认了吗？',why:'影响今年能否申请'}],
 paths:[{ref:'p1',kind:'path',title:'今年申请',summary:'集中做作品集',basis:['i1'],cost:'两个月',prerequisites:'推荐人',uncertainty:'时间',methodUse:'先列硬条件',status:'withdrawn',note:'缺推荐信'},
  {ref:'p2',kind:'path',title:'先工作一年',summary:'积累资金',basis:['i3'],cost:'晚一年',prerequisites:'找到工作',uncertainty:'时间',status:'current'},
  {ref:'p3',kind:'defer',title:'暂缓两周',summary:'先确认',basis:[],cost:'压缩时间',prerequisites:'答复',uncertainty:'可能更晚',status:'current'}],
 method:{label:'平台方法模板 · 选项与条件对照',methodId:'thinking-options',methodHash:hash,why:'在几条路之间取舍',contributions:[{part:'选维度',effect:'把截止和资金放进比较'}]},
 choice:{pathRef:'p1',decision:'path',at:t0},
 deliverable:{artifactId,kind:'plan',sections:[{ref:'s1',title:'目标与边界',basis:['i1']},{ref:'s2',title:'作品集计划',basis:[]}]},
 feedback:[{id:fbId,kind:'counter',text:'推荐老师今年无法写推荐信。',status:'proposed',createdAt:t0,proposal:{explanation:'推荐前提被推翻。',kept:['资金限制仍成立'],items:[{ref:'i2',action:'withdraw',kind:'to_verify',before:'导师已同意写推荐信',reason:'被回复推翻'}],paths:[{ref:'p1',action:'withdraw',reason:'缺推荐信'}],
  sections:[{ref:'s1',title:'目标与边界',action:'revise',reason:'改为明年',before:'今年申请',after:'明年申请',ownerLines:[]},{ref:'s2',title:'作品集计划',action:'blocked',reason:'这一节有你亲手写的句子，AI的改写没有原样保留',before:'10月：选题\n我每周最多10小时。',after:'只做一个案例',ownerLines:['我每周最多10小时。']}],
  ownerConflicts:[{line:'如果拿到奖学金就今年申请。',reason:'与反证不一致'}],artifactId,baseRevisionId:uid()}}],
 runs:[{id:runA,operationId:'op-analyze-1',kind:'analyze',intentVersion:3,status:'completed',startedAt:t0,finishedAt:t0,usage:{inputTokens:10,outputTokens:5,totalTokens:15}},{id:runD,operationId:'op-deliver-1',kind:'deliver',intentVersion:3,status:'completed',startedAt:t0,finishedAt:t0}]};
ok(T.taskNavigatorSchema.safeParse(nav).success,'fixture is a valid navigator: '+JSON.stringify(T.taskNavigatorSchema.safeParse(nav).error?.issues?.[0]));
const task={id:uid(),title:'合成任务',version:9,intentVersion:3,draft:'',messages:[{id:msgU,role:'user',text:'请交付一份行动方案',runId:runD,createdAt:t0},{id:msgA,role:'assistant',text:'## 1. 目标与边界\n\n今年申请',runId:runD,createdAt:t0}],materials:[],navigator:nav,createdAt:t0,updatedAt:t0};
const world={generation:1,ownerKey:'k',ai:{configured:true},selves:[]};
const sent=[],opened=[];let accepted=null;
const request=async(path,body)=>{sent.push({path,body});return{task:{...task,version:10,navigator:{...nav,feedback:[{...nav.feedback[0],status:'applied',appliedRevisionId:uid()}]}}};};
const props=()=>({world,task,request,onAccept:t=>{accepted=t;},onOpenArtifact:(a,m)=>opened.push([a,m]),disabled:false});
let tree=H.render(props());const text=label(tree);
for(const k of ['已知事实','限制','待核信息','卡点假设'])ok(text.includes(k),'group '+k);
ok(text.includes('资料原文')&&text.includes('你的原话')&&text.includes('AI推断'),'origins labelled');
ok(text.includes('申请截止12月15日 — 项目说明'),'quote shown with its source');
ok(text.includes('不再成立')&&text.includes('已按新情况修改'),'withdrawn / revised items marked');
ok(text.includes('为什么用它')&&text.includes('把截止和资金放进比较'),'method: why and where it helped');
ok(text.includes('你选的路径已因新情况不再成立'),'withdrawn choice prompts a new choice');
eq(buttons(tree,'选这条').length,1,'only the still-valid path can be chosen');ok(buttons(tree,'选择暂缓').length===1);
ok(text.includes('待你决定')&&text.includes('不会自动改')&&text.includes('将修改'),'proposal shows blocked vs revised sections');
ok(text.includes('你亲手写的句子可能与新情况不一致')&&text.includes('如果拿到奖学金就今年申请。'),'owner conflicts listed, not rewritten');
ok(text.includes('仍然成立')&&text.includes('资金限制仍成立'));
ok(!buttons(tree,'生成行动方案').length,'no second deliverable once one exists');
// Untick one path change, then apply: only the rest is sent.
const picks=all(tree,n=>n.type==='input'&&n.props.className==='nav-pick');eq(picks.length,3,'one tick per item, path and revisable section (blocked sections have none)');
picks[1].props.onChange();tree=H.render(props());
const mergeBox=all(tree,n=>n.type==='label'&&label(n).includes('采用改写，并把我写的句子原样保留在这一节'));eq(mergeBox.length,1,'a blocked section offers the merge option');
const mergeInput=all(mergeBox,n=>n.type==='input')[0];ok(!mergeInput.props.checked,'not chosen by default');mergeInput.props.onChange();tree=H.render(props());ok(label(tree).includes('你写的句子会接在改写后面'));ok(label(tree).includes('取消勾选的修改不会采用'));
await buttons(tree,'采用这些修改')[0].props.onClick();await new Promise(r=>setImmediate(r));
eq(sent.at(-1).path,`/api/temporary-tasks/${task.id}/navigator/feedback/${fbId}/apply`);eq(sent.at(-1).body.baseVersion,9);eq(JSON.parse(JSON.stringify(sent.at(-1).body.merge)),['s2'],'merge choice is sent');eq(JSON.parse(JSON.stringify(sent.at(-1).body.exclude)),{items:[],paths:['p1'],sections:[]},'unticked path change is excluded');ok(accepted?.version===10,'accepted the returned task');
eq(opened.at(-1),[artifactId,msgA],'artifact area refocused on the revised deliverable');
// AI off: analysis disabled, owner can still read everything.
tree=H.render({...props(),world:{...world,ai:{configured:false}}});ok(label(tree).includes('AI尚未连接'));ok(all(tree,n=>n.type==='button'&&label(n).includes('重新整理'))[0].props.disabled,'analysis needs AI');
console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,scope:'TaskNavigatorPanel controlled render: groups, origins, quotes, statuses, method why/help, withdrawn-choice notice, choosable paths, proposal (blocked vs revised, kept, owner conflicts), apply request + artifact refocus, AI-off state. Not a real browser.'}));
