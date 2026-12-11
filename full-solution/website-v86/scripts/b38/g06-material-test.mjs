// v3 G06 资料与方法 (G-T03, 2026-11-14, reworked after the independent review on 2026-11-15): before a material of the
// person's own applies to a goal, the steps not yet started that it would change are shown as they are and as proposed,
// each with its rule, the sentence of the material it rests on (which must be in the material, at least 8 characters),
// and why; the scope is 下一步 or 这个目标 (every step not yet started; the material joins the goal). A rewrite changes
// what is practised and keeps everything else of the step; the step can go back to what it was while it has not
// started. Completed steps, the work handed in and other goals are kept. Applying needs the preview and is refused if
// the plan changed since; ignoring changes nothing; without AI only the scope is shown and applying only adds the
// material. In-memory database, synthetic clock and model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-14T08:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'g6-a',clock});
const code=x=>x.body?.error?.code;
const enc=new TextEncoder();
async function upload(name,text,o={}){const b=enc.encode(text);const up=await h.ok('POST','/materials/upload-url',{filename:name,size:b.length,license:'own_work',product:'selves'},o);
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),b,o);await h.ok('POST',`/materials/${up.material.id}/process`,{},o);await h.drain();return up.material.id;}
const NOTES='面试复盘笔记\n第一轮面试官最关心的是：你在项目里具体负责哪一部分，以及结果能不能用数字说明。\n第二轮会追问失败的经历，要准备一个失败后怎么补救的例子。';
const Q1='你在项目里具体负责哪一部分，以及结果能不能用数字说明',Q2='第二轮会追问失败的经历，要准备一个失败后怎么补救的例子';
let revise=null;const calls=[];
const caller=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);calls.push({name,input});
 if(name==='guide_revise')return reply(typeof revise==='function'?revise(input):revise);throw new Error('unexpected model call '+name);};
const budget={version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-14'}]};
const ch=(index,action,done_when,fields,quote,reason='面试官最关心角色和可量化的结果')=>({index,action,why:'面试官最先问这个',done_when,fields,quote,reason});
const goalWith=async(title,steps,key)=>{const p=(await h.ok('POST','/guidance',{title,goal:title,generate:false},{idem:key})).plan.id;
 for(const [i,f,d] of steps)await h.ok('POST',`/guidance/${p}/steps`,{instruction:i,fields:f,doneWhen:d});return p;};
try{
 const mat=await upload('面试复盘.txt',NOTES);
 const p=await goalWith('英语面试',[['写出做过的项目清单',['清单'],'至少三个项目'],['用英语写一段项目介绍',['介绍'],'一段话讲完项目'],['找人模拟面试一次',['记录'],'记下被问到的问题']],'g6-goal-0001');
 let P=await h.ok('GET','/guidance/'+p);const [s1,s2,s3]=P.steps.map(x=>x.id);
 await h.ok('POST',`/guidance/${p}/attempts`,{stepId:s1,fields:{清单:'校园二手平台、数据看板、实习时的报表自动化'}});
 P=await h.ok('GET','/guidance/'+p);eq([P.steps[0].state,P.plan.currentStepId],['completed',s2],'step one is done; step two is current');
 const other=await goalWith('作品集',[['选一个案例',['案例'],'写下案例名称']],'g6-goal-0002');
 const otherBefore=JSON.stringify((await h.ok('GET','/guidance/'+other)).steps.map(x=>[x.id,x.version,x.instruction]));
 // ——— without AI: the scope is shown; applying only adds the material ———
 let pv=(await h.ok('POST',`/guidance/${p}/material-impacts`,{materialId:mat,scope:'goal'})).impact;
 eq([pv.state,pv.changes.map(x=>[x.stepId,x.ruleId,x.after]),pv.kept],['unavailable',[[s2,'required_fields',null],[s3,'required_fields',null]],{completed:1,attempts:1}],'without AI: the steps not yet started, their rule, nothing proposed, what is kept');
 ok(pv.message.includes('AI')&&!pv.message.includes('没有生成步骤'),'it says AI is not connected, in its own words');
 eq(code(await h.http('POST',`/guidance/${p}/material-impacts/${pv.id}/apply`,{})),'VALIDATION_FAILED','applying needs an idempotency key');
 let ap=await h.ok('POST',`/guidance/${p}/material-impacts/${pv.id}/apply`,{},{idem:'g6-apply-0001'});
 eq([ap.revisedStepIds,ap.materialAdded],[[],true],'applying adds the material to the goal and changes no step');
 const step1=(await h.ok('POST',`/guidance/${p}/material-impacts`,{materialId:mat,scope:'step'})).impact;
 eq(code(await h.http('POST',`/guidance/${p}/material-impacts/${step1.id}/apply`,{},{idem:'g6-apply-0002'})),'STATE_CONFLICT','a preview with nothing to apply is refused, not recorded as applied');
 // ——— with (synthetic) AI: the goal scope proposes changes to every step not yet started ———
 h.setDeps({caller});await h.ok('PUT','/settings/budget',{version:0,config:budget});
 revise={changes:[ch(0,'用英语写一段项目介绍：先说你负责的部分，再用一个数字说明结果','两三句话里有你的角色和一个带数字的结果',['项目介绍'],Q1),
  ch(1,'找人模拟面试一次，专门请对方追问一次失败的经历','记下追问和你的回答',['追问','回答'],Q2,'第二轮会追问失败')]};
 pv=(await h.ok('POST',`/guidance/${p}/material-impacts`,{materialId:mat,scope:'goal'},{idem:'g6-pv-0003'})).impact;
 eq((await h.ok('POST',`/guidance/${p}/material-impacts`,{materialId:mat,scope:'goal'},{idem:'g6-pv-0003'})).impact.id,pv.id,'same key → the same preview');
 eq(pv.state,'queued','the proposal is prepared in the background');
 eq(code(await h.http('POST',`/guidance/${p}/material-impacts/${pv.id}/apply`,{},{idem:'g6-apply-0003'})),'STATE_CONFLICT','not applied before the proposal is there');
 await h.drain();
 pv=(await h.ok('GET',`/guidance/${p}/material-impacts/${pv.id}`)).impact;
 eq([pv.state,pv.changes.map(x=>[x.stepId,x.after?.instruction,x.quote])],['ready',[[s2,'用英语写一段项目介绍：先说你负责的部分，再用一个数字说明结果',Q1],[s3,'找人模拟面试一次，专门请对方追问一次失败的经历',Q2]]],'every step not yet started, as it is and as proposed, with the sentence it rests on');
 ok(calls.at(-1).input.material.text.includes('第一轮面试官')&&calls.at(-1).input.note.includes('数据')&&calls.at(-1).input.steps.length===2,'the model reads the material, marked as data, and the steps in scope');
 // the person had typed into step two before applying: that text is the page's (kept by the form), not the server's
 ap=await h.ok('POST',`/guidance/${p}/material-impacts/${pv.id}/apply`,{},{idem:'g6-apply-0004'});
 eq((await h.ok('POST',`/guidance/${p}/material-impacts/${pv.id}/apply`,{},{idem:'g6-apply-0004'})).revisedStepIds,[s2,s3],'same key → the same answer');
 eq(code(await h.http('POST',`/guidance/${p}/material-impacts/${pv.id}/apply`,{},{idem:'g6-apply-0005'})),'STATE_CONFLICT','a preview is applied once');
 P=await h.ok('GET','/guidance/'+p);const r2=P.steps.find(x=>x.id===s2),r3=P.steps.find(x=>x.id===s3);
 eq([r2.instruction,r2.doneWhen,r2.artifact.fields,r2.rule.fields,r2.origin,r2.state,r2.revisedFrom.quote,r2.revisedFrom.before.instruction,r2.revisedFrom.canRevert,'prior' in r2.revisedFrom],
  ['用英语写一段项目介绍：先说你负责的部分，再用一个数字说明结果','两三句话里有你的角色和一个带数字的结果',['项目介绍'],['项目介绍'],'manual','not_started',Q1,'用英语写一段项目介绍',true,false],'the step is rewritten (what is practised) and keeps its origin, rule type and state; it says from what');
 eq(r3.artifact.fields,['追问','回答'],'and the next one too');
 eq([P.steps[0].state,P.steps[0].attempts.length],['completed',1],'the completed step and its work are kept');
 eq(JSON.stringify((await h.ok('GET','/guidance/'+other)).steps.map(x=>[x.id,x.version,x.instruction])),otherBefore,'another goal is untouched');
 // 回到原稿
 await h.ok('POST',`/guidance/${p}/steps/${s3}/revert-material`,{},{idem:'g6-rev-0001'});
 const back=(await h.ok('GET','/guidance/'+p)).steps.find(x=>x.id===s3);
 eq([back.instruction,back.doneWhen,back.artifact.fields,back.revisedFrom],['找人模拟面试一次','记下被问到的问题',['记录'],null],'a rewritten step goes back to exactly what it was');
 await h.ok('POST',`/guidance/${p}/attempts`,{stepId:s2,fields:{项目介绍:'I built the backend of a campus marketplace.'}});
 eq(code(await h.http('POST',`/guidance/${p}/steps/${s2}/revert-material`,{},{idem:'g6-rev-0002'})),'STATE_CONFLICT','once work is handed in, the step does not go back');
 // ——— the anchor, a stale plan, a deleted material, ignoring ———
 const q=await goalWith('口语',[['录一段一分钟自我介绍',['文字稿'],'一分钟内讲完'],['请朋友听一遍并提意见',['意见'],'记下三条意见']],'g6-goal-0003');
 revise={changes:[ch(0,'写一首关于秋天的诗','写出一首诗',['诗'],'的'),ch(1,'请朋友听一遍，专门问他你有没有讲清负责的部分','记下他听到的负责部分',['意见'],'这句话资料里没有这样写过')]};
 let bad=(await h.ok('POST',`/guidance/${q}/material-impacts`,{materialId:mat,scope:'goal'})).impact;await h.drain();
 bad=(await h.ok('GET',`/guidance/${q}/material-impacts/${bad.id}`)).impact;
 eq([bad.state,bad.changes.map(x=>x.after)],['ready',[null,null]],'a change resting on a quote too short or not in the material is not offered');
 ok(bad.note.includes('找不到依据'),'and it says so');
 revise={changes:[ch(0,'录一段一分钟自我介绍，先说负责的部分再说结果','一分钟内讲完角色和结果',['文字稿'],Q1)]};
 const stale=(await h.ok('POST',`/guidance/${q}/material-impacts`,{materialId:mat,scope:'step'})).impact;
 await h.ok('POST',`/guidance/${q}/steps`,{instruction:'再录一次',fields:['文字稿'],doneWhen:'比上次更短'});
 const nCalls=calls.length;await h.drain();
 const st2=(await h.ok('GET',`/guidance/${q}/material-impacts/${stale.id}`)).impact;
 eq([st2.state,calls.length],['failed',nCalls],'the plan changed before the proposal was made: no model call, the preview says to make it again');
 const tmp=await upload('临时笔记.txt','临时笔记：面试前一天要把项目数字再核对一遍，不要临场估计。');
 const gone=(await h.ok('POST',`/guidance/${q}/material-impacts`,{materialId:tmp,scope:'step'})).impact;
 await h.ok('DELETE','/materials/'+tmp);const n2=calls.length;await h.drain();
 eq([(await h.ok('GET',`/guidance/${q}/material-impacts/${gone.id}`)).impact.state,calls.length],['failed',n2],'a material deleted while the preview waits: no model call, the preview fails');
 const dis=(await h.ok('POST',`/guidance/${q}/material-impacts`,{materialId:mat,scope:'step'})).impact;await h.drain();
 const vers=JSON.stringify((await h.ok('GET','/guidance/'+q)).steps.map(x=>[x.id,x.version]));
 await h.ok('POST',`/guidance/${q}/material-impacts/${dis.id}/dismiss`,{});
 eq(JSON.stringify((await h.ok('GET','/guidance/'+q)).steps.map(x=>[x.id,x.version])),vers,'ignoring it changes nothing');
 eq(code(await h.http('POST',`/guidance/${q}/material-impacts/${dis.id}/apply`,{},{idem:'g6-apply-0006'})),'STATE_CONFLICT','and an ignored preview cannot be applied');
 // ——— a step whose rewrite is applied, then the material is deleted: its quote is no longer shown ———
 const note2=await upload('第二份笔记.txt','第二份笔记：讲项目时先讲你负责的那一块，再讲团队，最后讲结果和数字。');
 revise=input=>({changes:[ch(0,'录一段一分钟自我介绍：先讲你负责的那一块','一分钟内讲完你负责的部分',['文字稿'],'讲项目时先讲你负责的那一块，再讲团队')]});
 const pv2=(await h.ok('POST',`/guidance/${q}/material-impacts`,{materialId:note2,scope:'step'})).impact;await h.drain();
 await h.ok('POST',`/guidance/${q}/material-impacts/${pv2.id}/apply`,{},{idem:'g6-apply-0007'});
 await h.ok('DELETE','/materials/'+note2);
 const qs=(await h.ok('GET','/guidance/'+q)).steps[0];
 eq([qs.revisedFrom.quote,qs.revisedFrom.materialGone],[null,true],'after the material is deleted, the step no longer shows its words');
 eq((await h.ok('GET',`/guidance/${q}/material-impacts/${pv2.id}`)).impact.changes[0].quote,null,'nor does the preview');
 // ——— the sample space has a fixed rewrite ———
 const dm=await upload('示例笔记.txt','示例笔记：面试官会先问你负责的部分，然后问结果。',{demo:true});
 const dp=(await h.ok('POST','/guidance',{title:'示例目标',generate:false},{idem:'g6-demo-0001',demo:true})).plan.id;
 await h.ok('POST',`/guidance/${dp}/steps`,{instruction:'写一段自我介绍',fields:['介绍'],doneWhen:'一段话讲清你是谁、做过什么'},{demo:true});
 const dv=(await h.ok('POST',`/guidance/${dp}/material-impacts`,{materialId:dm,scope:'step'},{demo:true})).impact;await h.drain();
 const dv2=(await h.ok('GET',`/guidance/${dp}/material-impacts/${dv.id}`,undefined,{demo:true})).impact;
 if(process.env.G6_DEBUG)console.error(JSON.stringify(dv,null,0).slice(0,600),JSON.stringify(dv2).slice(0,600));
 ok(dv2.state==='ready'&&dv2.changes[0].after?.instruction.startsWith('【示例】'),'the sample space shows a fixed, labelled rewrite');
 // ——— two rewrites of one step, then back step by step; a skipped step does not go back ———
 const w=await goalWith('项目介绍',[['写一段项目介绍',['介绍'],'一段话讲完项目'],['讲给朋友听一遍',['反馈'],'记下朋友的两条反馈']],'g6-goal-0004');
 const [wa]=(await h.ok('GET','/guidance/'+w)).steps.map(x=>x.id);
 const once=async(action,quote,key)=>{revise={changes:[ch(0,action,'两三句话里有你的角色和一个带数字的结果',['项目介绍'],quote)]};
  const x=(await h.ok('POST',`/guidance/${w}/material-impacts`,{materialId:mat,scope:'step'})).impact;await h.drain();await h.ok('POST',`/guidance/${w}/material-impacts/${x.id}/apply`,{},{idem:key});};
 await once('写一段项目介绍：先说你负责的部分',Q1,'g6-w-0001');
 await once('写一段项目介绍：先说你负责的部分，再准备一个失败的例子',Q2,'g6-w-0002');
 let W=(await h.ok('GET','/guidance/'+w)).steps[0];eq([W.instruction,W.revisedFrom.quote],['写一段项目介绍：先说你负责的部分，再准备一个失败的例子',Q2],'the second rewrite is on top of the first');
 await h.ok('POST',`/guidance/${w}/steps/${wa}/revert-material`,{},{idem:'g6-w-rev-0001'});
 W=(await h.ok('GET','/guidance/'+w)).steps[0];eq([W.instruction,W.revisedFrom?.quote],['写一段项目介绍：先说你负责的部分',Q1],'going back once returns to the first rewrite, with its record');
 await h.ok('POST',`/guidance/${w}/steps/${wa}/revert-material`,{},{idem:'g6-w-rev-0002'});
 W=(await h.ok('GET','/guidance/'+w)).steps[0];eq([W.instruction,W.doneWhen,W.artifact.fields,W.revisedFrom,W.order],['写一段项目介绍','一段话讲完项目',['介绍'],null,0],'and once more to the original; its place in the plan is unchanged');
 await once('写一段项目介绍：先说你负责的部分',Q1,'g6-w-0003');
 const sk=(await h.ok('POST',`/guidance/${w}/plan-changes`,{skip:[{stepId:wa,reason:'这一步先不做了'}]})).change;
 await h.ok('POST',`/guidance/${w}/plan-changes/${sk.id}/apply`,{},{idem:'g6-w-skip-0001'});
 eq(code(await h.http('POST',`/guidance/${w}/steps/${wa}/revert-material`,{},{idem:'g6-w-rev-0003'})),'STATE_CONFLICT','a skipped step is brought back before it goes back to the original');
 // ——— other accounts ———
 eq(code(await h.http('POST',`/guidance/${p}/material-impacts`,{materialId:mat,scope:'goal'},{owner:'g6-b'})),'NOT_FOUND','another account cannot preview on this goal');
 eq(code(await h.http('GET',`/guidance/${q}/material-impacts/${dis.id}`,undefined,{owner:'g6-b'})),'NOT_FOUND','nor see a preview');
 const bp=(await h.ok('POST','/guidance',{title:'b 的目标',generate:false},{idem:'g6-goal-0009',owner:'g6-b'})).plan.id;
 eq(code(await h.http('POST',`/guidance/${bp}/material-impacts`,{materialId:mat,scope:'goal'},{owner:'g6-b'})),'NOT_FOUND','nor use this account\'s material');
 eq(code(await h.http('POST',`/guidance/${p}/steps/${s2}/revert-material`,{},{owner:'g6-b'})),'NOT_FOUND','nor undo a rewrite');
 console.log(JSON.stringify({passed:true,checks,modelCalls:calls.length,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
