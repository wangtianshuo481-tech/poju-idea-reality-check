'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {t} from '../poju/poju-i18n';
import {u,useU,type UError} from './u-api';
import {Badge,ErrorBox,Loading,When} from './u-kit';
import './u-ref-catalog-import.css';

const IMPORTS='/ref/catalog-imports';
const STATE_LABEL={
 open:'暂存中',
 ready:'待发布',
 published:'已发布',
 canceled:'已取消暂存',
 rolled_back:'已回滚',
};
type Batch={
 id:string;
 state:keyof typeof STATE_LABEL;
 manifestSha256:string;
 sourceSha256:string;
 sourceVersion:string;
 startedAt:string;
 publishedAt:string|null;
 finishedAt:string|null;
 counts:{records:number;active:Record<string,number>;skills:Record<string,number>;labKinds:Record<string,number>};
 received:number[];
 chunksTotal:number;
 previewHash:string|null;
 added:number|null;
};
type Catalog={approvedManifestSha256:string;sourceSha256:string;batches:Batch[]};
type Preview={token:string|null;added:number;exact:number;conflicts:{kind:string;id:string;rev:number;reason:string}[]};
type Operation='stage'|'preview'|'publish'|'cancel'|'rollback';
type Confirm={operation:'publish'|'cancel'|'rollback';batch:Batch};

const pathOf=(b:Batch)=>IMPORTS+'/'+encodeURIComponent(b.id);
const inProgress=(b:Batch)=>b.state==='open'||b.state==='ready';

export function CatalogImport({onCatalogChange}:{onCatalogChange:()=>void}){
 const [open,setOpen]=useState(false);
 return <details className="uci-panel" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>{t('目录发布管理')}</summary>
  {open?<CatalogOperations onCatalogChange={onCatalogChange}/>:null}
 </details>;
}

function CatalogOperations({onCatalogChange}:{onCatalogChange:()=>void}){
 const catalog=useU<Catalog>(IMPORTS);
 const [busy,setBusy]=useState<Operation|null>(null);
 const [notice,setNotice]=useState('');
 const [error,setError]=useState<UError|null>(null);
 const [preview,setPreview]=useState<{batchId:string;result:Preview}|null>(null);
 const [confirm,setConfirm]=useState<Confirm|null>(null);
 const mounted=useRef(false);
 const running=useRef(false);
 const keepStaging=useRef(false);
 const confirmFocus=useRef<HTMLButtonElement>(null);
 const progressId=useId();
 useEffect(()=>{
  mounted.current=true;
  return()=>{mounted.current=false;keepStaging.current=false;};
 },[]);
 useEffect(()=>{if(confirm)confirmFocus.current?.focus();},[confirm]);

 const data=catalog.data;
 const active=data?.batches.find(inProgress);
 const published=data?.batches.find(b=>b.state==='published');
 const recent=data?.batches.filter(b=>b.state==='canceled'||b.state==='rolled_back').slice(0,5)??[];
 const matching=!!data&&!!active&&active.manifestSha256===data.approvedManifestSha256&&active.sourceSha256===data.sourceSha256;
 const approvedPublished=!!data&&!!published&&published.manifestSha256===data.approvedManifestSha256&&published.sourceSha256===data.sourceSha256;
 const approvedRolledBack=data?.batches.some(b=>b.state==='rolled_back'&&b.manifestSha256===data.approvedManifestSha256);
 const partial=active&&active.received.length<active.chunksTotal;
 const result=preview?.batchId===active?.id?preview?.result:null;
 const added=result?.added??active?.added??null;
 const updateBatch=(batch:Batch)=>{
  if(!mounted.current)return;
  catalog.setData(current=>current?{...current,batches:[batch,...current.batches.filter(b=>b.id!==batch.id)]}:current);
 };
 const run=async(operation:Operation,work:()=>Promise<void>)=>{
  if(running.current)return;
  running.current=true;
  setBusy(operation);setNotice('');setError(null);
  try{await work();}
  catch(e){
   if(mounted.current){
    setError(e as UError);
    // A network interruption can hide a successful write. Read its receipt before enabling another operation.
    await catalog.reload();
   }
  }finally{
   running.current=false;
   keepStaging.current=false;
   if(operation==='publish'||operation==='rollback')onCatalogChange();
   if(mounted.current)setBusy(null);
  }
 };
 const stage=(batch?:Batch)=>void run('stage',async()=>{
  keepStaging.current=true;
  setPreview(null);
  const r=batch
   ?await u<{batch:Batch}>('GET',pathOf(batch))
   :await u<{batch:Batch}>('POST',IMPORTS);
  updateBatch(r.batch);
  const received=new Set(r.batch.received);
  if(r.batch.state!=='open')return;
  for(let seq=0;seq<r.batch.chunksTotal;seq++){
   if(!mounted.current||!keepStaging.current)break;
   if(received.has(seq))continue;
   const {batch:updated}=await u<{batch:Batch}>('POST',pathOf(r.batch)+'/chunks/'+seq+'/bundled');
   updateBatch(updated);
   for(const done of updated.received)received.add(done);
   if(updated.state!=='open')return;
  }
  if(mounted.current)setNotice(received.size===r.batch.chunksTotal?'目录已暂存完整。请预览发布变化。':'已暂停。可以从已收到的进度继续。');
 });
 const showPreview=(batch:Batch)=>void run('preview',async()=>{
  setPreview(null);
  const response=await u<{batch:Batch;preview:Preview}>('POST',pathOf(batch)+'/preview');
  updateBatch(response.batch);
  if(mounted.current)setPreview({batchId:batch.id,result:response.preview});
 });
 const apply=()=>{
  if(!confirm)return;
  const {batch,operation}=confirm;
  setConfirm(null);
  void run(operation,async()=>{
   const body=operation==='publish'?{previewHash:batch.previewHash}:operation==='rollback'?{confirm:true}:undefined;
   const response=await u<{batch:Batch}>('POST',pathOf(batch)+'/'+operation,body);
   updateBatch(response.batch);
   if(mounted.current){
    setPreview(null);
    setNotice(operation==='publish'?'目录已发布。查询将使用更新后的数据。':operation==='rollback'?'目录已回滚。查询将使用回滚后的数据。':'已取消暂存批次。');
   }
  });
 };

 return <div className="uci-body">
  <p className="pj-muted us-small">{t('只加载此发布版本核准的目录。暂存与预览期间，学生继续使用当前目录。')}</p>
  <ErrorBox error={catalog.error??null} onRetry={()=>void catalog.reload()}/>
  <ErrorBox error={error}/>
  {!data&&!catalog.error?<Loading what={t('正在读取目录批次…')}/>:null}
  {approvedRolledBack?<p className="pj-muted us-small">{t('此目录已回滚。再次发布需要核准的新目录。')}</p>:null}
  {data&&!active&&!approvedPublished&&!approvedRolledBack?<div className="uci-actions">
   <button type="button" className="pj-btn primary" onClick={()=>stage()} disabled={!!busy||!!confirm||!data.sourceSha256}>{t('暂存已核准的目录')}</button>
   {!data.sourceSha256?<span className="pj-muted us-small">{t('此版本没有可暂存的核准目录。')}</span>:null}
  </div>:null}
  {active?<section className="uci-receipt" aria-label={t('暂存批次')}>
   <BatchSummary batch={active}/>
   <label htmlFor={progressId} className="us-small">{t('已收到 {n} / {total} 个分片',{n:active.received.length,total:active.chunksTotal})}</label>
   <progress id={progressId} max={active.chunksTotal} value={active.received.length}/>
   {!matching?<p className="pj-warn us-small">{t('暂存批次属于另一目录版本。取消该批次后，可以加载此版本核准的目录。')}</p>:null}
   {result?.conflicts.length?<div className="us-warnbox" role="status">
    <p>{t('发现 {n} 条目录冲突。处理冲突后再发布。',{n:result.conflicts.length})}</p>
    <ul className="uci-conflicts">{result.conflicts.map(x=><li key={x.kind+x.id+x.rev+x.reason}>
     <code>{x.kind} / {x.id} / {x.rev}</code>{' '}{t(x.reason)}
    </li>)}</ul>
   </div>:null}
   {active.state==='ready'&&added!==null?<p className="us-small">{t('预览结果：新增 {added} 条，已有相同记录 {exact} 条。',{added,exact:result?.exact??active.counts.records-added})}</p>:null}
   <div className="uci-actions">
    {busy==='stage'?<button type="button" className="pj-btn quiet" onClick={()=>{keepStaging.current=false;setNotice('这一步结束后暂停。');}}>{t('暂停暂存')}</button>
     :partial&&matching?<button type="button" className="pj-btn primary" disabled={!!busy||!!confirm} onClick={()=>stage(active)}>{t('继续暂存')}</button>:null}
    {!partial&&matching?<button type="button" className={active.state==='ready'?'pj-btn':'pj-btn primary'} disabled={!!busy||!!confirm} onClick={()=>showPreview(active)}>{t('预览发布变化')}</button>:null}
    {matching&&active.state==='ready'&&active.previewHash&&added!==null?<button type="button" className="pj-btn primary" disabled={!!busy||!!confirm} onClick={()=>setConfirm({operation:'publish',batch:active})}>{t('确认发布目录')}</button>:null}
    <button type="button" className="pj-btn quiet" disabled={!!busy||!!confirm} onClick={()=>setConfirm({operation:'cancel',batch:active})}>{t('取消暂存批次')}</button>
   </div>
  </section>:null}
  {published?<section className="uci-receipt" aria-label={t('已发布批次')}>
   <BatchSummary batch={published}/>
   <div className="uci-actions"><button type="button" className="pj-btn us-danger" disabled={!!busy||!!active||!!confirm} onClick={()=>setConfirm({operation:'rollback',batch:published})}>{t('回滚这批目录')}</button></div>
  </section>:null}
  {confirm?<div className="uci-confirm" role="group" aria-label={t('核对目录操作')}>
   <p>{t(confirm.operation==='publish'?'发布目录 {version} 后，学生查询将使用更新后的数据。':
    confirm.operation==='rollback'?'回滚目录 {version} 后，学生查询将恢复到此批次发布前的数据。':
    '取消目录 {version} 的暂存批次后，需要重新暂存。',{version:confirm.batch.sourceVersion})}</p>
   <div className="uci-actions">
    <button ref={confirmFocus} type="button" className="pj-btn quiet" onClick={()=>setConfirm(null)}>{t('返回')}</button>
    <button type="button" className={'pj-btn '+(confirm.operation==='publish'?'primary':'us-danger')} onClick={apply}>{t(confirm.operation==='publish'?'发布此目录':confirm.operation==='rollback'?'确认回滚':'确认取消暂存')}</button>
   </div>
  </div>:null}
  {recent.length?<details className="uci-history"><summary>{t('近期目录操作')}</summary>
   <ul>{recent.map(b=><li key={b.id}>{b.sourceVersion} · {t(STATE_LABEL[b.state])} · <When at={b.finishedAt??b.startedAt}/></li>)}</ul>
  </details>:null}
  <p className="uci-status us-small" role="status">{notice?t(notice):busy?t({
   stage:'正在暂存目录…',preview:'正在准备发布预览…',publish:'正在发布目录…',cancel:'正在取消暂存…',rollback:'正在回滚目录…',
  }[busy]):null}</p>
 </div>;
}

function BatchSummary({batch}:{batch:Batch}){
 return <>
  <p className="uci-title"><b>{t('目录版本 {version}',{version:batch.sourceVersion})}</b> <Badge state={batch.state} label={t(STATE_LABEL[batch.state])}/></p>
  <p className="pj-muted us-small">{t('快照含 {schools} 份大学 Skill、{labs} 份研究室 Skill、{directories} 个目录。',{
   schools:batch.counts.skills.jp_school??0,labs:batch.counts.skills.jp_lab??0,directories:batch.counts.labKinds.directory??0,
  })} <When at={batch.publishedAt??batch.startedAt}/></p>
 </>;
}
