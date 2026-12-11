'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowUp,BookOpen,Check,Compass,Download,FileText,NotebookPen,Plus,RefreshCw,Send,Settings2,X} from 'lucide-react';
import {t,currentLang} from '../poju/poju-i18n';
import {u,useU,newKey,localDraftScope,type UError} from '../unified/u-api';
import {useShelfWrite} from '../unified/u-shelf-write';
import {StudentChat} from '../unified/u-student-chat';
import {TaskMaterials} from '../unified/u-task-materials';
import {TaskMethods} from '../unified/u-task-methods';
import {ErrorBox,Loading,When} from '../unified/u-kit';
import {SettingsPage} from '../unified/u-shell';
import {registerNavigationGuard,canNavigateWithinWorkspace} from '../unified/u-navigation-guard';
import {GROWTH_ROLES,ROLE_LABELS,methodMarkdown,type GrowthRole,type GrowthProject,type GrowthMethod} from '../../lib/growth/domain';
import {shouldSubmitComposer} from '../../lib/unified/composer-shortcut';
import './student-workspace.css';
import './task-room.css';
import './growth-workspace.css';

type Project=GrowthProject&{id:string;version:number;updatedAt:string};
type Data={project:Project;methods:any[];actions:any[];reviews:any[];handoffs:any[];partial:boolean};
const ROLE_COPY={
 breakthrough:{heading:'说说你遇到的困难，一起找破局方案。',detail:'分析当前困境，比较可行选择，找到你可以先试的一步。',placeholder:'最近有什么事，让你有点卡住？',examples:['几个方向都想走，怎么选更适合我？','一直很努力，却看不到进展','想换一条路，但担心风险太大'],icon:Compass},
 practice:{heading:'把计划变成每天做得到的行动。',detail:'根据你的目标、时间和 Skill 安排学习与练习，再根据实际结果调整。',placeholder:'你想学会什么，或把哪件事往前推进？',examples:['每天只有20分钟，想练好表达','我有一个计划，帮我开始第一步','试过了没效果，想换个做法'],icon:BookOpen},
 review:{heading:'复盘经历，做成适合自己的 Skill。',detail:'导入资料、分享经历或实践结果，通过反复对话，制作和修改自己的 Skill。',placeholder:'这次经历，让你发现了什么？',examples:['帮我复盘一次不太顺利的尝试','帮我把经验做成自己的 Skill','有一份资料，想结合自己的情况来用'],icon:NotebookPen},
};
const BUILTIN_SKILL_LABELS:Record<string,string>={
 "poju-design-breakthrough-moves": "找出能改变局面的新办法",
 "poju-neutral-interview": "听清事情经过，避免误解",
 "poju-question-next": "只追问影响决定的关键问题",
 "poju-clarify-values": "弄清你想要什么、不能失去什么",
 "poju-map-life-timeline": "梳理人生经历和关键转折",
 "poju-reconcile-accounts": "核对不同说法和记录",
 "poju-motivation-dialogue": "想改变又犹豫时，找到原因",
 "poju-find-exceptions": "找回以前奏效的做法和资源",
 "poju-map-stakeholders": "弄清谁能帮助、谁能作决定",
 "poju-separate-control": "分清能改变的事和暂时改变不了的事",
 "poju-map-causal-loops": "找出让问题反复出现的原因",
 "poju-expand-options": "找到现有选择之外的新路",
 "poju-compare-options": "按你的实际条件比较选择",
 "poju-scenario-planning": "考虑不同未来，提前准备",
 "poju-premortem": "提前想清可能怎样失败",
 "poju-design-small-experiment": "先做一次成本可控的小尝试",
 "poju-negotiate-interests": "谈清双方需要，准备备选方案",
 "poju-rehearse-conversation": "练习一次难开口的沟通",
 "poju-map-issue-evidence": "梳理争议和证据",
 "poju-transfer-case-mechanisms": "参考别人的经历，检查是否适合你",
 "poju-check-evidence-coverage": "检查查到的信息是否回答了问题",
 "poju-ingest-decision-materials": "把资料整理成决策时能用的内容",
 "poju-ground-retrieval": "根据你的情况查资料、找依据",
 "poju-maintain-case-memory": "记住重要信息，允许随时更正",
 "poju-roles-council": "从不同专业角度检查问题",
 "poju-calibrate-forecasts": "说明预测的依据和不确定的地方",
 "poju-plan-career-transition": "规划转行或人生方向调整",
 "poju-manage-runway": "算清还能投入多少时间和钱",
 "poju-deliver-next-step": "把建议变成下一步行动",
 "poju-hypothesis-discrimination": "比较不同解释，判断哪种更可信",
 "poju-diagnose-bottleneck": "找到最影响进展的问题",
 "poju-review-outcomes": "用实际结果调整计划",
 "poju-discover-evidence": "先找证据，再判断问题",
 "poju-situation-intake": "了解你的处境和真实需要",
 "poju-coordinate-avatars": "安排不同 Agent 分工合作",
 "poju-case-reconstruction": "梳理事情经过和证据",
 "poju-verify-evidence": "核实资料和案例是否可靠",
 "poju-design-avatars": "按需要安排 Agent 的分工",
 "poju-organize-avatar-context": "为不同 Agent 整理所需资料",
 "poju-frame-uncertain-decisions": "方向不明确时，比较可行路线",
 "poju-decision-review": "检查破局方案是否适合你",
 "poju-audit-binding-constraint": "确认真正卡住你的条件",
 "poju-reframe-problem": "换个角度重新看问题",
 "poju-audit-assumptions": "检查方案依赖的条件是否成立",
 "poju-resolve-contradictions": "把互相冲突的要求拆开解决",
 "poju-compose-resources": "用已有资源组合新的做法",
 "poju-backcast-path": "从目标倒推现在该做什么",
 "poju-stage-commitments": "分阶段投入，给自己留退路",
 "poju-use-reference-classes": "参考相似案例，调整预期",
 "poju-value-information": "判断还需要查什么、是否值得",
 "poju-stress-test-paths": "看看方案在不同情况下能否走通",
 "poju-check-decision-bias": "检查有没有忽略重要事实",
 "poju-set-action-triggers": "明确什么时候、在什么情况下行动",
 "poju-design-negotiation-packages": "准备多个可以协商的方案",
 "poju-build-support-network": "找到能帮你往前走的人和资源",
 "poju-repair-coordination": "明确分工，减少沟通误解",
 "poju-reset-unattainable-goals": "调整走不下去的目标，保留已有成果",
 "poju-attribute-outcome-changes": "弄清结果变化有哪些可能原因"
};
const route=(role:GrowthRole,id?:string)=>'#/growth/'+role+(id?'/'+id:'');
const download=(name:string,text:string,type='text/plain')=>{const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
function readText(key:string){try{const v=JSON.parse(localStorage.getItem(key)||'null');return typeof v?.text==='string'?v.text:'';}catch{return '';}}

export function GrowthWorkspace({hash,go}:{hash:string;go:(hash:string)=>void}){
 const parsed=/^#\/growth\/(breakthrough|practice|review)(?:\/([\w-]{1,100}))?$/.exec(hash);
 const role=(parsed?.[1]??'breakthrough') as GrowthRole,requested=parsed?.[2];
 const index=useU<{projects:Project[]}>('/growth/projects');
 const selectionKey=localDraftScope('growth','selected');
 const [selection,setSelection]=useState(()=>{try{return localStorage.getItem(selectionKey)||'';}catch{return '';}});
 const selected=requested==='new'?'':requested??(index.data?.projects.some(p=>p.id===selection)?selection:'');
 const project=index.data?.projects.find(p=>p.id===selected);
 const [query,setQuery]=useState('');
 useEffect(()=>{if(selected){setSelection(selected);try{localStorage.setItem(selectionKey,selected);}catch{}}},[selected,selectionKey]);
 useEffect(()=>{const reload=()=>void index.reload();window.addEventListener('focus',reload);return()=>window.removeEventListener('focus',reload);},[index.reload]);
 const choose=(value:string)=>{if(canNavigateWithinWorkspace())go(route(role,value||'new'));};
 const projects=index.data?.projects??[];
 return <div className="gr-workspace">
  <div className="gr-project-bar"><label><span className="sa-sr">{t('当前项目')}</span><select value={selected} onChange={e=>choose(e.target.value)}><option value="">{t('开始新对话')}</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}{p.state!=='active'?' · '+t(p.state==='paused'?'已暂停':'已完成'):''}</option>)}</select></label><button type="button" className="gr-icon-button" onClick={()=>choose('')} aria-label={t('新建项目')} title={t('新建项目')}><Plus size={20}/></button><details className="gr-projects-menu"><summary>{t('查看历史项目')}</summary><div className="gr-projects-list"><input aria-label={t('搜索项目')} placeholder={t('搜索项目')} value={query} onChange={e=>setQuery(e.target.value)}/>{projects.filter(p=>p.title.toLowerCase().includes(query.toLowerCase())).map(p=><button type="button" key={p.id} onClick={()=>choose(p.id)}>{p.title}<small><When at={p.updatedAt}/></small></button>)}{!projects.length?<p>{t('聊过的事情会保存在这里。')}</p>:null}</div></details></div>
  <ErrorBox error={index.error} onRetry={index.reload}/>
  {!index.data&&!index.error?<Loading/>:requested&&requested!=='new'&&!project&&index.data?<div className="gr-empty"><h1>{t('找不到这个项目')}</h1><a href={route(role,'new')}>{t('开始新对话')}</a></div>:project?<GrowthRoom key={project.id} id={project.id} role={role} go={go} onChanged={index.reload}/>:<GrowthWelcome key={role} role={role} go={go} onCreated={index.reload}/>}
 </div>;
}

function GrowthWelcome({role,go,onCreated}:{role:GrowthRole;go:(s:string)=>void;onCreated:()=>Promise<void>}){
 const copy=ROLE_COPY[role],Icon=copy.icon,scope=localDraftScope('growth-welcome',role);
 const [text,setText]=useState(()=>readText(scope)),[saved,setSaved]=useState(true),[starting,setStarting]=useState(false);
 const write=useShelfWrite('growth-create-'+role),input=useRef<HTMLTextAreaElement>(null);
 const locked=starting||write.busy||write.uncertain;
 const dirty=useRef(false);dirty.current=!saved&&!!text;
 useEffect(()=>registerNavigationGuard(()=>!dirty.current||confirm(t('有没保存的修改。确定离开吗？'))),[]);
 function change(value:string){setText(value);try{localStorage.setItem(scope,JSON.stringify({text:value,at:Date.now()}));setSaved(true);}catch{setSaved(false);}}
 async function start(e?:FormEvent){e?.preventDefault();if(starting||write.busy||!write.uncertain&&!text.trim())return;setStarting(true);
  const original=write.uncertain?JSON.parse(write.pendingRequest?.localSnapshot?.body||'{}').text||text:text;
  try{const r=await write.run(write.uncertain?undefined:{method:'POST',path:'/growth/projects',body:{title:original.trim().replace(/\s+/g,' ').slice(0,80),goal:''},localSnapshot:{key:scope,body:JSON.stringify({text:original})}});if(!r)return;
   const thread=r.project.threads[role],key=newKey(),chat=localDraftScope('student-chat',thread),body={text:original.trim(),profileVersion:0};
   // Persist the exact request BEFORE dispatch. StudentChat can recover an uncertain result by its original key.
   try{localStorage.setItem(chat,JSON.stringify({text:original,at:Date.now()}));localStorage.setItem(chat+':pending',JSON.stringify({key,at:Date.now(),body}));}
   catch{await onCreated();go(route(role,r.project.id));return;}
   try{await u('POST','/workspace/conversations/'+thread,body,{idem:key});localStorage.removeItem(chat+':pending');localStorage.removeItem(chat);localStorage.removeItem(scope);}
   catch(e){const error=e as UError;if(error.detail?.notSent===true||error.status>0&&error.status<500&&!['UNKNOWN','NETWORK','IDEMPOTENCY_CONFLICT'].includes(error.code))localStorage.removeItem(chat+':pending');}
   await onCreated();go(route(role,r.project.id));
  }finally{setStarting(false);}
 }
 return <section className={'gr-welcome gr-'+role} aria-labelledby="growth-welcome-title"><div className="gr-role-mark"><Icon size={26}/></div><p className="gr-agent-label">{t(ROLE_LABELS[role])}</p><h1 id="growth-welcome-title">{t(copy.heading)}</h1><p className="gr-intro">{t(copy.detail)}</p>
  <form onSubmit={start} className="gr-first-composer"><textarea ref={input} aria-label={t(copy.placeholder)} placeholder={t(copy.placeholder)} maxLength={4000} rows={3} value={text} disabled={locked} onChange={e=>change(e.target.value)} onKeyDown={e=>{if(shouldSubmitComposer(e)){e.preventDefault();void start();}}}/><div><span>{t('不必想清楚，也可以直接开始聊。')}</span><button type="submit" aria-label={t(write.uncertain?'确认上次创建结果':'开始对话')} disabled={starting||write.busy||!write.uncertain&&!text.trim()}>{locked&&!write.uncertain?<RefreshCw size={20} className="gr-spin"/>:<ArrowUp size={21}/>}</button></div></form>
  {!saved?<p role="alert">{t('此浏览器未能保存草稿，请暂时不要离开页面。')}</p>:null}<ErrorBox error={write.error}/>{write.uncertain?<button type="button" className="pj-btn" onClick={()=>void start()}>{t('确认上次创建结果')}</button>:null}
  <div className="gr-examples">{copy.examples.map(example=><button type="button" key={example} disabled={locked} onClick={()=>{change(t(example));input.current?.focus();}}>{t(example)}</button>)}</div>
  <div className="gr-loop-explainer"><span>{t('破局，找到方向')}</span><i/><span>{t('实践，获得反馈')}</span><i/><span>{t('复盘，制作自己的 Skill')}</span></div><p className="gr-private-note">{t('三个 Agent 分别帮你找方案、去实践、做复盘。可以围绕同一个项目持续对话。')}</p>
 </section>;
}

function GrowthRoom({id,role,go,onChanged}:{id:string;role:GrowthRole;go:(s:string)=>void;onChanged:()=>Promise<void>}){
 const data=useU<Data>('/growth/projects/'+id),health=useU<any>('/health'),[panel,setPanel]=useState<'notebook'|'budget'|null>(null),[notebookTab,setNotebookTab]=useState('context'),[methodSeed,setMethodSeed]=useState<{title:string;body:string}|null>(null),[revision,setRevision]=useState(0);
 async function reload(){await data.reload();await onChanged();setRevision(v=>v+1);}
 useEffect(()=>{setPanel(null);setMethodSeed(null);},[role]);
 const p=data.data?.project,thread=p?.threads[role];
 function openPanel(next:'notebook'|'budget',tab='context'){if(canNavigateWithinWorkspace()){setNotebookTab(tab);setPanel(next);}}
 if(!p||!thread)return <div className="gr-empty"><ErrorBox error={data.error} onRetry={data.reload}/>{!data.error?<Loading/>:null}</div>;
 return <section className={'gr-room gr-'+role}>
  <div className="gr-room-heading"><div><p>{t(ROLE_LABELS[role])}</p><h1>{p.title}</h1></div><button type="button" className="pj-btn" onClick={()=>openPanel('notebook')}><NotebookPen size={18}/>{t('项目详情')}</button></div>
  <nav className="gr-role-tabs" aria-label={t('切换 Agent')}>{GROWTH_ROLES.map(r=>{const Icon=ROLE_COPY[r].icon;return <a key={r} href={route(r,id)} aria-current={r===role?'page':undefined}><Icon size={18}/><span className="gr-role-full">{t(ROLE_LABELS[r])}</span></a>;})}</nav>
  {p.state!=='active'?<div className="gr-pause" role="status"><span>{t(p.state==='paused'?'项目已暂停，对话记录和 Skill 都会保留。可以在项目详情中恢复。':'这个项目已完成。你可以保留成果，或重新开启。')}</span><button type="button" className="pj-btn" onClick={()=>openPanel('notebook')}>{t('调整项目状态')}</button></div>:null}
  {p.goal?<button type="button" className="gr-goal-strip" onClick={()=>openPanel('notebook')}><Compass size={16}/><span>{p.goal}</span><Settings2 size={15}/></button>:null}
  {data.data?.handoffs.find(n=>n.to===role)?<button type="button" className="gr-handoff-strip" onClick={()=>openPanel('notebook','handoffs')}><Send size={16}/><span><b>{t('另一个 Agent 的共享内容')}</b> {data.data.handoffs.find(n=>n.to===role)!.note.slice(0,180)}</span></button>:null}
  <ErrorBox error={data.error} onRetry={data.reload}/>
  <div hidden={!!panel} className="gr-chat"><StudentChat key={thread} thread={thread} title={t(ROLE_LABELS[role])} headingLevel={2} profileVersion={0} personalProject compactLabels health={health.data?.model} healthFailed={!!health.error} onRefreshHealth={health.reload} onBudget={()=>openPanel('budget')} onContext={()=>openPanel('notebook')} contextRevision={revision+p.version}
   onMakeMethod={artifact=>{setMethodSeed(artifact);openPanel('notebook','methods');}}
   renderMaterials={props=><TaskMaterials thread={thread} subject={null} {...props} onChanged={()=>{props.onChanged();setRevision(v=>v+1);}}/>}
   renderMethods={props=><TaskMethods thread={thread} contextRevision={revision} {...props}/>}/>
  </div>
  {panel?<section className="gr-notebook"><header><button type="button" className="pj-btn quiet" onClick={()=>{if(canNavigateWithinWorkspace())setPanel(null);}}><X size={17}/>{t('回到对话')}</button><h2>{t(panel==='budget'?'用量与预算':'项目详情')}</h2></header>{panel==='budget'?<SettingsPage tab="usage" serviceThread={thread} go={go} tabs={['usage']}/>:<GrowthNotebook data={data.data!} role={role} tab={notebookTab} setTab={setNotebookTab} seed={methodSeed} clearSeed={()=>setMethodSeed(null)} onChanged={reload} go={go}/>}</section>:null}
  {!panel?<div className="gr-room-footer"><button type="button" onClick={()=>openPanel('notebook','actions')}>{t('记录行动与结果')}</button><button type="button" onClick={()=>openPanel('notebook','handoffs')}>{t('共享给另一个 Agent')}</button></div>:null}
 </section>;
}

function GrowthNotebook({data,role,tab,setTab,seed,clearSeed,onChanged,go}:{data:Data;role:GrowthRole;tab:string;setTab:(s:string)=>void;seed:{title:string;body:string}|null;clearSeed:()=>void;onChanged:()=>Promise<void>;go:(s:string)=>void}){
 return <><nav className="gr-notebook-tabs">{[['context','目标与个人情况'],['actions','行动与复盘'],['methods','我的 Skill'],['handoffs','Agent 共享记录']].map(([key,label])=><button type="button" key={key} aria-pressed={tab===key} onClick={()=>{if(canNavigateWithinWorkspace())setTab(key);}}>{t(label)}</button>)}</nav>
 {tab==='context'?<ContextEditor key={data.project.version} project={data.project} onChanged={onChanged}/>:tab==='actions'?<ActionNotebook data={data} onChanged={onChanged}/>:tab==='methods'?<MethodNotebook data={data} seed={seed} clearSeed={clearSeed} onChanged={onChanged}/>:<HandoffNotebook data={data} role={role} onChanged={onChanged} go={go}/>}</>;
}

function useDirtyGuard(dirty:boolean){const ref=useRef(dirty);ref.current=dirty;useEffect(()=>{const unregister=registerNavigationGuard(()=>!ref.current||confirm(t('有没保存的修改。确定离开吗？')));const before=(e:BeforeUnloadEvent)=>{if(ref.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',before);return()=>{unregister();window.removeEventListener('beforeunload',before);};},[]);}
function ContextEditor({project:p,onChanged}:{project:Project;onChanged:()=>Promise<void>}){
 const original={title:p.title,goal:p.goal,summary:p.summary,allowAI:p.allowAI,weeklyMinutes:p.weeklyMinutes,state:p.state};
 const [draft,setDraft]=useState(original),write=useShelfWrite('growth-context-'+p.id),[notice,setNotice]=useState(''),[exportError,setExportError]=useState<UError|null>(null);
 const dirty=JSON.stringify(draft)!==JSON.stringify(original);useDirtyGuard(dirty);
 const save=async(e:FormEvent)=>{e.preventDefault();const r=await write.run({method:'POST',path:'/growth/projects/'+p.id,body:{version:p.version,draft}});if(r){setNotice(t('已保存。Agent 会按你的共享设置使用这些内容。'));await onChanged();}};
 const field=(key:'title'|'goal'|'summary',label:string,rows:number,max:number)=><label>{t(label)}<textarea rows={rows} maxLength={max} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>;
 return <form className="gr-editor" onSubmit={save}><p>{t('在这里填写项目目标和个人情况，供三个 Agent 参考。其他对话内容不会自动共享。')}</p>{field('title','项目名称',1,160)}{field('goal','我想达到的目标',2,1200)}{field('summary','我的情况、限制和已做的决定',5,4000)}<div className="gr-form-row"><label>{t('每周可用时间（分钟）')}<input type="number" min={0} max={10080} value={draft.weeklyMinutes??''} placeholder={t('尚未确定')} onChange={e=>setDraft({...draft,weeklyMinutes:e.target.value===''?null:Number(e.target.value)})}/></label><label>{t('项目状态')}<select value={draft.state} onChange={e=>setDraft({...draft,state:e.target.value as Project['state']})}><option value="active">{t('进行中')}</option><option value="paused">{t('已暂停')}</option><option value="completed">{t('已完成')}</option></select></label></div><label className="gr-check"><input type="checkbox" checked={draft.allowAI} onChange={e=>setDraft({...draft,allowAI:e.target.checked})}/>{t('允许三个 Agent 使用本项目的目标、个人情况、已启用的 Skill 和实践记录')}</label><div className="gr-actions"><button type="submit" className="pj-btn primary" disabled={write.busy||!dirty&&!write.uncertain}>{t(write.uncertain?'确认上次保存结果':'保存修改')}</button><button type="button" className="pj-btn" onClick={async()=>{try{const json=await u('GET','/growth/projects/'+p.id+'/export');download('PojuAI-'+p.id+'.json',JSON.stringify(json,null,2),'application/json');}catch(e){setExportError(e as UError);}}}><Download size={16}/>{t('下载项目记录')}</button></div><ErrorBox error={write.error}/><ErrorBox error={exportError}/>{notice?<p role="status">{notice}</p>:null}</form>;
}

function ActionNotebook({data,onChanged}:{data:Data;onChanged:()=>Promise<void>}){
 const [title,setTitle]=useState(''),[expected,setExpected]=useState(''),[minutes,setMinutes]=useState(15),[selected,setSelected]=useState<string|null>(null),write=useShelfWrite('growth-action-'+data.project.id);
 useDirtyGuard(!!title||!!expected);
 async function add(e:FormEvent){e.preventDefault();const r=await write.run({method:'POST',path:'/growth/projects/'+data.project.id+'/actions',body:{title,expected,minutes}});if(r){setTitle('');setExpected('');await onChanged();}}
 return <div><form className="gr-editor" onSubmit={add}><h3>{t('添加下一步行动')}</h3><label>{t('行动内容')}<input maxLength={300} required value={title} onChange={e=>setTitle(e.target.value)}/></label><div className="gr-form-row"><label>{t('预计用时（分钟）')}<input type="number" min={0} max={1440} value={minutes} onChange={e=>setMinutes(Number(e.target.value))}/></label><label>{t('期待的结果')}<input maxLength={1200} value={expected} onChange={e=>setExpected(e.target.value)}/></label></div><button type="submit" className="pj-btn primary" disabled={write.busy||!title.trim()&&!write.uncertain}>{t(write.uncertain?'确认上次保存结果':'保存行动')}</button><ErrorBox error={write.error}/></form>
  <div className="gr-saved-list">{data.actions.map(action=><article key={action.id}><div><h3>{action.title}</h3><p>{t(action.state==='done'?'已完成':action.state==='paused'?'已暂停':action.state==='cancelled'?'已结束':'进行中')} · {t('{n} 分钟',{n:action.minutes})}</p>{action.expected?<p>{action.expected}</p>:null}</div><button type="button" className="pj-btn" onClick={()=>{if(canNavigateWithinWorkspace())setSelected(selected===action.id?null:action.id);}}>{t('记录结果')}</button>{selected===action.id?<ReviewEditor key={action.version} projectId={data.project.id} action={action} onChanged={async()=>{setSelected(null);await onChanged();}}/>:null}{data.reviews.filter(r=>r.actionId===action.id).slice(0,3).map(r=><blockquote key={r.id}><p>{r.observation}</p>{r.change?<p>{t('下次调整')}：{r.change}</p>:null}<small><When at={r.createdAt}/> · {t('本人记录')}</small></blockquote>)}</article>)}{!data.actions.length?<p className="gr-empty-note">{t('先选一个值得验证的小行动。完成后，记录实际发生了什么。')}</p>:null}</div></div>;
}
function ReviewEditor({projectId,action,onChanged}:{projectId:string;action:any;onChanged:()=>Promise<void>}){
 const [observation,setObservation]=useState(''),[change,setChange]=useState(''),[outcome,setOutcome]=useState('tried'),[state,setState]=useState(action.state),write=useShelfWrite('growth-review-'+action.id);
 useDirtyGuard(!!observation||!!change);
 return <form className="gr-editor gr-inset" onSubmit={async e=>{e.preventDefault();const r=await write.run({method:'POST',path:'/growth/projects/'+projectId+'/actions/'+action.id+'/review',body:{version:action.version,observation,change,outcome,state}});if(r)await onChanged();}}><label>{t('实际发生了什么')}<textarea required maxLength={3000} rows={3} value={observation} onChange={e=>setObservation(e.target.value)}/></label><div className="gr-form-row"><label>{t('这次尝试的感受')}<select value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="tried">{t('试过了，还需观察')}</option><option value="helped">{t('对我有帮助')}</option><option value="did_not_help">{t('没有达到预期')}</option><option value="blocked">{t('遇到阻碍')}</option></select></label><label>{t('接下来怎么处理')}<select value={state} onChange={e=>setState(e.target.value)}><option value="active">{t('继续尝试')}</option><option value="done">{t('标记为已完成')}</option><option value="paused">{t('先暂停')}</option><option value="cancelled">{t('不再继续')}</option></select></label></div><label>{t('下次调整')}<textarea maxLength={1500} rows={2} value={change} onChange={e=>setChange(e.target.value)}/></label><button type="submit" className="pj-btn primary" disabled={write.busy||!observation.trim()&&!write.uncertain}>{t(write.uncertain?'确认上次保存结果':'保存实践反馈')}</button><ErrorBox error={write.error}/></form>;
}

const emptyMethod=()=>({title:'',whenToUse:'',steps:'',check:'',limits:''});
function MethodNotebook({data,seed,clearSeed,onChanged}:{data:Data;seed:{title:string;body:string}|null;clearSeed:()=>void;onChanged:()=>Promise<void>}){
 const [editing,setEditing]=useState<any>(null),[draft,setDraft]=useState(()=>seed?{...emptyMethod(),title:seed.title,steps:seed.body}:emptyMethod()),[open,setOpen]=useState(!!seed),[history,setHistory]=useState<any[]|null>(null),[error,setError]=useState<UError|null>(null);
 const write=useShelfWrite('growth-method-'+data.project.id),adopt=useShelfWrite('growth-adopt-'+data.project.id);
 const original=editing?{title:editing.title,whenToUse:editing.whenToUse,steps:editing.steps,check:editing.check,limits:editing.limits}:emptyMethod();
 const dirty=open&&JSON.stringify(draft)!==JSON.stringify(original);useDirtyGuard(dirty);
 useEffect(()=>{if(seed){setEditing(null);setDraft({...emptyMethod(),title:seed.title,steps:seed.body});setOpen(true);}},[seed]);
 async function save(e:FormEvent){e.preventDefault();const r=await write.run({method:'POST',path:'/growth/projects/'+data.project.id+'/methods',body:{...(editing?{id:editing.id}:{}),version:editing?.version??0,draft}});if(r){setOpen(false);setEditing(null);setDraft(emptyMethod());clearSeed();await onChanged();}}
 const useMethod=async(method:any)=>{const r=await adopt.run({method:'POST',path:'/growth/projects/'+data.project.id+'/adopt',body:{version:data.project.version,method:method?{id:method.id,version:method.version}:null}});if(r)await onChanged();};
 return <div className="gr-methods"><p>{t('和 Agent 一起制作 Skill，也可以直接填写。先保存为私人草稿，试用后再修改。')}</p><button type="button" className="pj-btn" onClick={()=>{if(canNavigateWithinWorkspace()){setOpen(true);setEditing(null);setDraft(emptyMethod());clearSeed();}}}><Plus size={17}/>{t('创建我的 Skill')}</button>{open?<form className="gr-editor" onSubmit={save}><h3>{t(editing?'编辑 Skill':'新建 Skill 草稿')}</h3>{([['title','Skill 名称',1,160],['whenToUse','适用场景',2,1000],['steps','Skill 的执行步骤',8,8000],['check','完成标准',3,1500],['limits','使用限制与调整方式',3,1500]] as const).map(([key,label,rows,max])=><label key={key}>{t(label)}<textarea rows={rows} maxLength={max} required={key==='title'||key==='steps'} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}<div className="gr-actions"><button type="submit" className="pj-btn primary" disabled={write.busy}>{t(write.uncertain?'确认上次保存结果':'保存私人 Skill')}</button><button type="button" className="pj-btn" onClick={()=>{if(canNavigateWithinWorkspace()){setOpen(false);clearSeed();}}}>{t('取消')}</button></div><ErrorBox error={write.error}/></form>:null}<ErrorBox error={adopt.error}/><ErrorBox error={error}/>
  <div className="gr-saved-list">{data.methods.map(m=>{const active=data.project.activeMethod?.id===m.id;return <article key={m.id}><div><h3>{m.title}</h3><p>{m.whenToUse||t('私人 Skill 草稿')} · v{m.version}</p><small>{t('实践记录 {n} 条',{n:data.reviews.filter(r=>r.method?.id===m.id).length})}{active?' · '+t('当前启用 v{n}',{n:data.project.activeMethod!.version}):''}</small></div><div className="gr-actions"><button type="button" className="pj-btn" disabled={adopt.busy||dirty} onClick={()=>void useMethod(m)}>{active&&data.project.activeMethod!.version===m.version?<Check size={16}/>:<BookOpen size={16}/>} {t('启用这个 Skill')}</button><button type="button" className="pj-btn quiet" onClick={()=>{if(canNavigateWithinWorkspace()){setEditing(m);setDraft({title:m.title,whenToUse:m.whenToUse,steps:m.steps,check:m.check,limits:m.limits});setOpen(true);setHistory(null);}}}>{t('编辑 Skill')}</button><button type="button" className="pj-btn quiet" onClick={()=>download('SKILL.md',methodMarkdown(m,currentLang()),'text/markdown')}><Download size={15}/>{t('下载 Skill（SKILL.md）')}</button><button type="button" className="pj-btn quiet" onClick={async()=>{try{const r=await u('GET','/growth/projects/'+data.project.id+'/methods/'+m.id+'/versions');setHistory(r.versions);}catch(e){setError(e as UError);}}}>{t('版本历史')}</button></div></article>;})}{!data.methods.length&&!open?<p className="gr-empty-note">{t('先和 Agent 讨论，再在生成的内容中点击“制作成 Skill 草稿”。也可以点击“创建我的 Skill”直接填写。')}</p>:null}</div>
  {data.project.activeMethod?<button type="button" className="pj-btn quiet" disabled={adopt.busy||dirty} onClick={()=>void useMethod(null)}>{t('停用当前 Skill')}</button>:null}
  {history?<section className="gr-history"><h3>{t('版本历史')}</h3>{history.map(v=><details key={v.id}><summary>{v.title} · v{v.revision} · <When at={v.createdAt}/></summary><pre>{methodMarkdown(v,currentLang())}</pre><button type="button" className="pj-btn" onClick={()=>download('SKILL-v'+v.revision+'.md',methodMarkdown(v,currentLang()),'text/markdown')}>{t('下载这个版本')}</button></details>)}</section>:null}
  <p className="gr-private-note">{t('Skill 默认仅自己可见。分享或售卖前，请先检查个人隐私、资料使用许可和适用范围。')}</p>
 </div>;
}

function HandoffNotebook({data,role,onChanged,go}:{data:Data;role:GrowthRole;onChanged:()=>Promise<void>;go:(s:string)=>void}){
 const [to,setTo]=useState<GrowthRole>(role==='breakthrough'?'practice':role==='practice'?'review':'breakthrough'),[note,setNote]=useState('');
 const write=useShelfWrite('growth-handoff-'+data.project.id),forget=useShelfWrite('growth-forget-'+data.project.id);useDirtyGuard(!!note);
 return <div><form className="gr-editor" onSubmit={async e=>{e.preventDefault();const r=await write.run({method:'POST',path:'/growth/projects/'+data.project.id+'/handoffs',body:{from:role,to,note}});if(r){setNote('');await onChanged();go(route(to,data.project.id));}}}><h3>{t('把进展分享给另一个 Agent')}</h3><p>{t('选择另一个 Agent，只共享你在下面填写的内容。打开后可以继续对话。')}</p><label>{t('选择接收内容的 Agent')}<select value={to} onChange={e=>setTo(e.target.value as GrowthRole)}>{GROWTH_ROLES.filter(r=>r!==role).map(r=><option value={r} key={r}>{t(ROLE_LABELS[r])}</option>)}</select></label><label>{t('想共享的进展和问题')}<textarea required rows={5} maxLength={4000} value={note} onChange={e=>setNote(e.target.value)}/></label><button type="submit" className="pj-btn primary" disabled={write.busy||!note.trim()&&!write.uncertain}><Send size={16}/>{t(write.uncertain?'确认上次保存结果':'共享并打开这个 Agent')}</button><ErrorBox error={write.error}/></form><ErrorBox error={forget.error}/><div className="gr-saved-list">{data.handoffs.map(n=><article key={n.id}><div><h3>{t(ROLE_LABELS[n.from as GrowthRole])} · {t(ROLE_LABELS[n.to as GrowthRole])}</h3><p className="gr-prewrap">{n.note}</p><small><When at={n.createdAt}/> · {t('我确认共享的内容')}</small></div><button type="button" className="pj-btn quiet" disabled={forget.busy} onClick={async()=>{const r=await forget.run({method:'POST',path:'/growth/projects/'+data.project.id+'/handoffs/'+n.id+'/forget',body:{version:n.version}});if(r)await onChanged();}}>{t('停止共享这条内容')}</button></article>)}</div></div>;
}


export function GrowthMethods(){
 const q=useU<{version:string;methods:{id:string;title:string;description:string;phase:string}[]}>('/growth/methods'),[query,setQuery]=useState('');
 const rows=q.data?.methods.filter(m=>(t(BUILTIN_SKILL_LABELS[m.id]??m.title)+' '+m.title+' '+m.description+' '+m.id).toLowerCase().includes(query.toLowerCase()))??[];
 return <section className="gr-workspace gr-method-library"><div className="gr-library-heading"><BookOpen size={28}/><h1>{t('Skill 库')}</h1><p>{t('Agent 会根据你的问题调用内置 Skill，无需逐个安装。自己制作的 Skill 可以在项目详情的“我的 Skill”中查看和启用。')}</p></div><input className="gr-library-search" aria-label={t('搜索 Skill')} placeholder={t('搜索 Skill')} value={query} onChange={e=>setQuery(e.target.value)}/><ErrorBox error={q.error} onRetry={q.reload}/>{q.loading&&!q.data?<Loading/>:null}<div className="gr-library-list">{rows.map(m=><details key={m.id}><summary>{t(BUILTIN_SKILL_LABELS[m.id]??m.title)}</summary><p>{m.description}</p></details>)}</div>{q.data&&!rows.length?<p>{t('没有找到匹配的 Skill。可以直接告诉 Agent 你想解决什么问题。')}</p>:null}<a className="pj-btn primary" href="#/growth/breakthrough/new">{t('从我的问题开始')}</a><p className="gr-private-note">{t('Skill 帮助 Agent 按具体步骤提供支持，是否适合你，还需要在实践中检验。')}</p><details className="gr-specialist"><summary>{t('升学与其他专业资料')}</summary><a href="#/library/methods">{t('查看专业 Skill 与资料')}</a></details></section>;
}
