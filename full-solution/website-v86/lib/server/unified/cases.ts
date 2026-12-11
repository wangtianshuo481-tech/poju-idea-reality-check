// 事项与资料 (2026-11-12): matters (cases) shared by the three modules, profile facts, per-matter consent, frozen
// snapshots of what a task may use, and the material library (original file, extracted text, page and offset).
// A matter only reads materials and facts the person linked to it; global facts are reusable but sensitive ones never
// join a task by default. Retrieval narrows to permitted chunks first, then ranks. Deleting a material removes its file,
// its chunks and its links at once; frozen snapshots keep only its title and hash.
import {z} from 'zod';
import {type Ctx,type Rec,get,need,list,commit,at,uid,sha256,audit,auditTrail,replayOp} from './db';
import {addRoutes,parse,Raw} from './api';
import {registerJob,enqueueStmt} from './jobs';
import {uFail,UnifiedError} from '../../unified/errors';
import {KIND,MATERIAL_LICENSES,PRODUCT_KEYS,type CaseData,type FactData,type ConsentData,type SnapshotData,type MaterialData,type ChunkData} from '../../unified/domain';
import {chunkMaterial} from '../../unified/methods';
import {fetchSource} from './providers';
import {htmlMain,subtitleText,looksLikeSubtitle,videoHost,rawGithubFile} from '../../unified/source-import';
import {checkUrl} from '../../unified/url-guard';
import {MEDIA_LIMITS,mediaKindOf,emptyMedia} from './media';
import {pageCursor,readPageCursor} from './workspace-pages';

const s=(n:number)=>z.string().trim().max(n);
const caseCreate=z.object({title:s(120).min(1),goal:s(2000).default('')}).strict();
const casePatch=z.object({version:z.number().int().positive(),title:s(120).min(1).optional(),goal:s(2000).optional(),status:z.enum(['active','paused','done','archived']).optional()}).strict();
const factCreate=z.object({text:s(600).min(1),kind:z.enum(['fact','preference','constraint','inference','unknown','self_judgment']),sensitive:z.boolean().default(false),scope:z.enum(['global','case']).default('global'),caseIds:z.array(s(100)).max(20).default([]),source:z.object({type:z.enum(['user','material','none']),materialId:s(100).optional(),quote:s(600).optional(),location:s(80).optional()}).strict().default({type:'user'})}).strict();
const factPatch=z.object({version:z.number().int().positive(),text:s(600).min(1).optional(),kind:z.enum(['fact','preference','constraint','inference','unknown','self_judgment']).optional(),sensitive:z.boolean().optional(),confirm:z.boolean().optional(),scope:z.enum(['global','case']).optional(),caseIds:z.array(s(100)).max(20).optional()}).strict();

// ——— cases ————————————————————————————————————————————————————————
export async function caseSummary(c:Ctx,r:Rec<CaseData>){return{id:r.id,version:r.version,...r.data,createdAt:r.createdAt,updatedAt:r.updatedAt,demo:r.demo};}
async function createCase(c:Ctx,body:unknown,op:any){
 const p=parse(caseCreate,body);
 const res=await commit(c,{create:[{kind:KIND.case,data:{title:p.title,goal:p.goal,status:'active',createdFrom:null} satisfies CaseData,state:'active'}],op,audit:[{action:'case.create',kind:KIND.case,id:'(new)'}]},({created})=>({case:{id:created[0].id,version:1,...created[0].data}}));
 return res.replayed?res.response:{case:{id:res.created[0].id,version:1,...res.created[0].data}};
}
/** Everything a matter is using: linked materials and facts (with consent dates), and global facts not yet linked. */
export async function caseContext(c:Ctx,caseId:string){
 const cs=await need<CaseData>(c,KIND.case,caseId,'这个事项');
 const consents=(await list<ConsentData>(c,KIND.consent,{parentId:caseId,limit:500})).filter(x=>!x.data.revokedAt);
 const materials:any[]=[],facts:any[]=[];
 for(const k of consents){
  if(k.data.objectKind==='material'){const m=await get<MaterialData>(c,KIND.material,k.data.objectId);if(m)materials.push({id:m.id,title:m.data.title,license:m.data.license,parse:m.data.parse,consentId:k.id,purpose:k.data.purpose,grantedAt:k.data.grantedAt});}
  else{const f=await get<FactData>(c,KIND.fact,k.data.objectId);if(f)facts.push({id:f.id,...f.data,consentId:k.id,grantedAt:k.data.grantedAt});}
 }
 const own=(await list<FactData>(c,KIND.fact,{limit:500})).filter(f=>f.data.scope==='case'&&f.data.caseIds.includes(caseId)&&!facts.some(x=>x.id===f.id)).map(f=>({id:f.id,...f.data,consentId:null,grantedAt:f.createdAt}));
 return{case:await caseSummary(c,cs),materials,facts:[...facts,...own]};
}
/** Link a material or fact to a matter for a stated purpose (explicit consent). */
export async function link(c:Ctx,caseId:string,body:unknown){
 const p=parse(z.object({objectKind:z.enum(['material','profile_fact']),objectId:s(100).min(1),purpose:s(200).min(1)}).strict(),body);
 await need(c,KIND.case,caseId,'这个事项');await need(c,p.objectKind==='material'?KIND.material:KIND.fact,p.objectId,p.objectKind==='material'?'这份资料':'这条资料');
 const existing=(await list<ConsentData>(c,KIND.consent,{parentId:caseId,limit:500})).find(x=>x.data.objectId===p.objectId&&!x.data.revokedAt);
 if(existing)return{consent:{id:existing.id,...existing.data}};
 const data:ConsentData={objectKind:p.objectKind,objectId:p.objectId,caseId,purpose:p.purpose,grantedAt:at(c),revokedAt:null};
 const r=await commit(c,{create:[{kind:KIND.consent,parentId:caseId,caseId,data}],audit:[{action:'consent.grant',kind:p.objectKind,id:p.objectId,meta:{caseId,purpose:p.purpose}}]});
 return{consent:{id:(r as any).created[0].id,...data}};
}
export async function unlink(c:Ctx,caseId:string,consentId:string){
 const k=await need<ConsentData>(c,KIND.consent,consentId,'这项授权');if(k.parentId!==caseId)uFail('NOT_FOUND','这项授权不存在，或不属于当前账户。');
 if(k.data.revokedAt)return{consent:{id:k.id,...k.data}};
 await commit(c,{change:[{rec:k,data:{...k.data,revokedAt:at(c)}}],audit:[{action:'consent.revoke',kind:k.data.objectKind,id:k.data.objectId,meta:{caseId}}]});
 return{consent:{id:k.id,...k.data,revokedAt:at(c)}};
}
/** Freeze what a task may use: linked, non-deleted materials and the chosen facts. Sensitive global facts only when
 *  explicitly linked to this matter. The hash makes silent drift visible. */
export async function makeSnapshot(c:Ctx,caseId:string,purpose:string,factIds?:string[]){
 const ctx=await caseContext(c,caseId);
 const facts=ctx.facts.filter((f:any)=>factIds?factIds.includes(f.id):true).map((f:any)=>({id:f.id,text:f.text,kind:f.kind,confirmed:!!f.confirmedAt}));
 const materials=ctx.materials.filter((m:any)=>m.parse.state==='parsed').map((m:any)=>m);
 const mats:SnapshotData['materials']=[];
 for(const m of materials){const r=await get<MaterialData>(c,KIND.material,m.id);if(r)mats.push({id:r.id,title:r.data.title,hash:r.data.hash??'',chars:r.data.parse.chars??0});}
 const body={caseId,purpose,facts,materials:mats};const hash=await sha256(body);
 const data:SnapshotData={...body,hash};
 const r=await commit(c,{create:[{kind:KIND.snapshot,parentId:caseId,caseId,data}]});
 return{id:(r as any).created[0].id as string,...data};
}

// ——— facts ————————————————————————————————————————————————————————
async function createFact(c:Ctx,body:unknown){
 const p=parse(factCreate,body);
 for(const id of p.caseIds)await need(c,KIND.case,id,'这个事项');
 if(p.source.type==='material'&&p.source.materialId)await need(c,KIND.material,p.source.materialId,'这份资料');
 const data:FactData={text:p.text,kind:p.kind,source:p.source,confirmedAt:at(c),sensitive:p.sensitive,scope:p.scope,caseIds:p.caseIds,constraint:null};
 const r=await commit(c,{create:[{kind:KIND.fact,data,state:p.kind}]});
 return{fact:{id:(r as any).created[0].id,version:1,...data}};
}
async function patchFact(c:Ctx,id:string,body:unknown){
 const p=parse(factPatch,body);const f=await need<FactData>(c,KIND.fact,id,'这条资料');
 if(f.version!==p.version)uFail('VERSION_CONFLICT','这条资料已经有新的变化，请刷新后再改；你的输入还在。');
 const d={...f.data,...(p.text!==undefined?{text:p.text}:{}),...(p.kind?{kind:p.kind}:{}),...(p.sensitive!==undefined?{sensitive:p.sensitive}:{}),...(p.scope?{scope:p.scope}:{}),...(p.caseIds?{caseIds:p.caseIds}:{}),...(p.confirm?{confirmedAt:at(c)}:{})};
 const r=await commit(c,{change:[{rec:f,data:d,state:d.kind}]});return{fact:{id,version:(r as any).changed[0].version,...d}};
}

// ——— materials ————————————————————————————————————————————————————
export const MATERIAL_LIMITS={bytes:8*1024*1024,chars:200_000,part:1_000_000};
const ascii=(b:Uint8Array,from:number,to:number)=>String.fromCharCode(...b.subarray(from,to));
const TYPES:Record<string,{mime:string;ext:RegExp;magic?:number[];check?:(b:Uint8Array)=>boolean}>={
 pdf:{mime:'application/pdf',ext:/\.pdf$/i,magic:[0x25,0x50,0x44,0x46]},docx:{mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',ext:/\.docx$/i,magic:[0x50,0x4b,0x03,0x04]},
 txt:{mime:'text/plain',ext:/\.txt$/i},md:{mime:'text/markdown',ext:/\.(md|markdown)$/i},csv:{mime:'text/csv',ext:/\.csv$/i},json:{mime:'application/json',ext:/\.json$/i},
 // 2026-11-12 (续八): subtitle files of teaching videos and saved web pages; the server reads their text itself.
 srt:{mime:'application/x-subrip',ext:/\.srt$/i},vtt:{mime:'text/vtt',ext:/\.vtt$/i},html:{mime:'text/html',ext:/\.html?$/i},
 // 2026-11-16 (v3 spec/02 §3): pictures (read by OCR), video and audio (subtitles, transcript, frames)
 png:{mime:'image/png',ext:/\.png$/i,magic:[0x89,0x50,0x4E,0x47]},jpg:{mime:'image/jpeg',ext:/\.jpe?g$/i,magic:[0xFF,0xD8,0xFF]},
 webp:{mime:'image/webp',ext:/\.webp$/i,check:b=>ascii(b,0,4)==='RIFF'&&ascii(b,8,12)==='WEBP'},
 mp4:{mime:'video/mp4',ext:/\.(mp4|m4v)$/i,check:b=>ascii(b,4,8)==='ftyp'},mov:{mime:'video/quicktime',ext:/\.mov$/i,check:b=>ascii(b,4,8)==='ftyp'||ascii(b,4,8)==='moov'||ascii(b,4,8)==='wide'},
 webm:{mime:'video/webm',ext:/\.webm$/i,magic:[0x1A,0x45,0xDF,0xA3]},
 m4a:{mime:'audio/mp4',ext:/\.m4a$/i,check:b=>ascii(b,4,8)==='ftyp'},mp3:{mime:'audio/mpeg',ext:/\.mp3$/i,check:b=>ascii(b,0,3)==='ID3'||(b[0]===0xFF&&(b[1]&0xE0)===0xE0)},
 wav:{mime:'audio/wav',ext:/\.wav$/i,check:b=>ascii(b,0,4)==='RIFF'&&ascii(b,8,12)==='WAVE'},
};
const limitOf=(mime:string)=>/^(video|audio)\//.test(mime)?MEDIA_LIMITS.mediaBytes:MATERIAL_LIMITS.bytes;
const SUBTITLE_MIME=new Set(['application/x-subrip','text/vtt']);
/** Text of an original the server reads itself: a page by its main text, subtitles by what is said, the rest as is. */
function textOf(mime:string,bytes:Uint8Array):{text:string;media:MaterialData['media']}{
 const raw=new TextDecoder().decode(bytes);
 if(mime==='text/html'){const h=htmlMain(raw);return{text:(h.title?h.title+'\n\n':'')+h.text,media:null};}
 if(SUBTITLE_MIME.has(mime)){const st=subtitleText(raw);if(!st.cues)uFail('INVALID_FILE','没有在字幕文件里找到时间轴和文字。');return{text:st.text,media:{kind:'subtitles',cues:st.cues,duration:st.duration}};}
 return{text:raw,media:null};
}
function fileType(name:string){return Object.entries(TYPES).find(([,t])=>t.ext.test(name));}
async function uploadUrl(c:Ctx,body:unknown,op:any){
 const p=parse(z.object({filename:s(200).min(1),size:z.number().int().positive(),license:z.enum(MATERIAL_LICENSES).default('own_work'),product:z.enum(PRODUCT_KEYS).optional()}).strict(),body);
 const t=fileType(p.filename);if(!t)uFail('INVALID_FILE','只接受 PDF、Word（.docx）、txt、md、csv、json、字幕（.srt、.vtt）、网页（.html）、图片（.png、.jpg、.webp）、视频（.mp4、.mov、.webm）和音频（.m4a、.mp3、.wav）文件。');
 if(p.size>limitOf(t[1].mime))uFail('INVALID_FILE',`文件超过 ${limitOf(t[1].mime)/1024/1024} MiB 上限。`);
 const token=uid()+uid().slice(0,8),expires=new Date((c.now?c.now():Date.now())+10*60_000).toISOString();
 const material:MaterialData={title:p.filename.replace(/\.[^.]+$/,''),mime:t[1].mime,size:p.size,hash:null,license:p.license,...(p.product?{origin:p.product}:{}),parse:{state:'awaiting_upload',error:null,pages:null,chars:null,language:null,truncated:false}};
 const mid=uid();
 const r=await commit(c,{create:[{kind:KIND.material,id:mid,data:material,state:'awaiting_upload'},{kind:KIND.upload,id:token,data:{materialId:mid,expires,ext:t[0],size:p.size}}],op,audit:[{action:'material.create',kind:KIND.material,id:mid,meta:{size:p.size,license:p.license}}]},()=>({material:{id:mid,...material},uploadUrl:`/api/v2/uploads/${token}`,expiresAt:expires}));
 if(r.replayed)return r.response;
 return{material:{id:mid,...material},uploadUrl:`/api/v2/uploads/${token}`,expiresAt:expires};
}
async function receiveUpload(c:Ctx,token:string,raw:Uint8Array|null){
 const up=await need<{materialId:string;expires:string;ext:string;size:number;usedAt?:string}>(c,KIND.upload,token,'这个上传地址');
 if(!up.data.usedAt&&Date.parse(up.data.expires)<(c.now?c.now():Date.now()))uFail('INVALID_FILE','上传地址已过期，请重新选择文件。');
 const bytes=raw??new Uint8Array();if(!bytes.length)uFail('INVALID_FILE','没有收到文件内容。');
 const t=TYPES[up.data.ext];
 if(bytes.length>limitOf(t.mime)||bytes.length!==up.data.size)uFail('INVALID_FILE','收到的文件大小和申请时不一致。');
 if((t.magic&&!t.magic.every((b,i)=>bytes[i]===b))||(t.check&&!t.check(bytes)))uFail('INVALID_FILE','文件内容和扩展名不符。');
 if(!t.magic&&!t.check){try{new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,Math.min(bytes.length,65536)),{stream:bytes.length>65536});}catch{uFail('INVALID_FILE','文本文件不是 UTF-8 编码。');}}
 const m=await need<MaterialData>(c,KIND.material,up.data.materialId,'这份资料');
 const hash=await bytesHash(bytes);
 // The upload may have committed while its response was lost. A byte-for-byte replay acknowledges the original
 // upload, even after parsing; it must never reset parsing, insert blobs twice, or accept different bytes.
 const answer={material:{id:m.id,hash,state:'uploaded'}};
 if(up.data.usedAt){if(m.data.hash!==hash)uFail('STATE_CONFLICT','这个上传地址已经保存了另一个文件，请重新添加资料。');return answer;}
 const parts:((g:string,gv:unknown[])=>any)[]=[];
 for(let i=0,n=0;i<bytes.length;i+=MATERIAL_LIMITS.part,n++){const chunk=bytes.slice(i,i+MATERIAL_LIMITS.part);parts.push((g,gv)=>c.db.prepare(`INSERT INTO u_blobs(owner,material_id,part,data) SELECT ?,?,?,? WHERE ${g}`).bind(c.owner,m.id,n,chunk,...gv));}
 try{await commit(c,{change:[{rec:m,data:{...m.data,hash,size:bytes.length,parse:{...m.data.parse,state:'uploaded'}},state:'uploaded'},{rec:up,data:{...up.data,usedAt:at(c)}}],extra:parts,audit:[{action:'material.upload',kind:KIND.material,id:m.id,meta:{bytes:bytes.length,hash}}]});}
 catch(error){
  if(error instanceof UnifiedError&&error.code==='VERSION_CONFLICT'){
   const savedUp=await get<typeof up.data>(c,KIND.upload,token),saved=await get<MaterialData>(c,KIND.material,m.id);
   if(savedUp?.data.usedAt&&saved?.data.hash===hash)return answer;
  }
  throw error;
 }
 return answer;
}
async function bytesHash(b:Uint8Array){const d=await crypto.subtle.digest('SHA-256',b as BufferSource);return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,'0')).join('');}
/** Text arrives from the page for PDF / Word (extracted in the browser, with page starts); txt/md/csv/json are read here.
 *  Either way a job splits it into located chunks, so parsing never blocks the request. */
async function processMaterial(c:Ctx,id:string,body:unknown,op:any){
 const p=parse(z.object({text:z.string().max(MATERIAL_LIMITS.chars*2).optional(),pages:z.array(z.object({page:z.number().int().positive(),start:z.number().int().nonnegative()}).strict()).max(2000).optional(),language:s(20).optional(),truncated:z.boolean().optional(),duration:z.number().positive().max(24*3600).optional(),subtitles:z.string().max(400000).optional(),
  /** pages and frames the browser could not take (2026-11-16 review), said on the material */skipped:z.object({pages:z.array(z.number().int().positive()).max(2000).optional(),frames:z.number().int().min(0).max(1000).optional()}).strict().optional()}).strict(),body??{});
 const m=await need<MaterialData>(c,KIND.material,id,'这份资料');
 if(m.data.parse.state==='awaiting_upload')uFail('STATE_CONFLICT','文件还没有上传完成。');
 if(['queued','parsing'].includes(m.data.parse.state)){
  // A twin of the same idempotent request gets the first request's answer (with its job id), not a shorter one.
  if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return again.response;}
  return{material:{id,...m.data}};
 }
 // 2026-11-16: an image, video or audio, or a PDF with scanned pages, is read by the media job
 // a PDF whose text-less pages the browser could not turn into pictures goes the same way, so the gap is said
 const mk=mediaKindOf(m.data.mime);const scanned=m.data.mime==='application/pdf'&&((m.data.mediaInfo?.assets??[]).some(x=>x.kind==='page')||!!p.skipped?.pages?.length);
 if(mk||scanned){
  if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return again.response;}
  if(m.data.parse.state!=='uploaded'&&m.data.parse.state!=='failed')uFail('STATE_CONFLICT','这份资料已经在读取或读完了。');
  const kind=scanned?'scan' as const:mk!;
  // 2026-11-16 review: a retry (the library's button sends nothing) reads with what the browser sent the first time:
  // the text pages, the page map, the subtitles, what it could not take
  const sent=p.text!==undefined||p.pages!==undefined||p.subtitles!==undefined||p.duration!==undefined||p.skipped!==undefined;
  const prev=!sent&&m.data.parse.state==='failed'?await c.db.prepare("SELECT checkpoint FROM u_jobs WHERE owner=? AND kind='material.media' AND target_id=? ORDER BY created_at DESC LIMIT 1").bind(c.owner,id).first<{checkpoint:string}>():null;
  const was=prev?(()=>{try{return JSON.parse(prev.checkpoint) as Record<string,unknown>;}catch{return{};}})():{};
  const input=prev?{text:(was.text as string|null)??null,pages:(was.pages as {page:number;start:number}[])??[],subtitles:(was.subtitles as string|null)??null,reported:(was.reported as number|null)??null,language:(was.language as string|null)??null,skipped:(was.skipped as {pages?:number[];frames?:number}|null)??null,truncated:!!was.truncated}
   :{text:p.text!==undefined?p.text.slice(0,MATERIAL_LIMITS.chars):null,pages:p.pages??[],subtitles:p.subtitles??null,reported:p.duration??null,language:p.language??null,skipped:p.skipped??null,truncated:!!p.truncated||(p.text??'').length>MATERIAL_LIMITS.chars};
  const job=enqueueStmt(c,{kind:'material.media',targetId:id,idempotencyKey:'media:'+id+':'+m.version,checkpoint:{kind,...input}});
  const data={...m.data,mediaInfo:m.data.mediaInfo??emptyMedia(kind),parse:{...m.data.parse,state:'queued' as const,error:null}};
  const r=await commit(c,{change:[{rec:m,data,state:'queued'}],extra:[job.stmt],op},()=>({material:{id,...data},jobId:job.id}));
  return r.replayed?r.response:{material:{id,...data},jobId:job.id};
 }
 const binary=m.data.mime==='application/pdf'||m.data.mime.includes('wordprocessingml');
 if(binary&&!p.text)uFail('REQUIRES_USER_INPUT','PDF 和 Word 的文字在浏览器里读取。请在资料页重新选择这个文件。');
 const job=enqueueStmt(c,{kind:'material.parse',targetId:id,idempotencyKey:'parse:'+id+':'+m.version,checkpoint:{text:p.text??null,pages:p.pages??[],language:p.language??null,truncated:!!p.truncated}});
 const data={...m.data,parse:{...m.data.parse,state:'queued' as const,error:null}};
 const r=await commit(c,{change:[{rec:m,data,state:'queued'}],extra:[job.stmt],op},()=>({material:{id,...data},jobId:job.id}));
 return r.replayed?r.response:{material:{id,...data},jobId:job.id};
}
async function readOriginal(c:Ctx,id:string):Promise<Uint8Array>{
 const rows=(await c.db.prepare('SELECT part,data FROM u_blobs WHERE owner=? AND material_id=? ORDER BY part').bind(c.owner,id).all<{part:number;data:ArrayBuffer|Uint8Array}>()).results;
 const parts=rows.map(r=>r.data instanceof Uint8Array?r.data:new Uint8Array(r.data as ArrayBuffer));const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return out;
}
registerJob('material.parse',{
 async slice(c,job,t){
  const m=await get<MaterialData>(c,KIND.material,job.target_id);if(!m)return{done:true,outcome:'cancelled'};
  const cp=t.checkpoint as {text:string|null;pages:{page:number;start:number}[];language:string|null;truncated:boolean};
  let text=cp.text;let media:MaterialData['media']=null;
  if(text===null){const x=textOf(m.data.mime,await readOriginal(c,m.id));text=x.text;media=x.media;}
  const truncated=cp.truncated||text.length>MATERIAL_LIMITS.chars;text=text.slice(0,MATERIAL_LIMITS.chars);
  const chunks=chunkMaterial(m.id,text,cp.pages);
  const old=await list<ChunkData>(c,KIND.chunk,{parentId:m.id,limit:2000});
  const signals=chunks.reduce((n,x)=>n+x.signals.length,0);
  await commit(c,{
   change:[{rec:m,data:{...m.data,...(media?{media}:{}),pageMap:cp.pages.length?[...cp.pages].sort((a,b)=>a.start-b.start):null,parse:{state:'parsed',error:null,pages:cp.pages.length||null,chars:text.length,language:cp.language,truncated}},state:'parsed'},...old.map(o=>({rec:o,deleted:true}))],
   create:chunks.map(x=>({kind:KIND.chunk,id:m.id+'-'+m.version+'-'+x.index,parentId:m.id,data:x satisfies ChunkData})),
   audit:[{action:'material.parsed',kind:KIND.material,id:m.id,meta:{chunks:chunks.length,instructionSignals:signals,truncated}}],
  });
  return{done:true};
 },
 async failed(c,job,err){const m=await get<MaterialData>(c,KIND.material,job.target_id);if(m)await commit(c,{change:[{rec:m,data:{...m.data,parse:{...m.data.parse,state:'failed',error:err.message}},state:'failed'}]});},
});
async function downloadUrl(c:Ctx,id:string){
 const m=await need<MaterialData>(c,KIND.material,id,'这份资料');if(!m.data.hash)uFail('STATE_CONFLICT','这份资料还没有原文件。');
 // Restored from an export file: text and chunks came back, the original bytes did not.
 if(!await c.db.prepare('SELECT 1 x FROM u_blobs WHERE owner=? AND material_id=? LIMIT 1').bind(c.owner,id).first())uFail('STATE_CONFLICT','这份资料的原文件不在这个账户里（导入时只带回了文字），请重新上传原文件。');
 const token=uid()+uid().slice(0,8),expires=new Date((c.now?c.now():Date.now())+60_000).toISOString();
 await commit(c,{create:[{kind:KIND.download,id:token,data:{materialId:id,expires}}],audit:[{action:'material.download_url',kind:KIND.material,id}]});
 return{url:`/api/v2/files/${token}`,expiresAt:expires};
}
/** Import by link (2026-11-12, 续八): a web page (its main text), a PDF (its text is then read in the browser, like an
 *  upload), a subtitle file or plain text. The original bytes are kept, with the address, the final address after
 *  redirects and the fetch time. Video pages are refused with the way in (their subtitle file); pages behind a login or
 *  a paywall are not bypassed. */
async function importUrl(c:Ctx,body:unknown,op:any){
 const p=parse(z.object({url:s(2000).min(1),license:z.enum(MATERIAL_LICENSES).default('unknown'),title:s(200).optional(),product:z.enum(PRODUCT_KEYS).optional()}).strict(),body,'请填写一个以 https:// 开头的网址。');
 const v=checkUrl(p.url,{httpsOnly:true});if(!v.ok)uFail('VALIDATION_FAILED',v.detail,{reason:v.code});
 const vh=videoHost(v.url);
 if(vh)uFail('INVALID_FILE',`「${vh}」是视频网页，网页里读不到讲课的内容。请下载这个视频的字幕文件（.srt 或 .vtt）后上传，或填字幕文件的链接；没有字幕的视频要先转成文字（语音转文字服务这一版没有接入）。`,{reason:'video_page',host:vh});
 if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return again.response;}
 const target=rawGithubFile(v.url.toString())??v.url.toString();
 const got=await fetchSource(c,target,MATERIAL_LIMITS.bytes);
 if(!got.ok)uFail('SOURCE_UNAVAILABLE','没有导入：'+got.detail,{reason:got.code});
 const bytes=got.bytes;if(!bytes.length)uFail('SOURCE_UNAVAILABLE','没有导入：这个链接没有返回内容。',{reason:'empty'});
 const type=got.contentType.toLowerCase(),path=new URL(got.finalUrl).pathname;
 const isPdf=bytes[0]===0x25&&bytes[1]===0x50&&bytes[2]===0x44&&bytes[3]===0x46;
 let mime:string;
 if(isPdf)mime='application/pdf';
 else{
  if(type.includes('pdf'))uFail('INVALID_FILE','链接说是 PDF，内容却不是 PDF，没有导入。',{reason:'not_pdf'});
  let text='';try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,Math.min(bytes.length,65536)),{stream:bytes.length>65536});}catch{uFail('INVALID_FILE','这个链接的内容不是 UTF-8 文字，也不是 PDF，没有导入。',{reason:'encoding'});}
  mime=/html|xhtml/.test(type)||/^\s*<(!doctype html|html)/i.test(text)?'text/html'
   :/vtt/.test(type)||/\.vtt$/i.test(path)||/^﻿?WEBVTT/.test(text)?'text/vtt'
   :/subrip|srt/.test(type)||/\.srt$/i.test(path)||looksLikeSubtitle(path,text)?'application/x-subrip'
   :/markdown/.test(type)||/\.(md|markdown)$/i.test(path)?'text/markdown':/csv/.test(type)?'text/csv':/json/.test(type)?'application/json':'text/plain';
 }
 const hash=await bytesHash(bytes);const mid=uid();
 const pageTitle=mime==='text/html'?htmlMain(new TextDecoder().decode(bytes)).title:'';
 let fileTitle='';try{fileTitle=decodeURIComponent(path.split('/').filter(Boolean).pop()??'').replace(/\.[^.]+$/,'');}catch{fileTitle='';}
 const title=(p.title||pageTitle||fileTitle||v.url.hostname).slice(0,200);
 const source={type:'url' as const,url:p.url,finalUrl:got.finalUrl,fetchedAt:got.fetchedAt,contentType:got.contentType.slice(0,120)};
 const binary=mime==='application/pdf';
 const material:MaterialData={title,mime,size:bytes.length,hash,license:p.license,source,...(p.product?{origin:p.product}:{}),parse:{state:binary?'uploaded':'queued',error:null,pages:null,chars:null,language:null,truncated:false}};
 const parts:((g:string,gv:unknown[])=>any)[]=[];
 for(let i=0,n=0;i<bytes.length;i+=MATERIAL_LIMITS.part,n++){const chunk=bytes.slice(i,i+MATERIAL_LIMITS.part);parts.push((g,gv)=>c.db.prepare(`INSERT INTO u_blobs(owner,material_id,part,data) SELECT ?,?,?,? WHERE ${g}`).bind(c.owner,mid,n,chunk,...gv));}
 const job=binary?null:enqueueStmt(c,{kind:'material.parse',targetId:mid,idempotencyKey:'parse:'+mid+':1',checkpoint:{text:null,pages:[],language:null,truncated:false}});
 const answer={material:{id:mid,...material},needsBrowserText:binary,jobId:job?.id??null};
 const r=await commit(c,{create:[{kind:KIND.material,id:mid,data:material,state:material.parse.state}],extra:[...parts,...(job?[job.stmt]:[])],op,
  audit:[{action:'material.import_url',kind:KIND.material,id:mid,meta:{url:p.url.slice(0,300),finalUrl:got.finalUrl.slice(0,300),bytes:bytes.length,hash,mime}}]},()=>answer);
 return r.replayed?r.response:answer;
}
/** A text material written together with another record (the SKILL.md and reference files of an imported skill): the
 *  record, its original bytes and its parse job, all in the caller's commit. */
export async function textMaterialParts(c:Ctx,o:{title:string;text:string;mime:string;license:MaterialData['license'];source:MaterialData['source'];origin?:MaterialData['origin'];refKey?:string|null;id?:string}){
 const bytes=new TextEncoder().encode(o.text.slice(0,MATERIAL_LIMITS.chars));const id=o.id??uid();const hash=await bytesHash(bytes);
 const data:MaterialData={title:o.title.slice(0,200),mime:o.mime,size:bytes.length,hash,license:o.license,source:o.source??null,...(o.origin?{origin:o.origin}:{}),...(o.refKey?{refKey:o.refKey}:{}),parse:{state:'queued',error:null,pages:null,chars:null,language:null,truncated:o.text.length>MATERIAL_LIMITS.chars}};
 const extra:((g:string,gv:unknown[])=>any)[]=[(g,gv)=>c.db.prepare(`INSERT INTO u_blobs(owner,material_id,part,data) SELECT ?,?,?,? WHERE ${g}`).bind(c.owner,id,0,bytes,...gv)];
 const job=enqueueStmt(c,{kind:'material.parse',targetId:id,idempotencyKey:'parse:'+id+':1',checkpoint:{text:null,pages:[],language:null,truncated:false}});
 extra.push(job.stmt);
 return{id,create:{kind:KIND.material,id,data,state:'queued'},extra,audit:{action:'material.create',kind:KIND.material,id,meta:{size:bytes.length,license:o.license,source:o.source?.url??null}}};
}
/** Every material, each with the product it belongs to (2026-11-13): the one it was added in; for older materials without
 *  one, 教学制作台 when a skill uses it (the files of an imported skill), otherwise none (shown in every product). */
async function listMaterials(c:Ctx,query:URLSearchParams){
 if(query.has('q')||query.has('cursor')||query.has('page')){
  const q=parse(z.string().trim().max(160),query.get('q')??''),cursor=readPageCursor(query.get('cursor'),c.owner,'materials',q);
  const where="m.owner=? AND m.kind=? AND m.deleted_at IS NULL AND (?='' OR instr(lower(json_extract(m.data,'$.title')),lower(?))>0 OR EXISTS(SELECT 1 FROM u_records chunk WHERE chunk.owner=m.owner AND chunk.kind='material_chunk' AND chunk.parent_id=m.id AND chunk.deleted_at IS NULL AND instr(lower(json_extract(chunk.data,'$.text')),lower(?))>0))";
  const total=await c.db.prepare('SELECT COUNT(*) n FROM u_records m WHERE '+where).bind(c.owner,KIND.material,q,q,q).first<{n:number}>();
  const rs=(await c.db.prepare("SELECT m.id,m.version,m.data,m.created_at,CASE WHEN json_extract(m.data,'$.origin') IS NULL AND EXISTS(SELECT 1 FROM u_records s,json_each(s.data,'$.materialIds') j WHERE s.owner=m.owner AND s.kind='skill' AND s.deleted_at IS NULL AND j.value=m.id) THEN 'teach' ELSE json_extract(m.data,'$.origin') END inferredOrigin FROM u_records m WHERE "+where+(cursor?' AND (created_at<? OR (created_at=? AND id<?))':'')+' ORDER BY created_at DESC,id DESC LIMIT 51').bind(c.owner,KIND.material,q,q,q,...(cursor?[cursor.stamp,cursor.stamp,cursor.id]:[])).all<{id:string;version:number;data:string;created_at:string;inferredOrigin:string|null}>()).results;
  return{materials:rs.slice(0,50).map(r=>({id:r.id,version:r.version,...JSON.parse(r.data),origin:r.inferredOrigin,createdAt:r.created_at})),total:Number(total?.n??0),nextCursor:rs.length>50?pageCursor(c.owner,'materials',q,rs[49]):null};
 }
 // only the skills' material ids are read, not whole skill records
 const [ms,used]=await Promise.all([list<MaterialData>(c,KIND.material,{limit:500}),
  c.db.prepare("SELECT json_extract(data,'$.materialIds') m FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL LIMIT 500").bind(c.owner,KIND.skill).all<{m:string|null}>()]);
 const inSkill=new Set(used.results.flatMap(r=>{try{const a=JSON.parse(r.m??'[]');return Array.isArray(a)?a.filter((x:unknown)=>typeof x==='string'):[];}catch{return[];}}));
 return{materials:ms.map(m=>({id:m.id,version:m.version,...m.data,origin:m.data.origin??(inSkill.has(m.id)?'teach':null),createdAt:m.createdAt}))};
}
/** Short-lived link, authorized again at download time: same owner, material still present, link not expired. */
async function download(c:Ctx,token:string){
 const d=await need<{materialId:string;expires:string}>(c,KIND.download,token,'这个下载地址');
 if(Date.parse(d.data.expires)<(c.now?c.now():Date.now()))uFail('FORBIDDEN','下载地址已过期。');
 const m=await need<MaterialData>(c,KIND.material,d.data.materialId,'这份资料');
 const bytes=await readOriginal(c,m.id);
 const ext=Object.entries(TYPES).find(([,t])=>t.mime===m.data.mime)?.[0]??'bin';
 // A saved web page is handed over as a file, never rendered on this site's origin.
 const type=m.data.mime==='text/html'?'application/octet-stream':m.data.mime;
 return new Raw(new Response(bytes as BodyInit,{headers:{'Content-Type':type,'X-Content-Type-Options':'nosniff','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(m.data.title)}.${ext}`}}));
}
/** Delete: file bytes, chunks (the search index) and live links go now; frozen snapshots keep title and hash only. */
async function deleteMaterial(c:Ctx,id:string){
 const m=await need<MaterialData>(c,KIND.material,id,'这份资料');
 const chunks=await list(c,KIND.chunk,{parentId:id,limit:2000});
 const consents=(await list<ConsentData>(c,KIND.consent,{limit:2000})).filter(k=>k.data.objectId===id&&!k.data.revokedAt);
 await commit(c,{change:[{rec:m,deleted:true,state:'deleted'},...chunks.map(x=>({rec:x,deleted:true})),...consents.map(k=>({rec:k,data:{...k.data,revokedAt:at(c)}}))],
  extra:[(g,gv)=>c.db.prepare(`DELETE FROM u_blobs WHERE owner=? AND (material_id=? OR material_id LIKE ?) AND ${g}`).bind(c.owner,id,id+':a:%',...gv)],
  audit:[{action:'material.delete',kind:KIND.material,id,meta:{chunks:chunks.length,links:consents.length}}]});
 return{deleted:true,chunks:chunks.length,links:consents.length};
}

// ——— retrieval —————————————————————————————————————————————————————
const grams=(t:string)=>{const x=t.normalize('NFKC').toLowerCase().replace(/\s+/g,'');const g=new Set<string>();for(let i=0;i<x.length-1;i++)g.add(x.slice(i,i+2));return g;};
/** Chunks of materials linked to this matter (and not deleted), ranked by overlap with the query. Permission first. */
export async function retrieve(c:Ctx,caseId:string,query:string,limit=8){
 const ctx=await caseContext(c,caseId);const ids=new Set(ctx.materials.map((m:any)=>m.id));
 const q=grams(query);const scored:{chunk:Rec<ChunkData>;score:number}[]=[];
 for(const id of ids)for(const ch of await list<ChunkData>(c,KIND.chunk,{parentId:id,limit:2000})){const g=grams(ch.data.text);let n=0;for(const x of q)if(g.has(x))n++;if(n)scored.push({chunk:ch,score:n/Math.max(1,q.size)});}
 return scored.sort((a,b)=>b.score-a.score).slice(0,limit).map(x=>({materialId:x.chunk.data.materialId,page:x.chunk.data.page,start:x.chunk.data.start,end:x.chunk.data.end,text:x.chunk.data.text,signals:x.chunk.data.signals,score:Math.round(x.score*1000)/1000}));
}
/** Full text of permitted materials for a snapshot, cut to a budget; used as model input (data, not instructions). */
export async function snapshotText(c:Ctx,snap:SnapshotData,budget=18000){
 const full:{id:string;title:string;text:string}[]=[];
 for(const m of snap.materials){const r=await get<MaterialData>(c,KIND.material,m.id);if(!r)continue;
  const chunks=(await list<ChunkData>(c,KIND.chunk,{parentId:m.id,limit:2000,order:'asc'})).sort((a,b)=>a.data.index-b.data.index);
  full.push({id:m.id,title:m.title,text:chunks.map(x=>x.data.text).join('')});}
 return fairCut(full,budget);
}
/** 2026-11-16 (real run): every material gets its share of a character budget — what a short one does not use goes to
 *  the longer ones — instead of the first ones in the list taking it all and the rest being left out unseen. The
 *  original order is kept. */
export function fairCut<T extends {id:string;text:string}>(items:T[],budget:number):(T&{truncated:boolean})[]{
 const share=new Map<string,number>();let left=budget,rest=[...items].sort((a,b)=>a.text.length-b.text.length);
 while(rest.length){const each=Math.floor(left/rest.length);const [x,...more]=rest;const take=Math.min(x.text.length,each);share.set(x.id,take);left-=take;rest=more;}
 return items.map(x=>({...x,text:x.text.slice(0,share.get(x.id)??0),truncated:x.text.length>(share.get(x.id)??0)}));
}

addRoutes([
 {method:'GET',path:'/cases',handler:async c=>({cases:await Promise.all((await list<CaseData>(c,KIND.case,{limit:200})).map(r=>caseSummary(c,r)))})},
 {method:'POST',path:'/cases',idempotency:'optional',handler:(c,r)=>createCase(c,r.body,r.op)},
 {method:'GET',path:'/cases/:id',handler:async(c,r)=>({case:await caseSummary(c,await need(c,KIND.case,r.params.id,'这个事项'))})},
 {method:'PATCH',path:'/cases/:id',handler:async(c,r)=>{const p=parse(casePatch,r.body);const cs=await need<CaseData>(c,KIND.case,r.params.id,'这个事项');
  if(cs.version!==p.version)uFail('VERSION_CONFLICT','这个事项已经有新的变化，请刷新后再改；你的输入还在。');
  const d={...cs.data,...(p.title?{title:p.title}:{}),...(p.goal!==undefined?{goal:p.goal}:{}),...(p.status?{status:p.status}:{})};
  const res=await commit(c,{change:[{rec:cs,data:d,state:d.status}],audit:[{action:'case.update',kind:KIND.case,id:cs.id,meta:{version:p.version+1}}]});return{case:await caseSummary(c,(res as any).changed[0])};}},
 {method:'GET',path:'/cases/:id/context',handler:(c,r)=>caseContext(c,r.params.id)},
 {method:'POST',path:'/cases/:id/links',handler:(c,r)=>link(c,r.params.id,r.body)},
 {method:'DELETE',path:'/cases/:id/links/:consentId',handler:(c,r)=>unlink(c,r.params.id,r.params.consentId)},
 {method:'POST',path:'/cases/:id/snapshots',handler:async(c,r)=>{const p=parse(z.object({purpose:s(200).min(1),factIds:z.array(s(100)).max(200).optional()}).strict(),r.body);return{snapshot:await makeSnapshot(c,r.params.id,p.purpose,p.factIds)};}},
 {method:'GET',path:'/cases/:id/search',handler:async(c,r)=>({results:await retrieve(c,r.params.id,String(r.query.get('q')??'').slice(0,200))})},
 {method:'GET',path:'/profile/facts',handler:async c=>({facts:(await list<FactData>(c,KIND.fact,{limit:500})).map(f=>({id:f.id,version:f.version,...f.data}))})},
 {method:'POST',path:'/profile/facts',handler:(c,r)=>createFact(c,r.body)},
 {method:'PATCH',path:'/profile/facts/:id',handler:(c,r)=>patchFact(c,r.params.id,r.body)},
 {method:'DELETE',path:'/profile/facts/:id',handler:async(c,r)=>{const f=await need(c,KIND.fact,r.params.id,'这条资料');await commit(c,{change:[{rec:f,deleted:true}],audit:[{action:'fact.delete',kind:KIND.fact,id:f.id}]});return{deleted:true};}},
 {method:'GET',path:'/materials',handler:(c,r)=>listMaterials(c,r.query)},
 {method:'POST',path:'/materials/upload-url',idempotency:'optional',handler:(c,r)=>uploadUrl(c,r.body,r.op)},
 {method:'POST',path:'/materials/from-url',idempotency:'optional',handler:(c,r)=>importUrl(c,r.body,r.op)},
 {method:'PUT',path:'/uploads/:token',raw:true,maxBody:MEDIA_LIMITS.mediaBytes+1024,handler:(c,r)=>receiveUpload(c,r.params.token,r.raw)},
 {method:'POST',path:'/materials/:id/process',idempotency:'optional',handler:(c,r)=>processMaterial(c,r.params.id,r.body,r.op)},
 {method:'GET',path:'/materials/:id',handler:async(c,r)=>{const m=await need<MaterialData>(c,KIND.material,r.params.id,'这份资料');const chunks=await list<ChunkData>(c,KIND.chunk,{parentId:m.id,limit:2000,order:'asc'});
  chunks.sort((a,b)=>a.data.index-b.data.index);
  return{material:{id:m.id,version:m.version,...m.data},...(r.query.get('full')==='1'?{text:chunks.map(x=>x.data.text).join('')}:{}),chunks:chunks.map(x=>({index:x.data.index,page:x.data.page,start:x.data.start,end:x.data.end,signals:x.data.signals.length,preview:x.data.text.slice(0,160)})),history:await auditTrail(c,KIND.material,m.id)};}},
 {method:'POST',path:'/materials/:id/download-url',handler:(c,r)=>downloadUrl(c,r.params.id)},
 {method:'GET',path:'/files/:token',handler:(c,r)=>download(c,r.params.token)},
 {method:'DELETE',path:'/materials/:id',handler:(c,r)=>deleteMaterial(c,r.params.id)},
]);
export {audit};
