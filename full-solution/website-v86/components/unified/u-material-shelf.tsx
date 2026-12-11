'use client';
// 素材架 (2026-11-16; v3 spec/02 §3「怎样读取并重用素材」): every material a teaching method is drafted from, with what it
// is, whether it can be used (可用 / 部分可用 / 失败 / 处理中), its revision, its rights, what could not be read, and how many
// step sources quote it. Text read from a picture, a scanned page or speech can be checked and corrected by the author,
// and text can be added where a part could not be read; either makes a new revision, and sources quoting the material are
// checked again against it (the step editor says when a quote moved or is gone).
import {useState,type FormEvent} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {u,useU,type UError} from './u-api';
import {ErrorBox,Loading,Badge} from './u-kit';

const LIC=():Record<string,string>=>({own_work:t('我自己写的'),licensed:t('有许可'),permission_granted:t('已得到授权'),public:t('公开资料'),unknown:t('不确定')});
const clock=(n:number)=>{const x=Math.max(0,Math.floor(n)),h=Math.floor(x/3600),m=Math.floor(x%3600/60),s=x%60;const two=(v:number)=>String(v).padStart(2,'0');return h?`${h}:${two(m)}:${two(s)}`:`${two(m)}:${two(s)}`;};
const secs=(s:string)=>{const p=s.trim().split(':').map(Number);if(!p.length||p.some(x=>!Number.isFinite(x)||x<0))return null;return p.reduce((a,b)=>a*60+b,0);};

/** What kind of material this is, in words. */
export function kindLabel(m:any):string{
 const k=m.mediaInfo?.kind;
 if(k==='image')return t('图片');if(k==='video')return t('视频');if(k==='audio')return t('录音');if(k==='scan')return t('扫描 PDF');
 if(m.media?.kind==='subtitles')return t('视频字幕');
 if(m.mime==='application/pdf')return 'PDF';if(/wordprocessing/.test(m.mime??''))return 'Word';if(m.mime==='text/html')return t('网页');return t('文字');
}
/** Whether it can be used: read in full, read with parts missing, failed, or still being read. */
export function usable(m:any):{state:string;label:string}{
 const s=m.parse?.state;if(s==='failed')return{state:'failed',label:t('失败')};
 if(s==='uploaded'||s==='awaiting_upload')return{state:'warn',label:t('还没有开始读取')};
 if(s!=='parsed')return{state:'queued',label:t('处理中')};
 const gaps=(m.mediaInfo?.gaps??[]).length,added=m.mediaInfo?.supplements??0;
 return gaps?{state:'warn',label:added?t('部分可用（作者补充了 {n} 处）',{n:added}):t('部分可用')}:{state:'done',label:t('可用')};
}
/** One line on what was read from a picture, a video, a recording or scanned pages. */
export function mediaSummary(m:any):string{
 const x=m.mediaInfo;if(!x)return'';const parts:string[]=[];
 if(x.kind==='image')parts.push(t('识别出 {n} 行文字',{n:x.lines}));
 if(x.kind==='video'||x.kind==='audio'){if(x.duration)parts.push(t('时长 {d}',{d:clock(x.duration)}));
  parts.push(x.speech==='subtitles'?t('讲话来自字幕（{n} 段）',{n:x.cues}):x.speech==='transcript'?t('讲话来自转写（{n} 段）',{n:x.cues}):t('讲话内容未知'));
  if(x.kind==='video')parts.push(t('读了 {n} 个画面',{n:(x.frames??[]).filter((f:any)=>f.readable).length}));}
 if(x.kind==='scan')parts.push(t('识别了 {n} 页扫描页',{n:(x.pages??[]).length}));
 if(x.supplements)parts.push(t('作者补充 {n} 处',{n:x.supplements}));
 if(x.checkedAt)parts.push(t('文字已由作者核对'));
 return parts.join(' · ');
}

export function MaterialShelf({materials,steps,reload}:{materials:any[];steps:any[];reload:()=>void}){
 if(!materials.length)return null;
 const cited=(id:string)=>steps.reduce((n:number,s:any)=>n+(s.sources??[]).filter((x:any)=>x.material===id).length,0);
 return <section className="us-shelf" aria-labelledby="us-shelf-h"><h4 id="us-shelf-h">{t('素材架')}</h4>
  <p className="pj-muted us-small">{t('图片、扫描页、视频画面和录音要调用模型读取，按「用量与预算」里的价格计费，每一步先按最高可能费用预留；读不出的部分会写在这里，可以补上。')}</p>
  <ul className="us-shelf-list">{materials.map(m=><ShelfItem key={m.id} m={m} cited={cited(m.id)} reload={reload}/>)}</ul></section>;
}
function ShelfItem({m,cited,reload}:{m:any;cited:number;reload:()=>void}){
 const [open,setOpen]=useState<'check'|'add'|null>(null);const st=usable(m);const gaps:string[]=m.mediaInfo?.gaps??[];
 const canEdit=!!m.mediaInfo&&m.parse?.state==='parsed';
 return <li className="us-shelf-item">
  <div><b>{m.title}</b> <span className="pj-muted us-small">{kindLabel(m)}</span> <Badge state={st.state} label={st.label}/></div>
  <div className="pj-muted us-small">{t('第 {v} 版',{v:m.version})} · {LIC()[m.license]??m.license} · {cited?t('被 {n} 条步骤出处引用',{n:cited}):t('还没有步骤引用')}{mediaSummary(m)?' · '+mediaSummary(m):''}</div>
  {m.parse?.state==='failed'&&m.parse.error?<p className="us-bad us-small">{tx(m.parse.error)}</p>:null}
  {m.parse?.state==='uploaded'||m.parse?.state==='awaiting_upload'?<p className="us-small pj-muted">{t('上传中途停了，还没有开始读取。再选一次同一个文件会接着上传；也可以在「账户设置 → 资料与授权」里删除它。')}</p>:null}
  {gaps.length?<ul className="us-gaps us-small" aria-label={t('读不出或要核对的部分')}>{gaps.map((g,i)=><li key={i}>{tx(g)}</li>)}</ul>:null}
  {canEdit?<div className="u-actions"><button type="button" className="pj-link" aria-expanded={open==='check'} onClick={()=>setOpen(open==='check'?null:'check')}>{t('核对识别文字')}</button>
   <button type="button" className="pj-link" aria-expanded={open==='add'} onClick={()=>setOpen(open==='add'?null:'add')}>{t('补上读不出的内容')}</button></div>:null}
  {open==='check'?<CheckText m={m} done={()=>{setOpen(null);reload();}}/>:null}
  {open==='add'?<AddText m={m} done={()=>{setOpen(null);reload();}}/>:null}
 </li>;
}
function CheckText({m,done}:{m:any;done:()=>void}){
 const d=useU<any>(`/materials/${m.id}?full=1`);const [text,setText]=useState<string|null>(null);const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 if(d.error)return <ErrorBox error={d.error} onRetry={d.reload}/>;if(!d.data)return <Loading/>;
 const cur=text??d.data.text??'';const uncertain:any[]=m.mediaInfo?.uncertain??[];
 const save=async(e:FormEvent)=>{e.preventDefault();if(busy)return;setBusy(true);setErr(null);try{await u('PUT',`/materials/${m.id}/text`,{version:m.version,text:cur});done();}catch(x){setErr(x as UError);}finally{setBusy(false);}};
 return <form className="us-panel" onSubmit={save}>
  {uncertain.length?<><p className="us-small">{t('这些字词识别得不确定，请对照原件核对：')}</p><ul className="us-small">{uncertain.map((x:any,i:number)=><li key={i}><span className="u-mono">{x.at}</span>{' '}{x.words.map((w:string)=>`「${w}」`).join(' ')}</li>)}</ul></>:<p className="us-small pj-muted">{t('没有标为不确定的字词。仍可对照原件改正。')}</p>}
  <label className="us-small" htmlFor={'us-ck-'+m.id}>{t('识别出的文字（方括号里是位置标记，请保留，出处靠它找到位置）')}</label>
  <textarea id={'us-ck-'+m.id} rows={12} value={cur} maxLength={200000} onChange={e=>setText(e.target.value)}/>
  <p className="pj-muted us-small">{t('保存后这份资料成为新版本；引用它的出处会按新版本重新核对。')}</p>
  <div className="u-actions"><button className="pj-btn primary" disabled={busy||text===null}>{busy?t('正在保存…'):t('保存核对过的文字')}</button></div>
  <ErrorBox error={err}/>
 </form>;
}
function AddText({m,done}:{m:any;done:()=>void}){
 const k=m.mediaInfo?.kind;const timed=k==='video'||k==='audio',paged=k==='scan';
 const [where,setWhere]=useState(''),[text,setText]=useState('');const [busy,setBusy]=useState(false),[err,setErr]=useState<UError|null>(null);
 const at=timed&&where.trim()?secs(where):null,page=paged&&where.trim()?Number(where):null;
 const bad=(timed&&where.trim()&&at===null)||(paged&&where.trim()&&!(Number.isInteger(page)&&page!>=1));
 const send=async(e:FormEvent)=>{e.preventDefault();if(busy||bad||text.trim().length<2)return;setBusy(true);setErr(null);
  try{await u('POST',`/materials/${m.id}/supplement`,{version:m.version,...(at!==null?{t:at}:{}),...(page!==null?{page}:{}),text});done();}catch(x){setErr(x as UError);}finally{setBusy(false);}};
 return <form className="us-panel" onSubmit={send}>
  {timed?<label className="us-small">{t('时间点（分:秒，可不填）')}<input value={where} placeholder="01:30" inputMode="numeric" onChange={e=>setWhere(e.target.value)} aria-invalid={!!bad}/></label>:null}
  {paged?<label className="us-small">{t('页码（可不填）')}<input value={where} inputMode="numeric" onChange={e=>setWhere(e.target.value)} aria-invalid={!!bad}/></label>:null}
  {bad?<p className="us-bad us-small" role="alert">{timed?t('时间点写成“分:秒”，例如 01:30。'):t('页码写一个正整数。')}</p>:null}
  <label className="us-small" htmlFor={'us-sp-'+m.id}>{t('要补的内容（会标为“作者补充”，和识别出的文字分开）')}</label>
  <textarea id={'us-sp-'+m.id} rows={4} value={text} maxLength={4000} onChange={e=>setText(e.target.value)}/>
  <div className="u-actions"><button className="pj-btn primary" disabled={busy||!!bad||text.trim().length<2}>{busy?t('正在保存…'):t('补上')}</button></div>
  <ErrorBox error={err}/>
 </form>;
}
