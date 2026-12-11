import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import {createIslandHost} from '../../scripts/island-test-host.mjs';
import {verifyIslandBackup} from '../../scripts/verify-island-backup.mjs';

let checks=0,calls=0,hook=null,failOnce=false,reply='SOURCE_BODY';const contexts=[];
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},op=()=>crypto.randomUUID();
const mut=x=>({generation:1,operationId:op(),...x});
const caller=async body=>{calls++;const context=JSON.parse(body.input[1].content);contexts.push(context);if(hook)await hook();if(failOnce){failOnce=false;throw Error('synthetic transport error');}return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:reply,sourceIds:context.creatorSources?.map(x=>x.id).slice(0,1)??[],segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:2,output_tokens:3,total_tokens:5}};};
const h=await createIslandHost({owner:'continuation-synthetic-owner',caller});
const before=process.argv.includes('--observe-before');
async function req(method,path,body,status=200,options){const r=await h.http(method,path,body,options),v=await r.json();eq(r.status,status,JSON.stringify(v.error));return v;}
const world=()=>req('GET','/world');
async function actor(sid){return(await world()).selves.find(s=>s.id===sid);}
async function quota(){return h.sql.prepare('SELECT count FROM island_quota WHERE owner=? AND day=?').get(h.owner,new Date().toISOString().slice(0,10))?.count??0;}
async function send(sid,text,extra={},status=200){return req('POST','/runs',mut({selfId:sid,baseVersion:(await actor(sid)).version,kind:'talk',text,materialIds:[],capabilityPolicy:'none',...extra}),status);}
async function complete(r){await req('POST',`/runs/${r.id}/advance`,mut({expectedIndex:0}));return(await world()).events.find(e=>e.type==='speech'&&e.runId===r.id);}
async function ask(sid,text,extra={}){const r=(await send(sid,text,extra)).run;eq(r.status,'ready');return{run:r,speech:await complete(r)};}
const wrapper=e=>'请继续修改这份成果（原记录 '+e.id+'）：\n'+e.text;
async function denied(sid,text,extra={}){const q=await quota(),n=calls,w=await world(),count=w.runs.length;const v=await send(sid,text,extra,409);eq(v.error.code,'continuation_changed');eq(calls,n,'no provider for rejected quote');eq(await quota(),q,'no quota for rejected quote');eq((await world()).runs.length,count);}
const seed=(kind,v)=>h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,1,?,?,?,?,?,?)').run(h.owner,kind,v.id,v.selfId??'',v.version??1,v.createdAt,JSON.stringify(v));

try{
 if(before){
  // Exact recorded production implementation before this guard; no working
  // source reset. Current route boundary + isolated SQLite + synthetic provider.
  let source=execFileSync('git',['show','b636df51746af7051b31d4284318236d5a537a45:lib/server/service.ts'],{encoding:'utf8'});
  source=source.replace(/from ['"](?:\.\/|\.\.\/)(store|model|service|experience-service|source-catalog|studio|studio-types|self-lifecycle|creation|capabilities|capability-types|market|market-access|market-payments|market-types)['"]/g,(_,key)=>`from './${key}.mjs'`);
  const zod=(await import('node:fs')).realpathSync('node_modules/zod');source=source.replace(/from ['"]zod['"]/g,`from '${pathToFileURL(zod+'/index.js').href}'`);
  writeFileSync(h.dir+'/service-before.mjs',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
  const old=await import(pathToFileURL(h.dir+'/service-before.mjs').href),boundary=await import(pathToFileURL(h.dir+'/test-boundaries.mjs').href);boundary.set(h.env,caller,old.dispatch);
 }
 const A=(await req('POST','/selves',mut({name:'合成引用A',idea:'仅合成，不是真人经历。'}))).self,B=(await req('POST','/selves',mut({name:'合成引用B',idea:'不同分身'}))).self;
 let material=(await req('POST','/materials',mut({selfId:A.id,title:'合成原件',text:'CONTINUATION_PRIVATE_MATERIAL：只是考虑，不作决定。'}))).material;
 reply='MATERIAL_SOURCE_BODY';const original=await ask(A.id,'按已选原件生成合成成果。',{materialIds:[material.id]});
 material=(await req('PATCH','/materials/'+material.id,mut({baseVersion:material.version,attached:false}))).material;
 if(before){
  const n=calls,q=await quota(),r=await send(A.id,wrapper(original.speech));
  const result={observation:'built-in quote dispatched after original material withdrawal',sourceCommit:'b636df51746af7051b31d4284318236d5a537a45',originalSourceWithdrawn:true,actualStatus:r.run?.status,actualProviderDelta:calls-n,actualQuotaDelta:(await quota())-q,quotedOldBodyReachedProvider:contexts.at(-1).input.includes(original.speech.text),expectedProviderDelta:0,expectedHTTPStatus:409,synthetic:true,production:false};
  mkdirSync('outputs',{recursive:true});writeFileSync('outputs/NAV32-continuation-before-2026-11-02.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));process.exitCode=1;
 }else{
  await denied(A.id,wrapper(original.speech));
  material=(await req('PATCH','/materials/'+material.id,mut({baseVersion:material.version,attached:true}))).material;
  await denied(A.id,wrapper(original.speech));
  reply='CURRENT_MATERIAL_SOURCE';const current=await ask(A.id,'使用当前合成材料。',{materialIds:[material.id]});
  await denied(B.id,wrapper(current.speech));await denied(A.id,wrapper({...current.speech,text:current.speech.text+'篡改'}));
  await denied(A.id,'请继续修改这份成果（原记录 missing-record）：\n伪造正文');await denied(A.id,'请继续修改这份成果（原记录 !!!）：\n伪造正文');
  reply='DERIVED_MATERIAL_REPLY';const continued=await ask(A.id,'保留已有草稿。\n\n'+wrapper(current.speech));
  let backup=await req('GET','/export'),stored=backup.data.runs.find(r=>r.id===continued.run.id),input=backup.data.events.find(e=>e.id===stored._inputEventId);
  ok(input.sourceIds.includes(current.speech.id),'new user event records original saved reply dependency');ok(continued.speech.sourceIds.includes(input.id),'advance links derived reply to actual user input');eq(stored.input,input.text);ok(!Object.hasOwn(stored,'continuationRef'),'no new persistent schema field');
  // Control while the source is still visible: only the recorded source binding decides whether an old copy can continue.
  {const base=backup.data.runs.find(r=>r.id===continued.run.id);
   const copy=(tag,sourceIds)=>{const i={...input,id:'legacy-'+tag+'-input',runId:'legacy-'+tag+'-run',text:wrapper(current.speech),sourceIds},r={...base,id:'legacy-'+tag+'-run',input:i.text,operationId:'legacy-'+tag+'-operation',beats:base.beats.map(b=>({...b,line:'LEGACY_'+tag.toUpperCase()+'_BODY'})),_inputEventId:i.id,_materials:{},_selectedMaterialIds:[],_memories:{},contextReceipt:undefined,replyEvidence:undefined,sourceSegments:undefined},e={...continued.speech,id:'legacy-'+tag+'-reply',runId:r.id,text:'LEGACY_'+tag.toUpperCase()+'_BODY',sourceIds:[i.id]};seed('event',i);seed('run',r);seed('event',e);return e;};
   const bound=copy('control-bound',[current.speech.id]),unbound=copy('control-unbound',[]);
   const rb=(await req('GET',`/selves/${A.id}/records/${bound.id}`)).record,ru=(await req('GET',`/selves/${A.id}/records/${unbound.id}`)).record;
   eq([rb.canContinue,rb.readOnly],[true,false],'an old copy that records its source can still be continued');
   eq([ru.canContinue,ru.readOnly],[false,true],'the same copy without a recorded source is read-only');}
  material=(await req('PATCH','/materials/'+material.id,mut({baseVersion:material.version,attached:false}))).material;
  reply='FOLLOWUP_NO_OLD_MATERIAL';await ask(A.id,'普通新问题，不重新使用旧成果。');let context=JSON.stringify(contexts.at(-1));ok(!context.includes('CURRENT_MATERIAL_SOURCE'));ok(!context.includes('DERIVED_MATERIAL_REPLY'));ok(!context.includes(wrapper(current.speech)));

  // An old fixed-format copy without a recorded source binding is not silently
  // upgraded by its own marker. Original text remains available for history.
  backup=await req('GET','/export');const base=backup.data.runs.find(r=>r.id===continued.run.id),legacyInput={...input,id:'legacy-unbound-input',runId:'legacy-unbound-run',text:wrapper(current.speech),sourceIds:[]},legacyRun={...base,id:'legacy-unbound-run',input:legacyInput.text,operationId:'legacy-unbound-operation',beats:base.beats.map(b=>({...b,line:'LEGACY_COPIED_BODY'})),_inputEventId:legacyInput.id,_materials:{},_memories:{},contextReceipt:undefined,replyEvidence:undefined,sourceSegments:undefined},legacyReply={...continued.speech,id:'legacy-unbound-reply',runId:legacyRun.id,text:'LEGACY_COPIED_BODY',sourceIds:[legacyInput.id]};seed('event',legacyInput);seed('run',legacyRun);seed('event',legacyReply);
  const old=await req('GET',`/selves/${A.id}/records/${legacyReply.id}`);eq(old.event.text,'LEGACY_COPIED_BODY');eq(old.record.canContinue,false);reply='FOLLOWUP_NO_LEGACY';await ask(A.id,'另一个普通新问题。');context=JSON.stringify(contexts.at(-1));ok(!context.includes('LEGACY_COPIED_BODY'));ok(!contexts.at(-1).events.some(e=>e.id===legacyInput.id));

  // Revoking a former capability must stop a new plain continuation too, even
  // when the new Run has no active capability/material/memory binding of its own.
  const method={id:'fixed-method',name:'合成方法',description:'只作隔离检查',appliesTo:'合成任务',inputs:'问题',steps:['保留原条件'],output:'合成回复',limits:'不作现实保证',sourceIds:[],dependencies:['conversation'],needsUserMaterial:false},content={name:'合成私密包',description:'仅隔离引用链',audience:'合成角色',creatorName:'合成老师',sharedSourceIds:[],sources:[],methods:[method],priceYen:0,license:'仅合成自用'};
  const pack=(await req('POST','/capabilities/packages',mut({content}))).package,published=await req('POST',`/capabilities/packages/${pack.id}/release`,mut({baseVersion:pack.version,visibility:'private',reviewed:true})),release=published.release,grant=(await req('POST',`/capabilities/packages/${pack.id}/acquire`,mut({releaseId:release.id,mode:'free'}))).grant;
  let binding=(await req('POST','/capabilities/bindings',mut({selfId:A.id,packageId:pack.id,releaseId:release.id,grantId:grant.id,baseVersion:0,enabled:true}))).binding;
  const toggle=async enabled=>binding=(await req('POST','/capabilities/bindings',mut({selfId:A.id,packageId:pack.id,releaseId:release.id,grantId:grant.id,baseVersion:binding.version,enabled}))).binding;
  const cap={bindingId:binding.id,skillId:method.id};reply='CAP_SOURCE_FOR_RETRY';let capSource=await ask(A.id,'执行当前合成方法。',{capability:cap,capabilityPolicy:'auto'});
  failOnce=true;const failed=(await send(A.id,wrapper(capSource.speech))).run;eq(failed.status,'failed');await toggle(false);let n=calls,q=await quota();const retry=await req('POST',`/runs/${failed.id}/retry`,mut({}),409);eq(retry.error.code,'continuation_changed');eq(calls,n);eq(await quota(),q);
  await toggle(true);reply='CAP_SOURCE_FOR_LATE';capSource=await ask(A.id,'再次执行当前合成方法。',{capability:{bindingId:binding.id,skillId:method.id},capabilityPolicy:'auto'});
  hook=async()=>{hook=null;await toggle(false);};reply='LATE_BODY_MUST_NOT_COMMIT';const late=(await send(A.id,wrapper(capSource.speech))).run;eq(late.status,'failed');eq(late.error.code,'context_changed');ok(!(await world()).events.some(e=>e.runId===late.id&&e.type==='speech'));
  await toggle(true);reply='CAP_SOURCE_FOR_ADVANCE';capSource=await ask(A.id,'第三次执行合成方法。',{capability:{bindingId:binding.id,skillId:method.id},capabilityPolicy:'auto'});reply='READY_BODY_MUST_NOT_ADVANCE';const ready=(await send(A.id,wrapper(capSource.speech))).run;eq(ready.status,'ready');await toggle(false);n=calls;const advance=await req('POST',`/runs/${ready.id}/advance`,mut({expectedIndex:0}),409);eq(advance.error.code,'context_changed');eq(calls,n);ok(!(await world()).events.some(e=>e.runId===ready.id&&e.type==='speech'));await req('POST',`/runs/${ready.id}/stop`,mut({}));

  // A withdrawn memory tests the actual model-side event.sourceIds cascade;
  // unlike unselected materials it was present in both before/after contexts.
  reply='MEMORY_BASE';const memoryBase=await ask(A.id,'当前合成原话，只是考虑。'),memoryUser=(await world()).events.find(e=>e.type==='user'&&e.runId===memoryBase.run.id);
  const memory=(await req('POST','/memories',mut({selfId:A.id,sourceEventId:memoryUser.id,text:'合成正在考虑，不是决定。',subject:'self',kind:'consideration'}))).memory;
  reply='MEMORY_ORIGINAL_REPLY';const memorySource=await ask(A.id,'按当前理解讨论。');reply='MEMORY_DERIVED_REPLY';const memoryDerived=await ask(A.id,wrapper(memorySource.speech));
  reply='MEMORY_BEFORE_WITHDRAW';await ask(A.id,'普通后轮，检查有效记录。');ok(contexts.at(-1).events.some(e=>e.id===memorySource.speech.id));ok(contexts.at(-1).events.some(e=>e.id===memoryDerived.speech.id));
  await req('PATCH',`/memories/${memory.id}`,mut({baseVersion:memory.version,active:false}));reply='MEMORY_AFTER_WITHDRAW';await ask(A.id,'普通后轮，不恢复已撤回来源。');context=JSON.stringify(contexts.at(-1));ok(!context.includes('MEMORY_ORIGINAL_REPLY'));ok(!context.includes('MEMORY_DERIVED_REPLY'));ok(!contexts.at(-1).events.some(e=>e.text.includes(wrapper(memorySource.speech))));
  // Current export/import retains the real source chain through generation
  // normalization. The helper performs no production import or true AI call.
  backup=await req('GET','/export');const persisted=backup.data.events.find(e=>e.id===continued.speech.id);eq(persisted.text,continued.speech.text);ok(backup.data.events.find(e=>e.id===input.id).sourceIds.includes(current.speech.id));const recovered=await verifyIslandBackup(backup);ok(recovered.passed);
  mkdirSync('outputs',{recursive:true});const result={passed:true,checks,recoveryChecks:recovered.checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,newPersistentFields:false,sourceBinding:'existing user event.sourceIds -> Run._inputEventId -> derived speech.sourceIds',verified:['withdraw before send rejects without quota/provider','exact source/full body and current self required','reattach does not rebind old version','new valid continuation persists source chain','old copy with recorded source can continue; same copy without it is readonly (control while source visible)','legacy unbound copy is readonly and excluded from later model context','former capability revoke before retry, during provider, and before advance stops continuation','later model request excludes memory-withdrawn original and derived full body','current actual export/import isolated recovery preserves dependencies'],scope:'Actual HTTP/current route and isolated SQLite with synthetic identities/provider; legacy fixture seeded; not real provider semantics or production.'};writeFileSync('outputs/NAV32-continuation-fixed-2026-11-02.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 }
}finally{h.cleanup();}
