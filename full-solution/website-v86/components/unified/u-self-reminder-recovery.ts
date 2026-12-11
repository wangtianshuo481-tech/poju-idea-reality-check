'use client';
import {z} from 'zod';
import {t} from '../poju/poju-i18n';
import {localDraftScope,newKey,u,type UError} from './u-api';
import {isTimeZone} from '../../lib/unified/reminder-rules';

const pendingSchema=z.object({format:z.literal('self-creation/v1'),key:z.string().regex(/^[\w-]{8,100}$/),at:z.number().int().nonnegative(),
 bodyJSON:z.string().min(2).max(10000),requestHash:z.string().regex(/^[a-f0-9]{64}$/),selfId:z.string().regex(/^[\w-]{1,100}$/).nullable(),
 reminder:z.object({time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),timezone:z.string().min(1).max(64)}).strict().nullable()}).strict();
export type PendingSelfCreation=z.infer<typeof pendingSchema>;
export const selfCreationScope=()=>localDraftScope('self-creation','intake');
const slot=(scope:string,p:PendingSelfCreation)=>scope+':op:'+p.key;
const failure=(message:string,code='STATE_CONFLICT')=>Object.assign(new Error(t(message)),{code,status:code==='VALIDATION_FAILED'?400:409,next:''}) as UError;
function checkScope(scope:string){if(scope!==selfCreationScope()||scope.includes(':unselected:'))throw failure('账户或空间已变化，原操作未重发。');}
async function digest(bodyJSON:string){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bodyJSON));return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function loadSelfCreation(scope:string):PendingSelfCreation|null{
 checkScope(scope);const found:PendingSelfCreation[]=[];
 for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith(scope+':op:'))continue;
  const p=pendingSchema.parse(JSON.parse(localStorage.getItem(key)??'null'));if(key!==slot(scope,p))throw failure('创建恢复记录的编号不一致。');found.push(p);}
 return found.sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key))[0]??null;
}
export function persistSelfCreation(scope:string,p:PendingSelfCreation){
 checkScope(scope);const text=JSON.stringify(pendingSchema.parse(p));const previous=localStorage.getItem(slot(scope,p));
 if(previous!==null){const old=pendingSchema.parse(JSON.parse(previous));if(old.key!==p.key||old.bodyJSON!==p.bodyJSON||old.requestHash!==p.requestHash||JSON.stringify(old.reminder)!==JSON.stringify(p.reminder)||old.selfId!==null&&old.selfId!==p.selfId)throw failure('原操作的恢复记录已变化。');}
 localStorage.setItem(slot(scope,p),text);if(localStorage.getItem(slot(scope,p))!==text)throw failure('本机无法保留恢复记录，未发送创建请求。');
}
export function clearSelfCreation(scope:string,p:PendingSelfCreation){
 checkScope(scope);const raw=localStorage.getItem(slot(scope,p));if(raw!==null&&raw!==JSON.stringify(p))throw failure('恢复记录已变化，没有清除。');localStorage.removeItem(slot(scope,p));
 if(localStorage.getItem(slot(scope,p))!==null)throw failure('操作已确认，但本机恢复记录未清除。');
}
export async function freezeSelfCreation(body:unknown,reminder:PendingSelfCreation['reminder']):Promise<PendingSelfCreation>{
 if(reminder&&!isTimeZone(reminder.timezone))throw failure('不认识这个时区：请用 IANA 时区名，例如 Asia/Tokyo。','VALIDATION_FAILED');
 const bodyJSON=JSON.stringify(JSON.parse(JSON.stringify(body)));
 return pendingSchema.parse({format:'self-creation/v1',key:newKey(),at:Date.now(),bodyJSON,requestHash:await digest(bodyJSON),selfId:null,reminder});
}
/** The initial POST is dispatched once. An unknown response is recovered by the read-only receipt route. */
export async function sendSelfCreation(scope:string,p:PendingSelfCreation){
 if(p.selfId!==null||await digest(p.bodyJSON)!==p.requestHash)throw failure('原创建记录的内容不一致，没有重发。');
 checkScope(scope);persistSelfCreation(scope,p);
 const result=await u<{self:{id:string}}>('POST','/selves',JSON.parse(p.bodyJSON),{idem:p.key,signal:AbortSignal.timeout(20_000)});
 checkScope(scope);const saved={...p,selfId:result.self.id};persistSelfCreation(scope,saved);return saved;
}
export async function checkSelfCreation(scope:string,p:PendingSelfCreation){
 checkScope(scope);const status=await u<{state:'not_found'}|{state:'committed';selfId:string;available:boolean}>('GET','/selves/creation-status?'+new URLSearchParams({key:p.key,requestHash:p.requestHash}));
 checkScope(scope);
 if(status.state==='not_found')throw failure('尚未查到创建回执，原请求可能仍在处理。请稍后只核对结果，不要重复建立。');
 if(!status.available)throw failure('分身曾经建立成功，但现在已不可用；没有重新建立。','NOT_FOUND');
 const saved={...p,selfId:status.selfId};persistSelfCreation(scope,saved);return saved;
}
/** Every retry first reads the saved 分身. It can only add the missing reminder; another client's changes win. */
export async function completeSelfReminder(scope:string,p:PendingSelfCreation){
 checkScope(scope);if(!p.selfId)throw failure('创建结果尚未确认，请先核对结果。');
 if(!p.reminder){clearSelfCreation(scope,p);return p.selfId;}
 const {self}=await u<any>('GET','/selves/'+p.selfId);checkScope(scope);
 const intent=p.reminder,existing=self.reminder;
 if(existing){
  if(existing.state!=='active'||existing.rule?.kind!=='daily'||existing.rule.time!==intent.time||existing.timezone!==intent.timezone)
   throw failure('分身已经有另一份提醒设置，未覆盖。请打开分身核对时间或暂停状态。','VERSION_CONFLICT');
 }else{
  await u('PUT',`/selves/${p.selfId}/reminder`,{...intent,version:null,reminderId:null},{signal:AbortSignal.timeout(20_000)});checkScope(scope);
 }
 clearSelfCreation(scope,p);return self.id as string;
}
export const uncertainSelfCreation=(error:UError)=>!error.status||error.status>=500||['AUTH_REQUIRED','FORBIDDEN','UNKNOWN','IDEMPOTENCY_CONFLICT','STATE_CONFLICT'].includes(error.code);
