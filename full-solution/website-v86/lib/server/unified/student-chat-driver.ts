import type {Database} from '../store';
import {DEMO_PREFIX,type Env} from './db';
import {runDueJobs} from './jobs';
const PATH=/^\/api\/v2\/workspace\/conversations\/[\w-]+$/;
export function requestedStudentChats(path:string,method:string,data:any):string[]{
 if(!PATH.test(path))return[];
 const ids:unknown[]=method==='POST'&&data?.state==='queued'?[data.messageId]:method==='GET'&&Array.isArray(data?.messages)?data.messages.filter((x:any)=>x.state==='queued').map((x:any)=>x.id):[];
 return [...new Set(ids.filter((x:unknown):x is string=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x)))].slice(0,2);
}
export async function resumeStudentChats(request:Request,response:Response,db:Database,env:Env,ctx:{waitUntil(p:Promise<unknown>):void},run:typeof runDueJobs=runDueJobs,refresh?:()=>Promise<Response>){
 const owner=request.headers.get('oai-authenticated-user-id'),url=new URL(request.url);
 if(!owner||!response.ok||!PATH.test(url.pathname)||request.method!=='GET')return response;
 const envelope=await response.clone().json() as {data?:unknown};
 const demo=request.headers.get('x-poju-space')==='demo'||request.method==='GET'&&url.searchParams.get('space')==='demo';
 const ids=requestedStudentChats(url.pathname,request.method,envelope.data);if(!ids.length)return response;
 // Keep the HTTP response open while awaiting a bounded slice. Whitespace is legal before a JSON envelope and
 // prevents an idle response without pretending model tokens or tool progress. POST still acknowledges promptly.
 const tasks=Promise.all(ids.map(targetId=>run(db,env,{owner:demo?DEMO_PREFIX+owner:owner,targetId,kinds:['student.workspace_chat'],maxSlices:2,budgetMs:25000}).catch(()=>undefined)));
 ctx.waitUntil(tasks);
 if(!refresh){await tasks;return response;}
 const encoder=new TextEncoder();let timer:ReturnType<typeof setInterval>|undefined,closed=false;
 const stream=new ReadableStream<Uint8Array>({
  start(controller){controller.enqueue(encoder.encode(' '));timer=setInterval(()=>{if(!closed)try{controller.enqueue(encoder.encode(' '));}catch{closed=true;clearInterval(timer);}},8000);
   void tasks.then(async()=>{if(closed)return;const latest=await refresh();if(!closed){controller.enqueue(encoder.encode(await latest.text()));controller.close();}}).catch(error=>{if(!closed)controller.error(error);}).finally(()=>{closed=true;clearInterval(timer);});
  },cancel(){closed=true;clearInterval(timer);},
 });
 const headers=new Headers(response.headers);for(const name of ['Content-Length','Content-Encoding','ETag','Last-Modified'])headers.delete(name);
 return new Response(stream,{status:response.status,headers});
}
