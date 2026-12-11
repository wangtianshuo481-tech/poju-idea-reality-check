import {z} from 'zod';
import type {Run,Self} from '../world-types';
import type {Topic,TopicList,TopicMutation,TopicSelection} from '../topic-types';
import {type Database,type Meta,fail,generation,mutate,object,parse,put,replay,required,sha,uuid,now} from './store';

interface C {db:Database;owner:string;}
const id=z.string().min(1).max(100).regex(/^[\w-]+$/),op=id.min(8),positive=z.number().int().positive(),title=z.string().trim().min(1).max(80);
const createSchema=z.object({generation:positive,operationId:op,title}).strict();
const patchSchema=z.object({generation:positive,operationId:op,baseVersion:positive,title:title.optional(),status:z.enum(['active','archived']).optional()}).strict().refine(p=>p.title!==undefined||p.status!==undefined);
const canonical=(value:unknown)=>JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
async function meta(c:C):Promise<Meta>{const m=await c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();if(!m)fail(404,'not_found','这个分身不存在，或不属于当前账户。');return{...m,...(c.db.requestLifecycle?{requestLifecycle:c.db.requestLifecycle}:{})};}
function read<S extends z.ZodTypeAny>(schema:S,value:unknown):z.output<S>{const p=schema.safeParse(value);if(!p.success)fail(400,'topic_input','话题名称、版本或操作信息不完整；原输入保留。');return p.data;}
async function key(c:C){return(await sha('island-owner:'+c.owner)).slice(0,32);}
async function unchanged(c:C,m:Meta){const current=await meta(c);if(current.generation!==m.generation||current.revision!==m.revision)fail(409,'topic_changed','话题或资料刚有变化，请重新读取；原输入保留。');}
/** Missing topic is the retained original conversation. No old record is rewritten. */
export async function getTopic(c:C,m:Meta,selfId:string,topicId?:string):Promise<Topic>{
 const actor=await required<Self>(c.db,m,'self',selfId);
 if(topicId===undefined)return{id:'legacy',selfId,title:'原有对话',status:'active',version:1,epoch:1,createdAt:actor.createdAt,updatedAt:actor.createdAt,legacy:true};
 if(topicId==='legacy'||!id.safeParse(topicId).success)fail(400,'topic_input','原有对话使用原入口；不能把它伪装成新话题。');
 const topic=await object<Topic>(c.db,m,'topic',topicId);
 if(!topic||topic.selfId!==selfId||topic.legacy||topic.id!==topicId)fail(404,'topic_scope','这个话题不属于当前分身。');
 return topic;
}
export async function validateTopicSelection(c:C,m:Meta,selfId:string,selection:TopicSelection,active=true):Promise<Topic|undefined>{
 if(selection.topicId===undefined&&selection.topicEpoch===undefined)return undefined;
 if(!selection.topicId||selection.topicId==='legacy'||!Number.isSafeInteger(selection.topicEpoch)||Number(selection.topicEpoch)<1)fail(400,'topic_input','话题范围不完整，请重新选择；原输入保留。');
 const topic=await getTopic(c,m,selfId,selection.topicId);
 if(topic.epoch!==selection.topicEpoch)fail(409,'topic_epoch','话题已经归档或重新打开过，请重新读取；旧输入没有自动写回。');
 if(active&&topic.status!=='active')fail(409,'topic_archived','这个话题已归档，原文仍可回看；重新打开后再继续。');
 return topic;
}
/** Stale scope is a normal failed binding at late model completion. */
export async function topicBindingValid(c:C,m:Meta,value:{selfId:string;topicId?:string;topicEpoch?:number}):Promise<boolean>{
 try{await validateTopicSelection(c,m,value.selfId,value);return true;}catch{return false;}
}
async function listTopics(c:C,selfId:string,url:URL):Promise<TopicList>{
 if([...url.searchParams].length)fail(400,'topic_input','话题列表参数无效，请重新打开。');
 const m=await meta(c),legacy=await getTopic(c,m,selfId);
 const rows=(await c.db.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='topic' AND self_id=? ORDER BY created_at,id LIMIT 17").bind(m.owner,m.generation,selfId).all<{data:string}>()).results;
 if(rows.length>16)fail(413,'topic_limit','话题数量超过本版完整读取范围，没有截断。');
 const topics=rows.map(row=>parse<Topic>(row.data));if(topics.some(t=>t.selfId!==selfId||t.id==='legacy'||t.legacy))fail(409,'topic_changed','话题归属无法核对，请重新读取。');
 await unchanged(c,m);return{ownerKey:await key(c),generation:m.generation,selfId,topics:[legacy,...topics]};
}
async function mutation(c:C,selfId:string,topicId:string|undefined,body:unknown):Promise<TopicMutation>{
 const p=topicId?read(patchSchema,body):read(createSchema,body),m=await meta(c);generation(m,p.generation);await required<Self>(c.db,m,'self',selfId);
 const path=`/selves/${selfId}/topics${topicId?'/'+topicId:''}`,method=topicId?'PATCH':'POST',requestHash=await sha(canonical({method,path,body})),binding={route:'topic',selfId,topicId:topicId??null,...p,requestHash};
 const repeated=await replay<TopicMutation>(c.db,m,p.operationId,binding);if(repeated)return repeated;
 let topic:Topic;const writes=[];
 if(topicId){
  const current=await getTopic(c,m,selfId,topicId),input=p as z.output<typeof patchSchema>;
  if(current.version!==input.baseVersion)fail(409,'topic_version','另一处已修改这个话题；名称和选择保留，请先读取新版。');
  const status=input.status??current.status,flipped=status!==current.status;
  topic={...current,...(input.title!==undefined?{title:input.title}:{}),status,version:current.version+1,epoch:current.epoch+(flipped?1:0),updatedAt:now()};
  if(flipped&&status==='archived'){
   const rows=(await c.db.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='run' AND self_id=? AND json_extract(data,'$.topicId')=? AND json_extract(data,'$.status') IN ('planning','ready','running')").bind(m.owner,m.generation,selfId,topicId).all<{data:string}>()).results;
   for(const row of rows){const run=parse<Run>(row.data),next:Run={...run,status:'cancelled',version:run.version+1,updatedAt:now()};writes.push(put('run',next));}
  }
 }else{
  const counts=await c.db.prepare("SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN self_id=? THEN 1 ELSE 0 END),0) AS scoped FROM island_objects WHERE owner=? AND generation=? AND kind='topic'").bind(selfId,m.owner,m.generation).first<{total:number;scoped:number}>();
  if((counts?.total??0)>=128||(counts?.scoped??0)>=16)fail(413,'topic_limit','新话题已达本版上限（每分身16个、账户128个）；原有话题都保留。');
  const stamp=now();topic={id:uuid(),selfId,title:(p as z.output<typeof createSchema>).title,status:'active',version:1,epoch:1,createdAt:stamp,updatedAt:stamp};
 }
 writes.unshift(put('topic',topic));const result={ownerKey:await key(c),generation:m.generation,selfId,topic,operationId:p.operationId,requestHash};
 return mutate(c.db,m,p.operationId,binding,result,writes);
}
async function receipt(c:C,selfId:string,operationId:string,url:URL):Promise<TopicMutation>{
 const params:Record<string,string>={};for(const [k,v]of url.searchParams){if(k!=='generation'||k in params)fail(400,'topic_input','操作核对参数不完整。');params[k]=v;}
 const p=read(z.object({generation:z.string().regex(/^[1-9]\d*$/).transform(Number).refine(Number.isSafeInteger)}).strict(),params),m=await meta(c);generation(m,p.generation);const actor=await required<Self>(c.db,m,'self',selfId);
 const row=await c.db.prepare('SELECT data FROM island_operations WHERE owner=? AND generation=? AND id=?').bind(m.owner,m.generation,operationId).first<{data:string}>();if(!row)fail(404,'topic_operation_pending','尚未找到原话题操作；没有自动重新提交，请稍后再次核对。');
 const stored=parse<any>(row.data);if(stored?._purgedSelf)fail(410,'operation_purged','这个分身已彻底删除，不能恢复旧操作。');
 if(stored?.ownerKey!==await key(c)||stored.generation!==m.generation||stored.selfId!==selfId||stored.operationId!==operationId||!stored.topic||stored.topic.selfId!==selfId||!/^\w[\w-]{0,99}$/.test(stored.topic.id)||!/^[a-f0-9]{64}$/.test(stored.requestHash??''))fail(404,'topic_operation_scope','这次操作不属于当前分身。');
 if((stored._operationLifecycle?.[selfId]??0)!==(actor.lifecycleVersion??0))fail(409,'self_lifecycle_changed','这次操作属于分身删除或恢复前的范围，请读取当前话题。');
 await unchanged(c,m);return{ownerKey:await key(c),generation:m.generation,selfId,topic:stored.topic,operationId,requestHash:stored.requestHash};
}
export async function topicsDispatch(c:C,method:string,path:string,body:unknown,url:URL):Promise<{handled:boolean;result?:unknown}>{
 const operation=path.match(/^\/selves\/([\w-]+)\/topic-operations\/([\w-]+)$/);if(operation&&method==='GET')return{handled:true,result:await receipt(c,operation[1],read(op,operation[2]),url)};
 const match=path.match(/^\/selves\/([\w-]+)\/topics(?:\/([\w-]+))?$/);if(!match)return{handled:false};read(id,match[1]);if(match[2])read(id,match[2]);
 if(method==='GET'&&!match[2])return{handled:true,result:await listTopics(c,match[1],url)};
 if(method==='POST'&&!match[2]||method==='PATCH'&&match[2])return{handled:true,result:await mutation(c,match[1],match[2],body)};
 return{handled:false};
}
