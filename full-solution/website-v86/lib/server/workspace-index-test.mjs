import assert from 'node:assert/strict';
import {createIslandHost} from '../../scripts/island-test-host.mjs';

let checks=0,providerCalls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},op=()=>crypto.randomUUID();
const owner='workspace-index-synthetic-owner',other='workspace-index-other-owner';
const caller=async body=>{providerCalls++;const c=JSON.parse(body.input[1].content);return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成成果：保留考虑，不把条件当成决定。检索针尖。',sourceIds:c.materials.filter(m=>m.bodyProvided).map(m=>m.id),segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:2,output_tokens:3,total_tokens:5}};};
const h=await createIslandHost({owner,caller});
async function req(method,path,body,status=200,who=owner){const r=await h.http(method,path,body,{owner:who}),v=await r.json();eq(r.status,status,path);return v;}
const mutation=x=>({generation:1,operationId:op(),...x});
const snapshot=()=>JSON.stringify({owners:h.sql.prepare('SELECT * FROM island_owners ORDER BY owner').all(),objects:h.sql.prepare('SELECT * FROM island_objects ORDER BY owner,generation,kind,id').all(),operations:h.sql.prepare('SELECT * FROM island_operations ORDER BY owner,generation,id').all(),quota:h.sql.prepare('SELECT * FROM island_quota ORDER BY owner,day').all()});
const search=(q,type='all',selfId)=>req('GET','/workspace-search?'+new URLSearchParams({q,type,...selfId?{selfId}:{}}));
async function ask(selfId,ids=[]){const w=await req('GET','/world'),s=w.selves.find(v=>v.id===selfId),r=(await req('POST','/runs',mutation({selfId,baseVersion:s.version,kind:'talk',text:'合成提问针尖：只是考虑，不作决定。',materialIds:ids}))).run;eq(r.status,'ready');await req('POST',`/runs/${r.id}/advance`,mutation({expectedIndex:0}));const events=(await req('GET','/world')).events.filter(e=>e.runId===r.id);return{run:r,user:events.find(e=>e.type==='user'),speech:events.find(e=>e.type==='speech')};}
function seed(kind,v,who=owner,generation=1){h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)').run(who,generation,kind,v.id,v.selfId??'',v.version??1,v.createdAt,JSON.stringify(v));}

try{
  const A=(await req('POST','/selves',mutation({name:'合成甲针尖',idea:'合成方向，不是真人经历。'}))).self,B=(await req('POST','/selves',mutation({name:'合成乙',idea:'B独立资料，不能混用。'}))).self,C=(await req('POST','/selves',mutation({name:'他人针尖',idea:'OTHER_OWNER_PRIVATE_SENTINEL'}),200,other)).self;
  let ma=(await req('POST','/materials',mutation({selfId:A.id,title:'合成针尖资料',text:'资料正文针尖；只是考虑。',notes:'说明针尖',attitude:'different'}))).material;
  await req('POST','/materials',mutation({selfId:B.id,title:'B独立针尖',text:'B内容仍属于本账户但不属于A。'}));
  await req('POST','/materials',mutation({selfId:C.id,title:'他人针尖',text:'OTHER_OWNER_PRIVATE_SENTINEL'}),200,other);
  const first=await ask(A.id,[ma.id]);
  let page=await search('针尖');eq(page.generation,1);eq(page.selfId,null);eq(page.ownerKey,(await req('GET','/world')).ownerKey);ok(page.items.some(v=>v.kind==='self'&&v.id===A.id));ok(page.items.some(v=>v.kind==='material'&&v.id===ma.id));ok(page.items.some(v=>v.kind==='message'&&v.id===first.user.id));ok(page.items.some(v=>v.kind==='result'&&v.id===first.speech.id));ok(!JSON.stringify(page).includes('OTHER_OWNER_PRIVATE_SENTINEL'));ok(!page.items.some(v=>v.selfId===C.id));ok(page.scopeNote.includes('没有联网'));
  page=await search('针尖','all',A.id);ok(page.items.every(v=>v.selfId===A.id));eq(page.selfId,A.id);
  for(const [type,kind]of[['selves','self'],['materials','material'],['results','result']]){const filtered=await search('针尖',type);ok(filtered.items.every(v=>v.kind===kind));}
  const messages=await search('针尖','messages');ok(messages.items.every(v=>['message','result'].includes(v.kind)));
  const detail=await req('GET',`/selves/${A.id}/records/${first.speech.id}`);eq(detail.event.text,first.speech.text);eq(detail.event.id,first.speech.id);eq(detail.event.sourceIds,first.speech.sourceIds);eq(detail.record.canContinue,true);eq(detail.record.readOnly,false);eq(detail.record.historical,false);eq(detail.selfId,A.id);
  const results=await req('GET',`/selves/${A.id}/results`);eq(results.items.length,1);eq(results.items[0].id,first.speech.id);eq(results.items[0].canContinue,true);
  const savedRun=(await req('GET','/export')).data.runs.find(v=>v.id===first.run.id);
  seed('run',{...savedRun,id:'seed-failed-run',status:'failed',operationId:'seed-failed-operation'});
  seed('event',{...first.speech,id:'seed-failed-reply',runId:'seed-failed-run'});seed('event',{...first.speech,id:'seed-orphan-reply',runId:'missing-run'});
  eq((await req('GET',`/selves/${A.id}/results`)).items.length,1,'failed and orphan speech are not real results');
  for(const id of ['seed-failed-reply','seed-orphan-reply']){const record=await req('GET',`/selves/${A.id}/records/${id}`);eq(record.record.kind,'message');eq(record.record.canContinue,false);eq(record.record.readOnly,true);eq(record.event.text,first.speech.text);}
  h.sql.prepare("DELETE FROM island_objects WHERE owner=? AND generation=1 AND id IN ('seed-failed-run','seed-failed-reply','seed-orphan-reply')").run(owner);
  const user=await req('GET',`/selves/${A.id}/records/${first.user.id}`);eq(user.record.kind,'message');eq(user.record.canContinue,false);eq(user.record.readOnly,true);
  const nonMessage=(await req('GET','/world')).events.find(e=>e.type==='action');ok(nonMessage);await req('GET',`/selves/${A.id}/records/${nonMessage.id}`,undefined,404);
  await req('GET',`/selves/${B.id}/records/${first.speech.id}`,undefined,404);await req('GET',`/selves/${A.id}/records/${first.speech.id}`,undefined,404,other);
  await req('GET',`/workspace-search?q=针尖&selfId=${A.id}`,undefined,404,other);await req('GET','/workspace-search?q=针尖',undefined,401,null);
  for(const path of ['/workspace-search?q=','/workspace-search?q=针尖&q=other','/workspace-search?q=a&owner=other','/workspace-search?q='+encodeURIComponent('a'.repeat(101)),'/workspace-search?q=a&type=private','/workspace-search?q=a&selfId=../owner','/workspace-search?q=a&cursor=broken'])eq((await req('GET',path,undefined,400)).error.code.startsWith('workspace_'),true);
  eq((await search("' OR 1=1 --")).items.length,0,'query is literal parameterized text');eq((await search('%')).items.length,0,'percent does not become SQL wildcard');

  // Material changes invalidate only continuation, not retained historical text.
  ma=(await req('PATCH','/materials/'+ma.id,mutation({baseVersion:ma.version,attached:false}))).material;
  let old=await req('GET',`/selves/${A.id}/records/${first.speech.id}`);eq(old.event.text,first.speech.text);eq(old.record.canContinue,false);ok(old.record.restriction.includes('仅供回看'));eq((await req('GET',`/selves/${A.id}/results`)).items[0].readOnly,true);
  const detached=(await search('针尖','materials',A.id)).items.find(v=>v.id===ma.id);ok(detached.restriction.includes('解除'));
  const materialDetail=await req('GET',`/selves/${A.id}/materials/${ma.id}`);eq(materialDetail.material.text,ma.text);eq(materialDetail.material.attached,false);eq(materialDetail.selfId,A.id);eq(materialDetail.generation,1);await req('GET',`/selves/${B.id}/materials/${ma.id}`,undefined,404);await req('GET',`/selves/${A.id}/materials/${ma.id}`,undefined,404,other);await req('GET',`/selves/${A.id}/materials/${ma.id}`,undefined,401,null);await req('GET',`/selves/${A.id}/materials/${ma.id}?override=owner`,undefined,400);
  ma=(await req('PATCH','/materials/'+ma.id,mutation({baseVersion:ma.version,attached:true}))).material;eq((await req('GET',`/selves/${A.id}/records/${first.speech.id}`)).record.canContinue,false,'reattach does not silently rebind historical material version');
  const second=await ask(A.id,[]),memory=(await req('POST','/memories',mutation({selfId:A.id,sourceEventId:second.user.id,text:'合成正在考虑，不是决定',subject:'self',kind:'consideration'}))).memory;
  const third=await ask(A.id,[]);eq((await req('GET',`/selves/${A.id}/records/${third.speech.id}`)).record.canContinue,true);await req('PATCH','/memories/'+memory.id,mutation({baseVersion:memory.version,active:false}));eq((await req('GET',`/selves/${A.id}/records/${third.speech.id}`)).record.canContinue,false,'withdrawn source and derived result cannot revive');

  // The SQL index must find real older rows absent from the current /world window.
  for(let i=0;i<145;i++)seed('event',{id:'legacy-search-'+String(i).padStart(4,'0'),selfId:B.id,type:'user',text:'OLDER_针尖_'+i,createdAt:new Date(Date.UTC(2025,0,1,0,0,i)).toISOString(),fictional:true});
  ok(!(await req('GET','/world')).events.some(e=>e.id==='legacy-search-0000'));
  const allIds=new Set();let cursor=null,pages=0;
  do{const p=await req('GET','/workspace-search?'+new URLSearchParams({q:'OLDER_针尖',type:'messages',selfId:B.id,...cursor?{cursor}:{}}));pages++;ok(p.items.length<=20);for(const row of p.items){ok(!allIds.has(row.id),'cursor pages are disjoint');allIds.add(row.id);}cursor=p.nextCursor;eq(p.hasMore,Boolean(cursor));if(pages>12)throw Error('cursor did not terminate');}while(cursor);
  eq(allIds.size,145);ok(allIds.has('legacy-search-0000'));eq(pages,8);
  const firstPage=await search('OLDER_针尖','messages',B.id);ok(firstPage.nextCursor);await req('GET','/workspace-search?'+new URLSearchParams({q:'DIFFERENT',type:'messages',selfId:B.id,cursor:firstPage.nextCursor}),undefined,400);await req('GET','/workspace-search?'+new URLSearchParams({q:'OLDER_针尖',type:'messages',selfId:B.id,cursor:firstPage.nextCursor}),undefined,404,other);

  // Old profile epoch retains original words but never gains current authority.
  const profile=(await req('POST','/profiles',mutation({label:'合成原始身份',roles:['学生'],stage:'考虑中',region:'',interests:[],strengths:[],constraints:[],about:'合成资料',communication:'natural',documents:[]}))).profile;
  const currentA=(await req('GET','/world')).selves.find(s=>s.id===A.id);
  const workspace=(await req('POST','/workspaces',mutation({existingSelfId:A.id,baseSelfVersion:currentA.version,profileId:profile.id,profileVersion:profile.version,name:A.name,idea:A.idea,purpose:'合成方向',situationTags:[],situationText:'只是考虑',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation'],customSkills:[],place:A.place,color:A.color}))).workspace;
  const missingEpoch={...first.speech};delete missingEpoch.profileContextVersion;h.sql.prepare("UPDATE island_objects SET data=? WHERE owner=? AND generation=1 AND kind='event' AND id=?").run(JSON.stringify(missingEpoch),owner,missingEpoch.id);
  old=await req('GET',`/selves/${A.id}/records/${first.speech.id}`);eq(old.record.historical,true);eq(old.record.canContinue,false);eq(old.event.text,first.speech.text);
  const own=(await req('GET','/world')).selves.find(v=>v.id===B.id),trashed=(await req('POST',`/selves/${B.id}/trash`,mutation({baseVersion:own.version}))).self;
  eq((await search('OLDER_针尖')).items.length,0,'trashed self is not global-search discoverable');await req('GET',`/selves/${B.id}/results`,undefined,410);await req('GET',`/selves/${B.id}/records/legacy-search-0000`,undefined,410);await req('GET',`/selves/${B.id}/materials/${ma.id}`,undefined,410);
  await req('GET',`/selves/${A.id}/results?q=override`,undefined,400);await req('GET',`/selves/${A.id}/records/${first.speech.id}?owner=other`,undefined,400);
  // A legitimate concurrent writer is detected before a reading result is returned.
  const actualPrepare=h.db.prepare;let injected=false;h.db.prepare=query=>{const stmt=actualPrepare(query);if(!query.startsWith('SELECT i.kind'))return stmt;return{...stmt,bind(...args){const bound=stmt.bind(...args);return{first:bound.first.bind(bound),run:bound.run.bind(bound),all:async()=>{const value=await bound.all();if(!injected){injected=true;const w=await req('GET','/world'),ws=w.workspaces.find(v=>v.selfId===A.id),actor=w.selves.find(v=>v.id===A.id);const {id,selfId,version,createdAt,updatedAt,profileSnapshot,profileContextVersion,...fields}=ws;await req('PATCH',`/workspaces/${ws.id}`,mutation({...fields,baseVersion:ws.version,baseSelfVersion:actor.version,purpose:'并发更新的合成方向'}));}return value;}};}};};
  const raced=await req('GET','/workspace-search?q=针尖',undefined,409);eq(raced.error.code,'workspace_index_changed');eq(injected,true);h.db.prepare=actualPrepare;
  // Read endpoints must remain SELECT-only, reserve no quota and initialize no owner.
  const before=snapshot(),callsBefore=providerCalls;let writes=0;h.faults.beforeRun=query=>{if(!/^SELECT\b/.test(query))writes++;};
  await search('针尖');await req('GET',`/selves/${A.id}/materials/${ma.id}`);await req('GET',`/selves/${A.id}/results`);await req('GET',`/selves/${A.id}/records/${first.speech.id}`);const unseen=await req('GET','/workspace-search?q=针尖',undefined,200,'previously-unseen-owner');eq(unseen.items,[]);await req('GET',`/selves/${A.id}/results`,undefined,404,'previously-unseen-owner');
  h.faults.beforeRun=null;eq(writes,0);eq(snapshot(),before);eq(providerCalls,callsBefore);eq(h.sql.prepare('SELECT owner FROM island_owners WHERE owner=?').get('previously-unseen-owner'),undefined);
  console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:providerCalls,realProviderCalls:0,productionWrites:0,readQueriesReserveQuota:false,scope:'Actual HTTP handlers and isolated SQLite with synthetic owners/provider and seeded older saved rows; not production or model-semantic evidence.'}));
}finally{h.faults.beforeRun=null;h.cleanup();}
