// 行动指导 (2026-11-12): direct start with method recommendation (S10) and without (AI not connected → own steps), steps
// from a pinned method version, attempts kept as versions, machine rules first, AI review against the rubric (S06: a
// positive tone or a model's verdict never completes on its own; issues must cite a real criterion and place), human
// review, self-report recorded apart from checked completion, AI-drafted work never counts (T10); route → plan preview
// creates nothing and confirm freezes the source ids (T09); blocked flow (S04: external gates are not blamed on effort;
// re-exploration only suggested); skip / pause / resume / complete rules; appeal; method upgrade preview, decline and
// upgrade of not-started steps only, withdrawn and disabled versions (T12); other accounts see nothing (T01); the sample
// space (T15). In-memory database, synthetic clock and model caller, no network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createUnifiedHost,reply} from './unified-host.mjs';

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-12T03:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'owner-a',clock});
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};
const sample=JSON.parse(readFileSync(new URL('../../examples/unified/sample-guidance-skill.json',import.meta.url),'utf8'));
const {commit}=await import('../../lib/server/unified/db.ts');
const ctx=(owner='owner-a')=>({db:h.db,owner,account:owner,demo:false,lang:'zh',env:{},requestId:'t',now:clock.now});
const put=async(kind,id,data,state='',extra={})=>{await commit(ctx(),{create:[{kind,id,data,state,...extra}]});return id;};
const change=async(kind,id,fn,state)=>{const {get}=await import('../../lib/server/unified/db.ts');const r=await get(ctx(),kind,id);await commit(ctx(),{change:[{rec:r,data:fn(r.data),...(state?{state}:{})}]});};
const version=(id,skillId,g,state='published')=>put('skill_version',id,{skillId,version:g.version,guidance:g,contentHash:'h-'+id,publishedAt:new Date(t).toISOString(),testRunIds:[],state,withdrawn:null,disabled:null,changelog:g.changelog,system:false},state);
const install=(id,skillId,versionId,tools=[])=>put('skill_install',id,{skillId,skillVersionId:versionId,purpose:'测试',dataScope:'explicit_project_materials',planId:null,state:'active',grantedTools:tools,installedAt:new Date(t).toISOString(),history:[]},'active');
const view=id=>h.ok('GET',`/guidance/${id}`);
const recCount=()=>Number(h.sql.prepare('SELECT COUNT(*) n FROM u_records').get().n);
const jobCount=()=>Number(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n);

// synthetic model: answers by structured-output name
const snaps={};const calls=[];let stepsReply=null,reviewReply=null,diagReply=null;
const caller=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input[1].content);calls.push({name,input});
 if(name==='guide_steps')return reply(stepsReply);
 if(name==='guide_review')return reply(typeof reviewReply==='function'?reviewReply(input):reviewReply);
 if(name==='guide_draft')return reply({fields:input.step.fields.map(f=>({name:f,value:'AI 起草的'+f+'：远程会议中信息传达变慢，原因待确认。'}))});
 if(name==='guide_diagnose')return reply(diagReply);
 throw new Error('unexpected model call '+name);};
const budget={version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-12'}]};

try{
 // ——— 1 AI not connected: direct start, own steps, machine rules, history, completion rules ———
 eq((await h.ok('GET','/guidance')).plans,[],'no plans yet');
 const p1=await h.ok('POST','/guidance',{title:'准备面试',goal:'能讲清两个项目',doneWhen:'模拟面试讲完'},{idem:'guide-create-0001'});
 eq((await h.ok('POST','/guidance',{title:'准备面试',goal:'能讲清两个项目',doneWhen:'模拟面试讲完'},{idem:'guide-create-0001'})).plan.id,p1.plan.id,'same key → same plan');
 eq((await h.ok('GET','/guidance')).plans.length,1);
 let v1=await view(p1.plan.id);snaps.empty=v1;snaps.home=await h.ok('GET','/guidance');snaps.health=await h.ok('GET','/health');
 eq(v1.plan.generation.state,'unavailable','AI not connected → no steps generated');ok(v1.plan.generation.message.includes('AI 尚未连接'),'and it says so');
 eq(v1.ai.available,false);eq(v1.steps,[]);eq(v1.current,null);eq(v1.completion.empty,true);
 ok((await h.ok('GET','/cases')).cases.some(x=>x.id===v1.plan.caseId),'a matter is created for a direct task');
 eq(await code(h.ok('POST',`/guidance/${p1.plan.id}/complete`)),'STATE_CONFLICT','an empty plan cannot be completed');
 eq(await code(h.ok('POST',`/guidance/${p1.plan.id}/regenerate`)),'PROVIDER_UNAVAILABLE','regenerate says AI is not connected');
 const sA=(await h.ok('POST',`/guidance/${p1.plan.id}/steps`,{instruction:'写出两个项目经历',fields:['项目一','项目二'],doneWhen:'两个项目都写出目标、做法、结果'})).stepId;
 v1=await view(p1.plan.id);eq(v1.current.stepId,sA,'own step becomes the current one');ok(v1.current.whyNow.length>0);
 const a1=await h.ok('POST',`/guidance/${p1.plan.id}/attempts`,{stepId:sA,fields:{项目一:'做了客服回复模板，回复时间从 10 分钟降到 3 分钟'}},{idem:'attempt-0000001'});
 eq(a1.result,'needs_revision','missing field fails the machine rule');eq(a1.stepState,'needs_revision');
 eq((await h.ok('POST',`/guidance/${p1.plan.id}/attempts`,{stepId:sA,fields:{项目一:'做了客服回复模板，回复时间从 10 分钟降到 3 分钟'}},{idem:'attempt-0000001'})).attemptId,a1.attemptId,'repeat submission returns the same attempt');
 eq(await code(h.ok('POST',`/guidance/${p1.plan.id}/attempts`,{stepId:sA,fields:{别的:'xx'}})),'VALIDATION_FAILED','fields outside the step are refused');
 v1=await view(p1.plan.id);let fb=v1.steps[0].attempts[0].feedback;
 eq(fb[0].by,'machine_rule');eq(fb[0].findings[0].location,'项目二','feedback points at the missing place');ok(fb[0].findings[0].criterion.length>0,'and names the criterion');
 eq(v1.steps[0].tip.kind,'revise','the one most useful guidance is the revision');
 const a2=await h.ok('POST',`/guidance/${p1.plan.id}/attempts`,{stepId:sA,fields:{项目一:'做了客服回复模板，回复时间从 10 分钟降到 3 分钟',项目二:'整理销售数据，做了周报'}});
 eq(a2.stepState,'completed','complete submission passes');
 v1=await view(p1.plan.id);eq(v1.steps[0].attempts.map(a=>a.n),[1,2],'first draft and revision both kept');eq(v1.steps[0].completion.by,'artifact_check');
 eq(v1.completion.ok,true);await h.ok('POST',`/guidance/${p1.plan.id}/complete`);
 eq((await view(p1.plan.id)).plan.state,'completed');
 eq(await code(h.ok('POST',`/guidance/${p1.plan.id}/attempts`,{stepId:sA,fields:{项目一:'x1',项目二:'x2'}})),'STATE_CONFLICT','a completed plan takes no new attempts');
 ok(v1.history.some(x=>x.action==='plan.create')&&v1.history.some(x=>x.action==='attempt.submit'),'history is recorded');

 // ——— 2 a pinned method version: recommendation, steps, required fields, human review ———
 await version('v-sample-1','sk-research',sample);await install('inst-1','sk-research','v-sample-1');
 const rec=await h.ok('POST','/guidance/recommend',{title:'梳理研究问题',goal:'形成可说明研究对象、问题与证据缺口的段落'});
 eq(rec.canChooseNone,true,'the person may choose no method');
 const o1=rec.options.find(o=>o.skillVersionId==='v-sample-1');
 ok(o1&&o1.installed&&o1.installId==='inst-1','installed method is recommended');ok(o1.reason.overlap>0&&!o1.reason.weak,'with a reason');
 eq(o1.source.author,'平台示例');eq(o1.source.shown,'self_declared','author verification shown honestly');eq(o1.source.sample,true,'sample method stays labelled');
 ok(o1.scope.outOfScope.includes('代写正式论文'),'scope includes what it does not do');eq(o1.permissions.runnable,true);eq(o1.permissions.tools,[]);
 const p2=await h.ok('POST','/guidance',{title:'梳理研究问题',goal:'形成研究问题段落',installIds:['inst-1']});
 let v2=await view(p2.plan.id);
 eq(v2.steps.map(s=>s.ref.stepId),['define-question','test-scope'],'steps come from the method');
 ok(v2.steps.every(s=>s.ref.skillVersionId==='v-sample-1'),'pinned to the version, not "latest"');eq(v2.plan.generation.state,'none');
 const [d1,d2]=v2.steps.map(s=>s.id);
 eq(v2.current.stepId,d1);
 const b1=await h.ok('POST',`/guidance/${p2.plan.id}/attempts`,{stepId:d1,fields:{phenomenon:'远程会议沟通变慢',unknown:'',reason:'影响项目进度'}});
 eq(b1.stepState,'needs_revision');
 v2=await view(p2.plan.id);eq(v2.steps[0].attempts[0].feedback[0].findings.map(f=>f.location),['unknown']);
 eq(v2.steps[0].tip.text,sample.steps[0].failure_help,'revision guidance comes from the method');
 await h.ok('POST',`/guidance/${p2.plan.id}/attempts`,{stepId:d1,fields:{phenomenon:'远程会议沟通变慢',unknown:'是工具还是流程导致',reason:'影响项目进度'}});
 v2=await view(p2.plan.id);eq(v2.steps[0].state,'completed');eq(v2.current.stepId,d2,'transition moves to the next method step');
 eq(await code(h.ok('POST',`/guidance/${p2.plan.id}/steps/${d2}/human-review`,{result:'pass',note:'没有作品'})),'STATE_CONFLICT','no human review without a submission');
 const b3=await h.ok('POST',`/guidance/${p2.plan.id}/attempts`,{stepId:d2,fields:{evidence:'两篇调查提到会议变多',unknown_condition:'是否与时区差有关'}});
 eq(b3.stepState,'awaiting_feedback','human_review step waits for a person');snaps.needsHuman=await view(p2.plan.id);
 v2=await view(p2.plan.id);const hf=v2.steps[1].attempts[0].feedback.find(f=>f.by==='human');eq(hf.result,'needs_human');eq(hf.state,'needs_human');
 ok((await h.ok('GET','/workbench')).decisions.some(d=>d.type==='human_review'),'workbench shows the waiting human review');
 await h.ok('POST',`/guidance/${p2.plan.id}/steps/${d2}/human-review`,{result:'pass',note:'问题范围清楚',reviewer:'self'});
 v2=await view(p2.plan.id);eq(v2.steps[1].state,'completed');eq(v2.steps[1].completion.by,'human_review','completion by a person is recorded as such');
 eq(v2.steps[1].attempts[0].feedback.find(f=>f.by==='human').reviewer,'self');
 ok(!(await h.ok('GET','/workbench')).decisions.some(d=>d.type==='human_review'),'resolved review leaves the workbench');
 eq(v2.completion.ok,true);eq(v2.current,null);
 // permissions (S10): declared tools must be granted; unknown tools never run
 const gTools=structuredClone(sample);gTools.skill_id='demo-tools';gTools.permissions.tools=['retrieval_project_materials'];await version('v-tools','sk-tools',gTools);
 eq(await code(h.ok('POST','/guidance',{title:'用资料检索',skillVersionId:'v-tools'})),'REQUIRES_USER_INPUT','tool not granted → not run');
 const pt=await h.ok('POST','/guidance',{title:'用资料检索',skillVersionId:'v-tools',grantTools:['retrieval_project_materials']});
 const vt=await view(pt.plan.id);eq(vt.methods.installs[0].grantedTools,['retrieval_project_materials'],'install records the granted tool');
 const gBad=structuredClone(sample);gBad.permissions.tools=['shell'];await version('v-shell','sk-shell',gBad);
 eq(await code(h.ok('POST','/guidance',{title:'执行脚本',skillVersionId:'v-shell',grantTools:['shell']})),'FORBIDDEN','a tool the platform does not have is refused');

 // ——— 3 rubric steps: AI not connected, then AI review with the S06 guard ———
 const gR=structuredClone(sample);gR.skill_id='demo-rubric';gR.steps[0].completion_rule={type:'rubric',rubric_ids:['specificity','evidence']};
 await version('v-rubric','sk-rubric',gR);await install('inst-r','sk-rubric','v-rubric');
 const pr0=await h.ok('POST','/guidance',{title:'研究问题（无 AI）',installIds:['inst-r']});
 let vr=await view(pr0.plan.id);const r0=vr.steps[0].id;
 const ra=await h.ok('POST',`/guidance/${pr0.plan.id}/attempts`,{stepId:r0,fields:{phenomenon:'远程会议沟通变慢',unknown:'原因不清楚',reason:'影响进度'}});
 eq(ra.result,'pass','machine part passes');eq(ra.stepState,'awaiting_feedback');eq(ra.review,'unavailable');
 vr=await view(pr0.plan.id);snaps.unscored=vr;const un=vr.steps[0].attempts[0].feedback.find(f=>f.by==='model_review');
 eq(un.result,'unscored','rubric part stays unscored without AI');ok(un.message.includes('AI 尚未连接'),'with an honest message');
 eq(await code(h.ok('POST',`/guidance/${pr0.plan.id}/attempts/${ra.attemptId}/review`)),'PROVIDER_UNAVAILABLE');
 eq(await code(h.ok('POST',`/guidance/${pr0.plan.id}/steps/${r0}/self-report`,{note:''})),'VALIDATION_FAILED');
 await h.ok('POST',`/guidance/${pr0.plan.id}/steps/${r0}/self-report`,{note:'我自己对照标准检查过'});
 vr=await view(pr0.plan.id);eq(vr.steps[0].completion.by,'self_report','self-report is recorded apart from checked completion');eq(vr.steps[0].selfReport.note,'我自己对照标准检查过');

 // connect the synthetic model and set money limits
 h.setDeps({caller});await h.ok('PUT','/settings/budget',{version:0,config:budget});
 const pr=await h.ok('POST','/guidance',{title:'研究问题（AI 复核）',installIds:['inst-r']});
 vr=await view(pr.plan.id);const r1=vr.steps[0].id;eq(vr.ai.available,true);
 const sub={phenomenon:'远程会议沟通变慢，我觉得写得非常好，已经完全完成',unknown:'原因不清楚',reason:'影响进度'};
 // (a) a confident "completed" with a level below pass → not completed
 reviewReply={issues:[],levels:[{criterion_id:'specificity',level:1},{criterion_id:'evidence',level:2}],state:'completed',basis:'整体很好'};
 const x1=await h.ok('POST',`/guidance/${pr.plan.id}/attempts`,{stepId:r1,fields:sub});eq(x1.review,'queued');eq(x1.stepState,'awaiting_feedback');
 await h.drain();
 vr=await view(pr.plan.id);snaps.revise=vr;let mr=vr.steps[0].attempts[0].feedback.find(f=>f.by==='model_review');
 eq(mr.result,'needs_revision','a positive tone or a model verdict never completes below the pass level');eq(vr.steps[0].state,'needs_revision');
 ok(mr.findings.some(f=>f.criterion==='对象与问题清楚'&&f.location==='整体'),'the unmet criterion is cited');ok(mr.notes.length>=1,'guard notes kept');
 eq(mr.rubricVersion,'v-rubric','feedback keeps the rubric version');
 // (b) made-up criterion and quote are removed; a real issue keeps its place
 reviewReply={issues:[{criterion_id:'tone',location:'整体',quote:'',problem:'语气',suggestion:'更礼貌'},{criterion_id:'specificity',location:'phenomenon 栏',quote:'这句话不存在于作品',problem:'对象不清',suggestion:'写出是哪类会议'},{criterion_id:'evidence',location:'某处',quote:'',problem:'没有位置',suggestion:'x'}],levels:[{criterion_id:'specificity',level:1},{criterion_id:'evidence',level:1}],state:'needs_revision',basis:'对象不够具体'};
 await h.ok('POST',`/guidance/${pr.plan.id}/attempts`,{stepId:r1,fields:{...sub,phenomenon:'远程会议沟通变慢'}});await h.drain();
 vr=await view(pr.plan.id);mr=vr.steps[0].attempts[1].feedback.find(f=>f.by==='model_review');
 ok(!mr.findings.some(f=>f.criterion==='tone'),'unknown criterion removed');
 const real=mr.findings.find(f=>f.problem==='对象不清');eq(real.location,'phenomenon','location resolved to a real field');eq(real.quote,null,'quote not in the work is removed');
 ok(!mr.findings.some(f=>f.problem==='没有位置'),'an issue without a real place is removed');ok(mr.notes.some(n=>n.includes('具体位置')));
 // (c) every item at its pass level → completed by the checked artifact
 reviewReply={issues:[],levels:[{criterion_id:'specificity',level:2},{criterion_id:'evidence',level:2}],state:'completed',basis:'对象、未知和意义都清楚'};
 await h.ok('POST',`/guidance/${pr.plan.id}/attempts`,{stepId:r1,fields:{phenomenon:'跨时区远程会议里决策变慢',unknown:'是工具还是流程导致',reason:'影响交付节奏'}});await h.drain();
 vr=await view(pr.plan.id);eq(vr.steps[0].state,'completed');eq(vr.steps[0].completion.by,'artifact_check');eq(vr.steps[0].attempts.length,3,'all versions kept');
 eq(vr.current.stepId,vr.steps[1].id);
 eq(await code(h.ok('POST',`/guidance/${pr.plan.id}/attempts/${vr.steps[0].attempts[2].id}/review`)),'STATE_CONFLICT','a reviewed attempt is not re-reviewed');
 const reviewInput=calls.filter(c=>c.name==='guide_review').at(-1).input;ok(reviewInput.previous_versions.length===2,'review sees the earlier versions');
 // (d) an AI-drafted submission that passes does not count as the person's completion
 const pd=await h.ok('POST','/guidance',{title:'研究问题（代拟）',installIds:['inst-r'],mode:'draft'});
 const vd0=await view(pd.plan.id);const rd=vd0.steps[0].id;
 await h.ok('POST',`/guidance/${pd.plan.id}/attempts`,{stepId:rd,fields:{phenomenon:'跨时区远程会议里决策变慢',unknown:'是工具还是流程导致',reason:'影响交付节奏'},aiDrafted:true});await h.drain();
 let vd=await view(pd.plan.id);eq(vd.steps[0].state,'awaiting_submission','AI-drafted work passing review is not a completion');eq(vd.steps[0].aiDraftedPass,true);
 ok(vd.steps[0].attempts[0].feedback.find(f=>f.by==='model_review').message.includes('代拟'),'and says why');

 // ——— 4 draft mode: the AI draft is labelled; submitting it unchanged is still AI-drafted ———
 const pdr=await h.ok('POST','/guidance',{title:'写一段说明',mode:'draft',generate:false});
 const sd=(await h.ok('POST',`/guidance/${pdr.plan.id}/steps`,{instruction:'写出现象和未知点',fields:['现象','未知点'],doneWhen:'两项都写清'})).stepId;
 eq(await code(h.ok('POST',`/guidance/${p2.plan.id}/steps/${d1}/draft`)),'STATE_CONFLICT','coach mode offers no AI draft');
 eq((await h.ok('POST',`/guidance/${pdr.plan.id}/steps/${sd}/draft`)).draft.state,'queued');await h.drain();
 let vdr=await view(pdr.plan.id);snaps.draft=vdr;const draft=vdr.steps[0].draft;eq(draft.state,'ready');ok(draft.fields['现象'].startsWith('AI 起草的'));eq(vdr.steps[0].state,'awaiting_submission');
 const ad=await h.ok('POST',`/guidance/${pdr.plan.id}/attempts`,{stepId:sd,fields:draft.fields,aiDrafted:false});
 eq(ad.forcedAiDrafted,true,'the unchanged AI draft is recorded as AI-drafted');eq(ad.stepState,'awaiting_submission','and does not complete the step');
 const own=await h.ok('POST',`/guidance/${pdr.plan.id}/attempts`,{stepId:sd,fields:{现象:'周会上大家都在等别人先说',未知点:'是不是议程太长'}});
 eq(own.stepState,'completed','the person\'s own version completes it');

 // ——— 5 model steps (S05) and the learning guard ———
 stepsReply={steps:[
  {action:'继续学习',why:'多学',inputs:[],artifact:'无',fields:['x'],done_when:'学完',exit_when:'无',kind:'prepare'},
  {action:'打开示例数据，列出月度汇总需要的三个字段',why:'先明确要汇总什么',inputs:['示例数据'],artifact:'字段清单',fields:['字段清单'],done_when:'列出三个字段及其含义',exit_when:'看不懂数据时先标出看不懂的列',kind:'prepare'},
  {action:'用数据透视表做出一张按月汇总的表',why:'本人动手做才知道卡在哪里',inputs:['示例数据'],artifact:'汇总表截图说明',fields:['汇总结果','遇到的问题'],done_when:'汇总表按月份分行、金额求和正确',exit_when:'做不出时记录报错',kind:'try'},
 ]};
 const pm=await h.ok('POST','/guidance',{title:'掌握 Excel 数据透视表',goal:'能独立做月度汇总'});
 eq(pm.plan.generation,'queued','steps are generated in the background');snaps.queued=await view(pm.plan.id);
 await h.drain();
 const vm=await view(pm.plan.id);
 eq(vm.plan.learning,true);eq(vm.plan.generation.state,'ready');
 ok(!vm.steps.some(s=>s.instruction==='继续学习'),'a vague step is not adopted');
 ok(vm.steps.some(s=>s.kind==='try'),'learning plan has the person try');eq(vm.steps.at(-1).kind,'transfer','and ends with an independent attempt in a new situation');
 ok(vm.plan.generation.notes.length>=2,'what the guard changed is recorded');
 ok(vm.steps.every(s=>s.doneWhen&&s.artifact.fields.length&&s.rubric?.[0]?.criterion===s.doneWhen),'every step has a deliverable and a checkable standard');
 ok(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_ledger WHERE owner='owner-a'").get().n)>=1,'model calls go through the money ledger');

 // ——— 6 from an exploration route: preview creates nothing; confirm freezes the source (T09) ———
 const stamp=new Date(t).toISOString();
 await put('case','case-x',{title:'换岗还是转型',goal:'三个月内决定',status:'active',createdFrom:null},'active');
 await put('material','mat-1',{title:'现状说明',mime:'text/markdown',size:10,hash:'abc',license:'own_work',parse:{state:'parsed',error:null,pages:null,chars:10,language:null,truncated:false}},'parsed');
 await put('profile_snapshot','snap-1',{caseId:'case-x',purpose:'探索',facts:[],materials:[{id:'mat-1',title:'现状说明',hash:'abc',chars:10},{id:'mat-gone',title:'已删除的资料',hash:'def',chars:5}],hash:'s'},'',{parentId:'case-x',caseId:'case-x'});
 await put('exploration_run','run-1',{caseId:'case-x',snapshotId:'snap-1',question:'换岗还是转型',constraints:[{id:'k1',kind:'income_floor',amount:2800000,currency:'JPY',per:'month',label:'月收入不低于 28 万日元'},{id:'k2',kind:'weekly_hours_max',hours:10,label:'每周最多 10 小时'}],state:'completed'},'completed');
 await put('candidate_plan','cand-1',{runId:'run-1',branchIds:[],title:'先在现岗位做数据分析副项目',summary:'用现有岗位的数据做两个分析，验证兴趣和能力',whyFits:'不放弃收入',premises:['上级允许'],needs:{},dependencies:[],risks:['时间不够'],counterexamples:[],unknowns:[],failureConditions:['三个月没有产出'],
  firstValidation:{action:'约一位数据分析师做 30 分钟访谈',artifact:'访谈记录',doneWhen:'记下三条日常工作内容和一条入行建议',cost:'约 1 小时'},fallback:'参加短期课程',evidenceIds:[],constraint:'pass',checks:[{constraintId:'k1',status:'pass',basis:'收入不变'},{constraintId:'k2',status:'unknown',basis:'时间不确定'}],evidenceCoverage:0.5,recommended:true,dropped:null},'kept');
 await put('decision_package','pkg-1',{runId:'run-1',caseId:'case-x',version:1,frozenAt:stamp,question:'换岗还是转型',snapshotHash:'s',candidates:['cand-1'],dropped:[],unknowns:[],sources:[],firstAction:null,counts:{},gaps:[],diffFrom:null},'frozen',{parentId:'run-1',caseId:'case-x'});// filed under its run, as delivery files every package
 const before=recCount(),jobsBefore=jobCount();
 const pv=await h.ok('POST','/guidance/from-candidate',{candidateId:'cand-1',confirm:false});
 eq(pv.created,false);eq(recCount(),before,'preview creates nothing');eq(jobCount(),jobsBefore);
 eq(pv.preview.route.title,'先在现岗位做数据分析副项目');eq(pv.preview.constraints.map(k=>[k.id,k.status]),[['k1','pass'],['k2','unknown']],'hard constraints with their check status');
 eq(pv.preview.materials.map(m=>[m.id,m.available]),[['mat-1',true],['mat-gone',false]],'materials of the frozen snapshot');
 eq(pv.preview.firstValidation.action,'约一位数据分析师做 30 分钟访谈');ok(Array.isArray(pv.preview.suggestedSkills),'suggested methods listed');
 eq(pv.preview.sources,{candidateId:'cand-1',runId:'run-1',packageId:'pkg-1',snapshotId:'snap-1',caseId:'case-x'});
 eq(await code(h.ok('POST','/guidance/from-candidate',{candidateId:'cand-1',confirm:true,scopeHash:pv.preview.scopeHash,include:{materialIds:['mat-gone']}},{idem:'from-cand-bad01'})),'VALIDATION_FAILED','only available snapshot materials can be carried');
 eq(recCount(),before,'a refused confirm creates nothing');
 const pc=await h.ok('POST','/guidance/from-candidate',{candidateId:'cand-1',confirm:true,scopeHash:pv.preview.scopeHash,include:{constraintIds:['k1'],materialIds:['mat-1'],firstValidation:true,generate:false}},{idem:'from-cand-0001'});
 let vc=await view(pc.plan.id);snaps.fromRoute=vc;
 eq(vc.plan.source,{kind:'candidate',candidateId:'cand-1',runId:'run-1',packageId:'pkg-1',snapshotId:'snap-1',carried:{constraints:['月收入不低于 28 万日元'],materialIds:['mat-1'],route:'先在现岗位做数据分析副项目'}},'source ids kept');
 eq(vc.plan.caseId,'case-x','the plan joins the same matter');eq(vc.plan.frozen.constraints.map(k=>k.id),['k1'],'only the kept constraints');
 eq(vc.steps[0].kind,'validate');eq(vc.steps[0].instruction,'约一位数据分析师做 30 分钟访谈','first step is the route\'s first validation action');
 await change('candidate_plan','cand-1',d=>({...d,title:'改过的标题'}));
 eq((await view(pc.plan.id)).plan.frozen.candidate.title,'先在现岗位做数据分析副项目','the carried route is a frozen copy');

 // ——— 7 blocked flow (S04), skip, pause, resume, complete ———
 const pb=await h.ok('POST','/guidance',{title:'去海外面试',generate:false});
 const k1=(await h.ok('POST',`/guidance/${pb.plan.id}/steps`,{instruction:'预约面试时间',doneWhen:'拿到确定的时间'})).stepId;
 const k2=(await h.ok('POST',`/guidance/${pb.plan.id}/steps`,{instruction:'准备自我介绍',doneWhen:'能讲三分钟'})).stepId;
 diagReply={blockers:[{text:'签证材料不全',type:'capability',explanations:['本人不够努力','材料清单不清楚'],test:'对照领事馆清单逐项核对'}]};
 const runsBefore=Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='exploration_run'").get().n);
 const bl=await h.ok('POST',`/guidance/${pb.plan.id}/steps/${k1}/block`,{type:'capability',note:'签证还没下来，不能确定面试日期'});
 eq(bl.state,'blocked');eq(bl.externalGate,true,'an external requirement is recognised as a gate');eq(bl.options[0].id,'wait_external','waiting for the outside answer comes first');
 ok(bl.options.some(o=>o.id==='re_explore'),'re-exploration is offered');eq(bl.reExplore.link,`#/explore?from=${pb.plan.id}`);eq(bl.reExplore.started,false);
 ok(bl.reExplore.question.includes('签证还没下来'),'with a prefilled question');
 await h.drain();
 eq(Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='exploration_run'").get().n),runsBefore,'no exploration is started automatically');
 let vb=await view(pb.plan.id);snaps.blocked=vb;const dg=vb.steps[0].diagnosis;
 eq(dg.state,'ready');eq(dg.blockers[0].type,'external_gate','S04 guard: gate typed as external');ok(!dg.blockers[0].explanations.some(x=>x.includes('不够努力')),'and not blamed on effort');
 eq(vb.steps[0].tip.kind,'block');
 eq(await code(h.ok('POST',`/guidance/${pb.plan.id}/attempts`,{stepId:k1,fields:{result:'约好了'}})),'STATE_CONFLICT','a blocked step takes no attempt');
 eq((await h.ok('POST',`/guidance/${pb.plan.id}/steps/${k1}/unblock`,{note:'签证下来了'})).state,'not_started','unblock restores the earlier state');
 eq(await code(h.ok('POST',`/guidance/${pb.plan.id}/steps/${k1}/skip`,{reason:''})),'VALIDATION_FAILED','skipping needs a reason');
 await h.ok('POST',`/guidance/${pb.plan.id}/steps/${k1}/skip`,{reason:'对方改成线上面试'});
 vb=await view(pb.plan.id);eq(vb.plan.skipped,[{stepId:k1,reason:'对方改成线上面试'}]);eq(vb.current.stepId,k2,'current moves on');
 const cErr=await h.http('POST',`/guidance/${pb.plan.id}/complete`);eq(cErr.body.error.code,'STATE_CONFLICT','cannot complete with open steps');eq(cErr.body.error.detail.remaining,[k2]);
 await h.ok('POST',`/guidance/${pb.plan.id}/pause`);vb=await view(pb.plan.id);snaps.paused=vb;eq(vb.plan.state,'paused');eq(vb.steps[1].state,'paused');
 eq(await code(h.ok('POST',`/guidance/${pb.plan.id}/attempts`,{stepId:k2,fields:{result:'讲了三分钟'}})),'STATE_CONFLICT','paused plan takes no attempt');
 await h.ok('POST',`/guidance/${pb.plan.id}/resume`);vb=await view(pb.plan.id);eq(vb.plan.state,'active');eq(vb.steps[1].state,'not_started','state restored');
 await h.ok('POST',`/guidance/${pb.plan.id}/steps/${k2}/self-report`,{note:'对着镜子讲了三遍'});
 await h.ok('POST',`/guidance/${pb.plan.id}/complete`);eq((await view(pb.plan.id)).plan.state,'completed','skipped-with-reason + completed → plan can complete');

 // ——— 8 appeal against an AI review, resolved by a person ———
 const pa=await h.ok('POST','/guidance',{title:'研究问题（申诉）',installIds:['inst-r']});
 let va=await view(pa.plan.id);const ap=va.steps[0].id;
 reviewReply=input=>({issues:[{criterion_id:'specificity',location:'phenomenon',quote:input.submission.phenomenon.slice(0,4),problem:'对象不清',suggestion:'写出是哪类会议'}],levels:[{criterion_id:'specificity',level:1},{criterion_id:'evidence',level:2}],state:'needs_revision',basis:'对象不够具体'});
 await h.ok('POST',`/guidance/${pa.plan.id}/attempts`,{stepId:ap,fields:{phenomenon:'跨时区产品团队的周会',unknown:'决策慢的原因',reason:'影响交付'}});await h.drain();
 va=await view(pa.plan.id);const af=va.steps[0].attempts[0].feedback.find(f=>f.by==='model_review');eq(af.result,'needs_revision');ok(af.findings[0].quote,'quote found in the work is kept');
 await h.ok('POST',`/guidance/${pa.plan.id}/feedback/${af.id}/appeal`,{text:'第一栏已经写明是跨时区产品团队的周会'});
 eq(await code(h.ok('POST',`/guidance/${pa.plan.id}/feedback/${af.id}/appeal`,{text:'再申诉一次'})),'STATE_CONFLICT');
 ok((await h.ok('GET','/workbench')).decisions.some(d=>d.type==='human_review'&&d.id===af.id),'an open appeal waits for a person on the workbench');
 await h.ok('POST',`/guidance/${pa.plan.id}/steps/${ap}/human-review`,{result:'pass',note:'对象已经写明',reviewer:'author',feedbackId:af.id});
 va=await view(pa.plan.id);const fbs=va.steps[0].attempts[0].feedback;
 eq(fbs.find(f=>f.id===af.id).appeal.state,'changed','appeal outcome recorded');eq(fbs.find(f=>f.by==='human').reviewer,'author');
 eq(va.steps[0].state,'completed');eq(va.steps[0].completion.by,'human_review');

 // ——— 9 method upgrade, decline, withdrawn and disabled versions (T12) ———
 const g1=structuredClone(sample);g1.skill_id='demo-up';
 const g2=structuredClone(g1);g2.version='1.1.0';g2.changelog='第二步更具体；新增反思';g2.steps[1].instruction='列出一条能支持问题成立的证据（写出处）和一项仍待查证的条件。';
 g2.steps[1].transitions=[{condition:'approved',next:'reflect'}];
 g2.steps.push({id:'reflect',instruction:'写下这次梳理里最没把握的一点。',why:'为下一轮查证留线索。',required_inputs:[],expected_artifact:{type:'text',fields:['doubt']},completion_rule:{type:'required_fields',fields:['doubt']},transitions:[{condition:'valid',next:'END'}],failure_help:'写不出时，回看第二步的待查证条件。'});
 g2.rubric[0].levels=['缺失','部分明确','明确','可检验'];
 await version('v-up-1','sk-up',g1);await install('inst-up','sk-up','v-up-1');
 const pu=await h.ok('POST','/guidance',{title:'升级前开始的计划',installIds:['inst-up']});
 const pu2=await h.ok('POST','/guidance',{title:'第一步已开始的计划',installIds:['inst-up']});
 let vu=await view(pu.plan.id);const [u1,u2]=vu.steps.map(s=>s.id);
 await h.ok('POST',`/guidance/${pu.plan.id}/attempts`,{stepId:u1,fields:{phenomenon:'远程会议沟通变慢',unknown:'原因不清楚',reason:'影响进度'}});
 const vu2=await view(pu2.plan.id);await h.ok('POST',`/guidance/${pu2.plan.id}/attempts`,{stepId:vu2.steps[0].id,fields:{phenomenon:'远程会议',unknown:'',reason:'影响进度'}});
 await version('v-up-2','sk-up',g2);
 vu=await view(pu.plan.id);snaps.upgrade=vu;eq(vu.methods.installs[0].upgrade.toVersionId,'v-up-2','a newer version is announced on the plan');
 const verBefore=h.sql.prepare("SELECT GROUP_CONCAT(version) v FROM u_records WHERE kind IN ('guidance_step','guidance_plan','skill_install')").get().v;
 const prev=await h.ok('POST','/skill-installs/inst-up/upgrade-preview',{toVersionId:'v-up-2'});
 eq(h.sql.prepare("SELECT GROUP_CONCAT(version) v FROM u_records WHERE kind IN ('guidance_step','guidance_plan','skill_install')").get().v,verBefore,'preview changes nothing');
 eq(prev.diff.steps.changed.map(x=>x.id),['test-scope']);eq(prev.diff.steps.added.map(x=>x.id),['reflect']);eq(prev.diff.rubric.changed.map(x=>x.id),['specificity']);eq(prev.diff.impact,'structure');
 const pp=prev.plans.find(p=>p.planId===pu.plan.id);eq(pp.steps.map(s=>s.effect),['keep_completed','update'],'completed step keeps v1, not-started step takes v2');eq(pp.adds,['reflect']);
 eq(prev.plans.find(p=>p.planId===pu2.plan.id).steps[0].effect,'keep_started','a started step keeps its version');
 await h.ok('POST','/skill-installs/inst-up/upgrade-decline',{toVersionId:'v-up-2'});
 eq((await view(pu.plan.id)).methods.installs[0].upgrade,null,'declined upgrade is no longer announced');
 eq(await code(h.ok('POST','/skill-installs/inst-up/upgrade',{toVersionId:'v-up-2'})),'VALIDATION_FAILED','upgrade needs explicit confirmation');
 const up=await h.ok('POST','/skill-installs/inst-up/upgrade',{toVersionId:'v-up-2',confirm:true});
 eq([up.updated,up.added,up.kept],[2,2,2],'two plans: not-started steps updated, the new step added to each');
 vu=await view(pu.plan.id);
 eq(vu.steps[0].ref.skillVersionId,'v-up-1','completed step keeps its version');eq(vu.steps[0].attempts[0].feedback[0].rubricVersion,'v-up-1','and its feedback keeps the original rules');
 eq(vu.steps[1].ref.skillVersionId,'v-up-2');eq(vu.steps[1].instruction,g2.steps[1].instruction);eq(vu.steps[2].ref.stepId,'reflect');
 eq(vu.methods.installs[0].history.map(x=>[x.from,x.to]),[['v-up-1','v-up-2']],'install history records from → to');
 ok(vu.history.some(x=>x.action==='method.upgrade'&&x.meta.from==='1.0.0'&&x.meta.to==='1.1.0'),'plan history records the upgrade');
 const vuu=await view(pu2.plan.id);eq(vuu.steps[0].ref.skillVersionId,'v-up-1','the started step of the other plan stays on v1');
 eq(await code(h.ok('POST','/skill-installs/inst-up/upgrade',{toVersionId:'v-up-2',confirm:true})),'STATE_CONFLICT','already on this version');
 // withdrawn: reason and alternative shown; no new plans on it; existing steps continue
 await change('skill_version','v-up-2',d=>({...d,state:'withdrawn',withdrawn:{reason:'第三步说明有误',alternative:'等待 1.1.1',at:stamp}}),'withdrawn');
 vu=await view(pu.plan.id);snaps.withdrawn=vu;const wv=vu.methods.versions.find(x=>x.id==='v-up-2');eq(wv.state,'withdrawn');eq(wv.withdrawn.reason,'第三步说明有误');eq(wv.withdrawn.alternative,'等待 1.1.1');
 eq(await code(h.ok('POST','/guidance',{title:'新计划',skillVersionId:'v-up-2'})),'STATE_CONFLICT','a withdrawn version takes no new plan');
 eq((await h.ok('POST',`/guidance/${pu.plan.id}/attempts`,{stepId:u2,fields:{evidence:'调查报告',unknown_condition:'时区'}})).stepState,'awaiting_feedback','steps of a withdrawn version keep running');
 // disabled for safety: its steps stop, with the reason
 await change('skill_version','v-up-1',d=>({...d,state:'disabled',disabled:{reason:'发现会诱导上传他人资料',at:stamp}}),'disabled');
 const err=await h.http('POST',`/guidance/${pu2.plan.id}/attempts`,{stepId:vuu.steps[0].id,fields:{phenomenon:'a1',unknown:'b1',reason:'c1'}});
 eq(err.body.error.code,'STATE_CONFLICT');ok(err.body.error.message.includes('发现会诱导上传他人资料'),'the stop says why');
 snaps.disabled=await view(pu2.plan.id);eq(snaps.disabled.steps[0].methodStopped.reason,'发现会诱导上传他人资料');
 eq(await code(h.ok('POST',`/guidance/${pu2.plan.id}/steps/${vuu.steps[0].id}/self-report`,{note:'自己做完了'})),'STATE_CONFLICT','no self-report around a disabled method');
 // a paused installation stops new submissions on its steps; reporting stays possible
 await change('skill_install','inst-r',d=>({...d,state:'paused'}),'paused');
 const pav=await view(pa.plan.id);const pa2=pav.steps[1].id;eq(pav.steps[1].installPaused,true,'the page shows the paused method');
 const pe=await h.http('POST',`/guidance/${pa.plan.id}/attempts`,{stepId:pa2,fields:{evidence:'调查报告',unknown_condition:'时区'}});
 eq(pe.body.error.code,'STATE_CONFLICT');ok(pe.body.error.message.includes('暂停或移除'),'and says why');
 await h.ok('POST',`/guidance/${pa.plan.id}/steps/${pa2}/self-report`,{note:'在导师会上确认过'});eq((await view(pa.plan.id)).steps[1].completion.by,'self_report');
 await change('skill_install','inst-r',d=>({...d,state:'active'}),'active');

 // ——— 10 another account sees nothing (T01) ———
 h.setOwner('owner-b');
 for(const [m,p,b] of [['GET',`/guidance/${p2.plan.id}`],['POST',`/guidance/${p2.plan.id}/attempts`,{stepId:d1,fields:{phenomenon:'x1'}}],['POST',`/guidance/${p2.plan.id}/pause`],['POST',`/guidance/${pa.plan.id}/feedback/${af.id}/appeal`,{text:'别人的反馈'}],['POST','/skill-installs/inst-up/upgrade-preview',{toVersionId:'v-up-2'}],['POST','/guidance/from-candidate',{candidateId:'cand-1',confirm:false}],['POST','/guidance',{title:'借用安装',installIds:['inst-1']}]])
  eq(await code(h.ok(m,p,b)),'NOT_FOUND',`owner-b refused: ${m} ${p}`);
 eq((await h.ok('GET','/guidance')).plans,[]);eq((await h.ok('POST','/guidance/recommend',{title:'梳理研究问题'})).options,[],'no one else\'s methods are offered');
 h.setOwner('owner-a');

 // ——— 11 sample space (T15) ———
 await h.ok('POST','/demo/seed',undefined,{demo:true});await h.ok('POST','/demo/seed',undefined,{demo:true});
 const dl=(await h.ok('GET','/guidance',undefined,{demo:true})).plans;eq(dl.filter(p=>p.sample).length,1,'one labelled sample plan, seeding twice adds nothing');
 const dv=await h.ok('GET',`/guidance/${dl.find(p=>p.sample).id}`,undefined,{demo:true});snaps.sample=dv;
 eq(dv.plan.demo,true);ok(dv.steps[0].attempts[0].feedback.every(f=>f.sample),'sample feedback is labelled');
 ok(!(await h.ok('GET','/guidance')).plans.some(p=>p.sample),'the real space does not see sample plans');
 const callsBefore=calls.length;
 const dp=await h.ok('POST','/guidance',{title:'示例里的新任务'},{demo:true});eq(dp.plan.generation,'queued','sample space generates with the sample generator');
 await h.drain();
 const dvv=await h.ok('GET',`/guidance/${dp.plan.id}`,undefined,{demo:true});eq(dvv.plan.generation.sample,true);ok(dvv.steps.every(s=>s.instruction.startsWith('【示例】')),'sample steps are marked');
 eq(calls.length,callsBefore,'the sample space never calls a model');eq(dvv.ai.sample,true);

 // the workbench reads plans and steps in their shared shape
 const wb=await h.ok('GET','/workbench');ok(wb.today.every(x=>x.instruction&&x.planTitle),'today\'s steps come from active plans');
 snaps.completed=await view(p1.plan.id);snaps.allDone=await view(p2.plan.id);snaps.materials=await h.ok('GET','/materials');snaps.cases=await h.ok('GET','/cases');
 const failed=h.sql.prepare("SELECT kind,error_message FROM u_jobs WHERE state='failed'").all();eq(failed,[],'no background job failed');
 // ——— 12 every state has a usable page: the pages render from the API answers above (server-side render, no browser) ———
 const pages=await renderPages(snaps);
 console.log(JSON.stringify({passed:true,checks,modelCalls:calls.length,pagesRendered:pages,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}

/** Renders the 行动指导 pages with recorded API answers: u-api is replaced by a stub that returns them, stylesheets by
 *  empty modules. Checks that each state shows its own page (and buttons) in Chinese and in English. */
async function renderPages(snaps){
 const {registerHooks}=await import('node:module');
 const fix=new Map();globalThis.__ugFix=fix;
 const stub='export const useU=p=>({data:globalThis.__ugFix.get(p)??null,error:null,loading:false,reload:async()=>{},setData(){}});export const u=async()=>null;export const newKey=()=>"k";export const ownMaterials=l=>l;export const setProduct=()=>{};export const currentProduct=()=>null;export const useSpace=()=>"real";export const setSpace=()=>{};export const currentSpace=()=>"real";export const setOwnerKey=()=>{};export const localDraftScope=(kind,id)=>["ssr",kind,id].join(":");export const uploadFile=async()=>({});export const importFromUrl=async()=>({});export const readStoredPdf=async()=>({});export const downloadStoredMaterial=async()=>{};';
 registerHooks({resolve(spec,ctx,next){
  if(spec==='./u-api'&&ctx.parentURL?.includes('/components/unified/'))return{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true};
  if(spec.endsWith('.css'))return{url:'data:text/javascript,export%20default%20%7B%7D',shortCircuit:true};
  return next(spec,ctx);}});
 Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}},configurable:true,writable:true});
 const React=await import('react');const {renderToString}=await import('react-dom/server');
 const G=await import('../../components/unified/u-guide.tsx');const I=await import('../../components/poju/poju-i18n.tsx');
 const {WorkspaceCtx}=await import('../../components/products/product-context.ts');
 const go=()=>{};let n=0;
 const plan=(v,extra={},focused=false)=>{fix.clear();fix.set(`/guidance/${v.plan.id}`,v);fix.set('/materials',snaps.materials);fix.set(`/reminders?planId=${v.plan.id}`,{reminders:v.reminders,channels:[{channel:'in_app',connected:true,label:'站内提醒'},{channel:'email',connected:false,label:'邮件（未接通）'},{channel:'push',connected:false,label:'推送（未接通）'}],defaultOff:true});
  for(const [k,x] of Object.entries(extra))fix.set(k,x);n++;const page=React.createElement(G.GuidePlan,{id:v.plan.id,go,embedded:focused});return renderToString(focused?React.createElement(WorkspaceCtx.Provider,{value:true},page):page);};
 const has=(html,...xs)=>{for(const x of xs)ok(html.includes(x),`page shows "${x}"`);};
 has(plan(snaps.empty),'这个计划还没有步骤','AI 指导和评分暂不可用','添加自己的步骤','订阅提醒');
 has(plan(snaps.needsHuman),'现在最重要的一步','人工复核','记录复核结果','待人工复核');
 has(plan(snaps.unscored),'AI 复核','未评分','AI 接通后，重新请求复核');
 has(plan(snaps.revise),'一次最有用的指导','先改这一处','自动反馈','AI 复核','我认为这条判断有误','全部版本（1）');
 has(plan(snaps.draft),'帮我起草','AI 代拟稿已准备好','用草稿填入');
 has(plan(snaps.queued),'步骤正在后台生成');
 has(plan(snaps.fromRoute),'从探索路线转入','带入的硬约束','约一位数据分析师做 30 分钟访谈');
 has(plan(snaps.blocked),'这一步需要调整','等待外部回应','重新探索路线','不会自动开始','条件已具备，继续这一步','外部门槛');
 has(plan(snaps.paused),'计划已暂缓','继续');
 has(plan(snaps.upgrade),'有新版本 v1.1.0','查看升级影响','暂不升级');
 has(plan(snaps.withdrawn),'已被作者撤回','第三步说明有误','等待 1.1.1');
 has(plan(snaps.disabled),'因安全原因已停用','发现会诱导上传他人资料');
 has(plan(snaps.completed),'计划已完成','作品检查通过');
 has(plan(snaps.allDone),'所有步骤都已完成或已跳过','可以把这个计划标为完成','人工确认完成');
 has(plan(snaps.sample),'示例内容','示例内容（不是 AI）');
 ok(!plan(snaps.paused).includes('提交这一步的内容'),'a paused plan offers no submission form');
 ok(!plan(snaps.disabled).includes('提交修改后的版本'),'a stopped method offers no submission form');
 // Focused workbench uses the same real GuidePlan fixtures: editing is primary, standards stay visible,
 // supplementary explanations remain available, and pause/withdrawal still removes the submit form.
 for(const key of ['revise','needsHuman','unscored','draft']){
  const html=plan(snaps[key],{},true),formAt=html.indexOf('class="ug-form ug-submit"'),howAt=html.indexOf('<details class="ug-step-guidance">');
  ok(formAt>=0,'focused '+key+' preserves the actual editable submission form');
  ok(howAt>formAt,'focused '+key+' puts editable work before supplementary explanation');
  ok(html.indexOf('class="ug-focused-standard"')<formAt,'focused '+key+' keeps completion criteria before submission');
  has(html,'<summary>怎么做</summary>','class="ug-workspace-tools"','资料','方法','计划','<textarea');
 }
 // Exact built-in Japan intake fields offer explicit choices; existing custom/multiline work stays editable.
 for(const [i,fields] of [['入学年月','学位','研究方向','选拔类别'],['入学時期','課程','研究テーマ','選抜区分'],['Entry term','Degree','Research direction','Admission category']].entries()){
  const fixture=structuredClone(snaps.revise),step=fixture.steps.find(x=>x.id===fixture.current.stepId);
  fixture.plan.japan={refs:[],targetYear:'',degree:'',direction:'',category:''};fixture.plan.draftFrom=null;step.kind='prepare';step.artifact.fields=fields;step.attempts=[];step.tip=null;step.state='awaiting_submission';step.rule={type:'required_fields',fields};step.ref={};step.methodRef=null;step.id='japan-target-'+i;fixture.current.stepId=step.id;
  const html=plan(fixture,{},true),form=html.match(/<form class="ug-form ug-submit"[\s\S]*?<\/form>/)?.[0]??'';
  eq((form.match(/<select/g)??[]).length,5,'Japan target offers year/month and three option fields '+i);ok(!form.includes('<textarea'),'empty target needs no free typing '+i);ok(form.includes('value="" selected=""'),'default choices remain unselected '+i);
  fixture.plan.japan=null;ok(!plan(fixture,{},true).includes('<input type="text"'),'same labels in non-Japan work stay multiline '+i);
  fixture.plan.japan={refs:[],targetYear:'',degree:'',direction:'',category:''};step.kind='custom';ok(!plan(fixture,{},true).includes('<input type="text"'),'custom author step stays multiline '+i);step.kind='prepare';
  step.attempts=[{id:'prior-'+i,n:1,fields:{[fields[0]]:'unsure\n確認中'},materialIds:[],feedback:[],aiDrafted:false,review:{state:'not_needed'}}];
  const prior=plan(fixture,{},true).match(/<form class="ug-form ug-submit"[\s\S]*?<\/form>/)?.[0]??'';eq((prior.match(/<textarea/g)??[]).length,1,'existing multiline entry remains an editable Other textarea '+i);ok(prior.includes('unsure\n確認中'),'existing multiline value preserved '+i);
 }
 const focusedRevision=plan(snaps.revise,{},true);
 ok(focusedRevision.indexOf('先改这一处')<focusedRevision.indexOf('class="ug-form ug-submit"'),'focused revision keeps the actionable quality feedback before editing');
 for(const key of ['paused','disabled'])ok(!plan(snaps[key],{},true).includes('class="ug-form ug-submit"'),'focused '+key+' cannot gain a submit form');
 fix.clear();fix.set('/guidance',snaps.home);fix.set('/health',snaps.health);fix.set('/cases',snaps.cases);fix.set('/materials',snaps.materials);n++;
 has(renderToString(React.createElement(G.GuideHome,{go})),'开始一项新任务','指导我做','帮我起草','推荐适合的方法','AI 尚未连接');
 fix.clear();fix.set('/notices',{notices:[]});fix.set('/reminders',{reminders:[],channels:[],defaultOff:true});n++;
 has(renderToString(React.createElement(G.Inbox,{go})),'还没有提醒','提醒默认关闭');
 // English: interface text comes from the catalog
 ok(await I.setLang('en'),'English catalog loads');
 has(plan(snaps.revise),'The most important step now','Automatic feedback','AI review');
 // Chinese left on an English page may only be the person's own data (titles, their words, author text) from the API.
 const HAN=/[㐀-鿿]/;
 const esc=x=>x.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#x27;');
 const leaks=(html,snap)=>{
  const ui=html.replace(/<[^>]+>/g,'\n').split('\n').map(x=>x.trim()).filter(x=>HAN.test(x));
  const vals=[];const walk=v=>{if(typeof v==='string'){if(HAN.test(v))vals.push(v);}else if(v&&typeof v==='object')Object.values(v).forEach(walk);};walk(snap);vals.sort((x,y)=>y.length-x.length);
  return ui.filter(x=>{let r=x;for(const v of vals){r=r.split(v).join('');r=r.split(esc(v)).join('');}return HAN.test(r);});
 };
 for(const k of ['revise','blocked','upgrade','needsHuman','empty','unscored','draft','fromRoute','queued','paused','withdrawn','disabled','completed','allDone','sample'])
  // material titles are the person's own words: the G06 picker lists them (2026-11-14)
  eq(leaks(plan(snaps[k]),{plan:snaps[k],materials:snaps.materials}),[],'no Chinese interface text left on the English page: '+k);
 fix.clear();fix.set('/guidance',snaps.home);fix.set('/health',snaps.health);fix.set('/cases',snaps.cases);fix.set('/materials',snaps.materials);
 eq(leaks(renderToString(React.createElement(G.GuideHome,{go})),snaps),[],'English home page');
 fix.clear();fix.set('/notices',{notices:[]});fix.set('/reminders',{reminders:[],channels:[],defaultOff:true});
 eq(leaks(renderToString(React.createElement(G.Inbox,{go})),{}),[],'English inbox');
 await I.setLang('zh');
 return n;
}
