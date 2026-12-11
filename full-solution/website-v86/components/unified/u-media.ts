// Pictures, video and audio as materials (2026-11-16; v3 spec/02 §3, M-T03): what the browser does before the upload is
// read. The original file is uploaded as it is; for a video the browser takes still frames at even intervals (at most 24,
// no side longer than 1024 px, JPEG) and reads its length; for a PDF it renders the pages that have no text layer (scanned
// pages, at most 40) as pictures. Frames and pages are uploaded next to the original and read on the server (OCR, what a
// frame shows, a transcript), each step reserving its largest cost first. Nothing here calls a model.
import {t} from '../poju/poju-i18n';

export const IMAGE_EXT=/\.(png|jpe?g|webp)$/i,VIDEO_EXT=/\.(mp4|mov|webm)$/i,AUDIO_EXT=/\.(m4a|mp3|wav)$/i;
export const isMedia=(name:string)=>IMAGE_EXT.test(name)||VIDEO_EXT.test(name)||AUDIO_EXT.test(name);
/** Files the teaching studio and the material library take, pictures, video and audio included. */
export const MEDIA_ACCEPT='.png,.jpg,.jpeg,.webp,.mp4,.mov,.webm,.m4a,.mp3,.wav';
export type MediaAsset={kind:'frame'|'page';t?:number;page?:number;bytes:Uint8Array};
export type Skipped={pages?:number[];frames?:number};
export type Extracted={text:string;pages?:{page:number;start:number}[];truncated?:boolean;assets?:MediaAsset[];duration?:number;subtitles?:string;skipped?:Skipped};
const MAX_ASSET=2*1024*1024;

async function jpeg(cv:HTMLCanvasElement):Promise<Uint8Array|null>{
 for(const q of [0.82,0.66,0.5]){const b=await new Promise<Blob|null>(ok=>cv.toBlob(ok,'image/jpeg',q));if(b&&b.size<=MAX_ASSET)return new Uint8Array(await b.arrayBuffer());}
 return null;
}
const wait=(el:HTMLMediaElement,ev:string,ms:number)=>new Promise<void>((ok,no)=>{const tm=setTimeout(()=>{el.removeEventListener(ev,on);no(new Error('timeout'));},ms);
 const on=()=>{clearTimeout(tm);el.removeEventListener(ev,on);ok();};el.addEventListener(ev,on);el.addEventListener('error',()=>{clearTimeout(tm);no(new Error('decode'));},{once:true});});

/** A media file's length in seconds as the browser reads it (null when it cannot be read). */
export async function mediaDuration(file:File):Promise<number|null>{
 const url=URL.createObjectURL(file);const el=document.createElement(VIDEO_EXT.test(file.name)?'video':'audio');el.preload='metadata';el.src=url;
 try{await wait(el,'loadedmetadata',15000);return Number.isFinite(el.duration)&&el.duration>0?el.duration:null;}catch{return null;}
 finally{URL.revokeObjectURL(url);el.removeAttribute('src');}
}
/** Still frames at even intervals: about one every 30 seconds, at least 3 and at most 24, at whole seconds. A video the
 *  browser cannot decode gives no frames (the server then says the frames are not known). */
export async function videoFrames(file:File,o:{max?:number;every?:number;maxSide?:number}={}):Promise<{duration:number|null;frames:{t:number;bytes:Uint8Array}[];missed:number}>{
 const max=o.max??24,every=o.every??30,maxSide=o.maxSide??1024;
 const url=URL.createObjectURL(file);const v=document.createElement('video');v.muted=true;v.preload='auto';v.playsInline=true;v.src=url;
 try{
  await wait(v,'loadeddata',20000);
  // a recording made in a browser (WebM) often does not state its length: seeking far past the end makes the browser
  // find it, then back to the start
  if(!Number.isFinite(v.duration)){try{v.currentTime=1e101;await wait(v,'durationchange',10000);}catch{/* still unknown */}try{v.currentTime=0;await wait(v,'seeked',5000);}catch{/* fine */}}
  const d=Number.isFinite(v.duration)&&v.duration>0?v.duration:null;if(!d||!v.videoWidth)return{duration:d,frames:[],missed:0};
  const n=Math.min(max,Math.max(3,Math.ceil(d/every)));
  const times=[...new Set([...Array(n)].map((_,i)=>Math.min(Math.floor(d),Math.floor((i+0.5)*d/n))))];
  const scale=Math.min(1,maxSide/Math.max(v.videoWidth,v.videoHeight));const cv=document.createElement('canvas');
  cv.width=Math.max(1,Math.round(v.videoWidth*scale));cv.height=Math.max(1,Math.round(v.videoHeight*scale));const g=cv.getContext('2d');if(!g)return{duration:d,frames:[],missed:times.length};
  const frames:{t:number;bytes:Uint8Array}[]=[];
  for(const at of times){try{v.currentTime=Math.min(at+0.05,d-0.05);await wait(v,'seeked',10000);g.drawImage(v,0,0,cv.width,cv.height);const bytes=await jpeg(cv);if(bytes)frames.push({t:at,bytes});}catch{/* a frame that cannot be taken is left out */}}
  return{duration:d,frames,missed:times.length-frames.length};
 }catch{return{duration:null,frames:[],missed:0};}
 finally{URL.revokeObjectURL(url);v.removeAttribute('src');v.load();}
}
/** PDF pages as pictures, for pages with no text layer (scanned). */
export async function renderPdfPages(bytes:Uint8Array,pages:number[],maxSide=1600):Promise<{rendered:{page:number;bytes:Uint8Array}[];skipped:number[]}>{
 const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');pdf.GlobalWorkerOptions.workerSrc='/readers/pdf.worker.min.mjs';
 const task=pdf.getDocument({data:bytes.slice(),cMapUrl:'/readers/cmaps/',cMapPacked:true,standardFontDataUrl:'/readers/standard_fonts/',useWasm:false});
 const out:{page:number;bytes:Uint8Array}[]=[];const skipped:number[]=pages.slice(40);
 try{const doc=await task.promise;
  for(const n of pages.slice(0,40)){let p:Awaited<ReturnType<typeof doc.getPage>>|null=null;try{p=await doc.getPage(n);const vp1=p.getViewport({scale:1});const vp=p.getViewport({scale:Math.min(2.5,maxSide/Math.max(vp1.width,vp1.height))});
   const cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);const g=cv.getContext('2d');if(!g){skipped.push(n);continue;}g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);
   // drawn off screen ('print' does not wait for the page to repaint, which a hidden tab never does); a page that takes
   // over 30 s is left out and named
   const task2=p.render({canvas:cv,canvasContext:g,viewport:vp,intent:'print'} as any);
   await Promise.race([task2.promise,new Promise((_,no)=>setTimeout(()=>{task2.cancel?.();no(new Error('timeout'));},30000))]);const b=await jpeg(cv);if(b)out.push({page:n,bytes:b});else skipped.push(n);}catch{skipped.push(n);}finally{p?.cleanup();}}
 }catch{return{rendered:out,skipped:[...new Set([...skipped,...pages.filter(n=>!out.some(o=>o.page===n))])].sort((a,b)=>a-b)};}
 finally{await task.destroy();}
 return{rendered:out,skipped:skipped.sort((a,b)=>a-b)};
}
/** Wraps a document reader so pictures, video, audio and scanned PDF pages go up as materials too. `subtitles` is the
 *  subtitle file the author picked to go with a video (optional). */
export function withMedia(read:(f:File)=>Promise<{text:string;pages?:{page:number;start:number}[];truncated?:boolean;emptyPages?:number[]}>,subtitles?:()=>File|null){
 return async(f:File):Promise<Extracted|null>=>{
  if(IMAGE_EXT.test(f.name))return{text:''};
  if(VIDEO_EXT.test(f.name)){const v=await videoFrames(f);const sub=subtitles?.();
   return{text:'',assets:v.frames.map(x=>({kind:'frame' as const,t:x.t,bytes:x.bytes})),...(v.duration?{duration:v.duration}:{}),...(sub?{subtitles:await sub.text()}:{}),...(v.missed?{skipped:{frames:v.missed}}:{})};}
  if(AUDIO_EXT.test(f.name)){const d=await mediaDuration(f);const sub=subtitles?.();return{text:'',...(d?{duration:d}:{}),...(sub?{subtitles:await sub.text()}:{})};}
  const x=await read(f);
  if(/\.pdf$/i.test(f.name)&&x.emptyPages?.length){const r=await renderPdfPages(new Uint8Array(await f.arrayBuffer()),x.emptyPages);
   if(!r.rendered.length&&!x.text.trim())throw Object.assign(new Error(t('没有从这个文件里读到文字。')),{code:'INVALID_FILE',next:'',status:400});
   return{text:x.text,pages:x.pages,truncated:x.truncated,assets:r.rendered.map(p=>({kind:'page' as const,page:p.page,bytes:p.bytes})),...(r.skipped.length?{skipped:{pages:r.skipped}}:{})};}
  if(!x.text.trim())throw Object.assign(new Error(t('没有从这个文件里读到文字。')),{code:'INVALID_FILE',next:'',status:400});
  return{text:x.text,pages:x.pages,truncated:x.truncated};
 };
}
