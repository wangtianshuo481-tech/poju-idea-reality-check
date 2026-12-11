"""Original stdlib coordination checks. No models, network, state writes or actions.

Expected scopes/versions are assumed supplied by a trusted host. These checks do
not authenticate callers, establish evidence truth, or certify user outcomes.
"""
from collections import deque
import json
from pathlib import Path
import sys

SCHEMA='poju.skill-envelope.v1'
INTENTS={
    'listen':['poju-provide-emotional-support'],
    'clarify':['poju-situation-intake','poju-question-next'],
    'explore':['poju-design-breakthrough-moves','poju-expand-options','poju-stress-test-paths'],
    'compare':['poju-compare-options','poju-clarify-values'],
    'deliver':['poju-deliver-next-step'],
    'learn':['poju-build-learning-loop','poju-test-independent-performance'],
    'make_method':['poju-compose-personal-methods','poju-verify-tool-capabilities'],
    'stage_progress':['poju-contract-stage-goals','poju-explain-stage-progress'],
    'research':['poju-register-research-sources','poju-discover-evidence','poju-verify-evidence'],
    'corpus':['poju-build-stage-corpus','poju-audit-case-selection'],
    'historical_link':['poju-link-case-mechanisms'],
    'historical_replay':['poju-replay-decisions','poju-calibrate-forecasts'],
    'feedback':['poju-review-outcomes','poju-revalidate-dependent-results'],
    'task_transfer':['poju-test-task-transfer', 'poju-test-independent-performance'],
    'shared_rules':['poju-design-shared-rules', 'poju-prevent-decision-errors'],
    'cost_structure':['poju-redesign-cost-structure', 'poju-build-adoption-path'],
    'expert_inquiry':['poju-build-support-network', 'poju-verify-evidence'],
    'pause':[],
    'restore_order':['poju-restore-working-order','poju-deliver-next-step'],
    'active_options':['poju-build-active-options','poju-deliver-next-step'],
    'error_review':['poju-prevent-decision-errors','poju-review-outcomes'],
    'companion_intervention':['poju-choose-companion-intervention'],
    'reconnect':['poju-reconnect-after-interruption'],
    'emotional_support':['poju-provide-emotional-support'],
    'micro_action':['poju-deliver-next-step'],
    'micro_habit':['poju-build-goal-linked-habits'],
}


# gap14 explicit intents
INTENTS.update({'restore_capacity': ['poju-restore-action-capacity'], 'explore_identity': ['poju-explore-possible-selves'], 'access_resources': ['poju-redesign-access-path'], 'support_network': ['poju-build-support-network'], 'power_communication': ['poju-negotiate-interests'], 'intervention_review': ['poju-map-causal-loops'], 'adoption_path': ['poju-build-adoption-path'], 'switch_path': ['poju-reset-unattainable-goals'], 'outcome_profile': ['poju-review-outcomes'], 'effect_comparison': ['poju-test-agent-outcomes'], 'support_effects': ['poju-evaluate-skill-system']})


def identity(value):
    if not isinstance(value,str) or not value.strip():
        raise ValueError('nonempty identity required')
    return value


def version(value):
    if type(value) is not int or value<1:
        raise ValueError('version/attempt must be a positive integer')
    return value


def versions(value):
    if not isinstance(value,dict) or not value:
        raise ValueError('explicit nonempty version map required')
    for key,val in value.items():
        identity(key);version(val)
    return value


def scope(value):
    if not isinstance(value,dict):
        raise ValueError('scope object required')
    for key in ('account_id','case_id','avatar_id'):
        identity(value.get(key))
    return {key:value[key] for key in ('account_id','case_id','avatar_id')}


def result(operation,payload):
    return {'schema_version':'poju.coordination-result.v1','operation':operation,
            **payload,'external_execution_performed':False,'state_commit_authorized':False,
            'scope_note':'explicit-input reference checks; host authentication, source truth and production integration not certified'}


def plan_request(request,registry):
    """Plan from an explicitly classified intent, not semantic intent detection."""
    identity(request.get('work_id'));scope(request.get('scope'))
    read_versions=versions(request.get('input_versions'))
    for flag in ('context_changed','needs_external_evidence','requires_external_effect'):
        if flag in request and type(request[flag]) is not bool:
            raise ValueError('explicit boolean required for '+flag)
    intent=request.get('intent')
    if intent not in INTENTS:
        return result('plan',{'status':'needs_intent_clarification','steps':[],
                             'question':'这次你希望先聊清楚、看不同走法，还是直接完成一件具体的事？'})
    if not isinstance(registry,list):
        raise ValueError('registry list required')
    names=[r['name'] for r in registry]
    if len(set(names))!=len(names):
        raise ValueError('duplicate registry skill names')
    selected=list(INTENTS[intent])
    if request.get('requires_external_effect') is True and intent not in {'pause','listen'}:
        selected.insert(0,'poju-verify-tool-capabilities')
    if request.get('context_changed') is True and intent not in {'pause','feedback'}:
        selected.insert(0,'poju-revalidate-dependent-results')
    if request.get('needs_external_evidence') is True and intent not in {'pause','listen','research'}:
        selected=['poju-discover-evidence','poju-verify-evidence']+selected
    selected=list(dict.fromkeys(selected))
    missing=[n for n in selected if n not in names]
    if missing:
        return result('plan',{'status':'missing_registered_capability','missing':missing,'steps':[]})
    steps=[]
    for i,name in enumerate(selected,1):
        steps.append({'step_id':request['work_id']+':'+str(i),'skill_name':name,
                      'depends_on':[] if i==1 else [steps[-1]['step_id']],
                      'status':'planned','read_versions':dict(read_versions),
                      'output_use':'proposal_for_coordinator_review'})
    return result('plan',{'work_id':request['work_id'],'intent':intent,
                         'status':'paused' if intent=='pause' else 'planned',
                          'steps':steps,'selected_skill_names':selected,'loaded_skill_names':[],
                         'all_skills_loaded':False,'model_calls_performed':0,
                         'classification_scope':'intent and flags supplied by caller; no natural-language classifier executed'})


def check_handoff(envelope,expected):
    """Validate a proposal against trusted-host expected identity, scope and versions."""
    for key in ('work_id','skill_name'):
        identity(expected.get(key))
    version(expected.get('attempt'))
    expected_scope=scope(expected.get('scope'))
    expected_versions=versions(expected.get('input_versions'))
    allowed=expected.get('allowed_write_kinds')
    if not isinstance(allowed,list) or any(not isinstance(x,str) for x in allowed):
        raise ValueError('explicit allowed_write_kinds list required')
    if not isinstance(envelope,dict):
        raise ValueError('envelope object required')
    issues=[]
    if envelope.get('schema_version')!=SCHEMA:issues.append('unknown_envelope_schema')
    for key in ('work_id','skill_name','attempt'):
        if envelope.get(key)!=expected[key] or (key=='attempt' and type(envelope.get(key)) is not int):
            issues.append('wrong_'+key)
    try:
        if scope(envelope.get('scope'))!=expected_scope:issues.append('scope_mismatch')
    except ValueError:issues.append('scope_missing_or_invalid')
    try:
        if versions(envelope.get('input_versions'))!=expected_versions:issues.append('stale_or_different_input_versions')
    except ValueError:issues.append('input_versions_missing_or_invalid')
    if envelope.get('status') not in {'proposed','partial','blocked','failed','cancelled','completed_work'}:
        issues.append('invalid_work_status')
    if not isinstance(envelope.get('payload'),dict):issues.append('payload_object_required')
    for key in ('evidence_refs','artifact_refs'):
        val=envelope.get(key)
        if not isinstance(val,list) or any(not isinstance(x,str) or not x for x in val):
            issues.append(key+'_must_be_reference_list')
    updates=envelope.get('proposed_updates')
    if not isinstance(updates,list):
        issues.append('proposed_updates_list_required');updates=[]
    seen=set()
    targets=expected.get('record_versions',{})
    if not isinstance(targets,dict):raise ValueError('record_versions must be a map')
    for oid,target_version in targets.items():
        identity(oid);version(target_version)
    for item in updates:
        if not isinstance(item,dict):issues.append('invalid_update');continue
        kind,oid=item.get('record_kind'),item.get('object_id')
        if kind not in allowed:issues.append('write_kind_not_allowed')
        if not isinstance(oid,str) or not oid:issues.append('missing_update_identity');continue
        pair=(kind,oid)
        if pair in seen:issues.append('duplicate_update_identity')
        seen.add(pair)
        try:version(item.get('expected_version'))
        except ValueError:issues.append('invalid_update_version');continue
        if oid not in targets or item['expected_version']!=targets[oid]:
            issues.append('target_version_unknown_or_stale')
    if 'claims_external_execution' in envelope and type(envelope['claims_external_execution']) is not bool:
        issues.append('external_execution_claim_must_be_boolean')
    if 'execution_receipt_refs' in envelope:
        receipt_refs=envelope['execution_receipt_refs']
        if not isinstance(receipt_refs,list) or any(not isinstance(x,str) or not x for x in receipt_refs):
            issues.append('execution_receipt_refs_must_be_reference_list')
    if envelope.get('claims_external_execution') is True and not envelope.get('execution_receipt_refs'):
        issues.append('external_execution_claim_without_receipt')
    return result('handoff',{'work_id':expected['work_id'],
                            'status':'accepted_for_review' if not issues else 'rejected',
                            'issues':sorted(set(issues)),
                            'user_goal_achieved_certified':False,
                            'receipt_semantics_verified':False,
                            'expected_context_assumed_trusted':True})


def affected_results(payload):
    """Propagate invalidation through explicit DAG dependencies, preserving history."""
    nodes=payload.get('nodes');changes=payload.get('changes')
    if not isinstance(nodes,list) or not isinstance(changes,list):
        raise ValueError('nodes and changes lists required')
    by_id={}
    for node in nodes:
        oid=identity(node.get('id'));version(node.get('version'))
        if oid in by_id:raise ValueError('duplicate node identity')
        if not isinstance(node.get('depends_on'),list):raise ValueError('explicit dependency list required')
        by_id[oid]=node
    downstream={x:[] for x in by_id};indegree={x:0 for x in by_id}
    for oid,node in by_id.items():
        if len(set(node['depends_on']))!=len(node['depends_on']):raise ValueError('duplicate dependency')
        for parent in node['depends_on']:
            if parent not in by_id:raise ValueError('unregistered dependency')
            downstream[parent].append(oid);indegree[oid]+=1
    q=deque(x for x in by_id if indegree[x]==0);order=[]
    while q:
        oid=q.popleft();order.append(oid)
        for child in downstream[oid]:
            indegree[child]-=1
            if indegree[child]==0:q.append(child)
    if len(order)!=len(by_id):raise ValueError('same-snapshot dependency graph must be acyclic')
    changed={}
    for change in changes:
        oid=identity(change.get('id'))
        if oid not in by_id:raise ValueError('changed object is not registered')
        if oid in changed:raise ValueError('duplicate changed object')
        version(change.get('new_version'))
        if change['new_version']<=by_id[oid]['version']:raise ValueError('change must advance object version')
        if change.get('change_type') not in {'fact_changed','goal_changed','constraint_changed','source_revoked','metric_rule_changed','evidence_added','state_changed'}:
            raise ValueError('explicit change type required')
        changed[oid]=change
    reached=set(changed);q=deque(changed)
    while q:
        for child in downstream[q.popleft()]:
            if child not in reached:reached.add(child);q.append(child)
    updates=[]
    for oid in order:
        if oid not in reached or oid in changed:continue
        kind=by_id[oid].get('kind')
        state='blocked_pending_review' if kind in {'selection','action','learning_assignment'} else 'needs_review'
        updates.append({'id':oid,'expected_version':by_id[oid]['version'],'proposed_validity':state,
                        'history_preserved':True,'artifact_content_deleted':False})
    return result('invalidate',{'status':'proposed','changed_ids':list(changed),
                               'affected':updates,'unaffected_ids':[x for x in order if x not in reached],
                               'real_state_improvement_inferred':False,'unregistered_dependencies_checked':True})


def recover_run(payload):
    if 'cancel_requested' in payload and type(payload['cancel_requested']) is not bool:
        raise ValueError('explicit boolean required for cancel_requested')
    run=payload.get('run');current=payload.get('current_versions')
    if not isinstance(run,dict):raise ValueError('run object required')
    identity(run.get('work_id'));version(run.get('attempt'));identity(run.get('idempotency_key'))
    read=versions(run.get('input_versions'));current=versions(current)
    if run.get('action_kind') not in {'read_only','draft','external_effect'}:raise ValueError('explicit action kind required')
    status=run.get('status')
    if status not in {'queued','running','waiting_user','waiting_tool','failed','succeeded','cancelled','unknown_outcome'}:
        raise ValueError('invalid run status')
    receipt=run.get('receipt_status','absent')
    if receipt not in {'absent','confirmed_success','confirmed_no_effect','unknown'}:
        raise ValueError('invalid receipt status')
    if payload.get('cancel_requested') is True or status=='cancelled':
        action='stop_future_work_keep_confirmed_effect' if receipt=='confirmed_success' else 'stop_future_work_reconcile_possible_effect'
    elif read!=current:
        action='reject_old_result_replan_current_versions'
    elif run['action_kind']=='external_effect' and (receipt=='unknown' or status=='unknown_outcome' or (status in {'failed','succeeded'} and receipt=='absent')):
        action='reconcile_only_do_not_resubmit'
    elif receipt=='confirmed_success':
        action='reuse_confirmed_receipt_no_repeat'
    elif status in {'waiting_user','waiting_tool'}:
        action='keep_waiting_state_no_fake_progress'
    elif status=='running':
        action='continue_observed_running' if run.get('lease_valid') is True else 'mark_run_status_unconfirmed'
    elif status=='failed':
        action='retry_same_logical_work_with_new_attempt_and_same_effect_key' if run['action_kind']!='external_effect' or receipt=='confirmed_no_effect' else 'reconcile_only_do_not_resubmit'
    elif status=='queued':action='eligible_to_start_after_host_checks'
    else:action='inspect_status_before_any_new_attempt'
    return result('recover',{'work_id':run['work_id'],'status':'proposal','next_action':action,
                             'idempotency_key':run['idempotency_key'],'live_running_claim':action=='continue_observed_running',
                             'effect_reversal_claimed':False,'receipt_truth_certified':False})


def main():
    try:
        data=json.load(sys.stdin);operation=data.get('operation')
        if operation=='plan':
            registry_path=Path(__file__).resolve().parents[1]/'references/system_registry.json'
            out=plan_request(data['request'],json.loads(registry_path.read_text()))
        elif operation=='handoff':out=check_handoff(data['envelope'],data['expected'])
        elif operation=='invalidate':out=affected_results(data)
        elif operation=='recover':out=recover_run(data)
        else:raise ValueError('operation must be plan/handoff/invalidate/recover')
        print(json.dumps(out,ensure_ascii=False,indent=2));return 0
    except (KeyError,TypeError,ValueError) as exc:
        print(json.dumps({'status':'invalid_request','error':str(exc),'state_commit_authorized':False},ensure_ascii=False));return 2


if __name__=='__main__':raise SystemExit(main())
