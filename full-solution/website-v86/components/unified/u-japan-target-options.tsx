'use client';
import {useState} from 'react';
import {t,locale,keep} from '../poju/poju-i18n';
import {entryTermParts,entryTermValue,entryYears,targetOptionId,targetOptionValue,targetContentLanguage,JAPAN_TARGET_FIELDS,TARGET_OPTIONS,type TargetContentLanguage,type TargetField} from '../../lib/unified/japan-target-options';
import './u-japan-target-options.css';

export const JAPAN_TARGET_COPY={"term": {"label": "希望什么时候入学？", "help": "指希望开始就读的时间，不是提交申请的时间。"}, "degree": {"label": "想申请的学位或课程", "help": "选择希望申请的课程，不是目前已获得的学历。"}, "direction": {"label": "想研究哪个领域？", "help": "先选感兴趣的大方向，具体研究题目可以之后再确定。"}, "category": {"label": "准备通过哪种方式申请？", "help": "如一般入试、留学生特别选拔；还没确定也可以先继续了解。实际申请方式以学校当年的招生说明为准。"}} as const;
const TARGET_ARTIFACT_LABELS=['入学时间','申请课程','研究方向','申请方式'];
export function japanTargetArtifactLabel(field:string,fields?:readonly string[]):string|null{
 if(!fields||fields.length!==4)return null;
 const group=Object.values(JAPAN_TARGET_FIELDS).find(group=>group.every((name,i)=>name===fields[i]));
 const index=group?.findIndex(name=>name===field)??-1;return index<0?null:t(TARGET_ARTIFACT_LABELS[index]);
}
const TARGET_HEADLINES=new Set<string>([keep("先写清申请对象：入学年月、学位、研究方向和选拔类别（选拔类别不确定可以写「不确定」）。"), keep("まず出願の条件を書く：入学時期・課程・研究テーマ・選抜区分（区分が未定なら「未定」）。"), keep("First say what you are applying for: entry term, degree, research direction and admission category (write “unsure” if you do not know the category yet).")]);
export function isBuiltInJapanTargetStep(plan:{japan?:unknown},step:{kind?:string;instruction?:string;artifact?:{fields?:string[]}}):boolean{return !!targetContentLanguage(plan,step,step.artifact?.fields??[])&&TARGET_HEADLINES.has(step.instruction??'');}
const TARGET_FAILURE_HELP=new Set([keep('做不下去时，写下卡在哪里，先看最后一步的示范。'),keep('進めないときは、どこで止まったかを書き、最後のステップの見本を見る。'),keep('If you get stuck, write down where, and look at the example in the last step.')]);
export const japanTargetFailureHelp=(plan:any,step:any):string|null=>isBuiltInJapanTargetStep(plan,step)&&TARGET_FAILURE_HELP.has(step.failureHelp)?t('写下你想完成的事、希望达到的结果，或希望获得的帮助。'):null;
export const japanTargetInstructionHeadline=(instruction:string):string|null=>TARGET_HEADLINES.has(instruction)?t('选择希望申请的课程、入学时间和研究领域。'):null;
export const japanTargetStepHeadline=(plan:any,step:any):string|null=>isBuiltInJapanTargetStep(plan,step)?t('选择希望申请的课程、入学时间和研究领域。'):null;

export function JapanTargetOptions({id,label,field,value,contentLanguage,onChange,maxLength=8000}:{id:string;label:string;field:TargetField;value:string;contentLanguage:TargetContentLanguage;onChange:(value:string)=>void;maxLength?:number}){
 const displayLabel=t(JAPAN_TARGET_COPY[field].label),help=t(JAPAN_TARGET_COPY[field].help);
 const [other,setOther]=useState(false);
 const term=entryTermParts(value,contentLanguage);
 const selected=field==='term'?term.year:targetOptionId(field,value,contentLanguage);
 const custom=other||selected==='other';
 const pick=(id:string)=>{if(id==='other'){setOther(true);return;}setOther(false);if(field!=='term'){const next=targetOptionValue(field,id,contentLanguage);if(next!==null)onChange(next);}else{const next=entryTermValue(id,term.month==='unsure'?'':term.month,contentLanguage);if(next!==null)onChange(next);}};
 const others=<><option value="unsure">{t('还没确定')}</option><option value="other">{t('其他（自行填写）')}</option></>;
 const customEditor=custom?<label className="ug-target-other" htmlFor={id+'-other'}>{t('填写其他选项')}{/[\r\n]/.test(value)?<textarea id={id+'-other'} rows={3} maxLength={maxLength} value={value} onChange={e=>onChange(e.target.value)}/>:<input id={id+'-other'} type="text" maxLength={maxLength} value={value} onChange={e=>onChange(e.target.value)}/>}</label>:null;
 if(field==='term')return <fieldset className="ug-target-field"><legend>{displayLabel}</legend><p id={id+'-help'} className="pj-muted us-small">{help}</p><div className="ug-target-term">
  <label htmlFor={id}>{t('入学年份')}<select id={id} aria-describedby={id+'-help'} value={custom?'other':term.year} onChange={e=>pick(e.target.value)}><option value="">{t('请选择')}</option>{entryYears(new Date().getFullYear(),term.year).map(year=><option key={year} value={year}>{year}</option>)}{others}</select></label>
  <label htmlFor={id+'-month'}>{t('入学月份')}<select id={id+'-month'} aria-describedby={id+'-help'} value={custom?'':term.month} required={!custom&&/^\d{4}$/.test(term.year)} disabled={custom||!/^\d{4}$/.test(term.year)} onChange={e=>{const next=entryTermValue(term.year,e.target.value,contentLanguage);if(next!==null)onChange(next);}}><option value="">{t('请选择')}</option>{Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{new Intl.DateTimeFormat(locale(),{month:'long'}).format(new Date(2000,i,1))}</option>)}<option value="unsure">{t('还没确定')}</option></select></label>
 </div>{customEditor}</fieldset>;
 return <div className="ug-target-field"><label htmlFor={id}>{displayLabel}</label><p id={id+'-help'} className="pj-muted us-small">{help}</p><select id={id} aria-describedby={id+'-help'} value={custom?'other':selected} onChange={e=>pick(e.target.value)}><option value="">{t('请选择')}</option>{TARGET_OPTIONS[field].map(option=><option key={option.id} value={option.id}>{t(option.label)}</option>)}{others}</select>{customEditor}</div>;
}
