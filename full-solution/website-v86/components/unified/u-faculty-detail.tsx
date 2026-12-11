'use client';

import {useState} from 'react';
import {PRODUCT_NAME} from '../../lib/product-brand';
import {contentLanguage} from '../../lib/i18n/core';
import {currentLang,t} from '../poju/poju-i18n';
import {useU} from './u-api';
import {ErrorBox,Loading} from './u-kit';
import {AddReferenceSkill} from './u-add-reference';
import './u-faculty-detail.css';

type FacultyNotes={field:string;clue:string;steps:string[];unknowns:string[]};
type FacultyText={field?:string;translations?:Partial<Record<'en'|'ja',Partial<FacultyNotes>>>;roster?:{url:string;title:string}};
type FacultySource={title:string;url:string;role:string};
type MasterGuidance={program:string;roleLabel:string;sourceUrl:string;observedOn:string};
export type FacultyItem={
 kind:'jp_faculty';id:string;rev:number;
 data:FacultyNotes&FacultyText&{
  profileId:string;name:string;kana?:string;romaji?:string;title:string;affiliations:string[];
  profileUrl:string;profileUpdatedOn?:string;cluster:string;clueSourceUrl?:string;
  labName?:string;labUrl?:string;labEvidenceUrl?:string;catalogLabId?:string;
  relatedSources:FacultySource[];kakenId?:string;university:string;schoolCode:string;
  masterGuidance?:MasterGuidance[];
  evidence:'official-faculty'|'official-faculty-roster';checkedOn:string;
 };
};

export function facultyField(data:FacultyText){
 if(data.roster)return {text:data.field,lang:'ja'};
 const lang=contentLanguage(currentLang());
 const translated=lang==='zh'?undefined:data.translations?.[lang]?.field;
 return translated?{text:translated,lang}:{text:data.field,lang:'zh'};
}

const sourceRoles:Record<string,string>={
 lab:'研究室官网',research:'研究线索出处',kaken:'KAKEN 研究记录',admissions:'校方招生信息',profile:'校方导师档案原文',
};
const isFacultySource=(value?:string):value is string=>!!value&&/^https?:\/\/[^\s]+$/i.test(value);
function SourceLink({url,label}:{url?:string;label:string}){
 return isFacultySource(url)?<a href={url} target="_blank" rel="noopener noreferrer">{t(label)}</a>:null;
}

function CatalogLab({id,schoolCode}:{id:string;schoolCode:string}){
 const [open,setOpen]=useState(false);
 const record=useU<{item:{kind:string;id:string;rev:number;state:string;data:{name:string;url?:string;schoolCode?:string;cardKind?:string}}}>(
  open?`/ref/items/jp_lab/${encodeURIComponent(id)}`:null,
 );
 const lab=record.data?.item;
 const linked=lab?.kind==='jp_lab'&&lab.id===id&&Number.isInteger(lab.rev)&&lab.rev>0&&lab.state==='active'&&lab.data.cardKind==='lab'&&lab.data.schoolCode===schoolCode;
 return <details className="uj-add" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary className="us-small">{t('查看站内研究室记录')}</summary>
  {open?linked?<div><p className="us-small"><span lang="ja">{lab.data.name}</span>{isFacultySource(lab.data.url)?<> · <SourceLink url={lab.data.url} label="研究室官网"/></>:null}</p>
   <div className="u-actions"><AddReferenceSkill ref={{kind:'jp_lab',id:lab.id,rev:lab.rev}}/><a className="pj-btn quiet" href={'#/japan/ref/jp_lab/'+encodeURIComponent(lab.id)+'?rev='+lab.rev}>{t('看这份 Skill')}</a></div></div>
   :record.error?<ErrorBox error={record.error} onRetry={record.reload}/>:record.data?<p className="us-small">{t('这条研究室记录暂不可用，请查校方原文。')}</p>:<Loading/>:null}
 </details>;
}

export function FacultyDetail({item}:{item:FacultyItem}){
 const d=item.data,lang=contentLanguage(currentLang()),noteLang=lang==='zh'?undefined:lang;
 const translated=noteLang?d.translations?.[noteLang]:undefined;
 const field=facultyField(d);
 const kaken=d.kakenId?d.relatedSources.find(s=>s.role==='kaken'&&isFacultySource(s.url)):null;
 const masterGuidance=(d.masterGuidance??[]).filter(entry=>isFacultySource(entry.sourceUrl));
 const usedSources=new Set([d.profileUrl,d.labUrl,d.labEvidenceUrl,d.clueSourceUrl,kaken?.url,...masterGuidance.map(entry=>entry.sourceUrl)]);
 const sources=d.relatedSources.filter(s=>isFacultySource(s.url)&&!usedSources.has(s.url));
 const labProof=d.labEvidenceUrl??d.labUrl;
 return <div className="uj-record-proof uj-faculty-details">
  <p className="pj-muted us-small"><time dateTime={d.checkedOn}>{t('核对于 {d}',{d:d.checkedOn})}</time> · {t('资料库第 {r} 版',{r:item.rev})}</p>
  <dl className="uj-faculty-facts us-small">
   <dt>{t('校方职称')}</dt><dd lang="ja">{d.title}</dd>
   <dt>{t('校方任职')}</dt><dd><ul lang="ja">{d.affiliations.map(a=><li key={a}>{a}</li>)}</ul></dd>
   {d.kana||d.romaji?<><dt>{t('姓名读法')}</dt><dd>{d.kana?<span lang="ja">{d.kana}</span>:null}{d.kana&&d.romaji?' · ':null}{d.romaji?<span lang="ja-Latn">{d.romaji}</span>:null}</dd></>:null}
   {d.kakenId?<><dt>{t('KAKEN 研究者编号')}</dt><dd><code>{kaken?<a href={kaken.url} target="_blank" rel="noopener noreferrer">{d.kakenId}</a>:d.kakenId}</code></dd></>:null}
   {d.roster?<><dt>{t('校方具名教员名录')}</dt><dd><SourceLink url={d.roster.url} label="打开校方名单"/>{d.profileUrl!==d.roster.url?<> · <SourceLink url={d.profileUrl} label="打开校方关联页"/></>:null}</dd></>:
    <><dt>{t('校方导师档案原文')}</dt><dd><SourceLink url={d.profileUrl} label="打开校方档案"/>{d.profileUpdatedOn?<span className="pj-muted"> · <time dateTime={d.profileUpdatedOn}>{t('校方档案更新于 {d}',{d:d.profileUpdatedOn})}</time></span>:null}</dd></>}
   {d.labName&&labProof?<><dt>{t('关联研究室')}</dt><dd><span lang="ja">{d.labName}</span> · <SourceLink url={labProof} label="核对研究室归属"/>{d.labUrl&&d.labUrl!==labProof?<> · <SourceLink url={d.labUrl} label="研究室官网"/></>:null}
    {d.catalogLabId?<CatalogLab id={d.catalogLabId} schoolCode={d.schoolCode}/>:null}</dd></>:null}
   <dt>{t('研究方向')}</dt><dd lang={field.lang}>{field.text}</dd>
  </dl>
  {masterGuidance.length?<div className="uj-faculty-research">
   <p className="us-small"><b>{t('校方修士指导名单')}</b></p>
   <ul className="uj-record-sources us-small">{masterGuidance.map(entry=><li key={`${entry.sourceUrl}:${entry.program}`}>
    <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" lang="ja">{entry.program}</a> · <span lang="ja">{entry.roleLabel}</span> · <time dateTime={entry.observedOn}>{t('核对于 {d}',{d:entry.observedOn})}</time>
   </li>)}</ul>
  </div>:null}
  <div className="uj-faculty-research">
   <p className="us-small"><b>{t('可以继续追查的研究线索')}</b></p>
   <p lang={translated?.clue?noteLang:'zh'}>{translated?.clue??d.clue}</p>
   <p className="us-small"><SourceLink url={d.clueSourceUrl} label="研究线索出处"/></p>
  </div>
  <div className="uj-faculty-guidance">
   <p className="us-small"><b>{t('{brand} 整理的准备步骤',{brand:PRODUCT_NAME})}</b></p>
   <ol className="us-small" lang={translated?.steps?noteLang:'zh'}>{(translated?.steps??d.steps).map((step,i)=><li key={i}>{step}</li>)}</ol>
   <p className="us-small"><b>{t('按目标年度核对')}</b></p>
   <ul className="us-small" lang={translated?.unknowns?noteLang:'zh'}>{(translated?.unknowns??d.unknowns).map((note,i)=><li key={i}>{note}</li>)}</ul>
   {sources.length?<ul className="uj-record-sources uj-faculty-sources us-small">{sources.map((s,i)=><li key={`${s.url}:${i}`}>
    <span className="pj-muted">{t(sourceRoles[s.role]??'官方出处')} · </span><a href={s.url} target="_blank" rel="noopener noreferrer" lang="ja">{s.title}</a>
   </li>)}</ul>:null}
  </div>
 </div>;
}
