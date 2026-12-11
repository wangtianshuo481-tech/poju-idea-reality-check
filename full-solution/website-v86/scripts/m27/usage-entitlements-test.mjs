import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const {emptyStudentProfile}=await import('../../lib/unified/student-admissions.ts');
const {KIND}=await import('../../lib/unified/domain.ts');
const B=await import('../../lib/server/unified/budget.ts');
const E=await import('../../lib/server/unified/usage-entitlements.ts');
let checks=0,calls=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(a,m)=>{assert.ok(a,m);checks++;};
let clock=Date.parse('2026-11-19T12:00:00Z');
const h=await createUnifiedHost({owner:'operator',clock:{now:()=>clock}});h.state.env.ISLAND_ALLOWED_ACCOUNTS='operator,member,member2';h.state.env.pojuai='synthetic';
const ctx=(owner='operator')=>({db:h.db,owner,account:owner,demo:false,lang:'zh',env:h.state.env,now:()=>clock,requestId:'usage-check',deps:h.state.deps});
const price={model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:75000,outputPerMillion:4500000,searchPerCall:null,source:'Synthetic fixture',checkedOn:'2026-11-19'};
const config={version:0,currency:'USD',runLimit:100000,monthlyLimit:5000000,updatedAt:null,prices:[price]};
const policy={enabled:true,rounds:2,days:7,members:5,memberLimit:100000,poolLimit:500000};
const path='/workspace/conversations/general',draft={kind:'email',title:'Synthetic email',body:'Subject: Example\nHello [Name]. Please review this fictional example.\n[Student]'};
const answer=()=>reply({mode:'explain',explanation:'Fixture output',nextAction:'Review',checkQuestion:'',citations:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[draft]});
const task=key=>h.ok('POST',path,{text:'Write a synthetic template',profileVersion:1},{owner:'member',idem:key});
try{
 await h.ok('PUT','/settings/budget',{version:0,config});
 eq((await h.http('GET','/settings/budget',undefined,{owner:'member'})).status,403,'student cannot read operator editor');
 eq((await h.http('PUT','/settings/budget',{version:0,config:{...config,runLimit:999999999,prices:[{...price,inputPerMillion:0,outputPerMillion:0}]}},{owner:'member'})).status,403,'student cannot set own zero price');
 eq((await h.http('PUT','/settings/budget',{version:1,config:{...config,currency:'JPY'}})).status,400,'no currency relabel');
 eq((await h.http('PUT','/usage/program',{version:0,policy},{owner:'member',idem:'student-policy'})).status,403);
 eq((await h.http('GET','/usage/program',undefined,{owner:'member'})).status,403);
 eq((await h.http('POST','/usage/trial',{}, {owner:'member',idem:'closed-claim'})).status,402);
 eq((await h.http('POST','/usage/trial',{}, {demo:true,idem:'demo-claim'})).status,403);
 const published=await h.ok('PUT','/usage/program',{version:0,policy},{idem:'publish-trial'});eq(published.version,1);eq(await h.ok('PUT','/usage/program',{version:0,policy},{idem:'publish-trial'}),published,'same policy operation replay');
 eq((await h.http('PUT','/usage/program',{version:0,policy:{...policy,rounds:3}},{idem:'publish-trial'})).status,409);
 const claimed=await h.ok('POST','/usage/trial',{}, {owner:'member',idem:'member-claim'});eq(claimed.claimed,true);eq(await h.ok('POST','/usage/trial',{}, {owner:'member',idem:'member-claim'}),claimed);eq(await h.ok('POST','/usage/trial',{}, {owner:'member',idem:'member-second-key'}),claimed);
 const grant=h.sql.prepare("SELECT data FROM u_settings WHERE owner='member' AND name=?").get(E.GRANT);const original=JSON.parse(grant.data);
 eq(h.sql.prepare('SELECT COUNT(*) n FROM u_settings WHERE name=?').get(E.GRANT).n,1,'one lifetime entitlement');
 await h.ok('PUT','/workspace/profile',{version:0,profile:{...emptyStudentProfile(),allowAI:true}},{owner:'member',idem:'member-profile'});
 let health=await h.ok('GET','/health',undefined,{owner:'member'});eq(health.model.access.allowed,true);eq(health.model.budgeted,true,'student gets funded model without API setup');
 h.setDeps({caller:async()=>{calls++;return answer();}});
 const initial=await task('member-generation');await h.drain(200,{owner:'member'});
 let conversation=await h.ok('GET',path,undefined,{owner:'member'});eq(conversation.messages.find(m=>m.id===initial.messageId).state,'ready');eq(calls,1);
 let overview=await h.ok('GET','/usage/overview',undefined,{owner:'member'});eq(overview.access.remaining,1);eq(overview.access.counts.used,1);eq(overview.totals.spent,450);eq(overview.totals.pending,0);eq(overview.totals.unknown,0);ok(!('config'in overview),'student summary omits mutable internal configuration');
 let artifact=await h.ok('GET',path+'/'+initial.messageId+'/artifacts/0',undefined,{owner:'member'});
 const revision=await h.ok('POST',path,{text:'Make this same template shorter',profileVersion:1,revisionTarget:{messageId:initial.messageId,index:0,baseVersion:0,originHash:artifact.originHash}},{owner:'member',idem:'member-revision'});await h.drain(200,{owner:'member'});eq(calls,2);
 overview=await h.ok('GET','/usage/overview',undefined,{owner:'member'});eq(overview.access.remaining,0);eq(overview.access.counts.used,2);eq((await h.http('POST',path,{text:'New paid task',profileVersion:1},{owner:'member',idem:'over-quota'})).status,402);
 const before=calls;const status=await h.ok('POST',path,{text:'你在干什么？',profileVersion:1},{owner:'member',idem:'status-free'});eq(status.state,'ready');eq(calls,before);eq((await h.ok('GET',path+'/artifacts',undefined,{owner:'member'})).items.length,1,'revision creates no duplicate artifact');
 const save=await h.ok('POST',path+'/'+initial.messageId+'/artifacts/0/revisions',{baseVersion:0,originHash:artifact.originHash,title:artifact.title,body:artifact.body+'\nLocal edit'},{owner:'member',idem:'save-after-exhaustion'});eq(save.version,1);eq((await h.ok('GET',path+'/'+initial.messageId+'/artifacts/0/export-snapshot?revision=1',undefined,{owner:'member'})).revisionNumber,1,'export remains after quota exhausted');
 const taskRows=await h.ok('GET','/usage/tasks',undefined,{owner:'member'});eq(taskRows.items.length,2);eq(taskRows.items.find(r=>r.run_id===revision.messageId).kind,'revise');eq((await h.http('GET','/usage/tasks/'+initial.messageId,undefined,{owner:'member2'})).status,404);
 eq((await h.ok('GET','/usage/tasks/'+initial.messageId,undefined,{owner:'member'})).items.length,1);
 await h.ok('POST','/usage/request',{}, {owner:'member',idem:'request-support'});await h.ok('POST','/usage/request',{}, {owner:'member',idem:'request-support2'});eq(h.sql.prepare("SELECT COUNT(*) n FROM u_settings WHERE owner='member' AND name='budget.request'").get().n,1);
 const backup=await h.ok('GET','/account/export',undefined,{owner:'member'});ok(!Object.keys(backup.settings).some(k=>k.startsWith('budget.')),'backup has no entitlement authority');
 await h.ok('POST','/account/delete',{phrase:'删除统一工作台数据'},{owner:'member'});eq(JSON.parse(h.sql.prepare("SELECT data FROM u_settings WHERE owner='member' AND name=?").get(E.GRANT).data).id,original.id);const forged=structuredClone(backup);forged.settings[E.GRANT]={rounds:999,expiresAt:'2099-01-01T00:00:00Z'};forged.settings['budget.operator']={proof:'forged'};const importCheck=await h.ok('POST','/account/import-preview',forged,{owner:'member'});eq(importCheck.canImport,true);await h.ok('POST','/account/import',{confirm:true,export:forged},{owner:'member'});await h.ok('POST','/usage/trial',{}, {owner:'member',idem:'claim-after-delete'});overview=await h.ok('GET','/usage/overview',undefined,{owner:'member'});eq(overview.access.remaining,0,'deletion cannot reset trial');
 // Sponsor budget or policy changes stop queued trial calls before provider dispatch.
 await h.ok('POST','/usage/trial',{}, {owner:'member2',idem:'member2-claim'});await h.ok('PUT','/workspace/profile',{version:0,profile:{...emptyStudentProfile(),allowAI:true}},{owner:'member2',idem:'member2-profile'});
 const queued=await h.ok('POST',path,{text:'Do not send after pause',profileVersion:1},{owner:'member2',idem:'queued-before-pause'});await h.ok('PUT','/usage/program',{version:1,policy:{...policy,enabled:false}},{idem:'pause-program'});await h.drain(200,{owner:'member2'});eq(calls,2,'pause blocks new calls');overview=await h.ok('GET','/usage/overview',undefined,{owner:'member2'});eq(overview.access.counts.released,1,'not sent round released');eq(overview.access.remaining,2);
 await h.ok('PUT','/usage/program',{version:2,policy},{idem:'resume-program'});
 const late=await h.ok('POST',path,{text:'Stops after dispatch still keeps actual cost',profileVersion:1},{owner:'member2',idem:'late-cancel'});h.setDeps({caller:async()=>{calls++;await h.ok('POST',path+'/'+late.messageId+'/cancel',{}, {owner:'member2',idem:'late-cancel-button'});return answer();}});await h.drain(200,{owner:'member2'});overview=await h.ok('GET','/usage/overview',undefined,{owner:'member2'});eq(overview.access.counts.used,1);eq(overview.totals.spent,450);eq((await h.ok('GET',path,undefined,{owner:'member2'})).messages.find(m=>m.id===late.messageId).state,'cancelled');
 // Missing usage holds the last trial round, and refresh/stop cannot restore it as free.
 const missing=await h.ok('POST',path,{text:'Synthetic missing usage',profileVersion:1},{owner:'member2',idem:'missing-usage-round'});h.setDeps({caller:async()=>{calls++;const raw=answer();delete raw.usage;return raw;}});await h.drain(200,{owner:'member2'});overview=await h.ok('GET','/usage/overview',undefined,{owner:'member2'});eq(overview.access.counts.unknown,1);eq(overview.access.remaining,0);ok(overview.totals.unknown>0);await h.ok('POST',path+'/'+missing.messageId+'/cancel',{}, {owner:'member2',idem:'stop-unknown-round'});eq((await h.ok('GET','/usage/overview',undefined,{owner:'member2'})).access.counts.unknown,1,'stopping unknown does not restore it');
 // Expiration does not reopen previously granted rights or hide old data.
 clock+=8*86400000;overview=await h.ok('GET','/usage/overview',undefined,{owner:'member2'});eq(overview.access.allowed,false);ok(overview.access.grant.expiresAt<new Date(clock).toISOString());eq((await h.http('POST',path,{text:'Expired request',profileVersion:1},{owner:'member2',idem:'expired-request'})).status,409);
 console.log(JSON.stringify({checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
