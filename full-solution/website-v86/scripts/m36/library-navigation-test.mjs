// Exercise the actual library component, catalogue and route parser without an account or model call.
import '../b34/ts-hooks.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const {guideMethods,GUIDE_METHODS_ORIGIN}=await import('../../lib/unified/guide-methods.ts');

const jsx=(type,props)=>({type,props});
const requests=[];
let stats={catalogSkillCounts:{school:41,lab:170,directory:13},facultyCount:62};
let filter='all';
const dependencies={
 react:{useState:()=>[filter,value=>{filter=value;}]},
 'react/jsx-runtime':{jsx,jsxs:jsx},
 'lucide-react':{},
 '../poju/poju-i18n':{t:key=>key,fmtNum:n=>String(n)},
 './u-catalogue-query':{useCatalogueQuery:path=>{requests.push(path);return {data:stats,error:stats?null:Error('stats unavailable')};}},
 './u-api':{useU:path=>{
  requests.push(path);
  return{data:{methods:guideMethods('zh'),origin:GUIDE_METHODS_ORIGIN,lang:'zh'}};
 }},
 './u-kit':{},'./u-library.css':{},
};
function load(file,modules){
 const code=ts.transpileModule(readFileSync(new URL('../../'+file,import.meta.url),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},
 }).outputText;
 const module={exports:{}};
 vm.runInNewContext('(function(require,exports){'+code+'})',{URLSearchParams})(name=>modules[name]??{},module.exports);
 return module.exports;
}
function nodes(tree){
 if(!tree||typeof tree!=='object')return [];
 if(Array.isArray(tree))return tree.flatMap(nodes);
 return [tree,...nodes(tree.props?.children)];
}
const library=load('components/unified/u-resource-library.tsx',dependencies);
const hubLinks=nodes(library.ResourceLibrary()).filter(n=>n.type==='a').map(n=>n.props.href);
assert(hubLinks.includes('#/library/methods')&&hubLinks.includes('#/library/objects'));
assert.equal(new Set(hubLinks).size,hubLinks.length);
assert.equal(requests.length,0);
const all=nodes(library.GuidanceLibrary());
const anchors=all.filter(n=>n.type==='a').map(n=>n.props.href);
for(const href of ['#/library/objects','#/library/coverage','#/studio','#/library/saved','#/library/installs','#/library/shared','#/library/versions','#/library/free','#/library/system'])assert(anchors.includes(href),href);
const categoryLinks=all.filter(n=>n.type==='a'&&n.props.href.startsWith('#/library/objects?'));
assert.deepEqual(categoryLinks.map(n=>n.props.href.split('=')[1]),['jp_school','lab','jp_faculty','directory']);
assert.deepEqual(categoryLinks.map(n=>nodes(n).find(n=>n.type==='strong').props.children),['41','170','62','13']);
assert.equal(all.find(n=>n.props?.className==='rl-catalog-total').props.children,'286');
stats=null;
const unavailable=nodes(library.GuidanceLibrary());
assert.equal(unavailable.filter(n=>n.type==='a'&&n.props.href.startsWith('#/library/objects?')).length,4,'all directories remain reachable without stats');
assert.ok(!unavailable.some(n=>n.props?.className==='rl-catalog-total'),'no fabricated count');
const methodLinks=tree=>tree.filter(n=>n.type==='a'&&n.props.href.startsWith('#/own?'));
assert.equal(methodLinks(all).length,guideMethods('zh').length);
assert.equal(all.filter(n=>n.type==='details').length,guideMethods('zh').length);
all.find(n=>n.type==='button'&&n.props.children==='研究').props.onClick();
const research=methodLinks(nodes(library.GuidanceLibrary())).map(n=>n.props.href);
assert.deepEqual(research,guideMethods('zh').filter(m=>m.purpose==='research').map(m=>'#/own?method='+m.id));
const OwnStartPage=()=>{},LibraryHome=()=>{};
const {SelvesView}=load('components/products/selves-product.tsx',{
 ...dependencies,'../unified/u-resource-library':library,'../unified/u-library':{LibraryHome},'../unified/u-japan':{OwnStartPage},
});
const route=hash=>SelvesView({hash,go(){}});
assert.equal(route('#/library').type,library.ResourceLibrary);
assert.equal(route('#/library/methods').type,library.GuidanceLibrary);
assert.equal(route('#/library/objects').props.initialTab,'discover');
for(const category of ['jp_school','lab','jp_faculty','directory']){
 const view=route('#/library/objects?kind='+category);
 assert.equal(view.props.initialTab,'discover');assert.equal(view.props.initialKind,category);assert.equal(view.props.directCategory,true);
}
assert.equal(route('#/library/objects?kind=invalid').props.directCategory,false);
assert.equal(route('#/library/objects').props.directCategory,false);
assert.equal(route('#/library/shared').props.initialTab,'shared');
assert.equal(route('#/library/discover').props.initialTab,'discover');
assert.equal(route(research[0]).type,OwnStartPage);
assert.equal(route(research[0]).props.initialMethodId,guideMethods('zh').find(m=>m.purpose==='research').id);
assert.equal(route('#/own').props.initialMethodId,undefined);
assert.equal(route('#/own?method=%3Cbad%3E').props.initialMethodId,undefined);
assert.deepEqual([...new Set(requests)].sort(),['/guide-methods','/ref/stats']);
console.log(JSON.stringify({catalogueMethods:methodLinks(all).length,distinctHubLinks:hubLinks.length,researchMethods:research.length,productionWrites:0}));
