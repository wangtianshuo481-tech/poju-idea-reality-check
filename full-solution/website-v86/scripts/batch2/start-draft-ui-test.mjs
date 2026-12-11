// Actual start/access event handlers and the real write journal on isolated hook/storage fixtures.
// This does not launch a browser or make model/network/production calls.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {receiptCrypto} from '../batch1/recovery-receipt-fixture.mjs';
const materialContracts=await import('../../lib/unified/task-materials.ts');
const methodContracts=await import('../../lib/unified/task-methods.ts');
const operationContracts=await import('../../lib/unified/operations.ts');
const shortcuts=await import('../../lib/unified/composer-shortcut.ts');
let checks=0;
const plain=v=>JSON.parse(JSON.stringify(v));
const eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;};
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const nodes=v=>Array.isArray(v)?v.flatMap(nodes):v&&typeof v==='object'?[v,...nodes(v.props?.children)]:[];
const text=v=>Array.isArray(v)?v.map(text).join(''):v&&typeof v==='object'?text(v.props?.children):typeof v==='boolean'?'':String(v??'');
const flush=async()=>{for(let n=0;n<12;n++)await new Promise(setImmediate);};
const ev={preventDefault(){}};
const ready={configured:true,priced:true,budgeted:true,access:{allowed:true,canClaim:false}};
const claimable={configured:true,priced:false,budgeted:false,access:{allowed:false,canClaim:true,reason:'领取体验后即可开始。'}};
const method={kind:'guide',id:'meeting-followup',revision:'17:zh:'+'a'.repeat(64),title:'整理会议后的待办',versionLabel:'v17'};
const otherMethod={kind:'guide',id:'draft-review',revision:'17:zh:'+'b'.repeat(64),title:'改好一份草稿',versionLabel:'v17'};
const usage={source:'permission_granted',scope:'current_task',allowAI:true,purpose:'仅分析本次会议记录',permissionBasis:'合成权利人许可本任务内AI分析和引用'};
const material={id:'licensed-notes',version:4,title:'获准会议笔记.txt',usage};
const draft={text:'保留我的原始目标\n不要补造负责人。',materials:[material],method};
const key='ui-owner:real:task-start:prompt';
const stored=value=>JSON.stringify({...value,at:Date.now()});

function host({storage=new Map(),health=ready,error=null,loading=false,caller=async()=>({thread:'original-thread'}),receiptCaller=async()=>({state:'recorded',status:200}),storageFailure=false,onRefresh=async()=>{}}={}){
 let scope='ui-owner:real',active,nextKey=0;
 const calls=[],receipts=[],reloads=[],navigations=[],focuses=[],guards=[],timers=new Map(),cache=new Map(),components={},frames=[];
 const fixtureDoc={body:{id:'fixture-body'},activeElement:null};fixtureDoc.activeElement=fixtureDoc.body;
 const responses={'/health':{model:health},'/workspace':{tasks:[],limited:false}};
 const localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(storageFailure)throw Error('storage unavailable');storage.set(k,v);},removeItem:k=>{if(storageFailure)throw Error('storage unavailable');return storage.delete(k);}};
 const hooks={
  useState(initial){const f=active,i=f.index++;if(!(i in f.slots))f.slots[i]=typeof initial==='function'?initial():initial;return[f.slots[i],value=>{f.slots[i]=typeof value==='function'?value(f.slots[i]):value;}];},
  useRef(initial){const f=active,i=f.index++;return f.slots[i]??={current:initial};},
  useEffect(fn,deps){const f=active,i=f.index++,old=f.slots[i];if(!old||deps?.some((v,j)=>!Object.is(v,old.deps?.[j]))){f.slots[i]={deps,cleanup:old?.cleanup};f.effects.push(()=>{f.slots[i].cleanup?.();f.slots[i].cleanup=fn();});}},
 };
 const jsx=(type,props)=>({type,props}),icon=()=>null;
 const api={localDraftScope:(kind,id)=>scope+':'+kind+':'+id,newKey:()=> 'draft-operation-'+(++nextKey),
  useU:path=>({data:responses[path]??responses[path?.split('?')[0]]??null,error:path==='/health'?error:null,loading:path==='/health'?loading:false,reload:async()=>{reloads.push(path);await onRefresh(path,responses);}}),
  u:async(method,path,body,opts)=>{const c={method,path,body:plain(body??null),opts};if(method==='GET'&&path.startsWith('/operations/receipt?')){receipts.push(c);return receiptCaller(c);}calls.push(c);return caller(c);},
 };
 const stubs={ErrorBox:function ErrorBox(){},DemoBanner:function DemoBanner(){},Loading:icon,When:icon};
 const load=file=>{
  if(cache.has(file))return cache.get(file);
  const module={exports:{}},source=readFileSync(new URL('../../'+file,import.meta.url),'utf8');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext('(function(require,module,exports){'+code+'})',{crypto:receiptCrypto,TextEncoder,URLSearchParams,localStorage,Date,JSON,Error,URL,AbortSignal,document:fixtureDoc,
   requestAnimationFrame:fn=>{fn();return 0;},setTimeout:(fn,ms)=>{const id=timers.size+1;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),window:{addEventListener(){},removeEventListener(){}},confirm:()=>true,
  })(name=>{
   if(name==='react')return hooks;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};if(name==='lucide-react')return new Proxy({},{get:()=>icon});
   if(name.endsWith('poju-i18n'))return{t:(s,p={})=>s.replace(/\{(\w+)\}/g,(_,k)=>p[k]??''),tx:s=>s};
   if(name.endsWith('u-api'))return api;if(name.endsWith('unified/task-materials'))return materialContracts;if(name.endsWith('unified/task-methods'))return methodContracts;
   if(name.endsWith('unified/composer-shortcut'))return shortcuts;if(name.endsWith('unified/operations'))return operationContracts;
   if(name.endsWith('u-shelf-write'))return load('components/unified/u-shelf-write.ts');if(name.endsWith('u-operation-journal'))return load('components/unified/u-operation-journal.ts');
   if(name.endsWith('workspace-start-access'))return load('components/products/workspace-start-access.tsx');
   if(name.endsWith('workspace-start-methods')){components.WorkspaceStartMethods??=function WorkspaceStartMethods(){};return{WorkspaceStartMethods:components.WorkspaceStartMethods};}
   if(name.endsWith('u-task-materials')){components.TaskMaterialPicker??=function TaskMaterialPicker(){};return{TaskMaterialPicker:components.TaskMaterialPicker};}
   if(name.endsWith('u-navigation-guard'))return{registerNavigationGuard:fn=>{guards.push(fn);return()=>{};}};
   if(name.endsWith('u-service-recovery')){components.ServiceRecovery??=function ServiceRecovery(){};return{ServiceRecovery:components.ServiceRecovery};}
   if(name.endsWith('workspace-task-actions'))return{WorkspaceTaskActions:icon,workspaceTaskHref:()=>'',workspaceTaskTitle:()=>''};
   if(name.endsWith('u-workspace-continuity'))return{WorkspaceWorkIndex:icon,WorkspaceArrangement:icon};if(name.endsWith('u-kit'))return stubs;if(name.endsWith('.css'))return{};throw Error('Unmapped dependency '+name);
  },module,module.exports);
  cache.set(file,module.exports);return module.exports;
 };
 const createFrame=(component,props)=>{
  const f={component,props,slots:[],effects:[],index:0,tree:null,render(){const previous=active;active=f;f.index=0;f.tree=f.component(f.props);active=previous;
   for(const n of nodes(f.tree))if(n.props?.ref&&!n.props.ref.current)n.props.ref.current={id:n.props.id??n.type,focus(){focuses.push(this.id);fixtureDoc.activeElement=this;}};
   for(const effect of f.effects.splice(0))effect();return f.tree;},all:predicate=>nodes(f.tree).filter(predicate),find:predicate=>nodes(f.tree).find(predicate),button:label=>nodes(f.tree).find(n=>n.type==='button'&&(n.props['aria-label']===label||text(n)===label)),text:()=>text(f.tree),destroy(){for(const s of f.slots)s?.cleanup?.();}};
  frames.push(f);f.render();return f;
 };
 const h={storage,responses,calls,receipts,reloads,navigations,focuses,guards,components,timers,document:fixtureDoc,
  setScope:next=>scope=next,
  start:()=>createFrame(load('components/products/workspace-start.tsx').WorkspaceStart,{go:route=>navigations.push(route)}),
  access:props=>createFrame(load('components/products/workspace-start-access.tsx').WorkspaceStartAccess,props),
  child:node=>createFrame(node.type,node.props),
  destroy:()=>frames.forEach(f=>f.destroy()),
 };return h;
}
function update(f,value,event={}){f.find(n=>n.type==='textarea').props.onChange({target:{value,selectionStart:value.length},nativeEvent:{inputType:'insertFromPaste',...event}});f.render();}
function chooseMethod(h,f,value){f.button('选择方法').props.onClick();f.render();const picker=f.find(n=>n.type===h.components.WorkspaceStartMethods);ok(picker,'draft method chooser is rendered without global navigation');picker.props.onSelect(value);f.render();}

for(const [label,expected]of [['整理会议纪要','会议记录：'],['准备研究周报','研究记录：'],['学懂一份资料','我想学会：']]){
 const h=host(),f=h.start();f.button(label).props.onClick();f.render();const value=f.find(n=>n.type==='textarea').props.value;
 ok(value.includes(expected)&&value!==label,'starter '+label+' fills a concrete editable task');update(f,value+'手动补充实际内容');ok(f.find(n=>n.type==='textarea').props.value.endsWith('手动补充实际内容'));
 eq(h.calls,[],'selecting a starter creates no task');eq(h.navigations,[]);eq(JSON.parse(h.storage.get(key)).text,value+'手动补充实际内容');h.destroy();
}

{
 const storage=new Map([[key,stored(draft)]]),h=host({storage}),f=h.start();
 eq(f.find(n=>n.type==='textarea').props.value,draft.text);ok(f.text().includes(material.title));ok(f.text().includes(method.title));
 f.button('选择方法').props.onClick();f.render();let picker=f.find(n=>n.type===h.components.WorkspaceStartMethods);
 eq(picker.props.selected,method);picker.props.onClose();f.render();eq(JSON.parse(storage.get(key)).method,method,'cancel does not replace the existing fixed method');eq(JSON.parse(storage.get(key)).materials,[material]);
 chooseMethod(h,f,otherMethod);eq(JSON.parse(storage.get(key)).method,otherMethod);eq(JSON.parse(storage.get(key)).text,draft.text);eq(JSON.parse(storage.get(key)).materials,[material]);
 f.find(n=>n.type==='form').props.onSubmit(ev);await flush();f.render();
 eq(h.calls[0].body,{text:draft.text,materials:[{id:material.id,version:material.version,usage}],method:{kind:otherMethod.kind,id:otherMethod.id,revision:otherMethod.revision}},'first start transports only the selected method reference and exact material purpose');
 eq(h.navigations,['#/task/original-thread']);ok(!storage.has(key),'matching acknowledged draft clears after one explicit start');h.destroy();
}

{
 const h=host(),f=h.start(),field=()=>f.find(n=>n.type==='textarea');
 for(const [value,data,inputType,isComposing]of [['name@','@','insertText',false],['https:/','/','insertText',false],['输入 /','/','insertCompositionText',true],['输入 /','/','insertFromPaste',false]]){
  update(f,value,{data,inputType,isComposing});ok(!f.find(n=>n.type===h.components.WorkspaceStartMethods));ok(!f.find(n=>n.type===h.components.TaskMaterialPicker));eq(field().props.value,value);
 }
 update(f,'把笔记整理成纪要 /',{data:'/',inputType:'insertText'});let picker=f.find(n=>n.type===h.components.WorkspaceStartMethods);ok(picker,'typing slash at a boundary opens the same-draft picker');
 picker.props.onClose();f.render();eq(field().props.value,'把笔记整理成纪要 /','cancel does not consume the user token');
 update(f,'把笔记整理成纪要 /',{data:'/',inputType:'insertText'});picker=f.find(n=>n.type===h.components.WorkspaceStartMethods);picker.props.onSelect(method);f.render();eq(field().props.value,'把笔记整理成纪要 ');ok(f.text().includes(method.title));eq(h.calls,[],'choosing the method does not start a model round');h.destroy();
}

{
 const storage=new Map([[key,stored(draft)]]),h=host({storage,caller:async()=>{throw Object.assign(Error('unknown result'),{code:'NETWORK',status:0});}}),f=h.start();
 f.find(n=>n.type==='form').props.onSubmit(ev);await flush();f.render();eq(h.calls.length,1);ok(f.find(n=>n.type==='textarea').props.disabled);ok(f.button('确认上次发送结果'));
 const original=h.calls[0],pendingKeys=[...storage.keys()].filter(k=>k.includes(':op:'));eq(pendingKeys.length,1);const pending=JSON.parse(storage.get(pendingKeys[0]));eq(pending.body.method,original.body.method);eq(pending.body.materials[0].usage,usage);
 const newer={...draft,text:'另一标签页的新目标',method:otherMethod,materials:[{...material,usage:{...usage,purpose:'另一个已确认用途'}}]};storage.set(key,stored(newer));
 let recorded=false;const resumed=host({storage,caller:async()=>({thread:'same-original-task'}),receiptCaller:async()=>recorded?{state:'recorded',status:200}:{state:'not_found'}}),r=resumed.start();
 eq(r.find(n=>n.type==='textarea').props.value,draft.text,'unknown operation shows its frozen original goal');ok(r.text().includes(method.title),'unknown operation recovers the original selected method label');
 r.button('确认上次发送结果').props.onClick();await flush();r.render();eq(resumed.receipts.length,1);eq(resumed.calls.length,0,'not_found acknowledgement checks never resubmit');eq(JSON.parse(storage.get(key)).text,newer.text);eq(resumed.navigations,[]);
 recorded=true;r.button('确认上次发送结果').props.onClick();await flush();r.render();eq(resumed.receipts.length,2);eq(resumed.calls.length,1);eq(resumed.calls[0].body,original.body);eq(resumed.calls[0].opts.idem,original.opts.idem);eq(resumed.navigations,['#/task/same-original-task']);
 eq(JSON.parse(storage.get(key)).text,newer.text);eq(JSON.parse(storage.get(key)).method,otherMethod);eq(JSON.parse(storage.get(key)).materials[0].usage,newer.materials[0].usage,'original acknowledgement does not erase another tab\'s newer purpose');
 h.destroy();resumed.destroy();
}

{
 const storage=new Map([[key,stored(draft)]]);let complete;
 const h=host({storage,health:claimable,caller:()=>new Promise(resolve=>complete=resolve),onRefresh:async(path,responses)=>{responses['/health']={model:ready};}}),parent=h.start();
 const entry=parent.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess'),access=h.child(entry),button=access.button('领取体验并回到草稿');ok(button,'eligible user can claim at the same draft');
 button.props.onClick();button.props.onClick();await flush();access.render();eq(h.calls.length,1,'repeated clicks share the real writer lock');eq(h.calls[0].path,'/usage/trial');eq(h.calls[0].body,{});eq(JSON.parse(storage.get(key)).text,draft.text);
 complete({claimed:true});await flush();parent.render();access.props=parent.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess').props;access.render();
 eq(h.reloads,['/health']);eq(h.calls.length,1);eq(h.navigations,[],'claim success does not auto-create work');eq(parent.find(n=>n.type==='textarea').props.value,draft.text);eq(JSON.parse(storage.get(key)).materials,[material]);eq(JSON.parse(storage.get(key)).method,method);ok(!parent.button('发送并开始').props.disabled);ok(access.text().includes('体验已领取'));ok(h.focuses.includes('ws-start-prompt'),'claim returns focus to the editable draft');h.destroy();
}

{
 const storage=new Map([[key,stored(draft)]]),h=host({storage,health:claimable,caller:async()=>{throw Object.assign(Error('lost claim acknowledgement'),{code:'NETWORK',status:0});}}),parent=h.start(),access=h.child(parent.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess'));
 access.button('领取体验并回到草稿').props.onClick();await flush();access.render();eq(h.calls.length,1);ok(access.button('确认上次领取结果'));eq(JSON.parse(storage.get(key)).method,method);
 let recorded=false;const resumed=host({storage,health:claimable,caller:async()=>({claimed:true}),receiptCaller:async()=>recorded?{state:'recorded',status:200}:{state:'not_found'},onRefresh:async(path,responses)=>{responses['/health']={model:ready};}}),p=resumed.start(),a=resumed.child(p.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess'));
 a.button('确认上次领取结果').props.onClick();await flush();a.render();eq(resumed.calls.length,0);eq(resumed.receipts.length,1,'unknown claim refresh is read-only until recorded');eq(resumed.navigations,[]);eq(JSON.parse(storage.get(key)).materials,[material]);
 recorded=true;a.button('确认上次领取结果').props.onClick();await flush();p.render();a.props=p.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess').props;a.render();
 eq(resumed.calls.length,1);eq(resumed.calls[0].path,'/usage/trial');eq(resumed.calls[0].opts.idem,h.calls[0].opts.idem);eq(resumed.calls[0].body,h.calls[0].body);eq(resumed.navigations,[]);eq(p.find(n=>n.type==='textarea').props.value,draft.text);eq(JSON.parse(storage.get(key)).method,method);h.destroy();resumed.destroy();
}

{
 const failure=Object.assign(Error('health unavailable'),{code:'NETWORK',status:0});const h=host({health:claimable,error:failure}),p=h.start(),a=h.child(p.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess'));
 ok(!a.button('领取体验并回到草稿'),'stale canClaim does not offer a claim during a current health failure');eq(h.calls,[]);h.destroy();
}

// A successful write acknowledgement does not end the click lock while the health refresh is still pending.
{
 const storage=new Map([[key,stored(draft)]]);let completeRefresh;
 const h=host({storage,health:claimable,caller:async()=>({claimed:true}),onRefresh:async(path,responses)=>new Promise(resolve=>{completeRefresh=()=>{responses['/health']={model:ready};resolve();};})});
 const p=h.start(),a=h.child(p.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess')),button=a.button('领取体验并回到草稿');
 h.document.activeElement={id:'original-claim-button'};button.props.onClick();await flush();a.render();
 eq(h.calls.length,1);eq(h.reloads,['/health']);ok(a.button('正在核对体验…').props.disabled,'claim stays disabled through the refresh gap');
 button.props.onClick();button.props.onClick();await flush();eq(h.calls.length,1,'rapid events during refresh cannot issue another POST');
 eq(JSON.parse(storage.get(key)).method,method);eq(h.focuses,[],'focus is not moved before current service state is read');
 completeRefresh();await flush();p.render();a.props=p.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess').props;a.render();
 eq(h.calls.length,1);eq(h.focuses,['ws-start-prompt'],'unchanged initiating focus returns to the draft after refresh');eq(h.navigations,[]);h.destroy();
}

// Someone moving focus during the pending write/refresh owns their new position.
{
 const storage=new Map([[key,stored(draft)]]);let completeClaim,completeRefresh;
 const h=host({storage,health:claimable,caller:()=>new Promise(resolve=>completeClaim=resolve),onRefresh:async(path,responses)=>new Promise(resolve=>{completeRefresh=()=>{responses['/health']={model:ready};resolve();};})});
 const p=h.start(),a=h.child(p.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess'));h.document.activeElement={id:'claim-button-before-wait'};
 a.button('领取体验并回到草稿').props.onClick();await flush();eq(h.calls.length,1);
 const other={id:'different-control-chosen-by-user'};h.document.activeElement=other;completeClaim({claimed:true});await flush();eq(h.reloads,['/health']);
 completeRefresh();await flush();p.render();a.props=p.find(n=>typeof n.type==='function'&&n.type.name==='WorkspaceStartAccess').props;a.render();
 eq(h.document.activeElement,other,'completion preserves the user-selected focus');eq(h.focuses,[],'onReady does not steal focus after the user moves elsewhere');
 eq(p.find(n=>n.type==='textarea').props.value,draft.text);eq(JSON.parse(storage.get(key)).materials,[material]);eq(h.calls.length,1);eq(h.navigations,[]);h.destroy();
}

{
 const h=host({storageFailure:true}),p=h.start();update(p,'本机无法暂存的目标必须保留在屏幕上。');ok(p.text().includes('此浏览器未能保存草稿'));eq(p.find(n=>n.type==='textarea').props.value,'本机无法暂存的目标必须保留在屏幕上。');
 p.find(n=>n.type==='form').props.onSubmit(ev);await flush();p.render();eq(h.calls.length,0,'missing durable operation storage blocks an unsafe first submit');h.destroy();
}
console.log(JSON.stringify({passed:true,checks,actualReactHandlers:true,actualShelfWriteAndJournal:true,realProviderCalls:0,networkRequests:0,productionWrites:0,humanAcceptance:'deferred-by-user'}));
