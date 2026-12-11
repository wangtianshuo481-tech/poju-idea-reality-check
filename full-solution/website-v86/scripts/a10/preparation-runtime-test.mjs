import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0,requests=0,calls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},id=()=>crypto.randomUUID(),op=extra=>({generation:1,operationId:id(),...extra});
const response=()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成准备消息回应'+calls+'，不是本人经历。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]});
const h=await createIslandHost({owner:'a10-draft-runtime-synthetic',caller:async()=>{calls++;return response();}});
const dtypes=await import(pathToFileURL(join(h.dir,'draft-types.mjs')).href),studio=await import(pathToFileURL(join(h.dir,'studio-types.mjs')).href);
async function request(method,path,body,status=200,options){requests++;const r=await h.http(method,path,body,options),data=await r.json();eq(r.status,status,JSON.stringify(data.error));return data;}
const snapshot=()=>JSON.stringify(['island_owners','island_objects','island_operations','island_quota','island_market_records'].map(t=>h.sql.prepare('SELECT * FROM '+t+' ORDER BY 1,2').all()));
async function reject(method,path,body,code,status=409,options){const before=snapshot(),beforeCalls=calls,r=await request(method,path,body,status,options);eq(r.error.code,code);eq(snapshot(),before,'Rejected request has no business/quota mutation');eq(calls,beforeCalls,'Rejected request does not call provider');return r;}
const world=()=>request('GET','/world?topics=1'),actor=async sid=>(await world()).selves.find(s=>s.id===sid);
const draftPath=(sid,t)=>'/drafts?selfId='+sid+(t?'&topicId='+t.id:'');
const getDraft=async(sid,t)=>(await request('GET',draftPath(sid,t))).draft;
async function save(sid,base,text,preparation,t,override={}){return request('POST','/drafts',op({selfId:sid,baseVersion:base,text,...(preparation!==undefined?{preparation}:{}),...(t?{topicId:t.id,topicEpoch:t.epoch}:{}),...override}));}
async function send(sid,draft,t,overrides={}){const prep=draft.preparation,s=await actor(sid);return(await request('POST','/runs',op({selfId:sid,baseVersion:s.version,kind:'talk',text:draft.text.trim(),materialIds:prep?.materials.map(m=>m.id)??[],capabilityPolicy:prep?.policy??'none',...(prep?.skillId?{skillId:prep.skillId}:{}),...(prep?.capability?{capability:{bindingId:prep.capability.bindingId,skillId:prep.capability.skillId}}:{}),draftRef:await dtypes.makeDraftReference(draft),...(t?{topicId:t.id,topicEpoch:t.epoch}:{}),...overrides}))).run;}
const complete=(run,operationId=id())=>request('POST','/runs/'+run.id+'/advance',op({expectedIndex:0,operationId}));
function prep(s,ws,refs=[],extra={}){return{version:1,lifecycleVersion:s.lifecycleVersion??0,profileContextVersion:studio.profileContextVersion(ws),profileId:ws?.profileId??null,profileVersion:ws?.profileVersion??null,materials:refs,policy:'none',...extra};}
try{
 const builtin=studio.SKILL_CATALOG.find(m=>m.available&&m.action==='talk'&&!m.needsSelectedMaterial);
 const creation=await request('POST','/workspaces',op({profileId:null,profileVersion:null,name:'合成准备状态分身',idea:'合成F16验收，不是真人资料',place:'atelier',color:'#558DA1',purpose:'对照准备中的消息',situationTags:[],situationText:'',situationKind:'imagined',publicTopics:[],autoResearch:false,skills:[builtin.id],customSkills:[]}));
 let A=creation.self,ws=creation.workspace;
 const B=(await request('POST','/selves',op({name:'合成另一个分身',idea:'不得跨分身恢复材料'}))).self;
 const M=(await request('POST','/materials',op({selfId:A.id,title:'合成材料甲',text:'REF_A_BODY_ONLY_IN_MATERIAL',notes:'版本甲',attitude:'reference'}))).material;
 const N=(await request('POST','/materials',op({selfId:A.id,title:'合成材料乙',text:'REF_B_BODY_ONLY_IN_MATERIAL',notes:'版本乙',attitude:'reference'}))).material;
 const foreign=(await request('POST','/materials',op({selfId:B.id,title:'其他分身的材料',text:'FOREIGN_MATERIAL_BODY',notes:'',attitude:'reference'}))).material;
 const mref=await dtypes.draftMaterialRef(M),nref=await dtypes.draftMaterialRef(N),fref=await dtypes.draftMaterialRef(foreign),empty=prep(A,ws),withM=prep(A,ws,[mref],{skillId:builtin.id,skillHash:await dtypes.draftSkillHash(ws,builtin.id)});
 const beforeSaveCalls=calls;
 let saved=await save(A.id,0,'两处相同的正文',withM),current=saved.draft;
 eq(current.preparation,withM);eq(current.version,1);eq(saved.requestHash,await dtypes.draftOperationHash({generation:1,operationId:saved.operationId,selfId:A.id,baseVersion:0,text:current.text,preparation:withM}));
 ok(!JSON.stringify(current).includes(M.text),'Prepared snapshot stores references, not material body');eq(calls,beforeSaveCalls);
 // A second independent reader receives the exact same immutable snapshot, no model or write.
 const beforeRead=snapshot(),readB=await request('GET',draftPath(A.id));eq(readB.draft,current);eq(readB.preparationInspection.issues,[]);eq(readB.preparationInspection.validMaterialIds,[M.id]);eq(readB.preparationInspection.skillValid,true);eq(snapshot(),beforeRead);
 const receiptURL='/draft-operations/'+saved.operationId+'?generation=1&selfId='+A.id+'&requestHash='+saved.requestHash;
 const receipt=await request('GET',receiptURL);eq(receipt.draft,current);eq(receipt.found,true);eq(snapshot(),beforeRead);
 const replayBody={generation:1,operationId:saved.operationId,selfId:A.id,baseVersion:0,text:current.text,preparation:withM};
 eq((await request('POST','/drafts',replayBody)).draft,current);eq(snapshot(),beforeRead);
 await reject('POST','/drafts',{...replayBody,preparation:empty},'operation_changed');
 // Same text, different choices is a real CAS conflict, not an equal-text acknowledgement.
 const newer=await save(A.id,current.version,current.text,prep(A,ws,[nref]));
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:current.text,preparation:withM}),'draft_conflict');
 eq((await getDraft(A.id)).preparation.materials,[nref]);
 eq((await request('GET',receiptURL)).draft,current,'Original ACK stays exact even after newer selection');
 current=newer.draft;
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:'旧客户端同文覆盖'}),'draft_client_upgrade');
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:'越权',preparation:prep(A,ws,[fref])}),'draft_preparation_changed');
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:'未创建',preparation:empty,materials:[M.text]}),'invalid_input',400);
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:'双选',preparation:{...withM,capability:{bindingId:id(),bindingVersion:1,grantId:id(),grantVersion:1,packageId:id(),releaseId:id(),releaseHash:'a'.repeat(64),skillId:'method'}}}),'invalid_input',400);
 const missing='/draft-operations/'+id()+'?generation=1&selfId='+A.id+'&requestHash='+'a'.repeat(64),beforeMissing=snapshot();eq((await request('GET',missing)).found,false);eq(snapshot(),beforeMissing);
 await reject('GET',receiptURL+'&requestHash='+'a'.repeat(64),undefined,'draft_operation_input',400);
 await reject('GET',receiptURL.replace(saved.requestHash,'a'.repeat(64)),undefined,'draft_operation_scope',404);
 await reject('GET',receiptURL.replace(A.id,B.id),undefined,'draft_operation_scope',404);
 await reject('GET',receiptURL,undefined,'not_found',404,{owner:'a10-foreign-owner'});
 // A body-only pre-creation draft retains the old compatibility route.
 const legacy=await save('__new__',0,'还没有创建分身的旧正文');eq((await getDraft('__new__')).text,legacy.draft.text);
 await reject('POST','/drafts',op({selfId:'__new__',baseVersion:legacy.draft.version,text:'未创建选择',preparation:empty}),'draft_preparation_scope',400);
 // Version/hash, material and policy must be the saved snapshot before provider dispatch.
 const beforeBadRef=calls,s=await actor(A.id),ref=await dtypes.makeDraftReference(current),baseRun=op({selfId:A.id,baseVersion:s.version,kind:'talk',text:current.text,materialIds:[N.id],capabilityPolicy:'none',draftRef:ref});
 await reject('POST','/runs',{...baseRun,draftRef:{...ref,version:ref.version+1}},'draft_reference_changed');
 await reject('POST','/runs',{...baseRun,draftRef:{...ref,hash:'a'.repeat(64)}},'draft_reference_changed');
 await reject('POST','/runs',{...baseRun,text:'另一个正文'},'draft_reference_changed');
 await reject('POST','/runs',{...baseRun,materialIds:[M.id]},'draft_preparation_changed');
 await reject('POST','/runs',{...baseRun,capabilityPolicy:'auto'},'draft_preparation_changed');
 eq(calls,beforeBadRef);
 let run=await send(A.id,current);ok(!Object.hasOwn(run,'_draftRef'),'Private draft reference is not exposed in Run');
 const newerSameText=(await save(A.id,current.version,current.text,withM)).draft;
 const noConsume=await complete(run);eq(noConsume.draft,undefined);eq(await getDraft(A.id),newerSameText,'Newer same-text selection must survive older reply');
 current=newerSameText;
 // A failed/paused old request cannot consume later selection; old API cannot consume prepared drafts.
 let oldRun=(await request('POST','/runs',op({selfId:A.id,baseVersion:(await actor(A.id)).version,kind:'talk',text:current.text,materialIds:[],capabilityPolicy:'none'}))).run;
 eq((await complete(oldRun)).draft,undefined);eq(await getDraft(A.id),current);
 // Exact new snapshot consumes both fields atomically, including whitespace-preserving input hash.
 current=(await save(A.id,current.version,'  精确快照带空白  ',withM)).draft;
 run=await send(A.id,current);const step=id(),done=await complete(run,step);eq(done.draft.text,'');eq(done.draft.version,current.version+1);eq(done.draft.preparation.materials,[]);eq(done.draft.preparation.skillId,undefined);eq(done.draft.preparation.policy,'none');
 const later=(await save(A.id,done.draft.version,'发送后新的草稿',prep(await actor(A.id),ws,[nref]))).draft;
 const beforeReplay=snapshot(),again=await complete(run,step);eq(again.draft,done.draft,'Replay returns only actual earlier consumed snapshot');eq(await getDraft(A.id),later);eq(snapshot(),beforeReplay);
 current=later;
 // Failed and stopped attempts never consume; retry retains the original ref.
 h.setCaller(async()=>{calls++;throw new Error('合成运输失败，不是真实模型');});
 let failed=await send(A.id,current);eq(failed.status,'failed');eq(await getDraft(A.id),current);
 const changedDuringFailure=(await save(A.id,current.version,current.text,empty)).draft;
 h.setCaller(async()=>{calls++;return response();});
 const retried=(await request('POST','/runs/'+failed.id+'/retry',op({}))).run;eq(retried.status,'ready');eq((await complete(retried)).draft,undefined);eq(await getDraft(A.id),changedDuringFailure);
 current=changedDuringFailure;const stopped=await send(A.id,current);await request('POST','/runs/'+stopped.id+'/stop',op({}));await reject('POST','/runs/'+stopped.id+'/advance',op({expectedIndex:0}),'run_not_active');eq(await getDraft(A.id),current);
 current=(await save(A.id,current.version,'材料改版前的待发送消息',prep(A,ws,[nref]))).draft;
 // Updating a source invalidates the saved selection without rewriting its old snapshot.
 const N2=(await request('PATCH','/materials/'+N.id,op({baseVersion:N.version,notes:'材料已改版'}))).material;
 const beforeInvalidRead=snapshot(),invalid=await request('GET',draftPath(A.id));eq(invalid.draft,current);eq(invalid.preparationInspection.validMaterialIds,[]);eq(invalid.preparationInspection.issues[0].kind,'material');eq(snapshot(),beforeInvalidRead);
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:'继续编辑仍不可静默升版',preparation:current.preparation}),'draft_preparation_changed');
 await reject('POST','/runs',op({selfId:A.id,baseVersion:(await actor(A.id)).version,kind:'talk',text:current.text,materialIds:[N.id],capabilityPolicy:'none',draftRef:await dtypes.makeDraftReference(current)}),'draft_preparation_changed');
 const invalidScope={...empty,profileContextVersion:empty.profileContextVersion+1};await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:'旧资料授权',preparation:invalidScope}),'draft_preparation_changed');
 const invalidSkill={...withM,skillHash:'a'.repeat(64)};await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:'方法内容已变化',preparation:invalidSkill}),'draft_preparation_changed');
 // Explicit removal creates a fresh current snapshot; nothing is automatically upgraded.
 current=(await save(A.id,current.version,'已明确移除失效选择',empty)).draft;
 // Actual catalog install and exact capability binding/grant references restore without using a trial.
 const entry=(await request('GET','/capabilities/skill-library')).entries[0];
 const installed=await request('POST','/capabilities/skill-library/install',op({selfId:A.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 let binding=installed.binding;const pack=installed.package,release=installed.release,grant=installed.grant,method=release.content.methods[0];
 const capref=b=>({bindingId:b.id,bindingVersion:b.version,grantId:b.grantId,grantVersion:grant.version,packageId:pack.id,releaseId:release.id,releaseHash:release.hash,skillId:method.id});
 const capprep=prep(A,ws,[],{capability:capref(binding)});current=(await save(A.id,current.version,'能力选择草稿',capprep)).draft;
 const capReadBefore=snapshot(),capRead=await request('GET',draftPath(A.id));eq(capRead.preparationInspection.capabilityValid,true);eq(snapshot(),capReadBefore);
 binding=(await request('PATCH','/capabilities/bindings/'+binding.id,op({selfId:A.id,packageId:pack.id,releaseId:release.id,grantId:grant.id,baseVersion:binding.version,enabled:false}))).binding;
 const disabled=await request('GET',draftPath(A.id));eq(disabled.draft,current);eq(disabled.preparationInspection.capabilityValid,false);ok(disabled.preparationInspection.issues.some(x=>x.kind==='capability'));
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:current.text,preparation:capprep}),'draft_preparation_changed');
 binding=(await request('PATCH','/capabilities/bindings/'+binding.id,op({selfId:A.id,packageId:pack.id,releaseId:release.id,grantId:grant.id,baseVersion:binding.version,enabled:true}))).binding;
 eq((await request('GET',draftPath(A.id))).preparationInspection.capabilityValid,false,'Re-enabling does not silently upgrade saved binding version');
 const freshCap=prep(A,ws,[],{capability:capref(binding)});current=(await save(A.id,current.version,'明确核对新授权版本',freshCap)).draft;
 // Controlled authoritative expiry fixture: same saved grant reference becomes unusable, never renewed on read.
 const expiredGrant={...grant,mode:'trial',expiresAt:'2020-01-01T00:00:00.000Z'};
 h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='capability_grant' AND id=?").run(JSON.stringify(expiredGrant),h.owner,grant.id);
 const beforeExpiryRead=snapshot(),expired=await request('GET',draftPath(A.id));eq(expired.preparationInspection.capabilityValid,false);eq(expired.draft,current);eq(snapshot(),beforeExpiryRead);
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:current.text,preparation:freshCap}),'draft_preparation_changed');
 // Controlled market authority fixtures exercise read-time exhausted/revoked checks, not payment processing.
 const entitlementId=id(),productId=id(),offerId=id(),stamp=new Date().toISOString();
 const delivery={entitlementId,productId,offerId,contentHash:release.hash,sourceIdsBySkill:{},allowDownload:false,allowModify:false,allowRedistribute:false};
 const entitlement={id:entitlementId,buyerOwner:h.owner,productId,offerId,productName:'合成市场权限核对',creatorName:'合成作者',mode:'trial',status:'active',requestLimit:1,requestsUsed:0,version:1,createdAt:stamp,updatedAt:stamp,packageId:pack.id,releaseId:release.id,methodIds:[method.id]};
 const setObject=(kind,value)=>h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind=? AND id=?").run(JSON.stringify(value),h.owner,kind,value.id);
 setObject('capability_grant',{...grant,marketDelivery:delivery});setObject('capability_package',{...pack,marketDelivery:delivery});
 h.sql.prepare("INSERT INTO island_market_records(kind,id,owner,version,data,created_at) VALUES('entitlement',?,?,?,?,?)").run(entitlementId,h.owner,1,JSON.stringify(entitlement),stamp);
 eq((await request('GET',draftPath(A.id))).preparationInspection.capabilityValid,true);
 current=(await save(A.id,current.version,'合成可用试用的准备状态',freshCap)).draft;
 const setRight=value=>h.sql.prepare("UPDATE island_market_records SET data=? WHERE kind='entitlement' AND id=?").run(JSON.stringify(value),entitlementId);
 setRight({...entitlement,requestsUsed:1});const exhaustedBefore=snapshot(),exhausted=await request('GET',draftPath(A.id));eq(exhausted.preparationInspection.capabilityValid,false);eq(exhausted.draft,current);eq(snapshot(),exhaustedBefore,'Read does not consume, replenish or renew a trial');
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:current.version,text:current.text,preparation:freshCap}),'draft_preparation_changed');
 setRight({...entitlement,status:'revoked'});const revokedBefore=snapshot();eq((await request('GET',draftPath(A.id))).preparationInspection.capabilityValid,false);eq(snapshot(),revokedBefore,'Read does not revive refunded/revoked right');
 setObject('capability_grant',grant);setObject('capability_package',pack);h.sql.prepare("DELETE FROM island_market_records WHERE kind='entitlement' AND id=?").run(entitlementId);
 current=(await save(A.id,current.version,'本人明确移除到期方法',empty)).draft;
 // A concurrent confirmed save during the read prevents a mixed restoration response.
 const originalPrepare=h.db.prepare.bind(h.db);let metaReads=0,firedReadRace=false,racedDraft;
 h.db.prepare=query=>{const statement=originalPrepare(query);if(query!=='SELECT * FROM island_owners WHERE owner=?')return statement;
  const wrap=st=>{const bound=st.bind.bind(st),first=st.first.bind(st);st.bind=(...values)=>wrap(bound(...values));st.first=async()=>{metaReads++;if(metaReads===2&&!firedReadRace){firedReadRace=true;racedDraft=(await save(A.id,current.version,'另一处在恢复核对期间保存',empty)).draft;}return first();};return st;};return wrap(statement);};
 try{const beforeRaceCalls=calls,r=await request('GET',draftPath(A.id),undefined,409);eq(r.error.code,'draft_restore_changed');eq(calls,beforeRaceCalls);ok(firedReadRace);}finally{h.db.prepare=originalPrepare;}
 current=racedDraft;eq(await getDraft(A.id),current,'Concurrent version remains intact after failed read-only restoration');
 const topic=(await request('POST','/selves/'+A.id+'/topics',op({title:'合成独立准备话题'}))).topic;
 let td=(await save(A.id,0,'独立话题准备',withM,topic)).draft;
 eq((await getDraft(A.id,topic)).preparation,withM);eq((await getDraft(A.id)).text,current.text);
 await reject('POST','/runs',op({selfId:A.id,baseVersion:(await actor(A.id)).version,kind:'talk',text:td.text,materialIds:[M.id],skillId:builtin.id,capabilityPolicy:'none',draftRef:await dtypes.makeDraftReference(td)}),'draft_reference_changed');
 const archived=(await request('PATCH','/selves/'+A.id+'/topics/'+topic.id,op({baseVersion:topic.version,status:'archived'}))).topic;
 await reject('POST','/drafts',op({selfId:A.id,topicId:topic.id,topicEpoch:topic.epoch,baseVersion:td.version,text:td.text,preparation:withM}),'topic_epoch');
 const reopened=(await request('PATCH','/selves/'+A.id+'/topics/'+topic.id,op({baseVersion:archived.version,status:'active'}))).topic;
 eq((await getDraft(A.id,reopened)).topicEpoch,1,'Reopening does not rewrite old unsent snapshot');
 td=(await save(A.id,td.version,'重新核对后保存',withM,reopened)).draft;eq(td.topicEpoch,reopened.epoch);
 const rawBeforeTrash=await getDraft(A.id),currentActor=await actor(A.id);
 await request('POST','/selves/'+A.id+'/trash',op({baseVersion:currentActor.version}));
 const trashed=(await world()).trashedSelves.find(x=>x.id===A.id);await request('POST','/selves/'+A.id+'/restore',op({baseVersion:trashed.version}));
 const revived=await request('GET',draftPath(A.id));eq(revived.draft.preparation,rawBeforeTrash.preparation);eq(revived.preparationInspection.scopeValid,false,'Restoring self does not revive former prepared authority');
 await reject('POST','/drafts',op({selfId:A.id,baseVersion:revived.draft.version,text:'旧生命周期不能写回',preparation:empty}),'self_lifecycle_changed');
 await reject('POST','/drafts',replayBody,'self_lifecycle_changed');
 await reject('GET',receiptURL,undefined,'self_lifecycle_changed');
 // A malformed stored reference fails closed instead of throwing or activating partial choices.
 const raw=h.sql.prepare("SELECT data FROM island_objects WHERE owner=? AND generation=1 AND kind='draft' AND id=?").get(h.owner,A.id).data;
 const malformed=JSON.parse(raw);malformed.preparation={...malformed.preparation,materials:'not-an-array'};
 h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='draft' AND id=?").run(JSON.stringify(malformed),h.owner,A.id);
 await reject('GET',draftPath(A.id),undefined,'draft_preparation_invalid');
 h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='draft' AND id=?").run(raw,h.owner,A.id);
 console.log(JSON.stringify({passed:true,checks,httpRequests:requests,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP and isolated SQLite; two independent draft readers/writers, same-text choice CAS, original-operation receipts, scoped preparation validation, exact draft consumption and epoch/lifecycle invalidation. Not physical multi-device or real semantic validation.'}));
}finally{h.cleanup();}
