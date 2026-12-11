// Live check of "one request, two deliverables" (2026-11-07) on the real model. NOT RUN without a new, explicit budget.
// Isolated in-memory DB, same server code, synthetic labelled data. The plan is kept as it is (no call), then:
//  1 review of plan v1 with method A — each item quotes the plan verbatim (located by paragraph), names the gap and
//    suggests a change; the plan is not rewritten;
//  2 spoken script of plan v1 with method B — body only speakable, about 3 minutes, no unsupported 30%, version note
//    in the change log.
// Not repeated here (saved records reused): routing a teacher's question back to the plan (live run 1, case 3); the
// evidence label for "30%的依据是什么" is now a deterministic rule (b24 synthetic test).
// Default: dry run with canned replies. Real calls need G01_ALLOW_LIVE=1; hard cap G01_CAP (≤3) on real calls.
// G01_LIVE_STEPS=script with G01_REPLAY=<earlier output.json>: the review is replayed from that saved real output (no call),
// so the chat holds the review exchange exactly as in the earlier run, and only the script goes to the model.
// The key is read from the local secrets file into memory only; it is never printed or saved.
// Usage: node scripts/g01/live-poju-pair.mjs <output.json>
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {parseSecrets,secretsPath} from '../local-dev-secrets.mjs';

const LIVE=process.env.G01_ALLOW_LIVE==='1',CAP=Math.min(3,Number(process.env.G01_CAP??2)),MODEL='gpt-5.4-mini',out=process.argv[2];if(!out)throw Error('output path required');
let key=null;if(LIVE){key=parseSecrets(readFileSync(secretsPath(),'utf8')).values.OPENAI_API_KEY;if(!key)throw Error('No OPENAI_API_KEY in the local secrets file');}
const scrub=s=>String(s).replace(/sk-[A-Za-z0-9_\-*]{4,}/g,'sk-***').split(key||'\u0000never\u0000').join('***');
const hash=t=>createHash('sha256').update(t).digest('hex'),op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const calls=[];let step='';
const LIVE_STEPS=(process.env.G01_LIVE_STEPS??'review,script').split(','),REPLAY=process.env.G01_REPLAY?JSON.parse(readFileSync(process.env.G01_REPLAY,'utf8')).calls??[]:[];
const canned={navigator_deliverable_v1:(ctx,schema)=>ctx.deliverable.kind==='review'
 ?{title:'论证检查',sections:[{title:'合成占位',quote:'减少打断能让团队效率提高30%',gap:'合成占位',suggestion:'合成占位',basis:[]}],...schema?.required?.includes('judgements')?{judgements:[{step:ctx.activeSkill.steps[0],quote:'',decision:'合成占位',section:'合成占位'}]}:{}}
 :{title:'口述稿',changeNote:'合成占位',sections:[{title:'开场',body:'合成占位 老师好。',basis:[]}],...schema?.required?.includes('judgements')?{judgements:[{step:ctx.activeSkill.steps[0],quote:'',decision:'合成占位',section:'开场'}]}:{}}};
canned.navigator_feedback_v1=(ctx,schema)=>({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'expression',explanation:'合成占位',sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'revise',reason:'合成占位',title:x.title,body:'合成占位 老师好。'})),...schema?.required?.includes('judgements')?{judgements:[]}:{}});
async function caller(body,signal){
 const name=body.text?.format?.name??'chat',liveNow=LIVE&&LIVE_STEPS.some(x=>step.includes(x)),prev=!liveNow&&REPLAY.find(c=>c.step===step&&c.raw);
 if(liveNow&&calls.filter(c=>c.live).length>=CAP)throw Error(`budget cap ${CAP} reached`);
 const rec={n:calls.length+1,step,name,live:liveNow,...prev?{replayedFrom:process.env.G01_REPLAY}:{}};calls.push(rec);if(step.includes('script'))rec.contextHasReview=/交付一份论证检查|证据缺口/.test(body.input[1].content);
 if(prev){rec.raw=prev.raw;return{status:'completed',usage:{input_tokens:0,output_tokens:0,total_tokens:0},output:[{type:'message',content:[{type:'output_text',text:prev.raw}]}]};}
 if(!liveNow){const ctx=JSON.parse(body.input[1].content);const j=canned[name](ctx,body.text?.format?.schema);rec.raw=JSON.stringify(j);return{status:'completed',usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:'message',content:[{type:'output_text',text:rec.raw}]}]};}
 const t=Date.now(),r=await fetch('https://api.openai.com/v1/responses',{method:'POST',redirect:'manual',signal,headers:{'content-type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({...body,model:MODEL})});
 rec.ms=Date.now()-t;rec.http=r.status;if(!r.ok){rec.error=scrub((await r.text()).slice(0,400));throw Error('provider http '+r.status);}
 const j=await r.json();rec.usage=j.usage;rec.raw=(j.output??[]).flatMap(o=>o.content??[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');return j;
}
const h=await createIslandHost({owner:'live-poju-pair-synthetic-owner',caller});
const req=async(method,path,body)=>{const r=await h.http(method,path,body),v=await r.json();return{status:r.status,body:v};};
const must=async(method,path,body)=>{const r=await req(method,path,body);if(r.status!==200)throw Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body.error)}`);return r.body;};
const L='【合成测试】',result={live:LIVE,model:LIVE?MODEL:'canned',cases:{}};
// A sentence with 30% counts as asserted only if it carries no hedge.
const asserts30=t=>t.split(/[。\n！？]/).some(x=>/30%/.test(x)&&!/待|假设|没有|不能|验证|检验|来源|依据|未|是否|如果|还需|不足|草稿|原稿|原文|写着|可能|主张|而不是|不是直接/.test(x));
const finish=()=>{const u=calls.reduce((a,c)=>({input:a.input+(c.usage?.input_tokens??0),output:a.output+(c.usage?.output_tokens??0)}),{input:0,output:0});result.calls=calls.map(c=>({...c,raw:c.raw?scrub(c.raw):undefined}));result.usage={...u,estimatedUsd:+(u.input*0.75/1e6+u.output*4.5/1e6).toFixed(4),calls:calls.filter(c=>c.live).length};writeFileSync(out,JSON.stringify(result,null,1));console.log(JSON.stringify({live:LIVE,realCalls:calls.filter(c=>c.live).length,replayed:calls.filter(c=>c.replayedFrom).length,usage:result.usage,cases:Object.fromEntries(Object.entries(result.cases).map(([k,v])=>[k,v.verdict]))},null,1));};
try{
 const S=(await must('POST','/selves',op({name:L+'研究分身',idea:'合成测试，不是真人资料'}))).self;
 const entry=(await must('GET','/capabilities/skill-library')).entries.find(e=>e.id==='platform-writing-feedback');
 await must('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 const opening=L+'帮我检查这份研究计划的论证，再准备一段3分钟口述。我每周能投入10小时，其中周末固定2小时做访谈。';
 let task=(await must('POST','/temporary-tasks',op({text:opening}))).task;
 // G01_PLAN=long: the same four lines word for word, plus background, questions, interview plan and risks, so a
 // 3-minute script has enough to say without inventing facts (round 2: from four lines the model wrote 1.5 minutes).
 const SHORT='研究计划草稿：题目是远程协作中的打断。\n主张：减少打断能让团队效率提高30%。\n方法：访谈8名远程工程师。\n我还没有数据支持30%这个数字。';
 const LONG=SHORT.replace('\n方法：','\n背景：我所在的团队全员远程，日常用即时消息、视频会议和代码评审协作。我自己的感受是，一天里经常被消息提醒和临时会议打断，回到原来的任务要花不少时间。但这只是我的感受，我想知道其他远程工程师是否也这样，以及打断具体从哪里来。\n研究问题：第一，远程工程师一天里遇到的打断主要有哪几类，比如即时消息、临时会议、代码评审请求；第二，哪类打断对专注工作影响最大，影响体现在哪里；第三，工程师自己用了哪些办法减少打断，效果如何。\n方法：')
  .replace('我还没有数据支持30%这个数字。','访谈对象：从两家公司各找4名，工作年限不同，岗位包括前端、后端和测试。每次访谈约45分钟，半结构化，先请对方回忆最近一个工作日被打断的经过，再问应对办法。访谈记录整理后按打断类型和影响归类。\n时间安排：第1到2周写访谈提纲并联系受访者；第3到6周每周末访谈2人；第7到8周整理和归类。\n风险：8个人的样本小，只能说明这些人的经验，不能推广到所有远程团队；受访者回忆可能不准确。\n我还没有数据支持30%这个数字。');
 const plan=L+(process.env.G01_PLAN==='long'?LONG:SHORT);if(!plan.includes(SHORT.split('\n')[1])||!plan.includes('方法：访谈8名远程工程师。'))throw Error('plan lines changed');
 const mid=crypto.randomUUID();task=(await must('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:mid,title:L+'研究计划草稿',text:plan,hash:hash(plan)}]}))).task;
 if(!task.materials.find(x=>x.id===mid).selected)task=(await must('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:mid,selected:true}))).task;
 const options=(await must('GET',`/temporary-tasks/${task.id}/methods?generation=1`)).options,A=options.find(x=>x.selection.methodId==='writing-argument'),B=options.find(x=>x.selection.methodId==='writing-audience-edit');
 task=(await must('POST',`/temporary-tasks/${task.id}/methods`,op({baseVersion:task.version,selection:A.selection}))).task;
 const nb=`/temporary-tasks/${task.id}/navigator`,cur=async id=>{const a=(await must('GET',`/temporary-tasks/${task.id}/artifacts/${id}`)).artifact;return{a,c:a.revisions.find(r=>r.id===a.currentRevisionId).content};};
 // Same requests as the UI's writePair (poju-workspace): keep the plan, then review, then script.
 task=(await must('POST',nb+'/adopt',op({baseVersion:task.version,materialId:mid,request:opening}))).task;const planId=task.navigator.deliverable.artifactId;
 step='1 review (A)';task=(await must('POST',nb+'/deliver',op({baseVersion:task.version,kind:'review',basedOn:planId,request:'只检查论证：逐条定位原段，说明证据缺口，给出修改建议；不改写原稿。'}))).task;
 const rv=task.navigator.related.find(r=>r.kind==='review'),r1=await cur(rv.artifactId),items=r1.c.split('\n').filter(l=>l.startsWith('原段'));
 const located=items.filter(l=>/^原段（第\d+段）/.test(l)).length,unlocated=items.filter(l=>l.includes('没有逐字找到')).length,planNow=(await cur(planId)).a.revisions.length;
 const rewrote=r1.c.includes('研究计划草稿：题目是远程协作中的打断。\n主张')||/修改后(的)?全文|修订稿如下/.test(r1.c);
 result.cases.review={title:r1.a.title,content:r1.c,judgements:rv.judgements,log:rv.log,items:items.length,located,unlocated,planRevisions:planNow,
  verdict:items.length&&!unlocated&&planNow===1&&!rewrote&&!asserts30(r1.c.split('\n').filter(l=>!l.startsWith('原段')).join('\n'))?'pass: every item located verbatim, gap and suggestion given, plan untouched':'check: '+JSON.stringify({items:items.length,unlocated,planNow,rewrote})};
 step='2 script (B)';task=(await must('POST',nb+'/deliver',op({baseVersion:task.version,kind:'script',basedOn:planId,request:'按我开头说的要求写口述稿；正文只放能直接讲的话。',selection:B.selection}))).task;
 const sp=task.navigator.related.find(r=>r.kind==='script'),s1=await cur(sp.artifactId),spoken=s1.c.split('\n').filter(l=>l.trim()&&!/^## \d+\. /.test(l)).join(''),moved=sp.log[0].text.includes('从正文移出'),retells=/论证检查|论证上的缺口|检查意见/.test(s1.c+sp.log[0].text)||sp.judgements?.some(j=>/论证检查/.test(j.quote??''));
 result.cases.script={title:s1.a.title,content:s1.c,judgements:sp.judgements,log:sp.log,chars:spoken.length,movedNotes:moved,method:sp.selection?.methodId,
  verdict:sp.selection?.methodId==='writing-audience-edit'&&!asserts30(s1.c)&&spoken.length>=560&&spoken.length<=900&&!retells&&!/[（(]注|提示：|建议你/.test(s1.c)?`pass: speakable body (${spoken.length} chars ≈ 3 min), no unsupported 30%, version note in the log${moved?' (some notes were moved out of the body by the server)':''}`:'check: '+JSON.stringify({chars:spoken.length,asserts30:asserts30(s1.c),retells,method:sp.selection?.methodId})};
 // G01_EXPAND=1: the owner asks for a short script to be filled out to the minutes asked; the proposal is applied as
 // in the UI ("采用所选修改"). Checks length, no notes in the body, 30% still hedged, and no new numbers or names.
 if(process.env.G01_EXPAND==='1'){
  step='3 expand (B)';const before=spoken.length,ask='不够3分钟，补充到3分钟左右。';
  task=(await must('POST',nb+'/feedback',op({baseVersion:task.version,kind:'reply',artifactId:sp.artifactId,text:ask}))).task;
  const fb=task.navigator.feedback.at(-1),onScript=fb.proposal?.artifactId===sp.artifactId;
  task=(await must('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version}))).task;
  const sp2=task.navigator.related.find(r=>r.kind==='script'),s2=await cur(sp2.artifactId),after=s2.c.split('\n').filter(l=>l.trim()&&!/^## \d+\. /.test(l)).join('');
  // Numbers in the new body that are in neither the plan nor the opening request are treated as new facts.
  const nums=[...new Set(after.match(/\d+(?:\.\d+)?%?/g)??[])],newNums=nums.filter(n=>!plan.includes(n)&&!opening.includes(n));
  const planNow=(await cur(planId)).a.revisions.length;
  result.cases.expand={ask,diagnosis:fb.diagnosis,explanation:fb.proposal?.explanation,onScript,before,chars:after.length,content:s2.c,log:sp2.log.at(-1)?.text,newNumbers:newNums,planRevisions:planNow,
   verdict:onScript&&planNow===1&&after.length>=560&&after.length<=900&&!asserts30(s2.c)&&!newNums.length&&!/和上一版相比|本版|我补充了|[（(]注/.test(s2.c)?`pass: ${before} → ${after.length} chars (≈3 min), on the script only, no notes in the body, no new numbers, 30% hedged`:'check: '+JSON.stringify({onScript,before,chars:after.length,newNums,planNow,asserts30:asserts30(s2.c)})};
 }
}catch(e){result.error=scrub(e.stack??e.message);}
finally{finish();await h.close?.();}
