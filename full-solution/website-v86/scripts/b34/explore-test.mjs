// 探索方向 (2026-11-12): one exploration from a sentence to a decision package, on the real /api/v2 handler and job runner
// with an in-memory database, a synthetic clock, a synthetic model, a synthetic search and synthetic web pages.
//  T02 vague start: one sentence is enough; facts / self-judgments / inferences are separated (S01); at most three
//      critical questions block the start, the rest are explored under assumptions.
//  T03 a full delivery: queued → stages → completed with candidates, sources, dropped routes and a first validation step.
//  T04 capacity at 100 and 500 logical branches: branch records = counts shown = pages listed; duplicates counted
//      separately; requested vs generated honest; verified claims are a handful, not hundreds.
//  T05/T06 limits, cancel, crash and retry: per-run money cap stops new work and delivers what exists; cancel stops new
//      calls; a failed commit retried does not duplicate records; a repeated start returns the same job.
//  T07 a failing hard constraint never enters the recommendation; unknown is not pass; re-ranking keeps tiers.
//  T08 sources: two independent pages → verified; a reprint counts once; a dead link is recorded as failed with no
//      excerpt; an excerpt not in the page is downgraded; contradicting pages are both kept; a stale page does not count.
//  No key / no budget: the run ends honestly with the reason. Sample space: labelled, separate, free. Cross-account reads
//  are refused. The catalog covers every Chinese text of the module.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from './unified-host.mjs';

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-12T03:00:00Z');const clock={now:()=>t};
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};

// ——— synthetic world ————————————————————————————————————————————————————
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let x=Math.imul(seed^seed>>>15,1|seed);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296;};}
const POOL='天地人和日月山水风云花草树木江河湖海春夏秋冬东西南北上下左右前后大小多少长短高低远近新旧黑白红黄蓝绿金银铜铁石土火光电声色香味心手口耳目足头身衣食住行车船马牛羊鸡鱼鸟虫书画琴棋诗酒茶米面油盐糖果豆瓜菜肉蛋奶门窗桌椅床灯笔纸墨砚刀剑弓箭旗鼓钟铃';
const sampleText=(r,n)=>Array.from({length:n},()=>POOL[Math.floor(r()*POOL.length)]).join('');
const PAGES={
 'https://a.example.org/sql':{status:200,text:'数据分析岗位招聘要求统计：绝大多数初级岗位要求掌握 SQL 与基础统计方法，并能独立完成报表。'},
 'https://b.example.net/report':{status:200,text:'行业报告指出，初级数据分析师的招聘中，作品集和项目经验比学历更受重视，平均准备周期约三到六个月。'},
 'https://news.example.com/orig':{status:200,text:'原文：在职转行数据分析的人中，先在内部项目练手的比例最高，成功转岗的平均周期约九个月。'},
 'https://copy.example.info/re':{status:200,text:'转载自 news.example.com：在职转行数据分析的人中，先在内部项目练手的比例最高，成功转岗的平均周期约九个月。'},
 'https://dead.example.org/x':{status:404,text:''},
 'https://c.example.org/page':{status:200,text:'这一页只介绍了数据可视化工具的安装方法，没有提到学费或周期。'},
 'https://pro.example.org/yes':{status:200,text:'调查显示，副业接单能在半年内积累三到五个可展示的客户案例，有助于求职面试。'},
 'https://con.example.org/no':{status:200,text:'也有调查显示，副业平台上的数据类项目大多要求两年以上经验，新手很难接到第一单。'},
 'https://old.example.org/2019':{status:200,text:'发布日期 2019-01-15。某培训机构称，三个月速成课程结业后九成学员成功转岗。'},
};
const plain=i=>`https://site${i}.example.org/p`;
const plainText='公开资料显示，这一方向的入门门槛主要是作品和面试表现，没有硬性的学历要求。';
const PLAIN_EXCERPT='这一方向的入门门槛主要是作品和面试表现，没有硬性的学历要求';
const VERIFY={
 'https://a.example.org/sql':{verdict:'supports',excerpt:'绝大多数初级岗位要求掌握 SQL 与基础统计方法'},
 'https://b.example.net/report':{verdict:'supports',excerpt:'作品集和项目经验比学历更受重视，平均准备周期约三到六个月'},
 'https://news.example.com/orig':{verdict:'supports',excerpt:'先在内部项目练手的比例最高，成功转岗的平均周期约九个月'},
 'https://copy.example.info/re':{verdict:'supports',excerpt:'先在内部项目练手的比例最高，成功转岗的平均周期约九个月',reprint_of:'https://news.example.com/orig'},
 'https://c.example.org/page':{verdict:'supports',excerpt:'学费约十万日元，三个月即可完成全部课程并保证就业'},
 'https://pro.example.org/yes':{verdict:'supports',excerpt:'副业接单能在半年内积累三到五个可展示的客户案例'},
 'https://con.example.org/no':{verdict:'contradicts',excerpt:'副业平台上的数据类项目大多要求两年以上经验，新手很难接到第一单'},
 'https://old.example.org/2019':{verdict:'supports',excerpt:'三个月速成课程结业后九成学员成功转岗',date:'2019-01-15'},
};
const SCENARIO=['q-verified','q-reprint','q-fake','q-contra','q-stale'];
const HITS={'q-verified':['https://a.example.org/sql','https://b.example.net/report'],'q-reprint':['https://news.example.com/orig','https://copy.example.info/re'],'q-fake':['https://dead.example.org/x','https://c.example.org/page'],'q-contra':['https://pro.example.org/yes','https://con.example.org/no'],'q-stale':['https://old.example.org/2019']};

function makeModel(opts={}){
 const r=rng(opts.seed??7);const made=[];let copies=0;const seen={};
 const st={calls:0,names:{},copies:()=>copies,onCall:null};
 st.caller=async(body)=>{
  st.calls++;const name=body.text?.format?.name;st.names[name]=(st.names[name]??0)+1;
  const input=JSON.parse(body.input.at(-1).content);
  if(st.onCall)await st.onCall(name,input);
  const out=(()=>{switch(name){
   case 'explore_understand':{
    const capacity=/容量测试/.test(input.statement);
    return{title:capacity?'容量测试':'运营转数据分析',items:capacity?[{text:'容量测试',kind:'fact',source_type:'user',quote:'容量测试',material_id:null,important:true}]:[
     {text:'做了三年运营',kind:'fact',source_type:'user',quote:'我做了三年运营',material_id:null,important:true},
     {text:'可能不适合做研究',kind:'fact',source_type:'user',quote:'我可能不适合做研究',material_id:null,important:true},
     {text:'已经掌握 SQL',kind:'fact',source_type:'user',quote:'我已经掌握 SQL',material_id:null,important:false},
     {text:'目标是数据分析岗位',kind:'preference',source_type:'user',quote:'想在一年内转到数据分析岗位',material_id:null,important:true},
     {text:'材料里写着月收入',kind:'fact',source_type:'material',quote:'月收入 28 万日元',material_id:st.materialId??'none',important:true}],
     decide:'是否以及怎样转到数据分析岗位',hard_constraints:['预算不超过 50 万日元'],compare:['费用','时间'],
     missing:capacity?[{text:'每周可投入时间',critical:false,why:'影响周期',assumption:'按每周 8 小时'}]:[
      {text:'能接受的最低月收入',critical:true,why:'决定能否降薪',assumption:null},{text:'是否能离开现在的城市',critical:true,why:'影响岗位范围',assumption:null},
      {text:'公司是否允许副业',critical:true,why:'影响副业路线',assumption:null},{text:'家里是否支持',critical:true,why:'影响风险承受',assumption:null},
      {text:'每周可投入时间',critical:false,why:'影响周期',assumption:'按每周 8 小时'}],
     constraint_suggestions:[{kind:'budget_max',label:'预算不超过 50 万日元',amount:500000,currency:'JPY',hours:null,date:null,per:null,requirement:null,tag:null},{kind:'deadline',label:'一年内完成',amount:null,currency:null,hours:null,date:'2027-11-30',per:null,requirement:null,tag:null}]};}
   case 'explore_dimensions':return{goal_hypotheses:[{goal:'正式转岗',values:'成长',would_mean:'补技术'},{goal:'留任加数据',values:'稳定',would_mean:'职位不变'}],dimensions:[{name:'留任调整',why:'风险低'},{name:'同行转岗',why:'经验可迁移'},{name:'学习后转',why:'补基础'},{name:'副业试水',why:'真实反馈'}],probes:[{action:'约前辈聊 30 分钟',reversible:true,cost:'低',tells_apart:[0,1]},{action:'直接辞职试试',reversible:false,cost:'高',tells_apart:[0]}]};
   case 'explore_branches':{
    const out=[];const dims=input.focus?.length?input.focus:['留任调整'];
    for(let i=0;i<input.count;i++){
     if(opts.fewAfter!==undefined&&made.length>=opts.fewAfter&&i>=2)break;
     if(made.length&&(made.length+copies)%5===4){const src=made[Math.floor(r()*made.length)];copies++;out.push({...src,title:src.title+'（另一种说法）'});continue;}
     const k=made.length;const money=Number(input.batch)===1&&i===2?'学费约 80 万日元，':'';
     const b={title:`路线${k}-${sampleText(r,4)}`,hypothesis:'假设'+sampleText(r,20),mechanism:'机制'+sampleText(r,30),key_resources:money+'资源'+sampleText(r,24),tradeoff:'取舍'+sampleText(r,20),premise:'前提'+sampleText(r,20),dimension:dims[k%dims.length],questions:['问题'+sampleText(r,8)]};
     made.push(b);out.push(b);
    }
    return{branches:out};}
   case 'explore_screen':return{results:input.branches.map(b=>{const k=Number(/路线(\d+)/.exec(b.title)?.[1]??0);return k%7===6?{branch_id:b.id,verdict:'out',fit:0,reason:'与本人想避免的结果冲突'}:{branch_id:b.id,verdict:'keep',fit:3-(k%4),reason:'与目标相关'};})};
   case 'explore_queries':return{items:input.branches.map((b,i)=>({branch_id:b.id,claims:[{text:'主张'+i,conditions:'日本',query:opts.capacity?`cap-${b.id}`:(SCENARIO[i]??`plain-${i}`)}]}))};
   case 'explore_verify':return{results:input.claims.flatMap(cl=>cl.pages.map(p=>{const v=VERIFY[p.url]??{verdict:'supports',excerpt:PLAIN_EXCERPT};return{evidence_id:p.evidence_id,verdict:v.verdict,directness:'direct',boundary:'日本的招聘市场',date:v.date??null,excerpt:v.excerpt,reprint_of:v.reprint_of??null};}))};
   case 'explore_plans':return{plans:input.branches.map((b,i)=>{const pos=st.plans=(st.plans??0)+1;const n=pos-1;
    const cost=n===2?[900000,1200000]:n===3?[null,null]:[50000*(n%5),100000+50000*(n%5)];
    return{branch_id:b.id,title:'候选'+b.title,summary:'概要'+n,why_fits:'因为本人说过“我做了三年运营”',premises:['前提'+n],needs:{cost_min:cost[0],cost_max:cost[1],currency:'JPY',weekly_hours_min:4,weekly_hours_max:8,earliest_done:'2027-06-30',income_min:null,income_max:null,income_per:'month',requires:[],tags:[],reversibility:n%3===0?'easy':'partial',months_min:3+n,months_max:6+n},
     entry_conditions:['作品集'],dependencies:['先访谈'],risks:['风险'+n],counterexamples:['反例'+n],unknowns:['未知'+n],failure_conditions:['三个月没有反馈'],
     first_validation:n===1?{action:'继续学习',why:'积累',inputs:[],artifact:'笔记',done_when:'学完',exit_when:'不想学',minutes:null,cost:'0'}:{action:'约两位从业者各聊 30 分钟并记录门槛',why:'成本最低',inputs:['联系人'],artifact:'一页访谈记录',done_when:'两次访谈都记录了门槛和花费',exit_when:'两周约不到人',minutes:120,cost:'几乎为零'},
     fallback:'退回留任调整'};})};
   case 'explore_diagnose':return{main:'主判断',bottlenecks:[{text:'还缺信息',type:'information',status:'insufficient',explanations:['解释一'],test:'检验一下',changes:'第一步',basis_claim_ids:[]}],cases:[]};
   case 'explore_review':{const cs=input.candidates;const live=cs.filter(x=>x.constraint!=='fail');const from=live.at(-1),into=live.at(-2);return{decisions:cs.map(x=>from&&into&&x.id===from.id?{branch_id:x.id,action:'merge',into:into.id,reason:'与另一条实质相同'}:{branch_id:x.id,action:'keep',into:null,reason:'保留'}),conflicts:[{branches:cs.slice(0,2).map(x=>x.id),about:'对周期的判断不同'}]};}
  }throw new Error('unexpected model call '+name);})();
  return reply(out);
 };
 return st;
}
const search=async(c,q)=>{const urls=HITS[q.query]??(q.query.startsWith('cap-')?[`https://${q.query.replace(/[^a-z0-9]/gi,'').slice(0,40)}.example.org/p`]:[plain(Number(q.query.split('-')[1]??0))]);return urls.map(u=>({url:u,title:'页面 '+u,snippet:''}));};
const fetcher=async url=>{const p=PAGES[url]??(/example\.org\/p$/.test(url)?{status:200,text:plainText}:{status:404,text:''});return new Response(p.status===200?`<html><body><p>${p.text}</p></body></html>`:'not found',{status:p.status,headers:{'content-type':'text/html; charset=utf-8'}});};

const model=makeModel();
const h=await createUnifiedHost({owner:'ex-a',clock,deps:{caller:model.caller,search,fetch:fetcher}});
const PRICE={model:'synthetic-test-model',currency:'USD',inputPerMillion:1_000_000,cachedInputPerMillion:null,outputPerMillion:2_000_000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-12'};
const budget=async owner=>h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:20_000_000,monthlyLimit:200_000_000,updatedAt:null,prices:[PRICE]}},{owner});
const ledger=owner=>Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE owner=?').get(owner).n);
const dbCount=(owner,run,state)=>Number(h.sql.prepare(`SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='branch' AND parent_id=?${state?' AND state=?':''}`).get(...[owner,run,...(state?[state]:[])]).n);
const drain=async(n=400)=>{const all=[];for(let i=0;i<n;i++){const r=await h.tick({maxSlices:1});if(!r.length){t+=10_000;const again=await h.tick({maxSlices:1});if(!again.length)break;all.push(...again);continue;}all.push(...r);}return all;};
const CONS=[{id:'b1',kind:'budget_max',amount:500000,currency:'JPY',label:'预算不超过 50 万日元'}];

try{
 await budget('ex-a');
 // ——— T02: one sentence, a material, understanding ——————————————————————
 const statement='我做了三年运营。我可能不适合做研究。想在一年内转到数据分析岗位，预算不超过 50 万日元。';
 const mtext='# 收入\n月收入 28 万日元，奖金另算。';const bytes=new TextEncoder().encode(mtext);
 const up=await h.ok('POST','/materials/upload-url',{filename:'收入.md',size:bytes.length});await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),bytes);
 await h.ok('POST',`/materials/${up.material.id}/process`,{},{idem:'parse-explore-1'});await drain();
 const made=await h.ok('POST','/explorations/understand',{statement,constraints:CONS,avoid:['辞职'],requested:30},{idem:'understand-0001'});
 eq(made.run.state,'draft','starts as a draft');ok(made.run.caseId,'a matter is created when none is given');
 eq((await h.ok('POST','/explorations/understand',{statement,constraints:CONS,avoid:['辞职'],requested:30},{idem:'understand-0001'})).run.id,made.run.id,'same key → same run');
 const runId=made.run.id;const caseId=made.run.caseId;
 // link the material to the matter, then let the understanding job run
 await h.ok('POST',`/cases/${caseId}/links`,{objectKind:'material',objectId:up.material.id,purpose:'探索方向'});
 model.materialId=up.material.id;
 await drain();
 let g=await h.ok('GET',`/explorations/${runId}`);
 eq(g.run.state,'needs_critical_input','critical questions block the start');
 const S=g.run.situation;
 eq(S.find(s=>s.text==='做了三年运营').kind,'fact','a quoted statement stays a fact');
 eq(S.find(s=>s.text==='可能不适合做研究').kind,'self_judgment','“我可能不适合做研究” stays a self-judgment (S01)');
 eq(S.find(s=>s.text==='已经掌握 SQL').kind,'inference','a fact without a verbatim source becomes an inference');
 eq(S.find(s=>s.text==='材料里写着月收入').kind,'fact','a fact quoted from a linked material stays a fact');
 ok(S.every(s=>s.confirmed===false),'nothing is confirmed by the model');
 const crit=g.run.understanding.missing.filter(m=>m.critical);eq(crit.length,3,'at most three critical questions');
 ok(g.run.understanding.missing.find(m=>m.text==='家里是否支持').assumption,'the fourth becomes an assumption');
 eq(g.run.suggestions.map(s=>s.kind),['deadline'],'a suggested constraint the person already gave is not suggested again');
 eq(await code(h.ok('POST','/explorations',{runId},{idem:'start-too-early'})),'REQUIRES_USER_INPUT','cannot start with open critical questions');
 eq(await code(h.ok('PATCH',`/explorations/${runId}`,{version:g.run.version-1,requested:40})),'VERSION_CONFLICT');
 const v1=g.run.version;
 g={run:(await h.ok('PATCH',`/explorations/${runId}`,{version:v1,answers:[{id:crit[0].id,answer:'不能低于 25 万日元'},{id:crit[1].id,assume:'先按不能搬家探索'},{id:crit[2].id,answer:'允许'}],
  situation:[...S.map(s=>s.text==='已经掌握 SQL'?{id:s.id,text:'会一点 SQL',kind:'fact',confirmed:true}:{id:s.id,text:s.text,kind:s.kind})],constraints:[...CONS,g.run.suggestions[0]],dismissSuggestion:g.run.suggestions[0].id})).run};
 eq(g.run.state,'ready','answered or assumed → ready');
 eq(g.run.situation.find(s=>s.text==='会一点 SQL').editedByUser,true,'the person corrected an inference');
 eq(g.run.constraints.length,2,'suggestion adopted');
 const est=await h.ok('GET',`/explorations/${runId}/estimate`);
 ok(est.priced&&est.range.low<=est.range.high&&est.range.high>0,'estimate is a range');ok(est.calls.min<=est.calls.max);ok(/不是报价/.test(est.note),'labelled as not a quote');

 // ——— T03 / T06: start, repeat, run ————————————————————————————————————
 const s1=await h.ok('POST','/explorations',{runId},{idem:'start-000001'});eq(s1.run.state,'queued');
 eq((await h.ok('POST','/explorations',{runId},{idem:'start-000001'})).jobId,s1.jobId,'repeated click returns the same job');
 eq(await code(h.ok('POST','/explorations',{runId},{idem:'start-000002'})),'STATE_CONFLICT','a second start is refused');
 eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_jobs WHERE target_id=? AND kind='exploration.run'").get(runId).n),1,'one job');
 eq(await code(h.ok('PATCH',`/explorations/${runId}`,{version:s1.run.version,requested:50})),'STATE_CONFLICT','no edits after the start');
 // A pre-dispatch state commit can retry safely. A paid result lost before its commit must instead stop;
 // that separate boundary is exercised by batch59/interrupted-cost-test.mjs, without repurchasing it.
 let failOnce=true;h.faults.beforeBatch=ss=>{if(failOnce&&ss.some(s=>/UPDATE u_records/.test(s.q)&&s.v.some(v=>typeof v==='string'&&v.startsWith('{')&&(()=>{try{const d=JSON.parse(v);return d.stage==='expand'&&d.state==='generating_candidates';}catch{return false;}})()))){failOnce=false;throw new Error('SQLITE_BUSY: database is locked');}};
 await drain();h.faults.beforeBatch=null;
 ok(!failOnce,'the storage failure happened');
 g=await h.ok('GET',`/explorations/${runId}`);
 eq(g.run.state,'completed',`run completed (${g.run.state}: ${JSON.stringify(g.run.gaps)})`);
 const C=g.run.counts;
 eq(C.generated,dbCount('ex-a',runId),'generated = branch records');eq(C.generated,30,'30 requested, 30 generated');
 eq(C.duplicates,dbCount('ex-a',runId,'duplicate'),'duplicates counted from records');ok(C.duplicates>0,'re-worded copies are duplicates');
 eq(C.rejected,dbCount('ex-a',runId,'screened_out')+dbCount('ex-a',runId,'rejected'));
 const runLedger=Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE owner=? AND run_id=?').get('ex-a',runId).n);eq(C.calls,runLedger,'calls shown = paid calls recorded for this run');
 eq(new Set(h.sql.prepare("SELECT id FROM u_records WHERE owner='ex-a' AND kind='branch'").all().map(r=>r.id)).size,C.generated,'no branch written twice');
 const rule=await h.ok('GET',`/explorations/${runId}/branches?state=screened_out&limit=50`);
 ok(rule.branches.some(b=>b.screen?.by==='rule'&&/80/.test(b.rejection)),'the branch that states 80 万日元 is screened out by the rule');
 ok(rule.branches.some(b=>b.screen?.by==='model'),'model screening reasons are kept');
 const dups=await h.ok('GET',`/explorations/${runId}/branches?state=duplicate&limit=3&offset=0`);eq(dups.total,C.duplicates);ok(dups.branches.length<=3&&dups.branches.every(b=>b.duplicateOf&&b.duplicateOfTitle),'duplicates name the branch they repeat');
 const page2=await h.ok('GET',`/explorations/${runId}/branches?limit=10&offset=10`);eq(page2.total,30);eq(page2.branches.length,10);ok(page2.branches[0].index>=10,'paged in index order');
 eq(await code(h.ok('GET',`/explorations/${runId}/branches?state=bogus`)),'VALIDATION_FAILED');

 const rep=await h.ok('GET',`/explorations/${runId}/report`);
 const rec=rep.candidates.filter(x=>x.recommended);
 ok(rec.length>=3&&rec.length<=5,`3–5 recommended routes (${rec.length})`);
 ok(rec.every(x=>x.tier!=='fail'&&!x.dropped),'no recommended route fails a hard constraint');
 const fail=rep.candidates.find(x=>x.constraint==='fail');ok(fail,'one route fails the budget');ok(fail.dropped&&/硬约束没有通过/.test(fail.dropped.reason),'it is dropped with the constraint basis (S08 guard)');
 eq(rep.candidates.at(-1).tier,'fail','the failing route ranks last');
 ok(rep.candidates.some(x=>x.constraint==='unknown'),'unknown cost stays unknown, not pass');
 ok(rep.candidates.some(x=>x.mergedInto),'a merge is recorded');
 {const run0=(await h.ok('GET',`/explorations/${runId}`)).run;ok(!(run0.notes??[]).some(n=>/可能有重叠/.test(n)),'no "same dimension may overlap" note: dimensions are contrast axes (removed after the 2026-11-12 live rerun)');}
 ok(rep.candidates.find(x=>x.firstValidation.action==='继续学习').firstValidation.vague,'“继续学习” is flagged as a vague first step (S05)');
 for(const x of rec)for(const f of ['whyFits','premises','needs','dependencies','risks','counterexamples','unknowns','failureConditions','firstValidation','fallback'])ok(x[f]!==undefined&&x[f]!==null&&x[f]!=='',`candidate has ${f}`);
 ok(rep.package&&rep.package.candidates.length===rec.length&&rep.package.snapshotHash.length===64,'decision package frozen with the snapshot hash');
 ok(rep.package.contentHash.length===64&&rep.package.firstAction,'package hash and first action');
 ok(rep.snapshot.materials.some(m=>m.id===up.material.id),'snapshot contains the linked material');
 // T08 sources
 const claim=q=>rep.claims.find(x=>x.query===q);const evOf=q=>rep.evidence.filter(e=>e.query===q);
 eq(claim('q-verified').status,'verified','two independent pages → verified (by rule)');
 eq(claim('q-reprint').status,'supported','a reprint of the same original counts once');eq(claim('q-reprint').independent,1);
 const dead=evOf('q-fake').find(e=>e.url.includes('dead'));eq(dead.access,'failed');eq(dead.excerpt,null,'no excerpt for a page that did not open');ok(/404/.test(dead.accessDetail));
 const fab=evOf('q-fake').find(e=>e.url.includes('c.example'));eq(fab.stance,'unknown','an excerpt not in the page is downgraded');eq(fab.checkedAgainstOriginal,false);
 eq(claim('q-fake').status,'unknown');
 eq(claim('q-contra').status,'contradicted');eq(claim('q-contra').conflict,true,'both sides kept');ok(evOf('q-contra').some(e=>e.stance==='contradicts'&&e.checkedAgainstOriginal));
 const old=evOf('q-stale')[0];eq(old.stale,true,'a 2019 page is stale');eq(old.publishedAt,'2019-01-15');eq(claim('q-stale').status,'unknown','a stale page does not support a claim');
 ok(rep.evidence.every(e=>!('pageText' in e)),'fetched page text is not sent to the page');
 ok(rep.candidates.some(x=>x.counterEvidenceIds.length),'counter-evidence stays attached to its route');
 eq(rep.claims.filter(x=>x.status==='verified').length,1,'only the claim with two independent sources is verified');

 // events (SSE)
 const ev=await h.http('GET',`/explorations/${runId}/events?after=0&wait=0`);
 eq(ev.headers.get('content-type'),'text/event-stream; charset=utf-8');const evText=new TextDecoder().decode(ev.body);
 ok(/event: stage/.test(evText)&&/event: done/.test(evText)&&/event: counts/.test(evText),'stage, counts and done events are streamed');
 const ids=[...evText.matchAll(/^id: (\d+)$/gm)].map(m=>Number(m[1]));ok(ids.length>10&&ids.every((x,i)=>!i||x>ids[i-1]),'ids increase');
 const resume=new TextDecoder().decode((await h.http('GET',`/explorations/${runId}/events?wait=0`,undefined,{headers:{'last-event-id':String(ids[5])}})).body);
 eq(Number(/^id: (\d+)$/m.exec(resume)[1]),ids[6],'resumes after Last-Event-ID');

 // T07 re-ranking
 const pr=await h.ok('POST',`/explorations/${runId}/priorities`,{cost:0,time:5,reversibility:0,evidence:5});
 eq(pr.ranked.at(-1).tier,'fail','re-ranking never lifts a failing route');ok(/不是成功概率/.test(pr.explain));
 eq(await code(h.ok('POST',`/explorations/${runId}/priorities`,{cost:9,time:1,reversibility:1,evidence:1})),'VALIDATION_FAILED');

 // export
 const exp=await h.ok('POST',`/explorations/${runId}/export`,{},{idem:'export-000001'});ok(exp.export.url);
 const file=await h.http('GET',exp.export.url.replace('/api/v2',''));eq(file.status,200);ok(/attachment; filename\*=UTF-8''/.test(file.headers.get('content-disposition')));
 const md=new TextDecoder().decode(file.body);
 for(const sec of ['## 处境快照','## 比较矩阵','## 关键不确定性','## 首个验证动作','## 候选路线','## 来源清单','## 附录：淘汰、合并和重复的路线'])ok(md.includes(sec),'export has '+sec);
 ok(md.includes('不是成功概率'),'the score is explained as an ordering tool');
 const expEn=await h.ok('POST',`/explorations/${runId}/export`,{},{lang:'en'});const mdEn=new TextDecoder().decode((await h.http('GET',expEn.export.url.replace('/api/v2',''))).body);
 ok(mdEn.includes('Comparison matrix'),'English export headings');
 if(process.env.SHOW_MD)console.error(md.slice(0,2600)+'\n=====\n'+mdEn.slice(0,2600));

 // revise with a changed budget fact
 const before=await h.ok('GET',`/explorations/${runId}`);
 const rv=await h.ok('POST',`/explorations/${runId}/revise`,{constraints:[{...CONS[0],amount:80000},g.run.constraints[1]]},{idem:'revise-000001'});
 eq(rv.run.revisionOf,runId);eq(rv.run.runVersion,2);eq(rv.run.state,'ready','constraint-only revision keeps the understanding');

 ok(rv.revision.summary.some(s=>/修改硬约束/.test(s)),'change summary');ok(rv.revision.affected.length>0&&rv.revision.affected.some(a=>a.before==='pass'&&a.after!=='pass'),'routes depending on the budget are marked affected');
 eq((await h.ok('GET',`/explorations/${runId}`)).run.version,before.run.version,'the old run is unchanged');
 eq(await code(h.ok('POST',`/explorations/${runId}/revise`,{},{idem:'revise-000002'})),'VALIDATION_FAILED');
 await h.ok('POST','/explorations',{runId:rv.run.id},{idem:'start-rev-0001'});await drain();
 const rep2=await h.ok('GET',`/explorations/${rv.run.id}/report`);
 ok(['completed','completed_with_gaps'].includes(rep2.run.state),'revised run delivered');ok(rep2.package.diffFrom&&rep2.package.diffFrom.packageId===rep.package.id&&rep2.package.diffFrom.affected.length,'new package carries diffFrom');
 eq(rep2.package.version,2);ok(rep2.package.snapshotHash.length===64,'new snapshot');
 eq((await h.ok('GET',`/explorations/${runId}`)).revisions.map(x=>x.id),[rv.run.id],'old run links its revision');

 // T01 another account
 for(const [m,p,b] of [['GET',`/explorations/${runId}`],['GET',`/explorations/${runId}/report`],['GET',`/explorations/${runId}/branches`],['GET',`/explorations/${runId}/events?wait=0`],['POST',`/explorations/${runId}/cancel`],['GET',exp.export.url.replace('/api/v2','')],['POST',`/explorations/${runId}/priorities`,{cost:1,time:1,reversibility:1,evidence:1}],['PATCH',`/explorations/${runId}`,{version:1}]])
  eq(await code(h.ok(m,p,b,{owner:'ex-other'})),'NOT_FOUND',`another account cannot ${m} ${p}`);
 eq((await h.ok('GET','/explorations',undefined,{owner:'ex-other'})).runs.length,0);

 // ——— T06 cancel while running ————————————————————————————————————————
 h.setOwner('ex-cancel');await budget('ex-cancel');
 const cm=makeModel({seed:11});h.setDeps({caller:cm.caller});
 const cr=await h.ok('POST','/explorations/understand',{statement:'容量测试：取消',requested:100},{idem:'cancel-run-01'});await drain();
 await h.ok('POST','/explorations',{runId:cr.run.id},{idem:'cancel-start-1'});
 let cancelled=false;cm.onCall=async name=>{if(name==='explore_branches'&&!cancelled){cancelled=true;const r=await h.ok('POST',`/explorations/${cr.run.id}/cancel`);eq(r.run.cancelRequested,true,'cancel requested while a call is in flight');}};
 await drain();
 const cg=await h.ok('GET',`/explorations/${cr.run.id}`);eq(cg.run.state,'cancelled');
 const callsAtCancel=cm.calls;ok(cg.run.counts.generated>0,'what was generated before the cancel is kept');
 ok(cg.spend.calls>=1,'spend is shown');ok(cg.run.gaps[0].includes('已取消'),'the reason is recorded');
 await drain();eq(cm.calls,callsAtCancel,'no call after the cancel');
 eq(cg.run.counts.generated,dbCount('ex-cancel',cr.run.id),'counts after cancel match records');
 eq((await h.ok('POST',`/explorations/${cr.run.id}/cancel`)).run.state,'cancelled','cancel is idempotent');
 // cancel before any slice ran
 const cq=await h.ok('POST','/explorations/understand',{statement:'容量测试：排队时取消',requested:10},{idem:'cancel-run-02'});await drain();
 await h.ok('POST','/explorations',{runId:cq.run.id},{idem:'cancel-start-2'});
 eq((await h.ok('POST',`/explorations/${cq.run.id}/cancel`)).run.state,'cancelled','a queued run cancels at once');
 eq(h.sql.prepare("SELECT state FROM u_jobs WHERE target_id=? AND kind='exploration.run'").get(cq.run.id).state,'cancelled');

 // ——— T05 per-run money cap ————————————————————————————————————————————
 // 2026-11-15: every call reserves its largest possible cost and a wave that does not fit whole is sent in parts, so the
 // cap is reached by what the calls really cost: the synthetic model reports realistic usage here (20k in, 6k out).
 h.setOwner('ex-money');await budget('ex-money');const mm=makeModel({seed:13});
 h.setDeps({caller:async(...xs)=>{const r=await mm.caller(...xs);return{...r,usage:{input_tokens:20000,output_tokens:6000,total_tokens:26000}};}});
 const mr=await h.ok('POST','/explorations/understand',{statement:'容量测试：金额上限',requested:100,budget:{money:200_000}},{idem:'money-run-01'});await drain();
 await h.ok('POST','/explorations',{runId:mr.run.id},{idem:'money-start-1'});await drain();
 const mg=await h.ok('GET',`/explorations/${mr.run.id}`);
 eq(mg.run.state,'completed_with_gaps','money cap → delivered with gaps');eq(mg.run.stopReason.code,'BUDGET_EXCEEDED');
 ok(mg.run.gaps.some(x=>/金额上限/.test(x))&&mg.run.gaps.some(x=>/没有生成|没有完成筛选|没有深入查证/.test(x)),'reason and unprocessed work are listed');
 ok(mg.spend.held<=200_000,`held money stays under the run cap (${mg.spend.held})`);ok(mg.run.counts.generated>0&&mg.run.counts.generated<100,`partial branches kept (${mg.run.counts.generated})`);

 // ——— 2026-11-15: a wave larger than the money left is sent in parts, not stopped ———————————————————————
 // At this price one search reserves about $0.26 (the pages it reads are billed as input), so $0.60 lets two go at once.
 h.setOwner('ex-split');await budget('ex-split');h.setDeps({caller:makeModel({seed:13}).caller});
 const sr=await h.ok('POST','/explorations/understand',{statement:'容量测试：分批发出',requested:100,budget:{money:600_000}},{idem:'split-run-0001'});await drain();
 await h.ok('POST','/explorations',{runId:sr.run.id},{idem:'split-start-001'});await drain();
 const sg=await h.ok('GET',`/explorations/${sr.run.id}`);
 ok(sg.run.stopReason?.code!=='BUDGET_EXCEEDED',`not stopped for money (${JSON.stringify(sg.run.stopReason)})`);
 eq(sg.run.counts.generated,100,'every branch generated');ok(sg.run.counts.searches>0,`searches made a few at a time (${sg.run.counts.searches})`);ok(sg.progress.candidates>0,'routes written');
 ok(sg.spend.held<=600_000,`held money stays under the run cap (${sg.spend.held})`);
 // ——— no amount of its own (the default): waves are sized by the deployer's per-run limit, so parallel searches are
 //     never refused halfway and the run is not stopped by its own wave ——————————————————————————————————
 h.setOwner('ex-runlimit');await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:600_000,monthlyLimit:200_000_000,updatedAt:null,prices:[PRICE]}},{owner:'ex-runlimit'});
 h.setDeps({caller:makeModel({seed:13}).caller});
 const lr=await h.ok('POST','/explorations/understand',{statement:'容量测试：只有部署上限',requested:100},{idem:'runlimit-run-01'});await drain();
 eq(lr.run.budget.money,null,'the run has no amount of its own');
 await h.ok('POST','/explorations',{runId:lr.run.id},{idem:'runlimit-start-1'});await drain();
 const lg=await h.ok('GET',`/explorations/${lr.run.id}`);
 ok(lg.run.stopReason?.code!=='BUDGET_EXCEEDED',`not stopped by a wave larger than the per-run limit (${JSON.stringify(lg.run.stopReason)})`);
 ok(lg.run.counts.searches>0&&lg.progress.candidates>0,`searches made and routes written (${lg.run.counts.searches})`);ok(lg.spend.held<=600_000,'held money stays under the per-run limit');
 // ——— searches through the provider path (not the injected test search): each reserves its largest possible cost —
 //     the pages it reads billed as input on up to 3 turns, plus 2 search fees — and settles to what it reports ———
 const P=await import('../../lib/server/unified/providers.ts'),BL=await import('../../lib/unified/budget-logic.ts'),{ApiError}=await import('../../lib/server/store.ts');
 const SP={...PRICE,searchPerCall:10_000};
 const priceWith=async(owner,price,runLimit=5_000_000)=>h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit,monthlyLimit:200_000_000,updatedAt:null,prices:[price]}},{owner});
 // the model for structured calls, and the hosted search for bodies with tools (429 when asked)
 const provCaller=(m,sent,{rate=false}={})=>async(body,...rest)=>{
  if(!body.tools)return m.caller(body,...rest);
  const query=body.input.at(-1).content;sent.push({query,maxToolCalls:body.max_tool_calls,maxOutput:body.max_output_tokens});
  if(rate)throw new ApiError(429,'provider_rate','模型服务正受限，本批暂停，原输入保留。');
  const hits=await search(null,{query});
  return{status:'completed',model:'synthetic-test-model',usage:{input_tokens:30000,output_tokens:400,total_tokens:30400},
   output:[{type:'web_search_call',status:'completed'},{type:'message',content:[{type:'output_text',text:'找到的网页',annotations:hits.map(x=>({type:'url_citation',url:x.url,title:x.title,start_index:0,end_index:1}))}]}]};};
 const searchRows=owner=>h.sql.prepare("SELECT call_key,reserved,settled,state,searches FROM u_ledger WHERE owner=? AND provider='openai_web_search'").all(owner);
 const runOf=async(owner,statement,requested,extra={})=>{const r=await h.ok('POST','/explorations/understand',{statement,requested,...extra},{idem:owner+'-run-0001'});await drain();
  await h.ok('POST','/explorations',{runId:r.run.id},{idem:owner+'-start-001'});await drain();return h.ok('GET',`/explorations/${r.run.id}`);};

 h.setOwner('ex-provsearch');await priceWith('ex-provsearch',SP);const sentSearch=[];
 h.setDeps({search:undefined,caller:provCaller(makeModel({seed:13}),sentSearch)});
 await runOf('ex-provsearch','容量测试：经过供应方的检索',30);
 const srows=searchRows('ex-provsearch');
 ok(srows.length>0&&srows.length===sentSearch.length,`every search went through a reservation (${srows.length} / ${sentSearch.length})`);
 ok(sentSearch.every(x=>x.maxToolCalls===P.SEARCH_TOOL_CALLS&&x.maxOutput===P.SEARCH_MAX_OUTPUT),'the request asks for what was reserved');
 const bound=new Set(sentSearch.map(x=>BL.maxCost(SP,P.searchCallMaxInput(x.query),P.SEARCH_MAX_OUTPUT,P.SEARCH_TOOL_CALLS)));
 ok(srows.every(r=>bound.has(Number(r.reserved))),`reserved exactly the provider's bound for its query (${srows[0]?.reserved})`);
 ok(srows.every(r=>Number(r.reserved)>=2*128_000+2*10_000+900*2),'that bound covers the pages read on later turns and both search fees');
 // 30000 in + 400 out + 1 search at this price = 30000 + 800 + 10000
 ok(srows.every(r=>r.state==='settled'&&Number(r.settled)===40_800),'settled to the reported usage');

 // ——— not even one search fits: searches are skipped with the reason, and the routes are still written ———————
 h.setOwner('ex-nosearch');await priceWith('ex-nosearch',SP,20_000_000);const sentNone=[];
 h.setDeps({search:undefined,caller:provCaller(makeModel({seed:13}),sentNone)});
 const ns=await runOf('ex-nosearch','容量测试：检索放不下',100,{budget:{money:200_000}});
 eq(ns.run.counts.searches,0,'no search sent');eq(sentNone.length,0,'the hosted search was never called');eq(searchRows('ex-nosearch').length,0,'no search reserved');
 ok(JSON.stringify(ns.run).includes('剩下的金额不够按最高可能费用预留一次检索'),'the reason is said');
 ok(ns.progress.candidates>0,`routes are still written (${ns.run.state}, ${JSON.stringify(ns.run.stopReason)})`);ok(ns.spend.held<=200_000,'held money stays under the run cap');

 // ——— a rate-limited search fails that claim only: released, not retried, the run goes on ——————————————————
 h.setOwner('ex-search429');await priceWith('ex-search429',SP);const sent429=[];
 h.setDeps({search:undefined,caller:provCaller(makeModel({seed:13}),sent429,{rate:true})});
 const rg=await runOf('ex-search429','容量测试：检索限流',30);
 const r429=searchRows('ex-search429');
 ok(r429.length>0&&r429.every(r=>r.state==='released'),`every rate-limited search was released (${r429.map(r=>r.state).join(',')})`);
 eq(new Set(sent429.map(x=>x.query)).size,sent429.length,'no claim was searched twice');
 ok(['completed','completed_with_gaps'].includes(rg.run.state)&&rg.progress.candidates>0,`the run still delivers routes (${rg.run.state})`);
 ok(rg.run.gaps.some(x=>/检索失败/.test(x)),'the failed searches are listed');eq(rg.spend.held,rg.spend.spent,'nothing left held for the refused searches');

 // ——— no search price: searches are skipped with the reason, the routes are still written —————————————————
 h.setOwner('ex-noprice');await priceWith('ex-noprice',PRICE);const sentNp=[];
 h.setDeps({search:undefined,caller:provCaller(makeModel({seed:13}),sentNp)});
 const npr=await h.ok('GET','/health');eq(npr.search.priced,false,'health says the search has no price');
 const np=await runOf('ex-noprice','容量测试：没有检索价格',30);
 eq(sentNp.length,0,'no search sent');ok(JSON.stringify(np.run).includes('价格表里没有检索的价格'),'the reason is said');
 ok(np.progress.candidates>0,`routes are still written (${np.run.state}, ${JSON.stringify(np.run.stopReason)})`);
 h.setDeps({search});

 // ——— a tight call cap with searches off still delivers (found in the 2026-11-12 live check: 9 calls, 0 searches
 //     reserved verification calls that could never happen and generated nothing) ———————————————————————
 h.setOwner('ex-tight');await budget('ex-tight');h.setDeps({caller:makeModel({seed:17}).caller});
 const tr=await h.ok('POST','/explorations/understand',{statement:'容量测试：调用上限很紧',requested:10,budget:{maxCalls:9,maxSearches:0}},{idem:'tight-run-0001'});await drain();
 const te=await h.ok('GET',`/explorations/${tr.run.id}/estimate`);ok(te.calls.max<=9,`no verification calls are planned without searches (max ${te.calls.max})`);
 await h.ok('POST','/explorations',{runId:tr.run.id},{idem:'tight-start-001'});await drain();
 const tg=await h.ok('GET',`/explorations/${tr.run.id}`);
 ok(['completed','completed_with_gaps'].includes(tg.run.state),`tight cap still delivers (${tg.run.state})`);ok(tg.run.counts.generated>0,'branches were generated');
 ok(tg.run.counts.calls<=9,`stays within the call cap (${tg.run.counts.calls})`);eq(tg.run.counts.searches,0,'no search');ok(tg.progress.candidates>0,'candidate routes delivered');
 eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_ledger WHERE owner='ex-tight' AND call_key LIKE '%:queries'").get().n),0,'no query-planning call when searches are off');
 ok((await h.ok('GET',`/explorations/${tr.run.id}/report`)).claims.length>0,'premises are still listed as claims to check');

 // ——— no key, no budget ————————————————————————————————————————————————
 h.setOwner('ex-nokey');h.setDeps({caller:undefined});
 const nk=await h.ok('POST','/explorations/understand',{statement:'我不知道下一步怎么选'},{idem:'nokey-run-01'});await drain();
 let ng=await h.ok('GET',`/explorations/${nk.run.id}`);eq(ng.run.understandState,'failed');eq(ng.run.understandError.code,'PROVIDER_UNAVAILABLE');eq(ng.health.model.configured,false,'health says not connected');
 await h.ok('POST','/explorations',{runId:nk.run.id},{idem:'nokey-start-01'});await drain();
 ng=await h.ok('GET',`/explorations/${nk.run.id}`);eq(ng.run.state,'failed','no key → failed, nothing invented');ok(/AI 尚未连接/.test(ng.run.error));eq(ng.run.counts.generated,0);eq(ng.progress.candidates,0);
 h.setOwner('ex-nobudget');h.setDeps({caller:makeModel({seed:3}).caller});
 const nb=await h.ok('POST','/explorations/understand',{statement:'容量测试：没有预算'},{idem:'nobudget-run1'});await drain();
 eq((await h.ok('GET',`/explorations/${nb.run.id}`)).run.understandError.code,'BUDGET_UNCONFIGURED','no budget → no paid call');
 eq((await h.ok('GET',`/explorations/${nb.run.id}/estimate`)).priced,false,'estimate says price not configured');
 eq(ledger('ex-nobudget'),0);
 // once a budget exists, a failed understanding can be retried (a new job, no duplicate)
 await budget('ex-nobudget');
 const again2=await h.ok('POST',`/explorations/${nb.run.id}/understand`,{},{idem:'nobudget-retry1'});ok(again2.jobId);await drain();
 eq((await h.ok('GET',`/explorations/${nb.run.id}`)).run.state,'ready','retried understanding succeeds');
 eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_jobs WHERE target_id=? AND kind='exploration.understand'").get(nb.run.id).n),2,'one job per attempt');

 // ——— direct start with a matter, and no feasible route ————————————————————————
 h.setOwner('ex-none');await budget('ex-none');h.setDeps({caller:makeModel({seed:21}).caller});
 const mc=await h.ok('POST','/cases',{title:'没有可行路线的事项',goal:''});
 const dr=await h.ok('POST','/explorations',{caseId:mc.case.id,statement:'容量测试：期限早已过去',requested:10,constraints:[{id:'d1',kind:'deadline',date:'2020-01-01',label:'2020 年前完成'}]},{idem:'direct-start-01'});
 eq(dr.run.state,'queued','direct start: matter + sentence → queued');eq(dr.run.stage,'understand','understanding runs inside the job');
 await drain();
 const nr=await h.ok('GET',`/explorations/${dr.run.id}/report`);
 eq(nr.package.candidates.length,0,'no route meets an impossible deadline');ok(nr.candidates.length>0&&nr.candidates.every(x=>x.tier==='fail'&&x.dropped),'every route is shown as failing, none recommended');
 ok(nr.package.gatherActions.length>0&&nr.package.firstAction,'evidence-gathering actions are delivered instead');ok(/没有找到可行的路线/.test(nr.package.note),'and it says so');
 ok(!nr.package.gatherActions.some(a=>/直接辞职/.test(a.text)),'an irreversible probe is not offered (S11 guard)');

 // ——— T04 capacity at 100 and 500 ——————————————————————————————————————
 const capacity=async(owner,n)=>{
  h.setOwner(owner);await budget(owner);const m=makeModel({seed:n,capacity:true});h.setDeps({caller:m.caller});
  const r=await h.ok('POST','/explorations/understand',{statement:`容量测试：${n} 个逻辑分支`,requested:n},{idem:`cap-${n}-understand`});await drain();
  eq((await h.ok('GET',`/explorations/${r.run.id}`)).run.state,'ready');
  const started=Date.now();await h.ok('POST','/explorations',{runId:r.run.id},{idem:`cap-${n}-start-01`});await drain(800);const ms=Date.now()-started;
  const x=await h.ok('GET',`/explorations/${r.run.id}`);const rp=await h.ok('GET',`/explorations/${r.run.id}/report`);const c=x.run.counts;
  ok(['completed','completed_with_gaps'].includes(x.run.state),`${n}: delivered (${x.run.state} ${JSON.stringify(x.run.gaps)})`);
  eq(c.requested,n);ok(c.generated<=n,`${n}: never more than requested`);
  eq(c.generated,dbCount(owner,r.run.id),`${n}: generated = branch records`);
  eq((await h.ok('GET',`/explorations/${r.run.id}/branches?limit=1`)).total,c.generated,`${n}: page total = counts`);
  eq(c.duplicates,dbCount(owner,r.run.id,'duplicate'),`${n}: duplicates from records`);eq((await h.ok('GET',`/explorations/${r.run.id}/branches?state=duplicate&limit=1`)).total,c.duplicates);
  ok(c.duplicates>=m.copies()*0.9&&c.duplicates>0,`${n}: re-worded copies counted as duplicates (${c.duplicates}/${m.copies()})`);
  eq(c.evaluated+c.duplicates+dbCount(owner,r.run.id,'generated'),c.generated,`${n}: every branch is in exactly one bucket`);
  const verified=rp.claims.filter(x=>x.status==='verified').length;ok(verified<=2*12&&rp.claims.length<=24,`${n}: ${verified} verified claims from ${rp.claims.length} checked — not ${n}`);
  ok(rp.candidates.length<=12,`${n}: deep look limited to ${rp.candidates.length} routes`);
  eq(c.calls,Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger WHERE owner=? AND run_id=?').get(owner,r.run.id).n),`${n}: calls = ledger rows`);
  ok(c.calls<=x.run.budget.maxCalls,`${n}: within the call limit`);
  return{n,state:x.run.state,generated:c.generated,duplicates:c.duplicates,evaluated:c.evaluated,rejected:c.rejected,candidates:rp.candidates.length,recommended:rp.candidates.filter(x=>x.recommended).length,calls:c.calls,searches:c.searches,verified,ms};
 };
 const cap100=await capacity('cap-100',100),cap500=await capacity('cap-500',500);
 eq(cap500.generated>cap100.generated,true,'500 explores more than 100');

 // ——— sample space ——————————————————————————————————————————————————————
 h.setOwner('ex-a');
 await h.ok('POST','/demo/seed',undefined,{demo:true});await h.ok('POST','/demo/seed',undefined,{demo:true});
 const dl=await h.ok('GET','/explorations',undefined,{demo:true});eq(dl.runs.length,1,'one sample run, seeded once');
 const ds=await h.ok('GET',`/explorations/${dl.runs[0].id}/report`,undefined,{demo:true});
 ok(ds.run.demo&&/示例/.test(ds.run.title),'sample run is titled as a sample');ok(['completed','completed_with_gaps'].includes(ds.run.state),'sample run is finished');
 ok(ds.candidates.some(x=>x.recommended),'sample has routes');ok(ds.candidates.every(x=>/示例/.test(x.title)),'every sample route is labelled');
 ok(ds.candidates.some(x=>x.constraint==='fail'&&!x.recommended),'sample shows a route failing a hard constraint');
 eq(ds.run.searchStatus,'not_connected','sample space does not search');ok(ds.candidates.every(x=>x.evidenceCoverage===0),'no evidence claimed in the sample');
 ok(ds.run.counts.duplicates>0,'sample shows duplicates counted separately');
 eq(await code(h.ok('GET',`/explorations/${dl.runs[0].id}`)),'NOT_FOUND','real space cannot see the sample run');
 ok(!(await h.ok('GET','/explorations')).runs.some(r=>r.seed),'sample run is not in the real list');
 const du=await h.ok('POST','/explorations/understand',{statement:'示例空间里试一次',requested:30},{demo:true});await drain();
 let dg=await h.ok('GET',`/explorations/${du.run.id}`,undefined,{demo:true});eq(dg.run.state,'needs_critical_input');
 await h.ok('PATCH',`/explorations/${du.run.id}`,{version:dg.run.version,answers:dg.run.understanding.missing.filter(m=>m.critical).map(m=>({id:m.id,answer:'示例回答'}))},{demo:true});
 await h.ok('POST','/explorations',{runId:du.run.id},{demo:true,idem:'demo-start-0001'});await drain();
 dg=await h.ok('GET',`/explorations/${du.run.id}`,undefined,{demo:true});ok(['completed','completed_with_gaps'].includes(dg.run.state),'a sample-space run completes with sample output');
 ok(dg.run.counts.generated<30&&dg.run.notes.some(n=>/凑数量/.test(n)),'the sample generator runs out of distinct ideas and the run stops expanding instead of padding');
 eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_ledger WHERE owner LIKE 'demo::%'").get().n),0,'sample space costs nothing');
 eq((await h.ok('GET',`/explorations/${du.run.id}/estimate`,undefined,{demo:true})).demo,true);

 // ——— catalog covers the module ————————————————————————————————————————————
 const i18n=await import('../b33/i18n-scan.mjs');const {core,AREAS,CATALOG}=await i18n.loadCatalog();
 const files=['components/unified/u-explore.tsx','lib/server/unified/explore.ts','lib/unified/explore-logic.ts','lib/unified/explore-report.ts','lib/unified/explore-demo.ts','lib/unified/explore-schemas.ts','lib/unified/explore-diagnose.ts'];
 const shapes=new Set(Object.keys(CATALOG).map(i18n.keyShape));const lack=[];
 for(const f of files){const r=i18n.scanUI(f);for(const x of r.literals)if(!CATALOG[x.text])lack.push(`${f}:${x.line} ${x.text}`);for(const x of r.jsx)lack.push(`${f}:${x.line} JSX ${x.text}`);for(const x of r.templates)if(!shapes.has(x.text))lack.push(`${f}:${x.line} template ${x.text}`);}
 if(lack.length)console.error(lack.slice(0,60).join('\n'));
 eq(lack.length,0,`every Chinese text of the module has a catalog entry (${lack.length} missing)`);
 const mine=AREAS.uExplore;const HAN=/[㐀-鿿]/;const names=s=>[...new Set([...s.matchAll(/\{(\w+)(?::[^{}]*)?\}/g)].map(m=>m[1]))].sort().join();
 const SIMPLIFIED=/[资发设这们说时么还问题进过认应让处东车见话读选项页标确务调网级线达运远边产专识关开门间长动现经对实记习范导规则档录归链传译语种类显节输并从为]/;
 const bad=[];for(const [k,[en,ja]] of Object.entries(mine)){if(names(k)!==names(en)||names(k)!==names(ja))bad.push('names '+k);if(HAN.test(en.replace(/【[^】]*】/g,'')))bad.push('Chinese in English '+k);if(SIMPLIFIED.test(ja.replace(/【[^】]*】/g,'')))bad.push('simplified in Japanese '+k+' → '+ja);if(!HAN.test(core.fixedText(k)))bad.push('no Chinese of its own '+k);}
 for(const [area,cat] of Object.entries(AREAS)){if(area==='uExplore')continue;for(const [k,v] of Object.entries(cat))if(mine[k]&&(mine[k][0]!==v[0]||mine[k][1]!==v[1]))bad.push(`conflicts with ${area}: ${k}`);}
 if(bad.length)console.error(bad.slice(0,40).join('\n'));
 eq(bad.length,0,`catalog entries are consistent (${bad.length} problems)`);
 eq(core.translateText(CATALOG,'en','这次探索不存在，或不属于当前账户。').includes('exploration'),true,'not-found message of this module translates');

 console.log(JSON.stringify({passed:true,checks,main:{generated:C.generated,duplicates:C.duplicates,calls:C.calls,searches:C.searches,recommended:rec.length},capacity:[cap100,cap500],realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
