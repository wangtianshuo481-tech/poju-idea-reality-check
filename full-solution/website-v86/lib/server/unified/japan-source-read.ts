// Source-led preparation for the built-in university application task. Reading this view is side-effect free:
// catalogue facts stay catalogue facts, and only original documents belonging to this task can confirm requirements.
import {get,list,sha256,recordVersionGuard,type Ctx,type Rec} from './db';
import {KIND,type MaterialData,type ChunkData} from '../../unified/domain';
import type {PlanX,StepX} from '../../unified/guide-logic';
import {notOriginal,evidenceFor,REASON_TEXT,type CheckKey,type Target} from '../../unified/evidence-check';
import {japanCheckKeys,japanCheckLabel,japanEvidenceAuthority,matchesJapanEvidenceSource} from './japan-evidence';
import {refRevision} from './reflib';
import {facultyAdmissions,type FacultyData} from './faculty-pilot';
import {uFail} from '../../unified/errors';
import type {GuideLang} from '../../unified/guide-methods';
import {contentLanguage} from '../../i18n/core';

import {japanSourceStepLanguage} from '../../unified/japan-source-read';
export {japanSourceStepLanguage} from '../../unified/japan-source-read';
import {japanOfficialStartingPoints,japanOfficialSourceScope} from '../../unified/japan-official-starting-points';
const COPY={
 pinned:{zh:'Skill 已有资料',ja:'Skill の既存資料',en:'Existing Skill sources'},
 supplement:{zh:'平台补充资料',ja:'プラットフォームの補足資料',en:'Additional platform sources'},
 source:{zh:'平台已整理的官网入口（不是已读取的招生原文）',ja:'プラットフォームが整理した公式サイトへの入口（募集要項の原文ではありません）',en:'Official starting points compiled by the platform (not the original admissions document)'},
 original:{zh:'已读取的校方资料',ja:'読み込み済みの大学の原本',en:'University originals already read'},
 noOriginal:{zh:'尚未读取适用的校方原文；官网入口已列出，不需要你重新填写。',ja:'対象となる大学の原文は未読です。公式サイトへの入口は記入済みです。',en:'No applicable university original has been read yet. The official starting points are already supplied.'},
 target:{zh:'本人选择的申请目标（不是校方已公布的招生条件）',ja:'本人が選択した出願条件（大学が公表した募集条件ではありません）',en:'Application target chosen by the learner (not confirmed university admission terms)'},
 unknown:{zh:'还没确定',ja:'未定',en:'Not decided yet'},
 checked:{zh:'已从适用原文核对',ja:'対象の原文で確認済み',en:'Checked in an applicable original'},
 pending:{zh:'待核对',ja:'要確認',en:'To verify'},
 programme:{zh:'这份资料所属研究科与申请方向的对应关系尚未确认。',ja:'この資料の研究科が希望分野に対応するかは未確認です。',en:'Whether this document’s graduate school covers the chosen research area has not been confirmed.'},
 noDoc:{zh:'任务中还没有可核对这一项的校方原文。',ja:'この項目を確認できる大学の原文がタスクにありません。',en:'This task has no university original that can verify this item yet.'},
 attribution:{zh:'由平台根据所选 Skill 和本任务原文整理；本人确认已了解这些资料及待核事项。整理完成不代表申请条件已经满足。',ja:'選択した Skill とこのタスクの原文からプラットフォームが整理。本人が資料と要確認事項を確認した記録であり、出願条件の充足を意味しません。',en:'Compiled by the platform from the selected Skill and this task’s originals. Learner confirmation records awareness of the sources and open items; it does not establish eligibility.'},
 entry:{zh:'官网入口',ja:'公式サイト',en:'Official starting point'},
 admission:{zh:'招生入口',ja:'入試情報',en:'Admissions starting point'},
 profile:{zh:'教员档案',ja:'教員情報',en:'Faculty profile'},
 research:{zh:'研究资料',ja:'研究資料',en:'Research source'},
} as const;
type Source={title:string;url:string;role:string;checkedOn:string|null;scope:string|null;origin:'pinned_skill'|'platform_update';ref:{kind:string;id:string;rev:number}};
type Identity={kind:string;id:string;rev:number;title:string;field:string|null;scope:string|null;checkedOn:string|null;confirmed:string[]};
type SourceItem={key:CheckKey;label:string;status:'checked'|'pending';excerpt:string|null;url:string|null;materialId:string|null;title:string|null;para:number|null;reasons:string[];reasonText:string[]};
export type JapanSourceRead={planId:string;version:number;stepId:string;lang:GuideLang;target:{targetYear:string;degree:string;direction:string;category:string};identity:Identity[];sources:Source[];items:SourceItem[];materials:{id:string;title:string;parseState:string}[];fields:Record<string,string>;materialIds:string[];sourceHash:string};
const validUrl=(value:unknown):value is string=>{if(typeof value!=='string')return false;try{const u=new URL(value);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password;}catch{return false;}};
const text=(value:unknown)=>typeof value==='string'?value:'';

/** Returns a stable, attributable package. Never fetches a page or saves an attempt/check when opened. */
export async function japanSourceRead(c:Ctx,plan:Rec<PlanX>,stepId?:string){
 const steps=await list<StepX>(c,KIND.step,{parentId:plan.id,limit:200});
 const step=stepId?steps.find(x=>x.id===stepId):steps.find(x=>japanSourceStepLanguage(plan.data,x.data));
 const stepLanguage=step&&japanSourceStepLanguage(plan.data,step.data);
 if(!step||!stepLanguage)uFail('VALIDATION_FAILED','当前状态不允许这项操作。请刷新查看最新状态。');
 const lang=contentLanguage(c.lang);
 const j=plan.data.japan!;
 const sources:Source[]=[],identity:Identity[]=[],labNames:string[]=[],labUrls:string[]=[];
 let faculty:FacultyData|null=null;
 const add=(title:string,url:unknown,role:string,checkedOn:string|null,ref:Source['ref'])=>{if(!validUrl(url)||sources.some(x=>x.url===url&&x.role===role))return;sources.push({title,url,role,checkedOn,ref,scope:japanOfficialSourceScope(url,lang),origin:'pinned_skill'});};
 for(const r of j.refs){
  const row=await refRevision(c,r.kind as 'jp_school'|'jp_lab'|'jp_faculty',r.id,r.rev);
  const x:any=row?.data;if(!x)continue;
  const ref={kind:r.kind,id:r.id,rev:r.rev},checkedOn=text(x.checkedOn||x.skill?.checkedOn)||null;
  identity.push({...ref,title:r.title,field:text(x.field)||r.field||null,scope:text(x.scope)||null,checkedOn,confirmed:Array.isArray(x.skill?.confirmed)?x.skill.confirmed.filter((v:unknown)=>typeof v==='string').slice(0,12):[]});
  if(r.kind==='jp_school'){add(r.title,x.site?.url,'university',checkedOn,ref);}
  if(r.kind==='jp_lab'&&r.id===j.labId){labNames.push(r.title,text(x.name));for(const u of [x.url,x.directoryUrl])if(validUrl(u))labUrls.push(u);add(r.title,x.url,'research',checkedOn,ref);add(COPY.admission[lang],x.admissionsUrl,'admissions',checkedOn,ref);}
  if(r.kind==='jp_faculty'&&r.id===j.facultyId){faculty=x as FacultyData;add(r.title,x.profileUrl,'profile',checkedOn,ref);add(COPY.admission[lang],facultyAdmissions(faculty,j.degree,j.category).url,'admissions',checkedOn,ref);}
  for(const s of x.skill?.sources??[]){add(text(s.title)||COPY.entry[lang],s.url,text(s.role)||'source',checkedOn,ref);if(r.kind==='jp_lab'&&r.id===j.labId&&['research','detail'].includes(s.role)&&validUrl(s.url))labUrls.push(s.url);}
 }
 const schoolRef=j.refs.find(r=>r.kind==='jp_school'&&r.id===j.schoolCode);
 if(schoolRef)for(const point of japanOfficialStartingPoints(j.schoolCode,lang))if(!sources.some(x=>x.url===point.url))sources.push({...point,origin:'platform_update',ref:{kind:schoolRef.kind,id:schoolRef.id,rev:schoolRef.rev}});
 sources.sort((a,b)=>Number(b.origin==='platform_update')-Number(a.origin==='platform_update'));
 const authority=await japanEvidenceAuthority(c,j);
 const docs:{id:string;version:number;title:string;url:string|null;text:string}[]=[],materials:{id:string;title:string;parseState:string}[]=[];
 const readGuards:ReturnType<typeof recordVersionGuard>[]=[]; // Step/plan writes already carry CAS; these guard originals that are only read.
 for(const id of plan.data.materialIds??[]){
  const m=await get<MaterialData>(c,KIND.material,id);
  if(!m||notOriginal(m.data as any,id,plan.data.draftFrom?.materialId))continue;
  materials.push({id:m.id,title:m.data.title,parseState:m.data.parse.state});
  readGuards.push(recordVersionGuard(c.owner,m.kind,m.id,m.version));
  if(m.data.parse.state!=='parsed')continue;
  const chunks=(await list<ChunkData>(c,KIND.chunk,{parentId:id,limit:2000})).sort((a,b)=>a.data.index-b.data.index);
  const value=chunks.map(x=>x.data.text).join('').slice(0,200000);if(!value.trim())continue;
  const src=m.data.source,url=src?.finalUrl||src?.url||null;
  docs.push({id,version:m.version,title:m.data.title,url,text:value});
 }
 const target:Target={targetYear:j.targetYear,degree:j.degree,category:j.category,lab:faculty?null:labNames.length?{names:labNames.filter(Boolean),urls:labUrls}:null,faculty:faculty?{name:faculty.name,profileUrl:faculty.profileUrl}:null};
 const items:SourceItem[]=japanCheckKeys(j).map(key=>{
  const candidates=docs.map(doc=>{const ev=evidenceFor(key,doc.text,target,doc.url);const reasons=[...ev.reasons];if(!matchesJapanEvidenceSource(doc.url,key,authority))reasons.push('source_unconfirmed');if(faculty&&key==='accept')reasons.push('faculty_acceptance_manual');if((!j.labId&&!j.facultyId&&key==='admission')||(key!=='topic'&&j.schoolCode==='F101110100010'&&/^https?:\/\/www\.ist\.hokudai\.ac\.jp\/examinfo(?:\/|$)/i.test(doc.url??'')&&/(材料|物理|化学|化學|material|physic|chemist)/i.test(j.direction)))reasons.push('programme_unconfirmed');return{doc,ev,reasons};});
  // A real applicable original wins; otherwise show the closest useful paragraph, explicitly pending.
  candidates.sort((a,b)=>Number(b.reasons.length===0)-Number(a.reasons.length===0)||Number(a.reasons.includes('source_unconfirmed'))-Number(b.reasons.includes('source_unconfirmed'))||Number(!!b.ev.excerpt)-Number(!!a.ev.excerpt)||a.reasons.length-b.reasons.length||a.doc.id.localeCompare(b.doc.id));
  const best=candidates[0],reasons=best?[...new Set(best.reasons)]:['no_original'];
  return{key,label:japanCheckLabel(j,key,lang),status:best&&best.ev.status==='checked'&&!reasons.length?'checked':'pending',excerpt:best?.ev.excerpt??null,url:best?.doc.url??null,materialId:best?.doc.id??null,title:best?.doc.title??null,para:best?.ev.para??null,reasons,reasonText:reasons.map(r=>r==='no_original'?COPY.noDoc[lang]:r==='programme_unconfirmed'?COPY.programme[lang]:REASON_TEXT[r]?.[lang]??r)};
 });
 const originalIds=[...new Set(items.map(x=>x.materialId).filter((x):x is string=>!!x))];
 const officialDocs=docs.filter(d=>originalIds.includes(d.id)&&items.some(x=>x.materialId===d.id&&!x.reasons.includes('source_unconfirmed')));
 const fields=Object.fromEntries(step.data.artifact.fields.map((field,i)=>[field,(i===0?[
  COPY.source[lang],...sources.slice(0,16).map(s=>`${s.title}: ${s.url}${s.scope?' — '+s.scope:''} (${s.origin==='platform_update'?COPY.supplement[lang]:COPY.pinned[lang]})`),COPY.original[lang],...(officialDocs.length?officialDocs.map(d=>`${d.title}: ${d.url??''}`):[COPY.noOriginal[lang]])
 ]:i===1?[COPY.target[lang],[j.targetYear,j.degree,j.direction,j.category].map(v=>v||COPY.unknown[lang]).join(' / '),
  ...items.filter(x=>x.status==='checked').map(x=>`${x.label}: ${COPY.checked[lang]} — ${x.title??''}`)
 ]:[COPY.attribution[lang],...items.map(x=>`${x.label}: ${x.status==='checked'?COPY.checked[lang]:COPY.pending[lang]}${x.excerpt?'\n「'+x.excerpt+'」':''}${x.url?'\n'+x.url:''}${x.reasonText.length?'\n'+x.reasonText.join(' / '):''}`)]).join('\n').slice(0,8000)]));
 const result={planId:plan.id,version:plan.version,stepId:step.id,lang,target:{targetYear:j.targetYear,degree:j.degree,direction:j.direction,category:j.category},identity,sources,items,fields,materials,materialIds:officialDocs.map(d=>d.id).slice(0,10)};
 const sourceHash=await sha256({...result,stepVersion:step.version,materialRevisions:readGuards.map(g=>g.vals),documents:docs.map(d=>[d.id,d.version,d.url,d.text])});
 return{view:{...result,sourceHash} as JapanSourceRead,guards:readGuards};
}
