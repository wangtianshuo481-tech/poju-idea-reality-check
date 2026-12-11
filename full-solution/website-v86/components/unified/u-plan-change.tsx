'use client';
// v3 D4 (2026-11-14), G05 计划差异: change a plan by previewing the difference first — the goal, the done-when, the order
// of steps not yet started, steps to skip (with a reason) or bring back — and what is kept (completed steps, every
// attempt and feedback); then confirm. If the plan changed after the preview, confirming is refused and the preview
// has to be made again.
import {useEffect,useRef,useState} from 'react';
import {t,tx,fmtDate} from '../poju/poju-i18n';
import {u,newKey,uploadFile,type UError,type UploadState} from './u-api';
import {ErrorBox,Section,Badge} from './u-kit';
import {useU} from './u-api';

/** v3 D5: what a finished step found goes back to the exploration this plan came from, as a receipt the person adopts
 *  there; and a note when that exploration has a newer decision package. */
const COND_NOW:Record<string,string>={to_check:'待核',met:'已满足',blocked:'卡住'};
export function FlowBack({planId,steps}:{planId:string;steps:any[]}){
 const q=useU<any>('/guidance/'+planId+'/flowback',[planId]);
 const done=steps.filter(s=>s.state==='completed');
 const [stepId,setStepId]=useState('');const [links,setLinks]=useState<Record<string,string>>({});const [gateAns,setGateAns]=useState<Record<string,string>>({});const [summary,setSummary]=useState('');
 const [busy,setBusy]=useState(false);const [err,setErr]=useState<UError|null>(null);const [ok,setOk]=useState(false);const key=useRef<string|null>(null);
 const [condAns,setCondAns]=useState<Record<string,string>>({});
 const [pFrom,setPFrom]=useState(''),[pTo,setPTo]=useState(''),[basis,setBasis]=useState('self_record'),[hours,setHours]=useState('');
 const d=q.data;if(!d||!d.available)return null;
 const hoursN=hours.trim()===''?null:Number(hours);const hoursOk=hoursN===null||(Number.isFinite(hoursN)&&hoursN>=0&&hoursN<=168);const periodOk=(!pFrom&&!pTo)||(!!pFrom&&!!pTo&&pFrom<=pTo);
 const sid=stepId||done[done.length-1]?.id||'';
 const chosen=Object.entries(links).filter(([,v])=>v).map(([claimId,effect])=>({claimId,effect}));
 const answers=Object.entries(gateAns).filter(([,v])=>v==='met'||v==='blocked').map(([claimId,v])=>({claimId,met:v==='met'}));
 const cAnswers=Object.entries(condAns).filter(([,v])=>v==='holds'||v==='holds_lasting'||v==='not').map(([conditionId,v])=>({conditionId,holds:v!=='not',...(v==='holds_lasting'?{lasting:true}:{})}));
 const href='#/explore/'+d.runId;
 const send=async()=>{setBusy(true);setErr(null);key.current=key.current??newKey();
  try{await u('POST','/guidance/'+planId+'/steps/'+sid+'/to-receipt',{links:chosen,...(answers.length?{gateAnswers:answers}:{}),...(cAnswers.length?{conditionAnswers:cAnswers}:{}),...(pFrom&&pTo?{period:{from:pFrom,to:pTo}}:{}),basis,...(hoursN!==null?{weeklyHours:hoursN}:{}),...(summary.trim()?{summary:summary.trim()}:{}),receivedAt:(()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);})()},{idem:key.current});key.current=null;setOk(true);setLinks({});setGateAns({});setCondAns({});setPFrom('');setPTo('');setHours('');setSummary('');q.reload();}
  catch(e){if((e as UError).code!=='NETWORK')key.current=null;setErr(e as UError);}finally{setBusy(false);}};
 const STATUS:Record<string,string>={recorded:t('待采用'),applied:t('已采用'),withdrawn:t('已撤回')};
 return <Section title={t('带回探索')}>
  <p className="pj-muted us-small">{d.runTitle?t('这个计划来自探索「{run}」的路线「{route}」。做完的步骤可以当作一条回执带回去：在探索里先看影响，你采用了才生成新的判断。',{run:d.runTitle,route:d.routeTitle}):t('这个计划来自一次探索的路线「{route}」。做完的步骤可以当作一条回执带回去：在探索里先看影响，你采用了才生成新的判断。',{route:d.routeTitle})}</p>
  {d.newerPackage?<p className="pj-warn" role="status">{t('这条路线所在的探索有了新的判断（回执修订 {n}）。',{n:d.newerPackage.receiptRevision})} <a href={href}>{t('去看看')}</a></p>:null}
  {d.sent.length?<ul className="us-small">{d.sent.map((r:any)=><li key={r.id}>{r.receivedAt} · <Badge state={r.status==='applied'?'ok':'paused'} label={STATUS[r.status]??r.status}/></li>)}</ul>:null}
  {ok?<p role="status">{t('已经带回探索：去探索里看影响，决定要不要采用。')} <a href={href}>{t('打开探索')}</a></p>:null}
  {!done.length?<p className="pj-muted us-small">{t('先完成一步，才有结果可以带回。')}</p>:!d.canSend?<p className="pj-muted us-small">{t('这次探索还没有交付决策包，暂时不能带回。')}</p>:<>
   <label className="pj-field"><span>{t('哪一步的结果')}</span><select value={sid} onChange={e=>setStepId(e.target.value)}>{done.map((s:any)=><option key={s.id} value={s.id}>{s.instruction.slice(0,60)}</option>)}</select></label>
   <fieldset className="ux-receipt-links"><legend>{t('它证实或推翻了哪些主张')}</legend>
    {d.claims.length?d.claims.map((cl:any)=><label key={cl.id} className="ux-receipt-link"><span>{cl.text}</span><select value={links[cl.id]??''} onChange={e=>{const v=e.target.value;setLinks(x=>({...x,[cl.id]:v}));}} aria-label={t('这条回执对它的作用')}><option value="">{t('无关')}</option><option value="supports">{t('证实')}</option><option value="contradicts">{t('推翻')}</option></select></label>)
     :<p className="pj-muted us-small">{t('这条路线没有可以关联的主张。')}</p>}
   </fieldset>
   {(d.gates??[]).length?<fieldset className="ux-receipt-links"><legend>{t('它回答了哪个制度门槛')}</legend>
    {d.gates.map((g:any)=><label key={g.id} className="ux-receipt-link"><span>{t('制度门槛：{rule}',{rule:g.rule})}</span><select value={gateAns[g.id]??''} onChange={e=>{const v=e.target.value;setGateAns(x=>({...x,[g.id]:v}));}} aria-label={t('你的回答')}><option value="">{t('无关')}</option><option value="met">{t('这几项都能满足')}</option><option value="blocked">{t('有一项做不到')}</option></select></label>)}
   </fieldset>:null}
   {(d.conditions??[]).length?<fieldset className="ux-receipt-links"><legend>{t('它回答了这条路线的哪些条件')}</legend>
    {d.conditions.map((k:any)=><label key={k.id} className="ux-receipt-link"><span>{k.text} <span className="pj-muted us-small">{t('现在：{s}',{s:t(COND_NOW[k.status]??k.status)})}</span></span><select value={condAns[k.id]??''} onChange={e=>{const v=e.target.value;setCondAns(x=>({...x,[k.id]:v}));}} aria-label={t('按做下来的实际情况')}><option value="">{t('无关')}</option><option value="holds">{t('已满足（这段期间）')}</option><option value="holds_lasting">{t('已满足（以后也会如此）')}</option><option value="not">{t('卡住：挡住这条路线')}</option></select></label>)}
    <p className="pj-muted us-small">{t('按这一步做下来的实际情况回答。只改这条路线；在探索里先看影响，你采用了才算数。')}</p>
   </fieldset>:null}
   <fieldset className="ux-receipt-links"><legend>{t('适用期间和依据')}</legend>
    <label className="pj-field"><span>{t('从')}</span><input type="date" value={pFrom} onChange={e=>setPFrom(e.target.value)}/></label>
    <label className="pj-field"><span>{t('到')}</span><input type="date" value={pTo} onChange={e=>setPTo(e.target.value)}/></label>
    <label className="pj-field"><span>{t('依据')}</span><select value={basis} onChange={e=>setBasis(e.target.value)}><option value="self_record">{t('本人记录')}</option><option value="verifiable">{t('可核对的结果')}</option><option value="inferred">{t('系统推断')}</option></select></label>
    <label className="pj-field"><span>{t('这段期间每周实际能投入几小时（可空）')}</span><input type="number" min={0} max={168} step="any" value={hours} onChange={e=>setHours(e.target.value)}/></label>
    {!periodOk?<p className="pj-warn us-small" role="alert">{t('开始和结束日期要都填，开始不晚于结束。')}</p>:null}
   </fieldset>
   <label className="pj-field"><span>{t('说明（可空：默认用这一步交的内容）')}</span><textarea rows={2} maxLength={600} value={summary} onChange={e=>setSummary(e.target.value)}/></label>
   <ErrorBox error={err}/>
   <p className="ug-trial-actions"><button type="button" className="pj-btn" disabled={busy||(!chosen.length&&!answers.length&&!cAnswers.length&&hoursN===null)||!sid||!hoursOk||!periodOk} onClick={()=>void send()}>{busy?t('正在保存…'):t('带回探索')}</button></p>
  </>}
 </Section>;
}
/** v3 G06 (2026-11-14) 先看影响: before a material of the person's own applies, every step not yet started that it would
 *  change, as it is and as proposed, with the rule it belongs to, the sentence of the material it rests on and why; the
 *  scope (下一步 / 这个目标) and what is kept. Then apply or ignore. A method's step keeps the author's done signal and
 *  fields. Without AI only the scope is shown and applying only adds the material to the goal. */
const RULE:Record<string,string>={required_fields:'必填内容',human_review:'人工确认',number_range:'数值范围',table_reconcile:'表格核对',table_format:'表格格式'};
const ruleLabel=(id:string)=>id.startsWith('rubric:')?t('评分标准（{ids}）',{ids:id.slice(7)}):RULE[id]?t(RULE[id]):t('方法步骤 {id}',{id});
export function MaterialImpact({plan,mats,reload,reloadMats}:{plan:any;mats:any[];reload:()=>Promise<void>|void;reloadMats?:()=>Promise<void>|void}){
 const [paste,setPaste]=useState('');const [pasteTitle,setPasteTitle]=useState('');const [saving,setSaving]=useState(false);const [pasteNote,setPasteNote]=useState<string|null>(null);
 const pasteSt=useRef<{text:string;st:UploadState}|null>(null);
 const [mid,setMid]=useState('');const [scope,setScope]=useState<'step'|'goal'>('goal');
 const [pv,setPv]=useState<any>(null);const [busy,setBusy]=useState(false);const [err,setErr]=useState<UError|null>(null);const [done,setDone]=useState<string|null>(null);
 const key=useRef<string|null>(null);const applyKey=useRef<string|null>(null);
 const parsed=mats.filter((m:any)=>m.parse?.state==='parsed');
 // while the proposal is being prepared, look again every two seconds; an error stops looking and is shown
 useEffect(()=>{if(pv?.state!=='queued')return;let live=true;const h=setInterval(()=>{void u<any>('GET',`/guidance/${plan.id}/material-impacts/${pv.id}`).then(r=>{if(live)setPv((x:any)=>x?.id===r.impact.id?r.impact:x);}).catch(e=>{if(!live)return;setErr(e as UError);setPv((x:any)=>x?.id===pv.id?{...x,state:'failed'}:x);});},2000);return()=>{live=false;clearInterval(h);};},[pv?.id,pv?.state,plan.id]);
 if(plan.state!=='active')return null;
 // pasted text becomes a material of the person's own, processed like an upload; it is chosen once it has been read
 // saved once: a retry of the same text carries on from where it stopped (same key, same material), and reading is
 // waited for up to three minutes — the reader runs in the background
 const savePaste=async()=>{const text=paste.trim();if(text.length<8)return;setSaving(true);setErr(null);
  if(pasteSt.current?.text!==text)pasteSt.current={text,st:{}};const cur=pasteSt.current;
  try{const name=(pasteTitle.trim()||t('粘贴的笔记')).replace(/[\\/:*?"<>|\r\n]+/g,' ').slice(0,60)+'.txt';
   await uploadFile(new File([text],name,{type:'text/plain'}),'own_work',undefined,cur.st);const id=cur.st.materialId;setPasteNote(t('已保存，正在读取…'));
   for(let i=0;i<120&&id;i++){const m=await u<any>('GET','/materials/'+id);const st=(m.material??m)?.parse?.state;
    if(st==='parsed'){await reloadMats?.();setMid(id);setPaste('');setPasteTitle('');setPv(null);key.current=null;pasteSt.current=null;setPasteNote(null);return;}
    if(st==='failed'){pasteSt.current=null;setPasteNote(null);throw Object.assign(new Error(t('这段文字没有存成资料，请再试一次。')),{code:'INVALID_FILE',next:'',status:400});}
    await new Promise(res=>setTimeout(res,1500));}
   setPasteNote(t('已保存，还在读取：过一会儿再点一次「存成我的资料」，不会重复保存。'));}
  catch(e){setErr(e as UError);}finally{setSaving(false);}};
 const preview=async()=>{setBusy(true);setErr(null);setDone(null);key.current=key.current??newKey();
  try{const r=await u<any>('POST',`/guidance/${plan.id}/material-impacts`,{materialId:mid,scope},{idem:key.current});key.current=null;applyKey.current=null;setPv(r.impact);}
  catch(e){if((e as UError).code!=='NETWORK')key.current=null;setErr(e as UError);}finally{setBusy(false);}};
 const apply=async()=>{setBusy(true);setErr(null);applyKey.current=applyKey.current??newKey();
  try{const r=await u<any>('POST',`/guidance/${plan.id}/material-impacts/${pv.id}/apply`,{},{idem:applyKey.current});applyKey.current=null;setPv(null);
   setDone(r.revisedStepIds?.length?t('已按这份资料改好 {n} 步。',{n:r.revisedStepIds.length}):t('资料已加到这个目标。'));await reload();}
  catch(e){if((e as UError).code!=='NETWORK')applyKey.current=null;setErr(e as UError);if((e as UError).code==='VERSION_CONFLICT')setPv(null);}finally{setBusy(false);}};
 const dismiss=async()=>{setBusy(true);setErr(null);try{await u('POST',`/guidance/${plan.id}/material-impacts/${pv.id}/dismiss`,{});setPv(null);}catch(e){setErr(e as UError);}finally{setBusy(false);}};
 const changed=(pv?.changes??[]).filter((x:any)=>x.after);const added=pv?.scope==='goal'&&!(plan.materialIds??[]).includes(pv?.materialId);
 const canApply=!!pv&&(pv.state==='ready'||pv.state==='unavailable')&&(changed.length>0||added);
 return <details className="ug-impact"><summary><b>{t('先看资料会改变什么')}</b></summary>
  {parsed.length?<label className="pj-field"><span>{t('哪份资料')}</span><select value={mid} onChange={e=>{setMid(e.target.value);setPv(null);key.current=null;}}><option value="">{t('选一份')}</option>{parsed.map((m:any)=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>:null}
  <details className="ug-impact-paste" open={!parsed.length}><summary className="us-small">{t('或者直接粘贴文字（文件读不出来时也可以这样）')}</summary>
   <label className="pj-field"><span>{t('标题（可空）')}</span><input value={pasteTitle} maxLength={60} onChange={e=>setPasteTitle(e.target.value)} placeholder={t('粘贴的笔记')}/></label>
   <label className="pj-field"><span>{t('内容')}</span><textarea rows={4} maxLength={20000} value={paste} disabled={saving} onChange={e=>setPaste(e.target.value)}/></label>
   <p className="ug-trial-actions"><button type="button" className="pj-btn" disabled={saving||paste.trim().length<8} onClick={()=>void savePaste()}>{saving?t('正在保存…'):t('存成我的资料')}</button> <span className="pj-muted us-small">{t('存成你自己的资料，只在这个账户里用。')}</span></p>
   {pasteNote?<p className="pj-muted us-small" role="status">{pasteNote}</p>:null}
  </details>
  <fieldset className="ug-impact-scope"><legend>{t('用在哪里')}</legend>
   <label className="u-check"><input type="radio" name={'scope-'+plan.id} checked={scope==='step'} onChange={()=>{setScope('step');setPv(null);key.current=null;}}/>{t('只用于下一步')}</label>
   <label className="u-check"><input type="radio" name={'scope-'+plan.id} checked={scope==='goal'} onChange={()=>{setScope('goal');setPv(null);key.current=null;}}/>{t('用于这个目标（之后起草和复核也会用到）')}</label>
  </fieldset>
  <ErrorBox error={err}/>{done?<p role="status">{done}</p>:null}
  {!pv?<p className="ug-trial-actions"><button type="button" className="pj-btn" disabled={busy||!mid} onClick={()=>void preview()}>{busy?t('正在准备…'):t('预览影响')}</button></p>
  :<Section title={t('影响预览')}>
   {pv.state==='queued'?<p className="pj-muted" role="status">{t('AI 正在对照这份资料看还没开始的步骤…')}</p>:null}
   {pv.state!=='queued'&&pv.changes?.length?<ol className="ug-impact-list">{pv.changes.map((x:any)=><li key={x.stepId}>
    <p className="us-small pj-muted">{t('规则：{r}',{r:ruleLabel(x.ruleId)})}{x.method?' · '+t('来自方法：完成标准和栏目按作者的，不改'):''}</p>
    <div className="ug-impact-diff">
     <div><b>{t('现在')}</b><p>{tx(x.before.instruction)}</p><p className="pj-muted us-small">{t('完成信号：{x}',{x:tx(x.before.doneWhen)})}</p></div>
     {x.after?<div><b>{t('改成')}</b><p>{x.after.instruction}</p><p className="pj-muted us-small">{t('完成信号：{x}',{x:x.after.doneWhen})}</p>{x.after.fields?.join()!==x.before.fields?.join()?<p className="pj-muted us-small">{t('要交的栏目：{x}',{x:x.after.fields.join('、')})}</p>:null}</div>
      :<p className="pj-muted us-small">{t('这一步不变。')}</p>}
    </div>
    {x.after&&x.quote?<p className="us-small">{t('依据（资料「{title}」）：',{title:pv.materialTitle})}<q>{x.quote}</q></p>:null}
    {x.after&&x.reason?<p className="us-small">{t('原因：{r}',{r:x.reason})}</p>:null}
   </li>)}</ol>:null}
   {pv.materialGone?<p className="pj-warn">{t('这份资料已删除：引用的原文不再显示。')}</p>:null}
   {pv.truncated?<p className="pj-muted us-small">{t('资料较长：只对照了前 8000 字。')}</p>:null}
   {pv.message?<p className="pj-muted us-small">{tx(pv.message)}</p>:null}{pv.note?String(pv.note).split('\n').map((x:string,i:number)=><p key={i} className="pj-muted us-small">{tx(x)}</p>):null}
   {pv.state!=='queued'?<p className="us-small">{changed.length?t('应用后会改 {n} 步；它们开始之前都可以回到原稿。',{n:changed.length}):pv.scope==='goal'?t('步骤本身不变；之后起草和复核时会用到这份资料。'):t('没有要改的步骤。')}</p>:null}
   <p className="pj-muted us-small">{t('保留：{c} 个已完成的步骤，{a} 次交过的作品和它们的反馈；其他目标不变。',{c:pv.kept.completed,a:pv.kept.attempts})}</p>
   <p className="ug-trial-actions">{canApply?<button type="button" className="pj-btn primary" disabled={busy} onClick={()=>void apply()}>{changed.length?t('应用这些改动'):t('只把资料加到这个目标')}</button>:null}{' '}
    <button type="button" className="pj-btn" disabled={busy} onClick={()=>void dismiss()}>{t('忽略')}</button></p>
  </Section>}
 </details>;
}
/** 2026-11-16 我来决定时间或范围: always there in the adjustment preview (the AI saw a conflict, saw none, is not connected,
 *  failed, or there is no step left to rewrite). 延后时间 needs the new schedule and the new deadline; 缩小范围 needs what is
 *  handed in this time and its done standard. 「看每一步怎么安排」 shows every unfinished step with where it goes and why
 *  (the person may change each, give minutes), and the program's time check before and after; nothing is written until
 *  「确认这样调整」. The AI's options only fill the boxes; the person's words are what is saved. */
const firstLine=(s:unknown)=>String(s??'').split(/\r?\n/)[0];
const DISPO_LABEL:Record<string,string>={continue:'接着做',rewrite:'按你说的情况改写',postpone:'推迟到之后',drop:'这次暂不做'};
const CHECK_TONE:Record<string,string>={late:'warn',fits:'ok',unknown:'info'};
function PersonDecision({plan,pv,busy,setBusy,onApplied}:{plan:any;pv:any;busy:boolean;setBusy:(b:boolean)=>void;onApplied:(r:any)=>void}){
 const [kind,setKind]=useState<'time'|'scope'|''>('');const [text,setText]=useState('');const [standard,setStandard]=useState('');
 const [deadline,setDeadline]=useState('');const [minutes,setMinutes]=useState('');const [newMinutes,setNewMinutes]=useState('');
 const [rows,setRows]=useState<Record<string,{disposition?:string;reason?:string;minutes?:string}>>({});
 // 续五: the existing step handed in this time (缩小范围): chosen from the plan's unfinished steps
 const [deliver,setDeliver]=useState('');const auto=useRef<{text:string;standard:string}>({text:'',standard:''});
 const planV=useU<any>(kind==='scope'?`/guidance/${plan.id}`:null,[kind,plan.id,plan.version]);
 const openSteps:any[]=(planV.data?.steps??[]).filter((x:any)=>x.state!=='completed'&&!x.skipped);
 const [dp,setDp]=useState<any>(null);const [stale,setStale]=useState(false);const [err,setErr]=useState<UError|null>(null);
 const key=useRef<string|null>(null);const dpRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(dp&&!stale)dpRef.current?.focus();},[dp]);// eslint-disable-line react-hooks/exhaustive-deps
 const touch=()=>{if(dp)setStale(true);key.current=null;};
 const num=(s:string)=>{const n=Number(s);return s.trim()&&Number.isInteger(n)&&n>=1&&n<=1440?n:null;};
 const body=()=>({kind,text:text.trim(),...(kind==='scope'?{standard:standard.trim(),...(deliver?{deliverableStepId:deliver}:{})}:{}),deadline:deadline?new Date(deadline).toISOString():null,minutes:num(minutes),
  steps:Object.entries(rows).map(([stepId,x])=>({stepId,...(x.disposition?{disposition:x.disposition}:{}),...(x.reason?.trim()?{reason:x.reason.trim()}:{}),minutes:num(x.minutes??'')})),newMinutes:num(newMinutes)});
 const look=async()=>{setBusy(true);setErr(null);try{const r=await u<any>('POST',`/guidance/${plan.id}/material-impacts/${pv.id}/decision`,body());setDp(r.decision);setStale(false);key.current=null;}catch(e){setErr(e as UError);}finally{setBusy(false);}};
 const confirm=async()=>{setBusy(true);setErr(null);key.current=key.current??newKey();
  try{const r=await u<any>('POST',`/guidance/${plan.id}/material-impacts/${pv.id}/apply`,{decision:body(),hash:dp.hash},{idem:key.current});key.current=null;onApplied(r);}
  catch(e){if((e as UError).code!=='NETWORK')key.current=null;setErr(e as UError);if((e as UError).code==='VERSION_CONFLICT')setStale(true);}finally{setBusy(false);}};
 const pickDeliver=(id:string)=>{setDeliver(id);touch();const st=openSteps.find((x:any)=>x.id===id);if(!st)return;
  // the step's own words fill the boxes only while the person has not written their own
  const line=firstLine(st.instruction).slice(0,400),std=String(st.doneWhen??'').slice(0,1000);
  if(!text.trim()||text===auto.current.text)setText(line);if(!standard.trim()||standard===auto.current.standard)setStandard(std);auto.current={text:line,standard:std};};
 const choose=(k:'time'|'scope')=>{setKind(k);touch();setDp(null);setRows({});setDeliver('');// the dispositions of the other kind do not carry over (review)
 
  // the AI's option only fills the box when the person has not written their own
  const from=pv.conflict?(k==='time'?pv.conflict.time:pv.conflict.scope):'';const other=pv.conflict?(k==='time'?pv.conflict.scope:pv.conflict.time):'';
  if(from&&(!text.trim()||text===other))setText(from);};
 const ready=kind==='time'?text.trim().length>=4&&!!deadline:kind==='scope'?text.trim().length>=4&&standard.trim().length>=4:false;
 const Check=({c,label}:{c:any;label:string})=><p className={'us-small ug-check-'+(CHECK_TONE[c.state]??'info')}><b>{label}</b> {tx(c.text)}</p>;
 return <fieldset className="ug-decide" aria-describedby={'ug-decide-help-'+pv.id}><legend><b>{t('我来决定时间或范围')}</b></legend>
  <p id={'ug-decide-help-'+pv.id} className="pj-muted us-small">{pv.conflict?t('AI 判断这个变化和目标本身冲突。它的建议只是参考，由你来定。'):pv.state==='ready'?t('AI 没有判断为冲突。来不及或做不到时，由你来定。'):t('AI 这次没有给出判断。来不及或做不到时，由你来定。')}</p>
  {pv.conflict?<><p className="us-small">{t('依据（你说的）：')}<q>{pv.conflict.quote}</q></p><p className="us-small">{t('冲突在哪：{r}',{r:pv.conflict.reason})}</p></>:null}
  <div className="ug-decide-kinds" role="radiogroup" aria-label={t('我来决定时间或范围')}>
   <label className="u-check"><input type="radio" name={'decide-'+pv.id} checked={kind==='time'} onChange={()=>choose('time')}/><span><b>{t('延后时间')}</b> {t('按原来的完成标准做完，写明新的安排')}</span></label>
   <label className="u-check"><input type="radio" name={'decide-'+pv.id} checked={kind==='scope'} onChange={()=>choose('scope')}/><span><b>{t('缩小范围')}</b> {t('这次先交一部分，写明交什么和怎样算完成')}</span></label>
  </div>
  {kind?<div className="ug-decide-fields">
   {kind==='scope'?<label className="pj-field"><span>{t('这次要交的是哪一步')}</span><small className="pj-muted">{t('从现有的步骤里选：这一步这次一定要交，它会成为当前一步；其余每一步在下面逐项确认去向。')}</small>
    <select value={deliver} onChange={e=>pickDeliver(e.target.value)}><option value="">{t('不选（按当前一步）')}</option>{openSteps.map((x:any)=><option key={x.id} value={x.id}>{t('第 {n} 步',{n:(planV.data?.steps??[]).indexOf(x)+1})} · {tx(firstLine(x.instruction)).slice(0,60)}</option>)}</select></label>:null}
   <label className="pj-field"><span>{kind==='time'?t('新的安排（推迟到什么时候，怎么按原标准做完）'):t('这次先交什么')}</span><textarea rows={2} maxLength={400} value={text} onChange={e=>{setText(e.target.value);touch();}}/></label>
   {kind==='scope'?<label className="pj-field"><span>{t('这次的完成标准（做到什么样算完成）')}</span><textarea rows={2} maxLength={1000} value={standard} onChange={e=>{setStandard(e.target.value);touch();}}/><small className="pj-muted">{t('原来确认的完成标准：{s}',{s:plan.doneWhen||t('（没有写）')})}</small></label>:null}
   <div className="ug-decide-row">
    <label className="pj-field"><span>{kind==='time'?t('新的截止时间'):t('截止时间（可不填）')}</span><input type="datetime-local" value={deadline} onChange={e=>{setDeadline(e.target.value);touch();}}/></label>
    <label className="pj-field"><span>{t('截止前你能用多少分钟（可不填）')}</span><input type="number" inputMode="numeric" min={1} max={99999} value={minutes} onChange={e=>{setMinutes(e.target.value);touch();}}/></label>
   </div>
   <p className="ug-trial-actions"><button type="button" className="pj-btn" disabled={busy||!ready} onClick={()=>void look()}>{dp?t('按改动重新看'):t('看每一步怎么安排')}</button></p>
  </div>:null}
  <ErrorBox error={err}/>
  {dp&&kind?<div ref={dpRef} tabIndex={-1} className={'ug-decide-preview'+(stale?' is-stale':'')} aria-live="polite">
   {stale?<p className="pj-muted us-small" role="status">{t('改动后还没重新看：按「按改动重新看」更新下面的安排。')}</p>:null}
   {dp.problems?.length?<ul className="ug-decide-problems">{dp.problems.map((x:string,i:number)=><li key={i}>{tx(x)}</li>)}</ul>:null}
   {dp.deliverable?<div className="ug-decide-deliver us-small"><p><b>{t('这次要交：')}</b>{t('第 {n} 步',{n:dp.deliverable.n})}「{tx(firstLine(dp.deliverable.instruction))}」 · {t('交：{f}',{f:(dp.deliverable.fields??[]).map((x:string)=>tx(x)).join('、')||t('作品')})}</p>
    <p>{t('什么时候：{d}',{d:dp.deadline?fmtDate(dp.deadline,true):t('没有写截止')})} · {t('推迟或暂不做：{x}',{x:dp.rows.filter((r:any)=>r.disposition==='postpone'||r.disposition==='drop').map((r:any)=>t('第 {n} 步',{n:r.n})).join('、')||t('没有')})}</p>
    <p>{dp.check.after.need!==null?t('实际安排了 {need} 分钟，能用 {have} 分钟。',{need:dp.check.after.need,have:dp.check.after.have??t('（没写）')}):null}{dp.check.after.missing?.length?' '+t('待确认：{x}',{x:dp.check.after.missing.map((m:string)=>tx(m)).join('；')}):''}</p></div>:null}
   <Check c={dp.check.before} label={t('程序检查（按原计划）：')}/>{dp.check.before.state!=='late'||dp.rows.length?<Check c={dp.check.after} label={t('程序检查（按你的安排）：')}/>:null}
   {dp.kind==='scope'?<p className="us-small">{t('完成标准：{a} → {b}',{a:dp.standard.before||t('（没有写）'),b:dp.standard.after})}</p>:null}
   {/* 2026-11-16 (walk): the defaults are the program's rule, not a reading of what the person wrote — said so */}
   {dp.rows.length&&dp.kind==='scope'?<p className="us-small"><b>{t('下面的去向是程序按规则先填的：')}</b>{dp.deliverable?t('你选的那一步接着做，其余推迟。请逐步确认：交它之前必须先做的一步改成“接着做”，做不到或这次不需要的选“推迟到之后”或“这次暂不做”。'):t('当前这一步接着做（有改写就用改写），后面的推迟。请对照你写的「这次先交什么」逐步改：要交的那一步选“接着做”，做不到或这次不需要的选“推迟到之后”或“这次暂不做”。')}</p>:null}
   {dp.rows.length?<table className="ug-decide-table"><thead><tr><th>{t('步骤')}</th><th>{t('去向')}</th><th>{t('理由')}</th><th>{t('大约几分钟')}</th></tr></thead><tbody>
    {dp.rows.map((r:any)=>{const x=rows[r.stepId]??{};const set=(p:any)=>{setRows(v=>({...v,[r.stepId]:{...v[r.stepId],...p}}));touch();};
     const opts=['continue',...(r.canRewrite?['rewrite']:[]),...(dp.kind==='scope'?['postpone','drop']:[])];
     return <tr key={r.stepId}><td><b>{t('第 {n} 步',{n:r.n})}</b> {tx(r.instruction)}</td>
      <td data-label={t('去向')}><select aria-label={t('第 {n} 步的去向',{n:r.n})} value={x.disposition??r.disposition} onChange={e=>set({disposition:e.target.value})}>{opts.map(o=><option key={o} value={o}>{t(DISPO_LABEL[o])}</option>)}</select>{r.by==='person'?<small className="pj-muted"> {t('你改的')}</small>:null}</td>
      <td data-label={t('理由')}><input aria-label={t('第 {n} 步的理由',{n:r.n})} value={x.reason??''} placeholder={tx(r.reason)} maxLength={300} onChange={e=>set({reason:e.target.value})}/></td>
      <td data-label={t('大约几分钟')}><input aria-label={t('第 {n} 步大约几分钟',{n:r.n})} type="number" inputMode="numeric" min={1} max={1440} value={x.minutes??''} onChange={e=>set({minutes:e.target.value})}/></td></tr>;})}
   </tbody></table>:<p className="pj-muted us-small">{t('没有还没完成的步骤。')}</p>}
   {dp.add?<p className="us-small">{t('会新加一步：{x}（完成标准：{s}）',{x:dp.add.instruction,s:dp.add.doneWhen})} <label className="ug-inline">{t('大约几分钟')} <input type="number" inputMode="numeric" min={1} max={1440} value={newMinutes} onChange={e=>{setNewMinutes(e.target.value);touch();}}/></label></p>:null}
   <p className="pj-muted us-small">{t('确认之前什么都不写入。确认后，决定、截止、这次的范围、完成标准和每一步的去向一起保存；原来的标准和已经交过的作品留在历史里，推迟的步骤之后可以恢复。')}</p>
   <p className="ug-trial-actions"><button type="button" className="pj-btn primary" disabled={busy||stale||!!dp.problems?.length} onClick={()=>void confirm()}>{t('确认这样调整')}</button></p>
  </div>:null}
 </fieldset>;
}
/** 2026-11-15 「我的情况变了」: the person says in their own words what changed (less time, cannot speak aloud, a deadline
 *  moved, a tool or place is gone); the steps not started yet are rewritten for that, shown before and after with the words
 *  each change rests on, and applied only when the person says so. Started and finished steps stay as they are; a
 *  rewritten step can go back to what it was until it is started. */
export function ConditionChange({plan,reload}:{plan:any;reload:()=>Promise<void>|void}){
 const [text,setText]=useState('');const [scope,setScope]=useState<'step'|'goal'>('goal');const [open,setOpen]=useState(false);
 const [pv,setPv]=useState<any>(null);const [busy,setBusy]=useState(false);const [err,setErr]=useState<UError|null>(null);const [done,setDone]=useState<string|null>(null);
 const key=useRef<string|null>(null);const applyKey=useRef<string|null>(null);
 const box=useRef<HTMLDetailsElement>(null),ta=useRef<HTMLTextAreaElement>(null),pvRef=useRef<HTMLDivElement>(null),doneRef=useRef<HTMLParagraphElement>(null);
 // a late answer never brings back a preview the person moved on from
 useEffect(()=>{if(pv?.state!=='queued')return;let live=true;const h=setInterval(()=>{void u<any>('GET',`/guidance/${plan.id}/material-impacts/${pv.id}`).then(r=>{if(live)setPv((x:any)=>x?.id===r.impact.id?r.impact:x);}).catch(e=>{if(!live)return;setErr(e as UError);setPv((x:any)=>x?.id===pv.id?{...x,state:'failed'}:x);});},2000);return()=>{live=false;clearInterval(h);};},[pv?.id,pv?.state,plan.id]);
 // opened from 今天的一步 (情况变了): open here, bring it into view and put the cursor in the box
 const [arrive,setArrive]=useState(false);
 useEffect(()=>{let want=false;try{want=sessionStorage.getItem('ug:condition')===plan.id;if(want)sessionStorage.removeItem('ug:condition');}catch{}
  if(want){setOpen(true);setArrive(true);}},[plan.id]);
 // focus only once the panel is open: a box inside a closed panel cannot take focus
 useEffect(()=>{if(!open||!arrive)return;setArrive(false);box.current?.scrollIntoView({block:'start'});ta.current?.focus();},[open,arrive]);
 // after a preview appears or a change is applied, focus goes to it (the button that was pressed is gone)
 useEffect(()=>{if(pv?.id)pvRef.current?.focus();},[pv?.id]);useEffect(()=>{if(done)doneRef.current?.focus();},[done]);
 // a preview the person moves on from is dropped on the server too, so a queued one is not worked on
 const drop=()=>{if(pv&&(pv.state==='queued'||pv.state==='ready'||pv.state==='unavailable'))void u('POST',`/guidance/${plan.id}/material-impacts/${pv.id}/dismiss`,{}).catch(()=>{});setPv(null);key.current=null;};
 if(plan.state!=='active')return null;
 const preview=async()=>{setBusy(true);setErr(null);setDone(null);key.current=key.current??newKey();
  try{const r=await u<any>('POST',`/guidance/${plan.id}/material-impacts`,{condition:text.trim(),scope},{idem:key.current});key.current=null;applyKey.current=null;setPv(r.impact);}
  catch(e){if((e as UError).code!=='NETWORK')key.current=null;setErr(e as UError);}finally{setBusy(false);}};
 const apply=async()=>{setBusy(true);setErr(null);applyKey.current=applyKey.current??newKey();
  try{const r=await u<any>('POST',`/guidance/${plan.id}/material-impacts/${pv.id}/apply`,{},{idem:applyKey.current});applyKey.current=null;setPv(null);setText('');
   setDone(t('已按你说的情况改好 {n} 步。',{n:r.revisedStepIds?.length??0}));await reload();}
  catch(e){if((e as UError).code!=='NETWORK')applyKey.current=null;setErr(e as UError);if((e as UError).code==='VERSION_CONFLICT')setPv(null);}finally{setBusy(false);}};
 const dismiss=async()=>{setBusy(true);setErr(null);try{await u('POST',`/guidance/${plan.id}/material-impacts/${pv.id}/dismiss`,{});setPv(null);}catch(e){setErr(e as UError);}finally{setBusy(false);}};
 const changed=(pv?.changes??[]).filter((x:any)=>x.after);
 // 2026-11-16: the person's own decision is there whatever the preview's state (AI ready, not connected, failed, nothing
 // left to rewrite); with a conflict only a decision applies
 const decide=!!pv&&!!pv.condition&&['ready','unavailable','failed'].includes(pv.state);
 const canApply=!!pv&&pv.state==='ready'&&changed.length>0&&!pv.conflict;
 const decided=async(r:any)=>{setPv(null);setText('');key.current=null;
  setDone(t('已记下你的决定：{x}。接着做 {c} 步，改写 {n} 步，推迟或暂不做 {p} 步。',{x:r.decision.kind==='time'?t('延后时间'):t('缩小范围'),c:(r.decision.steps??[]).filter((k:any)=>k.disposition==='continue').length,n:r.revisedStepIds?.length??0,p:(r.decision.steps??[]).filter((k:any)=>k.disposition==='postpone'||k.disposition==='drop').length}));await reload();};
 return <details ref={box} className="ug-impact ug-condition" id={'ug-condition-'+plan.id} open={open} onToggle={e=>setOpen((e.currentTarget as HTMLDetailsElement).open)}><summary><b>{t('我的情况变了')}</b> <span className="pj-muted us-small">{t('时间、地点、截止日期或能用的条件变了，按现在的情况调整接下来的步骤')}</span></summary>
  <label className="pj-field"><span>{t('哪里变了')}</span><textarea ref={ta} rows={3} maxLength={600} value={text} onChange={e=>{setText(e.target.value);if(pv)drop();key.current=null;}} placeholder={t('例如：这周合租，晚上不能出声练习；面试提前到周五；每天只有 15 分钟')}/></label>
  <fieldset className="ug-impact-scope"><legend>{t('改哪些步骤')}</legend>
   <label className="u-check"><input type="radio" name={'cscope-'+plan.id} checked={scope==='step'} onChange={()=>{setScope('step');drop();}}/>{t('只改下一步')}</label>
   <label className="u-check"><input type="radio" name={'cscope-'+plan.id} checked={scope==='goal'} onChange={()=>{setScope('goal');drop();}}/>{t('接下来还没开始的步骤')}</label>
  </fieldset>
  <ErrorBox error={err}/>{done?<p role="status" tabIndex={-1} ref={doneRef}>{done}</p>:null}
  {!pv?<p className="ug-trial-actions"><button type="button" className="pj-btn" disabled={busy||text.trim().length<4} onClick={()=>void preview()}>{busy?t('正在准备…'):t('看看会怎么改')}</button></p>
  :<div ref={pvRef} tabIndex={-1} aria-live="polite"><Section title={t('调整预览')}>
   {pv.state==='queued'?<p className="pj-muted" role="status">{t('AI 正在按你说的情况看还没开始的步骤…')}</p>:null}
   {pv.state!=='queued'&&changed.length?<ol className="ug-impact-list">{changed.map((x:any)=><li key={x.stepId}>
    <div className="ug-impact-diff">
     <div><b>{t('现在')}</b><p>{tx(x.before.instruction)}</p><p className="pj-muted us-small">{t('完成信号：{x}',{x:tx(x.before.doneWhen)})}</p></div>
     <div><b>{t('改成')}</b><p>{x.after.instruction}</p><p className="pj-muted us-small">{t('完成信号：{x}',{x:x.after.doneWhen})}</p>{x.after.fields?.join()!==x.before.fields?.join()?<p className="pj-muted us-small">{t('要交的栏目：{x}',{x:x.after.fields.join('、')})}</p>:null}</div>
    </div>
    {x.quote?<p className="us-small">{t('依据（你说的）：')}<q>{x.quote}</q></p>:null}
    {x.reason?<p className="us-small">{t('原因：{r}',{r:x.reason})}</p>:null}
   </li>)}</ol>:null}
   {pv.message?<p className="pj-muted us-small">{tx(pv.message)}</p>:null}{pv.note?String(pv.note).split('\n').map((x:string,i:number)=><p key={i} className="pj-muted us-small">{tx(x)}</p>):null}
   {pv.state!=='queued'?<p className="us-small">{changed.length?t('应用后会改 {n} 步；它们开始之前都可以回到原稿。',{n:changed.length}):t('没有要改的步骤。')}</p>:null}
   <p className="pj-muted us-small">{t('保留：{c} 个已完成的步骤，{a} 次交过的作品和它们的反馈；其他目标不变。',{c:pv.kept.completed,a:pv.kept.attempts})}</p>
   <p className="ug-trial-actions">{canApply?<button type="button" className="pj-btn primary" disabled={busy} onClick={()=>void apply()}>{t('按这样调整')}</button>:null}{' '}
    <button type="button" className="pj-btn" disabled={busy} onClick={()=>void dismiss()}>{t('不改')}</button></p>
   {decide?<PersonDecision key={pv.id} plan={plan} pv={pv} busy={busy} setBusy={setBusy} onApplied={r=>void decided(r)}/>:null}
  </Section></div>}
 </details>;
}
export function PlanChanges({plan,steps,reload}:{plan:any;steps:any[];reload:()=>void}){
 const [goal,setGoal]=useState<string>(plan.goal??''),[doneWhen,setDoneWhen]=useState<string>(plan.doneWhen??'');
 const [order,setOrder]=useState<string[]>(steps.map(s=>s.id));const [skip,setSkip]=useState<Record<string,string>>({});const [unskip,setUnskip]=useState<string[]>([]);
 const [pv,setPv]=useState<any>(null);const [busy,setBusy]=useState(false);const [err,setErr]=useState<UError|null>(null);const key=useRef<string|null>(null);
 // a paused plan is changed after 继续 (the server refuses it while paused: D4 review)
 if(plan.state!=='active')return null;
 const byId=new Map(steps.map(s=>[s.id,s]));
 // only steps not yet started trade places (D4 review: a started or completed neighbour stays where it is)
 const canSwap=(i:number,j:number)=>j>=0&&j<order.length&&byId.get(order[i])?.state==='not_started'&&byId.get(order[j])?.state==='not_started';
 const move=(i:number,d:number)=>{const j=i+d;if(!canSwap(i,j))return;const a=[...order];[a[i],a[j]]=[a[j],a[i]];setOrder(a);setPv(null);};
 const body=()=>({...(goal!==(plan.goal??'')?{goal}:{}),...(doneWhen!==(plan.doneWhen??'')?{doneWhen}:{}),...(order.join()!==steps.map(s=>s.id).join()?{order}:{}),
  ...(Object.keys(skip).length?{skip:Object.entries(skip).map(([stepId,reason])=>({stepId,reason}))}:{}),...(unskip.length?{unskip}:{})});
 const preview=async()=>{setBusy(true);setErr(null);try{const r=await u<any>('POST','/guidance/'+plan.id+'/plan-changes',body());setPv(r.change);key.current=null;}catch(e){setErr(e as UError);setPv(null);}finally{setBusy(false);}};
 const apply=async()=>{if(!pv)return;setBusy(true);setErr(null);key.current=key.current??newKey();
  try{await u('POST','/guidance/'+plan.id+'/plan-changes/'+pv.id+'/apply',{},{idem:key.current});key.current=null;setPv(null);setSkip({});setUnskip([]);reload();}
  catch(e){if((e as UError).code!=='NETWORK')key.current=null;setErr(e as UError);if((e as UError).code==='VERSION_CONFLICT')setPv(null);}finally{setBusy(false);}};
 const KIND:Record<string,(d:any)=>string>={goal:d=>t('目标：{a} → {b}',{a:d.before||t('（空）'),b:d.after||t('（空）')}),doneWhen:d=>t('完成标准：{a} → {b}',{a:d.before||t('（空）'),b:d.after||t('（空）')}),
  move:d=>t('「{x}」从第 {a} 步移到第 {b} 步',{x:d.text,a:d.before,b:d.after}),skip:d=>t('跳过「{x}」：{r}',{x:d.text,r:d.after}),unskip:d=>t('恢复「{x}」',{x:d.text})};
 return <details className="ug-plan-change"><summary><b>{t('调整计划')}</b> <span className="pj-muted us-small">{t('先看改动，确认后才生效；已完成的步骤和交过的作品都保留。')}</span></summary>
  <label className="pj-field"><span>{t('目标')}</span><input value={goal} maxLength={2000} onChange={e=>{setGoal(e.target.value);setPv(null);}}/></label>
  <label className="pj-field"><span>{t('完成标准')}</span><input value={doneWhen} maxLength={600} onChange={e=>{setDoneWhen(e.target.value);setPv(null);}}/></label>
  <ol className="ug-change-steps">{order.map((id,i)=>{const s=byId.get(id);if(!s)return null;const movable=s.state==='not_started';
   return <li key={id}><span>{s.instruction}</span>
    {movable?<span className="ug-change-move"><button type="button" className="pj-link" aria-label={t('上移')} disabled={!canSwap(i,i-1)} onClick={()=>move(i,-1)}>↑</button><button type="button" className="pj-link" aria-label={t('下移')} disabled={!canSwap(i,i+1)} onClick={()=>move(i,1)}>↓</button></span>:null}
    {s.skipped?<label className="u-check us-small"><input type="checkbox" checked={unskip.includes(id)} onChange={e=>{setUnskip(x=>e.target.checked?[...x,id]:x.filter(y=>y!==id));setPv(null);}}/>{t('恢复这一步')}</label>
     :s.state!=='completed'?<label className="u-check us-small"><input type="checkbox" checked={id in skip} onChange={e=>{setSkip(x=>{const n={...x};if(e.target.checked)n[id]='';else delete n[id];return n;});setPv(null);}}/>{t('跳过')}
      {id in skip?<input className="ug-change-reason" value={skip[id]} placeholder={t('原因')} maxLength={400} onChange={e=>{const v=e.target.value;setSkip(x=>({...x,[id]:v}));setPv(null);}}/>:null}</label>:null}
   </li>;})}</ol>
  <ErrorBox error={err}/>
  {pv?<Section title={t('将要改动')}><ul>{pv.diff.map((d:any,i:number)=><li key={i}>{KIND[d.kind]?.(d)??d.kind}</li>)}</ul>
   <p className="pj-muted us-small">{t('保留：{c} 个已完成的步骤，{a} 次交过的作品和它们的反馈。',{c:pv.kept.completed,a:pv.kept.attempts})}</p>
   <p className="ug-trial-actions"><button type="button" className="pj-btn primary" disabled={busy} onClick={()=>void apply()}>{t('确认修改')}</button> <button type="button" className="pj-btn" disabled={busy} onClick={()=>setPv(null)}>{t('先不改')}</button></p></Section>
  :<p className="ug-trial-actions"><button type="button" className="pj-btn" disabled={busy||Object.values(skip).some(r=>r.trim().length<2)} onClick={()=>void preview()}>{t('预览改动')}</button></p>}
 </details>;
}
