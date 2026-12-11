// 2026-11-07 破局AI 一次请求、两项交付: "检查论证 + 准备三分钟口述" on the owner's research plan.
//  - the plan is kept as it is (no model call) as the main deliverable, version 1;
//  - a review (original paragraph, evidence gap, suggestion; no rewrite) and a spoken script are two separate
//    deliverables, both based on plan version 1; the script may use a different method without changing the task's;
//  - the script body holds only what can be said aloud; version notes go to the change log;
//  - "30%的依据是什么" is an evidence gap, not a counter; new contradicting data is a counter;
//  - the plan changes only on an explicit revision request (made on the review, it goes to the plan);
//  - after the plan is changed and changed back, the dependent drafts can be checked and kept (no call, logged).
// Actual HTTP + isolated SQLite + synthetic provider; no real model call.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
import {looksLikeReviewAndScript,deliverKindOf,looksLikeRevise} from '../../components/poju/poju-api.ts';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const calls=[];let script={};
const reply=json=>({status:'completed',usage:{input_tokens:100,output_tokens:50,total_tokens:150},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(json)}]}]});
const h=await createIslandHost({owner:'b24-poju-pair',caller:async body=>{const name=body.text?.format?.name??'chat';const ctx=JSON.parse(body.input[1].content);calls.push({name,ctx,system:body.input[0].content,schema:body.text?.format?.schema});const f=script[name];if(!f)throw Error('unexpected call '+name);return reply(f(ctx,body.text?.format?.schema));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const L='【合成演示】';
const keep=s=>({ref:s.ref,action:'keep',reason:'不受影响',title:s.title,body:''});
const fbBase={kept:[],items:[],paths:[],ownerConflicts:[]};
try{
 // ---- 0. Intent (client rules, no call).
 const opening=L+'帮我检查这份研究计划的论证，再准备一段3分钟口述。我每周能投入10小时，其中周末固定2小时做访谈。';
 ok(looksLikeReviewAndScript(opening),'check + spoken in one request → two deliverables');
 ok(!looksLikeReviewAndScript('帮我写一份访谈提纲。')&&!looksLikeReviewAndScript('帮我检查这份研究计划的论证。'),'one of them only → no split');
 eq([deliverKindOf('再写一份论证检查'),deliverKindOf('写一份3分钟口述稿'),deliverKindOf('写一份访谈提纲')],['review','script','document'],'kind from the words');
 ok(looksLikeRevise('按检查意见修订研究计划')&&!looksLikeRevise('根据研究计划写一份口述稿'),'explicit revision request');

 const S=(await req('POST','/selves',op({name:L+'研究分身',idea:'合成测试，不是真人资料'}))).self;
 const entry=(await req('GET','/capabilities/skill-library')).entries.find(e=>e.id==='platform-writing-feedback');
 await req('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 let task=(await req('POST','/temporary-tasks',op({text:opening}))).task;
 const plan=L+'研究计划草稿：题目是远程协作中的打断。\n主张：减少打断能让团队效率提高30%。\n方法：访谈8名远程工程师。\n我还没有数据支持30%这个数字。';
 const mid=crypto.randomUUID();task=(await req('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:mid,title:L+'研究计划草稿',text:plan,hash:hash(plan)}]}))).task;
 if(!task.materials.find(x=>x.id===mid).selected)task=(await req('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:mid,selected:true}))).task;
 const options=(await req('GET',`/temporary-tasks/${task.id}/methods?generation=1`)).options;
 const A=options.find(x=>x.selection.methodId==='writing-argument'),B=options.find(x=>x.selection.methodId==='writing-audience-edit');ok(A&&B,'both methods available');
 ok(/读者/.test(B.label),'the spoken-suited method is recognisable by its label (client picks it)');
 task=(await req('POST',`/temporary-tasks/${task.id}/methods`,op({baseVersion:task.version,selection:A.selection}))).task;
 const nb=`/temporary-tasks/${task.id}/navigator`,ap=id=>`/temporary-tasks/${task.id}/artifacts/${id}`,art=async id=>(await req('GET',ap(id))).artifact,cur=a=>a.revisions.find(r=>r.id===a.currentRevisionId).content;
 const get=async()=>{task=(await req('GET',`/temporary-tasks/${task.id}`)).task;};

 // ---- 1. The plan is kept as it is: no model call.
 const n0=calls.length;
 const notYet=await req('POST',nb+'/deliver',op({baseVersion:task.version,kind:'review'}),422);eq(notYet.error.code,'navigator_review_target','a review needs a draft to check');
 task=(await req('POST',nb+'/adopt',op({baseVersion:task.version,materialId:mid,request:opening}))).task;
 eq(calls.length,n0,'keeping the plan costs no call');
 const planId=task.navigator.deliverable.artifactId;let planArt=await art(planId);
 ok(cur(planArt).includes(plan),'plan text unchanged');eq(planArt.revisions.length,1);
 eq(task.navigator.deliverable.source.materialId,mid,'the plan is marked as the owner\'s material');
 ok(task.navigator.deliverable.log[0].text.includes('没有改动'),'change log: version 1 is the material as it is');
 eq(task.navigator.deliverable.selection.methodId,'writing-argument','later revisions of the plan use the task method');
 ok(!task.navigator.deliverable.methodLabel,'no "written with a method" label on the owner\'s own text');
 eq(task.messages.map(m=>m.role),['user','assistant'],'one exchange in the chat');eq(task.messages[0].text,opening);eq(task.draft,'','the opening input is consumed');
 const again=await req('POST',nb+'/adopt',op({baseVersion:task.version,materialId:mid}),409);eq(again.error.code,'navigator_deliverable_exists');

 // ---- 2. Review of plan v1 with method A: original paragraph, evidence gap, suggestion; plan untouched.
 script.navigator_deliverable_v1=(ctx,schema)=>{eq(ctx.activeSkill.id,'writing-argument');eq(ctx.deliverable.kind,'review');eq(ctx.upstream.revision,1);
  ok(['quote','gap','suggestion'].every(k=>schema.properties.sections.items.required.includes(k)),'review schema asks for quote, gap and suggestion');
  return{title:'论证检查',sections:[
   {title:'30%没有来源',quote:'减少打断能让团队效率提高30%',gap:'原稿自己写着没有数据支持这个数字，主张和证据对不上。',suggestion:'改为“减少打断可能提高效率（幅度待核）”，访谈后再决定是否给数字。',basis:[]},
   {title:'方法撑不住“效率”',quote:'访谈8名远程工程师',gap:'访谈能说明打断如何发生，但测不出效率提高多少。',suggestion:'写明访谈回答的是“打断如何影响工作连续性”，效率幅度列为待补证据。',basis:[]},
   {title:'一句找不到的原话',quote:'这句不在原稿里',gap:'合成：用来检查逐字核对。',suggestion:'合成：请核对。',basis:[]}],
   judgements:[{step:ctx.activeSkill.steps[1]??ctx.activeSkill.steps[0],quote:'我还没有数据支持30%这个数字',decision:L+'把30%判为证据缺口，只提建议，不改原稿。',section:'30%没有来源'}]};};
 task=(await req('POST',nb+'/deliver',op({baseVersion:task.version,kind:'review',basedOn:planId,request:opening}))).task;
 eq(calls.length,n0+1,'one call for the review');ok(calls.at(-1).system.includes('论证检查')&&calls.at(-1).system.includes('不重写'),'review instructions present');
 const review=task.navigator.related.find(r=>r.kind==='review');ok(review,'review saved as its own deliverable');
 eq(review.derivedFrom.revisionId,planArt.currentRevisionId,'review is based on plan v1');
 const rv=cur(await art(review.artifactId));
 ok(rv.includes('原段（第2段）：「减少打断能让团队效率提高30%」'),'the original paragraph is located by number');
 ok(rv.includes('原段（第3段）：「访谈8名远程工程师」'),'second item located');
 ok(rv.includes('证据缺口：')&&rv.includes('修改建议：'),'gap and suggestion are shown');
 ok(rv.includes('没有在第1版里逐字找到这句，请核对'),'a quote not in the plan is flagged, not trusted');
 ok(/共 3 个问题，其中 1 处原句没有逐字找到/.test(review.log[0].text)&&review.log[0].text.includes('原稿没有改动'),'review change log');
 eq((await art(planId)).revisions.length,1,'the plan itself is not revised by the review');

 // ---- 3. Spoken script of plan v1 with method B for this deliverable only; notes kept out of the body.
 script.navigator_deliverable_v1=(ctx,schema)=>{eq(ctx.activeSkill.id,'writing-audience-edit','method B for the script');eq(ctx.deliverable.kind,'script');eq(ctx.upstream.revision,1);ok(schema.required.includes('changeNote'),'script schema has a change note');
  // Live pair run 1: with the review's exchange in its context the script retold the review. It now sees only its own.
  const all=JSON.stringify(ctx);ok(!all.includes('交付一份论证检查')&&!all.includes('证据缺口'),'the review exchange is not in the script context');ok(all.includes('3分钟口述'),'the opening request is still there');
  return{title:'3分钟口述稿',changeNote:'依据研究计划第1版；没有使用30%这个数字。',sections:[
   {title:'开场',body:'和上一版相比，我补充了研究问题。老师好，我想研究远程协作中的打断如何影响工程师的专注。',basis:[]},
   {title:'核心问题',body:'减少打断能不能提高效率、提高多少，是我要用访谈检验的问题；现在我还没有可以引用的百分比。\n（注：这里删去了30%。）',basis:[]}],
   judgements:[{step:ctx.activeSkill.steps[0],quote:'',decision:L+'口述里不说没有依据的数字。',section:'核心问题'}]};};
 task=(await req('POST',nb+'/deliver',op({baseVersion:task.version,kind:'script',basedOn:planId,request:opening,selection:B.selection}))).task;
 eq(calls.length,n0+2,'one call for the script');ok(calls.at(-1).system.includes('changeNote'),'script instructions present');
 ok(calls.at(-1).system.includes('本次要求约3分钟：正文合计660到780字'),'target length from "3分钟" in the opening');ok(calls.at(-1).system.includes('不转述对它的检查意见'),'the script speaks the plan, not the review');
 const spoken=task.navigator.related.find(r=>r.kind==='script');ok(spoken,'script saved as its own deliverable');
 eq(spoken.derivedFrom.revisionId,planArt.currentRevisionId,'script is based on plan v1');
 eq(spoken.selection.methodId,'writing-audience-edit','the script keeps method B');eq(task.method.methodId,'writing-argument','the task method is unchanged');
 const sv=cur(await art(spoken.artifactId));
 ok(!/和上一版相比|注：/.test(sv),'no revision notes in the spoken body');ok(sv.includes('老师好')&&sv.includes('用访谈检验'),'the speakable text stays');
 ok(spoken.log[0].text.includes('依据《')&&spoken.log[0].text.includes('第1版')&&spoken.log[0].text.includes('没有使用30%')&&spoken.log[0].text.includes('和上一版相比'),'version note and moved lines are in the change log');
 ok(/正文约\d+字，按每分钟220到260字约合[\d.]+分钟，比要求的3分钟短，可以让 AI 补充/.test(spoken.log[0].text),'the actual length is logged, with a note when short');
 ok(!spoken.judgements.some(j=>j.quoteFrom==='message'&&j.quote.includes('论证检查')),'no judgement quotes the review request');
 eq(task.navigator.related.length,2,'two deliverables from one request');

 // ---- 4. "30%的依据是什么" on the script → the plan, evidence gap even if the model says counter.
 script.navigator_feedback_v1=ctx=>{eq(ctx.artifact.title,planArt.title);eq(ctx.activeSkill.id,'writing-argument','the plan is revised with its method');ok(ctx.review?.content.includes('证据缺口'),'the review is shown when revising the plan');
  return{...fbBase,diagnosis:'counter',explanation:L+'老师问依据。',sections:ctx.artifact.sections.map(s=>({ref:s.ref,action:'revise',reason:'30%没有来源，改为待核',title:s.title,body:s.body.replace('减少打断能让团队效率提高30%','减少打断可能提高团队效率（幅度待核）')}))};};
 task=(await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'reply',artifactId:spoken.artifactId,text:'模拟面试老师追问：你说的“30%”依据是什么？'}))).task;
 let fb=task.navigator.feedback.at(-1);eq(fb.status,'proposed');eq(fb.proposal.artifactId,planId,'routed to the plan');ok(fb.routedFrom,'routing is explained');
 eq(fb.proposal.diagnosis,'evidence','asking for the basis is an evidence gap, not a counter');
 task=(await req('POST',`${nb}/feedback/${fb.id}/decline`,op({baseVersion:task.version}))).task;
 // New contradicting data is a counter.
 script.navigator_feedback_v1=ctx=>({...fbBase,diagnosis:'counter',explanation:L+'新数据与主张相反。',sections:ctx.artifact.sections.map(keep)});
 task=(await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'counter',artifactId:planId,text:'最新调查显示，减少打断后团队效率反而下降了5%。'}))).task;
 eq(task.navigator.feedback.at(-1).proposal.diagnosis,'counter','contradicting new evidence stays a counter');
 task=(await req('POST',`${nb}/feedback/${task.navigator.feedback.at(-1).id}/decline`,op({baseVersion:task.version}))).task;
 eq((await art(planId)).revisions.length,1,'nothing changed the plan without the owner applying a revision');

 // ---- 5. Explicit revision request made on the review → the plan; applied → logged; the two deliverables need a check.
 script.navigator_feedback_v1=ctx=>{eq(ctx.artifact.title,planArt.title,'the revision is made on the plan');ok(ctx.review,'with the review in view');
  return{...fbBase,diagnosis:'evidence',explanation:L+'按论证检查第1、2条修改：30%改为待核，写明访谈回答什么。',sections:ctx.artifact.sections.map(s=>({ref:s.ref,action:'revise',reason:'按论证检查修改',title:s.title,body:s.body.replace('减少打断能让团队效率提高30%','减少打断可能提高团队效率（幅度待核）')}))};};
 task=(await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'revise',artifactId:review.artifactId,text:'按检查意见修订研究计划'}))).task;
 fb=task.navigator.feedback.at(-1);eq(fb.proposal.artifactId,planId,'a revision request on the review goes to the plan');ok(fb.routedFrom.reason.includes('论证检查本身不改'),'and says so');
 ok(calls.at(-1).system.includes('review是本事项里对这份成果的论证检查'),'review instructions for the revision');
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version}))).task;
 planArt=await art(planId);eq(planArt.revisions.length,2,'plan revised once, on request');ok(!cur(planArt).includes('提高30%'),'revised as asked');
 ok(task.navigator.deliverable.log.at(-1).text.startsWith('修订要求：按检查意见修订研究计划'),'the plan\'s change log names the request');
 const stale=x=>x.derivedFrom.revisionId!==planArt.currentRevisionId;
 ok(task.navigator.related.every(stale),'review and script are now based on an older plan version');

 // ---- 6. The plan is changed back (undo): same text as v1 → check and keep (no call, logged).
 const v1=planArt.revisions[0];
 await req('POST',ap(planId)+'/restore',op({baseRevisionId:planArt.currentRevisionId,revisionId:v1.id}));
 planArt=await art(planId);eq(planArt.revisions.length,3);eq(cur(planArt),v1.content,'undo gives back the text of version 1');
 // the client marks it "same" (text equal to the basis) and makes 核对后沿用 the first choice
 await get();const sp2=task.navigator.related.find(r=>r.kind==='script');const from=planArt.revisions.find(r=>r.id===sp2.derivedFrom.revisionId);
 ok(from.content===cur(planArt)&&sp2.derivedFrom.revisionId!==planArt.currentRevisionId,'stale by version, same by text → 核对后沿用 is offered first');
 const n5=calls.length;task=(await req('POST',`${nb}/related/${sp2.artifactId}/check`,op({baseVersion:task.version}))).task;eq(calls.length,n5,'check and keep costs no call');
 const sp3=task.navigator.related.find(r=>r.kind==='script');eq(sp3.derivedFrom.revisionId,planArt.currentRevisionId);ok(sp3.log.at(-1).text.startsWith('核对后沿用'),'logged as 核对后沿用');

 // ---- 7. A spoken-script revision keeps notes out of the body.
 script.navigator_feedback_v1=ctx=>({...fbBase,diagnosis:'expression',explanation:L+'开场更短。',sections:ctx.artifact.sections.map(s=>s.title==='开场'?{ref:s.ref,action:'revise',reason:'开场更短',title:s.title,body:'本版调整了开场。老师好，我研究远程协作中的打断。'}:keep(s))});
 task=(await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'reply',artifactId:sp3.artifactId,text:'开场太长，压短一点'}))).task;
 fb=task.navigator.feedback.at(-1);eq(fb.proposal.artifactId,sp3.artifactId);const sec=fb.proposal.sections.find(s=>s.action==='revise');
 ok(!sec.after.includes('本版调整')&&sec.after.includes('老师好'),'revised script body without the note');ok(fb.proposal.explanation.includes('本版调整了开场'),'the note is kept in the explanation');
 ok(calls.at(-1).system.includes('这份成果是口述稿'),'script revision instructions present');
 {const all=JSON.stringify(calls.at(-1).ctx);ok(!all.includes('交付一份论证检查')&&!all.includes('证据缺口'),'a script revision does not see the review exchange');}
 // Live run 4: asked to fill out a short script, the model only reached about 2 minutes without the target in its instructions.
 ok(calls.at(-1).system.includes('本次要求约3分钟：正文合计660到780字'),'a script revision keeps the target length from the opening');
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version}))).task;
 ok(!cur(await art(sp3.artifactId)).includes('本版调整'),'saved body has no note');ok(task.navigator.related.find(r=>r.kind==='script').log.at(-1).text.includes('本版调整了开场'),'the note is in the change log');
 ok(/正文约\d+字，按每分钟220到260字约合[\d.]+分钟/.test(task.navigator.related.find(r=>r.kind==='script').log.at(-1).text),'an applied script revision logs its length');

 const backup=await req('GET','/export');ok((await verifyIslandBackup(backup)).passed,'backup with two deliverables verifies');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls.length,realProviderCalls:0,scope:'破局AI 一次请求两项交付: plan kept as is (no call); review with located paragraphs, gaps and suggestions; script with its own method and no notes in the body; basis question → evidence, new data → counter; revision only on request (from the review to the plan); undo to the same text → 核对后沿用 (no call, logged); backup.'}));
}finally{await h.close?.();}
