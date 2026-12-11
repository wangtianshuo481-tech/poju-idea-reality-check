// The actual picker and panel event handlers with controlled hooks, File objects and local receipts.
// The library/upload transport is synthetic; this is not a native browser or parser/model test.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const contracts=await import('../../lib/unified/task-materials.ts');
const taskMethodContracts=await import('../../lib/unified/task-methods.ts');
const source=readFileSync(new URL('../../components/unified/u-task-materials.tsx',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const startCompiled=ts.transpileModule(readFileSync(new URL('../../components/products/workspace-start.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const plain=x=>JSON.parse(JSON.stringify(x));
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
const text=x=>Array.isArray(x)?x.map(text).join(''):x&&typeof x==='object'?text(x.props?.children):String(x??'');
let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;};
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const flush=async()=>{for(let i=0;i<12;i++)await new Promise(setImmediate);};
const material=(id,license='own_work',state='parsed',chars=40)=>({id,title:id+' title',version:3,license,parse:{state,chars,truncated:false}});

function mount({materials=[],storage=new Map(),storageFailure=false,upload,lookup,selectedIds=[],disabled=false,name='TaskMaterialPicker',panelData={version:7,materials:[]},onWrite}={}){
 const slots=[],pending=[],selections=[],uploads=[],gets=[],busy=[],writes=[],navigations=[],timers=new Map();let slot=0,tree,nextKey=0,reloads=0;
 const library={materials};
 const reload=async()=>{reloads++;};
 const hooks={
  useState(init){const i=slot++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},
  useRef(init){const i=slot++;return slots[i]??={current:init};},
  useId(){return 'materials-ui-'+slot++;},
  useEffect(fn,deps){const i=slot++,last=slots[i];if(!last||deps?.some((v,j)=>!Object.is(v,last.deps[j]))){slots[i]={deps,cleanup:last?.cleanup};pending.push(()=>{slots[i].cleanup?.();slots[i].cleanup=fn();});}},
 };
 const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(storageFailure)throw Error('fixture storage unavailable');storage.set(k,v);},removeItem:k=>storage.delete(k)};
 const jsx=(type,props)=>({type,props}),icon=()=>null;
 const api={
  localDraftScope:(kind,id)=>'poju:'+kind+':owner-ui:real:'+id,currentProduct:()=> 'poju',newKey:()=> 'ui-operation-'+(++nextKey),ownMaterials:x=>x,
  useU:path=>({data:path?.startsWith('/materials?')?library:path==='/health'?{model:{configured:true,priced:true,budgeted:true}}:panelData,error:null,loading:false,reload}),
  u:async(method,path)=>{gets.push({method,path});return{material:lookup?await lookup(path):materials.find(m=>'/materials/'+m.id===path)};},
  uploadFile:async(file,license,extract,state,registered)=>{
   const call={filename:file.name,text:await file.text(),license,key:state.key};uploads.push(call);
   if(upload)return upload({file,license,state,registered,call,library});
   state.materialId='uploaded-'+uploads.length;registered(state.materialId);library.materials.push(material(state.materialId,license));
  },
 };
 const modules={react:hooks,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({},{get:()=>icon}),
  '../poju/poju-i18n':{currentLang:()=> 'zh',t:(s,p={})=>s.replace(/\{(\w+)\}/g,(_,k)=>p[k]??''),tx:s=>s,keep:s=>s},
  '../../lib/unified/task-materials':contracts,'../../lib/unified/task-methods':taskMethodContracts,'./u-api':api,
  './u-kit':{ErrorBox:({error})=>error?jsx('p',{children:error.message}):null,Loading:icon,When:icon,DemoBanner:icon},
  './u-task-evidence':{TaskSourceStatus:function TaskSourceStatus(){}},
  './u-media':{withMedia:f=>f,MEDIA_ACCEPT:'.wav'},'./u-shell':{extractUpload:async()=>null,UPLOAD_ACCEPT:'.txt'},
  './u-shelf-write':{useShelfWrite:()=>({busy:false,uncertain:false,error:null,run:async request=>{writes.push(request);await onWrite?.(request);return{version:8,thread:'started-ui-task'};}})},
 };
 Object.assign(modules,{'../unified/u-api':api,'../unified/u-shelf-write':modules['./u-shelf-write'],'../unified/u-kit':modules['./u-kit'],
  '../unified/u-task-materials':{TaskMaterialPicker:function TaskMaterialPicker(){}},'../unified/u-navigation-guard':{registerNavigationGuard:()=>()=>{}},
  '../unified/u-service-recovery':{ServiceRecovery:icon},'../../lib/unified/composer-shortcut':{shouldSubmitComposer:()=>false},
  './workspace-task-actions':{WorkspaceTaskActions:icon,workspaceTaskHref:()=>'',workspaceTaskTitle:()=>''},
  '../unified/u-workspace-continuity':{WorkspaceWorkIndex:icon,WorkspaceArrangement:icon},
  './workspace-start-methods':{WorkspaceStartMethods:icon},'./workspace-start-access':{WorkspaceStartAccess:icon},
 });
 const out={};
 vm.runInNewContext('(function(require,exports){'+(name==='WorkspaceStart'?startCompiled:compiled)+'})',{File,crypto:webcrypto,TextEncoder,Date,JSON,Map,Set,Error,URL,localStorage,window:{addEventListener(){},removeEventListener(){}},confirm:()=>true,
  setTimeout:(fn,ms)=>{const id=timers.size+1;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),
 })(key=>key.endsWith('.css')?{}:modules[key],out);
 const props=name==='WorkspaceStart'?{go:hash=>navigations.push(hash)}:name==='TaskMaterialPicker'?{selectedIds,disabled,onSelect:m=>selections.push(plain(m)),onBusyChange:v=>busy.push(v)}:
  {thread:'task-ui',subject:null,readSources:[],limitedSources:false,sourceError:null,retrySources(){},onClose(){}};
 function render(){slot=0;tree=out[name](props);for(const n of nodes(tree))if(n.props?.ref)n.props.ref.current={focus(){},value:''};for(const effect of pending.splice(0))effect();return tree;}
 render();
 const h={render,selections,uploads,gets,busy,writes,navigations,storage,library,props,
  all:p=>nodes(tree).filter(p),find:p=>nodes(tree).find(p),
  button:label=>nodes(tree).find(n=>n.type==='button'&&(n.props['aria-label']===label||text(n)===label)),
  field:label=>nodes(tree).find(n=>n.type==='label'&&text(n).startsWith(label))?.props.children,
  text:()=>text(tree),get reloads(){return reloads;},
  destroy(){for(const value of slots)value?.cleanup?.();},
 };
 return h;
}
const click=(h,label)=>{const button=h.button(label);assert.ok(button,'button exists: '+label);assert.ok(!button.props.disabled,'button enabled: '+label);button.props.onClick();h.render();};
const input=(h,kind,value)=>{const field=h.find(n=>n.type===kind.type&&n.props[kind.key]===kind.value);assert.ok(field,'field exists: '+kind.value);field.props.onChange({target:{value},currentTarget:{value}});h.render();};
const purpose=(h,value)=>input(h,{type:'input',key:'maxLength',value:300},value);
const basis=(h,value)=>input(h,{type:'textarea',key:'maxLength',value:800},value);
const consent=(h,value)=>{h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:value}});h.render();};
const settleUpload=async h=>{const until=Date.now()+5000;while(h.busy.at(-1)!==false&&Date.now()<until){await new Promise(resolve=>setTimeout(resolve,2));h.render();}assert.equal(h.busy.at(-1),false,'upload settles');h.render();};

// Every supported source reaches onSelect only with a current-task usage declaration.
for(const license of contracts.TASK_MATERIAL_SOURCES){
 const m=material('source-'+license,license),h=mount({materials:[m]});
 click(h,'从资料库选择');click(h,'确认用途并采用 · '+m.title);
 eq(h.selections,[],'opening the scope form does not select '+license);
 ok(h.button('允许并用于此任务').props.disabled,'no implicit AI permission for '+license);
 purpose(h,'  分析讲义并整理本次学习提纲  ');
 if(license!=='own_work'){
  consent(h,true);ok(h.button('允许并用于此任务').props.disabled,'source label alone does not supply a permission basis: '+license);
  basis(h,'  权利人许可本任务上传、解析与 AI 分析；仅供内部提纲。  ');
  ok(!h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.checked,'editing permission terms resets AI confirmation');
 }
 consent(h,true);ok(!h.button('允许并用于此任务').props.disabled,'complete usage allows confirmation: '+license);
 click(h,'允许并用于此任务');
 eq(h.selections,[{id:m.id,title:m.title,version:3,usage:{source:license,allowAI:true,scope:'current_task',purpose:'分析讲义并整理本次学习提纲',permissionBasis:license==='own_work'?'本人创作，有权供本任务处理。':'权利人许可本任务上传、解析与 AI 分析；仅供内部提纲。'}}],'selection records exact source and explicit scope: '+license);
 ok(!h.find(n=>n.type==='section'&&n.props['aria-label']==='本任务使用范围'),'confirmation closes scope form');h.destroy();
}

{
 const fixtures=[material('unknown','unknown'),material('queued','licensed','queued'),material('failed','public','failed'),material('empty','permission_granted','parsed',0)];
 const h=mount({materials:fixtures});click(h,'从资料库选择');
 for(const m of fixtures)ok(h.button('确认用途并采用 · '+m.title).props.disabled,'unusable material cannot be chosen: '+m.id);
 for(const reason of ['使用权尚不确定','尚未完成解析','解析失败','没有可读取的正文'])ok(h.text().includes(reason),'accurate visible reason: '+reason);
 eq(h.selections,[]);h.destroy();
}

{
 const m=material('public-reset','public'),h=mount({materials:[m]});click(h,'从资料库选择');click(h,'确认用途并采用 · '+m.title);
 purpose(h,'第一次用途');basis(h,'公开条款明确允许本次 AI 处理');consent(h,true);
 purpose(h,'更正后的用途');ok(h.button('允许并用于此任务').props.disabled,'changing the purpose requires a fresh confirmation');
 consent(h,true);click(h,'取消');eq(h.selections,[],'cancel never authorizes the material');
 click(h,'确认用途并采用 · '+m.title);
 eq(h.find(n=>n.type==='input'&&n.props.maxLength===300).props.value,'','opening again clears the previous purpose');
 eq(h.find(n=>n.type==='textarea'&&n.props.maxLength===800).props.value,'','public source never receives an invented permission basis');h.destroy();
}

// Real File/SHA-256 and component receipts; upload transport is captured, never sent to a service.
for(const [index,license] of contracts.TASK_MATERIAL_SOURCES.entries()){
 const h=mount(),mode=index%2?'file':'text';
 if(mode==='text'){
  click(h,'粘贴文字');input(h,{type:'input',key:'maxLength',value:100},'准确来源 '+license);
  h.find(n=>n.type==='textarea'&&n.props.rows===5).props.onChange({currentTarget:{value:'只为本轮用途提供的合成正文。'}});h.render();
 }else{
  h.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({currentTarget:{files:[new File(['只为本轮用途提供的合成正文。'],'same-file.txt',{type:'text/plain'})]}});h.render();
 }
 const uploadLabel=mode==='text'?'保存到资料库':'上传';
 ok(h.button(uploadLabel).props.disabled,'unknown declaration blocks '+mode+' upload');
 h.find(n=>n.type==='select').props.onChange({target:{value:license}});h.render();
 eq(h.all(n=>n.type==='option').map(n=>n.props.value),['own_work','licensed','permission_granted','public','unknown'],'all truthful source choices are present');
 click(h,uploadLabel);await settleUpload(h);
 eq(h.uploads.length,1,'one '+mode+' upload');eq(h.uploads[0].license,license,'upload preserves exact declaration');
 eq(h.uploads[0].text,'只为本轮用途提供的合成正文。','exact supplied content passed to upload transport');
 eq(h.selections,[],'uploading does not grant AI task use');
 eq(h.busy,[true,false],'upload busy state is balanced');eq(h.storage.size,0,'completed receipt is removed');
 ok(h.button('确认用途并采用 · uploaded-1 title'),'fresh parsed item is available for a separate usage declaration');h.destroy();
}

{
 const h=mount();click(h,'粘贴文字');
 const body=()=>h.find(n=>n.type==='textarea'&&n.props.rows===5);
 body().props.onChange({currentTarget:{value:'first body'}});h.render();h.find(n=>n.type==='select').props.onChange({target:{value:'licensed'}});h.render();
 body().props.onChange({currentTarget:{value:'revised body'}});h.render();
 eq(h.find(n=>n.type==='select').props.value,'unknown','editing pasted content clears the old declaration');
 ok(h.button('保存到资料库').props.disabled);h.destroy();
}

{
 const storage=new Map(),file=new File(['recoverable exact bytes'],'recover.txt',{type:'text/plain'}),registered=material('registered-licensed','licensed');
 const first=mount({storage,upload:async({state,registered:save})=>{state.materialId=registered.id;save(registered.id);throw Error('synthetic lost receipt');}});
 first.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({currentTarget:{files:[file]}});first.render();first.find(n=>n.type==='select').props.onChange({target:{value:'licensed'}});first.render();click(first,'上传');await settleUpload(first);
 eq(first.uploads.length,1);eq(storage.size,1,'registered ID is retained after an uncertain upload acknowledgement');
 const receipt=[...storage.entries()][0];ok(receipt[0].includes(':licensed:'),'receipt key pins the accurate source declaration');
 eq(Object.keys(JSON.parse(receipt[1])).sort(),['key','materialId'],'local receipt stores only key and material ID');
 ok(!receipt[1].includes('recoverable exact bytes'),'file contents are absent from local receipt');first.destroy();
 const resumed=mount({materials:[registered],storage});
 resumed.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({currentTarget:{files:[file]}});resumed.render();resumed.find(n=>n.type==='select').props.onChange({target:{value:'licensed'}});resumed.render();
 eq(resumed.gets.length,0,'opening and reselecting a file do not resume automatically');click(resumed,'上传');await settleUpload(resumed);
 eq(resumed.gets,[{method:'GET',path:'/materials/'+registered.id}],'explicit recovery checks the registered material');eq(resumed.uploads.length,0,'recovery does not duplicate registration');eq(storage.size,0);eq(resumed.selections,[],'recovering a file does not authorize AI use');resumed.destroy();
 const isolated=mount({storage:new Map([receipt])});
 isolated.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({currentTarget:{files:[file]}});isolated.render();isolated.find(n=>n.type==='select').props.onChange({target:{value:'own_work'}});isolated.render();click(isolated,'上传');await settleUpload(isolated);
 eq(isolated.gets.length,0,'different declaration cannot reuse the prior licensed receipt');eq(isolated.uploads[0].license,'own_work');ok(isolated.storage.has(receipt[0]),'unrelated declaration receipt is not removed');isolated.destroy();
 const mismatch=mount({storage:new Map([receipt]),lookup:async()=>({...registered,license:'public'})});
 mismatch.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({currentTarget:{files:[file]}});mismatch.render();mismatch.find(n=>n.type==='select').props.onChange({target:{value:'licensed'}});mismatch.render();click(mismatch,'上传');await settleUpload(mismatch);
 eq(mismatch.uploads.length,0,'source mismatch on recovery never uploads or silently relabels a material');eq(mismatch.selections,[]);ok(mismatch.storage.has(receipt[0]));mismatch.destroy();
}

{
 const h=mount({storageFailure:true});h.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({currentTarget:{files:[new File(['text'],'blocked.txt')]}});h.render();h.find(n=>n.type==='select').props.onChange({target:{value:'permission_granted'}});h.render();click(h,'上传');await settleUpload(h);eq(h.uploads.length,0,'no upload occurs when a recoverable receipt cannot be saved');eq(h.busy,[true,false]);h.destroy();
}

// The actual parent panel must preserve the confirmed usage when posting an attachment.
{
 const h=mount({name:'TaskMaterials'}),choice={...material('panel-licensed','licensed'),usage:{source:'licensed',scope:'current_task',allowAI:true,purpose:'内部会议分析',permissionBasis:'授权仅限本次会议分析'}};
 const picker=h.find(n=>typeof n.type==='function'&&n.type.name==='TaskMaterialPicker');ok(picker,'panel renders the actual picker');
 picker.props.onSelect(choice);await flush();h.render();
 eq(h.writes[0].body,{version:7,action:'attach',materialId:choice.id,materialVersion:3,usage:choice.usage},'confirmed usage is preserved in the actual attach request');h.destroy();
}
// The start screen also preserves and revalidates the same usage through its local draft and POST.
{
 const usage={source:'permission_granted',scope:'current_task',allowAI:true,purpose:'只分析获准讲义',permissionBasis:'讲义作者许可本次 AI 分析'},choice={id:'start-permission',version:4,title:'获准讲义',usage};
 const h=mount({name:'WorkspaceStart'});click(h,'添加资料');
 h.find(n=>typeof n.type==='function'&&n.type.name==='TaskMaterialPicker').props.onSelect(choice);h.render();
 h.find(n=>n.type==='textarea').props.onChange({target:{value:'按已确认用途整理讲义。',selectionStart:13},nativeEvent:{inputType:'insertFromPaste'}});h.render();
 const resumed=mount({name:'WorkspaceStart',storage:h.storage});
 ok(resumed.text().includes(choice.title),'start draft restores the confirmed material');
 resumed.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();resumed.render();
 eq(resumed.writes[0].body,{text:'按已确认用途整理讲义。',materials:[{id:choice.id,version:4,usage}]},'start sends the exact confirmed usage after a reload');
 eq(resumed.navigations,['#/task/started-ui-task']);eq(resumed.storage.size,0,'acknowledged matching draft is cleared');h.destroy();resumed.destroy();
 const key='poju:task-start:owner-ui:real:prompt',storage=new Map([[key,JSON.stringify({text:'keep prompt',materials:[{...choice,usage:{...usage,scope:'all_tasks'}}],at:Date.now()})]]),bad=mount({name:'WorkspaceStart',storage});
 ok(!bad.text().includes(choice.title),'invalid or widened stored usage is not restored as an authorized selection');eq(bad.find(n=>n.type==='textarea').props.value,'keep prompt');bad.destroy();
 const original={text:'same prompt',materials:[choice],at:Date.now()},changedUsage={...usage,purpose:'另一标签页更正后的用途'},racingStorage=new Map([[key,JSON.stringify(original)]]);
 const race=mount({name:'WorkspaceStart',storage:racingStorage,onWrite:async()=>racingStorage.set(key,JSON.stringify({...original,materials:[{...choice,usage:changedUsage}],at:Date.now()}))});
 race.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();race.render();
 eq(race.writes[0].body.materials[0].usage,usage,'in-flight request keeps its original authorized scope');
 eq(JSON.parse(racingStorage.get(key)).materials[0].usage,changedUsage,'a newer usage declaration is not erased by another tab\'s old acknowledgement');race.destroy();
}
// A partial batch retries only the failed file and preserves successful rows in the same batch.
{
 let fail=true;const h=mount({upload:async({file,state,registered,library})=>{if(file.name==='second.txt'&&fail)throw Error('synthetic local failure');state.materialId='batch-'+file.name;registered(state.materialId);library.materials.push(material(state.materialId));}});
 h.find(n=>n.type==='input'&&n.props.type==='file').props.onChange({currentTarget:{files:[new File(['first'],'first.txt'),new File(['second'],'second.txt')]}});h.render();h.find(n=>n.type==='select').props.onChange({target:{value:'own_work'}});h.render();click(h,'上传');await settleUpload(h);eq(h.uploads.map(x=>x.filename),['first.txt','second.txt']);ok(h.text().includes('first.txt')&&h.text().includes('synthetic local failure'));fail=false;click(h,'上传');await settleUpload(h);eq(h.uploads.map(x=>x.filename),['first.txt','second.txt','second.txt']);ok(h.text().includes('first.txt')&&h.text().includes('second.txt'));eq(h.library.materials.length,2);h.destroy();
}
console.log(JSON.stringify({passed:true,checks,actualReactHandlers:true,realFilesAndHashes:true,transport:'controlled upload and library stubs',nativeBrowser:false,realProviderCalls:0,productionWrites:0}));
