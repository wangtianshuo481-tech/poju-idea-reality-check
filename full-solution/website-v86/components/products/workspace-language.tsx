'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {Globe} from 'lucide-react';
import {getLanguage,isContentLang} from '../../lib/i18n/core';
import {LanguageChoices} from '../poju/poju-language-choices';
import {setLang,t,useLang,type Lang} from '../poju/poju-i18n';
import '../poju/poju-first-language.css';
import './workspace-language.css';

export function WorkspaceLanguage({className=''}:{className?:string}){
 const {lang}=useLang();
 const [open,setOpen]=useState(false);
 const [pending,setPending]=useState<Lang|null>(null);
 const [failed,setFailed]=useState(false);
 const inProgress=useRef(false);
 const field=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const search=useRef<HTMLInputElement>(null);
 const options=useId();
 const title=useId();
 const current=getLanguage(lang);
 const close=(restoreFocus:boolean)=>{
  if(restoreFocus)trigger.current?.focus({preventScroll:true});
  setOpen(false);
 };
 useEffect(()=>{
  if(!open)return;
  search.current?.focus({preventScroll:true});
  const outside=(event:PointerEvent)=>{
   if(event.target instanceof Node&&!field.current?.contains(event.target))setOpen(false);
  };
  document.addEventListener('pointerdown',outside);
  return()=>document.removeEventListener('pointerdown',outside);
 },[open]);

 const select=async(next:Lang)=>{
  if(inProgress.current)return;
  if(next===lang){close(true);return;}
  inProgress.current=true;
  setFailed(false);
  setPending(next);
  try{
   if(await setLang(next))close(trigger.current?.getAttribute('aria-expanded')==='true');
   else setFailed(true);
  }finally{inProgress.current=false;setPending(null);}
 };

 return <div className={'pw-language '+className} ref={field} onBlur={event=>{
  if(event.relatedTarget&&!field.current?.contains(event.relatedTarget))close(false);
 }} onKeyDown={event=>{
  if(open&&event.key==='Escape'){
   event.preventDefault();
   event.stopPropagation();
   close(true);
  }
 }}>
  <button ref={trigger} className="pd-account-btn pw-language-trigger" type="button"
   aria-label={t('切换界面语言：{language}',{language:current.label})} aria-expanded={open} aria-controls={options}
   onClick={()=>{setFailed(false);setOpen(value=>!value);}}>
   <Globe aria-hidden="true" size={16}/>
   <span lang={current.html} dir={current.dir}>{current.label}</span>
  </button>
  <div className="pw-language-options" id={options} role="group" aria-labelledby={title} hidden={!open}>
   {open?<>
    <h2 className="pw-language-title" id={title}>{t('界面语言')}</h2>
    <LanguageChoices searchLabel={t('搜索语言')} noResults={t('没有找到语言')} onChoose={id=>void select(id)}
     pending={pending} selected={lang} searchRef={search}/>
    {!isContentLang(lang)?<p className="pl-note">{t('此语言仍有部分界面使用英文。')}</p>:null}
    {failed?<p className="pw-language-error" role="alert">{t('语言没有载入，请重试。')}</p>:null}
   </>:null}
  </div>
 </div>;
}
