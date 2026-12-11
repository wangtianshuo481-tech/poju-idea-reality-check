// v3 Q05 同一教学多种起点 (tests/01_Verification_Plan.md; spec/02 §5), on the synthetic Excel order lesson: four learners
// granted the same fixed version start from where they are — nothing yet, their own draft that lost a row, a Power
// Query result already made, and only looking on a phone. Same rules, different first steps. The draft is checked
// deterministically and the feedback points at the actual rows of the learner's sheet and of the original (行号) with
// the amounts; the Power Query result, in another layout, passes by the same rule. The phone learner reads the
// recording's text alternative, marks where they got to, reports one step done in their own words, and on the
// computer (another browser, nothing local) the plan opens at the same step, the same version and the same place.
// In-memory database, synthetic clock, no model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
import {lessonGuidance,TABLES,CLIP} from './lesson-fixture.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-15T02:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'author-q5',clock});
const {commit}=await import('../../lib/server/unified/db.ts');
const ctx=owner=>({db:h.db,owner,account:owner,demo:false,lang:'zh',env:{},requestId:'t',now:clock.now});
const code=x=>x.body?.error?.code;const TOOLS=['form','artifact_check'];
const L={blank:'q5-blank',has_work:'q5-draft',advanced:'q5-pq',mobile_preview:'q5-phone'};
try{
 const g=lessonGuidance('1.0.0');
 await commit(ctx('author-q5'),{create:[{kind:'skill_version',id:'v-q5',state:'published',data:{skillId:g.skill_id,version:'1.0.0',guidance:g,contentHash:'hash-q5',publishedAt:new Date(t).toISOString(),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:'',system:false}}]});
 const grants={},plans={},views={};
 for(const [entry,who] of Object.entries(L)){
  grants[who]=(await h.ok('POST','/skill-versions/v-q5/grants',{recipient:who,purpose:'订单表清理练习',allowStart:true,materialIds:['clip','orders'],expiresAt:new Date(t+20*86_400_000).toISOString()},{idem:'q5-gr-'+who})).grant;
  const sv=await h.ok('GET','/shared-skills/'+grants[who].id,undefined,{owner:who});
  eq(sv.lesson.entries.map(x=>[x.kind,x.n]),[['blank',1],['has_work',3],['advanced',3],['mobile_preview',1]],who+' is offered the four starting points with their steps');
  plans[who]=(await h.ok('POST','/shared-skills/'+grants[who].id+'/start',{entry,grantTools:TOOLS},{owner:who,idem:'q5-st-'+who})).plan.id;
  views[who]=await h.ok('GET','/guidance/'+plans[who],undefined,{owner:who});
 }
 const cur=v=>v.steps.find(s=>s.id===v.plan.currentStepId);
 // ——— same rules, different first steps ———
 eq(Object.values(L).map(w=>cur(views[w]).instruction.slice(0,7)),['把原表另存一份','删除确认的重复','删除确认的重复','把原表另存一份'],'first steps: copy, the table, the table, copy');
 const rule=w=>JSON.stringify(views[w].steps.find(s=>s.rule?.type==='table_reconcile').rule);
 eq(new Set(Object.values(L).map(rule)).size,1,'the table rule is the same for all four');
 eq(new Set(Object.values(L).map(w=>views[w].lesson.contentHash)).size,1,'and so is the fixed version (one content hash)');
 const skipped=views[L.has_work].steps.filter(s=>s.skipped);
 eq([skipped.length,skipped.every(s=>s.skipped.auto&&s.state!=='completed')],[2,true],'the draft learner\'s first two steps are recorded as not done, never as passed');

 // ——— 已有稿：the feedback points at the rows ———
 const D=L.has_work,pD=plans[D],vD=cur(views[D]).id;
 const r1=await h.ok('POST',`/guidance/${pD}/attempts`,{stepId:vD,fields:{result_table:TABLES.draftLost}},{owner:D,idem:'q5-at-d-1'});
 eq(r1.result,'needs_revision','a draft that lost a row is sent back');
 let VD=await h.ok('GET','/guidance/'+pD,undefined,{owner:D});
 let fb=VD.steps.find(s=>s.id===vD).attempts.at(-1).feedback.find(f=>f.by==='machine_rule');
 const lost=fb.findings.find(f=>/少了 A-01 \/ Y/.test(f.problem));
 ok(lost&&lost.problem.includes('原表行号 28')&&lost.problem.includes('金额 100')&&lost.problem.includes('把这一行恢复到结果里'),'names the lost record by its sheet row (28) and amount, and says to put it back: '+lost?.problem);
 eq([lost.location,lost.at],['result_table','原表第 3 行（原表行号 28）'],'with its place: the field, and the row in the original');
 ok(fb.findings.some(f=>/删掉的金额是 340，应该等于确认的重复金额 240/.test(f.problem)),'and the amount that does not add up (340 removed, 240 confirmed)');
 eq(VD.steps.find(s=>s.id===vD).tip.kind,'revise','the step\'s next hint is to fix that place');
 const r2=await h.ok('POST',`/guidance/${pD}/attempts`,{stepId:vD,fields:{result_table:TABLES.draftDup}},{owner:D,idem:'q5-at-d-2'});
 VD=await h.ok('GET','/guidance/'+pD,undefined,{owner:D});fb=VD.steps.find(s=>s.id===vD).attempts.at(-1).feedback.find(f=>f.by==='machine_rule');
 const dup=fb.findings.find(f=>/A-01 \/ X 出现了 2 次/.test(f.problem));
 ok(dup&&dup.problem.includes('第 2、3 行，表中行号 27、29'),'a duplicate left in names the pasted lines and the sheet rows 27 and 29: '+dup?.problem);
 eq(dup.at,'第 2、3 行（表中行号 27、29）','its place');
 eq(r2.result,'needs_revision','still sent back');
 eq((await h.ok('POST',`/guidance/${pD}/attempts`,{stepId:vD,fields:{result_table:TABLES.correct}},{owner:D,idem:'q5-at-d-3'})).result,'pass','the corrected table passes');
 VD=await h.ok('GET','/guidance/'+pD,undefined,{owner:D});
 eq(VD.steps.find(s=>s.id===vD).attempts.map(a=>a.n),[1,2,3],'all three versions of the draft are kept');
 eq(new Set(VD.steps.find(s=>s.id===vD).attempts.map(a=>a.rulesVersion)).size,1,'all judged by the same rules version');

 // ——— Power Query already done: another layout passes by the same rule ———
 const Q=L.advanced,pQ=plans[Q],vQ=cur(views[Q]).id;
 eq((await h.ok('POST',`/guidance/${pQ}/attempts`,{stepId:vQ,fields:{result_table:TABLES.powerQuery}},{owner:Q,idem:'q5-at-q-1'})).result,'pass','a Power Query result (tabs, other column and row order, currency signs, CRLF) passes');

 // ——— only looking on a phone, then the computer ———
 const P=L.mobile_preview,pP=plans[P];
 let phone=await h.ok('GET','/guidance/'+pP,undefined,{owner:P});
 eq(phone.lesson.materials.map(m=>[m.id,m.parts.length]),[['clip',4],['orders',5]],'the phone shows the granted materials as text: the recording in four parts, the order table');
 eq(phone.lesson.materials[0].source,'录屏 02:12–02:47（文字替代）','the recording is cited with its time codes');
 ok(!JSON.stringify(phone).includes('AUTHOR-PRIVATE'),'the author\'s private notes are not there');
 eq(phone.lesson.position,null,'no place saved yet');
 eq(code(await h.http('PUT','/guidance/'+pP+'/position',{stepId:phone.plan.currentStepId,materialId:'notes',part:0,device:'phone'},{owner:P})),'NOT_FOUND','a material not granted is not a place');
 eq(code(await h.http('PUT','/guidance/'+pP+'/position',{stepId:phone.plan.currentStepId,materialId:'clip',part:9,device:'phone'},{owner:P})),'VALIDATION_FAILED','nor a part the material does not have');
 await h.ok('PUT','/guidance/'+pP+'/position',{stepId:phone.plan.currentStepId,materialId:'clip',part:null,device:'phone'},{owner:P});
 t+=90_000;
 const saved=(await h.ok('PUT','/guidance/'+pP+'/position',{stepId:phone.plan.currentStepId,materialId:'clip',part:2,device:'phone'},{owner:P})).position;
 eq([saved.materialId,saved.part,saved.device,saved.contentHash],['clip',2,'phone','hash-q5'],'on the phone: read up to part 3 of the recording');
 const planVersion=phone.plan.version;
 eq((await h.ok('GET','/guidance/'+pP,undefined,{owner:P})).plan.version,planVersion,'saving the place does not change the plan itself');
 // one report in their own words (on the phone, nothing to hand in)
 const copyStep=phone.plan.currentStepId;
 eq((await h.ok('POST',`/guidance/${pP}/steps/${copyStep}/self-report`,{note:'在手机上看了 02:12 的示范，已经在电脑里另存了“订单表-工作副本”。'},{owner:P})).completion,'self_report','one step reported done in the learner\'s own words');
 t+=3_600_000;
 // the computer: another browser (nothing local), the same account
 const desk=await h.ok('GET','/guidance/'+pP,undefined,{owner:P});
 const cs=desk.steps.find(s=>s.id===copyStep);
 eq([cs.state,cs.completion.by,cs.selfReport.note.slice(0,9)],['completed','self_report','在手机上看了 02'],'the report is there, marked as the learner\'s own');
 eq(cur(desk).instruction.slice(0,8),'用订单号和商品号','the computer opens at the next step');
 eq([desk.lesson.versionId,desk.lesson.contentHash],[phone.lesson.versionId,'hash-q5'],'the same fixed version and material version');
 eq([desk.lesson.position.materialId,desk.lesson.position.part,desk.lesson.position.device,desk.lesson.position.stepN,desk.lesson.position.sameVersion],['clip',2,'phone',1,true],'and the place last seen on the phone: the recording, part 3, at step 1');
 eq(desk.lesson.materials[0].parts[2],CLIP[2],'that part is the one the phone showed');
 await h.ok('PUT','/guidance/'+pP+'/position',{stepId:cur(desk).id,materialId:'orders',part:1,device:'desktop'},{owner:P});
 eq((await h.ok('GET','/guidance/'+pP,undefined,{owner:P})).lesson.position.device,'desktop','the computer\'s place replaces it (last one wins)');
 eq(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='learn_position'").get(P).n,1,'one place per plan');
 // places are each learner's own
 eq(code(await h.http('PUT','/guidance/'+pP+'/position',{stepId:copyStep,device:'phone'},{owner:L.blank})),'NOT_FOUND','another learner cannot set it');
 eq((await h.ok('GET','/guidance/'+plans[L.blank],undefined,{owner:L.blank})).lesson.position,null,'nor sees it');
 // a step written by the learner has no lesson place
 const own=await h.ok('POST','/guidance/'+pP+'/steps',{instruction:'自己加的一步：把副本发给同事看',why:'想听听同事的意见',doneWhen:'同事回复了'},{owner:P});
 eq(code(await h.http('PUT','/guidance/'+pP+'/position',{stepId:own.stepId,device:'phone'},{owner:P})),'VALIDATION_FAILED','a step of one\'s own has no lesson place');
 // an export carries the place; nothing of the author
 const ex=await h.ok('GET','/account/export',undefined,{owner:P});
 ok(ex.records.some(r=>r.kind==='learn_position'&&r.data.materialId==='orders'),'the account export carries the lesson place');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
