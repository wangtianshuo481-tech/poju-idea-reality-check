import {breakthroughGuidance} from '../breakthrough-methods';
// 破局决策 server (product A, 2026-11-11). Routes under /api/decisions. One object per matter, kind 'decision'.
//   create → frame (AI: goals/facts/unknowns/constraints/values with verbatim evidence) → owner corrects
//   → routes (AI proposes actions + 2–4 routes + flip conditions; checks are deterministic, in decision-types)
//   → choose → next (AI writes the first usable piece; the owner's edits are kept)
//   → receipts (AI proposes which elements a new fact changes; owner applies) → only dependent routes go stale
//   → routes/update (AI rewrites only the stale routes).
import {z} from 'zod';
import {C,begin,save,aiStep,meta,ownerKey,load,all,read,writeBase,S,fail,now,uuid,sha,mutate,put,resolveSource,aiText} from './product-kit';
import {generation,replay} from './store';
import {aiLength,clipAi} from './model';
import {
 decisionSchema,mergeProposedElements,editElement,affectedRoutes,applyPlan,originOf,checkAll,counts,DEFAULT_LIMITS,limitsSchema,DecisionRuleError,
 type Decision,type DecisionSource,type ElementKind,type ElementEdit,type ProposedAction,
} from '../decision-types';
import {sourceInputSchema,SOURCE_READ_LIMIT,activeRun} from '../product-types';

const KIND='decision',KEY='decision',LABEL='件事';
const valid=(d:Decision)=>decisionSchema.safeParse(d).success;
const kindEnum=['goal','fact','unknown','constraint','value'] as const;
const decisionSource=sourceInputSchema.extend({origin:z.string().trim().max(300).optional(),reprintOf:z.string().trim().max(300).nullable().optional()}).strict();
async function sourceOf(input:z.infer<typeof decisionSource>,at:string):Promise<DecisionSource>{
 const full=String(input.text),read=full.slice(0,SOURCE_READ_LIMIT);
 const origin=input.origin?originOf(input.origin):input.kind==='material'&&input.materialId?'material:'+input.materialId:'text:'+(await sha(full)).slice(0,24);
 return {id:uuid(),title:input.title.trim().slice(0,200),kind:input.kind==='material'?'material':'user',origin,reprintOf:input.reprintOf?originOf(input.reprintOf):null,text:read,chars:full.length,readChars:read.length,addedAt:at};
}
function rule<T>(f:()=>T):T{try{return f();}catch(e){if(e instanceof DecisionRuleError)fail(409,e.code,e.message);throw e;}}
/** Mark routes depending on changed elements as stale; the next step of a stale route keeps its text and is flagged. */
function markStale(d:Decision,changed:string[]):Decision{
 const hit=affectedRoutes(d,changed);if(!hit.length)return d;
 return {...d,routes:d.routes.map(r=>hit.includes(r.id)?{...r,status:'stale'}:r),nextStep:d.nextStep&&hit.includes(d.nextStep.routeId)?{...d.nextStep,stale:true}:d.nextStep};
}
const summaryOf=(d:Decision)=>({id:d.id,title:d.title,updatedAt:d.updatedAt,createdAt:d.createdAt,archived:d.archived,stage:d.receipts.some(r=>r.status==='applied')?'回执已更新':d.nextStep?'已有下一步':d.routes.length?'已有路线':d.elements.length?'已整理处境':'刚开始',
 counts:counts(d),stale:d.routes.filter(r=>r.status==='stale').length,chosen:d.routes.find(r=>r.id===d.chosenRouteId)?.name??null,running:!!activeRun(d.runs)});

// ---------- model calls ----------
const FRAME_SYSTEM='任务：把用户的一件还没决定的事整理成可以逐条纠正的要素。kind：goal=想达到的结果；fact=已经发生或确定的情况；unknown=会影响选择、但现在还不知道的事（写成一个问题）；constraint=硬限制（钱、时间、截止、不能做的事）；value=用户明确不想牺牲的东西。每条一句话，不超过60字。evidence 只能逐字摘录 situation（sourceId 用 "situation"）或资料原文（sourceId 用资料id），摘录不超过80字；摘不出来就给空数组，不要改写引文。不要替用户做价值取舍，不要给建议。limits 只在用户明确写出时填数字：cashNow=现在可以动用的钱（元），weeklyHours=每周能投入的小时，deadlineWeek=从现在起第几周之前必须走完（“几月前要做决定”不算，那是约束要素），horizonWeeks=要考虑多长时间（周，默认26）；没写就填 null。title 是不超过12个字的事项名。最多20条，已有要素（existing）不要重复；真正关键的未知至少列出来。';
const frameSchema=S.obj({title:S.str,elements:S.arr(S.obj({kind:S.enum(kindEnum),text:S.str,evidence:S.arr(S.obj({sourceId:S.str,quote:S.str}))})),limits:S.obj({cashNow:S.nnum,weeklyHours:S.nnum,deadlineWeek:S.nint,horizonWeeks:S.nint})});
const ROUTES_SYSTEM='任务：为这件事设计实质不同的路线。先列行动 actions：key（a1、a2…）、title、detail（具体做什么；粗估的数字写“估计”）、startWeek（从现在起第几周开始，0=本周）、weeks（持续几周）、hoursPerWeek（每周大约几小时）、exclusive（全职工作、全日制学习这类全职投入填 "fulltime"，否则 null）、money（这个行动带来的钱的进出：week 是相对行动开始的第几周，花钱写负数、收入写正数，单位元；用户没给且无法合理粗估就给空数组，不要编金额）、preconditions（这个行动成立依赖哪些要素的 id）、dependsOn（必须先完成的其他行动 key）、exitSignal（看到什么信号就该停下或改道）。再用行动组成路线 routes：name（4到10个字，让人一眼看懂这条路做什么，例如“边教书边做项目”“先读培训班再求职”，不要压缩成难懂的四字词）、thesis（这条路线押注什么）、actionKeys、givesUp（选它要放弃什么）、dependsOn（这条路线最依赖的要素 id）。不同路线不能大部分行动相同；其中一条可以是先暂缓、先验证或缩小范围的路线。不要给成功概率，不要替用户排序。flips：如果某个要素（elementId，最好是“还不知道”的）变成某种情况（ifText），会让哪条路线（favors，路线序号，从0开始）比另一条（over）更合适，并说明原因（why）。只能引用给出的要素 id。尊重 limits 里的硬限制：给了 weeklyHours 时，同一周同时进行的行动 hoursPerWeek 合计不要超过它；给了 cashNow 时，按时间先后算下来的现金不要低于 cashFloor。做不到就把它写成需要放弃什么，而不是假装可行。';
const actionJson=S.obj({key:S.str,title:S.str,detail:S.str,startWeek:S.int,weeks:S.int,hoursPerWeek:S.num,exclusive:S.nullable(S.enum(['fulltime'])),money:S.arr(S.obj({week:S.int,amount:S.num,label:S.str})),preconditions:S.arr(S.str),dependsOn:S.arr(S.str),exitSignal:S.str});
const routesSchema=S.obj({actions:S.arr(actionJson),routes:S.arr(S.obj({name:S.str,thesis:S.str,actionKeys:S.arr(S.str),givesUp:S.str,dependsOn:S.arr(S.str)})),flips:S.arr(S.obj({elementId:S.str,ifText:S.str,favors:S.int,over:S.int,why:S.str}))});
const NEXT_SYSTEM='任务：为用户选定的路线写出第一步可以直接用的东西。先选路线里最先开始、而且前提已经确认的行动（actionId 必须是给出的行动 id 之一）；把它写成用户今天就能用的成品，例如要发的消息或邮件草稿、要问的问题清单、这一周的具体安排、要准备的材料清单。内容要具体，不写空话。依赖还没确认的前提的地方，就地标注【待确认：……】。不超过800字。title 不超过20字。';
const nextSchema=S.obj({actionId:S.str,title:S.str,text:S.str});
const RECEIPT_SYSTEM='任务：用户告诉你一条新情况或现实结果。判断它改变了哪些已有要素：update=已有要素的说法要改（elementId 必填，text 写改后的说法）；answer=回答了一个“还不知道”的要素（elementId 必填，text 写答案）；add=要新增一条要素（kind 必填）；reject=某个要素被证明不成立（elementId 必填）。只列真正被这条新情况改变的，最多6条；没有关系的不要列。不涉及的字段填 null。note 用一句话说明这条新情况对这件事意味着什么，不给建议。';
const receiptJson=S.obj({changes:S.arr(S.obj({op:S.enum(['update','answer','add','reject']),elementId:S.nstr,kind:S.nullable(S.enum(kindEnum)),text:S.str})),note:S.str});

const clamp=(n:unknown,lo:number,hi:number,d:number)=>{const v=Number(n);return Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d;};
/** `fit` cuts the model's prose to its limit (scaled for an English or Japanese page; Chinese exactly as before). */
function cleanActions(raw:any[],fit:(v:unknown,n:number)=>string):ProposedAction[]{
 return (raw??[]).slice(0,16).map((a:any,i:number)=>({key:String(a.key||'a'+(i+1)).slice(0,40),title:fit(a.title,120)||'行动'+(i+1),detail:fit(a.detail,600),
  startWeek:Math.round(clamp(a.startWeek,0,104,0)),weeks:Math.round(clamp(a.weeks,1,104,1)),hoursPerWeek:Math.round(clamp(a.hoursPerWeek,0,80,0)*10)/10,exclusive:a.exclusive==='fulltime'?'fulltime':null,
  money:(a.money??[]).slice(0,8).map((m:any)=>({week:Math.round(clamp(m.week,0,104,0)),amount:Math.round(clamp(m.amount,-10_000_000,10_000_000,0)),label:fit(m.label,80)||'费用'})).filter((m:any)=>m.amount!==0),
  preconditions:(a.preconditions??[]).map(String).slice(0,8),dependsOn:(a.dependsOn??[]).map(String).slice(0,8),exitSignal:fit(a.exitSignal,300)}));
}
const elementsFor=(d:Decision)=>d.elements.filter(e=>e.status!=='rejected').map(e=>({id:e.id,kind:e.kind,status:e.status,text:e.text}));
const sourcesFor=(d:Decision)=>d.sources.map(s=>({id:s.id,title:s.title,text:s.text.slice(0,s.readChars)}));

// ---------- routes ----------
const base=z.object(writeBase);
const versioned=base.extend({baseVersion:z.number().int().positive()});
export async function decisionsDispatch(c:C,method:string,path:string,body:unknown,url:URL):Promise<{handled:boolean;result?:unknown}>{
 if(!path.startsWith('/decisions'))return{handled:false};
 const r=(x:unknown)=>({handled:true,result:x});
 if(method==='GET'&&path==='/decisions'){const m=await meta(c);const list=(await all<Decision>(c,m,KIND)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));return r({ownerKey:await ownerKey(c),generation:m.generation,decisions:list.map(summaryOf)});}
 if(method==='POST'&&path==='/decisions')return r(await create(c,body));
 const one=path.match(/^\/decisions\/([\w-]{1,100})$/);
 if(method==='GET'&&one){const m=await meta(c);const d=await load<Decision>(c,m,KIND,one[1],LABEL);return r({ownerKey:await ownerKey(c),generation:m.generation,decision:d,checks:checkAll(d)});}
 const sub=path.match(/^\/decisions\/([\w-]{1,100})\/(frame|elements|limits|sources|routes|routes\/update|routes\/repair|choose|next|next\/edit|receipts|archive)$/);
 const rec=path.match(/^\/decisions\/([\w-]{1,100})\/receipts\/([\w-]{1,100})\/(apply|dismiss)$/);
 if(method!=='POST'||(!sub&&!rec))return{handled:false};
 if(rec)return r(await receiptDecision(c,rec[1],rec[2],rec[3] as 'apply'|'dismiss',body));
 const id=sub![1];
 switch(sub![2]){
  case 'frame':return r(await frame(c,id,body));
  case 'elements':return r(await elements(c,id,body));
  case 'limits':return r(await limits(c,id,body));
  case 'sources':return r(await sources(c,id,body));
  case 'routes':return r(await routes(c,id,body,'all'));
  case 'routes/update':return r(await routes(c,id,body,'stale'));
  case 'routes/repair':return r(await routes(c,id,body,'repair'));
  case 'choose':return r(await choose(c,id,body));
  case 'next':return r(await nextStep(c,id,body));
  case 'next/edit':return r(await editNext(c,id,body));
  case 'receipts':return r(await receipt(c,id,body));
  case 'archive':return r(await archive(c,id,body));
 }
 return{handled:false};
}

async function create(c:C,body:unknown){
 const p=read(base.extend({title:z.string().trim().max(80).optional(),situation:z.string().trim().min(4).max(4000),sources:z.array(decisionSource).max(6).default([])}).strict(),body,'请写下这件事的情况（至少几个字）；资料最多6份。');
 const m=await meta(c);generation(m,p.generation);const binding={route:'create-decision',...p};
 const old=await replay<any>(c.db,m,p.operationId,binding);if(old)return old;
 const existing=await all<Decision>(c,m,KIND,80);if(existing.filter(x=>!x.archived).length>=64)fail(409,'too_many','进行中的事项已经有64件；先归档一些再新建。');
 const at=now();const srcs:DecisionSource[]=[];for(const s of p.sources)srcs.push(await sourceOf(await resolveSource(c,m,s),at));
 const d:Decision={id:uuid(),version:1,title:(p.title||p.situation.replace(/\s+/g,' ').slice(0,20)).slice(0,80),situation:p.situation,createdAt:at,updatedAt:at,sources:srcs,elements:[],limits:{...DEFAULT_LIMITS},
  actions:[],routes:[],flips:[],nextStep:null,receipts:[],chosenRouteId:null,archived:false,runs:[]};
 if(!valid(d))fail(400,'product_input','内容超出范围，没有保存。');
 return save(c,m,p.operationId,binding,KIND,KEY,d);
}

async function frame(c:C,id:string,body:unknown){
 return aiStep<Decision,typeof versioned>(c,{kind:KIND,key:KEY,label:LABEL,id,body,schema:versioned,route:'decision-frame',runKind:'frame',validate:valid,
  prepare:d=>({call:{system:FRAME_SYSTEM+breakthroughGuidance(d.situation,'diagnose'),name:'decision_frame_v1',schema:frameSchema,maxTokens:6000,input:{title:d.title,situation:d.situation,sources:sourcesFor(d),existing:d.elements.map(e=>({kind:e.kind,text:e.text}))}}}),
  apply:(d,json)=>{
   const situation={id:'situation',title:'你写的情况',kind:'user' as const,origin:'situation',reprintOf:null,text:d.situation,chars:d.situation.length,readChars:d.situation.length,addedAt:d.createdAt};
   const merged=mergeProposedElements(d.elements,(json.elements??[]).slice(0,20).map((e:any)=>({kind:kindEnum.includes(e.kind)?e.kind:'fact',text:String(e.text??''),evidence:(e.evidence??[]).map((v:any)=>({sourceId:String(v.sourceId??''),quote:String(v.quote??'')}))})),[situation,...d.sources],now(),uuid);
   // what the owner wrote in the situation counts as stated by the owner; quotes of 'situation' are not stored as sources
   const elements=merged.elements.map(e=>{if(e.by!=='ai'||d.elements.includes(e))return e;const fromOwner=e.evidence.length>0&&e.evidence.every(v=>v.sourceId==='situation');
    return {...e,status:e.kind!=='unknown'&&fromOwner?'stated' as const:e.status,evidence:e.evidence.filter(v=>v.sourceId!=='situation')};});
   const L=json.limits??{},ownerSet=d.limits.source==='user'&&(d.limits.cashNow!==null||d.limits.weeklyHours!==null||d.limits.deadlineWeek!==null);
   const limits=ownerSet?d.limits:{...d.limits,cashNow:L.cashNow==null?d.limits.cashNow:clamp(L.cashNow,-10_000_000,100_000_000,0),weeklyHours:L.weeklyHours==null?d.limits.weeklyHours:clamp(L.weeklyHours,0,100,0),deadlineWeek:L.deadlineWeek==null?d.limits.deadlineWeek:Math.round(clamp(L.deadlineWeek,1,104,1)),horizonWeeks:L.horizonWeeks==null?d.limits.horizonWeeks:Math.round(clamp(L.horizonWeeks,4,104,26)),source:(L.cashNow!=null||L.weeklyHours!=null||L.deadlineWeek!=null)?'ai' as const:d.limits.source};
   const title=d.elements.length||!String(json.title??'').trim()?d.title:aiText(c,json.title,80,false);
   return {...d,title,elements,limits};
  }});
}

const editSchema=versioned.extend({elementId:z.string().regex(/^[\w-]{1,100}$/).nullable(),edit:z.discriminatedUnion('op',[
 z.object({op:z.literal('confirm')}).strict(),z.object({op:z.literal('verify')}).strict(),z.object({op:z.literal('reject')}).strict(),z.object({op:z.literal('remove')}).strict(),
 z.object({op:z.literal('edit'),text:z.string().max(300)}).strict(),z.object({op:z.literal('answer'),text:z.string().max(300)}).strict(),
 z.object({op:z.literal('add'),kind:z.enum(kindEnum),text:z.string().max(300)}).strict()])}).strict();
async function elements(c:C,id:string,body:unknown){
 const b=await begin<Decision,typeof editSchema>(c,KIND,id,LABEL,body,editSchema,'decision-element');if(b.old)return b.old;
 const {p,m,binding,doc}=b;const res=rule(()=>editElement(doc.elements,p.elementId,p.edit as ElementEdit,now(),uuid));
 // confirming or verifying keeps the meaning; anything else may change what routes rest on
 const meaning=!['confirm','verify'].includes(p.edit.op);
 let d:Decision={...doc,elements:res.elements,version:doc.version+1,updatedAt:now()};if(meaning)d=markStale(d,res.changed);
 if(p.edit.op==='remove'){d={...d,routes:d.routes.map(r=>({...r,dependsOn:r.dependsOn.filter(x=>x!==p.elementId)})),actions:d.actions.map(a=>({...a,preconditions:a.preconditions.filter(x=>x!==p.elementId)})),flips:d.flips.filter(f=>f.elementId!==p.elementId)};}
 if(!valid(d))fail(400,'product_input','内容超出范围，没有保存。');
 return save(c,m,p.operationId,binding,KIND,KEY,d);
}
async function limits(c:C,id:string,body:unknown){
 const schema=versioned.extend({limits:limitsSchema.omit({source:true})}).strict();
 const b=await begin<Decision,typeof schema>(c,KIND,id,LABEL,body,schema,'decision-limits');if(b.old)return b.old;
 const d:Decision={...b.doc,limits:{...b.p.limits,source:'user'},version:b.doc.version+1,updatedAt:now()};
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,d);
}
async function sources(c:C,id:string,body:unknown){
 const schema=versioned.extend({add:z.array(decisionSource).max(6).default([]),remove:z.array(z.string().regex(/^[\w-]{1,100}$/)).max(6).default([])}).strict();
 const b=await begin<Decision,typeof schema>(c,KIND,id,LABEL,body,schema,'decision-sources');if(b.old)return b.old;
 const at=now();let d={...b.doc};const added:DecisionSource[]=[];for(const s of b.p.add)added.push(await sourceOf(await resolveSource(c,b.m,s),at));
 const gone=new Set(b.p.remove);
 // a withdrawn source no longer backs anything and is not sent again
 const changed=d.elements.filter(e=>e.evidence.some(v=>gone.has(v.sourceId))).map(e=>e.id);
 d={...d,sources:[...d.sources.filter(s=>!gone.has(s.id)),...added],elements:d.elements.map(e=>({...e,evidence:e.evidence.filter(v=>!gone.has(v.sourceId))}))};
 if(d.sources.length>6)fail(409,'too_many_sources','一件事最多6份资料。');
 d=markStale({...d,version:b.doc.version+1,updatedAt:at},changed);
 if(!valid(d))fail(400,'product_input','资料超出范围，没有保存。');
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,d);
}
/** mode 'all' designs every route; 'stale' rewrites only routes whose elements changed; 'repair' rewrites only routes
 *  that failed the deterministic checks, sending the exact problems back (the checks are recomputed afterwards). */
async function routes(c:C,id:string,body:unknown,mode:'all'|'stale'|'repair'){
 let targets:string[]=[];
 return aiStep<Decision,typeof versioned>(c,{kind:KIND,key:KEY,label:LABEL,id,body,schema:versioned,route:mode==='all'?'decision-routes':mode==='stale'?'decision-routes-update':'decision-routes-repair',runKind:mode==='all'?'routes':mode==='stale'?'routes_update':'routes_repair',validate:valid,
  prepare:d=>{
   const live=d.elements.filter(e=>e.status!=='rejected');
   if(!live.some(e=>e.kind==='goal'))fail(409,'goal_needed','先至少有一条目标（可以自己添加），再设计路线。');
   const checks=checkAll(d);
   targets=mode==='stale'?d.routes.filter(r=>r.status==='stale').map(r=>r.id):mode==='repair'?d.routes.filter((r,i)=>r.status!=='stale'&&!checks[i].ok).map(r=>r.id):[];
   if(mode==='stale'&&!targets.length)fail(409,'nothing_stale','没有受新情况影响的路线，不需要更新。');
   if(mode==='repair'&&!targets.length)fail(409,'nothing_to_repair','所有路线都通过了核算，不需要修正。');
   const act=(i:string)=>{const a=d.actions.find(x=>x.id===i);return a?{title:a.title,startWeek:a.startWeek,weeks:a.weeks,hoursPerWeek:a.hoursPerWeek,exclusive:a.exclusive,money:a.money,dependsOn:a.dependsOn.map(x=>d.actions.find(y=>y.id===x)?.title).filter(Boolean)}:null;};
   const routeView=(r:Decision['routes'][number])=>({name:r.name,thesis:r.thesis,actions:r.actionIds.map(act).filter(Boolean)});
   const rewrite=d.routes.filter(r=>targets.includes(r.id)),keep=d.routes.filter(r=>!targets.includes(r.id));
   const extra=mode==='stale'?` 这次只重写 rewrite 里的 ${rewrite.length} 条路线（数量相同、按顺序对应），因为它们依赖的要素变了；keep 里的路线保持不动，新路线也不要和它们大部分相同。`
    :mode==='repair'?` 这次只修正 rewrite 里没通过程序核算的 ${rewrite.length} 条路线（数量相同、按顺序对应）。每条的 problems 是程序算出的具体问题：保留这条路线原来的方向，只调整行动的开始周、持续周数、每周小时、先后顺序或花费，让它通过这些核算；在限制内确实做不到的，就缩小范围，并在 givesUp 里写明放弃了什么。路线的行动必须包含它依赖的行动。keep 里的路线保持不动。flips 给空数组（原有的翻转条件保留）。`:'';
   return {call:{system:ROUTES_SYSTEM+extra+breakthroughGuidance(d.situation,'paths'),name:'decision_routes_v1',schema:routesSchema,maxTokens:9000,
    input:{title:d.title,situation:d.situation,elements:elementsFor(d),limits:d.limits,...mode==='all'?{}:{rewrite:rewrite.map(r=>({...routeView(r),...mode==='repair'?{problems:checks[d.routes.indexOf(r)].issues.map(x=>x.message)}:{}})),keep:keep.map(routeView),...mode==='stale'?{recentChanges:d.receipts.filter(x=>x.status==='applied').slice(-3).map(x=>x.text)}:{}}}}};
  },
  apply:(d,json)=>{
   const replace=targets.filter(t=>d.routes.some(r=>r.id===t));
   if(mode!=='all'&&!replace.length)throw new DecisionRuleError('routes_changed','要修改的路线在生成期间已经变了，没有保存。');
   const plan={actions:cleanActions(json.actions,(v,n)=>aiText(c,v,n)),routes:(json.routes??[]).map((r:any)=>({name:String(r.name??''),thesis:String(r.thesis??''),actionKeys:(r.actionKeys??[]).map(String),givesUp:String(r.givesUp??''),dependsOn:(r.dependsOn??[]).map(String)})),
    flips:(json.flips??[]).map((f:any)=>({elementId:String(f.elementId??''),ifText:String(f.ifText??''),favors:Number(f.favors),over:Number(f.over),why:String(f.why??'')}))};
   const out=applyPlan(d,plan,{now:now(),newId:uuid,clip:(t,n)=>clipAi(t,aiLength(n,c.env._lang),c.env._lang),...mode==='all'?{}:{replace}});
   // a repair changes how a route is carried out, not what it is: its name and bet stay the owner's to compare
   if(mode==='repair')out.routes=out.routes.map(r=>{const was=d.routes.find(x=>x.id===r.id);return was&&replace.includes(r.id)?{...r,name:was.name,thesis:was.thesis}:r;});
   if(mode==='all'&&out.routes.length<2)throw new DecisionRuleError('routes_too_few','AI 没有给出至少两条可用的路线，没有保存；可以补充情况后重试。');
   const routeIds=new Set(out.routes.map(r=>r.id));
   const chosen=d.chosenRouteId&&routeIds.has(d.chosenRouteId)?d.chosenRouteId:null;
   const next=d.nextStep?(routeIds.has(d.nextStep.routeId)?{...d.nextStep,stale:d.nextStep.stale||out.routes.find(r=>r.id===d.nextStep!.routeId)!.revision!==d.nextStep.routeRevision}:{...d.nextStep,stale:true}):null;
   return {...d,actions:out.actions,routes:out.routes,flips:out.flips,chosenRouteId:chosen,nextStep:next};
  }});
}
async function choose(c:C,id:string,body:unknown){
 const schema=versioned.extend({routeId:z.string().regex(/^[\w-]{1,100}$/).nullable()}).strict();
 const b=await begin<Decision,typeof schema>(c,KIND,id,LABEL,body,schema,'decision-choose');if(b.old)return b.old;
 if(b.p.routeId&&!b.doc.routes.some(r=>r.id===b.p.routeId))fail(409,'route_missing','这条路线已经不在了，请刷新。');
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,{...b.doc,chosenRouteId:b.p.routeId,version:b.doc.version+1,updatedAt:now()});
}
async function nextStep(c:C,id:string,body:unknown){
 return aiStep<Decision,typeof versioned>(c,{kind:KIND,key:KEY,label:LABEL,id,body,schema:versioned,route:'decision-next',runKind:'next',validate:valid,
  prepare:d=>{const route=d.routes.find(r=>r.id===d.chosenRouteId);if(!route)fail(409,'route_not_chosen','先选一条路线，再写第一步。');if(route.status==='stale')fail(409,'route_stale','这条路线依赖的情况变了，先更新路线再写第一步。');
   const acts=route.actionIds.map(i=>d.actions.find(a=>a.id===i)!).filter(Boolean);
   return {call:{system:NEXT_SYSTEM+breakthroughGuidance(d.situation,'act'),name:'decision_next_v1',schema:nextSchema,maxTokens:5000,input:{title:d.title,situation:d.situation,route:{name:route.name,thesis:route.thesis,givesUp:route.givesUp},actions:acts.map(a=>({id:a.id,title:a.title,detail:a.detail,startWeek:a.startWeek,preconditions:a.preconditions})),elements:elementsFor(d),limits:d.limits}}};},
  apply:(d,json)=>{const route=d.routes.find(r=>r.id===d.chosenRouteId);if(!route)throw new DecisionRuleError('route_not_chosen','路线在生成期间被换掉了，没有保存。');
   const actionId=route.actionIds.includes(String(json.actionId))?String(json.actionId):route.actionIds[0];const text=String(json.text??'').trim().slice(0,12000);if(!text)throw new DecisionRuleError('empty','AI 没有写出内容，没有保存。');
   const keepOwner=d.nextStep&&d.nextStep.userText&&d.nextStep.routeId===route.id?{userText:d.nextStep.userText,userEditedAt:d.nextStep.userEditedAt}:{userText:null,userEditedAt:null};
   return {...d,nextStep:{routeId:route.id,routeRevision:route.revision,actionId,title:aiText(c,json.title,120)||'第一步',aiText:text,...keepOwner,stale:false,at:now()}};
  }});
}
async function editNext(c:C,id:string,body:unknown){
 const schema=versioned.extend({text:z.string().max(20000).nullable()}).strict();
 const b=await begin<Decision,typeof schema>(c,KIND,id,LABEL,body,schema,'decision-next-edit');if(b.old)return b.old;
 if(!b.doc.nextStep)fail(409,'no_next','还没有第一步的稿子。');
 const t=b.p.text===null?null:b.p.text;
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,{...b.doc,nextStep:{...b.doc.nextStep,userText:t,userEditedAt:t===null?null:now()},version:b.doc.version+1,updatedAt:now()});
}
async function receipt(c:C,id:string,body:unknown){
 const schema=versioned.extend({text:z.string().trim().min(2).max(1000)}).strict();
 let recId='';
 return aiStep<Decision,typeof schema>(c,{kind:KIND,key:KEY,label:LABEL,id,body,schema,route:'decision-receipt',runKind:'receipt',validate:valid,
  prepare:(d,p)=>{if(d.receipts.length>=50)fail(409,'too_many','这件事的回执已经有50条。');
   recId=uuid();const rec={id:recId,text:p.text,at:now(),status:'reading' as const,proposal:[],note:'',elementIds:[],affectedRouteIds:[]};
   return {reserved:{...d,receipts:[...d.receipts,rec]},call:{system:RECEIPT_SYSTEM,name:'decision_receipt_v1',schema:receiptJson,maxTokens:3000,input:{title:d.title,elements:elementsFor(d),newInformation:p.text}}};},
  apply:(d,json,p)=>{const known=new Set(d.elements.filter(e=>e.status!=='rejected').map(e=>e.id));const unknowns=new Set(d.elements.filter(e=>e.kind==='unknown').map(e=>e.id));
   const changes=(json.changes??[]).slice(0,6).map((x:any)=>({op:x.op,elementId:x.elementId?String(x.elementId):null,kind:kindEnum.includes(x.kind)?x.kind:null,text:aiText(c,x.text,300,false)}))
    .filter((x:any)=>x.op==='add'?!!x.kind&&!!x.text:!!x.elementId&&known.has(x.elementId)&&(x.op!=='answer'||unknowns.has(x.elementId))&&(x.op==='reject'||!!x.text));
   return {...d,receipts:d.receipts.map(r=>r.id===recId?{...r,status:'proposed' as const,proposal:changes,note:aiText(c,json.note,400)}:r)};},
  onFail:(d,p,e)=>({...d,receipts:d.receipts.map(r=>r.id===recId?{...r,status:'failed' as const,note:e.message.slice(0,400)}:r)})});
}
async function receiptDecision(c:C,id:string,rid:string,action:'apply'|'dismiss',body:unknown){
 const schema=versioned.extend({accept:z.array(z.number().int().min(0).max(5)).max(6).default([])}).strict();
 const b=await begin<Decision,typeof schema>(c,KIND,id,LABEL,body,schema,'decision-receipt-'+action);if(b.old)return b.old;
 const rec=b.doc.receipts.find(r=>r.id===rid);if(!rec||rec.status!=='proposed')fail(409,'receipt_state','这条回执已经处理过了，请刷新。');
 let d:Decision={...b.doc,version:b.doc.version+1,updatedAt:now()};
 if(action==='dismiss'){d={...d,receipts:d.receipts.map(r=>r.id===rid?{...r,status:'dismissed'}:r)};return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,d);}
 let els=d.elements;const changed:string[]=[];
 for(const i of [...new Set(b.p.accept)].sort()){const ch=rec.proposal[i];if(!ch)continue;
  const edit:ElementEdit=ch.op==='add'?{op:'add',kind:ch.kind as ElementKind,text:ch.text}:ch.op==='answer'?{op:'answer',text:ch.text}:ch.op==='reject'?{op:'reject'}:{op:'edit',text:ch.text};
  const res=rule(()=>editElement(els,ch.op==='add'?null:ch.elementId,edit,now(),uuid));els=res.elements;changed.push(...res.changed);}
 d={...d,elements:els};const affected=affectedRoutes(d,changed);d=markStale(d,changed);
 d={...d,receipts:d.receipts.map(r=>r.id===rid?{...r,status:'applied',elementIds:changed.slice(0,8),affectedRouteIds:affected.slice(0,4)}:r)};
 if(!valid(d))fail(400,'product_input','内容超出范围，没有保存。');
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,d);
}
async function archive(c:C,id:string,body:unknown){
 const schema=versioned.extend({archived:z.boolean()}).strict();
 const b=await begin<Decision,typeof schema>(c,KIND,id,LABEL,body,schema,'decision-archive');if(b.old)return b.old;
 return save(c,b.m,b.p.operationId,b.binding,KIND,KEY,{...b.doc,archived:b.p.archived,version:b.doc.version+1,updatedAt:now()});
}
export const decisionBackupKind=KIND;
void mutate;void put;
