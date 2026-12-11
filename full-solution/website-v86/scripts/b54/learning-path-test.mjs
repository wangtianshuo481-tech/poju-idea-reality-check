// Actual handlers, plan creation, deterministic work checks and atomic path linkage. Synthetic accounts; no network/AI.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const {commit,get}=await import('../../lib/server/unified/db.ts');
const {POJU_CHECK_VERSION_ID}=await import('../../lib/unified/poju-reality-check.ts');
const {learningPathSchema,pathProgress}=await import('../../lib/unified/learning-path.ts');
const {contentHash}=await import('../../lib/unified/skill-schema.ts');
const h=await createUnifiedHost({owner:'path-learner'});let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},code=r=>r.body?.error?.code;
const ctx=(owner=h.state.owner)=>({db:h.db,owner,account:owner,demo:owner.startsWith('demo::'),lang:'zh',env:h.state.env,requestId:'path-test'});
const base=JSON.parse(readFileSync(new URL('../../examples/unified/sample-guidance-skill.json',import.meta.url),'utf8'));
const guidance=id=>({...base,skill_id:'path-'+id,version:'1.0.0',title:'Synthetic Skill '+id,description:'An authored synthetic practice.',is_demo:false,teaching:null,permissions:{tools:['form','artifact_check'],network:false,data_scope:'none'},
 materials:[{id:'teacher-only',title:'Private teacher notes',rights:'own_work',shareable:false,excerpt:'NEVER-LEAK-TEACHER-MATERIAL'}],entries:{has_work:'sum'},
 steps:[{id:'sum',instruction:'Explain and calculate 3+3.',why:'Check the method with a new input.',required_inputs:[],expected_artifact:{type:'text',fields:['answer']},completion_rule:{type:'number_range',field:'answer',min:6,max:6},transitions:[{condition:'valid',next:'END'},{condition:'invalid',next:'sum'}],failure_help:'Check both inputs.'}]});
async function version(id,owner=h.state.owner){const G=guidance(id),hash=await contentHash(G),stamp=new Date().toISOString();
 // Fixed versions in a restorable backup need their actual author record, parent linkage and canonical hash.
 await commit(ctx(owner),{create:[{kind:'skill',id:G.skill_id,state:'published',data:{slug:G.skill_id,title:G.title,draft:G,draftHash:hash,draftVersion:1,provenance:{},materialIds:[],confirmedTests:[],authorConfirmedAt:stamp,rightsConfirmedAt:stamp,visibility:'private',group:[],latestVersionId:id,state:'published'}},
 {kind:'skill_version',id,parentId:G.skill_id,state:'published',data:{skillId:G.skill_id,version:G.version,guidance:G,contentHash:hash,publishedAt:stamp,testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:'',system:false}}]});return G;}
const save=(id,opts={})=>h.ok('POST','/library/saved',{target:{kind:'version',id}},{idem:crypto.randomUUID(),...opts});
const fresh=id=>h.ok('GET','/learning-paths/'+(typeof id==='string'?id:id.path.id));
const create=async(savedIds,more={},opts={})=>{const result=await h.ok('POST','/learning-paths',{title:'My synthetic learning path',goal:'An authored personal goal',mode:'ordered',savedIds,...more},{idem:crypto.randomUUID(),...opts});return h.ok('GET','/learning-paths/'+result.id,undefined,opts);};
const endpoint=(v,u,action)=>'/learning-paths/'+v.path.id+'/units/'+(typeof u==='number'?v.units[u].id:u.id)+'/'+action;
const start=(v,i,key=crypto.randomUUID(),extra={},opts={})=>h.ok('POST',endpoint(v,i,'start'),{version:v.path.version,entry:'has_work',grantTools:['form','artifact_check'],...extra},{idem:key,...opts});
const planCount=()=>Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE owner='path-learner' AND kind='guidance_plan'").get().n);
const changeState=async(v,state)=>{await h.ok('POST','/learning-paths/'+v.path.id+'/state',{version:v.path.version,state},{idem:crypto.randomUUID()});return fresh(v);};
const editBody=v=>({version:v.path.version,title:v.path.title,goal:v.path.goal,mode:v.path.mode,units:v.units.map(u=>({id:u.id,note:u.note}))});
try{
 eq((await h.ok('GET','/learning-paths')).paths,[],'new account has no invented learning paths');
 await version('path-a');await version('path-b');await version('path-c');
 const a=await save('path-a'),b=await save('path-b'),c=await save('path-c');
 let p=await create([a.id,b.id]);
 eq(planCount(),0,'creating a path does not create stage tasks');eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n),0,'creating a path schedules no work');
 eq(p.units.map(u=>u.canStart),[true,false],'ordered path starts with only the first new stage available');
 ok(!JSON.stringify(p).includes('NEVER-LEAK'),'path preview does not expose course materials');
 eq((await h.ok('GET','/learning-paths/options')).items.length,3,'saved teaching versions are selectable');
 eq(code(await h.http('POST','/learning-paths',{title:'x',savedIds:[a.id]})),'VALIDATION_FAILED','creating paths requires an operation key');
 eq(code(await h.http('POST','/learning-paths',{title:'x',savedIds:[a.id,a.id]},{idem:'duplicate-stage-input'})),'VALIDATION_FAILED','repeated selection is rejected');
 eq(code(await h.http('GET','/learning-paths/'+p.path.id,undefined,{owner:'stranger'})),'NOT_FOUND','path details are owner scoped');
 eq((await h.ok('GET','/learning-paths',undefined,{demo:true})).paths,[],'example space cannot read real learning paths');
 eq(code(await h.http('POST',endpoint(p,1,'start'),{version:p.path.version,entry:'has_work',grantTools:['form','artifact_check']},{idem:'locked-new-stage'})),'STATE_CONFLICT','later stages cannot be started before the ordering condition');
 const original={version:p.path.version,entry:'has_work',grantTools:['form','artifact_check'],learnerContext:{goal:'My confirmed starting goal',minutes:5}};
 const first=await h.ok('POST',endpoint(p,0,'start'),original,{idem:'first-stage-start'});
 eq(await h.ok('POST',endpoint(p,0,'start'),original,{idem:'first-stage-start'}),first,'lost start acknowledgement returns the same created plan');
 eq(planCount(),1,'repeated start does not create a second task');
 p=await fresh(p);eq(p.units[0].plan.id,first.plan.id,'task creation and path link commit together');
 eq(p.units[0].plan.href,'#/act/'+first.plan.id+'?learningPath='+p.path.id,'task return link remains inside the same workspace');
 let task=await h.ok('GET','/guidance/'+first.plan.id);eq(task.plan.learnerContext.goal,'My confirmed starting goal','only explicit learner context is passed to stage task');
 await h.ok('POST','/guidance/'+first.plan.id+'/attempts',{stepId:task.steps[0].id,fields:{answer:'5'}},{idem:'wrong-stage-work'});
 p=await fresh(p);eq(p.progress.completed,0,'failed actual work is not course completion');eq(p.units[1].canStart,false,'a failed check does not unlock the next stage');
 task=await h.ok('GET','/guidance/'+first.plan.id);await h.ok('POST','/guidance/'+first.plan.id+'/attempts',{stepId:task.steps[0].id,fields:{answer:'6'}},{idem:'correct-stage-work'});
 p=await fresh(p);eq(p.progress.completed,0,'completed step alone is not claimed as a completed task');
 await h.ok('POST','/guidance/'+first.plan.id+'/complete');p=await fresh(p);eq(p.progress.completed,1,'actual task completion updates the path');eq(p.units[1].canStart,true,'completed preceding task unlocks the next new stage');
 const same=await start(p,0,'fresh-existing-stage');eq(same.plan.id,first.plan.id,'a new explicit start operation reuses the stage already linked');eq(planCount(),1,'existing linked task stays unique');
 const skip={version:p.path.version,reason:'Already covered elsewhere; record only my decision.'};
 await h.ok('POST',endpoint(p,1,'skip'),skip,{idem:'skip-second-stage'});p=await fresh(p);
 eq([p.progress.completed,p.progress.skipped,p.progress.total],[1,1,2],'skipping is counted separately from completion');
 eq(code(await h.http('POST',endpoint(p,1,'start'),{version:p.path.version,entry:'has_work',grantTools:['form','artifact_check']},{idem:'start-while-skipped'})),'STATE_CONFLICT','skipped stages require explicit unskip');
 const appended=await h.ok('POST','/learning-paths/'+p.path.id+'/units',{version:p.path.version,savedIds:[c.id]},{idem:'append-third-stage'});
 p=await fresh(p);eq(p.units.length,3,'additional saved Skills can be appended');eq(p.units[2].canStart,true,'an explicit skip can release the next ordered stage');
 eq(code(await h.http('POST','/learning-paths/'+p.path.id+'/units',{version:p.path.version,savedIds:[c.id]},{idem:'duplicate-append'})),'VALIDATION_FAILED','append does not duplicate an existing fixed target');
 p=await changeState(p,'paused');eq(p.units[2].canStart,false,'paused path stops new stage tasks');eq((await h.ok('GET','/guidance/'+first.plan.id)).plan.state,'completed','pausing a path does not alter existing tasks');
 eq(code(await h.http('POST',endpoint(p,2,'start'),{version:p.path.version,entry:'has_work',grantTools:['form','artifact_check']},{idem:'start-paused-path'})),'STATE_CONFLICT','server also enforces paused path state');
 p=await changeState(p,'active');const third=await start(p,2,'start-third-stage');p=await fresh(p);eq(p.units[2].plan.id,third.plan.id,'third stage is its own task');
 const old=editBody(p),reordered={...old,mode:'flexible',title:'My edited path',units:[{...old.units[2],note:'My private stage note'},old.units[0],old.units[1]]};
 await h.ok('PATCH','/learning-paths/'+p.path.id,reordered,{idem:'reorder-own-path'});p=await fresh(p);eq(p.units[0].plan.id,third.plan.id,'reordering retains the original linked work');eq(p.units[0].note,'My private stage note','own stage notes are saved');
 eq(code(await h.http('PATCH','/learning-paths/'+p.path.id,old,{idem:'stale-path-editor'})),'VERSION_CONFLICT','stale editor cannot overwrite a newer path');
 eq(code(await h.http('PATCH','/learning-paths/'+p.path.id,{...editBody(p),units:[{id:p.units[0].id,note:'x',planId:first.plan.id}]},{idem:'inject-linked-task'})),'VALIDATION_FAILED','editor cannot inject task links or Skill targets');
 const beforeLink=planCount(),reuse=await create([a.id],{mode:'flexible'});
 const candidates=await h.ok('GET',endpoint(reuse,0,'candidates'));ok(candidates.plans.some(x=>x.id===first.plan.id),'existing matching own work is offered');
 await h.ok('POST',endpoint(reuse,0,'link'),{version:reuse.path.version,planId:first.plan.id},{idem:'link-existing-work'});
 const linked=await fresh(reuse);eq(linked.progress.completed,1,'linking already completed work reflects its actual state');eq(planCount(),beforeLink,'linking existing work creates no copy');
 eq(code(await h.http('POST',endpoint(linked,0,'link'),{version:linked.path.version,planId:third.plan.id},{idem:'replace-without-unlink'})),'STATE_CONFLICT','a different task cannot silently replace the existing link');
 await h.ok('POST',endpoint(linked,0,'link'),{version:linked.path.version,planId:null},{idem:'unlink-preserve-work'});eq((await fresh(linked)).units[0].plan,null,'unlink removes only path association');eq((await h.ok('GET','/guidance/'+first.plan.id)).plan.state,'completed','unlink keeps original task and work');
 const wrong=await fresh(linked);eq(code(await h.http('POST',endpoint(wrong,0,'link'),{version:wrong.path.version,planId:third.plan.id},{idem:'link-wrong-version'})),'NOT_FOUND','different Skill version is not accepted as stage work');
 // A path revision changed immediately before the creation transaction: no orphan task, case or install may land.
 const atomic=await create([b.id],{mode:'flexible'}),beforeRace=planCount();
 h.faults.beforeBatch=async()=>{h.faults.beforeBatch=null;h.sql.prepare("UPDATE u_records SET version=version+1 WHERE owner=? AND kind='learning_path' AND id=?").run(h.state.owner,atomic.path.id);};
 eq(code(await h.http('POST',endpoint(atomic,0,'start'),{version:atomic.path.version,entry:'has_work',grantTools:['form','artifact_check']},{idem:'atomic-stage-race'})),'VERSION_CONFLICT','path version is guarded inside task creation');eq(planCount(),beforeRace,'failed task/path transaction leaves no extra task');
 // A completed predecessor changes before commit. The newly blocked stage must leave no task behind.
 let gated=await create([a.id,b.id]);await h.ok('POST',endpoint(gated,0,'link'),{version:gated.path.version,planId:first.plan.id},{idem:'link-gated-first'});gated=await fresh(gated);
 const beforeGated=planCount();h.faults.beforeBatch=async()=>{h.faults.beforeBatch=null;h.sql.prepare("UPDATE u_records SET version=version+1 WHERE owner=? AND kind='guidance_plan' AND id=?").run(h.state.owner,first.plan.id);};
 eq(code(await h.http('POST',endpoint(gated,1,'start'),{version:gated.path.version,entry:'has_work',grantTools:['form','artifact_check']},{idem:'predecessor-race'})),'VERSION_CONFLICT','predecessor state version is guarded in the start transaction');eq(planCount(),beforeGated,'predecessor race leaves no new stage task');
 await version('path-race-source');const raceSave=await save('path-race-source'),sourcePath=await create([raceSave.id]),beforeSource=planCount();
 h.faults.beforeBatch=async()=>{h.faults.beforeBatch=null;h.sql.prepare("UPDATE u_records SET version=version+1,state='disabled',data=json_set(data,'$.state','disabled') WHERE owner=? AND kind='skill_version' AND id='path-race-source'").run(h.state.owner);};
 eq(code(await h.http('POST',endpoint(sourcePath,0,'start'),{version:sourcePath.path.version,entry:'has_work',grantTools:['form','artifact_check']},{idem:'stage-source-race'})),'VERSION_CONFLICT','source permission version is guarded in the same transaction');eq(planCount(),beforeSource,'disabled source race leaves no new task');eq((await fresh(sourcePath)).units[0].plan,null,'failed start leaves path unlinked');
 // Even a malformed imported/damaged link cannot make list progress claim a different version was completed.
 const mismatched=await create([b.id]);const storedMismatch=await get(ctx(),'learning_path',mismatched.path.id);await commit(ctx(),{change:[{rec:storedMismatch,data:{...storedMismatch.data,units:storedMismatch.data.units.map(u=>({...u,planId:first.plan.id}))}}]});
 eq((await fresh(mismatched)).progress.completed,0,'detail progress refuses a linked task from a different fixed version');eq((await h.ok('GET','/learning-paths')).paths.find(x=>x.id===mismatched.path.id).progress.completed,0,'list progress uses the same fixed-version match as detail');
 // A teacher share remains recipient-only. Path previews and exports never carry unshared course material.
 const teacherG=await version('path-teacher','path-teacher-owner');
 const grant=(await h.ok('POST','/skill-versions/path-teacher/grants',{recipient:'path-learner',purpose:'Synthetic course',allowStart:true,materialIds:[],expiresAt:new Date(Date.now()+86400000).toISOString()},{owner:'path-teacher-owner',idem:'path-teacher-grant'})).grant;
 const sharedSave=await h.ok('POST','/library/saved',{target:{kind:'share',id:grant.id}},{idem:'save-path-teacher'});
 let shared=await create([sharedSave.id]);const teacherTask=await start(shared,0,'start-teacher-stage');shared=await fresh(shared);eq(shared.units[0].plan.id,teacherTask.plan.id,'shared start also binds the path atomically');
 ok(!JSON.stringify(shared).includes('NEVER-LEAK'),'unshared teacher notes never enter path view');
 eq(code(await h.http('GET','/learning-paths/'+shared.path.id,undefined,{owner:'path-teacher-owner'})),'NOT_FOUND','teacher cannot browse learner path organization');
 await h.ok('POST','/skill-grants/'+grant.id+'/revoke',{reason:'Synthetic revocation'},{owner:'path-teacher-owner'});
 shared=await fresh(shared);eq(shared.units[0].source.title,'','revocation hides derived teacher metadata');eq(shared.units[0].canContinue,false,'revocation stops a continue-work action');ok(!!shared.units[0].plan,'own work records remain linked for review');
 const english=await h.ok('GET','/learning-paths/'+p.path.id+'/export',undefined,{lang:'en'});ok(english.markdown.includes('My private stage note')&&english.markdown.includes('does not establish mastery'),'export preserves own notes and states its progress boundary');
 const exportedShared=await h.ok('GET','/learning-paths/'+shared.path.id+'/export');ok(!exportedShared.markdown.includes(teacherG.title),'revoked title is not revived in an export');
 const backup=await h.ok('GET','/account/export');eq(backup.records.find(x=>x.id===shared.path.id).data.units[0].label,'','backup withholds teacher-derived path title index');
 const bareVersion=structuredClone(backup),bare=bareVersion.records.find(x=>x.kind==='skill_version'&&x.id==='path-a');bare.parent_id='';bare.data.contentHash='a'.repeat(64);
 ok(!(await h.ok('POST','/account/import-preview',bareVersion,{owner:'bare-version-restore'})).canImport,'a naked fixed version with fake hash remains rejected');
 ok((await h.ok('POST','/account/import-preview',backup,{owner:'path-restored'})).canImport,'paths can be restored with own records');
 await h.ok('POST','/account/import',{confirm:true,export:backup},{owner:'path-restored'});
 const restored=await h.ok('GET','/learning-paths/'+p.path.id,undefined,{owner:'path-restored'});ok(restored.units.some(u=>u.note==='My private stage note'),'restore preserves authored route notes');
 eq((await h.ok('GET','/learning-paths/'+shared.path.id,undefined,{owner:'path-restored'})).units[0].canStart,false,'restoration never regrants teacher access');
 const malformed=structuredClone(backup);malformed.records.find(x=>x.id===p.path.id).data.units[0].target={kind:'reference',id:'not-executable',refKind:'jp_school',rev:1};
 ok(!(await h.ok('POST','/account/import-preview',malformed,{owner:'invalid-path-restore'})).canImport,'import rejects a reference passed off as executable curriculum');
 const tooLong=structuredClone(backup),longRow=tooLong.records.find(x=>x.id===p.path.id);longRow.data.units=Array.from({length:13},(_,i)=>({...longRow.data.units[0],id:'overlong-unit-'+i}));
 ok(!(await h.ok('POST','/account/import-preview',tooLong,{owner:'overlong-path-restore'})).canImport,'restore enforces the 12-stage limit');
 const tooMany=structuredClone(backup),samplePath=tooMany.records.find(x=>x.id===p.path.id);tooMany.records=[...tooMany.records.filter(x=>x.kind!=='learning_path'),...Array.from({length:101},(_,i)=>({...samplePath,id:'too-many-path-'+i}))];
 ok(!(await h.ok('POST','/account/import-preview',tooMany,{owner:'too-many-path-restore'})).canImport,'restore enforces the 100-path limit');
 const archived=await changeState(p,'archived');ok((await h.ok('GET','/learning-paths?state=archived')).paths.some(x=>x.id===archived.path.id),'archived paths remain accessible');ok(!(await h.ok('GET','/learning-paths')).paths.some(x=>x.id===archived.path.id),'active list separates archived organization');
 const builtin=await save(POJU_CHECK_VERSION_ID),free=await create([builtin.id]);const freeTask=await h.ok('POST',endpoint(free,0,'start'),{version:free.path.version,entry:'blank',grantTools:['form','artifact_check']},{idem:'start-free-path-stage'});ok(!!freeTask.plan.id,'uninstalled free Skill can be explicitly started through a path');
 await version('capacity-skill','path-capacity');const capacitySaved=await save('capacity-skill',{owner:'path-capacity'}),capacityPath=await create([capacitySaved.id],{},{owner:'path-capacity'}),capacityRec=await get(ctx('path-capacity'),'learning_path',capacityPath.path.id);
 await commit(ctx('path-capacity'),{create:Array.from({length:99},(_,i)=>({kind:'learning_path',id:'capacity-path-'+i,state:'active',data:capacityRec.data}))});
 eq(code(await h.http('POST','/learning-paths',{title:'Beyond the cap',savedIds:[capacitySaved.id]},{owner:'path-capacity',idem:'beyond-path-capacity'})),'STATE_CONFLICT','creating a path enforces the account capacity');
 eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n),0,'path organization and deterministic work caused no model charge');
 eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n),0,'no automatic future stage or AI job was created');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0,productionWrites:0,browserAutomation:false,measuredMastery:false}));
}finally{h.cleanup();}
