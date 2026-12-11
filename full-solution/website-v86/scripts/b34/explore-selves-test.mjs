// 破局AI的分身 (2026-11-12 续十): talking to one self of a delivered exploration and the round table of the delivered
// selves, on the real /api/v2 handler and job runner, with an in-memory database, a synthetic clock, a synthetic model,
// synthetic search and synthetic pages. No network, no real model.
//  - Talk: only after the run ended; one call per question through the money ledger; the model gets this route, the
//    person's situation, only the sources checked against their original, the last turns and the question; a basis that
//    points nowhere is dropped and said; "verified" without a checked direct source gets a note; a merged self is
//    closed; one question at a time; same key → same talk; malformed output twice → failed, not resent.
//  - Round table: only after delivery; seats = delivered selves that passed the hard constraints, rank order, ≤6; one
//    opening call per seat (≤4 at a time), then one reply call; targets outside the table and replies to challenges
//    that were never made are dropped and said; a provider failure mid-way ends it as partial without the reply round.
//  - No AI, no price: refused before anything is created. Sample space: fixed sample text, no ledger. Other accounts
//    see nothing. Import stops a queued talk. Pages render in Chinese and English without Chinese interface text.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from './unified-host.mjs';
const {translateText}=await import('../../lib/i18n/core.ts');const {CATALOG}=await import('../../lib/i18n/catalog.ts');
const EN=m=>translateText(CATALOG,'en',m);

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-12T05:00:00Z');const clock={now:()=>t};
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};

function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let x=Math.imul(seed^seed>>>15,1|seed);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296;};}
const POOL='天地人和日月山水风云花草树木江河湖海春夏秋冬东西南北上下左右前后大小多少长短高低远近新旧黑白红黄蓝绿金银铜铁石土火光电声色香味心手口耳目足头身衣食住行车船马牛羊鸡鱼鸟虫书画琴棋诗酒茶米面油盐糖果豆瓜菜肉蛋奶门窗桌椅床灯笔纸墨砚刀剑弓箭旗鼓钟铃';
const r=rng(11);const words=n=>Array.from({length:n},()=>POOL[Math.floor(r()*POOL.length)]).join('');
const PAGE='公开资料显示，这一方向的入门门槛主要是作品和面试表现，没有硬性的学历要求。';
const st={names:{},talkInputs:[],openInputs:[],replyInputs:[],systems:{},openCount:0,throwOpenAt:null,rateOpenAt:null,rateTalk:0,badTalk:false,firstSeat:null};
const {ApiError}=await import('../../lib/server/store.ts');const rate=()=>new ApiError(429,'provider_rate','模型服务正受限（测试）');
const caller=async body=>{
 const name=body.text?.format?.name;st.names[name]=(st.names[name]??0)+1;st.systems[name]=body.input[0].content;
 const input=JSON.parse(body.input.at(-1).content);
 const out=(()=>{switch(name){
  case 'explore_understand':return{title:'运营转数据分析',items:[{text:'做了三年运营',kind:'fact',source_type:'user',quote:'我做了三年运营',material_id:null,important:true},{text:'想转到数据分析',kind:'preference',source_type:'user',quote:'想转到数据分析',material_id:null,important:true}],
   decide:'是否转到数据分析',hard_constraints:[],compare:['时间'],missing:[{text:'每周可投入时间',critical:false,why:'影响周期',assumption:'按每周 8 小时'}],constraint_suggestions:[]};
  case 'explore_dimensions':return{goal_hypotheses:[{goal:'转岗',values:'成长',would_mean:'补技术'},{goal:'留任',values:'稳定',would_mean:'不变'}],dimensions:[{name:'留任调整',why:'风险低'},{name:'同行转岗',why:'可迁移'},{name:'学习后转',why:'补基础'}],probes:[{action:'约前辈聊 30 分钟',reversible:true,cost:'低',tells_apart:[0,1]}]};
  case 'explore_branches':return{branches:Array.from({length:input.count},(_,i)=>({title:'路线'+words(5),hypothesis:'假设'+words(20),mechanism:'机制'+words(30),key_resources:'资源'+words(20),tradeoff:'取舍'+words(18),premise:'前提'+words(18),dimension:(input.focus?.[0])??'留任调整',questions:['问题'+words(6)]}))};
  case 'explore_screen':return{results:input.branches.map(b=>({branch_id:b.id,verdict:'keep',fit:2,reason:'与目标相关'}))};
  case 'explore_queries':return{items:input.branches.map((b,i)=>({branch_id:b.id,claims:[{text:'主张'+i,conditions:'日本',query:'q-'+i}]}))};
  case 'explore_verify':return{results:input.claims.flatMap(cl=>cl.pages.map(p=>({evidence_id:p.evidence_id,verdict:'supports',directness:'direct',boundary:'日本',date:null,
   excerpt:/q-1$/.test(cl.query??'')||p.url.includes('site1.')?'学费约十万日元，三个月即可完成全部课程':'这一方向的入门门槛主要是作品和面试表现',reprint_of:null})))};
  case 'explore_plans':return{plans:input.branches.map((b,n)=>({branch_id:b.id,title:'候选'+b.title,summary:'概要'+n,why_fits:'因为本人说过“我做了三年运营”',premises:['前提'+n],
   needs:{cost_min:10000*n,cost_max:20000*(n+1),currency:'JPY',weekly_hours_min:4,weekly_hours_max:8,earliest_done:'2027-06-30',income_min:null,income_max:null,income_per:'month',requires:[],tags:[],reversibility:n%2?'easy':'partial',months_min:3,months_max:6+n},
   entry_conditions:['作品集'],dependencies:['先访谈'],risks:['风险'+n],counterexamples:['反例'+n],unknowns:['未知'+n],failure_conditions:['三个月没有反馈'],
   first_validation:{action:'约两位从业者各聊 30 分钟并记录门槛',why:'成本最低',inputs:['联系人'],artifact:'一页访谈记录',done_when:'两次访谈都记录了门槛',exit_when:'两周约不到人',minutes:120,cost:'几乎为零'},fallback:'退回留任调整'}))};
  case 'explore_diagnose':return{main:'主判断',bottlenecks:[{text:'还缺信息',type:'information',status:'insufficient',explanations:['解释一'],test:'检验一下',changes:'第一步',basis_claim_ids:[]}],cases:[]};
  case 'explore_review':{const cs=input.candidates;const from=cs.at(-1),into=cs.at(-2);return{decisions:cs.map(x=>from&&into&&x.id===from.id?{branch_id:x.id,action:'merge',into:into.id,reason:'与另一条实质相同'}:{branch_id:x.id,action:'keep',into:null,reason:'保留'}),conflicts:[]};}
  case 'explore_talk':{if(st.rateTalk>0){st.rateTalk--;throw rate();}st.talkInputs.push(input);if(st.badTalk)return{nonsense:true};
   const sit=input.person.situation[0]?.id;const ev=input.evidence[0]?.id;
   return{reply:/核实/.test(input.question)?'这条路已经核实可行，放心走。':'我是选了这条路的你：前三个月最难。',
    basis:[{kind:'route',ref:'risks',text:'主要风险'},{kind:'route',ref:'bogus_field',text:'x'},{kind:'person',ref:sit??'none',text:'做了三年运营'},{kind:'person',ref:'not-an-item',text:'x'},...(ev?[{kind:'evidence',ref:ev,text:'门槛'}]:[]),{kind:'evidence',ref:'ev-bogus',text:'x'}],
    unknowns:['公司是否支持'],check_next:'先约一位前辈'};}
  case 'explore_table_open':{st.openInputs.push(input);const n=st.openCount++;if(st.throwOpenAt!==null&&n===st.throwOpenAt)throw new Error('connection reset');if(st.rateOpenAt!==null&&n===st.rateOpenAt)throw rate();
   const me=input.you.id,others=input.others;
   return{stand:'理由'+me.slice(0,4),weak_spot:'弱点'+me.slice(0,4),challenge:{target_id:me===st.firstSeat?'not-at-table':others[0]?.id??null,text:'质疑'+me.slice(0,4)},concede:{target_id:others.at(-1)?.id??null,text:'认可'}};}
  case 'explore_table_reply':{st.replyInputs.push(input);const ch=input.challenges;
   return{replies:[...ch.map(c=>({route_id:c.route_id,to:c.from,text:'回应'+c.from.slice(0,4),concedes:true})),{route_id:ch[0].route_id,to:'nobody',text:'对不上',concedes:false},{route_id:ch[0].route_id,to:ch[0].from,text:'重复',concedes:false}],
    open_questions:[{text:'每周能固定拿出几个小时？',about_ids:[ch[0].route_id,'zzz']}]};}
 }throw new Error('unexpected model call '+name);})();
 return reply(out);
};
const search=async(c,q)=>[{url:`https://site${String(q.query).replace(/\D/g,'')||0}.example.org/p`,title:'页面',snippet:''}];
const fetcher=async url=>new Response(`<html><body><p>${PAGE}</p></body></html>`,{status:200,headers:{'content-type':'text/html; charset=utf-8'}});

const h=await createUnifiedHost({owner:'sf-a',clock,deps:{caller,search,fetch:fetcher}});
const PRICE={model:'synthetic-test-model',currency:'USD',inputPerMillion:1_000_000,cachedInputPerMillion:null,outputPerMillion:2_000_000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-12'};
const CONFIG={version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[PRICE]};
const drain=async(n=600)=>{for(let i=0;i<n;i++){const x=await h.tick({maxSlices:1});if(!x.length){t+=10_000;if(!(await h.tick({maxSlices:1})).length)break;}}};
const settle=async(max=400)=>{for(let i=0;i<max;i++){const x=await h.tick({maxSlices:1});if(!x.length){if(!Number(h.sql.prepare("SELECT COUNT(*) n FROM u_jobs WHERE state IN ('queued','running')").get().n))break;t+=15_000;}}};
const ledgerOf=run=>Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE run_id=?').get(run).n);
const records=kind=>Number(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE kind=?').get(kind).n);

try{
 await h.ok('PUT','/settings/budget',{version:0,config:CONFIG});
 const made=await h.ok('POST','/explorations/understand',{statement:'我做了三年运营，想转到数据分析。',requested:10},{idem:'sf-understand-1'});
 const runId=made.run.id;await drain();
 // a talk before the run has any route, and a table before delivery, are refused
 eq(await code(h.ok('POST',`/explorations/${runId}/roundtables`,{},{idem:'sf-table-early'})),'STATE_CONFLICT','no round table before delivery');
 eq((await h.ok('GET',`/explorations/${runId}/roundtables`)).canOpen,false,'cannot open before delivery');
 await h.ok('POST','/explorations',{runId},{idem:'sf-start-1'});await drain();
 const run=(await h.ok('GET',`/explorations/${runId}`)).run;
 ok(['completed','completed_with_gaps'].includes(run.state),`run delivered (${run.state})`);
 const rep=await h.ok('GET',`/explorations/${runId}/report`);
 const live=rep.candidates.filter(x=>!x.mergedInto);const merged=rep.candidates.find(x=>x.mergedInto);ok(merged,'one self was merged');
 const checked=new Set(rep.evidence.filter(e=>e.access==='ok'&&e.checkedAgainstOriginal).map(e=>e.id));
 const withEv=live.find(x=>x.evidenceIds.some(id=>checked.has(id)));const noEv=live.find(x=>!x.evidenceIds.some(id=>checked.has(id)));
 ok(withEv&&noEv,'one self with a checked source and one without');
 ok(rep.evidence.some(e=>!e.checkedAgainstOriginal),'an excerpt not in its page stays unchecked');

 // ——— talking to one self ———————————————————————————————————————————————
 const P=id=>`/explorations/${runId}/candidates/${id}/talk`;
 let g=await h.ok('GET',P(withEv.id));eq([g.talks.length,g.open,g.ai.available],[0,true,true],'empty, open, AI available');
 eq(await code(h.ok('POST',P(withEv.id),{message:'这条路最难的是哪一步？'})),'VALIDATION_FAILED','an Idempotency-Key is required');
 eq(await code(h.ok('POST',P(withEv.id),{message:''},{idem:'sf-talk-empty'})),'VALIDATION_FAILED','an empty question is refused');
 eq(await code(h.ok('POST',P(withEv.id),{message:'x'.repeat(1001)},{idem:'sf-talk-long'})),'VALIDATION_FAILED','a question over 1000 characters is refused');
 const a1=await h.ok('POST',P(withEv.id),{message:'这条路最难的是哪一步？'},{idem:'sf-talk-1'});eq(a1.talk.state,'queued');eq(a1.talk.n,1);
 eq((await h.ok('POST',P(withEv.id),{message:'这条路最难的是哪一步？'},{idem:'sf-talk-1'})).talk.id,a1.talk.id,'same key → same talk');
 eq(await code(h.ok('POST',P(withEv.id),{message:'还有呢？'},{idem:'sf-talk-1b'})),'STATE_CONFLICT','one question at a time');
 eq(records('self_talk'),1,'one talk record');
 await drain();
 g=await h.ok('GET',P(withEv.id));const t1=g.talks[0];
 eq(t1.state,'done');eq(t1.reply,'我是选了这条路的你：前三个月最难。');eq(t1.unknowns,['公司是否支持']);eq(t1.checkNext,'先约一位前辈');
 const in1=st.talkInputs[0];
 eq(in1.route.id,withEv.id,'the model plays this route');eq(in1.question,'这条路最难的是哪一步？');eq(in1.conversation,[],'no earlier turns yet');
 ok(in1.evidence.length>0&&in1.evidence.every(e=>checked.has(e.id)&&withEv.evidenceIds.includes(e.id)),'only this route’s sources checked against their original are sent');
 ok(in1.person.situation.length>0&&in1.person.statement,'the person’s situation is sent');ok(/数据/.test(in1.note),'texts are marked as data');
 ok(in1.other_routes.every(o=>o.id!==withEv.id&&o.id!==merged.id),'other routes: not itself, not the merged one');
 ok(/分身对话/.test(st.systems.explore_talk)&&/不是预言/.test(st.systems.explore_talk),'the talk instructions');
 eq(t1.basis.map(b=>b.kind+':'+b.ref),['route:risks','person:'+in1.person.situation[0].id,'evidence:'+in1.evidence[0].id],'only basis that points somewhere stands');
 ok(t1.notes.some(n=>/找不到出处/.test(n)),'dropped basis is said');ok(!t1.notes.some(n=>/已核实/.test(n)),'no verified note when nothing claims it');
 eq(ledgerOf('talk:'+withEv.id),1,'one paid call recorded for the talk');
 const a2=await h.ok('POST',P(withEv.id),{message:'如果每周只有 5 小时呢？'},{idem:'sf-talk-2'});eq(a2.talk.n,2);await drain();
 eq(st.talkInputs[1].conversation,[{question:'这条路最难的是哪一步？',reply:'我是选了这条路的你：前三个月最难。'}],'earlier turns are sent');
 // "verified" without a checked direct source
 await h.ok('POST',P(noEv.id),{message:'这条路核实过了吗？'},{idem:'sf-talk-3'});await drain();
 const t3=(await h.ok('GET',P(noEv.id))).talks[0];eq(t3.state,'done');ok(t3.notes.some(n=>/已核实/.test(n)),'a self claiming “verified” without a checked source gets a note');
 eq(st.talkInputs.at(-1).evidence,[],'no checked source → none sent');
 // merged self closed; dropped or other run → not found
 g=await h.ok('GET',P(merged.id));eq(g.open,false,'a merged self is closed');
 eq(await code(h.ok('POST',P(merged.id),{message:'你好'},{idem:'sf-talk-merged'})),'STATE_CONFLICT','a merged self cannot be asked');
 const other=await h.ok('POST','/explorations/understand',{statement:'另一件事，换个城市工作。',requested:10},{idem:'sf-understand-2'});
 eq(await code(h.ok('GET',`/explorations/${other.run.id}/candidates/${withEv.id}/talk`)),'NOT_FOUND','a self of another exploration');
 eq(await code(h.ok('GET',P(withEv.id),undefined,{owner:'sf-b'})),'NOT_FOUND','another account sees nothing');
 eq(await code(h.ok('POST',P(withEv.id),{message:'你好'},{owner:'sf-b',idem:'sf-talk-b'})),'NOT_FOUND','another account cannot ask');
 // malformed twice → failed, not resent
 st.badTalk=true;const before=st.names.explore_talk;
 await h.ok('POST',P(noEv.id),{message:'再说一次'},{idem:'sf-talk-bad'});await drain();st.badTalk=false;
 const tb=(await h.ok('GET',P(noEv.id))).talks.at(-1);eq(tb.state,'failed');ok(/两次都不符合格式/.test(tb.error),'malformed output is not used');eq(st.names.explore_talk-before,2,'one bounded repair, never a loop');
 // no AI / no price: refused before anything is created
 const n0=records('self_talk');h.setDeps({caller:undefined});
 g=await h.ok('GET',P(noEv.id));eq([g.ai.available,g.ai.kind],[false,'none']);
 const na=await h.http('POST',P(noEv.id),{message:'你好'},{idem:'sf-talk-noai'});eq(na.body.error.code,'PROVIDER_UNAVAILABLE');ok(/AI 尚未连接，分身不能发言/.test(na.body.error.message));
 ok(!/[一-鿿]/.test(EN(na.body.error.message)),'refusal has an English translation');
 h.setDeps({caller});
 const bv=(await h.ok('GET','/settings/budget')).version;await h.ok('PUT','/settings/budget',{version:bv,config:{...CONFIG,prices:[]}});
 const np=await h.http('POST',P(noEv.id),{message:'你好'},{idem:'sf-talk-noprice'});eq(np.body.error.code,'PROVIDER_UNAVAILABLE');ok(/价格表里没有这个模型/.test(np.body.error.message),'no price → says so');ok(!/[一-鿿]/.test(EN(np.body.error.message)),'and in English: '+EN(np.body.error.message));
 eq(await code(h.ok('POST',`/explorations/${runId}/roundtables`,{},{idem:'sf-table-noprice'})),'PROVIDER_UNAVAILABLE','no round table without a price');
 eq(records('self_talk'),n0,'nothing created when refused');
 await h.ok('PUT','/settings/budget',{version:bv+1,config:CONFIG});

 // ——— the round table ———————————————————————————————————————————————————
 const T=`/explorations/${runId}/roundtables`;
 let tg=await h.ok('GET',T);
 const expected=rep.candidates.filter(x=>!x.mergedInto&&!x.dropped&&x.tier!=='fail').slice(0,6).map(x=>x.id);
 eq(tg.seats.map(s=>s.id),expected,'seats: delivered selves that passed, rank order, at most six');ok(tg.seats.length>=2,'at least two seats');
 eq(tg.calls,tg.seats.length+1,'calls stated before it starts');eq(tg.canOpen,true);
 st.firstSeat=tg.seats[0].id;
 eq(await code(h.ok('POST',T,{})),'VALIDATION_FAILED','an Idempotency-Key is required');
 const o1=await h.ok('POST',T,{},{idem:'sf-table-1'});eq(o1.table.state,'queued');eq(o1.table.n,1);
 eq((await h.ok('POST',T,{},{idem:'sf-table-1'})).table.id,o1.table.id,'same key → same table');
 eq(await code(h.ok('POST',T,{},{idem:'sf-table-2'})),'STATE_CONFLICT','one table at a time');
 await drain();
 tg=await h.ok('GET',T);const tb1=tg.tables[0];
 eq(tb1.state,'done');eq(Object.keys(tb1.openings).sort(),[...expected].sort(),'every seat opened');
 eq(st.names.explore_table_open,expected.length,'one opening call per seat');eq(st.names.explore_table_reply,1,'one reply call');
 eq(tb1.calls,expected.length+1);eq(ledgerOf('table:'+tb1.id),expected.length+1,'every call recorded in the ledger');
 ok(st.openInputs.every(i=>!i.others.some(o=>o.id===i.you.id)&&i.others.length===expected.length-1),'each self sees the others, not itself');
 ok(st.openInputs.every(i=>i.person&&/数据/.test(i.note)),'situation sent, texts marked as data');
 eq(tb1.openings[st.firstSeat].challenge.targetId,null,'a challenge aimed outside the table loses its target');
 ok(tb1.notes.some(n=>/不在圆桌上/.test(n)),'and that is said');
 const made1=Object.entries(tb1.openings).filter(([,o])=>o.challenge.targetId).map(([from,o])=>o.challenge.targetId+'<'+from).sort();
 eq(tb1.replies.map(x=>x.routeId+'<'+x.to).sort(),made1,'one reply per challenge actually made');
 ok(tb1.notes.some(n=>/对不上/.test(n)),'replies to challenges never made are dropped and said');
 eq(tb1.openQuestions,[{text:'每周能固定拿出几个小时？',about:[st.replyInputs[0].challenges[0].route_id]}],'open questions point only to seats');
 ok(/第一轮/.test(st.systems.explore_table_open)&&/第二轮/.test(st.systems.explore_table_reply),'round table instructions');
 // a failure in the middle: partial, no reply round, nothing resent
 st.throwOpenAt=st.openCount+1;const replies0=st.names.explore_table_reply;
 await h.ok('POST',T,{},{idem:'sf-table-3'});await drain();
 const tb2=(await h.ok('GET',T)).tables[0];eq(tb2.n,2);eq(tb2.state,'partial','partial when the provider fails mid-way');
 ok(Object.keys(tb2.openings).length>=1&&Object.keys(tb2.failedOpenings).length>=1,'what was said is kept, the rest marked');
 eq(Object.keys(tb2.openings).length+Object.keys(tb2.failedOpenings).length,expected.length,'every seat accounted for');
 eq(st.names.explore_table_reply,replies0,'no reply round after a stop');ok(tb2.error,'the reason is kept');
 st.throwOpenAt=null;
 eq(await code(h.ok('GET',T,undefined,{owner:'sf-b'})),'NOT_FOUND','another account cannot see the table');

 // ——— rate limits: retried later under the next key; what was already said is kept ———
 {
  const keys=prefix=>h.sql.prepare("SELECT call_key k,state FROM u_ledger WHERE call_key LIKE ? ORDER BY created_at").all(prefix+'%');
  st.rateTalk=1;const ra=await h.ok('POST',P(noEv.id),{message:'限流以后还能回答吗？'},{idem:'sf-talk-rate'});await settle();
  const rt=(await h.ok('GET',P(noEv.id))).talks.find(x=>x.id===ra.talk.id);eq(rt.state,'done','a rate-limited question is answered on a later try');
  eq(keys('talk:'+ra.talk.id).map(x=>x.k),['talk:'+ra.talk.id+':0','talk:'+ra.talk.id+':1'],'the retry goes under the next key, never the same one twice');
  // 2026-11-15: a 429 is turned away before any work and is not billed, so its reservation is released (it was held)
  eq(keys('talk:'+ra.talk.id)[0].state,'released','the rate-limited call is released, not charged as answered');
  st.rateTalk=99;const rb=await h.ok('POST',P(noEv.id),{message:'一直限流呢？'},{idem:'sf-talk-rate2'});await settle(900);st.rateTalk=0;
  const rbt=(await h.ok('GET',P(noEv.id))).talks.find(x=>x.id===rb.talk.id);eq(rbt.state,'failed');ok(/一直在限流/.test(rbt.error),'gives up after a few tries and says why');eq(keys('talk:'+rb.talk.id).length,4,'at most four tries');
  // a rate limit inside a round-table wave: the other openings of the wave are kept, the limited seat is tried again
  st.rateOpenAt=st.openCount+1;const before=Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='self_roundtable'").get().n);
  await h.ok('POST',T,{},{idem:'sf-table-rate'});await settle();st.rateOpenAt=null;
  const tr=(await h.ok('GET',T)).tables[0];eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='self_roundtable'").get().n),before+1);
  eq(tr.state,'done','the table completes after the limited seat is tried again');eq(Object.keys(tr.failedOpenings),[],'no opening lost');eq(Object.keys(tr.openings).length,expected.length);
  const retried=keys('table:'+tr.id+':open:').filter(x=>x.k.endsWith(':1'));eq(retried.length,1,'only the limited seat was sent again, under its next key');
  eq(keys('table:'+tr.id+':open:').filter(x=>x.state==='settled').length,expected.length,'each seat paid once for what it said');
 }

 // ——— sample space ——————————————————————————————————————————————————————
 const ledger0=Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n);const calls0=Object.values(st.names).reduce((a,b)=>a+b,0);
 await h.ok('POST','/demo/seed',undefined,{demo:true});
 const drun=(await h.ok('GET','/explorations',undefined,{demo:true})).runs[0];
 const drep=await h.ok('GET',`/explorations/${drun.id}/report`,undefined,{demo:true});
 const dself=drep.candidates.find(x=>!x.mergedInto);
 await h.ok('POST',`/explorations/${drun.id}/candidates/${dself.id}/talk`,{message:'这条路难在哪里？'},{demo:true,idem:'sf-demo-talk'});await drain();
 const dt=(await h.ok('GET',`/explorations/${drun.id}/candidates/${dself.id}/talk`,undefined,{demo:true})).talks[0];
 eq([dt.state,dt.sample],['done',true]);ok(/示例空间的固定回答/.test(dt.reply),'sample reply says it is sample text');
 const dtg=await h.ok('GET',`/explorations/${drun.id}/roundtables`,undefined,{demo:true});eq(dtg.sample,true,'the sample space says so, so seat titles are shown in the page language');globalThis.__demoSeats=dtg.seats.length;
 if(dtg.canOpen){await h.ok('POST',`/explorations/${drun.id}/roundtables`,{},{demo:true,idem:'sf-demo-table'});await drain();
  const dtb=(await h.ok('GET',`/explorations/${drun.id}/roundtables`,undefined,{demo:true})).tables[0];eq([dtb.state,dtb.sample,dtb.calls],['done',true,0],'sample table: fixed text, no paid call');}
 else ok(dtg.seats.length<2,'sample table not offered with fewer than two seats');
 eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n),ledger0,'the sample space records no paid call');
 eq(Object.values(st.names).reduce((a,b)=>a+b,0),calls0,'the sample space sends nothing to the model');

 // ——— import stops a queued talk ————————————————————————————————————————
 await h.ok('POST',P(withEv.id),{message:'导出前还没回答的一句'},{idem:'sf-talk-export'});
 const exp=await h.ok('GET','/account/export');ok(exp.records.some(x=>x.kind==='self_talk'&&x.state==='queued'),'a queued talk is in the export');
 ok(exp.records.some(x=>x.kind==='self_roundtable'),'round tables are in the export');
 const imp=await h.ok('POST','/account/import',{confirm:true,export:exp},{owner:'sf-c'});ok(imp.tasksStopped>=1||imp.summary?.tasksStopped>=1||JSON.stringify(imp).includes('tasksStopped'),'import reports stopped tasks');
 const cTalks=h.sql.prepare("SELECT state,data FROM u_records WHERE owner='sf-c' AND kind='self_talk'").all().map(x=>JSON.parse(x.data));
 ok(cTalks.length>0&&cTalks.every(x=>x.state!=='queued'),'no imported talk is left queued');ok(cTalks.some(x=>x.state==='failed'&&/导入前没有完成/.test(x.error)),'the queued one says why it stopped');
 await drain();

 // ——— pages (rendered on the server from these answers), Chinese then English ———
 {
  const fix=new Map();globalThis.__sfFix=fix;
  fix.set(P(withEv.id),await h.ok('GET',P(withEv.id)));fix.set(T,await h.ok('GET',T));
  const {registerHooks}=await import('node:module');
  const stub='export const useU=p=>({data:globalThis.__sfFix.get(p)??null,error:null,loading:false,reload:async()=>{},setData(){}});export const u=async()=>null;export const newKey=()=>"k";export const ownMaterials=l=>l;export const setProduct=()=>{};export const currentProduct=()=>null;export const useSpace=()=>"real";export const setSpace=()=>{};export const currentSpace=()=>"real";export const setOwnerKey=()=>{};export const localDraftScope=(kind,id)=>["ssr",kind,id].join(":");';
  registerHooks({resolve(spec,ctx,next){if(spec==='./u-api'&&ctx.parentURL?.includes('/components/unified/'))return{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true};if(spec.endsWith('.css'))return{url:'data:text/javascript,export%20default%20%7B%7D',shortCircuit:true};return next(spec,ctx);}});
  Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}},configurable:true,writable:true});
  const React=await import('react');const {renderToString}=await import('react-dom/server');
  const S=await import('../../components/unified/u-explore-selves.tsx');const I=await import('../../components/poju/poju-i18n.tsx');
  const closed=()=>renderToString(React.createElement(S.SelfTalk,{runId,candId:withEv.id,canAsk:true}));
  const talk=()=>renderToString(React.createElement(S.SelfTalk,{runId,candId:withEv.id,canAsk:true,initialOpen:true}));
  const table=()=>renderToString(React.createElement(S.Roundtable,{runId}));
  ok(closed().includes('和走这条路的分身聊聊'),'closed: the start button');
  const tz=talk();for(const x of ['和分身对话','我是选了这条路的你','依据：','它不知道：','建议先做：','发送（1 次 AI 调用）'])ok(tz.includes(x),'talk shows '+x);
  const rz=table();for(const x of ['分身圆桌','第 3 轮圆桌','部分完成','之前的圆桌（2）','开一轮圆桌（约 '])ok(rz.includes(x),'table shows '+x);ok(!rz.includes('等待发言…'),'finished tables never say a self is still waiting');
  ok(await I.setLang('en'),'English loads');
  const HAN=/[㐀-鿿]/;const esc=x=>x.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#x27;');
  const vals=[];const walk=v=>{if(typeof v==='string'){if(HAN.test(v))vals.push(v);}else if(v&&typeof v==='object')Object.values(v).forEach(walk);};for(const v of fix.values())walk(v);vals.sort((x,y)=>y.length-x.length);
  const leaks=html=>html.replace(/<[^>]+>/g,'\n').split('\n').map(x=>x.trim()).filter(x=>HAN.test(x)).filter(x=>{let r=x;for(const v of vals){r=r.split(v).join('');r=r.split(esc(v)).join('');}return HAN.test(r);});
  const en=[closed(),talk(),table()];ok(en[0].includes('Talk to the self who took this route')&&en[2].includes('Round table of selves'),'English labels');
  for(const [i,html] of en.entries())eq(leaks(html),[],'no Chinese interface text on English page '+i);
  await I.setLang('zh');
 }
 console.log(JSON.stringify({passed:true,checks,modelCalls:st.names,sampleSeats:globalThis.__demoSeats,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
