'use client';

import {useEffect,useRef,useState} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU,newKey,uploadFile,importFromUrl,ownMaterials,type UError,type UploadState,type UrlImportState} from '../unified/u-api';
import {ErrorBox,Loading} from '../unified/u-kit';
import {GithubImport,ImportPreview} from '../unified/u-studio';
import {Finder,type JapanRefKind} from '../unified/u-japan';
import {extractUpload,UPLOAD_ACCEPT} from '../unified/u-shell';
import {creationScope,stillCreationScope,loadCreation,persistCreation,clearCreation,freezeJSON,freezeZIP,checkCreation,sendCreation,reselectZIP,uncertainCreation,type PendingCreation} from './creator-creation-recovery';
import {extractPdfDocument} from '../../lib/file-text';

type Material={id:string;title:string;license:string;mime:string;parse:{state:string;chars:number|null;truncated:boolean;error?:string|null};source?:{url:string}|null};
export type CreatedSkill={skillId:string;preview?:any};
type Entry={id:string;label:string;kind:'file'|'url'|'stored';file?:File;url?:string;license:string;upload:UploadState;urlState:UrlImportState;stage:'uploading'|'reading'|'ready'|'failed';material?:Material;text?:string;error?:UError};
type ExistingSkill={id:string;title:string;state:string;latestVersion:unknown};
const invalid=(message:string)=>Object.assign(new Error(tx(message)),{code:'INVALID_FILE',next:'',status:400,sourceText:{message,next:''}}) as UError;
const asError=(error:unknown)=>error instanceof Error?('code' in error?error as UError:invalid(error.message)):invalid('导入没有完成，已保存的内容仍在。');
const LICENSES=()=>[['own_work',t('我自己写的')],['licensed',t('有许可')],['permission_granted',t('已得到授权')],['public',t('公开资料')],['unknown',t('不确定')]];

/** Material first: upload/read/inspect, then create one private draft with the selected sources. All requests retain
 * their operation key after an uncertain answer. Ordinary JSON is a source; it is never guessed to be a Skill. */
export function CreatorIntake({skills,onDone,onOpen}:{skills:ExistingSkill[];onDone:(result:CreatedSkill)=>void;onOpen:(id:string)=>void}){
 const [mode,setMode]=useState<'materials'|'reuse'|'blank'>('materials');
 const [source,setSource]=useState<'file'|'text'|'url'>('file');
 const [reuse,setReuse]=useState<'catalogue'|'mine'|'package'|'github'>('catalogue');
 const [title,setTitle]=useState(''),[license,setLicense]=useState('unknown');
 const [text,setText]=useState(''),[url,setUrl]=useState(''),[filter,setFilter]=useState('');
 const [entries,setEntries]=useState<Entry[]>([]),[error,setError]=useState<UError|null>(null),[busy,setBusy]=useState(false),[drag,setDrag]=useState(false);
 const [pending,setPending]=useState<PendingCreation|null>(null),[checkedMissing,setCheckedMissing]=useState(false),[storageBlocked,setStorageBlocked]=useState(false);
 const pendingRef=useRef<PendingCreation|null>(null),scope=creationScope(),scopeRef=useRef(scope);
 const current=useRef(entries);current.current=entries;
 const mounted=useRef(true),running=useRef(new Set<string>()),locked=useRef(false);
 const fileRef=useRef<HTMLInputElement>(null),packageRef=useRef<HTMLInputElement>(null);
 const shelf=useU<{materials:Material[]}>('/materials');
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{scopeRef.current=scope;setCheckedMissing(false);try{const old=loadCreation(scope);pendingRef.current=old;setPending(old);setStorageBlocked(false);}catch{pendingRef.current=null;setPending(null);setStorageBlocked(true);setError(invalid('无法读取本机创建恢复记录，请先处理原操作；没有自动重发。'));}},[scope]);
 const currentScope=(captured:string)=>mounted.current&&stillCreationScope(captured);
 const boundPending=(captured:string)=>scopeRef.current===captured?pendingRef.current:null;
 const resolveLocal=(captured:string,p:PendingCreation)=>{clearCreation(captured,p);const next=loadCreation(captured);pendingRef.current=next;setPending(next);setCheckedMissing(false);};
 const success=(captured:string,p:PendingCreation,result:CreatedSkill)=>{if(!currentScope(captured))return;try{resolveLocal(captured,p);}catch{setStorageBlocked(true);setError(invalid('创建已确认，但本机恢复记录未清除。'));}onDone(result);setEntries([]);setTitle('');void shelf.reload();};
 const dispatch=async(captured:string,p:PendingCreation,raw?:Uint8Array)=>{if(!currentScope(captured))return;try{success(captured,p,await sendCreation(p,raw,captured) as CreatedSkill);}catch(err){if(!currentScope(captured))return;const e=asError(err);setError(e);setCheckedMissing(false);if(!uncertainCreation(e))try{resolveLocal(captured,p);}catch{setStorageBlocked(true);setError(invalid('无法清除本机恢复记录，请先确认原操作。'));}}};
 const request=async(prepare:()=>Promise<PendingCreation|{pending:PendingCreation;raw:Uint8Array}>)=>{if(locked.current||pendingRef.current||storageBlocked)return;locked.current=true;setBusy(true);setError(null);const captured=creationScope();try{if(loadCreation(captured)){setError(invalid('请先确认上次创建的结果，再创建另一份草稿。'));return;}const result=await prepare(),p='pending'in result?result.pending:result,raw='pending'in result?result.raw:undefined;if(!currentScope(captured))return;try{persistCreation(captured,p);}catch{setStorageBlocked(true);throw invalid('本机无法保留恢复记录，未发送创建请求。');}pendingRef.current=p;setPending(p);setCheckedMissing(false);await dispatch(captured,p,raw);}catch(err){if(currentScope(captured))setError(asError(err));}finally{locked.current=false;if(currentScope(captured))setBusy(false);}};
 const confirmPrevious=async()=>{const captured=creationScope(),p=boundPending(captured);if(locked.current||!p)return;locked.current=true;setBusy(true);setError(null);setCheckedMissing(false);try{const result=await checkCreation(p);if(!currentScope(captured))return;if(result.state==='not_found'){setCheckedMissing(true);setError(invalid('目前未找到已提交回执。原请求仍可能在处理中；可手动以原操作重发。'));}else if(result.available)success(captured,p,{skillId:result.skillId});else{try{resolveLocal(captured,p);}catch{setStorageBlocked(true);}setError(invalid('原操作已提交，但原草稿目前不可用；没有重新创建。'));}}catch(err){if(currentScope(captured))setError(asError(err));}finally{locked.current=false;if(currentScope(captured))setBusy(false);}};
 const resendPrevious=async(file?:File)=>{const captured=creationScope(),p=boundPending(captured);if(locked.current||!p||!checkedMissing||storageBlocked)return;locked.current=true;setBusy(true);setError(null);try{persistCreation(captured,p);const raw=p.kind==='zip'?file?await reselectZIP(p,file):undefined:undefined;if(p.kind==='zip'&&!raw)throw invalid('请重新选择原 ZIP 文件，没有重发。');if(currentScope(captured))await dispatch(captured,p,raw);}catch(err){if(currentScope(captured))setError(asError(err));}finally{locked.current=false;if(currentScope(captured))setBusy(false);}};
 const update=(id:string,patch:Partial<Entry>)=>{if(mounted.current)setEntries(all=>all.map(entry=>entry.id===id?{...entry,...patch}:entry));};
 const read=async(entry:Entry)=>{
  if(running.current.has(entry.id))return;
  running.current.add(entry.id);update(entry.id,{stage:'uploading',error:undefined});
  try{
   // The PDF reader here follows the same 8 MiB / 150-page contract as linked PDFs. Word uses the existing local reader.
   const extract=async(file:File)=>{
    if(!/\.pdf$/i.test(file.name))return extractUpload(file);
    let pdf:Awaited<ReturnType<typeof extractPdfDocument>>;
    try{pdf=await extractPdfDocument(new Uint8Array(await file.arrayBuffer()),{maxBytes:8*1024*1024,maxPages:150,maxText:200000});}
    catch(error){if(error instanceof Error&&/原文件没有上传/.test(error.message))throw invalid('原文件已保存，但没有读出 PDF 正文。请确认文件能正常打开，或改用文字版 PDF。');throw error;}
    let text='';const pages:{page:number;start:number}[]=[];
    for(const page of pdf.pages){pages.push({page:page.page,start:text.length});text+=page.text+'\n';}
    if(!text.trim())throw invalid('这个 PDF 没有可读取的文字。请换文字版 PDF，或粘贴你有权使用的正文。');
    const skipped=pdf.pages.filter(page=>page.status!=='text').map(page=>page.page);
    return{text,pages,truncated:skipped.length>0,skipped:{pages:skipped}};
   };
   // A confirmed parsing failure is a new parsing attempt on the same original. An uncertain response retains the
   // existing key instead, so it can never enqueue another job just because its acknowledgement was lost.
   if(entry.material?.parse.state==='failed'){
    if(entry.kind==='url'&&entry.material.mime!=='application/pdf'){
     await u('POST','/materials/'+entry.material.id+'/process',{}, {idem:newKey()});update(entry.id,{stage:'reading'});return;
    }
    if(entry.kind==='url'){entry.urlState.key=newKey();entry.urlState.processed=false;}else entry.upload.key=newKey();
   }
   const result=entry.kind==='url'?await importFromUrl(entry.url!,entry.license,extract,entry.urlState):await uploadFile(entry.file!,entry.license,extract,entry.upload);
   update(entry.id,{material:result.material,stage:'reading'});void shelf.reload();
  }catch(err){update(entry.id,{stage:'failed',error:asError(err)});}
  finally{running.current.delete(entry.id);}
 };
 const reading=entries.filter(entry=>entry.stage==='reading'&&entry.material).map(entry=>[entry.id,entry.material!.id] as const);
 const readingKey=JSON.stringify(reading);
 useEffect(()=>{
  if(!reading.length)return;
  let stopped=false,active=false;
  const poll=async()=>{
   if(active)return;active=true;
   try{for(const [id,materialId] of reading){
    if(stopped)break;
    try{const result=await u<{material:Material;text:string}>('GET','/materials/'+materialId+'?full=1');
     if(stopped)break;
     if(result.material.parse.state==='parsed')update(id,result.text.trim()?{stage:'ready',material:result.material,text:result.text.slice(0,6000),error:undefined}:{stage:'failed',material:result.material,error:invalid('这份资料没有可读取的正文，请换一份资料或粘贴文字。')});
     else if(result.material.parse.state==='failed')update(id,{stage:'failed',material:result.material,error:invalid(result.material.parse.error||'资料读取失败，请重试或换一份文件。')});
    }catch(err){if(!stopped)update(id,{error:asError(err)});}
   }}finally{active=false;}
  };
  void poll();const timer=setInterval(()=>void poll(),2000);
  return()=>{stopped=true;clearInterval(timer);};
 // A state update of an already-polled entry must not restart the polling loop.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[readingKey]);
 const addFiles=(files:File[])=>{
  setError(null);
  if(entries.length+files.length>10){setError(invalid('一次最多选 10 份资料，请先移除不需要的资料。'));return false;}
  const accepted:Entry[]=[];
  for(const file of files){
   if(!/\.(pdf|docx|txt|md|markdown|csv|json|srt|vtt|html?)$/i.test(file.name)){setError(invalid('这里接受教材文件；已有 Skill 的 ZIP 请在“使用已有 Skill”里导入。'));continue;}
   const max=/\.docx$/i.test(file.name)?2*1024*1024:8*1024*1024;
   if(!file.size||file.size>max){setError(invalid('文件为空或超过上限：Word 2 MiB，其余资料 8 MiB。'));continue;}
   if(current.current.some(entry=>entry.file?.name===file.name&&entry.file.size===file.size&&entry.file.lastModified===file.lastModified))continue;
   accepted.push({id:newKey(),label:file.name,kind:'file',file,license,upload:{},urlState:{},stage:'uploading'});
  }
  setEntries(all=>[...all,...accepted]);for(const entry of accepted)void read(entry);return accepted.length>0;
 };
 const addText=()=>{
  if(!text.trim())return;
  if(text.length>200000){setError(invalid('文字最多 200,000 字，请分成多份资料。'));return;}
  const name=(title.trim()||text.trim().split('\n')[0].replace(/^#+\s*/, '').slice(0,80)||t('文字资料'))+'.md';
  if(addFiles([new File([text],name,{type:'text/markdown'})]))setText('');
 };
 const addUrl=()=>{
  if(!url.trim())return;setError(null);
  if(entries.length>=10){setError(invalid('一次最多选 10 份资料，请先移除不需要的资料。'));return;}
  let parsed:URL;try{parsed=new URL(url.trim());if(parsed.protocol!=='https:')throw Error();}catch{setError(invalid('请填写一个以 https:// 开头的网址。'));return;}
  const target=parsed.toString();if(entries.some(entry=>entry.url===target))return;
  const entry:Entry={id:newKey(),label:target,kind:'url',url:target,license,upload:{},urlState:{},stage:'uploading'};
  setEntries(all=>[...all,entry]);setUrl('');void read(entry);
 };
 const addStored=async(material:Material)=>{
  if(entries.length>=10){setError(invalid('一次最多选 10 份资料，请先移除不需要的资料。'));return;}
  if(entries.some(entry=>entry.material?.id===material.id))return;
  const id=newKey();setEntries(all=>[...all,{id,label:material.title,kind:'stored',material,license:material.license,upload:{},urlState:{},stage:'reading'}]);
 };
 const create=(from:'blank'|'materials'|'library'|'copy',extra:Record<string,unknown>={})=>{const body={from,title:title.trim(),...extra};return request(()=>freezeJSON(body));};
 const importFile=(file:File|undefined)=>{if(!file)return;void request(async()=>{if(!file.size||file.size>2_000_000)throw invalid('文件为空或超过 2 MB 上限。');if(/\.zip$/i.test(file.name))return freezeZIP(file);if(/\.json$/i.test(file.name)){let guidance:unknown;try{guidance=JSON.parse(await file.text());}catch{throw invalid('这个文件不是有效的 JSON。');}return freezeJSON({from:'import',guidance});}if(/\.md$/i.test(file.name))return freezeJSON({from:'import',skillMd:await file.text()});throw invalid('请选择 ZIP、guidance.json 或 SKILL.md。');});if(packageRef.current)packageRef.current.value='';};
 const ready=entries.filter(entry=>entry.stage==='ready'&&entry.material);
 const stored=ownMaterials(shelf.data?.materials??[]).filter(material=>material.parse.state==='parsed'&&!entries.some(entry=>entry.material?.id===material.id));
 const shown=skills.filter(skill=>!filter.trim()||skill.title.toLowerCase().includes(filter.trim().toLowerCase()));
 return <section className="creator-start creator-intake" aria-labelledby="creator-intake-title">
  <h2 id="creator-intake-title">{t('制作新的 Skill')}</h2>
  <p className="creator-muted">{t('从教材开始，或复用已经有的 Skill。保存后可预览、编辑和继续完善。')}</p>
  <div className="creator-mode" role="group" aria-label={t('选择创作方式')}>
   {([['materials',t('＋ 添加资料')],['reuse',t('使用已有 Skill')],['blank',t('空白创作')]] as const).map(([key,label])=><button key={key} type="button" aria-pressed={mode===key} disabled={busy} onClick={()=>{setMode(key);setError(null);}}>{label}</button>)}
  </div>
  <label className="creator-name" htmlFor="creator-skill-title">{mode==='blank'?t('技能名称'):t('名称（可留空，按资料命名）')}<input id="creator-skill-title" value={title} maxLength={160} placeholder={t('例如：高一物理·受力分析一对一辅导')} onChange={event=>setTitle(event.target.value)} disabled={busy}/></label>
  <div hidden={mode!=='materials'}>
   <div className="creator-mode compact" role="group" aria-label={t('添加资料的方式')}>
    {([['file',t('上传文件')],['text',t('粘贴文字')],['url',t('网页链接')]] as const).map(([key,label])=><button key={key} type="button" aria-pressed={source===key} disabled={busy} onClick={()=>setSource(key)}>{label}</button>)}
   </div>
   <div className={'creator-drop'+(drag?' is-dragging':'')} hidden={source!=='file'} onDragOver={event=>{event.preventDefault();if(!busy)setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={event=>{event.preventDefault();setDrag(false);if(!busy)addFiles(Array.from(event.dataTransfer.files));}}>
    <label className="creator-file-label"><b>{t('拖入教材文件，或点击选择')}</b><span>{t('PDF、Word、TXT、Markdown、CSV、JSON、字幕、保存的网页')}</span><input ref={fileRef} className="pj-sr" type="file" multiple accept={UPLOAD_ACCEPT} disabled={busy} onChange={event=>{addFiles(Array.from(event.target.files??[]));event.target.value='';}}/></label>
    <small>{t('一次最多 10 份。PDF 最多 150 页；Word 2 MiB，其余文件 8 MiB。')}</small>
   </div>
   <div hidden={source!=='text'} className="creator-text">
    <label htmlFor="creator-source-text">{t('粘贴教材或指导步骤')}</label><textarea id="creator-source-text" rows={7} value={text} maxLength={200001} disabled={busy} onChange={event=>setText(event.target.value)}/>
    <button type="button" className="pj-btn" disabled={busy||!text.trim()} onClick={addText}>{t('添加这段文字')}</button>
   </div>
   <div hidden={source!=='url'}><form className="creator-url" onSubmit={event=>{event.preventDefault();addUrl();}}><label htmlFor="creator-source-url">{t('公开网页或 PDF 的链接')}</label><div className="creator-start-fields"><input id="creator-source-url" type="url" placeholder="https://" value={url} maxLength={2000} disabled={busy} onChange={event=>setUrl(event.target.value)}/><button className="pj-btn" disabled={busy||!url.trim()}>{t('添加链接')}</button></div></form><p className="creator-muted">{t('读取网页正文或 PDF；登录后内容、付费页面和视频网页请改用有权提供的文字或字幕。')}</p></div>
   <label className="creator-license" htmlFor="creator-source-license">{t('新添加资料的权利')}<select id="creator-source-license" value={license} disabled={busy} onChange={event=>setLicense(event.target.value)}>{LICENSES().map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <details className="creator-shelf"><summary>{t('从已保存的资料中选择')}</summary><ErrorBox error={shelf.error} onRetry={shelf.reload}/>{!shelf.data&&!shelf.error?<Loading/>:null}{stored.length?<ul>{stored.map(material=><li key={material.id}><span>{material.title}</span><button type="button" className="pj-btn quiet" disabled={busy||entries.length>=10} onClick={()=>void addStored(material)}>{t('添加')}</button></li>)}</ul>:<p className="creator-muted">{t('暂时没有其他已读取的资料。')}</p>}</details>
   {entries.length?<div className="creator-source-list"><h3>{t('本次使用的资料（{n} / 10）',{n:entries.length})}</h3><ul>{entries.map(entry=><li key={entry.id}>
    <div className="creator-source-row"><b>{entry.material?.title??entry.label}</b><span role="status">{entry.stage==='ready'?t('已读取 {n} 字',{n:entry.material?.parse.chars??0}):entry.stage==='reading'?t('正在读取正文…'):entry.stage==='uploading'?t('正在保存资料…'):t('读取未完成')}</span><button className="pj-btn quiet" type="button" disabled={busy||entry.stage==='uploading'} aria-label={t('从本次移除：{title}',{title:entry.label})} onClick={()=>setEntries(all=>all.filter(item=>item.id!==entry.id))}>{t('移除')}</button></div>
    {entry.material?.parse.truncated?<p className="creator-muted">{t('这份资料只读取了部分正文，请核对后使用。')}</p>:null}
    {entry.text?<details><summary>{t('预览读取的正文')}</summary><pre className="creator-source-preview">{entry.text}</pre>{(entry.material?.parse.chars??0)>6000?<small>{t('这里显示前 6,000 字，完整正文已保存在资料库。')}</small>:null}</details>:null}
    <ErrorBox error={entry.error??null}/>{entry.stage==='failed'&&entry.kind!=='stored'?<button className="pj-btn" type="button" disabled={busy} onClick={()=>void read(entry)}>{t('重试这份资料')}</button>:null}
   </li>)}</ul></div>:null}
   <div className="creator-intake-footer"><p>{t('有明确步骤的原文会拆成步骤草稿；普通资料先保留原文，再由你编写指导内容。')}</p><button type="button" className="pj-btn primary" disabled={busy||!!pending||storageBlocked||!ready.length||ready.length!==entries.length} onClick={()=>create('materials',{materialIds:ready.map(entry=>entry.material!.id)})}>{busy?t('正在保存…'):t('保存为 Skill 草稿')}</button></div>
  </div>
  <div hidden={mode!=='reuse'} className="creator-reuse">
   <div className="creator-mode compact" role="group" aria-label={t('已有 Skill 的来源')}>
    {([['catalogue',t('站内 Skill 库')],['mine',t('我的 Skill')],['package',t('技能文件')],['github','GitHub']] as const).map(([key,label])=><button key={key} type="button" aria-pressed={reuse===key} disabled={busy} onClick={()=>setReuse(key)}>{label}</button>)}
   </div>
   {mode==='reuse'&&reuse==='catalogue'?<div className="creator-catalogue"><p className="creator-muted">{t('查找大学、研究室或导师的 Skill，选一份作为自己的创作起点。')}</p><fieldset disabled={busy||!!pending||storageBlocked}><legend className="pj-sr">{t('站内 Skill 库')}</legend><Finder library pickSkill allowFaculty allowDirectoryChoice={false} label={t('用这份 Skill 创作')} onChoose={ref=>create('library',{ref:{kind:ref.kind as JapanRefKind,id:ref.id,...(ref.rev?{rev:ref.rev}:{})}})}/></fieldset></div>:null}
   <div hidden={reuse!=='mine'}><label className="creator-name" htmlFor="creator-skill-filter">{t('查找我的 Skill')}<input id="creator-skill-filter" value={filter} maxLength={160} onChange={event=>setFilter(event.target.value)}/></label>{shown.length?<ul className="creator-mine">{shown.map(skill=><li key={skill.id}><b>{skill.title||t('（未命名）')}</b><div className="creator-actions"><button type="button" className="pj-btn" disabled={busy} onClick={()=>onOpen(skill.id)}>{t('继续编辑')}</button><button type="button" className="pj-btn quiet" disabled={busy||!!pending||storageBlocked} onClick={()=>create('copy',{sourceSkillId:skill.id})}>{t('复制为新草稿')}</button></div></li>)}</ul>:<p className="creator-muted">{t('没有找到可复用的 Skill。')}</p>}</div>
   <div hidden={reuse!=='package'}><p>{t('导入 ZIP 技能包、SKILL.md 或本平台的 guidance.json。导入后显示实际内容、来源和许可。')}</p><label className="pj-btn creator-package">{busy?t('正在导入…'):t('选择技能文件')}<input ref={packageRef} className="pj-sr" type="file" accept=".zip,.json,.md" disabled={busy||!!pending||storageBlocked} onChange={event=>void importFile(event.target.files?.[0])}/></label><p className="creator-muted">{t('技能文件最多 2 MB。普通 JSON 资料请通过“添加资料”上传。')}</p></div>
   <div hidden={reuse!=='github'}><GithubImport onDone={result=>{if(mounted.current)onDone(result);}}/></div>
  </div>
  <div hidden={mode!=='blank'} className="creator-blank"><p>{t('直接编写适用人群、指导步骤、完成标准和练习。')}</p><button className="pj-btn primary" type="button" disabled={busy||!!pending||storageBlocked||!title.trim()} onClick={()=>create('blank')}>{busy?t('正在建立…'):t('建立空白 Skill')}</button>{!title.trim()?<p className="creator-muted">{t('空白创作请先填写名称。')}</p>:null}</div>
  <ErrorBox error={error}/>
  {pending?<div className="creator-uncertain" role="status"><p>{t('上次创建结果尚未确认；刷新不会自动重发。')}</p><button type="button" className="pj-btn" disabled={busy} onClick={()=>void confirmPrevious()}>{t('确认上次创建结果')}</button>{checkedMissing&&pending.kind==='json'?<button type="button" className="pj-btn" disabled={busy} onClick={()=>void resendPrevious()}>{t('以原内容和操作编号重发')}</button>:null}{checkedMissing&&pending.kind==='zip'?<label>{t('重新选择原 ZIP，核对内容后手动重发')}<input type="file" accept=".zip" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void resendPrevious(file);}}/></label>:null}</div>:null}

 </section>;
}

/** A saved result shows actual draft content before exposing the technical package audit. */
export function CreatedSkillReview({result,onOpen,onPreview,onClose}:{result:CreatedSkill;onOpen:()=>void;onPreview:()=>void;onClose:()=>void}){
 const view=useU<any>('/skills/'+result.skillId,[result.skillId]);
 const draft=view.data?.skill?.draft;
 const upstream=view.data?.skill?.upstream;
 const steps:any[]=draft?.steps.filter((step:any)=>step.instruction.trim())??[];
 return <section className="creator-result" aria-labelledby="creator-result-title">
  <h2 id="creator-result-title">{t('草稿已保存')}</h2>
  <ErrorBox error={view.error} onRetry={view.reload}/>{!view.data&&!view.error?<Loading/>:null}
  {draft?<><h3>{draft.title}</h3>{draft.description?<p>{draft.description}</p>:null}
   <p>{t('{steps} 个指导步骤 · {materials} 份资料 · 私有草稿',{steps:steps.length,materials:view.data.materials.length||draft.materials.length})}</p>
   {steps.length?<ol className="creator-result-steps">{steps.map((step:any)=><li key={step.id}>{step.instruction}</li>)}</ol>:<p className="creator-muted">{t('原文已保留，还没有可用的指导步骤。打开编辑器补充步骤与完成标准。')}</p>}
   {view.data.materials.length?<details><summary>{t('查看已关联的资料')}</summary><ul>{view.data.materials.map((material:any)=><li key={material.id}>{material.title||material.id}</li>)}</ul></details>:null}
   {upstream?<><p className="creator-muted">{t('来源：{source}',{source:upstream.repo||upstream.path||upstream.kind})}{upstream.commit?' · '+upstream.commit.slice(0,12):''}</p><p className="creator-muted">{t('来源许可：{license}',{license:upstream.license??t('未声明许可证')})} · {t('发布前请在编辑器确认使用许可。')}</p></>:null}
  </>:null}
  <div className="creator-actions"><button type="button" className="pj-btn primary" onClick={steps.length?onPreview:onOpen}>{t(steps.length?'学生视角预览':'打开编辑器')}</button><button type="button" className="pj-btn" onClick={steps.length?onOpen:onPreview}>{t(steps.length?'打开编辑器':'学生视角预览')}</button><a className="pj-btn quiet" href={'#/studio/'+result.skillId+'/teaching-plan'}>{t('从资料编排教学流程')}</a><button type="button" className="pj-btn quiet" onClick={onClose}>{t('收起')}</button></div>
  {result.preview?<details className="creator-audit"><summary>{t('来源、许可与导入检查')}</summary><ImportPreview data={result.preview} onOpen={onOpen} onClose={onClose}/></details>:null}
 </section>;
}
