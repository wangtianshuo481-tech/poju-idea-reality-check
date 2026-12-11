// 2026-11-08 (5174 demo copy): old drafts after switching selves. Rules: viewing calls no model; before the owner confirms a
// draft written with another self, no request carries it (new workspace revise / diagnose / derive, classic "继续处理这份任务成果",
// classic local suggestion, long report); after confirming, only the draft text goes out; a re-attached original material is a
// task copy sent only while selected. Fictional identifiers mark where each piece of text could travel:
//   MK-PROJ-8820  résumé project line, copied into the draft written with A
//   MK-RAW-4471   a line only in A's original résumé file
//   MK-AREPLY-3307 only in A's chat reply
//   MK-B-6610     B's own material
//   MK-BREV-5150  text added by a revision written with B
// Synthetic provider, isolated database, no real model.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const MK={proj:'MK-PROJ-8820',raw:'MK-RAW-4471',reply:'MK-AREPLY-3307',b:'MK-B-6610',brev:'MK-BREV-5150'};
const RESUME='【合成】简历：做过两个人机交互课程项目（项目代号 MK-PROJ-8820）。英语六级。证书编号 MK-RAW-4471。',PROJ='做过两个人机交互课程项目（项目代号 MK-PROJ-8820）';
const seen=[];let next=null;
const wrap=o=>({status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const chat=t=>({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]});
const keep=ctx=>({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'expression',explanation:'缩短',sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'keep',reason:'不变',title:x.title,body:''}))});
const h=await createIslandHost({owner:'b27-old-draft-consent',caller:async body=>{const ctx=JSON.parse(body.input[1].content);seen.push({ctx,raw:body.input.map(m=>String(m.content)).join('\n')});const f=next;next=null;if(!f)throw Error('unexpected call');return wrap(f(ctx));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
// Field paths (top level; artifact.* and temporaryArtifact.* one level deeper) where each identifier appears in a request.
function fields(s){const out={};const walk=(v,p)=>{if(typeof v==='string'){for(const [k,m] of Object.entries(MK))if(v.includes(m)){const parts=p.replace(/\[\d+\]/g,'').split('.');(out[k]??=new Set()).add(['artifact','temporaryArtifact','longReport'].includes(parts[0])?parts.slice(0,2).join('.'):parts[0]);}return;}if(Array.isArray(v))v.forEach((x,i)=>walk(x,`${p}[${i}]`));else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))walk(x,p?p+'.'+k:k);};walk(s.ctx,'');return Object.fromEntries(Object.entries(out).map(([k,v])=>[k,[...v].sort()]));}
const where={};
try{
 const ws=async name=>req('POST','/workspaces',op({profileId:null,profileVersion:null,name,idea:'合成',purpose:'合成',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}));
 const A=(await ws('合成申请分身A')).self,B=(await ws('合成求职分身B')).self;
 const resume=(await req('POST','/materials',op({selfId:A.id,title:'合成简历',text:RESUME,attitude:'reference'}))).material;await req('POST','/materials',op({selfId:B.id,title:'合成求职资料',text:'【合成】求职意向，标识 '+MK.b,attitude:'reference'}));
 const fresh=async s=>(await req('GET','/world?topics=1')).selves.find(x=>x.id===s.id);
 const link=async(task,T,s,replace=false)=>{const x=await fresh(s);return(await req('POST',T+'/assign',op({baseVersion:task.version,selfId:x.id,selfVersion:x.version,lifecycleVersion:x.lifecycleVersion??0,...replace?{replace:true}:{}}))).task;};
 let task=(await req('POST','/temporary-tasks',op({text:'研究室申请'}))).task;const T='/temporary-tasks/'+task.id;
 task=await link(task,T,A);
 next=()=>chat('先把“'+PROJ+'”写成研究兴趣。'+MK.reply);task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'今天做什么？',selfId:A.id}))).task;
 next=()=>({title:'准备清单',sections:[{title:'今天',body:'- [ ] 把“'+PROJ+'”写成研究兴趣（约1小时）',basis:[]},{title:'本周',body:'- [ ] 联系老师',basis:[]}]});
 task=(await req('POST',T+'/navigator/deliver',op({baseVersion:task.version,kind:'document'}))).task;let art=(await req('GET',T+'/artifacts')).items[0].artifact;
 ok(art.revisions[0].content.includes(MK.proj)&&!art.revisions[0].content.includes(MK.raw)&&!art.revisions[0].content.includes(MK.reply),'the draft written with A carries only the copied project line');
 // With A linked the draft is A's own: no confirmation needed.
 let env=(await req('GET',`${T}/artifacts/${art.id}`));eq([env.selfUse.writers.map(w=>[w.name,w.materials.map(x=>x.title)]),env.selfUse.needs.length],[[['合成申请分身A',['合成简历']]],0],'with A linked: written with A (résumé), nothing to confirm');
 task=await link(task,T,B,true);

 // 1 viewing: task, drafts, one draft, the world — no model call; the draft says who wrote it
 let n=seen.length;const views=[await req('GET',T),await req('GET',T+'/artifacts'),await req('GET',`${T}/artifacts/${art.id}`),await req('GET','/world?topics=1')];
 eq(seen.length,n,'viewing the task, its drafts and the world calls no model');
 env=views[2];eq(env.selfUse.current,B.id,'linked now: B');eq(env.selfUse.needs.map(w=>w.selfId),[A.id],'needs confirmation: written with A, B linked');
 ok(views[0].task.messages.some(m=>m.role==='assistant'&&m.text.includes(MK.reply)),'the owner can still read the reply written with A');ok(env.artifact.revisions[0].content.includes(MK.proj),'and the old draft');

 // 2 before confirming: every path that would send the draft is refused before the model, nothing saved
 const refused=async(label,method,path,body,who=['合成申请分身A','合成简历'])=>{const n0=seen.length,v0=(await req('GET',T)).task.version,a0=(await req('GET',`${T}/artifacts/${art.id}`)).artifact.version;const r=await req(method,path,body,409);
  eq(r.error.code,'artifact_self_consent',label+': refused for confirmation');ok(who.every(x=>r.error.message.includes(x))&&r.error.message.includes('没有调用 AI'),label+': says whose draft, which material, and that nothing was sent');
  eq(seen.length,n0,label+': no model call');eq((await req('GET',T)).task.version,v0,label+': task unchanged');eq((await req('GET',`${T}/artifacts/${art.id}`)).artifact.version,a0,label+': draft unchanged');};
 const marker=r=>`请继续处理这份任务成果（成果 ${r.artifactId}，版本 ${r.revisionId}）。`;
 await refused('new workspace: revise','POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:art.id,text:'请把这份清单改短一点。'}));
 await refused('new workspace: find the one fix','POST',T+'/navigator/diagnose',op({baseVersion:task.version,artifactId:art.id}));
 await refused('new workspace: write another piece from it','POST',T+'/navigator/deliver',op({baseVersion:task.version,kind:'review',basedOn:art.id,request:'检查论证'}));
 await refused('classic: 继续处理这份任务成果','POST',T+'/send',op({baseVersion:task.version,text:'请继续改这份。\n\n'+marker({artifactId:art.id,revisionId:art.currentRevisionId}),selfId:B.id}));
 const c0=art.revisions.at(-1).content;await refused('classic: local suggestion on a selection','POST',`${T}/artifacts/${art.id}/suggest`,op({baseRevisionId:art.currentRevisionId,start:0,end:2,selectionHash:hash(c0.slice(0,2)),instruction:'更清楚'}));
 // A long report started from the old draft: making it calls no model; its first step is refused.
 task=(await req('GET',T)).task;const lr=(await req('POST',T+'/long-reports',op({baseVersion:task.version,text:'把这份清单扩成两节说明。\n\n'+marker({artifactId:art.id,revisionId:art.currentRevisionId}),maxCalls:2}))).artifact;
 {const n0=seen.length,r=await req('POST',`${T}/artifacts/${lr.id}/long/step`,op({baseVersion:lr.version}),409);eq([r.error.code,seen.length],['artifact_self_consent',n0],'classic long report from the old draft: refused before the model');}
 // Plain chat with B is not affected (no draft in it).
 task=(await req('GET',T)).task;next=()=>chat('按B回答。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'接下来做什么？',selfId:B.id}))).task;where.chatB=fields(seen.at(-1));
 eq(where.chatB,{b:['materials']},'chat with B: only B\'s material');

 // 3 confirming: only for the selves shown, recorded on the draft, no model call
 n=seen.length;
 {const r=await req('POST',`${T}/artifacts/${art.id}/self-consent`,op({revisionId:art.currentRevisionId,selfIds:[B.id]}),409);eq(r.error.code,'artifact_self_consent_changed','confirming a self the draft was not written with is refused');}
 env=await req('POST',`${T}/artifacts/${art.id}/self-consent`,op({revisionId:art.currentRevisionId,selfIds:[A.id]}));
 eq([env.artifact.selfConsents.length,env.artifact.selfConsents[0].selfIds,env.selfUse.needs.length,seen.length],[1,[A.id],0,n],'confirmed once: recorded on the draft (ids only), nothing left to confirm, no model call');
 ok(!JSON.stringify(env.artifact.selfConsents).includes('简历'),'the confirmation keeps ids, not text');

 // 4 after confirming: the request carries the draft text only
 task=(await req('GET',T)).task;next=keep;task=(await req('POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:art.id,text:'请把这份清单改短一点。'}))).task;where.reviseB=fields(seen.at(-1));
 eq(where.reviseB,{proj:['artifact.sections'],b:['materials']},'revise after confirming: the copied project line only inside the draft text; no original résumé, no A reply');
 task=(await req('POST',`${T}/navigator/feedback/${task.navigator.feedback.at(-1).id}/decline`,op({baseVersion:task.version}))).task;
 art=(await req('GET',`${T}/artifacts/${art.id}`)).artifact;
 next=()=>chat('继续。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'请继续改这份。\n\n'+marker({artifactId:art.id,revisionId:art.currentRevisionId}),selfId:B.id}))).task;where.classicB=fields(seen.at(-1));
 eq(where.classicB,{proj:['temporaryArtifact.text'],b:['materials']},'classic 继续处理这份任务成果 after confirming: draft text only');
 ok(!seen.at(-1).raw.includes(MK.raw)&&!seen.at(-1).raw.includes(MK.reply),'the whole request text has neither the original résumé line nor A\'s reply');
 // Asked once per draft: diagnosis now goes through.
 task=(await req('GET',T)).task;next=()=>({severity:'none',quote:'',problem:'',why:'',suggestion:'',replacement:'',noIssueReason:'合成'});task=(await req('POST',T+'/navigator/diagnose',op({baseVersion:task.version,artifactId:art.id}))).task;
 eq(fields(seen.at(-1)),{proj:['upstream'],b:['materials']},'confirmed once: the diagnosis is not asked again and carries the draft text only');

 // 5 unlinked: still confirmed for A (once per draft)
 task=(await req('POST',T+'/unlink',op({baseVersion:task.version}))).task;env=await req('GET',`${T}/artifacts/${art.id}`);eq([env.selfUse.current,env.selfUse.needs.length],[null,0],'no self linked: A already confirmed for this draft');

 // 6 a version written with B, then A linked again: B's part needs confirming
 task=await link(task,T,B);
 next=ctx=>({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'missing_info',explanation:'补一句',sections:ctx.artifact.sections.map((x,i)=>i===1?{ref:x.ref,action:'revise',reason:'补充',title:x.title,body:'- [ ] 联系老师（'+MK.brev+'）'}:{ref:x.ref,action:'keep',reason:'不变',title:x.title,body:''})});
 task=(await req('POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:art.id,text:'本周加一句联系方式。'}))).task;const fb=task.navigator.feedback.at(-1);
 eq([fb.status,fb.writtenWith?.selfId,fb.writtenWith?.materials.map(x=>x.title)],['proposed',B.id,['合成求职资料']],'the revision request records it was written with B (ids and titles only)');
 task=(await req('POST',`${T}/navigator/feedback/${fb.id}/apply`,op({baseVersion:task.version}))).task;env=await req('GET',`${T}/artifacts/${art.id}`);
 ok(env.artifact.revisions.at(-1).content.includes(MK.brev),'applied: a new version written with B');eq(env.selfUse.writers.map(w=>w.selfId).sort(),[A.id,B.id].sort(),'the new version: written with A and B');
 task=await link(task,T,A,true);env=await req('GET',`${T}/artifacts/${art.id}`);eq(env.selfUse.needs.map(w=>w.selfId),[B.id],'A linked again: only B\'s part needs confirming');
 await refused('A linked, version written with B','POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:art.id,text:'再短一点。'}),['合成求职分身B','合成求职资料']);

 // 7 the owner's own draft (kept from a material, no AI) is never gated
 let t2=(await req('POST','/temporary-tasks',op({text:'合成研究计划'}))).task;const T2='/temporary-tasks/'+t2.id;t2=await link(t2,T2,A);
 const PLAN='【合成测试】研究计划：远程协作中的打断\n研究问题：消息打断如何影响专注。';const pid=crypto.randomUUID();t2=(await req('POST',T2+'/materials',op({baseVersion:t2.version,items:[{id:pid,title:'研究计划',text:PLAN,hash:hash(PLAN)}]}))).task;
 t2=(await req('POST',T2+'/navigator/adopt',op({baseVersion:t2.version,materialId:pid}))).task;t2=await link(t2,T2,B,true);const pa=t2.navigator.deliverable.artifactId;
 env=await req('GET',`${T2}/artifacts/${pa}`);eq([env.selfUse.writers.length,env.selfUse.needs.length],[0,0],'the owner\'s own plan was written with no self');
 next=()=>({severity:'none',quote:'',problem:'',why:'',suggestion:'',replacement:'',noIssueReason:'合成'});t2=(await req('POST',T2+'/navigator/diagnose',op({baseVersion:t2.version,artifactId:pa}))).task;eq(t2.navigator.diagnoses.at(-1).status,'none','the owner\'s own plan is checked without confirmation');

 // 8 re-attaching the original résumé: a task copy, sent only while selected
 task=await link(task,T,B,true);
 task=(await req('POST',T+'/materials-from-self',op({baseVersion:task.version,selfId:A.id,materialId:resume.id}))).task;const copy=task.materials.at(-1);
 eq([copy.selected,copy.text,copy.copiedFrom.selfId,copy.copiedFrom.selfName,copy.copiedFrom.materialId,copy.copiedFrom.title],[true,RESUME,A.id,'合成申请分身A',resume.id,'合成简历'],'re-attached: a selected copy that records where it came from');
 {const r=await req('POST',T+'/materials-from-self',op({baseVersion:task.version,selfId:B.id,materialId:resume.id}),404);eq(r.error.code,'temporary_material_source','a material can only be re-attached from the self it belongs to');}
 next=()=>chat('结合简历。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'结合我的简历说说。',selfId:B.id}))).task;where.reattached=fields(seen.at(-1));
 eq(where.reattached,{proj:['materials'],raw:['materials'],b:['materials']},'selected: the original résumé arrives as a task material (no A reply)');
 task=(await req('POST',T+'/material-selection',op({baseVersion:task.version,materialId:copy.id,selected:false}))).task;
 next=()=>chat('好。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'不看简历了。',selfId:B.id}))).task;where.deselected=fields(seen.at(-1));
 eq(where.deselected,{b:['materials']},'de-selected: neither résumé identifier arrives');

 // 9 backup keeps the new records
 ok((await verifyIslandBackup(await req('GET','/export'))).passed,'a backup with confirmations, writers and the copy restores');
 console.log(JSON.stringify({passed:true,checks,where,syntheticProviderCalls:seen.length,realProviderCalls:0}));
}finally{await h.close?.();}
