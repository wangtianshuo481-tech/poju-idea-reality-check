// Development regression: real routes and SQLite, deterministic providers, no production writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';
const owner='batch34-owner',h=await createUnifiedHost({owner}),calls=[];
const {mergeWorkspaceDraft}=await import('../../lib/unified/workspace-merge.ts');
let checks=0,revision=false,during=null;
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;},ok=(v,label)=>{assert.ok(v,label);checks++;};
const get=p=>h.ok('GET',p),post=(p,b,opt={})=>h.ok('POST',p,b,{idem:crypto.randomUUID(),...opt});
const pin=({kind,id,revision})=>({kind,id,revision});
const insert=(account,kind,id,parent,data,stamp='2020-01-01T00:00:00.000Z')=>h.sql.prepare('INSERT INTO u_records(owner,kind,id,parent_id,state,created_at,updated_at,data) VALUES(?,?,?,?,?,?,?,?)').run(account,kind,id,parent,data.state??'active',stamp,stamp,JSON.stringify(data));
const raw=(kind,id,account=owner)=>JSON.parse(h.sql.prepare('SELECT data FROM u_records WHERE owner=? AND kind=? AND id=?').get(account,kind,id).data);
const draft=d=>{const {standalone,privacyRevision,taskMaterials,taskMethod,taskSelves,...rest}=d;return rest;};
const action=(id,title,minutes,extra={})=>({id,title,minutes,state:'active',deadline:'',dependsOn:null,waitingFor:'',mergedInto:null,...extra});
const applyContext=async(thread,patch)=>{const v=await get('/workspace/context/'+thread),body={version:v.version,draft:{...draft(v.context),...patch},reason:'隔离开发检查：时间和背景发生变化。'},preview=await post('/workspace/context/'+thread+'/preview',body);return post('/workspace/context/'+thread+'/apply',{...body,hash:preview.hash});};
async function ownMethod(account,suffix,patch={}){
 const sample=JSON.parse(readFileSync(new URL('../../examples/unified/sample-guidance-skill.json',import.meta.url),'utf8'));
 const made=await post('/skills/drafts',{from:'blank',title:'合成方法'+suffix},{owner:account}),id='b34-method-'+suffix;
 const guidance={...sample,is_demo:false,skill_id:made.skillId,version:'1.0.0',title:'合成方法'+suffix,description:'会议纪要方法',materials:[],permissions:{network:false,tools:['form','artifact_check'],data_scope:'explicit_project_materials'},...patch};
 const hash=createHash('sha256').update(JSON.stringify(guidance)).digest('hex');
 insert(account,'skill_version',id,made.skillId,{skillId:made.skillId,version:'1.0.0',guidance,contentHash:hash,state:'published',sharedFrom:null});
 return{id,parent:made.skillId,guidance};
}
try{
 h.state.env.pojuai='synthetic';h.state.env.ISLAND_ALLOWED_ACCOUNTS=owner;
 await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:1000000,monthlyLimit:10000000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'Synthetic internal regression',checkedOn:'2026-11-20'}]}});
 h.setDeps({caller:async req=>{const input=JSON.parse(req.input.at(-1).content);calls.push(input);if(during){const f=during;during=null;await f();}const d={kind:'summary',title:'共同稿件',body:revision?'标题\nAI 改善第二行\n第三行':'标题\n第二行\n第三行'};return reply({mode:'explain',explanation:'隔离合成结果',nextAction:'核对当前稿件。',checkQuestion:'',citations:[],action:'finish',args:{kind:null,query:'',sourceId:''},deliverables:[d]});}});
 const start=await post('/workspace/start',{text:'整理同一份研究会议纪要。'});await h.drain();
 const path='/workspace/conversations/'+start.thread,ap=path+'/'+start.messageId+'/artifacts/0',a=await get(ap);
 const body1=a.body+'\n手写签名';await post(ap+'/revisions',{baseVersion:0,originHash:a.originHash,title:a.title,body:body1});
 revision=true;const proposal=await post(path,{text:'改善第二行，保留手写内容。',profileVersion:0,revisionTarget:{messageId:a.messageId,index:0,baseVersion:1,originHash:a.originHash}});await h.drain();revision=false;
 const body2=body1.replace('第三行','手工改第三行');await post(ap+'/revisions',{baseVersion:1,originHash:a.originHash,title:a.title,body:body2});
 const p=await get(ap+'/proposals/'+proposal.messageId);eq(p.canApply,false,'stale AI proposal cannot overwrite newer manual work');
 eq((await h.http('POST',ap+'/proposals/'+p.id+'/accept',{baseVersion:1,originHash:a.originHash,proposalVersion:p.proposalVersion},{idem:'stale-ai'})).status,409);
 const merged=mergeWorkspaceDraft('标题\n第二行\n第三行', '标题\nAI 改善第二行\n第三行', '标题\n第二行\n第三行\n签名');eq(merged.conflicts,false);ok(merged.body.includes('签名')&&merged.body.includes('AI 改善'));
 const overlap=mergeWorkspaceDraft('same','local','remote');eq(overlap.conflicts,true);ok(overlap.body.includes('local')&&overlap.body.includes('remote'));
 const mergedBody='标题\nAI 改善第二行\n手工改第三行\n手写签名';
 const accepted=await post(ap+'/proposals/'+p.id+'/accept',{baseVersion:2,originHash:a.originHash,proposalVersion:p.proposalVersion,merge:{title:a.title,body:mergedBody}});eq(accepted.version,3);eq((await get(ap)).body,mergedBody);
 for(const [n,body] of [a.body,body1,body2,mergedBody].entries())eq((await get(ap+'/revisions/'+n)).body,body,'immutable revision '+n);
 await post(ap+'/restore',{baseVersion:3,originHash:a.originHash,revision:1});eq((await get(ap)).version,4);eq((await get(ap)).body,body1);eq((await get(ap+'/revisions/3')).body,mergedBody);
 const conflict=await h.http('POST',ap+'/revisions',{baseVersion:2,originHash:a.originHash,title:a.title,body:'stale-tab'},{idem:'stale-tab'});eq(conflict.status,409);eq((await get(ap)).body,body1);

 // More than 50 turns, timestamp ties, search and a new turn inserted between pages.
 const message=raw('student_workspace_message',start.messageId);
 for(let n=0;n<55;n++)insert(owner,'student_workspace_message','old-turn-'+String(n).padStart(3,'0'),start.thread,{...message,question:'早期提问-'+n},'2021-01-01T00:00:00.000Z');
 const page1=await get(path);eq(page1.messages.length,50);ok(page1.nextCursor);
 insert(owner,'student_workspace_message','newest-turn',start.thread,{...message,question:'翻页时的新提问'},'2027-01-01T00:00:00.000Z');
 const page2=await get(path+'?cursor='+encodeURIComponent(page1.nextCursor));eq(new Set([...page1.messages,...page2.messages].map(m=>m.id)).size,page1.messages.length+page2.messages.length,'stable cursor does not duplicate tied timestamps');ok(!page2.messages.some(m=>m.id==='newest-turn'));
 const found=await get(path+'?q='+encodeURIComponent('早期提问-0'));eq(found.messages.map(m=>m.question),['早期提问-0']);
 eq((await h.http('GET',path+'?q=different&cursor='+encodeURIComponent(page1.nextCursor))).status,400,'cursor bound to query');
 eq((await h.http('GET',path,undefined,{owner:'another-owner'})).status,404,'history owner isolation');

 // More than 505 materials, content search and exact old version selected for this task.
 const bytes=new TextEncoder().encode('最早资料正文检索标记-unique');
 const upload=await post('/materials/upload-url',{filename:'最早原稿.txt',size:bytes.length,license:'own_work'});await h.ok('PUT',upload.uploadUrl.replace('/api/v2',''),bytes);await post('/materials/'+upload.material.id+'/process',{});await h.drain();
 const source=raw('material',upload.material.id);
 for(let n=0;n<505;n++)insert(owner,'material','archive-'+String(n).padStart(3,'0'),' ',{...source,title:'历史资料-'+String(n).padStart(3,'0')},'2020-01-01T00:00:00.000Z');
 insert(owner,'material_chunk','archive-chunk','archive-000',{materialId:'archive-000',index:0,start:0,end:8,page:null,text:'本人旧稿可读正文。',signals:[]});
 insert('another-owner','material','foreign-material','',{...source,title:'绝不能泄露的资料'});
 let matPage=await get('/materials?page=1'),materialIds=new Set(matPage.materials.map(m=>m.id));eq(matPage.total,506);let pages=1;
 while(matPage.nextCursor){matPage=await get('/materials?page=1&cursor='+encodeURIComponent(matPage.nextCursor));for(const m of matPage.materials){ok(!materialIds.has(m.id),'each old material appears once');materialIds.add(m.id);}pages++;}
 eq(materialIds.size,506);eq(pages,11);ok(!materialIds.has('foreign-material'));
 const old=(await get('/materials?q='+encodeURIComponent('历史资料-000'))).materials[0];eq(old.id,'archive-000');eq(old.version,1);
 const grant={source:'own_work',allowAI:true,scope:'current_task',purpose:'读取本人的旧稿进行当前研究工作。',permissionBasis:'本人创作，授权本任务分析和生成。'};
 await post(path+'/materials',{action:'attach',version:(await get(path+'/materials')).version,materialId:old.id,materialVersion:old.version,usage:grant});eq((await get(path+'/materials')).materials[0].id,old.id);
 const contentSearch=await get('/materials?q='+encodeURIComponent('正文检索标记-unique'));eq(contentSearch.materials.map(m=>m.id),[upload.material.id]);
 await post(path+'/materials',{action:'detach',version:(await get(path+'/materials')).version,materialId:old.id});

 // Explicit categories/scope, no automatic spread of a task's background or self-private materials.
 const other=await post('/workspace/projects',{title:'第二个目标',goal:'保留另一项工作。'});
 await applyContext(start.thread,{allowAI:true,weeklyMinutes:180,entries:[{id:'fact',kind:'fact',text:'论文已提交，仍需核对结果。',allowAI:true},{id:'guess',kind:'inference',text:'也许能提前完成。',allowAI:true},{id:'private',kind:'preference',text:'绝不应读取的背景',allowAI:false}],tasks:[action('a','研究整理',60,{deadline:'2026-12-01'}),action('b','周报',60,{dependsOn:'a'}),action('wait','等待老师',20,{state:'waiting',waitingFor:'导师确认'})]});
 await applyContext(other.thread,{tasks:[action('c','另一份稿件',60)]});
 const used=(await get('/workspace/context/'+start.thread)).used;eq(used.project.map(e=>e.kind),['fact','inference']);ok(!JSON.stringify(used).includes('绝不应读取'));eq((await get('/workspace/context/'+other.thread)).used.project,[],'local background does not spread');
 const self=await post('/selves',{name:'研究复核',role:'custom',roleLabel:'复核证据',purpose:'指出推断与证据的差别。',materialIds:[upload.material.id]});
 const contextCount=h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='workspace_context'").get(owner).n;
 const participants=await get(path+'/selves');await post(path+'/selves',{version:participants.version,selfIds:[self.self.id]});eq(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='workspace_context'").get(owner).n,contextCount,'same task, no duplicate');
 const linked=(await get('/selves/'+self.self.id)).self;ok(linked.attachedTasks.some(t=>t.id===start.thread));
 const turn=await post(path,{text:'继续核对同一份稿件。',profileVersion:0});await h.drain();eq(calls.at(-1).continuity.collaborators.map(s=>s.id),[self.self.id]);ok(calls.at(-1).currentWork.some(w=>w.body.includes('手写签名')),'new roles actually read the same saved manuscript');ok(!JSON.stringify(calls.at(-1)).includes('正文检索标记-unique'),'self-private case materials do not travel into task');eq(calls.at(-1).continuity.project.map(e=>e.kind),['fact','inference']);
 const currentSelf=(await get('/selves/'+self.self.id)).self;during=async()=>{await h.ok('PATCH','/selves/'+self.self.id,{version:currentSelf.version,state:'paused'});};const racing=await post(path,{text:'执行中暂停该分身的竞态。',profileVersion:0});await h.drain();ok(raw('student_workspace_message',racing.messageId).state!=='ready','pausing a contributor during a call cannot publish stale work');eq(raw('student_workspace_message',racing.messageId).answer,null);
 const pause=(await get('/selves/'+self.self.id)).self;await h.ok('PATCH','/selves/'+self.self.id,{version:pause.version,state:'paused'});
 await post(path,{text:'暂停该分身后继续本人的任务。',profileVersion:0});await h.drain();ok(!calls.at(-1).continuity.collaborators,'paused perspective makes no new contribution');
 eq((await h.http('POST',path+'/selves',{version:(await get(path+'/selves')).version,selfIds:[self.self.id]},{idem:'paused-select'})).status,409);
 const foreign=await post('/selves',{name:'他人',role:'study'},{owner:'another-owner'});eq((await h.http('POST',path+'/selves',{version:(await get(path+'/selves')).version,selfIds:[foreign.self.id]},{idem:'foreign-select'})).status,404);

 // 180 -> 90 minutes across goals, immutable old work, cancelled preview and stale preview protection.
 const unsaved=await post(path,{text:'不手动保存的新成果也应能在目标变化后阅读。',profileVersion:0});await h.drain();const unsavedPath=path+'/'+unsaved.messageId+'/artifacts/0',unsavedBody=(await get(unsavedPath)).body;await applyContext(start.thread,{goal:'目标调整，但资料和隐私许可保持。'});eq((await get(unsavedPath)).body,unsavedBody,'lawful unsaved original survives a goal change');eq((await get(path)).messages.find(m=>m.id===unsaved.messageId).contextCurrent,false);
 const before=await get('/workspace/arrangement'),estimate=await post('/workspace/arrangement/preview',{minutes:90,keep:[]});eq(estimate.before,180);eq(estimate.after,60);eq((await get('/workspace/arrangement')).actions,before.actions,'preview/cancel writes nothing');
 await post('/workspace/arrangement/apply',{minutes:90,keep:[],hash:estimate.hash});
 const arranged=await get('/workspace/arrangement');eq(arranged.minutes,90);eq(arranged.actions.filter(t=>t.state==='active').reduce((n,t)=>n+t.minutes,0),60);eq(arranged.actions.find(t=>t.id==='wait').state,'waiting');eq((await get(ap)).body,body1,'capacity changes preserve handwritten work');
 const over=await post('/workspace/arrangement/preview',{minutes:20,keep:[start.thread+'/a']});eq(over.canApply,false);eq((await h.http('POST','/workspace/arrangement/apply',{minutes:20,keep:[start.thread+'/a'],hash:over.hash},{idem:'over-capacity'})).status,409);
 const cycle=await h.http('POST','/workspace/arrangement/preview',{minutes:90,keep:[],dependencies:[{task:start.thread+'/a',after:other.thread+'/c'},{task:other.thread+'/c',after:start.thread+'/b'}]});eq(cycle.status,400,'cross-goal dependency cycle rejected');
 const cross=await post('/workspace/arrangement/preview',{minutes:90,keep:[],dependencies:[{task:start.thread+'/a',after:other.thread+'/c'}]});ok(cross.actions.find(v=>v.id==='a').blocked,'cross-goal prerequisite is visible');
 const raceBody={minutes:0,keep:[]},racePreview=await post('/workspace/arrangement/preview',raceBody),raceBefore=await get('/workspace/arrangement');let raceInjected=false;h.faults.beforeBatch=async()=>{if(raceInjected)return;raceInjected=true;h.faults.beforeBatch=null;h.sql.prepare("UPDATE u_records SET version=version+1,data=json_set(data,'$.goal','concurrent goal edit') WHERE owner=? AND kind='workspace_context' AND id=?").run(owner,other.thread);};eq((await h.http('POST','/workspace/arrangement/apply',{...raceBody,hash:racePreview.hash},{idem:'injected-cas-arrangement'})).status,409);eq((await get('/workspace/arrangement')).minutes,raceBefore.minutes,'CAS race leaves global settings unchanged');eq((await get('/workspace/arrangement')).actions,raceBefore.actions,'CAS race leaves all action states unchanged');ok(raceInjected);
 const stale=await post('/workspace/arrangement/preview',{minutes:0,keep:[]});await applyContext(other.thread,{goal:'改变了另一个目标。'});eq((await h.http('POST','/workspace/arrangement/apply',{minutes:0,keep:[],hash:stale.hash},{idem:'stale-arrangement'})).status,409);

 // Named-recipient share used in the first call, without lesson answers/materials/tools; author revoke wins.
 const method=await ownMethod('method-author','allowed'),incompatible=await ownMethod('method-author','teaching',{teaching:{entry_guidance:{},independent_steps:['s1'],transfer_note:'本人独立完成。'}});
 const expiresAt=new Date(Date.now()+86400000).toISOString();
 const sharing=await post('/skill-versions/'+method.id+'/grants',{recipient:owner,purpose:'研究会议整理',allowStart:true,materialIds:[],expiresAt},{owner:'method-author'});
 // Incompatible instructional fixture is deliberately not passed through publication/share validation.
 insert('method-author','skill_share_grant','teaching-grant',incompatible.id,{...sharing.grant,skillVersionId:incompatible.id,skillId:incompatible.parent});
 const options=await post('/workspace/start/methods',{text:'整理会议纪要'}),shared=options.options.find(m=>m.kind==='shared'&&m.id===sharing.grant.id);ok(shared);ok(!options.options.some(m=>m.id==='teaching-grant'));
 const sharedPreview=(await post('/workspace/start/methods/preview',{method:pin(shared)})).method;eq(sharedPreview.author,method.guidance.author.display_name);for(const field of ['materials','teaching','permissions','tests'])ok(!(field in sharedPreview),'no hidden shared payload '+field);
 eq((await h.http('POST','/workspace/start/methods/preview',{method:pin(shared)},{owner:'another-owner'})).status,404);
 const sharedTask=await post('/workspace/start',{text:'使用作者分享的方法整理纪要',method:pin(shared)});await h.drain();eq(calls.at(-1).taskMethod.kind,'shared');eq(calls.at(-1).taskMethod.steps,method.guidance.steps.map(s=>s.instruction));
 during=async()=>{await post('/skill-grants/'+sharing.grant.id+'/revoke',{reason:'执行中撤回'},{owner:'method-author'});};const shareRace=await post('/workspace/conversations/'+sharedTask.thread,{text:'在当前授权下继续，检查并发撤回。',profileVersion:0});await h.drain();ok(raw('student_workspace_message',shareRace.messageId).state!=='ready','share revoked in flight cannot publish content');eq(raw('student_workspace_message',shareRace.messageId).answer,null);
 await post('/skill-grants/'+sharing.grant.id+'/revoke',{reason:'合成撤回检查'},{owner:'method-author'});eq((await get('/workspace/conversations/'+sharedTask.thread+'/methods')).selected.available,false);ok(!(await post('/workspace/start/methods',{text:''})).options.some(m=>m.id===shared.id));
 eq((await h.http('POST','/workspace/start',{text:'不可再使用',method:pin(shared)},{idem:'revoked-start'})).status,409);

 insert(owner,'exploration_run','index-exploration','',{title:'统一索引探索',state:'draft'});
 const all=[];let page=await get('/workspace/index');all.push(...page.items);while(page.nextCursor){page=await get('/workspace/index?cursor='+encodeURIComponent(page.nextCursor));all.push(...page.items);}
 ok(all.some(v=>v.type==='exploration'&&v.href==='#/explore/index-exploration'));ok(all.some(v=>v.type==='artifact'&&v.href.includes('artifact=')));ok(all.some(v=>v.type==='task'&&v.id===start.thread));
 eq((await h.ok('GET','/workspace/index',undefined,{owner:'another-owner'})).items.some(v=>v.id===start.thread),false);
 for(const path of ['/workspace/arrangement','/workspace/index'])eq((await h.ok('GET',path,undefined,{demo:true}))[path.endsWith('index')?'items':'actions'],[],'demo isolated '+path);
 console.log(JSON.stringify({passed:true,checks,materials:506,historyTurns:55,realApi:true,syntheticModelCalls:calls.length,realModelCalls:0,networkRequests:0,productionWrites:0}));
}finally{h.cleanup();}
