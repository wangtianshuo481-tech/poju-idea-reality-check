'use client';
// 破局决策 pages (product A, 2026-11-11): #/decide (list + new) and #/decide/:id (one matter).
// 处境 → 限制 → 路线 → 第一步 → 新情况. Checks on routes are computed here with the same pure rules as the server
// (decision-types): cash by event order, weekly hours, deadline, full-time overlaps, dependencies, similar routes.
// Interface text goes through t(); text made in Chinese elsewhere (check messages, the list stage line, stored run
// errors, failed-receipt notes) through tx(). The busy/done labels given to P.act stay Chinese and are translated where
// RunState shows them, so a language change re-renders them too.
import {Fragment,useEffect,useMemo,useState,type ReactNode} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {opId,when,type Request} from './poju-api';
import {useProductDoc,SourcesInput,toSourceInput,Reading,RunState,lastFailure,Empty,type SourceDraft} from './poju-product-kit';
import {t,tx,fmtDate,fmtNum,currentLang} from './poju-i18n';
import {ELEMENT_KINDS,ELEMENT_STATUS,checkAll,counts,routeDependencies,type Decision,type DecisionElement,type ElementKind,type RouteCheck} from '../../lib/decision-types';

const RUN_LABEL={frame:'AI 正在整理处境',routes:'AI 正在设计路线',routes_update:'AI 正在更新受影响的路线',routes_repair:'AI 正在按核算结果修正路线',next:'AI 正在写第一步',receipt:'AI 正在读这条新情况'};
const KIND_ORDER:ElementKind[]=['goal','fact','unknown','constraint','value'];
const KIND_HINT:Record<ElementKind,string>={goal:'想达到什么',fact:'已经确定的情况',unknown:'会影响选择、但现在还不知道的事',constraint:'钱、时间、截止这类硬限制',value:'不想牺牲的东西'};
/** One whole phrase per kind (`自己加一条${ELEMENT_KINDS[kind]}`), so that each language can word it naturally. */
const ADD_HINT:Record<ElementKind,string>={goal:'自己加一条目标',fact:'自己加一条事实',unknown:'自己加一条还不知道',constraint:'自己加一条约束',value:'自己加一条不想牺牲的'};
const NEW_LINE:Record<ElementKind,string>={goal:'新增目标：{text}',fact:'新增事实：{text}',unknown:'新增还不知道：{text}',constraint:'新增约束：{text}',value:'新增不想牺牲的：{text}'};
const CHANGE_LINE:Record<string,string>={update:'「{el}」→ 改成：{text}',answer:'「{el}」→ 答案：{text}',reject:'「{el}」→ 不成立'};

// Quoting and lists: 「A」「B」 in Chinese and Japanese, "A", "B" in English; 《title》 / 『title』 / "title".
const en=()=>currentLang()==='en';
const quote=(s:string)=>en()?`"${s}"`:`「${s}」`;
const joined=(items:string[])=>items.join(en()?', ':'');
const quoted=(names:string[])=>joined(names.map(quote));
const book=(s:string)=>en()?`"${s}"`:currentLang()==='ja'?`『${s}』`:`《${s}》`;
/** A translated sentence with React parts in it: each `{name}` becomes parts[name]. */
function rich(text:string,parts:Record<string,ReactNode>){return text.split(/\{(\w+)\}/).map((s,i)=>i%2?<Fragment key={i}>{parts[s]}</Fragment>:s);}

export function DecisionList({world,request}:{world:StudioWorld;request:Request}){
 const [list,setList]=useState<any[]|null>(null),[error,setError]=useState(''),[situation,setSituation]=useState(''),[title,setTitle]=useState(''),[sources,setSources]=useState<SourceDraft[]>([]),[busy,setBusy]=useState(false),[showArchived,setShowArchived]=useState(false);
 const load=async()=>{try{const v=await request('/api/decisions');if(v.ownerKey!==world.ownerKey)throw Error('账户已改变，请刷新。');setList(v.decisions);}catch(e:any){setError(e.message);}};
 useEffect(()=>{void load();},[]);// eslint-disable-line react-hooks/exhaustive-deps
 const create=async()=>{setBusy(true);setError('');try{const v=await request('/api/decisions',{generation:world.generation,operationId:opId(),situation:situation.trim(),...title.trim()?{title:title.trim()}:{},sources:sources.map(toSourceInput)});location.hash='#/decide/'+v.decision.id;}catch(e:any){setError(e.message);}finally{setBusy(false);}};
 const shown=(list??[]).filter(d=>showArchived?d.archived:!d.archived);
 return <div className="pj-page pj-product">
  <header className="pj-product-head"><p className="pj-eyebrow">{t('破局决策')}</p><h1>{t('把一件还没决定的事理清楚')}</h1>
   <p className="pj-muted">{t('分清哪些是事实、哪些还不知道；列出几条实质不同的路，并用程序核算钱、时间和截止；说清什么情况会改变选择；写出今天就能用的第一步。之后有了新情况，只更新受影响的那部分。')}</p></header>
  <section className="pj-card pj-new">
   <h3>{t('新的一件事')}</h3>
   <textarea className="pj-big" rows={5} value={situation} maxLength={4000} onChange={e=>setSituation(e.target.value)} placeholder={t('用自己的话写：现在是什么情况、在纠结什么、有什么期限或限制。不用写得很完整，也可以不附资料。')}/>
   <input className="pj-input" value={title} maxLength={80} onChange={e=>setTitle(e.target.value)} placeholder={t('名字（可不填，比如：要不要换城市）')}/>
   <details><summary>{t('附上资料（可选，最多 6 份）')}</summary><SourcesInput world={world} value={sources} onChange={setSources} withOrigin/></details>
   <div className="pj-row"><button className="pj-btn primary" disabled={busy||situation.trim().length<4} onClick={()=>void create()}>{busy?t('正在建立…'):t('开始理清')}</button><span className="pj-muted">{t('建立不调用 AI；下一步由你点「整理处境」。')}</span></div>
   {error&&<p className="pj-error">{tx(error)}</p>}
  </section>
  <div className="pj-row pj-list-head"><h2>{showArchived?t('已归档'):t('我的事')}</h2><button className="pj-link" onClick={()=>setShowArchived(v=>!v)}>{showArchived?t('回到进行中'):t('看已归档')}</button></div>
  {list===null?<Empty>{t('正在载入…')}</Empty>:shown.length?<ul className="pj-plist">{shown.map(d=><li key={d.id}><a href={'#/decide/'+d.id}><strong>{d.title}</strong><span className="pj-muted">{tx(d.stage)}{d.chosen?t(' · 选了「{name}」',{name:d.chosen}):''}{d.stale?t(' · {n} 条路线待更新',{n:d.stale}):''}{d.running?t(' · AI 处理中'):''}</span>
   <small className="pj-muted">{t('要素 {elements} · 还不知道 {unknowns} · 路线 {routes} · 资料 {sources}（独立 {independent}） · {when}',{elements:d.counts.goals+d.counts.facts+d.counts.unknowns+d.counts.constraints+d.counts.values,unknowns:d.counts.unknowns,routes:d.counts.routes,sources:d.counts.sources,independent:d.counts.independentSources,when:when(d.updatedAt)})}</small></a></li>)}</ul>
   :<Empty>{showArchived?t('没有归档的事。'):t('还没有。写下一件正在纠结的事开始。')}</Empty>}
 </div>;
}

export function DecisionView({world,request,id}:{world:StudioWorld;request:Request;id:string}){
 const P=useProductDoc<Decision>(world,request,'/api/decisions/'+id,'decision');
 const d=P.doc;
 const checks=useMemo(()=>d?checkAll(d):[],[d]);
 if(!d)return <div className="pj-page"><a className="pj-back" href="#/decide">{t('← 破局决策')}</a>{P.error?<p className="pj-error">{tx(P.error)}</p>:<Empty>{t('正在打开…')}</Empty>}</div>;
 const n=counts(d),busy=!!P.busy||!!P.running;
 const runLabel=Object.fromEntries(Object.entries(RUN_LABEL).map(([k,v])=>[k,t(v)]));
 return <div className="pj-page pj-product pj-decision">
  <a className="pj-back" href="#/decide">{t('← 破局决策')}</a>
  <header className="pj-product-head"><h1>{d.title}</h1>
   <p className="pj-counts">{t('资料 {sources}（独立来源 {independent}） · 目标 {goals} · 事实 {facts} · 还不知道 {unknowns} · 约束 {constraints} · 路线 {routes} · 行动 {actions}',{sources:n.sources,independent:n.independentSources,goals:n.goals,facts:n.facts,unknowns:n.unknowns,constraints:n.constraints,routes:n.routes,actions:n.actions})}</p></header>
  <RunState running={P.running} busy={tx(P.busy)} error={tx(P.error)} note={tx(P.note)} label={runLabel}/>
  <Situation d={d} P={P} world={world} busy={busy}/>
  <Limits key={JSON.stringify(d.limits)} d={d} P={P} busy={busy}/>
  <Routes d={d} P={P} checks={checks} busy={busy}/>
  <NextStep d={d} P={P} busy={busy}/>
  <Receipts d={d} P={P} busy={busy}/>
  <div className="pj-row pj-foot"><button className="pj-link" disabled={busy} onClick={()=>void P.act('/archive',{archived:!d.archived},'正在保存',d.archived?'已放回进行中。':'已归档；可以在列表里找回。')}>{d.archived?t('放回进行中'):t('归档这件事')}</button></div>
 </div>;
}
type PD=ReturnType<typeof useProductDoc<Decision>>;

function Situation({d,P,world,busy}:{d:Decision;P:PD;world:StudioWorld;busy:boolean}){
 const [adding,setAdding]=useState<SourceDraft[]>([]),[showAdd,setShowAdd]=useState(false);
 const fail=lastFailure(d.runs,'frame');
 return <section className="pj-card" id="situation">
  <h2><span className="pj-num">1</span>{t('处境')} <small className="pj-muted">{t('每一条都可以改；AI 读到的先标为“待你确认”，它不能把任何事标成已核实')}</small></h2>
  <details className="pj-sit"><summary>{t('你写的情况')}</summary><p className="pj-pre">{d.situation}</p></details>
  <Reading sources={d.sources}/>
  {d.sources.length>0&&<ul className="pj-src-list">{d.sources.map(s=><li key={s.id}><span className="pj-tag">{s.kind==='material'?t('关于我'):t('资料')}</span><span>{book(s.title)}<small className="pj-muted">{t(' · 出处 {origin}',{origin:s.reprintOf?t('转载自 {origin}',{origin:s.reprintOf}):s.origin.startsWith('text:')||s.origin.startsWith('material:')?t('未注明'):s.origin})}</small></span><button className="pj-link" disabled={busy} onClick={()=>void P.act('/sources',{remove:[s.id]},'正在撤下','已撤下：它不再作为依据，也不会再发给 AI。')}>{t('撤下')}</button></li>)}</ul>}
  {showAdd?<div className="pj-subcard"><SourcesInput world={world} value={adding} onChange={setAdding} withOrigin max={6-d.sources.length}/><div className="pj-row"><button className="pj-btn" disabled={busy||!adding.length} onClick={async()=>{const v=await P.act('/sources',{add:adding.map(toSourceInput)},'正在加入资料','资料已加入。可以再点「整理处境」补充要素。');if(v){setAdding([]);setShowAdd(false);}}}>{t('加入')}</button><button className="pj-btn quiet" onClick={()=>setShowAdd(false)}>{t('取消')}</button></div></div>
   :<button className="pj-link" disabled={busy||d.sources.length>=6} onClick={()=>setShowAdd(true)}>{t('+ 添加资料')}</button>}
  <div className="pj-row pj-gap"><button className="pj-btn primary" disabled={busy} onClick={()=>void P.act('/frame',{},'AI 正在整理处境','整理好了。请逐条看：不对的改掉，确定的点「确认」。')}>{d.elements.length?t('再整理一遍（只补充新的）'):t('整理处境')}</button>{fail&&!P.busy&&<span className="pj-muted">{t('上次没有完成：')}{tx(fail)}</span>}</div>
  {KIND_ORDER.map(k=><ElementGroup key={k} kind={k} d={d} P={P} busy={busy}/>)}
 </section>;
}
function ElementGroup({kind,d,P,busy}:{kind:ElementKind;d:Decision;P:PD;busy:boolean}){
 const items=d.elements.filter(e=>e.kind===kind);const [text,setText]=useState('');
 return <div className="pj-els">
  <h4>{t(ELEMENT_KINDS[kind])} <small className="pj-muted">{t(KIND_HINT[kind])}</small></h4>
  {items.length?<ul>{items.map(e=><ElementRow key={e.id} e={e} d={d} P={P} busy={busy}/>)}</ul>:<p className="pj-muted pj-none">{t('还没有。')}</p>}
  <div className="pj-add"><input value={text} maxLength={300} onChange={e=>setText(e.target.value)} placeholder={t(ADD_HINT[kind])} onKeyDown={e=>{if(e.key==='Enter'&&text.trim()){void P.act('/elements',{elementId:null,edit:{op:'add',kind,text:text.trim()}},'正在保存').then(v=>v&&setText(''));}}}/><button className="pj-btn" disabled={busy||!text.trim()} onClick={()=>void P.act('/elements',{elementId:null,edit:{op:'add',kind,text:text.trim()}},'正在保存').then(v=>v&&setText(''))}>{t('加入')}</button></div>
 </div>;
}
function ElementRow({e,d,P,busy}:{e:DecisionElement;d:Decision;P:PD;busy:boolean}){
 const [mode,setMode]=useState<''|'edit'|'answer'>(''),[text,setText]=useState(e.kind==='unknown'?'':e.text);
 const used=d.routes.filter(r=>routeDependencies(r,d.actions).includes(e.id)).map(r=>r.name);
 const edit=(op:string,extra:Record<string,unknown>={},done?:string)=>P.act('/elements',{elementId:e.id,edit:{op,...extra}},'正在保存',done);
 return <li className="pj-el" data-status={e.status}>
  <div className="pj-el-main"><span className={'pj-st pj-st-'+e.status}>{e.wasUnknown?t('你补上的答案'):t(ELEMENT_STATUS[e.status])}</span><span className={e.status==='rejected'?'pj-strike':''}>{e.text}</span></div>
  {e.evidence.length>0&&<ul className="pj-ev">{e.evidence.map((v,i)=><li key={i}>“{v.quote}” <small className="pj-muted">{en()?'— ':'——'}{book(d.sources.find(s=>s.id===v.sourceId)?.title??t('已撤下的资料'))}</small></li>)}</ul>}
  {e.status==='inferred'&&!e.evidence.length&&<p className="pj-muted pj-small">{t('AI 的推断，没有找到原文依据。')}</p>}
  {used.length>0&&<p className="pj-muted pj-small">{t('路线{names}依赖这一条',{names:quoted(used)})}</p>}
  {mode?<div className="pj-add"><input autoFocus value={text} maxLength={300} onChange={x=>setText(x.target.value)} placeholder={mode==='answer'?t('写下答案（例如：学校回复说……）'):''}/><button className="pj-btn" disabled={busy||!text.trim()} onClick={async()=>{const v=await edit(mode,{text:text.trim()},mode==='answer'?'已写下答案。依赖它的路线标为“待更新”。':'已修改。依赖它的路线标为“待更新”。');if(v)setMode('');}}>{t('保存')}</button><button className="pj-btn quiet" onClick={()=>setMode('')}>{t('取消')}</button></div>
   :<div className="pj-el-acts">
    {e.kind==='unknown'?<button className="pj-link" disabled={busy} onClick={()=>{setText('');setMode('answer');}}>{t('写答案')}</button>:<>
     {e.status==='inferred'&&<button className="pj-link" disabled={busy} onClick={()=>void edit('confirm')}>{t('确认')}</button>}
     {e.status!=='verified'&&e.status!=='rejected'&&<button className="pj-link" disabled={busy} title={t('你亲自核对过原始出处')} onClick={()=>void edit('verify')}>{t('我核实过')}</button>}
    </>}
    <button className="pj-link" disabled={busy} onClick={()=>{setText(e.text);setMode('edit');}}>{t('改')}</button>
    {e.status!=='rejected'&&<button className="pj-link" disabled={busy} onClick={()=>void edit('reject',{},'已标为不对，路线不会再依赖它。')}>{t('不对')}</button>}
    <button className="pj-link" disabled={busy} onClick={()=>void edit('remove')}>{t('删除')}</button>
   </div>}
 </li>;
}

function Limits({d,P,busy}:{d:Decision;P:PD;busy:boolean}){
 const L=d.limits;const [f,setF]=useState({cashNow:L.cashNow??'',cashFloor:L.cashFloor,weeklyHours:L.weeklyHours??'',deadlineWeek:L.deadlineWeek??'',horizonWeeks:L.horizonWeeks} as Record<string,any>);
 const num=(v:any)=>v===''||v===null?null:Number(v);
 const save=()=>P.act('/limits',{limits:{cashNow:num(f.cashNow),cashFloor:Number(f.cashFloor)||0,weeklyHours:num(f.weeklyHours),deadlineWeek:num(f.deadlineWeek)===null?null:Math.round(num(f.deadlineWeek)!),horizonWeeks:Math.round(Number(f.horizonWeeks)||26)}},'正在保存','限制已保存，路线的核算已按新数字重算。');
 const field=(k:string,label:string,unit:string,hint:string)=><label className="pj-lim"><span>{t(label)}</span><span className="pj-lim-in"><input inputMode="decimal" value={f[k]} onChange={e=>setF({...f,[k]:e.target.value})} placeholder={t('不填')}/>{t(unit)}</span><small className="pj-muted">{hint&&t(hint)}</small></label>;
 return <section className="pj-card" id="limits">
  <h2><span className="pj-num">2</span>{t('硬限制')} <small className="pj-muted">{t('路线是否超出，由程序按这些数字计算，不靠 AI 判断')}</small></h2>
  {L.source==='ai'&&<p className="pj-warn">{t('这些数字是 AI 从你的话里读出来的，请核对后点「保存」。')}</p>}
  <div className="pj-lims">{field('cashNow','现在可动用的钱','元','不填就不核算现金')}{field('cashFloor','现金底线','元','低于它就算超出，默认 0')}{field('weeklyHours','每周能投入','小时','')}{field('deadlineWeek','走完期限','周内','路线要在第几周前走完')}{field('horizonWeeks','考虑范围','周','默认 26 周')}</div>
  <button className="pj-btn" disabled={busy} onClick={()=>void save()}>{t('保存')}</button>
 </section>;
}

function Routes({d,P,checks,busy}:{d:Decision;P:PD;checks:RouteCheck[];busy:boolean}){
 const stale=d.routes.filter(r=>r.status==='stale');const hasGoal=d.elements.some(e=>e.kind==='goal'&&e.status!=='rejected');
 const fail=lastFailure(d.runs);const failKind=[...d.runs].reverse()[0]?.kind;
 const name=(rid:string)=>d.routes.find(r=>r.id===rid)?.name??'';
 return <section className="pj-card" id="routes">
  <h2><span className="pj-num">3</span>{t('路线')} <small className="pj-muted">{t('几条实质不同的路；不给成功概率，由你来取舍')}</small></h2>
  {!hasGoal&&<p className="pj-muted">{t('先在“处境”里至少有一条目标，再设计路线。')}</p>}
  {stale.length>0&&<div className="pj-warn pj-row"><span>{t('情况变了：{names}依赖的要素有改动，需要更新。其他路线保持不变。',{names:quoted(stale.map(r=>r.name))})}</span><button className="pj-btn primary" disabled={busy} onClick={()=>void P.act('/routes/update',{},'AI 正在更新受影响的路线','已更新受影响的路线；其余路线没有改动。')}>{t('只更新受影响的路线')}</button></div>}
  <div className="pj-row pj-gap"><button className={'pj-btn'+(d.routes.length?'':' primary')} disabled={busy||!hasGoal} onClick={()=>{if(d.routes.length&&!confirm(t('全部重新设计会替换现在的所有路线（你的第一步稿会保留并标注）。继续吗？')))return;void P.act('/routes',{},'AI 正在设计路线','路线出来了。看看每条的核算结果，再选一条。');}}>{d.routes.length?t('全部重新设计'):t('设计路线')}</button>
   {(()=>{const bad=d.routes.filter((r,i)=>r.status!=='stale'&&!checks[i]?.ok);return bad.length?<button className="pj-btn" disabled={busy} title={t('只把没通过核算的路线和具体问题发给 AI 修正，其他路线不动')} onClick={()=>void P.act('/routes/repair',{},'AI 正在按核算结果修正路线','已修正：下面是重新核算的结果；通过核算的路线没有改动。')}>{t('让 AI 按核算结果修正这 {n} 条',{n:bad.length})}</button>:null;})()}{fail&&String(failKind).startsWith('routes')&&!P.busy&&<span className="pj-muted">{t('上次没有完成：')}{tx(fail)}</span>}</div>
  {d.routes.length>0&&<div className="pj-routes">{d.routes.map((r,i)=>{const c=checks[i];const acts=r.actionIds.map(x=>d.actions.find(a=>a.id===x)!).filter(Boolean);const chosen=d.chosenRouteId===r.id;
   return <article key={r.id} className="pj-route" data-ok={c.ok?'yes':'no'} data-chosen={chosen?'yes':undefined} data-stale={r.status==='stale'?'yes':undefined}>
    <header><h3>{tx(r.name)}</h3>{r.status==='stale'&&<span className="pj-tag" data-state="failed">{t('待更新')}</span>}{chosen&&<span className="pj-tag" data-state="completed">{t('已选')}</span>}<small className="pj-muted">{t('第 {n} 版',{n:r.revision})}</small></header>
    <p>{r.thesis}</p>
    {r.givesUp&&<p className="pj-muted pj-small">{t('要放弃：')}{r.givesUp}</p>}
    <ul className="pj-checks">
     {c.issues.map((x,j)=><li key={j} className="bad">✗ {tx(x.message)}</li>)}
     {c.warnings.map((x,j)=><li key={'w'+j} className="warn">! {tx(x.message)}</li>)}
     {c.ok&&<li className="good">✓ {t(d.limits.cashNow!==null?'现金最低 {cash} 元，每周最多约 {hours} 小时，第 {week} 周走完':'每周最多约 {hours} 小时，第 {week} 周走完',{cash:fmtNum(Math.round(c.lowestCash??0)),hours:c.peakHours,week:c.endWeek})}{d.limits.deadlineWeek?t('（期限第 {week} 周）',{week:d.limits.deadlineWeek}):''}</li>}
    </ul>
    <Timeline acts={acts} horizon={Math.max(d.limits.horizonWeeks,c.endWeek)}/>
    <details><summary>{t('{n} 个行动',{n:acts.length})}</summary><ol className="pj-acts">{acts.map(a=><li key={a.id}><strong>{tx(a.title)}</strong>{a.exclusive&&<span className="pj-tag">{t('全职')}</span>}<small className="pj-muted">{t(' 第 {from}–{to} 周 · 每周约 {hours} 小时',{from:a.startWeek+1,to:a.startWeek+a.weeks,hours:a.hoursPerWeek})}</small>
     {a.detail&&<p>{a.detail}</p>}
     {a.money.length>0&&<p className="pj-small">{t('钱：')}{a.money.map(m=>t('第 {week} 周 {label} {amount} 元',{week:a.startWeek+m.week+1,label:tx(m.label),amount:(m.amount>0?'+':'')+fmtNum(m.amount)})).join(en()?'; ':'；')}</p>}
     {a.preconditions.length>0&&<p className="pj-small pj-muted">{t('前提：')}{joined(a.preconditions.map(p=>d.elements.find(e=>e.id===p)).filter(Boolean).map(e=>en()?`${quote(e!.text)} (${t(ELEMENT_STATUS[e!.status])})`:`${quote(e!.text)}（${t(ELEMENT_STATUS[e!.status])}）`))}</p>}
     {a.exitSignal&&<p className="pj-small pj-muted">{t('停下或改道的信号：')}{a.exitSignal}</p>}</li>)}</ol></details>
    <button className={'pj-btn'+(chosen?'':' primary')} disabled={busy} onClick={()=>void P.act('/choose',{routeId:chosen?null:r.id},'正在保存',chosen?'已取消选择。':t('选了「{name}」。下一步可以写出第一步。',{name:r.name}))}>{chosen?t('取消选择'):t('选这条')}</button>
   </article>;})}</div>}
  {d.flips.length>0&&<div className="pj-flips"><h4>{t('什么情况会改变选择')}</h4><ul>{d.flips.map(f=>{const e=d.elements.find(x=>x.id===f.elementId);return <li key={f.id}>{rich(t('如果{if}{about}，「{favors}」会比「{over}」更合适。'),{if:<strong>{f.ifText}</strong>,about:e?<small className="pj-muted">{t('（关于「{text}」，现在{status}）',{text:e.text,status:t(ELEMENT_STATUS[e.status])})}</small>:null,favors:name(f.favors),over:name(f.over)})}{f.why&&<span className="pj-muted"> {f.why}</span>}</li>;})}</ul></div>}
 </section>;
}
function Timeline({acts,horizon}:{acts:Decision['actions'];horizon:number}){
 const H=Math.max(4,Math.min(104,horizon));
 return <div className="pj-tl" aria-hidden="true">{acts.map(a=><div key={a.id} className="pj-tl-row"><span className="pj-tl-label">{tx(a.title)}</span><span className="pj-tl-track"><i className={a.exclusive?'full':''} style={{left:`${Math.min(100,a.startWeek/H*100)}%`,width:`${Math.max(1.5,Math.min(100-a.startWeek/H*100,a.weeks/H*100))}%`}}/></span></div>)}<div className="pj-tl-scale"><span>{t('现在')}</span><span>{t('第 {n} 周',{n:H})}</span></div></div>;
}

function NextStep({d,P,busy}:{d:Decision;P:PD;busy:boolean}){
 const route=d.routes.find(r=>r.id===d.chosenRouteId);const n=d.nextStep;
 const [text,setText]=useState<string|null>(null);const shown=text??n?.userText??n?.aiText??'';
 const dirty=text!==null&&text!==(n?.userText??n?.aiText??'');
 return <section className="pj-card" id="next">
  <h2><span className="pj-num">4</span>{t('第一步')} <small className="pj-muted">{t('选定路线后，写成今天就能用的东西；你改过的内容会一直保留')}</small></h2>
  {!route?<p className="pj-muted">{t('先在上面选一条路线。')}</p>:<>
   <p>{t('路线：')}<strong>{tx(route.name)}</strong>{route.status==='stale'&&<span className="pj-muted">{t('（依赖的情况变了，先更新路线再写第一步）')}</span>}</p>
   <button className={'pj-btn'+(n?'':' primary')} disabled={busy||route.status==='stale'} onClick={()=>void P.act('/next',{},'AI 正在写第一步',n?.userText?'AI 写了新的一版；你自己改过的稿仍然保留在下面。':'写好了。可以直接改，改完点「保存我的修改」。')}>{n&&n.routeId===route.id?t('让 AI 重写一版'):t('写出第一步')}</button>
  </>}
  {n&&<div className="pj-next">
   {n.stale&&<p className="pj-warn">{t('这份稿写于路线更新之前；内容和你的修改都原样保留，请对照新的路线核对。')}</p>}
   <h3>{tx(n.title)} <small className="pj-muted">{n.userText!==null?t('你改过 · {date}',{date:n.userEditedAt?fmtDate(n.userEditedAt,true):''}):t('AI 稿')}{t(' · 对应「{name}」',{name:d.routes.find(r=>r.id===n.routeId)?.name??t('已替换的路线')})}</small></h3>
   <textarea className="pj-doc" rows={14} value={shown} onChange={e=>setText(e.target.value)}/>
   <div className="pj-row"><button className="pj-btn primary" disabled={busy||!dirty} onClick={async()=>{const v=await P.act('/next/edit',{text:shown},'正在保存','已保存你的修改。');if(v)setText(null);}}>{t('保存我的修改')}</button>
    <button className="pj-btn" onClick={()=>void navigator.clipboard?.writeText(shown)}>{t('复制')}</button>
    {n.userText!==null&&<button className="pj-link" disabled={busy} onClick={()=>{if(confirm(t('改回 AI 稿？你的修改会被清除。')))void P.act('/next/edit',{text:null},'正在保存','已改回 AI 稿。').then(()=>setText(null));}}>{t('改回 AI 稿')}</button>}
    {n.userText!==null&&n.aiText!==n.userText&&<details><summary className="pj-link">{t('看 AI 最新的一版')}</summary><p className="pj-pre pj-small">{n.aiText}</p></details>}</div>
  </div>}
 </section>;
}

function Receipts({d,P,busy}:{d:Decision;P:PD;busy:boolean}){
 const [text,setText]=useState(''),[pick,setPick]=useState<Record<string,number[]>>({});
 const elText=(id:string|null)=>d.elements.find(e=>e.id===id)?.text??t('（已不在）');
 return <section className="pj-card" id="receipts">
  <h2><span className="pj-num">5</span>{t('新情况')} <small className="pj-muted">{t('收到回复、有了结果、条件变了，都记在这里；只有依赖它的路线会被标为待更新')}</small></h2>
  <textarea rows={3} className="pj-big" value={text} maxLength={1000} onChange={e=>setText(e.target.value)} placeholder={t('例如：学校回复说在职项目还有名额，下周面试。')}/>
  <div className="pj-row"><button className="pj-btn primary" disabled={busy||text.trim().length<2||!d.elements.length} onClick={async()=>{const v=await P.act('/receipts',{text:text.trim()},'AI 正在读这条新情况','读完了：下面是它会改动哪些要素，你勾选后才会生效。');if(v)setText('');}}>{t('记下这条新情况')}</button>{!d.elements.length&&<span className="pj-muted">{t('先整理处境。')}</span>}</div>
  {d.receipts.length>0&&<ul className="pj-receipts">{[...d.receipts].reverse().map(r=><li key={r.id} data-status={r.status}>
   <p><strong>{r.text}</strong> <small className="pj-muted">{fmtDate(r.at,true)} · {t({reading:'正在读',proposed:'等你确认',applied:'已更新',dismissed:'没有采用',failed:'没有读完'}[r.status])}</small></p>
   {r.note&&<p className="pj-muted">{tx(r.note)}</p>}
   {r.status==='proposed'&&(r.proposal.length?<>
    <ul className="pj-proposal">{r.proposal.map((c,i)=>{const on=(pick[r.id]??r.proposal.map((_,j)=>j)).includes(i);return <li key={i}><label><input type="checkbox" checked={on} onChange={()=>setPick(p=>{const cur=p[r.id]??r.proposal.map((_,j)=>j);return {...p,[r.id]:on?cur.filter(x=>x!==i):[...cur,i]};})}/>{c.op==='add'?t(NEW_LINE[c.kind!],{text:c.text}):t(CHANGE_LINE[c.op],{el:elText(c.elementId),text:c.text})}</label></li>;})}</ul>
    <div className="pj-row"><button className="pj-btn primary" disabled={busy} onClick={()=>void P.act(`/receipts/${r.id}/apply`,{accept:pick[r.id]??r.proposal.map((_,j)=>j)},'正在更新','已更新要素；依赖它们的路线标为待更新，其他路线不变。')}>{t('按勾选的更新')}</button><button className="pj-btn quiet" disabled={busy} onClick={()=>void P.act(`/receipts/${r.id}/dismiss`,{},'正在保存')}>{t('不采用')}</button></div></>
    :<div className="pj-row"><span className="pj-muted">{t('AI 认为它不改变已有的任何要素。')}</span><button className="pj-btn quiet" disabled={busy} onClick={()=>void P.act(`/receipts/${r.id}/dismiss`,{},'正在保存')}>{t('知道了')}</button></div>)}
   {r.status==='applied'&&<p className="pj-small">{r.affectedRouteIds.length?t('改动了 {n} 条要素；受影响的路线：{names}。',{n:r.elementIds.length,names:quoted(r.affectedRouteIds.map(x=>d.routes.find(z=>z.id===x)?.name??t('已替换')))}):t('改动了 {n} 条要素；没有路线依赖它们。',{n:r.elementIds.length})}</p>}
  </li>)}</ul>}
 </section>;
}
