'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudioWorld } from '../lib/studio-types';
import type { Self } from '../lib/world-types';
import type { CapabilityLibrary, CapabilityPackage } from '../lib/capability-types';
import { CAPABILITY_DEPENDENCIES } from '../lib/capability-types';
import type { SkillImportInput, SkillImportPreview, SkillLibraryEntry } from '../lib/skill-library-types';
import { skillLibraryPackageId } from '../lib/skill-library-types';
import { previewSkillImport } from '../lib/skill-import';
import { availableCapabilityEntries, useCapabilityRecovery, type CapabilityFocus } from './capability-workspace';
import './skill-library-workspace.css';

type Request = (path: string, body?: unknown, method?: string) => Promise<any>;
type Mutation = (path: string, body: Record<string, unknown>, method?: string) => Promise<any>;
type Props = { world: StudioWorld; actor: Self | null; request: Request; mutation: Mutation; onUse: (focus: CapabilityFocus) => void; onCreator: (packageId?: string) => void };
const MAX_BYTES = 1024 * 1024;
const emptyInput = (): SkillImportInput => ({ files: [], sourceUrl: '', sourceRevision: '', originalAuthor: '', licenseLabel: '' });
const scopeOf = ({ world, actor }: Props) => `${world.ownerKey}:${world.generation}:${actor?.id ?? 'none'}:${actor?.lifecycleVersion ?? 0}:${world.workspaces?.find(w => w.selfId === actor?.id)?.profileContextVersion ?? 0}`;
const safeURL = (value: string) => { try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) ? u.href : null; } catch { return null; } };
const message = (e: unknown) => e instanceof Error ? e.message : '未能完成，请核对输入后再试。';
const licenseFile = (name: string) => /^(?:LICENSE|LICENCE|NOTICE|COPYING)$/i.test(name);
async function contentHash(content: unknown) { const value = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(content))); return Array.from(new Uint8Array(value), b => b.toString(16).padStart(2, '0')).join(''); }

/** A scope change remounts all text, confirmations and operation recovery. */
export function SkillLibraryWorkspace(props: Props) { return <SkillLibrarySession key={scopeOf(props)} {...props} />; }

export function SkillLibrarySession(props: Props) {
    const { world, actor, request, mutation, onUse, onCreator } = props;
    const scope = scopeOf(props), epoch = useRef({ key: scope, value: 0 });
    if (epoch.current.key !== scope) epoch.current = { key: scope, value: epoch.current.value + 1 };
    const renderEpoch = epoch.current.value, alive = useRef(true), lock = useRef(false), listLease = useRef(0), previewLease = useRef(0), fileLease = useRef(0);
    const [tab, setTab] = useState<'library' | 'import'>('library'), [entries, setEntries] = useState<SkillLibraryEntry[] | null>(null), [selected, setSelected] = useState<SkillLibraryEntry | null>(null);
    const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [writing, setWriting] = useState(false), [reading, setReading] = useState(false), [reviewed, setReviewed] = useState(false), [rights, setRights] = useState(false), [uncertain, setUncertain] = useState(false);
    const [input, setInput] = useState<SkillImportInput>(emptyInput), [pasted, setPasted] = useState(''), [preview, setPreview] = useState<SkillImportPreview | null>(null), [previewSignature, setPreviewSignature] = useState(''), [dirty, setDirty] = useState(false);
    const [installed, setInstalled] = useState<CapabilityFocus | null>(null), [created, setCreated] = useState<CapabilityPackage | null>(null);
    const current = (e: number) => alive.current && epoch.current.value === e;
    useEffect(() => { alive.current = true; return () => { alive.current = false; listLease.current++; previewLease.current++; fileLease.current++; }; }, []);
    const load = useCallback(async () => {
        const e = epoch.current.value, n = ++listLease.current;
        try { const value = await request('/api/capabilities/skill-library'); if (!current(e) || n !== listLease.current) return; if (!Array.isArray(value.entries)) throw Error('方法目录返回不完整，请重新读取。'); setEntries(value.entries); setError(''); }
        catch (x) { if (current(e) && n === listLease.current) setError(message(x)); }
    }, [request, scope]);
    useEffect(() => { void load(); }, [load]);

    const acceptInstalled = (value: any, expected?: SkillLibraryEntry) => {
        const p = value.package, r = value.release, b = value.binding, g = value.grant;
        if (!actor || !p?.id || !r?.id || !g?.id || !b?.enabled || b.selfId !== actor.id || b.packageId !== p.id || b.releaseId !== r.id || b.grantId !== g.id || g.packageId !== p.id || g.releaseId !== r.id || !p.releases?.some((x: any) => x.id === r.id)) throw Error('没有收到与当前分身、方法和版本一致的接入确认，请先核对原操作。');
        const entry = expected ?? entries?.find(x => skillLibraryPackageId(x) === p.id);
        if (!entry || p.id !== skillLibraryPackageId(entry) || r.hash !== entry.contentHash || !p.releases.some((x: any) => x.id === r.id && x.hash === entry.contentHash)) throw Error('接入回执与所选方法的固定版本不一致，请先核对原操作。');
        setInstalled({ packageId: p.id, releaseId: r.id }); setReviewed(false); setUncertain(false); setNotice('方法已加入私密能力库，并接入当前分身。下一步回聊天选择包内一项方法；没有发送消息或调用AI。');
    };
    const acceptImported = async (value: any, expectedHash?: string) => {
        const e = epoch.current.value;
        if (!value.package?.id || !value.package.content || !Array.isArray(value.package.content.methods) || !Array.isArray(value.package.releases) || value.package.releases.length || value.package.marketDelivery) throw Error('没有收到完整的私密草稿确认，请先核对原操作。');
        const expected = expectedHash ?? (previewSignature === signatureRef.current ? preview?.contentHash : undefined);
        if (expected && await contentHash(value.package.content) !== expected) throw Error('草稿回执与刚才预览的完整原文、作者或许可不一致，请保留输入并核对原操作。');
        if (!current(e)) return;
        setCreated(value.package); setDirty(false); setUncertain(false); setNotice('已保存为私密草稿。原作者与来源保留；还需要查看并调整，没有发布、上架、接入分身或调用AI。');
    };
    const recovery = useCapabilityRecovery(world, request, load, async value => {
        if (!current(renderEpoch)) throw Error('分身范围已改变，请回原范围核对操作。');
        if (value.binding) acceptInstalled(value); else await acceptImported(value);
    }, `skill-library:${actor?.id ?? 'none'}:${actor?.lifecycleVersion ?? 0}:${world.workspaces?.find(w => w.selfId === actor?.id)?.profileContextVersion ?? 0}`);
    const locked = busy || reading || !!recovery.pending || uncertain;
    const captureUnknown = (x: any) => {
        const p = x?.capabilityOperation;
        if (p?.generation === world.generation && /^[\w-]{8,100}$/.test(p.operationId ?? '') && /^[a-f0-9]{64}$/.test(p.requestHash ?? '')) recovery.capture({ capabilityOperation: { generation: p.generation, operationId: p.operationId, requestHash: p.requestHash } }, undefined as any);
        else setUncertain(true);
    };
    const act = async (fn: (write: Mutation) => Promise<void>) => {
        if (lock.current || recovery.pending || uncertain || reading) return;
        const e = epoch.current.value; lock.current = true; setBusy(true); setError(''); setNotice('');
        let writeAttempted = false;
        const write: Mutation = async (path, body, method) => { writeAttempted = true; setWriting(true); return mutation(path, body, method); };
        try { await fn(write); }
        catch (x) { if (current(e)) { const status = (x as any)?.status; if ((x as any)?.capabilityOperation) captureUnknown(x); else if (writeAttempted && (!Number.isInteger(status) || status >= 500)) setUncertain(true); setError(message(x)); } }
        finally { if (current(e)) { lock.current = false; setBusy(false); setWriting(false); } }
    };
    const install = async () => {
        if (!selected || !actor || !reviewed) return;
        const e = epoch.current.value, entry = selected, sid = actor.id;
        await act(async write => {
            const library: CapabilityLibrary = await request('/api/capabilities'); if (!current(e)) return;
            const binding = library.bindings.find(b => b.selfId === sid && b.packageId === skillLibraryPackageId(entry));
            const result = await write('/api/capabilities/skill-library/install', { selfId: sid, entryId: entry.id, revision: entry.revision, contentHash: entry.contentHash, reviewed: true, baseBindingVersion: binding?.version ?? 0 });
            if (!current(e)) return;
            try { acceptInstalled(result, entry); } catch (x) { captureUnknown({ capabilityOperation: result.capabilityReceipt }); throw x; }
        });
    };
    const useInstalled = async () => {
        if (!installed || !actor || lock.current || recovery.pending || uncertain) return;
        const e = epoch.current.value, focus = installed; lock.current = true; setBusy(true); setError('');
        try { const library: CapabilityLibrary = await request('/api/capabilities'); if (!current(e)) return; if (!availableCapabilityEntries(library, actor.id).some(x => x.pack.id === focus.packageId && x.release.id === focus.releaseId)) { setInstalled(null); throw Error('当前分身的授权或版本已改变，请先重新核对接入。'); } onUse(focus); }
        catch (x) { if (current(e)) setError(message(x)); }
        finally { if (current(e)) { lock.current = false; setBusy(false); } }
    };
    const combinedInput: SkillImportInput = { ...input, files: [...input.files, ...(pasted.trim() ? [{ path: 'SKILL.md', text: pasted }] : [])] };
    const signature = JSON.stringify(combinedInput), signatureRef = useRef(signature); signatureRef.current = signature;
    const changeInput = (patch: Partial<SkillImportInput>) => { previewLease.current++; setInput(v => ({ ...v, ...patch })); setPreview(null); setPreviewSignature(''); setRights(false); setCreated(null); setDirty(true); setError(''); };
    const readFiles = async (files: File[]) => {
        if (locked || !files.length) return;
        const e = epoch.current.value, n = ++fileLease.current;
        if (files.some(f => !/\.(md|txt)$/i.test(f.name) && !licenseFile(f.name))) { setError('只支持.md、.txt及LICENSE／LICENCE／NOTICE／COPYING文字文件；不读取ZIP、程序或其他二进制文件。'); return; }
        if (files.reduce((total, f) => total + f.size, 0) + new TextEncoder().encode(pasted).byteLength > MAX_BYTES) { setError('所选文字合计超过1MiB，未读取；请减少文件，不会自动截断。'); return; }
        setReading(true); setError('');
        try { const read = await Promise.all(files.map(async f => ({ path: (f as any).webkitRelativePath || f.name, text: await f.text() }))); if (!current(e) || n !== fileLease.current) return; changeInput({ files: read }); }
        catch (x) { if (current(e) && n === fileLease.current) setError('文件读取失败：' + message(x)); }
        finally { if (current(e) && n === fileLease.current) setReading(false); }
    };
    const makePreview = async () => {
        if (locked || lock.current) return;
        const e = epoch.current.value, n = ++previewLease.current, original = signature;
        if (new TextEncoder().encode(combinedInput.files.map(f => f.text).join('')).byteLength > MAX_BYTES) { setError('文字合计超过1MiB，请减少内容；没有截断或保存。'); return; }
        setBusy(true); setError('');
        try { const value = await previewSkillImport(combinedInput); if (!current(e) || n !== previewLease.current || signatureRef.current !== original) return; setPreview(value); setPreviewSignature(original); setRights(false); }
        catch (x) { if (current(e) && n === previewLease.current) { setPreview(null); setError(message(x)); } }
        finally { if (current(e) && n === previewLease.current) setBusy(false); }
    };
    const saveImport = async () => {
        if (!preview || !rights || preview.blocked || preview.missing.length || previewSignature !== signature) return;
        const e = epoch.current.value, sent = combinedInput;
        const expectedHash = preview.contentHash;
        await act(async write => { const result = await write('/api/capabilities/skill-import', { input: sent, reviewed: true, rightsConfirmed: true }); if (!current(e)) return; try { await acceptImported(result, expectedHash); } catch (x) { captureUnknown({ capabilityOperation: result.capabilityReceipt }); throw x; } });
    };
    const selectEntry = (entry: SkillLibraryEntry) => { if (locked) return; setSelected(entry); setReviewed(false); setInstalled(null); setNotice(''); setError(''); };
    const switchTab = (next: 'library' | 'import') => { if (next === tab || locked) return; setTab(next); setError(''); setNotice(''); };

    return <div className="sl-workspace" role="region" aria-label="现成Skill与导入" data-unsaved={dirty || reading || writing || recovery.pending || uncertain ? 'true' : undefined}>
        <nav className="sl-tabs" aria-label="Skill来源"><button type="button" aria-pressed={tab === 'library'} disabled={locked} onClick={() => switchTab('library')}>现成方法</button><button type="button" aria-pressed={tab === 'import'} disabled={locked} onClick={() => switchTab('import')}>导入外部Skill</button></nav>
        {recovery.view}{uncertain && <p className="sl-warning" role="status">保存结果未确认，当前表单已锁定，没有重复提交。请先保留本页并核对账户记录；当前没有可用的原操作标识，刷新不代表保存失败。</p>}
        {(error || notice) && <p className="sl-notice" role={error ? 'alert' : 'status'}>{error || notice}</p>}
        {tab === 'library' && <section aria-label="现成Skill目录"><details className="sl-guide"><summary>来源与使用范围</summary><p>先了解来源和范围，再把方法带给自己的分身。外部作者仍是原作者；你管理自己的配置和改编。</p><p>这里是附有来源和许可的免费文字方法，与创作者商品分开。添加只授权当前分身；不会更改身份、记忆、其他分身或自动执行。</p></details>
            {!entries && !error && <p role="status">正在读取方法目录…</p>}{!entries && error && <button type="button" className="st-btn" disabled={locked} onClick={() => void load()}>重新读取方法目录</button>}
            <div className="sl-list">{entries?.map(entry => <article className="sl-entry" key={entry.id}><div><small>{entry.category} · 免费文字方法</small><h3>{entry.name}</h3><p>{entry.description}</p><p className="sl-author">原作者／方法来源：{entry.creatorName}</p><div className="sl-method-names">{entry.methods.map(m => <span key={m.id}>{m.name}</span>)}</div></div><button type="button" className="st-btn" disabled={locked} onClick={() => selectEntry(entry)}>查看方法与许可</button></article>)}</div>
            {entries && !entries.length && <p className="sl-empty">暂时没有可添加的方法。可选择“导入外部Skill”，先预览你有权使用的文字原件。</p>}
            {selected && <section className="sl-detail" aria-label="现成Skill详情"><h3>{selected.name}</h3><p>{selected.description}</p><dl><div><dt>原作者／方法来源</dt><dd>{selected.creatorName}</dd></div><div><dt>来源版本</dt><dd>{selected.revision}</dd></div><div><dt>来源</dt><dd>{safeURL(selected.sourceUrl) ? <a href={safeURL(selected.sourceUrl)!} target="_blank" rel="noopener noreferrer">{selected.sourceUrl}</a> : selected.sourceUrl}</dd></div><div><dt>原许可</dt><dd>{selected.license}</dd></div></dl><p className="sl-license">{selected.rightsNotice}</p><h4>包含的方法</h4>{selected.methods.map(m => <p key={m.id}><b>{m.name}：</b>{m.description}</p>)}<details className="sl-guide"><summary>使用范围</summary><p>{selected.limits}</p><p>只通过现有AI对话和你本轮明确选择的文字使用。添加方法不会接通联网、图片、音视频、日历或定时任务，不会冒充作者本人在线。</p></details><p className="sl-target">接入当前分身：<strong>{actor?.name ?? '请先选择或建立分身'}</strong></p><label className="sl-check"><input type="checkbox" checked={reviewed} disabled={locked || !actor} onChange={e => setReviewed(e.target.checked)} /><span>我已核对来源、许可和当前分身，按此范围使用</span></label><button type="button" className="st-btn primary" disabled={locked || !actor || !reviewed} onClick={install}>添加并接入当前分身</button></section>}
            {installed && <section className="sl-saved" aria-label="方法已接入"><h3>已接入{actor?.name}</h3><p>回原聊天选择一项方法，再添加这次的问题和材料。此处没有发送任何消息。</p><button type="button" className="st-btn primary" disabled={locked} onClick={useInstalled}>回聊天选择一项方法</button></section>}
        </section>}
        {tab === 'import' && <section className="sl-import" aria-label="外部Skill导入"><p>选择SKILL.md和引用的文字资料，或直接粘贴原文。</p><details className="sl-guide"><summary>哪些文件可以导入？</summary><p>多选SKILL.md与它引用的.md／.txt资料，或直接粘贴Skill原文。也支持没有扩展名的LICENSE、LICENCE、NOTICE、COPYING许可文字。只读取你选择的本地文字，不下载链接、不安装程序、不执行脚本；尚不支持ZIP或整仓库导入。</p><p>先了解来源和范围，再把方法带给自己的分身。外部作者仍是原作者；你管理自己的配置和改编。</p></details>
            <fieldset disabled={locked} className="sl-fields"><label className="sl-field"><span>Skill文字文件（可多选MD／TXT与许可文字）</span><input type="file" multiple accept=".md,.txt,text/markdown,text/plain" aria-label="选择SKILL.md和文字资料" onChange={async e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; await readFiles(files); }} /></label>{input.files.length > 0 && <div className="sl-files"><p>已读取：{input.files.map(f => f.path).join('、')}</p><button type="button" className="st-btn" onClick={() => changeInput({ files: [] })}>移除所选文件</button></div>}
                <label className="sl-field"><span>Skill原文（可直接粘贴SKILL.md）</span><textarea rows={9} value={pasted} onChange={e => { previewLease.current++; setPasted(e.target.value); setPreview(null); setPreviewSignature(''); setRights(false); setCreated(null); setDirty(true); }} /></label><p className="sl-muted">已有SKILL.md文件时无需重复粘贴。文件名和引用路径须对应；预览会列出缺项。全部文字最多1MiB，单份原文上限由预览校验，不会自动截断。</p>
                {([['sourceUrl', '来源网址（仅记录，不读取网页）', 1800], ['sourceRevision', '来源版本或提交编号', 100], ['originalAuthor', '原作者或机构', 80], ['licenseLabel', '原许可名称', 120]] as const).map(([key, label, maxLength]) => <label className="sl-field" key={key}><span>{label}</span><input value={input[key]} maxLength={maxLength} onChange={e => changeInput({ [key]: e.target.value })} /></label>)}
                <button type="button" className="st-btn primary" disabled={!combinedInput.files.length || locked} onClick={makePreview}>预览方法、原文与缺项</button>
            </fieldset>
            {reading && <p role="status">正在读取所选文字…</p>}
            {preview && <section className="sl-preview" aria-label="Skill导入预览"><h3>{preview.content.name}</h3><p>{preview.content.description}</p><p>原作者：{preview.content.creatorName}。这是外部方法的私密副本，不表示你是原作者。</p><details open><summary>来源与完整许可</summary><p className="sl-original">{preview.content.license}</p><p>来源：{input.sourceUrl || '未填写'} · 版本：{input.sourceRevision || '未填写'}</p><p>所选文件：{preview.fileNames.join('、')}</p></details>
                <h4>预览方法与工具依赖</h4>{preview.content.methods.map(m => <article key={m.id}><h5>{m.name}</h5><p>适用：{m.appliesTo}</p><p>需要：{m.inputs}</p><ol>{m.steps.map((step, i) => <li key={i}>{step}</li>)}</ol><p>交付：{m.output}</p><p>限制：{m.limits}</p><p>工具：{m.dependencies.map(d => `${CAPABILITY_DEPENDENCIES[d].label}（${CAPABILITY_DEPENDENCIES[d].available ? '已有路径' : '未接通'}）`).join('、')}</p></article>)}
                {preview.warnings.length > 0 && <div className="sl-warning"><h4>需要核对</h4><ul>{preview.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}{(preview.blocked || preview.missing.length > 0) && <div className="sl-warning" role="status"><h4>请先补全或调整，再导入</h4><ul>{preview.missing.map((m, i) => <li key={i}>{m}</li>)}</ul><p>当前不能保存为可用草稿。请补齐引用文字，或自己将方法改成当前工具能执行的文字版，再重新预览。</p></div>}
                <h4>逐份核对完整原文</h4>{preview.content.sources.map(source => <details key={source.id}><summary>{source.title} · {source.text.length}字</summary><p className="sl-original">{source.text || '只有链接，未读取正文。'}</p></details>)}
                <label className="sl-check"><input type="checkbox" checked={rights} disabled={locked} onChange={e => setRights(e.target.checked)} /><span>我有权制作这份私密副本，已核对所选原文及许可</span></label><p className="sl-muted">此确认不代表平台已核验，也不自动允许改编、公开分发或转售。以后发布或销售仍需分别遵守原许可和署名要求。</p><button type="button" className="st-btn primary" disabled={locked || !rights || preview.blocked || preview.missing.length > 0 || previewSignature !== signature} onClick={saveImport}>保存为私密草稿</button>
            </section>}
            {created && <section className="sl-saved" aria-label="已保存导入草稿"><h3>{created.content.name}</h3><p>私密草稿已保存。继续查看并调整，再试用；没有自动发布或接入分身。</p><button type="button" className="st-btn primary" disabled={locked} onClick={() => onCreator(created.id)}>查看并调整</button></section>}
            <p className="sl-muted">未提交原文仅保留在当前页面。离开或刷新可能丢失；操作恢复只保留编号与指纹，不保存原文。</p>
        </section>}
    </div>;
}
