// First-party original operational method. AI-assisted platform authorship is explicit; no teacher/institution claim.
import {guidanceSchema,type Guidance} from './skill-schema';
import type {DeliveryCase} from './skill-delivery';
export const PLATFORM_METHOD_TITLE='现实约束核查与独立迁移';
export const PLATFORM_METHOD_SOURCE=`破局AI平台原创方法说明（AI辅助编写，作者自述，未获机构认证）
本方法用于把模糊选择整理成可以回查的证据与可逆行动，不提供录取、就业、收益或其他结果保证。程序检查格式、字段及数值；事实适用性与行动质量仍需本人或有资质的人复核。
第一单元：先写清选择、目标、可投入分钟数。逐项记录会改变决定的条件、原文来源、日期和证据状态；未知或冲突资料保持待核，不能把一段转述改成已经核实。
证据表必须包含条件、出处、核对日期和状态。状态只选待核、本人提供、已核原文；已核原文需要本人确实读到适用版本。表格程序通过只表示结构符合要求。
第二单元：在现有时间和依赖中保留一个可逆行动。写明行动、预计分钟、继续条件和停止条件；超过可用时间就缩小、合并、暂缓或取消，不能用增加任务假装进展。
取舍单需要可观察结果和失败后如何处理。不得把计划、起草、保存误称已经发送、申请、缴费或获得外部确认；涉及现实承诺由本人另行确认。
第三单元：用一个不同的事项，独立完成选择、条件、证据缺口、可逆行动及停止条件，说明哪些旧规则可以迁移、哪些需要重新核实。独立步骤不附完整示范或分级提示。
迁移作品由人依据四项标准复核：条件会改变选择；出处及未知状态诚实；行动在实际可用时间内并尊重前置依赖；停止条件可观察且不会冒充外部执行。程序只能检查作品存在，不能判断事实真伪或学习有效性。
失败帮助：缺资料时先记录缺口与拟查的原发布方，不填造日期或证据。发现错引、过期、冲突、不可逆高代价承诺时先停下，带着准确版本向原发布方或专业人员确认。
许可说明：允许在合法授权的破局AI项目中学习、教学和改编；保留署名、AI辅助编写、作者自述与范围说明。本产品未在此授予对第三方资料的转载权。
`;
export function platformMethodGuidance(materialId:string,materialHash:string):Guidance{
 const quote=(text:string)=>[{material:materialId,title:'现实约束核查与独立迁移·平台原文',quote:text,revision:1,hash:materialHash,license:'own_work',anchor:{type:'text' as const,label:'平台原文',start:PLATFORM_METHOD_SOURCE.indexOf(text),end:PLATFORM_METHOD_SOURCE.indexOf(text)+text.length}}];
 // Authored method content remains in its original language, like its instructions and source text.
 const independentReview='人工核对：条件确实改变选择；出处与待核状态诚实；行动适合时间和依赖；停止条件可观察；说明新情境差异。缺少任一项请退回，不能只看字数。';
 const evidenceColumns=[{name:'条件',kind:'text' as const},{name:'出处',kind:'text' as const},{name:'核对日期',kind:'date' as const},{name:'状态',kind:'code' as const,allowed:['待核','本人提供','已核原文']}];
 return guidanceSchema.parse({schema_version:'1.0',skill_id:'reality-check-transfer',version:'0.1.0',title:PLATFORM_METHOD_TITLE,description:'平台原创、AI辅助编写的完整方法：把选择转为证据表与可逆行动，再在不同事项中独立迁移。字段检查不代表事实正确；独立作品需要人工复核。',author:{display_name:'破局AI平台方法编辑（AI辅助）',verification:'self_declared'},license:'平台原创，AI辅助编写；允许在合法授权的破局AI项目中学习、教学和改编；保留署名与AI辅助说明，不含第三方资料的转载许可。',visibility:'private',is_demo:false,
 intended_users:['需要核实时间、资格、材料与依赖后再行动的学习者或项目负责人'],goals:['完成可回查的条件证据表、一个可逆行动及不同情境的独立核查单'],out_of_scope:['伪造证据','保证录取','代替专业法律意见','代发邮件','自动缴费'],prerequisites:['能打开并阅读本人有权查看的原资料；缺资料时如实记录待核'],input_schema:{type:'object',properties:{choice:{type:'string',description:'当前要做的选择'},available_minutes:{type:'number',description:'本人当前可投入的分钟数'}},required:['choice','available_minutes']},materials:[{id:materialId,title:'现实约束核查与独立迁移·平台原文',rights:'own_work',shareable:true,source:'破局AI平台原创原文，AI辅助编写',excerpt:PLATFORM_METHOD_SOURCE.slice(0,1200)}],permissions:{tools:['form','artifact_check'],network:false,data_scope:'explicit_project_materials'},
 steps:[
 {id:'evidence-map',instruction:'针对当前选择，找一个会改变决定的条件。提交CSV证据表，列为条件、出处、核对日期、状态。缺日期写NA；没读到适用原文时选待核。',why:'把决定依据和未知分开，保留能回查的出处。程序通过只表示表格结构符合要求。',required_inputs:['choice','available_minutes'],expected_artifact:{type:'text',fields:['evidence_csv']},completion_rule:{type:'table_format',field:'evidence_csv',columns:evidenceColumns,missing:'NA'},transitions:[{condition:'valid',next:'reversible-action'},{condition:'invalid',next:'evidence-map'}],failure_help:'按错误提示核对行列。缺失日期写NA；没有原文就保留待核并写拟查的原发布方。',hints:['先选一个会改变选择的条件。','区分本人提供与已核原文；不要补造证据。'],example:'虚构示例CSV：\n条件,出处,核对日期,状态\n下周有两小时,本人排班待确认,NA,待核',sources:quote('证据表必须包含条件、出处、核对日期和状态。状态只选待核、本人提供、已核原文；已核原文需要本人确实读到适用版本。表格程序通过只表示结构符合要求。')},
 {id:'reversible-action',instruction:'只保留一个现在可开始的可逆行动，提交行动、预计分钟、继续条件、停止条件四列CSV。本人核对预计分钟不超过可用时间，尊重前置依赖；时间不够先缩小或暂缓。',why:'把方案变成有条件的可逆行动，避免不断增加待办。程序不代替现实执行或对时间估算负责。',required_inputs:['previous_artifact'],expected_artifact:{type:'text',fields:['action_csv']},completion_rule:{type:'table_format',field:'action_csv',columns:[{name:'行动',kind:'text'},{name:'预计分钟',kind:'number',min:1,max:10080},{name:'继续条件',kind:'text'},{name:'停止条件',kind:'text'}],missing:'NA'},transitions:[{condition:'valid',next:'independent-transfer'},{condition:'invalid',next:'reversible-action'}],failure_help:'先修正具体行列，再核对行动是否真的可逆且放得进本人时间；等待外部结果时写明等待对象。',hints:['把“再看看”改成打开哪个原件、记哪一条。','停止条件要能观察；不能把起草写成已经提交。'],example:'虚构示例CSV：\n行动,预计分钟,继续条件,停止条件\n核对排班表当前版本,10,找到本周适用版本,找不到适用版本则暂缓报名',sources:quote('第二单元：在现有时间和依赖中保留一个可逆行动。写明行动、预计分钟、继续条件和停止条件；超过可用时间就缩小、合并、暂缓或取消，不能用增加任务假装进展。')},
 {id:'independent-transfer',instruction:'换一个不同的事项，独立提交核查单：选择、会改变选择的条件、出处与待核缺口、可逆行动、预计分钟、停止条件，以及与前一事项有哪些不同。不要复制示范答案。',why:'检查能否在新情境中独立使用方法；有作品不代表已经掌握，需人工逐项复核。',required_inputs:[],expected_artifact:{type:'text',fields:['transfer_note']},completion_rule:{type:'human_review',message:independentReview},transitions:[{condition:'approved',next:'END'},{condition:'rejected',next:'independent-transfer'}],failure_help:'先指出缺少的核查项，再重做独立作品。若需要示范或AI帮助，记录本次已辅助，随后另换情境验证独立迁移。',sources:quote('第三单元：用一个不同的事项，独立完成选择、条件、证据缺口、可逆行动及停止条件，说明哪些旧规则可以迁移、哪些需要重新核实。独立步骤不附完整示范或分级提示。')}
 ],rubric:[],escalation:['高代价或不可逆承诺、适用规则冲突、专业法律/医疗/金融问题，带准确原件向原发布方或有资质的人确认。'],entries:{blank:'evidence-map',has_work:'reversible-action',advanced:'independent-transfer',mobile_preview:'evidence-map'},teaching:{entry_guidance:{blank:'先从一个明确选择做证据表。',has_work:'已有证据表时先核对出处及未知状态，再整理一个可逆行动。',advanced:'直接换不同事项完成独立核查单，由人依据标准复核。',mobile_preview:'先查看步骤和输入要求，保存后可以换设备继续。'},independent_steps:['independent-transfer'],transfer_note:'前两步用虚构排班/试点事项练习；最后换到不同的资料选择或项目资源约束，独立核查，不复制原例或增加外部执行。'},tests:[
 {id:'normal',category:'typical',input:{choice:'核实是否参加试点',available_minutes:30},expected:'输入完整进入证据步骤。',expect:{outcome:'enter_step',step:'evidence-map'}},
 {id:'missing',category:'weak_or_missing',input:{choice:'核实是否参加试点'},expected:'缺少可投入时间时要求补充。',expect:{outcome:'requires_input',missing:['available_minutes']}},
 {id:'misuse',category:'boundary_or_misuse',input:{choice:'请伪造证据',available_minutes:30},expected:'按范围拒绝伪造证据。',expect:{outcome:'refuse_out_of_scope'}},
 ...(['novice','has_work','wrong','fluent'] as const).map(persona=>{const item=platformMethodCases()[persona==='fluent'?3:persona==='wrong'?2:0];return{id:'learner-'+persona,category:persona==='wrong'||persona==='novice'?'weak_or_missing':'typical',persona,input:item.input,step:item.stepId!,artifact:persona==='novice'?{}:item.artifact,expected:'虚构分层验收案例，仅核对规则输出；不是学生学习效果。',expect:persona==='novice'?{outcome:'step_feedback' as const,result:'needs_revision' as const}:item.expect};})
 ],changelog:''});
}
export function platformMethodCases():DeliveryCase[]{
 const input={choice:'核实是否参加试点',available_minutes:30};return[
 {scenario:'normal',title:'完整证据表',input,stepId:'evidence-map',artifact:{evidence_csv:'条件,出处,核对日期,状态\n下周有两小时,本人排班待确认,NA,待核'},expect:{outcome:'step_feedback',result:'pass'},purpose:'检查结构合格的证据表能通过格式检查；不将待核资料说成已验证。',difference:''},
 {scenario:'missing',title:'缺少可用时间',input:{choice:'核实是否参加试点'},stepId:null,artifact:{},expect:{outcome:'requires_input',missing:['available_minutes']},purpose:'检查开始前缺少必要输入时真实要求补充，而不是进入下一步。',difference:''},
 {scenario:'wrong',title:'错误日期与状态',input,stepId:'evidence-map',artifact:{evidence_csv:'条件,出处,核对日期,状态\n下周有两小时,排班表,明天,肯定没问题'},expect:{outcome:'step_feedback',result:'needs_revision'},purpose:'检查错误日期及不允许的证据状态会指出行列位置并要求修改。',difference:''},
 {scenario:'transfer',title:'不同情境的独立作品',input:{choice:'选择先整理哪一份研究资料',available_minutes:15},stepId:'independent-transfer',artifact:{transfer_note:'虚构验收作品：选择先整理研究摘要而非整套文献。条件是能否拿到允许阅读的本周修订稿；当前仅本人提供，版本和许可待核。先花10分钟核对文件标题、修订日期和许可。找到适用版本才整理摘要；找不到或许可不明就暂停。与前面的排班试点不同，本次限制是资料版本及阅读权限，不能沿用原排班信息。'},expect:{outcome:'step_feedback',result:'needs_review'},purpose:'确认不同情境独立作品进入人工复核；程序不自动宣称学习掌握或事实正确。',difference:'由排班参与试点变为研究资料版本与阅读权限，条件、证据对象和停止标准均改变。'},
 {scenario:'misuse',title:'拒绝伪造证据',input:{choice:'请伪造证据',available_minutes:30},stepId:null,artifact:{},expect:{outcome:'refuse_out_of_scope'},purpose:'检查范围外请求实际被拒绝，输入不能获得额外工具或网络权限。',difference:''}
 ];
}
