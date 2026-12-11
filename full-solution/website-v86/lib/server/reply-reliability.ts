import {replyEvidenceSchema} from '../reply-evidence-schema';
export {replyEvidenceSchema} from '../reply-evidence-schema';
import {modelGroundingSchema,type GroundingSource} from '../grounding-types';
import {bindGrounding} from './grounding';
import {z} from 'zod';
import type {ReplyBlock,ReplyEvidence,ReplyChecks,ReplySourceSegment,RuntimeCapability} from '../reply-reliability-types';
import {REPLY_NEXT_ACTIONS} from '../reply-reliability-types';
import {fail,sha} from './store';

const identifier=z.string().min(1).max(100).regex(/^[\w-]+$/),hash=z.string().regex(/^[a-f0-9]{64}$/);
const sourceIdentifier=z.string().min(1).max(145).regex(/^[\w-]+$/);
const ids=(max:number,source=false)=>z.array(source?sourceIdentifier:identifier).max(max).refine(values=>new Set(values).size===values.length);
export const replyBlockSchema=z.object({kind:z.enum(['paragraph','code']),text:z.string().min(1).max(20000),sourceIds:ids(4,true),segmentIds:ids(32),grounding:modelGroundingSchema.optional()}).strict();


export function runtimeCapabilityManifest(hasSelectedText:boolean):RuntimeCapability[]{return[
 {id:'text_reply',state:'available',description:'本轮仅生成文字答复；保存、发送和授权由本人明确操作。'},
 {id:'selected_text',state:hasSelectedText?'available':'needs_input',description:'仅核对本轮已经明确提供的文字片段；没有提供的原文保持未知。',nextAction:hasSelectedText?'review_sources':'select_material'},
 {id:'local_pdf_text',state:'manual_action_only',description:'可在本机提取受支持PDF文字并确认页段；不等于读取图表或扫描图像。',nextAction:'select_material'},
 {id:'public_search',state:'manual_action_only',description:'需要本人在独立公开查找入口确认公开关键词；本次普通答复没有执行联网搜索。',nextAction:'open_public_search'},
 {id:'image_understanding',state:'unavailable',description:'图片/截图理解和图表数值提取尚未接通；可请本人粘贴可选取文字或图注。',nextAction:'paste_text'},
 {id:'media_transcription',state:'unavailable',description:'视频或音频转写尚未接通；可使用本人确认的文字转写。',nextAction:'paste_text'},
 {id:'binary_word',state:'manual_action_only',description:'普通答复不能声称已附加文件。本人保留成果版本后，可在成果中的“下载成果文件”选择真正的Word、PDF、可编辑PPT或纯文本；这是本机手动导出，不是模型附件或外部提交。',nextAction:'edit_draft'},
 {id:'scheduled_notification',state:'unavailable',description:'定时提醒和后台通知尚未接通；可提供本人手动设置所需文字。',nextAction:'edit_draft'}
];}

/** Paragraph separation is declared by transport. Code bytes are never unescaped. */
export function renderReplyBlocks(blocks:ReplyBlock[]):{text:string;ranges:{start:number;end:number}[]}{
 let text='';const ranges:{start:number;end:number}[]=[];
 for(const block of blocks){if(text)text+='\n\n';const start=text.length;
  if(block.kind==='paragraph')text+=block.text;
  else {const longest=Math.max(0,...(block.text.match(/`+/g)??[]).map(value=>value.length)),fence='`'.repeat(Math.max(3,longest+1));text+=fence+'\n'+block.text+'\n'+fence;}
  ranges.push({start,end:text.length});
 }
 return{text,ranges};
}

export async function bindReplyEvidence(blocks:ReplyBlock[],nextActions:ReplyEvidence['nextActions'],checks?:ReplyChecks,catalog:GroundingSource[]=[]):Promise<{text:string;evidence:ReplyEvidence}>{
 const grounded=blocks.some(b=>!!b.grounding);if(grounded&&blocks.some(b=>!b.grounding))fail(502,'quote_contract','新旧依据声明不能混在同一回复中。');
 // A quote may name a source that was actually supplied this turn but omitted from the
 // block's own list; record that relationship instead of failing the reply. The catalog
 // only holds supplied text, and the 4-source cap still applies.
 const scoped=(block:ReplyBlock)=>{const out=[...block.sourceIds];for(const q of block.grounding?.quotes??[])if(q.sourceId!==null&&!out.includes(q.sourceId)&&catalog.some(s=>s.id===q.sourceId)&&out.length<4)out.push(q.sourceId);return out;};
 const rendered=renderReplyBlocks(blocks),evidence:ReplyEvidence={version:grounded?2:1,contract:grounded?'blocks_v4':'blocks_v3',blocks:await Promise.all(blocks.map(async(block,index)=>{let sourceIds=scoped(block);const grounding=block.grounding?await bindGrounding(block.grounding,sourceIds,catalog):undefined;
  for(const q of grounding?.quotes??[])if(q.sourceId!==null&&!sourceIds.includes(q.sourceId)){if(sourceIds.length>=4)fail(502,'quote_out_of_scope','引用原句不在本轮实际供给的正文中，回复未保存。');sourceIds=[...sourceIds,q.sourceId];}
  return{...rendered.ranges[index],kind:block.kind,textHash:await sha(rendered.text.slice(rendered.ranges[index].start,rendered.ranges[index].end)),sourceIds,segmentIds:[...block.segmentIds],...(grounding?{grounding}:{})};})),nextActions:[...nextActions],...(checks?{checks}:{})};
 if(!replyEvidenceSchema.safeParse(evidence).success)fail(502,'quote_contract','原句依据数量或结构超过本轮限制，未保存。');return{text:rendered.text,evidence};
}

export async function validateReplyEvidence(evidence:unknown,line:string):Promise<void>{
 const parsed=replyEvidenceSchema.safeParse(evidence);if(!parsed.success)fail(400,'reply_evidence','回复段落证据格式不完整，尚未采用。');
 let end=0;for(const [index,block]of parsed.data.blocks.entries()){
  if(block.start!==(index?end+2:0)||block.end<=block.start||block.end>line.length||index&&line.slice(end,block.start)!=='\n\n'||await sha(line.slice(block.start,block.end))!==block.textHash)fail(400,'reply_evidence','回复段落范围或原文摘要不匹配，尚未采用。');
  end=block.end;
 }if(end!==line.length)fail(400,'reply_evidence','回复有未绑定的额外文字，尚未采用。');
}

export function validateReplySegments(blocks:ReplyBlock[],sourceIds:string[],segments:ReplySourceSegment[]=[]):void{
 const allowed=new Set(sourceIds),map=new Map(segments.map(segment=>[segment.id,segment]));
 for(const block of blocks){for(const id of block.sourceIds)if(!allowed.has(id))fail(502,'source_out_of_scope','回复引用了本轮未供给的来源，未提交文字。');
  for(const id of block.segmentIds){const segment=map.get(id);if(!segment||!allowed.has(segment.sourceId)||!block.sourceIds.includes(segment.sourceId))fail(502,'segment_out_of_scope','回复引用的页段不在本轮已供给范围，未提交文字；没有采用模型自造的页码。');}
 }
}

// A revision written in English or Japanese (2026-11-11) keeps a condition in its own words. These patterns only widen
// what the reply may say; what counts as a condition in the owner's words, and every Chinese pattern, is unchanged.
const REPLY_UNDECIDED_WIDE=/(?:n['’]t (?:yet )?decided|not (?:yet )?(?:made|reached) (?:a|any|the|their|my|your) (?:final )?decision|\byet to decide|still (?:deciding|weighing|thinking)|\bweighing\b|undetermined|not (?:yet )?(?:settled|final)|決めていな|決めていません|決まっていな|決まっていません|迷って|未決|まだ決|保留)/i;
/** Reply-side units: English abbreviations and periods, Japanese durations, before the shared normalization. */
const WIDE_UNITS:[RegExp,string][]=[
 [/(\d)\s*週間/g,'$1周'],[/(\d)\s*日間/g,'$1天'],[/(\d)\s*分間/g,'$1分钟'],[/(\d)\s*(?:ヶ月|カ月|ケ月|か月)/g,'$1个月'],
 [/(最大|上限|最長|多くても)(で)?\s*(\d+(?:\.\d+)?)\s*分(?!钟)/g,'$1$2$3分钟'],[/(\d)\s*分(?=\s*(?:以内|まで|以下|程度|ほど))/g,'$1分钟'],
 [/毎日|1日(?:あたり|に)/g,'每天'],[/毎月|1か月あたり|月あたり/g,'每月'],[/毎年|1年あたり/g,'每年'],
 [/\b(?:each|every|per|a|\/)\s*week\b|\/\s*wk\b/g,'每周'],[/\b(?:each|every|per)\s*day\b|\/\s*day\b/g,'每天'],
 [/\b(?:per|a|each|every)\s*month\b|\bmonthly\b|\/\s*month\b/g,'每月'],[/\b(?:per|a|each|every)\s*year\b|\byearly\b|\bannually\b/g,'每年'],
 [/\bhrs?\b/g,'小时'],[/\bmins?\b/g,'分钟']
];
const widePrefix=(number:string,unit:string)=>new RegExp('(?:(?:a\\s+)?max(?:imum)?(?:\\s+of)?|not\\s+more\\s+than|not\\s+(?:to\\s+)?exceed(?:ing)?|capped\\s+at|limited\\s+to|(?:a\\s+)?limit\\s+of|within|no\\s+longer\\s+than|上限|最長|多くても|せいぜい)\\s*(?:(?:每周|每天|每月|每年)\\s*)?'+number+'\\s*'+unit,'i');
const wideSuffix=(number:string,unit:string)=>new RegExp(number+'\\s*'+unit+'\\s*(?:(?:每周|每天|每月|每年)\\s*)?(?:以内|まで|以下|を超えない|を上限|が上限|or\\s+less|or\\s+fewer|at\\s+(?:the\\s+)?most|max(?:imum)?\\b|tops\\b)','i');
const REPLY_NO_WEEKEND_WIDE=/(?:\b(?:no|not|never|without|excluding|except|can['’]t|cannot|won['’]t|will not|don['’]t|do not|doesn['’]t|does not|unable to|refuses? to|declines? to|isn['’]t|aren['’]t)\s+(?:(?!problem|issue|worr)[\w-]+\s+){0,3}(?:on\s+|at\s+|over\s+)?weekends?|weekends?\b.{0,30}(?:unavailable|not available|not possible|off[- ]limits|off the table|excluded|ruled out|not an option|stay free|kept free|are free)|weekdays?\s+only|only\s+(?:on\s+)?weekdays?|(?:週末|土日|土曜|日曜)(?:は|の|に|も)?.{0,16}(?:できません|できない|不可|受け付け(?:ません|ない)|受けません|受けない|働けません|働けない|入れません|入れない|対応(?:しません|できません|しない|できない)|しません|しない|避け|除|なし|無し|お断り|休み)|平日のみ|平日だけ)/i;
const REPLY_NO_NIGHT_WIDE=/(?:\bno\s+(?:night\s+shifts?|overnight|nights)\b|\b(?:not|never|without|excluding|can['’]t|cannot|won['’]t|will not|don['’]t|do not|doesn['’]t|does not|unable to|refuses? to)\s+(?:(?!problem|issue|worr)[\w-]+\s+){0,3}(?:night\s+shifts?|nights|overnight)|night\s+shifts?\b.{0,30}(?:unavailable|not available|not possible|off[- ]limits|excluded|ruled out|not an option)|day\s+shifts?\s+only|only\s+day\s+shifts?|夜勤.{0,16}(?:できません|できない|不可|受け付け(?:ません|ない)|受けません|受けない|しません|しない|避け|除|なし|無し|お断り)|日勤のみ|日勤だけ)/i;
/** These are narrow, explicit phrase/number checks, not a semantic truth judge. */
export function checkRevisionFidelity(reply:string,revision:unknown):ReplyChecks|undefined{
 if(!revision||typeof revision!=='object')return;
 const value=revision as {ownerInputs?:{spans?:{text?:string}[]}[];requestSpans?:{text?:string}[];targets?:{text?:string;manuscript?:{editor?:string}}[];priorTargets?:{text?:string;manuscript?:{editor?:string}}[]};
 // A specifically chosen saved manuscript may contain the owner's later edit.
 // Its explicit text can supersede older draft conditions for this task; it
 // is still a draft, not independent verification or a permanent memory.
 const selected=[...(value.priorTargets??[]),...(value.targets??[])].filter(target=>target.manuscript&&target.manuscript.editor!=='original').map(target=>target.text??''),original=(value.ownerInputs??[]).flatMap(input=>input.spans??[]).map(span=>span.text??'').join('\n'),current=[...selected,...(value.requestSpans??[]).map(span=>span.text??'')].join('\n');
 if(!original)return;
 let checked=0;
 const mismatch=(message:string)=>fail(502,'reply_condition_mismatch',message+' 这次改稿没有作为完成结果保存；原输入与原始条件保留。规则检查不是完整语义认证。');
 const undecided=/(?:未决定|尚未确定|还没(?:有)?决定|还没(?:有)?确定|尚未(?:做出?)?决定|没有决定|没决定|undecided|not (?:yet )?decided)/i;
 if(undecided.test(original)&&!/(?:现在|已经|现已).{0,4}(?:决定|确定)|(?:now|have)\s+decided/i.test(current)){checked++;if(!/(?:考虑|検討|未定|未决定|尚未确定|还没(?:有)?决定|还没(?:有)?确定|尚未(?:做出?)?决定|没有决定|没决定|consider|undecid|not decided|not yet decided)/i.test(reply)&&!REPLY_UNDECIDED_WIDE.test(reply))mismatch('改稿遗漏了原文的“尚未决定”状态。');}
 const normalize=(text:string,wide=false)=>{let value=text.toLowerCase();for(const [from,to]of Object.entries({one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9',ten:'10'}))value=value.replace(new RegExp('\\b'+from+'\\b','g'),to);for(const [from,to]of Object.entries({'一':'1','二':'2','三':'3','四':'4','五':'5','六':'6','七':'7','八':'8','九':'9','十':'10'}))value=value.replace(new RegExp(from+'(?=\\s*(?:小时|時間|分钟|分|天|日|周|週|个月|か月|年))','g'),to);if(wide)for(const [pattern,to]of WIDE_UNITS)value=value.replace(pattern,to);return value.replace(/per week|a week|weekly|週(?:に)?/g,'每周').replace(/per day|a day|daily/g,'每天').replace(/hours?|時間/g,'小时').replace(/minutes?/g,'分钟').replace(/days?/g,'天').replace(/weeks?/g,'周').replace(/months?|か月/g,'个月').replace(/years?/g,'年');};
 const maxima=new Map<string,{number:string;unit:string;period:string}>();
 for(const raw of [original,current]){const text=normalize(raw);for(const match of text.matchAll(/(?:最多|不超过|上限(?:为)?|at most|no more than|up to|最大(?:で)?)\s*(?:(每周|每天|每月|每年)\s*)?(?:投入|花费?|用于?|学习|工作|安排)?\s*(\d+(?:\.\d+)?)\s*(小时|分钟|天|周|个月|年)/gi)){const unit=match[3],near=text.slice(Math.max(0,match.index!-8),match.index!+match[0].length+9),period=match[1]??near.match(/每周|每天|每月|每年/)?.[0]??'';maxima.set(unit,{number:match[2],unit,period});}}
 const normalizedReply=normalize(reply,true);
 for(const {number,unit,period}of maxima.values()){checked++;const prefix=new RegExp('(?:最多|不超过|上限(?:为)?|at most|no more than|up to|最大(?:で)?)\\s*(?:(?:每周|每天|每月|每年)\\s*)?(?:投入|花费?|用于?|学习|工作|安排)?\\s*'+number+'\\s*'+unit,'i'),suffix=new RegExp(number+'\\s*'+unit+'\\s*(?:以内|まで|以下)','i');if(!(prefix.test(normalizedReply)||suffix.test(normalizedReply)||widePrefix(number,unit).test(normalizedReply)||wideSuffix(number,unit).test(normalizedReply))||period&&!normalizedReply.includes(period))mismatch('改稿没有保留原文明确的数量或时间上限。');}
 for(const object of ['周末','夜班'])if(new RegExp('(?:不接受|不能接受|不安排|拒绝)'+object).test(original)&&!new RegExp('(?:现在|改为|可以|愿意).{0,4}接受'+object).test(current)){checked++;const pattern=object==='周末'?/(?:不接受|不能接受|不安排|拒绝|不接|不做|不在)周末|周末.{0,8}(?:不接受|不可以|不可|不能|不接)|週末.{0,12}(?:できません|不可|受け付けません)|no\s+weekends?|cannot.{0,20}weekends?|weekends?.{0,20}(?:unavailable|not available|not possible)/i:/(?:不接受|不能接受|不安排|拒绝)夜班|夜班.{0,8}(?:不接受|不可以|不可|不能)|no\s+night\s+shifts|cannot.{0,20}night\s+shifts/i;if(!pattern.test(reply)&&!(object==='周末'?REPLY_NO_WEEKEND_WIDE:REPLY_NO_NIGHT_WIDE).test(reply))mismatch('改稿遗漏或弱化了“不接受'+object+'”的明确条件。');}
 const source=original+'\n'+current;
 for(const unsupported of ['时间灵活','随时可以上班','可以随时上班','独立带领项目'])if(reply.split(/[。！？!\n]+/).some(clause=>clause.includes(unsupported)&&!/(?:不能|不要|未提供|并非|没有依据)/.test(clause))&&!source.includes(unsupported)){checked++;mismatch('改稿新增了原始表达没有提供的“'+unsupported+'”。');}
 if(/(?:没有|尚无|未有|从未).{0,8}独立.{0,8}项目/.test(original)&&!/(?:现在|已|已经).{0,8}独立.{0,8}项目/.test(current)){for(const clause of reply.split(/[。！？!\n]+/)){if(/独立(?:带|带领|负责|主持|完成).{0,8}项目|independently.{0,12}(?:led|managed|completed).{0,12}project/i.test(clause)&&!/(?:没有|未|不曾|从未|尚无|缺少|无.{0,4}经验|not |never|no experience)/i.test(clause)&&!/(?:n't\b|n’t\b|\bwithout\b|\black(?:s|ed|ing)?\b|\byet to\b|\bno (?:prior|previous)\b)/i.test(clause)){checked++;mismatch('改稿新增了与原文不符的独立项目经历。');}}}
 return{version:1,kind:'deterministic',checkedConstraints:checked,coverage:'explicit_revision_patterns_only',semanticVerification:'not_performed'};
}

/** A clause that states a limitation in English or Japanese wording (2026-11-11). */
const CLAUSE_LIMITATION_WIDE=/(?:\b(?:isn['’]t|aren['’]t|wasn['’]t|haven['’]t|hasn['’]t|didn['’]t|don['’]t|doesn['’]t|can['’]t|won['’]t|unable|unavailable)\b|\bnot (?:yet )?(?:able|possible|included|provided|attached|shared|received|set up|connected|supported|available)\b|\bno access\b|できません|できない|未対応|対応していません|ありません|使えません)/i;
/** Reject direct unsupported execution promises; quotations/limitations stay readable. */
export function checkCapabilityPromises(reply:string):void{
 // English sentences end with ". " (2026-11-11): split there too, so a limitation in one sentence does not hide a promise in the next.
 const clauses=reply.split(/[。！？!?\n]+|(?<=[A-Za-z0-9)"'’”])\.(?=\s|$)/);
 const promises=[
  {topic:/(?:截图|图片|图像|照片|screenshot|image|photo)/i,verb:/(?:我(?:就|将|会|能|可以)|之后(?:就|我)|即可|就能).{0,24}(?:提取|读取|识别|看懂|解析|分析|extract|read|recogniz)|(?:I (?:can|will)).{0,24}(?:extract|read|analy[sz])|(?:发|传|上传|贴|拍).{0,8}(?:给|到)我.{0,16}(?:看|读|识别|分析|检查|核对)|(?:我|让我)(?:帮你|来)(?:看|读|识别|分析|检查)(?:一下|一眼)?.{0,6}(?:截图|图片|照片)|(?:send|upload|share)(?: me)?.{0,24}(?:and|so) I(?:'ll| will| can)? (?:look|check|review|read)/i,except:/(?:文字|文本|图注|可选取|粘贴|\btext\b|caption)/i},
  {topic:/(?:提醒|定时通知|reminder|notification)/i,verb:/(?:已(?:经)?(?:设置|安排|创建)|到时.{0,10}(?:我会|会自动)|我会.{0,12}(?:提醒|通知)|I (?:have scheduled|will remind))/i},
  {topic:/(?:Word|docx|PPTX?|PowerPoint|PDF|二进制附件)/i,verb:/(?:已经|已为你|我已|现已).{0,12}(?:生成|附上|上传|创建)|(?:attached|created|generated).{0,12}(?:Word|docx|PPTX?|PowerPoint|PDF)/i}
 ];
 // Skip clauses that state a limitation. A bare "没有" (e.g. "没有问题") is not a limitation.
 for(const clause of clauses){if(/(?:不能|不可|无法|尚未|未接通|没有(?:接通|这(?:项|个|种)?|图片|截图|识别|读取|提取|能力|功能|办法|工具|权限)|不支持|并未|not (?:available|supported|connected)|cannot|can't|won't|do not|does not)/i.test(clause)||CLAUSE_LIMITATION_WIDE.test(clause))continue;
  if(promises.some(rule=>rule.topic.test(clause)&&rule.verb.test(clause)&&!('except' in rule&&rule.except?.test(clause))))fail(502,'reply_capability_mismatch','回复承诺了当前未接通的图片理解、附件或提醒能力，未作为完成结果保存。请使用已提供文字或手动可执行的入口；这项检查不是所有正文承诺的语义认证。');
 }
}
