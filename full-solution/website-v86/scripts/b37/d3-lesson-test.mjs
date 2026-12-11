// v3 D3 教学 Skill 制作 (2026-11-14), first batch: where a learner starts (the method's `entries`, as in the handoff's
// example method) and the learner's entry to a fixed version (M06, GET /skill-versions/:id/lesson). A learner who
// starts from "I have a version already" or "already fluent" begins at the author's step for that; the steps before
// it are recorded as not done with the reason — never as passed — and the plan cannot be completed without the rest.
// The entry page shows the learner's own plans and where each stands; a withdrawn version shows its reason and cannot
// start anything new; a newer version is pointed to. The format check refuses an entry that points nowhere; export
// writes the entries into SKILL.md. Another account sees nothing. In-memory database, synthetic clock, no model.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-14T06:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'d3-a',clock});
const {commit}=await import('../../lib/server/unified/db.ts');
const {guidanceSchema,structuralProblems,entryTargets}=await import('../../lib/unified/skill-schema.ts');
const ctx=(owner='d3-a')=>({db:h.db,owner,account:owner,demo:false,lang:'zh',env:{},requestId:'t',now:clock.now});
const put=async(kind,id,data,state='',extra={})=>{await commit(ctx(),{create:[{kind,id,data,state,...extra}]});return id;};
const version=(id,skillId,g,state='published',extra={})=>put('skill_version',id,{skillId,version:g.version,guidance:g,contentHash:'h-'+id,publishedAt:new Date(t).toISOString(),testRunIds:[],state,withdrawn:null,disabled:null,changelog:g.changelog,system:false,...extra},state);
const code=x=>x.body?.error?.code;
const sample=JSON.parse(readFileSync(new URL('../../examples/unified/sample-guidance-skill.json',import.meta.url),'utf8'));
// the platform's sample method has two steps; a third (a copy of the second) makes three distinct starting points
const two=sample.steps[1],third={...two,id:'verify-result',transitions:two.transitions.map(x=>({...x,next:x.next===two.id?'verify-result':x.next}))};
const base={...sample,steps:[sample.steps[0],{...two,transitions:two.transitions.map(x=>x.next==='END'?{...x,next:'verify-result'}:x)},third]};
try{
 ok(base.steps.length===3&&guidanceSchema.safeParse(base).success&&!structuralProblems(base).length,'a valid three-step method');
 const [s1,s2,s3]=base.steps.map(s=>s.id);const last=base.steps.at(-1).id;
 const g1={...base,version:'1.0.0',entries:{blank:s1,has_work:s2,advanced:last,mobile_preview:s1}};
 // ——— the format ———
 ok(guidanceSchema.safeParse(g1).success,'entries are part of the method format');
 eq(entryTargets(g1),{blank:s1,has_work:s2,advanced:last,mobile_preview:s1},'each entry names a step');
 eq(entryTargets({...base}),{blank:s1,has_work:null,advanced:null,mobile_preview:null},'without entries only "from the beginning" is offered');
 eq(guidanceSchema.safeParse({...g1,entries:{blank:s1,later:s2}}).success,false,'an unknown kind of entry is refused');
 eq(structuralProblems({...g1,entries:{advanced:'no-such-step'}}).map(p=>p.code),['entry_target'],'an entry pointing at no step is a publishing problem');
 const {exportFiles}=await import('../../lib/unified/skill-package.ts');
 const out=exportFiles(g1,{contentHash:'h',testRun:null});const md=out['SKILL.md']??out.files?.['SKILL.md'];
 ok(md.includes('学习者从哪里开始')&&md.includes('→ '+s2),'SKILL.md says where learners start');
 // ——— a published version and its entry page ———
 await version('v1','sample-skill',g1);
 const tools=g1.permissions.tools;
 let L=await h.ok('GET','/skill-versions/v1/lesson');
 eq([L.action,L.mine,L.newer],['start',[],null],'nothing started yet: the page offers to start');
 eq(L.entries.map(x=>[x.kind,x.stepId,x.n]),[['blank',s1,1],['has_work',s2,2],['advanced',last,base.steps.length],['mobile_preview',s1,1]],'each entry with the step it starts at');
 eq(L.version.tools,tools,'and what the method would use');
 // ——— start from "already fluent" ———
 eq(code(await h.http('POST','/guidance',{title:g1.title,skillVersionId:'v1',grantTools:tools,entry:'later',generate:false},{idem:'d3-start-bad1'})),'VALIDATION_FAILED','an entry the format does not know is refused');
 const pa=await h.ok('POST','/guidance',{title:g1.title,goal:g1.goals[0],skillVersionId:'v1',grantTools:tools,entry:'advanced',generate:false},{idem:'d3-start-0001'});
 let P=await h.ok('GET','/guidance/'+pa.plan.id);
 const byRef=id=>P.steps.find(s=>s.ref.stepId===id);
 eq(P.plan.entry,'advanced','the plan remembers where the learner started');
 eq(P.plan.currentStepId,byRef(last).id,'the current step is the entry\'s step');
 const before=P.steps.filter(s=>s.order<byRef(last).order);
 ok(before.length===base.steps.length-1&&before.every(s=>s.skipped?.reason==='从“我已经熟练”开始，这一步没有做。'&&s.state==='not_started'),'the steps before it are recorded as not done, with the reason — not as passed');
 eq(P.plan.skipped.length,before.length,'and listed on the plan');
 eq([P.completion.ok,P.completion.remaining.map(r=>r.id)],[false,[byRef(last).id]],'the plan cannot be completed without doing the entry\'s step, which is all that remains');
 // ——— start from "I have a version already" ———
 const pb=await h.ok('POST','/guidance',{title:g1.title,skillVersionId:'v1',grantTools:tools,entry:'has_work',generate:false},{idem:'d3-start-0002'});
 P=await h.ok('GET','/guidance/'+pb.plan.id);
 eq([P.plan.currentStepId,P.steps.filter(s=>s.skipped).length],[P.steps.find(s=>s.ref.stepId===s2).id,1],'starts at the author\'s step for an existing version; one step before it not done');
 // ——— from the beginning: nothing skipped ———
 const pc=await h.ok('POST','/guidance',{title:g1.title,skillVersionId:'v1',grantTools:tools,entry:'blank',generate:false},{idem:'d3-start-0003'});
 P=await h.ok('GET','/guidance/'+pc.plan.id);eq([P.steps.filter(s=>s.skipped).length,P.plan.currentStepId],[0,P.steps.find(s=>s.ref.stepId===s1).id],'from the beginning nothing is skipped');
 // without an entry, as before
 const pd=await h.ok('POST','/guidance',{title:g1.title,skillVersionId:'v1',grantTools:tools,generate:false},{idem:'d3-start-0004'});
 P=await h.ok('GET','/guidance/'+pd.plan.id);eq([P.plan.entry??null,P.steps.filter(s=>s.skipped).length],[null,0],'a plan started without an entry is as before');
 // ——— the entry page shows the learner's own plans ———
 L=await h.ok('GET','/skill-versions/v1/lesson');
 eq(L.action,'continue','with plans under way the page offers to continue');
 eq(L.mine.length,4,'all four plans with this version');
 const ma=L.mine.find(x=>x.id===pa.plan.id);eq([ma.entry,ma.skipped,ma.done,ma.total],['advanced',base.steps.length-1,0,base.steps.length],'each with where it started and where it stands');
 ok(ma.current&&ma.current.instruction.length>0,'and its current step');
 // ——— a newer version is pointed to; a withdrawn one starts nothing new ———
 await version('v2','sample-skill',{...g1,version:'1.1.0'});
 eq((await h.ok('GET','/skill-versions/v1/lesson')).newer,{id:'v2',version:'1.1.0'},'a newer published version is pointed to');
 const {get}=await import('../../lib/server/unified/db.ts');const v1=await get(ctx(),'skill_version','v1');
 await commit(ctx(),{change:[{rec:v1,state:'withdrawn',data:{...v1.data,state:'withdrawn',withdrawn:{reason:'规则写错了',at:new Date(t).toISOString(),alternativeVersionId:'v2'}}}]});
 L=await h.ok('GET','/skill-versions/v1/lesson');
 eq([L.version.state,L.version.withdrawn.reason],['withdrawn','规则写错了'],'a withdrawn version says so, with the reason');
 eq(L.mine.length,4,'the learner\'s own plans are still listed');
 eq(code(await h.http('POST','/guidance',{title:g1.title,skillVersionId:'v1',grantTools:tools,entry:'blank',generate:false},{idem:'d3-start-0005'})),'STATE_CONFLICT','nothing new starts from a withdrawn version');
 // a version without entries offers only the beginning
 await version('v3','other-skill',{...base,skill_id:'other-skill',version:'1.0.0'});
 eq((await h.ok('GET','/skill-versions/v3/lesson')).entries.map(x=>x.kind),['blank'],'a method without entries offers only the beginning');
 eq(code(await h.http('POST','/guidance',{title:base.title,skillVersionId:'v3',grantTools:tools,entry:'advanced',generate:false},{idem:'d3-start-0006'})),'VALIDATION_FAILED','and refuses an entry it does not offer');
 // ——— after the D3 review ———
 eq(entryTargets({...base,entries:{blank:s2}}).blank,s1,'"还没做过" always starts at the first step');
 eq(structuralProblems({...g1,entries:{blank:s2}}).map(p=>p.code),['entry_blank'],'a draft pointing it elsewhere cannot be published');
 ok(structuralProblems({...g1,entries:{advanced:'gone'}})[0].message.includes('已经熟练'),'a dangling entry is named by its label');
 eq(code(await h.http('POST','/guidance',{title:'没有方法',entry:'advanced',generate:false},{idem:'d3-nomethod-1'})),'VALIDATION_FAILED','a starting point needs a method');
 // an upgrade that adds a step before the entry's step: that step was not done either, for the entry's reason
 {const w={...base.steps[0],id:'warm-up',transitions:base.steps[0].transitions.map(x=>({...x,next:x.next===s1?'warm-up':s1}))};
  const gU={...g1,version:'2.0.0',steps:[w,...g1.steps],entries:{...g1.entries,blank:'warm-up'}};
  eq(structuralProblems({...gU,entries:g1.entries}).map(p=>p.code),['entry_blank'],'a new first step makes an old explicit "还没做过" unpublishable until it is cleared');ok(guidanceSchema.safeParse(gU).success&&!structuralProblems(gU).length,'a valid newer version with a new first step '+JSON.stringify([guidanceSchema.safeParse(gU).error?.issues?.slice(0,2),structuralProblems(gU)]));
  await version('vU','sample-skill',gU);
  const inst=(await h.ok('GET','/guidance/'+pa.plan.id)).methods.installs[0].id;
  await h.ok('POST','/skill-installs/'+inst+'/upgrade-preview',{toVersionId:'vU'});
  await h.ok('POST','/skill-installs/'+inst+'/upgrade',{toVersionId:'vU',confirm:true});
  const PU=await h.ok('GET','/guidance/'+pa.plan.id);const wu=PU.steps.find(s=>s.ref.stepId==='warm-up');
  eq(wu?.skipped?.reason,'从“我已经熟练”开始，这一步没有做。','the new step before the entry gets the entry\'s reason');
  // the old link still shows the plan, now on the new version
  const LO=await h.ok('GET','/skill-versions/v1/lesson');const mo=LO.mine.find(x=>x.id===pa.plan.id);
  eq([mo?.versionId,mo?.version],['vU','2.0.0'],'an old version\'s page still lists a plan that moved to a newer version, with that version');
  // a version disabled for safety offers nothing: no start, no continue, no steps
  const {get:get2}=await import('../../lib/server/unified/db.ts');const vu=await get2(ctx(),'skill_version','vU');
  await commit(ctx(),{change:[{rec:vu,state:'disabled',data:{...vu.data,state:'disabled',disabled:{reason:'安全检查',at:new Date(t).toISOString()}}}]});
  const LD=await h.ok('GET','/skill-versions/vU/lesson');
  eq([LD.action,LD.version.steps],['unavailable',[]],'a disabled version offers nothing and does not show its steps');
  eq((await h.ok('GET','/skill-versions/v1/lesson')).mine.find(x=>x.id===pa.plan.id).versionState,'disabled','and a plan on it is shown as such');}
 // ——— an author's trial in the learner player (M04) ———
 {const tr=await h.ok('POST','/guidance',{title:'试学：'+g1.title,skillVersionId:'v2',grantTools:tools,entry:'advanced',generate:false,trial:true},{idem:'d3-trial-0001'});
  const TP=await h.ok('GET','/guidance/'+tr.plan.id);eq([TP.plan.trial,TP.plan.entry],[true,'advanced'],'a trial plan, from the chosen starting point, in the same player');
  const listed=(await h.ok('GET','/guidance')).plans.map(p=>p.id);ok(!listed.includes(tr.plan.id)&&listed.includes(pb.plan.id),'trials are kept out of the own plan list');
  ok(!(await h.ok('GET','/skill-versions/v2/lesson')).mine.some(x=>x.id===tr.plan.id),'and out of the learner progress');
  eq(code(await h.http('POST','/guidance',{title:'试学',trial:true,generate:false},{idem:'d3-trial-0002'})),'VALIDATION_FAILED','a trial needs a method version');
  const wb=await h.ok('GET','/workbench');ok(!JSON.stringify(wb.cases??[]).includes('试学：'),'a trial is not one of the author matters on the workbench');
  {const rr=await h.http('POST','/reminders',{planId:tr.plan.id,title:'提醒',channel:'in_app',timezone:'Asia/Tokyo',rule:{kind:'daily',time:'09:00'}},{idem:'d3-trial-rem1'});eq([rr.body.error?.code,rr.body.error?.message],['VALIDATION_FAILED','试学不设提醒。'],'trials have no reminders');}}
 // ——— another account ———
 eq(code(await h.http('GET','/skill-versions/v2/lesson',undefined,{owner:'d3-b'})),'NOT_FOUND','another account cannot open it');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
