import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
const h=await createIslandHost({owner:'a12-provider-errors-synthetic-owner'}),originalFetch=globalThis.fetch;
const secret='REDACTED';
let checks=0,transportCalls=0,httpCalls=0,mode='invalid-json';
const eq=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;},ok=(value,message)=>{assert.ok(value,message);checks++;};
const valid=()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'合成答复：只核对错误处理，没有真实外部操作。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:13,output_tokens:17,total_tokens:30}});
const response=()=>{
 if(mode==='invalid-json')return new Response(secret+' not JSON',{status:200,headers:{'content-type':'application/json','x-request-id':'req_synthetic_private'}});
 if(mode==='empty')return new Response('',{status:200});
 if(mode==='whitespace')return new Response(' \n\t ',{status:200});
 if(mode==='no-body')return new Response(null,{status:204});
 if(mode==='null-json')return new Response('null',{status:200});
 if(mode==='array-json')return new Response('[]',{status:200});
 if(mode==='unauthorized')return new Response(secret,{status:401});
 if(mode==='forbidden')return new Response(secret,{status:403});
 if(mode==='rate')return new Response(secret,{status:429});
 if(mode==='server')return new Response(secret,{status:503});
 if(mode==='redirect')return new Response(secret,{status:302,headers:{location:'https://example.invalid/'+secret}});
 if(mode==='network')throw Error(secret+' transport error');
 if(mode==='too-large')return new Response('x'.repeat(200001),{status:200});
 if(mode==='incomplete-limit')return Response.json({...valid(),status:'incomplete',incomplete_details:{reason:'max_output_tokens'}});
 if(mode==='incomplete-filter')return Response.json({...valid(),status:'incomplete',incomplete_details:{reason:'content_filter'}});
 if(mode==='incomplete-unknown')return Response.json({...valid(),status:'incomplete',incomplete_details:{reason:secret}});
 if(mode==='refusal')return Response.json({status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:secret}]}],usage:{input_tokens:2,output_tokens:3,total_tokens:5}});
 if(mode==='model-json')return Response.json({...valid(),output:[{type:'message',content:[{type:'output_text',text:secret+' not model JSON'}]}]});
 return Response.json(valid());
};
globalThis.fetch=async(url,options)=>{eq(url,'https://api.openai.com/v1/responses','Only the actual provider transport is intercepted');eq(options.redirect,'manual');transportCalls++;if(mode==='abort')return new Promise((_,reject)=>{options.signal.addEventListener('abort',()=>reject(Error(secret+' aborted')),{once:true});});return response();};
h.env.OPENAI_API_KEY='REDACTED';
h.setCaller(undefined); // Refresh the isolated HTTP boundary's environment copy.
const http=async(method,path,body,status=200)=>{httpCalls++;const reply=await h.http(method,path,body);eq(reply.status,status);return reply.json();};
const op=(fields={})=>({generation:1,operationId:crypto.randomUUID(),...fields});
async function directError(next,code,status=502){mode=next;const before=transportCalls;let error;try{await h.model.provider({...h.env,_aiUsage:{db:h.db,owner:h.owner,generation:1,operationId:crypto.randomUUID(),route:'talk',next:0}},{model:'synthetic-test-model',max_output_tokens:100},undefined,next==='abort'?1:40000);}catch(value){error=value;}ok(error,'Expected provider failure');eq(error.code,code,next+' classification');eq(error.status,status);ok(!error.message.includes(secret),'Upstream content must not leak through safe messages');eq(transportCalls,before+1,'Provider errors must not automatically repeat transport');}
try{
 // Original red case: HTTP200 malformed provider JSON is a decoding failure,
 // not a claim that the connection never reached the service.
 // Since migration 0020 every real-provider call needs an account usage scope; use the isolated account.
 await http('GET','/world');
 await directError('invalid-json','provider_output');
 for(const [next,code,status]of [['empty','provider_empty',502],['whitespace','provider_empty',502],['no-body','provider_empty',502],['null-json','provider_output',502],['array-json','provider_output',502],['unauthorized','provider_auth',503],['forbidden','provider_auth',503],['rate','provider_rate',429],['server','provider_error',502],['redirect','provider_error',502],['network','provider_network',502],['abort','provider_timeout',502],['too-large','provider_too_large',502]])await directError(next,code,status);
 const actor=(await http('POST','/selves',op({name:'合成错误分类分身',idea:'仅用于隔离错误分类，不是真实用户资料。'}))).self;
 for(const [next,code]of [['invalid-json','provider_output'],['empty','provider_empty'],['unauthorized','provider_auth'],['rate','provider_rate'],['server','provider_error'],['network','provider_network'],['incomplete-limit','model_output_limit'],['incomplete-filter','model_content_filter'],['incomplete-unknown','model_incomplete'],['refusal','model_refusal'],['model-json','model_json']]){
  mode=next;const world=await http('GET','/world?topics=1'),before=transportCalls,current=world.selves.find(x=>x.id===actor.id),text='合成错误核对 '+next+'：保留原话，不返回半稿。';
  const {run}=await http('POST','/runs',op({selfId:actor.id,baseVersion:current.version,kind:'talk',text,materialIds:[]}));eq(run.status,'failed');eq(run.error.code,code);eq(run.input,text);eq(run.beats,[]);ok(!JSON.stringify(run.error).includes(secret));eq(transportCalls,before+1,'Failed run has exactly one intercepted transport');
  const after=await http('GET','/world?topics=1');eq(after.events.filter(x=>x.runId===run.id&&x.type==='user').length,1);eq(after.events.filter(x=>x.runId===run.id&&x.type==='speech').length,0,'No speech or partial output is committed');eq(after.memories.length,0);await http('GET','/runs/'+run.id);eq(transportCalls,before+1,'Readback does not repeat provider');
 }
 mode='valid';const w=await http('GET','/world?topics=1'),current=w.selves.find(x=>x.id===actor.id),before=transportCalls;
 let {run}=await http('POST','/runs',op({selfId:actor.id,baseVersion:current.version,kind:'talk',text:'合成正常回复可完整交付。',materialIds:[]}));eq(run.status,'ready');eq(run.usage,{inputTokens:13,outputTokens:17,totalTokens:30});eq(transportCalls,before+1);({run}=await http('POST','/runs/'+run.id+'/advance',op({expectedIndex:0})));eq(run.status,'completed');const after=await http('GET','/world?topics=1');eq(after.events.filter(x=>x.runId===run.id&&x.type==='speech').length,1);eq(transportCalls,before+1,'Advancing a saved response never dispatches another provider request');
 console.log(JSON.stringify({passed:true,checks,httpCalls,syntheticTransportCalls:transportCalls,realProviderCalls:0,productionWrites:0,scope:'Actual provider fetch boundary with intercepted HTTP responses, actual HTTP/SQLite run failures and successful v3 delivery; errors do not repeat requests or commit speech. No provider metadata persistence or real-model quality claim.'}));
}finally{globalThis.fetch=originalFetch;h.cleanup();}
