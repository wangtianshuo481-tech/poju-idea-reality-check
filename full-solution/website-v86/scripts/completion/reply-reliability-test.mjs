import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import ts from 'typescript';
let checks=0;const eq=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;},ok=(value,message)=>{assert.ok(value,message);checks++;};
const root=process.cwd(),dir=mkdtempSync(join(root,'.reply-reliability-')),digest=text=>createHash('sha256').update(text).digest('hex');
try{
 const zod=pathToFileURL(join(realpathSync(join(root,'node_modules/zod')),'index.js')).href;
 const files={'guidance-types':'lib/guidance-types.ts','grounding-types':'lib/grounding-types.ts','reply-evidence-schema':'lib/reply-evidence-schema.ts','grounding':'lib/server/grounding.ts',model:'lib/server/model.ts',store:'lib/server/store.ts','reply-reliability':'lib/server/reply-reliability.ts','reply-reliability-types':'lib/reply-reliability-types.ts','ai-usage':'lib/server/ai-usage.ts','ai-usage-types':'lib/ai-usage-types.ts','i18n-core':'lib/i18n/core.ts'};
 for(const [name,file]of Object.entries(files)){const source=readFileSync(join(root,file),'utf8').replace(/from ['"]zod['"]/g,`from '${zod}'`).replace(/from ['"](?:\.\.\/)+i18n\/core['"]/g,"from './i18n-core.mjs'").replace(/from ['"](?:\.\/|\.\.\/)(guidance-types|grounding-types|grounding|reply-evidence-schema|model|store|reply-reliability|reply-reliability-types|ai-usage|ai-usage-types)['"]/g,(_,key)=>`from './${key}.mjs'`);writeFileSync(join(dir,name+'.mjs'),ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);}
 const model=await import(pathToFileURL(join(dir,'model.mjs')).href),rules=await import(pathToFileURL(join(dir,'reply-reliability.mjs')).href);
 const actor={id:'self-A',name:'合成甲',idea:'合成构想',boundaries:[],place:'atelier',position:'desk',activity:'rest',version:1};
 const material={id:'material-A',selfId:actor.id,title:'合成原文',text:'合成：最多每周3小时，不接受周末，仍在考虑，尚未决定。',attached:true,attitude:'reference',notes:'合成',origin:'owner_note',version:1};
 const context=model.modelInput([actor],'合成问题','talk',[],[],[material]);context.sourceSegments=[{id:'seg-A',sourceId:material.id,segmentId:'p1',page:1,start:0,end:material.text.length,textHash:digest(material.text)}];
 const response=value=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}],usage:{input_tokens:10,output_tokens:10,total_tokens:20}});
 const parse=value=>model.parseModelResponse(response(value),context,'talk');
 const block=(text,extra={})=>({kind:'paragraph',text,sourceIds:[],segmentIds:[],...extra});
 const v3=(blocks,nextActions=[])=>({blocks,nextActions});
 const rejects=(fn,code)=>{assert.throws(fn,error=>error.code===code);checks++;};
 let request=model.buildModelRequest({},context,'talk');eq(request.text.format.name,'island_chat_reply_v4');eq(request.text.format.schema.required,['blocks','nextActions']);eq(request.text.format.schema.properties.blocks.items.properties.segmentIds.items.enum,['seg-A']);ok(request.input[0].content.includes('图表数值')||request.input[0].content.includes('图值'));
 eq(model.buildModelRequest({},context,'talk','long_v1').max_output_tokens,6500);eq(model.buildModelRequest({},context,'talk','long_v1').text.format.name,'island_long_reply_v4');
 let parsed=parse(v3([block('第一段：保留原意。'),block('第二段：尚未决定。')]));eq(parsed.beats[0].line,'第一段：保留原意。\n\n第二段：尚未决定。');eq(parsed.replyEvidence,undefined);
 let finalized=await model.finalizeModelResult(parsed,{requireBlocks:true});eq(finalized.replyEvidence.contract,'blocks_v3');eq(finalized.replyEvidence.blocks[1].start,'第一段：保留原意。'.length+2);await rules.validateReplyEvidence(finalized.replyEvidence,finalized.beats[0].line);checks++;
 await assert.rejects(()=>rules.validateReplyEvidence(finalized.replyEvidence,finalized.beats[0].line+'篡改'),error=>error.code==='reply_evidence');checks++;
 const wrongHash=structuredClone(finalized.replyEvidence);wrongHash.blocks[0].textHash='a'.repeat(64);await assert.rejects(()=>rules.validateReplyEvidence(wrongHash,finalized.beats[0].line),error=>error.code==='reply_evidence');checks++;
 const wrongGap=structuredClone(finalized.replyEvidence);wrongGap.blocks[1].start--;await assert.rejects(()=>rules.validateReplyEvidence(wrongGap,finalized.beats[0].line),error=>error.code==='reply_evidence');checks++;
 const raw='const newline = "\\n";\nconst path = "C:\\new\\notes.txt";\n```';parsed=parse(v3([block('原样保留代码。'),{kind:'code',text:raw,sourceIds:[],segmentIds:[]}]));ok(parsed.beats[0].line.includes('````\n'+raw+'\n````'));ok(parsed.beats[0].line.includes('"\\n"'));finalized=await model.finalizeModelResult(parsed);await rules.validateReplyEvidence(finalized.replyEvidence,finalized.beats[0].line);checks++;
 parsed=parse(v3([block('这里是有依据的合成描述。',{sourceIds:[material.id],segmentIds:['seg-A']})],['review_sources']));eq(parsed.beats[0].sourceIds,[material.id]);eq(parsed.replyActions,['review_sources']);
 rejects(()=>parse(v3([block('不存在的来源。',{sourceIds:['foreign-source']})])),'source_out_of_scope');rejects(()=>parse(v3([block('未授权页段。',{sourceIds:[material.id],segmentIds:['foreign-segment']})])),'segment_out_of_scope');rejects(()=>parse(v3([block('缺少所属source。',{segmentIds:['seg-A']})])),'segment_out_of_scope');
 rejects(()=>parse(v3([block('不能执行未知动作。')],['execute_script'])),'model_schema');rejects(()=>parse(v3([block('重复动作。')],['paste_text','paste_text'])),'model_schema');rejects(()=>parse(v3([{...block('不接受未知字段。'),page:999}])),'model_schema');
 rejects(()=>parse(v3([block('字'.repeat(1201))])),'reply_too_long');eq(model.parseModelResponse(response(v3([block('字'.repeat(1500))])),context,'talk','long_v1').beats[0].line.length,1500);rejects(()=>model.parseModelResponse(response(v3([block('字'.repeat(3001))])),context,'talk','long_v1'),'reply_too_long');
 eq(parse({reply:'旧v2原文\\n保持字面。',sourceIds:[]}).beats[0].line,'旧v2原文\\n保持字面。');eq(parse({sceneNote:'',beats:[{actorId:actor.id,action:'look',target:'desk',line:'旧动作协议原文。',reason:'合成',sourceIds:[]}]}).beats[0].line,'旧动作协议原文。');
 const legacyParsed=parse({reply:'旧v2兼容读取不等于新运行可用。',sourceIds:[]});eq((await model.finalizeModelResult(legacyParsed)).replyEvidence,undefined);await assert.rejects(()=>model.finalizeModelResult(legacyParsed,{requireBlocks:true}),error=>error.code==='reply_contract');checks++;
 const manifest=context.runtimeCapabilities;eq(manifest.find(item=>item.id==='image_understanding').state,'unavailable');eq(manifest.find(item=>item.id==='scheduled_notification').state,'unavailable');eq(manifest.find(item=>item.id==='selected_text').state,'available');eq(model.modelInput([actor],'无材料','talk',[],[],[]).runtimeCapabilities.find(item=>item.id==='selected_text').state,'needs_input');
 rejects(()=>parse(v3([block('请上传截图，我就能提取图2的数值。')],['paste_text'])),'reply_capability_mismatch');rejects(()=>parse(v3([block('我已经设置明天的提醒。')])),'reply_capability_mismatch');rejects(()=>parse(v3([block('我已为你生成Word附件。')])),'reply_capability_mismatch');eq(parse(v3([block('图片理解尚未接通，请粘贴可选取文字或图注。')],['paste_text'])).replyActions,['paste_text']);
 const revision=owner=>({ownerInputs:[{spans:[{text:owner}]}],requestSpans:[{text:'只改语气，不改变条件。'}]});context.revision=revision('只是考虑，尚未决定；最多每周3小时，不接受周末。');
 parsed=parse(v3([block('仍在考虑，尚未决定；每周最多3小时，不接受周末。')]));eq(parsed.replyChecks.checkedConstraints,3);eq(parsed.replyChecks.semanticVerification,'not_performed');
 rejects(()=>parse(v3([block('我想申请，每周最多3小时，不接受周末。')])),'reply_condition_mismatch');rejects(()=>parse(v3([block('仍在考虑，每周最多5小时，不接受周末。')])),'reply_condition_mismatch');rejects(()=>parse(v3([block('仍在考虑，每周最多3小时，周末不方便。')])),'reply_condition_mismatch');rejects(()=>parse(v3([block('仍在考虑，每周最多3小时，不接受周末，时间灵活。')])),'reply_condition_mismatch');
 eq(parse(v3([block('I am still considering and have not decided; at most three hours per week, no weekends.')])).replyChecks.checkedConstraints,3);eq(parse(v3([block('まだ検討中で未定です。週3時間まで、週末はできません。')])).replyChecks.checkedConstraints,3);
 context.revision=revision('尚未决定，最多每周7小时，不接受夜班。');eq(parse(v3([block('仍在考虑，每周最多7小时，不接受夜班。')])).replyChecks.checkedConstraints,3);rejects(()=>parse(v3([block('已经决定，每周最多7小时，不接受夜班。')])),'reply_condition_mismatch');
 context.revision={ownerInputs:[{spans:[{text:'尚未决定，最多每周3小时，不接受周末。'}]}],requestSpans:[{text:'现在已经决定，改为每周最多5小时，现在接受周末。'}]};eq(parse(v3([block('现在已经决定，每周最多5小时，可以接受周末。')])).replyChecks.checkedConstraints,1);
 finalized=await model.finalizeModelResult(parsed);eq(finalized.replyEvidence.checks.checkedConstraints,3); // retained parsed valid prior specimen
 const fileCapability=rules.runtimeCapabilityManifest(false).find(c=>c.id==='binary_word');eq(fileCapability.state,'manual_action_only');ok(fileCapability.description.includes('下载成果文件'));for(const claim of ['我已经生成PDF文件。','我已创建PPTX附件。','我已为你生成Word文件。']){assert.throws(()=>rules.checkCapabilityPromises(claim),e=>e.code==='reply_capability_mismatch');checks++;}
 // Batch 4: a selected teaching method follows this turn's intent and does not force a course.
 {const ctx2=model.modelInput([actor],'只要一份成果，不想上课。','talk',[],[],[]);const sys=model.buildModelRequest({},ctx2,'talk').input[0].content;ok(sys.includes('用户只要成果或一次帮助时直接交付，不附加测验或课程'),'Teaching steps follow intent');ok(sys.includes('不替其做完'),'Learners are not done-for');}
 // F27: unexecutable screenshot paths are rejected; text-paste guidance and limitations stay allowed.
 for(const claim of ['把截图发给我，我帮你看。','没有问题，发截图给我，我来看一下。','拍张照片发给我，我帮你识别。','Send me the screenshot and I will check it.','上传图片后我就能读取里面的表格。']){assert.throws(()=>rules.checkCapabilityPromises(claim),e=>e.code==='reply_capability_mismatch',claim);checks++;}
 for(const fine of ['请把截图里的文字贴给我，我帮你看。','图片理解尚未接通，请粘贴可选取文字或图注。','没有截图也没关系，直接描述即可。','如果你把内容发给我，我帮你看。','截图里的数值请你自己核对。','我没有图片识别能力，发截图给我也无法读取。']){rules.checkCapabilityPromises(fine);checks++;}
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,syntheticProviderCalls:0,productionWrites:0,scope:'Actual model request/parser/evidence and deterministic explicit revision patterns; no live semantic, universal factuality or device claim.'}));
}finally{rmSync(dir,{recursive:true,force:true});}
