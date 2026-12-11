// 破局AI, 2026-11-07: a task linked to an existing self (synthetic "申请研究室" journey, isolated database, synthetic provider).
// Proves from what the model actually receives:
//  1 without a self the task works and gets nothing of any self;
//  2 linked: the self's confirmed goals, its attached material (résumé) and the method picked from it reach chat, draft
//    and revision; unconfirmed goals, AI understandings, the self's chats, detached materials and the other self do not;
//  3 each request records what the self supplied (ids, versions, fingerprints), and the evidence view still verifies a
//    quote from the résumé;
//  4 a new condition in the task ("截止日期提前了…30分钟") revises the checklist and keeps the owner's own line; the self's
//    goals are not changed; reopening gives the same task, self and latest version;
//  5 leaving out one item, switching to another self and unlinking: later requests carry no earlier self context, and
//    replies written with the earlier self are no longer sent;
//  6 a method disabled in the self stops the task request before any model call (licence/revocation rules unchanged).
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const id=()=>crypto.randomUUID(),op=x=>({generation:1,operationId:id(),...x}),L='【合成】';
const seen=[];let next=null;
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo'}).format(new Date()),DAYS=Math.round((Date.parse('2026-12-01T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
const usage={input_tokens:9,output_tokens:6,total_tokens:15};
const wrap=o=>({status:'completed',usage,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const chat=(text,blocks)=>wrap({blocks:blocks??[{kind:'paragraph',text,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]});
const h=await createIslandHost({owner:'b26-linked-self',caller:async body=>{const name=body.text?.format?.name??'chat',ctx=JSON.parse(body.input[1].content);seen.push({name,ctx,system:String(body.input[0].content),late:body.input.slice(2).filter(m=>m.role==='system').map(m=>String(m.content)).join('\n')});const f=next;next=null;if(!f)throw Error('unexpected model call '+name);return f(ctx,name);}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const world=()=>req('GET','/world?topics=1');
const RESUME=L+'简历：计算机系本科，做过两个人机交互课程项目；英语六级；暂无论文。';
const DETACHED=L+'旧的成绩单（已取消关联）。',B_MAT=L+'求职分身的私有资料：期望薪资。';
const PRIVATE_CHAT=L+'只在申请分身聊天里说过：我其实很紧张。';
const G1T=L+'申请某大学人机交互研究室的硕士，截止日期12月1日',G2T=L+'每天先完成一件申请准备',G3T=L+'也许同时申请另一个研究室',B_GOALT=L+'三个月内找到前端实习';
try{
 // Two selves of the owner. The application self has a chat, goals, materials and a platform method.
 const ws=async(name,idea)=>req('POST','/workspaces',op({profileId:null,profileVersion:null,name,idea,purpose:'合成用途',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}));
 const A=(await ws('合成申请分身','合成设定：认真准备研究室申请')).self,B=(await ws('合成求职分身','合成设定：找实习')).self;
 const talk=async(self,text)=>{const live=(await world()).selves.find(x=>x.id===self.id);next=()=>chat(L+'分身聊天回复。');const run=(await req('POST','/runs',op({selfId:self.id,baseVersion:live.version,kind:'talk',text,materialIds:[],capabilityPolicy:'none'}))).run;if(run.status==='ready')await req('POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));return (await world()).events.find(e=>e.runId===run.id&&e.type==='user');};
 const goal=async(self,src,text,guidance)=>(await req('POST','/memories',op({selfId:self.id,sourceEventId:src.id,text,subject:'self',kind:guidance.state==='considering'?'consideration':'preference',guidance}))).memory;
 const said=await talk(A,PRIVATE_CHAT);
 const G1=await goal(A,said,G1T,{role:'goal',state:'confirmed',deadline:'2026-12-01'}),G2=await goal(A,said,G2T,{role:'next_step',state:'confirmed'}),G3=await goal(A,said,G3T,{role:'goal',state:'considering'});
 const U=(await req('POST','/memories',op({selfId:A.id,sourceEventId:said.id,text:L+'AI理解：用户有些紧张',subject:'self',kind:'fact'}))).memory;
 const resume=(await req('POST','/materials',op({selfId:A.id,title:'合成简历',text:RESUME,attitude:'reference'}))).material;
 let detached=(await req('POST','/materials',op({selfId:A.id,title:'合成旧成绩单',text:DETACHED,attitude:'reference'}))).material;
 detached=(await req('PATCH','/materials/'+detached.id,op({baseVersion:detached.version,attached:false}))).material;eq(detached.attached,false,'one material is detached in the self');
 const bs=await talk(B,L+'求职分身的聊天。');await goal(B,bs,B_GOALT,{role:'goal',state:'confirmed'});await req('POST','/materials',op({selfId:B.id,title:'合成求职资料',text:B_MAT,attitude:'reference'}));
 const entry=(await req('GET','/capabilities/skill-library')).entries.find(e=>e.name==='升学申请整理');ok(entry,'the platform library has 升学申请整理');
 await req('POST','/capabilities/skill-library/install',op({selfId:A.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 const fresh=async s=>(await world()).selves.find(x=>x.id===s.id);
 const forbiddenAlways=[PRIVATE_CHAT,G3T,'AI理解：用户有些紧张',DETACHED,L+'分身聊天回复。',L+'求职分身的聊天。'];
 const noLeak=(ctx,extra,label)=>{const all=JSON.stringify(ctx);for(const t of [...forbiddenAlways,...extra])ok(!all.includes(t),`${label}: does not contain ${t.slice(0,24)}`);};

 // 1 No self: the task works and gets nothing of any self.
 let task=(await req('POST','/temporary-tasks',op({text:'我想申请这个研究室，但不知道今天该做什么'}))).task;const T=`/temporary-tasks/${task.id}`;
 next=()=>chat(L+'先说说是哪个研究室、什么时候截止？');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'我想申请这个研究室，但不知道今天该做什么'}))).task;
 let s=seen.at(-1);eq(s.ctx.actors[0].id,'temporary-assistant','no self: the temporary assistant answers');eq(s.ctx.memories,[],'no self: no goals');eq(s.ctx.materials,[],'no self: no materials');eq(s.ctx.selfDeadlines,undefined,'no self: no deadline');eq(s.late,'','no self: no deadline note');ok(s.system.includes('用户尚未选择分身'),'no self: the prompt says so');ok(!s.system.includes('本事项关联了本人的一个分身'),'no self: no linked-self rule');
 noLeak(s.ctx,[RESUME,G1T,G2T,B_MAT,B_GOALT],'no self');eq(task.messages[0].selfContext,undefined,'no self: no receipt');
 const noSelfReply=task.messages[1].text;

 // 2 What the application self would bring (owner's view, read only).
 let view=(await req('GET',`${T}/self-context?generation=1&selfId=${A.id}`)).scope;
 eq(view.goals.map(g=>g.text),[G1T,G2T],'confirmed goal and next step are listed; the one still being considered is not');
 eq(view.goals[0].deadline,'2026-12-01','the goal keeps its deadline');eq(view.notSent,{unconfirmed:1,understandings:1},'what is never sent is counted');
 eq(view.materials.map(m=>m.title),['合成简历'],'only the attached material');ok(view.methods.length>=1&&view.methods.every(m=>m.available),'the self\'s enabled method is usable');eq(view.linked,false,'not linked yet');
 // Link, and use the self's method for this task.
 let a=await fresh(A);task=(await req('POST',T+'/assign',op({baseVersion:task.version,selfId:a.id,selfVersion:a.version,lifecycleVersion:a.lifecycleVersion??0}))).task;eq(task.assignment.selfId,A.id,'linked');
 const pick=view.methods[0];task=(await req('POST',T+'/methods',op({baseVersion:task.version,selection:pick.selection,fromSelf:{bindingId:pick.bindingId}}))).task;eq(task.selfMethod,{selfId:A.id,bindingId:pick.bindingId},'the method is marked as taken from the self');
 view=(await req('GET',`${T}/self-context?generation=1`)).scope;eq(view.linked,true,'linked view');ok(view.methods.find(m=>m.inUse),'the method shows as in use');

 // Chat with the self: goals, résumé and method reach the model; the reply may quote the résumé.
 const quote='做过两个人机交互课程项目';
 next=ctx=>chat(null,[{kind:'paragraph',text:L+'今天先用你简历里的课程项目写一段研究兴趣。',sourceIds:[resume.id],segmentIds:[],grounding:{kind:'source_statement',quotes:[{sourceId:resume.id,text:quote}]}}]);
 task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'今天具体做什么？',selfId:A.id}))).task;s=seen.at(-1);
 eq(s.ctx.actors[0].id,A.id,'linked: the self is the actor');eq(s.ctx.memories.map(m=>m.text),[G1T,G2T],'linked: exactly the confirmed goals');eq(s.ctx.memories[0].guidance.deadline,'2026-12-01','linked: with the deadline');
 eq(s.ctx.selfDeadlines,[{goalId:G1.id,goal:G1T,deadline:'2026-12-01',daysLeft:DAYS}],'linked: the confirmed deadline is listed on its own, with days left');ok(s.system.includes('selfDeadlines')&&s.system.includes('不适用于它们'),'linked: the prompt says a confirmed deadline counts as provided');ok(s.late.includes('截止 2026-12-01')&&s.late.includes(`还有 ${DAYS} 天`),'linked chat: a deadline note right before the turn');
 const rm=s.ctx.materials.find(m=>m.id===resume.id);ok(rm&&rm.text===RESUME&&rm.bodyProvided,'linked: the résumé text, under its own material id');eq(s.ctx.materials.length,1,'linked: no other material');
 ok(s.ctx.activeSkill?.name&&pick.label.includes(s.ctx.activeSkill.name),'linked: the self\'s method is the active method');ok(s.system.includes('本事项关联了本人的一个分身'),'linked: the linked-self rule is in the prompt');
 ok([G1.id,G2.id,resume.id].every(x=>s.ctx.sourceIds.includes(x)),'linked: goals and résumé are citable sources');
 noLeak(s.ctx,[B_MAT,B_GOALT],'linked chat');
 const asked=task.messages.at(-2),answer=task.messages.at(-1);eq(asked.selfContext.selfId,A.id,'receipt: which self');eq(asked.selfContext.goals.map(g=>g.id),[G1.id,G2.id],'receipt: which goals');eq(asked.selfContext.materials.map(m=>[m.id,m.title]),[[resume.id,'合成简历']],'receipt: which material');ok(asked.selfContext.method,'receipt: which method');
 ok(!JSON.stringify(asked.selfContext).includes('课程项目'),'receipt: no text, fingerprints only');
 const ev=await req('GET',`${T}/messages/${answer.id}/evidence?generation=1`);const q=ev.grounding.blocks[0].quotes[0];eq(q.text,quote,'evidence: the résumé quote is shown');ok(q.title.includes('合成简历'),'evidence: titled as the self\'s material');

 // Draft: an editable checklist with the same context; the request records the receipt too.
 next=ctx=>{ok(ctx.materials.some(m=>m.text===RESUME),'draft: the résumé');eq(ctx.memories.map(m=>m.text),[G1T,G2T],'draft: the goals');ok(ctx.activeSkill,'draft: the method');eq(ctx.selfDeadlines?.map(d=>d.deadline),['2026-12-01'],'draft: the deadline');noLeak(ctx,[B_MAT,B_GOALT],'draft');
  return wrap({title:'研究室申请准备清单',sections:[{title:'今天',body:L+'- [ ] 用两个课程项目写一段研究兴趣（约1小时）\n- [ ] 列出研究室近两年的三篇论文',basis:[]},{title:'本周',body:L+'- [ ] 联系研究室老师\n- [ ] 准备英语成绩证明',basis:[]}],judgements:[{step:ctx.activeSkill.steps[0],quote:'',decision:L+'按目标截止日期安排先后。',section:'今天'}]});};
 task=(await req('POST',T+'/navigator/deliver',op({baseVersion:task.version,kind:'prep',request:'给我一份可以编辑的准备清单'}))).task;
 eq(task.messages.at(-2).selfContext?.selfId,A.id,'draft request records the self receipt');ok(seen.at(-1).late.includes('截止 2026-12-01'),'draft: a deadline note after the context');
 let art=(await req('GET',T+'/artifacts')).items[0].artifact;
 // The owner ticks one item and adds a line: progress the owner confirmed.
 const mine='- [x] 已读完研究室近两年的两篇论文（我自己记的进展）';
 art=(await req('POST',`${T}/artifacts/${art.id}/edit`,op({baseRevisionId:art.currentRevisionId,content:art.revisions.at(-1).content.replace('## 2. 本周',mine+'\n\n## 2. 本周')}))).artifact;task=(await req('GET',T)).task;

 // 4 A new condition in this task only: the checklist is revised, the owner's line kept, the self's goals untouched.
 next=ctx=>{ok(ctx.navigator.feedback.text.includes('30 分钟'),'revision: the new condition');ok(ctx.memories.some(m=>m.text===G1T),'revision: the goal is still background');ok(ctx.materials.some(m=>m.text===RESUME),'revision: the résumé');eq(ctx.selfDeadlines?.map(d=>d.deadline),['2026-12-01'],'revision: the deadline (the task\'s new condition decides, per prompt)');
  const today=ctx.artifact.sections[0];ok(today.ownerLines.includes(mine),'revision: the owner\'s line is marked as theirs');noLeak(ctx,[B_MAT,B_GOALT],'revision');
  return wrap({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'condition',explanation:L+'截止提前，今天只排30分钟。',sections:[{ref:today.ref,action:'revise',reason:'今天只有30分钟',title:today.title,body:L+'- [ ] 用30分钟写研究兴趣的三句话提纲\n'+mine},{ref:ctx.artifact.sections[1].ref,action:'keep',reason:'不受影响',title:ctx.artifact.sections[1].title,body:''}]});};
 task=(await req('POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'constraint',artifactId:art.id,text:'截止日期提前了，我今天只有 30 分钟'}))).task;
 const fb=task.navigator.feedback.at(-1);eq(fb.status,'proposed','a revision proposal, not applied automatically');
 task=(await req('POST',`${T}/navigator/feedback/${fb.id}/apply`,op({baseVersion:task.version}))).task;
 art=(await req('GET',T+'/artifacts')).items.find(e=>e.artifact.id===art.id).artifact;const latest=art.revisions.find(r=>r.id===art.currentRevisionId).content;
 ok(latest.includes('30分钟')&&latest.includes(mine),'the new version uses 30 minutes and keeps the owner\'s line');
 const all=(await world()).memories,goalsAfter=[G1.id,G2.id].map(x=>all.find(m=>m.id===x));eq(goalsAfter.map(m=>[m.text,m.version]),[[G1T,G1.version],[G2T,G2.version]],'the self\'s goals are not changed by the task');
 // Reopen: same task, same self, same latest version.
 const again=(await req('GET',T)).task,arts=(await req('GET',T+'/artifacts')).items;eq(again.assignment.selfId,A.id,'reopened: same self');eq(again.selfMethod?.bindingId,pick.bindingId,'reopened: same method');eq(arts.find(e=>e.artifact.id===art.id).artifact.currentRevisionId,art.currentRevisionId,'reopened: latest version');
 next=ctx=>{eq(ctx.memories.map(m=>m.text),[G1T,G2T],'after reopening: goals still sent');ok(ctx.events.some(e=>e.text.includes('30 分钟')||e.text.includes('课程项目')),'after reopening: the task history continues');return chat(L+'继续。');};
 task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'接着上次的清单，现在做哪一步？',selfId:A.id}))).task;

 // 5a Leave the résumé out for this task only.
 task=(await req('POST',T+'/self-scope',op({baseVersion:task.version,sourceId:resume.id,use:false}))).task;eq(task.assignment.exclude,[resume.id],'left out for this task');
 // The application method needs a material: without the résumé it is refused before any call (existing method rule).
 let calls0=seen.length,r0=await req('POST',T+'/send',op({baseVersion:task.version,text:'不看简历，只按目标说。',selfId:A.id}),422);eq(r0.error.code,'capability_material_required','the method still needs a material');eq(seen.length,calls0,'no model call');
 task=(await req('POST',T+'/methods',op({baseVersion:task.version,selection:null}))).task;eq([task.method,task.selfMethod],[undefined,undefined],'method turned off for the task');
 next=ctx=>{ok(!JSON.stringify(ctx).includes(RESUME),'left out: résumé not sent');eq(ctx.memories.length,2,'left out: goals still sent');ok(!ctx.activeSkill,'no method');return chat(L+'好的。');};
 task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'不看简历，只按目标说。',selfId:A.id}))).task;eq(task.messages.at(-2).selfContext.materials,[],'receipt: no material');
 ok((await world()).materials.find(m=>m.id===resume.id).attached,'the self\'s material itself is unchanged');
 task=(await req('POST',T+'/self-scope',op({baseVersion:task.version,sourceId:resume.id,use:true}))).task;eq(task.assignment.exclude,undefined,'used again');
 task=(await req('POST',T+'/methods',op({baseVersion:task.version,selection:pick.selection,fromSelf:{bindingId:pick.bindingId}}))).task;
 await req('POST',T+'/self-scope',op({baseVersion:task.version,sourceId:G3.id,use:true}),404);
 // 5b Switch to the other self: explicit, and nothing of the first self stays.
 const replyWithA=task.messages.filter(m=>m.role==='assistant').map(m=>m.text);
 const b=await fresh(B);await req('POST',T+'/assign',op({baseVersion:task.version,selfId:b.id,selfVersion:b.version,lifecycleVersion:b.lifecycleVersion??0}),409);
 task=(await req('POST',T+'/assign',op({baseVersion:task.version,selfId:b.id,selfVersion:b.version,lifecycleVersion:b.lifecycleVersion??0,replace:true}))).task;
 eq(task.assignment.selfId,B.id,'switched');eq([task.method,task.selfMethod],[undefined,undefined],'the method taken from the first self left with it');
 next=ctx=>{const all=JSON.stringify(ctx);ok(all.includes(B_MAT)&&all.includes(B_GOALT),'switched: the new self\'s goal and material');noLeak(ctx,[RESUME,G1T,G2T],'switched');ok(!ctx.activeSkill,'switched: no method');eq(ctx.selfDeadlines,undefined,'switched: no deadline of the first self');
  for(const t of replyWithA.filter(t=>t!==noSelfReply))ok(!all.includes(t),'switched: a reply written with the first self is not sent: '+t.slice(0,20));ok(all.includes(noSelfReply),'switched: a reply written without any self stays');ok(all.includes('今天具体做什么？'),'switched: the owner\'s own words stay');return chat(L+'按求职分身回答。');};
 task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'换个角度看看。',selfId:B.id}))).task;eq(seen.at(-1).late,'','switched: no deadline note of the first self');
 // 5c Unlink: no self context at all.
 task=(await req('POST',T+'/unlink',op({baseVersion:task.version}))).task;eq(task.assignment,undefined,'unlinked');
 next=ctx=>{eq(ctx.actors[0].id,'temporary-assistant','unlinked: the temporary assistant');eq(ctx.memories,[],'unlinked: no goals');eq(ctx.materials,[],'unlinked: no materials');eq(ctx.selfDeadlines,undefined,'unlinked: no deadline');noLeak(ctx,[RESUME,G1T,G2T,B_MAT,B_GOALT,L+'按求职分身回答。'],'unlinked');return chat(L+'不用分身也可以。');};
 task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'不用分身，直接说。'}))).task;eq(task.messages.at(-2).selfContext,undefined,'unlinked: no receipt');

 // 6 A method disabled in the self stops the task before any model call.
 a=await fresh(A);task=(await req('POST',T+'/assign',op({baseVersion:task.version,selfId:a.id,selfVersion:a.version,lifecycleVersion:a.lifecycleVersion??0}))).task;
 task=(await req('POST',T+'/methods',op({baseVersion:task.version,selection:pick.selection,fromSelf:{bindingId:pick.bindingId}}))).task;
 const binding=(await req('GET','/capabilities')).bindings.find(x=>x.id===pick.bindingId);
 await req('POST','/capabilities/bindings/'+binding.id,op({selfId:A.id,packageId:binding.packageId,releaseId:binding.releaseId,grantId:binding.grantId,baseVersion:binding.version,enabled:false}));
 const calls=seen.length;const r=await req('POST',T+'/send',op({baseVersion:task.version,text:'继续。',selfId:A.id}),409);eq(r.error.code,'task_self_method_inactive','disabled in the self: refused');eq(seen.length,calls,'no model call');
 const r2=await req('POST',T+'/navigator/deliver',op({baseVersion:task.version,kind:'prep'}),409);eq(r2.error.code,'task_self_method_inactive','drafts refused too');eq(seen.length,calls,'still no model call');
 // A method from another self cannot be marked as this self's.
 await req('POST',T+'/methods',op({baseVersion:task.version,selection:pick.selection,fromSelf:{bindingId:'not-a-binding'}}),409);
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:seen.length,realProviderCalls:0,scope:'Linked self in a 破局AI task: confirmed goals, attached materials and a method picked from the self reach chat, draft and revision with a receipt; unconfirmed goals, understandings, self chats, detached materials and other selves do not; leave-out, switch and unlink stop earlier self context; a new condition revises the checklist keeping the owner line without changing the self; a method disabled in the self is refused before any call.'}));
}finally{await h.close?.();}
