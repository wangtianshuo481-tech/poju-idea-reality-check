// Import a 日本升学 reference package into a running local instance (2026-11-16), as the instance's operator account.
// Only talks to 127.0.0.1. Two kinds of package:
//
// 1) The school / lab-card / source package (schools.json …): opens a batch, sends the schools (with their site entries
//    and successors), the lab cards and the discovery sources, finishes the batch as complete, and prints the report
//    (added / modified / unchanged / restored / retired, and every record that was skipped, failed a check or had no
//    source). Run it again with the same files: nothing is added.
//      node scripts/ref-import.mjs <folder with schools.json …> [--port 5182] [--label "名称"] [--out report.json]
//
// 2) 日本大学与研究室-逐个独立Skill (续五): the unpacked folder with Skill索引.csv, 学校逐校覆盖表.csv,
//    官方研究来源核对表.csv and skills/<id>/SKILL.md. The files are read as data (no model); the university Skills go
//    first, then the lab Skills, in numbered chunks (default 100 rows: the server writes each chunk together and stays
//    under D1's 100 bound values a statement). Each chunk's digest and result are written to a progress file as it goes;
//    with --resume the same batch continues from the first chunk not done (a chunk the server already has is answered
//    from its record, so nothing is written twice). A failed chunk is retried twice, then recorded as failed and the
//    import stops; --resume sends it again. The first import of a package merges (records not in it stay); finishing
//    writes the batch report, the per-record results and the sync manifest (kind, id, revision, hash) next to it.
//      node scripts/ref-import.mjs --skills <unpacked folder> [--port 5183] [--label "名称"] [--zip-sha256 <hash>]
//        [--out <report dir>] [--chunk 100] [--chunks 0-1,9] [--stop-after N] [--resume] [--no-finish]
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
const args=process.argv.slice(2);
const opt=(k,d)=>{const i=args.indexOf(k);return i>=0&&i+1<args.length?args[i+1]:d;};
const flag=k=>args.includes(k);
const H=`http://127.0.0.1:${Number(opt('--port','5182'))}`;
const sha=b=>createHash('sha256').update(b).digest('hex');
const call=async(m,p,b)=>{const r=await fetch(H+'/api/v2'+p,{method:m,headers:{cookie:'__sites_local_auth=1',origin:H,'content-type':'application/json','x-poju-lang':'zh'},...(b?{body:JSON.stringify(b)}:{})});
 const j=await r.json().catch(()=>({error:{code:'BAD_RESPONSE',message:`HTTP ${r.status}`}}));if(j.error){const e=new Error(`${p}: ${j.error.code} ${j.error.message}`);e.code=j.error.code;e.status=r.status;throw e;}return j.data;};

async function importLibrary(dir){
 if(!dir||!existsSync(join(dir,'schools.json')))throw new Error('Usage: node scripts/ref-import.mjs <folder with schools.json, school-sites.json, legacy-schools.json, lab-cards.json, discovery-sources.json> [--port 5182]\n   or: node scripts/ref-import.mjs --skills <unpacked 逐个独立 Skill folder> [--port 5183]');
 const FILES=['schools.json','school-sites.json','legacy-schools.json','lab-cards.json','discovery-sources.json'];
 const raw=Object.fromEntries(FILES.map(f=>[f,readFileSync(join(dir,f))]));
 const J=f=>JSON.parse(raw[f].toString('utf8'));
 const digest=sha(FILES.map(f=>f+':'+sha(raw[f])).join('\n'));
 const dataset=(()=>{const d=J('discovery-sources.json');const s=(d.sources??[]).find(x=>x.id==='mext-school-codes');const v=s?.downloads?.[0]?.version??null;return{id:'mext-school-codes',version:v};})();
 const label=opt('--label',`日本升学资料库 ${new Date().toISOString().slice(0,10)}`);
 const b=(await call('POST','/ref/imports',{label,digest})).batch;
 const report={batch:b.id,label,digest,files:Object.fromEntries(FILES.map(f=>[f,{bytes:raw[f].length,sha256:sha(raw[f])}])),parts:{}};
 report.parts.schools=await call('POST',`/ref/imports/${b.id}/schools`,{schools:J('schools.json'),sites:J('school-sites.json'),legacy:J('legacy-schools.json'),dataset});
 report.parts.labs=await call('POST',`/ref/imports/${b.id}/labs`,{cards:J('lab-cards.json')});
 report.parts.sources=await call('POST',`/ref/imports/${b.id}/sources`,{doc:J('discovery-sources.json')});
 const fin=(await call('POST',`/ref/imports/${b.id}/finish`,{complete:['jp_school','jp_lab','jp_source']})).batch;
 report.retired=fin.report.retired;report.counts=fin.report.counts;report.stats=await call('GET','/ref/stats');
 const brief=Object.fromEntries(Object.entries(report.parts).map(([k,v])=>[k,{received:v.received,imported:v.imported,added:v.added,modified:v.modified,unchanged:v.unchanged,restored:v.restored,problems:v.problems.length}]));
 console.log(JSON.stringify({batch:b.id,parts:brief,retired:report.retired,counts:report.counts,sites:report.stats.sites,prefectures:Object.keys(report.stats.prefectures).length,legacy:report.stats.legacy},null,1));
 const out=opt('--out',null);if(out)writeFileSync(out,JSON.stringify(report,null,1));
}

// ——— the 逐个独立 Skill package ——————————————————————————————————————————————————————
function readCsv(text){
 const rows=[];let row=[],cur='',q=false;
 for(let i=0;i<text.length;i++){const ch=text[i];
  if(q){if(ch==='"'){if(text[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}
  else if(ch==='"')q=true;else if(ch===','){row.push(cur);cur='';}
  else if(ch==='\n'){row.push(cur.replace(/\r$/,''));rows.push(row);row=[];cur='';}
  else cur+=ch;}
 if(cur||row.length){row.push(cur.replace(/\r$/,''));rows.push(row);}
 const head=(rows.shift()??[]).map(h=>h.replace(/^﻿/,'').trim());
 return rows.filter(r=>r.length>1||(r[0]??'').trim()).map(r=>Object.fromEntries(head.map((h,i)=>[h,(r[i]??'').trim()])));
}
const num=v=>{const n=Number(String(v??'').trim());return Number.isFinite(n)&&n>=0?Math.floor(n):0;};
function parseRange(s,max){if(!s)return null;const set=new Set();for(const part of s.split(',')){const m=part.trim().match(/^(\d+)(?:-(\d+))?$/);if(!m)throw new Error('--chunks: 写成 0-1,9 这样的块号');const a=Number(m[1]),b=m[2]!==undefined?Number(m[2]):a;for(let i=a;i<=Math.min(b,max-1);i++)set.add(i);}return set;}

async function importSkills(dir){
 const need=['Skill索引.csv','学校逐校覆盖表.csv','官方研究来源核对表.csv'];
 if(!dir||need.some(f=>!existsSync(join(dir,f))))throw new Error(`--skills 要指向解压后的文件夹（里面有 ${need.join('、')} 和 skills/）`);
 const index=readCsv(readFileSync(join(dir,'Skill索引.csv'),'utf8'));
 const coverage=readCsv(readFileSync(join(dir,'学校逐校覆盖表.csv'),'utf8')).map(r=>({code:r['代码'],school:r['学校'],prefecture:r['都道府县'],skillId:r['学校 Skill'],category:r['在册类别'],labs:num(r['核实研究室数']),directories:num(r['官方研究目录数']),
  complete:r['研究室总数是否核实'],mainUrl:r['学校入口'],newLabs:num(r['本轮新增研究室数']),detail:num(r['证据到详情']),directoryListed:num(r['证据到官方列名'])}));
 const research=readCsv(readFileSync(join(dir,'官方研究来源核对表.csv'),'utf8')).map(r=>({code:r['学校代码'],school:r['学校'],url:r['研究来源'],skills:num(r['来源内已生成的独立 Skill 数']),detail:num(r['其中证据到详情']),scope:r['核验口径']}));
 const rows=index.map(r=>{const path=r['独立 Skill 路径'];const p=join(dir,path);
  if(!/^skills\/[a-z0-9-]+\/SKILL\.md$/.test(path)||!existsSync(p))return{id:r['Skill ID'],missing:true,path};
  const buf=readFileSync(p);
  return{id:r['Skill ID'],category:r['类别'],schoolCode:r['日本大学代码'],university:r['大学'],entity:r['研究室或学校'],evidence:r['数据证据'],checkedOn:r['核对日期'],mainUrl:r['校方主要入口'],path,markdown:buf.toString('utf8'),sha256:sha(buf)};});
 const missing=rows.filter(r=>r.missing);
 if(missing.length)console.error(`索引里有 ${missing.length} 条找不到对应的 SKILL.md（例：${missing.slice(0,3).map(r=>r.id+' → '+r.path).join('；')}），这些不发送，写进报告。`);
 const ok=rows.filter(r=>!r.missing);
 const ordered=[...ok.filter(r=>r.category==='university'),...ok.filter(r=>r.category!=='university')];
 const size=Math.max(1,Math.min(120,Number(opt('--chunk','100'))));
 const chunks=[];for(let i=0;i<ordered.length;i+=size)chunks.push(ordered.slice(i,i+size));
 const pkgDigest=sha(index.map(r=>r['Skill ID']).join('\n')+'\n'+ok.map(r=>r.id+':'+r.sha256).join('\n'));
 const outDir=opt('--out',join(dir,'..','import-report'));mkdirSync(outDir,{recursive:true});
 const progressFile=join(outDir,'progress.json');
 let progress=existsSync(progressFile)?JSON.parse(readFileSync(progressFile,'utf8')):null;
 const save=()=>writeFileSync(progressFile,JSON.stringify(progress,null,1));
 let batchId;
 if(flag('--resume')){
  if(!progress||progress.packageDigest!==pkgDigest)throw new Error('没有这份包的进度文件（或包变了），不能续传；去掉 --resume 重新开一批。');
  batchId=progress.batch;const b=(await call('GET',`/ref/imports/${batchId}`)).batch;
  if(b.state!=='open')throw new Error(`批次 ${batchId} 已经完成，不需要续传。`);
  // the server's record wins: a chunk it has as done is done, whatever the local file says
  for(const [k,v] of Object.entries(b.report.chunks??{}))progress.chunks[k]={digest:v.digest,state:v.state,added:v.added,modified:v.modified,unchanged:v.unchanged,aliased:v.aliased??0,problems:Array.isArray(v.problems)?v.problems.length:v.problems,error:v.error??null};
  console.log(`续传批次 ${batchId}：服务器记录已完成 ${Object.values(progress.chunks).filter(x=>x.state==='done').length}/${chunks.length} 块。`);
 }else{
  if(progress&&progress.state==='open'&&progress.packageDigest===pkgDigest&&!flag('--new'))throw new Error(`进度文件里有一批没完成的导入（${progress.batch}）。要接着导入请加 --resume；要另开一批请加 --new。`);
  const label=opt('--label',`日本大学与研究室逐个独立 Skill ${new Date().toISOString().slice(0,10)}`);
  const b=(await call('POST','/ref/imports',{label,digest:opt('--zip-sha256',pkgDigest)})).batch;batchId=b.id;
  progress={batch:batchId,label,packageDigest:pkgDigest,zipSha256:opt('--zip-sha256',null),chunkSize:size,of:chunks.length,state:'open',startedAt:new Date().toISOString(),chunks:{}};save();
  console.log(`新批次 ${batchId}「${label}」：${ordered.length} 条，分 ${chunks.length} 块。`);
 }
 const only=parseRange(opt('--chunks',null),chunks.length);const stopAfter=Number(opt('--stop-after','0'))||0;let sent=0;
 const codesOf=c=>new Set(c.filter(r=>r.category==='university').map(r=>r.schoolCode));
 for(let seq=0;seq<chunks.length;seq++){
  if(only&&!only.has(seq))continue;
  const rowsN=chunks[seq];const digest=sha(rowsN.map(r=>r.id+':'+r.sha256).join('\n'));
  if(progress.chunks[seq]?.state==='done'&&progress.chunks[seq].digest===digest)continue;
  if(stopAfter&&sent>=stopAfter){console.log(`按 --stop-after ${stopAfter} 停在第 ${seq+1} 块之前（批次保持打开，可以 --resume 续传）。`);save();return;}
  const codes=codesOf(rowsN);
  const body={seq,of:chunks.length,digest,rows:rowsN,coverage:coverage.filter(x=>codes.has(x.code)),research:research.filter(x=>codes.has(x.code))};
  let last=null;
  for(let attempt=1;attempt<=3;attempt++){
   try{const r=await call('POST',`/ref/imports/${batchId}/skills`,body);const c=r.chunk;
    progress.chunks[seq]={digest,state:'done',added:c.added,modified:c.modified,unchanged:c.unchanged,aliased:c.aliased??0,problems:c.problems.length,replayed:!!r.replayed,error:null};save();
    process.stdout.write(`第 ${seq+1}/${chunks.length} 块：新增 ${c.added}，改版 ${c.modified}，未变 ${c.unchanged}，映射 ${c.aliased??0}，问题 ${c.problems.length}${r.replayed?'（服务器已有，未重复写入）':''}\n`);last=null;break;}
   catch(e){last=e;if(e.code==='VALIDATION_FAILED'||e.code==='STATE_CONFLICT'||e.code==='FORBIDDEN')break;await new Promise(res=>setTimeout(res,1000*attempt));}
  }
  if(last){progress.chunks[seq]={digest,state:'failed',error:String(last.message).slice(0,300)};save();
   console.error(`第 ${seq+1} 块没有导入成功：${last.message}\n已记下；修好后用 --resume 续传。`);process.exitCode=1;return;}
  sent++;
 }
 // a run of some chunks only (a preflight) finishes only with --finish; a whole run finishes unless --no-finish
 if(only?!flag('--finish'):flag('--no-finish')){console.log(`批次 ${batchId} 保持打开（没有完成）。`);save();return;}
 const fin=(await call('POST',`/ref/imports/${batchId}/finish`,{complete:[],...(only?{partial:true}:{})})).batch;
 progress.state='finished';progress.finishedAt=new Date().toISOString();save();
 const full=(await call('GET',`/ref/imports/${batchId}`)).batch;
 const man=await call('GET',`/ref/imports/${batchId}/manifest`);
 const stats=await call('GET','/ref/stats');
 writeFileSync(join(outDir,'batch-report.json'),JSON.stringify({batch:full,missing,packageDigest:pkgDigest,zipSha256:progress.zipSha256},null,1));
 writeFileSync(join(outDir,'sync-manifest.json'),JSON.stringify({...man,packageDigest:pkgDigest,zipSha256:progress.zipSha256},null,1));
 const sum=fin.report.parts.skills??{};
 console.log(JSON.stringify({batch:batchId,chunks:Object.keys(full.report.chunks??{}).length,received:sum.received,added:sum.added,modified:sum.modified,unchanged:sum.unchanged,problems:(sum.problems??[]).length,retired:fin.report.retired,counts:fin.report.counts,labEvidence:stats.labEvidence,schoolSkills:stats.schoolSkills,manifest:man.count},null,1));
 console.log(`报告：${join(outDir,'batch-report.json')}；同步清单：${join(outDir,'sync-manifest.json')}`);
}

// (at the end: the helpers above are defined before they run)
if(flag('--skills'))await importSkills(opt('--skills'));
else await importLibrary(args[0]);
