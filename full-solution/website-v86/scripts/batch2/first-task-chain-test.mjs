// A09 internal integration regression: real v2 handlers/SQLite and local file rendering.
// Provider replies and identities are synthetic. This is not human or real-model acceptance.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {unzipSync,strFromU8} from 'fflate';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const {KIND}=await import('../../lib/unified/domain.ts');
const {renderWorkspaceFile,workspaceFilename}=await import('../../lib/workspace-file-export.ts');

const owner='batch2-first-member',operator='batch2-first-operator';
const h=await createUnifiedHost({owner}),calls=[];
let checks=0;
const eq=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const ok=(value,label)=>{assert.ok(value,label);checks++;};
const get=(path,opt)=>h.ok('GET',path,undefined,opt);
const post=(path,body,key,opt={})=>h.ok('POST',path,body,{...opt,idem:key});
const pin=({kind,id,revision})=>({kind,id,revision});
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const counts=()=>({
 contexts:Number(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind=?').get(owner,KIND.workspaceContext).n),
 messages:Number(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind=?').get(owner,KIND.workspaceMessage).n),
 jobs:Number(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs WHERE owner=?').get(owner).n),
 ledger:Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE owner=?').get(owner).n),
 rounds:Number(h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE owner=? AND name LIKE 'budget.round.%'").get(owner).n),
 provider:calls.length,
});

try{
 h.state.env.ISLAND_ALLOWED_ACCOUNTS=[operator,owner,'another-member'].join(',');
 h.state.env.REF_LIBRARY_OPERATORS=operator;
 h.state.env.pojuai='synthetic';
 h.setDeps({caller:async request=>{
  const input=JSON.parse(request.input.at(-1).content);calls.push(input);
  const source=input.taskDocuments?.[0],body='## 合成任务稿\n'+input.question+'\n采用方法：'+(input.taskMethod?.title??'无')+'\n'+(source?'资料节选：'+source.text+'\n':'')+'待核：负责人、日期及真实事实。';
  return reply({mode:'explain',explanation:'隔离开发用合成正文，可继续编辑。',nextAction:'核对正文中的待确认项。',checkQuestion:'',citations:source?[{sourceId:source.id,quote:source.text}]:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[{kind:'document',title:'合成任务稿',body}]});
 }});
 const price={model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'Isolated integration fixture, not a provider quote',checkedOn:'2026-11-20'};
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:100000,monthlyLimit:5000000,updatedAt:null,prices:[price]}},{owner:operator});
 await h.ok('PUT','/usage/program',{version:0,policy:{enabled:true,rounds:5,days:30,members:5,memberLimit:1000000,poolLimit:5000000}},{owner:operator,idem:'batch2-configure-trial'});
 const initialHealth=await get('/health');eq(initialHealth.model.access.allowed,false);eq(initialHealth.model.access.canClaim,true,'new member is eligible without private operator settings');

 const sourceText='隔离合成会议记录：学生甲整理材料；负责人和周五期限需由本人核对。';
 const bytes=new TextEncoder().encode(sourceText),upload=await post('/materials/upload-url',{filename:'许可会议记录.txt',size:bytes.length,license:'permission_granted'},'batch2-upload');
 await h.ok('PUT',upload.uploadUrl.replace('/api/v2',''),bytes);
 await post('/materials/'+upload.material.id+'/process',{},'batch2-parse');await h.drain();
 const material=(await get('/materials/'+upload.material.id)).material;
 eq(material.parse.state,'parsed','ordinary member can prepare permitted text before claiming AI');
 const usage={source:'permission_granted',allowAI:true,scope:'current_task',purpose:'仅在此合成会议任务中整理可编辑纪要。',permissionBasis:'合成资料测试作者明确允许当前任务内AI分析、生成与引用，不公开转售。'};
 const text='请整理本周会议纪要，保留待核负责人和日期。';
 const untouched=counts();
 const options=(await post('/workspace/start/methods',{text},'unused-readonly-query-key')).options;
 const chosen=options.find(m=>m.kind==='guide'&&m.id==='meeting-followup');ok(chosen,'meeting guide can be chosen before claiming AI');
 const preview=(await post('/workspace/start/methods/preview',{method:pin(chosen)},'unused-readonly-preview-key')).method;
 eq(pin(preview),pin(chosen));ok(preview.steps.length&&preview.criteria.length,'first-time member can inspect the frozen procedure');
 const search=(await post('/workspace/start/methods',{text,query:'会议'},'unused-readonly-search-key')).options;
 ok(search.some(m=>m.id===chosen.id),'task draft method search retains the relevant option');
 eq(counts(),untouched,'draft selection/preview/search create no tasks, jobs, usage or model calls');
 const draft={text,materials:[{id:material.id,version:material.version,usage}],method:pin(chosen)};
 const originalDraft=JSON.stringify(draft);
 const blocked=await h.http('POST','/workspace/start',draft,{idem:'batch2-before-trial'});
 eq(blocked.status,402,'starting requires a real entitled round');eq(counts(),untouched,'denied start leaves no orphan task or charged round');eq(JSON.stringify(draft),originalDraft,'precondition response does not mutate caller input');

 const grant=await post('/usage/trial',{},'batch2-member-claim');eq(grant.claimed,true);
 eq(await post('/usage/trial',{},'batch2-member-claim'),grant,'same claim key has one stable acknowledgement');
 eq(await post('/usage/trial',{},'batch2-second-claim-key'),grant,'a second client cannot grant a second entitlement');
 eq(h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE owner=? AND name='budget.entitlement'").get(owner).n,1);
 const health=await get('/health');eq(health.model.access.allowed,true);eq(health.model.priced,true);eq(health.model.budgeted,true);
 eq(JSON.stringify(draft),originalDraft,'goal, selected material, declared purpose and exact method survive the entitlement transition');

 const beforeStart=counts(),key='batch2-initial-start-once',started=await post('/workspace/start',draft,key);
 eq(started.state,'queued');ok(started.thread&&started.messageId,'one acknowledged start identifies both work and first turn');
 // Simulate a lost acknowledgement by discarding the client result. Recovery first reads the exact operation receipt.
 const receipt='/operations/receipt?'+new URLSearchParams({method:'POST',path:'/workspace/start',key,requestHash:hash(draft)});
 eq(await get(receipt),{state:'recorded',status:200});
 eq((await get(receipt,{owner:'another-member'})).state,'not_found','another account has no matching receipt');
 eq((await get(receipt,{demo:true})).state,'not_found','example space cannot read the real operation');
 eq(await post('/workspace/start',draft,key),started,'known saved receipt reuses exactly the same task identity');
 eq(counts().contexts,beforeStart.contexts+1);eq(counts().messages,beforeStart.messages+1);eq(counts().jobs,beforeStart.jobs+1);eq(counts().rounds,beforeStart.rounds+1);
 const unknownReceipt='/operations/receipt?'+new URLSearchParams({method:'POST',path:'/workspace/start',key:'batch2-no-original-receipt',requestHash:hash(draft)});
 const beforeUnknown=counts();eq(await get(unknownReceipt),{state:'not_found'});eq(counts(),beforeUnknown,'checking an unknown request does not queue a substitute');
 await h.drain();eq(calls.length,1,'the initial generation executes once after same-key acknowledgement recovery');
 const input=calls[0];eq(input.question,text);eq(pin(input.taskMethod),pin(chosen));eq(input.taskMethod.steps,preview.steps);eq(input.taskMethod.criteria,preview.criteria);
 eq(input.taskDocuments[0].text,sourceText);eq(input.taskDocuments[0].usage,usage,'the actual worker consumes only the confirmed task purpose and permission basis');
 eq(input.profile,null,'ordinary work does not require an admissions profile');eq(input.target.kind,'personal_project');eq(input.previous,[],'there is no charged preliminary turn without a method');
 const path='/workspace/conversations/'+started.thread,conversation=await get(path),message=conversation.messages.find(m=>m.id===started.messageId);
 eq(message.state,'ready');eq(pin(message.taskMethod),pin(chosen));ok(message.taskMethod.grantId,'the consumed method gets a server-issued grant');
 eq(message.taskMaterials[0].usage,usage);eq(message.answer.citations[0].sourceId,'material:'+material.id);
 const savedMethod=(await get(path+'/methods')).selected;eq(pin(savedMethod),pin(chosen));eq(savedMethod.available,true);
 const original=await get(path+'/'+started.messageId+'/artifacts/0'),artifact=path+'/'+started.messageId+'/artifacts/0';
 eq(original.version,0);ok(original.body.includes(sourceText),'first-round result is readable in its owning task');
 const marker='A09-USER-EDIT-KEPT-独有手改标记',body=original.body+'\n\n'+marker+'\n负责人已手动核对。';
 const edit={baseVersion:0,originHash:original.originHash,title:original.title,body};
 const saved=await post(artifact+'/revisions',edit,'batch2-save-first');eq(saved.version,1);
 eq(await post(artifact+'/revisions',edit,'batch2-save-first'),saved,'manual save acknowledgement is idempotent');
 const reopened=await get(artifact);eq(reopened.body,body);eq(reopened.version,1);eq(reopened.messageId,started.messageId);
 const list=(await get(path+'/artifacts')).items;ok(list.some(a=>a.messageId===started.messageId&&a.version===1&&a.body===body),'reopening the result list reaches the same current saved draft');
 const history=await get(artifact+'/revisions');eq(history.items.map(r=>r.revision),[1,0]);eq(history.items[1].body,original.body);eq(history.items[0].body,body);
 const stale=await h.http('POST',artifact+'/revisions',{...edit,body:'stale client must not win'},{idem:'batch2-stale-save'});eq(stale.status,409);eq((await get(artifact)).body,body,'returning stale editor cannot replace the newly saved text');
 const snapshot=await get(artifact+'/export-snapshot?revision=1');eq(snapshot.text,body);eq(snapshot.contentHash,hash(body));eq(snapshot.revisionNumber,1);
 eq(new TextDecoder().decode(await renderWorkspaceFile(snapshot,'md')),body,'local Markdown download has the exact account-saved body');
 eq(new TextDecoder().decode(await renderWorkspaceFile(snapshot,'txt')),body,'local text download has the exact account-saved body');
 const docx=await renderWorkspaceFile(snapshot,'docx'),files=unzipSync(docx),xml=strFromU8(files['word/document.xml']);
 ok(xml.includes(marker),'editable Word export retains the unique user edit');ok(workspaceFilename(snapshot,'docx').includes('-v1-'),'filename identifies the exported version');
 const backup=await get('/account/export');ok(backup.records.some(r=>r.kind===KIND.workspaceArtifactRevision&&r.data.body===body),'account export includes the permitted saved revision');
 const afterSave=await get('/usage/overview');eq(afterSave.access.counts.used,1);eq(afterSave.access.remaining,4);eq(afterSave.access.counts.pending,0);eq(afterSave.access.counts.unknown,0);
 eq(calls.length,1,'read, save, return, version history and local exports add no model requests');
 const ledger=h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE owner=? AND run_id=?').get(owner,started.messageId).n;eq(ledger,1,'one initial generation has one actual synthetic provider-ledger entry');

 // The same free-task path supports research and learning without school/profile setup or a compulsory method.
 for(const [label,goal]of [['research','整理传感器实验的研究周报，已完成内容与待验证假设分开。'],['learning','根据我现在的学习目标整理练习提纲，未知知识点留待核对。']]){
  const before=counts(),made=await post('/workspace/start',{text:goal},'batch2-free-'+label);await h.drain();
  eq(counts().contexts,before.contexts+1);eq(counts().messages,before.messages+1);eq(calls.at(-1).question,goal);eq(calls.at(-1).profile,null);eq(calls.at(-1).target.kind,'personal_project');ok(!calls.at(-1).taskMethod,'a free '+label+' task never silently receives a method');
  const result=(await get('/workspace/conversations/'+made.thread)).messages.find(m=>m.id===made.messageId);eq(result.state,'ready');ok(result.deliverables.length===1,'the '+label+' task reaches an editable deliverable');
 }
 eq(calls.length,3);eq((await get('/workspace?view=history')).tasks.length,3,'three explicit goals create exactly three tasks');
 const final=await get('/usage/overview');eq(final.access.counts.used,3);eq(final.access.remaining,2);
 eq(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind=?').get(owner,KIND.studentProfile).n,0,'no admissions profile or school identity was forced by any path');
 console.log(JSON.stringify({passed:true,checks,realApi:true,isolatedSQLite:true,syntheticProviderCalls:calls.length,realProviderCalls:0,networkRequests:0,productionWrites:0,taskKinds:['ordinary-work','research','learning'],localExports:['txt','md','docx'],realModelQuality:'not-tested',humanAcceptance:'deferred-by-user'}));
}finally{h.cleanup();}
