import {z} from 'zod';
import {taskMethodSelectionSchema} from './task-method-types';
import {ruleCheckSchema} from './rule-check-types';
// Situation → paths → choice → deliverable → feedback, kept on one temporary task (2026-11-06).
// Everything the AI proposes is stored with its basis; the owner decides each step.
const id=z.string().uuid(),timestamp=z.string().datetime(),positive=z.number().int().positive(),hash=z.string().regex(/^[a-f0-9]{64}$/);
const line=(n:number)=>z.string().trim().min(1).max(n);
// Text the model writes (situation items, questions, paths, method notes, judgements, section titles, proposals,
// diagnoses, team work) accepts three times the Chinese size (2026-11-11): written for an English page the same content
// takes that many characters. The server still cuts a Chinese answer at the original size; verbatim quotes keep theirs.
const ref=z.string().regex(/^[a-z]\d{1,2}$/);
const usage=z.object({inputTokens:z.number().nonnegative(),outputTokens:z.number().nonnegative(),totalTokens:z.number().nonnegative()}).strict();
const error=z.object({code:z.string().max(80),message:z.string().max(500)}).strict();

export const SITUATION_KINDS=['fact','constraint','to_verify','hypothesis'] as const;
export const SITUATION_LABELS:Record<typeof SITUATION_KINDS[number],string>={fact:'已知事实',constraint:'限制',to_verify:'待核信息',hypothesis:'卡点假设'};
export const ITEM_ORIGINS=['owner','material','inference'] as const;
export const ORIGIN_LABELS:Record<typeof ITEM_ORIGINS[number],string>={owner:'你的原话',material:'资料原文',inference:'AI推断'};
/** A quote is stored only after it was found verbatim in this task's own words or selected materials. */
export const itemQuoteSchema=z.object({sourceId:z.string().min(1).max(100).nullable(),sourceTitle:line(120),start:z.number().int().nonnegative(),end:z.number().int().positive(),text:line(300),textHash:hash}).strict();
export const situationItemSchema=z.object({ref,kind:z.enum(SITUATION_KINDS),text:line(900),origin:z.enum(ITEM_ORIGINS),quote:itemQuoteSchema.optional(),note:z.string().max(200).optional(),status:z.enum(['current','revised','withdrawn']),history:z.array(z.object({text:line(900),kind:z.enum(SITUATION_KINDS),feedbackId:id,at:timestamp}).strict()).max(8)}).strict()
 .refine(i=>i.origin==='inference'?!i.quote:!!i.quote).refine(i=>i.kind!=='fact'||i.origin!=='inference');
export const questionSchema=z.object({ref,text:line(600),why:line(600),answeredBy:id.optional()}).strict();
export const PATH_KINDS=['path','defer','simplify','drop'] as const;
export const PATH_KIND_LABELS:Record<typeof PATH_KINDS[number],string>={path:'可行方向',defer:'暂缓',simplify:'简化',drop:'放弃'};
export const pathSchema=z.object({ref,kind:z.enum(PATH_KINDS),title:line(240),summary:line(1800),basis:z.array(ref).max(8),cost:line(900),prerequisites:line(900),uncertainty:line(900),methodUse:z.string().max(900).optional(),status:z.enum(['current','revised','withdrawn']),note:z.string().max(900).optional()}).strict();
export const methodInfluenceSchema=z.object({label:line(160),methodId:line(100),methodHash:hash,why:line(1200),contributions:z.array(z.object({part:line(360),effect:line(900)}).strict()).min(1).max(5)}).strict();
export const deliverableJudgementSchema=z.object({step:line(240),stepIndex:z.number().int().nonnegative().max(40),quote:line(300).nullable(),quoteFrom:z.enum(['request','message','material','draft']).nullable(),decision:line(1200),sectionRef:ref.nullable()}).strict().refine(j=>(j.quote===null)===(j.quoteFrom===null));
export const deliverableSectionSchema=z.object({ref,title:line(180),basis:z.array(ref).max(8)}).strict();
export const DELIVERABLE_KINDS=['plan','document','prep','review','script'] as const;
export const DELIVERABLE_LABELS:Record<typeof DELIVERABLE_KINDS[number],string>={plan:'行动方案',document:'文稿',prep:'准备材料',review:'论证检查',script:'口述稿'};
export const FEEDBACK_KINDS=['reply','constraint','counter','answer','upstream','revise'] as const;
export const DIAGNOSES=['expression','understanding','evidence','condition','counter','other'] as const;
export const DIAGNOSIS_LABELS:Record<typeof DIAGNOSES[number],string>={expression:'表达不清',understanding:'理解还不够',evidence:'证据缺失',condition:'条件变化',counter:'反证',other:'其他'};
export const FEEDBACK_LABELS:Record<typeof FEEDBACK_KINDS[number],string>={reply:'收到回复',constraint:'新的限制',counter:'反证或不符',answer:'回答问题',upstream:'上游成果已更新',revise:'修订要求'};
/** A question about where a claim comes from ("30%的依据是什么？") is an evidence gap. It is a counter only when the
 * new situation itself brings facts that contradict the claim. The model's label is kept otherwise. */
export function asksForBasis(text:string){return/(依据|来源|出处|根据|证据|数据)(是|在|从)?(什么|哪|哪里|哪儿)|怎么(来|得出|算)的|哪来的|凭什么|有(什么|没有)(依据|证据|数据|来源)/.test(text)||
 // The same question in English or Japanese (2026-11-11).
 /\bwhat(?:'s| is| was) the (?:basis|source|evidence)\b|\b(?:basis|evidence|source) for\b|\bwhere (?:does|did|do) (?:that|this|it|these|those|the [\w%-]+(?: [\w%-]+)?) come from\b|\bhow (?:was|were|did you) (?:that|this|it|they) (?:calculated|worked out|get|arrive)|\bany (?:evidence|data|source)\b|根拠は|根拠を(?:聞|問|示)|出典|どこから(?:来|出)|どうやって(?:出し|計算し|算出し)/i.test(text);}
export function bringsCounterEvidence(text:string){return/(数据|结果|调查|统计|研究|实验|实测|记录)(显示|表明|发现|证明)|其实(只有|是|没有)|实际(上)?(只有|是)|反而|并不|恰恰相反/.test(text)||
 /\b(?:data|results?|survey|statistics|study|studies|research|experiments?|measurements?|records?) (?:show|shows|showed|shown|indicate|indicates|found|find|prove|proves|suggest|suggests)\b|\bactually\b|\bin fact\b|\bon the contrary\b|\bthe opposite\b|(?:データ|結果|調査|統計|研究|実験|実測|記録)(?:では|によると|が示|から分か)|実は|実際には|むしろ|逆に/i.test(text);}
export function normalizeDiagnosis(text:string,d:typeof DIAGNOSES[number]|undefined){return asksForBasis(text)&&!bringsCounterEvidence(text)?'evidence' as const:d;}
/** Lines that talk about the draft instead of being part of it ("和上一版相比……", "本版补充了……"). A spoken script
 * keeps only what can be said aloud; such lines go to the change log. */
export function splitScriptNotes(body:string){const notes:string[]=[];const meta=/和上一版相比|相比(原稿|上一版|之前)|(本|这一|上一)版(本)?(补充|修改|调整|改了|新增|删去)|修改说明|改写说明|版本说明|（?注[：:]|以下是.{0,8}(口述|讲)稿/;
 const kept=body.split('\n').map(line=>{if(!meta.test(line))return line;const parts=line.split(/(?<=[。！？])/);const keep=parts.filter(p=>!meta.test(p));notes.push(...parts.filter(p=>meta.test(p)).map(p=>p.trim()));return keep.join('');}).join('\n').replace(/\n{3,}/g,'\n\n').trim();
 return{body:kept,notes:notes.filter(Boolean)};}
export const itemChangeSchema=z.object({ref,action:z.enum(['revise','withdraw','add']),kind:z.enum(SITUATION_KINDS),before:z.string().max(900).optional(),after:z.string().max(900).optional(),origin:z.enum(ITEM_ORIGINS).optional(),quote:itemQuoteSchema.optional(),reason:line(900)}).strict();
export const pathChangeSchema=z.object({ref,action:z.enum(['keep','revise','withdraw']),reason:line(900),after:z.object({title:line(240).optional(),summary:line(1800),cost:line(900),prerequisites:line(900),uncertainty:line(900)}).strict().optional()}).strict();
export const sectionChangeSchema=z.object({ref,title:line(180),newTitle:line(180).optional(),action:z.enum(['revise','keep','blocked']),reason:line(900),before:z.string().max(4000),after:z.string().max(4000).optional(),ownerLines:z.array(z.string().max(400)).max(40),ownerEdits:z.array(z.object({line:z.string().min(1).max(400),proposed:z.string().min(1).max(400).nullable()}).strict()).max(40).optional(),factIssues:z.array(z.string().min(1).max(200)).max(8).optional(),factKept:z.array(z.string().min(1).max(240)).max(12).optional()}).strict();
export const OWNER_CHOICES=['proposed','original','remove','custom'] as const;
export const ownerChoiceSchema=z.object({ref,line:z.string().min(1).max(400),choice:z.enum(OWNER_CHOICES),text:z.string().trim().min(1).max(400).optional()}).strict().refine(c=>(c.choice==='custom')===(c.text!==undefined));
export const feedbackProposalSchema=z.object({diagnosis:z.enum(DIAGNOSES).optional(),upstreamRevisionId:id.optional(),explanation:line(2400),kept:z.array(line(600)).max(8),items:z.array(itemChangeSchema).max(16),paths:z.array(pathChangeSchema).max(8),sections:z.array(sectionChangeSchema).max(10),ownerConflicts:z.array(z.object({line:z.string().min(1).max(400),reason:line(900),suggestion:z.string().min(1).max(400).optional()}).strict()).max(10).optional(),artifactId:id.optional(),baseRevisionId:id.optional()}).strict();
/** Which self supplied context when the AI wrote this (2026-11-08 old-draft rule): ids and titles only, no text. */
export const writtenWithSchema=z.object({selfId:z.string().min(1).max(100).regex(/^[\w-]+$/),name:z.string().max(80),materials:z.array(z.object({id:z.string().min(1).max(100).regex(/^[\w-]+$/),title:z.string().max(180)}).strict()).max(3)}).strict();
export const feedbackSchema=z.object({id,writtenWith:writtenWithSchema.optional(),kind:z.enum(FEEDBACK_KINDS),routedFrom:z.object({artifactId:id,reason:line(300)}).strict().optional(),text:line(2000),questionRef:ref.optional(),status:z.enum(['planning','proposed','applied','declined','failed']),proposal:feedbackProposalSchema.optional(),excluded:z.object({items:z.array(ref).max(16),paths:z.array(ref).max(8),sections:z.array(ref).max(10)}).strict().optional(),merged:z.array(ref).max(10).optional(),ownerChoices:z.array(ownerChoiceSchema).max(40).optional(),appliedRevisionId:id.optional(),error:error.optional(),usage:usage.optional(),createdAt:timestamp,decidedAt:timestamp.optional()}).strict();
/** "最该改的一处" (2026-11-07): one located problem in the owner's draft with an editable replacement, or an honest "none". */
export const diagnosisSchema=z.object({id,writtenWith:writtenWithSchema.optional(),artifactId:id,revisionId:id,status:z.enum(['open','adopted','dismissed','none']),tier:z.enum(['must','optional']).optional(),quote:z.string().min(1).max(900).optional(),paragraph:z.number().int().nonnegative().max(400).optional(),problem:z.string().max(900).optional(),why:z.string().max(1800).optional(),suggestion:z.string().max(1800).optional(),replacement:z.string().max(600).optional(),noIssue:z.string().max(1800).optional(),methodLabel:line(160).optional(),adoptedRevisionId:id.optional(),editedByOwner:z.boolean().optional(),createdAt:timestamp,decidedAt:timestamp.optional()}).strict()
 .refine(d=>d.status==='none'?!!d.noIssue&&!d.quote:!!d.quote&&!!d.replacement&&!!d.problem);
export type Diagnosis=z.infer<typeof diagnosisSchema>;
/** A request to change only the wording (shorter, smoother) — not a new condition. Shared by the page and the server. */
export function isExpressionEdit(text:string){return /改短|缩短|短一点|精简|简洁|压缩一下|压缩成|润色|通顺|换个说法|换种说法|改得更|口语一点|正式一点|更自然|删减|简短|改简单|长一点|扩写/.test(text)&&!/只有|只剩|提前|推迟|延期|截止|改成\d|变成|新情况|来不及|不再|取消/.test(text)||isExpressionEditWide(text);}
/** The same request written in English or Japanese (2026-11-11). Anything with a number or a changed condition is not
 *  "only the wording". */
function isExpressionEditWide(text:string){
 const t=String(text??'').normalize('NFKC');
 if(/\b(?:shorter|shorten|concise|condense|tighten|trim|polish|smoother|smooth (?:it|this) out|reword|rephrase|clearer|more natural|more formal|less formal|more casual|simplify|simpler|fewer words|cut (?:it|this) down|longer|expand|flesh (?:it|this) out)\b/i.test(t))return !/\d|\bdeadline\b|\bdue\b|\bcancel(?:l?ed|s)?\b/i.test(t)&&!EN_CHANGED.test(t);
 if(/短く|簡潔|推敲|言い換え|自然な|自然に|読みやすく|整えて|丁寧に|くだけた|長く|詳しく|膨らませ/.test(t))return !/\d|締め?切り|キャンセル|中止|ではなく/.test(t)&&!JA_CHANGED.test(t);
 return false;
}
// A changed condition, worded as the page's own classifier words it (components/poju/poju-api.ts, update).
const EN_CHANGED=/\b(?:only (?:have|got|has|\d)|only (?:\w+ )?left|now (?:i|we|it|only|there)|changed? (?:it )?to|switch(?:ed)? to|no longer|not any ?more|can'?t make it|won'?t make it|postponed?|delayed|pushed back|moved (?:up|forward|earlier)|brought forward|(?:reduced?|cut|increased?) (?:to|by)|actually|update|new (?:info|information|situation|condition)|it turns out|instead)\b/i;
const JA_CHANGED=/しかない|しかありません|だけ(?:に)?なった|残り|になりました|になった|に変わ|に変更|変更|今は|現在|新しい(?:状況|情報|条件)|もう(?:ない|しない|できない|やらない)|間に合わ|延期|前倒し|早まっ|減っ|減ら|増え|増や|実は|更新/;
const EN_UNITS:Record<string,string>={minute:'分钟',min:'分钟',hour:'小时',hr:'小时',day:'天',week:'周',month:'个月'};
const JA_UNITS:Record<string,string>={'分間':'分钟','時間':'小时','日間':'天','週間':'周','か月':'个月','ヶ月':'个月','カ月':'个月'};
const EN_MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
/** Facts an edit must not silently change: dates, durations, percentages and completed items. */
export function factTokens(text:string){const t=String(text??''),out=new Set<string>();
 for(const m of t.matchAll(/\d{4}-(\d{1,2})-(\d{1,2})|(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/g))out.add('日期 '+Number(m[1]??m[3])+'月'+Number(m[2]??m[4])+'日');
 for(const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(分钟|小时|天|周|个月)/g))out.add('时长 '+m[1]+m[2]);
 // The same facts written in English or Japanese (2026-11-11), recorded in the same form, so a rewrite in either
 // language is compared with the original.
 for(const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:-\s*)?(minute|min|hour|hr|day|week|month)s?\b/gi))out.add('时长 '+m[1]+EN_UNITS[m[2].toLowerCase()]);
 for(const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(分間|時間|日間|週間|か月|ヶ月|カ月)/g))out.add('时长 '+m[1]+JA_UNITS[m[2]]);
 for(const m of t.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b|\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/g)){const month=EN_MONTHS.indexOf(m[1]??m[4])+1,day=Number(m[2]??m[3]);if(month>0&&day>=1&&day<=31)out.add('日期 '+month+'月'+day+'日');}
 for(const m of t.matchAll(/\d+(?:\.\d+)?\s*[%％]/g))out.add('比例 '+m[0].replace(/\s+/g,'').replace('％','%'));
 for(const m of t.matchAll(/提前|推迟|延期|只剩|来不及/g))out.add('条件 '+m[0]);
 for(const l of t.split('\n'))if(/^\s*(?:[-*]\s*)?\[[xX]\]|^\s*[☑✔✅]/.test(l))out.add('已完成 '+l.replace(/^\s*(?:[-*]\s*)?(?:\[[xX]\]|[☑✔✅])\s*/,'').trim().slice(0,80));
 return out;}
/** What an edit added or dropped among those facts. Facts the owner wrote in this request count as given. */
/** A wording-only edit, line by line (live run 2026-11-07: the model shortened well but reworded one completed item):
 * a line whose facts changed goes back to the owner's original line, a dropped fact line is put back where it was, and
 * an added line that brings in new facts or conditions is left out. The rest of the rewrite is kept. */
export function keepFactLines(before:string,after:string,given:string){
 const nl=String.fromCharCode(10),bl=before.split(nl),out:{text:string;from:number|null}[]=after.split(nl).map(text=>({text,from:null})),kept:string[]=[],sig=(l:string)=>[...factTokens(l)].sort().join('|');
 const bt=factTokens(before),gt=factTokens(given);
 let last=-1;
 for(let i=0;i<bl.length;i++){const b=bl[i];if(!factTokens(b).size){const same=b.trim()?out.findIndex(o=>o.from===null&&o.text.trim()===b.trim()):-1;if(same>=0)out[same].from=i;continue;}
  let at=out.findIndex(o=>o.from===null&&o.text.trim()===b.trim());
  if(at<0){let score=0;out.forEach((o,j)=>{if(o.from!==null)return;const s=lineSimilarity(o.text,b);if(s>score){score=s;at=j;}});if(score<0.35)at=-1;}
  if(at>=0){if(sig(out[at].text)!==sig(b)){kept.push('按原句保留：'+b.trim());out[at]={text:b,from:i};}else out[at].from=i;last=at;}
  else{const prev=out.reduce((p,o,j)=>o.from!==null&&o.from<i?j:p,-1);out.splice(prev+1,0,{text:b,from:i});kept.push('放回原句：'+b.trim());last=prev+1;}
 }
 const result=out.filter(o=>{if(o.from!==null)return true;const added=[...factTokens(o.text)].filter(x=>!bt.has(x)&&!gt.has(x));if(added.length){kept.push('去掉新加的内容：'+o.text.trim());return false;}return true;}).map(o=>o.text).join(nl);
 return{after:result,kept};
}
export function factDrift(before:string,after:string,given:string){const b=factTokens(before),a=factTokens(after),g=factTokens(given);return{added:[...a].filter(x=>!b.has(x)&&!g.has(x)),removed:[...b].filter(x=>!a.has(x))};}
export const navigatorRunSchema=z.object({id,operationId:z.string().min(8).max(100),kind:z.enum(['analyze','deliver','feedback','diagnose','team']),intentVersion:positive,status:z.enum(['planning','completed','failed']),error:error.optional(),usage:usage.optional(),startedAt:timestamp,finishedAt:timestamp.optional()}).strict();
/** A deliverable remembers the method it was made with (so later revisions use the same, re-checked method). */
const deliverableFields={artifactId:id,kind:z.enum(DELIVERABLE_KINDS),sections:z.array(deliverableSectionSchema).min(1).max(8),judgements:z.array(deliverableJudgementSchema).max(3).optional(),selection:taskMethodSelectionSchema.optional(),methodLabel:line(160).optional(),
 // The owner's own material kept as this deliverable's first version (no AI call); later versions only on request.
 source:z.object({materialId:id,title:line(200)}).strict().optional(),
 // Change log: what each version is and why, kept out of the deliverable's body.
 log:z.array(z.object({revisionId:id,text:line(600),at:timestamp}).strict()).max(40).optional()};
export const deliverableSchema=z.object(deliverableFields).strict();
/** A related deliverable made from another one: based on that one's exact revision; stale once the upstream moves on. */
export const relatedSchema=z.object({...deliverableFields,derivedFrom:z.object({artifactId:id,revisionId:id,atRevisionId:id.optional(),checkedByOwner:z.boolean().optional()}).strict()}).strict();
// 分工 (2026-11-09): the lead (the linked self, or 临时助手) splits one task into at most three bounded pieces of work.
// Each piece reads only the sources it was given (from what this task may use now) and what earlier pieces handed on;
// a quote counts as verified only when found verbatim there. The lead then merges the pieces into one next step.
const stepRef=z.string().regex(/^w[1-3]$/);
const teamQuoteSchema=z.object({sourceId:z.string().min(1).max(100),text:line(300),verified:z.boolean()}).strict();
export const TEAM_SOURCE_KINDS=['task_material','self_material','self_goal'] as const;
export const teamStepSchema=z.object({ref:stepRef,role:line(120),duty:line(600),
 sources:z.array(z.object({id:z.string().min(1).max(100),title:line(200),kind:z.enum(TEAM_SOURCE_KINDS)}).strict()).max(6),
 needs:z.array(stepRef).max(2),status:z.enum(['waiting','running','done']),
 findings:z.array(z.object({text:line(1200),quote:teamQuoteSchema.nullable()}).strict()).max(6).optional(),
 handoff:line(3600).optional(),open:line(1200).optional(),startedAt:timestamp.optional(),finishedAt:timestamp.optional()}).strict();
export const teamMergeSchema=z.object({next:line(1200),why:z.array(z.object({text:line(900),from:z.array(stepRef).min(1).max(3)}).strict()).max(4),unconfirmed:z.array(line(900)).max(3),ask:line(900).nullable()}).strict();
export const teamRunSchema=z.object({id,runId:id,at:timestamp,question:line(1000),lead:z.object({selfId:z.string().max(100).nullable(),name:line(80)}).strict(),
 excluded:z.array(line(200)).max(20),reason:line(1200).optional(),steps:z.array(teamStepSchema).max(3),merge:teamMergeSchema.optional(),calls:z.number().int().nonnegative()}).strict()
 .superRefine((t,ctx)=>{t.steps.forEach((s,i)=>{if(s.ref!=='w'+(i+1))ctx.addIssue({code:'custom',message:'工作编号不连续'});if(s.needs.some(n=>Number(n.slice(1))>=i+1))ctx.addIssue({code:'custom',message:'只能接收更早工作的交接'});});
  if(t.merge?.why.some(w=>w.from.some(f=>!t.steps.some(s=>s.ref===f))))ctx.addIssue({code:'custom',message:'依据指向不存在的工作'});});
export type TeamRun=z.infer<typeof teamRunSchema>;
export type TeamStep=z.infer<typeof teamStepSchema>;

export const taskNavigatorSchema=z.object({
 version:positive,
 request:line(2000),
 items:z.array(situationItemSchema).max(40),
 questions:z.array(questionSchema).max(3),
 paths:z.array(pathSchema).max(6),
 method:methodInfluenceSchema.optional(),
 choice:z.object({pathRef:ref.nullable(),decision:z.enum(['path','defer','simplify','drop','direct']),note:z.string().max(300).optional(),at:timestamp}).strict().optional(),
 deliverable:deliverableSchema.optional(),
 related:z.array(relatedSchema).max(6).optional(),
 feedback:z.array(feedbackSchema).max(16),
 runs:z.array(navigatorRunSchema).max(40),
 diagnoses:z.array(diagnosisSchema).max(8).optional(),
 // 规则核查 (2026-11-09): host-verified public rules for this task; withdrawn ones stay readable, not sent.
 ruleChecks:z.array(ruleCheckSchema).max(6).optional(),
 teams:z.array(teamRunSchema).max(6).optional(),
 analyzedAt:timestamp.optional(),
}).strict().superRefine((n,ctx)=>{
 const refs=new Set(n.items.map(i=>i.ref));if(refs.size!==n.items.length)ctx.addIssue({code:'custom',message:'处境条目编号重复'});
 const paths=new Set(n.paths.map(p=>p.ref));if(paths.size!==n.paths.length)ctx.addIssue({code:'custom',message:'路径编号重复'});
 for(const p of n.paths)if(p.basis.some(b=>!refs.has(b)))ctx.addIssue({code:'custom',message:'路径依据指向不存在的条目'});
 if(n.choice?.pathRef&&!paths.has(n.choice.pathRef))ctx.addIssue({code:'custom',message:'所选路径不存在'});
 if(n.runs.filter(r=>r.status==='planning').length>1)ctx.addIssue({code:'custom',message:'同时只能有一个生成请求'});
});
export type TaskNavigator=z.infer<typeof taskNavigatorSchema>;
export type SituationItem=z.infer<typeof situationItemSchema>;
export type NavigatorPath=z.infer<typeof pathSchema>;
export type NavigatorFeedback=z.infer<typeof feedbackSchema>;
export type FeedbackProposal=z.infer<typeof feedbackProposalSchema>;

/** Deliverables are written as `## n. 标题` sections so later feedback can replace only the affected ones. */
export const sectionHeading=(i:number,title:string)=>`## ${i+1}. ${title}`;
export function composeSections(sections:{title:string;body:string}[]){return sections.map((s,i)=>`${sectionHeading(i,s.title)}\n\n${s.body.trim()}`).join('\n\n');}
/** Section ranges by the recorded titles; if a title was changed (renamed by a revision, then undone, or edited by the owner) fall back to the numbered headings actually in the text, when their count matches. */
export function sectionRanges(titles:string[],content:string){const exact=exactSectionRanges(titles,content);if(exact)return exact;const found=[...content.matchAll(/^## (\d+)\. (.+)$/gm)];if(found.length!==titles.length||found.some((m,i)=>Number(m[1])!==i+1))return null;return exactSectionRanges(found.map(m=>m[2].trim()),content);}
function exactSectionRanges(titles:string[],content:string){
 const heads=titles.map((t,i)=>sectionHeading(i,t)),pos=heads.map(h=>content.indexOf(h));
 if(pos.some((p,i)=>p<0||content.indexOf(heads[i],p+1)>=0||i>0&&p<=pos[i-1]))return null;
 return heads.map((h,i)=>{const start=pos[i]+h.length,end=i+1<heads.length?pos[i+1]:content.length;return{index:i,title:titles[i],start,end,body:content.slice(start,end).replace(/^\n+/,'').replace(/\n+$/,'')};});
}
/** A blocked section the owner chose to update anyway: the AI rewrite, then each owner line it dropped, verbatim and in order. */
/** Character-bigram similarity, used to find the AI's rewrite of an owner sentence. Two lines of space-separated text
 *  (English, 2026-11-11) are compared by words instead: almost any two English lines share many letter pairs. Lines
 *  with Chinese or Japanese characters are compared exactly as before. */
const CJK_CHAR=/[぀-ヿ㐀-鿿豈-﫿]/;
export function lineSimilarity(a:string,b:string){if(!CJK_CHAR.test(a)&&!CJK_CHAR.test(b)){const w=(s:string)=>s.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu)??[];const x=w(a),y=w(b);if(x.length>=3&&y.length>=3){const pool=[...y];let hit=0;for(const k of x){const i=pool.indexOf(k);if(i>=0){hit++;pool.splice(i,1);}}return 2*hit/(x.length+y.length);}}
 const g=(s:string)=>{const t=s.replace(/\s+/g,'');const out:string[]=[];for(let i=0;i<t.length-1;i++)out.push(t.slice(i,i+2));return out;};const x=g(a),y=g(b);if(!x.length||!y.length)return 0;const pool=[...y];let hit=0;for(const k of x){const i=pool.indexOf(k);if(i>=0){hit++;pool.splice(i,1);}}return 2*hit/(x.length+y.length);}
/** For each owner line the rewrite dropped, the rewritten line that most likely replaces it (or null). */
export function ownerEditsFor(after:string,before:string,missing:string[]){const fresh=after.split('\n').map(l=>l.trim()).filter(l=>l&&!before.includes(l));const used=new Set<string>();return missing.map(line=>{let best:string|null=null,score=0;for(const c of fresh){if(used.has(c))continue;const s=lineSimilarity(line,c);if(s>score){score=s;best=c;}}if(best&&score>=0.45){used.add(best);return{line,proposed:best.slice(0,400)};}return{line,proposed:null};});}
/** Owner decides per sentence: take the rewrite, keep mine in its place, remove mine, or my own wording. Never appends an outdated sentence after its replacement. */
export function placeOwnerLines(after:string,ownerLines:string[],edits:{line:string;proposed:string|null}[],choices:{line:string;choice:string;text?:string}[]){
 let out=after;const tail:string[]=[];
 for(const line of ownerLines){if(out.includes(line))continue;const e=edits.find(x=>x.line===line),c=choices.find(x=>x.line===line)?.choice??'original',text=choices.find(x=>x.line===line)?.text;
  const at=e?.proposed&&out.includes(e.proposed)?e.proposed:null;
  if(c==='proposed'){if(!at)tail.push(e?.proposed??line);continue;}
  if(c==='remove'){continue;}
  const value=c==='custom'&&text?text:line;
  if(at)out=out.replace(at,()=>value);else tail.push(value);}
 return tail.length?out.replace(/\s+$/,'')+'\n'+tail.join('\n'):out;}
export function mergeOwnerLines(after:string,ownerLines:string[]){const missing=ownerLines.filter(l=>!after.includes(l));return missing.length?after.replace(/\s+$/,'')+'\n'+missing.join('\n'):after;}
/** Lines the owner wrote: present in an owner version and absent from every AI-written version before it. */
export function ownerLines(revisions:{editor:string;content:string}[],current:string){
 const owner=new Set<string>(),ai=new Set<string>();
 for(const r of revisions){const lines=r.content.split('\n').map(l=>l.trim()).filter(Boolean);if(r.editor==='owner'){for(const l of lines)if(!ai.has(l))owner.add(l);}else for(const l of lines)if(!owner.has(l))ai.add(l);}
 return current.split('\n').map(l=>l.trim()).filter(l=>l&&owner.has(l));
}
/** What the owner changed, a few words per line: the added, removed or replaced part with a little context
 * (matched against the closest AI-written line), or the whole line when it is new. Used so a continuation
 * carries the owner's facts without copying the surrounding paragraph. */
export function ownerChanges(revisions:{editor:string;content:string}[],current:string){
 const ai=[...new Set(revisions.filter(r=>r.editor!=='owner').flatMap(r=>r.content.split('\n').map(l=>l.trim()).filter(Boolean)))];
 return ownerLines(revisions,current).map(line=>{
  let best={p:0,s:0,o:''};
  for(const o of ai){let p=0;while(p<o.length&&p<line.length&&o[p]===line[p])p++;let s=0;while(s<o.length-p&&s<line.length-p&&o[o.length-1-s]===line[line.length-1-s])s++;if(p+s>best.p+best.s)best={p,s,o};}
  if(best.p+best.s<6)return`新写了一句：“${line.slice(0,120)}”`;
  const added=line.slice(best.p,line.length-best.s),removed=best.o.slice(best.p,best.o.length-best.s),before=line.slice(Math.max(0,best.p-12),best.p);
  if(!removed)return before?`在“${before}”后加了“${added.slice(0,120)}”`:`在句首加了“${added.slice(0,120)}”`;
  if(!added)return`删去了“${removed.slice(0,120)}”`;
  return`把“${removed.slice(0,60)}”改成“${added.slice(0,120)}”`;
 });
}
