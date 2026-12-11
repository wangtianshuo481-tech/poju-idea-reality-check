'use client';
// 破局AI shell (2026-11-11): three products — 破局决策 / 分身指导 / 教学制作台 — plus 关于我; 随手问, 我的事项, 分身广场 and
// 发现指导 stay under 更多. Hash routes keep the place across refresh. Interface text goes through t() (中文 / English /
// 日本語, see poju-i18n); the shell also registers the language for the pieces that cannot import poju-i18n.
import {PRODUCT_NAME,PRODUCT_MARK} from '../../lib/product-brand';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {FormEvent,ReactNode} from 'react';
import type {StudioWorld,ProfileDocument} from '../../lib/studio-types';
import {DocumentInput} from '../studio-app';
import {PojuWorkspace} from './poju-workspace';
import {GuideDetail,MyPacks} from './poju-guide';
import {SelfPicker,installSelf} from './poju-self-picker';
import {makeRequest,opId,sha256,local,when,homeIntent,matchSelf,looksLikeDiagnose,installedMethods,installPlatform,registerPageI18n,type Request} from './poju-api';
import {ScopeView} from './poju-about';
import {AboutMe} from './poju-me';
import {Plaza} from './poju-plaza';
import {SelfStudio} from './poju-studio';
import {DecisionList,DecisionView} from './poju-decision';
import {CoachList,CoachView} from './poju-coach';
import {TeachList,TeachView,type TeachTab} from './poju-teach';
import {ProductsHome} from './poju-products-home';
import {bootLang,useLang,t,tx,currentLang,locale} from './poju-i18n';
import {WorkspaceLanguage} from '../products/workspace-language';
import {LanguagePending} from './poju-first-language';
import {WorkbenchHome,SettingsPage} from '../unified/u-shell';
import {ExploreHome,ExploreRun} from '../unified/u-explore';
import {GuideHome,GuidePlan,SelfPage,Inbox} from '../unified/u-guide';
import {JapanPage,OwnStartPage} from '../unified/u-japan';
import {StudioHome,StudioSkill} from '../unified/u-studio';
import {LibraryHome} from '../unified/u-library';
import {SharedPage} from '../unified/u-lesson';
import {setOwnerKey,useSpace,setSpace} from '../unified/u-api';
import {DesktopNotices} from '../unified/u-desktop';
import './poju.css';
import './poju-products.css';

registerPageI18n({t,tx,currentLang,locale});

type Route={page:'work'}|{page:'explore';id?:string}|{page:'act';id?:string}|{page:'selves';id:string}|{page:'studio';id?:string}|{page:'library';shared?:boolean}|{page:'shared';id:string}|{page:'settings';tab:string}|{page:'inbox'}|{page:'home'}|{page:'ask'}|{page:'decide'}|{page:'decision';id:string}|{page:'coach'}|{page:'coaching';id:string}|{page:'teach'}|{page:'method';id:string;tab:TeachTab}|{page:'items'}|{page:'me'}|{page:'plaza'}|{page:'self';id:string;tab:'talk'|'research'|'tasks'|'about'|'feed'}|{page:'discover'}|{page:'mine'}|{page:'task';id:string}|{page:'guide';id:string;own:boolean}|{page:'japan'}|{page:'own'};
const parse=(h:string):Route=>{if(h===''||h==='#'||h==='#/')return{page:'work'};if(h==='#/products')return{page:'home'};const un=h.match(/^#\/(explore|act|studio)(?:\/([\w-]{1,100}))?(?:[?].*)?$/);if(un)return{page:un[1] as 'explore',id:un[2]};const sv=h.match(/^#\/selves\/([\w-]{1,100})$/);if(sv)return{page:'selves',id:sv[1]};if(h==='#/library'||h==='#/library/shared')return{page:'library',shared:h.endsWith('/shared')};const sh=h.match(/^#\/shared\/([\w-]{1,100})$/);if(sh)return{page:'shared',id:sh[1]};if(h.startsWith('#/japan'))return{page:'japan'};if(h==='#/own')return{page:'own'};const st=h.match(/^#\/settings(?:\/(data|reminders|usage|account|demo))?$/);if(st)return{page:'settings',tab:st[1]??'data'};if(h==='#/inbox')return{page:'inbox'};if(h==='#/ask')return{page:'ask'};if(h==='#/decide')return{page:'decide'};const dd=h.match(/^#\/decide\/([\w-]{1,100})$/);if(dd)return{page:'decision',id:dd[1]};if(h==='#/coach')return{page:'coach'};const cc=h.match(/^#\/coach\/([\w-]{1,100})$/);if(cc)return{page:'coaching',id:cc[1]};if(h==='#/teach')return{page:'teach'};const tt=h.match(/^#\/teach\/([\w-]{1,100})(?:\/(edit|test|publish|learners))?$/);if(tt)return{page:'method',id:tt[1],tab:(tt[2]??'edit') as TeachTab};const m=h.match(/^#\/task\/([\w-]{1,100})$/);if(m)return{page:'task',id:m[1]};const g=h.match(/^#\/(guide|preview)\/([\w-]{1,120})$/);if(g)return{page:'guide',id:g[2],own:g[1]==='preview'};if(h==='#/mine')return{page:'mine'};if(h==='#/me')return{page:'me'};if(h==='#/plaza')return{page:'plaza'};const sf=h.match(/^#\/self\/([\w-]{1,100})(?:\/(research|tasks|about|feed))?$/);if(sf)return{page:'self',id:sf[1],tab:(sf[2]??'talk') as any};if(h==='#/items')return{page:'items'};if(h==='#/discover')return{page:'discover'};return{page:'work'};};
const go=(r:string)=>{if(location.hash!==r)location.hash=r;};

// Chinese source; shown (and put into the composer) through t().
const EXAMPLES=['帮我找出这份研究计划最该改的一处（请先添加研究计划）。','帮我写一份申请人机交互硕士的准备计划，我每周大约有10小时。','帮我把这段申请动机写清楚，先指出最需要补的事实。','比较这两个方向，先找出还缺哪些信息，不用写成文档。'];
/** A sentence with one element inside it: `text` comes from t('…{x}…',{x:SLOT}), so each language puts the element
 *  where its word order needs it. */
const SLOT='\u0001';
function Sentence({text,children}:{text:string;children:ReactNode}){const [a,b='']=text.split(SLOT);return <>{a}{children}{b}</>;}
const listSep=()=>currentLang()==='en'?', ':'、';

export default function PojuApp(){
 const [world,setWorld]=useState<StudioWorld|null>(null),[login,setLogin]=useState(false),[error,setError]=useState('');
 const [route,setRoute]=useState<Route>({page:'home'}),[tasks,setTasks]=useState<any[]|null>(null),[tasksError,setTasksError]=useState('');
 const [nav,setNav]=useState(false),[menu,setMenu]=useState(false),[backupMsg,setBackupMsg]=useState<[string,Record<string,string>?]|null>(null);
 const {ready,lang}=useLang();useEffect(()=>{void bootLang();},[]);
 const space=useSpace();useEffect(()=>{setOwnerKey(world?.ownerKey??null);},[world?.ownerKey]);
 const request=useMemo<Request>(()=>makeRequest(world,()=>{setWorld(null);setLogin(true);}),[world]);
 const load=useCallback(async()=>{setError('');try{const w=await makeRequest(null,()=>setLogin(true))('/api/world');setWorld(w);}catch(e:any){if(e.status!==401)setError(e.message);}},[]);
 useEffect(()=>{if(ready)void load();},[load,ready]);
 useEffect(()=>{const f=()=>{setRoute(parse(location.hash));setNav(false);setMenu(false);};f();addEventListener('hashchange',f);return()=>removeEventListener('hashchange',f);},[]);
 const loadTasks=useCallback(async()=>{if(!world)return;try{const v=await request('/api/temporary-tasks');if(v.ownerKey!==world.ownerKey)throw Error(t('账户已改变，列表没有载入。'));setTasks([...v.tasks].sort((a:any,b:any)=>b.updatedAt.localeCompare(a.updatedAt)));setTasksError('');}catch(e:any){setTasksError(e.message);}},[world,request]);
 useEffect(()=>{void loadTasks();},[loadTasks,route.page]);
 useEffect(()=>{if(!ready)return;const product:Record<string,string>={work:'我的工作台',explore:'探索方向',act:'分身指导',selves:'分身指导',studio:'方法工作室',library:'方法库',settings:'账户设置',inbox:'站内提醒',decide:'破局决策',decision:'破局决策',coach:'分身指导',coaching:'分身指导',teach:'教学制作台',method:'教学制作台'};const section=route.page==='task'?(tasks?.find(x=>x.id===route.id)?.title??t('事项')):product[route.page]?t(product[route.page]):null;document.title=section?`${section} · ${PRODUCT_NAME}`:PRODUCT_NAME;},[route,tasks,lang,ready]);

 if(!ready)return <LanguagePending/>;
 if(!world)return <main className="pj-gate"><div className="pj-mark" aria-hidden="true">{PRODUCT_MARK}</div><h1 lang="en">{PRODUCT_NAME}</h1><p>{login?t('这是你的私人空间，登录后进入。'):error||t('正在打开工作台…')}</p>{login?<a className="pj-btn primary" href="/signin-with-chatgpt?return_to=%2Fall">{t('用ChatGPT继续')}</a>:error?<button className="pj-btn" onClick={()=>void load()}>{t('重新打开')}</button>:null}{login||error?<WorkspaceLanguage className="pj-lang-gate"/>:null}</main>;

 const recent=(tasks??[]).slice(0,5);
 const refresh=async()=>{setWorld(await request('/api/world'));};
 const backup=async()=>{setBackupMsg(['正在准备…']);try{const v=await request('/api/export');const url=URL.createObjectURL(new Blob([JSON.stringify(v,null,1)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=t('破局AI-备份-{date}.json',{date:new Date().toISOString().slice(0,10)});a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);setBackupMsg(['已下载。这份备份只在你的电脑上。']);}catch(e:any){setBackupMsg(['没有下载成功：{message}',{message:e.message}]);}};
 return <div className="pj-app" data-nav={nav?'open':undefined}>
  <header className="pj-topbar"><button className="pj-icon" aria-label={nav?t('关闭导航'):t('打开导航')} aria-expanded={nav} onClick={()=>setNav(v=>!v)}>☰</button><a className="pj-brand" lang="en" href="#/">{PRODUCT_NAME}</a></header>
  <aside className="pj-side" aria-label={t('主导航')}>
   <a className="pj-brand pj-brand-side" lang="en" href="#/"><span className="pj-mark" aria-hidden="true">{PRODUCT_MARK}</span>{PRODUCT_NAME}</a>
   <nav className="pj-nav"><a href="#/" aria-current={route.page==='work'?'page':undefined}>{t('我的工作台')}</a><a href="#/explore" aria-current={route.page==='explore'?'page':undefined}><b className="pj-navdot" data-p="a"/>{t('探索方向')}</a><a href="#/act" aria-current={route.page==='act'||route.page==='selves'?'page':undefined}><b className="pj-navdot" data-p="b"/>{t('分身指导')}</a><a href="#/studio" aria-current={route.page==='studio'?'page':undefined}><b className="pj-navdot" data-p="c"/>{t('方法工作室')}</a><a href="#/library" aria-current={route.page==='library'?'page':undefined}>{t('方法库')}</a></nav>
   <nav className="pj-nav pj-nav-more" aria-label={t('更多')}><p>{t('更多（旧版功能）')}</p><a href="#/products" aria-current={route.page==='home'?'page':undefined}>{t('旧版首页')}</a><a href="#/decide" aria-current={route.page==='decide'||route.page==='decision'?'page':undefined}>{t('破局决策')}</a><a href="#/coach" aria-current={route.page==='coach'||route.page==='coaching'?'page':undefined}>{t('旧版分身指导')}</a><a href="#/teach" aria-current={route.page==='teach'||route.page==='method'?'page':undefined}>{t('教学制作台')}</a><a href="#/me" aria-current={route.page==='me'?'page':undefined}>{t('关于我')}</a><a href="#/ask" aria-current={route.page==='ask'?'page':undefined}>{t('随手问')}</a><a href="#/items" aria-current={route.page==='items'||route.page==='task'?'page':undefined}>{t('我的事项')}</a><a href="#/plaza" aria-current={route.page==='plaza'||route.page==='self'?'page':undefined}>{t('分身广场')}</a><a href="#/discover" aria-current={route.page==='discover'||route.page==='guide'||route.page==='mine'?'page':undefined}>{t('发现指导')}</a></nav>
   {!!recent.length&&['ask','items','task'].includes(route.page)&&<div className="pj-recent"><p>{t('最近的事项')}</p>{recent.map(x=><a key={x.id} href={`#/task/${x.id}`} aria-current={route.page==='task'&&route.id===x.id?'page':undefined}>{x.title}</a>)}</div>}
   <div className="pj-account"><button className="pj-account-btn" aria-expanded={menu} onClick={()=>setMenu(v=>!v)}>{t('我的账户')}</button>{menu&&<div className="pj-menu" role="menu">
    <a role="menuitem" href="#/settings/data">{t('资料与授权')}</a>
    <a role="menuitem" href="#/settings/reminders">{t('提醒')}</a>
    <a role="menuitem" href="#/settings/usage">{t('用量与预算')}</a>
    <a role="menuitem" href="#/settings/account">{t('导出与删除')}</a>
    <a role="menuitem" href="#/settings/demo">{space==='demo'?t('示例空间（正在使用）'):t('示例空间')}</a>
    {space==='demo'&&<button role="menuitem" type="button" onClick={()=>{setSpace('real');go('#/');}}>{t('回到我的空间')}</button>}
    <a role="menuitem" href="#/me">{t('旧版：关于我（分身、目标和资料）')}</a>
    <button role="menuitem" type="button" onClick={()=>void backup()}>{t('下载旧版数据备份')}</button>
    {backupMsg&&<p className="pj-muted" role="status">{t(...backupMsg)}</p>}
   </div>}</div>
   <WorkspaceLanguage/>
  </aside>
  <main className="pj-main" id="pj-main">
   <DesktopNotices/>
   {route.page==='work'&&<WorkbenchHome go={go}/>}
   {route.page==='settings'&&<SettingsPage tab={route.tab} go={go} reminders={<Inbox go={go}/>}/>}
   {route.page==='explore'&&(route.id?<ExploreRun key={route.id} id={route.id} go={go}/>:<ExploreHome go={go}/>)}
   {route.page==='act'&&(route.id?<GuidePlan key={route.id} id={route.id} go={go}/>:<GuideHome go={go}/>)}
   {route.page==='selves'&&<SelfPage key={route.id} id={route.id} go={go}/>}
   {route.page==='studio'&&(route.id?<StudioSkill key={route.id} id={route.id} go={go}/>:<StudioHome go={go}/>)}
   {route.page==='library'&&<LibraryHome key={route.shared?'shared':'versions'} go={go} initialTab={route.shared?'shared':'versions'}/>}
   {route.page==='shared'&&<SharedPage key={route.id} id={route.id} go={go}/>}
   {route.page==='japan'&&<JapanPage go={go}/>}
   {route.page==='own'&&<OwnStartPage go={go}/>}
   {route.page==='inbox'&&<Inbox go={go}/>}
   {route.page==='home'&&<ProductsHome world={world} request={request}/>}
   {route.page==='ask'&&<Home world={world} request={request} tasks={tasks} tasksError={tasksError} onRetry={loadTasks}/>}
   {route.page==='decide'&&<DecisionList world={world} request={request}/>}
   {route.page==='decision'&&<DecisionView key={route.id} world={world} request={request} id={route.id}/>}
   {route.page==='coach'&&<CoachList world={world} request={request}/>}
   {route.page==='coaching'&&<CoachView key={route.id} world={world} request={request} id={route.id}/>}
   {route.page==='teach'&&<TeachList world={world} request={request}/>}
   {route.page==='method'&&<TeachView key={route.id} world={world} request={request} id={route.id} tab={route.tab}/>}
   {route.page==='items'&&<Items tasks={tasks} error={tasksError} onRetry={loadTasks}/>}
   {route.page==='me'&&<AboutMe world={world} request={request} onChanged={refresh}/>}
   {route.page==='plaza'&&<Plaza world={world} tasks={tasks} request={request} onChanged={async()=>{await refresh();await loadTasks();}}/>}
   {route.page==='self'&&<SelfStudio key={route.id} world={world} request={request} tasks={tasks} selfId={route.id} tab={route.tab} onChanged={async()=>{await refresh();await loadTasks();}}/>}
   {route.page==='discover'&&<Discover request={request} world={world}/>}
   {route.page==='guide'&&<GuideDetail key={route.id} world={world} request={request} id={route.id} own={route.own} tasks={tasks}/>}
   {route.page==='mine'&&<MyPacks request={request}/>}
   {route.page==='task'&&<PojuWorkspace key={route.id} world={world} taskId={route.id} request={request} onChanged={loadTasks}/>}
  </main>
 </div>;
}

function Home({world,request,tasks,tasksError,onRetry}:{world:StudioWorld;request:Request;tasks:any[]|null;tasksError:string;onRetry:()=>void}){
 const key=`poju:home:${world.ownerKey}:${world.generation}`;
 const [text,setText]=useState(''),[docs,setDocs]=useState<ProfileDocument[]>([]),[attach,setAttach]=useState(false),[mode,setMode]=useState<'auto'|'draft'|'chat'>('auto'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const loaded=useRef(false),guideKey=`poju:guide:${world.ownerKey}:${world.generation}`;
 const [guide,setGuide]=useState<{methodId:string;name:string}|null>(null),[methods,setMethods]=useState<{methodId:string;name:string;pack:string}[]|null>(null);
 useEffect(()=>{setGuide(local.get(guideKey));installedMethods(request).then(v=>setMethods(v.methods)).catch(()=>setMethods([]));},[guideKey,request]);
 const pickGuide=(g:{methodId:string;name:string}|null)=>{setGuide(g);local.set(guideKey,g);};
 useEffect(()=>{const v=local.get<string>(key);if(v)setText(v);loaded.current=true;},[key]);
 useEffect(()=>{if(loaded.current)local.set(key,text);},[key,text]);
 const draft=mode==='auto'?homeIntent(text)==='draft':mode==='draft';
 // 使用分身 (2026-11-09): optional, before the first answer. Same preview and scope rules as 关于我; nothing is linked until 开始.
 const [selfId,setSelfId]=useState<string|null>(()=>{const k=`poju:home-self:${world.ownerKey}:${world.generation}`,v=local.get<string>(k);if(v)local.set(k,null);return v&&world.selves.some(s=>s.id===v)?v:null;}),[scope,setScope]=useState<any>(null),[off,setOff]=useState<string[]>([]),[pickMethod,setPickMethod]=useState<string|null>(null),[selfErr,setSelfErr]=useState('');
 const suggestion=useMemo(()=>text.trim()&&!selfId?matchSelf(text,world.selves as any,(world as any).materials??[],(world as any).memories??[]):null,[text,selfId,world]);
 useEffect(()=>{setScope(null);setOff([]);setPickMethod(null);setSelfErr('');if(!selfId)return;let live=true;request(`/api/temporary-task-self-preview?generation=${world.generation}&selfId=${encodeURIComponent(selfId)}`).then(v=>{if(live)setScope(v.scope);}).catch(e=>{if(live)setSelfErr(e.message);});return()=>{live=false;};},[selfId,request,world.generation]);
 const methodKey=(m:any)=>m.bindingId+':'+(m.selection?.methodId??'');
 const shown=scope&&{...scope,goals:scope.goals.map((g:any)=>({...g,used:g.used&&!off.includes(g.id)})),materials:scope.materials.map((m:any)=>({...m,used:m.used&&!off.includes(m.id)})),methods:scope.methods.map((m:any)=>({...m,inUse:methodKey(m)===pickMethod}))};
 const start=async(e?:FormEvent)=>{e?.preventDefault();const value=text.trim();if(!value||busy)return;setBusy(true);setError('');
  try{let task=(await request('/api/temporary-tasks',{generation:world.generation,operationId:opId(),text:value})).task;
   const items=docs.filter(d=>d.text?.trim()).slice(0,12);
   if(items.length){const list=await Promise.all(items.map(async d=>({id:crypto.randomUUID(),title:(d.name||t('资料')).slice(0,80),text:d.text.slice(0,12000),hash:await sha256(d.text.slice(0,12000))})));
    task=(await request(`/api/temporary-tasks/${task.id}/materials`,{generation:world.generation,operationId:opId(),baseVersion:task.version,items:list})).task;
    for(const m of list){const cur=task.materials?.find((x:any)=>x.id===m.id);if(cur&&!cur.selected)task=(await request(`/api/temporary-tasks/${task.id}/material-selection`,{generation:world.generation,operationId:opId(),baseVersion:task.version,materialId:m.id,selected:true})).task;}}
   // Link the chosen self before the first request, with exactly the scope shown above. If that fails, nothing is sent.
   if(selfId){const s=world.selves.find(x=>x.id===selfId);
    try{if(!s||!scope)throw Error(t('分身预览还没读好'));
     task=(await request(`/api/temporary-tasks/${task.id}/assign`,{generation:world.generation,operationId:opId(),baseVersion:task.version,selfId:s.id,selfVersion:s.version,lifecycleVersion:(s as any).lifecycleVersion??0})).task;
     for(const id of off)task=(await request(`/api/temporary-tasks/${task.id}/self-scope`,{generation:world.generation,operationId:opId(),baseVersion:task.version,sourceId:id,use:false})).task;
     const m=scope.methods.find((x:any)=>methodKey(x)===pickMethod&&x.available);if(m)task=(await request(`/api/temporary-tasks/${task.id}/methods`,{generation:world.generation,operationId:opId(),baseVersion:task.version,selection:m.selection,fromSelf:{bindingId:m.bindingId}})).task;
    }catch(e:any){throw new Error(t('事项已建立，但没能按你选的范围关联分身（{message}）。这次没有发送；可以在左侧“最近”里打开它，在“关于我”里重新选择后再发。',{message:e.message}));}}
   try{sessionStorage.setItem(`poju:intent:${task.id}`,JSON.stringify({mode:draft?'draft':'chat',text:value,at:Date.now(),...!selfId&&guide?{methodId:guide.methodId}:{}}));}catch{}
   local.set(key,'');setText('');setDocs([]);go(`#/task/${task.id}`);
  }catch(e:any){setError(e.message);}finally{setBusy(false);}
 };
 const last=tasks?.[0];
 return <div className="pj-home">
  <section className="pj-hero"><h1>{t('从你眼前的一件事开始。')}</h1><p>{t('用专业方法一起分析问题、完成文稿和计划，再根据新情况继续调整。')}</p>
   <form className="pj-composer pj-composer-home" onSubmit={start}>
    <label htmlFor="pj-home-input" className="pj-sr">{t('你现在最想解决什么')}</label>
    <textarea id="pj-home-input" value={text} maxLength={4000} rows={4} placeholder={t('你现在最想解决什么？也可以上传已有材料。')} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))void start();}}/>
    {attach&&<div className="pj-attach"><DocumentInput documents={docs} onChange={setDocs}/></div>}
    <div className="pj-composer-bar">
     <button type="button" className="pj-btn quiet" aria-expanded={attach} onClick={()=>setAttach(v=>!v)}>{docs.length?t('添加材料（{n}）',{n:docs.length}):t('添加材料')}</button>
     {text.trim()&&looksLikeDiagnose(text)?<span className="pj-mode" role="status">{docs.some(d=>d.text?.trim())?t('先把你的稿原样保存为第1版，再找出最该改的一处（只给一处）'):t('请先用“添加材料”放入你的研究计划，再开始')}</span>:text.trim()&&<span className="pj-mode" role="status">{draft?t('AI 会直接写一份初稿'):t('先给你一件现在能做的事和依据，不急着写文档')} · <button type="button" className="pj-link" onClick={()=>setMode(draft?'chat':'draft')}>{draft?t('改为先讨论'):t('改为直接写初稿')}</button></span>}
     <button className="pj-btn primary" disabled={busy||!text.trim()}>{busy?t('正在建立…'):t('开始')}</button>
    </div>
    <div className="pj-self-row"><label>{t('分身')} <select value={selfId??''} onChange={e=>setSelfId(e.target.value||null)} aria-label={t('这次用哪个分身')}><option value="">{t('不使用（只用这次输入和你添加的材料）')}</option>{world.selves.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
     {suggestion&&<span className="pj-self-hint">{t('可能相关：「{name}」（都提到“{words}”）',{name:suggestion.self.name,words:suggestion.words.join(currentLang()==='en'?'", "':currentLang()==='ja'?'」「':'”“')})} <button type="button" className="pj-link" onClick={()=>setSelfId(suggestion.self.id)}>{t('预览并使用')}</button></span>}</div>
    {selfId&&<div className="pj-self-preview">{selfErr?<p className="pj-error">{selfErr}</p>:shown?<ScopeView scope={shown} editable={true} busy={busy} title={t('开始后，第一次回答会参考（可以取消勾选）')} onToggle={(id,on)=>setOff(o=>on?o.filter(x=>x!==id):[...o,id])} onMethod={(m,on)=>setPickMethod(on?methodKey(m):null)}/>:<p className="pj-muted">{t('正在读取这个分身会带入什么…')}</p>}<p className="pj-muted">{t('进入事项后，仍可在“关于我”里查看或调整。')}<button type="button" className="pj-link" onClick={()=>setSelfId(null)}>{t('不使用分身')}</button></p></div>}
    {!selfId&&<div className="pj-guide-row">{guide?<span><Sentence text={t('本次使用：{name}（平台方法）',{name:SLOT})}><b>{guide.name}</b></Sentence> · <button type="button" className="pj-link" onClick={()=>pickGuide(null)}>{t('不使用')}</button></span>:<label>{t('指导')} <select value="" onChange={e=>{const m=methods?.find(x=>x.methodId===e.target.value);if(m)pickGuide({methodId:m.methodId,name:m.name});}}><option value="">{t('不使用（可以直接开始）')}</option>{(methods??[]).map(m=><option key={m.methodId} value={m.methodId}>{m.name} · {m.pack}</option>)}</select></label>}{!guide&&methods&&!methods.length&&<a className="pj-link" href="#/discover">{t('添加平台方法')}</a>}</div>}
   </form>
   {error&&<p className="pj-error" role="alert">{error} {t('你的输入还在。')}</p>}
   {!text&&<div className="pj-examples" aria-label={t('可以这样开始')}>{EXAMPLES.map(x=><button type="button" key={x} onClick={()=>{setText(t(x));setMode('auto');document.getElementById('pj-home-input')?.focus();}}>{t(x)}</button>)}</div>}
  </section>
  {world.selves.length>0&&<section className="pj-continue pj-home-selves"><h2>{t('你的分身')} <a className="pj-link" href="#/plaza">{t('去分身广场')}</a></h2><div className="pj-row">{world.selves.map(s=><a key={s.id} className="pj-home-self" href={`#/self/${s.id}`} style={{['--c' as any]:(s as any).color??'#244E91'}}><i/>{s.name}</a>)}</div></section>}
  {last&&<section className="pj-continue"><h2>{t('继续上次的事项')}</h2><a className="pj-continue-row" href={`#/task/${last.id}`}><strong>{last.title}</strong><span>{status(last)} · {when(last.updatedAt)}</span><em>{t('继续')}</em></a></section>}
  {tasksError&&<p className="pj-error">{t('事项列表没有载入：{error}',{error:tasksError})} <button className="pj-link" onClick={onRetry}>{t('重试')}</button></p>}
  {!last&&!tasksError&&tasks&&<aside className="pj-sample" aria-label={t('示例')}><span className="pj-tag">{t('示例')}</span><h3>{t('准备计划（AI 初稿）')}</h3><p>{t('每周 10 小时 → 你补充“现在每周只有 5 小时”后，只调整受影响的两节，你自己写的句子留在原处，并提示哪里与新条件矛盾。')}</p></aside>}
 </div>;
}

export function status(x:any){if(x.run?.status==='planning')return t('正在处理');if(x.navigator?.feedback?.some((f:any)=>f.status==='proposed'))return t('有修订等你查看');if(x.navigator?.deliverable)return t('已有初稿');if(x.messages?.length)return t('可以继续');return t('刚开始');}

function Items({tasks,error,onRetry}:{tasks:any[]|null;error:string;onRetry:()=>void}){
 const [q,setQ]=useState('');
 const list=(tasks??[]).filter(x=>!q.trim()||[x.title,x.draft,...(x.messages??[]).map((m:any)=>m.text)].join('\n').includes(q.trim()));
 return <div className="pj-page"><h1>{t('我的事项')}</h1>
  <div className="pj-search"><label className="pj-sr" htmlFor="pj-q">{t('搜索事项')}</label><input id="pj-q" value={q} onChange={e=>setQ(e.target.value)} placeholder={t('按名称或内容搜索')}/>{q&&<button className="pj-link" onClick={()=>setQ('')}>{t('清除')}</button>}</div>
  {error&&<p className="pj-error">{tasks?t('列表没有更新：{error}',{error}):t('列表没有载入：{error}',{error})} <button className="pj-link" onClick={onRetry}>{t('重试')}</button></p>}
  {tasks&&!tasks.length&&<div className="pj-empty"><p>{t('这里会保留你正在推进的事。')}</p><a className="pj-btn primary" href="#/ask">{t('开始一件事')}</a></div>}
  {tasks&&!!tasks.length&&!list.length&&<div className="pj-empty"><p>{t('没找到相关事项。试试其他关键词。')}</p></div>}
  {!!list.length&&<ul className="pj-list">{list.map(x=>{const last=[...(x.messages??[])].reverse().find((m:any)=>m.role==='assistant');return <li key={x.id}><a href={`#/task/${x.id}`}><strong>{x.title}</strong><span>{(last?.text??x.draft??'').replace(/\s+/g,' ').slice(0,90)}</span><small>{status(x)} · {when(x.updatedAt)}</small></a></li>;})}</ul>}
  {!tasks&&!error&&<p className="pj-muted">{t('正在载入…')}</p>}
 </div>;
}

function Discover({request,world}:{request:Request;world:StudioWorld}){
 const [done,setDone]=useState<Record<string,string>>({}),[pick,setPick]=useState<string|null>(null);const self=installSelf(world,pick);
 const add=async(e:any)=>{if(!self)return;setDone(d=>({...d,[e.id]:t('正在加入…')}));try{await installPlatform(world,request,e,self.id);setDone(d=>({...d,[e.id]:t('已加入“{name}”的方法库；开始一件事时可在“指导”里选它。',{name:self.name})}));}catch(err:any){setDone(d=>({...d,[e.id]:err.message}));}};
 const [market,setMarket]=useState<any[]|null>(null),[platform,setPlatform]=useState<any[]|null>(null),[err,setErr]=useState(''),[q,setQ]=useState('');
 useEffect(()=>{request('/api/market/catalog').then(v=>setMarket(Array.isArray(v.products)?v.products:[])).catch(e=>{setMarket([]);setErr(e.message);});request('/api/capabilities/skill-library').then(v=>setPlatform(v.entries??[])).catch(()=>setPlatform([]));},[request]);
 // search the text as stored and as shown in the current language
 const match=(x:any)=>{const k=q.trim();if(!k)return true;if(JSON.stringify(x).includes(k))return true;return [x.title,x.name,x.summary,x.description,...(x.methods??[]).map((m:any)=>m.name)].filter(Boolean).map((v:string)=>tx(v)).join(' ').toLowerCase().includes(k.toLowerCase());};
 return <div className="pj-page"><h1>{t('发现指导')}</h1>
  <div className="pj-search"><label className="pj-sr" htmlFor="pj-dq">{t('你想解决什么问题')}</label><input id="pj-dq" value={q} onChange={e=>setQ(e.target.value)} placeholder={t('你想解决什么问题？')}/>{q&&<button className="pj-link" onClick={()=>setQ('')}>{t('清除')}</button>}</div>
  <h2>{t('作者指导')}</h2>
  {market===null?<p className="pj-muted">{t('正在载入…')}</p>:!market.length?<div className="pj-empty"><p>{t('还没有公开上架的指导。你可以先用平台已有的方法开始，或继续自己的事项。')}</p>{err&&<small>{t('（商品列表暂时读取失败：{error}）',{error:err})}</small>}</div>:<ul className="pj-list">{market.filter(match).map((p:any)=><li key={p.id}><div><strong>{p.title??p.name}</strong><span>{p.summary??p.description??''}</span></div></li>)}</ul>}
  <h2>{t('平台方法')} <small className="pj-muted">{t('免费 · 由平台编写，不是真人专家')}</small></h2>
  <SelfPicker world={world} value={self?.id??null} onChange={setPick}/>
  {!self&&<p className="pj-muted"><Sentence text={t('加入平台方法需要先有一个个人分身，{link}。',{link:SLOT})}><a className="pj-link" href="#/me">{t('在“关于我”里建一个')}</a></Sentence></p>}
  {platform===null?<p className="pj-muted">{t('正在载入…')}</p>:<ul className="pj-list">{platform.filter(match).map((e:any)=><li key={e.id}><div><a className="pj-title-link" href={`#/guide/${e.id}`}><strong>{tx(e.name)}</strong></a><span>{tx(e.description)}</span><small>{(e.methods??[]).map((m:any)=>tx(m.name)).join(listSep())}</small>{done[e.id]&&<small role="status">{done[e.id]}</small>}</div>{self&&!done[e.id]&&<button className="pj-btn" onClick={()=>void add(e)}>{t('加入方法库')}</button>}</li>)}{platform.length&&!platform.filter(match).length?<li className="pj-muted">{t('没有匹配的平台方法。')}</li>:null}</ul>}
 </div>;
}
