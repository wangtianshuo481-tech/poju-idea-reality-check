import {z} from 'zod';
// 规则核查 (2026-11-09, S2/S3 thin layer): the owner approves a few public conditions (school/programme, intake, channel),
// the host searches an injected source channel and checks each document against them: exact text anchor, intake,
// channel, programme, validity and whether it is the official original. No model call. Only verified clauses become
// basis; anything else stays 待核 with a concrete checking action.
export const RULE_TOPICS=['eligibility','deadline','pre_contact','documents'] as const;
export type RuleTopic=typeof RULE_TOPICS[number];
export const RULE_TOPIC_LABELS:Record<RuleTopic,string>={eligibility:'报考资格',deadline:'截止时间',pre_contact:'事前联系导师',documents:'提交材料'};
export const RULE_SOURCE_KINDS=['official','repost','notice','ad'] as const;
export const RULE_SOURCE_KIND_LABELS:Record<typeof RULE_SOURCE_KINDS[number],string>={official:'官方原文',repost:'转载',notice:'非正式说明',ad:'宣传或广告'};
export const RULE_VERDICTS=['applies','other_target','other_period','other_channel','not_official','expired','anchor_missing','duplicate','bad_url'] as const;
export type RuleVerdict=typeof RULE_VERDICTS[number];
export const RULE_VERDICT_LABELS:Record<RuleVerdict,string>={applies:'适用',other_target:'不是这个项目',other_period:'期次不同',other_channel:'申请渠道不同',not_official:'不是官方原文',expired:'已过有效期',anchor_missing:'原文定位不到',duplicate:'同一来源的重复',bad_url:'地址不可核对'};
const line=(n:number)=>z.string().trim().min(1).max(n);
const hash=z.string().regex(/^[a-f0-9]{64}$/),date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/),count=z.number().int().nonnegative();
const sourceId=z.string().min(1).max(100).regex(/^[\w.:-]+$/);
/** Only public conditions; never résumé text or other private content. */
export const ruleQuerySchema=z.object({target:line(80),period:line(40),channel:line(40),topics:z.array(z.enum(RULE_TOPICS)).min(1).max(4)}).strict();
export type RuleQuery=z.infer<typeof ruleQuerySchema>;
export const ruleSourceSchema=z.object({id:sourceId,title:line(160),publisher:line(80),url:z.string().max(400),kind:z.enum(RULE_SOURCE_KINDS),originId:line(100),target:line(80),period:line(40),channel:line(40),publishedAt:date,validThrough:date.optional(),timezone:line(40),textHash:hash,chars:count,verdict:z.enum(RULE_VERDICTS),reason:line(200),duplicateOf:sourceId.optional()}).strict();
export const ruleClauseSchema=z.object({topic:z.enum(RULE_TOPICS),sourceId,start:count,end:count,quote:line(300),quoteHash:hash,statement:line(200),value:z.string().max(40).optional()}).strict();
export const ruleFindingSchema=z.object({topic:z.enum(RULE_TOPICS),status:z.enum(['verified','conflict','to_verify']),clauses:z.array(ruleClauseSchema).max(4),nearMisses:z.array(z.object({sourceId,verdict:z.enum(RULE_VERDICTS),quote:line(300)}).strict()).max(3),action:z.string().max(400).optional()}).strict();
export const RULE_CHECK_STATUS_LABELS={verified:'已核对原文',partial:'部分核对，仍有待核',to_verify:'没有找到适用的原文，待核',unavailable:'没有可用的检索通道',failed:'检索没有完成'} as const;
export const ruleCheckSchema=z.object({id:z.string().uuid(),operationId:z.string().min(8).max(100),at:z.string().datetime(),today:date,query:ruleQuerySchema,terms:line(200),
 channel:z.object({name:line(80),kind:z.enum(['fixture','public','none'])}).strict(),
 status:z.enum(['verified','partial','to_verify','unavailable','failed']),
 searched:z.object({status:z.enum(['found','empty','failed','skipped']),hits:count,limit:count}).strict(),
 sources:z.array(ruleSourceSchema).max(10),findings:z.array(ruleFindingSchema).min(1).max(4),stopReason:line(300),
 cost:z.object({modelCalls:z.literal(0),searches:count}).strict(),withdrawnAt:z.string().datetime().optional()}).strict();
export type RuleCheck=z.infer<typeof ruleCheckSchema>;
export type RuleFinding=z.infer<typeof ruleFindingSchema>;

/** The words sent to a public search: the approved conditions and nothing else. */
export function ruleSearchTerms(q:RuleQuery){return `${q.target} ${q.period} ${q.channel} 募集要项`.replace(/\s+/g,' ').trim().slice(0,200);}
/** Private-looking content that must not go into a public query (emails, phone or ID-like numbers). */
export function privateInQuery(text:string){return /[\w.+-]+@[\w-]+\.[\w.]+/.test(text)||/\d[\d\s-]{6,}\d/.test(text.replace(/20\d{2}年/g,''))||/[A-Z]{2,}-[A-Z0-9]+-\d{3,}/.test(text);}

/** Only the latest check counts. Withdrawing it does not bring an older one back (found in the 2026-11-09
 * walkthrough); older and withdrawn checks stay readable but are never sent. */
export function activeRuleCheck(nav:{ruleChecks?:RuleCheck[]}|null|undefined){const last=nav?.ruleChecks?.at(-1);return last&&!last.withdrawnAt?last:null;}
/** What a model request may carry about rules: verified clauses with their source, and what is still 待核. */
export function ruleEvidenceFor(nav:{ruleChecks?:RuleCheck[]}|null|undefined){
 const r=activeRuleCheck(nav);if(!r)return null;
 const title=(id:string)=>{const s=r.sources.find(x=>x.id===id);return s?`《${s.title}》（${s.publisher}，${s.publishedAt}发布）`:'';};
 return{checkedAt:r.at,today:r.today,query:{target:r.query.target,period:r.query.period,channel:r.query.channel},status:r.status,
  findings:r.findings.map(f=>({topic:RULE_TOPIC_LABELS[f.topic],status:f.status,rules:f.clauses.map(c=>({statement:c.statement,quote:c.quote,source:title(c.sourceId)})),...f.action?{action:f.action}:{}})),
  notApplicable:r.sources.filter(s=>s.verdict!=='applies'&&s.verdict!=='duplicate').map(s=>({title:s.title,reason:RULE_VERDICT_LABELS[s.verdict]}))};
}
export type RuleEvidence=NonNullable<ReturnType<typeof ruleEvidenceFor>>;
/** Facts a revision may bring in because the host checked them against the original text (dates, durations…). Unverified items add nothing. */
export function verifiedRuleText(e:RuleEvidence|null|undefined){return(e?.findings??[]).filter(f=>f.status==='verified').flatMap(f=>f.rules.map(r=>[r.statement,r.quote,r.source].join(' '))).join('\n');}
/** Placed right before the turn, like the deadline note: how to use verified and unverified rules. */
export function ruleEvidenceNote(e:RuleEvidence){
 const v=e.findings.filter(f=>f.status==='verified'),o=e.findings.filter(f=>f.status!=='verified');
 return `本轮规则核查（系统按原文核对，${e.today}；没有调用AI）：对象是${e.query.target}，${e.query.period}，${e.query.channel}。`
  +(v.length?'已核对原文、可以作为依据的规则：'+v.map(f=>`${f.topic}——${f.rules.map(r=>r.statement).join('；')}`).join('；')+'。写进回答或成稿时注明出自哪份原文。':'没有已核对原文的规则。')
  +(o.length?'尚未核清的项：'+o.map(f=>`${f.topic}（${f.status==='conflict'?'原文之间有冲突':'待核'}）`).join('、')+'。这些不能写成事实，也不要用不适用的相似规则（ruleEvidence.notApplicable）代替；把对应的核验动作（action）放在安排的前面。':'')
  +' 判断今天先做哪一步时，先看哪条规则会改变行动。';
}
