import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

const h=await createUnifiedHost({owner:'record-owner'});
const base='/operations/service-issues';
const ask=(body,key,extra={})=>h.http('POST',base,body,{idem:key,...extra});
const made=(body,key)=>h.ok('POST',base,body,{idem:key});
const read=id=>h.ok('GET',base+'/'+id);
const review=(id,body,key)=>h.http('POST','/operations/service/'+id+'/review',body,{idem:key});
const form={reason:'service_unavailable'};
let checks=0;
function eq(actual,expected,label){assert.deepEqual(actual,expected,label);checks++;}
function ok(x,label){assert.ok(x,label);checks++;}
let restored;
try{
 eq((await h.http('POST',base,form)).status,400,'a write requires the operation key');
 for(const [i,field] of [{reason:'upgrade'}, {thread:'shared'}, {thread:'foo/bar'}, {source:'raw contents'}, {href:'https://example.test'}, {note:'x'.repeat(1201)}, {note:12},{note:'Bearer REDACTED'}].entries())
  eq((await ask({...form,...field},'invalid-form-'+i)).status,400,'invalid field is refused');
 const {thread}=await h.ok('POST','/workspace/projects',{title:'合成任务',goal:'测试返回原事项'},{idem:'valid-project'});
 eq((await ask({...form,thread},'foreign-project',{owner:'other-account'})).status,404,'a foreign thread cannot be cited');
 const general=await made({...form,thread:'general',note:'  收到提示  '},'general-issue');
 eq((await read(general.id)).href,'#/conversation/general');eq((await read(general.id)).note,'收到提示');
 const home=await made(form,'no-thread-issue');eq((await read(home.id)).href,'#/');eq((await read(home.id)).note,'');
 const issue=await made({...form,thread},'task-issue-1');
 const active=await read(issue.id);eq(active.href,'#/task/'+thread);eq((await ask({...form,thread,note:'changed'},'task-issue-1')).status,409);
 const queue=await h.ok('GET','/operations?category=service');
 eq(queue.items.find(i=>i.id===issue.id).href,'#/settings/usage/service-issues/'+issue.id);
 ok(!JSON.stringify(queue).includes('收到提示'),'queue does not embed the original note');
 const progress={version:0,sourceToken:active.sourceToken,status:'working',note:'已经查看了这次服务请求。'};
 eq((await review(issue.id,{...progress,note:'Bearer REDACTED'},'review-sensitive')).status,400);
 eq((await review(issue.id,progress,'progress-issue')).status,200);
 eq((await review(issue.id,{...progress,status:'reviewed'},'stale-review-issue')).status,409);
 eq((await read(issue.id)).status,'working');
 h.sql.prepare("UPDATE u_records SET deleted_at=? WHERE owner=? AND kind='workspace_context' AND id=?").run('2026-11-21T00:00:00.000Z','record-owner',thread);
 eq((await read(issue.id)).href,'#/','a deleted task returns to the workspace');
 const plan=await h.ok('POST','/guidance',{title:'合成旧任务',goal:'旧事项仍能返回',learning:true,generate:false},{idem:'legacy-plan'});
 const planId=plan.plan.id,legacy=await made({...form,thread:planId},'legacy-issue');
 eq((await read(legacy.id)).href,'#/task/'+planId);
 h.sql.prepare("UPDATE u_records SET data=json_set(data,'$.state','archived'),version=version+1 WHERE owner=? AND kind='guidance_plan' AND id=?").run('record-owner',planId);
 eq((await read(legacy.id)).href,'#/');eq((await ask({...form,thread:planId},'archived-plan')).status,409);
 const race=await h.ok('POST','/workspace/projects',{title:'合成事项',goal:'检查保存时的事项归属'},{idem:'race-project'});
 h.faults.beforeBatch=()=>{h.faults.beforeBatch=null;h.sql.prepare("UPDATE u_records SET version=version+1 WHERE owner=? AND kind='workspace_context' AND id=?").run('record-owner',race.thread);};
 eq((await ask({...form,thread:race.thread},'race-reports')).status,409,'a task changed before commit cannot create an issue');
 for(let i=0;i<18;i++)await made(form,'page-issue-'+i);
 const first=await h.ok('GET',base),second=await h.ok('GET',base+'?offset='+first.nextOffset);
 eq([first.offset,first.nextOffset,first.items.length],[0,20,20]);eq([second.offset,second.nextOffset,second.items.length],[20,null,2]);
 eq(new Set([...first.items,...second.items].map(i=>i.id)).size,22);eq((await h.ok('GET',base,undefined,{owner:'other-account'})).items,[]);
 eq((await h.http('GET',base+'?offset=-1')).status,400);
 const backup=await h.ok('GET','/account/export');
 backup.records=backup.records.filter(r=>r.kind==='service_issue'||r.kind==='operations_review');
 restored=await createUnifiedHost({owner:'restore-owner'});
 await restored.ok('POST','/account/import',{confirm:true,export:backup});
 const archive=await restored.ok('GET',base+'/'+issue.id);
 eq(archive.restored,true);eq(archive.href,'#/');eq(archive.review?.restored,true);eq(archive.review.note,progress.note,'historical notes stay readable without entering the live queue');
 eq((await restored.ok('GET','/operations?category=service')).items,[]);
 eq((await restored.http('POST','/operations/service/'+issue.id+'/review',progress,{idem:'restored-issue-review'})).status,404);
 const archiveBackup=await restored.ok('GET','/account/export');
 eq((await h.ok('POST','/account/import-preview',archiveBackup)).problems.length,0,'a restored backup can itself be exported');
 for(const mutate of [r=>r.data.href='javascript:example',r=>r.parent_id='arbitrary',r=>r.data.reason='settled',r=>r.data.note='x'.repeat(1201),r=>r.data.restored=true]){
  const altered=structuredClone(backup);mutate(altered.records.find(r=>r.kind==='service_issue'));
  ok((await h.ok('POST','/account/import-preview',altered)).problems.length>0,'an invalid issue backup is rejected');
 }
 console.log(JSON.stringify({checks,realProviderCalls:0,productionWrites:0}));
}finally{restored?.cleanup();h.cleanup();}
