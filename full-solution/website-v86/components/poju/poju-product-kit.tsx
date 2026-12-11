'use client';
// Shared page pieces of 破局决策 / 分身指导 / 教学制作台 (2026-11-11): load one object and act on it with its version,
// the sources picker (upload, paste, or the owner's own materials from 关于我), the reading record and the AI run state.
// Interface language: error / busy / note from useProductDoc keep the Chinese source (or a message the server already
// wrote in the page's language) and are translated where they are shown (RunState does, through tx()).
import {useCallback,useEffect,useRef,useState} from 'react';
import type {StudioWorld,ProfileDocument} from '../../lib/studio-types';
import {DocumentInput} from '../studio-app';
import {opId,type Request} from './poju-api';
import {activeRun,type ProductRun,type ProductSource} from '../../lib/product-types';
import {t,tx,keep,currentLang,fmtDate as fmtDateIntl} from './poju-i18n';

/** A title in the language's usual marks: 《…》, “…”, 『…』. */
const titled=(s:string)=>currentLang()==='en'?`“${s}”`:currentLang()==='ja'?`『${s}』`:`《${s}》`;
const listSep=()=>currentLang()==='en'?'; ':currentLang()==='ja'?'、':'；';

export type SourceDraft={title:string;text:string;kind:'paste'|'file'|'material'|'skill';materialId?:string|null;origin?:string;reprintOf?:string|null};

/** One product object: load, act with {generation, operationId, baseVersion}, refresh while an AI step runs. */
export function useProductDoc<T extends {id:string;version:number;runs:ProductRun[]}>(world:StudioWorld,request:Request,path:string,key:string){
 const [doc,setDoc]=useState<T|null>(null),[extra,setExtra]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(''),[note,setNote]=useState('');
 const latest=useRef<T|null>(null);latest.current=doc;
 const load=useCallback(async()=>{try{const v=await request(path);if(v.ownerKey!==world.ownerKey)throw Error('账户已改变，没有载入。请刷新。');setDoc(v[key]);setExtra(v);setError('');return v[key] as T;}catch(e:any){setError(e.message);return null;}},[path,key,request,world.ownerKey]);
 useEffect(()=>{void load();},[load]);
 // a step that was started elsewhere (another tab, a refresh during the call): poll until it finishes
 const running=doc?activeRun(doc.runs):null;
 useEffect(()=>{if(!running||busy)return;const timer=setInterval(()=>{void load();},4000);return()=>clearInterval(timer);},[running?.id,busy,load]);
 const act=useCallback(async(sub:string,body:Record<string,unknown>,label:string,done?:string)=>{
  const cur=latest.current;if(!cur)return null;setBusy(label);setError('');setNote('');
  const operationId=opId();
  // refresh first, then say what happened (a refresh must not wipe the message)
  try{const v=await request(path+sub,{generation:world.generation,operationId,baseVersion:cur.version,...body});
   await load();
   const next=v[key]??null;
   const run=next?.runs?.find((r:ProductRun)=>r.operationId===operationId);
   if(run?.status==='failed')setError(run.error?.message??'这一步没有完成，已有内容没有变化。');
   else if(done)setNote(done);
   return v;}
  catch(e:any){await load();setError(e.code==='version_changed'?'内容在别处有了新变化，已刷新；请再操作一次。':e.code==='model_not_configured'?'AI 还没有连接，这一步没有做；你的内容都还在。':e.message);return null;}
  finally{setBusy('');}},[request,path,key,world.generation,load]);
 return {doc,extra,error,setError,busy,note,setNote,load,act,running};
}

/** Paste, upload, or pick the owner's own materials. */
export function SourcesInput({world,value,onChange,withOrigin=false,max=6}:{world:StudioWorld;value:SourceDraft[];onChange:(v:SourceDraft[])=>void;withOrigin?:boolean;max?:number}){
 const [docs,setDocs]=useState<ProfileDocument[]>([]),[title,setTitle]=useState(''),[text,setText]=useState(''),[origin,setOrigin]=useState(''),[pick,setPick]=useState(false);
 const room=max-value.length;
 const mats=(world.materials as any[]).filter(m=>!m.deletion&&String(m.text??'').trim()).slice(0,60);
 const selfName=(id:string)=>world.selves.find(s=>s.id===id)?.name??'';
 useEffect(()=>{if(!docs.length)return;const add=docs.filter(d=>d.text?.trim()).slice(0,room).map(d=>({title:(d.name||t('文件')).slice(0,200),text:d.text,kind:'file' as const}));if(add.length)onChange([...value,...add]);setDocs([]);},[docs]);// eslint-disable-line react-hooks/exhaustive-deps
 return <div className="pj-src">
  {value.length>0&&<ul className="pj-src-list">{value.map((s,i)=><li key={i}><span className="pj-tag">{s.kind==='material'?t('关于我'):s.kind==='file'?t('文件'):t('粘贴')}</span><span>{titled(s.title)}<small className="pj-muted"> · {t('{n} 字',{n:s.text.length.toLocaleString()})}{s.text.length>20000?t('（只读前 20000 字）'):''}{s.origin?' · '+t('出处 {origin}',{origin:s.origin}):''}{s.reprintOf?' · '+t('转载'):''}</small></span><button type="button" className="pj-link" onClick={()=>onChange(value.filter((_,j)=>j!==i))}>{t('移除')}</button></li>)}</ul>}
  {room>0?<>
   <DocumentInput documents={docs} onChange={setDocs}/>
   <details className="pj-src-paste"><summary>{t('粘贴一段文字')}</summary>
    <input value={title} maxLength={200} onChange={e=>setTitle(e.target.value)} placeholder={t('标题，比如：招生简章、我的笔记')}/>
    <textarea value={text} rows={4} onChange={e=>setText(e.target.value)} placeholder={t('把文字贴在这里')}/>
    {withOrigin&&<input value={origin} maxLength={300} onChange={e=>setOrigin(e.target.value)} placeholder={t('原始出处（网址或出处名，可不填）：同一出处的转载只算一个独立来源')}/>}
    <button type="button" className="pj-btn" disabled={!text.trim()} onClick={()=>{onChange([...value,{title:title.trim()||text.trim().slice(0,16),text,kind:'paste',...withOrigin&&origin.trim()?{origin:origin.trim()}:{}}]);setTitle('');setText('');setOrigin('');}}>{t('加入')}</button>
   </details>
   {mats.length>0&&<details className="pj-src-paste" open={pick} onToggle={e=>setPick((e.target as HTMLDetailsElement).open)}><summary>{t('从「关于我」的资料里选')}</summary>
    <ul className="pj-src-pick">{mats.map(m=>{const on=value.some(v=>v.materialId===m.id);return <li key={m.id}><label><input type="checkbox" checked={on} disabled={!on&&room<=0} onChange={()=>onChange(on?value.filter(v=>v.materialId!==m.id):[...value,{title:String(m.title).slice(0,200),text:String(m.text),kind:'material',materialId:m.id}])}/>{titled(String(m.title).replace(keep('为这个分身找到的材料 · '),''))}<small className="pj-muted"> · {selfName(m.selfId)} · {t('{n} 字',{n:String(m.text).length})}</small></label></li>;})}</ul>
   </details>}
  </>:<p className="pj-muted">{t('最多 {max} 份资料。',{max})}</p>}
 </div>;
}
export const toSourceInput=(s:SourceDraft)=>({title:s.title,text:s.text,kind:s.kind,...s.materialId?{materialId:s.materialId}:{},...s.origin?{origin:s.origin}:{},...s.reprintOf?{reprintOf:s.reprintOf}:{}});

/** "读了多少" for one source, in the interface language (same text as readingNote in lib/product-types). */
const readNote=(s:Pick<ProductSource,'title'|'chars'|'readChars'>)=>s.readChars>=s.chars?t('《{title}》全文 {chars} 字',{title:s.title,chars:s.chars}):t('《{title}》前 {read} 字（共 {chars} 字，后面没有读）',{title:s.title,read:s.readChars,chars:s.chars});
export function Reading({sources}:{sources:Pick<ProductSource,'title'|'chars'|'readChars'>[]}){
 if(!sources.length)return <p className="pj-muted pj-reading">{t('没有附资料：只依据你写下的话。')}</p>;
 return <p className="pj-muted pj-reading">{t('读了：')}{sources.map((s,i)=><span key={i}>{readNote(s)}{i<sources.length-1?listSep():''}</span>)}</p>;
}
export function RunState({running,busy,error,note,label}:{running:ProductRun|null;busy:string;error:string;note:string;label?:Record<string,string>}){
 const what=tx(busy||(running?label?.[running.kind]??'AI 正在处理':''));
 return <>{what&&<p className="pj-info pj-running" role="status"><span className="pj-dot"/>{t('{what}…（通常半分钟到一分钟；离开页面不会丢，回来会看到结果）',{what})}</p>}{error&&<p className="pj-error" role="alert">{tx(error)}</p>}{!what&&!error&&note&&<p className="pj-info" role="status">{tx(note)}</p>}</>;
}
/** The last run's stored error message (written in Chinese by the server), in the interface language. */
export function lastFailure(runs:ProductRun[],kind?:string){const r=[...runs].reverse().find(x=>!kind||x.kind===kind);return r?.status==='failed'?tx(r.error?.message??'上一次没有完成。'):'';}
/** "11月5日 14:05" in Chinese as before; English and Japanese use their usual form. */
export const fmtDate=(at:string)=>{if(currentLang()!=='zh')return fmtDateIntl(at,true);const d=new Date(at);return t('{m}月{d}日 {time}',{m:d.getMonth()+1,d:d.getDate(),time:`${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`});};
export function Empty({children}:{children:React.ReactNode}){return <p className="pj-muted pj-empty">{children}</p>;}
