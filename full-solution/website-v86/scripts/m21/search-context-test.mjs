// Actual reference data and request handlers in isolated SQLite. No production or network writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const h=await createUnifiedHost({owner:'m21-search-context'});
const {resolveUniversityQuery}=await import('../../lib/unified/university-search.ts');
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const base=new URL('../../lib/server/unified/ref-catalog-payload/',import.meta.url),manifest=JSON.parse(readFileSync(new URL('manifest.json',base)));
const insert=h.sql.prepare('INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
for(const part of manifest.chunks)for(const row of JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL(part.path+'.b64',base),'utf8'),'base64'))))insert.run(...['kind','id','rev','hash','state','batch_id','seen_batch','search','facets','data','created_at','updated_at'].map(k=>row[k]));
const schoolData=code=>JSON.parse(h.sql.prepare("SELECT data FROM ref_items WHERE kind='jp_school' AND id=? ORDER BY rev DESC LIMIT 1").get(code).data);
const niigata='F115110105046',information='F112310102538',sapporoMedical='F101210100081';
const expected=(code,origin)=>({code,name:schoolData(code).name,siteUrl:schoolData(code).site?.url??null,origin});
const search=(kind,q='',extra={})=>h.ok('GET','/ref/search?'+new URLSearchParams({kind,q,...extra}));
try{
 await h.ok('GET','/ref/stats');
 const fingerprint=()=>JSON.stringify(h.sql.prepare('SELECT kind,id,rev,hash,data,search,facets,state FROM ref_items ORDER BY kind,id,rev').all());
 const before=fingerprint();
 for(const kind of ['jp_school','jp_lab','jp_faculty'])for(const q of ['东京信息大学','東京情報大学','Tokyo University of Information Sciences']){
  const result=await search(kind,q);eq(result.schoolContext,expected(information,'query'),kind+' exposes the same original school identity for '+q);
  ok(result.items.every(x=>(kind==='jp_school'?x.id:x.data.schoolCode)===information),'context does not replace the actual school filter');
 }
 for(const kind of ['jp_school','jp_lab','jp_faculty']){
  const missing=await search(kind,'Tokyo University of Information Sciences impossible_material_zz');
  eq(missing.total,0,'missing topic stays a real zero-result search');eq(missing.items,[],'a context is never a fabricated result');
  eq(missing.schoolContext,expected(information,'query'),'zero results retain the recognized school identity');
  const conflict=await search(kind,'东京信息大学',{school:niigata});
  eq(conflict.total,0,'selected school and another named school still intersect');
  eq(conflict.schoolContext,expected(niigata,'filter'),'explicit school context remains visible when the query conflicts');
  const same=await search(kind,'新泻大学',{school:niigata});eq(same.schoolContext,expected(niigata,'filter'),'an explicit filter is not relabelled as a query guess');
 }
 const zeroFaculty=await search('jp_faculty','',{school:sapporoMedical});
 eq(zeroFaculty.total,0,'fixture school has no collected faculty');eq(zeroFaculty.schoolContext,expected(sapporoMedical,'filter'),'a school with no collected faculty is still a real school');
 const unknown=await search('jp_school','西西大学');eq(unknown.schoolContext,null,'an unidentified spoken university name is not guessed');
 eq((await search('jp_lab','',{school:'not-a-known-school'})).schoolContext,null,'unknown explicit school does not manufacture identity or a URL');
 const ambiguous=resolveUniversityQuery('Seisen University').schoolCodes;ok(ambiguous.length>1,'actual official English alias is ambiguous in the checked source');
 eq((await search('jp_school','Seisen University')).schoolContext,null,'ambiguous alias never silently chooses a school');
 eq((await search('jp_school','Seisen University',{school:ambiguous[0]})).schoolContext,expected(ambiguous[0],'filter'),'explicit choice resolves an otherwise ambiguous school context');
 eq((await search('jp_school')).schoolContext,null,'nationwide browsing has no fabricated school context');
 eq((await search('jp_source','',{school:information})).schoolContext,expected(information,'filter'),'the directory-source kind supports an explicit school context too');
 eq((await search('jp_source','Tokyo University of Information Sciences')).schoolContext,null,'source keyword search keeps its existing literal semantics');
 // The context adds exactly one bounded school read to otherwise empty searches, independent of page size.
 let prepared=0;const prepare=h.db.prepare;h.db.prepare=sql=>{prepared++;return prepare(sql);};
 for(const kind of ['jp_school','jp_lab','jp_faculty']){
  prepared=0;await search(kind,'impossible_material_zz');const plain=prepared;
  prepared=0;await search(kind,'Tokyo University of Information Sciences impossible_material_zz',{limit:'50'});
  eq(prepared,plain+1,'school context adds one bounded read, not per-result queries');
 }
 h.db.prepare=prepare;
 eq(fingerprint(),before,'all searches preserve exact source revisions, hashes, text, indexes and state');
 eq(h.sql.prepare('SELECT count(*) n FROM u_records').get().n,0,'searching creates no student work');
 eq(h.sql.prepare('SELECT count(*) n FROM u_jobs').get().n,0,'searching starts no model or network jobs');
 h.sql.prepare("UPDATE ref_items SET state='retired' WHERE kind='jp_school' AND id=?").run(information);
 for(const kind of ['jp_school','jp_lab','jp_faculty']){
  eq((await search(kind,'东京信息大学')).schoolContext,null,'retired school is not exposed as a current query context');
  eq((await search(kind,'',{school:information})).schoolContext,null,'retired school is not exposed as a current filter context');
 }
 console.log(JSON.stringify({passed:true,checks,realNetworkRequests:0,realProviderCalls:0,productionWrites:0}));
}finally{h.cleanup();}
