import assert from 'node:assert/strict';
import './b34/ts-hooks.mjs';
const {BREAKTHROUGH_METHODS,METHOD_BUNDLE_VERSION}=await import('../lib/breakthrough-method-catalog.ts');
const {selectBreakthroughMethods,breakthroughGuidance,BREAKTHROUGH_GUIDANCE_LIMIT}=await import('../lib/breakthrough-methods.ts');
import {createIslandHost} from './island-test-host.mjs';

let checks=0;
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const eq=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;};
eq(BREAKTHROUGH_METHODS.length,63,'all bundled methods are available');
eq(new Set(BREAKTHROUGH_METHODS.map(x=>x.id)).size,63,'no duplicate methods');
eq(METHOD_BUNDLE_VERSION,'2026-11-21.3','fixed reviewed bundle version');
for(const request of ['我只想倾诉，先别分析','just listen','ただ聞いてください'])
 eq(breakthroughGuidance(request),'','listening must not trigger a plan');
eq(breakthroughGuidance('翻译这句话：decision making'),'','a translation remains a translation');
eq(breakthroughGuidance('今天心情不错'),'','ordinary conversation is not forced into a method');
eq(breakthroughGuidance('怎么破局','auto',{id:'my-own-method'}),'','explicit selection takes priority');
const information=selectBreakthroughMethods('信息价值：继续调研能改变选择吗？','decide');
ok(information.methods.some(x=>x.id==='poju-value-information'),'information request reaches value-of-information method');
const stress=selectBreakthroughMethods('深度不确定，没有概率，需要稳健决策和情境压力测试','decide');
ok(stress.methods.some(x=>x.id==='poju-stress-test-paths'),'unknown probabilities reach robust comparison');
for(const request of ['我该怎么办，陷入困境','信息价值，继续调研','目标已经退出，不再投入','预算有限，先试行再承诺','资源组合与人脉求助','复盘，一次结果究竟说明什么']){
 const route=selectBreakthroughMethods(request);
 ok(route.methods.length<=3,'at most three methods per turn');
 ok(route.methods.every(x=>x.audience!=='developer'),'developer integration instructions stay out of user chat');
 const guidance=breakthroughGuidance(request);
 ok(guidance.length<=BREAKTHROUGH_GUIDANCE_LIMIT,'supplement fits its reserved prompt budget');
 ok(route.methods.every(x=>guidance.includes(x.id)),'long methods cannot suppress selected instructions');
 if(guidance)ok(guidance.includes('不得写进sourceIds或segmentIds'),'method references do not become user evidence');
}
const h=await createIslandHost({owner:'breakthrough-synthetic-owner'});
try{
 const body=h.model.buildModelRequest({OPENAI_MODEL:'synthetic-test-model'},{input:'如何破局，预算有限，想先试行再投入',actors:[],memories:[],materials:[],sourceSegments:[],sourceIds:[],events:[],allowedActions:[]},'talk');
 ok(body.input[0].content.includes('破局方法支持'),'ordinary avatar chat receives reviewed methods');
 ok(body.input[0].content.includes('不能声称实际执行未接通工具'),'method routing cannot add execution claims');
 const explicit=h.model.buildModelRequest({OPENAI_MODEL:'synthetic-test-model'},{input:'如何破局',actors:[],memories:[],materials:[],sourceSegments:[],sourceIds:[],events:[],allowedActions:[],activeSkill:{id:'chosen',instructions:'my chosen method'}},'talk');
 ok(!explicit.input[0].content.includes('破局方法支持'),'actual provider request preserves explicit method priority');
}finally{h.cleanup();}
console.log(JSON.stringify({suite:'poju-breakthrough-methods',checks,passed:true,scope:'synthetic routing and actual prompt assembly; no paid provider call'}));
