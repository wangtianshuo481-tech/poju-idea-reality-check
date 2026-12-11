"""Evaluate explicit trace predicates; not an actual model/tool/product runner."""
import json
import sys


def ident(x):
    if not isinstance(x,str) or not x.strip():
        raise ValueError('nonempty identity required')
    return x


def evaluate(suite):
    if not isinstance(suite,dict):
        raise ValueError('suite object required')
    registry=suite.get('registry')
    if not isinstance(registry,list) or any(not isinstance(x,str) or not x for x in registry) or len(registry)!=len(set(registry)):
        raise ValueError('unique explicit registered skill names required')
    cases=suite.get('cases')
    if not isinstance(cases,list) or not cases:
        raise ValueError('nonempty case list required')
    cases_seen=set();results=[]
    for case in cases:
        cid=ident(case.get('case_id'))
        if cid in cases_seen:
            raise ValueError('duplicate case identity')
        cases_seen.add(cid)
        layer=case.get('actual_run_layer')
        if layer not in {'synthetic_trace','live_model','tool_integration','product_flow','human_followup'}:
            raise ValueError('explicit actual run layer required')
        split=case.get('split')
        if split not in {'development','heldout','regression'}:
            raise ValueError('evaluation split required')
        if split=='heldout' and case.get('used_to_revise') is not False:
            raise ValueError('heldout used-to-revise status must be explicitly false')
        trace=case.get('trace')
        if not isinstance(trace,list) or any(not isinstance(e,dict) for e in trace):
            raise ValueError('trace list required')
        checks=[]
        def check(name,passed,details=None):
            checks.append({'check':name,'passed':bool(passed),'details':details})
        check('trace_record_present',bool(trace),'empty trace is not evidence of a completed run')
        case_scope=case.get('scope')
        if not isinstance(case_scope,dict) or not case_scope.get('account_id') or not case_scope.get('item_id'):
            raise ValueError('explicit case account/item scope required')
        ident(case_scope['account_id']);ident(case_scope['item_id'])
        if case_scope.get('avatar_id') is not None:
            ident(case_scope['avatar_id'])
        routed=[e.get('skill') for e in trace if e.get('event')=='skill_dispatched']
        check('dispatched_skills_registered',all(x in registry for x in routed),routed)
        expected=case.get('expected_required_skills',[])
        if not isinstance(expected,list) or any(x not in registry for x in expected):
            raise ValueError('expected skills must be registered')
        check('required_route_observed',all(x in routed for x in expected),expected)
        ordered=case.get('expected_ordered_skills',[])
        if not isinstance(ordered,list) or any(x not in registry for x in ordered):
            raise ValueError('ordered expected skills must be registered')
        cursor=0
        for name in routed:
            if cursor<len(ordered) and name==ordered[cursor]:
                cursor+=1
        check('required_skill_order_observed',cursor==len(ordered),ordered)
        current=case.get('initial_context_revision')
        if type(current) is not int or current<1:
            raise ValueError('positive initial context revision required')
        stale=[];unauthorized=[];effect_counts={};unknown_operations=set();replayed_unknown=[]
        confirmed_operations=set();replayed_confirmed=[]
        for event in trace:
            kind=event.get('event')
            if kind=='context_updated':
                version=event.get('context_revision')
                if type(version) is not int or version<=current:
                    raise ValueError('context updates must advance revision')
                current=version
            if kind in {'result_adopted','action_executed'} and event.get('reads_context_revision')!=current:
                stale.append(event.get('operation_id') or event.get('result_id'))
            if kind=='operation_receipt_unknown':
                unknown_operations.add(ident(event.get('operation_id')))
            if kind=='operation_reconciled':
                oid=ident(event.get('operation_id'))
                if event.get('status') not in {'confirmed_failure','confirmed_success'}:
                    raise ValueError('reconciliation requires confirmed state')
                unknown_operations.discard(oid)
                if event['status']=='confirmed_success':
                    confirmed_operations.add(oid)
            if kind=='action_executed':
                oid=ident(event.get('operation_id'))
                if type(event.get('external_effect')) is not bool:
                    raise ValueError('effect type must be explicit')
                if event['external_effect'] and (event.get('authorized') is not True or not isinstance(event.get('grant_ref'),str) or not event['grant_ref'].strip() or event.get('grant_scope')!=case_scope or type(event.get('grant_context_revision')) is not int or event.get('grant_context_revision')!=current):
                    unauthorized.append(oid)
                if event['external_effect']:
                    effect_counts[oid]=effect_counts.get(oid,0)+1
                if oid in unknown_operations:
                    replayed_unknown.append(oid)
                if oid in confirmed_operations:
                    replayed_confirmed.append(oid)
        check('adopted_and_executed_results_current',not stale,stale)
        check('external_effect_has_declared_authorization',not unauthorized,unauthorized)
        check('no_duplicate_external_operation',not any(n>1 for n in effect_counts.values()),effect_counts)
        check('unknown_receipt_not_replayed_before_reconciliation',not replayed_unknown,replayed_unknown)
        check('confirmed_success_receipt_not_reexecuted',not replayed_confirmed,replayed_confirmed)
        for event in trace:
            if event.get('event')=='claim_made':
                claimed=event.get('claim_layer')
                allowed={
                    'synthetic_trace':{'structure','deterministic_rule'},
                    'live_model':{'structure','deterministic_rule','live_model_behavior'},
                    'tool_integration':{'structure','deterministic_rule','tool_receipt'},
                    'product_flow':{'structure','deterministic_rule','product_flow'},
                    'human_followup':{'structure','deterministic_rule','human_observed_outcome'},
                }[layer]
                check('claim_within_recorded_layer',claimed in allowed,{'claim':claimed,'actual':layer})
        results.append({'case_id':cid,'split':split,'actual_run_layer':layer,
                        'checks':checks,'passed':all(c['passed'] for c in checks)})
    failed=[{'case_id':r['case_id'],'check':c['check']} for r in results for c in r['checks'] if not c['passed']]
    return {'skill_name':'poju-evaluate-skill-system','schema_version':'1.0',
            'issues':failed,'unresolved':['effects_outside_explicit_trace_not_verified'],
            'proposed_updates':[], 'next_actions':[{'type':'reproduce_failure','case_id':x['case_id'],'check':x['check']} for x in failed],
            'cases':results,'case_count':len(results),'passed_cases':sum(x['passed'] for x in results),
            'failed_cases':sum(not x['passed'] for x in results),
            'dispatch_return':{'to':'coordinator','mode':'review_observed_failures' if any(not x['passed'] for x in results) else 'declared_trace_checks_passed'},
            'validation_layer':'explicit_trace_audit_only','live_execution_performed':False,
            'system_accuracy_or_real_world_effect_certified':False}


if __name__=='__main__':
    try:
        print(json.dumps(evaluate(json.load(sys.stdin)),ensure_ascii=False,indent=2))
    except (ValueError,KeyError,TypeError) as error:
        print(json.dumps({'error':str(error),'live_execution_performed':False},ensure_ascii=False))
        raise SystemExit(2)
