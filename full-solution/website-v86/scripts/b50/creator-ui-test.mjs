// Component event/state regression, not a browser or a claim of real-user usability. Execute the actual TSX with a
// small hook host and isolated I/O; exercise source selection, previews, lost responses, and reuse entry points.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {z} from 'zod';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(JSON.parse(JSON.stringify(a)),b,m);checks++;};const ok=(a,m)=>{assert.ok(a,m);checks++;};
async function waitFor(condition,message){
 const deadline=Date.now()+5000;
 while(!condition()){
  if(Date.now()>=deadline)assert.fail(message);
  await new Promise(resolve=>setTimeout(resolve,5));
 }
}
function catalogueRows(props){
 const faculty={kind:'jp_faculty',id:'faculty-1',rev:7,data:{name:'先生',university:'大学',skill:{}}};
 const withoutSkill={...faculty,id:'faculty-2',data:{...faculty.data,skill:null}};
 const module={exports:{}},jsx=(type,props)=>({type,props});
 const source=readFileSync(new URL('../../components/unified/u-japan.tsx',import.meta.url),'utf8');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{
  module,exports:module.exports,URLSearchParams,require(name){
   if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};
   if(name==='react')return{useState:v=>[v,()=>{}],useRef:v=>({current:v}),useEffect:()=>{}};
   if(name.endsWith('poju-i18n'))return{t:k=>k,keep:k=>k,currentLang:()=>'zh'};
   if(name.endsWith('u-catalogue-discovery-state'))return{useCatalogueDiscoveryState:initial=>[initial,()=>{}]};
   if(name.endsWith('u-catalogue-query'))return{useCatalogueQuery:path=>({data:path.startsWith('/ref/search?')?{total:2,items:[faculty,withoutSkill]}:null})};
   if(name.endsWith('u-faculty-detail'))return{facultyField:()=>({lang:'ja',text:''})};
   return{};
  }
 });
 const nodes=tree=>tree==null||typeof tree!=='object'?[]:Array.isArray(tree)?tree.flatMap(nodes):[tree,...nodes(tree.props?.children)];
 return nodes(module.exports.Finder({...props,initialKind:'jp_faculty'}))
  .filter(node=>node.type?.name==='ResultItem')
  .map(row=>nodes(row.type(row.props)).find(node=>node.type==='button'&&node.props.children===props.label));
}
function harness({view=null,dropCreate=false,holdCreate=false}={}){
 const states=[],refs=[],slots=[],effects=[];let si=0,ri=0,ei=0,tree;
 const store=new Map(),localStorage={get length(){return store.size;},key:i=>[...store.keys()][i]??null,getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const calls=[],uploads=[],results=[],opened=[],held=[],sources=new Map(),timers=new Map();let timerId=0,id=0,created=0,dropped=false;
 const jsx=(type,props)=>({type,props:props??{}});
 const react={useState(initial){const n=si++;if(!(n in states))states[n]=typeof initial==='function'?initial():initial;return[states[n],next=>{states[n]=typeof next==='function'?next(states[n]):next;}];},useRef(initial){const n=ri++;return refs[n]??=( {current:initial});},useEffect(fn,deps){const n=ei++,old=slots[n];if(!old||deps.some((value,i)=>!Object.is(value,old.deps[i])))effects.push({n,fn,deps});}};
 const api={localDraftScope:(kind,id)=>'owner:real:'+kind+':'+id,newKey:()=>crypto.randomUUID(),ownMaterials:list=>list,useU:path=>({data:path==='/materials'?{materials:[]}:view,error:null,reload:async()=>{}}),async uploadFile(file,license,extract,state){state.key??=crypto.randomUUID();state.materialId??='m'+(++id);const material={id:state.materialId,title:file.name.replace(/\.[^.]+$/,''),license,mime:file.type,parse:{state:'parsed',chars:file.size,truncated:false}};sources.set(material.id,{material,text:await file.text()});uploads.push({file,license,state});return{material};},async importFromUrl(){throw Error('not used');},async u(method,path,body,options){calls.push({method,path,body,options});if(method==='GET'&&path.startsWith('/skills/creation-status?'))return{state:'committed',skillId:'saved-1',available:true,createdAt:'2026-11-19'};if(method==='GET')return sources.get(path.match(/\/materials\/([^?]+)/)?.[1]);if(path==='/skills/drafts'){const key=options.idem;const prior=calls.slice(0,-1).find(call=>call.path===path&&call.options?.idem===key);if(!prior)created++;if(holdCreate)await new Promise(resolve=>held.push(resolve));if(dropCreate&&!dropped){dropped=true;throw Object.assign(Error('response lost'),{code:'NETWORK',status:0});}return{skillId:'saved-'+created};}throw Error('unexpected call '+path);}};
 const Finder=function Finder(){};const Stub=function Stub(){};
 const module={exports:{}};
 const context={module,exports:module.exports,File,URL,URLSearchParams,TextEncoder,Date,crypto,Error,Uint8Array,JSON,Set,Map,localStorage,setInterval:fn=>{timers.set(++timerId,fn);return timerId;},clearInterval:key=>timers.delete(key),require(name){if(name==='zod')return{z};if(name.endsWith('creator-creation-recovery')){const mod={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../components/products/creator-creation-recovery.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{...context,module:mod,exports:mod.exports});return mod.exports;}if(name==='react')return react;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};if(name.endsWith('poju-i18n'))return{t:(value,vars={})=>value.replace(/\{(\w+)\}/g,(_,key)=>String(vars[key]??'{'+key+'}')),tx:value=>value};if(name.endsWith('u-api'))return api;if(name.endsWith('u-kit'))return{ErrorBox:Stub,Loading:Stub};if(name.endsWith('u-studio'))return{GithubImport:Stub,ImportPreview:Stub};if(name.endsWith('u-japan'))return{Finder};if(name.endsWith('u-shell'))return{extractUpload:async()=>null,UPLOAD_ACCEPT:'.pdf,.docx,.txt,.md,.json'};if(name.endsWith('file-text'))return{extractPdfDocument:async()=>{throw Error('not used');}};throw Error('unexpected import '+name);}};
 const source=readFileSync(new URL('../../components/products/creator-intake.tsx',import.meta.url),'utf8');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,context);
 const props={skills:[{id:'own-skill',title:'自己的方法',state:'draft',latestVersion:null}],onDone:result=>results.push(result),onOpen:key=>opened.push(key)};
 const render=(name='CreatorIntake',extra={})=>{si=ri=ei=0;effects.length=0;tree=module.exports[name]({...props,...extra});for(const {n,fn,deps}of effects){slots[n]?.cleanup?.();slots[n]={deps,cleanup:fn()};}return tree;};
 function walk(node,predicate,hidden=false){if(!node||typeof node!=='object')return null;if(Array.isArray(node)){for(const child of node){const found=walk(child,predicate,hidden);if(found)return found;}return null;}if(node.props?.hidden&&!hidden)return null;if(predicate(node))return node;return walk(node.props?.children,predicate,hidden);}
 const text=node=>node==null?'':typeof node!=='object'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.props?.children);
 const find=predicate=>{const found=walk(tree,predicate);assert.ok(found,'expected element');return found;};
 const button=label=>find(node=>node.type==='button'&&text(node)===label);
 const input=id=>find(node=>node.props?.id===id);
 return{render,find,button,input,text,calls,uploads,results,opened,held,timers,get created(){return created;},get states(){return states;},cleanup(){for(const slot of slots)slot?.cleanup?.();}};
}
{
 const h=harness({dropCreate:true});h.render();
 ok(h.input('creator-skill-title').props.value==='','creation starts without requiring a title');
 ok(h.button('保存为 Skill 草稿').props.disabled,'save waits for a readable source');
 const picker=h.find(node=>node.type==='input'&&node.props.type==='file');
 ok(picker.props.multiple&&picker.props.accept.includes('.pdf'),'a real multiple-file picker is wired');
 const file=new File(['# 步骤\n1. 找出事实。\n2. 核对来源。'],'教材.md',{type:'text/markdown'});
 picker.props.onChange({target:{files:[file],value:'selected'}});
 await waitFor(()=>{h.render();return !h.button('保存为 Skill 草稿').props.disabled;},'the uploaded source should finish parsing');
 eq(h.uploads.length,1,'choosing a source uploads the selected file');
 eq(h.uploads[0].license,'unknown','reading a file does not invent a rights claim');
 ok(!h.button('保存为 Skill 草稿').props.disabled,'read source can create a draft without a typed title');
 const firstSave=h.button('保存为 Skill 草稿').props.onClick();const doubleClick=h.button('保存为 Skill 草稿').props.onClick();await Promise.all([firstSave,doubleClick]);h.render();
 eq(h.created,1,'rapid double click creates only once');
 eq(h.results,[],'lost acknowledgement is not presented as confirmed success');
 ok(h.button('确认上次创建结果'),'uncertain result has an explicit recovery action');
 h.button('确认上次创建结果').props.onClick();await waitFor(()=>h.results.length===1,'the saved draft should be recovered');h.render();
 eq(h.created,1,'recovery does not create a second draft');
 eq(h.results,[{skillId:'saved-1'}],'recovery returns the original draft');
 const writes=h.calls.filter(call=>call.method==='POST');
 eq(writes.map(call=>call.options.idem),[writes[0].options.idem],'recovery only checks the original receipt and never POSTs');
 ok(h.button('保存为 Skill 草稿').props.disabled,'successful creation clears the selection to prevent accidental duplication');
 h.cleanup();
}
{
 const h=harness();h.render();h.button('粘贴文字').props.onClick();h.render();
 h.input('creator-source-text').props.onChange({target:{value:'x'.repeat(200001)}});h.render();h.button('添加这段文字').props.onClick();h.render();
 eq(h.input('creator-source-text').props.value.length,200001,'oversized pasted text is retained on validation failure');
 eq(h.uploads.length,0,'invalid paste is not uploaded');
 h.button('使用已有 Skill').props.onClick();h.render();
 const finder=h.find(node=>node.type?.name==='Finder');
 ok(finder.props.library&&finder.props.pickSkill&&finder.props.allowFaculty&&!finder.props.allowDirectoryChoice,'embedded catalogue selects actionable university/lab/faculty Skills');
 const [choose,unavailable]=catalogueRows(finder.props);
 ok(choose,'actual catalogue row exposes the author’s selection button');
 ok(!unavailable,'a reference without an attached Skill cannot become a draft');
 await choose.props.onClick();h.render();
 eq(h.calls.find(call=>call.method==='POST').body.ref,{kind:'jp_faculty',id:'faculty-1',rev:7},'catalogue reuse pins the revision the user chose');
 h.button('我的 Skill').props.onClick();h.render();h.button('继续编辑').props.onClick();
 eq(h.opened,['own-skill'],'existing Skill can be reopened directly');
 await h.button('复制为新草稿').props.onClick();
 const copy=h.calls.filter(call=>call.method==='POST').at(-1);
 eq([copy.body.from,copy.body.sourceSkillId],['copy','own-skill'],'copy is connected to the selected original');h.cleanup();
}
{
 const h=harness({view:{skill:{draft:{title:'导入的笔记',description:'',steps:[{id:'empty',instruction:''}],materials:[]}},materials:[{id:'m1',title:'笔记'}],upstream:null}});
 let previewed=0;const tree=h.render('CreatedSkillReview',{result:{skillId:'draft-1'},onOpen:()=>{},onPreview:()=>previewed++,onClose:()=>{}});
 ok(h.text(tree).includes('0 个指导步骤'),'empty placeholders are not counted as guidance');
 ok(h.text(tree).includes('还没有可用的指导步骤'),'missing steps are stated in the result');
 h.button('学生视角预览').props.onClick();eq(previewed,1,'saved draft has a direct student-preview action');h.cleanup();
}
{
 const h=harness({holdCreate:true});h.render();
 h.find(node=>node.type==='input'&&node.props.type==='file').props.onChange({target:{files:[new File(['source text'],'delayed.txt')],value:'selected'}});
 await waitFor(()=>{h.render();return !h.button('保存为 Skill 草稿').props.disabled;},'the source should be ready to save');
 const saving=h.button('保存为 Skill 草稿').props.onClick();
 await waitFor(()=>h.held.length===1,'the draft creation should reach the server');
 eq(h.held.length,1,'creation is actually pending at unmount');
 h.cleanup();h.held[0]();await saving;
 eq(h.results,[],'late result from an unmounted scope cannot replace the active page');
}
// A draft preview and a trial/release deep link must retain the same method ID. Merely opening any of
// these pages cannot publish, grant or test a method. Trace the production TeachView branch to its page.
{
 const source=readFileSync(new URL('../../components/products/teach-product.tsx',import.meta.url),'utf8');
 const mod={exports:{}}, reads=[];
 const skill={id:'method-1',draft:{title:'课件',steps:[{instruction:'核对原句。'}]}};
 let response={data:{skill},error:null};
 function MethodDelivery(){} function StudentView(){}
 const api={localDraftScope:(kind,id)=>kind+':'+id,useU:path=>{reads.push(path);return response;}};
 const jsx=(type,props)=>({type,props});
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,
  {module:mod,exports:mod.exports,require:name=>name==='react/jsx-runtime'?{jsx,jsxs:jsx}:name.endsWith('poju-i18n')?{t:k=>k}:name.endsWith('u-api')?api:name.endsWith('u-method-delivery')?{MethodDelivery}:name.endsWith('u-studio-guide')?{StudentView}:{}});
 const visit=hash=>mod.exports.TeachView({hash,go:()=>{}});
 for(const part of ['trials','release','feedback']){
  const page=visit('#/studio/method-1/delivery/'+part);
  ok(page.type===MethodDelivery,'restore the existing delivery workspace');eq([page.props.id,page.props.initialPart],['method-1',part],'refresh restores the exact author stage');
 }
 const flat=node=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(flat):[node,...flat(node.props?.children)];
 const preview=visit('#/studio/method-1/preview');
 const tree=flat(preview.type(preview.props));
 const student=tree.find(n=>n.type===StudentView);
 ok(student.props.draft===skill.draft&&student.props.savedOnly,'preview uses the actual saved draft for this method');
 ok(tree.some(n=>n.props.href==='#/studio/method-1/delivery/trials'),'same saved method goes directly into actual trial');
 response={data:{skill:{...skill,id:'different-method'}},error:null};
 ok(!flat(preview.type(preview.props)).some(n=>n.type===StudentView),'reject stale method data on a new preview');
 eq(reads,['/skills/method-1','/skills/method-1'],'preview only reads the requested method');
}
console.log(JSON.stringify({passed:true,checks,browserAutomation:false,productionWrites:0,realProviderCalls:0,networkRequests:0}));
