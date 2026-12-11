// 破局决策 (product A, 2026-11-11): one real undecided matter → correctable goals / facts / unknowns / constraints with
// their sources → actions with preconditions, cost, dependencies and exit signals → a few substantially different routes →
// deterministic checks (cash by event order, weekly hours, deadline, mutually exclusive full-time commitments) → the
// conditions that would flip the choice → an editable next step → real-world receipts that update only dependent routes.
// The model proposes; this file decides what counts. Pure: no I/O.
import {z} from 'zod';
import {productRunSchema} from './product-types';

const id=z.string().min(1).max(100).regex(/^[\w-]+$/);
const at=z.string().datetime();
const text=(n:number)=>z.string().trim().max(n);
// Fields only the model writes (actions, routes, flips, next-step title, receipt note) accept three times the Chinese
// limit (2026-11-11): written for an English page the same content takes that many characters. The server still cuts a
// Chinese answer at the original limit. Fields the owner also edits (element text) keep their limit.

export const ELEMENT_KINDS={goal:'目标',fact:'事实',unknown:'还不知道',constraint:'约束',value:'不想牺牲的'} as const;
export const ELEMENT_STATUS={stated:'你说的',inferred:'AI 从资料里读到，待你确认',verified:'你已核实',unknown:'仍未知',rejected:'你说不对'} as const;
export type ElementKind=keyof typeof ELEMENT_KINDS;
export type ElementStatus=keyof typeof ELEMENT_STATUS;

export const decisionSourceSchema=z.object({
 id,title:text(200).min(1),kind:z.enum(['user','material','web']),
 /** Identity of the original publication (material hash, or URL without query). Reprints share it. */
 origin:text(300).min(1),reprintOf:text(300).nullable(),
 text:z.string().max(20000),chars:z.number().int().nonnegative(),readChars:z.number().int().nonnegative(),addedAt:at,
}).strict();
export type DecisionSource=z.infer<typeof decisionSourceSchema>;

export const evidenceSchema=z.object({sourceId:id,quote:text(300).min(1)}).strict();
export const elementSchema=z.object({
 id,kind:z.enum(['goal','fact','unknown','constraint','value']),text:text(300).min(1),
 status:z.enum(['stated','inferred','verified','unknown','rejected']),evidence:z.array(evidenceSchema).max(4),
 by:z.enum(['user','ai']),wasUnknown:z.boolean().optional(),at,
}).strict();
export type DecisionElement=z.infer<typeof elementSchema>;

export const moneyEventSchema=z.object({week:z.number().int().min(0).max(104),amount:z.number().finite().min(-10_000_000).max(10_000_000),label:text(240).min(1)}).strict();
export const actionSchema=z.object({
 id,title:text(360).min(1),detail:text(1800),
 startWeek:z.number().int().min(0).max(104),weeks:z.number().int().min(1).max(104),hoursPerWeek:z.number().min(0).max(80),
 /** Full-time commitments cannot overlap with each other. */
 exclusive:z.enum(['fulltime']).nullable(),
 money:z.array(moneyEventSchema).max(8),
 preconditions:z.array(id).max(8),dependsOn:z.array(id).max(8),exitSignal:text(900),
}).strict();
export type DecisionAction=z.infer<typeof actionSchema>;

export const routeSchema=z.object({
 id,name:text(120).min(1),thesis:text(1200).min(1),actionIds:z.array(id).min(1).max(10),givesUp:text(900),
 dependsOn:z.array(id).max(12),revision:z.number().int().positive(),status:z.enum(['current','stale']),updatedAt:at,
}).strict();
export type DecisionRoute=z.infer<typeof routeSchema>;

export const flipSchema=z.object({id,elementId:id,ifText:text(900).min(1),favors:id,over:id,why:text(900)}).strict();
export type FlipCondition=z.infer<typeof flipSchema>;

export const limitsSchema=z.object({
 cashNow:z.number().finite().min(-10_000_000).max(100_000_000).nullable(),cashFloor:z.number().finite().min(-10_000_000).max(100_000_000),
 weeklyHours:z.number().min(0).max(100).nullable(),deadlineWeek:z.number().int().min(1).max(104).nullable(),horizonWeeks:z.number().int().min(4).max(104),
 source:z.enum(['user','ai']),
}).strict();
export type DecisionLimits=z.infer<typeof limitsSchema>;
export const DEFAULT_LIMITS:DecisionLimits={cashNow:null,cashFloor:0,weeklyHours:null,deadlineWeek:null,horizonWeeks:26,source:'user'};

export const nextStepSchema=z.object({
 routeId:id,routeRevision:z.number().int().positive(),actionId:id,title:text(360).min(1),
 aiText:z.string().max(12000),userText:z.string().max(20000).nullable(),userEditedAt:at.nullable(),
 /** The route changed after this was written; the text (and any of the owner's edits) stays as it was. */
 stale:z.boolean(),at,
}).strict();
export type NextStep=z.infer<typeof nextStepSchema>;

export const receiptChangeSchema=z.object({
 op:z.enum(['update','answer','add','reject']),elementId:id.nullable(),kind:z.enum(['goal','fact','unknown','constraint','value']).nullable(),text:text(300),
}).strict();
export type ReceiptChange=z.infer<typeof receiptChangeSchema>;
/** A real-world result or new fact. The model only proposes which elements it changes; the owner applies. */
export const receiptSchema=z.object({
 id,text:text(1000).min(1),at,
 status:z.enum(['reading','proposed','applied','dismissed','failed']),
 proposal:z.array(receiptChangeSchema).max(6),note:text(1200),
 elementIds:z.array(id).max(8),affectedRouteIds:z.array(id).max(4),
}).strict();
export type Receipt=z.infer<typeof receiptSchema>;

export const decisionSchema=z.object({
 id,version:z.number().int().positive(),title:text(80).min(1),situation:text(4000).min(1),createdAt:at,updatedAt:at,
 sources:z.array(decisionSourceSchema).max(6),elements:z.array(elementSchema).max(40),limits:limitsSchema,
 actions:z.array(actionSchema).max(24),routes:z.array(routeSchema).max(4),flips:z.array(flipSchema).max(8),
 nextStep:nextStepSchema.nullable(),receipts:z.array(receiptSchema).max(50),
 chosenRouteId:id.nullable(),archived:z.boolean(),runs:z.array(productRunSchema).max(40),
}).strict();
export type Decision=z.infer<typeof decisionSchema>;

// ---------- sources ----------
/** Normalize a URL or material identity so that the same publication counts once. */
export function originOf(raw:string){const s=String(raw??'').trim();try{const u=new URL(s);return (u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/+$/,'')).toLowerCase();}catch{return s.toLowerCase();}}
/** How many independent publications back these sources: reprints of the same original count once. */
export function independentCount(sources:Pick<DecisionSource,'id'|'origin'|'reprintOf'>[],ids?:readonly string[]){
 const pick=ids?sources.filter(s=>ids.includes(s.id)):sources;return new Set(pick.map(s=>originOf(s.reprintOf??s.origin))).size;}
// Apostrophes are left out too (2026-11-11): an English quote may write don't where the source has don’t.
const squash=(s:string)=>String(s??'').replace(/\s+/g,'').replace(/[“”"「」『』‘’']/g,'');
/** "The source really says this": the quote must appear in the text that was actually read. */
export function quoteFound(source:Pick<DecisionSource,'text'|'readChars'>|undefined,quote:string){if(!source)return false;const q=squash(quote);return q.length>=4&&squash(source.text.slice(0,source.readChars)).includes(q);}

// ---------- elements ----------
export type ProposedElement={kind:ElementKind;text:string;evidence:{sourceId:string;quote:string}[]};
/** Model proposals become 'inferred' (or 'unknown'); never 'verified'. Evidence that the source does not contain is
 *  dropped. An element that repeats one the owner already has is skipped; the owner's own elements are never changed. */
export function mergeProposedElements(existing:DecisionElement[],proposed:ProposedElement[],sources:DecisionSource[],now:string,newId:()=>string){
 const out=[...existing],dropped:string[]=[];
 for(const p of proposed){
  const t=String(p.text??'').trim().slice(0,300);if(!t)continue;
  if(out.some(e=>squash(e.text)===squash(t)))continue;
  const evidence=(p.evidence??[]).filter(ev=>{const ok=quoteFound(sources.find(s=>s.id===ev.sourceId),ev.quote);if(!ok)dropped.push(ev.quote);return ok;}).slice(0,4).map(ev=>({sourceId:ev.sourceId,quote:String(ev.quote).trim().slice(0,300)}));
  out.push({id:newId(),kind:p.kind,text:t,status:p.kind==='unknown'?'unknown':'inferred',evidence,by:'ai',at:now});
 }
 return {elements:out.slice(0,40),dropped};
}
export type ElementEdit={op:'confirm'}|{op:'verify'}|{op:'reject'}|{op:'edit';text:string}|{op:'answer';text:string}|{op:'add';kind:ElementKind;text:string}|{op:'remove'};
/** Owner edits. An unknown can only stop being unknown by being answered (it then becomes the owner's stated fact);
 *  it can never be marked verified directly. Returns the ids whose meaning changed (for dependent routes). */
export function editElement(elements:DecisionElement[],elementId:string|null,edit:ElementEdit,now:string,newId:()=>string):{elements:DecisionElement[];changed:string[]}{
 if(edit.op==='add'){const t=edit.text.trim().slice(0,300);if(!t)throw new DecisionRuleError('empty','请写下内容。');const e:DecisionElement={id:newId(),kind:edit.kind,text:t,status:edit.kind==='unknown'?'unknown':'stated',evidence:[],by:'user',at:now};return{elements:[...elements,e].slice(0,40),changed:[e.id]};}
 const i=elements.findIndex(e=>e.id===elementId);if(i<0)throw new DecisionRuleError('element_missing','这一条已经不在了，请刷新。');
 const e=elements[i];let next:DecisionElement|null=e;
 switch(edit.op){
  case 'confirm':if(e.kind==='unknown')throw new DecisionRuleError('unknown_needs_answer','“还不知道”的事要先写下答案，不能直接确认。');next={...e,status:'stated',at:now};break;
  case 'verify':if(e.kind==='unknown'||e.status==='unknown')throw new DecisionRuleError('unknown_needs_answer','“还不知道”的事要先写下答案，再标为已核实。');next={...e,status:'verified',at:now};break;
  case 'reject':next={...e,status:'rejected',at:now};break;
  case 'edit':{const t=edit.text.trim().slice(0,300);if(!t)throw new DecisionRuleError('empty','请写下内容。');next={...e,text:t,by:'user',status:e.kind==='unknown'?'unknown':'stated',evidence:e.text===t?e.evidence:[],at:now};break;}
  case 'answer':{if(e.kind!=='unknown')throw new DecisionRuleError('not_unknown','只有“还不知道”的事可以写答案。');const t=edit.text.trim().slice(0,300);if(!t)throw new DecisionRuleError('empty','请写下答案。');next={...e,kind:'fact',text:t,status:'stated',by:'user',wasUnknown:true,evidence:[],at:now};break;}
  case 'remove':next=null;break;
 }
 const list=[...elements];if(next)list[i]=next;else list.splice(i,1);
 return {elements:list,changed:[e.id]};
}
/** Elements a route may lean on: rejected ones are excluded. */
export const usableElements=(els:DecisionElement[])=>els.filter(e=>e.status!=='rejected');

// ---------- routes: deterministic checks ----------
export type RouteIssue={code:'cash'|'hours'|'deadline'|'exclusive'|'dependency'|'missing_action';week?:number;message:string};
export type RouteCheck={routeId:string;ok:boolean;issues:RouteIssue[];warnings:{code:'unconfirmed_precondition'|'similar_route'|'no_limits';message:string}[];
 cash:{week:number;balance:number;label:string}[]|null;lowestCash:number|null;peakHours:number;endWeek:number};
/** Money inside the Chinese check messages; the catalog translates whole messages (lib/i18n/cat-decision). */
const keep=(s:string)=>s;
const fmtMoney=(n:number)=>keep(`${n<0?'-':''}${Math.abs(Math.round(n)).toLocaleString('zh-CN')} 元`);
/** Cash in event order (same week: spending before income), weekly hours, deadline, full-time overlaps, dependencies.
 *  Only what is encoded here is guaranteed; the model's words are not. */
export function checkRoute(route:Pick<DecisionRoute,'id'|'actionIds'|'name'>,actions:DecisionAction[],limits:DecisionLimits,elements:DecisionElement[]=[]):RouteCheck{
 const issues:RouteIssue[]=[],warnings:RouteCheck['warnings']=[];
 const acts=route.actionIds.map(i=>actions.find(a=>a.id===i)).filter((a):a is DecisionAction=>!!a);
 for(const i of route.actionIds)if(!actions.some(a=>a.id===i))issues.push({code:'missing_action',message:`路线引用了一个不存在的行动（${i}）。`});
 const end=(a:DecisionAction)=>a.startWeek+a.weeks;
 // full-time commitments cannot overlap
 const full=acts.filter(a=>a.exclusive==='fulltime');
 for(let x=0;x<full.length;x++)for(let y=x+1;y<full.length;y++){const a=full[x],b=full[y];const from=Math.max(a.startWeek,b.startWeek),to=Math.min(end(a),end(b));if(from<to)issues.push({code:'exclusive',week:from,message:`「${a.title}」和「${b.title}」都是全职投入，第 ${from+1}–${to} 周重叠，不能同时做。`});}
 // dependencies: inside the route and finished first
 for(const a of acts)for(const d of a.dependsOn){const dep=acts.find(x=>x.id===d);const name=actions.find(x=>x.id===d)?.title??d;
  if(!dep)issues.push({code:'dependency',message:`「${a.title}」要先完成「${name}」，但这条路线里没有它。`});
  else if(end(dep)>a.startWeek)issues.push({code:'dependency',week:a.startWeek,message:`「${a.title}」第 ${a.startWeek+1} 周开始，但它依赖的「${dep.title}」第 ${end(dep)} 周才结束。`});}
 // weekly hours
 const endWeek=acts.reduce((m,a)=>Math.max(m,end(a)),0);let peak=0,peakWeek=0;
 for(let w=0;w<endWeek;w++){const h=acts.filter(a=>a.startWeek<=w&&w<end(a)).reduce((s,a)=>s+a.hoursPerWeek,0);if(h>peak){peak=h;peakWeek=w;}}
 if(limits.weeklyHours!==null&&peak>limits.weeklyHours+1e-9)issues.push({code:'hours',week:peakWeek,message:`第 ${peakWeek+1} 周需要约 ${Math.round(peak)} 小时，超过你每周能投入的 ${limits.weeklyHours} 小时。`});
 // deadline
 if(limits.deadlineWeek!==null&&endWeek>limits.deadlineWeek)issues.push({code:'deadline',week:endWeek,message:`这条路线第 ${endWeek} 周才走完，晚于你定的期限（第 ${limits.deadlineWeek} 周前走完）。`});
 // cash by event order
 let cash:RouteCheck['cash']=null,lowest:number|null=null;
 const events=acts.flatMap(a=>a.money.map(m=>({week:a.startWeek+m.week,amount:m.amount,label:`${a.title}：${m.label}`}))).sort((p,q)=>p.week-q.week||p.amount-q.amount);
 if(limits.cashNow!==null){let bal=limits.cashNow;lowest=bal;cash=[];let flagged=false;
  for(const ev of events){bal+=ev.amount;cash.push({week:ev.week,balance:bal,label:ev.label});if(bal<lowest)lowest=bal;
   if(!flagged&&bal<limits.cashFloor-1e-9){flagged=true;issues.push({code:'cash',week:ev.week,message:`按发生顺序算，第 ${ev.week+1} 周「${ev.label}」之后现金只剩 ${fmtMoney(bal)}，低于你的底线 ${fmtMoney(limits.cashFloor)}。`});}}
 }else if(events.some(e=>e.amount<0))warnings.push({code:'no_limits',message:'这条路线有花费，但你还没填现在可用的钱，现金没有核算。'});
 // preconditions that the owner has not confirmed
 const weak=new Set<string>();for(const a of acts)for(const p of a.preconditions){const e=elements.find(x=>x.id===p);if(e&&(e.status==='unknown'||e.status==='inferred'))weak.add(e.text);}
 if(weak.size)warnings.push({code:'unconfirmed_precondition',message:`依赖还没确认的前提：${[...weak].slice(0,3).map(t=>'「'+t+'」').join('、')}${weak.size>3?'等':''}。`});
 return {routeId:route.id,ok:issues.length===0,issues,warnings,cash,lowestCash:lowest,peakHours:Math.round(peak*10)/10,endWeek};
}
/** Two routes that share most of their actions are not substantially different. */
export function similarity(a:readonly string[],b:readonly string[]){const A=new Set(a),B=new Set(b);const inter=[...A].filter(x=>B.has(x)).length,uni=new Set([...A,...B]).size;return uni?inter/uni:1;}
export function checkAll(d:Pick<Decision,'routes'|'actions'|'limits'|'elements'>){
 const checks=d.routes.map(r=>checkRoute(r,d.actions,d.limits,d.elements));
 for(let i=0;i<d.routes.length;i++)for(let j=0;j<i;j++)if(similarity(d.routes[i].actionIds,d.routes[j].actionIds)>=0.6)checks[i].warnings.push({code:'similar_route',message:`和「${d.routes[j].name}」大部分行动相同，不算实质不同的路线。`});
 return checks;
}
/** What a route leans on: its declared elements plus every precondition of its actions. */
export function routeDependencies(route:Pick<DecisionRoute,'actionIds'|'dependsOn'>,actions:DecisionAction[]){
 return [...new Set([...route.dependsOn,...route.actionIds.flatMap(i=>actions.find(a=>a.id===i)?.preconditions??[])])];}
/** A new fact or receipt touches only routes that depend on the changed elements. */
export function affectedRoutes(d:Pick<Decision,'routes'|'actions'>,changed:readonly string[]){
 return d.routes.filter(r=>routeDependencies(r,d.actions).some(x=>changed.includes(x))).map(r=>r.id);}
/** Keep counts apart: sources (and how many are independent), elements by kind, routes, actions. */
export function counts(d:Pick<Decision,'sources'|'elements'|'routes'|'actions'|'flips'>){
 const by=(k:ElementKind)=>d.elements.filter(e=>e.kind===k&&e.status!=='rejected').length;
 return {sources:d.sources.length,independentSources:independentCount(d.sources),goals:by('goal'),facts:by('fact'),unknowns:by('unknown'),constraints:by('constraint'),values:by('value'),
  verified:d.elements.filter(e=>e.status==='verified').length,routes:d.routes.length,actions:d.actions.length,flips:d.flips.length};
}
export class DecisionRuleError extends Error{code:string;constructor(code:string,message:string){super(message);this.code=code;}}

// ---------- model output → stored routes ----------
export type ProposedAction=Omit<DecisionAction,'id'>&{key:string};
export type ProposedRoute={name:string;thesis:string;actionKeys:string[];givesUp:string;dependsOn:string[]};
export type ProposedFlip={elementId:string;ifText:string;favors:number;over:number;why:string};
/** Turn a plan proposal into stored actions/routes. Unknown element ids are dropped; action keys map to new ids;
 *  routes that would replace existing ones get the next revision. `keep` routes are left exactly as they were. */
export function applyPlan(d:Pick<Decision,'actions'|'routes'|'elements'|'flips'>,plan:{actions:ProposedAction[];routes:ProposedRoute[];flips:ProposedFlip[]},opts:{now:string;newId:()=>string;replace?:readonly string[];
 /** Cuts the model's text to a Chinese-sized limit; the server passes one that scales it for an English or Japanese page. */
 clip?:(text:string,n:number)=>string}){
 const clip=opts.clip??((t:string,n:number)=>t.slice(0,n));
 const known=new Set(d.elements.filter(e=>e.status!=='rejected').map(e=>e.id));
 const keyToId=new Map<string,string>();
 const fresh:DecisionAction[]=plan.actions.slice(0,16).map(a=>{const nid=opts.newId();keyToId.set(a.key,nid);return {...a,id:nid} as any;});
 for(const a of fresh){delete (a as any).key;a.preconditions=a.preconditions.filter(p=>known.has(p));}
 for(const a of fresh)a.dependsOn=a.dependsOn.map(k=>keyToId.get(k)??'').filter(Boolean);
 const replace=opts.replace??null;
 const kept=replace?d.routes.filter(r=>!replace.includes(r.id)):[];
 const slots=replace?replace.map(rid=>d.routes.find(r=>r.id===rid)!).filter(Boolean):[];
 const routes:DecisionRoute[]=[...kept];
 plan.routes.slice(0,replace?slots.length:4).forEach((r,i)=>{
  const actionIds=r.actionKeys.map(k=>keyToId.get(k)).filter((x):x is string=>!!x).slice(0,10);if(!actionIds.length)return;
  const prev=slots[i];
  routes.push({id:prev?.id??opts.newId(),name:clip(r.name,40)||`路线${routes.length+1}`,thesis:clip(r.thesis,400)||r.name,actionIds,givesUp:clip(r.givesUp??'',300),dependsOn:(r.dependsOn??[]).filter(x=>known.has(x)).slice(0,12),revision:(prev?.revision??0)+1,status:'current',updatedAt:opts.now});
 });
 // a stale route the model did not rewrite is kept as it was, still marked stale (never silently dropped)
 for(const s of slots)if(!routes.some(r=>r.id===s.id))routes.push(s);
 const usedActions=new Set(routes.flatMap(r=>r.actionIds));
 const actions=[...d.actions,...fresh].filter(a=>usedActions.has(a.id));
 const order=replace?d.routes.map(r=>routes.find(x=>x.id===r.id)).filter((x):x is DecisionRoute=>!!x):routes;
 const finalRoutes=[...order,...routes.filter(r=>!order.includes(r))];
 const flipsOld=replace?d.flips.filter(f=>finalRoutes.some(r=>r.id===f.favors)&&finalRoutes.some(r=>r.id===f.over)&&!plan.flips.length):[];
 const newRouteIds=routes.filter(r=>!kept.includes(r)).map(r=>r.id);
 const routeAt=(i:number)=>replace?newRouteIds[i]:finalRoutes[i]?.id;
 const flips:FlipCondition[]=[...flipsOld,...plan.flips.filter(f=>known.has(f.elementId)&&routeAt(f.favors)&&routeAt(f.over)&&f.favors!==f.over).slice(0,8).map(f=>({id:opts.newId(),elementId:f.elementId,ifText:clip(f.ifText,300),favors:routeAt(f.favors)!,over:routeAt(f.over)!,why:clip(f.why??'',300)}))].slice(0,8);
 return {actions,routes:finalRoutes,flips};
}
