// v3 D2 破局探索 (2026-11-14). B01/B02: one sentence starts a full first round — the matter and the run are created in one
// go, understanding runs in the background, and an unknown that would change the routes does not stop the run: it is
// taken as a provisional assumption marked 待核 and the run goes on (mode 'continue'). The earlier ask-first behaviour
// stays for runs started without it. Repeat requests with the same keys create nothing twice.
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
// ——— the fit range against the handoff's own fixtures (tests/examples.json "fit", spec/01 §5) ———
{const {readFileSync}=await import('node:fs');const FIX=JSON.parse(readFileSync(new URL('../../../docs/Three_Product_Handoff_v3/tests/examples.json',import.meta.url),'utf8'));
 const {fitInterval}=await import('../../lib/unified/fit-range.ts');
 for(const c of FIX.fit){const r=fitInterval(c.dimensions&&c.dimensions.map(([weight,score])=>({weight,score})),c.hard_status);eq(r&&[r.low,r.high,r.coverage],c.expected,'fixture '+c.id);}
 eq(fitInterval([{weight:1,score:0.5}],'conditional')?.single,false,'one number only when the hard constraints are met');
 eq(fitInterval([{weight:0,score:1}],'feasible'),null,'no weight at all → no number');}
const search=async(c,q)=>[{url:`https://site${String(q.query).replace(/\D/g,'')||0}.example.org/p`,title:'页面',snippet:''}];
const fetcher=async()=>new Response('<html><body><p>这一方向的入门门槛主要是作品和面试表现。</p></body></html>',{status:200,headers:{'content-type':'text/html; charset=utf-8'}});
const h=await createUnifiedHost({owner:'d2-a',clock,deps:{caller,search,fetch:fetcher}});
const PRICE={model:'synthetic-test-model',currency:'USD',inputPerMillion:1_000_000,cachedInputPerMillion:null,outputPerMillion:2_000_000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-14'};
const settle=async(max=600)=>{for(let i=0;i<max;i++){const x=await h.tick({maxSlices:1});if(!x.length){if(!Number(h.sql.prepare("SELECT COUNT(*) n FROM u_jobs WHERE state IN ('queued','running')").get().n))break;t+=15_000;}}};
const START='研究和自动化都做过，想知道接下来怎么走。';
try{
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[PRICE]}});
 // ——— B01: one sentence; matter + run; the same keys again create nothing new ———
 const c1=await h.ok('POST','/cases',{title:START.slice(0,60),goal:''},{idem:'d2-case-0001'});
 eq((await h.ok('POST','/cases',{title:START.slice(0,60),goal:''},{idem:'d2-case-0001'})).case.id,c1.case.id,'same key → same matter');
 const body={caseId:c1.case.id,statement:START+'最多花 5万日元，2027 年底前要定下来。',avoid:[],resources:'',requested:10,mode:'continue'};
 const r1=await h.ok('POST','/explorations',body,{idem:'d2-run-0001'});
 eq((await h.ok('POST','/explorations',body,{idem:'d2-run-0001'})).run.id,r1.run.id,'same key → same run');
 eq(r1.run.state,'queued','the run starts right away: no confirmation step');
 eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='exploration_run'").get().n),1,'one run, not two');
 await settle();
 // ——— B02: the unknown that changes the routes is taken provisionally, marked 待核, and the run goes on ———
 let v=await h.ok('GET','/explorations/'+r1.run.id);
 ok(['completed','completed_with_gaps'].includes(v.run.state),'the first round finishes without the person answering ('+v.run.state+')');
 if(process.env.D2_DEBUG)console.error('RUN',JSON.stringify({missing:v.run.understanding?.missing,answers:v.run.answers,state:v.run.state}).slice(0,1500));
 const crit=v.run.understanding.missing.find(m=>m.critical);
 eq(crit.assumption,null,'the understanding guard keeps the model from assuming a critical unknown');
 eq(v.run.answers[crit.id]?.assume,'（系统暂定，待核）还不知道：先把几种可能的情况都考虑进去，你补充后会更准。','so the run goes on considering several possible answers, marked 待核');
 eq([v.run.answers[crit.id].answer,v.run.answers[crit.id].auto],[null,true],'no answer is invented for the person, and the system marks it as its own');
 const noncrit=v.run.understanding.missing.find(m=>!m.critical);eq(v.run.answers[noncrit.id],undefined,'non-critical unknowns are left as they were');
 // the limits the person stated are the run's hard conditions straight away (D2 review)
 eq(v.run.constraints.map(k=>k.label),['最多花 5 万日元','2027 年底前要定下来'],'limits whose number or date is in the person\'s words are adopted as hard conditions');
 eq(v.run.suggestions.map(k=>k.label),['每月收入至少 30 万日元'],'a number the person never said waits for them instead');
 ok(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_events WHERE stream=? AND data LIKE '%核对不到具体数字或日期%'").get(r1.run.id).n)===1,'and the log says why it was not used');
 ok(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_events WHERE stream=? AND data LIKE '%按你说的话整理出 2 条硬条件%'").get(r1.run.id).n)===1,'the run log says which hard conditions it used');
 ok((calls.explore_branches??0)>0&&(calls.explore_plans??0)>0,'routes were expanded and planned');
 const rep=await h.ok('GET','/explorations/'+r1.run.id+'/report');
 ok(JSON.stringify(rep).includes('（系统暂定，待核）'),'the report carries the provisional assumption as a condition');
 const ev=Number(h.sql.prepare("SELECT COUNT(*) n FROM u_events WHERE stream LIKE '%'||?||'%' AND data LIKE '%会改变路线的条件还不知道%'").get(r1.run.id)?.n??0);
 ok(ev>=1,'the run log says it went on with provisional assumptions');
 // ——— B03: v3 counters from stored records ———
 const p3=v.v3;
 ok(p3&&p3.selected>=1&&p3.finished<=p3.selected&&!('inFlight' in p3),'deep look as selected / finished, no guessed "in progress" ('+JSON.stringify(p3)+')');
 ok(p3.sourcesRead>=1&&p3.sourceGroups>=1&&p3.sourceGroups<=p3.sourcesRead,'independent source groups never exceed the sources read');
 eq([p3.failedCalls,p3.maxParallel],[0,4],'no failed calls; the configured parallel limit is shown as such');ok(p3.elapsedMs!==null&&p3.elapsedMs>=0,'time from the run\'s own start and end');
 // every model call says which core method it carried out, with its version and original
 const callEvents=h.sql.prepare("SELECT data FROM u_events WHERE stream=? AND type='call'").all(r1.run.id).map(x=>JSON.parse(x.data));
 ok(callEvents.length>0&&callEvents.every(e=>Array.isArray(e.methods)&&e.methods.length>0),'each call event names its methods');
 const br=callEvents.find(e=>e.name==='branches');eq(br.methods,[{id:'S07',version:'1.0.0',original:'poju-design-avatars'}],'branch generation is S07, version and original recorded');
 const vf=callEvents.find(e=>e.name==='verify');eq(vf.methods.map(m=>m.id),['S03'],'verification is S03');
 // ——— S04 + S12: the diagnose step after research ———
 {const dc=callEvents.filter(e=>e.name==='diagnose');eq(dc.length,1,'one diagnose call');eq(dc[0].methods.map(m=>m.id),['S04','S12'],'it carries S04 and S12, with their originals');
  const st=h.sql.prepare("SELECT data FROM u_events WHERE stream=? AND type='stage'").all(r1.run.id).map(x=>JSON.parse(x.data).stage);
  ok(st.indexOf('research')<st.indexOf('diagnose')&&st.indexOf('diagnose')<st.indexOf('constraints'),'research → diagnose → constraints');
  const rd=await h.ok('GET','/explorations/'+r1.run.id+'/report');const dg=rd.diagnosis;
  eq(dg.state,'done','the run was diagnosed');eq(dg.main,'卡在入门作品还不够','the main judgment as written');
  eq(dg.bottlenecks.length,4,'at most four hypotheses are kept');ok(dg.notes.includes('只保留前 4 个卡点假说。'),'and the trimming is said');
  const [b1,b2,b3,b4]=dg.bottlenecks;
  eq(b1.status,'must','a must-fix point resting on a checked claim stays must-fix');eq(b1.basisIds.length,1,'with its basis');
  eq([b2.status,b2.basisIds],['insufficient',[]],'a must-fix point on a basis that does not exist becomes 证据不足');
  ok(b2.notes.includes('引用了不存在的依据，已删除。')&&b2.notes.some(n=>n.includes('改为“证据不足”')),'both changes are said on the point');
  eq(b3.type,'external_gate','an eligibility point is typed as an external requirement');eq(b3.explanations,['学历门槛本身'],'and is never put down to the person\'s effort');
  eq([b4.status,b4.basisIds],['must',['s1']],'the person\'s own words are a basis for a must-fix point');
  {const {factSource,FACT_LABEL}=await import('../../lib/unified/explore-report.ts');
   eq([factSource({source:{type:'user',quote:'研究和自动化都做过'}}),factSource({source:{type:'material',quote:'x'}}),factSource({source:{type:'user'}}),factSource({source:{type:'none'},confirmed:true})],['stated','material','summary','stated'],'a basis is labelled by whose words it is');
   eq(FACT_LABEL.summary,'整理出的情况：{x}','and what is only a summary is not called the person\'s words');}
  ok(dg.readSources>=1,'sources read in the original were there ('+dg.readSources+')');
  eq(dg.cases.length,1,'only the case citing a source that was read is kept');ok(dg.notes.includes('1 个案例没有引用读到原文的来源，没有采用。'),'the other is said to be dropped');
  eq(dg.cases[0].copyClaim,true,'"照做就能成功" is marked');ok(rd.evidence.some(e=>e.id===dg.cases[0].evidenceIds[0]&&e.checkedAgainstOriginal),'the case cites a source checked in the original');
  eq(rd.package.diagnosis,dg,'the frozen package carries the diagnosis it was delivered with');
  const pl=JSON.parse(h.sql.prepare("SELECT data FROM u_events WHERE stream=? AND type='log' AND data LIKE '%卡点诊断：%'").get(r1.run.id).data).text;
  ok(pl.startsWith('卡点诊断：4 个卡点假说，1 个案例'),'the run log says what the diagnosis found');
  const ex=await h.ok('POST','/explorations/'+r1.run.id+'/export',{},{idem:'d2-export-0001'});const md=new TextDecoder().decode((await h.http('GET',ex.export.url.replace('/api/v2',''))).body);
  ok(md.includes('## 最影响判断的卡点')&&md.includes('### 案例重建（只用读到原文的来源）')&&md.includes('这个案例的结果不能直接推出照做就会成功。'),'the Markdown package has both sections');}
 // the guard on its own: nothing read → no case stands; an empty point is not a point
 {const {guardDiagnosis}=await import('../../lib/unified/explore-diagnose.ts');
  const g=guardDiagnosis({main:'',bottlenecks:[{text:' ',type:'information',status:'must',explanations:[],test:'',changes:'',basis_claim_ids:[]},{text:'缺信息',type:'information',status:'none_found',explanations:[],test:'',changes:'',basis_claim_ids:[]}],
   cases:[{evidence_ids:['e1'],episode:'x',conditions:[],actions:[],result:'y',causal_limits:['z'],transferable_if:[],unknowns:[]}]},{claims:[],facts:[],read:new Set()});
  eq([g.main,g.bottlenecks.length,g.bottlenecks[0].status,g.cases.length],[null,1,'none_found',0],'blank main → null; blank point dropped; "none found" kept; no read source → no case');}
 // ——— B-T04: fit range only under the person's own priorities ———
 let rp=await h.ok('GET','/explorations/'+r1.run.id+'/report');
 eq(rp.fitConfirmed,false,'no trade-offs set by the person yet');ok(rp.candidates.every(x=>x.fit===null),'so no fit number is shown');
 ok(rp.candidates.every(x=>Array.isArray(x.fitDims)&&x.fitDims.length===4),'the four dimensions are always there to compare');
 const set=await h.ok('POST','/explorations/'+r1.run.id+'/priorities',{cost:2,time:1,reversibility:1,evidence:1});
 ok(set.fitConfirmed&&set.ranked.some(x=>x.fit),'setting priorities gives fit ranges');
 rp=await h.ok('GET','/explorations/'+r1.run.id+'/report');eq(rp.fitConfirmed,true,'the report remembers that the person set them');
 for(const x of rp.candidates){
  if(x.tier==='fail')eq(x.fit,null,'a route failing a hard constraint has no range');
  else{ok(x.fit&&x.fit.low<=x.fit.high&&x.fit.coverage>=0&&x.fit.coverage<=100,'a range with its coverage');
   const unknownW=x.fitDims.filter(d=>d.score===null).reduce((a,d)=>a+d.weight,0)/5;ok(x.fit.coverage===Math.floor((1-unknownW)*100+1e-9),'coverage is 1 − the weight of unknown dimensions');
   if(!x.claimIds.length)eq(x.fitDims.find(d=>d.key==='evidence').score,null,'no claims → evidence unknown, not zero');
   ok(!x.fit.single,'a route-changing unknown is still provisional → never one confirmed number');}
  // cost and time against the person's own yardsticks, not against the other routes (D2 review)
  const cost=x.fitDims.find(d=>d.key==='cost'),time=x.fitDims.find(d=>d.key==='time');
  eq([cost.basis,Math.round(cost.score*100)],['against_your_budget',80],'cost = 1 − 10,000 / their 50,000 JPY budget');
  ok(time.basis==='against_your_deadline'&&time.score>0&&time.score<1,'time against the months left to their deadline');
 }
 // the same route scores the same whatever else is in the list
 {const {fitDimensions}=await import('../../lib/unified/fit-range.ts');const it=rp.candidates[0];const refs={budget:{amount:50000,currency:'JPY'},monthsAvailable:12};
  eq(JSON.stringify(fitDimensions(it,refs,{supported:1,checked:2},{cost:1,time:1,reversibility:1,evidence:1})),JSON.stringify(fitDimensions(it,refs,{supported:1,checked:2},{cost:1,time:1,reversibility:1,evidence:1})),'no dependence on other routes (the function does not even see them)');
  eq(fitDimensions(it,{budget:null,monthsAvailable:null},null,{cost:1,time:1,reversibility:1,evidence:1}).filter(d=>d.score===null).map(d=>d.key),['cost','time','evidence'],'without a budget, a deadline or checked claims those dimensions are unknown');
  const {tallyClaims}=await import('../../lib/unified/fit-range.ts');eq(tallyClaims(['contradicted','contradicted','unverified']),{supported:0,checked:2},'refuted claims are checked, not support; unverified ones are not checked');}
 // two identical requests at once leave exactly one run (D2 review)
 const c3=await h.ok('POST','/cases',{title:'并发',goal:''});const twin={caseId:c3.case.id,statement:START,avoid:[],resources:'',requested:10,mode:'continue'};
 const [t1,t2]=await Promise.all([h.http('POST','/explorations',twin,{idem:'d2-twin-0001'}),h.http('POST','/explorations',twin,{idem:'d2-twin-0001'})]);
 const ids=[t1,t2].filter(x=>x.status<300).map(x=>x.body.data.run.id);ok(ids.length>=1&&new Set(ids).size===1,'twin requests answer with the same run');
 eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='exploration_run' AND case_id=?").get(c3.case.id).n),1,'and only one run exists for that matter');
 // ——— the earlier ask-first behaviour is unchanged without the mode ———
 await settle();// let the twin-request run finish first, so its calls are not counted below
 const c2=await h.ok('POST','/cases',{title:'另一件事',goal:''});
 const r2=await h.ok('POST','/explorations',{caseId:c2.case.id,statement:START,avoid:[],resources:'',requested:10},{idem:'d2-run-0002'});
 const before=calls.explore_branches??0;await settle();
 v=await h.ok('GET','/explorations/'+r2.run.id);
 eq(v.run.state,'needs_critical_input','without the mode a critical unknown still asks first');eq(calls.explore_branches??0,before,'and nothing is expanded before the answer');
 // ——— another account sees none of it ———
 eq((await h.http('GET','/explorations/'+r1.run.id,undefined,{owner:'d2-b'})).body.error?.code,'NOT_FOUND','another account cannot read the run');
 console.log(JSON.stringify({passed:true,checks,modelCalls:calls,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
