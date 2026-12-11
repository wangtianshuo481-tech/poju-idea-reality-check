// Personal results that answer route conditions (2026-11-16, next version; 用户：「让用户把有依据的行动结果用于回答
// 具体条件……条件目前能不能满足和长期能不能持续，按各自的证据判定……共享条件影响几条路线就更新几条」). In-memory database,
// synthetic clock, seeded synthetic exploration records; no model, no network.
//  A weekly hours actually available (two weeks, own record) against every route's own minimum: the route needing 10 a
//    week gets "按目前记录不满足" with the alternatives and leaves the recommendation; the others are met for now; whether
//    it lasts stays to check (and is listed among the open points); a merged route is not counted
//  B a system inference settles nothing
//  C "from now on too" settles the long term as well; "for this period" does not
//  D the same request again records one receipt; a receipt previewed before another was adopted is refused as stale and
//    can be looked at again; a period that is backwards or in the future is refused
//  E the earlier package still opens and downloads with its own recommendation
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-16T06:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'rcond-key-a',clock});
const {commit}=await import('../../lib/server/unified/db.ts');
const ctx=()=>({db:h.db,owner:'rcond-key-a',account:'rcond-key-a',demo:false,lang:'zh',env:{},requestId:'t',now:clock.now});
const put=async(kind,id,data,state='',extra={})=>{await commit(ctx(),{create:[{kind,id,data,state,...extra}]});return id;};
const code=x=>x.body?.error?.code;
const stamp=new Date(t).toISOString();
// ——— a delivered exploration: three current routes and one merged into another ———
await put('case','case-r',{title:'毕业后怎么走',goal:'',status:'active',createdFrom:null},'active');
await put('exploration_run','run-r',{caseId:'case-r',snapshotId:'',question:'研究申请、求职还是两条并行',title:'去向',statement:'',constraints:[],avoid:[],state:'completed',stage:'deliver',packageId:'pkg-r1',budget:{currency:'USD'},notes:[],gaps:[]},'completed',{caseId:'case-r'});
const claim=(id,text,status)=>put('claim',id,{text,conditions:'',status,evidenceIds:[],runId:'run-r',branchId:'b-'+id,query:'',search:'done',verify:'done',conflict:false,independent:0,note:null},status,{parentId:'run-r',caseId:'case-r'});
await claim('c1','导师愿意聊研究方向','unverified');await claim('c2','有在招的数据分析岗位','unverified');
const route=(id,title,min,extra={})=>put('candidate_plan',id,{runId:'run-r',branchIds:['b1'],branchId:'b1',title,summary:title,whyFits:'',premises:[],needs:{cost:{min:null,max:null,currency:'USD'},weeklyHours:{min,max:min+5},earliestDone:null,incomeDuring:{min:null,max:null,currency:'USD',per:'month'},requires:[],tags:[],reversibility:'easy',months:{min:null,max:null}},
 dependencies:[],risks:[],counterexamples:[],unknowns:[],failureConditions:[],firstValidation:{action:'第一步：'+title,artifact:'',doneWhen:'',cost:''},fallback:'',evidenceIds:[],constraint:'pass',checks:[],evidenceCoverage:0,recommended:true,dropped:null,claimIds:['c1'],mergedInto:null,
 conditions:[{id:'k1',text:'你能同时维护两条线',polarity:'need',basis:null,notes:[]},{id:'k2',text:'导师那边有回应',polarity:'need',basis:null,notes:[]}],...extra},'',{parentId:'run-r',caseId:'case-r'});
await route('r-par','研究申请和求职并行',10);await route('r-res','只做研究申请',4);await route('r-job','只做求职',6);
await route('r-old','全职创业',20,{mergedInto:'r-par',dropped:{reason:'合并'},recommended:false});
const fz=(id,title)=>({id,title,recommended:true,conditions:[],depHash:'h-'+id});
await put('decision_package','pkg-r1',{runId:'run-r',caseId:'case-r',version:1,frozenAt:stamp,question:'研究申请、求职还是两条并行',snapshotHash:'s',candidates:['r-par','r-res','r-job'],dropped:[],unknowns:[],sources:[],firstAction:'第一步：研究申请和求职并行',counts:{},gaps:[],diffFrom:null,
 alsoConsidered:[],gatherActions:[{text:'先问导师有没有空位',from:'S02'}],contentHash:'x',note:null,frozen:{candidates:[fz('r-par','研究申请和求职并行'),fz('r-res','只做研究申请'),fz('r-job','只做求职')]},demo:false},'frozen',{parentId:'run-r',caseId:'case-r'});
const report=()=>h.ok('GET','/explorations/run-r/report');const R=(rep,id)=>rep.candidates.find(x=>x.id===id);const K=(rep,id,kid)=>R(rep,id).conditionsLive.find(k=>k.id===kid);
const rec=(body,idem)=>h.ok('POST','/explorations/run-r/receipts',{kind:'other',receivedAt:'2026-11-15',...body},{idem});
const adopt=(r,idem)=>h.ok('POST','/explorations/run-r/receipts/'+r.receipt.id+'/apply',{scopeHash:r.scopeHash},{idem});

// ——— A weekly hours against every route ———
let rep=await report();
eq(['r-par','r-res','r-job'].map(id=>K(rep,id,'time-hours').status),['to_check','to_check','to_check'],'before any record, each route\'s time is to check');
ok(!rep.candidates.find(x=>x.id==='r-old')?.conditionsLive?.some(k=>k.id==='time-hours'&&k.status!=='to_check'),'(the merged route is shown, not counted)');
const A=await rec({summary:'（测试资料）这两周实际排了时间：每周只能投入 6 小时。',period:{from:'2026-11-02',to:'2026-11-15'},basis:'self_record',weeklyHours:6},'rcond-key-a1');
eq(A.effect.conditions.map(k=>[k.routeId,k.id,k.before,k.after,!!k.shared]).sort(),[['r-job','time-hours','to_check','met',true],['r-par','time-hours','to_check','blocked',true],['r-res','time-hours','to_check','met',true]],'one record moves every route it bears on; the merged route is not among them');
eq(A.effect.routes.map(x=>x.id).sort(),['r-job','r-par','r-res'],'three routes change');
ok(A.remaining.some(u=>u.includes('长期待核')&&u.includes('只做研究申请')),'whether it lasts is listed as open');
const base=await report();
await adopt(A,'rcond-key-a1-apply');rep=await report();
const par=R(rep,'r-par'),tk=K(rep,'r-par','time-hours');
eq([tk.status,par.recommended,par.blockedByCondition],['blocked',false,true],'the route needing 10 a week: not met on the current record, not recommended');
ok(tk.notes.some(n=>n.includes('可以延后到每周能有 10 小时再开始')&&n.includes('先只做其中一条线')),'with the alternatives: put it off, or do one line');
ok(tk.notes.some(n=>n.includes('2026-11-02 至 2026-11-15')&&n.includes('本人记录')),'and the record it rests on: period and basis');
eq([K(rep,'r-res','time-hours').status,K(rep,'r-res','time-hours').lasting,K(rep,'r-job','time-hours').status],['met','to_check','met'],'the others are met for now; the long term stays to check');
eq([rep.package.candidates,rep.package.firstAction],[['r-res','r-job'],'第一步：只做研究申请'],'the package recommends the routes left, and the next step follows');
ok(rep.package.receipt.line.includes('3 个路线条件'),'what was adopted says how many conditions changed');
// the old package is kept and still downloads with its own recommendation
const oldDl=await h.http('GET','/explorations/run-r/packages/pkg-r1/download');const oldPkg=oldDl.body instanceof Uint8Array?JSON.parse(new TextDecoder().decode(oldDl.body)):oldDl.body;
eq([oldDl.status,oldPkg.candidates,oldPkg.firstAction],[200,['r-par','r-res','r-job'],'第一步：研究申请和求职并行'],'the earlier package still downloads as it was');

// ——— B a system inference settles nothing ———
const B=await rec({summary:'（测试资料）系统按日历推断：两条线大概都能维持。',basis:'inferred',conditionAnswers:[{routeId:'r-res',conditionId:'k1',holds:true}]},'rcond-key-b1');
eq(B.effect.conditions.map(k=>[k.id,k.before,k.after,k.basis]),[['k1','to_check','to_check','inferred']],'listed, but it stays to check');
await adopt(B,'rcond-key-b1-apply');rep=await report();const kb=K(rep,'r-res','k1');
eq([kb.status,kb.lasting],['to_check',null],'after adopting it is still to check');ok(kb.notes.some(n=>n.includes('系统推断不算依据')),'and says why');

// ——— C "from now on too" vs "for this period" ———
const C=await rec({summary:'（测试资料）导师书面回复：下周开始每两周和我聊一次。',period:{from:'2026-11-10',to:'2026-11-15'},basis:'verifiable',conditionAnswers:[{routeId:'r-res',conditionId:'k2',holds:true,lasting:true},{routeId:'r-job',conditionId:'k2',holds:true}]},'rcond-key-c1');
await adopt(C,'rcond-key-c1-apply');rep=await report();
eq([K(rep,'r-res','k2').status,K(rep,'r-res','k2').lasting],['met','met'],'"from now on too": met, and the long term too');
eq([K(rep,'r-job','k2').status,K(rep,'r-job','k2').lasting],['met','to_check'],'"for this period": met now, the long term still to check');
ok(K(rep,'r-res','k2').notes.some(n=>n.includes('可核对的结果')),'the basis is named');

// ——— D one receipt per request; a stale preview; the period ———
const D1=await rec({summary:'（测试资料）重试同一条。',conditionAnswers:[{routeId:'r-job',conditionId:'k1',holds:true}]},'rcond-key-d1');
const D1b=await rec({summary:'（测试资料）重试同一条。',conditionAnswers:[{routeId:'r-job',conditionId:'k1',holds:true}]},'rcond-key-d1');
eq(D1b.receipt.id,D1.receipt.id,'the same request again: one receipt');
const D2=await rec({summary:'（测试资料）另一个会话：其实不能同时维护。',conditionAnswers:[{routeId:'r-job',conditionId:'k1',holds:false}]},'rcond-key-d2');
await adopt(D2,'rcond-key-d2-apply');
eq(code(await h.http('POST','/explorations/run-r/receipts/'+D1.receipt.id+'/apply',{scopeHash:D1.scopeHash},{idem:'rcond-key-d1-apply'})),'VERSION_CONFLICT','the condition changed since it was previewed: refused, look again');
const D1again=await h.ok('GET','/explorations/run-r/receipts/'+D1.receipt.id+'/preview');
eq(D1again.effect.conditions.map(k=>[k.before,k.after]),[['blocked','met']],'looked at again, against what is there now');
await h.ok('POST','/explorations/run-r/receipts/'+D1.receipt.id+'/apply',{scopeHash:D1again.scopeHash},{idem:'rcond-key-d1-apply-2'});checks++;
eq(code(await h.http('POST','/explorations/run-r/receipts',{kind:'other',summary:'（测试资料）期间反了',receivedAt:'2026-11-15',period:{from:'2026-11-15',to:'2026-11-01'},weeklyHours:5},{idem:'rcond-key-bad-1'})),'VALIDATION_FAILED','a backwards period is refused');
eq(code(await h.http('POST','/explorations/run-r/receipts',{kind:'other',summary:'（测试资料）期间在将来',receivedAt:'2026-11-15',period:{from:'2026-11-15',to:'2026-12-30'},weeklyHours:5},{idem:'rcond-key-bad-2'})),'VALIDATION_FAILED','a period ending in the future is refused');

// ——— E every package is kept; untouched routes keep their entries ———
rep=await report();
ok(rep.packages.length>=5,'one package per adopted receipt, all kept');
const pk=rep.packages.map(p=>p.id);const first=await h.ok('GET','/explorations/run-r/packages/'+pk[0]);ok(first.package.candidates.length===3,'the first still opens with its own three routes');

// ——— F (review 2026-11-16) what stays in force: an inference or an older period does not replace a counted record;
//     the 长期待核 points follow the records in force ———
const F1=await rec({summary:'（测试资料）本人记录：这两周两条线根本顾不过来。',period:{from:'2026-11-02',to:'2026-11-15'},basis:'self_record',conditionAnswers:[{routeId:'r-res',conditionId:'k1',holds:false}]},'rcond-key-f1');
await adopt(F1,'rcond-key-f1-apply');rep=await report();
eq([K(rep,'r-res','k1').status,rep.package.candidates.includes('r-res')],['blocked',false],'the person\'s own 不属实: blocked, out of the recommendation');
const F2=await rec({summary:'（测试资料）系统按日历推断：两条线其实能顾过来。',basis:'inferred',conditionAnswers:[{routeId:'r-res',conditionId:'k1',holds:true}]},'rcond-key-f2');
eq([F2.effect.conditions.length,F2.effect.routes.length],[0,0],'an inference next to the person\'s own answer changes nothing');
ok(F2.effect.kept.some(n=>n.includes('系统推断')&&n.includes('仍按 卡住')&&n.includes('2026-11-02 至 2026-11-15')),'and says which record stays in force');
await adopt(F2,'rcond-key-f2-apply');rep=await report();
eq([K(rep,'r-res','k1').status,K(rep,'r-res','k1').answer?.basis??R(rep,'r-res').conditionAnswers?.k1?.basis,rep.package.candidates.includes('r-res')],['blocked','self_record',false],'after adopting: still blocked on the person\'s own answer, still out');
const F3=await rec({summary:'（测试资料）系统推断：以后每周大概有 40 小时。',basis:'inferred',weeklyHours:40},'rcond-key-f3');
eq(F3.effect.conditions.length,0,'inferred hours next to recorded ones move no route');ok(F3.effect.kept.some(n=>n.includes('每周 40 小时')&&n.includes('仍按 每周 6 小时')),'the recorded 6 hours stay, said so');
await adopt(F3,'rcond-key-f3-apply');rep=await report();
eq([K(rep,'r-par','time-hours').status,R(rep,'r-par').recommended],['blocked',false],'the route needing 10 stays blocked on the recorded 6 hours');
const F4=await rec({summary:'（测试资料）翻出十月的记录：那时每周有 12 小时。',period:{from:'2026-10-01',to:'2026-10-14'},basis:'self_record',weeklyHours:12},'rcond-key-f4');
eq(F4.effect.conditions.length,0,'an older period does not replace the newer record');ok(F4.effect.kept.some(n=>n.includes('期间早于')&&n.includes('仍按 每周 6 小时')),'said so, naming the record in force');
await adopt(F4,'rcond-key-f4-apply');rep=await report();eq(K(rep,'r-par','time-hours').status,'blocked','the newer record stands');
ok(rep.package.unknowns.includes('长期待核：「只做求职」导师那边有回应'),'(before) the period answer leaves whether it lasts open');
ok(rep.package.unknowns.includes('长期待核：「只做求职」以后每周能否持续有 6 小时'),'(before) and whether the hours last');
const F5=await rec({summary:'（测试资料）导师书面确认：以后固定每两周聊一次。',period:{from:'2026-11-10',to:'2026-11-15'},basis:'verifiable',conditionAnswers:[{routeId:'r-job',conditionId:'k2',holds:true,lasting:true}]},'rcond-key-f5');
ok(!F5.remaining.includes('长期待核：「只做求职」导师那边有回应'),'answered "from now on too": the open point leaves (preview)');
await adopt(F5,'rcond-key-f5-apply');rep=await report();ok(!rep.package.unknowns.includes('长期待核：「只做求职」导师那边有回应'),'and leaves the package');
const F6=await rec({summary:'（测试资料）最近两周每周只有 5 小时。',period:{from:'2026-11-03',to:'2026-11-16'},basis:'self_record',weeklyHours:5},'rcond-key-f6');
await adopt(F6,'rcond-key-f6-apply');rep=await report();
eq([K(rep,'r-job','time-hours').status,rep.package.candidates.includes('r-job')],['blocked',false],'5 hours a week: the route needing 6 leaves');
ok(!rep.package.unknowns.some(u=>u.startsWith('长期待核：「只做求职」以后每周')),'its 长期待核 hours point leaves with it');
eq(rep.package.firstAction,'先问导师有没有空位','with no route left, the next step is the package\'s own evidence step');
// ——— G (review 2026-11-16) what an answer means is kept with it: an answer stored before (no "means") is read as the text
//     being true, through the condition's polarity; one recorded now says 已满足 / 卡住 for the route ———
await route('r-obs','先做对方数据的试点',4,{conditions:[{id:'k1',text:'对方不肯提供数据',polarity:'obstacle',basis:null,notes:[]}],
 conditionAnswers:{k1:{holds:true,receiptId:'old-receipt',receivedAt:'2026-11-10',basis:'self_record'}}});
rep=await report();eq([K(rep,'r-obs','k1').status,R(rep,'r-obs').blockedByCondition],['blocked',true],'an older 属实 to an obstacle still reads 卡住');
ok(K(rep,'r-obs','k1').notes.some(n=>n.includes('卡住（')),'and its note says 卡住');
const G1=await rec({summary:'（测试资料）对方同意给脱敏数据了。',period:{from:'2026-11-12',to:'2026-11-16'},basis:'verifiable',conditionAnswers:[{routeId:'r-obs',conditionId:'k1',holds:true}]},'rcond-key-g1');
eq(G1.effect.conditions.map(k=>[k.id,k.before,k.after]),[['k1','blocked','met']],'answered 已满足 now: met, whichever way the condition is written');
eq(G1.receipt.answerMeaning,'status','the receipt keeps what its answers mean');
console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
