// Same-origin static font shards, OpenType shaping positions, Unicode bidi. Never sends document text off-device.
import 'regenerator-runtime/runtime.js';
import bidiFactory from 'bidi-js';
import manifestData from './export-font-manifest.json' with {type:'json'};
import {exportBlocks,wrapExportText,type ExportSnapshot} from './file-export';
import {deliveryBlocks} from './unified/workspace-delivery';
import {PRODUCT_NAME} from './product-brand';
import * as P from 'pdf-lib';
import kit from '@pdf-lib/fontkit';
type FontMeta={file:string;sha256:string;bytes:number;coverage:number[]};
const manifest=manifestData as {fonts:Record<string,FontMeta>;cjkPages:Record<string,string>},bidi=bidiFactory();
const coverage=new Map<string,Set<number>>();
const ignore=(cp:number)=>cp===0x200c||cp===0x200d||cp>=0x202a&&cp<=0x202e||cp>=0x2066&&cp<=0x2069||cp>=0xfe00&&cp<=0xfe0f;
const graphemes=(text:string)=>Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),s=>({text:s.segment,index:s.index}));
function covers(key:string,text:string){const meta=manifest.fonts[key];if(!meta)return false;if(!coverage.has(key))coverage.set(key,new Set(meta.coverage));return Array.from(text).every(ch=>ignore(ch.codePointAt(0)!)||coverage.get(key)!.has(ch.codePointAt(0)!));}
export function exportFontFor(text:string,previous?:string){
 if(previous&&covers(previous,text))return previous;
 for(const key of ['base','ar','dev','th','my','ko',manifest.cjkPages[String(text.codePointAt(0)!>>8)]])if(key&&covers(key,text))return key;
 throw Error('PDF 字体暂不支持这些字符：'+text+'。请选择 Word／纯文本，未省略任何文字。');
}
export async function renderMultilingualPdf(s:ExportSnapshot,workspace:boolean){
 const required=new Set<string>(['base']);let previous:string|undefined;
 for(const g of graphemes(s.title+'\n'+s.text)){if(/[\r\n\t]/.test(g.text)){previous=undefined;continue;}const key=exportFontFor(g.text,/^\s+$/.test(g.text)?previous:undefined);required.add(key);previous=key;}
 const pdf=await P.PDFDocument.create();pdf.registerFontkit(kit);pdf.setTitle(s.title);pdf.setAuthor(PRODUCT_NAME);pdf.setSubject(`第${s.revisionNumber}版；正文SHA-256 ${s.contentHash}`);
 const fonts=new Map<string,{pdf:P.PDFFont;shape:any}>();
 await Promise.all([...required].map(async key=>{const meta=manifest.fonts[key],controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);try{const response=await fetch(meta.file,{cache:'force-cache',credentials:'same-origin',signal:controller.signal});if(!response.ok)throw Error();const buffer=await response.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),n=>n.toString(16).padStart(2,'0')).join('');if(hash!==meta.sha256)throw Error();const bytes=new Uint8Array(buffer);fonts.set(key,{pdf:await pdf.embedFont(bytes,{subset:false}),shape:kit.create(bytes)});}catch{throw Error('导出字体未能加载，请重试 PDF，或选择 Word／纯文本。');}finally{clearTimeout(timer);}}));
 const layout=(text:string,size:number)=>{
  const levels=bidi.getEmbeddingLevels(text),indices=bidi.getReorderedIndices(text,levels),rank=new Map(indices.map((n,i)=>[n,i])),mirrors=bidi.getMirroredCharactersMap(text,levels.levels);
  const runs:{text:string;key:string;level:number;index:number;end:number}[]=[];let previous:string|undefined;
  for(const g of graphemes(text)){const key=exportFontFor(g.text,/^\s+$/.test(g.text)?previous:undefined),level=levels.levels[g.index]??0,part=Array.from(g.text).map((c,i)=>mirrors.get(g.index+i)??c).join(''),last=runs.at(-1);if(last&&last.key===key&&last.level===level){last.text+=part;last.end=g.index+g.text.length;}else runs.push({text:part,key,level,index:g.index,end:g.index+g.text.length});previous=key;}
  const shaped=runs.map(run=>{const font=fonts.get(run.key)!;const shape=font.shape.layout(run.text,undefined,undefined,undefined,run.level%2?'rtl':'ltr');return{...run,font,shape,width:shape.positions.reduce((n:number,p:any)=>n+p.xAdvance,0)*size/font.shape.unitsPerEm,rank:Math.min(...Array.from({length:run.end-run.index},(_,i)=>rank.get(run.index+i)??Infinity))};}).sort((a,b)=>a.rank-b.rank);
  return{runs:shaped,width:shaped.reduce((n,r)=>n+r.width,0),rtl:(levels.paragraphs[0]?.level??0)%2===1};
 };
 const resources=new WeakMap<P.PDFPage,Map<string,P.PDFName>>();let propertyNo=0;
 const drawAt=(page:P.PDFPage,text:string,x:number,y:number,size:number,available:number)=>{if(!text)return;const shaped=layout(text,size);let cursor=shaped.rtl?x+Math.max(0,available-shaped.width):x;
  // ActualText preserves the exact logical text for extraction across ligatures and visual bidi order.
  let resourceDict=page.node.Resources();if(!resourceDict){resourceDict=pdf.context.obj({});page.node.set(P.PDFName.of('Resources'),resourceDict);}let properties=resourceDict.lookupMaybe(P.PDFName.of('Properties'),P.PDFDict);if(!properties){properties=pdf.context.obj({});resourceDict.set(P.PDFName.of('Properties'),properties);}const propertyName=P.PDFName.of('LogicalText'+(++propertyNo));properties.set(propertyName,pdf.context.obj({ActualText:P.PDFHexString.fromText(text)}));
  page.pushOperators(P.PDFOperator.of(P.PDFOperatorNames.BeginMarkedContentSequence,[P.PDFName.of('Span'),propertyName]));
  for(const run of shaped.runs){let fontsOnPage=resources.get(page);if(!fontsOnPage){fontsOnPage=new Map();resources.set(page,fontsOnPage);}let resource=fontsOnPage.get(run.key);if(!resource){resource=page.node.newFontDictionary(run.font.pdf.name,run.font.pdf.ref);fontsOnPage.set(run.key,resource);}const scale=size/run.font.shape.unitsPerEm;let advance=0;
   page.pushOperators(P.beginText(),P.setFontAndSize(resource,size),P.setFillingRgbColor(0.08,0.09,0.12));
   run.shape.glyphs.forEach((glyph:any,i:number)=>{const pos=run.shape.positions[i];if(glyph.id)page.pushOperators(P.setTextMatrix(1,0,0,1,cursor+(advance+pos.xOffset)*scale,y+pos.yOffset*scale),P.showText(P.PDFHexString.of(glyph.id.toString(16).padStart(4,'0'))));advance+=pos.xAdvance;});page.pushOperators(P.endText());cursor+=run.width;
  }page.pushOperators(P.PDFOperator.of(P.PDFOperatorNames.EndMarkedContent));
 };
 const W=595.28,H=841.89,M=54;let page=pdf.addPage([W,H]),y=H-M;
 const wrap=(text:string,width:number,size:number)=>wrapExportText(text,width,t=>layout(t,size).width);
 const draw=(text:string,size:number,gap:number)=>{for(const line of wrap(text,W-2*M,size)){if(y-size*1.9<M){page=pdf.addPage([W,H]);y=H-M;}y-=size*1.9;drawAt(page,line,M,y,size,W-2*M);}y-=gap;};
 draw(s.title,21,14);
 const drawBlock=(b:ReturnType<typeof exportBlocks>[number])=>{if(b.kind==='heading'&&y<M+100){page=pdf.addPage([W,H]);y=H-M;}if(b.kind==='blank'){if(y>M)y-=8;return;}const text=b.kind==='bullet'?'• '+b.text:b.kind==='number'?`${b.number}. ${b.text}`:b.text;draw(text,b.kind==='heading'?Math.max(13,18-b.level):11.5,b.kind==='heading'?8:4);};
 if(!workspace)for(const b of exportBlocks(s.text))drawBlock(b);
 else for(const block of deliveryBlocks(s.text)){
  if(block.kind==='text'){drawBlock(block.literal?{kind:'body',text:block.text,level:0}:exportBlocks(block.text)[0]);continue;}
  const size=9,lineHeight=18,pad=5,col=(W-2*M)/block.headers.length,wrapped=(row:string[])=>row.map(cell=>wrap(cell,col-pad*2,size));
  const header=wrapped(block.headers),headerLines=Math.max(...header.map(x=>x.length)),headerHeight=headerLines*lineHeight+pad*2;if(headerHeight>H-2*M-80)throw Error('文件生成失败，正文和版本仍保留。');
  const cellRow=(row:string[][],start:number,count:number,bold=false)=>{const height=count*lineHeight+pad*2;for(let i=0;i<row.length;i++){page.drawRectangle({x:M+i*col,y:y-height,width:col,height,borderWidth:0.5,borderColor:P.rgb(.65,.68,.72),...(bold?{color:P.rgb(.94,.95,.97)}:{})});for(let n=0;n<count;n++){const text=row[i][start+n];if(text)drawAt(page,text,M+i*col+pad,y-pad-size-n*lineHeight,size,col-2*pad);}}y-=height;};
  if(y-M<headerHeight+40){page=pdf.addPage([W,H]);y=H-M;}cellRow(header,0,headerLines,true);
  for(const raw of block.rows){const row=wrapped(raw),height=Math.max(...row.map(x=>x.length));let offset=0;while(offset<height){let fits=Math.floor((y-M-pad*2)/lineHeight);if(fits<1){page=pdf.addPage([W,H]);y=H-M;cellRow(header,0,headerLines,true);fits=Math.floor((y-M-pad*2)/lineHeight);}const count=Math.min(fits,height-offset);cellRow(row,offset,count);offset+=count;}}y-=12;
 }
 return pdf.save();
}
