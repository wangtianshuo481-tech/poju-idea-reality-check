import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const fixture=resolve(root,'components/studio-app-test.mjs');
const source=readFileSync(fixture,'utf8');
const cut=source.indexOf('const h=harness();let world=w(),tree=h.render(world);');
if(cut<0)throw Error('Existing controlled React harness boundary changed');
const prefix=source.slice(0,cut).replaceAll('import.meta.url',JSON.stringify(pathToFileURL(fixture).href)).replace('const context={exports:{}','const context={structuredClone,window:{addEventListener(){},removeEventListener(){}},exports:{}').replace("if(name==='../lib/capability-types')","if(name==='../lib/capability-merge')return load('../lib/capability-merge.ts');if(name==='../lib/capability-types')");
const tests=String.raw`
const flush=()=>new Promise(resolve=>setTimeout(resolve,20));
const label=n=>n==null||typeof n==='boolean'?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(label).join(''):label(n.props?.children);
const named=(t,s)=>find(t,n=>n.type?.name===s);
const quote='合成原任务：我仍在考虑，不接受周末。';
function failedWorld(){const world=w();world.ai.configured=true;world.workspaces=[{id:'ws-A',selfId:'A',profileId:null,profileVersion:null,profileSnapshot:null,profileContextVersion:1,purpose:'合成重试',situationTags:[],situationText:'仍在考虑',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation','writing'],customSkills:[],version:1,createdAt:stamp,updatedAt:stamp}];world.drafts=[{selfId:'A',text:quote,version:2,updatedAt:stamp}];world.materials=[{id:'m-A',selfId:'A',title:'原材料',text:'原输入限制',origin:'owner_note',attached:true,attitude:'reference',notes:'',version:1,createdAt:stamp}];world.runs=[{id:'original-failed-run',selfId:'A',generation:1,kind:'talk',status:'failed',input:quote,index:0,beats:[],version:1,profileContextVersion:1,createdAt:stamp,updatedAt:stamp,operationId:'original-operation',attempt:1,error:{code:'provider_network',message:'合成失败'}}];return world;}
async function mount({response='failed',gate}={}){
 const world=failedWorld(),parent=harness();let requests=[],draftPosts=[];
 parent.setResponder(async(path,body)=>{
  if(path==='/api/world')return world;
  if(path==='/api/runs'||path==='/api/runs/original-failed-run/retry'){requests.push({path,body});if(gate)await gate;return{run:{...world.runs[0],status:response,version:2,attempt:2}};}
  if(path==='/api/runs/original-failed-run/advance')return{run:{...world.runs[0],status:'completed',version:3},draft:{selfId:'A',text:'',version:3,operationId:'advance-operation',updatedAt:stamp}};
  return{};
 });
 const rootPanel=named(parent.render(world,'A','situation'),'SituationPanel');assert.ok(rootPanel,'Actual root renders conversation');
 const child=harness();child.setResponder(async(path,body)=>{
  if(path==='/api/runs/preflight')return syntheticPreflight(body,world);
  if(path==='/api/world')return world;
  if(path.includes('/history'))return{events:[],nextCursor:null};
  if(path==='/api/capabilities')return{creator:null,packages:[],grants:[],bindings:[],reviews:[]};if(path.startsWith('/api/drafts?'))return{draft:world.drafts.find(d=>d.selfId==='A')??null};
  if(path==='/api/drafts'){draftPosts.push({...body});return{draft:{selfId:'A',text:body.text,preparation:body.preparation,version:body.baseVersion+1,operationId:body.operationId,updatedAt:stamp}};}
  return{};
 });
 const cp=named(child.render(world,'A','situation'),'SituationPanel');const props={...cp.props,beginChat:rootPanel.props.beginChat,onDraftSaved:rootPanel.props.onDraftSaved,notify:rootPanel.props.notify};let tree=child.child(cp.type,props);for(const f of child.effects())f();await flush();tree=child.rerenderChild(cp.type,props);
 const render=()=>tree=child.rerenderChild(cp.type,props);
 const input=()=>find(tree,n=>n.type==='textarea'&&n.props['aria-label']==='给A的消息');
 return{world,parent,child,props,requests,draftPosts,render,input,get tree(){return tree;},edit(value){input().props.onChange({target:{value}});render();},async retry(){const b=find(tree,n=>n.type?.name==='Button'&&label(n)==='重试原任务');assert.ok(b,'Failed task has an explicit original-task retry action');assert.equal(b.props.disabled,false);await b.props.onClick();await flush();render();},async send(){const form=find(tree,n=>n.type==='form'&&n.props.className==='studio-composer');await form.props.onSubmit({preventDefault(){}});await flush();render();}};
}

// Public runs intentionally have no private skill/material fields. Retry must
// identify the original task explicitly instead of guessing from current text.
const original=await mount();await original.retry();
assert.equal(original.requests.length,1);assert.equal(original.requests[0].path,'/api/runs/original-failed-run/retry');
assert.deepEqual(Object.keys(original.requests[0].body).sort(),['generation','operationId']);
assert.equal(original.input().props.value,quote,'Failed retry retains the original input');

// A regular send is a new intent even if its text matches a previous failure.
const fresh=await mount();await fresh.send();assert.equal(fresh.requests.length,1);assert.equal(fresh.requests[0].path,'/api/runs');
assert.equal(fresh.requests[0].body.text,quote);
const submit=find(fresh.tree,n=>n.type?.name==='Button'&&n.props.type==='submit');assert.equal(label(submit).includes('重试'),false);

// Original-task retry never substitutes or clears a different current draft.
const edited=await mount();edited.edit('这是另一份新草稿，不用于重试。');await edited.retry();
assert.equal(edited.requests[0].path,'/api/runs/original-failed-run/retry');assert.equal(edited.input().props.value,'这是另一份新草稿，不用于重试。');

// Ordinary sends with changed text remain new intents.
const changed=await mount();changed.edit('这是另一件事。');await changed.send();assert.equal(changed.requests[0].path,'/api/runs');assert.equal(changed.requests[0].body.text,'这是另一件事。');

// If advancing the old task consumes an older saved draft, synchronize the
// receipt version before flushing the different input typed in this page.
const success=await mount({response:'ready'});success.edit('已编辑的新草稿应继续保存。');await success.retry();
assert.equal(success.requests[0].path,'/api/runs/original-failed-run/retry');assert.equal(success.input().props.value,'已编辑的新草稿应继续保存。');
assert.ok(success.draftPosts.some(p=>p.text==='已编辑的新草稿应继续保存。'&&p.baseVersion===3),'Consumed old draft advances CAS before new draft is flushed');

// Server cancellation is a terminal result, not a reason to clear prepared input.
const cancelled=await mount({response:'cancelled'});cancelled.edit('停止后仍要保留的输入。');await cancelled.retry();assert.equal(cancelled.input().props.value,'停止后仍要保留的输入。');

// Equal text written during the retry is a new draft, not the original task input.
let release;const gate=new Promise(r=>release=r);
const during=await mount({response:'ready',gate});during.edit('重试开始前的另一份草稿。');
const waiting=during.retry();await flush();assert.equal(during.requests.length,1);during.edit(quote);release();await waiting;
assert.equal(during.input().props.value,quote,'Input edited during retry must survive even when equal to original task');

const results={id:'A1-F04-client',cases:7,passed:true,actualComponents:true,publicRunHasNoPrivateSelection:true,externalProviderCalls:0,productionWrites:0,scope:'Controlled React composer -> actual StudioApp task dispatch with mock HTTP boundary; server persistence is checked separately.'};
writeFileSync(resolve(root,'outputs/a1/f04-client-result.json'),JSON.stringify(results,null,2)+'\n');console.log(JSON.stringify(results));
`;
mkdirSync(resolve(root,'outputs/a1'),{recursive:true});
const generated=resolve(root,'outputs/a1/f04-client.generated.mjs');
writeFileSync(generated,"import {writeFileSync} from 'node:fs';import {resolve} from 'node:path';const root="+JSON.stringify(root)+";\n"+prefix+'\n'+tests);
await import(pathToFileURL(generated).href);
