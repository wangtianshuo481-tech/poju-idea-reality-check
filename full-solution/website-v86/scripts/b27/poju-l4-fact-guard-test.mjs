// 破局AI report L4 (2026-11-07): "请把这份清单改短一点" must change only the wording; "截止日期提前了，我今天只有 30 分钟" changes
// only what the new condition affects and leaves an unstated new deadline as 待确认. Same synthetic checklist and starting
// state for both. Checks the request the model gets, how the request is classified, the proposal (a model that adds or
// drops facts is held for the owner), and that the current draft and its versions stay as they are until adoption.
// Synthetic provider, isolated database, no real model.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const seen=[];let next=null;
const wrap=o=>({status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const h=await createIslandHost({owner:'b27-l4',caller:async body=>{const name=body.text?.format?.name??'chat',ctx=JSON.parse(body.input[1].content);seen.push({name,ctx,system:String(body.input[0].content),raw:body.input[1].content});const f=next;next=null;if(!f)throw Error('unexpected call '+name);return wrap(f(ctx));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const TODAY='- [ ] 把简历里的课程项目写成一段研究兴趣（约1小时）\n- [ ] 看研究室近两年的论文目录，挑两篇',DEADLINE='- [ ] 2026-12-01 前整理好全部申请材料';
const MINE='- [x] 已列出研究室近两年的三篇论文（我自己记的进展）';
const fb={kept:[],items:[],paths:[],ownerConflicts:[]};
async function checklistTask(){
 let task=(await req('POST','/temporary-tasks',op({text:'【合成】我想申请这个研究室，帮我列今天的准备'}))).task;const T='/temporary-tasks/'+task.id;
 next=()=>({title:'研究室申请准备清单',sections:[{title:'今天',body:TODAY,basis:[]},{title:'截止前',body:DEADLINE,basis:[]}]});
 task=(await req('POST',T+'/navigator/deliver',op({baseVersion:task.version,kind:'prep',request:'给我一份可以勾选的准备清单'}))).task;
 let art=(await req('GET',T+'/artifacts')).items[0].artifact;const v1=art.revisions.at(-1).content;
 art=(await req('POST',`${T}/artifacts/${art.id}/edit`,op({baseRevisionId:art.currentRevisionId,content:v1.replace('挑两篇','挑两篇\n'+MINE)}))).artifact;
 task=(await req('GET',T)).task;return{T,task,art};
}
const versions=async(T,id)=>{const a=(await req('GET',T+'/artifacts')).items.find(e=>e.artifact.id===id).artifact;return{n:a.revisions.length,current:a.currentRevisionId,content:a.revisions.find(r=>r.id===a.currentRevisionId).content};};
try{
 // The page sends an expression edit as a revision now (it used to fall to chat, or to 新的限制 when forced).
 const work=readFileSync(new URL('../../components/poju/poju-workspace.tsx',import.meta.url),'utf8');
 ok(/isExpressionEdit\(value\)\)\?'revise'/.test(work),'page: an expression edit is sent as a revision request (kind revise)');
 ok(/isExpressionEdit\(text\)\)\?'update'/.test(work),'page: an expression edit on a draft goes to revision, not chat');

 // ---- A: "请把这份清单改短一点"
 const A=await checklistTask(),before=await versions(A.T,A.art.id);
 ok(before.content.includes(MINE)&&before.content.includes('2026-12-01'),'A: starting state has the owner line and the deadline');
 // A1 as the old page sent it (kind constraint), with a model that adds conditions and drops the deadline (the L4 behaviour).
 next=ctx=>{const s=seen.at(-1);eq(ctx.navigator.feedback.kind,'revise','A: classified on the server as a revision, not a new condition');ok(s.system.includes('本轮只要求调整表达'),'A: the model is told to change wording only');ok(!s.system.includes('相关处写“待确认”')&&!s.system.includes('截止日期提前'),'A: no 待确认 rule and no "截止日期提前" example in a wording request');ok(!/30\s*分钟|只有30|提前/.test(s.raw),'A: nothing about 30 minutes or an earlier deadline is in the request');
  const [t,d]=ctx.artifact.sections;return{...fb,diagnosis:'condition',explanation:'【合成·错误示范】按今天只有30分钟压缩。',sections:[{ref:t.ref,action:'revise',reason:'缩短',title:t.title,body:'- [ ] 用30分钟写研究兴趣\n- [ ] 挑两篇论文\n'+MINE},{ref:d.ref,action:'revise',reason:'缩短',title:d.title,body:'- [ ] 截止日期提前，尽快整理材料'}]};};
 let task=(await req('POST',A.T+'/navigator/feedback',op({baseVersion:A.task.version,kind:'constraint',artifactId:A.art.id,text:'请把这份清单改短一点。'}))).task;
 let f=task.navigator.feedback.at(-1);eq([f.kind,f.status,f.proposal.diagnosis],['revise','proposed','expression'],'A: stored as a revision, judged as wording');
 // Line by line (2026-11-07): the fact lines go back to the owner's wording, the added 30 minutes and "截止日期提前" are left out.
 const [s1]=f.proposal.sections;eq(f.proposal.sections.map(x=>[x.title,x.action]),[['今天','revise']],'A: repaired line by line; only the section that still has a wording change is proposed');
 ok(f.proposal.kept.some(x=>x.includes('截止前')&&x.includes('按原句保留')),'A: the deadline section only had fact changes, so it stays as it is and says so: '+JSON.stringify(f.proposal.kept));
 ok(s1.after.includes('约1小时')&&s1.after.includes(MINE)&&!/30\s*分钟/.test(s1.after),'A: 1-hour estimate and completed item kept, no 30 minutes: '+s1.after);
 ok(s1.after.indexOf('约1小时')>=0&&s1.after.indexOf('约1小时')<s1.after.indexOf(MINE),'A: the restored line is back in its place (before the completed item)');
 ok(s1.factKept.some(x=>x.includes('30分钟')),'A: what was kept or left out is listed: '+JSON.stringify(s1.factKept));
 eq(await versions(A.T,A.art.id),before,'A: current draft and versions unchanged while the proposal waits');
 task=(await req('POST',`${A.T}/navigator/feedback/${f.id}/decline`,op({baseVersion:task.version}))).task;
 // A2 a model that only shortens the wording: applied, facts kept.
 next=ctx=>{const [t]=ctx.artifact.sections;return{...fb,diagnosis:'expression',explanation:'只缩短措辞。',sections:[{ref:t.ref,action:'revise',reason:'合并措辞',title:t.title,body:'- [ ] 课程项目写成研究兴趣（约1小时）\n- [ ] 挑近两年论文两篇\n'+MINE}]};};
 task=(await req('POST',A.T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:A.art.id,text:'请把这份清单改短一点。'}))).task;
 f=task.navigator.feedback.at(-1);eq(f.proposal.sections.map(x=>[x.action,x.factIssues]),[['revise',undefined]],'A: a wording-only rewrite is not held');
 eq(await versions(A.T,A.art.id),before,'A: still unchanged before adoption');
 task=(await req('POST',`${A.T}/navigator/feedback/${f.id}/apply`,op({baseVersion:task.version}))).task;
 const afterA=await versions(A.T,A.art.id);eq(afterA.n,before.n+1,'A: one new version after adoption');ok(afterA.content.includes('约1小时')&&afterA.content.includes('2026-12-01')&&afterA.content.includes(MINE)&&!/30\s*分钟/.test(afterA.content),'A: deadline, time estimate and completed item kept; no 30 minutes');

 // ---- B: "截止日期提前了，我今天只有 30 分钟"
 const B=await checklistTask(),beforeB=await versions(B.T,B.art.id);
 next=ctx=>{const s=seen.at(-1);eq(ctx.navigator.feedback.kind,'constraint','B: a new condition');ok(s.system.includes('相关处写“待确认”')&&!s.system.includes('本轮只要求调整表达'),'B: told to mark an unstated new value 待确认; not the wording rule');
  const [t,d]=ctx.artifact.sections;return{...fb,diagnosis:'condition',explanation:'今天只有30分钟。',sections:[{ref:t.ref,action:'revise',reason:'只有30分钟',title:t.title,body:'- [ ] 用30分钟写研究兴趣的三句话提纲\n'+MINE},{ref:d.ref,action:'revise',reason:'截止提前',title:d.title,body:'- [ ] 11月20日前整理好全部申请材料'}]};};
 task=(await req('POST',B.T+'/navigator/feedback',op({baseVersion:B.task.version,kind:'constraint',artifactId:B.art.id,text:'截止日期提前了，我今天只有 30 分钟'}))).task;
 f=task.navigator.feedback.at(-1);const [b1,b2]=f.proposal.sections;
 eq(b1.action,'revise','B: the 30-minute plan for today is a normal revision (the owner gave 30 minutes)');
 eq(b2.action,'blocked','B: an invented new deadline is held');ok(b2.factIssues.some(x=>x.includes('新增日期 11月20日')),'B: the invented date is named: '+b2.factIssues.join(' | '));
 eq(await versions(B.T,B.art.id),beforeB,'B: current draft and versions unchanged while the proposal waits');
 task=(await req('POST',`${B.T}/navigator/feedback/${f.id}/decline`,op({baseVersion:task.version}))).task;
 next=ctx=>{const [t,d]=ctx.artifact.sections;return{...fb,diagnosis:'condition',explanation:'今天只有30分钟；新截止日期没给，待确认。',sections:[{ref:t.ref,action:'revise',reason:'只有30分钟',title:t.title,body:'- [ ] 用30分钟写研究兴趣的三句话提纲\n'+MINE},{ref:d.ref,action:'revise',reason:'截止提前但没给日期',title:d.title,body:'- [ ] 截止日期：待确认（原为12月1日），确认后倒排'}]};};
 task=(await req('POST',B.T+'/navigator/feedback',op({baseVersion:task.version,kind:'constraint',artifactId:B.art.id,text:'截止日期提前了，我今天只有 30 分钟'}))).task;
 f=task.navigator.feedback.at(-1);eq(f.proposal.sections.map(x=>x.action),['revise','revise'],'B: 待确认 with the old date as reference is not held');
 task=(await req('POST',`${B.T}/navigator/feedback/${f.id}/apply`,op({baseVersion:task.version}))).task;
 const afterB=await versions(B.T,B.art.id);eq(afterB.n,beforeB.n+1,'B: one new version after adoption');ok(afterB.content.includes('待确认')&&afterB.content.includes('30分钟')&&afterB.content.includes(MINE),'B: 30 minutes, 待确认 deadline and the completed item');
 // Earlier versions stay reachable.
 const all=(await req('GET',B.T+'/artifacts')).items[0].artifact.revisions;ok(all[0].content.includes('2026-12-01')&&all.length===3,'B: version 1 (AI) and 2 (owner tick) still there');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:seen.length,realProviderCalls:0,scope:'Report L4: wording-only edits classified as revise with a wording rule; added/dropped dates, durations, percentages and completed items are held for the owner; a new condition without a new date is 待确认 and an invented date is held; the draft and its versions are unchanged until adoption.'}));
}finally{await h.close?.();}
