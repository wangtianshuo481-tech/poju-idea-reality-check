// Actual component event handlers in an isolated hook harness. No browser automation or external services.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const schema=await import('../../lib/unified/skill-schema.ts');
const quality=await import('../../lib/unified/skill-quality.ts');
const {blankDraft,emptyStep}=await import('../../lib/unified/skill-draft.ts');
let checks=0;const plain=x=>JSON.parse(JSON.stringify(x));
const eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const text=node=>node==null?'':typeof node!=='object'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.props?.children);
const nodes=(node,predicate)=>{if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(child=>nodes(child,predicate));return[...(predicate(node)?[node]:[]),...nodes(node.props?.children,predicate)];};
function harness(file,api={}){
 const states=[],refs=[];let si=0,ri=0,tree;
 const jsx=(type,props)=>({type,props:props??{}}),Stub=function Stub(){};
 const module={exports:{}};
 const context={module,exports:module.exports,crypto,Blob,URL,setTimeout,console,Map,Set,require(name){
  if(name==='react')return{useState(initial){const i=si++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return[states[i],value=>states[i]=typeof value==='function'?value(states[i]):value];},useRef(initial){const i=ri++;return refs[i]??={current:initial};}};
  if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};
  if(name.endsWith('poju-i18n'))return{t:(key,vars={})=>key.replace(/\{(\w+)\}/g,(_,n)=>String(vars[n]??'{'+n+'}'))};
  if(name.endsWith('u-api'))return{newKey:()=>crypto.randomUUID(),...api};
  if(name.endsWith('u-kit'))return{ErrorBox:Stub};
  if(name.endsWith('skill-schema'))return schema;
  if(name.endsWith('skill-quality'))return quality;
  if(name.endsWith('.css'))return{};
  throw Error('Unexpected import: '+name);
 }};
 vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../components/unified/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,context);
 const find=predicate=>{const result=nodes(tree,predicate)[0];assert.ok(result,'Expected UI element');return result;};
 return{render(name,props){si=ri=0;return tree=module.exports[name](props);},find,all:predicate=>nodes(tree,predicate),button:label=>find(node=>node.type==='button'&&text(node)===label),get text(){return text(tree);}};
}
{
 let draft=blankDraft({title:'合成 UI 验收',skillId:'quality-ui',author:'合成作者'});
 draft.steps=['a','b','c','d'].map(id=>({...emptyStep(id),instruction:'合成步骤 '+id}));
 const changes=[],destinations=[];let confirmed=0;
 const h=harness('u-skill-quality.tsx');
 const props={id:'skill-1',draft,set:(key,value)=>{changes.push({key,value});draft={...draft,[key]:value};props.draft=draft;},view:{skill:{provenance:{teaching:'ai_derived'}},tests:{}},dirty:false,go:part=>destinations.push(part),confirm:()=>confirmed++,busy:false};
 const render=()=>h.render('SkillQuality',props);
 render();ok(h.text.includes('真实学生能否独立完成'),'checks disclose their scope before being used');
 h.button('启用教学设计').props.onClick();render();
 eq(draft.teaching,{entry_guidance:{},independent_steps:[],transfer_note:''},'enabling teaching does not invent a course or overwrite steps');
 h.find(n=>n.type==='select'&&n.props.id==='uq-entry-has_work').props.onChange({target:{value:'c'}});render();
 eq(draft.entries.has_work,'c','entry control stores the actual selected step');
 h.find(n=>n.type==='textarea'&&n.props.id==='uq-note-has_work').props.onChange({target:{value:'带已有作品从 c 核对'}});render();
 eq(draft.teaching.entry_guidance.has_work,'带已有作品从 c 核对','entry-specific guidance is editable');
 for(let index=0;index<3;index++){h.all(n=>n.type==='input'&&n.props.type==='checkbox')[index].props.onChange({target:{checked:true}});render();}
 eq(draft.teaching.independent_steps,['a','b','c'],'independent tasks preserve the selected step IDs');
 ok(h.all(n=>n.type==='input'&&n.props.type==='checkbox')[3].props.disabled,'a fourth independent step is not selectable');
 h.button('我已核对这份教学设计').props.onClick();eq(confirmed,1,'AI suggestions require a separate author confirmation');
 props.dirty=true;render();ok(h.button('我已核对这份教学设计').props.disabled,'unsaved suggestions cannot be confirmed as saved');
 ok(h.button('下载当前内容检查表').props.disabled,'unsaved content cannot be exported as a saved report');
 h.button('编写或修改试学用例').props.onClick();h.button('从学生视角预览').props.onClick();
 eq(destinations,['tests','student'],'quality actions lead to existing workbench parts');
 h.button('移除教学设计配置').props.onClick();
 eq(draft.teaching,null,'removing teaching writes an explicit null that survives JSON PATCH');
 eq(draft.steps.map(s=>s.id),['a','b','c','d'],'removal keeps all existing authored steps');
}
{
 const calls=[];let drop=true,release;let reloads=0;
 const h=harness('u-teaching-support.tsx',{async u(method,path,body,options){calls.push({method,path,body,options});if(drop){await new Promise(resolve=>release=resolve);drop=false;throw Object.assign(Error('lost response'),{code:'NETWORK'});}return{teaching:{}};}});
 const props={plan:{id:'p1'},step:{id:'s1',version:7,hints:[],example:null,supportAvailable:{hints:3,example:true},teaching:{independent:true,entryNote:'从已有作品开始',transferNote:'用新的合成材料练习',help:{hints:0,example:false,ai:false},assisted:false}},reload:async()=>reloads++,disabled:false};
 const render=()=>h.render('TeachingSupport',props);
 render();ok(!h.text.includes('合成答案'),'unrequested help is absent from the support component');
 const first=h.button('查看提示并记录帮助');first.props.onClick();first.props.onClick();await flush();
 eq(calls.length,1,'rapid double click sends only one support operation');
 release();await flush();render();
 h.button('查看提示并记录帮助').props.onClick();await flush();render();
 eq(calls.length,2,'an unknown result remains retryable');
 eq(calls[0].options.idem,calls[1].options.idem,'unknown-result retry keeps its original operation key');
 eq(calls[0].body,{version:7,kind:'hint',acceptAssisted:true},'independent request explicitly acknowledges the recorded help');
 eq(reloads,1,'confirmed request refreshes server evidence');
 props.step={...props.step,version:8,hints:['已请求的提示'],teaching:{...props.step.teaching,help:{hints:1,example:false,ai:false},assisted:true}};render();
 ok(h.text.includes('已请求的提示'),'returned help is displayed after the server confirms it');
 h.button('查看下一级提示').props.onClick();await flush();
 ok(calls[2].options.idem!==calls[1].options.idem,'the next level has its own operation identity');
 eq(calls[2].body.version,8,'next request uses the refreshed step version');
 props.disabled=true;render();ok(h.button('查看下一级提示').props.disabled&&h.button('查看示范').props.disabled,'stopped or completed guidance cannot request more support');
 props.disabled=false;props.step={...props.step,hints:[],supportAvailable:{hints:0,example:false},teaching:{...props.step.teaching,help:{hints:0,example:false,ai:false},assisted:false}};render();
 h.button('转为指导练习并记录帮助').props.onClick();await flush();
 eq(calls.at(-1).body.kind,'coached','a task without prepared hints can still acknowledge a move to guided practice');
 h.render('TeachingAttemptEvidence',{attempt:{teachingEvidence:{task:'independent',hintsRequested:1,exampleRequested:false,aiRequested:false,previousAttempts:1,status:'supported',scope:'platform_requests_only'}}});
 ok(h.text.includes('本次提交前请求过帮助')&&h.text.includes('不核验站外帮助'),'submission receipt states the observed assistance and its limits');
 h.render('TeachingAttemptEvidence',{attempt:{}});eq(h.text,'','legacy work does not acquire an invented evidence record');
}
console.log(JSON.stringify({passed:true,checks,browserAutomation:false,realProviderCalls:0,networkRequests:0,productionWrites:0}));
