import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {webcrypto} from 'node:crypto';
import {createRequire} from 'node:module';
import {createIslandHost} from '../island-test-host.mjs';

// Controlled React check of the experience panel inside an avatar conversation, against actual handlers (isolated SQLite, synthetic provider).
const requireNode=createRequire(import.meta.url);
let checks=0;const ok=(x,m)=>{assert.ok(x,m);checks++;},eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const text=n=>n==null||typeof n==='boolean'?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
function all(node,p){if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(n=>all(n,p));return[...(p(node)?[node]:[]),...all(node.props?.children,p)];}
const find=(node,p)=>all(node,p)[0];
const transpile=file=>ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const typesModule={exports:{}};vm.runInNewContext(transpile('../../lib/experience-types.ts'),{module:typesModule,exports:typesModule.exports,require:requireNode});
function harness(props){
 let cells=[],cursor=0,effects=[],dirty=true,tree;
 const hooks={...React,useState(init){const i=cursor++;if(!(i in cells))cells[i]={v:typeof init==='function'?init():init};return[cells[i].v,n=>{const v=typeof n==='function'?n(cells[i].v):n;if(!Object.is(v,cells[i].v)){cells[i].v=v;dirty=true;}}];},useRef(v){const i=cursor++;if(!(i in cells))cells[i]={v:{current:v}};return cells[i].v;},useEffect(fn,deps){const i=cursor++,old=cells[i];if(!old||!deps||deps.some((d,k)=>!Object.is(d,old.deps?.[k]))){cells[i]={deps,cleanup:old?.cleanup};effects.push({i,fn});}}};
 const mod={exports:{}};vm.runInNewContext(transpile('../../components/experience-panel.tsx'),{module:mod,exports:mod.exports,require:name=>name==='react'?hooks:name==='react/jsx-runtime'?JSX:name==='../lib/experience-types'?typesModule.exports:name.endsWith('.css')?{}:requireNode(name),crypto:webcrypto,TextEncoder,Uint8Array,Promise,JSON,Object,Array,Error,console});
 const render=()=>{cursor=0;effects=[];dirty=false;tree=mod.exports.ChatExperiencePanel(props);for(const {i,fn} of effects){cells[i].cleanup?.();cells[i].cleanup=fn();}return tree;};
 const settle=async()=>{for(let i=0;i<300;i++){await new Promise(r=>setTimeout(r,1));if(dirty)render();else if(i>25)return tree;}throw Error('UI did not settle');};
 return{render,settle,get tree(){return tree},set(p){Object.assign(props,p);dirty=true;}};
}
let seen=[];
const answer=t=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]});
const host=await createIslandHost({owner:'b17-chat-ui',caller:async body=>{seen.push(body);return answer('合成分身回复：开头先写来意。');}});
const call=async(method,path,body)=>{const r=await host.http(method,path,body),v=await r.json();if(!r.ok)throw Object.assign(Error(v.error.message),{code:v.error.code});return v;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
try{
 // A: a task experience, active
 let A=(await call('POST','/temporary-tasks',op({text:'帮我写第一次联系王老师的邮件。'}))).task;A=(await call('POST',`/temporary-tasks/${A.id}/send`,op({baseVersion:A.version,text:'帮我写第一次联系王老师的邮件。'}))).task;
 const art=(await call('POST',`/temporary-tasks/${A.id}/artifacts`,op({messageId:A.messages.find(m=>m.role==='assistant').id}))).artifact;
 const fb=(await call('POST','/experiences/feedback',op({taskId:A.id,artifactId:art.id,revisionId:art.currentRevisionId,text:'王老师当天回复。',origin:'owner_report',outcome:'helped'}))).feedback;
 let E=(await call('POST','/experiences',op({feedbackIds:[fb.id],fields:{title:'第一次联系先说来意',context:'第一次写信',approach:'第一段写清来意',interpretation:'对方一眼看懂',helped:'',failed:'',limits:'只有一次经历',conditions:[{id:'c1',kind:'required',text:'对方是第一次联系的老师'},{id:'c2',kind:'counter',text:'对方明确拒绝过我'}],unknowns:[],counterexamples:[]}}))).experience;
 E=(await call('POST',`/experiences/${E.id}/status`,op({baseVersion:1,baseStatus:'candidate',status:'active',reason:''}))).experience;
 // B: an avatar conversation with one owner message, a kept draft of the reply, and a material
 const S=(await call('POST','/selves',op({name:'合成分身',idea:'合成测试'}))).self,T=(await call('POST',`/selves/${S.id}/topics`,op({title:'联系李老师'}))).topic;
 const said='我第一次给李老师写信，她从没拒绝过我。';
 let run=(await call('POST','/runs',op({selfId:S.id,baseVersion:(await call('GET','/world?topics=1')).selves.find(x=>x.id===S.id).version,kind:'talk',text:said,materialIds:[],capabilityPolicy:'none',topicId:T.id,topicEpoch:T.epoch}))).run;await call('POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));
 const w=await call('GET','/world?topics=1'),mine=w.events.find(e=>e.type==='user'&&e.text===said),reply=w.events.find(e=>e.type==='speech'&&e.topicId===T.id);
 const draft=(await call('POST',`/selves/${S.id}/manuscripts`,op({title:'给李老师的信',eventId:reply.id,designation:'kept'}))).manuscript;
 const mat=(await call('POST','/materials',op({selfId:S.id,title:'备忘',text:'李老师今年刚来，我们没有往来。',attitude:'reference',notes:''}))).material;
 const world={...(await call('GET','/world')),ownerKey:(await call('GET','/experiences?generation=1')).ownerKey};
 const request=async(path,body,method)=>call(body?(method??'POST'):'GET',path.replace(/^\/api/,''),body);
 const sources=[{id:mine.id,kind:'message',label:'你说：'+said,text:said},{id:mat.id,kind:'material',label:'资料：备忘',text:mat.text}];
 const b=harness({world,selfId:S.id,topicId:T.id,sources,refreshKey:1,request});b.render();
 ok(text(b.tree).includes('经验：用上从任务里整理的经验'),'Collapsed by default, with chat wording');
 b.tree.props.onToggle({currentTarget:{open:true}});await b.settle();
 const field=label=>find(b.tree,n=>n.type==='label'&&text(n).startsWith(label)),input=label=>find(field(label),n=>['textarea','input','select'].includes(n.type));
 const button=label=>find(b.tree,n=>n.type==='button'&&text(n)===label),change=async(label,value)=>{input(label).props.onChange({target:{value}});await b.settle();};
 ok(!text(b.tree).includes('这项任务的成果用后怎样了')&&!button('保存反馈'),'A conversation is not a source: no feedback / authoring section');
 ok(text(b.tree).includes('任务里整理的经验能否用在这段对话')&&text(b.tree).includes('这段对话已采用 0/3 条')&&text(b.tree).includes('还有1条可复用经验尚未核对'),'Unchecked experience is listed, not silently skipped');
 button('逐条核对是否适用').props.onClick();await b.settle();
 const judge=l=>find(b.tree,n=>n.type==='select'&&n.props['aria-label']==='判断 '+l),srcSel=l=>find(b.tree,n=>n.type==='select'&&n.props['aria-label']==='依据来源 '+l),quote=l=>find(b.tree,n=>n.type==='input'&&n.props['aria-label']==='原样摘一句 '+l);
 judge('对方是第一次联系的老师').props.onChange({target:{value:'met'}});judge('对方明确拒绝过我').props.onChange({target:{value:'not_met'}});await b.settle();
 eq(all(srcSel('对方是第一次联系的老师'),n=>n.type==='option').map(o=>o.props.value),[mine.id,mat.id],'Quotable sources: your words in this conversation and this avatar\'s materials');
 quote('对方是第一次联系的老师').props.onChange({target:{value:'不在这里的话'}});await b.settle();
 button('保存核对').props.onClick();await b.settle();ok(text(b.tree).includes('请从这段对话里你说过的话或资料中原样摘一句'),'Bad quote refused in the page, with chat wording');
 eq((await call('GET','/experiences?generation=1')).applications.length,0,'No request for an invalid quote');
 quote('对方是第一次联系的老师').props.onChange({target:{value:'第一次给李老师写信'}});srcSel('对方明确拒绝过我').props.onChange({target:{value:mat.id}});await b.settle();
 quote('对方明确拒绝过我').props.onChange({target:{value:'我们没有往来'}});await b.settle();
 button('保存核对').props.onClick();await b.settle();
 let app=(await call('GET','/experiences?generation=1')).applications[0];eq([app.chat,app.state],[{selfId:S.id,topicId:T.id},'applicable'],'Saved for this conversation; material and message quotes accepted');
 ok(input('作用在哪份保留稿'),'Target choice uses this avatar\'s kept drafts');
 await change('作用在哪份保留稿',draft.id);ok(input('哪一段'),'Passages of the kept draft are listed');
 const passage=text(find(b.tree,n=>n.props?.['aria-label']==='所选段落全文'));ok(passage&&reply.text.includes(passage),'Preview shows the kept reply text');
 await change('理由','情况一样');button('采用（之后的回复会参考）').props.onClick();await b.settle();
 app=(await call('GET','/experiences?generation=1')).applications[0];eq(app.state,'adopted');
 {const t=app.decisions.at(-1).target;eq([t.artifactId,reply.text.slice(t.start,t.end)],[draft.id,passage],'Exact passage of the kept draft recorded');}
 ok(text(b.tree).includes('这段对话已采用 1/3 条')&&text(b.tree).includes('之后在这段对话发送时会参考')&&text(find(b.tree,n=>n.props?.['aria-label']==='作用段落')).includes(passage),'Adoption and its passage are shown');
 // The next message in this conversation actually carries it
 run=(await call('POST','/runs',op({selfId:S.id,baseVersion:(await call('GET','/world?topics=1')).selves.find(x=>x.id===S.id).version,kind:'talk',text:'按经验改开头。',materialIds:[],capabilityPolicy:'none',topicId:T.id,topicEpoch:T.epoch}))).run;await call('POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));
 eq(JSON.parse(seen.at(-1).input[1].content).experiences.map(x=>x.experienceId),[E.id],'Supplied after adoption');
 // Another conversation of the same avatar sees nothing adopted
 const legacy=harness({world,selfId:S.id,topicId:'legacy',sources:[],refreshKey:1,request});legacy.render();legacy.tree.props.onToggle({currentTarget:{open:true}});await legacy.settle();
 ok(text(legacy.tree).includes('这段对话已采用 0/3 条')&&text(legacy.tree).includes('尚未核对'),'The legacy conversation keeps its own state');
 // Withdrawal: repair box with the kept-draft wording
 await call('POST',`/experiences/${E.id}/status`,op({baseVersion:E.version,baseStatus:'active',status:'withdrawn',reason:'只是运气'}));
 b.set({refreshKey:2});await b.settle();
 ok(text(b.tree).includes('这条经验已撤回')&&text(b.tree).includes('让分身提出修改建议')&&text(b.tree).includes('「给李老师的信」'),'Withdrawal: repair choices, the affected kept draft, and how to revise it');
 button('保留历史，不再参考').props.onClick();await b.settle();eq((await call('GET','/experiences?generation=1')).applications[0].repairs.at(-1).action,'kept');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,scope:'Batch 3 extension: experience panel in an avatar conversation; controlled React state with actual handlers and isolated SQLite; not a real browser'}));
}finally{host.cleanup();}
