import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0,httpCalls=0,providerCalls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const id=()=>crypto.randomUUID(),operation=fields=>({generation:1,operationId:id(),...fields});
const paragraph=(text,sourceIds=[],segmentIds=[])=>({kind:'paragraph',text,sourceIds,segmentIds});
let mode='normal',structuredTransport;const seen=[];
const host=await createIslandHost({owner:'completion-reliability-owner',caller:async body=>{providerCalls++;const context=JSON.parse(body.input[1].content);seen.push(context);let blocks=[paragraph('合成：仍在考虑，尚未决定；每周最多3小时，不接受周末。')],nextActions=[];
 if(mode==='bad-revision')blocks=[paragraph('合成：我想申请，时间灵活，每周最多5小时。')];
 if(mode==='image-promise')blocks=[paragraph('请上传截图，我就能提取图2的数值。')];
 if(mode==='structured')blocks=[paragraph('第一段保留原意。'),paragraph('第二段保留未决定状态。'),{kind:'code',text:'const literal = "\\n";\nC:\\new\\notes',sourceIds:[],segmentIds:[]}];
 if(mode==='long')blocks=Array.from({length:5},(_,n)=>paragraph('第'+(n+1)+'节：'+['问题范围','已有依据','可行方案','限制条件','核对方法'][n]+'。'+'合成内容，仅用于隔离长文合同验证，不是用户经历。'.repeat(13)));
 if(mode==='segment'){const segment=context.sourceSegments[0];blocks=[paragraph('这段合成描述按明确选择的文字供给。',[segment.sourceId],[segment.id])];nextActions=['review_sources'];}
 const text=JSON.stringify(mode==='legacy'?{reply:'旧合同结果不能绕过本轮 v3 检查。',sourceIds:[]}:{blocks,nextActions});if(mode==='structured')structuredTransport=text;
 return{status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}],usage:{input_tokens:20,output_tokens:20,total_tokens:40}};}});
async function http(method,path,body,status=200){httpCalls++;const response=await host.http(method,path,body),value=await response.json();eq(response.status,status,JSON.stringify(value.error));return value;}
const world=()=>http('GET','/world?topics=1');
async function start(selfId,text,extra={}){const w=await world(),actor=w.selves.find(item=>item.id===selfId);return(await http('POST','/runs',operation({selfId,baseVersion:actor.version,kind:'talk',text,materialIds:[],capabilityPolicy:'none',...extra}))).run;}
const advance=run=>http('POST','/runs/'+run.id+'/advance',operation({expectedIndex:0}));
try{
 const A=(await http('POST','/selves',operation({name:'合成甲',idea:'只讨论考虑中的可能性'}))).self;
 const beforeRejectedInputs=providerCalls;
 for(const text of ['请参考这条已保存原话（记录 fabricated-id）：\n合成旧原话。','请继续修改这份成果（原记录 fabricated-id）：\n合成旧稿。'])await http('POST','/runs',operation({selfId:A.id,baseVersion:A.version,kind:'explore',text,materialIds:[]}),400);
 for(const extra of [{contextReceipt:{}},{sourceSegments:[]},{replyEvidence:{}}])await http('POST','/runs',operation({selfId:A.id,baseVersion:A.version,kind:'talk',text:'合成：客户端不能提供服务器证据。',materialIds:[],...extra}),400);
 eq(providerCalls,beforeRejectedInputs,'Non-talk saved-quote wrappers and client-forged server evidence fail before dispatch');
 const original='合成原始表达：仍在考虑，尚未决定；最多每周3小时，不接受周末。';
 const first=await start(A.id,original);eq(first.status,'ready');eq(first.replyEvidence.contract,'blocks_v3');eq(first.replyEvidence.blocks.length,1);await advance(first);
 let w=await world();const firstSpeech=w.events.find(event=>event.runId===first.id&&event.type==='speech');ok(firstSpeech);
 const revision='只改得热情一点，不改变条件。\n\n请继续修改这份成果（原记录 '+firstSpeech.id+'）：\n'+firstSpeech.text;
 mode='bad-revision';let run=await start(A.id,revision);eq(run.status,'failed');eq(run.error.code,'reply_condition_mismatch');w=await world();eq(w.events.filter(event=>event.runId===run.id&&event.type==='speech').length,0);eq(w.memories.length,0);
 mode='normal';run=(await http('POST','/runs/'+run.id+'/retry',operation({}))).run;eq(run.status,'ready');eq(run.attempt,2);eq(run.replyEvidence.checks.checkedConstraints,3);eq(run.replyEvidence.checks.semanticVerification,'not_performed');await advance(run);w=await world();eq(w.events.filter(event=>event.runId===run.id&&event.type==='user').length,1);eq(w.events.filter(event=>event.runId===run.id&&event.type==='speech').length,1);
 mode='image-promise';run=await start(A.id,'没有图片正文时，请核对图2数值。');eq(run.status,'failed');eq(run.error.code,'reply_capability_mismatch');w=await world();eq(w.events.filter(event=>event.runId===run.id&&event.type==='speech').length,0);
 mode='legacy';run=await start(A.id,'合成：检查新任务不能降级为旧合同。');eq(run.status,'failed');eq(run.error.code,'reply_contract');w=await world();eq(w.events.filter(event=>event.runId===run.id&&event.type==='speech').length,0);
 mode='structured';run=await start(A.id,'合成：分两段并原样给代码。');eq(run.status,'ready');await advance(run);w=await world();const structuredSpeech=w.events.find(event=>event.runId===run.id&&event.type==='speech');ok(structuredSpeech.text.includes('第一段保留原意。\n\n第二段保留未决定状态。'));ok(structuredSpeech.text.includes('"\\n"'));eq(run.replyEvidence.blocks.length,3);const rules=await import(pathToFileURL(host.dir+'/reply-reliability.mjs').href);await rules.validateReplyEvidence(run.replyEvidence,structuredSpeech.text);checks++;
 const measure=text=>({systemChars:text.length,actualLF:(text.match(/\n/g)??[]).length,literalSlashN:(text.match(/\\n/g)??[]).length,sha256:createHash('sha256').update(text).digest('hex')});
 const decoded=JSON.parse(structuredTransport),transportLayers={providerOutputJSON:measure(structuredTransport),parsedCodeText:measure(decoded.blocks[2].text),boundBeat:measure(run.beats[0].line),persistedSpeechAndRendererInput:measure(structuredSpeech.text)};eq(transportLayers.boundBeat,transportLayers.persistedSpeechAndRendererInput,'binding to persisted rendering input has no second unescape or newline mutation');eq(decoded.blocks[2].text,'const literal = "\\n";\nC:\\new\\notes','exactly one JSON parse retains literal code escape and path');
 mode='long';run=await start(A.id,'合成：约1500字、五节完整说明。',{responseMode:'long_v1'});eq(run.status,'ready');ok(run.beats[0].line.length>=1500);ok(run.beats[0].line.length<=3000);eq(run.replyEvidence.blocks.length,5);await advance(run);w=await world();eq(w.events.find(event=>event.runId===run.id&&event.type==='speech').text,run.beats[0].line);
 const material=(await http('POST','/materials',operation({selfId:A.id,title:'合成引用文字',text:'合成唯一材料正文，未提供图片和真实人员资料。'}))).material;
 mode='segment';run=await start(A.id,'根据所选材料给一段说明。',{materialIds:[material.id]});eq(run.status,'ready');ok(run.sourceSegments.length>0);eq(run.replyEvidence.blocks[0].sourceIds,[material.id]);eq(run.replyEvidence.blocks[0].segmentIds,[run.sourceSegments[0].id]);await advance(run);
 const exported=await http('GET','/export');eq(exported.version,23);const stored=exported.data.runs.find(item=>item.id===run.id);eq(stored.replyEvidence,run.replyEvidence);eq(stored.sourceSegments,run.sourceSegments);
 const before=providerCalls;await http('GET','/runs/'+run.id);eq(providerCalls,before,'Readonly result restoration does not call provider');
 console.log(JSON.stringify({passed:true,checks,httpCalls,syntheticProviderCalls:providerCalls,realProviderCalls:0,productionWrites:0,transportLayers,scope:'Actual HTTP/SQLite/model request and v3 parser: revision failure and same-run retry, unavailable capability failure, legacy-contract rejection, structured newline/code preservation, five-part long text and source-segment evidence. Synthetic responses are not real semantic evaluation.'}));
}finally{host.cleanup();}
