'use client';
import {useState} from 'react';
import {t} from '../poju/poju-i18n';
import {useU} from './u-api';
import {ErrorBox,Loading,When} from './u-kit';
import {LANGS} from '../../lib/i18n/core';
import {sourceLanguageTag} from '../../lib/unified/source-review';

export function TaskSourceStatus({thread,revision=0,onReview,onLocate}:{thread:string;revision?:number;onReview?:(messageId:string)=>void;onLocate?:(messageId:string,index:number)=>void}){
 const [open,setOpen]=useState(false),[cursor,setCursor]=useState<string[]>([]),q=useU<any>(open?'/workspace/conversations/'+thread+'/source-status'+(cursor.length?'?cursor='+encodeURIComponent(cursor.at(-1)!):''):null,[revision]);
 return <details className="co-panel" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('来源有变化')}</summary>{open?<>
  <p>{t('仅按仍获准的资料继续；不可用旧稿保留占位，不自动复制其中内容。')}</p><ErrorBox error={q.error} onRetry={q.reload}/>{!q.data&&!q.error?<Loading/>:null}
  {!q.error&&q.data?<><h3>{t('本任务资料')}</h3>{q.data.materials.map((m:any)=><p key={m.id} dir="auto">{m.available&&m.title?m.title:t('资料已不可用，原文不再展示。')} · {t('版本 {n}',{n:m.version})}{m.latestVersion&&m.latestVersion!==m.version?' / '+t('资料库最新版本 {n}',{n:m.latestVersion}):''} · {t(m.available?'仍可阅读':'资料已不可用，原文不再展示。')}</p>)}
   {q.data.items.map((v:any)=><section key={v.messageId}><p><When at={v.at}/> · {t(v.readable&&!v.blockedSaved?'仍可阅读':'资料已不可用，原文不再展示。')}</p>
    {v.sourceChanges?.length?<details><summary>{t('更新预览')}</summary><p>{t('影响范围按生成时的来源记录确定，尚未逐句判断哪些结论需要改写。')}</p>{v.sourceChanges.map((s:any,i:number)=><p key={s.id+':'+i}>{t('原依据版本 {before}；当前采用版本 {after}',{before:s.oldVersion??'—',after:s.currentVersion??'—'})} · {t(({withdrawn:'已撤回',version_changed:'版本已变化',scope_changed:'许可范围已变化',unavailable:'资料暂不可用',reference_changed:'来源核查已变化'} as Record<string,string>)[s.reason]??'等待确认')}</p>)}<p>{t('先核对仍获准的新依据，再给出修改建议；不会自动覆盖原稿。')}</p>{!q.data.canReview?<p>{t('请先在本任务资料中重新确认不可用的版本。')}</p>:null}{onReview?<button type="button" className="pj-btn" disabled={!q.data.canReview} onClick={()=>onReview(v.messageId)}>{t('把核对要求带回对话')}</button>:null}</details>:null}
    {v.readable&&onLocate?v.artifacts?.map((a:any)=><button type="button" className="pj-btn quiet" key={a.index} onClick={()=>onLocate(v.messageId,a.index)}>{a.title||t('成果工作区')}</button>):null}
   </section>)}
  </>:null}<div className="co-actions"><button type="button" className="pj-btn quiet" disabled={!cursor.length} onClick={()=>setCursor(cursor.slice(0,-1))}>{t('上一页')}</button><button type="button" className="pj-btn quiet" disabled={!q.data?.nextCursor||!!q.error} onClick={()=>setCursor([...cursor,q.data.nextCursor])}>{t('下一页')}</button></div>
 </>:null}</details>;
}
export function TaskEvidenceCitation({thread,messageId}:{thread:string;messageId:string}){
 const [open,setOpen]=useState(false),[reading,setReading]=useState<Record<string,string>>({}),q=useU<any>(open?'/workspace/conversations/'+thread+'/'+messageId+'/evidence':null);
 return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('查看依据')}</summary>{open?<><ErrorBox error={q.error} onRetry={q.reload}/>{!q.data&&!q.error?<Loading/>:null}{q.data?.available===false?<p>{t('资料已不可用，原文不再展示。')}</p>:null}{!q.error?q.data?.citations?.map((c:any,index:number)=>{const key=c.sourceId+':'+index,lang=reading[key]??sourceLanguageTag(c.language)??'';return <section key={key}><strong dir="auto">{c.title}</strong>{c.matched?<><label>{t('原文朗读语言')}<select value={lang} onChange={e=>setReading({...reading,[key]:e.target.value})}><option value="">{t('未声明')}</option>{lang&&!LANGS.some(l=>l.id===lang)?<option value={lang}>{lang}</option>:null}{LANGS.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</select></label><blockquote dir="auto" lang={lang}>{c.quote}</blockquote></>:<p>{t('引用未重新匹配')}</p>}{c.url?<a dir="ltr" href={c.url+(c.page?'#page='+c.page:'')} target="_blank" rel="noreferrer noopener">{c.page?t('PDF 物理第 {n} 页',{n:c.page}):t('查看原文')}</a>:null}{c.version?<span> · {t('版本 {n}',{n:c.version})}</span>:null}{c.at?<p><When at={c.at}/></p>:null}{c.partial?<p>{t('已读取部分原文')}</p>:null}<p>{t('原文仅按已列片段核查，未宣称全文覆盖。')}</p></section>;}):null}</>:null}</details>;
}
