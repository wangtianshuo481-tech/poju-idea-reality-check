import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {webcrypto} from 'node:crypto';
import {createRequire} from 'node:module';
import {createIslandHost} from '../island-test-host.mjs';

// Controlled React check of the batch 3 panel against actual handlers (isolated SQLite, synthetic provider).
const requireNode=createRequire(import.meta.url);
let checks=0;const ok=(x,m)=>{assert.ok(x,m);checks++;},eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const text=n=>n==null||typeof n==='boolean'?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
function all(node,p){if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(n=>all(n,p));return[...(p(node)?[node]:[]),...all(node.props?.children,p)];}
const find=(node,p)=>all(node,p)[0];
const transpile=file=>ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const typesModule={exports:{}};vm.runInNewContext(transpile('../../lib/experience-types.ts'),{module:typesModule,exports:typesModule.exports,require:requireNode});

function harness(props){
 let cells=[],cursor=0,effects=[],dirty=true,tree;const requests=[];
 const hooks={...React,useState(init){const i=cursor++;if(!(i in cells))cells[i]={v:typeof init==='function'?init():init};return[cells[i].v,n=>{const v=typeof n==='function'?n(cells[i].v):n;if(!Object.is(v,cells[i].v)){cells[i].v=v;dirty=true;}}];},useRef(v){const i=cursor++;if(!(i in cells))cells[i]={v:{current:v}};return cells[i].v;},useEffect(fn,deps){const i=cursor++,old=cells[i];if(!old||!deps||deps.some((d,k)=>!Object.is(d,old.deps?.[k]))){cells[i]={deps,cleanup:old?.cleanup};effects.push({i,fn});}}};
 const mod={exports:{}};vm.runInNewContext(transpile('../../components/experience-panel.tsx'),{module:mod,exports:mod.exports,require:name=>name==='react'?hooks:name==='react/jsx-runtime'?JSX:name==='../lib/experience-types'?typesModule.exports:name.endsWith('.css')?{}:requireNode(name),crypto:webcrypto,TextEncoder,Uint8Array,Promise,JSON,Object,Array,Error,console});
 const render=()=>{cursor=0;effects=[];dirty=false;tree=mod.exports.TaskExperiencePanel(props);for(const {i,fn} of effects){cells[i].cleanup?.();cells[i].cleanup=fn();}return tree;};
 const settle=async()=>{for(let i=0;i<200;i++){await new Promise(r=>setTimeout(r,1));if(dirty)render();else if(i>20)return tree;}throw Error('UI did not settle');};
 return{render,settle,requests,get tree(){return tree},get exports(){return mod.exports},setTask(t){props.task=t;dirty=true;}};
}
const host=await createIslandHost({owner:'b17-ui',caller:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成回复：整理好了。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]})});
const call=async(method,path,body)=>{const r=await host.http(method,path,body),v=await r.json();if(!r.ok)throw Object.assign(Error(v.error.message),{code:v.error.code});return v;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
try{
 const world={...(await call('GET','/world')),ownerKey:(await call('GET','/experiences?generation=1')).ownerKey};
 const request=async(path,body,method)=>{const p=path.replace(/^\/api/,'');const v=await call(body?(method??'POST'):'GET',p,body);return v;};
 const newTask=async t=>{let x=(await call('POST','/temporary-tasks',op({text:t}))).task;return (await call('POST',`/temporary-tasks/${x.id}/send`,op({baseVersion:x.version,text:t}))).task;};
 const A=await newTask('帮我写第一次联系王老师的邮件。'),reply=A.messages.find(m=>m.role==='assistant');await call('POST',`/temporary-tasks/${A.id}/artifacts`,op({messageId:reply.id}));
 const B=await newTask('我要第一次给李老师发邮件，他从没拒绝过我。');
 const bReply=B.messages.find(m=>m.role==='assistant');let bArt=(await call('POST',`/temporary-tasks/${B.id}/artifacts`,op({messageId:bReply.id}))).artifact;
 const P1='第一段：说明我是谁。',P2='第二段：先说来意，再问能否见面。';
 bArt=(await call('POST',`/temporary-tasks/${B.id}/artifacts/${bArt.id}/edit`,op({baseRevisionId:bArt.currentRevisionId,content:`${P1}\n\n  ${P2}\n`}))).artifact;

 // ---- A side
 const a=harness({world,task:A,request});a.render();
 ok(text(a.tree).includes('经验：记录用后反馈')&&!text(a.tree).includes('实际发生了什么'),'Collapsed by default; nothing is loaded until opened');
 a.tree.props.onToggle({currentTarget:{open:true}});await a.settle();
 const field=(h,label)=>find(h.tree,n=>n.type==='label'&&text(n).startsWith(label)),input=(h,label)=>find(field(h,label),n=>['textarea','input','select'].includes(n.type));
 const button=(h,label,scope=h.tree)=>find(scope,n=>n.type==='button'&&text(n)===label);
 const change=async(h,label,value)=>{input(h,label).props.onChange({target:{value}});await h.settle();};
 ok(input(a,'对应的成果'),'Feedback form appears for a task with a result');
 button(a,'保存反馈').props.onClick();await a.settle();ok(text(a.tree).includes('请选择成果，并写下实际发生了什么'),'Empty feedback is refused before any request');
 await change(a,'实际发生了什么','我按这版发了，王老师第二天回复了。');button(a,'保存反馈').props.onClick();await a.settle();
 const s1=await call('GET','/experiences?generation=1');eq(s1.feedback.length,1,'Feedback saved through the panel');eq(s1.feedback[0].versions[0].origin,'owner_report');
 ok(text(a.tree).includes('本人转述实际发生的事'),'Saved feedback shows its nature');
 find(a.tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});await a.settle();
 for(const [l,v] of [['一句话标题','第一次联系先说来意'],['当时的情况','给不认识的老师写第一封信'],['具体做法','第一段写清自己是谁和来意'],['你认为为什么有用','老师一眼看懂'],['限制','只有一次经历'],['必要条件','对方是第一次联系的老师'],['反条件','对方明确拒绝过我']])await change(a,l,v);
 button(a,'保存为候选经验').props.onClick();await a.settle();
 let E=(await call('GET','/experiences?generation=1')).experiences[0];eq([E.status,E.revisions[0].fields.conditions.map(c=>c.kind)],['candidate',['required','counter']],'Lines become required and counter conditions');
 ok(text(a.tree).includes('只依据1条反馈'),'A single report is visibly a single report');
 button(a,'采用为可复用').props.onClick();await a.settle();E=(await call('GET','/experiences?generation=1')).experiences[0];eq(E.status,'active');
 ok(!text(a.tree).includes('逐条核对是否适用'),'The source task cannot apply its own experience');

 // ---- B side: check with quotes from B, then adopt
 const b=harness({world,task:B,request});b.render();b.tree.props.onToggle({currentTarget:{open:true}});await b.settle();
 ok(text(b.tree).includes('还有1条可复用经验尚未核对是否适用'),'Unchecked experiences are not silently skipped');
 button(b,'逐条核对是否适用').props.onClick();await b.settle();
 const judge=label=>find(b.tree,n=>n.type==='select'&&n.props['aria-label']==='判断 '+label),quote=label=>find(b.tree,n=>n.type==='input'&&n.props['aria-label']==='原样摘一句 '+label);
 {const v1=judge('对方是第一次联系的老师'),v2=judge('对方明确拒绝过我');v1.props.onChange({target:{value:'met'}});v2.props.onChange({target:{value:'not_met'}});await b.settle();eq([judge('对方是第一次联系的老师').props.value,judge('对方明确拒绝过我').props.value],['met','not_met'],'Two quick changes before a re-render are both kept');judge('对方明确拒绝过我').props.onChange({target:{value:'unknown'}});await b.settle();}
 judge('对方是第一次联系的老师').props.onChange({target:{value:'met'}});await b.settle();
 quote('对方是第一次联系的老师').props.onChange({target:{value:'不在原话里的句子'}});await b.settle();
 const before=(await call('GET','/experiences?generation=1')).applications.length;button(b,'保存核对').props.onClick();await b.settle();
 ok(text(b.tree).includes('请从本任务里你说过的话或资料中原样摘一句'),'A quote that is not in B is refused in the page');eq((await call('GET','/experiences?generation=1')).applications.length,before,'No request for an invalid quote');
 quote('对方是第一次联系的老师').props.onChange({target:{value:'第一次给李老师发邮件'}});await b.settle();
 judge('对方明确拒绝过我').props.onChange({target:{value:'not_met'}});await b.settle();quote('对方明确拒绝过我').props.onChange({target:{value:'他从没拒绝过我'}});await b.settle();
 button(b,'保存核对').props.onClick();await b.settle();
 let app=(await call('GET','/experiences?generation=1')).applications[0];eq(app.state,'applicable','Hashes and offsets computed in the page are accepted by the server');
 ok(text(b.tree).includes('适用，等你决定是否采用'),'State is explained in words');
 // ---- Choosing the passage an adoption acts on
 {const rp=x=>Array.from(b.exports.resultParagraphs(x)),s='  甲\r\n\n乙  \n',ps=rp(s);eq(ps.map(p=>p.text),['甲','乙'],'Blank lines, indentation and CR are not part of a passage');eq(ps.map(p=>s.slice(p.start,p.end)),['甲','乙'],'Offsets point at the exact text');eq(rp('x'.repeat(4000))[0].end,3000,'A passage is capped at the 3000-character target limit');}
 ok(input(b,'作用在哪份成果')&&!input(b,'哪一段'),'A passage can be chosen; default is 不指定');
 await change(b,'作用在哪份成果',bArt.id);eq(all(input(b,'哪一段'),n=>n.type==='option').length,2,'Each non-empty line of the current version is a choosable passage');
 await change(b,'哪一段','1');eq(text(find(b.tree,n=>n.props?.['aria-label']==='所选段落全文')),P2,'The whole chosen passage is shown before deciding');
 await change(b,'理由','先记为无需改动');button(b,'无需改动').props.onClick();await b.settle();
 app=(await call('GET','/experiences?generation=1')).applications[0];eq([app.state,app.decisions.at(-1).target],['no_change',undefined],'A passage is never sent with a non-adoption');
 ok(!input(b,'哪一段'),'The choice is cleared after a decision');
 button(b,'采用（之后的回复会参考）').props.onClick();await b.settle();ok(text(b.tree).includes('请写一句理由'),'A reason is required');
 await change(b,'作用在哪份成果',bArt.id);await change(b,'哪一段','1');
 await change(b,'理由','情况一样');button(b,'采用（之后的回复会参考）').props.onClick();await b.settle();
 app=(await call('GET','/experiences?generation=1')).applications[0];eq(app.state,'adopted');ok(text(b.tree).includes('本任务已采用 1/3 条'));
 {const t=app.decisions.at(-1).target,content=bArt.revisions.find(r=>r.id===bArt.currentRevisionId).content;eq([t.artifactId,t.revisionId,content.slice(t.start,t.end)],[bArt.id,bArt.currentRevisionId,P2],'Server accepted the exact passage of the current version');}
 const tv=()=>find(b.tree,n=>n.props?.['aria-label']==='作用段落');
 ok(text(tv()).includes(P2)&&!text(tv()).includes('之后改过'),'The card shows the passage it acts on');ok(!input(b,'作用在哪份成果'),'No new passage choice once adopted');
 const edit=async content=>{bArt=(await call('POST',`/temporary-tasks/${B.id}/artifacts/${bArt.id}/edit`,op({baseRevisionId:bArt.currentRevisionId,content}))).artifact;button(b,'重新读取').props.onClick();await b.settle();};
 await edit(`${P1}补一句。\n\n${P2}`);ok(text(tv()).includes('这段文字仍原样在当前版本里')&&text(tv()).includes('第2版'),'Later owner edit that keeps the passage is told apart');
 await edit(`${P1}\n\n第二段：直接问能否见面。`);ok(text(tv()).includes('当前版本里已找不到这段原文')&&text(tv()).includes(P2),'When the passage is gone, the originally chosen text is still shown');
 ok(button(b,'记录结果'),'After adoption the outcome can be recorded');
 {const form=find(b.tree,n=>n.props?.['aria-label']==='用后结果');find(form,n=>n.type==='input').props.onChange({target:{value:'李老师当天回复。'}});await b.settle();}
 button(b,'记录结果').props.onClick();await b.settle();eq((await call('GET','/experiences?generation=1')).applications[0].outcomes[0].verdict,'helped');

 // ---- Withdrawal shows the repair choices; keeping history is a valid answer
 E=(await call('GET','/experiences?generation=1')).experiences[0];await call('POST',`/experiences/${E.id}/status`,op({baseVersion:E.version,baseStatus:'active',status:'withdrawn',reason:'只是运气好'}));
 b.setTask((await call('GET',`/temporary-tasks/${B.id}`)).task);await b.settle();ok(!text(b.tree).includes('这条经验已撤回'),'(Shown data is the last read; the page offers an explicit reload)');button(b,'重新读取').props.onClick();await b.settle();
 ok(text(b.tree).includes('这条经验已撤回')&&text(b.tree).includes('它现在不会再提供给AI'),'The page says the experience is no longer supplied');
 ok(!button(b,'重新核对'),'A withdrawn experience cannot be re-checked');
 ok(text(tv()).includes(P2)&&find(b.tree,n=>n.props?.['aria-label']==='来源变化后的处理'),'After withdrawal the page still points at the passage to review');
 button(b,'保留历史，不再参考').props.onClick();await b.settle();
 a.setTask(A);button(a,'重新读取').props.onClick();await a.settle();ok(text(a.tree).includes('曾采用1')&&text(a.tree).includes('有帮助1'),'Effect review keeps what happened after the experience is withdrawn');eq((await call('GET','/experiences?generation=1')).applications[0].repairs.at(-1).action,'kept');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,scope:'Batch 3 experience panel: controlled React state with actual handlers and isolated SQLite; not a real browser'}));
}finally{host.cleanup();}
