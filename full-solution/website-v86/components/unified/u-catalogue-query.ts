'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLang,t,currentLang} from '../poju/poju-i18n';
import {u,useSpace,localDraftScope,type UError} from './u-api';

export function catalogueFamily(path:string){const [base,raw]=path.split('?');const q=new URLSearchParams(raw);q.delete('offset');q.delete('limit');q.sort();return base+'?'+q;}
/** Read-only catalogue requests: retain only the last confirmed page of this exact filter and identity. */
export function useCatalogueQuery<T>(path:string,deps:unknown[]=[]){
 const space=useSpace(),{lang}=useLang(),identity=localDraftScope('catalogue','read')+':'+lang;
 const family=identity+':'+catalogueFamily(path);
 const [answer,setAnswer]=useState<{family:string;path:string;data:T}|null>(null);
 const [failure,setFailure]=useState<{family:string;error:UError}|null>(null);
 const [pending,setPending]=useState<string|null>(null),[tick,setTick]=useState(0);
 const sequence=useRef(0);
 const reload=useCallback(async()=>{setTick(n=>n+1);},[]);
 useEffect(()=>{
  const seq=++sequence.current,controller=new AbortController(),language=currentLang();let timedOut=false;
  const active=()=>sequence.current===seq&&language===currentLang()&&!controller.signal.aborted;
  setPending(family);setFailure(null);
  const timer=setTimeout(()=>{if(sequence.current!==seq)return;timedOut=true;controller.abort();setFailure({family,error:Object.assign(Error(t('读取超时，请重试。')),{code:'NETWORK',status:0,next:''})});setPending(null);},18000);
  void u<T>('GET',path,undefined,{signal:controller.signal}).then(data=>{if(active())setAnswer({family,path,data});}).catch(error=>{if(active()&&!timedOut)setFailure({family,error:error as UError});}).finally(()=>{clearTimeout(timer);if(sequence.current===seq)setPending(null);});
  return()=>{sequence.current++;clearTimeout(timer);controller.abort();};
 },[path,family,space,lang,tick,...deps]);
 return {data:answer?.family===family?answer.data:null,dataPath:answer?.family===family?answer.path:null,error:failure?.family===family?failure.error:null,loading:pending===family,reload};
}
