// Live check of 处境与路径 on the real model: one journey (analyze → choose → deliver → owner edit →
// new limit → apply → counter-evidence → apply) with synthetic, labelled data in an isolated in-memory DB.
// Default is a dry run with canned replies. Real calls need G01_ALLOW_LIVE=1; hard cap G01_CAP (≤6).
// The key is read from the local secrets file into memory only; it is never printed or saved.
// Usage: node scripts/g01/live-navigator.mjs <output.json>
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {parseSecrets,secretsPath} from '../local-dev-secrets.mjs';

const LIVE=process.env.G01_ALLOW_LIVE==='1',CAP=Math.min(6,Number(process.env.G01_CAP??6)),MODEL='gpt-5.4-mini',out=process.argv[2];if(!out)throw Error('output path required');
let key=null;if(LIVE){key=parseSecrets(readFileSync(secretsPath(),'utf8')).values.OPENAI_API_KEY;if(!key)throw Error('No OPENAI_API_KEY in the local secrets file');}
const scrub=s=>String(s).replace(/sk-[A-Za-z0-9_\-*]{4,}/g,'sk-***').split(key||'\u0000never\u0000').join('***');
const hash=t=>createHash('sha256').update(t).digest('hex'),op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const calls=[],steps=[];let step='';
// G01_REPLAY=<earlier run.json>: replay that run's recorded model output for analyze/deliver (no call, not counted),
// so only the feedback rounds call the model.
const replay=process.env.G01_REPLAY?JSON.parse(readFileSync(process.env.G01_REPLAY,'utf8')).calls:null,replayed=[];
const canned={situation_paths_v1:ctx=>({items:[{ref:'i1',kind:'fact',text:'申请截止12月15日',quote:{sourceId:ctx.materials?.[0]?.id??null,text:'申请截止12月15日'}},{ref:'i2',kind:'hypothesis',text:'卡点在准备时间',quote:null}],questions:[],paths:[{ref:'p1',kind:'path',title:'今年申请',summary:'x',basis:['i1'],cost:'x',prerequisites:'x',uncertainty:'x',methodUse:'x'},{ref:'p2',kind:'path',title:'先工作',summary:'x',basis:['i2'],cost:'x',prerequisites:'x',uncertainty:'x',methodUse:'x'}],method:{why:'x',contributions:[{part:'x',effect:'x'}]}}),
 navigator_deliverable_v1:()=>({sections:[{title:'目标',body:'合成占位',basis:[]},{title:'计划',body:'合成占位',basis:[]},{title:'资金',body:'合成占位',basis:[]}]}),
 navigator_feedback_v1:ctx=>({explanation:'合成占位',kept:[],items:[],paths:[],ownerConflicts:[],sections:(ctx.artifact?.sections??[]).map(s=>({ref:s.ref,action:'keep',reason:'',body:''}))})};
async function caller(body,signal){
 const name=body.text?.format?.name??'chat';
 if(replay&&name!=='navigator_feedback_v1'){const old=replay.find(x=>x.name===name&&x.raw&&!replayed.includes(x));if(!old)throw Error('nothing to replay for '+name);replayed.push(old);return{status:'completed',usage:old.usage,output:[{type:'message',content:[{type:'output_text',text:old.raw}]}]};}
 if(calls.length>=CAP)throw Error(`budget cap ${CAP} reached`);
 const rec={n:calls.length+1,step,name};calls.push(rec);
 if(!LIVE){const ctx=JSON.parse(body.input[1].content);const j=canned[name](ctx);rec.raw=JSON.stringify(j);return{status:'completed',usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:'message',content:[{type:'output_text',text:rec.raw}]}]};}
 const t=Date.now(),r=await fetch('https://api.openai.com/v1/responses',{method:'POST',redirect:'manual',signal,headers:{'content-type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({...body,model:MODEL})});
 rec.ms=Date.now()-t;rec.http=r.status;if(!r.ok){rec.error=scrub((await r.text()).slice(0,400));throw Error('provider http '+r.status);}
 const j=await r.json();rec.usage=j.usage;rec.raw=(j.output??[]).flatMap(o=>o.content??[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');return j;
}
const h=await createIslandHost({owner:'live-navigator-synthetic-owner',caller});
const req=async(method,path,body)=>{const r=await h.http(method,path,body),v=await r.json();return{status:r.status,body:v};};
const must=async(method,path,body)=>{const r=await req(method,path,body);if(r.status!==200)throw Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body.error)}`);return r.body;};
const L='【合成测试】';
let task,artifactId;
const snap=async label=>{task=(await must('GET',`/temporary-tasks/${task.id}`)).task;const nav=task.navigator;const arts=(await must('GET',`/temporary-tasks/${task.id}/artifacts`)).items.map(x=>x.artifact);const a=arts.find(x=>x.id===nav?.deliverable?.artifactId);
 steps.push({label,run:nav?.runs.at(-1)??null,navigator:nav?{items:nav.items,questions:nav.questions,paths:nav.paths,method:nav.method,choice:nav.choice,deliverable:nav.deliverable,feedback:nav.feedback.map(f=>({kind:f.kind,text:f.text,status:f.status,error:f.error,proposal:f.proposal,appliedRevisionId:f.appliedRevisionId}))}:null,artifact:a?{revisions:a.revisions.map(r=>({editor:r.editor,content:r.content}))}:null});};
try{
 const S=(await must('POST','/selves',op({name:L+'求学分身',idea:'合成测试，不是真人资料'}))).self;
 const entry=(await must('GET','/capabilities/skill-library')).entries.find(e=>/thinking/.test(e.id));
 await must('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 task=(await must('POST','/temporary-tasks',op({text:L+'我在考虑今年申请人机交互硕士，还是先工作一年。还没决定。'}))).task;
 const m1=L+'项目说明：人机交互硕士，申请截止12月15日；要求提交作品集和两封推荐信；学费每年约80万日元。此为测试文字，不是现实项目。';
 const m2=L+'我的情况：信息专业大四；做过一个可用性测试小项目；还没有作品集；目前存款约50万日元；每周大约能空出10小时。';
 task=(await must('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:crypto.randomUUID(),title:L+'项目说明',text:m1,hash:hash(m1)},{id:crypto.randomUUID(),title:L+'我的情况',text:m2,hash:hash(m2)}]}))).task;
 for(const m of task.materials)if(!m.selected)task=(await must('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:m.id,selected:true}))).task;
 const opt=(await must('GET',`/temporary-tasks/${task.id}/methods?generation=1`)).options.find(o=>o.selection.methodId==='thinking-options');
 task=(await must('POST',`/temporary-tasks/${task.id}/methods`,op({baseVersion:task.version,selection:opt.selection}))).task;
 const base=`/temporary-tasks/${task.id}/navigator`;
 step='analyze';await req('POST',`${base}/analyze`,op({baseVersion:task.version}));await snap('1 整理处境与路径');
 const pick=task.navigator?.paths.find(p=>p.kind==='path');
 if(pick){step='choose';await req('POST',`${base}/choose`,op({baseVersion:task.version,decision:'path',pathRef:pick.ref}));await snap('2 选择路径：'+pick.title);}
 step='deliver';await req('POST',`${base}/deliver`,op({baseVersion:task.version,kind:'plan'}));await snap('3 生成行动方案');
 artifactId=task.navigator?.deliverable?.artifactId;
 if(artifactId){const a=(await must('GET',`/temporary-tasks/${task.id}/artifacts`)).items.map(x=>x.artifact).find(x=>x.id===artifactId);let c=a.revisions.at(-1).content;
  const own2='我每周最多能投入10小时。',own3='如果拿到奖学金就今年申请。',at=n=>{const i=c.indexOf(`\n\n## ${n}. `);return i<0?c.length:i;};
  c=c.slice(0,at(3))+'\n'+own2+c.slice(at(3));c=c.slice(0,at(4))+'\n'+own3+c.slice(at(4));
  await must('POST',`/temporary-tasks/${task.id}/artifacts/${artifactId}/edit`,op({baseRevisionId:a.currentRevisionId,content:c}));await snap('4 本人修改（加两句）');}
 for(const [kind,text,label] of [['constraint','实习延长到12月，每周只剩6小时。','5 新的限制'],['counter','推荐老师回复：今年无法写推荐信。','7 反证']]){
  step='feedback-'+kind;await req('POST',`${base}/feedback`,op({baseVersion:task.version,kind,text}));await snap(label+'：影响提案');
  const f=task.navigator?.feedback.at(-1);if(f?.status==='proposed'){step='apply-'+kind;const r=await req('POST',`${base}/feedback/${f.id}/apply`,op({baseVersion:task.version}));await snap(label+'：采用后'+(r.status!==200?`（采用失败 ${r.body.error?.code}）`:''));}
 }
}catch(e){steps.push({fatal:scrub(e.stack??e.message)});}
finally{
 const usage=calls.reduce((s,c)=>({input:s.input+(c.usage?.input_tokens??0),output:s.output+(c.usage?.output_tokens??0)}),{input:0,output:0});
 const report={...replay?{replayedFrom:process.env.G01_REPLAY,replayedCalls:replayed.map(x=>x.name)}:{},mode:LIVE?'live':'dry-run',model:LIVE?MODEL:'synthetic',at:new Date().toISOString(),providerCalls:calls.length,cap:CAP,usage,estimatedUsd:+(usage.input*0.75e-6+usage.output*4.5e-6).toFixed(4),calls,steps};
 writeFileSync(out,scrub(JSON.stringify(report,null,2)));
 console.log(JSON.stringify({mode:report.mode,providerCalls:calls.length,usage,estimatedUsd:report.estimatedUsd,steps:steps.map(s=>s.fatal?'FATAL '+s.fatal.split('\n')[0]:s.label+' · '+(s.run?.status??'')+(s.run?.error?' '+s.run.error.code:''))}));
 h.cleanup();
}
