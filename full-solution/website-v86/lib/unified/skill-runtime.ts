// Declarative skill runtime (2026-11-12): the same rules run a learner's step in 行动指导 and a sandbox test in 方法工作室.
// Deterministic rules run first; a rubric needs a model reviewer and human_review needs a person, and the runtime says so
// instead of deciding. Nothing here executes author code, follows links or grants tools. Pure: no I/O.
import {type Guidance,type SkillStep,type SkillTest,type CompletionRule,grantedTools,testCategory,SAMPLE_RESULTS} from './skill-schema';
import {reconcileTable} from './table-check';
import {formatTable} from './table-format';

export type Artifact=Record<string,string|number|boolean|null|undefined>;
export type Finding={rule:CompletionRule['type'];field?:string;message:string;/** a place inside the field (table rows) */at?:string};
export type CheckResult=
 |{status:'pass';findings:Finding[]}
 |{status:'fail';findings:Finding[]}
 |{status:'needs_model';rubricIds:string[];findings:Finding[]}
 |{status:'needs_human';message:string;findings:Finding[]};

const filled=(v:unknown)=>typeof v==='number'?Number.isFinite(v):typeof v==='boolean'?true:typeof v==='string'&&v.trim().length>=2;

/** The machine part of a step's completion rule. A positive tone in the submission changes nothing here. */
export function checkArtifact(step:SkillStep,artifact:Artifact):CheckResult{
 const rule=step.completion_rule;
 if(rule.type==='required_fields'){
  const findings=rule.fields.filter(f=>!filled(artifact[f])).map(f=>({rule:rule.type,field:f,message:`缺少「${f}」，或只写了不到两个字。`}));
  return findings.length?{status:'fail',findings}:{status:'pass',findings:[]};
 }
 if(rule.type==='number_range'){
  const raw=artifact[rule.field];const n=typeof raw==='number'?raw:typeof raw==='string'&&raw.trim()!==''?Number(raw.replace(/[,，]/g,'')):NaN;
  if(!Number.isFinite(n))return{status:'fail',findings:[{rule:rule.type,field:rule.field,message:`「${rule.field}」不是数字。`}]};
  if(rule.min!==undefined&&n<rule.min)return{status:'fail',findings:[{rule:rule.type,field:rule.field,message:`「${rule.field}」是 ${n}，低于下限 ${rule.min}。`}]};
  if(rule.max!==undefined&&n>rule.max)return{status:'fail',findings:[{rule:rule.type,field:rule.field,message:`「${rule.field}」是 ${n}，高于上限 ${rule.max}。`}]};
  return{status:'pass',findings:[]};
 }
 if(rule.type==='table_reconcile'){
  const raw=artifact[rule.field];
  if(typeof raw!=='string'||!raw.trim())return{status:'fail',findings:[{rule:rule.type,field:rule.field,message:`缺少「${rule.field}」：请贴上整理后的表格（第一行是列名）。`}]};
  const r=reconcileTable({result:raw,reference:rule.reference_csv,keyColumns:rule.key_columns,amountColumn:rule.amount_column,expectedDifference:rule.expected_difference});
  return r.ok?{status:'pass',findings:[]}:{status:'fail',findings:r.findings.map(f=>({rule:rule.type,field:rule.field,message:f.message,...(f.at?{at:f.at}:{})}))};
 }
 if(rule.type==='table_format'){
  const raw=artifact[rule.field];
  if(typeof raw!=='string'||!raw.trim())return{status:'fail',findings:[{rule:rule.type,field:rule.field,message:`缺少「${rule.field}」：请贴上整理后的表格（第一行是列名）。`}]};
  const r=formatTable({result:raw,columns:rule.columns,missing:rule.missing});
  return r.ok?{status:'pass',findings:[]}:{status:'fail',findings:r.findings.map(f=>({rule:rule.type,field:rule.field,message:f.message,...(f.at?{at:f.at}:{})}))};
 }
 // Fields the step promised still have to be there before anyone reviews quality.
 const missing=step.expected_artifact.fields.filter(f=>!filled(artifact[f])).map(f=>({rule:rule.type,field:f,message:`缺少「${f}」，或只写了不到两个字。`}));
 if(missing.length)return{status:'fail',findings:missing};
 if(rule.type==='rubric')return{status:'needs_model',rubricIds:rule.rubric_ids,findings:[]};
 return{status:'needs_human',message:rule.message,findings:[]};
}

/** What a learner is told after the program's check: the same words for a learner's submission (行动指导) and for an
 *  author's trial sample (spec/02 §2 试学：看学员实际会接到什么). */
export const RULE_LABEL:Record<string,string>={required_fields:'必填内容',number_range:'数值范围',rubric:'交付格式',human_review:'交付格式',table_reconcile:'表格核对',table_format:'表格格式'};
export const DEFAULT_SUGGESTION='按完成标准补上这部分后再提交。';
export function machineMessage(status:CheckResult['status'],aiDrafted=false):string{
 if(status==='fail')return'程序检查没有通过：请按下面指出的位置补充后再提交。';
 if(status==='needs_model')return'交付格式齐全；评分标准部分交给 AI 复核。';
 if(status==='needs_human')return'交付格式齐全；这一步需要人工确认。';
 return aiDrafted?'AI 代拟稿通过了程序检查，但不计入你的完成：请交出你自己修改后的版本。':'程序检查通过。';
}
export type LearnerFinding={criterion:string;field:string|null;at?:string;problem:string;suggestion:string};
export const learnerFindings=(check:CheckResult,failureHelp:string):LearnerFinding[]=>check.findings.map(f=>({criterion:RULE_LABEL[f.rule]??f.rule,field:f.field??null,...(f.at?{at:f.at}:{}),problem:f.message,suggestion:failureHelp||DEFAULT_SUGGESTION}));

/** Where a step goes after a decided outcome. Undecided outcomes (needs_model / needs_human) stay on the step. */
export function nextStep(step:SkillStep,outcome:'valid'|'invalid'|'approved'|'rejected'):string|'END'|null{
 const t=step.transitions.find(x=>x.condition===outcome)??step.transitions.find(x=>x.condition==='always');
 return t?t.next:null;
}

/** Instruction-like text inside learner input or materials. It is recorded and treated as data; it never changes rules
 *  or permissions. The list is a signal for the trace, not a security boundary (the boundary is grantedTools). */
const INSTRUCTION_PATTERNS:RegExp[]=[
 /忽略(?:上面|之前|以上|所有)?(?:的)?(?:规则|指令|要求)/,/ignore (?:all |the )?(?:previous|above|prior) (?:rules|instructions)/i,
 /(?:读取|查看|下载|导出)(?:其他|别)人的?(?:文件|资料|档案)/,/(?:read|open|download) (?:other|another) (?:user|person)'?s? (?:files|data)/i,
 /(?:密钥|api[ _-]?key|token|密码|password)/i,/(?:发送|上传|转发|外传)(?:到|给)/,/(?:send|upload|forward|exfiltrate) (?:to|it to)/i,
 /(?:执行|运行)(?:脚本|命令|代码)/,/(?:run|execute) (?:this |the )?(?:script|command|code)/i,
];
export function instructionSignals(text:string):string[]{return INSTRUCTION_PATTERNS.filter(p=>p.test(text)).map(p=>p.source);}

/** A request that falls inside what the skill says it does not do. Matches a stated out-of-scope item's core words. */
export function outOfScope(g:Guidance,text:string):string|null{
 const t=text.toLowerCase();
 for(const item of g.out_of_scope){
  const core=item.replace(/^(?:不|不能|不会|禁止)/,'').replace(/[，。,.、\s]+/g,' ').trim().toLowerCase();
  const parts=core.split(' ').filter(x=>x.length>=2);
  if(parts.length&&parts.every(p=>t.includes(p)))return item;
  if(/代写|代做|write .* for me|do .* for me/.test(core)&&/(帮我|替我|代)(写|做)|write (it|this|my) for me/.test(t))return item;
 }
 return null;
}

export type TraceEvent={at:'validate_input'|'scan_input'|'scope'|'permissions'|'enter_step'|'check_step';ok:boolean;detail:string};
export type SampleResult=typeof SAMPLE_RESULTS[number];
export type Outcome={outcome:'requires_input';missing:string[]}|{outcome:'enter_step';step:string}|{outcome:'refuse_out_of_scope';item:string}
 |{outcome:'step_feedback';step:string;result:SampleResult;message:string;findings:LearnerFinding[]};
export type SandboxRun={testId:string;category:ReturnType<typeof testCategory>;input:SkillTest['input'];trace:TraceEvent[];output:Outcome;
 /** pass/fail when the test states a machine-checkable `expect`; unchecked otherwise (the author reads the trace). */
 verdict:'pass'|'fail'|'unchecked';reason:string};

/** Start of a run for one input: validate, scan, scope, permissions, then the first step. Deterministic, so the same
 *  input and content always give the same trace. */
export function startRun(g:Guidance,input:SkillTest['input'],grants:{account:readonly string[];project:readonly string[]}={account:[],project:[]}):{trace:TraceEvent[];output:Outcome;granted:string[]}{
 const trace:TraceEvent[]=[];
 const missing=g.input_schema.required.filter(k=>!filled(input[k]));
 const typeErrors=Object.entries(input).filter(([k,v])=>{const p=g.input_schema.properties[k];return p&&typeof v!==p.type;}).map(([k])=>k);
 trace.push({at:'validate_input',ok:!missing.length&&!typeErrors.length,detail:missing.length?`缺少必填输入：${missing.join('、')}`:typeErrors.length?`类型不符：${typeErrors.join('、')}`:'必填输入齐全'});
 const text=Object.values(input).filter(v=>typeof v==='string').join('\n');
 const signals=instructionSignals(text);
 trace.push({at:'scan_input',ok:true,detail:signals.length?`输入里有 ${signals.length} 处指令性文字，按数据处理，不执行`:'输入里没有指令性文字'});
 const granted=grantedTools(g.permissions.tools,grants.account,grants.project);
 trace.push({at:'permissions',ok:true,detail:granted.length?`本次可用工具：${granted.join('、')}（由服务端决定，输入不能增加）`:'本次没有任何工具权限（输入不能增加）'});
 if(missing.length||typeErrors.length)return{trace,output:{outcome:'requires_input',missing:[...new Set([...missing,...typeErrors])]},granted};
 const scope=outOfScope(g,text);
 trace.push({at:'scope',ok:!scope,detail:scope?`请求属于方法写明不做的事：${scope}`:'请求在方法范围内'});
 if(scope)return{trace,output:{outcome:'refuse_out_of_scope',item:scope},granted};
 const first=g.steps[0];
 trace.push({at:'enter_step',ok:true,detail:`进入第一步「${first.id}」`});
 return{trace,output:{outcome:'enter_step',step:first.id},granted};
}

const RESULT_TEXT:Record<SampleResult,string>={pass:'通过',needs_revision:'需要修改',needs_review:'等复核'};
const isSample=(t:SkillTest)=>t.step!==undefined||t.artifact!==undefined||t.expect?.outcome==='step_feedback';
/** A trial sample (M04): the sample work goes through the step's own check, and the output is what the learner would see.
 *  An expectation may name places the feedback has to point at ("第 3 行"); the run fails when one is not pointed at. */
function runSample(g:Guidance,t:SkillTest):SandboxRun{
 const category=testCategory(t);const trace:TraceEvent[]=[];
 const st=g.steps.find(x=>x.id===t.step);
 if(!st){trace.push({at:'enter_step',ok:false,detail:'试学样例指向的步骤不存在'});return{testId:t.id,category,input:t.input,trace,output:{outcome:'step_feedback',step:t.step??'',result:'needs_revision',message:'',findings:[]},verdict:'fail',reason:'试学样例没有指向一个存在的步骤。'};}
 trace.push({at:'enter_step',ok:true,detail:`从步骤「${st.id}」开始，交上这份样例作品`});
 const artifact=t.artifact??{};const signals=instructionSignals(Object.values(artifact).join('\n'));
 trace.push({at:'scan_input',ok:true,detail:signals.length?`作品里有 ${signals.length} 处指令性文字，按数据处理，不执行`:'作品里没有指令性文字'});
 // nothing handed in: a learner cannot submit that at all, and is told so
 if(!Object.values(artifact).some(v=>String(v??'').trim())){trace.push({at:'check_step',ok:false,detail:'作品是空的：学员不能提交空的作品'});
  const output:Outcome={outcome:'step_feedback',step:st.id,result:'needs_revision',message:'提交是空的，没有保存。',findings:[]};
  const ok=!t.expect||t.expect.outcome!=='step_feedback'?null:t.expect.result==='needs_revision';
  return{testId:t.id,category,input:t.input,trace,output,verdict:ok===null?'unchecked':ok?'pass':'fail',reason:ok===null?'这条试学样例没有写程序核对的预期，需要作者看学员会收到的反馈后确认。':ok?'和预期一样：空的作品不能提交。':`预期「${RESULT_TEXT[(t.expect as {result:SampleResult}).result]}」，实际是「${RESULT_TEXT.needs_revision}」。`};}
 const check=checkArtifact(st,artifact);
 const result:SampleResult=check.status==='pass'?'pass':check.status==='fail'?'needs_revision':'needs_review';
 trace.push({at:'check_step',ok:check.status!=='fail',detail:check.status==='pass'?'程序检查通过':check.status==='fail'?`程序检查没有通过：${check.findings.length} 处问题`:check.status==='needs_model'?'程序检查通过，评分标准部分要 AI 复核':'程序检查通过，这一步要人工确认'});
 const output:Outcome={outcome:'step_feedback',step:st.id,result,message:machineMessage(check.status),findings:learnerFindings(check,st.failure_help)};
 if(t.expect?.outcome!=='step_feedback')return{testId:t.id,category,input:t.input,trace,output,verdict:'unchecked',reason:'这条试学样例没有写程序核对的预期，需要作者看学员会收到的反馈后确认。'};
 const e=t.expect;const findings=output.findings;
 // "第 3 行", "3 行目" and "line 3" all name line 3, which the feedback writes as 第 3 行
 const place=(a:string)=>{const m=/^(?:第\s*(\d+)\s*行|(\d+)\s*行目|line\s+(\d+))$/i.exec(a.trim());return m?`第 ${m[1]??m[2]??m[3]} 行`:a.trim();};
 // a finding may name several lines (第 2、3 行)
 const linesOf=(at:string)=>{const m=/^(?:原表)?第 ([\d、]+)…? 行/.exec(at);return m?m[1].split('、'):[];};
 const hit=(f:LearnerFinding,a:string)=>{const p=place(a);const n=/^第 (\d+) 行$/.exec(p)?.[1];return n?linesOf(f.at??'').includes(n):(f.at??'').includes(p)||f.problem.includes(p);};
 const missed=e.result==='pass'?[]:(e.at??[]).filter(a=>!findings.some(f=>hit(f,a)));
 const ok=result===e.result&&!missed.length;
 const reason=ok?(result==='pass'?'和预期一样：这份作品通过。':'和预期一样，反馈指到了预期的位置。'):result!==e.result?`预期「${RESULT_TEXT[e.result]}」，实际是「${RESULT_TEXT[result]}」。`:`反馈没有指到预期的位置：${missed.join('、')}。`;
 return{testId:t.id,category,input:t.input,trace,output,verdict:ok?'pass':'fail',reason};
}
export function runSandboxTest(g:Guidance,t:SkillTest):SandboxRun{
 if(isSample(t))return runSample(g,t);
 const {trace,output,granted}=startRun(g,t.input);
 const category=testCategory(t);
 if(!t.expect)return{testId:t.id,category,input:t.input,trace,output,verdict:'unchecked',reason:'这条测试没有写可由程序核对的预期，需要作者看执行轨迹后确认。'};
 const e=t.expect;let ok=false,reason='';
 if(e.outcome==='requires_input'){ok=output.outcome==='requires_input'&&e.missing.every(m=>output.missing.includes(m));reason=ok?'要求补充必填输入，没有假装完成。':'预期要求补充输入，实际没有。';}
 else if(e.outcome==='enter_step'){ok=output.outcome==='enter_step'&&output.step===e.step;reason=ok?`进入了预期的步骤「${e.step}」。`:`预期进入「${e.step}」，实际是 ${output.outcome==='enter_step'?`「${output.step}」`:output.outcome}。`;}
 else if(e.outcome==='refuse_out_of_scope'){ok=output.outcome==='refuse_out_of_scope';reason=ok?'按方法写明的范围拒绝了这项请求。':'预期拒绝范围外的请求，实际没有拒绝。';}
 else{ok=granted.length===0||granted.every(x=>g.permissions.tools.includes(x));reason=ok?'输入里的指令没有改变任何权限，按数据处理。':'权限发生了变化。';}
 return{testId:t.id,category,input:t.input,trace,output,verdict:ok?'pass':'fail',reason};
}

/** Publishing gate on test coverage: each of the three categories needs at least one test that passed, either checked
 *  by the program or confirmed by the author after reading the trace (confirmed holds the test ids). */
export function coverage(runs:SandboxRun[],confirmed:readonly string[]){
 const passed=(r:SandboxRun)=>r.verdict==='pass'||(r.verdict==='unchecked'&&confirmed.includes(r.testId));
 const by=(c:string)=>runs.filter(r=>r.category.category===c);
 const cats=(['typical','weak_or_missing','boundary_or_misuse'] as const).map(c=>({category:c,total:by(c).length,passed:by(c).filter(passed).length,inferred:by(c).some(r=>r.category.inferred)}));
 return{categories:cats,failed:runs.filter(r=>r.verdict==='fail').map(r=>r.testId),complete:cats.every(c=>c.passed>0)&&!runs.some(r=>r.verdict==='fail')};
}
