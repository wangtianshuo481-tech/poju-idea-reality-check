import {z} from 'zod';

/** Local parser provenance is a reading aid, never proof that the server saw the PDF. */
export const PDF_LIMITATIONS=['text_only','images_not_read','tables_not_structured','original_file_not_stored'] as const;
export type PdfPageStatus='text'|'empty'|'failed';
export interface PdfPageMetadata {page:number;status:PdfPageStatus;characters:number;textHash?:string;}
export interface PdfSelectedSegment {id:string;page:number;start:number;end:number;outputStart:number;outputEnd:number;textHash:string;}
export interface MaterialProvenanceV1 {version:1;format:'pdf';fileHash:string;parser:{name:'pdfjs';version:string};pageCount:number;pages:PdfPageMetadata[];segments:PdfSelectedSegment[];knownLimitations:typeof PDF_LIMITATIONS[number][];}
const hash=z.string().regex(/^[a-f0-9]{64}$/),offset=z.number().int().nonnegative().max(120000),page=z.number().int().min(1).max(40);
export const materialProvenanceSchema=z.object({version:z.literal(1),format:z.literal('pdf'),fileHash:hash,parser:z.object({name:z.literal('pdfjs'),version:z.string().min(1).max(80)}).strict(),pageCount:page,pages:z.array(z.object({page,status:z.enum(['text','empty','failed']),characters:offset,textHash:hash.optional()}).strict()).min(1).max(40),segments:z.array(z.object({id:z.string().regex(/^[\w-]{1,100}$/),page,start:offset,end:offset,outputStart:offset,outputEnd:offset,textHash:hash}).strict()).min(1).max(80),knownLimitations:z.array(z.enum(PDF_LIMITATIONS)).length(4)}).strict();
export async function provenanceTextHash(text:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return [...new Uint8Array(bytes)].map(value=>value.toString(16).padStart(2,'0')).join('');}

/** Validates only preserved text and declared coordinates; original file bytes remain local. */
export async function validateMaterialProvenance(text:string,value:MaterialProvenanceV1):Promise<void>{
 const parsed=materialProvenanceSchema.safeParse(value);if(!parsed.success)throw Error('PDF页段记录格式不完整，请重新确认原文。');const p=parsed.data;
 if(!text.trim()||text.length>12000||p.pages.length!==p.pageCount||p.knownLimitations.join(',')!==PDF_LIMITATIONS.join(',')||new Set(p.segments.map(s=>s.id)).size!==p.segments.length)throw Error('PDF页段数量或文字范围无法核对。');
 for(let i=0;i<p.pages.length;i++){const item=p.pages[i];if(item.page!==i+1||item.status==='text'&&(item.characters===0||!item.textHash)||item.status!=='text'&&(item.characters!==0||item.textHash!==undefined))throw Error('PDF页码或文字提取状态不一致。');}
 if(p.pages.reduce((n,v)=>n+v.characters,0)>120000)throw Error('PDF提取范围超过本机文字上限。');
 let next=0,lastPage=0;const seen=new Map<number,number>();
 for(const segment of p.segments){
  const original=p.pages[segment.page-1];if(!original||original.status!=='text'||segment.page<lastPage||segment.start>=segment.end||segment.end>original.characters||segment.outputStart!==next||segment.outputEnd-segment.outputStart!==segment.end-segment.start||segment.outputEnd>text.length||(seen.get(segment.page)??-1)>segment.start)throw Error('PDF选段页码、顺序或字符范围不一致。');
  const preserved=text.slice(segment.outputStart,segment.outputEnd);if(preserved!==preserved.trim()||await provenanceTextHash(preserved)!==segment.textHash)throw Error('PDF选段与确认文字的内容校验不一致。');
  if(segment.start===0&&segment.end===original.characters&&segment.textHash!==original.textHash)throw Error('PDF整页文字校验不一致。');
  seen.set(segment.page,segment.end);lastPage=segment.page;next=segment.outputEnd;if(segment!==p.segments[p.segments.length-1]){if(text.slice(next,next+2)!=='\n\n')throw Error('PDF选段分隔与确认文字不一致。');next+=2;}
 }
 if(next!==text.length)throw Error('确认文字含未登记的PDF页段。');
}

export interface MaterialSourceSegment {id:string;sourceId:string;segmentId:string;page?:number;start:number;end:number;text:string;textHash:string;}
/** Caller must already enforce owner/self/version/current authorization. */
export async function materialSourceSegments(sourceId:string,text:string,provenance?:MaterialProvenanceV1):Promise<MaterialSourceSegment[]>{
 if(!text)return[];
 if(provenance)await validateMaterialProvenance(text,provenance);
 const references=provenance?.segments??[{id:'confirmed-text',page:undefined,start:0,end:text.length,outputStart:0,outputEnd:text.length,textHash:await provenanceTextHash(text)}];
 return Promise.all(references.map(async segment=>({id:'seg_'+(await provenanceTextHash(sourceId+'\0'+segment.id+'\0'+segment.textHash)).slice(0,32),sourceId,segmentId:segment.id,...(segment.page?{page:segment.page}:{}),start:segment.start,end:segment.end,text:text.slice(segment.outputStart,segment.outputEnd),textHash:segment.textHash})));
}
