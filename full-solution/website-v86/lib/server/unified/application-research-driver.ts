// Continue only an already requested public-source research job for this authenticated owner.
// Polling never creates research, starts a model call, or runs other owners' queued work.
import type {Database} from '../store';
import {DEMO_PREFIX,type Env} from './db';
import {runDueJobs} from './jobs';

const GUIDE=/^\/api\/v2\/guidance\/[\w-]+\/japan\/application-guide(?:\/(?:answers|start|research))?$/;
export function requestedApplicationResearch(path:string,method:string,data:any):string[]{
 if(!GUIDE.test(path)||!['GET','POST'].includes(method)||!['queued','running'].includes(data?.research?.state))return[];
 const id=data.research.id;
 return typeof id==='string'&&/^jpr-[a-f0-9]{40}$/.test(id)?[id]:[];
}
export async function resumeApplicationResearch(request:Request,response:Response,db:Database,env:Env,ctx:{waitUntil(promise:Promise<unknown>):void},run:typeof runDueJobs=runDueJobs){
 const owner=request.headers.get('oai-authenticated-user-id'),url=new URL(request.url);
 if(!owner||!response.ok||!GUIDE.test(url.pathname)||!['GET','POST'].includes(request.method))return;
 const envelope=await response.clone().json() as {data?:unknown};
 const demo=request.headers.get('x-poju-space')==='demo'||request.method==='GET'&&url.searchParams.get('space')==='demo';
 const scopedOwner=demo?DEMO_PREFIX+owner:owner;
 for(const targetId of requestedApplicationResearch(url.pathname,request.method,envelope.data))ctx.waitUntil(run(db,env,{owner:scopedOwner,targetId,kinds:['japan.application_research'],maxSlices:1,budgetMs:25000}).catch(()=>undefined));
}
