import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createUnifiedHost} from '../b34/unified-host.mjs';

// Node does not transform Vite's lazy raw imports. Use the exact same release files and preserve both pins.
const source=await import('../../lib/server/unified/ref-catalog-source.ts');
const directory=new URL('../../lib/server/unified/ref-catalog-payload/',import.meta.url);
const manifestText=readFileSync(new URL('manifest.json',directory),'utf8');
const manifest=JSON.parse(manifestText);
let badChunk=-1;
globalThis.refCatalogTest={
 ...source,readCatalogManifestText:async()=>manifestText,
 readCatalogChunk:async seq=>{
  const bytes=Buffer.from(readFileSync(new URL(`chunks/catalog-${String(seq).padStart(4,'0')}.json.gz.b64`,directory),'utf8'),'base64');
  if(seq===badChunk)bytes[bytes.length-1]^=1;
  return bytes;
 },
};
const stub=`const s=globalThis.refCatalogTest;export const {CATALOG_MANIFEST_SHA,CATALOG_SOURCE_SHA,readCatalogManifestText,readCatalogChunk}=s;`;
registerHooks({resolve(s,context,next){
 if(s==='./ref-catalog-source'&&context.parentURL?.endsWith('/ref-catalog.ts'))return {url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true};
 return next(s,context);
}});

let checks=0;
const eq=(actual,expected,message)=>{assert.deepEqual(actual,expected,message);checks++;};
const ok=(condition,message)=>{assert.ok(condition,message);checks++;};
const h=await createUnifiedHost();
h.state.env={REF_LIBRARY_OPERATORS:'owner-a,owner-c'};
const A={owner:'owner-a'},B={owner:'owner-b'},C={owner:'owner-c'};
const base='/ref/catalog-imports';
const snapshot=JSON.parse(readFileSync(new URL('../../lib/server/review-reference-snapshot.json',import.meta.url),'utf8'));
const seedId='owner-review-reference-'+snapshot.version;
const stamp='2026-11-17T00:00:00.000Z';
h.sql.prepare("INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report) VALUES(?,?,?,'owner-review-snapshot','finished',?,?,'{}')")
 .run(seedId,'验收样本',snapshot.version,stamp,stamp);
const seed=h.sql.prepare(`INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES(?,?,?,?,'active',?,?,?,?,?,?,?)`);
for(const r of snapshot.rows)seed.run(r.kind,r.id,r.rev,r.hash,seedId,seedId,r.search,r.facets,r.data,r.created_at,r.updated_at);
const initial=h.sql.prepare('SELECT * FROM ref_items ORDER BY kind,id,rev').all();
const live=()=>h.sql.prepare('SELECT COUNT(*) n FROM ref_items').get().n;
const active=()=>h.sql.prepare("SELECT COUNT(*) n FROM ref_items WHERE state='active'").get().n;
eq(initial.length,33,'real v6 seed contains exactly 33 originals');
const primary={owner:'opaque-runtime-a',accountEmail:'redacted@example.com'};
const secondary={owner:'opaque-runtime-b',accountEmail:'redacted@example.com'};
const emailOps={REF_LIBRARY_OPERATORS:'redacted@example.com',ISLAND_ALLOWED_ACCOUNTS:'redacted@example.com, opaque-runtime-a'};
const emailFallback={REF_LIBRARY_OPERATORS:'',ISLAND_ALLOWED_ACCOUNTS:'redacted@example.com; redacted@example.com'};
eq((await h.ok('GET','/ref/stats',undefined,{...primary,env:emailOps})).canImport,true,'explicit operator email matches the trusted email case-insensitively');
eq((await h.http('GET',base,undefined,{...primary,env:emailFallback})).status,200,'the first allow-list email can be the default operator');
eq((await h.http('GET',base,undefined,{...secondary,env:emailOps})).status,403,'a different trusted email cannot access imports');
eq((await h.http('GET',base,undefined,{...secondary,env:emailFallback})).status,403,'the second allow-list entry remains a reader');
eq((await h.http('GET',base,undefined,{...primary,env:emailOps,demo:true})).status,403,'even an email-matched operator cannot import from the sample space');
eq((await h.http('GET',base,undefined,{owner:'redacted@example.com',env:emailOps})).status,403,'an email-shaped account ID does not match a trusted email entry');
eq((await h.http('GET',base,undefined,{...secondary,env:emailOps,headers:{'oai-authenticated-user-email':'redacted@example.com'}})).status,403,'the unified handler relies on the trusted identity supplied by its caller');
eq((await h.http('GET',base,undefined,{owner:'OWNER-A'})).status,403,'opaque account IDs stay case-sensitive');
eq((await h.http('GET',base,undefined,B)).status,403,'unlisted operator cannot list');
eq((await h.http('POST',base,undefined,{...A,demo:true})).status,403,'the sample space cannot start a shared import');
const [first,twin]=await Promise.all([h.ok('POST',base,undefined,A),h.ok('POST',base,undefined,A)]);
const stagePath=id=>`${base}/${id}`;
const firstPath=stagePath(first.batch.id);
const part=(path,seq)=>`${path}/chunks/${seq}/bundled`;
eq(first.batch.id,twin.batch.id,'simultaneous starts reuse the operator’s batch');
eq(first.batch.sourceSha256,source.CATALOG_SOURCE_SHA,'batch stores the source projection fingerprint');
eq((await h.http('GET',firstPath,undefined,C)).status,404,'a different allowed operator cannot see this batch');
eq((await h.ok('GET',base,undefined,C)).batches,[],'listing is also private to the batch operator');
eq((await h.http('POST',part(firstPath,0),undefined,C)).status,404,'another operator cannot append');
eq((await h.http('POST','/ref/imports',{label:'legacy'},A)).body.error.code,'STATE_CONFLICT','a legacy importer cannot start during staging');
badChunk=0;
eq((await h.http('POST',part(firstPath,0),undefined,A)).body.error.code,'STATE_CONFLICT','a corrupted gzip is refused');
badChunk=-1;
eq((await h.ok('GET',firstPath,undefined,A)).batch.received,[],'no receipt for invalid content');
const [one,again]=await Promise.all([h.ok('POST',part(firstPath,0),undefined,A),h.ok('POST',part(firstPath,0),undefined,A)]);
eq([one.replayed,again.replayed].sort(),[false,true],'simultaneous appends are idempotent');
eq([live(),active(),h.sql.prepare('SELECT COUNT(*) n FROM ref_catalog_stage').get().n],[33,33,80],'a staged part is invisible to live routes');
eq((await h.http('POST',firstPath+'/preview',undefined,A)).body.error.code,'STATE_CONFLICT','incomplete staging cannot be previewed');
eq((await h.ok('POST',firstPath+'/cancel',undefined,A)).batch.state,'canceled','cancel closes only the private staging batch');
eq(h.sql.prepare('SELECT COUNT(*) n FROM ref_catalog_stage WHERE import_id=?').get(first.batch.id).n,0,'cancellation discards its unpublished row bytes and retains receipts');
eq((await h.http('POST',part(firstPath,1),undefined,A)).body.error.code,'STATE_CONFLICT','closed batches cannot stage more');
eq(h.sql.prepare('SELECT * FROM ref_items ORDER BY kind,id,rev').all(),initial,'cancellation leaves each original row exact');

const {batch}=await h.ok('POST',base,undefined,A),path=stagePath(batch.id);
ok(batch.id!==first.batch.id,'the owner can retry a canceled operation as a new batch');
for(const {seq} of manifest.chunks)await h.ok('POST',part(path,seq),undefined,A);
eq([live(),(await h.ok('GET',path,undefined,A)).batch.received.length],[33,91],'all 7,266 revisions remain private until publish');
const empty=await h.http('POST',path+'/publish',{previewHash:'f'.repeat(64)},A);
eq(empty.body.error.code,'STATE_CONFLICT','publication requires a preview for this batch');

const original=initial[0];
const modify=h.sql.prepare('UPDATE ref_items SET updated_at=? WHERE kind=? AND id=? AND rev=?');
modify.run('2000-01-01T00:00:00.000Z',original.kind,original.id,original.rev);
const conflict=await h.ok('POST',path+'/preview',undefined,A);
eq([conflict.preview.token,conflict.preview.conflicts[0].kind],[null,'baseline'],'an existing revision mismatch invalidates preview');
modify.run(original.updated_at,original.kind,original.id,original.rev);
const ready=await h.ok('POST',path+'/preview',undefined,A);
eq([ready.batch.state,ready.preview.added,ready.preview.exact,ready.preview.conflicts],['ready',manifest.counts.records-33,33,[]],'full snapshot checks against the exact existing seed');
const payload={previewHash:ready.preview.token};
modify.run('2000-01-01T00:00:00.000Z',original.kind,original.id,original.rev);
eq((await h.http('POST',path+'/publish',payload,A)).body.error.code,'STATE_CONFLICT','publication repeats the baseline check inside the transaction');
modify.run(original.updated_at,original.kind,original.id,original.rev);

h.faults.beforeBatch=statements=>{
 if(statements.some(s=>s.q.includes("SET state='published'")))statements.push(h.db.prepare('SELECT no_such_publish_function()'));
};
eq((await h.http('POST',path+'/publish',payload,A)).status,409,'the publish batch reports an injected write failure');
eq([live(),(await h.ok('GET',path,undefined,A)).batch.state],[33,'ready'],'a failure after the live-copy statements rolls back everything');
h.faults.beforeBatch=null;
const [published,replayed]=await Promise.all([h.ok('POST',path+'/publish',payload,A),h.ok('POST',path+'/publish',payload,A)]);
eq([published.replayed,replayed.replayed].sort(),[false,true],'repeated publication applies only once');
eq([live(),active(),published.batch.added],[manifest.counts.records,manifest.counts.states.active,manifest.counts.records-33],'complete catalogue appears after the atomic transition');
eq(initial.map(r=>h.sql.prepare('SELECT * FROM ref_items WHERE kind=? AND id=? AND rev=?').get(r.kind,r.id,r.rev)),initial,'publication preserves the 33 baseline rows byte-for-byte');
const alias=h.sql.prepare("SELECT kind,id,rev,data FROM ref_items WHERE state='alias' LIMIT 1").get();
eq((await h.ok('GET',`/ref/items/${alias.kind}/${alias.id}`,undefined,B)).mergedInto,JSON.parse(alias.data).mergedInto,'the original alias resolves to the authored target');
const school=h.sql.prepare("SELECT id,rev,data FROM ref_items WHERE kind='jp_school' AND state='active' AND rev>1 LIMIT 1").get();
const prior=await h.ok('GET',`/ref/items/jp_school/${school.id}?rev=1`,undefined,B);
eq(prior.item.state,'superseded','the actual source history is preserved');
const roster=await h.ok('GET','/ref/coverage',undefined,B);
eq([roster.release.state,roster.release.labs,roster.release.faculty],['published',501,241],'an independently versioned roster supplement can coexist with the original publication');
const supplementary=roster.release.labs+roster.release.faculty+roster.release.supplements.reduce((sum,item)=>sum+item.labs+item.faculty,0);
eq(roster.release.supplements[0].faculty,266,'the second fixed roster supplement is independently counted');

h.sql.prepare('UPDATE ref_items SET seen_batch=? WHERE id=? AND kind=? AND rev=?').run('later-change',original.id,original.kind,original.rev);
eq((await h.http('POST',path+'/rollback',{confirm:true},A)).body.error.code,'STATE_CONFLICT','later catalogue revisions block rollback');
h.sql.prepare('UPDATE ref_items SET seen_batch=? WHERE id=? AND kind=? AND rev=?').run(original.seen_batch,original.id,original.kind,original.rev);
const back=await h.ok('POST',path+'/rollback',{confirm:true},A);
eq([back.batch.state,active(),live()],['rolled_back',33,manifest.counts.records+supplementary],'rollback retires additions while preserving every original and supplementary revision');
eq((await h.ok('GET','/ref/coverage',undefined,B)).release.supplements[0].state,'reverted','restoring the catalogue also withdraws the second fixed supplement');
eq((await h.ok('GET','/ref/coverage',undefined,B)).release.state,'reverted','restoring the base snapshot also withdraws its dependent roster without reinstalling it');
const rolledStats=await h.ok('GET','/ref/stats',undefined,B);
eq([rolledStats.skillBatch.id,rolledStats.skillBatch.label,rolledStats.counts.jp_school.active,rolledStats.counts.jp_lab.active,rolledStats.counts.jp_source.active],['ref-catalog-rollback-'+batch.id,'日本升学目录 · 回滚',7,19,7],'student stats identify the restoration rather than the prior publication');
eq((await h.ok('GET',`/ref/items/jp_school/${school.id}?rev=${school.rev}`,undefined,B)).item.data,JSON.parse(school.data),'published details remain available to existing plans via their specific revision');
eq((await h.ok('POST',path+'/rollback',{confirm:true},A)).replayed,true,'repeating rollback returns the stored result');
eq((await h.http('POST',base,undefined,A)).body.error.code,'STATE_CONFLICT','same snapshot cannot be republished after rollback');
h.cleanup();
console.log(JSON.stringify({passed:true,checks,sourceRows:manifest.counts.records,sourceChunks:manifest.chunks.length,productionWrites:0}));
