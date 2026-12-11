import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import { webcrypto } from 'node:crypto';
import { createRequire } from 'node:module';
const requireNode = createRequire(import.meta.url), root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const eq = (a,b,m) => { assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)),m); checks++; };
const ok = (v,m) => { assert.ok(v,m); checks++; };
const stamp = '2026-11-02T00:00:00.000Z', hash = 'a'.repeat(64), hash2 = 'b'.repeat(64);
const packageId = 'skillpack-' + hash;
const self = (id, lifecycleVersion = 0) => ({id,name:'合成分身'+id,lifecycleVersion,idea:'合成，不是本人经历',version:3});
const world = () => ({ownerKey:'skill-ui-synthetic-owner',generation:2,revision:1,selves:[self('A'),self('B')],drafts:[{selfId:'A',text:'聊天草稿和附件保持原样',version:4}],materials:[],events:[],runs:[],workspaces:[],ai:{configured:true,model:'synthetic',usedToday:0,dailyLimit:50}});
const method = {id:'method-one',name:'澄清与比较',description:'先询问必要条件',appliesTo:'需比较选择时',inputs:'本人明确提供的条件',steps:['列出问题','比较限制'],output:'有依据的比较',limits:'不保证决定',sourceIds:[],dependencies:['conversation'],needsUserMaterial:false};
const content = (name='合成现成方法') => ({name,description:'合成方法说明',audience:'需要澄清问题的人',creatorName:'外部原作者',sources:[],sharedSourceIds:[],methods:[method],priceYen:0,license:'Apache-2.0；保留署名'});
const entry = (id='entry-one') => ({id,revision:'fixed-revision-1',name:id==='entry-one'?'合成现成方法':'合成另一个方法',description:'免费文字方法，由本人明确选择',category:'表达协作',creatorName:'外部原作者',methods:[method],sourceUrl:'https://example.org/source/SKILL.md',license:'Apache-2.0',rightsNotice:'保留原作者署名和许可证，不代表本人原创',limits:'仅对话与已确认文字；不连接外部账户',contentHash:hash});
const release = () => ({id:'release-one',number:1,visibility:'private',hash,content:content(),createdAt:stamp});
const pack = (id=packageId) => ({id,content:content(),version:1,releases:[release()],createdAt:stamp,updatedAt:stamp});
const grant = () => ({id:'grant-one',packageId,releaseId:'release-one',mode:'free',version:1,createdAt:stamp});
const binding = (selfId='A',patch={}) => ({id:'binding-one',selfId,packageId,releaseId:'release-one',grantId:'grant-one',enabled:true,version:4,createdAt:stamp,updatedAt:stamp,...patch});
const library = (bindings=[]) => ({packages:[pack()],grants:[grant()],bindings,reviews:[],creator:null});
const installed = () => ({package:pack(),release:release(),grant:grant(),binding:binding()});
const imported = parsedContent => ({package:{...pack('imported-private'),content:parsedContent,releases:[]}});
const receipt = {generation:2,operationId:'fixed-skill-ui-operation',requestHash:hash};
function all(n,p,out=[]){if(!n)return out;if(Array.isArray(n)){for(const c of n)all(c,p,out);return out;}if(typeof n!=='object')return out;if(p(n))out.push(n);all(n.props?.children,p,out);return out;}
const find=(n,p)=>all(n,p)[0], text=n=>n==null||typeof n==='boolean'?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const button=(t,label)=>find(t,n=>n.type==='button'&&text(n)===label);
const field=(t,label)=>{const n=find(t,n=>n.type==='label'&&all(n,x=>x.type==='span'&&text(x)===label).length);return find(n,x=>['input','textarea','select'].includes(x.type));};
const checkbox=(t,label)=>find(find(t,n=>n.type==='label'&&text(n).includes(label)),n=>n.type==='input'&&n.props.type==='checkbox');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const flush=()=>new Promise(setImmediate);
// Actual component handlers/hooks and parser modules with explicitly synthetic
// transports. This harness never opens the site, fetches upstream or calls AI.
function harness(sharedSession=new Map()){
 const states=[],refs=[],effects=[],callbacks=[],pendingEffects=[],session=sharedSession,calls=[],mutations=[],uses=[],creators=[];
 let si=0,ri=0,ei=0,ci=0,confirmAnswer=true,confirmations=0;
 let requestImpl=async path=>path==='/api/capabilities/skill-library'?{entries:[entry(),entry('entry-two')]}:path==='/api/capabilities'?library():{};
 let mutationImpl=async (path,body)=>path.endsWith('/install')?installed():imported((await load(resolve(root,'lib/skill-import.ts')).previewSkillImport(body.input)).content);
 const request=async(path,...args)=>{calls.push({path,args});return requestImpl(path,...args);};
 const mutation=async(path,body,method)=>{mutations.push({path,body,method});return mutationImpl(path,body,method);};
 const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
 const react={...React,useState(initial){const i=si++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return[states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef(initial){const i=ri++;if(!(i in refs))refs[i]={current:initial};return refs[i];},useCallback(fn,deps){const i=ci++,old=callbacks[i];if(!old||!same(old.deps,deps))callbacks[i]={fn,deps};return callbacks[i].fn;},useEffect(fn,deps){const i=ei++,old=effects[i];if(!old||!same(old.deps,deps)){effects[i]={deps};pendingEffects.push(()=>{old?.cleanup?.();effects[i].cleanup=fn();});}}};
 const listeners=new Map();
 const context={console,crypto:webcrypto,TextEncoder,TextDecoder,structuredClone,Date,Map,Set,Promise,URL,URLSearchParams,JSON,Object,Blob,setTimeout,clearTimeout,sessionStorage:{getItem:k=>session.get(k)??null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},window:{addEventListener:(name,fn)=>{if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},removeEventListener:(name,fn)=>listeners.get(name)?.delete(fn)},document:{querySelector:()=>null,addEventListener(){},removeEventListener(){},activeElement:null},confirm:()=>{confirmations++;return confirmAnswer;}};
 const cache=new Map();
 function load(file){file=resolve(file);if(cache.has(file))return cache.get(file);const out={exports:{}};const c={...context,exports:out.exports,module:out};c.require=name=>{if(name==='react')return react;if(name==='react/jsx-runtime')return JSX;if(name.endsWith('.css'))return{};if(name.startsWith('.')){let p=resolve(dirname(file),name);if(!extname(p)){if(existsSync(p+'.ts'))p+='.ts';else if(existsSync(p+'.tsx'))p+='.tsx';}return load(p);}return requireNode(name);};cache.set(file,out.exports);vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,c);return out.exports;}
 const m=load(resolve(root,'components/skill-library-workspace.tsx')),Component=m.SkillLibrarySession??m.SkillLibraryWorkspace??m.default;
 let props={world:world(),actor:self('A'),request,mutation,onUse:focus=>uses.push(focus),onCreator:id=>creators.push(id)};
 function render(next={}){props={...props,...next};si=ri=ei=ci=0;return Component(props);}
 async function runEffects(){while(pendingEffects.length)pendingEffects.shift()();await flush();}
 async function mount(next={}){render(next);await runEffects();return render();}
 return{render,mount,effects:runEffects,states,refs,calls,mutations,uses,creators,session,props:()=>props,setRequest:fn=>requestImpl=fn,setMutation:fn=>mutationImpl=fn,setConfirm:v=>confirmAnswer=v,confirmations:()=>confirmations,unmount(){for(const e of effects)e?.cleanup?.();},load};
}
const md = `---
name: synthetic-import
 description: 用于合成比较的文字方法
license: Apache-2.0
---
# 合成比较方法
先询问本人的问题，再比较已确认条件。考虑不是决定。
`;
const validMd = md.replace(' description:', 'description:');
const openEntry = async h => {let t=await h.mount();all(t,n=>n.type==='button'&&text(n)==='查看方法与许可')[0].props.onClick();return h.render();};
const reviewEntry = (h,t) => {checkbox(t,'我已核对来源、许可和当前分身').props.onChange({target:{checked:true}});return h.render();};
const openImport = async h => {let t=await h.mount();button(t,'导入外部Skill').props.onClick();return h.render();};
function fillImport(h,t,markdown=validMd){
 field(t,'Skill原文（可直接粘贴SKILL.md）').props.onChange({target:{value:markdown}});
 field(t,'来源网址（仅记录，不读取网页）').props.onChange({target:{value:'https://example.org/synthetic/SKILL.md'}});
 field(t,'来源版本或提交编号').props.onChange({target:{value:'fixed-synthetic-revision'}});
 field(t,'原作者或机构').props.onChange({target:{value:'合成原作者'}});
 field(t,'原许可名称').props.onChange({target:{value:'Apache-2.0'}});
 return h.render();
}
async function previewImport(h,t){await button(t,'预览方法、原文与缺项').props.onClick();await flush();return h.render();}
function confirmImport(h,t){checkbox(t,'我有权制作这份私密副本').props.onChange({target:{checked:true}});return h.render();}

// Discovery is read-only and author/source/license information is visible
// before an explicit current-self authorization.
const browse=harness();let t=await browse.mount();
ok(browse.calls.some(c=>c.path==='/api/capabilities/skill-library'));
eq(browse.mutations.length,0);eq(browse.uses.length,0);eq(browse.creators.length,0);
ok(text(t).includes('合成现成方法'));ok(text(t).includes('合成另一个方法'));
all(t,n=>n.type==='button'&&text(n)==='查看方法与许可')[0].props.onClick();t=browse.render();
ok(find(t,n=>n.props?.['aria-label']==='现成Skill详情'));ok(text(t).includes('外部原作者'));ok(text(t).includes('Apache-2.0'));ok(text(t).includes('不代表本人原创'));ok(text(t).includes('仅对话与已确认文字'));
ok(find(t,n=>n.type==='a'&&n.props.href===entry().sourceUrl));
eq(button(t,'添加并接入当前分身').props.disabled,true);eq(browse.mutations.length,0);

// Install binds the catalog version/hash and actual current self. It does
// not send a chat message or navigate until the person requests the next step.
const install=harness(),before=JSON.stringify(install.props().world);t=reviewEntry(install,await openEntry(install));
let bound=false;install.setRequest(async path=>path==='/api/capabilities'?library(bound?[binding()]:[]):{entries:[entry()]});install.setMutation(async()=>{bound=true;return installed();});
eq(button(t,'添加并接入当前分身').props.disabled,false);
await button(t,'添加并接入当前分身').props.onClick();await flush();t=install.render();
eq(install.mutations.length,1);eq(install.mutations[0].path,'/api/capabilities/skill-library/install');
const installBody=install.mutations[0].body;
eq(installBody.selfId,'A');eq(installBody.entryId,'entry-one');eq(installBody.revision,entry().revision);eq(installBody.contentHash,hash);eq(installBody.reviewed,true);eq(installBody.baseBindingVersion,0);
eq(install.uses.length,0);eq(JSON.stringify(install.props().world),before);
ok(button(t,'回聊天选择一项方法'));const readsBeforeUse=install.calls.length;
await button(t,'回聊天选择一项方法').props.onClick();await flush();
eq(install.uses,[{packageId,releaseId:'release-one'}]);ok(install.calls.length>readsBeforeUse);eq(install.mutations.length,1);ok(!install.calls.some(c=>c.path.includes('/runs')));

// Before using a prior success, current permission is re-read. A disabled
// or changed binding cannot trigger chat navigation.
const revoked=harness();t=reviewEntry(revoked,await openEntry(revoked));revoked.setMutation(async()=>installed());await button(t,'添加并接入当前分身').props.onClick();await flush();t=revoked.render();revoked.setRequest(async()=>library([binding('A',{enabled:false})]));await button(t,'回聊天选择一项方法').props.onClick();await flush();eq(revoked.uses.length,0);eq(revoked.mutations.length,1);

// Read-only permission checks must not trigger the root's dirty-leave dialog.
// A real write in flight and unsaved import text must retain that protection.
const leaveGuard=harness(),precheck=deferred(),writeResult=deferred(),useCheck=deferred();
t=reviewEntry(leaveGuard,await openEntry(leaveGuard));leaveGuard.setRequest(path=>path==='/api/capabilities'?precheck.promise:Promise.resolve({entries:[entry()]}));leaveGuard.setMutation(()=>writeResult.promise);
const installing=button(t,'添加并接入当前分身').props.onClick();t=leaveGuard.render();eq(t.props['data-unsaved']??null,null,'GET precheck has no unsaved input');
precheck.resolve(library());await flush();t=leaveGuard.render();eq(t.props['data-unsaved'],'true','POST in flight keeps leave protection');
writeResult.resolve(installed());await installing;await flush();t=leaveGuard.render();eq(t.props['data-unsaved']??null,null,'confirmed install clears write protection');
leaveGuard.setRequest(path=>path==='/api/capabilities'?useCheck.promise:Promise.resolve({entries:[entry()]}));const opening=button(t,'回聊天选择一项方法').props.onClick();t=leaveGuard.render();eq(t.props['data-unsaved']??null,null,'read-only use check cannot cause a dirty-leave dialog');
useCheck.resolve(library([binding()]));await opening;await flush();eq(leaveGuard.uses,[{packageId,releaseId:'release-one'}]);
t=leaveGuard.render();button(t,'导入外部Skill').props.onClick();t=leaveGuard.render();field(t,'Skill原文（可直接粘贴SKILL.md）').props.onChange({target:{value:validMd}});t=leaveGuard.render();eq(t.props['data-unsaved'],'true','unsaved original import text remains protected');

// Losing the ACK persists metadata only. It locks the form and only the
// exact original receipt may resolve it; no mutation replay control appears.
const unknown=harness();t=reviewEntry(unknown,await openEntry(unknown));unknown.setMutation(async()=>{throw Object.assign(Error('合成安装回应丢失'),{capabilityOperation:receipt});});await button(t,'添加并接入当前分身').props.onClick();await flush();t=unknown.render();
eq(unknown.mutations.length,1);ok(button(t,'核对原操作（只读）'));ok(!button(t,'以原内容重试同一操作'));
const marker=[...unknown.session.entries()][0];ok(marker);ok(!marker[1].includes('合成现成方法'));ok(!marker[1].includes('先询问'));
unknown.setRequest(async path=>path.includes('/operations/')?{found:false}:{entries:[entry()]});await button(t,'核对原操作（只读）').props.onClick();await flush();t=unknown.render();ok(button(t,'核对原操作（只读）'));eq(unknown.mutations.length,1);
unknown.setRequest(async path=>path.includes('/operations/')?{found:true,...installed(),capabilityReceipt:{...receipt,requestHash:hash2}}:{entries:[entry()]});await button(t,'核对原操作（只读）').props.onClick();await flush();t=unknown.render();ok(!button(t,'回聊天选择一项方法'));eq(unknown.mutations.length,1);
unknown.setRequest(async path=>path.includes('/operations/')?{found:true,...installed(),capabilityReceipt:receipt}:path==='/api/capabilities'?library([binding()]):{entries:[entry()]});await button(t,'核对原操作（只读）').props.onClick();await flush();t=unknown.render();ok(button(t,'回聊天选择一项方法'));eq(unknown.mutations.length,1);eq(unknown.uses.length,0);eq(unknown.session.size,0);

// Pasted Markdown previews the actual parser result and original text before
// any save. Saving creates a private draft only, without release/binding/AI.
const importing=harness();t=fillImport(importing,await openImport(importing));eq(importing.mutations.length,0);eq(t.props['data-unsaved'],'true');
t=await previewImport(importing,t);ok(text(t).includes('先询问本人的问题，再比较已确认条件。考虑不是决定。'));ok(text(t).includes('合成原作者'));ok(text(t).includes('Apache-2.0'));eq(importing.mutations.length,0);
eq(button(t,'保存为私密草稿').props.disabled,true);t=confirmImport(importing,t);eq(button(t,'保存为私密草稿').props.disabled,false);await button(t,'保存为私密草稿').props.onClick();await flush();t=importing.render();
eq(importing.mutations.length,1);eq(importing.mutations[0].path,'/api/capabilities/skill-import');const importBody=importing.mutations[0].body;
eq(importBody.reviewed,true);eq(importBody.rightsConfirmed,true);eq(importBody.input.sourceUrl,'https://example.org/synthetic/SKILL.md');eq(importBody.input.sourceRevision,'fixed-synthetic-revision');eq(importBody.input.originalAuthor,'合成原作者');eq(importBody.input.licenseLabel,'Apache-2.0');eq(importBody.input.files.length,1);eq(importBody.input.files[0].text,validMd);
eq(importing.creators.length,0);eq(importing.uses.length,0);ok(!importing.mutations.some(c=>/release|binding|market|runs/.test(c.path)));ok(button(t,'查看并调整'));button(t,'查看并调整').props.onClick();eq(importing.creators,['imported-private']);

// Any original/provenance edit invalidates the reviewed preview. It cannot
// silently save a previously previewed version with newly edited metadata.
const changed=harness();t=fillImport(changed,await openImport(changed));t=confirmImport(changed,await previewImport(changed,t));field(t,'原作者或机构').props.onChange({target:{value:'不同合成原作者'}});t=changed.render();ok(!button(t,'保存为私密草稿')||button(t,'保存为私密草稿').props.disabled);eq(changed.mutations.length,0);

// Missing referenced text and unsupported script/tool dependencies remain
// explicit blockers; no enabled save or runnable promise is presented.
for(const suffix of ['\n参考 [缺失清单](references/missing.md) 后处理。\n','\n请执行 python scripts/run.py 后完成。\n']){
 const blocked=harness();t=fillImport(blocked,await openImport(blocked),validMd+suffix);t=await previewImport(blocked,t);ok(text(t).includes(suffix.includes('missing')?'missing.md':'scripts/run.py'));ok(!button(t,'保存为私密草稿')||button(t,'保存为私密草稿').props.disabled);eq(blocked.mutations.length,0);
}

// Files exceeding the total 1MiB input budget are refused before text() is
// called, so a large input is not partially read or silently truncated.
const size=harness();t=await openImport(size);let fileReads=0;const fileInput=find(t,n=>n.type==='input'&&n.props['aria-label']==='选择SKILL.md和文字资料');ok(fileInput);await fileInput.props.onChange({target:{value:'oversize',files:[{name:'SKILL.md',size:1024*1024+1,text:async()=>{fileReads++;return validMd;}}]}});await flush();t=size.render();eq(fileReads,0);eq(size.mutations.length,0);ok(text(t).includes('1MiB'));

// Multiple supported text files retain their full names and exact contents;
// choosing and previewing files does not fetch source URLs or upload them.
const files=harness();t=fillImport(files,await openImport(files),'');const main=validMd+'\n参考 [检查表](checklist.md)。\n',reference='第一条：保留否定。\n第二条：考虑不等于已决定。';await find(t,n=>n.type==='input'&&n.props['aria-label']==='选择SKILL.md和文字资料').props.onChange({target:{value:'files',files:[{name:'SKILL.md',size:Buffer.byteLength(main),text:async()=>main},{name:'checklist.md',size:Buffer.byteLength(reference),text:async()=>reference}]}});await flush();t=files.render();t=await previewImport(files,t);ok(text(t).includes('checklist.md'));ok(text(t).includes(reference));eq(files.mutations.length,0);ok(files.calls.every(c=>c.path.startsWith('/api/')));

// The reading interval disables further input. Once the chosen read completes,
// its full text remains available in the actual parser preview.
const readLock=harness();t=fillImport(readLock,await openImport(readLock),'');const lateText=deferred();const reading=find(t,n=>n.type==='input'&&n.props['aria-label']==='选择SKILL.md和文字资料').props.onChange({target:{value:'first',files:[{name:'SKILL.md',size:100,text:()=>lateText.promise}]}});t=readLock.render();eq(find(t,n=>n.type==='fieldset'&&n.props.className==='sl-fields').props.disabled,true);lateText.resolve(validMd+'\nCOMPLETE_READ_SENTINEL');await reading;await flush();t=readLock.render();t=await previewImport(readLock,t);ok(text(t).includes('COMPLETE_READ_SENTINEL'));eq(readLock.mutations.length,0);

// A saved import also requires an explicit next action. Unknown save ACK
// retains only the operation marker and must never auto-post during recovery.
const lostImport=harness();t=fillImport(lostImport,await openImport(lostImport));t=confirmImport(lostImport,await previewImport(lostImport,t));lostImport.setMutation(async()=>{throw Object.assign(Error('合成导入回应丢失'),{capabilityOperation:receipt});});await button(t,'保存为私密草稿').props.onClick();await flush();t=lostImport.render();eq(lostImport.mutations.length,1);ok(!button(t,'以原内容重试同一操作'));const importMarker=[...lostImport.session.entries()][0];ok(importMarker);ok(!importMarker[1].includes('考虑不是决定'));ok(!importMarker[1].includes('example.org'));const recoveredContent=(await lostImport.load(resolve(root,'lib/skill-import.ts')).previewSkillImport(lostImport.mutations[0].body.input)).content;lostImport.setRequest(async path=>path.includes('/operations/')?{found:true,...imported(recoveredContent),capabilityReceipt:receipt}:{entries:[entry()]});await button(t,'核对原操作（只读）').props.onClick();await flush();t=lostImport.render();ok(button(t,'查看并调整'));eq(lostImport.mutations.length,1);eq(lostImport.creators.length,0);

const refreshed=harness(new Map([importMarker]));t=await refreshed.mount();ok(button(t,'核对原操作（只读）'));eq(refreshed.mutations.length,0);eq(refreshed.creators.length,0);ok(!text(t).includes('考虑不是决定'));ok(!refreshed.calls.some(c=>c.path.includes('/operations/')),'receipt lookup is explicit after refresh');

// Metadata recovery does not follow another account, generation, self or
// lifecycle. Those sessions make no automatic receipt request or write.
for(const patch of [{world:{...world(),ownerKey:'other-synthetic-owner'}},{world:{...world(),generation:3}},{actor:self('B')},{actor:self('A',1)}]){
 const isolated=harness(new Map([importMarker]));t=await isolated.mount(patch);ok(!button(t,'核对原操作（只读）'));eq(isolated.mutations.length,0);ok(!isolated.calls.some(c=>c.path.includes('/operations/')));
}

// Unmount and A→B→A changes suppress late install adoption/navigation. The
// original one request may complete, but cannot be represented as a new scope.
const lateInstall=harness(),lateResult=deferred();t=reviewEntry(lateInstall,await openEntry(lateInstall));lateInstall.setMutation(()=>lateResult.promise);const pendingInstall=button(t,'添加并接入当前分身').props.onClick();await flush();lateInstall.render({actor:self('B')});lateInstall.render({actor:self('A')});lateResult.resolve(installed());await pendingInstall;await flush();t=lateInstall.render();ok(!button(t,'回聊天选择一项方法'));eq(lateInstall.uses.length,0);eq(lateInstall.mutations.length,1);
const unmounted=harness(),lateCatalog=deferred();unmounted.setRequest(()=>lateCatalog.promise);unmounted.render();await unmounted.effects();unmounted.unmount();const stateBefore=JSON.stringify(unmounted.states);lateCatalog.resolve({entries:[entry()]});await flush();eq(JSON.stringify(unmounted.states),stateBefore,'late catalog after unmount does not update state');

// A failed read-only preflight has made no write. It must remain retryable
// instead of treating the failure as an unknown mutation acknowledgement.
const preflight=harness();t=reviewEntry(preflight,await openEntry(preflight));preflight.setRequest(async path=>{if(path==='/api/capabilities')throw Error('synthetic preflight network failure');return{entries:[entry()]};});await button(t,'添加并接入当前分身').props.onClick();await flush();t=preflight.render();eq(preflight.mutations.length,0);eq(button(t,'添加并接入当前分身').props.disabled,false);preflight.setRequest(async()=>library());await button(t,'添加并接入当前分身').props.onClick();await flush();eq(preflight.mutations.length,1);

// Internally consistent but unrelated package/version replies cannot be
// accepted as the catalog item that the person actually confirmed.
for(const patch of [{package:{...pack(),id:'wrong-fixed-package'},binding:{...binding(),packageId:'wrong-fixed-package'},grant:{...grant(),packageId:'wrong-fixed-package'}},{release:{...release(),hash:hash2},package:{...pack(),releases:[{...release(),hash:hash2}]}}]){
 const mismatch=harness();t=reviewEntry(mismatch,await openEntry(mismatch));mismatch.setMutation(async()=>({...installed(),...patch}));await button(t,'添加并接入当前分身').props.onClick();await flush();t=mismatch.render();ok(!button(t,'回聊天选择一项方法'));eq(mismatch.uses.length,0);eq(mismatch.mutations.length,1);
}

// Existing current-self permission uses its actual CAS version. An unrelated
// self binding is not reused, and an incorrect target reply is never success.
const existing=harness();t=reviewEntry(existing,await openEntry(existing));existing.setRequest(async()=>library([binding('B',{version:9}),binding('A',{version:7})]));await button(t,'添加并接入当前分身').props.onClick();await flush();eq(existing.mutations[0].body.baseBindingVersion,7);eq(existing.mutations[0].body.selfId,'A');
const wrongSelf=harness();t=reviewEntry(wrongSelf,await openEntry(wrongSelf));wrongSelf.setMutation(async()=>({...installed(),binding:binding('B')}));await button(t,'添加并接入当前分身').props.onClick();await flush();t=wrongSelf.render();ok(!button(t,'回聊天选择一项方法'));eq(wrongSelf.uses.length,0);

// A new external import must receive a new private draft confirmation. A
// response carrying an already published version cannot be labeled this save.
const publishedImport=harness();t=fillImport(publishedImport,await openImport(publishedImport));t=confirmImport(publishedImport,await previewImport(publishedImport,t));publishedImport.setMutation(async()=>({package:pack('wrong-published')}));await button(t,'保存为私密草稿').props.onClick();await flush();t=publishedImport.render();ok(!button(t,'查看并调整'));eq(publishedImport.creators.length,0);

// The save acknowledgement must contain the exact content that was previewed.
// An altered body cannot clear the original form or claim a saved private draft.
const alteredImport=harness();t=fillImport(alteredImport,await openImport(alteredImport));t=confirmImport(alteredImport,await previewImport(alteredImport,t));alteredImport.setMutation(async(_path,body)=>{const parsed=await alteredImport.load(resolve(root,'lib/skill-import.ts')).previewSkillImport(body.input);return imported({...parsed.content,description:'DIFFERENT_ACK_BODY'});});await button(t,'保存为私密草稿').props.onClick();await flush();t=alteredImport.render();ok(!button(t,'查看并调整'));eq(field(t,'Skill原文（可直接粘贴SKILL.md）').props.value,validMd);eq(alteredImport.mutations.length,1);

// A standard extensionless LICENSE is selectable local text and is preserved
// completely in the preview, alongside SKILL.md. It does not trigger a save.
const licenseInput=harness();t=fillImport(licenseInput,await openImport(licenseInput),'');const licenseText='Synthetic license notice\nRetain the synthetic author and this complete notice.\n';await find(t,n=>n.type==='input'&&n.props['aria-label']==='选择SKILL.md和文字资料').props.onChange({target:{value:'with-license',files:[{name:'SKILL.md',size:Buffer.byteLength(validMd),text:async()=>validMd},{name:'LICENSE',size:Buffer.byteLength(licenseText),text:async()=>licenseText}]}});await flush();t=licenseInput.render();t=await previewImport(licenseInput,t);ok(find(t,n=>n.props?.['aria-label']==='Skill导入预览'));ok(text(t).includes(licenseText));ok(!text(t).includes('没有独立 LICENSE／NOTICE 原文'));eq(licenseInput.mutations.length,0);

// Incrementing this self's lifecycle while a write is in flight also makes
// the old result ineligible for the active session.
const lifecycle=harness(),lifeResult=deferred();t=reviewEntry(lifecycle,await openEntry(lifecycle));lifecycle.setMutation(()=>lifeResult.promise);const lifePending=button(t,'添加并接入当前分身').props.onClick();await flush();lifecycle.render({actor:self('A',1)});lifeResult.resolve(installed());await lifePending;await flush();t=lifecycle.render();ok(!button(t,'回聊天选择一项方法'));eq(lifecycle.uses.length,0);

// The actual wrapper keys the entire editor/recovery session by identity,
// generation, selected self, lifecycle and profile context.
const keyed=harness(),Wrapper=keyed.load(resolve(root,'components/skill-library-workspace.tsx')).SkillLibraryWorkspace,base=keyed.props(),baseKey=Wrapper(base).key;
for(const patch of [{world:{...base.world,ownerKey:'other-owner'}},{world:{...base.world,generation:3}},{actor:self('B')},{actor:self('A',1)},{world:{...base.world,workspaces:[{selfId:'A',profileContextVersion:2}]}}])ok(Wrapper({...base,...patch}).key!==baseKey);

console.log(JSON.stringify({passed:true,checks,scope:'Actual SkillLibrarySession React handlers/hooks and real import parser with synthetic request/mutation transports. Not rendered browser, production, external service or real model acceptance.',realModelCalls:0,productionWrites:0,externalRequests:0}));
