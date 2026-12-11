import type { CapabilityContent, CapabilitySource } from '../lib/capability-types';
import type { ProfileDocument } from '../lib/studio-types';

// This is an opt-in, device-only copy of editable text, not a write receipt.
// It never grants permission to replay an operation or to run a model.
export const CREATOR_DRAFT_TTL = 24 * 60 * 60 * 1000;
export const CREATOR_DRAFT_LIMIT = 768 * 1024;
const PREFIX = 'studio:creator-edit:v1:appgprj_6ae6151636a48191ab10f6bab3298873:';
const id = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,180}$/.test(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const integer = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
const exact = (v: any, keys: string[]) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(k => keys.includes(k)) && keys.every(k => k in v);
const strings = (v: unknown, max: number, length: number) => Array.isArray(v) && v.length <= max && v.every(s => text(s, length));
const KINDS = ['document', 'video', 'audio', 'url', 'case', 'template', 'course', 'quiz'];
const DEPENDENCIES = ['conversation', 'selected_text', 'web_search', 'image', 'audio', 'schedule'];

export interface CreatorDraftScope {
    ownerKey: string;
    generation: number;
    packageId: string | null;
    baseVersion: number;
    creatorBaseVersion: number;
}
export interface CreatorDraftText {
    content: CapabilityContent;
    documents: ProfileDocument[];
    sourceTitle: string;
    sourceText: string;
    sourceURL: string;
    sourceKind: CapabilitySource['kind'];
    creatorName: string;
    creatorBio: string;
}
export interface CreatorDraftRecord {
    version: 1;
    scope: CreatorDraftScope;
    draftId: string;
    leaseId: string;
    revision: string;
    savedAt: number;
    expiresAt: number;
    text: CreatorDraftText;
}
export interface CreatorDraftStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
    readonly length: number;
    key(index: number): string | null;
}
export type CreatorDraftLock = <T>(name: string, work: () => T | Promise<T>) => Promise<T>;
export class CreatorDraftError extends Error {
    constructor(public code: 'storage' | 'conflict' | 'invalid' | 'expired' | 'unsupported', message: string) { super(message); this.name = 'CreatorDraftError'; }
}
function validScope(v: any): v is CreatorDraftScope {
    return exact(v, ['ownerKey', 'generation', 'packageId', 'baseVersion', 'creatorBaseVersion']) && id(v.ownerKey) && integer(v.generation) && (v.packageId === null || id(v.packageId)) && integer(v.baseVersion) && integer(v.creatorBaseVersion) && (v.packageId !== null || v.baseVersion === 0);
}
// Incomplete fields are legitimate unsaved edits. Unknown fields, binary data,
// unconfirmed document extracts and excessively large data are not buffered.
export function isCreatorDraftText(v: any): v is CreatorDraftText {
    if (!exact(v, ['content', 'documents', 'sourceTitle', 'sourceText', 'sourceURL', 'sourceKind', 'creatorName', 'creatorBio'])) return false;
    const c = v.content;
    if (!exact(c, ['name', 'description', 'audience', 'creatorName', 'sharedSourceIds', 'sources', 'methods', 'priceYen', 'license']) || !text(c.name, 80) || !text(c.description, 1000) || !text(c.audience, 500) || !text(c.creatorName, 80) || !text(c.license, 1000) || !integer(c.priceYen) || c.priceYen > 1000000 || !strings(c.sharedSourceIds, 8, 180)) return false;
    if (!Array.isArray(c.sources) || c.sources.length > 8 || !c.sources.every((s: any) => {
        const allowed = ['id', 'title', 'kind', 'text', 'readStatus', 'hash', ...(s?.url === undefined ? [] : ['url'])];
        return exact(s, allowed) && id(s.id) && text(s.title, 180) && KINDS.includes(s.kind) && text(s.text, 8000) && ['provided_text', 'link_only'].includes(s.readStatus) && /^[a-f0-9]{64}$/.test(s.hash) && (s.url === undefined || text(s.url, 2000));
    })) return false;
    if (!Array.isArray(c.methods) || c.methods.length > 12 || !c.methods.every((m: any) => exact(m, ['id', 'name', 'description', 'appliesTo', 'inputs', 'steps', 'output', 'limits', 'sourceIds', 'dependencies', 'needsUserMaterial']) && id(m.id) && text(m.name, 60) && text(m.description, 600) && text(m.appliesTo, 600) && text(m.inputs, 600) && strings(m.steps, 8, 500) && text(m.output, 800) && text(m.limits, 800) && strings(m.sourceIds, 8, 180) && Array.isArray(m.dependencies) && m.dependencies.length <= 6 && m.dependencies.every((x: any) => DEPENDENCIES.includes(x)) && typeof m.needsUserMaterial === 'boolean')) return false;
    if (!Array.isArray(v.documents) || v.documents.length > 3 || !v.documents.every((d: any) => exact(d, ['id', 'name', 'text', 'hash', 'characters', 'origin', 'createdAt']) && id(d.id) && text(d.name, 180) && text(d.text, 4000) && /^[a-f0-9]{64}$/.test(d.hash) && d.characters === d.text.length && d.origin === 'owner_confirmed_text' && typeof d.createdAt === 'string' && Number.isFinite(Date.parse(d.createdAt)))) return false;
    return text(v.sourceTitle, 180) && text(v.sourceText, 8000) && text(v.sourceURL, 2000) && KINDS.includes(v.sourceKind) && text(v.creatorName, 80) && text(v.creatorBio, 1500);
}
export function creatorDraftPrefix(ownerKey: string, generation: number) {
    if (!id(ownerKey) || !integer(generation)) throw new CreatorDraftError('invalid', '身份范围尚未确认，未保存设备副本。');
    return PREFIX + encodeURIComponent(ownerKey) + ':' + generation + ':';
}
export function creatorDraftKey(scope: CreatorDraftScope) {
    if (!validScope(scope)) throw new CreatorDraftError('invalid', '草稿范围不完整，未保存设备副本。');
    return creatorDraftPrefix(scope.ownerKey, scope.generation) + (scope.packageId === null ? 'new' : 'package:' + encodeURIComponent(scope.packageId));
}
export function creatorDraftBaseMatches(record: CreatorDraftRecord, scope: CreatorDraftScope) {
    return record.scope.ownerKey === scope.ownerKey && record.scope.generation === scope.generation && record.scope.packageId === scope.packageId && record.scope.baseVersion === scope.baseVersion && record.scope.creatorBaseVersion === scope.creatorBaseVersion;
}
export function creatorDraftSignature(value: CreatorDraftText) { return JSON.stringify(value); }
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/** All mutations require a same-origin Web Lock. A localStorage read/write
 * sequence alone is not claimed to provide atomic cross-tab compare-and-set. */
export class CreatorDraftBuffer {
    constructor(private storage: CreatorDraftStorage, private lock: CreatorDraftLock | null, private now = () => Date.now(), private token = () => crypto.randomUUID()) {}
    private access<T>(fn: () => T): T {
        try { return fn(); }
        catch (e) { if (e instanceof CreatorDraftError) throw e; throw new CreatorDraftError('storage', '设备存储不可用或空间不足，未保存；原输入仍留在本页。'); }
    }
    private parse(raw: string | null, key: string): CreatorDraftRecord | null {
        if (!raw) return null;
        if (raw.length * 2 > CREATOR_DRAFT_LIMIT) throw new CreatorDraftError('invalid', '设备副本超出支持范围，未载入。');
        let v: any;
        try { v = JSON.parse(raw); } catch { throw new CreatorDraftError('invalid', '设备副本格式损坏，未载入或覆盖。'); }
        if (!exact(v, ['version', 'scope', 'draftId', 'leaseId', 'revision', 'savedAt', 'expiresAt', 'text']) || v.version !== 1 || !validScope(v.scope) || creatorDraftKey(v.scope) !== key || !id(v.draftId) || !id(v.leaseId) || !id(v.revision) || !integer(v.savedAt) || v.savedAt > this.now() + 60000 || v.expiresAt !== v.savedAt + CREATOR_DRAFT_TTL || !isCreatorDraftText(v.text)) throw new CreatorDraftError('invalid', '设备副本身份或内容不符合当前合同，未载入或覆盖。');
        return v;
    }
    read(scope: CreatorDraftScope): CreatorDraftRecord | null {
        return this.access(() => {
            const v = this.parse(this.storage.getItem(creatorDraftKey(scope)), creatorDraftKey(scope));
            return v && v.expiresAt > this.now() ? clone(v) : null;
        });
    }
    list(ownerKey: string, generation: number): CreatorDraftRecord[] {
        return this.access(() => {
            const prefix = creatorDraftPrefix(ownerKey, generation), result: CreatorDraftRecord[] = [];
            for (let i = 0; i < this.storage.length; i++) {
                const key = this.storage.key(i);
                if (!key?.startsWith(prefix)) continue;
                const value = this.parse(this.storage.getItem(key), key);
                if (value && value.expiresAt > this.now()) result.push(clone(value));
            }
            return result.sort((a, b) => b.savedAt - a.savedAt);
        });
    }
    private async exclusive<T>(scope: CreatorDraftScope, work: () => T): Promise<T> {
        if (!this.lock) throw new CreatorDraftError('unsupported', '此浏览器不支持安全的跨标签页设备保存，未保存；原输入仍在本页。');
        return this.lock(creatorDraftKey(scope), () => this.access(work));
    }
    /** Explicit opt-in, or explicit recovery of the exact inspected revision.
     * Taking over a revision invalidates the previous tab's lease. */
    claim(scope: CreatorDraftScope, value: CreatorDraftText, leaseId: string, inspectedRevision: string | null): Promise<CreatorDraftRecord> {
        return this.exclusive(scope, () => {
            if (!id(leaseId) || !isCreatorDraftText(value)) throw new CreatorDraftError('invalid', '只支持已确认的文字输入，未保存设备副本。');
            const key = creatorDraftKey(scope), old = this.parse(this.storage.getItem(key), key), live = old && old.expiresAt > this.now() ? old : null;
            if ((live?.revision ?? null) !== inspectedRevision) throw new CreatorDraftError('conflict', '另一个标签页已更新设备副本；原输入保留，请重新查看后明确选择。');
            if (live && !creatorDraftBaseMatches(live, scope)) throw new CreatorDraftError('conflict', '服务器基线与设备副本不同，不能覆盖或静默合并。');
            const now = this.now(), next: CreatorDraftRecord = { version: 1, scope: clone(scope), draftId: live?.draftId ?? this.token(), leaseId, revision: this.token(), savedAt: now, expiresAt: now + CREATOR_DRAFT_TTL, text: clone(value) };
            this.put(key, next); return clone(next);
        });
    }
    write(scope: CreatorDraftScope, value: CreatorDraftText, leaseId: string, expectedRevision: string): Promise<CreatorDraftRecord> {
        return this.exclusive(scope, () => {
            const key = creatorDraftKey(scope), old = this.parse(this.storage.getItem(key), key);
            if (!old || old.expiresAt <= this.now()) throw new CreatorDraftError('expired', '设备副本已过有效期；原输入保留，请重新明确启用。');
            if (old.leaseId !== leaseId || old.revision !== expectedRevision || !creatorDraftBaseMatches(old, scope)) throw new CreatorDraftError('conflict', '设备副本已被另一页面接管或更新，未覆盖；本页输入仍保留。');
            if (!isCreatorDraftText(value)) throw new CreatorDraftError('invalid', '文字超出设备保存范围或尚未确认，未保存；原输入保留。');
            const now = this.now(), next = { ...old, revision: this.token(), savedAt: now, expiresAt: now + CREATOR_DRAFT_TTL, text: clone(value) };
            this.put(key, next); return clone(next);
        });
    }
    private put(key: string, value: CreatorDraftRecord) {
        const raw = JSON.stringify(value);
        if (raw.length * 2 > CREATOR_DRAFT_LIMIT) throw new CreatorDraftError('storage', '设备副本过大，未保存；原输入仍在本页。');
        this.storage.setItem(key, raw);
        const check = this.parse(this.storage.getItem(key), key);
        if (check?.revision !== value.revision || check.leaseId !== value.leaseId) throw new CreatorDraftError('conflict', '设备保存结果未能核对，未报告保存成功。');
    }
    /** Late save responses may clear only the exact revision they submitted. */
    clear(scope: CreatorDraftScope, expectedRevision: string, leaseId?: string): Promise<boolean> {
        return this.exclusive(scope, () => {
            const key = creatorDraftKey(scope), old = this.parse(this.storage.getItem(key), key);
            if (!old || old.revision !== expectedRevision || (leaseId !== undefined && old.leaseId !== leaseId)) return false;
            this.storage.removeItem(key); return true;
        });
    }
    /** Expiry is enforced on use/open. A closed browser cannot promise timed
     * physical deletion. Never remove another tab's newer replacement. */
    prune(scope: CreatorDraftScope): Promise<void> {
        return this.exclusive(scope, () => {
            const key = creatorDraftKey(scope), old = this.parse(this.storage.getItem(key), key);
            if (old && old.expiresAt <= this.now()) this.storage.removeItem(key);
        });
    }
    async pruneExpired(ownerKey: string, generation: number): Promise<void> {
        const scopes = this.access(() => {
            const prefix = creatorDraftPrefix(ownerKey, generation), expired: CreatorDraftScope[] = [];
            for (let i = 0; i < this.storage.length; i++) {
                const key = this.storage.key(i);
                if (!key?.startsWith(prefix)) continue;
                const value = this.parse(this.storage.getItem(key), key);
                if (value && value.expiresAt <= this.now()) expired.push(value.scope);
            }
            return expired;
        });
        for (const scope of scopes) await this.prune(scope);
    }
}

export function browserCreatorDraftBuffer(active: () => boolean = () => true): CreatorDraftBuffer {
    // Access can itself throw in denied/private browser environments.
    let storage: Storage;
    try { storage = window.localStorage; } catch { throw new CreatorDraftError('storage', '无法读取此设备存储，未保存；原输入仍在本页。'); }
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    const lock: CreatorDraftLock | null = locks ? async <T,>(name: string, work: () => T | Promise<T>) => await locks.request<T>(name, { mode: 'exclusive' }, () => {
        if (!active()) throw new CreatorDraftError('conflict', '页面或账户已改变，迟到的设备保存已停止。');
        return work() as T;
    }) : null;
    return new CreatorDraftBuffer(storage, lock);
}
