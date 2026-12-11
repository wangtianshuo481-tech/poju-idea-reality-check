// Restore the unified workspace from an export file (2026-11-12): varied data of owner A (matter, facts, an uploaded and
// parsed material with its link, a material never uploaded, a method draft, a reminder that fired once, exploration
// runs in three states, a plan whose AI step generation was still waiting) → export → delete → preview → import. Then:
// counts per kind match the export, ids / versions / timestamps / relations / deletions are kept, material text and
// chunks are back but the original is refused with a clear message, unfinished work is stopped (no job is queued),
// reminders are paused and notices read, the old audit trail is not imported, owner B sees nothing, and a non-empty
// workspace, the sample space, malformed files, an over-size body and a second import are refused. A batch that fails
// mid-import leaves nothing behind. In-memory database, synthetic identity and clock, no network, no model.
import assert from 'node:assert/strict';
import {createUnifiedHost} from './unified-host.mjs';

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-12T03:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'owner-a',clock});
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};
const fail=async p=>{try{await p;return null;}catch(e){return e;}};
const n=(q,...v)=>Number(h.sql.prepare(q).get(...v).n);
const countBy=rs=>{const o={};for(const r of rs)o[r.kind]=(o[r.kind]??0)+1;return Object.fromEntries(Object.entries(o).sort(([a],[b])=>a<b?-1:1));};
const HAN=/[㐀-鿿]/;const messages=[];const raw=e=>e.message.replace(/^[A-Z]+ \S+ → \d+ \w+: /,'');
try{
 // ——— 1 varied data for owner A ———————————————————————————————————————————————
 const cs=await h.ok('POST','/cases',{title:'换岗还是转型',goal:'今年内决定'},{idem:'imp-case-0001'});const caseId=cs.case.id;
 await h.ok('PATCH',`/cases/${caseId}`,{version:1,goal:'三个月内决定'});
 const fact=await h.ok('POST','/profile/facts',{text:'每周最多能拿出 10 小时',kind:'constraint'});
 const gone=await h.ok('POST','/profile/facts',{text:'一条后来删掉的资料',kind:'fact'});await h.ok('DELETE',`/profile/facts/${gone.fact.id}`);
 const text='# 现状\n我做了三年运营，月收入 28 万日元。\n希望一年内转到数据分析岗位。';const bytes=new TextEncoder().encode(text);
 const up=await h.ok('POST','/materials/upload-url',{filename:'现状.md',size:bytes.length,license:'own_work'});const mid=up.material.id;
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),bytes);
 await h.ok('POST',`/materials/${mid}/process`,{},{idem:'imp-parse-00001'});
 eq((await h.drain()).map(x=>x.result),['succeeded'],'parse job ran');
 const mat=await h.ok('GET',`/materials/${mid}`);eq(mat.material.parse.state,'parsed');ok(mat.chunks.length>=1&&mat.material.hash);
 await h.ok('POST',`/cases/${caseId}/links`,{objectKind:'material',objectId:mid,purpose:'探索换岗方向'});
 const dl=await h.ok('POST',`/materials/${mid}/download-url`);eq((await h.http('GET',dl.url.replace('/api/v2',''))).status,200,'original downloads before');
 const never=await h.ok('POST','/materials/upload-url',{filename:'没传完.txt',size:10});
 const sk=await h.ok('POST','/skills/drafts',{title:'研究提案修改',from:'blank'},{idem:'imp-skill-00001'});ok(sk.skillId,'method draft');
 const rem=await h.ok('POST','/reminders',{title:'该练习了',channel:'in_app',timezone:'Asia/Tokyo',rule:{kind:'daily',time:'09:00'}});eq(rem.reminder.state,'active');
 t=Date.parse(rem.reminder.nextRunAt)+60_000;await h.tick();
 eq((await h.ok('GET','/notices')).notices.map(x=>x.readAt),[null],'the reminder fired once, notice unread');
 // exploration runs and a waiting AI request, written as records (their jobs belong to the old account and are not exported)
 const D=await import('../../lib/server/unified/db.ts');
 const ctxA={db:h.db,owner:'owner-a',account:'owner-a',demo:false,lang:'zh',env:{},requestId:'t',now:clock.now};
 const run=(state,extra={})=>({caseId,snapshotId:'',question:'换岗还是转型？',understanding:null,constraints:[],requested:10,scaleCap:500,budget:{money:null,currency:'JPY',maxCalls:10,maxSearches:0,deadlineMinutes:30},
  state,stage:'research',counts:{requested:10,generated:3,completed:0},cancelRequested:false,jobId:'old-job',configVersion:'x',revisionOf:null,version:1,gaps:[],error:null,startedAt:'2026-11-12T03:00:00.000Z',endedAt:null,priorities:{},lang:'zh',...extra});
 await D.commit(ctxA,{create:[
  {kind:'exploration_run',id:'run-busy-1',caseId,state:'researching',data:run('researching')},
  {kind:'exploration_run',id:'run-done-1',caseId,state:'completed',data:run('completed',{endedAt:'2026-11-12T04:00:00.000Z'})},
  {kind:'exploration_run',id:'run-draft-1',caseId,state:'draft',data:run('draft',{stage:'understand',understandState:'pending',understandError:null})},
  {kind:'branch',id:'run-busy-1-b1-0',parentId:'run-busy-1',caseId,state:'generated',data:{runId:'run-busy-1',title:'转数据分析'}},
  {kind:'guidance_plan',id:'plan-1',caseId,state:'active',data:{caseId,title:'准备转岗作品集',goal:'',state:'active',currentStepId:null,generation:{state:'queued',jobId:'old-job-2',n:1,message:null}}},
 ]});
 const ledgerBefore=n("SELECT COUNT(*) n FROM u_ledger WHERE owner='owner-a'");

 // ——— 2 export; a non-empty workspace is refused ————————————————————————————————
 const exp=await h.ok('GET','/account/export');const before=countBy(exp.records);
 ok(exp.records.length>=12&&exp.records.every(r=>r.kind!=='upload_token'&&r.kind!=='download_token'),'export without tokens');
 ok(exp.records.some(r=>r.deleted_at)&&exp.audit.length>0,'export holds a deleted record and the audit trail');
 const pv0=await h.ok('POST','/account/import-preview',exp);eq([pv0.workspaceEmpty,pv0.canImport,pv0.problemCount],[false,false,0],'preview: valid file, workspace not empty');
 const e1=await fail(h.ok('POST','/account/import',{confirm:true,export:exp}));eq(e1?.code,'VALIDATION_FAILED','non-empty workspace refused');
 ok(/已经有内容/.test(e1.message)&&/先下载导出文件/.test(e1.message)&&/删除/.test(e1.message),'says: export and delete first');messages.push(raw(e1));

 // ——— 3 delete ———————————————————————————————————————————————————————————
 const dp=await h.ok('GET','/account/deletion-preview');await h.ok('POST','/account/delete',{phrase:dp.phrase});
 eq(n("SELECT COUNT(*) n FROM u_records WHERE owner='owner-a'"),0,'workspace empty after deletion');

 // ——— 4 preview ———————————————————————————————————————————————————————————
 const pv=await h.ok('POST','/account/import-preview',exp);
 eq([pv.workspaceEmpty,pv.problemCount,pv.canImport,pv.runningJobs],[true,0,true,0],'preview: ready');
 eq(pv.records,exp.records.length);eq(Object.fromEntries(pv.counts.map(x=>[x.kind,x.n])),before,'preview counts per kind');
 eq(pv.materialsWithoutOriginal,2,'both materials come back without an original');
 eq([pv.runsStopped,pv.tasksStopped,pv.remindersPaused],[2,1,1],'what will be stopped and paused');
 eq(n("SELECT COUNT(*) n FROM u_records WHERE owner='owner-a'"),0,'preview writes nothing');

 // ——— 5 refusals ——————————————————————————————————————————————————————————
 eq(await code(h.ok('POST','/account/import',{export:exp})),'VALIDATION_FAILED','confirmation required');
 const ed=await fail(h.ok('POST','/account/import',{confirm:true,export:exp},{demo:true}));eq(ed?.code,'DEMO_ONLY','sample space refused');messages.push(raw(ed));
 eq(await code(h.ok('POST','/account/import-preview',exp,{demo:true})),'DEMO_ONLY','sample space preview refused');
 const r0=exp.records.find(r=>r.kind==='case');
 const bad=async(file,re,m)=>{const p=await h.ok('POST','/account/import-preview',file);ok(p.problemCount>0&&!p.canImport,m+': preview lists problems');
  ok(p.problems.some(x=>re.test(x.message)),m+': '+JSON.stringify(p.problems.slice(0,2)));messages.push(...p.problems.map(x=>x.message));
  const e=await fail(h.ok('POST','/account/import',{confirm:true,export:file}));eq(e?.code,'VALIDATION_FAILED',m+': import refused');messages.push(raw(e));};
 await bad({...exp,format:'something-else'},/不是统一工作台的导出文件/,'wrong format');
 await bad({records:[]},/不是统一工作台的导出文件/,'no format');
 await bad({...exp,version:2},/版本/,'wrong version');
 await bad({...exp,records:[r0,{...r0,id:'../etc/passwd'}]},/编号不合格/,'bad id');
 await bad({...exp,records:[{...r0,kind:'u_ledger'}]},/类型「u_ledger」不能导入/,'unknown kind');
 await bad({...exp,records:[{...r0,kind:'upload_token'}]},/upload_token/,'upload tokens are not importable');
 await bad({...exp,records:[{...r0,data:'text'}]},/格式不对：data/,'data must be an object');
 await bad({...exp,records:[{...r0,version:0,parent_id:'a b'}]},/格式不对/,'record shape checked');
 await bad({...exp,records:[r0,r0]},/重复/,'duplicate record');
 await bad({...exp,demo:true},/示例空间/,'sample-space export refused');
 await bad({...exp,records:'x'},/没有记录列表/,'records missing');
 await bad({...exp,records:Array(50_001).fill(0)},/50000/,'more than 50,000 records');
 const big=await h.http('POST','/account/import-preview',{...exp,note:'x'.repeat(8*1024*1024)});
 eq([big.status,big.body.error.code],[400,'INVALID_FILE'],'body over 8 MiB refused by the route layer');ok(/8 MiB/.test(big.body.error.message),'says 8 MiB');
 eq(n("SELECT COUNT(*) n FROM u_records WHERE owner='owner-a'"),0,'refusals wrote nothing');

 // ——— 6 all or nothing (another account, 250 records → batches of ≤100) ———————————————
 h.setOwner('owner-c');
 const iso='2026-10-01T00:00:00.000Z';
 const synth={format:'poju-unified-export',version:1,exportedAt:iso,demo:false,note:'',originalFiles:[],ledger:[],audit:[],
  records:Array.from({length:250},(_,i)=>({kind:'profile_fact',id:'fact-'+i,parent_id:'',case_id:'',version:1,state:'fact',created_at:iso,updated_at:iso,deleted_at:null,owner:'owner-b',
   data:{text:'事实 '+i,kind:'fact',source:{type:'user'},confirmedAt:iso,sensitive:false,scope:'global',caseIds:[]}}))};
 let calls=0;h.faults.beforeBatch=async()=>{if(++calls===3)throw new Error('disk full (synthetic)');};
 const ef=await fail(h.ok('POST','/account/import',{confirm:true,export:synth}));h.faults.beforeBatch=null;
 eq(ef?.code,'STATE_CONFLICT','failed batch reported');ok(/全部撤回/.test(ef.message),'says it was rolled back');messages.push(raw(ef));
 eq(calls,4,'two batches landed, the third failed, then one cleanup batch');
 eq(n("SELECT COUNT(*) n FROM u_records WHERE owner='owner-c'"),0,'nothing of the failed import is left');
 eq(n("SELECT COUNT(*) n FROM u_ops WHERE owner='owner-c'"),0,'its lock is released');
 const sizes=[];h.faults.beforeBatch=async ss=>{sizes.push(ss.length);};
 eq((await h.ok('POST','/account/import',{confirm:true,export:synth})).imported,250,'a retry succeeds');h.faults.beforeBatch=null;
 eq(sizes.slice(0,3),[100,100,51],'each batch has at most 100 statements');
 eq((await h.ok('GET','/profile/facts')).facts.length,250);
 h.setOwner('owner-b');eq((await h.ok('GET','/profile/facts')).facts.length,0,'an owner named inside the file is ignored');
 h.setOwner('owner-a');

 // ——— 7 import ————————————————————————————————————————————————————————————
 const res=await h.ok('POST','/account/import',{confirm:true,export:exp});eq(res.imported,exp.records.length,'every record imported');
 eq([res.materialsWithoutOriginal,res.runsStopped,res.tasksStopped,res.remindersPaused],[2,2,1,1]);
 const exp2=await h.ok('GET','/account/export');eq(countBy(exp2.records),before,'counts per kind match the export');
 const key=r=>r.kind+'/'+r.id,after=new Map(exp2.records.map(r=>[key(r),r]));
 ok(exp.records.every(r=>{const x=after.get(key(r));return x&&x.version===r.version&&x.created_at===r.created_at&&x.updated_at===r.updated_at&&x.parent_id===r.parent_id&&x.case_id===r.case_id&&x.deleted_at===r.deleted_at;}),'ids, versions, timestamps, relations and deletions kept');
 eq(n("SELECT COUNT(*) n FROM u_records WHERE owner='owner-a' AND demo=1"),0,'imported as real records');
 const c2=await h.ok('GET',`/cases/${caseId}`);eq([c2.case.version,c2.case.goal],[2,'三个月内决定'],'matter at its version');
 eq((await h.ok('GET','/profile/facts')).facts.map(f=>f.id),[fact.fact.id],'deleted fact stays deleted');
 const m3=await h.ok('GET',`/materials/${mid}`);
 eq([m3.material.parse.state,m3.material.originalMissing,m3.material.hash],['parsed',true,mat.material.hash],'parsed text kept, hash kept, marked without original');
 eq(m3.chunks.map(x=>x.preview),mat.chunks.map(x=>x.preview),'chunks back');
 ok((await h.ok('GET',`/cases/${caseId}/search?q=运营收入`)).results[0]?.text.includes('运营'),'retrieval over restored chunks through the restored link');
 const de=await fail(h.ok('POST',`/materials/${mid}/download-url`));eq(de?.code,'STATE_CONFLICT','download refused');
 ok(/原文件不在这个账户里/.test(de.message)&&/重新上传/.test(de.message),'clear message instead of an empty file');messages.push(raw(de));
 const pm=(await h.ok('GET','/materials')).materials.find(x=>x.id===never.material.id);
 eq([pm.parse.state,pm.originalMissing],['failed',true],'a material never uploaded comes back as failed');ok(/原文件不在这个账户里/.test(pm.parse.error));messages.push(pm.parse.error);
 const rs=(await h.ok('GET','/reminders')).reminders;eq(rs.map(r=>[r.id,r.state,r.nextRunAt,r.sent]),[[rem.reminder.id,'paused',null,1]],'reminder paused, history kept');
 const nt=(await h.ok('GET','/notices')).notices;eq(nt.length,1);ok(nt[0].readAt,'notice imported as read');
 t+=3*86_400_000;await h.tick();eq((await h.ok('GET','/notices')).notices.length,1,'a paused reminder does not fire');
 const resumed=await h.ok('PATCH',`/reminders/${rem.reminder.id}`,{version:rs[0].version,action:'resume'});ok(resumed.reminder.state==='active'&&resumed.reminder.nextRunAt,'it can be resumed');
 const row=id=>JSON.parse(h.sql.prepare("SELECT data FROM u_records WHERE owner='owner-a' AND id=?").get(id).data),st=id=>h.sql.prepare("SELECT state FROM u_records WHERE owner='owner-a' AND id=?").get(id).state;
 const busy=row('run-busy-1');eq([st('run-busy-1'),busy.state,busy.error],['failed','failed','导入前没有完成，已停止；可以修订后重新开始。'],'unfinished exploration stopped as failed');ok(busy.endedAt);messages.push(busy.error);
 eq([st('run-done-1'),row('run-done-1').state],['completed','completed'],'finished exploration unchanged');
 const draft=row('run-draft-1');eq([draft.state,draft.understandState],['draft','failed'],'a draft whose understanding was waiting can be redone');messages.push(draft.understandError.message);
 eq(row('run-busy-1-b1-0').runId,'run-busy-1','branch kept under its run');
 const gen=row('plan-1').generation;eq(gen.state,'failed','waiting AI step generation stopped');messages.push(gen.message);
 eq(n("SELECT COUNT(*) n FROM u_jobs WHERE owner='owner-a' AND state IN ('queued','running')"),0,'no job was queued');
 ok((await h.ok('GET','/workbench')).failed.some(f=>f.id==='run-busy-1'),'workbench lists the stopped exploration');
 eq(n("SELECT COUNT(*) n FROM u_audit WHERE owner='owner-a' AND action IN ('material.upload','material.parsed','case.create')"),0,'old audit trail not imported');
 const au=JSON.parse(h.sql.prepare("SELECT meta FROM u_audit WHERE owner='owner-a' AND action='account.import'").get().meta);eq([au.records,au.kinds.material],[exp.records.length,2],'one audit row with counts');
 eq(n("SELECT COUNT(*) n FROM u_ledger WHERE owner='owner-a'"),ledgerBefore,'ledger not imported');

 // ——— 8 another account; a second import ——————————————————————————————————————
 h.setOwner('owner-b');
 eq((await h.ok('GET','/cases')).cases.length,0);eq(await code(h.ok('GET',`/materials/${mid}`)),'NOT_FOUND');eq(await code(h.ok('GET',`/cases/${caseId}`)),'NOT_FOUND');
 eq((await h.ok('GET','/reminders')).reminders.length,0);eq((await h.ok('GET','/account/export')).records.length,0,'owner B sees none of A\'s restored data');
 h.setOwner('owner-a');
 const e2=await fail(h.ok('POST','/account/import',{confirm:true,export:exp}));eq(e2?.code,'VALIDATION_FAILED','second import refused');ok(/已经有内容/.test(e2.message));
 eq(countBy((await h.ok('GET','/account/export')).records),before,'nothing doubled');

 // ——— 9 every message has English and Japanese —————————————————————————————————————
 const {translateText}=await import('../../lib/i18n/core.ts');const {CATALOG}=await import('../../lib/i18n/catalog.ts');
 for(const m of new Set(messages)){ok(!HAN.test(translateText(CATALOG,'en',m)),'English for: '+m);ok(translateText(CATALOG,'ja',m)!==m,'Japanese for: '+m);}
 console.log(JSON.stringify({passed:true,checks,records:exp.records.length,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
