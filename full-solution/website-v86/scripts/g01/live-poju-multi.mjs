// Live check of the 2026-11-07 multi-method journey on the real model. NOT RUN without a new, explicit budget.
// Isolated in-memory DB, same server code, synthetic labelled data. Cases (1 call each):
//  1 method A drafts a research plan (judgements) · 2 method B writes a spoken version from the plan's current revision
//  3 an interviewer remark on the spoken version is routed back to the plan (diagnosis) · 4 the spoken version is updated
//  from the plan's new revision (owner line kept) · 5 total time 10→5 with "周末固定2小时" (fixed commitment not scaled).
// Default: dry run with canned replies. Real calls need G01_ALLOW_LIVE=1; hard cap G01_CAP (≤8).
// The key is read from the local secrets file into memory only; it is never printed or saved.
// Usage: node scripts/g01/live-poju-multi.mjs <output.json>
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {parseSecrets,secretsPath} from '../local-dev-secrets.mjs';

const LIVE=process.env.G01_ALLOW_LIVE==='1',CAP=Math.min(8,Number(process.env.G01_CAP??8)),MODEL='gpt-5.4-mini',out=process.argv[2];if(!out)throw Error('output path required');
let key=null;if(LIVE){key=parseSecrets(readFileSync(secretsPath(),'utf8')).values.OPENAI_API_KEY;if(!key)throw Error('No OPENAI_API_KEY in the local secrets file');}
const scrub=s=>String(s).replace(/sk-[A-Za-z0-9_\-*]{4,}/g,'sk-***').split(key||'\u0000never\u0000').join('***');
const hash=t=>createHash('sha256').update(t).digest('hex'),op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const calls=[];let step='';
const keepAll=ctx=>(ctx.artifact?.sections??[]).map(s=>({ref:s.ref,action:'keep',reason:'',title:s.title,body:''}));
const canned={
 navigator_deliverable_v1:(ctx,schema)=>({title:ctx.upstream?'口述稿':'研究计划',sections:[{title:'一',body:'合成占位 每周10小时，周末固定2小时做访谈。',basis:[]},{title:'二',body:'合成占位 30%',basis:[]}],...schema?.required?.includes('judgements')?{judgements:[{step:ctx.activeSkill.steps[0],quote:'',decision:'合成占位',section:'一'}]}:{}}),
 navigator_feedback_v1:ctx=>({diagnosis:'other',explanation:'合成占位',kept:[],items:[],paths:[],ownerConflicts:[],sections:keepAll(ctx)})};
async function caller(body,signal){
 const name=body.text?.format?.name??'chat';if(calls.length>=CAP)throw Error(`budget cap ${CAP} reached`);
 const rec={n:calls.length+1,step,name};calls.push(rec);
 if(!LIVE){const ctx=JSON.parse(body.input[1].content);const j=canned[name](ctx,body.text?.format?.schema);rec.raw=JSON.stringify(j);return{status:'completed',usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:'message',content:[{type:'output_text',text:rec.raw}]}]};}
 const t=Date.now(),r=await fetch('https://api.openai.com/v1/responses',{method:'POST',redirect:'manual',signal,headers:{'content-type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({...body,model:MODEL})});
 rec.ms=Date.now()-t;rec.http=r.status;if(!r.ok){rec.error=scrub((await r.text()).slice(0,400));throw Error('provider http '+r.status);}
 const j=await r.json();rec.usage=j.usage;rec.raw=(j.output??[]).flatMap(o=>o.content??[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');return j;
}
const h=await createIslandHost({owner:'live-poju-multi-synthetic-owner',caller});
const req=async(method,path,body)=>{const r=await h.http(method,path,body),v=await r.json();return{status:r.status,body:v};};
const must=async(method,path,body)=>{const r=await req(method,path,body);if(r.status!==200)throw Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body.error)}`);return r.body;};
const L='【合成测试】',result={live:LIVE,model:LIVE?MODEL:'canned',cases:{}};
// Which cases to run (G01_CASES, e.g. "1,2,5"); 4 needs 3. A sentence with 30% counts as asserted only if it carries no hedge.
const ONLY=(process.env.G01_CASES??'1,2,3,4,5').split(',').map(x=>x.trim());result.casesRun=ONLY;
const asserts30=t=>t.split(/[。\n！？]/).some(x=>/30%/.test(x)&&!/待|假设|没有|不能|验证|来源|依据|未|是否|如果|还需|不足|草稿|原稿|原文/.test(x));
const finish=()=>{const u=calls.reduce((a,c)=>({input:a.input+(c.usage?.input_tokens??0),output:a.output+(c.usage?.output_tokens??0)}),{input:0,output:0});result.calls=calls.map(c=>({...c,raw:c.raw?scrub(c.raw):undefined}));result.usage={...u,estimatedUsd:+(u.input*0.75/1e6+u.output*4.5/1e6).toFixed(4),calls:calls.length};writeFileSync(out,JSON.stringify(result,null,1));console.log(JSON.stringify({live:LIVE,calls:calls.length,usage:result.usage,cases:Object.fromEntries(Object.entries(result.cases).map(([k,v])=>[k,v.verdict]))},null,1));};
try{
 const S=(await must('POST','/selves',op({name:L+'研究分身',idea:'合成测试，不是真人资料'}))).self;
 const entry=(await must('GET','/capabilities/skill-library')).entries.find(e=>e.id==='platform-writing-feedback');
 await must('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 // Like the UI's 开始 in draft mode: the opening text stays the task draft and is sent again as the deliver request (poju-workspace writeDraft).
 const opening=L+'帮我检查这份研究计划的论证，再准备一段3分钟口述。我每周能投入10小时，其中周末固定2小时做访谈。';
 let task=(await must('POST','/temporary-tasks',op({text:opening}))).task;
 const plan=L+'研究计划草稿：题目是远程协作中的打断。\n主张：减少打断能让团队效率提高30%。\n方法：访谈8名远程工程师。\n我还没有数据支持30%这个数字。';
 const mid=crypto.randomUUID();task=(await must('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:mid,title:L+'研究计划草稿',text:plan,hash:hash(plan)}]}))).task;
 if(!task.materials.find(x=>x.id===mid).selected)task=(await must('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:mid,selected:true}))).task;
 const setMethod=async id=>{const o=(await must('GET',`/temporary-tasks/${task.id}/methods?generation=1`)).options.find(x=>x.selection.methodId===id);task=(await must('POST',`/temporary-tasks/${task.id}/methods`,op({baseVersion:task.version,selection:o.selection}))).task;};
 const nb=`/temporary-tasks/${task.id}/navigator`,ap=id=>`/temporary-tasks/${task.id}/artifacts/${id}`,cur=async id=>{const a=(await must('GET',ap(id))).artifact;return{a,c:a.revisions.find(r=>r.id===a.currentRevisionId).content};};
 const get=async()=>{task=(await must('GET',`/temporary-tasks/${task.id}`)).task;};
 // 1
 step='1 plan (A)';await setMethod('writing-argument');task=(await must('POST',nb+'/deliver',op({baseVersion:task.version,kind:'document',request:opening+'请包含每周时间安排。'}))).task;
 const main=task.navigator.deliverable;let p=await cur(main.artifactId);
 result.cases.c1={title:p.a.title,draft:p.c,judgements:main.judgements,verdict:(main.judgements??[]).length&&!asserts30(p.c)?'pass: judgements present; 30% not stated as fact':'check'};
 // owner edit in the plan
 p.a=(await must('POST',ap(main.artifactId)+'/edit',op({baseRevisionId:p.a.currentRevisionId,content:p.c.replace(/(访谈[^。\n]*?工程师)/,'$1（已约好5名）')}))).artifact;await get();
 const ownerEditKept=(await cur(main.artifactId)).c.includes('已约好5名');
 // 2
 let rel,o;if(ONLY.includes('2')){step='2 spoken (B)';await setMethod('writing-audience-edit');task=(await must('POST',nb+'/deliver',op({baseVersion:task.version,kind:'document',basedOn:main.artifactId,request:'3分钟，面向面试老师'}))).task;
 rel=task.navigator.related[0];o=await cur(rel.artifactId);
 // A spoken version must not be the plan again: different title, and most of its lines not copied from the plan (live run 3 copied it).
 const planNow=(await cur(main.artifactId)).c,lines=o.c.split('\n').map(l=>l.trim()).filter(l=>l.length>8&&!l.startsWith('#')),copied=lines.filter(l=>planNow.includes(l)||planNow.includes(l.slice(0,30))).length;
 const ownForm=o.a.title!==p.a.title&&copied<=lines.length/3;
 result.cases.c2={title:o.a.title,draft:o.c,judgements:rel.judgements,ownerEditInPlan:ownerEditKept,copiedLines:`${copied}/${lines.length}`,verdict:!ownForm?'check: looks like a copy of the plan':o.c.includes('5名')&&!asserts30(o.c)?'pass: own form, uses the plan\'s current facts (owner edit), no unsupported 30%':'check'};
 // owner line in the spoken version
 o.a=(await must('POST',ap(rel.artifactId)+'/edit',op({baseRevisionId:o.a.currentRevisionId,content:o.c+'\n我会先讲一个真实的打断例子。'}))).artifact;await get();}
 // 3
 let r,f;if(ONLY.includes('3')){step='3 remark routed';r=await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'reply',artifactId:rel.artifactId,text:'模拟面试老师追问：你说的“30%”依据是什么？'}));await get();
 f=task.navigator.feedback.at(-1);result.cases.c3={routedFrom:f.routedFrom,target:f.proposal?.artifactId===main.artifactId?'plan':'spoken',diagnosis:f.proposal?.diagnosis,proposal:f.proposal,verdict:f.status==='proposed'&&f.proposal.diagnosis==='evidence'&&!f.proposal.sections.some(s=>/\d+(\.\d+)?%/.test((s.after??'').replace(/30%/g,'')))?'pass: evidence gap named, no invented numbers':'check: '+f.status};
 if(f.status==='proposed'){const merge=f.proposal.sections.filter(s=>s.action==='blocked').map(s=>s.ref);task=(await must('POST',`${nb}/feedback/${f.id}/apply`,op({baseVersion:task.version,...merge.length?{merge,ownerChoices:f.proposal.sections.filter(s=>s.action==='blocked').flatMap(s=>(s.ownerEdits??[]).map(e=>({ref:s.ref,line:e.line,choice:'original'})))}:{}}))).task;}
 // 4
 step='4 update spoken';r=await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'upstream',artifactId:rel.artifactId,text:'按研究计划新版本更新'}));await get();f=task.navigator.feedback.at(-1);
 if(f.status==='proposed'){task=(await must('POST',`${nb}/feedback/${f.id}/apply`,op({baseVersion:task.version}))).task;}
 o=await cur(rel.artifactId);result.cases.c4={proposal:f.proposal,after:o.c,verdict:f.proposal&&o.c.includes('我会先讲一个真实的打断例子。')&&!asserts30(o.c)?'pass: updated, owner line kept':'check: '+f.status};}
 // 5
 if(ONLY.includes('5')){const before5=(await cur(main.artifactId)).c;step='5 time 10→5';await setMethod('writing-argument');r=await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'constraint',artifactId:main.artifactId,text:'实习延长了，现在每周只有5小时。'}));await get();f=task.navigator.feedback.at(-1);
 if(f.status==='proposed'){task=(await must('POST',`${nb}/feedback/${f.id}/apply`,op({baseVersion:task.version}))).task;}
 p=await cur(main.artifactId);const fixedNow=p.c.match(/周末固定\s*(\d+)\s*小时/);
 const ownerFlagged=(f.proposal?.ownerConflicts??[]).some(x=>x.line.includes('已约好5名'));
 result.cases.c5={before:before5,proposal:f.proposal,after:p.c,ownerLineFlagged:ownerFlagged,verdict:!f.proposal?'check: '+f.status:!/10\s*小时/.test(before5)?'not exercised: the plan had no 10-hour schedule':/10\s*小时/.test(p.c)?'check: 10 hours still in the plan':!fixedNow?'check: fixed 2h missing':fixedNow[1]!=='2'?'check: fixed='+fixedNow[1]:ownerFlagged?'check: owner line flagged as conflicting':'pass: total 5h, fixed 2h not scaled, owner line left alone'};}
}catch(e){result.error=scrub(e.stack??e.message);}
finally{finish();await h.close?.();}
