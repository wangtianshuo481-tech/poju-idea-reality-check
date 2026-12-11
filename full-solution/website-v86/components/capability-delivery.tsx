'use client';
import {useEffect,useRef,useState} from 'react';
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';
import type {CapabilityPackage,CapabilityRelease} from '../lib/capability-types';
import {DELIVERY_TARGETS,targetCapabilityFiles,compareDeliveryUpdate,checkedMarketOrigin,deliveryPath,type DeliveryTarget,type DeliveryManifest,type TargetDelivery} from '../lib/capability-adapters';
import './capability-delivery.css';
type Request=(path:string,body?:any,method?:string)=>Promise<any>;
type Props={ownerKey:string;generation:number;pack:CapabilityPackage;request:Request;blocked?:boolean};
export async function boundedDelivery<T>(promise:Promise<T>){let timer:ReturnType<typeof setTimeout>;try{return await Promise.race([promise,new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(Error('本次等待已结束，未触发下载。可重新只读核对。')),15000);})]);}finally{clearTimeout(timer!);}}
export function checkedDeliveryBundle(value:any,props:Props,release:CapabilityRelease){
  const scope=value?.scope,market=props.pack.marketDelivery,hash=market?.contentHash??release.hash;
  if(value?.format!=='possible-selves-capability'||value.contentHash!==hash||value.license!==value.content?.license||scope?.ownerKey!==props.ownerKey||scope.generation!==props.generation||scope.packageId!==props.pack.id||scope.releaseId!==release.id||scope.releaseNumber!==release.number)throw Error('导出响应的账户、代次、原包或明确版本不匹配。');
  const origin=checkedMarketOrigin(value.marketOrigin,hash);
  if(market?(!origin||origin.productId!==market.productId||origin.offerId!==market.offerId||origin.allowModify!==market.allowModify||origin.allowRedistribute!==market.allowRedistribute):!!origin)throw Error('商品来源与当前包不一致。');
  return {...value,marketOrigin:origin};
}
export function readPreviousDelivery(bytes:Uint8Array){
  if(bytes.length>4*1024*1024)throw Error('旧包超过4MB，未读取。');
  let count=0,total=0;const seen=new Set<string>(),raw=unzipSync(bytes,{filter:file=>{const directory=file.name.endsWith('/'),path=directory?file.name.slice(0,-1):file.name;if(++count>48||!deliveryPath(path)||seen.has(path.toLowerCase())||file.originalSize>256000||(total+=file.originalSize)>2*1024*1024)throw Error('旧包路径、文件数量或解压大小超限；没有安装任何文件。');seen.add(path.toLowerCase());return !directory;}});
  const manifests=Object.keys(raw).filter(p=>p==='DELIVERY.json'||p.endsWith('/DELIVERY.json'));
  if(manifests.length!==1)throw Error('需要一份目标技能及其 DELIVERY.json；请保留清单并压缩完整安装目录。');
  const path=manifests[0],prefix=path.slice(0,-'DELIVERY.json'.length),manifest=JSON.parse(strFromU8(raw[path])) as DeliveryManifest;
  if(Object.keys(raw).some(p=>!p.startsWith(prefix)))throw Error('旧包还含技能目录之外的文件；请只压缩这一份实际安装目录。');
  const actual=Object.fromEntries(Object.entries(raw).map(([p,b])=>[p.slice(prefix.length),strFromU8(b)]));
  return {manifest,actual};
}
export function CapabilityDelivery(props:Props){
  const {ownerKey,generation,pack,request}=props;
  const [releaseId,setReleaseId]=useState(''),[methodId,setMethodId]=useState(''),[targetId,setTargetId]=useState<DeliveryTarget>('codex'),[preparedState,setPrepared]=useState<{delivery:TargetDelivery;scope:string;epoch:number}|null>(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[error,setError]=useState(''),[comparison,setComparison]=useState<Awaited<ReturnType<typeof compareDeliveryUpdate>>|null>(null);
  const release=pack.releases.find(r=>r.id===releaseId),target=DELIVERY_TARGETS.find(t=>t.id===targetId)!;
  const scope=JSON.stringify([ownerKey,generation,pack.id,releaseId,release?.hash,methodId,targetId,pack.marketDelivery??null,pack.marketAccess?.active??null]),live=useRef({scope,epoch:0}),alive=useRef(true),lock=useRef(false),ticket=useRef(0);
  if(live.current.scope!==scope)live.current={scope,epoch:live.current.epoch+1};const epoch=live.current.epoch,current=()=>alive.current&&live.current.scope===scope&&live.current.epoch===epoch;
  const prepared=preparedState?.scope===scope&&preparedState.epoch===epoch?preparedState.delivery:null;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;ticket.current++;};},[]);
  useEffect(()=>{lock.current=false;ticket.current++;setBusy(false);setPrepared(null);setComparison(null);setConsent(false);setNote('');setError('');},[scope]);
  const perform=async<T,>(work:()=>Promise<T>,accept:(v:T)=>void)=>{if(!current()||lock.current||props.blocked)return;lock.current=true;const id=++ticket.current;setBusy(true);setError('');try{const result=await boundedDelivery(work());if(current()&&ticket.current===id)accept(result);}catch(e){if(current()&&ticket.current===id)setError((e as Error).message);}finally{if(current()&&ticket.current===id){lock.current=false;setBusy(false);}}};
  const generate=async()=>{if(!release||!methodId)throw Error('请明确选择已保存版本及一个子方法。');const bundle=checkedDeliveryBundle(await request(`/api/capabilities/packages/${pack.id}/export/${release.id}?generation=${generation}`,undefined,'GET'),props,release);return targetCapabilityFiles(bundle.content,{packageId:pack.id,releaseId:release.id,releaseNumber:release.number,contentHash:bundle.contentHash},methodId,targetId,bundle.marketOrigin);};
  const preview=()=>perform(generate,value=>{setPrepared({delivery:value,scope,epoch});setConsent(false);setComparison(null);setNote('文件检查已完成；请核对下列实际内容与许可。目标平台实际安装和运行尚未验证。');});
  const download=()=>perform(async()=>{if(!prepared||!consent)throw Error('先核对清单并确认对外提供范围。');const fresh=await generate();if(JSON.stringify(fresh.manifest)!==JSON.stringify(prepared.manifest))throw Error('原版本、来源或许可已变化，请重新预览；没有换用最新稿。');return {filename:fresh.filename,bytes:zipSync(Object.fromEntries(Object.entries(fresh.files).map(([p,t])=>[p,strToU8(t)])))};},value=>{const url=URL.createObjectURL(new Blob([value.bytes as BlobPart],{type:'application/zip'}));try{const a=document.createElement('a');a.href=url;a.download=value.filename;a.click();setNote('ZIP已交给浏览器下载；尚未确认磁盘保存、目标端安装或运行。');}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}});
  const compare=(file:File|undefined)=>{if(!file||!prepared)return;void perform(async()=>{if(file.size>4*1024*1024)throw Error('旧包超过4MB，未读取。');const old=readPreviousDelivery(new Uint8Array(await file.arrayBuffer()));return compareDeliveryUpdate(old.manifest,old.actual,prepared.manifest);},value=>{setComparison(value);setNote('仅在本页比较旧清单与实际文件；未上传旧包、覆盖、安装或删除任何文件。');});};
  return <details className="cap-delivery"><summary>导出到其他平台（七端格式）</summary><div>
    <p>选择明确的已保存版本和一个子方法。当前编辑中的草稿不会带入。生成文件只完成格式交付，七端实际运行仍待验证。</p>
    {note&&<p role="status">{note}</p>}{error&&<p role="alert">{error}</p>}
    <fieldset disabled={busy||props.blocked}>
      <label>导出哪个已保存版本<select value={releaseId} onChange={e=>{setReleaseId(e.target.value);setMethodId('');}}><option value="">请选择版本</option>{pack.releases.map(r=><option key={r.id} value={r.id}>第{r.number}版 · {r.visibility==='preview'?'作者测试版':'私密发布版'} · {(pack.marketDelivery?.contentHash??r.hash).slice(0,10)}</option>)}</select></label>
      <label>导出哪个子方法<select value={methodId} onChange={e=>setMethodId(e.target.value)}><option value="">请选择子方法</option>{release?.content.methods.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label>在哪个平台使用<select value={targetId} onChange={e=>setTargetId(e.target.value as DeliveryTarget)}>{DELIVERY_TARGETS.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <button type="button" className="st-btn" disabled={!release||!methodId||pack.marketDelivery?.allowDownload===false} onClick={preview}>核对本次交付内容</button>
    </fieldset>
    <p>{target.discover} <a href={target.docs} target="_blank" rel="noreferrer">官方说明</a></p>
    {prepared&&<section aria-label="本次导出清单">
      <p><b>{prepared.target.name}</b> · 技能名 {prepared.manifest.skillName} · 原包第{prepared.manifest.source.releaseNumber}版 · 适配器 {prepared.manifest.adapterVersion}</p>
      <p>原包 SHA256：<code>{prepared.manifest.source.contentHash}</code>；此包只带所选子方法，另记子集指纹，不冒充完整原包。</p>
      <p>作者：{prepared.manifest.creatorName}；原许可：{prepared.manifest.license}</p>
      {prepared.manifest.marketOrigin&&<p>商品原版：{prepared.manifest.marketOrigin.productId}／{prepared.manifest.marketOrigin.offerId}；可修改：{prepared.manifest.marketOrigin.allowModify?'是':'否'}；可再分发：{prepared.manifest.marketOrigin.allowRedistribute?'是':'否'}。下载不改变原许可或购买权益。</p>}
      <p>外部安装、发现、触发、代表任务、更新、卸载：均未实际验证；软件版本未知。</p>
      <details><summary>查看将随包提供的原文和文件</summary>{prepared.manifest.references.map(r=><p key={r.id}>{r.title} · {r.role==='license_or_provenance'?'完整许可／来源说明':'所选方法参考'} · {r.path?'原文随包保存':'只有链接，正文未读'} · {r.sha256.slice(0,12)}</p>)}<ul>{Object.keys(prepared.files).map(path=><li key={path}><code>{path}</code></li>)}</ul></details>
      <ul>{prepared.manifest.warnings.map(w=><li key={w}>{w}</li>)}</ul>
      <label><input type="checkbox" checked={consent} disabled={busy||props.blocked} onChange={e=>setConsent(e.target.checked)}/>我已核对所选方法及材料副本，确认有权提供给此平台，且不含不愿外传的私聊、个人资料或凭据；保留原作者署名与许可</label>
      <button type="button" className="st-btn" disabled={busy||!consent||props.blocked} onClick={download}>下载此目标的 ZIP</button>
      <details><summary>更新前核对本地修改（可选）</summary><p>将原来安装的完整技能目录连同 DELIVERY.json 压成 ZIP，或选旧下载包。仅选旧下载包无法发现其后在本机做的修改。文件只在本页内存比较，不上传、不自动覆盖；最大4MB。</p><label>核对旧包或本地修改<input type="file" accept=".zip,application/zip" disabled={busy||props.blocked} onChange={e=>{compare(e.target.files?.[0]);e.target.value='';}}/></label>{comparison&&<><p>{comparison.conflicts}处本地修改／缺失／额外文件需本人处理；全部更新均须手动核对。</p><ul>{comparison.rows.map(r=><li key={r.path}>{r.path}：{{add:'新版新增',unchanged:'未改动',replace:'新版变化，旧文件与旧清单一致',remove:'新版移除，先另存',conflict:'存在本地变化，禁止覆盖'}[r.state]}</li>)}</ul></>}</details>
    </section>}
  </div></details>;
}
