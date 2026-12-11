export interface Statement {
    bind(...values: unknown[]): Statement;
    first<T = Record<string, unknown>>(): Promise<T | null>;
    all<T = Record<string, unknown>>(): Promise<{
        results: T[];
    }>;
    run(): Promise<{
        meta: {
            changes?: number;
        };
    }>;
}
export interface Database {
    requestLifecycle?: Record<string,number>;
    prepare(sql: string): Statement;
    batch(statements: Statement[]): Promise<{
        results?: unknown[];
        meta: {
            changes?: number;
        };
    }[]>;
}
export interface Meta {
    owner: string;
    generation: number;
    revision: number;
    last_op: string;
    created_at: string;
    requestLifecycle?: Record<string,number>;
}
export class ApiError extends Error {
    constructor(public status: number, public code: string, message: string) { super(message); }
}
export function fail(status: number, code: string, message: string): never { throw new ApiError(status, code, message); }
export const now = () => new Date().toISOString();
export const uuid = () => crypto.randomUUID();
export async function sha(value: unknown) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value))); return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join(''); }
export const parse = <T>(s: string): T => JSON.parse(s) as T;
export async function ownerMeta(db: Database, owner: string): Promise<Meta> { await db.prepare('INSERT OR IGNORE INTO island_owners(owner,generation,revision,last_op,created_at) VALUES(?,1,0,?,?)').bind(owner, '', now()).run(); const m = await db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(owner).first<Meta>(); if (!m)
    return fail(503, 'storage_unavailable', '暂时无法打开小岛，请稍后重试。'); return {...m,...(db.requestLifecycle?{requestLifecycle:db.requestLifecycle}:{})}; }
export async function list<T>(db: Database, m: Meta, kind: string, selfId?: string, limit = 200): Promise<T[]> { const activeMaterial=kind==='material'?" AND json_extract(data,'$.deletion') IS NULL":''; const q = selfId === undefined ? 'SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind=?'+activeMaterial+' ORDER BY created_at DESC,id DESC LIMIT ?' : 'SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind=? AND self_id=?'+activeMaterial+' ORDER BY created_at DESC,id DESC LIMIT ?'; const values = selfId === undefined ? [m.owner, m.generation, kind, limit] : [m.owner, m.generation, kind, selfId, limit]; const r = await db.prepare(q).bind(...values).all<{
    data: string;
}>(); return r.results.map(x => parse<T>(x.data)); }
export async function object<T>(db: Database, m: Meta, kind: string, id: string): Promise<T | null> { const r = await db.prepare('SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind=? AND id=?').bind(m.owner, m.generation, kind, id).first<{
    data: string;
}>(); return r ? parse<T>(r.data) : null; }
export async function required<T>(db: Database, m: Meta, kind: string, id: string): Promise<T> { const v = await object<T>(db, m, kind, id); if (!v)
    return fail(404, 'not_found', '这项内容不存在，或不属于当前小岛。'); const item=v as any;if(kind==='material'&&item.deletion)fail(410,'material_purged','这份材料原文已永久清除，旧请求不能恢复。');if(kind==='self'){if(item.trashedAt)fail(410,'self_trashed','这个分身已在回收站，请先恢复后再操作。');if(m.requestLifecycle?.[id]!==undefined&&m.requestLifecycle[id] !== (item.lifecycleVersion??0))fail(409,'self_lifecycle_changed','这个分身已删除或恢复过，请刷新后核对当前范围。');}return v; }
export const generation = (m: Meta, g: number) => { if (m.generation !== g)
    fail(409, 'generation_changed', '小岛资料已经换代，请刷新后再试。'); };
function lifecycleBinding(m:Meta,binding:unknown){const life=Object.fromEntries(Object.entries(m.requestLifecycle??{}).filter(([,v])=>v>0));return Object.keys(life).length?{binding,lifecycle:life}:binding;}
export async function replay<T>(db: Database, m: Meta, op: string, binding: unknown): Promise<T | null> { const h = await sha(lifecycleBinding(m,binding)), r = await db.prepare('SELECT request_hash,data FROM island_operations WHERE owner=? AND generation=? AND id=?').bind(m.owner, m.generation, op).first<{
    request_hash: string;
    data: string;
}>(); if (!r)
    return null; if (r.request_hash !== h)
    return fail(409, 'operation_changed', '同一次操作的内容发生变化，请重新确认。'); const result=parse<any>(r.data);if(result?._purgedMaterial)fail(410,'material_purged','这条操作引用的材料已永久清除，不能重放原文。');if(result?._purgedSelf)fail(410,'operation_purged','这条操作所属分身已彻底删除，不能重放旧内容。');const {_operationLifecycle,...publicResult}=result;return publicResult as T; }
export interface Put {
    kind: string;
    id: string;
    selfId?: string;
    version?: number;
    createdAt?: string;
    value: unknown;
}
export async function mutate<T>(db: Database, m: Meta, op: string, binding: unknown, response: T, puts: Put[], options: {
    reserve?: boolean;
    trialReservation?:{id:string};
    condition?: {sql:string;values:unknown[]};
    statements?: (gate:string)=>Statement[];
    newGeneration?: number;
    deleteSelfId?: string;
    operationTombstones?: {generation:number;id:string;selfId:string}[];
} = {}): Promise<T> {
    const h = await sha(lifecycleBinding(m,binding)), stamp = now(), gen = options.newGeneration ?? m.generation, day = stamp.slice(0, 10);
    const quota = options.reserve ? ' AND COALESCE((SELECT count FROM island_quota WHERE owner=? AND day=?),0)<50' : '';
    const args: unknown[] = [op, gen, op, gen, m.owner, m.generation, m.revision];
    const lifecycleClauses:string[]=[];for(const [sid,epoch] of Object.entries(m.requestLifecycle??{})){lifecycleClauses.push(" AND EXISTS(SELECT 1 FROM island_objects WHERE owner=? AND generation=? AND kind='self' AND id=? AND json_extract(data,'$.trashedAt') IS NULL AND COALESCE(json_extract(data,'$.lifecycleVersion'),0)=?)");args.push(m.owner,m.generation,sid,epoch);}
    if(options.condition)args.push(...options.condition.values);
    if (options.reserve)
        args.push(m.owner, day);
    const ss = [db.prepare(`UPDATE island_owners SET last_op=?,generation=?,revision=revision+1,contract_version=23,writer_proof='studio-v23:'||?||':'||(revision+1)||':'||CAST(? AS INTEGER) WHERE owner=? AND generation=? AND revision=?${lifecycleClauses.join('')}${options.condition?' AND ('+options.condition.sql+')':''}${quota}`).bind(...args)];
    const gate = 'EXISTS(SELECT 1 FROM island_owners WHERE owner=? AND generation=? AND last_op=?)';
    if (options.reserve)
        ss.push(db.prepare(`INSERT INTO island_quota(owner,day,count) SELECT ?,?,1 WHERE ${gate} ON CONFLICT(owner,day) DO UPDATE SET count=count+1`).bind(m.owner, day, m.owner, gen, op));
    if(options.reserve)ss.push(db.prepare(`INSERT OR IGNORE INTO island_ai_claims(owner,generation,operation_id,day,trial_id) SELECT ?,?,?,?,? WHERE ${gate}`).bind(m.owner,gen,op,day,options.trialReservation?.id??null,m.owner,gen,op));
    for (const p of puts)
        ss.push(db.prepare(`INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) SELECT ?,?,?,?,?,?,?,? WHERE ${gate} ON CONFLICT(owner,generation,kind,id) DO UPDATE SET self_id=excluded.self_id,version=excluded.version,created_at=excluded.created_at,data=excluded.data`).bind(m.owner, gen, p.kind, p.id, p.selfId ?? '', p.version ?? 1, p.createdAt ?? stamp, JSON.stringify(p.value), m.owner, gen, op));
    if(options.statements)ss.push(...options.statements(gate));
    if(options.deleteSelfId)ss.push(db.prepare(`DELETE FROM island_objects WHERE owner=? AND ((kind='self' AND id=?) OR (kind!='self' AND self_id=?)) AND ${gate}`).bind(m.owner,options.deleteSelfId,options.deleteSelfId,m.owner,gen,op));
    // Pair generation and operation ID in one bounded JSON parameter, so the
    // same UUID in another generation never widens the deletion. Up to20k
    // audited rows require at most20 statements, independent of generation count.
    const tombstones=options.operationTombstones??[];
    if(tombstones.some(d=>d.selfId!==options.deleteSelfId))fail(409,'lifecycle_scope','删除审计的分身范围不一致，尚未清除任何记录。');
    for(let start=0;start<tombstones.length;start+=1000){const part=tombstones.slice(start,start+1000),tuples=JSON.stringify(part.map(d=>[d.generation,d.id]));ss.push(db.prepare(`UPDATE island_operations SET data=? WHERE owner=? AND EXISTS(SELECT 1 FROM json_each(?) AS purge_audit WHERE CAST(json_extract(purge_audit.value,'$[0]') AS INTEGER)=island_operations.generation AND json_extract(purge_audit.value,'$[1]')=island_operations.id) AND ${gate}`).bind(JSON.stringify({_purgedSelf:options.deleteSelfId}),m.owner,tuples,m.owner,gen,op));}
    const operationLife=Object.fromEntries(Object.entries(m.requestLifecycle??{}).filter(([,v])=>v>0));const storedResponse=Object.keys(operationLife).length&&response&&typeof response==='object'?{...response,_operationLifecycle:operationLife}:response;
    ss.push(db.prepare(`INSERT INTO island_operations(owner,generation,id,request_hash,data,created_at) SELECT ?,?,?,?,?,? WHERE ${gate}`).bind(m.owner, gen, op, h, JSON.stringify(storedResponse), stamp, m.owner, gen, op));
    if(options.deleteSelfId&&ss.length>48)fail(413,'lifecycle_scan_limit','历史操作超过本版安全删除范围，回收站中的记录仍保留。');
    let result: {
        meta: {
            changes?: number;
        };
    }[];
    try {
        result = await db.batch(ss);
    }
    catch (e) {
        const again = await replay<T>(db, m, op, binding);
        if (again)
            return again;
        throw e;
    }
    if (!result[0]?.meta.changes) {
        const repeated = await replay<T>(db, m, op, binding);
        if (repeated)
            return repeated;
        if (options.reserve) {
            const q = await db.prepare('SELECT count FROM island_quota WHERE owner=? AND day=?').bind(m.owner, day).first<{
                count: number;
            }>();
            if ((q?.count ?? 0) >= 50)
                return fail(429, 'daily_limit', '今天的模型请求已到50次，原输入还在，明天可继续。');
        }
        return fail(409, 'world_changed', '小岛刚发生了其他变化，请刷新后重试；输入尚未丢弃。');
    }
    return response;
}
export const put = (kind: string, value: {
    id: string;
    selfId?: string;
    version?: number;
    createdAt?: string;
}, selfId?: string): Put => ({ kind, id: value.id, selfId: selfId ?? value.selfId, version: value.version, createdAt: value.createdAt, value });
