// Public-source reading for an explicitly selected application programme. GETs only inspect persisted work.
// Each durable slice reads one public document. No model, search provider, learner submission or external message.
import {type Ctx,type Rec,type NewRec,type Change,type Plan,get,list,commit,at,sha256,recordVersionGuard,replayOp} from './db';
import {KIND,type MaterialData,type ChunkData} from '../../unified/domain';
import type {PlanX} from '../../unified/guide-logic';
import {applicationProgramOption} from '../../unified/japan-application-guide';
import {contentLanguage} from '../../i18n/core';
import {refRevision} from './reflib';
import {fetchSource,pdfDocument,type ParsedPdf} from './providers';
import {htmlMain} from '../../unified/source-import';
import {chunkMaterial} from '../../unified/methods';
import {evidenceFor} from '../../unified/evidence-check';
import {textMaterialParts} from './cases';
import {enqueueStmt,registerJob,jobFor,type JobRow} from './jobs';
import {uFail,UnifiedError} from '../../unified/errors';

export const APPLICATION_RESEARCH_KIND='japan_application_research';
export const APPLICATION_RESEARCH_JOB='japan.application_research';
const MAX_BYTES=2_000_000,MAX_CHARS=120_000,MAX_DOCUMENTS=3;
type ResearchState='queued'|'running'|'ready'|'partial'|'failed'|'stale';
type Source={readState?:'complete'|'partial'|'unreadable';totalPages?:number|null;readPages?:number[];unreadablePages?:number[];url:string;finalUrl:string|null;title:string;materialId:string|null;hash:string|null;fetchedAt:string;status:'read'|'failed';error?:string};
export type ApplicationRequirement={key:'period'|'eligibility'|'documents'|'supervisor'|'language'|'exam';quote:string|null;url:string|null;materialId:string|null;status:'found'|'located'|'pending';reasons:string[];page?:number|null;paragraph?:number;start?:number;end?:number;alternatives?:{quote:string;url:string|null;materialId:string|null;page:number|null}[]};
type Research={planId:string;programId:string;basisHash:string;url:string;title:string;state:ResearchState;jobId:string;startedAt:string;finishedAt:string|null;error:{code:string;message:string}|null;sources:Source[];requirements:ApplicationRequirement[];materialIds:string[];queue:string[]};
export type ApplicationResearchView=Omit<Research,'queue'>&{id:string;version:number};
const keys:ApplicationRequirement['key'][]=['period','eligibility','documents','supervisor','language','exam'];
const emptyRequirements=():ApplicationRequirement[]=>keys.map(key=>({key,quote:null,url:null,materialId:null,status:'pending',reasons:['no_original']}));
const asView=(record:Rec<Research>):ApplicationResearchView=>{const {queue,...data}=record.data;return{id:record.id,version:record.version,...data};};
const validHttps=(value:unknown):value is string=>{if(typeof value!=='string')return false;try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};

async function basis(c:Ctx,plan:Rec<PlanX>,programId:string){
 const j=plan.data.japan;if(!j)uFail('VALIDATION_FAILED','当前状态不允许这项操作。请刷新查看最新状态。');
 const option=applicationProgramOption(j.schoolCode,programId,contentLanguage(c.lang),j.degree);
 if(!option)uFail('VALIDATION_FAILED','内容不完整或超出范围，没有保存。');
 let url=option.url??null;
 if(!url&&programId==='school'){
  // Unknown programmes may start from this task's pinned institution, never a user-supplied URL.
  for(const ref of j.refs){const row=await refRevision(c,ref.kind as any,ref.id,ref.rev);const data:any=row?.data;
   const value=ref.kind==='jp_school'?data?.site?.url:ref.kind==='jp_lab'?data?.admissionsUrl:data?.admissions?.url;
   if(validHttps(value)){url=value;break;}}
 }
 if(!validHttps(url))return null;
 const target={targetYear:j.targetYear,degree:j.degree,direction:j.direction,category:j.category};
 const basisHash=await sha256({release:1,planId:plan.id,programId,url,target,refs:j.refs.map(r=>[r.kind,r.id,r.rev])});
 return{id:'jpr-'+basisHash.slice(0,40),basisHash,url,title:option.label,target};
}

/** Include these parts in the explicit programme-answer commit. This function performs no writes or fetching. */
export async function prepareApplicationResearch(c:Ctx,plan:Rec<PlanX>,programId:string):Promise<{recordId:string|null;create:NewRec[];change:Change[];extra:NonNullable<Plan['extra']>;view:ApplicationResearchView|null}>{
 const b=await basis(c,plan,programId);
 if(!b||c.demo)return{recordId:null,create:[],change:[],extra:[],view:null};
 const old=await get<Research>(c,APPLICATION_RESEARCH_KIND,b.id);
 if(old&&['queued','running','ready'].includes(old.data.state))return{recordId:old.id,create:[],change:[],extra:[],view:asView(old)};
 const job=enqueueStmt(c,{kind:APPLICATION_RESEARCH_JOB,targetId:b.id,idempotencyKey:'application-research:'+b.id+':'+(old?.version??0)});
 const data:Research={planId:plan.id,programId,basisHash:b.basisHash,url:b.url,title:b.title,state:'queued',jobId:job.id,startedAt:at(c),finishedAt:null,error:null,sources:[],requirements:emptyRequirements(),materialIds:[],queue:[b.url]};
 return{recordId:b.id,create:old?[]:[{kind:APPLICATION_RESEARCH_KIND,id:b.id,parentId:plan.id,caseId:plan.data.caseId,state:'queued',data}],change:old?[{rec:old,data,state:'queued'}]:[],extra:[job.stmt],view:{id:b.id,version:(old?.version??0)+1,...data}};
}
export async function applicationResearchStatus(c:Ctx,plan:Rec<PlanX>):Promise<ApplicationResearchView|null>{
 const programId=plan.data.japan?.applicationGuide?.programId;if(!programId)return null;
 const b=await basis(c,plan,programId);if(!b)return null;
 const record=await get<Research>(c,APPLICATION_RESEARCH_KIND,b.id);if(!record)return null;
 const result=asView(record);result.requirements=result.requirements.map(r=>r.status==='found'?{...r,status:'located',reasons:[...new Set([...r.reasons,'scope_unconfirmed'])]}:r);const job=await jobFor(c,record.data.jobId);
 if(job&&(job.state==='failed'||job.state==='cancelled')&&['queued','running'].includes(result.state))return{...result,state:'failed',error:{code:job.error_class??job.state,message:job.error_message??'读取没有完成。'}};
 const unavailable=new Set<string>();
 for(const source of result.sources){if(!source.materialId)continue;const material=await get<MaterialData>(c,KIND.material,source.materialId);if(!material||material.data.hash!==source.hash||material.data.parse.state!=='parsed')unavailable.add(source.materialId);}
 if(unavailable.size)return{...result,state:result.state==='ready'?'partial':result.state,requirements:result.requirements.map(row=>row.materialId&&unavailable.has(row.materialId)?{...row,status:'pending',quote:null,reasons:['material_unavailable']}:row),sources:result.sources.map(source=>source.materialId&&unavailable.has(source.materialId)?{...source,status:'failed',error:'资料已不可用，原文不再展示。'}:source)};
 return result;
}
export async function startApplicationResearch(c:Ctx,planId:string,input:{baseVersion:number;programId:string},op:Plan['op']){
 if(op){const replay=await replayOp(c,op.scope,op.key,op.request);if(replay)return replay.response;}
 const plan=await get<PlanX>(c,KIND.plan,planId);if(!plan)uFail('NOT_FOUND','这个任务不在你的空间里。');
 if(plan.data.state!=='active'||plan.version!==input.baseVersion||plan.data.japan?.applicationGuide?.programId!==input.programId)uFail('VERSION_CONFLICT','内容已经有新的变化，没有保存这次修改。');
 const p=await prepareApplicationResearch(c,plan,input.programId);
 const response={research:p.view};
 const result=await commit(c,{create:p.create,change:p.change,extra:p.extra,guards:[recordVersionGuard(c.owner,KIND.plan,plan.id,plan.version)],op,audit:[{action:'japan.application.research_start',kind:KIND.plan,id:plan.id,meta:{programId:input.programId}}]},()=>response);
 return result.replayed?result.response:response;
}

/** Only explicit PDF links on the selected programme host, with the intended year in their label/path. */
export function applicationDocumentLinks(html:string,baseUrl:string,targetYear:string):string[]{
 const year=targetYear.match(/20\d{2}/)?.[0];if(!year)return[];
 const reiwa=Number(year)-2018,yearPattern=new RegExp(`${year}|令和\\s*${reiwa}(?:年|年度)|(?:^|[\\s/_-])r0?${reiwa}(?:[\\s/_-]|$)`,'i');
 const base=new URL(baseUrl),out:string[]=[];
 for(const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const raw=m[1].replace(/&amp;/g,'&');let url:URL;try{url=new URL(raw,base);}catch{continue;}
  if(!validHttps(url.href)||url.hostname!==base.hostname||!/\.pdf(?:$|[?#])/i.test(url.href))continue;
  const nearby=html.slice(Math.max(0,m.index!-700),Math.min(html.length,m.index!+m[0].length+100));
  let decoded=url.href;try{decoded=decodeURIComponent(decoded);}catch{}
  if(!yearPattern.test((decoded+' '+nearby).normalize('NFKC')))continue;
  url.hash='';if(!out.includes(url.href))out.push(url.href);if(out.length===MAX_DOCUMENTS-1)break;
 }
 return out;
}
export async function originalParts(c:Ctx,researchId:string,url:string,result:Extract<Awaited<ReturnType<typeof fetchSource>>,{ok:true}>,text:string,title:string,mime:string,pdf:ParsedPdf|null=null){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',result.bytes.slice().buffer as ArrayBuffer)),x=>x.toString(16).padStart(2,'0')).join('');
 const id='jpm-'+(await sha256([researchId,url,hash])).slice(0,40),old=await get<MaterialData>(c,KIND.material,id);
 if(old)return{id,create:[] as NewRec[],extra:[] as NonNullable<Plan['extra']>,hash:old.data.hash};
 const source={type:'url' as const,url,finalUrl:result.finalUrl,fetchedAt:result.fetchedAt,contentType:result.contentType.slice(0,120)};
 // Reuse material metadata; replace its text bytes with the exact fetched original before any write occurs.
 const base=await textMaterialParts(c,{id,title,text,mime,license:'unknown',source,origin:'selves'});
 const limited=text.slice(0,MAX_CHARS),data:MaterialData={...base.create.data,size:result.bytes.length,hash,pageMap:pdf?.pageMap??null,parse:{state:text?'parsed':'failed',error:text?null:'原文件已保存，但未读取到可用文字。',pages:pdf?.totalPages??null,chars:limited.length,language:null,truncated:text.length>MAX_CHARS||!!pdf?.partial}};
 const chunks=chunkMaterial(id,limited,pdf?.pageMap??[]),create:NewRec[]=[{...base.create,state:data.parse.state,data},...chunks.map(x=>({kind:KIND.chunk,id:id+'-1-'+x.index,parentId:id,data:x satisfies ChunkData}))];
 const extra:NonNullable<Plan['extra']>=[];
 for(let i=0,part=0;i<result.bytes.length;i+=1_000_000,part++){const bytes=result.bytes.slice(i,i+1_000_000),n=part;extra.push((gate,gv)=>c.db.prepare(`INSERT INTO u_blobs(owner,material_id,part,data) SELECT ?,?,?,? WHERE ${gate}`).bind(c.owner,id,n,bytes,...gv));}
 return{id,create,extra,hash};
}
const patterns:Record<ApplicationRequirement['key'],RegExp>={period:/出願期間|出愿期间|application\s+(?:period|deadline)|募集期間/i,eligibility:/出願資格|申请资格|eligibility|admission\s+requirements/i,documents:/提出書類|出願書類|申请材料|required\s+documents/i,supervisor:/事前(?:相談|連絡)|指導教員|受入|supervisor|prior\s+contact/i,language:/TOEFL|TOEIC|IELTS|JLPT|日本語|英語|language\s+(?:test|requirement)/i,exam:/試験(?:科目|日|方法)|口述|筆記|interview|examination/i};
async function requirements(c:Ctx,plan:Rec<PlanX>,sources:Source[],staged?:{id:string;text:string;pageMap:{page:number;start:number}[]}):Promise<ApplicationRequirement[]>{
 const j=plan.data.japan!;const docs:{source:Source;text:string;pageMap:{page:number;start:number}[]}[]=[];
 for(const source of sources.filter(x=>x.status==='read'&&x.materialId)){if(staged?.id===source.materialId){docs.push({source,text:staged.text.slice(0,MAX_CHARS),pageMap:staged.pageMap});continue;}const chunks=await list<ChunkData>(c,KIND.chunk,{parentId:source.materialId!,limit:200});const material=await get<MaterialData>(c,KIND.material,source.materialId!);docs.push({source,text:chunks.sort((a,b)=>a.data.index-b.data.index).map(x=>x.data.text).join(''),pageMap:material?.data.pageMap??[]});}
 return keys.map(key=>{
  const candidates=docs.map(doc=>{const match=doc.text.match(patterns[key]);if(!match)return null;
   const at=match.index??0,leaf=doc.pageMap.filter(p=>p.start<=at).at(-1),nextPage=doc.pageMap.find(p=>p.start>at);const from=Math.max(leaf?.start??0,at-100),slice=doc.text.slice(from,Math.min(nextPage?.start??doc.text.length,at+450)),quote=slice.trim();
   const ev=evidenceFor('admission',doc.text,{targetYear:j.targetYear,degree:j.degree,category:j.category},doc.source.finalUrl);
   const start=from+slice.indexOf(quote),page=doc.pageMap.filter(p=>p.start<=start).at(-1)?.page??null;
   return{key,quote,url:doc.source.finalUrl,materialId:doc.source.materialId,status:ev.status==='checked'?'located' as const:'pending' as const,reasons:[...ev.reasons,'scope_unconfirmed'],page,paragraph:doc.text.slice(0,start).split(/\n/).length,start,end:start+quote.length};
  }).filter((x):x is NonNullable<typeof x>=>!!x).sort((a,b)=>Number(b.status==='located')-Number(a.status==='located'));const first=candidates[0];
  const found=first?{...first,alternatives:candidates.slice(1).map(x=>({quote:x.quote,url:x.url,materialId:x.materialId,page:x.page}))}:null;
  return found??{key,quote:null,url:null,materialId:null,status:'pending',reasons:['no_paragraph']};
 });
}
async function compatible(c:Ctx,record:Rec<Research>){
 const plan=await get<PlanX>(c,KIND.plan,record.data.planId);if(!plan||plan.data.state!=='active'||plan.data.japan?.applicationGuide?.programId!==record.data.programId)return null;
 const b=await basis(c,plan,record.data.programId);return b?.basisHash===record.data.basisHash?plan:null;
}
registerJob(APPLICATION_RESEARCH_JOB,{
 async slice(c,job,t){
  let record=await get<Research>(c,APPLICATION_RESEARCH_KIND,job.target_id);if(!record||record.data.jobId!==job.id)return{done:true,outcome:'cancelled'};
  let plan=await compatible(c,record);
  if(!plan||await t.cancelled()){await commit(c,{change:[{rec:record,data:{...record.data,state:'stale',finishedAt:at(c)},state:'stale'}]});return{done:true,outcome:'cancelled'};}
  const url=record.data.queue[0];if(!url)return{done:true};
  if(!await t.heartbeat())return{done:true,outcome:'cancelled'};
  // The shared fetcher bounds each redirect; additionally bound the entire redirect chain to fifteen seconds.
  const fetchStarted=Date.now(),fetcher=c.deps?.fetch??fetch;
  const boundedFetch:typeof fetch=(resource,options)=>fetcher(resource,{...options,signal:AbortSignal.timeout(Math.max(1,15000-(Date.now()-fetchStarted)))});
  const got=await fetchSource(c,url,MAX_BYTES,boundedFetch);
  let parsedPdf:ParsedPdf|null=null;let source:Source,parts:{id:string;create:NewRec[];extra:NonNullable<Plan['extra']>;hash:string|null}|null=null,links:string[]=[],readText='';
  if(!got.ok)source={url,finalUrl:null,title:record.data.title,materialId:null,hash:null,fetchedAt:got.fetchedAt,status:'failed',error:got.detail};
  else if(new URL(got.finalUrl).hostname!==new URL(record.data.url).hostname)source={url,finalUrl:got.finalUrl,title:record.data.title,materialId:null,hash:null,fetchedAt:got.fetchedAt,status:'failed',error:'读取地址已离开所选研究科的官方网站，没有作为申请依据。'};
  else{
   const pdf=got.bytes[0]===0x25&&got.bytes[1]===0x50&&got.bytes[2]===0x44&&got.bytes[3]===0x46;
   let raw='',value='',title=record.data.title;
   if(pdf){parsedPdf=await pdfDocument(got.bytes,8000);value=parsedPdf?.text??'';}
   else{try{raw=new TextDecoder('utf-8',{fatal:true}).decode(got.bytes);const main=/html/i.test(got.contentType)||/<html|<!doctype/i.test(raw)?htmlMain(raw):{text:raw,title:''};value=main.text;title=main.title||title;}catch{/* Preserve original bytes when the encoding is unreadable. */}}
   if(raw&&record.data.sources.length===0)links=applicationDocumentLinks(raw,got.finalUrl,plan.data.japan!.targetYear);
   readText=value;parts=await originalParts(c,record.id+':'+job.id,url,got,value,title,pdf?'application/pdf':/html/i.test(got.contentType)?'text/html':'text/plain',parsedPdf);
   source={readState:!value?'unreadable':parsedPdf?.partial||value.length>MAX_CHARS?'partial':'complete',totalPages:parsedPdf?.totalPages??null,readPages:parsedPdf?.readPages??[],unreadablePages:parsedPdf?.unreadablePages??[],url,finalUrl:got.finalUrl,title,materialId:parts.id,hash:parts.hash,fetchedAt:got.fetchedAt,status:value?'read':'failed',...(value?{}:{error:'原文件已保存，但未读取到可用文字。'})};
  }
  if(!await t.heartbeat()||await t.cancelled())return{done:true,outcome:'cancelled'};
  // Re-read immediately before committing, preserving any personal answers made while the public page loaded.
  for(let attempt=0;attempt<3;attempt++){
   record=(await get<Research>(c,APPLICATION_RESEARCH_KIND,job.target_id))!;if(!record||record.data.jobId!==job.id)return{done:true,outcome:'cancelled'};
   plan=await compatible(c,record);if(!plan){await commit(c,{change:[{rec:record,data:{...record.data,state:'stale',finishedAt:at(c)},state:'stale'}]});return{done:true,outcome:'cancelled'};}
   const sources=[...record.data.sources.filter(x=>x.url!==url),source].slice(0,MAX_DOCUMENTS),seen=new Set(sources.map(x=>x.url));
   const queue=[...record.data.queue.filter(x=>x!==url),...links].filter((x,i,a)=>!seen.has(x)&&a.indexOf(x)===i).slice(0,MAX_DOCUMENTS-sources.length);
   const state:ResearchState=queue.length?'running':sources.every(x=>x.status==='failed')?'failed':sources.some(x=>x.status==='failed')?'partial':'ready';
   const materialIds=[...new Set([...record.data.materialIds,...(source.materialId?[source.materialId]:[])])];
   const req=await requirements(c,plan,sources,source.materialId?{id:source.materialId,text:readText,pageMap:parsedPdf?.pageMap??[]}:undefined);
   const data:Research={...record.data,state,sources,queue,materialIds,requirements:req,finishedAt:queue.length?null:at(c),error:sources.every(x=>x.status==='failed')?{code:'source_unavailable',message:'学校资料暂时没有读取完成，可以稍后重试。'}:null};
   const ownIds=plan.data.materialIds??[],add=source.materialId&&!ownIds.includes(source.materialId)&&ownIds.length<20;
   try{await commit(c,{change:[{rec:record,data,state},...(add?[{rec:plan,data:{...plan.data,materialIds:[...ownIds,source.materialId!]}}]:[])],create:parts?.create??[],extra:parts?.extra??[],guards:add?[]:[recordVersionGuard(c.owner,KIND.plan,plan.id,plan.version)],audit:[{action:'japan.application.source_read',kind:KIND.plan,id:plan.id,meta:{researchId:record.id,url,status:source.status}}]});
    return queue.length?{done:false,checkpoint:{}}:{done:true};
   }catch(error){if(!(error instanceof UnifiedError&&error.code==='VERSION_CONFLICT')||attempt===2)throw error;}
  }
  return{done:true};
 },
 async failed(c,job,error){const record=await get<Research>(c,APPLICATION_RESEARCH_KIND,job.target_id);if(record&&record.data.jobId===job.id)await commit(c,{change:[{rec:record,data:{...record.data,state:'failed',finishedAt:at(c),error:{code:error.class,message:error.message}},state:'failed'}]});},
});
