// Batch 2026-11-06 "处境与路径": one complete journey on a temporary task, with a condition change and a
// counter-evidence reply. Actual HTTP + isolated SQLite + synthetic provider (canned JSON per schema name).
// Synthetic, labelled data only; no real model call. Checks what the server does with the model's output:
// quote binding, fact demotion, method influence, sectioned deliverable, owner lines, stale guards, backup.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const calls=[];let script={};
const reply=json=>({status:'completed',usage:{input_tokens:100,output_tokens:50,total_tokens:150},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(json)}]}]});
const h=await createIslandHost({owner:'b19-navigator',caller:async body=>{const name=body.text?.format?.name??'chat';const ctx=JSON.parse(body.input[1].content);calls.push({name,ctx,system:body.input[0].content});const f=script[name];if(!f)throw Error('unexpected call '+name);return reply(f(ctx));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const code=async(path,body,status,c)=>{const v=await req('POST',path,body,status);eq(v.error.code,c,path+' -> '+c);return v;};
const L='【合成演示】';
try{
 // ---- Setup: a self (needed only to install a free platform method), a task with two materials.
 const S=(await req('POST','/selves',op({name:L+'求学分身',idea:'合成测试，不是真人资料'}))).self;
 const catalog=await req('GET','/capabilities/skill-library'),entry=catalog.entries.find(e=>/thinking/.test(e.id));ok(entry,'platform thinking-comparison pack is in the free catalog');
 await req('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 const question=L+'我在考虑今年申请人机交互硕士，还是先工作一年。还没决定。';
 let task=(await req('POST','/temporary-tasks',op({text:question}))).task;
 const m1=L+'项目说明：人机交互硕士，申请截止12月15日；要求提交作品集和两封推荐信；学费每年约80万日元。此为测试文字。';
 const m2=L+'我的情况：信息专业大四；做过一个可用性测试小项目；还没有作品集；目前存款约50万日元。';
 const id1=crypto.randomUUID(),id2=crypto.randomUUID();
 task=(await req('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:id1,title:L+'项目说明',text:m1,hash:hash(m1)},{id:id2,title:L+'我的情况',text:m2,hash:hash(m2)}]}))).task;
 for(const mid of [id1,id2])if(!task.materials.find(x=>x.id===mid).selected)task=(await req('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:mid,selected:true}))).task;
 const options=(await req('GET',`/temporary-tasks/${task.id}/methods?generation=1`)).options,opt=options.find(o=>o.selection.methodId==='thinking-options');ok(opt,'选项与条件对照 is selectable on the task');
 task=(await req('POST',`/temporary-tasks/${task.id}/methods`,op({baseVersion:task.version,selection:opt.selection}))).task;
 const base=`/temporary-tasks/${task.id}/navigator`;

 // ---- 1. Situation and paths.
 script.situation_paths_v1=ctx=>({items:[
  {ref:'i1',kind:'fact',text:'申请截止12月15日',quote:{sourceId:id1,text:'申请截止12月15日'}},
  {ref:'i2',kind:'fact',text:'需要作品集和两封推荐信',quote:{sourceId:id1,text:'要求提交作品集和两封推荐信'}},
  {ref:'i3',kind:'constraint',text:'存款约50万日元，低于一年学费约80万日元',quote:{sourceId:id2,text:'目前存款约50万日元'}},
  {ref:'i4',kind:'fact',text:'还没有作品集',quote:{sourceId:'wrong-id',text:'还没有作品集'}},
  {ref:'i5',kind:'fact',text:'导师已同意写推荐信',quote:{sourceId:null,text:'导师已同意写推荐信'}},
  {ref:'i6',kind:'hypothesis',text:'卡点可能在作品集准备时间，而不在于想不想读',quote:null},
  {ref:'i7',kind:'to_verify',text:'是否能拿到奖学金',quote:null},
  {ref:'i8',kind:'constraint',text:'是否申请还没决定',quote:{sourceId:null,text:'还没决定'}}],
  questions:[{ref:'q1',text:'两位推荐人是否已经找到？',why:'决定截止前能否交齐材料，影响“今年申请”是否可行'}],
  paths:[{ref:'p1',kind:'path',title:'今年申请：两个月集中做作品集',summary:'10—11月做作品集，同时联系推荐人。',basis:['i1','i2','i4'],cost:'两个月几乎全部业余时间',prerequisites:'推荐人确认',uncertainty:'作品集能否在截止前完成',methodUse:'按“条件对照”先列出截止与材料两项硬条件'},
   {ref:'p2',kind:'path',title:'先工作一年再申请',summary:'工作积累资金和项目经历，明年再申请。',basis:['i3','i6'],cost:'晚一年入学',prerequisites:'找到相关工作',uncertainty:'工作后是否还有时间准备',methodUse:'资金维度在这条路径上占优'},
   {ref:'p3',kind:'path',title:'两手准备：申请同时找工作',summary:'做一份最小作品集申请，同时投简历。',basis:['i1','i3','zz'],cost:'精力分散',prerequisites:'作品集最小版本',uncertainty:'两边都可能做不深',methodUse:'把两条路径共同的条件放在一起看'},
   {ref:'p4',kind:'defer',title:'暂缓两周再决定',summary:'先确认推荐人和奖学金，再选。',basis:['i5','i7'],cost:'压缩作品集时间',prerequisites:'两周内能拿到答复',uncertainty:'答复可能更晚',methodUse:''}],
  method:{why:'问题是在几条路之间取舍，“选项与条件对照”先定维度再比较。',contributions:[{part:'步骤1：选3—5个有证据的维度',effect:'把比较维度定为截止时间、材料、资金和准备时间，而不是只谈想不想读'},{part:'步骤3：给一个可逆的检验',effect:'提出先确认推荐人这一低成本检验'}]}});
 let r=await req('POST',`${base}/analyze`,op({baseVersion:task.version}));task=r.task;let nav=task.navigator;
 eq(calls.at(-1).name,'situation_paths_v1');ok(calls.at(-1).ctx.activeSkill?.id==='thinking-options','the chosen method reaches the analysis');
 ok(calls.at(-1).system.includes('activeSkill是本人选用的方法'),'method instruction is present');
 const item=ref=>nav.items.find(x=>x.ref===ref);
 eq([item('i1').origin,item('i1').quote.sourceId,item('i1').quote.text],['material',id1,'申请截止12月15日'],'fact bound to the material, verbatim');
 eq([item('i4').origin,item('i4').quote.sourceId],['material',id2],'a wrong source id is rebound to where the words really are');
 eq([item('i5').kind,item('i5').origin,!!item('i5').quote],['to_verify','inference',false],'a "fact" that appears nowhere becomes 待核, not a fact');
 ok(item('i5').note.includes('待核'));
 eq([item('i8').origin,item('i8').quote.sourceId],['owner',null],'the undecided state is bound to the owner\'s own question');
 eq(nav.paths.map(p=>[p.ref,p.kind]),[['p1','path'],['p2','path'],['p3','path'],['p4','defer']]);
 eq(nav.paths.find(p=>p.ref==='p3').basis,['i1','i3'],'unknown basis refs are dropped');
 ok(nav.method.contributions.length===2&&nav.method.label&&nav.paths[0].methodUse,'method: why it fits and where it helped are stored');
 eq(nav.questions.map(q=>q.ref),['q1']);
 eq(nav.runs.at(-1).status,'completed');

 // ---- 2. Choose and deliver.
 await code(`${base}/choose`,op({baseVersion:task.version,decision:'path',pathRef:'p9'}),409,'navigator_path');
 task=(await req('POST',`${base}/choose`,op({baseVersion:task.version,decision:'path',pathRef:'p1'}))).task;eq(task.navigator.choice.pathRef,'p1');
 script.navigator_deliverable_v1=ctx=>{eq(ctx.navigator.choice.pathRef,'p1');ok(ctx.navigator.items.some(i=>i.ref==='i5'&&i.kind==='to_verify'),'deliverable sees 待核 as 待核');return{sections:[
  {title:'目标与边界',body:'今年申请，截止12月15日；是否最终提交仍未决定。',basis:['i1','i8']},
  {title:'作品集计划',body:'10月：选题与原型。\n11月：完成两个案例。',basis:['i2','i4']},
  {title:'资金与备选',body:'存款约50万日元，低于学费；同时查奖学金。',basis:['i3','i7']}]};};
 r=await req('POST',`${base}/deliver`,op({baseVersion:task.version,kind:'plan'}));task=r.task;nav=task.navigator;
 const artifactId=nav.deliverable.artifactId;eq(nav.deliverable.sections.map(s=>s.title),['目标与边界','作品集计划','资金与备选']);
 let art=(await req('GET',`/temporary-tasks/${task.id}/artifacts`)).items.map(x=>x.artifact).find(a=>a.id===artifactId);ok(art,'the deliverable is in the existing artifact area');
 const v1=art.revisions.at(-1).content;ok(v1.startsWith('## 1. 目标与边界\n\n')&&v1.includes('## 3. 资金与备选'),'sectioned, editable text');
 eq(task.messages.at(-1).text,v1,'the chat shows the same text the artifact started from');

 // ---- 3. The owner edits two sections.
 const ownS2='我每周最多能投入10小时。',ownS3='如果拿到奖学金就今年申请。';
 const edited=v1.replace('11月：完成两个案例。','11月：完成两个案例。\n'+ownS2).replace('同时查奖学金。','同时查奖学金。\n'+ownS3);
 art=(await req('POST',`/temporary-tasks/${task.id}/artifacts/${artifactId}/edit`,op({baseRevisionId:art.currentRevisionId,content:edited}))).artifact;
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;

 // ---- 4. Condition change: new limit. One section would drop an owner line → blocked; another keeps it → revised.
 script.navigator_feedback_v1=ctx=>{const secs=ctx.artifact.sections;eq(secs.map(s=>s.ownerLines),[[],[ownS2],[ownS3]],'owner lines are shown per section');return{explanation:'每周只剩6小时，两个月做完作品集不再现实；“今年申请”的代价上升。',kept:['截止日期与材料要求不变'],
  items:[{ref:'i6',action:'revise',kind:'hypothesis',text:'卡点主要在每周可用时间不足',quote:null,reason:'新限制直接影响准备时间'},{ref:'new1',action:'add',kind:'constraint',text:'实习延长到12月，每周只剩6小时',quote:{sourceId:ctx.navigator.feedback.id,text:'每周只剩6小时'},reason:'本人新说的限制'}],
  paths:[{ref:'p1',action:'revise',reason:'时间不够，需要缩小作品集范围',summary:'只做一个完整案例申请。',cost:'作品集偏薄',prerequisites:'推荐人确认',uncertainty:'单案例是否足够'},{ref:'p2',action:'keep',reason:'不受影响',summary:'',cost:'',prerequisites:'',uncertainty:''},{ref:'p3',action:'withdraw',reason:'时间不够两头准备',summary:'',cost:'',prerequisites:'',uncertainty:''}],
  sections:[{ref:'s1',action:'keep',reason:'',body:''},{ref:'s2',action:'revise',reason:'按每周6小时重排',body:'10—11月：只做一个完整案例。'},{ref:'s3',action:'revise',reason:'补充时间限制',body:'存款约50万日元，低于学费；同时查奖学金。\n'+ownS3+'\n每周只剩6小时。'}]};};
 const feedbackText='实习延长到12月，每周只剩6小时。';
 await code(`${base}/feedback`,op({baseVersion:task.version-1,kind:'constraint',text:feedbackText}),409,'temporary_task_changed');
 r=await req('POST',`${base}/feedback`,op({baseVersion:task.version,kind:'constraint',text:feedbackText}));task=r.task;nav=task.navigator;
 let fb=nav.feedback.at(-1);eq(fb.status,'proposed');
 const pr=fb.proposal;eq(pr.sections.map(s=>[s.ref,s.action]),[['s2','blocked'],['s3','revise']],'a rewrite dropping the owner\'s line is blocked; keep-sections are not listed');
 eq(pr.items.find(x=>x.action==='add').quote?.text,'每周只剩6小时','the new limit is quoted from the feedback itself');
 eq(pr.items.find(x=>x.ref==='i6').before,'卡点可能在作品集准备时间，而不在于想不想读','before/after shown');
 const beforeApply=(await req('GET',`/temporary-tasks/${task.id}/artifacts`)).items.map(x=>x.artifact).find(a=>a.id===artifactId).currentRevisionId;eq(beforeApply,art.currentRevisionId,'nothing changes before the owner applies');
 r=await req('POST',`${base}/feedback/${fb.id}/apply`,op({baseVersion:task.version,exclude:{items:[],paths:['p3'],sections:[]},merge:['s2']}));task=r.task;nav=task.navigator;
 eq(nav.feedback.find(x=>x.id===fb.id).merged,['s2'],'the owner chose to update the blocked section; recorded');
 eq(nav.feedback.find(x=>x.id===fb.id).excluded,{items:[],paths:['p3'],sections:[]},'the owner left one change out; recorded');
 art=(await req('GET',`/temporary-tasks/${task.id}/artifacts`)).items.map(x=>x.artifact).find(a=>a.id===artifactId);const v3=art.revisions.at(-1);
 eq([v3.editor,v3.feedbackId],['feedback',fb.id],'a new artifact version recorded as "revised from feedback"');
 ok(v3.content.includes('## 2. 作品集计划\n\n10—11月：只做一个完整案例。\n'+ownS2+'\n\n## 3.'),'merged: the AI rewrite, then the owner line verbatim');
 ok(!v3.content.includes('11月：完成两个案例。'),'the stale AI text of the blocked section is replaced once the owner chose to');
 ok(v3.content.includes(ownS3+'\n每周只剩6小时。'),'revised section keeps the owner line');
 ok(v3.content.includes('## 1. 目标与边界\n\n今年申请，截止12月15日；是否最终提交仍未决定。'),'unaffected section kept verbatim');
 eq(nav.items.find(i=>i.ref==='i6').history.length,1,'old wording kept in history');
 eq(nav.paths.find(p=>p.ref==='p3').status,'current','an unticked change is not applied');eq(nav.paths.find(p=>p.ref==='p1').status,'revised');
 ok(nav.items.some(i=>i.text==='实习延长到12月，每周只剩6小时'&&i.origin==='owner'),'new limit added with the owner as source');

 // ---- 5. Counter-evidence: the recommender says no. Stale guard first, then decline, then re-send and apply.
 script.navigator_feedback_v1=ctx=>(eq(ctx.navigator.appliedFeedback.map(f=>f.text),[feedbackText],'earlier applied feedback is given to the model, in order'),eq(ctx.navigator.items.find(i=>i.ref==='i6').updatedBy,feedbackText,'items changed by it are marked'),{explanation:'推荐人今年不能写推荐信，“导师已同意写推荐信”不成立，今年申请的前提被推翻。',kept:['资金限制与时间限制仍成立'],
  items:[{ref:'i5',action:'withdraw',kind:'to_verify',text:'',quote:null,reason:'被推荐人回复推翻'},{ref:'new1',action:'add',kind:'fact',text:'推荐老师今年无法写推荐信',quote:{sourceId:ctx.navigator.feedback.id,text:'今年无法写推荐信'},reason:'反证'}],
  paths:[{ref:'p1',action:'withdraw',reason:'缺少推荐信，今年无法提交',summary:'',cost:'',prerequisites:'',uncertainty:''},{ref:'p2',action:'revise',reason:'成为主要可行方向',title:'先工作一年，并找新的推荐人',summary:'先工作一年，同时找新的推荐人。',cost:'晚一年入学',prerequisites:'找到新推荐人',uncertainty:'新推荐人是否熟悉我的项目'}],
  ownerConflicts:[{line:ownS3,reason:'今年已无法申请，这句计划与反证不一致'},{line:'我从没写过的句子',reason:'不应出现'}],
  sections:[{ref:'s1',action:'revise',reason:'目标改为明年申请',body:'今年不提交；改为明年申请，期间寻找新的推荐人。'}]});
 const counter='推荐老师回复：今年无法写推荐信。';
 r=await req('POST',`${base}/feedback`,op({baseVersion:task.version,kind:'counter',text:counter}));task=r.task;fb=task.navigator.feedback.at(-1);eq(fb.status,'proposed');
 await code(`${base}/feedback`,op({baseVersion:task.version,kind:'reply',text:'另一条'}),409,'navigator_pending');
 // the owner edits the artifact before deciding → the old proposal must not overwrite it
 art=(await req('POST',`/temporary-tasks/${task.id}/artifacts/${artifactId}/edit`,op({baseRevisionId:art.currentRevisionId,content:art.revisions.at(-1).content.replace('是否最终提交仍未决定。','是否最终提交仍未决定。我自己加的备注。')}))).artifact;
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;
 await code(`${base}/feedback/${fb.id}/apply`,op({baseVersion:task.version}),409,'navigator_artifact_changed');
 // undo that same-section note; keep a note outside the revised section instead (three-way merge leaves it alone)
 art=(await req('POST',`/temporary-tasks/${task.id}/artifacts/${artifactId}/restore`,op({baseRevisionId:art.currentRevisionId,revisionId:art.revisions.at(-2).id}))).artifact;
 art=(await req('POST',`/temporary-tasks/${task.id}/artifacts/${artifactId}/edit`,op({baseRevisionId:art.currentRevisionId,content:art.revisions.at(-1).content+'\n我自己加的备注。'}))).artifact;
 task=(await req('GET',`/temporary-tasks/${task.id}`)).task;
 task=(await req('POST',`${base}/feedback/${fb.id}/decline`,op({baseVersion:task.version}))).task;eq(task.navigator.feedback.at(-1).status,'declined');
 r=await req('POST',`${base}/feedback`,op({baseVersion:task.version,kind:'counter',text:counter}));task=r.task;fb=task.navigator.feedback.at(-1);
 eq(fb.proposal.ownerConflicts,[{line:ownS3,reason:'今年已无法申请，这句计划与反证不一致'}],'owner lines that conflict are listed (only real owner lines), never rewritten');
 r=await req('POST',`${base}/feedback/${fb.id}/apply`,op({baseVersion:task.version}));task=r.task;nav=task.navigator;
 art=(await req('GET',`/temporary-tasks/${task.id}/artifacts`)).items.map(x=>x.artifact).find(a=>a.id===artifactId);const v5=art.revisions.at(-1).content;
 ok(v5.includes('## 1. 目标与边界\n\n今年不提交；改为明年申请'),'counter-evidence revises the affected section');
 ok(v5.includes('我自己加的备注。')&&v5.includes(ownS2)&&v5.includes(ownS3),'all owner text kept');
 eq(nav.items.find(i=>i.ref==='i5').status,'withdrawn');eq(nav.paths.find(p=>p.ref==='p1').status,'withdrawn');eq(nav.paths.find(p=>p.ref==='p2').title,'先工作一年，并找新的推荐人','a revised path can be renamed');
 const counterItem=nav.items.find(i=>i.text==='推荐老师今年无法写推荐信');eq([counterItem.kind,counterItem.origin,counterItem.quote.text],['fact','owner','今年无法写推荐信'],'the counter-evidence is a fact quoted from the owner\'s feedback');

 // ---- 6. Answering the question (no artifact change), and a direct delivery without paths on another task.
 script.navigator_feedback_v1=()=>({explanation:'推荐人尚未找到，这一点已由上一条反馈确认。',kept:[],items:[],paths:[],sections:[]});
 r=await req('POST',`${base}/feedback`,op({baseVersion:task.version,kind:'answer',text:'还没找到新的推荐人。',questionRef:'q1'}));task=r.task;fb=task.navigator.feedback.at(-1);
 task=(await req('POST',`${base}/feedback/${fb.id}/apply`,op({baseVersion:task.version}))).task;eq(task.navigator.questions[0].answeredBy,fb.id,'question marked answered');
 eq((await req('GET',`/temporary-tasks/${task.id}/artifacts`)).items.map(x=>x.artifact).find(a=>a.id===artifactId).revisions.length,art.revisions.length,'an answer without section changes makes no new version');
 let direct=(await req('POST','/temporary-tasks',op({text:L+'直接帮我写一封询问推荐信的邮件。'}))).task;
 script.navigator_deliverable_v1=ctx=>{eq(ctx.navigator.paths,[]);return{sections:[{title:'称呼与来意',body:'老师您好，……'},{title:'请求与时间',body:'希望在11月底前……'}].map(x=>({...x,basis:[]}))};};
 direct=(await req('POST',`/temporary-tasks/${direct.id}/navigator/deliver`,op({baseVersion:direct.version,kind:'document'}))).task;eq(direct.navigator.choice.decision,'direct','explicit delivery works without analysis');

 // ---- 7. Failure kept: model returns only one path.
 script.situation_paths_v1=()=>({items:[],questions:[],paths:[{ref:'p1',kind:'path',title:'唯一',summary:'x',basis:[],cost:'x',prerequisites:'x',uncertainty:'x',methodUse:''},{ref:'p2',kind:'drop',title:'放弃',summary:'x',basis:[],cost:'x',prerequisites:'x',uncertainty:'x',methodUse:''}],method:null});
 const third=(await req('POST','/temporary-tasks',op({text:L+'另一个问题'}))).task;
 const failed=(await req('POST',`/temporary-tasks/${third.id}/navigator/analyze`,op({baseVersion:third.version}))).task;
 eq([failed.navigator.runs.at(-1).status,failed.navigator.runs.at(-1).error.code],['failed','navigator_paths'],'fewer than two real paths is a recorded failure, not a fake success');eq(failed.navigator.request,L+'另一个问题','the request is kept');

 // ---- 8. Backup round trip; tampered feedback revision refused.
 const backup=await req('GET','/export');ok((await verifyIslandBackup(backup)).passed,'backup with navigator and feedback revisions restores');
 const bad=structuredClone(backup);const ba=bad.data.temporaryArtifacts.find(a=>a.id===artifactId);ba.revisions.find(x=>x.editor==='feedback').feedbackId=crypto.randomUUID();
 const rr=await h.http('POST','/import',op({backup:bad}));eq(rr.status,400);const rv=await rr.json();ok(['backup_temporary_artifact_feedback','invalid_input','backup_temporary_task'].includes(rv.error.code),'tampered feedback revision refused: '+rv.error.code);
 eq(calls.map(x=>x.name),['situation_paths_v1','navigator_deliverable_v1','navigator_feedback_v1','navigator_feedback_v1','navigator_feedback_v1','navigator_feedback_v1','navigator_deliverable_v1','situation_paths_v1'],'one provider call per AI step, none for choose/apply/decline');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls.length,realProviderCalls:0,scope:'Navigator journey: situation with verified quotes (fact demotion, rebinding), method influence, distinct paths incl. defer, choice, sectioned deliverable in the artifact area, owner edits, new limit (blocked vs revised sections, owner lines kept), counter-evidence (stale proposal refused, decline, re-send, apply), answered question, direct delivery, recorded failure, backup round trip. Synthetic provider only.'}));
}finally{h.cleanup();}
