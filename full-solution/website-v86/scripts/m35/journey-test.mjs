import assert from 'node:assert/strict';
import {createUnifiedHost, reply} from '../b34/unified-host.mjs';

// Exercise student-facing APIs against an isolated database and a deterministic model.
// No user identity, model, or university site is contacted.
const host = await createUnifiedHost({owner:'operator'});
host.state.env.pojuai = 'synthetic';
host.state.env.ISLAND_ALLOWED_ACCOUNTS = 'operator';
const calls = [];
let checks = 0;
function equal(actual, expected, description) {
  assert.deepEqual(actual, expected, description);
  checks++;
}
function check(value, description) {
  assert.ok(value, description);
  checks++;
}
const read = path => host.ok('GET', path);
const post = (path, body, key) => host.ok('POST', path, body, {idem:key});
async function ownText(name, value) {
  const bytes = new TextEncoder().encode(value);
  const {material, uploadUrl} = await post('/materials/upload-url', {filename:name+'.txt', size:bytes.length, license:'own_work'}, 'upload-'+name);
  await host.ok('PUT', uploadUrl.replace('/api/v2',''), bytes);
  await post('/materials/'+material.id+'/process', {}, 'parse-'+name);
  await host.drain();
  const saved = (await read('/materials/'+material.id)).material;
  equal(saved.parse.state, 'parsed', name+' was actually parsed');
  return {id:saved.id, version:saved.version};
}
const question = '请根据我的研究简历起草一封日语导师联系邮件。只使用我提供的信息，留出导师姓名。';
const firstFact = '本人测试资料：研究主题是光传感器。';
const newFact = '本人测试资料：希望通过线上面谈了解研究方向。';
const unselectedFact = 'UNSELECTED-PRIVATE-LIBRARY-TEXT';
const manualAddition = '署名（本人手工补充）：学生甲';
const originalBody = '先生\n光センサーの研究についてご相談したく、ご連絡いたしました。';
const revisedBody = originalBody+'\nオンラインでお話しする機会をいただけますと幸いです。\n'+manualAddition;
const draft = (body) => ({kind:'email', title:'研究相談のお願い', body});
const bothIds = docs => docs.map(x=>x.id).sort();
try {
  const price = {model:'synthetic-test-model', currency:'USD', inputPerMillion:750000, cachedInputPerMillion:75000, outputPerMillion:4500000, searchPerCall:null, source:'Synthetic fixture', checkedOn:'2026-11-20'};
  await host.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:100000,monthlyLimit:5000000,updatedAt:null,prices:[price]}});

  const cv = await ownText('research-cv', firstFact);
  const note = await ownText('meeting-preference', newFact);
  await ownText('never-attached', unselectedFact);
  host.setDeps({caller:async body => {
    const input = JSON.parse(body.input.at(-1).content);
    calls.push(input);
    const doc = input.taskDocuments?.at(-1);
    return reply({mode:'explain',explanation:'请核对署名和收件人。',nextAction:'核对后再决定是否发送。',checkQuestion:'',
      citations:doc?[{sourceId:doc.id,quote:doc.text}]:[],
      action:'finish',args:{kind:null,query:'',sourceId:''},
      deliverables:[draft(input.revisionTask?revisedBody:originalBody)]});
  }});

  const body = {text:question, materials:[cv]};
  const task = await post('/workspace/start',body,'journey-start-request');
  const thread = '/workspace/conversations/'+task.thread;
  const materials = thread+'/materials';
  const firstArtifact = thread+'/'+task.messageId+'/artifacts/0';
  equal(task.state,'queued','the first request both creates a task and begins the first turn');
  equal(await post('/workspace/start',body,'journey-start-request'),task,'a lost acknowledgement cannot duplicate the first task');
  equal((await read(materials)).materials.map(m=>m.id),[cv.id],'only the requested file is attached');
  await host.drain();
  let firstTurn = (await read(thread)).messages.find(m=>m.id===task.messageId);
  equal(firstTurn.state,'ready','first email delivered');
  equal(calls.length,1,'one parsed text attachment and one first-turn generation call');
  equal(calls[0].question,question,'complete original request reaches the model');
  equal(calls[0].taskDocuments.map(d=>d.text),[firstFact],'first turn received only the selected file content');
  equal(firstTurn.answer.citations.map(c=>[c.sourceId,c.quote]),[['material:'+cv.id,firstFact]],'citation validated against the actual file');
  equal(firstTurn.deliverables,[draft(originalBody)],'email returned in the same thread');

  const original = await read(firstArtifact);
  equal(original.version,0,'frozen original');
  const editBody = original.body+'\n'+manualAddition;
  await post(firstArtifact+'/revisions',{baseVersion:0,originHash:original.originHash,title:original.title,body:editBody},'journey-manual-save');

  const grantBody = {action:'attach',version:(await read(materials)).version,materialId:note.id,materialVersion:note.version};
  const grant = await post(materials,grantBody,'journey-add-another');
  equal(await post(materials,grantBody,'journey-add-another'),grant,'recover original attachment confirmation');
  equal((await read(firstArtifact)).body,editBody,'supplementing the task keeps the saved working copy readable');
  firstTurn = (await read(thread)).messages.find(m=>m.id===task.messageId);
  equal(firstTurn.answer.citations.map(c=>c.sourceId),['material:'+cv.id],'adding a file does not change the original answer or citations');

  const revision = await post(thread,{text:'根据补充资料，在保留我署名的前提下加上面谈请求。',profileVersion:0,
    revisionTarget:{messageId:task.messageId,index:0,baseVersion:1,originHash:original.originHash}},'journey-edit-same-draft');
  await host.drain();
  equal(calls.length,2,'supplementing material and editing manually make no model calls');
  const secondInput = calls.at(-1);
  equal(bothIds(secondInput.taskDocuments),['material:'+cv.id,'material:'+note.id].sort(),'both task files reach the follow-up');
  equal(secondInput.previous.map(m=>m.question),[question],'earlier goal survives additive source selection');
  equal(secondInput.previous[0].deliverables[0].body,editBody,'latest saved manual edit is carried in conversation history');
  equal(secondInput.revisionTask.body,editBody,'the model receives the explicitly selected current working copy');
  check(!JSON.stringify(calls).includes(unselectedFact),'unselected library text never enters the model context');
  const propPath = firstArtifact+'/proposals/'+revision.messageId;
  const proposal = await read(propPath);
  equal(proposal.canApply,true,'proposal is ready for review');
  equal((await read(firstArtifact)).body,editBody,'AI suggestions do not overwrite user edits');
  await post(propPath+'/accept',{baseVersion:1,originHash:original.originHash,proposalVersion:proposal.proposalVersion},'journey-accept-revision');

  const taskList = await read('/workspace');
  check(taskList.tasks.some(row=>row.id===task.thread&&row.custom),'existing task can be reopened from the task list');
  const reopened = (await read(thread+'/artifacts')).items.find(a=>a.messageId===task.messageId);
  equal(reopened.body,revisedBody,'same approved draft reopens');
  equal(reopened.version,2,'account version after manual and accepted AI revisions');
  equal((await read(firstArtifact+'/revisions/0')).body,originalBody,'original remains available');
  equal((await read(firstArtifact+'/revisions/1')).body,editBody,'previous manual version remains available');
  equal((await read(firstArtifact+'/export-snapshot?revision=2')).revisionNumber,2,'accepted account version is exportable');
  equal(calls.length,2,'reopening, downloading and reviewing history do not invoke the model');

  const other = await post('/workspace/start',{text:'整理另一个事项的待办清单。'},'journey-second-thread');
  await host.drain();
  equal((await read('/workspace/conversations/'+other.thread+'/materials')).materials,[],'second task starts without the first task files');
  equal(calls.at(-1).previous,[],'second task receives no earlier task history');
  check(!JSON.stringify(calls.at(-1)).includes(firstFact)&&!JSON.stringify(calls.at(-1)).includes(newFact),'second task receives no first-task text');
  equal((await host.http('GET',materials,undefined,{owner:'external-user'})).status,404,'other account cannot read attachment list');

  await post(materials,{action:'detach',version:(await read(materials)).version,materialId:note.id},'journey-detach-note');
  equal((await read(materials)).materials.map(m=>m.id),[cv.id],'withdrawal is task-scoped');
  equal((await read('/materials/'+note.id)).material.id,note.id,'removing a task attachment keeps the source file in the library');
  const after = await read(thread);
  equal(after.messages.find(m=>m.id===revision.messageId).revisionProposal,null,'proposal based on withdrawn file is withheld');
  check(!(await read(thread+'/artifacts')).items.some(a=>a.body===revisedBody),'derivative that used withdrawn source is not displayed as a usable artifact');

  const postWithdrawal = await post(thread,{text:'接着整理当前仍可用的资料。',profileVersion:0},'journey-after-withdrawal');
  await host.drain();
  equal((await read(thread)).messages.find(m=>m.id===postWithdrawal.messageId).state,'ready','same task can continue with remaining material');
  equal(calls.at(-1).taskDocuments.map(d=>d.id),['material:'+cv.id],'withdrawn source excluded from the next call');
  check(!JSON.stringify(calls.at(-1)).includes(newFact)&&!JSON.stringify(calls.at(-1)).includes(revisedBody),'withdrawn source and derived draft are not recycled from history');
  equal((await read(thread)).messages.find(m=>m.id===task.messageId).question,question,'user-authored goal remains intact');
  const readBeforeReattach = await read(materials);
  await post(materials,{action:'attach',version:readBeforeReattach.version,materialId:note.id,materialVersion:note.version},'journey-regrant-note');
  equal((await read(thread)).messages.find(m=>m.id===revision.messageId).revisionProposal,null,'a new grant cannot retroactively revive withdrawn derivative text');

  console.log(JSON.stringify({checks,syntheticModelCalls:calls.length,realModelCalls:0,productionWrites:0}));
} finally {
  host.cleanup();
}
