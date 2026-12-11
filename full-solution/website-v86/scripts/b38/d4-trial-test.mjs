// v3 D4 个人行动指导 (2026-11-14): 试一次指导 (G01/G02, G-T01). One sentence gives one action at once and a place to try
// it, with immediate feedback; nothing lasting is made (no matter, plan or reminder) until 继续这个目标, which makes a plan
// whose first step is this action and keeps the try and its feedback on it. Without AI the action is a fixed first
// step and only the program checks; with (synthetic) AI the action comes from the S05 step call and a review against the
// action's own done signal follows (S06). Expired tries cannot be continued; another account sees nothing.
// In-memory database, synthetic clock and model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-14T06:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'d4-a',clock});
const code=x=>x.body?.error?.code;
const count=kind=>Number(h.sql.prepare('SELECT COUNT(*) n FROM u_records WHERE kind=?').get(kind).n);
const calls=[];let reviewReply=null;
const caller=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);calls.push({name,input});
 if(name==='guide_steps')return reply({steps:[
  {action:'继续学习',why:'多学',inputs:[],artifact:'无',fields:['x'],done_when:'学完',exit_when:'无',kind:'prepare'},
  {action:'用两句话讲清楚你做过的一个项目：做了什么、结果怎样',why:'面试最常从项目开始问',inputs:[],artifact:'两句话的项目介绍',fields:['项目两句话'],done_when:'两句话里有你的角色、动作和一个可核实的结果',exit_when:'想不出项目时，先写最近做过的一件事',kind:'try'}]});
 if(name==='guide_review')return reply(reviewReply);
 throw new Error('unexpected model call '+name);};
const budget={version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-14'}]};
try{
 // ——— without AI ———
 const before={case:count('case'),plan:count('guidance_plan'),reminder:count('reminder')};
 eq(code(await h.http('POST','/guidance/trials',{goal:'练'},{idem:'tr-short-001'})),'VALIDATION_FAILED','one sentence of at least two characters');
 eq(code(await h.http('POST','/guidance/trials',{goal:'我想把英语说好'})),'VALIDATION_FAILED','starting needs an idempotency key');
 const t1=(await h.ok('POST','/guidance/trials',{goal:'我想把英语说好'},{idem:'tr-start-0001'})).trial;
 eq((await h.ok('POST','/guidance/trials',{goal:'我想把英语说好'},{idem:'tr-start-0001'})).trial.id,t1.id,'same key → the same try');
 eq([t1.state,t1.origin,t1.action.fields],['ready','template',['已经能做到的','最卡的一处']],'without AI: a fixed first action, ready at once');
 ok(t1.error&&t1.error.includes('AI'),'and it says why');
 eq({case:count('case'),plan:count('guidance_plan'),reminder:count('reminder')},before,'a try makes no matter, plan or reminder');
 let r=(await h.ok('POST','/guidance/trials/'+t1.id+'/try',{fields:{'已经能做到的':'能读懂邮件',最卡的一处:''}})).trial;
 eq([r.feedback.by,r.feedback.result,r.feedback.missing],['machine_rule','needs_revision',['最卡的一处']],'the program check says what is missing');
 r=(await h.ok('POST','/guidance/trials/'+t1.id+'/try',{fields:{'已经能做到的':'能读懂工作邮件',最卡的一处:'开会时想发言但组织不好句子',extra:'不在动作里的字段'}})).trial;
 eq([r.state,r.feedback.result,r.submission.n,Object.keys(r.submission.fields)],['reviewed','pass',2,['已经能做到的','最卡的一处']],'a later try replaces the earlier one; only the action\'s fields are kept');
 ok(r.feedback.notes.some(n=>n.includes('AI')),'without AI the feedback says only the program checked');
 eq((await h.ok('GET','/guidance/trials')).trials.map(x=>x.id),[t1.id],'an unfinished try can be picked up again');
 // ——— continue: a plan from this action, with the try kept ———
 eq(code(await h.http('POST','/guidance/trials/'+t1.id+'/continue',{})),'VALIDATION_FAILED','continuing needs an idempotency key');
 const c1=await h.ok('POST','/guidance/trials/'+t1.id+'/continue',{},{idem:'tr-cont-0001'});
 eq((await h.ok('POST','/guidance/trials/'+t1.id+'/continue',{},{idem:'tr-cont-0001'})).plan.id,c1.plan.id,'same key → the same plan');
 const P=await h.ok('GET','/guidance/'+c1.plan.id);
 eq([P.steps.length,P.steps[0].instruction,P.plan.currentStepId],[1,'用两三句话写下：你想做到的事里，现在已经能做到的一部分，和最卡的一处。',P.steps[0].id],'the plan\'s first step is the try\'s action');
 eq(P.plan.fromTrial.submission,{'已经能做到的':'能读懂工作邮件',最卡的一处:'开会时想发言但组织不好句子'},'what was written in the try is kept on the plan');
 eq([P.plan.fromTrial.feedback.result,P.plan.goal],['pass','我想把英语说好'],'with its feedback and the goal');
 const T=(await h.ok('GET','/guidance/trials/'+t1.id)).trial;eq([T.state,T.planId],['continued',c1.plan.id],'the try points at its plan');
 eq(code(await h.http('POST','/guidance/trials/'+t1.id+'/try',{fields:{}})),'STATE_CONFLICT','a continued try takes no more tries');
 eq(code(await h.http('POST','/guidance/trials/'+t1.id+'/continue',{},{idem:'tr-cont-0002'})),'STATE_CONFLICT','nor a second plan');
 eq((await h.ok('GET','/guidance/trials')).trials,[],'and is no longer offered to pick up');
 // ——— expiry ———
 const t2=(await h.ok('POST','/guidance/trials',{goal:'想学会做个人作品集'},{idem:'tr-start-0002'})).trial;
 t+=8*86_400_000;
 eq((await h.ok('GET','/guidance/trials/'+t2.id)).trial.expired,true,'after 7 days a try has expired');
 eq(code(await h.http('POST','/guidance/trials/'+t2.id+'/continue',{},{idem:'tr-cont-0003'})),'STATE_CONFLICT','and cannot be continued');
 eq(code(await h.http('POST','/guidance/trials/'+t2.id+'/try',{fields:{}})),'STATE_CONFLICT','nor tried');
 // ——— another account ———
 eq(code(await h.http('GET','/guidance/trials/'+t1.id,undefined,{owner:'d4-b'})),'NOT_FOUND','another account cannot see a try');
 eq((await h.ok('GET','/guidance/trials',undefined,{owner:'d4-b'})).trials,[],'nor list it');
 // ——— with (synthetic) AI ———
 h.setDeps({caller});await h.ok('PUT','/settings/budget',{version:0,config:budget});
 const t3=(await h.ok('POST','/guidance/trials',{goal:'我想练英语面试，开口容易卡',note:'已经会讲项目，怕被追问'},{idem:'tr-start-0003'})).trial;
 eq([t3.state,t3.action],['drafting',null],'with AI the action is prepared in the background');
 eq(code(await h.http('POST','/guidance/trials/'+t3.id+'/try',{fields:{}})),'STATE_CONFLICT','nothing can be handed in before it is ready');
 await h.drain();
 let r3=(await h.ok('GET','/guidance/trials/'+t3.id)).trial;if(process.env.D4_DEBUG)console.error('T3',JSON.stringify({error:r3.error,calls:calls.map(x=>x.name)}));
 eq([r3.state,r3.origin,r3.action.action],['ready','model','用两句话讲清楚你做过的一个项目：做了什么、结果怎样'],'the model\'s first try-step, not a vague one');
 ok(calls.some(x=>x.name==='guide_steps'&&x.input.note.includes('已经会讲项目')),'the person\'s note reaches the model, marked as data');
 reviewReply={issues:[{criterion_id:'done_when',location:'项目两句话',quote:'我做了一个系统',problem:'没有说你的角色和结果',suggestion:'加一句：你负责什么，带来了什么可核实的变化'}],levels:[{criterion_id:'done_when',level:1}],state:'needs_revision',basis:'缺角色和结果'};
 r3=(await h.ok('POST','/guidance/trials/'+t3.id+'/try',{fields:{项目两句话:'我做了一个系统，大家都说好用。'}})).trial;
 eq([r3.state,r3.feedback.by],['reviewing','machine_rule'],'the program check at once, the AI review after');
 await h.drain();
 r3=(await h.ok('GET','/guidance/trials/'+t3.id)).trial;
 eq([r3.state,r3.feedback.by,r3.feedback.result],['reviewed','model_review','needs_revision'],'the review against the action\'s done signal');
 eq(r3.feedback.findings[0].quote,'我做了一个系统','it quotes what was actually written');
 const c3=await h.ok('POST','/guidance/trials/'+t3.id+'/continue',{},{idem:'tr-cont-0004'});
 await h.drain();
 const P3=await h.ok('GET','/guidance/'+c3.plan.id);
 eq(P3.steps[0].instruction,'用两句话讲清楚你做过的一个项目：做了什么、结果怎样','continuing starts the plan from the model\'s action');
 ok(P3.steps.length>1,'and with AI connected the rest of the plan is generated after it');
 console.log(JSON.stringify({passed:true,checks,modelCalls:calls.length,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
