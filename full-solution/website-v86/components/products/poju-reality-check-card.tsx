'use client';

import {useId,useState} from 'react';
import {t,useLang} from '../poju/poju-i18n';
import {ErrorBox} from '../unified/u-kit';
import {currentSpace,u,type UError} from '../unified/u-api';
import {SaveToLibrary} from '../unified/u-saved-library';
import {POJU_CHECK_DOWNLOAD,POJU_CHECK_INSTALL,POJU_CHECK_VERSION_ID} from '../../lib/unified/poju-reality-check';
import {CONTENT_LANGS,contentLanguage,isContentLang,type ContentLang} from '../../lib/i18n/core';

export function PojuRealityCheckCard({go}:{go:(hash:string)=>void}){
 const headingId=useId();
 const {lang:pageLang}=useLang();
 const [zipLang,setZipLang]=useState<ContentLang|null>(null);
 const language=zipLang??contentLanguage(pageLang);
 const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 const add=async()=>{
  if(busy)return;
  setBusy(true);setErr(null);
  const space=currentSpace();
  try{const {versionId}=await u<{versionId:string}>('POST',POJU_CHECK_INSTALL);if(currentSpace()===space)go('#/learn/'+versionId);}
  catch(e){setErr(e as UError);}finally{setBusy(false);}
 };
 return <section className="pd-card" aria-labelledby={headingId}>
  <h2 id={headingId}>{t('破局 AI · 现实约束核查')}</h2>
  <p>{t('找出会改变选择的条件，记录原文出处或待核缺口，再定一个十分钟内能做的动作。站内免费，不调用 AI 或联网查证。')}</p>
  <div className="pd-row">
   <button type="button" className="pj-btn primary" onClick={()=>void add()} disabled={busy}>{busy?t('正在加入…'):t('加入技能库并打开')}</button>
   <SaveToLibrary target={{kind:'version',id:POJU_CHECK_VERSION_ID}}/>
   <label className="pd-field"><span>{t('ZIP 说明语言')}</span>
    <select value={language} onChange={e=>{if(isContentLang(e.target.value))setZipLang(e.target.value);}}>
     {CONTENT_LANGS.map(lang=><option key={lang.id} value={lang.id} lang={lang.html}>{lang.label}</option>)}
    </select>
   </label>
   <a className="pj-btn" href={'/api/v2'+POJU_CHECK_DOWNLOAD+'?lang='+language} download>{t('下载可导入 ZIP')}</a>
  </div>
  <p className="pj-muted us-small">{t('ZIP 可在创作中心导入为草稿。阅读说明使用所选语言，导入后的指导文件和字段键保留中文版原样。外部助手的功能和使用费用由宿主决定。')}</p>
  <ErrorBox error={err}/>
 </section>;
}
