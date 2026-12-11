// Resume only an already requested tutoring job for this trusted owner. No global tick or new paid request.
import type {Database} from '../store';
import {DEMO_PREFIX,type Env} from './db';
import {runDueJobs} from './jobs';

export function requestedTutorTargets(path:string,method:string,data:any):string[]{
 if(!/^\/api\/v2\/guidance\/[\w-]+\/steps\/[\w-]+\/tutor$/.test(path))return[];
 const ids:unknown[]=method==='POST'&&data?.state==='queued'?[data.questionId]:method==='GET'&&Array.isArray(data?.questions)?data.questions.filter((q:any)=>q.state==='queued').map((q:any)=>q.id):[];
 return[...new Set(ids.filter((id:unknown):id is string=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id)))].slice(0,2);
}
export async function resumeTutorRequests(request:Request,response:Response,db:Database,env:Env,ctx:{waitUntil(promise:Promise<unknown>):void},run:typeof runDueJobs=runDueJobs){
 const owner=request.headers.get('oai-authenticated-user-id');
 const path=new URL(request.url).pathname;
 if(!owner||!response.ok||!/^\/api\/v2\/guidance\/[\w-]+\/steps\/[\w-]+\/tutor$/.test(path))return;
 const envelope=await response.clone().json() as {data?:unknown};
 const isDemo=request.headers.get('x-poju-space')==='demo'||request.method==='GET'&&new URL(request.url).searchParams.get('space')==='demo';
 const scopedOwner=isDemo?DEMO_PREFIX+owner:owner;
 for(const targetId of requestedTutorTargets(path,request.method,envelope.data))ctx.waitUntil(run(db,env,{owner:scopedOwner,targetId,kinds:['guide.tutor'],maxSlices:2,budgetMs:25000}).catch(()=>undefined));
}
