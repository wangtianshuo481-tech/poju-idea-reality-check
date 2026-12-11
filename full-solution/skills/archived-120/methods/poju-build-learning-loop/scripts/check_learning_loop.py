"""Check declared learning-plan structure and routing, not learning efficacy."""
import json
import math
import sys


def audit_payload(plan):
    if not isinstance(plan, dict):
        raise ValueError('plan must be an object')
    issues, waiting = [], []
    for key in ('task_id', 'target_task', 'gap_kind', 'case_revision', 'current_case_revision',
                'scope_revision', 'current_scope_revision', 'condition_id'):
        if key not in plan or plan[key] in (None, ''):
            issues.append('missing:' + key)
    for key in ('case_revision', 'current_case_revision', 'scope_revision', 'current_scope_revision'):
        if type(plan.get(key)) is not int or plan[key] < 1:
            issues.append('invalid_revision:' + key)
    if plan.get('case_revision') != plan.get('current_case_revision') or plan.get('scope_revision') != plan.get('current_scope_revision'):
        issues.append('stale_case_or_scope')
    mode = plan.get('mode', 'practice')
    if mode not in {'diagnostic', 'practice', 'transfer', 'retention'}:
        issues.append('invalid_learning_mode')
    gap = plan.get('gap_kind')
    if gap not in {'knowledge', 'skill', 'mixed', 'unknown', 'entry', 'resource', 'permission'}:
        issues.append('invalid_gap_kind')
    if gap in {'entry', 'resource', 'permission', 'unknown'}:
        return {'task_id': plan.get('task_id'), 'state': 'return_to_diagnosis',
                'blocking_issues': issues, 'reason': 'learning need is unestablished or another bottleneck dominates',
                'learning_gain_proven': False, 'execution_authorized': False}
    materials = plan.get('materials', [])
    if not isinstance(materials, list):
        issues.append('materials_must_be_list'); materials = []
    material_map = {}
    for m in materials:
        if not isinstance(m, dict) or not isinstance(m.get('id'), str) or not m['id']:
            issues.append('invalid_material'); continue
        if m['id'] in material_map:
            issues.append('duplicate_material:' + m['id'])
        material_map[m['id']] = m
        if not m.get('source_ref'):
            issues.append('missing_material_source:' + m['id'])
        if m.get('available') is not True or m.get('allowed_use') is not True:
            waiting.append('material_unavailable_or_use_unresolved:' + m['id'])
    segments = plan.get('segments', [])
    if not isinstance(segments, list) or not segments:
        issues.append('bounded_segments_required'); segments = []
    nodes, kinds, training, heldout, retention, baseline = {}, set(), set(), set(), set(), set()
    total = 0.0
    unknown_time = False
    for s in segments:
        if not isinstance(s, dict) or not isinstance(s.get('id'), str) or not s['id']:
            issues.append('invalid_segment'); continue
        if s['id'] in nodes:
            issues.append('duplicate_segment:' + s['id'])
        nodes[s['id']] = s
        kind = s.get('kind'); kinds.add(kind)
        if kind not in {'baseline', 'demo', 'practice', 'feedback', 'heldout', 'delayed_check'}:
            issues.append('invalid_segment_kind:' + s['id'])
        task_ids = s.get('task_ids', [])
        if not isinstance(task_ids, list) or not task_ids or any(not isinstance(t, str) or not t for t in task_ids):
            issues.append('explicit_task_ids_required:' + s['id']); task_ids = []
        if kind == 'heldout':
            heldout.update(task_ids)
        elif kind == 'delayed_check':
            retention.update(task_ids)
        elif kind == 'baseline':
            baseline.update(task_ids)
        else:
            training.update(task_ids)
        minutes = s.get('minutes')
        if minutes is None:
            unknown_time = True
        elif isinstance(minutes, bool) or not isinstance(minutes, (int, float)) or not math.isfinite(minutes) or minutes < 0:
            issues.append('invalid_time:' + s['id'])
        else:
            total += minutes
        if s.get('condition_id') != plan.get('condition_id'):
            issues.append('condition_mismatch:' + s['id'])
        refs = s.get('material_refs', [])
        if not isinstance(refs, list) or any(r not in material_map for r in refs):
            issues.append('unknown_material_reference:' + s['id'])
    required_kinds = {
        'diagnostic': {'baseline'},
        'practice': {'demo', 'practice', 'feedback', 'heldout'},
        'transfer': {'heldout'},
        'retention': {'delayed_check'},
    }.get(mode, set())
    if not required_kinds <= kinds:
        issues.append('missing_segments_for_mode:' + str(mode))
    # Retention may reuse trained items; it is not an unseen transfer claim.
    # A declared baseline cannot depend on an exposure segment.
    def has_exposure_dependency(n, seen=None):
        seen = set() if seen is None else seen
        if n in seen:
            return False
        seen.add(n)
        deps = nodes[n].get('depends_on', [])
        if not isinstance(deps, list):
            return False
        for d in deps:
            if d in nodes and (nodes[d].get('kind') in {'demo', 'practice', 'feedback'} or has_exposure_dependency(d, seen)):
                return True
        return False
    if any(s.get('kind') == 'baseline' and has_exposure_dependency(sid) for sid, s in nodes.items()):
        issues.append('baseline_depends_on_training_exposure')
    if plan.get('retention_claim_requested') is True and 'delayed_check' not in kinds:
        issues.append('retention_claim_needs_delayed_check')
    if (training | baseline) & heldout:
        issues.append('training_holdout_task_overlap')
    visiting, visited = set(), set()
    def visit(n):
        if n in visiting:
            issues.append('dependency_cycle'); return
        if n in visited:
            return
        visiting.add(n)
        deps = nodes[n].get('depends_on', [])
        if not isinstance(deps, list):
            issues.append('dependencies_must_be_list:' + n); deps = []
        for d in deps:
            if d not in nodes:
                issues.append('unknown_dependency:' + n)
            else:
                visit(d)
        visiting.remove(n); visited.add(n)
    for n in nodes:
        visit(n)
    budget = plan.get('budget_minutes')
    if budget is None or unknown_time:
        waiting.append('resource_fit_not_yet_known')
    elif isinstance(budget, bool) or not isinstance(budget, (int, float)) or not math.isfinite(budget) or budget < 0:
        issues.append('invalid_budget')
    elif total > budget:
        issues.append('learning_plan_exceeds_allocated_budget')
    state = 'needs_revision' if issues else 'waiting_inputs' if waiting else 'ready_for_bounded_practice'
    return {'task_id': plan.get('task_id'), 'state': state, 'blocking_issues': sorted(set(issues)),
            'waiting_on': waiting, 'planned_minutes_known_part': total,
            'time_estimate_complete': not unknown_time, 'learning_gain_proven': False,
            'mode': mode, 'declared_retention_task_ids': sorted(retention),
            'declared_unseen_transfer_task_ids': sorted(heldout),
            'declared_baseline_task_ids': sorted(baseline),
            'execution_authorized': False,
            'scope': 'declared plan checks only; requires actual practice, observation and user agreement'}


def audit(data):
    result = audit_payload(data)
    result.update(skill_name='poju-build-learning-loop', schema_version='1.0',
                  issues=result.get('blocking_issues', []),
                  unresolved=result.get('waiting_on', result.get('missing_fields', [])),
                  proposed_updates=[], next_actions=['给出下一项可承担的练习或先解决真正卡点'],
                  return_to_coordinator=result.get('state') in ['return_to_diagnosis','needs_revision','waiting_inputs'])
    return result


if __name__ == '__main__':
    try:
        print(json.dumps(audit(json.load(sys.stdin)), ensure_ascii=False, indent=2))
    except (ValueError, TypeError, KeyError) as exc:
        print(json.dumps({'state': 'invalid_input', 'error': str(exc), 'execution_authorized': False}, ensure_ascii=False))
        raise SystemExit(2)
