// Batch 10: kept manuscripts and long reports split what the owner may still do after a source or method right ends.
// An ended method follows the terms of the offer actually obtained; withdrawal, lifecycle or scope changes keep
// edit/restore closed (no revival of withdrawn sources); the owner's own lines can always be exported; AI never resumes.
// A long report made from a license-limited result keeps that result's terms. Actual HTTP + isolated SQLite +
// synthetic provider; no real payment.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {productFixture,op} from '../b12/market-fixture.mjs';

let checks=0,calls=0,reply='';
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const hash=t=>createHash('sha256').update(t).digest('hex');
const h=await createIslandHost({owner:'buyer',caller:async()=>{calls++;return{status:'completed',usage:{input_tokens:10,output_tokens:20,total_tokens:30},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:reply,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]};}});
async function req(owner,method,path,body,status=200){const r=await h.http(method,path,body,{owner}),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error??''));return v;}
const buyer=(m,p,b,s)=>req('buyer',m,p,b,s);
const AI='第一行：按方法整理的申请要点。\n第二行：仍在考虑，不等于决定。',OWN='第三行：这是我自己补充的话。';
const revoke=id=>h.sql.prepare("UPDATE island_market_records SET version=version+1,data=json_set(data,'$.status','revoked','$.version',version+1) WHERE kind='entitlement' AND id=?").run(id);
const newSelf=async name=>(await buyer('POST','/selves',op({name,idea:'合成验收'}))).self;
async function say(selfId,text,extra={}){const a=(await buyer('GET','/world')).selves.find(s=>s.id===selfId);reply=AI;const r=(await buyer('POST','/runs',op({selfId,baseVersion:a.version,kind:'talk',text,materialIds:[],capabilityPolicy:'none',...extra}))).run;await buyer('POST',`/runs/${r.id}/advance`,op({expectedIndex:0}));const w=await buyer('GET','/world');return{speech:w.events.find(e=>e.runId===r.id&&e.type==='speech'),input:w.events.find(e=>e.runId===r.id&&e.type==='user')};}
// Keep a reply as a manuscript, then add one line of the owner's own.
async function kept(selfId,extra,title){const {speech,input}=await say(selfId,'合成请求：整理申请要点。',extra);ok(speech,'Reply exists: '+title);const path=`/selves/${selfId}/manuscripts`;let m=(await buyer('POST',path,op({eventId:speech.id,title,designation:'kept'}))).manuscript;
 m=(await buyer('POST',`${path}/${m.id}/edit`,op({baseVersion:m.version,revisionId:m.currentRevisionId,content:AI+'\n'+OWN}))).manuscript;return{m,doc:`${path}/${m.id}`,speech,input};}
async function methodFor(selfId,product){const right=(await buyer('POST',`/market/products/${product.id}/trial`,op({offerId:product.offerId}))).entitlement;await buyer('POST',`/market/entitlements/${right.id}/connect`,op({selfId,baseVersion:0}));
 const lib=await buyer('GET','/capabilities'),pack=lib.packages.find(p=>p.marketDelivery?.entitlementId===right.id),binding=lib.bindings.find(b=>b.selfId===selfId&&b.packageId===pack.id);ok(pack&&binding,'Bought method connected to the self');
 return{right,capability:{capabilityPolicy:undefined,capability:{bindingId:binding.id,skillId:pack.releases[0].content.methods[0].id}}};}
const rightsOf=d=>[d.rights.ownerEdit,d.rights.fullExport,d.rights.ownTextExport,d.rights.aiActions];
const blockedAI=async(doc,m)=>{const before=calls,text=(m.revisions.at(-1).content??AI).slice(0,4),r=await h.http('POST',`${doc}/suggestions`,op({baseVersion:m.version,revisionId:m.currentRevisionId,start:0,end:4,selectionHash:hash(text),instruction:'改写'}),{owner:'buyer'});ok(r.status>=400,'AI suggestion stays off');eq(calls,before,'No model call');};
const withdraw=async input=>{const mem=(await buyer('POST','/memories',op({selfId:input.selfId,sourceEventId:input.id,text:input.text,subject:'self',kind:'consideration'}))).memory;await buyer('PATCH','/memories/'+mem.id,op({baseVersion:mem.version,active:false}));};
try{
 const P1=(await productFixture(req,{trial:6})).product,P2=(await productFixture(req,{trial:6,modify:true,download:true})).product;
 const S1=await newSelf('合成稿件一'),S2=await newSelf('合成稿件二'),S0=await newSelf('合成稿件零');
 const M1=await methodFor(S1.id,P1),M2=await methodFor(S2.id,P2);
 const k1=await kept(S1.id,M1.capability,'不可改不可下载'),k2=await kept(S2.id,M2.capability,'可改可下载'),k2b=await kept(S2.id,M2.capability,'可改可下载但来源撤回'),k0=await kept(S0.id,{},'本人资料撤回');
 let d=await buyer('GET',k1.doc);eq(rightsOf(d),[true,true,true,true],'Active right: normal use');ok(!('ownText' in d),'No own-text split while active');

 // A. Offer allows neither modifying nor downloading outputs.
 revoke(M1.right.id);d=await buyer('GET',k1.doc);eq(d.source.record.readOnly,true);eq(rightsOf(d),[false,false,true,false]);ok(d.rights.basis.includes('条款'),'Basis names the terms obtained: '+d.rights.basis);eq(d.ownText,OWN,'Own lines exclude AI lines');
 eq(d.manuscript.revisions.at(-1).content,AI+'\n'+OWN,'History stays readable');
 let r=await buyer('POST',k1.doc+'/edit',op({baseVersion:k1.m.version,revisionId:k1.m.currentRevisionId,content:'试图改写'}),403);eq(r.error.code,'manuscript_license');
 r=await buyer('POST',k1.doc+'/restore',op({baseVersion:k1.m.version,revisionId:k1.m.revisions[0].id}),403);eq(r.error.code,'manuscript_license');
 await blockedAI(k1.doc,k1.m);
 r=await buyer('POST',`/selves/${S1.id}/manuscripts`,op({eventId:k1.speech.id,title:'撤权后另存',designation:'kept'}),409);eq(r.error.code,'manuscript_source_unavailable','Ended method output cannot be kept anew');

 // B. Offer allows modifying and downloading: hand edits and restore continue; the method and AI do not.
 revoke(M2.right.id);d=await buyer('GET',k2.doc);eq(rightsOf(d),[true,true,true,false]);
 let m2=(await buyer('POST',k2.doc+'/edit',op({baseVersion:k2.m.version,revisionId:k2.m.currentRevisionId,content:AI+'\n'+OWN+'\n第四行：撤权后我自己的补充。'}))).manuscript;eq(m2.revisions.at(-1).editor,'owner');
 d=await buyer('GET',k2.doc);eq(d.ownText,OWN+'\n第四行：撤权后我自己的补充。');
 m2=(await buyer('POST',k2.doc+'/restore',op({baseVersion:m2.version,revisionId:m2.revisions[0].id}))).manuscript;eq(m2.revisions.at(-1).restoredFromRevisionId,m2.revisions[0].id,'Restore works by hand');
 await blockedAI(k2.doc,m2);


 // D. The owner withdrew the condition behind a reply: no revival as a current draft, own lines still exportable.
 await withdraw(k0.input);d=await buyer('GET',k0.doc);eq(rightsOf(d),[false,true,true,false]);eq(d.ownText,OWN);
 r=await buyer('POST',k0.doc+'/edit',op({baseVersion:k0.m.version,revisionId:k0.m.currentRevisionId,content:'试图改写'}),409);eq(r.error.code,'manuscript_source_unavailable');
 r=await buyer('POST',k0.doc+'/restore',op({baseVersion:k0.m.version,revisionId:k0.m.revisions[0].id}),409);eq(r.error.code,'manuscript_source_unavailable','Withdrawn source is not revived');
 await blockedAI(k0.doc,k0.m);

 // E. Method ended with permissive terms, but the source was also withdrawn: the withdrawal still wins.
 await withdraw(k2b.input);d=await buyer('GET',k2b.doc);eq(d.rights.ownerEdit,false,'Permissive terms do not revive a withdrawn source');ok(d.rights.basis.includes('撤回'));
 r=await buyer('POST',k2b.doc+'/edit',op({baseVersion:k2b.m.version,revisionId:k2b.m.currentRevisionId,content:'试图改写'}),409);eq(r.error.code,'manuscript_source_unavailable');

 // F. Long reports made from a method result keep that result's terms after the right ends.
 const marker=a=>`请继续处理这份任务成果（成果 ${a.id}，版本 ${a.currentRevisionId}）。`;
 async function longFrom(product){const right=(await buyer('POST',`/market/products/${product.id}/trial`,op({offerId:product.offerId}))).entitlement;let t=(await buyer('POST','/temporary-tasks',op({text:'合成任务：按方法整理。'}))).task;const path='/temporary-tasks/'+t.id;
  const selection=(await buyer('GET',path+'/methods?generation=1')).options.find(o=>o.selection.kind==='market'&&o.selection.offerId===product.offerId).selection;t=(await buyer('POST',path+'/methods',op({baseVersion:t.version,selection}))).task;
  reply=AI;t=(await buyer('POST',path+'/send',op({baseVersion:t.version,text:'请整理。'}))).task;eq(t.run.status,'completed',JSON.stringify(t.run.error));
  const a=(await buyer('POST',path+'/artifacts',op({messageId:t.messages.filter(x=>x.role==='assistant').at(-1).id}))).artifact;t=(await buyer('GET',path)).task;
  const made=await buyer('POST',path+'/long-reports',op({baseVersion:t.version,text:'合成两节报告。\n\n'+marker(a),maxCalls:6}));return{right,path,a,L:made.artifact};}
 const f1=await longFrom((await productFixture(req,{trial:6})).product),f2=await longFrom((await productFixture(req,{trial:6,modify:true,download:true})).product);
 let env=await buyer('GET',`${f1.path}/artifacts/${f1.L.id}`);eq(env.readOnly,false,'Before the right ends the long report is normal');eq(env.rights.aiActions,true);
 revoke(f1.right.id);revoke(f2.right.id);
 env=await buyer('GET',`${f1.path}/artifacts/${f1.L.id}`);eq(env.readOnly,true);eq([env.rights.ownerEdit,env.rights.fullExport,env.rights.ownTextExport,env.rights.aiActions],[false,false,true,false],'Long report inherits no-modify/no-download terms');ok(env.rights.basis.startsWith('来自所选成果：'));ok(env.restriction.includes('方法使用权已结束'));
 r=await buyer('POST',`${f1.path}/artifacts/${f1.L.id}/edit`,op({baseRevisionId:f1.L.currentRevisionId,content:'试图改写'}),403);eq(r.error.code,'temporary_artifact_license');
 const before=calls;r=await h.http('POST',`${f1.path}/artifacts/${f1.L.id}/long/step`,op({baseVersion:f1.L.version}),{owner:'buyer'});ok(r.status>=400,'Long report cannot keep generating');eq(calls,before,'No model call');
 // Permissive terms: hand edits and export continue, but generation is shown as stopped (its steps re-supply the selected result).
 env=await buyer('GET',`${f2.path}/artifacts/${f2.L.id}`);eq(env.readOnly,true);eq([env.rights.ownerEdit,env.rights.fullExport,env.rights.aiActions],[true,true,false],'Long report stops generating but keeps permissive terms');ok(env.restriction.includes('继续生成不再提供'));
 const L2=(await buyer('POST',`${f2.path}/artifacts/${f2.L.id}/edit`,op({baseRevisionId:f2.L.currentRevisionId,content:'我自己重写的报告提纲。'}))).artifact;eq(L2.revisions.at(-1).editor,'owner','Hand edit allowed by the terms');
 env=await buyer('GET',`${f2.path}/artifacts/${f2.L.id}`);eq(env.ownText,'我自己重写的报告提纲。');
 const before2=calls;r=await h.http('POST',`${f2.path}/artifacts/${f2.L.id}/long/step`,op({baseVersion:L2.version}),{owner:'buyer'});ok(r.status>=400,'No generation after the selected result lost its method');eq(calls,before2);
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,realStripeRequests:0,productionWrites:0,scope:'Actual HTTP/isolated SQLite: kept manuscripts after a bought method ended follow the offer terms (no-modify/no-download, modify+download); withdrawn sources keep edit/restore closed even with permissive terms; own lines exportable; AI suggestion off with no model call; long reports made from a method result inherit its terms. Not real payment.'}));
}finally{h.cleanup();}
