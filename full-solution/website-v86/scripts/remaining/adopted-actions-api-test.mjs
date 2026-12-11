import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const owner='adoption-read-owner',h=await createUnifiedHost({owner});let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},post=(p,b)=>h.ok('POST',p,b,{idem:crypto.randomUUID()}),get=p=>h.ok('GET',p);
const row=(kind,id)=>h.sql.prepare('SELECT data,version,deleted_at FROM u_records WHERE owner=? AND kind=? AND id=?').get(owner,kind,id),data=(kind,id)=>JSON.parse(row(kind,id).data);
function patch(kind,id,update){const old=row(kind,id);h.sql.prepare('UPDATE u_records SET data=?,version=version+1 WHERE owner=? AND kind=? AND id=?').run(JSON.stringify({...JSON.parse(old.data),...update}),owner,kind,id);return()=>h.sql.prepare('UPDATE u_records SET data=?,version=?,deleted_at=? WHERE owner=? AND kind=? AND id=?').run(old.data,old.version,old.deleted_at,owner,kind,id);}
function insert(kind,id,parent,record,created='2026-11-20T00:00:00.000Z',recordOwner=owner){h.sql.prepare('INSERT INTO u_records(owner,kind,id,parent_id,state,created_at,updated_at,data) VALUES(?,?,?,?,?,?,?,?)').run(recordOwner,kind,id,parent,'active',created,created,JSON.stringify(record));}
try{
 const text=new TextEncoder().encode('合成材料，检查撤权后采用依据不可读。'),up=await post('/materials/upload-url',{filename:'adoption-source.txt',size:text.length,license:'own_work'});await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),text);await post('/materials/'+up.material.id+'/process',{});await h.drain();const material=(await get('/materials/'+up.material.id)).material;
 const {thread}=await post('/workspace/projects',{title:'原任务与采用依据',goal:'保持原稿与明确标准'}),endpoint='/workspace/conversations/'+thread+'/exploration/adopted-actions';
 eq((await get(endpoint)).items,[]);let context=await get('/workspace/context/'+thread);await post('/workspace/conversations/'+thread+'/materials',{action:'attach',version:context.version,materialId:material.id,materialVersion:material.version,usage:{source:'own_work',allowAI:true,scope:'current_task',purpose:'合成采用链验证',permissionBasis:'本人合成资料'}});
 const prep=await get('/workspace/conversations/'+thread+'/exploration'),body={version:prep.version,statement:prep.statement,materialIds:[material.id],requested:10,budget:prep.budget},preview=await post('/workspace/conversations/'+thread+'/exploration/preview',body),created=await post('/workspace/conversations/'+thread+'/exploration/start',{...body,hash:preview.hash}),runId=created.run.id,runKind='exploration_run',candidateId='criteria-candidate',candidateKind='candidate_plan',adoptKind='workspace_exploration_adoption';
 patch(runKind,runId,{state:'completed'});const run=data(runKind,runId);
 insert(candidateKind,candidateId,runId,{runId,title:'合成候选',constraint:'unknown',dropped:null,mergedInto:null,firstValidation:{action:'采用的动作标记',artifact:'采用的交付物标记',doneWhen:'采用的完成标准标记',exitWhen:'采用的停止条件标记',cost:'采用的费用标记',minutes:20}});
 const base='/explorations/'+runId+'/candidates/'+candidateId,pv=await get(base+'/workspace-preview'),adopt=await post(base+'/workspace-adopt',{hash:pv.hash});
 const stored=h.sql.prepare('SELECT id,data FROM u_records WHERE owner=? AND kind=? AND parent_id=?').get(owner,adoptKind,thread),original=JSON.parse(stored.data);
 // Extra archived preview fields are never serialized by this read API.
 h.sql.prepare('UPDATE u_records SET data=? WHERE owner=? AND kind=? AND id=?').run(JSON.stringify({...original,preview:{...original.preview,privateInternal:'should-not-leak'}}),owner,adoptKind,stored.id);
 const counts=()=>['u_records','u_ops','u_jobs','u_ledger'].map(table=>h.sql.prepare('SELECT COUNT(*) n FROM '+table).get().n),before=counts();
 let result=await get(endpoint),item=result.items[0];eq(result.thread,thread);eq(item.available,true);eq(item.recorded,{action:'采用的动作标记',goal:'保持原稿与明确标准',artifact:'采用的交付物标记',doneWhen:'采用的完成标准标记',exitWhen:'采用的停止条件标记',cost:'采用的费用标记',minutes:20});eq(item.inCurrentArrangement,true);eq(item.explorationHref,'#/explore/'+runId);eq(item.candidateHref,'#/explore/'+runId+'?candidate='+candidateId);ok(!JSON.stringify(result).includes('should-not-leak'));eq(counts(),before,'criteria GET creates no business record, operation, job or usage');eq((await get('/workspace/context/'+thread)).context.goal,'保持原稿与明确标准');eq((await get('/workspace/context/'+thread)).context.tasks.length,1);
 const originalContext=data('workspace_context',thread),restoreRemoved=patch('workspace_context',thread,{tasks:[]});eq((await get(endpoint)).items[0].inCurrentArrangement,false,'history remains inspectable after removing the current arrangement');restoreRemoved();
 const unavailable=async(reason)=>{const r=(await get(endpoint)).items[0];eq(r.available,false,reason);eq(Object.keys(r).sort(),['at','available','id'],reason+' metadata only');ok(!JSON.stringify(r).includes('标记'),reason+' no archived criteria leak');};
 for(const[kind,id,change,label]of [
  ['workspace_context',thread,{privacyRevision:originalContext.privacyRevision+1},'context withdrawal'],
  ['workspace_context',thread,{taskMaterials:[]},'material detachment'],
  ['workspace_context',thread,{taskMaterials:originalContext.taskMaterials.map(p=>({...p,grantId:'a-new-grant'}))},'replacement grant'],
  ['workspace_exploration_origin',run.caseId,{restored:true},'restored origin'],
  [adoptKind,stored.id,{restored:true},'restored adoption'],
  ['material',material.id,{license:'unknown'},'source rights withdrawal'],
 ]){const restore=patch(kind,id,change);await unavailable(label);restore();}
 for(const[kind,id,label]of [[runKind,runId,'deleted original exploration'],[candidateKind,candidateId,'deleted original candidate'],['case',run.caseId,'deleted source case'],['workspace_exploration_origin',run.caseId,'deleted origin']]){h.sql.prepare('UPDATE u_records SET deleted_at=? WHERE owner=? AND kind=? AND id=?').run(new Date().toISOString(),owner,kind,id);await unavailable(label);h.sql.prepare('UPDATE u_records SET deleted_at=NULL WHERE owner=? AND kind=? AND id=?').run(owner,kind,id);}
 eq((await h.http('GET',endpoint,undefined,{owner:'another-owner'})).status,404);
 // Stable cursor, including inserts between requests. Fixture rows are synthetic history, not extra adoption actions.
 for(let i=0;i<26;i++)insert(adoptKind,'history-'+String(i).padStart(2,'0'),thread,original);
 const first=await get(endpoint);eq(first.items.length,20);ok(first.nextCursor);insert(adoptKind,'inserted-newer',thread,original,'2099-01-01T00:00:00.000Z');const second=await get(endpoint+'?cursor='+encodeURIComponent(first.nextCursor));eq(second.items.length,7);eq(new Set([...first.items,...second.items].map(x=>x.id)).size,27);ok(!second.items.some(x=>x.id==='inserted-newer'),'newer inserts do not shift or repeat old pages');eq(second.nextCursor,null);
 const other=await post('/workspace/projects',{title:'另一任务',goal:'隔离游标'});eq((await h.http('GET','/workspace/conversations/'+other.thread+'/exploration/adopted-actions?cursor='+encodeURIComponent(first.nextCursor))).body.error.code,'VALIDATION_FAILED');
 const foreign=await h.ok('POST','/workspace/projects',{title:'另一owner',goal:'隔离游标'},{owner:'another-owner',idem:crypto.randomUUID()});eq((await h.http('GET','/workspace/conversations/'+foreign.thread+'/exploration/adopted-actions?cursor='+encodeURIComponent(first.nextCursor),undefined,{owner:'another-owner'})).body.error.code,'VALIDATION_FAILED');
 eq((await get('/workspace/context/'+thread)).context.tasks.length,1,'reading and paging never duplicates the adopted action');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
