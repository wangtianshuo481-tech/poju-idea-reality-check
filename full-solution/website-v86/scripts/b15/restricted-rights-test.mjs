// Batch 4: after a source or method right ends, what the owner may still do with a saved result
// follows the actual cause and the terms of the offer they obtained. History stays readable,
// the owner's own lines can always be exported, and AI or the restricted method never resume.
// Actual HTTP + isolated SQLite + synthetic provider; no real payment.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {productFixture,op} from '../b12/market-fixture.mjs';

let checks=0,calls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const hash=t=>createHash('sha256').update(t).digest('hex');
const AI_TEXT='第一行：按方法整理的申请要点。\n第二行：仍在考虑，不等于决定。';
const h=await createIslandHost({owner:'buyer',caller:async()=>{calls++;return{status:'completed',usage:{input_tokens:10,output_tokens:20,total_tokens:30},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:AI_TEXT,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]};}});
async function req(owner,method,path,body,status=200){const r=await h.http(method,path,body,{owner}),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error??''));return v;}
const buyer=(m,p,b,s)=>req('buyer',m,p,b,s);
const OWN='第三行：这是我自己补充的话。';
async function savedResult(task){const path='/temporary-tasks/'+task.id;task=(await buyer('POST',path+'/send',op({baseVersion:task.version,text:task.draft||'请整理。'}))).task;eq(task.run.status,'completed',JSON.stringify(task.run.error));
 const reply=task.messages.filter(m=>m.role==='assistant').at(-1);let a=(await buyer('POST',path+'/artifacts',op({messageId:reply.id}))).artifact;
 a=(await buyer('POST',`${path}/artifacts/${a.id}/edit`,op({baseRevisionId:a.currentRevisionId,content:AI_TEXT+'\n'+OWN}))).artifact;return{task,a,path};}
const blockedAI=async(task,a,path)=>{const before=calls,sel=a.revisions.at(-1).content.slice(0,4);
 const s=await h.http('POST',`${path}/artifacts/${a.id}/suggest`,op({baseRevisionId:a.currentRevisionId,start:0,end:4,selectionHash:hash(sel),instruction:'改写'}),{owner:'buyer'});ok(s.status>=400,'AI suggestion stays off');
 task=(await buyer('GET',path)).task;const c=await h.http('POST',path+'/send',op({baseVersion:task.version,text:`请继续处理这份任务成果（成果 ${a.id}，版本 ${a.currentRevisionId}）。`}),{owner:'buyer'});ok(c.status>=400,'AI continuation stays off');eq(calls,before,'No model call after the source or right ended');};
try{
 // A. The owner's own material was deselected: repair by hand is allowed.
 let task=(await buyer('POST','/temporary-tasks',op({text:'合成任务：整理申请要点。'}))).task;const mid=crypto.randomUUID(),mtext='合成资料：只是在考虑。';
 task=(await buyer('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:mid,title:'本人资料',text:mtext,hash:hash(mtext)}]}))).task;
 let {task:t1,a:a1,path:p1}=await savedResult(task);
 t1=(await buyer('POST',`${p1}/material-selection`,op({baseVersion:t1.version,materialId:mid,selected:false}))).task;
 let env=await buyer('GET',`${p1}/artifacts/${a1.id}`);eq(env.readOnly,true);eq([env.rights.ownerEdit,env.rights.fullExport,env.rights.aiActions],[true,true,false]);eq(env.ownText,OWN,'Own lines exclude AI lines');ok(env.restriction.includes('可以亲手修复'));
 a1=(await buyer('POST',`${p1}/artifacts/${a1.id}/edit`,op({baseRevisionId:env.artifact.currentRevisionId,content:'本人亲手修复后的文字。'}))).artifact;eq(a1.revisions.at(-1).editor,'owner','Owner repair saved as a new version');eq(a1.revisions.length,3,'Earlier versions kept');
 a1=(await buyer('POST',`${p1}/artifacts/${a1.id}/restore`,op({baseRevisionId:a1.currentRevisionId,revisionId:a1.revisions[1].id}))).artifact;eq(a1.revisions.at(-1).content,AI_TEXT+'\n'+OWN,'Restore works by hand');
 await blockedAI(t1,a1,p1);

 // B. A bought method's right ended and its terms do not allow modifying or downloading outputs.
 const {product}=await productFixture(req);const trial=(await buyer('POST',`/market/products/${product.id}/trial`,op({offerId:product.offerId}))).entitlement;
 const pick=async()=>{let t=(await buyer('POST','/temporary-tasks',op({text:'合成任务：按方法整理。'}))).task;const path='/temporary-tasks/'+t.id,selection=(await buyer('GET',path+'/methods?generation=1')).options.find(o=>o.selection.kind==='market'&&o.selection.offerId===currentOffer).selection;t=(await buyer('POST',path+'/methods',op({baseVersion:t.version,selection}))).task;return t;};
 let currentOffer=product.offerId;let {task:t2,a:a2,path:p2}=await savedResult(await pick());
 const revoke=id=>h.sql.prepare("UPDATE island_market_records SET version=version+1,data=json_set(data,'$.status','revoked','$.version',version+1) WHERE kind='entitlement' AND id=?").run(id);
 env=await buyer('GET',`${p2}/artifacts/${a2.id}`);eq(env.readOnly,false);eq(env.rights.aiActions,true,'Active right: normal use');
 revoke(trial.id);
 env=await buyer('GET',`${p2}/artifacts/${a2.id}`);eq(env.readOnly,true);eq([env.rights.ownerEdit,env.rights.fullExport,env.rights.ownTextExport,env.rights.aiActions],[false,false,true,false]);ok(/第\d+号报价/.test(env.rights.basis),'Basis names the offer actually obtained');eq(env.ownText,OWN);ok(env.restriction.includes('不允许修改'));
 eq(env.artifact.revisions.at(-1).content,AI_TEXT+'\n'+OWN,'History stays readable');
 let r=await buyer('POST',`${p2}/artifacts/${a2.id}/edit`,op({baseRevisionId:a2.currentRevisionId,content:'试图改写'}),403);eq(r.error.code,'temporary_artifact_license');
 r=await buyer('POST',`${p2}/artifacts/${a2.id}/restore`,op({baseRevisionId:a2.currentRevisionId,revisionId:a2.revisions[0].id}),403);eq(r.error.code,'temporary_artifact_license');
 await blockedAI(t2,a2,p2);

 // C. Terms allow modifying and downloading: hand edits continue, the method still does not.
 const second=await productFixture(req,{modify:true,download:true});const trial2=(await buyer('POST',`/market/products/${second.product.id}/trial`,op({offerId:second.product.offerId}))).entitlement;
 currentOffer=second.product.offerId;let {task:t3,a:a3,path:p3}=await savedResult(await pick());revoke(trial2.id);
 env=await buyer('GET',`${p3}/artifacts/${a3.id}`);eq([env.rights.ownerEdit,env.rights.fullExport,env.rights.aiActions],[true,true,false]);ok(env.restriction.includes('仍可亲手修改'));
 a3=(await buyer('POST',`${p3}/artifacts/${a3.id}/edit`,op({baseRevisionId:a3.currentRevisionId,content:AI_TEXT+'\n'+OWN+'\n第四行：撤权后我自己的补充。'}))).artifact;eq(a3.revisions.at(-1).editor,'owner');
 env=await buyer('GET',`${p3}/artifacts/${a3.id}`);eq(env.ownText,OWN+'\n第四行：撤权后我自己的补充。');
 await blockedAI(t3,a3,p3);
 ok(!JSON.stringify(await buyer('GET',`${p3}/artifacts/${a3.id}`)).includes('PRIVATE_UNSELECTED_SOURCE'),'No restricted method body exposed');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,realStripeRequests:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite: deselected own material → hand repair/restore allowed; revoked right with no-modify/no-download terms → read-only, own-lines export only; revoked right with modify/download terms → hand edit and full export; AI suggestion and continuation stay off with no model call in all three. Not real payment.'}));
}finally{h.cleanup();}
