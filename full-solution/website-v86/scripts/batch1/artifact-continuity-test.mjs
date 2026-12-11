// A01: actual task/method/artifact/revision/export APIs with isolated SQLite and a deterministic model.
// Guide selections change future work; the frozen lawful original and the user's revisions remain continuous.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

const h=await createUnifiedHost({owner:'a01-continuity-owner'}),calls=[];
let checks=0;
const eq=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const ok=(value,label)=>{assert.ok(value,label);checks++;};
const get=path=>h.ok('GET',path),post=(path,body,idem)=>h.ok('POST',path,body,{idem});
const pin=({kind,id,revision})=>({kind,id,revision});
const digest=text=>createHash('sha256').update(text).digest('hex');
const ownMarker='A01-PERSONAL-MANUAL-SIGNATURE';
const secondMarker='A01-PERSONAL-SECOND-EDIT-UNIQUE';
try{
 h.state.env.pojuai='synthetic';h.state.env.ISLAND_ALLOWED_ACCOUNTS=h.state.owner;
 const price={model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'Synthetic A01 fixture',checkedOn:'2026-11-20'};
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:100000,monthlyLimit:10000000,updatedAt:null,prices:[price]}});
 h.setDeps({caller:async request=>{
  const input=JSON.parse(request.input.at(-1).content);calls.push(input);
  const body=input.taskMethod?'A01 frozen output from '+input.taskMethod.id:'A01 neutral initial output';
  return reply({mode:'explain',explanation:body,nextAction:'核对本人稿件。',checkQuestion:'',citations:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[{kind:'summary',title:'A01 连续稿件',body}]});
 }});
 const task=await post('/workspace/start',{text:'整理项目会议纪要，之后也要给导师写联系邮件。'},'a01-start');await h.drain();
 const path='/workspace/conversations/'+task.thread,methods=path+'/methods';
 let choice=await get(methods);
 const A=choice.options.find(o=>o.kind==='guide'&&o.id==='meeting-followup'),B=choice.options.find(o=>o.kind==='guide'&&o.id==='lab-outreach');
 ok(A&&B&&A.id!==B.id,'two distinct published fixed guides are available');
 const choose=async(method,key)=>{const current=await get(methods);await post(methods,{action:'select',version:current.version,method:pin(method)},key);eq(pin((await get(methods)).selected),pin(method),'explicit selection is recovered from the task');};
 const ask=async(text,key)=>{const turn=await post(path,{text,profileVersion:0},key);await h.drain();return path+'/'+turn.messageId+'/artifacts/0';};
 await choose(A,'a01-select-A');
 const artifact=await ask('按会议方法给出第一份稿件。','a01-generate-A');
 eq(pin(calls.at(-1).taskMethod),pin(A),'first method output actually consumes guide A');
 const original=await get(artifact),body0=original.body;
 eq(original.version,0,'revision 0 is the fixed generated original');
 const body1=body0+'\n'+ownMarker;
 await post(artifact+'/revisions',{baseVersion:0,originHash:original.originHash,title:original.title,body:body1},'a01-manual-revision-1');
 eq((await get(artifact)).version,1);eq((await get(artifact)).body,body1);
 const initialSnapshot=await get(artifact+'/export-snapshot?revision=0');
 eq(initialSnapshot.text,body0);eq(initialSnapshot.contentHash,digest(body0));

 // A -> B neither rewrites the existing text nor authorizes a replacement of the user's signature.
 const modelCallsBeforeSwitch=calls.length;await choose(B,'a01-select-B');
 eq(calls.length,modelCallsBeforeSwitch,'switching method performs no model call');
 eq((await get(artifact)).body,body1,'guide B keeps guide A output and the hand-written signature');
 eq((await get(artifact+'/revisions/0')).body,body0,'fixed original readable while another guide is selected');
 eq((await get(artifact+'/revisions/1')).body,body1,'manual revision readable while another guide is selected');
 eq((await get(artifact+'/export-snapshot?revision=0')),initialSnapshot,'historical export identity/hash/text remain unchanged after switching');
 const artifactB=await ask('按现在的方法另起一份导师联系稿。','a01-generate-B');
 eq(pin(calls.at(-1).taskMethod),pin(B),'the next actual worker uses B');
 const fromB=await get(artifactB);ok(fromB.body.includes(B.id),'B creates its own identifiable output');
 const body2=body1+'\n'+secondMarker;
 await post(artifact+'/revisions',{baseVersion:1,originHash:original.originHash,title:original.title,body:body2},'a01-manual-revision-2-under-B');
 eq((await get(artifact)).version,2,'the same original artifact advances to revision 2 under guide B');
 eq((await get(artifact)).body,body2,'both manual additions are kept');
 const immutableBefore=await Promise.all([0,1,2].map(n=>get(artifact+'/export-snapshot?revision='+n)));

 // B -> A reuses the same current draft, every historical version, and its exact export snapshots.
 await choose(A,'a01-reselect-A');
 eq((await get(artifact)).version,2);eq((await get(artifact)).originHash,original.originHash);eq((await get(artifact)).body,body2);
 const historical=await get(artifact+'/revisions');
 eq(historical.items.map(v=>v.revision),[2,1,0],'history remains the original plus the two manual revisions');
 eq(historical.items.map(v=>v.reason),['manual','manual','agent'],'the two user edits remain distinct from the generated original');
 const expected=[body0,body1,body2];
 for(const n of [0,1,2]){
  eq((await get(artifact+'/revisions/'+n)).body,expected[n],'revision '+n+' remains exact after A -> B -> A');
  const snapshot=await get(artifact+'/export-snapshot?revision='+n);
  eq(snapshot,immutableBefore[n],'revision '+n+' export identity/hash/text are unchanged');
  eq(snapshot.contentHash,digest(expected[n]));eq(snapshot.revisionNumber,n);
 }
 eq((await get(artifact+'/export-snapshot')).text,body2,'default export uses the preserved current manual revision');
 eq((await get(artifactB)).body,fromB.body,'returning to A does not hide the legal output created with B');
 const listed=(await get(path+'/artifacts')).items;
 ok(listed.some(a=>a.messageId===original.messageId&&a.version===2&&a.body===body2),'artifact list reopens the same version 2');
 ok(listed.some(a=>a.messageId===fromB.messageId&&a.body===fromB.body),'artifact list still includes the lawful B output');

 // An old editor cannot overwrite or roll back revision 2, even when its method has been selected again.
 const stale=await h.http('POST',artifact+'/revisions',{baseVersion:1,originHash:original.originHash,title:original.title,body:'STALE-TAB-MUST-NOT-WIN'},{idem:'a01-stale-revision'});
 eq(stale.status,409);eq(stale.body.error.code,'VERSION_CONFLICT');
 eq((await get(artifact)).body,body2);eq((await get(artifact)).version,2);
 eq((await get(artifact+'/revisions')).items.map(v=>v.revision),[2,1,0],'CAS conflict appends no partial revision');
 eq((await get(artifact+'/export-snapshot')).text,body2,'CAS rejection preserves export of the newest draft');

 // Removing the future method keeps current/history/export legal, and the next turn uses no method.
 choice=await get(methods);await post(methods,{action:'remove',version:choice.version},'a01-remove-future-method');
 eq((await get(methods)).selected,null);eq((await get(artifact)).body,body2);
 for(const n of [0,1,2])eq((await get(artifact+'/export-snapshot?revision='+n)),immutableBefore[n],'removing future method keeps revision '+n+' exportable');
 await ask('继续整理，暂时不用任何方法。','a01-continue-no-method');
 ok(!calls.at(-1).taskMethod,'a removed method is absent from future model execution');

 // All history/read/export/save entry points still enforce account and demo isolation.
 for(const suffix of ['', '/revisions', '/revisions/1', '/export-snapshot?revision=2']){
  for(const opts of [{owner:'a01-other-owner'},{demo:true}]){
   const response=await h.http('GET',artifact+suffix,undefined,opts);
   eq(response.status,404,'foreign owner/space cannot access '+suffix);ok(!JSON.stringify(response.body).includes(ownMarker),'refusal reveals no manual text');
  }
 }
 const foreignSave=await h.http('POST',artifact+'/revisions',{baseVersion:2,originHash:original.originHash,title:'foreign',body:'foreign-write'},{owner:'a01-other-owner',idem:'a01-foreign-save'});
 eq(foreignSave.status,404);eq((await get(artifact)).body,body2,'foreign write cannot change the user draft');
 console.log(JSON.stringify({passed:true,checks,realApi:true,isolatedDatabase:true,guideSequence:['meeting-followup','lab-outreach','meeting-followup'],manualRevisions:[1,2],syntheticModelCalls:calls.length,realModelCalls:0,networkRequests:0,productionWrites:0}));
}finally{h.cleanup();}
