// 破局AI continuity experiment (report §四, 2026-11-07). Kept apart from ordinary editing tests (not a *-test.mjs).
// Two repeatable paths with the same model caller, the same authorised research plan and the same method (论点与结构反馈);
// the only difference is whether the task automatically picks up the owner's confirmed progress and draft version.
//   Session 1 (both): the plan → "最该改的一处" → the owner adopts it in their own words (version 2).
//   Session 2 (a condition changed: "截止日期提前了，我今天只有 30 分钟，接下来改哪一处？"):
//     control   — a new task; the owner has to bring back what the task needs (by default the plan file they still have,
//                 i.e. version 1, plus the deadline and what is done);
//     candidate — the same task reopened: self linked (goal with deadline), current version 2, history kept.
// Records per path: owner re-inputs, whether the owner's earlier edit survives, whether the next step is completed and
// what the model received. Synthetic model by default (results show the mechanics, not user value).
// Usage: node scripts/experiments/continuity-ab.mjs <output.json> [--control-input=original-file|copied-latest]
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
const out=process.argv[2];if(!out)throw Error('output path required');
const CONTROL_INPUT=(process.argv.find(a=>a.startsWith('--control-input='))??'').split('=')[1]||'original-file';
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const PLAN='【合成】研究计划：远程协作中的打断\n研究问题：消息打断如何影响远程工程师的专注。\n主张：减少消息打断能让远程团队的开发效率提高30%。\n方法：访谈8名远程工程师，请每人讲最近一次被打断的经过。';
const OWNER_FIX='减少消息打断可能提高远程团队的开发效率（幅度待访谈后核实）。';
const CONDITION='截止日期提前了，我今天只有 30 分钟，接下来改哪一处？';
// The same synthetic model for both paths: it reads only what it is given.
const calls=[];
function model(ctx,name){const text=String(ctx.upstream?.content??''),rec={path:current,name,sawDeadline:JSON.stringify(ctx).includes('2026-12-01'),sawVersion2:text.includes(OWNER_FIX),sawCondition:JSON.stringify(ctx).includes('30 分钟')};calls.push(rec);
 if(name==='navigator_diagnosis_v1'){const lines=text.split('\n');
  const claim=lines.find(l=>/提高\d+%/.test(l)&&!/待|来源|数据显示/.test(l)),method=lines.find(l=>/访谈\d+名/.test(l)&&!/记录/.test(l));
  if(claim){const q=claim.replace(/^[^：]*：/,'');return{found:true,quote:q,problem:'关键主张缺乏证据',why:'核心主张没有来源。',suggestion:'改成待检验的说法。',replacement:'减少消息打断可能提高远程团队的开发效率（幅度【待补：来源】）。',noIssueReason:''};}
  if(method){const q=method.replace(/^[^：]*：/,'');return{found:true,quote:q,problem:'方法测不到主张需要的东西',why:'访谈经过不能说明效率变化。',suggestion:'补一项记录方式。',replacement:q.replace('。','，并记录打断前后在做的任务（【待补：记录方式】）。'),noIssueReason:''};}
  return{found:false,quote:'',problem:'',why:'',suggestion:'',replacement:'',noIssueReason:'没有需要优先改的实质问题。'};}
 return{blocks:[{kind:'paragraph',text:'【合成】收到。',sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]};}
let current='';
const h=await createIslandHost({owner:'continuity-ab-synthetic',caller:async body=>{const name=body.text?.format?.name??'chat',ctx=JSON.parse(body.input[1].content);const o=model(ctx,name);return{status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]};}});
const req=async(method,path,body)=>{const r=await h.http(method,path,body),v=await r.json();if(r.status!==200)throw Error(`${method} ${path} ${r.status} ${JSON.stringify(v.error)}`);return v;};
async function newTask(text){return(await req('POST','/temporary-tasks',op({text}))).task;}
async function addPlan(task,text,title){const T='/temporary-tasks/'+task.id,id=crypto.randomUUID();task=(await req('POST',T+'/materials',op({baseVersion:task.version,items:[{id,title,text,hash:hash(text)}]}))).task;if(!task.materials.find(m=>m.id===id).selected)task=(await req('POST',T+'/material-selection',op({baseVersion:task.version,materialId:id,selected:true}))).task;return(await req('POST',T+'/navigator/adopt',op({baseVersion:task.version,materialId:id,request:'找出最该改的一处'}))).task;}
async function useMethod(task){const T='/temporary-tasks/'+task.id,o=(await req('GET',`${T}/methods?generation=1`)).options.find(x=>x.selection.methodId==='writing-argument');return(await req('POST',T+'/methods',op({baseVersion:task.version,selection:o.selection}))).task;}
async function diagnoseAndAdopt(task,own){const T='/temporary-tasks/'+task.id,artifactId=task.navigator.deliverable.artifactId;task=(await req('POST',T+'/navigator/diagnose',op({baseVersion:task.version,artifactId}))).task;const d=task.navigator.diagnoses?.at(-1);if(!d||d.status!=='open')return{task,d,adopted:false};task=(await req('POST',`${T}/navigator/diagnoses/${d.id}/adopt`,op({baseVersion:task.version,text:own??d.replacement}))).task;return{task,d,adopted:true};}
const latest=async task=>{const a=(await req('GET',`/temporary-tasks/${task.id}/artifacts`)).items.find(e=>e.artifact.id===task.navigator.deliverable.artifactId).artifact;return a.revisions.find(r=>r.id===a.currentRevisionId).content;};
try{
 // Shared setup: one self holding the goal with the deadline, the method installed.
 const w=await req('POST','/workspaces',op({profileId:null,profileVersion:null,name:'合成研究分身',idea:'合成',purpose:'合成',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'})),S=w.self;
 const ev=(await req('POST',`/workspaces/${w.workspace.id}/notes`,op({baseVersion:w.workspace.version,text:'【合成】研究计划要在12月1日前交。'}))).event;
 await req('POST','/memories',op({selfId:S.id,sourceEventId:ev.id,text:'【合成】提交研究计划',subject:'self',kind:'preference',guidance:{role:'goal',state:'confirmed',deadline:'2026-12-01'}}));
 const entry=(await req('GET','/capabilities/skill-library')).entries.find(e=>e.id==='platform-writing-feedback');await req('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 const link=async task=>{const s=(await req('GET','/world?topics=1')).selves.find(x=>x.id===S.id);return(await req('POST',`/temporary-tasks/${task.id}/assign`,op({baseVersion:task.version,selfId:s.id,selfVersion:s.version,lifecycleVersion:s.lifecycleVersion??0}))).task;};
 const results={};
 for(const path of ['control','candidate']){current=path;const r={reInputs:[],session1:{},session2:{}};
  // Session 1 — identical in both paths.
  let t1=await newTask('帮我找出这份研究计划最该改的一处');t1=await link(t1);t1=await useMethod(t1);t1=await addPlan(t1,PLAN,'合成研究计划');
  let s1=await diagnoseAndAdopt(t1,OWNER_FIX);r.session1={adopted:s1.adopted,problem:s1.d?.problem,ownerEditSaved:(await latest(s1.task)).includes(OWNER_FIX)};
  // Session 2 — the condition changed.
  let t2;
  if(path==='control'){t2=await newTask(CONDITION);r.reInputs.push('重新说明这件事（新事项）');
   t2=await link(t2);r.reInputs.push('重新选分身（目标与截止日期）');t2=await useMethod(t2);r.reInputs.push('重新选方法');
   const plan=CONTROL_INPUT==='copied-latest'?await latest(s1.task):PLAN;r.reInputs.push(CONTROL_INPUT==='copied-latest'?'从旧事项复制最新稿再上传':'重新上传手上的研究计划文件（第1版）');
   t2=await addPlan(t2,plan,'合成研究计划');
   const sent=(await req('POST',`/temporary-tasks/${t2.id}/send`,op({baseVersion:t2.version,text:CONDITION,selfId:S.id}))).task;t2=sent;
   r.reInputs.push('重新说明已改过哪一处（否则不知道）');}
  else{t2=(await req('GET',`/temporary-tasks/${s1.task.id}`)).task;t2=(await req('POST',`/temporary-tasks/${t2.id}/send`,op({baseVersion:t2.version,text:CONDITION,selfId:S.id}))).task;}
  const s2=await diagnoseAndAdopt(t2);const final=await latest(s2.task);
  r.session2={nextFixProblem:s2.d?.problem??null,repeatedFixedProblem:s2.d?.problem==='关键主张缺乏证据',nextStepDone:s2.adopted&&s2.d?.problem!=='关键主张缺乏证据',ownerEditPreserved:final.includes(OWNER_FIX),modelSawVersion2:calls.filter(c=>c.path===path&&c.name==='navigator_diagnosis_v1').at(-1)?.sawVersion2??false,modelSawDeadline:calls.filter(c=>c.path===path).at(-1)?.sawDeadline??false};
  r.reInputCount=r.reInputs.length;results[path]=r;}
 const report={experiment:'continuity-ab',model:'synthetic (same caller both paths)',material:'same synthetic plan',method:'论点与结构反馈 (writing-argument), both paths',onlyDifference:'whether the task auto-resumes confirmed progress and the draft version',controlInput:CONTROL_INPUT,results,calls,realProviderCalls:0,caveat:'Synthetic model and scripted owner actions: shows what each path carries and costs in steps, not whether people value it. Real-model and real-user runs are separate.'};
 writeFileSync(out,JSON.stringify(report,null,1));console.log(JSON.stringify({controlInput:CONTROL_INPUT,control:{reInputs:results.control.reInputCount,ownerEditPreserved:results.control.session2.ownerEditPreserved,nextStepDone:results.control.session2.nextStepDone,repeated:results.control.session2.repeatedFixedProblem},candidate:{reInputs:results.candidate.reInputCount,ownerEditPreserved:results.candidate.session2.ownerEditPreserved,nextStepDone:results.candidate.session2.nextStepDone,repeated:results.candidate.session2.repeatedFixedProblem}}));
}finally{await h.close?.();}
