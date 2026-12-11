'use client';
// 分身研究室 (2026-11-10): a self's own research room. The owner chooses public topics and keywords (and agrees they may be
// sent out); the self searches public web pages through the existing research run (one model call with web search,
// only those words are sent — never the owner's materials, goals or chats) and files a short summary with its sources.
// Results stay in the room until the owner adds one to the self's materials, so they never crowd out the owner's own
// documents in tasks.
import {useMemo,useState} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {PUBLIC_TOPICS,publicTopicQuery} from '../../lib/studio-types';
import {opId,when,type Request} from './poju-api';
import {plainText,researchTitle} from './poju-plaza-model';
import {t,tx,currentLang} from './poju-i18n';

/** Search words in the quotation marks of the current language (the words themselves are sent as they are). */
const corner=(s:string)=>currentLang()==='en'?`"${s}"`:`「${s}」`;


export function Research({world,self,request,onChanged}:{world:StudioWorld;self:any;request:Request;onChanged:()=>Promise<void>}){
 const g=world.generation,ws=((world as any).workspaces??[]).find((w:any)=>w.selfId===self.id);
 const [topics,setTopics]=useState<string[]>(ws?.publicTopics??[]),[keywords,setKeywords]=useState<string>(ws?.publicKeywords??''),[consent,setConsent]=useState<boolean>(!!ws?.publicKeywordConsent);
 const [busy,setBusy]=useState<''|'save'|'search'>(''),[msg,setMsg]=useState(''),[err,setErr]=useState(''),[confirming,setConfirming]=useState(false);
 const saved=!!ws&&JSON.stringify([...(ws.publicTopics??[])].sort())===JSON.stringify([...topics].sort())&&(ws.publicKeywords??'')===keywords.trim()&&!!ws.publicKeywordConsent===consent&&(ws.skills??[]).includes('sources');
 const query=[publicTopicQuery(topics),consent?keywords.trim():''].filter(Boolean).join('；');
 const results=useMemo(()=>(world.materials as any[]).filter(m=>m.selfId===self.id&&m.origin==='model_search_summary'&&!m.deletion).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))),[world.materials,self.id]);
 const runs=((world as any).runs??[]).filter((r:any)=>r.kind==='search'&&r.selfId===self.id).sort((a:any,b:any)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 const ai=!!(world as any).ai?.configured;
 const save=async()=>{if(!ws)return;if(keywords.trim()&&!consent){setErr('写了关键词，请先勾选「这些词可以发出去做公开查找」。');return;}setBusy('save');setErr('');setMsg('');
  try{await request(`/api/workspaces/${ws.id}`,{generation:g,operationId:opId(),baseVersion:ws.version,baseSelfVersion:self.version,profileId:ws.profileId??null,profileVersion:ws.profileVersion??null,purpose:ws.purpose,situationTags:ws.situationTags??[],situationText:ws.situationText??'',situationKind:ws.situationKind??'real',publicTopics:topics,publicKeywords:keywords.trim(),publicKeywordConsent:consent&&!!keywords.trim(),autoResearch:false,customSkills:ws.customSkills??[],skills:[...new Set([...(ws.skills??[]),'sources'])]},'PATCH');
   await onChanged();setMsg('研究主题已保存。用这个分身的事项，下次发送前会请你点一下「重新确认」。');}catch(e:any){setErr(e.message);}finally{setBusy('');}};
 const search=async()=>{const cur=((world as any).workspaces??[]).find((w:any)=>w.selfId===self.id);if(!cur)return;setBusy('search');setErr('');setMsg('');setConfirming(false);
  try{let run=(await request('/api/research',{generation:g,operationId:opId(),selfId:self.id,workspaceVersion:cur.version})).run;
   if(run.status==='planning')run=(await request(`/api/research/${encodeURIComponent(run.id)}/execute`,{generation:g,operationId:opId()})).run;
   if(run.status==='failed')throw Object.assign(Error(run.error?.message||'这次没有查找完成。'),{code:run.error?.code});
   // keep the new summary in the room until the owner adds it
   const w=await request('/api/world');const fresh=(w.materials as any[]).find(m=>m.searchOrigin?.runId===run.id);
   if(fresh?.attached)await request(`/api/materials/${fresh.id}`,{generation:g,operationId:opId(),baseVersion:fresh.version,attached:false},'PATCH');
   await onChanged();setMsg('研究完成：结果在下面。看过觉得有用，再点「加入资料」。');
  }catch(e:any){setErr(e.code==='model_not_configured'?'AI 还没有连接，这次没有联网。':e.code==='search_not_executed'?'这次没有拿到实际的网页搜索记录，不算完成；可以稍后再试。':e.message);await onChanged().catch(()=>{});}finally{setBusy('');}};
 const attach=async(m:any,on:boolean)=>{setErr('');try{await request(`/api/materials/${m.id}`,{generation:g,operationId:opId(),baseVersion:m.version,attached:on},'PATCH');await onChanged();setMsg(on?'已加入它的资料，会带入事项和对话（一件事最多带入 3 份）。':'已不再带入；结果仍留在研究室。');}catch(e:any){setErr(e.message);}};
 const toggle=(k:string)=>setTopics(x=>x.includes(k)?x.filter(y=>y!==k):x.length<4?[...x,k]:x);
 if(!ws)return <section className="pj-card"><h3>{t('研究室')}</h3><p className="pj-muted">{t('这个分身还没有记录本，暂时不能研究。可以在「关于我」里新建一个分身来用研究室。')}</p></section>;
 return <div className="pj-research">
  {(msg||err)&&<p className={err?'pj-error':'pj-info'} role="status">{tx(err||msg)}</p>}
  <section className="pj-card">
   <h3>{t('研究什么')} <small className="pj-muted">{t('只发出你在这里确认的词，不发你的资料、目标和对话')}</small></h3>
   <div className="pj-research-topics" role="group" aria-label={t('公开主题（最多 4 个）')}>{Object.entries(PUBLIC_TOPICS).map(([k,v])=><button key={k} type="button" aria-pressed={topics.includes(k)} onClick={()=>toggle(k)}>{t(v.label)}</button>)}</div>
   <label className="pj-research-kw">{t('自己的关键词（可选）')}<input value={keywords} maxLength={120} onChange={e=>setKeywords(e.target.value)} placeholder={t('例如：2027届 用户研究 校招 作品集要求')}/></label>
   {keywords.trim()&&<label className="pj-research-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{t('这些词可以发出去做公开查找（不要写姓名、学校全名这类能认出你的信息）')}</label>}
   <div className="pj-row"><button className="pj-btn" disabled={busy!==''||saved||(!topics.length&&!keywords.trim())} onClick={()=>void save()}>{busy==='save'?t('正在保存…'):saved?t('已保存'):t('保存研究主题')}</button></div>
  </section>
  <section className="pj-card">
   <h3>{t('开始研究')}</h3>
   {!saved?<p className="pj-muted">{t('先保存上面的研究主题。')}</p>:!query?<p className="pj-muted">{t('还没有可以查找的主题。')}</p>
    :confirming?<div className="pj-research-confirm"><p>{t('这次会发出去查找：')}<b>{corner(query)}</b></p><p className="pj-muted">{t('只发这些词。调用一次 AI（含网页搜索），结果是模型整理的摘要和来源链接。')}</p><div className="pj-row"><button className="pj-btn primary" disabled={busy!==''||!ai} onClick={()=>void search()}>{t('确认，开始研究')}</button><button className="pj-btn quiet" onClick={()=>setConfirming(false)}>{t('取消')}</button></div></div>
    :<div className="pj-row"><button className="pj-btn primary" disabled={busy!==''||!ai} onClick={()=>setConfirming(true)}>{busy==='search'?t('正在上网查找…（约半分钟）'):t('让它去研究')}</button>{!ai&&<span className="pj-muted">{t('AI 还没有连接。')}</span>}</div>}
  </section>
  <section className="pj-card">
   <h3>{t('研究结果')} <small className="pj-muted">{t('模型整理的公开摘要，不是网页原文，也没有经过独立核实；请点来源核对')}</small></h3>
   {results.length?<ul className="pj-research-list">{results.map(m=><li key={m.id}>
    <header><strong>{researchTitle(m.title)}</strong><small>{when(m.createdAt)}</small></header>
    <details><summary>{plainText(m.text).replace(/\s+/g,' ').slice(0,90)}{plainText(m.text).length>90?'…':''}</summary><p className="pj-research-text">{plainText(m.text)}</p></details>
    {(m.searchOrigin?.citations??[]).length>0&&<ol className="pj-research-src">{m.searchOrigin.citations.slice(0,8).map((c:any,i:number)=><li key={i}><a href={c.url} target="_blank" rel="noreferrer noopener">{c.title||c.url}</a></li>)}</ol>}
    <div className="pj-row">{m.attached?<><span className="pj-tag">{t('已加入资料')}</span><button className="pj-link" onClick={()=>void attach(m,false)}>{t('不再带入')}</button></>:<button className="pj-btn" onClick={()=>void attach(m,true)}>{t('加入资料')}</button>}</div>
   </li>)}</ul>:<p className="pj-muted">{t('还没有研究结果。')}</p>}
  </section>
  {runs.length>0&&<section className="pj-card"><h3>{t('研究记录')}</h3><ul className="pj-research-runs">{runs.slice(0,12).map((r:any)=><li key={r.id}><span className="pj-tag" data-state={r.status}>{r.status==='completed'?t('完成'):r.status==='failed'?t('没有完成'):r.status==='cancelled'?t('已停止'):t('进行中')}</span><span>{corner(String(r.input??'').slice(0,60))}{r.status==='failed'&&r.error?.message?' · '+tx(r.error.message):''}</span><small>{when(r.createdAt)}</small></li>)}</ul></section>}
 </div>;
}
