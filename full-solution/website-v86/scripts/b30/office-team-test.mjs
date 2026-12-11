// 2026-11-09 (5174 demo copy): 多分身办公室 and 分工. Proves from what the model actually receives and what is stored:
//  1 分工 is started by the owner: one plan call, one call per piece of work, one merge call; nothing else is called;
//  2 each piece's request carries only the sources it was given plus what earlier pieces handed on (the other material's
//    text is not in it); the plan cannot hand a piece a source this task may not use, nor a hand-off from a later piece;
//  3 quotes are kept as verified only when found verbatim in that piece's sources or hand-off; a made-up quote is marked;
//  4 a material the owner left out of this task is not sent in any form (not its text, not its title) to any call;
//  5 no material → refused before any call; replay does not call again; another account cannot start it;
//  6 the office model (what the page draws) reads these records: desks, hand-offs, rail, stale and changed-time notes.
// Synthetic provider, isolated database, no real model.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
const {officeModel,timeBudget,minutesIn,supportFor,revisedBy}=await import('../../components/poju/poju-office-model.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),L='【合成】';
const CV=L+'简历：项目二：校园App可用性测试，任务成功率从62%提升到81%。没有实习经历。没有作品集。标识 MK-CV-2207';
const REC=L+'投递记录：投了12个岗位，收到0个面试邀请。\n1. 甲科技 用户研究员（社招，要求3年以上经验）— 简历未通过 标识 MK-REC-5531\n9. 壬科技 2027届校招 用户研究员（要求附作品集）— 简历未通过';
const calls=[];let emptyPlan=false,midChange=null;
const wrap=o=>({status:'completed',usage:{input_tokens:10,output_tokens:5,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const chat=t=>wrap({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]});
let cvId='';
const caller=async body=>{const name=body.text?.format?.name??'chat',ctx=JSON.parse(body.input[1].content);calls.push({name,ctx,raw:JSON.stringify(body)});
 if(name==='team_plan_v1'){if(emptyPlan)return wrap({reason:'资料不足以分开做。',steps:[]});const rec=ctx.sources.find(x=>/投递/.test(x.title));
  return wrap({reason:'先分组再核对。',steps:[{role:'投递分组',duty:'分组并交出校招岗',sourceIds:[rec.id,'not-a-source'],needs:[]},{role:'要求核对',duty:'核对校招岗要求',sourceIds:[cvId],needs:['w1','w3']},{role:'空工作',duty:'什么都不读',sourceIds:[],needs:[]}]});}
 if(name==='team_step_v1'&&ctx.role==='投递分组'&&midChange){const go=midChange;midChange=null;await go();}
 if(name==='team_step_v1'){const own=ctx.sources,rec=own.find(x=>/投递/.test(x.title)),cv=own.find(x=>/简历/.test(x.title));
  if(ctx.role==='投递分组')return wrap({findings:[{text:'12 条里 8 条是社招',quote:{sourceId:rec.id,text:'甲科技 用户研究员（社招，要求3年以上经验）'}},{text:'编出来的一句',quote:{sourceId:rec.id,text:'这句不在原文里'}}],handoff:'交给要求核对的 4 个校招岗：\n9. 壬科技 2027届校招 用户研究员（要求附作品集）— 简历未通过',open:''});
  return wrap({findings:[{text:'4 个校招岗里 3 个要求作品集',quote:{sourceId:'w1',text:'壬科技 2027届校招 用户研究员（要求附作品集）'}},...cv?[{text:'简历写着没有作品集',quote:{sourceId:cv.id,text:'没有作品集。'}}]:[]],handoff:'交给汇总',open:cv?'':'这次没带入简历'});}
 if(name==='team_merge_v1')return wrap({next:'用 25 分钟对照 4 个校招岗的要求',why:[{text:'12 个里 8 个是社招',from:['w1']},{text:'指向不存在的工作',from:['w9']}],unconfirmed:['没有面试的原因还没证实'],ask:null});
 return chat(L+'回复');};
const h=await createIslandHost({owner:'b30-office',caller});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const ASK='我投了几轮简历都没有面试，今天只有 25 分钟，我先做什么？';
try{
 const ws=(await req('POST','/workspaces',op({profileId:null,profileVersion:null,name:L+'求职分身',idea:L+'找用户研究岗位',purpose:'合成',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}))).self;
 const live=async()=>(await req('GET','/world?topics=1')).selves.find(x=>x.id===ws.id);
 let run=(await req('POST','/runs',op({selfId:ws.id,baseVersion:(await live()).version,kind:'talk',text:L+'我想在2027年3月底前拿到用户研究岗位的offer',materialIds:[],capabilityPolicy:'none'}))).run;if(run.status==='ready')await req('POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));
 const said=(await req('GET','/world?topics=1')).events.find(e=>e.runId===run.id&&e.type==='user');
 const goal=(await req('POST','/memories',op({selfId:ws.id,sourceEventId:said.id,text:L+'2027年3月底前拿到用户研究岗位的offer',subject:'self',kind:'preference',guidance:{role:'goal',state:'confirmed',deadline:'2027-03-31'}}))).memory;
 const cv=(await req('POST','/materials',op({selfId:ws.id,title:'简历（合成）',text:CV,attitude:'reference'}))).material;cvId=cv.id;
 const rec=(await req('POST','/materials',op({selfId:ws.id,title:'投递记录（合成）',text:REC,attitude:'reference'}))).material;
 const link=async text=>{let t=(await req('POST','/temporary-tasks',op({text}))).task;const self=await live();return (await req('POST',`/temporary-tasks/${t.id}/assign`,op({baseVersion:t.version,selfId:self.id,selfVersion:self.version,lifecycleVersion:self.lifecycleVersion??0}))).task;};

 // 1–3 a split with both materials
 let t=await link(ASK);t=(await req('POST',`/temporary-tasks/${t.id}/send`,op({baseVersion:t.version,text:ASK,selfId:ws.id}))).task;
 let n=calls.length;const body=op({baseVersion:t.version});t=(await req('POST',`/temporary-tasks/${t.id}/navigator/team`,body)).task;
 const mine=calls.slice(n);eq(mine.map(c=>c.name),['team_plan_v1','team_step_v1','team_step_v1','team_merge_v1'],'one plan, one call per piece (the empty piece is dropped), one merge');
 eq(mine[0].ctx.sources.map(x=>x.id).sort(),[cv.id,goal.id,rec.id].sort(),'the plan sees what this task may use: both materials and the confirmed goal');
 ok(mine.every(c=>!('excluded' in c.ctx)),'no call carries a list of left-out materials');
 ok(mine[1].raw.includes('MK-REC-5531')&&!mine[1].raw.includes('MK-CV-2207'),'piece 1 carries the application record, not the résumé');
 ok(mine[2].raw.includes('MK-CV-2207')&&!mine[2].raw.includes('MK-REC-5531')&&mine[2].raw.includes('壬科技 2027届校招'),'piece 2 carries the résumé and what piece 1 handed on, not the record itself');
 eq(mine[2].ctx.handoffs.map(x=>x.ref),['w1'],'piece 2 receives only the earlier piece it needs (the later w3 is ignored)');
 ok(!mine[3].raw.includes('MK-REC-5531')&&!mine[3].raw.includes('MK-CV-2207'),'the merge reads the pieces’ results, not the materials');
 let team=t.navigator.teams.at(-1),runRec=t.navigator.runs.find(r=>r.id===team.runId);
 eq([runRec.kind,runRec.status,runRec.usage.totalTokens,team.calls],['team','completed',60,4],'the run is recorded with its usage and number of calls');
 eq(team.steps.map(s=>[s.ref,s.role,s.status,s.sources.map(x=>x.id),s.needs]),[['w1','投递分组','done',[rec.id],[]],['w2','要求核对','done',[cv.id],['w1']]],'pieces, what each read, and the hand-off');
 eq(team.steps[0].findings.map(f=>f.quote.verified),[true,false],'a verbatim quote is verified, a made-up one is marked');
 eq(team.steps[1].findings.map(f=>[f.quote.sourceId,f.quote.verified]),[['w1',true],[cv.id,true]],'a quote of the hand-off and of the résumé are both checked');
 eq(team.merge.why.map(w=>w.from),[['w1']],'a reason pointing to a piece that does not exist is dropped');
 eq([team.lead.name,team.excluded,team.question],[ws.name,[],ASK],'lead, nothing left out, the owner’s question');
 { // a draft request the page sent is not the question; a later condition is added
  let q=await link(ASK);q=(await req('POST',`/temporary-tasks/${q.id}/send`,op({baseVersion:q.version,text:ASK,selfId:ws.id}))).task;q=(await req('POST',`/temporary-tasks/${q.id}/send`,op({baseVersion:q.version,text:'请交付一份文稿。补充要求：写成方案。',selfId:ws.id}))).task;q=(await req('POST',`/temporary-tasks/${q.id}/send`,op({baseVersion:q.version,text:'今天只剩 10 分钟',selfId:ws.id}))).task;
  q=(await req('POST',`/temporary-tasks/${q.id}/navigator/team`,op({baseVersion:q.version}))).task;eq(q.navigator.teams.at(-1).question,ASK+'\n后来补充：今天只剩 10 分钟','the split works on the owner’s question and later conditions');eq(minutesIn(q.navigator.teams.at(-1).question),10,'the latest stated time wins');}
 // 5 replay
 n=calls.length;const again=(await req('POST',`/temporary-tasks/${t.id}/navigator/team`,body)).task;eq([calls.length-n,again.navigator.teams.length],[0,1],'replaying the same request does not call again');
 // 6 model: what the page draws from these records
 const world={selves:[{id:ws.id,name:ws.name}],materials:[],memories:[]};
 const scopeAll={self:{id:ws.id,name:ws.name},goals:[{id:goal.id,used:true}],materials:[{id:cv.id,title:'简历（合成）',used:true},{id:rec.id,title:'投递记录（合成）',used:true}]};
 let m=officeModel({task:t,artifacts:[],current:null,self:{id:ws.id,name:ws.name},world,scope:scopeAll,busy:''});
 eq(m.desks.map(d=>[d.kind,d.state]),[['lead','done'],['role','done'],['role','done'],['owner','idle']],'desks: the self, two work roles that handed back, the owner');
 eq(m.edges.filter(e=>e.kind==='handoff').map(e=>[e.from,e.to,e.label]),[['role:w1','role:w2','4 个校招岗']],'the hand-off and what was handed');
 eq(m.edges.filter(e=>e.kind==='read').map(e=>[e.from,e.to]),[['shelf:'+rec.id,'role:w1'],['shelf:'+cv.id,'role:w2']],'which material each role read');
 eq(m.edges.filter(e=>e.kind==='merge').map(e=>e.from),['role:w1'],'only pieces the merged reasons cite flow into the result');
 eq(m.rail.filter(r=>r.group==='wait').length,0,'nothing waits for the owner');
 // the owner later leaves the résumé out: the result that read it is flagged
 const scopeNoCv={...scopeAll,materials:[{id:cv.id,title:'简历（合成）',used:false},{id:rec.id,title:'投递记录（合成）',used:true}]};
 m=officeModel({task:t,artifacts:[],current:null,self:{id:ws.id,name:ws.name},world,scope:scopeNoCv,busy:''});
 eq([m.readNowExcluded,m.rail.find(r=>r.group==='wait')?.key],[['简历（合成）'],'stale'],'a split that read a now-excluded material is flagged');

 // 4 the résumé left out of this task: not sent to any call, in any form
 t=(await req('POST',`/temporary-tasks/${t.id}/self-scope`,op({baseVersion:t.version,sourceId:cv.id,use:false}))).task;
 n=calls.length;t=(await req('POST',`/temporary-tasks/${t.id}/navigator/team`,op({baseVersion:t.version}))).task;
 const off=calls.slice(n);eq(off.length,4,'four calls again');
 ok(off.every(c=>!c.raw.includes('MK-CV-2207')&&!c.raw.includes('简历（合成）')&&!c.raw.includes(cv.id)),'no call carries the résumé’s text, title or id');
 team=t.navigator.teams.at(-1);
 eq([team.excluded,team.steps[1].sources,team.steps[1].needs,team.steps[1].open],[['简历（合成）'],[],['w1'],'这次没带入简历'],'the record lists what was left out; piece 2 works from the hand-off only');
 eq(t.navigator.teams.length,2,'both splits are kept');
 m=officeModel({task:t,artifacts:[],current:null,self:{id:ws.id,name:ws.name},world,scope:scopeAll,busy:''});
 eq([m.addedSince,m.rail.find(r=>r.group==='wait')?.key],[['简历（合成）'],'added'],'brought back in later: the result does not use it yet');

 // the owner changes the scope while piece 1 is working: nothing more is called, piece 1's request was the last
 let mc=await link(ASK);const mcId=mc.id;midChange=async()=>{const cur=(await (await h.http('GET',`/temporary-tasks/${mcId}`)).json()).task;const step=cur.navigator.teams.at(-1).steps[0];eq(step.status,'running','while piece 1 works, the stored record says so');await h.http('POST',`/temporary-tasks/${mcId}/self-scope`,op({baseVersion:cur.version,sourceId:rec.id,use:false}));};
 n=calls.length;mc=(await req('POST',`/temporary-tasks/${mcId}/navigator/team`,op({baseVersion:mc.version}))).task;
 const mr=mc.navigator.runs.at(-1);eq([calls.length-n,mr.status,mr.error?.code,!!mc.navigator.teams.at(-1).merge],[2,'failed','navigator_scope_changed',false],'scope changed mid-run: stopped after the running piece, no merge');

 // 5 nothing to read → refused before any call; another account; an empty plan
 let bare=(await req('POST','/temporary-tasks',op({text:'今天只有半小时，两个项目的交付时间撞在一起，我先做什么？'}))).task;
 n=calls.length;const r=await h.http('POST',`/temporary-tasks/${bare.id}/navigator/team`,op({baseVersion:bare.version})),v=await r.json();
 eq([r.status,v.error?.code,calls.length-n],[409,'team_no_sources',0],'no material: refused, no call');
 const other=await h.http('POST',`/temporary-tasks/${t.id}/navigator/team`,op({baseVersion:t.version}),{owner:'b30-someone-else'});ok(other.status!==200,'another account cannot start a split on this task');
 emptyPlan=true;let e=await link(ASK);n=calls.length;e=(await req('POST',`/temporary-tasks/${e.id}/navigator/team`,op({baseVersion:e.version}))).task;emptyPlan=false;
 team=e.navigator.teams.at(-1);eq([calls.length-n,team.steps.length,!!team.merge,team.reason,e.navigator.runs.at(-1).status],[1,0,false,'资料不足以分开做。','completed'],'an empty plan: one call, no pieces, the reason kept');

 // 6 model details: time, the matching original lines, running and other participants
 const fb=(text,at)=>({id:crypto.randomUUID(),status:'applied',text,createdAt:at});
 const tm={messages:[{role:'user',text:ASK,createdAt:'2026-11-09T01:00:00.000Z'}],navigator:{feedback:[fb('今天只剩 10 分钟','2026-11-09T02:00:00.000Z')]}};
 eq([timeBudget(tm),minutesIn('今天只有半小时'),minutesIn('还有2个小时'),minutesIn('没有时间')],[{minutes:10,said:'今天只剩 10 分钟'},30,120,null],'the time the owner last said');
 const withTime={...t,messages:[...t.messages],navigator:{...t.navigator,feedback:[...t.navigator.feedback,fb('今天只剩 10 分钟',new Date(Date.now()+1000).toISOString())]}};
 eq(timeBudget(tm,'2026-11-09T01:30:00.000Z'),{minutes:25,said:'今天只有 25 分钟'},'the time as it was at a given moment');
 m=officeModel({task:withTime,artifacts:[],current:null,self:{id:ws.id,name:ws.name},world,scope:scopeNoCv,busy:''});eq(m.timeMoved,{was:25,now:10,said:'今天只剩 10 分钟'},'the split was for 25 minutes; the owner now has 10');
 eq(supportFor('8/12 条投递是社招',[{text:'4 条校招里 3 条要求作品集',quote:{}},{text:'12 条记录里 8 条写着社招',quote:{}}]).map(f=>f.text),['12 条记录里 8 条写着社招'],'a merged sentence shows the line it rests on');
 const runId=crypto.randomUUID(),mid={id:'x',messages:[],materials:[],navigator:{feedback:[],runs:[{id:runId,kind:'team',status:'planning'}],teams:[{id:'tm',runId,question:ASK,lead:{selfId:null,name:'临时助手'},excluded:[],steps:[{ref:'w1',role:'分组',duty:'d',sources:[{id:'m1',title:'记录'}],needs:[],status:'done',findings:[]},{ref:'w2',role:'核对',duty:'d',sources:[],needs:['w1'],status:'running'}],calls:2}]}};
 m=officeModel({task:mid,artifacts:[],current:null,self:null,world:{selves:[]},scope:null,busy:''});
 eq([m.desks.find(d=>d.id==='role:w2').state,m.desks[0].kind,m.rail.filter(r=>r.group==='run').map(r=>r.text)],['running','assistant',['核对 正在读交来的结果']],'a piece being worked on is shown as running, from the run record');
 const merging={...mid,navigator:{...mid.navigator,teams:[{...mid.navigator.teams[0],steps:mid.navigator.teams[0].steps.map(s=>({...s,status:'done'}))}]}};
 m=officeModel({task:merging,artifacts:[],current:null,self:null,world:{selves:[]},scope:null,busy:''});
 eq([m.desks[0].state,m.desks[0].status,m.desks.filter(d=>d.kind==='role').map(d=>d.state)],['running','进行中：正在汇总',['done','done']],'while the pieces are merged, the lead is the one working');
 eq(officeModel({task:mid,artifacts:[],current:null,self:null,world:{selves:[]},scope:null,busy:''}).desks[0].state,'idle','while a piece works, the lead waits');
 const sup={id:'y',messages:[],navigator:null,materials:[{id:'m9',title:'投递记录',selected:true,copiedFrom:{selfId:ws.id,selfName:ws.name}}]};
 m=officeModel({task:sup,artifacts:[],current:null,self:null,world,scope:null,busy:'',candidate:{self:{id:ws.id,name:ws.name},words:['简历']}});
 eq(m.desks.map(d=>d.kind),['assistant','supplier','owner'],'a self whose material was copied in only supplies material (not also a candidate)');
 m=officeModel({task:{...sup,materials:[]},artifacts:[],current:null,self:null,world,scope:null,busy:'',candidate:{self:{id:ws.id,name:ws.name},words:['简历','面试']}});
 eq(m.desks.map(d=>[d.kind,d.state]),[['assistant','idle'],['candidate','off'],['owner','idle']],'a matching self that is not linked is a candidate, not a participant');
 // the newest split failed (budget): the last complete result stays on the floor, the failure is said once
 const okRun=crypto.randomUUID(),badRun=crypto.randomUUID(),two={id:'z',messages:[],materials:[],navigator:{feedback:[],runs:[{id:okRun,kind:'team',status:'completed'},{id:badRun,kind:'team',status:'failed',error:{code:'ai_budget_exceeded',message:'预算不足'}}],teams:[{id:'a',runId:okRun,at:'2026-11-09T01:00:00.000Z',question:ASK,lead:{selfId:null,name:'临时助手'},excluded:[],steps:[{ref:'w1',role:'分组',duty:'d',sources:[],needs:[],status:'done',findings:[]}],merge:{next:'做一件事',why:[{text:'因为',from:['w1']}],unconfirmed:[],ask:null},calls:3},{id:'b',runId:badRun,at:'2026-11-09T02:00:00.000Z',question:ASK,lead:{selfId:null,name:'临时助手'},excluded:[],steps:[{ref:'w1',role:'分组',duty:'d',sources:[],needs:[],status:'done',findings:[]}],calls:2}]}};
 m=officeModel({task:two,artifacts:[],current:null,self:null,world:{selves:[]},scope:null,busy:''});
 eq([m.team.id,m.teamState,m.failedNewer?.message,m.failedNewer?.done,m.rail.find(r=>r.group==='wait')?.key],['a','done','预算不足',1,'failedNewer'],'a failed newer split does not hide the last complete one');
 // how a revision is named (found with the real model: a cut inside the owner's quotation read as “…先做“”修订)
 eq(revisedBy('按分工核对的结论修订今天的安排。下一步：用25分钟先做“投递目标收缩+定向筛选”：只保留校招岗位'),'按分工汇总的下一步修订','a merged split result is named by what it is');
 eq(revisedBy('今天只剩 10 分钟'),'按“今天只剩 10 分钟”修订','the owner\'s own short words are kept as said');
 const cut=revisedBy('我想先做“岗位筛选”，然后再决定要不要补作品集，还有简历也要改',10);
 ok(cut.endsWith('…”修订')&&(cut.match(/“/g)??[]).length===1&&(cut.match(/”/g)??[]).length===1,'a long remark is cut with an ellipsis and never leaves a quotation open');
 // the drawing (2026-11-10 v3): our own SVG, no outside images or art; desk signs and cards only say what the records say
 const {readFileSync}=await import('node:fs');
 const scene=readFileSync(new URL('../../components/poju/poju-office-scene.tsx',import.meta.url),'utf8'),office=readFileSync(new URL('../../components/poju/poju-office.tsx',import.meta.url),'utf8');
 ok(!/https?:\/\/|<image\b|\bhref=|url\((?!#)/.test(scene),'the office scene loads no outside image, font or art');
 eq((scene.match(/<Tag /g)??[]).length,2,'desk signs are drawn in two places only (side desks, the shelf)');
 ok(/<Tag x=\{tx\} y=\{ty\} text=\{p\.label\}/.test(scene)&&/text=\{s\.title/.test(scene),'a desk sign shows a prop label or a material title, never fixed text');
 ok(/st\.sources\.slice\(0,2\)\.map/.test(office)&&/f\.quote\?\.verified/.test(office)&&/st\.handoff\?/.test(office),'a role\'s side desks come from what it read, the quotes found in the original, and its hand-off');
 ok(/self&&m\.team\.excluded\.length>0\?<button.{0,80}?>\{t\('在“关于我”里勾回资料'\)\}<\/button>:<button.{0,40}?onClick=\{p\.onChat\}>\{t\('去讨论里补充'\)\}<\/button>/.test(office),'“勾回资料” is offered only when this split left material out; otherwise the owner answers in the discussion');
 ok(/readLabel=\(s:any\)=>s\.kind==='self_material'\|\|s\.kind==='task_material'\?'读'\+short\(s\.title\):'读目标'/.test(office),'a goal a role read is signed “读目标”, not a cut-off title');
 ok(/free=\['tr','tl','r','l','b'\]\.filter\(k=>!used\.has\(k\)\)/.test(scene),'selves that only supply material or might be relevant stand in free places, not on a participant');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls.length,realProviderCalls:0}));
}finally{await h.close?.();}
