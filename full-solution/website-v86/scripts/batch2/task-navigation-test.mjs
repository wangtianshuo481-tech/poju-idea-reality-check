// Actual component event handlers and position metadata, with a disposable DOM/hook fixture.
// This is an internal development check, not a browser, assistive technology or physical-device acceptance test.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {webcrypto} from 'node:crypto';
import {File} from 'node:buffer';
const productBrand=await import('../../lib/product-brand.ts');
const materialsContract=await import('../../lib/unified/task-materials.ts');
const deliveryContract=await import('../../lib/unified/workspace-delivery.ts');
const mergeContract=await import('../../lib/unified/workspace-merge.ts');
const agentContract=await import('../../lib/unified/student-agent.ts');

let checks=0;
const plain=v=>v===undefined?null:v&&typeof v==='object'&&typeof v.focus==='function'?v:JSON.parse(JSON.stringify(v));
const eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;};
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const text=v=>Array.isArray(v)?v.map(text).join(''):v&&typeof v==='object'?text(v.props?.children):String(v??'');
const nodes=v=>Array.isArray(v)?v.flatMap(nodes):v&&typeof v==='object'?[v,...nodes(v.props?.children)]:[];
const flush=async()=>{for(let i=0;i<10;i++)await new Promise(setImmediate);};
const chatFile='components/unified/u-student-chat.tsx';
const task='navigation-task',path='/workspace/conversations/'+task;
const artifact={key:'message-one:0',messageId:'message-one',index:0,id:'artifact-one',originHash:'a'.repeat(64),version:1,kind:'document',title:'Current work',body:'Original saved work',originalBody:'Original saved work',savedAt:'2026-11-20'};
const message={id:'message-one',state:'ready',question:'The same task',askedAt:'2026-11-20',deliverables:[{kind:'document',title:artifact.title,body:artifact.body}],answer:{explanation:'A draft',citations:[]},sources:[]};
const method={kind:'guide',id:'meeting-followup',revision:'fixed-method-revision',title:'Meeting method',versionLabel:'v17',description:'Organize work',reason:'Task match',matched:true};
const source={id:'material-one',version:3,title:'Task material',license:'public',parse:{state:'parsed',chars:40}};
function fixture({file=chatFile,name='StudentChat',scope='owner-a:real',storage=new Map(),conversation={messages:[message],materials:[]},items=[artifact],props:provided={}}={}){
 const slots=[],effects=[],dom=new Map(),refKeys=new WeakMap(),focuses=[],calls=[],writes=[],reloads=[],selections=[],guards=[],listeners=new Map();let si=0,tree,serial=0,props;
 const jsx=(type,props)=>({type,props});const icon=()=>null;
 const document={activeElement:null,body:null,getElementById:id=>[...dom.values()].find(n=>n.isConnected&&n.id===id)??null};
 class Node {
  constructor(key){this.key=key;this.id='';this.tagName='DIV';this.props={};this.children=[];this.parentElement=null;this.isConnected=true;this.hidden=false;this.value='';this.selectionStart=0;this.selectionEnd=0;this.selectionDirection='none';this.scrollTop=0;this.scrollLeft=0;this.scrollHeight=1000;this.clientHeight=200;}
  focus(){if(!this.isConnected||this.hidden||this.props.disabled)return;document.activeElement=this;focuses.push(this.key);}
  select(){this.setSelectionRange(0,this.value.length,'none');}
  setSelectionRange(start,end,direction='none'){this.selectionStart=Math.min(start,this.value.length);this.selectionEnd=Math.min(end,this.value.length);this.selectionDirection=direction;}
  scrollIntoView(){}
  get disabled(){return !!this.props.disabled;}
  getClientRects(){return this.hidden?[]:[{}];}
  closest(selector){let node=this;while(node){if(node.tagName===selector.toUpperCase())return node;node=node.parentElement;}return null;}
  contains(n){return n===this||this.children.some(c=>c.contains(n));}
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
  querySelectorAll(selector){const all=this.children.flatMap(n=>[n,...n.querySelectorAll('*')]).filter(n=>n.isConnected&&!n.hidden);if(selector==='*')return all;if(selector==='button[type=submit]:not(:disabled)')return all.filter(n=>n.tagName==='BUTTON'&&n.props.type==='submit'&&!n.props.disabled);if(selector.startsWith('[data-task-focus]'))return all.filter(n=>Object.hasOwn(n.props,'data-task-focus')&&!n.props.disabled);if(selector.startsWith('.'))return all.filter(n=>String(n.props.className??'').split(' ').includes(selector.slice(1)));return all.filter(n=>n.tagName===selector.toUpperCase());}
 }
 document.body=new Node('body');document.activeElement=document.body;
 const outside=new Node('outside');outside.id='outside-user-input';outside.tagName='INPUT';
 const localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(state.storageFailure)throw Error('fixture storage full');storage.set(k,v);},removeItem:k=>storage.delete(k)};
 const React={
  useState(init){const i=si++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},
  useRef(init){const i=si++;return slots[i]??={current:init};},
  useId(){return'fixture-id-'+si++;},
  useEffect(fn,deps){const i=si++,last=slots[i];if(!last||!deps||deps.some((v,j)=>!Object.is(v,last.deps[j]))){slots[i]={deps,cleanup:last?.cleanup};effects.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}},
 };
 const state={storageFailure:false,narrow:false,conversation:{data:conversation,error:null,loading:false},artifact:{items,nextOffset:null,loading:false,error:null,write:{busy:false,uncertain:false,error:null},reload:async()=>reloads.push('artifacts'),more:async()=>{},save:async request=>{writes.push(request);return null;}},methods:{data:{version:4,selected:null,options:[method]},error:null,loading:false},library:{data:{materials:[source]},error:null,loading:false},writeHandler:async()=>({version:5})};
 const queries=new Map();
 function query(p){if(!queries.has(p))queries.set(p,{reload:async()=>reloads.push(p)});const q=queries.get(p),value=p?.startsWith('/materials?')?state.library:p?.endsWith('/methods')?state.methods:p===path?state.conversation:{data:null,error:null,loading:false};return{...value,...q,setData:value=>{if(p===path)state.conversation.data=typeof value==='function'?value(state.conversation.data):value;}};}
 const api={localDraftScope:(kind,id)=>scope+':'+kind+':'+id,newKey:()=> 'navigation-operation-key',ownMaterials:x=>x,currentProduct:()=> 'workspace',useU:query,u:async(method,path,body)=>{calls.push({method,path,body});throw Error('Unexpected transport in navigation fixture');},uploadFile:async()=>{throw Error('Unexpected upload');}};
 const modules={react:React,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({},{get:()=>icon}),
  '../../lib/product-brand':productBrand,'../poju/poju-i18n':{t:(s,p={})=>s.replace(/\{(\w+)\}/g,(_,k)=>p[k]??''),tx:s=>s,currentLang:()=> 'zh',keep:s=>s},'./u-api':api,'./u-kit':{ErrorBox:icon,When:icon,Loading:icon},
  './u-workspace-continuity':{TaskHistory:icon,TaskCollaborators:icon},'../../lib/unified/workspace-merge':mergeContract,
  './u-service-recovery':{ServiceRecovery:icon},'../../lib/unified/student-agent':agentContract,'./u-artifact-store':{useArtifactStore:()=>state.artifact},
  './u-artifact-delivery':{ArtifactProposals:icon,DeliveryPreview:icon,DeliveryReview:icon,WorkspaceFileDownload:icon},'../../lib/unified/workspace-delivery':deliveryContract,
  './u-navigation-guard':{registerNavigationGuard:guard=>{guards.push(guard);return()=>{};}},'./u-operation-journal':{operationReceipt:async()=>{throw Error('No recovery expected');}},
  '../../lib/unified/task-materials':materialsContract,'./u-media':{withMedia:f=>f,MEDIA_ACCEPT:'.wav'},'./u-shell':{extractUpload:async()=>null,UPLOAD_ACCEPT:'.txt'},
  './u-shelf-write':{useShelfWrite:()=>({busy:false,uncertain:false,error:null,run:async request=>{writes.push(plain(request));return state.writeHandler(request);}})},
 };
 const out={},compiled=ts.transpileModule(readFileSync(new URL('../../'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext('(function(require,exports){'+compiled+'})',{document,window:{location:{hash:'#/task/'+task},addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),dispatchEvent(){},matchMedia:()=>({matches:state.narrow})},localStorage,File,crypto:webcrypto,TextEncoder,URL,URLSearchParams,Blob,Date,JSON,Map,Set,Error,Event,confirm:()=>false,setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},requestAnimationFrame:fn=>fn(),navigator:{clipboard:{writeText:async()=>{}}}})(key=>key.endsWith('.css')?{}:(assert.ok(key in modules,'known module: '+key),modules[key]),out);
 let lastMaterials,lastMethods;
 props=name==='StudentChat'?{thread:task,title:'Same task',profileVersion:0,personalProject:true,health:{configured:true,priced:true,budgeted:true},onBudget(){},renderMaterials:controls=>{lastMaterials=controls;return jsx('section',{children:[jsx('h2',{tabIndex:-1,children:'Materials'}),jsx('button',{'data-task-focus':true,id:'material-entry',children:'Material choice'}),jsx('button',{id:'material-return',onClick:controls.onClose,children:controls.returnLabel})]});},renderMethods:controls=>{lastMethods=controls;return controls.visible?jsx('section',{children:[jsx('h2',{tabIndex:-1,children:'Methods'}),jsx('select',{'data-task-focus':true,id:'method-entry'}),jsx('button',{id:'method-return',onClick:controls.onClose,children:controls.returnLabel})]}):null;},...provided}:name==='TaskMaterialPicker'?{selectedIds:[],onSelect:c=>selections.push(plain(c)),...provided}:{thread:task,visible:true,contextRevision:0,onClose(){},onChanged(){},onBlockedChange(){},...provided};
 function build(value,parent=null,key='root',hidden=false){if(Array.isArray(value))return value.flatMap((v,i)=>build(v,parent,key+'.'+i,hidden));if(!value||typeof value!=='object')return[];if(typeof value.type!=='string')return build(value.props?.children,parent,key+'.fragment',hidden);
  let identity=value.props?.id?'id:'+value.props.id:key+':'+value.type;if(value.props?.ref){if(!refKeys.has(value.props.ref))refKeys.set(value.props.ref,'ref:'+(++serial));identity=refKeys.get(value.props.ref);}
  const node=dom.get(identity)??new Node(identity);dom.set(identity,node);node.isConnected=true;node.props=value.props??{};node.id=node.props.id??'';node.tagName=value.type.toUpperCase();node.parentElement=parent;node.hidden=hidden||!!node.props.hidden||state.narrow&&String(node.props.className??'').includes('sa-conversation')&&nodes(tree).some(n=>n.props?.['data-task-view']==='results');node.element=value;node.children=[];
  if(Object.hasOwn(node.props,'value'))node.value=String(node.props.value??'');value.dom=node;
  if(node.props.ref)node.props.ref.current=node;
  node.children=build(node.props.children,node,key+'.children',node.hidden);return[node];
 }
 function render(){si=0;for(const node of dom.values()){node.isConnected=false;if(node.props?.ref)node.props.ref.current=null;}tree=out[name](props);build(tree);if(document.activeElement!==outside&&!document.activeElement?.isConnected)document.activeElement=document.body;for(const effect of effects.splice(0))effect();return tree;}
 render();render();
 const h={state,storage,scope,props,out,document,outside,focuses,calls,writes,reloads,selections,render,
  get text(){return text(tree);},get view(){return nodes(tree).find(n=>n.props?.['data-task-view'])?.props['data-task-view'];},get materials(){return lastMaterials;},get methods(){return lastMethods;},get guards(){return guards;},get listeners(){return listeners;},
  find:predicate=>nodes(tree).find(predicate),all:predicate=>nodes(tree).filter(predicate),byId:id=>nodes(tree).find(n=>n.props?.id===id),
  button:label=>nodes(tree).find(n=>n.type==='button'&&(n.props['aria-label']===label||text(n)===label)),
  click(element,{renderNow=true}={}){if(typeof element==='string')element=this.button(element);assert.ok(element,'control exists');assert.ok(!element.props.disabled,'control enabled');const previous=document.activeElement;if(previous!==element.dom)previous?.props?.onBlur?.({currentTarget:previous,target:previous});element.dom?.focus();const result=element.props.onClick?.({currentTarget:element.dom,target:element.dom,preventDefault(){},stopPropagation(){}});if(renderNow)render();return result;},
  change(element,value){assert.ok(element,'editable control exists');element.dom?.focus();element.props.onChange({target:{value},currentTarget:{value}});render();},
  key(element,key,extra={}){let prevented=false,stopped=false;const event={key,keyCode:0,defaultPrevented:false,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,repeat:false,nativeEvent:{isComposing:false,keyCode:0},preventDefault(){prevented=true;this.defaultPrevented=true;},stopPropagation(){stopped=true;},...extra};element.props.onKeyDown(event);render();return{prevented,stopped};},
  destroy(){for(const slot of slots)slot?.cleanup?.();},
 };
 return h;
}
const nav=(h,panel)=>h.find(n=>n.type==='button'&&n.props['aria-controls']==='tr-'+panel);
const editor=h=>h.byId('sa-result-body');
const composer=h=>h.byId('sa-question');

{
 const h=fixture();const field=composer(h).dom;field.value='123456';field.selectionStart=2;field.selectionEnd=5;field.selectionDirection='backward';field.scrollTop=32;field.scrollLeft=4;
 eq(h.out.textPosition(field),{start:2,end:5,direction:'backward',top:32,left:4},'position captures caret and internal scroll');
 h.out.restoreTextPosition(field,{start:20,end:100,direction:'forward',top:75,left:8});eq([field.selectionStart,field.selectionEnd,field.selectionDirection,field.scrollTop,field.scrollLeft],[6,6,'forward',75,8],'restore clamps selection to the current text');eq(h.out.textPosition(null),undefined);h.destroy();
}
{
 const h=fixture();h.change(composer(h),'Keep this unfinished request exactly.');const field=composer(h).dom;field.setSelectionRange(5,12,'backward');field.scrollTop=19;field.props.onSelect();
 const chatScroll=h.find(n=>n.props?.className==='tr-chat-scroll').dom;chatScroll.scrollTop=43;chatScroll.props.onScroll({currentTarget:chatScroll});h.click(nav(h,'methods'));
 eq(h.view,'methods');eq(h.document.activeElement.id,'method-entry','method entry receives focus');eq(composer(h).props.value,'Keep this unfinished request exactly.','opening a panel preserves input');
 const panel=h.byId('tr-methods').dom;panel.scrollTop=217;panel.props.onScroll();const event=h.key(h.byId('tr-methods'),'Escape');eq(event,{prevented:true,stopped:true});eq(h.view,'chat');eq(h.document.activeElement.id,'sa-question');
 eq([composer(h).dom.selectionStart,composer(h).dom.selectionEnd,composer(h).dom.selectionDirection,composer(h).dom.scrollTop],[5,12,'backward',19],'return restores text selection and inner scroll');eq(h.find(n=>n.props?.className==='tr-chat-scroll').dom.scrollTop,43,'chat reading position returns');
 h.click(nav(h,'methods'));eq(h.byId('tr-methods').dom.scrollTop,217,'method panel reading position is retained');h.click(h.byId('method-return'));eq(h.view,'chat');eq(h.calls,[]);eq(h.writes,[],'navigation never changes the selected method');
 const meta=JSON.parse(h.storage.get(h.scope+':student-chat:'+task+':position'));ok(!JSON.stringify(meta).includes('Keep this unfinished request'),'position metadata contains no request text');ok(!JSON.stringify(meta).includes('grant'),'position metadata contains no source grant');h.destroy();
}
{
 for(const extra of [{nativeEvent:{isComposing:true,keyCode:0}},{keyCode:229},{nativeEvent:{isComposing:false,keyCode:229}},{repeat:true},{ctrlKey:true}]){
  const h=fixture();const event=h.key(composer(h),'/',extra);eq(h.view,'chat','composition/modifier/repeat does not invoke method selection');ok(!event.prevented,'ordinary composing input is not consumed');h.destroy();
 }
 const h=fixture();eq(h.key(composer(h),'@'),{prevented:true,stopped:false});eq(h.view,'materials');eq(h.document.activeElement.id,'material-entry','material shortcut enters a reachable control');h.click(h.byId('material-return'));eq(h.view,'chat');h.key(composer(h),'/');eq(h.view,'methods');eq(h.document.activeElement.id,'method-entry');eq(h.writes,[]);h.destroy();
}
{
 const storage=new Map(),h=fixture({storage});h.click(nav(h,'results'));eq(h.view,'results');h.change(editor(h),'Manual text kept in the same task and same current artifact.');const field=editor(h).dom;field.setSelectionRange(7,24,'forward');field.scrollTop=65;field.props.onSelect();const scroller=h.find(n=>n.props?.className==='sa-result-content').dom;scroller.scrollTop=248;scroller.props.onScroll();h.click(nav(h,'methods'));
 eq(h.methods.returnLabel,'返回编辑','panel exit describes its original result destination');h.click(h.byId('method-return'));eq(h.view,'results');eq(editor(h).props.value,'Manual text kept in the same task and same current artifact.');eq(h.document.activeElement.id,'sa-result-body');eq([editor(h).dom.selectionStart,editor(h).dom.selectionEnd,editor(h).dom.scrollTop],[7,24,65]);eq(h.find(n=>n.props?.className==='sa-result-content').dom.scrollTop,248);eq(h.writes,[],'return never saves or reauthorizes automatically');h.destroy();
 const reopened=fixture({storage});eq(reopened.view,'results','returning to the task reopens its last result view');eq(editor(reopened).props.value,'Manual text kept in the same task and same current artifact.');eq(reopened.document.activeElement.id,'sa-result-body');eq([editor(reopened).dom.selectionStart,editor(reopened).dom.selectionEnd,editor(reopened).dom.scrollTop],[7,24,65],'returning task keeps caret metadata');reopened.destroy();
 const foreign=fixture({storage,scope:'owner-b:real'});eq(foreign.view,'chat');eq(composer(foreign).props.value,'');ok(!foreign.text.includes('Manual text kept'),'another owner never receives local draft or view metadata');foreign.destroy();
}
{
 const storage=new Map([[`owner-a:real:student-chat:${task}:view`,JSON.stringify({view:'results',key:artifact.key,at:Date.now()})],[`owner-a:real:student-chat:${task}:position`,JSON.stringify({positions:{results:{top:80,focus:'editor',artifact:artifact.key,editor:{start:3,end:8,direction:'none',top:20,left:0}}},at:Date.now()})]]);
 const h=fixture({storage,conversation:{messages:[],materials:[]},items:null});h.outside.focus();h.state.artifact.items=[artifact];h.render();eq(h.document.activeElement.id,'outside-user-input','late saved results do not steal focus from newer input');h.destroy();
}
{
 const h=fixture();const scroll=h.find(n=>n.props?.className==='tr-chat-scroll').dom;scroll.scrollTop=35;scroll.props.onScroll({currentTarget:scroll});h.state.conversation.data.messages=[message,{...message,id:'message-two'}];h.render();eq(scroll.scrollTop,35,'new replies do not pull a person away from reading earlier text');scroll.scrollTop=900;scroll.props.onScroll({currentTarget:scroll});scroll.scrollHeight=1250;h.state.conversation.data.messages.push({...message,id:'message-three'});h.render();eq(scroll.scrollTop,1250,'a person already at the latest reply stays with it');h.destroy();
}
{
 const cases=[
  [{messages:[],materials:[]},'写下要完成的工作，生成后可以在这里编辑、保存和导出。'],
  [{messages:[{...message,deliverables:[],answer:null,state:'queued'}],materials:[]},'还在处理，完成后成果会出现在这里。'],
  [{messages:[{...message,deliverables:[],answer:null,state:'failed'}],materials:[]},'这一轮尚未交付成果，任务记录仍保留。可以回到对话核对状态并继续。'],
  [{messages:[{...message,deliverables:[],answer:null,state:'ready'}],materials:[]},'本轮没有生成可编辑成果。'],
 ];
 for(const [conversation,expected]of cases){const h=fixture({conversation,items:[]});h.click(nav(h,'results'));ok(h.text.includes(expected),'empty/waiting/failed/no-artifact state is distinct');eq(h.writes,[],'state display never retries a model request');h.click(h.button('回到对话'));eq(h.view,'chat');h.destroy();}
 const h=fixture({items:[]});h.change(composer(h),'Keep request through read failure');h.state.conversation.error={code:'NETWORK',message:'temporary read'};h.render();h.click(nav(h,'results'));ok(h.text.includes('暂时无法读取成果，已有输入仍保留。'));h.click('重新载入');await flush();eq(h.writes,[]);eq(h.calls,[]);ok(h.reloads.includes(path)&&h.reloads.includes('artifacts'),'read recovery reloads both sources without POST');h.click('回到对话');eq(composer(h).props.value,'Keep request through read failure');eq(composer(h).props.maxLength,4000);h.destroy();
 const long=fixture();long.click(nav(long,'results'));long.change(editor(long),'长'.repeat(12000));eq(editor(long).props.value.length,12000);eq(editor(long).props.maxLength,12000);ok(long.text.includes('12000 字 / 12000 字'),'saved editor limit and count remain visible');for(const id of editor(long).props['aria-describedby'].split(' '))ok(long.byId(id),'editor description target exists: '+id);long.destroy();
}
{
 const h=fixture({file:'components/unified/u-task-materials.tsx',name:'TaskMaterialPicker'});h.click('从资料库选择');const choose=h.button('确认用途并采用 · '+source.title);h.click(choose);const purpose=h.find(n=>n.type==='input'&&n.props.maxLength===300);eq(h.document.activeElement,purpose.dom,'usage form starts at its purpose field');for(const id of purpose.props['aria-describedby'].split(' '))ok(h.byId(id),'purpose description target exists');
 const form=h.find(n=>n.type==='section'&&n.props['aria-label']==='本任务使用范围');const composing=h.key(form,'Escape',{nativeEvent:{isComposing:true}});ok(!composing.prevented);ok(h.find(n=>n.type==='section'&&n.props['aria-label']==='本任务使用范围'),'IME Escape retains scope form');
 const cancelled=h.key(form,'Escape');eq(cancelled,{prevented:true,stopped:true});eq(h.document.activeElement,choose.dom,'scope cancellation returns to its source row');eq(h.selections,[],'Escape cancels without authorizing the material');h.click(h.button('确认用途并采用 · '+source.title));h.click('取消');eq(h.document.activeElement,h.button('确认用途并采用 · '+source.title).dom);eq(h.selections,[]);h.destroy();
}
{
 const h=fixture({file:'components/unified/u-task-methods.tsx',name:'TaskMethods'});h.state.methods.data=null;h.state.methods.loading=true;h.render();const heading=h.find(n=>n.type==='h2').dom;heading.focus();h.state.methods.data={version:4,selected:null,options:[method]};h.state.methods.loading=false;h.render();eq(h.document.activeElement,h.find(n=>n.type==='select').dom,'a loaded method chooser follows its focused loading heading');h.state.methods.data=null;h.render();h.outside.focus();h.state.methods.data={version:4,selected:null,options:[method]};h.render();eq(h.document.activeElement,h.outside,'loading methods never steal focus after the person moved elsewhere');
 let resolve;h.state.writeHandler=()=>new Promise(r=>{resolve=r;});h.click('确认采用此方法');h.outside.focus();resolve({version:5});await flush();h.render();eq(h.document.activeElement,h.outside,'method acknowledgement preserves newer focus');eq(h.writes.length,1);eq(h.writes[0].body.method,{kind:method.kind,id:method.id,revision:method.revision});
 const detachedInitiator=h.button('确认采用此方法').dom;h.click('确认采用此方法');detachedInitiator.isConnected=false;h.outside.focus();resolve({version:6});await flush();h.render();eq(h.document.activeElement,h.outside,'a detached original confirmation cannot take focus back from another connected input');eq(h.writes.length,2,'detached initiator case only confirms its one explicit method write');h.destroy();
}
{
 const h=fixture();h.change(composer(h),'Caret in current view');composer(h).dom.setSelectionRange(6,10,'backward');h.click(nav(h,'conversation'));eq(h.view,'chat');eq(h.document.activeElement.id,'sa-question','clicking the already-active chat view still restores a reachable composer');eq([composer(h).dom.selectionStart,composer(h).dom.selectionEnd],[6,10]);h.destroy();
}
{
 const pending={key:'original-unconfirmed-operation',at:Date.now(),body:{text:'Do not repeat this original request.',profileVersion:0}};
 const storage=new Map([[`owner-a:real:student-chat:${task}:pending`,JSON.stringify(pending)]]),h=fixture({storage});
 ok(composer(h).dom.disabled,'unconfirmed request keeps its original input frozen');h.click(nav(h,'methods'));h.click(h.byId('method-return'));eq(h.view,'chat');eq(h.document.activeElement.props.type,'submit','returning with a frozen input focuses its enabled recovery action');eq(h.document.activeElement.props['aria-label'],'确认上次发送结果');eq(h.calls,[],'panel return does not submit the pending operation');eq(JSON.parse(storage.get(`owner-a:real:student-chat:${task}:pending`)),pending);h.destroy();
}
{
 const storage=new Map(),h=fixture({storage});h.click(nav(h,'results'));h.change(editor(h),'Keep this work while reading the method.');editor(h).dom.setSelectionRange(5,18,'backward');editor(h).dom.scrollTop=42;editor(h).dom.props.onSelect();h.click(nav(h,'methods'));eq(h.view,'methods');h.destroy();
 const returning=fixture({storage});eq(returning.view,'methods','reopened task retains the auxiliary panel');eq(returning.methods.returnLabel,'返回编辑','reopened auxiliary panel remembers its original result destination');returning.click(returning.byId('method-return'));eq(returning.view,'results');eq(editor(returning).props.value,'Keep this work while reading the method.');eq(returning.document.activeElement.id,'sa-result-body');eq([editor(returning).dom.selectionStart,editor(returning).dom.selectionEnd,editor(returning).dom.selectionDirection,editor(returning).dom.scrollTop],[5,18,'backward',42],'reopened panel returns to the same draft selection and scroll');eq(returning.writes,[]);eq(returning.calls,[]);returning.destroy();
}
{
 const h=fixture();h.state.narrow=true;h.click(nav(h,'results'));h.change(editor(h),'A narrow-screen draft');h.click('回到对话');h.change(composer(h),'A composer draft separate from the result');h.click(nav(h,'results'));
 ok(composer(h).dom.hidden,'fixture represents the CSS-hidden conversation on a narrow result view');eq(h.document.activeElement.id,'sa-result-body','opening results never focuses the CSS-hidden composer');h.click(nav(h,'methods'));h.click(h.byId('method-return'));eq(h.document.activeElement.id,'sa-result-body','panel return keeps focus on the visible result');eq(editor(h).props.value,'A narrow-screen draft');h.destroy();
}
{
 const h=fixture();h.state.storageFailure=true;h.change(composer(h),'Input retained only in current memory');eq(composer(h).props.value,'Input retained only in current memory');ok(!h.storage.has(`owner-a:real:student-chat:${task}`),'failed storage does not claim persisted input');ok(h.guards.length>0);eq(h.guards.at(-1)(),false,'unsaved composer input can block navigation after storage failed');
 let prevented=false;const event={preventDefault(){prevented=true;},returnValue:undefined};h.listeners.get('beforeunload')(event);ok(prevented,'browser close receives an unsaved-input guard');eq(h.writes,[]);h.destroy();
}
{
 const h=fixture();h.click(nav(h,'results'));h.change(editor(h),'Manual client change');h.state.artifact.items=[{...artifact,version:2,body:'Other client change'}];h.render();ok(h.text.includes('成果已在其他页面更新'));
 h.click('比较并合并两边修改');await flush();h.render();ok(editor(h).props.value.includes('Manual client change'));ok(editor(h).props.value.includes('Other client change'));ok(editor(h).props.value.includes('<<<<<<< LOCAL'));eq(h.button('保存到账户').props.disabled,true,'unresolved overlap cannot save');
 h.change(editor(h),'Both client edits reviewed and resolved');h.click('保存到账户');await flush();eq(h.writes.at(-1).body.baseVersion,2);eq(h.writes.at(-1).body.body,'Both client edits reviewed and resolved');eq(h.writes.length,1,'explicit resolution saves once against latest CAS');h.destroy();
}
console.log(JSON.stringify({checks,actualReactHandlers:true,disposableDOM:true,realModelCalls:0,networkRequests:0,productionWrites:0,physicalDeviceOrAssistiveTechnologyAcceptance:false}));
