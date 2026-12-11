'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {ArrowLeft,Check,FileText,FolderOpen,Paperclip,Upload,X} from 'lucide-react';
import {currentLang,t,tx,keep} from '../poju/poju-i18n';
import {TASK_MATERIAL_LIMIT,TASK_MATERIAL_EXCERPT_LIMIT,taskMaterialProblem,taskMaterialSourceProblem,taskMaterialUsageSchema,type TaskMaterialRef} from '../../lib/unified/task-materials';
import {localDraftScope,currentProduct,newKey,ownMaterials,u,uploadFile,readStoredPdf,useU,type UploadState,type UError} from './u-api';
import {ErrorBox,Loading,When} from './u-kit';
import {withMedia,MEDIA_ACCEPT} from './u-media';
import {extractUpload,UPLOAD_ACCEPT,UrlImport} from './u-shell';
import {TaskSourceStatus} from './u-task-evidence';
import {useShelfWrite} from './u-shelf-write';
import './u-task-materials.css';

type Choice=TaskMaterialRef&{title:string};
type LibraryMaterial=Choice&{
 license:string;mime?:string;originalMissing?:boolean;
 origin?:string|null;
 parse:{state:string;chars?:number|null;error?:string|null;truncated?:boolean};
};
type Attachment=Choice&{available:boolean;reason?:string|null};
type Attachments={version:number;materials:Attachment[]};
type UploadReceipt={key:string;materialId?:string};
const busyStates=new Set(['queued','parsing']);
const resumableStates=new Set(['queued','parsing','parsed','failed']);
const MATERIAL_SOURCES=[['own_work','我自己写的'],['licensed','有许可协议'],['permission_granted','已获作者或权利人授权'],['public','公开来源'],['unknown','使用权尚不确定']] as const;

function receiptError(){
 return new Error(t('本机无法保留恢复记录，未发送创建请求。'));
}
function saveReceipt(slot:string,receipt:UploadReceipt){
 try{
  const raw=JSON.stringify(receipt);
  localStorage.setItem(slot,raw);
  if(localStorage.getItem(slot)!==raw)throw receiptError();
 }catch{throw receiptError();}
}

// Remember only the operation key and material ID. The matching file must be selected again
// after a reload. Its contents and the short-lived upload token stay out of browser storage.
async function uploadTaskFile(file:File,license:string):Promise<string>{
 const taskScope=()=>localDraftScope('task-file-upload',currentProduct()??'workspace');
 const scope=taskScope(),check=()=>{if(scope.includes(':unselected:')||scope!==taskScope())throw receiptError();};
 check();
 const limit=/\.(mp4|mov|webm|m4a|mp3|wav)$/i.test(file.name)?25:/\.(pdf|docx)$/i.test(file.name)?2:8;
 if(file.size>limit*1024*1024)throw new Error(t('文件超过 {n} MiB 上限。',{n:limit}));
 const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 check();
 const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 const slot=scope+':'+license+':'+hash+':'+encodeURIComponent(file.name);
 let receipt:UploadReceipt;
 try{
  const raw=localStorage.getItem(slot);
  receipt=raw===null?{key:newKey()}:JSON.parse(raw);
  if(typeof receipt?.key!=='string'||!/^[-\w]{8,100}$/.test(receipt.key)||receipt.materialId!==undefined&&typeof receipt.materialId!=='string')throw receiptError();
 }catch{throw receiptError();}
 saveReceipt(slot,receipt);
 if(receipt.materialId){
  const {material}=await u<{material:LibraryMaterial}>('GET','/materials/'+encodeURIComponent(receipt.materialId));
  check();
  if(material.license!==license)throw new Error(t('来源声明与资料库记录不一致，请按真实来源重新确认。'));
  if(resumableStates.has(material.parse.state)){
   localStorage.removeItem(slot);
   return material.id;
  }
 }
 const state:UploadState={key:receipt.key};
 try{
  await uploadFile(file,license,withMedia(extractUpload),state,id=>saveReceipt(slot,{key:receipt.key,materialId:id}));
 }catch(e){
  if((e as UError).sourceText?.message===keep('上传地址已过期，请重新选择文件。'))localStorage.removeItem(slot);
  throw e;
 }
 check();
 if(!state.materialId)throw receiptError();
 localStorage.removeItem(slot);
 return state.materialId;
}

type PickerProps={
 selectedIds:string[];
 onSelect:(choice:Choice)=>void;
 disabled?:boolean;
 onBusyChange?:(busy:boolean)=>void;
};
export function TaskMaterialPicker({selectedIds,onSelect,disabled=false,onBusyChange}:PickerProps){

 const [source,setSource]=useState<'file'|'text'|'library'|'url'>('file');
 const [pasteTitle,setPasteTitle]=useState(''),[pasteBody,setPasteBody]=useState('');
 const [file,setFile]=useState<File|null>(null),[files,setFiles]=useState<File[]>([]),[batch,setBatch]=useState<{name:string;id?:string;error?:string}[]>([]),[declaredSource,setDeclaredSource]=useState('unknown'),[uploading,setUploading]=useState(false),[urlBusy,setUrlBusy]=useState(false);
 const [freshId,setFreshId]=useState(''),[error,setError]=useState<Error|null>(null);
 const [candidate,setCandidate]=useState<LibraryMaterial|null>(null),[purpose,setPurpose]=useState(''),[permissionBasis,setPermissionBasis]=useState(''),[allowAI,setAllowAI]=useState(false);
 const [search,setSearch]=useState(''),[pages,setPages]=useState<string[]>([]);
 const library=useU<{materials:LibraryMaterial[];total:number;nextCursor:string|null}>('/materials?page=1&q='+encodeURIComponent(search.trim())+(pages.length?'&cursor='+encodeURIComponent(pages.at(-1)!):''));
 const input=useRef<HTMLInputElement>(null),searchId=useId(),errorId=useId(),scopeHint=useId(),uploadLock=useRef(false),alive=useRef(true);
 const purposeInput=useRef<HTMLInputElement>(null),candidateOpener=useRef<HTMLElement|null>(null);
 const libraryButton=useRef<HTMLButtonElement>(null);
 const notify=useRef(onBusyChange);
 useEffect(()=>{notify.current=onBusyChange;},[onBusyChange]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;if(uploadLock.current)notify.current?.(false);};},[]);
 const all=library.error?[]:ownMaterials(library.data?.materials??[]);
 const fresh=all.find(m=>m.id===freshId);
 const pending=all.some(m=>busyStates.has(m.parse.state));
 const reload=library.reload;
 useEffect(()=>{
  if(!pending)return;
  let timer:ReturnType<typeof setTimeout>,stopped=false,attempt=0;
  const refresh=async()=>{await reload();if(!stopped&&++attempt<24)timer=setTimeout(refresh,2500);};
  timer=setTimeout(refresh,1500);
  return()=>{stopped=true;clearTimeout(timer);};
 },[pending,reload,freshId]);
 const eligible=all.filter(m=>!selectedIds.includes(m.id));
 const matches=eligible;
 const shown=fresh&&matches.includes(fresh)?[fresh,...matches.filter(m=>m.id!==fresh.id)]:matches;
 const locked=disabled||uploading||urlBusy||selectedIds.length>=TASK_MATERIAL_LIMIT;
 const previousUrlBusy=useRef(false);useEffect(()=>{if(previousUrlBusy.current!==urlBusy){previousUrlBusy.current=urlBusy;notify.current?.(uploading||urlBusy);}},[urlBusy,uploading]);
 const hasInput=source==='text'?!!pasteBody.trim():source==='file'&&!!file;
 const selectSource=(next:'file'|'text'|'library'|'url')=>{
  if(next===source||uploadLock.current||urlBusy)return;
  setSource(next);setDeclaredSource('unknown');setError(null);
 };
 const upload=async()=>{
  if(!hasInput||declaredSource==='unknown'||locked||uploadLock.current)return;
  const initiator=typeof document==='undefined'?null:document.activeElement;
  uploadLock.current=true;setUploading(true);notify.current?.(true);setError(null);
  try{
   const name=pasteTitle.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/\.txt$/i,'')||t('粘贴文字');
   const materialFile=source==='text'?new File([pasteBody],name+'.txt',{type:'text/plain;charset=utf-8'}):file;
   if(!materialFile)return;
   let id='';const failed:File[]=[],results:{name:string;id?:string;error?:string}[]=source==='file'?batch.filter(v=>!!v.id):[];for(const item of source==='file'&&files.length?files:[materialFile]){try{id=await uploadTaskFile(item,declaredSource);results.push({name:item.name,id});}catch(e){failed.push(item);results.push({name:item.name,error:e instanceof Error?e.message:t('失败')});}if(alive.current)setBatch([...results]);}if(failed.length){setFiles(failed);setFile(failed[0]);await reload();return;}
   if(!alive.current)return;
   setFreshId(id);setDeclaredSource('unknown');setSearch('');setPages([]);setSource('library');
   if(source==='text'){setPasteTitle('');setPasteBody('');}
   else{setFile(null);setFiles([]);if(input.current)input.current.value='';}
   await reload();
   if(alive.current&&(typeof document==='undefined'||document.activeElement===initiator||document.activeElement===document.body||document.activeElement?.isConnected===false))libraryButton.current?.focus();
  }catch(e){if(alive.current)setError(e as Error);}
  finally{uploadLock.current=false;if(alive.current){setUploading(false);notify.current?.(false);}}
 };
 const choose=(material:LibraryMaterial)=>{candidateOpener.current=typeof document==='undefined'?null:document.activeElement as HTMLElement|null;setCandidate(material);setPurpose('');setPermissionBasis(material.license==='own_work'?t('本人创作，有权供本任务处理。'):'');setAllowAI(false);setError(null);};
 useEffect(()=>{if(candidate&&(typeof document==='undefined'||document.activeElement===candidateOpener.current||document.activeElement===document.body))purposeInput.current?.focus();},[candidate?.id]);
 const cancelCandidate=()=>{setCandidate(null);if(candidateOpener.current?.isConnected!==false)candidateOpener.current?.focus?.();};
 const usage=taskMaterialUsageSchema.safeParse({source:candidate?.license,allowAI,scope:'current_task',purpose,permissionBasis});
 const confirm=()=>{
  if(!candidate||locked||!usage.success)return;
  const problem=taskMaterialProblem(candidate,usage.data);if(problem){setError(new Error(t(problem)));return;}
  onSelect({id:candidate.id,title:candidate.title,version:candidate.version,usage:usage.data});setCandidate(null);setAllowAI(false);
 };
 return <div className="tm-picker">
  <div className="tm-source-modes" role="group" aria-label={t('添加资料')}>
    <button data-task-focus type="button" className="pj-btn quiet" disabled={locked} aria-pressed={source==='file'} onClick={()=>selectSource('file')}><Upload size={16} aria-hidden="true"/>{t('上传文件')}</button>
    <button type="button" className="pj-btn quiet" disabled={locked} aria-pressed={source==='text'} onClick={()=>selectSource('text')}><FileText size={16} aria-hidden="true"/>{t('粘贴文字')}</button>
    <button ref={libraryButton} type="button" className="pj-btn quiet" aria-disabled={uploading} aria-pressed={source==='library'} onClick={()=>selectSource('library')}><FolderOpen size={16} aria-hidden="true"/>{t('从资料库选择')}</button>
  </div>
  <button type="button" className="pj-btn quiet" disabled={locked} aria-pressed={source==='url'} onClick={()=>selectSource('url')}>{t('导入网址')}</button>
  <p className="tm-hint">{t('最多可用 {n} 份资料，每份最多读取前 {chars} 个字符。',{n:TASK_MATERIAL_LIMIT,chars:TASK_MATERIAL_EXCERPT_LIMIT.toLocaleString(currentLang())})}</p>
  <div className="tm-upload" hidden={source==='library'||source==='url'}>
   <input ref={input} multiple hidden={source!=='file'} type="file" aria-describedby={errorId} aria-label={t('上传文件')} accept={UPLOAD_ACCEPT+','+MEDIA_ACCEPT} disabled={locked}
    onChange={e=>{setFiles(Array.from(e.currentTarget.files??[]));setFile(e.currentTarget.files?.[0]??null);setBatch([]);setDeclaredSource('unknown');setError(null);}}/>
   <div className="tm-text-fields" hidden={source!=='text'}>
    <label className="tm-field">{t('标题')}<input aria-describedby={errorId} maxLength={100} value={pasteTitle} disabled={locked} onChange={e=>setPasteTitle(e.currentTarget.value)}/></label>
    <label className="tm-field">{t('正文')}<textarea aria-describedby={errorId} rows={5} value={pasteBody} disabled={locked} onChange={e=>{setPasteBody(e.currentTarget.value);setDeclaredSource('unknown');setError(null);}}/></label>
   </div>
   {hasInput?<div className="tm-file-options">
    {source==='file'&&file&&/\.(pdf|png|jpe?g|webp|mp4|mov|webm|m4a|mp3|wav)$/i.test(file.name)?<p className="tm-hint">{t('图片、扫描页、视频画面和录音要调用模型读取，按「用量与预算」里的价格计费，每一步先按最高可能费用预留；读不出的部分会写在这里，可以补上。')}</p>:null}
    <label className="tm-field">{t('资料来源声明')}<select aria-describedby={errorId} value={declaredSource} disabled={locked} onChange={e=>setDeclaredSource(e.target.value)}>{MATERIAL_SOURCES.map(([value,label])=><option key={value} value={value}>{t(label)}</option>)}</select></label>
    <p className="tm-hint">{t('请按真实来源声明。非本人资料须先确认许可允许上传、解析和 AI 处理；公开可见不等于获准使用。采用时还需确认本任务用途。')}</p>
    <button type="button" className="pj-btn primary" disabled={locked||declaredSource==='unknown'} onClick={()=>void upload()}>{t(uploading?'正在上传…':source==='text'?'保存到资料库':'上传')}</button>
   </div>:null}
  </div>
  {batch.length?<ul>{batch.map((v,i)=><li key={i}>{v.name} · {v.error??t('已上传，正在后台解析。')}</li>)}</ul>:null}
  {source==='url'?<div><label>{t('资料来源声明')}<select value={declaredSource} disabled={locked} onChange={e=>setDeclaredSource(e.target.value)}>{MATERIAL_SOURCES.map(([v,label])=><option key={v} value={v}>{t(label)}</option>)}</select></label>{declaredSource!=='unknown'?<UrlImport license={declaredSource} disabled={disabled} onBusyChange={setUrlBusy} onDone={()=>{void reload();setSource('library');}} onImported={id=>{setFreshId(id);setSearch('');setPages([]);}}/>:null}</div>:null}
  <div className="tm-library-pane" hidden={source!=='library'}>
  <div className="tm-list-head"><strong>{t('我的资料')}</strong><button type="button" className="pj-link" disabled={library.loading} onClick={()=>void reload()}>{t('刷新资料')}</button></div>
  {true?<label className="tm-search" htmlFor={searchId}>{t('搜索我的资料')}<input id={searchId} type="search" value={search} maxLength={160} onChange={e=>{setSearch(e.currentTarget.value);setPages([]);}}/></label>:null}
  <ErrorBox error={library.error} onRetry={reload}/>
  {!library.data&&!library.error?<Loading/>:null}
  {fresh&&!selectedIds.includes(fresh.id)&&fresh.parse.state!=='parsed'?<p role="status" className="tm-hint">{fresh.title} · {fresh.parse.state==='failed'?tx(fresh.parse.error??'失败'):t('正在读取正文…')}</p>:null}
  {fresh?.parse.state==='parsed'&&!selectedIds.includes(fresh.id)?<p role="status" className="tm-hint">{(fresh.parse.chars??0)>0?t('解析完成后，选择文件供当前任务使用。'):t('没有从这个文件里读到文字。')}</p>:null}
  {library.data&&!shown.length?<p className="tm-hint">{t('暂时没有其他资料。')}</p>:null}
  {shown.length?<ul className="tm-choices">{shown.map(m=><li key={m.id}>
   <div className="tm-file"><FileText size={17}/><div><span>{m.title}</span><small>{t('版本 {n}',{n:m.version})} · {t(MATERIAL_SOURCES.find(([value])=>value===m.license)?.[1]??'使用权尚不确定')}{taskMaterialSourceProblem(m)?' · '+t(taskMaterialSourceProblem(m)!):''}</small></div></div>
   <RetryMaterial material={m} onDone={reload}/><button type="button" className={"pj-btn "+(m.id===freshId?"primary":"quiet")} disabled={locked||!!taskMaterialSourceProblem(m)} aria-label={t('确认用途并采用')+' · '+m.title} onClick={()=>choose(m)}>{t('确认用途并采用')}</button>
  </li>)}</ul>:null}
  <nav className="co-actions" aria-label={t('翻页')}><button type="button" className="pj-btn quiet" disabled={!pages.length||library.loading} onClick={()=>setPages(pages.slice(0,-1))}>{t('上一页')}</button><span>{pages.length+1} · {library.error?'—':library.data?.total??'—'}</span><button type="button" className="pj-btn quiet" disabled={!library.data?.nextCursor||!!library.error||library.loading} onClick={()=>library.data?.nextCursor&&setPages([...pages,library.data.nextCursor])}>{t('下一页')}</button></nav>
  {candidate?<section className="tm-text-fields" aria-label={t('本任务使用范围')} aria-describedby={scopeHint} onKeyDown={e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!e.nativeEvent.isComposing&&e.keyCode!==229&&e.nativeEvent.keyCode!==229){e.preventDefault();e.stopPropagation();if(!locked)cancelCandidate();}}}>
   <strong>{candidate.title}</strong>
   <p id={scopeHint} className="tm-hint">{t('范围仅限当前任务内的分析、生成和引用；不授予公开、转售或训练模型的许可。')}</p>
   <label className="tm-field">{t('本任务用途')}<input ref={purposeInput} aria-describedby={scopeHint+' '+errorId} maxLength={300} value={purpose} disabled={locked} placeholder={t('例如：分析讲义并整理本次学习提纲')} onChange={e=>{setPurpose(e.target.value);setAllowAI(false);}}/></label>
   <label className="tm-field">{t('许可依据与限制')}<textarea aria-describedby={scopeHint+' '+errorId} rows={3} maxLength={800} value={permissionBasis} disabled={locked} placeholder={t('写明许可协议、授权人或公开使用条款，以及允许 AI 处理的用途和限制。')} onChange={e=>{setPermissionBasis(e.target.value);setAllowAI(false);}}/></label>
   <label className="tm-own"><input type="checkbox" checked={allowAI} disabled={locked} onChange={e=>setAllowAI(e.target.checked)}/>{t('我确认有权允许 AI 按上述用途处理所选版本，并在当前任务中生成和引用内容。')}</label>
   <div className="tm-file-options"><button type="button" className="pj-btn primary" disabled={locked||!usage.success} onClick={confirm}>{t('允许并用于此任务')}</button><button type="button" className="pj-btn quiet" disabled={locked} onClick={cancelCandidate}>{t('取消')}</button></div>
  </section>:null}
  </div>
  <div id={errorId}><ErrorBox error={error}/></div>
 </div>;
}

type MaterialsProps={
 onSourceReview?:(messageId:string)=>void;onLocateSourceArtifact?:(messageId:string,index:number)=>void;contextRevision?:number;thread:string;subject:string|null;readSources:{id:string;title:string;url:string;fetchedAt:string;partial:boolean}[]|null;
 limitedSources:boolean;sourceError:UError|null;retrySources:()=>void;onClose:()=>void;onChanged?:()=>void;onBlockedChange?:(blocked:boolean)=>void;returnLabel?:string;
};
export function TaskMaterials({thread,subject,readSources,limitedSources,sourceError,retrySources,onClose,onChanged,onBlockedChange,returnLabel,onSourceReview,onLocateSourceArtifact,contextRevision=0}:MaterialsProps){
 const path='/workspace/conversations/'+encodeURIComponent(thread)+'/materials';
 const saved=useU<Attachments>(path,[contextRevision]),write=useShelfWrite('task-materials:'+thread);
 const [uploading,setUploading]=useState(false),[urlBusy,setUrlBusy]=useState(false);
 const headingId=useId(),returnButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{onBlockedChange?.(write.busy||write.uncertain);},[onBlockedChange,write.busy,write.uncertain]);
 const current=saved.error?[]:saved.data?.materials??[],locked=write.busy||write.uncertain||uploading||saved.loading||!!saved.error;
 const change=async(action?:'attach'|'detach'|'replace',material?:Choice)=>{
  if(action&&(!saved.data||!material||locked))return;
  const initiator=typeof document==='undefined'?null:document.activeElement;
  const result=await write.run(action&&material?{method:'POST',path,body:{
   version:saved.data!.version,action,materialId:material.id,...(action!=='detach'?{materialVersion:material.version,...(material.usage?{usage:material.usage}:{})}:{}),
  }}:undefined);
  await saved.reload();
  if(result){
   onChanged?.();
   if(action==='attach'&&(typeof document==='undefined'||document.activeElement===initiator||document.activeElement===document.body||document.activeElement?.isConnected===false))returnButton.current?.focus();
  }
 };
 return <section className="tm-panel" aria-labelledby={headingId} onKeyDown={e=>{if(e.key==='Escape'&&!e.nativeEvent.isComposing&&e.keyCode!==229&&(uploading||write.busy)){e.preventDefault();e.stopPropagation();}}}>
  <div className="tm-heading"><h2 id={headingId} tabIndex={-1}><Paperclip size={21}/>{t('本任务资料')}</h2>
   <button ref={returnButton} type="button" className="pj-btn quiet" disabled={uploading||write.busy} onClick={onClose}><ArrowLeft size={16} aria-hidden="true"/>{returnLabel??t('回到对话')}</button></div>
  {subject?<div className="tr-task-object"><strong>{t('任务对象')}</strong><span>{subject}</span></div>:null}
  <div className="tm-section-label"><h3 className="tr-subheading">{t('我的资料')}</h3>{saved.data&&!saved.error?<span>{current.length} / {TASK_MATERIAL_LIMIT}</span>:null}</div>
  <p className="tm-hint">{t('只按已确认用途允许 AI 在当前任务中分析、生成和引用所选版本；公开来源也需有适用许可。移除会撤回本任务使用权。')}</p>
  <ErrorBox error={saved.error} onRetry={saved.reload}/>
  {!saved.data&&!saved.error?<Loading/>:null}
  {current.length?<ul className="tm-chosen" aria-live="polite">{current.map(m=><li key={m.id}>
   <div className="tm-file">{m.available?<Check size={17}/>:<FileText size={17}/>}<div><b>{m.title||t('资料')}</b>
    <small>{m.available?t('版本 {n}',{n:m.version}):t(m.reason??'资料已不可用，原文不再展示。')}</small>{m.usage?<small>{t('本任务用途')}：{m.usage.purpose}</small>:null}</div></div>
   <button type="button" className="pj-btn quiet" disabled={locked} aria-label={t('从任务中移除')+' · '+m.title} onClick={()=>void change('detach',m)}><X size={15}/>{t('从任务中移除')}</button>
  </li>)}</ul>:null}
  <ErrorBox error={write.error}/>
  {write.uncertain?<div role="status"><p>{t('上次保存结果尚未确认，请先确认原请求。')}</p><button type="button" className="pj-btn" disabled={write.busy} onClick={()=>void change()}>{t('确认上次保存结果')}</button></div>:null}
  <TaskMaterialPicker selectedIds={current.filter(m=>m.available).map(m=>m.id)} disabled={!saved.data||write.busy||write.uncertain||!!saved.error} onBusyChange={setUploading} onSelect={m=>void change(current.some(x=>x.id===m.id)?'replace':'attach',m)}/>
  <TaskSourceStatus thread={thread} revision={saved.data?.version??contextRevision} onReview={onSourceReview} onLocate={onLocateSourceArtifact}/>
  <section className="tr-read-sources"><h3 className="tr-subheading">{t('本任务读取的来源')}</h3>
   {sourceError?<ErrorBox error={sourceError} onRetry={retrySources}/>:readSources===null?<Loading/>:readSources.length?<ul>{readSources.map(s=><li key={s.url}>
    <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a><small>{new URL(s.url).hostname} · <When at={s.fetchedAt}/>{s.partial?' · '+t('已读取部分原文'):''}</small>
   </li>)}</ul>:<p className="tm-hint">{t('尚无已读取的来源。')}</p>}
   {limitedSources?<p className="tm-hint">{t('仅显示最近 50 条对话中的来源。')}</p>:null}
  </section>
 </section>;
}

function RetryMaterial({material:m,onDone}:{material:LibraryMaterial;onDone:()=>Promise<void>}){
 const write=useShelfWrite('material-reparse:'+m.id),[error,setError]=useState<UError|null>(null);if(m.originalMissing||!['failed','uploaded'].includes(m.parse.state))return null;
 const retry=async()=>{let result;if(write.uncertain)result=await write.run();else if(m.mime==='application/pdf'||m.mime?.includes('wordprocessingml'))result=await readStoredPdf(m,withMedia(extractUpload),newKey(),body=>write.run({method:'POST',path:'/materials/'+m.id+'/process',body}));else result=await write.run({method:'POST',path:'/materials/'+m.id+'/process',body:{}});if(result)await onDone();};
 return <div><button type="button" className="pj-btn quiet" disabled={write.busy} onClick={()=>{setError(null);void retry().catch(e=>setError(e as UError));}}>{t(write.uncertain?'确认上次操作结果':'重新解析')}</button><ErrorBox error={error??write.error}/></div>;
}
