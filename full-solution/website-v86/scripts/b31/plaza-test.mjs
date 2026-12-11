// 2026-11-10 分身广场 / 分身工作室 / 分身动态: one talk with a self through the same run/advance contract the studio page
// uses (synthetic provider), then what the plaza model shows — each self's state and "doing" line, and one time line in
// which the owner's goal notes do not appear as chat, old change notes are said plainly, and markdown is not shown.
// Isolated database, synthetic provider, no real model.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';
const {plazaModel,changeText,taskStatus}=await import('../../components/poju/poju-plaza-model.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
let calls=0;const REPLY='这周先把简历改成应届可投版。';
const wrap=o=>({status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const h=await createIslandHost({owner:'b31-plaza',caller:async body=>{calls++;const ctx=JSON.parse(body.input[1].content);
 if(ctx.kind==='explore'||ctx.kind==='duet')return wrap({sceneNote:'',beats:ctx.actors.map((a,i)=>({actorId:a.id,action:i?'write':'read',target:i?'desk':'books',line:i?'先写最卡住的那一段。':'先把桌上的材料看一遍。',reason:'合成构想',sourceIds:[]}))});
 return wrap({blocks:[{kind:'paragraph',text:REPLY,sourceIds:[],segmentIds:[]}],nextActions:[]});}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
try{
 const ws=name=>req('POST','/workspaces',op({profileId:null,profileVersion:null,name,idea:name+'的设定',place:'atelier',color:'#244E91',purpose:'用途',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],publicKeywords:'',publicKeywordConsent:false,autoResearch:false,customSkills:[],skills:[]}));
 const a=await ws('求职中的我'),b=await ws('写论文的我');
 const note=(await req('POST',`/workspaces/${a.workspace.id}/notes`,op({baseVersion:a.workspace.version,text:'三月底前拿到 offer'}))).event;
 await req('POST','/memories',op({selfId:a.self.id,sourceEventId:note.id,text:'三月底前拿到 offer',subject:'self',kind:'preference',guidance:{role:'goal',state:'confirmed'}}));
 // talk, exactly as the studio page: POST /runs, then advance until done
 let w=await req('GET','/world');const A=w.selves.find(s=>s.id===a.self.id);
 let run=(await req('POST','/runs',op({selfId:A.id,baseVersion:A.version,kind:'talk',text:'这周最该做什么？',materialIds:[]}))).run;
 eq(calls,1,'one message is one model call');ok(['ready','running'].includes(run.status),'the reply is ready to be kept');
 for(let i=0;['ready','running'].includes(run.status)&&run.index<run.beats.length&&i<6;i++)run=(await req('POST',`/runs/${run.id}/advance`,{generation:1,operationId:`advance-${run.id}-${run.index}`,expectedIndex:run.index})).run;
 eq(run.status,'completed','advancing keeps the reply and closes the run (no further call)');eq(calls,1,'advance does not call the model');
 const hist=await req('GET',`/selves/${A.id}/history`);
 ok(hist.events.some(e=>e.type==='user'&&e.text==='这周最该做什么？')&&hist.events.some(e=>e.type==='speech'&&e.text.includes(REPLY)),'the self\'s history holds the owner\'s line and its reply');
 // plaza
 w=await req('GET','/world');
 const task={id:'t1',title:'## 投递方案',updatedAt:new Date().toISOString(),assignment:{selfId:A.id},messages:[{role:'assistant',text:'## 1. 先做什么 **改简历**',createdAt:new Date().toISOString()}],navigator:{feedback:[{status:'proposed'}],runs:[]}};
 let m=plazaModel(w,[task]);
 const pa=m.selves.find(s=>s.id===A.id),pb=m.selves.find(s=>s.id===b.self.id);
 eq([pa.goals,pa.tasks.length,pa.state],[1,1,'wait'],'a self with a revision waiting shows as waiting for the owner');
 eq(pb.state,'new','a self with nothing done yet is new');eq(pb.doing,'刚建立，还没有一起做过事','and says so');
 ok(!m.feed.some(f=>f.text.includes('你说：三月底前拿到 offer')),'a sentence written for a goal is not shown as chat');
 ok(m.feed.some(f=>f.text==='记下目标：三月底前拿到 offer'),'it is shown once, as the goal');
 ok(m.feed.some(f=>f.who==='you'&&f.text==='你说：这周最该做什么？')&&m.feed.some(f=>f.who==='self'&&f.text.includes(REPLY)),'the talk is in the time line');
 ok(m.feed.some(f=>f.text==='建立了这个分身')&&!m.feed.some(f=>/资料库|生活/.test(f.text)),'old change notes are said plainly');
 ok(!m.feed.some(f=>/##|\*\*/.test(f.text)),'markdown is not shown in the time line');
 // 展开一幕 and 两个分身对话: one call each, beats kept one by one; they show on the plaza as imagined scenes, not chat
 const playAll=async r=>{for(let i=0;['ready','running'].includes(r.status)&&r.index<r.beats.length&&i<6;i++)r=(await req('POST',`/runs/${r.id}/advance`,{generation:1,operationId:`advance-${r.id}-${r.index}`,expectedIndex:r.index})).run;return r;};
 w=await req('GET','/world');let A2=w.selves.find(s=>s.id===A.id);
 let ex=await playAll((await req('POST','/runs',op({selfId:A2.id,baseVersion:A2.version,kind:'explore',text:'我们不急着决定。就从现在的处境，看看接下来一个小片段。',materialIds:[]}))).run);
 eq([ex.status,calls],['completed',2],'展开一幕 is one model call and plays to the end');
 w=await req('GET','/world');A2=w.selves.find(s=>s.id===A.id);const B2=w.selves.find(s=>s.id===b.self.id);
 let du=await playAll((await req('POST','/runs',op({selfId:A2.id,baseVersion:A2.version,kind:'duet',otherSelfId:B2.id,text:'明天只有一小时，你们各自先做什么？',materialIds:[]}))).run);
 eq([du.status,calls,du.beats.length],['completed',3,2],'两个分身对话 is one model call and both selves speak');
 w=await req('GET','/world');m=plazaModel(w,[]);
 ok(m.feed.some(f=>f.kind==='scene'&&f.who==='you'&&f.text.startsWith('你开了一幕：'))&&m.feed.some(f=>f.kind==='scene'&&f.text.startsWith('（构想的一幕）')),'a scene shows as an imagined scene in the time line');
 ok(m.feed.some(f=>f.kind==='scene'&&f.who==='you'&&f.text.startsWith('你请它们聊：'))&&m.feed.filter(f=>f.text.startsWith('（两个分身对话）')).map(f=>f.selfId).sort().join()===[A.id,b.self.id].sort().join(),'both selves of a duet speak in the time line, marked as a duet');
 ok(!m.feed.some(f=>f.kind==='talk'&&/不急着决定|只有一小时/.test(f.text)),'scene prompts are not listed as chat');
 const sa=m.selves.find(s=>s.id===A.id),sb=m.selves.find(s=>s.id===b.self.id);
 ok(sa.lastLine&&sb.lastLine==='先写最卡住的那一段。'&&sb.scene==='书桌旁 · 写点东西','each self keeps its last line and where it is in the scene');
 eq(m.selves.filter(s=>s.state==='running').length,0,'after the scene nobody is shown working');
 m=plazaModel({...w,runs:[...w.runs,{id:'d',kind:'duet',selfId:A.id,otherSelfId:b.self.id,status:'running'}]},[]);
 eq(m.selves.filter(s=>s.state==='running').map(s=>s.doing),['正在和另一个分身对话','正在和另一个分身对话'],'while a duet plays, both selves are shown working');
 // a talk still running makes the self "working"
 m=plazaModel({...w,runs:[{id:'r',kind:'talk',selfId:b.self.id,status:'ready'}]},[]);
 eq([m.selves.find(s=>s.id===b.self.id).state,m.selves.find(s=>s.id===b.self.id).doing],['running','正在和你对话'],'a self is shown working only while a request runs');
 eq([changeText('你让这个自己换了位置。'),changeText('你更新了这个分身的想法、身份授权或技能。其他分身没有改变。')],[null,'更新了分身设定'],'scene-only moves are hidden; settings changes are named plainly');
 eq(taskStatus({navigator:{deliverable:{}}}),'已有方案','task status in plain words');
 // pages
 const dir=new URL('../../components/poju/',import.meta.url);
 for(const f of ['poju-plaza.tsx','poju-studio.tsx']){const s=readFileSync(new URL(f,dir),'utf8');ok(!s.includes('/classic')&&!s.includes('完整版'),f+' stays inside 破局AI');}
 const app=readFileSync(new URL('poju-app.tsx',dir),'utf8');
 ok(app.includes("if(h==='#/plaza')return{page:'plaza'}")&&app.includes(">{t('分身广场')}</a>")&&/#\\\/self\\\//.test(app),'分身广场 and each self\'s studio are pages of 破局AI');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0}));
}finally{await h.close?.();h.cleanup?.();}
