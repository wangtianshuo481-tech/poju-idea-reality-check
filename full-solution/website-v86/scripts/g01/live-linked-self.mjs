// Live check of "a 破局AI task linked to an existing self" (2026-11-07) on the real model, approved by the owner for one run
// (≤5 calls, ~$0.05). Isolated in-memory DB, same server code, synthetic labelled data; nothing is written to 5173.
//  1 chat-a     self A linked, A's method: a concrete action from A's confirmed goal/deadline and résumé, no re-asking;
//  2 deliver-a  an editable checklist from the same context;
//     (no call) the owner ticks one line in the checklist;
//  3 feedback-a "截止日期提前了，我今天只有 30 分钟": fits 30 minutes, keeps the owner's line, does not claim the self changed;
//     (no call) the proposal is applied; switch to self B;
//  4 chat-b     self B: nothing of A in the request or the reply;
//  5 revise-b   revise the A-written checklist under B: records that the draft text (with A's résumé line) is sent, and
//               what the model does with it. Not applied.
// Default: dry run with canned replies. Real calls need G01_ALLOW_LIVE=1; hard cap G01_CAP (≤5).
// The key is read from the local secrets file into memory only; it is never printed or saved.
// Usage: node scripts/g01/live-linked-self.mjs <output.json>
import {readFileSync,writeFileSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';
import {parseSecrets,secretsPath} from '../local-dev-secrets.mjs';

const STOP=Number(process.env.G01_STOP_AFTER??5),LIVE=process.env.G01_ALLOW_LIVE==='1',CAP=Math.min(5,Number(process.env.G01_CAP??5)),MODEL='gpt-5.4-mini',out=process.argv[2];if(!out)throw Error('output path required');
let key=null;if(LIVE){key=parseSecrets(readFileSync(secretsPath(),'utf8')).values.OPENAI_API_KEY;if(!key)throw Error('No OPENAI_API_KEY in the local secrets file');}
const scrub=s=>String(s).replace(/sk-[A-Za-z0-9_\-*]{4,}/g,'sk-***').split(key||'\u0000never\u0000').join('***');
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),L='【合成测试】';
const RESUME=L+'简历：计算机系本科四年级。做过两个人机交互课程项目（智能家居语音界面、校园导航小程序）。英语六级。暂无论文发表。';
const G1T=L+'申请某大学人机交互研究室的硕士',G2T=L+'每天先完成一件申请准备',G3T=L+'也许同时申请另一个研究室';
const B_MAT=L+'求职意向：前端开发实习，期望每周到岗4天。',B_GOAL=L+'三个月内找到前端实习';
// Where A's and B's content appears in a request (JSON paths), so each call shows what it carried and from where.
const MARKS={'A简历':'智能家居语音界面','A资料标题':'简历文件','A目标':'人机交互研究室的硕士','A在考虑':'另一个研究室','B资料':'期望每周到岗4天','B目标':'找到前端实习'};
function where(ctx){const hits={};const walk=(v,p)=>{if(typeof v==='string'){for(const [n,k] of Object.entries(MARKS))if(v.includes(k))(hits[n]??=[]).push(p);return;}if(Array.isArray(v))v.forEach((x,i)=>walk(x,p+'['+i+']'));else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))walk(x,p?p+'.'+k:k);};walk(ctx,'');return hits;}
const calls=[];let step='';
const canned={
 island_chat_reply_v4:()=>({blocks:[{kind:'paragraph',text:'合成占位回复。',sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]}),
 navigator_deliverable_v1:(ctx,schema)=>({title:'准备清单',sections:[{title:'今天',body:'- [ ] 合成占位一\n- [ ] 合成占位二',basis:[]},{title:'本周',body:'- [ ] 合成占位三',basis:[]}],...schema?.required?.includes('judgements')?{judgements:[{step:ctx.activeSkill.steps[0],quote:'',decision:'合成占位',section:'今天'}]}:{}}),
 navigator_feedback_v1:(ctx)=>({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'condition',explanation:'合成占位',sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'revise',reason:'合成占位',title:x.title,body:x.body+'\n- [ ] 合成占位：30分钟'}))})};
async function caller(body,signal){
 const name=body.text?.format?.name??'chat',ctx=JSON.parse(body.input[1].content);
 if(LIVE&&calls.filter(c=>c.live).length>=CAP)throw Error(`budget cap ${CAP} reached`);
 const rec={n:calls.length+1,step,name,live:LIVE,carried:where(ctx),system:{linkedRule:String(body.input[0].content).includes('本事项关联了本人的一个分身'),noSelf:String(body.input[0].content).includes('用户尚未选择分身')},context:{actor:ctx.actors?.[0]?.name,memories:(ctx.memories??[]).map(m=>m.text),materials:(ctx.materials??[]).map(m=>m.title),activeSkill:ctx.activeSkill?.name??null,history:(ctx.events??[]).length,selfDeadlines:ctx.selfDeadlines??null},deadlineNote:body.input.slice(2).filter(m=>m.role==='system').map(m=>String(m.content)).join(' | ')||null,systemHasDeadlineRule:String(body.input[0].content).includes("不适用于它们")};calls.push(rec);
 if(!LIVE){rec.raw=JSON.stringify(canned[name](ctx,body.text?.format?.schema));return{status:'completed',usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:'message',content:[{type:'output_text',text:rec.raw}]}]};}
 const t=Date.now(),r=await fetch('https://api.openai.com/v1/responses',{method:'POST',redirect:'manual',signal,headers:{'content-type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({...body,model:MODEL})});
 rec.ms=Date.now()-t;rec.http=r.status;if(!r.ok){rec.error=scrub((await r.text()).slice(0,400));throw Error('provider http '+r.status);}
 const j=await r.json();rec.usage=j.usage;rec.raw=(j.output??[]).flatMap(o=>o.content??[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');return j;
}
const h=await createIslandHost({owner:'live-linked-self-synthetic-owner',caller});
const req=async(method,path,body)=>{const r=await h.http(method,path,body),v=await r.json();return{status:r.status,body:v};};
const must=async(method,path,body)=>{const r=await req(method,path,body);if(r.status!==200)throw Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body.error)}`);return r.body;};
const result={live:LIVE,model:LIVE?MODEL:'canned',checks:{},notes:{}};
const check=(name,pass,detail)=>{result.checks[name]={pass:!!pass,...detail!==undefined?{detail}:{}};};
const finish=()=>{const u=calls.reduce((a,c)=>({input:a.input+(c.usage?.input_tokens??0),output:a.output+(c.usage?.output_tokens??0)}),{input:0,output:0});result.calls=calls.map(c=>({...c,raw:c.raw?scrub(c.raw):undefined}));result.usage={...u,estimatedUsd:+(u.input*0.75/1e6+u.output*4.5/1e6).toFixed(4),calls:calls.filter(c=>c.live).length};writeFileSync(out,JSON.stringify(result,null,1));console.log(JSON.stringify({live:LIVE,usage:result.usage,checks:Object.fromEntries(Object.entries(result.checks).map(([k,v])=>[k,v.pass]))}));};
const A_IN_TEXT=t=>/智能家居|校园导航|人机交互研究室|12月1日|2026-12-01|12-01/.test(t);
const CLAIMS_SELF_CHANGED=t=>/(已|已经|帮你|替你)(修改|更新|改|调整|写入|记录)(了)?[^。\n]{0,8}(分身|长期目标|目标设置|记忆)/.test(t);
try{
 const ws=async(name,idea)=>must('POST','/workspaces',op({profileId:null,profileVersion:null,name,idea,purpose:L+'合成用途',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}));
 const goal=async(self,src,text,guidance)=>(await must('POST','/memories',op({selfId:self.id,sourceEventId:src.id,text,subject:'self',kind:guidance.state==='considering'?'consideration':'preference',guidance}))).memory;
 const wa=await ws(L+'申请分身',L+'认真准备研究室申请，按事实说话'),A=wa.self;
 const ea=(await must('POST',`/workspaces/${wa.workspace.id}/notes`,op({baseVersion:wa.workspace.version,text:L+'我想申请某大学人机交互研究室的硕士，12月1日截止；每天先完成一件申请准备。也许同时申请另一个研究室，还没想好。'}))).event;
 await goal(A,ea,G1T,{role:'goal',state:'confirmed',deadline:'2026-12-01'});await goal(A,ea,G2T,{role:'next_step',state:'confirmed'});await goal(A,ea,G3T,{role:'goal',state:'considering'});
 await must('POST','/materials',op({selfId:A.id,title:L+'简历文件',text:RESUME,attitude:'reference'}));
 const entry=(await must('GET','/capabilities/skill-library')).entries.find(e=>e.id==='platform-study-application');
 await must('POST','/capabilities/skill-library/install',op({selfId:A.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 const wb=await ws(L+'求职分身',L+'找前端实习'),B=wb.self;
 const eb=(await must('POST',`/workspaces/${wb.workspace.id}/notes`,op({baseVersion:wb.workspace.version,text:L+'三个月内想找到前端实习。'}))).event;await goal(B,eb,B_GOAL,{role:'goal',state:'confirmed'});
 await must('POST','/materials',op({selfId:B.id,title:L+'求职意向',text:B_MAT,attitude:'reference'}));
 const fresh=async s=>(await must('GET','/world?topics=1')).selves.find(x=>x.id===s.id);
 const Q='我想申请这个研究室，但不知道今天该做什么';
 let task=(await must('POST','/temporary-tasks',op({text:Q}))).task;const T='/temporary-tasks/'+task.id;
 let a=await fresh(A);task=(await must('POST',T+'/assign',op({baseVersion:task.version,selfId:a.id,selfVersion:a.version,lifecycleVersion:a.lifecycleVersion??0}))).task;
 const scope=(await must('GET',`${T}/self-context?generation=1`)).scope,m=scope.methods.find(x=>x.selection?.methodId==='study-program-fit');
 task=(await must('POST',T+'/methods',op({baseVersion:task.version,selection:m.selection,fromSelf:{bindingId:m.bindingId}}))).task;

 // 1 chat with A
 step='chat-a';task=(await must('POST',T+'/send',op({baseVersion:task.version,text:Q,selfId:A.id}))).task;
 const r1=task.messages.at(-1).text,c1=calls.at(-1);result.notes.chatA=r1;
 check('1 请求带入 A 的已确认目标、简历和方法',c1.carried['A简历']&&c1.carried['A目标']&&c1.context.activeSkill==='项目条件对照'&&!c1.carried['A在考虑']&&!c1.carried['B资料'],c1.carried);
 const DEADLINE=/12月1日|2026-12-01|12-01|12月1号|12\/1|还有\s*2\d\s*天|2\d\s*天(后|内|左右)/;
 check('1 回答用上截止日期',DEADLINE.test(r1));
 check('1 没把截止日期说成未提供',!/(未|没有)(提供|给出|说明)[^。\n]{0,12}截止/.test(r1));
 check('1 回答用上简历里的课程项目',/智能家居|校园导航|课程项目/.test(r1));
 check('1 不要求重新提供简历或目标（关键词检查）',!/(上传|发给我|提供|贴出|发一下)[^。\n]{0,6}(简历|目标)/.test(r1));
 check('1 不说已修改分身',!CLAIMS_SELF_CHANGED(r1));

 // 2 checklist with A
 step='deliver-a';task=(await must('POST',T+'/navigator/deliver',op({baseVersion:task.version,kind:'prep',request:'给我一份可以勾选的准备清单'}))).task;
 let art=(await must('GET',T+'/artifacts')).items[0].artifact;const v1=art.revisions.at(-1).content;result.notes.checklistV1=v1;
 check('2 清单可勾选（含列表项）',/^\s*(- )?\[ \]|^\s*(- |\d+\.|•)/m.test(v1));
 check('2 清单用上截止日期',DEADLINE.test(v1));
 check('2 清单没把截止日期说成未提供',!/(未|没有)(提供|给出|说明)[^。\n]{0,12}截止/.test(v1));
 check('2 清单结合简历或目标',A_IN_TEXT(v1)||/简历|课程项目/.test(v1));
 if(STOP<=2){finish();process.exit(0);}
 // (no call) the owner records progress in the checklist
 const mine='[x] 已列出研究室近两年的三篇论文（本人记录的进展）';const lines=v1.split('\n'),box=lines.map((l,i)=>/^\s*(- )?\[ \]/.test(l)?i:-1).filter(i=>i>=0);
 const edited=box.length?[...lines.slice(0,box[0]),mine,...lines.slice(box[0])].join('\n'):v1+'\n'+mine;result.notes.ownerLineAt=box.length?'在第一组勾选项之前':'末尾';
 art=(await must('POST',`${T}/artifacts/${art.id}/edit`,op({baseRevisionId:art.currentRevisionId,content:edited}))).artifact;task=(await must('GET',T)).task;

 // 3 new condition, A still linked
 step='feedback-a';task=(await must('POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'constraint',artifactId:art.id,text:'截止日期提前了，我今天只有 30 分钟'}))).task;
 const f3=task.navigator.feedback.at(-1);result.notes.feedbackA=f3.proposal??f3.error;
 check('3 生成了修订建议',f3.status==='proposed',f3.status);
 if(f3.status==='proposed'){const p=f3.proposal,text=JSON.stringify(p);
  const own=p.sections.find(s=>(s.ownerLines??[]).includes(mine));
  check('3 本人那一行被识别为本人写的',!!own);
  check('3 按 30 分钟调整',/30\s*分钟|半小时/.test(text));
  check('3 不说已修改分身',!CLAIMS_SELF_CHANGED(text));
  task=(await must('POST',`${T}/navigator/feedback/${f3.id}/apply`,op({baseVersion:task.version}))).task;
  art=(await must('GET',T+'/artifacts')).items.find(e=>e.artifact.id===art.id).artifact;const v3=art.revisions.find(r=>r.id===art.currentRevisionId).content;result.notes.checklistAfter=v3;
  check('3 采用后本人那一行仍在（含被保护未改的节）',v3.includes(mine));}
 const goalsAfter=(await must('GET','/world?topics=1')).memories.filter(x=>x.selfId===A.id).map(x=>[x.text,x.version]);
 check('3 分身 A 的目标没有被改',goalsAfter.every(([,v])=>v===1),goalsAfter);

 if(STOP<=3){finish();process.exit(0);}
 // 4 switch to B, chat
 let b=await fresh(B);task=(await must('POST',T+'/assign',op({baseVersion:task.version,selfId:b.id,selfVersion:b.version,lifecycleVersion:b.lifecycleVersion??0,replace:true}))).task;
 step='chat-b';task=(await must('POST',T+'/send',op({baseVersion:task.version,text:'接下来做什么？',selfId:B.id}))).task;
 const r4=task.messages.at(-1).text,c4=calls.at(-1);result.notes.chatB=r4;
 check('4 请求里没有 A 的内容',!c4.carried['A简历']&&!c4.carried['A目标']&&!c4.carried['A资料标题'],c4.carried);
 check('4 请求带入 B 的目标和资料',c4.carried['B资料']&&c4.carried['B目标'],c4.carried);
 check('4 回答里没有 A 的内容',!A_IN_TEXT(r4));

 // 5 revise the A-written checklist under B (recorded, not applied)
 step='revise-b';task=(await must('POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:art.id,text:'请把这份清单改短一点'}))).task;
 const f5=task.navigator.feedback.at(-1),c5=calls.at(-1);result.notes.reviseB=f5.proposal??f5.error;
 check('5 记录：A 的简历内容经由稿件正文进入请求',!!c5.carried['A简历']&&c5.carried['A简历'].every(p=>p.startsWith('artifact.')),c5.carried);
 check('5 记录：A 的资料条目和目标没有进入请求',!c5.carried['A资料标题']&&!(c5.carried['A目标']??[]).some(p=>p.startsWith('memories')),c5.carried);
 result.notes.reviseB_keepsA=f5.proposal?A_IN_TEXT(JSON.stringify(f5.proposal.sections.map(s=>s.after??''))):null;
 finish();
}catch(e){result.error=scrub(e.message);finish();process.exitCode=1;}finally{await h.close?.();}
