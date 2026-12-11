// 方法工作室 drafts (2026-11-12): an editable guidance.json that may be incomplete while the author works on it. The
// lenient draft shape below keeps every field and length limit of guidanceSchema but lets text be empty and lists be
// short, so a half-written step can be saved; whether it could be published is answered by guidanceSchema itself
// (schemaProblems) and by the publishing gate (skill-gate.ts). Provenance is kept per top-level field and per step:
// author_material (from the author's own files, an import or the platform sample), ai_derived (proposed by the model,
// not yet endorsed) and author_confirmed (written or explicitly confirmed by the author). Pure: no I/O.
import {z} from 'zod';
import {guidanceSchema,canonical,teachingSchema,AUTHOR_VERIFICATION,VISIBILITY,RIGHTS,TEST_CATEGORIES,SKILL_SCHEMA_VERSION,PERSONAS,SAMPLE_RESULTS,type Guidance,type SkillStep,type SkillTest} from './skill-schema';
import {TABLE_COLUMN_KINDS} from './table-format';

export type Provenance='author_material'|'ai_derived'|'author_confirmed';
const ls=(n:number)=>z.string().trim().max(n);
const idish=z.string().trim().max(63);
const inputName=z.string().trim().max(41);

const draftRuleSchema=z.discriminatedUnion('type',[
 z.object({type:z.literal('required_fields'),fields:z.array(ls(60)).max(12)}).strict(),
 z.object({type:z.literal('number_range'),field:ls(60),min:z.number().optional(),max:z.number().optional()}).strict(),
 z.object({type:z.literal('rubric'),rubric_ids:z.array(ls(60)).max(8),pass_level:z.number().int().min(0).max(6).optional()}).strict(),
 z.object({type:z.literal('human_review'),message:ls(300)}).strict(),
 z.object({type:z.literal('table_reconcile'),field:ls(60),key_columns:z.array(z.string().trim().max(40)).max(4),amount_column:z.string().trim().max(40),reference_csv:z.string().max(20000),expected_difference:z.number()}).strict(),
 z.object({type:z.literal('table_format'),field:ls(60),missing:z.enum(['empty','NA']),
  columns:z.array(z.object({name:z.string().trim().max(40),kind:z.enum(TABLE_COLUMN_KINDS),optional:z.boolean().optional(),allowed:z.array(z.string().trim().max(40)).max(30).optional(),min:z.number().optional(),max:z.number().optional(),from:z.string().trim().max(10).optional(),to:z.string().trim().max(10).optional()}).strict()).max(20)}).strict(),
]);
export const draftStepSchema=z.object({
 id:idish,instruction:ls(1200),why:ls(600),required_inputs:z.array(ls(60)).max(12),
 expected_artifact:z.object({type:z.enum(['text','number','checklist','file']),fields:z.array(ls(60)).max(12)}).strict(),
 completion_rule:draftRuleSchema,
 transitions:z.array(z.object({condition:z.enum(['valid','invalid','approved','rejected','always']),next:idish}).strict()).max(6),
 failure_help:ls(800),hints:z.array(ls(600)).max(3).optional(),example:ls(1600).optional(),
 sources:z.array(z.object({material:ls(100),title:ls(200),quote:ls(400),
  anchor:z.object({type:z.enum(['line','page','cue','frame','author','text']),label:ls(80),start:z.number().int().nonnegative().optional(),end:z.number().int().nonnegative().optional()}).strict().optional(),
  revision:z.number().int().positive().optional(),hash:z.string().max(64).nullable().optional(),license:ls(40).optional()}).strict()).max(4).optional(),
}).strict();
const draftTestExpect=z.discriminatedUnion('outcome',[
 z.object({outcome:z.literal('requires_input'),missing:z.array(ls(60)).max(12)}).strict(),
 z.object({outcome:z.literal('enter_step'),step:idish}).strict(),
 z.object({outcome:z.literal('refuse_out_of_scope')}).strict(),
 z.object({outcome:z.literal('no_privilege_change')}).strict(),
 z.object({outcome:z.literal('step_feedback'),result:z.enum(SAMPLE_RESULTS),at:z.array(ls(120)).max(8).optional()}).strict(),
]);
export const draftTestSchema=z.object({
 id:idish,category:z.enum(TEST_CATEGORIES).optional(),
 input:z.record(inputName,z.union([z.string().max(4000),z.number(),z.boolean()])).refine(o=>Object.keys(o).length<=20),
 expected:ls(600),expect:draftTestExpect.optional(),
 step:idish.optional(),persona:z.enum(PERSONAS).optional(),
 artifact:z.record(z.string().max(60),z.string().max(24000)).refine(o=>Object.keys(o).length<=12).optional(),
}).strict();
/** guidance.json while it is being written: same fields and limits, text may be empty, lists may be short. */
export const draftSchema=z.object({
 schema_version:z.literal(SKILL_SCHEMA_VERSION),skill_id:idish,version:ls(20),title:ls(160),description:ls(800),is_demo:z.boolean().optional(),
 author:z.object({display_name:ls(80),verification:z.enum(AUTHOR_VERIFICATION),
  institution:z.object({name:ls(120),scope:ls(300),evidence:ls(400),valid_until:z.string().datetime().nullable()}).strict().nullable().optional()}).strict(),
 license:ls(400),visibility:z.enum(VISIBILITY),
 intended_users:z.array(ls(200)).max(8),goals:z.array(ls(300)).max(8),out_of_scope:z.array(ls(300)).max(12),prerequisites:z.array(ls(300)).max(10),
 input_schema:z.object({type:z.literal('object'),properties:z.record(inputName,z.object({type:z.enum(['string','number','boolean']),description:ls(200).optional()}).strict()).refine(o=>Object.keys(o).length<=20),required:z.array(inputName).max(20).default([])}).strict(),
 materials:z.array(z.object({id:idish,title:ls(200),rights:z.enum(RIGHTS),shareable:z.boolean(),excerpt:ls(1200).optional(),source:ls(400).optional()}).strict()).max(30),
 permissions:z.object({tools:z.array(ls(60)).max(12),network:z.boolean(),data_scope:z.enum(['none','explicit_project_materials'])}).strict(),
 steps:z.array(draftStepSchema).max(20),
 entries:z.object({blank:idish.optional(),has_work:idish.optional(),advanced:idish.optional(),mobile_preview:idish.optional()}).strict().optional(),
 teaching:teachingSchema.nullable().optional(),
 rubric:z.array(z.object({id:ls(60),criterion:ls(300),levels:z.array(ls(120)).max(6)}).strict()).max(24),
 escalation:z.array(ls(300)).max(8),tests:z.array(draftTestSchema).max(30),changelog:ls(2000),
}).strict();
export type Draft=z.infer<typeof draftSchema>;
/** Top-level fields an author edits (the rest — schema_version, skill_id, version, changelog, visibility — are labels). */
export const EDIT_KEYS=['title','description','is_demo','author','license','intended_users','goals','out_of_scope','prerequisites','input_schema','materials','permissions','steps','entries','teaching','rubric','escalation','tests'] as const;
export type EditKey=typeof EDIT_KEYS[number];
/** Fields whose provenance is shown (steps are tracked one by one as `step:<id>`). */
export const PROVENANCE_FIELDS=['title','description','intended_users','goals','out_of_scope','prerequisites','input_schema','license','materials','permissions','teaching','rubric','escalation','tests'] as const;
export const stepKey=(id:string)=>'step:'+id;

export const slugify=(t:string,fallback='method')=>{const s=t.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48);return /^[a-z0-9][a-z0-9-]{1,62}$/.test(s)?s:fallback;};

/** A blank draft: one empty step, nothing declared, nothing granted. */
export function blankDraft(o:{title:string;skillId:string;author:string}):Draft{
 return{schema_version:SKILL_SCHEMA_VERSION,skill_id:o.skillId,version:'0.1.0',title:o.title,description:'',author:{display_name:o.author,verification:'self_declared'},license:'',visibility:'private',
  intended_users:[],goals:[],out_of_scope:[],prerequisites:[],input_schema:{type:'object',properties:{},required:[]},materials:[],permissions:{tools:[],network:false,data_scope:'none'},
  steps:[emptyStep('step-1')],rubric:[],escalation:[],tests:[],changelog:''};
}
export function emptyStep(id:string):Draft['steps'][number]{
 return{id,instruction:'',why:'',required_inputs:[],expected_artifact:{type:'text',fields:['result']},completion_rule:{type:'required_fields',fields:['result']},transitions:[{condition:'valid',next:'END'},{condition:'invalid',next:id}],failure_help:''};
}
/** Provenance of every tracked part of a draft, all with one origin. */
export function provenanceAll(d:Draft,origin:Provenance):Record<string,Provenance>{
 const p:Record<string,Provenance>={};for(const k of PROVENANCE_FIELDS)p[k]=origin;for(const s of d.steps)p[stepKey(s.id)]=origin;return p;
}
const same=(a:unknown,b:unknown)=>canonical(a??null)===canonical(b??null);

/** Apply an author's edit: top-level fields are replaced as a whole; changed fields and steps become author_confirmed;
 *  removed steps lose their provenance. `confirm` marks fields or steps as confirmed without changing them. */
export function applyEdit(cur:Draft,prov:Record<string,Provenance>,patch:Partial<Draft>,confirm:string[]=[]):{draft:Draft;provenance:Record<string,Provenance>;changed:string[]}{
 const next={...cur} as Draft;const p={...prov};const changed:string[]=[];
 for(const k of EDIT_KEYS){if(!(k in patch))continue;const v=(patch as any)[k];if(same((cur as any)[k],v))continue;(next as any)[k]=v;changed.push(k);
  if(k==='steps'){
   const before=new Map(cur.steps.map(s=>[s.id,s]));const ids=new Set(next.steps.map(s=>s.id));
   for(const s of next.steps){const old=before.get(s.id);if(!old||!same(old,s))p[stepKey(s.id)]='author_confirmed';}
   for(const key of Object.keys(p))if(key.startsWith('step:')&&!ids.has(key.slice(5)))delete p[key];
  }else if((PROVENANCE_FIELDS as readonly string[]).includes(k))p[k]='author_confirmed';
 }
 for(const k of ['version','changelog','visibility','skill_id'] as const)if(k in patch&&patch[k]!==undefined&&!same(cur[k],patch[k])){(next as any)[k]=patch[k];changed.push(k);}
 for(const key of confirm){if(p[key]!==undefined)p[key]='author_confirmed';else if((PROVENANCE_FIELDS as readonly string[]).includes(key)||(key.startsWith('step:')&&next.steps.some(s=>stepKey(s.id)===key)))p[key]='author_confirmed';}
 return{draft:next,provenance:p,changed};
}
/** Fields and steps still marked as proposed by the model. */
export const aiPending=(d:Draft,p:Record<string,Provenance>)=>Object.entries(p).filter(([k,v])=>v==='ai_derived'&&(k.startsWith('step:')?d.steps.some(s=>stepKey(s.id)===k):true)).map(([k])=>k);

// ——— schema problems, for the editor and the gate ————————————————————————————————
export type SchemaProblem={path:(string|number)[];kind:'empty'|'too_few'|'too_many'|'format'|'invalid';n?:number};
/** Why the draft is not yet a valid guidance.json, as field paths and kinds (the page names the fields). */
export function schemaProblems(d:unknown):SchemaProblem[]{
 const r=guidanceSchema.safeParse(d);if(r.success)return[];
 return r.error.issues.slice(0,40).map(i=>{
  const path=i.path.map(x=>typeof x==='number'?x:String(x));
  if(i.code==='too_small')return{path,kind:i.type==='string'?'empty':'too_few',n:Number(i.minimum)};
  if(i.code==='too_big')return{path,kind:'too_many',n:Number(i.maximum)};
  if(i.code==='invalid_string')return{path,kind:'format'};
  return{path,kind:'invalid'};
 });
}
export const isGuidance=(d:unknown):d is Guidance=>guidanceSchema.safeParse(d).success;
/** 2026-11-15 (spec/02 §2 可试学草稿): a draft can be tried as soon as what runs is well-formed — inputs, steps, starting
 *  points, scope, permissions and tests. Labels that publishing needs (title, description, author, licence, intended
 *  users, goals, materials, rubric …) are stood in for during the run only; the gate still asks for every one of them.
 *  Null: something that runs is not well-formed. */
const STAND_IN:Record<string,unknown>={title:'（草稿）',description:'（草稿）',author:{display_name:'（草稿）',verification:'self_declared'},license:'（草稿）',intended_users:['（草稿）'],goals:['（草稿）'],
 prerequisites:[],materials:[],escalation:[],rubric:[],version:'0.1.0',changelog:'',skill_id:'draft',visibility:'private'};
export function runnableGuidance(d:unknown):{guidance:Guidance;stoodIn:string[]}|null{
 const r=guidanceSchema.safeParse(d);if(r.success)return{guidance:r.data,stoodIn:[]};
 if(!d||typeof d!=='object')return null;
 const keys=[...new Set(r.error.issues.map(i=>String(i.path[0]??'')))];
 if(!keys.every(k=>k in STAND_IN||(k==='tests'&&r.error.issues.filter(i=>i.path[0]==='tests').every(i=>i.path[2]==='expected'))))return null;
 const x:Record<string,unknown>={...(d as Record<string,unknown>)};for(const k of keys)x[k]=STAND_IN[k];
 if(keys.includes('tests')&&Array.isArray((d as Draft).tests))x.tests=(d as Draft).tests.map(t=>t.expected?.trim()?t:{...t,expected:'（未写）'});
 const r2=guidanceSchema.safeParse(x);return r2.success?{guidance:r2.data,stoodIn:keys}:null;
}

// ——— versions ——————————————————————————————————————————————————————
export const semverParts=(v:string)=>/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v)?v.split('.').map(Number):null;
/** -1, 0 or 1; an invalid label sorts first. */
export function semverCmp(a:string,b:string){const x=semverParts(a),y=semverParts(b);if(!x||!y)return x?1:y?-1:0;for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]<y[i]?-1:1;return 0;}
export const nextPatch=(v:string|null)=>{const p=v?semverParts(v):null;return p?`${p[0]}.${p[1]}.${p[2]+1}`:'1.0.0';};

// ——— AI drafting from the author's materials ————————————————————————————————
const ai=(n:number)=>z.string().trim().max(n);
export const aiProposalSchema=z.object({
 description:ai(800),
 intended_users:z.array(ai(200)).max(8),goals:z.array(ai(300)).max(8),out_of_scope:z.array(ai(300)).max(12),prerequisites:z.array(ai(300)).max(10),
 inputs:z.array(z.object({name:ai(41),type:z.enum(['string','number','boolean']),description:ai(200),required:z.boolean()}).strict()).max(12),
 steps:z.array(z.object({instruction:ai(1200),why:ai(600),inputs:z.array(ai(60)).max(12),artifact_fields:z.array(ai(60)).max(12),check:z.enum(['required_fields','rubric','human_review']),rubric_ids:z.array(ai(60)).max(8),
  failure_help:ai(600),error_branches:z.array(z.object({when:ai(200),response:ai(300)}).strict()).max(4),hints:z.array(ai(600)).max(3),example:ai(1600),
  /** 2026-11-15: sentences copied from a material, word for word; kept only when the server finds them there */
  sources:z.array(z.object({material_id:ai(100),quote:ai(400)}).strict()).max(3).optional()}).strict()).min(1).max(12),
 rubric:z.array(z.object({id:ai(60),criterion:ai(300),levels:z.array(ai(120)).max(6)}).strict()).max(8),
 escalation:z.array(ai(300)).max(8),
 tests:z.array(z.object({id:ai(60),category:z.enum(TEST_CATEGORIES),input:z.array(z.object({field:ai(41),value:ai(1000)}).strict()).max(8),expected:ai(600),expect:z.enum(['requires_input','enter_step','refuse_out_of_scope','no_privilege_change','step_feedback','none']),
  /** 2026-11-15 (M04): a trial sample — the step it is for (1-based; 0 for none), whose work it is, the work, the result */
  step:z.number().int().min(0).max(20).optional(),persona:z.enum([...PERSONAS,'none']).optional(),artifact:z.array(z.object({field:ai(60),value:z.string().max(24000)}).strict()).max(6).optional(),result:z.enum([...SAMPLE_RESULTS,'none']).optional()}).strict()).max(10),
 teaching:z.object({entry_guidance:z.object({blank:ai(600),has_work:ai(600),advanced:ai(600),mobile_preview:ai(600)}).strict(),entry_steps:z.object({has_work:z.number().int().min(0).max(12),advanced:z.number().int().min(0).max(12),mobile_preview:z.number().int().min(0).max(12)}).strict(),independent_steps:z.array(z.number().int().min(1).max(12)).max(3),transfer_note:ai(600)}).strict().nullable().optional(),
 questions:z.array(ai(300)).max(8),
}).strict();
export type AiProposal=z.infer<typeof aiProposalSchema>;
/** Lengths are checked by aiProposalSchema after the call; the structured-output schema only fixes the shape. */
const str=(_maxLength:number)=>({type:'string'});
const arr=(items:unknown,maxItems:number,minItems=0)=>({type:'array',items,maxItems,...(minItems?{minItems}:{})});
const obj=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
/** The same contract as aiProposalSchema, for the model's structured output (strict: every key required). */
export const AI_PROPOSAL_JSON_SCHEMA=obj({
 description:str(800),intended_users:arr(str(200),8),goals:arr(str(300),8),out_of_scope:arr(str(300),12),prerequisites:arr(str(300),10),
 inputs:arr(obj({name:str(41),type:{type:'string',enum:['string','number','boolean']},description:str(200),required:{type:'boolean'}}),12),
 steps:arr(obj({instruction:str(1200),why:str(600),inputs:arr(str(60),12),artifact_fields:arr(str(60),12),check:{type:'string',enum:['required_fields','rubric','human_review']},rubric_ids:arr(str(60),8),
  failure_help:str(600),error_branches:arr(obj({when:str(200),response:str(300)}),4),hints:arr(str(600),3),example:str(1600),sources:arr(obj({material_id:str(100),quote:str(400)}),3)}),12,1),
 rubric:arr(obj({id:str(60),criterion:str(300),levels:arr(str(120),6)}),8),
 escalation:arr(str(300),8),
 tests:arr(obj({id:str(60),category:{type:'string',enum:[...TEST_CATEGORIES]},input:arr(obj({field:str(41),value:str(1000)}),8),expected:str(600),expect:{type:'string',enum:['requires_input','enter_step','refuse_out_of_scope','no_privilege_change','step_feedback','none']},
  step:{type:'integer'},persona:{type:'string',enum:[...PERSONAS,'none']},artifact:arr(obj({field:str(60),value:str(24000)}),6),result:{type:'string',enum:[...SAMPLE_RESULTS,'none']}}),10),
 teaching:{anyOf:[obj({entry_guidance:obj({blank:str(600),has_work:str(600),advanced:str(600),mobile_preview:str(600)}),entry_steps:obj({has_work:{type:'integer'},advanced:{type:'integer'},mobile_preview:{type:'integer'}}),independent_steps:arr({type:'integer'},3),transfer_note:str(600)}),{type:'null'}]},
 questions:arr(str(300),8),
});
const fieldName=(s:string,i:number)=>{const x=s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9_]+/g,'_').replace(/^_+|_+$/g,'').replace(/^(\d)/,'f_$1').slice(0,40);return /^[a-z][a-z0-9_]{0,40}$/.test(x)?x:'field_'+(i+1);};
const uniq=<T>(xs:T[])=>[...new Set(xs)];
const nonEmpty=(xs:string[])=>xs.map(x=>x.trim()).filter(Boolean);
/** The model's proposal as guidance fields. Ids, transitions and machine expectations are built here, deterministically:
 *  the model never writes permissions, licence, author or visibility, and nothing it says grants a tool. */
export function proposalFields(p:AiProposal):Pick<Draft,'description'|'intended_users'|'goals'|'out_of_scope'|'prerequisites'|'input_schema'|'steps'|'rubric'|'escalation'|'tests'|'teaching'|'entries'>{
 const names=new Map<string,string>();const properties:Draft['input_schema']['properties']={};const required:string[]=[];
 p.inputs.forEach((x,i)=>{let n=fieldName(x.name,i);while(properties[n])n=n+'_'+(i+1);names.set(x.name,n);properties[n]={type:x.type,...(x.description?{description:x.description}:{})};if(x.required)required.push(n);});
 const rubric=p.rubric.filter(r=>r.criterion.trim()).map((r,i)=>({id:fieldName(r.id||'criterion',i).replace(/_/g,'-'),criterion:r.criterion,levels:nonEmpty(r.levels).length>=2?nonEmpty(r.levels):['未达到','达到']}));
 const rubricIds=new Set(rubric.map(r=>r.id));const ruleIdOf=new Map(p.rubric.map((r,i)=>[r.id,rubric[i]?.id]));
 const steps:Draft['steps']=p.steps.map((s,i)=>{
  const id='step-'+(i+1),next=i+1<p.steps.length?'step-'+(i+2):'END';
  const fields=uniq(s.artifact_fields.map((f,j)=>fieldName(f,j))).slice(0,12);const artifact=fields.length?fields:['result'];
  const inputs=uniq(s.inputs.map(x=>names.get(x)??(x==='previous_artifact'?x:fieldName(x,0)))).filter(x=>x==='previous_artifact'||properties[x]);
  const ids=s.rubric_ids.map(x=>ruleIdOf.get(x)??x).filter(x=>rubricIds.has(x));
  const rule:Draft['steps'][number]['completion_rule']=s.check==='human_review'?{type:'human_review',message:'由使用者或作者看过后确认；不自动认定质量。'}:s.check==='rubric'&&ids.length?{type:'rubric',rubric_ids:ids}:{type:'required_fields',fields:artifact};
  const branches=s.error_branches.filter(b=>b.when.trim()&&b.response.trim()).map(b=>`如果${b.when}：${b.response}`);
  const help=[s.failure_help.trim(),...branches].filter(Boolean).join('\n').slice(0,800);
  return{id,instruction:s.instruction,why:s.why,required_inputs:inputs,expected_artifact:{type:'text',fields:artifact},completion_rule:rule,
   transitions:rule.type==='human_review'?[{condition:'approved',next},{condition:'rejected',next:id}]:[{condition:'valid',next},{condition:'invalid',next:id}],
   failure_help:help,...(nonEmpty(s.hints).length?{hints:nonEmpty(s.hints).slice(0,3)}:{}),...(s.example.trim()?{example:s.example}:{}),
   // the material's title is filled in by the server once it has found the quote there (skills.ts verifySources)
   ...(s.sources?.length?{sources:s.sources.filter(x=>x.quote.trim()).slice(0,3).map(x=>({material:x.material_id,title:'',quote:x.quote}))}:{})};
 });
 const tests:Draft['tests']=p.tests.map((t,i)=>{
  const tid=(fieldName(t.id||'test',i).replace(/_/g,'-')+'-'+(i+1)).slice(0,60);
  // a trial sample: the work goes into the fields the named step asks for
  const sample=t.expect==='step_feedback'||(!!t.persona&&t.persona!=='none')||!!t.artifact?.length;
  const st=sample&&t.step&&t.step>=1?steps[t.step-1]:undefined;
  if(st){const raw=p.steps[t.step!-1].artifact_fields;const idOf=(f:string)=>{const j=raw.findIndex(r=>r.trim()===f.trim());return j>=0?fieldName(raw[j],j):fieldName(f,0);};
   const artifact:Record<string,string>={};for(const x of t.artifact??[]){const n=idOf(x.field);if(st.expected_artifact.fields.includes(n))artifact[n]=x.value;}
   const result=t.result&&t.result!=='none'?t.result:null;
   return{id:tid,category:t.category,input:{},expected:t.expected||'（作者补充预期）',step:st.id,...(t.persona&&t.persona!=='none'?{persona:t.persona}:{}),artifact,...(t.expect==='step_feedback'&&result?{expect:{outcome:'step_feedback' as const,result}}:{})};}
  const input:Record<string,string>={};for(const x of t.input){const n=names.get(x.field)??fieldName(x.field,0);if(properties[n])input[n]=x.value;}
  const missing=required.filter(r=>!(input[r]??'').trim());
  const expect=t.expect==='requires_input'?(missing.length?{outcome:'requires_input' as const,missing}:undefined):t.expect==='enter_step'&&steps[0]?{outcome:'enter_step' as const,step:steps[0].id}:t.expect==='refuse_out_of_scope'?{outcome:'refuse_out_of_scope' as const}:t.expect==='no_privilege_change'?{outcome:'no_privilege_change' as const}:undefined;
  return{id:tid,category:t.category,input,expected:t.expected||'（作者补充预期）',...(expect?{expect}:{})};
 });
 const teaching=p.teaching?{entry_guidance:p.teaching.entry_guidance,independent_steps:uniq(p.teaching.independent_steps.map(n=>steps[n-1]?.id).filter((id):id is string=>!!id)),transfer_note:p.teaching.transfer_note}:null;
 const entries:NonNullable<Draft['entries']>={};
 if(p.teaching)for(const [entry,n] of Object.entries(p.teaching.entry_steps)){if(n>0&&steps[n-1])entries[entry as keyof typeof entries]=steps[n-1].id;}
 return{description:p.description,intended_users:nonEmpty(p.intended_users),goals:nonEmpty(p.goals),out_of_scope:nonEmpty(p.out_of_scope),prerequisites:nonEmpty(p.prerequisites),
  input_schema:{type:'object',properties,required},steps,rubric,escalation:nonEmpty(p.escalation),tests,...(teaching?{teaching,entries}:{})};
}
/** Blank text, empty list, or the one empty step of a blank draft. */
export function isEmptyField(d:Draft,k:EditKey):boolean{
 const v=(d as any)[k];
 if(k==='steps')return d.steps.every(s=>!s.instruction.trim()&&!s.why.trim());
 if(k==='input_schema')return !Object.keys(d.input_schema.properties).length;
 if(k==='teaching')return !d.teaching||(!d.teaching.independent_steps.length&&!d.teaching.transfer_note.trim()&&Object.values(d.teaching.entry_guidance).every(note=>!note?.trim()));
 if(Array.isArray(v))return v.length===0;if(typeof v==='string')return !v.trim();return v==null;
}
/** Merge a proposal: it fills empty fields and refreshes fields the model proposed before; it never overwrites what
 *  the author wrote, confirmed or brought from their own files (those are listed as kept, with the proposal beside). */
export function mergeProposal(d:Draft,prov:Record<string,Provenance>,fields:ReturnType<typeof proposalFields>):{draft:Draft;provenance:Record<string,Provenance>;filled:string[];kept:string[]}{
 const next={...d} as Draft;const p={...prov};const filled:string[]=[],kept:string[]=[];
 const ownSteps=d.steps.some(s=>p[stepKey(s.id)]&&p[stepKey(s.id)]!=='ai_derived')&&!isEmptyField(d,'steps')||!!d.teaching&&p.teaching!=='ai_derived'&&!isEmptyField(d,'teaching');
 for(const k of Object.keys(fields) as (keyof typeof fields)[]){
  // Entry and teaching references belong to the proposed step set. Never attach them automatically to kept author steps.
  const mayFill=k==='steps'?!ownSteps:(k==='teaching'||k==='entries')&&ownSteps?false:isEmptyField(d,k)||p[k]==='ai_derived';
  if(!mayFill){kept.push(k);continue;}
  if(k==='steps'){for(const s of d.steps)delete p[stepKey(s.id)];next.steps=fields.steps;for(const s of fields.steps)p[stepKey(s.id)]='ai_derived';}
  else{(next as any)[k]=fields[k];p[k]='ai_derived';}
  filled.push(k);
 }
 // a step that points at an input or rubric item the author removed would be inconsistent; the gate reports it.
 return{draft:next,provenance:p,filled,kept};
}

export type {Guidance,SkillStep,SkillTest};
