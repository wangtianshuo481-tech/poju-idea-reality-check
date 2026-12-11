// Offline A47 evidence preparation, import and metadata blinding. Never invokes a provider or a production API.
// A real product run needs an authenticated supported session and the actual budget ledger; this CLI does not forge it.
import '../b34/ts-hooks.mjs';
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomInt,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {GUIDE_METHODS_DATA,GUIDE_METHODS_SHA256} from '../../lib/unified/guide-methods-data.ts';
const casesPath=fileURLToPath(new URL('./model-comparison-cases.json',import.meta.url)),root=resolve(import.meta.dirname,'../..');
export const digest=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const requireValue=(v,message)=>{if(!v)throw Error(message);},integer=(n,max=1e12)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const read=path=>JSON.parse(readFileSync(path,'utf8'));
function atomic(path,data){mkdirSync(dirname(path),{recursive:true,mode:0o700});const tmp=path+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx'});renameSync(tmp,path);}
function once(path,data){if(existsSync(path)){requireValue(digest(read(path))===digest(data),'Frozen evidence conflict; no replacement or retry was performed');return false;}atomic(path,data);return true;}
const secretLike=value=>/\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b|Authorization\s*:\s*Bearer\b|OAI-Sites-Authorization/i.test(JSON.stringify(value));
const keys=(value,allowed,label)=>requireValue(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.includes(k)),label+' contains unsupported fields');
export function fixedCases(){return read(casesPath);}
function method(caseData){const m=GUIDE_METHODS_DATA.locales.zh.find(m=>m.id===caseData.methodId);requireValue(m,'Unknown frozen method');return{kind:'guide',id:m.id,revision:GUIDE_METHODS_DATA.release+':zh:'+GUIDE_METHODS_SHA256,contentHash:digest(m),definition:m};}
export function priceConfig(value){
 keys(value,['confirmedByOperator','model','currency','inputPerMillion','cachedInputPerMillion','outputPerMillion','maximumTotalMicros','source','checkedOn','unit'],'Price configuration');
 requireValue(value&&value.confirmedByOperator===true,'A human-confirmed dated price configuration is required');
 requireValue(typeof value.model==='string'&&value.model.length>0&&value.model.length<=100&&/^[A-Z]{3}$/.test(value.currency),'Invalid model or currency');
 for(const k of ['inputPerMillion','cachedInputPerMillion','outputPerMillion'])requireValue(integer(value[k],1e9),'Invalid price units; use integer micro-currency per million tokens');
 requireValue(integer(value.maximumTotalMicros)&&value.maximumTotalMicros>0,'A finite total budget is required');
 requireValue(typeof value.source==='string'&&value.source.length>0&&value.source.length<=500&&/^\d{4}-\d{2}-\d{2}$/.test(value.checkedOn),'Price source and checked date are required');
 const date=new Date(value.checkedOn+'T00:00:00Z');requireValue(Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value.checkedOn,'Invalid checked date');
 requireValue(!secretLike(value),'Credentials must not be written into evidence');return value;
}
export function prepare(out,{execute=false,env=process.env,prices=null}={}){
 out=resolve(out);const suite=fixedCases(),casesHash=digest(suite),p=join(out,'manifest.json');
 let sourceCommit=null,sourceDirty=null;try{sourceCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();sourceDirty=!!execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim();}catch{}
 const manifest={schemaVersion:1,suite:suite.suite,casesHash,maximumProviderRequests:8,maximumOutputTokens:suite.maximumOutputTokens,arms:['product','plain_same_model'],comparisonScope:'same reported model; ordinary instructions versus the selected product method',strongSubstituteBlindReview:'not_run',sourceAtPreparation:{commit:sourceCommit,dirty:sourceDirty},preparedAt:new Date().toISOString(),notes:suite.rules};
 if(existsSync(p)){requireValue(read(p).casesHash===casesHash,'Cases changed after preparation; create a new evidence directory');}else atomic(p,manifest);
 for(const c of suite.cases)once(join(out,'inputs',c.id+'.json'),{caseId:c.id,input:c.prompt,inputHash:digest(c.prompt),maxOutputTokens:suite.maximumOutputTokens,facts:c.facts,method:method(c),plainBaseline:{system:'Please produce the requested editable work. Use only the supplied facts, preserve uncertainty and restrictions, and do not perform external actions.',input:c.prompt,method:null},rubric:suite.rubric});
 if(!existsSync(join(out,'prices-template.json')))atomic(join(out,'prices-template.json'),{confirmedByOperator:false,model:null,currency:'USD',inputPerMillion:null,cachedInputPerMillion:null,outputPerMillion:null,maximumTotalMicros:null,source:null,checkedOn:null,unit:'integer micro-currency; rates per 1,000,000 tokens; 1 currency unit = 1,000,000 micros'});
 if(prices)once(join(out,'confirmed-prices.json'),priceConfig(prices));
 const reasons=[];if(!env.OPENAI_API_KEY&&!env.pojuai)reasons.push('existing_model_credential_unavailable');if(execute){if(!prices)reasons.push('human_confirmed_prices_unavailable');reasons.push('live_product_session_and_ledger_capture_required');}
 const execution={requested:execute,status:execute?'blocked':'not_run',reasons,providerCalls:0,productionWrites:0,automaticRetry:false,automaticRepair:false,capability:'offline_import_and_blinding_only'};atomic(join(out,'execution-status.json'),execution);
 return refresh(out);
}
function allEvidence(out){const suite=fixedCases(),rows=[];for(const c of suite.cases)for(const arm of ['product','plain_same_model']){const p=join(out,'evidence',c.id+'.'+arm+'.json');if(existsSync(p)){const row=read(p),{evidenceSha256,...body}=row;requireValue(row.caseId===c.id&&row.arm===arm&&row.outputSha256===digest(row.output)&&evidenceSha256===digest(body),'Frozen evidence was changed on disk; do not replace or retry');rows.push(row);}}return rows;}
export function importEvidence(out,record,prices){
 out=resolve(out);requireValue(existsSync(join(out,'manifest.json')),'Prepare the fixed suite first');requireValue(!secretLike(record),'Credentials must not be written into evidence');
 keys(record,['caseId','arm','inputHash','status','origin','model','providerRequestCount','maxOutputTokens','durationMs','output','receipt','product','method','usage','costMicros','heldMicros','errorCode'],'Capture');
 const suite=fixedCases(),c=suite.cases.find(c=>c.id===record.caseId);requireValue(c&&['product','plain_same_model'].includes(record.arm),'Unknown case or arm');
 requireValue(read(join(out,'manifest.json')).casesHash===digest(suite)&&record.inputHash===digest(c.prompt),'Input fingerprint mismatch');
 requireValue(['completed','failed','unknown','blocked'].includes(record.status),'Invalid captured status');
 requireValue(['operator_supplied_capture','synthetic_fixture'].includes(record.origin),'Capture origin must remain explicit');
 requireValue(typeof record.model==='string'&&record.model.length>0&&record.model.length<=100,'Reported model is required');
 requireValue(integer(record.providerRequestCount,1),'At most one request per case and arm; repairs/retries are outside this suite');
 requireValue(record.maxOutputTokens===suite.maximumOutputTokens,'Both arms must retain the frozen provider output limit');
 if(['completed','unknown'].includes(record.status))requireValue(record.providerRequestCount===1,'A completed or uncertain provider result counts as one request');
 if(record.status==='blocked')requireValue(record.providerRequestCount===0,'A pre-dispatch block cannot claim a sent request');
 requireValue(integer(record.durationMs,24*60*60*1000),'Captured duration is required');
 requireValue(typeof record.output==='string'&&record.output.length<=100000&&(record.status!=='completed'||record.output.trim().length>0),'Complete captured output is required');
 requireValue(record.receipt&&typeof record.receipt.id==='string'&&record.receipt.id.length>0&&record.receipt.id.length<=300,'Original request/operation receipt identifier is required, including an unknown local request identifier');
 keys(record.receipt,['id','responseHash'],'Receipt');if(record.receipt.responseHash!==undefined)requireValue(/^[a-f0-9]{64}$/.test(record.receipt.responseHash),'Invalid original response hash');
 if(record.arm==='product'){keys(record.product,['sourceCommit','version','method'],'Product');keys(record.product.method,['id','revision','contentHash'],'Product method');requireValue(record.product&&/^[a-f0-9]{40}$/.test(record.product.sourceCommit)&&typeof record.product.version==='string'&&record.product.version.length>0&&record.product.version.length<=100,'Product source commit and version are required');requireValue(record.product.method?.id===c.methodId&&record.product.method?.revision===method(c).revision&&record.product.method?.contentHash===method(c).contentHash,'Frozen method fingerprint mismatch');}
 else requireValue(record.method===null&&!Object.hasOwn(record,'product'),'Plain baseline cannot claim an adopted product method');
 let cost=null,held=null,usage=null,price=null;
 if(record.status==='completed'||record.costMicros!==null&&record.costMicros!==undefined){price=priceConfig(prices);requireValue(record.model===price.model,'Reported model differs from the confirmed price model');const u=record.usage;requireValue(u&&['input','cached','output'].every(k=>integer(u[k],1e9))&&u.cached<=u.input&&u.output<=suite.maximumOutputTokens&&(record.status!=='completed'||u.output>0),'Complete provider-reported token usage is required');usage={input:u.input,cached:u.cached,output:u.output};cost=Number((BigInt(u.input-u.cached)*BigInt(price.inputPerMillion)+BigInt(u.cached)*BigInt(price.cachedInputPerMillion)+BigInt(u.output)*BigInt(price.outputPerMillion)+999999n)/1000000n);requireValue(integer(record.costMicros)&&record.costMicros===cost,'Reported cost differs from token usage and frozen prices');}
 else{requireValue(record.costMicros===null,'Unknown cost must remain null');if(record.heldMicros!==undefined&&record.heldMicros!==null){price=priceConfig(prices);requireValue(integer(record.heldMicros)&&record.model===price.model,'Unknown reservation must use the confirmed model and currency');held=record.heldMicros;}}
 if(record.errorCode!==undefined)requireValue(/^[A-Za-z0-9_-]{1,100}$/.test(record.errorCode),'Use a bounded error classification, not raw upstream errors');
 if(price){once(join(out,'confirmed-prices.json'),priceConfig(prices));}
 const before=allEvidence(out),other=before.find(r=>r.caseId===c.id&&r.arm!==record.arm);if(other)requireValue(other.model===record.model,'Paired arms must report the same model');
 if(record.arm==='product')requireValue(before.filter(r=>r.arm==='product').every(r=>r.product.sourceCommit===record.product.sourceCommit&&r.product.version===record.product.version),'Product release changed within the frozen suite');
 const target=join(out,'evidence',c.id+'.'+record.arm+'.json'),saved={schemaVersion:1,...record,outputSha256:digest(record.output),usage,costMicros:cost,heldMicros:held,priceSnapshot:price?{model:price.model,currency:price.currency,inputPerMillion:price.inputPerMillion,cachedInputPerMillion:price.cachedInputPerMillion,outputPerMillion:price.outputPerMillion,source:price.source,checkedOn:price.checkedOn}:null,provenanceVerification:'operator_supplied_not_independently_verified',deterministicChecks:{fullOutputPresent:record.status==='completed'&&!!record.output,withinRequestedLength:record.output.length<=c.maximumCharacters,requiredLiteralLabels:c.mustInclude.map(text=>({text,present:record.output.includes(text)}))},humanReview:'pending'};
 saved.evidenceSha256=digest(saved);
 if(existsSync(target)){requireValue(digest(read(target))===digest(saved),'Frozen evidence conflict; unknown/failed results are not replaced or resent');return refresh(out);}
 const next=[...before,saved];requireValue(next.reduce((n,r)=>n+r.providerRequestCount,0)<=8,'Frozen suite request limit exceeded');if(price)requireValue(next.reduce((n,r)=>n+(r.costMicros??0)+(r.heldMicros??0),0)<=price.maximumTotalMicros,'Confirmed total cost/reservation budget exceeded');
 once(target,saved);return refresh(out);
}
const fence=text=>'`'.repeat(Math.max(3,...[...text.matchAll(/`+/g)].map(m=>m[0].length+1)));
export function refresh(out){
 out=resolve(out);const suite=fixedCases(),records=allEvidence(out),keyPath=join(out,'private','blinding-key.json');let key=existsSync(keyPath)?read(keyPath):{};
 const blindDir=join(out,'blind');mkdirSync(blindDir,{recursive:true,mode:0o700});
 for(const c of suite.cases){const pair=records.filter(r=>r.caseId===c.id);if(pair.length!==2)continue;if(!key[c.id]){const flip=randomInt(2);key[c.id]={A:flip?'product':'plain_same_model',B:flip?'plain_same_model':'product'};}requireValue(Object.keys(key[c.id]).length===2&&['A','B'].every(label=>['product','plain_same_model'].includes(key[c.id][label]))&&new Set(Object.values(key[c.id])).size===2,'Blinding key changed or is incomplete');
  let md=`# ${c.id}\n\n只隐藏来源元数据；成果原文不删改，正文自我标识可能暴露来源。不是完整双盲实验。\n\n## 固定输入\n\n${c.prompt}\n\n## 原始事实\n\n${c.facts.map(s=>'- '+s).join('\n')}\n`;
  for(const label of ['A','B']){const r=pair.find(r=>r.arm===key[c.id][label]),f=fence(r.output);md+=`\n## 作品 ${label}\n\n捕获状态：${r.status}。${r.origin==='synthetic_fixture'?'此作品是工具测试夹具，不是真实模型结果。':''}\n\n${f}text\n${r.output}\n${f}\n`;}
  writeFileSync(join(blindDir,c.id+'.md'),md,{mode:0o600});
 }
 atomic(keyPath,key);
 const csv='case_id,artifact,rubric_id,score_0_to_4,notes,reviewer_recorded_at\n'+suite.cases.flatMap(c=>['A','B'].flatMap(a=>suite.rubric.map(r=>[c.id,a,r.id,'','',''].join(',')))).join('\n')+'\n';
 if(!existsSync(join(blindDir,'review.csv')))writeFileSync(join(blindDir,'review.csv'),csv,{mode:0o600});
 const unknown=records.filter(r=>r.status==='unknown').length,complete=records.filter(r=>r.status==='completed').length,fixtures=records.filter(r=>r.origin==='synthetic_fixture').length;
 const status={status:unknown?'incomplete_unknown':records.length===8?'awaiting_manual_review':records.length?'incomplete_captures':'blocked',passed:false,requiredCaptures:8,importedCaptures:records.length,completedCaptures:complete,unknownCaptures:unknown,syntheticFixtures:fixtures,reportedCapturedProviderRequests:records.reduce((n,r)=>n+r.providerRequestCount,0),knownCostMicros:records.reduce((n,r)=>n+(r.costMicros??0),0),unknownCostNotZero:records.some(r=>r.costMicros===null),providerCallsByThisTool:0,productionWrites:0,humanReview:'pending',strongSubstituteBlindReview:'not_run',comparativeAdvantage:'not_established',metadataBlinding:'only; complete output remains unchanged',sourceProvenance:'unverified operator captures',execution:existsSync(join(out,'execution-status.json'))?read(join(out,'execution-status.json')):null};
 atomic(join(out,'status.json'),status);return status;
}
export async function main(argv=process.argv.slice(2),env=process.env){
 const value=name=>{const i=argv.indexOf(name);return i<0?null:argv[i+1];},out=value('--out');requireValue(out,'Use --out <new evidence directory>');
 const prices=value('--prices')?read(value('--prices')):null;let status=prepare(out,{execute:argv.includes('--execute'),env,prices});if(value('--import'))status=importEvidence(out,read(value('--import')),prices);
 console.log(JSON.stringify(status));return argv.includes('--execute')?2:0;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{process.exitCode=await main();}catch(e){console.error(JSON.stringify({status:'blocked',passed:false,code:'evidence_validation_failed',reason:String(e.message),providerCallsByThisTool:0,productionWrites:0}));process.exitCode=2;}}
