import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createRequire} from 'node:module';
import {createIslandHost} from './island-test-host.mjs';
const require=createRequire(import.meta.url),op=()=>crypto.randomUUID();let checks=0,calls=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};const ok=v=>{assert.ok(v);checks++;};
const code=ts.transpileModule(readFileSync(new URL('../components/profile-revision-status.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const box={exports:{},require};vm.runInNewContext(code,box);const ui=box.exports;
const contexts=[];const h=await createIslandHost({caller:async body=>{calls++;contexts.push(JSON.parse(body.input[1].content));return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成版本核对回复，不是本人事实。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
const profileFields={label:'合成原始资料',roles:[],stage:'仍在考虑',region:'',interests:[],strengths:[],constraints:['原始条件V1'],about:'合成说明',communication:'natural',documents:[]};
const fields={name:'合成分身',idea:'构想，不是本人经历。',purpose:'核对授权版本',situationTags:[],situationText:'',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation'],customSkills:[],place:'atelier',color:'#558DA1'};
const world=()=>h.call('GET','/world?topics=1');
async function ask(id){const w=await world(),actor=w.selves.find(s=>s.id===id);const run=(await h.call('POST','/runs',{generation:1,operationId:op(),selfId:id,baseVersion:actor.version,kind:'talk',text:'本次明确授权的条件是什么？',materialIds:[]})).run;eq(run.status,'ready');await h.call('POST','/runs/'+run.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});return contexts.at(-1);}
try{
 const p=(await h.call('POST','/profiles',{...profileFields,generation:1,operationId:op()})).profile;
 const A=(await h.call('POST','/workspaces',{...fields,name:'合成A',profileId:p.id,profileVersion:1,generation:1,operationId:op()})).self;
 const B=(await h.call('POST','/workspaces',{...fields,name:'合成B',profileId:p.id,profileVersion:1,generation:1,operationId:op()})).self;
 const v2=(await h.call('PATCH','/profiles/'+p.id,{...profileFields,constraints:['原始条件V2'],generation:1,operationId:op(),baseVersion:1})).profile;eq(v2.version,2);
 let w=await world();let dist=ui.profileDistribution(w,v2);eq(JSON.parse(JSON.stringify(dist.map(x=>[x.selfId,x.authorizedVersion,x.outdated]))).sort(),[[A.id,1,true],[B.id,1,true]].sort());
 eq(w.workspaces.find(s=>s.selfId===A.id).profileVersion,1);eq(w.workspaces.find(s=>s.selfId===B.id).profileVersion,1);
 let reviewed=0;const notice=ui.ProfileRevisionNotice({world:w,workspace:w.workspaces.find(s=>s.selfId===A.id),onReview:()=>reviewed++});ok(notice);eq(reviewed,0);notice.props.children.find(x=>x?.type==='button').props.onClick();eq(reviewed,1);
 const oldA=await ask(A.id),oldB=await ask(B.id);ok(JSON.stringify(oldA.workspace.profile).includes('原始条件V1'));ok(JSON.stringify(oldB.workspace.profile).includes('原始条件V1'));ok(!JSON.stringify(oldA.workspace.profile).includes('原始条件V2'));
 w=await world();const ws=w.workspaces.find(s=>s.selfId===A.id),actor=w.selves.find(s=>s.id===A.id);const {id,selfId,version,createdAt,updatedAt,profileSnapshot,profileContextVersion,...writeFields}=ws;
 await h.call('PATCH','/workspaces/'+ws.id,{...writeFields,profileId:p.id,profileVersion:2,generation:1,operationId:op(),baseVersion:ws.version,baseSelfVersion:actor.version});
 w=await world();eq(w.workspaces.find(s=>s.selfId===A.id).profileVersion,2);eq(w.workspaces.find(s=>s.selfId===B.id).profileVersion,1);eq(ui.ProfileRevisionNotice({world:w,workspace:w.workspaces.find(s=>s.selfId===A.id),onReview:()=>reviewed++}),null);ok(ui.ProfileRevisionNotice({world:w,workspace:w.workspaces.find(s=>s.selfId===B.id),onReview:()=>reviewed++}));
 ok(JSON.stringify((await ask(A.id)).workspace.profile).includes('原始条件V2'));ok(JSON.stringify((await ask(B.id)).workspace.profile).includes('原始条件V1'));
 const before=await world();await assert.rejects(()=>h.call('PATCH','/workspaces/'+ws.id,{...writeFields,profileId:p.id,profileVersion:1,generation:1,operationId:op(),baseVersion:ws.version,baseSelfVersion:actor.version}));checks++;eq((await world()).workspaces,before.workspaces);
 const result={passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual SQLite/service two selves remain on explicitly authorized profile versions; version status derives actual bindings and opens review without updating authorization.'};mkdirSync(new URL('../outputs/all-remaining/',import.meta.url),{recursive:true});writeFileSync(new URL('../outputs/all-remaining/profile-revisions.json',import.meta.url),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}finally{h.cleanup();}
