'use client';
import { useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import type { ProfileDocument, StudioWorld } from '../lib/studio-types';
import type { Self, Material } from '../lib/world-types';

const PROJECT = 'appgprj_6ae6151636a48191ab10f6bab3298873';
const DAY = 86400000;
const MAX_BUFFER=128000;
const ID = /^[\w-]{1,100}$/;
const HASH = /^[a-f0-9]{64}$/;
type Item = { clientItemId: string; title: string; text: string; provenance?:import('../lib/material-provenance').MaterialProvenanceV1 };
export interface FrozenMaterialBatch { operationId: string; generation: number; selfId: string; items: Item[]; hashes: Record<string, string> }
interface Receipt { clientItemId: string; materialId: string; title: string; characters: number; contentHash: string }
type Phase = 'loading' | 'editing' | 'saving' | 'unknown' | 'checking' | 'not_found' | 'saved';
interface View { key: string; documents: ProfileDocument[]; pending: FrozenMaterialBatch | null; receipts: Receipt[]; savedMaterials: Material[]; phase: Phase; status: string; deviceStatus: string; deviceConflict: boolean; expiresAt: number }
interface Scope { key: string; epoch: number; alive: boolean; locked: boolean; lastRaw: string | null | undefined; view: View }
interface Props {
    world: StudioWorld;
    actor: Self;
    request: (path: string, body?: unknown, method?: string) => Promise<unknown>;
    refresh: () => Promise<StudioWorld>;
    notify: (message: string) => void;
    prepareUse?: () => (materials: Material[], currentWorld?: StudioWorld) => Promise<void>;
    remainingSlots?: number;
    DocumentInput: ComponentType<{ documents: ProfileDocument[]; onChange: (documents: ProfileDocument[]) => void }>;
}
const record = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const exactKeys = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).sort().join(',') === [...keys].sort().join(',');
const freezeMetadata=(value:import('../lib/material-provenance').MaterialProvenanceV1)=>{const copy=JSON.parse(JSON.stringify(value)) as import('../lib/material-provenance').MaterialProvenanceV1;for(const page of copy.pages)Object.freeze(page);for(const segment of copy.segments)Object.freeze(segment);Object.freeze(copy.pages);Object.freeze(copy.segments);Object.freeze(copy.knownLimitations);Object.freeze(copy.parser);return Object.freeze(copy);};
const stableMetadata=(v:unknown)=>JSON.stringify(v,(_key,item)=>record(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
const digest = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(value => value.toString(16).padStart(2, '0')).join('');
export const importBufferKey = (ownerKey: string, generation: number, selfId: string) => `studio:material-batch:${PROJECT}:${ownerKey}:${generation}:${selfId}`;
const blank = (key: string): View => ({ key, documents: [], pending: null, receipts: [], savedMaterials: [], phase: 'loading', status: '', deviceStatus: '', deviceConflict: false, expiresAt: 0 });

function confirmedDocuments(value: unknown): ProfileDocument[] | null {
    if (!Array.isArray(value) || value.length > 3 || new Set(value.map(item => record(item) ? item.id : null)).size !== value.length) return null;
    const documents: ProfileDocument[] = [];
    for (const item of value) {
        if (!record(item) || !exactKeys(item, ['id', 'name', 'text', 'hash', 'characters', 'origin', 'createdAt', ...(item.provenance!==undefined?['provenance']:[])]) || typeof item.id !== 'string' || !ID.test(item.id) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 200 || typeof item.text !== 'string' || !item.text.trim() || item.text !== item.text.trim() || item.text.length > 4000 || item.characters !== item.text.length || typeof item.hash !== 'string' || !HASH.test(item.hash) || item.origin !== 'owner_confirmed_text' || typeof item.createdAt !== 'string' || !Number.isFinite(Date.parse(item.createdAt))) return null;
        documents.push({ id: item.id, name: item.name, text: item.text, hash: item.hash, characters: item.characters, origin: 'owner_confirmed_text', createdAt: item.createdAt, ...(item.provenance!==undefined?{provenance:item.provenance as ProfileDocument['provenance']}:{}) });
    }
    return documents;
}
async function verifiedDocuments(documents: ProfileDocument[]) {
    for (const document of documents) { if (await digest(document.text) !== document.hash) throw new Error('确认文字的完整性不一致，请移除后重新确认这一份。'); if(document.provenance){const {validateMaterialProvenance}=await import('../lib/material-provenance');await validateMaterialProvenance(document.text,document.provenance);} }
}
async function freezeBatch(documents: ProfileDocument[], generation: number, selfId: string): Promise<FrozenMaterialBatch> {
    await verifiedDocuments(documents);
    const items = documents.map(document => Object.freeze({ clientItemId: document.id, title: document.name.trim(), text: document.text, ...(document.provenance?{provenance:freezeMetadata(document.provenance)}:{}) }));
    return Object.freeze({ operationId: crypto.randomUUID(), generation, selfId, items: Object.freeze(items) as unknown as Item[], hashes: Object.freeze(Object.fromEntries(documents.map(document => [document.id, document.hash]))) });
}
async function restoredBatch(value: unknown, documents: ProfileDocument[], generation: number, selfId: string): Promise<FrozenMaterialBatch | null> {
    if (!record(value) || !exactKeys(value, ['operationId', 'generation', 'selfId', 'items', 'hashes']) || typeof value.operationId !== 'string' || !ID.test(value.operationId) || value.operationId.length < 8 || value.generation !== generation || value.selfId !== selfId || !Array.isArray(value.items) || value.items.length !== documents.length || !record(value.hashes) || Object.keys(value.hashes).length !== documents.length) return null;
    for (let i = 0; i < documents.length; i++) {
        const item = value.items[i], document = documents[i];
        if (!record(item) || !exactKeys(item, ['clientItemId', 'title', 'text', ...(item.provenance!==undefined?['provenance']:[])]) || item.clientItemId !== document.id || item.title !== document.name.trim() || item.text !== document.text || stableMetadata(item.provenance)!==stableMetadata(document.provenance) || value.hashes[document.id] !== document.hash) return null;
    }
    await verifiedDocuments(documents);
    return Object.freeze({ operationId: value.operationId, generation, selfId, items: Object.freeze(value.items.map((item: Item) => Object.freeze({ clientItemId: item.clientItemId, title: item.title, text: item.text, ...(item.provenance?{provenance:freezeMetadata(item.provenance)}:{}) }))) as unknown as Item[], hashes: Object.freeze(Object.fromEntries(documents.map(document => [document.id, document.hash]))) });
}

export async function validateMaterialBatchReceipt(value: unknown, frozen: FrozenMaterialBatch): Promise<Receipt[]> {
    if (!record(value) || value.kind !== 'material-batch' || value.operationId !== frozen.operationId || value.generation !== frozen.generation || value.selfId !== frozen.selfId || !Array.isArray(value.receipts) || !Array.isArray(value.materials) || value.receipts.length !== frozen.items.length || value.materials.length !== frozen.items.length) throw new Error('收到的回执与这批文字不一致，尚未确认保存。');
    const ids = new Set<string>(), materialIds = new Set<string>(), receipts: Receipt[] = [];
    for (const item of frozen.items) {
        const receipt = value.receipts.find((candidate: unknown) => record(candidate) && candidate.clientItemId === item.clientItemId);
        if (!record(receipt) || ids.has(item.clientItemId) || typeof receipt.materialId !== 'string' || !ID.test(receipt.materialId) || materialIds.has(receipt.materialId) || receipt.title !== item.title || receipt.characters !== item.text.length || receipt.contentHash !== frozen.hashes[item.clientItemId]) throw new Error('逐份保存回执的标题、字数或内容校验不一致，文字已保留。');
        const material = value.materials.find((candidate: unknown) => record(candidate) && candidate.id === receipt.materialId);
        if (!record(material) || material.selfId !== frozen.selfId || material.title !== item.title || material.text !== item.text || stableMetadata(material.provenance)!==stableMetadata(item.provenance) || await digest(material.text) !== frozen.hashes[item.clientItemId]) throw new Error('回执中的材料归属或正文不一致，文字已保留。');
        ids.add(item.clientItemId); materialIds.add(receipt.materialId);
        receipts.push({ clientItemId: item.clientItemId, materialId: receipt.materialId, title: receipt.title, characters: receipt.characters, contentHash: receipt.contentHash });
    }
    return receipts;
}

export function MaterialBatchImport({ world, actor, request, refresh, notify, DocumentInput, prepareUse, remainingSlots = 4 }: Props) {
    const key = importBufferKey(world.ownerKey, world.generation, actor.id);
    const root = useRef<HTMLElement>(null), active = useRef<Scope | null>(null), useIntent = useRef<ReturnType<NonNullable<Props['prepareUse']>> | null>(null);
    const [state, setState] = useState<View>(() => blank(key));
    const current = (scope: Scope, token = scope.epoch) => active.current === scope && scope.alive && scope.epoch === token;
    const update = (scope: Scope, change: Partial<View>, token = scope.epoch) => { if (current(scope, token)) { scope.view = { ...scope.view, ...change }; setState(scope.view); } };
    const view = state.key === key ? state : blank(key);
    function bufferConflict(scope: Scope, token: number) {
        update(scope, { deviceConflict: true, deviceStatus: '另一个页面更改了这个分身的恢复缓冲。本页文字仍保留，暂不覆盖缓冲或继续保存；请先核对另一个页面，再重新打开此处。' }, token);
    }
    function removeBuffer(scope: Scope, token: number) {
        if (!current(scope, token) || scope.view.deviceConflict) return;
        try {
            if (localStorage.getItem(key) !== (scope.lastRaw ?? null)) { bufferConflict(scope, token); return; }
            localStorage.removeItem(key); scope.lastRaw = null;
        } catch { update(scope, { deviceStatus: '设备恢复缓冲暂时无法清除；已核对的回执会防止恢复时重复入库。' }, token); }
    }
    function persist(scope: Scope, token: number) {
        if (!current(scope, token)) return false;
        const value = scope.view;
        if (value.deviceConflict) return false;
        if (!value.documents.length) { removeBuffer(scope, token); return !scope.view.deviceConflict; }
        if (!value.expiresAt || value.expiresAt <= Date.now()) { update(scope, { deviceStatus: '设备恢复缓冲已过期，文字仅当前页面保留。' }, token); removeBuffer(scope, token); return !scope.view.deviceConflict; }
        try {
            if (localStorage.getItem(key) !== (scope.lastRaw ?? null)) { bufferConflict(scope, token); return false; }
            const raw = JSON.stringify({ version: 1, project: PROJECT, ownerKey: world.ownerKey, generation: world.generation, selfId: actor.id, expiresAt: value.expiresAt, documents: value.documents, pending: value.pending });
            localStorage.setItem(key, raw); scope.lastRaw = raw;
            update(scope, { deviceStatus: '已在当前设备暂存确认文字，24小时内可恢复；不保存原始文件。' }, token);
        } catch { update(scope, { deviceStatus: '设备恢复缓冲不可用，文字仅当前页面保留；离开前请先核对保存结果。' }, token); }
        return true;
    }
    async function acceptReceipt(response: unknown, frozen: FrozenMaterialBatch, token: number, scope: Scope) {
        const receipts = await validateMaterialBatchReceipt(response, frozen);
        if (!current(scope, token)) return;
        // A valid acknowledgement is final even when the subsequent world refresh
        // fails. Never turn a confirmed batch back into a new operation.
        const savedMaterials = (response as {materials:Material[]}).materials;
        update(scope, { documents: [], pending: null, receipts, savedMaterials, phase: 'saved', status: `已逐份核对并保存${receipts.length}份材料。`, expiresAt: 0, deviceStatus: '' }, token);
        removeBuffer(scope, token);
        notify(`这${receipts.length}份文字已收入${actor.name}的材料库。`);
        let latest:StudioWorld|undefined;
        try { if (current(scope, token)) latest = await refresh(); }
        catch { update(scope, { status: `已逐份核对并保存${receipts.length}份材料；资料列表刷新未完成，可稍后重新打开。请勿重复导入。` }, token); }
        const select = scope.view.deviceConflict ? null : useIntent.current; useIntent.current = null;
        if (select && current(scope, token)) { try { await select(savedMaterials, latest); update(scope, {status:'材料已保存并核对加入本次消息，尚未发送给AI。'}, token); } catch (error) { update(scope, {status:'材料已保存；加入本次消息未完成：'+(error as Error).message+' 可在下方重新核对，不要重复入库。'}, token); } }
    }
    async function check(frozen: FrozenMaterialBatch, token: number, scope: Scope) {
        update(scope, { phase: 'checking', status: '正在只读核对同一次保存，不会重新提交文字。' }, token);
        try {
            const response = await request(`/api/operations/${encodeURIComponent(frozen.operationId)}?generation=${frozen.generation}&selfId=${encodeURIComponent(frozen.selfId)}&kind=material-batch`);
            if (!current(scope, token)) return;
            if (record(response) && response.found === false) update(scope, { phase: 'not_found', status: '暂未找到这次操作的保存回执。文字仍冻结保留；只有你点击后，才会继续同一次保存。' }, token);
            else if (record(response) && response.found === true) await acceptReceipt(response, frozen, token, scope);
            else throw new Error('没有收到可核对的操作回执。');
        } catch (error) { update(scope, { phase: 'unknown', status: `${(error as Error).message || '回执核对未完成。'} 文字和同一次操作编号已保留，请再次核对。` }, token); }
    }
    useEffect(() => {
        const scope: Scope = { key, epoch: 0, alive: true, locked: true, lastRaw: undefined, view: blank(key) };
        active.current = scope; useIntent.current = null;
        const token = scope.epoch;
        const storageChanged = (event: StorageEvent) => {
            if (current(scope, token) && (event.key === key || event.key === null) && scope.lastRaw !== undefined && event.newValue !== scope.lastRaw) bufferConflict(scope, token);
        };
        window.addEventListener?.('storage', storageChanged);
        void Promise.resolve().then(async () => {
            update(scope, { ...blank(key) }, token);
            try {
                const raw = localStorage.getItem(key);
                scope.lastRaw = raw;
                if (!raw) { update(scope, { phase: 'editing' }, token); return; }
                if (raw.length > MAX_BUFFER) throw new Error('设备暂存内容超过恢复范围。');
                const saved: unknown = JSON.parse(raw);
                if (!record(saved) || !exactKeys(saved, ['version', 'project', 'ownerKey', 'generation', 'selfId', 'expiresAt', 'documents', 'pending']) || saved.version !== 1 || saved.project !== PROJECT || saved.ownerKey !== world.ownerKey || saved.generation !== world.generation || saved.selfId !== actor.id || typeof saved.expiresAt !== 'number' || !Number.isFinite(saved.expiresAt) || saved.expiresAt <= Date.now() || saved.expiresAt > Date.now() + DAY) throw new Error('设备暂存已过期或不属于当前分身。');
                const documents = confirmedDocuments(saved.documents);
                if (!documents?.length) throw new Error('设备暂存文字格式不完整。');
                const frozen = saved.pending === null ? await freezeBatch(documents, world.generation, actor.id) : await restoredBatch(saved.pending, documents, world.generation, actor.id);
                if (!frozen) throw new Error('设备暂存的操作与确认文字不一致。');
                if (!current(scope, token)) return;
                update(scope, { documents, pending: frozen, expiresAt: saved.expiresAt }, token);
                persist(scope, token);
                await check(frozen, token, scope);
            } catch (error) {
                if (!current(scope, token)) return;
                removeBuffer(scope, token);
                update(scope, { phase: 'editing', deviceStatus: '设备恢复缓冲不可用或已失效，新的确认文字仅当前页面保留。', status: (error as Error).message }, token);
            } finally { if (current(scope, token)) scope.locked = false; }
        });
        return () => { scope.alive = false; scope.epoch++; scope.locked = false; window.removeEventListener?.('storage', storageChanged); };
        // A callback identity change must not reload or replace a frozen queue.
        // key contains the complete project/owner/generation/self scope.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    useEffect(() => {
        const scope = active.current;
        if (!view.expiresAt || !scope || scope.key !== key) return;
        const token = scope.epoch;
        const timer = setTimeout(() => {
            if (!current(scope, token)) return;
            removeBuffer(scope, token);
            update(scope, { deviceStatus: '设备恢复缓冲已过期，文字仅当前页面保留。' }, token);
        }, Math.max(0, view.expiresAt - Date.now()));
        return () => clearTimeout(timer);
        // Only identity and the original expiry create a different cleanup timer.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, view.expiresAt]);
    const changeDocuments = (value: ProfileDocument[]) => {
        const scope = active.current;
        if (!scope || scope.key !== key || !current(scope) || scope.locked || scope.view.pending || scope.view.deviceConflict) return;
        const documents = confirmedDocuments(value);
        if (!documents) { update(scope, { status: '最多确认3份文字；每份需要标题、完整校验和4000字以内的正文。' }); return; }
        update(scope, { documents, phase: 'editing', receipts: [], savedMaterials: [], status: documents.length ? '文字已确认但尚未入库。' : '', expiresAt: documents.length ? scope.view.expiresAt || Date.now() + DAY : 0 });
        persist(scope, scope.epoch);
    };
    const save = async (join:unknown = false) => {
        const scope = active.current;
        if (!scope || scope.key !== key || !current(scope) || scope.locked || scope.view.deviceConflict || !['editing', 'not_found', 'saved'].includes(scope.view.phase) || !scope.view.documents.length) return;
        if (root.current?.querySelector('.st-extract, .st-upload[data-unsaved="true"]')) { update(scope, { status: '还有未确认的文件文字。请先确认这段文字或取消导入，再保存整批。' }); return; }
        if (join === true && prepareUse && scope.view.documents.length > remainingSlots) { update(scope, {status:'本次最多参考4份材料，请先移除本次材料，或仅存入材料库。'}); return; }
        if (!scope.view.pending) useIntent.current = join === true && prepareUse ? prepareUse() : null;
        scope.locked = true;
        const token = scope.epoch;
        update(scope, { phase: 'saving', status: '正在保存整批确认文字，请保留当前队列。' }, token);
        try {
            const frozen = scope.view.pending || await freezeBatch(scope.view.documents, world.generation, actor.id);
            if (!current(scope, token)) return;
            update(scope, { pending: frozen }, token);
            if (!persist(scope, token)) { update(scope, { phase: 'unknown' }, token); return; }
            const response = await request('/api/materials/batch', { operationId: frozen.operationId, generation: frozen.generation, selfId: frozen.selfId, items: frozen.items }, 'POST');
            if (current(scope, token)) await acceptReceipt(response, frozen, token, scope);
        } catch (error) {
            if (!current(scope, token)) return;
            const rejected = error as Error & { status?: number; code?: string };
            const definiteRejection = typeof rejected.status === 'number' && rejected.status >= 400 && rejected.status < 500 && ['material_limit', 'invalid_input', 'material_content', 'material_url'].includes(rejected.code || '');
            if (definiteRejection) {
                update(scope, { pending: null, phase: 'editing', status: `${rejected.message} 本批明确未保存，文字已保留，可以删减后再保存。` }, token);
                persist(scope, token);
            } else update(scope, { phase: scope.view.pending ? 'unknown' : 'editing', status: `${rejected.message || '本次保存结果未知。'}${scope.view.pending ? ' 这批文字保持冻结，请先核对同一次保存回执。' : ''}` }, token);
        } finally { if (current(scope, token)) scope.locked = false; }
    };
    const checkAgain = async () => {
        const scope = active.current;
        if (!scope || scope.key !== key || !current(scope) || scope.locked || !scope.view.pending) return;
        scope.locked = true;
        const token = scope.epoch;
        try { await check(scope.view.pending, token, scope); } finally { if (current(scope, token)) scope.locked = false; }
    };
    const selectSaved = async () => {
        const scope = active.current; if (!scope || !current(scope) || scope.locked || !prepareUse || !scope.view.savedMaterials.length) return;
        const token=scope.epoch, select=prepareUse(); scope.locked=true;
        try { const latest=await refresh(); if(!current(scope,token))return; await select(scope.view.savedMaterials,latest); update(scope,{status:'已核对并加入本次消息，尚未发送给AI。'},token); }
        catch(error) { update(scope,{status:'材料仍在库中，加入未完成：'+(error as Error).message},token); }
        finally { if(current(scope,token))scope.locked=false; }
    };
    const busy = view.phase === 'loading' || view.phase === 'saving' || view.phase === 'checking';
    return <section ref={root} className="st-form-section" data-unsaved={view.documents.length || view.pending ? 'true' : undefined} aria-label="文件文字批量入库">
        <h3>把确认文字收入当前分身</h3>
        <p>最多3份，每份4000字。文字已确认但尚未入库；点击保存后，整批全部成功或全部不保存。</p>
        <fieldset disabled={busy || Boolean(view.pending) || view.deviceConflict}><legend>确认要保存的文字</legend><DocumentInput key={key} documents={view.documents} onChange={changeDocuments}/></fieldset>
        {view.documents.length > 0 && <ol className="studio-import-queue">{view.documents.map(document => <li key={document.id}><strong>{document.name}</strong><span>{document.characters}字{document.provenance?' · PDF所选页段：'+[...new Set(document.provenance.segments.map(segment=>segment.page))].join('、'):''} · {view.pending ? '整批已冻结，等待回执核对' : '文字已确认但尚未入库'}</span></li>)}</ol>}
        <div className="st-actions">
            {!view.pending && <button type="button" className="st-btn primary" disabled={busy || !view.documents.length || view.deviceConflict} onClick={save}>{prepareUse?'仅存材料库':`将这${view.documents.length}份文字收入材料库`}</button>}
            {!view.pending && prepareUse && <button type="button" className="st-btn primary" disabled={busy || !view.documents.length || view.deviceConflict || view.documents.length > remainingSlots} onClick={()=>save(true)}>保存并加入本次消息</button>}
            {view.pending && <button type="button" className="st-btn" disabled={busy} onClick={checkAgain}>核对这次保存</button>}
            {view.pending && view.phase === 'not_found' && <button type="button" className="st-btn primary" disabled={view.deviceConflict} onClick={save}>继续同一次保存</button>}
        </div>
        {prepareUse && view.documents.length > remainingSlots && <p className="st-info">本次材料已接近4份上限。可先移除本次选择，或仅存材料库。</p>}
        {prepareUse && view.savedMaterials.length > 0 && <button type="button" className="st-btn" disabled={busy} onClick={selectSaved}>核对这批已保存材料并加入本次消息</button>}
        {(view.status || view.deviceStatus) && <div className="studio-recovery-status" role="status" aria-live="polite">{view.status && <p>{view.status}</p>}{view.deviceStatus && <small>{view.deviceStatus}</small>}</div>}
        <small>设备缓冲到期后，在当前页面或下次打开时清理；关闭页面时不会实时清除。</small>
        {view.receipts.length > 0 && <section className="studio-import-receipts" aria-label="逐份保存回执"><h4>已保存并校验的材料</h4><ul>{view.receipts.map(receipt => <li key={receipt.clientItemId}><strong>{receipt.title}</strong><span>{receipt.characters}字 · 已入库</span><details><summary>查看保存校验明细</summary><small>材料编号：{receipt.materialId}</small><small>内容校验：{receipt.contentHash}</small></details></li>)}</ul></section>}
    </section>;
}
