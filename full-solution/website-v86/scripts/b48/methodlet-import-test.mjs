// Methodlet / 教作 teaching packages through the local import (2026-11-16): a package laid out like Methodlet's export
// (one Skill folder with SKILL.md, lesson.json "jiaozuo-teaching/v1", manifest.json with sha256 per file, step and source
// references, an offline lesson.html, LICENSE.txt) becomes an editable private draft: steps with the instruction, task,
// worked example, hints, common mistakes and criteria (a rubric), the independent new task as the last step, sources as
// materials (shareable only when the package allows), the version label, author and licence kept; manifest checked file by
// file; SKILL.md and the references readable in the library; nothing published or granted by importing. With
// METHODLET_DIR set to the folder holding Methodlet-japan-lab/ and Methodlet-weekly-report/ (unzipped) it also imports
// the two real packages. In-memory database, synthetic identity; no network, no model.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const h=await createUnifiedHost({owner:'teacher-t'});
const {writePackage}=await import('../../lib/unified/safe-zip.ts');
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};
const sha=t=>createHash('sha256').update(Buffer.from(t,'utf8')).digest('hex');

const LESSON={format:'jiaozuo-teaching/v1',version:1,id:'e1000000-63b0-4a91-a100-000000000016',sourceVersion:1,versionLabel:'draft-1',content:{
 title:'写一份导师能给反馈的周报',description:'把零散记录整理成进展、依据、未知和一项需要回应的请求。',audience:'需要给研究导师交周报的学生',outcome:'写一份能直接交给读者的短周报。',prerequisites:'带一周的实际零散记录。',
 author:'Methodlet 原创教学',license:'仅供已获授权的学员个人学习。',
 sources:[{id:'s1',title:'周报练习原始笔记（虚构）',kind:'text',text:'周一：整理了 12 条薄膜测量记录。',readStatus:'provided_text',redistribute:true},
  {id:'s2',title:'某大学 募集要項',kind:'web',text:'',url:'https://www.example.ac.jp/guidelines/',readStatus:'link_only',redistribute:false}],
 steps:[{id:'st1',title:'选出一项有依据的进展',kind:'explain',minutes:6,instruction:'挑一项实际进展，附上记录位置。',example:'已把 12 条记录整理到 measurement-12.csv。',task:'写一条「完成了什么，在哪里核对」的进展。',hints:['把「做了很多」改成一个做完的动作。'],commonMistakes:'只罗列忙过的事。',criteria:['有具体完成的工作。','标明一个能追溯的依据。'],sourceIds:['s1']},
  {id:'st2',title:'把周报改成读者能回应的版本',kind:'check',minutes:10,instruction:'放在一起，最后提出一个问题。',example:'进展：……想请您确认：是否补测？',task:'提交完整短周报和一处修订说明。',hints:[],commonMistakes:'结尾只写「请指导」。',criteria:['只有一个具体的回应请求。'],sourceIds:['s1','s2']}],
 transfer:{title:'用另一周的记录写周报',instruction:'换一周真实笔记。',task:'从空白完成一份进展周报。',criteria:['未知项没有被补造。'],sourceIds:[]}}};
function packageFiles(o={}){const dir='teaching-e100000063b04a91/';
 const f={'SKILL.md':'---\nname: teaching-e100000063b04a91\ndescription: "指导学习者完成周报。"\nlicense: Proprietary. See LICENSE.txt\nmetadata:\n  author: "Methodlet 原创教学"\n  version: "draft-1"\n---\n\n# 写一份导师能给反馈的周报\n\n1. [选出一项有依据的进展](references/step-1.md)\n',
  'lesson.json':JSON.stringify(LESSON,null,2),'references/step-1.md':'# 1. 选出一项有依据的进展\n\n## 完成标准\n\n- 有具体完成的工作。\n','references/source-1.md':'# 周报练习原始笔记（虚构）\n\n周一：整理了 12 条薄膜测量记录。\n',
  'lesson.html':'<!doctype html><title>周报</title><script>alert(1)</script>','LICENSE.txt':'仅供已获授权的学员个人学习。\n\n作者：Methodlet 原创教学\n','README.md':'# 写一份导师能给反馈的周报\n'};
 const listed=Object.keys(f).map(p=>({path:p,sha256:o.tamper===p?'0'.repeat(64):sha(f[p]),bytes:Buffer.byteLength(f[p])}));
 f['manifest.json']=JSON.stringify({format:'jiaozuo-teaching-package/v1',projectId:LESSON.id,sourceVersion:1,versionLabel:'draft-1',files:[...listed,...(o.extraListed?[{path:'references/gone.md',sha256:'1'.repeat(64),bytes:1}]:[])]});
 return Object.fromEntries(Object.entries(f).map(([k,v])=>[dir+k,v]));}

// ——— a package shaped like Methodlet's ———
let r=await h.ok('POST','/skills/import',writePackage(packageFiles()));
const pv=r.preview;
eq(pv.lesson,{format:'jiaozuo-teaching/v1',versionLabel:'draft-1',sourceVersion:1,steps:3,rubric:4,materials:2,shareable:1,linkOnly:1},'lesson.json read: 2 steps + the new task, 4 criteria, 2 sources (1 shareable, 1 link only)');
eq([pv.manifest.format,pv.manifest.listed,pv.manifest.verified,pv.manifest.mismatched,pv.manifest.missing,pv.manifest.unlisted],['jiaozuo-teaching-package/v1',7,7,[],[],[]],'every file the manifest lists is there with the same sha256');
eq(pv.files.find(x=>x.path.endsWith('lesson.html')).role,'reference','the offline page is listed as a file, read as text only');
eq(pv.granted,[],'importing grants nothing');
let sk=await h.ok('GET','/skills/'+r.skillId);const d=sk.draft??sk.skill?.draft;
const steps=d.steps;
eq(steps.map(s=>s.completion_rule.type),['rubric','rubric','rubric'],'each step is reviewed against its criteria');
ok(steps[0].instruction.startsWith('选出一项有依据的进展：')&&steps[0].instruction.includes('交出：写一条「完成了什么，在哪里核对」的进展。')&&steps[0].instruction.includes('依据：周报练习原始笔记（虚构）'),'the step says what to do, what to hand in and what it rests on');
eq([steps[0].example,steps[0].hints,steps[0].failure_help],['已把 12 条记录整理到 measurement-12.csv。',['把「做了很多」改成一个做完的动作。'],'常见错误：只罗列忙过的事。'],'the worked example, hints and common mistakes come along');
ok(steps[2].instruction.startsWith('用另一周的记录写周报：')&&!steps[2].example&&steps[2].why.includes('从空白独立完成'),'the independent new task is the last step, without an example');
eq(d.rubric.map(x=>x.criterion),['有具体完成的工作。','标明一个能追溯的依据。','只有一个具体的回应请求。','未知项没有被补造。'],'the criteria, as written');
eq(d.materials.map(m=>[m.title,m.rights,m.shareable]),[['周报练习原始笔记（虚构）','licensed',true],['某大学 募集要項','unknown',false]],'a source may be passed on only when the package says so');
eq([d.author.display_name,d.license,d.visibility,d.skill_id],['Methodlet 原创教学','仅供已获授权的学员个人学习。','private','teaching-e100000063b04a91'],'author, licence and name kept; the draft is private');
const up=sk.upstream??sk.skill?.upstream;eq([up.versionLabel,up.projectId,up.kind],['draft-1',LESSON.id,'zip'],'the package’s own version label and project are recorded');
eq([up.license,up.licenseSource,up.redistributable],['Proprietary','frontmatter',false],'a proprietary package is recorded as such (not as “no licence”); not passed on without permission');
const mats=(await h.ok('GET','/materials')).materials.filter(m=>(sk.materialIds??sk.skill?.materialIds??[]).includes(m.id));
eq(mats.map(m=>m.title.split(' · ')[1]).sort(),['README.md','SKILL.md','references/source-1.md','references/step-1.md'],'SKILL.md and the references are readable in the library');

// ——— a tampered or incomplete manifest is reported, not hidden ———
r=await h.ok('POST','/skills/import',writePackage(packageFiles({tamper:'lesson.json',extraListed:true})));
eq([r.preview.manifest.mismatched,r.preview.manifest.missing],[['lesson.json'],['references/gone.md']],'a file that does not match its hash, and one listed but missing');
ok(r.preview.warnings.some(w=>w.includes('lesson.json'))&&r.preview.warnings.some(w=>w.includes('references/gone.md')),'both are said');
// importing again makes another separate draft; nothing is merged or overwritten
const n=(await h.ok('GET','/skills')).skills.length;await h.ok('POST','/skills/import',writePackage(packageFiles()));eq((await h.ok('GET','/skills')).skills.length,n+1,'each import is its own draft');
// still refused: anything else
eq(await code(h.ok('POST','/skills/import',writePackage({'x/SKILL.md':'# x','x/run.sh':'rm -rf /'}))),'INVALID_FILE','a script is still refused');

// ——— the two real packages ———
let real=null;
if(process.env.METHODLET_DIR){real={};
 for(const name of ['Methodlet-japan-lab','Methodlet-weekly-report']){const root=join(process.env.METHODLET_DIR,name);const files={};
  const walk=d=>{for(const x of readdirSync(d)){const p=join(d,x);if(statSync(p).isDirectory())walk(p);else files[relative(root,p).split(sep).join('/')]=readFileSync(p,'utf8');}};walk(root);
  const x=await h.ok('POST','/skills/import',writePackage(files));const s=await h.ok('GET','/skills/'+x.skillId);const dd=s.draft??s.skill?.draft;
  real[name]={lesson:x.preview.lesson,manifest:{listed:x.preview.manifest.listed,verified:x.preview.manifest.verified,mismatched:x.preview.manifest.mismatched.length},steps:dd.steps.length,warnings:x.preview.warnings};
  eq(x.preview.manifest.verified,x.preview.manifest.listed,`${name}: every listed file matches its sha256`);
 }
 eq([real['Methodlet-japan-lab'].lesson.steps,real['Methodlet-weekly-report'].lesson.steps],[4,4],'both real packages: 3 steps and the new task');
}
console.log(JSON.stringify({passed:true,checks,real,realProviderCalls:0,networkRequests:0}));
