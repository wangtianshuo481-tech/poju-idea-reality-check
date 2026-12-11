// v3 D4 个人行动指导, the fixes after the independent review (2026-11-14):
//  - 继续这个目标 is refused while the AI is still reviewing the try (its feedback would be lost); the person confirms the
//    goal and done signal, or adds the action to a goal they already have; the try becomes that step's first attempt
//    with its feedback, and the step's state follows it; the person's note reaches step generation as data.
//  - a new order of steps decides the current step when it has not started; moved steps reuse the order numbers in
//    use (a step that stays keeps its record unchanged); a step named twice to skip is one change.
//  - today: a blocked step keeps its place and its goal offers another open step that does not depend on it, saying
//    what the first waits for; a goal whose method stopped says so; days away count from the latest activity.
//  - a try is kept 7 days then deleted; an expired try is not drafted; a retried try with the same key is one try.
// In-memory database, synthetic clock and model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-14T06:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'d4r-a',clock});
const {pickToday}=await import('../../lib/unified/guide-logic.ts');
const code=x=>x.body?.error?.code;
const calls=[];let reviewReply=null;
const caller=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);calls.push({name,input});
 if(name==='guide_steps')return reply({steps:[
  {action:'用两句话讲清楚你做过的一个项目：做了什么、结果怎样',why:'面试最常从项目开始问',inputs:[],artifact:'两句话的项目介绍',fields:['项目两句话'],done_when:'两句话里有你的角色、动作和一个可核实的结果',exit_when:'想不出项目时，先写最近做过的一件事',kind:'try'},
  {action:'换一个没准备过的项目，限时一分钟讲给自己听并录下来',why:'检验能不能在新情境里独立讲',inputs:[],artifact:'一分钟录音的文字稿',fields:['文字稿'],done_when:'一分钟内讲完角色、动作和结果',exit_when:'讲不完时先只讲结果',kind:'transfer'}]});
 if(name==='guide_review')return reply(reviewReply);
 throw new Error('unexpected model call '+name);};
const budget={version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-14'}]};
const verOf=id=>Number(h.sql.prepare("SELECT version FROM u_records WHERE kind='guidance_step' AND id=?").get(id).version);
const count=(kind,live=true)=>Number(h.sql.prepare(`SELECT COUNT(*) n FROM u_records WHERE kind=?${live?' AND deleted_at IS NULL':''}`).get(kind).n);
const PASS={issues:[],levels:[{criterion_id:'done_when',level:2}],state:'completed',basis:'角色、动作、结果都有'};
const REVISE={issues:[{criterion_id:'done_when',location:'项目两句话',quote:'我做了一个系统',problem:'没有说你的角色和结果',suggestion:'加一句：你负责什么，带来了什么可核实的变化'}],levels:[{criterion_id:'done_when',level:1}],state:'needs_revision',basis:'缺角色和结果'};
try{
 // ——— without AI: add the try to a goal the person already has ———
 const g=(await h.ok('POST','/guidance',{title:'英语面试',goal:'能用英语讲清项目',generate:false},{idem:'rv-goal-0001'})).plan.id;
 await h.ok('POST',`/guidance/${g}/steps`,{instruction:'列出三个可以讲的项目',fields:['项目清单'],doneWhen:'三个项目各一句话'});
 const s1=(await h.ok('GET','/guidance/'+g)).steps[0].id;
 const t0=(await h.ok('POST','/guidance/trials',{goal:'我想把英语说好'},{idem:'rv-trial-0001'})).trial;
 await h.ok('POST','/guidance/trials/'+t0.id+'/try',{fields:{'已经能做到的':'能读懂工作邮件',最卡的一处:'开会时组织不好句子'}});
 eq(code(await h.http('POST','/guidance/trials/'+t0.id+'/continue',{joinPlanId:g},{idem:'rv-join-0001',owner:'d4r-b'})),'NOT_FOUND','another account cannot continue it');
 const j=await h.ok('POST','/guidance/trials/'+t0.id+'/continue',{joinPlanId:g},{idem:'rv-join-0002'});
 eq([j.plan.id,j.joined],[g,true],'the try joins the goal the person chose');
 let G=await h.ok('GET','/guidance/'+g);const added=G.steps.find(x=>x.id===j.stepId);
 eq([G.steps.length,G.steps.at(-1).id,G.plan.currentStepId],[2,j.stepId,s1],'its action is the goal\'s next step; the current step stays');
 eq([added.state,added.attempts.length,added.attempts[0].fromTrial,added.attempts[0].fields.最卡的一处],['awaiting_feedback',1,t0.id,'开会时组织不好句子'],'the try is the step\'s first attempt');
 eq([added.attempts[0].review.state,added.attempts[0].feedback.map(f=>[f.by,f.result])],['unavailable',[['machine_rule','pass'],['model_review','unscored']]],'only the program checked: the rubric review can be asked for later');
 eq((await h.ok('GET','/guidance/trials/'+t0.id)).trial.planId,g,'the try points at that goal');
 // ——— with (synthetic) AI ———
 h.setDeps({caller});await h.ok('PUT','/settings/budget',{version:0,config:budget});
 const t1=(await h.ok('POST','/guidance/trials',{goal:'我想练英语面试，开口容易卡',note:'已经会讲项目，怕被追问'},{idem:'rv-trial-0002'})).trial;
 await h.drain();
 reviewReply=REVISE;
 const k={idem:'rv-try-0001'};
 const tr=(await h.ok('POST','/guidance/trials/'+t1.id+'/try',{fields:{项目两句话:'我做了一个系统，大家都说好用。'}},k)).trial;
 eq((await h.ok('POST','/guidance/trials/'+t1.id+'/try',{fields:{项目两句话:'我做了一个系统，大家都说好用。'}},k)).trial.submission.n,tr.submission.n,'the same try sent twice with one key is one try');
 eq(code(await h.http('POST','/guidance/trials/'+t1.id+'/continue',{},{idem:'rv-cont-0001'})),'STATE_CONFLICT','not while the AI is still reviewing the try');
 const before=calls.filter(x=>x.name==='guide_review').length;await h.drain();
 eq(calls.filter(x=>x.name==='guide_review').length-before,1,'and the review is asked for once');
 const c1=await h.ok('POST','/guidance/trials/'+t1.id+'/continue',{goal:'能在英语面试里讲清一个项目',doneWhen:'不看稿讲完一个项目'},{idem:'rv-cont-0002'});
 await h.drain();
 let P=await h.ok('GET','/guidance/'+c1.plan.id);
 eq([P.plan.goal,P.plan.doneWhen,P.plan.fromTrial.goal,P.plan.fromTrial.note],['能在英语面试里讲清一个项目','不看稿讲完一个项目','我想练英语面试，开口容易卡','已经会讲项目，怕被追问'],'the confirmed goal and done signal; the try kept as it was');
 const lead=P.steps[0];
 eq([lead.state,lead.attempts.length,lead.attempts[0].feedback.map(f=>[f.by,f.result])],['needs_revision',1,[['model_review','needs_revision']]],'the try and its review carried over: the step needs revision');
 eq(lead.attempts[0].feedback[0].findings[0].quote,'我做了一个系统','with the review\'s finding');
 ok(calls.some(x=>x.name==='guide_steps'&&String(x.input.person_note??'').includes('怕被追问')&&x.input.task.goal==='能在英语面试里讲清一个项目'),'the person\'s note reaches step generation, marked as data');
 // a try the AI passed: the step is done and the plan goes on from the next one
 const t2=(await h.ok('POST','/guidance/trials',{goal:'想学会做个人作品集'},{idem:'rv-trial-0003'})).trial;await h.drain();
 reviewReply=PASS;await h.ok('POST','/guidance/trials/'+t2.id+'/try',{fields:{项目两句话:'我负责校园二手平台的后端，两周内把下单时间从 3 分钟降到 40 秒。'}});await h.drain();
 const c2=await h.ok('POST','/guidance/trials/'+t2.id+'/continue',{},{idem:'rv-cont-0003'});await h.drain();
 P=await h.ok('GET','/guidance/'+c2.plan.id);
 eq([P.steps[0].state,P.steps[0].completion?.by,P.plan.currentStepId],['completed','artifact_check',P.steps[1].id],'passed in the try: done, and the generated steps follow');
 // ——— plan changes ———
 const p=(await h.ok('POST','/guidance',{title:'作品集',generate:false},{idem:'rv-goal-0002'})).plan.id;
 for(const i of ['写案例一','写案例二','写案例三'])await h.ok('POST',`/guidance/${p}/steps`,{instruction:i,fields:['正文'],doneWhen:i+'，写清背景和结果'});
 P=await h.ok('GET','/guidance/'+p);const [a,b,c]=P.steps.map(x=>x.id);eq(P.plan.currentStepId,a,'the first step is current');
 const mv=(await h.ok('POST',`/guidance/${p}/plan-changes`,{order:[b,a,c]})).change;
 await h.ok('POST',`/guidance/${p}/plan-changes/${mv.id}/apply`,{},{idem:'rv-apply-0001'});
 P=await h.ok('GET','/guidance/'+p);
 eq([P.steps.map(x=>x.id),P.plan.currentStepId],[[b,a,c],b],'a new order decides the current step while it has not started');
 const td=await h.ok('GET','/guidance/today');eq([td.primary,...td.alternatives].find(x=>x?.planId===p)?.stepId,b,'and today offers it');
 const vc=verOf(c);
 const sk=(await h.ok('POST',`/guidance/${p}/plan-changes`,{order:[a,b,c],skip:[{stepId:c,reason:'这个案例不再需要'},{stepId:c,reason:'这个案例不再需要'}]})).change;
 eq(sk.diff.filter(d=>d.kind==='skip').length,1,'a step named twice to skip is one change');
 await h.ok('POST',`/guidance/${p}/plan-changes/${sk.id}/apply`,{},{idem:'rv-apply-0002'});
 P=await h.ok('GET','/guidance/'+p);
 eq(P.plan.skipped.filter(x=>x.stepId===c).length,1,'and skipped once');
 eq(verOf(c),vc+1,'the step that stayed in place changed only by being skipped');
 // ——— today (another account, its own goals) ———
 const T=(m,u,body,o={})=>h.ok(m,u,body,{owner:'d4r-t',...o});
 const ga=(await T('POST','/guidance',{title:'考研复试',generate:false},{idem:'rv-t-0001'})).plan.id;
 await T('POST',`/guidance/${ga}/steps`,{instruction:'写出研究兴趣的一段话',fields:['研究兴趣'],doneWhen:'一段话，说清问题和原因'});
 await T('POST',`/guidance/${ga}/steps`,{instruction:'整理三篇读过的论文',fields:['论文一','论文二','论文三'],doneWhen:'每篇一句话结论'});
 const GA=await T('GET','/guidance/'+ga);
 await T('POST',`/guidance/${ga}/steps/${GA.steps[0].id}/block`,{type:'external_wait',note:'等导师回复选题'});
 let d=await T('GET','/guidance/today');
 eq([d.waiting.map(w=>w.stepId),d.primary?.stepId],[[GA.steps[0].id],GA.steps[1].id],'the waiting step keeps its place and its goal offers another open step');
 await T('POST',`/guidance/${ga}/steps/${GA.steps[1].id}/start`,{});
 eq((await T('GET','/guidance/'+ga)).plan.currentStepId,GA.steps[1].id,'starting the offered step makes it the one the plan opens on');
 ok(d.primary.why.includes('等导师回复选题')&&d.primary.why.includes('写出研究兴趣'),'saying what the first one waits for');
 // days away count from the latest activity on any goal
 const gb=(await T('POST','/guidance',{title:'口语',generate:false},{idem:'rv-t-0002'})).plan.id;
 await T('POST',`/guidance/${gb}/steps`,{instruction:'录一段自我介绍',fields:['文字稿','时长'],doneWhen:'一分钟内讲完'});
 const sb=(await T('GET','/guidance/'+gb)).steps[0].id;
 await T('POST',`/guidance/${gb}/attempts`,{stepId:sb,fields:{文字稿:'大家好，我叫小林',时长:''}});
 t+=10*86_400_000;
 eq((await T('GET','/guidance/today')).primary.resume?.days,10,'ten days with nothing done: it says so');
 await T('POST',`/guidance/${gb}/attempts`,{stepId:sb,fields:{文字稿:'大家好，我叫小林，做过两年运营',时长:''}});
 d=await T('GET','/guidance/today');
 eq([d.primary.planId,d.primary.resume],[gb,null],'something done today: not "ten days away"');
 // a goal whose method stopped says so (guide-logic)
 const base={planTitle:'x',planUpdatedAt:'2026-11-01T00:00:00.000Z',instruction:'做一步',doneWhen:'',fields:['f'],blockType:null,blockNote:null,parallelFor:null};
 const r=pickToday([{...base,planId:'p1',stepId:'s1',state:'not_started',stopped:'这个方法安装已暂停或移除：用它的步骤暂时不能提交。可以自述完成或跳过。'},{...base,planId:'p2',stepId:'s2',state:'in_progress',stopped:null}],'2026-11-14T00:00:00.000Z',null,'2026-11-13T00:00:00.000Z');
 eq([r.primary.planId,r.stopped.map(x=>[x.planId,x.reason.startsWith('这个方法安装已暂停')]),r.primary.resume],['p2',[['p1',true]],null],'a stopped goal is listed with why, not offered; one day away is not mentioned');
 // ——— a try is kept 7 days, then deleted ———
 const t3=(await h.ok('POST','/guidance/trials',{goal:'想试试写周报'},{idem:'rv-trial-0004'})).trial;
 const drafted=calls.filter(x=>x.name==='guide_steps').length;
 t+=8*86_400_000;await h.drain();
 eq(calls.filter(x=>x.name==='guide_steps').length,drafted,'an expired try is not drafted');
 eq((await h.ok('GET','/guidance/trials')).trials,[],'nor offered');
 eq(code(await h.http('GET','/guidance/trials/'+t3.id)),'NOT_FOUND','and is deleted');
 eq((await h.ok('GET','/guidance/trials/'+t1.id)).trial.state,'continued','a try that became a goal stays with it');
 eq(count('guidance_trial',false),3,'three tries remain, the continued ones: the expired one is gone from the database');
 eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ops WHERE instr(response,?)>0').get(t3.id).n),0,'and so are the stored answers that repeated it');
 eq((await h.ok('GET','/account/export')).records.some(r=>r.id===t3.id),false,'the account export does not have it');
 // the driver tick deletes expired tries of every account, also when nobody lists them
 const tb=(await h.ok('POST','/guidance/trials',{goal:'想把周报写短'},{idem:'rv-trial-0005',owner:'d4r-x'})).trial;
 t+=8*86_400_000;await h.tick();
 eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE id=?').get(tb.id).n),0,'the tick deletes an expired try nobody looked at again');
 // a try being prepared or reviewed when the account was exported is stopped by the import, not stuck
 const I=(m,u,body,o={})=>h.ok(m,u,body,{owner:'d4r-i',...o});
 await I('PUT','/settings/budget',{version:0,config:budget});
 const ti=(await I('POST','/guidance/trials',{goal:'想练习写摘要'},{idem:'rv-imp-0001'})).trial;
 const exp=await I('GET','/account/export');eq(exp.records.find(r=>r.id===ti.id).state,'drafting','(exported while being prepared)');
 const dp=await I('GET','/account/deletion-preview');await I('POST','/account/delete',{phrase:dp.phrase});
 await I('POST','/account/import',{confirm:true,export:exp});
 const ti2=(await I('GET','/guidance/trials/'+ti.id)).trial;
 eq([ti2.state,ti2.origin,!!ti2.action,ti2.jobId],['ready','template',true,null],'after the import it can be tried with the fixed first action');
 console.log(JSON.stringify({passed:true,checks,modelCalls:calls.length,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
