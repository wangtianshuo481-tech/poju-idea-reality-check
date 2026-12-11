// Read-only tools. The model selects a tool; the server resolves all identities, scopes and URLs.
import {type Ctx,type Plan,get,list,sha256} from './db';
import {KIND} from '../../unified/domain';
import {refRevision,refCurrent,referenceSearch} from './reflib';
import {facultyRecord} from './faculty-pilot';
import {japanEvidenceAuthority,matchesJapanAuthority} from './japan-evidence';
import {applicationProgramOption} from '../../unified/japan-application-guide';
import {contentLanguage} from '../../i18n/core';
import {fetchSource,pdfDocument} from './providers';
import {htmlMain} from '../../unified/source-import';
import {evidenceSources} from './professional-evidence';
import type {EvidencePin} from '../../unified/professional-evidence';
import type {TutorSource} from '../../unified/guide-tutor';
import type {AgentDecision,AgentReference,StudentAgent} from '../../unified/student-agent';
export type AgentPage={id:string;title:string;url:string};
export type AgentObservation={tool:Exclude<AgentDecision['action'],'finish'>;args:AgentDecision['args'];status:'completed'|'unavailable';result:unknown;sources:TutorSource[];links:StudentAgent['sources'];pages:AgentPage[];reference?:AgentReference;references?:AgentReference[];evidencePins?:EvidencePin[]};
const page=async(title:string,url:string):Promise<AgentPage>=>({id:'page-'+(await sha256(url)).slice(0,32),title:title.slice(0,300),url});
const https=(s:string)=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash;}catch{return false;}};
async function selected(c:Ctx,thread:string){return thread==='general'?null:await get<any>(c,KIND.plan,thread);}
/** Candidate reads remain bound to the current catalogue revision; a later revision is never silently substituted. */
export async function studentAgentReferencesCurrent(c:Ctx,references:AgentReference[]|undefined,guards:NonNullable<Plan['guards']>=[]){
 const mutable:AgentReference[]=[];
 for(const pin of references??[]){
  const current=await refCurrent(c,pin.kind,pin.id);
  if(!current||current.state!=='active'||current.rev!==pin.rev||current.hash!==pin.hash)return false;
  if(!(pin.kind==='jp_faculty'&&await facultyRecord(pin.id,pin.rev)))mutable.push(pin);
 }
 if(mutable.length)guards.push({sql:"NOT EXISTS(SELECT 1 FROM json_each(?) p WHERE NOT EXISTS(SELECT 1 FROM ref_items r WHERE r.kind=json_extract(p.value,'$.kind') AND r.id=json_extract(p.value,'$.id') AND r.rev=json_extract(p.value,'$.rev') AND r.hash=json_extract(p.value,'$.hash') AND r.state='active' AND r.rev=(SELECT MAX(rev) FROM ref_items x WHERE x.kind=r.kind AND x.id=r.id)))",vals:[JSON.stringify(mutable)]});
 return true;
}
export async function studentAgentPages(c:Ctx,thread:string):Promise<AgentPage[]>{
 const p=await selected(c,thread),j=p?.data.japan;if(!j)return[];
 const urls=(await japanEvidenceAuthority(c,j)).urls;
 const programme=j.applicationGuide?.programId?applicationProgramOption(j.schoolCode,j.applicationGuide.programId,contentLanguage(c.lang),j.degree):null;
 if(programme?.url)urls.unshift(programme.url);
 return Promise.all([...new Set(urls)].filter(https).slice(0,12).map(u=>page(programme?.url===u?programme.label:p!.data.title,u)));
}
/** Fixed library snapshots and current records participate in the calling conversation's basis guards. */
export async function studentAgentPins(c:Ctx,thread:string,guards:NonNullable<Plan['guards']>){
 const p=await selected(c,thread);const out:unknown[]=[],refs:{kind:string;id:string;rev:number;hash:string}[]=[];
 for(const r of p?.data.japan?.refs??[]){const row=await refRevision(c,r.kind,r.id,r.rev);out.push([r.kind,r.id,r.rev,row?.hash??null]);
  if(row&&!(r.kind==='jp_faculty'&&await facultyRecord(r.id,r.rev)))refs.push({kind:r.kind,id:r.id,rev:r.rev,hash:row.hash});
 }
 if(refs.length)guards.push({sql:"NOT EXISTS(SELECT 1 FROM json_each(?) x WHERE NOT EXISTS(SELECT 1 FROM ref_items r WHERE r.kind=json_extract(x.value,'$.kind') AND r.id=json_extract(x.value,'$.id') AND r.rev=json_extract(x.value,'$.rev') AND r.hash=json_extract(x.value,'$.hash')))",vals:[JSON.stringify(refs)]});
 if(p?.data.japan){const steps=await list<any>(c,KIND.step,{parentId:p.id,limit:80});for(const step of steps)out.push({step:step.id,instruction:step.data.instruction,rule:step.data.rule,doneWhen:step.data.doneWhen});
  if(steps.length)guards.push({sql:"NOT EXISTS(SELECT 1 FROM json_each(?) x WHERE NOT EXISTS(SELECT 1 FROM u_records r WHERE r.owner=? AND r.kind=? AND r.id=json_extract(x.value,'$.id') AND r.version=json_extract(x.value,'$.version') AND r.deleted_at IS NULL))",vals:[JSON.stringify(steps.map(x=>({id:x.id,version:x.version}))),c.owner,KIND.step]});
 }
 return out;
}
export async function executeStudentTool(c:Ctx,thread:string,decision:AgentDecision,observations:AgentObservation[],pages:AgentPage[]):Promise<AgentObservation>{
 const tool=decision.action as AgentObservation['tool'],args=decision.args;
 const result=(status:AgentObservation['status'],value:unknown,extra:Partial<AgentObservation>={}):AgentObservation=>({tool,args,status,result:value,sources:[],links:[],pages:[],...extra});
 if(observations.some(x=>x.tool===tool&&JSON.stringify(x.args)===JSON.stringify(args)))return result('unavailable',{reason:'Already executed with these arguments. Use its existing result.'});
 const p=await selected(c,thread);
 if(tool==='find_references'){
  const found=await referenceSearch(c,new URLSearchParams({kind:args.kind??'jp_school',q:args.query,limit:'6'}));
  const items=await Promise.all(found.items.map(async(x:any)=>{
   const row=await refRevision(c,x.kind,x.id,x.rev);if(!row)return null;
   return{kind:x.kind,id:x.id,rev:x.rev,hash:row.hash,sourceId:'reference-'+(await sha256({kind:x.kind,id:x.id,rev:x.rev,hash:row.hash})).slice(0,40),title:x.data.name??x.data.entity??x.data.skill?.entity??x.id,field:x.data.field??null,schoolCode:x.data.schoolCode??null,cardKind:x.data.cardKind??null,href:'#/japan/ref/'+x.kind+'/'+encodeURIComponent(x.id)+'?rev='+x.rev};
  }));
  const returned=items.filter((x):x is NonNullable<typeof x>=>x!==null);
  // Even a shortlist title/field is model input. Pin every returned candidate, not just later detailed reads.
  const references:AgentReference[]=returned.map(x=>({kind:x.kind,id:x.id,rev:x.rev,hash:x.hash}));
  return result('completed',{total:found.total,partial:true,meaning:'Catalogue matches only; not ranked or confirmed admissions eligibility. Read a returned sourceId with read_reference before using its method or official pages.',items:returned},{references});
 }
 if(tool==='read_reference'){
  const candidates=observations.filter(x=>x.tool==='find_references'&&x.status==='completed').flatMap(x=>{const r=x.result as {items?:unknown[]};return Array.isArray(r?.items)?r.items:[];}) as Array<AgentReference&{sourceId:string;title:string}>;
  const chosen=candidates.find(x=>x.sourceId===args.sourceId);
  if(!chosen)return result('unavailable',{reason:'sourceId must be a candidate returned by find_references in this request. No arbitrary IDs or URLs.'});
  const reference:AgentReference={kind:chosen.kind,id:chosen.id,rev:chosen.rev,hash:chosen.hash};
  if(!await studentAgentReferencesCurrent(c,[reference]))return result('unavailable',{reason:'This catalogue candidate changed or was withdrawn. Search again rather than substituting another revision.'});
  const row=await refRevision(c,reference.kind,reference.id,reference.rev);
  if(!row||row.hash!==reference.hash)return result('unavailable',{reason:'The exact candidate revision is no longer available.'});
  const d=row.data,s=d.skill;
  const urls=[d.site?.url,d.url,d.admissionsUrl,d.profileUrl,...(s?.sources??[]).map((x:any)=>x.url)].filter((x:unknown):x is string=>typeof x==='string'&&https(x));
  const professional=await evidenceSources(c,d.schoolCode??d.code??null);
  const availablePages=await Promise.all([...new Set<string>(urls)].slice(0,8).map(u=>page(chosen.title,u)));
  return result('completed',{kind:reference.kind,id:reference.id,revision:reference.rev,title:chosen.title,university:d.university??null,schoolCode:d.schoolCode??d.code??null,field:d.field??null,cardKind:d.cardKind??null,affiliations:d.affiliations??[],checkedOn:d.checkedOn??null,
   professionalEvidence:professional.bundle,
   method:s?{id:s.id,when:s.when,steps:s.steps,standard:s.standard,confirmed:s.confirmed,sources:s.sources}:null,
   meaning:'Current fixed catalogue information, not a live admissions rule or confirmed eligibility. Read availablePages for current official text; directories, schools, programmes, labs and faculty are distinct.'},
   {pages:[...availablePages,...await Promise.all(professional.bundle.documents.map(x=>page(x.title,x.url)))],reference,evidencePins:professional.pins,sources:professional.sources,links:professional.links});
 }
 if(tool!=='read_official_page'&&!p?.data.japan)return result('unavailable',{reason:'This tool needs an existing application project. To explore without choosing a school, use find_references, then read_reference and its official pages. Other teaching methods keep their own rules.'});
 if(tool==='read_selected_skill'&&p?.data.japan){
  const skills=[];
  for(const ref of p.data.japan.refs.slice(0,6)){const r=await refRevision(c,ref.kind,ref.id,ref.rev);if(!r)continue;const s=r.data.skill;
   skills.push({kind:ref.kind,id:ref.id,revision:ref.rev,title:ref.title,method:s?{id:s.id,when:s.when,steps:s.steps,standard:s.standard,confirmed:s.confirmed,sources:s.sources}:null,scope:'Library guidance, not verified current admissions requirements.'});}
  const steps=(await list<any>(c,KIND.step,{parentId:p.id,limit:80})).sort((a,b)=>a.data.order-b.data.order).slice(0,20).map(x=>({id:x.id,instruction:String(x.data.instruction??'').slice(0,1200),why:String(x.data.why??'').slice(0,400),fields:x.data.artifact?.fields??[],doneWhen:String(x.data.doneWhen??'').slice(0,600),ref:x.data.ref}));
  if(!steps.length&&!skills.some(x=>x.method))return result('unavailable',{reason:'No executable method content is attached to this reference yet.'});
  return result('completed',{skills,steps,partial:steps.length===20,methods:p.data.guideMethods??[],meaning:'Frozen task instructions; no task state or grading rule was changed.'});
 }
 if(tool==='read_application'&&p?.data.japan){
  const {applicationGuideView}=await import('./japan-application-guide');const v=await applicationGuideView(c,p);
  const professional=await evidenceSources(c,p.data.japan.schoolCode);
  return result('completed',{professionalEvidence:professional.bundle,stage:v.stage,target:v.sourceDetails.target,program:v.learnerProfile.program,question:v.question,personalAnswers:v.learnerProfile.personalAnswers,checklist:v.checklist,latestOwnDraft:v.learnerProfile.latestOwnDraft,meaning:'Saved choices and material status; not formal submission or acceptance. Latest explicit user statements in the conversation take priority over missing form values.'},{evidencePins:professional.pins,sources:professional.sources,links:professional.links});
 }
 if(tool==='read_official_page'){
  const chosen=pages.find(x=>x.id===args.sourceId);if(!chosen)return result('unavailable',{reason:'sourceId must be one of the server-provided availablePages. No arbitrary URLs.'});
  const authority=p?.data.japan?await japanEvidenceAuthority(c,p.data.japan):{urls:[]};
  const candidateObservations=observations.filter(x=>x.tool==='read_reference'&&x.status==='completed'&&x.reference);
  if(!await studentAgentReferencesCurrent(c,candidateObservations.map(x=>x.reference!)))return result('unavailable',{reason:'A read catalogue candidate changed or was withdrawn. Search and read it again before using its official pages.'});
  const candidateUrls=candidateObservations.flatMap(x=>x.pages.map(p=>p.url));
  const allowed=[...authority.urls,...candidateUrls,...(p?.data.japan?await studentAgentPages(c,thread):[]).map(x=>x.url)];
  if(!https(chosen.url)||!matchesJapanAuthority(chosen.url,allowed))return result('unavailable',{reason:'URL is outside selected official sources.'});
  const fetched=await fetchSource(c,chosen.url,1_000_000);
  if(!fetched.ok)return result('unavailable',{reason:fetched.code});
  if(!matchesJapanAuthority(fetched.finalUrl,allowed))return result('unavailable',{reason:'Redirect left the authorized institution scope.'});
  const isPdf=/application\/pdf/i.test(fetched.contentType),raw=isPdf?'':new TextDecoder().decode(fetched.bytes);
  const pdf=isPdf?await pdfDocument(fetched.bytes,10000):null;const full=isPdf?pdf?.text:/html/i.test(fetched.contentType)?htmlMain(raw).text:raw;
  if(!full?.trim())return result('unavailable',{reason:'No readable text in this document.'});
  const sourceId='agent:'+chosen.id,body=full.slice(0,4000),discovered:AgentPage[]=[];
  if(!isPdf)for(const match of raw.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
   let url:URL;try{url=new URL(match[1].replace(/&amp;/g,'&'),fetched.finalUrl);url.hash='';}catch{continue;}
   if(!https(url.href)||!matchesJapanAuthority(url.href,allowed)||pages.some(x=>x.url===url.href)||discovered.some(x=>x.url===url.href))continue;
   if(!/admiss|apply|exam|graduate|\.pdf|入試|募集|出願|大学院|研究科/i.test(url.href+' '+match[2]))continue;
   discovered.push(await page(match[2].replace(/<[^>]+>/g,'').trim()||url.pathname,url.href));if(discovered.length===8)break;
  }
  const link={id:sourceId,title:chosen.title,url:fetched.finalUrl,fetchedAt:fetched.fetchedAt,partial:full.length>4000||!!pdf?.partial};
  return result('completed',{title:chosen.title,url:fetched.finalUrl,fetchedAt:fetched.fetchedAt,partial:link.partial,readChars:body.length,totalPages:pdf?.totalPages??null,readPages:pdf?.pageTexts.filter(p=>p.start<body.length).map(p=>p.page)??[],unreadablePages:pdf?.unreadablePages??[],meaning:'A read source is not a verified requirement. Preserve the physical page and all scope conditions.'},
   {sources:[{id:sourceId,title:chosen.title,text:body,kind:'material'}],links:[link],pages:discovered});
 }
 return result('unavailable',{reason:'Unsupported tool.'});
}
