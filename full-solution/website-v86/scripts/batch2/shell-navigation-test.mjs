import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import * as icons from 'lucide-react';
import {captureWorkspacePosition,restoreWorkspacePosition} from '../../components/products/workspace-view-position.ts';
import {mount as mountShell} from '../m41/task-navigation-test.mjs';
import {mount as mountActions} from '../m41/task-management-ui-test.mjs';

let checks=0;
const eq=(a,b,why)=>{assert.deepEqual(a,b,why);checks++;};
const ok=(a,why)=>{assert.ok(a,why);checks++;};
const empty=()=>{};
const nodes=v=>Array.isArray(v)?v.flatMap(nodes):v&&typeof v==='object'?[v,...nodes(v.props?.children)]:[];
class Observer{
 static observers=new Set();
 constructor(fn){this.fn=fn;Observer.observers.add(this);}
 observe(){this.active=true;}
 disconnect(){this.active=false;Observer.observers.delete(this);}
 static notify(){for(const item of [...Observer.observers])if(item.active)item.fn();}
}
const originalObserver=globalThis.MutationObserver;
globalThis.MutationObserver=Observer;
class Field{
 constructor(doc,id,{tagName='TEXTAREA',value='原有手工编辑稿',parent=null}={}){Object.assign(this,{ownerDocument:doc,id,tagName,value,parent,selectionStart:2,selectionEnd:6,selectionDirection:'backward',scrollTop:40,scrollLeft:3,visible:true,disabled:false,isConnected:true});}
 focus(){this.ownerDocument.activeElement=this;this.focusCount=(this.focusCount??0)+1;}
 getClientRects(){return this.visible?[{}]:[];}
 closest(){return this.hidden?{}:null;}
 setSelectionRange(start,end,direction){Object.assign(this,{selectionStart:start,selectionEnd:end,selectionDirection:direction});}
}
class Main extends Field{
 constructor(doc){super(doc,'pj-main',{tagName:'MAIN'});this.children=[];this.scrollTop=350;this.scrollLeft=7;this.scrollHeight=1200;this.clientHeight=400;this.scrolls=[];}
 contains(field){return field===this||this.children.includes(field);}
 scrollTo(value){this.scrolls.push(value);this.scrollTop=Math.max(0,Math.min(value.top,this.scrollHeight-this.clientHeight));this.scrollLeft=value.left;}
}
function fixture(){
 const doc=Object.assign(new EventTarget(),{activeElement:null}),main=new Main(doc),field=new Field(doc,'sa-result-body'),foreign=new Field(doc,'foreign');
 const registry=new Map([[field.id,field],[foreign.id,foreign]]);doc.getElementById=id=>registry.get(id)??null;main.children=[field];doc.activeElement=field;
 return{doc,main,field,registry,foreign};
}
try{
 const x=fixture(),snapshot=captureWorkspacePosition(x.main);
 eq(snapshot,{top:350,left:7,focusId:'sa-result-body',selection:{start:2,end:6,direction:'backward',top:40,left:3}},'capture only view coordinates and field selection');
 ok(!JSON.stringify(snapshot).includes(x.field.value),'no draft body is copied into the navigation snapshot');
 Object.assign(x.main,{scrollTop:0,scrollLeft:0});Object.assign(x.field,{selectionStart:0,selectionEnd:0,scrollTop:0,scrollLeft:0});x.doc.activeElement=null;
 const stop=restoreWorkspacePosition(x.main,snapshot);
 eq([x.main.scrollTop,x.main.scrollLeft,x.doc.activeElement===x.field,x.field.selectionStart,x.field.selectionEnd,x.field.selectionDirection,x.field.scrollTop,x.field.scrollLeft],[350,7,true,2,6,'backward',40,3],'restore existing editor and exact selection');stop();
 x.doc.activeElement=x.foreign;eq(captureWorkspacePosition(x.main).focusId,null,'an element outside the task is never restored as task focus');
 eq(captureWorkspacePosition(null),null);restoreWorkspacePosition(null,snapshot)();

 const later=fixture(),saved=captureWorkspacePosition(later.main);later.registry.delete(later.field.id);later.main.children=[];later.main.scrollHeight=400;
 const pending=restoreWorkspacePosition(later.main,saved);
 eq(later.doc.activeElement,later.main,'loading task starts at its actual main, not an absent editor');
 eq(later.main.scrollTop,0,'the loading placeholder cannot scroll to the saved offset yet');
 later.main.children=[later.field];later.registry.set(later.field.id,later.field);later.main.scrollHeight=1200;Observer.notify();
 eq([later.main.scrollTop,later.doc.activeElement===later.field,later.field.selectionStart],[350,true,2],'the real editor appearing later completes restoration');pending();
 const content=fixture(),contentSaved=captureWorkspacePosition(content.main);content.main.scrollHeight=400;content.doc.activeElement=null;
 const stopContent=restoreWorkspacePosition(content.main,contentSaved);eq(content.main.scrollTop,0,'an editor can arrive before the surrounding history makes the main scrollable');
 content.main.scrollHeight=1200;Observer.notify();eq(content.main.scrollTop,350,'later history layout restores the outer offset even when the editor was already present');stopContent();

 for(const action of ['keydown','pointerdown','wheel']){
  const interrupted=fixture(),state=captureWorkspacePosition(interrupted.main);interrupted.registry.delete(interrupted.field.id);interrupted.main.children=[];
  const cancel=restoreWorkspacePosition(interrupted.main,state);interrupted.foreign.focus();interrupted.doc.dispatchEvent(new Event(action));
  interrupted.registry.set(interrupted.field.id,interrupted.field);interrupted.main.children=[interrupted.field];Observer.notify();
  eq(interrupted.doc.activeElement,interrupted.foreign,'new '+action+' interaction cancels delayed focus restoration');cancel();
 }
 const hidden=fixture(),hiddenSnapshot=captureWorkspacePosition(hidden.main);hidden.field.hidden=true;
 hidden.doc.activeElement=null;
 const stopHidden=restoreWorkspacePosition(hidden.main,hiddenSnapshot);eq(hidden.doc.activeElement,hidden.main,'a hidden or inert editor is not focused');hidden.field.hidden=false;Observer.notify();eq(hidden.doc.activeElement,hidden.field);stopHidden();
 const clamped=fixture(),longSelection={...captureWorkspacePosition(clamped.main),selection:{start:100,end:200,direction:'forward',top:10,left:0}};
 clamped.doc.activeElement=null;
 restoreWorkspacePosition(clamped.main,longSelection)();eq([clamped.field.selectionStart,clamped.field.selectionEnd],[clamped.field.value.length,clamped.field.value.length],'a shorter current field cannot receive an invalid selection');
 eq(Observer.observers.size,0,'all restoration observers stop after success or cancellation');
 const child=fixture(),childSaved=captureWorkspacePosition(child.main);child.field.selectionStart=1;child.field.selectionEnd=3;restoreWorkspacePosition(child.main,childSaved)();
 eq([child.doc.activeElement===child.field,child.field.selectionStart,child.field.selectionEnd],[true,1,3],'the shell does not replace a child-restored input focus or selection');
 const asynchronousChild=fixture(),asynchronousSaved=captureWorkspacePosition(asynchronousChild.main);asynchronousChild.main.children=[];asynchronousChild.registry.delete(asynchronousChild.field.id);asynchronousChild.doc.activeElement=null;
 const cancelChild=restoreWorkspacePosition(asynchronousChild.main,asynchronousSaved);asynchronousChild.main.children=[asynchronousChild.field];asynchronousChild.registry.set(asynchronousChild.field.id,asynchronousChild.field);asynchronousChild.field.focus();asynchronousChild.field.selectionStart=1;asynchronousChild.field.selectionEnd=1;Observer.notify();
 eq([asynchronousChild.doc.activeElement===asynchronousChild.field,asynchronousChild.field.selectionStart],[true,1],'later child restoration also wins over the pending shell snapshot');cancelChild();
 const disposed=fixture(),disposedSaved=captureWorkspacePosition(disposed.main);disposed.main.children=[];disposed.registry.delete(disposed.field.id);disposed.doc.activeElement=null;
 const cancelDisposed=restoreWorkspacePosition(disposed.main,disposedSaved);cancelDisposed();disposed.main.children=[disposed.field];disposed.registry.set(disposed.field.id,disposed.field);Observer.notify();eq(disposed.doc.activeElement,disposed.main,'leaving the route cancels its deferred focus work');

 // Run the production shell callback with a fake DOM attached to its actual main ref.
 let view,editor;
 const shell=await mountShell('#/task/same-id',{
  mainFactory(doc){const main=new Main(doc);editor=new Field(doc,'sa-result-body');doc.getElementById=id=>main.children.find(field=>field.id===id)??null;return main;},
  onView(route,doc,main){if(view===route)return;view=route;main.children=route.startsWith('#/task/')?[editor]:[];doc.activeElement=main;main.scrollTop=0;},
 });
 try{
  shell.main.scrollTop=440;editor.selectionStart=1;editor.selectionEnd=4;editor.scrollTop=63;editor.focus();
  eq(shell.go('#/library/methods'),true);eq(shell.frame().returnRoute,'#/task/same-id');
  eq(shell.main.scrollTop,0,'new global tools page starts at its own top');
  for(const page of ['#/settings/account','#/settings/reminders','#/settings/experience','#/settings/operations','#/settings/demo','#/settings']){
   shell.go(page);eq(shell.frame().returnRoute,'#/task/same-id','known settings keep the exact original task: '+page);
  }
  shell.go(shell.frame().returnRoute);
  eq([shell.main.scrollTop,shell.document.activeElement===editor,editor.selectionStart,editor.selectionEnd,editor.scrollTop],[440,true,1,4,63],'global tools return restores the same task editor position');
  shell.go('#/act/same-id');eq(shell.main.scrollTop,0,'the same ID of another route kind does not borrow the task position');
  shell.go('#/task/same-id');eq(shell.main.scrollTop,440);
  shell.setSpace('demo');eq(shell.main.scrollTop,0,'sample space does not restore the real-space task coordinates');
  shell.setSpace('real');eq(shell.main.scrollTop,440,'real-space restoration remains in its own namespace');
  shell.go('#/library/methods');shell.deleted({id:'same-id',custom:true});eq(shell.frame().returnRoute,null);
  shell.go('#/task/same-id');eq(shell.main.scrollTop,0,'a confirmed deletion invalidates its cached task coordinates as well as the return link');
 }finally{shell.dispose();}
 const draft=await mountShell('#/task/older-task');
 try{
  draft.go('#/library/methods');eq(draft.frame().returnRoute,'#/task/older-task');draft.go('#/');draft.go('#/settings/usage');
  eq(draft.frame().returnRoute,'#/','starting from a new draft replaces an older task origin');
  draft.go('#/library/methods');draft.go('#/settings/data');eq(draft.frame().returnRoute,'#/','draft return survives global methods/materials/settings navigation');
  draft.go(draft.frame().returnRoute);eq(draft.location.hash,'#/');eq(draft.frame().returnRoute,null,'returning home clears the temporary draft origin');
 }finally{draft.dispose();}

 // The production task menu stays inside an open navigation modal. Actual menu measurements
 // determine its final position; scrolling its own bounded contents is not a dismissal.
 const task={id:'menu-test',custom:true,title:'测试任务',referenceTitle:null};
 const actions=mountActions('WorkspaceTaskActions',{task},{},{height:400,menuHeight:350});
 try{
  const trigger=actions.button('管理任务《测试任务》'),buttonNode=actions.nodeFor(trigger),modal=actions.document.body;buttonNode.modal=modal;
  trigger.props.onClick({preventDefault:empty,stopPropagation:empty});actions.render();actions.render();
  eq(actions.find(n=>n.type==='portal').props.target,modal,'row menu remains within its active modal container');
  eq(actions.find(n=>n.props?.role==='menu').props.style.top,42,'actual menu height is clamped to the short viewport');
  let menu=actions.find(n=>n.props?.role==='menu');const menuNode=actions.nodeFor(menu),scroll=new Event('scroll');Object.defineProperty(scroll,'target',{value:menuNode});actions.window.dispatchEvent(scroll);actions.render();
  ok(actions.find(n=>n.props?.role==='menu'),'scrolling inside the menu keeps its actions reachable');
  let propagationStopped=false;menu=actions.find(n=>n.props?.role==='menu');menu.props.onKeyDown({key:'Escape',preventDefault:empty,stopPropagation(){propagationStopped=true;}});actions.render();
  ok(propagationStopped&&!actions.find(n=>n.props?.role==='menu'),'menu Escape closes only the menu instead of the parent drawer');
  actions.button('管理任务《测试任务》').props.onClick({preventDefault:empty,stopPropagation:empty});actions.render();const outsideScroll=new Event('scroll');Object.defineProperty(outsideScroll,'target',{value:actions.document.body});actions.window.dispatchEvent(outsideScroll);actions.render();
  ok(!actions.find(n=>n.props?.role==='menu'),'scrolling the underlying page dismisses the anchored menu');
 }finally{actions.destroy();}

 // Exercise the real drawer handlers separately from child product views.
 const source=readFileSync(new URL('../../components/products/workspace-sidebar.tsx',import.meta.url),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const state=[],effects=[],doc=Object.assign(new EventTarget(),{visibilityState:'visible',activeElement:null}),window=Object.assign(new EventTarget(),{matchMedia:()=>({matches:true,addEventListener:empty,removeEventListener:empty})});
 let slot=0,tree,drawer=false;
 const hooks={useState(init){const i=slot++;if(!(i in state))state[i]=typeof init==='function'?init():init;return[state[i],v=>state[i]=typeof v==='function'?v(state[i]):v];},useRef(init){const i=slot++;return state[i]??={current:init};},useCallback:fn=>fn,useSyncExternalStore:(_sub,get)=>get(),useEffect(fn,deps){const i=slot++,old=state[i];if(!old||deps.some((v,j)=>!Object.is(v,old.deps[j]))){state[i]={deps,cleanup:old?.cleanup};effects.push(()=>{old?.cleanup?.();state[i].cleanup=fn();});}}};
 const i18n={t:s=>s,locale:()=> 'zh-CN',fmtDate:s=>s};
 const deps={react:hooks,'react/jsx-runtime':jsx,'lucide-react':icons,'../../lib/product-brand':{PRODUCT_NAME:'Plan & Progress',PRODUCT_MARK:'P'},'../poju/poju-i18n':i18n,'../unified/u-api':{localDraftScope:()=> 'owner:real',useU:()=>({data:{tasks:[]},loading:false,error:null,reload:empty})},'./workspace-language':{WorkspaceLanguage:()=>null},'./workspace-task-actions':{WorkspaceTaskActions:()=>null,WorkspaceTaskManager:()=>null,workspaceTaskHref:()=>'',workspaceTaskTitle:()=>''}};
 const out={};vm.runInNewContext('(function(require,exports){'+compiled+'})',{window,document:doc,localStorage:{getItem:()=>null,setItem:empty},Date,Intl,setTimeout,clearTimeout})(key=>deps[key],out);
 const props={hash:'#/task/drawer-task',links:[],sectionTitle:'当前任务',main:{current:null},drawer:false,setDrawer:v=>{drawer=v;props.drawer=v;},account:false,setAccount:empty,accountMenu:{current:null},accountLinks:null,returnRoute:null,children:null};
 function render(){slot=0;tree=out.WorkspaceFrame(props);for(const effect of effects.splice(0))effect();return tree;}
 const find=f=>nodes(tree).find(f);render();render();
 const trigger=find(n=>n.type==='button'&&n.props['aria-label']==='打开导航'),closer=find(n=>n.type==='button'&&n.props['aria-label']==='关闭导航'),aside=find(n=>n.props?.id==='pw-sidebar');
 const openNode={focus(){doc.activeElement=this;}},closeNode={focus(){doc.activeElement=this;}},first={getClientRects:()=>[{}],focus(){doc.activeElement=this;}},last={getClientRects:()=>[{}],focus(){doc.activeElement=this;}},hiddenControl={getClientRects:()=>[],focus(){throw Error('hidden control must not receive focus');}};
 trigger.props.ref.current=openNode;closer.props.ref.current=closeNode;aside.props.ref.current={querySelectorAll:()=>[first,hiddenControl,last]};
 trigger.props.onClick();render();eq([drawer,find(n=>n.props?.id==='pw-sidebar').props.role,doc.activeElement===closeNode],[true,'dialog',true],'opening the mobile drawer focuses its close control');
 let wrapped=false;doc.activeElement=last;find(n=>n.props?.id==='pw-sidebar').props.onKeyDown({key:'Tab',preventDefault(){wrapped=true;}});eq([wrapped,doc.activeElement===first],[true,true],'forward Tab wraps to the first visible control');
 doc.activeElement=first;find(n=>n.props?.id==='pw-sidebar').props.onKeyDown({key:'Tab',shiftKey:true,preventDefault:empty});eq(doc.activeElement,last,'reverse Tab wraps to the last visible control');
 find(n=>n.props?.className==='pw-scrim').props.onClick();render();eq([drawer,doc.activeElement===openNode],[false,true],'clicking the backdrop closes the drawer and restores the opener');
 find(n=>n.type==='button'&&n.props['aria-label']==='打开导航').props.onClick();render();const nativeDialog={};doc.activeElement=nativeDialog;window.dispatchEvent(new Event('poju:task-action'));render();
 eq([drawer,find(n=>n.props?.className==='pw-stage').props.inert,doc.activeElement===nativeDialog],[false,false,true],'choosing a task action ends the drawer modal without stealing native-dialog focus');
 for(const entry of state)entry?.cleanup?.();
 const css=readFileSync(new URL('../../components/products/workspace-task-actions.css',import.meta.url),'utf8');
 ok(css.includes('max-height:calc(100dvh - 16px)')&&css.includes('overflow-y:auto'),'task menu has bounded scrollable short-screen contents');
 console.log(JSON.stringify({checks,actualShellAndDrawerHandlers:true,viewPositionRecovery:true,realModelCalls:0,productionWrites:0,physicalPhoneTest:false}));
}finally{globalThis.MutationObserver=originalObserver;for(const item of [...Observer.observers])item.disconnect();}
