import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root='/workspace/sites/possible-selves-island';
const fixture=resolve(root,'components/creator-draft-recovery-test.mjs');
const original=readFileSync(fixture,'utf8');
const cut=original.indexOf('const h = harness(); await h.settle();');
if(cut<0)throw Error('Existing controlled harness boundary changed');
const prefix=original.slice(0,cut).replaceAll('import.meta.url',JSON.stringify(new URL('file://'+fixture).href));
const tests=String.raw`
const walk=(n,p,out=[])=>{if(!n||typeof n!=='object')return out;if(Array.isArray(n)){n.forEach(v=>walk(v,p,out));return out;}if(p(n))out.push(n);walk(n.props?.children,p,out);return out;};
const label=n=>n==null||typeof n==='boolean'?'':typeof n!=='object'?String(n):Array.isArray(n)?n.map(label).join(''):label(n.props?.children);
const button=(t,s)=>walk(t,n=>n.type==='button'&&label(n)===s)[0];
const field=(t,s)=>{const l=walk(t,n=>n.props?.label===s)[0];return walk(l,n=>['input','textarea','select'].includes(n.type))[0];};
const capture=t=>walk(t,n=>n.props?.className==='cp-method-editor').map((n,i)=>({name:field(n,'子能力名称 '+(i+1)).props.value,description:field(n,'这项能力帮助做什么').props.value,appliesTo:field(n,'遇到什么情况适用').props.value,inputs:field(n,'需要先了解哪些条件或材料').props.value,steps:field(n,'如何判断、处理、反馈和调整（每行一步，最多8步）').props.value,output:field(n,'最后交付什么').props.value,limits:field(n,'限制、不能保证什么、何时停止或换方法').props.value}));
function method(id,over={}){return{id,name:id,description:'说明-'+id,appliesTo:'适用-'+id,inputs:'输入-'+id,steps:['步骤-'+id],output:'输出-'+id,limits:'限制-'+id,sourceIds:[],dependencies:['conversation'],needsUserMaterial:false,...over};}
async function scenario(methods){const h=harness(new Map(),true);const lib=library(4);lib.packages[0].content={...content(),methods};h.setLibrary(lib);let tree=await h.settle();const select=walk(tree,n=>n.type==='select'&&n.props['aria-label']==='编辑已有能力包')[0];select.props.onChange({target:{value:'package-one'}});tree=await h.settle();const before=capture(tree);const merge=button(tree,'合并到上一项（继续核对条件与限制）');assert.ok(merge,'Actual merge UI control exists');merge.props.onClick();tree=await h.settle();const after=capture(tree);const serialized=JSON.stringify(after);const result={before,after,methodCountBefore:before.length,methodCountAfter:after.length,requests:h.calls,mutations:h.mutations,notice:walk(tree,n=>n.props?.className==='cp-notice').map(label)};h.unmount();return result;}
const counterexample=await scenario([method('A'),method('B',{description:'唯一描述UX37-DESC-B',appliesTo:'仅限岗位核对UX37-APPLIES-B',inputs:'必须提供书面同意UX37-INPUT-B',limits:'不得把考虑写成决定UX37-LIMIT-B'})]);
assert.equal(counterexample.methodCountAfter,1);
const retained=JSON.stringify(counterexample.after);
counterexample.lostUniqueFields=['UX37-DESC-B','UX37-APPLIES-B','UX37-INPUT-B','UX37-LIMIT-B'].filter(marker=>!retained.includes(marker));
assert.deepEqual(counterexample.lostUniqueFields,['UX37-DESC-B','UX37-APPLIES-B','UX37-INPUT-B','UX37-LIMIT-B']);
assert.equal(counterexample.after[0].steps,'步骤-A\n步骤-B');assert.equal(counterexample.after[0].output,'输出-A\n输出-B');assert.equal(counterexample.mutations.length,0);
const control=await scenario([method('A'),method('B',{description:'说明-A',appliesTo:'适用-A',inputs:'输入-A',limits:'限制-A'})]);
assert.equal(control.after[0].limits,'限制-A');assert.equal(control.after[0].inputs,'输入-A');assert.equal(control.after[0].steps,'步骤-A\n步骤-B');assert.equal(control.after[0].output,'输出-A\n输出-B');assert.equal(control.mutations.length,0);
const result={id:'UX37-creator-merge-repro',reproduced:true,basis:'Actual current CreatorWorkspace UI handler under established controlled React/library/storage harness',counterexample,control,realProviderRequests:0,productionWrites:0,notVerified:['Rendered browser interaction','Production stored package after merge/save','Model execution consequences'],conclusion:'Actual merge removes second method and retains its steps/output, but loses its distinct description/appliesTo/inputs/limits from all remaining method fields; no preservation/review copy is exposed by this handler. Button text asks user to recheck but does not retain those source fields.'};
writeFileSync(resolve(root,'outputs/ux37/merge-repro-result.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({reproduced:true,cases:2,actualHandler:true,lostUniqueFields:counterexample.lostUniqueFields,normalMergedStepsAndOutput:true,mutations:0,realProviderRequests:0,productionWrites:0,result:'outputs/ux37/merge-repro-result.json'}));
`;
const generated=resolve(root,'outputs/ux37/merge-repro.generated.mjs');writeFileSync(generated,"import {writeFileSync} from 'node:fs';\n"+prefix+'\n'+tests);await import(new URL('file://'+generated).href);
