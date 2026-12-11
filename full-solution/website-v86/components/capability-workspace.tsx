'use client';
import {CapabilityFieldOrigins} from './capability-attribution';
import {CapabilityDelivery} from './capability-delivery';
import {AuthorWorkbench} from './author-workbench';
import {canApplyAuthorCorrection} from '../lib/author-correction';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import type { StudioWorld, ProfileDocument } from '../lib/studio-types';
import type { Self } from '../lib/world-types';
import type { CapabilityContent, CapabilityLibrary, CapabilityPackage, CapabilityMethod, CapabilitySelection, CapabilitySource, CapabilityBinding, CapabilityMarketOrigin } from '../lib/capability-types';
import { CAPABILITY_DEPENDENCIES, CAPABILITY_KINDS } from '../lib/capability-types';
import { SKILL_CATALOG } from '../lib/studio-types';
import type { SelfWorkspace } from '../lib/studio-types';
import { portableCapabilityFiles } from '../lib/capability-portable';
import { createCapabilityMerge, checkCapabilityMerge, CAPABILITY_MERGE_LABELS, CAPABILITY_MERGE_TEXT_LIMITS } from '../lib/capability-merge';
import type { CapabilityMergePreview, CapabilityMergeField } from '../lib/capability-merge';
import { useCreatorDraftRecovery } from './creator-draft-recovery';
import './capability-workspace.css';
import './skill-library-workspace.css';
type Request = (path: string, body?: unknown, method?: string) => Promise<any>;
type Mutation = (path: string, body: Record<string, unknown>, method?: string) => Promise<any>;
const uid = () => crypto.randomUUID();
async function savePortable(content: CapabilityContent, marketOrigin?: CapabilityMarketOrigin) { const { zipSync, strToU8 } = await import('fflate'); const bytes = zipSync(Object.fromEntries(Object.entries(portableCapabilityFiles(content, marketOrigin)).map(([k, v]) => [k, strToU8(v)]))); const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' })); const a = document.createElement('a'); a.href = url; a.download = content.name + '-Skill迁移稿.zip'; a.click(); URL.revokeObjectURL(url); }
async function saveClaudeCodeSkill(bundle: { content: CapabilityContent; contentHash?: string; marketOrigin?: CapabilityMarketOrigin }, version: number) { const [{ zipSync, strToU8 }, { claudeCodeSkillFiles }] = await Promise.all([import('fflate'), import('../lib/claude-code-skill')]); const files = await claudeCodeSkillFiles(bundle.content, { version, ...(bundle.contentHash ? { contentHash: bundle.contentHash } : {}), ...(bundle.marketOrigin ? { marketOrigin: bundle.marketOrigin } : {}) }); const bytes = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))); const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' })); const a = document.createElement('a'); a.href = url; a.download = bundle.content.name + '-ClaudeCode-Skill-v' + version + '.zip'; a.click(); URL.revokeObjectURL(url); }
const money = (n: number) => n ? '¥' + n.toLocaleString() : '免费';
async function digest(text: string) { const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, '0')).join(''); }
export function saveCapabilityFile(value: unknown, name: string) { const url = URL.createObjectURL(new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type: typeof value === 'string' ? 'text/plain;charset=utf-8' : 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url); }
function useLibrary(request: Request, revision: number) { const [data, setData] = useState<CapabilityLibrary | null>(null), [error, setError] = useState(''); const alive = useRef(true), lease = useRef(0); const load = async () => { const n = ++lease.current; try {
    const value = await request('/api/capabilities');
    if (alive.current && n === lease.current) {
        setData(value);
        setError('');
    }
}
catch (e) {
    if (alive.current && n === lease.current)
        setError((e as Error).message);
} }; useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; lease.current++; }; }, [revision, request]); return { data, error, load }; }
export function useCapabilityRecovery(world: StudioWorld, request: Request, reload: () => Promise<void>, onRecovered?: (value: any) => void | Promise<void>, namespace = 'creator', receiptPrefix = '/api/capabilities/operations/') {
    const key = `studio:capability-pending:appgprj_6ae6151636a48191ab10f6bab3298873:${world.ownerKey}:${world.generation}${namespace === 'creator' ? '' : ':' + namespace}`, [pending, setPending] = useState<any>(null), [note, setNote] = useState(''), [checking, setChecking] = useState(false), retry = useRef<null | (() => Promise<void>)>(null), alive = useRef(true);
    useEffect(() => { alive.current = true; try {
        const p = JSON.parse(sessionStorage.getItem(key) || 'null');
        if (p && p.expiresAt > Date.now() && p.expiresAt <= Date.now() + 86410000 && p.generation === world.generation && /^[\w-]{8,100}$/.test(p.operationId) && /^[a-f0-9]{64}$/.test(p.requestHash))
            setPending(p);
    }
    catch { } return () => { alive.current = false; }; }, [key]);
    const capture = (e: any, fn: () => Promise<void>) => { if (!e?.capabilityOperation)
        return; const value = { ...e.capabilityOperation, expiresAt: Date.now() + 86400000 }; retry.current = fn; setPending(value); try {
        sessionStorage.setItem(key, JSON.stringify(value));
    }
    catch { } };
    const clear = () => { setPending(null); retry.current = null; try {
        sessionStorage.removeItem(key);
    }
    catch { } };
    const check = async () => { if (!pending || checking)
        return; setChecking(true); try {
        const result = await request(receiptPrefix + pending.operationId);
        if (!alive.current)
            return;
        if (!result.found) {
            setNote('暂未查到原操作，不能据此断言未保存。表单保持锁定；本页可按同一操作重试，刷新后不会自动重发。');
            return;
        }
        const receipt = result.capabilityReceipt;
        if (receipt?.generation !== pending.generation || receipt?.operationId !== pending.operationId || receipt?.requestHash !== pending.requestHash)
            throw Error('原操作回执与请求指纹不一致，未解锁或载入其他内容。');
        await onRecovered?.(result);
        clear();
        await reload();
        setNote('已通过只读回执核对原操作，没有重复创建或调用AI。');
    }
    catch (e) {
        if (alive.current)
            setNote((e as Error).message);
    }
    finally {
        if (alive.current)
            setChecking(false);
    } };
    return { pending, capture, view: (pending || note) ? <section className="cp-notice" role="status"><p>{pending ? '保存结果暂未确认；原表单保留，请先核对，不要改成新请求。' : ''}{note}</p>{pending && <><button type="button" className="st-btn" disabled={checking} onClick={check}>核对原操作（只读）</button>{retry.current && <button type="button" className="st-btn" disabled={checking} onClick={async () => { setChecking(true); try {
            await retry.current!();
            if (alive.current) {
                clear();
                await reload();
                setNote('同一操作已确认，没有另建对象。');
            }
        }
        catch (e) {
            if (alive.current)
                setNote((e as Error).message);
        }
        finally {
            if (alive.current)
                setChecking(false);
        } }}>以原内容重试同一操作</button>}</>}</section> : null };
}
export type CapabilityFocus={packageId:string;releaseId:string};
export function availableCapabilityEntries(data:CapabilityLibrary,selfId:string){return (data.bindings??[]).filter(b=>b.selfId===selfId&&b.enabled).flatMap(binding=>{const pack=(data.packages??[]).find(p=>p.id===binding.packageId),release=pack?.releases.find(r=>r.id===binding.releaseId),grant=(data.grants??[]).find(g=>g.id===binding.grantId);return pack&&release&&grant&&grant.packageId===pack.id&&grant.releaseId===release.id&&(!pack.marketDelivery||pack.marketAccess?.active===true)&&(!grant.expiresAt||grant.expiresAt>new Date().toISOString())?[{binding,pack,release,grant}]:[];});}
export function CapabilityPicker({ world, actor, request, onSelect, onLibrary, onClose,preferredPackage,workspace,currentSkill,onBuiltin,onDirect,onManageBuiltIns }: {
    world:StudioWorld;actor:Self;request:Request;preferredPackage?:CapabilityFocus;
    workspace?:SelfWorkspace; currentSkill?:string; onBuiltin?:(id:string)=>void; onDirect?:()=>void; onManageBuiltIns?:()=>void;
    onSelect:(v:CapabilitySelection,label:string)=>void;onLibrary:()=>void;onClose:()=>void;
}) {
    const {data,error,load}=useLibrary(request,world.revision),[showAll,setShowAll]=useState(false);
    const root=useRef<HTMLElement>(null);
    useEffect(()=>{root.current?.focus({preventScroll:true});},[]);
    const focusKey=preferredPackage?preferredPackage.packageId+':'+preferredPackage.releaseId:'';
    useEffect(()=>{setShowAll(false);},[focusKey]);
    const builtinReady=!!workspace&&workspace.skills.some(id=>SKILL_CATALOG.some(method=>method.id===id&&method.available&&method.action==='talk')||(workspace.customSkills??[]).some(method=>method.id===id));
    const entries=data?availableCapabilityEntries(data,actor.id):[],focused=!!preferredPackage&&!showAll;
    const visible=focused?entries.filter(x=>x.pack.id===preferredPackage!.packageId&&x.release.id===preferredPackage!.releaseId):entries;
    return <section ref={root} className="cp-picker" aria-label="这次怎么帮你" tabIndex={-1} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose();}}}><header><div><h3>{focused?'选择这个包的方法':'这次怎么帮你？'}</h3><p>选择一种方法后回输入框。不会自动发送文字、附件或调用AI。</p></div><button type="button" aria-label="关闭能力选择" onClick={onClose}>×</button></header>
      {!world.ai.configured&&<p className="cp-notice">AI尚未连接。选择只保留方法意向，当前发送仅记录原话。</p>}{workspace&&onBuiltin&&<section aria-label="内置与自定方法"><h4>当前分身的内置与自定方法</h4><label>选择已启用的方法<select aria-label="这轮希望分身怎样帮你" value={currentSkill??''} onChange={event=>{if(event.target.value&&workspace.skills.includes(event.target.value))onBuiltin(event.target.value);}}><option value="" disabled>选择一种已启用的方法…</option>{SKILL_CATALOG.filter(method=>method.available&&method.action==='talk').map(method=><option key={method.id} value={method.id} disabled={!workspace.skills.includes(method.id)}>{method.name}{!workspace.skills.includes(method.id)?'（未启用）':''}</option>)}{(workspace.customSkills??[]).map(method=><option key={method.id} value={method.id} disabled={!workspace.skills.includes(method.id)}>{method.name}{!workspace.skills.includes(method.id)?'（未启用）':''}</option>)}</select></label><p>未启用的方法需要先在这个分身的技能设置中添加。</p>{onManageBuiltIns&&<button type="button" className="st-btn" onClick={onManageBuiltIns}>管理这个分身的内置方法</button>}{onDirect&&<button type="button" className="st-btn" onClick={onDirect}>直接聊天，不指定方法</button>}</section>}<h4>已接入这个分身的能力包</h4>{error&&<p role="alert">{error}<button type="button" onClick={load}>重新读取</button></p>}{!data&&!error&&<p>正在核对当前分身可用的能力…</p>}
      {data&&focused&&!visible.length&&<p className="cp-notice" role="status">这个包或版本当前未获此分身授权、已停用或已失效。没有自动改选其他包；可先核对接入，也可以返回聊天。</p>}
      {data&&!focused&&!visible.length&&<p className="cp-notice">这里还没有已接入的能力包。{builtinReady?'上方已启用的内置与自定方法仍可使用；也可以直接聊天。':'可以直接聊天，或先启用需要的内置方法。'}</p>}
      {visible.map(({binding,pack,release})=><article key={binding.id}><h4>{release.content.name} <small>第{release.number}版 · {release.content.creatorName}{pack.marketDelivery?(pack.marketAccess?.requestLimit!==undefined?' · 试用使用权':' · 正式使用权'):''}</small></h4>{release.content.methods.map(method=><button key={method.id} type="button" className="cp-method-choice" onClick={()=>onSelect({bindingId:binding.id,skillId:method.id},release.content.creatorName+' · '+method.name)}><strong>{method.name}</strong><span>{method.description}</span><small><b>适用：</b>{method.appliesTo}</small><small><b>需提供：</b>{method.inputs}</small><small><b>得到：</b>{method.output}</small><small><b>限制：</b>{method.limits}</small><span className="cp-choice-action">选择这项方法 →</span></button>)}</article>)}
      <div className="cp-picker-actions">{focused&&<button className="st-btn" type="button" onClick={()=>setShowAll(true)}>查看全部已授权能力</button>}<button className="st-btn" type="button" onClick={onClose}>返回聊天，暂不选择</button><button className="st-btn" type="button" onClick={onLibrary}>发现、接入或管理能力包</button></div>
    </section>;
}
export function CapabilityLibraryPanel({ world, actor, request, mutation, onCreator, onUse, onSelfChange, onOpenSkillLibrary }: {
    world: StudioWorld;
    actor: Self | null;
    request: Request;
    mutation: Mutation;
    onCreator: () => void;
    onUse: (focus?:CapabilityFocus) => void;
    onSelfChange: (id: string) => void;
    onOpenSkillLibrary?: () => void;
}) {
    const { data, error, load } = useLibrary(request, world.revision), [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), lock = useRef(false);
    const useScope=`${world.ownerKey}:${world.generation}:${actor?.id??'none'}:${actor?.lifecycleVersion??0}:${world.workspaces?.find(w=>w.selfId===actor?.id)?.profileContextVersion??0}`,useEpoch=useRef({key:useScope,n:0}),useAlive=useRef(true);if(useEpoch.current.key!==useScope)useEpoch.current={key:useScope,n:useEpoch.current.n+1};
    useEffect(()=>{useAlive.current=true;return()=>{useAlive.current=false;};},[]);
    useEffect(() => { setNotice('');setBusy(false);lock.current=false; }, [useScope]);
    const useBound=async(focus:CapabilityFocus)=>{if(!actor||lock.current||recovery.pending)return;const e=useEpoch.current.n;setBusy(true);lock.current=true;try{const fresh:CapabilityLibrary=await request('/api/capabilities');if(!useAlive.current||useEpoch.current.n!==e)return;if(!availableCapabilityEntries(fresh,actor.id).some(x=>x.pack.id===focus.packageId&&x.release.id===focus.releaseId)){setNotice('这个包的当前授权或版本已经改变，没有改选其他方法。请先核对分身接入。');await load();return;}onUse(focus);}catch(x){if(useAlive.current&&useEpoch.current.n===e)setNotice((x as Error).message);}finally{if(useEpoch.current.n===e){lock.current=false;if(useAlive.current)setBusy(false);}}};
    const recovery = useCapabilityRecovery(world, request, load, () => setNotice(''));
    const act = async (fn: () => Promise<void>) => { if (lock.current || recovery.pending)
        return; lock.current = true; setBusy(true); setNotice(''); try {
        await fn();
        await load();
    }
    catch (e) {
        recovery.capture(e, fn);
        setNotice((e as Error).message);
    }
    finally {
        lock.current = false;
        setBusy(false);
    } };
    if (!data)
        return <div role="status">{error || '正在读取能力包…'}{error && <button type="button" onClick={load}>重新读取</button>}</div>;
    return <div className="cp-workspace" role="region" aria-label="发现与管理能力包" data-unsaved={recovery.pending ? 'true' : undefined}>{recovery.view}<fieldset className="cp-operation-fields" disabled={busy || !!recovery.pending}><details className="cp-guide"><summary>使用范围</summary><p>拥有能力包 ≠ 授权所有分身 ≠ 每轮都执行。接入后，在聊天「选择方法」选一项，也可明确说“用某老师的某方法”。</p><p>这里管理当前账户的能力包与分身授权。商品、订单和使用权请到「分身广场」或「我的已购／试用」查看；付款与结算是否可用，以服务端显示的实际状态为准。本站现有私密访问范围保持不变。</p></details>{onOpenSkillLibrary&&<div className="sl-entry-point" aria-label="现成Skill与导入入口"><button type="button" className="st-btn" disabled={busy||!!recovery.pending} onClick={onOpenSkillLibrary}>找一个方法</button><details className="cp-guide"><summary>来源与导入</summary><p>查看来源与许可后添加免费文字方法，或预览自己的SKILL.md和文字资料。</p></details></div>}{(error || notice) && <p role="status" className="cp-notice">{error || notice}</p>}<label className="cp-field"><span>授权给哪个分身</span><select aria-label="能力包授权的分身" value={actor?.id ?? ''} onChange={e => onSelfChange(e.target.value)}>{world.selves.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><div className="st-actions"><button className="st-btn" onClick={onCreator}>切换创作者模式，制作能力包</button><label className="st-btn">导入能力包<input type="file" accept="application/json,.json" hidden disabled={busy} onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f)
        return; if (f.size > 1024 * 1024) {
        setNotice('能力包导入上限1MiB，未读取。');
        return;
    } await act(async () => { await mutation('/api/capabilities/import', { bundle: JSON.parse(await f.text()) }); setNotice('已导入私密草稿。尚未运行，也没有授予工具权限；请在创作者模式检查后发布。'); }); }}/></label><button className="st-btn" disabled={busy} onClick={load}>更新列表</button></div>{data && !data.packages.some(p => p.releases.some(r => r.visibility === 'private')) && <div className="cp-empty"><h3>还没有发布的能力包</h3><p>先用创作者模式制作一份，或导入你有权使用的包。已有内置27项技能仍在原技能库，不需要购买。</p></div>}{data?.packages.map(pack => { const r = [...pack.releases].reverse().find(r => r.visibility === 'private'); if (!r)
        return null; const grants = data.grants.filter(g => g.packageId === pack.id && g.releaseId === r.id && (!g.expiresAt || g.expiresAt > new Date().toISOString())), grant = grants.find(g => g.mode !== 'trial') ?? grants[0], binding = data.bindings.find(b => b.selfId === actor?.id && b.packageId === pack.id); return <article className="cp-package" key={pack.id}><header><div><small>{r.content.creatorName} · 第{r.number}版</small><h3>{r.content.name}</h3></div><strong>{pack.marketDelivery?'已接入的商品能力':money(r.content.priceYen)}</strong></header><p>{r.content.description}</p><p><b>适合：</b>{r.content.audience}</p><div className="cp-method-chips">{r.content.methods.map(s => <span key={s.id}>{s.name}</span>)}</div><details><summary>用途、材料读取范围与限制</summary>{r.content.methods.map(s => <section key={s.id}><h4>{s.name}</h4><p>{s.appliesTo}</p><p>需要：{s.inputs}</p><p>输出：{s.output}</p><p>限制：{s.limits}</p></section>)}<p>创作者自检，不代表平台认证或创作者本人在线。</p>{r.content.sources.map(s => <p key={s.id}>{s.title} · {s.readStatus === 'provided_text' ? `仅保存并可供给${s.text.length}字` : '只有链接，未读取正文'}</p>)}</details><div className="cp-states"><span>拥有：{pack.marketDelivery?(pack.marketAccess?.active?'使用权当前有效':'使用权当前不可调用'):grant ? (grant.mode === 'trial' ? '试用中' : '已拥有') : '未接入'}</span><span>当前分身：{actor?.name ?? '请先选择分身'}</span><span>授权：{binding?.enabled ? `已启用${binding.releaseId === r.id ? '本版' : '旧版（未自动更新）'}` : '未启用'}</span></div><div className="st-actions">{!grant && !pack.marketDelivery && <><button type="button" className="st-btn" disabled={busy} onClick={() => act(async () => { await mutation(`/api/capabilities/packages/${pack.id}/acquire`, { releaseId: r.id, mode: 'trial' }); setNotice('24小时试用已登记，没有自动购买；还需要明确授权给分身。'); })}>先试用24小时</button>{!r.content.priceYen ? <button className="st-btn" disabled={busy} onClick={() => act(async () => { await mutation(`/api/capabilities/packages/${pack.id}/acquire`, { releaseId: r.id, mode: 'free' }); setNotice('已添加免费包；此版本没有自动授权，已有分身授权保持原样。'); })}>添加免费包</button> : <button className="st-btn" disabled title="收款与结算尚未接通">购买尚未开放</button>}</>}{grant && actor && <button className="st-btn primary" disabled={busy} onClick={() => act(async () => { await mutation('/api/capabilities/bindings', { selfId: actor.id, packageId: pack.id, releaseId: r.id, grantId: grant.id, baseVersion: binding?.version ?? 0, enabled: !(binding?.enabled && binding.releaseId === r.id) }); setNotice(binding?.enabled && binding.releaseId === r.id ? actor.name + '已停用此包；旧记录保留，后续不再主动装配，未完成结果不能继续写回。' : '已授权给' + actor.name + '，没有发送消息或更改理解。'); })}>{binding?.enabled && binding.releaseId === r.id ? '从这个分身停用' : `允许${actor.name}使用${binding?.enabled ? '本版' : ''}`}</button>}{binding?.enabled && <button type="button" className="st-btn" disabled={busy} onClick={()=>void useBound({packageId:pack.id,releaseId:binding.releaseId})}>选择这个包的方法</button>}{(!pack.marketDelivery||pack.marketDelivery.allowDownload)?<><button className="st-btn" disabled={busy} onClick={()=>act(async()=>saveCapabilityFile(await request(`/api/capabilities/packages/${pack.id}/export/${r.id}`),r.content.name+'-能力包.json'))}>导出此版本</button><button className="st-btn" disabled={busy} onClick={()=>act(async()=>{const bundle=await request(`/api/capabilities/packages/${pack.id}/export/${r.id}`);await savePortable(bundle.content,bundle.marketOrigin);})}>导出Skill迁移稿（外部未验证）</button><button className="st-btn" disabled={busy} onClick={()=>act(async()=>{const bundle=await request(`/api/capabilities/packages/${pack.id}/export/${r.id}`);await saveClaudeCodeSkill(bundle,r.number);})}>导出Claude Code整包Skill（未在客户端验证）</button></>:<p>此商品许可不含方法或受限资料下载；订单、有效期和试用次数在“我的已购／试用”查看。现有对话成果仍可回看。</p>}</div>{(!pack.marketDelivery||pack.marketDelivery.allowDownload)&&<CapabilityDelivery key={`${world.ownerKey}:${world.generation}:${pack.id}`} ownerKey={world.ownerKey} generation={world.generation} pack={pack} request={request} blocked={busy}/>}</article>; })}<details className="cp-compat"><summary>外部使用与基础能力说明</summary><p>JSON导出包含此包的方法、已确认保存的材料副本和许可；若你曾复制聊天摘录，这些摘录也在包内。不会另行读取其余聊天或身份资料。本网站导入已验证；Codex、WorkBuddy及其他平台未逐项测试，不能直接承诺兼容。</p>{Object.values(CAPABILITY_DEPENDENCIES).map(d => <p key={d.label}><b>{d.label}：</b>{d.available ? '可用，发送时核对依赖' : '尚未接通此方法路径'}。{d.reason}</p>)}</details></fieldset></div>;
}
const newMethod = (): CapabilityMethod => ({ id: uid(), name: '', description: '', appliesTo: '', inputs: '', steps: [''], output: '', limits: '', sourceIds: [], dependencies: ['conversation'], needsUserMaterial: false });
const newContent = (): CapabilityContent => ({ name: '', description: '', audience: '', creatorName: '', sharedSourceIds: [], sources: [], methods: [newMethod()], priceYen: 0, license: '仅按本包许可使用；不代表创作者本人实时在线，不得将案例写成使用者经历。' });
function Field({ label, children }: {
    label: string;
    children: React.ReactNode;
}) { return <label className="cp-field"><span>{label}</span>{children}</label>; }
export function CapabilityReviewPanel({ world, actor, pack, library, request, mutation, reload, onDirtyChange }: {
    world: StudioWorld; actor: Self | null; pack: CapabilityPackage; library: CapabilityLibrary;
    request: Request; mutation: Mutation; reload: () => Promise<void>; onDirtyChange: (dirty: boolean, pending: boolean) => void;
}) {
    const [runId, setRunId] = useState(''), [taskKind, setTaskKind] = useState<'trial' | 'new_task'>('trial');
    const [judgments, setJudgments] = useState<Record<'method' | 'facts' | 'feedback' | 'fit', 'pass' | 'needs_work' | 'not_checked'>>({ method: 'not_checked', facts: 'not_checked', feedback: 'not_checked', fit: 'not_checked' });
    const [issues, setIssues] = useState(''), [revisionNotes, setRevisionNotes] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
    const alive = useRef(true), lock = useRef(false);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    const clear = () => { setRunId(''); setIssues(''); setRevisionNotes(''); setJudgments({ method: 'not_checked', facts: 'not_checked', feedback: 'not_checked', fit: 'not_checked' }); };
    const recovery = useCapabilityRecovery(world, request, reload, value => { if (value.review) clear(); }, `review:${pack.id}:${actor?.id ?? "none"}`);
    const runs = world.runs.filter(r => r.selfId === actor?.id && r.status === 'completed' && r.capability?.packageId === pack.id);
    const run = runs.find(r => r.id === runId);
    const reviews = (library.reviews ?? []).filter(r => r.packageId === pack.id && r.selfId === actor?.id);
    const dirty = !!runId || !!issues || !!revisionNotes || Object.values(judgments).some(v => v !== 'not_checked');
    useEffect(() => { onDirtyChange(dirty, !!recovery.pending); }, [dirty, recovery.pending, onDirtyChange]);
    useEffect(() => () => onDirtyChange(false, false), [onDirtyChange]);
    const submit = async () => {
        if (!run?.capability || busy || lock.current || recovery.pending) return;
        const body = { selfId: run.selfId, runId: run.id, runVersion: run.version, packageId: pack.id,
            releaseId: run.capability.releaseId, releaseHash: run.capability.releaseHash, skillId: run.capability.skillId,
            taskKind, judgments, issues, revisionNotes };
        const save = async () => { await mutation('/api/capabilities/reviews', body); if (alive.current) { clear(); setNotice('复查记录已保存。它保留作者的判断，不代表平台认证，也不会修改原答复或授权。'); } };
        lock.current = true; setBusy(true); setNotice('');
        try { await save(); if (alive.current) await reload(); }
        catch (e) { if (alive.current) { recovery.capture(e, save); setNotice((e as Error).message); } }
        finally { lock.current = false; if (alive.current) setBusy(false); }
    };
    return <section className="cp-section cp-quality" aria-label="试用与新任务复查" data-unsaved={dirty || recovery.pending ? 'true' : undefined}>
        <h3>5 · 记录试用结果，用新任务复查</h3>
        <p>当前分身：{actor?.name ?? '未选择'}。这里只检查你自己账户中已保存的结果，不向外部创作者开放私聊。先记录一次试用，再用同版本、同一子能力的不同问题复查；保存不会调用AI。</p>
        {recovery.view}{notice && <p className="cp-notice" role="status">{notice}</p>}
        <fieldset className="cp-operation-fields" disabled={busy || !!recovery.pending}>
            <Field label="选择已完成的测试结果"><select value={runId} onChange={e => setRunId(e.target.value)}><option value="">请选择一条结果</option>{runs.map(r => <option key={r.id} value={r.id}>{r.capability!.label} · {new Date(r.createdAt).toLocaleString()} · {r.input.slice(0,60)}</option>)}</select></Field>
            {!runs.length && <p>当前最近记录中没有这项能力包的已完成结果。请先在本分身聊天中试用，收到并保存答复后回来；调用失败不算完成。</p>}
            {run && <details className="cp-review-result" open><summary>核对本次问题与原答复</summary><strong>原问题</strong><p>{run.input}</p><strong>已保存原答复</strong>{run.beats.map((b,i) => <p key={i}>{b.line}</p>)}<small>包内容指纹：{run.capability!.releaseHash} · 结果版本 {run.version}。完成记录不自动证明方法正确或provider真实。</small></details>}
            <Field label="这次检查属于"><select value={taskKind} onChange={e => setTaskKind(e.target.value as 'trial' | 'new_task')}><option value="trial">第一次试用／问题复查</option><option value="new_task">新任务复查（不同的完整问题）</option></select></Field>
            <div className="cp-quality-grid">{([['method','是否实际采用方法'],['facts','事实与来源是否准确'],['feedback','反馈是否具体可用'],['fit','是否保留使用者条件与限制']] as const).map(([key,label]) => <Field key={key} label={label}><select value={judgments[key]} onChange={e => setJudgments(v => ({ ...v, [key]: e.target.value }))}><option value="not_checked">尚未核查</option><option value="pass">本人检查通过</option><option value="needs_work">仍需修改</option></select></Field>)}</div>
            <Field label="发现的问题或判断依据"><textarea rows={3} maxLength={2000} value={issues} onChange={e => setIssues(e.target.value)}/></Field>
            <Field label="下次怎样修订或继续检查"><textarea rows={3} maxLength={2000} value={revisionNotes} onChange={e => setRevisionNotes(e.target.value)}/></Field>
            <button type="button" className="st-btn primary" disabled={!run || busy} onClick={submit}>{busy ? '正在保存复查…' : '保存本次复查记录'}</button>
        </fieldset>
        <div className="cp-review-history" aria-label="已保存的复查记录"><h4>已保存 {reviews.length} 条</h4>{reviews.map(r => <article key={r.id}><strong>{r.taskKind === 'new_task' ? '新任务复查' : '试用复查'} · {pack.releases.find(x => x.id === r.releaseId)?.content.methods.find(x => x.id === r.skillId)?.name ?? r.skillId}</strong><small>{new Date(r.createdAt).toLocaleString()} · 第{pack.releases.find(x => x.id === r.releaseId)?.number ?? "未知"}版 · {r.releaseHash.slice(0,12)} · 作者自行判断，非平台认证</small><details><summary>对应任务与版本</summary><p>结果ID：{r.runId} · 结果版本 {r.runVersion}</p><p>原问题：{world.runs.find(x => x.id === r.runId)?.input ?? "当前最近列表没有这条原文，请从该分身对话记录回看；没有重新加载或拼写来源。"}</p><small>原问题指纹：{r.inputHash}<br/>原答复指纹：{r.outputHash}</small></details><p>{([['method','方法'],['facts','事实'],['feedback','反馈'],['fit','适配']] as const).map(([k,t]) => `${t}：${{pass:'本人通过',needs_work:'需修改',not_checked:'未核查'}[r.judgments[k]]}`).join('；')}</p><p>{r.issues || '未填写问题说明。'}</p>{r.revisionNotes && <p>修订／下次检查：{r.revisionNotes}</p>}</article>)}</div>
    </section>;
}
export function CreatorWorkspace({ world, actor, request, mutation, DocumentInput, onUser, onTest, initialPackageId, onCreations }: {
    world: StudioWorld;
    actor: Self | null;
    request: Request;
    mutation: Mutation;
    DocumentInput: ComponentType<{
        documents: ProfileDocument[];
        onChange: (d: ProfileDocument[]) => void;
    }>;
    initialPackageId?: string;
    onCreations?: () => void;
    onUser: () => void;
    onTest: (selection: CapabilitySelection, label: string) => void;
}) {
    const { data, error, load } = useLibrary(request, world.revision), [selected, setSelected] = useState<CapabilityPackage | null>(null), [content, setContent] = useState<CapabilityContent>(newContent), [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [dirty, setDirty] = useState(false), [docs, setDocs] = useState<ProfileDocument[]>([]), [sourceTitle, setSourceTitle] = useState(''), [sourceText, setSourceText] = useState(''), [sourceURL, setSourceURL] = useState(''), [sourceKind, setSourceKind] = useState<CapabilitySource['kind']>('document'), [creatorName, setCreatorName] = useState(''), [creatorBio, setCreatorBio] = useState(''), [newTaskReview, setNewTaskReview] = useState(false), [confirmUntested, setConfirmUntested] = useState(false), [creatorLoaded, setCreatorLoaded] = useState(false),[creatorBase,setCreatorBase]=useState(0);
    const [simple,setSimple]=useState(true);
    const [mergeState, setMergeState] = useState<(CapabilityMergePreview & { originalMethods: string; scope: string }) | null>(null), [mergeReviewed, setMergeReviewed] = useState<CapabilityMergeField[]>([]);
    const mounted = useRef(true), lock = useRef(false), editorRoot = useRef<HTMLDivElement>(null);
    const [documentEpoch, setDocumentEpoch] = useState(0);
    useEffect(() => {
        if (mergeState) editorRoot.current?.querySelector<HTMLElement>('[data-capability-merge-preview]')?.focus?.();
    }, [!!mergeState]);
    const [reviewDirty, setReviewDirty] = useState(false), [reviewPending, setReviewPending] = useState(false);
    const reviewChanged = useCallback((dirty: boolean, pending: boolean) => { setReviewDirty(dirty); setReviewPending(pending); }, []);
    useEffect(() => () => { mounted.current = false; }, []);
    useEffect(() => { if (data && !creatorLoaded) {
        setCreatorName(data.creator?.name ?? '');
        setCreatorBio(data.creator?.bio ?? '');
        setCreatorBase(data.creator?.version??0);setCreatorLoaded(true);
    } }, [data]);
    const recovery = useCapabilityRecovery(world, request, load, value => {
        if(value.creator){setCreatorName(value.creator.name);setCreatorBio(value.creator.bio);setCreatorBase(value.creator.version);setNotice('');} if (value.package) {
        setSelected(value.package);
        setContent(value.package.content);
        setDirty(false);
    } });
    const localText = { content, documents: docs, sourceTitle, sourceText, sourceURL, sourceKind, creatorName, creatorBio }, formSignature = JSON.stringify(localText), currentForm = useRef(formSignature), editorIdentity = useRef('');
    currentForm.current = formSignature;
    editorIdentity.current = `${world.ownerKey}:${world.generation}`;
    const deviceDraft = useCreatorDraftRecovery({
        scope: { ownerKey: world.ownerKey, generation: world.generation, packageId: selected?.id ?? null, baseVersion: selected?.version ?? 0, creatorBaseVersion: creatorBase },
        text: localText, ready: !!data && creatorLoaded && !selected?.marketDelivery, blocked: busy || !!recovery.pending || reviewPending || !!mergeState,
        fresh: () => request('/api/capabilities'),
        restore: (value, pack, creatorVersion) => {
            setSelected(pack); setContent(structuredClone(value.content)); setDocs(structuredClone(value.documents));
            setSourceTitle(value.sourceTitle); setSourceText(value.sourceText); setSourceURL(value.sourceURL); setSourceKind(value.sourceKind);
            setCreatorName(value.creatorName); setCreatorBio(value.creatorBio); setCreatorBase(creatorVersion);
            setDirty(true); setNewTaskReview(false); setDocumentEpoch(n => n + 1);
        }
    });
    const hasUnconfirmedDocument = () => !!editorRoot.current?.querySelector('.st-upload[data-unsaved="true"]');
    const confirmLocalRestore = () => !(mergeState || dirty || reviewDirty || docs.length || sourceTitle || sourceText || sourceURL || hasUnconfirmedDocument()) || confirm('本页还有未提交输入。恢复将替换本页编辑；未确认的文件读取不会保留。已保存的设备副本和服务器记录不变，仍要继续吗？');
    const act = async (fn: () => Promise<void>) => { if (lock.current || recovery.pending)
        return; lock.current = true; setBusy(true); setNotice(''); try {
        await fn();
        if (mounted.current)
            await load();
    }
    catch (e) {
        if (mounted.current) {
            recovery.capture(e, fn);
            setNotice((e as Error).message);
        }
    }
    finally {
        lock.current = false;
        if (mounted.current)
            setBusy(false);
    } };
    const edit = (changes: Partial<CapabilityContent>) => { setMergeState(null); setMergeReviewed([]); setContent(p => ({ ...p, ...changes })); setDirty(true); setNewTaskReview(false); };
    const openPack = (p: CapabilityPackage | null) => { if (mergeState) { setNotice('请先确认或取消本次合并，双方原项仍保留。'); return; } if (busy || recovery.pending || reviewPending || deviceDraft.working) { setNotice('保存结果尚未确认，请先核对原操作，再切换能力包。'); return; } if ((editorRoot.current?.querySelector('[data-author-dirty=\"true\"]') || dirty || reviewDirty || docs.length || sourceTitle || sourceText || sourceURL || hasUnconfirmedDocument()) && !confirm(deviceDraft.saved ? '还有未提交修改；已确认保存的设备副本会保留，未确认的文件读取不会保留。仍要切换吗？' : '还有未保存的方法配置、文件读取或复查记录；设备保存尚未确认的输入也可能丢失。仍要切换吗？'))
        return; setSelected(p); setContent(p ? structuredClone(p.content) : newContent()); setDirty(false); setDocs([]); setSourceTitle(''); setSourceText(''); setSourceURL(''); setDocumentEpoch(n => n + 1); setNewTaskReview(false); setNotice(''); };
    const openedInitial = useRef<string | undefined>(undefined);
    useEffect(() => {
        if (!initialPackageId || !data || openedInitial.current === initialPackageId) return;
        openedInitial.current = initialPackageId;
        if (mergeState || busy || recovery.pending || reviewPending || deviceDraft.working || dirty || reviewDirty || docs.length || sourceTitle || sourceText || sourceURL || hasUnconfirmedDocument()) {
            setNotice('当前有未确认的操作或未保存的内容，请先处理后再打开指定草稿。'); return;
        }
        const pack = data.packages.find(p => p.id === initialPackageId && !p.marketDelivery);
        if (!pack) { setNotice('这份私密草稿当前不存在或不属于本账户，未打开其它能力包。'); return; }
        setSelected(pack); setContent(structuredClone(pack.content)); setDirty(false); setDocs([]); setDocumentEpoch(n => n + 1); setNewTaskReview(false); setNotice('AI整理的是方法候选，请核对来源、适用条件与限制，再用新任务试用。');
    }, [initialPackageId, data]);
    const method = (id: string, changes: Partial<CapabilityMethod>) => edit({ methods: content.methods.map(s => s.id === id ? { ...s, ...changes } : s) });
    const addSource = async () => { if (!sourceTitle.trim() || !sourceText.trim() && !sourceURL) {
        setNotice('请给材料命名，并提供文字或网址。');
        return;
    } if (content.sources.length >= 8) {
        setNotice('每个包最多8份材料。');
        return;
    } const text = sourceText; const source: CapabilitySource = { id: uid(), title: sourceTitle.trim(), kind: sourceKind, ...(sourceURL ? { url: sourceURL } : {}), text, readStatus: text.trim() ? 'provided_text' : 'link_only', hash: await digest(text) }; edit({ sources: [...content.sources, source] }); setSourceTitle(''); setSourceText(''); setSourceURL(''); };
    const save = async () => {
        if (mergeState) { setNotice('请先确认或取消合并；本次没有保存请求。'); return; }
        if (hasUnconfirmedDocument()) { setNotice('文件仍在读取或等待确认。请先确认或取消文件，再保存；本次未发出保存请求。'); return; }
        if (deviceDraft.enabled && !deviceDraft.saved) { setNotice('最新输入的设备副本尚未确认，请等候设备保存完成或明确关闭设备保留后再提交。'); return; }
        const submitted = formSignature, identity = editorIdentity.current, localRevision = deviceDraft.capture(), creatorUnchanged = creatorName === (data?.creator?.name ?? '') && creatorBio === (data?.creator?.bio ?? '');
        const result = selected ? await mutation(`/api/capabilities/packages/${selected.id}`, { baseVersion: selected.version, content }, 'PATCH') : await mutation('/api/capabilities/packages', { content });
        if (!mounted.current || editorIdentity.current !== identity) return;
        if (currentForm.current !== submitted) { setSelected(result.package); setDirty(true); setNotice('服务器已保存发出时的草稿；本页较新输入未覆盖或清除，请核对两版后明确保存。'); return; }
        if (creatorUnchanged) await deviceDraft.clearSubmitted(localRevision);
        if (!mounted.current || editorIdentity.current !== identity) return;
        if (currentForm.current !== submitted) { setSelected(result.package); setDirty(true); setNotice('服务器已保存发出时的草稿；本页较新输入未覆盖或清除，请核对两版后明确保存。'); return; }
        setSelected(result.package); setContent(result.package.content); setDirty(false); setNotice('草稿已保存，方法仍由你核对；没有自动发布或运行。');
    };
    const editorStarted=!!selected||content.sources.length>0||docs.length>0||!!sourceTitle||!!sourceURL||!!content.description.trim()||content.methods.some(m=>m.name.trim()||m.description.trim()||m.steps.some(step=>step.trim()));
    const showEditor=editorStarted||!simple;
    const mergeScope = `${world.ownerKey}:${world.generation}:${selected?.id ?? 'new'}:${selected?.version ?? 0}`;
    const mergeStale = !!mergeState && (mergeState.scope !== mergeScope || mergeState.originalMethods !== JSON.stringify(content.methods));
    const mergeNameConflict = !!mergeState && content.methods.some(method => method.id !== mergeState.left.id && method.id !== mergeState.right.id && method.name.trim() === mergeState.candidate.name.trim());
    const mergeIssues = mergeState ? [...checkCapabilityMerge(mergeState.candidate, mergeState.reviewFields, mergeReviewed), ...(mergeNameConflict ? [{ field: 'name' as const, message: '合并后的名称与其它保留的子能力重名，请改为能区分的名称。' }] : [])] : [];
    const updateMerge = (field: CapabilityMergeField, value: string | string[]) => {
        setMergeState(current => current ? { ...current, candidate: { ...current.candidate, [field]: value } } : null);
        setMergeReviewed(current => current.filter(f => f !== field));
    };
    const startOutline=async()=>{if(!content.name.trim()||!content.audience.trim()){setNotice('先填写帮助谁和一个具体任务。');return;}if(content.methods.some(m=>m.name.trim()||m.steps.some(x=>x.trim()))&&!confirm('已有填写的方法。建立基础提纲会替换当前未保存方法，确定继续吗？'))return;const sources=[...content.sources];if(sourceText.trim()){if(sources.length>=8){setNotice('材料已达8项，请先整理；原输入保留。');return;}const onlyURL=/^https?:\/\/\S+$/i.test(sourceText.trim());sources.push({id:uid(),title:sourceTitle.trim()||(onlyURL?'仅登记链接，未读正文':'创作者本人提供的文字'),kind:onlyURL?'url':'document',...(onlyURL?{url:sourceText.trim()}:{}),text:onlyURL?'':sourceText,readStatus:onlyURL?'link_only':'provided_text',hash:await digest(onlyURL?'':sourceText)});}const goal=content.name.trim();edit({description:content.description||`帮助${content.audience.trim()}完成：${goal}`,creatorName:content.creatorName||data?.creator?.name||'',sources,methods:[{...newMethod(),name:goal.slice(0,60),description:`围绕「${goal}」提供逐步指导。`,appliesTo:content.audience,inputs:'使用者说明目标、当前进度和限制；所需材料由作者在试用前核对。',steps:['先询问使用者的具体目标、已知情况和限制。','缺少依据时请求补充，不推断未读材料。','由作者补充完成该任务的具体判断和指导步骤。','核对结果是否满足原目标，保留未确定事项。'],output:'由作者明确本任务最终交付物，并在聊天试用中核对。',limits:'这是平台基础提纲，尚未从材料提炼创作者方法；作者需完善步骤、事实依据与适用限制。'}]});setSourceTitle('');setSourceText('');setNotice('已建立一项待作者完善的任务提纲，材料仅按你提供的原文保存；没有调用AI或声称提炼成功。你可添加其他实际任务，不必按文件数量拆分。');};
    const mergeView = mergeState && <section className="cp-section" aria-label="核对合并子能力" data-capability-merge-preview tabIndex={-1} data-unsaved="true">
        <h3>核对合并：{mergeState.left.name || '上一项'} ＋ {mergeState.right.name || '后一项'}</h3>
        <p>双方原项尚未更改。下面保留双方原句；不同字段需要逐项核对。自动拼接不能判断条件是否矛盾，未处理冲突请取消合并。</p>
        <p>此预览未保存到服务器，也不属于设备暂存；确认后才进入本地草稿，仍需另行保存。</p>
        <details open className="cp-guide"><summary>双方原始内容（保留原句）</summary>{(['left', 'right'] as const).map(side => <section key={side}><h4>{side === 'left' ? '上一项' : '后一项'}：{mergeState[side].name || '未命名'}</h4>{(Object.keys(CAPABILITY_MERGE_LABELS) as (keyof CapabilityMethod)[]).map(field => <p key={field} style={{ whiteSpace: 'pre-wrap' }}><b>{CAPABILITY_MERGE_LABELS[field]}：</b>{Array.isArray(mergeState[side][field]) ? (mergeState[side][field] as string[]).join('\n') : typeof mergeState[side][field] === 'boolean' ? (mergeState[side][field] ? '是' : '否') : String(mergeState[side][field])}</p>)}</section>)}</details>
        {(Object.keys(CAPABILITY_MERGE_TEXT_LIMITS) as (keyof typeof CAPABILITY_MERGE_TEXT_LIMITS)[]).map(field => <Field key={field} label={'合并后的' + CAPABILITY_MERGE_LABELS[field]}><textarea rows={field === 'name' ? 1 : 3} maxLength={CAPABILITY_MERGE_TEXT_LIMITS[field]} value={mergeState.candidate[field]} onChange={event => updateMerge(field, event.target.value)}/></Field>)}
        <Field label="合并后的步骤（每行一步，最多8步）"><textarea rows={6} value={mergeState.candidate.steps.join('\n')} onChange={event => updateMerge('steps', event.target.value.split('\n'))}/></Field>
        <p><b>关联材料：</b>{mergeState.candidate.sourceIds.map(id => content.sources.find(source => source.id === id)?.title || id).join('、') || '无'}<br/><b>工具依赖：</b>{mergeState.candidate.dependencies.map(dep => CAPABILITY_DEPENDENCIES[dep]?.label || dep).join('、')}<br/><b>必须选择本轮材料：</b>{mergeState.candidate.needsUserMaterial ? '是（保留任一原项的要求）' : '否'}</p>
        {mergeState.reviewFields.map(field => <label className="cp-review" key={field}><input type="checkbox" data-merge-review-field={field} checked={mergeReviewed.includes(field)} onChange={event => setMergeReviewed(current => event.target.checked ? [...new Set([...current, field])] : current.filter(value => value !== field))}/>我已核对双方的{CAPABILITY_MERGE_LABELS[field]}差异，已处理冲突并确认保留范围。</label>)}
        {mergeIssues.length > 0 && <ul aria-label="合并前需要处理的问题">{mergeIssues.map((issue, index) => <li key={issue.field + ':' + index}>{issue.message}</li>)}</ul>}
        {mergeStale && <p role="alert">账户、代际、包版本或原方法已变化。未应用旧预览，请取消后重新核对。</p>}
        <div className="st-actions"><button type="button" className="st-btn" onClick={() => { setMergeState(null); setMergeReviewed([]); setNotice('已取消合并，双方原项保持不变。'); }}>取消合并，保留两项</button><button type="button" className="st-btn primary" disabled={busy || !!recovery.pending || mergeStale || mergeIssues.length > 0} onClick={() => {
            if (!mergeState || busy || recovery.pending || mergeState.scope !== mergeScope || mergeState.originalMethods !== JSON.stringify(content.methods) || mergeNameConflict || checkCapabilityMerge(mergeState.candidate, mergeState.reviewFields, mergeReviewed).length) return;
            const final = structuredClone(mergeState.candidate), leftId = mergeState.left.id, rightId = mergeState.right.id;
            edit({ methods: content.methods.filter(method => method.id !== rightId).map(method => method.id === leftId ? final : method) });
            setNotice('已按你核对的结果合并到本地草稿；双方条件没有自动截断。请保存草稿后再试用或发布。');
        }}>确认合并到草稿</button></div>
    </section>;
    const latest = selected?.releases.at(-1);
    // Author self-review recorded for exactly the content about to be published (same as the latest test version).
    const sameContentNewTasks = selected && latest && data && JSON.stringify(latest.content) === JSON.stringify(selected.content) ? data.reviews.filter(r => r.packageId === selected.id && r.releaseHash === latest.hash && r.taskKind === 'new_task').length : 0;
    
    if (!data)
        return <div role="status">{error || '正在读取创作者草稿…'}{error && <button type="button" onClick={load}>重新读取</button>}</div>;
    return <div ref={editorRoot} className="cp-workspace" role="region" aria-label="能力包编辑" data-unsaved={mergeState || dirty || docs.length || sourceTitle || sourceText || sourceURL || recovery.pending || creatorName!==(data?.creator?.name??'') || creatorBio!==(data?.creator?.bio??'') ? 'true' : undefined}>{recovery.view}{mergeView}<CapabilityFieldOrigins pack={selected} content={content} dirty={dirty}/><details className="cp-section cp-device-recovery" open={deviceDraft.records.length>0}><summary>未提交编辑的设备副本与恢复</summary><label><input type="checkbox" checked={deviceDraft.enabled} disabled={busy || !!recovery.pending || reviewPending || deviceDraft.working || !!mergeState} onChange={e => { if (e.target.checked) void deviceDraft.enable(); else void deviceDraft.disable(); }}/>此设备保留未提交编辑24小时</label><details className="cp-guide"><summary>设备保存范围</summary><p>默认关闭。开启后在本设备保存包内文字、已确认的文件文字、待添加的标题/链接/文字和创作者介绍；不保存原文件、读取中的内容或复查表单。不会自动发送、发布或调用AI，也不跨设备同步。有效期从最后一次成功暂存起计算，打开后尝试清理过期副本；浏览器关闭时无法保证到点物理删除。关闭会删除本次匹配版本的设备副本，不改服务器。</p></details><p role="status">{deviceDraft.note || '尚未开启设备暂存；关闭或刷新可能丢失未提交输入。'}{deviceDraft.enabled && !deviceDraft.saved ? ' 最新输入尚未确认暂存，请留在本页。' : ''}</p>{deviceDraft.records.length > 0 && <div><p>以下只属于当前账户及资料代际。恢复前重新读取服务器；版本不符不覆盖。</p>{deviceDraft.records.map(record => <article className="cp-source" key={record.draftId}><strong>{record.text.content.name || '未命名设备草稿'}</strong><small>{record.scope.packageId ? `原包版本 ${record.scope.baseVersion}` : '尚未建立服务器能力包'} · 有效至 {new Date(record.expiresAt).toLocaleString()}</small><div className="st-actions"><button type="button" className="st-btn" disabled={busy || !!recovery.pending || reviewPending || deviceDraft.working || !!mergeState} onClick={() => { if (confirmLocalRestore()) void deviceDraft.recover(record); }}>按原版本恢复编辑</button><button type="button" className="st-btn" disabled={busy || !!recovery.pending || reviewPending || deviceDraft.working || !!mergeState} onClick={() => { if (confirmLocalRestore()) void deviceDraft.recover(record, true); }}>仅包内文字打开为新草稿</button><button type="button" className="st-btn" onClick={() => saveCapabilityFile(record.text, '私密-创作编辑副本.json')}>下载设备原文副本</button><button type="button" className="st-btn" disabled={busy || !!recovery.pending || deviceDraft.working} onClick={() => { if (confirm('仅删除这条设备副本；本页输入与服务器不变，确定吗？')) void deviceDraft.discard(record); }}>删除这条设备副本</button></div></article>)}</div>}</details><fieldset className="cp-operation-fields" disabled={busy || !!recovery.pending || deviceDraft.working || !!mergeState}><details className="cp-guide"><summary>制作步骤与使用范围</summary><p>说明帮助谁 → 加入有权使用的材料 → 按实际用途拆分 → 聊天试用与新任务复查 → 私密发布。用户的私人对话不会自动交给你。</p></details><div className="st-actions"><button className="st-btn" onClick={onUser}>切回用户模式</button><button className="st-btn" disabled={busy} onClick={() => openPack(null)}>新建能力包</button>{selected&&<button className="st-btn" disabled={busy} onClick={()=>act(async()=>{if((dirty||docs.length||sourceTitle||sourceText||sourceURL||hasUnconfirmedDocument())&&!confirm('读取最新草稿会放弃此处未保存修改或未确认文件；已确认设备副本保留。确定读取吗？'))return;const current=(await request('/api/capabilities')).packages.find((p:CapabilityPackage)=>p.id===selected.id);if(current){setSelected(current);setContent(structuredClone(current.content));setDirty(false);setDocs([]);setSourceTitle('');setSourceText('');setSourceURL('');setDocumentEpoch(n=>n+1);setNewTaskReview(false);setNotice('已明确读取最新草稿，请重新核对后再发布。');}})}>读取此包最新草稿</button>}</div>{(error || notice) && <p className="cp-notice" role="status">{error || notice}</p>}<details className="cp-profile"><summary>我的创作者介绍（选填，发布时使用的名字另行核对）</summary><Field label="创作者名字"><input value={creatorName} maxLength={80} onChange={e => setCreatorName(e.target.value)}/></Field><Field label="介绍自己或机构"><textarea value={creatorBio} maxLength={1500} onChange={e => setCreatorBio(e.target.value)}/></Field><button className="st-btn" disabled={busy || !creatorName.trim() || !creatorBio.trim()} onClick={() => act(async () => { const result=await mutation('/api/capabilities/creator', { baseVersion: creatorBase, name: creatorName, bio: creatorBio, kind: '本人填写，未做资质认证' }); setCreatorBase(result.creator.version);setNotice('介绍已保存，不代表资质认证。'); })}>保存介绍</button><button className="st-btn" disabled={busy} onClick={()=>act(async()=>{if((creatorName!==(data?.creator?.name??'')||creatorBio!==(data?.creator?.bio??''))&&!confirm('读取最新介绍会放弃尚未保存的介绍修改，确定读取吗？'))return;const fresh=await request('/api/capabilities');setCreatorName(fresh.creator?.name??'');setCreatorBio(fresh.creator?.bio??'');setCreatorBase(fresh.creator?.version??0);})}>读取最新介绍</button></details>{data && data.packages.some(p=>!p.marketDelivery) && <label className="cp-field"><span>编辑已有能力包</span><select aria-label="编辑已有能力包" value={selected?.id ?? ''} onChange={e => openPack(data.packages.find(p => p.id === e.target.value && !p.marketDelivery) ?? null)}><option value="">新草稿</option>{data.packages.filter(p=>!p.marketDelivery).map(p => <option key={p.id} value={p.id}>{p.content.name} · 草稿v{p.version}</option>)}</select></label>}{onCreations&&<button type="button" className="st-btn" onClick={onCreations}>返回我的创作</button>}<section className="cp-section cp-quick-start" aria-label="简洁创作向导"><div className="st-actions"><h3>先说明一个具体任务</h3><button type="button" className="st-btn" aria-pressed={!simple} onClick={()=>setSimple(v=>!v)}>{simple?'展开完整规格':'收起完整规格'}</button></div><p>先填三项，再完善和试用。材料充足时可拆成多项任务，不为凑数量编造方法。</p><Field label="帮助谁"><input maxLength={600} value={content.audience} placeholder="例如：第一次申请研究室的学生" onChange={e=>edit({audience:e.target.value})}/></Field><Field label="帮他完成什么具体任务"><input maxLength={80} value={content.name} placeholder="例如：准备第一次联系导师的邮件" onChange={e=>edit({name:e.target.value})}/></Field><Field label="你有权提供的方法或材料原文（可选）"><textarea rows={4} maxLength={12000} value={sourceText} placeholder="粘贴你自己的判断步骤或可使用的文字；只有链接不等于已读正文。" onChange={e=>setSourceText(e.target.value)}/></Field><button type="button" className="st-btn" onClick={()=>act(startOutline)}>建立可编辑的基础提纲</button><p>想让AI从已确认内容整理候选，请回「我的创作 → 从这个分身整理」明确选择摘录。此处只建基础提纲，不自动生成作者观点或公开材料。</p></section><details className="cp-editor-details" open={showEditor}><summary>完善方法、署名与保存</summary><Field label="本包署名（保存前填写）"><input maxLength={80} value={content.creatorName} onChange={e=>edit({creatorName:e.target.value})}/></Field><details className="cp-specification" open={!simple||!!selected}><summary>包介绍、材料与完整规格</summary><section className="cp-section"><h3>1 · 希望帮助谁，完成什么？</h3><Field label="能力包名称"><input value={content.name} maxLength={80} placeholder="例如：陈老师 · 英语表达指导" onChange={e => edit({ name: e.target.value })}/></Field><Field label="这是谁的方法"><input value={content.creatorName} maxLength={80} placeholder="创作者或机构名称，不自动认证身份" onChange={e => edit({ creatorName: e.target.value })}/></Field><Field label="适合哪些使用者"><textarea value={content.audience} maxLength={500} rows={2} onChange={e => edit({ audience: e.target.value })}/></Field><Field label="能帮助完成什么"><textarea value={content.description} maxLength={1000} rows={3} onChange={e => edit({ description: e.target.value })}/></Field></section><section className="cp-section"><h3>2 · 材料与读取范围</h3><p>文件文字先在设备提取，预览确认后才加入。视频、录音、网址只能登记链接或粘贴经核对的文字稿；不声称已观看、收听或读取网页。</p><DocumentInput key={`${world.ownerKey}:${world.generation}:${selected?.id ?? "new"}:${documentEpoch}`} documents={docs} onChange={setDocs}/>{docs.length > 0 && <button className="st-btn" disabled={busy || content.sources.length + docs.length > 8} onClick={() => act(async () => { const added = docs.map(d => ({ id: d.id, title: d.name, kind: 'document' as const, text: d.text, readStatus: 'provided_text' as const, hash: d.hash })); edit({ sources: [...content.sources, ...added] }); setDocs([]); setNotice('已加入草稿文字，还需要保存能力包；原文件未上传。'); })}>将已确认文件文字加入包</button>}<details><summary>添加文字、链接、案例或模板</summary><Field label="材料名称"><input value={sourceTitle} maxLength={180} onChange={e => setSourceTitle(e.target.value)}/></Field><Field label="材料类型"><select value={sourceKind} onChange={e => setSourceKind(e.target.value as any)}>{CAPABILITY_KINDS.map(k => <option value={k} key={k}>{({ document: '文档', video: '视频', audio: '录音', url: '网址', case: '案例', template: '模板', course: '课程', quiz: '测试题' })[k]}</option>)}</select></Field><Field label="来源网址（选填，不自动读取）"><input type="url" value={sourceURL} maxLength={2000} onChange={e => setSourceURL(e.target.value)}/></Field><Field label="确认可供给的原文或文字稿"><textarea value={sourceText} maxLength={8000} rows={5} onChange={e => setSourceText(e.target.value)}/></Field><button className="st-btn" disabled={busy} onClick={() => act(addSource)}>加入草稿材料</button></details>{content.sources.map(s => <article className="cp-source" key={s.id}><b>{s.title}</b><small>{s.readStatus === 'provided_text' ? `${s.text.length}字已确认文字` : '只有链接，未读取正文'}</small><details><summary>核对保存的来源</summary>{s.readStatus==='provided_text'?<pre className="cp-source-original">{s.text}</pre>:<p>{s.url} · 仅登记地址，没有读取或提炼网页内容。</p>}</details><label><input type="checkbox" checked={content.sharedSourceIds.includes(s.id)} onChange={e => edit({ sharedSourceIds: e.target.checked ? [...content.sharedSourceIds, s.id] : content.sharedSourceIds.filter(x => x !== s.id) })}/>包内方法共用此材料</label><button className="studio-text-btn" onClick={() => edit({ sources: content.sources.filter(x => x.id !== s.id), sharedSourceIds: content.sharedSourceIds.filter(x => x !== s.id), methods: content.methods.map(m => ({ ...m, sourceIds: m.sourceIds.filter(x => x !== s.id) })) })}>从草稿移除</button></article>)}</section></details><section className="cp-section"><h3>3 · 围绕实际用途拆分子能力</h3><p>每项用普通语言写判断与做法。不是一份文件对应一个Skill；可以增加、删除、合并和改名。尚未实现自动从媒体提炼方法，下面的步骤由创作者填写并核对。</p>{content.methods.map((m, index) => <details key={m.id} className="cp-method-editor" open><summary>{index + 1}. {m.name || '给这项能力起个名字'}</summary><Field label={`子能力名称 ${index + 1}`}><input maxLength={60} value={m.name} onChange={e => method(m.id, { name: e.target.value })}/></Field><Field label="如何判断、处理、反馈和调整（每行一步，最多8步）"><textarea value={m.steps.join('\n')} rows={5} onChange={e => method(m.id, { steps: e.target.value.split('\n') })}/></Field><Field label="最后交付什么"><textarea value={m.output} maxLength={800} rows={2} onChange={e => method(m.id, { output: e.target.value })}/></Field><Field label="限制、不能保证什么、何时停止或换方法"><textarea value={m.limits} maxLength={800} rows={2} onChange={e => method(m.id, { limits: e.target.value })}/></Field><details className="cp-method-advanced" open={!simple||!!selected}><summary>适用条件、材料来源与工具权限</summary><Field label="这项能力帮助做什么"><input maxLength={600} value={m.description} onChange={e => method(m.id, { description: e.target.value })}/></Field><Field label="遇到什么情况适用"><textarea maxLength={600} value={m.appliesTo} rows={2} onChange={e => method(m.id, { appliesTo: e.target.value })}/></Field><Field label="需要先了解哪些条件或材料"><textarea maxLength={600} value={m.inputs} rows={2} onChange={e => method(m.id, { inputs: e.target.value })}/></Field><label><input type="checkbox" checked={m.needsUserMaterial} onChange={e => method(m.id, { needsUserMaterial: e.target.checked })}/>必须由使用者选择本轮材料正文</label><fieldset><legend>本项关联的包内材料</legend>{content.sources.map(s => <label key={s.id}><input type="checkbox" checked={m.sourceIds.includes(s.id)} onChange={e => method(m.id, { sourceIds: e.target.checked ? [...m.sourceIds, s.id] : m.sourceIds.filter(x => x !== s.id) })}/>{s.title}</label>)}</fieldset><fieldset><legend>真实工具依赖</legend>{Object.entries(CAPABILITY_DEPENDENCIES).map(([key, d]) => <label key={key}><input type="checkbox" checked={m.dependencies.includes(key as any)} onChange={e => method(m.id, { dependencies: e.target.checked ? [...m.dependencies, key as any] : m.dependencies.filter(x => x !== key) })}/>{d.label}{!d.available ? '（未接通，运行将被阻止）' : ''}</label>)}</fieldset></details><div className="st-actions"><button className="st-btn" disabled={content.methods.length === 1} onClick={() => edit({ methods: content.methods.filter(x => x.id !== m.id) })}>移除此项</button>{index > 0 && <button type="button" className="st-btn" onClick={() => { setMergeState({ ...createCapabilityMerge(content.methods[index - 1], m), originalMethods: JSON.stringify(content.methods), scope: mergeScope }); setMergeReviewed([]); setNotice('双方原项仍保留。请核对合并预览、处理差异，再明确确认；尚未保存。'); }}>合并到上一项（继续核对条件与限制）</button>}</div></details>)}<button className="st-btn" disabled={content.methods.length >= 12} onClick={() => edit({ methods: [...content.methods, newMethod()] })}>＋ 添加子能力</button></section><section className="cp-section"><h3>4 · 保存、试用与发布</h3><details className="cp-reference-price"><summary>参考售价（不收款，可暂不填写）</summary><Field label="参考售价（日元，0为免费）"><input type="number" min={0} max={1000000} value={content.priceYen} onChange={e => edit({ priceYen: Number(e.target.value) })}/></Field><p>这里的参考价不会创建商品或订单。私密发布后，可在“我的创作 → 销售管理”单独设置商品；当前收费仍需可用支付配置，结算未接通。</p></details><Field label="使用许可与范围"><textarea value={content.license} rows={3} maxLength={1000} onChange={e => edit({ license: e.target.value })}/></Field><div className="st-actions"><button className="st-btn primary" disabled={busy || docs.length > 0 || !!sourceTitle || !!sourceText || !!sourceURL} onClick={() => act(save)}>{busy ? '正在保存…' : '保存能力包草稿'}</button>{selected && !dirty && <button className="st-btn" disabled={busy} onClick={() => act(async () => { const result = await mutation(`/api/capabilities/packages/${selected.id}/release`, { baseVersion: selected.version, visibility: 'preview', reviewed: true }); setSelected(result.package); setNotice('不可变试制版已保存。下方可授权当前分身并逐项试用；生成版本不代表效果合格。'); })}>生成仅自己试用的版本</button>}</div>{latest && <section className="cp-trial"><h4>第{latest.number}版 · {latest.visibility === 'preview' ? '试制' : '已私密发布'}</h4><p>试用使用当前分身“{actor?.name ?? '未选择'}”的授权背景；不会把其私人资料交给创作者。请使用明确的合成测试材料。</p>{latest.content.methods.map(m => <button className="st-btn" key={m.id} disabled={busy || !actor || dirty} onClick={() => act(async () => { if (!actor)
        return; const result = await mutation(`/api/capabilities/packages/${selected!.id}/acquire`, { releaseId: latest.id, mode: 'author' }); const existing = data?.bindings.find(b => b.selfId === actor.id && b.packageId === selected!.id); const saved = await mutation('/api/capabilities/bindings', { selfId: actor.id, packageId: selected!.id, releaseId: latest.id, grantId: result.grant.id, baseVersion: existing?.version ?? 0, enabled: true }); onTest({ bindingId: saved.binding.id, skillId: m.id }, latest.content.creatorName + ' · ' + m.name); })}>在聊天里试用：{m.name}</button>)}<p>当前版相同内容有{world.runs.filter(r => r.capability?.releaseHash === latest.hash && r.status === 'completed').length}条已提交结果。这只是调用与保存证据，仍需逐项核对事实、方法和反馈；未读完全部历史，不是完整测试统计。</p></section>}{selected && !dirty && <><label className="cp-review"><input type="checkbox" checked={newTaskReview} onChange={e => setNewTaskReview(e.target.checked)}/>我已检查方法、材料权利与读取范围，并用新任务复查；这是本人自检，不代表平台认证。</label>{confirmUntested && sameContentNewTasks === 0 && <p className="cp-review-warning" role="alert">这份内容还没有任何新题复查记录（按与最新测试版相同的内容统计）。仍可发布，但发布不代表效果合格，也不是平台认证；再次点击即确认发布。</p>}<button className="st-btn primary" disabled={busy || !newTaskReview} onClick={() => { if (sameContentNewTasks === 0 && !confirmUntested) { setConfirmUntested(true); return; } act(async () => { const result = await mutation(`/api/capabilities/packages/${selected.id}/release`, { baseVersion: selected.version, visibility: 'private', reviewed: true }); setSelected(result.package); setNewTaskReview(false); setConfirmUntested(false); const ev = result.testEvidence?.methods as { name: string; trial: number; newTask: number }[] | undefined; setNotice('已发布到当前账户私密能力库。旧版本与已有用户授权不自动覆盖；可在自己的分身中使用；如需分享或销售，请从“我的创作”进入销售管理单独上架。' + (ev ? ' 这份内容的作者自评记录：' + ev.map(x => `${x.name} 原题${x.trial}条、新题${x.newTask}条`).join('；') + '（不是平台认证）。' : '')); }); }}>{confirmUntested && sameContentNewTasks === 0 ? '确认发布（尚无新题复查）' : '发布到私密能力库'}</button></>}</section>{selected && <CapabilityReviewPanel key={`${world.ownerKey}:${world.generation}:${actor?.id}:${selected.id}`} world={world} actor={actor} pack={selected} library={data} request={request} mutation={mutation} reload={load} onDirtyChange={reviewChanged}/>}</details></fieldset>{selected&&!selected.marketDelivery&&<CapabilityDelivery key={`${world.ownerKey}:${world.generation}:${selected.id}`} ownerKey={world.ownerKey} generation={world.generation} pack={selected} request={request} blocked={busy||!!recovery.pending||!!mergeState}/>}{selected&&!selected.marketDelivery&&data&&<AuthorWorkbench key={`${world.ownerKey}:${world.generation}:${selected.id}:${actor?.id??''}:${actor?.lifecycleVersion??0}`} world={world} actor={actor} pack={selected} content={content} library={data} dirty={dirty} blocked={busy||!!recovery.pending||reviewPending||!!mergeState} request={request} mutation={mutation} reload={load} onSave={()=>void act(save)} onSnapshot={()=>void act(async()=>{if(dirty||docs.length||sourceTitle||sourceText||sourceURL||hasUnconfirmedDocument())throw Error('先保存或处理当前编辑，再建立测试版本。');const result=await mutation(`/api/capabilities/packages/${selected.id}/release`,{baseVersion:selected.version,visibility:'preview',reviewed:true});setSelected(result.package);setNotice('已建立独立测试快照，请在测试区明确选择这个新版本；旧测试成绩保留在旧版。');})} onApply={(id,original,candidate)=>{const current=content.methods.find(m=>m.id===id);if(!current||!canApplyAuthorCorrection(current,original,candidate))return false;method(id,candidate);return true;}}/>}</div>;
}

