// 按原文结构拆出步骤（2026-11-12 续十）: a draft of a method's steps from the structure of a document the author
// brought (an imported SKILL.md, a handout, a web page): no AI, no cost. It reads what the text already marks as steps —
// "Step 1 / 第 1 步" headings, the numbered list or sub-headings under a "Steps / Workflow / 步骤 / 流程 / 手順" heading,
// or else the first numbered list — and the goal / prerequisite / limit sections, and returns them in the same shape as
// an AI proposal, so the studio merges them by the same rule (fill empty fields only, never overwrite the author's).
// It does not invent why a step matters, what to hand in or how to check it: those stay for the author, listed as
// questions. Pure: no I/O.
import type {AiProposal} from './skill-draft';

type Block={level:number;title:string;lines:string[]};
/** Headings that say they are a step ("Step 1", "第 2 步", "第一阶段", "ステップ 3"). */
const STEP_WORD=/^(?:step|stage|phase)\s*\d+(?![a-z\d])|^第\s*[\d一二三四五六七八九十]+\s*(?:步|阶段)|^ステップ\s*\d+/i;
/** Plainly numbered headings ("## 1. …"): steps only when no clearer structure exists and they are not set-up sections. */
const NUMBERED=/^\d+[.)、]\s*\S/;
const STRIP=/^(?:step|stage|phase)\s*\d+\s*[:：.、-]?\s*|^第\s*[\d一二三四五六七八九十]+\s*(?:步|阶段)\s*[:：.、-]?\s*|^\d+[.)、]\s*|^ステップ\s*\d+\s*[:：.、-]?\s*/i;
const STEPS_SECTION=/steps?|workflow|process|procedure|how to|instructions?|步骤|流程|做法|怎么做|手順|やり方|進め方/i;
const GOALS=/goals?|objectives?|outcomes?|目标|学习目标|目的|ゴール/i;
const PREREQ=/prerequisites?|requirements?|before you start|准备|前提|事前|準備/i;
const LIMITS=/limitations?|out of scope|don'?t|do not|never|boundaries|限制|不要|不做|注意事项|禁止|やらないこと/i;
/** Sections that are about the document or the tool, not the method (checked on the title without its number). */
const SKIP=/^(?:(?:license|licen[cs]ing|references?|installation|install|setup|changelog|credits?|acknowledg\w*)(?![a-z])|安装|许可|参考|更新记录|致谢|インストール|ライセンス|参考文献)|install|setup|安装|インストール/i;
const titleOf=(t:string)=>t.replace(STRIP,'');

/** Markdown inline marks removed, whitespace collapsed. */
export function plain(s:string){
 return s.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/`([^`]*)`/g,'$1').replace(/(\*\*|__)(.*?)\1/g,'$2').replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g,'$1$2')
  .replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
}
function frontMatter(text:string){
 const m=/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);if(!m)return{body:text,description:''};
 const d=/^description:\s*(.*)$/m.exec(m[1]);let desc=d?d[1].trim():'';
 if(/^[>|][-+]?$/.test(desc)){const rest=m[1].slice((d!.index??0)+d![0].length).split(/\r?\n/);const out:string[]=[];for(const l of rest){if(/^\s+\S/.test(l))out.push(l.trim());else if(l.trim())break;}desc=out.join(' ');}
 return{body:text.slice(m[0].length),description:desc.replace(/^["']|["']$/g,'')};
}
function blocks(body:string):Block[]{
 const out:Block[]=[{level:0,title:'',lines:[]}];let fence=false;
 for(const l of body.split(/\r?\n/)){
  if(/^\s*(```|~~~)/.test(l)){fence=!fence;out[out.length-1].lines.push(l);continue;}
  const h=!fence&&/^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
  if(h)out.push({level:h[1].length,title:plain(h[2]),lines:[]});else out[out.length-1].lines.push(l);
 }
 return out;
}
type Item={text:string;subs:string[]};
/** Top-level items of the first list in some lines (numbered, or bulleted when `bullets`), with their sub-items. */
function listItems(lines:string[],bullets:boolean):Item[]{
 const items:Item[]=[];let fence=false,started=false,ended=false;
 const top=bullets?/^(?:\d+[.)]|[-*+])\s+(.*)$/:/^\d+[.)]\s+(.*)$/;
 for(const l of lines){
  if(/^\s*(```|~~~)/.test(l)){fence=!fence;continue;}if(fence||ended)continue;
  const m=top.exec(l);
  if(m){items.push({text:plain(m[1]),subs:[]});started=true;continue;}
  const sub=/^\s{2,}(?:\d+[.)]|[-*+])\s+(.*)$/.exec(l);
  if(sub&&items.length){items[items.length-1].subs.push(plain(sub[1]));continue;}
  if(started&&/^\s{2,}\S/.test(l)&&items.length){items[items.length-1].text+=' '+plain(l);continue;}
  if(started&&l.trim()&&!/^\s/.test(l))ended=true;
 }
 return items.filter(x=>x.text);
}
const paragraph=(lines:string[])=>{const out:string[]=[];let fence=false;for(const l of lines){if(/^\s*(```|~~~)/.test(l)){fence=!fence;continue;}if(fence)continue;if(/^\s*([-*+]|\d+[.)])\s+/.test(l)){if(out.length)break;continue;}if(!l.trim()){if(out.length)break;continue;}out.push(plain(l));}return out.join(' ');};
const bulletsOf=(bs:Block[],re:RegExp,max:number)=>{const b=bs.find(x=>x.level>0&&re.test(x.title));return b?listItems(b.lines,true).map(i=>i.text).slice(0,max):[];};

export type StructureResult={proposal:AiProposal;source:'step_headings'|'steps_section_list'|'steps_section_headings'|'first_numbered_list';steps:number};
/** Steps and sections from a document's own structure, or null when it marks fewer than two steps. */
export function structureProposal(text:string):StructureResult|null{
 const {body,description}=frontMatter(text);const bs=blocks(body);
 let source:StructureResult['source']|null=null;let steps:{instruction:string;why:string;hints:string[];example:string}[]=[];
 const take=(xs:typeof steps,s:StructureResult['source'])=>{if(!source&&xs.length>=2){steps=xs;source=s;}};
 const fromHeading=(b:Block)=>({instruction:titleOf(b.title)||b.title,why:paragraph(b.lines),hints:listItems(b.lines,true).map(i=>i.text).slice(0,3),example:''});
 // 1. headings that say they are steps ("### Step 1: …", "## 第 2 步 …")
 take(bs.filter(b=>b.level>0&&STEP_WORD.test(b.title)&&!SKIP.test(titleOf(b.title))).map(fromHeading),'step_headings');
 // 2. a "Steps / Workflow / 步骤" section: its numbered list, or its sub-headings
 for(let i=0;i<bs.length&&!source;i++){
  const b=bs[i];if(!(b.level>0&&STEPS_SECTION.test(b.title)&&!SKIP.test(titleOf(b.title))))continue;
  take(listItems(b.lines,false).map(it=>({instruction:it.text,why:'',hints:it.subs.slice(0,3),example:''})),'steps_section_list');
  const subs:Block[]=[];for(let j=i+1;j<bs.length&&bs[j].level>b.level;j++)if(bs[j].level===b.level+1)subs.push(bs[j]);
  take(subs.filter(x=>!SKIP.test(titleOf(x.title))).map(fromHeading),'steps_section_headings');
 }
 // 3. plainly numbered headings of one level, without set-up sections
 if(!source){const nb=bs.filter(b=>b.level>0&&NUMBERED.test(b.title)&&!SKIP.test(titleOf(b.title)));const lv=Math.min(...nb.map(b=>b.level));take(nb.filter(b=>b.level===lv).map(fromHeading),'step_headings');}
 // 4. the first numbered list anywhere outside set-up sections
 if(!source)for(const b of bs){if(SKIP.test(titleOf(b.title)))continue;take(listItems(b.lines,false).map(it=>({instruction:it.text,why:'',hints:it.subs.slice(0,3),example:''})),'first_numbered_list');if(source)break;}
 if(!source)return null;
 steps=steps.slice(0,12).map(s=>({...s,instruction:s.instruction.slice(0,1200),why:s.why.slice(0,600)}));
 const questions=['每一步为什么要做、要交出什么、怎样算完成：原文没有写成可以检查的样子，请逐步补上。','至少写三条测试：典型用户、基础不足或材料缺失、边界或误用。'];
 if(steps.length>=12)questions.push('原文的步骤超过 12 步，只取了前 12 步。');
 return{source,steps:steps.length,proposal:{
  description:plain(description).slice(0,800),intended_users:[],goals:bulletsOf(bs,GOALS,8),out_of_scope:bulletsOf(bs,LIMITS,12),prerequisites:bulletsOf(bs,PREREQ,10),inputs:[],
  steps:steps.map(s=>({instruction:s.instruction,why:s.why,inputs:[],artifact_fields:[],check:'required_fields' as const,rubric_ids:[],failure_help:'',error_branches:[],hints:s.hints,example:s.example})),
  rubric:[],escalation:[],tests:[],questions}};
}
