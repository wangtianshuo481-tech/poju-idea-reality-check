import { z } from 'zod';
import { type Database, type Meta, fail, generation, sha, now, uuid, ApiError } from './store';
import { DEFAULT_AI_POLICY, type AIUsageEntry, type AIUsagePolicy, type AIUsageTotals, type AIUsagePage } from '../ai-usage-types';
export interface AIAccountingContext {
    db: Database;
    owner: string;
    generation: number;
    operationId: string;
    route: string;
    next: number;
}
type Row = {
    owner: string;
    id: string;
    generation: number;
    operation_id: string;
    request_hash: string;
    route: string;
    category: string;
    day: string;
    requested_model: string;
    reported_model: string | null;
    response_id: string | null;
    max_output: number;
    state: AIUsageEntry['state'];
    input_tokens: number | null;
    output_tokens: number | null;
    total_tokens: number | null;
    cached_tokens: number | null;
    reasoning_tokens: number | null;
    policy_version: number;
    version: number;
    reason: string | null;
    completion_hash: string | null;
    created_at: string;
    updated_at: string;
};
const policySchema = z.object({ version: z.number().int().nonnegative(), dailyRequests: z.number().int().min(1).max(50), maxWaiting: z.number().int().min(1).max(50), dailyOutputLimit: z.number().int().min(1).max(5000000).nullable(), updatedAt: z.string().datetime().nullable() }).strict();
const int = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const aiUsageEvidenceSchema = z.object({ format: z.literal('account-ai-usage-summary'), version: z.literal(1), readOnly: z.literal(true), coverage: z.literal('since_writer21'), asOf: z.string().datetime(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), policy: policySchema, totals: z.object({ calls: int, issued: int, waiting: int, accountWaiting: int, unknown: int, blocked: int, notSent: int, knownInput: int, knownOutput: int, knownTotal: int, heldOutput: int, accountedOutput: int, legacyClaims: int, unlinkedClaims: int, legacyUnattributed: int }).strict(), money: z.object({ balance: z.null(), charged: z.null(), currency: z.null(), rechargeAvailable: z.literal(false), pricingStatus: z.literal('unconfigured') }).strict() }).strict();
const money = { balance: null, charged: null, currency: null, rechargeAvailable: false as const, pricingStatus: 'unconfigured' as const };
export async function aiPolicy(db: Database, owner: string): Promise<AIUsagePolicy> { const r = await db.prepare('SELECT * FROM island_ai_policy WHERE owner=?').bind(owner).first<any>(); return r ? { version: r.version, dailyRequests: r.daily_requests, maxWaiting: r.max_waiting, dailyOutputLimit: r.daily_output_limit, updatedAt: r.updated_at } : { ...DEFAULT_AI_POLICY }; }
export async function aiTotals(db: Database, owner: string, day: string): Promise<AIUsageTotals> { const r = await db.prepare("SELECT COUNT(*) calls,COALESCE(SUM(state IN ('in_flight','settled','unknown')),0) issued,COALESCE(SUM(state IN ('reserved','in_flight')),0) waiting,COALESCE(SUM(state='unknown'),0) unknown,COALESCE(SUM(state='blocked'),0) blocked,COALESCE(SUM(state='not_sent'),0) notSent,COALESCE(SUM(input_tokens),0) knownInput,COALESCE(SUM(output_tokens),0) knownOutput,COALESCE(SUM(total_tokens),0) knownTotal,COALESCE(SUM(CASE WHEN state IN ('reserved','in_flight','unknown') THEN max_output ELSE 0 END),0) heldOutput FROM island_ai_calls WHERE owner=? AND day=?").bind(owner, day).first<any>(); const legacy = await db.prepare('SELECT count FROM island_quota WHERE owner=? AND day=?').bind(owner, day).first<{
    count: number;
}>(); const claims = await db.prepare("SELECT COUNT(*) n,COALESCE(SUM(NOT EXISTS(SELECT 1 FROM island_ai_calls a WHERE a.owner=c.owner AND a.generation=c.generation AND a.operation_id=c.operation_id)),0) unlinked FROM island_ai_claims c WHERE owner=? AND day=? AND released=0").bind(owner, day).first<any>(); const waiting = await db.prepare("SELECT COUNT(*) n FROM island_ai_calls WHERE owner=? AND state IN ('reserved','in_flight')").bind(owner).first<any>(); return { ...r, accountWaiting: waiting.n, accountedOutput: r.knownOutput + r.heldOutput, legacyClaims: legacy?.count ?? 0, unlinkedClaims: claims.unlinked, legacyUnattributed: Math.max(0, (legacy?.count ?? 0) - claims.n) }; }
const view = (r: Row): AIUsageEntry => ({ id: r.id, generation: r.generation, operationId: r.operation_id, requestHash: r.request_hash, route: r.route, category: r.category, day: r.day, requestedModel: r.requested_model, reportedModel: r.reported_model, responseId: r.response_id, maxOutput: r.max_output, state: r.state, inputTokens: r.input_tokens, outputTokens: r.output_tokens, totalTokens: r.total_tokens, cachedTokens: r.cached_tokens, reasoningTokens: r.reasoning_tokens, policyVersion: r.policy_version, version: r.version, reason: r.reason, createdAt: r.created_at, updatedAt: r.updated_at, currency: null, amount: null, pricingStatus: 'unconfigured' });
const category = (route: string) => /research|\/search(?:$|\/)/.test(route) ? '公开查找' : /capabilities\/from-self/.test(route) ? '制作方法' : /report|\/long\//.test(route) ? '长报告' : /manuscript|\/artifacts\//.test(route) ? '选段建议' : /temporary-task/.test(route) ? '临时任务' : '分身对话';
const safeReason = (e: unknown) => e instanceof ApiError && /^[\w-]{1,80}$/.test(e.code) ? e.code : 'provider_unconfirmed';
function observed(response: Record<string, any>) { const u = response.usage; if (!u || ![u.input_tokens, u.output_tokens, u.total_tokens].every(n => Number.isSafeInteger(n) && n >= 0) || u.total_tokens !== u.input_tokens + u.output_tokens)
    return null; const detail = (n: unknown, max: number) => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= max ? Number(n) : null; return { input: u.input_tokens as number, output: u.output_tokens as number, total: u.total_tokens as number, cached: detail(u.input_tokens_details?.cached_tokens, u.input_tokens), reasoning: detail(u.output_tokens_details?.reasoning_tokens, u.output_tokens) }; }
async function row(db: Database, owner: string, id: string) { return db.prepare('SELECT * FROM island_ai_calls WHERE owner=? AND id=?').bind(owner, id).first<Row>(); }
export async function releaseUnsentClaim(c: AIAccountingContext) {
    const token = uuid(), gate = "EXISTS(SELECT 1 FROM island_ai_claims WHERE owner=? AND generation=? AND operation_id=? AND released=1 AND release_token=?)", args = [c.owner, c.generation, c.operationId, token];
    await c.db.batch([
        c.db.prepare("UPDATE island_ai_claims SET released=1,release_token=? WHERE owner=? AND generation=? AND operation_id=? AND released=0 AND NOT EXISTS(SELECT 1 FROM island_ai_calls WHERE owner=? AND generation=? AND operation_id=? AND state IN ('in_flight','settled','unknown'))").bind(token, c.owner, c.generation, c.operationId, c.owner, c.generation, c.operationId),
        c.db.prepare(`UPDATE island_quota SET count=MAX(0,count-1) WHERE owner=? AND day=(SELECT day FROM island_ai_claims WHERE owner=? AND generation=? AND operation_id=?) AND ${gate}`).bind(c.owner, c.owner, c.generation, c.operationId, ...args),
        c.db.prepare(`UPDATE island_market_records SET version=version+1,data=json_set(data,'$.requestsUsed',MAX(0,CAST(json_extract(data,'$.requestsUsed') AS INTEGER)-1),'$.version',version+1,'$.updatedAt',?) WHERE kind='entitlement' AND owner=? AND id=(SELECT trial_id FROM island_ai_claims WHERE owner=? AND generation=? AND operation_id=?) AND ${gate}`).bind(now(), c.owner, c.owner, c.generation, c.operationId, ...args)
    ]);
}
async function transition(c: AIAccountingContext, id: string, state: Row['state'], reason: string | null, response?: Record<string, any>) {
    const current = await row(c.db, c.owner, id);
    if (!current)
        fail(409, 'ai_usage_missing', '本次用量记录暂无法核对，不能视为免费。');
    const used = response ? observed(response) : null, finalHash = response ? await sha({ usage: used, responseId: typeof response.id === 'string' ? response.id : null }) : uuid();
    if (current.state === 'settled') {
        if (state === 'settled' && current.completion_hash !== finalHash)
            fail(409, 'ai_usage_conflict', '同一次调用出现不同用量，原账目保留。');
        return;
    }
    if (['blocked', 'not_sent'].includes(current.state) || state === 'unknown' && current.state === 'unknown' && !response)
        return;
    if (state === 'in_flight' && current.state !== 'reserved')
        fail(409, 'ai_dispatch_closed', '这项等待已结束，不能重新发出原请求。');
    const version = current.version + 1, stamp = now(), rid = typeof response?.id === 'string' && /^[\w.:-]{1,160}$/.test(response.id) ? response.id : null, model = typeof response?.model === 'string' && /^[\w.:-]{1,160}$/.test(response.model) ? response.model : null;
    const results = await c.db.batch([
        c.db.prepare(`UPDATE island_ai_calls SET state=?,reason=?,input_tokens=?,output_tokens=?,total_tokens=?,cached_tokens=?,reasoning_tokens=?,response_id=COALESCE(?,response_id),reported_model=COALESCE(?,reported_model),completion_hash=?,version=?,updated_at=? WHERE owner=? AND id=? AND version=?${state === 'in_flight' ? ' AND EXISTS(SELECT 1 FROM island_owners WHERE owner=? AND generation=?)' : ''}`).bind(state, reason, used?.input ?? null, used?.output ?? null, used?.total ?? null, used?.cached ?? null, used?.reasoning ?? null, rid, model, finalHash, version, stamp, c.owner, id, current.version, ...state === 'in_flight' ? [c.owner, c.generation] : []),
        c.db.prepare('INSERT OR IGNORE INTO island_ai_events(owner,id,call_id,kind,at,data) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM island_ai_calls WHERE owner=? AND id=? AND version=? AND state=? AND completion_hash=?)').bind(c.owner, id + ':' + version, id, state, stamp, JSON.stringify({ version, state, reason, usage: used }), c.owner, id, version, state, finalHash)
    ]);
    if (!results[0]?.meta.changes) {
        const latest = await row(c.db, c.owner, id);
        if (latest?.state === 'settled' && latest.completion_hash === finalHash)
            return;
        if (state === 'settled' && latest?.state === 'unknown')
            return transition(c, id, state, reason, response);
        if (state === 'in_flight' && latest?.state === 'reserved') {
            await transition(c, id, 'not_sent', 'generation_changed');
            await releaseUnsentClaim(c);
        }
        fail(409, 'ai_usage_changed', '用量记录已变化，请核对原记录，不自动重新调用。');
    }
}
export async function accountedProvider<T extends Record<string, any>>(c: AIAccountingContext, body: Record<string, unknown>, send: () => Promise<T>): Promise<T> {
    const index = c.next++, id = await sha({ generation: c.generation, operationId: c.operationId, route: c.route, index }), requestHash = await sha(body), stamp = now(), day = stamp.slice(0, 10), max = body.max_output_tokens;
    if (!Number.isInteger(max) || Number(max) < 1 || Number(max) > 65536 || typeof body.model !== 'string' || body.model.length > 160)
        fail(400, 'ai_budget_request', '本次模型和输出上限不明确，未发送请求。');
    const m = await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();
    if (!m)
        fail(404, 'ai_usage_owner', '当前账户不存在。');
    generation(m, c.generation);
    const previous = await row(c.db, c.owner, id);
    if (previous)
        fail(409, previous.request_hash === requestHash ? 'ai_attempt_exists' : 'ai_attempt_changed', '原模型调用已有记录，不能重复发出；请核对原任务。');
    await c.db.prepare('INSERT OR IGNORE INTO island_ai_policy(owner,updated_at) SELECT ?,? WHERE EXISTS(SELECT 1 FROM island_owners WHERE owner=? AND generation=?)').bind(c.owner, stamp, c.owner, c.generation).run();
    const policy = await aiPolicy(c.db, c.owner);
    const gate = "EXISTS(SELECT 1 FROM island_owners WHERE owner=? AND generation=?) AND EXISTS(SELECT 1 FROM island_ai_policy WHERE owner=? AND version=?) AND (SELECT COUNT(*) FROM island_ai_calls WHERE owner=? AND day=? AND state IN ('reserved','in_flight','settled','unknown'))<? AND (SELECT COUNT(*) FROM island_ai_calls WHERE owner=? AND state IN ('reserved','in_flight'))<? AND (? IS NULL OR COALESCE((SELECT SUM(CASE WHEN state IN ('reserved','in_flight','unknown') THEN max_output WHEN state='settled' THEN output_tokens ELSE 0 END) FROM island_ai_calls WHERE owner=? AND day=?),0)+?<=?)";
    const values = [c.owner, id, c.generation, c.operationId, requestHash, c.route, category(c.route), day, body.model, max, policy.version, stamp, stamp];
    let reserved;
    try {
        reserved = await c.db.batch([
            c.db.prepare(`INSERT OR IGNORE INTO island_ai_calls(owner,id,generation,operation_id,request_hash,route,category,day,requested_model,max_output,policy_version,created_at,updated_at,state) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,'reserved' WHERE ${gate}`).bind(...values, c.owner, c.generation, c.owner, policy.version, c.owner, day, policy.dailyRequests, c.owner, policy.maxWaiting, policy.dailyOutputLimit, c.owner, day, max, policy.dailyOutputLimit),
            c.db.prepare("INSERT OR IGNORE INTO island_ai_events(owner,id,call_id,kind,at,data) SELECT ?,?,?,'reserved',?,? WHERE EXISTS(SELECT 1 FROM island_ai_calls WHERE owner=? AND id=? AND state='reserved')").bind(c.owner, id + ':1', id, stamp, JSON.stringify({ maxOutput: max, policyVersion: policy.version }), c.owner, id)
        ]);
    }
    catch {
        fail(503, 'ai_reservation_unconfirmed', '本次预算预留尚无法确认，模型未发送；请核对原任务。');
    }
    if (!reserved[0]?.meta.changes) {
        if (await row(c.db, c.owner, id))
            fail(409, 'ai_attempt_exists', '原请求已有预算记录，没有重复发送。');
        await c.db.batch([c.db.prepare("INSERT OR IGNORE INTO island_ai_calls(owner,id,generation,operation_id,request_hash,route,category,day,requested_model,max_output,policy_version,created_at,updated_at,state,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'blocked','budget_or_scope_changed')").bind(...values), c.db.prepare("INSERT OR IGNORE INTO island_ai_events(owner,id,call_id,kind,at,data) VALUES(?,?,?,'blocked',?,?)").bind(c.owner, id + ':1', id, stamp, JSON.stringify({ reason: 'budget_or_scope_changed' }))]);
        await releaseUnsentClaim(c);
        fail(429, 'ai_budget_exceeded', '账户共享请求数、并发或输出预算不足／已变化，本次未发送模型。原输入保留，请先核对AI用量与预算。');
    }
    // Reserve and dispatch have distinct states. A generation change after the
    // reservation cannot dispatch an old task into the newly imported world.
    const live = await c.db.prepare('SELECT generation FROM island_owners WHERE owner=?').bind(c.owner).first<{
        generation: number;
    }>();
    if (live?.generation !== c.generation) {
        await transition(c, id, 'not_sent', 'generation_changed');
        await releaseUnsentClaim(c);
        fail(409, 'generation_changed', '账户已换代，本次预留已释放，未发送模型。');
    }
    await transition(c, id, 'in_flight', null);
    let response: T;
    try {
        response = await send();
    }
    catch (e) {
        if(['provider_auth','provider_rate'].includes(String((e as any)?.code??''))){await transition(c,id,'not_sent',safeReason(e));await releaseUnsentClaim(c);}else await transition(c, id, 'unknown', safeReason(e));
        throw e;
    }
    const used = observed(response);
    await transition(c, id, used ? 'settled' : 'unknown', used ? null : 'usage_missing_or_invalid', response);
    return response;
}
export async function exportAIUsageEvidence(db: Database, owner: string) { const stamp = now(), day = stamp.slice(0, 10); return { format: 'account-ai-usage-summary' as const, version: 1 as const, readOnly: true as const, coverage: 'since_writer21' as const, asOf: stamp, day, policy: await aiPolicy(db, owner), totals: await aiTotals(db, owner, day), money }; }
export async function aiUsageDispatch(c: {
    db: Database;
    owner: string;
}, method: string, path: string, body: unknown, url: URL) {
    if (!path.startsWith('/ai-usage'))
        return { handled: false as const };
    const raw: Record<string, string> = {};
    for (const [k, v] of url.searchParams) {
        if (k in raw)
            fail(400, 'ai_usage_scope', '用量查询不能重复参数。');
        raw[k] = v;
    }
    const m = await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();
    if (!m)
        fail(404, 'ai_usage_owner', '当前账户没有用量记录。');
    if (method === 'GET' && path === '/ai-usage') {
        const parsed = z.object({ generation: z.coerce.number().int().positive(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), cursor: z.string().max(1000).optional() }).strict().safeParse(raw);
        if (!parsed.success)
            fail(400, 'ai_usage_scope', '请选择账户代次与日期。');
        const q = parsed.data;
        generation(m, q.generation);
        const day = q.day ?? now().slice(0, 10);
        if (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day)
            fail(400, 'ai_usage_day', '日期无效。');
        const scopeHash = await sha({ owner: c.owner, generation: m.generation, day });
        let at = '9999', last = '~';
        if (q.cursor)
            try {
                const v = JSON.parse(atob(q.cursor));
                if (v.scopeHash !== scopeHash || typeof v.at !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(v.at) || !/^[a-f0-9]{64}$/.test(v.last))
                    throw Error();
                at = v.at;
                last = v.last;
            }
            catch {
                fail(400, 'ai_usage_cursor', '翻页范围已变化，请重新读取。');
            }
        const rows = await c.db.prepare('SELECT * FROM island_ai_calls WHERE owner=? AND day=? AND (created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT 51').bind(c.owner, day, at, at, last).all<Row>(), page = rows.results.slice(0, 50), tail = page.at(-1);
        const waiting = await c.db.prepare("SELECT * FROM island_ai_calls WHERE owner=? AND state IN ('reserved','in_flight') ORDER BY created_at,id LIMIT 50").bind(c.owner).all<Row>();
        const result: AIUsagePage = { scope: { ownerKey: (await sha('island-owner:' + c.owner)).slice(0, 32), generation: m.generation, day }, policy: await aiPolicy(c.db, c.owner), totals: await aiTotals(c.db, c.owner, day), entries: page.map(view), waitingEntries: waiting.results.map(view), nextCursor: rows.results.length > 50 && tail ? btoa(JSON.stringify({ scopeHash, at: tail.created_at, last: tail.id })) : null, asOf: now(), money, coverage: 'since_writer21' };
        return { handled: true as const, result };
    }
    if (method === 'POST' && path === '/ai-usage/policy') {
        const p = z.object({ generation: z.number().int().positive(), operationId: z.string().uuid(), baseVersion: z.number().int().nonnegative(), dailyRequests: z.number().int().min(1).max(50), maxWaiting: z.number().int().min(1).max(50), dailyOutputLimit: z.number().int().min(1).max(5000000).nullable() }).strict().safeParse(body);
        if (!p.success)
            fail(400, 'ai_policy_input', '预算设置不完整；最多50次，输出上限留空表示不另设限制。');
        const v = p.data;
        generation(m, v.generation);
        const h = await sha({ generation: v.generation, dailyRequests: v.dailyRequests, maxWaiting: v.maxWaiting, dailyOutputLimit: v.dailyOutputLimit, baseVersion: v.baseVersion }), eid = 'policy:' + v.operationId;
        const old = await c.db.prepare('SELECT data FROM island_ai_events WHERE owner=? AND id=?').bind(c.owner, eid).first<{
            data: string;
        }>();
        if (old) {
            const r = JSON.parse(old.data);
            if (r.requestHash !== h)
                fail(409, 'ai_policy_operation', '同一操作不能更改预算内容。');
            return { handled: true as const, result: r };
        }
        const policy = { version: v.baseVersion + 1, dailyRequests: v.dailyRequests, maxWaiting: v.maxWaiting, dailyOutputLimit: v.dailyOutputLimit, updatedAt: now() }, receipt = { scope: { ownerKey: (await sha('island-owner:' + c.owner)).slice(0, 32), generation: m.generation }, operationId: v.operationId, requestHash: h, policy };
        await c.db.prepare('INSERT OR IGNORE INTO island_ai_policy(owner,updated_at) VALUES(?,?)').bind(c.owner, now()).run();
        const results = await c.db.batch([
            c.db.prepare('UPDATE island_ai_policy SET version=?,daily_requests=?,max_waiting=?,daily_output_limit=?,updated_at=?,last_op=? WHERE owner=? AND version=? AND EXISTS(SELECT 1 FROM island_owners WHERE owner=? AND generation=?)').bind(policy.version, policy.dailyRequests, policy.maxWaiting, policy.dailyOutputLimit, policy.updatedAt, eid, c.owner, v.baseVersion, c.owner, m.generation),
            c.db.prepare("INSERT OR IGNORE INTO island_ai_events(owner,id,call_id,kind,at,data) SELECT ?,?,NULL,'policy',?,? WHERE EXISTS(SELECT 1 FROM island_ai_policy WHERE owner=? AND version=? AND last_op=?)").bind(c.owner, eid, policy.updatedAt, JSON.stringify(receipt), c.owner, policy.version, eid)
        ]);
        if (!results[0]?.meta.changes) {
            const prior = await c.db.prepare('SELECT data FROM island_ai_events WHERE owner=? AND id=?').bind(c.owner, eid).first<{
                data: string;
            }>();
            if (prior && JSON.parse(prior.data).requestHash === h)
                return { handled: true as const, result: JSON.parse(prior.data) };
            fail(409, 'ai_policy_changed', '预算已有新版本，请保留输入并重新核对。');
        }
        return { handled: true as const, result: receipt };
    }
    const operation = path.match(/^\/ai-usage\/operations\/([\w-]+)$/);
    if (method === 'GET' && operation) {
        const q = z.object({ generation: z.coerce.number().int().positive() }).strict().safeParse(raw);
        if (!q.success)
            fail(400, 'ai_usage_scope', '请核对账户代次。');
        generation(m, q.data.generation);
        const r = await c.db.prepare('SELECT data FROM island_ai_events WHERE owner=? AND id IN (?,?)').bind(c.owner, 'policy:' + operation[1], 'wait:' + operation[1]).first<{
            data: string;
        }>(), result = r ? JSON.parse(r.data) : null;
        if (result && result.scope?.generation !== m.generation)
            fail(409, 'ai_usage_scope', '原操作属于旧代次，请重新读取当前预算与用量。');
        return { handled: true as const, result: result ? { found: true, ...result } : { found: false } };
    }
    const close = path.match(/^\/ai-usage\/calls\/([a-f0-9]{64})\/end-wait$/);
    if (method === 'POST' && close) {
        const parsed = z.object({ generation: z.number().int().positive(), operationId: z.string().uuid(), baseVersion: z.number().int().positive() }).strict().safeParse(body);
        if (!parsed.success)
            fail(400, 'ai_wait_input', '请核对原等待记录及版本。');
        const q = parsed.data;
        generation(m, q.generation);
        const requestHash = await sha({ id: close[1], ...q }), eid = 'wait:' + q.operationId, previous = await c.db.prepare('SELECT data FROM island_ai_events WHERE owner=? AND id=?').bind(c.owner, eid).first<{
            data: string;
        }>();
        if (previous) {
            const r = JSON.parse(previous.data);
            if (r.requestHash !== requestHash)
                fail(409, 'ai_wait_operation', '同一操作不能改变原记录。');
            return { handled: true as const, result: r };
        }
        const r = await row(c.db, c.owner, close[1]);
        if (!r)
            fail(404, 'ai_usage_missing', '没有这条本人用量记录。');
        if (r.version !== q.baseVersion || !['reserved', 'in_flight'].includes(r.state) || Date.now() - Date.parse(r.updated_at) < 120000)
            fail(409, 'ai_wait_changed', '原记录已更新或等待不足两分钟，请重新读取；没有改写用量。');
        const stamp = now(), result = { scope: { ownerKey: (await sha('island-owner:' + c.owner)).slice(0, 32), generation: m.generation }, operationId: q.operationId, requestHash, callId: r.id, state: 'unknown', usageReleased: false, providerCancelled: false };
        const updated = await c.db.batch([c.db.prepare("UPDATE island_ai_calls SET state='unknown',reason='owner_ended_wait_usage_unconfirmed',version=version+1,updated_at=?,completion_hash=? WHERE owner=? AND id=? AND version=? AND state IN ('reserved','in_flight') AND EXISTS(SELECT 1 FROM island_owners WHERE owner=? AND generation=?)").bind(stamp, requestHash, c.owner, r.id, r.version, c.owner, m.generation), c.db.prepare("INSERT OR IGNORE INTO island_ai_events(owner,id,call_id,kind,at,data) SELECT ?,?,?,'end_wait',?,? WHERE EXISTS(SELECT 1 FROM island_ai_calls WHERE owner=? AND id=? AND version=? AND reason='owner_ended_wait_usage_unconfirmed' AND completion_hash=?)").bind(c.owner, eid, r.id, stamp, JSON.stringify(result), c.owner, r.id, r.version + 1, requestHash)]);
        if (!updated[0]?.meta.changes)
            fail(409, 'ai_wait_changed', '记录已有新状态，请重新核对。');
        return { handled: true as const, result };
    }
    fail(404, 'ai_usage_route', '没有这个用量操作；不能在此充值、改写实际用量或释放未知费用。');
}
