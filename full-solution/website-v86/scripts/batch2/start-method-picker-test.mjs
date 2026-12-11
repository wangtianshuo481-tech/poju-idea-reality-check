// Actual picker handlers with controlled read-only API responses. No model, browser or production writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import * as icons from 'lucide-react';

const source=readFileSync(new URL('../../components/products/workspace-start-methods.tsx',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const plain=value=>JSON.parse(JSON.stringify(value));
let checks=0;
const eq=(actual,expected,label)=>{assert.deepEqual(plain(actual),expected,label);checks++;};
const ok=(value,label)=>{assert.ok(value,label);checks++;};
const nodes=value=>Array.isArray(value)?value.flatMap(nodes):value&&typeof value==='object'?[value,...nodes(value.props?.children)]:[];
const text=value=>Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):String(value??'');
const tick=()=>new Promise(setImmediate);
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const key=method=>JSON.stringify([method.kind,method.id,method.revision]);
const guide={kind:'guide',id:'meeting-followup',revision:'17:zh:0123456789',versionLabel:'v17',title:'整理会议后的待办',description:'整理决定和行动',reason:'根据会议笔记准备行动清单',matched:true};
const owned={kind:'owned',id:'owned-test-method',revision:'1.0.0:1234567890',versionLabel:'1.0.0',title:'本人固定做法',description:'作者原文不翻译',reason:'',matched:false};
const details=method=>({...method,steps:['确认原始笔记','标记负责人'],criteria:['未知事项单列'],cautions:['不要补造截止日期']});
function host({caller,props={}}={}){
 let scope='owner-a:real',lang='zh',cursor=0,tree,states=[],effects=[],focuses=0,writes=0;
 const calls=[],selected=[],translations=[];
 let closed=0;
 const hooks={
  useState(initial){const index=cursor++;if(!(index in states))states[index]=typeof initial==='function'?initial():initial;return[states[index],next=>{writes++;states[index]=typeof next==='function'?next(states[index]):next;}];},
  useRef(initial){const index=cursor++;return states[index]??={current:initial};},
  useId(){const index=cursor++;return'fixture-'+index;},
  useEffect(fn,deps){const index=cursor++,old=effects[index];if(!old||deps.some((value,i)=>!Object.is(value,old.deps[i])))effects[index]={fn,deps,pending:true,cleanup:old?.cleanup};},
 };
 const defaultCaller=async call=>call.path.endsWith('/preview')?{method:details(call.body.method.id===owned.id?owned:guide)}:{options:[guide,owned]};
 const modules={react:hooks,'react/jsx-runtime':jsx,'lucide-react':icons,
  '../poju/poju-i18n':{t:(value,params={})=>value.replace(/\{(\w+)\}/g,(_,k)=>params[k]??''),tx:value=>{translations.push(value);return'translated:'+value;},useLang:()=>({lang}),currentLang:()=>lang},
  '../unified/u-api':{localDraftScope:(kind,id)=>scope+':'+kind+':'+id,u:async(method,path,body,opts)=>{const call={method,path,body:plain(body),opts,scope,lang};calls.push(call);return(caller??defaultCaller)(call);}},
  '../unified/u-kit':{ErrorBox:function ErrorBox(){},Loading:function Loading(){}},
 };
 const module={exports:{}};
 vm.runInNewContext('(function(require,module,exports){'+compiled+'})',{AbortController,Date,JSON,Error,console})(name=>name.endsWith('.css')?{}:modules[name],module,module.exports);
 let currentProps={text:'整理本周会议笔记',selected:null,onSelect:entry=>selected.push(plain(entry)),onClose:()=>closed++,...props};
 function render(){cursor=0;tree=module.exports.WorkspaceStartMethods(currentProps);for(const node of nodes(tree))if(node.props?.ref)node.props.ref.current={focus(){focuses++;}};for(const effect of effects)if(effect?.pending){effect.pending=false;effect.cleanup?.();effect.cleanup=effect.fn();}return tree;}
 function update(next){currentProps={...currentProps,...next};render();}
 async function settle(){for(let i=0;i<5;i++){await tick();render();}}
 render();
 return{calls,selected,translations,render,settle,update,setScope(value){scope=value;render();},setLang(value){lang=value;render();},get text(){return text(tree);},get closed(){return closed;},get focuses(){return focuses;},get writes(){return writes;},all:fn=>nodes(tree).filter(fn),find:fn=>nodes(tree).find(fn),button:label=>nodes(tree).find(node=>node.type==='button'&&(text(node)===label||node.props['aria-label']===label)),input:()=>nodes(tree).find(node=>node.type==='input'&&node.props.type==='search'),form:()=>nodes(tree).find(node=>node.type==='form'),select:()=>nodes(tree).find(node=>node.type==='select'),errors:()=>nodes(tree).filter(node=>node.type?.name==='ErrorBox'&&node.props.error).map(node=>node.props),unmount(){for(const effect of effects)effect?.cleanup?.();}};
}

{
 const h=host();await h.settle();
 eq(h.calls.map(call=>[call.method,call.path]),[['POST','/workspace/start/methods'],['POST','/workspace/start/methods/preview']],'discovery and fixed preview use read-only POST routes');
 eq(h.calls[0].body,{text:'整理本周会议笔记',query:''},'no draft text in URL');
 eq(h.selected,[],'a recommended preview is not an authorization');
 eq(h.focuses,1,'opening focuses the searchable picker once');
 ok(h.text.includes('固定版本')&&h.text.includes('来源与许可')&&h.text.includes('完成标准')&&h.text.includes('使用限制'),'real fixed-version scope and criteria visible');
 ok(h.translations.includes(guide.title)&&h.translations.includes('确认原始笔记'),'platform method presentation uses translations');
 const picker=h.select();ok(picker.props.id&&h.find(node=>node.type==='label'&&node.props.htmlFor===picker.props.id),'method label is explicitly associated');
 ok(picker.props['aria-describedby']&&h.find(node=>node.props?.id===picker.props['aria-describedby']),'selection has a linked confirmation hint');
 ok(!h.button('确认采用此方法').props.disabled,'confirmation enabled after exact preview');
 h.button('确认采用此方法').props.onClick();
 eq(h.selected,[{kind:guide.kind,id:guide.id,revision:guide.revision,title:guide.title,versionLabel:guide.versionLabel}],'only explicit confirmation returns the exact fixed version');
 eq(h.closed,0,'root decides how to close and restore composer focus after adoption');
 eq(h.calls.length,2,'confirming the draft selection creates no task and starts no model');
 h.button('返回任务草稿').props.onClick();eq(h.closed,1,'return delegates without changing selection');
 h.unmount();
}
{
 const h=host({props:{text:'',selected:{...owned}}});await h.settle();
 eq(h.calls[0].body.text,'','empty draft can discover available methods');
 eq(h.calls[1].body,{method:{kind:owned.kind,id:owned.id,revision:owned.revision}},'draft-selected method is previewed rather than silently reselected');
 ok(h.text.includes(owned.title)&&!h.translations.includes(owned.title)&&!h.translations.includes(owned.description),'owned author text is not machine-relabelled as translated platform content');
 eq(h.selected,[],'reopening leaves root draft alone');h.button('返回任务草稿').props.onClick();eq(h.selected,[],'cancel leaves selected version unchanged');
 h.unmount();
}
{
 const pending=deferred(),h=host({caller:call=>call.path.endsWith('/preview')?pending.promise:Promise.resolve({options:[guide,owned]})});
 await h.settle();ok(h.button('确认采用此方法').props.disabled,'unconfirmed preview cannot be adopted');
 h.button('确认采用此方法').props.onClick();eq(h.selected,[],'disabled state is guarded in the handler');
 h.select().props.onChange({currentTarget:{value:key(owned)}});h.render();await tick();
 const previews=h.calls.filter(call=>call.path.endsWith('/preview'));eq(previews.length,2,'changing candidate obtains that exact fixed preview');
 ok(previews[0].opts.signal.aborted,'superseded request is aborted');
 pending.resolve({method:details(guide)});await h.settle();
 eq(h.selected,[],'old candidate response cannot select anything');ok(h.button('确认采用此方法').props.disabled,'mismatched latest response never enables a different version');
 ok(h.errors().some(row=>row.error.code==='UNKNOWN'),'malformed/mismatched detail is an explicit retryable read failure');h.unmount();
}
{
 const calls=[],h=host({caller:async call=>{calls.push(call);return call.path.endsWith('/preview')?{method:details(guide)}:{options:call.body.query?[]:[guide]};}});await h.settle();
 h.input().props.onChange({target:{value:'  没有匹配  '}});h.render();
 h.form().props.onSubmit({preventDefault(){}});h.render();await h.settle();
 eq(calls.filter(call=>call.path==='/workspace/start/methods').at(-1).body.query,'没有匹配','search submits the editable query explicitly');
 ok(h.text.includes('未找到匹配的方法，可以换个词或清除搜索。'),'empty search has a recovery action and does not claim task failure');
 ok(h.button('确认采用此方法').props.disabled,'empty results cannot reuse the previous detail');
 h.button('清除搜索').props.onClick();h.render();await h.settle();eq(h.input().props.value,'','clear restores general discovery');eq(h.selected,[],'search and clearing do not authorize anything');h.unmount();
}
{
 const first=deferred(),h=host({caller:call=>call.scope.startsWith('owner-a')?first.promise:Promise.resolve({options:[]})});
 h.input().props.onChange({target:{value:'本账户私有查询'}});h.render();
 h.form().props.onSubmit({preventDefault(){}});h.render();
 h.setScope('owner-b:real');eq(h.input().props.value,'','another account cannot inherit the picker query');
 ok(!h.text.includes(owned.title),'another owner receives no stale method body');
 first.resolve({options:[owned]});await h.settle();
 ok(!h.text.includes(owned.title),'late previous-owner response remains hidden');
 eq(h.calls.filter(call=>call.scope.startsWith('owner-b')).map(call=>call.body.query),[''],'new owner discovery starts with an empty query');
 eq(h.selected,[],'owner changes cannot commit an old choice');h.unmount();
}
{
 const pending=deferred(),h=host({caller:call=>call.path.endsWith('/preview')?pending.promise:Promise.resolve({options:[guide]})});await h.settle();
 h.setLang('ja');ok(!h.text.includes('translated:'+guide.title),'old-language details are not reused while the new presentation loads');
 pending.resolve({method:details(guide)});await h.settle();eq(h.selected,[],'language change is not permission');
 ok(h.calls.some(call=>call.lang==='ja'&&call.path==='/workspace/start/methods'),'locale refresh re-reads recommendations');h.unmount();
}
{
 let attempts=0;const h=host({caller:async call=>{if(call.path.endsWith('/preview'))return{method:details(guide)};if(attempts++===0)throw Object.assign(new Error('temporary read failure'),{code:'NETWORK',status:0});return{options:[guide]};}});await h.settle();
 eq(h.errors().length,1,'read failure is visible');h.errors()[0].onRetry();h.render();await h.settle();
 ok(!h.button('确认采用此方法').props.disabled,'retry obtains a usable exact preview');eq(h.selected,[],'read retry still creates no task');h.unmount();
}
{
 const h=host();await h.settle();h.update({disabled:true});
 h.button('确认采用此方法').props.onClick();eq(h.selected,[],'frozen root creation cannot adopt another method');
 const count=h.calls.length;h.form().props.onSubmit({preventDefault(){}});h.render();await h.settle();eq(h.calls.length,count,'frozen search handler is guarded');
 const panel=h.find(node=>node.type==='section');let stopped=0;
 panel.props.onKeyDown({key:'Escape',nativeEvent:{isComposing:true},preventDefault(){stopped++;},stopPropagation(){stopped++;}});eq(h.closed,0,'IME escape does not close selection');
 panel.props.onKeyDown({key:'Escape',keyCode:229,nativeEvent:{keyCode:229},preventDefault(){stopped++;},stopPropagation(){stopped++;}});eq(h.closed,0,'IME 229 compatibility does not close selection');
 panel.props.onKeyDown({key:'Escape',nativeEvent:{isComposing:false},preventDefault(){stopped++;},stopPropagation(){stopped++;}});eq(h.closed,1,'ordinary Escape returns to root draft');eq(stopped,2,'Escape is handled once within the picker');h.unmount();
}
{
 const pending=deferred(),h=host({caller:()=>pending.promise});const count=h.writes;h.unmount();pending.resolve({options:[guide]});await tick();await tick();eq(h.writes,count,'unmounted response cannot write state or authorize');
}
console.log(JSON.stringify({checks,actualReactHandlers:true,readOnlyAPI:true,realModelCalls:0,productionWrites:0,networkRequests:0}));
