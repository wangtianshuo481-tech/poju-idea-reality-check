import { useEffect, useRef, useState } from 'react';
import type { CapabilityLibrary, CapabilityPackage } from '../lib/capability-types';
import { browserCreatorDraftBuffer, creatorDraftBaseMatches, creatorDraftKey, creatorDraftPrefix, creatorDraftSignature, type CreatorDraftRecord, type CreatorDraftScope, type CreatorDraftText } from './creator-draft-buffer';

interface Options {
    scope: CreatorDraftScope;
    text: CreatorDraftText;
    ready: boolean;
    blocked: boolean;
    fresh: () => Promise<CapabilityLibrary>;
    restore: (value: CreatorDraftText, pack: CapabilityPackage | null, creatorVersion: number, asNew: boolean) => void;
}
/** Only creator form text. Server operation recovery remains a distinct,
 * higher priority GET-only path; this hook never writes to a server. */
export function useCreatorDraftRecovery(options: Options) {
    const [records, setRecords] = useState<CreatorDraftRecord[]>([]), [enabled, setEnabled] = useState(false), [note, setNote] = useState(''), [working, setWorking] = useState(false), [savedSignature, setSavedSignature] = useState('');
    const live = useRef(options), alive = useRef(true), active = useRef<CreatorDraftRecord | null>(null), tab = useRef(''), chain = useRef<Promise<void>>(Promise.resolve()), epoch = useRef(0);
    live.current = options;
    if (!tab.current) tab.current = crypto.randomUUID();
    const account = creatorDraftPrefix(options.scope.ownerKey, options.scope.generation), key = creatorDraftKey(options.scope), signature = creatorDraftSignature(options.text);
    const current = (start: number, owner: string) => alive.current && epoch.current === start && creatorDraftPrefix(live.current.scope.ownerKey, live.current.scope.generation) === owner;
    const store = (start = epoch.current, owner = account) => browserCreatorDraftBuffer(() => current(start, owner));
    const refresh = () => { try { setRecords(store().list(live.current.scope.ownerKey, live.current.scope.generation)); } catch (e) { setNote((e as Error).message); } };
    useEffect(() => {
        alive.current = true; epoch.current++; active.current = null; setEnabled(false); setSavedSignature(''); setNote(''); setWorking(false);
        if (options.ready) {
            refresh();
            const start = epoch.current;
            try { void store(start).pruneExpired(options.scope.ownerKey, options.scope.generation).then(() => { if (current(start, account)) refresh(); }).catch(e => { if (current(start, account)) setNote((e as Error).message); }); } catch (e) { setNote((e as Error).message); }
        } else setRecords([]);
        return () => { alive.current = false; epoch.current++; active.current = null; };
    }, [account, options.ready]);
    useEffect(() => {
        if (active.current && !creatorDraftBaseMatches(active.current, options.scope)) {
            epoch.current++; active.current = null; setEnabled(false); setSavedSignature(''); setWorking(false);
            setNote('编辑范围或服务器版本已改变；原设备副本保留，未自动合并到新版本。');
        }
    }, [key, options.scope.baseVersion, options.scope.creatorBaseVersion]);
    useEffect(() => {
        const changed = (event: StorageEvent) => {
            if (!event.key?.startsWith(account)) return;
            try {
                const a = active.current, buffer = store();
                if (a) { const other = buffer.read(a.scope); if (!other || other.revision !== a.revision || other.leaseId !== a.leaseId) { active.current = null; setEnabled(false); setSavedSignature(''); setNote('另一个标签页已更新或清除设备副本；未自动覆盖本页输入，请明确选择恢复或复制。'); } }
                refresh();
            } catch (e) { setEnabled(false); active.current = null; setSavedSignature(''); setNote((e as Error).message); }
        };
        window.addEventListener('storage', changed); return () => window.removeEventListener('storage', changed);
    }, [account]);
    useEffect(() => {
        if (!enabled || !options.ready || options.blocked || !active.current || signature === savedSignature) return;
        const start = epoch.current, owner = account, scope = { ...options.scope }, payload = JSON.parse(signature) as CreatorDraftText;
        setNote('正在保存此设备副本，尚未确认。');
        chain.current = chain.current.catch(() => {}).then(async () => {
            const prior = active.current;
            if (!current(start, owner) || !prior || !creatorDraftBaseMatches(prior, scope) || live.current.blocked) return;
            try {
                const next = await store(start, owner).write(scope, payload, tab.current, prior.revision);
                if (!current(start, owner)) return;
                active.current = next; setSavedSignature(creatorDraftSignature(next.text)); setNote('此设备副本已保存；尚未提交到服务器。'); refresh();
            } catch (e) { if (current(start, owner)) { active.current = null; setEnabled(false); setSavedSignature(''); setNote((e as Error).message); refresh(); } }
        });
        // No debounce/beforeunload promise. Each edit queues a revision now;
        // a close before confirmation is explicitly still unconfirmed.
    }, [signature, enabled, options.ready, options.blocked, savedSignature, key]);
    const action = async (fn: (start: number) => Promise<void>) => {
        if (working || live.current.blocked || !live.current.ready) return;
        const start = epoch.current; setWorking(true);
        try { await chain.current; if (!current(start, account)) return; await fn(start); }
        catch (e) { if (current(start, account)) setNote((e as Error).message); }
        finally { if (current(start, account)) { setWorking(false); refresh(); } }
    };
    const enable = () => action(async start => {
        const buffer = store(start), scope = { ...live.current.scope }, existing = buffer.read(scope);
        if (existing) { setNote('已有设备副本，未用当前输入覆盖。请先明确恢复、复制或删除该副本。'); return; }
        const next = await buffer.claim(scope, live.current.text, tab.current, null);
        if (!current(start, account)) return;
        active.current = next; setEnabled(true); setSavedSignature(creatorDraftSignature(next.text)); setNote('此设备副本已保存；尚未提交到服务器。');
    });
    const recover = (record: CreatorDraftRecord, asNew = false) => action(async start => {
        // Fresh authorized server data is required even if a cached library is
        // already visible. A successful local restore is not a server save.
        const library = await live.current.fresh();
        if (!current(start, account) || live.current.blocked) return;
        const buffer = store(start), actual = buffer.read(record.scope);
        if (!actual || actual.revision !== record.revision) throw Error('设备副本已变化或过期，请重新查看；原输入未改。');
        const pack = record.scope.packageId === null ? null : library.packages.find(p => p.id === record.scope.packageId && !p.marketDelivery) ?? null;
        const freshScope = { ...record.scope, baseVersion: pack?.version ?? 0, creatorBaseVersion: library.creator?.version ?? 0 };
        if (!asNew && ((record.scope.packageId !== null && !pack) || !creatorDraftBaseMatches(record, freshScope))) { setNote('服务器已有新版本或原包已不可编辑。未覆盖双方；可复制设备原文，或仅把包内文字打开为新草稿。'); return; }
        if (asNew) {
            active.current = null; setEnabled(false); setSavedSignature('');
            live.current.restore({ ...actual.text, creatorName: library.creator?.name ?? '', creatorBio: library.creator?.bio ?? '' }, null, freshScope.creatorBaseVersion, true);
            setNote('包内编辑已打开为新草稿，尚未提交；原设备副本保留。创作者介绍沿用刚读取的服务器版本，原本地介绍可复制查看。');
            return;
        }
        const next = await buffer.claim(freshScope, actual.text, tab.current, actual.revision);
        if (!current(start, account)) return;
        live.current.restore(next.text, pack, freshScope.creatorBaseVersion, false);
        active.current = next; setEnabled(true); setSavedSignature(creatorDraftSignature(next.text)); setNote('已从此设备恢复编辑，尚未提交到服务器；没有重发旧操作或调用AI。');
    });
    const discard = (record: CreatorDraftRecord) => action(async start => {
        const removed = await store(start).clear(record.scope, record.revision);
        if (!current(start, account)) return;
        if (active.current?.revision === record.revision) { active.current = null; setEnabled(false); setSavedSignature(''); }
        setNote(removed ? '已删除这条设备副本；本页输入及服务器记录未改。' : '设备副本已有新修改，未删除新版本；本页输入未改。');
    });
    const disable = () => { const prior = active.current; if (prior) return discard(prior); setEnabled(false); setSavedSignature(''); };
    const capture = () => active.current && creatorDraftSignature(live.current.text) === creatorDraftSignature(active.current.text) ? active.current : null;
    const clearSubmitted = async (record: CreatorDraftRecord | null) => {
        if (!record) return;
        const start = epoch.current, owner = account;
        try {
            const signature = creatorDraftSignature(record.text);
            const buffer = browserCreatorDraftBuffer(() => current(start, owner) && creatorDraftSignature(live.current.text) === signature);
            const removed = await buffer.clear(record.scope, record.revision, record.leaseId);
            if (!current(start, owner)) return;
            if (removed && active.current?.revision === record.revision) { active.current = null; setEnabled(false); setSavedSignature(''); setNote('已确认提交并清除此版本设备副本。'); }
            refresh();
        } catch (e) { if (current(start, owner)) setNote((e as Error).message); }
    };
    return { records, enabled, working, note, saved: enabled && signature === savedSignature, enable, disable, recover, discard, capture, clearSubmitted };
}
