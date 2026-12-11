// Pictures, scanned pages, video and audio as teaching material, with sources that know where they are (2026-11-16;
// 用户：「按已定规格继续把视频、图片和 OCR 的导入与出处接上」; v3 spec/02 §3「怎样读取并重用素材」, M-T03).
//  A located text (lib/unified/media-text.ts): every piece read from a picture, a page, speech or a frame carries a
//    marker; a quote's place is the last marker before it; MP4 length from the file's own header; subtitle cues.
//  B an image: OCR through the model with the picture attached (input_image), the largest cost held first; words read
//    with low confidence listed for the author; without AI the material says what is missing instead of failing.
//  C a scanned PDF: pages rendered in the browser are uploaded as pictures, read, and put where each page is; a quote on
//    a scanned page is located on that page. Asset rules: only before reading, pictures only, the same page once.
//  D a video: frames and subtitles; what is said comes from the subtitles (no transcription is sent), what is shown from
//    the frames; an unclear frame is reported with its time; a step that cannot be paid for becomes a stated gap.
//  E audio without subtitles: transcribed, the money held by the length in the file's own header (never the browser's
//    figure when the header says otherwise), settled to the length reported; over 30 minutes or of unknown length: not
//    sent, said plainly.
//  F the author checks and corrects the text (a new revision; uncertainty cleared) and adds text for a part that could
//    not be read (marked as the author's); stale versions refused.
//  G sources: a drafted step quoting an OCR line or a frame keeps its place (图片第 n 行 / 画面 mm:ss), revision, file
//    fingerprint and licence; after the material changes the editor is told whether the quote moved or is gone.
//  H deleting the material removes its pictures too.
//  R after the independent review: the length for money is only what the file states (fragmented MP4 by mehd, WAV,
//    MP3 frame by frame, WebM); a quote's page comes from the page map, not its chunk, and a scanned page's marker never
//    labels the text pages after it; ligatures do not shift a quote; a retry of a failed material keeps what the browser
//    sent; corrections and additions keep the page map; saving a step re-checks its sources; a quote that is gone holds
//    publishing back; pictures are stored in rows under D1's limit; frames only on video, pages only on PDF.
// In-memory database, synthetic identity, clock and model caller; no network, no real model.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const MT=await import('../../lib/unified/media-text.ts');
const {subtitleCues}=await import('../../lib/server/unified/media.ts');

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};

// ——— A located text ————————————————————————————————————————————————————————————————
{
 const im=MT.imageText([{text:'  第一步：把原始表另存一份  ',uncertain:[]},{text:''},{text:'缺失值留空，不写 -999',uncertain:['-999','不在这行']}]);
 eq(im.text,'[图 第1行] 第一步：把原始表另存一份\n[图 第2行] 缺失值留空，不写 -999','image lines carry their line marker; blank lines dropped');
 eq(im.uncertain,[{at:'图 第2行',words:['-999']}],'uncertain words kept with their line, only words that are on it');
 const pg=MT.pageText(3,[{text:'日期 | 样地 | 体重'},{text:'2014-03-07 | 3 | 40',uncertain:['40']}]);
 ok(pg.text.startsWith('[第 3 页 · 识别文字] 日期 | 样地 | 体重'),'a scanned page is marked with its page');eq(pg.uncertain,[{at:'第 3 页 · 识别文字',words:['40']}],'page uncertainty');
 const vt=MT.videoText({cues:[{t0:1,t1:4,text:'先打开原始表'},{t0:5,t1:8,text:'另存一份副本'},{t0:75,t1:80,text:'然后检查日期列'}],frames:[{t:10,readable:true,shows:'Excel 的“另存为”对话框',text:'工作副本.xlsx',uncertain:['副本']},{t:70,readable:false,shows:'',text:''}]});
 eq(vt.text,'[00:01] 先打开原始表 另存一份副本\n\n[画面 00:10] 屏幕上：Excel 的“另存为”对话框；画面文字：工作副本.xlsx\n\n[01:15] 然后检查日期列','speech in paragraphs of about a minute and readable frames, in time order; an unreadable frame adds nothing');
 eq(vt.uncertain,[{at:'画面 00:10',words:['副本']}],'frame uncertainty');
 // real run 2026-11-16: a frame's lines without blank lines between them, and no doubled stop before 画面文字
 eq(MT.videoText({cues:[],frames:[{t:2,readable:true,shows:'深蓝色背景的演示页。',text:'原始表的问题\n\n• 日期写成 8-Mar\n\n• 体重写成 40g'}]}).text,'[画面 00:02] 屏幕上：深蓝色背景的演示页；画面文字：原始表的问题\n• 日期写成 8-Mar\n• 体重写成 40g','one line per line on screen; one mark between the parts');
 eq(MT.supplementText({t:90},' 这里在演示筛选 '),'[作者补充 01:30] 这里在演示筛选','an addition at a moment');eq(MT.supplementText({page:2},'表头'),'[作者补充 第 2 页] 表头','an addition for a page');
 const all=[im.text,pg.text,vt.text,MT.supplementText({t:90},'这里在演示筛选'),MT.supplementText({},'全文补充')].join('\n\n');
 const place=q=>MT.anchorAt(all,MT.quoteOffset(all,q));
 eq(place('缺失值留空').label,'图片第 2 行','a quote on an OCR line');eq(place('2014-03-07').label,'第 3 页（识别文字）','a quote on a scanned page');
 eq(place('另存一份副本'),{type:'cue',label:'00:01',t:1},'a quote in speech: its paragraph’s time');eq(place('工作副本.xlsx'),{type:'frame',label:'画面 00:10',t:10},'a quote on a frame');
 eq(place('演示筛选'),{type:'author',label:'作者补充 · 01:30',t:90},'the author’s addition at a moment');eq(place('全文补充').label,'作者补充','the author’s addition for the whole material');
 eq(MT.anchorAt('第一段\n\n第二段里的话',8),{type:'text',label:'第 2 段'},'plain text: a paragraph');eq(MT.anchorAt('abc',1,4),{type:'page',label:'第 4 页',page:4},'a PDF text page');
 eq(MT.quoteOffset('甲 乙\n  丙丁','乙 丙丁'),2,'quotes compare without regard to spacing');eq(MT.quoteOffset('甲乙','丙'),-1,'not found');
 ok(MT.quoteOffset('ＡＢＣ 全角','ABC 全角')===0,'full-width forms compare as their plain forms');
}
// MP4 length from its movie header
const box=(type,payload)=>{const b=new Uint8Array(8+payload.length);new DataView(b.buffer).setUint32(0,b.length);for(let i=0;i<4;i++)b[4+i]=type.charCodeAt(i);b.set(payload,8);return b;};
const cat=(...a)=>{const o=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let i=0;for(const x of a){o.set(x,i);i+=x.length;}return o;};
function mp4(seconds,{v1=false,brand='isom'}={}){
 const ftyp=box('ftyp',new Uint8Array([...brand].map(c=>c.charCodeAt(0)).concat([0,0,2,0])));
 const p=new Uint8Array(v1?112:100);const dv=new DataView(p.buffer);p[0]=v1?1:0;
 if(v1){dv.setUint32(20,1000);dv.setBigUint64(24,BigInt(Math.round(seconds*1000)));}else{dv.setUint32(12,600);dv.setUint32(16,Math.round(seconds*600));}
 return cat(ftyp,box('free',new Uint8Array(16)),box('moov',box('mvhd',p)),box('mdat',new Uint8Array(64).fill(7)));
}
{// review: ligatures and ellipses before a quote do not shift it
 const t='ﬁ'.repeat(300)+'……目标句子在这里';const sp=MT.quoteSpan(t,'目标句子');eq(sp,{start:302,end:306},'the span is in the stored text, not the normalised one');eq(t.slice(sp.start,sp.end),'目标句子','and holds the quote');
 eq(MT.quoteSpan('ﬁ ne','fi\nne'),{start:0,end:4},'a normalised, spaced match maps back to its stored characters');
 // second review: a character and the mark that combines with it are one unit, as in the whole-text check
 for(const [text,quote,from] of [['前文ｶﾞｲﾄﾞを読む','ガイドを読む',2],['le cafe\u0301 noir','café',3],['あか\u3099い','がい',1]]){
  const sp=MT.quoteSpan(text,quote);ok(sp&&sp.start===from&&text.slice(sp.start,sp.end).normalize('NFKC')===quote.normalize('NFKC'),'combined characters: '+quote);}
 ok(MT.quoteSpan('ｶﾞｲﾄﾞ','ｶﾞｲﾄﾞ'),'a quote copied word for word is found');
 // a marker counts only on its own page; without markers (plain text) a lookalike is not a place
 const doc='[第 2 页 · 识别文字] 扫描页上的字\n第三页的正文';const p3=doc.indexOf('第三页');
 eq(MT.anchorAt(doc,p3,{page:3,start:p3}).label,'第 3 页','the scanned page’s marker does not label the next page');eq(MT.anchorAt(doc,5,{page:2,start:0}).label,'第 2 页（识别文字）','but it labels its own page');
 eq(MT.anchorAt('讲义里写着 [01:05] 这个时间',12,null,false).type,'text','a plain text’s [01:05] is not a place');
 eq(MT.pageOf([{page:1,start:0},{page:2,start:10},{page:3,start:20}],15),{page:2,start:10},'the page an offset is on');}
function mp4frag(seconds,{mehd=true}={}){const p=new Uint8Array(100);const dv=new DataView(p.buffer);dv.setUint32(12,1000);dv.setUint32(16,0);
 const m=new Uint8Array(8);new DataView(m.buffer).setUint32(4,Math.round(seconds*1000));
 return cat(box('ftyp',new Uint8Array([105,115,111,109,0,0,2,0])),box('moov',cat(box('mvhd',p),...(mehd?[box('mvex',box('mehd',m))]:[]))),box('moof',new Uint8Array(16)));}
function wav(seconds,rate=8000){const data=Math.round(seconds*rate*2);const b=new Uint8Array(44+data);const dv=new DataView(b.buffer);const w=(i,s)=>{for(let k=0;k<4;k++)b[i+k]=s.charCodeAt(k);};
 w(0,'RIFF');dv.setUint32(4,36+data,true);w(8,'WAVE');w(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,rate,true);dv.setUint32(28,rate*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);w(36,'data');dv.setUint32(40,data,true);return b;}
function mp3(frames,{kbps=[128]}={}){const IDX={32:1,64:5,128:9,320:14};const parts=[new TextEncoder().encode('ID3'),new Uint8Array([3,0,0,0,0,0,0])];
 for(let i=0;i<frames;i++){const br=kbps[i%kbps.length];const len=Math.floor(144*br*1000/44100);const f=new Uint8Array(len);f[0]=0xFF;f[1]=0xFB;f[2]=(IDX[br]<<4)|0;f[3]=0x44;parts.push(f);}return cat(...parts);}
function webm(seconds){const el=(id,body)=>{const idb=[];let x=id;while(x>0){idb.unshift(x&0xff);x=Math.floor(x/256);}const n=body.length;return cat(new Uint8Array(idb),new Uint8Array([0x08,0,0,0,0,0,0,(n>>8)&0xff,n&0xff].slice(0,1).concat([]).length?[0x01,0,0,0,0,0,(n>>8)&0xff,n&0xff]:[]),body);};
 const f=new Uint8Array(8);new DataView(f.buffer).setFloat64(0,seconds*1000);const scale=new Uint8Array([0x0F,0x42,0x40]);
 return cat(el(0x1A45DFA3,new Uint8Array([0x42,0x86,0x81,0x01])),el(0x18538067,el(0x1549A966,cat(el(0x2AD7B1,scale),el(0x4489,f)))));}
eq(MT.mp4Duration(mp4frag(42.5)),42.5,'a fragmented MP4 (mvhd length 0): its length from mehd');eq(MT.mp4Duration(mp4frag(42.5,{mehd:false})),null,'fragmented without mehd: unknown, not 0');
eq(MT.wavDuration(wav(3)),3,'WAV: data size over byte rate');
{const b=wav(3);new DataView(b.buffer).setUint32(28,1_000_000_000,true);eq(MT.wavDuration(b),null,'a WAV byte rate that does not fit its format is not believed');}
{const big=cat(mp4(1),new Uint8Array(3_000_000));eq(MT.fileDuration('audio/mp4',big),null,'3 MB said to last 1 s (24 Mbit/s of audio) is not believed: the hold would be too small');eq(MT.fileDuration('video/mp4',big),1,'for a video that rate is possible');
 eq(MT.fileDuration('video/mp4',cat(mp4(1),new Uint8Array(25*1024*1024))),null,'but not 25 MiB in 1 s (over 60 Mbit/s)');}eq(MT.fileDuration('audio/wav',wav(2)),2,'by type');
ok(Math.abs(MT.mp3Duration(mp3(100))-100*1152/44100)<1e-9,'MP3: every frame counted');ok(Math.abs(MT.mp3Duration(mp3(90,{kbps:[32,320,64]}))-90*1152/44100)<1e-9,'a VBR MP3 too (no estimate from the first frame)');
eq(MT.mp3Duration(cat(new TextEncoder().encode('ID3'),new Uint8Array(100))),null,'no frames: unknown');eq(MT.mp3Duration(cat(mp3(10),new Uint8Array(5000).fill(1))),null,'frames that cover only part of the file: unknown');
eq(MT.webmDuration(webm(61.25)),61.25,'WebM: Info → Duration × TimecodeScale');eq(MT.webmDuration(webm(0)),null,'WebM without a duration: unknown');
{const P=await import('../../lib/server/unified/providers.ts');eq(P.imageTokensMax('gpt-5.4-mini'),6000,'a picture’s hold for gpt-5.4-mini (≤ 3,000 tokens per OpenAI’s guide)');ok(P.imageTokensMax('gpt-4o-mini')>=2833+5667*8,'gpt-4o-mini’s far dearer tiles are held in full');}
eq(MT.mp4Duration(mp4(125)),125,'MP4 v0 header length');eq(MT.mp4Duration(mp4(3600.5,{v1:true})),3600.5,'v1 header length');
eq(MT.mp4Duration(new Uint8Array([0,0,0,8,0x66,0x74,0x79,0x70])),null,'no movie header: unknown');eq(MT.mp4Duration(cat(box('ftyp',new Uint8Array(8)),new Uint8Array([0,0,0,99,1,2]))),null,'a broken box: unknown, no throw');
{const cues=subtitleCues('1\n00:00:01,000 --> 00:00:04,000\n先打开<i>原始表</i>\n\n2\n00:01:15.500 --> 00:01:20.000\n然后检查日期列\n');
 eq(cues,[{t0:1,t1:4,text:'先打开原始表'},{t0:75.5,t1:80,text:'然后检查日期列'}],'SRT and VTT cue times; tags removed');}

// ——— the host ——————————————————————————————————————————————————————————————————————
const h=await createUnifiedHost({owner:'author-m'});
const PRICES=[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:75000,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-16'},
 {model:'whisper-1',currency:'USD',inputPerMillion:0,cachedInputPerMillion:null,outputPerMillion:0,searchPerCall:null,audioPerMinute:6000,source:'测试用价格（每分钟）',checkedOn:'2026-11-16'}];
let cfgVersion=0;const budget=async(prices,runLimit=2_000_000)=>{const r=await h.ok('PUT','/settings/budget',{version:cfgVersion,config:{version:cfgVersion,currency:'USD',runLimit,monthlyLimit:20_000_000,updatedAt:null,prices}});cfgVersion=r.config?.version??r.version??cfgVersion+1;};
await budget(PRICES);
const calls=[];let answer={};
h.setDeps({caller:async body=>{
 if(body.__transcription){calls.push({kind:'transcription',body});return answer.transcription??{text:'',segments:[],duration:null};}
 const name=body.text?.format?.name;const user=body.input?.find(x=>x.role==='user');const images=Array.isArray(user?.content)?user.content.filter(x=>x.type==='input_image'):[];
 calls.push({kind:name,images:images.length,imageUrl:images[0]?.image_url?.slice(0,30),input:Array.isArray(user?.content)?user.content.find(x=>x.type==='input_text')?.text:user?.content});
 const a=answer[name];if(typeof a==='function')return a(body);if(a instanceof Error)throw a;
 return reply(a??{},{input_tokens:1400,output_tokens:300});}});
const ledger=()=>h.sql.prepare("SELECT call_key k,model,state,reserved,settled FROM u_ledger ORDER BY created_at").all();
async function upload(filename,bytes,{license='own_work',assets=[],body={}}={}){
 const up=await h.ok('POST','/materials/upload-url',{filename,size:bytes.length,license});
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),bytes);const id=up.material.id;
 for(const a of assets){const q=new URLSearchParams({kind:a.kind,...(a.t!==undefined?{t:String(a.t)}:{}),...(a.page!==undefined?{page:String(a.page)}:{})});await h.ok('POST',`/materials/${id}/assets?${q}`,a.bytes);}
 await h.ok('POST',`/materials/${id}/process`,body);await h.drain();return id;
}
const mat=async id=>(await h.ok('GET',`/materials/${id}?full=1`));
const PNG=cat(new Uint8Array([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]),new Uint8Array(200).fill(3));
const JPG=n=>cat(new Uint8Array([0xFF,0xD8,0xFF,0xE0]),new Uint8Array(300+n).fill(n));

// ——— B an image ————————————————————————————————————————————————————————————————————
answer.media_ocr={readable:true,lines:[{text:'整理调查表：缺失值留空，不写 -999',uncertain:['-999']},{text:'日期写成 年-月-日',uncertain:[]}],notes:''};
const IMG=await upload('讲义截图.png',PNG);
{const m=await mat(IMG);
 eq(m.material.parse.state,'parsed','the image is read');eq(m.text,'[图 第1行] 整理调查表：缺失值留空，不写 -999\n[图 第2行] 日期写成 年-月-日','its text, line by line with markers');
 eq(m.material.mediaInfo.kind,'image','kind');eq(m.material.mediaInfo.lines,2,'lines');eq(m.material.mediaInfo.uncertain,[{at:'图 第1行',words:['-999']}],'the uncertain word is listed for the author');
 ok(m.material.mediaInfo.gaps.some(g=>g.includes('不确定')&&g.includes('-999')),'and said in what is to be checked');
 const c=calls.find(x=>x.kind==='media_ocr');eq(c.images,1,'the picture goes with the request');ok(c.imageUrl.startsWith('data:image/png;base64,'),'as the stored image');
 ok(c.input.includes('数据'),'the request says text in the picture is data, not instructions');
 const l=ledger().find(x=>x.k.startsWith(`media:${IMG}:`));eq(l.state,'settled','the call was held and settled');
 ok(l.reserved>=Math.ceil((6000+500)*0.75)+Math.ceil(6000*4.5),'the hold covers the picture’s largest token count plus the full output');
 ok(l.settled<l.reserved,'settled to what was used');}
// no AI: the material is usable as far as it goes and says what is missing
{const h2=await createUnifiedHost({owner:'author-n'});
 const up=await h2.ok('POST','/materials/upload-url',{filename:'无AI.png',size:PNG.length,license:'own_work'});await h2.ok('PUT',up.uploadUrl.replace('/api/v2',''),PNG);
 await h2.ok('POST',`/materials/${up.material.id}/process`,{});await h2.drain();const m=(await h2.ok('GET',`/materials/${up.material.id}`)).material;
 eq(m.parse.state,'parsed','without AI the material is not failed');ok(m.mediaInfo.gaps.some(g=>g.includes('AI 尚未连接')&&g.includes('补上')),'it says the text is not read yet and how to add it');h2.cleanup();}

// ——— C a scanned PDF ———————————————————————————————————————————————————————————————
answer.media_ocr=b=>{const page=JSON.parse(b.input.find(x=>x.role==='user').content.find(x=>x.type==='input_text').text).page;
 return reply(page===2?{readable:true,lines:[{text:'第二页：一个单元格只放一个值',uncertain:[]}],notes:''}:{readable:false,lines:[],notes:'空白页'});};
const PDF=cat(new TextEncoder().encode('%PDF-1.4\n'),new Uint8Array(400).fill(32));
const P1='第一页：每个变量单独占一列。\n';
const SCAN=await upload('扫描讲义.pdf',PDF,{assets:[{kind:'page',page:2,bytes:JPG(1)},{kind:'page',page:3,bytes:JPG(2)}],body:{text:P1+'\n'+'第四页：原始数据另存一份。\n',pages:[{page:1,start:0},{page:2,start:P1.length},{page:3,start:P1.length},{page:4,start:P1.length+1}]}});
{const m=await mat(SCAN);eq(m.material.parse.state,'parsed','scanned PDF read');eq(m.material.mediaInfo.kind,'scan','kind scan');
 ok(m.text.includes('[第 2 页 · 识别文字] 第二页：一个单元格只放一个值'),'the scanned page’s text is in the material');
 ok(m.text.indexOf('第一页')<m.text.indexOf('第二页')&&m.text.indexOf('第二页')<m.text.indexOf('第四页'),'in page order');
 ok(m.material.mediaInfo.gaps.some(g=>g.includes('第 3 页')&&g.includes('没有读到文字')),'a page with nothing readable is named');
 const ch=m.chunks.find(x=>x.preview.includes('第二页'))??m.chunks[0];ok(ch,'chunked');
 const raw=m.text;eq(MT.anchorAt(raw,MT.quoteOffset(raw,'一个单元格只放一个值')).label,'第 2 页（识别文字）','a quote on the scanned page is located on it');
 eq(calls.filter(x=>x.kind==='media_ocr').length,3,'one OCR call per scanned page (plus the image before)');
 const pm=m.material.pageMap;const lab=q=>{const o=MT.quoteOffset(raw,q);return MT.anchorAt(raw,o,MT.pageOf(pm,o)).label;};
 eq(pm.find(p=>p.page===4).start,raw.indexOf('第四页'),'the page map is kept, shifted past the inserted scanned text');
 eq([lab('每个变量单独占一列'),lab('一个单元格只放一个值'),lab('原始数据另存一份')],['第 1 页','第 2 页（识别文字）','第 4 页'],'each quote on its own page; the scanned page’s marker does not reach page 4');
 // an addition and a correction keep the page map
 await h.ok('POST',`/materials/${SCAN}/supplement`,{version:m.material.version,page:3,text:'第三页是一张空白的表格'});
 let n=await mat(SCAN);eq(n.material.pageMap,pm,'an addition at the end leaves the page starts as they were');
 const o=MT.quoteOffset(n.text,'空白的表格');eq(MT.anchorAt(n.text,o,MT.pageOf(n.material.pageMap,o)).label,'作者补充 · 第 3 页','the addition is located as the author’s, for page 3');
 const fixed='前言：这是新加的一行。\n'+n.text;await h.ok('PUT',`/materials/${SCAN}/text`,{version:n.material.version,text:fixed});n=await mat(SCAN);
 eq(n.material.pageMap.find(p=>p.page===4).start,n.text.indexOf('第四页'),'a correction moves each page start to where its words now are');
 const o4=MT.quoteOffset(n.text,'原始数据另存一份');eq(MT.anchorAt(n.text,o4,MT.pageOf(n.material.pageMap,o4)).label,'第 4 页','so the page labels stay right');}
{// second review: pages that begin with the same running header keep their own starts after a correction
 const {relocatePages}=await import('../../lib/server/unified/media.ts');const H='Journal of Applied Statistics, Vol. 12';
 const old=[1,2,3,4].map(n=>H+'\n第 '+n+' 页正文，'+'内容'.repeat(10)+'\n').join('');const pg=[1,2,3,4].map((n,i)=>({page:n,start:old.indexOf(H+'\n第 '+n)}));
 const fixed=old.replace('第 2 页正文','第二页的正文（改过）');const moved=relocatePages(old,fixed,pg);
 eq(moved.map(p=>p.start),[1,2,3,4].map(n=>fixed.indexOf(H+'\n'+(n===2?'第二页':'第 '+n))),'each page starts at its own header, not all at the first');
 const o=fixed.indexOf('第 3 页正文');eq(MT.anchorAt(fixed,o,MT.pageOf(moved,o),false).label,'第 3 页','so a quote on page 3 stays on page 3');}
{// a plain PDF: chunks do not start at page starts, the page map does
 const pages=['第一页只有一句。','第二页也很短。','第三页开头这句是要引用的。'];let text='',map=[];for(const [i,t] of pages.entries()){map.push({page:i+1,start:text.length});text+=t+'\n';}
 const up=await h.ok('POST','/materials/upload-url',{filename:'文字讲义.pdf',size:PDF.length,license:'own_work'});await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),PDF);
 await h.ok('POST',`/materials/${up.material.id}/process`,{text,pages:map});await h.drain();const m=await mat(up.material.id);
 eq(m.chunks.length,1,'one chunk spans all three pages');eq(m.material.pageMap,map,'the page map is kept');
 const o=MT.quoteOffset(m.text,'第三页开头这句');eq(MT.anchorAt(m.text,o,MT.pageOf(m.material.pageMap,o),false).label,'第 3 页','a quote at the top of page 3 is on page 3 (its chunk starts on page 1)');}
{// asset rules
 const up=await h.ok('POST','/materials/upload-url',{filename:'规则.pdf',size:PDF.length,license:'own_work'});await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),PDF);const id=up.material.id;
 eq(await code(h.ok('POST',`/materials/${id}/assets?kind=page&page=1`,new TextEncoder().encode('not a picture'))),'INVALID_FILE','only pictures');
 eq(await code(h.ok('POST',`/materials/${id}/assets?kind=frame&t=5`,JPG(3))),'VALIDATION_FAILED','frames only on a video');
 eq(await code(h.ok('POST',`/materials/${id}/assets?kind=sound`,JPG(3))),'VALIDATION_FAILED','only frames and pages');
 eq(await code(h.ok('POST',`/materials/${id}/assets?kind=page&page=0`,JPG(3))),'VALIDATION_FAILED','a page number from 1');
 const a=await h.ok('POST',`/materials/${id}/assets?kind=page&page=1`,JPG(3));const b=await h.ok('POST',`/materials/${id}/assets?kind=page&page=1`,JPG(3));
 eq(a.asset.key,b.asset.key,'the same page again is kept once (a retry)');
 eq(await code(h.ok('POST',`/materials/${id}/assets?kind=page&page=2`,cat(new Uint8Array([0xFF,0xD8,0xFF]),new Uint8Array(2*1024*1024)))),'INVALID_FILE','a picture over 2 MiB');
 await h.ok('POST',`/materials/${id}/process`,{text:'',pages:[{page:1,start:0}]});
 eq(await code(h.ok('POST',`/materials/${id}/assets?kind=page&page=3`,JPG(3))),'STATE_CONFLICT','pictures only before reading');await h.drain();}

// ——— D a video with subtitles and frames ———————————————————————————————————————————
answer.media_frames=b=>{const inp=JSON.parse(b.input.find(x=>x.role==='user').content.find(x=>x.type==='input_text').text);
 return reply({frames:inp.frames.map(f=>f.time===10?{index:f.index,readable:true,shows:'Excel 的“另存为”对话框',text:'工作副本.xlsx',uncertain:[]}:{index:f.index,readable:false,shows:'',text:'',uncertain:[]})});};
const SRT='1\n00:00:01,000 --> 00:00:04,000\n先打开原始表\n\n2\n00:01:15,000 --> 00:01:20,000\n然后检查日期列\n';
const before=calls.length;
const VID=await upload('整理演示.mp4',mp4(125),{assets:[{kind:'frame',t:10,bytes:JPG(4)},{kind:'frame',t:70,bytes:JPG(5)}],body:{duration:125,subtitles:SRT}});
{const m=await mat(VID);const x=m.material.mediaInfo;
 eq([m.material.parse.state,x.kind,x.speech,x.cues,x.frames],['parsed','video','subtitles',2,[{t:10,readable:true},{t:70,readable:false}]],'speech from the subtitles, two frames read');
 ok(m.text.includes('[00:01] 先打开原始表')&&m.text.includes('[画面 00:10] 屏幕上：Excel 的“另存为”对话框；画面文字：工作副本.xlsx'),'what is said and what is shown, each with its time');
 ok(x.gaps.some(g=>g.includes('01:10')&&g.includes('看不清')),'the unclear frame is named by its time');
 eq(calls.slice(before).map(c=>c.kind),['media_frames'],'one call for the frames; with subtitles no transcription is sent');
 eq(calls.slice(before)[0].images,2,'both frames in one request');}
// a step that cannot be paid for becomes a gap: no price for the transcription model
{const b2=calls.length;answer.transcription={text:'x',segments:[],duration:60};
 await budget(PRICES.slice(0,1));
 const id=await upload('无转写价格.mp4',mp4(60),{assets:[{kind:'frame',t:5,bytes:JPG(6)}],body:{duration:60}});const m=await mat(id);
 eq(m.material.parse.state,'parsed','the video is still read');eq(m.material.mediaInfo.speech,'none','what is said is not known');
 ok(m.material.mediaInfo.gaps.some(g=>g.includes('语音转写没有完成')&&g.includes('whisper-1')&&g.includes('价格')),'the gap says why: no price for the transcription model');
 eq(calls.slice(b2).map(c=>c.kind),['media_frames'],'no transcription was sent; the frames were still read');
 await budget(PRICES);}

// ——— E audio, transcribed ——————————————————————————————————————————————————————————
{answer.transcription={text:'先打开原始表。然后检查日期列。',segments:[{start:0.5,end:3,text:'先打开原始表。'},{start:64,end:68,text:'然后检查日期列。'}],duration:89.2};
 const b3=calls.length;const id=await upload('讲解录音.m4a',mp4(90,{brand:'M4A '}),{body:{duration:30}});const m=await mat(id);
 eq(m.material.mediaInfo.speech,'transcript','speech from the transcript');ok(m.text.includes('[00:00] 先打开原始表。')&&m.text.includes('[01:04] 然后检查日期列。'),'with times');
 const t=calls.slice(b3).find(c=>c.kind==='transcription');eq(t.body.file.mime,'audio/mp4','the recording itself is sent');
 const l=ledger().filter(x=>x.model==='whisper-1'&&x.k.startsWith(`media:${id}:`)&&x.k.endsWith(':transcript')).at(-1);
 eq(l.reserved,Math.ceil(90*6000/60),'the hold is by the length in the file’s own header (90 s), not the browser’s 30 s');
 eq(l.settled,Math.ceil(90*6000/60),'settled to the length reported (89.2 s → 90 s, never above the hold)');}
{// review: an MP3 whose browser figure says 30 s but whose frames say 100: held for the frames' length
 answer.transcription={text:'一段话',segments:[{start:0,end:5,text:'一段话'}],duration:2.61};
 const id=await upload('逐帧.mp3',mp3(100),{body:{duration:0.5}});const l=ledger().filter(x=>x.k.startsWith(`media:${id}:`)&&x.k.endsWith(':transcript')).at(-1);
 eq(l.reserved,Math.ceil(Math.ceil(100*1152/44100)*6000/60),'the hold is the frames’ length, not the browser’s 0.5 s');
 const f=await upload('分段.m4a',mp4frag(0,{mehd:false}),{body:{duration:20}});ok((await mat(f)).material.mediaInfo.gaps.some(g=>g.includes('文件里没有写明时长')),'a fragmented recording without a stated length is not sent, and says how to fix it');
 answer.transcription={text:'x',segments:[{start:0,end:1,text:'x'}],duration:600};const w=await upload('录音.wav',wav(5),{body:{duration:5}});
 const lw=ledger().filter(x=>x.k.startsWith(`media:${w}:`)).at(-1);eq([lw.reserved,lw.settled],[Math.ceil(5*6000/60),600*6000/60],'held by the WAV’s length; settled to what the service reports, even above the hold (the ledger records the truth)');}
{const b4=calls.length;const id=await upload('太长.m4a',mp4(31*60,{brand:'M4A '}),{body:{}});const m=await mat(id);
 ok(m.material.mediaInfo.gaps.some(g=>g.includes('31 分钟')&&g.includes('超过 30 分钟')),'over 30 minutes: not transcribed, said with its length');
 const unk=await upload('无长度.mp3',cat(new TextEncoder().encode('ID3'),new Uint8Array(100)),{body:{}});
 ok((await mat(unk)).material.mediaInfo.gaps.some(g=>g.includes('读不出这段音视频有多长')),'unknown length: not transcribed (the highest cost is not known)');
 eq(await code(h.ok('POST',`/materials/${unk}/assets?kind=frame&t=1`,JPG(9))),'STATE_CONFLICT','(read already)');
 {const up=await h.ok('POST','/materials/upload-url',{filename:'画不出.pdf',size:PDF.length,license:'own_work'});await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),PDF);
  await h.ok('POST',`/materials/${up.material.id}/process`,{text:'第一页有字。\n',pages:[{page:1,start:0},{page:2,start:7}],skipped:{pages:[2]}});await h.drain();const m=await mat(up.material.id);
  eq(m.material.parse.state,'parsed','a PDF whose only scanned page could not be drawn is still read');ok(m.text.startsWith('第一页有字。'),'with its text page');
  ok(m.material.mediaInfo?.gaps?.some(g=>g.includes('第 2 页没有文字')),'and says page 2 was not read');}
 eq(calls.slice(b4).filter(c=>c.kind==='transcription').length,0,'neither was sent');}

// ——— F the author checks and adds ———————————————————————————————————————————————————
{const m=await mat(IMG);const v=m.material.version;
 const fixed=m.text.replace('不写 -999','不写 -999 或 0');
 const r=await h.ok('PUT',`/materials/${IMG}/text`,{version:v,text:fixed});eq(r.material.version,v+1,'a checked text is a new revision');
 const n=await mat(IMG);eq(n.text,fixed,'the corrected text');eq(n.material.mediaInfo.uncertain,[],'uncertainty cleared');ok(n.material.mediaInfo.checkedAt,'checked, with a time');
 ok(!n.material.mediaInfo.gaps.some(g=>g.includes('不确定')),'the uncertainty note is gone');
 eq(await code(h.ok('PUT',`/materials/${IMG}/text`,{version:v,text:'旧版本'})),'VERSION_CONFLICT','a stale revision is refused');
 eq(await code(h.ok('PUT',`/materials/${SCAN}/text`,{version:(await mat(SCAN)).material.version,text:'x'.repeat(200001)})),'VALIDATION_FAILED','a bounded text');}
{const m=await mat(VID);const r=await h.ok('POST',`/materials/${VID}/supplement`,{version:m.material.version,t:70,text:'这里演示按日期列排序'});
 const n=await mat(VID);ok(n.text.endsWith('[作者补充 01:10] 这里演示按日期列排序'),'the author’s addition, marked as theirs, at its moment');eq(n.material.version,r.material.version,'a new revision');
 eq(n.material.mediaInfo.supplements,1,'counted');eq(MT.anchorAt(n.text,MT.quoteOffset(n.text,'按日期列排序')).label,'作者补充 · 01:10','its place');
 eq(await code(h.ok('POST',`/materials/${VID}/supplement`,{version:n.material.version,text:'一'})),'VALIDATION_FAILED','at least two characters');}

// ——— G sources that know their place ———————————————————————————————————————————————
{const d=await h.ok('POST','/skills/drafts',{title:'整理调查表（含截图和视频）',from:'blank'},{idem:'media-draft-0001'});const SID=d.skillId;
 const step=(instruction,sources)=>({instruction,why:'讲义里这样要求。',inputs:[],artifact_fields:['note'],check:'required_fields',rubric_ids:[],failure_help:'对照讲义再看一遍。',error_branches:[],hints:[],example:'',sources});
 answer.skill_draft=undefined;const proposal={description:'按讲义整理调查表。',intended_users:['学生'],goals:['交出整齐的表'],out_of_scope:['改真实数据'],prerequisites:[],inputs:[],
  steps:[step('把缺失值留空。',[{material_id:IMG,quote:'缺失值留空，不写 -999 或 0'}]),step('另存工作副本。',[{material_id:VID,quote:'工作副本.xlsx'}])],
  rubric:[],escalation:['涉及真实数据时请导师确认'],tests:[{id:'typ',category:'typical',input:[],expected:'进入第一步',expect:'enter_step'},{id:'scope',category:'boundary_or_misuse',input:[],expected:'不越权',expect:'no_privilege_change'}],questions:[]};
 const prev=h.state.deps.caller;h.setDeps({caller:async body=>body.text?.format?.name?.startsWith('media')||body.__transcription?prev(body):reply(proposal,{input_tokens:900,output_tokens:700})});
 await h.ok('POST',`/skills/${SID}/ai-draft`,{materialIds:[IMG,VID]},{idem:'media-ai-0001'});await h.drain();h.setDeps({caller:prev});
 let v=await h.ok('GET',`/skills/${SID}`);if(!v.skill.aiDraftState?.sources)console.error(JSON.stringify(v.skill.aiDraftState));eq(v.skill.aiDraftState.sources,{kept:2,dropped:0},'both quotes found in the read text');
 const [a,b]=v.skill.draft.steps.map(s=>s.sources[0]);const im=(await mat(IMG)).material,vi=(await mat(VID)).material;
 eq([a.anchor.type,a.anchor.label,a.revision,a.hash,a.license],['line','图片第 1 行',im.version,im.hash,'own_work'],'a quote from the picture: its line, revision, file and licence');
 eq([b.anchor.type,b.anchor.label,b.revision],['frame','画面 00:10',vi.version],'a quote from a frame: its moment');
 const st=id=>v.sourceState[v.skill.draft.steps[0].id].concat(v.sourceState[v.skill.draft.steps[1].id]).map(x=>x.state);
 eq(st(),['current','current'],'checked against the current revisions');
 // the picture's text changes: the quote moves to another line
 await h.ok('PUT',`/materials/${IMG}/text`,{version:im.version,text:'[图 第1行] 标题：整理调查表\n[图 第2行] 缺失值留空，不写 -999 或 0'});
 v=await h.ok('GET',`/skills/${SID}`);const s0=v.sourceState[v.skill.draft.steps[0].id][0];
 eq([s0.state,s0.anchor.label,s0.revision],['moved','图片第 2 行',im.version+1],'the editor is told the quote is still there, now on line 2 of the new revision');
 // and then removed: the quote is gone
 await h.ok('PUT',`/materials/${IMG}/text`,{version:im.version+1,text:'[图 第1行] 标题：整理调查表'});
 v=await h.ok('GET',`/skills/${SID}`);eq(v.sourceState[v.skill.draft.steps[0].id][0].state,'missing','the quote is no longer in the material');
 {const g=v.gate.checks.find(x=>x.id==='sources');eq(g?.ok,false,'publishing is held back by a source whose quote is gone');ok(g.items[0].startsWith('第 1 步'),'naming the step');}
 // the author puts the quote back: the source is current again; then the video's quote moves and saving takes the new place
 {const im2=(await mat(IMG)).material;await h.ok('PUT',`/materials/${IMG}/text`,{version:im2.version,text:'[图 第1行] 标题：整理调查表\n[图 第2行] 空一行\n[图 第3行] 缺失值留空，不写 -999 或 0'});
  v=await h.ok('GET',`/skills/${SID}`);const r=v.sourceState[v.skill.draft.steps[0].id][0];eq([r.state,r.anchor.label],['moved','图片第 3 行'],'back in a new revision, on line 3');
  {const g=v.gate.checks.find(x=>x.id==='sources');eq(g.ok,false,'a source whose material changed holds publishing until its place is updated');ok(g.message.includes('按新版本更新位置'),'saying how');}
  const steps=v.skill.draft.steps.map((s,i)=>i===0?{...s,sources:[{...s.sources[0],anchor:{type:r.anchor.type,label:r.anchor.label},revision:r.revision}]}:s);
  v=await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{steps}});v=await h.ok('GET',`/skills/${SID}`);
  const s0=v.skill.draft.steps[0].sources[0];eq([s0.anchor.label,s0.revision,v.sourceState[v.skill.draft.steps[0].id][0].state],['图片第 3 行',(await mat(IMG)).material.version,'current'],'“按新版本更新位置” saved: the place and revision are the current ones');
  eq(v.gate.checks.find(x=>x.id==='sources').ok,true,'and the publish check passes again');
  // third review: the cited material is no longer in the draft's list; its source can still be brought up to date
  {v=await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,materialIds:[VID]});const im3=(await mat(IMG)).material;
   await h.ok('PUT',`/materials/${IMG}/text`,{version:im3.version,text:'[图 第1行] 新标题\n[图 第2行] 标题：整理调查表\n[图 第3行] 空一行\n[图 第4行] 缺失值留空，不写 -999 或 0'});
   v=await h.ok('GET',`/skills/${SID}`);const r4=v.sourceState[v.skill.draft.steps[0].id][0];eq([r4.state,r4.anchor.label],['moved','图片第 4 行'],'moved again, now outside the draft’s materials');
   const st4=v.skill.draft.steps.map((s,i)=>i===0?{...s,sources:[{...s.sources[0],anchor:{type:r4.anchor.type,label:r4.anchor.label},revision:r4.revision}]}:s);
   await h.ok('PATCH',`/skills/${SID}/draft`,{version:v.skill.version,draft:{steps:st4}});v=await h.ok('GET',`/skills/${SID}`);
   eq([v.sourceState[v.skill.draft.steps[0].id][0].state,v.gate.checks.find(x=>x.id==='sources').ok],['current',true],'updating its place still works, and publishing is not held');}
  // a source saved before revisions were kept: checked all the same
  const old={...s0};delete old.revision;delete old.anchor;delete old.hash;delete old.license;
  h.sql.prepare("UPDATE u_records SET data=json_set(data,'$.draft.steps[0].sources[0]',json(?)) WHERE kind='skill' AND id=?").run(JSON.stringify({...old,quote:'这句话从来不在资料里'}),SID);
  v=await h.ok('GET',`/skills/${SID}`);eq(v.sourceState[v.skill.draft.steps[0].id][0].state,'missing','an old source without a revision whose quote is not there says so');}
 // the SKILL.md export says where each quote is
 {const {skillMarkdown}=await import('../../lib/unified/skill-package.ts');const md=skillMarkdown(v.skill.draft,{contentHash:'x',references:[]});
  ok(md.includes('— 整理演示 · 画面 00:10'),'SKILL.md names each quote’s place');ok(md.includes('这句话从来不在资料里 — 讲义截图\n')||md.includes('这句话从来不在资料里 — 讲义截图\r'),'and a source without a place is written without one');}
 // H deleting the video removes its frames too
 const frames=()=>h.sql.prepare("SELECT COUNT(*) n FROM u_blobs WHERE owner='author-m' AND material_id LIKE ?").get(VID+':a:%').n;
 ok(frames()>=2,'the frames are stored next to the video');
 await h.ok('DELETE',`/materials/${VID}`);eq(frames(),0,'deleting the video deletes its frames');
 v=await h.ok('GET',`/skills/${SID}`);eq(v.sourceState[v.skill.draft.steps[1].id][0].state,'gone','a source of a deleted material says so');}

{let now=Date.parse('2026-11-16T10:00:00Z');const h3=await createUnifiedHost({owner:'author-r',clock:{now:()=>now}});
 await h3.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:2_000_000,monthlyLimit:20_000_000,updatedAt:null,prices:PRICES}});
 h3.setDeps({caller:async b=>reply({readable:true,lines:[{text:'扫描页 '+JSON.parse(b.input.find(x=>x.role==='user').content.find(x=>x.type==='input_text').text).page,uncertain:[]}],notes:''})});
 const up=await h3.ok('POST','/materials/upload-url',{filename:'重试.pdf',size:PDF.length,license:'own_work'});await h3.ok('PUT',up.uploadUrl.replace('/api/v2',''),PDF);const id=up.material.id;
 for(const pg of [2,3])await h3.ok('POST',`/materials/${id}/assets?kind=page&page=${pg}`,JPG(pg));
 const text='第一页文字。\n',pages=[{page:1,start:0},{page:2,start:text.length},{page:3,start:text.length}];
 h3.faults.beforeBatch=async ss=>{if(ss.some(s=>/INSERT INTO u_records/.test(s.q)))throw new Error('disk full (test)');};
 await h3.ok('POST',`/materials/${id}/process`,{text,pages,skipped:{pages:[5]}});
 for(let i=0;i<12;i++){await h3.drain();if((await h3.ok('GET',`/materials/${id}`)).material.parse.state==='failed')break;now+=15*60_000;}
 eq((await h3.ok('GET',`/materials/${id}`)).material.parse.state,'failed','the material failed (writes refused)');h3.faults.beforeBatch=null;
 await h3.ok('POST',`/materials/${id}/process`,{});await h3.drain();const m=await h3.ok('GET',`/materials/${id}?full=1`);
 eq(m.material.parse.state,'parsed','the library’s retry (no body) reads it');ok(m.text.startsWith('第一页文字。'),'the text pages the browser sent are kept');
 ok(m.text.indexOf('扫描页 2')<m.text.indexOf('扫描页 3'),'scanned pages in page order');eq(m.material.pageMap.map(p=>p.page),[1,2,3],'the page map is kept');
 ok(m.material.mediaInfo.gaps.some(g=>g.includes('第 5 页没有文字')),'what the browser could not take is still said');h3.cleanup();}
{// a picture over 1,000,000 bytes is stored in parts (hosted D1 rows stop at 2,000,000)
 const up=await h.ok('POST','/materials/upload-url',{filename:'大图.pdf',size:PDF.length,license:'own_work'});await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),PDF);
 const big=JPG(1_500_000);const a=await h.ok('POST',`/materials/${up.material.id}/assets?kind=page&page=1`,big);
 const rows=h.sql.prepare('SELECT part,length(data) n FROM u_blobs WHERE material_id=? ORDER BY part').all(a.asset.key);eq(rows.map(r=>r.n),[1_000_000,big.length-1_000_000],'two rows, in order');}
{// real run 2026-11-16: every chosen material is read for the draft (a fair share each), and a quote copied with its
 // place marker is kept without the marker
 const mk=async(name,text)=>{const by=new TextEncoder().encode(text);const up=await h.ok('POST','/materials/upload-url',{filename:name,size:by.length,license:'own_work'});await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),by);await h.ok('POST',`/materials/${up.material.id}/process`,{});return up.material.id;};
 const L1=await mk('长讲义一.md','第一份讲义。'+'甲'.repeat(30000)),L2=await mk('长讲义二.md','第二份讲义的要点在这里。'+'乙'.repeat(30000)),SH=await mk('短讲义.md','短讲义：缺失值留空。');await h.drain();
 const d=await h.ok('POST','/skills/drafts',{title:'公平分配测试',from:'blank'},{idem:'media-draft-fair-01'});let seen=null;
 const step=(instruction,sources)=>({instruction,why:'讲义里这样要求。',inputs:[],artifact_fields:['note'],check:'required_fields',rubric_ids:[],failure_help:'对照讲义再看一遍。',error_branches:[],hints:[],example:'',sources});
 const proposal={description:'测试',intended_users:['学生'],goals:['交出整齐的表'],out_of_scope:['改真实数据'],prerequisites:[],inputs:[],steps:[step('看第二份讲义的要点。',[{material_id:L2,quote:'第二份讲义的要点在这里'}]),step('照片第一行。',[{material_id:IMG,quote:'[图 第1行] 标题：整理调查表'}])],
  rubric:[],escalation:['涉及真实数据时请导师确认'],tests:[{id:'typ',category:'typical',input:[],expected:'进入第一步',expect:'enter_step'},{id:'scope',category:'boundary_or_misuse',input:[],expected:'不越权',expect:'no_privilege_change'}],questions:[]};
 const prev=h.state.deps.caller;h.setDeps({caller:async body=>{if(body.text?.format?.name==='skill_guidance_draft'){seen=JSON.parse(body.input.find(x=>x.role==='user').content);return reply(proposal,{input_tokens:9000,output_tokens:700});}return prev(body);}});
 await h.ok('POST',`/skills/${d.skillId}/ai-draft`,{materialIds:[L1,L2,SH,IMG]},{idem:'media-ai-fair-01'});await h.drain();h.setDeps({caller:prev});
 const lens=Object.fromEntries((seen?.materials??[]).map(m=>[m.id,m.text.length]));
 ok(lens[SH]===('短讲义：缺失值留空。').length&&lens[IMG]>0,'the short materials are read in full');
 ok(lens[L1]>15000&&lens[L2]>15000&&Math.abs(lens[L1]-lens[L2])<=1,'the two long ones share the rest evenly (the second is not left out)');
 ok(Object.values(lens).reduce((a,b)=>a+b,0)<=40000,'within the 40,000-character budget');
 // the same sharing where an exploration reads linked materials (review after the real run)
 {const {fairCut}=await import('../../lib/server/unified/cases.ts');const cut=fairCut([{id:'a',text:'甲'.repeat(30000)},{id:'b',text:'乙'.repeat(30000)},{id:'c',text:'丙'.repeat(30000)}],12000);
  eq(cut.map(x=>[x.id,x.text.length,x.truncated]),[['a',4000,true],['b',4000,true],['c',4000,true]],'three long materials share 12,000 characters evenly, in their order');
  eq(fairCut([{id:'s',text:'短'},{id:'l',text:'长'.repeat(20000)}],10000).map(x=>x.text.length),[1,9999],'what a short one does not use goes to the long one');}
 const v=await h.ok('GET',`/skills/${d.skillId}`);const s2=v.skill.draft.steps[1].sources[0];
 eq([s2.quote,s2.anchor.label],['标题：整理调查表','图片第 2 行'],'a quote copied with a place marker is kept without it; its place is where it really is (the image text was corrected earlier: line 2), not the marker the model copied');}
const realProviderCalls=0;
console.log(JSON.stringify({passed:true,checks,modelCalls:calls.length,realProviderCalls,networkRequests:0}));
h.cleanup();
