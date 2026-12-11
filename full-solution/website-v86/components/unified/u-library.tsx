'use client';
import {useRef,useState} from 'react';
import {t,tx,currentLang} from '../poju/poju-i18n';
import {u,useU,newKey,type UError} from './u-api';
import {DemoBanner,ErrorBox,Loading,Empty,Badge,When,Section} from './u-kit';
import {useProduct,useUnifiedWorkspace} from '../products/product-context';
import {PojuRealityCheckCard} from '../products/poju-reality-check-card';
import {POJU_CHECK_VERSION_ID} from '../../lib/unified/poju-reality-check';
import {SavedLibrary,SaveToLibrary} from './u-saved-library';
import {STATE_LABEL,VIS_LABEL,CATEGORY,shortHash,sep} from './u-studio';
import {Finder,type FinderKind} from './u-japan';
import './u-studio.css';
import './u-library.css';

type Go=(hash:string)=>void;
const TOOL=():Record<string,string>=>({form:t('表单（form）'),artifact_check:t('产物检查（artifact_check）'),retrieval_project_materials:t('读取项目资料（retrieval_project_materials）')});
const tools=(xs:string[])=>xs.length?xs.map(x=>TOOL()[x]??x).join(sep()):t('无');

export type LibraryTab='discover'|'saved'|'free'|'system'|'versions'|'installs'|'shared';
export function LibraryHome({go,initialTab='discover',initialKind='jp_school',directCategory=false,onTabChange}:{go:Go;initialTab?:LibraryTab;initialKind?:FinderKind;directCategory?:boolean;onTabChange?:(tab:LibraryTab)=>void}){
 const workspace=useUnifiedWorkspace();
 const selves=useProduct()==='selves';const [tab,setTab]=useState<LibraryTab>(initialTab);
 const showsMethods=tab==='system'||tab==='versions';
 const lib=useU<any>(showsMethods?'/library':null);const installs=useU<{installs:any[]}>(tab==='installs'?'/skill-installs':null);
 const tabs:[LibraryTab,string][]=[['discover',t('发现 Skill')],['saved',t('我的收藏')],['free',t('免费 Skill')],['shared',t('别人分享给我的')],['versions',t('教学 Skill 版本')],['installs',t('我的安装')],['system',t('系统方法')]];
 return <div className="pj-page us-page ul-library">
  <DemoBanner/>
  {workspace?<><a className="pj-link" href="#/library">{t('方法与资料')}</a>
   <header className="us-top"><h1>{t(({discover:'学校与导师',saved:'我的收藏',shared:'老师给你的练习',free:'免费练习',versions:'已发布的方法',installs:'我的安装',system:'系统方法'} as const)[tab])}</h1></header></>:<>
  <header className="us-top"><h1>{tab==='shared'?t('老师给你的练习'):t('Skill 库')}</h1>
   <p className="pj-muted">{tab==='shared'?t('打开指定给你的练习。站内提交会保存版本；由你选择哪一版交给老师。'):t('查找可直接用于日本升学的 Skill，或继续老师分享的练习。')}</p></header>
  <div className="us-tabs" role="tablist" aria-label={t('Skill 库')}>
   {tabs.map(([k,l])=><button key={k} type="button" role="tab" aria-selected={tab===k} onClick={()=>{setTab(k);onTabChange?.(k);}}>{l}</button>)}
  </div></>}
  {tab==='discover'?<div className="ul-discover">
   <section className="ul-discover-catalog" aria-labelledby="ul-reference-heading"><div className="urc-discovery-top"><h2 id="ul-reference-heading">{t(workspace?'资料来源':'日本升学 Skill')}</h2>{workspace?<a href="#/library/coverage">{t('全国目录覆盖')}</a>:null}</div>
    <Finder directCategory={directCategory} library objectDirectory={workspace} initialKind={initialKind} allowFaculty allowDirectoryChoice={false} label={t(workspace?'查看资料与准备入口':'用这份 Skill 开始')}
     onChoose={r=>go('#/japan/ref/'+r.kind+'/'+encodeURIComponent(r.id)+(r.rev?'?rev='+r.rev:''))} onOpenFaculty={()=>go('#/japan/faculty')}/>
   </section>
  </div>:null}
  {tab==='free'?<div id="poju-free-skill" className="ul-free-only"><PojuRealityCheckCard go={go}/></div>:null}
  {tab==='saved'?<SavedLibrary/>:null}
  {showsMethods?<><ErrorBox error={lib.error} onRetry={lib.reload}/>{!lib.data&&!lib.error?<Loading/>:null}</>:null}
  {lib.data&&tab==='system'?<SystemMethods data={lib.data}/>:null}
  {selves&&tab==='versions'?<PojuRealityCheckCard go={go}/>:null}
  {lib.data&&tab==='versions'?<Versions data={lib.data} reload={()=>{lib.reload();installs.reload();}} go={go}/>:null}
  {tab==='shared'?<SharedList go={go}/>:null}
  {tab==='installs'?<Installs data={installs.data} error={installs.error} reload={()=>{installs.reload();lib.reload();}}/>:null}
 </div>;
}

/** v3 D3: versions other people shared with this account, with where each grant stands. */
function SharedList({go}:{go:Go}){
 const q=useU<any>('/shared-skills');const STATUS:Record<string,string>={active:t('有效'),revoked:t('已撤回'),expired:t('已到期')};
 if(q.error)return <ErrorBox error={q.error} onRetry={q.reload}/>;if(!q.data)return <Loading/>;
 if(!q.data.shared.length)return <Empty title={t('还没有给你的练习')}>{t('如果老师已经分享过，请核对老师填写的收件账户，或用收到分享的账户登录。')}</Empty>;
 return <Section title={t('别人分享给我的')}><ul className="us-cards">{q.data.shared.map((s:any)=><li key={s.id} className="us-card">
  <div className="us-card-h"><b>{s.title}</b><span>{t('版本 {version}',{version:s.version})}</span><Badge state={s.status==='active'?'ok':'paused'} label={STATUS[s.status]??s.status}/></div>
  <p className="us-small">{t('来自：{who} · 用途：{why}',{who:s.authorName,why:s.purpose})}</p>
  <p className="us-small"><a href={'#/shared/'+s.id} onClick={e=>{e.preventDefault();go('#/shared/'+s.id);}}>{s.status==='active'?t('打开'):t('查看')}</a></p>
  {s.status==='active'?<SaveToLibrary target={{kind:'share',id:s.id}}/>:null}
 </li>)}</ul></Section>;
}
export function SystemMethods({data}:{data:any}){
 return <Section title={t('系统方法')}>
  <p className="pj-muted us-small">{tx(data.systemNote)}</p>
  <ul className="us-cards us-methods">{data.system.map((m:any)=><li key={m.id} className="us-card">
   <div className="us-card-h"><b>{m.id} · {tx(m.name)}</b><span className="pj-muted us-small">v{m.version}</span></div>
   <p className="us-small">{tx(m.purpose)}</p>
   <dl className="u-kv us-small"><dt>{t('输入')}</dt><dd>{tx(m.input)}</dd><dt>{t('输出')}</dt><dd>{tx(m.output)}</dd><dt>{t('代表性测试')}</dt><dd>{tx(m.test)}</dd>
    <dt>{t('使用它的模块')}</dt><dd>{m.moduleLabels.map((x:string)=>tx(x)).join(sep())}</dd><dt>{t('状态')}</dt><dd>{tx(m.status)}</dd></dl>
   <p className="pj-muted us-small">{t('程序校验（guard）在 scripts/b34/unified-logic-test.mjs 里有代表性测试；模型提示部分由使用它的模块调用：{modules}。',{modules:m.moduleLabels.map((x:string)=>tx(x)).join(sep())})}</p>
  </li>)}</ul>
 </Section>;
}

export function Versions({data,reload,go}:{data:any;reload:()=>void;go:Go}){
 const vs:any[]=data.versions;const selves=useProduct()==='selves';
 if(!vs.length&&selves)return <Section title={t('可以安装的技能')}><Empty title={t('还没有可以安装的教学技能')}>{t('在「教学 Skill 制作」里做好并发布一个教学技能后，它会出现在这里。')}</Empty></Section>;
 if(!vs.length)return <Section title={t('可安装的方法版本')}><Empty title={t('还没有发布的方法版本')}>{t('在方法工作室里做好一个方法、通过测试并发布后，它的版本会出现在这里。')} <a href="#/studio" onClick={e=>{e.preventDefault();go('#/studio');}}>{t('去方法工作室')}</a></Empty></Section>;
 return <Section title={selves?t('可以安装的技能'):t('可安装的方法版本')}>
  <p className="pj-muted us-small">{tx(data.grantsNote)}</p>
  <ul className="us-cards">{vs.map(v=><VersionCard key={v.id} v={v} reload={reload}/>)}</ul>
 </Section>;
}
export function VersionCard({v,reload}:{v:any;reload:()=>void}){
 const selves=useProduct()==='selves';const [purpose,setPurpose]=useState('');const [scope,setScope]=useState('none');const [busy,setBusy]=useState(false);const [error,setError]=useState<UError|null>(null);const [done,setDone]=useState<any>(null);
 const keyRef=useRef<string|null>(null);const C=CATEGORY();
 const install=async()=>{if(busy)return;setBusy(true);setError(null);keyRef.current??=newKey();
  try{const r=await u('POST','/skill-installs',{skillVersionId:v.id,purpose:purpose.trim(),dataScope:scope},{idem:keyRef.current});keyRef.current=null;setDone(r);setPurpose('');reload();}
  catch(e){setError(e as UError);keyRef.current=null;}finally{setBusy(false);}};
 const p=v.permissions;const pid='ul-p-'+v.id;
 const c=(text:string)=>v.id===POJU_CHECK_VERSION_ID?tx(text):text;
 return <li className="us-card">
  <div className="us-card-h"><b>{c(v.title)}</b><span>{t('版本 {version}',{version:v.version})}</span><Badge state={v.state} label={STATE_LABEL()[v.state]??v.state}/>{v.demo?<Badge state="paused" label={t('示例内容')}/>:null}{v.installed?<Badge state="active" label={t('已安装')}/>:null}</div>
  {v.description?<p className="us-small">{c(v.description)}</p>:null}
  {selves&&v.state==='published'?<p className="us-small"><a href={'#/learn/'+v.id}>{t('从这里开始学')}</a></p>:null}
  {v.state!=='disabled'?<SaveToLibrary target={{kind:'version',id:v.id}}/>:null}
  <dl className="u-kv us-small">
   <dt>{t('作者')}</dt><dd>{v.author.display_name||t('（未填写）')} · {tx(v.author.label)}</dd>
   <dt>{t('身份核验')}</dt><dd>{tx(v.author.identity)}</dd><dt>{t('机构授权')}</dt><dd>{tx(v.author.institution)}{v.author.institutionClaim?' · '+t('作者写的机构：{name}（未核验）',{name:v.author.institutionClaim}):''}</dd>
   <dt>{t('可见范围')}</dt><dd>{VIS_LABEL()[v.visibility]??v.visibility}{v.visibility==='group'?' · '+t('{n} 位接收人（只记录意图）',{n:v.group.length}):''}</dd>
   <dt>{t('声明的工具')}</dt><dd>{tools(p.declared)}{p.unknown.length?<b className="us-bad"> · {t('平台没有：{tools}',{tools:p.unknown.join(sep())})}</b>:null}</dd>
   <dt>{t('网络访问')}</dt><dd>{p.network?<b className="us-bad">{t('声明需要（不会授予）')}</b>:t('不需要')}</dd>
   <dt>{t('安装时实际授予')}</dt><dd>{tools(scope==='none'?p.wouldGrant:p.wouldGrantWithMaterials)}</dd>
   <dt>{t('测试')}</dt><dd>{v.testSummary?<>{t('{pass} 条程序通过，{confirmed} 条由作者确认，{fail} 条失败',{pass:v.testSummary.pass,confirmed:v.testSummary.confirmed,fail:v.testSummary.fail})}{' · '}{v.testSummary.categories.map((c:any)=>`${C[c.category]} ${c.passed}/${c.total}`).join(currentLang()==='en'?'; ':'；')}</>:'—'}</dd>
   <dt>{t('发布于')}</dt><dd><When at={v.publishedAt}/> · {t('内容指纹 {hash}',{hash:shortHash(v.contentHash)})}</dd>
  </dl>
  {v.withdrawn?<p className="us-warnbox">{t('已撤回：{reason}',{reason:v.withdrawn.reason})}{v.withdrawn.alternativeVersion?' · '+t('替代版本：{version}',{version:v.withdrawn.alternativeVersion.version}):''}</p>:null}
  {v.disabled?<p className="u-error">{t('已安全停用：{reason}',{reason:v.disabled.reason})}</p>:null}
  {v.installable?<div className="us-install">
   <div className="us-field"><label htmlFor={pid}>{t('安装用途（写给自己看：用它来做什么）')}</label><input id={pid} value={purpose} maxLength={300} onChange={e=>setPurpose(e.target.value)} placeholder={t('例如：修改我的研究提案')}/></div>
   {p.dataScope==='explicit_project_materials'?<div className="us-field"><label htmlFor={pid+'-s'}>{t('资料范围')}</label><select id={pid+'-s'} value={scope} onChange={e=>setScope(e.target.value)}><option value="none">{t('不读项目资料')}</option><option value="explicit_project_materials">{t('只读本人明确选给这个项目的资料')}</option></select></div>:null}
   <button type="button" className="pj-btn primary" disabled={busy||purpose.trim().length<2} onClick={install}>{busy?t('正在安装…'):t('安装这个版本')}</button>
   <p className="pj-muted us-small">{selves?t('安装只是登记：绑定这个版本和上面这些权限，不会执行任何东西。之后给分身安排任务时可以选它。'):t('安装只是登记：绑定这个版本和上面这些权限，不会执行任何东西。之后在行动指导里使用。')}</p>
  </div>:<p className="pj-muted us-small">{t('这个版本不能新安装。')}</p>}
  <ErrorBox error={error}/>
  {done?<p className="us-okbox" role="status">{done.existing?t('这个版本已经安装过，沿用原来的安装。'):t('已安装版本 {version}。授予的工具：{tools}',{version:v.version,tools:tools(done.install.grantedTools)})}</p>:null}
 </li>;
}

export function Installs({data,error,reload}:{data:{installs:any[]}|null;error:UError|null;reload:()=>void}){
 const [busy,setBusy]=useState<string|null>(null);const [err,setErr]=useState<UError|null>(null);const selves=useProduct()==='selves';
 const remove=async(id:string)=>{if(busy)return;if(!confirm(t('移除这项安装？已经完成的记录会保留。')))return;setBusy(id);setErr(null);try{await u('POST',`/skill-installs/${id}/remove`);reload();}catch(e){setErr(e as UError);}finally{setBusy(null);}};
 return <Section title={selves?t('已安装'):t('我的安装')}>
  <ErrorBox error={error??err} onRetry={reload}/>
  {!data&&!error?<Loading/>:null}
  {data&&!data.installs.length?<Empty title={t('还没有安装任何方法')}/>:null}
  <ul className="us-cards">{data?.installs.map(i=><li key={i.id} className="us-card">
   <div className="us-card-h"><b>{i.version?.id===POJU_CHECK_VERSION_ID?tx(i.version.title):i.version?.title??t('（版本已不在）')}</b>{i.version?<span>{t('版本 {version}',{version:i.version.version})}</span>:null}<Badge state={i.state==='removed'?'cancelled':i.version?.state??'unknown'} label={i.state==='removed'?t('已移除'):STATE_LABEL()[i.version?.state]??''}/>{i.version?.isDemoContent?<Badge state="paused" label={t('示例内容')}/>:null}</div>
   <dl className="u-kv us-small"><dt>{t('用途')}</dt><dd>{i.purpose}</dd><dt>{t('授予的工具')}</dt><dd>{tools(i.grantedTools)}</dd>{i.deniedTools.length?<><dt>{t('声明了但没有授予')}</dt><dd>{tools(i.deniedTools)}</dd></>:null}<dt>{t('网络访问')}</dt><dd>{t('不授予')}</dd><dt>{t('安装于')}</dt><dd><When at={i.installedAt}/></dd></dl>
   {i.notice?<p className={i.version?.state==='disabled'?'u-error':'us-warnbox'}>{tx(i.notice)}</p>:null}
   {i.version&&i.state!=='removed'?<div className="u-actions"><a className="pj-btn" href={'#/learn/'+i.version.id}>{t('查看 Skill 与开始入口')}</a><SaveToLibrary target={{kind:'version',id:i.version.id}}/></div>:null}
   {i.state!=='removed'?<button type="button" className="pj-btn quiet" disabled={busy===i.id} onClick={()=>remove(i.id)}>{t('移除安装')}</button>:null}
  </li>)}</ul>
 </Section>;
}
