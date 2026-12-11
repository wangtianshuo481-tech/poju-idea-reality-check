import '../b34/ts-hooks.mjs';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';import * as React from 'react';import {renderToString} from 'react-dom/server';import * as jsxRuntime from 'react/jsx-runtime';
const I=await import('../../components/poju/poju-i18n.tsx'),{LANGS}=await import('../../lib/i18n/languages.ts');
const {CAT}=await import('../../lib/i18n/cat-catalogue-read.ts'),{getLocaleMessages}=await import('../../lib/i18n/locale-messages.ts');let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
let state={loading:false,error:null},resultRows;const row={kind:'jp_school',id:'F101110100010',rev:1,state:'active',labCount:21,directoryCount:1,data:{name:'Original <script>school</script>',schoolCode:'F101110100010',prefecture:'北海道',ownership:'national',skill:{id:'school-skill',evidence:'institution-record',steps:[],sources:[]}}};
const stub=()=>null,api={useSpace:()=> 'real',useU:()=>({data:null}),newKey:()=> 'test'};
const compiled=ts.transpileModule(readFileSync(new URL('../../components/unified/u-japan.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,module={exports:{}};
const stats={counts:{jp_school:{active:826}},labKinds:{lab:5863,directory:105},catalogSkillCounts:{school:825,lab:5861,directory:105},facultyCount:594,facultySchools:[],facultyFacets:{clusters:[],evidence:{}}};
vm.runInNewContext('(function(require,module,exports){'+compiled+'})',{URL,URLSearchParams,console})(name=>{
 if(name==='react')return React;if(name==='react/jsx-runtime')return jsxRuntime;if(name.endsWith('poju-i18n'))return I;if(name.endsWith('u-api'))return api;
 if(name.endsWith('u-catalogue-discovery-state'))return {useCatalogueDiscoveryState:initial=>React.useState(initial)};
 if(name.endsWith('u-catalogue-query'))return {useCatalogueQuery:path=>({data:path==='/ref/stats'?stats:{offset:20,limit:20,total:825,items:resultRows??[row]},...state,reload:async()=>{}})};
 if(name.endsWith('u-faculty-detail'))return {facultyField:data=>({lang:'ja',text:data.field}),FacultyDetail:stub};
 if(name.endsWith('u-kit'))return {ErrorBox:stub,Loading:()=>React.createElement('p',null,I.t('正在载入…')),Empty:stub,Badge:stub};
 return new Proxy({},{get:()=>stub});
},module,module.exports);
for(const {id} of LANGS){await I.setLang(id);const messages=await getLocaleMessages(id);for(const key of Object.keys(CAT)){const translated=I.t(key,{page:2,pages:42});ok(id==='zh'||translated!==key,'translated catalogue label '+id+key);if(messages)ok(typeof messages[key]==='string','lazy loader includes '+id+key);}
 for(const phase of ['ready','loading','failed']){state={loading:phase==='loading',error:phase==='failed'?Object.assign(Error('hidden transport details'),{code:'NETWORK'}):null};const html=renderToString(React.createElement(module.exports.Finder,{library:true,allowFaculty:true,onChoose(){}}));ok(html.includes((6686).toLocaleString(id)),'actual total is rendered '+id);ok(html.includes('&lt;script&gt;school&lt;/script&gt;'),'source text escaped '+id);ok(!html.includes('hidden transport details'),'no raw transport text '+id);ok(html.includes(I.t('第 {page} / {pages} 页',{page:2,pages:42})),'confirmed page appears '+id);if(phase==='loading')ok(html.includes('aria-busy="true"'),'real busy state '+id);if(phase==='failed')ok(html.includes(I.t('新结果未能读取，当前仍显示上次成功的列表。')),'retained-page failure '+id);if(id==='en')ok(Object.values(CAT).every(pair=>!/[\u3400-\u9fff]/.test(pair[0])),'English system labels localized; official Japanese prefecture options stay original');}
}
await I.setLang('zh');
state={loading:false,error:null};
const bundle={id:'attached-original',version:'2026-11-17',checkedOn:'2026-11-16',sha256:'1'.repeat(64),when:'原包使用说明',steps:['原版步骤'],sources:[]};
const faculty={id:'faculty',rev:2,kind:'jp_faculty',data:{name:'教員名',title:'教授',field:'工学',university:'大学',profileUrl:'https://school.example.edu/profile',skill:{id:'platform-note',version:'r2',steps:[]}}};
const lab={id:'lab',rev:1,kind:'jp_lab',data:{name:'研究室名',university:'大学',cardKind:'lab',evidence:'official-directory',url:'https://school.example.edu/labs',skill:bundle}};
const dir={id:'dir',rev:1,kind:'jp_lab',data:{name:'研究科一覧',university:'大学',cardKind:'directory',url:'https://school.example.edu/index'}};
for(const [item,label,source,attached] of [
 [row,'大学资料卡','原文入口待核',true],[lab,'研究室资料卡','校方研究目录',true],[faculty,'导师资料卡','校方导师档案原文',true],[dir,'校方研究目录','school.example.edu',false],
]){
 resultRows=[item];
 const html=renderToString(React.createElement(module.exports.Finder,{library:true,objectDirectory:true,allowFaculty:true,onChoose(){}}));
 ok(html.includes('6,689')&&!html.includes('6,686'),'object directory totals come from active records, including those without an attached Skill');
 ok(html.includes(label)&&html.includes('校方来源')&&html.includes(source),'school, lab, faculty and directory expose their distinct identity and source: '+item.kind);
 ok(html.includes('查看随附的 Skill')===attached,'only actual bundles can open as Skills: '+item.id);
 if(item===faculty)ok(!html.includes('SKILL.md'),'a platform-curated profile does not imply a Markdown package');
}
const attached=renderToString(React.createElement(module.exports.SkillDetail,{skill:bundle}));
ok(['SKILL.md','attached-original','2026-11-17','原包使用说明','原版步骤'].every(part=>attached.includes(part)),'attached package retains actual format, version and original source instructions');
console.log(JSON.stringify({checks,languages:LANGS.length,renders:LANGS.length*3}));
