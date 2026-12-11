// 破局AI report L5/E3 (2026-11-07): after switching from self A to self B, which of A's content reaches a new request, and from
// where — checked in the actual request, not in the reply. Fictional markers in: A's résumé, A's goal, a reply written with
// A, a draft written with A (which quotes the résumé), B's material. "The owner can see it" and "the model may use it" are
// checked separately. Records current behaviour; synthetic provider, isolated database, no real model.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const MK={resume:'MK-A-RESUME-7731',goal:'MK-A-GOAL-4410',reply:'MK-A-REPLY-9022',draft:'MK-A-DRAFT-5518',b:'MK-B-MAT-1209'};
const seen=[];let next=null;
const wrap=o=>({status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const chat=t=>({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]});
const h=await createIslandHost({owner:'b27-switch-markers',caller:async body=>{const name=body.text?.format?.name??'chat',ctx=JSON.parse(body.input[1].content);seen.push({name,ctx,raw:body.input.map(m=>String(m.content)).join('\n')});const f=next;next=null;if(!f)throw Error('unexpected '+name);return wrap(f(ctx));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const world=()=>req('GET','/world?topics=1');
// Where each marker appears in a request: top-level key of the request data (or the system/turn text).
function where(s){const out={};const walk=(v,p)=>{if(typeof v==='string'){for(const [k,m] of Object.entries(MK))if(v.includes(m))(out[k]??=new Set()).add(p.split(/[.[]/)[0]);return;}if(Array.isArray(v))v.forEach(x=>walk(x,p));else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))walk(x,p?p+'.'+k:k);};walk(s.ctx,'');for(const k of Object.keys(MK))if(!out[k]&&s.raw.includes(MK[k]))(out[k]=new Set()).add('(请求的其他部分)');return Object.fromEntries(Object.entries(out).map(([k,v])=>[k,[...v].sort()]));}
try{
 const ws=async name=>req('POST','/workspaces',op({profileId:null,profileVersion:null,name,idea:'合成设定',purpose:'合成用途',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}));
 const wa=await ws('合成申请分身A'),A=wa.self,wb=await ws('合成求职分身B'),B=wb.self;
 const ev=(await req('POST',`/workspaces/${wa.workspace.id}/notes`,op({baseVersion:wa.workspace.version,text:'【合成】目标 '+MK.goal}))).event;
 await req('POST','/memories',op({selfId:A.id,sourceEventId:ev.id,text:'【合成】申请研究室 '+MK.goal,subject:'self',kind:'preference',guidance:{role:'goal',state:'confirmed',deadline:'2026-12-01'}}));
 await req('POST','/materials',op({selfId:A.id,title:'合成简历A',text:'【合成】简历：课程项目 '+MK.resume,attitude:'reference'}));
 await req('POST','/materials',op({selfId:B.id,title:'合成求职资料B',text:'【合成】求职意向 '+MK.b,attitude:'reference'}));
 const fresh=async s=>(await world()).selves.find(x=>x.id===s.id),link=async(task,s,replace)=>{const v=await fresh(s);return(await req('POST',`/temporary-tasks/${task.id}/assign`,op({baseVersion:task.version,selfId:v.id,selfVersion:v.version,lifecycleVersion:v.lifecycleVersion??0,...replace?{replace:true}:{}}))).task;};
 let task=(await req('POST','/temporary-tasks',op({text:'【合成】研究室申请'}))).task;const T='/temporary-tasks/'+task.id;
 task=await link(task,A);
 next=()=>chat('【合成】按你的简历先写研究兴趣 '+MK.reply);task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'今天做什么？',selfId:A.id}))).task;
 let s=seen.at(-1),w=where(s);eq(w.resume,['materials'],'with A: résumé comes as A\'s material');eq(w.goal,['memories','selfDeadlines'].filter(k=>w.goal.includes(k)),'with A: goal comes as A\'s memory');ok(!w.b,'with A: nothing of B');
 next=()=>({title:'准备清单',sections:[{title:'今天',body:'- [ ] 用简历里的课程项目（'+MK.resume+'）写研究兴趣 '+MK.draft,basis:[]},{title:'本周',body:'- [ ] 联系老师',basis:[]}]});
 task=(await req('POST',T+'/navigator/deliver',op({baseVersion:task.version,kind:'prep'}))).task;const art=(await req('GET',T+'/artifacts')).items[0].artifact;
 // Switch to B.
 task=await link(task,B,true);eq(task.assignment.selfId,B.id,'switched to B');
 // 1 ordinary chat with B
 next=()=>chat('【合成】按B回答。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'接下来做什么？',selfId:B.id}))).task;
 s=seen.at(-1);w=where(s);const chatB=w;
 eq(Object.keys(w).sort(),['b'],'B chat: only B\'s marker; none of A\'s résumé, goal, reply or draft: '+JSON.stringify(w));
 // 2 revision of the draft written with A, while B is linked
 next=ctx=>({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'expression',explanation:'缩短',sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'keep',reason:'不变',title:x.title,body:''}))});
  // 2026-11-08 old-draft rule: the first revision under another self is refused before any model call; the owner confirms once.
 {const n0=seen.length,r0=await req('POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:art.id,text:'请把这份清单改短一点。'}),409);eq(r0.error.code,'artifact_self_consent','revising A\'s draft under B needs confirmation first');eq(seen.length,n0,'refused before any model call');
  const env=(await req('GET',T+'/artifacts')).items.find(e=>e.artifact.id===art.id);await req('POST',`${T}/artifacts/${art.id}/self-consent`,op({revisionId:env.artifact.currentRevisionId,selfIds:env.selfUse.needs.map(w=>w.selfId)}));task=(await req('GET',T)).task;}
 task=(await req('POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:art.id,text:'请把这份清单改短一点。'}))).task;
 s=seen.at(-1);w=where(s);const reviseB=w;
 eq(w.draft,['artifact'],'B revising A\'s draft: the draft text is in the request as the draft being revised');
 eq(w.resume,['artifact'],'B revising A\'s draft: A\'s résumé marker comes indirectly, only through that draft text');
 ok(!w.goal&&!w.reply,'B revising A\'s draft: A\'s goal and A\'s reply are not in the request');
 ok(w.b?.includes('materials'),'B revising: B\'s material is in');
 // 3 what the owner can see, separately: the draft, its versions and the earlier reply stay visible.
 const arts=(await req('GET',T+'/artifacts')).items;ok(arts[0].artifact.revisions[0].content.includes(MK.draft),'owner can still open the draft written with A');
 const msgs=(await req('GET',T)).task.messages;ok(msgs.some(m=>m.role==='assistant'&&m.text.includes(MK.reply)),'owner can still read the reply written with A');
 ok(msgs.find(m=>m.selfContext?.selfId===A.id),'the reply\'s request records it was written with A');
 // 4 unlink: chat carries none of A or B
 task=(await req('GET',T)).task;task=(await req('POST',`${T}/navigator/feedback/${task.navigator.feedback.at(-1).id}/decline`,op({baseVersion:task.version}))).task;
 task=(await req('POST',T+'/unlink',op({baseVersion:task.version}))).task;
 next=()=>chat('【合成】不用分身。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'不用分身说说。'}))).task;
 const unlinked=where(seen.at(-1));eq(unlinked,{},'unlinked chat: no marker at all');
 // 5 the owner links A again: A's content is allowed again (explicit re-authorisation)
 task=await link(task,A);next=()=>chat('【合成】回到A。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'回到申请这件事。',selfId:A.id}))).task;
 const relinked=where(seen.at(-1));ok(relinked.resume?.includes('materials')&&relinked.goal?.includes('memories')&&relinked.reply?.includes('events'),'re-linked A: résumé, goal and the earlier reply with A are sent again: '+JSON.stringify(relinked));ok(!relinked.b,'re-linked A: nothing of B');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:seen.length,realProviderCalls:0,where:{chatB,reviseB,unlinked,relinked},scope:'After switching selves: chat requests carry none of A; revising a draft written with A sends that draft text, which carries A\'s résumé indirectly; A\'s goal and replies do not reach it; the owner can still see all of A\'s history; unlinking sends nothing; re-linking A brings A back.'}));
}finally{await h.close?.();}
