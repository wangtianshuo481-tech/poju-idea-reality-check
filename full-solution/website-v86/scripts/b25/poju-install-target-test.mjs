// New UI (破局AI), 2026-11-07 status review follow-ups:
//  - adding a platform method needs a self on the server and enables it in that self's chat; the page used to pick the
//    first self quietly. Now: picked self, else the task's linked self, else the only/first; with several selves a
//    picker says where it goes and that it is enabled in that self's chat;
//  - the full version (/classic) and the life scene (/island) no longer send the owner back to the new home.
// Pure render of the picker plus source checks; no browser, no server, no model.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const text=n=>n==null||typeof n==='boolean'?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const all=(t,p,r=[])=>{if(Array.isArray(t)){t.forEach(n=>all(n,p,r));return r;}if(!t||typeof t!=='object')return r;if(p(t))r.push(t);all(t.props?.children,p,r);return r;};
const src=p=>readFileSync(resolve(root,p),'utf8');
const mod={exports:{}};vm.runInNewContext(ts.transpileModule(src('components/poju/poju-self-picker.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{exports:mod.exports,module:mod,require:n=>n==='react/jsx-runtime'?JSX:n==='react'?React:(()=>{throw Error('unexpected '+n)})()});
const {installSelf,SelfPicker}=mod.exports;
const A={id:'a',name:'合成论文分身'},B={id:'b',name:'合成求职分身'};

// 1 Which self.
eq(installSelf({selves:[]}),null,'no self: nothing to add to');
eq(installSelf({selves:[A]})?.id,'a','one self: that one');
eq(installSelf({selves:[A,B]},null,'b')?.id,'b','the task-linked self comes before the first');
eq(installSelf({selves:[A,B]},'a','b')?.id,'a','the owner\'s pick comes first');
eq(installSelf({selves:[A,B]},'gone','b')?.id,'b','a pick that no longer exists falls back to the linked self');
eq(installSelf({selves:[A,B]},null,'gone')?.id,'a','a linked self that no longer exists falls back to the first');

// 2 The picker says where it goes.
eq(SelfPicker({world:{selves:[]},value:null,onChange(){}}),null,'no picker without a self');
{const t=SelfPicker({world:{selves:[A]},value:'a',onChange(){}});ok(text(t).includes('加入到“合成论文分身”'),'one self: named');ok(text(t).includes('也会在该分身的聊天里启用'),'says it is enabled in that self\'s chat');eq(all(t,n=>n.type==='select').length,0,'no select for one self');}
{let chosen=null;const t=SelfPicker({world:{selves:[A,B]},value:'b',onChange:id=>chosen=id});const sel=all(t,n=>n.type==='select')[0];
 ok(sel,'several selves: a select');eq(sel.props['aria-label'],'加入到哪个分身','labelled');eq(sel.props.value,'b','shows the current choice');eq(all(sel,n=>n.type==='option').map(o=>text(o)),['合成论文分身','合成求职分身'],'every self listed');
 sel.props.onChange({target:{value:'a'}});eq(chosen,'a','choosing reports the self');ok(text(t).includes('也会在该分身的聊天里启用'),'note shown with several selves');}

// 3 The three places that add a method use it (no quiet selves[0]).
const app=src('components/poju/poju-app.tsx'),guide=src('components/poju/poju-guide.tsx'),work=src('components/poju/poju-workspace.tsx');
for(const [name,s] of [['discover',app],['guide detail',guide],['task drawer',work]]){ok(/installSelf\(world,pick/.test(s),`${name}: the target comes from installSelf`);ok(s.includes('<SelfPicker'),`${name}: the picker is shown`);}
ok(!/const self=world\.selves\[0\]/.test(app+guide),'no quiet selves[0] on discover or guide detail');
ok(/ensure\(m\.id,t\.assignment\?\.selfId\)/.test(guide),'"用在这件事" adds to the chosen task\'s linked self');

// 4 Return links.
ok(src('components/studio-app.tsx').includes('return_to=%2Fclassic"'),'/classic sign-in comes back to /classic');
ok(src('components/island-app.tsx').includes('return_to=%2Fisland"'),'/island sign-in comes back to /island');
ok(src('app/island/page.tsx').includes('href="/classic"'),'/island back link goes to the full version, which has the selves');
// 2026-11-13: the combined workspace moved from / to /all (/ now chooses one of the three products), so it signs in back to /all
ok(src('components/poju/poju-app.tsx').includes('return_to=%2Fall"'),'the combined workspace returns to /all');
console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,scope:'破局AI: platform methods go to the picked / task-linked / only self with a visible picker and note; /classic and /island links return to themselves.'}));
