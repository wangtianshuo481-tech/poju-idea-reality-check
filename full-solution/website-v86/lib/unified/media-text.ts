// Images, scanned pages and video as located text (2026-11-16; v3 spec/02 §3「怎样读取并重用素材」, M-T03). Every piece
// of text read from a picture, a page image, a video frame, speech or the author's own addition carries a marker of where
// it is, written into the material's text itself, so a quote copied from the text always knows its place:
//   [图 第3行] …                   a line read from an image (OCR)
//   [第 2 页 · 识别文字] …         text read from a scanned PDF page
//   [01:05] …                      what is said (subtitles or a transcript), from that moment
//   [画面 01:30] …                 what a video frame shows at that moment (only what is visible: a click is never
//                                  inferred from what is said)
//   [作者补充 01:30] … / [作者补充] …  text the author added where a part could not be read
// Words read with low confidence are not marked inside the text (a quote stays word for word); they are listed with the
// marker of their line, for the author to check. Pure: no I/O.

export type OcrLine={text:string;uncertain?:string[]};
export type Cue={t0:number;t1:number;text:string};
/** `failed`: the frame was not read at all (the call was not made or its result is unknown), as opposed to read and
 *  found unclear. */
export type FrameRead={t:number;readable:boolean;shows:string;text:string;uncertain?:string[];failed?:boolean};
export type Uncertain={at:string;words:string[]};
/** What is known of an image, scanned PDF, video or audio material (kept on the material as `mediaInfo`). */
export type MediaInfo={kind:'image'|'video'|'audio'|'scan';duration:number|null;speech:'subtitles'|'transcript'|'none'|null;cues:number;lines:number;
 frames:{t:number;readable:boolean}[];pages:number[];uncertain:Uncertain[];gaps:string[];
 assets:{key:string;kind:'frame'|'page';t?:number;page?:number;mime:string;size:number}[];checkedAt:string|null;supplements:number};
export type Anchor={type:'line'|'page'|'cue'|'frame'|'author'|'text';label:string;t?:number;page?:number;line?:number};

export const clock=(s:number)=>{const x=Math.max(0,Math.floor(s));const h=Math.floor(x/3600),m=Math.floor(x%3600/60),sec=x%60;const two=(v:number)=>String(v).padStart(2,'0');return h?`${h}:${two(m)}:${two(sec)}`:`${two(m)}:${two(sec)}`;};
const clean=(s:string)=>s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[ \t]+/g,' ').trim();

/** An image's lines as text. Blank lines are dropped; uncertain words are kept with the line they are on. */
export function imageText(lines:OcrLine[]):{text:string;uncertain:Uncertain[];lines:number}{
 const kept=lines.map(l=>({text:clean(l.text),uncertain:(l.uncertain??[]).map(clean).filter(Boolean)})).filter(l=>l.text);
 const uncertain:Uncertain[]=[];
 const text=kept.map((l,i)=>{const at=`图 第${i+1}行`;const words=l.uncertain.filter(w=>l.text.includes(w));if(words.length)uncertain.push({at,words});return`[${at}] ${l.text}`;}).join('\n');
 return{text,uncertain,lines:kept.length};
}
/** A scanned page's lines, to go where the page is in the document. */
export function pageText(page:number,lines:OcrLine[]):{text:string;uncertain:Uncertain[]}{
 const kept=lines.map(l=>({text:clean(l.text),uncertain:(l.uncertain??[]).map(clean).filter(Boolean)})).filter(l=>l.text);
 const at=`第 ${page} 页 · 识别文字`;const words=[...new Set(kept.flatMap(l=>l.uncertain.filter(w=>l.text.includes(w))))];
 return{text:kept.length?`[${at}] `+kept.map(l=>l.text).join('\n'):'',uncertain:words.length?[{at,words}]:[]};
}
/** What is said and what is shown, in time order; speech grouped into paragraphs of about a minute (as subtitles are). */
export function videoText(o:{cues:Cue[];frames:FrameRead[];paragraphSeconds?:number}):{text:string;uncertain:Uncertain[]}{
 const ps=o.paragraphSeconds??60;const paras:{t:number;lines:string[]}[]=[];
 for(const c of [...o.cues].sort((a,b)=>a.t0-b.t0)){const s=clean(c.text);if(!s)continue;const cur=paras[paras.length-1];
  if(!cur||c.t0-cur.t>=ps)paras.push({t:c.t0,lines:[s]});else if(cur.lines[cur.lines.length-1]!==s)cur.lines.push(s);}
 const items:{t:number;text:string}[]=paras.map(p=>({t:p.t,text:`[${clock(p.t)}] `+p.lines.join(' ')}));
 const uncertain:Uncertain[]=[];
 for(const f of o.frames){if(!f.readable)continue;const at=`画面 ${clock(f.t)}`;
  // one line per line of what is on screen (no blank lines inside a frame's entry); no doubled stop before the next part
  const shows=clean(f.shows).replace(/[。．.;；]+$/,''),txt=f.text.split(/\r?\n/).map(clean).filter(Boolean).join('\n');if(!shows&&!txt)continue;
  const body=[shows?`屏幕上：${shows}`:'',txt?`画面文字：${txt}`:''].filter(Boolean).join('；');items.push({t:f.t,text:`[${at}] ${body}`});
  const words=(f.uncertain??[]).map(clean).filter(w=>w&&txt.includes(w));if(words.length)uncertain.push({at,words});}
 items.sort((a,b)=>a.t-b.t);
 return{text:items.map(x=>x.text).join('\n\n'),uncertain};
}
/** The author's own addition for a part that could not be read: at a moment, on a page, or for the whole material. */
export function supplementText(at:{t?:number;page?:number},text:string){
 const where=at.t!==undefined?` ${clock(at.t)}`:at.page!==undefined?` 第 ${at.page} 页`:'';return`[作者补充${where}] ${clean(text)}`;
}

const MARK=/\[(图 第(\d+)行|第 (\d+) 页 · 识别文字|画面 ((?:\d+:)?\d{2}:\d{2})|作者补充(?: ((?:\d+:)?\d{2}:\d{2})| 第 (\d+) 页)?|((?:\d+:)?\d{2}:\d{2}))\]/g;
const secs=(s:string)=>s.split(':').map(Number).reduce((a,b)=>a*60+b,0);
/** Where an offset of a material's text is (2026-11-16, after review). `page` is the page the offset is on, from the
 *  material's own page map, with the offset where that page starts: a marker counts only when it is on the same page
 *  (a scanned page's marker never labels the text pages after it). `markers` is false for a material that is not a
 *  picture, scan, video or recording, whose text may happen to contain something that looks like a marker. Otherwise
 *  the page, or a paragraph number. */
export function anchorAt(text:string,offset:number,page?:{page:number;start:number}|number|null,markers=true):Anchor{
 const pg=typeof page==='number'?{page,start:0}:page??null;
 let last:RegExpExecArray|null=null;
 if(markers){MARK.lastIndex=0;for(let m=MARK.exec(text);m&&m.index<=offset;m=MARK.exec(text))last=m;}
 if(last&&(!pg||last.index>=pg.start)){
  if(last[2])return{type:'line',label:`图片第 ${last[2]} 行`,line:Number(last[2])};
  if(last[3])return{type:'page',label:`第 ${last[3]} 页（识别文字）`,page:Number(last[3])};
  if(last[4])return{type:'frame',label:`画面 ${last[4]}`,t:secs(last[4])};
  if(last[1].startsWith('作者补充'))return last[5]?{type:'author',label:`作者补充 · ${last[5]}`,t:secs(last[5])}:last[6]?{type:'author',label:`作者补充 · 第 ${last[6]} 页`,page:Number(last[6])}:{type:'author',label:'作者补充'};
  if(last[7])return{type:'cue',label:last[7],t:secs(last[7])};
 }
 if(pg)return{type:'page',label:`第 ${pg.page} 页`,page:pg.page};
 const para=text.slice(0,offset).split(/\n\s*\n/).length;
 return{type:'text',label:`第 ${para} 段`};
}
/** The page an offset is on, from a page map (page starts in the material's text). */
export function pageOf(pages:readonly {page:number;start:number}[],offset:number){
 let hit:{page:number;start:number}|null=null;for(const p of [...pages].sort((a,b)=>a.start-b.start||a.page-b.page))if(p.start<=offset)hit=p;return hit;
}
/** Where a quote is in a text: its start and end in the text as stored, comparing without regard to spacing and
 *  full-width forms (as sources are checked). Each character is normalised on its own and mapped back, so a ligature or
 *  an ellipsis before the quote does not shift the place. */
export function quoteSpan(text:string,quote:string):{start:number;end:number}|null{
 const q=quote.normalize('NFKC').replace(/\s+/g,' ').trim();if(!q)return null;
 const find=(n:string)=>{const d=n.indexOf(q);if(d>=0)return{at:d,len:q.length};
  const parts=q.split(' ').map(p=>p.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));const m=new RegExp(parts.join('\\s+')).exec(n);return m?{at:m.index,len:m[0].length}:null;};
 let n='';const map:number[]=[];
 for(const s of text.matchAll(UNIT)){const x=s[0].normalize('NFKC');for(let k=0;k<x.length;k++)map.push(s.index!);n+=x;}map.push(text.length);
 // a mark that combines with the character after it (rare): fall back to the place of the same match in whole-text form
 const hit=find(n);if(hit){const endRaw=hit.at+hit.len<map.length-1?map[hit.at+hit.len]:text.length;return{start:map[hit.at],end:Math.max(endRaw,map[hit.at]+1)};}
 const whole=text.normalize('NFKC');const w=find(whole);if(!w)return null;
 const rawAt=(target:number)=>{let lo=0,hi=text.length;while(lo<hi){const mid=(lo+hi)>>1;if(text.slice(0,mid).normalize('NFKC').length<target)lo=mid+1;else hi=mid;}return lo;};
 return{start:rawAt(w.at),end:rawAt(w.at+w.len)};
}
/** A character with the marks that combine with it (accents, voicing marks, half-width voicing marks, variation
 *  selectors): normalised as one unit, so the result agrees with normalising the whole text. */
const UNIT=/\P{M}[\p{M}\uFF9E\uFF9F\u200D\uFE00-\uFE0F]*|[\p{M}\uFF9E\uFF9F\u200D\uFE00-\uFE0F]+/gu;
export function quoteOffset(text:string,quote:string):number{return quoteSpan(text,quote)?.start??-1;}

// ——— how long a recording is, from the file itself ————————————————————————————————————————
// The money for a transcription is held by the recording's length before it is sent. The browser's figure is not used
// for that (a VBR MP3's estimate can be far off); only a length the file states, or one counted frame by frame. A file
// whose length cannot be read this way is not sent.

/** MP4 / MOV / M4A: the movie header ('mvhd'); a fragmented file (mvhd length 0) by its 'mehd'. */
export function mp4Duration(b:Uint8Array):number|null{
 const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const child=(from:number,to:number,type:string):{at:number;end:number}|null=>{let i=from;
  while(i+8<=to){let size=dv.getUint32(i);const t=String.fromCharCode(b[i+4],b[i+5],b[i+6],b[i+7]);let head=8;
   if(size===1){if(i+16>to)return null;size=Number(dv.getBigUint64(i+8));head=16;}else if(size===0)size=to-i;
   if(size<head||i+size>to)return null;if(t===type)return{at:i+head,end:i+size};i+=size;}
  return null;};
 const moov=child(0,b.length,'moov');if(!moov)return null;
 const mvhd=child(moov.at,moov.end,'mvhd');if(!mvhd||mvhd.at+32>mvhd.end)return null;
 const v1=b[mvhd.at]===1;if(v1&&mvhd.at+32>mvhd.end)return null;
 const scale=v1?dv.getUint32(mvhd.at+20):dv.getUint32(mvhd.at+12);if(!scale)return null;
 const dur=v1?Number(dv.getBigUint64(mvhd.at+24)):dv.getUint32(mvhd.at+16);
 if(dur>0&&dur!==0xFFFFFFFF)return dur/scale;
 const mvex=child(moov.at,moov.end,'mvex');const mehd=mvex?child(mvex.at,mvex.end,'mehd'):null;if(!mehd||mehd.at+8>mehd.end)return null;
 const f=b[mehd.at]===1?(mehd.at+12<=mehd.end?Number(dv.getBigUint64(mehd.at+4)):0):dv.getUint32(mehd.at+4);
 return f>0?f/scale:null;
}
/** WAV: the data chunk's size over the byte rate. */
export function wavDuration(b:Uint8Array):number|null{
 const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);const s=(i:number)=>String.fromCharCode(b[i],b[i+1],b[i+2],b[i+3]);
 if(b.length<12||s(0)!=='RIFF'||s(8)!=='WAVE')return null;
 let i=12,rate=0;
 while(i+8<=b.length){const id=s(i),size=dv.getUint32(i+4,true);
  if(id==='fmt '&&i+24<=b.length){const ch=dv.getUint16(i+10,true),sr=dv.getUint32(i+12,true),br=dv.getUint32(i+16,true);
   rate=ch>=1&&ch<=16&&sr>=4000&&sr<=384000&&br>=sr*ch/8&&br<=sr*ch*8?br:0;}
  if(id==='data'){if(!rate)return null;const n=Math.min(size,b.length-(i+8));return n>0?n/rate:null;}
  i+=8+size+(size&1);}
 return null;
}
/** MP3: every frame counted (CBR or VBR alike); null unless the frames cover nearly the whole file. */
export function mp3Duration(b:Uint8Array):number|null{
 let i=0;
 if(b.length>=10&&b[0]===0x49&&b[1]===0x44&&b[2]===0x33)i=10+((b[6]&0x7f)<<21|(b[7]&0x7f)<<14|(b[8]&0x7f)<<7|(b[9]&0x7f))+((b[5]&0x10)?10:0);
 const start=i;let samples=0,rate=0,frames=0,covered=0;
 const BR1=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],BR2=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
 const SR:Record<number,number[]>={3:[44100,48000,32000],2:[22050,24000,16000],0:[11025,12000,8000]};
 while(i+4<=b.length){
  if(b[i]!==0xFF||(b[i+1]&0xE0)!==0xE0){if(frames===0&&i-start<4096){i++;continue;}break;}
  const ver=(b[i+1]>>3)&3,layer=(b[i+1]>>1)&3,bri=b[i+2]>>4,sri=(b[i+2]>>2)&3,pad=(b[i+2]>>1)&1;
  if(ver===1||layer!==1||bri===0||bri===15||sri===3){if(frames===0&&i-start<4096){i++;continue;}break;}
  const sr=SR[ver][sri],br=(ver===3?BR1:BR2)[bri]*1000;const spf=ver===3?1152:576;
  const len=Math.floor((spf/8)*br/sr)+pad;if(len<4)break;
  samples+=spf;rate=sr;frames++;covered+=len;i+=len;
 }
 if(!frames||!rate)return null;
 // ID3v1 / APE tags at the end are not frames
 return covered>=(b.length-start)*0.98-1024?samples/rate:null;
}
/** WebM / Matroska: Segment → Info → Duration (in TimecodeScale units). Recordings made in a browser often lack it. */
export function webmDuration(b:Uint8Array):number|null{
 const vint=(i:number,keepMarker:boolean):{v:number;len:number;unknown:boolean}|null=>{if(i>=b.length)return null;const f=b[i];let len=1,mask=0x80;while(len<=8&&!(f&mask)){len++;mask>>=1;}if(len>8||i+len>b.length)return null;
  let v=keepMarker?f:f&(mask-1);let allOnes=(f&(mask-1))===mask-1;for(let k=1;k<len;k++){v=v*256+b[i+k];if(b[i+k]!==0xFF)allOnes=false;}return{v,len,unknown:!keepMarker&&allOnes};};
 const kids=(from:number,to:number)=>{const out:{id:number;at:number;end:number}[]=[];let i=from;
  while(i<to){const id=vint(i,true);if(!id)break;const sz=vint(i+id.len,false);if(!sz)break;const at=i+id.len+sz.len;const end=sz.unknown?to:Math.min(to,at+sz.v);out.push({id:id.v,at,end});if(end<=i)break;i=end;}
  return out;};
 const seg=kids(0,b.length).find(x=>x.id===0x18538067);if(!seg)return null;
 const info=kids(seg.at,seg.end).find(x=>x.id===0x1549A966);if(!info)return null;
 let scale=1_000_000,dur:number|null=null;const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);
 for(const k of kids(info.at,info.end)){
  if(k.id===0x2AD7B1){let v=0;for(let j=k.at;j<k.end;j++)v=v*256+b[j];if(v)scale=v;}
  if(k.id===0x4489)dur=k.end-k.at===4?dv.getFloat32(k.at):k.end-k.at===8?dv.getFloat64(k.at):null;
 }
 return dur&&dur>0&&Number.isFinite(dur)?dur*scale/1e9:null;
}
/** A recording's length as the file states it, by type; null when it cannot be read that way. */
export function fileDuration(mime:string,b:Uint8Array):number|null{
 const d=/mp4|quicktime|m4a/.test(mime)?mp4Duration(b):/wav/.test(mime)?wavDuration(b):/mpeg/.test(mime)?mp3Duration(b):/webm/.test(mime)?webmDuration(b):null;
 if(d===null||!(d>0))return null;
 // a stated length so short that the file would need more than 10 Mbit/s of audio (60 for video, above a phone's 4K
 // recording) is not believed: the money held would be too small. A file crafted to state a shorter length can still
 // be billed for more than was held; the ledger records what the service reports.
 const maxBits=mime.startsWith('video/')?60e6:10e6;return b.length*8/d>maxBits?null:d;
}
