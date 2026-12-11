import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0,calls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=extra=>({generation:1,operationId:crypto.randomUUID(),...extra});
const h=await createIslandHost({owner:'a8-search-lifecycle-synthetic',caller:async body=>{calls++;const c=JSON.parse(body.input[1].content);return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成第'+calls+'稿：仅考虑申请，不接受周末。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
async function yes(method,path,body){const r=await h.http(method,path,body),data=await r.json();eq(r.status,200,JSON.stringify(data.error));return data;}
const path=(s,m='')=>'/selves/'+s+'/manuscripts'+(m?'/'+m:'');
try{
 const a=(await yes('POST','/selves',op({name:'合成稿件分身',idea:'合成用途，不是真人'}))).self;
 let actor=a;const events=[];
 for(let i=0;i<3;i++){
  const run=(await yes('POST','/runs',op({selfId:a.id,baseVersion:actor.version,kind:'talk',text:'合成改写'+i,materialIds:[],capabilityPolicy:'none'}))).run;
  await yes('POST','/runs/'+run.id+'/advance',op({expectedIndex:0}));
  const world=await yes('GET','/world');actor=world.selves.find(s=>s.id===a.id);events.push(world.events.find(e=>e.type==='speech'&&e.runId===run.id));
 }
 const initialCalls=calls;
 let m=(await yes('POST',path(a.id),op({eventId:events[0].id,title:'合成求职介绍',designation:'kept'}))).manuscript;
 m=(await yes('POST',path(a.id,m.id)+'/revisions',op({baseVersion:m.version,eventId:events[1].id,designation:'final'}))).manuscript;
 const chosen=m.revisions[1];
 m=(await yes('POST',path(a.id,m.id)+'/revisions',op({baseVersion:m.version,eventId:events[2].id,designation:'kept'}))).manuscript;
 m=(await yes('POST',path(a.id,m.id)+'/restore',op({baseVersion:m.version,revisionId:chosen.id}))).manuscript;
 eq(m.revisions.length,4);eq(m.revisions[3].restoredFromRevisionId,chosen.id);eq(m.revisions[3].designation,'final');
 for(const type of ['all','manuscripts']){
  const found=await yes('GET','/workspace-search?q='+encodeURIComponent('合成求职')+'&type='+type);
  const item=found.items.find(x=>x.kind==='manuscript');ok(item);eq(item.id,m.id);eq(item.sourceEventId,events[1].id);eq(item.designation,'final');eq(item.revisionCount,4);eq(item.currentRevisionId,m.currentRevisionId);
 }
 const list=await yes('GET',path(a.id));eq(list.items.length,1);eq(list.items[0].snippet,events[1].text);
 const detail=await yes('GET',path(a.id,m.id));eq(detail.selectedRevisionId,m.currentRevisionId);eq(detail.source.event.text,events[1].text);
 const first=await yes('GET',path(a.id,m.id)+'?revisionId='+m.revisions[0].id);eq(first.source.event.text,events[0].text);eq(first.manuscript.currentRevisionId,m.currentRevisionId);
 eq(calls,initialCalls,'Naming, search, selection and restore do not invoke a model');
 const unrelated=(await yes('GET','/world'));eq(unrelated.events.filter(e=>e.type==='speech').length,3,'All original AI messages remain, no new generated message');eq(unrelated.memories.length,0);
 const preview=await yes('GET','/selves/'+a.id+'/deletion');eq(preview.counts.manuscripts,1,'Deletion impact includes named draft');
 await yes('POST','/selves/'+a.id+'/trash',op({baseVersion:actor.version}));
 let r=await h.http('GET',path(a.id));eq(r.status,410);
 const trashed=(await yes('GET','/world')).trashedSelves.find(s=>s.id===a.id);
 await yes('POST','/selves/'+a.id+'/restore',op({baseVersion:trashed.version}));
 const returned=await yes('GET',path(a.id,m.id));eq(returned.source.record.canContinue,false,'Restoring a self does not revive old source permissions');eq(returned.source.event.text,events[1].text);
 actor=(await yes('GET','/world')).selves.find(s=>s.id===a.id);
 r=await h.http('POST',path(a.id,m.id)+'/restore',op({baseVersion:m.version,revisionId:chosen.id}),{headers:{'x-island-self-lifecycle':JSON.stringify({[a.id]:actor.lifecycleVersion})}});
 eq(r.status,409);eq((await r.json()).error.code,'manuscript_source_unavailable');eq(calls,initialCalls);
 await yes('POST','/selves/'+a.id+'/trash',op({baseVersion:actor.version}));
 actor=(await yes('GET','/world')).trashedSelves.find(s=>s.id===a.id);
 const deleted=await h.call('DELETE','/selves/'+a.id,op({baseVersion:actor.version,confirmName:actor.name}));ok(deleted);
 eq(h.sql.prepare("SELECT COUNT(*) AS n FROM island_objects WHERE owner=? AND kind='manuscript'").get(h.owner).n,0,'Permanent self purge removes its named draft rows');
 eq(h.sql.prepare("SELECT COUNT(*) AS n FROM island_objects WHERE owner=? AND kind='event'").get(h.owner).n,0,'Original messages are purged only with explicit self purge');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Actual HTTP/SQLite global search and lifecycle; no live semantic or real-device claim'}));
}finally{h.cleanup();}
