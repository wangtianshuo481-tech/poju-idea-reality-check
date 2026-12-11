import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createIslandHost} from '../island-test-host.mjs';

let checks=0,calls=0,reply='合成错误稿：我想申请，时间灵活。';
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const id=()=>crypto.randomUUID(),hash=text=>createHash('sha256').update(text).digest('hex');
const h=await createIslandHost({owner:'a7-revision-context-synthetic',caller:async()=>{calls++;return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:reply,sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
const mutation=fields=>({generation:1,operationId:id(),...fields});
async function req(method,path,body,status=200,options){const response=await h.http(method,path,body,options),data=await response.json();eq(response.status,status,JSON.stringify(data.error));return data;}
const world=()=>req('GET','/world');
const wrapper=event=>`请继续修改这份成果（原记录 ${event.id}）：\n${event.text}`;
const snapshot=()=>JSON.stringify(Object.fromEntries(['island_owners','island_objects','island_operations','island_quota'].map(name=>[name,h.sql.prepare('SELECT * FROM '+name+' ORDER BY rowid').all()])));
async function ask(selfId,text,extra={}){const w=await world(),actor=w.selves.find(s=>s.id===selfId),run=(await req('POST','/runs',mutation({selfId,baseVersion:actor.version,kind:'talk',text,materialIds:[],capabilityPolicy:'none',...extra}))).run;eq(run.status,'ready');await req('POST',`/runs/${run.id}/advance`,mutation({expectedIndex:0}));const next=await world();return{run,user:next.events.find(e=>e.runId===run.id&&e.type==='user'),speech:next.events.find(e=>e.runId===run.id&&e.type==='speech')};}
try{
 const A=(await req('POST','/selves',mutation({name:'合成甲',idea:'只考虑，不替本人决定'}))).self;
 const B=(await req('POST','/selves',mutation({name:'合成乙',idea:'其他分身私密条件'}))).self;
 const material=(await req('POST','/materials',mutation({selfId:A.id,title:'合成原材料',text:'MATERIAL_PRIVATE_SENTINEL：旧正文不能由改稿自动扩张供给。'}))).material;
 const original='合成原始条件😀：只是考虑，还未决定。\n最多每周3小时，不接受周末，没有独立带项目经验。';
 const first=await ask(A.id,original,{materialIds:[material.id]}),before=snapshot(),beforeCalls=calls;
 const detail=await req('GET',`/selves/${A.id}/records/${first.speech.id}`);
 eq(detail.revision?.version,1,'A saved reply exposes its original owner input separately from the AI draft');
 eq(detail.revision.targets,[{eventId:first.speech.id,text:first.speech.text,hash:hash(first.speech.text)}]);
 eq(detail.revision.ownerInputs,[{eventId:first.user.id,hash:hash(original),spans:[{start:0,end:original.length,text:original}]}]);
 eq(detail.revision.priorTargets,undefined);eq(snapshot(),before,'Opening revision provenance remains read-only');eq(calls,beforeCalls);
 ok(!JSON.stringify(detail.revision).includes('MATERIAL_PRIVATE_SENTINEL'),'Revision basis does not auto-expand prior source material bodies');
 const instruction='保留原条件。\n\n'+wrapper(first.speech)+'\n\n只改得热情一点，40字以内。';
 reply='合成第二稿：仍然只是考虑，最多每周3小时，不接受周末，没有独立带项目经验。';const second=await ask(A.id,instruction);
 const secondDetail=await req('GET',`/selves/${A.id}/records/${second.speech.id}`),basis=secondDetail.revision;
 eq(basis.targets[0].eventId,second.speech.id);eq(basis.priorTargets,[{eventId:first.speech.id,text:first.speech.text,hash:hash(first.speech.text)}]);
 eq(basis.ownerInputs.map(x=>x.eventId),[first.user.id,second.user.id],'Original instructions precede later revision instructions');
 const later=basis.ownerInputs[1];eq(later.hash,hash(instruction));eq(later.spans.map(span=>span.text).join(''),'保留原条件。\n\n\n\n只改得热情一点，40字以内。');
 for(const span of later.spans)eq(instruction.slice(span.start,span.end),span.text,'Offsets use the exact UTF-16 original user message');
 ok(!later.spans.some(span=>span.text.includes(first.speech.text)),'Quoted AI text is not laundered into owner instructions');
 const resolver=await import(pathToFileURL(h.dir+'/workspace-index.mjs').href);
 const meta=()=>h.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(h.owner).first();
 const resolve=(text,selfId=A.id,inputEvent)=>meta().then(m=>resolver.resolveRevisionContext({db:h.db,owner:h.owner},m,selfId,text,inputEvent));
 eq(await resolve('普通新问题，没有指定改稿'),undefined);
 const insert=h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,1,?,?,?,?,?,?)');
 for(let n=0;n<24;n++){const event={id:'a7-gap-'+n,selfId:A.id,type:'user',text:'合成无关记录'+n,createdAt:`2099-01-01T00:00:${String(n).padStart(2,'0')}.000Z`,fictional:false};insert.run(h.owner,'event',event.id,A.id,1,event.createdAt,JSON.stringify(event));}
 const requestText='新的修改要求。\n\n'+wrapper(second.speech)+'\n只改语气，不改变条件。',prepared=await resolve(requestText);
 eq(prepared.ownerInputs.map(x=>x.eventId),[first.user.id,second.user.id]);eq(prepared.ownerInputs[0].spans[0].text,original,'An explicitly selected draft retains original conditions outside the 18-event window');
 eq(prepared.requestSpans.map(span=>span.text).join(''),'新的修改要求。\n\n\n只改语气，不改变条件。');
 reply='合成第三稿：仍在考虑，最多每周3小时，不接受周末，没有独立带项目经验。';const third=await ask(A.id,wrapper(second.speech));
 const noNewInstruction=await resolve(wrapper(third.speech));
 eq(noNewInstruction.ownerInputs.map(item=>item.eventId),[first.user.id,second.user.id],'A wrapper-only input is not counted as an additional supplied owner expression');
 const overlapping=await resolve(wrapper(third.speech)+'\n\n'+wrapper(second.speech));
 eq(overlapping.ownerInputs.map(item=>item.eventId),[first.user.id,second.user.id]);
 eq(overlapping.priorTargets.map(item=>item.eventId),[second.speech.id,first.speech.id],'Direct prior targets are retained even when one selected root is another selected root ancestor');
 await assert.rejects(()=>resolve(wrapper(first.speech),B.id),e=>e.code==='continuation_changed');checks++;
 await assert.rejects(()=>resolve(wrapper({...first.speech,text:first.speech.text+'篡改'})),e=>e.code==='continuation_changed');checks++;
 await assert.rejects(()=>resolve(instruction,A.id,{...second.user,sourceIds:[]}),e=>e.code==='continuation_changed');checks++;
 await req('GET',`/selves/${A.id}/records/${first.speech.id}`,undefined,404,{owner:'a7-other-owner'});
 const exportData=await req('GET','/export'),stored=exportData.data.runs.find(r=>r.id===first.run.id);
 const update=h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='run' AND id=?");
 const missingInput={...stored};delete missingInput._inputEventId;update.run(JSON.stringify(missingInput),h.owner,stored.id);
 const old=await req('GET',`/selves/${A.id}/records/${first.speech.id}`);eq(old.event.text,first.speech.text);eq(old.record.canContinue,false);eq(old.record.readOnly,true);eq(old.revision,undefined);
 await assert.rejects(()=>resolve(wrapper(first.speech)),e=>e.code==='continuation_changed');checks++;
 update.run(JSON.stringify(stored),h.owner,stored.id);
 // Corrupted cyclic lineage cannot recursively supply its own AI output.
 const userUpdate=h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='event' AND id=?");
 const cycleText=wrapper(second.speech),cycleUser={...first.user,text:cycleText,sourceIds:[second.speech.id]},cycleRun={...stored,input:cycleText};
 userUpdate.run(JSON.stringify(cycleUser),h.owner,cycleUser.id);update.run(JSON.stringify(cycleRun),h.owner,stored.id);
 await assert.rejects(()=>resolve(wrapper(second.speech)),e=>e.code==='continuation_changed');checks++;
 userUpdate.run(JSON.stringify(first.user),h.owner,first.user.id);update.run(JSON.stringify(stored),h.owner,stored.id);
 // Four independent valid saved drafts would return more than 18k text. The
 // resolver rejects the complete selection instead of dropping a source.
 const broad=[];
 for(let n=0;n<4;n++){
  const input={...first.user,id:'size-owner-'+n,runId:'size-run-'+n,text:'合'.repeat(4000),sourceIds:[]};
  const speech={...first.speech,id:'size-speech-'+n,runId:input.runId,text:'稿'.repeat(600),sourceIds:[input.id]};
  const run={...stored,id:input.runId,input:input.text,operationId:'size-operation-'+n,_inputEventId:input.id,beats:[{...stored.beats[0],line:speech.text,sourceIds:[]}]};
  for(const [kind,value]of [['event',input],['event',speech],['run',run]])insert.run(h.owner,kind,value.id,A.id,value.version??1,value.createdAt,JSON.stringify(value));
  broad.push(speech);
 }
 await assert.rejects(()=>resolve(broad.map(wrapper).join('\n\n')),e=>e.code==='revision_context_limit');checks++;
 await req('PATCH',`/materials/${material.id}`,mutation({baseVersion:material.version,attached:false}));
 await assert.rejects(()=>resolve(wrapper(second.speech)),e=>e.code==='continuation_changed');checks++;
 const revoked=await req('GET',`/selves/${A.id}/records/${second.speech.id}`);eq(revoked.event.text,second.speech.text);eq(revoked.record.canContinue,false);eq(revoked.revision,undefined);
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP and isolated SQLite; revision provenance resolves exact original user spans beyond recent history and separates quoted AI text'}));
}finally{h.cleanup();}
