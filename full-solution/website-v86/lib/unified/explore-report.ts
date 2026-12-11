// 探索方向: the downloadable decision package as Markdown (2026-11-12) — situation snapshot, comparison matrix, key
// uncertainties, source list, first validation action, every candidate route, and an appendix of dropped routes. Built
// from the stored structured report only, so a failed export never changes or loses the report. Headings come in the
// page language through `L.t`; stored system text goes through `L.x`; the person's own words and AI text stay as they
// are. The ordering score is explained as an ordering tool, never as a probability. Pure: no I/O.
import {money,type Constraint} from './explore-logic';

export type Lx={t:(s:string,v?:Record<string,string|number>)=>string;x:(s:string)=>string;date:(iso:string)=>string;
 /** Punctuation of the page language: '：' and '（…）' in Chinese and Japanese, ': ' and ' (…)' in English. */
 sep?:string;paren?:(s:string)=>string};
const esc=(s:unknown)=>String(s??'').replace(/\|/g,'\\|').replace(/\r?\n/g,' ');
const range=(a:number|null|undefined,b:number|null|undefined,f:(n:number)=>string,L:Lx)=>a==null&&b==null?L.t('未知'):a!=null&&b!=null?(a===b?f(a):`${f(a)}–${f(b)}`):a!=null?L.t('至少 {v}',{v:f(a)}):L.t('最多 {v}',{v:f(b!)});
export const REVERSIBILITY:Record<string,string>={easy:'容易回头',partial:'部分可回头',hard:'很难回头',unknown:'未知'};
export const TIER:Record<string,string>={pass:'硬约束通过',unknown:'有未确认的条件',fail:'硬约束未通过'};
export const CLAIM_STATUS:Record<string,string>={unverified:'未核对',supported:'有来源支持',contradicted:'有反证',conflict:'来源有支持也有反证',unknown:'来源不能确定',verified:'两个独立来源支持'};
export const STANCE:Record<string,string>={supports:'支持这个主张',contradicts:'反对这个主张',unknown:'不能确定'};
/** v3 S04: the four states of a bottleneck hypothesis, and its kind (the same words as 分身指导's 卡点). */
export const DIAG_LABEL:Record<string,string>={must:'必须先解决',optional:'可选改善',none_found:'当前未发现必须解决的问题',insufficient:'证据不足'};
export const BLOCKER_LABEL:Record<string,string>={information:'信息缺口',capability:'能力缺口',external_wait:'等待外部回应',resource_conflict:'资源冲突',goal_change:'目标变化',external_gate:'外部门槛'};
/** v3 B08: the kinds of receipt and where one stands. */
/** v3 S04: whose words a situation item used as a basis is — the person's own (quoted, confirmed or edited), an uploaded
 *  material's, or only the summary of what they wrote. */
export const FACT_LABEL:Record<string,string>={stated:'本人说过：{x}',material:'资料里写着：{x}',summary:'整理出的情况：{x}'};
export const factSource=(f:any):'stated'|'material'|'summary'=>f?.source?.type==='material'?'material':f?.confirmed||f?.editedByUser||(f?.source?.type==='user'&&f?.source?.quote)?'stated':'summary';
export const RECEIPT_KIND:Record<string,string>={written_reply:'书面回复',approval:'批准或授权',payment:'付款或到账',decision:'对方的决定',other:'其他'};
export const RECEIPT_STATUS:Record<string,string>={recorded:'待采用',applied:'已采用',withdrawn:'已撤回'};
export const KIND_LABEL:Record<string,string>={fact:'事实',preference:'偏好',constraint:'约束',inference:'推断',unknown:'未知',self_judgment:'自我判断'};

export function describeConstraint(k:Constraint,t:Lx['t']):string{
 switch(k.kind){
  case 'budget_max':return t('预算上限 {amount}',{amount:money(k.amount,k.currency)});
  case 'weekly_hours_max':return t('每周最多 {hours} 小时',{hours:k.hours});
  case 'deadline':return t('最晚 {date} 完成',{date:k.date});
  case 'income_floor':return k.per==='month'?t('期间收入每月不低于 {amount}',{amount:money(k.amount,k.currency)}):t('期间收入每年不低于 {amount}',{amount:money(k.amount,k.currency)});
  case 'eligibility':return k.status==='met'?t('资格：{requirement}（已满足）',{requirement:k.requirement}):k.status==='not_met'?t('资格：{requirement}（不满足）',{requirement:k.requirement}):t('资格：{requirement}（未确认）',{requirement:k.requirement});
  case 'avoid':return t('避免：{tag}',{tag:k.tag});
 }
}

/** 2026-11-15: a gate's state before and after a receipt */
export const GATE_STATE:Record<string,string>={to_check:'待核',met:'已满足',blocked:'卡住'};
export function buildMarkdown(rep:any,L:Lx):string{
 const S=L.sep??'：',P=L.paren??((v:string)=>'（'+v+'）');
 const r=rep.run,pkg=rep.package,out:string[]=[];
 // sample-space content is stored in Chinese with catalog entries; real content stays exactly as written
 const cx=(v:string|null|undefined)=>v==null?'':r.demo?L.x(v):v;
 const cands:any[]=rep.candidates??[];const byId=new Map(cands.map((x:any)=>[x.id,x]));
 const ev:any[]=rep.evidence??[];const evById=new Map(ev.map((x:any)=>[x.id,x]));
 const cost=(x:any)=>range(x.needs.cost.min,x.needs.cost.max,n=>money(n,x.needs.cost.currency),L);
 const months=(x:any)=>range(x.needs.months.min,x.needs.months.max,n=>L.t('{n} 个月',{n}),L);
 const hours=(x:any)=>range(x.needs.weeklyHours.min,x.needs.weeklyHours.max,n=>L.t('每周 {n} 小时',{n}),L);
 out.push(`# ${cx(r.title||r.question)}`);
 out.push('');
 out.push(`> ${L.t('决策包 v{v}',{v:r.runVersion??1})} · ${L.t('状态：{state}',{state:L.t(STATE_TEXT[r.state]??r.state)})} · ${pkg?L.t('冻结于 {at}',{at:L.date(pkg.frozenAt)}):L.t('部分结果（还没有冻结的决策包）')}`);
 if(r.demo)out.push(`> **${L.t('示例内容：这份文件来自示例空间，不是 AI 对真实处境的分析。')}**`);
 if(rep.snapshot)out.push(`> ${L.t('资料快照指纹：{hash}',{hash:String(rep.snapshot.hash).slice(0,16)})}`);
 out.push('');
 if(pkg?.diffFrom){out.push(`## ${L.t('与上一版的差异')}`);for(const s of pkg.diffFrom.summary)out.push(`- ${L.x(s)}`);
  if(pkg.diffFrom.affected?.length){out.push('',L.t('受影响的路线：'));for(const a of pkg.diffFrom.affected)out.push(`- ${cx(a.title)}: ${L.t(TIER[a.before]??a.before)} → ${L.t(TIER[a.after]??a.after)}${P(a.constraints.join(S===': '?', ':'、'))}`);}out.push('');}
 if(pkg?.receipt){const rc=pkg.receipt;out.push(`## ${L.t('回执与修订')}`,`- ${L.t('回执修订 {n}',{n:pkg.receiptRevision??1})} · ${L.t(RECEIPT_KIND[rc.kind]??rc.kind)} · ${rc.receivedAt}${S}${rc.summary}`);
  for(const x of rc.claims){const k=(st:string,cf?:boolean)=>st==='contradicted'&&cf?'conflict':st;out.push(`  - ${cx(x.text)}${S}${L.t(CLAIM_STATUS[k(x.before,x.beforeConflict)]??x.before)} → ${L.t(CLAIM_STATUS[k(x.after,x.afterConflict)]??x.after)}`);}
  for(const g of rc.gates??[])out.push(`  - ${L.t('制度门槛：{rule}',{rule:cx(g.rule)})}${S}${L.t(GATE_STATE[g.before]??g.before)} → ${L.t(GATE_STATE[g.after]??g.after)}`);
  for(const k of rc.conditions??[])out.push(`  - ${L.t('路线条件：「{route}」{text}',{route:cx(k.routeTitle),text:cx(k.text)})}${S}${L.t(GATE_STATE[k.before]??k.before)} → ${L.t(GATE_STATE[k.after]??k.after)}`);
  for(const x of rc.routes)out.push(`  - ${cx(x.title)}${S}${L.t('证据覆盖 {a} → {b}',{a:Math.round(x.coverageBefore*100)+'%',b:Math.round(x.coverageAfter*100)+'%'})}`);
  if(rc.line)out.push(`  - ${L.x(rc.line)}`);
  out.push('');}
 if(rep.gaps?.length){out.push(`## ${L.t('缺口与提前停止的原因')}`);for(const g of rep.gaps)out.push(`- ${L.x(g)}`);out.push('');}

 if(rep.diagnosis?.main&&rep.diagnosis.state==='done')out.push(`**${L.t('当前判断')}**${S}${cx(rep.diagnosis.main)}`,'');
 const vf=rep.verifyFirst;
 if(vf){out.push(`## ${L.t('建议先验证这件事')}`);
  if(vf.answered)out.push(L.t(vf.answered.met?'你在 {date} 带回了答案：这几项都能满足。':'你在 {date} 带回了答案：有一项做不到。',{date:vf.answered.receivedAt}),'');
  if(vf.unknown)out.push(`**${vf.from==='gate'?L.x(vf.unknown):cx(vf.unknown)}**`,'');
  // a gate's check is written from fixed templates (2026-11-15), like a route's fallback: translated
  const sys=vf.from==='route'||vf.from==='gate',T=(s:string)=>vf.from==='gate'?L.x(s):cx(s);
  out.push(`- ${L.t('怎么做')}${S}${T(vf.action)}`);for(const x of vf.steps??[])out.push(`  - ${sys?L.x(x):cx(x)}`);
  if(vf.whyFirst)out.push(`- ${L.t('为什么先做它')}${S}${T(vf.whyFirst)}`);
  const take=[vf.minutes?L.t('约 {n} 分钟',{n:vf.minutes}):null,vf.cost?cx(vf.cost):null,vf.deadlineDays?L.t('{n} 天内看结果',{n:vf.deadlineDays}):null].filter(Boolean);
  if(take.length)out.push(`- ${L.t('要花多少')}${S}${take.join(' · ')}`);
  out.push(`- ${L.t('什么结果会改变路线判断')}`);
  for(const [i,o] of vf.outcomes.entries())out.push(`  - ${vf.answered?.outcome===i?'**'+L.t('你的结果')+'**'+S:''}${L.t('如果')} ${T(o.if)} → ${sys?L.x(o.then):cx(o.then)}${P(o.routes.map((r:any)=>cx(r.title)).join(S===': '?', ':'、'))}`);
  if(vf.from==='route')out.push('',L.t('这是排在最前的路线自己的第一步：诊断没有给出跨路线的验证建议。'));
  if(vf.from==='gate')out.push('',L.t('这是一条路线依赖的制度门槛：诊断没有给出可用的跨路线验证建议。'));
  out.push('');}
 const glance=cands.filter((x:any)=>!x.dropped&&!x.mergedInto);
 if(glance.length){out.push(`## ${L.t('路线一览')}`);
  for(const x of [...glance.filter((y:any)=>y.tier!=='fail'),...glance.filter((y:any)=>y.tier==='fail')]){
   out.push(`### ${cx(x.title)}${x.recommended?' ★':''}${(x.checks??[]).length?' — '+L.t(TIER[x.tier]??x.tier):''}`,cx(x.summary),'');
   const ks:any[]=[...(x.conditionsLive??[]).map((k:any)=>({...k,hard:false})),...(x.checks??[]).map((k:any)=>({text:k.basis,status:k.status==='pass'?'met':k.status==='fail'?'blocked':'to_check',basis:null,hard:true}))];
   const line=(k:any)=>{const b=k.basis;const src=b?.kind==='claim'&&b.source?` [${L.t(b.source.stance==='contradicts'?'反证原文':'原文')}](${b.source.link||b.source.url})`:'';
    const why=b?.kind==='fact'&&b.quote?P(b.from==='material'?L.t('资料里写的：“{q}”',{q:b.quote}):L.t('你说的：“{q}”',{q:b.quote})):b?.kind==='claim'&&b.receipts?P(L.t('回执已记录')):b?.kind==='claim'&&b.check==='private'?P(L.t('要靠对方书面回复核对')):'';
    return`  - ${k.hard?L.t('硬条件')+S+L.x(k.text):b?.kind==='gate'?L.x(k.text):cx(k.text)}${why}${src}`;};
   for(const [st,label] of [['met','已满足（{n}）'],['blocked','卡住（{n}）'],['to_check','待核（{n}）']] as const){const xs=ks.filter(k=>k.status===st);out.push(`- ${L.t(label,{n:xs.length})}`);for(const k of xs)out.push(line(k));}
   // 2026-11-15 (after B-T06): the institutional gates of this route only
   for(const g of x.gates??[]){
    out.push(`- ${L.t('制度门槛：{rule}',{rule:cx(g.rule)})}${g.inherited?P(L.t('来自合并进这条路线的分支，仅供参考，不计入它的条件。')):''}`);
    out.push(`  - ${g.currency==='current'?L.t('现行规则'):g.currency==='outdated'?L.t('官方现行规定与这条说法不同'):g.currency==='unconfirmed'?L.t('读到的说法（现行官方规则待核）'):L.t('还没有读到原文')}${S}${cx(g.text)}${g.effectiveFrom?P(L.t('{date} 起施行',{date:g.effectiveFrom})):''}`);
    for(const s of g.sources??(g.source?[g.source]:[]))out.push(`  - ${s.official?L.t('官方原文：'):L.t('来源：')}[${cx(s.title)}](${s.link??s.url})${s.excerpt?` “${cx(s.excerpt)}”`:''}`);
    for(const s of g.setAside??[])out.push(`  - ${L.t('不计入')}${S}[${cx(s.title)}](${s.url})${(s.exclusion??[]).length?' — '+(s.exclusion as string[]).map(n=>L.x(n)).join(' '):''}`);
    if((g.personConditions??[]).length){out.push(`  - ${L.t('待你确认')}`);for(const p of g.personConditions)out.push(`    - ${cx(p)}`);}
   }
   if(x.tradeoff)out.push(`- ${L.t('关键取舍')}${S}${cx(x.tradeoff)}`);
   const v=x.firstValidation??{};if(v.action)out.push(`- ${L.t('第一步')}${S}${cx(v.action)}${v.doneWhen?' · '+L.t('做到：{x}',{x:cx(v.doneWhen)}):''}${v.exitWhen?' · '+L.t('停下：{x}',{x:cx(v.exitWhen)}):''}`);
   out.push('');}
 }
 out.push(`## ${L.t('处境快照')}`);
 out.push(`**${L.t('原话')}**${S}${cx(r.statement)}`,'');
 if(r.understanding){out.push(`- ${L.t('要决定什么')}${S}${cx(r.understanding.decide)}`);if(r.understanding.compare?.length)out.push(`- ${L.t('优先比较')}${S}${r.understanding.compare.map(cx).join('；')}`);}
 for(const kind of ['fact','preference','constraint','inference','unknown','self_judgment']){const items=(r.situation??[]).filter((s:any)=>s.kind===kind);if(!items.length)continue;
  out.push(`- **${L.t(KIND_LABEL[kind])}**`);for(const s of items)out.push(`  - ${cx(s.text)}${s.source?.quote?`${P(L.t('出处')+S+'“'+s.source.quote+'”')}`:''}${s.confirmed?` ${L.t('（本人已确认）')}`:''}`);}
 const cons:Constraint[]=rep.constraints??[];
 if(cons.length){out.push(`- **${L.t('硬约束')}**`);for(const k of cons)out.push(`  - ${cx(k.label)||describeConstraint(k,L.t)}`);}
 if(rep.snapshot?.materials?.length){out.push(`- **${L.t('使用的资料')}**`);for(const m of rep.snapshot.materials)out.push(`  - ${m.title}`);}
 out.push('');

 const dg=rep.diagnosis;
 if(dg){out.push(`## ${L.t('最影响判断的卡点')}`);
  if(dg.state==='failed')out.push(L.t('卡点诊断的输出不合格，没有采用。'));
  else if(dg.state==='skipped')out.push(L.t('为了给写路线留出调用和费用，这次没有做卡点诊断。'));
  else{
   if(dg.main)out.push(`**${L.t('当前判断')}**${S}${cx(dg.main)}`,'');
   const cl=new Map<string,any>((rep.claims??[]).map((x:any)=>[x.id,x])),sit=new Map<string,any>((r.situation??[]).map((x:any)=>[x.id,x]));
   for(const b of dg.bottlenecks){
    out.push(`- **${L.t(DIAG_LABEL[b.status]??b.status)}** · ${L.t(BLOCKER_LABEL[b.type]??b.type)}${S}${cx(b.text)}`);
    if(b.explanations.length)out.push(`  - ${L.t('可能的解释')}${S}${b.explanations.map(cx).join('；')}`);
    if(b.test)out.push(`  - ${L.t('怎样分辨')}${S}${cx(b.test)}`);
    if(b.changes)out.push(`  - ${L.t('会改变哪一步')}${S}${cx(b.changes)}`);
    const basis=b.basisIds.map((id:string)=>{const x=cl.get(id),f=sit.get(id);return x?`${cx(x.text)}${P(L.t(CLAIM_STATUS[x.status]??x.status))}`:f?L.t(FACT_LABEL[factSource(f)],{x:cx(f.text)}):id;});
    out.push(`  - ${L.t('依据')}${S}${basis.length?basis.join('；'):L.t('没有')}`);
    for(const n of b.notes)out.push(`  - ${L.x(n)}`);
   }
   for(const n of dg.notes)out.push(`- ${L.x(n)}`);
   out.push('',`### ${L.t('案例重建（只用读到原文的来源）')}`);
   if(!dg.readSources)out.push(L.t('没有读到原文的来源，不做案例重建。'));else if(!dg.cases.length)out.push(L.t('没有可以重建的案例。'));
   for(const k of dg.cases){
    out.push(`- **${cx(k.episode)}**`);if(k.copyClaim)out.push(`  - ${L.t('这个案例的结果不能直接推出照做就会成功。')}`);
    const sec=(title:string,xs:string[])=>{if(xs?.length)out.push(`  - ${L.t(title)}${S}${xs.map(cx).join('；')}`);};
    sec('当时的条件',k.conditions);sec('实际做了什么',k.actions);if(k.result)out.push(`  - ${L.t('报告的结果')}${S}${cx(k.result)}`);
    sec('为什么不能直接照搬',k.causalLimits);sec('在什么条件下可以借鉴',k.transferableIf);sec('摘录里没有的部分',k.unknowns);
    for(const id of k.evidenceIds){const e=evById.get(id);if(e)out.push(`  - [${e.title||e.url}](${e.url})${S}“${e.excerpt??''}”`);}
   }
  }
  out.push('');
 }

 out.push(`## ${L.t('比较矩阵')}`);
 out.push(L.t('排序分只用来在同一档里排先后：按设定的权重把费用、时间、可逆性和证据充分程度折算后加权平均。它不是成功概率。硬约束未通过的路线永远排在最后，不会进入推荐。'),'');
 out.push(`| ${[L.t('路线名称'),L.t('硬约束'),L.t('费用'),L.t('所需时间'),L.t('每周投入'),L.t('可逆性'),L.t('准入条件'),L.t('证据覆盖'),L.t('排序分')].join(' | ')} |`);
 out.push('|'+' --- |'.repeat(9));
 for(const x of cands.filter((c:any)=>!c.mergedInto))out.push(`| ${esc(cx(x.title))}${x.recommended?' ★':''} | ${esc(L.t(TIER[x.tier]??x.tier))} | ${esc(cost(x))} | ${esc(months(x))} | ${esc(hours(x))} | ${esc(L.t(REVERSIBILITY[x.needs.reversibility]))} | ${esc((x.entryConditions??[]).concat(x.needs.requires??[]).map(cx).join('；')||L.t('未写明'))} | ${Math.round((x.evidenceCoverage??0)*100)}% | ${x.score} |`);
 out.push('',L.t('★ = 推荐比较的路线'),'');

 out.push(`## ${L.t('关键不确定性')}`);
 const unk:string[]=pkg?.unknowns??[...new Set(cands.flatMap((c:any)=>c.unknowns??[]))].slice(0,20);
 if(unk.length)for(const u of unk)out.push(`- ${L.x(u)}`);else out.push(L.t('没有记录。'));
 out.push('');

 out.push(`## ${L.t('首个验证动作')}`);
 const first=cands.find((c:any)=>c.recommended);
 if(first){const v=first.firstValidation;out.push(`**${cx(first.title)}**`,'',`- ${L.t('动作')}${S}${cx(v.action)}`,`- ${L.t('为什么现在做')}${S}${cx(v.why)}`,`- ${L.t('交出什么')}${S}${cx(v.artifact)}`,`- ${L.t('完成标准')}${S}${cx(v.doneWhen)}`,`- ${L.t('什么时候停下')}${S}${cx(v.exitWhen)}`,`- ${L.t('花费')}${S}${cx(v.cost)}`);if(v.vague)out.push(`- ${L.t('注意：这个验证动作写得太笼统，请先改具体。')}`);}
 else if(pkg?.gatherActions?.length){out.push(L.t('没有找到可行的路线。最值得先做的补证动作：'));for(const a of pkg.gatherActions)out.push(`- ${L.x(a.text)}`);}
 else out.push(L.t('还没有可以推荐的验证动作。'));
 out.push('');

 out.push(`## ${L.t('候选路线')}`);
 for(const x of cands){
  out.push(`### ${cx(x.title)}${x.recommended?` ★`:''}${x.dropped?` — ${L.t('已淘汰')}`:''}`);
  if(x.dropped)out.push(`> ${L.t('淘汰原因')}${S}${L.x(x.dropped.reason)}`);
  out.push(cx(x.summary),'',`- ${L.t('策略维度')}${S}${cx(x.dimension)}`,`- ${L.t('为什么适合')}${S}${cx(x.whyFits)}`,`- ${L.t('硬约束')}${S}${L.t(TIER[x.constraint]??x.constraint)}`);
  for(const ch of x.checks??[])out.push(`  - ${L.x(ch.basis)}`);
  const sec=(title:string,xs:string[]|undefined)=>{if(xs?.length){out.push(`- ${L.t(title)}`);for(const s of xs)out.push(`  - ${cx(s)}`);}};
  out.push(`- ${L.t('费用')}${S}${cost(x)} · ${L.t('所需时间')}${S}${months(x)} · ${L.t('每周投入')}${S}${hours(x)} · ${L.t('可逆性')}${S}${L.t(REVERSIBILITY[x.needs.reversibility])}`);
  sec('前提',x.premises);sec('准入条件',[...(x.entryConditions??[]),...(x.needs.requires??[])]);sec('依赖顺序',x.dependencies);sec('主要风险',x.risks);sec('反例',x.counterexamples);sec('未知点',x.unknowns);sec('失败或退出条件',x.failureConditions);
  const v=x.firstValidation;out.push(`- ${L.t('最小验证动作')}${S}${cx(v.action)}${P(L.t('完成标准')+S+cx(v.doneWhen))}`);
  out.push(`- ${L.t('备选方案')}${S}${cx(x.fallback)}`);
  out.push(`- ${L.t('证据覆盖')}${S}${Math.round((x.evidenceCoverage??0)*100)}%`);
  const srcs=(x.evidenceIds??[]).map((id:string)=>evById.get(id)).filter(Boolean);
  if(srcs.length){out.push(`- ${L.t('来源')}`);for(const e of srcs)out.push(`  - [${e.title||e.url}](${e.url}) — ${L.t(STANCE[e.stance])}${e.checkedAgainstOriginal?'':` ${L.t('（摘录没有在原文中核对到）')}`}`);}
  if(x.counterEvidenceIds?.length){out.push(`- ${L.t('反证')}`);for(const id of x.counterEvidenceIds){const e=evById.get(id);if(e)out.push(`  - [${e.title||e.url}](${e.url})：“${e.excerpt??''}”`);}}
  out.push('');
 }
 if(!cands.length)out.push(L.t('没有写成候选路线的分支。'),'');

 out.push(`## ${L.t('来源清单')}`);
 if(!ev.length)out.push(r.searchStatus==='not_connected'?L.t('检索没有连接：来源没有核对，证据覆盖为 0。'):L.t('没有来源记录。'));
 for(const e of ev){
  const access=e.access==='ok'?L.t('已打开'):e.access==='failed'?L.t('打不开：{why}',{why:L.x(e.accessDetail??'')}):L.t('没有打开');
  out.push(`- [${e.title||e.url}](${e.url}) — ${access}${e.fetchedAt?` · ${L.t('抓取于 {at}',{at:L.date(e.fetchedAt)})}`:''}${e.publishedAt?` · ${L.t('页面日期 {d}',{d:e.publishedAt})}`:''}${e.stale?` · ${L.t('已过时')}`:''}`);
  if(e.excerpt)out.push(`  - ${e.checkedAgainstOriginal?L.t('原文摘录（已在原文中核对）'):L.t('摘录（没有在原文中核对到，不作为依据）')}${S}“${e.excerpt}” — ${L.t(STANCE[e.stance])}${e.link?` [${L.t('原文')}](${e.link})`:''}`);
  if(e.reprintOf)out.push(`  - ${L.t('转载')}${S}${e.reprintOf}`);
  for(const x of (Array.isArray(e.exclusion)?e.exclusion:e.exclusion?[e.exclusion]:[]))out.push(`  - ${L.t('不计入')}${S}${L.x(x)}`);
 }
 out.push('');

 out.push(`## ${L.t('附录：淘汰、合并和重复的路线')}`);
 const dropped=cands.filter((c:any)=>c.dropped);
 if(dropped.length){out.push(`### ${L.t('复核后淘汰或合并')}`);for(const x of dropped)out.push(`- ${cx(x.title)}${S}${L.x(x.dropped.reason)}${x.mergedInto&&byId.get(x.mergedInto)?` → ${cx(byId.get(x.mergedInto).title)}`:''}`);}
 if(rep.screenedOut?.length){out.push(`### ${L.t('筛选时排除')}`);for(const b of rep.screenedOut)out.push(`- ${cx(b.title)}${S}${L.x(b.reason??'')}`);if(rep.screenedOutMore)out.push(L.t('另有 {n} 条没有列出，可在页面上分页查看。',{n:rep.screenedOutMore}));}
 out.push('',L.t('重复分支：{n} 条（与前面的分支机制、资源、取舍和前提实质相同，单独计数，不算作不同路线）。',{n:r.counts.duplicates}),'');

 out.push(`## ${L.t('运行记录')}`);
 const c=r.counts;
 out.push(`- ${L.t('计划视角 {a} · 已生成 {b} · 重复 {d} · 已筛选 {e} · 排除 {f} · 有效候选 {g}',{a:c.requested,b:c.generated,d:c.duplicates,e:c.evaluated,f:c.rejected,g:c.completed})}`);
 out.push(`- ${L.t('模型调用 {n} 次 · 检索 {s} 次',{n:c.calls,s:c.searches})}`);
 if(rep.spend)out.push(`- ${L.t('已结算 {spent}，仍占用 {held}（结果未知的调用按预留金额保留）',{spent:rep.spendText.spent,held:rep.spendText.held})}`);
 out.push('',`_${L.t('本文件只整理和比较，不替你投递、交易或联系任何人。')}_`);
 return out.join('\n')+'\n';
}
export const STATE_TEXT:Record<string,string>={draft:'草稿',needs_critical_input:'需要补充关键信息',ready:'待启动',queued:'排队中',researching:'查证中',generating_candidates:'构造候选',checking_constraints:'核对约束',comparing:'比较方案',completed:'已完成',completed_with_gaps:'带缺口完成',failed:'失败',cancelled:'已取消'};
