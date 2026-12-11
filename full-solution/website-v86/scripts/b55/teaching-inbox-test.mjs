// Actual handlers plus real share/start/attempt/hand-in/review flows. Synthetic accounts and isolated D1-shaped SQLite.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const h=await createUnifiedHost({owner:'inbox-teacher'});let checks=0;
const {commit,get}=await import('../../lib/server/unified/db.ts');
const {KIND}=await import('../../lib/unified/domain.ts');
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},code=r=>r.body?.error?.code;
const ctx=(owner=h.state.owner)=>({db:h.db,owner,account:owner,demo:owner.startsWith('demo::'),lang:'zh',env:h.state.env,requestId:'inbox-test'});
const base=JSON.parse(readFileSync(new URL('../../examples/unified/sample-guidance-skill.json',import.meta.url),'utf8'));
const G={...base,skill_id:'inbox-course-a',version:'1.0.0',title:'Synthetic research practice',description:'Authored synthetic method.',is_demo:false,teaching:null,
 permissions:{tools:['form','artifact_check'],network:false,data_scope:'none'},materials:[{id:'unshared-teacher-source',title:'Private source',rights:'own_work',shareable:false,excerpt:'PRIVATE-TEACHER-SOURCE'}],entries:{has_work:'sum'},
 steps:[{id:'sum',instruction:'Calculate 2+2 and explain the method.',why:'Check a small synthetic task.',required_inputs:[],expected_artifact:{type:'text',fields:['answer']},completion_rule:{type:'number_range',field:'answer',min:4,max:4},transitions:[{condition:'valid',next:'END'},{condition:'invalid',next:'sum'}],failure_help:'Check the inputs.'}]};
async function version(id,owner=h.state.owner,changes={}){const g={...G,...changes};await commit(ctx(owner),{create:[{kind:KIND.skillVersion,id,state:'published',data:{skillId:g.skill_id,version:g.version,guidance:g,contentHash:'c'.repeat(64),publishedAt:new Date().toISOString(),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:'',system:false}}]});}
async function learner(owner,vid){const opts={owner};const grant=(await h.ok('POST','/skill-versions/'+vid+'/grants',{recipient:owner,purpose:'Synthetic review course',allowStart:true,materialIds:[],expiresAt:new Date(Date.now()+86400000).toISOString()},{idem:crypto.randomUUID()})).grant;
 const started=await h.ok('POST','/shared-skills/'+grant.id+'/start',{entry:'has_work',grantTools:['form','artifact_check']},{...opts,idem:crypto.randomUUID()});
 const view=await h.ok('GET','/guidance/'+started.plan.id,undefined,opts);return{owner,opts,grant,planId:started.plan.id,stepId:view.steps[0].id};}
async function attempt(student,value,sent=true){await h.ok('POST','/guidance/'+student.planId+'/attempts',{stepId:student.stepId,fields:{answer:value}},{...student.opts,idem:crypto.randomUUID()});
 const task=await h.ok('GET','/guidance/'+student.planId,undefined,student.opts),a=task.steps[0].attempts.at(-1);if(!sent)return a;
 const r=await h.ok('POST',`/guidance/${student.planId}/attempts/${a.id}/handin`,undefined,student.opts);return{...a,handinId:r.handin.id};}
const detail=(vid,hid,opts={})=>h.ok('GET',`/teaching/inbox/${vid}/${hid}`,undefined,opts);
const responsePath=(vid,hid)=>`/teaching/inbox/${vid}/${hid}/review`;
const reviewCount=()=>Number(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE owner='inbox-teacher' AND kind='teacher_review'").get().n);
try{
 eq((await h.ok('GET','/teaching/inbox')).stats,{received:0,pending:0,returned:0,learners:0},'a new inbox has no invented students or submissions');
 await version('inbox-v1');await version('inbox-v2',h.state.owner,{version:'2.0.0'});await version('inbox-v-other','other-teacher',{skill_id:'other-course'});
 const forbiddenSnapshot={to:h.state.owner,versionId:'inbox-v-other',attemptId:'foreign-source',learner:'rogue-student',n:1,fields:{answer:'NEVER-SHOW-FOREIGN-SOURCE'}};
 await commit(ctx('rogue-student'),{create:[{kind:KIND.handin,id:'h-foreign-source',state:'sent',data:forbiddenSnapshot}]});
 await commit(ctx('demo::rogue-student'),{create:[{kind:KIND.handin,id:'h-demo-source',state:'sent',data:{...forbiddenSnapshot,versionId:'inbox-v1',attemptId:'demo-source'}}]});
 await commit(ctx(),{create:[{kind:KIND.skillVersion,id:'inbox-shared-copy',state:'published',data:{...G,sharedCopy:true,skillId:G.skill_id,guidance:G,version:'1.0.0',state:'published'}}]});
 await commit(ctx('rogue-student'),{create:[{kind:KIND.handin,id:'h-copy-source',state:'sent',data:{...forbiddenSnapshot,versionId:'inbox-shared-copy',attemptId:'copy-source'}}]});
 eq((await h.ok('GET','/teaching/inbox')).stats.received,0,'foreign teaching versions, shared copies and example-space hand-ins never grant inbox visibility');
 const b=await learner('inbox-student-b','inbox-v1'),c=await learner('inbox-student-c','inbox-v2');
 const privateAttempt=await attempt(b,'PRIVATE-UNSENT-STUDENT-WORK',false);
 eq((await h.ok('GET','/teaching/inbox')).items,[],'starting and privately submitting work does not notify or expose it to teacher');
 eq(code(await h.http('GET',`/teaching/inbox/inbox-v1/h-${privateAttempt.id}`)),'NOT_FOUND','an unshared draft cannot be opened by its guessed attempt ID');
 const one=await attempt(b,'3'),two=await attempt(c,'4');
 let list=await h.ok('GET','/teaching/inbox');eq(list.stats,{received:2,pending:2,returned:0,learners:2},'counts use only explicitly received work');eq(list.total,2,'pending total matches rows');eq(list.versions.length,2,'fixed versions are separate filter options');
 ok(!JSON.stringify(list).includes('PRIVATE-UNSENT')&&!JSON.stringify(list).includes('PRIVATE-TEACHER-SOURCE'),'queue never reveals unsubmitted learner work or private teaching material');
 ok(list.items.every(x=>!('fields'in x)&&!('feedback'in x)),'list returns summaries, not full student artifacts');
 const first=await detail('inbox-v1',one.handinId);eq(first.handin.fields,{answer:'3'},'detail contains the exact submitted snapshot');eq(first.handin.n,2,'learner revision number is preserved');eq(first.handin.teacherReview,null,'not reviewed until the teacher explicitly responds');
 eq((await detail('inbox-v2',two.handinId)).version.label,'2.0.0','detail stays on its fixed teaching version');
 eq(code(await h.http('GET',`/teaching/inbox/inbox-v2/${one.handinId}`)),'NOT_FOUND','a hand-in cannot be opened through another teaching version');
 eq((await h.ok('GET','/teaching/inbox',undefined,{owner:'other-teacher'})).items,[],'another teacher receives no work addressed to this author');
 eq(code(await h.http('GET',`/teaching/inbox/inbox-v1/${one.handinId}`,undefined,{owner:'other-teacher'})),'NOT_FOUND','another teacher cannot read the snapshot');
 eq((await h.ok('GET','/teaching/inbox',undefined,b.opts)).items,[],'the learner cannot impersonate the author via inbox');
 eq((await h.ok('GET','/teaching/inbox',undefined,{demo:true})).stats.received,0,'example-space inbox contains no real students');
 eq(code(await h.http('GET',`/teaching/inbox/inbox-v1/${one.handinId}`,undefined,{demo:true})),'NOT_FOUND','example space cannot open a real submission');
 eq((await h.ok('GET','/teaching/inbox?version=inbox-v2')).items.map(x=>x.id),[two.handinId],'version filter uses exact version identity');
 eq((await h.ok('GET','/teaching/inbox?skill=inbox-course-a')).stats.received,2,'Skill filter covers its fixed versions');
 eq((await h.ok('GET','/teaching/inbox?q=student-b')).items.map(x=>x.id),[one.handinId],'search matches only submitted student identity');
 eq((await h.ok('GET','/teaching/inbox?q=2%2B2')).stats.received,2,'search also matches submitted instruction');
 eq((await h.ok('GET','/teaching/inbox?version=inbox-v-other')).items,[],'another teacher version filter reveals nothing');
 eq(code(await h.http('GET','/teaching/inbox?sort=sql-injection')),'VALIDATION_FAILED','sorting is selected from a strict enum');
 eq(code(await h.http('GET','/teaching/inbox?offset=-1')),'VALIDATION_FAILED','negative pagination is rejected');
 const body={handinVersion:first.handinVersion,field:'answer',comment:'Show how both inputs lead to the sum.'},path=responsePath('inbox-v1',one.handinId),before=await h.ok('GET','/guidance/'+b.planId,undefined,b.opts);
 eq(code(await h.http('POST',path,body)),'VALIDATION_FAILED','returning feedback requires an operation key');
 eq(code(await h.http('POST',path,{...body,field:'toString'},{idem:'invalid-feedback-field'})),'VALIDATION_FAILED','target field must be an exact own key of the received artifact');
 eq(code(await h.http('POST',path,{...body,handinVersion:first.handinVersion+1},{idem:'stale-handover-version'})),'VERSION_CONFLICT','stale received-work revision is refused');
 eq(code(await h.http('POST',path,{...body,comment:' '},{idem:'blank-teacher-feedback'})),'VALIDATION_FAILED','empty feedback is refused');
 eq(code(await h.http('POST',path,{...body,learnerOwner:'inbox-student-c'},{idem:'inject-feedback-owner'})),'VALIDATION_FAILED','client cannot choose a different recipient');
 eq(code(await h.http('POST',path,body,{owner:'other-teacher',idem:'other-teacher-feedback'})),'NOT_FOUND','another author cannot respond');
 const [returned,twin]=await Promise.all([h.ok('POST',path,body,{idem:'confirmed-feedback-one'}),h.ok('POST',path,body,{idem:'confirmed-feedback-one'})]);eq(twin,returned,'concurrent confirmed submissions share the same canonical feedback');eq(reviewCount(),1,'one canonical review is created');eq(await h.ok('POST',path,body,{idem:'confirmed-feedback-one'}),returned,'lost acknowledgement replays the exact saved response');eq(reviewCount(),1,'recovery never sends a second feedback record');
 eq(code(await h.http('POST',path,{...body,comment:'Changed body under old key'},{idem:'confirmed-feedback-one'})),'IDEMPOTENCY_CONFLICT','same key cannot be reused for different feedback');
 eq(await h.ok('POST',path,body,{idem:'same-feedback-new-key'}),returned,'same canonical response is reusable from another confirmed entry');
 eq(code(await h.http('POST',path,{...body,comment:'Silently replace the first feedback'},{idem:'different-feedback-new-key'})),'STATE_CONFLICT','a returned review cannot be overwritten');
 eq((await h.ok('GET','/guidance/'+b.planId,undefined,b.opts)).plan,before.plan,'teacher response does not change learner plan state');
 const after=await h.ok('GET','/guidance/'+b.planId,undefined,b.opts),afterAttempt=after.steps[0].attempts.find(x=>x.id===one.id);eq(after.steps[0].state,before.steps[0].state,'response does not complete or grade the step');eq(afterAttempt.fields,{answer:'3'},'student authored work remains unchanged');eq(afterAttempt.handIn.teacherReview,returned.teacherReview,'feedback appears on the exact submission in the learner original task');
 eq((await detail('inbox-v2',two.handinId)).handin.teacherReview,null,'another student and teaching version are unaffected');
 eq((await detail('inbox-v1',one.handinId)).handin.teacherReview,returned.teacherReview,'teacher detail shows the same canonical feedback');
 list=await h.ok('GET','/teaching/inbox');eq(list.stats,{received:2,pending:1,returned:1,learners:2},'summary distinguishes returned from pending without claiming grades');eq(list.items.map(x=>x.id),[two.handinId],'pending queue drops only the reviewed submission');eq((await h.ok('GET','/teaching/inbox?status=returned')).items.map(x=>x.id),[one.handinId],'returned filter keeps its original work');
 const revised=await attempt(b,'4'),fresh=await detail('inbox-v1',revised.handinId);eq(fresh.handin.teacherReview,null,'a new student revision is separately reviewable');eq((await detail('inbox-v1',one.handinId)).handin.fields.answer,'3','new work cannot overwrite a prior sent snapshot');
 // The legacy per-version entry and unified inbox use the same immutable record and no duplicate side channel.
 const cbody={comment:'Explain the method in one sentence.',field:null};const legacy=await h.ok('POST',`/skill-versions/inbox-v2/handins/${two.handinId}/review`,cbody);
 eq(await h.ok('POST',responsePath('inbox-v2',two.handinId),{handinVersion:1,...cbody},{idem:'inbox-after-legacy-review'}),legacy,'legacy return is the same record in the new inbox');
 const canonical=await h.ok('POST',responsePath('inbox-v1',revised.handinId),{handinVersion:fresh.handinVersion,field:null,comment:'The revised calculation is clear.'},{idem:'return-revised-feedback'});
 eq((await h.ok('GET','/skill-versions/inbox-v1/handins')).handins.find(x=>x.id===revised.handinId).teacherReview,canonical.teacherReview,'new inbox responses remain visible in the old per-version entry');
 // Grant revocation does not retract work the student already chose to hand in, and does not reveal later private work.
 await h.ok('POST','/skill-grants/'+b.grant.id+'/revoke',{reason:'Synthetic course ended'});
 eq((await detail('inbox-v1',one.handinId)).handin.fields.answer,'3','previously addressed work remains reviewable after grant revocation');
 // Transaction checks still hold if the student deletes the addressed snapshot before feedback lands.
 const d=await learner('inbox-student-d','inbox-v2'),racing=await attempt(d,'3'),raceDetail=await detail('inbox-v2',racing.handinId),countBeforeRace=reviewCount();
 h.faults.beforeBatch=async()=>{h.faults.beforeBatch=null;h.sql.prepare('UPDATE u_records SET version=version+1,deleted_at=? WHERE owner=? AND kind=? AND id=?').run(new Date().toISOString(),d.owner,KIND.handin,racing.handinId);};
 eq(code(await h.http('POST',responsePath('inbox-v2',racing.handinId),{handinVersion:raceDetail.handinVersion,field:null,comment:'Should not be written.'},{idem:'deleted-handin-race'})),'VERSION_CONFLICT','hand-in deletion race is checked atomically');eq(reviewCount(),countBeforeRace,'a deleted hand-in leaves no new feedback record');eq(code(await h.http('GET',`/teaching/inbox/inbox-v2/${racing.handinId}`)),'NOT_FOUND','deleted hand-in can no longer be read');
 // Bounded, stable pagination with deliberately tied timestamps; full artifacts are never returned in the list.
 const source=h.sql.prepare('SELECT data FROM u_records WHERE owner=? AND kind=? AND id=?').get(c.owner,KIND.handin,two.handinId);const snapshot=JSON.parse(source.data);
 await commit(ctx(c.owner),{create:Array.from({length:25},(_,i)=>({kind:KIND.handin,id:'h-page-'+i,state:'sent',data:{...snapshot,attemptId:'page-'+i,n:i+1,fields:{answer:'PAGINATION-PRIVATE-ARTIFACT'}}}))});
 const page1=await h.ok('GET','/teaching/inbox?status=all'),page2=await h.ok('GET','/teaching/inbox?status=all&offset=20');eq(page1.items.length,20,'list resolves one bounded page');eq(page2.items.length,8,'next page covers remaining live snapshots');eq(new Set([...page1.items,...page2.items].map(x=>x.id)).size,28,'stable tie breaking does not repeat or miss a submission');ok(!JSON.stringify(page1).includes('PAGINATION-PRIVATE'),'queue does not preload full artifacts');
 const cleared=await h.ok('GET','/teaching/inbox?status=all&q=nomatch');eq(cleared.stats.received,0,'counts reflect applied search rather than all hidden users');eq(cleared.total,0,'empty-filter state does not invent a count');
 const oldV=await get(ctx(),KIND.skillVersion,'inbox-v2');await commit(ctx(),{change:[{rec:oldV,deleted:true}]});ok(!(await h.ok('GET','/teaching/inbox?status=all')).versions.some(x=>x.id==='inbox-v2'),'deleted author version no longer authorizes cross-account snapshot reads');eq(code(await h.http('GET',`/teaching/inbox/inbox-v2/${two.handinId}`)),'NOT_FOUND','version deletion blocks detail as well');
 eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n),0,'review workflow schedules no model or future work');eq(Number(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n),0,'review workflow adds no paid usage');
 console.log(JSON.stringify({passed:true,checks,browserAutomation:false,realProviderCalls:0,networkRequests:0,productionWrites:0,measuredLearningOutcomes:false}));
}finally{h.cleanup();}
