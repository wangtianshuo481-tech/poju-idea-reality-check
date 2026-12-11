import {z} from 'zod';
import type {Draft, Self} from '../world-types';
import type {SelfWorkspace} from '../studio-types';
import type {Topic} from '../topic-types';
import {creationRequestHash, profileContextVersion} from '../studio-types';
import {fail, generation, list, mutate, now, object, ownerMeta, parse, put, replay, required, sha, uuid, type Database, type Meta} from './store';

interface Context {db: Database; owner: string}
const ident=z.string().min(1).max(100).regex(/^[\w-]+$/);
const positive=z.number().int().positive();
const startSchema=z.object({
  generation:positive, operationId:ident.min(8), selfVersion:positive,
  workspaceVersion:positive, profileContextVersion:positive,
  text:z.string().max(4000), openAttachments:z.boolean().optional()
}).strict().refine(value=>value.openAttachments===true||!!value.text.trim());
const receiptSchema=z.object({generation:z.string().regex(/^[1-9]\d*$/).transform(Number).refine(Number.isSafeInteger),requestHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
function read<S extends z.ZodTypeAny>(schema:S, value:unknown):z.output<S>{const result=schema.safeParse(value);if(!result.success)fail(400,'start_task_input','请检查任务内容和分身范围；输入仍保留。');return result.data;}
async function existingMeta(c:Context):Promise<Meta>{const m=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();if(!m)fail(404,'start_task_scope','尚未找到当前账户，请重新打开。');return {...m,...(c.db.requestLifecycle?{requestLifecycle:c.db.requestLifecycle}:{})};}
async function ownerKey(c:Context){return(await sha('island-owner:'+c.owner)).slice(0,32);}
export async function startTask(c:Context,selfId:string,body:unknown){
  read(ident,selfId);const p=read(startSchema,body),m=await ownerMeta(c.db,c.owner);generation(m,p.generation);
  const binding={route:'start-task',selfId,...p},requestHash=await creationRequestHash(binding);
  const prior=await replay<any>(c.db,m,p.operationId,binding);
  if(prior){await required<Self>(c.db,m,'self',selfId);return prior;}
  const actor=await required<Self>(c.db,m,'self',selfId);
  if(actor.version!==p.selfVersion)fail(409,'start_task_self_changed','分身已有变化，任务原文保留，请重新核对。');
  const workspaces=await list<SelfWorkspace>(c.db,m,'workspace',selfId,2),workspace=workspaces[0];
  if(!workspace||workspaces.length!==1||workspace.version!==p.workspaceVersion||profileContextVersion(workspace)!==p.profileContextVersion)
    fail(409,'start_task_workspace_changed','分身的资料范围尚未启用或已有变化；没有发送，原文保留。');
  const counts=await c.db.prepare("SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN self_id=? THEN 1 ELSE 0 END),0) AS scoped FROM island_objects WHERE owner=? AND generation=? AND kind='topic'").bind(selfId,m.owner,m.generation).first<{total:number;scoped:number}>();
  if((counts?.total??0)>=128||(counts?.scoped??0)>=16)fail(413,'topic_limit','这个分身的话题已达上限；已有任务和输入都保留。');
  const stamp=now(),topic:Topic={id:uuid(),selfId,title:p.text.trim().split('\n')[0].slice(0,64)||'新的任务',status:'active',version:1,epoch:1,createdAt:stamp,updatedAt:stamp};
  const draft:Draft={selfId,topicId:topic.id,topicEpoch:topic.epoch,text:p.text,version:1,operationId:p.operationId,updatedAt:stamp,preparation:{version:1,lifecycleVersion:actor.lifecycleVersion??0,profileContextVersion:profileContextVersion(workspace),profileId:workspace.profileId,profileVersion:workspace.profileVersion,materials:[],policy:'none'}};
  const result={ownerKey:await ownerKey(c),generation:m.generation,selfId,operationId:p.operationId,requestHash,topic,draft};
  return mutate(c.db,m,p.operationId,binding,result,[put('topic',topic),{kind:'draft',id:topic.id,selfId,version:1,createdAt:stamp,value:draft}]);
}
export async function startTaskReceipt(c:Context,selfId:string,operationId:string,url:URL){
  read(ident,selfId);read(ident.min(8),operationId);
  const params:Record<string,string>={};for(const [key,value] of url.searchParams){if(!(key==='generation'||key==='requestHash')||key in params)fail(400,'start_task_input','操作核对信息不完整。');params[key]=value;}
  const p=read(receiptSchema,params),m=await existingMeta(c);generation(m,p.generation);await required<Self>(c.db,m,'self',selfId);
  const row=await c.db.prepare('SELECT data FROM island_operations WHERE owner=? AND generation=? AND id=?').bind(c.owner,m.generation,operationId).first<{data:string}>();
  if(!row)fail(404,'start_task_pending','尚未找到原操作；不会自动再建任务，请稍后核对。');
  const result=parse<any>(row.data);
  if(result.ownerKey!==await ownerKey(c)||result.generation!==m.generation||result.selfId!==selfId||result.operationId!==operationId||result.requestHash!==p.requestHash||result.topic?.selfId!==selfId||result.draft?.selfId!==selfId||result.draft?.topicId!==result.topic?.id)
    fail(409,'start_task_scope','原任务回执与当前范围不一致；没有新建或发送。');
  const topic=await object<Topic>(c.db,m,'topic',result.topic.id),draft=await object<Draft>(c.db,m,'draft',result.topic.id);
  if(!topic||topic.selfId!==selfId||!draft||draft.selfId!==selfId||draft.topicId!==topic.id)fail(409,'start_task_changed','任务或草稿已发生变化，请从最近工作重新打开。');
  return {...result,topic,draft};
}
export async function startTaskDispatch(c:Context,method:string,path:string,body:unknown,url:URL){
  const start=path.match(/^\/selves\/([\w-]+)\/start-task$/);if(start&&method==='POST')return{handled:true,result:await startTask(c,start[1],body)};
  const receipt=path.match(/^\/selves\/([\w-]+)\/start-task-operations\/([\w-]+)$/);if(receipt&&method==='GET')return{handled:true,result:await startTaskReceipt(c,receipt[1],receipt[2],url)};
  return{handled:false};
}
