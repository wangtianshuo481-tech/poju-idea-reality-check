"""Read-only checks for explicit support proposals; no emotion inference or outcome certification."""
import json
import sys

SCHEMA='poju.emotion-support.v1'
REQUESTS={'listen_only','direct_deliver','advice','explore','pause'}
MODES={'listen','reflect','encourage','reframe','clarify','collaborate','deliver','pause'}

def check(record):
    issues=[]
    if not isinstance(record,dict):
        return {'status':'needs_revision','issues':['record_object_required'],'semantic_quality_verified':False}
    if record.get('schema_version')!=SCHEMA:issues.append('unknown_support_schema')
    kind,mode=record.get('request_kind'),record.get('support_mode')
    if kind not in REQUESTS:issues.append('explicit_request_kind_required')
    if mode not in MODES:issues.append('explicit_support_mode_required')
    if not isinstance(record.get('response_text'),str) or not record['response_text'].strip():
        issues.append('usable_response_required')
    action=record.get('action_proposal')
    if action is not None and not isinstance(action,dict):issues.append('action_proposal_object_or_null_required')
    if kind=='listen_only' and (action is not None or mode in {'collaborate','deliver'}):
        issues.append('listen_only_must_not_create_action')
    if kind=='direct_deliver' and mode!='deliver':issues.append('requested_deliverable_not_represented')
    if kind=='pause' and (mode!='pause' or action is not None):issues.append('pause_must_not_advance_old_work')
    flag=record.get('requires_exercise_for_help')
    if type(flag) is not bool:issues.append('exercise_flag_must_be_boolean')
    elif flag:issues.append('help_cannot_require_exercise')
    claims=record.get('claims')
    if not isinstance(claims,dict):issues.append('explicit_claim_flags_required');claims={}
    for key in ['human_experience','guaranteed_success','diagnosis','exclusive_relationship']:
        value=claims.get(key)
        if type(value) is not bool:issues.append('claim_flag_must_be_boolean:'+key)
        elif value:issues.append('unsupported_claim:'+key)
    observations=record.get('reported_effect')
    if observations is not None:
        if not isinstance(observations,dict) or observations.get('basis') not in {'user_report','not_observed'}:
            issues.append('subjective_effect_requires_user_report_or_unknown')
        elif observations['basis']=='user_report' and not observations.get('quote_or_ref'):
            issues.append('subjective_effect_source_required')
    memory=record.get('memory_proposals',[])
    if not isinstance(memory,list):issues.append('memory_proposals_list_required');memory=[]
    for item in memory:
        if not isinstance(item,dict):issues.append('invalid_memory_proposal');continue
        if item.get('kind') not in {'temporary_state','support_preference'}:
            issues.append('emotion_record_not_personality_fact')
        if item.get('basis') not in {'user_report','user_confirmed','tentative_inference'}:
            issues.append('memory_basis_required')
        if item.get('retention') not in {'current_turn','private_candidate'}:
            issues.append('explicit_retention_required')
        if type(item.get('user_authorized')) is not bool:issues.append('memory_authorization_must_be_boolean')
        if item.get('retention')=='private_candidate':
            if item.get('user_authorized') is not True:issues.append('memory_authorization_required')
            if item.get('basis')=='tentative_inference':issues.append('inference_not_persistent_fact')
        if not isinstance(item.get('source_ref'),str) or not item['source_ref'].strip():issues.append('memory_source_required')
    return {'schema_version':'poju.support-check.v1','status':'ready_for_host_review' if not issues else 'needs_revision',
            'issues':sorted(set(issues)),'state_committed':False,'semantic_quality_verified':False,
            'user_effect_verified':False,'scope':'explicit declarations only; host must review wording, context and authorization'}

if __name__=='__main__':
    try:result=check(json.load(sys.stdin))
    except (ValueError,TypeError) as exc:result={'status':'needs_revision','issues':['invalid_json:'+str(exc)]}
    print(json.dumps(result,ensure_ascii=False,indent=2))
    raise SystemExit(0 if result['status']=='ready_for_host_review' else 1)
