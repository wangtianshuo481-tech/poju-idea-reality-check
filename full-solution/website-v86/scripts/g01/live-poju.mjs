// Live check of the 破局AI redesign on the real model (approved 2026-11-07: ≤10 calls, ~$0.20).
// Isolated in-memory DB, same server code as the app, synthetic labelled data only; nothing touches the owner's dev data.
// Cases: 1 draft with a licensed platform method (judgements), 2 local rewrite, 3 new limit revises the same draft
// (owner sentence), 4 explore without a document, 5 a guide used in an existing task.
// Default is a dry run with canned replies. Real calls need G01_ALLOW_LIVE=1; hard cap G01_CAP (≤10).
// The key is read from the local secrets file into memory only; it is never printed or saved.
// Usage: node scripts/g01/live-poju.mjs <output.json>
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {parseSecrets,secretsPath} from '../local-dev-secrets.mjs';

const LIVE=process.env.G01_ALLOW_LIVE==='1',CAP=Math.min(10,Number(process.env.G01_CAP??10)),MODEL='gpt-5.4-mini',out=process.argv[2];if(!out)throw Error('output path required');
const ONLY=(process.env.G01_CASES??'1,2,3,4,5').split(',').map(Number);
let key=null;if(LIVE){key=parseSecrets(readFileSync(secretsPath(),'utf8')).values.OPENAI_API_KEY;if(!key)throw Error('No OPENAI_API_KEY in the local secrets file');}
const scrub=s=>String(s).replace(/sk-[A-Za-z0-9_\-*]{4,}/g,'sk-***').split(key||'\u0000never\u0000').join('***');
const hash=t=>createHash('sha256').update(t).digest('hex'),op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const calls=[];let step='';
const text=t=>({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[]}],nextActions:[]});
const canned={
 navigator_deliverable_v1:(ctx,schema)=>({sections:[{title:'要求对照',body:'合成占位：作品集尚未满足。',basis:[]},{title:'每周安排',body:'合成占位：每周10小时，前4周做一个完整案例。',basis:[]}],...schema?.required?.includes('judgements')?{judgements:[{step:ctx.activeSkill.steps[2],quote:'我目前还没有作品集',decision:'合成占位',section:'要求对照'}]}:{}}),
 navigator_feedback_v1:ctx=>({explanation:'合成占位',kept:[],items:[],paths:[],ownerConflicts:[],sections:(ctx.artifact?.sections??[]).map(s=>({ref:s.ref,action:'keep',reason:'',body:''}))}),
 chat:()=>text('合成占位回复。')};
async function caller(body,signal){
 const name=body.text?.format?.name??'chat';
 if(calls.length>=CAP)throw Error(`budget cap ${CAP} reached`);
 const rec={n:calls.length+1,step,name};calls.push(rec);
 if(!LIVE){const ctx=JSON.parse(body.input[1].content);const f=canned[name]??canned.chat;const j=f(ctx,body.text?.format?.schema);rec.raw=JSON.stringify(j);return{status:'completed',usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:'message',content:[{type:'output_text',text:rec.raw}]}]};}
 const t=Date.now(),r=await fetch('https://api.openai.com/v1/responses',{method:'POST',redirect:'manual',signal,headers:{'content-type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({...body,model:MODEL})});
 rec.ms=Date.now()-t;rec.http=r.status;if(!r.ok){rec.error=scrub((await r.text()).slice(0,400));throw Error('provider http '+r.status);}
 const j=await r.json();rec.usage=j.usage;rec.raw=(j.output??[]).flatMap(o=>o.content??[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');return j;
}
const h=await createIslandHost({owner:'live-poju-synthetic-owner',caller});
const req=async(method,path,body)=>{const r=await h.http(method,path,body),v=await r.json();return{status:r.status,body:v};};
const must=async(method,path,body)=>{const r=await req(method,path,body);if(r.status!==200)throw Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body.error)}`);return r.body;};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const L='【合成测试】';
const result={live:LIVE,model:LIVE?MODEL:'canned',cases:{}};
const finish=()=>{const u=calls.reduce((a,c)=>({input:a.input+(c.usage?.input_tokens??0),output:a.output+(c.usage?.output_tokens??0)}),{input:0,output:0});
 // gpt-5.4-mini list price assumption used in earlier reports: $0.75 / 1M input, $4.5 / 1M output.
 result.calls=calls.map(c=>({...c,raw:c.raw?scrub(c.raw):undefined}));result.usage={...u,estimatedUsd:+(u.input*0.75/1e6+u.output*4.5/1e6).toFixed(4),calls:calls.length};writeFileSync(out,JSON.stringify(result,null,1));console.log(JSON.stringify({live:LIVE,calls:calls.length,usage:result.usage,cases:Object.fromEntries(Object.entries(result.cases).map(([k,v])=>[k,v.verdict??v.error??'done']))},null,1));};
const runTask=async(t)=>{for(let i=0;i<40&&t.run?.status==='planning';i++){await wait(2000);t=(await must('GET',`/temporary-tasks/${t.id}`)).task;}return t;};
try{
 const S=(await must('POST','/selves',op({name:L+'求学分身',idea:'合成测试，不是真人资料'}))).self;
 const catalog=await must('GET','/capabilities/skill-library'),entry=catalog.entries.find(e=>e.id==='platform-study-application');
 await must('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 const setMethod=async(task,methodId)=>{const o=(await must('GET',`/temporary-tasks/${task.id}/methods?generation=1`)).options.find(x=>x.selection.methodId===methodId);return (await must('POST',`/temporary-tasks/${task.id}/methods`,op({baseVersion:task.version,selection:o.selection}))).task;};

 // ---- Case 1: draft with the licensed method; judgements must name a real step and quote the owner verbatim.
 const ask=L+'帮我写一份申请人机交互硕士的准备计划，我每周大约有10小时。';
 let task=(await must('POST','/temporary-tasks',op({text:ask}))).task;
 const m1=L+'项目要求：人机交互硕士，提交作品集和两封推荐信，截止12月15日。\n'+L+'我的情况：信息专业大四，做过一个可用性测试小项目，我目前还没有作品集，也还没有联系推荐人。';
 const mid=crypto.randomUUID();task=(await must('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:mid,title:L+'项目要求与我的情况',text:m1,hash:hash(m1)}]}))).task;
 if(!task.materials.find(x=>x.id===mid).selected)task=(await must('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:mid,selected:true}))).task;
 task=await setMethod(task,'study-program-fit');
 let art=null;
 if(ONLY.includes(1)||ONLY.includes(2)||ONLY.includes(3)){step='1 draft';
  for(let attempt=0;attempt<2&&!art;attempt++){const r=await req('POST',`/temporary-tasks/${task.id}/navigator/deliver`,op({baseVersion:task.version,kind:'document',request:ask}));task=(await must('GET',`/temporary-tasks/${task.id}`)).task;if(r.status===200&&task.navigator?.deliverable)art=(await must('GET',`/temporary-tasks/${task.id}/artifacts/${task.navigator.deliverable.artifactId}`)).artifact;else result.cases.c1err=(result.cases.c1err??[]).concat(JSON.stringify(r.body.error??task.navigator?.runs?.at(-1)?.error));}
  if(art){const j=task.navigator.deliverable.judgements??[],steps=JSON.parse(JSON.stringify(entry)).methods?undefined:undefined;
   result.cases.c1={draft:art.revisions[0].content,judgements:j,quoted:j.filter(x=>x.quote).length,
    verdict:j.length&&j.every(x=>x.step)?(j.some(x=>x.quote)?'pass: judgements tied to method steps, at least one verbatim owner quote':'partial: judgements tied to method steps, no verbatim quote survived'):'fail: no judgements'};}
  else result.cases.c1={verdict:'fail: no draft',errors:result.cases.c1err};
 }
 // ---- Case 2: local rewrite of one passage.
 if(art&&ONLY.includes(2)){step='2 rewrite';const ap=`/temporary-tasks/${task.id}/artifacts/${art.id}`;const content=art.revisions.at(-1).content;
  const lines=content.split('\n').filter(l=>l.trim()&&!l.startsWith('## ')&&l.length>=12),pick=lines[1]??lines[0],start=content.indexOf(pick),end=start+pick.length;
  let r=await must('POST',ap+'/suggest',op({baseRevisionId:art.currentRevisionId,start,end,selectionHash:hash(pick),instruction:'说得更具体一些，保留原来的事实和数字，不要新增没有依据的信息。'}));
  let a=r.artifact,s=a.suggestions.at(-1);for(let i=0;i<40&&s.status==='planning';i++){await wait(2000);a=(await must('GET',ap)).artifact;s=a.suggestions.find(x=>x.id===s.id);}
  const c2={selected:pick,instruction:s.instruction,status:s.status,result:s.result,error:s.error};
  if(s.status==='completed'){a=(await must('POST',ap+'/apply',op({suggestionId:s.id}))).artifact;const after=a.revisions.at(-1).content;c2.onlyThatPassageChanged=after===content.slice(0,start)+s.result+content.slice(end);c2.numbersKept=(pick.match(/\d+/g)??[]).every(n=>s.result.includes(n));c2.verdict=c2.onlyThatPassageChanged&&c2.numbersKept?'pass':'check';}else c2.verdict='fail: '+s.status;
  result.cases.c2=c2;art=a;}
 // ---- Case 3: owner sentence + new limit → proposal on the same draft.
 if(art&&ONLY.includes(3)){step='3 revise';const ap=`/temporary-tasks/${task.id}/artifacts/${art.id}`,nb=`/temporary-tasks/${task.id}/navigator`;
  art=(await must('GET',ap)).artifact;const cur=art.revisions.at(-1).content,secs=task.navigator.deliverable.sections;
  const own='我自己的安排：每周10小时里，周末固定留4小时做作品集。';
  // put the owner sentence at the end of the section that mentions time (or the last section)
  const titles=secs.map(s=>s.title),bodies=titles.map((t,i)=>{const a=cur.indexOf(`## ${i+1}. ${t}`),b=i+1<titles.length?cur.indexOf(`## ${i+2}. ${titles[i+1]}`):cur.length;return{a,b,text:cur.slice(a,b)};});
  const target=bodies.findIndex(x=>/小时/.test(x.text))>=0?bodies.findIndex(x=>/小时/.test(x.text)):bodies.length-1;const ins=bodies[target].b;
  const edited=cur.slice(0,ins).replace(/\s+$/,'')+'\n'+own+(ins<cur.length?'\n\n':'')+cur.slice(ins).replace(/^\s+/,'');
  art=(await must('POST',ap+'/edit',op({baseRevisionId:art.currentRevisionId,content:edited}))).artifact;task=(await must('GET',`/temporary-tasks/${task.id}`)).task;
  let fb=null;for(let attempt=0;attempt<2&&!fb;attempt++){const r=await req('POST',nb+'/feedback',op({baseVersion:task.version,kind:'constraint',text:'实习延长了，我现在每周只有5小时。'}));task=(await must('GET',`/temporary-tasks/${task.id}`)).task;const f=task.navigator.feedback.at(-1);if(f?.status==='proposed')fb=f;else if(f?.status==='failed'){result.cases.c3err=(result.cases.c3err??[]).concat(JSON.stringify(f.error));task=(await must('POST',`${nb}/feedback/${f.id}/decline`,op({baseVersion:task.version}))).task.id?task:task;}else result.cases.c3err=(result.cases.c3err??[]).concat(JSON.stringify(r.body.error));}
  if(fb){const p=fb.proposal,blocked=p.sections.filter(x=>x.action==='blocked'),merge=blocked.map(x=>x.ref);
   const choices=blocked.flatMap(x=>(x.ownerEdits??[]).filter(e=>!(x.after??'').includes(e.line)).map(e=>e.proposed?{ref:x.ref,line:e.line,choice:'proposed'}:{ref:x.ref,line:e.line,choice:'custom',text:'我自己的安排：每周5小时里，周末固定留4小时做作品集。'}));
   const r=await req('POST',`${nb}/feedback/${fb.id}/apply`,op({baseVersion:task.version,...merge.length?{merge}:{},...choices.length?{ownerChoices:choices}:{}}));
   const after=(await must('GET',ap)).artifact.revisions.at(-1).content;
   const stale=after.split('\n').filter(l=>/10\s*小时/.test(l));
   result.cases.c3={proposal:{explanation:p.explanation,sections:p.sections.map(x=>({ref:x.ref,title:x.title,action:x.action,ownerEdits:x.ownerEdits,after:x.after})),ownerConflicts:p.ownerConflicts},choices,apply:r.status===200?'ok':r.body.error,after,staleLines:stale,
    verdict:r.status!==200?'fail: apply '+JSON.stringify(r.body.error):stale.length?'check: lines still say 10小时':'pass: revised in place, no outdated 10-hour line left'};}
  else result.cases.c3={verdict:'fail: no proposal',errors:result.cases.c3err};
 }
 // ---- Case 4: explore without a document.
 let t4=null;
 if(ONLY.includes(4)||ONLY.includes(5)){step='4 explore';
  const q=L+'先帮我想清楚，不要写成文档：今年申请人机交互硕士，还是先工作一年？我还没决定，存款不多。';
  t4=(await must('POST','/temporary-tasks',op({text:q}))).task;
  if(ONLY.includes(4)){const r=await req('POST',`/temporary-tasks/${t4.id}/send`,op({baseVersion:t4.version,text:q}));t4=await runTask((await must('GET',`/temporary-tasks/${t4.id}`)).task);
   const reply=[...t4.messages].reverse().find(m=>m.role==='assistant')?.text??'';const arts=(await must('GET',`/temporary-tasks/${t4.id}/artifacts`)).items.length;
   result.cases.c4={send:r.status===200?'ok':r.body.error,run:t4.run?.status,reply,artifacts:arts,verdict:reply&&!arts?'pass: answered in conversation, no document created':'fail'};}
 }
 // ---- Case 5: use a guide in that existing task and continue.
 if(t4&&ONLY.includes(5)){step='5 guide in task';
  t4=await setMethod(t4,'study-story-outline');const q='按这个方法，先列出我写个人陈述还缺哪些事实，最多3条。';
  const r=await req('POST',`/temporary-tasks/${t4.id}/send`,op({baseVersion:t4.version,text:q}));t4=await runTask((await must('GET',`/temporary-tasks/${t4.id}`)).task);
  const last=[...t4.messages].reverse().find(m=>m.role==='assistant');
  result.cases.c5={send:r.status===200?'ok':r.body.error,run:t4.run?.status,method:last?.method?.label??null,reply:last?.text??'',verdict:last?.method&&last.text?'pass: reply carries the method receipt':'fail'};}
}catch(e){result.error=scrub(e.stack??e.message);}
finally{finish();await h.close?.();}
