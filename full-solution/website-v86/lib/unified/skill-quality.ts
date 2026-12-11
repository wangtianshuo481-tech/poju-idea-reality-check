// Content preparation checks, not a judge of teaching efficacy. Pure: no I/O, model calls, source mutation, or score.
// The current draft's rule results are evidence of synthetic coverage only. Real learner outcomes stay separate.
import {ENTRY_KINDS,entryTargets,PERSONAS,type TeachingContract} from './skill-schema';
import type {Draft} from './skill-draft';

export type TeachingIssue={code:'independent_missing'|'independent_gone'|'independent_duplicate'|'transfer_note_missing'|'entry_note_missing'|'independent_presence_only'|'independent_answer_exposed';part:string;stepId?:string;entry?:string};
export function teachingIssues(d:Pick<Draft,'steps'|'entries'|'teaching'>):TeachingIssue[]{
 const t=d.teaching;if(!t)return[];const issues:TeachingIssue[]=[];
 if(!t.independent_steps.length)issues.push({code:'independent_missing',part:'quality'});
 if(!t.transfer_note.trim())issues.push({code:'transfer_note_missing',part:'quality'});
 const seen=new Set<string>();
 for(const id of t.independent_steps){
  const step=d.steps.find(s=>s.id===id);
  if(!step)issues.push({code:'independent_gone',stepId:id,part:'quality'});
  else if(step.completion_rule.type==='required_fields')issues.push({code:'independent_presence_only',stepId:id,part:'step:'+id});
  if(step&&(step.example?.trim()||(step.hints??[]).some(h=>h.trim())))issues.push({code:'independent_answer_exposed',stepId:id,part:'step:'+id});
  if(seen.has(id))issues.push({code:'independent_duplicate',stepId:id,part:'quality'});seen.add(id);
 }
 const targets=entryTargets(d);
 for(const entry of ENTRY_KINDS)if(targets[entry]&&!t.entry_guidance[entry]?.trim())issues.push({code:'entry_note_missing',entry,part:'quality'});
 return issues;
}
export const TEACHING_ISSUE_TEXT:Record<TeachingIssue['code'],string>={
 independent_answer_exposed:'独立任务不要附上示范答案或分级提示。',
 independent_missing:'请指定至少一个独立练习步骤。',independent_gone:'指定的独立练习步骤已经不存在。',independent_duplicate:'同一个独立练习步骤重复指定了。',
 transfer_note_missing:'请说明独立练习与之前练习有什么不同。',entry_note_missing:'请为已提供的学习起点补上指导说明。',
 independent_presence_only:'独立练习只检查了是否填写，请改用明确的作品标准或人工评阅。',
};
export type QualityPart='audience'|'paths'|'steps'|'criteria'|'support'|'sources'|'independence'|'trials';
export type QualityFinding={code:string;part:string;stepId?:string;entry?:string};
export type QualitySection={id:QualityPart;state:'configured'|'missing'|'review';findings:QualityFinding[]};
export type QualityRun={results:{testId:string;verdict:string;step?:string;persona?:string|null}[]}|null;
export type SourceStatus=Record<string,{state:string}[]>;
export type SkillQualityReport={
 format:'poju-teaching-quality/v1';teachingEnabled:boolean;sections:QualitySection[];
 counts:{configured:number;missing:number;review:number};
 trials:{current:boolean;personas:{id:string;cases:number;passed:number;failed:number;pending:number}[];independentCases:number;independentMissing:string[]};
 evidence:{type:'configuration_and_synthetic_rules';learningEffect:'not_measured'};
};
export function skillQuality(d:Draft,options:{run?:QualityRun;sources?:SourceStatus}={}):SkillQualityReport{
 const sections:QualitySection[]=[];
 const add=(id:QualityPart,findings:QualityFinding[],review=false)=>sections.push({id,state:findings.length?(review?'review':'missing'):'configured',findings});
 add('audience',[
  ...(!d.intended_users.some(x=>x.trim())?[{code:'audience_missing',part:'overview'}]:[]),
  ...(!d.goals.some(x=>x.trim())?[{code:'goal_missing',part:'overview'}]:[]),
 ]);
 const targets=entryTargets(d);
 const pathFindings:QualityFinding[]=[];
 for(const entry of ENTRY_KINDS){const id=targets[entry];if(id&&!d.steps.some(step=>step.id===id))pathFindings.push({code:'entry_gone',part:'entries',entry});}
 if(!d.teaching)pathFindings.push({code:'teaching_not_enabled',part:'quality'});
 else for(const entry of ENTRY_KINDS)if(targets[entry]&&!d.teaching.entry_guidance[entry]?.trim())pathFindings.push({code:'entry_note_missing',part:'quality',entry});
 add('paths',pathFindings);
 const stepFindings:QualityFinding[]=[];
 if(!d.steps.length)stepFindings.push({code:'steps_missing',part:'overview'});
 for(const step of d.steps){
  if(!step.instruction.trim())stepFindings.push({code:'instruction_missing',part:'step:'+step.id,stepId:step.id});
  if(!step.why.trim())stepFindings.push({code:'why_missing',part:'step:'+step.id,stepId:step.id});
  if(!step.expected_artifact.fields.some(field=>field.trim()))stepFindings.push({code:'deliverable_missing',part:'step:'+step.id,stepId:step.id});
 }
 add('steps',stepFindings);
 const criteria:QualityFinding[]=[];
 for(const step of d.steps){const rule=step.completion_rule;
  if(rule.type==='required_fields')criteria.push({code:'presence_only',part:'step:'+step.id,stepId:step.id});
  if(rule.type==='rubric'&&(!rule.rubric_ids.length||rule.rubric_ids.some(id=>!d.rubric.some(item=>item.id===id&&item.criterion.trim()&&item.levels.length>=2))))criteria.push({code:'rubric_incomplete',part:'rubric',stepId:step.id});
  if(rule.type==='human_review'&&!rule.message.trim())criteria.push({code:'review_brief_missing',part:'step:'+step.id,stepId:step.id});
 }
 if(!d.steps.length)criteria.push({code:'steps_missing',part:'overview'});
 add('criteria',criteria,true);
 const independent=new Set(d.teaching?.independent_steps??[]);
 const support:QualityFinding[]=[];
 for(const step of d.steps.filter(s=>!independent.has(s.id))){
  if(!step.failure_help.trim())support.push({code:'failure_help_missing',part:'step:'+step.id,stepId:step.id});
  if(!(step.hints??[]).some(hint=>hint.trim()))support.push({code:'hints_missing',part:'step:'+step.id,stepId:step.id});
  if(!step.example?.trim())support.push({code:'example_missing',part:'step:'+step.id,stepId:step.id});
 }
 if(!d.steps.length)support.push({code:'steps_missing',part:'overview'});
 add('support',support);
 const sourceFindings:QualityFinding[]=[];
 if(!d.materials.length&&!d.steps.some(step=>step.sources?.length))sourceFindings.push({code:'source_review',part:'materials'});
 for(const [stepId,rows] of Object.entries(options.sources??{}))if(rows.some(row=>row.state!=='current'))sourceFindings.push({code:'source_stale',part:'step:'+stepId,stepId});
 if(d.materials.some(material=>material.rights==='unknown'))sourceFindings.push({code:'source_rights_unknown',part:'materials'});
 add('sources',sourceFindings,true);
 add('independence',d.teaching?teachingIssues(d).filter(issue=>issue.code!=='entry_note_missing'):[{code:'teaching_not_enabled',part:'quality'}]);
 const run=options.run??null;
 const personas=PERSONAS.filter(id=>id!=='own').map(id=>{const rows=run?.results.filter(row=>row.persona===id&&row.step)??[];
  return{id,cases:rows.length,passed:rows.filter(row=>row.verdict==='pass').length,failed:rows.filter(row=>row.verdict==='fail').length,pending:rows.filter(row=>row.verdict!=='pass'&&row.verdict!=='fail').length};});
 const tests:QualityFinding[]=[];
 if(!run)tests.push({code:'current_trials_missing',part:'tests'});
 for(const persona of personas)if(!persona.cases)tests.push({code:'persona_missing',part:'tests',entry:persona.id});
 if(run?.results.some(row=>row.verdict==='fail'))tests.push({code:'trial_failed',part:'tests'});
 if(run?.results.some(row=>row.verdict==='unchecked'))tests.push({code:'trial_unchecked',part:'tests'});
 const independentCases=run?.results.filter(row=>row.step&&independent.has(row.step)).length??0;
 const tested=new Set(run?.results.map(row=>row.step).filter(Boolean)??[]);
 const independentMissing=[...independent].filter(id=>!tested.has(id));
 for(const stepId of independentMissing)tests.push({code:'independent_trial_missing',part:'tests',stepId});
 add('trials',tests);
 return{format:'poju-teaching-quality/v1',teachingEnabled:!!d.teaching,sections,counts:{configured:sections.filter(s=>s.state==='configured').length,missing:sections.filter(s=>s.state==='missing').length,review:sections.filter(s=>s.state==='review').length},
  trials:{current:!!run,personas,independentCases,independentMissing},evidence:{type:'configuration_and_synthetic_rules',learningEffect:'not_measured'}};
}
export type TeachingProgress={independent:boolean;entryNote:string;transferNote:string;help:{hints:number;example:boolean;ai:boolean};assisted:boolean};
export function teachingForStep(teaching:TeachingContract|null|undefined,stepId:string,entry:string|null|undefined):TeachingProgress|undefined{
 if(!teaching)return undefined;
 const kind=ENTRY_KINDS.includes(entry as any)?entry as keyof TeachingContract['entry_guidance']:'blank';
 return{independent:teaching.independent_steps.includes(stepId),entryNote:teaching.entry_guidance[kind]??'',transferNote:teaching.transfer_note,help:{hints:0,example:false,ai:false},assisted:false};
}

export type TeachingEvidence={task:'guided'|'independent';hintsRequested:number;exampleRequested:boolean;aiRequested:boolean;previousAttempts:number;status:'first_without_requested_support'|'supported'|'revision'|'ai_drafted';scope:'platform_requests_only'};
export function teachingEvidence(progress:TeachingProgress|undefined,previousAttempts:number,aiDrafted:boolean):TeachingEvidence|undefined{
 if(!progress)return undefined;
 return{task:progress.independent?'independent':'guided',hintsRequested:progress.help.hints,exampleRequested:progress.help.example,aiRequested:progress.help.ai,previousAttempts,
  status:aiDrafted?'ai_drafted':progress.assisted?'supported':previousAttempts>0?'revision':'first_without_requested_support',scope:'platform_requests_only'};
}
