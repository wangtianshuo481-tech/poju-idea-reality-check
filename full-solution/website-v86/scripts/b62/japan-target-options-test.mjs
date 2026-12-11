import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as M from '../../lib/unified/japan-target-options.ts';
let checks=0;const eq=(a,b,msg)=>{assert.deepEqual(a,b,msg);checks++;},ok=(v,msg)=>{assert.ok(v,msg);checks++;};
for(const lang of ['zh','ja','en']){
 const fields=M.JAPAN_TARGET_FIELDS[lang];eq(M.targetContentLanguage({japan:{}},{kind:'prepare'},fields),lang,'exact saved field group');
 eq(M.targetContentLanguage({},{kind:'prepare'},fields),null,'non-Japan cannot gain options');eq(M.targetContentLanguage({japan:{}},{kind:'custom'},fields),null,'custom step stays authored');eq(M.targetContentLanguage({japan:{}},{kind:'prepare'},[...fields].reverse()),null,'schema order is exact');
 for(const field of ['degree','category','direction']){
  eq(M.targetOptionId(field,'',lang),'','no silent default');eq(M.targetOptionId(field,'custom\nexisting',lang),'other','existing arbitrary work preserved as Other');
  for(const option of M.TARGET_OPTIONS[field])eq(M.targetOptionValue(field,option.id,lang),option.values[lang],'canonical value uses content language');
  eq(M.targetOptionValue(field,'unsure',lang),M.UNKNOWN_TARGET[lang],'exact parser-compatible unknown');eq(M.targetOptionValue(field,'other',lang),null,'Other is not a stored enum');
 }
 eq(M.entryTermValue('2028','4',lang),lang==='en'?'2028-04':'2028年4月','explicit year and month');eq(M.entryTermValue('2028','',lang),lang==='en'?'2028':'2028年','no default month');eq(M.entryTermValue('2028','unsure',lang),M.UNKNOWN_TARGET[lang],'month unknown canonical');eq(M.entryTermParts('2028-04',lang),{year:'2028',month:'4'},'ISO prior value recognized without rewriting');eq(M.entryTermParts('来年\n要相談',lang),{year:'other',month:''},'multiline prior value classified only');
}
for(const from of ['zh','ja','en'])for(const to of ['zh','ja','en']){
 for(const field of ['degree','category','direction'])for(const option of M.TARGET_OPTIONS[field])eq(M.targetOptionId(field,option.values[from],to),option.id,'existing canonical option recognized across UI language changes');
 eq(M.targetOptionId('degree',M.UNKNOWN_TARGET[from],to),'unsure','existing unknown recognized across UI languages');eq(M.entryTermParts(M.UNKNOWN_TARGET[from],to),{year:'unsure',month:'unsure'},'existing unknown intake recognized across UI languages');
}
ok(M.entryYears(2026,'2024').includes('2024'),'previous authored year is available');eq(M.entryYears(2026,'').length,11,'current year through current+10');
// Execute actual controlled component handlers: no request APIs exist in this component.
let ui='en',state=[],si=0,value='',changes=[];
const React={useState(initial){const i=si++;if(!(i in state))state[i]=initial;return[state[i],next=>state[i]=next];}};
const jsx=(type,props)=>({type,props});const module={exports:{}};
const code=ts.transpileModule(readFileSync(new URL('../../components/unified/u-japan-target-options.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
vm.runInNewContext('(function(require,module,exports){'+code+'})',{Date,Intl})(name=>name==='react'?React:name==='react/jsx-runtime'?{jsx,jsxs:jsx}:name.endsWith('japan-target-options')?M:name.endsWith('poju-i18n')?{t:key=>ui+':'+key,keep:value=>value,locale:()=>ui==='ja'?'ja-JP':ui==='zh'?'zh-CN':'en-US'}:name.endsWith('.css')?{}:(()=>{throw Error(name)})(),module,module.exports);
const nodes=(node,p)=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(n=>nodes(n,p)):[...(p(node)?[node]:[]),...nodes(node.props?.children,p)];
const render=(field,lang='ja',extra={})=>{si=0;return module.exports.JapanTargetOptions({id:'field',label:'Saved field',field,value,contentLanguage:lang,onChange:next=>{changes.push(next);value=next;},...extra});};
let tree=render('degree');eq(value,'','render does not set a default');eq(changes,[],'render does not write');let select=nodes(tree,n=>n.type==='select')[0];select.props.onChange({target:{value:'master'}});eq(value,'修士','English UI selection still writes Japanese saved key language');
ui='zh';tree=render('degree');eq(value,'修士','switching UI language preserves exact content');eq(nodes(tree,n=>n.type==='select')[0].props.value,'master','same canonical option remains selected');
select=nodes(tree,n=>n.type==='select')[0];select.props.onChange({target:{value:'other'}});tree=render('degree');eq(value,'修士','opening Other does not erase prior work');const input=nodes(tree,n=>n.type==='input')[0];input.props.onChange({target:{value:'独自の課程\n相談中'}});tree=render('degree');eq(nodes(tree,n=>n.type==='textarea')[0].props.value,'独自の課程\n相談中','multiline custom work retained');eq(nodes(tree,n=>n.type==='textarea')[0].props.maxLength,8000,'workbench original limit preserved');
state=[];value='硕士';changes=[];ui='en';tree=render('degree','en');eq(nodes(tree,n=>n.type==='select')[0].props.value,'master','changing content-language prop recognizes prior Chinese choice');eq(value,'硕士','prior Chinese value remains exact');eq(changes,[],'canonical recognition never calls onChange');
state=[];value='不确定';changes=[];tree=render('degree','en');eq(nodes(tree,n=>n.type==='select')[0].props.value,'unsure','changing content-language recognizes prior Chinese unknown');eq(value,'不确定','unknown text retained');eq(changes,[],'unknown recognition never writes');tree=render('term','ja');eq(nodes(tree,n=>n.type==='select')[0].props.value,'unsure','intake unknown recognized after language change');eq(changes,[],'intake language change never writes');
state=[];value='';changes=[];tree=render('term','en');let selects=nodes(tree,n=>n.type==='select');eq(selects[0].props.value,'','year has no default');ok(selects[1].props.disabled,'month waits for year');selects[0].props.onChange({target:{value:'2028'}});tree=render('term','en');selects=nodes(tree,n=>n.type==='select');eq(selects[1].props.value,'','choosing year never selects a month');ok(selects[1].props.required,'known year requires explicit month before native form submit');selects[1].props.onChange({target:{value:'4'}});eq(value,'2028-04','actual month handler builds parser-compatible date');
state=[];value='custom original';changes=[];tree=render('term','zh',{maxLength:40});eq(nodes(tree,n=>n.type==='input')[0].props.value,'custom original','custom date rendered without mutation');eq(nodes(tree,n=>n.type==='input')[0].props.maxLength,40,'creation/edit limit retained');eq(changes,[],'custom date has no autosave');
// Display copy explains intended application information; raw keys and values remain unchanged.
const text=node=>node==null?'':typeof node!=='object'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.props?.children);
state=[];value='硕士';changes=[];ui='zh';tree=render('degree','zh');ok(text(tree).includes('想申请的学位或课程'),'degree asks for desired course');ok(text(tree).includes('不是目前已获得的学历'),'degree explains it is not an existing qualification');eq(value,'硕士','clear labels never rewrite the selected value');eq(changes,[],'display copy sends no changes');
state=[];value='';tree=render('term','zh');ok(text(tree).includes('希望什么时候入学？'),'term asks for desired intake');ok(text(tree).includes('不是提交申请的时间'),'intake differs from application submission');
state=[];tree=render('category','zh');ok(text(tree).includes('实际申请方式以学校当年的招生说明为准'),'school remains authority');ok(text(tree).includes('还没确定'),'unknown choice is plain language');
eq(module.exports.japanTargetArtifactLabel('学位',M.JAPAN_TARGET_FIELDS.zh),'zh:申请课程','feedback field label identifies intended course');eq(module.exports.japanTargetArtifactLabel('学位',['学位']),null,'arbitrary author field label is not rewritten');
const knownInstruction='先写清申请对象：入学年月、学位、研究方向和选拔类别（选拔类别不确定可以写「不确定」）。';
const builtin={kind:'prepare',instruction:knownInstruction,artifact:{fields:[...M.JAPAN_TARGET_FIELDS.zh]}};
ok(module.exports.isBuiltInJapanTargetStep({japan:{}},builtin),'exact built-in instruction can receive display copy');ok(!module.exports.isBuiltInJapanTargetStep({japan:{}},{...builtin,instruction:'老师写的原始要求'}),'arbitrary teacher instruction remains original');ok(!module.exports.isBuiltInJapanTargetStep({},builtin),'generic matching labels cannot rewrite instructions');
eq(module.exports.japanTargetFailureHelp({japan:{}},{...builtin,failureHelp:'做不下去时，写下卡在哪里，先看最后一步的示范。'}),'zh:写下你想完成的事、希望达到的结果，或希望获得的帮助。','known built-in failure help uses goal-based wording');eq(module.exports.japanTargetFailureHelp({japan:{}},{...builtin,failureHelp:'老师自己的帮助文字'}),null,'teacher-authored help remains original');
console.log(JSON.stringify({passed:true,checks,productionWrites:0,networkRequests:0}));
