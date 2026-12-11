import {decisionsDispatch} from './decisions';
import {coachingDispatch} from './coaching';
import {teachingDispatch} from './teaching';
import {decisionSchema} from '../decision-types';
import {coachingSchema} from '../coach-types';
import {methodSchema,methodVersionSchema} from '../teach-types';
/** Backups of the three products (version 24): consistent links, interrupted runs stopped, no model call on restore. */
function validateProductBackup(version:number,d:Record<string,any[]|undefined>){const keys=['decisions','coachings','teachMethods','teachVersions'];if(version<24&&keys.some(k=>d[k]!==undefined))fail(400,'backup_contract','三个产品的记录不能伪装成旧版备份。');const methods=new Map((d.teachMethods??[]).map((x:any)=>[x.id,x]));for(const v of d.teachVersions??[]){const meth:any=methods.get(v.methodId);if(!meth||!meth.versions.some((r:any)=>r.id===v.id&&r.hash===v.hash&&r.number===v.number))fail(400,'backup_product_links','教学方法的发布版本与方法记录不一致，尚未恢复。');}const vids=new Set((d.teachVersions??[]).map((v:any)=>v.id));for(const c of d.coachings??[])if(c.origin.kind==='method'&&!vids.has(c.origin.versionId))fail(400,'backup_product_links','有指导引用的发布版本不在备份里，尚未恢复。');}
function productRestorePuts(d:Record<string,any[]|undefined>,at:string){const stop=(x:any)=>x.runs?.some((r:any)=>r.status==='planning')?{...x,version:x.version+1,updatedAt:at,runs:x.runs.map((r:any)=>r.status==='planning'?{...r,status:'failed',finishedAt:at,error:{code:'restored_interrupted',message:'从备份恢复的未完成步骤已停止，不会自动请求模型。'}}:r),...x.attempts?{attempts:x.attempts.map((a:any)=>a.verdict==='pending'?{...a,verdict:'unscored',feedback:'从备份恢复时这次评估没有完成；你写的内容还在，可以再提交。'}:a)}:{},...x.receipts?{receipts:x.receipts.map((r:any)=>r.status==='reading'?{...r,status:'failed',note:'从备份恢复时这条新情况还没读完，可以重新提交。'}:r)}:{}}:x;const out:Put[]=[];for(const [kind,key] of [['decision','decisions'],['coaching','coachings'],['teach_method','teachMethods'],['teach_version','teachVersions']] as const)for(const x of d[key]??[])out.push(put(kind,stop(x),''));return out;}
/** 破局决策 / 分身指导 / 教学制作台 (2026-11-11). */
async function productDispatch(c:{db:any;owner:string;env:any;caller?:any},method:string,path:string,body:unknown,url:URL){for(const d of [decisionsDispatch,coachingDispatch,teachingDispatch]){const r=await d(c,method,path,body,url);if(r.handled)return r;}return{handled:false as const,result:undefined};}
import {validateTaskMethodBackup} from './task-methods';
import {aiUsageDispatch,exportAIUsageEvidence,aiUsageEvidenceSchema} from './ai-usage';
import {authorTestsDispatch} from './author-tests';
import {memoryGuidanceSchema,memorySnapshotSchema,memoryAvailable,timePlanSchema,goalChangeSchema,type TimePlan} from '../guidance-types';
import {goalChangeDispatch,validateGoalChangesBackup} from './goal-changes';
import {taskNavigatorDispatch} from './task-navigator';
import {experienceDispatch,validateExperienceBackup,suppliedChatExperiences,experienceContext,CHAT_EXPERIENCE_PROMPT,sameExperienceRefs,experienceHiddenSources} from './experiences';
import {experienceRefSchema} from '../experience-types';
import {experienceFeedbackSchema,experienceSchema,experienceApplicationSchema} from '../experience-types';
import {guidanceDispatch,guidanceHiddenSources,validateGuidanceMemory,timePlanFor,timeBudgetReference,timeBudgetValid,validateTimePlanBackup,validateTimeBudgetBackup} from './guidance';
import {validateTaskEvidence} from './task-evidence';
import {validateCompletionBackup} from './completion-backup';
import {startTaskDispatch} from './start-task';
import {temporaryTasksDispatch} from './temporary-tasks';
import {temporaryTaskRestoreSchema} from '../temporary-task-types';
import {contextReceiptSchema,createContextReceipt} from '../continuity-types';
import {replyEvidenceSchema} from './reply-reliability';
import {assertMaterialTextsNotDeleted,materialDeletionDispatch,exportMaterialDeletions,materialDeletionRecordsSchema,validateMaterialDeletionImport,materialDeletionImportStatements} from './material-deletion';
import {materialProvenanceSchema,validateMaterialProvenance,materialSourceSegments} from '../material-provenance';
import {draftSnapshotHash,draftOperationHash,type DraftReference} from '../draft-types';
import {draftPreparationSchema,draftReferenceSchema,inspectDraftPreparation,validateDraftPreparation} from './draft-preparation';
import {validateDraftPreparationBackup} from './draft-backup';
import {topicsDispatch,getTopic,validateTopicSelection,topicBindingValid} from './topics';
import type {Topic} from '../topic-types';
import {topicDraftId,topicIdOf} from '../topic-types';
import {manuscriptDispatch,manuscriptSuggestionSchema} from './manuscripts';
import {longReportDispatch,validateLongReportArtifact} from './long-reports';
import {LONG_INITIAL,pauseLongReport} from '../long-report-types';
import {temporaryArtifactsDispatch} from './temporary-artifacts';
import {temporaryArtifactSchema,temporaryArtifactMarker} from '../temporary-artifact-types';
import {workspaceSearch,workspaceResults,workspaceRecord,workspaceMaterial,validateContinuationSources,resolveRevisionContext,continuationContextHidden,resolveHistorySelection,historyRecall,continuityOverview} from './workspace-index';
import {creationDispatch} from './creation';
import {marketDispatch,exportMarketEvidence,reserveMarketTrial,marketReservationOptions} from './market';
import {capabilityDispatch,resolveCapability,capabilityBindingValid,validateCapabilityBackup,packageRestoreSchema,creatorRestoreSchema,grantRestoreSchema,bindingRestoreSchema,reviewRestoreSchema,capabilitySelectionSchema,capabilityUseSchema} from './capabilities';
import type {CapabilityUse,CapabilityBinding,CapabilityGrant,CapabilityPackage,CapabilitySelection} from '../capability-types';
import { z } from 'zod';
import type { World, Self, Run, WorldEvent, Material, Memory, Draft, Source, ContextPreflight } from '../world-types';
import { SOURCE_CATALOG } from '../source-catalog';
import type { OriginProfile, SelfWorkspace } from '../studio-types';
import { PUBLIC_TOPICS, publicTopicQuery, SKILL_CATALOG, profileContextVersion, eventInProfileContext, creationRequestHash } from '../studio-types';
import {studioData, studioDispatch, workspaceContext, profileRestoreSchema, workspaceRestoreSchema, validateStudioBackup, getWorkspaceCreateOperation} from './studio';
import { type Database, type Meta, type Put, ApiError, fail, now, uuid, sha, ownerMeta, list, object, required, generation, replay, mutate, put, parse } from './store';
import { type AIEnv, type ModelCaller, provider, modelCredential, modelInput, measureModelContext, enforceContextBudget, buildModelRequest, parseModelResponse, finalizeModelResult,searchModel, usage } from './model';
import {lifecycleRequestContext,changeLifecycle,deletionPreview,lifecycleOperation,lifecycleHiddenSources} from './self-lifecycle';
import { createMaterialBatch, getMaterialBatchOperation, eventSources } from './experience-service';
const ident = z.string().min(1).max(100).regex(/^[\w-]+$/);
const op = z.string().min(8).max(100).regex(/^[\w-]+$/);
const gen = z.number().int().positive();
const plain = (max = 2000) => z.string().trim().min(1).max(max);
const place = z.enum(['atelier', 'garden', 'city']);
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
const stamp = () => now();
interface Context {
    db: Database;
    owner: string;
    ruleSources?: import('./rule-check').RuleSourceAdapter;
    env: AIEnv & import('./market-payments').MarketPaymentEnv;
    caller?: ModelCaller;
    lifecycleHeader?:string|null;
}
interface StoredRun extends Run {
    _draftRef?: DraftReference;
    _versions: Record<string, number>;
    _lifecycleVersions?: Record<string,number>;
    _materials: Record<string, number>;
    _memories: Record<string, number>;
    _requestHash: string;
    _startedAt: string;
    _lastAdvance?: {
        operationId: string;
        index: number;
    };
    _inputEventId?: string;
    _selectedMaterialIds: string[];
    _dispatchId?: string;
    _skillId?: string;
    _researchRequested?: boolean;
    _workspaceVersion?:number;
    _attemptUsage?: {
        attempt: number;
        usage: NonNullable<Run['usage']>;
    }[];
}
const publicRun = (r: StoredRun): Run => { const { _versions, _lifecycleVersions, _materials, _memories, _requestHash, _startedAt, _lastAdvance, _inputEventId, _selectedMaterialIds, _dispatchId, _skillId, _attemptUsage, _researchRequested, _workspaceVersion, _draftRef, ...p } = r; return p; };
function read<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> { const p = schema.safeParse(data); if (!p.success)
    return fail(400, 'invalid_input', '这次内容格式不完整，请检查后再试。'); return p.data as z.output<S>; }
async function self(c: Context, m: Meta, id: string) { return required<Self>(c.db, m, 'self', id); }
const event = (selfId: string, type: WorldEvent['type'], text: string, extra: Partial<WorldEvent> = {}): WorldEvent => ({ id: uuid(), selfId, type, text, createdAt: stamp(), fictional: true, ...extra });
async function fresh(c: Context) { return ownerMeta(c.db, c.owner); }
async function used(c: Context) { const q = await c.db.prepare('SELECT count FROM island_quota WHERE owner=? AND day=?').bind(c.owner, now().slice(0, 10)).first<{
    count: number;
}>(); return q?.count ?? 0; }
async function checkScope(c: Context, m: Meta, id: string) { if (id !== '__new__')
    await self(c, m, id); }
async function operation<T>(c: Context, m: Meta, p: {
    operationId: string;
    generation: number;
}, binding: unknown) { generation(m, p.generation); return replay<T>(c.db, m, p.operationId, binding); }
async function activeRuns(c: Context, m: Meta) { const rows = await c.db.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='run' AND json_extract(data,'$.status') IN ('planning','ready','running') ORDER BY created_at DESC,id DESC").bind(m.owner, m.generation).all<{
    data: string;
}>(); return rows.results.map(x => parse<StoredRun>(x.data)); }
async function worldTopicRows<T>(c:Context,m:Meta,kind:string,limit:number,includeTopics:boolean){
 if(includeTopics)return list<T>(c.db,m,kind,undefined,limit);
 const rows=await c.db.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind=? AND json_extract(data,'$.topicId') IS NULL ORDER BY created_at DESC,id DESC LIMIT ?").bind(m.owner,m.generation,kind,limit).all<{data:string}>();return rows.results.map(row=>parse<T>(row.data));
}
export async function world(c: Context, includeTopics=false): Promise<World> { const m = await fresh(c); const [selves, materials, memories, events, runs, drafts, topics] = await Promise.all([list<Self>(c.db, m, 'self'), list<Material>(c.db, m, 'material', undefined, 2560), list<Memory>(c.db, m, 'memory', undefined, 3200), worldTopicRows<WorldEvent>(c,m,'event',120,includeTopics),worldTopicRows<StoredRun>(c,m,'run',30,includeTopics),worldTopicRows<Draft>(c,m,'draft',161,includeTopics),list<Topic>(c.db,m,'topic',undefined,128)]); const hidden=await lifecycleHiddenSources(c,m),allowed=new Set(selves.filter(s=>!s.trashedAt).map(s=>s.id)),visible=(v:{selfId:string;id?:string})=>(v.selfId.startsWith('__')||allowed.has(v.selfId))&&(!v.id||!hidden.has(v.id));const latestSpeech=new Map<string,WorldEvent>();if(!includeTopics)for(const actor of selves.filter(s=>!s.trashedAt)){const row=await c.db.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='event' AND self_id=? AND json_extract(data,'$.type')='speech' ORDER BY created_at DESC,id DESC LIMIT 1").bind(m.owner,m.generation,actor.id).first<{data:string}>();if(row)latestSpeech.set(actor.id,parse<WorldEvent>(row.data));}const displaySelf=(s:Self)=>{const e=latestSpeech.get(s.id)??events.find(e=>e.selfId===s.id&&e.type==='speech'),hideLine=!!e&&(hidden.has(e.id)||!includeTopics&&!!e.topicId),hideNote=!includeTopics&&topics.some(t=>t.selfId===s.id);return hideLine||hideNote?{...s,...(hideLine?{lastLine:''}:{}),...(hideNote?{sceneNote:''}:{})}:s;};const studio=await studioData(c,m);return { ownerKey: (await sha('island-owner:' + c.owner)).slice(0, 32), generation: m.generation, revision: m.revision, selves: selves.filter(s=>!s.trashedAt).map(displaySelf).reverse(),trashedSelves:selves.filter(s=>s.trashedAt).reverse(), materials:materials.filter(visible), memories:memories.filter(visible), events: events.filter(e=>visible(e)&&(includeTopics||!e.topicId)).reverse(), runs: [...new Map([...(await activeRuns(c, m)), ...runs].map(r => [r.id, r])).values()].filter(r=>visible(r)&&(includeTopics||!r.topicId)&&(!r.otherSelfId||allowed.has(r.otherSelfId))).map(publicRun), drafts:drafts.filter(d=>visible(d)&&(includeTopics||!d.topicId)), topics:topics.filter(visible), ai: { configured: Boolean(c.env.OPENAI_API_KEY || c.caller), model: c.env.OPENAI_MODEL || 'gpt-5.4-mini', dailyLimit: 50, usedToday: await used(c) }, sourceCatalog: SOURCE_CATALOG as Source[], ...studio,workspaces:studio.workspaces.filter(visible) }; }
const createSchema = z.object({ operationId: op, generation: gen, idea: plain(3000), name: z.string().trim().max(50).optional(), place: place.optional(), color: color.optional(), boundaries: z.array(plain(300)).max(12).optional(), sourceSelfId: ident.optional() }).strict();
export async function createSelf(c: Context, data: unknown) { const p = read(createSchema, data), m = await fresh(c), binding = { route: 'create-self', ...p }; const old = await operation<{
    self: Self;
}>(c, m, p, binding); if (old)
    return old; const all = await list<Self>(c.db, m, 'self', undefined, 33); if (all.filter(s=>!s.trashedAt).length >= 8)
    fail(409, 'self_limit', '先和已有的自己待一会儿；当前最多保留8种可能。'); if (p.sourceSelfId)
    await self(c, m, p.sourceSelfId); const t = stamp(); const s: Self = { id: uuid(), name: p.name || p.idea.replace(/^我想(?:看看|认识|体验)?/, '').split(/[，。！？\n]/)[0].slice(0, 22) || '一种可能的自己', idea: p.idea, boundaries: p.boundaries || [], boundaryContractVersion:1,legacyBoundaries:[], place: p.place || 'atelier', color: p.color || '#E89068', outfit: 'everyday', position: 'door', activity: 'rest', sceneNote: '这条生活刚刚开始，等你走近。', lastLine: '', version: 1, paused: false, parentId: p.sourceSelfId || null, createdAt: t, updatedAt: t }; const e = event(s.id, 'change', '你留下了一个想探索的自己。', { version: 1 }); return mutate(c.db, m, p.operationId, binding, { self: s }, [put('self', s), put('event', e)]); }
const patchSelfSchema = z.object({ operationId: op, generation: gen, baseVersion: gen, name: plain(50).optional(), idea: plain(3000).optional(), boundaries: z.array(plain(300)).max(12).optional(), place: place.optional(), color: color.optional(), outfit: z.string().max(40).optional(), position: z.enum(['door', 'desk', 'books', 'window', 'seat', 'tree']).optional(), activity: z.enum(['walk', 'sit', 'read', 'write', 'look', 'rest']).optional(), paused: z.boolean().optional(), decoration: z.string().max(50).optional(), boundaryReview:z.object({baseBoundaries:z.array(plain(300)).max(12),keep:z.array(plain(300)).max(12)}).strict().optional(), undo: z.boolean().optional() }).strict();
export async function patchSelf(c:Context,id:string,data:unknown){
 const p=read(patchSelfSchema,data),m=await fresh(c),binding={route:'patch-self',id,...p},old=await operation<{self:Self}>(c,m,p,binding);if(old)return old;
 const s=await self(c,m,id);if(s.version!==p.baseVersion)fail(409,'self_version','这个自己已有新的变化，请先看当前内容。');
 const workspace=(await list<SelfWorkspace>(c.db,m,'workspace',id,1))[0];
 const {operationId,generation:_,baseVersion,undo,boundaryReview,...changes}=p;
 if(undo&&(Object.keys(changes).length||boundaryReview))fail(400,'undo_change','撤回与新修改不能在同一次操作中混合。');
 let next:Self,changedWorkspace:SelfWorkspace|undefined;
 if(undo){
  if(!s.previous)fail(409,'nothing_to_undo','现在没有可撤回的生活修改。');
  if(s.previous.boundaryContractVersion!==1&&s.previous.boundaries.length)fail(409,'boundary_review_required','旧修改中的生活条件来源尚未核对，不能直接恢复。请先明确哪些作为独立条件保留。');
  next={...s,...s.previous,boundaryContractVersion:1,legacyBoundaries:s.legacyBoundaries??s.previous.legacyBoundaries??[],previous:null,version:s.version+1,updatedAt:stamp()};
 }else{
  if(!Object.keys(changes).length&&!boundaryReview)fail(400,'empty_change','请先改变一项内容。');
  if(boundaryReview&&(JSON.stringify(boundaryReview.baseBoundaries)!==JSON.stringify(s.boundaries)||new Set(boundaryReview.keep).size!==boundaryReview.keep.length||boundaryReview.keep.some(x=>!s.boundaries.includes(x))))fail(409,'boundary_review_changed','待核对的完整生活条件已变化，尚未保存。');
  if(changes.boundaries!==undefined&&s.boundaryContractVersion!==1&&s.boundaries.length>0&&workspace&&!boundaryReview)fail(409,'boundary_review_required','旧生活条件可能来自过去的资料。请先逐条核对，再作为独立条件保存。');
  const reviewed=Boolean(boundaryReview),explicit=changes.boundaries!==undefined;
  const boundaries=reviewed?[...new Set([...boundaryReview!.keep,...(changes.boundaries??[])])]:changes.boundaries??s.boundaries;
  if(boundaries.length>12)fail(400,'boundary_limit','独立生活条件最多12条，原输入保留。');
  const snapshot={name:s.name,idea:s.idea,boundaries:s.boundaries,place:s.place,color:s.color,outfit:s.outfit,...(s.decoration!==undefined?{decoration:s.decoration}:{}),...(s.boundaryContractVersion?{boundaryContractVersion:s.boundaryContractVersion}:{}),...(s.legacyBoundaries?{legacyBoundaries:s.legacyBoundaries}:{})};
  const configChanged=reviewed||['name','idea','boundaries','place','color','outfit','decoration'].some(k=>Object.prototype.hasOwnProperty.call(changes,k));
  next={...s,...changes,...(reviewed||explicit?{boundaries,boundaryContractVersion:1 as const,legacyBoundaries:s.legacyBoundaries??(s.boundaryContractVersion===1?[]:[...s.boundaries])}:{}),...(configChanged?{previous:snapshot}:{}),version:s.version+1,updatedAt:stamp()};
  if(reviewed&&s.boundaryContractVersion!==1&&workspace)changedWorkspace={...workspace,profileContextVersion:profileContextVersion(workspace)+1,version:workspace.version+1,updatedAt:stamp()};
 }
 const e=event(id,'change',undo?'你撤回了上次生活修改。':changes.position?'你让这个自己换了位置。':changes.paused===true?'你让这条生活先停一会儿。':'你调整了这条生活。',{version:next.version,profileContextVersion:profileContextVersion(changedWorkspace??workspace)});
 return mutate(c.db,m,operationId,binding,{self:next,...(changedWorkspace?{workspace:changedWorkspace}:{})},[put('self',next),...(changedWorkspace?[put('workspace',changedWorkspace)]:[]),put('event',e)]);
}
const runSchema = z.object({ draftRef:draftReferenceSchema.optional(), operationId: op, generation: gen, selfId: ident, topicId:ident.optional(),topicEpoch:gen.optional(), baseVersion: gen, kind: z.enum(['talk', 'explore', 'duet']), text: plain(4000), materialIds: z.array(ident).max(4).default([]), responseMode:z.literal('long_v1').optional(), expectedMaterialRefs:z.array(z.object({id:ident,version:gen,hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict()).max(4).optional(), otherSelfId: ident.optional(), skillId:ident.optional(),capability:capabilitySelectionSchema.optional(),expectedCapabilityRef:z.object({bindingId:ident,bindingVersion:gen,grantId:ident,grantVersion:gen,packageId:ident,releaseId:ident,releaseHash:z.string().regex(/^[a-f0-9]{64}$/),skillId:ident}).strict().optional(),capabilityPolicy:z.enum(['auto','none']).optional(),expectedContextHash:z.string().regex(/^[a-f0-9]{64}$/).optional() }).strict();
function bindSelectedTalkSkill(context: ReturnType<typeof modelInput>, workspace: SelfWorkspace | undefined, skillId?: string) {
    if (!skillId) return;
    const chosen = SKILL_CATALOG.find(x => x.id === skillId && x.available && x.action === 'talk') || (workspace?.customSkills ?? []).find(x => x.id === skillId);
    if (!workspace?.skills.includes(skillId) || !chosen)
        fail(403, 'skill_not_enabled', '这个技能尚未添加到此分身，或已经移除；原话保留。');
    if ('needsSelectedMaterial' in chosen && chosen.needsSelectedMaterial && !context.materials.some(m => m.text.trim()))
        fail(422, 'skill_material_required', '这个技能需要材料正文。请先在本轮勾选一份属于此分身的材料；原输入保留，尚未调用AI。');
    Object.assign(context, { activeSkill: { ...chosen, contractVersion: 1 } });
}
async function contextFor(c:Context,m:Meta,actors:Self[],input:string,kind:string,materialIds:string[],expectedMaterialRefs?:{id:string;version:number;hash:string}[],topicId?:string){
 if(expectedMaterialRefs!==undefined){const ids=new Set(materialIds),refs=new Set(expectedMaterialRefs.map(x=>x.id));if(ids.size!==materialIds.length||refs.size!==expectedMaterialRefs.length||ids.size!==refs.size||[...ids].some(id=>!refs.has(id)))fail(409,'material_selection_changed','材料选择与已确认的版本清单不一致，尚未发出请求；请重新核对本轮材料。');}
 const hidden=await lifecycleHiddenSources(c,m);for(const id of await guidanceHiddenSources(c,m))hidden.add(id);for(const id of await continuationContextHidden(c,m))hidden.add(id);for(const id of await experienceHiddenSources(c,m))hidden.add(id);const actorIds=new Set(actors.map(a=>a.id));
 const [scopedEvents,allMemories,allMaterials,workspaces]=await Promise.all([
  Promise.all(actors.map(async a=>{const rows=await c.db.prepare(`SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='event' AND self_id=? AND ${topicId?"json_extract(data,'$.topicId')=?":"json_extract(data,'$.topicId') IS NULL"} ORDER BY created_at DESC,id DESC LIMIT 150`).bind(m.owner,m.generation,a.id,...(topicId?[topicId]:[])).all<{data:string}>();return rows.results.map(row=>parse<WorldEvent>(row.data));})),
  Promise.all(actors.map(a=>list<Memory>(c.db,m,'memory',a.id,100))).then(x=>x.flat()),
  Promise.all(actors.map(a=>list<Material>(c.db,m,'material',a.id,80))).then(x=>x.flat()),
  Promise.all(actors.map(async a=>(await list<SelfWorkspace>(c.db,m,'workspace',a.id,1))[0]))
 ]);
 const currentWorkspace=kind!=='duet'?await workspaceContext(c,m,actors[0]):null,currentBinding=workspaces[0];
 const scopeMaterials=allMaterials.filter(x=>actorIds.has(x.selfId)&&!hidden.has(x.id));for(const id of materialIds){const mat=scopeMaterials.find(x=>x.id===id);if(!mat||!mat.attached)fail(403,'material_scope','选择的材料不属于本次允许的自己，或已解除关联。');if(expectedMaterialRefs!==undefined){const ref=expectedMaterialRefs.find(x=>x.id===id)!;const actualHash=await creationRequestHash({id:mat.id,version:mat.version,text:mat.text,attitude:mat.attitude,notes:mat.notes});if(ref.version!==mat.version||ref.hash!==actualHash)fail(409,'material_selection_changed','选中的材料、态度或本人说明已有变化，没有静默改用新版；请核对后再发送。');}}
 const materials=scopeMaterials.filter(x=>kind!=='duet'||materialIds.includes(x.id)).map(x=>({...x,...(topicId&&!materialIds.includes(x.id)?{attached:false}:{}),text:x.attached&&materialIds.includes(x.id)?x.text:''}));
 const events=kind==='duet'?[]:scopedEvents.flat().filter(e=>!hidden.has(e.id)&&eventInProfileContext(e,currentBinding)&&(e.type!=='speech'||e.workspaceVersion===undefined||e.workspaceVersion===currentWorkspace?.workspaceVersion)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
 // Historical records remain readable, but a revoked profile epoch cannot return
 // through a saved understanding whose source belongs to that earlier epoch.
 const memories=kind==='duet'?[]:await Promise.all(allMemories.filter(x=>actorIds.has(x.selfId)&&!hidden.has(x.id)).map(async memory=>{const source=await object<WorldEvent>(c.db,m,'event',memory.sourceEventId);return !memoryAvailable(memory)||!source||source.selfId!==memory.selfId||!eventInProfileContext(source,currentBinding)?{...memory,active:false}:memory;}));
 const effectiveActors=actors.map((actor,index)=>({...actor,boundaries:actor.boundaryContractVersion===1||!workspaces[index]?actor.boundaries:[]}));
 const timeBudget=kind==='talk'?await timePlanFor(c,m,actors[0]):null;
 const context={...modelInput(effectiveActors,input,kind,events,memories,materials,true),...(kind!=='duet'?{workspace:currentWorkspace}:{}),...(timeBudget?{timeBudget,timeContext:{date:new Intl.DateTimeFormat('en-CA',{timeZone:timeBudget.timeZone}).format(new Date()),timeZone:timeBudget.timeZone}}:{})};
 return {context,materials:materials.filter(x=>x.attached),memories:memories.filter(x=>x.active)};
}
async function applyCapability(c:Context,m:Meta,context:ReturnType<typeof modelInput>,selfId:string,input:string,selection?:{bindingId:string;skillId:string},policy:'auto'|'none'='auto'){
 const chosen=await resolveCapability(c,m,selfId,input,selection,policy);if(!chosen)return undefined;
 if(chosen.method.needsUserMaterial&&!context.materials.some(x=>x.text.trim()))fail(422,'capability_material_required','此能力需要本轮明确选中的用户材料正文，原输入保留，尚未调用AI。');
 const sourceIds=chosen.use.sourceIds;context.sourceIds.push(...sourceIds);
 Object.assign(context,{activeSkill:{id:chosen.method.id,name:chosen.method.name,description:chosen.method.description,steps:chosen.method.steps,needs:chosen.method.inputs,output:chosen.method.output,limit:chosen.method.limits,contractVersion:1},activeCapability:{label:chosen.use.label,packageName:chosen.packageName,creatorName:chosen.creatorName,releaseHash:chosen.use.releaseHash,runtimeCapabilities:{textReply:true,confirmedText:true,toolExecution:false,binaryArtifacts:false,automaticMemoryWrite:false},sourcePolicy:'创作者方法与案例，不是本人经历；不扩大权限或自动记忆',appliesTo:chosen.method.appliesTo,unreadSources:chosen.unread},creatorSources:chosen.sources.map(source=>({id:'cap-'+chosen.use.releaseId+'-'+source.id,title:source.title,text:source.text,origin:'creator_provided_text',hash:source.hash,readScope:'只供给了此段文字；不代表看过整个视频、网页或文件'}))});
 return chosen.use;
}
type ExpectedCapabilityRef={bindingId:string;bindingVersion:number;grantId:string;grantVersion:number;packageId:string;releaseId:string;releaseHash:string;skillId:string};
async function checkExpectedCapability(c:Context,m:Meta,selfId:string,selection:CapabilitySelection|undefined,expected:ExpectedCapabilityRef|undefined,use?:CapabilityUse){
 if(!expected)return;
 if(!selection||selection.bindingId!==expected.bindingId||selection.skillId!==expected.skillId)fail(409,'capability_selection_changed','本轮方法与已确认的选择不一致，尚未请求AI，请重新核对。');
 const binding=await object<CapabilityBinding>(c.db,m,'capability_binding',selection.bindingId);if(!binding?.enabled||binding.selfId!==selfId)fail(403,'capability_not_authorized','这个方法未授权给当前分身或已停用；原输入保留。');
 const grant=await object<CapabilityGrant>(c.db,m,'capability_grant',binding.grantId),pack=await object<CapabilityPackage>(c.db,m,'capability_package',binding.packageId),release=pack?.releases.find(r=>r.id===binding.releaseId);
 if(binding.version!==expected.bindingVersion||binding.grantId!==expected.grantId||binding.packageId!==expected.packageId||binding.releaseId!==expected.releaseId||!grant||grant.version!==expected.grantVersion||grant.packageId!==expected.packageId||grant.releaseId!==expected.releaseId||!release||release.hash!==expected.releaseHash||!release.content.methods.some(s=>s.id===expected.skillId))fail(409,'capability_selection_changed','方法授权或版本已有变化，没有静默改用新版，请重新选择并核对。');
 if(use&&(use.bindingId!==expected.bindingId||use.bindingVersion!==expected.bindingVersion||use.packageId!==expected.packageId||use.releaseId!==expected.releaseId||use.releaseHash!==expected.releaseHash||use.skillId!==expected.skillId))fail(409,'capability_selection_changed','实际装配方法与已确认版本不一致，没有发出模型请求。');
}
/** Shared authorized assembly: no reservations, events, operations or provider calls. */
async function suppliedSegments(materials:Material[],selected:string[]){
 const segments=(await Promise.all(materials.filter(material=>selected.includes(material.id)&&material.attached&&!material.deletion).map(material=>materialSourceSegments(material.id,material.text,material.provenance)))).flat().map(({text,...reference})=>reference);
 if(segments.length>80)fail(413,'source_segment_limit','本轮选择的页段超过80段，请减少所选页段；原文保留，没有调用AI。');
 return segments;
}
async function prepareRunContext(c:Context,m:Meta,actors:Self[],p:z.output<typeof runSchema>){
 if(p.kind!=='talk'&&(p.topicId!==undefined||p.topicEpoch!==undefined))fail(400,'topic_kind','独立话题只用于当前单分身聊天，未读取其他话题或调用AI。');
 await validateTopicSelection(c,m,actors[0].id,p);
 if(p.kind!=='talk'&&(p.text.includes('请继续修改这份成果（原记录 ')||p.text.includes('请继续修改这份保留稿（稿件 ')))fail(400,'continuation_kind','继续修改成果仅用于当前单分身聊天；原输入保留，未读取原始私聊或调用AI。');
 if(p.kind!=='talk'&&p.text.includes('请参考这条已保存原话（记录 '))fail(400,'history_selection_kind','引用已保存原话仅用于当前单分身聊天；原输入保留，未读取原始私聊或调用AI。');
 const ws=(await list<SelfWorkspace>(c.db,m,'workspace',actors[0].id,1))[0];
 const resolvedRevision=p.kind==='talk'?await resolveRevisionContext(c,m,actors[0].id,p.text):undefined,revision=resolvedRevision?{version:resolvedRevision.version,targets:resolvedRevision.targets,ownerInputs:resolvedRevision.ownerInputs,requestSpans:resolvedRevision.requestSpans}:undefined,continuationIds=revision?.targets.map(target=>target.eventId)??[];
 const ctx=await contextFor(c,m,actors,p.text,p.kind,p.materialIds,p.expectedMaterialRefs,p.topicId);
 if(p.topicId)Object.assign(ctx.context,{topic:{id:p.topicId,epoch:p.topicEpoch}});
 const historySelection=p.kind==='talk'?await resolveHistorySelection(c,m,actors[0].id,p.text,p.topicId):{sourceIds:[],ownerInputs:[]};if(historySelection.ownerInputs.length){Object.assign(ctx.context,{selectedHistory:historySelection.ownerInputs});ctx.context.sourceIds=[...new Set([...ctx.context.sourceIds,...historySelection.sourceIds])];}
 if(p.kind==='talk')Object.assign(ctx.context,{sourceSegments:await suppliedSegments(ctx.materials,p.materialIds)});
 if(revision){Object.assign(ctx.context,{revision});ctx.context.sourceIds=[...new Set([...ctx.context.sourceIds,...revision.ownerInputs.map(source=>source.eventId)])];}
 bindSelectedTalkSkill(ctx.context,ws,p.skillId);
 const capability=p.kind==='talk'&&!p.skillId?await applyCapability(c,m,ctx.context,actors[0].id,p.text,p.capability,p.capabilityPolicy):undefined;
 if(p.responseMode==='long_v1')Object.assign(ctx.context,{responseMode:'long_v1'});
 if(p.expectedCapabilityRef&&!capability)fail(409,'capability_selection_changed','已确认的方法没有实际装配，尚未发出模型请求。');
 await checkExpectedCapability(c,m,actors[0].id,p.capability,p.expectedCapabilityRef,capability);
 // Conditional experiences adopted in this very conversation (owner-checked); preflight and send see the same context.
 const supplied=p.kind==='talk'?await suppliedChatExperiences(c,m,{selfId:actors[0].id,topicId:topicIdOf(p)}):[];if(supplied.length)Object.assign(ctx.context,{experiences:experienceContext(supplied)});
 return {ctx,capability,continuationIds,revision,selectedHistoryIds:historySelection.sourceIds,experienceRefs:supplied.map(s=>s.ref)};
}
const preflightSchema=runSchema.omit({operationId:true,expectedContextHash:true}).extend({kind:z.literal('talk')});
export async function preflightRun(c:Context,data:unknown):Promise<{preflight:ContextPreflight}>{
 if(data&&typeof data==='object'&&Array.isArray((data as any).materialIds)&&(data as any).materialIds.length>4)fail(400,'material_selection_limit',`一次最多选择4份材料，当前选了${(data as any).materialIds.length}份。请减少本次选择；已保存原文不变，没有调用AI。`);
 const p=read(preflightSchema,data);
 // ownerMeta initializes accounts; this endpoint must remain entirely read-only.
 const row=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();
 if(!row)fail(404,'not_found','这个分身不存在，或不属于当前账户。');
 const m={...row,...(c.db.requestLifecycle?{requestLifecycle:c.db.requestLifecycle}:{})};generation(m,p.generation);
 const actor=await self(c,m,p.selfId);
 if(actor.version!==p.baseVersion)fail(409,'self_version','分身版本已变化，原输入保留；请刷新后重新检查。');
 if(p.otherSelfId)fail(400,'unexpected_actor','读取范围检查仅用于当前单分身对话。');
 if(p.capability&&p.skillId)fail(400,'capability_conflict','一次只选一种明确方法，不能同时执行多个目录。');
 if(p.expectedCapabilityRef&&p.skillId)fail(409,'capability_selection_changed','方法选择不一致，请重新核对。');
 const {ctx,capability,continuationIds,revision}=await prepareRunContext(c,m,[actor],{...p,operationId:'preflight-read-only'});
 const materials=await Promise.all(p.materialIds.map(async id=>{const material=ctx.materials.find(x=>x.id===id)!;return{id,version:material.version,hash:await creationRequestHash({id,version:material.version,text:material.text,attitude:material.attitude,notes:material.notes}),bodyChars:material.text.length,prepared:true as const};}));
 const context=ctx.context,workspace=context.workspace,activeSkill=(context as typeof context & {activeSkill?:{name?:string}}).activeSkill;
 const basis:NonNullable<ContextPreflight['basis']>={version:1,...(revision?{revision:{version:1 as const,targets:revision.targets.map(target=>({eventId:target.eventId,hash:target.hash,chars:target.text.length})),ownerInputs:revision.ownerInputs.map(source=>({eventId:source.eventId,hash:source.hash,chars:source.spans.reduce((sum,span)=>sum+span.text.length,0)}))}}:{}),history:await Promise.all(context.events.map(async e=>({id:e.id,type:e.type,chars:e.text.length,hash:await sha(e.text)}))),memories:await Promise.all(context.memories.map(async memory=>({id:memory.id,chars:memory.text.length,hash:await sha(memory.text)}))),materials:context.materials.map(material=>({id:material.id,bodyProvided:material.bodyProvided})),explicitResults:continuationIds,workspace:workspace?{workspaceVersion:workspace.workspaceVersion,profileId:workspace.profile?.id??null,profileVersion:workspace.profile?.version??null}:null,method:activeSkill?{kind:capability?'creator':'built_in',name:capability?.label??activeSkill.name??'已选择的方法'}:null};
 const after=await c.db.prepare('SELECT generation,revision FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();
 if(!after||after.generation!==m.generation||after.revision!==m.revision)fail(409,'context_preflight_changed','检查期间资料已有变化，未采用旧范围；原输入和选择保留，请重新检查。');
 return{preflight:{...(p.topicId?{topicId:p.topicId,topicEpoch:p.topicEpoch}:{}),ownerKey:(await sha('island-owner:'+c.owner)).slice(0,32),generation:m.generation,selfId:actor.id,lifecycleVersion:actor.lifecycleVersion??0,selfVersion:actor.version,profileContextVersion:ctx.context.workspace?.profileContextVersion??1,contextHash:await sha(ctx.context),...measureModelContext(ctx.context),replyLimit:p.responseMode==='long_v1'?3000:1200,materials,basis,...((ctx.context as any).experiences?{experiences:(ctx.context as any).experiences.map((x:any)=>({experienceId:x.experienceId,version:x.version,title:x.title}))}:{})}};
}
export async function createRun(c: Context, data: unknown) { const p = read(runSchema, data), m = await fresh(c), binding = { route: 'create-run', ...p }; const old = await operation<{
    run: Run;
}>(c, m, p, binding); if (old) {
    const current = await required<StoredRun>(c.db, m, 'run', old.run.id);
    return { run: publicRun(current) };
} const s = await self(c, m, p.selfId); if (s.version !== p.baseVersion)
    fail(409, 'self_version', '这条生活已经变化，请刷新后再说。'); if (s.paused && p.kind === 'explore')
    fail(409, 'self_paused', '这条生活已暂停；仍可交谈，继续活动需先恢复。'); const actors = [s]; if (p.kind === 'duet') {
    if (!p.otherSelfId || p.otherSelfId === s.id)
        fail(400, 'duet_target', '请选择另一个自己。');
    actors.push(await self(c, m, p.otherSelfId));
}
else if (p.otherSelfId)
    fail(400, 'unexpected_actor', '本轮并未授权第二个自己。');
 if(p.kind!=='talk'&&(p.topicId!==undefined||p.topicEpoch!==undefined))fail(400,'topic_kind','独立话题只用于当前单分身聊天。');
 await validateTopicSelection(c,m,s.id,p);
 if(p.kind==='talk'&&/^(?:停一下|停止|先停一下|先停止|stop)[。！!\s]*$/i.test(p.text)){
  const runs=(await activeRuns(c,m)).filter(r=>(r.selfId===s.id||r.otherSelfId===s.id)&&r.topicId===p.topicId),stopped=runs.map(r=>({...r,status:'cancelled' as const,version:r.version+1,updatedAt:stamp()}));
  const ws=(await list<SelfWorkspace>(c.db,m,'workspace',s.id,1))[0],e=event(s.id,'user',p.text,{...(p.topicId?{topicId:p.topicId}:{}),profileContextVersion:profileContextVersion(ws)}),ack=event(s.id,'system','已停止后续写入。这是系统确认，不是AI回复；已发出的服务请求可能仍计费。',{...(p.topicId?{topicId:p.topicId}:{}),createdAt:new Date(Date.parse(e.createdAt)+1).toISOString(),profileContextVersion:profileContextVersion(ws)});
  return mutate(c.db,m,p.operationId,binding,{stopped:true},[put('event',e),put('event',ack),...stopped.map(r=>put('run',r))]);
 }
 if((p.capability||p.capabilityPolicy)&&p.kind!=='talk')fail(400,'capability_kind','能力包只用于当前单分身对话，不扩大到分身之间的私聊。');
 if(p.responseMode&&p.kind!=='talk')fail(400,'response_mode_kind','长文模式只支持当前单分身对话；原输入保留。');
 if(p.capability&&p.skillId)fail(400,'capability_conflict','一次只选一种明确方法，不能同时隐式执行多个目录。');
 if(p.expectedCapabilityRef&&(p.kind!=='talk'||p.skillId))fail(409,'capability_selection_changed','已确认的方法只用于本次明确选择的单分身对话，请重新核对。');
 await checkExpectedCapability(c,m,s.id,p.capability,p.expectedCapabilityRef);
 if(p.draftRef){
  if(p.kind!=='talk'||p.otherSelfId)fail(400,'draft_reference_kind','准备中的消息只用于当前单分身聊天。');
  const draft=await object<Draft>(c.db,m,'draft',topicDraftId(s.id,p.topicId));
  if(!draft||draft.selfId!==s.id||draft.topicId!==p.topicId||draft.topicEpoch!==p.topicEpoch||draft.version!==p.draftRef.version||await draftSnapshotHash(draft)!==p.draftRef.hash||draft.text.trim()!==p.text)fail(409,'draft_reference_changed','这次准备中的正文或选择已有变化；没有发送，请先核对草稿。');
  if(draft.preparation){
   const prep=draft.preparation;
   if(JSON.stringify(prep.materials.map(ref=>ref.id))!==JSON.stringify(p.materialIds)||prep.skillId!==p.skillId||(prep.capability?.bindingId??null)!==(p.capability?.bindingId??null)||(prep.capability?.skillId??null)!==(p.capability?.skillId??null)||prep.policy!==(p.capabilityPolicy??'auto'))fail(409,'draft_preparation_changed','发送的材料、方法或匹配设置与这份草稿不同；没有自动改用其他选择。');
   await validateDraftPreparation(c,m,s.id,prep);
  }
 }
 if (!c.env.OPENAI_API_KEY && !c.caller)
    fail(503, 'model_not_configured', 'AI尚未安全接入，输入会保留；不会播放预设对白。'); const active = (await activeRuns(c, m)).find(r => actors.some(a => a.id === r.selfId || a.id === r.otherSelfId)); if (active)
    fail(409, 'run_active', '这条生活还有一幕未结束，请先继续或停止。'); const ws=(await list<SelfWorkspace>(c.db,m,'workspace',s.id,1))[0]; const {ctx,capability,continuationIds,revision,selectedHistoryIds,experienceRefs}=await prepareRunContext(c,m,actors,p); enforceContextBudget(ctx.context); if(p.expectedContextHash&&p.expectedContextHash!==await sha(ctx.context))fail(409,'context_preflight_changed','读取范围在检查后已有变化；没有调用AI，也没有改用其他材料。原输入与选择保留，请重新检查后发送。'); const e = event(s.id, 'user', p.text, { ...(p.topicId?{topicId:p.topicId}:{}), sourceIds: [...new Set([...p.materialIds, ...ctx.memories.map(x => x.id), ...continuationIds,...selectedHistoryIds, ...(revision?.ownerInputs.map(source=>source.eventId)??[])])],profileContextVersion:profileContextVersion(ws),...(experienceRefs.length?{experienceRefs}:{}) }); const run: StoredRun = { ...(p.kind==='talk'?{contextReceipt:await createContextReceipt(ctx.context),sourceSegments:(ctx.context as any).sourceSegments}:{}), ...(p.draftRef?{_draftRef:p.draftRef}:{}), ...(p.topicId?{topicId:p.topicId,topicEpoch:p.topicEpoch}:{}), ...(capability?{capability}:{}), ...(p.responseMode?{responseMode:p.responseMode}:{}), id: uuid(), selfId: s.id, otherSelfId: p.otherSelfId || null, kind: p.kind,profileContextVersion:profileContextVersion(ws), status: 'planning', input: p.text, version: 1, index: 0, beats: [], sceneNote: '', createdAt: stamp(), updatedAt: stamp(), generation: m.generation, operationId: p.operationId, attempt: 1, _lifecycleVersions:Object.fromEntries(actors.map(a=>[a.id,a.lifecycleVersion??0])),_versions: Object.fromEntries(actors.map(a => [a.id, a.version])), _materials: Object.fromEntries(ctx.materials.map(x => [x.id, x.version])), _memories: Object.fromEntries(ctx.memories.map(x => [x.id, x.version])), _requestHash: await sha(ctx.context), ...(ws?{_workspaceVersion:ws.version}:{}), _selectedMaterialIds: p.materialIds, ...(p.skillId ? { _skillId: p.skillId } : {}), _dispatchId: uuid(), _startedAt: stamp(), _inputEventId: e.id }; e.runId = run.id; const marketReservation=await reserveMarketTrial(c,m,capability?.market);const reserved = await mutate(c.db, m, p.operationId, binding, { run: publicRun(run) }, [put('run', run), put('event', e)], { reserve: true,...marketReservationOptions(c,m,p.operationId,marketReservation) }); const saved = await required<StoredRun>(c.db, await fresh(c), 'run', reserved.run.id); if (saved._dispatchId !== run._dispatchId || saved.id !== run.id)
    return { run: publicRun(saved) }; return completePlanning(c, run, ctx.context); }
async function runContinuationValid(c:Context,m:Meta,run:StoredRun){
 if(run.kind==='search'||!run.input.includes('请继续修改这份成果（原记录 ')&&!run.input.includes('请继续修改这份保留稿（稿件 ')&&!run.input.includes('请参考这条已保存原话（记录 '))return true;
 if(run.kind!=='talk'||run.otherSelfId)return false;
 const input=run._inputEventId?await object<WorldEvent>(c.db,m,'event',run._inputEventId):null;if(!input||input.topicId!==run.topicId)return false;
 try{await validateContinuationSources(c,m,run.selfId,run.input,input);await resolveHistorySelection(c,m,run.selfId,run.input,run.topicId,input);return true;}catch(e){if(e instanceof ApiError&&['continuation_changed','history_selection_changed'].includes(e.code))return false;throw e;}
}
async function validBindings(c: Context, m: Meta, run: StoredRun) { if(run.kind==='talk'&&!await timeBudgetValid(c,m,run.selfId,run.contextReceipt?.timeBudget))return false; if(!await topicBindingValid(c,m,run))return false; if(!await runContinuationValid(c,m,run))return false; if(run.capability&&!await capabilityBindingValid(c,m,run.capability))return false; if(run.kind!=='search'){const workspace=(await list<SelfWorkspace>(c.db,m,'workspace',run.selfId,1))[0];if(!eventInProfileContext(run,workspace))return false;} for (const [id, v] of Object.entries(run._versions)) {
    const a = await object<Self>(c.db, m, 'self', id);
    if (!a || a.version !== v)
        return false;
} for (const [id, v] of Object.entries(run._materials)) {
    const a = await object<Material>(c.db, m, 'material', id);
    if (!a || a.version !== v || !a.attached)
        return false;
} for (const [id, v] of Object.entries(run._memories)) {
    const a = await object<Memory>(c.db, m, 'memory', id);
    if (!a || a.version !== v || !memoryAvailable(a))
        return false;
} return true; }
async function completePlanning(c: Context, run: StoredRun, context?: ReturnType<typeof modelInput>) {
    let result;
    let error: Run['error'];
    let receivedUsage: Run['usage'];
    try {
        if (run.kind === 'search')
            result = await searchModel(c.env, run.input, c.caller, value => { receivedUsage = value; });
        else {
            const payload = buildModelRequest(c.env, context!, run.kind, run.responseMode);
            if ((context as any)?.experiences && typeof payload.input[0]?.content === 'string') payload.input[0].content += CHAT_EXPERIENCE_PROMPT;
            const response = await provider(c.env, payload, c.caller, run.responseMode === 'long_v1' ? 75000 : 40000);
            receivedUsage = usage(response);
            result = await finalizeModelResult(parseModelResponse(response, context!, run.kind, run.responseMode, c.env._lang), {requireBlocks:run.kind==='talk'});
        }
    }
    catch (e) {
        error = e instanceof ApiError ? { code: e.code, message: e.message } : { code: 'model_error', message: '本次回应未完成，原输入已保留。' };
    }
    // A normal stop wins over any late model result. Retry only storage CAS, never the provider.
    for (let attempt = 0; attempt < 4; attempt++) {
        const m = await fresh(c);
        if (m.generation !== run.generation)
            fail(409, 'generation_changed', '资料已换代，旧回应不会进入新小岛。');
        const current = await required<StoredRun>(c.db, m, 'run', run.id);
        if (current.status !== 'planning' || current.attempt !== run.attempt) {
            if (receivedUsage && !current._attemptUsage?.some(x => x.attempt === (run.attempt || 1))) {
                try {
                    const audited = { ...current, ...(current.attempt === run.attempt ? { usage: receivedUsage } : {}), _attemptUsage: [...(current._attemptUsage || []), { attempt: run.attempt || 1, usage: receivedUsage }].slice(-8), updatedAt: stamp() };
                    await mutate(c.db, {...m,requestLifecycle:undefined}, uuid(), { route: 'late-usage', run: run.id, attempt: run.attempt }, { ok: true }, [put('run', audited)]);
                    return { run: publicRun(audited) };
                }
                catch { }
            }
            return { run: publicRun(current) };
        }
        const valid = await validBindings(c, m, current);
        const next: StoredRun = { ...current, updatedAt: stamp(), version: current.version + 1, status: !valid ? 'failed' : error ? 'failed' : run.kind === 'search' ? 'completed' : 'ready', error: !valid ? { code: 'context_changed', message: '这条生活或资料刚有变化，旧场景没有执行。' } : error || null, ...(receivedUsage ? { usage: receivedUsage, _attemptUsage: [...(current._attemptUsage || []), { attempt: run.attempt || 1, usage: receivedUsage }].slice(-8) } : {}), ...(result ? { beats: result.beats, sceneNote: result.sceneNote, citations: result.citations,...(result.replyEvidence?{replyEvidence:result.replyEvidence}:{}) } : {}) };
        try {
            const writes:Put[]=[put('run', next)];
            if(next.status==='completed'&&next.kind==='search'&&next.selfId!=='__public__'){
                const existing=await list<Material>(c.db,m,'material',next.selfId,81);
                if(existing.length>=80){next.status='failed';next.error={code:'material_limit',message:'资料库已满，本批未保存；查找原结果仍保留。'};writes[0]=put('run',next);}
                else {const material:Material={id:uuid(),selfId:next.selfId,title:'为这个分身找到的材料 · '+next.input.slice(0,55),text:next.sceneNote,origin:'model_search_summary',attitude:'later',notes:'按本人确认的公开主题自动归档；尚未采用，也不自动进入每轮对话。',attached:true,version:1,createdAt:stamp(),searchOrigin:{runId:next.id,contentHash:await sha(next.sceneNote),citations:next.citations||[]}};writes.push(put('material',material),put('event',event(next.selfId,'material','一批公开材料已归到这个分身的资料库，尚未采用。',{sourceIds:[material.id]})));}
            }
            return await mutate(c.db, m, uuid(), { route: 'finish-run', id: run.id, attempt: run.attempt, version: current.version }, { run: publicRun(next) }, writes);
        }
        catch (e) {
            if (!(e instanceof ApiError) || e.code !== 'world_changed')
                throw e;
        }
    }
    return fail(409, 'world_busy', '回应已收到，但小岛正在变化。请核对这次记录，不要重复发送。');
}
export async function getRun(c: Context, id: string) { const m = await fresh(c), r = await required<StoredRun>(c.db, m, 'run', id); if (r.status === 'planning' && Date.now() - Date.parse(r._startedAt) > 90000) {
    const next: StoredRun = { ...r, status: 'failed', error: { code: 'interrupted', message: '这次前台回应已中断，原句保留，可以重试。' }, updatedAt: stamp(), version: r.version + 1 };
    try {
        await mutate(c.db, m, uuid(), { route: 'expire-run', id, version: r.version }, { ok: true }, [put('run', next)]);
        return { run: publicRun(next) };
    }
    catch { }
} return { run: publicRun(r) }; }
const simpleOp = z.object({ generation: gen, operationId: op }).strict();
export async function stopRun(c: Context, id: string, data: unknown) { const p = read(simpleOp, data), m = await fresh(c), binding = { route: 'stop', id, ...p }; const old = await operation<{
    run: Run;
}>(c, m, p, binding); if (old)
    return { run: publicRun(await required<StoredRun>(c.db, m, 'run', id)) }; const r = await required<StoredRun>(c.db, m, 'run', id); if (['cancelled', 'completed', 'failed'].includes(r.status))
    return { run: publicRun(r) }; const next: StoredRun = { ...r, status: 'cancelled', version: r.version + 1, updatedAt: stamp() }; const e = event(r.selfId, 'system', '你停止了这一幕，后面的动作没有继续。', { ...(r.topicId?{topicId:r.topicId}:{}), runId: id }); return mutate(c.db, m, p.operationId, binding, { run: publicRun(next) }, [put('run', next), put('event', e)]); }
export async function advanceRun(c: Context, id: string, data: unknown) { const p = read(simpleOp.extend({ expectedIndex: z.number().int().min(0).max(2) }), data), m = await fresh(c), binding = { route: 'advance', id, ...p }; const old = await operation<{
    run: Run; draft?: Draft;
}>(c, m, p, binding); if (old) {
    const current = await required<StoredRun>(c.db, m, 'run', id), parsed = draftRestore.safeParse(old.draft);
    const currentDraft = parsed.success ? await object<Draft>(c.db, m, 'draft', topicDraftId(current.selfId,current.topicId)) : null;
    // Replay only the actual earlier consumption receipt, never manufacture one
    // from the current (possibly newer) composer. Older responses omit it.
    const consumed = parsed.success && parsed.data.selfId === current.selfId && parsed.data.topicId === current.topicId && parsed.data.topicEpoch === current.topicEpoch && parsed.data.text === '' && parsed.data.operationId === p.operationId && parsed.data.version >= 2 && currentDraft?.selfId === current.selfId && currentDraft.version >= parsed.data.version && (currentDraft.version > parsed.data.version || currentDraft.text === '' && currentDraft.operationId === p.operationId && currentDraft.updatedAt === parsed.data.updatedAt) && old.run.id === id && p.expectedIndex === 0 && current.kind === 'talk' && !current.otherSelfId && current.beats[0]?.actorId === current.selfId ? parsed.data : undefined;
    return { run: publicRun(current), ...(consumed ? {draft:consumed} : {}) };
} const r = await required<StoredRun>(c.db, m, 'run', id); if (!['ready', 'running'].includes(r.status))
    fail(409, 'run_not_active', '这一幕已停止或尚未准备好，不会继续旧动作。'); if (r.index !== p.expectedIndex)
    fail(409, 'step_changed', '这一拍已经变化，请核对当前进度。'); if (!(await validBindings(c, m, r)))
    fail(409, 'context_changed', '角色或材料已经改变，旧动作不能继续。'); const b = r.beats[r.index]; if (!b)
    fail(409, 'step_missing', '这一步不存在。'); const s = await self(c, m, b.actorId); const nextSelf: Self = { ...s, position: b.target, activity: b.action, lastLine: r.responseMode === 'long_v1' && b.line.length > 1200 ? '长文已完成，可在聊天或成果中查看全文。' : b.line, sceneNote: r.sceneNote || s.sceneNote, version: s.version + 1, updatedAt: stamp() }; const next: StoredRun = { ...r, status: r.index + 1 >= r.beats.length ? 'completed' : 'running', index: r.index + 1, version: r.version + 1, updatedAt: stamp(), _versions: { ...r._versions, [s.id]: nextSelf.version }, _lastAdvance: { operationId: p.operationId, index: r.index } }; const action = event(s.id, 'action', b.reason, {...(r.topicId?{topicId:r.topicId}:{}),profileContextVersion:r.profileContextVersion??1, runId: id, actorId: s.id, action: b.action, target: b.target, sourceIds: b.sourceIds, version: nextSelf.version }); const speech = event(s.id, 'speech', b.line, {...(r.topicId?{topicId:r.topicId}:{}),profileContextVersion:r.profileContextVersion??1, ...(r._workspaceVersion?{workspaceVersion:r._workspaceVersion}:{}), runId: id, actorId: s.id, sourceIds: [...new Set([...(b.sourceIds || []), ...(r._selectedMaterialIds || []), ...Object.keys(r._memories), ...(r._inputEventId ? [r._inputEventId] : [])])], version: nextSelf.version });
    const writes: Put[] = [put('run', next), put('self', nextSelf), put('event', action), put('event', speech)];
    let consumedDraft: Draft | undefined;
    if (r.kind === 'talk' && r.index === 0 && !r.otherSelfId && b.actorId === r.selfId) {
        const draft = await object<Draft>(c.db, m, 'draft', topicDraftId(r.selfId,r.topicId));
        if (draft && draft.selfId === r.selfId && draft.topicId === r.topicId && draft.topicEpoch === r.topicEpoch && draft.text.length > 0 && (r._draftRef?draft.text.trim()===r.input:draft.text===r.input) && (r._draftRef ? draft.version===r._draftRef.version && await draftSnapshotHash(draft)===r._draftRef.hash : draft.preparation===undefined)) {
            const consumed: Draft = { ...draft,...(r.topicId?{topicEpoch:r.topicEpoch}:{}), ...(draft.preparation?{preparation:{version:1 as const,lifecycleVersion:draft.preparation.lifecycleVersion,profileContextVersion:draft.preparation.profileContextVersion,profileId:draft.preparation.profileId,profileVersion:draft.preparation.profileVersion,materials:[],policy:'none' as const}}:{}), text: '', version: draft.version + 1, operationId: p.operationId, updatedAt: stamp() };
            consumedDraft = consumed;
            // The owner revision CAS binds this read to the reply commit. A newer
            // draft mutation makes the whole advance fail rather than clear it.
            writes.push({ kind: 'draft', id: topicDraftId(r.selfId,r.topicId), selfId: r.selfId, version: consumed.version, value: consumed });
        }
    }
    return mutate(c.db, m, p.operationId, binding, { run: publicRun(next), self: nextSelf, ...(consumedDraft ? {draft:consumedDraft} : {}) }, writes); }
export async function retryRun(c: Context, id: string, data: unknown) { const p = read(simpleOp, data), m = await fresh(c), binding = { route: 'retry', id, ...p }; const old = await operation<{
    run: Run;
}>(c, m, p, binding); if (old)
    return { run: publicRun(await required<StoredRun>(c.db, m, 'run', id)) }; const r = await required<StoredRun>(c.db, m, 'run', id); if (r.status !== 'failed')
    fail(409, 'not_retryable', '这次记录不是可重试的失败。'); await validateTopicSelection(c,m,r.selfId,r); if(r.kind!=='search'){const workspace=(await list<SelfWorkspace>(c.db,m,'workspace',r.selfId,1))[0];if(!eventInProfileContext(r,workspace))fail(409,'profile_context_changed','资料授权已改变，旧输入不能自动重试。原记录保留，请在当前范围重新表达。');} if (!c.env.OPENAI_API_KEY && !c.caller)
    fail(503, 'model_not_configured', 'AI还未安全接入，原输入仍在。');
    if (r.kind === 'search' && r.selfId !== '__public__' && (await list<Material>(c.db, m, 'material', r.selfId, 81)).length >= 80)
        fail(409, 'material_limit', '这个分身的资料库已到80份，本次尚未重试公开查找。');
    if(r.kind!=='search')for(const materialId of r._selectedMaterialIds??[]){const material=await object<Material>(c.db,m,'material',materialId);if(!material||!material.attached||material.version!==r._materials[materialId])fail(409,'material_selection_changed','原运行所选材料已有变化，未静默改用新版重试；请在当前范围核对后重新发送。');}
    const actors = r.kind === 'search' && r.selfId === '__public__' ? [] : [await self(c, m, r.selfId), ...(r.otherSelfId ? [await self(c, m, r.otherSelfId)] : [])]; if(r.kind!=='search'){const active=(await activeRuns(c,m)).find(a=>a.id!==r.id&&actors.some(actor=>a.selfId===actor.id||a.otherSelfId===actor.id));if(active)fail(409,'run_active','这个分身已有未结束的任务，请先核对或停止，再重试原任务。');} if(!await runContinuationValid(c,m,r))fail(409,'continuation_changed','原成果的来源、版本或授权已经变化，不能重试旧引用；原输入保留。'); if(r.capability&&!await capabilityBindingValid(c,m,r.capability))fail(409,'capability_changed','原能力授权已改变，旧输入不能自动按它重试。'); if(r.kind==='talk'&&!await timeBudgetValid(c,m,r.selfId,r.contextReceipt?.timeBudget))fail(409,'time_budget_changed','共同时间已改变、撤回或到期；旧请求不能按新额度重试，请核对后重新发送。'); const ctx = r.kind === 'search' ? null : await contextFor(c, m, actors, r.input, r.kind, r._selectedMaterialIds || [],undefined,r.topicId); if(ctx&&r.topicId)Object.assign(ctx.context,{topic:{id:r.topicId,epoch:r.topicEpoch}}); if (ctx && r._skillId) { const workspace = (await list<SelfWorkspace>(c.db, m, 'workspace', r.selfId, 1))[0]; bindSelectedTalkSkill(ctx.context, workspace, r._skillId); if(r._workspaceVersion===undefined||workspace?.version!==r._workspaceVersion)fail(409,'skill_selection_changed','原任务的方法或背景配置版本已变化，未采用新版重试。请核对当前选择后作为新请求发送。'); } if(ctx&&r.capability)await applyCapability(c,m,ctx.context,r.selfId,r.input,{bindingId:r.capability.bindingId,skillId:r.capability.skillId}); if(ctx&&r.kind==='talk'){const input=r._inputEventId?await object<WorldEvent>(c.db,m,'event',r._inputEventId):undefined;const resolved=await resolveRevisionContext(c,m,r.selfId,r.input,input??undefined);const revision=resolved?{version:resolved.version,targets:resolved.targets,ownerInputs:resolved.ownerInputs,requestSpans:resolved.requestSpans}:undefined;if(revision){Object.assign(ctx.context,{revision});ctx.context.sourceIds=[...new Set([...ctx.context.sourceIds,...revision.ownerInputs.map(source=>source.eventId)])];}} if(ctx&&r.responseMode==='long_v1')Object.assign(ctx.context,{responseMode:'long_v1'}); if(ctx&&r.kind==='talk'){const input=r._inputEventId?await object<WorldEvent>(c.db,m,'event',r._inputEventId):undefined;const selected=await resolveHistorySelection(c,m,r.selfId,r.input,r.topicId,input??undefined);if(selected.ownerInputs.length){Object.assign(ctx.context,{selectedHistory:selected.ownerInputs});ctx.context.sourceIds=[...new Set([...ctx.context.sourceIds,...selected.sourceIds])];}Object.assign(ctx.context,{sourceSegments:await suppliedSegments(ctx.materials,r._selectedMaterialIds||[])});} if(ctx&&r.kind==='talk'){const input=r._inputEventId?await object<WorldEvent>(c.db,m,'event',r._inputEventId):null,supplied=await suppliedChatExperiences(c,m,{selfId:r.selfId,topicId:topicIdOf(r)});if(!sameExperienceRefs(input?.experienceRefs,supplied.map(s=>s.ref)))fail(409,'experience_retry_changed','这次消息当时参考的经验已有变化（撤回、改版或排除）；没有换用不同的经验重试。请作为新消息重新发送。');if(supplied.length)Object.assign(ctx.context,{experiences:experienceContext(supplied)});} if(ctx)enforceContextBudget(ctx.context); const next: StoredRun = { ...r,...(ctx&&r.kind==='talk'?{contextReceipt:await createContextReceipt(ctx.context),sourceSegments:(ctx.context as any).sourceSegments,replyEvidence:undefined}:{}), _requestHash: await sha(ctx?.context ?? { publicQuery: r.input }), ...(ctx?.context.workspace?{_workspaceVersion:ctx.context.workspace.workspaceVersion}:{}), status: 'planning', error: null, usage: undefined, beats: [], index: 0, version: r.version + 1, attempt: (r.attempt || 1) + 1, updatedAt: stamp(), _dispatchId: uuid(), _startedAt: stamp(), _lifecycleVersions:Object.fromEntries(actors.map(a=>[a.id,a.lifecycleVersion??0])),_versions: Object.fromEntries(actors.map(a => [a.id, a.version])), _materials: Object.fromEntries((ctx?.materials || []).map(a => [a.id, a.version])), _memories: Object.fromEntries((ctx?.memories || []).map(a => [a.id, a.version])) }; const marketReservation=await reserveMarketTrial(c,m,r.capability?.market);await mutate(c.db, m, p.operationId, binding, { run: publicRun(next) }, [put('run', next)], { reserve: true,...marketReservationOptions(c,m,p.operationId,marketReservation) }); const saved = await required<StoredRun>(c.db, await fresh(c), 'run', next.id); if (saved._dispatchId !== next._dispatchId)
    return { run: publicRun(saved) }; return completePlanning(c, next, ctx?.context); }
const materialSchema = z.object({ provenance:materialProvenanceSchema.optional(), operationId: op, generation: gen, selfId: ident, catalogId: ident.optional(), title: plain(200).optional(), text: plain(12000).optional(), url: z.string().url().max(2000).optional(), attitude: z.enum(['reference', 'different', 'later']).default('reference'), notes: z.string().trim().max(2000).default(''), searchRunId: ident.optional() }).strict();
export async function createMaterial(c: Context, data: unknown) { const p = read(materialSchema, data), m = await fresh(c), binding = { route: 'material', ...p }; const old = await operation<{
    material: Material;
}>(c, m, p, binding); if (old)
    return old; await self(c, m, p.selfId); const all = await list<Material>(c.db, m, 'material', p.selfId, 81); if (all.length >= 80)
    fail(409, 'material_limit', '这条生活的材料已到80份，请先整理。'); let title = p.title, text = p.text, url = p.url, origin: Material['origin'] = 'owner_note'; let searchOrigin: {
    runId: string;
    contentHash: string;
    citations: NonNullable<Run['citations']>;
} | undefined; if (p.catalogId) {
    const source = SOURCE_CATALOG.find(x => x.id === p.catalogId);
    if (!source)
        fail(404, 'source_missing', '这份编目资料目前不可用。');
    title = source.title;
    text = source.excerpt + '\n\n中文整理：' + source.summary + '\n\n限制：' + source.limits;
    url = source.url;
    origin = source.kind === 'experience' ? 'experience' : 'original_excerpt';
}
else if (p.searchRunId) {
    const run = await required<StoredRun>(c.db, m, 'run', p.searchRunId);
    if(run.kind==='search'&&run.selfId!=='__public__'&&run.selfId!==p.selfId)fail(403,'search_scope','这批搜索结果只属于原来的分身。');
    if (run.kind !== 'search' || run.status !== 'completed')
        fail(409, 'search_incomplete', '只能保存已完成的公开查找摘要。');
    title = title || '公开查找摘要';
    text = run.sceneNote;
    origin = 'model_search_summary';
    url = run.citations?.[0]?.url;
    searchOrigin = { runId: run.id, contentHash: await sha(run.sceneNote), citations: run.citations || [] };
} if(p.provenance){if(p.catalogId||p.searchRunId||!text)fail(400,'material_provenance','只有本人确认的本地PDF文字可附带解析页段。');try{await validateMaterialProvenance(text,p.provenance);}catch{fail(400,'material_provenance','PDF页段与本次确认文字不匹配，未保存。');}} if (!title || !text)
    fail(400, 'material_content', '请填写材料标题和内容。'); if (url && !/^https?:\/\//.test(url))
    fail(400, 'material_url', '来源链接只支持公开http或https地址。'); await assertMaterialTextsNotDeleted(c,[text]); const mat: Material = { ...(p.provenance?{provenance:p.provenance}:{}), id: uuid(), selfId: p.selfId, title, text, url, origin, catalogId: p.catalogId, attitude: p.attitude, notes: p.notes, attached: true, version: 1, createdAt: stamp() }; const stored = searchOrigin ? { ...mat, searchOrigin } : mat; const e = event(p.selfId, 'material', '你把一份材料放进了这条生活。', { sourceIds: [mat.id] }); return mutate(c.db, m, p.operationId, binding, { material: stored }, [put('material', stored), put('event', e)]); }
const materialPatch = z.object({ operationId: op, generation: gen, baseVersion: gen, attitude: z.enum(['reference', 'different', 'later']).optional(), notes: z.string().trim().max(2000).optional(), attached: z.boolean().optional() }).strict();
export async function patchMaterial(c: Context, id: string, data: unknown) { const p = read(materialPatch, data), m = await fresh(c), binding = { route: 'patch-material', id, ...p }; const old = await operation<{
    material: Material;
}>(c, m, p, binding); if (old)
    return old; const mat = await required<Material>(c.db, m, 'material', id); await self(c, m, mat.selfId); if (mat.version !== p.baseVersion)
    fail(409, 'material_version', '材料态度已经有较新修改，请先刷新。'); const { operationId, generation: _, baseVersion, ...changes } = p; if (!Object.keys(changes).length)
    fail(400, 'empty_change', '请先改变一项内容。'); const next = { ...mat, ...changes, version: mat.version + 1 }; const e = event(mat.selfId, 'material', p.attached === false ? '你解除了一份材料的关联，旧原文仍留在记录。' : '你修改了对这份材料的态度。', { sourceIds: [id] }); return mutate(c.db, m, operationId, binding, { material: next }, [put('material', next), put('event', e)]); }
const memoryKind = z.enum(['fact', 'preference', 'consideration', 'simulation', 'hypothesis']);
const memorySubject = z.enum(['self', 'scenario', 'unknown']);
function memoryMeaning(subject: Memory['subject'], kind: Memory['kind']) { if (subject === 'scenario' ? kind !== 'simulation' : subject === 'unknown' ? kind !== 'hypothesis' : kind === 'simulation')
    fail(400, 'memory_meaning', '构想只保存为情境，未确定主体只保存为假设；请检查本条分类。'); }
const memorySchema = z.object({ operationId: op, generation: gen, selfId: ident, sourceEventId: ident, text: plain(2000), subject: memorySubject, kind: memoryKind, guidance:memoryGuidanceSchema.optional() }).strict();
export async function createMemory(c: Context, data: unknown) { const p = read(memorySchema, data), m = await fresh(c), binding = { route: 'memory', ...p }; const old = await operation<{
    memory: Memory;
}>(c, m, p, binding); if (old)
    return old; await self(c, m, p.selfId); memoryMeaning(p.subject, p.kind); const source = await required<WorldEvent>(c.db, m, 'event', p.sourceEventId); if (source.selfId !== p.selfId)
    fail(403, 'source_scope', '来源不属于这个自己。'); if ((p.subject === 'self'||p.guidance) && source.type !== 'user')
    fail(409, 'clarification_required', '这段话来自构想或角色，请先在本人的新表达中明确说明，不会只换标签保存为事实。'); const currentWorkspace=(await list<SelfWorkspace>(c.db,m,'workspace',p.selfId,1))[0];if(!eventInProfileContext(source,currentWorkspace))fail(409,'memory_profile_scope','这句原话属于旧资料授权范围。请用当前的新表达留下理解，旧原话仍保留。'); const prior = await list<Memory>(c.db, m, 'memory', p.selfId); if (prior.some(x => !x.active && x.sourceEventId === source.id))
    fail(409, 'source_withdrawn', '这个来源已撤回，请用新的明确表达，而不是恢复旧来源。'); if (prior.length >= 100)
    fail(409, 'memory_limit', '这条生活已留下100项理解，请先整理。'); const memory: Memory = { id: uuid(), selfId: p.selfId, text: p.text, subject: p.subject, kind: p.kind, sourceEventId: source.id, active: true, version: 1, createdAt: stamp(),...(p.guidance?{guidance:p.guidance,guidanceHistory:[]}: {}) };validateGuidanceMemory(memory); const record = { ...memory, sourceHash: await sha(source.text), textOrigin: 'owner_explicit' }; const e = event(p.selfId, 'memory', '你明确留下了一条理解。', { sourceIds: [memory.id, source.id],profileContextVersion:profileContextVersion(currentWorkspace) }); return mutate(c.db, m, p.operationId, binding, { memory }, [put('memory', record), put('event', e)]); }
const memoryPatch = z.object({ operationId: op, generation: gen, baseVersion: gen, text: plain(2000).optional(), active: z.boolean().optional(), subject: memorySubject.optional(), kind: memoryKind.optional(),guidance:memoryGuidanceSchema.nullable().optional() }).strict();
export async function patchMemory(c: Context, id: string, data: unknown) { const p = read(memoryPatch, data), m = await fresh(c), binding = { route: 'patch-memory', id, ...p }; const old = await operation<{
    memory: Memory;
}>(c, m, p, binding); if (old)
    return old; const mem = await required<Memory>(c.db, m, 'memory', id); await self(c, m, mem.selfId); if (mem.version !== p.baseVersion)
    fail(409, 'memory_version', '这条理解已经有较新修改，请先查看。'); const { operationId, generation: _, baseVersion, ...changes } = p; if (!Object.keys(changes).length)
    fail(400, 'empty_change', '请先改变一项内容。'); const next:Memory = { ...mem, ...changes,guidance:changes.guidance===null?undefined:changes.guidance??mem.guidance, version: mem.version + 1 }; if(mem.guidance||p.guidance||mem.guidanceHistory){if((mem.guidanceHistory?.length??0)>=32)fail(409,'guidance_history_limit','这条理解已保留32次修改，历史没有被截断。');next.guidanceHistory=[...(mem.guidanceHistory??[]),{version:mem.version,text:mem.text,subject:mem.subject,kind:mem.kind,active:mem.active,...(mem.guidance?{guidance:mem.guidance}:{}),changedAt:stamp()}];}validateGuidanceMemory(next); memoryMeaning(next.subject, next.kind); const source = await required<WorldEvent>(c.db, m, 'event', mem.sourceEventId); if ((next.subject === 'self'||next.guidance) && source.type !== 'user')
    fail(409, 'clarification_required', '不能只换主体标签把角色原话变成本人事实。'); const currentWorkspace=(await list<SelfWorkspace>(c.db,m,'workspace',mem.selfId,1))[0];if(next.active&&!eventInProfileContext(source,currentWorkspace))fail(409,'memory_profile_scope','这条理解的来源属于旧资料授权范围，不能直接恢复或继续保存。请用当前的新表达确认；原记录仍保留。'); const e = event(mem.selfId, 'memory', next.active ? '你修改了这条理解。' : '你撤回了这条理解；原记录继续留存。', { sourceIds: [id, mem.sourceEventId],profileContextVersion:profileContextVersion(currentWorkspace) }); return mutate(c.db, m, operationId, binding, { memory: next }, [put('memory', next), put('event', e)]); }
const draftSchema = z.object({ operationId: op, generation: gen, selfId: ident, topicId:ident.optional(),topicEpoch:gen.optional(), text: z.string().max(4000), preparation:draftPreparationSchema.optional(), baseVersion: z.number().int().nonnegative() }).strict();
async function readDraftMeta(c:Context):Promise<Meta>{
 const row=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();
 if(!row)fail(404,'not_found','这个分身不存在，或不属于当前账户。');
 return{...row,...(c.db.requestLifecycle?{requestLifecycle:c.db.requestLifecycle}:{})};
}
export async function saveDraft(c: Context, data: unknown) {
 const p=read(draftSchema,data),m=await fresh(c),binding={route:'draft',...p};const actor=p.selfId==='__new__'?undefined:await self(c,m,p.selfId);if(p.selfId==='__new__'&&p.preparation)fail(400,'draft_preparation_scope','未建立分身的旧正文草稿不能保存方法或材料选择。');if(p.preparation&&p.preparation.lifecycleVersion!==(actor?.lifecycleVersion??0))fail(409,'self_lifecycle_changed','分身已经删除或恢复过，旧草稿没有自动写回。');await validateTopicSelection(c,m,p.selfId,p);
 const old=await operation<{draft:Draft}>(c,m,p,binding);if(old)return old;
 const key=topicDraftId(p.selfId,p.topicId),prev=await object<Draft>(c.db,m,'draft',key);
 if(prev&&(prev.selfId!==p.selfId||prev.topicId!==p.topicId))fail(409,'draft_scope','保存输入的归属无法核对；原话保留。');
 if((prev?.version??0)!==p.baseVersion)fail(409,'draft_conflict','另一处已有较新输入或选择；本页准备中的消息保留，请选择要继续的版本。');
 if(prev?.preparation&&p.preparation===undefined)fail(409,'draft_client_upgrade','此草稿同时保存了正文、方法和材料；请刷新到新版后核对，旧页面不能覆盖选择。');
 if(p.preparation)await validateDraftPreparation(c,m,p.selfId,p.preparation);
 const d:Draft={selfId:p.selfId,...(p.topicId?{topicId:p.topicId,topicEpoch:p.topicEpoch}:{}),text:p.text,...(p.preparation?{preparation:p.preparation}:{}),version:p.baseVersion+1,operationId:p.operationId,updatedAt:stamp()};
 const result={found:true,kind:'draft-preparation' as const,ownerKey:(await sha('island-owner:'+c.owner)).slice(0,32),generation:m.generation,selfId:p.selfId,...(p.topicId?{topicId:p.topicId}:{}),lifecycleVersion:actor?.lifecycleVersion??0,operationId:p.operationId,requestHash:await draftOperationHash(p),draft:d};
 return mutate(c.db,m,p.operationId,binding,result,[{kind:'draft',id:key,selfId:p.selfId,version:d.version,value:d}]);
}
export async function getDraftOperation(c:Context,operationId:string,url:URL){
 read(op,operationId);const values:Record<string,string>={};
 for(const[k,v]of url.searchParams){if(!['generation','selfId','topicId','requestHash'].includes(k)||k in values)fail(400,'draft_operation_input','草稿核对参数不完整。');values[k]=v;}
 const p=read(z.object({generation:z.string().regex(/^[1-9]\d*$/).transform(Number).refine(Number.isSafeInteger),selfId:ident,topicId:ident.optional(),requestHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),values),m=await readDraftMeta(c);generation(m,p.generation);
 const actor=p.selfId==='__new__'?undefined:await self(c,m,p.selfId);if(p.topicId!==undefined)await getTopic(c,m,p.selfId,p.topicId);
 const scope={ownerKey:(await sha('island-owner:'+c.owner)).slice(0,32),generation:m.generation,selfId:p.selfId,...(p.topicId?{topicId:p.topicId}:{}),operationId,requestHash:p.requestHash};
 const row=await c.db.prepare('SELECT data FROM island_operations WHERE owner=? AND generation=? AND id=?').bind(m.owner,m.generation,operationId).first<{data:string}>();
 if(!row)return{found:false,...scope};const saved=parse<any>(row.data);
 if(saved?._purgedSelf)fail(410,'operation_purged','这份草稿所属分身已彻底删除，不能核对旧内容。');
 if(saved.kind!=='draft-preparation'||saved.ownerKey!==scope.ownerKey||saved.generation!==m.generation||saved.selfId!==p.selfId||saved.topicId!==p.topicId||saved.operationId!==operationId||saved.requestHash!==p.requestHash||saved.draft?.selfId!==p.selfId||saved.draft?.topicId!==p.topicId||saved.draft?.operationId!==operationId)fail(404,'draft_operation_scope','这次操作不属于当前草稿范围。');
 if(saved.lifecycleVersion!==(actor?.lifecycleVersion??0))fail(409,'self_lifecycle_changed','分身已经删除或恢复过；旧草稿操作没有自动采用。');
 const parsed=read(draftRestore,saved.draft);const current=await readDraftMeta(c);if(current.generation!==m.generation||current.revision!==m.revision)fail(409,'draft_operation_changed','核对期间草稿或资料已有变化，请再次只读核对。');
 return{found:true,...scope,lifecycleVersion:saved.lifecycleVersion,draft:parsed};
}
export async function history(c:Context,id:string,cursor:string|null,topicId?:string){
 const m=await fresh(c);await self(c,m,id);if(topicId!==undefined)await getTopic(c,m,id,topicId);
 let time='9999',last='~';const binding=topicId?await sha({owner:m.owner,generation:m.generation,selfId:id,topicId}):undefined;
 if(cursor)try{const p=JSON.parse(atob(cursor));if(topicId){if(!p||p.v!==1||p.binding!==binding||typeof p.time!=='string'||typeof p.id!=='string'||p.time.length>40||p.id.length>100||Object.keys(p).sort().join(',')!=='binding,id,time,v')throw Error();time=p.time;last=p.id;}else{if(!Array.isArray(p)||p.length!==2||p.some(x=>typeof x!=='string'))throw Error();[time,last]=p;}}catch{fail(400,'cursor_invalid','旧记录位置无效，请从当前话题重新打开。');}
 const rows=(await c.db.prepare(`SELECT data,created_at,id FROM island_objects WHERE owner=? AND generation=? AND kind='event' AND self_id=? AND ${topicId?"json_extract(data,'$.topicId')=?":"json_extract(data,'$.topicId') IS NULL"} AND (created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT 41`).bind(m.owner,m.generation,id,...(topicId?[topicId]:[]),time,time,last).all<{data:string;created_at:string;id:string}>()).results;
 const page=rows.slice(0,40),tail=page[page.length-1];return{...(topicId?{topicId}:{}),events:page.map(row=>parse<WorldEvent>(row.data)).reverse(),nextCursor:rows.length>40&&tail?btoa(JSON.stringify(topicId?{v:1,binding,time:tail.created_at,id:tail.id}:[tail.created_at,tail.id])):null};
}
export async function startSearch(c: Context, data: unknown) { const p = read(z.object({ operationId: op, generation: gen, query: plain(500) }).strict(), data), m = await fresh(c), binding = { route: 'search', ...p }; const old = await operation<{
    run: Run;
}>(c, m, p, binding); if (old)
    return { run: publicRun(await required<StoredRun>(c.db, m, 'run', old.run.id)) }; if (!c.env.OPENAI_API_KEY && !c.caller)
    fail(503, 'model_not_configured', '公开查找还没有安全接入，公开词保留。'); const run: StoredRun = { id: uuid(), selfId: '__public__', kind: 'search', status: 'planning', input: p.query, version: 1, index: 0, beats: [], sceneNote: '', createdAt: stamp(), updatedAt: stamp(), generation: m.generation, operationId: p.operationId, attempt: 1, _versions: {}, _materials: {}, _memories: {}, _requestHash: await sha({ publicQuery: p.query }), _selectedMaterialIds: [], _dispatchId: uuid(), _startedAt: stamp() }; const reserved = await mutate(c.db, m, p.operationId, binding, { run: publicRun(run) }, [put('run', run)], { reserve: true }); const saved = await required<StoredRun>(c.db, await fresh(c), 'run', reserved.run.id); if (saved._dispatchId !== run._dispatchId || saved.id !== run.id)
    return { run: publicRun(saved) }; return completePlanning(c, run); }
export async function exportWorld(c: Context) { const m = await fresh(c); const rows = await c.db.prepare('SELECT kind,data FROM island_objects WHERE owner=? AND generation=? ORDER BY kind,created_at,id').bind(m.owner, m.generation).all<{
    kind: string;
    data: string;
}>(); const kinds: Record<string, string> = { self: 'selves', material: 'materials', memory: 'memories', event: 'events', run: 'runs', draft: 'drafts', profile:'profiles', workspace:'workspaces',creator:'creators',capability_package:'capabilityPackages',capability_grant:'capabilityGrants',capability_binding:'capabilityBindings',capability_review:'capabilityReviews',manuscript:'manuscripts',manuscript_suggestion:'manuscriptSuggestions',temporary_artifact:'temporaryArtifacts',topic:'topics',temporary_task:'temporaryTasks',time_plan:'timePlans',guidance_change:'guidanceChanges',experience_feedback:'experienceFeedback',experience:'experiences',experience_application:'experienceApplications',decision:'decisions',coaching:'coachings',teach_method:'teachMethods',teach_version:'teachVersions' }; const data: Record<string, unknown[]> = { selves: [], materials: [], memories: [], events: [], runs: [], drafts: [], profiles:[], workspaces:[],creators:[],capabilityPackages:[],capabilityGrants:[],capabilityBindings:[],capabilityReviews:[],manuscripts:[],manuscriptSuggestions:[],temporaryArtifacts:[],topics:[],temporaryTasks:[],timePlans:[],guidanceChanges:[],experienceFeedback:[],experiences:[],experienceApplications:[],decisions:[],coachings:[],teachMethods:[],teachVersions:[] }; for (const row of rows.results)
    if (kinds[row.kind])
        data[kinds[row.kind]].push(parse(row.data)); for(const k of ['experienceFeedback','experiences','experienceApplications'])if(!data[k].length)delete data[k]; const products=['decisions','coachings','teachMethods','teachVersions'].some(k=>data[k].length);for(const k of ['decisions','coachings','teachMethods','teachVersions'])if(!data[k].length)delete data[k]; const backup = { format: 'island-world', version: products?24:23,productContracts:{fieldAttribution:1,taskMethods:1}, exportedAt: stamp(), generation: m.generation, data,aiUsageEvidence:await exportAIUsageEvidence(c.db,c.owner),materialDeletions:await exportMaterialDeletions(c),marketEvidence:await exportMarketEvidence(c),restoredMarketEvidence:await object(c.db,m,'market_evidence','market-evidence') }; if(Object.entries({selves:32,materials:2560,memories:3200,events:12000,runs:4000,drafts:161,profiles:12,workspaces:32,creators:1,capabilityPackages:24,capabilityGrants:80,capabilityBindings:256,capabilityReviews:256,manuscripts:128,manuscriptSuggestions:512,temporaryArtifacts:256,topics:128,temporaryTasks:64,timePlans:1,decisions:80,coachings:300,teachMethods:40,teachVersions:800}).some(([key,max])=>(data[key]?.length??0)>max))fail(413,'backup_limit','完整记录超过本版可恢复范围，没有截断导出。'); if (new TextEncoder().encode(JSON.stringify(backup)).byteLength > 8 * 1024 * 1024)
    fail(413, 'backup_limit', '完整备份超过8MiB，本版不截断导出。'); return backup; }
const topicIdentifier=z.string().uuid();
const sourceReferenceIdentifier=z.string().min(1).max(145).regex(/^[\w-]+$/);
const topicRestore=z.object({id:topicIdentifier,selfId:ident,title:plain(80),status:z.enum(['active','archived']),version:gen,epoch:gen,createdAt:z.string().datetime(),updatedAt:z.string().datetime()}).strict();
const eventSchema = z.object({ topicId:topicIdentifier.optional(), id: ident, selfId: ident, runId: ident.nullish(), type: z.enum(['user', 'speech', 'action', 'change', 'material', 'memory', 'system']), text: z.string().max(16000), createdAt: z.string().datetime(), actorId: ident.optional(), action: z.enum(['walk', 'sit', 'read', 'write', 'look', 'rest']).optional(), target: z.enum(['door', 'desk', 'books', 'window', 'seat', 'tree']).optional(), sourceIds: z.array(sourceReferenceIdentifier).max(240).optional(), fictional: z.boolean(), version: gen.optional(), workspaceVersion:gen.optional(),profileContextVersion:gen.optional(),experienceRefs:z.array(experienceRefSchema).min(1).max(3).optional() }).strict();
const selfSchema = z.object({ trashedAt:z.string().datetime().optional(),lifecycleVersion:gen.optional(), id: ident.refine(value=>!value.startsWith('__')), name: plain(50), idea: plain(3000), boundaries: z.array(plain(300)).max(12),boundaryContractVersion:z.literal(1).optional(),legacyBoundaries:z.array(plain(300)).max(12).optional(), place, color, outfit: z.string().max(40), position: z.enum(['door', 'desk', 'books', 'window', 'seat', 'tree']), activity: z.enum(['walk', 'sit', 'read', 'write', 'look', 'rest']), sceneNote: z.string().max(1600), lastLine: z.string().max(3600), version: gen, paused: z.boolean(), parentId: ident.nullish(), createdAt: z.string().datetime(), updatedAt: z.string().datetime(), previous: z.object({ idea: plain(3000), boundaries: z.array(plain(300)).max(12),boundaryContractVersion:z.literal(1).optional(),legacyBoundaries:z.array(plain(300)).max(12).optional(), place, name: plain(50), color, outfit: z.string().max(40), decoration: z.string().max(50).optional() }).nullable().optional(), decoration: z.string().max(50).optional() }).strict();
const materialRestore = z.object({ provenance:materialProvenanceSchema.optional(), deletion:z.object({version:z.literal(1),contentHash:z.string().regex(/^[a-f0-9]{64}$/),deletedAt:z.string().datetime()}).strict().optional(), id: ident, selfId: ident, title: plain(200), text: plain(16000), url: z.string().url().max(2000).optional(), origin: z.enum(['original_excerpt', 'owner_note', 'model_search_summary', 'experience']), catalogId: ident.optional(), attitude: z.enum(['reference', 'different', 'later']), notes: z.string().max(2000), attached: z.boolean(), version: gen, createdAt: z.string().datetime(), searchOrigin: z.object({ runId: ident, contentHash: z.string().regex(/^[a-f0-9]{64}$/), citations: z.array(z.object({ url: z.string().url().refine(u => /^https?:\/\//.test(u)), title: z.string().max(1000) })).max(12) }).optional() }).strict();
const memoryRestore = z.object({ id: ident, selfId: ident, text: plain(2000), subject: memorySubject, kind: memoryKind, sourceEventId: ident, active: z.boolean(), version: gen, createdAt: z.string().datetime(), sourceHash: z.string().regex(/^[a-f0-9]{64}$/), textOrigin: z.literal('owner_explicit'),guidance:memoryGuidanceSchema.optional(),guidanceHistory:z.array(memorySnapshotSchema).max(32).optional() }).strict();
const beatRestore = z.object({ actorId: ident, action: z.enum(['walk', 'sit', 'read', 'write', 'look', 'rest']), target: z.enum(['door', 'desk', 'books', 'window', 'seat', 'tree']), line: z.string().min(1).max(9000).refine(value=>Boolean(value.trim())), reason: z.string().max(800), sourceIds: z.array(sourceReferenceIdentifier).max(4) }).strict();
const runRestore = z.object({ sourceSegments:z.array(z.object({id:z.string().regex(/^seg_[a-f0-9]{32}$/),sourceId:ident,segmentId:ident,page:z.number().int().min(1).max(40).optional(),start:z.number().int().nonnegative().max(120000),end:z.number().int().positive().max(120000),textHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict()).max(80).optional(),contextReceipt:contextReceiptSchema.optional(),replyEvidence:replyEvidenceSchema.optional(), _draftRef:draftReferenceSchema.optional(), topicId:topicIdentifier.optional(),topicEpoch:gen.optional(), responseMode:z.literal('long_v1').optional(), id: ident, selfId: ident, otherSelfId: ident.nullish(), kind: z.enum(['talk', 'explore', 'duet', 'search']), status: z.enum(['planning', 'ready', 'running', 'completed', 'cancelled', 'failed']), input: plain(4000), version: gen, index: z.number().int().min(0).max(3), beats: z.array(beatRestore).max(3), sceneNote: z.string().max(20000), error: z.object({ code: z.string().max(80), message: z.string().max(500) }).nullable().optional(), usage: z.object({ inputTokens: z.number().nonnegative(), outputTokens: z.number().nonnegative(), totalTokens: z.number().nonnegative() }).optional(), createdAt: z.string().datetime(), updatedAt: z.string().datetime(), generation: gen, operationId: op,profileContextVersion:gen.optional(), attempt: gen.optional(), citations: z.array(z.object({ url: z.string().url(), title: z.string().max(1000) })).max(12).optional(), _versions: z.record(z.number().int().positive()),_lifecycleVersions:z.record(z.number().int().nonnegative()).optional(), _materials: z.record(z.number().int().positive()), _memories: z.record(z.number().int().positive()), _requestHash: z.string().regex(/^[a-f0-9]{64}$/), _startedAt: z.string().datetime(), _lastAdvance: z.object({ operationId: op, index: z.number().int().nonnegative() }).optional(), _inputEventId: ident.optional(), _selectedMaterialIds: z.array(ident).max(4), _skillId: ident.optional(), capability:capabilityUseSchema.optional(), _dispatchId: ident.optional(), _researchRequested:z.boolean().optional(), _workspaceVersion:gen.optional(), _attemptUsage: z.array(z.object({ attempt: gen, usage: z.object({ inputTokens: z.number().nonnegative(), outputTokens: z.number().nonnegative(), totalTokens: z.number().nonnegative() }) })).max(8).optional() }).strict().refine(r=>(r.topicId===undefined)===(r.topicEpoch===undefined)).refine(r => r.responseMode === 'long_v1' ? r.kind === 'talk' && !r.otherSelfId && r.beats.length <= 1 : r.beats.every(b => b.line.length <= 3600));
const draftRestore = z.object({ preparation:draftPreparationSchema.optional(), topicId:topicIdentifier.optional(),topicEpoch:gen.optional(), selfId: ident, text: z.string().max(4000), version: gen, operationId: op.optional(), updatedAt: z.string().datetime() }).strict().refine(d=>(d.topicId===undefined)===(d.topicEpoch===undefined));
const manuscriptRevisionRestore = z.object({ id:ident, sourceEventId:ident, sourceHash:z.string().regex(/^[a-f0-9]{64}$/), parentRevisionId:ident.nullable(), restoredFromRevisionId:ident.optional(), content:z.string().min(1).max(12000).refine(s=>!!s.trim()).optional(),contentHash:z.string().regex(/^[a-f0-9]{64}$/).optional(),editor:z.enum(['owner','ai']).optional(),suggestionId:ident.optional(), designation:z.enum(['kept','final']), createdAt:z.string().datetime() }).strict().refine(r=>(r.content===undefined&&r.contentHash===undefined&&r.editor===undefined&&r.suggestionId===undefined)||(r.content!==undefined&&r.contentHash!==undefined&&(r.editor==='owner'&&r.suggestionId===undefined||r.editor==='ai'&&r.suggestionId!==undefined)));
const manuscriptRestore = z.object({ id:ident, selfId:ident, title:plain(120), currentRevisionId:ident, version:gen, revisions:z.array(manuscriptRevisionRestore).min(1).max(64), createdAt:z.string().datetime(), updatedAt:z.string().datetime() }).strict();
export async function importWorld(c: Context, data: unknown) {
    const p = read(z.object({ operationId: op, generation: gen, backup: z.object({ format: z.literal('island-world'), version: z.union([z.literal(1),z.literal(2),z.literal(3),z.literal(4),z.literal(5),z.literal(6),z.literal(7),z.literal(8),z.literal(9),z.literal(10),z.literal(11),z.literal(12),z.literal(13),z.literal(14),z.literal(15),z.literal(16),z.literal(17),z.literal(18),z.literal(19),z.literal(20),z.literal(21),z.literal(22),z.literal(23),z.literal(24)]),materialDeletions:materialDeletionRecordsSchema.optional(),aiUsageEvidence:z.unknown().optional(),productContracts:z.object({fieldAttribution:z.literal(1),taskMethods:z.literal(1)}).strict().optional(),marketEvidence:z.unknown().optional(),restoredMarketEvidence:z.unknown().optional(), exportedAt: z.string().datetime(), generation: gen, data: z.object({ selves: z.array(selfSchema).max(32), materials: z.array(materialRestore).max(2560), memories: z.array(memoryRestore).max(3200), events: z.array(eventSchema).max(12000), runs: z.array(runRestore).max(4000), drafts: z.array(draftRestore).max(161), profiles:z.array(profileRestoreSchema).max(12).default([]),workspaces:z.array(workspaceRestoreSchema).max(32).default([]),creators:z.array(creatorRestoreSchema).max(1).default([]),capabilityPackages:z.array(packageRestoreSchema).max(24).default([]),capabilityGrants:z.array(grantRestoreSchema).max(80).default([]),capabilityBindings:z.array(bindingRestoreSchema).max(256).default([]),capabilityReviews:z.array(reviewRestoreSchema).max(256).default([]),manuscripts:z.array(manuscriptRestore).max(128).optional(),manuscriptSuggestions:z.array(manuscriptSuggestionSchema).max(512).optional(),temporaryArtifacts:z.array(temporaryArtifactSchema).max(256).optional(),topics:z.array(topicRestore).max(128).optional(),temporaryTasks:temporaryTaskRestoreSchema.optional(),timePlans:z.array(timePlanSchema).max(1).optional(),guidanceChanges:z.array(goalChangeSchema).max(512).optional(),experienceFeedback:z.array(experienceFeedbackSchema).max(256).optional(),experiences:z.array(experienceSchema).max(128).optional(),experienceApplications:z.array(experienceApplicationSchema).max(512).optional(),decisions:z.array(decisionSchema).max(80).optional(),coachings:z.array(coachingSchema).max(300).optional(),teachMethods:z.array(methodSchema).max(40).optional(),teachVersions:z.array(methodVersionSchema).max(800).optional() }).strict() }).strict() }).strict(), data), m = await fresh(c);
    validateProductBackup(p.backup.version,p.backup.data as any);
    const binding = { route: 'import', ...p };
    const old = await replay<{
        generation: number;
    }>(c.db, m, p.operationId, binding);
    if (old)
        return old;
    generation(m, p.generation);
    if(p.backup.version>=22&&!p.backup.productContracts||p.backup.version<22&&(p.backup.productContracts||p.backup.data.capabilityPackages.some(x=>x.attribution||x.releases.some(r=>r.attribution))||(p.backup.data.temporaryTasks??[]).some((x:any)=>x.method||x.run?.method||x.pastRuns?.some((r:any)=>r.method))))fail(400,'backup_product_contract','字段来源或任务方法不能伪装为旧备份。');
    if(p.backup.version<23&&(p.backup.data.timePlans??[]).some((plan:any)=>plan.changeSets!==undefined||plan.revisions?.some((r:any)=>r.payload?.period!==undefined||r.payload?.fixedMinutes!==undefined||r.payload?.totalMinutes>1440||r.payload?.allocations?.some((a:any)=>a.spentMinutes!==undefined||a.status!==undefined||a.minutes>1440))))fail(400,'backup_contract','按周容量、已完成耗时或容量变更记录不能伪装为旧备份。');
    if(p.backup.version<23&&p.backup.data.guidanceChanges!==undefined)fail(400,'backup_contract','目标调整记录不能伪装为旧备份。');
    if(p.backup.version<21&&p.backup.aiUsageEvidence!==undefined||p.backup.version>=21&&!aiUsageEvidenceSchema.safeParse(p.backup.aiUsageEvidence).success)fail(400,'backup_ai_usage','账户用量只读摘要与备份版本不一致；不能从文件恢复余额或改写实际用量。');
    const d = p.backup.data, manuscripts=d.manuscripts??[],suggestions=d.manuscriptSuggestions??[],temporaryArtifacts=d.temporaryArtifacts??[],topics=d.topics??[],temporaryTasks=d.temporaryTasks??[],timePlans=d.timePlans??[];
    if(p.backup.version<20&&(d.timePlans!==undefined||d.memories.some(m=>m.guidance!==undefined||m.guidanceHistory!==undefined)||d.runs.some(r=>r.contextReceipt?.timeBudget!==undefined))||p.backup.version>=20&&d.timePlans===undefined)fail(400,'backup_contract','目标、临时条件与共同时间不能伪装旧备份。');
    validateTimePlanBackup(timePlans,d.selves);await validateGoalChangesBackup(d.guidanceChanges??[],d);if(p.backup.version<23&&(d.experienceFeedback!==undefined||d.experiences!==undefined||d.experienceApplications!==undefined||temporaryTasks.some(t=>t.messages.some(x=>x.experienceRefs!==undefined))||d.events.some(e=>e.experienceRefs!==undefined)))fail(400,'backup_contract','经验与跨任务适用记录不能伪装为旧备份。');await validateExperienceBackup(d,temporaryTasks,temporaryArtifacts,{selves:d.selves,topics,events:d.events,manuscripts});for(const run of d.runs)await validateTimeBudgetBackup(timePlans[0],run);
    if(p.backup.version<19&&(d.runs.some(r=>r.replyEvidence?.version===2)||temporaryTasks.some(t=>t.messages.some(m=>m.replyEvidence!==undefined))))fail(400,'backup_contract','新版原句依据不能伪装旧版备份。');
    if(p.backup.version<16&&d.temporaryArtifacts!==undefined||p.backup.version>=16&&d.temporaryArtifacts===undefined)fail(400,'backup_contract','任务成果与备份版本不一致，尚未恢复。');
    if(p.backup.version<16&&temporaryTasks.some(task=>task.messages.some(message=>message.artifactRef!==undefined)))fail(400,'backup_contract','任务成果引用不能伪装成旧版备份。');
    if(p.backup.version<23&&temporaryTasks.some(task=>task.messages.some(message=>message.priorArtifactRefs!==undefined)))fail(400,'backup_contract','早前成果引用不能伪装成旧版备份。');
    if(p.backup.version<17&&temporaryTasks.some(task=>task.pastRuns!==undefined))fail(400,'backup_contract','任务历史运行不能伪装成旧版备份。');
    if(p.backup.version<18&&temporaryArtifacts.some(a=>a.sourceKind!==undefined||a.longReport!==undefined||a.revisions.some(r=>r.attemptId!==undefined||r.editor==='outline'||r.editor==='section')))fail(400,'backup_contract','长报告不能伪装成旧版备份。');
    if(p.backup.version<15&&d.manuscriptSuggestions!==undefined||p.backup.version>=15&&d.manuscriptSuggestions===undefined)fail(400,'backup_contract','稿件建议与备份版本不一致，尚未恢复。');
    if(p.backup.version<15&&manuscripts.some(manuscript=>manuscript.revisions.some(revision=>revision.content!==undefined||revision.contentHash!==undefined||revision.editor!==undefined||revision.suggestionId!==undefined)))fail(400,'backup_contract','手工编辑版本不能伪装为旧版备份；尚未恢复。');
    if(p.backup.version<13&&d.temporaryTasks!==undefined||p.backup.version>=13&&d.temporaryTasks===undefined)fail(400,'backup_contract','临时任务与备份版本不一致，尚未恢复。');
    if(p.backup.version<14&&temporaryTasks.some(task=>task.materials!==undefined||task.messages.some(message=>message.materialIds!==undefined)))fail(400,'backup_contract','任务资料与备份版本不一致，尚未恢复。');
    if(p.backup.version<10&&(d.topics!==undefined||d.events.some(e=>e.topicId!==undefined)||d.runs.some(r=>r.topicId!==undefined||r.topicEpoch!==undefined)||d.drafts.some(x=>x.topicId!==undefined||x.topicEpoch!==undefined)||d.drafts.length>33)||p.backup.version>=10&&d.topics===undefined)fail(400,'backup_contract','话题记录与备份版本不一致，尚未恢复。');
    if(p.backup.version<12&&(p.backup.materialDeletions!==undefined||d.runs.some(run=>run.contextReceipt!==undefined||run.replyEvidence!==undefined||run.sourceSegments!==undefined))||p.backup.version>=12&&p.backup.materialDeletions===undefined)fail(400,'backup_contract','上下文、回复或清除记录与备份版本不一致，尚未恢复。');
    const materialDeletionImports=await validateMaterialDeletionImport(c,d,p.backup.materialDeletions);
    if(p.backup.version<12&&(d.materials.some(value=>value.provenance!==undefined||value.deletion!==undefined)||d.profiles.some(value=>value.documents.some(document=>document.provenance!==undefined))||d.workspaces.some(value=>value.profileSnapshot?.documents.some(document=>document.provenance!==undefined))))fail(400,'backup_contract','材料页段与清除记录不能伪装旧备份。');
    if(p.backup.version<11&&(d.drafts.some(value=>value.preparation!==undefined)||d.runs.some(value=>value._draftRef!==undefined)))fail(400,'backup_contract','草稿准备状态与备份版本不一致，尚未恢复。');
    if(p.backup.version<9&&d.manuscripts!==undefined||p.backup.version>=9&&d.manuscripts===undefined)fail(400,'backup_contract','保留稿记录与备份版本不一致，尚未恢复。');
    if(p.backup.version===1&&(d.profiles.length||d.workspaces.length))fail(400,'backup_contract','新版身份关系不能伪装旧格式。');
    if(d.selves.filter(s=>!s.trashedAt).length>8||d.selves.filter(s=>s.trashedAt).length>24)fail(400,'backup_self_limit','备份的当前分身或回收站数量超过限制。');if(d.selves.some(s=>s.trashedAt&&!s.lifecycleVersion))fail(400,'backup_lifecycle','回收站分身缺少生命周期版本。');if(p.backup.version<4&&(d.selves.length>8||d.workspaces.length>8||d.drafts.length>9||d.materials.length>640||d.memories.length>800||d.selves.some(s=>s.trashedAt!==undefined||s.lifecycleVersion!==undefined)||d.runs.some(r=>r._lifecycleVersions!==undefined)))fail(400,'backup_contract','生命周期字段不能伪装旧备份格式。');
    if(p.backup.version<5&&(d.creators.length||d.capabilityPackages.length||d.capabilityGrants.length||d.capabilityBindings.length||d.runs.some(r=>r.capability)))fail(400,'backup_contract','新版能力包记录不能伪装旧备份。');
    if(p.backup.version<8&&d.runs.some(r=>r.responseMode==='long_v1'))fail(400,'backup_contract','长文记录不能伪装成旧版备份，尚未恢复。');
    if(p.backup.version<7&&(p.backup.marketEvidence||d.capabilityPackages.some(p=>p.marketDelivery)||d.capabilityGrants.some(g=>g.mode==='market')||d.runs.some(r=>r.capability?.market)))fail(400,'backup_contract','销售交付不能伪装旧备份。');
    if(p.backup.version<6&&d.capabilityReviews.length)fail(400,'backup_contract','新版复查记录不能伪装旧备份。');
    await validateStudioBackup(d);await validateCapabilityBackup(d);
    if(p.backup.version<3&&(d.selves.some(x=>x.boundaryContractVersion!==undefined||x.legacyBoundaries!==undefined||x.previous?.boundaryContractVersion!==undefined||x.previous?.legacyBoundaries!==undefined)||d.workspaces.some(x=>x.profileContextVersion!==undefined)||d.events.some(x=>x.profileContextVersion!==undefined)||d.runs.some(x=>x.profileContextVersion!==undefined)))fail(400,'backup_contract','这份备份包含新版资料授权字段，版本标记不一致，尚未恢复。');
    const workspaceEpoch=new Map(d.workspaces.map(w=>[w.selfId,profileContextVersion(w)]));for(const e of d.events)if(e.profileContextVersion!==undefined&&e.profileContextVersion>(workspaceEpoch.get(e.selfId)??1))fail(400,'backup_profile_context','消息的资料授权版本超出当前范围。');for(const r of d.runs)if(r.profileContextVersion!==undefined&&r.profileContextVersion>(workspaceEpoch.get(r.selfId)??1))fail(400,'backup_profile_context','运行的资料授权版本超出当前范围。');

    const ids = new Set<string>();
    for (const arr of [d.selves, d.materials, d.memories, d.events, d.runs, d.profiles, d.workspaces,d.creators,d.capabilityPackages,d.capabilityGrants,d.capabilityBindings,d.capabilityReviews,manuscripts,suggestions,temporaryArtifacts,topics,temporaryTasks])
        for (const x of arr) {
            if (ids.has(x.id))
                fail(400, 'backup_duplicate', '备份有重复标识，未恢复任何内容。');
            ids.add(x.id);
        }
    const selves = new Set(d.selves.map(x => x.id));
    const topicMap=new Map(topics.map(topic=>[topic.id,topic])),topicCounts=new Map<string,number>();
    for(const topic of topics){const count=(topicCounts.get(topic.selfId)??0)+1;topicCounts.set(topic.selfId,count);if(!selves.has(topic.selfId)||count>16||topic.epoch>topic.version||Date.parse(topic.createdAt)>Date.parse(topic.updatedAt))fail(400,'backup_topic_scope','话题的分身、数量、版本或时间范围不完整，尚未恢复。');}
    const validateTopic=(value:{selfId:string;topicId?:string;topicEpoch?:number})=>{if(value.topicId===undefined){if(value.topicEpoch!==undefined)fail(400,'backup_topic_scope','旧对话含有未绑定的话题版本。');return;}const topic=topicMap.get(value.topicId);if(!topic||topic.selfId!==value.selfId||value.topicEpoch!==undefined&&value.topicEpoch>topic.epoch)fail(400,'backup_topic_scope','记录的话题归属或版本无法核对，尚未恢复。');};
    for(const e of d.events)validateTopic(e);for(const r of d.runs){validateTopic(r);if(r.topicId!==undefined&&(r.kind!=='talk'||r.otherSelfId))fail(400,'backup_topic_scope','话题仅用于当前单分身聊天，尚未恢复。');}
    for (const s of d.selves)
        if (s.parentId && !selves.has(s.parentId))
            fail(400, 'backup_parent', '备份的分身关系不完整。');
    for (const arr of [d.materials, d.memories, d.events])
        for (const x of arr)
            if (!selves.has(x.selfId))
                fail(400, 'backup_scope', '备份中有内容缺少对应的自己。');
    const events = new Map(d.events.map(x => [x.id, x]));
    for (const mem of d.memories) {
        memoryMeaning(mem.subject, mem.kind);validateGuidanceMemory(mem);for(const snapshot of mem.guidanceHistory??[]){memoryMeaning(snapshot.subject,snapshot.kind);validateGuidanceMemory({...mem,...snapshot,guidanceHistory:[]});}
        const source = events.get(mem.sourceEventId);
        if (!source || source.selfId !== mem.selfId || mem.subject === 'self' && source.type !== 'user' || mem.sourceHash && await sha(source.text) !== mem.sourceHash)
            fail(400, 'backup_source', '备份的理解来源不完整或已改变。');
    }
    for (const mat of d.materials) {
        if(mat.deletion)continue;
        if(mat.provenance)try{await validateMaterialProvenance(mat.text,mat.provenance);}catch{fail(400,'backup_material_provenance','备份PDF页段与确认文字无法核对。');}
        if (mat.catalogId) {
            const source = SOURCE_CATALOG.find(x => x.id === mat.catalogId);
            const exact = source && source.excerpt + '\n\n中文整理：' + source.summary + '\n\n限制：' + source.limits;
            if (!source || mat.text !== exact || mat.url !== source.url || mat.title !== source.title || mat.origin !== (source.kind === 'experience' ? 'experience' : 'original_excerpt'))
                fail(400, 'backup_material', '备份中的原件内容与冻结来源不一致。');
        }
    }
    const materialMap = new Map(d.materials.map(x => [x.id, x]));
    const memoryMap = new Map(d.memories.map(x => [x.id, x]));
    const runMap = new Map(d.runs.map(x => [x.id, x]));
    for (const mat of d.materials) {
        if(mat.deletion)continue;
        if (mat.url && !/^https?:\/\//.test(mat.url))
            fail(400, 'backup_material_url', '备份来源地址格式不支持。');
        if (mat.origin === 'model_search_summary') {
            const origin = mat.searchOrigin, r = origin && runMap.get(origin.runId);
            if (!origin || !r || r.kind !== 'search' || r.status !== 'completed' || mat.text !== r.sceneNote || origin.contentHash !== await sha(r.sceneNote) || JSON.stringify(origin.citations) !== JSON.stringify(r.citations || []))
                fail(400, 'backup_search_origin', '搜索摘要缺少完整查找来源。');
        }
        else if (mat.searchOrigin)
            fail(400, 'backup_search_origin', '非搜索资料含有不一致的查找来源。');
        if (['original_excerpt', 'experience'].includes(mat.origin) && !mat.catalogId)
            fail(400, 'backup_catalog_origin', '编目原件缺少来源标识。');
    }
    for (const run of d.runs) {
        const actors = new Set(run.kind === 'search' && run.selfId === '__public__' ? [] : [run.selfId, ...(run.kind === 'duet' && run.otherSelfId ? [run.otherSelfId] : [])]);
        if (run.generation !== p.backup.generation || run.kind !== 'duet' && run.otherSelfId || run.kind === 'duet' && (!run.otherSelfId || run.otherSelfId === run.selfId) || [...actors].some(id => !selves.has(id)) || run.beats.some(b => !actors.has(b.actorId)) || run.index > run.beats.length || run.kind === 'search' && run.beats.length || Object.keys(run._versions).sort().join(',') !== [...actors].sort().join(','))
            fail(400, 'backup_run_scope', '备份中的场景关系或动作范围不完整。');
        if(run._lifecycleVersions&&(Object.keys(run._lifecycleVersions).sort().join(',')!==[...actors].sort().join(',')||Object.entries(run._lifecycleVersions).some(([id,v])=>v>(d.selves.find(s=>s.id===id)?.lifecycleVersion??0))))fail(400,'backup_lifecycle','运行的生命周期范围不完整或超出当前分身。');
        const input = run._inputEventId ? events.get(run._inputEventId) : null;
        if (run.kind !== 'search' && (!input || input.selfId !== run.selfId || input.type !== 'user' || input.runId !== run.id || (input.topicId??'legacy')!==(run.topicId??'legacy')) || run.kind === 'search' && input)
            fail(400, 'backup_run_source', '备份中的场景原句关系不完整。');
        for (const [id, v] of Object.entries(run._versions)) {
            const target = d.selves.find(x => x.id === id);
            if (!target || v > target.version)
                fail(400, 'backup_run_version', '备份中的角色版本不成立。');
        }
        for (const id of run._selectedMaterialIds) { const selected = materialMap.get(id); if (!selected || !actors.has(selected.selfId) || !(id in run._materials)) fail(400, 'backup_run_selection', '备份的本轮材料选择不存在或越权。'); }
        for (const [id, v] of Object.entries(run._materials)) {
            const target = materialMap.get(id);
            if (!target || !actors.has(target.selfId) || v > target.version)
                fail(400, 'backup_run_material', '备份中的场景资料越过授权范围。');
        }
        for (const [id, v] of Object.entries(run._memories)) {
            const target = memoryMap.get(id);
            if (!target || !actors.has(target.selfId) || v > target.version || run.kind === 'duet')
                fail(400, 'backup_run_memory', '备份中的私密理解不属于这次场景。');
        }
        for (const beat of run.beats)
            for (const id of beat.sourceIds) {
                if(run.capability?.sourceIds.includes(id))continue;
                const src = events.get(id) || materialMap.get(id) || memoryMap.get(id);
                if (!src || !actors.has(src.selfId))
                    fail(400, 'backup_beat_source', '备份的动作来源不存在或越权。');
            }
    }
    for (const e of d.events) {
        if (e.actorId && e.actorId !== e.selfId)
            fail(400, 'backup_event_actor', '记录中的人物归属不一致。');
        const r = e.runId ? runMap.get(e.runId) : null;
        if(r&&(e.topicId??'legacy')!==(r.topicId??'legacy'))fail(400,'backup_topic_scope','消息与原运行的话题范围不一致，尚未恢复。');
        if(r&&r.kind!=='search'&&e.profileContextVersion!==undefined&&e.profileContextVersion!==(r.profileContextVersion??1))fail(400,'backup_profile_context','记录与原运行的资料授权版本不一致，尚未恢复。');
        if (e.runId && !r)
            fail(400, 'backup_event_run', '记录缺少场景来源。');
        for (const id of e.sourceIds || []) {
            if(r?.capability?.sourceIds.includes(id))continue;
            const src = events.get(id) || materialMap.get(id) || memoryMap.get(id);
            const same = src?.selfId === e.selfId;
            const duet = r?.kind === 'duet' && [r.selfId, r.otherSelfId].includes(e.selfId) && [r.selfId, r.otherSelfId].includes(src?.selfId);
            if (!src || !same && !duet)
                fail(400, 'backup_event_source', '记录来源不存在或不属于同一授权范围。');
        }
    }
    const manuscriptCounts=new Map<string,number>(),suggestionMap=new Map(suggestions.map(s=>[s.id,s]));
    for(const manuscript of manuscripts){
        if(!selves.has(manuscript.selfId))fail(400,'backup_manuscript_scope','保留稿缺少对应分身，尚未恢复。');
        const count=(manuscriptCounts.get(manuscript.selfId)??0)+1;manuscriptCounts.set(manuscript.selfId,count);
        if(count>32)fail(400,'backup_manuscript_limit','单个分身的保留稿超过32份，尚未恢复。');
        const revisions=manuscript.revisions,prior=new Map<string,typeof revisions[number]>();
        if(manuscript.currentRevisionId!==revisions[revisions.length-1].id||manuscript.version<revisions.length||manuscript.createdAt!==revisions[0].createdAt||Date.parse(manuscript.updatedAt)<Date.parse(revisions[revisions.length-1].createdAt))fail(400,'backup_manuscript_revision','保留稿的当前版本或时间关系不完整，尚未恢复。');
        for(let i=0;i<revisions.length;i++){
            const revision=revisions[i];
            if(ids.has(revision.id))fail(400,'backup_duplicate','备份中有重复稿件修订标识，尚未恢复。');ids.add(revision.id);
            if(revision.parentRevisionId!==(i?revisions[i-1].id:null)||i&&Date.parse(revision.createdAt)<Date.parse(revisions[i-1].createdAt))fail(400,'backup_manuscript_revision','保留稿修订关系不连续，尚未恢复。');
            if(revision.editor&&!revision.restoredFromRevisionId&&(!i||revision.sourceEventId!==revisions[i-1].sourceEventId||revision.sourceHash!==revisions[i-1].sourceHash))fail(400,'backup_manuscript_revision','手工编辑与上一版的来源关系不完整，尚未恢复。');
            const source=events.get(revision.sourceEventId),run=source?.runId?runMap.get(source.runId):undefined;
            if(!source||source.selfId!==manuscript.selfId||source.type!=='speech'||!run||run.selfId!==manuscript.selfId||run.kind!=='talk'||run.otherSelfId||run.status!=='completed'||run.index!==1||run.beats.length!==1||run.beats[0].actorId!==manuscript.selfId||run.beats[0].line!==source.text||source.actorId&&source.actorId!==manuscript.selfId||await sha(source.text)!==revision.sourceHash)fail(400,'backup_manuscript_source','保留稿的原回复来源缺失、已变更或不属于同一分身，尚未恢复。');
            if(revision.content!==undefined&&await sha(revision.content)!==revision.contentHash)fail(400,'backup_manuscript_content','稿件正文与指纹不一致，尚未恢复。');
            if(revision.restoredFromRevisionId){const restored=prior.get(revision.restoredFromRevisionId);if(!restored||restored.sourceEventId!==revision.sourceEventId||restored.sourceHash!==revision.sourceHash||restored.designation!==revision.designation||restored.content!==revision.content||restored.contentHash!==revision.contentHash||restored.editor!==revision.editor||restored.suggestionId!==revision.suggestionId)fail(400,'backup_manuscript_revision','恢复旧稿的原修订关系不完整，尚未恢复。');}
            if(revision.editor==='ai'&&!revision.restoredFromRevisionId){const suggestion=revision.suggestionId?suggestionMap.get(revision.suggestionId):undefined,parent=prior.get(revision.parentRevisionId??''),parentEvent=parent?events.get(parent.sourceEventId):undefined,parentText=parent?.content??parentEvent?.text;if(!suggestion||suggestion.status!=='completed'||suggestion.manuscriptId!==manuscript.id||suggestion.selfId!==manuscript.selfId||suggestion.revisionId!==parent?.id||!parentText||suggestion.end>parentText.length||await sha(parentText.slice(suggestion.start,suggestion.end))!==suggestion.selectionHash||revision.content!==parentText.slice(0,suggestion.start)+suggestion.result+parentText.slice(suggestion.end))fail(400,'backup_manuscript_suggestion','选段建议与编辑版本不一致，尚未恢复。');}
            prior.set(revision.id,revision);
        }
    }
    const suggestionCounts=new Map<string,number>();for(const suggestion of suggestions){const manuscript=manuscripts.find(x=>x.id===suggestion.manuscriptId),revision=manuscript?.revisions.find(x=>x.id===suggestion.revisionId),event=revision?events.get(revision.sourceEventId):undefined,text=revision?.content??event?.text,count=(suggestionCounts.get(suggestion.manuscriptId)??0)+1;suggestionCounts.set(suggestion.manuscriptId,count);if(!manuscript||manuscript.selfId!==suggestion.selfId||!revision||!text||count>64||suggestion.baseVersion<manuscript.revisions.findIndex(r=>r.id===revision.id)+1||suggestion.baseVersion>manuscript.version||suggestion.end>text.length||suggestion.end-suggestion.start>1800||suggestion.start>0&&/[\uD800-\uDBFF]/.test(text[suggestion.start-1])&&/[\uDC00-\uDFFF]/.test(text[suggestion.start])||suggestion.end<text.length&&/[\uD800-\uDBFF]/.test(text[suggestion.end-1])&&/[\uDC00-\uDFFF]/.test(text[suggestion.end])||await sha(text.slice(suggestion.start,suggestion.end))!==suggestion.selectionHash||Date.parse(suggestion.createdAt)<Date.parse(revision.createdAt)||Date.parse(suggestion.updatedAt)<Date.parse(suggestion.createdAt))fail(400,'backup_manuscript_suggestion','选段建议的归属、版本或文字指纹不完整，尚未恢复。');}
    if(d.runs.some(value=>value._draftRef&&(value.kind!=='talk'||value.otherSelfId)))fail(400,'backup_draft_preparation','草稿消费记录只能属于单分身聊天，尚未恢复。');
    await validateCompletionBackup(d);
    await validateDraftPreparationBackup(d);
    const draftKeys=new Set<string>();for(const draft of d.drafts){
        if(draft.selfId==='__new__'&&draft.topicId!==undefined||draft.selfId!=='__new__'&&!selves.has(draft.selfId))fail(400,'backup_draft_scope','备份中的输入范围不存在。');
        validateTopic(draft);const draftKey=draft.topicId??draft.selfId;if(draftKeys.has(draftKey))fail(400,'backup_draft_scope','同一话题有重复输入版本，尚未恢复。');draftKeys.add(draftKey);
    }
    const temporaryIds=new Set<string>();for(const value of temporaryTasks){for(const material of value.materials??[]){if(ids.has(material.id)||temporaryIds.has(material.id))fail(400,'backup_temporary_scope','临时任务资料标识重复，尚未恢复。');temporaryIds.add(material.id);if(await sha(material.text)!==material.hash)fail(400,'backup_temporary_scope','临时任务资料文字校验不一致，尚未恢复。');if(material.provenance)try{await validateMaterialProvenance(material.text,material.provenance);}catch{fail(400,'backup_temporary_scope','临时任务PDF页段无法核对，尚未恢复。');}}for(const message of value.messages){if(ids.has(message.id)||temporaryIds.has(message.id))fail(400,'backup_temporary_scope','临时任务消息标识重复，尚未恢复。');temporaryIds.add(message.id);}if(value.run&&(ids.has(value.run.id)||temporaryIds.has(value.run.id)))fail(400,'backup_temporary_scope','临时任务运行标识重复，尚未恢复。');if(value.run)temporaryIds.add(value.run.id);}
    for(const t of temporaryTasks){await validateTaskEvidence(t,undefined,temporaryArtifacts.filter(a=>a.taskId===t.id));await validateTaskMethodBackup(t,d.capabilityPackages);}
    const artifactCounts=new Map<string,number>(),artifactSources=new Set<string>(),taskMap=new Map(temporaryTasks.map(t=>[t.id,t]));for(const a of temporaryArtifacts){const sourceKey=a.taskId+':'+a.sourceMessageId;if(artifactSources.has(sourceKey))fail(400,'backup_temporary_artifact_scope','同一任务回复有重复成果，尚未恢复。');artifactSources.add(sourceKey);const t=taskMap.get(a.taskId),message=t?.messages.find(x=>x.id===a.sourceMessageId&&x.role===(a.sourceKind?'user':'assistant')),count=(artifactCounts.get(a.taskId)??0)+1;artifactCounts.set(a.taskId,count);if(!message||count>12||await sha(message.text)!==a.sourceHash||(a.sourceKind?a.revisions[0].content!==LONG_INITIAL||a.longReport?.initialInstruction!==message.text:a.revisions[0].content!==message.text||a.revisions[0].contentHash!==a.sourceHash))fail(400,'backup_temporary_artifact_scope','任务成果的原回复或归属无法核对。');await validateLongReportArtifact(a);for(const nested of [...(a.longReport?.attempts??[]),...(a.longReport?.sections??[])]){if(ids.has(nested.id)||temporaryIds.has(nested.id))fail(400,'backup_duplicate','长报告运行或章节标识重复。');temporaryIds.add(nested.id);}const revs=new Map<string,typeof a.revisions[number]>(),suggestionMap=new Map(a.suggestions.map(s=>[s.id,s]));for(const revision of a.revisions){if(ids.has(revision.id)||temporaryIds.has(revision.id))fail(400,'backup_duplicate','任务成果版本标识重复。');temporaryIds.add(revision.id);if(await sha(revision.content)!==revision.contentHash)fail(400,'backup_temporary_artifact_content','任务成果正文指纹不一致。');if(revision.editor==='ai'&&!revision.restoredFromRevisionId){const s=revision.suggestionId?suggestionMap.get(revision.suggestionId):undefined,parent=revs.get(revision.parentRevisionId??'');if(!s||s.status!=='completed'||!parent||s.baseRevisionId!==parent.id||s.end>parent.content.length||await sha(parent.content.slice(s.start,s.end))!==s.selectionHash||revision.content!==parent.content.slice(0,s.start)+s.result+parent.content.slice(s.end))fail(400,'backup_temporary_artifact_suggestion','任务成果选段关系无法核对。');}if(revision.editor==='feedback'&&!revision.restoredFromRevisionId){const fb=t?.navigator?.feedback.find(x=>x.id===revision.feedbackId);if(!fb||fb.status!=='applied'||fb.appliedRevisionId!==revision.id||fb.proposal?.artifactId!==a.id||!revs.has(fb.proposal?.baseRevisionId??''))fail(400,'backup_temporary_artifact_feedback','按反馈修订的成果版本与反馈记录无法核对。');}revs.set(revision.id,revision);}for(const s of a.suggestions){if(ids.has(s.id)||temporaryIds.has(s.id))fail(400,'backup_duplicate','任务成果建议标识重复。');temporaryIds.add(s.id);const r=revs.get(s.baseRevisionId);if(!r||s.end>r.content.length||s.start>0&&/[\uD800-\uDBFF]/.test(r.content[s.start-1])&&/[\uDC00-\uDFFF]/.test(r.content[s.start])||s.end<r.content.length&&/[\uD800-\uDBFF]/.test(r.content[s.end-1])&&/[\uDC00-\uDFFF]/.test(r.content[s.end])||await sha(r.content.slice(s.start,s.end))!==s.selectionHash||s.intentVersion>t!.intentVersion)fail(400,'backup_temporary_artifact_suggestion','任务成果建议的来源或选段无法核对。');}}
    const temporaryArtifactMap=new Map(temporaryArtifacts.map(value=>[value.id,value]));for(const t of temporaryTasks){const d=t.navigator?.deliverable;if(d&&temporaryArtifactMap.get(d.artifactId)?.taskId!==t.id)fail(400,'backup_temporary_artifact_scope','处境与路径的成果不属于这项任务。');}for(const t of temporaryTasks)for(const [index,message] of t.messages.entries()){const ref=message.artifactRef;if(!ref)continue;const a=temporaryArtifactMap.get(ref.artifactId),revision=a?.revisions.find(r=>r.id===ref.revisionId),source=t.messages.find(x=>x.id===ref.sourceMessageId&&x.role===(a?.sourceKind?'user':'assistant'));if(!a||a.taskId!==t.id||a.sourceMessageId!==ref.sourceMessageId||!revision||revision.contentHash!==ref.contentHash||!source||t.messages.indexOf(source)>=index||!message.text.includes(temporaryArtifactMarker(ref))||(source.materialIds??[]).some(id=>!(message.materialIds??[]).includes(id)))fail(400,'backup_temporary_artifact_scope','任务消息与成果版本的来源关系不完整。');for(const prior of message.priorArtifactRefs??[]){const pa=temporaryArtifactMap.get(prior.artifactId),pr=pa?.revisions.find(r=>r.id===prior.revisionId);if(!pa||pa.taskId!==t.id||!pr||pr.contentHash!==prior.contentHash||!t.messages.slice(0,index).some(x=>x.role==='user'&&x.artifactRef?.artifactId===prior.artifactId&&x.artifactRef.revisionId===prior.revisionId))fail(400,'backup_temporary_artifact_scope','早前成果版本与这次请求的来源关系不完整。');}}
    const nextGen = m.generation + 1;
    const puts: Put[] = [];
    for(const value of temporaryTasks){const interrupted=value.run?.status==='planning';let restored=interrupted?{...value,version:value.version+1,intentVersion:value.intentVersion+1,updatedAt:stamp(),run:{...value.run!,status:'failed' as const,finishedAt:stamp(),error:{code:'restored_interrupted',message:'从备份恢复的未结束任务已停止，不会自动请求模型。'}}}:value;if(restored.navigator?.runs.some(r=>r.status==='planning')){const stop={code:'restored_interrupted',message:'从备份恢复的未结束整理已停止，不会自动请求模型。'};restored={...restored,version:restored.version+1,updatedAt:stamp(),navigator:{...restored.navigator,runs:restored.navigator.runs.map(r=>r.status==='planning'?{...r,status:'failed' as const,finishedAt:stamp(),error:stop}:r),feedback:restored.navigator.feedback.map(x=>x.status==='planning'?{...x,status:'failed' as const,error:stop}:x)}};}puts.push(put('temporary_task',restored,''));}
    if(p.backup.marketEvidence||p.backup.restoredMarketEvidence)puts.push({kind:'market_evidence',id:'market-evidence',value:{id:'market-evidence',version:1,createdAt:stamp(),evidence:p.backup.marketEvidence,previous:p.backup.restoredMarketEvidence,policy:'readonly_no_rights_minted'}});
    for(const [kind,values] of [['creator',d.creators],['capability_package',d.capabilityPackages],['capability_grant',d.capabilityGrants],['capability_binding',d.capabilityBindings],['capability_review',d.capabilityReviews]] as const)for(const value of values)puts.push(put(kind,value));
    for(const manuscript of manuscripts)puts.push(put('manuscript',manuscript));
    for(const suggestion of suggestions){const next=suggestion.status==='planning'?{...suggestion,status:'failed' as const,version:suggestion.version+1,updatedAt:stamp(),error:{code:'restored_interrupted',message:'从备份恢复的未完成建议已停止，不会自动请求模型。'}}:suggestion;puts.push(put('manuscript_suggestion',next));}
    for(const a of temporaryArtifacts){const interrupted=a.suggestions.some(s=>s.status==='planning')||a.longReport?.attempts.some(x=>x.status==='planning'),next=interrupted?{...a,version:a.version+1,updatedAt:stamp(),...(a.longReport?{longReport:pauseLongReport(a.longReport,stamp())}:{}),suggestions:a.suggestions.map(s=>s.status==='planning'?{...s,status:'failed' as const,version:s.version+1,updatedAt:stamp(),error:{code:'restored_interrupted',message:'从备份恢复的未完成建议已停止，不会自动请求模型。'}}:s)}:a;puts.push(put('temporary_artifact',next,''));}
    for(const x of productRestorePuts(p.backup.data as any,stamp()))puts.push(x);
    for(const topic of topics)puts.push(put('topic',topic));
    for(const profile of d.profiles)puts.push(put('profile',profile));
    for(const workspace of d.workspaces)puts.push(put('workspace',workspace));
    for (const s of d.selves)
        puts.push(put('self', s));
    for (const mat of d.materials)
        puts.push(put('material', mat));
    for(const plan of timePlans)puts.push(put('time_plan',plan));for(const change of d.guidanceChanges??[])puts.push(put('guidance_change',change));for(const fb of d.experienceFeedback??[])puts.push(put('experience_feedback',fb,''));for(const e of d.experiences??[])puts.push(put('experience',e,''));for(const a of d.experienceApplications??[])puts.push(put('experience_application',a,''));
    for (const mem of d.memories)
        puts.push(put('memory', mem));
    for (const e of d.events)
        puts.push(put('event', e));
    for (const r of d.runs) {
        const interrupted = ['planning', 'ready', 'running'].includes(r.status);
        const next = { ...r, generation: nextGen, ...(interrupted ? { status: 'failed' as const, error: { code: 'restored_interrupted', message: '从备份恢复的未结束场景已停止，不会自动请求模型。' }, version: r.version + 1 } : {}) };
        puts.push(put('run', next));
    }
    for (const draft of d.drafts)
        puts.push({ kind: 'draft', id: draft.topicId??draft.selfId, selfId: draft.selfId, version: draft.version, value: draft });
    // Preserve the previous generation as the read-only recovery basis, never overwrite its rows.
    return mutate(c.db, m, p.operationId, binding, { generation: nextGen, restored: true }, puts, { newGeneration: nextGen,statements:gate=>materialDeletionImportStatements(c,{...m,generation:nextGen},p.operationId,materialDeletionImports,gate) });
}
export async function dispatch(c: Context, method: string, path: string, body: unknown, url: URL) {
    // Normalize the owner's saved binding for older modules too; keep the secret in this server request only.
    if(!c.env.OPENAI_API_KEY&&modelCredential(c.env))c={...c,env:{...c.env,OPENAI_API_KEY:modelCredential(c.env)??undefined}};
    if(method!=='GET'&&body&&typeof body==='object'){const b=body as Record<string,unknown>;c={...c,env:{...c.env,_aiUsage:{db:c.db,owner:c.owner,generation:Number(b.generation),operationId:typeof b.operationId==='string'?b.operationId:'',route:method+' '+path,next:0}}};}
    const aiUsage=await aiUsageDispatch(c,method,path,body,url);if(aiUsage.handled)return aiUsage.result;

    const life=path.match(/^\/selves\/([\w-]+)\/(trash|restore|deletion)$/);if(life&&method==='GET'&&life[2]==='deletion')return deletionPreview(c,life[1]);if(life&&method==='POST'&&(life[2]==='trash'||life[2]==='restore'))return changeLifecycle(c,life[1],life[2],body);const lifeOp=path.match(/^\/selves\/([\w-]+)\/operations\/([\w-]+)$/);if(method==='GET'&&lifeOp)return lifecycleOperation(c,lifeOp[1],lifeOp[2],url);const permanent=path.match(/^\/selves\/([\w-]+)$/);if(method==='DELETE'&&permanent)return changeLifecycle(c,permanent[1],'purge',body);
    c=await lifecycleRequestContext(c,method,path,body);
    const products=await productDispatch(c,method,path,body,url);if(products.handled)return products.result;
    const experiences=await experienceDispatch(c,method,path,body,url);if(experiences.handled)return experiences.result;const goals=await goalChangeDispatch(c,method,path,body,url);if(goals.handled)return goals.result;const guidance=await guidanceDispatch(c,method,path,body,url);if(guidance.handled)return guidance.result;
    const authorTests=await authorTestsDispatch(c,method,path,url);if(authorTests.handled)return authorTests.result;
    const startedTask=await startTaskDispatch(c,method,path,body,url);if(startedTask.handled)return startedTask.result;
    const navigator=await taskNavigatorDispatch(c,method,path,body);if(navigator.handled)return navigator.result;
    const temporaryTasks=await temporaryTasksDispatch(c,method,path,body,url);if(temporaryTasks.handled)return temporaryTasks.result;
    const longReports=await longReportDispatch(c,method,path,body);if(longReports.handled)return longReports.result;
    const temporaryArtifacts=await temporaryArtifactsDispatch(c,method,path,body,url);if(temporaryArtifacts.handled)return temporaryArtifacts.result;
    const materialDeletion=await materialDeletionDispatch(c,method,path,body,url);if(materialDeletion.handled)return materialDeletion.result;
    const recallRoute=path.match(/^\/selves\/([\w-]+)\/(recall|continuity)$/);if(method==='GET'&&recallRoute)return recallRoute[2]==='recall'?historyRecall(c,recallRoute[1],url):continuityOverview(c,recallRoute[1],url);
    const topicResult=await topicsDispatch(c,method,path,body,url);if(topicResult.handled)return topicResult.result;
    const manuscriptResult=await manuscriptDispatch(c,method,path,body,url);if(manuscriptResult.handled)return manuscriptResult.result;
    if(method==='GET'&&path==='/workspace-search')return workspaceSearch(c,url);
    const workspaceResultsMatch=path.match(/^\/selves\/([\w-]+)\/results$/);if(method==='GET'&&workspaceResultsMatch)return workspaceResults(c,workspaceResultsMatch[1],url);
    const workspaceRecordMatch=path.match(/^\/selves\/([\w-]+)\/records\/([\w-]+)$/);if(method==='GET'&&workspaceRecordMatch)return workspaceRecord(c,workspaceRecordMatch[1],workspaceRecordMatch[2],url);
    const workspaceMaterialMatch=path.match(/^\/selves\/([\w-]+)\/materials\/([\w-]+)$/);if(method==='GET'&&workspaceMaterialMatch)return workspaceMaterial(c,workspaceMaterialMatch[1],workspaceMaterialMatch[2],url);
    const marketResult=await marketDispatch(c,method,path,body,url);if(marketResult.handled)return marketResult.result;
    const creationResult=await creationDispatch(c,method,path,body,url);if(creationResult.handled)return creationResult.result;
    const capabilityResult=await capabilityDispatch(c,method,path,body,url);if(capabilityResult.handled)return capabilityResult.result;
    const draftReceipt=path.match(/^\/draft-operations\/([\w-]+)$/);if(method==='GET'&&draftReceipt)return getDraftOperation(c,draftReceipt[1],url);
    if (method === 'POST' && path === '/runs/preflight') return preflightRun(c, body);
    if (method === 'POST' && path === '/materials/batch') return createMaterialBatch(c, body);
    const receipt = path.match(/^\/operations\/([\w-]+)$/);
    if (method === 'GET' && receipt) return getMaterialBatchOperation(c, receipt[1], url);
    const sources = path.match(/^\/selves\/([\w-]+)\/sources$/);
    if (method === 'GET' && sources) return eventSources(c, sources[1], url);
    const creationReceipt=path.match(/^\/workspaces\/operations\/([\w-]+)$/);
    if(method==='GET'&&creationReceipt)return getWorkspaceCreateOperation(c,creationReceipt[1],url,selfSchema);
    const studio=await studioDispatch(c,method,path,body);if(studio.handled)return studio.result;
    if(method==='POST'&&path==='/research')return planResearch(c,body);
    const research=path.match(/^\/research\/([\w-]+)\/execute$/);if(method==='POST'&&research)return executeResearch(c,research[1],body);
 if (method === 'GET' && path === '/world'){
    const values=[...url.searchParams];if(values.length&&(values.length!==1||values[0][0]!=='topics'||values[0][1]!=='1'))fail(400,'topic_input','话题读取范围参数无效，请重新打开。');return world(c,url.searchParams.get('topics')==='1');} if (method === 'GET' && path === '/export')
    return exportWorld(c); if (method === 'POST' && path === '/import')
    return importWorld(c, body); if (method === 'POST' && path === '/selves')
    return createSelf(c, body); let match = path.match(/^\/selves\/([\w-]+)$/); if (method === 'PATCH' && match)
    return patchSelf(c, match[1], body); match = path.match(/^\/selves\/([\w-]+)\/history$/); if (method === 'GET' && match)
    return history(c, match[1], url.searchParams.get('cursor'),url.searchParams.get('topicId')??undefined); if (method === 'POST' && path === '/runs')
    return createRun(c, body); match = path.match(/^\/runs\/([\w-]+)(?:\/(advance|stop|retry))?$/); if (match) {
    if (method === 'GET' && !match[2])
        return getRun(c, match[1]);
    if (method === 'POST' && match[2] === 'advance')
        return advanceRun(c, match[1], body);
    if (method === 'POST' && match[2] === 'stop')
        return stopRun(c, match[1], body);
    if (method === 'POST' && match[2] === 'retry')
        return retryRun(c, match[1], body);
} if (method === 'POST' && path === '/search')
    return startSearch(c, body); if (method === 'POST' && path === '/materials')
    return createMaterial(c, body); match = path.match(/^\/materials\/([\w-]+)$/); if (method === 'PATCH' && match)
    return patchMaterial(c, match[1], body); if (method === 'POST' && path === '/memories')
    return createMemory(c, body); match = path.match(/^\/memories\/([\w-]+)$/); if (method === 'PATCH' && match)
    return patchMemory(c, match[1], body); if (method === 'POST' && path === '/drafts')
    return saveDraft(c, body); if (method === 'GET' && path === '/drafts') {
 const m=await readDraftMeta(c),id=url.searchParams.get('selfId'),topicId=url.searchParams.get('topicId')??undefined;
 if(id){
  await checkScope(c,m,id);if(topicId!==undefined)await getTopic(c,m,id,topicId);
  const draft=await object<Draft>(c.db,m,'draft',topicDraftId(id,topicId));
  if(draft&&(draft.selfId!==id||draft.topicId!==topicId))fail(409,'draft_scope','保存输入的归属无法核对。');
  if(draft?.preparation!==undefined&&!draftPreparationSchema.safeParse(draft.preparation).success)fail(409,'draft_preparation_invalid','这份草稿的选择记录无法完整核对；没有自动采用或覆盖。');
  const result={draft,...(draft?.preparation?{preparationInspection:await inspectDraftPreparation(c,m,id,draft.preparation)}:{})},after=await readDraftMeta(c);
  if(after.generation!==m.generation||after.revision!==m.revision)fail(409,'draft_restore_changed','读取期间正文、选择或权限已有变化；没有自动采用，请重新核对。');
  return result;
 }
 if(topicId!==undefined)fail(400,'topic_input','请选择话题所属分身。');return{drafts:await list<Draft>(c.db,m,'draft',undefined,161)};
} return fail(404, 'not_found', '这个入口不存在。'); }

export async function planResearch(c:Context,data:unknown){
 const p=read(z.object({operationId:op,generation:gen,selfId:ident,workspaceVersion:gen}).strict(),data),m=await fresh(c),binding={route:'plan-research',...p},old=await operation<{run:Run}>(c,m,p,binding);if(old)return {run:publicRun(await required<StoredRun>(c.db,m,'run',old.run.id))};
 const actor=await self(c,m,p.selfId),ws=(await list<SelfWorkspace>(c.db,m,'workspace',actor.id,1))[0];if(!ws||ws.version!==p.workspaceVersion)fail(409,'workspace_version','处境或公开主题刚有更新，尚未查找。');if(!ws.skills.includes('sources'))fail(403,'skill_not_enabled','请先为这个分身添加“找相关材料”。');const query=[publicTopicQuery(ws.publicTopics),ws.publicKeywordConsent?ws.publicKeywords:''].filter(Boolean).join('；');if(!query)fail(400,'public_topics','先选一个你愿意公开查找的主题。');
 if((await list<Material>(c.db,m,'material',actor.id,81)).length>=80)fail(409,'material_limit','这个分身的资料库已到80份，本次尚未发起公开查找。');
 const active=(await activeRuns(c,m)).find(r=>r.kind==='search'&&r.selfId===actor.id);if(active)return {run:publicRun(active)};
 const configured=Boolean(c.env.OPENAI_API_KEY||c.caller),r:StoredRun={id:uuid(),selfId:actor.id,kind:'search',status:configured?'planning':'failed',input:query,version:1,index:0,beats:[],sceneNote:'',createdAt:stamp(),updatedAt:stamp(),generation:m.generation,operationId:p.operationId,attempt:1,error:configured?null:{code:'model_not_configured',message:'AI尚未连接：公开主题已保留，本次没有联网或扣用量。'},_lifecycleVersions:{[actor.id]:actor.lifecycleVersion??0},_versions:{[actor.id]:actor.version},_materials:{},_memories:{},_requestHash:await sha({publicQuery:query}),_selectedMaterialIds:[],_dispatchId:uuid(),_researchRequested:false,_startedAt:stamp()};
 return mutate(c.db,m,p.operationId,binding,{run:publicRun(r)},[put('run',r)]);
}
export async function executeResearch(c:Context,id:string,data:unknown){
 const p=read(simpleOp,data),m=await fresh(c),binding={route:'execute-research',id,...p},old=await operation<{run:Run}>(c,m,p,binding);if(old)return {run:publicRun(await required<StoredRun>(c.db,m,'run',id))};
 const run=await required<StoredRun>(c.db,m,'run',id);if(run.kind!=='search'||run.selfId==='__public__')fail(400,'research_scope','这不是分身的资料收集。');if(run.status!=='planning'||run._researchRequested)return {run:publicRun(run)};if(!c.env.OPENAI_API_KEY&&!c.caller)fail(503,'model_not_configured','AI尚未连接，本次没有发起联网请求。');if(!await validBindings(c,m,run))fail(409,'context_changed','分身处境已改变，旧的收集没有执行。');
 if((await list<Material>(c.db,m,'material',run.selfId,81)).length>=80)fail(409,'material_limit','这个分身的资料库已到80份，本次尚未发起公开查找。');
 const claimed={...run,_researchRequested:true,_dispatchId:uuid(),_startedAt:stamp(),version:run.version+1};await mutate(c.db,m,p.operationId,binding,{run:publicRun(claimed)},[put('run',claimed)],{reserve:true});const live=await required<StoredRun>(c.db,await fresh(c),'run',id);if(live._dispatchId!==claimed._dispatchId)return {run:publicRun(live)};return completePlanning(c,claimed);
}
