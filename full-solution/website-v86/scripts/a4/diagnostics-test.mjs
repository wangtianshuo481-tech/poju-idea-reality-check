import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';
const h=await createIslandHost();let checks=0;
try{
 const context=h.model.modelInput([{id:'synthetic',name:'合成',boundaries:[],position:'door'}],'合成问题','talk',[],[],[]),response=value=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]});
 const reject=(value,code,ctx=context,raw=false)=>{assert.throws(()=>h.model.parseModelResponse(raw?value:response(value),ctx,'talk'),e=>e.code===code);checks++;};
 reject({reply:'',sourceIds:[]},'reply_empty');reject({reply:'字'.repeat(1201),sourceIds:[]},'reply_too_long');reject({reply:'合成',sourceIds:'bad'},'source_shape');reject({reply:'合成',sourceIds:['foreign']},'source_out_of_scope');reject({reply:'合成',sourceIds:[]},'actor_missing',{...context,actors:[]});
 reject({status:'incomplete',incomplete_details:{reason:'max_output_tokens'}},'model_output_limit',context,true);reject({status:'incomplete',incomplete_details:{reason:'content_filter'}},'model_content_filter',context,true);reject({status:'incomplete',incomplete_details:{reason:'unknown-private-sentinel'}},'model_incomplete',context,true);reject({status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'private sentinel'}]}]},'model_refusal',context,true);
 assert.equal(h.model.parseModelResponse(response({reply:'字'.repeat(1200),sourceIds:[]}),context,'talk').beats[0].line.length,1200);checks++;
 const legacy={beats:[{actorId:'synthetic',action:'look',target:'door',line:'字'.repeat(1201),reason:'合成',sourceIds:[]}],sceneNote:''};reject(legacy,'reply_too_long');reject({...legacy,beats:[{...legacy.beats[0],line:'合成',actorId:'foreign'}]},'actor_missing');
 let syntheticProviderCalls=0;const self=(await h.call('POST','/selves',{generation:1,operationId:crypto.randomUUID(),idea:'合成诊断分身'})).self;
 for(const [value,code]of [[{reply:'字'.repeat(1201),sourceIds:[]},'reply_too_long'],[{reply:'合成',sourceIds:['foreign-private-sentinel']},'source_out_of_scope'],[{status:'incomplete',incomplete_details:{reason:'max_output_tokens'}},'model_output_limit']]){
  h.setCaller(async()=>{syntheticProviderCalls++;return {...(value.status?value:response(value)),usage:{input_tokens:11,output_tokens:12,total_tokens:23}};});
  const original='合成原输入-'+code,operationId=crypto.randomUUID(),r=await h.http('POST','/runs',{generation:1,operationId,selfId:self.id,baseVersion:self.version,kind:'talk',text:original,materialIds:[],capabilityPolicy:'none'}),data=await r.json();assert.equal(r.status,200);checks++;assert.equal(data.run.status,'failed');checks++;assert.equal(data.run.error.code,code);checks++;assert.equal(data.run.input,original);checks++;assert.equal(data.run.operationId,operationId);checks++;assert.equal(data.run.usage.totalTokens,23);checks++;assert.equal(data.run.beats.length,0);checks++;
  const world=await h.call('GET','/world');assert.equal(world.events.filter(e=>e.type==='speech').length,0);checks++;assert.ok(!JSON.stringify(data.run.error).includes('foreign-private-sentinel'));checks++;
 }
 const result={passed:true,checks,syntheticProviderCalls,realProviderCalls:0,productionWrites:0};mkdirSync('outputs/a4',{recursive:true});writeFileSync('outputs/a4/diagnostics-result.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}finally{h.cleanup();}
