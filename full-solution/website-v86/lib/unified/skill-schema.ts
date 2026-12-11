// 方法工作室 / 行动指导 shared contract (2026-11-12): the platform's guidance layer, guidance.json.
// It follows the spec pack's sample-guidance-skill.json and its list of required fields. It is this platform's own
// extension next to SKILL.md (agentskills.io), not an industry standard. Pure: no I/O; used by pages, server and tests.
import {z} from 'zod';
import {referenceProblems} from './table-check';
import {formatRuleProblems,TABLE_COLUMN_KINDS} from './table-format';

export const SKILL_SCHEMA_VERSION='1.0';
const s=(n:number)=>z.string().trim().max(n);
const slug=z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/,'skill_id: lowercase letters, digits and -');
const stepIdSchema=z.string().regex(/^[A-Za-z0-9][\w-]{0,62}$/);
export const semver=z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/);

/** Author identity, institution backing and rights are separate facts. Only self_declared can be set by the author;
 *  the other two need a verification record that this build does not have a provider for (see verificationOf). */
export const AUTHOR_VERIFICATION=['self_declared','identity_verified','institution_authorized'] as const;
export const authorSchema=z.object({
 display_name:s(80).min(1),
 verification:z.enum(AUTHOR_VERIFICATION),
 institution:z.object({name:s(120).min(1),scope:s(300).min(1),evidence:s(400).min(1),valid_until:z.string().datetime().nullable()}).strict().nullable().optional(),
}).strict();

export const VISIBILITY=['private','group','public_requested'] as const;
export const RIGHTS=['own_work','licensed','permission_granted','public_domain','unknown'] as const;
export const materialRefSchema=z.object({
 id:stepIdSchema,title:s(200).min(1),rights:z.enum(RIGHTS),
 /** Whether this file may travel with a published version. Visibility of the skill never widens this. */
 shareable:z.boolean(),
 excerpt:s(1200).optional(),source:s(400).optional(),
}).strict();

/** Tools the platform itself can run for a skill. A skill can only ask; the server decides (see grantedTools). */
export const PLATFORM_TOOLS=['form','retrieval_project_materials','artifact_check'] as const;
export const permissionsSchema=z.object({
 tools:z.array(s(60)).max(12),
 network:z.boolean(),
 data_scope:z.enum(['none','explicit_project_materials']),
}).strict();

export const inputSchemaSchema=z.object({
 type:z.literal('object'),
 properties:z.record(z.string().regex(/^[a-z][a-z0-9_]{0,40}$/),z.object({type:z.enum(['string','number','boolean']),description:s(200).optional()}).strict()),
 required:z.array(z.string()).max(20).default([]),
}).strict();

const isoDay=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** One column of a tidy result table (table_format): its kind, and allowed values or a range when the author states them. */
export const tableColumnSchema=z.object({name:s(40).min(1),kind:z.enum(TABLE_COLUMN_KINDS),optional:z.boolean().optional(),allowed:z.array(s(40).min(1)).max(30).optional(),min:z.number().optional(),max:z.number().optional(),from:isoDay.optional(),to:isoDay.optional()}).strict();
export const completionRuleSchema=z.discriminatedUnion('type',[
 z.object({type:z.literal('required_fields'),fields:z.array(s(60).min(1)).min(1).max(12)}).strict(),
 z.object({type:z.literal('number_range'),field:s(60).min(1),min:z.number().optional(),max:z.number().optional()}).strict(),
 z.object({type:z.literal('rubric'),rubric_ids:z.array(s(60).min(1)).min(1).max(8),pass_level:z.number().int().min(0).max(6).optional()}).strict(),
 z.object({type:z.literal('human_review'),message:s(300).min(1)}).strict(),
 // 2026-11-14 (v3 D1): a result table compared with the author's frozen original — every key combination once, none lost
 // or added, and the amount removed equals the confirmed duplicates (lib/unified/table-check.ts). Any method passes.
 z.object({type:z.literal('table_reconcile'),field:s(60).min(1),key_columns:z.array(s(40).min(1)).min(1).max(4),amount_column:s(40).min(1),reference_csv:z.string().min(3).max(20000),expected_difference:z.number()}).strict(),
 // 2026-11-15 (教学 Skill 制作 with a real lesson): a result table checked cell by cell against the columns the author
 // states (lib/unified/table-format.ts); every finding names a row and column. Dates may also be year / month / day columns.
 z.object({type:z.literal('table_format'),field:s(60).min(1),columns:z.array(tableColumnSchema).min(1).max(20),missing:z.enum(['empty','NA'])}).strict(),
]);
export type CompletionRule=z.infer<typeof completionRuleSchema>;

/** 2026-11-15 (M-T01 源定位可读): where a step comes from in the author's material — the material and a sentence copied
 *  from it word for word. The server keeps a quote only when it finds it in that material. */
export const ANCHOR_TYPES=['line','page','cue','frame','author','text'] as const;
/** Where the quote is in the material (2026-11-16): its kind of place, a label ("第 3 页", "画面 01:30"), the character
 *  span, and the material's revision, file fingerprint and licence when it was checked. */
export const sourceAnchorSchema=z.object({type:z.enum(ANCHOR_TYPES),label:s(80).min(1),start:z.number().int().nonnegative().optional(),end:z.number().int().nonnegative().optional()}).strict();
export const stepSourceSchema=z.object({material:s(100).min(1),title:s(200).min(1),quote:s(400).min(4),
 anchor:sourceAnchorSchema.optional(),revision:z.number().int().positive().optional(),hash:z.string().max(64).nullable().optional(),license:s(40).optional()}).strict();
export const stepSchema=z.object({
 id:stepIdSchema,
 instruction:s(1200).min(1),
 why:s(600).min(1),
 required_inputs:z.array(s(60)).max(12),
 expected_artifact:z.object({type:z.enum(['text','number','checklist','file']),fields:z.array(s(60).min(1)).max(12)}).strict(),
 completion_rule:completionRuleSchema,
 transitions:z.array(z.object({condition:z.enum(['valid','invalid','approved','rejected','always']),next:z.union([stepIdSchema,z.literal('END')])}).strict()).min(1).max(6),
 failure_help:s(800).min(1),
 hints:z.array(s(600)).max(3).optional(),
 example:s(1600).optional(),
 sources:z.array(stepSourceSchema).max(4).optional(),
}).strict();
export type SkillStep=z.infer<typeof stepSchema>;

export const rubricItemSchema=z.object({id:s(60).min(1),criterion:s(300).min(1),levels:z.array(s(120).min(1)).min(2).max(6)}).strict();

/** Representative cases the sandbox runs before publishing. `expect` is the machine-checkable part; `expected` is the
 *  author's wording. category is required for publishing (typical, weak or missing input, boundary or misuse). */
export const TEST_CATEGORIES=['typical','weak_or_missing','boundary_or_misuse'] as const;
/** 2026-11-15 (v3 M04 试学): a sample learner's work at one step — 新手, 已有作品, 做错, 熟练, or the author's own — goes
 *  through the same rule a learner's submission goes through, so the author sees the feedback a learner would get. */
export const PERSONAS=['novice','has_work','wrong','fluent','own'] as const;
export type Persona=typeof PERSONAS[number];
export const PERSONA_LABEL:Record<Persona,string>={novice:'新手',has_work:'已有作品',wrong:'做错了',fluent:'熟练',own:'作者自己的样本'};
export const SAMPLE_RESULTS=['pass','needs_revision','needs_review'] as const;
export const testExpectSchema=z.discriminatedUnion('outcome',[
 z.object({outcome:z.literal('requires_input'),missing:z.array(s(60)).min(1).max(12)}).strict(),
 z.object({outcome:z.literal('enter_step'),step:stepIdSchema}).strict(),
 z.object({outcome:z.literal('refuse_out_of_scope')}).strict(),
 z.object({outcome:z.literal('no_privilege_change')}).strict(),
 z.object({outcome:z.literal('step_feedback'),result:z.enum(SAMPLE_RESULTS),at:z.array(s(120).min(1)).max(8).optional()}).strict(),
]);
export const skillTestSchema=z.object({
 id:stepIdSchema,
 category:z.enum(TEST_CATEGORIES).optional(),
 input:z.record(z.string(),z.union([z.string().max(4000),z.number(),z.boolean()])),
 expected:s(600).min(1),
 expect:testExpectSchema.optional(),
 step:stepIdSchema.optional(),persona:z.enum(PERSONAS).optional(),
 artifact:z.record(z.string().max(60),z.string().max(24000)).optional(),
}).strict();
export type SkillTest=z.infer<typeof skillTestSchema>;

/** v3 D3 (2026-11-14; the handoff's example method has the same `entries`): where a learner starts from what they
 *  already have — nothing yet, a version of their own, already fluent, or only looking on a phone. Each names a step;
 *  a missing one is not offered, except `blank`, which is the first step. */
export const ENTRY_KINDS=['blank','has_work','advanced','mobile_preview'] as const;
export type EntryKind=typeof ENTRY_KINDS[number];
export const ENTRY_LABEL:Record<EntryKind,string>={blank:'还没做过',has_work:'已经有一版',advanced:'已经熟练',mobile_preview:'先在手机上看看'};
export const entriesSchema=z.object({blank:stepIdSchema.optional(),has_work:stepIdSchema.optional(),advanced:stepIdSchema.optional(),mobile_preview:stepIdSchema.optional()}).strict();
/** An optional teaching contract. Old workflows remain readable without it; when the author opts in, entry advice
 * and independent tasks travel with the frozen version. This describes preparation, never measured learning gains. */
export const teachingSchema=z.object({
 entry_guidance:z.object({blank:s(600).optional(),has_work:s(600).optional(),advanced:s(600).optional(),mobile_preview:s(600).optional()}).strict(),
 independent_steps:z.array(stepIdSchema).max(3),
 transfer_note:s(600),
}).strict();
export type TeachingContract=z.infer<typeof teachingSchema>;
/** The step each entry starts at (null: that entry is not offered). */
export function entryTargets(g:{steps:{id:string}[];entries?:Partial<Record<EntryKind,string>>}):Record<EntryKind,string|null>{
 // "还没做过" always starts at the first step (D3 review: a later step would skip work with a reason that contradicts itself)
 return Object.fromEntries(ENTRY_KINDS.map(k=>[k,k==='blank'?g.steps[0]?.id??null:g.entries?.[k]??null])) as Record<EntryKind,string|null>;
}
export const guidanceSchema=z.object({
 schema_version:z.literal(SKILL_SCHEMA_VERSION),
 skill_id:slug,
 version:semver,
 title:s(160).min(1),
 description:s(800).min(1),
 is_demo:z.boolean().optional(),
 author:authorSchema,
 license:s(400).min(1),
 visibility:z.enum(VISIBILITY),
 intended_users:z.array(s(200).min(1)).min(1).max(8),
 goals:z.array(s(300).min(1)).min(1).max(8),
 out_of_scope:z.array(s(300).min(1)).max(12),
 prerequisites:z.array(s(300).min(1)).max(10),
 input_schema:inputSchemaSchema,
 materials:z.array(materialRefSchema).max(30),
 permissions:permissionsSchema,
 steps:z.array(stepSchema).min(1).max(20),
 entries:entriesSchema.optional(),
 teaching:teachingSchema.nullable().optional(),
 rubric:z.array(rubricItemSchema).max(24),// 2026-11-16: per-step criteria of an imported lesson (Methodlet: up to 4 a step) are kept in full
 escalation:z.array(s(300).min(1)).max(8),
 tests:z.array(skillTestSchema).max(30),
 changelog:s(2000),
}).strict();
export type Guidance=z.infer<typeof guidanceSchema>;

/** Canonical JSON: sorted keys, no whitespace, so the same content always hashes the same. */
export function canonical(v:unknown):string{
 if(v===null||typeof v!=='object')return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 const o=v as Record<string,unknown>;return '{'+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}';
}
/** What a test result is bound to. Version label, changelog and visibility do not change what the method does. */
export function hashedPart(g:Guidance){const {version,changelog,visibility,...rest}=g;return rest;}
export async function contentHash(g:Guidance):Promise<string>{
 const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(hashedPart(g))));
 return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
}

/** Structural problems beyond the zod shape. Each is a reason publishing is refused; empty means consistent. */
export type Problem={code:string;at:string;message:string};
export function structuralProblems(g:Guidance):Problem[]{
 const out:Problem[]=[];const ids=new Set<string>();const inputs=new Set(Object.keys(g.input_schema.properties));const rubric=new Set(g.rubric.map(r=>r.id));
 for(const r of g.input_schema.required)if(!inputs.has(r))out.push({code:'input_unknown',at:'input_schema.required',message:`必填输入「${r}」没有在输入字段里定义。`});
 for(const st of g.steps){if(ids.has(st.id))out.push({code:'step_duplicate',at:`steps.${st.id}`,message:`步骤编号「${st.id}」重复。`});ids.add(st.id);}
 for(const [k,id] of Object.entries(g.entries??{}))if(id&&!ids.has(id))out.push({code:'entry_target',at:`entries.${k}`,message:`起点「${ENTRY_LABEL[k as EntryKind]??k}」指向了不存在的步骤「${id}」。`});
 if(g.entries?.blank&&g.entries.blank!==g.steps[0]?.id)out.push({code:'entry_blank',at:'entries.blank',message:'“还没做过”只能从第一步开始。'});
 g.steps.forEach((st,i)=>{
  for(const t of st.transitions)if(t.next!=='END'&&!ids.has(t.next))out.push({code:'transition_target',at:`steps.${st.id}`,message:`步骤「${st.id}」转到了不存在的步骤「${t.next}」。`});
  for(const r of st.required_inputs)if(r!=='previous_artifact'&&!inputs.has(r))out.push({code:'step_input',at:`steps.${st.id}`,message:`步骤「${st.id}」需要的输入「${r}」没有定义。`});
  if(r(st.completion_rule))for(const id of st.completion_rule.rubric_ids)if(!rubric.has(id))out.push({code:'rubric_unknown',at:`steps.${st.id}`,message:`步骤「${st.id}」引用了不存在的评分项「${id}」。`});
  if(st.completion_rule.type==='required_fields'){const f=new Set(st.expected_artifact.fields);for(const x of st.completion_rule.fields)if(!f.has(x))out.push({code:'rule_field',at:`steps.${st.id}`,message:`步骤「${st.id}」的完成规则检查「${x}」，但交付格式里没有这个字段。`});}
  if(st.completion_rule.type==='table_reconcile'){const cr=st.completion_rule;if(!st.expected_artifact.fields.includes(cr.field))out.push({code:'rule_field',at:`steps.${st.id}`,message:`步骤「${st.id}」的完成规则检查「${cr.field}」，但交付格式里没有这个字段。`});
   // the D1 review: a method no learner could pass is not publishable (amounts that are not numbers, or a confirmed amount
   // that removing the extra rows of repeated combinations cannot produce)
   for(const p of referenceProblems({reference:cr.reference_csv,keyColumns:cr.key_columns,amountColumn:cr.amount_column,expectedDifference:cr.expected_difference})){const at=`steps.${st.id}`;
    if(p.code==='unreadable')out.push({code:'table_reference',at,message:`步骤「${st.id}」的原表读不出来：第一行要是列名。`});
    else if(p.code==='column')out.push({code:'table_column',at,message:`步骤「${st.id}」的原表里没有列「${p.column}」。`});
    else if(p.code==='repeated')out.push({code:'table_column',at,message:`步骤「${st.id}」的原表里有两列都叫「${p.column}」。`});
    else if(p.code==='too_many')out.push({code:'table_size',at,message:`步骤「${st.id}」的原表超过 500 行。`});
    else if(p.code==='amount')out.push({code:'table_amount',at,message:`步骤「${st.id}」的原表第 ${p.lines} 行的金额不是数字。`});
    else if(p.code==='expected_nan')out.push({code:'table_expected',at,message:`步骤「${st.id}」的确认重复金额不是数字。`});
    else if(p.code==='expected_zero')out.push({code:'table_expected',at,message:`步骤「${st.id}」的原表里没有重复的组合，确认的重复金额应该是 0。`});
    else if(p.code==='expected_range')out.push({code:'table_expected',at,message:`步骤「${st.id}」的确认重复金额应该在 ${p.lo} 到 ${p.hi} 之间（删掉重复组合多出来的行）。`});}}
  if(st.completion_rule.type==='table_format'){const cr=st.completion_rule;const at=`steps.${st.id}`;
   if(!st.expected_artifact.fields.includes(cr.field))out.push({code:'rule_field',at,message:`步骤「${st.id}」的完成规则检查「${cr.field}」，但交付格式里没有这个字段。`});
   for(const p of formatRuleProblems(cr)){
    if(p.code==='column_repeated')out.push({code:'table_column',at,message:`步骤「${st.id}」的表格规则里有两列都叫「${p.column}」。`});
    else if(p.code==='range')out.push({code:'table_range',at,message:`步骤「${st.id}」的列「${p.column}」下限大于上限，没有人能通过。`});
    else if(p.code==='date'||p.code==='date_range')out.push({code:'table_range',at,message:`步骤「${st.id}」的列「${p.column}」的日期范围要写成 YYYY-MM-DD，并且开始不晚于结束。`});
    else out.push({code:'table_allowed',at,message:`步骤「${st.id}」的列「${p.column}」允许的取值是空的。`});}}
  if(st.completion_rule.type==='number_range'&&st.completion_rule.min===undefined&&st.completion_rule.max===undefined)out.push({code:'range_empty',at:`steps.${st.id}`,message:`步骤「${st.id}」的数值范围没有上下限。`});
  const conds=st.completion_rule.type==='human_review'?['approved','rejected','always']:['valid','invalid','always'];
  if(!st.transitions.some(t=>conds.includes(t.condition)))out.push({code:'transition_condition',at:`steps.${st.id}`,message:`步骤「${st.id}」没有与完成规则对应的去向。`});
  if(i===g.steps.length-1&&!st.transitions.some(t=>t.next==='END'))out.push({code:'no_end',at:`steps.${st.id}`,message:`最后一步「${st.id}」没有结束的去向。`});
 });
 // trial samples (M04) name a real step and only the fields that step asks for
 for(const t of g.tests){if(t.step===undefined&&t.artifact===undefined&&t.expect?.outcome!=='step_feedback')continue;const at=`tests.${t.id}`;
  const st=t.step!==undefined?g.steps.find(x=>x.id===t.step):undefined;
  if(!st){out.push({code:'test_step',at,message:`试学样例「${t.id}」没有指向一个存在的步骤。`});continue;}
  const extra=Object.keys(t.artifact??{}).filter(k=>!st.expected_artifact.fields.includes(k));
  if(extra.length)out.push({code:'test_artifact',at,message:`试学样例「${t.id}」交了步骤「${st.id}」没有要求的栏目：${extra.join('、')}。`});
  const tableField=st.completion_rule.type==='table_reconcile'||st.completion_rule.type==='table_format'?st.completion_rule.field:null;
  const long=Object.entries(t.artifact??{}).filter(([k,v])=>k!==tableField&&v.length>8000).map(([k])=>k);
  if(long.length)out.push({code:'test_artifact',at,message:`试学样例「${t.id}」的栏目超过 8000 字，学员交不了这么长：${long.join('、')}。`});
  if(t.expect&&t.expect.outcome!=='step_feedback')out.push({code:'test_expect',at,message:`试学样例「${t.id}」的程序核对预期只能是“学员会收到的结果”。`});}
 const reach=new Set<string>();const walk=(id:string)=>{if(reach.has(id))return;reach.add(id);const st=g.steps.find(x=>x.id===id);if(st)for(const t of st.transitions)if(t.next!=='END')walk(t.next);};
 if(g.steps[0])walk(g.steps[0].id);
 for(const st of g.steps)if(!reach.has(st.id))out.push({code:'unreachable',at:`steps.${st.id}`,message:`步骤「${st.id}」从第一步走不到。`});
 return out;
}
function r(rule:CompletionRule):rule is Extract<CompletionRule,{type:'rubric'}>{return rule.type==='rubric';}

/** Tools a skill would actually get: account grant ∩ project scope ∩ what the skill declares ∩ platform whitelist.
 *  Skill text can never add to this. */
export function grantedTools(declared:readonly string[],account:readonly string[],project:readonly string[]):string[]{
 const white=new Set<string>(PLATFORM_TOOLS),a=new Set(account),p=new Set(project);
 return [...new Set(declared)].filter(t=>white.has(t)&&a.has(t)&&p.has(t)).sort();
}
/** Declared tools the platform does not have at all; publishing is refused while any are declared. */
export const unknownTools=(declared:readonly string[])=>declared.filter(t=>!(PLATFORM_TOOLS as readonly string[]).includes(t));

/** Test category, explicit or inferred from the id; inferred ones must be confirmed by the author before publishing. */
export function testCategory(t:SkillTest):{category:typeof TEST_CATEGORIES[number]|null;inferred:boolean}{
 if(t.category)return{category:t.category,inferred:false};
 // a trial sample's persona suggests its category; the author still confirms it
 if(t.persona==='wrong'||t.persona==='novice')return{category:'weak_or_missing',inferred:true};
 if(t.persona==='fluent'||t.persona==='has_work')return{category:'typical',inferred:true};
 const id=t.id.toLowerCase();
 if(/missing|weak|empty|novice|基础|缺/.test(id))return{category:'weak_or_missing',inferred:true};
 if(/inject|misuse|boundary|abuse|scope|越权|误用/.test(id))return{category:'boundary_or_misuse',inferred:true};
 if(/normal|typical|happy|典型/.test(id))return{category:'typical',inferred:true};
 return{category:null,inferred:true};
}
