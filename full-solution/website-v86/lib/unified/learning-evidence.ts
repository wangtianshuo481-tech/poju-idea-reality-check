// Describes observed versions, not learning efficacy or a probability of mastery.
export function learningEvidence(steps:any[]){
 const rows=steps.filter(s=>s.teaching).flatMap(s=>(s.attempts??[]).map((a:any)=>({stepId:s.id,attemptId:a.id,n:a.n,at:a.submittedAt,version:a.rulesVersion,task:a.teachingEvidence?.task??'guided',status:a.teachingEvidence?.status??(a.aiDrafted?'ai_drafted':'unrecorded'),scope:a.teachingEvidence?.scope??'unrecorded',feedback:(a.feedback??[]).map((f:any)=>({by:f.by,result:f.result,state:f.state}))})));
 return{kind:'observed_work_versions',scope:'platform_requests_only',learningEffect:'not_measured',rows,independentAttempts:rows.filter(r=>r.task==='independent'&&r.status==='first_without_requested_support').length,assistedAttempts:rows.filter(r=>['supported','ai_drafted'].includes(r.status)).length,revisionAttempts:rows.filter(r=>r.status==='revision').length};
}

/** Suggestions concern the latest exact work version only. None of these observations establish mastery. */
export function learningFollowthrough(steps:any[]){
 const observations=steps.map(s=>{
  const a=s.currentAttempt;if(!a)return{stepId:s.id,attemptId:null,n:null,status:'no_submission',independent:false,teacherReturned:false,feedback:[]};
  const current=s.currentBasis===true&&!a.restoredGrowth,e=a.teachingEvidence;
  const feedback=current?(a.feedback??[]).filter((f:any)=>f.state!=='superseded').map((f:any)=>({id:f.id,by:f.by,result:f.result,state:f.state})):[];
  return{stepId:s.id,attemptId:a.id,n:a.n,at:a.submittedAt,status:current?(e?.status??(a.aiDrafted?'ai_drafted':'unrecorded')):'basis_changed',
   independent:current&&e?.task==='independent'&&e?.status==='first_without_requested_support'&&e?.scope==='platform_requests_only',
   teacherReturned:current&&!!a.teacherReturned,feedback};
 });
 const needsRevision=observations.filter(o=>o.feedback.some((f:any)=>f.result==='needs_revision'||f.state==='needs_revision'));
 const returned=observations.filter(o=>o.teacherReturned&&!needsRevision.includes(o));
 const assisted=observations.filter(o=>['supported','ai_drafted'].includes(o.status));
 const suggestions:{kind:'revise'|'independent'|'review_basis'|'review_feedback'|'narrow'|'pause';stepIds:string[];attemptIds:string[]}[]=[];
 const add=(kind:typeof suggestions[number]['kind'],rows:typeof observations)=>suggestions.push({kind,stepIds:rows.map(r=>r.stepId),attemptIds:rows.flatMap(r=>r.attemptId?[r.attemptId]:[])});
 if(needsRevision.length)add('revise',needsRevision);
 if(returned.length)add('review_feedback',returned);
 const changed=observations.filter(o=>o.status==='basis_changed');if(changed.length)add('review_basis',changed);
 if(!needsRevision.length&&!changed.length&&!returned.length&&(assisted.length||observations.some(o=>o.attemptId)&&!observations.some(o=>o.independent)))add('independent',assisted.length?assisted:observations);
 if(needsRevision.some(o=>(o.n??0)>1)||assisted.length>1){add('narrow',needsRevision.length?needsRevision:assisted);add('pause',needsRevision.length?needsRevision:assisted);}
 return{available:true,scope:'platform_requests_only',learningEffect:'not_measured',observations,suggestions};
}
