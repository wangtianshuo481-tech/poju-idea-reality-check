// v3 B08 「权限变动时私有引用动态重核」 (2026-11-15): a reference to one of the person's materials is checked again when
// it is read. After the material is deleted, a situation item that quoted it keeps its summary but no longer shows the
// material's words (in the run, the report and a new Markdown export); a receipt that attached it says so; a Markdown
// export saved while it quoted the material is not handed out again. In-memory database, synthetic clock, seeded
// synthetic records, no model, no network.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-15T03:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'pr-a',clock});
const {commit}=await import('../../lib/server/unified/db.ts');
const ctx=()=>({db:h.db,owner:'pr-a',account:'pr-a',demo:false,lang:'zh',env:{},requestId:'t',now:clock.now});
const put=async(kind,id,data,state='',extra={})=>{await commit(ctx(),{create:[{kind,id,data,state,...extra}]});return id;};
const code=x=>x.body?.error?.code;
const enc=new TextEncoder();
async function upload(name,text){const b=enc.encode(text);const up=await h.ok('POST','/materials/upload-url',{filename:name,size:b.length,license:'own_work',product:'poju'});
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),b);await h.ok('POST',`/materials/${up.material.id}/process`,{});await h.drain();return up.material.id;}
const QUOTE='去年绩效评估里写着：数据分析能力突出，但没有带过项目';
try{
 const mat=await upload('绩效评估.txt','绩效评估（合成）\n'+QUOTE+'。');
 const keep=await upload('简历.txt','简历（合成）\n做过两年运营，熟悉 SQL 和看板。');
 const stamp=new Date(t).toISOString();
 await put('case','case-x',{title:'转岗',goal:'',status:'active',createdFrom:null},'active');
 await put('exploration_run','run-1',{caseId:'case-x',snapshotId:'',question:'从运营转数据分析',title:'转岗',statement:'',constraints:[],avoid:[],state:'completed',stage:'deliver',packageId:'pkg-1',budget:{currency:'USD'},notes:[],gaps:[],
  situation:[{id:'s1',text:'数据分析能力被认可，但没有项目经验',kind:'fact',source:{type:'material',quote:QUOTE,materialId:mat},important:true,confirmed:false,editedByUser:false},
   {id:'s2',text:'熟悉 SQL 和看板',kind:'fact',source:{type:'material',quote:'熟悉 SQL 和看板',materialId:keep},important:false,confirmed:false,editedByUser:false},
   {id:'s3',text:'想在一年内转岗',kind:'preference',source:{type:'user',quote:'一年内转岗'},important:true,confirmed:true,editedByUser:false}]},'completed',{caseId:'case-x'});
 await put('claim','c-1',{text:'内部转岗需要一个完整项目',conditions:'',status:'unverified',evidenceIds:[],runId:'run-1',branchId:'b1',query:'',search:'done',verify:'done',conflict:false,independent:0,note:null},'unverified',{parentId:'run-1',caseId:'case-x'});
 await put('decision_package','pkg-1',{runId:'run-1',caseId:'case-x',version:1,frozenAt:stamp,question:'从运营转数据分析',snapshotHash:'s',candidates:[],dropped:[],unknowns:[],sources:[],firstAction:null,counts:{},gaps:[],diffFrom:null,alsoConsidered:[],gatherActions:[],contentHash:'h0',note:null,frozen:{candidates:[]},demo:false},'frozen',{parentId:'run-1',caseId:'case-x'});
 // before: the quote is shown, and an export quotes it
 let run=(await h.ok('GET','/explorations/run-1')).run;
 eq(run.situation.map(s=>[s.id,s.source.quote??null,!!s.source.gone]),[['s1',QUOTE,false],['s2','熟悉 SQL 和看板',false],['s3','一年内转岗',false]],'before: every quote is shown');
 const ex=(await h.ok('POST','/explorations/run-1/export',{},{idem:'pr-exp-0001'})).export;
 const before=await h.http('GET',`/explorations/run-1/exports/${ex.id}`);eq(before.status,200,'the export downloads');
 ok(new TextDecoder().decode(before.body).includes(QUOTE),'and quotes the material');
 const rc=(await h.ok('POST','/explorations/run-1/receipts',{kind:'written_reply',summary:'主管书面同意先做一个内部数据项目',receivedAt:'2026-11-15',links:[{claimId:'c-1',effect:'supports'}],materialId:mat},{idem:'pr-rc-0001'})).receipt;
 // the material is deleted
 await h.ok('DELETE','/materials/'+mat);
 run=(await h.ok('GET','/explorations/run-1')).run;
 eq(run.situation.map(s=>[s.id,s.source.quote??null,!!s.source.gone,s.text]),[['s1',null,true,'数据分析能力被认可，但没有项目经验'],['s2','熟悉 SQL 和看板',false,'熟悉 SQL 和看板'],['s3','一年内转岗',false,'想在一年内转岗']],'after: that material\'s words are gone; the summary and other quotes stay');
 const rep=await h.ok('GET','/explorations/run-1/report');
 eq([rep.run.situation[0].source.quote??null,rep.run.situation[0].source.gone],[null,true],'the report too');
 eq([rep.receipts.find(x=>x.id===rc.id).materialGone,rep.receipts.find(x=>x.id===rc.id).summary],[true,'主管书面同意先做一个内部数据项目'],'the receipt says its material is gone and keeps what was written');
 eq(rep.exports.find(x=>x.id===ex.id).stale,true,'the earlier export is marked as quoting a deleted material');
 eq(code(await h.http('GET',`/explorations/run-1/exports/${ex.id}`)),'STATE_CONFLICT','and is not handed out again');
 const ex2=(await h.ok('POST','/explorations/run-1/export',{},{idem:'pr-exp-0002'})).export;
 const fresh=new TextDecoder().decode((await h.http('GET',`/explorations/run-1/exports/${ex2.id}`)).body);
 ok(!fresh.includes(QUOTE)&&fresh.includes('熟悉 SQL 和看板'),'a new export leaves the deleted material\'s words out and keeps the rest');
 eq((await h.ok('GET','/explorations/run-1/report')).exports.find(x=>x.id===ex2.id).stale,false,'and is not stale');
 // the account export does not write them out again either
 const dump=JSON.stringify(await h.ok('GET','/account/export'));
 ok(!dump.includes(QUOTE)&&!dump.includes('数据分析能力突出'),'the account export has neither the quote nor the deleted material\'s text');
 ok(dump.includes('熟悉 SQL 和看板')&&dump.includes('主管书面同意先做一个内部数据项目'),'and keeps everything else');
 eq(code(await h.http('GET','/explorations/run-1',undefined,{owner:'pr-b'})),'NOT_FOUND','another account sees nothing');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
