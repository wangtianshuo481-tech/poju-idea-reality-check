// v3 D5 联动 (2026-11-14): a route becomes a plan through the two-phase handoff (B07); what a finished step finds goes
// back to the exploration as a receipt (B08) that the person adopts there; the plan then says its exploration has a
// newer decision package. Nothing in the exploration changes until the receipt is adopted; the earlier package stays.
// In-memory database, synthetic clock, seeded synthetic exploration records, no model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-14T06:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'d5-a',clock});
const {commit}=await import('../../lib/server/unified/db.ts');
const ctx=()=>({db:h.db,owner:'d5-a',account:'d5-a',demo:false,lang:'zh',env:{},requestId:'t',now:clock.now});
const put=async(kind,id,data,state='',extra={})=>{await commit(ctx(),{create:[{kind,id,data,state,...extra}]});return id;};
const code=x=>x.body?.error?.code;
const stamp=new Date(t).toISOString();
try{
 // ——— a delivered exploration with one route resting on two claims ———
 await put('case','case-x',{title:'试点之后',goal:'',status:'active',createdFrom:null},'active');
 await put('exploration_run','run-1',{caseId:'case-x',snapshotId:'',question:'帮朋友公司做自动化还是找科研岗',title:'试点之后怎么走',statement:'',constraints:[],avoid:[],state:'completed',stage:'deliver',packageId:'pkg-1',budget:{currency:'USD'},notes:[],gaps:[]},'completed',{caseId:'case-x'});
 const claim=(id,text,status)=>put('claim',id,{text,conditions:'',status,evidenceIds:[],runId:'run-1',branchId:'b1',query:'',search:'done',verify:'done',conflict:false,independent:status==='supported'?1:0,note:null},status,{parentId:'run-1',caseId:'case-x'});
 await claim('c-budget','朋友公司愿意为试点付费','unverified');
 await claim('c-access','可以拿到脱敏的业务数据','unverified');
 await claim('c-hours','你的工作日晚上都空着','contradicted');
 const cand={runId:'run-1',branchIds:['b1'],title:'先给朋友公司做两周自动化试点',summary:'用两周试点验证付费意愿',whyFits:'已经有关系',premises:['对方愿意付费'],needs:{cost:{min:null,max:null,currency:'USD'},weeklyHours:{min:null,max:null},earliestDone:null,incomeDuring:{min:null,max:null,currency:'USD',per:'month'},requires:[],tags:[],reversibility:'easy',months:{min:null,max:null}},
  dependencies:[],risks:[],counterexamples:[],unknowns:[],failureConditions:['两周没有回应'],firstValidation:{action:'和对方确认试点预算和验收人',artifact:'一页确认记录',doneWhen:'对方书面确认预算和验收人',cost:'几乎为零'},fallback:'先做科研岗申请',
  evidenceIds:[],constraint:'pass',checks:[],evidenceCoverage:0,recommended:true,dropped:null,claimIds:['c-budget','c-access'],mergedInto:null,
  // 2026-11-16: the route's own conditions, which a finished step can answer (属实 / 不属实)
  conditions:[{id:'k1',text:'你每周能拿出 10 小时做试点',polarity:'need',basis:null,notes:[]},{id:'k2',text:'对方担心数据外泄，不肯给数据',polarity:'obstacle',basis:null,notes:[]},{id:'k3',text:'工作日晚上能投入试点',polarity:'need',basis:{kind:'claim',id:'c-hours'},notes:[]}]};
 await put('candidate_plan','cand-1',cand,'',{parentId:'run-1',caseId:'case-x'});
 await put('decision_package','pkg-1',{runId:'run-1',caseId:'case-x',version:1,frozenAt:stamp,question:'帮朋友公司做自动化还是找科研岗',snapshotHash:'s',candidates:['cand-1'],dropped:[],unknowns:['未核对的主张：朋友公司愿意为试点付费'],sources:[],firstAction:null,counts:{},gaps:[],diffFrom:null,alsoConsidered:[],gatherActions:[],contentHash:'h0',note:null,frozen:{candidates:[{id:'cand-1',title:cand.title,evidenceCoverage:0}]},demo:false},'frozen',{parentId:'run-1',caseId:'case-x'});
 // ——— the route becomes a plan (two-phase handoff) ———
 const pv=await h.ok('POST','/guidance/from-candidate/preview',{candidateId:'cand-1'});
 const pc=await h.ok('POST','/guidance/from-candidate/commit',{candidateId:'cand-1',scopeHash:pv.preview.scopeHash,include:{generate:false}},{idem:'d5-hand-0001'});
 const planId=pc.plan.id;
 let fb=await h.ok('GET','/guidance/'+planId+'/flowback');
 eq([fb.available,fb.runId,fb.claims.map(x=>x.id),fb.newerPackage,fb.canSend],[true,'run-1',['c-budget','c-access'],null,true],'the plan knows its exploration, route claims and that its package is current');
 const P=await h.ok('GET','/guidance/'+planId);const v1=P.steps[0];
 eq(code(await h.http('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{links:[{claimId:'c-budget',effect:'supports'}]},{idem:'d5-send-0000'})),'STATE_CONFLICT','an unfinished step has nothing to send');
 // ——— the validation step is done ———
 await h.ok('POST',`/guidance/${planId}/attempts`,{stepId:v1.id,fields:{我做了什么:'和对方负责人通了电话并发了确认邮件',发现了什么:'对方书面确认试点预算 30 万日元，验收人是运营主管',对路线的影响:'付费意愿成立，数据权限还没谈'}});
 eq((await h.ok('GET','/guidance/'+planId)).steps[0].state,'completed','the step is done');
 eq(code(await h.http('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{links:[{claimId:'not-this-route',effect:'supports'}]},{idem:'d5-send-0001'})),'VALIDATION_FAILED','only this route\'s claims can be linked');
 eq(code(await h.http('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{links:[{claimId:'c-budget',effect:'supports'}]})),'VALIDATION_FAILED','sending needs an idempotency key');
 const sent=await h.ok('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{kind:'written_reply',links:[{claimId:'c-budget',effect:'supports'}]},{idem:'d5-send-0002'});
 eq((await h.ok('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{kind:'written_reply',links:[{claimId:'c-budget',effect:'supports'}]},{idem:'d5-send-0002'})).receipt.id,sent.receipt.id,'same key → the same receipt');
 ok(sent.receipt.summary.includes('30 万日元')&&sent.receipt.fromPlan.planId===planId,'the receipt carries what was handed in and which plan step sent it');
 eq(sent.effect.claims.map(x=>[x.id,x.before,x.after]),[['c-budget','unverified','supported']],'its effect is shown first');
 // nothing in the exploration has changed yet
 let rep=await h.ok('GET','/explorations/run-1/report');
 eq([rep.package.id,rep.claims.find(x=>x.id==='c-budget').status],['pkg-1','unverified'],'the exploration is unchanged until the person adopts it');
 fb=await h.ok('GET','/guidance/'+planId+'/flowback');eq(fb.sent.map(x=>[x.id,x.status]),[[sent.receipt.id,'recorded']],'the plan lists what it sent');
 // ——— adopted in the exploration ———
 const ap=await h.ok('POST','/explorations/run-1/receipts/'+sent.receipt.id+'/apply',{scopeHash:sent.scopeHash},{idem:'d5-apply-0001'});
 rep=await h.ok('GET','/explorations/run-1/report');
 eq([rep.package.id,rep.package.receiptRevision,rep.claims.find(x=>x.id==='c-budget').status],[ap.packageId,1,'supported'],'adopting makes a new package; the claim is supported');
 ok(!rep.package.unknowns.includes('未核对的主张：朋友公司愿意为试点付费'),'and no longer open');
 eq((await h.ok('GET','/explorations/run-1/packages/pkg-1')).package.receipt,undefined,'the earlier package stays as it was');
 fb=await h.ok('GET','/guidance/'+planId+'/flowback');
 eq([fb.newerPackage?.id,fb.newerPackage?.receiptRevision,fb.sent[0].status],[ap.packageId,1,'applied'],'the plan says its exploration has a newer judgment, and that its receipt was adopted');
 // ——— 2026-11-16: the same plan answers the route's own conditions from what a finished step found ———
 {eq(fb.conditions.map(k=>[k.id,k.status,k.answer]),[['k1','to_check',null],['k2','to_check',null],['k3','blocked',null]],'the plan lists the route conditions as they stand (k3 卡住 from its refuted claim)');
  eq(code(await h.http('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{conditionAnswers:[{conditionId:'k9',holds:true}]},{idem:'d5-cond-0001'})),'VALIDATION_FAILED','only the conditions of this route can be answered');
  eq(code(await h.http('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{conditionAnswers:[{conditionId:'k1',holds:true},{conditionId:'k1',holds:false}]},{idem:'d5-cond-0002'})),'VALIDATION_FAILED','each once');
  const c1=await h.ok('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{conditionAnswers:[{conditionId:'k1',holds:true},{conditionId:'k2',holds:true}]},{idem:'d5-cond-0003'});
  eq(c1.effect.conditions.map(k=>[k.id,k.polarity,k.before,k.after]),[['k1','need','to_check','met'],['k2','obstacle','to_check','met']],'answered 已满足 for a need and for an obstacle alike: both 已满足 (the answer says the status for the route)');
  eq(c1.effect.routes.map(x=>x.id),['cand-1'],'only this route');
  await h.ok('POST','/explorations/run-1/receipts/'+c1.receipt.id+'/apply',{scopeHash:c1.scopeHash},{idem:'d5-cond-apply'});
  rep=await h.ok('GET','/explorations/run-1/report');const ks=rep.candidates.find(x=>x.id==='cand-1').conditionsLive;
  eq(ks.filter(k=>k.id==='k1'||k.id==='k2').map(k=>[k.id,k.status]),[['k1','met'],['k2','met']],'the report shows both from the answer');
  fb=await h.ok('GET','/guidance/'+planId+'/flowback');eq(fb.conditions.filter(k=>k.id!=='k3').map(k=>[k.id,k.status,k.answer?.holds]),[['k1','met',true],['k2','met',true]],'and so does the plan');
  // review 2026-11-16: k3 is already 卡住 from its refuted claim; the person answers 不属实 — same status, but the route now
  // rests on the person's own answer: it leaves the recommendation in the live report and in the package alike
  ok(rep.candidates.find(x=>x.id==='cand-1').recommended&&rep.package.candidates.includes('cand-1'),'(before: still recommended)');
  const c3=await h.ok('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{conditionAnswers:[{conditionId:'k3',holds:false}]},{idem:'d5-cond-0004'});
  eq(c3.effect.conditions.map(k=>[k.id,k.before,k.after]),[['k3','blocked','blocked']],'the answer counts even though the status stays 卡住');eq(c3.effect.routes.map(x=>x.id),['cand-1'],'and the route is touched');
  await h.ok('POST','/explorations/run-1/receipts/'+c3.receipt.id+'/apply',{scopeHash:c3.scopeHash},{idem:'d5-cond-apply-3'});
  rep=await h.ok('GET','/explorations/run-1/report');const live=rep.candidates.find(x=>x.id==='cand-1'),fz=rep.package.frozen.candidates.find(x=>x.id==='cand-1');
  eq([live.recommended,live.blockedByCondition,fz.recommended,fz.blockedByCondition],[false,true,false,true],'live report and frozen package agree: no longer recommended');
  eq([rep.package.candidates,rep.package.alsoConsidered.includes('cand-1'),rep.package.deliveredCandidates],[[],true,['cand-1']],'the recommended list of the package follows; the route stays listed as considered');
  // and when a later answer says it holds after all, the route returns to the recommendation
  const c4=await h.ok('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{conditionAnswers:[{conditionId:'k3',holds:true}]},{idem:'d5-cond-0005'});
  await h.ok('POST','/explorations/run-1/receipts/'+c4.receipt.id+'/apply',{scopeHash:c4.scopeHash},{idem:'d5-cond-apply-4'});
  rep=await h.ok('GET','/explorations/run-1/report');
  eq([rep.candidates.find(x=>x.id==='cand-1').recommended,rep.package.candidates],[true,['cand-1']],'it comes back to the list');
  // walk 2026-11-16: its first action is the step this plan already finished: the next step is not that one again
  eq(rep.package.firstAction,'这一步已经做完：回到行动计划「先给朋友公司做两周自动化试点」定下一步。','with no step left in the plan, the next step is to set one there');
  await h.ok('POST',`/guidance/${planId}/steps`,{instruction:'和运营主管约定数据交接方式',doneWhen:'写下交接方式和日期',fields:['交接方式']});
  const c5=await h.ok('POST',`/guidance/${planId}/steps/${v1.id}/to-receipt`,{conditionAnswers:[{conditionId:'k1',holds:true,lasting:true}],receivedAt:'2026-11-01'},{idem:'d5-cond-0006'});
  eq(c5.receipt.receivedAt,'2026-11-01','the day sent by the page is the day recorded (walk 2026-11-16: not the server day)');
  await h.ok('POST','/explorations/run-1/receipts/'+c5.receipt.id+'/apply',{scopeHash:c5.scopeHash},{idem:'d5-cond-apply-5'});
  eq((await h.ok('GET','/explorations/run-1/report')).package.firstAction,'在行动计划里接着做：和运营主管约定数据交接方式','with one, the next step is the next unfinished step of the plan');
  // (review) a later receipt recorded in the exploration itself keeps it so: the plan's completed step is not offered again
  const c6=await h.ok('POST','/explorations/run-1/receipts',{kind:'other',summary:'（测试资料）直接在探索里记的一条。',receivedAt:'2026-11-01',conditionAnswers:[{routeId:'cand-1',conditionId:'k2',holds:true}]},{idem:'d5-direct-0001'});
  await h.ok('POST','/explorations/run-1/receipts/'+c6.receipt.id+'/apply',{scopeHash:c6.scopeHash},{idem:'d5-direct-apply'});
  eq((await h.ok('GET','/explorations/run-1/report')).package.firstAction,'在行动计划里接着做：和运营主管约定数据交接方式','a receipt not from the plan still does not bring back the completed step');}
 // ——— a plan not from a route, and another account ———
 const own=(await h.ok('POST','/guidance',{title:'自己的计划',generate:false},{idem:'d5-own-0001'})).plan.id;
 eq((await h.ok('GET','/guidance/'+own+'/flowback')).available,false,'a plan not made from a route has nothing to send back');
 eq(code(await h.http('GET','/guidance/'+planId+'/flowback',undefined,{owner:'d5-b'})),'NOT_FOUND','another account sees nothing');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
