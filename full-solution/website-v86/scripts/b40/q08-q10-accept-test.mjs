// v3 acceptance Q08–Q10 (G-T01–G-T04), 2026-11-15, isolated test host with synthetic accounts, clock and model.
// Q08 首试再保存: one sentence gives a try with nothing lasting (no goal, plan, step or reminder, no background job); after
//   feedback, 继续 keeps what was written and its feedback and makes exactly one goal — also when the answer is lost after
//   the write, and when 继续 is pressed three times at once with different keys.
// Q09 漏做与三分钟: a draft from last time, two days with nothing recorded, three minutes today: a short version of the same
//   step built on the draft; the days are marked unknown (not "did not do"), nothing is written for them, and the old
//   draft stays usable and unchanged when the next version is handed in.
// Q10 换方法: a teacher's new method version and an interview note are previewed first (where it comes from, the old and
//   new actions); applying changes only what is not done yet; finished work, its feedback and the granted tools stay.
// G-T04: version 2 is handed in while version 1's review is still out; the late review lands on version 1 and changes
//   neither version 2 nor the step.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
import {lessonGuidance} from '../b39/lesson-fixture.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const DAY=86_400_000;let t=Date.parse('2026-11-15T01:00:00Z');const clock={now:()=>t};
const O='q8-owner';
const h=await createUnifiedHost({owner:O,clock});
const code=x=>x.body?.error?.code;
const kinds=()=>Object.fromEntries(h.sql.prepare('SELECT kind,COUNT(*) n FROM u_records WHERE owner=? GROUP BY kind').all(O).map(r=>[r.kind,Number(r.n)]));
const jobTable=h.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%job%'").all().map(r=>r.name).find(n=>/^u_?jobs?$/.test(n));
const jobs=()=>jobTable?Number(h.sql.prepare(`SELECT COUNT(*) n FROM ${jobTable}`).get().n):-1;
const diff=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>(a[k]??0)!==(b[k]??0)).map(k=>[k,(b[k]??0)-(a[k]??0)]));
const {commit}=await import('../../lib/server/unified/db.ts');
const ctx={db:h.db,owner:O,account:O,demo:false,lang:'zh',env:{},requestId:'t',now:clock.now};
const put=(kind,id,data,state='')=>commit(ctx,{create:[{kind,id,data,state}]});
const ver=(id,g)=>put('skill_version',id,{skillId:g.skill_id,version:g.version,guidance:g,contentHash:'h-'+id,publishedAt:new Date(t).toISOString(),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:g.changelog??'',system:false},'published');
const install=(id,versionId,g)=>put('skill_install',id,{skillId:g.skill_id,skillVersionId:versionId,purpose:'验收',dataScope:'none',planId:null,state:'active',grantedTools:['form','artifact_check'],installedAt:new Date(t).toISOString(),history:[]},'active');
/** the next write lands, then the connection fails before the answer */
function loseNextAnswer(){const batch=h.db.batch;const s={fired:false};h.db.batch=async ss=>{const out=await batch(ss);if(!s.fired&&ss.some(x=>/INSERT INTO u_ops/i.test(x.q??x.sql??''))){s.fired=true;h.db.batch=batch;throw new Error('connection reset after commit (synthetic)');}return out;};return s;}
const calls=[];
const caller=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);calls.push({name,input});
 if(name==='guide_review'){const text=String(input.submission?.explanation??'');
  return reply(text.includes('第一版')?{issues:[{criterion_id:'traceable',location:'explanation',quote:'删了一行重复的',problem:'没有写出原表行号',suggestion:'写出删掉的是原表第几行'}],levels:[{criterion_id:'traceable',level:1}],state:'needs_revision',basis:'说不出是哪一行'}
   :{issues:[],levels:[{criterion_id:'traceable',level:2}],state:'completed',basis:'写出了原表第 29 行和原因'});}
 if(name==='guide_revise')return reply({changes:[{index:0,action:'用英语讲一个项目：先说你负责的部分，再用一个数字说明结果',why:'面试官最先问这个',done_when:'两三句话里有你的角色和一个带数字的结果',fields:['项目介绍'],quote:'你在项目里具体负责哪一部分，以及结果能不能用数字说明',reason:'笔记里写了面试官最关心角色和数字'}]});
 throw new Error('unexpected model call '+name);};
const budget={version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-14'}]};
const report={};
try{
 // ═════ Q08 首试再保存 ═════
 const k0=kinds(),j0=jobs();
 const tr=(await h.ok('POST','/guidance/trials',{goal:'我想在英语面试里把项目讲清楚'},{idem:'q8-trial-0001'})).trial;
 const [f1,f2]=tr.action.fields;
 let r=(await h.ok('POST',`/guidance/trials/${tr.id}/try`,{fields:{[f1]:'能用英语读懂项目文档'}})).trial;
 eq(r.feedback.result,'needs_revision','the first try gets feedback at once');
 r=(await h.ok('POST',`/guidance/trials/${tr.id}/try`,{fields:{[f1]:'能用英语读懂项目文档',[f2]:'一开口讲项目结果就卡住'}})).trial;
 eq([r.state,r.feedback.result],['reviewed','pass'],'a concrete try passes the program check');
 eq(diff(k0,kinds()),{guidance_trial:1},'the try made nothing lasting: no goal, plan, step, reminder or notice — only the try itself');
 eq(jobs(),j0,'and queued no background work (no long plan is being made)');
 // continue while the answer is lost after the write
 const lost=loseNextAnswer();
 const c1=await h.http('POST',`/guidance/trials/${tr.id}/continue`,{},{idem:'q8-cont-0001'});
 eq(lost.fired,true,'the synthetic failure happened right after the plan was written');
 // the browser never sees c1 (as if lost in transit); the server itself finds the answer it stored with the write
 const c2=await h.ok('POST',`/guidance/trials/${tr.id}/continue`,{},{idem:'q8-cont-0001'});
 eq([c1.status,c1.body.data?.plan?.id],[200,c2.plan.id],'the server answers from what it stored with the write; the retry with the same key names the same plan');
 eq(diff(k0,kinds()).guidance_plan,1,'pressing again with the same key returns the plan already written: one goal');
 const P0Cases=()=>h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='case' AND id=?").get(O,c2.plan.caseId)?.n??0;
 eq(diff(k0,kinds()).case??0,1,'with exactly one matter (the goal\'s container), not two');
 eq(P0Cases(),1,'the one matter holds this plan');
 const P=await h.ok('GET','/guidance/'+c2.plan.id);
 eq(P.plan.fromTrial.submission,{[f1]:'能用英语读懂项目文档',[f2]:'一开口讲项目结果就卡住'},'the goal holds what was written in the try');
 eq([P.steps[0].instruction,P.steps[0].attempts.length,P.steps[0].attempts[0].fields,!!P.steps[0].attempts[0].fromTrial],[tr.action.action,1,{[f1]:'能用英语读懂项目文档',[f2]:'一开口讲项目结果就卡住'},true],'its first step is the try\'s action, with the try as version 1');
 eq(P.steps[0].attempts[0].feedback.map(f=>[f.by,f.result]),[['machine_rule','pass'],['model_review','unscored']],'and the try\'s feedback on it: the program check passed, no AI review (AI not connected), said as such');
 eq(kinds().reminder??0,0,'continuing sets no reminder by itself');
 // three presses at once with different keys: one goal
 const tr2=(await h.ok('POST','/guidance/trials',{goal:'我想学会做月度报表'},{idem:'q8-trial-0002'})).trial;
 await h.ok('POST',`/guidance/trials/${tr2.id}/try`,{fields:{[f1]:'会用透视表',[f2]:'不知道该放哪些指标'}});
 const plans0=kinds().guidance_plan;
 const three=await Promise.all(['q8-cont-0101','q8-cont-0102','q8-cont-0103'].map(k=>h.http('POST',`/guidance/trials/${tr2.id}/continue`,{},{idem:k})));
 eq(three.filter(x=>x.status===200).length,1,'three presses at the same moment with different keys: one is accepted');
 ok(three.filter(x=>x.status!==200).every(x=>['STATE_CONFLICT','VERSION_CONFLICT','CONFLICT'].includes(code(x))),'the others are refused as a conflict ('+three.map(x=>code(x)??x.status).join(',')+')');
 eq(kinds().guidance_plan-plans0,1,'and one goal is in the database');
 report.Q08={trialMadeOnly:'guidance_trial',lostAnswerFirstStatus:c1.status,threePresses:three.map(x=>code(x)??x.status)};

 // ═════ Q09 漏做与三分钟 ═════
 const g=(await h.ok('POST','/guidance',{title:'英语面试自我介绍',goal:'英语面试自我介绍',generate:false},{idem:'q9-goal-0001'})).plan.id;
 await h.ok('POST',`/guidance/${g}/steps`,{instruction:'写一段自我介绍：一句开头和一个项目例子',fields:['开头','例子'],doneWhen:'开头说清你是谁，例子里有你做的事和结果'});
 let G=await h.ok('GET','/guidance/'+g);const gs=G.steps.find(x=>x.instruction.startsWith('写一段自我介绍'));
 if(G.plan.currentStepId!==gs.id)await h.ok('POST',`/guidance/${g}/steps/${gs.id}/start`);
 const v1=(await h.ok('POST',`/guidance/${g}/attempts`,{stepId:gs.id,fields:{开头:'我是做数据分析的，三年经验。'}},{idem:'q9-at-0001'}));
 G=await h.ok('GET','/guidance/'+g);const v1Fields=G.steps.find(x=>x.id===gs.id).attempts[0].fields;
 eq([G.steps.find(x=>x.id===gs.id).state,v1Fields],['needs_revision',{开头:'我是做数据分析的，三年经验。'}],'last time: version 1, the example still missing');
 // other goals are quiet too: nothing at all happens for two days
 t+=2*DAY+3_600_000;
 const before9=JSON.stringify(h.sql.prepare('SELECT kind,id,version FROM u_records WHERE owner=? ORDER BY kind,id').all(O)),audit9=Number(h.sql.prepare('SELECT COUNT(*) n FROM u_audit WHERE owner=?').get(O).n);
 const d3=await h.ok('GET','/guidance/today?minutes=3');
 const p9=d3.primary;
 eq([p9.planId,p9.stepId,p9.doneWhen],[g,gs.id,'开头说清你是谁，例子里有你做的事和结果'],'three minutes: the same step and the same done signal');
 eq([p9.short.minutes,p9.short.field,p9.short.keepsVersion],[3,'例子',1],'a short version that builds on version 1 and starts from what it left empty');
 ok(p9.short.text.includes('第 1 版还在')&&p9.short.text.includes('「例子」'),'and says so: '+p9.short.text);
 eq([p9.resume.days,p9.resume.record],[2,'unknown'],'two days with nothing recorded are marked unknown');
 ok(p9.resume.note.includes('记为未知')&&p9.resume.note.includes('不算失败')&&!p9.resume.note.includes('没来'),'not "you did not come": '+p9.resume.note);
 eq(JSON.stringify(h.sql.prepare('SELECT kind,id,version FROM u_records WHERE owner=? ORDER BY kind,id').all(O)),before9,'nothing is written for the days without a record');
 eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_audit WHERE owner=?').get(O).n),audit9,'and asking for today records no activity');
 const dFull=await h.ok('GET','/guidance/today');
 eq([dFull.primary.short,dFull.primary.last.n],[null,1],'with full time: no short version, and version 1 is named as still there');
 // an AI-drafted version is not what the short version builds on: version 1 is still the person's own latest
 await h.ok('POST',`/guidance/${g}/attempts`,{stepId:gs.id,fields:{开头:'我是做数据分析的，三年经验。',例子:'（AI 写的）我主导了一个大型项目。'},aiDrafted:true},{idem:'q9-at-0002'});
 const dAi=(await h.ok('GET','/guidance/today?minutes=3')).primary;
 eq([dAi.state,dAi.short.keepsVersion,dAi.short.field,dAi.last.n],['awaiting_submission',1,'例子',1],'after an AI-drafted version 2: the short version still builds on the person\'s own version 1');
 // the person's own version 3 is handed in: version 1 stays as it was
 await h.ok('POST',`/guidance/${g}/attempts`,{stepId:gs.id,fields:{开头:'我是做数据分析的，三年经验。',例子:'我做过一个销售看板，把周报时间从半天降到十分钟。'}},{idem:'q9-at-0003'});
 G=await h.ok('GET','/guidance/'+g);const st9=G.steps.find(x=>x.id===gs.id);
 eq([st9.attempts.length,st9.attempts[0].fields,st9.attempts[2].n,st9.attempts[2].aiDrafted],[3,v1Fields,3,false],'version 3 is added; version 1 is unchanged and still readable');
 eq(st9.state,'completed','and the person\'s own version completes the step');
 // another account sees none of it
 eq([(await h.ok('GET','/guidance/today',undefined,{owner:'q8-other'})).primary,(await h.ok('GET','/guidance/today',undefined,{owner:'q8-other'})).goals],[null,0],'another account has no today step from these goals');
 eq(code(await h.http('GET','/guidance/'+g,undefined,{owner:'q8-other'})),'NOT_FOUND','and cannot open the goal or its versions');
 // when every field is filled, the short version starts from the field the feedback points at
 const {pickToday}=await import('../../lib/unified/guide-logic.ts');
 const it={planId:'p',planTitle:'x',planUpdatedAt:new Date(t).toISOString(),stepId:'s',instruction:'写',doneWhen:'写完',fields:['开头','例子'],state:'needs_revision',blockType:null,blockNote:null,stopped:null,
  last:{n:2,submittedAt:new Date(t).toISOString(),filled:['开头','例子'],flagged:['例子']}};
 eq([pickToday([it],new Date(t).toISOString(),3).primary.short.field,pickToday([{...it,last:{...it.last,flagged:[]}}],new Date(t).toISOString(),3).primary.short.field],['例子','开头'],'all fields filled: the flagged field first, else the first field');
 report.Q09={short:p9.short.text,resume:p9.resume.note,v1Id:v1.attemptId??null};

 // ═════ G-T04 先交 v2，迟到 v1 ═════
 h.setDeps({caller});await h.ok('PUT','/settings/budget',{version:0,config:budget});
 const gr=lessonGuidance('1.0.0');await ver('v-r1',gr);await install('inst-r','v-r1',gr);
 const pr=(await h.ok('POST','/guidance',{title:'订单表核对：说明一步',installIds:['inst-r'],generate:false},{idem:'q10-plan-r'})).plan.id;
 let R=await h.ok('GET','/guidance/'+pr);
 for(const s of R.steps.filter(x=>x.ref?.stepId!=='explain'))await h.ok('POST',`/guidance/${pr}/steps/${s.id}/skip`,{reason:'验收：只看说明这一步'});
 R=await h.ok('GET','/guidance/'+pr);const ex=R.steps.find(x=>x.ref?.stepId==='explain');
 eq(R.plan.currentStepId,ex.id,'the rubric step is current');
 const a1=(await h.ok('POST',`/guidance/${pr}/attempts`,{stepId:ex.id,fields:{explanation:'第一版：删了一行重复的。'}},{idem:'q10-at-r1'}));
 R=await h.ok('GET','/guidance/'+pr);
 eq(R.steps.find(x=>x.id===ex.id).attempts[0].review?.state,'queued','version 1 waits for its AI review');
 t+=60_000;
 await h.ok('POST',`/guidance/${pr}/attempts`,{stepId:ex.id,fields:{explanation:'删掉了原表第 29 行：A-03 / Z 出现两次，金额 240 重复计算。'}},{idem:'q10-at-r2'});
 R=await h.ok('GET','/guidance/'+pr);let X=R.steps.find(x=>x.id===ex.id);const v2Fields=X.attempts[1].fields,stateBefore=X.state;
 t+=60_000;
 await h.drain(1);// only version 1's review comes back — late, after version 2 was handed in
 R=await h.ok('GET','/guidance/'+pr);X=R.steps.find(x=>x.id===ex.id);
 const late=X.attempts[0].feedback.find(f=>f.by==='model_review');
 eq([late?.result,late?.attemptId,late?.findings?.[0]?.quote],['needs_revision',X.attempts[0].id,'删了一行重复的'],'the late review is filed on version 1, quoting version 1');
 ok(late.at>X.attempts[1].submittedAt,'it came back after version 2 was handed in ('+late.at+' > '+X.attempts[1].submittedAt+')');
 eq([X.state,X.attempts[1].fields,X.attempts[1].feedback.filter(f=>f.by==='model_review').length],[stateBefore,v2Fields,0],'version 2 and the step are not changed by it');
 await h.drain();
 R=await h.ok('GET','/guidance/'+pr);X=R.steps.find(x=>x.id===ex.id);
 eq([X.state,X.attempts[1].feedback.find(f=>f.by==='model_review')?.result,X.attempts[0].feedback.find(f=>f.by==='model_review')?.result],['completed','pass','needs_revision'],'version 2\'s own review decides the step; version 1 keeps its feedback');
 report.GT04={lateAt:late.at,v2SubmittedAt:X.attempts[1].submittedAt,stepBeforeOwnReview:stateBefore};

 // ═════ Q10 换方法 (a teacher's new version) ═════
 const g1=lessonGuidance('1.0.0'),g2=lessonGuidance('1.1.0',{changelog:'第二步改成先筛选再标记'});
 g2.steps[1]={...g2.steps[1],instruction:'先按订单号筛选，再用订单号和商品号的组合标出疑似重复的行。'};
 await ver('v-m1',g1);await install('inst-m','v-m1',g1);
 const pm=(await h.ok('POST','/guidance',{title:'订单表核对',installIds:['inst-m'],generate:false},{idem:'q10-plan-m'})).plan.id;
 let M=await h.ok('GET','/guidance/'+pm);const copy=M.steps.find(x=>x.ref?.stepId==='copy'),dup=M.steps.find(x=>x.ref?.stepId==='duplicates');
 await h.ok('POST',`/guidance/${pm}/attempts`,{stepId:copy.id,fields:{copy_name:'订单表-工作副本'}},{idem:'q10-at-m1'});
 M=await h.ok('GET','/guidance/'+pm);const copyDone=M.steps.find(x=>x.id===copy.id);
 eq(copyDone.state,'completed','step one is done before the change');
 const otherGoal=JSON.stringify((await h.ok('GET','/guidance/'+g)).steps.map(x=>[x.id,x.version,x.instruction,x.state]));
 await ver('v-m2',g2);
 const pv=await h.ok('POST','/skill-installs/inst-m/upgrade-preview',{toVersionId:'v-m2'});
 eq([pv.install.from.version,pv.install.to.version,pv.install.to.changelog],['1.0.0','1.1.0','第二步改成先筛选再标记'],'the preview says where the change comes from: the method, from which version to which, and why');
 const eff=Object.fromEntries(pv.plans.find(x=>x.planId===pm).steps.map(x=>[x.methodStepId,x.effect]));
 eq([eff.copy,eff.duplicates,eff.verify,eff.explain],['keep_completed','update','update_version','update_version'],'per step: the finished one is kept, the changed one updated, the others move to the new version');
 const ch2=pv.diff.steps.changed.find(x=>x.id==='duplicates');
 eq([ch2.before,ch2.after],['用订单号和商品号的组合标出疑似重复的行。','先按订单号筛选，再用订单号和商品号的组合标出疑似重复的行。'],'the old and the new action are both shown');
 const dupPv=pv.plans.find(x=>x.planId===pm).steps.find(x=>x.methodStepId==='duplicates');
 eq([dupPv.instruction,dupPv.newInstruction],['用订单号和商品号的组合标出疑似重复的行。','先按订单号筛选，再用订单号和商品号的组合标出疑似重复的行。'],'the plan\'s own step shows what it is and what it becomes');
 eq(pv.plans.find(x=>x.planId===pm).steps.find(x=>x.methodStepId==='copy').newInstruction,null,'a kept step proposes nothing');
 ok(pv.rule.includes('已开始和已完成的步骤、作品和反馈保留'),'and the rule that applies');
 eq(code(await h.http('POST','/skill-installs/inst-m/upgrade',{toVersionId:'v-m2'})),'VALIDATION_FAILED','nothing changes without confirming');
 await h.ok('POST','/skill-installs/inst-m/upgrade',{toVersionId:'v-m2',confirm:true},{idem:'q10-up-0001'});
 M=await h.ok('GET','/guidance/'+pm);const copyAfter=M.steps.find(x=>x.id===copy.id),dupAfter=M.steps.find(x=>x.id===dup.id);
 eq([copyAfter.state,copyAfter.ref.skillVersionId,copyAfter.attempts,copyAfter.attempts[0].feedback.map(f=>[f.by,f.result])],['completed','v-m1',copyDone.attempts,[['machine_rule','pass']]],'the finished step keeps its version, its work and its feedback');
 eq([dupAfter.instruction,dupAfter.ref.skillVersionId,dupAfter.state],['先按订单号筛选，再用订单号和商品号的组合标出疑似重复的行。','v-m2','not_started'],'the step not done yet takes the new action');
 const inst=h.sql.prepare("SELECT data FROM u_records WHERE owner=? AND kind='skill_install' AND id='inst-m'").get(O);
 eq(JSON.parse(inst.data).grantedTools,['form','artifact_check'],'the tools granted to the method are kept');
 eq(JSON.stringify((await h.ok('GET','/guidance/'+g)).steps.map(x=>[x.id,x.version,x.instruction,x.state])),otherGoal,'another goal is untouched');

 // ═════ Q10 换方法 (an interview note) ═════
 const enc=new TextEncoder();const NOTE='面试复盘笔记\n第一轮面试官最关心的是：你在项目里具体负责哪一部分，以及结果能不能用数字说明。';
 const b=enc.encode(NOTE);const up=await h.ok('POST','/materials/upload-url',{filename:'面试复盘.txt',size:b.length,license:'own_work',product:'selves'});
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),b);await h.ok('POST',`/materials/${up.material.id}/process`,{});await h.drain();
 const n=(await h.ok('POST','/guidance',{title:'英语面试',goal:'英语面试',generate:false},{idem:'q10-goal-n'})).plan.id;
 for(const [i,f,d] of [['写出做过的项目清单',['清单'],'至少三个项目'],['用英语写一段项目介绍',['介绍'],'一段话讲完项目']])await h.ok('POST',`/guidance/${n}/steps`,{instruction:i,fields:f,doneWhen:d});
 let N=await h.ok('GET','/guidance/'+n);const [n1,n2]=N.steps.map(x=>x.id);
 await h.ok('POST',`/guidance/${n}/attempts`,{stepId:n1,fields:{清单:'校园二手平台、数据看板、报表自动化'}},{idem:'q10-at-n1'});
 N=await h.ok('GET','/guidance/'+n);const n1Done=N.steps.find(x=>x.id===n1);
 let imp=(await h.ok('POST',`/guidance/${n}/material-impacts`,{materialId:up.material.id,scope:'goal'},{idem:'q10-imp-0001'})).impact;await h.drain();
 imp=(await h.ok('GET',`/guidance/${n}/material-impacts/${imp.id}`)).impact;
 const c0=imp.changes.find(x=>x.stepId===n2);
 eq([imp.state,c0.before?.instruction??c0.instruction,c0.after.instruction,c0.quote],['ready','用英语写一段项目介绍','用英语讲一个项目：先说你负责的部分，再用一个数字说明结果','你在项目里具体负责哪一部分，以及结果能不能用数字说明'],'the note\'s preview: the old action, the new one, and the sentence of the note it rests on');
 ok(!imp.changes.some(x=>x.stepId===n1),'the finished step is not in it');
 await h.ok('POST',`/guidance/${n}/material-impacts/${imp.id}/apply`,{},{idem:'q10-imp-apply-1'});
 N=await h.ok('GET','/guidance/'+n);
 eq([N.steps.find(x=>x.id===n1).attempts,N.steps.find(x=>x.id===n1).state],[n1Done.attempts,'completed'],'after applying, the finished step keeps its work and feedback');
 eq(N.steps.find(x=>x.id===n2).instruction,'用英语讲一个项目：先说你负责的部分，再用一个数字说明结果','and the step not done yet changed');
 report.Q10={upgradeEffects:eff};
 console.log(JSON.stringify({passed:true,checks,modelCalls:calls.length,realProviderCalls:0,networkRequests:0,report}));
}finally{h.cleanup();}
