'use client';
// 我的工作台 and 账户设置 (2026-11-12). The workbench shows what is running, what waits for the person, what is ready,
// today's next step and what failed — only real records, never invented cases or progress. Settings: materials and
// authorization (which materials and facts each matter may use), usage and money budget (prices are entered by the owner
// with their source and date; without them paid calls are refused), export, deletion and restore from an export file into
// an empty workspace, and the sample space.
import {useEffect,useRef,useState} from 'react';
import type {FormEvent,ReactNode} from 'react';
import {t,tx,fmtDate,currentLang} from '../poju/poju-i18n';
import {u,useU,useSpace,setSpace,newKey,uploadFile,importFromUrl,readStoredPdf,downloadStoredMaterial,ownMaterials,localDraftScope,currentProduct,type UError,type UploadState} from './u-api';
import {useShelfWrite} from './u-shelf-write';
import {MEDIA_ACCEPT,withMedia} from './u-media';
import {kindLabel,mediaSummary} from './u-material-shelf';
import {DemoBanner,ErrorBox,Loading,Empty,Badge,When,Section} from './u-kit';
import {useProduct,useUnifiedWorkspace} from '../products/product-context';
import {extractFileDocument} from '../../lib/file-text';
import {MarketCenter} from './u-market';
import {ExperienceCenter} from './u-experience';
import {OperationsCenter} from './u-operations';
import {UsageCenter} from './u-usage-center';
import {moneyText} from '../../lib/unified/budget-logic';
import './unified.css';

const STATE_LABEL:Record<string,string>={draft:'草稿',needs_critical_input:'需要补充关键信息',ready:'待启动',queued:'排队中',researching:'查证中',generating_candidates:'构造候选',checking_constraints:'核对约束',comparing:'比较方案',completed:'已完成',completed_with_gaps:'带缺口完成',failed:'失败',cancelled:'已取消',
 published:'已发布',awaiting_upload:'等待上传',uploaded:'已上传',parsing:'解析中',parsed:'已解析',needs_human:'待人工复核',in_progress:'进行中',awaiting_submission:'待提交',awaiting_feedback:'待反馈',needs_revision:'需要修改',not_started:'未开始',blocked:'受阻',paused:'已暂缓'};
const stateLabel=(s:string)=>t(STATE_LABEL[s]??s);
const listSep=()=>currentLang()==='en'?', ':'、';
const KIND_LABEL:Record<string,string>={market_interest:'试用意向',market_event:'意向处理记录',case:'工作台事项',profile_fact:'关于我的资料',profile_snapshot:'资料快照',consent:'授权记录',material:'资料',material_chunk:'资料切片',upload_token:'上传地址',download_token:'下载地址',evidence:'证据',claim:'主张',exploration_run:'探索',branch:'逻辑分支',candidate_plan:'候选路线',constraint_check:'约束核对',decision_package:'决策包',export_doc:'导出文件',guidance_plan:'行动计划',guidance_step:'步骤',attempt:'提交的作品',feedback:'反馈',skill:'方法草稿',skill_version:'方法版本',skill_test_run:'方法测试记录',skill_install:'方法安装',reminder:'提醒',notice:'站内提醒'};
const ACTION_LABEL:Record<string,string>={'material.create':'登记资料','material.upload':'上传原文件','material.parsed':'解析完成','material.download_url':'生成下载地址','material.delete':'删除资料','consent.grant':'授权使用','consent.revoke':'撤回授权'};
const STAGE_LABEL:Record<string,string>={understand:'理解条件',expand:'构造候选',dedupe:'去掉重复',screen:'筛除不可行',research:'查证信息',constraints:'核对硬约束',review:'对抗复核',merge:'归并方案',deliver:'生成交付'};

// ——— connection status ————————————————————————————————————————————————
export function Connection(){
 const {data,error}=useU<any>('/health');
 if(error)return <ErrorBox error={error}/>;if(!data)return null;
 const m=data.model;
 return <div className="u-conn" role="status">
  <span><Badge state={m.configured&&!m.reason?'ok':'warn'} label={m.kind==='demo'?t('示例生成（不是 AI）'):m.configured?(m.reason?t('AI 已配置，但：{reason}',{reason:tx(m.reason)}):t('AI 已连接')):t('AI 尚未连接')}/></span>
  <span><Badge state={data.search.connected?'ok':'warn'} label={data.search.connected?t('网页检索已连接'):t('网页检索未连接')}/></span>
  <span><Badge state="info" label={t('提醒：只有站内提醒')}/></span>
  <span className="pj-muted">{data.worker.lastSliceAt?t('后台任务上次运行：{at}',{at:fmtDate(data.worker.lastSliceAt,true)}):t('后台任务还没有运行过')}</span>
 </div>;
}

// ——— 我的工作台 —————————————————————————————————————————————————————
export function WorkbenchHome({go}:{go:(h:string)=>void}){
 const {data,error,reload,loading}=useU<any>('/workbench');
 const sp=useSpace();
 return <div className="pj-page u-work">
  <DemoBanner/>
  <header className="u-work-head"><h1>{t('我的工作台')}</h1><p className="pj-muted">{t('三项能力可以单独用，也可以接着用：探索出的路线可以转成行动；行动中发现新情况可以重新探索；做好的方法可以装进行动指导。')}</p></header>
  <div className="u-entries">
   <button type="button" className="u-entry" onClick={()=>go('#/explore')}><b>{t('帮我探索')}</b><span>{t('处境和目标还模糊：一次提交，得到可比较的路线、成立条件、证据和第一步验证。')}</span></button>
   <button type="button" className="u-entry" onClick={()=>go('#/act')}><b>{t('带我完成')}</b><span>{t('已经知道要做什么：一步一步做，交出作品，按标准得到反馈再修改。')}</span></button>
   <button type="button" className="u-entry" onClick={()=>go('#/studio')}><b>{t('我要制作方法')}</b><span>{t('把自己的经验、标准和示范做成有版本、有测试的指导方法。')}</span></button>
  </div>
  <Connection/>
  <ErrorBox error={error} onRetry={reload}/>
  {!data&&loading&&<Loading/>}
  {data&&<>
   <Section title={t('今日下一步')}>{data.today.length?<ul className="u-list">{data.today.map((s:any)=><li key={s.stepId}><a href={`#/act/${s.planId}`}><b>{s.instruction}</b></a><span className="pj-muted">{t('来自：{plan}',{plan:s.planTitle})} · {t('完成标准：{done}',{done:s.doneWhen})}</span><Badge state={s.state} label={stateLabel(s.state)}/></li>)}</ul>:<Empty title={t('今天没有待做的步骤')}><p>{t('在「行动指导」里开始一项任务后，这里会显示最重要的一步。')}</p></Empty>}</Section>
   <Section title={t('需要你决定')}>{data.decisions.length?<ul className="u-list">{data.decisions.map((d:any)=><li key={d.type+d.id}><a href={d.type==='run_input'?`#/explore/${d.id}`:d.planId?`#/act/${d.planId}`:'#/act'}>{d.type==='run_input'?t('探索：{title}',{title:d.title}):t('有一份作品等待人工复核')}</a>{d.type==='human_review'&&d.title?<span className="pj-muted">{d.title}</span>:null}<Badge state={d.state} label={stateLabel(d.state)}/></li>)}</ul>:<p className="pj-muted">{t('目前没有等你决定的事。')}</p>}</Section>
   <Section title={t('正在处理')}>{data.running.length?<ul className="u-list">{data.running.map((r:any)=><li key={r.id}><a href={`#/explore/${r.id}`}>{r.question}</a><span className="pj-muted">{r.stage?t('阶段：{stage}',{stage:t(STAGE_LABEL[r.stage]??r.stage)}):''} · {t('已生成 {g} / 计划 {n}，有效候选 {c}',{g:r.counts.generated,n:r.counts.requested,c:r.counts.completed})}</span><Badge state={r.state} label={stateLabel(r.state)}/></li>)}</ul>:<p className="pj-muted">{t('没有正在运行的探索。')}</p>}</Section>
   <Section title={t('已经可用的成果')}>{data.ready.length?<ul className="u-list">{data.ready.map((r:any)=><li key={r.type+r.id}><a href={r.type==='exploration'?`#/explore/${r.id}`:`#/studio/${r.id}`}>{r.title}</a><span className="pj-muted">{r.type==='exploration'?t('探索结果'):t('已发布的方法')} · <When at={r.at}/></span><Badge state={r.state} label={stateLabel(r.state)}/></li>)}</ul>:<p className="pj-muted">{t('还没有完成的成果。')}</p>}</Section>
   {!!data.failed.length&&<Section title={t('失败的任务')}><ul className="u-list">{data.failed.map((f:any)=><li key={f.type+f.id}><span>{f.kind==='material.parse'?t('资料解析'):f.kind==='exploration'||f.kind==='exploration.run'?t('探索'):t('后台任务')}</span><span className="pj-warn">{f.error?tx(f.error):t('没有记录原因')}</span><When at={f.at}/>{f.kind==='material.parse'?<a href="#/settings/data">{t('去资料页处理')}</a>:f.targetId?<a href={`#/explore/${f.targetId}`}>{t('查看')}</a>:null}</li>)}</ul></Section>}
   {!!data.notices.length&&<Section title={t('站内提醒')} aside={<a href="#/inbox">{t('全部提醒')}</a>}><ul className="u-list">{data.notices.map((n:any)=><li key={n.id}><b>{tx(n.title)}</b><span className="pj-muted">{tx(n.body)}</span><When at={n.firedAt}/></li>)}</ul></Section>}
   {sp==='real'&&!data.cases.length&&!data.running.length&&!data.ready.length&&<Empty title={t('这里还是空的')}><p>{t('从上面三个入口之一开始。想先看看完整流程，可以打开示例空间（账户菜单 → 示例空间），示例内容会一直标着“示例”。')}</p></Empty>}
  </>}
 </div>;
}

// ——— settings shell ——————————————————————————————————————————————————
export const SETTINGS_TABS=[['market','产品与试用'],['data','资料与授权'],['reminders','提醒'],['usage','用量与预算'],['account','导出与删除'],['demo','示例空间'],['operations','运营验收台'],['experience','试用与反馈']] as const;
/** `tabs`: a separate product (2026-11-13) shows only the tabs it needs. */
export function SettingsPage({tab,go,reminders,tabs,serviceThread}:{serviceThread?:string;tab:string;go:(h:string)=>void;reminders?:ReactNode;tabs?:readonly string[]}){
 const materialsPage=useUnifiedWorkspace()&&tab==='data';
 const shown=SETTINGS_TABS.filter(([k])=>!tabs||tabs.includes(k));
 return <div className="pj-page u-settings"><DemoBanner/>{!['usage','operations','experience','market'].includes(tab)?<h1>{t(materialsPage?'我的资料':'账户设置')}</h1>:null}
  {!materialsPage?<nav className="pj-tabs" aria-label={t('账户设置')}>{shown.map(([k,l])=><a key={k} href={`#/settings/${k}`} aria-current={tab===k?'page':undefined}>{t(l)}</a>)}</nav>:null}
  {tab==='market'&&<MarketCenter go={go}/>}
  {tab==='experience'&&<ExperienceCenter go={go}/>}
  {tab==='operations'&&<OperationsCenter/>}
  {tab==='data'&&<DataSettings/>}
  {tab==='reminders'&&(reminders??<p className="pj-muted">{t('提醒在「行动指导」的每项任务里订阅。')}</p>)}
  {tab==='usage'&&<UsageSettings thread={serviceThread}/>}
  {tab==='account'&&<AccountSettings go={go}/>}
  {tab==='demo'&&<DemoSettings go={go}/>}
 </div>;
}

// ——— 资料与授权 ——————————————————————————————————————————————————————
const LICENSES=[['own_work','我自己写的'],['licensed','有许可'],['permission_granted','已获作者同意'],['public','公开资料'],['unknown','不确定']] as const;
const FACT_KINDS=[['fact','事实'],['preference','偏好'],['constraint','约束'],['inference','推断'],['unknown','未知'],['self_judgment','自我判断']] as const;
async function extract(file:File){
 const d=await extractFileDocument(file);
 if(d.pdf){let text='';const pages:{page:number;start:number}[]=[];for(const p of d.pdf.pages){pages.push({page:p.page,start:text.length});text+=p.text+'\n';}return{text,pages,emptyPages:d.pdf.pages.filter(p=>p.status!=='text').map(p=>p.page)};}
 return{text:d.text};
}
/** A PDF fetched by link (papers, patents) may be larger than a hand-picked upload: up to 8 MiB, 150 pages, 200,000 characters. */
export async function extractLinked(file:File){
 if(!/\.pdf$/i.test(file.name))return extract(file);
 const {extractPdfDocument}=await import('../../lib/file-text');
 const pdf=await extractPdfDocument(new Uint8Array(await file.arrayBuffer()),{maxBytes:8*1024*1024,maxPages:150,maxText:200000});
 let text='';const pages:{page:number;start:number}[]=[];for(const p of pdf.pages){pages.push({page:p.page,start:text.length});text+=p.text+'\n';}return{text,pages};
}
export {extract as extractUpload};
export const UPLOAD_ACCEPT='.pdf,.docx,.txt,.md,.markdown,.csv,.json,.srt,.vtt,.html,.htm';
const hostOf=(x:string)=>{try{return new URL(x).hostname.replace(/^www\./,'');}catch{return x;}};
const clock=(n:number)=>{const h=Math.floor(n/3600),m=Math.floor(n%3600/60),x=Math.floor(n%60);const two=(v:number)=>String(v).padStart(2,'0');return h?`${h}:${two(m)}:${two(x)}`:`${two(m)}:${two(x)}`;};
/** Where a material came from: the link it was imported from, or what a subtitle file covers. */
export function MaterialOrigin({m}:{m:any}){
 return <>{m.source?.url?<span className="pj-muted u-origin"> · {t('来自')} <a href={m.source.url} target="_blank" rel="noreferrer noopener">{hostOf(m.source.url)}</a></span>:null}
  {m.media?.kind==='subtitles'?<span className="pj-muted u-origin"> · {t('视频字幕：{n} 段',{n:m.media.cues})}{m.media.duration?' · '+t('时长 {d}',{d:clock(m.media.duration)}):''}</span>:null}
  {m.mediaInfo&&m.parse?.state==='parsed'?<span className="pj-muted u-origin"> · {kindLabel(m)}{mediaSummary(m)?' · '+mediaSummary(m):''}{m.mediaInfo.gaps?.length?' · '+t('{n} 处读不出或要核对',{n:m.mediaInfo.gaps.length}):''}</span>:null}</>;
}
/** Import by link: a web page's main text, a PDF, a subtitle file or plain text. */
export function UrlImport({license,onDone,onImported,onBusyChange,disabled=false}:{license:string;onDone:()=>void;onImported?:(materialId:string)=>Promise<void>|void;onBusyChange?:(busy:boolean)=>void;disabled?:boolean}){
 const slot=localDraftScope('url-import-pdf',currentProduct()??'workspace');
 const readPending=()=>{try{const p=JSON.parse(localStorage.getItem(slot)||'null');return p&&typeof p.id==='string'&&typeof p.url==='string'?p:null;}catch{return null;}};
 const [pdf,setPdf]=useState<{id:string;url:string;license:string}|null>(readPending),[url,setUrl]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null),[msg,setMsg]=useState('');
 const create=useShelfWrite('material-url-import'),process=useShelfWrite('material-url-pdf'),lock=useRef(false);
 const uncertain=create.uncertain||process.uncertain;
 useEffect(()=>{setPdf(readPending());},[slot]);
 useEffect(()=>{onBusyChange?.(busy||uncertain);},[busy,uncertain,onBusyChange]);
 const go=async(e:FormEvent)=>{e.preventDefault();if(lock.current||disabled||(!url.trim()&&!pdf&&!uncertain))return;lock.current=true;setBusy(true);setErr(null);setMsg('');
  try{
   let pending=pdf,material:any;
   if(!pending){const r=await create.run(create.uncertain?undefined:{method:'POST',path:'/materials/from-url',body:{url:url.trim(),license,...(currentProduct()?{product:currentProduct()}:{})}}) as any;if(!r)return;material=r.material;
    if(r.needsBrowserText){pending={id:material.id,url:material.source?.url??url.trim(),license:material.license};setPdf(pending);localStorage.setItem(slot,JSON.stringify(pending));}
   }
   if(pending){
    const r=await u<any>('GET','/materials/'+encodeURIComponent(pending.id));material=r.material;
    if(process.uncertain){if(!await process.run())return;}
    else if(!['queued','parsing','parsed'].includes(material.parse.state)){
     const result=await readStoredPdf(material,extractLinked,newKey(),body=>process.run({method:'POST',path:'/materials/'+pending!.id+'/process',body}));if(!result)return;
    }
    localStorage.removeItem(slot);setPdf(null);
   }
   if(!material)return;
   setMsg(t('已导入「{title}」，正在后台读取正文。',{title:material.title}));setUrl('');await onImported?.(material.id);onDone();
  }catch(x){setErr(x as UError);}finally{lock.current=false;setBusy(false);}
 };
 return <form className="u-upload u-url" onSubmit={go}>
  <label className="u-grow">{t('或者填网址导入（网页、论文或专利的 PDF、字幕文件；需要登录或付费的网页不会绕过）')}<input type="url" inputMode="url" value={pdf?.url??url} disabled={disabled||busy||uncertain||!!pdf} maxLength={2000} placeholder="https://" onChange={e=>setUrl(e.target.value)}/></label>
  <button className="pj-btn" disabled={disabled||busy||(!url.trim()&&!pdf&&!uncertain)}>{busy?t('正在导入…'):uncertain?t('确认上次操作结果'):pdf?t('读取文字'):t('导入网址')}</button>
  {msg?<p role="status" className="u-wide">{msg}</p>:null}<ErrorBox error={err??create.error??process.error}/>
 </form>;
}
function DataSettings(){
 const [materialSearch,setMaterialSearch]=useState(''),[materialPages,setMaterialPages]=useState<string[]>([]);
 const mats=useU<any>('/materials?page=1&q='+encodeURIComponent(materialSearch.trim())+(materialPages.length?'&cursor='+encodeURIComponent(materialPages.at(-1)!):'')),facts=useU<any>('/profile/facts'),cases=useU<any>('/cases');
 const [file,setFile]=useState<File|null>(null),[license,setLicense]=useState('own_work'),[busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null),[msg,setMsg]=useState('');
 const [open,setOpen]=useState<string|null>(null);const upRef=useRef<{sig:string;st:UploadState}|null>(null);
 // a separate product lists its own materials; the rest stay where they were added
 const all:any[]=mats.error?[]:mats.data?.materials??[],own=ownMaterials<any>(all),elsewhere=all.length-own.length;
 // 教学制作台 has no 事项 and no facts about the person: those two sections belong to 破局AI and 分身指导
 const teach=useProduct()==='teach';
 const upload=async(e:FormEvent)=>{e.preventDefault();if(!file||busy)return;setBusy(true);setErr(null);setMsg('');
  const sig=[file.name,file.size,file.lastModified,license].join('|');if(upRef.current?.sig!==sig)upRef.current={sig,st:{}};
  try{await uploadFile(file,license,withMedia(extract),upRef.current.st);upRef.current=null;setMsg(t('已上传，正在后台解析。'));setFile(null);await mats.reload();}catch(x){setErr(x as UError);}finally{setBusy(false);}};
 const readPdf=async(m:any)=>{setErr(null);try{await readStoredPdf(m,extractLinked);await mats.reload();}catch(x){setErr(x as UError);}};
 const del=async(m:any)=>{if(!confirm(t('删除「{title}」？原文件、切片和所有事项里的引用会一起删除，不能恢复。已冻结的探索快照只保留标题和指纹。',{title:m.title})))return;try{await u('DELETE',`/materials/${m.id}`);await mats.reload();}catch(x){setErr(x as UError);}};
 const download=async(m:{id:string;title:string})=>{setErr(null);try{await downloadStoredMaterial(m);}catch(x){setErr(x as UError);}};
 const retry=async(m:any)=>{try{await u('POST',`/materials/${m.id}/process`,{},{idem:newKey()});await mats.reload();}catch(x){setErr(x as UError);}};
 return <>
  <Section title={t('资料库')}>
   <p className="pj-muted">{t('原文件、抽取出的文字和页码位置都保留在这里。资料不会自动进入任何任务：在下面的“事项”里选择后，那个事项才能使用它。')}</p>
   <form className="u-upload" onSubmit={upload}>
    <label>{t('选择文件（PDF、Word、txt、md、csv、json、视频字幕 srt/vtt、网页 html，最大 8 MiB；PDF 和 Word 的文字在浏览器里读取，最大 2 MiB；图片、视频、录音见下方说明）')}<input type="file" accept={UPLOAD_ACCEPT+','+MEDIA_ACCEPT} onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
    <label>{t('使用权')}<select value={license} onChange={e=>setLicense(e.target.value)}>{LICENSES.map(([k,l])=><option key={k} value={k}>{t(l)}</option>)}</select></label>
    <button className="pj-btn primary" disabled={!file||busy}>{busy?t('正在上传…'):t('上传')}</button>
   </form>
   <UrlImport license={license} onDone={()=>void mats.reload()}/>
   <p className="pj-muted u-small">{t('图片（png、jpg、webp）里的文字用模型识别；视频（mp4、mov、webm，最大 25 MiB、30 分钟以内）在浏览器里取画面，讲话按字幕文件读，没有字幕时用模型转写；录音（m4a、mp3、wav）同样转写。这些读取会按「用量与预算」里的价格计费，读不出的部分会写明。视频网页本身读不到讲课内容，可以上传视频文件或它的字幕。')}</p>
   {msg&&<p role="status">{msg}</p>}<ErrorBox error={err}/><ErrorBox error={mats.error} onRetry={mats.reload}/>
   <label>{t('搜索我的资料')}<input type="search" maxLength={160} value={materialSearch} onChange={e=>{setMaterialSearch(e.target.value);setMaterialPages([]);}}/></label>
   <div className="co-actions"><button type="button" className="pj-btn quiet" disabled={!materialPages.length||mats.loading} onClick={()=>setMaterialPages(materialPages.slice(0,-1))}>{t('上一页')}</button><span>{materialPages.length+1} · {mats.error?'—':mats.data?.total??'—'}</span><button type="button" className="pj-btn quiet" disabled={mats.loading||!!mats.error||!mats.data?.nextCursor} onClick={()=>mats.data?.nextCursor&&setMaterialPages([...materialPages,mats.data.nextCursor])}>{t('下一页')}</button></div>
   {!mats.error&&mats.data&&(own.length?<table className="pj-table u-table"><thead><tr><th>{t('资料')}</th><th>{t('状态')}</th><th>{t('使用权')}</th><th>{t('大小')}</th><th>{t('操作')}</th></tr></thead><tbody>
    {own.map((m:any)=><tr key={m.id}><td>{m.title} · {t('版本 {n}',{n:m.version})}<MaterialOrigin m={m}/>{m.parse.truncated&&<span className="pj-warn"> {t('（文字过长，只读入了前面一部分）')}</span>}</td>
     <td><Badge state={m.parse.state} label={stateLabel(m.parse.state)}/>{m.parse.error&&<span className="pj-warn"> {tx(m.parse.error)}</span>}{m.parse.chars!==null&&<span className="pj-muted"> {t('{n} 字',{n:m.parse.chars})}{m.parse.pages?' · '+t('{n} 页',{n:m.parse.pages}):''}</span>}</td>
     <td>{t(LICENSES.find(x=>x[0]===m.license)?.[1]??m.license)}</td><td>{Math.ceil(m.size/1024)} KB</td>
     <td className="u-actions"><button type="button" className="pj-btn quiet" onClick={()=>setOpen(open===m.id?null:m.id)}>{t('切片')}</button>{m.originalMissing?<span className="pj-muted">{t('原文件不在这个账户里（从导出文件恢复，只有文字）')}</span>:m.hash&&<button type="button" className="pj-btn quiet" onClick={()=>void download(m)}>{t('下载原文件')}</button>}{m.parse.state==='failed'&&!m.originalMissing&&!(m.source&&m.mime==='application/pdf')&&<button type="button" className="pj-btn quiet" onClick={()=>void retry(m)}>{t('重新解析')}</button>}{m.source&&m.mime==='application/pdf'&&['uploaded','failed'].includes(m.parse.state)&&<button type="button" className="pj-btn quiet" onClick={()=>void readPdf(m)}>{t('读取文字')}</button>}<button type="button" className="pj-btn quiet pj-danger" onClick={()=>void del(m)}>{t('删除')}</button></td></tr>)}
   </tbody></table>:<Empty title={t('还没有资料')}/>)}
   {mats.data&&elsewhere>0?<p className="pj-muted u-small">{t('另外还有 {n} 份资料是在其它产品里添加的，不在这里列出。',{n:elsewhere})}</p>:null}
   {open&&<MaterialChunks id={open}/>}
  </Section>
  {!teach&&<Section title={t('关于我的资料')}><FactsEditor facts={facts} cases={cases.data?.cases??[]}/></Section>}
  {!teach&&<Section title={t('事项正在使用的资料')}><CaseLinks cases={cases} materials={own} facts={facts.data?.facts??[]}/></Section>}
 </>;
}
function MaterialChunks({id}:{id:string}){
 const {data,error}=useU<any>(`/materials/${id}`);if(error)return <ErrorBox error={error}/>;if(!data)return <Loading/>;
 return <div className="pj-card u-chunks"><p>{t('{n} 个切片，按原文位置排列。标出“含指令性文字”的段落只当作资料，不会被执行。',{n:data.chunks.length})}</p>
  <ol>{data.chunks.map((c:any)=><li key={c.index}><span className="u-mono">{c.page?t('第 {p} 页',{p:c.page})+' · ':''}{c.start}–{c.end}</span>{c.signals?<Badge state="warn" label={t('含指令性文字')}/>:null}<span className="pj-muted"> {c.preview}</span></li>)}</ol>
  <details><summary>{t('处理记录')}</summary><ul>{data.history.map((h:any,i:number)=><li key={i}><When at={h.at}/> {t(ACTION_LABEL[h.action]??'其他处理')}</li>)}</ul></details></div>;
}
function FactsEditor({facts,cases}:{facts:ReturnType<typeof useU<any>>;cases:any[]}){
 const [text,setText]=useState(''),[kind,setKind]=useState('fact'),[sensitive,setSensitive]=useState(false),[scope,setScope]=useState('global'),[caseId,setCaseId]=useState(''),[err,setErr]=useState<UError|null>(null);
 const add=async(e:FormEvent)=>{e.preventDefault();if(!text.trim())return;setErr(null);try{await u('POST','/profile/facts',{text,kind,sensitive,scope,caseIds:scope==='case'&&caseId?[caseId]:[]});setText('');await facts.reload();}catch(x){setErr(x as UError);}};
 const patch=async(f:any,p:any)=>{setErr(null);try{await u('PATCH',`/profile/facts/${f.id}`,{version:f.version,...p});await facts.reload();}catch(x){setErr(x as UError);}};
 const del=async(f:any)=>{if(!confirm(t('删除这条资料？')))return;try{await u('DELETE',`/profile/facts/${f.id}`);await facts.reload();}catch(x){setErr(x as UError);}};
 return <>
  <p className="pj-muted">{t('事实、偏好、约束和推断分开记。标为“敏感”的资料不会自动进入任何任务。')}</p>
  <form className="u-fact-form" onSubmit={add}>
   <label className="u-grow">{t('内容')}<input value={text} maxLength={600} onChange={e=>setText(e.target.value)} placeholder={t('例如：每周最多能拿出 10 小时')}/></label>
   <label>{t('类型')}<select value={kind} onChange={e=>setKind(e.target.value)}>{FACT_KINDS.map(([k,l])=><option key={k} value={k}>{t(l)}</option>)}</select></label>
   <label>{t('范围')}<select value={scope} onChange={e=>setScope(e.target.value)}><option value="global">{t('可在多个事项里选用')}</option><option value="case">{t('只用于一个事项')}</option></select></label>
   {scope==='case'&&<label>{t('所属事项')}<select value={caseId} onChange={e=>setCaseId(e.target.value)}><option value="">{t('请选择')}</option>{cases.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
   <label className="u-check"><input type="checkbox" checked={sensitive} onChange={e=>setSensitive(e.target.checked)}/>{t('敏感')}</label>
   <button className="pj-btn">{t('添加')}</button>
  </form><ErrorBox error={err}/><ErrorBox error={facts.error} onRetry={facts.reload}/>
  {facts.data&&(facts.data.facts.length?<ul className="u-list">{facts.data.facts.map((f:any)=><li key={f.id}><span>{f.text}</span>
   <select aria-label={t('类型')} value={f.kind} onChange={e=>void patch(f,{kind:e.target.value})}>{FACT_KINDS.map(([k,l])=><option key={k} value={k}>{t(l)}</option>)}</select>
   {f.sensitive&&<Badge state="warn" label={t('敏感')}/>}<span className="pj-muted">{f.scope==='global'?t('可选用'):t('单个事项')}</span>
   <button type="button" className="pj-btn quiet" onClick={()=>void patch(f,{sensitive:!f.sensitive})}>{f.sensitive?t('取消敏感'):t('标为敏感')}</button>
   <button type="button" className="pj-btn quiet pj-danger" onClick={()=>void del(f)}>{t('删除')}</button></li>)}</ul>:<Empty title={t('还没有记录关于你的资料')}/>)}
 </>;
}
function CaseLinks({cases,materials,facts}:{cases:ReturnType<typeof useU<any>>;materials:any[];facts:any[]}){
 const [sel,setSel]=useState(''),[title,setTitle]=useState(''),[err,setErr]=useState<UError|null>(null);
 const ctx=useU<any>(sel?`/cases/${sel}/context`:null,[sel]);
 const [obj,setObj]=useState(''),[purpose,setPurpose]=useState('');
 const create=async(e:FormEvent)=>{e.preventDefault();if(!title.trim())return;try{const r=await u<any>('POST','/cases',{title,goal:''},{idem:newKey()});setTitle('');await cases.reload();setSel(r.case.id);}catch(x){setErr(x as UError);}};
 const link=async(e:FormEvent)=>{e.preventDefault();if(!obj||!purpose.trim())return;const [kind,id]=obj.split(':');setErr(null);try{await u('POST',`/cases/${sel}/links`,{objectKind:kind,objectId:id,purpose});setObj('');setPurpose('');await ctx.reload();}catch(x){setErr(x as UError);}};
 const unlink=async(consentId:string)=>{try{await u('DELETE',`/cases/${sel}/links/${consentId}`);await ctx.reload();}catch(x){setErr(x as UError);}};
 return <>
  <p className="pj-muted">{t('一个事项只读你为它选的资料。在这里能看到每个事项正在使用哪些资料，随时撤回。')}</p>
  <div className="u-actions"><label>{t('选择事项')}<select value={sel} onChange={e=>setSel(e.target.value)}><option value="">{t('请选择')}</option>{(cases.data?.cases??[]).map((c:any)=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
   <form onSubmit={create} className="u-inline"><label>{t('新事项')}<input value={title} maxLength={120} onChange={e=>setTitle(e.target.value)}/></label><button className="pj-btn">{t('建立')}</button></form></div>
  <ErrorBox error={err}/>
  {sel&&ctx.data&&<div className="pj-card">
   <h3>{ctx.data.case.title}</h3>
   {ctx.data.materials.length+ctx.data.facts.length?<ul className="u-list">{ctx.data.materials.map((m:any)=><li key={m.consentId}><b>{m.title}</b><span className="pj-muted">{t('用途：{p}',{p:m.purpose})} · {t('授权于')} <When at={m.grantedAt}/></span><button type="button" className="pj-btn quiet" onClick={()=>void unlink(m.consentId)}>{t('撤回')}</button></li>)}
    {ctx.data.facts.map((f:any)=><li key={f.id}><span>{f.text}</span>{f.consentId?<button type="button" className="pj-btn quiet" onClick={()=>void unlink(f.consentId)}>{t('撤回')}</button>:<span className="pj-muted">{t('只属于这个事项')}</span>}</li>)}</ul>:<p className="pj-muted">{t('这个事项还没有使用任何资料。')}</p>}
   <form onSubmit={link} className="u-fact-form"><label className="u-grow">{t('加入资料')}<select value={obj} onChange={e=>setObj(e.target.value)}><option value="">{t('请选择')}</option>
    {materials.filter(m=>m.parse.state==='parsed').map(m=><option key={m.id} value={'material:'+m.id}>{t('资料：{title}',{title:m.title})}</option>)}
    {facts.filter(f=>f.scope==='global').map(f=><option key={f.id} value={'profile_fact:'+f.id}>{(f.sensitive?t('（敏感）'):'')+f.text.slice(0,40)}</option>)}</select></label>
    <label className="u-grow">{t('用途')}<input value={purpose} maxLength={200} onChange={e=>setPurpose(e.target.value)} placeholder={t('例如：探索换岗方向')}/></label><button className="pj-btn">{t('授权使用')}</button></form>
  </div>}
 </>;
}

// ——— 用量与预算 ———————————————————————————————————————————————————————
const M=1e6;
function UsageSettings({thread}:{thread?:string}){return <UsageCenter thread={thread} operatorSettings={<OperatorBudgetSettings/>}/>;}
function OperatorBudgetSettings(){
 const {data,error,reload}=useU<any>('/usage');const b=useU<any>('/settings/budget');
 const [draft,setDraft]=useState<any|null>(null),[err,setErr]=useState<UError|null>(null),[saved,setSaved]=useState('');
 const cfg=draft??b.data?.config;
 const edit=(p:any)=>setDraft({...(draft??b.data.config),...p});
 const row=(i:number,p:any)=>edit({prices:cfg.prices.map((x:any,j:number)=>j===i?{...x,...p}:x)});
 const save=async(e:FormEvent)=>{e.preventDefault();setErr(null);setSaved('');try{await u('PUT','/settings/budget',{version:b.data.version,config:draft});setDraft(null);await b.reload();await reload();setSaved(t('已保存。'));}catch(x){setErr(x as UError);}};
 const num=(v:string)=>{const n=Number(v);return Number.isFinite(n)?n:0;};
 return <>
  <Section title={t('本月用量')}>{error?<ErrorBox error={error} onRetry={reload}/>:!data?<Loading/>:<dl className="u-kv">
   <dt>{t('调用次数')}</dt><dd>{data.month.calls}</dd>
   <dt>{t('已结算')}</dt><dd>{moneyText(data.month.spent,data.month.config.currency)}</dd>
   <dt>{t('已用及预留')}</dt><dd>{moneyText(data.month.held,data.month.config.currency)}{data.month.unknown?' · '+t('{n} 次结果未知，按最大可能费用计',{n:data.month.unknown}):''}</dd>
   <dt>{t('每月上限')}</dt><dd>{data.month.config.monthlyLimit===null?t('未设置'):moneyText(data.month.config.monthlyLimit,data.month.config.currency)}</dd>
  </dl>}</Section>
  <Section title={t('价格表与金额上限')}>
   <p className="pj-muted">{t('这里不内置任何价格。请按你的模型供应商当前的价格页填写，并写明来源和核对日期。没有价格表或没有上限时，新功能里的付费调用会被拒绝。估算只是范围，不是报价。')}</p>
   {b.error&&<ErrorBox error={b.error} onRetry={b.reload}/>}
   {cfg&&<form onSubmit={save} className="u-budget">
    <div className="u-actions"><label>{t('币种')}<input value={cfg.currency} maxLength={3} onChange={e=>edit({currency:e.target.value.toUpperCase()})}/></label>
     <label>{t('单次任务上限')}<input type="number" min={0} step="any" value={cfg.runLimit===null?'':cfg.runLimit/M} onChange={e=>edit({runLimit:e.target.value===''?null:Math.round(num(e.target.value)*M)})}/></label>
     <label>{t('每月上限')}<input type="number" min={0} step="any" value={cfg.monthlyLimit===null?'':cfg.monthlyLimit/M} onChange={e=>edit({monthlyLimit:e.target.value===''?null:Math.round(num(e.target.value)*M)})}/></label></div>
    <table className="pj-table u-table"><thead><tr><th>{t('模型')}</th><th>{t('输入 / 百万 token')}</th><th>{t('缓存输入 / 百万 token')}</th><th>{t('输出 / 百万 token')}</th><th>{t('每次网页检索')}</th><th>{t('每分钟转写')}</th><th>{t('来源')}</th><th>{t('核对日期')}</th><th/></tr></thead><tbody>
     {cfg.prices.map((p:any,i:number)=><tr key={i}><td><input aria-label={t('模型')} value={p.model} onChange={e=>row(i,{model:e.target.value})}/></td>
      <td><input aria-label={t('输入价格')} type="number" min={0} step="0.0001" value={p.inputPerMillion/M} onChange={e=>row(i,{inputPerMillion:Math.round(num(e.target.value)*M)})}/></td>
      <td><input aria-label={t('缓存输入价格')} type="number" min={0} step="0.0001" value={p.cachedInputPerMillion===null?'':p.cachedInputPerMillion/M} onChange={e=>row(i,{cachedInputPerMillion:e.target.value===''?null:Math.round(num(e.target.value)*M)})}/></td>
      <td><input aria-label={t('输出价格')} type="number" min={0} step="0.0001" value={p.outputPerMillion/M} onChange={e=>row(i,{outputPerMillion:Math.round(num(e.target.value)*M)})}/></td>
      <td><input aria-label={t('检索价格')} type="number" min={0} step="0.0001" value={p.searchPerCall===null?'':p.searchPerCall/M} onChange={e=>row(i,{searchPerCall:e.target.value===''?null:Math.round(num(e.target.value)*M)})}/></td>
      <td><input aria-label={t('每分钟转写价格')} type="number" min={0} step="any" value={p.audioPerMinute==null?'':p.audioPerMinute/M} onChange={e=>row(i,{audioPerMinute:e.target.value===''?null:Math.round(num(e.target.value)*M)})}/></td>
      <td><input aria-label={t('来源')} value={p.source} onChange={e=>row(i,{source:e.target.value})}/></td>
      <td><input aria-label={t('核对日期')} type="date" value={p.checkedOn} onChange={e=>row(i,{checkedOn:e.target.value})}/></td>
      <td><button type="button" className="pj-btn quiet" onClick={()=>edit({prices:cfg.prices.filter((_:any,j:number)=>j!==i)})}>{t('删除')}</button></td></tr>)}
    </tbody></table>
    <div className="u-actions"><button type="button" className="pj-btn" onClick={()=>edit({prices:[...cfg.prices,{model:'',currency:cfg.currency,inputPerMillion:0,cachedInputPerMillion:null,outputPerMillion:0,searchPerCall:null,source:'',checkedOn:new Date().toISOString().slice(0,10)}]})}>{t('加一行价格')}</button>
     <button className="pj-btn primary" disabled={!draft}>{t('保存')}</button>{draft&&<button type="button" className="pj-btn quiet" onClick={()=>setDraft(null)}>{t('放弃修改')}</button>}</div>
    <ErrorBox error={err}/>{saved&&<p role="status">{saved}</p>}
   </form>}
  </Section>
  {data&&!!data.calls.length&&<Section title={t('最近的调用记录')}><table className="pj-table u-table"><thead><tr><th>{t('时间')}</th><th>{t('模型')}</th><th>{t('状态')}</th><th>{t('预留')}</th><th>{t('结算')}</th><th>{t('token（输入 / 输出）')}</th></tr></thead><tbody>
   {data.calls.map((c:any)=><tr key={c.id}><td><When at={c.created_at}/></td><td>{c.model}</td><td>{t(({reserved:'已预留',dispatched:'已发出',settled:'已结算',released:'已释放',unknown:'结果未知'} as any)[c.state]??c.state)}</td><td>{moneyText(c.reserved,c.currency)}</td><td>{c.settled===null?'—':moneyText(c.settled,c.currency)}</td><td>{c.input_tokens??'—'} / {c.output_tokens??'—'}</td></tr>)}
  </tbody></table></Section>}
 </>;
}

// ——— 导出与删除 ———————————————————————————————————————————————————————
function AccountSettings({go}:{go:(h:string)=>void}){
 const [err,setErr]=useState<UError|null>(null),[msg,setMsg]=useState(''),[preview,setPreview]=useState<any>(null),[phrase,setPhrase]=useState('');
 // the three separate products (2026-11-13) share one set of data: say so where it can be deleted
 const separate=useProduct()!=='all';
 const exp=async()=>{setErr(null);try{const v=await u('GET','/account/export');const url=URL.createObjectURL(new Blob([JSON.stringify(v,null,1)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=t('统一工作台-导出-{date}.json',{date:new Date().toISOString().slice(0,10)});a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);setMsg(t('已下载。文件只在你的电脑上。'));}catch(x){setErr(x as UError);}};
 const prev=async()=>{setErr(null);try{setPreview(await u('GET','/account/deletion-preview'));}catch(x){setErr(x as UError);}};
 const del=async(e:FormEvent)=>{e.preventDefault();setErr(null);try{await u('POST','/account/delete',{phrase});setPreview(null);setPhrase('');setMsg(t('统一工作台的数据已删除。'));go('#/');}catch(x){setErr(x as UError);}};
 return <>
  {separate&&<p className="pj-warn" role="note">{t('破局探索、教学 Skill 制作和个人行动指导用的是同一份数据：这里的导出、删除和恢复，对三个产品同时生效。')}</p>}
  <Section title={t('导出')}><p className="pj-muted">{t('导出统一工作台里属于你的全部记录、费用记录和处理记录。原文件不内嵌，可在资料页逐个下载。')}</p><button type="button" className="pj-btn" onClick={()=>void exp()}>{t('下载导出文件')}</button></Section>
  <Section title={t('删除')}><p className="pj-muted">{t('删除统一工作台的数据：事项、资料（含原文件和切片）、探索、行动、方法、提醒。先看清单，再输入确认语。')}</p>
   {!preview?<button type="button" className="pj-btn" onClick={()=>void prev()}>{t('查看会删除什么')}</button>:<div className="pj-card">
    <ul>{preview.records.map((r:any)=><li key={r.kind}>{t('{kind}：{n} 条',{kind:t(KIND_LABEL[r.kind]??'其他记录'),n:r.n})}</li>)}<li>{t('原文件：{n} 个',{n:preview.originalFiles})}</li>{preview.runningJobs?<li className="pj-warn">{t('{n} 项后台任务会停止',{n:preview.runningJobs})}</li>:null}</ul>
    <p><b>{t('会保留：')}</b></p><ul>{preview.keeps.map((k:string)=><li key={k}>{tx(k)}</li>)}</ul><p><b>{t('不在这次范围：')}</b></p><ul>{preview.notIncluded.map((k:string)=><li key={k}>{tx(k)}</li>)}</ul><p className="pj-muted">{tx(preview.backups)}</p>
    <form onSubmit={del} className="u-inline"><label>{t('输入「{phrase}」确认',{phrase:preview.phrase})}<input value={phrase} onChange={e=>setPhrase(e.target.value)}/></label><button className="pj-btn pj-danger" disabled={phrase!==preview.phrase}>{t('永久删除')}</button></form>
   </div>}
  </Section>
  <ErrorBox error={err}/>{msg&&<p role="status">{msg}</p>}
  <RestoreSection go={go}/>
 </>;
}
/** The /api/v2 route layer reads at most 8 MiB of request body; the file is sent as compact JSON. */
const RESTORE_LIMIT=8*1024*1024;
function RestoreSection({go}:{go:(h:string)=>void}){
 const [file,setFile]=useState<unknown>(null),[preview,setPreview]=useState<any>(null),[busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null),[note,setNote]=useState(''),[msg,setMsg]=useState('');
 const [inputKey,setInputKey]=useState(0);
 const reset=()=>{setFile(null);setPreview(null);setNote('');setErr(null);setInputKey(k=>k+1);};
 const pick=async(f:File|null)=>{setErr(null);setNote('');setMsg('');setPreview(null);setFile(null);if(!f)return;
  const tooBig=t('这个文件超过 8 MiB：网页提交的内容最多 8 MiB，不能从网页恢复。');
  if(f.size>RESTORE_LIMIT*4){setNote(tooBig);return;}
  setBusy(true);
  try{
   let v:unknown;try{v=JSON.parse(await f.text());}catch{setNote(t('这个文件不是有效的 JSON，不能用来恢复。'));return;}
   if(new TextEncoder().encode(JSON.stringify({confirm:true,export:v})).length>RESTORE_LIMIT){setNote(tooBig);return;}
   setPreview(await u('POST','/account/import-preview',v));setFile(v);
  }catch(x){setErr(x as UError);}finally{setBusy(false);}};
 const restore=async()=>{if(!file||busy)return;setBusy(true);setErr(null);
  try{const r=await u<any>('POST','/account/import',{confirm:true,export:file});reset();setMsg(t('已恢复 {n} 条记录。',{n:r.imported}));go('#/');}
  catch(x){setErr(x as UError);}finally{setBusy(false);}};
 return <Section title={t('从导出文件恢复')}>
  <p className="pj-muted">{t('只能恢复到空的工作台：如果这里已经有内容，请先下载导出文件，再删除统一工作台的数据，然后恢复。')}</p>
  <p className="pj-muted">{t('导出文件里没有原文件：恢复后资料只有文字和切片，原文件需要重新上传。没有完成的探索会停下，提醒恢复后是暂停的，费用记录和处理记录不会导入。')}</p>
  <label>{t('选择导出文件（.json）')}<input key={inputKey} type="file" accept=".json,application/json" disabled={busy} onChange={e=>void pick(e.target.files?.[0]??null)}/></label>
  {busy&&<Loading/>}
  {note&&<p className="pj-warn" role="alert">{note}</p>}
  {preview&&<div className="pj-card">
   <p>{t('文件里有 {n} 条可以恢复的记录：',{n:preview.records})}</p>
   <p>{t('{n} 组已保存成果可恢复阅读与手改。',{n:preview.readableSavedMessages??0})}</p>
   {preview.recoveryNote?<p className="pj-muted">{tx(preview.recoveryNote)}</p>:null}
   {preview.exportedAt&&<p className="pj-muted">{t('导出时间：')}<When at={preview.exportedAt}/></p>}
   <ul>{preview.counts.map((r:any)=><li key={r.kind}>{t('{kind}：{n} 条',{kind:t(KIND_LABEL[r.kind]??'其他记录'),n:r.n})}</li>)}</ul>
   <ul>
    {preview.materialsWithoutOriginal?<li className="pj-warn">{t('{n} 份资料的原文件不会恢复（导出文件里没有原文件），只恢复文字和切片。',{n:preview.materialsWithoutOriginal})}</li>:null}
    {preview.runsStopped?<li>{t('{n} 项没有完成的探索会停下，可以修订后重新开始。',{n:preview.runsStopped})}</li>:null}
    {preview.tasksStopped?<li>{t('{n} 项正在等待的 AI 处理会停下，可以重新发起。',{n:preview.tasksStopped})}</li>:null}
    {preview.remindersPaused?<li>{t('{n} 条提醒会暂停，需要时再打开。',{n:preview.remindersPaused})}</li>:null}
   </ul>
   {preview.problemCount?<><p className="pj-warn"><b>{t('文件有 {n} 处问题，不能恢复：',{n:preview.problemCount})}</b></p><ul>{preview.problems.map((p:any,i:number)=><li key={i}>{tx(p.message)}</li>)}</ul></>:null}
   {!preview.workspaceEmpty&&<p className="pj-warn">{t('当前工作台里已经有内容，不能恢复。请先下载导出文件，再删除统一工作台的数据，然后恢复。')}</p>}
   {preview.runningJobs?<p className="pj-warn">{t('还有后台任务没有停下，请过两分钟再试。')}</p>:null}
   <div className="u-actions"><button type="button" className="pj-btn primary" disabled={!preview.canImport||busy} onClick={()=>void restore()}>{t('确认恢复')}</button><button type="button" className="pj-btn quiet" onClick={reset}>{t('取消')}</button></div>
  </div>}
  <ErrorBox error={err}/>{msg&&<p role="status">{msg}</p>}
 </Section>;
}

// ——— 示例空间 ———————————————————————————————————————————————————————
function DemoSettings({go}:{go:(h:string)=>void}){
 const sp=useSpace();const [err,setErr]=useState<UError|null>(null),[msg,setMsg]=useState('');
 const seed=async()=>{setErr(null);try{const r=await u<any>('POST','/demo/seed');setMsg(t('已放入示例内容：{list}',{list:r.seeded.map((x:string)=>tx(x)).join(listSep())}));}catch(x){setErr(x as UError);}};
 return <Section title={t('示例空间')}>
  <p>{t('示例空间和你的真实数据完全分开：里面的探索、指导和方法都是写好的示例，不是 AI 的真实结果，不计入用量和效果统计，页面上一直标着“示例”。')}</p>
  {sp==='real'?<button type="button" className="pj-btn primary" onClick={()=>{setSpace('demo');go('#/');}}>{t('进入示例空间')}</button>:<div className="u-actions"><button type="button" className="pj-btn" onClick={()=>void seed()}>{t('放入示例内容')}</button><button type="button" className="pj-btn primary" onClick={()=>{setSpace('real');go('#/');}}>{t('回到我的空间')}</button></div>}
  <ErrorBox error={err}/>{msg&&<p role="status">{msg}</p>}
 </Section>;
}
