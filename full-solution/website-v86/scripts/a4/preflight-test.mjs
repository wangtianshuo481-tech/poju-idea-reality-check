import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0,calls=0,httpRequests=0,actual;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},id=()=>crypto.randomUUID();
const h=await createIslandHost({owner:'a4-synthetic-owner',caller:async body=>{calls++;actual=JSON.parse(body.input[1].content);return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成回复。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]};}});
const snapshot=()=>Object.fromEntries(['island_owners','island_objects','island_operations','island_quota'].map(table=>[table,h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
async function req(method,path,body,options){httpRequests++;const r=await h.http(method,path,body,options);return{status:r.status,data:await r.json()};}
async function success(method,path,body){const r=await req(method,path,body);eq(r.status,200,JSON.stringify(r.data));return r.data;}
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
try{
 const empty=snapshot();const absent=await req('POST','/runs/preflight',{generation:1,selfId:'missing',baseVersion:1,kind:'talk',text:'合成',materialIds:[]});eq(absent.status,404);eq(snapshot(),empty,'preflight does not initialize owners');
 const self=(await success('POST','/selves',{generation:1,operationId:id(),idea:'合成背景',name:'合成分身'})).self;
 const materials=[];for(let n=0;n<5;n++)materials.push((await success('POST','/materials',{generation:1,operationId:id(),selfId:self.id,title:'合成材料'+n,text:('段'+n+'😀').repeat(1000),attitude:'reference'})).material);
 const ref=m=>({id:m.id,version:m.version,hash:createHash('sha256').update(JSON.stringify({attitude:m.attitude,id:m.id,notes:m.notes,text:m.text,version:m.version})).digest('hex')});
 const p={generation:1,selfId:self.id,baseVersion:self.version,kind:'talk',text:'合成核对😀',materialIds:[materials[0].id],expectedMaterialRefs:[ref(materials[0])],capabilityPolicy:'none'};
 const before=snapshot();h.faults.beforeRun=()=>{throw Error('Preflight attempted a SQL write');};h.faults.beforeBatch=()=>{throw Error('Preflight attempted a batch');};const check=(await success('POST','/runs/preflight',p)).preflight;h.faults.beforeRun=null;h.faults.beforeBatch=null;
 eq(snapshot(),before,'preflight is strictly read-only');eq(calls,0);eq(check.fits,true);eq(check.limit,18000);eq(check.materials[0].id,materials[0].id);eq(check.materials[0].hash,p.expectedMaterialRefs[0].hash);eq(check.materials[0].bodyChars,materials[0].text.length);eq(check.replyLimit,1200);eq(Object.values(check.contributions).reduce((a,b)=>a+b,0),check.serializedChars);
 ok(!JSON.stringify(check).includes(materials[0].text),'only counts and refs returned');ok(!JSON.stringify(check).includes('合成背景'),'no private context returned');
 const run=(await success('POST','/runs',{...p,operationId:id(),expectedContextHash:check.contextHash})).run;eq(run.status,'ready');eq(calls,1);eq(check.contextHash,hash(actual));eq(check.serializedChars,JSON.stringify(actual).length);ok(!JSON.stringify(actual).includes(materials[4].text),'unselected source body not supplied');
 await success('POST',`/runs/${run.id}/stop`,{generation:1,operationId:id()});
 const five=await req('POST','/runs/preflight',{...p,materialIds:materials.map(m=>m.id),expectedMaterialRefs:materials.map(ref)});eq(five.data.error?.code,'material_selection_limit');eq(calls,1);
 const wide={...p,text:'字'.repeat(4000),materialIds:materials.slice(0,4).map(m=>m.id),expectedMaterialRefs:materials.slice(0,4).map(ref)};
 const full=(await success('POST','/runs/preflight',wide)).preflight;eq(full.fits,false);ok(full.serializedChars>18000);eq(full.materials.length,4);const noWrite=snapshot();const blocked=await req('POST','/runs',{...wide,operationId:id(),expectedContextHash:full.contextHash});eq(blocked.data.error?.code,'context_budget');eq(snapshot(),noWrite);eq(calls,1,'over-budget fails before provider/quota/user event');
 const stale=(await success('POST','/runs/preflight',p)).preflight;
 await success('POST','/materials',{generation:1,operationId:id(),selfId:self.id,title:'新增目录',text:'不选正文不供给。',attitude:'later'});
 const staleBefore=snapshot(),changed=await req('POST','/runs',{...p,operationId:id(),expectedContextHash:stale.contextHash});eq(changed.data.error?.code,'context_preflight_changed');eq(snapshot(),staleBefore);eq(calls,1);
 const oldRef=await req('POST','/runs/preflight',{...p,expectedMaterialRefs:[{...p.expectedMaterialRefs[0],version:2}]});eq(oldRef.data.error?.code,'material_selection_changed');
 const other=await req('POST','/runs/preflight',p,{owner:'a4-other-synthetic'});eq(other.status,404);eq(snapshot(),staleBefore,'other owner read does not initialize account');
 const wrongGen=await req('POST','/runs/preflight',{...p,generation:2});eq(wrongGen.data.error?.code,'generation_changed');
 const wrongSelf=await req('POST','/runs/preflight',{...p,baseVersion:2});eq(wrongSelf.data.error?.code,'self_version');
 const beforeMaterialChange=(await success('POST','/runs/preflight',p)).preflight;
 await success('PATCH','/materials/'+materials[0].id,{generation:1,operationId:id(),baseVersion:materials[0].version,attitude:'different'});
 const afterMaterialChange=snapshot(),staleSend=await req('POST','/runs',{...p,operationId:id(),expectedContextHash:beforeMaterialChange.contextHash});eq(staleSend.data.error?.code,'material_selection_changed');eq(snapshot(),afterMaterialChange);eq(calls,1,'changed selected version never silently replaces the previously checked text');
 // Count the exact JSON string representation, including CJK, emoji and escaping.
 for(const content of ['中','😀','\\n\"'])for(const total of [18000,18001]){const ctx={input:content};const pad=total-JSON.stringify({...ctx,pad:''}).length;ctx.pad='字'.repeat(pad);const budget=h.model.measureModelContext(ctx);eq(budget.serializedChars,total);eq(budget.fits,total===18000);eq(Object.values(budget.contributions).reduce((a,b)=>a+b,0),total);}
 const result={passed:true,checks,httpRequests,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0};mkdirSync('outputs/a4',{recursive:true});writeFileSync('outputs/a4/preflight-result.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}finally{h.cleanup();}
