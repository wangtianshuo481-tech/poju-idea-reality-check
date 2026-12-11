import assert from 'node:assert/strict';import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync}from'node:fs';import{tmpdir}from'node:os';import{join,resolve}from'node:path';import{spawnSync}from'node:child_process';
import {prepare,importEvidence,fixedCases,digest,refresh}from'./model-comparison.mjs';
const dir=mkdtempSync(join(tmpdir(),'a47-comparison-')),suite=fixedCases(),out=join(dir,'complete');let checks=0,network=0;const before=globalThis.fetch;globalThis.fetch=async()=>{network++;throw Error('No network is permitted in this test');};
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},reject=(fn,re)=>{assert.throws(fn,re);checks++;},read=p=>JSON.parse(readFileSync(p,'utf8'));
const prices={confirmedByOperator:true,model:'synthetic-evaluation-fixture',currency:'USD',inputPerMillion:100,cachedInputPerMillion:50,outputPerMillion:200,maximumTotalMicros:1000,source:'SYNTHETIC TEST FIXTURE: not a provider quote',checkedOn:'2026-11-20'};
function record(caseId,arm,target=out){const input=read(join(target,'inputs',caseId+'.json')),base={caseId,arm,inputHash:input.inputHash,status:'completed',origin:'synthetic_fixture',model:prices.model,providerRequestCount:1,maxOutputTokens:input.maxOutputTokens,durationMs:25,output:fixedCases().cases.find(c=>c.id===caseId).mustInclude.join('；')+'\n完整测试成品。\n````\nliteral\n````',receipt:{id:'synthetic-receipt-'+caseId+'-'+arm},usage:{input:120,cached:20,output:50},costMicros:1};return arm==='product'?{...base,product:{sourceCommit:'a'.repeat(40),version:'synthetic-version-not-production',method:{id:input.method.id,revision:input.method.revision,contentHash:input.method.contentHash}}}:{...base,method:null};}
try{
 const p=prepare(out,{env:{}});eq(p.status,'blocked');eq(p.passed,false);eq(p.execution.providerCalls,0);eq(p.execution.reasons,['existing_model_credential_unavailable']);eq(p.requiredCaptures,8);eq(suite.cases.length*2,8);eq(suite.maximumProviderRequests,8);
 for(const c of suite.cases){const input=read(join(out,'inputs',c.id+'.json'));eq(input.input,c.prompt);eq(input.inputHash,digest(c.prompt));eq(input.plainBaseline.method,null);eq(input.method.id,c.methodId);}
 const x=prepare(join(dir,'execute'),{execute:true,env:{}});eq(x.execution.status,'blocked');eq(x.execution.requested,true);eq(x.execution.automaticRetry,false);eq(x.execution.automaticRepair,false);eq(x.execution.reasons.includes('human_confirmed_prices_unavailable'),true);eq(x.execution.reasons.includes('live_product_session_and_ledger_capture_required'),true);
 const fake=prepare(join(dir,'fake-env'),{execute:true,env:{OPENAI_API_KEY:'REDACTED'},prices});eq(fake.execution.status,'blocked');eq(fake.execution.reasons,['live_product_session_and_ledger_capture_required']);eq(readFileSync(join(dir,'fake-env','execution-status.json'),'utf8').includes('fixture-only-never-persisted'),false);
 const cli=spawnSync(process.execPath,['scripts/remaining/model-comparison.mjs','--out',join(dir,'cli'),'--execute'],{cwd:resolve('.'),encoding:'utf8',env:{...process.env,OPENAI_API_KEY:'',pojuai:''}});eq(cli.status,2);eq(JSON.parse(cli.stdout).execution.status,'blocked');eq(JSON.parse(cli.stdout).providerCallsByThisTool,0);
 const first=suite.cases[0].id,good=record(first,'product');
 reject(()=>importEvidence(out,{...good,inputHash:'f'.repeat(64)},prices),/fingerprint/);
 reject(()=>importEvidence(out,{...good,providerRequestCount:2},prices),/At most one/);
 reject(()=>importEvidence(out,{...good,maxOutputTokens:8000},prices),/output limit/);
 reject(()=>importEvidence(out,{...good,providerRequestCount:0},prices),/one request/);
 reject(()=>importEvidence(out,{...good,costMicros:9},prices),/cost differs/);
 reject(()=>importEvidence(out,good,{...prices,confirmedByOperator:false}),/human-confirmed/);
 reject(()=>importEvidence(out,good,{...prices,checkedOn:'2026-02-31'}),/checked date/);
 reject(()=>importEvidence(out,good,{...prices,apiKey:'REDACTED'}),/unsupported fields/);
 reject(()=>importEvidence(out,{...good,output:'sk-proj-'+'q'.repeat(50)},prices),/Credentials/);
 reject(()=>importEvidence(out,{...good,headers:{Authorization:'private credential'}},prices),/unsupported fields/);
 reject(()=>importEvidence(out,{...good,product:{...good.product,method:{...good.product.method,contentHash:'c'.repeat(64)}}},prices),/fingerprint/);
 reject(()=>importEvidence(out,{...record(first,'plain_same_model'),product:good.product},prices),/Plain baseline/);
 const added=importEvidence(out,good,prices);eq(added.importedCaptures,1);eq(added.syntheticFixtures,1);eq(added.providerCallsByThisTool,0);eq(added.passed,false);
 const file=join(out,'evidence',first+'.product.json'),frozen=readFileSync(file,'utf8');eq(read(file).output,good.output);eq(read(file).outputSha256,digest(good.output));eq(importEvidence(out,good,prices).importedCaptures,1);eq(readFileSync(file,'utf8'),frozen);
 reject(()=>importEvidence(out,{...good,output:good.output+'changed'},prices),/Frozen evidence conflict/);eq(readFileSync(file,'utf8'),frozen);
 writeFileSync(file,JSON.stringify({...read(file),output:'unrecorded on-disk change'}));reject(()=>refresh(out),/changed on disk/);writeFileSync(file,frozen);
 reject(()=>importEvidence(out,record(first,'plain_same_model'),{...prices,currency:'JPY'}),/Frozen evidence conflict/);
 const second=suite.cases[1].id,changed=record(second,'product');reject(()=>importEvidence(out,{...changed,product:{...changed.product,sourceCommit:'b'.repeat(40)}},prices),/release changed/);
 for(const c of suite.cases)for(const arm of ['product','plain_same_model']){if(c.id===first&&arm==='product')continue;importEvidence(out,record(c.id,arm),prices);}
 const done=read(join(out,'status.json'));eq(done.status,'awaiting_manual_review');eq(done.importedCaptures,8);eq(done.reportedCapturedProviderRequests,8);eq(done.providerCallsByThisTool,0);eq(done.humanReview,'pending');eq(done.strongSubstituteBlindReview,'not_run');eq(done.comparativeAdvantage,'not_established');eq(done.passed,false);
 const key=read(join(out,'private','blinding-key.json'));for(const c of suite.cases){eq(new Set(Object.values(key[c.id])).size,2);const blind=readFileSync(join(out,'blind',c.id+'.md'),'utf8');eq(blind.includes('sourceCommit'),false);eq(blind.includes('priceSnapshot'),false);eq(blind.includes(record(c.id,'product').output),true);eq(blind.includes('`````text'),true);eq(blind.includes('此作品是工具测试夹具，不是真实模型结果。'),true);}
 eq(readFileSync(join(out,'blind','review.csv'),'utf8').split('\n').filter(Boolean).length,1+4*2*5);
 const unknownDir=join(dir,'unknown');prepare(unknownDir,{env:{}});const unknown={...record(first,'product',unknownDir),status:'unknown',output:'结果未确认；保留已收到的部分。',usage:null,costMicros:null,heldMicros:50};let u=importEvidence(unknownDir,unknown,prices);eq(u.status,'incomplete_unknown');eq(u.unknownCostNotZero,true);eq(u.unknownCaptures,1);eq(read(join(unknownDir,'evidence',first+'.product.json')).heldMicros,50);
 reject(()=>importEvidence(unknownDir,record(first,'product',unknownDir),prices),/Frozen evidence conflict/);eq(read(join(unknownDir,'status.json')).unknownCaptures,1);
 const truncatedDir=join(dir,'truncated');prepare(truncatedDir,{env:{}});importEvidence(truncatedDir,{...record(first,'product',truncatedDir),output:'只有承诺，稍后给你。'},prices);eq(read(join(truncatedDir,'evidence',first+'.product.json')).deterministicChecks.requiredLiteralLabels.every(v=>!v.present),true);eq(read(join(truncatedDir,'status.json')).passed,false);
 const capped=join(dir,'capped');prepare(capped,{env:{}});reject(()=>importEvidence(capped,record(first,'product',capped),{...prices,maximumTotalMicros:0}),/finite total budget/);
 eq(network,0);console.log(JSON.stringify({passed:true,checks,networkRequests:0,realProviderCalls:0,productionWrites:0,scope:'Tool contract, blocked live execution, exact captured-work preservation, dated-price/cost validation, frozen unknowns, metadata-only blinding and human rubric. Synthetic test outputs are not A47 results.'}));
}finally{globalThis.fetch=before;rmSync(dir,{recursive:true,force:true});}
