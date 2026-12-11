// 2026-11-08: résumé content inside an old draft vs the original résumé file, after switching selves. Two separate
// fictional identifiers: MK-PROJ-8820 sits in the résumé's project phrase (copied into replies and drafts written with
// self A); MK-RAW-4471 sits in a sentence that is never copied (only in the original file). Records which request field
// carries each one: chat with B, revising A's draft with B, and chat after the owner re-attaches the original résumé.
// Synthetic provider, isolated database, no real model.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),hash=t=>createHash('sha256').update(t).digest('hex');
const RESUME='【合成】简历：做过两个人机交互课程项目（项目代号 MK-PROJ-8820）。英语六级。证书编号 MK-RAW-4471。',PROJ='做过两个人机交互课程项目（项目代号 MK-PROJ-8820）';
const MK={proj:'MK-PROJ-8820',raw:'MK-RAW-4471',b:'MK-B-6610'};
const seen=[];let next=null;
const wrap=o=>({status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const chat=t=>({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]});
const h=await createIslandHost({owner:'b27-raw-vs-draft',caller:async body=>{const ctx=JSON.parse(body.input[1].content);seen.push({ctx,raw:body.input.map(m=>String(m.content)).join('\n')});const f=next;next=null;if(!f)throw Error('unexpected call');return wrap(f(ctx));}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
function fields(s){const out={};const walk=(v,p)=>{if(typeof v==='string'){for(const [k,m] of Object.entries(MK))if(v.includes(m)){const parts=p.replace(/\[\d+\]/g,'').split('.');(out[k]??=new Set()).add(parts[0]==='artifact'?parts.slice(0,2).join('.'):parts[0]);}return;}if(Array.isArray(v))v.forEach((x,i)=>walk(x,`${p}[${i}]`));else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))walk(x,p?p+'.'+k:k);};walk(s.ctx,'');return Object.fromEntries(Object.entries(out).map(([k,v])=>[k,[...v].sort()]));}
try{
 const ws=async name=>req('POST','/workspaces',op({profileId:null,profileVersion:null,name,idea:'合成',purpose:'合成',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}));
 const A=(await ws('合成申请分身A')).self,B=(await ws('合成求职分身B')).self;
 await req('POST','/materials',op({selfId:A.id,title:'合成简历',text:RESUME,attitude:'reference'}));await req('POST','/materials',op({selfId:B.id,title:'合成求职资料',text:'【合成】求职意向，标识 '+MK.b,attitude:'reference'}));
 const fresh=async s=>(await req('GET','/world?topics=1')).selves.find(x=>x.id===s.id);
 let task=(await req('POST','/temporary-tasks',op({text:'研究室申请'}))).task;const T='/temporary-tasks/'+task.id;
 let a=await fresh(A);task=(await req('POST',T+'/assign',op({baseVersion:task.version,selfId:a.id,selfVersion:a.version,lifecycleVersion:a.lifecycleVersion??0}))).task;
 next=()=>chat('先把“'+PROJ+'”写成研究兴趣。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'今天做什么？',selfId:A.id}))).task;
 next=()=>({title:'准备清单',sections:[{title:'今天',body:'- [ ] 把“'+PROJ+'”写成研究兴趣（约1小时）',basis:[]},{title:'本周',body:'- [ ] 联系老师',basis:[]}]});
 task=(await req('POST',T+'/navigator/deliver',op({baseVersion:task.version,kind:'prep'}))).task;const art=(await req('GET',T+'/artifacts')).items[0].artifact;
 ok(art.revisions[0].content.includes(MK.proj)&&!art.revisions[0].content.includes(MK.raw),'the draft written with A carries the project identifier, not the file-only identifier');
 const b=await fresh(B);task=(await req('POST',T+'/assign',op({baseVersion:task.version,selfId:b.id,selfVersion:b.version,lifecycleVersion:b.lifecycleVersion??0,replace:true}))).task;
 // chat with B
 next=()=>chat('按B回答。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'接下来做什么？',selfId:B.id}))).task;const chatB=fields(seen.at(-1));
 eq(chatB,{b:['materials']},'chat with B: neither résumé identifier; only B\'s material');
 // revise A's draft with B
 next=ctx=>({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'expression',explanation:'缩短',sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'keep',reason:'不变',title:x.title,body:''}))});
  // 2026-11-08 old-draft rule: the first revision under another self is refused before any model call; the owner confirms once.
 {const n0=seen.length,r0=await req('POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:art.id,text:'请把这份清单改短一点。'}),409);eq(r0.error.code,'artifact_self_consent','revising A\'s draft under B needs confirmation first');eq(seen.length,n0,'refused before any model call');
  const env=(await req('GET',T+'/artifacts')).items.find(e=>e.artifact.id===art.id);await req('POST',`${T}/artifacts/${art.id}/self-consent`,op({revisionId:env.artifact.currentRevisionId,selfIds:env.selfUse.needs.map(w=>w.selfId)}));task=(await req('GET',T)).task;}
 task=(await req('POST',T+'/navigator/feedback',op({baseVersion:task.version,kind:'revise',artifactId:art.id,text:'请把这份清单改短一点。'}))).task;const reviseB=fields(seen.at(-1));
 eq(reviseB.proj,['artifact.sections'],'revising A\'s draft: the résumé content inside the draft arrives through artifact.sections');ok(!reviseB.raw,'revising A\'s draft: the original résumé file does not arrive');eq(reviseB.b,['materials'],'revising: B\'s material');
 task=(await req('POST',`${T}/navigator/feedback/${task.navigator.feedback.at(-1).id}/decline`,op({baseVersion:task.version}))).task;
 // the owner re-attaches the original résumé to this task
 const mid=crypto.randomUUID();task=(await req('POST',T+'/materials',op({baseVersion:task.version,items:[{id:mid,title:'原始简历（本人重新附加）',text:RESUME,hash:hash(RESUME)}]}))).task;
 if(!task.materials.find(m=>m.id===mid).selected)task=(await req('POST',T+'/material-selection',op({baseVersion:task.version,materialId:mid,selected:true}))).task;
 next=()=>chat('结合简历。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'结合我的简历说说。',selfId:B.id}))).task;const reattached=fields(seen.at(-1));
 eq(reattached.raw,['materials'],'after re-attaching: the original file arrives as a task material');eq(reattached.proj,['materials'],'after re-attaching: the project identifier too, from the same file (not from the old reply or draft)');
 // the owner can still see everything; a de-selected re-attached file stops arriving
 task=(await req('POST',T+'/material-selection',op({baseVersion:task.version,materialId:mid,selected:false}))).task;
 next=()=>chat('好。');task=(await req('POST',T+'/send',op({baseVersion:task.version,text:'不看简历了。',selfId:B.id}))).task;const deselected=fields(seen.at(-1));ok(!deselected.raw&&!deselected.proj,'after de-selecting it: neither identifier: '+JSON.stringify(deselected));
 ok((await req('GET',T+'/artifacts')).items[0].artifact.revisions[0].content.includes(MK.proj),'owner can still open the old draft');
 console.log(JSON.stringify({passed:true,checks,where:{chatB,reviseB,reattached,deselected},syntheticProviderCalls:seen.length,realProviderCalls:0}));
}finally{await h.close?.();}
