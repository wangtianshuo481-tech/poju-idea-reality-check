"""Audit declared decision records; never authorize actions or certify safety."""
import json
import sys

STATES = {'met', 'not_met', 'unknown', 'not_applicable'}


def text(value, label):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(label + ' must be nonempty text')
    return value


def audit(data):
    if not isinstance(data, dict):
        raise ValueError('request must be an object')
    operation = data.get('operation')
    if operation not in {'prepare', 'precommit', 'review'}:
        raise ValueError('operation must be prepare, precommit or review')
    decision_id = text(data.get('decision_id'), 'decision_id')
    if data.get('goal_status') not in {'confirmed', 'provisional', 'undecided'}:
        raise ValueError('goal_status must distinguish confirmed, provisional and undecided')
    conditions = data.get('conditions', [])
    if not isinstance(conditions, list) or len(conditions) > 200:
        raise ValueError('conditions must be a list of at most 200')
    ids = set(); breached = []; pending = []; gaps = []
    for row in conditions:
        if not isinstance(row, dict):
            raise ValueError('condition must be an object')
        cid = text(row.get('id'), 'condition id')
        if cid in ids:
            raise ValueError('duplicate condition id')
        ids.add(cid)
        if row.get('kind') not in {'necessary', 'preference'} or row.get('state') not in STATES:
            raise ValueError('condition kind/state is invalid')
        evidence = row.get('evidence_refs', [])
        if not isinstance(evidence, list) or any(not isinstance(e, str) or not e.strip() for e in evidence):
            raise ValueError('evidence_refs must be nonempty text references')
        if row['state'] == 'not_applicable':
            text(row.get('reason'), 'not_applicable reason')
        if row['state'] in {'met', 'not_met'} and not evidence:
            gaps.append(cid + ':state_lacks_reference')
        if row['kind'] == 'necessary':
            if row['state'] == 'not_met' and evidence:
                breached.append(cid)
            elif row['state'] == 'unknown' or (row['state'] in {'met', 'not_met'} and not evidence):
                pending.append(cid)
    branches = data.get('branches', {})
    if not isinstance(branches, dict):
        raise ValueError('branches must be an object')
    for name in ['supportive', 'adverse', 'unknown']:
        if not isinstance(branches.get(name), str) or not branches[name].strip():
            gaps.append('missing_branch:' + name)
    if not isinstance(data.get('review_trigger'), str) or not data['review_trigger'].strip():
        gaps.append('missing_review_trigger')
    if operation == 'precommit' and not any(r['kind'] == 'necessary' for r in conditions):
        gaps.append('no_necessary_condition_scope_declared')
    budget = data.get('budget_status', 'not_assessed')
    if budget not in {'arithmetic_within_limit', 'over_limit', 'unresolved', 'not_applicable', 'not_assessed'}:
        raise ValueError('unknown budget status')
    if budget == 'not_applicable':
        text(data.get('budget_not_applicable_reason'), 'budget not-applicable reason')
    if budget == 'over_limit':
        breached.append('declared_budget_over_limit')
    elif budget in {'unresolved', 'not_assessed'}:
        pending.append('declared_budget_not_resolved')
    out = {'schema_version': 'poju.decision-record.v1', 'decision_id': decision_id,
           'operation': operation, 'declared_unmet_necessary_conditions': breached,
           'unresolved_necessary_conditions': pending, 'record_gaps': gaps,
           'external_execution_performed': False, 'authorization_verified': False,
           'real_world_safety_certified': False, 'evidence_truth_verified': False}
    if operation == 'prepare':
        out['status'] = 'prepare_without_assuming_commitment'
        out['next_step'] = 'Produce a bounded draft, comparison or factual check; preserve specific blocked commitments and unresolved conditions.'
    elif operation == 'precommit':
        out['status'] = ('hold_specific_commitment' if breached else
                         'needs_decisive_checks' if pending or gaps else
                         'declared_checks_recorded_not_permission')
        out['next_step'] = 'Keep independent preparation available. Actual authority, current facts, omitted exposures and acceptance remain for the trusted host and the person.'
    else:
        outcome = data.get('outcome')
        process = data.get('process_observation')
        if outcome not in {'favorable', 'adverse', 'mixed', 'unknown'}:
            raise ValueError('outcome must preserve mixed and unknown')
        if process not in {'material_error_observed', 'no_material_error_observed_in_scope', 'not_assessed'}:
            raise ValueError('process observation must preserve its scope')
        refs = data.get('process_evidence_refs', [])
        if not isinstance(refs, list) or any(not isinstance(e, str) or not e.strip() for e in refs):
            raise ValueError('process_evidence_refs must be text references')
        if process != 'not_assessed' and not refs:
            process = 'not_assessed';gaps.append('process_judgment_lacks_reference')
        if process == 'no_material_error_observed_in_scope' and breached:
            process = 'not_assessed';gaps.append('process_judgment_conflicts_with_declared_constraints')
        out.update(status='review_recorded_not_causal_attribution', outcome=outcome,
                   process_observation=process,
                   review_cell=process + '__' + outcome,
                   next_step='Update only the supported assumption, control or plan. A favorable outcome does not erase a known breach; an adverse outcome does not establish an error. No-error-observed is not a zero-error certificate.')
    return out


def main():
    try:
        data = json.load(sys.stdin)
        result = audit(data)
    except (ValueError, TypeError, KeyError) as exc:
        print(json.dumps({'status': 'invalid_input', 'error': str(exc), 'external_execution_performed': False}, ensure_ascii=False))
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
