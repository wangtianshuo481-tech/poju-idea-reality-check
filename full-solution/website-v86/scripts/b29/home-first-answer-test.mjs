// 2026-11-09 (5174 demo copy): the home page's first answer. Proves from what the model actually receives:
//  1 a self can be previewed before any task exists (read-only, no model call, only the owner's own selves);
//  2 direct start: the first request carries only this input — no goal, material or method of any self;
//  3 start with a self: the first request carries exactly the confirmed goal, the materials left ticked and the method
//    picked from that self; an unticked material is not sent;
//  4 a "先做什么" question gets the short instruction (one action with its basis, facts vs unconfirmed causes); an explicit
//    request to write and an ordinary remark do not.
// Synthetic provider, isolated database, no real model.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),L='【合成】';
const seen=[];
const wrap=o=>({status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const chat=t=>wrap({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]});
const h=await createIslandHost({owner:'b29-home-first',caller:async body=>{const ctx=JSON.parse(body.input[1].content);seen.push({ctx,system:String(body.input[0].content)});return chat(L+'回复');}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const ASK='我投了几轮简历都没有面试，今天只有 25 分钟，我先做什么？';
const CV=L+'简历：项目二：校园App可用性测试，任务成功率从62%提升到81%。没有作品集。标识 MK-CV-2207';
const REC=L+'投递记录：投了12个岗位，收到0个面试邀请。\n1. 甲科技 用户研究员（社招，要求3年以上经验）— 简历未通过 标识 MK-REC-5531';
try{
 const ws=(await req('POST','/workspaces',op({profileId:null,profileVersion:null,name:L+'求职分身',idea:L+'找用户研究岗位',purpose:'合成',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}))).self;
 const live=async()=>(await req('GET','/world?topics=1')).selves.find(x=>x.id===ws.id);
 let run=(await req('POST','/runs',op({selfId:ws.id,baseVersion:(await live()).version,kind:'talk',text:L+'我想在2027年3月底前拿到用户研究岗位的offer',materialIds:[],capabilityPolicy:'none'}))).run;if(run.status==='ready')await req('POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));
 const said=(await req('GET','/world?topics=1')).events.find(e=>e.runId===run.id&&e.type==='user');
 const goal=(await req('POST','/memories',op({selfId:ws.id,sourceEventId:said.id,text:L+'2027年3月底前拿到用户研究岗位的offer',subject:'self',kind:'preference',guidance:{role:'goal',state:'confirmed',deadline:'2027-03-31'}}))).memory;
 const cv=(await req('POST','/materials',op({selfId:ws.id,title:'简历（合成）',text:CV,attitude:'reference'}))).material;
 const rec=(await req('POST','/materials',op({selfId:ws.id,title:'投递记录（合成）',text:REC,attitude:'reference'}))).material;
 const entry=(await req('GET','/capabilities/skill-library')).entries.find(e=>e.name==='求职准备');ok(entry,'the platform library has 求职准备');
 await req('POST','/capabilities/skill-library/install',op({selfId:ws.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));

 // 1 preview before a task exists
 let n=seen.length;const pv=(await req('GET',`/temporary-task-self-preview?generation=1&selfId=${ws.id}`)).scope;
 eq(seen.length,n,'preview calls no model');
 eq([pv.goals.map(g=>[g.text,g.used]),pv.materials.map(m=>m.title).sort(),pv.methods.some(m=>/求职下一步取舍/.test(m.label)&&m.available)],[[[goal.text,true]],['投递记录（合成）','简历（合成）'],true],'preview: the confirmed goal, both materials, the methods');
 const other=await h.http('GET',`/temporary-task-self-preview?generation=1&selfId=${ws.id}`,undefined,{owner:'b29-someone-else'});ok(other.status!==200,'another account cannot preview this self');
 await req('GET','/temporary-task-self-preview?generation=1&selfId=no-such-self',undefined,404);
 await req('GET',`/temporary-task-self-preview?generation=1&selfId=${ws.id}&x=1`,undefined,400);

 // 2 direct start
 let t=(await req('POST','/temporary-tasks',op({text:ASK}))).task;
 t=(await req('POST',`/temporary-tasks/${t.id}/send`,op({baseVersion:t.version,text:ASK}))).task;
 let s=seen.at(-1),all=JSON.stringify(s.ctx);
 ok(!all.includes('MK-CV-2207')&&!all.includes('MK-REC-5531')&&!all.includes('2027年3月底前')&&!s.ctx.activeSkill,'direct start: no goal, material or method of the self');
 ok(s.system.includes('本人在问先做什么')&&s.system.includes('已经证实的原因'),'direct start: the 先做什么 instruction is there');

 // 3 start with the self: untick the résumé, pick 求职下一步取舍 — the same calls the home page makes before the first send
 t=(await req('POST','/temporary-tasks',op({text:ASK}))).task;const self=await live();
 t=(await req('POST',`/temporary-tasks/${t.id}/assign`,op({baseVersion:t.version,selfId:self.id,selfVersion:self.version,lifecycleVersion:self.lifecycleVersion??0}))).task;
 const pick=pv.methods.find(m=>/求职下一步取舍/.test(m.label));
 t=(await req('POST',`/temporary-tasks/${t.id}/methods`,op({baseVersion:t.version,selection:pick.selection,fromSelf:{bindingId:pick.bindingId}}))).task;
 n=seen.length;t=(await req('POST',`/temporary-tasks/${t.id}/send`,op({baseVersion:t.version,text:ASK,selfId:self.id}))).task;eq(seen.length,n+1,'one model call for the first answer');
 s=seen.at(-1);all=JSON.stringify(s.ctx);
 ok(all.includes('MK-CV-2207')&&all.includes('MK-REC-5531'),'with the self: both materials are in the first request');
 ok((s.ctx.memories??[]).some(m=>m.text===goal.text),'with the self: the confirmed goal is in the first request');
 ok(/求职下一步取舍/.test(s.ctx.activeSkill?.name??''),'with the self: the picked method is in the first request');
 ok(t.messages.find(m=>m.role==='user')?.selfContext?.materials.length===2,'the request records what the self supplied');
 // the same, with the résumé unticked
 t=(await req('POST','/temporary-tasks',op({text:ASK}))).task;
 t=(await req('POST',`/temporary-tasks/${t.id}/assign`,op({baseVersion:t.version,selfId:self.id,selfVersion:self.version,lifecycleVersion:self.lifecycleVersion??0}))).task;
 t=(await req('POST',`/temporary-tasks/${t.id}/self-scope`,op({baseVersion:t.version,sourceId:cv.id,use:false}))).task;
 t=(await req('POST',`/temporary-tasks/${t.id}/methods`,op({baseVersion:t.version,selection:pick.selection,fromSelf:{bindingId:pick.bindingId}}))).task;
 t=(await req('POST',`/temporary-tasks/${t.id}/send`,op({baseVersion:t.version,text:ASK,selfId:self.id}))).task;
 all=JSON.stringify(seen.at(-1).ctx);ok(!all.includes('MK-CV-2207')&&all.includes('MK-REC-5531'),'résumé unticked: only the application record is sent');
 eq(t.messages.find(m=>m.role==='user').selfContext.materials.map(m=>m.title),['投递记录（合成）'],'and the request records only that one');
 const view=(await req('GET',`/temporary-tasks/${t.id}/self-context?generation=1`)).scope;eq(view.materials.map(m=>[m.title,m.used]).sort(),[['投递记录（合成）',true],['简历（合成）',false]],'关于我 in the task shows the same scope, still adjustable');

 // 4 the instruction only for "先做什么"
 for(const [text,want] of [['今天只有半小时，两个项目的交付时间撞在一起，我先做什么？',true],['帮我写一份简历初稿',false],['谢谢，我明白了',false]]){
  let x=(await req('POST','/temporary-tasks',op({text}))).task;x=(await req('POST',`/temporary-tasks/${x.id}/send`,op({baseVersion:x.version,text}))).task;
  eq(seen.at(-1).system.includes('本人在问先做什么'),want,'instruction for: '+text);}
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:seen.length,realProviderCalls:0}));
}finally{await h.close?.();}
