import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {webcrypto} from 'node:crypto';
let checks=0;
const check=(value,message)=>{checks++;if(!value)throw new Error(message);};
const now='2026-11-01T02:00:00.000Z';
const self=(id='self-a',color='#e46e55')=>({id,name:id==='self-a'?'写作的我':'慢一点的我',idea:'保留工作，看看另一种生活',boundaries:['不辞职','不参加小组'],place:'atelier',color,outfit:'simple',position:'door',activity:'rest',sceneNote:'',lastLine:'这是上一次的构想片段。',version:1,paused:false,createdAt:now,updatedAt:now});
const world=(owner='owner-a',gen=1)=>({ownerKey:owner,generation:gen,revision:1,selves:[self(),self('self-b','#659fca')],materials:[],memories:[],events:[],runs:[],drafts:[],ai:{configured:false,model:'gpt-5.4-mini',dailyLimit:50,usedToday:0},sourceCatalog:[]});
const fixtureRun={id:'run-aaaa',selfId:'self-a',kind:'explore',status:'ready',input:'看看书',version:2,index:0,beats:[{actorId:'self-a',action:'read',target:'books',line:'翻开一本书。',reason:'这是构想。',sourceIds:[]}],sceneNote:'',createdAt:now,updatedAt:now,generation:1,operationId:'op-aaaa'};
function harness(){
 let states=[],refs=[],si=0,ri=0,calls=[],confirmResult=true,confirmCalls=0;
 const react={...React,useState(initial){const i=si++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return[states[i],value=>{states[i]=typeof value==='function'?value(states[i]):value;}];},useRef(initial){const i=ri++;if(!(i in refs))refs[i]={current:initial};return refs[i];},useEffect(){},useCallback(fn){return fn;}};
 let responder=async()=>({ok:true,status:200,json:async()=>world()});
 const context={exports:{},require(name){if(name==='react')return react;if(name==='react/jsx-runtime')return ReactJSX;if(name==='./island-scene')return{__esModule:true,default:props=>React.createElement('div',{'data-real-scene':props.selves.length})};if(name==='../lib/world-types')return{PLACE_NAMES:{atelier:'窗边小屋',garden:'林间空地',city:'城市天台'}};if(name.endsWith('.css'))return{};throw new Error('Unexpected dependency '+name);},crypto:webcrypto,Date,URL,Blob,Map,Set,Promise,console,setTimeout,clearTimeout,setInterval,clearInterval,fetch:async(path,options)=>{calls.push({path,body:options?.body?JSON.parse(options.body):undefined,method:options?.method,headers:options?.headers});return responder(path,options);},window:{confirm:()=>{confirmCalls++;return confirmResult;},history:{replaceState(){}}},location:{href:'https://island.invalid/',search:''},localStorage:{getItem(){return null;},setItem(){},removeItem(){}},document:{activeElement:null},};
 context.module={exports:context.exports};
 const source=ts.transpileModule(readFileSync(new URL('./island-app.tsx',import.meta.url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 vm.runInNewContext(source,context,{filename:'island-app.actual.cjs'});
 return{exports:context.exports,calls,getConfirmCalls(){return confirmCalls;},setResponder(fn){responder=fn;},setConfirm(value){confirmResult=value;},render(w=world(),selected='self-a',panel=null,overrides={}){states[0]=w;states[3]=selected;states[4]=panel;for(const[k,v]of Object.entries(overrides))states[Number(k)]=v;si=0;ri=0;return context.exports.default();},renderChild(Component,props,overrides={},reuse=false){if(!reuse){states=[];refs=[];}for(const[k,v]of Object.entries(overrides))states[Number(k)]=v;si=0;ri=0;return Component(props);},html(w,selected,panel,overrides={}){const tree=this.render(w,selected,panel,overrides);return renderToStaticMarkup(tree);},states,refs};
}
import * as ReactJSX from 'react/jsx-runtime';
function find(node,predicate){if(!node)return null;if(Array.isArray(node)){for(const child of node){const value=find(child,predicate);if(value)return value;}return null;}if(typeof node!=='object')return null;if(predicate(node))return node;return find(node.props?.children,predicate);}
function all(node,predicate,out=[]){if(!node)return out;if(Array.isArray(node)){node.forEach(n=>all(n,predicate,out));return out;}if(typeof node!=='object')return out;if(predicate(node))out.push(node);all(node.props?.children,predicate,out);return out;}
const helper=harness().exports;
check(helper.draftStorageKey('a',1,'s')!==helper.draftStorageKey('b',1,'s'),'device draft must isolate owner');
check(helper.draftStorageKey('a',1,'s')!==helper.draftStorageKey('a',2,'s'),'device draft must isolate generation');
check(helper.draftStorageKey('a',1,'s')!==helper.draftStorageKey('a',1,'t'),'device draft must isolate self');
const local={ownerKey:'a',generation:1,selfId:'s',text:'未发送原话',baseVersion:2,operationId:'op-12345678',expiresAt:1000+60000};
check(helper.deviceDraftCanRestore(local,'a',1,'s',1000),'valid pending draft can be offered');
check(!helper.deviceDraftCanRestore(local,'b',1,'s',1000),'another owner cannot restore');
check(!helper.deviceDraftCanRestore(local,'a',2,'s',1000),'new generation cannot restore old text');
check(!helper.deviceDraftCanRestore(local,'a',1,'t',1000),'another self cannot restore');
check(!helper.deviceDraftCanRestore({...local,expiresAt:999},'a',1,'s',1000),'expired device draft cannot restore');
check(!helper.deviceDraftCanRestore({...local,expiresAt:1000+86400011},'a',1,'s',1000),'unbounded local retention rejected');
check(!helper.deviceDraftCanRestore({...local,text:'x'.repeat(8001)},'a',1,'s',1000),'oversized local text rejected');
check(!helper.canApplyScope({ownerKey:'a',generation:1,selfId:'s'},null,'s'),'missing authority rejects callback');
check(helper.canApplyScope({ownerKey:'owner-a',generation:1,selfId:'self-a'},world(),'self-a'),'current same scope accepted');
check(!helper.canApplyScope({ownerKey:'owner-a',generation:1,selfId:'self-a'},world(),'self-b'),'stale self callback rejected');
check(!helper.canApplyScope({ownerKey:'owner-a',generation:1,selfId:'self-a'},world('owner-b'),'self-a'),'stale owner callback rejected');
check(!helper.canApplyScope({ownerKey:'owner-a',generation:1,selfId:'self-a'},world('owner-a',2),'self-a'),'stale generation callback rejected');
check(helper.materialIsAvailable({selfId:'self-a',attached:true},'self-a'),'bound own source available');
check(!helper.materialIsAvailable({selfId:'self-b',attached:true},'self-a'),'other self source excluded');
check(!helper.materialIsAvailable({selfId:'self-a',attached:false},'self-a'),'unlinked source excluded');
{
 const h=harness(),w=world();w.selves=[];const tree=h.render(w,null,null);check(!!find(tree,n=>n.props?.className==='island-welcome'),'new visitor sees world entry, not an auto-open form');check(!find(tree,n=>n.props?.title==='先遇见一个自己'),'new visitor creation sheet remains closed');const html=h.html(w,null,null);check(html.includes('你，还可以'),'world welcome explains possibility');check(html.includes('data-real-scene="0"'),'empty world still renders spatial scene');check(html.includes('AI尚未连接'),'missing provider is visible');check(!html.includes('这是上一次的构想片段'),'empty world has no fabricated reply');check(h.calls.length===0,'render and scene animations make no provider or endpoint requests');
}
{
 const h=harness(),w=world();const html=h.html(w,'self-a',null,{5:true});check(html.includes('上次留下的片段'),'old line is labeled as previous scene');check(html.includes('AI尚未连接'),'provider absence not hidden once self exists');check(html.includes('展开这一幕'),'bounded exploration entry present');check(find(h.render(w,'self-a',null,{5:true}),n=>n.type==='button'&&n.props?.['aria-label']==='对这个自己说话')?.props.disabled===true,'AI send disabled without provider');check(!html.includes('成长评分'),'no growth scoring UI');check(!html.includes('公共试聊'),'old GPT main frame not reused');check(h.calls.length===0,'SSR of own world does not start a run');
}
{
 const h=harness(),w=world();w.runs=[fixtureRun];const html=h.html(w,'self-a',null);check(html.includes('这一幕先停在这里'),'restored ready run does not auto-play');check(html.includes('继续'),'ready run offers explicit resume');check(html.includes('关页不会继续'),'foreground boundary stated');check(h.calls.length===0,'restored render does not advance or call provider');
}
{
 const h=harness(),w=world();const a=h.render(w,'self-a','materials');const sheetA=find(a,n=>n.type?.name==='Sheet');const manualA=find(a,n=>n.type?.name==='ManualMaterial');check(!!manualA,'actual local material editor found');const b=h.render(w,'self-b','materials');const sheetB=find(b,n=>n.type?.name==='Sheet');const manualB=find(b,n=>n.type?.name==='ManualMaterial');check(sheetA.key!==sheetB.key,'same panel A→B remounts sheet');check(manualA.key!==manualB.key,'same panel A→B remounts edit state');let rejected=false;try{await manualA.props.request('/api/materials',{selfId:'self-a'});}catch{rejected=true;}check(rejected&&h.calls.length===0,'old A form cannot POST after B selection');const scopeB=manualB.props.request;h.render(world('owner-b'),'self-b','materials');try{await scopeB('/api/materials',{selfId:'self-b'});rejected=false;}catch{rejected=true;}check(rejected&&h.calls.length===0,'old owner form cannot POST with new live identity');
}
{
 const h=harness(),w=world();const a=h.render(w,'self-a','settings'),editA=find(a,n=>n.type?.name==='SelfEditor');const b=h.render(w,'self-b','settings'),editB=find(b,n=>n.type?.name==='SelfEditor');check(editA.key!==editB.key,'self editor identity includes self and scope');h.render(world('owner-a',2),'self-b','settings');const c=h.render(world('owner-a',2),'self-b','settings'),editC=find(c,n=>n.type?.name==='SelfEditor');check(editB.key!==editC.key,'self editor remounts at generation boundary');
}
{
 const h=harness(),w=world();w.runs=[fixtureRun];h.setResponder(async(path)=>({ok:false,status:503,json:async()=>({error:{code:'storage_unavailable',message:'未停止'}})}));const tree=h.render(w,'self-a','settings'),editor=find(tree,n=>n.type?.name==='SelfEditor');const success=await editor.props.onSave({baseVersion:1,paused:true},'已暂停');check(success===false,'pause is not reported saved when stop fails');check(h.calls.length===1&&h.calls[0].path.endsWith('/stop'),'stop failure prevents subsequent pause PATCH');
}
{
 const h=harness(),w=world();w.runs=[fixtureRun];h.setResponder(async(path)=>path.endsWith('/stop')?{ok:true,status:200,json:async()=>({run:{...fixtureRun,status:'cancelled',version:3}})}:{ok:false,status:409,json:async()=>({error:{code:'version_conflict',message:'版本已变化'}})});const tree=h.render(w,'self-a','settings'),editor=find(tree,n=>n.type?.name==='SelfEditor');const success=await editor.props.onSave({baseVersion:1,paused:true},'已暂停');check(!success,'late life version conflict does not claim pause saved');check(h.calls.length===2&&h.calls[0].path.endsWith('/stop')&&h.calls[1].method==='PATCH','pause obeys stop-then-versioned-patch order');check(h.calls[1].body.baseVersion===1,'caller original life version retained');
}
{
 const h=harness(),w=world();const scene=find(h.render(w,'self-a',null),n=>n.type?.name==='default'||n.props?.onObject&&n.props?.selves);check(!!scene,'world interaction API is present');h.setResponder(async(path)=>({ok:true,status:200,json:async()=>path==='/api/world'?w:{self:{...w.selves[0],position:'seat',activity:'sit',version:2}}}));scene.props.onObject('self-a','move','seat');await new Promise(r=>setTimeout(r,5));check(h.calls[0].body.position==='seat'&&h.calls[0].body.activity==='sit','seat interaction arrives sitting, not permanently walking');
}
{
 const h=harness(),w=world();w.events=[{id:'event-source',selfId:'self-a',type:'user',text:'记住，我暂时不辞职。',fictional:false,createdAt:now}];w.memories=[{id:'memory-one',selfId:'self-a',text:'我暂时不辞职',subject:'self',kind:'preference',sourceEventId:'event-source',active:true,version:2,createdAt:now}];const tree=h.render(w,'self-a','memories'),editor=find(tree,n=>n.type?.name==='MemoryEditor');const calls=[];const child=h.renderChild(editor.type,{...editor.props,request:async(path,body,method)=>{calls.push({path,body,method});return{};},refresh:async()=>w,emit(){},onDirty(){}},{0:'我暂时不辞职。',1:'self',2:'preference',3:'event-source',5:w.memories[0]});const form=find(child,n=>n.type==='form');await form.props.onSubmit({preventDefault(){}});check(calls.length===1&&calls[0].method==='PATCH','editing uses same memory PATCH');check(!('selfId'in calls[0].body)&&!('sourceEventId'in calls[0].body),'editing cannot rewrite immutable source or self');check(calls[0].body.text==='我暂时不辞职。','explicit negation text preserved by client');check(calls[0].body.baseVersion===2,'memory editing submits original base version');
}

{
 const h=harness(),w=world();const treeA=h.render(w,'self-a','materials'),oldManual=find(treeA,n=>n.type?.name==='ManualMaterial');const sceneA=find(treeA,n=>n.props?.onSelect&&n.props?.selves);sceneA.props.onSelect('self-b');const treeB=h.render(w,'self-b','materials'),sceneB=find(treeB,n=>n.props?.onSelect&&n.props?.selves);sceneB.props.onSelect('self-a');h.render(w,'self-a','materials');let blocked=false;try{await oldManual.props.request('/api/materials',{selfId:'self-a'});}catch{blocked=true;}check(blocked&&h.calls.length===0,'A→B→A cannot revive old A form request');check(!helper.canApplyScope({ownerKey:'owner-a',generation:1,selfId:'self-a',serial:0},w,'self-a',2),'visit epoch is part of supported scope contract');
}
{
 const h=harness(),w=world();w.ai.configured=true;let release;h.setResponder(async(path)=>path==='/api/runs'?await new Promise(r=>{release=r;}):{ok:true,status:200,json:async()=>w});const a=h.render(w,'self-a',null,{5:true,13:'原来的输入'}),form=find(a,n=>n.type==='form');form.props.onSubmit({preventDefault(){}});check(h.calls.length===1&&h.calls[0].path==='/api/runs','real client handler starts one run');find(a,n=>n.props?.onSelect&&n.props?.selves).props.onSelect('self-b');const b=h.render(w,'self-b',null);find(b,n=>n.props?.onSelect&&n.props?.selves).props.onSelect('self-a');h.render(w,'self-a',null,{5:true,13:'回来以后新写的输入'});release({ok:true,status:200,json:async()=>({run:fixtureRun})});await new Promise(r=>setTimeout(r,15));check(h.states[13]==='回来以后新写的输入','late A reply after ABA cannot clear new input');check(h.states[11]===null,'late A reply after ABA cannot auto-start playback');check(!h.calls.some(c=>c.path==='/api/drafts'),'late A reply cannot dispatch a draft clear');
}
{
 const h=harness(),w=world();const m={id:'material-a',selfId:'self-a',title:'一份资料',text:'内容',origin:'owner_note',attitude:'reference',notes:'原说明',attached:true,version:1,createdAt:now};w.materials=[m];const parent=h.render(w,'self-a','materials'),card=find(parent,n=>n.type?.name==='MaterialCard');const saves=[];const props={...card.props,onChange:async changes=>{saves.push(changes);return false;},onDirty(){}};let child=h.renderChild(card.type,props);const input=find(child,n=>n.type==='textarea');input.props.onChange({target:{value:'本地尚未保存的说明'}});child=h.renderChild(card.type,{...props,material:{...m,notes:'另一处更新的说明',version:2}},{},true);const save=find(child,n=>n.type?.name==='ActionButton'&&n.props?.children==='保存说明');await save.props.onClick();check(saves[0].baseVersion===1,'dirty material note retains version at first edit, not newer remote version');check(saves[0].notes==='本地尚未保存的说明','remote update does not erase local note');check(!!find(child,n=>n.props?.className==='island-inline-error'),'different newer source version has visible conflict/reload route');
}
{
 const h=harness(),w=world(),beat={actorId:'self-b',action:'look',target:'window',line:'这是另一个自己的回答。',reason:'各自保留不同限制。',sourceIds:[]};const tree=h.render(w,'self-a',null,{5:true,10:beat});const line=find(tree,n=>n.props?.className==='island-current-line'),speaker=find(line,n=>n.props?.className==='island-line-speaker');check(speaker.props.children.includes('慢一点的我'),'duet B line is attributed to B, even in A recipient note');const html=h.html(w,'self-a',null,{5:true,10:beat});check(html.includes('这是另一个自己的回答。'),'accepted actual speaker text stays intact');
}
{
 const h=harness(),w=world();w.ai.configured=true;const old={...fixtureRun,id:'search-old',selfId:'',kind:'search',status:'completed'},current={...old,id:'search-new',status:'planning'};let release;h.setResponder(async(path)=>path==='/api/search'?await new Promise(r=>{release=r;}):{ok:true,status:200,json:async()=>w});const tree=h.render(w,'self-a','search',{27:'公开材料',28:old,29:true});const form=find(tree,n=>n.type==='form');const pending=form.props.onSubmit({preventDefault(){}});check(h.states[28]===null,'new search clears previous completed display while request pending');w.runs=[current];const during=h.render(w,'self-a','search'),result=find(during,n=>n.type?.name==='SearchResult');check(result.props.run.id==='search-new','current planning search has its stop control, not stale old result');release({ok:true,status:200,json:async()=>({run:{...current,status:'cancelled'}})});await pending;
}

{
 const h=harness(),w=world();w.selves[0].previous={name:'旧名字',idea:'旧构想',boundaries:[],place:'garden'};const tree=h.render(w,'self-a','settings'),editor=find(tree,n=>n.type?.name==='SelfEditor'),writes=[];const props={...editor.props,onSave:async(changes)=>{writes.push(changes);return true;},onDirty(){}};h.setConfirm(false);let child=h.renderChild(editor.type,props,{0:'尚未保存的新名字'});find(child,n=>n.type?.name==='ActionButton'&&n.props?.children==='先停在这里').props.onClick();check(writes.length===0,'cancel unsaved-discard confirmation prevents pause POST');find(child,n=>n.type?.name==='ActionButton'&&n.props?.children==='撤回上次调整').props.onClick();check(writes.length===0,'cancel unsaved-discard confirmation prevents undo POST');check(find(child,n=>n.type==='input')?.props.value==='尚未保存的新名字','cancel keeps unsaved life fields');check(h.getConfirmCalls()===2,'both dirty actions require explicit discard choice');h.setConfirm(true);find(child,n=>n.type?.name==='ActionButton'&&n.props?.children==='先停在这里').props.onClick();check(writes.length===1&&writes[0].paused===true&&writes[0].baseVersion===1,'explicit discard permits only intended versioned pause');h.setConfirm(false);child=h.renderChild(editor.type,props);find(child,n=>n.type?.name==='ActionButton'&&n.props?.children==='先停在这里').props.onClick();check(writes.length===2&&h.getConfirmCalls()===3,'unchanged form pauses without unnecessary confirmation');
}

{
 const h=harness(),w=world();const oldTree=h.render(w,'self-a','materials'),oldManual=find(oldTree,n=>n.type?.name==='ManualMaterial');
 const restored=world();restored.selves[0]={...restored.selves[0],version:3,lifecycleVersion:2};
 const freshTree=h.render(restored,'self-a','materials'),freshManual=find(freshTree,n=>n.type?.name==='ManualMaterial');let blocked=false;
 try{await oldManual.props.request('/api/materials',{selfId:'self-a',title:'旧文件回调',text:'旧输入'});}catch{blocked=true;}
 check(blocked&&h.calls.length===0,'trash→restore same ID cannot revive an old /island material form');
 check(oldManual.key!==freshManual.key,'same ID new lifecycle remounts its editors');
 h.setResponder(async()=>({ok:true,status:200,json:async()=>({material:{id:'new-material'}})}));await freshManual.props.request('/api/materials',{selfId:'self-a',title:'新输入',text:'明确新材料'});
 check(h.calls.length===1,'current restored lifecycle can perform a deliberate new mutation');
 check(JSON.parse(h.calls[0].headers['X-Island-Self-Lifecycle'])['self-a']===2,'mutation header binds current captured lifecycle');
 check(!helper.canApplyScope({ownerKey:'owner-a',generation:1,selfId:'self-a',lifecycleVersion:0},restored,'self-a'),'same ID old lifecycle is not the restored scope');
 check(helper.canApplyScope({ownerKey:'owner-a',generation:1,selfId:'self-a',lifecycleVersion:2},restored,'self-a'),'current restored lifecycle scope is valid');
}

{
 const old={...local,ownerKey:'owner-a',selfId:'self-a',expiresAt:Date.now()+60000};
 check(!helper.deviceDraftCanRestore(old,'owner-a',1,'self-a',Date.now(),2),'pre-trash device text is not eligible after restore');
 check(helper.deviceDraftCanRestore({...old,lifecycleVersion:2},'owner-a',1,'self-a',Date.now(),2),'restored lifecycle may recover only its own new device text');
 const w=world(),trashed={...w.selves[0],trashedAt:now,lifecycleVersion:1};w.selves=w.selves.filter(s=>s.id!==trashed.id);w.trashedSelves=[trashed];
 const h=harness(),html=h.html(w,'self-b',null);check(html.includes('data-real-scene="1"'),'legacy scene only receives active selves, not trash');
 check(JSON.parse(helper.lifecycleRequestHeader(w))['self-a']===1,'request snapshot includes trash epoch without reactivating it');
}
{
 const h=harness(),w=world();w.ai.configured=true;let release;
 h.setResponder(async(path)=>path==='/api/runs'?await new Promise(r=>{release=r;}):{ok:true,status:200,json:async()=>w});
 const before=h.render(w,'self-a',null,{5:true,13:'发送前原句'}),pending=find(before,n=>n.type==='form').props.onSubmit({preventDefault(){}});
 check(h.calls.length===1,'pre-delete run was actually sent once');
 const restored=world();restored.ai.configured=true;restored.selves[0]={...restored.selves[0],lifecycleVersion:2,version:3};
 h.render(restored,'self-a',null,{5:true,13:'恢复后新输入'});release({ok:true,status:200,json:async()=>({run:fixtureRun})});await pending;await new Promise(r=>setTimeout(r,5));
 check(h.states[13]==='恢复后新输入','late reply for old lifecycle cannot clear restored input');
 check(h.states[11]===null,'late reply for old lifecycle cannot start playback');
 check(!h.calls.some(c=>c.path==='/api/drafts'||c.path.endsWith('/advance')),'late reply cannot write draft or advance after restore');
}
{
 const h=harness(),w=world();const old=h.render(w,'self-a','materials',{5:true,10:{line:'旧片段'},11:'old-run',12:fixtureRun,13:'旧输入'}),manual=find(old,n=>n.type?.name==='ManualMaterial');
 const restored=world();restored.selves[0]={...restored.selves[0],lifecycleVersion:2,version:3};
 h.setResponder(async()=>({ok:true,status:200,json:async()=>restored}));await manual.props.refresh();
 check(h.states[3]===null,'fresh lifecycle invalidates old selected-self lease');
 check(h.states[5]===false&&h.states[10]===null&&h.states[11]===null&&h.states[12]===null,'refresh removes old chat/playback/scene overrides');
 check(h.states[13]===''&&h.states[15]===null,'refresh clears old visible input and recovery offer, not server records');
}

{
 const h=harness(),w=world();w.sourceCatalog=[{id:'source-one',title:'合成来源',author:'测试',url:'https://example.invalid/source',excerpt:'片段',summary:'说明',limits:'仅测试',kind:'original_excerpt',readScope:'合成文字'}];
 const tree=h.render(w,'self-a','materials'),oldAdd=find(tree,n=>n.type?.name==='ActionButton'&&n.props?.children==='放进这个书架');
 const restored=world();restored.sourceCatalog=w.sourceCatalog;restored.selves[0]={...restored.selves[0],lifecycleVersion:2,version:3};h.render(restored,'self-a','materials');await oldAdd.props.onClick();
 check(h.calls.length===0,'old root-level source-add handler cannot borrow restored lifecycle authorization');
}
{
 const h=harness(),w=world();let release;h.setResponder(async(path)=>path==='/api/drafts'?await new Promise(r=>{release=r;}):{ok:true,status:200,json:async()=>w});
 const tree=h.render(w,'self-a',null,{5:true});find(tree,n=>n.type==='textarea'&&n.props?.['aria-label']==='对这个自己说的话').props.onChange({target:{value:'删除前尚未确认草稿'}});
 await new Promise(r=>setTimeout(r,680));check(h.calls.length===1&&h.calls[0].path==='/api/drafts','draft request was already in flight before lifecycle changed');
 const restored=world();restored.selves[0]={...restored.selves[0],lifecycleVersion:2,version:3};restored.drafts=[{selfId:'self-a',text:'恢复后的服务器草稿',version:3,updatedAt:now}];h.render(restored,'self-a',null,{5:true,13:'恢复后的新输入'});
 release({ok:true,status:200,json:async()=>({draft:{selfId:'self-a',text:'删除前尚未确认草稿',version:1,updatedAt:now}})});await new Promise(r=>setTimeout(r,10));
 check(h.states[0].drafts[0].text==='恢复后的服务器草稿'&&h.states[0].drafts[0].version===3,'late old draft ACK cannot merge over restored server state');
 check(h.states[13]==='恢复后的新输入'&&h.states[15]===null,'late old draft ACK cannot clear new input or offer stale recovery');
}
console.log(JSON.stringify({passed:true,checks,scope:'Actual client helpers, controlled React hooks/JSX handlers and SSR; not browser/provider/production evidence'}));
