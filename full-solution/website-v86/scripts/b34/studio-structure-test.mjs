// 方法工作室 (2026-11-12 续十): steps from a material's own structure, no AI; and the install lines of a published
// repository. Real /api/v2 handler with an in-memory database; no model is injected, so any AI call would fail.
//  - The document's own step headings, the numbered list or sub-headings under a steps section, or else the first
//    numbered list become steps; code blocks and licence/reference sections are ignored; goals, prerequisites and limits
//    are read from their sections; why / hand-in / done stay for the author (listed as questions); at most 12 steps.
//  - Merge rule: only empty fields are filled, marked as coming from the author's material; a second run and a later AI
//    proposal keep them; the author's own steps are never overwritten.
//  - Refusals: no structure, an unread material, a stale version, another account. No model call, no ledger entry.
//  - README: Claude Code (in session and terminal), WorkBuddy upload path, .agents/skills for Codex / Copilot / Cursor /
//    Gemini CLI, and the Gemini CLI install command with the skill's sub-path.
import assert from 'node:assert/strict';
import {createUnifiedHost} from './unified-host.mjs';
const S=await import('../../lib/unified/skill-structure.ts');
const D=await import('../../lib/unified/skill-draft.ts');
const R=await import('../../lib/unified/skill-repo.ts');

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};

// ——— the parser ————————————————————————————————————————————————————————————
const LEARNX=`---
name: learn-x
description: >
  Teach any topic one step at a time,
  checking understanding before moving on.
license: MIT
---
# Learn X

## Goals
- Explain the core idea in your own words
- Solve one new problem alone

## Prerequisites
- A topic you want to learn

## Workflow
### Step 1: Assess what the learner knows
Ask two short questions before teaching anything.
- Keep questions open
- Do not quiz on trivia

### Step 2: Teach one idea
Use **one** example from the learner's own field.

### Step 3: Check with a new problem
The learner solves it without help.

## Don't
- Do not give the full answer at once

## License
1. MIT
2. See LICENSE.txt
`;
const a=S.structureProposal(LEARNX);
eq(a.source,'step_headings');eq(a.steps,3);
eq(a.proposal.steps.map(s=>s.instruction),['Assess what the learner knows','Teach one idea','Check with a new problem'],'the “Step n:” prefix is removed');
eq(a.proposal.steps[0].why,'Ask two short questions before teaching anything.','the paragraph under a step heading');eq(a.proposal.steps[0].hints,['Keep questions open','Do not quiz on trivia'],'its bullets as hints');
eq(a.proposal.steps[1].why,'Use one example from the learner\'s own field.','markdown marks removed');
eq(a.proposal.description,'Teach any topic one step at a time, checking understanding before moving on.','folded front-matter description');
eq(a.proposal.goals,['Explain the core idea in your own words','Solve one new problem alone']);eq(a.proposal.prerequisites,['A topic you want to learn']);eq(a.proposal.out_of_scope,['Do not give the full answer at once']);
ok(a.proposal.steps.every(s=>s.check==='required_fields'&&!s.artifact_fields.length),'it does not invent what to hand in');
eq(a.proposal.tests,[],'no tests invented');ok(a.proposal.questions.some(q=>/怎样算完成/.test(q))&&a.proposal.questions.some(q=>/三条测试/.test(q)),'what is left is listed');
ok(D.aiProposalSchema.safeParse(a.proposal).success,'same shape as an AI proposal');

const HANDOUT=`# 统计入门讲义

\`\`\`
1. 这是代码块里的编号，不是步骤
2. 也不是
\`\`\`

## 学习步骤
1. 读第一章，划出三个概念
   - 只划定义
2. 用自己的话写出每个概念
3. 做课后第 1 题

## 参考
1. 某教材
2. 某网站
`;
const b=S.structureProposal(HANDOUT);eq(b.source,'steps_section_list');eq(b.proposal.steps.map(s=>s.instruction),['读第一章，划出三个概念','用自己的话写出每个概念','做课后第 1 题'],'the list under 学习步骤');
eq(b.proposal.steps[0].hints,['只划定义'],'sub-items as hints');
const c=S.structureProposal('# 写作课\n\n## 流程\n\n### 准备\n先读范文。\n\n### 练习\n写一段 200 字。\n\n### 修改\n按标准改一遍。\n');
eq(c.source,'steps_section_headings');eq(c.proposal.steps.map(s=>[s.instruction,s.why]),[['准备','先读范文。'],['练习','写一段 200 字。'],['修改','按标准改一遍。']]);
const d=S.structureProposal('# 讲义\n\n先说明背景。\n\n1. 第一件事\n2. 第二件事\n\n结尾。\n');eq(d.source,'first_numbered_list');eq(d.steps,2);
eq(S.structureProposal('# 只有正文\n\n这一份资料没有步骤，只有一段说明。\n\n- 一个要点\n'),null,'no structure → nothing');
eq(S.structureProposal('## License\n1. MIT\n2. Apache\n'),null,'a licence list is not steps');
const many=S.structureProposal('## Steps\n'+Array.from({length:15},(_,i)=>`${i+1}. 第 ${i+1} 件事`).join('\n'));eq(many.steps,12,'at most 12');ok(many.proposal.questions.some(q=>/超过 12 步/.test(q)),'and says so');
eq(S.structureProposal('## 手順\n1. 読む\n2. 書く\n').steps,2,'Japanese section name');
// sections about installing or licensing are not the method's steps (review 2026-11-12)
{const x=S.structureProposal('# 工具\n\n## 安装步骤\n1. 下载安装包\n2. 双击运行\n\n## 学习步骤\n1. 读第一章\n2. 做练习\n');eq(x.proposal.steps.map(s=>s.instruction),['读第一章','做练习'],'an 安装步骤 list is skipped');}
{const x=S.structureProposal('## Installation steps\n1. npm i\n2. npm start\n\n## Workflow\n1. Ask\n2. Teach\n');eq(x.proposal.steps.map(s=>s.instruction),['Ask','Teach'],'English install steps are skipped');}
eq(S.structureProposal('## 1. 简介\n说明。\n## 2. 安装\n装上。\n## 3. 许可\nMIT\n'),null,'numbered intro / install / licence headings are not steps');
{const x=S.structureProposal('## 第一阶段：准备\n先读。\n## 第二阶段：练习\n再写。\n');eq(x.proposal.steps.map(s=>s.instruction),['准备','练习'],'第一阶段 is stripped whole');}
{const x=S.structureProposal('## 1. 背景\n## 2. 方法\n\n## 步骤\n1. 甲\n2. 乙\n');eq(x.proposal.steps.map(s=>s.instruction),['甲','乙'],'an explicit steps section wins over numbered headings');}
{const x=S.structureProposal('## Usage\n1. run a\n2. run b\n\n## Steps\n1. Read\n2. Write\n');eq(x.proposal.steps.map(s=>s.instruction),['Read','Write'],'a usage list is not taken as the steps');}

// a later AI proposal keeps steps that came from the author's material
{const draft=D.blankDraft({title:'x',skillId:'x',author:'a'});const f=D.proposalFields(a.proposal);const m=D.mergeProposal(draft,{},f);
 const prov={...m.provenance};for(const st of m.draft.steps)prov[D.stepKey(st.id)]='author_material';
 const again=D.mergeProposal(m.draft,prov,D.proposalFields(b.proposal));ok(again.kept.includes('steps'),'steps from the author’s material are not overwritten by a later proposal');}

// ——— the route ————————————————————————————————————————————————————————————
const h=await createUnifiedHost({owner:'st-a'});globalThis.__pk=0;
try{
 const upload=async(name,text,owner)=>{const bytes=new TextEncoder().encode(text);const up=await h.ok('POST','/materials/upload-url',{filename:name,size:bytes.length,license:'licensed'},{owner});
  await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),bytes,{owner});await h.ok('POST',`/materials/${up.material.id}/process`,{},{idem:'parse-key-'+(++globalThis.__pk),owner});await h.drain(50);return up.material.id;};
 const m1=await upload('SKILL.md',LEARNX),m2=await upload('说明.md','# 只有正文\n\n没有步骤。');
 const bytes=new TextEncoder().encode('# 未读取');const raw=await h.ok('POST','/materials/upload-url',{filename:'未读取.md',size:bytes.length,license:'own_work'});
 const made=await h.ok('POST','/skills/drafts',{title:'一步一步学',from:'blank'},{idem:'st-draft-1'});const sid=made.skillId;
 let sk=(await h.ok('GET','/skills/'+sid)).skill;
 eq(await code(h.ok('POST',`/skills/${sid}/structure-draft`,{version:sk.version,materialId:m2})),'VALIDATION_FAILED','no structure → refused');
 eq(await code(h.ok('POST',`/skills/${sid}/structure-draft`,{version:sk.version,materialId:raw.material.id})),'STATE_CONFLICT','an unread material is refused');
 eq(await code(h.ok('POST',`/skills/${sid}/structure-draft`,{version:sk.version+5,materialId:m1})),'VERSION_CONFLICT','a stale version is refused');
 eq(await code(h.ok('POST',`/skills/${sid}/structure-draft`,{version:sk.version,materialId:m1},{owner:'st-b'})),'NOT_FOUND','another account cannot');
 const r1=await h.ok('POST',`/skills/${sid}/structure-draft`,{version:sk.version,materialId:m1});
 eq(r1.steps,3);ok(r1.filled.includes('steps')&&r1.filled.includes('goals')&&r1.filled.includes('description'),'empty fields filled');eq(r1.source,'step_headings');eq(r1.material.id,m1);
 sk=(await h.ok('GET','/skills/'+sid)).skill;
 eq(sk.draft.steps.map(s=>s.instruction),['Assess what the learner knows','Teach one idea','Check with a new problem']);
 ok(sk.draft.steps.every(s=>sk.provenance['step:'+s.id]==='author_material'),'steps marked as from the author’s material, not AI');
 eq(sk.provenance.goals,'author_material');ok(sk.materialIds.includes(m1),'the material is attached to the method');
 eq(sk.draft.steps.map(s=>s.transitions[0].next),['step-2','step-3','END'],'steps chained');
 const r2=await h.ok('POST',`/skills/${sid}/structure-draft`,{version:sk.version,materialId:m1});ok(r2.kept.includes('steps')&&r2.kept.includes('goals'),'a second run keeps what is there');
 // the author writes a step; nothing overwrites it
 sk=(await h.ok('GET','/skills/'+sid)).skill;
 const mine=[{...sk.draft.steps[0],instruction:'我自己写的第一步',why:'先了解学生'}];
 const patched=await h.ok('PATCH',`/skills/${sid}/draft`,{version:sk.version,draft:{steps:mine}});
 const r3=await h.ok('POST',`/skills/${sid}/structure-draft`,{version:patched.skill.version??(await h.ok('GET','/skills/'+sid)).skill.version,materialId:m1});ok(r3.kept.includes('steps'),'the author’s own steps are kept');
 eq((await h.ok('GET','/skills/'+sid)).skill.draft.steps[0].instruction,'我自己写的第一步');
 eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n),0,'no paid call');
 ok(h.sql.prepare("SELECT COUNT(*) n FROM u_audit WHERE action='skill.structure_draft'").get().n>=3,'each run audited');
}finally{h.cleanup();}

// ——— README install lines ——————————————————————————————————————————————————
{
 const plan=R.planRepo({owner:'teacher',repo:'teaching-skills',author:'老师',skill:{id:'learn-x',version:'1.0.0',description:'一步一步学'},files:{'SKILL.md':'---\nname: learn-x\n---\n'},zip:new Uint8Array([1,2,3]),existing:{marketplace:null,readme:null}});
 const md=plan.files['README.md'];
 for(const x of ['/plugin marketplace add teacher/teaching-skills','/plugin install learn-x@','claude plugin marketplace add teacher/teaching-skills','claude plugin install learn-x@','.agents/skills','~/.agents/skills','`plugins/learn-x/skills/learn-x/`','gemini skills install https://github.com/teacher/teaching-skills --path plugins/learn-x/skills/learn-x','技能 → 添加技能 → 上传技能','downloads/learn-x-1.0.0.zip'])ok(md.includes(x),'README has '+x);
 ok(!/gh skill install/.test(md),'no install command that was not confirmed for this layout');
 const pr=plan.files['plugins/learn-x/README.md'];ok(pr&&pr.includes('/plugin install learn-x@')&&pr.includes('.agents/skills/learn-x/')&&pr.split(/\s+/).length>=40,'each plugin folder has its own README (Claude Code validator asks for one)');
 const p2=R.planRepo({owner:'t',repo:'r',author:'a',skill:{id:'learn-x',version:'1.0.0',description:'d'},files:{'SKILL.md':'---\nname: learn-x\nlicense: MIT\n---\n','LICENSE.txt':'MIT License'},zip:new Uint8Array([1]),existing:{marketplace:null,readme:null}});
 eq(JSON.parse(p2.files['plugins/learn-x/.claude-plugin/plugin.json']).license,'MIT','an SPDX licence goes into plugin.json');eq(p2.files['plugins/learn-x/LICENSE'],'MIT License','and the licence text into the plugin folder');
 ok(!('license' in JSON.parse(plan.files['plugins/learn-x/.claude-plugin/plugin.json'])),'a non-SPDX licence is not put in plugin.json');
}
console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
