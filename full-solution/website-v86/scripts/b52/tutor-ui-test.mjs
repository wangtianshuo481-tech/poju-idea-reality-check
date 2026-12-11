// Actual component event handlers with isolated hooks/storage. This is not browser automation.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const schema=await import('../../lib/unified/skill-schema.ts');
let checks=0;const plain=v=>JSON.parse(JSON.stringify(v));const eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const text=n=>n==null?'':typeof n!=='object'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const nodes=(n,p)=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(c=>nodes(c,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)];
function harness(file,{storage=new Map(),api={},scope='owner-a:real',data={questions:[]}}={}){
 const state=[],refs=[],slots=[];let si=0,ri=0,ei=0,tree;const effects=[],timers=new Map();let timerId=0;
 const jsx=(type,props)=>({type,props:props??{}}),Stub=function Stub(){},Fields=function Fields(){};
 const module={exports:{}};const renderApi={data,error:null,reload:async()=>{},...api.q};
 const context={module,exports:module.exports,crypto,Blob,URL,Map,Set,Date,Promise,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},setTimeout,clearTimeout,setInterval:fn=>{timers.set(++timerId,fn);return timerId;},clearInterval:id=>timers.delete(id),require(name){
  if(name==='react')return{useState(initial){const i=si++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],v=>state[i]=typeof v==='function'?v(state[i]):v];},useRef(initial){const i=ri++;return refs[i]??={current:initial};},useEffect(fn,deps){const i=ei++,old=slots[i];if(!old||deps.some((d,j)=>!Object.is(d,old.deps[j])))effects.push({i,fn,deps});}};
  if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};
  if(name.endsWith('poju-i18n'))return{t:(k,v={})=>k.replace(/\{(\w+)\}/g,(_,n)=>String(v[n]??'{'+n+'}')),tx:s=>s,fmtDate:s=>s};
  if(name.endsWith('u-api'))return{newKey:()=>crypto.randomUUID(),localDraftScope:(kind,id)=>scope+':'+kind+':'+id,useU:path=>path.includes('skill-versions')?{data:api.lesson,error:null,reload:async()=>{}}:renderApi,...api};
  if(name.endsWith('u-kit'))return{ErrorBox:Stub,When:Stub,DemoBanner:Stub,Loading:Stub,Badge:Stub,Section:Stub};
  if(name.endsWith('skill-schema'))return schema;
  if(name.endsWith('u-learner-context'))return{LearnerContextFields:Fields,emptyLearnerContext:()=>({goal:'',startingPoint:'',constraints:'',minutes:null}),hasLearnerContext:v=>!!(v.goal||v.startingPoint||v.constraints||v.minutes)};
  if(name.endsWith('u-saved-library'))return{SaveToLibrary:Stub};
  if(name.endsWith('poju-reality-check'))return{POJU_CHECK_VERSION_ID:'system-poju',POJU_CHECK_GUIDANCE:{title:'',goals:[],steps:[]}};
  if(name.endsWith('.css'))return{};
  throw Error('Unexpected import '+name);
 }};
 vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../components/unified/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,context);
 const find=p=>{const result=nodes(tree,p)[0];assert.ok(result,'Expected component control');return result;};
 return{render(name,props){si=ri=ei=0;effects.length=0;tree=module.exports[name](props);for(const {i,fn,deps}of effects){slots[i]?.cleanup?.();slots[i]={deps,cleanup:fn()};}return tree;},find,all:p=>nodes(tree,p),button:label=>find(n=>n.type==='button'&&text(n)===label),Fields,storage,renderApi,get text(){return text(tree);}};
}
{
 const storage=new Map(),calls=[];let release,drop=true,reloads=0,draft={answer:'原来的未提交草稿'};
 const api={async u(method,path,body,opt){calls.push({method,path,body:structuredClone(body),opt});if(drop){await new Promise(resolve=>release=resolve);drop=false;throw Object.assign(Error('lost reply'),{code:'NETWORK'});}return{questionId:'q1',state:'queued'};}};
 const props={plan:{id:'p1'},step:{id:'s1',version:7,teaching:{independent:true,assisted:false}},ai:{available:true},getDraft:()=>draft,reloadPlan:async()=>reloads++,disabled:false};
 let h=harness('u-tutor.tsx',{storage,api});const render=()=>h.render('StepTutor',props);render();
 ok(h.button('获取指导').props.disabled,'empty question is not sent');
 h.find(n=>n.type==='textarea').props.onChange({target:{value:'我不明白这一步的两个要求有什么不同。'}});render();
 ok(h.button('获取指导').props.disabled,'independent tutoring waits for explicit acknowledgement');
 const boxes=h.all(n=>n.type==='input'&&n.props.type==='checkbox');boxes[0].props.onChange({target:{checked:true}});boxes[1].props.onChange({target:{checked:true}});render();
 ok(!h.button('获取指导').props.disabled,'acknowledged question can be sent');
 const send=h.button('获取指导');send.props.onClick?.();
 h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();
 eq(calls.length,1,'rapid submit sends one operation');
 eq(calls[0].body,{version:7,question:'我不明白这一步的两个要求有什么不同。',draftFields:{answer:'原来的未提交草稿'},acceptAssisted:true},'only selected draft and acknowledged help are attached');
 draft={answer:'后来继续编辑的稿子'};release();await flush();render();
 ok(h.button('确认上次提问结果'),'unknown response has an explicit recovery action');
 ok(h.find(n=>n.type==='textarea').props.disabled,'pending request input is frozen');
 ok([...storage.keys()].some(k=>k.endsWith(':pending')),'original operation survives refresh in owner-scoped local storage');
 // Simulate a refresh after the server may already have advanced the step version.
 props.step={...props.step,version:8,teaching:{independent:true,assisted:true}};
 h=harness('u-tutor.tsx',{storage,api});render();
 h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();render();
 eq(calls.length,2,'refresh recovery sends the original operation for reconciliation');
 eq(calls[1].opt.idem,calls[0].opt.idem,'refresh retains the original idempotency key');
 eq(calls[1].body,calls[0].body,'refresh retains the original question, step version and draft');
 eq(reloads,1,'confirmed question reloads its step evidence');
 ok(![...storage.keys()].some(k=>k.endsWith(':pending')),'confirmed receipt clears the pending operation');
 eq(h.find(n=>n.type==='textarea').props.value,'','only confirmed acceptance clears the question text');
 h.find(n=>n.type==='textarea').props.onChange({target:{value:'还有另一个问题。'}});render();
 const other=harness('u-tutor.tsx',{storage,api,scope:'owner-b:real'});other.render('StepTutor',props);
 eq(other.find(n=>n.type==='textarea').props.value,'','another account cannot restore this private question draft');
 const demo=harness('u-tutor.tsx',{storage,api,scope:'owner-a:demo'});demo.render('StepTutor',props);
 eq(demo.find(n=>n.type==='textarea').props.value,'','example space cannot restore the real question draft');
 props.ai={available:false};render();ok(h.button('获取指导').props.disabled&&h.text.includes('当前 AI 指导暂不可用'),'unavailable model has no fake-answer fallback');
 props.ai={available:true};h.renderApi.data={questions:[],usageUnconfirmed:true};render();ok(h.button('获取指导').props.disabled,'unconfirmed usage blocks a new request');
}
{
 const calls=[];let drop=true,version=4;
 const h=harness('u-learner-context.tsx',{api:{async u(method,path,body,opt){calls.push({method,path,body:structuredClone(body),opt});if(drop){drop=false;throw Object.assign(Error('lost response'),{code:'NETWORK'});}return{learnerContext:body.context};}}});
 const props={plan:{id:'p1',version,state:'active'},reload:async()=>{}};
 const render=()=>h.render('LearnerContextPanel',props);render();
 ok(h.button('保存目标和准备情况').props.disabled,'unchanged context is not posted');
 h.find(n=>typeof n.type==='function'&&n.type.name==='LearnerContextFields').props.onChange({goal:'完成自己的分析',startingPoint:'已有表格',constraints:'只用手机',minutes:10});render();
 h.button('保存目标和准备情况').props.onClick();await flush();render();
 props.plan={...props.plan,version:9};render();h.button('确认上次保存结果').props.onClick();await flush();render();
 eq(calls[0].opt.idem,calls[1].opt.idem,'context acknowledgement retry keeps its operation identity');
 eq(calls[0].body,calls[1].body,'context acknowledgement retry does not overwrite using a newer version');
 eq(calls[0].body.context,{goal:'完成自己的分析',startingPoint:'已有表格',constraints:'只用手机',minutes:10},'self-described context does not invent student categories');
 ok(h.text.includes('目标和准备情况已保存'),'confirmed context has visible feedback');
}
{
 const calls=[],go=[];let drop=true;
 const lesson={version:{id:'v1',title:'课程',description:'说明',goals:['课程目标'],state:'published',tools:[],steps:[],prerequisites:[],teaching:null},entries:[{kind:'blank',n:1}],mine:[],newer:null};
 const h=harness('u-lesson.tsx',{api:{lesson,async u(method,path,body,opt){calls.push({method,path,body:structuredClone(body),opt});if(drop){drop=false;throw Object.assign(Error('lost start'),{code:'NETWORK'});}return{plan:{id:'original-plan'}};}}});
 const props={id:'v1',go:x=>go.push(x)};const render=()=>h.render('LessonPage',props);render();
 h.find(n=>n.type===h.Fields).props.onChange({goal:'我想完成一份报告',startingPoint:'已有初稿',constraints:'时间较少',minutes:15});render();
 h.button('开始').props.onClick();await flush();render();
 eq(go,[],'unknown start is not shown as success or a redirect');
 ok(h.button('确认上次开始结果'),'starting has a visible unknown-result recovery path');
 h.find(n=>n.type===h.Fields).props.onChange({goal:'后来又想修改目标',startingPoint:'',constraints:'',minutes:5});render();
 h.button('确认上次开始结果').props.onClick();await flush();
 eq(calls[0].opt.idem,calls[1].opt.idem,'starting retries the original operation');
 eq(calls[0].body,calls[1].body,'later form edits cannot change the body of an unknown start');
 eq(calls[1].body.learnerContext.goal,'我想完成一份报告','the accepted plan gets the confirmed context snapshot');
 eq(go,['#/act/original-plan'],'only confirmed acceptance opens the original plan inside the workspace');
}

{
 const calls=[],h=harness('u-tutor.tsx',{api:{async u(method,path,body){calls.push({method,path,body:structuredClone(body)});return {questionId:'goal-only',state:'queued'};}}});
 const props={plan:{id:'goal-plan'},step:{id:'goal-step',version:3},ai:{available:true},getDraft:()=>({}),reloadPlan:async()=>{},disabled:false};
 h.render('StepTutor',props);ok(h.text.includes('你希望达成什么目标？'),'guidance begins with a desired goal, not presumed difficulty');
 h.find(n=>n.type==='textarea').props.onChange({target:{value:'希望完成日本修士申请准备。'}});h.render('StepTutor',props);
 ok(!h.button('获取指导').props.disabled,'a goal-only request needs no claim of being stuck');h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();
 eq(calls.length,1,'goal request sends one real tutor operation');eq(calls[0].body.question,'希望完成日本修士申请准备。','goal text keeps the existing question payload field');eq(calls[0].path,'/guidance/goal-plan/steps/goal-step/tutor','goal copy does not invent a new endpoint');
}
{
 const calls=[],h=harness('u-tutor.tsx',{api:{async u(method,path,body,opt){calls.push({method,path,body:structuredClone(body),opt});return{questionId:'guided-current-action',state:'queued'};}}});
 const props={plan:{id:'guided-plan'},step:{id:'guided-step',version:8,teaching:{independent:true,assisted:false}},ai:{available:true},getDraft:()=>({unused:'old unsent text'}),reloadPlan:async()=>{},disabled:false,guidedMode:{question:'请指导我准备自己的研究经历，学校清单由平台整理。',applicationVersion:12}};
 h.render('StepTutor',props);eq(calls.length,0,'opening guided tutor does not call provider');eq(h.all(n=>n.type==='textarea').length,0,'guided mode has no redundant goal form');eq(h.all(n=>n.type==='input'&&n.props.type==='checkbox').length,1,'only independent-help acknowledgement remains');ok(h.button('请 AI 指导这一步').props.disabled,'independent guided help keeps explicit acknowledgement');h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});h.render('StepTutor',props);ok(!h.button('请 AI 指导这一步').props.disabled,'current guided action can be explicitly requested');h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(calls.length,1,'one deliberate tutor operation');eq(calls[0].path,'/guidance/guided-plan/steps/guided-step/tutor','same production tutor endpoint reused');eq(calls[0].body,{version:8,question:props.guidedMode.question,draftFields:{},acceptAssisted:true,intent:'application_guide',applicationVersion:12},'controlled intent and loaded application version sent without forged draft fields');ok(calls[0].opt.idem,'guided request retains operation identity');props.ai={available:false};h.render('StepTutor',props);ok(h.text.includes('当前站点的 AI 配置尚未完成，暂时不能提供 AI 指导。'),'offline status honest');ok(h.button('请 AI 指导这一步').props.disabled,'offline has no fake AI fallback');h.renderApi.data={questions:[],usageUnconfirmed:true};props.ai={available:true};h.render('StepTutor',props);ok(h.button('请 AI 指导这一步').props.disabled,'guided mode keeps unconfirmed usage gate');
}
{
 const h=harness('u-tutor.tsx'),props={plan:{id:'current-site'},step:{id:'step',version:1},getDraft:()=>({}),reloadPlan:async()=>{},disabled:false,guidedMode:{question:'指导当前申请操作',applicationVersion:4},ai:{available:false,kind:'none',configured:false}};h.render('StepTutor',props);ok(h.text.includes('当前站点的 AI 配置尚未完成，暂时不能提供 AI 指导。'),'unconfigured notice explicitly scoped to current Site');ok(!h.text.includes('当前未连接 AI 指导'),'does not imply historical AI was never connected');props.ai={available:false,kind:'openai',configured:true,priced:true,budgeted:true,reason:'temporary provider failure'};h.render('StepTutor',props);ok(!h.text.includes('配置尚未完成'),'configured temporary failure not mislabelled missing configuration');ok(h.text.includes('当前 AI 指导暂不可用'),'temporary unavailable status retained');props.ai={available:true,kind:'openai',configured:true,priced:true,budgeted:true};h.render('StepTutor',props);ok(!h.text.includes('配置尚未完成'),'available state remains authoritative');ok(!h.button('请 AI 指导这一步').props.disabled,'history does not override current available health');
}
{
 const storage=new Map(),calls=[];let drop=true;
 const api={async u(method,path,body,opt){calls.push({method,path,body:structuredClone(body),opt});if(drop){drop=false;throw Object.assign(Error('lost guided receipt'),{code:'NETWORK'});}return{questionId:'same-guided-request',state:'queued'};}};
 const props={plan:{id:'guided-recovery'},step:{id:'guided-step',version:8},ai:{available:true},getDraft:()=>{throw Error('Guided request must not read arbitrary client draft fields');},reloadPlan:async()=>{},disabled:false,guidedMode:{question:'请指导当前选定研究科的个人准备步骤。',applicationVersion:12}};
 let h=harness('u-tutor.tsx',{storage,api});h.render('StepTutor',props);h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();h.render('StepTutor',props);ok(h.button('确认上次提问结果'),'guided unknown result has explicit recovery');eq(calls[0].body,{version:8,question:props.guidedMode.question,draftFields:{},acceptAssisted:false,intent:'application_guide',applicationVersion:12},'guided request contains only controlled server-context intent');
 props.step={id:'guided-step',version:9};props.guidedMode={question:'新的问题不能覆盖未确认的旧请求。',applicationVersion:99};h=harness('u-tutor.tsx',{storage,api});h.render('StepTutor',props);h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(calls[1].body,calls[0].body,'refresh freezes original guided intent, both versions and question');eq(calls[1].opt.idem,calls[0].opt.idem,'guided recovery uses original operation key');ok(![...storage.keys()].some(key=>key.endsWith(':pending')),'confirmed recovery clears pending guided record');
}
{
 const storage=new Map(),calls=[],cacheKey='owner-a:real:tutor-question:legacy-guided:step:pending';
 const legacy={version:3,question:'旧版本的待确认问题。',draftFields:{application_target:'legacy client context'},acceptAssisted:false};storage.set(cacheKey,JSON.stringify({at:Date.now(),key:'legacy-operation',body:legacy}));
 const h=harness('u-tutor.tsx',{storage,api:{async u(method,path,body,opt){calls.push({body:structuredClone(body),opt});if(calls.length===1)throw Object.assign(Error('invalid old draft fields'),{code:'VALIDATION_FAILED'});return{questionId:'revised-guided',state:'queued'};}}});
 const props={plan:{id:'legacy-guided'},step:{id:'step',version:7},ai:{available:true},getDraft:()=>({}),reloadPlan:async()=>{},disabled:false,guidedMode:{question:'按当前申请状态继续指导。',applicationVersion:15}};
 h.render('StepTutor',props);h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(calls[0].body,legacy,'old unknown payload is never silently rewritten');eq(calls[0].opt.idem,'legacy-operation','legacy operation identity preserved until definitive response');h.render('StepTutor',props);h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(calls[1].body,{version:7,question:props.guidedMode.question,draftFields:{},acceptAssisted:false,intent:'application_guide',applicationVersion:15},'definitive rejection allows a fresh corrected guided request');ok(calls[1].opt.idem!=='legacy-operation','corrected request has a new operation key');
}
console.log(JSON.stringify({passed:true,checks,browserAutomation:false,realProviderCalls:0,networkRequests:0,productionWrites:0}));
