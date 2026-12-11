import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const {platformRoster,preparePlatformRows,platformSkillMarkdown}=await import('../../lib/server/unified/ref-platform-expansion.ts');
const {canonicalJson}=await import('../../lib/unified/ref-library.ts');
const sum=value=>createHash('sha256').update(value).digest('hex');
const manifestUrl=new URL('../../lib/server/unified/ref-catalog-payload/manifest.json',import.meta.url);
const manifest=JSON.parse(readFileSync(manifestUrl)),h=await createUnifiedHost();
const cols='kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at'.split(',');
const insert=h.sql.prepare('INSERT INTO ref_items('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')');
try{
 for(const part of manifest.chunks){
  const gz=Buffer.from(readFileSync(new URL(part.path+'.b64',manifestUrl),'utf8'),'base64'),raw=gunzipSync(gz);
  assert.equal(sum(gz),part.gzipSha256);assert.equal(sum(raw),part.sha256);
  for(const r of JSON.parse(raw))insert.run(...cols.map(k=>r[k]));
 }
 // Hold only this publication to materialize the exact v75 baseline, including its three retained increments.
 const id=platformRoster.version;
 h.sql.prepare("INSERT INTO ref_batches(id,label,operator,state,started_at) VALUES(?,'test-hold','fixture','reverted','0')").run(id);
 const stats75=await h.ok('GET','/ref/stats');
 const snapshot=()=>sum(JSON.stringify(h.sql.prepare('SELECT * FROM ref_items WHERE batch_id<>? ORDER BY kind,id,rev').all(id)));
 assert.deepEqual([stats75.catalogSkillCounts.school,stats75.catalogSkillCounts.lab,stats75.facultyCount,stats75.catalogSkillCounts.directory],[825,5872,665,105]);
 const old=snapshot();
 h.sql.prepare('DELETE FROM ref_batches WHERE id=?').run(id);
 const rows=await preparePlatformRows(platformRoster),labs=rows.filter(r=>r.kind==='jp_lab'),faculty=rows.filter(r=>r.kind==='jp_faculty');
 assert.ok(rows.length>0,'An empty publication cannot pass a release test');
 const [stats,coverage]=await Promise.all([h.ok('GET','/ref/stats'),h.ok('GET','/ref/coverage')]);
 const batch=h.sql.prepare('SELECT * FROM ref_batches WHERE id=?').get(id),report=JSON.parse(batch.report);
 assert.equal(batch.digest,sum(canonicalJson(platformRoster)));assert.equal(report.planned,rows.length);
 assert.deepEqual(report.skipped,[],JSON.stringify(report.skipped));assert.deepEqual(report.roster,{labs:labs.length,faculty:faculty.length});
 assert.deepEqual([stats.catalogSkillCounts.school,stats.catalogSkillCounts.lab,stats.facultyCount,stats.catalogSkillCounts.directory],[825,5872+labs.length,665+faculty.length,105]);
 const actual=h.sql.prepare('SELECT kind,id,rev,hash,data FROM ref_items WHERE batch_id=? ORDER BY id').all(id);
 const planned=new Map(rows.map(row=>[row.id,row]));assert.equal(actual.length,rows.length);
 for(const stored of actual){
  const p=planned.get(stored.id);assert.deepEqual([stored.kind,stored.rev,stored.hash,stored.data],[p.kind,1,p.hash,p.data]);assert.equal(sum(canonicalJson(JSON.parse(stored.data))),p.hash);
  assert.equal(sum(canonicalJson({...p.skill,sha256:''})),p.skill.sha256);assert.ok(platformSkillMarkdown(p).includes(p.skill.id));
 }
 for(const scope of platformRoster.scopes)for(const entry of scope.entries)for(const proof of entry.corroboration??[]){
  const row=planned.get(entry.refId),stored=JSON.parse(row.data);
  assert.ok(stored.affiliations.includes(proof.unit));
  assert.ok(row.skill.sources.some(s=>s.url===proof.sourceUrl));
  if(proof.detailUrl)assert.ok(row.skill.sources.some(s=>s.url===proof.detailUrl));
  if(proof.labName)assert.ok(row.skill.confirmed.some(s=>s.includes(proof.labName)));
  assert.equal(stored.eligibility,'pending');
 }
 for(const p of [labs[0],faculty[0]].filter(Boolean)){
  const detail=await h.ok('GET','/ref/items/'+p.kind+'/'+p.id+'?rev=1');assert.equal(detail.item.data.skill.sha256,p.skill.sha256);
  const search=await h.ok('GET','/ref/search?kind='+p.kind+'&q='+encodeURIComponent(p.id));assert.ok(search.items.some(r=>r.id===p.id));
 }
 await h.ok('GET','/ref/stats');assert.equal(snapshot(),old);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM ref_items WHERE batch_id=?').get(id).n,rows.length);
 const revertBody={releaseId:id,confirm:true},revert=(options)=>h.http('POST','/ref/coverage/revert',revertBody,options);
 const options={owner:'owner-a',env:{REF_LIBRARY_OPERATORS:'owner-a'}};
 assert.equal((await revert({...options,owner:'other-account'})).status,403);
 assert.equal((await revert({...options,demo:true})).status,403);
 assert.equal((await h.http('POST','/ref/coverage/revert',{releaseId:'unrelated',confirm:true},options)).status,400);
 assert.equal((await h.http('POST','/ref/coverage/revert',{releaseId:id,confirm:false},options)).status,400);
 const pin=faculty[0]??labs[0];
 if(pin.kind==='jp_faculty')await h.ok('PUT','/ref/faculty-shortlist/'+pin.id,{rev:1});
 const after=h.sql.prepare('SELECT * FROM ref_items WHERE kind=? AND id=?').get(pin.kind,pin.id);
 insert.run(...cols.map(k=>k==='rev'?2:k==='batch_id'?'independent-later-revision':after[k]));
 assert.equal((await revert(options)).status,409);
 h.sql.prepare('DELETE FROM ref_items WHERE kind=? AND id=? AND rev=2').run(pin.kind,pin.id);
 h.sql.prepare("INSERT INTO ref_batches(id,label,operator,state,started_at) VALUES('busy','writer','test','open','a')").run();
 assert.equal((await revert(options)).status,409);
 h.sql.prepare("UPDATE ref_batches SET state='reverted' WHERE id='busy'").run();
 for(let i=0;i<2;i++){
  const withdrawn=await h.ok('POST','/ref/coverage/revert',revertBody,options);
  assert.equal(withdrawn.release.state,'published');assert.equal(withdrawn.release.supplements.find(r=>r.id===id).state,'reverted');
 }
 assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM ref_items WHERE batch_id=? AND state='retired'").get(id).n,rows.length);
 assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM ref_items WHERE batch_id=? AND state='active'").get(id).n,0);
 const afterRevert=await h.ok('GET','/ref/stats');assert.deepEqual([afterRevert.catalogSkillCounts.lab,afterRevert.facultyCount],[5872,665]);assert.equal(snapshot(),old);
 const pinned=await h.ok('GET','/ref/items/'+pin.kind+'/'+pin.id+'?rev=1');assert.equal(pinned.item.state,'retired');assert.equal(pinned.item.data.skill.sha256,pin.skill.sha256);
 if(pin.kind==='jp_faculty')assert.equal((await h.ok('GET','/ref/faculty-shortlist')).items[0].item.state,'retired');
 console.log(JSON.stringify({total:rows.length,added:{labs:labs.length,faculty:faculty.length},liveLocalReplay:coverage.totals,retainedV75Revisions:h.sql.prepare('SELECT COUNT(*) n FROM ref_items WHERE batch_id<>?').get(id).n,retainedSha256:old,releaseSha256:batch.digest,productionWrites:0}));
}finally{h.cleanup();}
