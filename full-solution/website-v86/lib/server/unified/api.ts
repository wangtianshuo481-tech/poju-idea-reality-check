// Unified API under /api/v2 (2026-11-12). Called from app/api/[[...path]]/route.ts after the owner header and same-origin
// checks, and after worker/index.ts's access gate. Every answer is {data, error, request_id}. Writes that start long
// work need an Idempotency-Key: the same key and body return the first answer; the same key with another body is
// refused. The sample space is chosen by the x-poju-space header and lives under its own owner namespace.
import type {ZodTypeAny,output} from 'zod';
import type {Database} from '../store';
import {type Ctx,type Env,DEMO_PREFIX,replayOp,uid} from './db';
import {UnifiedError,NEXT_STEP,ERROR_STATUS,type Envelope} from '../../unified/errors';
import {uFail} from '../../unified/errors';
import type {Lang} from '../../i18n/core';

export type Req={params:Record<string,string>;body:any;query:URLSearchParams;op:{scope:string;key:string;request:unknown}|null;headers:Headers;raw:Uint8Array|null};
export type Handler=(c:Ctx,r:Req)=>Promise<unknown>;
export type Route={method:'GET'|'POST'|'PATCH'|'DELETE'|'PUT';path:string;handler:Handler;idempotency?:'required'|'optional';raw?:boolean;stream?:boolean;
 /** a larger body for this route only (2026-11-16: a video or audio upload, up to 25 MiB) */maxBody?:number};
const ROUTES:{route:Route;re:RegExp;names:string[]}[]=[];
export function addRoutes(rs:Route[]){
 for(const route of rs){const names:string[]=[];const re=new RegExp('^'+route.path.replace(/:(\w+)/g,(_,n)=>{names.push(n);return'([\\w-]{1,100})';})+'$');
  if(!ROUTES.some(x=>x.route.method===route.method&&x.route.path===route.path))ROUTES.push({route,re,names});}
}
export function operationScope(method:string,path:string){const hit=ROUTES.filter(x=>x.route.method===method&&x.re.test(path)).sort((a,b)=>a.names.length-b.names.length)[0];if(!hit)return null;const m=hit.re.exec(path)!;return method+' '+hit.route.path+(hit.names.length?':'+m.slice(1).join(','):'');}
export function routeTable(){return ROUTES.map(x=>`${x.route.method} /api/v2${x.route.path}`);}
/** A streamed answer (server-sent events) or a file; anything else is wrapped in the envelope. */
export class Raw{response:Response;constructor(r:Response){this.response=r;}}

export function parse<S extends ZodTypeAny>(schema:S,value:unknown,message='内容不完整或超出范围，没有保存。'):output<S>{
 const p=schema.safeParse(value);if(!p.success)uFail('VALIDATION_FAILED',message,{fields:[...new Set(p.error.issues.slice(0,8).map(i=>i.path.join('.')||'(body)'))]});
 return p.data;
}
const H={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const MAX_BODY=8*1024*1024;
async function readBody(request:Request,max=MAX_BODY):Promise<Uint8Array>{
 const reader=request.body?.getReader();if(!reader)return new Uint8Array();
 const parts:Uint8Array[]=[];let n=0;
 while(true){const p=await reader.read();if(p.done)break;n+=p.value.byteLength;if(n>max){await reader.cancel();uFail('INVALID_FILE',max>MAX_BODY?'内容超过 25 MiB 上限，没有保存。':'内容超过 8 MiB 上限，没有保存。');}parts.push(p.value);}
 const out=new Uint8Array(n);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return out;
}

export async function handleUnified(request:Request,base:{db:Database;owner:string;accountEmail?:string;env:Env;lang:Lang;say:(m:string)=>string;deps?:Ctx['deps'];now?:()=>number}):Promise<Response>{
 const asked=request.headers.get('x-request-id');const requestId=asked&&/^[\w-]{8,64}$/.test(asked)?asked:uid();
 // EventSource cannot send headers, so a GET may name the space in the query instead.
 const demo=request.headers.get('x-poju-space')==='demo'||(request.method==='GET'&&new URL(request.url).searchParams.get('space')==='demo');
 const c:Ctx={db:base.db,owner:demo?DEMO_PREFIX+base.owner:base.owner,account:base.owner,accountEmail:base.accountEmail,demo,lang:base.lang,env:base.env,requestId,deps:base.deps,now:base.now};
 const send=(status:number,env:Envelope<unknown>)=>new Response(JSON.stringify(env),{status,headers:{...H,'x-request-id':requestId}});
 const errorText=(message:string,next:string)=>({message:base.say(message),next:base.say(next),sourceText:{message,next}});
 // A twin of an idempotent request can pass the replay check before the first one commits, then trip over the first
 // one's effects (2026-11-12 load test). Before answering with an error, look again: if the first answer is stored,
 // the twin gets exactly that answer.
 let op:{scope:string;key:string;request:unknown}|null=null;
 const stored=async()=>{if(!op)return null;try{return await replayOp(c,op.scope,op.key,op.request);}catch{return null;}};
 try{
  const url=new URL(request.url);const path=url.pathname.replace(/^\/api\/v2/,'')||'/';
  // the most specific route wins (fewest path parameters), whatever order the routes were registered in: /guidance/today
  // is never taken for /guidance/:id (v3 D4; in development a reloaded module appends its new routes at the end)
  const hit=ROUTES.filter(x=>x.route.method===request.method&&x.re.test(path)).sort((a,b)=>a.names.length-b.names.length)[0];
  if(!hit){const other=ROUTES.some(x=>x.re.test(path));uFail(other?'STATE_CONFLICT':'NOT_FOUND',other?'这个地址不接受这种请求方式。':'没有这个接口。');}
  const m=hit.re.exec(path)!;const params=Object.fromEntries(hit.names.map((n,i)=>[n,m[i+1]]));
  let body:any=null,raw:Uint8Array|null=null;
  if(request.method!=='GET'&&request.method!=='HEAD'){
   const bytes=await readBody(request,hit.route.maxBody??MAX_BODY);
   if(hit.route.raw)raw=bytes;
   else if(bytes.length){try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{uFail('VALIDATION_FAILED','内容无法读取，请检查后再试。');}}
  }
  const key=request.headers.get('idempotency-key');
  if(key!==null&&!/^[\w-]{8,100}$/.test(key))uFail('VALIDATION_FAILED','Idempotency-Key 的格式不对（8–100 位字母、数字、- 或 _）。');
  if(hit.route.idempotency==='required'&&!key)uFail('VALIDATION_FAILED','这个操作需要 Idempotency-Key，避免重复点击时建出两份。');
  let operationRequest:unknown=body;
  if(raw){operationRequest={bytes:raw.length};if(hit.route.path==='/skills/import'){
   const digest=await crypto.subtle.digest('SHA-256',new Uint8Array(raw).buffer);
   operationRequest={bytes:raw.length,sha256:[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')};
  }}
  op=key?{scope:request.method+' '+hit.route.path+(Object.keys(params).length?':'+Object.values(params).join(','):''),key,request:operationRequest}:null;
  if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return send(again.status,{data:again.response,error:null,request_id:requestId});}
  const result=await hit.route.handler(c,{params,body,query:url.searchParams,op,headers:request.headers,raw});
  if(result instanceof Raw){const r=result.response;const h=new Headers(r.headers);h.set('x-request-id',requestId);h.set('Cache-Control','no-store');h.set('X-Content-Type-Options','nosniff');return new Response(r.body,{status:r.status,headers:h});}
  return send(200,{data:result??null,error:null,request_id:requestId});
 }catch(e){
  if(!(e instanceof UnifiedError&&e.code==='IDEMPOTENCY_CONFLICT')){const again=await stored();if(again)return send(again.status,{data:again.response,error:null,request_id:requestId});}
  if(e instanceof UnifiedError)return send(e.status,{data:null,error:{code:e.code,...errorText(e.message,NEXT_STEP[e.code]),...(e.detail?{detail:safeDetail(e.detail)}:{})},request_id:requestId});
  const msg=String((e as any)?.message??'');
  // A failed catalogue read has no uncertain write to recover. Never label it as a save conflict.
  if(request.method==='GET'&&new URL(request.url).pathname.startsWith('/api/v2/ref/'))
   return send(503,{data:null,error:{code:'PROVIDER_UNAVAILABLE',...errorText('目录暂时无法读取，请重试。','')},request_id:requestId});
  const code=/no such table: u_/i.test(msg)?'PROVIDER_UNAVAILABLE':'STATE_CONFLICT';
  const text=/no such table: u_/i.test(msg)?'新工作台的数据表还没有建立：请用启动程序重新启动一次，它会补上缺少的迁移。':'这次操作没有确认保存，请刷新后重试。';
  const next=code==='PROVIDER_UNAVAILABLE'?'关闭「破局AI」窗口，再双击「启动破局AI.cmd」重新打开。':NEXT_STEP[code];
  return send(code==='PROVIDER_UNAVAILABLE'?503:ERROR_STATUS[code],{data:null,error:{code,...errorText(text,next)},request_id:requestId});
 }
}
/** Detail returned to the page: field names, counts and states only — no provider text, no stack. */
function safeDetail(d:Record<string,unknown>){const out:Record<string,unknown>={};const ok=(x:unknown)=>typeof x==='string'&&x.length<=400;for(const [k,v] of Object.entries(d))if(typeof v==='number'||typeof v==='boolean'||ok(v))out[k]=v;else if(Array.isArray(v)&&v.length<=30&&v.every(ok))out[k]=v;return out;}
