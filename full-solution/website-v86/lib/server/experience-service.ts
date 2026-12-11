import {projectGrounding} from './grounding';
import {materialProvenanceSchema,validateMaterialProvenance} from '../material-provenance';
import {assertMaterialTextsNotDeleted} from './material-deletion';
import {marketSourceMetadata} from './market-access';
import type {CapabilityPackage} from '../capability-types';
import {capabilityBindingValid} from './capabilities';
import {resolveRevisionContext} from './workspace-index';
import { z } from 'zod';
import type { Material, Memory, Run, Self, WorldEvent } from '../world-types';
import type { SelfWorkspace } from '../studio-types';
import { eventInProfileContext } from '../studio-types';
import { SOURCE_CATALOG } from '../source-catalog';
import { type Database, type Meta, type Put, fail, generation, list, mutate, now, object, ownerMeta, parse, put, replay, required, sha, uuid } from './store';

interface Context { db: Database; owner: string }
const ident = z.string().min(1).max(100).regex(/^[\w-]+$/);
const operationId = ident.min(8);
const version = z.number().int().positive();
const plain = (limit: number) => z.string().trim().min(1).max(limit);
const publicUrl = z.string().url().max(2000).refine(value => /^https?:\/\//.test(value));
export const materialBatchItemSchema = z.object({ clientItemId: ident, provenance:materialProvenanceSchema.optional(), title: plain(200), text: plain(4000), url: publicUrl.optional() }).strict();
const batchSchema = z.object({ operationId, generation: version, selfId: ident, items: z.array(materialBatchItemSchema).min(1).max(3).refine(items => new Set(items.map(item => item.clientItemId)).size === items.length) }).strict();
const receiptSchema = z.object({ clientItemId: ident, materialId: ident, title: plain(200), characters: z.number().int().min(1).max(4000), contentHash: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const savedMaterialSchema = z.object({ provenance:materialProvenanceSchema.optional(), id: ident, selfId: ident, title: plain(200), text: plain(4000), url: publicUrl.optional(), origin: z.literal('owner_note'), attitude: z.literal('reference'), notes: z.literal(''), attached: z.literal(true), version: z.literal(1), createdAt: z.string().datetime() }).strict();
export const materialBatchResultSchema = z.object({ kind: z.literal('material-batch'), operationId, generation: version, selfId: ident, materials: z.array(savedMaterialSchema).min(1).max(3), receipts: z.array(receiptSchema).min(1).max(3) }).strict();
export type MaterialBatchItem = z.infer<typeof materialBatchItemSchema>;
export type MaterialBatchResult = z.infer<typeof materialBatchResultSchema>;
type BatchResult = MaterialBatchResult;

function read<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
    const result = schema.safeParse(data);
    if (!result.success) fail(400, 'invalid_input', '这次内容格式不完整，请检查后再试。');
    return result.data;
}

// Existing ownerMeta initializes an owner. Read-only lookup endpoints must never
// invoke it, including for a previously unseen authenticated owner.
async function readMeta(c: Context) {
    return c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();
}

export async function createMaterialBatch(c: Context, data: unknown) {
    const p = read(batchSchema, data), m = await ownerMeta(c.db, c.owner), binding = { route: 'material-batch', ...p };
    generation(m, p.generation);
    const repeated = await replay<BatchResult>(c.db, m, p.operationId, binding);
    if (repeated) return repeated;
    await required<Self>(c.db, m, 'self', p.selfId);
    const prepared = await prepareMaterialBatch(c, m, p.operationId, p.generation, p.selfId, p.items);
    return mutate(c.db, m, p.operationId, binding, prepared.result, prepared.writes);
}

// Prepare complete owner-confirmed text without committing. Workspace creation
// uses the same limits, material origin and content receipts in its one CAS.
// The caller authorizes the target Self (which may be created in that CAS).
export async function prepareMaterialBatch(c: Context, m: Meta, op: string, gen: number, selfId: string, items: MaterialBatchItem[]) {
    await assertMaterialTextsNotDeleted(c,items.map(item=>item.text));
    if ((await list<Material>(c.db, m, 'material', selfId, 81)).length + items.length > 80)
        fail(409, 'material_limit', '这批材料会超过80份上限，本批未保存，请先整理。');
    const materials: BatchResult['materials'] = [], receipts: BatchResult['receipts'] = [], writes: Put[] = [];
    for (const item of items) {
        if(item.provenance)try{await validateMaterialProvenance(item.text,item.provenance);}catch{fail(400,'material_provenance','PDF页段与确认文字无法核对，本批尚未保存。');}
        const material: BatchResult['materials'][number] = { id: uuid(), selfId, title: item.title, text: item.text, ...(item.provenance?{provenance:item.provenance}:{}), ...(item.url ? { url: item.url } : {}), origin: 'owner_note', attitude: 'reference', notes: '', attached: true, version: 1, createdAt: now() };
        const e: WorldEvent = { id: uuid(), selfId, type: 'material', text: '你把一份材料放进了这个分身的资料库。', createdAt: now(), fictional: true, sourceIds: [material.id] };
        materials.push(material);
        receipts.push({ clientItemId: item.clientItemId, materialId: material.id, title: material.title, characters: material.text.length, contentHash: await sha(material.text) });
        writes.push(put('material', material), put('event', e));
    }
    const result: BatchResult = { kind: 'material-batch', operationId: op, generation: gen, selfId, materials, receipts };
    return { result, writes };
}

export async function validateMaterialBatchContents(result: BatchResult, expectedItems?: MaterialBatchItem[]) {
    const items: MaterialBatchItem[] = [];
    if (result.materials.length !== result.receipts.length || new Set(result.receipts.map(receipt => receipt.clientItemId)).size !== result.receipts.length || new Set(result.materials.map(material => material.id)).size !== result.materials.length)
        fail(409, 'operation_receipt_invalid', '这次操作的保存回执不完整，请保留输入并核对资料库。');
    for (let i = 0; i < result.receipts.length; i++) {
        const receipt = result.receipts[i], material = result.materials[i];
        if (material.selfId !== result.selfId || receipt.materialId !== material.id || receipt.title !== material.title || receipt.characters !== material.text.length || receipt.contentHash !== await sha(material.text))
            fail(409, 'operation_receipt_invalid', '这次操作的保存回执不完整，请保留输入并核对资料库。');
        if(material.provenance)try{await validateMaterialProvenance(material.text,material.provenance);}catch{fail(409,'operation_receipt_invalid','保存回执的PDF页段无法核对。');}
        items.push(read(materialBatchItemSchema,{ clientItemId: receipt.clientItemId, title: material.title, text: material.text, ...(material.provenance?{provenance:material.provenance}:{}), ...(material.url ? { url: material.url } : {}) }));
    }
    if (expectedItems && await sha(items) !== await sha(expectedItems))
        fail(409, 'operation_receipt_invalid', '这次材料的保存回执与建立时确认的文字不一致。');
    return items;
}

export async function getMaterialBatchOperation(c: Context, id: string, url: URL) {
    const p = read(z.object({ operationId, generation: z.coerce.number().int().positive(), selfId: ident, kind: z.literal('material-batch') }).strict(), { operationId: id, generation: url.searchParams.get('generation'), selfId: url.searchParams.get('selfId'), kind: url.searchParams.get('kind') });
    const m = await readMeta(c);
    if (!m) return { found: false as const };
    generation(m, p.generation);
    await required<Self>(c.db, m, 'self', p.selfId);
    const row = await c.db.prepare('SELECT request_hash,data FROM island_operations WHERE owner=? AND generation=? AND id=?').bind(m.owner, m.generation, p.operationId).first<{ request_hash: string; data: string }>();
    if (!row) return { found: false as const };
    let stored: unknown;
    try { stored = parse<unknown>(row.data); } catch { return fail(409, 'operation_receipt_invalid', '这次操作的保存回执不完整，请保留输入并核对资料库。'); }
    if (!stored || typeof stored !== 'object' || !('kind' in stored) || stored.kind !== 'material-batch') return { found: false as const };
    const operationLife=z.record(z.number().int().positive()).safeParse((stored as any)._operationLifecycle??{});if(!operationLife.success||Object.keys(operationLife.data).some(key=>key!==p.selfId))fail(409,'operation_receipt_invalid','材料回执的生命周期范围不完整。');const {_operationLifecycle,...publicStored}=stored as Record<string,unknown>;const parsed = materialBatchResultSchema.safeParse(publicStored);
    if (!parsed.success) fail(409, 'operation_receipt_invalid', '这次操作的保存回执不完整，请保留输入并核对资料库。');
    const result = parsed.data;
    if (result.operationId !== p.operationId || result.generation !== p.generation || result.selfId !== p.selfId) return { found: false as const };
    const items = await validateMaterialBatchContents(result);
    const binding = { route: 'material-batch', operationId: p.operationId, generation: p.generation, selfId: p.selfId, items };
    if (row.request_hash !== await sha(Object.keys(operationLife.data).length?{binding,lifecycle:operationLife.data}:binding)) fail(409, 'operation_receipt_invalid', '这次操作的保存回执与原请求不一致，请保留输入并核对资料库。');
    return { found: true as const, ...result };
}

interface SourceRun extends Run {
    _materials: Record<string, number>;
    _memories: Record<string, number>;
    _selectedMaterialIds: string[];
    _inputEventId?: string;
    _workspaceVersion?: number;
}
export interface SourceDetail {
    provenance?: import('../material-provenance').MaterialProvenanceV1;
    id: string;
    type: 'material' | 'memory' | 'event' | 'unknown';
    title: string;
    text: string;
    url?: string;
    origin?: Material['origin'];
    readScope: string;
    historicalState: 'version_matches' | 'current_only' | 'missing';
    version?: number;
    boundVersion?: number;
    bodyProvided: boolean | null;
    availableForNextRun: boolean;
}

export async function eventSources(c: Context, selfId: string, url: URL) {
    const p = read(z.object({ selfId: ident, generation: z.coerce.number().int().positive(), eventId: ident }).strict(), { selfId, generation: url.searchParams.get('generation'), eventId: url.searchParams.get('eventId') });
    const m = await readMeta(c);
    if (!m) fail(404, 'not_found', '这项内容不存在，或不属于当前小岛。');
    generation(m, p.generation);
    await required<Self>(c.db, m, 'self', p.selfId);
    const e = await required<WorldEvent>(c.db, m, 'event', p.eventId);
    if (e.selfId !== p.selfId) fail(404, 'not_found', '这项内容不存在，或不属于当前分身。');
    const currentWorkspace = (await list<SelfWorkspace>(c.db, m, 'workspace', p.selfId, 1))[0];
    const run = e.runId ? await object<SourceRun>(c.db, m, 'run', e.runId) : null;
    if (run && (run.selfId !== p.selfId || run.generation !== m.generation || run.kind !== 'talk' || run.otherSelfId))
        fail(403, 'source_scope', '这里只核对当前分身的单独对话来源，不展开其他分身资料。');
    const unknown: string[] = [];
    if (!run) unknown.push('没有可匹配的单独对话Run，历史供给与模型声明引用未知。');
    else if(!run.contextReceipt)unknown.push('这条较早运行没有保存完整供给元数据；不能事后补称读过全部历史。');
    const materialVersions = run?._materials || {}, memoryVersions = run?._memories || {}, selected = new Set(run?._selectedMaterialIds || []);
    // New explicit revisions bind these extra user inputs directly into the
    // immutable input event. Older runs lack that marker: do not retroactively
    // claim they supplied the original conditions merely because a chain exists.
    const revisionInputs = new Map<string, string>();
    if (run?._inputEventId && (run.input.includes('请继续修改这份成果（原记录 ')||run.input.includes('请继续修改这份保留稿（稿件 '))) {
        const input = await object<WorldEvent>(c.db, m, 'event', run._inputEventId);
        try {
            const revision = input && run.kind === 'talk' && !run.otherSelfId ? await resolveRevisionContext(c, m, p.selfId, run.input, input) : undefined;
            if (revision && revision.ownerInputs.every(source => input!.sourceIds?.includes(source.eventId)))
                for (const source of revision.ownerInputs) revisionInputs.set(source.eventId, source.spans.map(span => span.text).join('\n〔引用的AI旧稿已省略〕\n'));
        } catch { unknown.push('改稿关联的原始表达目前无法重新核对，不推定当时的额外供给范围。'); }
    }
    const cache = new Map<string, SourceDetail>();
    async function resolve(id: string): Promise<SourceDetail> {
        const cached = cache.get(id);
        if (cached) return cached;
        if(run?.capability?.sourceIds.includes(id)){
            const pack=await object<CapabilityPackage>(c.db,m!,'capability_package',run.capability.packageId),release=pack?.releases.find(r=>r.id===run.capability!.releaseId&&r.hash===run.capability!.releaseHash),source=release?.content.sources.find(s=>'cap-'+release.id+'-'+s.id===id);
            if(pack?.marketDelivery){const meta=await marketSourceMetadata(c.db,pack.marketDelivery,id);const value:SourceDetail={id,type:'material',title:'创作者受限材料 · '+(meta?.title??'原版本材料'),text:'',readScope:'本轮已供给服务器持有的许可原文；此处只展示ID/标题/指纹，不提供下载，不能冒充未供给。原文指纹：'+(meta?.hash??'无法重新核对'),historicalState:meta?'version_matches':'missing',bodyProvided:true,availableForNextRun:await capabilityBindingValid(c,m!,run.capability)};cache.set(id,value);return value;}
            if(source){const value:SourceDetail={id,type:'material',title:'创作者材料 · '+source.title,text:source.text,...(source.url?{url:source.url}:{}),readScope:'本轮供给的不可变创作者文字，不是本人经历；仅此段，不代表读过整份文件或视频。',historicalState:'version_matches',bodyProvided:true,availableForNextRun:await capabilityBindingValid(c,m!,run.capability)};cache.set(id,value);return value;}
        }
        const material = await object<Material>(c.db, m!, 'material', id);
        if (material && material.selfId === p.selfId) {
            if(material.deletion){const value:SourceDetail={id,type:'material',title:'来源原件已清除',text:'',readScope:'该材料原件已永久清除，无法核对引用原文，也不会继续供给。历史对话和保留稿可能含此前摘录，仍只读保留；不表示所有外部副本已删除。',historicalState:'missing',version:material.version,...(materialVersions[id]?{boundVersion:materialVersions[id]}:{}),bodyProvided:selected.has(id),availableForNextRun:false};cache.set(id,value);return value;}
            const boundVersion = materialVersions[id], bodyProvided = boundVersion ? selected.has(id) : null;
            const sameVersion = boundVersion === material.version;
            const catalog = material.catalogId ? SOURCE_CATALOG.find(source => source.id === material.catalogId) : undefined;
            const scope = material.origin === 'model_search_summary' ? '已保存的公开搜索摘要，不是网页全文，也未经独立核实。' : material.origin === 'original_excerpt' || material.origin === 'experience' ? (catalog?.readScope || '已保存的原件短摘录与整理，不是完整原件。') : '本人确认后保存的文字，不包含原始二进制文件、OCR或网页全文。';
            const value: SourceDetail = { ...(sameVersion&&material.provenance?{provenance:material.provenance}:{}), id, type: 'material', title: material.title, text: material.text, origin: material.origin, ...(material.url ? { url: material.url } : {}), readScope: `${bodyProvided === true ? '本轮选定并供给正文。' : bodyProvided === false ? '本轮只供给材料元数据，未供给正文；下方是当前保存文字。' : '历史是否供给正文未知；下方是当前保存文字。'}${scope}${sameVersion ? '' : '历史版本内容未知，不把当前版本当作当时快照。'}`, historicalState: sameVersion ? 'version_matches' : 'current_only', version: material.version, ...(boundVersion ? { boundVersion } : {}), bodyProvided, availableForNextRun: material.attached };
            cache.set(id, value); return value;
        }
        const memory = await object<Memory>(c.db, m!, 'memory', id);
        if (memory && memory.selfId === p.selfId) {
            const boundVersion = memoryVersions[id], sameVersion = boundVersion === memory.version;
            const source = await object<WorldEvent>(c.db, m!, 'event', memory.sourceEventId);
            const sourcePresent = Boolean(source && source.selfId === p.selfId);
            const inCurrentProfile = sourcePresent && eventInProfileContext(source!, currentWorkspace);
            const historicalNote = !sourcePresent ? '来源原句无法在当前分身中核对，目前不供给后续交流。' : !inCurrentProfile ? '来源属于旧资料授权范围，原理解仍保留作历史，目前不供给后续交流。' : '';
            const value: SourceDetail = { id, type: 'memory', title: '本人确认的理解', text: memory.text, readScope: (sameVersion ? '与Run版本绑定一致的本人理解；不自动升级为已核实事实。' : '仅显示当前保存的理解；历史正文、主体与限定未知，不能作为当时引用快照。') + historicalNote, historicalState: sameVersion ? 'version_matches' : 'current_only', version: memory.version, ...(boundVersion ? { boundVersion } : {}), bodyProvided: boundVersion ? true : null, availableForNextRun: memory.active && Boolean(inCurrentProfile) };
            cache.set(id, value); return value;
        }
        const sourceEvent = await object<WorldEvent>(c.db, m!, 'event', id);
        if (sourceEvent && sourceEvent.selfId === p.selfId) {
            const isInput = run?._inputEventId === id;
            const revisionText = revisionInputs.get(id);
            const historicalNote = eventInProfileContext(sourceEvent, currentWorkspace) ? '' : '此记录属于旧资料授权范围，目前仅供回看，不继续供给。';
            const selectedOriginal=run?.contextReceipt?.selectedHistory.find(item=>item.id===id);const selectedProvided=Boolean(selectedOriginal&&selectedOriginal.hash===await sha(sourceEvent.text)&&selectedOriginal.chars===sourceEvent.text.length);
            const value: SourceDetail = { id, type: 'event', title: sourceEvent.type === 'user' ? revisionText !== undefined ? '改稿关联的原始用户表达' : selectedProvided ? '本轮明确选回的原话' : '本人原话' : sourceEvent.type === 'speech' ? '分身回复' : '保存记录', text: revisionText ?? sourceEvent.text, readScope: (revisionText !== undefined ? '本轮额外供给的原始表达片段；引用的AI旧稿已排除，原话不等于已核实事实或逐句引用。' : selectedProvided ? '本轮由本人明确选回并提供的已保存原话；原话不等于已核实事实。' : isInput ? '本轮本人输入原文；其中引用的AI旧稿仍是待修改文本。' : '已保存的同分身记录；仅依赖关系不能证明本轮实际读取或逐句引用。') + historicalNote, historicalState: 'version_matches', ...(sourceEvent.version ? { version: sourceEvent.version } : {}), bodyProvided: isInput || selectedProvided || revisionText !== undefined ? true : null, availableForNextRun: false };
            cache.set(id, value); return value;
        }
        const value: SourceDetail = { id, type: 'unknown', title: '来源不可重建', text: '', readScope: '没有当前分身范围内可读取的保存原文，不推测正文或扩展授权。', historicalState: 'missing', bodyProvided: null, availableForNextRun: false };
        cache.set(id, value); return value;
    }
    const providedIds = run ? [...(run.contextReceipt?.selectedHistory.map(item=>item.id)??[]),...Object.keys(materialVersions), ...Object.keys(memoryVersions),...(run.capability?.sourceIds??[]), ...(run._inputEventId ? [run._inputEventId] : []), ...revisionInputs.keys()] : [];
    let citationStatus: 'matched' | 'unknown' | 'not_applicable' = e.type === 'speech' ? 'unknown' : 'not_applicable';
    let declaredIds: string[] = [];
    if (e.type === 'speech' && run && run.beats.length === 1 && run.index >= 1) {
        const beat = run.beats[0];
        if (beat.actorId === p.selfId && (!e.actorId || e.actorId === p.selfId) && beat.line === e.text) {
            citationStatus = 'matched';
            declaredIds = beat.sourceIds;
        }
    }
    if (citationStatus === 'unknown' && run) unknown.push('这条回复无法唯一匹配已执行的Run beat，模型声明引用未知。');
    const all = async (ids: string[]) => Promise.all([...new Set(ids)].map(resolve));
    const provided=await all(providedIds),dependencies=await all(e.sourceIds||[]),modelDeclared=await all(declaredIds);
    const rows=[...new Map([...provided,...dependencies,...modelDeclared].map(row=>[row.id,row])).values()];
    const grounding=citationStatus==='matched'?await projectGrounding(run?.replyEvidence,[{id:null,kind:'input',text:run?.input??'',title:'本轮本人原话'},...rows.map(row=>({id:row.id,kind:'source' as const,text:row.text,title:row.title,readable:row.historicalState==='version_matches'&&!!row.text,note:row.readScope}))],run?.sourceSegments):{blocks:[]};
    return { ...(citationStatus==='matched'&&run?.replyEvidence?{replyEvidence:run.replyEvidence,sourceSegments:run.sourceSegments??[]}:{}),...(run?.contextReceipt?{contextReceipt:run.contextReceipt}:{}), generation: m.generation, selfId: p.selfId, eventId: e.id, provided,dependencies,modelDeclared,grounding, citationStatus, unknown };
}
