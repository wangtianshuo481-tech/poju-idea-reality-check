// 日本大学与研究室逐个独立 Skill (2026-11-16 package, 6,185 SKILL.md): one SKILL.md per university or lab, read as data
// and turned into library records. Nothing is fetched and no model is asked: the front matter, the five sections and the
// official sources are parsed, checked against the package's index row (id, school code, evidence depth, check date),
// and kept as written. A school record gets the university Skill merged into it (its old fields stay); a lab Skill
// becomes its own lab record keyed by its Skill ID; each research directory a university Skill names becomes a
// directory record (an existing directory card with the same address keeps its id and gets the Skill added). An old
// lab card is mapped to a Skill only when the Skill's research address is the card's address (the same official page).
// Pure: no I/O.
import {normSearch,type SchoolData,type LabData,type RefItem,type RefProblem} from './ref-library';

export const EVIDENCE=['institution-record','official-detail','official-directory'] as const;
export type Evidence=typeof EVIDENCE[number];
export type SkillSource={role:string;title:string;url:string};
/** The parts of one SKILL.md a page or a task uses, as written. */
export type SkillDoc={id:string;category:'university'|'lab';version:string;schoolCode:string;entityKey:string;evidence:Evidence;checkedOn:string;
 title:string;description:string;when:string;confirmed:string[];steps:string[];standard:string[];sources:SkillSource[];sha256:string;path:string;
 /** 主线 2026-11-17: a lab Skill found to be the same lab as another Skill of the same school (metadata merged_into):
  *  kept under its own ID as an alias of that one */mergedInto:string|null};
/** One row of Skill索引.csv plus the file it points to. */
export type SkillRow={id:string;category:string;schoolCode:string;university:string;entity:string;evidence:string;checkedOn:string;mainUrl:string;path:string;markdown:string;sha256:string};
/** One row of 学校逐校覆盖表.csv. */
export type CoverageRow={code:string;school:string;prefecture:string;skillId:string;category:string;labs:number;directories:number;complete:string;mainUrl:string;newLabs:number;detail:number;directoryListed:number};
/** One row of 官方研究来源核对表.csv. */
export type ResearchSourceRow={code:string;school:string;url:string;skills:number;detail:number;scope:string};

const isHttp=(u:string)=>{try{const x=new URL(u);return(x.protocol==='http:'||x.protocol==='https:')&&!!x.hostname;}catch{return false;}};
const isDay=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d);
const cut=(s:string,n:number)=>s.length>n?s.slice(0,n):s;
/** The address an official page is matched by: no scheme, no trailing index page or slash, lower case. */
export const urlKey=(u:string)=>u.trim().replace(/^https?:\/\//i,'').replace(/\/(index\.(html?|php))?$/i,'').toLowerCase();

/** A small, dependency-free CSV reader (RFC 4180 quotes; a BOM is dropped). */
export function readCsv(text:string):Record<string,string>[]{
 const rows:string[][]=[];let row:string[]=[],cur='',q=false;
 for(let i=0;i<text.length;i++){const ch=text[i];
  if(q){if(ch==='"'){if(text[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}
  else if(ch==='"')q=true;else if(ch===','){row.push(cur);cur='';}
  else if(ch==='\n'){row.push(cur.replace(/\r$/,''));rows.push(row);row=[];cur='';}
  else cur+=ch;}
 if(cur||row.length){row.push(cur.replace(/\r$/,''));rows.push(row);}
 const head=(rows.shift()??[]).map(h=>h.replace(/^﻿/,'').trim());
 return rows.filter(r=>r.length>1||(r[0]??'').trim()).map(r=>Object.fromEntries(head.map((h,i)=>[h,(r[i]??'').trim()])));
}

/** Parse one SKILL.md and check it against its index row. A file that does not match its row is not used. */
export function parseSkill(row:SkillRow):{doc:SkillDoc|null;problems:string[]}{
 const problems:string[]=[];const t=String(row.markdown??'').replace(/\r\n/g,'\n');
 const fm=t.match(/^---\n([\s\S]*?)\n---\n/);if(!fm)return{doc:null,problems:['没有 front matter（--- 之间的说明），没有导入。']};
 const meta=(k:string)=>{const m=fm[1].match(new RegExp('^\\s*'+k+':\\s*"?(.*?)"?\\s*$','m'));return m?m[1].trim():'';};
 const name=meta('name'),version=meta('version'),code=meta('school_code'),entity=meta('entity_key'),evidence=meta('evidence_depth') as Evidence,description=meta('description'),merged=meta('merged_into');
 if(merged&&(row.category!=='lab'||!/^jp-lab-[a-z0-9-]{1,100}$/.test(merged)||merged===row.id))problems.push(`merged_into「${cut(merged,80)}」不是同校另一份研究室 Skill 的 ID，没有导入。`);
 if(name!==row.id)problems.push(`文件里的 name「${cut(name,80)}」和索引的 Skill ID 不一致，没有导入。`);
 if(code!==row.schoolCode)problems.push(`文件里的学校代码「${cut(code,20)}」和索引不一致，没有导入。`);
 if(!EVIDENCE.includes(evidence))problems.push(`证据级别「${cut(evidence,40)}」不在三种已知级别里，没有导入。`);
 else if(evidence!==row.evidence)problems.push('文件里的证据级别和索引不一致，没有导入。');
 if(!/^[A-Z]\d{12}$/.test(code))problems.push('学校代码格式不对，没有导入。');
 if(row.category!=='university'&&row.category!=='lab')problems.push(`类别「${cut(row.category,20)}」不是 university 或 lab，没有导入。`);
 if(!isDay(row.checkedOn))problems.push('索引里没有核对日期，没有导入。');
 const body=t.slice(fm[0].length);
 const title=(body.match(/^# (.+)$/m)?.[1]??'').trim();
 const sec=(h:string)=>{const i=body.indexOf('\n## '+h+'\n');if(i<0)return null;const rest=body.slice(i+4+h.length+1);const j=rest.search(/\n## /);return(j<0?rest:rest.slice(0,j)).trim();};
 const when=sec('何时使用'),conf=sec('这次已确认到哪里'),steps=sec('工作步骤'),standard=sec('交付与完成标准'),src=sec('官方出处');
 for(const [k,v] of [['何时使用',when],['这次已确认到哪里',conf],['工作步骤',steps],['交付与完成标准',standard],['官方出处',src]] as const)if(v===null)problems.push(`缺「${k}」一节，没有导入。`);
 if(problems.length)return{doc:null,problems};
 const bullets=(s:string)=>s.split('\n').map(x=>x.match(/^- (.+)$/)?.[1]?.trim()).filter((x):x is string=>!!x);
 const numbered=(s:string)=>s.split('\n').map(x=>x.match(/^\d+\.\s+(.+)$/)?.[1]?.trim()).filter((x):x is string=>!!x);
 const sources:SkillSource[]=[];
 for(const line of src!.split('\n')){const m=line.match(/^- ([\w-]+) · \[(.+?)\]\(<(.+?)>\)\s*$/);if(!m)continue;
  if(!isHttp(m[3])){problems.push(`出处「${cut(m[2],60)}」不是 http(s) 地址，这一条没有收录。`);continue;}
  sources.push({role:m[1],title:cut(m[2],300),url:cut(m[3],500)});}
 if(!sources.length)return{doc:null,problems:[...problems,'没有可打开的官方出处，没有导入（每份 Skill 都要能回到原页）。']};
 const stepList=numbered(steps!);if(!stepList.length)return{doc:null,problems:[...problems,'工作步骤是空的，没有导入。']};
 const doc:SkillDoc={id:row.id,category:row.category as SkillDoc['category'],version:isDay(version)?version:row.checkedOn,schoolCode:code,entityKey:cut(entity,120),evidence,checkedOn:row.checkedOn,
  title:cut(title||row.entity,300),description:cut(description,600),when:cut(when!,1200),confirmed:bullets(conf!).map(x=>cut(x,600)).slice(0,12),steps:stepList.map(x=>cut(x,1200)).slice(0,10),
  standard:standard!.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean).map(x=>cut(x,1200)).slice(0,6),sources,sha256:row.sha256,path:cut(row.path,200),mergedInto:merged||null};
 if(row.category==='lab'&&!sources.some(s=>s.role==='research'))problems.push('研究室 Skill 没有 research 出处；用第一条出处作研究入口。');
 return{doc,problems};
}
/** A labelled line of 这次已确认到哪里 (实体、研究领域线索、目录内定位…), or ''. */
export const confirmedLine=(d:SkillDoc,label:string)=>(d.confirmed.find(x=>x.startsWith(label+'：')||x.startsWith(label+':'))??'').replace(/^[^：:]+[：:]\s*/,'');

/** What a school record carries from its university Skill, the coverage row and the research sources checked. */
export type SchoolSkill={id:string;version:string;evidence:Evidence;checkedOn:string;title:string;when:string;confirmed:string[];steps:string[];standard:string[];sources:SkillSource[];sha256:string;mainUrl:string};
export type SchoolCoverage={category:string;labs:number;directories:number;complete:string;newLabs:number;detail:number;directoryListed:number};
export type SchoolWithSkill=SchoolData&{skill?:SchoolSkill;coverage?:SchoolCoverage;researchSources?:{url:string;skills:number;detail:number;scope:string}[];skillIds?:string[]};
/** What a lab or directory record carries from its Skill. */
export type LabSkill={id:string;version:string;evidence:Evidence;checkedOn:string;title:string;when:string;confirmed:string[];steps:string[];standard:string[];sources:SkillSource[];sha256:string};
export type LabWithSkill=LabData&{evidence?:Evidence;path?:string;directoryUrl?:string|null;skill?:LabSkill;fromSkill?:string;aliases?:string[];mergedInto?:string|null};

const skillPart=(d:SkillDoc)=>({id:d.id,version:d.version,evidence:d.evidence,checkedOn:d.checkedOn,title:d.title,when:d.when,confirmed:d.confirmed,steps:d.steps,standard:d.standard,sources:d.sources,sha256:d.sha256});
const hostKey=(u:string)=>{try{return new URL(u).hostname.replace(/^www\./,'').toLowerCase();}catch{return'';}};

/** A school record with its university Skill merged in. The record's own identity, site entry and successor stay; a
 *  different main address in the Skill is reported (not replaced). */
export function mergeSchool(old:SchoolData,d:SkillDoc,cov:CoverageRow|null,research:ResearchSourceRow[],mainUrl:string):{data:SchoolWithSkill;problems:RefProblem[]}{
 const problems:RefProblem[]=[];
 if(old.site&&mainUrl&&hostKey(old.site.url)!==hostKey(mainUrl))problems.push({kind:'jp_school',id:old.code,code:'note',message:`Skill 的校方主要入口（${cut(mainUrl,120)}）和资料库原有的官网入口（${cut(old.site.url,120)}）不同，保留原入口，两个都列出。`});
 if(!old.site&&mainUrl)problems.push({kind:'jp_school',id:old.code,code:'note',message:'资料库原来没有这所学校的官网入口；Skill 给了主要入口，作为 Skill 出处收录。'});
 if(cov&&cov.code!==old.code)problems.push({kind:'jp_school',id:old.code,code:'invalid',message:'覆盖表的学校代码对不上，没有采用这一行。'});
 const data:SchoolWithSkill={...old,skill:{...skillPart(d),mainUrl:isHttp(mainUrl)?mainUrl:''},
  ...(cov&&cov.code===old.code?{coverage:{category:cov.category,labs:cov.labs,directories:cov.directories,complete:cov.complete,newLabs:cov.newLabs,detail:cov.detail,directoryListed:cov.directoryListed}}:{}),
  researchSources:research.filter(r=>r.code===old.code&&isHttp(r.url)).map(r=>({url:r.url,skills:r.skills,detail:r.detail,scope:cut(r.scope,300)})).slice(0,60)};
 return{data,problems};
}
/** A school's search text and facets, with its Skill. */
export function schoolIndex(d:SchoolWithSkill,base:{search:string;facets:string}):{search:string;facets:string}{
 if(!d.skill)return base;
 const labs=d.coverage?.labs??0;
 return{search:normSearch([base.search,d.skill.id,d.skill.mainUrl].join(' ')),
  facets:base.facets.replace(/\|ev:[\w-]+\||\|skill\||\|labs\||\|nolabs\|/g,'|')+`ev:${d.skill.evidence}|skill|${labs>0?'labs':'nolabs'}|`};
}

/** A lab record from a lab Skill. */
export function labFromSkill(d:SkillDoc,university:string):{item:RefItem;problems:RefProblem[]}{
 const problems:RefProblem[]=[];
 const research=d.sources.find(s=>s.role==='research')??d.sources[0];
 const adm=d.sources.find(s=>s.role==='admissions');const dir=d.sources.find(s=>s.role==='directory');
 const field=confirmedLine(d,'研究领域线索'),path=confirmedLine(d,'目录内定位'),scope=confirmedLine(d,'校方出处范围'),entity=confirmedLine(d,'实体')||d.title;
 const data:LabWithSkill={id:d.id,university,schoolCode:d.schoolCode,name:cut(entity,200),field:cut(field,300),scope:cut(scope,1000),url:research.url,admissionsUrl:adm?.url??null,cardKind:'lab',checkedOn:d.checkedOn,
  evidence:d.evidence,path:cut(path,300),directoryUrl:dir?.url??null,skill:skillPart(d),aliases:[]};
 return{item:{kind:'jp_lab',id:d.id,data,search:labSearch(data),facets:labFacets(data)},problems};
}
export const labSearch=(d:LabWithSkill)=>normSearch([d.university,d.name,d.field,d.path??'',d.scope,d.schoolCode??'',d.id,d.skill?.id??'',d.fromSkill??'',...(d.aliases??[])].join(' '));
export const labFacets=(d:LabWithSkill)=>`|lkind:${d.cardKind}|${d.schoolCode?'school:'+d.schoolCode+'|':''}${d.evidence?'ev:'+d.evidence+'|':''}${d.skill||d.fromSkill?'skill|':''}${d.cardKind==='directory'?'dirurl:'+shortHash(urlKey(d.url))+'|':d.directoryUrl?'dirurl:'+shortHash(urlKey(d.directoryUrl))+'|':''}`;

/** A stable short hash (FNV-1a, 2×32 bits) for an address key. */
export function shortHash(s:string){let a=0x811c9dc5,b=0x01000193^0x5bd1e995;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,0x01000193)>>>0;b=Math.imul(b^c,0x5bd1e995)>>>0;}return(a.toString(16).padStart(8,'0')+b.toString(16).padStart(8,'0')).slice(0,12);}

/** The directories a university Skill names, as directory records: an existing card with the same address keeps its id
 *  and its own fields (the Skill is added); a new one gets jp-dir-<school>-<address hash>. */
export function directoriesFromSkill(d:SkillDoc,school:SchoolData,existing:Map<string,LabWithSkill>):{items:RefItem[];problems:RefProblem[]}{
 const items:RefItem[]=[],problems:RefProblem[]=[];const adm=d.sources.find(s=>s.role==='admissions')?.url??null;
 for(const s of d.sources.filter(x=>x.role==='directory')){const key=urlKey(s.url);const old=existing.get(key);
  let data:LabWithSkill;
  // the first university Skill that names a directory keeps it (a directory named by two Skills is not flipped back and forth)
  if(old){data={...old,checkedOn:old.checkedOn&&old.checkedOn>d.checkedOn?old.checkedOn:d.checkedOn,evidence:'official-directory',fromSkill:old.fromSkill??d.id,schoolCode:old.schoolCode??school.code};
   if(old.fromSkill&&old.fromSkill!==d.id)problems.push({kind:'jp_lab',id:old.id,code:'note',message:`这个研究目录也出现在 ${d.id} 里；按最先收录它的 ${old.fromSkill} 记。`});}
  else data={id:`jp-dir-${school.code.toLowerCase()}-${shortHash(key)}`,university:school.name,schoolCode:school.code,name:s.title,field:'',scope:'校方研究目录：用于继续发现与核验研究室，目录本身不是研究室 Skill。',url:s.url,admissionsUrl:adm,cardKind:'directory',checkedOn:d.checkedOn,evidence:'official-directory',fromSkill:d.id};
  if(items.some(x=>x.id===data.id)){problems.push({kind:'jp_lab',id:data.id,code:'note',message:'同一个目录在这份 Skill 里出现两次，只收一次。'});continue;}
  items.push({kind:'jp_lab',id:data.id,data,search:labSearch(data),facets:labFacets(data)});}
 return{items,problems};
}

/** Statuses a 申请核对表 line can carry (2026-11-16 package wording and the method's own). A negation ("未核对",
 *  "not checked") is a line still to check (review). */
const PENDING_RE=/(待核|待确认|待確認|未核对|未核實|未确认|未確認|要確認|not (yet )?checked|unchecked|to check|unverified|pending)/i;
const CHECKED_RE=/(已从当年(度)?官网核对|已核对|当年度の公式で確認済み|確認済み|checked on this year)/i;
const SELF_RE=/(本人提供|本人已(经)?写清楚?|本人申告|provided by me)/i;
export type CheckStatus='checked'|'self'|'pending';
/** A checklist's lines grouped by the status written on each (程序检查, not a model): what was checked on this year's
 *  official document, what the student stated themself, and what is still to check (with where to look next, when the
 *  line says). A line is counted once, by the first status it names in this order: 待核 before 已核对, so "待核（已核对
 *  去年版）" stays to check. Lines without a status are listed apart. */
export function checklistStatus(text:string):{items:{line:number;text:string;status:CheckStatus|'none';next:string|null;source:string|null}[];counts:Record<CheckStatus|'none',number>}{
 const items:{line:number;text:string;status:CheckStatus|'none';next:string|null;source:string|null}[]=[];
 const counts={checked:0,self:0,pending:0,none:0} as Record<CheckStatus|'none',number>;
 String(text??'').split('\n').forEach((raw,i)=>{const l=raw.trim();if(!l||/^[-|:\s]+$/.test(l)||/^#/.test(l))return;
  if(/^\|/.test(l)&&/(状态|状態|status)/i.test(l)&&i<3)return;// a table's header row
  const pending=PENDING_RE.test(l);
  const checked=!pending&&CHECKED_RE.test(l);
  const self=!pending&&!checked&&SELF_RE.test(l);
  const status:CheckStatus|'none'=pending?'pending':checked?'checked':self?'self':'none';
  if(status==='none'&&!/[：:|]/.test(l))return;// prose, not an item
  const url=l.match(/https?:\/\/[^\s)|）」]+/)?.[0]??null;
  const next=pending?(l.match(/(下一步|次に|next)[^：:]*[：:]\s*([^|]+)/i)?.[2]?.trim()??(url?url:null)):null;
  items.push({line:i+1,text:cut(l,300),status,next:next?cut(next,200):null,source:url});counts[status]++;});
 return{items,counts};
}
