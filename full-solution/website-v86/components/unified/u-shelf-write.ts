'use client';
import {useEffect,useRef,useState} from 'react';
import {parsePending,persistOperation,clearOperation,operationReceipt} from './u-operation-journal';
import {tx} from '../poju/poju-i18n';
import {localDraftScope,newKey,u,type UError} from './u-api';

type Request={method:'POST'|'PATCH'|'PUT';path:string;body:unknown;localSnapshot?:{key:string;body:string}};
type Pending=Request&{key:string;at:number};
const TTL=7*86400000;
function read(key:string):Pending|null{return parsePending(localStorageSafe(key)) as Pending|null;}
function localStorageSafe(key:string){try{return localStorage.getItem(key);}catch{return null;}}
function unsafeRecovery(key:string){try{const raw=localStorage.getItem(key);return raw!==null&&!read(key);}catch{return true;}}
function clearOwn(key:string,original:Pending){try{clearOperation(key,original);return true;}catch{return false;}}
function store(key:string,value:Pending){try{persistOperation(key,value);localStorage.setItem(key,JSON.stringify(value));return localStorage.getItem(key)===JSON.stringify(value);}catch{return false;}}
/** Keeps the original operation, including its body, after an uncertain HTTP result. Never retries automatically. */
export function useShelfWrite(id:string,requireStorage=true){
 const scope=localDraftScope('library-write',id),pending=useRef<Pending|null>(read(scope)),lock=useRef(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState<UError|null>(null),[uncertain,setUncertain]=useState(!!pending.current);
 useEffect(()=>{pending.current=read(scope);setBusy(false);setError(null);setUncertain(!!pending.current);},[scope]);
 const run=async(request?:Request)=>{if(lock.current)return;if(requireStorage&&unsafeRecovery(scope)){setError(Object.assign(new Error(tx('本机无法保留恢复记录，未发送创建请求。')),{code:'STATE_CONFLICT',status:400,next:''}));return;}if(requireStorage){const saved=read(scope);if(saved&&saved.key!==pending.current?.key){pending.current=saved;setUncertain(true);setError(null);return;}}lock.current=true;setBusy(true);setError(null);
  const recovering=!!pending.current;
  pending.current??=request?{...request,key:newKey(),at:Date.now()}:null;
  if(!pending.current){lock.current=false;setBusy(false);return;}
  // Freeze the payload before its first dispatch, not only when an acknowledgement is lost.
  const original=JSON.parse(JSON.stringify(pending.current)) as Pending;pending.current=original;if(!store(scope,original)&&requireStorage){pending.current=null;setError(Object.assign(new Error(tx('本机无法保留恢复记录，未发送创建请求。')),{code:'STATE_CONFLICT',status:400,next:''}));lock.current=false;setBusy(false);return;}
  try{
   if(recovering){
    // An absent receipt can also mean the original request is still running. Only a known committed
    // operation may read its immutable idempotent response; an unknown operation is never resent.
    const receipt=await operationReceipt(scope,original);
    if(localDraftScope('library-write',id)!==scope)return;
    if(receipt.state!=='recorded'||typeof receipt.status!=='number'||receipt.status<200||receipt.status>=300)
     throw Object.assign(new Error(tx('尚未找到保存回执，请回原入口确认，不要新建另一份。')),{code:'UNKNOWN',status:409,next:''});
   }
   if(localDraftScope('library-write',id)!==scope)return;
   const result=await u(original.method,original.path,original.body,{idem:original.key});clearOwn(scope,original);
   if(localDraftScope('library-write',id)!==scope)return;
   pending.current=null;
   setUncertain(false);return result;
  }catch(e){if(localDraftScope('library-write',id)!==scope)return;const failure=e as UError;
   const unknown=recovering||['NETWORK','UNKNOWN','IDEMPOTENCY_CONFLICT'].includes(failure.code)||requireStorage&&(failure.status===0||failure.status>=500||failure.status===401||failure.status===403||failure.code==='STATE_CONFLICT'&&failure.sourceText?.message==='这次操作没有确认保存，请刷新后重试。');
   if(!unknown){pending.current=null;clearOwn(scope,original);}setUncertain(unknown);setError(failure);
  }finally{lock.current=false;if(localDraftScope('library-write',id)===scope)setBusy(false);}
 };
 return{run,busy,error,uncertain,pendingRequest:pending.current};
}
export function readShelfNote(key:string):string|null{try{const v=JSON.parse(localStorage.getItem(key)||'null');return typeof v?.text==='string'&&v.text.length<=2000&&Date.now()-v.at<TTL?v.text:null;}catch{return null;}}
export function rememberShelfNote(key:string,text:string|null){try{if(text===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify({text,at:Date.now()}));}catch{}}
