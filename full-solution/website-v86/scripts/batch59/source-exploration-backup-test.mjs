import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const h=await createUnifiedHost({owner:'bridge-source'});let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const get=p=>h.ok('GET',p),post=(p,b)=>h.ok('POST',p,b,{idem:crypto.randomUUID()}),usage={source:'own_work',allowAI:true,scope:'current_task',purpose:'合成来源测试',permissionBasis:'本人创作，仅限本次开发验证'};
try{
 const bytes=new TextEncoder().encode('合成原文，只用于资料授权边界验证。'),up=await post('/materials/upload-url',{filename:'bridge-source.txt',size:bytes.length,license:'own_work'});await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),bytes);await post('/materials/'+up.material.id+'/process',{});await h.drain();const m=(await get('/materials/'+up.material.id)).material;
 const {thread}=await post('/workspace/projects',{title:'来源边界合成测试',goal:'只用本次明确获准的资料'});let context=await get('/workspace/context/'+thread);await post('/workspace/conversations/'+thread+'/materials',{action:'attach',version:context.version,materialId:m.id,materialVersion:m.version,usage});
 const base='/workspace/conversations/'+thread+'/exploration',prep=await get(base);eq(prep.materials.map(x=>x.id),[m.id]);const body={version:prep.version,statement:prep.statement,materialIds:[m.id],requested:10,budget:prep.budget},pv=await post(base+'/preview',body),created=await post(base+'/start',{...body,hash:pv.hash}),id=created.run.id;
 eq((await get('/explorations/'+id)).materials.map(x=>x.id),[m.id],'only selected own source is granted to the new bounded case');
 const backup=await get('/account/export');ok(backup.records.some(r=>r.kind==='workspace_exploration_origin'));const preview=await h.ok('POST','/account/import-preview',backup,{owner:'bridge-restored'});eq(preview.problemCount,0,JSON.stringify(preview.problems));ok(preview.canImport);await h.ok('POST','/account/import',{confirm:true,export:backup},{owner:'bridge-restored'});
 eq((await h.http('GET','/explorations/'+id,undefined,{owner:'bridge-restored'})).body.error.code,'STATE_CONFLICT','imported source links cannot restore authority');eq(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs WHERE owner=?').get('bridge-restored').n,0,'import queues no exploration job');
 // Withdrawal blocks every exposed derived entry, including alternate teaching handoff and talk.
 context=await get('/workspace/context/'+thread);await post('/workspace/conversations/'+thread+'/materials',{action:'detach',version:context.version,materialId:m.id});
 for(const path of ['/explorations/'+id,'/explorations/'+id+'/report','/explorations/'+id+'/branches','/explorations/'+id+'/candidates/x/talk','/explorations/'+id+'/roundtables','/explorations/'+id+'/packages/x','/explorations/'+id+'/packages/x/download'])eq((await h.http('GET',path)).body.error.code,'STATE_CONFLICT','withdrawn derived read: '+path);
 eq((await get('/explorations/'+id+'/resume-preview')).allowed,false);await h.drain();const stored=JSON.parse(h.sql.prepare('SELECT data FROM u_records WHERE owner=? AND kind=? AND id=?').get('bridge-source','exploration_run',id).data);eq(stored.state,'cancelled','withdrawal before queued understanding prevents new work');eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE owner=? AND run_id=?').get('bridge-source',id).n,0);
 const redacted=await get('/account/export');ok(!redacted.records.some(r=>r.kind==='exploration_run'&&r.id===id),'backup omits unavailable derived run');await post('/explorations/'+id+'/cancel',{});ok(true,'cancel stays available after withdrawal');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
