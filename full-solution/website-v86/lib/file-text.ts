// Local-only, lazily loaded readers. No upload, remote fonts or CDN worker.
import {PDF_LIMITATIONS,provenanceTextHash,validateMaterialProvenance} from './material-provenance';
import type {MaterialProvenanceV1,PdfPageMetadata} from './material-provenance';
export interface ExtractedPdfPage extends PdfPageMetadata {text:string;}
export interface ExtractedPdfDocument {fileHash:string;parserVersion:string;pageCount:number;pages:ExtractedPdfPage[];}
export interface PdfPageSelection {page:number;start:number;end:number;}
export interface ExtractedFileDocument {format:'text'|'docx'|'pdf';text:string;pdf?:ExtractedPdfDocument;}
export interface PdfReaderOptions {workerSrc?:string;cMapUrl?:string;standardFontDataUrl?:string;/** 2026-11-12: larger limits for a PDF imported by link (defaults 2 MiB and 40 pages). */maxBytes?:number;maxPages?:number;maxText?:number;}
const MAX_FILE=2*1024*1024,MAX_TEXT=120000;

/** Parsing bytes remains on the device. Text order is PDF stream order, not a layout claim. */
export async function extractPdfDocument(bytes:Uint8Array,options:PdfReaderOptions={}):Promise<ExtractedPdfDocument>{
 const maxBytes=options.maxBytes??MAX_FILE,maxPages=options.maxPages??40,maxText=options.maxText??MAX_TEXT;
 if(bytes.byteLength>maxBytes)throw Error(maxBytes===MAX_FILE?'文件超过2MiB，请复制需要的正文片段。':'PDF 太大，浏览器读不了。');
 const digest=await crypto.subtle.digest('SHA-256',bytes as Uint8Array<ArrayBuffer>),fileHash=[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('');
 const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');pdf.GlobalWorkerOptions.workerSrc=options.workerSrc??'/readers/pdf.worker.min.mjs';
 const task=pdf.getDocument({data:bytes.slice(),cMapUrl:options.cMapUrl??'/readers/cmaps/',cMapPacked:true,standardFontDataUrl:options.standardFontDataUrl??'/readers/standard_fonts/',useWasm:false});
 try{
  const doc=await task.promise;if(doc.numPages>maxPages)throw Error(maxPages===40?'本次最多读取40页。请先选取相关页面或复制正文。':'PDF 页数超过 {n} 页，浏览器只读前面会不完整，没有读取。'.replace('{n}',String(maxPages)));
  const pages:ExtractedPdfPage[]=[];let characters=0;
  for(let i=1;i<=doc.numPages;i++){
   let page:Awaited<ReturnType<typeof doc.getPage>>|undefined;
   try{page=await doc.getPage(i);const content=await page.getTextContent(),text=content.items.filter((item):item is import('pdfjs-dist/types/src/display/api').TextItem=>'str' in item).map(item=>item.str+(item.hasEOL?'\n':' ')).join('').replace(/\r\n?/g,'\n').trim();characters+=text.length;if(characters>maxText)throw Error(maxText===MAX_TEXT?'PDF提取文字超过120000字符，请先选取相关页面。':'PDF 文字超过 {n} 字，没有读取。'.replace('{n}',String(maxText)));pages.push({page:i,status:text?'text':'empty',characters:text.length,...(text?{textHash:await provenanceTextHash(text)}:{}),text});}
   catch(error){if(error instanceof Error&&/120000|PDF 文字超过/.test(error.message))throw error;pages.push({page:i,status:'failed',characters:0,text:''});}
   finally{page?.cleanup();}
  }
  return{fileHash,parserVersion:pdf.version,pageCount:doc.numPages,pages};
 }catch(error){if(error instanceof Error&&(/最多读取40页|120000|PDF 页数超过|PDF 文字超过/.test(error.message)))throw error;throw Error((error as {name?:string})?.name==='PasswordException'?'此PDF需要密码，当前无法读取。请在自己的设备上解密后重试。':'未能读取PDF。文件可能损坏或不受支持；原文件没有上传。');}
 finally{await task.destroy();}
}

/** Select only explicit page ranges; the saved text and offset mapping are built together. */
export async function selectPdfSegments(pdf:ExtractedPdfDocument,selections:PdfPageSelection[],maxCharacters=4000):Promise<{text:string;provenance:MaterialProvenanceV1}>{
 if(!selections.length||selections.length>80)throw Error('请先选择要保存的PDF页段。');
 const segments:MaterialProvenanceV1['segments']=[],parts:string[]=[];let at=0;let lastPage=0,lastEnd=-1;
 for(const selected of [...selections].sort((a,b)=>a.page-b.page||a.start-b.start)){
  const page=pdf.pages[selected.page-1];if(!page||page.page!==selected.page||page.status!=='text'||!Number.isInteger(selected.start)||!Number.isInteger(selected.end)||selected.start<0||selected.end>page.text.length||selected.start>=selected.end||selected.page===lastPage&&selected.start<lastEnd)throw Error('所选页段范围无法核对，请重新选择。');
  let start=selected.start,end=selected.end;const original=page.text.slice(start,end),leading=original.length-original.trimStart().length,trailing=original.length-original.trimEnd().length;start+=leading;end-=trailing;if(start>=end)throw Error('所选页段没有可保存的文字。');const text=page.text.slice(start,end);
  if(parts.length)at+=2;segments.push({id:`pdf-p${page.page}-${start}-${end}`,page:page.page,start,end,outputStart:at,outputEnd:at+text.length,textHash:await provenanceTextHash(text)});parts.push(text);at+=text.length;lastPage=selected.page;lastEnd=end;
 }
 const text=parts.join('\n\n');if(text.length>maxCharacters)throw Error(`所选PDF文字超过${maxCharacters}字符，请缩小页段后再确认。`);
 const provenance:MaterialProvenanceV1={version:1,format:'pdf',fileHash:pdf.fileHash,parser:{name:'pdfjs',version:pdf.parserVersion},pageCount:pdf.pageCount,pages:pdf.pages.map(({text:_,...metadata})=>metadata),segments,knownLimitations:[...PDF_LIMITATIONS]};await validateMaterialProvenance(text,provenance);return{text,provenance};
}

export async function extractFileDocument(file:File):Promise<ExtractedFileDocument>{
 if(file.size>MAX_FILE)throw Error('文件超过2MiB，请复制需要的正文片段。');
 const ext=file.name.split('.').pop()?.toLowerCase();let text='',format:'text'|'docx'='text';
 if(['txt','md','csv','json'].includes(ext??''))text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
 else if(ext==='docx'){
  format='docx';const {unzipSync,strFromU8}=await import('fflate');const zip=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:e=>e.name==='word/document.xml'&&e.originalSize<=1024*1024});if(!zip['word/document.xml'])throw Error('未能读取Word正文。请换TXT/Markdown，或粘贴文字。');const xml=new DOMParser().parseFromString(strFromU8(zip['word/document.xml']),'application/xml');if(xml.querySelector('parsererror'))throw Error('Word正文格式无法解析。');const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';text=Array.from(xml.getElementsByTagNameNS(ns,'p')).map(p=>Array.from(p.getElementsByTagNameNS(ns,'t')).map(t=>t.textContent??'').join('')).join('\n');
 }else if(ext==='pdf'){const pdf=await extractPdfDocument(new Uint8Array(await file.arrayBuffer()));return{format:'pdf',pdf,text:pdf.pages.map(page=>page.text).join('\n\n')};}
 else throw Error('目前支持TXT、Markdown、CSV、JSON、PDF文字和DOCX正文，不支持图片OCR。');
 text=text.trim();if(!text)throw Error('未能提取可读文字。扫描图片不支持OCR，请换文本文件或粘贴文字。');if(text.length>MAX_TEXT)throw Error('文字过长，请先选取相关片段。');return{format,text};
}

/** Compatibility API for text-only callers; PDF-aware confirmation uses extractFileDocument. */
export async function extractFileText(file:File):Promise<string>{const result=await extractFileDocument(file);if(!result.text.trim())throw Error('未能提取可读文字。扫描图片不支持OCR，请换文本文件或粘贴文字。');return result.text;}
