'use client';
import {useEffect,useRef,useState} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU,localDraftScope} from './u-api';
import {ErrorBox,When} from './u-kit';
import {deliveryBlocks,deliveryDiff,deliveryReview} from '../../lib/unified/workspace-delivery';
import {mergeWorkspaceDraft,unresolvedWorkspaceMerge} from '../../lib/unified/workspace-merge';
import type {ExportSnapshot} from '../../lib/file-export';
import './u-artifact-delivery.css';

export function DeliveryPreview({body}:{body:string}){
 return <div className="ad-document">{deliveryBlocks(body).map((b,i)=>b.kind==='table'?<div className="ad-table-scroll" key={i}><table><thead><tr>{b.headers.map((s,n)=><th key={n} scope="col">{s}</th>)}</tr></thead><tbody>{b.rows.map((row,n)=><tr key={n}>{row.map((s,j)=><td key={j}>{s}</td>)}</tr>)}</tbody></table></div>:!b.literal&&b.text.match(/^#{1,3}\s+/)?<h4 key={i}>{b.text.replace(/^#{1,3}\s+/,'')}</h4>:<p key={i}>{b.text||'\u00a0'}</p>)}</div>;
}
export function DeliveryReview({body,kind,urls=[],before}:{body:string;kind:string;urls?:string[];before?:string}){
 const review=deliveryReview(body,kind,urls,before);
 return <details className="ad-review"><summary>{t('结构与待核事项')}</summary><p>{t(review.reminder)}</p>{review.notes.map(note=><p className="pj-warn" key={note}>{t(note)}</p>)}<p className="sa-small pj-muted">{t('结构检查不代表事实、资格或申请结果已确认。')}</p></details>;
}
const names={docx:'下载 Word',pdf:'下载 PDF',xlsx:'下载 Excel',csv:'下载 CSV',md:'下载 Markdown'} as const;
type Format=keyof typeof names;
async function bounded<T>(promise:Promise<T>,ms:number):Promise<T>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('文件生成失败，正文和版本仍保留。')),ms);})]);}finally{clearTimeout(timer);}}
export function WorkspaceFileDownload({thread,artifact,dirty,blocked=false,version}:{thread:string;artifact:any;dirty:()=>boolean;blocked?:boolean;version?:{revision:number;title:string;body:string}}){
 const n=version?.revision??artifact.version,title=version?.title??artifact.title,body=version?.body??artifact.body;
 const scope=localDraftScope('artifact-export',thread+':'+artifact.key),key=[scope,n,title,body,blocked].join('|'),live=useRef({key,alive:true});live.current.key=key;
 const lock=useRef<symbol|null>(null),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[error,setError]=useState('');
 useEffect(()=>{live.current={key,alive:true};lock.current=null;setBusy(false);setNote('');setError('');return()=>{live.current.alive=false;};},[key]);
 const run=async(format:Format)=>{if(blocked||lock.current||!artifact.originHash)return;if(dirty()){setError(t('导出仅使用当前选定版本；修改后请先保存。'));return;}const ticket=Symbol('workspace-export');lock.current=ticket;setBusy(true);setError('');setNote('');
  const same=()=>live.current.alive&&live.current.key===key&&lock.current===ticket;
  const path='/workspace/conversations/'+thread+'/'+artifact.messageId+'/artifacts/'+artifact.index+'/export-snapshot?revision='+n;
  try{const snapshot=await bounded(u<ExportSnapshot>('GET',path),15000);if(!same())return;if(snapshot.title!==title||snapshot.text!==body||snapshot.revisionNumber!==n)throw Error('所选版本或名称已变化，请重新打开成果后导出；未改用最新版本。');
   const {renderWorkspaceFile,workspaceFilename,WORKSPACE_FILE_MIME}=await bounded(import('../../lib/workspace-file-export'),15000);const bytes=await bounded(renderWorkspaceFile(snapshot,format),45000);if(!same())return;
   const check=await bounded(u<ExportSnapshot>('GET',path),15000);if(!same())return;if(dirty()||JSON.stringify(check)!==JSON.stringify(snapshot))throw Error('导出期间出现未保存修改，请先处理修改，再导出。');
   const name=workspaceFilename(snapshot,format),mime=WORKSPACE_FILE_MIME[format];
   const url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:mime})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}if(same())setNote(t('文件已交给浏览器下载，请确认保存。'));
  }catch(e){if(same())setError(tx(e instanceof Error?e.message:'文件生成失败，正文和版本仍保留。'));}finally{if(lock.current===ticket){lock.current=null;if(live.current.key===key)setBusy(false);}}
 };
 return <details className="ad-export"><summary>{t('按当前正文导出')}</summary><p>{t('下载的是版本 {n}',{n})}</p><p className="sa-small pj-muted">{t('导出仅使用当前选定版本；修改后请先保存。')}</p><div className="ad-export-formats">{(Object.keys(names) as Format[]).map(format=><button type="button" className="pj-btn quiet" key={format} disabled={blocked||busy||!artifact.originHash} onClick={()=>void run(format)}>{t(names[format])}</button>)}</div>{busy?<p role="status">{t('正在生成文件…')}</p>:null}<p className="sa-small pj-muted">{t('表格文件仅包含正文中的第一张表。')} {t('CSV 对可能执行的公式添加安全前缀；Excel 保留为文本。')}</p><p className="sa-small pj-muted">{t('下载文件不会调用 AI，也不会提交申请。')}</p>{note?<p role="status">{note}</p>:null}{error?<p role="alert">{error}</p>:null}</details>;
}
export function ArtifactProposals({thread,artifact,signal,blocked,onAccept}:{thread:string;artifact:any;signal:string;blocked:boolean;onAccept:(p:any)=>Promise<void>}){
 const path='/workspace/conversations/'+thread+'/'+artifact.messageId+'/artifacts/'+artifact.index+'/proposals',scope=localDraftScope('artifact-proposals',path);
 const [selected,setSelected]=useState(''),[older,setOlder]=useState<any[]>([]),[offset,setOffset]=useState<number|null|undefined>(),[error,setError]=useState<any>(null);
 const list=useU<any>(artifact.originHash?path:null,[scope,artifact.version,signal]),detail=useU<any>(selected?path+'/'+selected:null,[scope,artifact.version]);
 const [merge,setMerge]=useState<{id:string;version:number;baseBody:string;body:string}|null>(null);
 useEffect(()=>{try{const value=JSON.parse(localStorage.getItem(scope+':merge:'+selected)||'null');setMerge(value?.id===selected&&typeof value.body==='string'&&value.body.length<=25000&&typeof value.baseBody==='string'&&Number.isSafeInteger(value.version)?value:null);}catch{setMerge(null);}},[scope,selected]);
 const storeMerge=(value:NonNullable<typeof merge>)=>{setMerge(value);try{localStorage.setItem(scope+':merge:'+value.id,JSON.stringify(value));}catch{setError(new Error(t('此浏览器未能保存草稿，请暂时不要离开页面。')));}};
 const currentPath=useRef(path);currentPath.current=path;
 useEffect(()=>{setSelected('');setOlder([]);setOffset(undefined);setError(null);},[scope]);
 useEffect(()=>{setOlder([]);setOffset(undefined);},[list.data]);
 const items=[...(list.data?.items??[]),...older],p=detail.error||!selected||detail.data?.id!==selected||detail.data?.target?.messageId!==artifact.messageId||detail.data?.target?.index!==artifact.index||detail.data?.target?.originHash!==artifact.originHash||typeof detail.data?.baseBody!=='string'||typeof detail.data?.body!=='string'?null:detail.data,delta=p?deliveryDiff(p.baseBody,p.body):null;
 const more=async()=>{const next=offset===undefined?list.data?.nextOffset:offset;if(next==null)return;try{const r=await u<any>('GET',path+'?offset='+next);if(currentPath.current!==path)return;setOlder(a=>[...a,...r.items]);setOffset(r.nextOffset);}catch(e){setError(e);}};
 const merged=merge?.id===p?.id?merge:null,mergeReady=!!merged&&merged.version===artifact.version&&!unresolvedWorkspaceMerge(merged.body)&&merged.body.trim().length>0&&merged.body.length<=12000;
 const compare=()=>{if(!p||blocked)return;const value=merged?mergeWorkspaceDraft(merged.baseBody,merged.body,artifact.body):mergeWorkspaceDraft(p.baseBody,p.body,artifact.body);storeMerge({id:p.id,version:artifact.version,baseBody:artifact.body,body:value.body});};
 const apply=async()=>{if(!p||blocked||merged&&!mergeReady||!merged&&!p.canApply)return;await onAccept({...p,...(merged?{merge:{title:artifact.title,body:merged.body}}:{})});void list.reload();void detail.reload();};
 return <section className="ad-proposals">
  <h4>{t('AI 修改建议')}</h4>
  <ErrorBox error={list.error} onRetry={list.reload}/><ErrorBox error={error}/>
  {items.length?<div className="ad-proposal-choices">{items.map((v:any)=><button type="button" className="pj-btn quiet" key={v.id} aria-pressed={selected===v.id} onClick={()=>setSelected(v.id)}>{t('查看 AI 修改稿')} · {t('账户版本 {n}',{n:v.baseVersion})} <When at={v.createdAt}/></button>)}</div>:<p className="sa-small pj-muted">{t('没有修改建议')}</p>}
  {(offset===undefined?list.data?.nextOffset:offset)!=null?<button type="button" className="pj-btn quiet" onClick={()=>void more()}>{t('加载更早版本')}</button>:null}
  <ErrorBox error={detail.error} onRetry={detail.reload}/>
  {p&&delta?<div className="ad-proposal-preview">
   <p>{t('修改建议仅供预览，保存后才更新成果。')}</p>
   <DeliveryReview body={p.body} kind={p.kind} before={p.baseBody} urls={(p.sources??[]).map((source:any)=>source.url)}/>
   <p>{t('新增 {added} 行，删除 {removed} 行',{added:delta.added,removed:delta.removed})}</p>
   <div className="ad-diff" aria-label={t('AI 修改建议')}>
    {delta.lines.filter(line=>line.kind!=='same').map((line,n)=><p className={'ad-diff-'+line.kind} key={n}><b aria-label={t(line.kind==='added'?'建议稿':'修改前')}>{line.kind==='added'?'+':'−'}</b>{line.text||'\u00a0'}</p>)}
    {!delta.added&&!delta.removed?<p>{t('当前正文没有变化')}</p>:null}
   </div>
   <details><summary>{t('修改前')}</summary><DeliveryPreview body={p.baseBody}/></details>
   <details open><summary>{t('建议稿')}</summary><DeliveryPreview body={p.body}/></details>
   {p.appliedRevision?<p role="status">{t('此建议已保存为版本 {n}',{n:p.appliedRevision})}</p>:p.canApply&&!merged?<button type="button" className="pj-btn primary" disabled={blocked} onClick={()=>void apply()}>{t('保存这份 AI 修改')}</button>:<p className="pj-warn">{t('建议基于版本 {base}，当前已是版本 {current}。',{base:p.baseVersion,current:p.currentVersion})}</p>}
   {!p.appliedRevision&&(!p.canApply||merged)?<div className="co-panel"><details><summary>{t('查看账户最新正文')}</summary><DeliveryPreview body={artifact.body}/></details><button type="button" className="pj-btn" disabled={blocked} onClick={compare}>{t('比较并合并两边修改')}</button>{merged?<><label>{t('成果正文')}<textarea value={merged.body} maxLength={12000} onChange={e=>storeMerge({...merged,body:e.target.value})}/></label>{unresolvedWorkspaceMerge(merged.body)?<p role="status">{t('两边修改有重叠，请在正文中保留所需内容并移除冲突标记。')}</p>:null}<button type="button" className="pj-btn primary" disabled={blocked||!mergeReady} onClick={()=>void apply()}>{t('保存这份 AI 修改')}</button></>:null}</div>:null}
  </div>:null}
 </section>;
}
