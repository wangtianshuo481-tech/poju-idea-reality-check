'use client';
import {z} from 'zod';
import {tx} from '../poju/poju-i18n';
import {localDraftScope, newKey, u, type UError} from '../unified/u-api';

const hex = z.string().regex(/^[a-f0-9]{64}$/);
const common = {
  format: z.literal('creator-creation/v1'),
  key: z.string().regex(/^[\w-]{8,100}$/),
  at: z.number().int().nonnegative(),
  requestHash: hex,
};
const pendingSchema = z.discriminatedUnion('kind', [
  z.object({...common, kind:z.literal('json'), route:z.literal('/skills/drafts'),
    bodyJSON:z.string().min(2).max(2_000_000)}).strict(),
  z.object({...common, kind:z.literal('zip'), route:z.literal('/skills/import'),
    bytes:z.number().int().min(1).max(2_000_000), sha256:hex,
    filename:z.string().max(255)}).strict(),
]);
export type PendingCreation = z.infer<typeof pendingSchema>;
export type CreationStatus = {state:'not_found'} |
  {state:'committed';skillId:string;createdAt:string;available:boolean};
export const creationScope = () => localDraftScope('creator-creation', 'intake');
export const stillCreationScope = (scope:string) => creationScope() === scope;
const utf8 = (text:string) => new TextEncoder().encode(text);
export async function digest(bytes:Uint8Array) {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function failure(message:string) {
  return Object.assign(new Error(tx(message)), {code:'IDEMPOTENCY_CONFLICT',status:409,next:'',sourceText:{message,next:''}}) as UError;
}
const operationSlot = (scope:string,key:string) => scope+':op:'+key;
export function loadCreation(scope:string): PendingCreation|null {
  // One leaf per operation: an old response must never erase another tab's new pending operation.
  const prefix=scope+':op:', found:PendingCreation[]=[];
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i);
    if(!key?.startsWith(prefix))continue;
    const raw=localStorage.getItem(key);if(raw===null)continue;
    const p=pendingSchema.parse(JSON.parse(raw));
    if(key!==operationSlot(scope,p.key))throw failure('创建恢复记录的编号不一致。');
    found.push(p);
  }
  found.sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));
  return found[0]??null; // Confirm pending records one by one; never overwrite the others.
}
export function persistCreation(scope:string, p:PendingCreation) {
  if (scope.includes(':unselected:')) throw failure('账户尚未确认，未发送创建请求。');
  const text=JSON.stringify(pendingSchema.parse(p)),slot=operationSlot(scope,p.key);
  const previous=localStorage.getItem(slot);
  if(previous!==null&&previous!==text)throw failure('原操作的恢复记录已变化，没有重发。');
  localStorage.setItem(slot,text);
  if (localStorage.getItem(slot) !== text)
    throw failure('本机无法保留恢复记录，未发送创建请求。');
}
export function clearCreation(scope:string,p:PendingCreation) {
  const slot=operationSlot(scope,p.key),raw=localStorage.getItem(slot);
  if(raw!==null&&raw!==JSON.stringify(p))throw failure('原操作的恢复记录已变化，没有清除。');
  localStorage.removeItem(slot);
  if (localStorage.getItem(slot) !== null)
    throw failure('操作已确认，但本机恢复记录未清除。');
}
export async function freezeJSON(body:unknown):Promise<PendingCreation> {
  // Parsing strips JS-only values and detached object references before hashing or dispatch.
  const bodyJSON = JSON.stringify(JSON.parse(JSON.stringify(body)));
  return pendingSchema.parse({format:'creator-creation/v1',kind:'json',route:'/skills/drafts',
    bodyJSON,key:newKey(),at:Date.now(),requestHash:await digest(utf8(bodyJSON))});
}
export async function freezeZIP(file:File) {
  if (!/\.zip$/i.test(file.name) || file.size < 1 || file.size > 2_000_000)
    throw failure('请选择不超过 2 MB 的 ZIP 文件；未发送创建请求。');
  const raw = new Uint8Array(await file.arrayBuffer());
  const sha256 = await digest(raw);
  const p = pendingSchema.parse({format:'creator-creation/v1',kind:'zip',route:'/skills/import',
    bytes:raw.length,sha256,filename:file.name.slice(0,255),key:newKey(),at:Date.now(),
    requestHash:await digest(utf8(JSON.stringify({bytes:raw.length,sha256})))});
  return {pending:p,raw}; // raw stays only in this call stack; never serialize it.
}
export async function checkCreation(p:PendingCreation):Promise<CreationStatus> {
  return u('GET','/skills/creation-status?' + new URLSearchParams({
    route:p.route,key:p.key,requestHash:p.requestHash,
  }));
}
export async function sendCreation(p:PendingCreation,raw?:Uint8Array,scope=creationScope()) {
  if (p.kind === 'json') {
    let body:unknown;
    try { body = JSON.parse(p.bodyJSON); } catch { throw failure('原创建内容已损坏，没有重发。'); }
    if (JSON.stringify(body)!==p.bodyJSON || await digest(utf8(p.bodyJSON))!==p.requestHash)
      throw failure('原创建内容的指纹不一致，没有重发。');
    if(!stillCreationScope(scope))throw failure('账户或空间已变化，原请求未重发。');
    return u<{skillId:string;preview?:unknown}>('POST',p.route,body,{idem:p.key});
  }
  if (!raw || raw.length!==p.bytes || await digest(raw)!==p.sha256 ||
      await digest(utf8(JSON.stringify({bytes:p.bytes,sha256:p.sha256})))!==p.requestHash)
    throw failure('请重新选择与原请求内容相同的 ZIP 文件，没有重发。');
  if(!stillCreationScope(scope))throw failure('账户或空间已变化，原请求未重发。');
  return u<{skillId:string;preview?:unknown}>('POST',p.route,undefined,{raw,idem:p.key});
}
export async function reselectZIP(p:PendingCreation,file:File):Promise<Uint8Array> {
  // Names/lastModified are deliberately not identity checks; renamed identical bytes are acceptable.
  if (p.kind!=='zip' || file.size!==p.bytes || file.size>2_000_000)
    throw failure('所选文件与原 ZIP 不一致，没有重发。');
  const raw = new Uint8Array(await file.arrayBuffer());
  if (await digest(raw)!==p.sha256) throw failure('所选文件与原 ZIP 不一致，没有重发。');
  return raw;
}
export function uncertainCreation(error:UError) {
  return error.status===0 || error.status>=500 || error.status===401 || error.status===403 ||
    ['NETWORK','UNKNOWN','IDEMPOTENCY_CONFLICT','UNAUTHORIZED','FORBIDDEN'].includes(error.code);
}
