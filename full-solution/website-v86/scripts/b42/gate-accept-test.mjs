// B-T06 follow-up acceptance (2026-11-15): institutional gates, on the owner's case sentence, in the isolated test host
// (in-memory database, synthetic clock, synthetic model / search / pages in ./gate-case.mjs; no network, no real model).
// In the real B-T06 run the startup route's dependence on 在留資格「経営・管理」 was lost at the claim list (no claim
// named it) and the search order (the few visa claims came last and the search limit cut them); the official rule is a
// PDF and deep in long pages. Checked here:
//  - the startup route gets a gate claim, searched first — also when only one search is allowed;
//  - old rule only: shown with its date as "what was read", the current official rule marked as still to check;
//  - current rule: the official page's text, since when it applies (the date written on the page), a link to the
//    passage; the page with the earlier rule set aside with its reason; a date the page does not state is refused;
//  - the person's conditions are listed to confirm and the gate stays "to check" — the rule being known is not
//    the person meeting it;
//  - only the route that depends on the rule shows it; every other route is evaluated on its own conditions;
//  - the first check is the gate (the diagnosis's, or the gate itself when the diagnosis gives no usable one), with
//    which route to prefer for each answer; the exported file says the same;
//  - a PDF is read for its text; a long page is read around the claim's terms.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
import {SENTENCE,GATE_RULE,GATE_QUERY,PERSON,G,SHARED_RULE,SHARED_QUERY,makeCaller,searchFor,fetchPage} from './gate-case.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const PRICE={model:'synthetic-test-model',currency:'USD',inputPerMillion:1_000_000,cachedInputPerMillion:null,outputPerMillion:2_000_000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-15'};
const L=await import('../../lib/unified/gate-logic.ts');
const FULL='毕业后全职继续创业';
const hosts=[];
async function runCase(scenario,budget){
 let t=Date.parse('2026-11-15T03:00:00Z');const clock={now:()=>t};const steps=[];
 const h=await createUnifiedHost({owner:'gate-'+scenario,clock,deps:{caller:makeCaller(steps,scenario),search:searchFor(scenario),fetch:fetchPage}});hosts.push(h);
 const n=q=>Number(h.sql.prepare(q).get().n);
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[PRICE]}});
 const cs=await h.ok('POST','/cases',{title:SENTENCE.slice(0,60),goal:''},{idem:'g-case-'+scenario});
 const st=await h.ok('POST','/explorations',{caseId:cs.case.id,statement:SENTENCE,avoid:[],resources:'',requested:100,mode:'continue',...(budget?{budget}:{})},{idem:'g-run-'+scenario});
 for(let i=0;i<800;i++){const x=await h.tick({maxSlices:1});if(!x.length){if(!n("SELECT COUNT(*) n FROM u_jobs WHERE state IN ('queued','running')"))break;t+=15_000;}}
 const runId=st.run.id;const rep=await h.ok('GET','/explorations/'+runId+'/report');
 const searches=h.sql.prepare(`SELECT data FROM u_events WHERE stream=? AND type='search' ORDER BY seq`).all(runId).map(r=>JSON.parse(r.data).query);
 return{h,runId,rep,searches};
}
const route=(rep,head)=>rep.candidates.find(x=>x.title.startsWith(head)&&!x.dropped);
const others=rep=>rep.candidates.filter(x=>!x.title.startsWith(FULL));
try{
 // ——— pure parts ———
 ok(L.dateOnPage('2025-10-16','改正され、令和７年１０月１６日に施行されました。'),'an era date in full-width digits is recognised');
 ok(L.dateOnPage('2025-10-16','in force from October 16, 2025.')&&L.dateOnPage('2025-10-16','2025年10月16日起施行'),'Western and Chinese forms too');
 ok(!L.dateOnPage('2025-10-01','令和７年１０月１６日に施行'),'a date not on the page is not taken');
 ok(!L.dateOnPage('2025-10-01','施行日 2025/10/16')&&!L.dateOnPage('2025-10-01','2025.10.16')&&!L.dateOnPage('2025-10-06','16 October 2025'),'not inside a longer date');
 ok(L.dateOnPage('2025-10-16','令和七年十月十六日から施行')&&L.dateOnPage('2025-10-16','（R7.10.16施行）')&&L.dateOnPage('2019-04-30','平成31年4月30日')&&L.dateOnPage('2019-05-01','令和元年5月1日'),'kanji numerals, R-era and 平成/令和 around 2019');
 ok(L.isOfficial('https://www.moj.go.jp/isa/x.html')&&L.isOfficial('https://www.city.osaka.lg.jp/a')&&!L.isOfficial('https://visa-notes.example.org/a')&&!L.isOfficial('https://go.jp.example.org/a'),'official hosts by suffix only');
 // a long official page where the query's words recur every 1000 characters and the rule (with its number) sits deep
 const noise=i=>'在留資格「経営・管理」に関する改正のお知らせ（その'+i+'）。'+'説明文。'.repeat(220);
 const far=Array.from({length:13},(_,i)=>noise(i)).join('')+'第二号ロ：３，０００万円以上の資本金等が必要になります。'+Array.from({length:6},(_,i)=>noise(20+i)).join('');
 ok(far.length>15000&&far.indexOf('資本金')>11000,'the rule is far down a long page');
 const seen=L.passagesFor(far,L.termsOf({text:'资本金等的要求',query:'在留資格 経営・管理 資本金 改正 site:go.jp',gate:{rule:GATE_RULE}}));
 ok(seen.length<=5000+40&&seen.includes('３，０００万円以上の資本金等が必要になります'),'the passage around the claim\'s terms is read, within the same length');
 // the rule right after a passage taken for another term (as in the real 2025 Tokyo guide): extended, not skipped
 const near='x'.repeat(2000)+'Business manager (see the table). '+'y'.repeat(700)+'Business manager | When establishing a company and operating business (conditions apply: a capital of 5 million yen or more)'+'z'.repeat(9000);
 ok(L.passagesFor(near,['business','manager','capital']).includes('a capital of 5 million yen or more'),'an overlapping passage is extended to reach the rule');
 const sup=L.supersededBy([{effectiveFrom:null,publishedAt:'2025-06-30',official:false,checked:true,stance:'contradicts',excluded:false},{effectiveFrom:'2025-10-16',publishedAt:null,official:true,checked:true,stance:'supports',excluded:false}],'2026-11-15');
 eq(sup,{cur:'2025-10-16',dates:['2025-06-30',null]},'the earlier rule is set aside once an official page states the current one');
 eq(L.supersededBy([{effectiveFrom:null,publishedAt:'2025-06-30',official:false,checked:true,stance:'supports',excluded:false}],'2026-11-15').dates,[null],'with no official current rule nothing is set aside');
 eq(L.gateCurrency([{effectiveFrom:null,publishedAt:'2025-06-30',official:false,checked:true,stance:'supports',excluded:false}],'2026-11-15').currency,'unconfirmed');
 const o15={effectiveFrom:'2015-04-01',publishedAt:null,official:true,checked:true,stance:'supports',excluded:false},o25={effectiveFrom:'2025-10-16',publishedAt:null,official:true,checked:true,stance:'contradicts',excluded:false};
 eq(L.gateCurrency([o15,o25],'2026-11-15'),{currency:'outdated',from:'2025-10-16',official:true},'an older official version supporting the claim does not make it current when a later one says otherwise');
 eq(L.supersededBy([o15,o25],'2026-11-15').dates,['2015-04-01',null],'the older version is the one set aside');
 eq(L.supersededBy([{...o25,stance:'supports'},{effectiveFrom:'2026-04-01',publishedAt:null,official:true,checked:true,stance:'unknown',excluded:false}],'2026-11-15').dates,[null,null],'a notice that takes no side (another amendment) cannot set the current rule aside');
 eq(L.ruleKey('経営・管理ビザ'),L.ruleKey('在留資格「経営・管理」'),'the same rule written two ways is one rule');
 ok(L.ruleKey('「特定活動」（外国人起業活動促進事業）')!==L.ruleKey('「特定活動」（就職活動）'),'two programmes under one status stay two rules');
 // a recurring heading full of common terms must not crowd out the one passage with the rule
 const spread=Array.from({length:30},(_,i)=>'在留資格「経営・管理」に関する改正のお知らせ'+i+'。'+'本文。'.repeat(120)).join('');const deep=spread.slice(0,9000)+'資本金等の額は３，０００万円以上とする。'+spread.slice(9000);
 ok(L.passagesFor(deep,L.termsOf({text:'要求',query:'在留資格 経営・管理 改正 お知らせ 資本金',gate:{rule:GATE_RULE}})).includes('資本金等の額は３，０００万円以上とする'),'a rare term gets its window before the common ones');
 eq(L.supersededBy([{effectiveFrom:null,publishedAt:'2025-08-29',official:true,checked:true,stance:'supports',excluded:false},{...o25,stance:'supports'}],'2026-11-15').dates,[null,null],'a page announcing the current rule ahead of time keeps counting');
 eq(L.supersededBy([{effectiveFrom:null,publishedAt:'30/06/2025',official:true,checked:true,stance:'supports',excluded:true,otherTime:true},{...o25,stance:'supports'}],'2026-11-15').dates,['2025-06-30',null],'a page judged to describe a past period is set aside by its date');
 eq(L.gateCurrency([{effectiveFrom:null,publishedAt:'30/06/2025',official:true,checked:true,stance:'supports',excluded:false}],'2026-11-15'),{currency:'unconfirmed',from:null,official:true},'an official page without an effective date is not taken as the current rule (a guide from before a change)');
 eq([L.toIsoDate('30/06/2025'),L.toIsoDate('令和７年１０月１６日'),L.toIsoDate('October 16, 2025'),L.toIsoDate('06/07/2025')],['2025-06-30','2025-10-16','2025-10-16',null],'page dates are read in their usual forms; an ambiguous one is not guessed');
 eq(L.supersededBy([{effectiveFrom:null,publishedAt:'30/06/2025',official:true,checked:true,stance:'contradicts',excluded:false},{effectiveFrom:'2025-10-16',publishedAt:null,official:true,checked:true,stance:'supports',excluded:false}],'2026-11-15').dates,['2025-06-30',null],'a D/M/Y page date is compared as a date');

 // ——— the evidence fetch reads a PDF for its text ———
 {const {PDFDocument,StandardFonts}=await import('pdf-lib');const doc=await PDFDocument.create();const page=doc.addPage([595,842]);const font=await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Business Manager status: capital of 30 million yen or more is required.',{x:40,y:780,size:11,font});page.drawText('In force from October 16, 2025.',{x:40,y:760,size:11,font});
  const bytes=await doc.save();const P=await import('../../lib/server/unified/providers.ts');
  const r=await P.safeFetch({deps:{}},'https://www.isa-test.go.jp/content/rule.pdf',async()=>new Response(bytes,{status:200,headers:{'content-type':'application/pdf'}}));
  ok(r.ok&&r.text.includes('capital of 30 million yen or more')&&L.dateOnPage('2025-10-16',r.text),'a PDF page is read for its text (was refused as "not a page")');
  const bad=await P.safeFetch({deps:{}},'https://www.isa-test.go.jp/content/broken.pdf',async()=>new Response(new Uint8Array([37,80,68,70,45,49,46,55,10,37,37,69,79,70]),{status:200,headers:{'content-type':'application/pdf'}}));
  ok(!bad.ok&&bad.code==='pdf_unreadable','an unreadable PDF is reported as such, never guessed');}

 // ——— scenario: the current rule (and a page with the earlier one) ———
 const cur=await runCase('current');
 eq(cur.searches[0],GATE_QUERY,'the gate is searched before any other claim');
 const full=route(cur.rep,FULL);ok(full,'the startup route is in the report');
 eq(full.gates.length,1,'the startup route depends on one gate');const g=full.gates[0];
 eq(g.rule,GATE_RULE);eq(g.currency,'current','the current rule was read on an official page');eq(g.effectiveFrom,'2025-10-16','since when it applies, as written on the page');
 ok(g.source?.official&&g.source.url===G.cur.url&&g.source.link.includes('#:~:text='),'the link opens the official passage');
 eq(g.setAside.length,1,'one source set aside');ok(g.setAside[0].url===G.old.url&&g.setAside[0].exclusion.some(x=>/2025-06-30 时的规定；现行规则自 2025-10-16 起施行/.test(x)),'the earlier rule is set aside with its date and the reason');
 eq(g.personConditions,PERSON,'the person\'s conditions are listed to confirm');
 const gc=full.conditionsLive.find(k=>k.id==='gate-'+g.claimId);
 ok(gc&&gc.status==='to_check'&&/现行规则已在官方原文核对，自 2025-10-16 起施行；你是否满足还没有确认/.test(gc.notes.join(' ')),'the gate stays "to check": the rule being known is not the person meeting it');
 ok(full.conditionsLive.every(k=>k.basis?.kind!=='claim'||k.basis.id!==g.claimId),'the other conditions of the route do not cite the gate (the plan step sees which claim is a gate)');
 const cl=cur.rep.claims.find(x=>x.id===g.claimId);eq(cl.status,'supported','the claim stands on the official page');eq(cl.conflict,false,'the earlier rule is not counted against it');
 const oldEv=cur.rep.evidence.find(e=>e.url===G.old.url);ok(oldEv.outOfScope&&oldEv.superseded==='2025-10-16','the earlier page is out of the count, marked replaced');
 ok(others(cur.rep).every(x=>!(x.gates??[]).length&&!x.conditionsLive.some(k=>String(k.id).startsWith('gate-'))),'no other route shows the rule: each is evaluated on its own conditions');
 const vf=cur.rep.verifyFirst;ok(vf.from==='diagnosis'&&/経営・管理/.test(vf.unknown),'the first check is the gate');
 ok(vf.outcomes.some(o=>o.effect==='up'&&o.routes.some(r=>r.id===full.id))&&vf.outcomes.some(o=>o.effect==='switch'&&o.routes.some(r=>r.title.startsWith('主业求稳'))),'each answer says which route to prefer');
 const ex=await cur.h.ok('POST','/explorations/'+cur.runId+'/export',{},{idem:'g-export-1'});
 const md=new TextDecoder().decode((await cur.h.http('GET',ex.export.url.replace('/api/v2',''))).body);
 const fullAt=md.indexOf('### '+FULL),gateAt=md.indexOf('制度门槛：'+GATE_RULE);
 ok(fullAt>0&&gateAt>fullAt&&md.indexOf('（2025-10-16 起施行）',gateAt)>0&&md.indexOf('官方原文：',gateAt)>0&&md.indexOf('不计入',gateAt)>0&&md.indexOf('待你确认',gateAt)>0,'the exported file shows the gate under its route: rule, date, official text, set aside, to confirm');
 ok(md.indexOf('## 建议先验证这件事')<md.indexOf('## 路线一览')&&/経営・管理/.test(md.slice(md.indexOf('## 建议先验证这件事'),md.indexOf('## 路线一览'))),'the file opens with the gate check');

 // ——— 做完带回新信息: a receipt answers the gate; only the route that depends on the rule changes ———
 {const before=await cur.h.ok('GET','/explorations/'+cur.runId+'/report');
  // an earlier receipt saying the opposite stays recorded, not adopted
  const r0=await cur.h.ok('POST','/explorations/'+cur.runId+'/receipts',{kind:'other',summary:'（合成回执）先前以为资本金够。',receivedAt:'2026-11-14',gateAnswers:[{claimId:g.claimId,met:true}]},{idem:'g-receipt-0'});
  const rec=await cur.h.ok('POST','/explorations/'+cur.runId+'/receipts',{kind:'decision',summary:'（合成回执）对照官方原文：我能准备的资本金不到 3,000 万日元。',receivedAt:'2026-11-15',gateAnswers:[{claimId:g.claimId,met:false}]},{idem:'g-receipt-1'});
  eq(rec.effect.gates,[{id:g.claimId,rule:GATE_RULE,before:'to_check',after:'blocked'}],'the answer moves the gate: to check → blocked');
  eq(rec.effect.routes.map(x=>x.id),[full.id],'only the route that depends on the rule changes');
  await cur.h.ok('POST','/explorations/'+cur.runId+'/receipts/'+rec.receipt.id+'/apply',{scopeHash:rec.scopeHash},{idem:'g-apply-1'});
  const after=await cur.h.ok('GET','/explorations/'+cur.runId+'/report');const fa=route(after,FULL);const k=fa.conditionsLive.find(x=>x.id==='gate-'+g.claimId);
  eq(k.status,'blocked','the startup route now shows the gate as 卡住');ok(/有一项做不到/.test(k.notes.join(' ')),'with the receipt it came from');
  const hashOf=(pkg,id)=>pkg.frozen.candidates.find(x=>x.id===id)?.depHash;
  ok(before.package.frozen.candidates.filter(x=>x.id!==full.id).every(x=>hashOf(after.package,x.id)===x.depHash),'every other route keeps its fingerprint');
  ok(hashOf(after.package,full.id)!==hashOf(before.package,full.id),'the startup route is frozen again');
  ok(others(after).every(x=>JSON.stringify(x.conditionsLive)===JSON.stringify(others(before).find(y=>y.id===x.id)?.conditionsLive)),'no other route\'s conditions moved');
  ok(await cur.h.ok('GET','/explorations/'+cur.runId+'/packages/'+before.package.id),'the earlier package still opens');
  ok(fa.blockedByGate&&!fa.recommended,'the blocked route is marked as such and no longer recommended');
  // polish 2026-11-16: the package frozen after the answer says the same (the handoff and the earlier-version view read it)
  const fz=after.package.frozen.candidates.find(x=>x.id===full.id);ok(fz.blockedByGate&&!fz.recommended,'and so does the package frozen after the answer');ok(!after.package.candidates.includes(full.id),'and it leaves the recommended list of the package (review 2026-11-16)');ok(others(after).every(x=>x.recommended===others(before).find(y=>y.id===x.id)?.recommended),'the others keep their recommendation');
  ok(after.verifyFirst.answered&&after.verifyFirst.answered.met===false&&after.verifyFirst.outcomes[after.verifyFirst.answered.outcome]?.effect==='switch','the first check says what was answered and marks the matching outcome');
  // previewing the earlier, opposite receipt now shows exactly what adopting it would do; a withdrawn one shows nothing
  const p0=await cur.h.ok('GET','/explorations/'+cur.runId+'/receipts/'+r0.receipt.id+'/preview');eq(p0.effect.gates,[{id:g.claimId,rule:GATE_RULE,before:'blocked',after:'met'}],'the receipt previewed is the one whose answer counts');
  await cur.h.ok('POST','/explorations/'+cur.runId+'/receipts/'+r0.receipt.id+'/withdraw',{});const p0w=await cur.h.ok('GET','/explorations/'+cur.runId+'/receipts/'+r0.receipt.id+'/preview');eq(p0w.effect.gates,[],'a withdrawn receipt moves nothing');
  const ex2=await cur.h.ok('POST','/explorations/'+cur.runId+'/export',{},{idem:'g-export-2'});const md2=new TextDecoder().decode((await cur.h.http('GET',ex2.export.url.replace('/api/v2',''))).body);
  ok(md2.includes('制度门槛：'+GATE_RULE+'：待核 → 卡住'),'the exported file records the change');
  await assert.rejects(cur.h.ok('POST','/explorations/'+cur.runId+'/receipts',{kind:'decision',summary:'答错门槛',receivedAt:'2026-11-15',gateAnswers:[{claimId:cl.id+'-nope',met:true}]},{idem:'g-receipt-bad'}),/VALIDATION_FAILED/,'an answer to a gate of another run is refused');checks++;}

 // ——— 2026-11-16 (after the real run): a receipt answers a route's own condition (属实 / 不属实); that route only ———
 {const before=await cur.h.ok('GET','/explorations/'+cur.runId+'/report');
  const side=before.candidates.find(x=>!x.dropped&&!x.title.startsWith(FULL)&&x.conditionsLive.some(k=>!String(k.id).startsWith('gate-')&&k.polarity==='need'&&k.status==='to_check'));
  ok(side,'another route has a condition of its own still to check');
  const k=side.conditionsLive.find(k=>!String(k.id).startsWith('gate-')&&k.polarity==='need'&&k.status==='to_check');
  const r1=await cur.h.ok('POST','/explorations/'+cur.runId+'/receipts',{kind:'other',summary:'（合成回执）两周里三条线都推进了：时间够用。',receivedAt:'2026-11-15',conditionAnswers:[{routeId:side.id,conditionId:k.id,holds:true}]},{idem:'g-cond-1'});
  eq(r1.effect.conditions,[{routeId:side.id,routeTitle:side.title,id:k.id,text:k.text,polarity:'need',before:'to_check',after:'met',basis:'self_record',lasting:false}],'the answer moves that condition: to check → met (own record, for this period)');
  eq([r1.effect.claims.length,r1.effect.routes.map(x=>x.id)],[0,[side.id]],'no claim, and only that route');
  await cur.h.ok('POST','/explorations/'+cur.runId+'/receipts/'+r1.receipt.id+'/apply',{scopeHash:r1.scopeHash},{idem:'g-cond-apply-1'});
  const a1=await cur.h.ok('GET','/explorations/'+cur.runId+'/report');const s1=a1.candidates.find(x=>x.id===side.id);const k1=s1.conditionsLive.find(x=>x.id===k.id);
  eq([k1.status,k1.answer?.holds],['met',true],'the route shows it as 已满足, from the answer');ok(/按你 .* 记的回执：已满足/.test(k1.notes.join(' ')),'with the receipt it came from');
  const hashOf=(pkg,id)=>pkg.frozen.candidates.find(x=>x.id===id)?.depHash;
  ok(before.package.frozen.candidates.filter(x=>x.id!==side.id).every(x=>hashOf(a1.package,x.id)===x.depHash),'every other route keeps its fingerprint');
  ok(hashOf(a1.package,side.id)!==hashOf(before.package,side.id),'that route is frozen again');
  eq([s1.recommended,!!s1.blockedByCondition],[side.recommended,false],'a need that holds does not change the recommendation');
  ok(a1.package.receipt.conditions?.length===1&&/1 个路线条件/.test(a1.package.receipt.line),'what was brought back says which condition changed');
  // later it turns out not to hold: the route is no longer recommended, as a gate the person cannot meet
  const r2=await cur.h.ok('POST','/explorations/'+cur.runId+'/receipts',{kind:'decision',summary:'（合成回执）第三周起时间不够，三条线不能并行。',receivedAt:'2026-11-15',conditionAnswers:[{routeId:side.id,conditionId:k.id,holds:false}]},{idem:'g-cond-2'});
  eq(r2.effect.conditions.map(x=>[x.before,x.after]),[['met','blocked']],'met → blocked');
  await cur.h.ok('POST','/explorations/'+cur.runId+'/receipts/'+r2.receipt.id+'/apply',{scopeHash:r2.scopeHash},{idem:'g-cond-apply-2'});
  const a2=await cur.h.ok('GET','/explorations/'+cur.runId+'/report');const s2=a2.candidates.find(x=>x.id===side.id);
  ok(s2.blockedByCondition&&!s2.recommended&&s2.conditionsLive.find(x=>x.id===k.id).status==='blocked','a need answered 不属实: 卡住, and the route is no longer recommended');
  const fz=a2.package.frozen.candidates.find(x=>x.id===side.id);ok(fz.blockedByCondition&&!fz.recommended,'and so says the package frozen after it');ok(!a2.package.candidates.includes(side.id),'and the recommended list of the package');
  ok(a2.candidates.filter(x=>x.id!==side.id).every(x=>x.recommended===a1.candidates.find(y=>y.id===x.id)?.recommended),'the other routes keep their recommendation');
  // refused: a condition of another route, the same condition twice, a gate as a condition
  const bad=async(body,idem)=>{await assert.rejects(cur.h.ok('POST','/explorations/'+cur.runId+'/receipts',{kind:'other',summary:'（合成回执）错的回答',receivedAt:'2026-11-15',...body},{idem}),/VALIDATION_FAILED/);checks++;};
  await bad({conditionAnswers:[{routeId:side.id,conditionId:'k99',holds:true}]},'g-cond-bad-1');
  await bad({conditionAnswers:[{routeId:side.id,conditionId:k.id,holds:true},{routeId:side.id,conditionId:k.id,holds:false}]},'g-cond-bad-2');
  await bad({conditionAnswers:[{routeId:full.id,conditionId:'gate-'+g.claimId,holds:true}]},'g-cond-bad-3');
  const ex3=await cur.h.ok('POST','/explorations/'+cur.runId+'/export',{},{idem:'g-export-3'});const md3=new TextDecoder().decode((await cur.h.http('GET',ex3.export.url.replace('/api/v2',''))).body);
  ok(md3.includes('路线条件：「'+side.title+'」'+k.text+'：已满足 → 卡住'),'the exported file records the change');}

 // ——— scenario: only the earlier rule was found ———
 const old=await runCase('old');
 const og=route(old.rep,FULL).gates[0];
 eq(og.currency,'unconfirmed','only a secondary page: the current official rule is still to check');eq(og.effectiveFrom,null);eq(og.setAside.length,0,'nothing to set it aside against');
 ok(og.source&&!og.source.official&&og.source.url===G.old.url,'what was read is shown, as not official');
 const oc=route(old.rep,FULL).conditionsLive.find(k=>k.id==='gate-'+og.claimId);ok(oc.status==='to_check'&&/现行官方规则还没有核对/.test(oc.notes.join(' ')),'and the condition says so');
 const ovf=old.rep.verifyFirst;ok(ovf.from==='gate'&&/経営・管理/.test(ovf.unknown)&&/先找到/.test(ovf.action),'with no usable diagnosis, the gate comes first: find the current official text, then confirm');
 eq(ovf.steps.length,PERSON.length,'one step per condition to confirm');ok(ovf.outcomes.some(o=>o.effect==='switch'&&o.routes.length>1),'and which routes to prefer if one cannot be met');
 ok(others(old.rep).every(x=>!(x.gates??[]).length),'other routes unaffected here too');

 // ——— scenario: an effective date the page does not state ———
 const fg=await runCase('forged');
 const fgg=route(fg.rep,FULL).gates[0];eq(fgg.effectiveFrom,null,'a date not written on the page is not taken');eq(fgg.currency,'unconfirmed','without a date written on the official page, the rule is not taken as current');
 ok(/没有写明这条规定从何时起施行/.test(route(fg.rep,FULL).conditionsLive.find(k=>k.id==='gate-'+fgg.claimId).notes.join(' ')),'and the condition says why');
 ok(fg.rep.evidence.some(e=>e.url===G.cur.url&&e.notes.includes('页面上找不到模型给出的生效日期，没有采用。')),'the refusal is noted on the source');
 ok(!fg.rep.evidence.find(e=>e.url===G.old.url).superseded,'without a stated effective date nothing is set aside as an earlier version');

 // ——— several routes share one gate: one claim, one search; gates take at most half of the searches ———
 const many=await runCase('many',{maxSearches:4});
 const sharedClaims=many.rep.claims.filter(x=>x.gate?.rule===SHARED_RULE);eq(sharedClaims.length,1,'a rule shared by three routes is one claim');eq(sharedClaims[0].gate.branchIds.length,3,'naming all three branches');
 eq(many.searches.filter(q=>q===SHARED_QUERY).length,1,'searched once');ok(many.searches.includes(GATE_QUERY),'the startup gate is still searched');
 eq(many.searches.length,4,'four searches in all');eq(many.searches.filter(q=>q===SHARED_QUERY||q===GATE_QUERY).length,2,'gates take half of them; the rest go to the routes\' own claims');
 const withShared=many.rep.candidates.filter(x=>(x.gates??[]).some(g=>g.rule===SHARED_RULE)).map(x=>x.title.slice(0,8));eq(withShared.length,3,'each of the three routes shows the shared gate ('+withShared.join('、')+')');
 ok(many.rep.candidates.filter(x=>!x.title.startsWith(FULL)).every(x=>!(x.gates??[]).some(g=>g.rule===GATE_RULE)),'経営・管理 still shows only on the route that depends on it');

 // ——— the startup route merged into another: its gate is shown there for information, not counted ———
 const mg=await runCase('merged');const side=route(mg.rep,'主业求稳');
 ok(side&&(side.gates??[]).length===1&&side.gates[0].inherited,'the merged branch\'s gate is shown on the route it was merged into, marked as inherited');
 ok(!side.conditionsLive.some(k=>String(k.id).startsWith('gate-')),'and not counted among that route\'s conditions');

 // ——— one search allowed: B-T06's failure mode ———
 const one=await runCase('limit',{maxSearches:1});
 eq(one.searches,[GATE_QUERY],'with a single search, the gate is the one searched');

 console.log(JSON.stringify({passed:true,checks,scenarios:['current','old','forged','many','merged','limit'],realProviderCalls:0,networkRequests:0}));
}finally{for(const h of hosts)h.cleanup();}
