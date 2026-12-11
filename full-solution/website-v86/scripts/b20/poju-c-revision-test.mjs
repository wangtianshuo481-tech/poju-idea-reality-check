// Batch 2026-11-06 破局AI 批次C: revising the same draft after "每周只有5小时". The owner decides each of their own
// sentences (take the rewrite / keep mine in place / remove / my own wording); an outdated sentence is never appended
// after its replacement; undo restores; a proposal made before a later owner edit still applies to untouched sections
// and refuses only the sections the owner changed (three-way merge). Actual HTTP + isolated SQLite + synthetic provider.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const calls=[];let script={};
const reply=json=>({status:'completed',usage:{input_tokens:100,output_tokens:50,total_tokens:150},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(json)}]}]});
const h=await createIslandHost({owner:'b20-poju-c',caller:async body=>{const name=body.text?.format?.name??'chat';const ctx=JSON.parse(body.input[1].content);calls.push(name);const f=script[name];if(!f)throw Error('unexpected call '+name);return reply(f(ctx));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const L='【合成演示】';
const L1='我自己的安排：每周10小时里，周末固定留4小时做作品集。',L2='我每周最多能投入10小时。',P1='我自己的安排：每周5小时里，周末固定留3小时做作品集。';
const section=(content,title)=>{const i=content.indexOf('. '+title+'\n');const rest=content.slice(i);const j=rest.indexOf('\n## ');return j<0?rest:rest.slice(0,j);};
try{
 let task=(await req('POST','/temporary-tasks',op({text:L+'帮我写一份申请准备计划，我每周大约有10小时。'}))).task;
 script.navigator_deliverable_v1=()=>({sections:[{title:'要求对照',body:L+'作品集：尚未满足。推荐信：待核实。',basis:[]},{title:'每周安排',body:L+'每周10小时：前4周做一个完整案例。',basis:[]},{title:'核实问题',body:L+'1. 作品集是否接受课程项目？',basis:[]}]});
 task=(await req('POST',`/temporary-tasks/${task.id}/navigator/deliver`,op({baseVersion:task.version,kind:'document'}))).task;
 const artifactId=task.navigator.deliverable.artifactId,ap=`/temporary-tasks/${task.id}/artifacts/${artifactId}`,nb=`/temporary-tasks/${task.id}/navigator`;
 let art=(await req('GET',ap)).artifact;
 art=(await req('POST',ap+'/edit',op({baseRevisionId:art.currentRevisionId,content:art.revisions.at(-1).content.replace('前4周做一个完整案例。','前4周做一个完整案例。\n'+L1+'\n'+L2)}))).artifact;
 const ownerVersion=art.revisions.at(-1).content;
 // The model rewrites L1 (10→5 hours) and silently drops L2.
 script.navigator_feedback_v1=ctx=>{const s=ctx.artifact.sections;return{explanation:L+'时间减半，只改每周安排。',kept:['要求对照不变'],items:[],paths:[],ownerConflicts:[],sections:s.map(x=>x.ref==='s2'?{ref:'s2',action:'revise',reason:'按每周5小时重排',body:L+'每周5小时：前6周做一个完整案例。\n'+P1}:{ref:x.ref,action:'keep',reason:'不受影响',body:''})};};
 const ask=async()=>{task=(await req('GET',`/temporary-tasks/${task.id}`)).task;task=(await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'constraint',text:'实习延长了，我现在每周只有5小时。'}))).task;return task.navigator.feedback.at(-1);};

 // ---- 1. The proposal pairs each dropped owner sentence with its likely rewrite.
 let fb=await ask();const s2=fb.proposal.sections.find(x=>x.ref==='s2');
 eq(s2.action,'blocked','a section that changes the owner\'s sentences waits for the owner');
 eq(s2.ownerEdits,[{line:L1,proposed:P1},{line:L2,proposed:null}],'owner sentence → its rewrite; a dropped sentence has none');
 eq(fb.proposal.sections.map(x=>x.ref),['s2'],'unaffected sections are not part of the proposal');
 const invalid=await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version,merge:['s2'],ownerChoices:[{ref:'s2',line:L2,choice:'proposed'}]}),422);eq(invalid.error.code,'navigator_owner_choice','cannot "take the rewrite" of a sentence that has none');

 // ---- 2. Take the rewrite for L1, my own wording for L2: no 10-hour sentence is left behind.
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version,merge:['s2'],ownerChoices:[{ref:'s2',line:L1,choice:'proposed'},{ref:'s2',line:L2,choice:'custom',text:'我每周最多能投入5小时。'}]}))).task;
 art=(await req('GET',ap)).artifact;let cur=art.revisions.at(-1),sec=section(cur.content,'每周安排');
 eq(cur.editor,'feedback');ok(sec.includes(P1)&&sec.includes('我每周最多能投入5小时。'),'the owner\'s choices are in the section');
 ok(!sec.includes('10小时'),'no outdated "10小时" sentence is appended after the new 5-hour plan');
 ok(section(cur.content,'要求对照')===section(ownerVersion,'要求对照')&&section(cur.content,'核实问题')===section(ownerVersion,'核实问题'),'other sections unchanged');
 eq(task.navigator.feedback.find(x=>x.id===fb.id).ownerChoices.map(c=>c.choice),['proposed','custom'],'choices recorded');

 // ---- 3. Undo restores the owner's version exactly (as a new revision; history kept).
 art=(await req('POST',ap+'/restore',op({baseRevisionId:art.currentRevisionId,revisionId:art.revisions.at(-2).id}))).artifact;
 eq(art.revisions.at(-1).content,ownerVersion,'undo brings back the version before the revision');ok(art.revisions.length===4,'history kept');

 // ---- 4. Keep mine (in place of the rewrite, not appended) and remove the other: the conflict stays visible, nothing duplicated.
 fb=await ask();
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version,merge:['s2'],ownerChoices:[{ref:'s2',line:L1,choice:'original'},{ref:'s2',line:L2,choice:'remove'}]}))).task;
 art=(await req('GET',ap)).artifact;sec=section(art.revisions.at(-1).content,'每周安排');
 ok(sec.includes(L1)&&!sec.includes(P1),'my sentence kept in the rewrite\'s place, the rewrite not added next to it');
 ok(sec.indexOf('每周5小时：')<sec.indexOf(L1),'kept sentence sits where its rewrite was');ok(!sec.includes(L2),'removed as chosen');
 art=(await req('POST',ap+'/restore',op({baseRevisionId:art.currentRevisionId,revisionId:art.revisions.at(-2).id}))).artifact;

 // ---- 5. Three-way merge: the owner edits another section after the proposal → the revision still applies there.
 fb=await ask();
 art=(await req('POST',ap+'/edit',op({baseRevisionId:art.currentRevisionId,content:art.revisions.at(-1).content.replace('推荐信：待核实。','推荐信：待核实（已问一位老师）。')}))).artifact;
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version,merge:['s2'],ownerChoices:[{ref:'s2',line:L1,choice:'proposed'},{ref:'s2',line:L2,choice:'remove'}]}))).task;
 art=(await req('GET',ap)).artifact;cur=art.revisions.at(-1);
 ok(cur.content.includes('推荐信：待核实（已问一位老师）。'),'the owner\'s later edit in another section is kept');ok(section(cur.content,'每周安排').includes(P1),'the revision applied to the untouched section');
 art=(await req('POST',ap+'/restore',op({baseRevisionId:art.currentRevisionId,revisionId:art.revisions.at(-2).id}))).artifact;

 // ---- 6. ...but a revised section the owner changed meanwhile is refused by name, and the rest can still be applied.
 fb=await ask();
 art=(await req('POST',ap+'/edit',op({baseRevisionId:art.currentRevisionId,content:art.revisions.at(-1).content.replace('前4周做一个完整案例。','前5周做一个完整案例。')}))).artifact;
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;const before=art.revisions.at(-1).content;
 const refused=await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version,merge:['s2'],ownerChoices:[{ref:'s2',line:L1,choice:'proposed'},{ref:'s2',line:L2,choice:'remove'}]}),409);
 eq(refused.error.code,'navigator_artifact_changed');ok(refused.error.message.includes('每周安排'),'the refusal names the section the owner changed');
 eq((await req('GET',ap)).artifact.revisions.at(-1).content,before,'nothing overwritten');
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version,exclude:{items:[],paths:[],sections:['s2']}}))).task;
 eq((await req('GET',ap)).artifact.revisions.at(-1).content,before,'keeping my version of that section applies nothing to it');eq(task.navigator.feedback.at(-1).status,'applied');

 // ---- 7. The model drops an owner sentence but suggests new wording in ownerConflicts: that wording becomes the option.
 const S2='我每周最多能投入5小时。';
 script.navigator_feedback_v1=ctx=>{const s=ctx.artifact.sections;return{explanation:L+'时间减半。',kept:[],items:[],paths:[],ownerConflicts:[{line:L2,reason:'仍写10小时',suggestion:S2}],sections:s.map(x=>x.ref==='s2'?{ref:'s2',action:'revise',reason:'按每周5小时重排',body:L+'每周5小时：前6周做一个完整案例。\n'+P1}:{ref:x.ref,action:'keep',reason:'不受影响',body:''})};};
 fb=await ask();const s2b=fb.proposal.sections.find(x=>x.ref==='s2');
 eq(s2b.ownerEdits.find(e=>e.line===L2).proposed,S2,'the suggested wording is offered for the dropped sentence');
 eq(fb.proposal.ownerConflicts[0].suggestion,S2,'suggestion kept on the conflict');
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version,merge:['s2'],ownerChoices:s2b.ownerEdits.filter(e=>e.proposed).map(e=>({ref:'s2',line:e.line,choice:'proposed'}))}))).task;
 eq(s2b.ownerEdits.length,3,'all three owner sentences in this section are offered (incl. the earlier "前5周" edit)');
 sec=section((await req('GET',ap)).artifact.revisions.at(-1).content,'每周安排');
 ok(sec.includes(S2)&&!sec.includes(L2),'taking the suggestion puts the new wording in, not the old sentence');ok(!sec.includes('10小时'),'no 10-hour sentence left');

 // ---- 8. A title that the new information overturns is renamed with the revision; undo, then a later revision still works.
 script.navigator_feedback_v1=ctx=>{const s=ctx.artifact.sections;return{explanation:L+'时间再减。',kept:[],items:[],paths:[],ownerConflicts:[],sections:s.map(x=>x.ref==='s2'?{ref:'s2',action:'revise',reason:'按每周4小时重排',title:'每周4小时安排',body:L+'每周4小时：前8周做一个完整案例。\n'+P1.replace('每周5小时','每周4小时')+'\n'+S2.replace('5小时','4小时')}:{ref:x.ref,action:'keep',reason:'不受影响',title:x.title,body:''})};};
 fb=await ask();const s2c=fb.proposal.sections.find(x=>x.ref==='s2');eq(s2c.newTitle,'每周4小时安排','a new title is proposed');ok(!fb.proposal.sections.some(x=>x.ref!=='s2'),'unchanged titles are not proposals');
 task=(await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version,...s2c.action==='blocked'?{merge:['s2'],ownerChoices:(s2c.ownerEdits??[]).filter(e=>e.proposed).map(e=>({ref:'s2',line:e.line,choice:'proposed'}))}:{}}))).task;
 art=(await req('GET',ap)).artifact;ok(art.revisions.at(-1).content.includes('## 2. 每周4小时安排\n'),'heading renamed in the draft');eq(task.navigator.deliverable.sections[1].title,'每周4小时安排','recorded title renamed');
 art=(await req('POST',ap+'/restore',op({baseRevisionId:art.currentRevisionId,revisionId:art.revisions.at(-2).id}))).artifact;ok(art.revisions.at(-1).content.includes('## 2. 每周安排\n'),'undo brings the old heading back');
 script.navigator_feedback_v1=ctx=>{eq(ctx.artifact.sections.length,3,'after undo the sections are still found by their headings');return{explanation:L+'不改。',kept:['都不变'],items:[],paths:[],ownerConflicts:[],sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'keep',reason:'不受影响',title:x.title,body:''}))};};
 fb=await ask();eq(fb.status,'proposed','a later revision still works after undoing a rename');
 task=(await req('POST',`${nb}/feedback/${fb.id}/decline`,op({baseVersion:task.version}))).task;

 const backup=await req('GET','/export');ok((await verifyIslandBackup(backup)).passed,'backup with owner choices verifies');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls.length,realProviderCalls:0,scope:'破局AI C: per-sentence owner choices (rewrite/keep in place/remove/own wording), no outdated sentence appended, undo, three-way merge with section-named refusal, backup.'}));
}finally{await h.close?.();}
