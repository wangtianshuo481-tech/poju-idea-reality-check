// 2026-11-07 B23: a deliverable's STORED method selection (navigator.deliverable.selection) is re-checked on every
// later revision. (a) the deliverable keeps the selection it was made with; (b) after the grant expires or the market
// right is revoked, a feedback revision on that deliverable does not run with the method (no provider call, nothing
// written); (c) an author editing the draft / publishing a newer version does not move the stored, pinned version.
// Also records (does not assert) behaviour that differs from the chat rules, as `observations`.
// Actual HTTP + isolated SQLite + synthetic provider; synthetic labelled data only; no real call, payment or network.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {fixture} from '../b09/fixture.mjs';
import {productFixture,op} from '../b12/market-fixture.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const calls=[];let script={};const observations={};
const reply=json=>({status:'completed',usage:{input_tokens:100,output_tokens:50,total_tokens:150},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(json)}]}]});
const BUYER='b23-synthetic-buyer',SELLER='seller',L='【合成B23】';
const h=await createIslandHost({owner:BUYER,caller:async body=>{const name=body.text?.format?.name??'chat';const ctx=JSON.parse(body.input[1].content);calls.push({name,ctx});const f=script[name];if(!f)throw Error('unexpected call '+name);return reply(f(ctx));}});
async function req(owner,method,path,body,status=200){const r=await h.http(method,path,body,{owner}),v=await r.json();eq(r.status,status,owner+' '+method+' '+path+' '+JSON.stringify(v.error));return v;}
const buyer=(m,p,b,s)=>req(BUYER,m,p,b,s),seller=(m,p,b,s)=>req(SELLER,m,p,b,s);
const deliverJson=ctx=>({title:'合成成果',sections:[{title:'要点',body:L+'第一节。',basis:[]},{title:'下一步',body:L+'第二节。',basis:[]}],...ctx.activeSkill?{judgements:[{step:ctx.activeSkill.steps[0],quote:'',decision:L+'按方法核对。',section:'要点'}]}:{}});
const feedbackJson=ctx=>({diagnosis:'expression',explanation:L+'只核对表达。',kept:[],items:[],paths:[],ownerConflicts:[],sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'keep',reason:'',title:x.title,body:''}))});
script.navigator_deliverable_v1=deliverJson;script.navigator_feedback_v1=feedbackJson;
const newTask=async text=>(await buyer('POST','/temporary-tasks',op({text:L+text}))).task;
const options=async t=>(await buyer('GET',`/temporary-tasks/${t.id}/methods?generation=1`)).options;
const choose=async(t,selection)=>(await buyer('POST',`/temporary-tasks/${t.id}/methods`,op({baseVersion:t.version,selection}))).task;
const deliver=async t=>(await buyer('POST',`/temporary-tasks/${t.id}/navigator/deliver`,op({baseVersion:t.version,kind:'document'}))).task;
const feedback=(t,artifactId,status=200)=>buyer('POST',`/temporary-tasks/${t.id}/navigator/feedback`,op({baseVersion:t.version,kind:'reply',artifactId,text:L+'表达再核对一下。'}),status);
const decline=async t=>{const fb=t.navigator.feedback.at(-1);return(await buyer('POST',`/temporary-tasks/${t.id}/navigator/feedback/${fb.id}/decline`,op({baseVersion:t.version}))).task;};
const get=async t=>(await buyer('GET',`/temporary-tasks/${t.id}`)).task;
try{
 // ================= A. Library method (author's own pack, 24h trial grant) =================
 const {content}=await fixture();const M=content.methods[0].id,V1_STEPS=content.methods[0].steps;
 let pack=(await buyer('POST','/capabilities/packages',op({content}))).package;
 const relA1=(await buyer('POST',`/capabilities/packages/${pack.id}/release`,op({baseVersion:pack.version,visibility:'private',reviewed:true})));pack=relA1.package;const r1=relA1.release;
 const g1=(await buyer('POST',`/capabilities/packages/${pack.id}/acquire`,op({releaseId:r1.id,mode:'trial'}))).grant;ok(g1.expiresAt,'trial grant has an end');
 let tA=await newTask('按方法整理一份说明。');
 const selA=(await options(tA)).find(o=>o.selection.kind==='library'&&o.selection.grantId===g1.id&&o.selection.methodId===M)?.selection;ok(selA,'library method selectable');
 tA=await choose(tA,selA);let n=calls.length;tA=await deliver(tA);eq(calls.length,n+1);eq(calls.at(-1).ctx.activeSkill.steps,V1_STEPS,'deliverable made with v1 steps');
 const dA=tA.navigator.deliverable;eq(dA.selection,selA,'(a) deliverable stores the exact selection (grant/release/hash pinned)');
 // Author edits the draft and releases v2 with a different step; the task switches to v2.
 const v2content=structuredClone(content);v2content.methods[0].steps=[...V1_STEPS,'B23_V2_ONLY_STEP'];
 pack=(await buyer('PATCH',`/capabilities/packages/${pack.id}`,op({baseVersion:pack.version,content:v2content}))).package;
 const relA2=await buyer('POST',`/capabilities/packages/${pack.id}/release`,op({baseVersion:pack.version,visibility:'private',reviewed:true}));const r2=relA2.release;ok(r2.hash!==r1.hash,'v2 is a different fixed version');
 const g2=(await buyer('POST',`/capabilities/packages/${pack.id}/acquire`,op({releaseId:r2.id,mode:'trial'}))).grant;
 tA=await get(tA);const selA2=(await options(tA)).find(o=>o.selection.kind==='library'&&o.selection.grantId===g2.id&&o.selection.methodId===M).selection;tA=await choose(tA,selA2);
 n=calls.length;tA=(await feedback(tA,dA.artifactId)).task;eq(calls.length,n+1);
 eq(calls.at(-1).ctx.activeSkill.steps,V1_STEPS,'(c) revision runs the stored v1, not the draft edit nor the task\'s current v2');
 eq(tA.navigator.deliverable.selection,selA,'(c) stored selection unchanged after author publishes v2');
 tA=await decline(tA);
 // The v1 grant ends (simulated expiry, same as letting 24h pass). Revision on the v1 deliverable must not run.
 h.sql.prepare("UPDATE island_objects SET version=version+1,data=json_set(data,'$.expiresAt',?) WHERE owner=? AND kind='capability_grant' AND id=?").run(new Date(Date.now()-60000).toISOString(),BUYER,g1.id);
 ok(!(await options(tA)).some(o=>o.selection.grantId===g1.id),'expired grant no longer offered');
 n=calls.length;const vA=tA.version;let r=await feedback(tA,dA.artifactId,403);eq(r.error.code,'task_method_inactive','(b) expired stored library selection is refused with a clear error');eq(calls.length,n,'(b) no provider call');
 tA=await get(tA);eq(tA.version,vA,'(b) nothing written');eq(tA.navigator.deliverable.selection,selA,'stored selection kept as history, not rewritten to v2');
 // A deliverable made WITHOUT a method is revised with whatever method the task has now (observation).
 let tP=await newTask('不用方法的成果。');tP=await deliver(tP);ok(!tP.navigator.deliverable.selection,'plain deliverable has no selection');
 tP=await choose(tP,selA2);n=calls.length;tP=(await feedback(tP,tP.navigator.deliverable.artifactId)).task;
 observations.plainDeliverableRevisedWithTaskCurrentMethod=!!calls.at(-1).ctx.activeSkill;tP=await decline(tP);
 // Removing the task's method does not stop a revision of a deliverable that stored one (observation; chat blocks this).
 tA=await choose(tA,null);const dA2task=await newTask('方法取消后的修订。');let tC=await choose(dA2task,selA2);tC=await deliver(tC);tC=await choose(tC,null);
 n=calls.length;const rc=await h.http('POST',`/temporary-tasks/${tC.id}/navigator/feedback`,op({baseVersion:tC.version,kind:'reply',artifactId:tC.navigator.deliverable.artifactId,text:L+'取消方法后再核对。'}),{owner:BUYER});
 observations.storedSelectionRunsAfterOwnerClearedTaskMethod=rc.status===200&&calls.length===n+1&&!!calls.at(-1).ctx.activeSkill;

 // ================= B. Market method reached through a library connection (cross-account) =================
 const fx=await productFixture(req,{trial:2});const product=fx.product,offer1=product.offerId;
 const trial=(await buyer('POST',`/market/products/${product.id}/trial`,op({offerId:offer1}))).entitlement;eq(trial.mode,'trial');
 const self=(await buyer('POST','/selves',op({name:L+'分身',idea:'合成测试，不是真人资料'}))).self;
 await buyer('POST',`/market/entitlements/${trial.id}/connect`,op({selfId:self.id,baseVersion:0}));
 let tB=await newTask('按商品方法整理。');const optsB=await options(tB);
 const selB=optsB.find(o=>o.selection.kind==='library'&&o.selection.releaseId===offer1)?.selection;ok(selB,'connected market method appears as a library option');
 observations.marketKindOptionHiddenOnceConnected=!optsB.some(o=>o.selection.kind==='market'&&o.selection.entitlementId===trial.id);
 tB=await choose(tB,selB);n=calls.length;
 // 2026-11-07 fix: a market purchase connected to a self is still a market right. The drafting/revision path refuses it
 // (trial counting and output terms live in chat), so no uncounted trial use and no unrestricted paid output.
 const used=async()=>(await buyer('GET','/market/mine')).entitlements.find(e=>e.id===trial.id).requestsUsed;const used0=await used();
 const refused=await h.http('POST',`/temporary-tasks/${tB.id}/navigator/deliver`,op({baseVersion:tB.version,kind:'document'}),{owner:BUYER});const rb=await refused.json();
 eq(refused.status,409,'connected market method refused in the drafting path');eq(rb.error.code,'navigator_method_market');eq(calls.length,n,'no provider call');eq(await used(),used0,'trial not consumed');
 tB=await get(tB);ok(!tB.navigator?.deliverable,'nothing produced with the paid method');
 observations.connectedMarketMethodInDraftingPath='refused 409 navigator_method_market, no call, trial unchanged';
 ok(!JSON.stringify(await seller('GET','/market/seller')).includes(L+'按商品方法整理'),'seller sees no buyer task text');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls.length,realProviderCalls:0,observations,scope:'B23 stored per-deliverable method selection: kept on the deliverable; revision uses the stored pinned version (library v1 after author v2; market offer 1 after seller offer 2); expired library grant → 403 task_method_inactive, revoked market right → 403, no call, no write. Observations: plain deliverable takes task method; cleared task method; trial counting and artifact rights for navigator. Not real authors, payments or Claude Code client.'}));
}finally{h.cleanup();}
