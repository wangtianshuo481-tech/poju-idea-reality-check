import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
const tsModules=new Map();const loadTs=url=>{if(tsModules.has(url.href))return tsModules.get(url.href).exports;const m={exports:{}};tsModules.set(url.href,m);const req=createRequire(url);vm.runInNewContext(ts.transpileModule(readFileSync(url,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{module:m,exports:m.exports,require:name=>name==='react'?React:name==='react/jsx-runtime'?JSX:name.endsWith('.css')?{}:name.startsWith('.')?loadTs(new URL(name+(existsSync(new URL(name+'.tsx',url))?'.tsx':'.ts'),url)):req(name),URL,URLSearchParams,Map,Set,Error,Promise,console,crypto:webcrypto,TextEncoder,Uint8Array,setTimeout,clearTimeout});return m.exports;};
let checks=0;const ok=(value,message)=>{assert.ok(value,message);checks++;};const eq=(actual,expected,message)=>{assert.deepEqual(actual===undefined?undefined:JSON.parse(JSON.stringify(actual)),expected,message);checks++;};
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
const deferred=()=>{let resolve,reject;return {promise:new Promise((a,b)=>{resolve=a;reject=b;}),resolve:value=>resolve(value),reject:error=>reject(error)};};
const actor=id=>({id,name:id});const event=(id,selfId='A',type='user')=>({id,selfId,type,text:`原话${id}：只是考虑，不决定。`,createdAt:`2026-11-01T00:${String(Number(id.replace(/\D/g,''))||0).padStart(2,'0')}:00.000Z`,fictional:false});
const world=(selfId='A',events=[])=>({ownerKey:'owner-1',generation:1,events,selves:[actor(selfId)]});
function find(tree,predicate){if(!tree)return null;if(Array.isArray(tree)){for(const item of tree){const found=find(item,predicate);if(found)return found;}return null;}if(typeof tree!=='object')return null;if(predicate(tree))return tree;return find(tree.props?.children,predicate);}
const topicModule={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../lib/topic-types.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:topicModule.exports,module:topicModule});
const nodeRequire=createRequire(import.meta.url);const materialModule={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../lib/material-provenance.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:materialModule,exports:materialModule.exports,require:nodeRequire,crypto:webcrypto,TextEncoder,Uint8Array});
function harness(){let states=[],refs=[],si=0,ri=0,ei=0,pending=[],deps=[],cleanup=[];const react={...React,useState(initial){const i=si++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return [states[i],value=>states[i]=typeof value==='function'?value(states[i]):value];},useRef(initial){const i=ri++;return refs[i]||(refs[i]={current:initial});},useEffect(fn,next){const i=ei++;const changed=!deps[i]||!next||next.some((value,index)=>value!==deps[i][index]);if(changed){pending.push({i,fn});deps[i]=next;}}};const exports={};const context={exports,module:{exports},require:name=>name==='react'?react:name==='react/jsx-runtime'?JSX:name==='../lib/topic-types'?topicModule.exports:name==='../lib/material-provenance'?materialModule.exports:name==='./grounding-panel'?loadTs(new URL('../../components/grounding-panel.tsx',import.meta.url)):name==='../lib/grounding-client'?loadTs(new URL('../../lib/grounding-client.ts',import.meta.url)):(()=>{throw Error(name)})(),URL,URLSearchParams,Map,Set,Error,Promise,console};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../components/chat-reading.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,context);return {exports,states,render(name,...args){si=0;ri=0;ei=0;pending=[];return exports[name](...args);},effects(){for(const {i,fn} of pending){cleanup[i]?.();cleanup[i]=fn();}pending=[];},unmount(){for(const fn of cleanup)fn?.();}};}

const text='原句标记A_ONLY_只在许可版本中展示。',answer='合成答复：先核对原句。',hash=materialModule.exports.provenanceTextHash;
const metadata=(await materialModule.exports.materialSourceSegments('source',text)).map(({text,...rest})=>rest);
const source={id:'source',type:'material',title:'测试材料',text,historicalState:'version_matches',version:1,boundVersion:1,bodyProvided:true,availableForNextRun:true,readScope:'只供给本次确认文字。',origin:'owner_note'};
const evidence={version:1,contract:'blocks_v3',blocks:[{kind:'paragraph',start:0,end:answer.length,textHash:await hash(answer),sourceIds:['source'],segmentIds:[metadata[0].id]}],nextActions:['paste_text','select_material','review_sources','edit_draft']};
const ledger={generation:1,selfId:'A',eventId:'reply',provided:[source],dependencies:[],modelDeclared:[source],citationStatus:'matched',unknown:[],replyEvidence:evidence,sourceSegments:metadata};
const material={id:'source',selfId:'A',version:1,attached:true,text,title:'测试材料'},memory={id:'mem',selfId:'A',version:1,active:true,sourceEventId:'seed'},workspace={id:'ws',selfId:'A',profileId:'p',profileVersion:1,profileContextVersion:1,version:1};
const w={...world(),revision:1,materials:[material],memories:[memory],workspaces:[workspace],drafts:[],profiles:[]};
const reply={...event('reply','A','speech'),text:answer,runId:'run'};
const props={world:w,actor:{...actor('A'),lifecycleVersion:0},event:reply,request:async()=>ledger};
async function settle(){for(let i=0;i<12;i++)await flush();}
async function opened(p=props){const h=harness();let tree=h.render('MessageSources',p);h.effects();find(tree,n=>n.type==='button').props.onClick();await settle();tree=h.render('MessageSources',p);h.effects();return {h,tree,p};}
const base=await opened();ok(renderToStaticMarkup(base.tree).includes(text),'setup loads actual current authorized source');
const removed={...props,world:{...w,materials:[]}};const after=base.h.render('MessageSources',removed);ok(!renderToStaticMarkup(after).includes(text),'same-scope material removal hides already loaded source body before effects');

const actionsSection=tree=>find(tree,node=>node.props?.['aria-label']==='可手动继续的下一步');
const textOf=tree=>renderToStaticMarkup(tree);
const actionButton=(tree,label)=>find(actionsSection(tree),node=>node.type==='button'&&node.props.children===label);
const labels=['粘贴可选取的文字或图注','选择本次参考材料','查看这条回复的来源','回到输入框继续写'];
{
 let calls=0,writes=0;const made=[];const p={...props,onNextAction:action=>made.push(action),request:async(path,body)=>{calls++;if(body!==undefined)writes++;return ledger;}};
 const closed=harness();const tree=closed.render('MessageSources',p);closed.effects();eq(calls,0,'neither source nor action dispatch happens before explicit opening');ok(!actionsSection(tree),'closed sources cannot expose unvalidated model action tags');
 const {h,tree:open}=await opened(p);ok(actionsSection(open),'validated matching v3 actions have a real UI section');
 for(let i=0;i<labels.length;i++){const button=actionButton(open,labels[i]);ok(button,'expected real action button '+labels[i]);button.props.onClick();}
 eq(made,evidence.nextActions,'the four tags route exactly their allowlisted IDs');eq(calls,1,'actions themselves do not fetch or call a model');eq(writes,0,'opening and choosing tags has no write body');
 ok(textOf(actionsSection(open)).includes('没有自动发送、保存、联网或执行工具'),'manual actions are not tool-success events');
 const oldHandler=actionButton(open,labels[0]).props.onClick;
 h.render('MessageSources',{...p,disabled:true});oldHandler();eq(made.length,4,'old rendered callback cannot bypass latest disabled state');
 h.render('MessageSources',{...p,onNextAction:action=>made.push('new:'+action)});oldHandler();eq(made.at(-1),'new:paste_text','same-scope old handler uses the latest real callback');
 h.render('MessageSources',{...p,onNextAction:undefined});oldHandler();eq(made.length,5,'callback removal cannot revive an old callback');
 const oldSelected=actionButton(open,labels[1]).props.onClick;
 h.render('MessageSources',{...p,world:{...w,ownerKey:'other-owner'}});oldSelected();eq(made.length,5,'immediate owner change rejects old handler even before effects');
}
{
 const {tree}=await opened();const section=actionsSection(tree);ok(section,'no callback preserves useful manual instructions');ok(textOf(section).includes(labels[0]));ok(!find(section,n=>n.type==='button'),'no callback means no pretend action buttons');
}
{
 let count=0;const p={...props,onNextAction:action=>{eq(action,'open_public_search');count++;},request:async()=>({...ledger,replyEvidence:{...evidence,nextActions:['open_public_search']}})};
 const {tree}=await opened(p);const button=actionButton(tree,'打开公开资料查找');ok(button);button.props.onClick();eq(count,1,'public search tag opens only a callback');ok(textOf(actionsSection(tree)).includes('另填并确认公开关键词'),'search instruction requires explicit public query consent');ok(!textOf(actionsSection(tree)).includes(text),'action descriptions never insert source or chat text as a search query');
}
const changedCases=[
 ['material removed',p=>({...p,world:{...w,materials:[]}})],
 ['material detached',p=>({...p,world:{...w,materials:[{...material,attached:false}]}})],
 ['material new version',p=>({...p,world:{...w,materials:[{...material,version:2}]}})],
 ['material purge metadata',p=>({...p,world:{...w,materials:[{...material,deletion:{version:1,contentHash:'f'.repeat(64),deletedAt:'2026-11-03T00:00:00.000Z'}}]}})],
 ['memory withdrawn',p=>({...p,world:{...w,memories:[{...memory,active:false}]}})],
 ['memory new version',p=>({...p,world:{...w,memories:[{...memory,version:2}]}})],
 ['memory original changed',p=>({...p,world:{...w,memories:[{...memory,sourceEventId:'other'}]}})],
 ['profile switched',p=>({...p,world:{...w,workspaces:[{...workspace,profileId:'other'}]}})],
 ['profile authorized version changed',p=>({...p,world:{...w,workspaces:[{...workspace,profileVersion:2}]}})],
 ['profile authorization epoch changed',p=>({...p,world:{...w,workspaces:[{...workspace,profileContextVersion:2}]}})],
 ['self lifecycle changed',p=>({...p,actor:{...p.actor,lifecycleVersion:1}})],
 ['world actor lifecycle changed',p=>({...p,world:{...w,selves:[{...actor('A'),lifecycleVersion:1}]}})],
 ['self trashed',p=>({...p,world:{...w,selves:[],trashedSelves:[{...actor('A'),lifecycleVersion:1,trashedAt:'2026-11-03T00:00:00.000Z'}]}})],
 ['saved answer body changed',p=>({...p,event:{...reply,text:answer+'额外'}})]
];
for(const [name,change]of changedCases){
 let made=0,calls=0;const p={...props,onNextAction:()=>made++,request:async()=>{calls++;return ledger;}};
 const {h,tree}=await opened(p);const old=actionButton(tree,labels[0]).props.onClick;const next=change(p);const immediately=h.render('MessageSources',next);
 ok(!textOf(immediately).includes(text),name+' immediately hides previously loaded original before effects');ok(!actionsSection(immediately),name+' immediately hides old actions');old();eq(made,0,name+' blocks stale callback before effects');eq(calls,1,name+' does not auto-fetch or broaden context');h.effects();const after=h.render('MessageSources',next);ok(!textOf(after).includes(text),name+' does not revive original after effects');
}
for(const [name,patch]of [
 ['ordinary world revision',{...w,revision:55}],
 ['draft autosave',{...w,drafts:[{selfId:'A',text:'仍在输入的新草稿',version:12}]}],
 ['workspace ordinary settings version',{...w,workspaces:[{...workspace,version:2}]}],
 ['other-self material',{...w,materials:[material,{...material,id:'source-B',selfId:'B',version:45}]}],
 ['other-self memory',{...w,memories:[memory,{...memory,id:'mem-B',selfId:'B',version:9,active:false}]}],
 ['original profile newer but not granted',{...w,profiles:[{id:'p',version:9}]}]
]){
 const {h}=await opened();const tree=h.render('MessageSources',{...props,world:patch});h.effects();ok(textOf(tree).includes(text),name+' does not unnecessarily invalidate an unchanged granted source');ok(actionsSection(tree),name+' keeps checked manual instructions');
}
{
 const wait=deferred();let requests=0;const p={...props,onNextAction:()=>assert.fail('late reply action ran'),request:async()=>{requests++;return wait.promise;}};
 const h=harness();let tree=h.render('MessageSources',p);h.effects();find(tree,n=>n.type==='button').props.onClick();const next={...p,world:{...w,memories:[]}};h.render('MessageSources',next);h.effects();wait.resolve(ledger);await settle();tree=h.render('MessageSources',next);ok(!textOf(tree).includes(text),'late old authorization read cannot populate new cache');ok(!actionsSection(tree));eq(requests,1,'old read is discarded without automatic retry');
}
{
 let requests=0,made=0;const wait=deferred();const p={...props,onNextAction:()=>made++,request:async()=>++requests===1?ledger:wait.promise};
 const {h,tree}=await opened(p);const old=actionButton(tree,labels[0]).props.onClick;find(tree,n=>n.type==='button'&&n.props.children==='刷新核对').props.onClick();old();eq(made,0,'beginning a refresh invalidates callbacks immediately, before a rerender');const loading=h.render('MessageSources',p);ok(!textOf(loading).includes(text),'refresh in flight hides last original');wait.resolve({...ledger,provided:[{...source,text:'',historicalState:'missing',availableForNextRun:false}],modelDeclared:[{...source,text:'',historicalState:'missing',availableForNextRun:false}]});await settle();const fresh=h.render('MessageSources',p);ok(!textOf(fresh).includes(text),'fresh deleted-source read does not reconstruct old body');ok(textOf(fresh).includes('无法按原版本重建'));eq(requests,2,'authoritative refresh stays explicit readonly GET');
}
{
 let made=0;const p={...props,onNextAction:()=>made++};const {h,tree}=await opened(p);const old=actionButton(tree,labels[0]).props.onClick;h.unmount();old();eq(made,0,'unmounted callback cannot act');
}
const malformed=[
 ['unknown action',{...evidence,nextActions:['upload_screenshot']}],
 ['proto key',{...evidence,nextActions:['__proto__']}],
 ['object action',{...evidence,nextActions:[{id:'paste_text',url:'https://invalid.test'}]}],
 ['duplicate action',{...evidence,nextActions:['paste_text','paste_text']}],
 ['too many actions',{...evidence,nextActions:['paste_text','select_material','review_sources','edit_draft','open_public_search']}],
 ['missing actions',{...evidence,nextActions:undefined}],
 ['unbound suffix',{...evidence,blocks:[{...evidence.blocks[0],end:answer.length-1,textHash:await hash(answer.slice(0,-1))}]}],
 ['unbound prefix',{...evidence,blocks:[{...evidence.blocks[0],start:1,textHash:await hash(answer.slice(1))}]}],
 ['duplicate block source',{...evidence,blocks:[{...evidence.blocks[0],sourceIds:['source','source']}]}],
 ['unknown block source',{...evidence,blocks:[{...evidence.blocks[0],sourceIds:['unbound-source'],segmentIds:[]}]}],
 ['duplicate segment',{...evidence,blocks:[{...evidence.blocks[0],segmentIds:[metadata[0].id,metadata[0].id]}]}]
];
for(const [name,proof]of malformed){
 let made=0;const p={...props,onNextAction:()=>made++,request:async()=>({...ledger,replyEvidence:proof})};const {tree}=await opened(p);ok(!actionsSection(tree),name+' cannot expose a real callback');ok(!textOf(tree).includes(text),name+' fails closed before original display');ok(find(tree,n=>n.props?.role==='alert'),name+' shows explicit failure');eq(made,0,name+' has no side effect');
}
{
 const p={...props,onNextAction:()=>assert.fail('unmatched evidence ran'),request:async()=>({...ledger,citationStatus:'unknown'})};const {tree}=await opened(p);ok(!actionsSection(tree),'unmatched event cannot offer next actions from world or response proof');
 const legacy={...props,request:async()=>({...ledger,replyEvidence:undefined,sourceSegments:undefined})};const result=await opened(legacy);ok(!actionsSection(result.tree),'legacy reply gets no invented modern actions');
}

console.log(JSON.stringify({suite:'a12-citation-actions',passed:true,checks,providerCalls:0,productionWrites:0}));
