// v3 M04 / M-T04 (2026-11-15): after a change, the same fixed test cases are run again; the earlier runs are kept and
// the new run says what changed against the run before — tests whose verdict or output changed, tests added or
// removed, how many stayed the same. In-memory database, no model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const h=await createUnifiedHost({owner:'rt-a'});
try{
 const id=(await h.ok('POST','/skills/drafts',{from:'sample'},{idem:'rt-create-0001'})).skillId;
 let v=await h.ok('GET','/skills/'+id);
 const r1=(await h.ok('POST',`/skills/${id}/tests`)).run;
 eq([r1.n,r1.diffFrom],[1,null],'the first run has nothing to compare with');
 const tests=v.skill.draft.tests;ok(tests.length>=3,'(the sample has its test cases)');
 // the same cases again, with nothing changed: every result the same
 const r2=(await h.ok('POST',`/skills/${id}/tests`)).run;
 eq([r2.n,r2.diffFrom.n,r2.diffFrom.changed,r2.diffFrom.same,r2.diffFrom.added,r2.diffFrom.removed],[2,1,[],tests.length,[],[]],'the same cases again: nothing changed');
 // one case removed, one added
 v=await h.ok('GET','/skills/'+id);
 const extra={...tests[0],id:'added-case',expected:(tests[0].expected??'')+'（新增的一条）'};
 await h.ok('PATCH',`/skills/${id}/draft`,{version:v.skill.version,draft:{tests:[...tests.slice(0,-1),extra]}});
 const r3=(await h.ok('POST',`/skills/${id}/tests`)).run;
 eq([r3.diffFrom.n,r3.diffFrom.added,r3.diffFrom.removed,r3.diffFrom.changed.length+r3.diffFrom.same],[2,['added-case'],[tests.at(-1).id],tests.length-1],'added and removed cases are named; the rest are compared one by one');
 // one rule changed: the method now also needs a draft — only the cases without one are affected
 v=await h.ok('GET','/skills/'+id);const is=v.skill.draft.input_schema;
 await h.ok('PATCH',`/skills/${id}/draft`,{version:v.skill.version,draft:{input_schema:{...is,required:[...is.required,'draft']}}});
 const r4=(await h.ok('POST',`/skills/${id}/tests`)).run;
 const byId=Object.fromEntries(r4.diffFrom.changed.map(x=>[x.testId,x]));
 eq([Object.keys(byId).sort(),byId.injection?.before.output,byId.injection?.after.output],[['added-case','injection','missing-input'].filter(x=>r3.results.some(r=>r.testId===x)).sort(),{outcome:'enter_step',step:'define-question'},{outcome:'requires_input',missing:['draft']}],'a changed rule shows exactly the results it changed, before and after');
 ok(!byId.normal,'a case it does not touch stays the same');
 const view=await h.ok('GET','/skills/'+id);
 eq(view.tests.history.map(x=>x.n),[4,3,2,1],'every earlier run is kept and listed, newest first');
 eq(view.tests.current.diffFrom.n,3,'the current run carries its comparison');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
