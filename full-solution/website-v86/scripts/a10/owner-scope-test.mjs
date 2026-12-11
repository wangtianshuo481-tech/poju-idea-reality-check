import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';

const h=await createIslandHost({owner:'a10-owner-A'}),op=()=>crypto.randomUUID();
let checks=0,httpRequests=0;
const equal=(a,b)=>{assert.deepEqual(a,b);checks++;};
try {
 const self=(await h.call('POST','/selves',{operationId:op(),generation:1,name:'合成双账号',idea:'隔离身份测试，不是本人经历。'})).self;
 await h.call('POST','/drafts',{generation:1,operationId:op(),selfId:self.id,baseVersion:0,text:'合成账号A未发送输入。',preparation:{version:1,lifecycleVersion:0,profileContextVersion:1,profileId:null,profileVersion:null,materials:[],policy:'none'}});
 const seed=await h.call('GET','/export');
 await h.call('POST','/import',{generation:1,operationId:op(),backup:seed});
 const a=await h.call('GET','/world?topics=1'),backup=await h.call('GET','/export');
 h.setOwner('a10-owner-B');
 await h.call('GET','/world?topics=1');
 await h.call('POST','/import',{generation:1,operationId:op(),backup});
 const b=await h.call('GET','/world?topics=1');
 equal(a.generation,b.generation);equal(a.selves[0].id,b.selves[0].id);equal(a.drafts,b.drafts);assert.notEqual(a.ownerKey,b.ownerKey);checks++;
 const before=await h.call('GET','/export');
 const stale={'X-Island-Expected-Owner':a.ownerKey};
 const cases=[['POST','/drafts',{generation:b.generation,operationId:op(),selfId:self.id,baseVersion:b.drafts[0].version,text:'旧页面不能写到新账号'}],['GET','/drafts?selfId='+self.id],['GET','/draft-operations/'+op()+'?generation=2&selfId='+self.id+'&requestHash='+'a'.repeat(64)],['POST','/runs',{generation:2,operationId:op(),selfId:self.id,baseVersion:b.selves[0].version,kind:'talk',text:'旧页面不得触发模型',materialIds:[]}]];
 for(const [method,path,body] of cases){const response=await h.http(method,path,body,{headers:stale});httpRequests++;equal(response.status,409);equal((await response.json()).error.code,'owner_changed');}
 const correct=await h.http('GET','/drafts?selfId='+self.id,undefined,{headers:{'X-Island-Expected-Owner':b.ownerKey}});httpRequests++;equal(correct.status,200);equal((await correct.json()).draft,b.drafts[0]);
 const unauth=await h.http('GET','/drafts?selfId='+self.id,undefined,{owner:null,headers:{'X-Island-Expected-Owner':b.ownerKey}});httpRequests++;equal(unauth.status,401);
 const after=await h.call('GET','/export');delete before.exportedAt;delete after.exportedAt;if(before.aiUsageEvidence)before.aiUsageEvidence.asOf='';if(after.aiUsageEvidence)after.aiUsageEvidence.asOf='';equal(before,after);
 const result={passed:true,checks,httpRequests,realProviderCalls:0,productionBusinessWrites:0,scope:'Actual HTTP trusted identity + two synthetic accounts importing identical IDs/generation; stale expected-owner page rejected before dispatch without writes.'};
 writeFileSync(new URL('../../outputs/a10/owner-scope.json',import.meta.url),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
} finally {h.cleanup();}
