'use client';
// 多分身办公室 (2026-11-09): another way to look at the same task — who is helping, what each used and produced, how the
// work was handed on, and what is now the owner's to do. Everything shown comes from this task's own records: requests
// (what a self supplied), drafts and their versions, and 分工 runs (each piece of work, what it read, what it handed on,
// quotes checked against the original text). Nothing is shown as working unless a request is running.
import {useEffect,useMemo,useRef,useState} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {matchSelf,local,type Request} from './poju-api';
import {officeModel,supportFor,strip,type RailItem} from './poju-office-model';
import {OfficeScene,labelled,deskStatus,type SceneCard,type SceneProp} from './poju-office-scene';
import {t,tx,keep,currentLang,locale} from './poju-i18n';

/** A list in the interface language: 、 in Chinese and Japanese, a comma in English. */
const list=(xs:string[])=>xs.join(currentLang()==='en'?', ':'、');
/** The separator between the reasons in a request written for the owner (；, or ; in English). */
const semi=()=>currentLang()==='en'?'; ':'；';
/** The word after a big number on a card. English needs its plural, so there it comes from a key with {n}. */
const unit=(n:number,word:string,counted:string)=>currentLang()==='en'?t(counted,{n}):t(word);

type Props={world:StudioWorld;task:any;artifacts:any[];current:any;self:any;busy:string;request:Request;canRevise:boolean;onTeam:()=>void;onOpen:(d:'about'|'materials')=>void;onChat:()=>void;onDraft:(id?:string)=>void;onUseMerge:(text:string)=>void;onWriteDraft:(text:string)=>void};
export function PojuOffice(p:Props){
 const {world,task,artifacts,current,self,busy,request}=p;
 const [scope,setScope]=useState<any>(null);
 const scopeKey=JSON.stringify([task.assignment??null,task.intentVersion]);
 useEffect(()=>{if(!task.assignment){setScope(null);return;}request(`/api/temporary-tasks/${task.id}/self-context?generation=${world.generation}`).then(v=>setScope(v.scope)).catch(()=>setScope(null));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[scopeKey]);
 const ask=String(task.draft||task.messages?.find((x:any)=>x.role==='user')?.text||task.title);
 const candidate=useMemo(()=>matchSelf(ask,(world.selves as any[]).filter(x=>x.id!==self?.id),(world as any).materials??[],(world as any).memories??[]),[ask,world,self]);
 const m=useMemo(()=>officeModel({task,artifacts,current,self,world,scope,busy,candidate}),[task,artifacts,current,self,world,scope,busy,candidate]);
 const [focus,setFocus]=useState<string|null>(null);
 const ackKey=`poju:office-ack:${world.ownerKey}:${task.id}`;const [ack,setAck]=useState<string|null>(()=>local.get<string>(ackKey));
 useEffect(()=>{if(!focus)return;const k=(e:KeyboardEvent)=>{if(e.key==='Escape')setFocus(null);};addEventListener('keydown',k);return()=>removeEventListener('keydown',k);},[focus]);
 const desk=(id:string)=>m.desks.find(d=>d.id===id);
 const roles=m.desks.filter(d=>d.kind==='role'),lead=desk('lead')!;
 const goRail=(r:RailItem)=>{if(r.desk)setFocus(r.desk);else if(r.go==='draft')p.onDraft();else if(r.go==='chat')p.onChat();else if(r.go==='about')p.onOpen('about');else if(r.go==='team')setFocus('table');};
 const merge=m.team?.merge&&m.teamState==='done'?m.team.merge:null;
 // Stays Chinese whatever the interface language: the server (task-navigator) and revisedBy() recognise this revision by
 // its first words 按分工核对的结论, and the revision is then named 按分工汇总的下一步修订 (translated where it is shown).
 const mergeText=merge?keep(`按分工核对的结论修订今天的安排。下一步：${strip(merge.next)}。依据：${merge.why.map((w:any)=>strip(w.text)).join('；')}。还没证实：${merge.unconfirmed.map(strip).join('；')}`).slice(0,1900):'';
 const noSources=!self&&!(task.materials??[]).some((x:any)=>x.selected);
 const running=m.teamState==='running'||busy===keep('正在分工');
 const teamBtn=(primary:boolean)=><button className={primary?'pj-btn primary':'pj-btn'} disabled={!!busy||running||noSources||task.run?.status==='planning'} onClick={p.onTeam}>{running?t('正在分工…'):m.team?t('按现在的资料重新分工'):t('请分身分工核对')}</button>;
 // What each pod's card says, all counted from the records.
 const isDraftMsg=(x:any)=>artifacts.some((e:any)=>e.artifact.sourceMessageId===x.id);
 const answers=(task.messages??[]).filter((x:any)=>x.role==='assistant'&&!isDraftMsg(x)).length;
 const revs=(m.main?.artifact?.revisions??[]) as any[];
 const waits=m.rail.filter(r=>r.group==='wait');
 const written=artifacts.filter((e:any)=>self&&(e.selfUse?.writers??[]).some((w:any)=>w.selfId===self.id)).length;
 const cards:Record<string,SceneCard>={};
 (m.team?.steps??[]).forEach((st:any)=>{const d=desk('role:'+st.ref);if(!d)return;const next=m.team.steps.filter((x:any)=>x.needs.includes(st.ref));const q=(st.findings??[]).filter((f:any)=>f.quote);const found=(st.findings??[]).length;
  cards['role:'+st.ref]={id:'role:'+st.ref,title:st.ref+' '+st.role,dot:d.color,big:String(found),unit:unit(found,'条判断','{n} 条判断'),rows:[[t('读的资料'),st.sources.length?t('{n} 份',{n:st.sources.length}):t('只用交接')],[t('交出'),st.handoff?(next.length?t('给 {roles}',{roles:list(next.map((x:any)=>x.role))}):t('给汇总')):'—']],foot:[[t('原文核对'),q.filter((f:any)=>f.quote.verified).length],[t('判断不了'),st.open?1:0]],hot:d.state==='running'};});
 if(lead)cards.lead={id:'lead',title:tx(lead.name),dot:lead.color,big:String(answers),unit:unit(answers,'次回答','{n} 次回答'),rows:[[t('写的方案'),written?t('{n} 份',{n:written}):'—'],[t('安排分工'),m.team?t('{n} 项',{n:m.team.steps.length}):'—']],foot:[[t('带入目标'),m.goals],[t('带入资料'),m.shelf.filter(x=>x.state==='in').length]],hot:lead.state==='running'};
 cards.owner={id:'owner',title:t('你'),dot:'#202B3B',big:String(waits.length),unit:t('件等你'),rows:[[t('你改的版本'),t('{n} 版',{n:revs.filter(r=>r.editor==='owner').length})],[t('采用的修订'),t('{n} 次',{n:revs.filter(r=>r.editor==='feedback').length})]],foot:[[t('没采用的修订'),(task.navigator?.feedback??[]).filter((f:any)=>f.status==='declined').length]],hot:waits.length>0};
 cards.shelf={id:'shelf',title:t('资料架'),dot:'#5B7F62',big:String(m.shelf.filter(x=>x.state==='in').length),unit:t('份带入'),rows:[[t('未带入'),t('{n} 份',{n:m.shelf.filter(x=>x.state!=='in').length})],[t('目标'),t('{n} 条',{n:m.goals})]],foot:[]};
 for(const d of m.desks.filter(x=>x.kind==='supplier'||x.kind==='candidate'))cards[d.id]={id:d.id,title:d.name,dot:'#8A94A3',big:d.kind==='supplier'?t('只提供资料'):t('候选'),unit:d.kind==='supplier'?'':t('没有参与'),rows:[],foot:[]};
 // What sits on each pod's side desks: the things that participant actually used or produced, one labelled desk each.
 const short=(v:string)=>strip(v).replace(/【[^】]*】/g,'').replace(/[（(].*$/,'').slice(0,5);
 const readLabel=(s:any)=>s.kind==='self_material'||s.kind==='task_material'?'读'+short(s.title):'读目标';
 // The sign as shown: in Chinese exactly readLabel; in another language "Read …" in that language's word order.
 const readTag=(s:any)=>{const l=readLabel(s);return l==='读目标'?t('读目标'):currentLang()==='zh'?l:t('读《{title}》',{title:short(s.title)});};
 const props:Record<string,SceneProp[]>={};
 (m.team?.steps??[]).forEach((st:any)=>{const d=desk('role:'+st.ref);const reading=d?.state==='running';const ok=(st.findings??[]).filter((f:any)=>f.quote?.verified).length;
  props['role:'+st.ref]=[...st.sources.slice(0,2).map((s:any)=>({label:readTag(s),kind:(readLabel(s)==='读目标'?'note':'doc') as 'note'|'doc',hot:reading})),
   ...(st.needs.length?[{label:t('接手 {refs}',{refs:list(st.needs)}),kind:'out' as const,hot:reading}]:[]),
   ...(ok?[{label:t('原文核对 {n}',{n:ok}),kind:'check' as const}]:[]),
   ...(st.handoff?[{label:t('交接单'),kind:'out' as const}]:[])].slice(0,3);});
 const inCount=m.shelf.filter(x=>x.state==='in').length;
 props.lead=self?[...(m.goals?[{label:t('目标 {n} 条',{n:m.goals}),kind:'note' as const}]:[]),...(inCount?[{label:t('资料 {n} 份',{n:inCount}),kind:'doc' as const}]:[]),...(m.team?[{label:m.teamState==='done'&&m.team.merge?t('汇总'):t('分工单'),kind:(m.team.merge?'check':'out') as 'check'|'out',hot:lead.state==='running'||m.teamState==='running'&&!m.team.steps.length}]:[]),{label:t('回答 {n} 次',{n:answers}),kind:'screen' as const}].slice(0,3)
  :[{label:t('讨论记录'),kind:'screen' as const},...(inCount?[{label:t('资料 {n} 份',{n:inCount}),kind:'doc' as const}]:[]),...(m.team?[{label:t('分工单'),kind:'out' as const}]:[])].slice(0,3);
 props.owner=[...(m.main?[{label:t('方案 第{n}版',{n:revs.length}),kind:'doc' as const}]:[]),...(revs.some(r=>r.editor==='owner')?[{label:t('你改了 {n} 版',{n:revs.filter(r=>r.editor==='owner').length}),kind:'screen' as const}]:[]),{label:waits.length?t('等你 {n} 件',{n:waits.length}):t('没有等你'),kind:'note' as const,hot:waits.length>0}];
 for(const d of m.desks.filter(x=>x.kind==='supplier'||x.kind==='candidate'))props[d.id]=[{label:d.kind==='supplier'?t('资料副本'):t('没有参与'),kind:d.kind==='supplier'?'doc':'note',off:true}];
 const mergeRefs=m.team?.merge?[...new Set<string>(m.team.merge.why.flatMap((w:any)=>w.from))]:[];
 const today=m.time?t('今天 {n} 分钟',{n:m.time.minutes}):'';
 const centreNote=m.teamState==='running'?(m.team.steps.length?t('正在分工 · {done}/{total} 交回',{done:m.team.steps.filter((s:any)=>s.status==='done').length,total:m.team.steps.length}):t('正在分工'))
  :m.team?.merge&&m.teamState==='done'?t('用了 {refs} 的结果',{refs:list(mergeRefs)})+(today?' · '+today:'')
  :today;
 const runningDesk=m.desks.find(d=>d.kind==='role'&&d.state==='running');
 const done=roles.filter(d=>d.state==='done').length;
 const leadBusy=m.teamState==='running'&&lead.state==='running'?lead.status.replace(/^进行中：/,''):'';
 const status=runningDesk?tx(runningDesk.name)+' '+tx(runningDesk.status.replace(/^进行中：/,'')):leadBusy?tx(lead.name)+' '+tx(leadBusy):m.team?t('{done}/{total} 项工作已交回 · {n} 件等你',{done,total:roles.length,n:waits.length}):t('还没有分工 · {n} 件等你',{n:waits.length});
 const askText=String(task.draft||task.messages?.find((x:any)=>x.role==='user')?.text||task.title).replace(/^【[^】]*】/,'');
 const mainLabel=m.main?t('方案第 {n} 版',{n:m.main.artifact.revisions.length}):t('还没有方案');
 const [filter,setFilter]=useState<'all'|'run'|'wait'|'done'>('all');
 const pct=(g:string)=>g==='done'?100:g==='run'?50:0;
 const shown=m.rail.filter(r=>filter==='all'||r.group===filter);
 const sub=(r:RailItem)=>r.desk?.startsWith('role:')?r.desk.slice(5)+' · '+tx(m.team?.lead?.name??''):r.desk==='lead'?tx(lead.name):r.desk==='table'?t('这件事'):r.go==='draft'?t('当前方案'):r.go==='chat'?t('讨论'):r.go==='team'?t('分工'):'';
 return <div className="pj-office" data-focus={focus?'yes':'no'}>
  {focus&&<OfficeDetail m={m} id={focus} task={task} self={self} scope={scope} onClose={()=>setFocus(null)} onFocus={setFocus} onOpen={p.onOpen} onDraft={p.onDraft} onChat={p.onChat}/>}
  <div className="pj-of-stage">
   <div className="pj-of-connected" aria-label={t('这件事接入的资料')}>
    <span className="pj-of-connected-h">{t('已接入')}</span>
    {m.shelf.map(x=>{const reading=m.teamState==='running'&&m.team?.steps.some((st:any)=>st.status==='running'&&st.sources.some((y:any)=>y.id===x.id));return <span key={x.id} className="pj-of-src" data-state={x.state} data-reading={reading?'yes':undefined} title={x.state==='in'?t('这件事会带入'):t('这件事没有带入')}>{x.title}{x.state==='out'?t(' · 未带入'):''}</span>;})}
    {m.goals>0&&<span className="pj-of-src" data-state="in">{t('目标 {n} 条',{n:m.goals})}</span>}
    {!m.shelf.length&&<span className="pj-of-src" data-state="idle">{t('没有资料')}</span>}
    <button type="button" className="pj-link" onClick={()=>p.onOpen(self?'about':'materials')}>{self?t('调整范围'):t('加资料')}</button>
   </div>
   <OfficeScene desks={m.desks} team={m.team} teamState={m.teamState} edges={m.edges} shelf={m.shelf} mainLabel={mainLabel} versions={m.main?m.main.artifact.revisions.length:0} taskLabel={askText.slice(0,34)+(m.time?t(' · {n} 分钟',{n:m.time.minutes}):'')} centreNote={centreNote} cards={cards} props={props} focus={focus} onFocus={setFocus} status={status}/>
  </div>
  <aside className="pj-of-panel" aria-label={t('任务状态')}>
   <section className="pj-of-nextbox" aria-label={t('现在该做什么')}>
    <header><span className="pj-of-who" style={{['--c' as any]:lead.color}}><i/>{tx(lead.name)}</span><small>{merge?t('汇总的下一步'):m.teamState==='running'?t('正在分工'):t('现在')}</small></header>
    {merge?<p className="pj-of-next">{tx(strip(merge.next))}</p>
     :m.teamState==='running'?<p className="pj-of-next">{m.team.steps.length?t('「{name}」正在把这件事分给 {n} 个工作角色…',{name:tx(m.team.lead.name),n:m.team.steps.length}):t('「{name}」正在把这件事分给 几 个工作角色…',{name:tx(m.team.lead.name)})}</p>
     :m.team?<p>{t('这次没有分工：{reason}',{reason:strip(m.team.reason??'')})}</p>
     :noSources?<p>{t('这件事没有带入资料，不需要分工；直接在讨论里问就好。')}</p>
     :<p>{t('可以请「{name}」把这件事分给临时工作角色：每个角色只读分给它的资料，交接和依据都留在办公室里。',{name:tx(lead.name)})}</p>}
    {m.failedNewer&&<p className="pj-warn" role="status">{t('最近一次重新分工没有完成：{message} 这里显示的是上一次完整的结果。',{message:tx(m.failedNewer.message)})}</p>}
    {merge&&m.readNowExcluded.length>0&&<p className="pj-warn">{t('分工读过{titles}，你之后把它排除了：涉及它的判断不再适用。',{titles:m.readNowExcluded.map(x=>'《'+x+'》').join('')})}</p>}
    {merge&&m.timeMoved&&<p className="pj-warn">{t(m.main?'这一步按分工时的 {was} 分钟给出；你后来说“{said}”，当前方案已按新时间改过。':'这一步按分工时的 {was} 分钟给出；你后来说“{said}”。',{was:m.timeMoved.was,said:m.timeMoved.said})}</p>}
    {merge&&m.addedSince.length>0&&<p className="pj-warn">{t('分工时没带入{titles}，现在已带入：结论还没用到它。',{titles:m.addedSince.map(x=>'《'+x+'》').join('')})}</p>}
    {merge?.ask&&!m.readNowExcluded.length&&!m.addedSince.length&&ack!==m.team.id&&<div className="pj-of-ask" role="status"><b>{t('等你决定')}</b><span>{strip(merge.ask)}</span><div className="pj-row">{self&&m.team.excluded.length>0?<button className="pj-btn" onClick={()=>p.onOpen('about')}>{t('在“关于我”里勾回资料')}</button>:<button className="pj-btn" onClick={p.onChat}>{t('去讨论里补充')}</button>}<button className="pj-btn quiet" onClick={()=>{local.set(ackKey,m.team.id);setAck(m.team.id);}}>{t('先不用，按现有记录继续')}</button></div></div>}
    {merge?.ask&&ack===m.team.id&&<p className="pj-muted">{t('你选了先按现有记录继续；资料范围没有改动。')}</p>}
    <div className="pj-row pj-of-actions">
     {merge&&m.main&&m.timeMoved&&<button className="pj-btn primary" onClick={()=>p.onDraft(m.main.artifact.id)}>{t('打开当前方案（按 {n} 分钟）',{n:m.timeMoved.now})}</button>}
     {merge&&m.main&&p.canRevise&&<button className={m.timeMoved?'pj-btn':'pj-btn primary'} disabled={!!busy} onClick={()=>p.onUseMerge(mergeText)}>{m.timeMoved?t('仍按这个下一步修订'):t('按这个下一步修订方案')}</button>}
     {merge&&!m.main&&<button className="pj-btn primary" disabled={!!busy} onClick={()=>p.onWriteDraft(t('写成方案：今天先做“{next}”。依据：{why}。还没证实：{unconfirmed}',{next:strip(merge.next),why:merge.why.map((w:any)=>strip(w.text)).join(semi()),unconfirmed:merge.unconfirmed.map(strip).join(semi())}).slice(0,990))}>{t('写成方案')}</button>}
     {!merge&&!noSources&&teamBtn(true)}
     {merge&&<button type="button" className="pj-btn" onClick={()=>setFocus('table')}>{t('每句的依据')}</button>}
     <button className="pj-btn quiet" onClick={p.onChat}>{t('回到讨论')}</button>
    </div>
   </section>
   <button type="button" className="pj-of-brain" onClick={()=>m.main?p.onDraft(m.main.artifact.id):setFocus('table')}>
    <span className="pj-of-brain-icon" aria-hidden="true">{m.main?m.main.artifact.revisions.length:'—'}</span>
    <span><b>{t('这件事 · {label}',{label:mainLabel})}</b><small>{m.main?(m.main.artifact.confirmed?.revisionId===m.main.artifact.currentRevisionId?t('你确认过这一版'):t('已保存，未确认'))+(today?' · '+today:''):t('可以一直讨论，需要时写成方案')}</small><em>{m.main?t('打开当前方案 →'):t('看这件事 →')}</em></span>
   </button>
   <header className="pj-of-status-h"><h2>{t('工作状态')}</h2><small>{t('账户 {n} 个分身 · 这件事关联 {k} 个',{n:m.counts.selves,k:m.counts.linked})}{m.team?' · '+t('分工交回 {done}/{total}',{done:m.counts.delivered,total:m.team.steps.length}):''}</small></header>
   <div className="pj-of-filters" role="tablist" aria-label={t('筛选')}>{([['all','全部'],['run','进行中'],['wait','等你'],['done','已交回']] as const).map(([k,label])=><button key={k} type="button" role="tab" aria-selected={filter===k} data-group={k} onClick={()=>setFilter(k)}>{t(label)} <b>{k==='all'?m.rail.length:m.rail.filter(r=>r.group===k).length}</b></button>)}</div>
   <ul className="pj-of-cards">{shown.length?shown.map(r=><li key={r.key}><button type="button" data-group={r.group} onClick={()=>goRail(r)}>
     <span className="pj-of-pct" data-group={r.group}>{r.group==='wait'?t('等你'):pct(r.group)+'%'}</span><span className="pj-of-card-t">{tx(r.text)}</span><small>{sub(r)}</small><span className="pj-of-bar"><i style={{width:(r.group==='wait'?100:pct(r.group))+'%'}}/></span></button></li>)
    :<li className="pj-muted">{filter==='run'?t('现在没有在进行的工作'):filter==='wait'?t('没有等你处理的事'):t('还没有记录')}</li>}</ul>
   <div className="pj-of-panel-foot">{m.team&&!running&&!noSources&&teamBtn(false)}<p className="pj-muted">{noSources?t('没有带入资料时不分工。'):t('分工会调用 AI：分工 1 次、每项工作 1 次、汇总 1 次；每项只读分给它的资料。')}</p></div>
  </aside>
 </div>;
}

/** The focused desk: duty, what it read, what it was handed, what it found (with the original words), what it handed on. */
function OfficeDetail({m,id,task,self,scope,onClose,onFocus,onOpen,onDraft,onChat}:{m:ReturnType<typeof officeModel>;id:string;task:any;self:any;scope:any;onClose:()=>void;onFocus:(id:string)=>void;onOpen:(d:'about'|'materials')=>void;onDraft:(id?:string)=>void;onChat:()=>void}){
 const d=id==='shelf'?{id:'shelf',kind:'shelf',name:'资料架',tag:'这件事能读的资料',duty:'分工时，每个工作角色只拿到分给它的那几份。',state:'idle',status:t('{included} 份带入，{left} 份没带入',{included:m.shelf.filter(x=>x.state==='in').length,left:m.shelf.filter(x=>x.state!=='in').length}),source:'依据：这件事的资料选择和“关于我”里的范围',color:'#5B7F62'} as any:m.desks.find(x=>x.id===id),step=id.startsWith('role:')?m.team?.steps.find((s:any)=>'role:'+s.ref===id):null;
 const ref=useRef<HTMLElement>(null);useEffect(()=>{ref.current?.focus();},[id]);
 const titleOf=(sid:string)=>{const s=m.team?.steps.find((x:any)=>x.ref===sid);if(s)return t('{ref} {role} 交来的内容',{ref:s.ref,role:s.role});for(const x of m.team?.steps??[]){const v=x.sources.find((y:any)=>y.id===sid);if(v)return '《'+tx(v.title)+'》';}return t('未知来源');};
 const next=step?m.team.steps.filter((s:any)=>s.needs.includes(step.ref)):[];
 const intoMerge=step&&m.team.merge?m.team.merge.why.filter((w:any)=>w.from.includes(step.ref)):[];
 return <section className="pj-of-detail" ref={ref} tabIndex={-1} aria-label={t('{name} 的详情',{name:tx(d?.name??'这件事')})} style={{['--c' as any]:d?.color??'#244E91'}}>
  <header><div><small>{tx(d?.tag??'这件事')}</small><h2>{tx(d?.name??'这件事和它的成果')}</h2></div><button className="pj-icon" onClick={onClose} aria-label={t('收起详情')}>×</button></header>
  {d&&<><p className="pj-of-d-state" data-state={d.state}>{deskStatus(d)}</p><p className="pj-of-d-src">{tx(d.source)}</p><p>{tx(d.duty)}</p></>}
  {step&&<>
   <h3>{t('读了什么')}</h3>{step.sources.length?<ul className="pj-of-d-list">{step.sources.map((s:any)=><li key={s.id}>《{tx(s.title)}》<small>{s.kind==='self_material'?t('分身资料'):s.kind==='task_material'?t('这件事的资料'):t('分身目标')}</small></li>)}</ul>:<p className="pj-muted">{t('没有分给它资料，只用交来的结果。')}</p>}
   {m.team.excluded.length>0&&<p className="pj-muted">{t('这次没带入：{titles}（它读不到）',{titles:m.team.excluded.map((x:string)=>'《'+x+'》').join('')})}</p>}
   {step.needs.length>0&&<><h3>{t('接手')}</h3>{step.needs.map((n:string)=>{const up=m.team.steps.find((s:any)=>s.ref===n);return <div key={n} className="pj-of-d-hand"><button type="button" className="pj-of-from" onClick={()=>onFocus('role:'+n)}>{n} {up?.role}</button><pre>{up?.handoff==null?t('还没交来'):strip(up.handoff)}</pre></div>;})}</>}
   <h3>{t('做了什么')}</h3>{(step.findings??[]).length?<ol className="pj-of-d-findings">{step.findings.map((f:any,i:number)=><li key={i}><p>{strip(f.text)}</p>{f.quote?<blockquote data-verified={f.quote.verified?'yes':'no'}><q>{f.quote.text}</q><small>{f.quote.verified?t('✓ 原文核对过'):t('⚠ 没在原文里找到这句')} · {t('出自{source}',{source:titleOf(f.quote.sourceId)})}</small></blockquote>:<small className="pj-muted">{t('没有引用原文（推断）')}</small>}</li>)}</ol>:<p className="pj-muted">{step.status==='running'?t('正在做…'):t('还没有结果。')}</p>}
   {step.open&&<><h3>{t('判断不了')}</h3><p className="pj-of-d-open">{strip(step.open)}</p></>}
   {step.handoff&&<><h3>{t('交出')}</h3><div className="pj-of-d-hand"><span>{next.length?list(next.map((s:any)=>t('交给 {ref} {role}',{ref:s.ref,role:s.role}))):t('交给汇总')}</span><pre>{strip(step.handoff)}</pre></div></>}
   {intoMerge.length>0&&<><h3>{t('进了结论的哪一句')}</h3><ul className="pj-of-d-list">{intoMerge.map((w:any,i:number)=><li key={i}><button type="button" className="pj-link" onClick={()=>onFocus('table')}>{strip(w.text)}</button></li>)}</ul></>}
  </>}
  {(id==='lead')&&<>
   {self&&scope?<><h3>{t('这件事带入的范围')}</h3><ul className="pj-of-d-list">{scope.goals.map((g:any)=><li key={g.id} data-off={g.used?undefined:'yes'}>{labelled(tx(g.role),g.text.replace(/^【[^】]*】/,'').slice(0,40))}<small>{g.used?t('带入'):t('没带入')}</small></li>)}{scope.materials.map((x:any)=><li key={x.id} data-off={x.used?undefined:'yes'}>《{x.title}》<small>{x.used?t('带入'):t('没带入（你排除了）')}</small></li>)}{scope.methods.filter((x:any)=>x.inUse).map((x:any)=><li key={x.bindingId}>{t('方法：{label}',{label:x.label})}<small>{t('这件事在用')}</small></li>)}</ul><button className="pj-btn" onClick={()=>onOpen('about')}>{t('在“关于我”里调整')}</button></>
    :!self?<><p className="pj-muted">{t('这件事没有关联分身，回答只用你在这里说的话和加的资料。')}</p><button className="pj-btn" onClick={()=>onOpen('about')}>{t('看看可以关联哪个分身')}</button></>:null}
   {m.team&&<><h3>{t('这次分工')}</h3><p>{strip(m.team.reason??'')}</p><ol className="pj-of-d-list">{m.team.steps.map((s:any)=><li key={s.ref}><button type="button" className="pj-link" onClick={()=>onFocus('role:'+s.ref)}>{s.ref} {s.role}</button><small>{tx(strip(s.duty))}</small></li>)}</ol></>}
   <button className="pj-btn quiet" onClick={onChat}>{t('看它在讨论里的回答')}</button>
  </>}
  {id==='shelf'&&<><h3>{t('这件事能读的资料')}</h3>{m.shelf.length?<ul className="pj-of-d-list">{m.shelf.map(x=><li key={x.id} data-off={x.state==='in'?undefined:'yes'}>《{x.title}》<small>{x.state==='in'?t('带入'):x.state==='out'?t('没带入（你排除了）'):t('未选中')} · {t('来自{from}',{from:tx(x.from)})}</small></li>)}</ul>:<p className="pj-muted">{t('没有带入资料。')}</p>}{m.goals>0&&<p>{t('另外带入你确认的目标 {n} 条。',{n:m.goals})}</p>}<button className="pj-btn" onClick={()=>onOpen(self?'about':'materials')}>{self?t('在“关于我”里调整范围'):t('添加或选择资料')}</button></>}
  {id==='owner'&&<>
   <h3>{t('等你')}</h3>{m.rail.filter(r=>r.group==='wait').length?<ul className="pj-of-d-list">{m.rail.filter(r=>r.group==='wait').map(r=><li key={r.key}>{tx(r.text)}</li>)}</ul>:<p className="pj-muted">{t('现在没有等你处理的事。')}</p>}
   <h3>{t('你做过的决定')}</h3><ul className="pj-of-d-list">{m.chain.filter(c=>c.who===keep('你')||c.who===keep('你采用的修订')).map(c=><li key={c.id}>{t('第 {n} 版：{what}',{n:c.n,what:tx(c.what)})}</li>)}{(task.navigator?.feedback??[]).filter((f:any)=>f.status==='declined').map((f:any)=><li key={f.id}>{t('没采用：按“{text}”的修订',{text:strip(f.text).slice(0,20)})}</li>)}{!m.chain.some(c=>c.who===keep('你')||c.who===keep('你采用的修订'))&&!(task.navigator?.feedback??[]).some((f:any)=>f.status==='declined')&&<li className="pj-muted">{t('还没有')}</li>}</ul>
  </>}
  {id==='table'&&<>
   {m.team?.merge&&<><h3>{t('汇总的下一步')}</h3><p className="pj-of-next">{tx(strip(m.team.merge.next))}</p><h3>{t('每一句的依据')}</h3><ol className="pj-of-d-findings">{m.team.merge.why.map((w:any,i:number)=><li key={i}><p>{strip(w.text)}</p>{w.from.map((f:string)=>{const s=m.team.steps.find((x:any)=>x.ref===f);const q=supportFor(w.text,(s?.findings??[]).filter((x:any)=>x.quote)).slice(0,2);return <div key={f} className="pj-of-d-trace"><button type="button" className="pj-of-from" onClick={()=>onFocus('role:'+f)}>{f} {s?.role}</button>{!q.length&&<small className="pj-muted"> {t('这一项没有能对上这句的原文引用')}</small>}{q.map((x:any,j:number)=><blockquote key={j} data-verified={x.quote.verified?'yes':'no'}><span className="pj-of-d-claim">{strip(x.text)}</span><q>{x.quote.text}</q><small>{x.quote.verified?t('✓ 原文核对过'):t('⚠ 没在原文里找到')} · {t('出自{source}',{source:titleOf(x.quote.sourceId)})}</small></blockquote>)}</div>;})}</li>)}</ol>
    {m.team.merge.unconfirmed.length>0&&<><h3>{t('还没证实')}</h3><ul className="pj-of-d-list">{m.team.merge.unconfirmed.map((u:string,i:number)=><li key={i}>{strip(u)}</li>)}</ul></>}</>}
   <h3>{t('当前成果怎么来的')}</h3>{m.chain.length?<ol className="pj-of-chain">{m.chain.map(c=><li key={c.id} data-current={c.current?'yes':undefined}><b>{t('第 {n} 版',{n:c.n})}</b><span>{tx(c.who)} · {tx(c.what)}</span><small>{new Date(c.at).toLocaleString(locale(),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}{c.current?' · '+t('当前'):''}</small></li>)}</ol>:<p className="pj-muted">{t('还没有方案。可以一直讨论，需要时再写成方案。')}</p>}
   {m.main&&<button className="pj-btn" onClick={()=>onDraft(m.main.artifact.id)}>{t('打开当前方案')}</button>}
  </>}
  {d?.kind==='candidate'&&<><p className="pj-muted">{t('候选分身没有参与，也没有读这件事的任何内容。')}</p><button className="pj-btn" onClick={()=>onOpen('about')}>{t('在“关于我”里看它会带入什么')}</button></>}
  {d?.kind==='supplier'&&<button className="pj-btn" onClick={()=>onOpen('materials')}>{t('在“资料”里选择是否发送')}</button>}
 </section>;
}
