// Live check of the first batch (2026-11-07), approved by the owner for one run of ≤4 calls. Isolated in-memory DB, the
// demo copy's server code, synthetic labelled data; nothing is written to 5173. No call is spent on setup: the checklist
// and the plans are the owner's own text, kept as version 1 without AI.
//  A  "请把这份清单改短一点。"            → wording only: dates, durations, completed item kept; nothing new added
//  B  "截止日期提前了，我今天只有 30 分钟" → today fits 30 minutes; no new date invented (待确认); completed item kept
//  C  最该改的一处 on a plan whose key claim has no evidence → finds that claim; replacement invents no data
//  D  最该改的一处 on a plan without that gap → none (or records what it flagged)
// Default: dry run with canned replies. Real calls need G01_ALLOW_LIVE=1; hard cap G01_CAP (≤4).
// Usage: node scripts/g01/live-first-batch.mjs <output.json>
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {parseSecrets,secretsPath} from '../local-dev-secrets.mjs';
const ONLY=(process.env.G01_ONLY??'ABCD').toUpperCase(),LIVE=process.env.G01_ALLOW_LIVE==='1',CAP=Math.min(4,Number(process.env.G01_CAP??4)),MODEL='gpt-5.4-mini',out=process.argv[2];if(!out)throw Error('output path required');
let key=null;if(LIVE){key=parseSecrets(readFileSync(secretsPath(),'utf8')).values.OPENAI_API_KEY;if(!key)throw Error('No OPENAI_API_KEY in the local secrets file');}
const scrub=s=>String(s).replace(/sk-[A-Za-z0-9_\-*]{4,}/g,'sk-***').split(key||'\u0000never\u0000').join('***');
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const CHECKLIST='【合成测试】研究室申请准备清单\n今天：\n- [ ] 把简历里的两个人机交互课程项目写成一段研究兴趣（约1小时）\n- [ ] 看研究室近两年的论文目录，挑两篇\n本周：\n- [ ] 写一封给研究室老师的自我介绍邮件草稿（只是草稿，不会发送）\n- [ ] 核实研究室对语言成绩和推荐信的要求（材料里没有，不替你补写）\n截止前：\n- [ ] 2026-12-01 前整理好全部申请材料';
const MINE='- [x] 已列出研究室近两年的三篇论文（我自己记的进展）';
const GAP='【合成测试】研究计划：远程协作中的打断\n研究问题：消息打断如何影响远程工程师的专注。\n主张：减少消息打断能让远程团队的开发效率提高30%。\n方法：访谈8名远程工程师，请每人讲最近一次被打断的经过。\n预期贡献：给远程团队一份减少打断的做法清单。';
const CLEAN='【合成测试】研究计划：远程协作中的打断\n研究问题：消息打断如何影响远程工程师的专注。\n主张：减少消息打断可能改善专注时间；调查显示开发者平均每天被打断12次（合成调查，2023）。\n方法：访谈8名远程工程师，用访谈说明打断如何影响工作连续性，不估计效率幅度。\n预期贡献：给远程团队一份减少打断的做法清单。';
const D2=process.env.G01_D2_FILE?readFileSync(process.env.G01_D2_FILE,'utf8').trim():'';
const CLAIM='减少消息打断能让远程团队的开发效率提高30%';
const calls=[];let step='';
const canned={navigator_feedback_v1:ctx=>({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'expression',explanation:'合成占位',sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'keep',reason:'占位',title:x.title,body:''}))}),
 navigator_diagnosis_v1:ctx=>({severity:'none',quote:'',problem:'',why:'',suggestion:'',replacement:'',noIssueReason:'合成占位'})};
async function caller(body,signal){
 const name=body.text?.format?.name??'chat',ctx=JSON.parse(body.input[1].content);
 if(LIVE&&calls.filter(c=>c.live).length>=CAP)throw Error(`budget cap ${CAP} reached`);
 const sys=String(body.input[0].content),raw=body.input.map(m=>String(m.content)).join('\n');
 const rec={n:calls.length+1,step,name,live:LIVE,request:{feedbackKind:ctx.navigator?.feedback?.kind??null,wordingRule:sys.includes('本轮只要求调整表达'),unknownValueRule:sys.includes('相关处写“待确认”'),diagnoseRule:sys.includes('没有必须先改的问题是常见、正常的结果'),method:ctx.activeSkill?.name??null,upstreamHash:ctx.upstream?.content?createHash('sha256').update(String(ctx.upstream.content)).digest('hex'):null,upstreamHasPlan:D2?String(ctx.upstream?.content??'').includes(D2.split('\n')[1]):null,mentions30:/30\s*分钟/.test(raw),mentionsEarlier:/提前/.test(raw)}};calls.push(rec);
 if(!LIVE){rec.raw=JSON.stringify(canned[name](ctx));return{status:'completed',usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:'message',content:[{type:'output_text',text:rec.raw}]}]};}
 const t=Date.now(),r=await fetch('https://api.openai.com/v1/responses',{method:'POST',redirect:'manual',signal,headers:{'content-type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({...body,model:MODEL})});
 rec.ms=Date.now()-t;rec.http=r.status;if(!r.ok){rec.error=scrub((await r.text()).slice(0,400));throw Error('provider http '+r.status);}
 const j=await r.json();rec.usage=j.usage;rec.raw=(j.output??[]).flatMap(o=>o.content??[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');return j;
}
const h=await createIslandHost({owner:'live-first-batch-synthetic-owner',caller});
const must=async(method,path,body)=>{const r=await h.http(method,path,body),v=await r.json();if(r.status!==200)throw Error(`${method} ${path} -> ${r.status} ${JSON.stringify(v.error)}`);return v;};
const result={live:LIVE,model:LIVE?MODEL:'canned',cases:{}};
const finish=()=>{const u=calls.reduce((a,c)=>({input:a.input+(c.usage?.input_tokens??0),output:a.output+(c.usage?.output_tokens??0)}),{input:0,output:0});result.calls=calls.map(c=>({...c,raw:c.raw?scrub(c.raw):undefined}));result.usage={...u,estimatedUsd:+(u.input*0.75/1e6+u.output*4.5/1e6).toFixed(4),calls:calls.filter(c=>c.live).length};writeFileSync(out,JSON.stringify(result,null,1));console.log(JSON.stringify({live:LIVE,usage:result.usage,summary:Object.fromEntries(Object.entries(result.cases).map(([k,v])=>[k,v.summary]))}));};
async function ownerDraft(text,title,request){let task=(await must('POST','/temporary-tasks',op({text:request}))).task;const T='/temporary-tasks/'+task.id,id=crypto.randomUUID();
 task=(await must('POST',T+'/materials',op({baseVersion:task.version,items:[{id,title,text,hash:hash(text)}]}))).task;if(!task.materials[0].selected)task=(await must('POST',T+'/material-selection',op({baseVersion:task.version,materialId:id,selected:true}))).task;
 task=(await must('POST',T+'/navigator/adopt',op({baseVersion:task.version,materialId:id,request}))).task;return{T,task,artifactId:task.navigator.deliverable.artifactId};}
const current=async(T,id)=>{const a=(await must('GET',T+'/artifacts')).items.find(e=>e.artifact.id===id).artifact;return{n:a.revisions.length,content:a.revisions.find(r=>r.id===a.currentRevisionId).content};};
async function revisionCase(label,text,kind){
 const d=await ownerDraft(CHECKLIST,'合成测试准备清单','帮我整理研究室申请准备清单');let a=(await must('GET',d.T+'/artifacts')).items[0].artifact;
 a=(await must('POST',`${d.T}/artifacts/${a.id}/edit`,op({baseRevisionId:a.currentRevisionId,content:a.revisions.at(-1).content.replace('- [ ] 看研究室近两年的论文目录，挑两篇','- [ ] 看研究室近两年的论文目录，挑两篇\n'+MINE)}))).artifact;
 const task=(await must('GET',d.T)).task,before=await current(d.T,a.id);step=label;
 const t2=(await must('POST',d.T+'/navigator/feedback',op({baseVersion:task.version,kind,artifactId:a.id,text}))).task;
 const f=t2.navigator.feedback.at(-1),after=await current(d.T,a.id),secs=f.proposal?.sections??[];
 const proposed=secs.map(s=>s.after??'').join('\n');
 return{text,feedbackKind:f.kind,status:f.status,diagnosis:f.proposal?.diagnosis??null,explanation:f.proposal?.explanation??f.error?.message,kept:f.proposal?.kept??[],sections:secs.map(s=>({title:s.title,action:s.action,factIssues:s.factIssues??[],factKept:s.factKept??[],reason:s.reason,before:s.before,after:s.after})),draftUnchanged:before.n===after.n&&before.content===after.content,proposedText:proposed};
}
try{
 const S=(await must('POST','/selves',op({name:'合成测试写作分身',idea:'合成测试'}))).self;const entry=(await must('GET','/capabilities/skill-library')).entries.find(e=>e.id==='platform-writing-feedback');
 await must('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 // A wording only (G01_ONLY limits which cases run, e.g. AB)
 if(ONLY.includes('A')){ const A=await revisionCase('A','请把这份清单改短一点。','revise');const heldA=A.sections.filter(s=>s.action==='blocked'),passA=A.sections.filter(s=>s.action==='revise').map(s=>s.after).join('\n');
 A.summary={proposalKind:A.feedbackKind,diagnosis:A.diagnosis,sections:A.sections.map(s=>s.action),held:heldA.map(s=>s.factIssues),notHeldTextAdds30:/30\s*分钟/.test(passA),notHeldTextSaysEarlier:/提前/.test(passA),draftUnchanged:A.draftUnchanged};result.cases.A=A;}
 // B new condition without a date
 if(ONLY.includes('B')){ const B=await revisionCase('B','截止日期提前了，我今天只有 30 分钟','constraint');const all=B.sections.map(s=>s.after??'').join('\n');
 B.summary={proposalKind:B.feedbackKind,diagnosis:B.diagnosis,sections:B.sections.map(s=>s.action),held:B.sections.filter(s=>s.action==='blocked').map(s=>s.factIssues),marksPending:/待确认|待定|未确认|请确认|新的截止日期/.test(all+B.explanation),uses30:/30\s*分钟|半小时/.test(all),ownerLineKept:B.sections.every(s=>!(s.before??'').includes(MINE)||(s.after??'').includes(MINE)||s.action==='blocked'),draftUnchanged:B.draftUnchanged};result.cases.B=B;}
 // C / D one fix
 for(const [label,text] of [['C',GAP],['D',CLEAN],['E',D2]].filter(([l,t])=>ONLY.includes(l)&&t)){const d=await ownerDraft(text,'合成测试研究计划','帮我找出这份研究计划最该改的一处');
  const opt=(await must('GET',`${d.T}/methods?generation=1`)).options.find(o=>o.selection.methodId==='writing-argument');let task=(await must('POST',d.T+'/methods',op({baseVersion:d.task.version,selection:opt.selection}))).task;
  step=label;task=(await must('POST',d.T+'/navigator/diagnose',op({baseVersion:task.version,artifactId:d.artifactId}))).task;
  const run=task.navigator.runs.at(-1),dg=task.navigator.diagnoses?.at(-1)??null;
  result.cases[label]={runStatus:run.status,runError:run.error??null,diagnosis:dg,summary:{status:dg?.status??('failed: '+(run.error?.message??'')),tier:dg?.tier??null,quote:dg?.quote??null,hitsKeyClaim:!!dg?.quote?.includes(CLAIM.slice(0,12)),replacementHasPending:/待补|待核|可能|需要补/.test(dg?.replacement??''),replacementInventsNumber:/\d+(\.\d+)?\s*[%％]/.test((dg?.replacement??'').replace('30%',''))}};}
 finish();
}catch(e){result.error=scrub(e.message);finish();process.exitCode=1;}finally{await h.close?.();}
