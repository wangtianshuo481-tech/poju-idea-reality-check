'use client';
import { useEffect, useRef, useState } from 'react';
import type { AIUsagePage, AIUsageEntry } from '../lib/ai-usage-types';
import { DEFAULT_AI_POLICY } from '../lib/ai-usage-types';
async function boundedUsage<T>(work: Promise<T>) { let timer: ReturnType<typeof setTimeout>; try {
    return await Promise.race([work, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(Error('等待已结束，原操作可能已保存。请核对原操作；没有自动重发或改写未知用量。')), 15000); })]);
}
finally {
    clearTimeout(timer!);
} }
import './ai-usage-workspace.css';
type Request = (path: string, body?: any, method?: string) => Promise<any>;
type Props = {
    ownerKey: string;
    generation: number;
    request: Request;
};
const hash = async (v: unknown) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v))))].map(x => x.toString(16).padStart(2, '0')).join('');
const labels = { reserved: '已预留，尚未提交发送', in_flight: '本站正在等待', settled: '已知用量（不代表答复通过）', unknown: '用量待核对，保留输出预留', not_sent: '确认未发出，已释放', blocked: '预算拦截，未发出' };
export function checkedAIUsagePage(value: any, scope: {
    ownerKey: string;
    generation: number;
    day: string;
}): AIUsagePage {
    const s = value?.scope;
    if (s?.ownerKey !== scope.ownerKey || s.generation !== scope.generation || s.day !== scope.day || value.coverage !== 'since_writer21' || !Array.isArray(value.entries) || value.entries.length > 50 || !Array.isArray(value.waitingEntries) || value.waitingEntries.length > 50 || !(value.nextCursor === null || typeof value.nextCursor === 'string') || !value.policy || !Number.isInteger(value.policy.version) || value.money?.balance !== null || value.money.charged !== null || value.money.rechargeAvailable !== false || !value.totals)
        throw Error('账户、日期或用量回执不匹配，未显示其它账户记录。');
    const p = value.policy;
    if (!Number.isInteger(p.dailyRequests) || p.dailyRequests < 1 || p.dailyRequests > 50 || !Number.isInteger(p.maxWaiting) || p.maxWaiting < 1 || p.maxWaiting > 50 || p.dailyOutputLimit !== null && (!Number.isInteger(p.dailyOutputLimit) || p.dailyOutputLimit < 1 || p.dailyOutputLimit > 5000000) || value.money.currency !== null || value.money.pricingStatus !== 'unconfigured' || ['calls', 'issued', 'waiting', 'accountWaiting', 'unknown', 'blocked', 'notSent', 'knownInput', 'knownOutput', 'knownTotal', 'heldOutput', 'accountedOutput', 'legacyClaims', 'unlinkedClaims', 'legacyUnattributed'].some(k => !Number.isSafeInteger(value.totals[k]) || value.totals[k] < 0))
        throw Error('预算或统计回执不完整，未显示无法核对的数值。');
    for (const r of [...value.entries, ...value.waitingEntries])
        if (!/^[a-f0-9]{64}$/.test(r.id) || !Number.isInteger(r.version) || r.version < 1 || !(r.state in labels) || r.amount !== null || r.currency !== null || r.pricingStatus !== 'unconfigured' || !Number.isInteger(r.maxOutput) || r.maxOutput < 1 || ['inputTokens', 'outputTokens', 'totalTokens', 'cachedTokens', 'reasoningTokens'].some(k => r[k] !== null && (!Number.isSafeInteger(r[k]) || r[k] < 0)))
            throw Error('用量记录不完整，不能把未知当作零。');
    if (value.entries.some((r: AIUsageEntry) => r.day !== scope.day) || value.waitingEntries.some((r: AIUsageEntry) => !['reserved', 'in_flight'].includes(r.state)))
        throw Error('调用记录的日期或等待范围不一致。');
    return value;
}
export function AIUsageWorkspace({ ownerKey, generation, request }: Props) {
    const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10)), [saved, setSaved] = useState<{
        scope: string;
        epoch: number;
        page: AIUsagePage;
    } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [note, setNote] = useState(''), [pending, setPending] = useState<any>(null), [dirty, setDirty] = useState(false), [daily, setDaily] = useState(String(DEFAULT_AI_POLICY.dailyRequests)), [waiting, setWaiting] = useState(String(DEFAULT_AI_POLICY.maxWaiting)), [output, setOutput] = useState(''), [base, setBase] = useState(0);
    const account = ownerKey + ':' + generation, query = account + ':' + day, live = useRef({ account, epoch: 0 }), alive = useRef(true), lock = useRef(false), ticket = useRef(0), latestDay = useRef(day), editing = useRef<string | null>(null);
    latestDay.current = day;
    if (live.current.account !== account) {
        live.current = { account, epoch: live.current.epoch + 1 };
        editing.current = null;
    }
    const epoch = live.current.epoch, current = () => alive.current && live.current.account === account && live.current.epoch === epoch;
    const page = saved?.scope === query && saved.epoch === epoch ? saved.page : null, key = `ai-usage-operation:appgprj_6ae6151636a48191ab10f6bab3298873:${account}`;
    useEffect(() => { alive.current = true; lock.current = false; setPending(null); setDirty(false); try {
        const p = JSON.parse(sessionStorage.getItem(key) || 'null');
        if (p && p.ownerKey === ownerKey && p.generation === generation && /^[\w-]{8,100}$/.test(p.operationId) && /^[a-f0-9]{64}$/.test(p.requestHash) && p.expiresAt > Date.now() && p.expiresAt <= Date.now() + 86410000)
            setPending(p);
    }
    catch {
        setError('设备操作标记无法读取，请先核对服务器预算，不重复保存。');
    } return () => { alive.current = false; ticket.current++; }; }, [key]);
    const load = async (more = false) => {
        const capturedDay = day, cursor = more ? page?.nextCursor : null;
        const value = checkedAIUsagePage(await boundedUsage(request(`/api/ai-usage?generation=${generation}&day=${day}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, undefined, 'GET')), { ownerKey, generation, day });
        if (!current() || latestDay.current !== capturedDay)
            return;
        setSaved({ scope: query, epoch, page: more && page ? { ...value, entries: [...new Map([...page.entries, ...value.entries].map(r => [r.id, r])).values()] } : value });
        if (!dirty || editing.current !== account) {
            setDaily(String(value.policy.dailyRequests));
            setWaiting(String(value.policy.maxWaiting));
            setOutput(value.policy.dailyOutputLimit === null ? '' : String(value.policy.dailyOutputLimit));
            setBase(value.policy.version);
        }
    };
    const act = async (fn: () => Promise<void>) => { if (!current() || lock.current)
        return; lock.current = true; const id = ++ticket.current; setBusy(true); setError(''); try {
        await fn();
    }
    catch (e) {
        if (current() && ticket.current === id)
            setError((e as Error).message);
    }
    finally {
        if (current() && ticket.current === id) {
            lock.current = false;
            setBusy(false);
        }
    } };
    useEffect(() => { void act(() => load()); }, [query]);
    const clear = (op: string) => { try {
        const prior = JSON.parse(sessionStorage.getItem(key) || 'null');
        if (prior?.operationId === op)
            sessionStorage.removeItem(key);
    }
    catch { } setPending(null); };
    const write = async (path: string, body: any, requestHash: string) => {
        const marker = { ownerKey, generation, operationId: body.operationId, requestHash, expiresAt: Date.now() + 86400000 };
        if (!current())
            return;
        try {
            const prior = JSON.parse(sessionStorage.getItem(key) || 'null');
            if (prior && prior.expiresAt > Date.now())
                throw Error();
            sessionStorage.setItem(key, JSON.stringify(marker));
            if (sessionStorage.getItem(key) !== JSON.stringify(marker))
                throw Error();
        }
        catch {
            throw Error('尚未保存操作编号或已有待核对操作，没有发送本次更改。');
        }
        setPending(marker);
        let value: any;
        try {
            value = await boundedUsage(request(path, body, 'POST'));
        }
        catch (e) {
            if ((e as any).status && (e as any).status < 500 && current())
                clear(marker.operationId);
            throw e;
        }
        if (!current())
            return;
        if (value.scope?.ownerKey !== ownerKey || value.scope.generation !== generation || value.operationId !== marker.operationId || value.requestHash !== requestHash)
            throw Error('保存回执无法核对，请核对原操作，不重复提交。');
        clear(marker.operationId);
        setDirty(false);
        if (value.policy) {
            setDaily(String(value.policy.dailyRequests));
            setWaiting(String(value.policy.maxWaiting));
            setOutput(value.policy.dailyOutputLimit === null ? '' : String(value.policy.dailyOutputLimit));
            setBase(value.policy.version);
        }
        await load();
        setNote('服务器已确认本次操作，没有调用AI、充值或扣款。');
    };
    const save = () => act(async () => { if (pending || !page)
        return; const body = { generation, operationId: crypto.randomUUID(), baseVersion: base, dailyRequests: Number(daily), maxWaiting: Number(waiting), dailyOutputLimit: output === '' ? null : Number(output) }; if (!Number.isInteger(body.dailyRequests) || body.dailyRequests < 1 || body.dailyRequests > 50 || !Number.isInteger(body.maxWaiting) || body.maxWaiting < 1 || body.maxWaiting > 50 || body.dailyOutputLimit !== null && (!Number.isInteger(body.dailyOutputLimit) || body.dailyOutputLimit < 1 || body.dailyOutputLimit > 5000000))
        throw Error('请求数和等待数为1—50，输出上限留空或填1—5000000。'); await write('/api/ai-usage/policy', body, await hash({ generation, dailyRequests: body.dailyRequests, maxWaiting: body.maxWaiting, dailyOutputLimit: body.dailyOutputLimit, baseVersion: base })); });
    const check = () => act(async () => { if (!pending)
        return; const v = await boundedUsage(request(`/api/ai-usage/operations/${pending.operationId}?generation=${generation}`, undefined, 'GET')); if (!current())
        return; if (!v.found) {
        setNote('尚未找到原操作，不能据此认定未保存；没有重发。可以继续只读核对。');
        return;
    } if (v.scope?.ownerKey !== ownerKey || v.scope.generation !== generation || v.requestHash !== pending.requestHash || v.operationId !== pending.operationId)
        throw Error('原操作回执不一致。'); clear(pending.operationId); setDirty(false); if (v.policy) {
        setBase(v.policy.version);
        setDaily(String(v.policy.dailyRequests));
        setWaiting(String(v.policy.maxWaiting));
        setOutput(v.policy.dailyOutputLimit === null ? '' : String(v.policy.dailyOutputLimit));
    } await load(); setNote('已只读核对原操作，没有重发。'); });
    const endWait = (r: AIUsageEntry) => act(async () => { if (pending || !confirm('只结束本站对这条请求的等待；用量仍待核对，继续保留输出预留。不代表提供方已取消、免费或退款。继续吗？'))
        return; const body = { generation, operationId: crypto.randomUUID(), baseVersion: r.version }; await write(`/api/ai-usage/calls/${r.id}/end-wait`, body, await hash({ id: r.id, ...body })); });
    const exportDay = () => act(async () => {
        const selectedDay = day, collect = async () => { let cursor: string | null = null, items: AIUsageEntry[] = [], first: AIUsagePage | null = null; const seen = new Set<string>(); do {
            const v = checkedAIUsagePage(await boundedUsage(request(`/api/ai-usage?generation=${generation}&day=${selectedDay}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, undefined, 'GET')), { ownerKey, generation, day: selectedDay });
            first ??= v;
            items.push(...v.entries);
            if (items.length > 5000)
                throw Error('本日记录超过单文件5000条限制，未截断导出。');
            if (!current() || latestDay.current !== selectedDay)
                throw Error('导出范围已变化。');
            if (v.nextCursor && seen.has(v.nextCursor))
                throw Error('翻页位置重复，未下载不完整记录。');
            cursor = v.nextCursor;
            if (cursor)
                seen.add(cursor);
        } while (cursor); return { scope: first!.scope, policy: first!.policy, totals: first!.totals, money: first!.money, coverage: first!.coverage, entries: items }; };
        const first = await collect(), second = await collect();
        if (await hash(first) !== await hash(second))
            throw Error('导出期间用量或预算已变化，请重新核对；没有下载混合快照。');
        if (!current() || latestDay.current !== selectedDay)
            return;
        const value = { format: 'account-ai-usage-statement', version: 1, readOnly: true, exportedAt: new Date().toISOString(), ...second, note: '非付款账单，不代表已扣款。历史旧版用量未补造；不能以本文件充值、释放未知用量或覆盖账户账本。' }, url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
        try {
            const a = document.createElement('a');
            a.href = url;
            a.download = `AI-usage-${selectedDay}.json`;
            a.click();
            setNote('本日只读用量记录已交给浏览器，未确认磁盘保存；这不是付款账单。');
        }
        finally {
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    });
    const entry = (r: AIUsageEntry) => <article key={r.id} className="au-entry"><header><strong>{r.category} · {labels[r.state]}</strong><small>{new Date(r.createdAt).toLocaleString()} · {r.requestedModel}</small></header><p>预留输出上限 {r.maxOutput.toLocaleString()} token；实际输入 {r.inputTokens === null ? '未知' : r.inputTokens.toLocaleString()}，实际输出 {r.outputTokens === null ? '未知' : r.outputTokens.toLocaleString()}，实际总量 {r.totalTokens === null ? '未知' : r.totalTokens.toLocaleString()}。</p><p>金额：待核对。缓存输入 {r.cachedTokens === null ? '未报告' : r.cachedTokens}；推理 token {r.reasoningTokens === null ? '未报告' : r.reasoningTokens}（已含在输出中，不再相加）。</p><details><summary>调用和版本记录</summary><p>记录 {r.id} · 来源代次{r.generation} · 预算版本{r.policyVersion} · 状态版本{r.version}</p><p>请求指纹 {r.requestHash}；提供方响应 {r.responseId ?? '未取得'}；实际报告模型 {r.reportedModel ?? '未报告'}。</p><p>{r.reason ?? '没有额外状态说明'}</p></details>{['reserved', 'in_flight'].includes(r.state) && Date.now() - Date.parse(r.updatedAt) >= 120000 && <button type="button" className="st-btn" disabled={busy || !!pending} onClick={() => endWait(r)}>结束本站等待，保留待核对额度</button>}</article>;
    return <section className="ai-usage" data-unsaved={dirty || pending ? 'true' : undefined} aria-label="全账户AI用量与预算"><h2>AI用量与预算</h2><p>所有分身、临时任务、改稿、长报告、方法制作和公开查找共用本账户额度。只统计账户用量账本启用后登记的调用；历史未登记用量不补造。方法订单价格、站内AI用量和站外平台费用分别管理。</p>
  {error && <p role="alert">{error}</p>}{note && <p role="status">{note}</p>}{pending && <aside><p>原操作尚待核对，没有自动重发。刷新后可在本标签页继续核对，最长24小时。</p><button type="button" className="st-btn" disabled={busy} onClick={check}>核对原操作（不重发）</button></aside>}
  <div className="au-toolbar"><label>查看日期（UTC，每天日本时间09:00换日）<input type="date" value={day} disabled={busy} onChange={e => setDay(e.target.value)}/></label><button type="button" className="st-btn" disabled={busy} onClick={() => act(() => load())}>刷新用量（只读）</button><button type="button" className="st-btn" disabled={busy || !page} onClick={exportDay}>导出本日用量记录</button></div>
  {page && <><div className="au-totals"><p>已知总量<strong>{page.totals.knownTotal.toLocaleString()} token</strong>含输入{page.totals.knownInput.toLocaleString()}／输出{page.totals.knownOutput.toLocaleString()}；不是完整账单。</p><p>输出预留／待核对<strong>{page.totals.heldOutput.toLocaleString()} token</strong>{page.totals.unknown}项用量未知；未按零处理。</p><p>本站等待<strong>{page.totals.accountWaiting}项</strong>包括此前日期仍在等待的记录。</p></div><p>本日已发出{page.totals.issued}项，预算拦截{page.totals.blocked}项，确认未发出{page.totals.notSent}项。原每日50次保护已占用{page.totals.legacyClaims}次；另有{page.totals.legacyUnattributed + page.totals.unlinkedClaims}次旧版／登记未完成额度尚不能归入新明细。</p>
   <aside className="au-money"><b>正式余额、充值与实际扣费尚未接通。</b> 当前没有可信价格版本和资金账本，金额、余额与扣费显示未知，不用token或测试订单金额冒充货币。本页输出上限不限制输入费用，也不是API账单或总金额上限。</aside>
   <details open className="au-policy"><summary>调整本账户的共享限制</summary><p>默认保留原50次请求保护，不额外限制输出。保存后供后续请求预留时核对；已有真实用量和未知预留不会清零。停止任务不保证提供方免费取消。</p><fieldset disabled={busy || !!pending}><label>本日实际模型请求上限（1—50）<input type="number" min={1} max={50} value={daily} onChange={e => { setDaily(e.target.value); setDirty(true); editing.current = account; }}/></label><label>本站同时等待上限（1—50）<input type="number" min={1} max={50} value={waiting} onChange={e => { setWaiting(e.target.value); setDirty(true); editing.current = account; }}/></label><label>本日输出token上限（含推理，留空不另设）<input type="number" min={1} max={5000000} value={output} onChange={e => { setOutput(e.target.value); setDirty(true); editing.current = account; }}/></label><p>按每次请求允许生成的输出上限预留，收到有效用量后改记实际输出；未知保留上限。提供方若返回超上限用量，照实记录并阻止后续超预算，不截小成假账。</p><button type="button" className="st-btn primary" disabled={!dirty} onClick={save}>保存共享限制</button></fieldset>{dirty&&page.policy.version!==base&&<button type="button" className="st-btn" disabled={busy||!!pending} onClick={()=>{if(confirm('已读取另一处的新预算。保留本页输入，并以当前服务器版本作为下一次明确保存的基准，继续吗？'))setBase(page.policy.version);}}>以最新版本核对本页预算</button>}<p>服务器预算版本{page.policy.version}；本页编辑基准{base}。{dirty && page.policy.version !== base ? '另处已有新预算；本页输入保留，不能覆盖保存。' : ''}</p></details>
   {page.waitingEntries.some(r => r.day !== day) && <details><summary>此前日期仍在等待的请求</summary>{page.waitingEntries.filter(r => r.day !== day).map(entry)}</details>}
   <h3>本日调用明细</h3>{!page.entries.length && <p>这一天没有账本登记的调用；不代表部署前没有使用或费用。</p>}{page.entries.map(entry)}{page.nextCursor && <button type="button" className="st-btn" disabled={busy} onClick={() => act(() => load(true))}>读取更多明细</button>}
  </>}
 </section>;
}
