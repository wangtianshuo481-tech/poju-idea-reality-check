// 2026-11-07 破局AI 多方法接续: method A revises a research plan; method B writes a spoken version from the plan's
// current revision (not the old material); a remark on the spoken version that quotes the plan is routed back to the
// plan; the spoken version is then stale and is updated from the plan's new revision (or checked by the owner, no model).
// Each deliverable keeps the method it was made with. Actual HTTP + isolated SQLite + synthetic provider; no real call.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const calls=[];let script={};
const reply=json=>({status:'completed',usage:{input_tokens:100,output_tokens:50,total_tokens:150},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(json)}]}]});
const h=await createIslandHost({owner:'b22-poju-multi',caller:async body=>{const name=body.text?.format?.name??'chat';const ctx=JSON.parse(body.input[1].content);calls.push({name,ctx,system:body.input[0].content,schema:body.text?.format?.schema});const f=script[name];if(!f)throw Error('unexpected call '+name);return reply(f(ctx));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const L='【合成演示】';
try{
 const S=(await req('POST','/selves',op({name:L+'研究分身',idea:'合成测试，不是真人资料'}))).self;
 const catalog=await req('GET','/capabilities/skill-library'),entry=catalog.entries.find(e=>e.id==='platform-writing-feedback');ok(entry,'writing feedback pack');
 await req('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 let task=(await req('POST','/temporary-tasks',op({text:L+'帮我检查这份研究计划的论证，再准备一段3分钟口述。我每周能投入10小时，其中周末固定2小时做访谈。'}))).task;
 const plan=L+'研究计划草稿：题目是远程协作中的打断。主张：减少打断能让团队效率提高30%。方法：访谈8名工程师。我还没有数据支持30%这个数字。';
 const mid=crypto.randomUUID();task=(await req('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:mid,title:L+'研究计划草稿',text:plan,hash:hash(plan)}]}))).task;
 if(!task.materials.find(x=>x.id===mid).selected)task=(await req('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:mid,selected:true}))).task;
 const setMethod=async id=>{const o=(await req('GET',`/temporary-tasks/${task.id}/methods?generation=1`)).options.find(x=>x.selection.methodId===id);ok(o,'method '+id+' selectable');task=(await req('POST',`/temporary-tasks/${task.id}/methods`,op({baseVersion:task.version,selection:o.selection}))).task;return o;};
 const nb=`/temporary-tasks/${task.id}/navigator`;
 const A=await setMethod('writing-argument');

 // ---- 1. Method A: the plan.
 script.navigator_deliverable_v1=ctx=>{eq(ctx.activeSkill.id,'writing-argument');ok(!ctx.upstream,'no upstream for the first deliverable');return{title:'研究计划修订稿',sections:[
   {title:'研究问题',body:L+'远程协作中的打断如何影响工程师的专注。',basis:[]},
   {title:'主张与证据',body:L+'主张：减少打断可能提高团队效率；“30%”目前没有数据支持，列为待核。',basis:[]},
   {title:'方法与时间',body:L+'访谈8名工程师。每周10小时，其中周末固定2小时做访谈。',basis:[]}],
  judgements:[{step:ctx.activeSkill.steps[3],quote:'我还没有数据支持30%这个数字',decision:'把30%从结论改为待核。',section:'主张与证据'}]};};
 task=(await req('POST',nb+'/deliver',op({baseVersion:task.version,kind:'document'}))).task;
 const main=task.navigator.deliverable,ap=id=>`/temporary-tasks/${task.id}/artifacts/${id}`;
 eq(main.selection.methodId,'writing-argument','the plan remembers method A');ok(main.methodLabel,'method label kept');
 let planArt=(await req('GET',ap(main.artifactId))).artifact;eq(planArt.title,'研究计划修订稿','a short title from the deliverable, not the whole question');
 ok(calls.at(-1).system.includes('不得把本人固定承诺按比例缩小'),'capacity rule in the draft prompt');
 // the owner edits the plan before the spoken version is written
 planArt=(await req('POST',ap(main.artifactId)+'/edit',op({baseRevisionId:planArt.currentRevisionId,content:planArt.revisions.at(-1).content.replace('访谈8名工程师。','访谈8名工程师（已约好5名）。')}))).artifact;
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;

 // ---- 2. Method B: a spoken version from the plan's current revision (with the owner's edit), not the old material.
 const B=await setMethod('writing-audience-edit');
 script.navigator_deliverable_v1=ctx=>{eq(ctx.activeSkill.id,'writing-audience-edit','method B for the second deliverable');ok(ctx.upstream,'upstream is given');ok(ctx.upstream.sections.some(s=>(s.ownerLines??[]).some(l=>l.includes('已约好5名'))),'the owner\'s own line is marked in the upstream');ok(/我在这一版里亲手改过：[^。]*后加了“（已约好5名）”/.test(JSON.stringify(ctx)),'the request names the owner\'s own line');ok(JSON.stringify(ctx.upstream.sections).includes('已约好5名'),'upstream is the plan\'s current revision, including the owner\'s edit');eq(ctx.upstream.revision,2);
  return{title:'3分钟口述稿',sections:[{title:'开场',body:L+'我研究远程协作中的打断。',basis:[]},{title:'核心主张',body:L+'减少打断可能提高效率，具体幅度还在核实。',basis:[]},{title:'怎么做',body:L+'访谈8名工程师，已约好5名。',basis:[]}],
   judgements:[{step:ctx.activeSkill.steps[0],quote:'“30%”目前没有数据支持，列为待核',decision:'口述中不说具体百分比。',section:'核心主张'}]};};
 const before=calls.length;task=(await req('POST',nb+'/deliver',op({baseVersion:task.version,kind:'document',basedOn:main.artifactId,request:'3分钟，面向面试老师'}))).task;
 eq(calls.length,before+1,'one call for the second method');ok(!JSON.stringify(task.messages).includes('我在这一版里亲手改过'),'the chat keeps the short request; the owner\'s lines go only to the model');ok(calls.at(-1).system.includes('upstream是本事项中另一份已保存的成果'),'continuation instructions present');
 eq(task.navigator.deliverable.artifactId,main.artifactId,'the plan stays the main deliverable');eq(task.navigator.deliverable.selection.methodId,'writing-argument','the plan still records method A');
 const rel=task.navigator.related[0];eq(rel.selection.methodId,'writing-audience-edit','the spoken version records method B');eq({artifactId:rel.derivedFrom.artifactId,revisionId:rel.derivedFrom.revisionId},{artifactId:main.artifactId,revisionId:planArt.currentRevisionId},'based on the plan\'s exact revision');
 eq(rel.judgements[0].quoteFrom,'draft','a quote from the plan is recognised as coming from the draft');
 let oral=(await req('GET',ap(rel.artifactId))).artifact;eq(oral.title,'3分钟口述稿');
 oral=(await req('POST',ap(rel.artifactId)+'/edit',op({baseRevisionId:oral.currentRevisionId,content:oral.revisions.at(-1).content+'\n我会先讲一个真实的打断例子。'}))).artifact;
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;

 // ---- 3. A remark on the spoken version that quotes the plan goes back to the plan, with method A.
 script.navigator_feedback_v1=ctx=>{eq(ctx.artifact.title,'研究计划修订稿','routed to the plan');eq(ctx.activeSkill.id,'writing-argument','the plan is revised with its own method A even though the task now uses B');
  return{diagnosis:'evidence',explanation:L+'老师问依据：缺证据，不能编；把效率影响改成待核的研究问题。',kept:['研究问题不变'],items:[],paths:[],ownerConflicts:[],sections:ctx.artifact.sections.map(x=>x.title==='主张与证据'?{ref:x.ref,action:'revise',reason:'证据缺失，改为待核',title:x.title,body:L+'待核：减少打断是否提高效率，用访谈记录检验；不使用“30%”。'}:{ref:x.ref,action:'keep',reason:'',title:x.title,body:''})};};
 let r=await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'counter',artifactId:rel.artifactId,text:'模拟面试老师追问：你说的“30%”依据是什么？'}));task=r.task;
 let fb=task.navigator.feedback.at(-1);eq(fb.status,'proposed');eq(fb.proposal.artifactId,main.artifactId,'the proposal is on the plan');eq(fb.routedFrom.artifactId,rel.artifactId,'routing recorded');ok(fb.routedFrom.reason.includes('30%'),'reason names the phrase');eq(fb.proposal.diagnosis,'evidence');
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version}))).task;
 planArt=(await req('GET',ap(main.artifactId))).artifact;ok(planArt.revisions.at(-1).content.includes('不使用“30%”')&&planArt.revisions.at(-1).content.includes('已约好5名'),'plan revised; the owner\'s edit kept');
 eq(task.navigator.related[0].derivedFrom.revisionId,rel.derivedFrom.revisionId,'the spoken version still points at the older plan → stale');

 // ---- 4. Update the spoken version from the plan's new revision, with method B; the owner's line is kept.
 script.navigator_feedback_v1=ctx=>{eq(ctx.artifact.title,'3分钟口述稿');eq(ctx.activeSkill.id,'writing-audience-edit','updated with its own method B');ok(ctx.upstream.changed.includes('主张与证据'),'changed upstream sections are named');ok(ctx.upstream.sections.every(s=>Array.isArray(s.ownerLines)),'owner lines are marked in the upstream update context');eq([ctx.upstream.from,ctx.upstream.to],[2,3]);
  return{diagnosis:'condition',explanation:L+'按更新后的计划调整核心主张。',kept:['开场和做法不变'],items:[],paths:[],ownerConflicts:[],sections:ctx.artifact.sections.map(x=>x.title==='核心主张'?{ref:x.ref,action:'revise',reason:'跟随计划：效率影响是待检验的问题',title:x.title,body:L+'减少打断是否提高效率，正是我要用访谈检验的问题。'}:{ref:x.ref,action:'keep',reason:'',title:x.title,body:''})};};
 task=(await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'upstream',artifactId:rel.artifactId,text:'按《研究计划修订稿》第3版更新'}))).task;
 fb=task.navigator.feedback.at(-1);eq(fb.proposal.artifactId,rel.artifactId);eq(fb.proposal.upstreamRevisionId,planArt.currentRevisionId);ok(!fb.routedFrom,'an update is not re-routed');
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version}))).task;
 oral=(await req('GET',ap(rel.artifactId))).artifact;const oc=oral.revisions.at(-1).content;
 ok(oc.includes('正是我要用访谈检验的问题')&&oc.includes('我会先讲一个真实的打断例子。')&&oc.includes('已约好5名'),'only the related section changed; the owner line and other sections kept');
 eq(task.navigator.related[0].derivedFrom.revisionId,planArt.currentRevisionId,'now based on the plan\'s current revision');
 eq(task.navigator.related[0].derivedFrom.atRevisionId,oral.currentRevisionId,'the sync is tied to the draft revision it produced');
 const again=await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'upstream',artifactId:rel.artifactId,text:'再更新'}),409);eq(again.error.code,'navigator_upstream_current','no update when the upstream has not moved');
 // Undoing that update makes the draft need a check again, although the plan did not move.
 oral=(await req('POST',ap(rel.artifactId)+'/restore',op({baseRevisionId:oral.currentRevisionId,revisionId:oral.revisions.at(-2).id}))).artifact;task=(await req('GET',`/temporary-tasks/${task.id}`)).task;
 script.navigator_feedback_v1=ctx=>({diagnosis:'condition',explanation:L+'撤回后重新对齐。',kept:[],items:[],paths:[],ownerConflicts:[],sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'keep',reason:'',title:x.title,body:''}))});
 task=(await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'upstream',artifactId:rel.artifactId,text:'撤回后再核对'}))).task;eq(task.navigator.feedback.at(-1).status,'proposed','after undoing the sync an update is allowed again');
 task=(await req('POST',`${nb}/feedback/${task.navigator.feedback.at(-1).id}/decline`,op({baseVersion:task.version}))).task;
 oral=(await req('POST',ap(rel.artifactId)+'/restore',op({baseRevisionId:oral.currentRevisionId,revisionId:oral.revisions.at(-2).id}))).artifact;task=(await req('GET',`/temporary-tasks/${task.id}`)).task;

 // ---- 5. Owner edits the plan again; the owner checks the spoken version and keeps it (no model call).
 planArt=(await req('POST',ap(main.artifactId)+'/edit',op({baseRevisionId:planArt.currentRevisionId,content:planArt.revisions.at(-1).content+'\n备注：访谈提纲下周定。'}))).artifact;
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;const n0=calls.length;
 task=(await req('POST',`${nb}/related/${rel.artifactId}/check`,op({baseVersion:task.version}))).task;
 eq(calls.length,n0,'checking costs no model call');eq({...task.navigator.related[0].derivedFrom,atRevisionId:undefined},{artifactId:main.artifactId,revisionId:planArt.currentRevisionId,atRevisionId:undefined,checkedByOwner:true},'marked as checked against the current plan');

 // ---- 6. A remark that is only about the spoken version stays there.
 script.navigator_feedback_v1=ctx=>{eq(ctx.artifact.title,'3分钟口述稿','not routed');return{diagnosis:'expression',explanation:L+'开场太平。',kept:[],items:[],paths:[],ownerConflicts:[],sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'keep',reason:'',title:x.title,body:''}))};};
 task=(await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'reply',artifactId:rel.artifactId,text:'开场听起来有点平。'}))).task;fb=task.navigator.feedback.at(-1);eq(fb.proposal.artifactId,rel.artifactId);eq(fb.proposal.diagnosis,'expression');
 task=(await req('POST',`${nb}/feedback/${fb.id}/decline`,op({baseVersion:task.version}))).task;

 // ---- 6b. The owner can remove a link (a wrong relation): the draft stays, only the tracking goes. No model call.
 const n2=calls.length;task=(await req('POST',`${nb}/related/${rel.artifactId}/unlink`,op({baseVersion:task.version}))).task;
 eq(calls.length,n2,'unlinking costs no call');ok(!task.navigator.related,'no related deliverable tracked any more');
 ok((await req('GET',`/temporary-tasks/${task.id}/artifacts`)).items.some(x=>x.artifact.id===rel.artifactId),'the draft itself is kept');

 // ---- 7. One method is enough: a plain task gets exactly one call and no related deliverable.
 let t2=(await req('POST','/temporary-tasks',op({text:L+'帮我写一份访谈提纲。'}))).task;const n1=calls.length;
 script.navigator_deliverable_v1=ctx=>({title:'访谈提纲',sections:[{title:'开场',body:L+'介绍研究。',basis:[]},{title:'问题',body:L+'最近一次被打断是什么情况？',basis:[]}]});
 t2=(await req('POST',`/temporary-tasks/${t2.id}/navigator/deliver`,op({baseVersion:t2.version,kind:'document'}))).task;eq(calls.length,n1+1);ok(!t2.navigator.related,'no related deliverable unless asked');

 const backup=await req('GET','/export');ok((await verifyIslandBackup(backup)).passed,'backup with related deliverables verifies');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls.length,realProviderCalls:0,scope:'破局AI 多方法接续: A→plan, B→spoken version from the plan\'s current revision, remark routed back to the plan with method A, stale → update with method B (owner line kept) or owner check (no call), single-method counterexample, backup.'}));
}finally{await h.close?.();}
