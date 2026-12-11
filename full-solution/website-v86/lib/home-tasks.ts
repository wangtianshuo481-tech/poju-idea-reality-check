import type {StudioWorld} from './studio-types';
import type {Topic} from './topic-types';

export interface RecentHomeTask {selfId:string;selfName:string;topicId?:string;topicEpoch?:number;temporaryTaskId?:string;title:string;description:string;updatedAt:string;}

/** Display only already-authorized data supplied by /world; this is not a model context. */
export function recentHomeTasks(world:StudioWorld,limit=5):RecentHomeTask[]{
 const bySelf=new Map(world.selves.map(s=>[s.id,s]));
 const topics=new Map((world.topics??[]).filter(t=>t.status==='active'&&bySelf.has(t.selfId)).map(t=>[t.id,t]));
 const work=new Map<string,RecentHomeTask>();
 const include=(selfId:string,topicId:string|undefined,at:string,description:string)=>{
  const self=bySelf.get(selfId),topic=topicId?topics.get(topicId):undefined;
  if(!self||topicId&&(!topic||topic.selfId!==selfId)||!Number.isFinite(Date.parse(at)))return;
  const key=topicId??`legacy:${selfId}`,previous=work.get(key);
  if(!previous||at>=previous.updatedAt)work.set(key,{selfId,selfName:self.name,...topic?{topicId:topic.id,topicEpoch:topic.epoch}:{},title:topic?.title??'原有对话',description:description.trim().replace(/\s+/g,' ').slice(0,110),updatedAt:at});
 };
 for(const t of topics.values())include(t.selfId,t.id,t.updatedAt,'打开继续');
 for(const e of world.events)if(e.type==='user'||e.type==='speech')include(e.selfId,e.topicId,e.createdAt,e.text);
 for(const d of world.drafts)if(d.text.trim())include(d.selfId,d.topicId,d.updatedAt,'未发送的输入：'+d.text);
 for(const r of world.runs)if(r.kind==='talk')include(r.selfId,r.topicId,r.updatedAt,r.status==='planning'?'正在处理':r.status==='failed'?'上次回应未完成':r.status==='cancelled'?'上次回应已停止':r.input);
 return [...work.values()].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.title.localeCompare(b.title)).slice(0,limit);
}

export function checkedHomeTask(value:any,world:StudioWorld,selfId:string,operationId:string,requestHash:string,text?:string){
 const t=value?.topic,d=value?.draft;
 if(value?.ownerKey!==world.ownerKey||value?.generation!==world.generation||value?.selfId!==selfId||value?.operationId!==operationId||value?.requestHash!==requestHash||!t||t.selfId!==selfId||typeof t.id!=='string'||!/^\w[\w-]{0,99}$/.test(t.id)||t.status!=='active'||!Number.isInteger(t.version)||t.version<1||!Number.isInteger(t.epoch)||t.epoch<1||!d||d.selfId!==selfId||d.topicId!==t.id||d.topicEpoch!==t.epoch||typeof d.text!=='string'||!Number.isInteger(d.version)||d.version<1||(text!==undefined&&d.text!==text))
  throw new Error('任务回执与当前账号、分身或原输入不一致；输入保留，没有自动发送。');
 return value as {ownerKey:string;generation:number;selfId:string;operationId:string;requestHash:string;topic:Topic;draft:typeof d};
}
