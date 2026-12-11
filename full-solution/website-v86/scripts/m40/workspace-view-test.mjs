import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import * as icons from 'lucide-react';
import '../b34/ts-hooks.mjs';
const delivery = await import('../../lib/unified/workspace-delivery.ts');
const agent = await import('../../lib/unified/student-agent.ts');
const brand = await import('../../lib/product-brand.ts');

const code = file => readFileSync(new URL('../../'+file, import.meta.url),'utf8');
const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value&&typeof value==='object' ? [value,...nodes(value.props?.children)] : [];
const label = value => Array.isArray(value) ? value.map(label).join('') : value&&typeof value==='object' ? label(value.props?.children) : String(value??'');
const empty = () => null;
const noUse = () => { throw new Error('unexpected network write'); };
const tick = () => new Promise(resolve=>setImmediate(resolve));
let checks=0;
function eq(actual,expected,why) { assert.deepEqual(actual,expected,why);checks++; }
function ok(actual,why) { assert.ok(actual,why);checks++; }

// Invoke production React callbacks while supplying explicit storage, media and API fixtures.
function mount(file, exportName, props, dependencies = {}, {small=false,values=new Map()}={}) {
  const state=[], pending=[];
  let slot=0,tree;
  const events={addEventListener(){},removeEventListener(){}};
  const media={...events,matches:small};
  const window=Object.assign(new EventTarget(),{matchMedia:()=>media});
  const document={...events,visibilityState:'visible',getElementById:()=>null};
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const hooks={
    useState(init){const i=slot++;if(!(i in state))state[i]=typeof init==='function'?init():init;return[state[i],next=>{state[i]=typeof next==='function'?next(state[i]):next;}];},
    useRef(init){const i=slot++;return state[i]??={current:init};},
    useEffect(fn,deps){const i=slot++,old=state[i];if(!old||deps?.some((v,j)=>!Object.is(v,old.deps[j]))){state[i]={deps,cleanup:old?.cleanup};pending.push(()=>{state[i].cleanup?.();state[i].cleanup=fn();});}},
    useCallback(fn){return fn;},useSyncExternalStore(sub,get){return get();},
  };
  const i18n={t:(s,params={})=>s.replace(/\{(\w+)\}/g,(_,n)=>String(params[n]??'')),tx:s=>s,locale:()=> 'zh-CN',fmtDate:s=>s};
  const modules={react:hooks,'react/jsx-runtime':jsx,'lucide-react':icons,'../poju/poju-i18n':i18n,'../../lib/product-brand':brand,'./workspace-task-actions':{WorkspaceTaskActions:empty,WorkspaceTaskManager:empty,workspaceTaskHref:row=>(row.custom?'#/task/':row.referenceTitle?'#/japan/plan/':'#/act/')+row.id,workspaceTaskTitle:row=>row.displayTitle||row.referenceTitle||row.title},...dependencies};
  const compilerOptions={module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX};
  const src=ts.transpileModule(code(file),{compilerOptions}).outputText;
  const out={};vm.runInNewContext('(function(require,exports){'+src+'})',{window,Event,document,localStorage:storage,Date,Intl,JSON,URL,setTimeout,clearTimeout,setInterval,clearInterval,confirm:()=>true})(name=>{assert.ok(name in modules,'Unexpected import '+name);return modules[name];},out);
  function render(){slot=0;tree=out[exportName](props);for(const effect of pending.splice(0))effect();return tree;}
  render();render();
  return {window,render,find:pred=>nodes(tree).find(pred),all:pred=>nodes(tree).filter(pred),button:s=>nodes(tree).find(n=>n.type==='button'&&(n.props['aria-label']===s||label(n)===s)),text:()=>label(tree)};
}

// Recent tasks retain the server ID and route kind, including the second page.
const history='/workspace?view=history';
const row=(id,title,custom,referenceTitle=null)=>({id,title,custom,referenceTitle,updatedAt:'2026-11-20T03:00:00Z'});
const older=row('old-task','早期任务',true);
const rows=[row('own','原来的一项任务',true),row('plan','指导计划',false),row('school','院校准备',false,'校方资料')];
const loads=[],responses={[history]:{tasks:rows,nextCursor:'page/2'},[history+'&after=page%2F2']:{tasks:[older],nextCursor:null},'/workspace?selected=old-task':{tasks:[older]}};
let refreshCount=0,selectedRefreshCount=0;
const refreshHistory=()=>{refreshCount++;};
const reads=path=>{if(path)loads.push(path);return{data:responses[path]??null,loading:false,error:null,reload:path?.startsWith('/workspace?selected=')?()=>{selectedRefreshCount++;}:refreshHistory};};
const scope=(kind,id)=>'poju:'+kind+':test:real:'+id;
// Read the actual navigation configuration passed by the shell, including the full history entry.
const shellSource=ts.createSourceFile('workspace-shell.tsx',code('components/products/workspace-shell.tsx'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const nav=shellSource.statements.filter(ts.isVariableStatement).flatMap(s=>[...s.declarationList.declarations]).find(d=>d.name.getText(shellSource)==='NAV');
const links=vm.runInNewContext(nav.initializer.getText(shellSource), {HOME:'#/',...icons,ownerOf:()=> 'selves'});
const frameProps={hash:'#/task/old-task',links,sectionTitle:'任务',main:{current:null},drawer:false,setDrawer:value=>{frameProps.drawer=value;},account:false,setAccount:empty,accountMenu:{current:null},returnRoute:null,children:null};
const sidebar=mount('components/products/workspace-sidebar.tsx','WorkspaceFrame',frameProps,{'../unified/u-api':{localDraftScope:scope,useU:reads},'./workspace-language':{WorkspaceLanguage:empty}},{small:true});
const side=()=>sidebar.find(n=>n.props?.id==='pw-sidebar');
const stage=()=>sidebar.find(n=>n.props?.className==='pw-stage');
const trigger=sidebar.button('打开导航');let focused=0;trigger.props.ref.current={focus(){focused++;}};
eq(side().props.inert,true,'closed mobile navigation is inaccessible');
trigger.props.onClick();sidebar.render();eq([side().props.role,side().props['aria-modal'],stage().props.inert],['dialog',true,true],'opened mobile navigation is modal and the page is inert');
for(const route of ['#/tasks','#/library/methods','#/task/own','#/act/plan','#/japan/plan/school'])ok(sidebar.find(n=>n.type==='a'&&n.props.href===route),'the original route remains usable: '+route);
ok(loads.includes('/workspace?selected=old-task'),'off-page active task is looked up by its original id');
sidebar.button('下一页').props.onClick();sidebar.render();ok(loads.includes(history+'&after=page%2F2'));
ok(sidebar.find(n=>n.type==='a'&&n.props.href==='#/task/old-task'&&n.props['aria-current']==='page'),'the current task is reachable on page 2');
sidebar.button('上一页').props.onClick();sidebar.render();ok(sidebar.find(n=>n.type==='a'&&n.props.href==='#/task/own'));
let escaped=false;side().props.onKeyDown({key:'Escape',preventDefault(){escaped=true;}});sidebar.render();
eq([escaped,frameProps.drawer,focused,side().props.inert,stage().props.inert],[true,false,1,true,false],'Escape closes the drawer, restores focus, and re-enables the page');
sidebar.window.dispatchEvent(new Event('poju:task-history-changed'));
sidebar.window.dispatchEvent(new Event('focus'));
await new Promise(resolve=>setTimeout(resolve,140));
eq(refreshCount,1,'an acknowledged task change refreshes sidebar history once, even when the window also regains focus');
eq(selectedRefreshCount,1,'the off-page selected task title also refreshes without remounting the task');

// Exercise the actual task composer, editor, view transitions and versioned write request.
const key='message-a:0',thread='task-existing';
const item={key,messageId:'message-a',index:0,originHash:'a'.repeat(64),version:1,kind:'document',title:'研究草稿',body:'已经保存的正文',originalBody:'原始成果',savedAt:'2026-11-20T03:00:00Z'};
const writes=[],values=new Map();
const artifactStore={items:[item],write:{},reload:async()=>{},save:async op=>{writes.push(op);item.body=op.body.body;item.version++;return {version:item.version};}};
const materials=p=>jsx.jsx('test-materials',p),methods=p=>jsx.jsx('test-methods',p);
const props={thread,title:'现有任务',profileVersion:0,health:{configured:true,priced:true,budgeted:true},personalProject:true,onBudget:empty,renderMaterials:materials,renderMethods:methods};
const deps={'./u-api':{localDraftScope:scope,newKey:()=> 'op',u:noUse,useU:path=>({data:path==='/workspace/conversations/'+thread?{messages:[]}:null,error:null,loading:false,reload:empty})},'./u-kit':{ErrorBox:empty,When:empty},'./u-service-recovery':{ServiceRecovery:empty},'../../lib/unified/student-agent':agent,'./u-artifact-store':{useArtifactStore:()=>artifactStore},'./u-artifact-delivery':{ArtifactProposals:empty,DeliveryPreview:empty,DeliveryReview:empty,WorkspaceFileDownload:empty},'../../lib/unified/workspace-delivery':delivery,'./u-navigation-guard':{registerNavigationGuard:()=>empty}};
const mountChat=()=>mount('components/unified/u-student-chat.tsx','StudentChat',props,deps,{values});
let chat=mountChat();
const field=()=>chat.find(n=>n.props?.id==='sa-question');
const editor=()=>chat.find(n=>n.type==='textarea'&&n.props.id!=='sa-question');
const mode=()=>chat.find(n=>n.props?.['data-task-view'])?.props['data-task-view'];
const press=(key,extra={})=>{let blocked=false;field().props.onKeyDown({key,nativeEvent:{},preventDefault(){blocked=true;},...extra});chat.render();return blocked;};
for(const k of ['/','@']){
 for(const modifiers of [{nativeEvent:{isComposing:true}},{nativeEvent:{keyCode:229}},{keyCode:229},{ctrlKey:true},{metaKey:true},{altKey:true},{repeat:true},{defaultPrevented:true}])eq(press(k,modifiers),false,'typing or system shortcut must not open a chooser');
}
eq(press('/'),true);eq(mode(),'methods');ok(chat.find(n=>n.type==='test-methods'&&n.props.visible));
chat.find(n=>n.type==='test-methods').props.onClose();chat.render();
eq(press('@'),true);eq(mode(),'materials');ok(chat.find(n=>n.type==='test-materials')&&chat.find(n=>n.props?.id==='tr-materials').props.hidden===false);
chat.find(n=>n.type==='test-materials').props.onClose();chat.render();
field().props.onChange({target:{value:'原任务未发送的提问'}});chat.render();eq(press('@'),false,'an address in a question remains ordinary text');
const results=()=>chat.find(n=>n.type==='button'&&n.props['aria-controls']==='tr-results');
results().props.onClick();chat.render();eq(mode(),'results');ok(chat.find(n=>n.props?.className?.split(' ').includes('sa-conversation'))&&chat.find(n=>n.props?.id==='tr-results'),'both panes exist for the responsive layout');
eq(editor().props.value,item.body);editor().props.onChange({target:{value:'我补充的正文'}});chat.render();
chat=mountChat();eq(mode(),'results');eq(editor().props.value,'我补充的正文','reopening the selected task restores unsaved manual edits');
chat.button('保存到账户').props.onClick();await tick();chat.render();eq(writes.length,1);eq(writes[0].path,'/workspace/conversations/'+thread+'/message-a/artifacts/0/revisions');eq(writes[0].body.body,'我补充的正文');
results().props.onClick();chat.render();eq(mode(),'chat');eq(field().props.value,'原任务未发送的提问','closing results retains the conversation draft');
const postcss=createRequire(import.meta.resolve('@tailwindcss/postcss'))('postcss');
const css=postcss.parse(code('components/products/task-room.css'));
function mediaHas(mediaText, selectorPart, property, value) {
  let matched=false;css.walkAtRules('media',media=>{
    if(media.params.replaceAll(' ','')!==mediaText)return;
    media.walkRules(rule=>{if(rule.selector.includes('[data-task-view=results]')&&rule.selector.includes(selectorPart))rule.walkDecls(property,decl=>{if(decl.value===value)matched=true;});});
  });return matched;
}
ok(mediaHas('(min-width:1200px)','.sa-results-pane','grid-column','2'),'wide-screen results occupy the right-hand grid column');
ok(mediaHas('(min-width:1200px)','.sa-conversation','grid-column','1'),'the conversation stays in the left column');
ok(mediaHas('(max-width:1199px)','.sa-conversation','display','none'),'narrow-screen results take the conversation area until closed');
console.log(JSON.stringify({checks,actualReactHandlers:true,historyPages:2,realModelCalls:0,browserSession:false}));
