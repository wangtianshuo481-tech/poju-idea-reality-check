"""Audit declared case clusters/splits; not a representativeness certificate."""
import json
import sys
from collections import Counter

SPLITS={'development','evaluation','context'}
OUTCOMES={'success','partial','failure','withdrawn','ongoing','unknown'}


def audit(data):
    if not isinstance(data,dict) or not isinstance(data.get('cases'),list):
        raise ValueError('selection object with cases list required')
    issues=[]
    unresolved=[]
    for key in ('target_population','sampling_frame','selection_rationale'):
        if not isinstance(data.get(key),str) or not data[key].strip():
            issues.append('missing:'+key)
    method=data.get('selection_method')
    if method not in {'purposive','random','stratified','complete_frame','unknown'}:
        issues.append('selection_method_required')
    if method in {'random','stratified'} and not data.get('sampling_receipt'):
        issues.append('randomization_receipt_missing')
    if method=='unknown':
        unresolved.append('selection_process_unknown')
    ids=set()
    person_splits={}
    family_splits={}
    outcomes=Counter()
    split_counts=Counter()
    missing_family=0
    duplicate_episode_keys=set()
    episode_keys=set()
    for case in data['cases']:
        if not isinstance(case,dict) or not isinstance(case.get('case_id'),str) or not case['case_id'].strip():
            issues.append('case_identity_required')
            continue
        cid=case['case_id']
        if cid in ids:
            issues.append('duplicate_case_identity:'+cid)
            continue
        ids.add(cid)
        person,split,outcome=case.get('person_id'),case.get('split'),case.get('outcome')
        if not isinstance(person,str) or not person.strip():
            issues.append('person_identity_required:'+cid)
            continue
        if split not in SPLITS:
            issues.append('invalid_split:'+cid)
            continue
        if outcome not in OUTCOMES:
            issues.append('invalid_outcome:'+cid)
            continue
        person_splits.setdefault(person,set()).add(split)
        outcomes[outcome]+=1
        split_counts[split]+=1
        episode=case.get('episode_id')
        if episode:
            key=(person,episode)
            if key in episode_keys:
                duplicate_episode_keys.add(key)
            episode_keys.add(key)
        families=case.get('source_family_ids')
        if not isinstance(families,list) or not families or any(not isinstance(x,str) or not x for x in families):
            missing_family+=1
            unresolved.append('source_family_unknown:'+cid)
        else:
            if len(set(families))!=len(families):
                issues.append('duplicate_family_in_case:'+cid)
            for family in set(families):
                family_splits.setdefault(family,set()).add(split)
        exposure=case.get('prior_exposure')
        if exposure not in {'yes','no','unknown'}:
            issues.append('prior_exposure_status_required:'+cid)
        elif split=='evaluation' and exposure=='yes':
            issues.append('evaluation_prior_exposure:'+cid)
        elif split=='evaluation' and exposure=='unknown':
            unresolved.append('evaluation_exposure_unknown:'+cid)
        if split=='context' and case.get('used_to_change_method') is True:
            issues.append('context_used_in_development:'+cid)
    person_leaks=sorted(k for k,v in person_splits.items() if {'development','evaluation'}<=v)
    family_leaks=sorted(k for k,v in family_splits.items() if {'development','evaluation'}<=v)
    issues+=['person_split_leakage:'+x for x in person_leaks]
    issues+=['source_family_split_leakage:'+x for x in family_leaks]
    issues+=['duplicate_person_episode:'+a+':'+b for a,b in sorted(duplicate_episode_keys)]
    if outcomes and set(outcomes)=={'success'}:
        unresolved.append('only_recorded_successes_visible')
    return {'schema_version':1,'skill_name':'poju-audit-case-selection','issues':issues,
            'unresolved':unresolved,'structural_checks_passed':not issues,
            'case_records':len(ids),'distinct_person_ids':len(person_splits),
            'declared_source_families':len(family_splits),'cases_without_known_family':missing_family,
            'outcome_counts':dict(outcomes),'split_counts':dict(split_counts),
            'person_split_leaks':person_leaks,'source_family_split_leaks':family_leaks,
            'representativeness_certified':False,'randomization_execution_certified':False,
            'causal_or_success_probability_certified':False,
            'proposed_updates':[],'evidence_refs':[],
            'next_actions':[{'kind':'repair_design_or_limit_inference','issue':x} for x in issues+unresolved],
            'return_to_coordinator':bool(issues or unresolved),
            'scope':'declared sample frame, grouping and split audit only; no population or source truth verification'}


if __name__=='__main__':
    if sys.argv[1:]==['--help']:
        print(json.dumps({'usage': 'python3 audit_selection.py < request.json', 'required_top_level_fields': ['target_population', 'sampling_frame', 'selection_method', 'selection_rationale', 'cases'], 'scope': 'explicit inputs only; no external access or authority'},ensure_ascii=False,indent=2))
        raise SystemExit(0)
    try:
        if sys.argv[1:]:
            raise ValueError('only --help or JSON on stdin is supported')
        print(json.dumps(audit(json.load(sys.stdin)),ensure_ascii=False,indent=2))
    except (TypeError,ValueError,KeyError) as exc:
        print(json.dumps({'error':str(exc),'representativeness_certified':False},ensure_ascii=False))
        raise SystemExit(2)
