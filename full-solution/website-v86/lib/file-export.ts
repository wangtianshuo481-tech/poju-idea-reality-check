/** Local file rendering. Never sends manuscript text to a document provider or model. */
import {deliveryBlocks} from './unified/workspace-delivery';
import {PRODUCT_NAME} from './product-brand';
export type ExportFormat = 'txt' | 'docx' | 'pdf' | 'pptx';
export type ExportSnapshot = {title:string;text:string;revisionId:string;revisionNumber:number;contentHash:string};
export const EXPORT_MIME:Record<ExportFormat,string>={txt:'text/plain;charset=utf-8',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pdf:'application/pdf',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
export const EXPORT_FONT='/fonts/NotoSansSC-Regular.ttf';
export type ExportBlock={kind:'heading'|'body'|'bullet'|'number'|'blank';text:string;level:number;number?:number};
export function exportBlocks(text:string):ExportBlock[]{
 let code=false;
 return text.replace(/\r\n?/g,'\n').split('\n').map(line=>{
  if(/^\s*```/.test(line)){code=!code;return{kind:'body',text:line,level:0};}
  if(!line.trim())return{kind:'blank',text:'',level:0};
  if(!code){const h=line.match(/^(#{1,6})\s+(.+)$/);if(h)return{kind:'heading',text:h[2],level:h[1].length};
   const b=line.match(/^\s*[-*+]\s+(.+)$/);if(b)return{kind:'bullet',text:b[1],level:0};
   const n=line.match(/^\s*(\d{1,4})[.)]\s+(.+)$/);if(n)return{kind:'number',text:n[2],number:Number(n[1]),level:0};}
  return{kind:'body',text:line,level:0};
 });
}
export function validateExport(s:ExportSnapshot,workspace=false){
 if(!s||typeof s.title!=='string'||!s.title.trim()||s.title.length>(workspace?160:120)||typeof s.text!=='string'||!s.text.trim()||s.text.length>12000||!/^[\w-]{1,100}$/.test(s.revisionId)||!Number.isSafeInteger(s.revisionNumber)||s.revisionNumber<(workspace?0:1)||s.revisionNumber>(workspace?Number.MAX_SAFE_INTEGER:64)||!/^[a-f0-9]{64}$/.test(s.contentHash))throw Error('所选已保存版本不完整，请重新打开成果。');
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(s.title+s.text)||/[\uD800-\uDFFF]/u.test((s.title+s.text).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g,'')))throw Error('文字包含无法写入文件的控制字符，请编辑后保存新版本，或复制原文。');
}
export function exportFilename(s:ExportSnapshot,f:ExportFormat){
 const name=s.title.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'_').replace(/[.\s]+$/g,'').trim();
 return `${Array.from(name||'成果').slice(0,48).join('')}-第${s.revisionNumber}版-${s.contentHash.slice(0,8)}.${f}`;
}
/** Conservative line splitting shared by PDF and editable slide text boxes. */
export function wrapExportText(text:string,max:number,width:(s:string)=>number):string[]{
 const out:string[]=[];let line='';
 for(const ch of Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text.replace(/\t/g,'    ')),s=>s.segment)){
  if(line&&width(line+ch)>max){
   const space=line.lastIndexOf(' ');
   if(/[A-Za-z0-9]/.test(ch)&&space>=0&&width(line.slice(0,space))>max*0.5){out.push(line.slice(0,space+1));line=line.slice(space+1)+ch;}
   else if(/[，。！？；：、）》】」』,.!?;:%]/.test(ch)&&Array.from(line).length>1){const chars=Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(line),s=>s.segment);out.push(chars.slice(0,-1).join(''));line=chars.at(-1)!+ch;}
   else{out.push(line);line=ch;}
  }else line+=ch;
 }
 out.push(line);return out;
}
const display=(b:ExportBlock)=>b.kind==='bullet'?'• '+b.text:b.kind==='number'?`${b.number}. ${b.text}`:b.text;
export function slidePages(s:ExportSnapshot){
 const pages:{heading:string;lines:string[]}[]=[];let heading=s.title,lines:string[]=[];
 const flush=()=>{pages.push({heading,lines});lines=[];};
 const width=(t:string)=>Array.from(t).length;
 for(const b of exportBlocks(s.text)){
  if(b.kind==='heading'&&Array.from(b.text).length<=70){flush();heading=b.text;continue;}
  for(const line of wrapExportText(display(b),45,width)){if(lines.length===12)flush();lines.push(line);}
 }
 flush();return pages;
}
export async function renderExport(s:ExportSnapshot,format:ExportFormat,fetchFont?:()=>Promise<ArrayBuffer>,workspace=false):Promise<Uint8Array>{
 validateExport(s,workspace);
 const actual=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s.text)))].map(v=>v.toString(16).padStart(2,'0')).join('');
 if(actual!==s.contentHash)throw Error('正文指纹与所选版本不一致，未生成文件。');
 if(format==='txt')return new TextEncoder().encode(s.text);
 if(format==='docx'){
  const {Document,Packer,Paragraph,TextRun,HeadingLevel,AlignmentType,LevelFormat,Table,TableRow,TableCell,WidthType}=await import('docx');
  const runs=(text:string)=>{const parts:{text:string;face:string;rtl:boolean}[]=[];for(const ch of Array.from(text)){const cp=ch.codePointAt(0)!,face=/[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/u.test(ch)?'Noto Sans Arabic':/[\u0900-\u097f]/u.test(ch)?'Noto Sans Devanagari':/[\u0e00-\u0e7f]/u.test(ch)?'Noto Sans Thai':/[\u1000-\u109f\uaa60-\uaa7f]/u.test(ch)?'Noto Sans Myanmar':/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u.test(ch)?'Noto Sans CJK KR':cp>=0x2e80?'Noto Sans SC':'Noto Sans',rtl=face==='Noto Sans Arabic',last=parts.at(-1);if(last&&last.face===face)last.text+=ch;else parts.push({text:ch,face,rtl});}return parts.map(p=>new TextRun({text:p.text,font:{ascii:p.face,hAnsi:p.face,eastAsia:p.face,cs:p.face},rightToLeft:p.rtl}));};
  const rtl=(text:string)=>/^[^A-Za-z\u2e80-\u9fff]*[\u0600-\u06ff]/u.test(text);
  const numbers: any[]=[];const blocks=exportBlocks(s.text);
  const paragraph=(b:ExportBlock,i:number)=>{
   const opts:any={children:runs(b.text),bidirectional:rtl(b.text),spacing:{after:b.kind==='blank'?0:100,line:300}};
   if(b.kind==='heading')opts.heading=([HeadingLevel.HEADING_1,HeadingLevel.HEADING_2,HeadingLevel.HEADING_3][Math.min(2,b.level-1)]);
   if(b.kind==='bullet')opts.bullet={level:0};
   if(b.kind==='number'){const ref='item-'+i;numbers.push({reference:ref,levels:[{level:0,format:LevelFormat.DECIMAL,text:'%1.',start:b.number,alignment:AlignmentType.LEFT,style:{paragraph:{indent:{left:420,hanging:260}}}}]});opts.numbering={reference:ref,level:0};}
   return new Paragraph(opts);
  };
  const content=workspace?deliveryBlocks(s.text).map((block,i)=>block.kind==='text'?paragraph(block.literal?{kind:'body',text:block.text,level:0}:exportBlocks(block.text)[0],i):new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:[block.headers,...block.rows].map((row,n)=>new TableRow({tableHeader:n===0,children:row.map(value=>new TableCell({children:[new Paragraph({children:runs(value),bidirectional:rtl(value)})]}))}))})):blocks.map(paragraph);
  const children=[new Paragraph({children:runs(s.title),bidirectional:rtl(s.title),heading:HeadingLevel.TITLE,spacing:{before:0,after:240,line:276}}),...content];
  const headingStyle=(size:number)=>({run:{color:'000000',size,bold:true,font:'Noto Sans SC'},paragraph:{spacing:{before:200,after:100,line:276},keepNext:true}});
  const doc=new Document({title:s.title,creator:PRODUCT_NAME,description:`第${s.revisionNumber}版；正文SHA-256 ${s.contentHash}`,styles:{default:{title:headingStyle(40),heading1:headingStyle(33),heading2:headingStyle(28),heading3:headingStyle(25),document:{run:{font:{ascii:'Noto Sans SC',eastAsia:'Noto Sans SC',hAnsi:'Noto Sans SC'},size:23,color:'000000'},paragraph:{spacing:{line:300,after:100}}}}},numbering:{config:numbers},sections:[{properties:{page:{size:{width:11906,height:16838},margin:{top:1134,bottom:1134,left:1134,right:1134}}},children}]});
  return new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer());
 }
 if(format==='pdf'){
  if(!fetchFont)return (await import('./pdf-export')).renderMultilingualPdf(s,workspace);
  const [{PDFDocument,rgb},kit]=await Promise.all([import('pdf-lib'),import('@pdf-lib/fontkit')]);
  const bytes=await fetchFont();if(bytes.byteLength<1000||bytes.byteLength>20000000)throw Error('中文字体文件不完整，请重试或选择 Word／纯文本。');
  const pdf=await PDFDocument.create();pdf.registerFontkit(kit.default);let font;
  try{font=await pdf.embedFont(bytes,{subset:false});}catch{throw Error('中文字体无法使用，请重试或选择 Word／纯文本。');}
  const supported=new Set(font.getCharacterSet());const unsupported=[...new Set(Array.from(s.title+s.text).filter(ch=>!/[\n\r\t]/.test(ch)&&!supported.has(ch.codePointAt(0)!)))];
  if(unsupported.length)throw Error(`PDF 字体暂不支持这些字符：${unsupported.slice(0,6).join(' ')}。请选择 Word／纯文本，或修改后再导出；未省略任何文字。`);
  pdf.setTitle(s.title);pdf.setAuthor(PRODUCT_NAME);pdf.setSubject(`第${s.revisionNumber}版；正文SHA-256 ${s.contentHash}`);
  const W=595.28,H=841.89,M=54;let page=pdf.addPage([W,H]),y=H-M;
  const draw=(text:string,size:number,gap:number)=>{
   const lines=wrapExportText(text,W-2*M,t=>font.widthOfTextAtSize(t,size));
   for(const line of lines){if(y-size*1.65<M){page=pdf.addPage([W,H]);y=H-M;}y-=size*1.6;if(line)page.drawText(line,{x:M,y,size,font,color:rgb(0.08,0.09,0.12)});}
   y-=gap;
  };
  draw(s.title,21,14);
  const drawBlock=(b:ExportBlock)=>{if(b.kind==='heading'&&y<M+100&&y!==H-M){page=pdf.addPage([W,H]);y=H-M;}if(b.kind==='blank'){if(y>M)y-=8;return;}draw(display(b),b.kind==='heading'?Math.max(13,18-b.level):11.5,b.kind==='heading'?8:4);};
  if(!workspace)for(const b of exportBlocks(s.text))drawBlock(b);
  else for(const block of deliveryBlocks(s.text)){
   if(block.kind==='text'){drawBlock(block.literal?{kind:'body',text:block.text,level:0}:exportBlocks(block.text)[0]);continue;}
   const size=9,lineHeight=14,pad=5,col=(W-2*M)/block.headers.length;
   const wrapped=(row:string[])=>row.map(cell=>wrapExportText(cell,col-pad*2,t=>font.widthOfTextAtSize(t,size)));
   const header=wrapped(block.headers),headerLines=Math.max(...header.map(x=>x.length)),headerHeight=headerLines*lineHeight+pad*2;
   if(headerHeight>H-2*M-80)throw Error('文件生成失败，正文和版本仍保留。');
   const cellRow=(row:string[][],start:number,count:number,bold=false)=>{const height=count*lineHeight+pad*2;for(let i=0;i<row.length;i++){page.drawRectangle({x:M+i*col,y:y-height,width:col,height,borderWidth:0.5,borderColor:rgb(0.65,0.68,0.72),...(bold?{color:rgb(0.94,0.95,0.97)}:{})});for(let n=0;n<count;n++){const text=row[i][start+n];if(text)page.drawText(text,{x:M+i*col+pad,y:y-pad-size-n*lineHeight,size,font,color:rgb(0.08,0.09,0.12)});}}y-=height;};
   if(y-M<headerHeight+40){page=pdf.addPage([W,H]);y=H-M;}cellRow(header,0,headerLines,true);
   for(const raw of block.rows){const row=wrapped(raw),height=Math.max(...row.map(x=>x.length));let offset=0;while(offset<height){let fits=Math.floor((y-M-pad*2)/lineHeight);if(fits<1){page=pdf.addPage([W,H]);y=H-M;cellRow(header,0,headerLines,true);fits=Math.floor((y-M-pad*2)/lineHeight);}const count=Math.min(fits,height-offset);cellRow(row,offset,count);offset+=count;}}
   y-=12;
  }
  return pdf.save();
 }
 if(format==='pptx'){
  const {default:PptxGenJS}=await import('pptxgenjs');const pptx=new PptxGenJS();pptx.layout='LAYOUT_WIDE';pptx.author=PRODUCT_NAME;pptx.subject=`第${s.revisionNumber}版；正文SHA-256 ${s.contentHash}`;pptx.title=s.title;pptx.theme={headFontFace:'Noto Sans SC',bodyFontFace:'Noto Sans SC'};
  slidePages(s).forEach((p,index)=>{const slide=pptx.addSlide();slide.background={color:'FFFFFF'};
   const headings=wrapExportText(p.heading,33,t=>Array.from(t).length);
   slide.addText(headings.join('\n'),{x:0.65,y:0.38,w:12,h:1.35,fontFace:'Noto Sans SC',fontSize:p.heading.length>70?18:24,bold:true,color:'17232D',margin:0,valign:'top'});
   p.lines.forEach((line,i)=>slide.addText(line,{x:0.68,y:1.8+i*0.375,w:11.9,h:0.39,fontFace:'Noto Sans SC',fontSize:18,color:'22313A',margin:0,valign:'middle',paraSpaceAfter:0}));
   slide.addText(`${index+1} · 第${s.revisionNumber}版`,{x:10.2,y:7.04,w:2.4,h:0.22,fontSize:10,color:'68767D',align:'right',margin:0});
  });
  return new Uint8Array(await pptx.write({outputType:'arraybuffer'}) as ArrayBuffer);
 }
 throw Error('不支持这种导出格式。');
}
