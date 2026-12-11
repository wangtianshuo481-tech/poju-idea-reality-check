import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

// Real API handlers, parsing jobs and SQLite. Only the provider is a deterministic fixture.
const h=await createUnifiedHost({owner:'batch1-material-owner'}),seen=[];
let checks=0,duringReply=null;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const get=p=>h.ok('GET',p),post=(p,b,key=crypto.randomUUID())=>h.ok('POST',p,b,{idem:key});
const usage=source=>({source,allowAI:true,scope:'current_task',purpose:'分析合成讲义并生成本任务的学习提纲',permissionBasis:source==='own_work'?'合成作者本人创作。':'合成许可明确允许上传、AI处理及在此学习提纲中引用；仅限当前任务，不公开转售。'});
async function source(license,{owner,name=license,parsed=true}={}){
 const text='合成资料 '+name+'：核对事实、记录限制，再整理学习提纲。',bytes=new TextEncoder().encode(text),opts=owner?{owner}:{};
 const up=await h.ok('POST','/materials/upload-url',{filename:name+'.txt',size:bytes.length,license},{...opts,idem:crypto.randomUUID()});
 if(parsed){await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),bytes,opts);await h.ok('POST','/materials/'+up.material.id+'/process',{}, {...opts,idem:crypto.randomUUID()});await h.drain();}
 const material=(await h.ok('GET','/materials/'+up.material.id,undefined,opts)).material;
 if(parsed)eq(material.parse.state,'parsed',name+' really parsed');
 return {id:material.id,version:material.version,text,license};
}
const ref=(m,use=usage(m.license))=>({id:m.id,version:m.version,...(use?{usage:use}:{})});
async function rejected(path,body,pattern,options={}){
 const before=seen.length,r=await h.http('POST',path,body,{idem:crypto.randomUUID(),...options});
 eq(r.status,400,'rejected before creating work: '+JSON.stringify(r.body.error));
 eq(r.body.error.code,'VALIDATION_FAILED');if(pattern)ok(pattern.test(r.body.error.message),r.body.error.message);eq(seen.length,before,'rejected request made no provider call');
 return r;
}
try{
 h.state.env.pojuai='synthetic';h.state.env.ISLAND_ALLOWED_ACCOUNTS='batch1-material-owner';
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:1000000,monthlyLimit:10000000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'Isolated synthetic fixture',checkedOn:'2026-11-20'}]}});
 h.setDeps({caller:async request=>{
  const input=JSON.parse(request.input.at(-1).content);seen.push(input);
  for(const doc of input.taskDocuments??[]){eq(doc.kind,'task_material');eq(doc.usage.scope,'current_task');eq(doc.usage.allowAI,true);ok(!!doc.usage.purpose&&!!doc.usage.permissionBasis);}
  if(duringReply){const f=duringReply;duringReply=null;await f();}
  return reply({mode:'explain',explanation:'合成提纲已按所选材料起草。',nextAction:'核对许可和内容。',checkQuestion:'',citations:(input.taskDocuments??[]).map(d=>({sourceId:d.id,quote:d.text})),action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[{kind:'document',title:'合成学习提纲',body:'仅限此任务的合成学习提纲。'}]});
 }});
 const own=await source('own_work'),licensed=await source('licensed'),permitted=await source('permission_granted'),publicDoc=await source('public'),unknown=await source('unknown'),pending=await source('licensed',{name:'not-parsed',parsed:false}),foreign=await source('licensed',{owner:'another-account',name:'foreign'});
 const initial=(await get('/workspace')).tasks.length;
 await rejected('/workspace/start',{text:'合成学习任务',materials:[ref(publicDoc,null)]},/许可|用途/);
 await rejected('/workspace/start',{text:'合成学习任务',materials:[ref(unknown,usage('public'))]},/使用权.*不确定/);
 await rejected('/workspace/start',{text:'合成学习任务',materials:[ref(pending)]},/尚未完成解析/);
 await rejected('/workspace/start',{text:'合成学习任务',materials:[ref(foreign)]},/不属于当前账户/);
 await rejected('/workspace/start',{text:'合成学习任务',materials:[ref(publicDoc,usage('own_work'))]},/来源声明.*不一致/);
 await rejected('/workspace/start',{text:'合成学习任务',materials:[ref(publicDoc,{...usage('public'),scope:'model_training'})]},null);
 await rejected('/workspace/start',{text:'合成学习任务',materials:[ref(publicDoc,{...usage('public'),allowAI:false})]},null);
 await rejected('/workspace/start',{text:'合成学习任务',materials:[ref(publicDoc,{...usage('public'),permissionBasis:' '})]},null);
 await rejected('/workspace/start',{text:'合成学习任务',materials:[{...ref(licensed),version:licensed.version+1}]},/版本.*变化/);
 eq((await get('/workspace')).tasks.length,initial,'invalid refs never leave empty tasks');

 let permittedPath,permittedArtifact;
 for(const m of [own,permitted]){
  const task=await post('/workspace/start',{text:'按所选许可整理合成提纲',materials:[ref(m)]});await h.drain();
  const path='/workspace/conversations/'+task.thread,turn=(await get(path)).messages.find(x=>x.id===task.messageId);
  eq(turn.state,'ready');eq(turn.answer.citations.map(x=>x.sourceId),['material:'+m.id]);
  eq(seen.at(-1).taskDocuments.map(d=>d.text),[m.text]);
  if(m===permitted){permittedPath=path;permittedArtifact=path+'/'+task.messageId+'/artifacts/0';}
 }
 const body={text:'按公开条款允许的范围整理合成讲义',materials:[ref(publicDoc)]},key='batch1-public-start';
 const task=await post('/workspace/start',body,key);eq(await post('/workspace/start',body,key),task,'start receipt replay is stable');
 const path='/workspace/conversations/'+task.thread,mp=path+'/materials';
 const queued=await h.http('POST',mp,{action:'attach',version:(await get(mp)).version,materialId:licensed.id,materialVersion:licensed.version,usage:usage('licensed')},{idem:'batch1-queued-attach'});eq(queued.status,409,'cannot change materials in a queued task');
 await h.drain();
 const ap=path+'/'+task.messageId+'/artifacts/0';eq((await get(ap)).title,'合成学习提纲');
 let view=await get(mp);eq(view.materials[0].usage,usage('public'));eq(view.materials[0].reason,null);
 const attach={action:'attach',version:view.version,materialId:licensed.id,materialVersion:licensed.version,usage:usage('licensed')};
 const accepted=await post(mp,attach,'batch1-attach-licensed');eq(await post(mp,attach,'batch1-attach-licensed'),accepted,'attachment receipt replay is stable');
 const altered=await h.http('POST',mp,{...attach,usage:{...attach.usage,purpose:'另一个用途'}},{idem:'batch1-attach-licensed'});eq(altered.status,409,'same operation cannot change the permission declaration');
 const stale=await h.http('POST',mp,{action:'detach',version:view.version,materialId:publicDoc.id},{idem:'batch1-stale-detach'});eq(stale.status,409,'stale context version cannot withdraw a different selection');
 view=await get(mp);
 await rejected(mp,{action:'attach',version:view.version,materialId:permitted.id,materialVersion:permitted.version},/许可|用途/);
 await rejected(mp,{action:'attach',version:view.version,materialId:unknown.id,materialVersion:unknown.version},/使用权.*不确定/);
 await rejected(mp,{action:'attach',version:view.version,materialId:pending.id,materialVersion:pending.version,usage:usage('licensed')},/尚未完成解析/);
 await rejected(mp,{action:'attach',version:view.version,materialId:foreign.id,materialVersion:foreign.version,usage:usage('licensed')},/不属于当前账户/);
 await rejected(mp,{action:'attach',version:view.version,materialId:permitted.id,materialVersion:permitted.version,usage:{...usage('permission_granted'),scope:'public_distribution'}},/超出当前任务范围/);
 eq((await h.http('GET',mp,undefined,{owner:'another-account'})).status,404,'foreign owner cannot inspect task grants');
 const follow=await post(path,{text:'引用当前两份材料继续整理',profileVersion:0});await h.drain();
 const followAp=path+'/'+follow.messageId+'/artifacts/0';
 eq(seen.at(-1).taskDocuments.map(d=>d.id).sort(),['material:'+publicDoc.id,'material:'+licensed.id].sort());
 eq((await get(path)).messages.find(x=>x.id===follow.messageId).answer.citations.length,2,'both authorised source quotes are grounded');
 eq((await get(followAp)).title,'合成学习提纲','licensed source reaches delivered artifact');
 await post(mp,{action:'detach',version:(await get(mp)).version,materialId:publicDoc.id});
 eq((await h.http('GET',ap)).status,409,'withdrawing public source hides its dependent original');
 eq((await h.http('GET',followAp)).status,409,'dependent multi-source artifact remains restricted');
 await post(mp,{action:'attach',version:(await get(mp)).version,materialId:publicDoc.id,materialVersion:publicDoc.version,usage:usage('public')});
 eq((await h.http('GET',ap)).status,409,'a fresh grant does not revive an old withdrawn derivative');
 await post(mp,{action:'detach',version:(await get(mp)).version,materialId:publicDoc.id});
 const continued=await post(path,{text:'仅使用剩余许可材料续做',profileVersion:0});await h.drain();
 eq((await get(path)).messages.find(x=>x.id===continued.messageId).state,'ready');
 eq(seen.at(-1).taskDocuments.map(d=>d.id),['material:'+licensed.id]);
 ok(!JSON.stringify(seen.at(-1)).includes(publicDoc.text),'withdrawn source and dependent history are excluded');
 duringReply=async()=>post(mp,{action:'detach',version:(await get(mp)).version,materialId:licensed.id});
 const race=await post(path,{text:'运行中撤回许可资料',profileVersion:0});await h.drain();
 const raced=(await get(path)).messages.find(x=>x.id===race.messageId);ok(raced.state!=='ready','mid-call withdrawal prevents a result being committed');eq(raced.deliverables,[]);
 await h.ok('DELETE','/materials/'+permitted.id);
 const deletedView=await get(permittedPath+'/materials');
 eq(deletedView.materials[0].available,false);ok(/已删除/.test(deletedView.materials[0].reason),'deleted material explains unavailability');
 eq((await h.http('GET',permittedArtifact)).status,409,'deleting an authorised source withholds its dependent artifact');
 console.log(JSON.stringify({passed:true,checks,syntheticModelCalls:seen.length,realModelCalls:0,productionWrites:0,scope:'Actual v2 upload/parse/start/attach/generation/citation/artifact APIs; scoped permission, owner, CAS, idempotency, withdrawal and race.'}));
}finally{h.cleanup();}
