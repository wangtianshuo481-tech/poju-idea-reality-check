// v3 D3 acceptance (2026-11-15), Q06 作者离线 and Q07 撤权 of tests/01_Verification_Plan.md, plus a plan made while its
// answer was lost. One author, two learners granted the same fixed version, one account granted nothing. The author
// grants and then makes no further request (the page is closed); each learner starts from the same fixed version and
// works on; their copies, plans, work, feedback and lesson places are theirs alone, and the author and the other
// accounts read none of it. The author publishing a newer version changes neither copy. Then one learner's grant is
// revoked while an AI review of their work is still queued: the review stops without using the author's rubric, their
// old links, the lesson material and downloads give nothing of the author's any more, their own work stays and can be
// exported — and the other learner carries on, gets their AI review and finishes. Later the second grant runs out.
// A plan created while its answer was lost: the same key again gives the same plan, twins at the same moment give one
// plan, and a write that landed before the server failed to answer is found again. In-memory database, synthetic
// clock and synthetic model, no network. The owner-only deployment lets no other account sign in today (synthetic
// accounts exist only in this test host).
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
import {lessonGuidance,TABLES} from './lesson-fixture.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-15T01:00:00Z');const clock={now:()=>t};
const AUTHOR='author-q',B='learner-qb',C='learner-qc',D='stranger-qd';
const h=await createUnifiedHost({owner:AUTHOR,clock});
const {commit,get}=await import('../../lib/server/unified/db.ts');
const {GRANT_GONE}=await import('../../lib/server/unified/grants.ts');
const ctx=owner=>({db:h.db,owner,account:owner,demo:false,lang:'zh',env:{},requestId:'t',now:clock.now});
const code=x=>x.body?.error?.code;
const as=owner=>({owner});
// every request goes through here, so it is known which account asked what and when
const log=[];const http=h.http;h.http=async(m,p,b,o={})=>{log.push({owner:o.owner??AUTHOR,m,p});return http(m,p,b,o);};
const TOOLS=['form','artifact_check'];
const day=n=>new Date(t+n*86_400_000).toISOString();
const plansOf=owner=>h.sql.prepare("SELECT id FROM u_records WHERE owner=? AND kind='guidance_plan' AND deleted_at IS NULL").all(owner).map(r=>r.id);
const calls=[];
const caller=async body=>{const name=body.text?.format?.name;calls.push(name);
 if(name==='guide_review')return reply({issues:[],levels:[{criterion_id:'traceable',level:2}],state:'completed',basis:'说明写出了原表行号 29，并说明了为什么它是重复。'});
 throw new Error('unexpected model call '+name);};
const budget={version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-15'}]};
try{
 // ——— the author: a fixed version, a private material of their own, two grants; then the page is closed ———
 const g1=lessonGuidance('1.0.0');
 await commit(ctx(AUTHOR),{create:[{kind:'skill_version',id:'v-orders-1',state:'published',data:{skillId:g1.skill_id,version:'1.0.0',guidance:g1,contentHash:'hash-orders-1',publishedAt:day(0),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:'初版',system:false}}]});
 const enc=new TextEncoder().encode('作者自己的原始录屏说明（合成）：不分享。');
 const up=await h.ok('POST','/materials/upload-url',{filename:'作者原始说明.txt',size:enc.length,license:'own_work',product:'teach'});
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),enc);
 const grant=async(who,idem,exp=day(30))=>(await h.ok('POST','/skill-versions/v-orders-1/grants',{recipient:who,purpose:'订单表清理练习',allowStart:true,materialIds:['clip','orders'],expiresAt:exp},{idem})).grant;
 eq(code(await h.http('POST','/skill-versions/v-orders-1/grants',{recipient:B,purpose:'x练习',allowStart:true,materialIds:['notes'],expiresAt:day(30)},{idem:'q-gr-notes'})),'VALIDATION_FAILED','the author\'s private notes cannot be granted');
 const gB=await grant(B,'q-gr-b-0001'),gC=await grant(C,'q-gr-c-0001',day(10));
 const authorDone=log.length;
 for(const who of [B,C]){await h.ok('PUT','/settings/budget',{version:0,config:budget},as(who));}
 h.setDeps({caller});

 // ——— the account granted nothing sees nothing ———
 eq((await h.ok('GET','/shared-skills',undefined,as(D))).shared,[],'D: nothing shared with them');
 for(const gid of [gB.id,gC.id]){
  eq(code(await h.http('GET','/shared-skills/'+gid,undefined,as(D))),'NOT_FOUND','D cannot open a grant by its id');
  eq(code(await h.http('POST','/shared-skills/'+gid+'/start',{},{owner:D,idem:'q-st-d-'+gid.slice(0,6)})),'NOT_FOUND','nor start it');}
 eq(code(await h.http('GET','/skill-versions/v-orders-1/lesson',undefined,as(D))),'NOT_FOUND','nor reach the author\'s version');
 eq(code(await h.http('GET','/materials/'+up.material.id,undefined,as(B))),'NOT_FOUND','a learner cannot read the author\'s own material record');
 eq(code(await h.http('POST','/materials/'+up.material.id+'/download-url',undefined,as(B))),'NOT_FOUND','nor ask for a download of it');
 const link=await h.ok('POST','/materials/'+up.material.id+'/download-url');
 for(const who of [B,D]){const f=await h.http('GET',link.url.replace('/api/v2',''),undefined,as(who));ok(f.status===404&&!new TextDecoder().decode(f.body instanceof Uint8Array?f.body:new Uint8Array()).includes('不分享'),who+': the author\'s own download link opens nothing for another account ('+f.status+')');}

 // ——— both learners start the same fixed version, each in their own space ———
 const pB=(await h.ok('POST','/shared-skills/'+gB.id+'/start',{entry:'blank',grantTools:TOOLS},{owner:B,idem:'q-st-b-0001'})).plan.id;
 const pC=(await h.ok('POST','/shared-skills/'+gC.id+'/start',{entry:'has_work',grantTools:TOOLS},{owner:C,idem:'q-st-c-0001'})).plan.id;
 const cB=await get(ctx(B),'skill_version','sv-'+gB.id),cC=await get(ctx(C),'skill_version','sv-'+gC.id);
 eq([cB.data.contentHash,cC.data.contentHash],['hash-orders-1','hash-orders-1'],'both copies are the same fixed version');
 eq([cB.data.guidance.materials.map(m=>m.id),cC.data.guidance.materials.map(m=>m.id)],[['clip','orders'],['clip','orders']],'each copy carries only the granted materials');
 ok(!JSON.stringify(cB.data).includes('AUTHOR-PRIVATE')&&!JSON.stringify(cC.data).includes('AUTHOR-PRIVATE'),'the author\'s private notes are in neither copy');
 // the author publishes a newer version while the learners work: their fixed copies do not move
 const g2=lessonGuidance('2.0.0',{title:'检查合成 Excel 订单表（第二版）'});g2.steps[2].completion_rule.expected_difference=100;
 await commit(ctx(AUTHOR),{create:[{kind:'skill_version',id:'v-orders-2',state:'published',data:{skillId:g2.skill_id,version:'2.0.0',guidance:g2,contentHash:'hash-orders-2',publishedAt:day(0),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:'第二版',system:false}}]});

 const work=async(owner,plan,stepId,fields,idem)=>h.ok('POST',`/guidance/${plan}/attempts`,{stepId,fields},{owner,idem});
 // B from the start: copy, duplicates, the table (a lost row first, then right), and a place in the lesson on the phone
 await work(B,pB,(await h.ok('GET','/guidance/'+pB,undefined,as(B))).plan.currentStepId,{copy_name:'订单表-工作副本-B'},'q-at-b-1');
 let PB=await h.ok('GET','/guidance/'+pB,undefined,as(B));
 await work(B,pB,PB.plan.currentStepId,{duplicate_keys:'A-01 / X（第 27、29 行）'},'q-at-b-2');
 PB=await h.ok('GET','/guidance/'+pB,undefined,as(B));const vB=PB.plan.currentStepId;
 eq((await work(B,pB,vB,{result_table:TABLES.draftLost},'q-at-b-3')).result,'needs_revision','B: a draft missing a row is sent back');
 eq((await work(B,pB,vB,{result_table:TABLES.correct},'q-at-b-4')).result,'pass','B: the right table passes');
 await h.ok('PUT','/guidance/'+pB+'/position',{stepId:vB,materialId:'clip',part:2,device:'phone'},as(B));
 // C from their own draft: the table straight away
 let PC=await h.ok('GET','/guidance/'+pC,undefined,as(C));const vC=PC.plan.currentStepId;
 eq(PC.steps.find(s=>s.id===vC).rule.type,'table_reconcile','C (已经有一版) starts at the table step');
 eq((await work(C,pC,vC,{result_table:TABLES.correct},'q-at-c-1')).result,'pass','C: the right table passes');
 await h.ok('PUT','/guidance/'+pC+'/position',{stepId:vC,materialId:'orders',part:1,device:'desktop'},as(C));
 eq(log.slice(authorDone).filter(x=>x.owner===AUTHOR).length,0,'the author made no request while the learners worked (the newer version above is written directly, standing in for the author publishing)');

 // ——— isolation ———
 for(const [who,plan,other] of [[B,pB,C],[C,pC,B]]){
  for(const p of [`/guidance/${plan}`]){eq(code(await h.http('GET',p,undefined,as(other))),'NOT_FOUND',`${other} cannot read ${who}'s plan`);
   eq(code(await h.http('GET',p)),'NOT_FOUND',`the author cannot read ${who}'s plan`);eq(code(await h.http('GET',p,undefined,as(D))),'NOT_FOUND',`D cannot read ${who}'s plan`);}
  eq(code(await h.http('PUT',`/guidance/${plan}/position`,{stepId:'x',device:'phone'},as(other))),'NOT_FOUND',`${other} cannot move ${who}'s place`);
  eq(code(await h.http('GET','/skill-versions/sv-'+(who===B?gB.id:gC.id),undefined,as(other))),'NOT_FOUND',`${other} cannot read ${who}'s copy`);}
 eq(plansOf(AUTHOR),[],'the author has no plan from either learner');
 eq([plansOf(B),plansOf(C),plansOf(D)],[[pB],[pC],[]],'each learner has exactly their own plan');
 const owners=h.sql.prepare("SELECT DISTINCT owner FROM u_records WHERE kind IN ('attempt','feedback','learn_position')").all().map(r=>r.owner).sort();
 eq(owners,[B,C].sort(),'work, feedback and lesson places exist only in the two learners\' spaces');
 const lB=(await h.ok('GET','/guidance/'+pB,undefined,as(B))).lesson,lC=(await h.ok('GET','/guidance/'+pC,undefined,as(C))).lesson;
 eq([lB.position.materialId,lB.position.part,lC.position.materialId,lC.position.part],['clip',2,'orders',1],'each learner\'s lesson place is their own');
 eq([lB.contentHash,lC.contentHash],['hash-orders-1','hash-orders-1'],'still the first version after the author published a second');

 // ——— B's explanation goes to AI review; the grant is revoked while it is queued ———
 PB=await h.ok('GET','/guidance/'+pB,undefined,as(B));const eB=PB.plan.currentStepId;
 const ab=await work(B,pB,eB,{explanation:'删掉了原表第 29 行：它和第 27 行的订单号、商品号都一样（A-01 / X），金额 240。'},'q-at-b-5');
 eq(ab.review,'queued','B: the AI review is queued');
 const before=calls.length;
 t+=60_000;eq((await h.ok('POST','/skill-grants/'+gB.id+'/revoke',{reason:'课程调整'})).grant.status,'revoked','the author revokes B\'s grant');
 await h.drain();
 eq(calls.length,before,'no model call was made for B\'s queued review after the revoke');
 PB=await h.ok('GET','/guidance/'+pB,undefined,as(B));
 const atB=PB.steps.find(s=>s.id===eB).attempts.at(-1);
 eq([atB.review.state,atB.review.message],['failed','分享已经撤回或到期：这次 AI 复核没有进行，也没有再用作者的评分标准；你交的作品保留。'],'B: the review stops and says why');
 eq(atB.fields.explanation.startsWith('删掉了原表第 29 行'),true,'B\'s explanation stays');
 eq(PB.steps.filter(s=>s.attempts.length).map(s=>s.attempts.length),[1,1,2,1],'all of B\'s attempts stay (copy, duplicates, two tables, the explanation)');
 ok(PB.steps.filter(s=>s.ref.skillVersionId).every(s=>s.methodStopped?.reason===GRANT_GONE),'B\'s steps from the copy are stopped, with the reason');
 eq([PB.lesson.materials,PB.lesson.stopped,PB.lesson.position.materialId],[null,GRANT_GONE,null],'B: the lesson material is no longer sent, nor the place inside it');
 eq(code(await h.http('PUT','/guidance/'+pB+'/position',{stepId:eB,materialId:'clip',part:0,device:'desktop'},as(B))),'STATE_CONFLICT','B: no place is saved in a stopped share');
 eq(code(await h.http('POST',`/guidance/${pB}/attempts`,{stepId:eB,fields:{explanation:'再交一次'}},{owner:B,idem:'q-at-b-6'})),'STATE_CONFLICT','B: no new work on the stopped steps');
 eq(code(await h.http('POST',`/guidance/${pB}/attempts/${atB.id}/review`,undefined,as(B))),'STATE_CONFLICT','B: nor a new review request');
 // old links on B's devices: what the server answers now
 const sv=await h.http('GET','/shared-skills/'+gB.id,undefined,as(B));
 eq([sv.status,sv.body.data.available,sv.body.data.lesson,sv.body.data.grant.status],[200,false,null,'revoked'],'old #/shared link: nothing of the version');
 eq(sv.headers.get('cache-control'),'no-store','and no answer may be kept by a browser cache');
 eq((await h.ok('GET','/skill-versions/sv-'+gB.id+'/lesson',undefined,as(B))).action,'unavailable','old #/learn link: nothing can start');
 eq((await h.ok('GET','/skill-versions/sv-'+gB.id,undefined,as(B))).guidance,null,'the copy no longer shows the author\'s content');
 eq(code(await h.http('POST','/shared-skills/'+gB.id+'/start',{entry:'blank',grantTools:TOOLS},{owner:B,idem:'q-st-b-0002'})),'STATE_CONFLICT','nothing new starts');
 eq((await h.ok('POST','/shared-skills/'+gB.id+'/start',{entry:'blank',grantTools:TOOLS},{owner:B,idem:'q-st-b-0001'})).plan.id,pB,'the earlier start, asked again with its key, still names the same plan (nothing new is made)');
 eq(plansOf(B),[pB],'and B still has one plan');
 // downloads
 eq(code(await h.http('GET','/skill-versions/sv-'+gB.id+'/export',undefined,as(B))),'FORBIDDEN','B cannot export the copy');
 const ex=await h.ok('GET','/account/export',undefined,as(B));
 const exText=JSON.stringify(ex);
 ok(ex.records.some(r=>r.kind==='attempt'&&r.data.fields?.explanation?.startsWith('删掉了原表第 29 行')),'B\'s own work is in B\'s account export');
 const exCopy=ex.records.find(r=>r.kind==='skill_version');ok(exCopy&&!exCopy.data.guidance&&exCopy.data.sharedCopy,'the export keeps a stub of the copy, without the author\'s content');
 ok(!exText.includes('02:38 只把')&&!exText.includes(AUTHOR),'no lesson material text and no author account in B\'s export');

 // ——— C carries on: AI review, completion, place kept ———
 PC=await h.ok('GET','/guidance/'+pC,undefined,as(C));const eC=PC.plan.currentStepId;
 ok(!PC.steps.some(s=>s.methodStopped),'C\'s steps are not stopped by B\'s revoke');
 eq(PC.lesson.materials.map(m=>m.id),['clip','orders'],'C still reads the lesson material');
 const ac=await work(C,pC,eC,{explanation:'删掉了原表第 29 行：订单号和商品号都和第 27 行相同（A-01 / X），金额 240。'},'q-at-c-2');
 eq(ac.review,'queued','C: the AI review is queued');
 await h.drain();
 eq(calls.length,before+1,'one model call: C\'s review');
 PC=await h.ok('GET','/guidance/'+pC,undefined,as(C));
 eq([PC.steps.find(s=>s.id===eC).state,PC.completion.ok],['completed',true],'C finishes the lesson after B was revoked');
 await h.ok('POST','/guidance/'+pC+'/complete',undefined,as(C));
 // ——— later C's grant runs out: C's finished work stays; B is unchanged ———
 t=Date.parse(gC.expiresAt)+1000;
 const sc=await h.ok('GET','/shared-skills/'+gC.id,undefined,as(C));eq([sc.grant.status,sc.lesson],['expired',null],'C\'s grant has run out: nothing of the version is sent');
 PC=await h.ok('GET','/guidance/'+pC,undefined,as(C));
 eq([PC.plan.state,PC.lesson.materials,PC.steps.filter(s=>s.attempts.length).length],['completed',null,2],'C\'s completed plan and work stay; the material is no longer sent');
 eq((await h.ok('GET','/guidance/'+pB,undefined,as(B))).steps.filter(s=>s.attempts.length).length,4,'B\'s work is unchanged by C\'s expiry');

 // ——— a plan made while its answer was lost ———
 const own=lessonGuidance('1.1.0');
 await commit(ctx(D),{create:[{kind:'skill_version',id:'v-own-d',state:'published',data:{skillId:'own-d',version:'1.1.0',guidance:own,contentHash:'hash-own-d',publishedAt:day(0),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:'',system:false}}]});
 const body={title:'自己的订单表练习',goal:'',skillVersionId:'v-own-d',grantTools:TOOLS,entry:'blank',generate:false};
 const first=await h.ok('POST','/guidance',body,{owner:D,idem:'q-lost-0001'});// the answer never reaches the browser
 const again=await h.ok('POST','/guidance',body,{owner:D,idem:'q-lost-0001'});
 eq(again.plan.id,first.plan.id,'pressing again with the same key returns the plan already made');
 eq(plansOf(D),[first.plan.id],'and the database holds one plan');
 const changed=await h.http('POST','/guidance',{...body,title:'改了标题'},{owner:D,idem:'q-lost-0001'});
 eq(code(changed),'IDEMPOTENCY_CONFLICT','the same key with other content is refused, not made a second time');
 const twins=await Promise.all([1,2,3].map(()=>h.http('POST','/guidance',{...body,title:'同时按了三次'},{owner:D,idem:'q-twin-0001'})));
 eq(new Set(twins.map(x=>x.body.data?.plan?.id)).size,1,'three presses at the same moment: one plan id');
 eq(plansOf(D).length,2,'and one more plan in the database');
 // the write lands, then the server fails before answering: asking again finds it
 const g3=await grant(D,'q-gr-d-0001');
 let failNext=true;const batch=h.db.batch;h.db.batch=async ss=>{const out=await batch(ss);if(failNext&&ss.some(s=>/INSERT INTO u_ops/i.test(s.sql??s.q??''))){failNext=false;throw new Error('connection reset after commit (synthetic)');}return out;};
 const r1=await h.http('POST','/shared-skills/'+g3.id+'/start',{entry:'blank',grantTools:TOOLS},{owner:D,idem:'q-lost-d-01'});h.db.batch=batch;
 eq(failNext,false,'the synthetic failure did happen, right after the plan was written');
 const r2=await h.ok('POST','/shared-skills/'+g3.id+'/start',{entry:'blank',grantTools:TOOLS},{owner:D,idem:'q-lost-d-01'});
 ok(r1.status===200?r1.body.data.plan.id===r2.plan.id:true,'if the first answer came back at all, it named the same plan');
 eq(plansOf(D).filter(id=>id===r2.plan.id).length,1,'the retry returns the plan written before the failure');
 eq(plansOf(D).length,3,'and no second plan was made');
 console.log(JSON.stringify({passed:true,checks,modelCalls:calls.length,realProviderCalls:0,networkRequests:0,firstAnswerAfterFailure:r1.status}));
}finally{h.cleanup();}
