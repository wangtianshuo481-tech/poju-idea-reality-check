import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';

// Reuse the established real-module/controlled-React loader, without executing
// its unrelated suite or maintaining a second copy of that large harness.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const fixtureURL=new URL('../components/studio-app-test.mjs',import.meta.url);
const original=readFileSync(fixtureURL,'utf8');
const boundary=original.indexOf('const h=harness();let world=w(),tree=h.render(world);');
if(boundary<0)throw Error('Existing StudioApp harness boundary changed');
const prelude=original.slice(0,boundary)
 .replaceAll('import.meta.url',JSON.stringify(fixtureURL.href))
 .replace('const context={exports:{}','const context={structuredClone,window:{addEventListener(){},removeEventListener(){}},exports:{}');
const tests=String.raw`
const flush=()=>new Promise(setImmediate),text=n=>n==null||typeof n==='boolean'?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const title=(t,s)=>find(t,n=>n.type==='button'&&(n.props?.title===s||n.props?.['aria-label']===s));
const creation=t=>find(t,n=>n.type?.name==='CreationsWorkspace');
const scopeKey='studio:creation-pending:appgprj_6ae6151636a48191ab10f6bab3298873:owner-A:1:A:0';
const fields={selfId:'A',selfVersion:1,name:'合成方法',goal:'合成条件对照',rightsConfirmed:true,sources:[{kind:'event',id:'synthetic-speech',version:1,hash:'a'.repeat(64),quote:'先核对否定，再给建议。'}]};

for(const mode of ['user','creator']){
 const h=harness(),world=w();let t=h.render(world);const mi=h.states.findIndex(v=>v==='user');ok(mi>=0);
 if(mode==='creator'){title(t,'创作者模式').props.onClick();t=h.render(world);}
 eq(h.states[4],null,'mode switch must not open a panel');eq(h.states[mi],mode);eq(h.calls.length,0);
 const entry=title(t,'我的创作');ok(entry,'both working views expose MyCreations');entry.props.onClick();t=h.render(world,'A',h.states[4]);ok(creation(t));eq(h.calls.length,0,'navigation is not generation');
 const from=creation(t);from.props.onEdit('exact-private-package');eq(h.states[4],'creator');eq(h.states[mi],'creator');
 const creator=find(h.render(world,'A','creator'),n=>n.type?.name==='CreatorWorkspace');eq(creator.props.initialPackageId,'exact-private-package');eq(h.calls.length,0);
}

// Seed a source through the real parent callback. Neither actor nor source
// selection submits chat, creates a package, or calls a model.
{
 const h=harness(),world=w();world.workspaces=[{id:'ws-A',selfId:'A',profileId:null,profileVersion:null,profileSnapshot:null,purpose:'合成用途',situationTags:[],situationText:'',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation'],version:1,createdAt:stamp,updatedAt:stamp}];
 const chat=find(h.render(world,'A','situation'),n=>n.type?.name==='SituationPanel');ok(chat.props.onCreateSkill);
 chat.props.onCreateSkill({id:'synthetic-speech',selfId:'A',type:'speech'});const c=creation(h.render(world,'A',h.states[4]));
 eq(Array.from(c.props.seed.eventIds),['synthetic-speech']);eq(c.props.seed.selfId,'A');eq(h.calls.length,0);
 const source={generation:1,selfId:'A',selfVersion:1,copyNotice:'独立副本',sources:[{...fields.sources[0],text:fields.sources[0].quote,title:'合成成果',originLabel:'分身模型结果',eligible:true}]};
 h.setResponder(async path=>path==='/api/capabilities'?{packages:[],grants:[],bindings:[],reviews:[],creator:null}:source);
 h.child(c.type,c.props);for(const fn of h.effects())fn();await flush();let ui=h.rerenderChild(c.type,c.props);
 ok(find(ui,n=>n.type==='input'&&n.props?.type==='checkbox'&&n.props.checked===true),'matching fresh source is selected');
 ok(!h.calls.some(c=>c.body),'seed/source selection never sends');
}

// Creator initial ID opens exactly the returned own record after the library
// arrives. Missing and market deliveries cannot silently choose another pack.
const content=name=>({name,description:'合成说明',audience:'合成对象',creatorName:'合成作者',sources:[],sharedSourceIds:[],methods:[],priceYen:0,license:'private'});
const pack=id=>({id,content:content(id),version:1,releases:[],createdAt:stamp,updatedAt:stamp});
{
 const h=harness(),world=w(),C=h.load('./capability-workspace.tsx').CreatorWorkspace;
 const lib={packages:[pack('first'),pack('target'),{...pack('market'),marketDelivery:{entitlementId:'restricted'}}],creator:null,grants:[],bindings:[],reviews:[]};
 const props={world,actor:world.selves[0],request:async()=>lib,mutation:async()=>{throw Error('unexpected write');},DocumentInput:()=>null,onUser(){},onTest(){},initialPackageId:'target'};
 h.child(C,props);for(const fn of h.effects())fn();await flush();h.rerenderChild(C,props);for(const fn of h.effects())fn();
 eq(h.states[2]?.id,'target');eq(h.states[3]?.name,'target');
 for(const id of ['missing','market']){h.rerenderChild(C,{...props,initialPackageId:id});for(const fn of h.effects())fn();eq(h.states[2]?.id,'target','invalid intent preserves current own package');ok(String(h.states[5]).includes('未打开其它'));}
 h.states[6]=true;h.rerenderChild(C,{...props,initialPackageId:'first'});for(const fn of h.effects())fn();eq(h.states[2]?.id,'target','dirty editor is not replaced by requested ID');
 eq(h.calls.length,0);
}

// The real root dispatcher persists only operation metadata BEFORE its HTTP
// transport starts. Simulate closing immediately while the response is lost.
{
 const h=harness(),world=w();let bodyAtSend,release,startedResolve;const started=new Promise(r=>startedResolve=r);
 h.setResponder(async(path,body)=>{if(path==='/api/capabilities/from-self'){
  bodyAtSend=body;const marker=JSON.parse(h.storage.get(scopeKey));ok(marker,'marker exists at dispatch');
  eq(marker.requestHash,await h.load('../lib/studio-types.ts').creationRequestHash(body));eq(marker.operationId,body.operationId);
  eq(Object.keys(marker).sort(),['expiresAt','generation','operationId','requestHash','selfId']);
  ok(!h.storage.get(scopeKey).includes(fields.sources[0].quote));return await new Promise((_,reject)=>{release=reject;startedResolve();});
 }return world;});
 const c=creation(h.render(world,'A','creations'));const dispatched=c.props.mutation('/api/capabilities/from-self',fields).then(()=>null,e=>e);
 await Promise.race([started,dispatched]);ok(bodyAtSend);ok(typeof release==='function','actual root dispatch reached pending HTTP');ok(h.storage.has(scopeKey),'immediate close has recoverable operation metadata');release(Error('synthetic lost ACK'));const e=await dispatched;
 eq(e.capabilityOperation.requestHash,JSON.parse(h.storage.get(scopeKey)).requestHash);eq(h.calls.filter(x=>x.body).length,1);
 const reopened=harness();reopened.storage.set(scopeKey,h.storage.get(scopeKey));
 reopened.setResponder(async()=>({packages:[],creator:null,bindings:[],grants:[],reviews:[]}));
 const fresh=creation(reopened.render(world,'A','creations')),props=fresh.props;
 reopened.child(fresh.type,props);for(const fn of reopened.effects())fn();await flush();const restored=reopened.rerenderChild(fresh.type,props);
 ok(text(restored).includes('原操作待核对'));eq(reopened.calls.filter(x=>x.body).length,0,'new page/root state cannot repeat AI');ok(!reopened.calls.some(x=>x.path.includes('/creation-sources')));
}
{
 const h=harness(),world=w();const c=creation(h.render(world,'A','creations'));h.storage.set=()=>{throw Error('synthetic storage refusal');};
 await assert.rejects(()=>c.props.mutation('/api/capabilities/from-self',fields),/尚未请求AI/);checks++;eq(h.calls.length,0,'storage refusal blocks all HTTP/model dispatch');
}
// A second already-open page cannot overwrite an earlier unknown operation.
{
 const h=harness(),world=w(),prior={operationId:'existing-creation-operation',generation:1,selfId:'A',requestHash:'b'.repeat(64),expiresAt:Date.now()+60000};h.storage.set(scopeKey,JSON.stringify(prior));
 const c=creation(h.render(world,'A','creations'));const e=await c.props.mutation('/api/capabilities/from-self',fields).then(()=>null,e=>e);
 eq(e.capabilityOperation.operationId,prior.operationId);eq(h.calls.length,0);eq(h.storage.get(scopeKey),JSON.stringify(prior),'pending operation cannot be replaced by another page');
}
for(const stored of ['not-json',JSON.stringify({unrecognized:true})]){
 const h=harness(),world=w();h.storage.set(scopeKey,stored);const c=creation(h.render(world,'A','creations'));
 await assert.rejects(()=>c.props.mutation('/api/capabilities/from-self',fields));checks++;eq(h.calls.length,0,'malformed recovery metadata blocks new AI');eq(h.storage.get(scopeKey),stored);
}
{
 const h=harness(),world=w();const c=creation(h.render(world,'A','creations'));h.storage.set=()=>h.storage;
 await assert.rejects(()=>c.props.mutation('/api/capabilities/from-self',fields),/尚未请求AI/);checks++;eq(h.calls.length,0,'silent storage failure is detected by readback');
}
for(const status of [409,503]){
 const h=harness(),world=w();h.setResponder(async()=>({__status:status,__body:{error:{message:'synthetic rejected'}}}));
 const c=creation(h.render(world,'A','creations'));await assert.rejects(()=>c.props.mutation('/api/capabilities/from-self',fields));checks++;
 eq(h.storage.has(scopeKey),status>=500,'known pre-dispatch 4xx clears marker; unknown server outcome retains it');
}
const evidence={recordedAtUTC:new Date().toISOString(),passed:true,checks,scope:'Actual StudioApp/CreatorWorkspace/MyCreations handlers via reused controlled React harness; synthetic HTTP only, not browser/provider/production acceptance.',realModelCalls:0,productionWrites:0,verified:['both modes lightweight MyCreations entry','pure mode switching never opens a page','event seed selects without generation or auto-send','exact own package intent; missing/market/dirty preserve current content','root predispatch metadata marker and canonical request hash','unknown ACK reopen no automatic POST','storage refusal zero dispatch','4xx/5xx recovery-marker distinction']};
writeFileSync(new URL('../outputs/CREATION29-integration-validation.json',${JSON.stringify(fixtureURL.href)}),JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify(evidence));
`;
const body=tests;
mkdirSync(resolve(root,'outputs'),{recursive:true});
const execution=resolve(root,'outputs/creations-integration-execution.mjs');
writeFileSync(execution,prelude.replace("import {readFileSync} from 'node:fs'","import {readFileSync,writeFileSync} from 'node:fs'")+body);
const child=spawnSync(process.execPath,[execution],{cwd:root,encoding:'utf8'});process.stdout.write(child.stdout);process.stderr.write(child.stderr);process.exit(child.status??1);
