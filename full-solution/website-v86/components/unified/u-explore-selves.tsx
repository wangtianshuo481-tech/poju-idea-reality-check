'use client';
// 破局AI的分身（2026-11-12 续十）on the results of an exploration:
//  - SelfTalk, inside each route: talk to "the you who took this route". Every reply is one AI call; the page shows what
//    the reply rests on (route fields, the person's situation, checked sources), what the self does not know, the one
//    thing to check first, and any guard notes. Sample replies are labelled as sample text.
//  - Roundtable: the delivered selves open one by one, question each other and reply; the page states the number of AI
//    calls before it starts and that the table is not evidence and changes no ranking.
import {useCallback,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {t,tx,fmtDate} from '../poju/poju-i18n';
import {u,useU,newKey,type UError} from './u-api';
import {ErrorBox,Loading,Badge,Section} from './u-kit';

const FIELD_TEXT:Record<string,string>={summary:'概要',why_fits:'为什么适合',premises:'前提',needs:'资源需求',entry_conditions:'准入条件',dependencies:'依赖顺序',risks:'主要风险',
 counterexamples:'反例',unknowns:'未知点',failure_conditions:'失败或退出条件',first_validation:'最小验证动作',fallback:'备选方案',hard_constraints:'硬约束核对',review:'复核结论'};
const TABLE_STATE:Record<string,[string,string]>={queued:['queued','排队中'],running:['running','进行中'],done:['ok','完成'],partial:['warn','部分完成'],failed:['bad','没有完成']};
function useBusy(){const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 const run=useCallback(async(fn:()=>Promise<unknown>)=>{setBusy(true);setErr(null);try{await fn();return true;}catch(e){setErr(e as UError);return false;}finally{setBusy(false);}},[]);return{busy,err,run};}
/** Sample text is stored in Chinese with catalog entries; real text (the person's words, AI replies) is shown as written. */
const shown=(sample:boolean)=>(v:string|null|undefined)=>v==null?'':sample?tx(v):v;
function AiNote({ai}:{ai:any}){
 if(!ai||ai.available)return null;
 return <p className="pj-warn">{ai.kind==='none'?t('AI 尚未连接，分身不能发言。路线、来源和比较照常可以看。'):t('AI 暂时不能使用（{reason}），分身不能发言。',{reason:tx(ai.reason??'')})}
  {ai.kind!=='none'&&<> <a href="#/settings/usage">{t('去「用量与预算」填写价格和上限')}</a></>}</p>;
}
/** Poll while something is still being answered. */
function usePoll(on:boolean,reload:()=>unknown,ms:number){useEffect(()=>{if(!on)return;const h=setInterval(()=>void reload(),ms);return()=>clearInterval(h);},[on,reload,ms]);}

// ——— talking to one self ——————————————————————————————————————————————————
export function SelfTalk({runId,candId,canAsk,initialOpen=false}:{runId:string;candId:string;canAsk:boolean;initialOpen?:boolean}){
 const [open,setOpen]=useState(initialOpen);
 const path=`/explorations/${runId}/candidates/${candId}/talk`;
 const q=useU<any>(open?path:null,[open]);
 const [text,setText]=useState(''),[key,setKey]=useState(newKey);const b=useBusy();
 const talks:any[]=q.data?.talks??[];const waiting=talks.some(x=>x.state==='queued');
 usePoll(open&&waiting,q.reload,2000);
 if(!open)return <div className="ux-talk-start"><button type="button" className="pj-btn" onClick={()=>setOpen(true)}>{t('和走这条路的分身聊聊')}</button>
  <span className="pj-muted ux-small">{t('它是 AI 扮演的“选了这条路的你”，不是预言；每句回答是一次 AI 调用。')}</span></div>;
 const send=(e:FormEvent)=>{e.preventDefault();if(!text.trim())return;
  void b.run(async()=>{await u('POST',path,{message:text.trim()},{idem:key});setText('');setKey(newKey());await q.reload();});};
 const can=canAsk&&!!q.data?.open&&!!q.data?.ai?.available&&!waiting;
 return <section className="ux-talk" aria-label={t('和分身对话')}>
  <h4>{t('和分身对话')}</h4>
  <p className="pj-muted ux-small">{t('分身只依据这条路线的内容、你的处境和在原文里核对过的来源回答；没有依据的会说不知道。它不会替你做决定。')}</p>
  <ErrorBox error={q.error} onRetry={q.reload}/>{!q.data&&!q.error&&<Loading/>}
  {q.data&&<>
   <AiNote ai={q.data.ai}/>
   {q.data.self.mergedInto&&<p className="pj-warn">{t('这个分身已经合并进另一个分身，请和那一个对话。')}</p>}
   {talks.length?<ol className="ux-talk-list">{talks.map(x=><TalkTurn key={x.id} x={x}/>)}</ol>:<p className="pj-muted">{t('还没有对话。可以问它：这条路最难的是哪一步？什么情况下应该放弃？')}</p>}
   {q.data.open&&<form onSubmit={send} className="ux-talk-form">
    <label className="pj-field"><span>{t('你想问这个分身什么')}</span>
     <textarea rows={2} maxLength={1000} value={text} onChange={e=>setText(e.target.value)} disabled={!can&&!waiting} placeholder={t('例如：如果我只能每周投入 5 小时，这条路还走得通吗？')}/></label>
    <ErrorBox error={b.err}/>
    <div className="u-actions"><button type="submit" className="pj-btn primary" disabled={!can||b.busy||!text.trim()}>{waiting?t('分身正在回答…'):b.busy?t('正在发送…'):t('发送（1 次 AI 调用）')}</button></div>
   </form>}
  </>}
 </section>;
}
function TalkTurn({x}:{x:any}){
 const s=shown(!!x.sample);
 const basis=(b:any)=>(b.kind==='route'?t(FIELD_TEXT[b.ref]??'路线'):b.kind==='person'?t('你的处境'):t('来源'))+' — '+s(b.text);
 return <li>
  <p className="ux-talk-q"><b>{t('你：')}</b>{x.question}</p>
  {x.state==='queued'?<p className="pj-muted" aria-live="polite">{t('分身正在回答…')}</p>
   :x.state==='failed'?<p className="pj-warn">{t('这句没有得到回答：{why}',{why:tx(x.error??'')})}</p>
   :<div className="ux-talk-a">
    <p><b>{t('分身：')}</b>{s(x.reply)}{x.sample&&<> <Badge state="mute" label={t('示例回答，不是 AI')}/></>}</p>
    {!!x.basis?.length&&<p className="ux-small pj-muted">{t('依据：')}{x.basis.map(basis).join('；')}</p>}
    {!!x.unknowns?.length&&<p className="ux-small">{t('它不知道：')}{x.unknowns.map(s).join('；')}</p>}
    {x.checkNext&&<p className="ux-small">{t('建议先做：')}{s(x.checkNext)}</p>}
    {(x.notes??[]).map((n:string,i:number)=><p key={i} className="pj-warn ux-small">{tx(n)}</p>)}
   </div>}
 </li>;
}

// ——— the round table ————————————————————————————————————————————————————
export function Roundtable({runId}:{runId:string}){
 const q=useU<any>(`/explorations/${runId}/roundtables`,[runId]);const b=useBusy();const [key,setKey]=useState(newKey);
 const tables:any[]=q.data?.tables??[];const live=tables.some(x=>x.state==='queued'||x.state==='running');
 usePoll(live,q.reload,2500);
 const start=()=>{const d=q.data;if(!d)return;
  if(!confirm(t('开一轮分身圆桌：{n} 个分身各自发言，再回应质疑，大约 {c} 次 AI 调用，按「用量与预算」里的价格计费。继续吗？',{n:d.seats.length,c:d.calls})))return;
  void b.run(async()=>{await u('POST',`/explorations/${runId}/roundtables`,{},{idem:key});setKey(newKey());await q.reload();});};
 return <Section title={t('分身圆桌')}>
  <p className="pj-muted">{t('留下来的分身各自站在自己的路线上发言，坦白自己最弱的一点，再向另一个分身提出质疑；被质疑的分身接着回应。圆桌用来找盲点，不是证据，也不改变排序。')}</p>
  <ErrorBox error={q.error} onRetry={q.reload}/>{!q.data&&!q.error&&<Loading/>}
  {q.data&&<>
   {q.data.seats.length?<p>{t('上桌的分身（通过硬约束、按排序最多 6 个）：')}{q.data.seats.map((x:any)=>shown(!!q.data.sample)(x.title)).join(' / ')}</p>:null}
   {!q.data.canOpen&&<p className="pj-muted">{t('至少要有两个通过硬约束的入选分身，才能开圆桌。')}</p>}
   <AiNote ai={q.data.ai}/>
   <ErrorBox error={b.err}/>
   {q.data.canOpen&&<div className="u-actions"><button type="button" className="pj-btn" disabled={b.busy||live||!q.data.ai?.available} onClick={start}>{live?t('圆桌进行中…'):t('开一轮圆桌（约 {c} 次 AI 调用）',{c:q.data.calls})}</button></div>}
   {tables.length>0&&<TableView tb={tables[0]}/>}
   {tables.length>1&&<details><summary>{t('之前的圆桌（{n}）',{n:tables.length-1})}</summary>{tables.slice(1).map(x=><TableView key={x.id} tb={x}/>)}</details>}
  </>}
 </Section>;
}
function TableView({tb}:{tb:any}){
 const s=shown(!!tb.sample);const title=(id:string)=>s(tb.participants.find((p:any)=>p.id===id)?.title??id);
 const [tone,label]=TABLE_STATE[tb.state]??['info',tb.state];
 return <div className="pj-card ux-table-round">
  <p><b>{t('第 {n} 轮圆桌',{n:tb.n})}</b> <Badge state={tone} label={t(label)}/> <span className="pj-muted ux-small">{t('AI 调用 {n} 次',{n:tb.calls})} · {fmtDate(tb.createdAt,true)}</span>{tb.sample&&<> <Badge state="mute" label={t('示例内容，不是 AI')}/></>}</p>
  <ol className="ux-round-seats">{tb.participants.map((p:any)=>{const o=tb.openings[p.id];const failed=tb.failedOpenings?.[p.id];
   return <li key={p.id}><b>{title(p.id)}</b>
    {o?<dl className="u-kv ux-small"><dt>{t('站得住的理由')}</dt><dd>{s(o.stand)}</dd><dt>{t('最弱的一点')}</dt><dd>{s(o.weakSpot)}</dd>
     {o.challenge.targetId&&<><dt>{t('质疑「{who}」',{who:title(o.challenge.targetId)})}</dt><dd>{s(o.challenge.text)}</dd></>}
     {o.concede.targetId&&<><dt>{t('认可「{who}」',{who:title(o.concede.targetId)})}</dt><dd>{s(o.concede.text)}</dd></>}</dl>
     :failed?<p className="pj-warn ux-small">{t('这个分身没有发言：{why}',{why:tx(failed)})}</p>
     :<p className="pj-muted ux-small">{tb.state==='queued'||tb.state==='running'?t('等待发言…'):t('这个分身没有发言。')}</p>}</li>;})}</ol>
  {!!tb.replies.length&&<><h4>{t('回应质疑')}</h4><ul className="ux-list">{tb.replies.map((r:any,i:number)=><li key={i}><b>{t('「{a}」回应「{b}」',{a:title(r.routeId),b:title(r.to)})}</b> — {s(r.text)} <Badge state={r.concedes?'warn':'info'} label={r.concedes?t('承认这个质疑'):t('不同意')}/></li>)}</ul></>}
  {!!tb.openQuestions.length&&<><h4>{t('讨论后仍要你核对或决定的')}</h4><ol className="ux-list">{tb.openQuestions.map((x:any,i:number)=><li key={i}>{s(x.text)}{x.about.length?<span className="pj-muted ux-small"> — {x.about.map(title).join(' / ')}</span>:null}</li>)}</ol></>}
  {(tb.notes??[]).map((n:string,i:number)=><p key={i} className="pj-muted ux-small">{tx(n)}</p>)}
  {tb.error&&<p className="pj-warn ux-small">{tx(tb.error)}</p>}
 </div>;
}
