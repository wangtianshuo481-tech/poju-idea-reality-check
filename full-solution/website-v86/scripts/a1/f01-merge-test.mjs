import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const checkout=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const fixture=resolve(checkout,'components/creator-draft-recovery-test.mjs'),source=readFileSync(fixture,'utf8');
const cut=source.indexOf('const h = harness(); await h.settle();');
if(cut<0)throw Error('Established creator harness boundary changed');
const prefix=source.slice(0,cut).replaceAll('import.meta.url',JSON.stringify(pathToFileURL(fixture).href)).replace('return { render, settle,', 'return { load, render, settle,').replace('assert.deepEqual(a, b, note)', "assert.deepEqual(a && typeof a === 'object' ? json(a) : a, b && typeof b === 'object' ? json(b) : b, note)");
const tests=String.raw`
const walk=(n,p,out=[])=>{if(!n||typeof n!=='object')return out;if(Array.isArray(n)){n.forEach(v=>walk(v,p,out));return out;}if(p(n))out.push(n);walk(n.props?.children,p,out);return out;};
const label=n=>n==null||typeof n==='boolean'?'':typeof n!=='object'?String(n):Array.isArray(n)?n.map(label).join(''):label(n.props?.children);
const button=(t,s)=>walk(t,n=>n.type==='button'&&label(n)===s)[0];
const field=(t,s)=>{const l=walk(t,n=>n.props?.label===s)[0];return walk(l,n=>['input','textarea','select'].includes(n.type))[0];};
const capture=t=>walk(t,n=>n.props?.className==='cp-method-editor').map((n,i)=>({name:field(n,'子能力名称 '+(i+1)).props.value,description:field(n,'这项能力帮助做什么').props.value,appliesTo:field(n,'遇到什么情况适用').props.value,inputs:field(n,'需要先了解哪些条件或材料').props.value,steps:field(n,'如何判断、处理、反馈和调整（每行一步，最多8步）').props.value,output:field(n,'最后交付什么').props.value,limits:field(n,'限制、不能保证什么、何时停止或换方法').props.value}));
const method=(id,extra={})=>({id,name:'方法'+id,description:'说明'+id,appliesTo:'仅在考虑'+id,inputs:'必须提供原文'+id,steps:['先核对'+id],output:'反馈'+id,limits:'不得把考虑改成决定'+id,sourceIds:[],dependencies:['conversation'],needsUserMaterial:false,...extra});
const A=method('A'),B=method('B',{description:'唯一描述UX37-DESC-B',appliesTo:'仅限岗位核对UX37-APPLIES-B',inputs:'必须提供书面同意UX37-INPUT-B',limits:'不得把考虑写成决定UX37-LIMIT-B',needsUserMaterial:true,dependencies:['selected_text']});
async function open(methods,lib=library(4),world){const h=harness(new Map(),true);lib.packages[0].content={...lib.packages[0].content,methods};h.setLibrary(lib);let tree=await h.settle(world?{world}:undefined);walk(tree,n=>n.type==='select'&&n.props['aria-label']==='编辑已有能力包')[0].props.onChange({target:{value:lib.packages[0].id}});tree=await h.settle();return {h,tree};}
const merge=t=>button(t,'合并到上一项（继续核对条件与限制）');
const review=t=>walk(t,n=>n.type==='input'&&n.props['data-merge-review-field']).forEach(n=>n.props.onChange({target:{checked:true}}));
// Original real component counterexample now has a preview and retains both editors until explicit confirmation.
let {h,tree}=await open([A,B]);const before=capture(tree);merge(tree).props.onClick();tree=await h.settle();eq(capture(tree),before,'Opening merge must preserve both original methods');
ok(walk(tree,n=>n.props?.['aria-label']==='核对合并子能力')[0],'Actual preview is exposed');
for(const marker of ['UX37-DESC-B','UX37-APPLIES-B','UX37-INPUT-B','UX37-LIMIT-B'])ok(label(tree).includes(marker),'Both original conditions visible: '+marker);
eq(button(tree,'确认合并到草稿').props.disabled,true,'Unreviewed differences block confirmation');eq(h.mutations.length,0);
button(tree,'取消合并，保留两项').props.onClick();tree=await h.settle();eq(capture(tree),before,'Cancel preserves all original text fields');eq(h.mutations.length,0);h.unmount();
// All fields, IDs, arrays, flags and length limits are exercised independently through the client pure contract.
const module=harness().load(resolve(root,'lib/capability-merge.ts'));
const {createCapabilityMerge,checkCapabilityMerge}=module;
const originalA=json(A),originalB=json(B),preview=createCapabilityMerge(A,B);
eq(A,originalA);eq(B,originalB);eq(preview.candidate.id,A.id);eq(preview.candidate.needsUserMaterial,true);eq(preview.candidate.dependencies,['conversation','selected_text']);
for(const f of ['description','appliesTo','inputs','output','limits']){ok(preview.candidate[f].includes(A[f]));ok(preview.candidate[f].includes(B[f]));}
const reviewed=preview.reviewFields;
eq(checkCapabilityMerge(preview.candidate,reviewed,[]).length>0,true,'Missing individual review acknowledgements are blocked by caller');
const valid=checkCapabilityMerge(preview.candidate,reviewed,reviewed);eq(valid,[],'Reviewed complete candidate matches fixed schema limits');
for(const [field,limit]of Object.entries({name:60,description:600,appliesTo:600,inputs:600,output:800,limits:800})){const oversized={...preview.candidate,[field]:'超'.repeat(limit+1)};ok(checkCapabilityMerge(oversized,reviewed,reviewed).some(x=>x.field===field),'Field limit: '+field);}
ok(checkCapabilityMerge({...preview.candidate,steps:Array(9).fill('步骤')},reviewed,reviewed).some(x=>x.field==='steps'));
ok(checkCapabilityMerge({...preview.candidate,steps:['长'.repeat(501)]},reviewed,reviewed).some(x=>x.field==='steps'));
ok(checkCapabilityMerge({...preview.candidate,sourceIds:Array.from({length:9},(_,i)=>'source-'+i)},reviewed,reviewed).some(x=>x.field==='sourceIds'));
const same=createCapabilityMerge(A,{...A,id:'B'});eq(same.candidate.description,A.description);eq(same.candidate.steps,A.steps);eq(same.reviewFields,[],'Identical source text does not invent conflicts');
const withReferences=createCapabilityMerge({...A,steps:['共同步骤','甲步骤'],sourceIds:['s1','s2']},{...B,steps:['共同步骤','乙步骤'],sourceIds:['s2','s3']});
eq(withReferences.candidate.sourceIds,['s1','s2','s3']);eq(withReferences.candidate.steps,['共同步骤','甲步骤','共同步骤','乙步骤']);eq(withReferences.candidate.name,A.name+' / '+B.name);eq(withReferences.right.sourceIds,['s2','s3']);
const repeated=createCapabilityMerge({...A,steps:['观察','修正','观察']},{...B,steps:['检查','修正','检查']});eq(repeated.candidate.steps,['观察','修正','观察','检查','修正','检查'],'Steps preserve occurrences and each source sequence; a repeated instruction may be intentional');
const tooManyReferences=createCapabilityMerge({...A,sourceIds:Array.from({length:8},(_,i)=>'left-'+i)},{...B,sourceIds:['right-source']});eq(tooManyReferences.candidate.sourceIds.length,9,'Union never truncates original references');ok(checkCapabilityMerge(tooManyReferences.candidate,[],[]).some(x=>x.field==='sourceIds'));
// Editing a reviewed field revokes its acknowledgement and keeps the original conditions available.
({h,tree}=await open([A,B]));merge(tree).props.onClick();tree=await h.settle();review(tree);tree=await h.settle();eq(button(tree,'确认合并到草稿').props.disabled,false);
field(tree,'合并后的限制与停止条件').props.onChange({target:{value:'核对后的限制：'+A.limits+'；'+B.limits}});tree=await h.settle();eq(button(tree,'确认合并到草稿').props.disabled,true,'Editing resets the field review');ok(label(tree).includes(B.limits));button(tree,'取消合并，保留两项').props.onClick();tree=await h.settle();eq(capture(tree),before);h.unmount();

// The server also requires names to be unique across the whole package, including untouched methods.
({h,tree}=await open([A,B,method('C',{name:A.name+' / '+B.name})]));const threeBefore=capture(tree);merge(tree).props.onClick();tree=await h.settle();review(tree);tree=await h.settle();eq(button(tree,'确认合并到草稿').props.disabled,true);ok(label(tree).includes('重名'));
button(tree,'确认合并到草稿').props.onClick();tree=await h.settle();eq(capture(tree),threeBefore,'Handler also blocks conflicting name if called despite disabled UI');field(tree,'合并后的名称').props.onChange({target:{value:'已核对的独立合并方法'}});tree=await h.settle();review(tree);tree=await h.settle();eq(button(tree,'确认合并到草稿').props.disabled,false);button(tree,'确认合并到草稿').props.onClick();tree=await h.settle();eq(capture(tree).map(m=>m.name),['已核对的独立合并方法',A.name+' / '+B.name]);eq(h.mutations.length,0);h.unmount();
// Oversized source text remains available for review without auto-truncation or auto-merge.
({h,tree}=await open([method('A',{limits:'甲'.repeat(500)}),method('B',{limits:'乙'.repeat(500)})]));const largeBefore=capture(tree);merge(tree).props.onClick();tree=await h.settle();review(tree);tree=await h.settle();eq(button(tree,'确认合并到草稿').props.disabled,true);ok(label(tree).includes('800'));button(tree,'取消合并，保留两项').props.onClick();tree=await h.settle();eq(capture(tree),largeBefore);h.unmount();
// Actual HTTP route + isolated SQLite: UI confirmation is local only, then explicit save/refresh preserves every field.
const host=await createIslandHost({owner:'a1-f01-synthetic-owner',caller:async()=>{throw Error('F01 must never dispatch a provider');}});
const op=()=>crypto.randomUUID();let httpChecks=0;
async function req(method,path,body,status=200){const res=await host.http(method,path,body),value=await res.json();eq(res.status,status,JSON.stringify(value.error));httpChecks++;return value;}
try{const content={name:'A1合成包',description:'仅隔离验收',audience:'合成用户',creatorName:'合成作者',sharedSourceIds:[],sources:[],methods:[A,B],priceYen:0,license:'仅用于合成验收'};
let pack=(await req('POST','/capabilities/packages',{generation:1,operationId:op(),content})).package;
let lib=await req('GET','/capabilities'),world=await req('GET','/world');({h,tree}=await open([A,B],lib,world));h.setMutation(async(path,body)=>{const res=await host.http('PATCH',path.replace('/api',''),{generation:1,operationId:op(),...body}),value=await res.json();if(!res.ok)throw Object.assign(Error(value.error?.message||'合成保存失败'),{status:res.status});return value;});
merge(tree).props.onClick();tree=await h.settle();review(tree);tree=await h.settle();eq(button(tree,'确认合并到草稿').props.disabled,false);button(tree,'确认合并到草稿').props.onClick();tree=await h.settle();eq(capture(tree).length,1);eq(h.mutations.length,0,'Explicit merge affects only local draft');
await button(tree,'保存能力包草稿').props.onClick();tree=await h.settle();eq(h.mutations.length,1);const submitted=h.mutations[0].body.content.methods[0];
const fresh=(await req('GET','/capabilities')).packages.find(p=>p.id===pack.id);eq(fresh.content.methods,[submitted]);eq(fresh.version,2);for(const marker of ['UX37-DESC-B','UX37-APPLIES-B','UX37-INPUT-B','UX37-LIMIT-B'])ok(JSON.stringify(fresh.content.methods).includes(marker));eq(fresh.releases,[],'Merge/save does not publish');
const concurrent={...fresh.content,description:'另一个标签页的新版本'};await req('PATCH','/capabilities/packages/'+pack.id,{generation:1,operationId:op(),baseVersion:fresh.version,content:concurrent});field(tree,'能帮助完成什么').props.onChange({target:{value:'旧页仍要保存的本地文字'}});tree=await h.settle();await button(tree,'保存能力包草稿').props.onClick();tree=await h.settle();ok(label(tree).includes('版本')||label(tree).includes('更新'));eq(field(tree,'能帮助完成什么').props.value,'旧页仍要保存的本地文字');const afterConflict=(await req('GET','/capabilities')).packages.find(p=>p.id===pack.id);eq(afterConflict.content.description,'另一个标签页的新版本');eq(afterConflict.content.methods,[submitted]);h.unmount();
const reload=harness(new Map(),true);reload.setLibrary(await req('GET','/capabilities'));let refreshed=await reload.settle({world});walk(refreshed,n=>n.type==='select'&&n.props['aria-label']==='编辑已有能力包')[0].props.onChange({target:{value:pack.id}});refreshed=await reload.settle();eq(capture(refreshed).length,1);for(const marker of ['UX37-DESC-B','UX37-APPLIES-B','UX37-INPUT-B','UX37-LIMIT-B'])ok(JSON.stringify(capture(refreshed)).includes(marker));reload.unmount();
}finally{host.cleanup();}
const result={passed:true,checks,httpChecks,scope:'Actual CreatorWorkspace handlers plus deterministic contract and actual HTTP routes/isolated SQLite; synthetic data; no browser or production/model claim',realProviderCalls:0,productionWrites:0};writeFileSync(resolve(root,'outputs/a1/f01-merge-test-result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
`;
const out=resolve(checkout,'outputs/a1/f01-merge-test.generated.mjs');mkdirSync(dirname(out),{recursive:true});writeFileSync(out,"import {writeFileSync} from 'node:fs';\nimport {createIslandHost} from '../../scripts/island-test-host.mjs';\n"+prefix+'\n'+tests);await import(pathToFileURL(out).href);
