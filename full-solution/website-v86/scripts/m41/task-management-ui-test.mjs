import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import * as icons from 'lucide-react';

const source=readFileSync(new URL('../../components/products/workspace-task-actions.tsx',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const nodes=v=>Array.isArray(v)?v.flatMap(nodes):v&&typeof v==='object'?[v,...nodes(v.props?.children)]:[];
const text=v=>Array.isArray(v)?v.map(text).join(''):v&&typeof v==='object'?text(v.props?.children):String(v??'');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a&&typeof a==='object'?JSON.parse(JSON.stringify(a)):a,b,m);checks++;};const ok=(v,m)=>{assert.ok(v,m);checks++;};
class CustomEvent extends Event{constructor(type,init={}){super(type);this.detail=init.detail;}}

export function mount(name,props={},dependencies={},options={}){
 const slots=[],pending=[],dom=new Map(),document=new EventTarget();let slot=0,tree;
 class Node extends EventTarget{
  open=false;isConnected=true;
  constructor(element){super();this.element=element;}
  focus(){document.activeElement=this;}
  select(){this.selected=true;}
  showModal(){this.open=true;}
  close(){this.open=false;}
  getBoundingClientRect(){const height=this.element?.props?.role==='menu'?(options.menuHeight??40):40;return{left:20,top:30,right:240,bottom:30+height,height,width:220};}
  contains(node){return node===this||nodes(this.element?.props?.children).some(v=>dom.get(v)===node);}
  closest(){return this.modal??null;}
  querySelectorAll(selector){return nodes(this.element?.props?.children).filter(v=>v.type==='button').map(v=>dom.get(v));}
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 }
 Object.assign(document,{body:new Node(),activeElement:new Node(),visibilityState:'visible'});
 const window=Object.assign(new EventTarget(),{innerHeight:options.height??800,innerWidth:options.width??1200,location:{hash:'#/task/other'}});
 const hooks={
  useState(init){const i=slot++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},
  useRef(initial){const i=slot++;return slots[i]??={current:initial};},
  useId(){const i=slot++;return'test-menu-'+i;},
  useEffect(fn,deps){const i=slot++,last=slots[i];if(!last||deps?.some((v,j)=>!Object.is(v,last.deps[j]))){slots[i]={deps,cleanup:last?.cleanup};pending.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}},
 };
 const modules={react:hooks,'react-dom':{createPortal:(children,target)=>jsx.jsx('portal',{children,target})},'react/jsx-runtime':jsx,'lucide-react':icons,
  '../poju/poju-i18n':{t:(s,p={})=>s.replace(/\{(\w+)\}/g,(_,key)=>p[key]??'')},
  '../unified/u-api':{localDraftScope:(kind,id)=>'poju:'+kind+':owner:real:'+id,u:async()=>{throw Error('unexpected GET');}},
  '../unified/u-shelf-write':{useShelfWrite:()=>({})},'../unified/u-navigation-guard':{canNavigateWithinWorkspace:()=>true},
  '../unified/u-kit':{ErrorBox:()=>null},...dependencies};
 const out={};vm.runInNewContext('(function(require,exports){'+compiled+'})',{window,document,Node,CustomEvent,Event,Date,JSON,console})(key=>key.endsWith('.css')?{}:modules[key],out);
 function render(){slot=0;tree=out[name](props);for(const n of nodes(tree)){const el=dom.get(n)??new Node(n);dom.set(n,el);if(n.props?.ref)n.props.ref.current=el;}for(const effect of pending.splice(0))effect();return tree;}
 render();render();
 return{window,document,exports:out,render,nodeFor:element=>dom.get(element),all:f=>nodes(tree).filter(f),find:f=>nodes(tree).find(f),button:s=>nodes(tree).find(n=>n.type==='button'&&(n.props['aria-label']===s||text(n)===s)),text:()=>text(tree),destroy(){for(const slot of slots)slot?.cleanup?.();}};
}
const task={id:'school',custom:false,title:'Source task title',referenceTitle:'北海道大学',displayTitle:'我自己起的任务名',managementVersion:3,pinned:false,archived:false};
const menu=mount('WorkspaceTaskActions',{task});
eq(menu.exports.workspaceTaskTitle(task),'我自己起的任务名','renamed label takes priority over school title');
eq(menu.exports.workspaceTaskHref(task),'#/japan/plan/school','renaming retains Japan route type');
eq(menu.exports.workspaceTaskHref({...task,custom:true}),'#/task/school','custom task route uses its original id');
const trigger=menu.button('管理任务《我自己起的任务名》');ok(trigger,'every task has a named menu button');
trigger.props.onClick({preventDefault(){},stopPropagation(){}});menu.render();
eq(menu.find(n=>n.props?.role==='menu').props.style,{top:75,left:32},'menu position stays inside viewport');
eq(menu.all(n=>n.props?.role==='menuitem').map(text),['重命名任务','置顶任务','归档任务','删除任务']);
let selection;menu.window.addEventListener('poju:task-action',event=>selection=event.detail);
menu.button('重命名任务').props.onClick();menu.render();eq(selection.action,'rename');eq(selection.task.id,'school');ok(!menu.find(n=>n.props?.role==='menu'),'picking action closes menu');
trigger.props.onClick({preventDefault(){},stopPropagation(){}});menu.render();
let stopped=false;menu.find(n=>n.props?.role==='menu').props.onKeyDown({key:'Escape',preventDefault(){},stopPropagation(){stopped=true;}});menu.render();ok(stopped&&!menu.find(n=>n.props?.role==='menu'),'Escape dismisses only the task menu');menu.destroy();

const writes=[],gets=[],events=[];let strategy='success',guardAllowed=true,guardCalls=0;
const write={busy:false,uncertain:false,error:null,pendingRequest:null,async run(request){
 writes.push(request);if(strategy==='conflict'){write.error=Object.assign(new Error('newer version'),{code:'VERSION_CONFLICT'});return;}
 if(strategy==='unknown'){write.pendingRequest={...request,key:'original-operation',at:100};write.uncertain=true;write.error=Object.assign(new Error('offline'),{code:'NETWORK'});return;}
 const chosen=request??write.pendingRequest;write.error=null;write.uncertain=false;write.pendingRequest=null;
 return{id:'school',custom:false,version:chosen.body.version+1,action:chosen.body.action,displayTitle:chosen.body.title??task.displayTitle,pinned:chosen.body.action==='pin',archived:chosen.body.action==='archive',deleted:chosen.body.action==='delete'};
}};
const dependencies={
 '../unified/u-shelf-write':{useShelfWrite:()=>write},
 '../unified/u-navigation-guard':{canNavigateWithinWorkspace:()=>{guardCalls++;return guardAllowed;}},
 '../unified/u-api':{localDraftScope:(kind,id)=>'poju:'+kind+':owner:real:'+id,u:async(method,path)=>{gets.push({method,path});return{...task,managementVersion:9};}},
};
const manager=mount('WorkspaceTaskManager',{},dependencies);
manager.window.addEventListener('poju:task-history-changed',event=>events.push(event.detail));
const choose=(action,chosen=task)=>{manager.window.dispatchEvent(new CustomEvent('poju:task-action',{detail:{task:chosen,action,title:manager.exports.workspaceTaskTitle(chosen)}}));manager.render();};
const form=()=>manager.find(n=>n.type==='form');const input=()=>manager.find(n=>n.type==='input');
const submit=async()=>{form().props.onSubmit({preventDefault(){}});await tick();manager.render();};
choose('rename');eq(writes.length,0,'opening rename never mutates');eq(input().props.value,task.displayTitle);
input().props.onChange({target:{value:'  新任务名称  '}});manager.render();await submit();
eq(writes[0].path,'/workspace/tasks/plan/school/manage');eq(writes[0].body,{version:3,action:'rename',title:'新任务名称'},'rename uses original kind/id, trimmed label and management version');
eq(events.at(-1).task.displayTitle,'新任务名称');ok(!manager.find(n=>n.type==='dialog'),'acknowledged rename closes dialog');

choose('pin');await tick();manager.render();eq(writes.at(-1).body.action,'pin','pin is a direct menu action without extra confirmation');
choose('archive');await tick();manager.render();eq(writes.at(-1).body.action,'archive','archive is a direct reversible action');
choose('unarchive',{...task,archived:true});await tick();manager.render();eq(writes.at(-1).body.action,'unarchive');
choose('delete');const beforeDelete=writes.length;ok(manager.text().includes('共享资料和专业技能不会被删除。'),'delete explains scope');
manager.button('取消').props.onClick();manager.render();eq(writes.length,beforeDelete,'cancelled deletion never mutates');
manager.window.location.hash='#/japan/plan/school';guardAllowed=false;choose('delete');await submit();eq(writes.length,beforeDelete,'dirty active task can block deletion');eq(guardCalls,1);
guardAllowed=true;let deletedEvent=null;manager.window.addEventListener('poju:task-deleted',e=>deletedEvent=e.detail);await submit();eq(deletedEvent,{id:'school',custom:false},'acknowledged deletion asks shell to leave only this task');

strategy='conflict';choose('rename');input().props.onChange({target:{value:'必须保留的改名草稿'}});manager.render();await submit();
eq(input().props.value,'必须保留的改名草稿','version conflict retains entered title');
manager.button('重新载入任务').props.onClick();await tick();manager.render();eq(gets.at(-1),{method:'GET',path:'/workspace/tasks/plan/school'});
eq(input().props.value,'必须保留的改名草稿','refreshing flat detail preserves rename draft');strategy='success';await submit();eq(writes.at(-1).body.version,9,'retry after reload uses fresh version');

strategy='unknown';choose('rename');input().props.onChange({target:{value:'等待确认的名称'}});manager.render();await submit();
eq(input().props.disabled,true,'unknown result freezes the original payload');ok(manager.button('确认上次操作'),'unknown operation has a visible recovery action');
manager.button('稍后处理').props.onClick();manager.render();ok(!manager.find(n=>n.type==='dialog')&&manager.button('继续处理'),'postponing leaves a persistent recovery entry');
const recovered=mount('WorkspaceTaskManager',{},dependencies);eq(recovered.find(n=>n.type==='input').props.value,'等待确认的名称','reload restores original title and operation');recovered.destroy();
manager.button('继续处理').props.onClick();manager.render();strategy='success';manager.button('确认上次操作').props.onClick();await tick();manager.render();
eq(writes.at(-1),undefined,'recovery reuses the frozen original request rather than constructing a new payload');eq(write.uncertain,false);ok(!manager.find(n=>n.type==='dialog'));manager.destroy();
console.log(JSON.stringify({checks,realReactHandlers:true,realModelCalls:0,unknownResultRecovery:true,renameConflictRecovery:true}));
