// 破局AI "最该改的一处" (2026-11-07): the owner's research plan is kept as version 1 (no AI); one located problem comes back
// with why it matters and an editable replacement; the owner adopts only that sentence (as suggested, or in their own words)
// or leaves it; versions and progress are there on reopening; a backup restores it. A plan without the gap gets an honest
// "none"; a suggestion whose quote is not in the draft is never saved. Synthetic provider, isolated database, no real model.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const GAP='【合成】研究计划：远程协作中的打断\n研究问题：消息打断如何影响远程工程师的专注。\n主张：减少消息打断能让远程团队的开发效率提高30%。\n方法：访谈8名远程工程师，请每人讲最近一次被打断的经过。';
const CLEAN='【合成】研究计划：远程协作中的打断\n研究问题：消息打断如何影响远程工程师的专注。\n主张：减少消息打断可能改善专注时间；调查显示开发者平均每天被打断12次（合成调查，2023）。\n方法：访谈8名远程工程师，用访谈说明打断如何影响工作连续性，不估计效率幅度。';
const CLAIM='减少消息打断能让远程团队的开发效率提高30%。';
const seen=[];let next=null;
const wrap=o=>({status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const h=await createIslandHost({owner:'b27-diagnosis',caller:async body=>{const name=body.text?.format?.name??'chat',ctx=JSON.parse(body.input[1].content);seen.push({name,ctx,system:String(body.input[0].content)});const f=next;next=null;if(!f)throw Error('unexpected '+name);return wrap(f(ctx));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const found=(quote,replacement,severity='must')=>({severity,quote,problem:'关键主张缺乏证据',why:'这是核心主张，没有来源；评审会先问。',suggestion:'改成待检验的说法并写明要补的来源。',replacement,noIssueReason:''});
async function planTask(text){
 let task=(await req('POST','/temporary-tasks',op({text:'帮我找出这份研究计划最该改的一处'}))).task;const T='/temporary-tasks/'+task.id,mid=crypto.randomUUID();
 task=(await req('POST',T+'/materials',op({baseVersion:task.version,items:[{id:mid,title:'合成研究计划',text,hash:hash(text)}]}))).task;
 if(!task.materials[0].selected)task=(await req('POST',T+'/material-selection',op({baseVersion:task.version,materialId:mid,selected:true}))).task;
 task=(await req('POST',T+'/navigator/adopt',op({baseVersion:task.version,materialId:mid,request:'帮我找出这份研究计划最该改的一处'}))).task;
 return{T,task,artifactId:task.navigator.deliverable.artifactId};
}
const art=async(T,id)=>(await req('GET',T+'/artifacts')).items.find(e=>e.artifact.id===id).artifact;
try{
 // The method 论点与结构反馈 from the platform library, used for this task.
 const S=(await req('POST','/selves',op({name:'合成写作分身',idea:'合成'}))).self;const entry=(await req('GET','/capabilities/skill-library')).entries.find(e=>e.id==='platform-writing-feedback');
 await req('POST','/capabilities/skill-library/install',op({selfId:S.id,entryId:entry.id,revision:entry.revision,contentHash:entry.contentHash,reviewed:true,baseBindingVersion:0}));
 let {T,task,artifactId}=await planTask(GAP);
 let a=await art(T,artifactId);eq([a.revisions.length,a.revisions[0].editor,a.revisions[0].content.includes(CLAIM)],[1,'original',true],'the plan is kept as version 1, word for word, without AI');
 const option=(await req('GET',`${T}/methods?generation=1`)).options.find(o=>o.selection.methodId==='writing-argument');task=(await req('POST',T+'/methods',op({baseVersion:task.version,selection:option.selection}))).task;

 // 1 a suggestion whose quote is not in the draft is never saved
 next=()=>found('减少打断能让效率翻倍。','减少打断可能提高效率。');
 task=(await req('POST',T+'/navigator/diagnose',op({baseVersion:task.version,artifactId}))).task;
 eq(task.navigator.runs.at(-1).status,'failed','an unlocatable quote fails the check');ok(task.navigator.runs.at(-1).error.message.includes('找不到'),'and says why');eq(task.navigator.diagnoses??[],[],'nothing saved');
 // 2 one located problem, with the method
 next=ctx=>{const s=seen.at(-1);ok(ctx.upstream.content.includes(CLAIM),'the request has the current version of the plan');ok(ctx.activeSkill?.id==='writing-argument','the method 论点与结构反馈 is used');ok(s.system.includes('没有必须先改的问题是常见、正常的结果')&&s.system.includes('稿里已经写明处理过的事不算'),'the request separates must-fix from optional and says none is normal');
  return found(CLAIM,'减少消息打断可能提高远程团队的开发效率（幅度【待补：数据或文献来源】）。');};
 task=(await req('POST',T+'/navigator/diagnose',op({baseVersion:task.version,artifactId}))).task;
 let d=task.navigator.diagnoses.at(-1);eq([d.status,d.tier,d.quote,d.paragraph],['open','must',CLAIM,3],'one open suggestion on the original sentence (paragraph 3)');ok(d.methodLabel?.includes('论点与结构反馈'),'records the method');
 eq((await art(T,artifactId)).revisions.length,1,'the plan is unchanged while the suggestion is open');
 await req('POST',T+'/navigator/diagnose',op({baseVersion:task.version,artifactId}),409);
 // 3 the owner adopts only this sentence, in their own words
 const mine='减少消息打断可能提高远程团队的开发效率（幅度待访谈后核实）。';
 task=(await req('POST',`${T}/navigator/diagnoses/${d.id}/adopt`,op({baseVersion:task.version,text:mine}))).task;
 a=await art(T,artifactId);const v2=a.revisions.at(-1);eq([a.revisions.length,v2.editor],[2,'owner'],'adopted in the owner\'s words: version 2 is the owner\'s');
 eq(v2.content,a.revisions[0].content.replace(CLAIM,mine),'only that sentence changed');
 d=task.navigator.diagnoses.at(-1);eq([d.status,d.adoptedRevisionId,d.editedByOwner],['adopted',v2.id,true],'recorded as adopted with the owner\'s wording');
 ok(task.navigator.deliverable.log.at(-1).text.includes('采纳“最该改的一处”'),'the change log says what this version is');
 // 4 again: adopt the suggestion as it is (an applied revision request on record)
 next=()=>found('访谈8名远程工程师，请每人讲最近一次被打断的经过。','访谈8名远程工程师，请每人讲最近一次被打断的经过，并记录打断前后的任务（【待补：记录方式】）。');
 task=(await req('POST',T+'/navigator/diagnose',op({baseVersion:task.version,artifactId}))).task;d=task.navigator.diagnoses.at(-1);
 task=(await req('POST',`${T}/navigator/diagnoses/${d.id}/adopt`,op({baseVersion:task.version,text:d.replacement}))).task;
 a=await art(T,artifactId);const v3=a.revisions.at(-1);eq(v3.editor,'feedback','adopted as suggested: an AI revision');ok(task.navigator.feedback.some(f=>f.id===v3.feedbackId&&f.status==='applied'&&f.appliedRevisionId===v3.id),'linked to an applied revision record');
 ok(v3.content.includes(mine),'the owner\'s earlier wording stays');
 // 5 leave one
 next=()=>found('研究问题：消息打断如何影响远程工程师的专注。','研究问题：消息打断如何影响远程工程师每天的专注时长。');
 task=(await req('POST',T+'/navigator/diagnose',op({baseVersion:task.version,artifactId}))).task;d=task.navigator.diagnoses.at(-1);
 task=(await req('POST',`${T}/navigator/diagnoses/${d.id}/dismiss`,op({baseVersion:task.version}))).task;eq(task.navigator.diagnoses.at(-1).status,'dismissed','left as it is');eq((await art(T,artifactId)).revisions.length,3,'dismissing changes nothing');
 // 6 reopen: original, the revised versions and the progress
 const re=(await req('GET',T)).task,ra=await art(T,artifactId);
 eq(ra.revisions.map(r=>r.editor),['original','owner','feedback'],'reopened: original plan, owner\'s fix, adopted suggestion');eq(re.navigator.diagnoses.map(x=>x.status),['adopted','adopted','dismissed'],'reopened: progress of each suggestion');
 ok((await verifyIslandBackup(await req('GET','/export'))).passed,'a backup with these versions restores');
 // 7 counter-example: a plan without the gap gets "none", unchanged
 const C=await planTask(CLEAN);
 next=()=>({severity:'none',quote:'',problem:'',why:'',suggestion:'',replacement:'',noIssueReason:'主张附有来源，方法范围写清楚了。'});
 const ct=(await req('POST',C.T+'/navigator/diagnose',op({baseVersion:C.task.version,artifactId:C.artifactId}))).task;
 eq([ct.navigator.diagnoses.at(-1).status,ct.navigator.diagnoses.at(-1).quote],['none',undefined],'no gap: an honest none, no quote');eq((await art(C.T,C.artifactId)).revisions.length,1,'no gap: the plan is unchanged');
 // 7b two tiers (2026-11-08): an optional improvement on the clean plan is kept apart from must-fix
 next=()=>found('分析方法：以人为分析单位。','分析方法：以人为分析单位（选择 Spearman 是因为【待补：理由】）。','optional');
 const O=await planTask(CLEAN.replace('方法：','分析方法：以人为分析单位。\n方法：'));let ot=(await req('POST',O.T+'/navigator/diagnose',op({baseVersion:O.task.version,artifactId:O.artifactId}))).task;
 const od=ot.navigator.diagnoses.at(-1);eq([od.status,od.tier],['open','optional'],'optional improvement: open, marked optional (not must-fix)');
 ot=(await req('POST',`${O.T}/navigator/diagnoses/${od.id}/dismiss`,op({baseVersion:ot.version}))).task;eq([ot.navigator.diagnoses.at(-1).status,ot.navigator.diagnoses.at(-1).tier],['dismissed','optional'],'optional improvement can be left; the plan is unchanged');eq((await art(O.T,O.artifactId)).revisions.length,1,'optional left: no new version');
 // 7c an older reply shape (found:true) still counts as must-fix
 next=()=>({found:true,quote:CLAIM,problem:'p',why:'w',suggestion:'s',replacement:'减少消息打断可能提高效率（【待补：来源】）。',noIssueReason:''});const L=await planTask(GAP);const lt=(await req('POST',L.T+'/navigator/diagnose',op({baseVersion:L.task.version,artifactId:L.artifactId}))).task;eq(lt.navigator.diagnoses.at(-1).tier,'must','older reply shape: must-fix');
 // 8 a pasted draft that already has numbered headings (found by the continuity experiment): adopting as suggested still works
 const P=await planTask('## 1. 合成研究计划\n\n'+GAP);next=()=>found(CLAIM,'减少消息打断可能提高远程团队的开发效率（幅度【待补：来源】）。');
 let pt=(await req('POST',P.T+'/navigator/diagnose',op({baseVersion:P.task.version,artifactId:P.artifactId}))).task;const pd=pt.navigator.diagnoses.at(-1);
 pt=(await req('POST',`${P.T}/navigator/diagnoses/${pd.id}/adopt`,op({baseVersion:pt.version,text:pd.replacement}))).task;const pa=await art(P.T,P.artifactId);
 eq(pa.revisions.at(-1).editor,'feedback','pasted headings: adopted as suggested');ok(pa.revisions.at(-1).content.includes('【待补：来源】')&&!pa.revisions.at(-1).content.includes(CLAIM),'pasted headings: only that sentence replaced');
 ok((await verifyIslandBackup(await req('GET','/export'))).passed,'backup still restores');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:seen.length,realProviderCalls:0,scope:'最该改的一处: plan kept as v1 without AI; one located problem with method, why and editable replacement; unlocatable quotes never saved; adopt only that sentence (owner wording → owner version; as suggested → applied revision on record); dismiss changes nothing; reopen shows versions and progress; backup restores; a clean plan gets none.'}));
}finally{await h.close?.();}
