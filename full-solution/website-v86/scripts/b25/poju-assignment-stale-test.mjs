// New UI (破局AI): a task linked to a self goes stale when the self changes in the full version (or is removed).
// The server refuses to send or write then; the page now says so and offers "重新确认" (relink the same self at its
// current version) or "本次不使用". This checks the page's rule (assignmentState) and the server path it relies on.
// Synthetic provider, isolated database; no browser.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {assignmentState} from '../../components/poju/poju-api.ts';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++},id=()=>crypto.randomUUID(),op=x=>({generation:1,operationId:id(),...x});

// 1 The rule.
const S={id:'s1',version:3,lifecycleVersion:0};
eq(assignmentState({},[S]),{linked:false,self:null,stale:false,missing:false},'not linked');
eq(assignmentState({assignment:{selfId:'s1',selfVersion:3,lifecycleVersion:0}},[S]).stale,false,'same version: current');
eq(assignmentState({assignment:{selfId:'s1',selfVersion:2,lifecycleVersion:0}},[S]).stale,true,'self edited: stale');
eq(assignmentState({assignment:{selfId:'s1',selfVersion:3,lifecycleVersion:0}},[{...S,lifecycleVersion:1}]).stale,true,'lifecycle changed (trashed and restored): stale');
{const r=assignmentState({assignment:{selfId:'gone',selfVersion:1,lifecycleVersion:0}},[S]);eq([r.stale,r.missing,r.self],[true,true,null],'self not in the list: stale and missing');}
eq(assignmentState({assignment:{selfId:'s1',selfVersion:3}},[S]).stale,true,'malformed link (no lifecycle version) counts as stale');

// 2 The server path behind the page.
const reply=()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成回复。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:7,output_tokens:5,total_tokens:12}});
let calls=0;const h=await createIslandHost({owner:'b25-assignment-stale',caller:async()=>{calls++;return reply();}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,JSON.stringify(v.error));return v};
try{
 const a=await req('POST','/workspaces',op({profileId:null,profileVersion:null,name:'合成分身',idea:'合成设定',purpose:'合成用途',situationTags:[],situationText:'',situationKind:'imagined',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}));
 let task=(await req('POST','/temporary-tasks',op({text:'【合成】先聊聊思路。'}))).task;
 task=(await req('POST',`/temporary-tasks/${task.id}/assign`,op({baseVersion:task.version,selfId:a.self.id,selfVersion:a.self.version,lifecycleVersion:a.self.lifecycleVersion??0}))).task;
 let selves=(await req('GET','/world')).selves;eq(assignmentState(task,selves).stale,false,'just linked: current');
 // The self is edited in the full version.
 await req('PATCH',`/selves/${a.self.id}`,op({baseVersion:a.self.version,name:'改过的合成分身'}));
 selves=(await req('GET','/world')).selves;const st=assignmentState(task,selves);eq([st.stale,st.missing,st.self?.name],[true,false,'改过的合成分身'],'after the edit the page sees a stale link');
 const before=calls,refused=await req('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'【合成】继续。',selfId:a.self.id}),409);
 eq(refused.error.code,'temporary_assignment_changed','the server refuses to send on a stale link');eq(calls,before,'no model call when refused');
 // "重新确认": the same self at its current version, as the page sends it.
 const s=selves.find(x=>x.id===a.self.id);task=(await req('POST',`/temporary-tasks/${task.id}/assign`,op({baseVersion:task.version,selfId:s.id,selfVersion:s.version,lifecycleVersion:s.lifecycleVersion??0}))).task;
 eq(task.assignment.selfVersion,s.version,'relinked at the current version');eq(assignmentState(task,selves).stale,false,'current again');
 task=(await req('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'【合成】继续。',selfId:a.self.id}))).task;eq(task.run.status,'completed','sending works after 重新确认');
 // Linking a different self while one is linked is refused (the page disables that button).
 const b=await req('POST','/workspaces',op({profileId:null,profileVersion:null,name:'另一个合成分身',idea:'合成设定二',purpose:'合成用途',situationTags:[],situationText:'',situationKind:'imagined',publicTopics:[],autoResearch:false,skills:['writing'],customSkills:[],place:'atelier',color:'#558DA1',outfit:'everyday'}));
 eq((await req('POST',`/temporary-tasks/${task.id}/assign`,op({baseVersion:task.version,selfId:b.self.id,selfVersion:b.self.version,lifecycleVersion:b.self.lifecycleVersion??0}),409)).error.code,'temporary_task_assigned','another self needs 本次不使用 first');
 // "本次不使用" clears a stale link too.
 await req('PATCH',`/selves/${a.self.id}`,op({baseVersion:s.version,name:'又改过的合成分身'}));
 task=(await req('POST',`/temporary-tasks/${task.id}/unlink`,op({baseVersion:task.version}))).task;eq(task.assignment??null,null,'本次不使用 removes the stale link');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,scope:'破局AI: stale self link is detected as the server judges it; send refused while stale (no model call); 重新确认 relinks at the current version and sending works; another self needs unlink first; unlink clears a stale link.'}));
}finally{await h.close?.();}
