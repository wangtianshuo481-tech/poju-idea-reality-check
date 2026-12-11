// 规则核查 (2026-11-09): host-side search and verification of public rules for one task. No model call.
// The search channel is injected (c.ruleSources). Without one, the check records that no channel is available and
// turns every requested item into a concrete checking action; nothing is presented as verified.
import {z} from 'zod';
import {fail,generation,mutate,now,object,put,replay,sha,uuid,type Database,type Meta} from './store';
import {temporaryTaskSchema,type TemporaryTask} from '../temporary-task-types';
import {taskNavigatorSchema,type TaskNavigator} from '../task-navigator-types';
import {RULE_TOPIC_LABELS,RULE_VERDICT_LABELS,ruleQuerySchema,ruleSearchTerms,privateInQuery,type RuleCheck,type RuleQuery,type RuleTopic,type RuleVerdict} from '../rule-check-types';

export type RuleDoc={id:string;title:string;publisher:string;url:string;kind:'official'|'repost'|'notice'|'ad';originId:string;target:string;period:string;channel:string;publishedAt:string;validThrough?:string;timezone:string;text:string;clauses:{topic:RuleTopic;start:number;end:number;statement:string;value?:string}[]};
/** A search channel. `search` receives only the approved public terms. */
export interface RuleSourceAdapter{name:string;kind:'fixture'|'public';search(terms:string,limit:number):Promise<{id:string;title:string;url:string}[]>;fetch(id:string):Promise<RuleDoc|null>;}
interface C{db:Database;owner:string;ruleSources?:RuleSourceAdapter}

const LIMIT=8;
const norm=(s:string)=>String(s??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const tokens=(s:string)=>String(s??'').normalize('NFKC').split(/\s+/).map(norm).filter(Boolean);
function periodKey(s:string){const m=/(\d{4})\D{1,3}(\d{1,2})/.exec(String(s).normalize('NFKC'));return m?`${m[1]}-${m[2].padStart(2,'0')}`:norm(s).replace(/入学$/,'');}
/** A document matches the programme when all of its own target words appear in the approved target (a lab belongs to its graduate school). */
const sameTarget=(doc:string,q:string)=>{const d=tokens(doc),t=norm(q);return d.length>0&&d.every(x=>t.includes(x));};
function todayIn(tz:string,at=new Date()){try{return new Intl.DateTimeFormat('en-CA',{timeZone:tz}).format(at);}catch{return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo'}).format(at);}}
const httpsOk=(u:string)=>{try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password;}catch{return false;}};

/** S3: check fetched documents against the approved conditions. Pure apart from hashing. */
export async function verifyRuleDocs(query:RuleQuery,docs:RuleDoc[],at=new Date()){
 const ordered=[...docs].sort((a,b)=>Number(b.kind==='official')-Number(a.kind==='official'));
 const sources:RuleCheck['sources']=[],clauses:(RuleCheck['findings'][number]['clauses'][number]&{verdict:RuleVerdict})[]=[];
 const applyOrigin=new Map<string,string>();
 for(const d of ordered){
  const good=d.clauses.filter(c=>Number.isInteger(c.start)&&Number.isInteger(c.end)&&c.start>=0&&c.end>c.start&&c.end<=d.text.length&&c.end-c.start<=300&&d.text.slice(c.start,c.end).trim().length>0);
  const today=todayIn(d.timezone,at);
  let verdict:RuleVerdict,reason:string;
  if(!httpsOk(d.url)){verdict='bad_url';reason='地址不是可核对的 https 原始地址';}
  else if(!sameTarget(d.target,query.target)){verdict='other_target';reason=`写的是「${d.target}」`;}
  else if(periodKey(d.period)!==periodKey(query.period)){verdict='other_period';reason=`写的是「${d.period}」`;}
  else if(norm(d.channel)!==norm(query.channel)){verdict='other_channel';reason=`写的是「${d.channel}」`;}
  else if(applyOrigin.has(d.originId)){verdict='duplicate';reason='与已采用的官方原文同源，合并为一份';}
  else if(d.kind!=='official'){verdict='not_official';reason=`这是${({repost:'转载',notice:'非正式说明',ad:'宣传内容'} as Record<string,string>)[d.kind]}，需要回到官方原文核对`;}
  else if(d.validThrough&&d.validThrough<today){verdict='expired';reason=`有效期到 ${d.validThrough}（${d.timezone}），已过`;}
  else if(d.clauses.length&&!good.length){verdict='anchor_missing';reason='给出的原文位置在正文里找不到';}
  else{verdict='applies';reason='项目、期次、渠道、有效期都对得上，原文位置已核对';applyOrigin.set(d.originId,d.id);}
  sources.push({id:d.id.slice(0,100),title:d.title.slice(0,160),publisher:d.publisher.slice(0,80),url:d.url.slice(0,400),kind:d.kind,originId:d.originId.slice(0,100),target:d.target.slice(0,80),period:d.period.slice(0,40),channel:d.channel.slice(0,40),publishedAt:d.publishedAt,...d.validThrough?{validThrough:d.validThrough}:{},timezone:d.timezone.slice(0,40),textHash:await sha(d.text),chars:d.text.length,verdict,reason:reason.slice(0,200),...verdict==='duplicate'?{duplicateOf:applyOrigin.get(d.originId)!}:{}});
  for(const c of good){const quote=d.text.slice(c.start,c.end).trim().slice(0,300);clauses.push({topic:c.topic,sourceId:d.id,start:c.start,end:c.end,quote,quoteHash:await sha(quote),statement:c.statement.slice(0,200),...c.value?{value:c.value.slice(0,40)}:{},verdict});}
 }
 const label=(t:RuleTopic)=>RULE_TOPIC_LABELS[t];
 const findings:RuleCheck['findings']=query.topics.map(topic=>{
  const use=clauses.filter(c=>c.topic===topic&&c.verdict==='applies'),near=clauses.filter(c=>c.topic===topic&&!['applies','duplicate','bad_url','anchor_missing'].includes(c.verdict));
  const strip=({verdict,...c}:typeof clauses[number])=>c;
  const values=[...new Set(use.map(c=>norm(c.value??c.statement)))];
  const nearMisses=near.slice(0,3).map(c=>({sourceId:c.sourceId,verdict:c.verdict,quote:c.quote}));
  if(values.length>1)return{topic,status:'conflict' as const,clauses:use.slice(0,4).map(strip),nearMisses,action:`官方原文之间对「${label(topic)}」的写法不同（${use.map(c=>c.statement).join(' / ').slice(0,200)}）。先看各自的发布日期和更正公告，仍不清楚就向招生窗口询问以哪一份为准。`.slice(0,400)};
  if(use.length)return{topic,status:'verified' as const,clauses:use.slice(0,4).map(strip),nearMisses};
  const why=nearMisses.length?`找到的相似规则不能直接用（${[...new Set(nearMisses.map(n=>RULE_VERDICT_LABELS[n.verdict]))].join('、')}）。`:'';
  return{topic,status:'to_verify' as const,clauses:[],nearMisses,action:`打开「${query.target}」${query.period}、${query.channel}的官方募集要项，找到写「${label(topic)}」的原句并记下页码或段落。${why}`.slice(0,400)};
 });
 return{sources,findings};
}

const base={generation:z.number().int().positive(),operationId:z.string().min(8).max(100).regex(/^[\w-]+$/),baseVersion:z.number().int().positive()};
const checkInput=z.object({...base,query:ruleQuerySchema}).strict();
const withdrawInput=z.object(base).strict();
function read<S extends z.ZodTypeAny>(s:S,v:unknown):z.output<S>{const p=s.safeParse(v);if(!p.success)fail(400,'rule_check_input','请检查学校与项目、期次、渠道和要核的项；原输入保留。');return p.data;}
async function meta(c:C):Promise<Meta>{const m=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();if(!m)fail(404,'temporary_task_not_found','当前账户还没有这项任务。');return {...m,...((c.db as any).requestLifecycle?{requestLifecycle:(c.db as any).requestLifecycle}:{})};}
async function loadTask(c:C,m:Meta,id:string){const v=await object<TemporaryTask>(c.db,m,'temporary_task',id);if(!v)fail(404,'temporary_task_not_found','没有找到这项任务。');const p=temporaryTaskSchema.safeParse(v);if(!p.success)fail(409,'temporary_task_invalid','任务记录无法核对，没有继续。');return p.data;}
const taskCondition=(c:C,m:Meta,t:TemporaryTask)=>({sql:"EXISTS(SELECT 1 FROM island_objects WHERE owner=? AND generation=? AND kind='temporary_task' AND id=? AND version=?)",values:[c.owner,m.generation,t.id,t.version]});
const emptyNavigator=(request:string):TaskNavigator=>({version:1,request,items:[],questions:[],paths:[],feedback:[],runs:[]});
function idle(t:TemporaryTask){if(t.run?.status==='planning')fail(409,'temporary_task_running','这项任务仍在回应；请等这次回应结束再核查规则。');if(t.navigator?.runs.some(r=>r.status==='planning'))fail(409,'navigator_running','上一个整理请求还没有结束，请稍后再核查规则。');}

/** POST /temporary-tasks/:id/navigator/rule-check */
export async function runRuleCheck(c:C,taskId:string,body:unknown){
 const p=read(checkInput,body),m=await meta(c);generation(m,p.generation);
 const binding={route:'navigator-rule-check',taskId,...p},old=await replay<any>(c.db,m,p.operationId,binding);if(old)return old;
 const t=await loadTask(c,m,taskId);if(t.version!==p.baseVersion)fail(409,'temporary_task_changed','任务已有新版本，请重新核对。');idle(t);
 const q:RuleQuery={target:p.query.target.trim(),period:p.query.period.trim(),channel:p.query.channel.trim(),topics:[...new Set(p.query.topics)] as RuleTopic[]};
 const terms=ruleSearchTerms(q);
 // Public queries carry public conditions only (the owner sees the exact words first); refuse anything that looks private.
 if(privateInQuery(terms))fail(422,'rule_query_private','检索词里像是有邮箱、电话、证件号或资料标识；公开检索只带学校、项目、期次和渠道。没有检索。');
 const at=new Date(),today=todayIn('Asia/Tokyo',at),src=c.ruleSources;
 let check:RuleCheck;
 if(!src){
  const {findings}=await verifyRuleDocs(q,[],at);
  check={id:uuid(),operationId:p.operationId,at:at.toISOString(),today,query:q,terms,channel:{name:'未接入检索通道',kind:'none'},status:'unavailable',searched:{status:'skipped',hits:0,limit:LIMIT},sources:[],findings,stopReason:'当前环境没有接入公开检索（联网检索需要你另行同意）。没有检索，也没有调用 AI；每一项都给了核验动作。',cost:{modelCalls:0,searches:0}};
 }else{
  let hits:{id:string;title:string;url:string}[]=[],searched:RuleCheck['searched'];
  try{hits=(await src.search(terms,LIMIT)).slice(0,LIMIT);searched={status:hits.length?'found':'empty',hits:hits.length,limit:LIMIT};}catch{searched={status:'failed',hits:0,limit:LIMIT};}
  const docs:RuleDoc[]=[];if(searched.status==='found')for(const h of hits){try{const d=await src.fetch(h.id);if(d&&typeof d.text==='string')docs.push(d);}catch{}}
  const {sources,findings}=await verifyRuleDocs(q,docs,at);
  const nv=findings.filter(f=>f.status==='verified').length;
  const status:RuleCheck['status']=searched.status==='failed'?'failed':nv===findings.length?'verified':nv>0?'partial':'to_verify';
  const stopReason=searched.status==='failed'?'检索通道没有返回结果（失败），没有重试；可以稍后再核查。':searched.status==='empty'?`检索“${terms}”没有结果；没有放宽条件去找别的年份或渠道。`:`检索到 ${hits.length} 条（上限 ${LIMIT}），逐条打开核对了 ${docs.length} 份；不适用的保留在“不适用的相似规则”里。`;
  check={id:uuid(),operationId:p.operationId,at:at.toISOString(),today,query:q,terms,channel:{name:src.name.slice(0,80),kind:src.kind},status,searched,sources,findings,stopReason:stopReason.slice(0,300),cost:{modelCalls:0,searches:1}};
 }
 const nav=t.navigator??emptyNavigator((t.draft||t.title||'规则核查').slice(0,2000));
 const next:TemporaryTask={...t,version:t.version+1,navigator:{...nav,version:nav.version+1,ruleChecks:[...(nav.ruleChecks??[]),check].slice(-6)},updatedAt:now()};
 if(!taskNavigatorSchema.safeParse(next.navigator).success)fail(502,'rule_check_invalid','核查结果没有通过格式核对，没有保存。');
 return mutate(c.db,m,p.operationId,binding,{task:next,check},[put('temporary_task',next,'')],{condition:taskCondition(c,m,t)});
}

/** POST /temporary-tasks/:id/navigator/rule-checks/:checkId/withdraw — stop using a check; it stays readable. */
export async function withdrawRuleCheck(c:C,taskId:string,checkId:string,body:unknown){
 const p=read(withdrawInput,body),m=await meta(c);generation(m,p.generation);
 const binding={route:'navigator-rule-check-withdraw',taskId,checkId,...p},old=await replay<any>(c.db,m,p.operationId,binding);if(old)return old;
 const t=await loadTask(c,m,taskId);if(t.version!==p.baseVersion)fail(409,'temporary_task_changed','任务已有新版本，请重新核对。');idle(t);
 const nav=t.navigator,r=nav?.ruleChecks?.find(x=>x.id===checkId);if(!nav||!r)fail(404,'rule_check_missing','没有找到这次规则核查。');
 if(r.withdrawnAt)return{task:t};
 const next:TemporaryTask={...t,version:t.version+1,navigator:{...nav,version:nav.version+1,ruleChecks:nav.ruleChecks!.map(x=>x.id===checkId?{...x,withdrawnAt:now()}:x)},updatedAt:now()};
 return mutate(c.db,m,p.operationId,binding,{task:next},[put('temporary_task',next,'')],{condition:taskCondition(c,m,t)});
}
