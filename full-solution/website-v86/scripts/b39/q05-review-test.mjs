// v3 Q05 after the independent review (2026-11-15): the lesson shows the version the learner works on (after an upgrade,
// with an own step put first, and once the plan is finished); a place saved on another version is not applied to this
// one; a long text alternative is grouped, never cut; table row numbers stay beside their lines when a cell is empty,
// and extra rows are named by them; a version whose content cannot be read says so (not "disabled").
// In-memory database, synthetic clock, no model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
import {lessonGuidance} from './lesson-fixture.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-15T02:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'own-r',clock});
const {commit}=await import('../../lib/server/unified/db.ts');
const {lessonParts}=await import('../../lib/server/unified/guide.ts');
const {reconcileTable}=await import('../../lib/unified/table-check.ts');
const ctx={db:h.db,owner:'own-r',account:'own-r',demo:false,lang:'zh',env:{},requestId:'t',now:clock.now};
const put=(kind,id,data,state='')=>commit(ctx,{create:[{kind,id,data,state}]});
const ver=(id,g,extra={})=>put('skill_version',id,{skillId:g.skill_id,version:g.version,guidance:g,contentHash:'h-'+id,publishedAt:new Date(t).toISOString(),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:'',system:false,...extra},'published');
const code=x=>x.body?.error?.code;
try{
 // ——— a long text alternative is grouped into at most 40 parts; nothing is left out ———
 const rows=['order,sku,amount',...Array.from({length:55},(_,i)=>`A${101+i},X,${i+1}`)].join('\n');
 const parts=lessonParts(rows);
 ok(parts.length<=40,'at most 40 parts ('+parts.length+')');
 eq(parts.join('\n'),rows,'every line is still there, in order');
 ok(parts.at(-1).includes('A155'),'the last row is in the last part');
 eq(lessonParts('第一段\n\n第二段'),['第一段','第二段'],'paragraphs stay paragraphs');

 // ——— the version the lesson shows ———
 const g1=lessonGuidance('1.0.0');
 const g2=lessonGuidance('1.1.0');g2.materials[0]={...g2.materials[0],title:'录屏（新版，两段）',excerpt:'新版第一段\n\n新版第二段'};
 await ver('v1',g1);
 await put('skill_install','inst',{skillId:g1.skill_id,skillVersionId:'v1',purpose:'测试',dataScope:'explicit_project_materials',planId:null,state:'active',grantedTools:['form','artifact_check'],installedAt:new Date(t).toISOString(),history:[]},'active');
 const p=(await h.ok('POST','/guidance',{title:'订单表练习',installIds:['inst'],generate:false},{idem:'qr-plan-0001'})).plan.id;
 let v=await h.ok('GET','/guidance/'+p);
 eq(v.lesson.versionId,'v1','at first: the installed version');
 await h.ok('PUT','/guidance/'+p+'/position',{stepId:v.lesson.stepId,materialId:'clip',part:3,device:'phone'});
 await h.ok('POST',`/guidance/${p}/attempts`,{stepId:v.steps[0].id,fields:{copy_name:'订单表-工作副本'}},{idem:'qr-at-0001'});
 await ver('v2',g2);
 await h.ok('POST','/skill-installs/inst/upgrade',{toVersionId:'v2',confirm:true});
 v=await h.ok('GET','/guidance/'+p);
 eq([v.steps[0].ref.skillVersionId,v.steps[0].state,v.lesson.versionId],['v1','completed','v2'],'after the upgrade: the done step stays on v1, the lesson shows v2');
 eq([v.lesson.position.sameVersion,v.lesson.position.materialId,v.lesson.position.part,v.lesson.position.versionId],[false,null,null,'v1'],'a place saved on v1 is not applied to v2 (its part 4 does not exist there)');
 await h.ok('POST','/guidance/'+p+'/steps',{instruction:'先把自己的表另存一份备份，再继续下一步。',doneWhen:'备份文件已经存在',fields:['backup'],before:v.plan.currentStepId});
 v=await h.ok('GET','/guidance/'+p);
 ok(!v.steps.find(s=>s.id===v.plan.currentStepId).ref.skillVersionId,'the current step is the learner\'s own');
 eq(v.lesson.versionId,'v2','the lesson still shows the version of the next method step, not the finished v1 step');
 const saved=(await h.ok('PUT','/guidance/'+p+'/position',{stepId:v.lesson.stepId,materialId:'clip',part:1,device:'desktop'})).position;
 eq([saved.versionId,saved.part],['v2',1],'a place saved now belongs to v2');
 eq(code(await h.http('PUT','/guidance/'+p+'/position',{stepId:v.lesson.stepId,materialId:'clip',part:2,device:'desktop'})),'VALIDATION_FAILED','v2\'s recording has two parts');
 // a finished plan shows its latest version
 for(const s of v.steps.filter(x=>x.state!=='completed'&&!x.skipped))await h.ok('POST',`/guidance/${p}/steps/${s.id}/skip`,{reason:'测试：跳过'});
 v=await h.ok('GET','/guidance/'+p);
 eq([v.plan.currentStepId,v.lesson.versionId],[null,'v2'],'with no current step: the latest version');

 // ——— a version whose content cannot be read ———
 const g3=lessonGuidance('1.2.0');await ver('v3',g3);
 await put('skill_install','inst-3',{skillId:g3.skill_id,skillVersionId:'v3',purpose:'测试',dataScope:'none',planId:null,state:'active',grantedTools:['form','artifact_check'],installedAt:new Date(t).toISOString(),history:[]},'active');
 const p3=(await h.ok('POST','/guidance',{title:'之后读不出的版本',installIds:['inst-3'],generate:false},{idem:'qr-plan-0002'})).plan.id;
 const {get}=await import('../../lib/server/unified/db.ts');const rec=await get(ctx,'skill_version','v3');
 await commit(ctx,{change:[{rec,data:{...rec.data,guidance:{...rec.data.guidance,steps:'not steps'}}}]});
 const vb=await h.ok('GET','/guidance/'+p3);
 eq([vb.lesson.stopped,vb.lesson.materials],['这个版本的内容不完整。',null],'a version whose content cannot be read is called incomplete, not disabled, and shows no material');

 // ——— table rows ———
 const ref='行号,order,sku,amount\n27,A1,P1,10\n28,A1,P2,5\n';
 const r=reconcileTable({result:'行号,order,sku,amount\n27,A1,P1,10\n,A1,P1,10\n31,A1,P1,10\n28,A1,P2,5\n32,Z9,Q,1\n',reference:ref,keyColumns:['order','sku'],amountColumn:'amount',expectedDifference:0});
 const dup=r.findings.find(f=>f.code==='duplicate');
 eq(dup.at,'第 2、3、4 行（表中行号 27、?、31）','an empty row cell keeps its place: line 4 is row 31');
 const add=r.findings.find(f=>f.code==='added');
 eq([add.message,add.at],['多出 Z9 / Q（第 6 行，表中行号 32）：原表里没有这个组合。','第 6 行（表中行号 32）'],'an extra row is named by its sheet row in the message too');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
