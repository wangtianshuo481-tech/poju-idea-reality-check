// One attributed evidence projection for the workspace and Agent. Public originals only; GET never fetches.
import {z} from 'zod';
import {addRoutes,parse} from './api';
import {get,need,commit,sha256,at,recordVersionGuard,type Ctx,type Plan} from './db';
import {KIND} from '../../unified/domain';
import {PROFESSIONAL_DOCUMENTS as documents,PROFESSIONAL_FACTS as facts} from '../../unified/professional-evidence-data';
import {compareEvidenceScope,evidenceConflicts,evidenceCheckSchema,quoteMatches,type EvidenceCheck,type EvidencePin,type EvidenceScope} from '../../unified/professional-evidence';
import {fetchSource,pdfDocument} from './providers';
import {htmlMain} from '../../unified/source-import';
import {targetTerms} from '../../unified/evidence-check';
import {uFail} from '../../unified/errors';
const checkId=(id:string)=>'pec-'+id;
export const evidenceDocuments=documents;
export const evidenceFacts=facts;
const releaseHash=(id:string)=>sha256({parser:1,document:documents.find(d=>d.id===id),facts:facts.filter(f=>f.documentId===id)});
export const targetFromPlan=(p:any):Partial<EvidenceScope>=>{const j=p?.data.japan??{},terms=targetTerms({targetYear:String(j.targetYear??''),degree:String(j.degree??''),category:String(j.category??'')});return{schoolCode:j.schoolCode??null,school:null,unit:null,programme:null,degree:terms.degree.some(x=>x.includes('修士'))?'master':terms.degree.some(x=>x.includes('博士'))?'doctor':null,intake:terms.year?(String(terms.year)+(terms.month?'-'+String(terms.month).padStart(2,'0'):'')):null,selection:j.category??null,round:null};};

export async function evidenceProjection(c:Ctx,schoolCode?:string|null,target:Partial<EvidenceScope>={}){
 const selected=documents.filter(d=>!schoolCode||d.schoolCode===schoolCode),out=[];const conflicts=evidenceConflicts(facts.filter(f=>selected.some(d=>d.id===f.documentId&&d.state==='active')));
 for(const document of selected){const hash=await releaseHash(document.id),record=await get<EvidenceCheck>(c,KIND.workspaceEvidenceCheck,checkId(document.id));
  const check=record?.data.releaseHash===hash?record.data:null;
  const rows=facts.filter(f=>f.documentId===document.id&&document.state==='active').map(f=>{const scope=compareEvidenceScope(target,f.scope),date=f.endsAt;const now=c.now?c.now():Date.now(),today=new Date(now+9*3600_000).toISOString().slice(0,10);
   const expired=!!date&&(date.includes('T')?Date.parse(date)<now:date<today);
   const conflicting=conflicts.some(x=>x.left===f.id||x.right===f.id);const unavailable=document.state==='withdrawn'||!check||check.state!=='matched'&&!(check.state==='missing_quote'&&check.matchedIds.includes(f.id));
   return{...f,quote:document.state==='withdrawn'?'':f.quote,applicability:scope,expired,sourceState:document.state==='withdrawn'?'withdrawn':check?.state??'unverified',conflicting,sourceVerified:!!document.reviewedHash&&document.reviewedHash===check?.latestHash,usable:!!document.reviewedHash&&document.reviewedHash===check?.latestHash&&!unavailable&&!conflicting&&scope.state==='applicable'&&!expired};
  });
  out.push({...document,releaseHash:hash,checkVersion:record?.version??0,check,facts:rows});
 }
 return{documents:out,conflicts,schools:[...new Map(documents.map(d=>[d.schoolCode,{id:d.schoolCode,name:d.school}])).values()],target,coverage:{schools:new Set(documents.map(d=>d.schoolCode)).size,documents:documents.length,facts:facts.length},meaning:'matched only means the listed excerpts still occur. Initial refresh is not an approval of the full factual value or scope. A reviewed byte hash is required for current-rule usability. Targeted official-source review, not a complete institution corpus or applicant eligibility decision. Unknown target fields remain unknown. A successful refresh verifies excerpts only, not every condition in the document.'};
}
async function checkFingerprint(data:EvidenceCheck|null){if(!data)return sha256({state:'not_checked'});const {checkedAt,authorityHash,...meaning}=data;return sha256(meaning);}
export async function professionalEvidencePinsCurrent(c:Ctx,pins:EvidencePin[]|undefined,guards:NonNullable<Plan['guards']>=[]){
 for(const p of pins??[]){if(!documents.some(d=>d.id===p.documentId&&d.state==='active')||await releaseHash(p.documentId)!==p.releaseHash)return false;
  const id=checkId(p.documentId),row=await get<EvidenceCheck>(c,KIND.workspaceEvidenceCheck,id);
  if(p.checkHash?await checkFingerprint(row?.data.releaseHash===p.releaseHash?row.data:null)!==p.checkHash:(row?.version??0)!==p.checkVersion)return false;
  guards.push(row?(p.checkHash&&row.data.authorityHash===p.checkHash?{sql:"EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL AND json_extract(data,'$.authorityHash')=?)",vals:[c.owner,KIND.workspaceEvidenceCheck,id,p.checkHash]}:recordVersionGuard(c.owner,KIND.workspaceEvidenceCheck,id,row.version)):{sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND deleted_at IS NULL)',vals:[c.owner,KIND.workspaceEvidenceCheck,id]});
 }return true;
}
export async function evidenceSources(c:Ctx,schoolCode?:string|null,target:Partial<EvidenceScope>={}){
 const bundle=await evidenceProjection(c,schoolCode||'__not_selected__',target),pins=await Promise.all(bundle.documents.filter(d=>d.state==='active').map(async d=>({documentId:d.id,releaseHash:d.releaseHash,checkVersion:d.checkVersion,checkHash:await checkFingerprint(d.check)})));
 const allowed=bundle.documents.filter(d=>d.state==='active'&&(!d.check||d.check.state==='matched'));
 const sources=allowed.flatMap(d=>d.facts.map(f=>({id:'evidence:'+f.id,title:d.title,text:f.quote,kind:'material' as const})));
 const links=allowed.flatMap(d=>d.facts.map(f=>({id:'evidence:'+f.id,title:d.title,url:d.url+(f.page?'#page='+f.page:''),fetchedAt:d.checkedOn,partial:true}))).slice(0,4);
 return{bundle:{...bundle,documents:bundle.documents.map(d=>allowed.some(a=>a.id===d.id)?d:{...d,facts:[]})},pins,sources,links};
}
async function probe(c:Ctx,id:string,input:unknown,op:Plan['op']){
 const p=parse(z.object({baseVersion:z.number().int().nonnegative(),releaseHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),input),document=documents.find(d=>d.id===id&&d.state==='active');
 if(!document)uFail('NOT_FOUND','当前状态不允许这项操作。请刷新查看最新状态。');if(c.demo)uFail('VALIDATION_FAILED','当前状态不允许这项操作。请刷新查看最新状态。');
 const hash=await releaseHash(id);if(hash!==p.releaseHash)uFail('VERSION_CONFLICT','资料更新了，请先刷新后再确认。');
 const record=await get<EvidenceCheck>(c,KIND.workspaceEvidenceCheck,checkId(id));if((record?.version??0)!==p.baseVersion)uFail('VERSION_CONFLICT','资料更新了，请先刷新后再确认。');
 const data:EvidenceCheck={documentId:id,releaseHash:hash,baselineHash:record?.data.releaseHash===hash?record.data.baselineHash:null,latestHash:null,state:'unavailable',checkedAt:at(c),matchedIds:[],totalPages:null,readPages:[],unreadablePages:[],partial:true,code:null};
 const started=Date.now(),fetcher=c.deps?.fetch??fetch;
 const response=await fetchSource(c,document.url,4_000_000,(url,options)=>fetcher(url,{...options,signal:AbortSignal.timeout(Math.max(1,12000-(Date.now()-started)))}));
 if(!response.ok)data.code=response.code;
 else if(new URL(response.finalUrl).hostname!==new URL(document.url).hostname)data.code='redirect_scope';
 else{
  const bytes=response.bytes;data.latestHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.slice().buffer as ArrayBuffer)),b=>b.toString(16).padStart(2,'0')).join('');
  let text='',pages:{page:number;text:string}[]=[];
  if(/application\/pdf/i.test(response.contentType)||bytes[0]===0x25&&bytes[1]===0x50){const pdf=await pdfDocument(bytes,8000);if(pdf){text=pdf.text;pages=pdf.pageTexts;data.totalPages=pdf.totalPages;data.readPages=pdf.readPages;data.unreadablePages=pdf.unreadablePages;data.partial=pdf.partial;}}
  else{text=htmlMain(new TextDecoder().decode(bytes)).text;data.partial=false;}
  if(!text.trim()){data.state='unreadable';data.code='text_unreadable';}
  else{for(const f of facts.filter(f=>f.documentId===id)){
    const fragments=f.quoteFragments??[{quote:f.quote,physicalPage:f.page,location:f.location}];
    if(fragments.every(q=>quoteMatches(q.physicalPage?pages.find(p=>p.page===q.physicalPage)?.text??'':text,q.quote)))data.matchedIds.push(f.id);
   }
   data.state=data.baselineHash&&data.baselineHash!==data.latestHash?'changed':data.matchedIds.length===facts.filter(f=>f.documentId===id).length?'matched':'missing_quote';
   data.baselineHash??=data.latestHash;
  }
 }
 data.authorityHash=await checkFingerprint(data);
 const guards=record?[]:[{sql:'NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=?)',vals:[c.owner,KIND.workspaceEvidenceCheck,checkId(id)]}];
 const result={documentId:id,version:p.baseVersion+1};
 await commit(c,{op,guards,create:record?[]:[{kind:KIND.workspaceEvidenceCheck,id:checkId(id),parentId:'professional-evidence',data,state:data.state}],change:record?[{rec:record,data,state:data.state}]:[],audit:[{action:'workspace.evidence_check',kind:KIND.workspaceEvidenceCheck,id:checkId(id),meta:{state:data.state}}]},()=>result);
 return result;
}
addRoutes([
 {method:'GET',path:'/workspace/evidence',handler:async(c,r)=>{const thread=r.query.get('thread')??'general';const plan=thread==='general'?null:await need<any>(c,KIND.plan,parse(z.string().regex(/^[\w-]{1,100}$/),thread));const school=r.query.get('school');const view=await evidenceProjection(c,school==='all'?null:school||plan?.data.japan?.schoolCode,targetFromPlan(plan));const taskResearch=plan?.data.japan?.applicationGuide?.programId?await (await import('./japan-application-research')).applicationResearchStatus(c,plan):null;return{...view,taskResearch};}},
 {method:'POST',path:'/workspace/evidence/:documentId/check',idempotency:'required',handler:(c,r)=>probe(c,r.params.documentId,r.body,r.op!)},
]);
