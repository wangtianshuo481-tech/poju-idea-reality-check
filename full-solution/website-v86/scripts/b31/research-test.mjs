// 2026-11-10 分身研究室: the exact requests components/poju/poju-research.tsx sends — save public topics and keywords (with
// consent; turns on 找相关材料), research (plan + execute, one model call with web search), keep the result in the room
// until the owner adds it — and what leaves the account: only the confirmed public words, never the owner's materials,
// goals or chat. Synthetic provider, isolated database, no real model or network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';
const {plazaModel,plainText,researchTitle}=await import('../../components/poju/poju-plaza-model.ts');
const {publicTopicQuery}=await import('../../lib/studio-types.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const PRIVATE='MK-PRIVATE-RESUME-5521',GOAL='MK-PRIVATE-GOAL-7310',CHAT='MK-PRIVATE-CHAT-1188';
const sent=[];let calls=0;
const h=await createIslandHost({owner:'b31-research',caller:async body=>{calls++;sent.push(JSON.stringify(body));
 const web=(body.tools??[]).some(t=>String(t.type).startsWith('web_search'));
 if(web)return{status:'completed',usage:{input_tokens:20,output_tokens:30,total_tokens:50},output:[{type:'web_search_call',status:'completed'},{type:'message',content:[{type:'output_text',text:'**校招**作品集要完整展示一个研究案例。([example.org](https://example.org/a))',annotations:[{type:'url_citation',url:'https://example.org/a',title:'示例来源 A'},{type:'url_citation',url:'https://example.org/b',title:'示例来源 B'}]}]}]};
 return{status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'好的',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
try{
 const made=await req('POST','/workspaces',op({profileId:null,profileVersion:null,name:'求职中的我',idea:'想做用户研究',place:'atelier',color:'#244E91',purpose:'找工作',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],publicKeywords:'',publicKeywordConsent:false,autoResearch:false,customSkills:[],skills:[]}));
 let S=made.self,W=made.workspace;
 // private things this self holds: a material, a goal, a chat line
 await req('POST','/materials',op({selfId:S.id,title:'简历',text:'私人简历 '+PRIVATE,attitude:'reference',notes:''}));
 const note=(await req('POST',`/workspaces/${W.id}/notes`,op({baseVersion:W.version,text:'目标 '+GOAL}))).event;
 await req('POST','/memories',op({selfId:S.id,sourceEventId:note.id,text:'目标 '+GOAL,subject:'self',kind:'preference',guidance:{role:'goal',state:'confirmed'}}));
 let w=await req('GET','/world');S=w.selves.find(x=>x.id===S.id);
 let run=(await req('POST','/runs',op({selfId:S.id,baseVersion:S.version,kind:'talk',text:'聊天 '+CHAT,materialIds:[]}))).run;
 for(let i=0;['ready','running'].includes(run.status)&&run.index<run.beats.length&&i<4;i++)run=(await req('POST',`/runs/${run.id}/advance`,{generation:1,operationId:`advance-${run.id}-${run.index}`,expectedIndex:run.index})).run;
 // research before any topic: refused, nothing sent
 w=await req('GET','/world');W=w.workspaces.find(x=>x.selfId===S.id);S=w.selves.find(x=>x.id===S.id);const before=calls;
 const r0=await h.http('POST','/research',op({selfId:S.id,workspaceVersion:W.version}));ok(r0.status>=400,'without 找相关材料 and a topic, research is refused');eq(calls,before,'and nothing is sent');
 // keywords without consent are refused by the server too
 const body=(topics,kw,consent)=>op({baseVersion:W.version,baseSelfVersion:S.version,profileId:W.profileId??null,profileVersion:W.profileVersion??null,purpose:W.purpose,situationTags:W.situationTags??[],situationText:W.situationText??'',situationKind:W.situationKind??'real',publicTopics:topics,publicKeywords:kw,publicKeywordConsent:consent,autoResearch:false,customSkills:W.customSkills??[],skills:[...new Set([...(W.skills??[]),'sources'])]});
 const bad=await h.http('PATCH',`/workspaces/${W.id}`,body(['career'],'2027届 用户研究',false));ok(bad.status>=400,'keywords need the owner\'s consent');
 await req('PATCH',`/workspaces/${W.id}`,body(['career'],'2027届 用户研究 校招',true));
 w=await req('GET','/world');W=w.workspaces.find(x=>x.selfId===S.id);
 ok(W.skills.includes('sources')&&W.publicKeywordConsent,'saving the topics turns on 找相关材料 with consent');
 const query=[publicTopicQuery(['career']),'2027届 用户研究 校招'].join('；');
 // research: plan, then execute (one model call with web search)
 let rs=(await req('POST','/research',op({selfId:S.id,workspaceVersion:W.version}))).run;
 eq([rs.kind,rs.status],['search','planning'],'research is planned first');
 const n0=calls;rs=(await req('POST',`/research/${rs.id}/execute`,op({}))).run;
 eq([rs.status,calls-n0],['completed',1],'executing it is one model call');
 const last=sent.at(-1);
 ok(last.includes('web_search')&&last.includes(query),'the call searches the web with the confirmed words');
 ok(![PRIVATE,GOAL,CHAT].some(x=>last.includes(x)),'no material, goal or chat of the owner is in it');
 // the summary is filed with its sources; the page then keeps it in the room until the owner adds it
 w=await req('GET','/world');let mat=w.materials.find(x=>x.searchOrigin?.runId===rs.id);
 ok(mat&&mat.origin==='model_search_summary'&&mat.searchOrigin.citations.length===2,'the summary is filed with its sources');
 eq(researchTitle(mat.title),query,'the room shows the words that were searched');
 eq(plainText(mat.text),'校招作品集要完整展示一个研究案例。（来源：example.org）','markdown and inline links are shown plainly');
 mat=(await req('PATCH',`/materials/${mat.id}`,op({baseVersion:mat.version,attached:false}))).material;
 let scope=(await req('GET',`/temporary-task-self-preview?generation=1&selfId=${S.id}`)).scope;
 ok(!scope.materials.some(x=>x.id===mat.id),'a result not yet added does not go into tasks');
 mat=(await req('PATCH',`/materials/${mat.id}`,op({baseVersion:mat.version,attached:true}))).material;
 scope=(await req('GET',`/temporary-task-self-preview?generation=1&selfId=${S.id}`)).scope;
 ok(scope.materials.some(x=>x.id===mat.id),'after 加入资料 it does');
 // plaza: the time line and "working" state
 w=await req('GET','/world');let m=plazaModel(w,[]);
 ok(m.feed.some(f=>f.kind==='research'&&f.text.startsWith('研究完成：')&&f.text.includes('2 个来源')),'the time line says the research finished, with its sources');
 ok(!m.feed.some(f=>f.kind==='talk'&&f.text.includes('一批公开材料')),'the filing note is not chat');
 m=plazaModel({...w,runs:[...w.runs,{id:'x',kind:'search',selfId:S.id,status:'planning'}]},[]);
 eq(m.selves[0].doing,'正在上网研究','while it searches, the plaza says so');
 // page
 const page=readFileSync(new URL('../../components/poju/poju-research.tsx',import.meta.url),'utf8');
 ok(page.includes('这次会发出去查找')&&page.includes('确认，开始研究')&&!page.includes('/classic'),'the page shows the words before sending and stays inside 破局AI');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,networkRequests:0}));
}finally{await h.close?.();h.cleanup?.();}
