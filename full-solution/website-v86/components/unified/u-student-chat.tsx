'use client';
import {useEffect,useRef,useState,type ReactNode,type KeyboardEvent} from 'react';
import {PRODUCT_NAME} from '../../lib/product-brand';
import {MessageSquare,Send,ArrowUp,Square,Plus,FileText,Copy,Download,Check,Search,BookOpen,Activity,FolderOpen,PanelRightClose,PanelRightOpen,Save,History,ClipboardList,Paperclip} from 'lucide-react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU,newKey,localDraftScope,type UError} from './u-api';
import {ErrorBox,When} from './u-kit';
import {ServiceRecovery} from './u-service-recovery';
import {AGENT_TOOL_LABELS} from '../../lib/unified/student-agent';
import {useArtifactStore} from './u-artifact-store';
import {TaskEvidenceCitation} from './u-task-evidence';
import {sourceReviewRequest} from '../../lib/unified/source-review';
import {TaskHistory} from './u-workspace-continuity';
import {mergeWorkspaceDraft,unresolvedWorkspaceMerge} from '../../lib/unified/workspace-merge';
import {ArtifactProposals,DeliveryPreview,DeliveryReview,WorkspaceFileDownload} from './u-artifact-delivery';
import {isWorkspaceStatusQuestion,shouldSubmitComposer,type RevisionTarget} from '../../lib/unified/workspace-delivery';
import {registerNavigationGuard} from './u-navigation-guard';
import {operationReceipt} from './u-operation-journal';
type Pending={key:string;at?:number;body:{text:string;profileVersion:number;revisionTarget?:Omit<RevisionTarget,'contentHash'>}};
function read(key:string){try{const v=JSON.parse(localStorage.getItem(key)||'null');return v&&Date.now()-v.at<7*86400000?v:null;}catch{return null;}}
// An unconfirmed write is not an expiring draft. Keep its original identity until a receipt is confirmed.
function readPending(key:string):Pending|null{try{const v=JSON.parse(localStorage.getItem(key)||'null');return v&&typeof v.key==='string'&&/^[\w-]{8,100}$/.test(v.key)&&typeof v.body?.text==='string'&&v.body.text.length<=4000&&Number.isSafeInteger(v.body.profileVersion)&&v.body.profileVersion>=0&&Number.isSafeInteger(v.at)&&v.at>=0?v:null;}catch{return null;}}
type TaskView='chat'|'materials'|'methods'|'results';
type TextPosition={start:number;end:number;direction:'forward'|'backward'|'none';top:number;left:number};
type ViewPosition={top:number;composer?:TextPosition;editor?:TextPosition;focus?:'composer'|'editor';artifact?:string};
type ViewPositions=Partial<Record<TaskView,ViewPosition>>;
const boundedPosition=(n:unknown,max=10_000_000)=>typeof n==='number'&&Number.isFinite(n)?Math.max(0,Math.min(max,n)):0;
/** Position metadata never stores the text or grants permission to read a draft. */
export function textPosition(field:HTMLTextAreaElement|null):TextPosition|undefined{return field?{start:boundedPosition(field.selectionStart,12000),end:boundedPosition(field.selectionEnd,12000),direction:field.selectionDirection??'none',top:boundedPosition(field.scrollTop),left:boundedPosition(field.scrollLeft)}:undefined;}
export function restoreTextPosition(field:HTMLTextAreaElement|null,position?:TextPosition){if(!field||!position)return;const length=field.value?.length??12000;field.setSelectionRange?.(Math.min(position.start,length),Math.min(position.end,length),position.direction);field.scrollTop=position.top;field.scrollLeft=position.left;}
function visibleField(field:HTMLTextAreaElement|null){return !!field&&!field.disabled&&!field.hidden&&(!field.getClientRects||field.getClientRects().length>0);}
function readPositions(scope:string):ViewPositions{const stored=read(scope+':position')?.positions,positions:ViewPositions={};for(const view of ['chat','materials','methods','results'] as const){const v=stored?.[view];if(!v||typeof v!=='object')continue;const p:ViewPosition={top:boundedPosition(v.top)};for(const key of ['composer','editor'] as const){const x=v[key];if(x&&typeof x==='object')p[key]={start:boundedPosition(x.start,12000),end:boundedPosition(x.end,12000),direction:['forward','backward','none'].includes(x.direction)?x.direction:'none',top:boundedPosition(x.top),left:boundedPosition(x.left)};}if(v.focus==='composer'||v.focus==='editor')p.focus=v.focus;if(typeof v.artifact==='string'&&v.artifact.length<=210)p.artifact=v.artifact;positions[view]=p;}return positions;}
type ReadSource={id:string;url:string;title:string;fetchedAt:string;partial:boolean};
function readWebSources(rows:{agent?:{sources?:ReadSource[]}}[]){
 const links=new Map<string,ReadSource>();
 for(const row of rows){
  for(const s of row.agent?.sources??[]){
   try{if(s.fetchedAt&&new URL(s.url).protocol==='https:')links.set(s.url,s);}catch{}
  }
 }
 return [...links.values()];
}
type MaterialsControls={onSourceReview?:(messageId:string)=>void;onLocateSourceArtifact?:(messageId:string,index:number)=>void;contextRevision?:number;onClose:()=>void;onChanged:()=>void;onBlockedChange:(blocked:boolean)=>void;returnLabel?:string};
type ChatProps={
 thread:string;title:string;profileVersion:number;health:any;healthFailed?:boolean;serviceThread?:string|null;onRefreshHealth?:()=>Promise<void>;onBudget:()=>void;onFiles?:()=>void;
 compactLabels?:boolean;onMakeMethod?:(artifact:{title:string;body:string})=>void;headingLevel?:1|2;setup?:ReactNode;personalProject?:boolean;onContext?:()=>void;contextRevision?:number;
 renderMaterials?:(controls:MaterialsControls&{readSources:ReadSource[]|null;limitedSources:boolean;sourceError:UError|null;retrySources:()=>void})=>ReactNode;
 renderMethods?:(controls:MaterialsControls&{visible:boolean})=>ReactNode;
};
export function StudentChat({thread,title,profileVersion,health,healthFailed=false,serviceThread,onRefreshHealth,onBudget,onFiles,headingLevel=1,setup,personalProject=false,onContext,contextRevision=0,renderMaterials,renderMethods,onMakeMethod,compactLabels=false}:ChatProps){
 const Heading=headingLevel===2?'h2':'h1';
 const path='/workspace/conversations/'+thread,scope=localDraftScope('student-chat',thread),q=useU<any>(path,[scope]);
 const taskRoom=personalProject&&!!renderMaterials;
 const [view,setView]=useState<TaskView>(()=>{
  const saved=taskRoom?read(scope+':view')?.view:null;
  return saved==='results'||saved==='materials'||(saved==='methods'&&renderMethods)?saved:'chat';
 });
 const [visitedMaterials,setVisitedMaterials]=useState(view==='materials'),[materialsBlocked,setMaterialsBlocked]=useState(false);
 const [authorizationEpoch,setAuthorizationEpoch]=useState(0),[methodsBlocked,setMethodsBlocked]=useState(false);
 const [navigationEpoch,setNavigationEpoch]=useState(0);
 const positions=useRef<ViewPositions>(readPositions(scope)),activeView=useRef(view);activeView.current=view;
 const viewTarget=useRef<{view:TaskView;focus:'resume'|'input'|'results'|'first';initiator:Element|null}|null>(taskRoom&&positions.current[view]?{view,focus:'resume',initiator:null}:null);
 const panelOrigin=useRef<'chat'|'results'>(read(scope+':view')?.origin==='results'||view==='results'?'results':'chat');
 const priorContext=useRef(contextRevision);
 const old=readPending(scope+':pending'),pending=useRef<Pending|null>(old);
 const [question,setQuestion]=useState(()=>read(scope)?.text??pending.current?.body.text??''),[busy,setBusy]=useState(false),[error,setError]=useState<UError|null>(null);
 const [composerSaved,setComposerSaved]=useState(true),composerRisk=useRef(false);composerRisk.current=!composerSaved&&!!question;
 const questionRef=useRef(question);questionRef.current=question;
 const [workTab,setWorkTab]=useState<'results'|'activity'|'sources'>('results'),[selected,setSelected]=useState<string>(()=>taskRoom?read(scope+':view')?.key??'':''),[showWorkbench,setShowWorkbench]=useState(true),[notice,setNotice]=useState(''),[sourceReviewNotice,setSourceReviewNotice]=useState('');
 const [edits,setEdits]=useState<Record<string,{original:string;body:string;baseVersion?:number;baseBody?:string}>>(()=>Object.fromEntries(Object.entries(read(scope+':edits')?.edits??{}).filter(([,v]:any)=>v&&typeof v.original==='string'&&typeof v.body==='string').slice(0,150)) as Record<string,{original:string;body:string;baseVersion?:number;baseBody?:string}>);
 const [saveFailed,setSaveFailed]=useState(false);
 const [revisionMode,setRevisionMode]=useState<any>(()=>read(scope+':revision-target')?.value??null),[showPreview,setShowPreview]=useState(false);
 useEffect(()=>{setRevisionMode(read(scope+':revision-target')?.value??null);},[scope]);
 const editor=useRef<HTMLTextAreaElement>(null),input=useRef<HTMLTextAreaElement>(null),resultPane=useRef<HTMLElement>(null),resultScroll=useRef<HTMLDivElement>(null),materialsPane=useRef<HTMLDivElement>(null),methodsPane=useRef<HTMLDivElement>(null),previewRequested=useRef(false);
 const stickToLatest=useRef(!positions.current.chat);
 const lock=useRef(false),messageList=useRef<HTMLDivElement>(null),cancelKeys=useRef(new Map<string,string>());
 const rows=q.error?[]:q.data?.messages??[],queued=rows.some((x:any)=>x.state==='queued'),ready=!healthFailed&&health?.configured&&health.priced&&health.budgeted&&health.access?.allowed!==false;
 const statusOnly=!revisionMode&&isWorkspaceStatusQuestion(question),canSend=(!taskRoom||!!q.data&&!q.error&&!materialsBlocked&&!methodsBlocked)&&(statusOnly||ready&&!queued&&!q.data?.usageUnconfirmed);
 useEffect(()=>{if(!queued)return;const timer=setInterval(()=>void q.reload(),3000);return()=>clearInterval(timer);},[queued,q.reload]);
 useEffect(()=>{if(rows.length&&messageList.current&&(!taskRoom||view==='chat'&&stickToLatest.current)){const list=taskRoom?messageList.current.parentElement:messageList.current;if(list)list.scrollTop=list.scrollHeight;}},[rows.length,rows.at(-1)?.state]);
 const artifacts=useArtifactStore(thread,authorizationEpoch);
 const fallback=rows.slice().reverse().flatMap((row:any)=>(row.deliverables??[]).map((draft:any,index:number)=>({...draft,key:row.id+':'+index,messageId:row.id,index,version:0,originalBody:draft.body,row})));
 const deliverables=taskRoom&&(!q.data||q.error)?[]:artifacts.items??fallback;
 const [historyOpen,setHistoryOpen]=useState(false),[historyPreview,setHistoryPreview]=useState<any>(null),[historyOlder,setHistoryOlder]=useState<any[]>([]),[historyOffset,setHistoryOffset]=useState<number|null|undefined>();
 const chosen=deliverables.find((d:any)=>d.key===selected)??deliverables[0];
 const local=chosen&&edits[chosen.key]?.original===(chosen.originalBody??chosen.body)?edits[chosen.key]:null;
 const currentEdit=local?.body??chosen?.body??'';
 const conflict=!!chosen&&!!local&&currentEdit!==chosen.body&&(local.baseVersion??0)!==chosen.version;
 const editsRef=useRef(edits);editsRef.current=edits;
 const dirtyRef=useRef(false);dirtyRef.current=deliverables.some((d:any)=>edits[d.key]?.original===(d.originalBody??d.body)&&edits[d.key]?.body!==d.body)||artifacts.write.uncertain;
 const historyPath=chosen?.originHash?path+'/'+chosen.messageId+'/artifacts/'+chosen.index+'/revisions':null;
 const history=useU<any>(historyOpen?historyPath:null,[scope,authorizationEpoch]);
 const refreshAuthority=()=>{
  q.setData?.(null);
  setAuthorizationEpoch(n=>n+1);
  setHistoryOpen(false);setHistoryPreview(null);setHistoryOlder([]);setHistoryOffset(undefined);
  void q.reload();
 };
 useEffect(()=>{if(priorContext.current!==contextRevision){priorContext.current=contextRevision;refreshAuthority();}},[contextRevision]);
 const savePositions=()=>{try{localStorage.setItem(scope+':position',JSON.stringify({positions:positions.current,at:Date.now()}));}catch{}};
 const rememberView=(focus?:'composer'|'editor')=>{
  if(!taskRoom)return;
  const current=activeView.current,old=positions.current[current]??{top:0};
  const scroller=current==='materials'?materialsPane.current:current==='methods'?methodsPane.current:current==='results'?resultScroll.current:messageList.current?.parentElement;
  const next:ViewPosition={...old,top:scroller?boundedPosition(scroller.scrollTop):old.top};
  const composer=textPosition(input.current),body=textPosition(editor.current);
  if(composer)next.composer=composer;if(body){next.editor=body;next.artifact=chosen?.key;}
  if(focus)next.focus=focus;else if(typeof document!=='undefined'&&document.activeElement===input.current)next.focus='composer';else if(typeof document!=='undefined'&&document.activeElement===editor.current)next.focus='editor';
  positions.current[current]=next;savePositions();
 };
 const positionSaver=useRef(()=>{});positionSaver.current=()=>rememberView();
 useEffect(()=>()=>positionSaver.current(),[scope]);
 const switchView=(next:TaskView,key=selected,focus:'resume'|'input'|'results'|'first'='resume')=>{
  rememberView();
  if((next==='materials'||next==='methods')&&(view==='chat'||view==='results'))panelOrigin.current=view;
  viewTarget.current={view:next,focus,initiator:typeof document==='undefined'?null:document.activeElement};
  setView(next);setNavigationEpoch(n=>n+1);if(next==='materials')setVisitedMaterials(true);
  try{localStorage.setItem(scope+':view',JSON.stringify({view:next,key,origin:panelOrigin.current,at:Date.now()}));}catch{}
 };
 const openFiles=()=>{if(taskRoom)switchView('materials',selected,'first');else onFiles?.();};
 const openMethods=()=>switchView('methods',selected,'first');
 const resumeChat=()=>switchView('chat',selected,'input');
 const closePanel=()=>switchView(panelOrigin.current,selected,'resume');
 const panelKey=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented&&!e.nativeEvent.isComposing&&e.keyCode!==229&&e.nativeEvent.keyCode!==229){e.preventDefault();e.stopPropagation();closePanel();}};
 useEffect(()=>{
  const target=viewTarget.current;if(!taskRoom||!target||target.view!==view)return;if(typeof document==='undefined'){viewTarget.current=null;return;}
  const active=document.activeElement;
  // A response arriving after the person moved elsewhere must not take their focus back.
  if(active&&active!==target.initiator&&active!==document.body&&active.id!=='pj-main'&&active.isConnected!==false){viewTarget.current=null;return;}
  const position=positions.current[view],scroller=view==='materials'?materialsPane.current:view==='methods'?methodsPane.current:view==='results'?resultScroll.current:messageList.current?.parentElement;
  if(scroller&&position)scroller.scrollTop=position.top;
  let destination:HTMLElement|null=null;
  if(view==='materials'||view==='methods'){
   const panel=view==='materials'?materialsPane.current:methodsPane.current;
   destination=panel?.querySelector?.<HTMLElement>('[data-task-focus]:not(:disabled)')??panel?.querySelector?.<HTMLElement>('h2')??panel;
  }else if(target.focus==='input'||view==='chat')destination=visibleField(input.current)?input.current:input.current?.closest?.('form')?.querySelector?.<HTMLElement>('button[type=submit]:not(:disabled)')??null;
  else if(target.focus==='resume'&&position?.focus==='composer'&&visibleField(input.current))destination=input.current;
  else if(visibleField(editor.current)&&(target.focus==='results'||position?.focus==='editor'&&position.artifact===chosen?.key))destination=editor.current;
  else destination=resultPane.current;
  // A saved result can arrive after the initial task request. Leave one pending focus until it exists.
  if(view==='results'&&position?.focus==='editor'&&!editor.current&&artifacts.items===null&&!artifacts.error)return;
  destination?.focus?.({preventScroll:true});
  if(destination===input.current)restoreTextPosition(input.current,position?.composer);
  if(destination===editor.current&&position?.artifact===chosen?.key)restoreTextPosition(editor.current,position?.editor);
  viewTarget.current=null;
 },[view,selected,chosen?.key,artifacts.items!==null,navigationEpoch]);
 const materials=(q.error?[]:q.data?.materials??[]) as {id:string;title:string;available:boolean}[];
 const availableMaterials=materials.filter(m=>m.available);

 const activeHistory=useRef(historyPath);activeHistory.current=historyPath;
 useEffect(()=>{setHistoryPreview(null);setHistoryOlder([]);setHistoryOffset(undefined);},[chosen?.key]);
 useEffect(()=>{if(artifacts.write.error?.code==='VERSION_CONFLICT')void artifacts.reload();},[artifacts.write.error]);
 useEffect(()=>{void artifacts.reload();},[rows.map((r:any)=>r.id+':'+r.state).join('|')]);
 useEffect(()=>registerNavigationGuard(()=>!dirtyRef.current&&!composerRisk.current||confirm(t('有没保存的修改。确定离开吗？'))),[]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirtyRef.current||composerRisk.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[]);
 const changed=!!chosen&&currentEdit!==chosen.body;
 const sources=rows.flatMap((row:any)=>row.sources??[]).filter((s:any,i:number,a:any[])=>{try{return new URL(s.url).protocol==='https:'&&a.findIndex(x=>x.id===s.id&&x.url===s.url)===i;}catch{return false;}});
 const readSources=taskRoom&&q.data&&!q.error?readWebSources(rows):null;
 const taskMethod=q.error?null:q.data?.method;
 const kindLabel=(kind:string)=>t(({email:'邮件草稿',checklist:'申请清单',comparison:'方案比较',research:'研究计划草稿',summary:'资料总结',document:'通用文稿'} as Record<string,string>)[kind]??'草稿');
 const revealResults=()=>{if(previewRequested.current&&resultPane.current&&window.matchMedia?.('(max-width:1080px)').matches){resultPane.current.scrollIntoView({block:'start',behavior:'instant'});resultPane.current.focus({preventScroll:true});previewRequested.current=false;}};
 const preview=(key:string)=>{if(taskRoom)switchView('results',key,'results');else previewRequested.current=true;setSelected(key);setWorkTab('results');setShowWorkbench(true);setNotice('');revealResults();};
 useEffect(()=>{revealResults();},[selected,workTab,showWorkbench]);
 const edit=(body:string)=>{if(!chosen)return;const next={...editsRef.current,[chosen.key]:{original:chosen.originalBody??chosen.body,body,baseVersion:local?.baseVersion??chosen.version,baseBody:local?.baseBody??chosen.body}};editsRef.current=next;setEdits(next);try{localStorage.setItem(scope+':edits',JSON.stringify({edits:next,at:Date.now()}));setSaveFailed(false);}catch{setSaveFailed(true);}setNotice('');};
 const persist=async(restore?:any,proposal?:any)=>{if(!chosen&&!artifacts.write.uncertain)return;const capturedBody=currentEdit;const result=await artifacts.save(artifacts.write.uncertain?undefined:{method:'POST',path:path+'/'+chosen.messageId+'/artifacts/'+chosen.index+(proposal?'/proposals/'+proposal.id+'/accept':restore?'/restore':'/revisions'),localSnapshot:{key:chosen.key,body:capturedBody},body:proposal?{baseVersion:chosen.version,originHash:chosen.originHash,proposalVersion:proposal.proposalVersion,...(proposal.merge?{merge:proposal.merge}:{})}:restore?{baseVersion:chosen.version,originHash:chosen.originHash,revision:restore.revision}:{baseVersion:chosen.version,originHash:chosen.originHash,title:chosen.title,body:capturedBody}});
  if(!result){if(artifacts.write.error?.code==='VERSION_CONFLICT')void artifacts.reload();return;}const old=editsRef.current[result.key];const next={...editsRef.current};
  const restored=(result.submitted?.path?.endsWith('/restore')||result.submitted?.path?.endsWith('/accept')),before=result.submitted?.localSnapshot;
  if(restored&&(!old||before?.key===result.key&&old.body===before.body)){next[result.key]={original:result.originalBody,body:result.acknowledgedBody,baseVersion:result.acknowledgedVersion,baseBody:result.acknowledgedBody};}
  else if(old){next[result.key]={...old,baseVersion:result.acknowledgedVersion,baseBody:result.acknowledgedBody};}
  editsRef.current=next;setEdits(next);try{localStorage.setItem(scope+':edits',JSON.stringify({edits:next,at:Date.now()}));}catch{}setHistoryPreview(null);setHistoryOlder([]);setHistoryOffset(undefined);void history.reload();setNotice(t(editsRef.current[result.key]?.body&&editsRef.current[result.key].body!==result.body?'已保存一版，仍有新修改待保存。':'已保存到账户'));
 };
 const rebase=async()=>{if(!chosen||!local)return;const captured=local,key=chosen.key;try{const baseline=local.baseBody??(await u<any>('GET',path+'/'+chosen.messageId+'/artifacts/'+chosen.index+'/revisions/'+(local.baseVersion??0))).body;if(editsRef.current[key]?.body!==captured.body||localDraftScope('student-chat',thread)!==scope)return;const merged=mergeWorkspaceDraft(baseline,captured.body,chosen.body),next={...editsRef.current,[key]:{...captured,body:merged.body,baseVersion:chosen.version,baseBody:chosen.body}};editsRef.current=next;setEdits(next);try{localStorage.setItem(scope+':edits',JSON.stringify({edits:next,at:Date.now()}));}catch{setSaveFailed(true);}setNotice(t(merged.conflicts?'两边修改有重叠，请在正文中保留所需内容并移除冲突标记。':'已合并两边修改，请核对后保存。'));}catch(e){setError(e as UError);}};
 const moreHistory=async()=>{if(!historyPath)return;const offset=historyOffset===undefined?history.data?.nextOffset:historyOffset;if(offset==null)return;try{const r=await u<any>('GET',historyPath+'?offset='+offset);if(activeHistory.current!==historyPath||localDraftScope('student-chat',thread)!==scope)return;setHistoryOlder(a=>[...a,...r.items]);setHistoryOffset(r.nextOffset);}catch(e){setError(e as UError);}};
 const copy=async()=>{try{await navigator.clipboard.writeText(currentEdit);setNotice(t('正文已复制'));}catch{if(taskRoom&&showPreview){setShowPreview(false);requestAnimationFrame(()=>{editor.current?.focus();editor.current?.select();});}else{editor.current?.focus();editor.current?.select();}setNotice(t('请复制已选中的正文'));}};
 const download=()=>{if(!chosen)return;const file=new Blob(['\ufeff'+currentEdit],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=(chosen.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,100)||'draft')+(chosen.kind==='email'?'.txt':'.md');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setNotice(t('已下载当前正文'));};
 const revise=()=>{if(!chosen||pending.current||busy)return;if(changed||conflict||!chosen.originHash||artifacts.write.uncertain){setNotice(t('请先保存当前修改，再让 AI 改稿。'));return;}const value={title:chosen.title,target:{messageId:chosen.messageId,index:chosen.index,baseVersion:chosen.version,originHash:chosen.originHash}};setRevisionMode(value);try{localStorage.setItem(scope+':revision-target',JSON.stringify({value,at:Date.now()}));}catch{}if(taskRoom)resumeChat();else input.current?.focus();setNotice(t('填写修改要求后发送，当前版本会保留。'));};
 useEffect(()=>{const requested=new URLSearchParams(window.location.hash.split('?')[1]??'').get('artifact'),m=requested?.match(/^([\w-]{1,100}):([0-2])$/);if(!m)return;let alive=true;void artifacts.locate(m[1],Number(m[2])).then(a=>{if(alive&&a)preview(a.key);}).catch(e=>{if(alive)setError(e as UError);});return()=>{alive=false;};},[scope,authorizationEpoch]);
 useEffect(()=>{const receive=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail?.thread!==thread||!detail.artifact||pending.current||lock.current)return;const a=detail.artifact,old=editsRef.current[a.key];if(old&&old.body!==a.body){setNotice(t('请先保存当前修改，再让 AI 改稿。'));return;}const value={title:a.title,target:{messageId:a.messageId,index:a.index,baseVersion:a.version,originHash:a.originHash}},text=(questionRef.current?questionRef.current+'\n\n':'')+t('按当前允许使用的背景和时间安排修改这份成果，保留有效内容，并说明合并、缩减或暂缓的部分。');if(text.length>4000)return;setRevisionMode(value);try{localStorage.setItem(scope+':revision-target',JSON.stringify({value,at:Date.now()}));}catch{}change(text);if(taskRoom)resumeChat();detail.accepted=true;};window.addEventListener('poju:context-revise',receive);return()=>window.removeEventListener('poju:context-revise',receive);},[scope,view]);
 const exitRevision=()=>{if(pending.current||busy)return;setRevisionMode(null);try{localStorage.removeItem(scope+':revision-target');}catch{}};


 const locateSourceArtifact=async(messageId:string,index:number)=>{try{const a=await artifacts.locate(messageId,index);if(a){setSourceReviewNotice('');preview(a.key);}else setSourceReviewNotice(t('暂时无法读取成果，已有输入仍保留。'));}catch{setSourceReviewNotice(t('暂时无法读取成果，已有输入仍保留。'));}};
 const reviewSource=(messageId:string)=>{if(lock.current||pending.current||revisionMode){setSourceReviewNotice(t('请先结束当前修改或确认上次操作，再核对来源变化。'));return;}const request=sourceReviewRequest(messageId,t);if(!request)return;const next=(questionRef.current?questionRef.current+'\n\n':'')+request;if(next.length>4000){setSourceReviewNotice(t('请先保存或缩短当前输入，再加入核对要求。'));return;}setSourceReviewNotice('');change(next);resumeChat();};
 const change=(value:string)=>{questionRef.current=value;setQuestion(value);try{if(value)localStorage.setItem(scope,JSON.stringify({text:value,at:Date.now()}));else localStorage.removeItem(scope);setComposerSaved(true);}catch{setComposerSaved(false);}};
 const send=async()=>{if(lock.current||(!pending.current&&(!canSend||!question.trim())))return;lock.current=true;setBusy(true);setError(null);const recovering=!!pending.current;pending.current??={key:newKey(),at:Date.now(),body:{text:question,profileVersion,...(revisionMode?{revisionTarget:revisionMode.target}:{})}};
  const frozen=pending.current;
  try{const raw=localStorage.getItem(scope+':pending'),stored=readPending(scope+':pending');if(raw!==null&&!stored||stored&&(stored.key!==frozen.key||JSON.stringify(stored.body)!==JSON.stringify(frozen.body)))throw Error('conflict');const serialized=JSON.stringify({...frozen,at:frozen.at??Date.now()});localStorage.setItem(scope+':pending',serialized);if(localStorage.getItem(scope+':pending')!==serialized)throw Error('conflict');}catch{
   if(!recovering){pending.current=null;}
   setError(Object.assign(new Error(t('本机无法保留恢复记录，未发送创建请求。')),{code:'STATE_CONFLICT',status:400,next:''}));lock.current=false;setBusy(false);return;
  }
  try{const submitted=frozen.body;
   if(recovering){const found=await operationReceipt(localDraftScope('library-write','student-chat:'+thread),{method:'POST',path,body:submitted,key:frozen.key,at:frozen.at??Date.now()});if(localDraftScope('student-chat',thread)!==scope)return;if(found.state!=='recorded'||!found.status||found.status<200||found.status>=300)throw Object.assign(new Error(t('上次请求尚未确认，输入已保留，请先核对原请求。')),{code:'UNKNOWN',status:0,next:''});}
   if(localDraftScope('student-chat',thread)!==scope)return;
   const receipt=await u<any>('POST',path,submitted,{idem:frozen.key});if(localDraftScope('student-chat',thread)!==scope)return;if(receipt?.state==='queued'&&receipt?.messageId){q.setData?.((current:any)=>({...current,messages:[...(current?.messages??[]).filter((m:any)=>m.id!==receipt.messageId),{id:receipt.messageId,question:submitted.text,state:'queued',askedAt:receipt.askedAt,answer:null,deliverables:[],revisionTarget:submitted.revisionTarget??null,agent:{phase:'planning',receipts:[],sources:[]}}]}));}pending.current=null;window.dispatchEvent(new Event('poju:task-history-changed'));try{if(readPending(scope+':pending')?.key===frozen.key)localStorage.removeItem(scope+':pending');}catch{}
   const latest=read(scope)?.text;if(questionRef.current===submitted.text&&(!latest||latest===submitted.text)){change('');setRevisionMode(null);try{localStorage.removeItem(scope+':revision-target');}catch{}}else if(latest&&latest!==submitted.text){questionRef.current=latest;setQuestion(latest);}void q.reload();}
  catch(x){const e=x as UError;if(localDraftScope('student-chat',thread)!==scope)return;if(!recovering&&!['NETWORK','UNKNOWN','IDEMPOTENCY_CONFLICT'].includes(e.code)&&!(e.status>=500||e.status===401||e.status===403)){pending.current=null;try{if(readPending(scope+':pending')?.key===frozen.key)localStorage.removeItem(scope+':pending');}catch{}}setError(e);}finally{lock.current=false;setBusy(false);}
 };
 const cancel=async(id:string)=>{if(lock.current)return;lock.current=true;setBusy(true);const key=cancelKeys.current.get(id)??newKey();cancelKeys.current.set(id,key);
  try{await u('POST',path+'/'+id+'/cancel',{}, {idem:key});cancelKeys.current.delete(id);await q.reload();}catch(e){setError(e as UError);}finally{setBusy(false);lock.current=false;}
 };
 const requestFeedback=<div id="sa-request-feedback">
  <ErrorBox error={error}/><ErrorBox error={q.error} onRetry={q.reload}/>
  <ErrorBox error={artifacts.error} onRetry={artifacts.reload}/><ErrorBox error={artifacts.write.error}/>
  {artifacts.write.uncertain?<div className="pj-warn" role="status"><p>{t('上次成果保存结果尚未确认，正文已保留。')}</p><button type="button" className="pj-btn" disabled={artifacts.write.busy} onClick={()=>void persist()}>{t('确认上次保存结果')}</button></div>:null}
 </div>;
 const activityPanel=()=><div className="sa-activity-list">{rows.length?rows.slice().reverse().map((row:any)=><section key={row.id}><div className="sa-activity-title"><b dir="auto">{row.question}</b><span>{t(({queued:'执行中',ready:'已交付',failed:'未完成',cancelled:'已停止',unknown:'等待确认'} as Record<string,string>)[row.state]??'等待确认')}</span></div><When at={row.askedAt}/>{row.agent?.receipts?.length?<ol>{row.agent.receipts.map((r:any,i:number)=><li key={i}><span className="sa-tool-state">{r.status==='completed'?<Check size={15}/>:<Square size={13}/>}</span><div><b>{t(AGENT_TOOL_LABELS[r.tool as keyof typeof AGENT_TOOL_LABELS])}</b><small>{t(r.status==='completed'?'工具已完成':'工具未完成')}</small>{r.detail?<p>{tx(r.detail)}</p>:null}<When at={r.at}/></div></li>)}</ol>:<p className="sa-small pj-muted">{t(row.state==='queued'?'正在分析你的目标…':'本轮没有工具执行记录。')}</p>}{row.message?<p className="sa-small pj-muted">{tx(row.message)}</p>:null}</section>):<div className="sa-results-empty"><Activity size={34}/><h3>{t('执行过程会记录在这里')}</h3><p>{t('每次检索、读取和整理都以实际执行记录为准。')}</p></div>}</div>;
 const sourcesPanel=()=><div className="sa-source-list">{sources.length?sources.map((source:any)=><article key={source.id+source.url}><BookOpen size={18}/><div><a href={source.url} target="_blank" rel="noreferrer noopener">{source.title}</a><small>{new URL(source.url).hostname}</small>{source.fetchedAt?<p>{t('读取时间')} <When at={source.fetchedAt}/></p>:null}{source.partial?<p>{t('已读取部分原文')}</p>:null}</div></article>):<div className="sa-results-empty"><BookOpen size={34}/><h3>{t('让每个判断有据可查')}</h3><p>{t('实际读过的官方页面会显示在这里，附来源链接。')}</p></div>}<button type="button" className="pj-btn" onClick={openFiles}><Plus size={16}/>{t('资料与文件')}</button></div>;
 const saveStatus=chosen?<div id="sa-editor-status" className="sa-editor-status"><span role="status">{t(changed?conflict?'账户中已有新版本':saveFailed?'有修改未保存':'修改已保存在此浏览器':chosen.version?'已保存到账户':'Agent 原始草稿')}</span>{changed?<button type="button" className="pj-link" onClick={()=>edit(chosen.body)}>{t(chosen.version?'放弃本机修改':'恢复原始草稿')}</button>:null}</div>:null;
 const secondaryActions=chosen?<>
  <button type="button" className="pj-btn quiet" onClick={()=>void copy()}><Copy size={15}/>{t('复制正文')}</button>
  {onMakeMethod?<button type="button" className="pj-btn quiet" onClick={()=>onMakeMethod({title:chosen.title,body:currentEdit})}><BookOpen size={15}/>{t('制作成 Skill 草稿')}</button>:null}
  <button type="button" className="pj-btn quiet" onClick={download}><Download size={15}/>{t('下载草稿')}</button>
  <button type="button" className="pj-btn quiet" aria-expanded={historyOpen} disabled={!chosen.originHash} onClick={()=>setHistoryOpen(v=>!v)}><History size={15}/>{t('版本历史')}</button>
 </>:null;
 const prompts=[['比较适合我的学校','结合我的背景，检索适合的日本学校或研究室，读取候选官方资料，整理有来源的比较清单。',Search],['核对申请条件','帮我核对目标项目的官方申请要求，整理已满足、待确认和需准备的材料。',Check],['联系研究室与导师','结合我的背景和研究兴趣，准备联系学校或导师的邮件草稿，未知经历请留待补充。',MessageSquare],['准备研究计划','根据我的研究兴趣和已有材料，整理研究计划草稿与需要补充的证据。',BookOpen]] as const;
 return <section className={taskRoom?'sa-chat sa-agent-workbench tr-workbench':'sa-chat sa-agent-workbench'+(showWorkbench?'':' is-collapsed')} aria-labelledby="sa-chat-title" data-task-view={taskRoom?view:undefined}>
  {taskRoom?<header className="tr-heading">
   <Heading id="sa-chat-title" className="sa-sr">{title}</Heading>
   <div className="tr-navbar"><nav aria-label={t('继续这个任务')}>
    <button type="button" aria-pressed={view==='chat'} aria-controls="tr-conversation" onClick={()=>switchView('chat')}><MessageSquare size={17}/>{t(compactLabels?'对话':'任务对话')}</button>
    <button type="button" aria-pressed={view==='materials'} aria-controls="tr-materials" onClick={openFiles}><Paperclip size={17}/>{t(compactLabels?'资料':'本任务资料')}{materials.length>0?<span>{materials.length}</span>:null}</button>
    {renderMethods?<button type="button" aria-pressed={view==='methods'} aria-controls="tr-methods" onClick={openMethods}><BookOpen size={17}/>{t(compactLabels?'Skill':'Skill')}</button>:null}
    <button type="button" aria-pressed={view==='results'} aria-controls="tr-results" onClick={()=>switchView(view==='results'?'chat':'results')}><FileText size={17}/>{t('成果')}{deliverables.length>0?<span>{deliverables.length}</span>:null}</button>
   </nav><div className="tr-heading-tools">{queued?<span className="tr-running" role="status">{t('执行中')}</span>:null}{onContext?<button type="button" className="pj-link" onClick={onContext} title={t(personalProject?'项目详情':'背景与安排')} aria-label={t(personalProject?'项目详情':'背景与安排')}><ClipboardList size={16} aria-hidden="true"/></button>:null}</div></div>
  </header>:null}
  {sourceReviewNotice?<p role="alert" className="sa-small pj-warn">{sourceReviewNotice}</p>:null}
  {taskRoom?<div id="tr-materials" ref={materialsPane} role="region" tabIndex={-1} aria-label={t(compactLabels?'资料':'本任务资料')} hidden={view!=='materials'} onScroll={()=>rememberView()} onKeyDown={panelKey}>{visitedMaterials&&renderMaterials?.({contextRevision:authorizationEpoch,onClose:closePanel,onSourceReview:reviewSource,onLocateSourceArtifact:locateSourceArtifact,returnLabel:t(panelOrigin.current==='results'?'返回编辑':'回到对话'),onChanged:refreshAuthority,onBlockedChange:setMaterialsBlocked,readSources,limitedSources:!!q.data?.more,sourceError:q.error,retrySources:q.reload})}</div>:null}
  {taskRoom&&renderMethods?<div id="tr-methods" ref={methodsPane} role="region" tabIndex={-1} aria-label={t(compactLabels?'Skill':'Skill')} hidden={view!=='methods'} onScroll={()=>rememberView()} onKeyDown={panelKey}>{renderMethods({visible:view==='methods',onClose:closePanel,onSourceReview:reviewSource,onLocateSourceArtifact:locateSourceArtifact,returnLabel:t(panelOrigin.current==='results'?'返回编辑':'回到对话'),onChanged:refreshAuthority,onBlockedChange:setMethodsBlocked})}</div>:null}
  <div className="sa-conversation" id={taskRoom?'tr-conversation':undefined} hidden={taskRoom&&view!=='chat'&&view!=='results'}>
  {!taskRoom?<header className="sa-chat-header"><div><p className="sa-eyebrow">{personalProject?<bdi lang="en">{PRODUCT_NAME}</bdi>:t('升学 Agent')}</p><Heading id="sa-chat-title">{title}</Heading></div><button type="button" className="pj-btn quiet sa-workbench-toggle" aria-pressed={showWorkbench} onClick={()=>setShowWorkbench(v=>!v)} title={t('成果工作区')}>{showWorkbench?<PanelRightClose size={18}/>:<PanelRightOpen size={18}/>}<span>{t('成果工作区')}</span></button></header>:null}
  <div className={taskRoom?"tr-chat-scroll":undefined} onScroll={taskRoom?e=>{const list=e.currentTarget;stickToLatest.current=list.scrollHeight-list.scrollTop-list.clientHeight<80;rememberView();}:undefined}>
  <div ref={messageList} className="sa-messages" role="log" aria-label={t(personalProject?'对话':'升学对话记录')} aria-live="polite" aria-relevant="additions text">
   {!rows.length&&!taskRoom?<div className="sa-chat-welcome"><div className="sa-welcome-mark" aria-hidden="true"><BookOpen size={26}/></div><h2>{t(personalProject?'从你现在想做的事开始':'把升学目标交给 Agent')}</h2><p>{t(personalProject?'把现在的情况留下来，事情变化时调整安排，接着已有成果往前走。':'比较学校、核对要求、准备材料。在一个任务中持续推进。')}</p>{!personalProject?<div className="sa-prompts">{prompts.map(([label,prompt,Icon])=><button type="button" key={label} disabled={busy||!!pending.current} onClick={()=>{const value=(question?question+'\n\n':'')+t(prompt);if(value.length<=4000){change(value);input.current?.focus();}}}><Icon size={19}/><span>{t(label)}</span><Plus size={15}/></button>)}</div>:null}<p className="sa-small pj-muted">{t(personalProject?'当前背景、目标与下一步可以持续更正。':'可以直接说目标，不必先选好学校。')}</p></div>:null}
   {rows.map((row:any)=><article key={row.id} className="sa-turn">
    <div className="sa-user"><p dir="auto">{row.question}</p><When at={row.askedAt}/></div>
    {row.state!=='ready'&&row.state!=='queued'?<p className="sa-small pj-muted" role="status">{t(({failed:'未完成',cancelled:'已停止',unknown:'等待确认'} as Record<string,string>)[row.state]??'等待确认')}</p>:null}
    {row.agent?.receipts?.length?<details className="sa-agent-process"><summary>{t('查看执行过程')}</summary><ol>{row.agent.receipts.map((receipt:any,i:number)=><li key={i}><b>{t(AGENT_TOOL_LABELS[receipt.tool as keyof typeof AGENT_TOOL_LABELS])}</b><span>{t(receipt.status==='completed'?'工具已完成':'工具未完成')}</span>{receipt.detail?<p>{tx(receipt.detail)}</p>:null}</li>)}</ol></details>:null}
    {row.answer?<div className="sa-assistant"><b lang="en">{PRODUCT_NAME}</b><p dir="auto">{row.answer.mode==='unverified'?tx(row.answer.explanation):row.answer.explanation}</p>{row.answer.nextAction?<div className="sa-next"><b>{t('接下来可以做')}</b><p dir="auto">{row.answer.nextAction}</p></div>:null}{row.answer.checkQuestion?<p dir="auto">{row.answer.checkQuestion}</p>:null}
     {row.answer.citations?.length?<TaskEvidenceCitation key={authorizationEpoch} thread={thread} messageId={row.id}/>:null}
    </div>:row.state==='queued'?<div className="sa-assistant"><p role="status">{t(row.agent?.phase==='tool'?'正在执行工具…':row.agent?.phase==='writing'?'正在整理结果…':'正在分析你的目标…')}</p><button type="button" className="pj-btn quiet" disabled={busy} onClick={()=>void cancel(row.id)}><Square size={14}/>{t('停止')}</button></div>:null}
    {row.deliverables?.length?<section className="sa-agent-deliverables" aria-label={t('本轮交付')}>{!taskRoom?<h2>{t('本轮交付')}</h2>:null}{row.deliverables.map((draft:any,i:number)=><button className="sa-result-card" type="button" key={i} onClick={()=>preview(row.id+':'+i)}><FileText size={22}/><span><small>{kindLabel(draft.kind)}</small><b>{draft.title}</b><span>{draft.body.slice(0,100)}</span></span><span className="sa-open-result">{t(taskRoom?'打开草稿':'预览')}</span></button>)}<p className="sa-small pj-muted">{t('草稿尚未发送或提交。')}</p></section>:null}
    {row.revisionTarget&&row.revisionProposal?<section className="sa-agent-deliverables"><p>{t('本轮只交付修改建议，当前成果未改动。')}</p><button type="button" className="pj-btn" onClick={()=>preview(row.revisionTarget.messageId+':'+row.revisionTarget.index)}>{t('查看 AI 修改稿')}</button></section>:null}
    {row.message?<p className="pj-muted sa-small">{tx(row.message)}</p>:null}
   </article>)}
   <TaskHistory key={authorizationEpoch} thread={thread} onArtifact={async(id,index)=>{const a=await artifacts.locate(id,index);if(a)preview(a.key);}}/>
  </div>
  {!ready||q.data?.usageUnconfirmed||error?.code==='PROVIDER_UNAVAILABLE'||error?.code==='NETWORK'?<ServiceRecovery
   health={health} loading={!health&&!healthFailed} thread={serviceThread===null?undefined:serviceThread??thread} usageUnconfirmed={!!q.data?.usageUnconfirmed}
   serviceUnavailable={healthFailed||error?.code==='PROVIDER_UNAVAILABLE'||error?.code==='NETWORK'}
   onUsage={onBudget} onRefresh={async()=>{await Promise.all([onRefreshHealth?.(),q.reload()]);}}/>:null}
  {!ready&&health?.canManageAI&&health?.configured&&!health?.budgeted&&setup?<div className="sa-inline-setup">{setup}</div>:null}

  {!taskRoom||view==='chat'?requestFeedback:null}
  {revisionMode?<div className="sa-revision-target"><p><strong>{t('正在修改：{title}（版本 {n}）',{title:revisionMode.title,n:revisionMode.target.baseVersion})}</strong></p><p>{t('把修改要求写在对话框中即可，长稿无需复制。')}</p><button type="button" className="pj-link" disabled={busy||!!pending.current} onClick={exitRevision}>{t('退出修改模式')}</button></div>:null}
  {materialsBlocked&&taskRoom?<button type="button" className="pj-btn" onClick={openFiles}>{t(compactLabels?'资料':'本任务资料')} · {t('等待确认')}</button>:null}
  {methodsBlocked&&taskRoom?<button type="button" className="pj-btn" onClick={openMethods}>{t(compactLabels?'Skill':'Skill')} · {t('等待确认')}</button>:null}
  </div>
  <form className="sa-composer"  onSubmit={e=>{e.preventDefault();void send();}}>
   {taskRoom&&renderMethods&&taskMethod?<div className="tr-attachments"><button type="button" onClick={openMethods}><BookOpen size={14}/>{t('已启用的 Skill')} · {taskMethod.available?(taskMethod.kind==='guide'?tx(taskMethod.title):taskMethod.title):t('该版本已不可用。')}</button></div>:null}
   {taskRoom&&availableMaterials.length>0?<div className="tr-attachments" aria-label={t(compactLabels?'资料':'本任务资料')}>{availableMaterials.map(m=><button type="button" key={m.id} onClick={openFiles}><Paperclip size={14}/>{m.title}</button>)}</div>:null}
   <label htmlFor="sa-question"  className="sa-sr">{t('告诉我你的目标，或继续提问')}</label>
   <textarea dir="auto" ref={input} id="sa-question" rows={3} aria-describedby={'sa-keyboard-hint sa-question-count'+(!taskRoom||view==='chat'||view==='results'?' sa-request-feedback':'')+(!composerSaved?' sa-question-save':'')} aria-invalid={error?.code==='VALIDATION_FAILED'||undefined} aria-keyshortcuts="Control+Enter Meta+Enter" maxLength={4000} value={question} disabled={busy||!!pending.current} placeholder={t(revisionMode?'修改要求':'告诉我你的目标，或继续提问')} onChange={e=>change(e.target.value)} onBlur={()=>rememberView('composer')} onSelect={()=>rememberView('composer')} onScroll={()=>rememberView()} onKeyDown={e=>{if(taskRoom&&!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.nativeEvent.isComposing&&e.keyCode!==229&&e.nativeEvent.keyCode!==229&&!e.repeat&&!busy&&!pending.current&&e.key==='@'&&!question.trim()){e.preventDefault();openFiles();return;}if(taskRoom&&renderMethods&&!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.nativeEvent.isComposing&&e.keyCode!==229&&e.nativeEvent.keyCode!==229&&!e.repeat&&!busy&&!pending.current&&e.key==='/'&&!question.trim()){e.preventDefault();openMethods();return;}if(shouldSubmitComposer(e)){e.preventDefault();if(!busy&&(pending.current||canSend&&question.trim()))void send();}}}/>
   <div className="sa-composer-tools"><div className="tr-input-actions"><button type="button" className="pj-btn quiet" onClick={openFiles} aria-label={t(taskRoom?'添加资料':'资料与文件')} title={t('添加资料')}><Plus size={20} aria-hidden="true"/>{t(taskRoom?'添加资料':'资料与文件')}</button>{taskRoom&&renderMethods?<button type="button" className="pj-btn quiet" onClick={openMethods} title={t(compactLabels?'Skill':'Skill')}><span aria-hidden="true">/</span><span>{t(compactLabels?'Skill':'Skill')}</span></button>:null}</div><span id="sa-keyboard-hint" className="sa-small pj-muted">{t('Enter 换行，Ctrl / ⌘ + Enter 发送')}</span><div className="tr-input-send">{taskRoom&&health?.model?<span className="tr-model-label" title={t(ready?'AI 已连接':'使用与额度')}>{health.model}</span>:null}<button type="submit" className="pj-btn primary" aria-label={t(busy?'正在发送…':pending.current?'确认上次发送结果':'发送')} disabled={busy||(!pending.current&&(!canSend||!question.trim()))}>{pending.current?<span>{t('确认上次发送结果')}</span>:<><span className={taskRoom?'sa-sr':undefined}>{t(busy?'正在发送…':'发送')}</span>{taskRoom?<ArrowUp size={20} aria-hidden="true"/>:<Send size={16} aria-hidden="true"/>}</>}</button></div></div>
  </form>
  {!composerSaved?<p id="sa-question-save" role="alert" className="sa-small pj-warn">{t('此浏览器未能保存草稿，请暂时不要离开页面。')}</p>:null}
  <p id="sa-question-count" className="sa-small pj-muted tr-character-count">{t('{n} 字',{n:question.length})} / {t('{n} 字',{n:4000})}</p>
  <p className="sa-chat-footnote" hidden={taskRoom}>{t(personalProject?'草稿尚未发送或提交。':'邮件、缴费和正式出愿需你在相应系统确认；这里的对话不会替你提交。')}</p>
 </div>
 {(taskRoom||showWorkbench)?<aside id={taskRoom?'tr-results':undefined} ref={resultPane} hidden={taskRoom&&view!=='results'} tabIndex={-1} className="sa-results-pane" aria-label={t('成果工作区')}>
  {!taskRoom||view==='results'?<>
  {taskRoom?<header className="tr-results-heading"><span><FileText size={17}/>{t('成果工作区')}</span><button type="button" className="pj-btn quiet" aria-label={t('回到对话')} onClick={resumeChat}><PanelRightClose size={18}/></button></header>:null}
  {taskRoom?requestFeedback:null}
  {!taskRoom?<header className="sa-results-heading"><FolderOpen size={18}/><h2>{t('成果工作区')}</h2><span>{deliverables.length}</span></header>:null}
  {!taskRoom?<div className="sa-results-tabs" role="tablist" aria-label={t('成果工作区')}>{([['results','成果',FileText],['activity','执行',Activity],['sources','来源',BookOpen]] as const).map(([id,label,Icon])=><button type="button" role="tab" tabIndex={workTab===id?0:-1} onKeyDown={e=>{const tabs=['results','activity','sources'] as const,current=tabs.indexOf(id),next=e.key==='ArrowRight'?tabs[(current+1)%3]:e.key==='ArrowLeft'?tabs[(current+2)%3]:e.key==='Home'?'results':e.key==='End'?'sources':null;if(next){e.preventDefault();setWorkTab(next);document.getElementById('sa-tab-'+next)?.focus();}}} id={'sa-tab-'+id} aria-selected={workTab===id} aria-controls={'sa-work-'+id} key={id} onClick={()=>setWorkTab(id)}><Icon size={15}/>{t(label)}</button>)}</div>:null}
  <div ref={resultScroll} onScroll={taskRoom?()=>rememberView():undefined} className="sa-result-content" role={taskRoom?undefined:'tabpanel'} id={taskRoom?undefined:'sa-work-'+workTab} aria-labelledby={taskRoom?undefined:'sa-tab-'+workTab}>
   {taskRoom||workTab==='results'?<>{artifacts.nextOffset!=null?<button type="button" className="pj-btn quiet" disabled={artifacts.loading} onClick={()=>void artifacts.more()}>{t('加载更早成果')}</button>:null}{deliverables.length?<>{taskRoom?deliverables.length>1?<label className="tr-artifact-picker">
     <span>{t('成果列表')}</span>
     <select value={chosen?.key??''} onChange={e=>preview(e.target.value)}>
      {deliverables.map((item:any)=><option key={item.key} value={item.key}>{item.title}</option>)}
     </select>
    </label>:null:<nav className="sa-artifact-list" aria-label={t('成果列表')}>{deliverables.map((d:any)=><button type="button" key={d.key} aria-pressed={chosen?.key===d.key} onClick={()=>preview(d.key)}><FileText size={17}/><span>{d.title}<small>{kindLabel(d.kind)}</small></span></button>)}</nav>}{chosen?<div className="sa-artifact-editor"><div className="sa-artifact-title"><span>{kindLabel(chosen.kind)}</span>{taskRoom?<h2>{chosen.title}</h2>:<h3>{chosen.title}</h3>}</div>{taskRoom?saveStatus:null}<div className="sa-artifact-actions">
     <button type="button" className="pj-btn primary" disabled={!chosen.originHash||artifacts.write.busy||artifacts.write.uncertain||conflict||unresolvedWorkspaceMerge(currentEdit)||currentEdit.length>12000||(!changed&&chosen.version>0)} onClick={()=>void persist()}><Save size={15}/>{t(artifacts.write.busy?'正在保存…':'保存到账户')}</button>
     <button type="button" className="pj-btn quiet" disabled={busy||!!pending.current||changed||conflict||artifacts.write.uncertain} onClick={revise}><MessageSquare size={15}/>{t('继续修改')}</button>
     {taskRoom?<details className="tr-artifact-more">
      <summary>{t('更多功能')}</summary>
      <div>{secondaryActions}<a className="pj-btn quiet" href="#/settings/experience">{t('记录实际体验与改进反馈')}</a></div>
     </details>:secondaryActions}
    </div>{taskRoom&&notice&&notice!==t('已保存到账户')?<p className="sa-copy-notice" role="status">{notice}</p>:null}<button type="button" className="pj-link ad-preview-toggle" aria-pressed={showPreview} onClick={()=>setShowPreview(v=>!v)}>{t(showPreview?'返回编辑':'查看排版预览')}</button>{showPreview?<DeliveryPreview body={currentEdit}/>:null}<label htmlFor="sa-result-body" className="sa-sr">{t('成果正文')}</label><textarea dir="auto" ref={editor} id="sa-result-body" hidden={taskRoom&&showPreview} aria-describedby="sa-editor-status sa-editor-count sa-request-feedback" aria-invalid={conflict||undefined} maxLength={12000} value={currentEdit} onChange={e=>edit(e.target.value)} onBlur={()=>rememberView('editor')} onSelect={()=>rememberView('editor')} onScroll={()=>rememberView()}/><p id="sa-editor-count" className="sa-small pj-muted tr-character-count">{t('{n} 字',{n:currentEdit.length})} / {t('{n} 字',{n:12000})}</p>{!taskRoom?saveStatus:null}{chosen.contextCurrent===false?<p className="sa-small pj-muted">{t('当前设置已变化，这份历史成果仍可阅读和手动修改。')}</p>:null}{chosen.savedAt?<p className="sa-small pj-muted">{t('账户版本 {n}',{n:chosen.version})} · <When at={chosen.savedAt}/></p>:null}
{changed?<p className="sa-small pj-muted">{t('本机暂存仅用于恢复未保存输入，请保存到账户以便跨设备继续。')}</p>:null}
{conflict?<div className="pj-warn"><p>{t('成果已在其他页面更新，请先查看账户中的最新版本。')}</p><details><summary>{t('查看账户最新正文')}</summary><pre className="sa-version-text">{chosen.body}</pre></details><button type="button" className="pj-btn" onClick={()=>void rebase()}>{t('比较并合并两边修改')}</button></div>:null}
{historyOpen?<section className="sa-version-history"><h4>{t('版本历史')}</h4><ErrorBox error={history.error} onRetry={history.reload}/>{[...(history.data?.items??[]),...historyOlder].map((v:any)=><button type="button" className="pj-btn quiet" key={v.revision} onClick={()=>setHistoryPreview(v)}>{v.revision?t('账户版本 {n}',{n:v.revision}):t('Agent 原始草稿')} · {t(v.reason==='restore'?'恢复版本':v.reason==='manual'?'手工修改':v.reason==='ai'?'AI 修改':'初始生成')} <When at={v.savedAt}/></button>)}{(historyOffset===undefined?history.data?.nextOffset:historyOffset)!=null?<button type="button" className="pj-btn" onClick={()=>void moreHistory()}>{t('加载更早版本')}</button>:null}{historyPreview?<div><p>{t('正在预览历史版本，不会改动当前正文。')}</p><textarea dir="auto" aria-label={t('历史版本正文')} readOnly value={historyPreview.body}/><button type="button" className="pj-btn" disabled={artifacts.write.busy||artifacts.write.uncertain||changed} onClick={()=>void persist(historyPreview)}>{t('恢复为新版本')}</button>{changed?<p>{t('请先保存当前修改，再恢复历史版本。')}</p>:null}<WorkspaceFileDownload thread={thread} artifact={chosen} version={historyPreview} dirty={()=>dirtyRef.current} blocked={changed||artifacts.write.busy||artifacts.write.uncertain}/><button type="button" className="pj-btn quiet" onClick={()=>setHistoryPreview(null)}>{t('关闭预览')}</button></div>:null}</section>:null}
<DeliveryReview body={currentEdit} kind={chosen.kind} urls={sources.map((s:any)=>s.url)}/><WorkspaceFileDownload thread={thread} artifact={chosen} dirty={()=>dirtyRef.current} blocked={changed||artifacts.write.busy||artifacts.write.uncertain}/>{!taskRoom?<a className="pj-btn quiet" href="#/settings/experience">{t('记录实际体验与改进反馈')}</a>:null}<ArtifactProposals key={authorizationEpoch} thread={thread} artifact={chosen} signal={rows.map((r:any)=>r.id+':'+r.state).join('|')} blocked={changed||artifacts.write.busy||artifacts.write.uncertain||conflict} onAccept={async p=>{await persist(undefined,p);}}/><p className="sa-small pj-muted">{t('草稿尚未发送或提交。')}</p>{!taskRoom&&notice&&notice!==t('已保存到账户')?<p className="sa-copy-notice" role="status">{notice}</p>:null}</div>:null}</>:<div className="sa-results-empty"><FileText size={34}/><h3>{t(taskRoom?'成果':'让想法变成可用的成果')}</h3><p role="status">{t(q.error||artifacts.error?'暂时无法读取成果，已有输入仍保留。':q.loading&&!q.data?'正在读取账户中的成果…':queued?'还在处理，完成后成果会出现在这里。':['failed','cancelled','unknown'].includes(rows.at(-1)?.state)?'这一轮尚未交付成果，任务记录仍保留。可以回到对话核对状态并继续。':rows.length?'本轮没有生成可编辑成果。':'写下要完成的工作，生成后可以在这里编辑、保存和导出。')}</p>{q.error||artifacts.error?<button type="button" className="pj-btn" onClick={()=>void Promise.all([q.reload(),artifacts.reload()])}>{t('重新载入')}</button>:null}{taskRoom?<button type="button" className="pj-btn" onClick={resumeChat}>{t('回到对话')}</button>:null}<ul><li>{t('在这里预览和编辑正文')}</li><li>{t('复制、下载，或继续让 Agent 修改')}</li><li>{t('AI 修改建议')} · {t('版本历史')}</li><li>{t('下载 Word')} · {t('下载 PDF')} · {t('下载 Excel')}</li></ul></div>}</>:null}
   {taskRoom?<details className="tr-result-detail">
    <summary><Activity size={16} aria-hidden="true"/>{t('查看执行过程')}</summary>
    {activityPanel()}
   </details>:workTab==='activity'?activityPanel():null}
   {taskRoom?<details className="tr-result-detail">
    <summary><BookOpen size={16} aria-hidden="true"/>{t('查看依据')}</summary>
    {sourcesPanel()}
   </details>:workTab==='sources'?sourcesPanel():null}
  </div>
  </>:null}
 </aside>:null}
 </section>;
}
