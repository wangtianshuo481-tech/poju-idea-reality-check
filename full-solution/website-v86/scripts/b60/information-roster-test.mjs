import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';import {createUnifiedHost} from '../b34/unified-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};const h=await createUnifiedHost();
const manifestURL=new URL('../../lib/server/unified/ref-catalog-payload/manifest.json',import.meta.url),manifest=JSON.parse(readFileSync(manifestURL));
const insert=h.sql.prepare('INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
for(const part of manifest.chunks)for(const row of JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL(part.path+'.b64',manifestURL),'utf8'),'base64'))))insert.run(...['kind','id','rev','hash','state','batch_id','seen_batch','search','facets','data','created_at','updated_at'].map(k=>row[k]));

const before=h.sql.prepare('SELECT kind,id,rev,data,hash,state FROM ref_items ORDER BY kind,id,rev').all();
const info=JSON.parse(readFileSync(new URL('../../lib/server/unified/ref-roster-information.json',import.meta.url)));
const [one,two]=await Promise.all([h.ok('GET','/ref/coverage'),h.ok('GET','/ref/coverage')]);
const receipt=one.release.supplements.find(x=>x.id===info.version);eq([receipt.labs,receipt.faculty,receipt.state],[11,71,'published'],'actual additions independently counted');
eq(h.sql.prepare('SELECT count(*) n FROM ref_items WHERE batch_id=?').get(info.version).n,82,'concurrent readers add only82checked identities');
for(const row of before)eq(h.sql.prepare('SELECT kind,id,rev,data,hash,state FROM ref_items WHERE kind=? AND id=? AND rev=?').get(row.kind,row.id,row.rev),row,'old exact revision unchanged');
for(const [code,labs,people] of [['F112310102538',9,45],['F101310100267',2,26]]){
 const detail=await h.ok('GET','/ref/coverage/'+code);eq([detail.school.labs,detail.school.faculty],[labs,people],'previous empty school has genuine sources');
 const result=await h.ok('GET','/ref/search?kind=jp_school&q='+code);eq([result.items[0].labCount,result.items[0].facultyCount],[labs,people],'school card links use actual same-school totals');
 const faculty=await h.ok('GET','/ref/search?kind=jp_faculty&school='+code+'&limit=50');eq(faculty.total,people,'same-school professor lookup contains checked names');
 ok(faculty.items.every(x=>x.data.authorship==='platform-curated'),'directory facts never pretend professor authorship');
 for(const scope of info.scopes.filter(x=>x.schoolCode===code))for(const entry of scope.entries){const kind=scope.kind==='lab'?'jp_lab':'jp_faculty';const view=await h.ok('GET','/ref/items/'+kind+'/'+entry.refId);eq(view.item.data.name,entry.name,'original named entity retained');}
}
eq(info.scopes.filter(x=>x.expected===null).length,2,'partial HIU lab scopes keep denominator unknown');eq(h.sql.prepare('SELECT count(*) n FROM u_jobs').get().n,0,'curated sources need no model job');h.cleanup();console.log(JSON.stringify({checks,added:82,productionWrites:0}));
