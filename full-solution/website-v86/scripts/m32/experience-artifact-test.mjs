// Actual API, SQLite transactions, account export/import and model-context integration; no external network or paid model.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const {KIND}=await import('../../lib/unified/domain.ts');
const {get,commit}=await import('../../lib/server/unified/db.ts');
const {emptyStudentProfile}=await import('../../lib/unified/student-admissions.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const h=await createUnifiedHost({owner:'experience-artifact-owner'}),ctx=()=>({db:h.db,owner:h.state.owner,account:h.state.owner,demo:false,lang:'zh',env:h.state.env,requestId:'artifact-fixture',deps:h.state.deps});
h.state.env.pojuai='synthetic-key';const calls=[];
await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:1000000,monthlyLimit:20000000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'Synthetic fixture price',checkedOn:'2026-11-19'}]}});
h.setDeps({caller:async body=>{calls.push(JSON.parse(body.input.at(-1).content));return reply({mode:'explain',explanation:'合成邮件草稿。',nextAction:'请核对本人经历。',checkQuestion:'',citations:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[{kind:'email',title:'合成联系邮件',body:'Original\nStudent facts only.'}]});}});
await h.ok('PUT','/workspace/profile',{version:0,profile:{...emptyStudentProfile(),allowAI:true}},{idem:'artifact-profile-grant'});
const thread='/workspace/conversations/general';
const start=await h.ok('POST',thread,{text:'Write a synthetic email',profileVersion:1},{idem:'artifact-first-model'});await h.drain();
eq(calls.length,1,'fixture uses exactly one synthetic model reply');
const path=thread+'/'+start.messageId+'/artifacts/0';
const original=await h.ok('GET',path);eq(original.version,0,'old generated messages need no migration/write');eq(original.body,'Original\nStudent facts only.');
eq(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE kind=?').get(KIND.workspaceArtifact).n,0,'GET never creates a saved artifact');

let serial=0;const op=()=>({idem:'experience-artifact-'+(++serial)}),beforeCalls=calls.length,beforeJobs=h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n,beforeLedger=h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n;
try{
 const targets=await h.ok('GET','/experience/targets?kind=artifact');eq(targets.items.length,1);ok(!JSON.stringify(targets).includes('Student facts only.'),'source picker discloses no source body');const target=targets.items[0].source.target;
 const created=await h.ok('POST','/experience',{title:'Agent成果本人体验',goal:'验证这封本人联系邮件是否能表达真实目标。',criterion:'以是否保留真实经历和明确请求为本人判断依据。',target,expectedHash:targets.items[0].source.hash},op()),id=created.caseId,view=()=>h.ok('GET','/experience/'+id);
 let v=await view();eq(v.current.revision,0);eq(v.current.assisted,true);const add=async(type,extra={})=>{v=await view();return h.ok('POST','/experience/'+id+'/events',{type,version:v.item.version,note:'本人查看实际邮件后，记录其中的问题、修改与复测依据。',...(type!=='action'?{expectedHash:v.current?.hash??null}:{}),...extra},op());};
 await add('feedback',{result:'partial',reason:'quality'});await add('action');await h.ok('POST',path+'/revisions',{baseVersion:0,originHash:original.originHash,title:original.title,body:'New-SENTINEL\nActual human revision.'},op());await add('retest',{result:'improved'});v=await view();eq(v.current.revision,1);eq(v.item.phase,'reviewed');ok(!JSON.stringify(v).includes('New-SENTINEL'),'feedback does not archive source body');
 // Atomic source race between safe source read and feedback commit.
 const eventsBefore=v.events.length;h.faults.beforeBatch=()=>{h.faults.beforeBatch=null;h.sql.prepare('UPDATE u_records SET version=version+1 WHERE kind=? AND id=?').run(KIND.workspaceMessage,start.messageId);};eq((await h.http('POST','/experience/'+id+'/events',{type:'feedback',version:v.item.version,expectedHash:v.current.hash,note:'来源读取和提交之间改变时，反馈不能绑定到过期来源。',result:'partial',reason:'quality'},op())).status,409);eq((await view()).events.length,eventsBefore);
 await h.ok('PUT','/workspace/profile',{version:1,profile:emptyStudentProfile()},op());v=await view();eq(v.current,null,'revoked AI profile does not revive archived source');await add('feedback',{result:'blocked',reason:'missing'});
 // Deletion invalidates source lookup but not the person's own previous feedback.
 h.sql.prepare('UPDATE u_records SET deleted_at=? WHERE kind=? AND id=?').run('2026-11-20',KIND.workspaceMessage,start.messageId);v=await view();eq(v.current,null);eq(v.events.length,4);eq((await view()).events[0].source,null);
 eq(calls.length,beforeCalls);eq(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n,beforeJobs);eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,beforeLedger);console.log(JSON.stringify({checks,syntheticProviderCalls:calls.length,experienceProviderCalls:0,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
