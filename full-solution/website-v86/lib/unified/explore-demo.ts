// 探索方向 — sample space only (2026-11-12). Fixed sample output for every model step of an exploration run, so the
// separate sample space can show the whole flow without AI. Every text says it is a sample; nothing here is presented as
// an analysis of the person's situation. The generator only knows eight distinct sample directions: asked for more, it
// writes re-worded copies, which the run's duplicate check counts as duplicates — the capacity target is never padded
// with fake variety. Never used for real records (providers.ts only calls it inside the sample namespace). Pure: no I/O.
import type {Constraint} from './explore-logic';

const ROUTES=[
 {dim:'示例维度：留在现岗位调整',title:'示例路线：在现公司内部转到数据岗位',hypothesis:'示例假设：公司内部已经有数据需求，内部转岗比外部求职门槛低。',mechanism:'示例机制：先在现岗位接手数据整理工作，用内部项目证明能力，再申请调岗。',resources:'示例资源：每周约 5 小时，上司同意，现有业务数据。',tradeoff:'示例取舍：收入稳定，但进度取决于公司内部名额。',premise:'示例前提：公司内部有数据岗位且接受内部申请。'},
 {dim:'示例维度：留在现岗位调整',title:'示例路线：把运营工作做成数据驱动的运营',hypothesis:'示例假设：不换岗位也能积累数据分析经验。',mechanism:'示例机制：在现岗位用数据复盘活动效果，形成可展示的分析报告。',resources:'示例资源：每周约 3 小时，表格工具，现有活动数据。',tradeoff:'示例取舍：风险最低，但职位名称不变，外部认可有限。',premise:'示例前提：能拿到活动数据并被允许做复盘。'},
 {dim:'示例维度：同行业换职能',title:'示例路线：去同行业公司应聘初级数据分析',hypothesis:'示例假设：行业经验可以弥补技术经验的不足。',mechanism:'示例机制：用运营经验加作品集，投递同行业的初级分析岗位。',resources:'示例资源：每周约 8 小时准备作品集，两三个月求职时间。',tradeoff:'示例取舍：可能短期降薪，但职位直接对口。',premise:'示例前提：目标公司愿意招有行业经验的新手分析师。'},
 {dim:'示例维度：同行业换职能',title:'示例路线：先转到增长或用户研究岗位过渡',hypothesis:'示例假设：介于运营和分析之间的岗位更容易进入。',mechanism:'示例机制：先换到对数据要求较高的增长岗位，两年内再转分析。',resources:'示例资源：每周约 4 小时，现有运营成果。',tradeoff:'示例取舍：路径更长，但每一步风险较小。',premise:'示例前提：增长岗位确实会用到数据分析。'},
 {dim:'示例维度：先学习再转',title:'示例路线：在职读线上证书课程',hypothesis:'示例假设：系统学习能补上统计和编程基础。',mechanism:'示例机制：在职完成一门线上课程和结课项目，再开始求职。',resources:'示例资源：学费约 10 万日元，每周 6 到 8 小时，持续半年。',tradeoff:'示例取舍：花时间和学费，证书的认可度不确定。',premise:'示例前提：能保证每周固定的学习时间。'},
 {dim:'示例维度：先学习再转',title:'示例路线：辞职全职读研究生课程',hypothesis:'示例假设：学位能一次性解决背景不足的问题。',mechanism:'示例机制：辞职后全职读一年制课程，毕业后求职。',resources:'示例资源：学费和生活费约 200 万日元，全职一年。',tradeoff:'示例取舍：投入最大、最难回头，但背景变化最明显。',premise:'示例前提：有足够的储蓄，并能通过入学审核。'},
 {dim:'示例维度：副业试水',title:'示例路线：接小型数据分析外包',hypothesis:'示例假设：真实客户项目比课程更能证明能力。',mechanism:'示例机制：在副业平台接小额数据整理和报表项目，积累案例。',resources:'示例资源：每周约 5 小时，一台电脑，平台账号。',tradeoff:'示例取舍：收入少而不稳定，但能快速得到真实反馈。',premise:'示例前提：公司允许副业，平台上有适合新手的项目。'},
 {dim:'示例维度：副业试水',title:'示例路线：做公开数据分析作品集',hypothesis:'示例假设：公开作品能让招聘方直接看到能力。',mechanism:'示例机制：每月用公开数据完成一个分析项目并公开发布。',resources:'示例资源：每周约 4 小时，公开数据集，免费工具。',tradeoff:'示例取舍：几乎不花钱，但需要长期坚持，反馈较慢。',premise:'示例前提：能找到和目标岗位相关的公开数据。'},
] as const;
export const DEMO_DIMS=[...new Set(ROUTES.map(r=>r.dim))];
const SIDE_JOB='示例：公司允许副业';
const PLAN:Record<number,{cost:[number|null,number|null];hours:[number|null,number|null];months:[number|null,number|null];rev:'easy'|'partial'|'hard'|'unknown';tags:string[];req:string[]}>={
 0:{cost:[0,0],hours:[3,5],months:[3,9],rev:'easy',tags:[],req:[]},1:{cost:[0,0],hours:[2,3],months:[2,6],rev:'easy',tags:[],req:[]},
 2:{cost:[0,30000],hours:[6,8],months:[3,6],rev:'partial',tags:[],req:[]},3:{cost:[0,0],hours:[3,4],months:[6,24],rev:'partial',tags:[],req:[]},
 4:{cost:[80000,400000],hours:[6,8],months:[6,6],rev:'easy',tags:[],req:[]},5:{cost:[1500000,2500000],hours:[40,50],months:[12,12],rev:'hard',tags:['示例：辞职'],req:[]},
 6:{cost:[0,10000],hours:[4,6],months:[1,6],rev:'easy',tags:[],req:[SIDE_JOB]},7:{cost:[0,0],hours:[3,4],months:[3,12],rev:'easy',tags:[],req:[]},
};

const routeOf=(title:string)=>ROUTES.findIndex(r=>title.startsWith(r.title));
// (the demo screen also recognizes re-worded copies by their prefix)

/** Sample output for one model step. `name` is the call's schema name (explore_<step>). */
export function demoOutput(name:string,input:any):unknown{
 switch(name){
  case 'explore_understand':return{
   title:'示例探索',
   items:[
    {text:'示例：你的陈述会在这里拆成事实、偏好、约束、推断和未知，事实都附逐字出处。',kind:'inference',source_type:'none',quote:null,material_id:null,important:true},
    {text:'示例：找不到逐字出处的内容只记为推断，不当作事实。',kind:'inference',source_type:'none',quote:null,material_id:null,important:false},
    {text:'示例：可以接受的最低收入还不清楚。',kind:'unknown',source_type:'none',quote:null,material_id:null,important:true},
   ],
   decide:'示例：在几条方向里选一条，先用低成本的方式验证。',hard_constraints:['示例：每周能投入的时间有限'],compare:['示例：花费','示例：需要的时间','示例：能不能回头'],
   missing:[
    {text:'示例：可以接受的最低月收入是多少？',critical:true,why:'示例：它决定哪些需要降薪的路线必须排除。',assumption:null},
    {text:'示例：每周能稳定投入几小时？',critical:false,why:'示例：它影响学习类路线需要多久。',assumption:'示例：先按每周 8 小时估计。'},
   ],
   constraint_suggestions:[{kind:'weekly_hours_max',label:'示例：每周最多 10 小时',amount:null,currency:null,hours:10,date:null,per:null,requirement:null,tag:null}],
  };
  case 'explore_dimensions':return{
   goal_hypotheses:[{goal:'示例目标：做数据分析的正式岗位',values:'示例：专业成长',would_mean:'示例：需要补技术基础'},{goal:'示例目标：在现岗位多用数据',values:'示例：稳定',would_mean:'示例：职位名称可能不变'}],
   dimensions:DEMO_DIMS.map(d=>({name:d,why:'示例：这是一个可以展开的方向角度。'})),
   probes:[{action:'示例试探：约一位做数据分析的前辈聊 30 分钟',reversible:true,cost:'示例：一杯咖啡',tells_apart:[0,1]},{action:'示例试探：用一个周末完成一份小分析',reversible:true,cost:'示例：一个周末',tells_apart:[0]}],
  };
  case 'explore_branches':{
   // Batch 1 writes each distinct sample direction once, then a few re-worded copies; later batches only copies.
   const n=Math.max(0,Math.min(25,Number(input?.count)||0)),first=Number(input?.batch)===1;const out:any[]=[];
   if(first)for(const r of ROUTES.slice(0,n))out.push(r);
   const copies=Math.min(n-out.length,3);
   for(let i=0;i<copies;i++){const r=ROUTES[(i+(Number(input?.batch)||0))%ROUTES.length];out.push({...r,title:'{title}（换个说法）'.replace('{title}',r.title)});}
   return{branches:out.map(r=>({title:r.title,hypothesis:r.hypothesis,mechanism:r.mechanism,key_resources:r.resources,tradeoff:r.tradeoff,premise:r.premise,dimension:r.dim,questions:['示例问题：这条路线最需要先确认什么？']}))};
  }
  case 'explore_screen':return{results:(input?.branches??[]).map((b:any)=>{const i=routeOf(String(b.title??''));
   return i===5?{branch_id:b.id,verdict:'out',fit:0,reason:'示例：需要辞职全职投入，和“每周最多 10 小时”冲突。'}:{branch_id:b.id,verdict:'keep',fit:i===0||i===2?3:i===4||i===7?2:1,reason:'示例：与本人想要的变化相关，没有明显冲突。'};})};
  case 'explore_queries':return{items:(input?.branches??[]).map((b:any)=>({branch_id:b.id,claims:[{text:'示例主张：这条路线的门槛和费用需要用公开资料核对。',conditions:'示例：以本人所在地区为准',query:'示例检索词'}]}))};
  case 'explore_verify':return{results:[]};
  case 'explore_plans':{
   const cur=String(input?.currency??'JPY');
   return{plans:(input?.branches??[]).map((b:any)=>{const i=Math.max(0,routeOf(String(b.title??'')));const r=ROUTES[i],p=PLAN[i];
    return{branch_id:b.id,title:r.title,summary:'示例：这是一条示例路线的概要，不是 AI 对你处境的分析。',why_fits:'示例：这里会引用你的原话，说明这条路线为什么可能适合你。',
     premises:[r.premise],needs:{cost_min:p.cost[0],cost_max:p.cost[1],currency:cur,weekly_hours_min:p.hours[0],weekly_hours_max:p.hours[1],earliest_done:null,income_min:null,income_max:null,income_per:'month',requires:p.req,tags:p.tags,reversibility:p.rev,months_min:p.months[0],months_max:p.months[1]},
     entry_conditions:['示例：进入这条路线前需要满足的条件'],dependencies:['示例：先完成第一步验证，再决定是否投入更多'],risks:['示例：主要风险会写在这里'],counterexamples:['示例：如果前提不成立，这条路线就不适合'],
     unknowns:['示例：还需要确认的未知点'],failure_conditions:['示例：三个月内没有任何反馈就停下'],
     first_validation:{action:'示例验证：找两位做过这条路线的人各聊 30 分钟，记下他们的入门条件',why:'示例：成本最低，最快减少不确定',inputs:['示例：两位联系人'],artifact:'示例：一页访谈记录',done_when:'示例：两次访谈都记下了门槛和花费',exit_when:'示例：两周内约不到人就换另一条路线验证',minutes:120,cost:'示例：几乎不花钱'},
     fallback:'示例：如果走不通，退回到风险更低的路线。'};})};
  }
  case 'explore_diagnose':return{main:'示例：这里会写一句当前最影响判断的卡点，以及凭什么这样判断。',
   bottlenecks:[{text:'示例：最低能接受的收入还不清楚，几条路线的取舍都取决于它。',type:'information',status:'insufficient',explanations:['示例：可能是还没算过每月的固定开支。','示例：也可能是收入要求会随路线变化。'],test:'示例：列出过去三个月的实际开支，就能分辨。',changes:'示例：决定先比较哪两条路线。',basis_claim_ids:[]},
    {text:'示例：入门门槛还没有用公开资料核对。',type:'external_gate',status:'insufficient',explanations:['示例：可能需要特定资格。','示例：也可能只看作品。'],test:'示例：查两家招聘方的公开要求。',changes:'示例：第一步先补哪种材料。',basis_claim_ids:[]}],
   cases:[]};
  case 'explore_review':return{decisions:(input?.candidates??[]).map((x:any)=>({branch_id:x.id,action:'keep',into:null,reason:'示例：与其他路线实质不同，保留比较。'})),conflicts:[]};
 }
 return null;
}

/** The finished sample run the sample space starts with. */
export const DEMO_SEED={
 seed:'explore-sample-v1',
 caseTitle:'示例：要不要从运营转做数据分析',
 title:'示例：从运营转做数据分析',
 statement:'示例：我做了三年运营，想转做数据分析，但不知道先学习还是直接换岗。',
 resources:'示例：每周晚上和周末有一些时间，有少量储蓄。',
 avoid:['示例：辞职'],
 requested:30,
 constraints:[{id:'demo-hours',kind:'weekly_hours_max',hours:10,label:'示例：每周最多 10 小时'},{id:'demo-budget',kind:'budget_max',amount:300000,currency:'JPY',label:'示例：花费不超过 30 万日元'},
  {id:'demo-side-job',kind:'eligibility',requirement:SIDE_JOB,status:'not_met',label:'示例：公司不允许副业'}] as Constraint[],
 answer:'示例回答：月收入不能低于 25 万日元。',
};
