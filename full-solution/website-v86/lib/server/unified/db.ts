// Unified workspace storage (2026-11-12): one records table with per-record versions (u_records), idempotency keys
// (u_ops), progress events (u_events), settings (u_settings) and an audit trail (u_audit). Every function takes a context
// whose owner comes from the trusted login header (or its separate demo namespace) and every query filters by it, so a
// guessed id of someone else's record is simply not found. A write is one database batch: version checks first, then the
// operation row, then everything else gated on that row, so it lands completely or not at all.
import type {Database,Statement} from '../store';
import type {Lang} from '../../i18n/core';
import {uFail} from '../../unified/errors';

export type Env={DB?:Database;OPENAI_API_KEY?:string;OPENAI_MODEL?:string;_lang?:Lang;[k:string]:unknown};
export type Ctx={
 db:Database;
 /** Storage owner: the login id, or `demo::<login id>` inside the sample space. */
 owner:string;
 /** The login id, for audit and for reaching the account's other areas. */
 account:string;
 /** The email from the trusted hosting sign-in identity, when available. */
 accountEmail?:string;
 demo:boolean;
 lang:Lang;
 env:Env;
 requestId:string;
 /** Injected clock for tests. */
 now?:()=>number;
 /** Test doubles (synthetic model caller, page fetcher, search). Never set by the app. */
 deps?:{caller?:any;fetch?:typeof fetch;search?:(c:Ctx,q:{query:string;runId:string;jobId:string;callKey:string})=>Promise<{url:string;title:string;snippet:string}[]>};
};
export const DEMO_PREFIX='demo::';
export const at=(c:Pick<Ctx,'now'>)=>new Date(c.now?c.now():Date.now()).toISOString();
export const uid=()=>crypto.randomUUID();
export async function sha256(v:unknown){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(typeof v==='string'?v:JSON.stringify(v)));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}

export type Rec<T=any>={kind:string;id:string;parentId:string;caseId:string;version:number;state:string;demo:boolean;createdAt:string;updatedAt:string;deletedAt:string|null;data:T};
type Row={kind:string;id:string;parent_id:string;case_id:string;version:number;state:string;demo:number;created_at:string;updated_at:string;deleted_at:string|null;data:string};
const rec=<T>(r:Row):Rec<T>=>({kind:r.kind,id:r.id,parentId:r.parent_id,caseId:r.case_id,version:r.version,state:r.state,demo:!!r.demo,createdAt:r.created_at,updatedAt:r.updated_at,deletedAt:r.deleted_at,data:JSON.parse(r.data) as T});
const COLS='kind,id,parent_id,case_id,version,state,demo,created_at,updated_at,deleted_at,data';

export async function get<T=any>(c:Ctx,kind:string,id:string,opts:{deleted?:boolean}={}):Promise<Rec<T>|null>{
 const r=await c.db.prepare(`SELECT ${COLS} FROM u_records WHERE owner=? AND kind=? AND id=?${opts.deleted?'':' AND deleted_at IS NULL'}`).bind(c.owner,kind,id).first<Row>();
 return r?rec<T>(r):null;
}
/** Not found and not yours look the same, so ids cannot be probed. */
export async function need<T=any>(c:Ctx,kind:string,id:string,label='这项内容'):Promise<Rec<T>>{
 if(typeof id!=='string'||!/^[\w-]{1,100}$/.test(id))uFail('NOT_FOUND',`${label}不存在，或不属于当前账户。`);
 const r=await get<T>(c,kind,id);if(!r)uFail('NOT_FOUND',`${label}不存在，或不属于当前账户。`);return r;
}
export async function list<T=any>(c:Ctx,kind:string,f:{parentId?:string;caseId?:string;state?:string;limit?:number;deleted?:boolean;order?:'asc'|'desc'}={}):Promise<Rec<T>[]>{
 const where=['owner=?','kind=?'],vals:unknown[]=[c.owner,kind];
 if(f.parentId!==undefined){where.push('parent_id=?');vals.push(f.parentId);}
 if(f.caseId!==undefined){where.push('case_id=?');vals.push(f.caseId);}
 if(f.state!==undefined){where.push('state=?');vals.push(f.state);}
 if(!f.deleted)where.push('deleted_at IS NULL');
 const r=await c.db.prepare(`SELECT ${COLS} FROM u_records WHERE ${where.join(' AND ')} ORDER BY created_at ${f.order==='asc'?'ASC':'DESC'},id LIMIT ?`).bind(...vals,Math.min(f.limit??200,2000)).all<Row>();
 return r.results.map(x=>rec<T>(x));
}
export async function count(c:Ctx,kind:string,f:{parentId?:string;state?:string}={}):Promise<number>{
 const where=['owner=?','kind=?','deleted_at IS NULL'],vals:unknown[]=[c.owner,kind];
 if(f.parentId!==undefined){where.push('parent_id=?');vals.push(f.parentId);}
 if(f.state!==undefined){where.push('state=?');vals.push(f.state);}
 const r=await c.db.prepare(`SELECT COUNT(*) n FROM u_records WHERE ${where.join(' AND ')}`).bind(...vals).first<{n:number}>();return Number(r?.n??0);
}

// ——— writes ————————————————————————————————————————————————————————
export type NewRec={kind:string;id?:string;parentId?:string;caseId?:string;state?:string;data:unknown};
export type Change={rec:Rec;data?:unknown;state?:string;deleted?:boolean};
export type Plan={
 /** Records created by this write. */
 create?:NewRec[];
 /** Records changed; each only if still at the version that was read. */
 change?:Change[];
 /** Further statements (jobs, events, ledger…), each gated on the operation row. */
 extra?:((gate:string,gateVals:unknown[])=>Statement)[];
 /** Idempotency: scope (method + route) and key; a repeat with the same request returns the stored response. */
 op?:{scope:string;key:string;request:unknown};
 audit?:{action:string;kind:string;id:string;meta?:Record<string,unknown>}[];
 /** Conditions (SQL expressions with their values) that must still hold when the write lands; if one does not, nothing
  *  is written and the write fails with VERSION_CONFLICT. For what was read but is not changed (v3 B07). */
 guards?:{sql:string;vals:unknown[]}[];
};
export const recordVersionGuard=(owner:string,kind:string,id:string,version:number)=>({
 sql:'EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND version=? AND deleted_at IS NULL)',
 vals:[owner,kind,id,version],
});
export type Committed={created:Rec[];changed:Rec[];replayed:false}|{replayed:true;status:number;response:unknown};

export async function replayOp(c:Ctx,scope:string,key:string,request:unknown):Promise<{status:number;response:unknown}|null>{
 const r=await c.db.prepare('SELECT request_hash,status,response FROM u_ops WHERE owner=? AND scope=? AND key=?').bind(c.owner,scope,key).first<{request_hash:string;status:number;response:string}>();
 if(!r)return null;
 if(r.request_hash!==await sha256(request))uFail('IDEMPOTENCY_CONFLICT','同一个操作编号已经用于另一份内容。');
 return{status:r.status,response:JSON.parse(r.response)};
}

/** One atomic write. `response` is what a repeat of the same idempotent request will get back. */
export async function commit(c:Ctx,plan:Plan,response:(r:{created:Rec[];changed:Rec[]})=>unknown=()=>null,status=200):Promise<Committed>{
 const stamp=at(c),opId=uid(),ss:Statement[]=[];
 const created:Rec[]=(plan.create??[]).map(n=>({kind:n.kind,id:n.id??uid(),parentId:n.parentId??'',caseId:n.caseId??'',version:1,state:n.state??'',demo:c.demo,createdAt:stamp,updatedAt:stamp,deletedAt:null,data:n.data}));
 const changed:Rec[]=(plan.change??[]).map(ch=>({...ch.rec,version:ch.rec.version+1,state:ch.state??ch.rec.state,updatedAt:stamp,deletedAt:ch.deleted?stamp:ch.rec.deletedAt,data:ch.data===undefined?ch.rec.data:ch.data}));
 for(const [i,ch] of (plan.change??[]).entries()){const n=changed[i];
  ss.push(c.db.prepare('UPDATE u_records SET version=version+1,state=?,updated_at=?,deleted_at=?,last_op=?,data=? WHERE owner=? AND kind=? AND id=? AND version=?').bind(n.state,stamp,n.deletedAt,opId,JSON.stringify(n.data),c.owner,ch.rec.kind,ch.rec.id,ch.rec.version));}
 // Every changed record whose version still matched now carries this write's fresh opId, so one count tells whether all
 // of them were updated. One count, not one EXISTS per record: D1 allows at most 100 bound parameters in a statement,
 // and a write of 24 or more records (screening 33 routes) went past it (2026-11-15, B-T06 real run).
 const touched=new Set((plan.change??[]).map(ch=>ch.rec.kind+'\u0000'+ch.rec.id)).size;
 const casGate=touched?['(SELECT COUNT(*) FROM u_records WHERE owner=? AND last_op=?)=?']:[];
 const casVals=touched?[c.owner,opId,touched]:[];
 const scope=plan.op?.scope??'write',key=plan.op?.key??opId,hash=await sha256(plan.op?plan.op.request:opId);
 const body=response({created,changed});
 ss.push(c.db.prepare(`INSERT INTO u_ops(owner,scope,key,request_hash,status,response,created_at) SELECT ?,?,?,?,?,?,?${casGate.length?' WHERE '+casGate.join(' AND '):''}`).bind(c.owner,scope,key,hash,status,JSON.stringify(body??null),stamp,...casVals));
 const gate='EXISTS(SELECT 1 FROM u_ops WHERE owner=? AND scope=? AND key=? AND request_hash=? AND created_at=?)',gateVals=[c.owner,scope,key,hash,stamp];
 // A change whose version no longer matches fails the whole write (2026-11-14, v3 D2 review: before, the batch's other
 // records were still updated while the write reported a conflict). When one of this write's own version checks missed
 // (each changed record carries this write's fresh opId), or a guard no longer holds, this statement inserts an invalid
 // row (NULL owner), which aborts the batch and rolls all of it back. It tests this write's own marks, not the operation
 // row, which a twin request with the same key and the same clock tick could have written (second review).
 const must=[...(casGate.length?[{sql:casGate.join(' AND '),vals:casVals}]:[]),...(plan.guards??[])];
 for(const g of must)ss.push(c.db.prepare(`INSERT INTO u_ops(owner,scope,key,request_hash,status,response,created_at) SELECT NULL,?,?,?,0,'null',? WHERE NOT (${g.sql})`).bind(scope,key,hash,stamp,...g.vals));
 for(const n of created)ss.push(c.db.prepare(`INSERT INTO u_records(owner,kind,id,parent_id,case_id,version,state,demo,created_at,updated_at,deleted_at,last_op,data) SELECT ?,?,?,?,?,1,?,?,?,?,NULL,?,? WHERE ${gate}`).bind(c.owner,n.kind,n.id,n.parentId,n.caseId,n.state,c.demo?1:0,stamp,stamp,opId,JSON.stringify(n.data),...gateVals));
 for(const x of plan.extra??[])ss.push(x(gate,gateVals));
 for(const a of plan.audit??[])ss.push(c.db.prepare(`INSERT INTO u_audit(owner,id,at,actor,action,object_kind,object_id,meta) SELECT ?,?,?,?,?,?,?,? WHERE ${gate}`).bind(c.owner,uid(),stamp,c.account,a.action,a.kind,a.id,JSON.stringify(a.meta??{}),...gateVals));
 try{await c.db.batch(ss);}
 catch(e){if(plan.op){const again=await replayOp(c,plan.op.scope,plan.op.key,plan.op.request);if(again)return{replayed:true,...again};}
  if(must.length&&/NOT NULL constraint failed: u_ops\.owner/i.test(String((e as {message?:string})?.message??e)))uFail('VERSION_CONFLICT','内容已经有新的变化，没有保存这次修改。');
  throw e;}
 const ok=await c.db.prepare('SELECT 1 x FROM u_ops WHERE owner=? AND scope=? AND key=? AND request_hash=? AND created_at=?').bind(...gateVals).first();
 if(!ok){
  if(plan.op){const again=await replayOp(c,plan.op.scope,plan.op.key,plan.op.request);if(again)return{replayed:true,...again};}
  uFail('VERSION_CONFLICT','内容已经有新的变化，没有保存这次修改。');
 }
 return{created,changed,replayed:false};
}

// ——— events, settings, audit ————————————————————————————————————————
/** Statement appending one progress event to a stream (e.g. a run). Sequence numbers come from the database. */
export function eventStmt(c:Ctx,stream:string,type:string,data:unknown){
 return (gate:string,gv:unknown[])=>c.db.prepare(`INSERT INTO u_events(owner,stream,seq,at,type,data) SELECT ?,?,COALESCE((SELECT MAX(seq) FROM u_events WHERE owner=? AND stream=?),0)+1,?,?,? WHERE ${gate}`).bind(c.owner,stream,c.owner,stream,at(c),type,JSON.stringify(data),...gv);
}
export async function appendEvent(c:Ctx,stream:string,type:string,data:unknown){
 await c.db.prepare('INSERT INTO u_events(owner,stream,seq,at,type,data) SELECT ?,?,COALESCE((SELECT MAX(seq) FROM u_events WHERE owner=? AND stream=?),0)+1,?,?,?').bind(c.owner,stream,c.owner,stream,at(c),type,JSON.stringify(data)).run();
}
export async function events(c:Ctx,stream:string,after=0,limit=200){
 const r=await c.db.prepare('SELECT seq,at,type,data FROM u_events WHERE owner=? AND stream=? AND seq>? ORDER BY seq LIMIT ?').bind(c.owner,stream,after,limit).all<{seq:number;at:string;type:string;data:string}>();
 return r.results.map(x=>({seq:x.seq,at:x.at,type:x.type,data:JSON.parse(x.data)}));
}
export async function setting<T>(c:Ctx,name:string,fallback:T):Promise<{version:number;value:T}>{
 const r=await c.db.prepare('SELECT version,data FROM u_settings WHERE owner=? AND name=?').bind(c.owner,name).first<{version:number;data:string}>();
 return r?{version:r.version,value:JSON.parse(r.data) as T}:{version:0,value:fallback};
}
export async function putSetting(c:Ctx,name:string,expected:number,value:unknown){
 const stamp=at(c);
 const r=expected===0
  ?await c.db.prepare('INSERT OR IGNORE INTO u_settings(owner,name,version,data,updated_at) VALUES(?,?,1,?,?)').bind(c.owner,name,JSON.stringify(value),stamp).run()
  :await c.db.prepare('UPDATE u_settings SET version=version+1,data=?,updated_at=? WHERE owner=? AND name=? AND version=?').bind(JSON.stringify(value),stamp,c.owner,name,expected).run();
 if(!r.meta.changes)uFail('VERSION_CONFLICT','设置已经被改过，请刷新后再改。');
 await audit(c,'setting.update','setting',name,{version:expected+1});
 return expected+1;
}
export async function audit(c:Ctx,action:string,kind:string,id:string,meta:Record<string,unknown>={}){
 await c.db.prepare('INSERT INTO u_audit(owner,id,at,actor,action,object_kind,object_id,meta) VALUES(?,?,?,?,?,?,?,?)').bind(c.owner,uid(),at(c),c.account,action,kind,id,JSON.stringify(meta)).run();
}
export async function auditTrail(c:Ctx,kind:string,id:string){
 const r=await c.db.prepare('SELECT at,actor,action,meta FROM u_audit WHERE owner=? AND object_kind=? AND object_id=? ORDER BY at').bind(c.owner,kind,id).all<{at:string;actor:string;action:string;meta:string}>();
 return r.results.map(x=>({at:x.at,action:x.action,meta:JSON.parse(x.meta)}));
}
