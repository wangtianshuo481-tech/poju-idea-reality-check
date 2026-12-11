// The new UI's "关于我" note. Updated 2026-11-07 (linked self): a self used for a task gives the AI its name and settings,
// its confirmed goals and its attached materials (scripts/b26/poju-linked-self-test.mjs covers goals and methods); its other
// chats and unconfirmed memories are not read. This pins that note to what the server sends,
// on both paths a task uses: the ordinary send and the navigator (write a draft). Synthetic provider, isolated database.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++},id=()=>crypto.randomUUID(),op=x=>({generation:1,operationId:id(),...x});
const seen=[];
const chat=()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成回复。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:7,output_tokens:5,total_tokens:12}});
const draft={title:'合成初稿',sections:[{title:'计划',body:'合成正文。',basis:[]},{title:'下一步',body:'合成下一步。',basis:[]}]};
const h=await createIslandHost({owner:'b25-self-context',caller:async body=>{const name=body.text?.format?.name??'chat';seen.push({name,ctx:JSON.parse(body.input[1].content)});
 return name==='navigator_deliverable_v1'?{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(draft)}]}],usage:{input_tokens:7,output_tokens:5,total_tokens:12}}:chat();}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,JSON.stringify(v.error));return v};
const SELF_MATERIAL='【合成】分身资料：只在周末有空。',TASK_MATERIAL='【合成】这件事的资料：研究计划第一稿。';
const ALLOWED=['id','name','idea','boundaries','place','position','activity','version'];
try{
 const a=await req('POST','/workspaces',op({profileId:null,profileVersion:null,name:'合成分身',idea:'合成分身设定：说话直接',purpose:'合成用途',situationTags:[],situationText:'',situationKind:'imagined',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}));
 await req('POST','/materials',op({selfId:a.self.id,title:'合成分身资料',text:SELF_MATERIAL,attitude:'reference'}));
 // A chat with the self, so it has its own history that must not leak into the task.
 const selfChat='【合成】只在分身对话里说过的话。';
 const self=(await req('GET','/world?topics=1')).selves.find(x=>x.id===a.self.id);await req('POST','/runs',op({selfId:self.id,baseVersion:self.version,kind:'talk',text:selfChat,materialIds:[],capabilityPolicy:'none'}));
 ok((await req('GET','/world?topics=1')).events.some(e=>e.text===selfChat),'the self has its own chat');seen.length=0;
 const world=await req('GET','/world?topics=1');ok(world.materials.some(m=>m.text===SELF_MATERIAL),'the self has its own material');
 let task=(await req('POST','/temporary-tasks',op({text:'【合成】帮我写一份计划。'}))).task;
 const tid=id();task=(await req('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:tid,title:'合成事项资料',text:TASK_MATERIAL,hash:createHash('sha256').update(TASK_MATERIAL).digest('hex')}]}))).task;
 if(!task.materials.find(x=>x.id===tid).selected)task=(await req('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:tid,selected:true}))).task;
 task=(await req('POST',`/temporary-tasks/${task.id}/assign`,op({baseVersion:task.version,selfId:a.self.id,selfVersion:a.self.version,lifecycleVersion:a.self.lifecycleVersion??0}))).task;
 eq(task.assignment.selfId,a.self.id,'the task is linked to the self');
 // Ordinary send.
 task=(await req('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'【合成】先说说思路。',selfId:a.self.id}))).task;
 // Navigator: write a draft.
 task=(await req('POST',`/temporary-tasks/${task.id}/navigator/deliver`,op({baseVersion:task.version,kind:'document',request:'写成计划。'}))).task;
 eq(seen.map(s=>s.name),['island_chat_reply_v4','navigator_deliverable_v1'],'one send and one draft');
 for(const {name,ctx} of seen){
  const all=JSON.stringify(ctx),actor=ctx.actors?.[0];
  eq(actor?.id,a.self.id,`${name}: the linked self is the actor`);eq(actor.name,'合成分身',`${name}: its name is sent`);eq(actor.idea,'合成分身设定：说话直接',`${name}: its idea (设定) is sent`);
  ok(Object.keys(actor).every(k=>ALLOWED.includes(k)),`${name}: only name and settings fields: ${Object.keys(actor).join(',')}`);
  eq(ctx.memories??[],[],`${name}: no memories`);
  ok(all.includes(SELF_MATERIAL),`${name}: the self's attached material is sent (linked self, 2026-11-07)`);
  ok(all.includes(TASK_MATERIAL),`${name}: the task's selected material is sent`);
  ok(!all.includes(selfChat),`${name}: nothing from the self's other chats`);
  ok(!('workspace' in ctx),`${name}: no background workspace`);
 }
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:seen.length,realProviderCalls:0,scope:'A self used for a task gives the AI its name, settings and attached material; no memories without confirmed goals, no other chats or background (send and navigator draft). Matches the 关于我 note.'}));
}finally{await h.close?.();}
