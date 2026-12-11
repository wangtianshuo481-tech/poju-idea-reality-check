'use client';
import {useEffect,useRef,useState} from 'react';
import {EXPORT_MIME,exportFilename,renderExport} from '../lib/file-export';
import type {ExportFormat,ExportSnapshot} from '../lib/file-export';
import type {PageI18n} from './poju/poju-api';
import './file-export.css';
// Interface language: t()/tx() as the 破局AI shell registers them (registerPageI18n in components/poju/poju-api). This
// component is also used by the classic page and loaded on its own by tests, so it does not import them; there it
// shows the Chinese source.
type Vars=Record<string,string|number>;
const i18n=()=>(globalThis as {__pojuI18n?:PageI18n}).__pojuI18n;
const t=(src:string,vars?:Vars)=>i18n()?.t(src,vars)??(vars?src.replace(/\{(\w+)\}/g,(w,n:string)=>n in vars?String(vars[n]):w):src);
const tx=(text:string)=>i18n()?.tx(text)??text;
type Props={scope:string;snapshot:ExportSnapshot;load:()=>Promise<ExportSnapshot>;blocked?:boolean;dirty?:()=>boolean;blockedNote?:string};
const names:Record<ExportFormat,string>={docx:'Word（.docx，可编辑）',pdf:'PDF（.pdf，固定排版）',pptx:'PowerPoint（.pptx，可编辑）',txt:'纯文本（.txt）'};
async function bounded<T>(promise:Promise<T>,ms:number):Promise<T>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error(t('等待文件或版本核对超时，请重试；不会重复保存或调用 AI。'))),ms);})]);}finally{clearTimeout(timer);}}
export function FileExport({scope,snapshot,load,blocked=false,dirty=()=>false,blockedNote}:Props){
 const key=scope+':'+snapshot.revisionId+':'+snapshot.contentHash+':'+snapshot.title+':'+blocked;
 const live=useRef({key,epoch:0,alive:true});if(live.current.key!==key)live.current={key,epoch:live.current.epoch+1,alive:true};
 const lock=useRef<symbol|null>(null),[format,setFormat]=useState<ExportFormat>('docx'),[state,setState]=useState({key,busy:false,error:'',note:''});
 const own=state.key===key?state:null;
 useEffect(()=>{live.current.alive=true;lock.current=null;setState({key,busy:false,error:'',note:''});return()=>{live.current.alive=false;live.current.epoch++;};},[key]);
 const run=async()=>{
  if(lock.current||blocked||live.current.key!==key||!live.current.alive)return;
  if(dirty()){setState({key,busy:false,error:t('还有未保存的修改，请先保存或放弃，再导出选定版本。'),note:''});return;}
  const ticket=Symbol('export'),epoch=live.current.epoch;lock.current=ticket;setState({key,busy:true,error:'',note:''});
  const same=()=>live.current.alive&&live.current.key===key&&live.current.epoch===epoch&&lock.current===ticket;
  const check=(s:ExportSnapshot)=>{if((['title','text','revisionId','revisionNumber','contentHash'] as const).some(k=>s[k]!==snapshot[k]))throw Error(t('所选版本或名称已变化，请重新打开成果后导出；未改用最新版本。'));};
  try{
   const fresh=await bounded(load(),15000);if(!same())return;check(fresh);
   const bytes=await bounded(renderExport(fresh,format),45000);if(!same())return;
   const last=await bounded(load(),15000);if(!same())return;check(last);if(dirty())throw Error(t('导出期间出现未保存修改，请先处理修改，再导出。'));
   if(!bytes.length)throw Error(t('文件为空，尚未下载，请重试。'));
   const name=exportFilename(fresh,format),url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:EXPORT_MIME[format]}));
   try{const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);try{a.click();}finally{a.remove();}}finally{setTimeout(()=>URL.revokeObjectURL(url),60000);}
   if(same())setState({key,busy:false,error:'',note:t('已交给浏览器下载：{name}。请确认文件已保存；原稿仍可编辑。',{name})});
  }catch(e){if(same())setState({key,busy:false,error:t('{message} 原稿和旧版本保留。',{message:e instanceof Error?tx(e.message):t('这次文件未能生成，请重试。')}),note:''});}
  finally{if(lock.current===ticket){if(same())setState(s=>({...s,busy:false}));lock.current=null;}}
 };
 return <details className="file-export"><summary>{t('下载成果文件')}</summary><p>{t('导出第{n}个已保存版本，仅包含稿件名称和这一版正文。不会发送或提交到其他平台，也不调用 AI。',{n:snapshot.revisionNumber})}</p><label>{t('文件格式')}<select aria-label={t('成果文件格式')} value={format} disabled={own?.busy} onChange={e=>setFormat(e.target.value as ExportFormat)}>{(Object.keys(names) as ExportFormat[]).map(f=><option value={f} key={f}>{t(names[f])}</option>)}</select></label><p className="file-export-name">{t('文件名：{name}',{name:exportFilename(snapshot,format)})}</p><p>{t('保留标题、段落、列表和文字；表格、图片链接、代码及公式按原文字样保留，不转换成原生表格、图片或公式。复杂排版请下载后检查。')}</p>{format==='pdf'?<p>{t('PDF 首次下载需加载约11 MB中文字体。遇到字体不支持的字符会提示，不会悄悄省略。')}</p>:format==='pptx'?<p>{t('PPT 按标题和长文分页，文字可编辑；不自动摘要或设计图表。Word 和 PPT 使用本机字体，缺少“Noto Sans SC”时排版可能变化。')}</p>:format==='docx'?<p>{t('Word 使用本机字体，缺少“Noto Sans SC”时排版可能变化。')}</p>:<p>{t('纯文本保留已保存正文原文，不添加标题或版本说明。')}</p>}{blocked&&<p>{blockedNote?tx(blockedNote):t('请先完成保存、核对或退出编辑，再下载成果。')}</p>}<button type="button" className="st-btn" disabled={blocked||own?.busy} onClick={()=>void run()}>{own?.busy?t('正在核对并生成文件…'):t('下载所选版本')}</button>{own?.error&&<p role="alert">{own.error}</p>}{own?.note&&<p role="status">{own.note}</p>}</details>;
}
