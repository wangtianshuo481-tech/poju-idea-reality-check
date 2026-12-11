// Replays the real model's own replies from the approved live run (2026-11-07) through the current server, no new call.
// A "请把这份清单改短一点。": the model shortened well but reworded the owner's completed item (近两年 → 近年). Line-level
// protection keeps that line as the owner wrote it and lets the rest of the shortening through.
// B "截止日期提前了，我今天只有 30 分钟": unchanged result (待确认, 30 minutes, completed item kept).
// The checklist and the owner's tick are set up exactly as in the live run. Isolated database.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const RAW=JSON.parse(readFileSync(new URL('./fixtures/live-first-batch-raw.json',import.meta.url),'utf8'));
const CHECKLIST='【合成测试】研究室申请准备清单\n今天：\n- [ ] 把简历里的两个人机交互课程项目写成一段研究兴趣（约1小时）\n- [ ] 看研究室近两年的论文目录，挑两篇\n本周：\n- [ ] 写一封给研究室老师的自我介绍邮件草稿（只是草稿，不会发送）\n- [ ] 核实研究室对语言成绩和推荐信的要求（材料里没有，不替你补写）\n截止前：\n- [ ] 2026-12-01 前整理好全部申请材料';
const MINE='- [x] 已列出研究室近两年的三篇论文（我自己记的进展）';
let next=null;const seen=[];
const h=await createIslandHost({owner:'b27-l4-replay',caller:async body=>{seen.push({system:String(body.input[0].content)});const raw=next;next=null;if(!raw)throw Error('unexpected call');return{status:'completed',usage:{input_tokens:0,output_tokens:0,total_tokens:0},output:[{type:'message',content:[{type:'output_text',text:raw}]}]};}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
async function setup(){let task=(await req('POST','/temporary-tasks',op({text:'帮我整理研究室申请准备清单'}))).task;const T='/temporary-tasks/'+task.id,id=crypto.randomUUID();
 task=(await req('POST',T+'/materials',op({baseVersion:task.version,items:[{id,title:'合成测试准备清单',text:CHECKLIST,hash:hash(CHECKLIST)}]}))).task;if(!task.materials[0].selected)task=(await req('POST',T+'/material-selection',op({baseVersion:task.version,materialId:id,selected:true}))).task;
 task=(await req('POST',T+'/navigator/adopt',op({baseVersion:task.version,materialId:id,request:'帮我整理研究室申请准备清单'}))).task;let a=(await req('GET',T+'/artifacts')).items[0].artifact;
 a=(await req('POST',`${T}/artifacts/${a.id}/edit`,op({baseRevisionId:a.currentRevisionId,content:a.revisions.at(-1).content.replace('- [ ] 看研究室近两年的论文目录，挑两篇','- [ ] 看研究室近两年的论文目录，挑两篇\n'+MINE)}))).artifact;return{T,task:(await req('GET',T)).task,a};}
try{
 // A
 let A=await setup();next=RAW.A;
 let t=(await req('POST',A.T+'/navigator/feedback',op({baseVersion:A.task.version,kind:'revise',artifactId:A.a.id,text:'请把这份清单改短一点。'}))).task;
 ok(!seen.at(-1).system.includes('相关处写“待确认”')&&!seen.at(-1).system.includes('截止日期提前'),'A: the wording request no longer carries the 待确认 rule or a "截止日期提前" example');
 let s=t.navigator.feedback.at(-1).proposal.sections[0];
 eq(s.action,'revise','A (real reply): no longer held as a whole section');
 ok(s.after.includes(MINE),'A: the owner\'s completed item is exactly as written (近两年)');ok(!s.after.includes('研究室近年的三篇'),'A: the reworded completed item is not used');
 ok(s.after.includes('2026-12-01')&&s.after.includes('约1小时'),'A: deadline and time estimate kept');
 ok(s.after.includes('写自我介绍邮件草稿（不发送）')&&s.after.includes('核实语言成绩和推荐信要求'),'A: the rest of the shortening is kept');
 ok(s.factKept?.some(x=>x.includes('按原句保留')&&x.includes('近两年')),'A: the kept line is listed for the owner: '+JSON.stringify(s.factKept));
 eq((await req('GET',A.T+'/artifacts')).items[0].artifact.revisions.length,2,'A: nothing saved before adoption');
 t=(await req('POST',`${A.T}/navigator/feedback/${t.navigator.feedback.at(-1).id}/apply`,op({baseVersion:t.version}))).task;
 const after=(await req('GET',A.T+'/artifacts')).items[0].artifact.revisions.at(-1).content;ok(after.includes(MINE)&&after.includes('（不发送）'),'A: adopted: shorter, with the owner\'s line intact');
 // B
 const B=await setup();next=RAW.B;
 t=(await req('POST',B.T+'/navigator/feedback',op({baseVersion:B.task.version,kind:'constraint',artifactId:B.a.id,text:'截止日期提前了，我今天只有 30 分钟'}))).task;
 ok(seen.at(-1).system.includes('相关处写“待确认”')&&!seen.at(-1).system.includes('本轮只要求调整表达'),'B: new condition gets the 待确认 rule, not the wording rule');
 s=t.navigator.feedback.at(-1).proposal.sections[0];eq([s.action,s.factKept,s.factIssues],['revise',undefined,undefined],'B (real reply): a plain revision, as before');ok(s.after.includes('待确认')&&s.after.includes(MINE),'B: 待确认 and the completed item');
 console.log(JSON.stringify({passed:true,checks,realReplaysUsed:2,newProviderCalls:0,scope:'Real replies from the approved live run: the wording edit is no longer held as a whole; the reworded completed item goes back to the owner\'s line and the rest of the shortening is kept; the new-condition reply is unchanged.'}));
}finally{await h.close?.();}
