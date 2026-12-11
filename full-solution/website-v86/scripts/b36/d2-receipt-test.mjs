// v3 D2 B08 结果与修订 (2026-11-14): receipts and local re-evaluation. A receipt — a written reply, an approval, a
// payment, a decision that actually came back — is recorded and linked to the claims it bears on; its effect is
// recomputed locally (no model call) and shown first; adopting it, which only the person does, freezes a new decision
// package next to the old one. A preview that no longer holds is refused; an adopted receipt cannot be withdrawn.
// In-memory database, synthetic clock, synthetic model / search / pages; no network, no real model.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-14T05:00:00Z');const clock={now:()=>t};
const calls={};
const caller=async body=>{
 const name=body.text?.format?.name;calls[name]=(calls[name]??0)+1;const input=JSON.parse(body.input.at(-1).content);
 const out=(()=>{switch(name){
  case 'explore_understand':return{title:'研究和自动化之后的方向',items:[{text:'做过研究',kind:'fact',source_type:'user',quote:'研究和自动化都做过',material_id:null,important:true}],
   decide:'接下来走哪条路',hard_constraints:[],compare:['收入','时间'],
   missing:[{text:'毕业后多久必须有收入',critical:true,why:'决定能不能先做没有收入的项目',assumption:'半年内需要稳定收入'},{text:'每周可投入时间',critical:false,why:'影响周期',assumption:'按每周 10 小时'}],
   constraint_suggestions:[{kind:'budget_max',label:'最多花 5 万日元',amount:50000,currency:'JPY',hours:null,date:null,per:null,requirement:null,tag:null},{kind:'deadline',label:'2027 年底前要定下来',amount:null,currency:null,hours:null,date:'2027-12-31',per:null,requirement:null,tag:null},
    // a number the person never said: not adopted without asking
    {kind:'income_floor',label:'每月收入至少 30 万日元',amount:300000,currency:'JPY',hours:null,date:null,per:'month',requirement:null,tag:null}]};
  case 'explore_dimensions':return{goal_hypotheses:[{goal:'就业',values:'稳定',would_mean:'找研究岗'},{goal:'自动化服务',values:'收入',would_mean:'接小项目'}],dimensions:[{name:'科研就业',why:'已有经历'},{name:'自动化服务',why:'已帮朋友做过'}],probes:[{action:'问一位研究室前辈招聘情况',reversible:true,cost:'低',tells_apart:[0,1]}]};
  case 'explore_branches':return{branches:Array.from({length:input.count},(_,i)=>({title:'路线'+i+'-'+(input.focus?.[0]??'x'),hypothesis:'假设'+i,mechanism:'机制'+i+'-'+Math.random().toString(36).slice(2,8),key_resources:'资源'+i,tradeoff:'取舍'+i,premise:'前提'+i,dimension:(input.focus?.[0])??'科研就业',questions:['问题'+i]}))};
  case 'explore_screen':return{results:input.branches.map(b=>({branch_id:b.id,verdict:'keep',fit:2,reason:'相关'}))};
  case 'explore_queries':return{items:input.branches.map((b,i)=>({branch_id:b.id,claims:[{text:'主张'+i,conditions:'日本',query:'q-'+i}]}))};
  case 'explore_verify':return{results:input.claims.flatMap(cl=>cl.pages.map(p=>({evidence_id:p.evidence_id,verdict:'supports',directness:'direct',boundary:'日本',date:null,excerpt:'这一方向的入门门槛主要是作品和面试表现',reprint_of:null})))};
  case 'explore_plans':return{plans:input.branches.map((b,n)=>({branch_id:b.id,title:'候选'+b.title,summary:'概要'+n,why_fits:'因为本人说过“研究和自动化都做过”',premises:['前提'+n],
   needs:{cost_min:0,cost_max:10000,currency:'JPY',weekly_hours_min:4,weekly_hours_max:8,earliest_done:'2027-06-30',income_min:null,income_max:null,income_per:'month',requires:[],tags:[],reversibility:'easy',months_min:3,months_max:6},
   entry_conditions:['作品'],dependencies:[],risks:['风险'+n],counterexamples:['反例'+n],unknowns:['未知'+n],failure_conditions:['三个月没有反馈'],
   first_validation:{action:'约两位从业者各聊 30 分钟并记录门槛',why:'成本最低',inputs:['联系人'],artifact:'一页访谈记录',done_when:'两次访谈都记录了门槛',exit_when:'两周约不到人',minutes:120,cost:'几乎为零'},fallback:'先保留现状'}))};
  // S04 + S12: five hypotheses (one too many), a must-fix point on a checked claim, one on an id that does not exist,
  // an eligibility point blamed on effort, one on the person's own words; a case on a read source, one on a made-up id
  case 'explore_diagnose':{const cl=input.claims[0]?.id??'none',src=input.sources[0]?.evidence_id;
   return{main:'卡在入门作品还不够',bottlenecks:[
    {text:'入门作品还不够',type:'capability',status:'must',explanations:['作品太少','作品方向不对'],test:'拿两份作品请从业者看',changes:'第一步先做作品',basis_claim_ids:[cl]},
    {text:'不知道哪家公司会要',type:'information',status:'must',explanations:['还没问过'],test:'问两家',changes:'先问还是先做',basis_claim_ids:['nope-1']},
    {text:'申请资格要求硕士学历',type:'capability',status:'optional',explanations:['本人不够努力','学历门槛本身'],test:'查两家的招聘要求',changes:'是否换路线',basis_claim_ids:[]},
    {text:'做过的研究还没有整理成作品',type:'information',status:'must',explanations:['没时间整理'],test:'列一页经历',changes:'先整理经历',basis_claim_ids:['s1']},
    {text:'第五个假说',type:'information',status:'optional',explanations:['多余'],test:'多余',changes:'多余',basis_claim_ids:[]}],
    cases:input.cases_allowed?[{evidence_ids:[src],episode:'一位研究助理转做自动化',conditions:['手上有作品'],actions:['先接小项目'],result:'页面说入门门槛主要是作品和面试表现，照做就能成功',causal_limits:['只有一页的说法'],transferable_if:['本人也有作品'],unknowns:['当时的成本']},
     {evidence_ids:['not-read-1'],episode:'编造的案例',conditions:['x'],actions:['y'],result:'z',causal_limits:['w'],transferable_if:['v'],unknowns:[]}]:[]};}
  case 'explore_review':return{decisions:input.candidates.map(x=>({branch_id:x.id,action:'keep',into:null,reason:'保留'})),conflicts:[]};
 }throw new Error('unexpected model call '+name);})();
 return reply(out);
};
// even-numbered queries find a page, odd ones find nothing: some claims are supported, some stay unchecked
const search=async(c,q)=>{const n=Number(String(q.query).replace(/\D/g,'')||0);return n%2?[]:[{url:`https://site${n}.example.org/p`,title:'页面',snippet:''}];};
const fetcher=async()=>new Response('<html><body><p>这一方向的入门门槛主要是作品和面试表现。</p></body></html>',{status:200,headers:{'content-type':'text/html; charset=utf-8'}});
const h=await createUnifiedHost({owner:'rc-a',clock,deps:{caller,search,fetch:fetcher}});
const PRICE={model:'synthetic-test-model',currency:'USD',inputPerMillion:1_000_000,cachedInputPerMillion:null,outputPerMillion:2_000_000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-14'};
const settle=async(max=600)=>{for(let i=0;i<max;i++){const x=await h.tick({maxSlices:1});if(!x.length){if(!Number(h.sql.prepare("SELECT COUNT(*) n FROM u_jobs WHERE state IN ('queued','running')").get().n))break;t+=15_000;}}};
const START='研究和自动化都做过，想知道接下来怎么走。';
const code=x=>x.body?.error?.code;
try{
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[PRICE]}});
 const c1=await h.ok('POST','/cases',{title:'回执',goal:''});
 const run=(await h.ok('POST','/explorations',{caseId:c1.case.id,statement:START,avoid:[],resources:'',requested:10,mode:'continue'},{idem:'rc-run-0001'})).run.id;
 // before delivery nothing can be recorded
 eq(code(await h.http('POST',`/explorations/${run}/receipts`,{kind:'other',summary:'太早了',receivedAt:'2026-11-13',links:[{claimId:'x',effect:'supports'}]},{idem:'rc-early-01'})),'STATE_CONFLICT','no receipt before a package is delivered');
 await settle();
 const R_=`/explorations/${run}`;
 let rep=await h.ok('GET',R_+'/report');
 ok(rep.package,'the run delivered a package ('+rep.run.state+')');const pkg0=rep.package.id;
 eq([rep.receipts,rep.packages.map(p=>p.id)],[[],[pkg0]],'no receipts yet, one package');
 const live=rep.candidates.filter(c=>!c.mergedInto&&!c.dropped);
 // S: a supported claim of a recommended route, so that refuting it puts it among the open points
 const onRec=id=>rep.package.candidates.some(r=>rep.candidates.find(c=>c.id===r)?.claimIds.includes(id));
 const U=rep.claims.find(x=>x.status==='unverified'&&live.some(c=>c.claimIds.includes(x.id))),S=rep.claims.find(x=>x.status==='supported'&&onRec(x.id))??rep.claims.find(x=>x.status==='supported');
 ok(S&&onRec(S.id),'the refuted claim belongs to a recommended route');
 ok(U&&S,'an unchecked claim on a live route, and a supported claim');
 const R=live.find(c=>c.claimIds.includes(U.id));const coverage0=Object.fromEntries(rep.candidates.map(c=>[c.id,c.evidenceCoverage]));
 const callsBefore=JSON.stringify(calls);
 // ——— refused input ———
 const base={kind:'written_reply',summary:'对方书面确认试点预算，验收后付款。',receivedAt:'2026-11-13'};
 eq(code(await h.http('POST',R_+'/receipts',{...base,links:[{claimId:'nope',effect:'supports'}]},{idem:'rc-bad-0001'})),'VALIDATION_FAILED','a claim of no such run is refused');
 eq(code(await h.http('POST',R_+'/receipts',{...base,links:[{claimId:U.id,effect:'supports'},{claimId:U.id,effect:'contradicts'}]},{idem:'rc-bad-0002'})),'VALIDATION_FAILED','one link per claim');
 eq(code(await h.http('POST',R_+'/receipts',{...base,receivedAt:'13/11/2026',links:[{claimId:U.id,effect:'supports'}]},{idem:'rc-bad-0003'})),'VALIDATION_FAILED','the date as YYYY-MM-DD');
 eq(code(await h.http('POST',R_+'/receipts',{...base,links:[]},{idem:'rc-bad-0004'})),'VALIDATION_FAILED','at least one linked claim');
 // ——— record: the effect is shown, nothing moves ———
 const body={...base,links:[{claimId:U.id,effect:'supports'},{claimId:S.id,effect:'contradicts'}]};
 const p1=await h.ok('POST',R_+'/receipts',body,{idem:'rc-rec-0001'});
 eq((await h.ok('POST',R_+'/receipts',body,{idem:'rc-rec-0001'})).receipt.id,p1.receipt.id,'same key → the same receipt');
 eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='exploration_receipt'").get().n),1,'one receipt stored');
 eq([p1.receipt.status,p1.applicable,/^[a-f0-9]{64}$/.test(p1.scopeHash),p1.basePackageId],['recorded',true,true,pkg0],'recorded, adoptable, with a fingerprint of what it changes');
 const ch=Object.fromEntries(p1.effect.claims.map(x=>[x.id,[x.before,x.after]]));
 eq(ch[U.id],['unverified','supported'],'a confirming receipt makes an unchecked claim supported');
 eq(ch[S.id],['supported','contradicted'],'a refuting receipt makes a supported claim contradicted');
 const rr=p1.effect.routes.find(x=>x.id===R.id);ok(rr&&rr.coverageAfter>rr.coverageBefore,'the route resting on the confirmed claim gains coverage ('+JSON.stringify(rr)+')');
 eq(p1.effect.routes.length+p1.effect.unchangedRoutes,rep.candidates.filter(c=>!c.mergedInto).length,'every route is either recomputed or said to be unaffected');
 ok(!('after' in p1.effect),'only what changes is sent');
 ok(Array.isArray(p1.remaining)&&!p1.remaining.includes('未核对的主张：'+U.text),'the preview lists what stays open — without the claim the receipt confirms');
 ok(p1.remaining.includes('有反证的主张：'+S.text)&&!p1.remaining.includes('未核对的主张：'+S.text),'and with the recommended route\'s claim it refutes, named as refuted');
 rep=await h.ok('GET',R_+'/report');
 eq([rep.package.id,rep.claims.find(x=>x.id===U.id).status],[pkg0,'unverified'],'recording alone changes no package and no claim');
 eq(rep.receipts.map(x=>[x.id,x.status]),[[p1.receipt.id,'recorded']],'the report lists the receipt as not adopted yet');
 // ——— adopt ———
 eq(code(await h.http('POST',R_+'/receipts/'+p1.receipt.id+'/apply',{scopeHash:'0'.repeat(64)},{idem:'rc-apply-bad1'})),'VERSION_CONFLICT','a preview that does not match is refused');
 eq(code(await h.http('POST',R_+'/receipts/'+p1.receipt.id+'/apply',{scopeHash:p1.scopeHash})),'VALIDATION_FAILED','adopting needs an idempotency key');
 const a1=await h.ok('POST',R_+'/receipts/'+p1.receipt.id+'/apply',{scopeHash:p1.scopeHash},{idem:'rc-apply-0001'});
 ok(a1.packageId&&a1.packageId!==pkg0&&a1.basePackageId===pkg0,'a new package next to the old one');
 eq((await h.ok('POST',R_+'/receipts/'+p1.receipt.id+'/apply',{scopeHash:p1.scopeHash},{idem:'rc-apply-0001'})).packageId,a1.packageId,'same key → the same result');
 eq(code(await h.http('POST',R_+'/receipts/'+p1.receipt.id+'/apply',{scopeHash:p1.scopeHash},{idem:'rc-apply-0002'})),'STATE_CONFLICT','adopting twice is refused');
 rep=await h.ok('GET',R_+'/report');
 eq([rep.package.id,rep.package.receiptRevision,rep.package.receipt.basePackageId],[a1.packageId,1,pkg0],'the run now shows the new package, which says what it came from');
 eq(rep.package.diffFrom,null,'a first-round package had no revision diff, and the receipt does not invent one');
 eq(rep.package.receipt.id,p1.receipt.id,'and which receipt');
 const u1=rep.claims.find(x=>x.id===U.id);eq([u1.status,u1.receiptIds],['supported',[p1.receipt.id]],'the confirmed claim, with the receipt it rests on');
 const s1=rep.claims.find(x=>x.id===S.id);eq([s1.status,s1.conflict,s1.note],['contradicted',true,'来源相互矛盾：支持和反对的证据都保留。'],'the refuted claim keeps both sides: its web source and the refuting receipt');
 eq(rep.packages.map(p=>[p.id,p.receiptRevision]),[[pkg0,0],[a1.packageId,1]],'both packages are listed, oldest first');
 const oldPkg=(await h.ok('GET',R_+'/packages/'+pkg0)).package;eq(oldPkg.id,pkg0,'an earlier package can still be read');
 const dl=await h.http('GET',R_+'/packages/'+pkg0+'/download');eq(dl.status,200);ok(/attachment; filename="decision-package-.*-r0\.json"/.test(dl.headers.get('content-disposition')),'and downloaded as it was frozen');
 const dlBody=dl.body instanceof Uint8Array||dl.body instanceof ArrayBuffer?JSON.parse(new TextDecoder().decode(dl.body)):typeof dl.body==='string'?JSON.parse(dl.body):dl.body;eq(dlBody.contentHash,oldPkg.contentHash,'the download is that package');
 eq(oldPkg.frozen.candidates.find(x=>x.id===R.id)?.evidenceCoverage,coverage0[R.id],'the old package keeps the coverage it was frozen with');
 eq(oldPkg.receipt,undefined,'and was not rewritten');
 eq(rep.package.frozen.candidates.find(x=>x.id===R.id)?.evidenceCoverage,rr.coverageAfter,'the new one has the recomputed coverage');
 ok(!rep.package.unknowns.includes('未核对的主张：'+U.text),'the claim now confirmed is no longer listed as unchecked');
 for(const c of rep.candidates)if(!p1.effect.routes.some(x=>x.id===c.id))eq(c.evidenceCoverage,coverage0[c.id],'a route the receipt does not bear on is untouched');
 eq(rep.receipts.find(x=>x.id===p1.receipt.id).status,'applied','the receipt is adopted');
 eq(JSON.stringify(calls),callsBefore,'no model call was made for any of it');
 // ——— withdraw ———
 eq(code(await h.http('POST',R_+'/receipts/'+p1.receipt.id+'/withdraw',{})),'STATE_CONFLICT','an adopted receipt cannot be withdrawn');
 const p2=await h.ok('POST',R_+'/receipts',{...base,summary:'第二条书面回复',links:[{claimId:U.id,effect:'supports'}]},{idem:'rc-rec-0002'});
 eq(p2.effect.claims.map(x=>[x.before,x.after]),[['supported','verified']],'two separate receipts are two independent sources');
 eq((await h.ok('POST',R_+'/receipts/'+p2.receipt.id+'/withdraw',{})).receipt.status,'withdrawn','a receipt not adopted can be withdrawn');
 eq(code(await h.http('POST',R_+'/receipts/'+p2.receipt.id+'/apply',{scopeHash:p2.scopeHash},{idem:'rc-apply-w002'})),'STATE_CONFLICT','and then cannot be adopted');
 eq((await h.ok('GET',R_+'/receipts/'+p2.receipt.id+'/preview')).applicable,false,'its preview says so');
 // ——— a preview made before another receipt was adopted no longer holds ———
 const p3=await h.ok('POST',R_+'/receipts',{kind:'decision',summary:'对方决定先做小规模试点。',receivedAt:'2026-11-14',links:[{claimId:S.id,effect:'supports'}]},{idem:'rc-rec-0003'});
 const p4=await h.ok('POST',R_+'/receipts',{kind:'payment',summary:'首笔款项已到账。',receivedAt:'2026-11-14',links:[{claimId:U.id,effect:'supports'}]},{idem:'rc-rec-0004'});
 const a4=await h.ok('POST',R_+'/receipts/'+p4.receipt.id+'/apply',{scopeHash:p4.scopeHash},{idem:'rc-apply-0004'});
 eq(code(await h.http('POST',R_+'/receipts/'+p3.receipt.id+'/apply',{scopeHash:p3.scopeHash},{idem:'rc-apply-0003a'})),'VERSION_CONFLICT','after another receipt was adopted, the earlier preview has to be looked at again');
 const p3b=await h.ok('GET',R_+'/receipts/'+p3.receipt.id+'/preview');ok(p3b.scopeHash!==p3.scopeHash&&p3b.basePackageId===a4.packageId,'the new preview starts from the newest package');
 const a3=await h.ok('POST',R_+'/receipts/'+p3.receipt.id+'/apply',{scopeHash:p3b.scopeHash},{idem:'rc-apply-0003b'});
 rep=await h.ok('GET',R_+'/report');
 eq(rep.packages.map(p=>p.id),[pkg0,a1.packageId,a4.packageId,a3.packageId],'every adopted receipt left its own package');
 eq([rep.package.id,rep.package.receiptRevision],[a3.packageId,3],'the newest is current');
 eq(new Set(rep.packages.map(p=>p.contentHash)).size,4,'each with its own fingerprint');
 // ——— export and the guide carry the current package ———
 const ex=await h.ok('POST',R_+'/export',{},{idem:'rc-export-0001'});const md=new TextDecoder().decode((await h.http('GET',ex.export.url.replace('/api/v2',''))).body);
 ok(md.includes('## 回执与修订')&&md.includes('回执修订 3')&&md.includes('对方决定先做小规模试点。'),'the Markdown package says which receipt it was frozen with');
 const gp=await h.ok('POST','/guidance/from-candidate',{candidateId:R.id,confirm:false});eq(gp.preview.sources.packageId,a3.packageId,'turning a route into a plan carries the current package');
 // ——— B07: two-phase handoff — the preview's fingerprint must still hold when confirming ———
 const hp=await h.ok('POST','/guidance/from-candidate/preview',{candidateId:R.id});
 ok(/^[a-f0-9]{64}$/.test(hp.preview.scopeHash)&&hp.created===false,'the handoff preview has a fingerprint and creates nothing');
 eq(code(await h.http('POST','/guidance/from-candidate/commit',{candidateId:R.id,include:{generate:false}},{idem:'rc-hand-0000'})),'VALIDATION_FAILED','confirming needs the preview');
 eq(code(await h.http('POST','/guidance/from-candidate/commit',{candidateId:R.id,scopeHash:hp.preview.scopeHash,include:{generate:false}})),'VALIDATION_FAILED','and an idempotency key');
 const p5=await h.ok('POST',R_+'/receipts',{kind:'other',summary:'第五条：对方又补了一封确认信。',receivedAt:'2026-11-14',links:[{claimId:S.id,effect:'supports'}]},{idem:'rc-rec-0005'});
 const a5=await h.ok('POST',R_+'/receipts/'+p5.receipt.id+'/apply',{scopeHash:p5.scopeHash},{idem:'rc-apply-0005'});
 eq(code(await h.http('POST','/guidance/from-candidate/commit',{candidateId:R.id,scopeHash:hp.preview.scopeHash,include:{generate:false}},{idem:'rc-hand-0001'})),'VERSION_CONFLICT','after a receipt was adopted, the earlier handoff preview no longer holds');
 const hp2=await h.ok('POST','/guidance/from-candidate/preview',{candidateId:R.id});ok(hp2.preview.scopeHash!==hp.preview.scopeHash&&hp2.preview.sources.packageId===a5.packageId,'the new preview points at the newest package');
 const hc=await h.ok('POST','/guidance/from-candidate/commit',{candidateId:R.id,scopeHash:hp2.preview.scopeHash,include:{generate:false}},{idem:'rc-hand-0002'});
 eq((await h.ok('POST','/guidance/from-candidate/commit',{candidateId:R.id,scopeHash:hp2.preview.scopeHash,include:{generate:false}},{idem:'rc-hand-0002'})).plan.id,hc.plan.id,'same key → the same plan');
 eq((await h.ok('GET','/guidance/'+hc.plan.id)).plan.source.packageId,a5.packageId,'the plan records the package it was made from');
 // ——— another account ———
 eq(code(await h.http('GET',R_+'/receipts',undefined,{owner:'rc-b'})),'NOT_FOUND','another account cannot list them');
 eq(code(await h.http('GET',R_+'/receipts/'+p1.receipt.id+'/preview',undefined,{owner:'rc-b'})),'NOT_FOUND','nor preview one');
 eq(code(await h.http('POST',R_+'/receipts/'+p3.receipt.id+'/withdraw',{},{owner:'rc-b'})),'NOT_FOUND','nor withdraw one');
 eq(code(await h.http('GET',R_+'/packages/'+pkg0,undefined,{owner:'rc-b'})),'NOT_FOUND','nor read a package');
 eq(code(await h.http('GET',R_+'/packages/'+pkg0+'/download',undefined,{owner:'rc-b'})),'NOT_FOUND','nor download one');
 // the not-found message in English names the thing in English (D2 review)
 {const {translateText}=await import('../../lib/i18n/core.ts');const {CATALOG}=await import('../../lib/i18n/catalog.ts');const en=m=>translateText(CATALOG,'en',m);
  const m=(await h.http('GET',R_+'/receipts/nope-0001/preview')).body.error.message;eq(en(m),'This receipt does not exist, or is not in this account.','an English not-found message (the page translates the server text)');
  const m2=(await h.http('GET',R_+'/packages/nope-0001')).body.error.message;eq(en(m2),'This decision package does not exist, or is not in this account.','for a package too');
  eq(en('卡点诊断：4 个卡点假说，1 个案例（只用读到原文的 1 个来源）。'),'Bottleneck diagnosis: 4 hypotheses, 1 case (using only the 1 source read in the original).','counts in English take their plural form');}
 eq(code(await h.http('POST',R_+'/receipts',{...base,receivedAt:'2026-02-31',links:[{claimId:U.id,effect:'supports'}]},{idem:'rc-bad-date1'})),'VALIDATION_FAILED','a date that does not exist');
 eq(code(await h.http('POST',R_+'/receipts',{...base,receivedAt:'2026-12-31',links:[{claimId:U.id,effect:'supports'}]},{idem:'rc-bad-date2'})),'VALIDATION_FAILED','a date in the future');
 // ——— a write that loses a race changes nothing (D2 review: a batch used to keep its other updates) ———
 for(const mode of ['withdraw','runbump']){
  const px=await h.ok('POST',R_+'/receipts',{kind:'other',summary:'竞争测试：'+mode,receivedAt:'2026-11-14',links:[{claimId:U.id,effect:'contradicts'}]},{idem:'rc-race-'+mode});
  const row=id=>h.sql.prepare('SELECT version,state,data FROM u_records WHERE id=?').get(id);
  const before={run:row(run),claim:row(U.id),pkgs:Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='decision_package'").get().n)};
  let fired=false;h.faults.beforeBatch=async ss=>{if(fired||!ss.some(s=>s.v?.includes?.('exploration.receipt.apply')))return;fired=true;
   if(mode==='withdraw')h.sql.prepare("UPDATE u_records SET version=version+1,state='withdrawn',data=json_set(data,'$.status','withdrawn') WHERE id=?").run(px.receipt.id);
   else h.sql.prepare('UPDATE u_records SET version=version+1 WHERE id=?').run(run);};
  eq(code(await h.http('POST',R_+'/receipts/'+px.receipt.id+'/apply',{scopeHash:px.scopeHash},{idem:'rc-race-apply-'+mode})),'VERSION_CONFLICT',mode+': the adoption that lost the race is refused');
  h.faults.beforeBatch=null;ok(fired,mode+': the race happened');
  eq(JSON.parse(row(run).data).packageId,JSON.parse(before.run.data).packageId,mode+': the run still points at the package it had');
  eq(row(U.id).data,before.claim.data,mode+': the claim is unchanged');
  eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='decision_package'").get().n),before.pkgs,mode+': no package was created');
  ok((await h.ok('GET',R_+'/report')).package?.id===JSON.parse(before.run.data).packageId,mode+': the report still shows its package');
  if(mode==='runbump'){const again=await h.ok('GET',R_+'/receipts/'+px.receipt.id+'/preview');ok(again.applicable,'after the lost race the receipt can be looked at again');
   const ax=await h.ok('POST',R_+'/receipts/'+px.receipt.id+'/apply',{scopeHash:again.scopeHash},{idem:'rc-race-apply-again'});ok(ax.packageId,'and adopted');}
  else eq(JSON.parse(row(px.receipt.id).data).status,'withdrawn','withdraw: the concurrent withdrawal stands');
 }
 // ——— twin requests with one key in one clock tick: one adoption, one package (second review) ———
 {const px=await h.ok('POST',R_+'/receipts',{kind:'other',summary:'双击测试',receivedAt:'2026-11-14',links:[{claimId:U.id,effect:'supports'}]},{idem:'rc-twin-rec'});
  const pkgs=()=>Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='decision_package'").get().n);const n0=pkgs();
  const [t1,t2]=await Promise.all([1,2].map(()=>h.http('POST',R_+'/receipts/'+px.receipt.id+'/apply',{scopeHash:px.scopeHash},{idem:'rc-twin-apply'})));
  eq([t1.status,t2.status],[200,200],'both twins are answered');eq(t1.body.data.packageId,t2.body.data.packageId,'with the same package');eq(pkgs(),n0+1,'and only one package was made');}
 // ——— B07: the route and its package are checked again inside the write ———
 {const hp=await h.ok('POST','/guidance/from-candidate/preview',{candidateId:R.id});const plans=()=>Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='guidance_plan'").get().n);const n0=plans();
  let fired=false;h.faults.beforeBatch=async ss=>{if(fired||!ss.some(s=>s.v?.includes?.('plan.create')))return;fired=true;h.sql.prepare('UPDATE u_records SET version=version+1 WHERE id=?').run(R.id);};
  eq(code(await h.http('POST','/guidance/from-candidate/commit',{candidateId:R.id,scopeHash:hp.preview.scopeHash,include:{generate:false}},{idem:'rc-hand-race'})),'VERSION_CONFLICT','a route changed between the check and the write is caught in the write');
  h.faults.beforeBatch=null;ok(fired,'the race happened');eq(plans(),n0,'and no plan was made');
  eq(code(await h.http('POST','/guidance/from-candidate',{candidateId:R.id,confirm:true,scopeHash:hp.preview.scopeHash,include:{generate:false}})),'VALIDATION_FAILED','confirming on the old route needs a key too');}
 // ——— the rule on its own ———
 {const {receiptEffect}=await import('../../lib/unified/receipt-logic.ts');
  const web={id:'e1',url:'https://a.example.org/x',excerpt:'入门门槛主要是作品',stance:'supports',access:'ok',checked:true,stale:false,reprintOf:null,directness:'direct'};
  const claims=[{id:'c1',text:'甲',status:'supported',evidence:[web]},{id:'c2',text:'乙',status:'unverified',evidence:[]}];
  const routes=[{id:'r1',title:'一',claimIds:['c1','c2'],evidenceCoverage:0.5,dropped:false},{id:'r2',title:'二',claimIds:['c2'],evidenceCoverage:0,dropped:true}];
  const e=receiptEffect(claims,routes,[{id:'k1',data:{summary:'书面确认',links:[{claimId:'c1',effect:'supports'}],status:'recorded'}},{id:'k2',data:{summary:'已撤回',links:[{claimId:'c2',effect:'supports'}],status:'withdrawn'}}]);
  eq(e.claims,[{id:'c1',text:'甲',before:'supported',after:'verified'}],'a receipt plus a web source → two independent sources; a withdrawn receipt counts for nothing');
  eq([e.routes.map(r=>[r.id,r.coverageBefore,r.coverageAfter]),e.unchangedRoutes],[[['r1',0.5,0.5]],1],'the route on it is recomputed; a route resting on no changed claim is not');
  eq(e.after.c1,{status:'verified',conflict:false,independent:2},'with the claim\'s full standing');
  const e2=receiptEffect(claims,routes,[{id:'k3',data:{summary:'书面否定',links:[{claimId:'c2',effect:'contradicts'}],status:'recorded'}}]);
  eq(e2.routes.map(r=>[r.id,r.dropped,r.coverageAfter]),[['r1',false,1],['r2',true,1]],'a dropped route resting on a changed claim is recomputed too');}
 console.log(JSON.stringify({passed:true,checks,modelCalls:calls,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
