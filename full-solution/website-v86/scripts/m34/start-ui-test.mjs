import {receiptCrypto} from '../batch1/recovery-receipt-fixture.mjs';
import * as experienceContracts from '../../lib/unified/experience.ts';
import * as opsContracts from '../../lib/unified/operations.ts';
// Actual React event handlers with isolated hook/storage fixtures. No browser, network or production records.
import '../b34/ts-hooks.mjs';import assert from 'node:assert/strict';import ts from 'typescript';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const composerShortcut=await import('../../lib/unified/composer-shortcut.ts');
const taskMethodContracts=await import('../../lib/unified/task-methods.ts');
const taskMaterialContracts=await import('../../lib/unified/task-materials.ts');
const workspaceFileExports=await import('../../lib/workspace-file-export.ts');const usageContracts=await import('../../lib/unified/usage-entitlements.ts');
const contracts=await import('../../lib/unified/student-admissions.ts'),agentContracts=await import('../../lib/unified/student-agent.ts'),deliveryContracts=await import('../../lib/unified/workspace-delivery.ts');
const contextContracts=await import('../../lib/unified/workspace-context.ts');
let checks=0;const plain=x=>JSON.parse(JSON.stringify(x)),eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},flush=async()=>{for(let i=0;i<12;i++)await new Promise(setImmediate);};
const until=async test=>{const end=Date.now()+5000;while(!test()&&Date.now()<end)await new Promise(r=>setTimeout(r,5));assert.ok(test(),'asynchronous export completed');};
const nodes=(n,p)=>n==null||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>nodes(x,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)],text=n=>n==null||typeof n==='boolean'?'':Array.isArray(n)?n.map(text).join(''):typeof n==='object'?text(n.props?.children):String(n);
const growthContracts=await import('../../lib/unified/work-growth.ts');
const methodContracts=await import('../../lib/unified/skill-delivery.ts'),{platformMethodGuidance,platformMethodCases}=await import('../../lib/unified/platform-method-pack.ts');
function host({storage=new Map(),scope='owner-a:real',caller=async()=>({}),responses={},storageFailure=false}={}){let si=0,ri=0,ei=0,states=[],refs=[],effects=[],tree,currentProps;const copies=[],downloads=[],urls=new Map();const calls=[],receiptCalls=[],timers=new Map(),reloads=[],closed=[],components={},cache=new Map();const React={useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],x=>states[i]=typeof x==='function'?x(states[i]):x];},useRef(v){return refs[ri++]??={current:v};},useEffect(fn,deps){const i=ei++;if(!effects[i]||deps.some((d,j)=>!Object.is(d,effects[i].deps[j])))effects[i]={fn,deps,pending:true};}};const icon=()=>null,jsx=(type,props)=>({type,props}),localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(storageFailure)throw Error('storage full');storage.set(k,v);},removeItem:k=>storage.delete(k)},window={addEventListener(){},removeEventListener(){}};
 const navigator={clipboard:{writeText:async text=>copies.push(text)}},document={body:{appendChild(){}},createElement:()=>({click(){downloads.push({name:this.download,blob:urls.get(this.href)});},remove(){}}),getElementById:()=>({focus(){}})},FakeURL=class extends URL{static createObjectURL(blob){const id='blob:fixture-'+urls.size;urls.set(id,blob);return id;}static revokeObjectURL(id){urls.delete(id);}};
 const load=f=>{if(cache.has(f))return cache.get(f);const module={exports:{}},src=readFileSync(new URL('../../'+f,import.meta.url),'utf8'),code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText+(f==='components/unified/u-method-delivery.tsx'?'\nexports.TrialReview=TrialReview;exports.FeedbackItem=FeedbackItem;':'')+(f==='components/unified/u-usage-center.tsx'?'\nexports.TrialPolicy=TrialPolicy;exports.TaskCalls=TaskCalls;':'');vm.runInNewContext('(function(require,module,exports){'+code+'})',{crypto:receiptCrypto,TextEncoder,URLSearchParams,window,localStorage,Date,JSON,Error,navigator,document,Blob,URL:FakeURL,setTimeout:(fn,ms)=>ms===60000?0:setTimeout(fn,ms),clearTimeout,confirm:()=>true,setInterval:fn=>{const id=timers.size+1;timers.set(id,fn);return id;},clearInterval:id=>timers.delete(id)})(name=>{
  if(name.endsWith('workspace-start-methods')){components.WorkspaceStartMethods??=function WorkspaceStartMethods(){};return{WorkspaceStartMethods:components.WorkspaceStartMethods};}if(name.endsWith('workspace-start-access')){components.WorkspaceStartAccess??=function WorkspaceStartAccess(){};return{WorkspaceStartAccess:components.WorkspaceStartAccess};}if(name.endsWith('unified/task-methods'))return taskMethodContracts;if(name.endsWith('u-service-recovery')){components.ServiceRecovery??=function ServiceRecovery(){};return{ServiceRecovery:components.ServiceRecovery};}if(name.endsWith('u-task-materials')){components.TaskMaterialPicker??=function TaskMaterialPicker(){};return{TaskMaterialPicker:components.TaskMaterialPicker};}if(name.endsWith('unified/composer-shortcut'))return composerShortcut;if(name.endsWith('unified/task-materials'))return taskMaterialContracts;if(name==='react')return React;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};if(name==='lucide-react')return new Proxy({},{get:()=>icon});if(name.endsWith('poju-i18n'))return{t:k=>k,tx:k=>k};if(name.endsWith('unified/student-admissions'))return contracts;if(name.endsWith('unified/student-agent'))return agentContracts;
  if(name.endsWith('u-api'))return{localDraftScope:(kind,id)=>scope+':'+kind+':'+id,newKey:()=> 'original-operation-0001',u:async(method,path,body,opts)=>{const call={method,path,body:plain(body??null),opts};if(method==='GET'&&path.startsWith('/operations/receipt?')){receiptCalls.push(call);return{state:'recorded',status:200};}calls.push(call);return caller(call);},useU:path=>({data:responses[path]??responses[path?.split('?')[0]]??(path==='/materials'?{materials:[]}:null),error:null,loading:false,reload:async()=>reloads.push(path),setData:v=>responses[path]=v})};
  if(name.endsWith('budget-logic'))return{moneyText:(n,c)=>c+':'+n};if(name.endsWith('work-growth'))return growthContracts;if(name.endsWith('skill-delivery'))return methodContracts;if(name.endsWith('u-skill-release'))return{ReleaseFlow:icon};if(name.endsWith('workspace-context'))return contextContracts;if(name.endsWith('usage-entitlements'))return usageContracts;if(name.endsWith('workspace-delivery'))return deliveryContracts;if(name.endsWith('workspace-file-export'))return workspaceFileExports;if(name.endsWith('u-artifact-delivery'))return load('components/unified/u-artifact-delivery.tsx');if(name.endsWith('u-artifact-store'))return load('components/unified/u-artifact-store.ts');if(name.endsWith('creator-creation-recovery'))return{creationScope:()=>scope+':creator',stillCreationScope:()=>true,loadCreation:()=>null,checkCreation:async()=>({state:'not_found'})};if(name.endsWith('u-operation-journal'))return load('components/unified/u-operation-journal.ts');if(name.endsWith('unified/experience'))return experienceContracts;if(name.endsWith('unified/operations'))return opsContracts;if(name.endsWith('budget-logic'))return {moneyText:(v,c)=>c+':'+v};if(name.endsWith('u-shelf-write'))return load('components/unified/u-shelf-write.ts');
  if(name.endsWith('workspace-task-actions'))return{WorkspaceTaskActions:icon,workspaceTaskTitle:r=>r.displayTitle||r.referenceTitle||r.title,workspaceTaskHref:r=>(r.custom?'#/task/':r.referenceTitle?'#/japan/plan/':'#/act/')+r.id};if(name.endsWith('u-navigation-guard'))return{registerNavigationGuard:()=>()=>{},canNavigateWithinWorkspace:()=>true};if(name.endsWith('u-add-reference'))return{workspaceSelectionKey:()=>scope+':workspace:selected-plan'};if(name.endsWith('u-kit'))return{ErrorBox:icon,Loading:icon,When:icon};if(name.endsWith('.css'))return{};
  for(const [suffix,n]of [['u-agent-setup','BudgetQuickSetup'],['u-student-profile','StudentProfileForm'],['u-student-chat','StudentChat'],['u-guide','GuidePlan'],['u-shell','SettingsPage']])if(name.endsWith(suffix)){components[n]??=function Placeholder(){};return{[n]:components[n]};}throw Error(name);
 },module,module.exports);cache.set(f,module.exports);return module.exports;};let component;
 return{calls,receiptCalls,copies,downloads,storage,reloads,timers,components,closed,render(file,name,props){component=load(file)[name];currentProps=props;return this.rerender();},rerender(){si=ri=ei=0;tree=component(currentProps);for(const e of effects)if(e.pending){e.pending=false;e.fn();}return tree;},all:p=>nodes(tree,p),find:p=>nodes(tree,p)[0],button(label){return nodes(tree,n=>n.type==='button'&&(n.props['aria-label']===label||text(n)===label))[0];},get text(){return text(tree);}};
}






const file='components/products/workspace-start.tsx',health={model:{configured:true,priced:true,budgeted:true,access:{allowed:true}}},responses={'/health':health,'/workspace':{tasks:[],limited:false}},ev={preventDefault(){}};
{
 const nav=[],h=host({responses,caller:async()=>({thread:'created-thread',messageId:'msg',state:'queued'})});h.render(file,'WorkspaceStart',{go:x=>nav.push(x)});ok(h.text.includes('你想完成什么？'));ok(h.button('发送并开始').props.disabled);h.find(n=>n.type==='textarea').props.onChange({target:{value:'帮我整理研究提纲，先区分已知和未知。'}});h.rerender();ok(!h.button('发送并开始').props.disabled);h.find(n=>n.type==='form').props.onSubmit(ev);await flush();eq(h.calls[0].path,'/workspace/start');eq(h.calls[0].body,{text:'帮我整理研究提纲，先区分已知和未知。'});eq(nav,['#/task/created-thread']);eq(h.calls.length,1);ok(![...h.storage.keys()].some(k=>k.includes('task-start:prompt')));
}
{
 const h=host({responses:{...responses,'/health':{model:{configured:true,priced:true,budgeted:false,access:{allowed:false,reason:'Fixture allowance unavailable'}}}}});h.render(file,'WorkspaceStart',{go(){}});h.find(n=>n.type==='textarea').props.onChange({target:{value:'保留这个输入，不要因为额度不足而丢失。'}});h.rerender();ok(h.button('发送并开始').props.disabled);let status=h.find(n=>n.props?.id==='ws-status-details');ok(status.props.hidden);h.find(n=>n.type==='button'&&n.props['aria-controls']==='ws-status-details').props.onClick();h.rerender();status=h.find(n=>n.props?.id==='ws-status-details');ok(!status.props.hidden);const recovery=h.find(n=>n.type===h.components.ServiceRecovery);eq(recovery.props.health.access.reason,'Fixture allowance unavailable');await recovery.props.onRefresh();eq(h.reloads,['/health']);h.find(n=>n.type==='form').props.onSubmit(ev);await flush();eq(h.calls.length,0);ok([...h.storage.values()].some(v=>v.includes('保留这个输入')));
}
{
 let reject;const h=host({responses,caller:()=>new Promise((_,r)=>reject=r)});h.render(file,'WorkspaceStart',{go(){}});h.find(n=>n.type==='textarea').props.onChange({target:{value:'开始任务时出现未知结果，必须保留原请求。'}});h.rerender();const submit=h.find(n=>n.type==='form').props.onSubmit;submit(ev);submit(ev);await flush();eq(h.calls.length,1);reject(Object.assign(new Error('unknown'),{code:'UNKNOWN',status:0}));await flush();h.rerender();ok(h.find(n=>n.type==='textarea').props.disabled);ok(h.button('确认上次发送结果'));ok([...h.storage.keys()].some(k=>k.includes(':op:')));
}
{
 const h=host({responses,storageFailure:true});h.render(file,'WorkspaceStart',{go(){}});h.find(n=>n.type==='textarea').props.onChange({target:{value:'本机存储不可用时不应该发送任何付费请求。'}});h.rerender();h.find(n=>n.type==='form').props.onSubmit(ev);await flush();eq(h.calls.length,0);
}
{
 const tasks=[{id:'old',title:'Old custom',custom:true,pinned:true,state:'active',updatedAt:'2026-01-01'},{id:'new',title:'New guided',custom:false,state:'active',updatedAt:'2026-11-20'},{id:'faculty-plan',title:'Outreach',referenceTitle:'Selected faculty',state:'active',updatedAt:'2026-10-20'}],h=host({responses:{...responses,'/workspace':{tasks,limited:false}}});h.render(file,'WorkspaceStart',{go(){},listing:true});const links=h.all(n=>n.type==='a');ok(links.find(x=>x.props.href==='#/task/old'));ok(links.find(x=>x.props.href==='#/act/new'));ok(links.find(x=>x.props.href==='#/japan/plan/faculty-plan'));ok(h.text.indexOf('Old custom')<h.text.indexOf('New guided'),'the client preserves server pin priority even when a pinned task has an older timestamp');ok(!h.find(n=>n.type==='textarea'));ok(links.find(x=>x.props.href==='#/conversation/general'));
}
{
 const nav=[],h=host({responses,caller:async()=>({thread:'shortcut-task'})});
 h.render(file,'WorkspaceStart',{go:hash=>nav.push(hash)});
 h.find(n=>n.type==='textarea').props.onChange({target:{value:'Line one\nLine two'}});h.rerender();
 const press=override=>{let prevented=false;h.find(n=>n.type==='textarea').props.onKeyDown({key:'Enter',preventDefault(){prevented=true;},...override});return prevented;};
 for(const modifiers of [{},{ctrlKey:true,nativeEvent:{isComposing:true}},{metaKey:true,nativeEvent:{keyCode:229}},{ctrlKey:true,repeat:true}])ok(!press(modifiers));
 eq(h.calls.length,0);ok(press({metaKey:true}));await flush();eq(h.calls[0].body.text,'Line one\nLine two');eq(nav,['#/task/shortcut-task']);
}
{
 const tasks=Array.from({length:5},(_,i)=>({id:'task-'+i,title:'Existing '+i,custom:true,state:'active',updatedAt:'2026-11-'+(10+i)}));
 const h=host({responses:{...responses,'/workspace':{tasks,limited:false}}});h.render(file,'WorkspaceStart',{go(){}});
 eq(h.all(n=>n.type==='a'&&n.props.className==='ws-task').length,0,'the shared sidebar owns recent tasks on the home route');
 ok(h.find(n=>n.props?.className==='ws-samples'&&n.props.role==='group'),'concrete starter tasks are directly available');
 h.render(file,'WorkspaceStart',{go(){},listing:true});
 eq(h.all(n=>n.type==='a'&&n.props.className==='ws-task').map(n=>n.props.href),[0,1,2,3,4].map(i=>'#/task/task-'+i),'the full history retains server order and every original task id');
}
{
 const h=host({responses});h.render(file,'WorkspaceStart',{go(){}});
 const field=()=>h.find(n=>n.type==='textarea');
 const update=(value,data,inputType='insertText',isComposing=false)=>{
  field().props.onChange({target:{value,selectionStart:value.length},nativeEvent:{data,inputType,isComposing}});h.rerender();
 };
 const picker=()=>h.find(n=>n.type===h.components.TaskMaterialPicker);
 const skill=()=>h.find(n=>n.type===h.components.WorkspaceStartMethods);
 for(const [value,char,type,composing] of [['name@','@'],['https:/','/'],['文字 @','@','insertCompositionText',true],['引用 /','/','insertFromPaste']]){
  update(value,char,type,composing);ok(!picker()&&!skill());eq(field().props.value,value);
 }
 update('请参考 @','@');ok(picker());picker().props.onSelect({id:'sample',version:2,title:'采访笔记'});h.rerender();
 eq(field().props.value,'请参考 ');ok(h.text.includes('采访笔记'));
 update('请参考 /','/');ok(skill());eq(skill().props.text,'请参考 /');ok(!h.all(n=>n.type==='a'&&n.props.href==='#/library/methods').length,'slash opens the in-draft chooser rather than leaving the draft');
 field().props.onKeyDown({key:'Escape'});h.rerender();ok(!skill());eq(field().props.value,'请参考 /');
 eq(h.calls.length,0,'choosing a file or browsing skills does not send the draft');
}
const choose=(h,m)=>{if(!h.find(n=>n.type===h.components.TaskMaterialPicker)){h.button('添加资料').props.onClick();h.rerender();}h.find(n=>n.type===h.components.TaskMaterialPicker).props.onSelect(m);h.rerender();};
const typePrompt=(h,text)=>{h.find(n=>n.type==='textarea').props.onChange({target:{value:text}});h.rerender();};
const selected={id:'my-cv',version:4,title:'My CV.pdf'};
{
 const nav=[],h=host({responses,caller:async()=>({thread:'with-cv'})});h.render(file,'WorkspaceStart',{go:x=>nav.push(x)});
 choose(h,selected);ok(h.text.includes(selected.title));ok(h.text.includes('允许 AI 在这个任务中使用所选资料。'));ok(h.button('发送并开始').props.disabled);
 choose(h,selected);eq(h.find(n=>n.type===h.components.TaskMaterialPicker).props.selectedIds,[selected.id]);
 typePrompt(h,'请根据我的简历写一封导师联系邮件。');h.find(n=>n.type===h.components.TaskMaterialPicker).props.onBusyChange(true);h.rerender();
 ok(h.button('发送并开始').props.disabled);h.find(n=>n.type==='form').props.onSubmit(ev);await flush();eq(h.calls.length,0);
 h.find(n=>n.type===h.components.TaskMaterialPicker).props.onBusyChange(false);h.rerender();
 const resumed=host({storage:h.storage,responses,caller:async()=>({thread:'with-cv'})});resumed.render(file,'WorkspaceStart',{go:x=>nav.push(x)});
 ok(resumed.text.includes(selected.title));eq(resumed.find(n=>n.type==='textarea').props.value,'请根据我的简历写一封导师联系邮件。');ok(!resumed.find(n=>n.type===resumed.components.TaskMaterialPicker));
 resumed.find(n=>n.type==='form').props.onSubmit(ev);await flush();eq(resumed.calls[0].body,{text:'请根据我的简历写一封导师联系邮件。',materials:[{id:'my-cv',version:4}]});eq(nav,['#/task/with-cv']);ok(![...h.storage.keys()].some(k=>k.endsWith('task-start:prompt')));
}
{
 const h=host({responses,caller:async()=>{throw Object.assign(Error('out of date'),{status:409,code:'STALE_VERSION'});}});h.render(file,'WorkspaceStart',{go(){}});
 typePrompt(h,'Use my CV');for(let i=0;i<5;i++)choose(h,{id:'m'+i,version:1,title:'Material '+i});eq(h.all(n=>n.type==='li').length,5);ok(!h.find(n=>n.type===h.components.TaskMaterialPicker));
 h.find(n=>n.type==='form').props.onSubmit(ev);await flush();h.rerender();ok(!h.find(n=>n.type==='textarea').props.disabled);ok(h.text.includes('Material 2'));
 const chip=h.all(n=>n.type==='li')[2];nodes(chip,n=>n.type==='button')[0].props.onClick();h.rerender();ok(!h.text.includes('Material 2'));h.button('添加资料').props.onClick();h.rerender();eq(h.find(n=>n.type===h.components.TaskMaterialPicker).props.selectedIds.length,4);
}
{
 const h=host({responses,caller:async()=>{throw Object.assign(Error('unknown'),{code:'UNKNOWN',status:0});}});h.render(file,'WorkspaceStart',{go(){}});typePrompt(h,'Use my CV');choose(h,selected);
 h.find(n=>n.type==='form').props.onSubmit(ev);await flush();h.rerender();ok(h.button('确认上次发送结果'));ok(h.button('添加资料').props.disabled);
 const draftKey=[...h.storage.keys()].find(k=>k.endsWith('task-start:prompt'));
 h.storage.set(draftKey,JSON.stringify({text:'A newer draft in another tab',materials:[],at:Date.now()}));
 const resumed=host({responses,storage:h.storage,caller:async()=>({thread:'confirmed-original'})}),nav=[];resumed.render(file,'WorkspaceStart',{go:x=>nav.push(x)});
 eq(resumed.find(n=>n.type==='textarea').props.value,'Use my CV');ok(resumed.text.includes(selected.title));resumed.button('确认上次发送结果').props.onClick();await flush();
 eq(resumed.receiptCalls.length,1,'recovery first reads the original receipt');eq(resumed.calls[0].body,h.calls[0].body);eq(resumed.calls[0].opts.idem,h.calls[0].opts.idem);eq(nav,['#/task/confirmed-original']);eq(JSON.parse(h.storage.get(draftKey)).text,'A newer draft in another tab');
}
console.log(JSON.stringify({checks,actualReactHandlers:true,realProviderCalls:0,browserSession:false}));
