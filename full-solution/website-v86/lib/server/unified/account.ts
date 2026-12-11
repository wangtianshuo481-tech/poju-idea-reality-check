import {marketInterestSchema,marketEventSchema} from '../../unified/market';
import {experienceCaseSchema,experienceEventSchema} from '../../unified/experience';
import {opsReviewSchema,serviceIssueSchema} from '../../unified/operations';
// 工作台、账户设置与示例空间 (2026-11-12): the workbench summary (what is running, what waits for the person, what is ready,
// today's next step, what failed), connection status, money budget settings and usage, the in-site inbox, data export,
// deletion of the unified workspace data, restore from an export file into an empty workspace, and the separate sample
// space. The sample space lives under its own owner
// namespace, is always labelled, and never counts toward usage or results.
import {z} from 'zod';
import {practiceFromSchema} from '../../unified/work-growth';
import {isOperator} from './reflib';
import {trialStatus} from './usage-entitlements';
import {priceFor} from '../../unified/budget-logic';
import {type Ctx,list,get,commit,need,at,audit,uid,DEMO_PREFIX,sha256} from './db';
import {tutorStepBasis} from '../../unified/guide-tutor';
import {growthProjectSchema,growthMethodSchema,growthActionSchema,growthReviewSchema,growthHandoffSchema} from '../../growth/domain';
import {workspaceContextSchema,contextDecisionSchema,contextProblems} from '../../unified/workspace-context';
import {taskManagementSchema,taskManagementKey} from '../../unified/workspace-task-management';
import {deliveryTrialSchema,deliveryFeedbackSchema} from '../../unified/skill-delivery';
import {draftSchema,semverCmp} from '../../unified/skill-draft';
import {guidanceSchema,contentHash,canonical} from '../../unified/skill-schema';
import {studentProfileSchema,workspaceMessageSchema} from '../../unified/student-admissions';
import {artifactRecordId,workspaceArtifactSchema,workspaceArtifactRevisionSchema} from '../../unified/workspace-artifact';
import {evidenceCheckSchema} from '../../unified/professional-evidence';
import {savedShelfSchema,shelfCollectionSchema,shelfRecordId,shelfTargetKey,collectionNameKey,SHELF_LIMIT,COLLECTION_LIMIT} from '../../unified/library-shelf';
import {learningPathSchema,pathTargetVersion,PATH_LIMIT} from '../../unified/learning-path';
import {addRoutes,parse} from './api';
import {budgetConfig,saveBudget,monthSpend,ledgerRows} from './budget';
import {modelFor,searchFor,channelStatus,CHANNELS} from './providers';
import {jobsOfTarget} from './jobs';
import {uFail,UnifiedError} from '../../unified/errors';
import {FACULTY_SHORTLIST_LIMIT,facultyShortlistId,facultyShortlistPin} from '../../unified/faculty-shortlist';
import {KIND,PRODUCT_KEYS,type CaseData,type RunData,type PlanData,type StepData,type NoticeData,type SkillData,type FeedbackData} from '../../unified/domain';
import {isTerminalRun} from '../../unified/domain';
import {TRIAL_TEMPLATE} from '../../unified/guide-logic';
import {translate} from '../../i18n/core';
import {CATALOG} from '../../i18n/catalog';
import {WORKSPACE_BACKUP_PREFIX,rememberWorkspaceBackup,prepareWorkspaceBackupRestore} from './workspace-backup';

/** Modules add sample-space content here (each seed runs inside the sample namespace only). */
const SEEDS:{name:string;run:(c:Ctx)=>Promise<void>}[]=[];
export function registerDemoSeed(name:string,run:(c:Ctx)=>Promise<void>){if(!SEEDS.some(x=>x.name===name))SEEDS.push({name,run});}

async function health(c:Ctx){
 const model=await modelFor(c).healthCheck();const search=searchFor(c);
 const tables=await c.db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name LIKE 'u_%'").first<{n:number}>();
 // a real search also needs a search price, or the exploration skips it (2026-11-15)
 const sp=search.kind==='openai_web_search'?priceFor((await budgetConfig(c)).value,String(c.env.OPENAI_MODEL||'gpt-5.4-mini')):null;
 return{model:{...model,access:await trialStatus(c),canManageAI:(await import('./reflib')).isOperator(c)},search:{kind:search.kind,connected:search.kind!=='none',priced:search.kind!=='openai_web_search'||(!!sp&&sp.searchPerCall!==null)},channels:CHANNELS.map(ch=>({channel:ch,...channelStatus(ch)})),demo:c.demo,tables:Number(tables?.n??0),
  worker:await lastWorker(c)};
}
async function lastWorker(c:Ctx){const r=await c.db.prepare('SELECT MAX(started_at) at FROM u_job_attempts WHERE owner=?').bind(c.owner).first<{at:string|null}>();return{lastSliceAt:r?.at??null};}

async function workbench(c:Ctx){
 // an author's trial (v3 M04) is not one of their matters
 const cases=(await list<CaseData>(c,KIND.case,{limit:50})).filter(x=>x.data.status==='active'&&!(x.data as {trial?:boolean}).trial);
 const runs=await list<RunData>(c,KIND.run,{limit:50});
 const plans=(await list<PlanData>(c,KIND.plan,{limit:50})).filter(p=>(p.data.state==='active'||p.data.state==='paused')&&!(p.data as {trial?:boolean}).trial);
 const steps:any[]=[];for(const p of plans){if(!p.data.currentStepId)continue;const st=await get<StepData>(c,KIND.step,p.data.currentStepId);if(st)steps.push({planId:p.id,planTitle:p.data.title,planState:p.data.state,stepId:st.id,instruction:st.data.instruction,doneWhen:st.data.doneWhen,state:st.data.state});}
 const humanReview=[];for(const f of await list<FeedbackData&{planId?:string}>(c,KIND.feedback,{state:'needs_human',limit:50})){const st=await get<StepData>(c,KIND.step,f.data.stepId);const planId=f.data.planId??st?.data.planId??null;if(planId&&(await get<{trial?:boolean}>(c,KIND.plan,planId))?.data.trial)continue;humanReview.push({feedbackId:f.id,stepId:f.data.stepId,attemptId:f.data.attemptId,planId,title:st?.data.instruction??''});}
 const failedJobs=(await c.db.prepare("SELECT id,kind,target_id,error_class,error_message,updated_at FROM u_jobs WHERE owner=? AND state='failed' ORDER BY updated_at DESC LIMIT 20").bind(c.owner).all<any>()).results;
 const notices=(await list<NoticeData>(c,KIND.notice,{limit:20})).filter(n=>!n.data.readAt).map(n=>({id:n.id,...n.data}));
 const skills=await list<SkillData>(c,KIND.skill,{limit:50});
 return{
  demo:c.demo,
  running:runs.filter(r=>!isTerminalRun(r.data.state)&&r.data.state!=='draft').map(r=>({id:r.id,question:r.data.question,state:r.data.state,stage:r.data.stage,counts:r.data.counts})),
  decisions:[
   ...runs.filter(r=>r.data.state==='needs_critical_input'||r.data.state==='ready'||r.data.state==='draft').map(r=>({type:'run_input',id:r.id,title:r.data.question,state:r.data.state})),
   ...humanReview.map(h=>({type:'human_review',id:h.feedbackId,planId:h.planId,title:h.title,state:'needs_human'})),
  ],
  ready:[
   ...runs.filter(r=>r.data.state==='completed'||r.data.state==='completed_with_gaps').slice(0,10).map(r=>({type:'exploration',id:r.id,title:r.data.question,state:r.data.state,at:r.data.endedAt})),
   ...skills.filter(s=>s.data.state==='published').slice(0,10).map(s=>({type:'skill',id:s.id,title:s.data.title,state:s.data.state,at:s.updatedAt})),
  ],
  today:steps.filter(s=>s.planState==='active').slice(0,5),
  failed:[...failedJobs.map(j=>({type:'job',id:j.id,kind:j.kind,targetId:j.target_id,error:j.error_message,at:j.updated_at})),...runs.filter(r=>r.data.state==='failed').map(r=>({type:'exploration',id:r.id,kind:'exploration',targetId:r.id,error:r.data.error,at:r.data.endedAt}))].slice(0,20),
  cases:cases.map(x=>({id:x.id,title:x.data.title,goal:x.data.goal,updatedAt:x.updatedAt})),
  notices,
 };
}

/** v3 B08 (2026-11-15): in the account export the text chunks of a deleted material are left out, and words quoted
 *  from a material deleted since (in an exploration's situation, a saved Markdown export, a G06 preview, or a step
 *  rewritten from it) are withheld, as they are on every page. */
function withheld(kind:string,data:any,deleted:boolean,gone:(m:unknown)=>boolean){
 if(kind===KIND.chunk&&deleted)return{withheld:true};
 if(kind===KIND.run&&Array.isArray(data?.situation))return{...data,situation:data.situation.map((x:any)=>gone(x?.source?.materialId)?{...x,source:{type:x.source.type,materialId:x.source.materialId,gone:true}}:x)};
 if(kind===KIND.exportDoc&&Array.isArray(data?.quotedMaterials)&&data.quotedMaterials.some(gone))return{...data,text:'',withheld:true};
 if(kind===KIND.materialImpact&&gone(data?.materialId))return{...data,changes:(data.changes??[]).map((x:any)=>({...x,quote:null}))};
 if(kind===KIND.step&&data?.revisedFrom&&gone(data.revisedFrom.materialId)){const {prior:_p,...rf}=data.revisedFrom;return{...data,revisedFrom:{...rf,quote:null}};}
 return data;
}
async function exportAll(c:Ctx){
 const rows=(await c.db.prepare("SELECT kind,id,parent_id,case_id,version,state,created_at,updated_at,deleted_at,data FROM u_records WHERE owner=? AND kind NOT IN ('upload_token','download_token') ORDER BY kind,created_at").bind(c.owner).all<any>()).results;
 const blobs=(await c.db.prepare('SELECT material_id,COUNT(*) parts,SUM(LENGTH(data)) bytes FROM u_blobs WHERE owner=? GROUP BY material_id').bind(c.owner).all<any>()).results;
 const auditRows=(await c.db.prepare('SELECT at,actor,action,object_kind,object_id,meta FROM u_audit WHERE owner=? ORDER BY at').bind(c.owner).all<any>()).results;
 // v3 B08: what the person deleted is not written out again — the text of a deleted material, and words quoted from it
 const live=new Set(rows.filter((r:any)=>r.kind===KIND.material&&!r.deleted_at).map((r:any)=>r.id));const goneMat=(m:unknown)=>typeof m==='string'&&!!m&&!live.has(m);
 const byKey=new Map(rows.map((r:any)=>[r.kind+':'+r.id,{...r,data:JSON.parse(r.data)}]));
 const consentRows=rows.filter((r:any)=>r.kind===KIND.consent).map((r:any)=>({caseId:r.parent_id,...JSON.parse(r.data)}));
 const selfCases=new Set(rows.filter((r:any)=>r.kind===KIND.self&&!r.deleted_at).map((r:any)=>r.case_id));
 const researchForExport=(d:any)=>{
  const plan:any=byKey.get(KIND.plan+':'+d.planId);
  const readable=(id:unknown,hash?:unknown)=>{if(typeof id!=='string'||!id||!plan||plan.deleted_at||!(plan.data.materialIds??[]).includes(id))return false;
   const m:any=byKey.get(KIND.material+':'+id);if(!m||m.deleted_at||m.data.parse?.state!=='parsed'||hash!==undefined&&m.data.hash!==hash)return false;
   const known=consentRows.filter((k:any)=>k.caseId===plan.data.caseId&&k.objectKind==='material'&&k.objectId===id);
   return!(selfCases.has(plan.data.caseId)||known.length)||known.some((k:any)=>!k.revokedAt);
  };
  const sources=Array.isArray(d.sources)?d.sources:[],requirements=Array.isArray(d.requirements)?d.requirements:[];
  const blocked=new Set(sources.filter((s:any)=>s.materialId&&!readable(s.materialId,s.hash)).map((s:any)=>s.materialId));
  for(const r of requirements)if(r.materialId&&!readable(r.materialId))blocked.add(r.materialId);
  if(!blocked.size&&!requirements.some((r:any)=>r.quote&&!r.materialId))return d;
  // Research stores extracted title/error metadata and requirement quotes, not document bodies. Rebuild the redacted
  // shape explicitly so a withheld source cannot survive in an unrecognized derived-text field from an older import.
  const keptSources=sources.map((s:any)=>blocked.has(s.materialId)?{url:s.url,finalUrl:null,title:'',materialId:s.materialId,hash:null,fetchedAt:s.fetchedAt,status:'failed',error:'资料已不可用，原文不再展示。'}:s);
  const keptRequirements=requirements.map((r:any)=>blocked.has(r.materialId)||r.quote&&!r.materialId?{key:r.key,quote:null,url:null,materialId:r.materialId??null,status:'pending',reasons:['material_unavailable']}:r);
  return{planId:d.planId,programId:d.programId,basisHash:d.basisHash,url:d.url,title:d.title,state:d.state==='ready'?(keptSources.some((s:any)=>s.status==='read')?'partial':'failed'):d.state,
   jobId:d.jobId,startedAt:d.startedAt,finishedAt:d.finishedAt,error:{code:'source_unavailable',message:'资料已不可用，原文不再展示。'},sources:keptSources,requirements:keptRequirements,materialIds:d.materialIds,queue:[],withheld:true};
 };
 const stepHashes=new Map<string,Promise<string>>();
 const tutorReadable=async(d:any)=>{const plan:any=byKey.get(KIND.plan+':'+d.planId),step:any=byKey.get(KIND.step+':'+d.stepId);
  if(!plan||!step||plan.deleted_at||step.deleted_at||step.data.planId!==d.planId||!d.basis||!Array.isArray(d.basis.materials))return false;
  const vid=d.basis.skillVersionId,v:any=vid?byKey.get(KIND.skillVersion+':'+vid):null;
  // Account backups already omit shared lesson copies; their derived tutor text must follow the same boundary.
  if(vid&&(!v||v.deleted_at||v.data.sharedFrom||v.data.sharedCopy||v.data.state==='disabled'||/^sv-/.test(vid)))return false;
  stepHashes.set(step.id,stepHashes.get(step.id)??sha256(tutorStepBasis(step.data)));
  if(d.basis.stepHash!==await stepHashes.get(step.id))return false;
  if(d.basis.application||d.applicationContext){
   // Reuse tutoring's server-owned snapshot and permission checks; translated display text is not a new basis.
   const {tutorBasisAvailable}=await import('./guide');
   const currentPlan=await get<any>(c,KIND.plan,d.planId),currentStep=await get<any>(c,KIND.step,d.stepId);
   if(!currentPlan||!currentStep||!await tutorBasisAvailable(c,currentPlan,currentStep,d))return false;
  }
  for(const ref of d.basis.materials){const m:any=byKey.get(KIND.material+':'+ref.id);if(!m||m.deleted_at||m.version!==ref.version||m.data.hash!==ref.hash||!(plan.data.materialIds??[]).includes(ref.id))return false;
   const known=consentRows.filter((k:any)=>k.caseId===plan.data.caseId&&k.objectKind==='material'&&k.objectId===ref.id);
   if((selfCases.has(plan.data.caseId)||known.length)&&!known.some((k:any)=>!k.revokedAt))return false;
  }return true;
 };
 // Independent artifact bodies inherit the original message's permissions, including every historical revision.
 const blockedExplore=new Set<string>();for(const r of rows.filter(r=>r.kind===KIND.run)){const d=JSON.parse(r.data);if(d.workspaceOrigin&&!(await(await import('./workspace-exploration')).workspaceExploreAccess(c,d)).readable)blockedExplore.add(r.id);}
 const exportRows=[];const archiveMessages=new Set<string>(),groups=new Map<string,any[]>();
 for(const row of rows)if(row.kind===KIND.workspaceArtifact||row.kind===KIND.workspaceArtifactRevision){const d=JSON.parse(row.data),key=d.messageId+':'+d.index+':'+d.originHash;const group=groups.get(key)??[];group.push({...row,data:d});groups.set(key,group);}
 const readableGroups=new Set<string>(),artifactReadChecks=new Map<string,Promise<unknown>>();
 for(const [key,group]of groups){let readable=true;for(const row of group){if(!await(await import('./workspace-artifacts')).workspaceArtifactReadable(c,row.data,artifactReadChecks)){readable=false;break;}}if(readable){readableGroups.add(key);for(const row of group){archiveMessages.add(row.data.messageId);for(const pin of row.data.provenance??[])archiveMessages.add(pin.messageId);}}}
 for(const row of rows){const derived=JSON.parse(row.data);if(blockedExplore.has(row.id)||blockedExplore.has(row.parent_id??'')||blockedExplore.has(derived.runId??''))continue;if(row.kind===KIND.workspaceArtifact||row.kind===KIND.workspaceArtifactRevision){const d=JSON.parse(row.data);if(!readableGroups.has(d.messageId+':'+d.index+':'+d.originHash))continue;}exportRows.push(row);}
 await audit(c,'account.export','account',c.account,{records:exportRows.length});
 const exported={format:'poju-unified-export',version:1,exportedAt:at(c),demo:c.demo,
  note:'只包含当前账户在统一工作台里的内容。原文件不内嵌，可在资料页逐个下载（下面列出大小）。旧版功能的数据用「更多 → 旧版」里的备份导出。',
  // the person's explicit choices that are not records: their default materials (v3 G06)
  settings:Object.fromEntries((await c.db.prepare("SELECT name,data FROM u_settings WHERE owner=? AND name IN ('guide.default_materials')").bind(c.owner).all<{name:string;data:string}>()).results.map(s=>[s.name,JSON.parse(s.data)])),
  records:await Promise.all(exportRows.map(async r=>{let data=withheld(r.kind,JSON.parse(r.data),!!r.deleted_at,goneMat);
   if(r.kind==='japan_application_research')data=researchForExport(data);
   if(r.kind===KIND.tutorQuestion&&!await tutorReadable(data))data={...data,applicationContext:undefined,answer:null,basis:{...data.basis,sourceTitles:[]},withheld:true};
   if(r.kind===KIND.workspaceMessage&&!archiveMessages.has(r.id)&&!await (await import('./student-admissions')).workspaceMessageReadable(c,data))data={...data,answer:null,agent:null,deliverables:[],revisionProposal:null};
   if(r.kind===KIND.shelfItem&&(data.target?.kind==='share'||data.target?.kind==='version'&&(byKey.get(KIND.skillVersion+':'+data.target.id) as any)?.data?.sharedFrom))data={...data,label:''};
   if(r.kind===KIND.learningPath)data={...data,units:data.units.map((unit:any)=>({...unit,label:unit.target.kind==='share'||(byKey.get(KIND.skillVersion+':'+unit.target.id) as any)?.data?.sharedFrom?'':unit.label}))};
   // a copy of a skill someone shared: the content is the author's, so only what it was is written (D3 review)
   if(r.kind===KIND.skillVersion&&data.sharedFrom)return{...r,data:{sharedCopy:true,title:data.guidance?.title??'',version:data.version??'',grantId:data.sharedFrom.grantId}};
   if(r.kind===KIND.teacherReview)return{...r,data:{field:data.field,comment:data.comment,returnedAt:data.returnedAt}};
   return{...r,data};})),originalFiles:blobs,ledger:await ledgerRows(c,undefined,10000),audit:auditRows.map(a=>({...a,meta:JSON.parse(a.meta)}))};
 await rememberWorkspaceBackup(c,exported.records);
 return exported;
}
const DELETE_PHRASE='删除统一工作台数据';
/** The confirmation phrase in the page language; any of the three languages is accepted. */
const phraseFor=(c:Ctx)=>translate(CATALOG,c.lang,DELETE_PHRASE);
const PHRASES=()=>new Set([DELETE_PHRASE,translate(CATALOG,'en',DELETE_PHRASE),translate(CATALOG,'ja',DELETE_PHRASE)]);
async function deletionPreview(c:Ctx){
 const r=(await c.db.prepare('SELECT kind,COUNT(*) n FROM u_records WHERE owner=? GROUP BY kind').bind(c.owner).all<{kind:string;n:number}>()).results;
 const blobs=await c.db.prepare('SELECT COUNT(DISTINCT material_id) n FROM u_blobs WHERE owner=?').bind(c.owner).first<{n:number}>();
 const running=await c.db.prepare("SELECT COUNT(*) n FROM u_jobs WHERE owner=? AND state IN ('queued','running')").bind(c.owner).first<{n:number}>();
 return{records:r,originalFiles:Number(blobs?.n??0),runningJobs:Number(running?.n??0),phrase:phraseFor(c),
  keeps:['体验权益、使用和资金记录；防止删除后重复领取。','已经发生的模型费用记录（只有金额、token 数和时间，没有内容），用于对账','用于本人备份恢复的校验指纹（不含正文、资料或方法授权）','一条“已删除”的审计记录'],
  notIncluded:['旧版功能（「更多 → 旧版」）的数据：它们有自己的备份和删除方式'],
  backups:'本机没有对统一工作台做自动备份；你之前手动导出的文件不会被这次删除影响，需要自己删除。'};
}
async function deleteAll(c:Ctx,body:unknown){
 const p=parse(z.object({phrase:z.string()}).strict(),body);if(!PHRASES().has(p.phrase.trim()))uFail('VALIDATION_FAILED','确认语不对，没有删除。');
 const o=c.owner;
 await c.db.batch([
  c.db.prepare("UPDATE u_jobs SET cancel_requested=1,state=CASE WHEN state='queued' THEN 'cancelled' ELSE state END WHERE owner=?").bind(o),
  c.db.prepare('DELETE FROM u_blobs WHERE owner=?').bind(o),
  c.db.prepare('DELETE FROM u_records WHERE owner=?').bind(o),
  c.db.prepare('DELETE FROM u_events WHERE owner=?').bind(o),
  c.db.prepare('DELETE FROM u_deliveries WHERE owner=?').bind(o),
  c.db.prepare('DELETE FROM u_ops WHERE owner=?').bind(o),
  c.db.prepare("DELETE FROM u_settings WHERE owner=? AND name!='budget' AND (name NOT LIKE 'budget.%' OR name='budget.request') AND substr(name,1,?)!=?").bind(o,WORKSPACE_BACKUP_PREFIX.length,WORKSPACE_BACKUP_PREFIX),
  c.db.prepare('DELETE FROM u_audit WHERE owner=?').bind(o),
 ]);
 await audit(c,'account.delete_unified','account',c.account,{});
 return{deleted:true};
}

// ——— restore from an export file ——————————————————————————————————————————————
// Only into an empty workspace, so two sets of data never mix. Records keep their ids, versions, states, timestamps and
// relations and are written for the caller (the file names no owner). The file never holds original file bytes, so
// materials come back with text and chunks and are marked `originalMissing`. Nothing is queued: unfinished explorations
// are stopped as failed, AI requests that were waiting are marked failed (they can be asked again), reminders come back
// paused and notices read. The old account's money ledger and audit trail stay out. Inserts go in batches of at most
// 100 statements; if one fails, everything this import wrote is removed again.
const IMPORT_KINDS:[string,...string[]]=['japan_application_research',...Object.values(KIND).filter(k=>k!==KIND.upload&&k!==KIND.download)];
const IMPORT_MAX=50_000,IMPORT_BATCH=100;
const stampS=z.string().max(40).refine(v=>!Number.isNaN(Date.parse(v)));
const refS=z.string().regex(/^[\w-]{0,100}$/);
const importRecord=z.object({kind:z.enum(IMPORT_KINDS),id:z.string().regex(/^[\w-]{1,100}$/),parent_id:refS,case_id:refS,version:z.number().int().min(1).max(1_000_000_000),
 state:z.string().max(100),created_at:stampS,updated_at:stampS,deleted_at:stampS.nullable(),data:z.record(z.unknown())});
type ImportRow=z.output<typeof importRecord>;
// Restore validates the creator's readable history without treating imported declarations or tests as new authority.
// Keep extension fields (upstream/import metadata, old diffs) intact; only the core envelope is required here.
const creatorRef=z.string().regex(/^[\w-]{1,100}$/),creatorHash=z.string().regex(/^[a-f0-9]{64}$/);
const creatorInt=z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const creatorSkillSchema=z.object({deliveryContract:z.literal('v1').optional(),slug:z.string().max(160),title:z.string().max(160),
 draft:draftSchema,draftHash:creatorHash,draftVersion:creatorInt,
 provenance:z.record(z.enum(['author_material','ai_derived','author_confirmed'])),materialIds:z.array(creatorRef).max(30),
 confirmedTests:z.array(z.string().min(1).max(100)).max(30),authorConfirmedAt:stampS.nullable(),rightsConfirmedAt:stampS.nullable(),
 visibility:z.enum(['private','group','public_requested']),group:z.array(z.string().min(1).max(80)).max(50),latestVersionId:creatorRef.nullable(),
 state:z.enum(['draft','published','withdrawn','disabled'])}).passthrough();
const creatorVerdict=z.enum(['pass','fail','unchecked']);
const creatorResultSchema=z.object({testId:z.string().min(1).max(100),category:z.string().max(80).nullable(),inferred:z.boolean(),
 verdict:creatorVerdict,reason:z.string().max(12000),trace:z.array(z.object({at:z.string().max(80),ok:z.boolean(),detail:z.string().max(12000)}).passthrough()),
 output:z.unknown(),input:z.record(z.unknown()).optional(),expected:z.string().max(600).optional(),step:z.string().max(100).optional(),persona:z.string().max(100).nullable().optional()
}).passthrough().refine(r=>Object.prototype.hasOwnProperty.call(r,'output'));
const creatorTestSchema=z.object({skillId:creatorRef,contentHash:z.union([creatorHash,z.literal('')]),results:z.array(creatorResultSchema).max(30),
 complete:z.boolean(),at:stampS,n:creatorInt,draftVersion:creatorInt,confirmedAtRun:z.array(z.string().min(1).max(100)).max(30),restored:z.boolean().optional()
}).passthrough().refine(r=>r.contentHash!==''||r.restored===true);
const creatorVersionSchema=z.object({skillId:creatorRef,version:guidanceSchema.shape.version,guidance:guidanceSchema,contentHash:creatorHash,
 publishedAt:stampS,testRunIds:z.array(creatorRef),state:z.enum(['published','withdrawn','disabled']),changelog:z.string().max(2000),system:z.boolean()}).passthrough();
/** Exploration states that need no job to stay meaningful. */
const RUN_KEEP=new Set(['completed','completed_with_gaps','failed','cancelled','draft','needs_critical_input','ready']);
const RUN_STOPPED='导入前没有完成，已停止；可以修订后重新开始。';
const UNDERSTAND_STOPPED='导入前没有整理完，请重新整理。';
const TASK_STOPPED='导入前没有完成，已停止；可以重新发起。';
const NO_ORIGINAL='这份资料的原文件不在这个账户里（导入时只带回了文字），请重新上传原文件。';

/** Validate an export file. Problems are listed (the first 50) instead of stopping at the first one. */
function checkExport(file:unknown){
 const problems:{message:string}[]=[];let total=0;const rows:ImportRow[]=[];
 const add=(message:string)=>{total++;if(problems.length<50)problems.push({message});};
 const f=file as any;
 if(!f||typeof f!=='object'||Array.isArray(f)||f.format!=='poju-unified-export'){add('这不是统一工作台的导出文件。');return{rows,problems,total,exportedAt:null};}
 if(f.version!==1)add('导出文件的版本不对：这里只能读取版本 1。');
 if(f.demo===true)add('这是示例空间的导出文件：示例内容不能恢复到你的真实空间。');
 const exportedAt=typeof f.exportedAt==='string'&&!Number.isNaN(Date.parse(f.exportedAt))?f.exportedAt.slice(0,40):null;
 if(!Array.isArray(f.records)){add('导出文件里没有记录列表。');return{rows,problems,total,exportedAt};}
 if(f.records.length>IMPORT_MAX){add(`记录超过 ${IMPORT_MAX} 条上限，没有读取。`);return{rows,problems,total,exportedAt};}
 const seen=new Set<string>(),shelfTargets=new Set<string>(),collectionNames=new Set<string>();let shortlistCount=0,shelfCount=0,collectionCount=0,pathCount=0;
 (f.records as unknown[]).forEach((r,i)=>{
  const p=importRecord.safeParse(r);
  if(!p.success){const at0=p.error.issues[0]?.path[0];
   if(at0==='kind')add(`第 ${i+1} 条记录的类型「${String((r as any)?.kind).slice(0,40)}」不能导入。`);
   else if(at0==='id')add(`第 ${i+1} 条记录的编号不合格：只能是 1–100 位字母、数字、- 或 _。`);
   else add(`第 ${i+1} 条记录的格式不对：${[...new Set(p.error.issues.slice(0,4).map(x=>x.path.join('.')||'(record)'))].join(', ')}。`);
   return;}
  if(p.data.kind===KIND.serviceIssue){
   const issue=serviceIssueSchema.safeParse(p.data.data);
   if(!issue.success||p.data.parent_id!==(issue.data.thread??'')||p.data.case_id||p.data.state!==(issue.data.restored?'archived':'open')){add('运营核对记录格式不完整。');return;}
  }
  if(p.data.kind===KIND.opsReview&&(!opsReviewSchema.safeParse(p.data.data).success||p.data.parent_id!==p.data.data.sourceId||!/^ops-[a-f0-9]{64}$/.test(p.data.id))){add('运营核对记录格式不完整。');return;}
  if(p.data.kind===KIND.experienceCase&&!experienceCaseSchema.safeParse(p.data.data).success||p.data.kind===KIND.experienceEvent&&(!experienceEventSchema.safeParse(p.data.data).success||p.data.parent_id!==p.data.data.caseId)){add('体验与反馈记录格式不完整。');return;}
  if(p.data.kind===KIND.marketInterest){const v=marketInterestSchema.safeParse(p.data.data);if(!v.success||p.data.parent_id||p.data.case_id||p.data.deleted_at||p.data.state!==v.data.state||v.data.scope!=='self'||p.data.version!==v.data.sequence+1){add('试用意向记录格式不完整。');return;}}
  if(p.data.kind===KIND.marketEvent){const v=marketEventSchema.safeParse(p.data.data);if(!v.success||p.data.parent_id!==v.data.interestId||p.data.case_id||p.data.deleted_at||p.data.state!==v.data.state||p.data.version!==1){add('试用意向处理记录格式不完整。');return;}}
  const key=p.data.kind+'/'+p.data.id;
  if(seen.has(key)){add(`第 ${i+1} 条记录和前面的一条重复（类型和编号都相同）。`);return;}
  if(p.data.kind===KIND.plan&&(p.data.data as any).practiceFrom&&!practiceFromSchema.safeParse((p.data.data as any).practiceFrom).success){add('备份中的复练来源格式不正确。');return;}
  if(p.data.kind===KIND.attempt&&(p.data.data as any).assessmentBasis!==undefined&&!/^[a-f0-9]{64}$/.test(String((p.data.data as any).assessmentBasis))){add('备份中的作品检查依据格式不正确。');return;}
  if(p.data.kind===KIND.skillDeliveryTrial){const d=deliveryTrialSchema.safeParse(p.data.data);if(!d.success||d.data.skillId!==p.data.parent_id){add('备份中的方法试用记录格式不正确。');return;}}
  if(p.data.kind===KIND.skillDeliveryFeedback){const d=deliveryFeedbackSchema.safeParse(p.data.data);if(!d.success||d.data.skillId!==p.data.parent_id||d.data.state!==p.data.state){add('备份中的方法改进记录格式不正确。');return;}}
  if(p.data.kind===KIND.skill){const d=creatorSkillSchema.safeParse(p.data.data);if(!d.success||d.data.state!==p.data.state){add('备份中的交付方法格式不正确。');return;}}
  if(p.data.kind===KIND.skillTest){const d=creatorTestSchema.safeParse(p.data.data);if(!d.success||d.data.skillId!==p.data.parent_id||p.data.state!==(d.data.complete?'complete':'incomplete')){add('备份中的方法试用记录格式不正确。');return;}}
  if(p.data.kind===KIND.workspaceExplorationOrigin){const v=z.object({thread:creatorRef,version:creatorInt,privacyRevision:z.number().int().nonnegative(),runId:creatorRef,materialPins:z.array(z.unknown()).max(6),createdAt:stampS}).passthrough().safeParse(p.data.data);if(!v.success||p.data.parent_id!==p.data.id||p.data.case_id!==p.data.id){add('备份中的调整记录格式不正确。');return;}}
  if(p.data.kind===KIND.workspaceExplorationAdoption){const v=z.object({runId:creatorRef,candidateId:creatorRef,decisionId:creatorRef,taskId:creatorRef,at:stampS}).passthrough().safeParse(p.data.data);if(!v.success){add('备份中的调整记录格式不正确。');return;}}
  const growthSchemas:Record<string,any>={[KIND.growthProject]:growthProjectSchema,[KIND.growthMethod]:growthMethodSchema,[KIND.growthMethodVersion]:growthMethodSchema.extend({revision:z.number().int().positive()}),[KIND.growthAction]:growthActionSchema,[KIND.growthReview]:growthReviewSchema,[KIND.growthHandoff]:growthHandoffSchema};
  if(growthSchemas[p.data.kind]&&!growthSchemas[p.data.kind].safeParse(p.data.data).success){add('备份中的成长项目格式不正确。');return;}
  if(p.data.kind===KIND.workspaceContext){const v=workspaceContextSchema.safeParse(p.data.data);if(!v.success||!v.data.standalone&&(!!v.data.taskMaterials?.length||!!v.data.taskMethod)||p.data.parent_id!==p.data.id||v.data.state!==p.data.state||contextProblems(v.data).length||v.data.standalone&&p.data.id==='general'||p.data.id==='shared'&&(v.data.standalone||v.data.goal||v.data.tasks.length||v.data.weeklyMinutes!==null||v.data.state!=='active')){add('备份中的背景与安排格式不正确。');return;}}
  if(p.data.kind===KIND.workspaceContextDecision){const v=contextDecisionSchema.safeParse(p.data.data);if(!v.success||v.data.thread!==p.data.parent_id||v.data.toVersion!==v.data.fromVersion+1||contextProblems(v.data.before).length||contextProblems(v.data.after,{...v.data.before,standalone:false,privacyRevision:0}).length){add('备份中的调整记录格式不正确。');return;}}
  if(p.data.kind===KIND.workspaceTaskManagement){const v=taskManagementSchema.safeParse(p.data.data);if(!v.success||p.data.parent_id!==v.data.targetId||p.data.case_id||p.data.state!=='active'||p.data.deleted_at){add('备份中的任务管理记录格式不正确。');return;}}
  if(p.data.kind===KIND.studentProfile){const valid=studentProfileSchema.safeParse(p.data.data);if(!valid.success||p.data.id!=='primary'){add(`第 ${i+1} 条学生资料格式不正确。`);return;}}
  if(p.data.kind===KIND.workspaceMessage){const valid=workspaceMessageSchema.safeParse(p.data.data);if(!valid.success||p.data.parent_id!==valid.data.thread){add(`第 ${i+1} 条升学对话格式不正确。`);return;}}
  if(p.data.kind===KIND.workspaceEvidenceCheck&&!evidenceCheckSchema.safeParse(p.data.data).success){add('备份中的证据核验记录格式不正确。');return;}
  if(p.data.kind===KIND.workspaceArtifact&&!workspaceArtifactSchema.safeParse(p.data.data).success||p.data.kind===KIND.workspaceArtifactRevision&&!workspaceArtifactRevisionSchema.safeParse(p.data.data).success){add('备份中的成果版本格式不正确。');return;}
  if(p.data.kind===KIND.facultyShortlist){
   const row=p.data;
   if(!facultyShortlistId.safeParse(row.id).success||!facultyShortlistPin.safeParse(row.data).success||row.parent_id||row.case_id||row.deleted_at||row.state!=='active'){
    add('备份中的导师收藏格式不正确。');return;
   }
   if(++shortlistCount>FACULTY_SHORTLIST_LIMIT){
    if(shortlistCount===FACULTY_SHORTLIST_LIMIT+1)add('备份中的导师收藏超过 50 位。');return;
   }
  }
  if(p.data.kind===KIND.shelfItem){
   const row=p.data,valid=savedShelfSchema.safeParse(row.data);
   if(!valid.success||row.parent_id||row.case_id){add('备份中的 Skill 收藏格式不正确。');return;}
   const targetKey=shelfTargetKey(valid.data.target);
   if(!row.deleted_at&&shelfTargets.has(targetKey)){add('备份中的 Skill 收藏格式不正确。');return;}if(!row.deleted_at)shelfTargets.add(targetKey);
   if(!row.deleted_at&&++shelfCount>SHELF_LIMIT){add('备份中的 Skill 收藏超过 2,000 项。');return;}
  }
  if(p.data.kind===KIND.shelfCollection){
   const row=p.data,valid=shelfCollectionSchema.safeParse(row.data);
   if(!valid.success||row.parent_id||row.case_id||valid.data.nameKey!==collectionNameKey(valid.data.name)){add('备份中的收藏分组格式不正确。');return;}
   if(!row.deleted_at&&collectionNames.has(valid.data.nameKey)){add('备份中的收藏分组格式不正确。');return;}if(!row.deleted_at)collectionNames.add(valid.data.nameKey);
   if(!row.deleted_at&&++collectionCount>COLLECTION_LIMIT){add('备份中的收藏分组超过 40 个。');return;}
  }
  if(p.data.kind===KIND.learningPath){const row=p.data,valid=learningPathSchema.safeParse(row.data);
   if(!valid.success||row.parent_id||row.case_id||row.state!==valid.data.state){add('备份中的学习路线格式不正确。');return;}
   if(!row.deleted_at&&++pathCount>PATH_LIMIT){add('备份中的学习路线超过 100 条。');return;}}
  seen.add(key);rows.push(p.data);
 });
 return{rows,problems,total,exportedAt};
}
async function checkShelfIds(chk:ReturnType<typeof checkExport>){
 for(const row of chk.rows)if(row.kind===KIND.shelfItem&&row.id!==await shelfRecordId((row.data as any).target)){
  chk.total++;if(chk.problems.length<50)chk.problems.push({message:'备份中的 Skill 收藏格式不正确。'});
 }
 const error=()=>{chk.total++;if(chk.problems.length<50)chk.problems.push({message:'备份中的成果版本格式不正确。'});};
 const messages=new Map(chk.rows.filter(r=>r.kind===KIND.workspaceMessage).map(r=>[r.id,r])),artifacts=new Map(chk.rows.filter(r=>r.kind===KIND.workspaceArtifact).map(r=>[r.id,r])),revisions=new Map(chk.rows.filter(r=>r.kind===KIND.workspaceArtifactRevision).map(r=>[r.id,r]));
 const contexts=new Map(chk.rows.filter(r=>r.kind===KIND.workspaceContext).map(r=>[r.id,r]));const contextDecisions=new Set<string>();
 const growthProjects=new Map(chk.rows.filter(r=>r.kind===KIND.growthProject).map(r=>[r.id,r]));
 const growthMethods=new Map(chk.rows.filter(r=>r.kind===KIND.growthMethod).map(r=>[r.id,r]));
 const growthVersions=new Map(chk.rows.filter(r=>r.kind===KIND.growthMethodVersion).map(r=>[r.id,r]));
 const growthActions=new Map(chk.rows.filter(r=>r.kind===KIND.growthAction).map(r=>[r.id,r]));
 const validGrowthMethod=(ref:any,pid:string)=>!ref||growthVersions.get(ref.id+'_v'+ref.version)?.case_id===pid;
 for(const row of chk.rows){const d=row.data as any;
  if(row.kind===KIND.growthProject){if(new Set(Object.values(d.threads)).size!==3||!validGrowthMethod(d.activeMethod,row.id))error();for(const [role,thread] of Object.entries(d.threads)){const cx=contexts.get(thread as string);if(!cx||cx.case_id!==row.id||(cx.data as any).growth?.projectId!==row.id||(cx.data as any).growth?.role!==role||(cx.data as any).state!==(d.state==='active'?'active':'paused'))error();}}
  if(row.kind===KIND.workspaceContext&&d.growth){const p=growthProjects.get(d.growth.projectId);if(!p||(p.data as any).threads[d.growth.role]!==row.id)error();}
  if([KIND.growthMethod,KIND.growthMethodVersion,KIND.growthAction,KIND.growthReview,KIND.growthHandoff].includes(row.kind as any)&&!growthProjects.has(d.projectId))error();
  if([KIND.growthMethod,KIND.growthAction,KIND.growthReview,KIND.growthHandoff].includes(row.kind as any)&&row.parent_id!==d.projectId)error();
  if(row.kind===KIND.growthMethodVersion){const m=growthMethods.get(row.parent_id);if(!m||m.parent_id!==d.projectId||row.case_id!==d.projectId||row.id!==row.parent_id+'_v'+d.revision||d.revision>m.version)error();}
  if((row.kind===KIND.growthAction||row.kind===KIND.growthReview)&&!validGrowthMethod(d.method,d.projectId))error();
  if(row.kind===KIND.growthReview&&growthActions.get(d.actionId)?.parent_id!==d.projectId)error();
 }

 for(const row of chk.rows)if(row.kind===KIND.workspaceTaskManagement){const d=row.data as any,target=chk.rows.find(r=>r.id===d.targetId&&r.kind===(d.targetKind==='task'?KIND.workspaceContext:KIND.plan));
  if(row.id!==await sha256(taskManagementKey(d.targetKind,d.targetId))||!target||d.targetKind==='task'&&!(target.data as any).standalone||d.targetKind==='plan'&&(target.data as any).trial)error();
 }
 for(const row of chk.rows){const d=row.data as any;if(row.kind===KIND.workspaceContext&&!d.standalone&&!['shared','general'].includes(row.id)&&!chk.rows.some(p=>p.kind===KIND.plan&&p.id===row.id))error();
 if(row.kind===KIND.workspaceContextDecision){const p=contexts.get(row.parent_id),key=row.parent_id+':'+d.toVersion;if(!p||d.toVersion>p.version||contextDecisions.has(key))error();contextDecisions.add(key);}}
 const methodSkills=new Map(chk.rows.filter(r=>r.kind===KIND.skill).map(r=>[r.id,r])),methodVersions=new Map(chk.rows.filter(r=>r.kind===KIND.skillVersion).map(r=>[r.id,r]));const sequences=new Set<string>();
 const methodError=(message='备份中的交付方法格式不正确。')=>{chk.total++;if(chk.problems.length<50)chk.problems.push({message});};
 for(const row of chk.rows){const d=row.data as any;
  if(row.kind===KIND.skill){
   if(d.draftHash!==await contentHash(d.draft as any))methodError();
   if(d.latestVersionId){const v=methodVersions.get(d.latestVersionId);if(!v||v.parent_id!==row.id||(v.data as any).skillId!==row.id)methodError();}
  }
  if(row.kind===KIND.skillTest&&!methodSkills.has(row.parent_id))methodError('备份中的方法试用记录格式不正确。');
  if(row.kind===KIND.skillDeliveryTrial){const sk=methodSkills.get(row.parent_id),key=row.parent_id+':'+d.sequence;if(!sk||sequences.has(key))error();sequences.add(key);}
  if(row.kind===KIND.skillDeliveryFeedback){
   const sk=methodSkills.get(row.parent_id),v=methodVersions.get(d.versionId),after=d.resolution?methodVersions.get(d.resolution.versionId):null;
   const original=v?creatorVersionSchema.safeParse(v.data):null,next=after?creatorVersionSchema.safeParse(after.data):null;
   if(!sk||!v||!original?.success||v.parent_id!==row.parent_id||original.data.skillId!==row.parent_id||
    d.stepId&&!original.data.guidance.steps.some(st=>st.id===d.stepId)||
    (d.state==='addressed')!==!!d.resolution||
    d.resolution&&(!after||!next?.success||after.parent_id!==row.parent_id||next.data.skillId!==row.parent_id||
     next.data.contentHash===original.data.contentHash||semverCmp(next.data.version,original.data.version)<=0))methodError('备份中的方法改进记录格式不正确。');
  }
  // Match prepareImport's retained fixed versions, so removing the optional delivery marker cannot bypass validation.
  if(row.kind===KIND.skillVersion&&!d.sharedFrom&&!d.sharedCopy&&!/^sv-/.test(row.id)){
   const v=creatorVersionSchema.safeParse(d);
   if(!v.success||d.skillId!==row.parent_id||d.state!==row.state||d.version!==v.data.guidance.version||d.contentHash!==await contentHash(v.data.guidance))methodError();
  }
 }
 const exCases=new Map(chk.rows.filter(r=>r.kind===KIND.experienceCase).map(r=>[r.id,r])),exEvents=new Map(chk.rows.filter(r=>r.kind===KIND.experienceEvent).map(r=>[r.id,r])),exSeq=new Set<string>(),exHistories=new Map<string,ImportRow[]>();for(const ev of exEvents.values()){const group=exHistories.get(ev.parent_id)??[];group.push(ev);exHistories.set(ev.parent_id,group);}
 const exError=()=>methodError('体验与反馈记录格式不完整。');
 for(const row of exCases.values()){const d=row.data as any;const history=exHistories.get(row.id)??[],latest=history.sort((a,b)=>Number(b.data.sequence)-Number(a.data.sequence))[0];if(history.length!==d.sequence||d.phase!=='paused'&&(latest?({feedback:'reported',action:'planned',retest:'reviewed',reconnect:'active'} as Record<string,string>)[String(latest.data.type)]!==d.phase:d.phase!=='active'))exError();if(row.parent_id||row.state!==d.phase||canonical(d.target)!==canonical(d.baseline.target))exError();for(const [key,type]of [['feedbackId','feedback'],['actionId','action']])if(d[key]){const ev=exEvents.get(d[key]);if(!ev||ev.parent_id!==row.id||(ev.data as any).type!==type)exError();}}
 for(const row of exEvents.values()){const d=row.data as any,ownerCase=exCases.get(row.parent_id),key=row.parent_id+':'+d.sequence;if(!ownerCase||d.caseId!==row.parent_id||d.sequence>(ownerCase.data as any).sequence||exSeq.has(key)||d.source&&canonical(d.source.target)!==canonical((ownerCase.data as any).target))exError();exSeq.add(key);if(d.relatedId){const prev=exEvents.get(d.relatedId),pd=prev?.data as any;if(!prev||prev.parent_id!==row.parent_id||pd.sequence>=d.sequence||(d.type==='action'&&pd.type!=='feedback')||(d.type==='retest'&&pd.type!=='action'))exError();if(d.type==='retest'&&d.result==='improved'&&(!pd?.source||!d.source||pd.source.contentHash===d.source.contentHash||d.source.revision<=pd.source.revision))exError();}}
 const interests=new Map(chk.rows.filter(r=>r.kind===KIND.marketInterest).map(r=>[r.id,r])),marketEvents=chk.rows.filter(r=>r.kind===KIND.marketEvent),marketPlans=new Map(chk.rows.filter(r=>r.kind===KIND.plan).map(r=>[r.id,r]));
 const marketError=()=>methodError('试用意向与任务关联格式不完整。');
 const marketHistories=new Map<string,ImportRow[]>();for(const ev of marketEvents){const h=marketHistories.get(ev.parent_id)??[];h.push(ev);marketHistories.set(ev.parent_id,h);if(!interests.has(ev.parent_id))marketError();}
 for(const row of interests.values()){const d=row.data as any,history=(marketHistories.get(row.id)??[]).sort((a,b)=>Number(a.data.sequence)-Number(b.data.sequence));let prior='recorded',startCount=0;
  if(history.length!==d.sequence)marketError();
  history.forEach((ev,i)=>{const e=ev.data as any;if(e.sequence!==i+1||e.from!==prior||e.interestId!==row.id||e.restored!==d.restored)marketError();prior=e.state;if(e.type==='start'){startCount++;if(e.planId!==d.planId)marketError();}});
  if(d.restored?d.state!=='closed':d.state!==prior)marketError();
  if(d.planId){const plan=marketPlans.get(d.planId);if(!plan||(plan.data as any).marketInterestId!==row.id||(plan.data as any).source?.kind!=='direct'||startCount!==1)marketError();}else if(startCount)marketError();
 }
 for(const plan of marketPlans.values()){const linked=(plan.data as any).marketInterestId;if(linked){const interest=interests.get(linked);if(!interest||(interest.data as any).planId!==plan.id)marketError();}}
 const seenVersions=new Set<string>(),revisionCounts=new Map<string,number>();
 const revisionByVersion=new Map([...revisions.values()].map(r=>[r.parent_id+':'+(r.data as any).revision,r]));
 for(const row of [...artifacts.values(),...revisions.values()]){
  const d=row.data as any,m=messages.get(d.messageId),original=(m?.data as any)?.deliverables?.[d.index],aid=await artifactRecordId(d.messageId,d.index);
  if(!m||!original||d.thread!==(m.data as any).thread||d.originHash!==await sha256({thread:d.thread,messageId:d.messageId,index:d.index,original,basisHash:(m.data as any).basisHash})||row.case_id||row.deleted_at){error();continue;}
  for(const pin of d.provenance??[]){const generated=messages.get(pin.messageId),gd=generated?.data as any;if(!gd?.revisionProposal||gd.thread!==d.thread||gd.revisionTarget?.messageId!==d.messageId||gd.revisionTarget?.index!==d.index||gd.revisionTarget?.originHash!==d.originHash)error();}
  if(d.reason==='ai'&&(!d.proposalMessageId||!(d.provenance??[]).some((p:any)=>p.messageId===d.proposalMessageId)))error();
  if(d.reason==='ai'){const generated=messages.get(d.proposalMessageId),gd=generated?.data as any,base=gd?.revisionTarget?.baseVersion,before=base===0?original:(revisionByVersion.get(aid+':'+base)?.data as any);
   if(gd?.appliedRevision!==d.revision||base!==d.revision-1||gd?.revisionProposal?.title!==d.title||gd?.revisionProposal?.body!==d.body||gd?.revisionProposal?.kind!==original.kind||!before||gd.revisionTarget.contentHash!==await sha256({title:before.title,body:before.body}))error();
  }else if(d.proposalMessageId!==undefined)error();
  if(row.kind===KIND.workspaceArtifact){const rev=revisions.get(d.currentRevisionId),rd=rev?.data as any;
   if(row.id!==aid||row.parent_id!==d.thread||row.state!=='active'||d.kind!==original.kind||!rev||rd.artifactId!==aid||rd.revision!==row.version||rd.body!==d.body||rd.title!==d.title||JSON.stringify(rd.provenance??[])!==JSON.stringify(d.provenance??[]))error();
  }else{const key=aid+':'+d.revision,a=artifacts.get(aid);
   if(row.parent_id!==aid||d.artifactId!==aid||row.state!=='saved'||row.version!==1||!a||d.revision>a.version||seenVersions.has(key)||d.revision===0&&(d.body!==original.body||d.title!==original.title||d.reason!=='agent')||d.revision>0&&d.reason==='agent'||d.reason==='restore'&&(d.restoredFrom===null||d.restoredFrom>=d.revision))error();
   seenVersions.add(key);revisionCounts.set(aid,(revisionCounts.get(aid)??0)+1);
  }
 }
 for(const a of artifacts.values())if(revisionCounts.get(a.id)!==a.version+1)error();
}
const inFlight=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&((x as any).state==='queued'||(x as any).state==='running');
/** What each record becomes in this account (the same rules for the preview and the import). */
function prepareImport(rows:ImportRow[],blobs:Set<string>,now:string){
 const tally={materialsWithoutOriginal:0,runsStopped:0,tasksStopped:0,remindersPaused:0,sharedDropped:0};const counts:Record<string,number>={};
 // Only the server creates sharing, hand-in and return records; an imported file cannot authenticate any of them.
 const kept=rows.filter(r=>{const drop=r.kind===KIND.grant||r.kind===KIND.handin||r.kind===KIND.teacherReview||(r.kind===KIND.skillVersion&&(!!(r.data as {sharedFrom?:unknown;sharedCopy?:unknown}).sharedFrom||!!(r.data as {sharedCopy?:unknown}).sharedCopy||/^sv-/.test(r.id)));if(drop)tally.sharedDropped++;return!drop;});
 const keptPlans=new Set(kept.filter(x=>x.kind===KIND.plan&&!x.deleted_at).map(x=>x.id));
 const keptStepRefs=new Set(kept.filter(x=>x.kind===KIND.step&&!x.deleted_at).map(x=>x.parent_id+':'+String((x.data as any).ref?.skillVersionId??'')));
 const out=kept.map(r=>{
  counts[r.kind]=(counts[r.kind]??0)+1;
  let state=r.state;const d:Record<string,any>={...r.data};
  const stop=(k:string,extra:Record<string,unknown>={})=>{if(inFlight(d[k])){d[k]={...d[k],state:'failed',message:TASK_STOPPED,...extra};tally.tasksStopped++;}};
  switch(r.kind){
   case KIND.learningPath:d.units=d.units.map((unit:any)=>({...unit,planId:unit.planId&&keptPlans.has(unit.planId)&&keptStepRefs.has(unit.planId+':'+pathTargetVersion(unit.target))?unit.planId:null}));break;
   case KIND.material:
    // only the three product names count; anything else would hide the material in every product (2026-11-13)
    if(d.origin!=null&&!(PRODUCT_KEYS as readonly string[]).includes(d.origin))delete d.origin;
    if(!blobs.has(r.id)){d.originalMissing=true;if(!r.deleted_at)tally.materialsWithoutOriginal++;
     const ps=d.parse&&typeof d.parse==='object'?d.parse.state:null;
     if(ps!=='parsed'&&ps!=='failed'){d.parse={...(d.parse??{}),state:'failed',error:NO_ORIGINAL};state='failed';}}
    break;
   case KIND.workspaceExplorationOrigin:d.restored=true;d.materialPins=[];break;
   case KIND.workspaceExplorationAdoption:d.restored=true;delete d.preview;break;
   case KIND.run:{
    d.resumeSafe=false;
    const s=String(d.state??r.state);
    if(!RUN_KEEP.has(s)){d.state='failed';d.error=RUN_STOPPED;d.endedAt=d.endedAt??now;state='failed';tally.runsStopped++;}
    else if(s==='draft'&&d.understandState==='pending'){d.understandState='failed';d.understandError={code:'STATE_CONFLICT',message:UNDERSTAND_STOPPED};tally.runsStopped++;}
    break;}
   case KIND.reminder:
    if(d.state==='active'){d.state='paused';state='paused';tally.remindersPaused++;}
    d.nextRunAt=null;d.deferred=null;
    break;
   case KIND.notice:if(!d.readAt)d.readAt=now;break;
   case KIND.plan:if(d.practiceFrom)d.practiceFrom={...d.practiceFrom,restored:true};stop('generation');break;
   case KIND.marketInterest:d.restored=true;d.state='closed';state='closed';break;
   case KIND.marketEvent:d.restored=true;break;
   case KIND.experienceCase:d.restored=true;d.phase='paused';state='paused';break;
   case KIND.experienceEvent:d.restored=true;if(d.source)d.source.restored=true;break;
   case KIND.serviceIssue:d.restored=true;state='archived';break;
   case KIND.opsReview:d.restored=true;break;
   case KIND.step:stop('draft');stop('diagnosis');break;
   case KIND.attempt:delete d.assessmentBasis;d.restoredGrowth=true;stop('review');break;
   case KIND.tutorQuestion:if(d.state==='queued'||d.state==='unknown'){d.state='cancelled';state='cancelled';d.jobId=null;d.message=TASK_STOPPED;tally.tasksStopped++;}break;
   case 'japan_application_research':
    if(d.state==='queued'||d.state==='running'){d.state='failed';state='failed';d.jobId=null;d.queue=[];d.finishedAt=now;d.error={code:'STATE_CONFLICT',message:TASK_STOPPED};tally.tasksStopped++;}
    break;
   // a try being prepared or reviewed has no job after an import: it gets the fixed first action, or keeps the program
   // check it already had, and says the review stopped (D4 review)
   // a material preview being prepared has no job after an import (G06 review)
   case KIND.materialImpact:if(d.state==='queued'){d.state='failed';state='failed';d.jobId=null;d.message=TASK_STOPPED;tally.tasksStopped++;}break;
   case KIND.trial:
    if(d.state==='drafting'){d.state='ready';state='ready';d.action=TRIAL_TEMPLATE;d.origin='template';d.jobId=null;d.error=TASK_STOPPED;tally.tasksStopped++;}
    else if(d.state==='reviewing'){d.state='reviewed';state='reviewed';d.jobId=null;d.feedback={...(d.feedback??{}),notes:[...((d.feedback?.notes as string[]|undefined)??[]),TASK_STOPPED]};tally.tasksStopped++;}
    break;
   case KIND.skillVersion:delete d.releaseReview;delete d.deliveryReceipt;break;
   case KIND.skill:d.authorConfirmation=null;d.testConfirmation=null;d.confirmedTests=[];d.authorConfirmedAt=null;d.rightsConfirmedAt=null;stop('aiDraft',{error:TASK_STOPPED,finishedAt:now});break;
   case KIND.skillTest:d.contentHash='';d.restored=true;break;
   case KIND.skillDeliveryTrial:d.restored=true;d.authorityHash='';d.review=null;break;
   case KIND.skillDeliveryFeedback:d.restored=true;break;
   case KIND.workspaceMessage:delete d.archiveHash;d.basisHash='';d.agent=null;if(d.state==='queued'||d.state==='unknown'){d.state='cancelled';state='cancelled';d.jobId=null;d.message=TASK_STOPPED;tally.tasksStopped++;}break;
   case KIND.workspaceArtifact:case KIND.workspaceArtifactRevision:delete d.authorityHash;for(const pin of d.provenance??[])delete pin.authorityHash;break;
   case KIND.workspaceEvidenceCheck:delete d.authorityHash;d.state='unverified';state='unverified';d.baselineHash=null;d.latestHash=null;d.checkedAt=null;d.matchedIds=[];d.code=null;break;
   case KIND.workspaceContext:delete d.taskMaterials;delete d.taskMethod;delete d.taskSelves;d.allowAI=false;for(const entry of d.entries)entry.allowAI=false;d.privacyRevision++;break;
   case KIND.workspaceContextDecision:d.before.allowAI=false;d.after.allowAI=false;for(const entry of [...d.before.entries,...d.after.entries])entry.allowAI=false;break;
   case KIND.studentProfile:d.allowAI=false;break;
   case KIND.selfTalk:if(d.state==='queued'){d.state='failed';d.error=TASK_STOPPED;state='failed';tally.tasksStopped++;}break;
   case KIND.roundtable:if(d.state==='queued'||d.state==='running'){for(const p of Array.isArray(d.participants)?d.participants:[])if(p&&!(d.openings??{})[p.id]){d.failedOpenings=d.failedOpenings??{};if(!(p.id in d.failedOpenings))d.failedOpenings[p.id]=TASK_STOPPED;}d.state=d.openings&&Object.keys(d.openings).length?'partial':'failed';d.error=TASK_STOPPED;d.endedAt=d.endedAt??now;state=d.state;tally.tasksStopped++;}break;
  }
  return{...r,state,data:d};
 });
 return{rows:out,summary:{counts:Object.entries(counts).sort(([a],[b])=>a<b?-1:1).map(([kind,n])=>({kind,n})),...tally}};
}
async function workspaceEmpty(c:Ctx){return !await c.db.prepare('SELECT 1 x FROM u_records WHERE owner=? LIMIT 1').bind(c.owner).first();}
async function activeJobs(c:Ctx){const r=await c.db.prepare("SELECT COUNT(*) n FROM u_jobs WHERE owner=? AND state IN ('queued','running')").bind(c.owner).first<{n:number}>();return Number(r?.n??0);}
async function blobIds(c:Ctx){return new Set((await c.db.prepare('SELECT DISTINCT material_id FROM u_blobs WHERE owner=?').bind(c.owner).all<{material_id:string}>()).results.map(x=>x.material_id));}

async function importPreview(c:Ctx,body:unknown){
 if(c.demo)uFail('DEMO_ONLY','示例空间不能从导出文件恢复。');
 const chk=checkExport(body);await checkShelfIds(chk);const empty=await workspaceEmpty(c),jobs=await activeJobs(c);
 const prep=prepareImport(chk.rows,await blobIds(c),at(c));
 const recovery=chk.total?{allowed:new Set<string>()}:await prepareWorkspaceBackupRestore(c,chk.rows,prep.rows);
 return{records:chk.rows.length,exportedAt:chk.exportedAt,...prep.summary,workspaceEmpty:empty,runningJobs:jobs,problems:chk.problems,problemCount:chk.total,canImport:!chk.total&&empty&&!jobs,
  readableSavedMessages:recovery.allowed.size,recoveryNote:'只对本账户此前导出并通过服务器校验的纯事项成果恢复阅读与手改；涉及资料、本人或共享背景、外部依据、本人或共享方法的历史仍需重新核对。恢复不会重建方法选择、资料或AI许可、任务、额度。'};
}
async function importAll(c:Ctx,body:unknown){
 if(c.demo)uFail('DEMO_ONLY','示例空间不能从导出文件恢复。');
 const p=parse(z.object({confirm:z.literal(true),export:z.unknown()}).strict(),body,'请先看过预览并确认，再恢复。');
 const chk=checkExport(p.export);await checkShelfIds(chk);
 if(chk.total)uFail('VALIDATION_FAILED',`导出文件有 ${chk.total} 处问题，没有导入。请先用预览查看。`,{problems:chk.total});
 if(!await workspaceEmpty(c))uFail('VALIDATION_FAILED','当前工作台里已经有内容。为了不把两份数据混在一起，只能恢复到空的工作台：请先下载导出文件，再删除统一工作台的数据，然后恢复。');
 if(await activeJobs(c))uFail('STATE_CONFLICT','还有后台任务没有停下，请过两分钟再恢复。');
 const now=at(c);const prep=prepareImport(chk.rows,await blobIds(c),now);
 const mark='import:'+uid();
 const recovery=await prepareWorkspaceBackupRestore(c,chk.rows,prep.rows,mark);
 // Every row of this import carries its mark in last_op, so a failure can remove exactly what it wrote. The lock row in
 // u_ops makes a second import at the same moment fail at its first batch (deletion clears it with the rest).
 const stmts=[c.db.prepare("INSERT INTO u_ops(owner,scope,key,request_hash,status,response,created_at) VALUES(?,'account.import','lock',?,200,'null',?)").bind(c.owner,mark,now),
  ...prep.rows.map(r=>{
   const values=[c.owner,r.kind,r.id,r.parent_id,r.case_id,r.version,r.state,r.created_at,r.updated_at,r.deleted_at,mark,JSON.stringify(r.data)];
   const insert='INSERT INTO u_records(owner,kind,id,parent_id,case_id,version,state,demo,created_at,updated_at,deleted_at,last_op,data)';
   // The workspace can receive a new pin from another tab after its empty check. Never exceed the limit during restore.
   if(r.kind===KIND.facultyShortlist)return c.db.prepare(`${insert} SELECT ?,?,?,?,?,?,?,0,?,?,?,?,?
    WHERE (SELECT COUNT(*) FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL)<?`)
    .bind(...values,c.owner,KIND.facultyShortlist,FACULTY_SHORTLIST_LIMIT);
   if(!r.deleted_at&&(r.kind===KIND.shelfItem||r.kind===KIND.shelfCollection||r.kind===KIND.learningPath))return c.db.prepare(`${insert} SELECT ?,?,?,?,?,?,?,0,?,?,?,?,?
    WHERE (SELECT COUNT(*) FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL)<?`)
    .bind(...values,c.owner,r.kind,r.kind===KIND.shelfItem?SHELF_LIMIT:r.kind===KIND.learningPath?PATH_LIMIT:COLLECTION_LIMIT);
   return c.db.prepare(`${insert} VALUES(?,?,?,?,?,?,?,0,?,?,?,?,?)`).bind(...values);
  }),...recovery.statements];
 try{
  for(let i=0;i<stmts.length;i+=IMPORT_BATCH)await c.db.batch(stmts.slice(i,i+IMPORT_BATCH));
  const n=await c.db.prepare('SELECT COUNT(*) n FROM u_records WHERE owner=? AND last_op=?').bind(c.owner,mark).first<{n:number}>();
  if(Number(n?.n??0)!==prep.rows.length)throw new Error('import count mismatch');
 }catch{
  try{await c.db.batch([c.db.prepare('DELETE FROM u_records WHERE owner=? AND last_op=?').bind(c.owner,mark),c.db.prepare("DELETE FROM u_ops WHERE owner=? AND scope='account.import' AND key='lock' AND request_hash=?").bind(c.owner,mark)]);}
  catch{uFail('STATE_CONFLICT','恢复没有完成，撤回已写入的部分时也出了问题：请在「导出与删除」里删除统一工作台的数据后再试。');}
  uFail('STATE_CONFLICT','恢复没有完成，这次写入的内容已经全部撤回。请稍后重试。');
 }
 // default materials come back, kept to the materials this import brought in and not deleted
 const dm=(p.export as {settings?:Record<string,{materialIds?:unknown}>})?.settings?.['guide.default_materials']?.materialIds;
 if(Array.isArray(dm)){const live=new Set(prep.rows.filter(r=>r.kind===KIND.material&&!r.deleted_at).map(r=>r.id));const ids=[...new Set(dm.filter((x):x is string=>typeof x==='string'&&live.has(x)))].slice(0,5);
  if(ids.length)await c.db.prepare("INSERT OR REPLACE INTO u_settings(owner,name,version,data,updated_at) VALUES(?,'guide.default_materials',1,?,?)").bind(c.owner,JSON.stringify({materialIds:ids}),now).run();}
 const s=prep.summary;
 await audit(c,'account.import','account',c.account,{records:prep.rows.length,kinds:Object.fromEntries(s.counts.map(x=>[x.kind,x.n])),materialsWithoutOriginal:s.materialsWithoutOriginal,runsStopped:s.runsStopped,tasksStopped:s.tasksStopped,remindersPaused:s.remindersPaused,exportedAt:chk.exportedAt});
 return{imported:prep.rows.length,...s};
}

const SEED_LABEL:Record<string,string>={explore:'探索方向',guide:'行动指导',studio:'方法工作室'};
async function seedDemo(c:Ctx){
 if(!c.demo)uFail('DEMO_ONLY','示例内容只能放进示例空间。');
 const done:string[]=[];for(const s of SEEDS){await s.run(c);done.push(SEED_LABEL[s.name]??s.name);}
 return{seeded:done};
}

addRoutes([
 {method:'GET',path:'/health',handler:c=>health(c)},
 {method:'GET',path:'/workbench',handler:c=>workbench(c)},
 {method:'GET',path:'/settings/budget',handler:async c=>{if(!isOperator(c)&&!c.demo)uFail('FORBIDDEN','只有站点运营者可以管理资金和体验政策。');const b=await budgetConfig(c);return{version:b.version,config:b.value};}},
 {method:'PUT',path:'/settings/budget',handler:async(c,r)=>{if(c.demo)uFail('DEMO_ONLY','示例空间不能设置真实预算。');const p=parse(z.object({version:z.number().int().nonnegative(),config:z.unknown()}).strict(),r.body);return{version:await saveBudget(c,p.version,p.config)};}},
 {method:'GET',path:'/usage',handler:async c=>({month:await monthSpend(c),calls:await ledgerRows(c,undefined,100)})},
 {method:'GET',path:'/notices',handler:async c=>({notices:(await list<NoticeData>(c,KIND.notice,{limit:100})).map(n=>({id:n.id,...n.data}))})},
 // v3 G07 (D4 review): 打开 records when a notice was actually opened; 标为已读 (and import) only mark it read
 {method:'POST',path:'/notices/:id/open',handler:async(c,r)=>{const n=await need<NoticeData&{openedAt?:string|null}>(c,KIND.notice,r.params.id,'这条提醒');if(!n.data.openedAt){const now=at(c);try{await commit(c,{change:[{rec:n,data:{...n.data,openedAt:now,readAt:n.data.readAt??now}}]});}catch(e){if(!(e instanceof UnifiedError&&e.code==='VERSION_CONFLICT'))throw e;}}return{opened:true};}},
 {method:'POST',path:'/notices/:id/read',handler:async(c,r)=>{const n=await need<NoticeData>(c,KIND.notice,r.params.id,'这条提醒');if(!n.data.readAt)await commit(c,{change:[{rec:n,data:{...n.data,readAt:at(c)}}]});return{read:true};}},
 {method:'GET',path:'/account/export',handler:c=>exportAll(c)},
 {method:'GET',path:'/account/deletion-preview',handler:c=>deletionPreview(c)},
 {method:'POST',path:'/account/delete',handler:(c,r)=>deleteAll(c,r.body)},
 {method:'POST',path:'/account/import-preview',handler:(c,r)=>importPreview(c,r.body)},
 {method:'POST',path:'/account/import',handler:(c,r)=>importAll(c,r.body)},
 {method:'POST',path:'/demo/seed',handler:c=>seedDemo(c)},
 {method:'GET',path:'/jobs/of/:id',handler:async(c,r)=>({jobs:(await jobsOfTarget(c,r.params.id)).map(j=>({id:j.id,kind:j.kind,state:j.state,attempts:j.attempts,slices:j.slices,cancelRequested:!!j.cancel_requested,error:j.error_message,errorClass:j.error_class,updatedAt:j.updated_at}))})},
]);
export {DEMO_PREFIX};
