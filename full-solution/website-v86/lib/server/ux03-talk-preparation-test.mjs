import assert from 'node:assert/strict';
import {createIslandHost} from '../../scripts/island-test-host.mjs';
let checks=0,calls=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};const op=()=>crypto.randomUUID();
const bodies=[];const reply='这是一段用于验证长回复保存的合成文字，不是真实模型效果。\n\n'+('可以比较条件、保留否定和未知，不替本人决定。'.repeat(30));
const host=await createIslandHost({owner:'ux03-talk-owner',caller:async body=>{calls++;bodies.push(body);const c=JSON.parse(body.input[1].content);return{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:c.input==='too-long'?'字'.repeat(1201):reply,sourceIds:[],segmentIds:[]}],nextActions:[]})}]}],usage:{input_tokens:15,output_tokens:20,total_tokens:35}};}});
try{
 const {self:A}=await host.call('POST','/selves',{generation:1,operationId:op(),name:'求职方向合成A',idea:'A_ONLY_JOB_CONTEXT：仅考虑求职，保留学业。'});
 const {self:B}=await host.call('POST','/selves',{generation:1,operationId:op(),name:'升学方向合成B',idea:'B_PRIVATE_EDUCATION_SENTINEL，纯合成。'});
 const speak=async(actor,text)=>host.call('POST','/runs',{generation:1,operationId:op(),selfId:actor.id,baseVersion:actor.version,kind:'talk',text,materialIds:[]});
 let {run}=await speak(A,'请先解释一个问题，也允许之后换话题。');eq(run.status,'ready');eq(run.beats[0].line,reply);ok(reply.length>180&&reply.length<=1200,'long natural response exceeds old bubble instruction within existing safe storage contract');
 const system=bodies[0].input[0].content;ok(bodies[0].text.format.name==='island_chat_reply_v4'&&system.includes('自然完成')&&system.includes('不用人物动作'));ok(!system.includes('最多180汉字'),'ordinary chat no longer receives short-scene instruction');ok(system.includes('最多1200个系统字符'));ok(system.includes('不强迫行动、任务'));ok(system.includes('不声称已保存、记住、删除'),'state-claim protection remains');
 ok(!JSON.stringify(bodies[0]).includes('B_PRIVATE_EDUCATION_SENTINEL'),'A request cannot see B');
 await host.call('POST','/runs/'+run.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});
 let world=await host.call('GET','/world');const speech=world.events.find(e=>e.runId===run.id&&e.type==='speech');eq(speech.text,reply,'full reply persisted, not 180char preview');
 const A2=world.selves.find(s=>s.id===A.id);({run}=await speak(A2,'现在换一个普通话题。'));eq(run.status,'ready');ok(JSON.parse(bodies.at(-1).input[1].content).events.some(e=>e.text===reply),'next turn can see current-scoped prior reply');await host.call('POST','/runs/'+run.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});
 ({run}=await speak(B,'只看B自己的方向。'));eq(run.status,'ready');ok(!JSON.stringify(bodies.at(-1)).includes('A_ONLY_JOB_CONTEXT'));ok(!JSON.stringify(bodies.at(-1)).includes(reply),'B cannot see A response');await host.call('POST','/runs/'+run.id+'/advance',{generation:1,operationId:op(),expectedIndex:0});
 world=await host.call('GET','/world');const beforeSpeech=world.events.filter(e=>e.type==='speech').length;
 ({run}=await speak(world.selves.find(s=>s.id===A.id),'too-long'));eq(run.status,'failed');eq(run.error.code,'reply_too_long');eq((await host.call('GET','/world')).events.filter(e=>e.type==='speech').length,beforeSpeech,'out-of-contract output is not committed');
 const backup=await host.call('GET','/export');const restore=await createIslandHost({owner:'ux03-talk-restored'});try{await restore.call('POST','/import',{generation:1,operationId:op(),backup});const copy=await restore.call('GET','/export');eq(copy.data.events,backup.data.events,'long replies preserve exact original text on restore');eq((await restore.call('GET','/world')).ai.usedToday,0);}finally{restore.cleanup();}
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'actual isolated route/storage and request contract; not GPT parity or model semantics'}));
}finally{host.cleanup();}
