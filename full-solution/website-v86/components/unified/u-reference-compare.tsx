'use client';

import {useEffect,useId,useRef,type ReactNode} from 'react';
import {keep,t} from '../poju/poju-i18n';
import {facultyField,type FacultyItem} from './u-faculty-detail';
import './u-reference-compare.css';

type Source={role:string;url:string};
export type CompareCandidate={
 kind:'jp_school'|'jp_lab'|'jp_faculty';id:string;rev:number;labCount?:number;directoryCount?:number;
 school?:{name:string;code:string}|null;
 data:{name:string;university?:string;schoolCode?:string;prefecture?:string;ownership?:string;
  field?:string;path?:string;url?:string;directoryUrl?:string;admissionsUrl?:string;
  checkedOn?:string;evidence?:string;site?:{url?:string};
  skill?:{evidence?:string;checkedOn?:string;sources?:Source[]}}&Partial<Pick<FacultyItem['data'],
   'profileId'|'profileUrl'|'title'|'affiliations'|'labName'|'labEvidenceUrl'|'labUrl'|'masterGuidance'|'translations'>>;
};
export const compareKey=({kind,id}:CompareCandidate)=>`${kind}:${id}`;

const ownership:Record<string,string>={national:'国立',public:'公立',private:'私立'};
const evidence:Record<string,string>={
 'institution-record':'学校身份记录',
 'official-detail':'已核到校方详情页',
 'official-directory':'只核到校方目录列名',
 'official-faculty':'校方教员档案已核对',
};
const missing=()=> <span className="pj-muted">{t('本库未收录')}</span>;
const original=(value?:string|null)=>value?<span lang="ja">{value}</span>:missing();

function officialLink(url:string|undefined,label:string){
 if(!url||!/^https?:\/\//i.test(url))return missing();
 return <a href={url} target="_blank" rel="noopener noreferrer">{t(label)}</a>;
}

type Row={label:string;value:(item:CompareCandidate)=>ReactNode};
const schools:Row[]=[
 {label:'学校代码',value:x=><code>{x.id}</code>},
 {label:'地区',value:x=>original(x.data.prefecture)},
 {label:'设立类别',value:x=>x.data.ownership&&ownership[x.data.ownership]?t(ownership[x.data.ownership]):missing()},
 {label:'本库收录',value:x=>t('研究室 {a} 个，研究目录 {b} 个',{a:x.labCount??0,b:x.directoryCount??0})},
];
const labs:Row[]=[
 {label:'所属大学',value:x=>{
  const code=x.data.schoolCode??x.school?.code;
  return <>{original(x.data.university??x.school?.name)} {code?<code>{code}</code>:null}</>;
 }},
 {label:'学部或研究方向',value:x=>original(x.data.field)},
 {label:'目录内位置',value:x=>original(x.data.path)},
];
const faculty:Row[]=[
 labs[0],
 {label:'校方职称',value:x=>original(x.data.title)},
 {label:'校方任职',value:x=>x.data.affiliations?.length?<ul className="uj-compare-list" lang="ja">
  {x.data.affiliations.map(a=><li key={a}>{a}</li>)}
 </ul>:missing()},
 {label:'研究方向',value:x=>{const field=facultyField(x.data);return field.text?<span lang={field.lang}>{field.text}</span>:missing();}},
 {label:'关联研究室',value:x=>{
  const url=x.data.labEvidenceUrl??x.data.labUrl;
  return x.data.labName&&url?<><span lang="ja">{x.data.labName}</span><br/>{officialLink(url,'核对研究室归属')}</>:missing();
 }},
 {label:'校方修士指导名单',value:x=>{
  const entries=x.data.masterGuidance?.filter(g=>g.roleLabel===keep('研究指導教員')&&/^https:\/\//i.test(g.sourceUrl));
  return entries?.length?<ul className="uj-compare-list" lang="ja">{entries.map(g=><li key={g.program+g.sourceUrl}>
   <a href={g.sourceUrl} target="_blank" rel="noopener noreferrer">{g.program}</a>
  </li>)}</ul>:missing();
 }},
];
const verification:Row[]=[
 {label:'证据级别',value:x=>{
  const level=x.data.evidence??x.data.skill?.evidence;
  return level&&evidence[level]?t(evidence[level]):missing();
 }},
 {label:'核对日期',value:x=>{
  const date=x.data.checkedOn??x.data.skill?.checkedOn;
  return date?<time dateTime={date}>{date}</time>:missing();
 }},
];
const revision:Row={label:'记录版本',value:x=>x.rev};
const proof:Row[]=[
 ...verification,
 {label:'官方出处',value:x=>x.kind==='jp_school'?officialLink(x.data.site?.url,'学校官网'):officialLink(
  x.data.url??x.data.directoryUrl,x.data.evidence==='official-directory'?'校方研究目录':'校方原文',
 )},
 {label:'招生入口',value:x=>officialLink(x.data.admissionsUrl??x.data.skill?.sources?.find(s=>s.role==='admissions')?.url,'打开招生入口')},
 revision,
];
const facultyProof:Row[]=[
 ...verification,
 {label:'校方导师档案原文',value:x=>officialLink(x.data.profileUrl,'打开校方档案')},
 {label:'招生与接收',value:()=>t('待按目标年度核对')},
 revision,
];

export function ReferenceCompare({kind,candidates,busy,onChoose,onRemove,onClose}:{
 kind:CompareCandidate['kind'];candidates:CompareCandidate[];busy:boolean;
 onChoose:(x:CompareCandidate)=>void;onRemove:(x:CompareCandidate)=>void;onClose:()=>void;
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const closeButton=useRef<HTMLButtonElement>(null);
 const headingId=useId(),noteId=useId();
 const isSchool=kind==='jp_school';
 const isFaculty=kind==='jp_faculty';
 const rows=isFaculty?[...faculty,...facultyProof]:[...(isSchool?schools:labs),...proof];
 const columnId=(item:CompareCandidate)=>`${headingId}-${item.id}`;
 useEffect(()=>{if(dialog.current&&!dialog.current.open)dialog.current.showModal();},[]);
 const back=()=>{dialog.current?.close();onClose();};
 return <dialog className="uj-compare-dialog" ref={dialog} aria-labelledby={headingId} aria-describedby={noteId}
  onCancel={e=>{e.preventDefault();back();}}>
  <header className="uj-compare-header">
   <h2 id={headingId}>{t(isFaculty?'比较导师':isSchool?'比较大学':'比较研究室')}</h2>
   <button className="pj-btn quiet" ref={closeButton} type="button" onClick={back}>{t('返回检索')}</button>
  </header>
  <p className="pj-muted us-small" id={noteId}>{t('申请资格、日期和导师接收情况请以对应年度的校方要项为准。')}</p>
  <div className="uj-compare-scroll" tabIndex={0} role="region" aria-label={t('候选对照表')}>
   <table className="uj-compare-table">
    <thead><tr><th scope="col">{t('比较项目')}</th>{candidates.map(x=><th scope="col" id={columnId(x)} key={compareKey(x)}
     aria-label={[x.data.name,isSchool?x.id:x.data.university??x.school?.name,isFaculty?facultyField(x.data).text:x.data.field,isFaculty?x.data.profileId:undefined].filter(Boolean).join(' · ')}>
     <span lang="ja">{x.data.name}</span>
     {isFaculty&&x.data.profileId?<code className="pj-muted">{x.data.profileId}</code>:null}
    </th>)}</tr></thead>
    <tbody>
     {rows.map(row=><tr key={row.label}>
      <th scope="row">{t(row.label)}</th>
      {candidates.map(x=><td key={compareKey(x)}>{row.value(x)}</td>)}
     </tr>)}
     <tr><th scope="row">{t('继续准备')}</th>{candidates.map(x=><td key={compareKey(x)}>
      <div className="uj-compare-actions">
       <button className="pj-btn primary" type="button" aria-describedby={columnId(x)} disabled={busy} onClick={()=>{dialog.current?.close();onChoose(x);}}>{t(isFaculty?'用这位导师':isSchool?'用这所大学':'用这个研究室')}</button>
       <button className="pj-link" type="button" aria-describedby={columnId(x)} onClick={()=>{
        if(candidates.length===1)dialog.current?.close();else closeButton.current?.focus();
        onRemove(x);
       }}>{t('从比较中移除')}</button>
      </div>
     </td>)}</tr>
    </tbody>
   </table>
  </div>
 </dialog>;
}
