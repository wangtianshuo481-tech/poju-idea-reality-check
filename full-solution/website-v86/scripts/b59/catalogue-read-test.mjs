import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const {itemView}=await import('../../lib/server/unified/reflib.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const h=await createUnifiedHost();
const manifestURL=new URL('../../lib/server/unified/ref-catalog-payload/manifest.json',import.meta.url),manifest=JSON.parse(readFileSync(manifestURL));
const insert=h.sql.prepare('INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
for(const part of manifest.chunks)for(const row of JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL(part.path+'.b64',manifestURL),'utf8'),'base64'))))insert.run(...['kind','id','rev','hash','state','batch_id','seen_batch','search','facets','data','created_at','updated_at'].map(k=>row[k]));
await h.ok('GET','/ref/coverage');
let queries=0,queryLimit=Infinity;const prepare=h.db.prepare;h.db.prepare=q=>{const st=prepare(q),oldFirst=st.first.bind(st),oldAll=st.all.bind(st),oldRun=st.run.bind(st),bind=st.bind.bind(st);const guard=()=>{queries++;if(queries>queryLimit)throw Error('single-request database budget exceeded');};st.first=async()=>{guard();return oldFirst();};st.all=async()=>{guard();return oldAll();};st.run=async()=>{guard();return oldRun();};st.bind=(...v)=>{const b=bind(...v);for(const method of ['first','all','run']){const fn=b[method].bind(b);b[method]=async()=>{guard();return fn();};}return b;};return st;};
const call=async path=>{queries=0;queryLimit=12;const start=performance.now(),r=await h.ok('GET',path);console.log(path,queries+'queries',Math.round(performance.now()-start)+'ms');ok(queries<=12,'bounded database calls');return r;};
const stats=await call('/ref/stats');eq([stats.catalogSkillCounts.school,stats.catalogSkillCounts.lab,stats.facultyCount],[825,5872,665],'complete existing assets remain available');
const context={db:h.db,owner:'owner-a',account:'owner-a',demo:false,env:h.state.env,lang:'zh',requestId:'test-list'};
for(const [kind,filter] of [['jp_school','has=skill'],['jp_lab','lkind=lab&has=skill'],['jp_lab','lkind=directory']]){
 const expected=h.sql.prepare(`SELECT id FROM ref_items WHERE kind=? AND state='active' ${kind==='jp_school'?"AND facets LIKE '%|skill|%'":filter.includes('directory')?"AND facets LIKE '%|lkind:directory|%'":"AND facets LIKE '%|lkind:lab|%' AND facets LIKE '%|skill|%'"} ORDER BY id`).all(kind).map(x=>x.id),seen=[];
 for(let offset=0;offset<expected.length;offset+=50){queries=0;queryLimit=12;const r=await h.ok('GET',`/ref/search?kind=${kind}&${filter}&offset=${offset}&limit=50`);ok(queries<=8,'page read uses at most8 DB calls, including faculty counts and third guarded supplement');eq(r.total,expected.length,'filter total stable');eq([r.offset,r.limit],[offset,50],'range confirmed by response');seen.push(...r.items.map(x=>x.id));
  if(offset===0||offset===50||offset+50>=expected.length){for(const item of r.items.slice(0,3)){queryLimit=Infinity;const row=h.sql.prepare('SELECT * FROM ref_items WHERE kind=? AND id=? AND rev=?').get(item.kind,item.id,item.rev);const original=await itemView(context,{kind:row.kind,id:row.id,rev:row.rev,state:row.state,updatedAt:row.updated_at,facets:row.facets,data:JSON.parse(row.data)});eq(item,original,'batch view equals existing actual detail projection');}}
 }
 eq(seen,expected,'every actual catalogue page enumerated without duplicate or missing IDs');
}
queries=0;queryLimit=0;const failed=await h.http('GET','/ref/search?kind=jp_school');eq([failed.status,failed.body.error.code,failed.body.error.message],[503,'PROVIDER_UNAVAILABLE','目录暂时无法读取，请重试。'],'read failure is not a save conflict');
queryLimit=Infinity;queries=0;ok((await h.ok('GET','/ref/search?kind=jp_school&offset=20')).items.length===20,'read retry returns actual next page');
eq(h.sql.prepare('SELECT count(*) n FROM u_records').get().n,0,'catalogue reads create no student work');
h.cleanup();console.log(JSON.stringify({checks}));
