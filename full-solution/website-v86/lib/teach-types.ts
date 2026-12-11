// 教学制作台 (product C, 2026-11-11): an author's own materials → an editable teaching method (who it is for, what they
// can do at the end, prerequisites, steps with the learner's product, pass standard, worked example, three hint levels and
// "if the learner does X, say Y" branches, limits) → a simulated learner test run (not a real result) or the author walking
// through it as a learner (preview, never counted) → publish a frozen version with an explicit audience → learners run a
// version in 分身指导 and stay on it when a new one appears → where learners got stuck comes back to the author.
// Raw author materials stay with the draft; a published version carries the method and short quotes only.
// Pure: no I/O.
import {z} from 'zod';
import {productId as id,isoAt as at,productRunSchema,productSourceSchema} from './product-types';
import {stepSchema,checkTaskSchema,type CoachStep,type Coaching,type Attempt,progressOf} from './coach-types';
import {contentLanguage,fill,type ContentLang,type Lang} from './i18n/core';

const text=(n:number)=>z.string().trim().max(n);

export const methodContentSchema=z.object({
 // AI-written fields leave room for English (about 3× the characters of the same Chinese), 2026-11-11.
 title:text(240).min(1),learners:text(900),outcome:text(900),prerequisites:z.array(text(600)).max(6),
 steps:z.array(stepSchema).max(8),transfer:checkTaskSchema.nullable(),limits:z.array(text(600)).max(6),
}).strict();
export type MethodContent=z.infer<typeof methodContentSchema>;

export const AUDIENCES={owner:'只给我自己（以学员身份试学）'} as const;
export const simulationSchema=z.object({
 id,persona:z.enum(['new','misconception','skilled']),at,draftVersion:z.number().int().positive(),
 turns:z.array(z.object({stepId:id,learner:text(2400),response:text(2400),hintLevel:z.number().int().min(0).max(3),branchId:id.nullable(),passed:z.boolean()}).strict()).max(24),
 issues:z.array(z.object({stepId:id.nullable(),kind:z.enum(['unclear_task','criteria_ambiguous','missing_branch','hint_gives_answer','step_too_big','other']),text:text(900)}).strict()).max(12),
}).strict();
export type Simulation=z.infer<typeof simulationSchema>;
export const PERSONAS={new:'完全新手',misconception:'带着常见误解的学员',skilled:'已经有基础的学员'} as const;
export const ISSUE_KINDS={unclear_task:'任务说得不清楚',criteria_ambiguous:'通过标准有歧义',missing_branch:'缺少应对这种错误的说法',hint_gives_answer:'提示直接泄露了答案',step_too_big:'这一步跨度太大',other:'其他'} as const;

export const versionRefSchema=z.object({id,number:z.number().int().positive(),hash:z.string().regex(/^[a-f0-9]{64}$/),audience:z.enum(['owner']),note:text(300),publishedAt:at}).strict();
export const methodSchema=z.object({
 id,version:z.number().int().positive(),createdAt:at,updatedAt:at,
 sources:z.array(productSourceSchema).max(6),content:methodContentSchema,
 drafted:z.enum(['empty','ai','author','import']),editedAt:at.nullable(),
 imported:z.object({warnings:z.array(text(300)).max(8)}).strict().nullable(),
 simulations:z.array(simulationSchema).max(10),versions:z.array(versionRefSchema).max(20),
 archived:z.boolean(),runs:z.array(productRunSchema).max(60),
}).strict();
export type TeachMethod=z.infer<typeof methodSchema>;
/** Immutable published snapshot. Raw author materials are not copied; only the method (with its short quotes). */
export const methodVersionSchema=z.object({
 id,methodId:id,number:z.number().int().positive(),hash:z.string().regex(/^[a-f0-9]{64}$/),audience:z.enum(['owner']),note:text(300),publishedAt:at,
 content:methodContentSchema,sourceTitles:z.array(z.object({id,title:text(200)}).strict()).max(6),
}).strict();
export type MethodVersion=z.infer<typeof methodVersionSchema>;

export class TeachRuleError extends Error{code:string;constructor(code:string,message:string){super(message);this.code=code;}}
/** What must hold before a version can be published. */
export function publishProblems(c:MethodContent){
 const out:string[]=[];
 if(!c.steps.length)out.push('还没有任何步骤。');
 if(!c.learners.trim())out.push('写清楚这套方法是给谁用的。');
 if(!c.outcome.trim())out.push('写清楚学完能做成什么。');
 c.steps.forEach((s,i)=>{const n=`第 ${i+1} 步「${s.title}」`;
  if(!s.criteria.length)out.push(n+'没有通过标准。');
  if(!s.hints[2].trim()&&!s.example.trim())out.push(n+'没有示范：学员不会时要能看到完整示范。');
  if(!s.task.trim())out.push(n+'没有写要学员做什么。');});
 return out;
}
/** Stable ids are kept when the author edits; new criteria/branches/steps get ids. */
export function withIds(c:MethodContent,newId:()=>string):MethodContent{
 const fix=<T extends {id:string}>(x:T):T=>({...x,id:/^[\w-]{1,100}$/.test(x.id??'')?x.id:newId()});
 return {...c,steps:c.steps.map(s=>({...fix(s),criteria:s.criteria.map(fix),branches:s.branches.map(fix)})),transfer:c.transfer?{...c.transfer,criteria:c.transfer.criteria.map(fix)}:null};
}

// ---------- learner stuck points back to the author ----------
export type StepStats={stepId:string;title:string;learners:number;attempts:number;firstTryPass:number;passedIndependent:number;passedWithHelp:number;demoViews:number;
 unmet:{criterionId:string;text:string;count:number}[];branches:{branchId:string;when:string;count:number}[]};
export type VersionStats={versionId:string;number:number;learners:number;finished:number;transferPassed:number;steps:StepStats[];shared:{stepTitle:string;note:string;at:string}[]};
/** Aggregate over learner runs of each version. Previews are excluded; submissions are not exposed, only counts and the
 *  notes a learner chose to send to the author. */
export function learnerStats(versions:Pick<MethodVersion,'id'|'number'|'content'>[],coachings:Pick<Coaching,'origin'|'steps'|'progress'|'attempts'>[]):VersionStats[]{
 return versions.map(v=>{
  const runs=coachings.filter(c=>c.origin.kind==='method'&&c.origin.versionId===v.id);
  const steps:StepStats[]=v.content.steps.map(s=>{
   const tries=runs.flatMap(c=>c.attempts.filter(a=>a.target==='step'&&a.stepId===s.id));
   const unmet=new Map<string,number>(),br=new Map<string,number>();
   for(const a of tries){for(const r of a.results)if(!r.met)unmet.set(r.criterionId,(unmet.get(r.criterionId)??0)+1);if(a.branchId)br.set(a.branchId,(br.get(a.branchId)??0)+1);}
   const first=runs.map(c=>c.attempts.find(a=>a.target==='step'&&a.stepId===s.id&&a.verdict!=='pending'&&a.verdict!=='unscored')).filter(Boolean) as Attempt[];
   return {stepId:s.id,title:s.title,learners:runs.filter(c=>progressOf(c,s.id).status!=='not_started').length,attempts:tries.length,firstTryPass:first.filter(a=>a.verdict==='pass').length,
    passedIndependent:runs.filter(c=>progressOf(c,s.id).status==='passed_independent').length,passedWithHelp:runs.filter(c=>progressOf(c,s.id).status==='passed_with_help').length,
    demoViews:runs.filter(c=>progressOf(c,s.id).maxHint>=3).length,
    unmet:[...unmet].map(([criterionId,count])=>({criterionId,text:s.criteria.find(x=>x.id===criterionId)?.text??'',count})).sort((a,b)=>b.count-a.count),
    branches:[...br].map(([branchId,count])=>({branchId,when:s.branches.find(x=>x.id===branchId)?.when??'',count})).sort((a,b)=>b.count-a.count)};
  });
  const shared=runs.flatMap(c=>c.attempts.filter(a=>a.shared).map(a=>({stepTitle:a.target==='step'?v.content.steps.find(s=>s.id===a.stepId)?.title??'某一步':a.target==='transfer'?'独立新任务':'隔段时间再测',note:a.shared!.note,at:a.shared!.at}))).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,30);
  return {versionId:v.id,number:v.number,learners:runs.length,finished:runs.filter(c=>c.steps.length&&c.steps.every(s=>progressOf(c,s.id).status.startsWith('passed'))).length,
   transferPassed:runs.filter(c=>c.attempts.some(a=>a.target==='transfer'&&a.verdict==='pass')).length,steps,shared};
 });
}

// ---------- Agent Skill interop ----------
const yamlLine=(s:string)=>JSON.stringify(String(s).replace(/\s+/g,' ').trim());
const slug=(s:string)=>String(s).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'teaching-method';
/** Marks the SKILL.md file format below for the interface-language check: it is file content, not page text. */
function keep<T>(x:T):T{return x;}
type SkillWords={
 learners:string;outcome:string;prereq:string;how:string;howText:readonly string[];task:string;product:string;criteria:string;hints:string;example:string;branches:string;
 transfer:string;limits:string;unwritten:string;none:string;descOutcome:string;descLearners:string;colon:string;untitledStep:string;importedTitle:string;defaultCriterion:string;
 desc:(title:string,outcome:string,learners:string)=>string;version:(n:number,hash:string)=>string;step:(n:number,title:string)=>string;branch:(when:string,say:string)=>string;
 /** reading: a step heading, its prefix, a mistake line, the sections, and headings that tell the file's language */
 isStep:RegExp;stepPrefix:RegExp;isBranch:RegExp;heading:RegExp;sections:{learners:RegExp;outcome:RegExp;prereq:RegExp;transfer:RegExp;limits:RegExp};
};
/** SKILL.md headings and labels in each interface language (2026-11-11). Chinese is the original form: its output stays
 *  byte-identical and it is read first, as before. A file in any of the three languages is read back. */
const SKILL_WORDS:Record<ContentLang,SkillWords>=keep<Record<ContentLang,SkillWords>>({
 zh:{learners:'适合谁',outcome:'学完能做成什么',prereq:'开始前需要',how:'怎么带',
  howText:['一次只带一步。先请学员自己做；学员要求时才按级给提示：先给方向，再带走一半，最后给完整示范。','不替学员做完。按每一步的通过标准逐条判断，指出依据。'],
  task:'要学员做',product:'学员交出',criteria:'通过标准',hints:'提示（按需逐级给）',example:'示范',branches:'常见错误与说法',transfer:'独立新任务（不给提示）',limits:'不适用与限制',
  unwritten:'（未写）',none:'（无）',descOutcome:'按步骤带学员做成并学会',descLearners:'未写',colon:'：',untitledStep:'这一步',importedTitle:'导入的方法',defaultCriterion:'按这一步的要求完成',
  desc:(t,o,l)=>`${t}：${o}（适合：${l}）`,version:(n,h)=>`版本 v${n} · 内容指纹 ${h}`,step:(n,t)=>`第${n}步 ${t}`,branch:(w,s)=>`如果${w}：${s}`,
  isStep:/^第\s*\d+\s*步/,stepPrefix:/^第\s*\d+\s*步\s*/,isBranch:/^如果(.+?)[：:](.+)$/,heading:/^(?:适合谁|学完能做成什么|开始前需要|怎么带|独立新任务|不适用)/,
  sections:{learners:/适合谁/,outcome:/学完能做成什么/,prereq:/开始前需要/,transfer:/独立新任务/,limits:/不适用|限制/}},
 en:{learners:'Who it is for',outcome:'What learners can do at the end',prereq:'Before you start',how:'How to coach',
  howText:['Coach one step at a time. Ask the learner to try it first; give hints only when the learner asks, one level at a time: first a direction, then half of the way, finally a full worked example.','Do not finish the work for the learner. Judge the work against each pass criterion of the step, one by one, and point to the basis.'],
  task:'Learner does',product:'Learner hands in',criteria:'Pass criteria',hints:'Hints (give one level at a time, only when asked)',example:'Worked example',branches:'Common mistakes and what to say',transfer:'New task on their own (no hints)',limits:'Limits and when not to use',
  unwritten:'(not written)',none:'(none)',descOutcome:'Coach a learner step by step until they can do it on their own',descLearners:'not written',colon:':',untitledStep:'This step',importedTitle:'Imported method',defaultCriterion:'Completes what this step asks',
  desc:(t,o,l)=>`${t}: ${o} (for: ${l})`,version:(n,h)=>`Version v${n} · content fingerprint ${h}`,step:(n,t)=>`Step ${n}: ${t}`,branch:(w,s)=>`If ${w}: ${s}`,
  isStep:/^step\s*\d+/i,stepPrefix:/^step\s*\d+\s*[:：.．\-–—]?\s*/i,isBranch:/^if\s+(.+?)[：:](.+)$/i,heading:/^(?:who (?:it|this) is for|what learners can do|before you start|how to coach|new task|limits)/i,
  sections:{learners:/^(?:who (?:it|this) is for|audience)\b/i,outcome:/^(?:what (?:learners|you) can do|outcomes?\b)/i,prereq:/^(?:before you start|prerequisites?\b)/i,transfer:/^(?:new task|transfer)/i,limits:/^(?:limits|limitations|when not to use)/i}},
 ja:{learners:'対象者',outcome:'学び終えるとできること',prereq:'始める前に必要なこと',how:'教え方',
  howText:['一度に一つのステップだけを教えます。まず学習者に自分でやってもらい、求められたときだけ段階的にヒントを出します：最初は方向だけ、次に半分まで、最後に完全なお手本。','学習者の代わりにやり切らないでください。各ステップの合格基準に沿って一つずつ判断し、根拠を示します。'],
  task:'学習者がすること',product:'学習者が出すもの',criteria:'合格基準',hints:'ヒント（求められたときに一段ずつ）',example:'お手本',branches:'よくある間違いと声かけ',transfer:'応用問題（ヒントなし）',limits:'適用外と制限',
  unwritten:'（未記入）',none:'（なし）',descOutcome:'ステップごとに学習者を導き、自分でできるようにする',descLearners:'未記入',colon:'：',untitledStep:'このステップ',importedTitle:'取り込んだ方法',defaultCriterion:'このステップの要求どおりに仕上げる',
  desc:(t,o,l)=>`${t}：${o}（対象：${l}）`,version:(n,h)=>`バージョン v${n} · 内容のフィンガープリント ${h}`,step:(n,t)=>`ステップ${n}：${t}`,branch:(w,s)=>`もし${w}なら：${s}`,
  isStep:/^(?:ステップ\s*\d+|第\s*\d+\s*(?:ステップ|歩))/,stepPrefix:/^(?:ステップ\s*\d+|第\s*\d+\s*(?:ステップ|歩))\s*[:：.．、\-–—]?\s*/,isBranch:/^もし(.+?)(?:なら)?[：:](.+)$/,heading:/^(?:対象者|学び終えるとできること|始める前に|教え方|応用問題|適用外)/,
  sections:{learners:/^(?:対象者|対象(?!外)|向いている人)/,outcome:/^(?:学び終えるとできること|できるようになること|到達目標)/,prereq:/^(?:始める前に|事前に必要)/,transfer:/^(?:応用問題|新しい課題)/,limits:/^(?:適用外|制限|向かない)/}},
});
const SKILL_LANGS:readonly ContentLang[]=['zh','en','ja'];
const escapeRe=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
/** A published version as a portable SKILL.md. It is a description of the method, not a grant of any tool. Headings are
 *  written in the page's language (Chinese unless asked). */
export function skillMarkdown(v:Pick<MethodVersion,'number'|'content'|'hash'>,lang:Lang='zh'){
 const c=v.content,L:string[]=[],W=SKILL_WORDS[contentLanguage(lang)];
 const bold=(label:string)=>'**'+label+W.colon+'**';
 L.push('---',`name: ${slug(c.title)==='teaching-method'?'teaching-method-v'+v.number:slug(c.title)}`,`description: ${yamlLine(W.desc(c.title,c.outcome||W.descOutcome,c.learners||W.descLearners))}`,'---','');
 L.push(`# ${c.title}`,'',W.version(v.number,v.hash.slice(0,12)),'');
 L.push('## '+W.learners,c.learners||W.unwritten,'','## '+W.outcome,c.outcome||W.unwritten,'');
 if(c.prerequisites.length)L.push('## '+W.prereq,...c.prerequisites.map(p=>'- '+p),'');
 L.push('## '+W.how,...W.howText,'');
 c.steps.forEach((s,i)=>{
  L.push('## '+W.step(i+1,s.title),'',bold(W.task)+' '+s.task);
  if(s.product)L.push(bold(W.product)+' '+s.product);
  L.push('',bold(W.criteria),...s.criteria.map(x=>'- '+x.text));
  L.push('',bold(W.hints),`1. ${s.hints[0]||W.none}`,`2. ${s.hints[1]||W.none}`,`3. ${s.hints[2]||W.none}`);
  if(s.example)L.push('',bold(W.example),s.example);
  if(s.branches.length)L.push('',bold(W.branches),...s.branches.map(b=>'- '+W.branch(b.when,b.say)));
  L.push('');
 });
 if(c.transfer)L.push('## '+W.transfer,c.transfer.task,'',...c.transfer.criteria.map(x=>'- '+x.text),'');
 if(c.limits.length)L.push('## '+W.limits,...c.limits.map(x=>'- '+x),'');
 return L.join('\n');
}
/** SKILL.md → an isolated draft. Tool permissions in the file are ignored (never granted); scripts are not run. Headings
 *  and labels are read in Chinese, English or Japanese; the file's own language is tried first, then the others. */
export function parseSkill(md:string,newId:()=>string):{content:MethodContent;warnings:string[]}{
 const src=String(md??'').replace(/\r\n/g,'\n'),warnings:string[]=[];
 let body=src,name='',description='';
 const fm=src.match(/^---\n([\s\S]*?)\n---\n?/);
 if(fm){body=src.slice(fm[0].length);for(const line of fm[1].split('\n')){const m=line.match(/^([\w-]+):\s*(.*)$/);if(!m)continue;const v=m[2].replace(/^["']|["']$/g,'').trim();
  if(m[1]==='name')name=v;else if(m[1]==='description')description=v;else if(/allowed-tools|tools|permissions/i.test(m[1]))warnings.push(fill('文件里写了 {field}：{value}。这里只把它当文字，不授予任何工具权限。',{field:m[1],value:v.slice(0,80)}));}}
 if(/```(?:bash|sh|python|js|javascript|powershell)/i.test(body))warnings.push('文件里有脚本代码块。导入只保留文字说明，不会运行任何脚本。');
 const sections=[...body.matchAll(/^##\s+(.+)$/gm)].map((m,i,all)=>({title:m[1].trim(),text:body.slice(m.index!+m[0].length,all[i+1]?.index??body.length).trim()}));
 // the file's language: the one most of its step headings and known section headings are written in (Chinese on a tie)
 const score=(l:ContentLang)=>sections.filter(s=>SKILL_WORDS[l].isStep.test(s.title)||SKILL_WORDS[l].heading.test(s.title)).length;
 const fileLang=SKILL_LANGS.reduce<ContentLang>((best,l)=>score(l)>score(best)?l:best,'zh');
 const order=(first:ContentLang)=>[first,...SKILL_LANGS.filter(l=>l!==first)];
 const get=(key:keyof SkillWords['sections'])=>{for(const l of order(fileLang)){const s=sections.find(x=>SKILL_WORDS[l].sections[key].test(x.title));if(s)return s.text;}return '';};
 const bullets=(t:string)=>t.split('\n').map(l=>l.replace(/^\s*(?:[-*]|\d+\.)\s*/,'').trim()).filter(Boolean);
 const fieldIn=(t:string,label:string)=>{const m=t.match(new RegExp(`\\*\\*${escapeRe(label)}[：:]\\*\\*\\s*([^\\n]*)`));return m?m[1].trim():null;};
 const blockIn=(t:string,label:string)=>{const m=t.match(new RegExp(`\\*\\*${escapeRe(label)}[：:]\\*\\*\\s*\\n([\\s\\S]*?)(?=\\n\\*\\*|$)`));return m?m[1].trim():null;};
 type Label='task'|'product'|'criteria'|'hints'|'example'|'branches';
 /** a labelled line or block, in the step's language first; with the language whose label it was found under */
 const labelled=(t:string,label:Label,first:ContentLang,read:(t:string,label:string)=>string|null)=>{for(const l of order(first)){const v=read(t,SKILL_WORDS[l][label]);if(v!==null)return {text:v,lang:l};}return {text:'',lang:first};};
 const stepLangOf=(title:string)=>order(fileLang).find(l=>SKILL_WORDS[l].isStep.test(title));
 const stepSections=sections.filter(s=>stepLangOf(s.title)).slice(0,8);
 const stepLangs=stepSections.map(s=>stepLangOf(s.title)!);
 const steps:CoachStep[]=stepSections.map((s,k)=>{
  const sl=stepLangs[k],W=SKILL_WORDS[sl];
  const hb=labelled(s.text,'hints',sl,blockIn);
  const hints=bullets(hb.text).map(h=>h===SKILL_WORDS[hb.lang].none?'':h);
  const branches:{when:string;say:string}[]=[];
  for(const line of bullets(labelled(s.text,'branches',sl,blockIn).text)){for(const l of order(sl)){const m=line.match(SKILL_WORDS[l].isBranch);if(m){branches.push({when:m[1],say:m[2]});break;}}}
  return {id:newId(),title:s.title.replace(W.stepPrefix,'').slice(0,80)||W.untitledStep,task:(labelled(s.text,'task',sl,fieldIn).text||s.text.split('\n')[0]||'').slice(0,1200),product:labelled(s.text,'product',sl,fieldIn).text.slice(0,300),
   criteria:bullets(labelled(s.text,'criteria',sl,blockIn).text).slice(0,5).map(t=>({id:newId(),text:t.slice(0,200)})),example:labelled(s.text,'example',sl,blockIn).text.slice(0,2000),
   hints:[hints[0]??'',hints[1]??'',hints[2]??''].map(h=>h.slice(0,1500)) as [string,string,string],
   branches:branches.slice(0,6).map(b=>({id:newId(),when:b.when.trim().slice(0,200),say:b.say.trim().slice(0,600)})),sourceRefs:[]};
 });
 const title=(body.match(/^#\s+(.+)$/m)?.[1]??name??'').trim().slice(0,80)||SKILL_WORDS[fileLang].importedTitle;
 if(!steps.length)warnings.push('没有认出分步的结构；原文已作为资料保留，可以让 AI 按资料起草，或自己添加步骤。');
 const tr=get('transfer');
 const content:MethodContent={title,learners:get('learners').slice(0,300),outcome:(get('outcome')||description).slice(0,300),prerequisites:bullets(get('prereq')).slice(0,6).map(x=>x.slice(0,200)),
  steps:steps.map((s,k)=>s.criteria.length?s:{...s,criteria:[{id:newId(),text:SKILL_WORDS[stepLangs[k]].defaultCriterion}]}),
  transfer:tr?{task:tr.split('\n')[0].slice(0,1200),criteria:bullets(tr.split('\n').slice(1).join('\n')).slice(0,5).map(t=>({id:newId(),text:t.slice(0,200)}))}:null,
  limits:bullets(get('limits')).slice(0,6).map(x=>x.slice(0,200))};
 if(content.transfer&&!content.transfer.criteria.length)content.transfer=null;
 return {content,warnings};
}
