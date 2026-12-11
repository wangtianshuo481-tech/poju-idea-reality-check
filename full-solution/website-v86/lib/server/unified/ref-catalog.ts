// The bundled catalogue is additive. Normal queries cannot read staging tables, and one D1 transaction
// adds the checked snapshot to the 33 untouched seed rows. Existing revisions never get new content.
import {z} from 'zod';
import {addRoutes,parse} from './api';
import {at,sha256,uid,type Ctx} from './db';
import {isOperator} from './reflib';
import {uFail} from '../../unified/errors';
import {canonicalJson,REF_KINDS} from '../../unified/ref-library';
import {CATALOG_MANIFEST_SHA,CATALOG_SOURCE_SHA,readCatalogManifestText,readCatalogChunk} from './ref-catalog-source';
import {rosterReleaseIds} from './ref-roster';
import snapshot from '../review-reference-snapshot.json' with {type:'json'};

const hash=z.string().regex(/^[0-9a-f]{64}$/);
const key=z.string().regex(/^[\w-]{1,100}$/);
const count=z.number().int().nonnegative();
const state=z.enum(['active','alias','retired','superseded']);
const numericMap=z.record(z.string().max(40),count);
const identity={kind:z.enum(REF_KINDS),id:key,rev:count.min(1),hash};
const sourceBatch=z.object({id:key,label:z.string().max(250),digest:z.string().max(128).nullable(),state:z.literal('finished'),started_at:z.string().datetime(),finished_at:z.string().datetime(),report:z.string().max(500_000)}).strict();
const fragment=z.object({seq:count,path:z.string(),count:count.min(1).max(80),sha256:hash,gzipSha256:hash,bytes:count.min(1).max(500_000),gzipBytes:count.min(1).max(100_000)}).strict();
const catalogueCounts=z.object({records:count,states:numericMap,active:numericMap,skills:numericMap,labKinds:numericMap}).strict();
const manifestSchema=z.object({format:z.literal('poju-ref-catalog-v1'),sourceVersion:z.string().max(30),aggregateSha256:hash,
 baseline:z.object({batchId:key,rows:z.array(z.object(identity).strict()).min(1).max(150),counts:catalogueCounts}).strict(),
 counts:catalogueCounts,
 batches:z.array(sourceBatch).min(1).max(30),chunks:z.array(fragment).min(1).max(150),
}).strict();
const sourceRow=z.object({...identity,state,batch_id:key,seen_batch:key,search:z.string().max(120_000),facets:z.string().max(5000),data:z.string().max(175_000),created_at:z.string().datetime(),updated_at:z.string().datetime()}).strict();
type Manifest=z.infer<typeof manifestSchema>;
type BatchRow={id:string;manifest_sha:string;source_sha:string;manifest:string;state:'open'|'ready'|'published'|'canceled'|'rolled_back';started_at:string;preview_hash:string|null;published_at:string|null;finished_at:string|null;added:number|null};
type Conflict={kind:string;id:string;rev:number;reason:string};
const fields=['kind','id','rev','hash','state','batch_id','seen_batch','search','facets','data','created_at','updated_at'] as const;
const sameFields=['hash','state','search','facets','data','created_at','updated_at'];
const columns=fields.join(',');
const seedId=`owner-review-reference-${snapshot.version}`;
const liveStageKey='s.kind=r.kind AND s.id=r.id AND s.rev=r.rev';
const sameLive=sameFields.map(field=>`s.${field}=r.${field}`).join(' AND ');
const seedKeys=`SELECT json_extract(value,'$.kind') kind,json_extract(value,'$.id') id,json_extract(value,'$.rev') rev FROM json_each(?,'$.baseline.rows')`;
const noLegacyOpen=`NOT EXISTS(SELECT 1 FROM ref_batches WHERE state='open')`;
const noStagingOpen=`NOT EXISTS(SELECT 1 FROM ref_catalog_imports WHERE state IN ('open','ready'))`;

function operate(c:Ctx){if(c.demo||!isOperator(c))uFail('FORBIDDEN','只有运维账户可以操作目录导入。');}
function sameSource(row:BatchRow){if(row.manifest_sha!==CATALOG_MANIFEST_SHA)uFail('STATE_CONFLICT','当前目录源已更换，请取消旧批次后重新开始。');}
const readManifest=(text:string)=>parse(manifestSchema,JSON.parse(text),'目录清单格式无法验证。');
const digestBytes=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes))),b=>b.toString(16).padStart(2,'0')).join('');

async function approvedManifest(){
 const text=await readCatalogManifestText();
 if(await sha256(text)!==CATALOG_MANIFEST_SHA)uFail('STATE_CONFLICT','部署内的目录清单与核定指纹不符。');
 const m=readManifest(text);
 const index=(o:{kind:string;id:string;rev:number;hash:string})=>[o.kind,o.id,o.rev,o.hash].join(':');
 const seedSkills=Object.fromEntries(REF_KINDS.map(kind=>[kind,snapshot.rows.filter(r=>r.kind===kind&&Boolean(JSON.parse(r.data).skill)).length]).filter(([,n])=>n));
 const seedCounts={records:snapshot.rows.length,active:snapshot.counts,states:{active:snapshot.rows.length},skills:seedSkills,labKinds:{lab:snapshot.labCards,directory:snapshot.directories}};
 if(m.sourceVersion!==snapshot.version||m.baseline.batchId!==seedId||canonicalJson(m.baseline.rows.map(index).sort())!==canonicalJson(snapshot.rows.map(index).sort())
  ||canonicalJson(m.baseline.counts)!==canonicalJson(seedCounts)||m.chunks.some((part,i)=>part.seq!==i)
  ||m.chunks.reduce((sum,part)=>sum+part.count,0)!==m.counts.records
  ||await sha256(m.chunks.map(x=>`${x.seq}:${x.sha256}`).join('\n'))!==m.aggregateSha256)
  uFail('STATE_CONFLICT','部署内的目录基线或分块清单无法验证。');
 return text;
}

async function owned(c:Ctx,id:string){
 operate(c);
 const row=await c.db.prepare('SELECT * FROM ref_catalog_imports WHERE id=? AND operator=?').bind(id,c.account).first<BatchRow>();
 if(!row)uFail('NOT_FOUND','没有这批目录。');
 return row;
}

async function view(c:Ctx,row:BatchRow){
 const m=readManifest(row.manifest);
 const {results}=await c.db.prepare('SELECT seq FROM ref_catalog_chunks WHERE import_id=? ORDER BY seq').bind(row.id).all<{seq:number}>();
 return {id:row.id,state:row.state,manifestSha256:row.manifest_sha,sourceSha256:row.source_sha,sourceVersion:m.sourceVersion,startedAt:row.started_at,
  publishedAt:row.published_at,finishedAt:row.finished_at,counts:m.counts,chunksTotal:m.chunks.length,received:results.map(x=>x.seq),
  previewHash:row.preview_hash,added:row.added};
}

async function listImports(c:Ctx){
 operate(c);
 const {results}=await c.db.prepare('SELECT * FROM ref_catalog_imports WHERE operator=? ORDER BY started_at DESC LIMIT 10').bind(c.account).all<BatchRow>();
 return {approvedManifestSha256:CATALOG_MANIFEST_SHA,sourceSha256:CATALOG_SOURCE_SHA,batches:await Promise.all(results.map(row=>view(c,row)))};
}

async function start(c:Ctx){
 operate(c);
 const current=()=>c.db.prepare(`SELECT * FROM ref_catalog_imports WHERE operator=? AND manifest_sha=? AND state IN ('open','ready','published') ORDER BY started_at DESC LIMIT 1`).bind(c.account,CATALOG_MANIFEST_SHA).first<BatchRow>();
 const existing=await current();if(existing)return {batch:await view(c,existing)};
 if(await c.db.prepare(`SELECT 1 done FROM ref_catalog_imports WHERE manifest_sha=? AND state='rolled_back'`).bind(CATALOG_MANIFEST_SHA).first())
  uFail('STATE_CONFLICT','这份目录快照已回滚，需要另行核准后再发布。');
 const text=await approvedManifest(),id=uid();
 const result=await c.db.prepare(`INSERT INTO ref_catalog_imports(id,operator,manifest_sha,source_sha,manifest,state,started_at)
  SELECT ?,?,?,?,?,'open',? WHERE ${noLegacyOpen} AND ${noStagingOpen}
   AND NOT EXISTS(SELECT 1 FROM ref_catalog_imports WHERE manifest_sha=? AND state IN ('published','rolled_back'))`)
  .bind(id,c.account,CATALOG_MANIFEST_SHA,CATALOG_SOURCE_SHA,text,at(c),CATALOG_MANIFEST_SHA).run();
 const row=result.meta.changes?await owned(c,id):await current();
 if(!row)uFail('STATE_CONFLICT','另一批目录正在处理，请完成或取消后再开始。');
 return {batch:await view(c,row)};
}

async function stage(c:Ctx,id:string,part:string){
 const row=await owned(c,id);sameSource(row);
 const m=readManifest(row.manifest),seq=/^(0|[1-9]\d*)$/.test(part)?Number(part):-1,entry=m.chunks[seq];
 if(!entry)uFail('NOT_FOUND','没有这个目录分块。');
 const received=()=>c.db.prepare('SELECT sha256 FROM ref_catalog_chunks WHERE import_id=? AND seq=?').bind(id,seq).first<{sha256:string}>();
 const replay=async()=>({batch:await view(c,await owned(c,id)),replayed:true});
 if(row.state==='canceled'||row.state==='rolled_back')uFail('STATE_CONFLICT','这批目录已关闭，不能再添加分块。');
 const existing=await received();
 if(existing?.sha256===entry.sha256)return replay();
 if(existing||row.state!=='open')uFail('STATE_CONFLICT','这批目录当前不能添加这个分块。');

 const gzip=await readCatalogChunk(seq);
 if(gzip.length!==entry.gzipBytes||await digestBytes(gzip)!==entry.gzipSha256)uFail('STATE_CONFLICT','压缩目录分块与核定指纹不符。');
 const decoded=await new Response(new Blob([new Uint8Array(gzip)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const text=new TextDecoder('utf-8',{fatal:true}).decode(decoded);
 if(decoded.byteLength!==entry.bytes||await sha256(text)!==entry.sha256)uFail('STATE_CONFLICT','目录分块与核定指纹不符。');
 const rows=parse(z.array(sourceRow).length(entry.count),JSON.parse(text),'目录分块字段无法验证。');
 const origins=new Set(m.batches.map(b=>b.id));
 for(const item of rows){
  const data=JSON.parse(item.data);
  if(!data||typeof data!=='object'||Array.isArray(data)||await sha256(canonicalJson(data))!==item.hash||!origins.has(item.batch_id)||!origins.has(item.seen_batch))
   uFail('STATE_CONFLICT','目录条目的内容指纹或来源批次无法验证。');
 }
 const open=`EXISTS(SELECT 1 FROM ref_catalog_imports WHERE id=? AND operator=? AND state='open')`;
 const result=await c.db.batch([
  c.db.prepare(`INSERT INTO ref_catalog_stage(import_id,${columns})
   SELECT ?,${fields.map(f=>`json_extract(value,'$.${f}')`).join(',')} FROM json_each(?) WHERE ${open}
    AND NOT EXISTS(SELECT 1 FROM ref_catalog_chunks WHERE import_id=? AND seq=?)`).bind(id,text,id,c.account,id,seq),
  c.db.prepare(`INSERT INTO ref_catalog_chunks(import_id,seq,sha256,n,received_at)
   SELECT ?,?,?,?,? WHERE ${open} ON CONFLICT(import_id,seq) DO NOTHING`).bind(id,seq,entry.sha256,rows.length,at(c),id,c.account),
 ]);
 if(result[1]?.meta.changes)return {batch:await view(c,await owned(c,id)),replayed:false};
 if((await received())?.sha256===entry.sha256)return replay();
 uFail('STATE_CONFLICT','目录状态已变化，分块没有添加。');
}

/** This condition is used again inside the committing statement, so a newer live edit cannot slip past preview. */
const baselineMatch=`(SELECT COUNT(*) FROM ref_items)=? AND EXISTS(SELECT 1 FROM ref_batches WHERE id=? AND state='finished')
 AND NOT EXISTS(SELECT 1 FROM ref_items r LEFT JOIN (${seedKeys}) b ON b.kind=r.kind AND b.id=r.id AND b.rev=r.rev
  LEFT JOIN ref_catalog_stage s ON s.import_id=? AND ${liveStageKey} AND ${sameLive}
  WHERE b.id IS NULL OR s.id IS NULL OR r.batch_id<>? OR r.seen_batch<>?)`;
const baselineArgs=(id:string,manifest:string)=>[snapshot.rows.length,seedId,manifest,id,seedId,seedId];
const noOriginCollision=`NOT EXISTS(SELECT 1 FROM ref_batches b JOIN json_each(?,'$.batches') src ON b.id=json_extract(src.value,'$.id') WHERE b.id<>?)`;

async function preview(c:Ctx,id:string){
 const row=await owned(c,id);sameSource(row);
 if(row.state!=='open'&&row.state!=='ready')uFail('STATE_CONFLICT','只可预验待发布的目录。');
 const m=readManifest(row.manifest);
 const n=await c.db.prepare(`SELECT (SELECT COUNT(*) FROM ref_catalog_chunks WHERE import_id=?) chunks,
  (SELECT COUNT(*) FROM ref_catalog_stage WHERE import_id=?) records`).bind(id,id).first<{chunks:number;records:number}>();
 if(n?.chunks!==m.chunks.length||n.records!==m.counts.records)uFail('STATE_CONFLICT','请先发送完整目录分块。');
 const conflicts:Conflict[]=[];
 const live=await c.db.prepare(`SELECT CASE WHEN ${baselineMatch} THEN 1 ELSE 0 END ok`).bind(...baselineArgs(id,row.manifest)).first<{ok:number}>();
 if(!live?.ok)conflicts.push({kind:'baseline',id:seedId,rev:0,reason:'现有目录的条目、内容、状态或来源与 33 条发布基线不一致。'});
 const origin=await c.db.prepare(`SELECT CASE WHEN ${noOriginCollision} THEN 1 ELSE 0 END ok`).bind(row.manifest,seedId).first<{ok:number}>();
 if(!origin?.ok)conflicts.push({kind:'batch',id,rev:0,reason:'现场已有同名的来源批次。'});
 const {results:bad}=await c.db.prepare(`SELECT s.kind,s.id,s.rev,'目录关联或当前修订无法验证。' reason FROM ref_catalog_stage s
  WHERE s.import_id=? AND ((s.state<>'superseded' AND EXISTS(SELECT 1 FROM ref_catalog_stage t WHERE t.import_id=s.import_id AND t.kind=s.kind AND t.id=s.id AND t.rev>s.rev))
   OR (s.state='alias' AND NOT EXISTS(SELECT 1 FROM ref_catalog_stage t WHERE t.import_id=s.import_id AND t.kind=s.kind AND t.id=json_extract(s.data,'$.mergedInto') AND t.state='active'))
   OR (s.kind='jp_lab' AND s.state='active' AND NOT EXISTS(SELECT 1 FROM ref_catalog_stage t WHERE t.import_id=s.import_id AND t.kind='jp_school' AND t.id=json_extract(s.data,'$.schoolCode') AND t.state='active'))) LIMIT 12`)
  .bind(id).all<Conflict>();
 conflicts.push(...bad);
 const added=m.counts.records-snapshot.rows.length;
 const token=conflicts.length?null:await sha256([id,row.manifest_sha,m.aggregateSha256,m.baseline.batchId,m.baseline.rows]);
 await c.db.prepare(`UPDATE ref_catalog_imports SET state=?,preview_hash=?,added=? WHERE id=? AND operator=? AND state IN ('open','ready')`)
  .bind(token?'ready':'open',token,token?added:null,id,c.account).run();
 const current=await owned(c,id);
 return {batch:await view(c,current),preview:{token:current.state==='ready'?token:null,added,exact:live?.ok?snapshot.rows.length:0,conflicts}};
}

const gated=`EXISTS(SELECT 1 FROM ref_catalog_imports WHERE id=? AND operator=? AND last_op=?)`;
async function publish(c:Ctx,id:string,body:unknown){
 const {previewHash}=parse(z.object({previewHash:hash}).strict(),body);
 const row=await owned(c,id);sameSource(row);
 if(row.state==='published'&&row.preview_hash===previewHash)return {batch:await view(c,row),replayed:true};
 if(row.state!=='ready'||row.preview_hash!==previewHash)uFail('STATE_CONFLICT','请先预验并确认本批目录。');
 const m=readManifest(row.manifest),op=uid(),stamp=at(c),added=m.counts.records-snapshot.rows.length;
 const gateArgs=[id,c.account,op];
 const skills=Object.values(m.counts.skills).reduce((a,b)=>a+b,0),seedSkills=Object.values(m.baseline.counts.skills).reduce((a,b)=>a+b,0);
 const {results:counts}=await c.db.prepare(`SELECT kind,SUM(state='active') active,SUM(state='retired') retired,COUNT(*) revisions FROM ref_catalog_stage WHERE import_id=? GROUP BY kind`).bind(id).all<{kind:string;active:number;retired:number;revisions:number}>();
 const report=JSON.stringify({parts:{skills:{received:skills,added:skills-seedSkills,modified:0,unchanged:seedSkills,restored:0,problems:[]}},retired:{},
  counts:Object.fromEntries(counts.map(({kind,...stats})=>[kind,stats])),partial:false,
  coverage:'已发布经完整核对的目录快照。以每条记录的出处和证据状态为准。',sourceSha256:row.source_sha,manifestSha256:row.manifest_sha,aggregateSha256:m.aggregateSha256});
 const result=await c.db.batch([
  c.db.prepare(`UPDATE ref_catalog_imports SET state='published',last_op=?,published_at=?,finished_at=?,added=?
   WHERE id=? AND operator=? AND state='ready' AND preview_hash=? AND ${noLegacyOpen} AND ${baselineMatch} AND ${noOriginCollision}`)
   .bind(op,stamp,stamp,added,id,c.account,previewHash,...baselineArgs(id,row.manifest),row.manifest,seedId),
  c.db.prepare(`INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report)
   SELECT json_extract(value,'$.id'),json_extract(value,'$.label'),json_extract(value,'$.digest'),'reference-catalog','finished',json_extract(value,'$.started_at'),json_extract(value,'$.finished_at'),json_extract(value,'$.report')
   FROM json_each(?,'$.batches') WHERE json_extract(value,'$.id')<>? AND ${gated}`).bind(row.manifest,seedId,...gateArgs),
  c.db.prepare(`INSERT INTO ref_items(${columns}) SELECT ${fields.map(f=>`s.${f}`).join(',')} FROM ref_catalog_stage s
   WHERE s.import_id=? AND ${gated} AND NOT EXISTS(SELECT 1 FROM ref_items r WHERE ${liveStageKey})`).bind(id,...gateArgs),
  c.db.prepare(`INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report)
   SELECT ?,?,?,?,'finished',?,?,? WHERE ${gated}`).bind('ref-catalog-'+id,'日本升学目录 · 发布',row.manifest_sha,c.account,row.started_at,stamp,report,...gateArgs),
 ]);
 const current=await owned(c,id);
 if(result[0]?.meta.changes)return {batch:await view(c,current),replayed:false};
 if(current.state==='published'&&current.preview_hash===previewHash)return {batch:await view(c,current),replayed:true};
 uFail('STATE_CONFLICT','预验后的目录状态已变化，没有发布。');
}

async function cancel(c:Ctx,id:string){
 const row=await owned(c,id);
 if(row.state==='canceled')return {batch:await view(c,row)};
 if(row.state!=='open'&&row.state!=='ready')uFail('STATE_CONFLICT','只可取消未发布的目录。');
 const op=uid();
 await c.db.batch([
  c.db.prepare(`UPDATE ref_catalog_imports SET state='canceled',preview_hash=NULL,added=NULL,finished_at=?,last_op=? WHERE id=? AND operator=? AND state IN ('open','ready')`)
   .bind(at(c),op,id,c.account),
  c.db.prepare(`DELETE FROM ref_catalog_stage WHERE import_id=? AND ${gated}`).bind(id,id,c.account,op),
 ]);
 const current=await owned(c,id);
 if(current.state!=='canceled')uFail('STATE_CONFLICT','目录状态已变化，无法取消。');
 return {batch:await view(c,current)};
}

async function rollback(c:Ctx,id:string,body:unknown){
 parse(z.object({confirm:z.literal(true)}).strict(),body);
 const row=await owned(c,id);
 if(row.state==='rolled_back')return {batch:await view(c,row),replayed:true};
 if(row.state!=='published')uFail('STATE_CONFLICT','只可回滚已发布的目录。');
 const m=readManifest(row.manifest),op=uid(),stamp=at(c),gateArgs=[id,c.account,op];
 const {results:counts}=await c.db.prepare(`SELECT kind,SUM(state IN ('active','alias','retired')) current,COUNT(*) revisions FROM ref_catalog_stage WHERE import_id=? GROUP BY kind`).bind(id).all<{kind:string;current:number;revisions:number}>();
 const restored=Object.values(m.baseline.counts.skills).reduce((a,b)=>a+b,0);
 const stats=Object.fromEntries(counts.map(({kind,current,revisions})=>{
  const active=m.baseline.counts.active[kind]??0;
  return [kind,{active,retired:current-active,revisions}];
 }));
 const report=JSON.stringify({parts:{skills:{received:restored,added:0,modified:0,unchanged:restored,restored:0,problems:[]}},
  retired:Object.fromEntries(Object.entries(stats).map(([kind,s])=>[kind,s.retired])),counts:stats,partial:true,
  coverage:'已恢复验收样本。已发布的修订仍可按原编号查阅。',manifestSha256:row.manifest_sha,sourceSha256:row.source_sha,reverts:'ref-catalog-'+id});
 const result=await c.db.batch([
  c.db.prepare(`UPDATE ref_catalog_imports SET state='rolled_back',last_op=?,finished_at=? WHERE id=? AND operator=? AND state='published'
   AND ${noLegacyOpen} AND ${noStagingOpen} AND (SELECT COUNT(*) FROM ref_items WHERE batch_id NOT IN(SELECT value FROM json_each(?)))=?
   AND NOT EXISTS(SELECT 1 FROM ref_items r LEFT JOIN (${seedKeys}) b ON b.kind=r.kind AND b.id=r.id AND b.rev=r.rev
    LEFT JOIN ref_catalog_stage s ON s.import_id=? AND ${liveStageKey} AND ${sameLive}
    WHERE r.batch_id NOT IN(SELECT value FROM json_each(?)) AND (s.id IS NULL OR (b.id IS NULL AND (r.batch_id<>s.batch_id OR r.seen_batch<>s.seen_batch)) OR (b.id IS NOT NULL AND (r.batch_id<>? OR r.seen_batch<>?))))`)
   .bind(op,stamp,id,c.account,JSON.stringify(rosterReleaseIds),m.counts.records,row.manifest,id,JSON.stringify(rosterReleaseIds),seedId,seedId),
  c.db.prepare(`UPDATE ref_batches SET state='reverted',finished_at=? WHERE id IN(SELECT value FROM json_each(?)) AND state='finished' AND ${gated}`)
   .bind(stamp,JSON.stringify(rosterReleaseIds),...gateArgs),
  c.db.prepare(`UPDATE ref_items SET state='retired',updated_at=? WHERE batch_id IN(SELECT value FROM json_each(?)) AND state='active' AND ${gated}`)
   .bind(stamp,JSON.stringify(rosterReleaseIds),...gateArgs),
  c.db.prepare(`UPDATE ref_items AS r SET state='retired',updated_at=? WHERE r.state IN ('active','alias') AND ${gated}
   AND EXISTS(SELECT 1 FROM ref_catalog_stage s WHERE s.import_id=? AND ${liveStageKey})
   AND NOT EXISTS(SELECT 1 FROM (${seedKeys}) b WHERE b.kind=r.kind AND b.id=r.id AND b.rev=r.rev)`)
   .bind(stamp,...gateArgs,id,row.manifest),
  c.db.prepare(`INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report)
   SELECT ?,?,?,?,'finished',?,?,? WHERE ${gated}`).bind('ref-catalog-rollback-'+id,'日本升学目录 · 回滚',row.manifest_sha,c.account,stamp,stamp,report,...gateArgs),
 ]);
 const current=await owned(c,id);
 if(result[0]?.meta.changes)return {batch:await view(c,current),replayed:false};
 if(current.state==='rolled_back')return {batch:await view(c,current),replayed:true};
 uFail('STATE_CONFLICT','目录发布后已有变化或另有导入，未进行回滚。');
}

addRoutes([
 {method:'GET',path:'/ref/catalog-imports',handler:listImports},
 {method:'POST',path:'/ref/catalog-imports',handler:start},
 {method:'GET',path:'/ref/catalog-imports/:id',handler:async(c,r)=>({batch:await view(c,await owned(c,r.params.id))})},
 {method:'POST',path:'/ref/catalog-imports/:id/chunks/:seq/bundled',handler:(c,r)=>stage(c,r.params.id,r.params.seq)},
 {method:'POST',path:'/ref/catalog-imports/:id/preview',handler:(c,r)=>preview(c,r.params.id)},
 {method:'POST',path:'/ref/catalog-imports/:id/publish',handler:(c,r)=>publish(c,r.params.id,r.body)},
 {method:'POST',path:'/ref/catalog-imports/:id/cancel',handler:(c,r)=>cancel(c,r.params.id)},
 {method:'POST',path:'/ref/catalog-imports/:id/rollback',handler:(c,r)=>rollback(c,r.params.id,r.body)},
]);
