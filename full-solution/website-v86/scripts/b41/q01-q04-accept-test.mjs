// v3 Q01–Q04 acceptance for 破局探索 (2026-11-15), on the owner's own case sentence, in the isolated test host:
// in-memory database, synthetic clock, synthetic model / search / pages (./poju-case.mjs); no network, no real model.
//  Q01 one sentence, no attachments, no dates, no answers → a full first round whose report opens with the check to do
//      first (how, and which result changes which route) and, per route, what is met, blocked, to check, the trade-off
//      and the first step; a "met" without a basis does not stand.
//  Q02 one institution's page and two reprints of it are one source group; a 2019 rule (out of date) and another
//      country's current rule (wrong region) are not counted, each with its reason, and do not refute the claim.
//  Q03 a synthetic written receipt names who accepts the automation trial: only that route moves (its condition and
//      its fingerprint); every other route keeps its fingerprint; the earlier package stays readable as it was.
//  Q04 the handoff preview lists the person's statements one by one; one is left out; the matter is changed from
//      "another device"; confirming the old preview is refused with nothing created, no job and no model call; the new
//      preview confirms, and the left-out statement appears nowhere in the plan.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
import {SENTENCE,makeCaller,search,fetchPage} from './poju-case.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-15T03:00:00Z');const clock={now:()=>t};
const steps=[];const caller=makeCaller(steps);
const h=await createUnifiedHost({owner:'q01-a',clock,deps:{caller,search,fetch:fetchPage}});
const n=q=>Number(h.sql.prepare(q).get().n);
const settle=async(max=800)=>{for(let i=0;i<max;i++){const x=await h.tick({maxSlices:1});if(!x.length){if(!n("SELECT COUNT(*) n FROM u_jobs WHERE state IN ('queued','running')"))break;t+=15_000;}}};
const PRICE={model:'synthetic-test-model',currency:'USD',inputPerMillion:1_000_000,cachedInputPerMillion:null,outputPerMillion:2_000_000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-15'};
const {claimStatus}=await import('../../lib/unified/explore-logic.ts');
const {scopeMismatch,quoteLink,guardConditions,conditionStatus,guardVerifyFirst}=await import('../../lib/unified/route-view.ts');
try{
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[PRICE]}});

 // ——— Q01: one sentence, nothing else ———
 const cs=await h.ok('POST','/cases',{title:SENTENCE.slice(0,60),goal:''},{idem:'q01-case-1'});
 const start=await h.ok('POST','/explorations',{caseId:cs.case.id,statement:SENTENCE,avoid:[],resources:'',requested:100,mode:'continue'},{idem:'q01-run-1'});
 eq(start.run.state,'queued','the run starts at once: no interview, no confirmation step');
 const runId=start.run.id;
 await settle();
 const g=await h.ok('GET','/explorations/'+runId);const run=g.run;
 ok(['completed','completed_with_gaps'].includes(run.state),'the first round finishes without any answer from the person ('+run.state+')');
 eq(run.statement,SENTENCE,'the person\'s words are kept verbatim');
 eq(n(`SELECT COUNT(*) n FROM u_events WHERE stream='${runId}' AND type='state' AND data LIKE '%needs_critical_input%'`),0,'no question stopped the run');
 const crit=run.understanding.missing.filter(m=>m.critical);
 ok(crit.length>=1&&crit.every(m=>run.answers[m.id]?.auto&&!run.answers[m.id]?.answer),'route-changing unknowns are taken provisionally (待核), never answered for the person');
 eq(run.constraints,[],'no date, number or limit was invented: the sentence has none');
 const snap=n(`SELECT COUNT(*) n FROM u_records WHERE kind='profile_snapshot' AND id='${run.snapshotId}'`);eq(snap,1,'an input snapshot was frozen at the start');
 ok(n(`SELECT COUNT(*) n FROM u_events WHERE stream='${runId}' AND type='search'`)>=8,'real research events are on record (searches)');
 ok(n(`SELECT COUNT(*) n FROM u_events WHERE stream='${runId}' AND type='call'`)>=10,'and model calls');
 const rep=await h.ok('GET','/explorations/'+runId+'/report');
 const live=rep.candidates.filter(x=>!x.dropped&&!x.mergedInto);
 const byTitle=s=>rep.candidates.find(x=>x.title.startsWith(s));
 const pilot=byTitle('先给朋友公司做一次'),acad=byTitle('申请大学或公共研究机构'),full=byTitle('毕业后全职继续创业'),seq1=byTitle('先做研究职 1–2 年');
 ok(pilot&&acad&&full&&seq1,'the routes of the three directions and their combinations are there');
 // the check to do first
 const vf=rep.verifyFirst;
 eq(vf?.from,'diagnosis','the report opens with a check that tells the routes apart');
 ok(/验收/.test(vf.action)&&vf.steps.length>=2&&vf.minutes===60&&vf.deadlineDays===14,'what to do, how, how long and by when');
 ok(vf.outcomes.length===2&&vf.outcomes.every(o=>o.if&&o.then&&o.routes.length>=1),'each outcome says what changes, and for which routes');
 ok(vf.outcomes.every(o=>o.routes.every(r=>rep.candidates.some(x=>x.id===r.id))),'outcomes point only at routes of this report');
 eq(vf.outcomes[0].routes.map(r=>r.id).includes(pilot.id),true,'the trial route moves up when the friend\'s company names who accepts it');
 // per route: met, blocked, to check, trade-off, first step
 ok(live.length>=6,'several routes stay for comparison ('+live.length+')');
 for(const x of live){ok(x.conditionsLive.length>=2&&x.tradeoff&&x.firstValidation.action,'route "'+x.title+'" says its conditions, trade-off and first step');}
 const st=(x,txt)=>x.conditionsLive.find(k=>k.text.startsWith(txt));
 eq([st(acad,'正在日本读博').status,st(acad,'正在日本读博').basis.kind,st(acad,'正在日本读博').basis.quote],['met','fact','我在日本读博'],'met: the person said it, with their words as the basis');
 eq([st(acad,'研究职位以公开招聘为主').status,st(acad,'研究职位以公开招聘为主').basis.status],['met','supported'],'met: a claim a source read in the original supports');
 ok(/#:~:text=/.test(st(acad,'研究职位以公开招聘为主').basis.source.link),'and its link opens the original at the quoted words');
 eq(st(acad,'任期 3–5 年').status,'blocked','blocked: an obstacle the same source states');
 eq(st(acad,'你的领域今年有在招').status,'to_check','to check: nothing settles it yet');
 const unsupported=st(seq1,'研究职位有公开招聘');
 eq([unsupported.status,unsupported.notes.some(s=>/先列为待核/.test(s))],['to_check',true],'a "met" with no basis does not stand and says why');
 const who=st(pilot,'朋友公司愿意为试做指定验收人');
 eq([who.status,who.basis.check,who.basis.status],['to_check','private','unverified'],'who accepts the trial is a private fact: to check, settled only by a receipt');
 eq(rep.claims.find(c=>c.id===who.basis.id).search,'private','and it was never searched');
 eq(n(`SELECT COUNT(*) n FROM u_events WHERE stream='${runId}' AND type='search' AND data LIKE '%朋友公司%'`),0,'nothing about the friend\'s company went into a web search');

 // ——— Q02: one origin, and two rules that do not apply ———
 const claim=s=>rep.claims.find(c=>c.text.startsWith(s));const ev=id=>rep.evidence.find(e=>e.id===id);
 const ac=claim('大学和公共研究机构的研究职位');
 eq(ac.evidenceIds.length,3,'three pages were read for the research-post claim');
 eq([ac.evidenceIds.filter(id=>ev(id).reprintOf).length,ac.independent,ac.groups.length,ac.groups[0].length],[2,1,1,3],'the original and its two reprints are one source group');
 eq(ac.status,'supported','one group is "supported", not "verified" by three pages');
 const sc=claim('日本大学毕业的留学生可以申请');
 const [b,old,other]=['immigration-b','old-guide','ministry-d'].map(k=>rep.evidence.find(e=>sc.evidenceIds.includes(e.id)&&e.url.includes(k)));
 eq([b.stance,old.stance,other.stance],['supports','contradicts','contradicts'],'the two rules do say the opposite');
 eq([old.stale,/早于三年前/.test((old.exclusion??[]).join()),/2019-03-01/.test((old.exclusion??[]).join())],[true,true,true],'the 2019 rule is out of date and says so, with its date');
 eq([!!other.outOfScope,/适用地区不符/.test((other.exclusion??[]).join()),/D 国/.test((other.exclusion??[]).join())],[true,true,true],'the other country\'s rule is out of scope, naming the page\'s own region');
 eq(sc.status,'supported','neither of them refutes the claim');
 eq(claimStatus(sc.evidenceIds.map(id=>{const e=ev(id);return{id,url:e.url,excerpt:e.excerpt,stance:e.stance,access:e.access,checked:e.checkedAgainstOriginal,stale:e.stale,reprintOf:e.reprintOf,directness:e.directness};})).status,'contradicted','(without the scope rule the wrong-region page would have refuted it)');
 eq(full.counterEvidenceIds,[],'and the route keeps no counter-evidence from them');
 const counted=rep.evidence.filter(e=>e.checkedAgainstOriginal&&e.excerpt&&!e.outOfScope&&!e.stale).length;
 eq([rep.diagnosis.readSources,old.outOfScope??false],[counted,false],'the diagnosis read only sources that count: the 2019 page (same region, just old) is left out');
 eq(sc.groups.length,1,'its source groups count direct support only ('+sc.groups.length+')');
 eq(st(acad,'正在日本读博').basis.from,'user','a statement shows whose words it is');
 eq(st(full,'日本大学毕业的留学生').basis.source.url.includes('immigration-b'),true,'the route\'s condition links to the page that applies');
 eq(g.v3.sourceGroups<g.v3.sourcesRead,true,'source groups are counted apart from pages read ('+g.v3.sourceGroups+' of '+g.v3.sourcesRead+')');
 eq(scopeMismatch('other_region','台湾','本页适用于日本。').out,false,'a scope the page does not state is not a reason to drop a source');
 eq(quoteLink('https://x.example.org/p','大学和公共研究机构的研究职位以公开招聘为主').startsWith('https://x.example.org/p#:~:text='),true,'quote link');
 // the pure rules
 {const bs={claims:new Map([['c1','supported'],['c2','contradicted'],['c3','unverified']]),facts:new Map([['s1',true],['s2',false]])};
  const gc=guardConditions([{text:'a',status:'met',basis_id:'c1'},{text:'b',status:'met',basis_id:'s2'},{text:'c',status:'blocked',basis_id:'nope'},{text:'d',status:'to_check',basis_id:'c3'},{text:'e',status:'met',basis_id:'c2'}],bs);
  eq(gc.value.map(k=>conditionStatus(k,bs)),['met','to_check','to_check','to_check','blocked'],'condition rules: a supported claim meets, an inference does not, an unknown id is dropped, a refuted need is blocked');
  eq(gc.value[2].notes.includes('引用了不存在的依据，已删除。'),true,'and says so');
  // an obstacle waiting for a receipt becomes blocked, not met, when the receipt confirms it (independent review 1)
  const ob=guardConditions([{text:'主管不批准每周一天远程',status:'to_check',kind:'obstacle',basis_id:'c3'}],bs).value[0];
  eq([conditionStatus(ob,bs),conditionStatus(ob,{...bs,claims:new Map([['c3','supported']])}),conditionStatus(ob,{...bs,claims:new Map([['c3','conflict']])})],['to_check','blocked','to_check'],'an obstacle confirmed by a receipt is blocked; sources both ways settle nothing');
  eq(guardConditions([{text:'x',status:'met',basis_id:'c2'}],bs).value[0].notes,['它依据的主张有反证，列为卡住。'],'a refuted "met" says it is blocked, not "to check"');
  // a need drafted "blocked" on the person's own words is an obstacle that holds; a "met" on a claim with sources both ways waits (second review 1)
  {const g2=guardConditions([{text:'需要日语 N1',status:'blocked',kind:'need',basis_id:'s1'},{text:'y',status:'met',kind:'need',basis_id:'c4'}],{...bs,claims:new Map([...bs.claims,['c4','conflict']])});
   eq(g2.value.map(k=>conditionStatus(k,{...bs,claims:new Map([...bs.claims,['c4','conflict']])})),['blocked','to_check'],'a drafted status is never turned into its opposite');
   eq(g2.value[1].notes,['它依据的主张既有来源支持也有反证，先列为待核。'],'and the note says why it waits');}
  // a receipt that only adds support to a refuted claim still moves its route (second review 2)
  {const {receiptEffect}=await import('../../lib/unified/receipt-logic.ts');
   const ev=[{id:'e1',url:'https://a.example.org/x',excerpt:'这一条和主张相反的原文摘录足够长',stance:'contradicts',access:'ok',checked:true,stale:false,reprintOf:null,directness:'direct'}];
   const eff=receiptEffect([{id:'k1',text:'t',status:'contradicted',conflict:false,independent:0,evidence:ev}],[{id:'r1',title:'R',claimIds:['k1'],evidenceCoverage:1,dropped:false}],[{id:'q1',data:{summary:'对方书面确认了这件事，和网页说的不同',links:[{claimId:'k1',effect:'supports'}],status:'recorded'}}]);
   eq([eff.claims.map(x=>[x.before,x.after,x.afterConflict]),eff.routes.map(x=>x.id)],[[['contradicted','contradicted',true]],['r1']],'the claim and its route are shown as changed');}
  eq(scopeMismatch('other_region','日本','本页适用于日本。','日本，2026 年现行制度').out,false,'a page naming the claim\'s own region is not out of scope');
  eq(guardVerifyFirst({unknown:'x',why_first:'y',action:'z',steps:[],minutes:3,cost:'',deadline_days:200,outcomes:[{if:'a',then:'b',route_ids:['nope'],effect:'up'}]},new Set(['r1'])).value,null,'a verify-first pointing at no route of this run is not used');}

 // ——— Q03: a receipt about who accepts the trial ———
 const pkg1=rep.package;const hash1=new Map(pkg1.frozen.candidates.map(x=>[x.id,x.depHash]));
 ok(pkg1.frozen.candidates.every(x=>/^[0-9a-f]{64}$/.test(x.depHash)),'every frozen route has a fingerprint of what it rests on');
 const before=steps.length;
 const rec=await h.ok('POST','/explorations/'+runId+'/receipts',{kind:'written_reply',summary:'（合成回执）朋友公司书面回复：自动化试做由仓库主管验收，按入库单核对的准确率和用时验收，可以提供脱敏后的入库数据。',receivedAt:'2026-11-15',links:[{claimId:who.basis.id,effect:'supports'}]},{idem:'q03-rec-1'});
 eq(rec.effect.routes.map(r=>r.id),[pilot.id],'the preview moves only the trial route');
 eq(rec.effect.unchangedRoutes,rep.candidates.filter(x=>!x.mergedInto).length-1,'every other route is unchanged');
 const ap=await h.ok('POST','/explorations/'+runId+'/receipts/'+rec.receipt.id+'/apply',{scopeHash:rec.scopeHash},{idem:'q03-apply-1'});
 eq(steps.length,before,'recording and adopting a receipt calls no model');
 const rep2=await h.ok('GET','/explorations/'+runId+'/report');const pkg2=rep2.package;
 eq([pkg2.id,pkg2.receiptRevision],[ap.packageId,1],'a new package, receipt revision 1');
 const moved=pkg2.frozen.candidates.filter(x=>x.depHash!==hash1.get(x.id)).map(x=>x.id);
 eq(moved,[pilot.id],'only the trial route\'s fingerprint changed; the others keep theirs');
 eq(pkg2.frozen.candidates.find(x=>x.id===pilot.id).conditions.find(k=>k.text.startsWith('朋友公司愿意')).status,'met','its condition is now met, on the receipt');
 eq(rep2.candidates.find(x=>x.id===pilot.id).conditionsLive.find(k=>k.text.startsWith('朋友公司愿意')).basis.receipts,1,'and the live report says a receipt settled it');
 eq(rep2.candidates.find(x=>x.id===acad.id).conditionsLive.map(k=>k.status),acad.conditionsLive.map(k=>k.status),'another route reads exactly as before');
 const old1=(await h.ok('GET','/explorations/'+runId+'/packages/'+pkg1.id)).package;
 eq([old1.id,old1.frozen.candidates.find(x=>x.id===pilot.id).depHash,old1.frozen.candidates.find(x=>x.id===pilot.id).conditions.find(k=>k.text.startsWith('朋友公司愿意')).status],[pkg1.id,hash1.get(pilot.id),'to_check'],'the earlier report still opens, as it was');
 eq(rep2.packages.map(p=>p.id),[pkg1.id,pkg2.id],'both versions are listed');

 // ——— Q04: preview, leave out a private statement, a change from another device, then confirm ———
 const pv1=(await h.ok('POST','/guidance/from-candidate/preview',{candidateId:pilot.id})).preview;
 const mine=pv1.facts.find(f=>f.text==='正在日本读博');
 ok(mine&&mine.own&&pv1.facts.length>=2&&pv1.route.whyFits,'the preview lists the person\'s statements one by one, and the why-it-fits text');
 const keep=pv1.facts.filter(f=>f.id!==mine.id).map(f=>f.id);
 const caseNow=(await h.ok('GET','/cases/'+cs.case.id)).case;
 await h.ok('PATCH','/cases/'+cs.case.id,{version:caseNow.version,goal:'（另一台设备）补充：毕业时间是 2027 年 3 月。'});
 const plans0=n(`SELECT COUNT(*) n FROM u_records WHERE kind='guidance_plan'`),jobs0=n('SELECT COUNT(*) n FROM u_jobs'),calls0=steps.length;
 const stale=await h.http('POST','/guidance/from-candidate/commit',{candidateId:pilot.id,scopeHash:pv1.scopeHash,include:{factIds:keep,whyFits:false,generate:false}},{idem:'q04-commit-old'});
 eq([stale.status,stale.body.error.code],[409,'VERSION_CONFLICT'],'confirming the old preview is refused');
 ok(/过期/.test(stale.body.error.message),'and says the preview is out of date');
 eq([n(`SELECT COUNT(*) n FROM u_records WHERE kind='guidance_plan'`),n('SELECT COUNT(*) n FROM u_jobs'),steps.length],[plans0,jobs0,calls0],'nothing was created: no plan, no job, no model call');
 const pv2=(await h.ok('POST','/guidance/from-candidate/preview',{candidateId:pilot.id})).preview;
 ok(pv2.scopeHash!==pv1.scopeHash&&pv2.caseVersion===caseNow.version+1,'the new preview is of the matter as it is now');
 const bad=await h.http('POST','/guidance/from-candidate/commit',{candidateId:pilot.id,scopeHash:pv2.scopeHash,include:{factIds:['not-offered'],generate:false}},{idem:'q04-commit-bad'});
 eq(bad.body.error.code,'VALIDATION_FAILED','only statements the preview offered can be carried');
 const made=await h.ok('POST','/guidance/from-candidate/commit',{candidateId:pilot.id,scopeHash:pv2.scopeHash,include:{factIds:keep,whyFits:false,generate:false}},{idem:'q04-commit-new'});
 const plan=await h.ok('GET','/guidance/'+made.plan.id);const dump=JSON.stringify(plan);
 eq([dump.includes('正在日本读博'),dump.includes('我在日本读博'),dump.includes(pilot.whyFits)],[false,false,false],'the statement left out, and the why-it-fits text, appear nowhere in the plan');
 eq([plan.plan.frozen.facts.length,plan.plan.frozen.withheld],[keep.length,{facts:1,whyFits:true}],'what was carried and what was left out are on record');
 eq(steps.length,calls0,'confirming without step generation calls no model');
 const fb=await h.ok('GET','/guidance/'+made.plan.id+'/flowback');
 eq([fb.available,fb.runTitle,fb.routeTitle],[true,'',pilot.title],'with statements left out, the plan does not show the exploration\'s title either (independent review 2)');
 // the exported report reads like the page: judgment, the check first, routes at a glance, why sources do not count
 const ex=await h.ok('POST','/explorations/'+runId+'/export',{},{idem:'q01-export-1'});
 const md=new TextDecoder().decode((await h.http('GET',ex.export.url.replace('/api/v2',''))).body);
 const at=s=>md.indexOf(s);
 ok(at('## 建议先验证这件事')>0&&at('## 建议先验证这件事')<at('## 路线一览')&&at('## 路线一览')<at('## 处境快照'),'the file opens with the check to do first, then the routes');
 ok(/已满足（\d+）/.test(md)&&/卡住（\d+）/.test(md)&&/待核（\d+）/.test(md)&&md.includes('关键取舍')&&md.includes('先给朋友公司做一次有验收人的自动化试做'),'each route with met, blocked, to check and the trade-off');
 ok(md.includes('不计入')&&md.includes('D 国')&&md.includes('早于三年前'),'and why the two rules were not counted');
 ok(md.includes('#:~:text='),'links open the original at the quoted words');
 if(process.env.Q01_REPORT_OUT){(await import('node:fs')).writeFileSync(process.env.Q01_REPORT_OUT,md);}
 console.log(JSON.stringify({passed:true,checks,routes:live.length,modelSteps:steps.length,sourceGroups:g.v3.sourceGroups,sourcesRead:g.v3.sourcesRead,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
