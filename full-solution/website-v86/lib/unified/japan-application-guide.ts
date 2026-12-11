// The built-in application guide is structured personal progress. It never represents admission or a completed application.
import {JAPAN_SOURCE_FIELDS} from './japan-source-read';
import type {GuideLang} from './guide-methods';
import {HOKKAIDO_APPLICATION_CATALOG,HOKKAIDO_SCHOOL_CODE,hokkaidoProgramOption,type HokkaidoProgramId} from './hokkaido-application-programs';
export type ApplicationProgramId=HokkaidoProgramId|'unsure'|'school'|'other';
export type ApplicationGoalId='requirements'|'labs'|'materials';
export type ApplicationOutcome='done'|'need_help'|'later';
export type ApplicationGuideState={release:1;programId:ApplicationProgramId|null;goalId:ApplicationGoalId|null;answers:Record<string,{optionId:string;at:string}>;actions:Record<string,{outcome:ApplicationOutcome;value?:string;personalText?:string;at:string}>;history?:{kind:'answer'|'action';key:string;value:string;at:string}[];startedAt:string;updatedAt:string};
export type ApplicationOption={id:string;label:string;description?:string;url?:string|null;scope?:string;groupId?:string;courseScope?:readonly ('master'|'doctor'|'professional')[]|null;checkedOn?:string;sourceUrl?:string;catalogSource?:string};
export const JAPAN_APPLICATION_FIELDS={zh:['申请核对表','今天先做的一件事'],ja:['出願準備リスト','今日やること'],en:['Application checklist','First thing today']} as const;
type SourceStep={origin?:string;kind?:string;ref?:{skillVersionId?:string|null};methodRef?:{id:string;step:number}|null;revisedFrom?:unknown;artifact?:{fields?:readonly string[]}};
export function japanApplicationGuideStepLanguage(plan:{japan?:unknown},step:SourceStep):GuideLang|null{
 if(!plan.japan||step.origin!=='method'||step.ref?.skillVersionId||step.methodRef?.id!=='japan-grad-application'||step.revisedFrom)return null;
 const source=step.methodRef.step===2&&step.kind==='prepare',final=step.methodRef.step===4&&step.kind==='try';
 if(!source&&!final)return null;const fields=step.artifact?.fields??[],sets=source?JAPAN_SOURCE_FIELDS:JAPAN_APPLICATION_FIELDS;
 return(['zh','ja','en'] as const).find(lang=>fields.length===sets[lang].length&&sets[lang].every((field,i)=>fields[i]===field))??null;
}
/** All official routes remain visible regardless of the learner's selected degree. Scope is explained, never silently filtered. */
export function applicationProgramOptions(schoolCode:string|null|undefined,lang:GuideLang,degree?:string):ApplicationOption[]{
 if(schoolCode!==HOKKAIDO_SCHOOL_CODE)return[{id:'school',label:{zh:'先从这所大学的资料开始',ja:'この大学の資料から始める',en:'Start with this university’s sources'}[lang],url:null}];
 return[...HOKKAIDO_APPLICATION_CATALOG.programs.map(p=>hokkaidoProgramOption(p.id,lang,degree)!),{id:'unsure',label:{zh:'还没确定，先了解可选方向',ja:'未定。まず選べる分野を知りたい',en:'Not decided; explore the available fields'}[lang],url:HOKKAIDO_APPLICATION_CATALOG.admissionsSource}];
}
/** Resolve saved IDs as well as current visible choices. Legacy `other` keeps its original central-directory URL. */
export function applicationProgramOption(schoolCode:string|null|undefined,id:string,lang:GuideLang,degree?:string):ApplicationOption|null{
 if(schoolCode===HOKKAIDO_SCHOOL_CODE){
  const known=hokkaidoProgramOption(id,lang,degree);if(known)return known;
  if(id==='other')return{id:'other',label:{zh:'全校招生目录（此前选择的其他研究科）',ja:'全学入試情報（以前選択したその他の大学院）',en:'University admissions directory (previous Other selection)'}[lang],url:HOKKAIDO_APPLICATION_CATALOG.admissionsSource,checkedOn:HOKKAIDO_APPLICATION_CATALOG.checkedOn,sourceUrl:HOKKAIDO_APPLICATION_CATALOG.catalogSource};
 }
 return applicationProgramOptions(schoolCode,lang,degree).find(p=>p.id===id)??null;
}
