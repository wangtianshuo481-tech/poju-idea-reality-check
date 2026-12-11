'use client';
// 规则核查 (2026-11-09): approve a few public conditions, see the exact search words, then read what was checked
// against the original text, what is still 待核 (with a checking action) and which similar rules do not apply.
// Plus 本轮工作: one list of what this task has now — rule check, materials brought in, main draft — read from the task.
import {useEffect,useState} from 'react';
import {RULE_TOPICS,RULE_TOPIC_LABELS,RULE_SOURCE_KIND_LABELS,RULE_VERDICT_LABELS,RULE_CHECK_STATUS_LABELS,ruleSearchTerms,activeRuleCheck,type RuleCheck,type RuleTopic} from '../../lib/rule-check-types';
import {opId,local,type Request} from './poju-api';
import {t,tx,currentLang,locale} from './poju-i18n';

const FINDING_LABEL={verified:'已核对原文',conflict:'原文之间有冲突',to_verify:'待核'} as const;
/** A source title in the quotation marks of the current language (the title itself stays as published). */
const book=(s:string)=>{const l=currentLang();return l==='en'?`"${s}"`:l==='ja'?`『${s}』`:`《${s}》`;};

export function RuleCheckPanel({task,ownerKey,generation,request,accept,disabled,onInfo}:{task:any;ownerKey:string;generation:number;request:Request;accept:(v:any)=>Promise<void>;disabled:boolean;onInfo:(s:string)=>void}){
 const checks:RuleCheck[]=task.navigator?.ruleChecks??[],active=activeRuleCheck(task.navigator);
 const key=`poju:rules:${ownerKey}:${generation}:${task.id}`;
 const [form,setForm]=useState(()=>local.get<any>(key)??(active?{...active.query}:{target:'',period:'',channel:'',topics:['eligibility','deadline','pre_contact']}));
 useEffect(()=>{local.set(key,form);},[key,form]);
 const [busy,setBusy]=useState(''),[error,setError]=useState('');
 const ready=form.target.trim()&&form.period.trim()&&form.channel.trim()&&form.topics.length>0;
 const terms=ready?ruleSearchTerms(form):'';
 const toggle=(k:RuleTopic)=>setForm((f:any)=>({...f,topics:f.topics.includes(k)?f.topics.filter((x:string)=>x!==k):[...f.topics,k]}));
 const go=async()=>{if(!ready||busy)return;setBusy('正在核查');setError('');try{const r=await request(`/api/temporary-tasks/${task.id}/navigator/rule-check`,{generation,operationId:opId(),baseVersion:task.version,query:{target:form.target.trim(),period:form.period.trim(),channel:form.channel.trim(),topics:RULE_TOPICS.filter(k=>form.topics.includes(k))}});await accept(r);onInfo(t('规则核查完成：{status}。没有调用 AI。之后的回答和写稿会带上这次结果。',{status:t(RULE_CHECK_STATUS_LABELS[r.check.status as keyof typeof RULE_CHECK_STATUS_LABELS])}));}catch(e:any){setError(e.message);}finally{setBusy('');}};
 const withdraw=async(c:RuleCheck)=>{if(!confirm(t('不再使用这次核查？之后的回答和写稿不再带它；记录仍留在这里。')))return;setBusy('正在记录');setError('');try{const r=await request(`/api/temporary-tasks/${task.id}/navigator/rule-checks/${c.id}/withdraw`,{generation,operationId:opId(),baseVersion:task.version});await accept(r);onInfo(t('已不再使用这次规则核查。之后的回答和写稿不会带上它。'));}catch(e:any){setError(e.message);}finally{setBusy('');}};
 return <div className="pj-rules">
  <p className="pj-muted">{t('先查清会改变今天行动的规则。只用下面几项公开条件去检索，不带你的简历、对话或资料；核查由程序按原文比对，不调用 AI。')}</p>
  <form className="pj-rules-form" onSubmit={e=>{e.preventDefault();void go();}}>
   <label>{t('学校与项目')}<input value={form.target} maxLength={80} onChange={e=>setForm({...form,target:e.target.value})} placeholder={t('例：某大学 信息学研究科 某研究室')}/></label>
   <label>{t('入学期次')}<input value={form.period} maxLength={40} onChange={e=>setForm({...form,period:e.target.value})} placeholder={t('例：2027年4月入学')}/></label>
   <label>{t('申请渠道')}<input value={form.channel} maxLength={40} onChange={e=>setForm({...form,channel:e.target.value})} placeholder={t('例：一般选拔')}/></label>
   <fieldset><legend>{t('要核的项')}</legend>{RULE_TOPICS.map(k=><label key={k} className="pj-rules-topic"><input type="checkbox" checked={form.topics.includes(k)} onChange={()=>toggle(k)}/>{t(RULE_TOPIC_LABELS[k])}</label>)}</fieldset>
   <p className="pj-rules-terms">{ready?<>{t('将用于检索的词：')}<q>{terms}</q></>:t('填好三项公开条件后，这里会显示实际用于检索的词。')}</p>
   <button className="pj-btn primary" disabled={!ready||!!busy||disabled}>{busy?t(busy):t('按这些条件核查')}</button>
  </form>
  {error&&<p className="pj-error" role="alert">{error}</p>}
  {[...checks].reverse().map(c=><RuleCheckResult key={c.id} check={c} current={c.id===active?.id} disabled={!!busy||disabled} onWithdraw={()=>void withdraw(c)}/>)}
 </div>;
}

function RuleCheckResult({check,current,disabled,onWithdraw}:{check:RuleCheck;current:boolean;disabled:boolean;onWithdraw:()=>void}){
 const src=(id:string)=>check.sources.find(s=>s.id===id);
 // Source titles, publishers, quotes and statements are the sources' own words and stay as they are.
 const body=<>
  <ul className="pj-rules-findings">{check.findings.map(f=><li key={f.topic} data-status={f.status}>
   <div className="pj-rules-head"><strong>{t(RULE_TOPIC_LABELS[f.topic])}</strong><span className="pj-rules-badge" data-status={f.status}>{t(FINDING_LABEL[f.status])}</span></div>
   {f.clauses.map((c,i)=>{const s=src(c.sourceId);return <div key={i} className="pj-rules-clause"><p>{c.statement}</p><blockquote>{c.quote}</blockquote><small>{t('出自《{title}》',{title:s?.title??''})} · {s?.publisher} · {t('{date} 发布',{date:s?.publishedAt??''})}{s?.validThrough?' · '+t('有效到 {date}',{date:s.validThrough}):''} · <span className="pj-rules-url">{s?.url}</span></small></div>;})}
   {f.action&&<p className="pj-rules-action"><b>{t('核验动作：')}</b>{tx(f.action)}</p>}
   {f.nearMisses.length>0&&<div className="pj-rules-near"><p>{t('不适用的相似规则（不能照用）：')}</p><ul>{f.nearMisses.map((n,i)=><li key={i}>{book(src(n.sourceId)?.title??'')}{currentLang()==='en'?' — ':'——'}{t(RULE_VERDICT_LABELS[n.verdict])}{currentLang()==='en'?': ':'：'}<q>{n.quote}</q></li>)}</ul></div>}
  </li>)}</ul>
  <details className="pj-rules-sources"><summary>{t('逐份核对的来源（{n}）',{n:check.sources.length})}</summary>
   {check.sources.length?<ul>{check.sources.map(s=><li key={s.id}><span className="pj-rules-badge" data-verdict={s.verdict}>{t(RULE_VERDICT_LABELS[s.verdict])}</span> {book(s.title)}<br/><small>{t(RULE_SOURCE_KIND_LABELS[s.kind])} · {s.publisher} · {s.period} · {s.channel} · {tx(s.reason)}</small></li>)}</ul>:<p className="pj-muted">{t('没有检索到来源。')}</p>}
  </details>
  <p className="pj-muted pj-rules-stop">{tx(check.stopReason)}</p>
 </>;
 const head=<><strong>{t(RULE_CHECK_STATUS_LABELS[check.status])}</strong> <small className="pj-muted">{new Date(check.at).toLocaleString(currentLang()==='zh'?undefined:locale())} · {t('检索词「{terms}」',{terms:check.terms})} · {tx(check.channel.name)} · {t('没有调用 AI')}</small></>;
 if(!current)return <details className="pj-rules-check old"><summary>{check.withdrawnAt?t('已不再使用：'):t('较早的核查：')}{head}</summary>{body}</details>;
 return <section className="pj-rules-check" aria-label={t('当前使用的规则核查')}><header>{head}</header>{body}<button className="pj-link" disabled={disabled} onClick={onWithdraw}>{t('不再使用这次核查')}</button></section>;
}

/** 本轮工作: what this task has now, from its own records. Nothing here is shown as running unless a request is. */
export const RULE_REVISE_TEXT='按规则核查结果更新这份稿：先做会改变今天行动的那条规则，待核的项写成核验动作，不用不适用的相似规则。';
export const SELF_REVISE_TEXT='按「关于我」里关联的分身资料重新判断这份稿：先找出最值得先查的卡点并说明依据，今天的安排放进可用时间，判断不了的地方写清还缺哪条信息。';
export function WorkList({task,self,current,busy,onOpen,onDraft,onRevise,onReviseSelf,selfCount=0}:{task:any;self:any;current:any;busy:string;onOpen:(d:'rules'|'about'|'materials')=>void;onDraft:()=>void;onRevise:(()=>void)|null;onReviseSelf?:(()=>void)|null;selfCount?:number}){
 const r=activeRuleCheck(task.navigator);const fs=r?.findings??[],nv=fs.filter(f=>f.status==='verified').length,open=fs.length-nv;
 const withdrawn=!r&&(task.navigator?.ruleChecks??[]).length>0;
 // The linked self has not been used by the current draft (written before linking, or with another self): from the draft's own writer record.
 const use=current?.selfUse,noSelf=!!(self&&use?.current===self.id&&!(use.writers??[]).some((w:any)=>w.selfId===self.id));
 const rule=withdrawn?{state:'idle',text:t('最近一次核查已不再使用；之后的回答和写稿不带规则')}:!r?{state:'idle',text:t('还没核查（需要核对招生、招聘等公开规则时再用）')}:r.status==='unavailable'?{state:'wait',text:t('没有检索通道：已给出 {n} 项核验动作',{n:fs.length})}:r.status==='failed'?{state:'wait',text:t('检索没有完成，可以再试')}:open?{state:'wait',text:t('已交回：{nv} 项已核对原文，{open} 项待你核验',{nv,open})}:{state:'done',text:t('已交回：{n} 项都已核对原文',{n:nv})};
 const mats=(task.materials??[]).filter((m:any)=>m.selected).length;
 const material=self?{state:'done',text:t('带入分身「{name}」的目标和资料（可在“关于我”里看范围）',{name:self.name})}:mats?{state:'done',text:t('这件事选中了 {n} 份资料',{n:mats})}:{state:'idle',text:selfCount?t('没有带入资料。你有 {n} 个分身，可以在“关于我”里看看各自会带入什么',{n:selfCount}):t('没有带入资料（可选）')};
 const rev=current?.artifact?.revisions?.at(-1);
 // A draft whose latest version is older than the rule check in use was written without it.
 const before=!!(current&&r&&rev&&Date.parse(rev.createdAt)<Date.parse(r.at));
 const draft=!current?{state:'todo',text:t('还没写')}:{state:before||noSelf?'wait':'done',text:t('《{title}》第 {n} 版',{title:current.artifact.title,n:current.artifact.revisions.length})+(rev?.editor==='owner'?t('（你改过）'):'')+(noSelf?t('，没用到「{name}」的资料',{name:self.name}):'')+(before?t('，写在规则核查之前'):'')};
 const next=noSelf&&onReviseSelf?t('当前稿没用到「{name}」的资料：按分身资料修订（先给你看改动）',{name:self.name}):before&&onRevise?t('当前稿写在规则核查之前：按核查结果修订（先给你看改动）'):r&&open&&r.status!=='unavailable'&&r.status!=='failed'?t('核验 {n} 项待核规则（见规则核查里的核验动作）',{n:open}):!current&&!(task.messages??[]).length?t('写成初稿'):'';
 return <section className="pj-work-list" aria-label={t('本轮工作')}>
  <h2>{t('本轮工作')}</h2>
  <ol>
   <li data-state={rule.state}><span className="pj-wl-name">{t('规则核查')}</span><span className="pj-wl-text">{rule.text}</span><button className="pj-link" onClick={()=>onOpen('rules')}>{t('查看')}</button></li>
   <li data-state={material.state}><span className="pj-wl-name">{t('资料')}</span><span className="pj-wl-text">{material.text}</span><button className="pj-link" onClick={()=>onOpen(self?'about':'materials')}>{t('查看')}</button></li>
   <li data-state={draft.state}><span className="pj-wl-name">{t('主方案')}</span><span className="pj-wl-text">{draft.text}</span>{!current&&<button className="pj-link" disabled={!!busy} onClick={onDraft}>{t('写成初稿')}</button>}{noSelf&&onReviseSelf&&<button className="pj-link" disabled={!!busy} onClick={onReviseSelf}>{t('按分身资料修订')}</button>}{before&&onRevise&&<button className="pj-link" disabled={!!busy} onClick={onRevise}>{t('按核查结果修订')}</button>}</li>
  </ol>
  {busy?<p className="pj-wl-next" role="status">{t('正在进行：{busy}',{busy:tx(busy)})}</p>:next&&<p className="pj-wl-next">{t('下一步：{next}',{next})}</p>}
 </section>;
}
