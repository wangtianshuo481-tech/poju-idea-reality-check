// v3 G06 scopes (2026-11-15): 「个人默认」 — up to five of the person's own readable materials, set explicitly, that every
// new goal starts with and every try reads (not an author's trial of their own method; existing goals unchanged; a
// deleted default is no longer used) — and 「一次试做」 — materials for one try, read when its action is drafted and not
// carried into the goal it may become. In-memory database, synthetic clock and model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-15T09:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'sc-a',clock});
const code=x=>x.body?.error?.code;
const enc=new TextEncoder();
async function upload(name,text,o={}){const b=enc.encode(text);const up=await h.ok('POST','/materials/upload-url',{filename:name,size:b.length,license:'own_work',product:'selves'},o);
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),b,o);await h.ok('POST',`/materials/${up.material.id}/process`,{},o);await h.drain();return up.material.id;}
const calls=[];
const caller=async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);calls.push({name,input});
 if(name==='guide_steps')return reply({steps:[{action:'用两句话讲清楚你做过的一个项目：做了什么、结果怎样',why:'面试最常从项目开始问',inputs:[],artifact:'两句话的项目介绍',fields:['项目两句话'],done_when:'两句话里有你的角色、动作和一个可核实的结果',exit_when:'想不出项目时，先写最近做过的一件事',kind:'try'}]});
 throw new Error('unexpected model call '+name);};
const budget={version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-14'}]};
try{
 const cv=await upload('简历.txt','简历（合成）：做过两年运营，熟悉 SQL 和看板，带过一次活动复盘。');
 const notes=await upload('面试笔记.txt','面试笔记（合成）：面试官先问负责的部分，再问结果的数字。');
 const once=await upload('岗位描述.txt','岗位描述（合成）：需要能独立完成数据分析报告，并向业务方讲清结论。');
 // ——— setting the defaults ———
 let d=await h.ok('GET','/guidance/defaults');eq([d.version,d.materialIds],[0,[]],'no defaults at first');
 const existing=(await h.ok('POST','/guidance',{title:'已有的目标',generate:false},{idem:'sc-goal-0001'})).plan.id;
 d=await h.ok('PUT','/guidance/defaults',{version:0,materialIds:[cv,notes]});eq([d.version,d.materialIds,d.materials.map(m=>m.title)],[1,[cv,notes],['简历','面试笔记']],'the person sets two defaults');
 eq(code(await h.http('PUT','/guidance/defaults',{version:0,materialIds:[cv]})),'VERSION_CONFLICT','a stale edit is refused');
 eq(code(await h.http('PUT','/guidance/defaults',{version:1,materialIds:[cv,notes,once,cv,notes,once]})),'VALIDATION_FAILED','at most five');
 const other=await upload('别人的.txt','别人的资料（合成）：不应该被另一个账户用到的内容。',{owner:'sc-b'});
 eq(code(await h.http('PUT','/guidance/defaults',{version:1,materialIds:[other]})),'NOT_FOUND','another account\'s material cannot be a default');
 // ——— a new goal starts with them; a goal made before does not change ———
 const g=(await h.ok('POST','/guidance',{title:'英语面试',generate:false},{idem:'sc-goal-0002'})).plan.id;
 let P=await h.ok('GET','/guidance/'+g);eq([P.plan.materialIds,P.plan.defaultMaterialIds],[[cv,notes],[cv,notes]],'a new goal starts with the defaults, marked as such');
 const g2=(await h.ok('POST','/guidance',{title:'作品集',generate:false,materialIds:[notes]},{idem:'sc-goal-0003'})).plan.id;
 P=await h.ok('GET','/guidance/'+g2);eq([P.plan.materialIds,P.plan.defaultMaterialIds],[[notes,cv],[cv]],'a material chosen for the goal is not counted twice');
 eq((await h.ok('GET','/guidance/'+existing)).plan.materialIds,[],'a goal made before the defaults is unchanged');
 // ——— one try: its own material and the defaults are read; the goal it becomes gets the defaults only ———
 h.setDeps({caller});await h.ok('PUT','/settings/budget',{version:0,config:budget});
 const tr=(await h.ok('POST','/guidance/trials',{goal:'我想练英语面试，开口容易卡',materialIds:[once]},{idem:'sc-trial-0001'})).trial;
 eq(tr.materialIds,[once],'the try keeps the material chosen for it');
 await h.drain();
 const steps=calls.filter(x=>x.name==='guide_steps').at(-1);
 eq(steps.input.materials.map(m=>m.title).sort(),['岗位描述','简历','面试笔记'].sort(),'drafting the try reads its own material and the defaults');
 const c=await h.ok('POST','/guidance/trials/'+tr.id+'/continue',{},{idem:'sc-cont-0001'});
 P=await h.ok('GET','/guidance/'+c.plan.id);
 eq([P.plan.materialIds.includes(once),P.plan.materialIds.sort()],[false,[cv,notes].sort()],'the goal it becomes has the defaults, not the one-try material');
 const notReady=(await h.ok('POST','/materials/upload-url',{filename:'空.txt',size:4,license:'own_work',product:'selves'})).material.id;
 eq(code(await h.http('POST','/guidance/trials',{goal:'想试试写周报',materialIds:[notReady]},{idem:'sc-trial-0002'})),'STATE_CONFLICT','a material not yet read cannot be used for a try');
 // ——— a default deleted later is no longer used, and is listed as gone ———
 await h.ok('DELETE','/materials/'+notes);
 d=await h.ok('GET','/guidance/defaults');eq(d.materials.map(m=>[m.id,m.gone]),[[cv,false],[notes,true]],'a deleted default is listed as gone');
 const g3=(await h.ok('POST','/guidance',{title:'第三个目标',generate:false},{idem:'sc-goal-0004'})).plan.id;
 eq((await h.ok('GET','/guidance/'+g3)).plan.materialIds,[cv],'and a new goal no longer gets it');
 // ——— not for a goal in an existing matter, nor a route carried from an exploration; another product's material is refused ———
 const caseOf=(await h.ok('GET','/guidance/'+existing)).plan.caseId;
 const inCase=(await h.ok('POST','/guidance',{title:'同一事项里的目标',caseId:caseOf,generate:false},{idem:'sc-goal-0005'})).plan.id;
 eq((await h.ok('GET','/guidance/'+inCase)).plan.materialIds,[],'a goal in an existing matter (a 分身\'s, or one chosen) does not get the defaults: consent is per matter');
 const {commit}=await import('../../lib/server/unified/db.ts');
 const ctx={db:h.db,owner:'sc-a',account:'sc-a',demo:false,lang:'zh',env:{},requestId:'t',now:clock.now};
 const put=async(kind,id,data,state='',extra={})=>{await commit(ctx,{create:[{kind,id,data,state,...extra}]});return id;};
 await put('case','case-r',{title:'路线',goal:'',status:'active',createdFrom:null},'active');
 await put('exploration_run','run-r',{caseId:'case-r',snapshotId:'',question:'转岗',title:'转岗',statement:'',constraints:[],avoid:[],state:'completed',stage:'deliver',packageId:'pkg-r',budget:{currency:'USD'},notes:[],gaps:[]},'completed',{caseId:'case-r'});
 await put('candidate_plan','cand-r',{runId:'run-r',branchIds:['b1'],title:'先做一个内部项目',summary:'用内部项目证明能力',whyFits:'',premises:[],needs:{cost:{min:null,max:null,currency:'USD'},weeklyHours:{min:null,max:null},earliestDone:null,incomeDuring:{min:null,max:null,currency:'USD',per:'month'},requires:[],tags:[],reversibility:'easy',months:{min:null,max:null}},
  dependencies:[],risks:[],counterexamples:[],unknowns:[],failureConditions:['一个月没有进展'],firstValidation:{action:'和主管确认可以做的内部项目',artifact:'一页确认记录',doneWhen:'主管同意一个项目',cost:'几乎为零'},fallback:'',evidenceIds:[],constraint:'pass',checks:[],evidenceCoverage:0,recommended:true,dropped:null,claimIds:[],mergedInto:null},'',{parentId:'run-r',caseId:'case-r'});
 await put('decision_package','pkg-r',{runId:'run-r',caseId:'case-r',version:1,frozenAt:new Date(t).toISOString(),question:'转岗',snapshotHash:'s',candidates:['cand-r'],dropped:[],unknowns:[],sources:[],firstAction:null,counts:{},gaps:[],diffFrom:null,alsoConsidered:[],gatherActions:[],contentHash:'h0',note:null,frozen:{candidates:[{id:'cand-r',title:'先做一个内部项目',evidenceCoverage:0}]},demo:false},'frozen',{parentId:'run-r',caseId:'case-r'});
 const pv=await h.ok('POST','/guidance/from-candidate/preview',{candidateId:'cand-r'});
 const fromRoute=(await h.ok('POST','/guidance/from-candidate/commit',{candidateId:'cand-r',scopeHash:pv.preview.scopeHash,include:{generate:false}},{idem:'sc-route-0001'})).plan.id;
 ok(!(await h.ok('GET','/guidance/'+fromRoute)).plan.materialIds.includes(cv),'a route carried from an exploration gets exactly what its preview listed, no defaults');
 const teachMat=(await h.ok('POST','/materials/upload-url',{filename:'教学视频字幕.txt',size:30,license:'own_work',product:'teach'})).material.id;
 d=await h.ok('GET','/guidance/defaults');
 eq(code(await h.http('PUT','/guidance/defaults',{version:d.version,materialIds:[cv,teachMat]})),'VALIDATION_FAILED','a teaching material cannot be a personal default');
 // ——— the defaults go out with the account export and come back on import ———
 const exp=await h.ok('GET','/account/export');eq(exp.settings?.['guide.default_materials']?.materialIds,[cv,notes],'the export carries the defaults');
 const dp=await h.ok('GET','/account/deletion-preview');await h.ok('POST','/account/delete',{phrase:dp.phrase});
 eq((await h.ok('GET','/guidance/defaults')).materialIds,[],'(deleted)');
 await h.ok('POST','/account/import',{confirm:true,export:exp});
 eq((await h.ok('GET','/guidance/defaults')).materialIds,[cv],'and come back on import, kept to the materials that are still there');
 // ——— the sample space keeps its own ———
 eq((await h.ok('GET','/guidance/defaults',undefined,{demo:true})).materialIds,[],'the sample space has its own (empty) defaults');
 eq((await h.ok('GET','/guidance/defaults',undefined,{owner:'sc-b'})).materialIds,[],'another account has its own');
 console.log(JSON.stringify({passed:true,checks,modelCalls:calls.length,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
