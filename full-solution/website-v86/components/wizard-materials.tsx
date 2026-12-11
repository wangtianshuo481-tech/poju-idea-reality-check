'use client';
import {useEffect,useRef,useState} from 'react';
import type {ComponentType} from 'react';
import type {ProfileDocument} from '../lib/studio-types';

interface Props {
 documents:ProfileDocument[];
 onChange:(documents:ProfileDocument[])=>void;
 DocumentInput:ComponentType<{documents:ProfileDocument[];onChange:(documents:ProfileDocument[])=>void}>;
 confirmText:(name:string,text:string)=>Promise<ProfileDocument>;
}

/** Preparation only: no server write and no model call occurs in this editor. */
export function WizardMaterials({documents,onChange,DocumentInput,confirmText}:Props){
 const [title,setTitle]=useState(''),[text,setText]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const alive=useRef(true),lease=useRef(0),locked=useRef(false),current=useRef(documents);current.current=documents;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;lease.current++;locked.current=false;};},[]);
 const add=async()=>{if(locked.current)return;if(current.current.length>=3){setError('最多一起带上3份确认文字。可以移除一份，或建立后再到材料库补充。');return;}locked.current=true;setSaving(true);setError('');const token=++lease.current,base=JSON.stringify(current.current),name=title.trim(),body=text;
  try{const document=await confirmText(name,body);if(!alive.current||lease.current!==token)return;if(JSON.stringify(current.current)!==base){setError('文件清单刚有变化，手写文字仍保留，请核对后重新确认。');return;}onChange([...current.current,document]);setTitle('');setText('');}
  catch(e){if(alive.current&&lease.current===token)setError((e as Error).message);}
  finally{if(alive.current&&lease.current===token){locked.current=false;setSaving(false);}}
 };
 return <section className="wizard-materials" aria-label="建立时一起带上的材料" data-unsaved={title.trim()||text.trim()?'true':undefined}>
  <h3>建立时一起带上的材料（选填）</h3>
  <p>可以先确认最多3份文件文字或笔记。它们只在确认建立分身时，和这个分身一起保存；不会自动发送给AI。</p>
  <DocumentInput documents={documents} onChange={onChange}/>
  <details><summary>或写一份材料笔记</summary>
   <label className="st-field"><span>材料标题</span><input value={title} maxLength={180} disabled={saving} onChange={e=>setTitle(e.target.value)}/></label>
   <label className="st-field"><span>材料正文</span><textarea value={text} rows={4} maxLength={4000} disabled={saving} onChange={e=>setText(e.target.value)}/><small>{text.length} / 4000字；保留原来的否定和限定。</small></label>
   <button className="st-btn" type="button" disabled={saving||!title.trim()||!text.trim()||documents.length>=3} onClick={add}>{saving?'正在确认文字…':'确认并加入这份笔记'}</button>
  </details>
  {error&&<p className="st-error" role="alert">{error}</p>}
  <p className="st-subtle">已确认{documents.length} / 3份，尚未入库。未确认的笔记或文件需要先确认或清空，不能被跳过。</p>
 </section>;
}
