import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let clock=Date.parse('2026-11-17T13:00:00.000Z');
const h=await createUnifiedHost({owner:'shortlist-owner',clock:{now:()=>clock}});
const path='/ref/faculty-shortlist';
let checks=0;
const eq=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const put=(id,rev=1,opt)=>h.ok('PUT',`${path}/${id}`,{rev},opt);
const remove=(id,opt)=>h.ok('DELETE',`${path}/${id}`,undefined,opt);
const get=(opt)=>h.ok('GET',path,undefined,opt);
const failure=async(method,id,body,opt)=>(await h.http(method,`${path}/${id}`,body,opt)).body.error?.code;
const seed=h.sql.prepare('INSERT INTO u_records(owner,kind,id,state,created_at,updated_at,data) VALUES(?,\'faculty_shortlist\',?,\'active\',?,?,?)');

try{
 const records=(await h.ok('GET','/ref/search?kind=jp_faculty&limit=3')).items;
 const [a,b,c]=records.sort((x,y)=>x.id.localeCompare(y.id));
 eq(await get(),{limit:50,items:[]},'the real authenticated shortlist starts empty');

 const [first,duplicate,other]=await Promise.all([put(a.id,a.rev),put(a.id,a.rev),put(b.id,b.rev)]);
 eq(first,duplicate,'concurrent copies of the same pin are idempotent');
 eq(other.entry.id,b.id,'the other concurrent tab receives its own record');
 const {kind,id,rev,state,updatedAt,data}=a;
 eq(first.entry.item,{kind,id,rev,state,updatedAt,data},'the response resolves the exact immutable faculty record');
 eq((await get()).items.map(x=>x.id),[a.id,b.id],'concurrent distinct inserts survive and equal timestamps use stable ids');
 clock+=1000;
 eq(await put(a.id,a.rev),first,'a later retry preserves the time of the first pin');
 await put(c.id,c.rev);
 eq((await get()).items.map(x=>x.id),[c.id,a.id,b.id],'latest additions are shown first');

 const secondAccount={owner:'another-account'};
 eq((await get(secondAccount)).items,[],'a second account cannot enumerate these pins');
 eq(await remove(a.id,secondAccount),{removedId:a.id},'a guessed id reveals nothing about a second account');
 eq((await get()).items.length,3,'a second account cannot unpin a saved faculty record');
 const demo={demo:true};
 eq((await get(demo)).items,[],'real-space pins do not leak into the sample space');
 await put(a.id,a.rev,demo);await remove(a.id);
 eq([ (await get()).items.length,(await get(demo)).items.length ],[2,1],'real deletion leaves the sample-space pin intact');
 eq(await remove(a.id),{removedId:a.id},'a repeated removal does not fail or disclose another space');
 eq(await failure('PUT',a.id,{rev:999999}),'NOT_FOUND','a nonexistent revision is never substituted with the latest');
 eq(await failure('PUT','jp-faculty-nonexistent',{rev:1}),'NOT_FOUND','a missing faculty identity cannot be pinned');
 eq(await failure('PUT',a.id,{rev:a.rev,note:'unsupported'}),'VALIDATION_FAILED','only the immutable revision is accepted');
 eq(await failure('PUT',a.id,{rev:'1'}),'VALIDATION_FAILED','a revision is numeric and must be selected explicitly');

 const stamp=new Date(clock).toISOString();
 seed.run(h.state.owner,a.id,stamp,stamp,JSON.stringify({rev:999999}));
 const missing=(await get()).items.find(x=>x.id===a.id);
 eq([missing.rev,missing.item],[999999,null],'an unavailable old edition remains identifiable and removable');
 eq(await failure('PUT',a.id,{rev:a.rev}),'VERSION_CONFLICT','a stale tab cannot repoint a pinned edition');
 await remove(a.id);
 eq((await put(a.id,a.rev)).entry.rev,a.rev,'explicit removal allows the user to choose the available edition');

 const crowded={owner:'shortlist-cap-account'};
 for(let i=0;i<49;i++)seed.run(crowded.owner,`jp-faculty-archived-${i}`,stamp,stamp,JSON.stringify({rev:1}));
 const racers=await Promise.all([a,b].map(x=>h.http('PUT',`${path}/${x.id}`,{rev:x.rev},crowded)));
 eq(racers.map(x=>x.status).sort(),[200,409],'one remaining slot has one winner during concurrent pin requests');
 eq((await get(crowded)).items.length,50,'the cap is held inside the database transaction');
 const winner=racers.find(x=>x.status===200).body.data.entry;
 eq((await put(winner.id,winner.rev,crowded)).entry,winner,'a replay remains available at full capacity');
 await remove('jp-faculty-archived-0',crowded);
 eq((await put(c.id,c.rev,crowded)).entry.id,c.id,'removal releases one slot');

 const exported=await h.ok('GET','/account/export');
 eq(exported.records.filter(x=>x.kind==='faculty_shortlist').length,3,'own shortlist refs are included in unified export');
 const target={owner:'shortlist-restore-account'};
 eq((await h.ok('POST','/account/import-preview',exported,target)).canImport,true,'the existing backup importer recognizes the new kind');
 await h.ok('POST','/account/import',{confirm:true,export:exported},target);
 eq(await get(target),await get(),'restoring the account preserves exact versions and timestamp order');
 const fullBackup=await h.ok('GET','/account/export',undefined,crowded);
 const overLimit={...fullBackup,records:[...fullBackup.records,{...fullBackup.records[0],id:'jp-faculty-archived-extra'}]};
 const fresh={owner:'shortlist-import-cap-account'};
 eq((await h.ok('POST','/account/import-preview',overLimit,fresh)).canImport,false,'an imported backup cannot contain over 50 shortlist records');
 const malformed={...exported,records:exported.records.map(x=>({...x,data:{rev:'1'}}))};
 eq((await h.ok('POST','/account/import-preview',malformed,fresh)).canImport,false,'an invalid revision cannot enter by backup import');

 const originalBatch=h.faults.beforeBatch;
 const competing=winner.id===a.id?b:a;
 h.faults.beforeBatch=async statements=>{
  if(statements.some(x=>x.q.includes("'account.import','lock'"))){
   h.faults.beforeBatch=originalBatch;
   await put(competing.id,competing.rev,fresh);
  }
 };
 eq((await h.http('POST','/account/import',{confirm:true,export:fullBackup},fresh)).status,409,'a pin acquired between empty check and import prevents an oversized restore');
 eq((await get(fresh)).items.map(x=>x.id),[competing.id],'failed restore does not erase another tab’s independently added pin');
 eq(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n,0,'shortlisting never starts model or outreach jobs');
 console.log(JSON.stringify({passed:true,checks,mode:'isolated no network'}));
}finally{h.cleanup();}
