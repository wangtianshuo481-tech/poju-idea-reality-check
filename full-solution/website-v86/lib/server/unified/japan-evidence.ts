import type {Ctx} from './db';
import {refRevision} from './reflib';
import type {LabWithSkill, SchoolWithSkill} from '../../unified/ref-skills';
import type {JapanCheck, PlanJapan} from '../../unified/guide-logic';
import {CHECK_DEF, CHECK_KEYS, sameTarget, type CheckKey} from '../../unified/evidence-check';
import type {GuideLang} from '../../unified/guide-methods';
import {facultyAdmissions,type FacultyData} from './faculty-pilot';

export const japanCheckKeys=(task:PlanJapan|null|undefined):CheckKey[]=>task?.labId||task?.facultyId?[...CHECK_KEYS]:['admission'];
const facultyLabels={
 accept:{zh:'导师接收情况和事前联系要求',ja:'教員の受け入れと事前連絡の要件',en:'Supervisor acceptance and prior contact requirements'},
 topic:{zh:'所选导师公开的研究主题',ja:'選んだ教員の公開研究テーマ',en:'Published research of the selected faculty member'},
};
export const japanCheckLabel=(task:PlanJapan,key:CheckKey,lang:GuideLang)=>
 task.facultyId&&key!=='admission'?facultyLabels[key][lang]:CHECK_DEF[key].label[lang];

/** Use the task's pinned library records to identify the source, never the title of an imported file. */
type EvidenceAuthority={urls:string[];facultyTopic?:string;facultyAdmission?:string|null};
export async function japanEvidenceAuthority(c: Ctx, task: PlanJapan):Promise<EvidenceAuthority> {
 const urls = new Set<string>();
 let selectedFaculty:FacultyData|undefined;
 const add = (url?: string | null) => { if (url) urls.add(url); };
 for (const ref of task.refs) {
  if (ref.kind === 'jp_school') {
   const school = (await refRevision(c, 'jp_school', ref.id, ref.rev))?.data as SchoolWithSkill | undefined;
   add(school?.site?.url);
   for (const source of school?.skill?.sources ?? []) if (source.role === 'university' || source.role === 'admissions') add(source.url);
  } else if (ref.kind === 'jp_lab' && ref.id === task.labId) {
   const lab = (await refRevision(c, 'jp_lab', ref.id, ref.rev))?.data as LabWithSkill | undefined;
   add(lab?.url);
   add(lab?.admissionsUrl);
   for (const source of lab?.skill?.sources ?? []) if (source.role === 'admissions') add(source.url);
  } else if (ref.kind === 'jp_faculty' && ref.id === task.facultyId) {
   selectedFaculty = (await refRevision(c, 'jp_faculty', ref.id, ref.rev))?.data as FacultyData | undefined;
   add(selectedFaculty?.profileUrl);
   for (const source of selectedFaculty?.skill.sources ?? []) if (source.role === 'admissions') add(source.url);
  }
 }
 return {urls:[...urls],facultyTopic:selectedFaculty?.profileUrl,
  facultyAdmission:selectedFaculty?.admissions?facultyAdmissions(selectedFaculty,task.degree,task.category).url:undefined};
}

function sourceUrl(value: string | null) {
 if (!value) return null;
 try {
  const url = new URL(value);
  return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url : null;
 } catch {
  return null;
 }
}

export function matchesJapanAuthority(value: string | null, authorityUrls: string[]) {
 const url = sourceUrl(value);
 if (!url) return false;
 return authorityUrls.some(value => {
  const authority = sourceUrl(value);
  if (!authority) return false;
  const academicDomain = authority.hostname.match(/(?:^|\.)([^.]+\.ac\.jp)$/)?.[1];
  if (academicDomain) return url.hostname === academicDomain || url.hostname.endsWith('.' + academicDomain);
  // Some institutions publish on shared hosts. Match the catalogued address there, not every page on the host.
  return url.origin === authority.origin && url.pathname === authority.pathname && url.search === authority.search;
 });
}

export function matchesJapanEvidenceSource(value:string|null,key:CheckKey,authority:EvidenceAuthority){
 const topic=key==='topic'&&authority.facultyTopic!==undefined;
 const admission=key==='admission'&&authority.facultyAdmission!==undefined;
 if(!topic&&!admission)return matchesJapanAuthority(value,authority.urls);
 const original=sourceUrl(value),entry=sourceUrl((topic?authority.facultyTopic:authority.facultyAdmission)??null);
 if(!original||!entry||original.origin!==entry.origin)return false;
 const path=entry.pathname.replace(/\/+$/,'');
 const same=original.pathname.replace(/\/+$/,'')===path&&original.search===entry.search;
 // Program admissions may link a document in the same branch. Other departments at the same institution do not qualify.
 return same||!!(admission&&path&&!entry.search&&original.pathname.startsWith(path+'/'));
}

/** Also re-check older records on read: a content match alone never confirms the issuing institution. */
export function japanEvidenceState(task: PlanJapan, key: CheckKey, check: JapanCheck | undefined, authority: EvidenceAuthority) {
 const evidence = check?.evidence;
 const reasons = [...(evidence?.reasons ?? [])];
 if (check?.status === 'checked') {
  if (!matchesJapanEvidenceSource(evidence?.url ?? null, key, authority)) reasons.push('source_unconfirmed');
  if (evidence?.target && CHECK_DEF[key].byTarget && !sameTarget(evidence.target, task)) reasons.push('target_changed');
  if (task.facultyId&&key==='accept') reasons.push('faculty_acceptance_manual');
 }
 const status = check?.status === 'checked' && !reasons.length ? 'checked' : 'pending';
 return {status, reasons} as const;
}
