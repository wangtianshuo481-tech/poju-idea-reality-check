'use client';
// Page side of the unified API (2026-11-12). Every call sends the page language and, inside the sample space, the
// sample-space header; long-running creations send an Idempotency-Key that the caller keeps until the answer arrives,
// so a double click or a retry after a lost answer returns the same job instead of a second one.
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {currentLang,t,useLang} from '../poju/poju-i18n';
import type {ErrorText} from '../../lib/unified/errors';

export type UError=Error&{code:string;next:string;status:number;sourceText?:ErrorText;detail?:Record<string,unknown>};
let ownerKey:string|null=null;
export function setOwnerKey(k:string|null){ownerKey=k;}
export const localDraftScope=(kind:string,id:string)=>['poju',kind,ownerKey??'unselected',currentSpace(),id].join(':');

// Space: real (default) or the separate sample space, remembered on this device.
const SPACE_KEY='poju:space';
const subs=new Set<()=>void>();
let space:'real'|'demo'=(()=>{try{return localStorage.getItem(SPACE_KEY)==='demo'?'demo':'real';}catch{return'real';}})();
export function setSpace(s:'real'|'demo'){space=s;try{localStorage.setItem(SPACE_KEY,s);}catch{}subs.forEach(f=>f());}
export function useSpace(){return useSyncExternalStore(f=>{subs.add(f);return()=>subs.delete(f);},()=>space,()=>'real' as const);}
export const currentSpace=()=>space;

// Which separate product the page belongs to (2026-11-13); null inside the combined workspace (/all). New materials
// remember it, and a product lists only its own materials plus older ones that were added before products had names.
export type ProductKey='poju'|'teach'|'selves';
let product:ProductKey|null=null;
export function setProduct(p:ProductKey|null){product=p;}
export const currentProduct=()=>product;
export function ownMaterials<T>(list:T[]):T[]{return product?list.filter(m=>{const o=(m as {origin?:string|null}).origin;return!o||o===product;}):list;}
const productBody=()=>product?{product}:{};

export const newKey=()=>crypto.randomUUID();
export async function u<T=any>(method:'GET'|'POST'|'PATCH'|'PUT'|'DELETE',path:string,body?:unknown,opts:{idem?:string;raw?:Uint8Array;ifMatch?:number|string;signal?:AbortSignal}={}):Promise<T>{
 const headers:Record<string,string>={'x-poju-lang':currentLang()};
 if(ownerKey)headers['X-Island-Expected-Owner']=ownerKey;
 if(space==='demo')headers['x-poju-space']='demo';
 if(opts.idem)headers['Idempotency-Key']=opts.idem;
 if(opts.ifMatch!==undefined)headers['If-Match']='"'+String(opts.ifMatch)+'"';
 let payload:BodyInit|undefined;
 if(opts.raw){payload=opts.raw as BodyInit;headers['content-type']='application/octet-stream';}
 else if(body!==undefined){payload=JSON.stringify(body);headers['content-type']='application/json';}
 let r:Response;
 try{r=await fetch('/api/v2'+path,{method,credentials:'same-origin',headers,body:payload,signal:opts.signal});}
 catch{throw Object.assign(new Error(t('没有连上服务器。你的输入还在，请检查网络后重试。')),{code:'NETWORK',next:'',status:0}) as UError;}
 let env:any=null;try{env=await r.json();}catch{}
 if(!r.ok||!env||env.error){
  const e=env?.error;
  throw Object.assign(new Error(e?.message??t('这次没有确认保存，输入还在。')),{code:e?.code??'UNKNOWN',next:e?.next??'',status:r.status,sourceText:e?.sourceText,detail:e?.detail}) as UError;
 }
 return env.data as T;
}
/** Load and keep one GET result; `reload` refetches. No fake progress: while loading, `data` keeps the last answer. */
export function useU<T=any>(path:string|null,deps:unknown[]=[]){
 const [data,setData]=useState<T|null>(null),[error,setError]=useState<UError|null>(null),[loading,setLoading]=useState(false);
 const sp=useSpace();const {lang}=useLang();const seq=useRef(0);
 const reload=useCallback(async()=>{
  if(!path){setLoading(false);return;}
  const n=++seq.current;const requestLanguage=currentLang();setLoading(true);
  const active=()=>n===seq.current&&requestLanguage===currentLang();
  try{const v=await u<T>('GET',path);if(active()){setData(v);setError(null);}}
  catch(e){if(active())setError(e as UError);}
  finally{if(active())setLoading(false);}
 },
 // eslint-disable-next-line react-hooks/exhaustive-deps
 [path,sp,...deps]);
 const previousReload=useRef<typeof reload|null>(null);
 useEffect(()=>{
  // A language change refetches presentation data without unmounting editors or restarting their own polling.
  if(previousReload.current!==reload){previousReload.current=reload;setData(null);}
  setError(null);
  void reload();
  return()=>{seq.current++;};
 },[reload,lang]);
 return{data,error,loading,reload,setData};
}
/** Server-sent events of a run, resuming after the last seen event; the browser reconnects by itself. */
export function useEvents(path:string|null,onEvent:(e:{seq:number;type:string;data:any})=>void){
 // These are stored, sequenced events. The view formats event names and times in the chosen language.
 const sp=useSpace();const cb=useRef(onEvent);cb.current=onEvent;
 useEffect(()=>{if(!path||typeof EventSource==='undefined')return;
  const es=new EventSource('/api/v2'+path+(path.includes('?')?'&':'?')+(sp==='demo'?'space=demo':'space=real'));
  const h=(m:MessageEvent)=>{try{cb.current({seq:Number(m.lastEventId),type:m.type,data:JSON.parse(m.data)});}catch{}};
  es.addEventListener('message',h);for(const ty of ['stage','counts','state','branch','candidate','log','done'])es.addEventListener(ty,h as any);
  return()=>es.close();},[path,sp]);
}
export type Extract=(f:File)=>Promise<{text:string;pages?:{page:number;start:number}[];truncated?:boolean}|null>;
const fail=(msg:string,code='INVALID_FILE',status=400)=>Object.assign(new Error(msg),{code,next:'',status}) as UError;
async function fetchStoredMaterial(id:string,errorMessage:string){
 const headers:Record<string,string>={'x-poju-lang':currentLang()};
 if(ownerKey)headers['X-Island-Expected-Owner']=ownerKey;
 if(space==='demo')headers['x-poju-space']='demo';
 const {url}=await u<{url:string}>('POST',`/materials/${id}/download-url`);
 let response:Response;
 try{response=await fetch(url,{credentials:'same-origin',headers,redirect:'error'});}catch{throw fail(errorMessage,'NETWORK',0);}
 if(!response.ok){
  const envelope=await response.json().catch(()=>null) as {error?:{message?:string;code?:string}}|null;
  throw fail(envelope?.error?.message??errorMessage,envelope?.error?.code??'NETWORK',response.status);
 }
 return response;
}
export async function downloadStoredMaterial(material:{id:string;title:string}){
 const response=await fetchStoredMaterial(material.id,t('导出没有成功。'));
 const encoded=response.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
 let name=material.title;
 if(encoded){try{name=decodeURIComponent(encoded);}catch{}}
 const url=URL.createObjectURL(await response.blob());
 const link=document.createElement('a');
 link.href=url;link.download=name;
 document.body.appendChild(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
}
/** Text of a PDF that the server fetched by link: the original comes back from this site and is read here, page by
 *  page, as an uploaded PDF is. Scanned pages have no text layer; this build has no OCR and says so. */
export async function readStoredPdf(material:{id:string;title:string;mime?:string},extract:Extract,key=newKey(),write?:(body:{text:string;pages:any[];truncated:boolean})=>Promise<unknown>){
 const res=await fetchStoredMaterial(material.id,t('PDF 已经保存，但浏览器没有取回它来读取文字。请稍后在资料库里点“读取文字”。'));
 const mime=material.mime??'application/pdf',ext=mime.includes('wordprocessingml')?'.docx':'.pdf',title=material.title||'document';
 const file=new File([await res.arrayBuffer()],title.toLowerCase().endsWith(ext)?title:title+ext,{type:mime});
 const x=await extract(file);
 if(!x||!x.text.trim())throw fail(t('没有从这个 PDF 里读到文字（可能是扫描件）。这一版没有文字识别（OCR）。'));
 const body={text:x.text,pages:x.pages??[],truncated:!!x.truncated};
 return write?write(body):u('POST',`/materials/${material.id}/process`,body,{idem:key+'-p'});
}
/** Import a material by link: a web page, a PDF, a subtitle file or plain text. */
export type UrlImportState={key?:string;result?:{material:any;needsBrowserText:boolean;jobId:string|null};processed?:boolean};
export async function importFromUrl(url:string,license:string,extract:Extract,state:UrlImportState={}){
 const key=state.key??=newKey();
 const r=state.result??=await u<{material:any;needsBrowserText:boolean;jobId:string|null}>('POST','/materials/from-url',{url:url.trim(),license,...productBody()},{idem:key});
 if(r.needsBrowserText&&!state.processed){await readStoredPdf(r.material,extract,key);state.processed=true;}
 return r;
}
/** Read a chosen file for upload: bytes plus, for PDF / Word, the text extracted in the browser with page starts. */
/** Where an upload got to, so a retry carries on from there with the same key instead of making a second material. */
export type UploadState={key?:string;materialId?:string;uploadUrl?:string;uploaded?:boolean;sent?:string[]};
type Read={text:string;pages?:{page:number;start:number}[];truncated?:boolean;assets?:{kind:'frame'|'page';t?:number;page?:number;bytes:Uint8Array}[];duration?:number;subtitles?:string;skipped?:{pages?:number[];frames?:number}};
export async function uploadFile(file:File,license='own_work',extract?:(f:File)=>Promise<Read|null>,st:UploadState={},afterRegistration?:(id:string)=>void){
 const scope=localDraftScope('upload',currentProduct()??'');
 const checkScope=()=>{if(scope!==localDraftScope('upload',currentProduct()??''))throw fail(t('账户尚未确认，未发送创建请求。'),'STATE_CONFLICT',409);};
 const bytes=new Uint8Array(await file.arrayBuffer());
 const key=st.key??=newKey();
 checkScope();
 if(!st.materialId||!st.uploadUrl){const made=await u<{material:{id:string};uploadUrl:string}>('POST','/materials/upload-url',{filename:file.name,size:bytes.length,license,...productBody()},{idem:key});st.materialId=made.material.id;st.uploadUrl=made.uploadUrl;}
 checkScope();afterRegistration?.(st.materialId);
 if(!st.uploaded){await u('PUT',st.uploadUrl!.replace(/^\/api\/v2/,''),undefined,{raw:bytes});st.uploaded=true;}
 const binary=/\.(pdf|docx)$/i.test(file.name),media=/\.(png|jpe?g|webp|mp4|mov|webm|m4a|mp3|wav)$/i.test(file.name);
 let body:any={};
 if(binary&&extract){const x=await extract(file);if(!x)throw Object.assign(new Error(t('没有从这个文件里读到文字。')),{code:'INVALID_FILE',next:'',status:400});body={text:x.text,pages:x.pages??[],truncated:!!x.truncated,...(x.skipped?{skipped:x.skipped}:{})};await sendAssets(st,x.assets,checkScope);}
 // 2026-11-16: pictures, video and audio: frames the browser took, the length it read, a subtitle file picked with it
 else if(media&&extract){const x=await extract(file);if(x){body={...(x.duration?{duration:Math.min(24*3600,x.duration)}:{}),...(x.subtitles?{subtitles:x.subtitles}:{}),...(x.skipped?{skipped:x.skipped}:{})};await sendAssets(st,x.assets,checkScope);}}
 checkScope();
 return u('POST',`/materials/${st.materialId}/process`,body,{idem:key+'-p'});
}
/** Frames and scanned pages go up one by one before the material is read; a retry carries on after the last one sent
 *  (the server keeps the same frame or page once). */
async function sendAssets(st:UploadState,assets:Read['assets'],checkScope:()=>void){
 for(const a of assets??[]){const id=a.kind+':'+(a.kind==='frame'?a.t:a.page);if(st.sent?.includes(id))continue;
  const q=new URLSearchParams({kind:a.kind,...(a.t!==undefined?{t:String(a.t)}:{}),...(a.page!==undefined?{page:String(a.page)}:{})});
  checkScope();await u('POST',`/materials/${st.materialId}/assets?${q}`,undefined,{raw:a.bytes});st.sent=[...(st.sent??[]),id];}
}
