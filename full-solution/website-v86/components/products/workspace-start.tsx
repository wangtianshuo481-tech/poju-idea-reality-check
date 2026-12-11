'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {BookOpen,ChevronDown,ChevronRight,FileText,Pin,Plus,Search,Slash,X} from 'lucide-react';
import {t,tx} from '../poju/poju-i18n';
import {useU,localDraftScope} from '../unified/u-api';
import {useShelfWrite} from '../unified/u-shelf-write';
import {registerNavigationGuard} from '../unified/u-navigation-guard';
import {DemoBanner,ErrorBox,Loading,When} from '../unified/u-kit';
import {TaskMaterialPicker} from '../unified/u-task-materials';
import {ServiceRecovery} from '../unified/u-service-recovery';
import {TASK_MATERIAL_LIMIT,taskMaterialUsageSchema,type TaskMaterialRef} from '../../lib/unified/task-materials';
import {shouldSubmitComposer} from '../../lib/unified/composer-shortcut';
import {taskMethodRef} from '../../lib/unified/task-methods';
import {WorkspaceStartMethods,type StartMethodSelection} from './workspace-start-methods';
import {WorkspaceStartAccess,type StartHealth} from './workspace-start-access';
import {WorkspaceTaskActions,workspaceTaskHref,workspaceTaskTitle,type WorkspaceTaskRow} from './workspace-task-actions';
import {WorkspaceWorkIndex,WorkspaceArrangement} from '../unified/u-workspace-continuity';
import './workspace-start.css';
type Task=WorkspaceTaskRow&{state:string};
const SAMPLES=[
 ['整理会议纪要','根据下面的会议记录，整理已定事项、待确认问题和待办清单；未确认的负责人和日期请标为待确认。\n\n会议记录：\n',FileText],
 ['准备研究周报','根据我的研究记录，整理本周进展、证据、遇到的问题和下周计划；不要补造结果。\n\n研究记录：\n',Search],
 ['学懂一份资料','根据我选择的资料，解释重点，给出一个示例，再出一道让我尝试的问题；资料没有说明的内容请标明。\n\n我想学会：\n',BookOpen],
] as const;
const PHASE:Record<string,string>={active:'进行中',paused:'已暂停',completed:'已完成',cancelled:'已结束'};
type SelectedMaterial=TaskMaterialRef&{title:string};
type StartDraft={text:string;materials:SelectedMaterial[];method:StartMethodSelection|null};
const emptyDraft=():StartDraft=>({text:'',materials:[],method:null});
function materialKey(m:TaskMaterialRef){return m.id+':'+m.version+':'+JSON.stringify(m.usage??null);}
function sameDraft(a:StartDraft,b:StartDraft){
 return a.text===b.text&&a.materials.length===b.materials.length&&a.materials.every((m,i)=>materialKey(m)===materialKey(b.materials[i]))&&JSON.stringify(a.method?{kind:a.method.kind,id:a.method.id,revision:a.method.revision}:null)===JSON.stringify(b.method?{kind:b.method.kind,id:b.method.id,revision:b.method.revision}:null);
}
function isMethod(v:unknown):v is StartMethodSelection{if(!v||typeof v!=='object')return false;const m=v as StartMethodSelection;return typeof m.title==='string'&&m.title.length<=500&&taskMethodRef.safeParse({kind:m.kind,id:m.id,revision:m.revision}).success;}
function isSelection(v:unknown):v is SelectedMaterial{
 if(!v||typeof v!=='object')return false;
 const m=v as Partial<SelectedMaterial>;
 return typeof m.id==='string'&&/^[\w-]{1,100}$/.test(m.id)&&typeof m.version==='number'&&Number.isSafeInteger(m.version)&&m.version>0&&typeof m.title==='string'&&(m.usage===undefined||taskMaterialUsageSchema.safeParse(m.usage).success);
}
function readDraft(key:string):StartDraft{
 try{
  const saved=JSON.parse(localStorage.getItem(key)??'null');
  if(!saved||typeof saved.text!=='string'||saved.text.length>4000||!Number.isFinite(saved.at)||Date.now()-saved.at>=7*86400000)return emptyDraft();
  const materials=Array.isArray(saved.materials)?saved.materials.filter(isSelection).slice(0,TASK_MATERIAL_LIMIT):[];
  return {text:saved.text,materials,method:isMethod(saved.method)?saved.method:null};
 }catch{return emptyDraft();}
}
function pendingDraft(body:unknown,snapshot:string|undefined,local:StartDraft):StartDraft{
 const payload=body as {text?:string;materials?:TaskMaterialRef[];method?:StartMethodSelection}|null;
 if(typeof payload?.text!=='string')return local;
 let names=local.materials,selected=local.method;
 if(snapshot){
  try{const saved=JSON.parse(snapshot);if(Array.isArray(saved.materials))names=saved.materials.filter(isSelection);if(isMethod(saved.method))selected=saved.method;}catch{}
 }
 const refs=Array.isArray(payload.materials)?payload.materials:[];
 const method=payload.method&&taskMethodRef.safeParse(payload.method).success?{...payload.method,title:selected?.kind===payload.method.kind&&selected.id===payload.method.id&&selected.revision===payload.method.revision?selected.title:payload.method.id}:null;
 return {text:payload.text,materials:refs.filter(m=>m&&typeof m.id==='string'&&Number.isInteger(m.version)).map(m=>({...m,title:names.find(n=>n.id===m.id&&n.version===m.version)?.title||m.id})),method};
}
export function WorkspaceStart({go,listing=false,historyStatus='active'}:{go:(hash:string)=>void;listing?:boolean;historyStatus?:'active'|'archived'}){
 const scope=localDraftScope('task-start','prompt'),[draft,setDraft]=useState(()=>readDraft(scope)),[picker,setPicker]=useState(false),[uploadBusy,setUploadBusy]=useState(false),[methodsOpen,setMethodsOpen]=useState(false),[draftSaved,setDraftSaved]=useState(true),[slowHealth,setSlowHealth]=useState(false);
 const dirty=useRef(false),input=useRef<HTMLTextAreaElement>(null),attach=useRef<HTMLButtonElement>(null),write=useShelfWrite('task-start'),health=useU<{model:StartHealth}>('/health');
 const [pages,setPages]=useState<string[]>([]),[skillHint,setSkillHint]=useState(false),[statusDetails,setStatusDetails]=useState(false);
 const [archived,setArchived]=useState(historyStatus==='archived'),[search,setSearch]=useState(''),[query,setQuery]=useState('');
 useEffect(()=>{setArchived(historyStatus==='archived');setPages([]);},[historyStatus]);
 const trigger=useRef<{char:string;value:string;index:number}|null>(null);
 const after=listing?pages.at(-1):null;
 const historyPath='/workspace?view=history'+(archived?'&status=archived':'')+(query?'&q='+encodeURIComponent(query):'')+(after?'&after='+encodeURIComponent(after):'');
 const tasks=useU<{tasks:Task[];limited:boolean;nextCursor?:string|null}>(listing?historyPath:null);
 useEffect(()=>{
  if(!listing)return;
  let queued:ReturnType<typeof setTimeout>|undefined;
  const refresh=()=>{clearTimeout(queued);queued=setTimeout(()=>{setPages([]);void tasks.reload();},100);};
  const prefix=localDraftScope('library-write','');
  const storage=(event:StorageEvent)=>{if(event.key?.startsWith(prefix)&&event.newValue===null)refresh();};
  window.addEventListener('poju:task-history-changed',refresh);window.addEventListener('focus',refresh);window.addEventListener('storage',storage);
  return()=>{clearTimeout(queued);window.removeEventListener('poju:task-history-changed',refresh);window.removeEventListener('focus',refresh);window.removeEventListener('storage',storage);};
 },[listing,tasks.reload]);
 const frozen=write.busy||write.uncertain;
 const shownDraft=write.uncertain&&write.pendingRequest?pendingDraft(write.pendingRequest.body,write.pendingRequest.localSnapshot?.body,draft):draft;
 const {text,materials,method}=shownDraft;
 const model=health.data?.model,ready=!health.error&&!!model?.configured&&model.priced&&model.budgeted&&model.access?.allowed!==false&&!model.access?.counts?.unknown;
 const checking=!model&&!health.error;
 dirty.current=(!draftSaved&&(!!draft.text||draft.materials.length>0||!!draft.method));
 useEffect(()=>{setSlowHealth(false);if(!checking)return;const timer=setTimeout(()=>setSlowHealth(true),12_000);return()=>clearTimeout(timer);},[checking]);
 const statusText=checking?t('正在确认 AI 服务状态…'):ready?(model?.kind==='demo'?t('示例'):model?.model||t('AI 已就绪')):t(model?.access?.counts?.unknown?'用量待核对':model?.configured&&model.access?.allowed===false?'当前账户无法发起 AI 调用':'AI 服务暂不可用');
 const rows=tasks.error?[]:tasks.data?.tasks??[];
 function change(next:StartDraft){
  setDraft(next);
  try{if(next.text||next.materials.length||next.method){localStorage.setItem(scope,JSON.stringify({...next,at:Date.now()}));if(!sameDraft(readDraft(scope),next))throw Error('draft not saved');}else localStorage.removeItem(scope);dirty.current=false;setDraftSaved(true);}catch{dirty.current=true;setDraftSaved(false);}
 }
 function focusInput(){const focus=()=>input.current?.focus({preventScroll:true});if(typeof requestAnimationFrame==='function')requestAnimationFrame(focus);else focus();}
 function closeMethods(){setMethodsOpen(false);trigger.current=null;focusInput();}
 function selectMethod(selected:StartMethodSelection){if(frozen)return;const marker=trigger.current;const nextText=marker?.char==='/'&&marker.value===draft.text?draft.text.slice(0,marker.index)+draft.text.slice(marker.index+1):draft.text;change({...draft,text:nextText,method:selected});closeMethods();}
 function selectMaterial(material:SelectedMaterial){
  if(frozen||draft.materials.length>=TASK_MATERIAL_LIMIT||draft.materials.some(m=>m.id===material.id))return;
  const marker=trigger.current;
  const nextText=marker?.char==='@'&&marker.value===draft.text?draft.text.slice(0,marker.index)+draft.text.slice(marker.index+1):draft.text;
  trigger.current=null;
  change({...draft,text:nextText,materials:[...draft.materials,material]});
  setPicker(false);focusInput();
 }
 function editPrompt(value:string,caret:number|null,event:InputEvent){
  change({...draft,text:value});
  // Open a chooser only for a newly typed token at a word boundary. Pasted text,
  // addresses, URLs and input method composition retain their normal behavior.
  const index=(caret??0)-1,char=value[index];
  const shortcut=!frozen&&!uploadBusy&&!event?.isComposing&&event?.inputType==='insertText'&&event.data===char
   &&(char==='@'||char==='/')&&(index===0||/\s/u.test(value[index-1]));
  if(shortcut){
   trigger.current={char,value,index};
   setPicker(char==='@');setSkillHint(char==='/');setMethodsOpen(char==='/');
  }else if(trigger.current){
   if(trigger.current.char==='@'&&!uploadBusy)setPicker(false);
   setSkillHint(false);trigger.current=null;
  }
 }
 useEffect(()=>registerNavigationGuard(()=>!dirty.current||confirm(t('有没保存的修改。确定离开吗？'))),[]);
 useEffect(()=>{const before=(e:BeforeUnloadEvent)=>{if(dirty.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before);},[]);
 const start=async(e?:FormEvent,recover=false)=>{
  e?.preventDefault();
  if(!recover&&(!ready||frozen||uploadBusy||!draft.text.trim()))return;
  const body={text:draft.text,...(draft.materials.length?{materials:draft.materials.map(({id,version,usage})=>({id,version,...(usage?{usage}:{})}))}:{}),...(draft.method?{method:{kind:draft.method.kind,id:draft.method.id,revision:draft.method.revision}}:{})};
  const result=await write.run(recover?undefined:{method:'POST',path:'/workspace/start',body,localSnapshot:{key:scope,body:JSON.stringify(draft)}});
  if(!result)return;
  dirty.current=false;
  // Another tab may have written a newer prompt while this operation was pending.
  if(sameDraft(readDraft(scope),shownDraft))change(emptyDraft());
  go('#/task/'+result.thread);
 };
 return <div className={'pj-page ws-start '+(listing?'ws-start-list':'ws-start-home')}>
  <DemoBanner/>
  {!listing?<section className="ws-opening" aria-labelledby="ws-start-title">
   <h1 id="ws-start-title">{t('你想完成什么？')}</h1>
   <p className="ws-opening-description" id="ws-start-description">{t('写下眼前的工作，得到可以修改、保存和导出的成果。')}</p>
   <div className="ws-start-composer">
    <form onSubmit={e=>void start(e)}>
     <label className="sa-sr" htmlFor="ws-start-prompt">{t('告诉我你的目标，或继续提问')}</label>
     <textarea dir="auto" id="ws-start-prompt" aria-describedby="ws-start-description ws-keyboard-hint ws-draft-state" ref={input} rows={3} maxLength={4000} value={text}
      placeholder={t('输入任务，@ 引用资料，/ 浏览技能')} disabled={frozen}
      onChange={e=>editPrompt(e.target.value,e.target.selectionStart,e.nativeEvent as InputEvent)}
      onKeyDown={e=>{
       if(e.key==='Escape'&&!e.nativeEvent?.isComposing&&e.nativeEvent?.keyCode!==229&&!uploadBusy&&(picker||methodsOpen||skillHint)){setPicker(false);setMethodsOpen(false);setSkillHint(false);trigger.current=null;focusInput();}
       else if(shouldSubmitComposer(e)){e.preventDefault();void start();}
      }}/>
     {materials.length>0?<div className="ws-start-selected">
      <ul aria-label={t('本任务资料')}>{materials.map(material=><li key={material.id}>
       <FileText size={16} aria-hidden="true"/><span dir="auto">{material.title}{material.usage?<small> · {t('本任务用途')}：{material.usage.purpose}</small>:null}</span>
       <button type="button" disabled={frozen} aria-label={t('移除《{title}》',{title:material.title})}
        onClick={()=>{change({...draft,materials:draft.materials.filter(m=>m.id!==material.id)});attach.current?.focus();}}>{t('移除')}</button>
      </li>)}</ul><p>{t('允许 AI 在这个任务中使用所选资料。')}{t('仅限已确认用途的分析、生成和引用，按所选版本处理。')}</p>
     </div>:null}
     {method?<div className="ws-start-method-selected"><BookOpen size={16} aria-hidden="true"/><span>{t('首轮采用的方法')} · {method.kind==='guide'?tx(method.title):method.title}</span><button type="button" className="pj-link" disabled={frozen} onClick={()=>{change({...draft,method:null});focusInput();}}>{t('移除方法')}</button></div>:null}
     <div className="ws-composer-actions">
      <div className="ws-action-group">
       <button className="ws-start-attach" type="button" ref={attach} disabled={frozen||uploadBusy} aria-expanded={picker}
        aria-controls={picker?'ws-start-material-picker':undefined} onClick={()=>{trigger.current=null;setSkillHint(false);setMethodsOpen(false);setPicker(!picker);}}>
        <Plus size={17} aria-hidden="true"/>{t('添加资料')}
       </button>
       <button type="button" className="ws-start-skill" disabled={frozen||uploadBusy} aria-expanded={methodsOpen} aria-controls={methodsOpen?'ws-start-method-picker':undefined} onClick={()=>{trigger.current=null;setPicker(false);setSkillHint(false);setMethodsOpen(v=>!v);}}><Slash size={14} aria-hidden="true"/>{t('选择方法')}</button>
      </div>
      <div className="ws-submit-group">
       {ready||checking?<span className="ws-model-state" role="status" title={statusText}><span className={'ws-model-dot'+(checking?' ws-model-pending':'')} aria-hidden="true"/><span dir="auto">{statusText}</span></span>:
        <button className="ws-model-state ws-status-toggle" type="button" title={t('查看服务状态')} aria-expanded={statusDetails}
         aria-controls="ws-status-details" onClick={()=>setStatusDetails(!statusDetails)}>
         <span className="ws-model-dot ws-model-blocked" aria-hidden="true"/><span>{statusText}</span><ChevronDown size={13} aria-hidden="true"/>
        </button>}
       <button className="ws-start-send" type="submit" aria-label={t(write.busy?'正在发送…':'发送并开始')} title={t(write.busy?'正在发送…':'发送并开始')}
        disabled={frozen||uploadBusy||!ready||!text.trim()}><span>{t(write.busy?'正在发送…':'开始')}</span></button>
      </div>
     </div>
    </form>
    {methodsOpen?<div id="ws-start-method-picker" className="ws-start-picker"><WorkspaceStartMethods text={draft.text} selected={draft.method} disabled={frozen} onSelect={selectMethod} onClose={closeMethods}/></div>:null}
    {picker?<div className="ws-start-picker" id="ws-start-material-picker">
     {materials.length===0?<p>{t('按真实来源选择资料，并确认许可依据与本任务用途；公开可见不等于获准交给 AI。')}</p>:null}
     {materials.length>=TASK_MATERIAL_LIMIT?<p role="status">{t('最多选择 {n} 份资料。',{n:TASK_MATERIAL_LIMIT})}</p>:
      <TaskMaterialPicker selectedIds={materials.map(m=>m.id)} onSelect={selectMaterial} onBusyChange={setUploadBusy} disabled={frozen}/>}
    </div>:null}
   </div>
   <div className="ws-composer-tools">
    <p id="ws-keyboard-hint">{t('Enter 换行，Ctrl / ⌘ + Enter 发送')}</p>
    <div className="ws-samples" role="group" aria-label={t('常见任务')}>
     <div>{SAMPLES.map(([label,prompt,Icon])=>{
      const next=text?text+'\n\n'+t(prompt):t(prompt);
      return <button type="button" key={label} disabled={frozen||next.length>4000} onClick={e=>{
       change({...draft,text:next});focusInput();
      }}><Icon size={16} aria-hidden="true"/>{t(label)}</button>;
     })}</div>
    </div>
   </div>
   <p id="ws-draft-state" className={'ws-draft-state'+(!draftSaved?' ws-draft-warning':'')} role={!draftSaved?'alert':undefined}>{!draftSaved?t('此浏览器未能保存草稿，请暂时不要离开页面。'):t('任务草稿保存在此浏览器；发送后才会创建任务。')}{' '}{text.length} / 4000</p>
   <ErrorBox error={write.error}/>
   {write.uncertain?<div className="ws-start-alert" role="status"><p>{t('上次发送结果尚未确认，输入已保留。')}</p>
    <button className="pj-btn" type="button" disabled={write.busy} onClick={()=>void start(undefined,true)}>{t('确认上次发送结果')}</button></div>:null}
   {!write.uncertain?<WorkspaceStartAccess health={model} ready={ready} loading={health.loading} error={health.error} onRefresh={health.reload} onReady={focusInput}/>:null}
   {checking&&slowHealth?<p className="ws-start-alert" role="status">{t('服务状态还未确认，你可以继续整理草稿。')} <button type="button" className="pj-link" onClick={()=>void health.reload()}>{t('重新检查服务状态')}</button></p>:null}
   {!ready&&!checking?<div id="ws-status-details" hidden={!statusDetails} className="ws-recovery">
    <ErrorBox error={health.error} onRetry={health.reload}/>
    <ServiceRecovery health={health.error?null:model} serviceUnavailable={!!health.error} loading={health.loading} onRefresh={health.reload} compact/>
   </div>:null}
  </section>:<header className="ws-list-heading"><h1>{t('继续任务')}</h1><a className="pj-btn primary" href="#/"><Plus size={17} aria-hidden="true"/>{t('新任务')}</a></header>}
  {listing?<section className="ws-recent" aria-labelledby="ws-recent-title" aria-busy={tasks.loading}>
   <div className="ws-recent-heading">
    <h2 id="ws-recent-title">{t(archived?'已归档':'全部任务')}</h2>
    <button type="button" className="pj-link" disabled={tasks.loading} onClick={()=>{setPages([]);void tasks.reload();}}>{t('刷新记录')}</button>
   </div>
   <div className="ws-history-toolbar">
    <div className="ws-history-filter" role="group" aria-label={t('全部任务')}>
     <button type="button" aria-pressed={!archived} onClick={()=>{setArchived(false);setPages([]);go('#/tasks');}}>{t('当前任务')}</button>
     <button type="button" aria-pressed={archived} onClick={()=>{setArchived(true);setPages([]);go('#/tasks?status=archived');}}>{t('已归档')}</button>
    </div>
    <form className="ws-history-search" role="search" aria-label={t('搜索任务')} onSubmit={e=>{e.preventDefault();setQuery(search.trim());setPages([]);}}>
     <Search size={16} aria-hidden="true"/><label className="sa-sr" htmlFor="ws-task-search">{t('按任务名称搜索')}</label>
     <input id="ws-task-search" value={search} maxLength={160} placeholder={t('搜索任务')} onChange={e=>setSearch(e.target.value)}/>
     {search||query?<button type="button" aria-label={t('清除搜索')} title={t('清除搜索')} onClick={()=>{setSearch('');setQuery('');setPages([]);}}><X size={16}/></button>:null}
     <button type="submit">{t('搜索')}</button>
    </form>
   </div>
   {archived?<p className="ws-archive-hint">{t('归档的任务会保留对话和成果，可随时恢复。')}</p>:null}
   <ErrorBox error={tasks.error} onRetry={tasks.reload}/>
   {tasks.loading&&!tasks.data?<Loading/>:null}
   {!tasks.error&&!tasks.loading&&tasks.data&&!rows.length?<p className="ws-empty">{t(pages.length?'没有更多任务。':query?'没有找到匹配的任务。':archived?'还没有已归档任务。':'还没有任务。')}</p>:null}
   {rows.length>0?<ul className="ws-task-list">{rows.map(row=><li key={(row.custom?'task:':'plan:')+row.id}>
    <a className="ws-task" href={workspaceTaskHref(row)}>
     <span className="ws-task-name" dir="auto">{row.pinned?<Pin size={14} aria-label={t('已置顶')}/>:null}{workspaceTaskTitle(row)}</span>
     <span className="ws-task-meta">{t(PHASE[row.state]??'打开任务')}{row.updatedAt?<When at={row.updatedAt}/>:null}</span>
     <ChevronRight className="ws-task-arrow" size={16} aria-hidden="true"/>
    </a>
    <WorkspaceTaskActions task={row}/>
   </li>)}</ul>:null}
   {(pages.length>0||tasks.data?.nextCursor)?<nav className="ws-history-pages" aria-label={t('全部任务')}>
    <button type="button" className="pj-btn" disabled={!pages.length||tasks.loading} onClick={()=>setPages(current=>current.slice(0,-1))}>{t('上一页')}</button>
    <button type="button" className="pj-btn" disabled={!tasks.data?.nextCursor||tasks.loading} onClick={()=>{const cursor=tasks.data?.nextCursor;if(cursor)setPages(current=>[...current,cursor]);}}>{t('下一页')}</button>
   </nav>:null}
   <WorkspaceArrangement/><WorkspaceWorkIndex/>
   <p className="ws-legacy"><a href="#/conversation/general">{t('继续原来的综合规划')}</a></p>
  </section>:null}
 </div>;
}
