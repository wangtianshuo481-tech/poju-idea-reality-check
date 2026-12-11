'use client';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Self } from '../lib/world-types';
import { SITUATION_CHOICES, profileContextVersion } from '../lib/studio-types';
import type { SelfWorkspace, StudioWorld } from '../lib/studio-types';
import './workspace-background.css';

type Fields = Pick<SelfWorkspace, 'purpose' | 'situationText' | 'situationTags' | 'situationKind'>;
type Baseline = { workspaceVersion: number; selfVersion: number };
type SavedView = { workspace: SelfWorkspace; actor: Self; freshness: 'server' | 'page' };
export interface WorkspaceBackgroundProps {
    world: StudioWorld;
    actor: Self;
    workspace: SelfWorkspace;
    save: (changes: Partial<SelfWorkspace>, baseline: Baseline) => Promise<any>;
    reload?: () => Promise<StudioWorld>;
    onProfiles: () => void;
    onChat: () => void;
    notify?: (message: string) => void;
}
const fields = (w: SelfWorkspace): Fields => ({ purpose: w.purpose, situationText: w.situationText, situationTags: [...w.situationTags], situationKind: w.situationKind });
const normalized = (f: Fields): Fields => ({ purpose: f.purpose.trim(), situationText: f.situationText.trim(), situationTags: f.situationTags.map(x => x.trim()), situationKind: f.situationKind });
const signature = (f: Fields) => JSON.stringify(f);
const scopeOf = (w: StudioWorld, a: Self, s: SelfWorkspace) => `${w.ownerKey}:${w.generation}:${a.id}:${a.lifecycleVersion ?? 0}:${s.id}`;
const authorityOf = (w: SelfWorkspace) => JSON.stringify([w.profileId, w.profileVersion, profileContextVersion(w)]);
const kindNames = { real: '现实情况', considering: '正在考虑', imagined: '生活构想' };
/** Edits only existing background fields. It does not copy profile conditions,
 * send a chat, create a memory, change identity grants or execute a new tool. */
export function WorkspaceBackground({ world, actor, workspace, save, reload, onProfiles, onChat, notify }: WorkspaceBackgroundProps) {
    const [value, setValue] = useState<Fields>(() => fields(workspace));
    const [savedSignature, setSavedSignature] = useState(() => signature(fields(workspace)));
    const [base, setBase] = useState<Baseline>(() => ({ workspaceVersion: workspace.version, selfVersion: actor.version }));
    const [busy, setBusy] = useState(false), [reading, setReading] = useState(false), [notice, setNotice] = useState(''), [error, setError] = useState(''), [uncertain, setUncertain] = useState(false), [remote, setRemote] = useState<SavedView | null>(null);
    const originalScope = useRef(scopeOf(world, actor, workspace)), originalAuthority = useRef(authorityOf(workspace)), alive = useRef(true), lock = useRef(false), ticket = useRef(0);
    const live = useRef({ world, actor, workspace, value, base }); live.current = { world, actor, workspace, value, base };
    const scope = scopeOf(world, actor, workspace), inScope = originalScope.current === scope;
    const authorityChanged = originalAuthority.current !== authorityOf(workspace);
    const currentActor = world.selves.find(x => x.id === actor.id && !x.trashedAt && (x.lifecycleVersion ?? 0) === (actor.lifecycleVersion ?? 0));
    const currentWorkspace = world.workspaces?.find(x => x.id === workspace.id && x.selfId === actor.id);
    const validScope = inScope && !!currentActor && !!currentWorkspace && workspace.selfId === actor.id;
    const dirty = signature(value) !== savedSignature;
    const versionChanged = workspace.version > base.workspaceVersion || actor.version > base.selfVersion;
    const editingDisabled = busy || reading || !validScope || authorityChanged;
    const same = (start: number, capturedScope: string) => alive.current && ticket.current === start && scopeOf(live.current.world, live.current.actor, live.current.workspace) === capturedScope && originalScope.current === capturedScope && authorityOf(live.current.workspace) === originalAuthority.current;
    useEffect(() => { alive.current = true; return () => { alive.current = false; ticket.current++; }; }, []);
    const change = (next: Partial<Fields>) => { if (editingDisabled || lock.current) return; setValue(v => ({ ...v, ...next })); setNotice(''); };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (lock.current || editingDisabled || uncertain || !dirty) return;
        if (!value.purpose.trim()) { setError('请给这个分身写一句用途，也可以写“只是聊聊，还没决定”。'); return; }
        if (value.purpose.length > 500 || value.situationText.length > 4000 || value.situationTags.length > 12 || value.situationTags.some(x => !x.trim() || x.length > 100) || new Set(value.situationTags.map(x => x.trim())).size !== value.situationTags.length) { setError('用途最多500字，背景最多4000字；选项不能重复。原输入未改。'); return; }
        if (!currentActor || !currentWorkspace || currentActor.version !== base.selfVersion || currentWorkspace.version !== base.workspaceVersion || authorityChanged || versionChanged) { setError('保存版本已变化，尚未提交。请先读取已保存版本并核对，原输入保留。'); return; }
        const capturedScope = scope, start = ++ticket.current, request = normalized(value), capturedAuthority = authorityOf(workspace), expected = { ...base };
        lock.current = true; setBusy(true); setError(''); setNotice('正在保存，尚未收到确认。');
        try {
            const result = await save(request, expected);
            if (!same(start, capturedScope)) return;
            const w = result?.workspace as SelfWorkspace | undefined, a = result?.self as Self | undefined;
            if (!w || !a || w.id !== workspace.id || w.selfId !== actor.id || a.id !== actor.id || w.version !== expected.workspaceVersion + 1 || a.version !== expected.selfVersion + 1 || (a.lifecycleVersion ?? 0) !== (actor.lifecycleVersion ?? 0) || authorityOf(w) !== capturedAuthority || signature(fields(w)) !== signature(request)) throw Error('保存回执与这次输入或版本不一致，暂未确认。请先读取已保存版本。');
            setValue(fields(w)); setSavedSignature(signature(fields(w))); setBase({ workspaceVersion: w.version, selfVersion: a.version }); setUncertain(false); setRemote(null); setNotice(`已确认保存为第${w.version}版。聊天原话与个人资料授权未改，尚未发送消息。`); notify?.('分身的想法与背景已保存。');
        } catch (e) {
            if (!same(start, capturedScope)) return;
            setUncertain(true); setNotice(''); setError(`${(e as Error).message || '本次保存未能确认。'} 输入仍保留。请先读取已保存版本，不会自动重发。`);
        } finally { if (same(start, capturedScope)) { lock.current = false; setBusy(false); } }
    };
    const readSaved = async () => {
        if (lock.current || reading || !validScope) return;
        const start = ++ticket.current, capturedScope = scope; lock.current = true; setReading(true); setError('');
        try {
            const fresh = reload ? await reload() : live.current.world;
            if (!same(start, capturedScope)) return;
            if (fresh.ownerKey !== world.ownerKey || fresh.generation !== world.generation) throw Error('账户或资料代际已改变，未载入旧范围内容。');
            const a = fresh.selves.find(x => x.id === actor.id && !x.trashedAt && (x.lifecycleVersion ?? 0) === (actor.lifecycleVersion ?? 0)), w = fresh.workspaces?.find(x => x.id === workspace.id && x.selfId === actor.id);
            if (!a || !w) throw Error('这个分身或资料库的范围已变化，原输入未提交。');
            setRemote({ workspace: w, actor: a, freshness: reload ? 'server' : 'page' }); setNotice(reload ? '已读取服务器版本，尚未替换本页编辑。请在下方核对。' : '以下只是本页最近取得的版本，未重新请求服务器；刷新后可核对最新状态。');
        } catch (e) { if (same(start, capturedScope)) setError((e as Error).message); }
        finally { if (same(start, capturedScope)) { lock.current = false; setReading(false); } }
    };
    const adoptSaved = () => {
        if (!remote || editingDisabled || remote.freshness !== 'server' || authorityOf(remote.workspace) !== originalAuthority.current) return;
        setValue(fields(remote.workspace)); setSavedSignature(signature(fields(remote.workspace))); setBase({ workspaceVersion: remote.workspace.version, selfVersion: remote.actor.version }); setUncertain(false); setRemote(null); setError(''); setNotice('已采用刚读取的保存版本，替换了本页未提交编辑。没有发送消息或再次保存。');
    };
    const useReviewedBase = () => {
        if (!remote || editingDisabled || remote.freshness !== 'server' || authorityOf(remote.workspace) !== originalAuthority.current) return;
        setBase({ workspaceVersion: remote.workspace.version, selfVersion: remote.actor.version }); setSavedSignature(signature(fields(remote.workspace))); setUncertain(false); setRemote(null); setError(''); setNotice('已按刚读取的版本重新建立编辑基线，保留本页文字。仍需本人点击保存；服务器会再次检查版本。');
    };
    if (!validScope) return <section className="workspace-background"><p className="st-error" role="alert">分身或账户范围已变化，旧编辑没有提交。请重新打开当前分身的想法与背景。</p></section>;
    const profile = workspace.profileSnapshot;
    return <section className="workspace-background" aria-label={`${actor.name}的想法与背景`}>
        <header className="wb-intro"><p>只属于{actor.name}</p><h3>它为什么在这里陪你？</h3><p>留下一点希望它了解的背景，也可以只说“还没决定”。这里的说明会帮助后续交流，不会自动变成任务或本人经历。</p></header>
        <section className="wb-profile" aria-label="当前个人资料授权"><div><strong>当前使用的个人资料</strong><p>{profile ? `${profile.label} · 本人已授权第${workspace.profileVersion}版` : '未关联个人资料。可以直接聊天，以后再选择。'}</p></div><button type="button" className="st-btn" onClick={onProfiles}>查看或更改个人资料授权</button>{profile && <details><summary>查看这份授权快照</summary><p>{profile.about || '未填写额外介绍。'}</p><dl><dt>身份</dt><dd>{profile.roles.join('、') || '未填写'}</dd><dt>已有条件</dt><dd>{profile.strengths.join('、') || '未填写'}</dd><dt>本人限制</dt><dd>{profile.constraints.join('、') || '未填写'}</dd></dl><small>这里只读展示，未复制为永久独立条件。完整原件及文件仍在个人资料库。</small></details>}</section>
        {authorityChanged && <p className="st-warning" role="alert">个人资料授权已变化。这份编辑未自动沿用到新授权；请先保留需要的文字，再重新打开核对。</p>}
        {versionChanged && !authorityChanged && <p className="st-warning" role="status">页面已取得较新保存版本。原编辑保留；请读取并比较后，再决定采用哪一份。</p>}
        {error && <p className="st-error" role="alert">{error}</p>}{notice && <p className="wb-status" role="status">{notice}</p>}
        <form onSubmit={submit} data-unsaved={dirty || busy || uncertain ? 'true' : undefined} aria-label="编辑这个分身的想法与背景"><fieldset disabled={editingDisabled}>
            <legend>想做的事情与想要突破的点</legend>
            <label className="wb-field"><span>希望这个分身帮你什么？</span><textarea rows={2} maxLength={500} value={value.purpose} onChange={e => change({ purpose: e.target.value })} placeholder="例如：比较申请方向，先不替我作决定。"/><small>一句话就可以，最多500字。用途随时可改。</small></label>
            <fieldset className="wb-options"><legend>从哪里开始（可不选，也可多选）</legend><div>{[...new Set([...SITUATION_CHOICES, ...value.situationTags])].map(tag => <button type="button" key={tag} aria-pressed={value.situationTags.includes(tag)} onClick={() => change({ situationTags: value.situationTags.includes(tag) ? value.situationTags.filter(x => x !== tag) : value.situationTags.length < 12 ? [...value.situationTags, tag] : value.situationTags })}>{tag}</button>)}</div></fieldset>
            <label className="wb-field"><span>下面的说明是什么性质？</span><select value={value.situationKind} onChange={e => change({ situationKind: e.target.value as Fields['situationKind'] })}>{Object.entries(kindNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select><small>考虑不等于决定，构想也不是本人已经经历的事。混合内容请在原话中分别说明。</small></label>
            <label className="wb-field"><span>还有哪些背景、想法或限制？</span><textarea rows={6} maxLength={4000} value={value.situationText} onChange={e => change({ situationText: e.target.value })} placeholder="选项不是全部。可以自由写想试什么、目前卡在哪里、明确不想做什么；也可以留空。"/><small>完整保留你的否定与尚未决定的部分，最多4000字；不会改写以前的聊天。</small></label>
            {workspace.autoResearch && <p className="wb-research-note">这个分身此前已开启公开主题收集。修改背景或选项后，原有设置可能触发公开主题查找；仅使用你已确认的公开主题或关键词，不把这里的私人原话发送到网上。</p>}
            <div className="wb-actions"><button type="submit" className="st-btn primary" disabled={editingDisabled || !dirty || uncertain || authorityChanged || !value.purpose.trim()}>{busy ? '正在保存…' : '保存这个分身的背景'}</button><button type="button" className="st-btn" onClick={onChat} disabled={busy}>回到原聊天</button></div>
        </fieldset></form>
        <section className="wb-reconcile"><div><strong>编辑与保存版本分开</strong><p>本页编辑基于背景第{base.workspaceVersion}版。未收到确认时，不会先显示“已保存”。</p></div><button type="button" className="st-btn" disabled={busy || reading || authorityChanged} onClick={readSaved}>{reading ? '正在读取…' : reload ? '读取已保存版本（保留本页编辑）' : '查看本页已取得的保存版本'}</button></section>
        {remote && <section className="wb-remote" aria-label="刚读取的保存版本"><h4>{remote.freshness === 'server' ? '刚从服务器读到' : '本页此前读到'}：背景第{remote.workspace.version}版</h4><dl><dt>用途</dt><dd>{remote.workspace.purpose}</dd><dt>性质</dt><dd>{kindNames[remote.workspace.situationKind]}</dd><dt>开始选项</dt><dd>{remote.workspace.situationTags.join('、') || '未选择'}</dd><dt>完整背景</dt><dd className="wb-prewrap">{remote.workspace.situationText || '未填写'}</dd></dl>{remote.freshness === 'server' && authorityOf(remote.workspace) === originalAuthority.current ? <div className="wb-actions"><button className="st-btn" type="button" disabled={editingDisabled} onClick={adoptSaved}>采用此保存版本，替换本页编辑</button><button className="st-btn" type="button" disabled={editingDisabled} onClick={useReviewedBase}>以此版本为基准，保留本页编辑</button></div> : <p>未自动替换本页输入。请先重新核对资料授权及最新服务器状态。</p>}</section>}
    </section>;
}
