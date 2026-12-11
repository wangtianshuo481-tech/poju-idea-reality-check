import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
const nodeRequire=createRequire(import.meta.url);
let checks=0;
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
function find(n,p){if(!n)return null;if(Array.isArray(n)){for(const c of n){const f=find(c,p);if(f)return f;}return null;}if(typeof n!=='object')return null;if(p(n))return n;return find(n.props?.children,p);}
function harness(){
  let states=[],index=0;
  const react={...React,useState(initial){const i=index++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return[states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];}};
  const cache={};
  function load(file){if(cache[file])return cache[file];const context={exports:{},console};context.module={exports:context.exports};context.require=name=>name==='react'?react:name==='react/jsx-runtime'?JSX:name==='lucide-react'?nodeRequire(name):name==='../lib/studio-types'?load('../lib/studio-types.ts'):(()=>{throw Error('unexpected import '+name);})();vm.runInNewContext(ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,context);cache[file]=context.exports;return context.exports;}
  const exports=load('./profile-fields.tsx');
  return {exports,states,render(C,p){index=0;return C(p);}};
}
const h=harness();let selected=[],changes=0;
const props=()=>({label:'身份',options:['学生','研究者'],value:selected,onChange:v=>{selected=v;changes++;},maxLength:50,placeholder:'写自己的身份'});
let tree=h.render(h.exports.ProfileChoices,props());
const input=()=>find(tree,n=>n.type==='input');
input().props.onChange({target:{value:'  兼职插画师  '}});tree=h.render(h.exports.ProfileChoices,props());eq(tree.props['data-unsaved'],'true','pending custom text warns before module leave');find(tree,n=>n.type==='button'&&n.props.className==='st-btn').props.onClick();
eq([...selected],['兼职插画师'],'arbitrary self-description is added after trimming');eq(h.states[0],'','successful addition clears only the small add box');tree=h.render(h.exports.ProfileChoices,props());eq(tree.props['data-unsaved'],undefined,'committed choice no longer marks its small input dirty');
tree=h.render(h.exports.ProfileChoices,props());ok(find(tree,n=>n.props?.['aria-label']==='移除身份：兼职插画师'),'saved custom entries remain visible and removable');
input().props.onChange({target:{value:'兼职插画师'}});tree=h.render(h.exports.ProfileChoices,props());find(tree,n=>n.type==='button'&&n.props.className==='st-btn').props.onClick();eq(changes,1,'duplicate never writes a second selection');ok(h.states[1].includes('已经选中'));
tree=h.render(h.exports.ProfileChoices,props());find(tree,n=>n.props?.['aria-label']==='移除身份：兼职插画师').props.onClick();eq([...selected],[],'custom entry can be removed');
selected=Array.from({length:12},(_,i)=>'自定义'+i);tree=h.render(h.exports.ProfileChoices,props());input().props.onChange({target:{value:'第13项'}});tree=h.render(h.exports.ProfileChoices,props());const before=changes;find(tree,n=>n.type==='button'&&n.props.className==='st-btn').props.onClick();eq(changes,before,'adding a thirteenth item does not change the saved selection');ok(h.states[1].includes('最多保留12项'));
tree=h.render(h.exports.ProfileChoices,props());find(tree,n=>n.props?.['aria-label']==='移除身份：自定义0').props.onClick();eq(selected.length,11,'limit does not prevent removing an entry');
selected=[];tree=h.render(h.exports.ProfileChoices,props());input().props.onChange({target:{value:'合成身份'}});tree=h.render(h.exports.ProfileChoices,props());let prevented=0;
input().props.onKeyDown({key:'Enter',nativeEvent:{isComposing:true},preventDefault(){prevented++;}});eq(selected.length,0,'IME composition Enter does not add early');eq(prevented,0);
input().props.onKeyDown({key:'Enter',nativeEvent:{isComposing:false},preventDefault(){prevented++;}});eq([...selected],['合成身份'],'Enter adds a complete custom item');eq(prevented,1,'Enter prevents outer form submission');
const full=harness();let value={label:'我的资料',roles:[],stage:'',region:'',interests:[],strengths:[],constraints:[],about:'只是在考虑，不代表决定。',communication:'natural',documents:[]};
const formProps=()=>({value,onChange:v=>value=v,documentsSection:React.createElement('section',{'data-doc-slot':true},'已有的确认文件入口')});
let form=full.render(full.exports.ProfileFields,formProps()),html=renderToStaticMarkup(form);
ok(html.includes('只是常见选项')&&html.includes('可以不选'),'preset lists are explicitly non-exhaustive');ok(html.includes('自由补充：你想让分身了解什么'),'free text is visibly available');ok(!find(form,n=>n.type==='details'),'free text and region are not hidden in an advanced accordion');ok(html.includes('已有的确认文件入口'),'existing safe document input can be retained');
const about=find(form,n=>n.type==='textarea');eq(about.props.maxLength,1600);about.props.onChange({target:{value:'想了解就业，也可能升学；暂时未决定。'}});eq(value.about,'想了解就业，也可能升学；暂时未决定。');
form=full.render(full.exports.ProfileFields,formProps());const stageLabel=find(form,n=>n.type==='label'&&find(n,c=>c.type==='span'&&c.props.children==='自己填写现在的阶段或关注点'));const stageInput=find(stageLabel,n=>n.type==='input');stageInput.props.onChange({target:{value:'想做未在选项里列出的事'}});eq(value.stage,'想做未在选项里列出的事','custom stage is not replaced by a preset');eq(stageInput.props.maxLength,70);
form=full.render(full.exports.ProfileFields,formProps());find(form,n=>n.type==='button'&&n.props.children?.some?.(c=>c?.type==='span'&&c.props.children==='只是好奇')).props.onClick();eq(value.stage,'只是好奇');form=full.render(full.exports.ProfileFields,formProps());find(form,n=>n.type==='button'&&n.props.children?.some?.(c=>c?.type==='span'&&c.props.children==='只是好奇')).props.onClick();eq(value.stage,'','preset stage can be cleared');
const arrayFields=[];function walk(n){if(!n)return;if(Array.isArray(n)){n.forEach(walk);return;}if(typeof n!=='object')return;if(n.type===full.exports.ProfileChoices)arrayFields.push(n);walk(n.props?.children);}walk(form);
eq(arrayFields.map(n=>n.props.maxLength),[50,70,100,150],'all four custom lists match existing server field bounds');ok(arrayFields.every(n=>n.props.value.length===0),'choosing no listed items is supported');
console.log(JSON.stringify({passed:true,checks,scope:'Actual profile component handlers and SSR; synthetic values, no API/provider/production calls'}));
