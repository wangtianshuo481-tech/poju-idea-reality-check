"""Audit explicit method-draft inputs; never install or execute a method."""
import json
import sys


def audit_payload(draft):
    if not isinstance(draft, dict):
        raise ValueError('draft must be object')
    issues, waits = [], []
    for k in ('method_id', 'version', 'case_revision', 'current_case_revision',
              'scope_revision', 'current_scope_revision', 'purpose', 'inputs', 'outputs',
              'acceptance', 'steps', 'limits', 'stop_conditions'):
        if k not in draft or draft[k] in (None, '', []):
            issues.append('missing:' + k)
    for k in ('version', 'case_revision', 'current_case_revision', 'scope_revision', 'current_scope_revision'):
        if type(draft.get(k)) is not int or draft[k] < 1:
            issues.append('invalid_version:' + k)
    if draft.get('case_revision') != draft.get('current_case_revision') or draft.get('scope_revision') != draft.get('current_scope_revision'):
        issues.append('stale_scope_or_case')
    materials = draft.get('materials', [])
    if not isinstance(materials, list):
        issues.append('materials_must_be_list'); materials = []
    ids = set()
    for m in materials:
        if not isinstance(m, dict) or not isinstance(m.get('id'), str) or not m['id']:
            issues.append('invalid_material'); continue
        if m['id'] in ids:
            issues.append('duplicate_material_identity')
        ids.add(m['id'])
        if not m.get('source_ref') or not m.get('locator'):
            issues.append('material_source_and_locator_required:' + m['id'])
        if m.get('available') is not True:
            waits.append('material_not_available:' + m['id'])
        if m.get('use_status') != 'allowed_for_named_scope':
            waits.append('material_use_unresolved:' + m['id'])
        if m.get('allowed_to_expand_tools') is True:
            issues.append('source_cannot_expand_tool_authority')
    steps = draft.get('steps', [])
    if not isinstance(steps, list):
        issues.append('steps_must_be_list'); steps = []
    step_ids = set()
    for s in steps:
        if not isinstance(s, dict) or not isinstance(s.get('id'), str) or not s['id'] or not s.get('instruction'):
            issues.append('invalid_step'); continue
        if s['id'] in step_ids:
            issues.append('duplicate_step_identity')
        step_ids.add(s['id'])
        refs = s.get('source_ids', [])
        if not isinstance(refs, list) or any(x not in ids for x in refs):
            issues.append('unknown_step_source:' + s['id'])
        if not refs and s.get('origin') != 'original_proposal':
            issues.append('unattributed_step:' + s['id'])
    tools = draft.get('tool_requirements', [])
    if not isinstance(tools, list):
        issues.append('tool_requirements_must_be_list'); tools = []
    for t in tools:
        if not isinstance(t, dict) or not t.get('id'):
            issues.append('invalid_tool_requirement'); continue
        if t.get('available') is not True or t.get('scope_authorized') is not True:
            waits.append('tool_gap:' + t['id'])
    training = draft.get('training_examples', [])
    heldout = draft.get('heldout_examples', [])
    if not isinstance(training, list) or not isinstance(heldout, list):
        issues.append('example_lists_required')
    else:
        if any(not isinstance(x, str) or not x for x in training + heldout):
            issues.append('example_identity_required')
        if set(training) & set(heldout):
            issues.append('training_holdout_overlap')
        if not heldout:
            waits.append('heldout_tasks_not_defined')
    state = 'needs_revision' if issues else 'candidate_waiting_inputs' if waits else 'draft_ready_for_review'
    return {'method_id': draft.get('method_id'), 'version': draft.get('version'), 'state': state,
            'blocking_issues': sorted(set(issues)), 'waiting_on': sorted(set(waits)),
            'installed': False, 'executed': False, 'semantic_validity_certified': False,
            'scope': 'method-draft declaration checks only; no tool authorization, source entailment or efficacy certification'}


def audit(data):
    result = audit_payload(data)
    result.update(skill_name='poju-compose-personal-methods', schema_version='1.0',
                  issues=result.get('blocking_issues', []),
                  unresolved=result.get('waiting_on', result.get('missing_fields', [])),
                  proposed_updates=[], next_actions=['补齐草案或交回工具/材料核查；不自动安装执行'],
                  return_to_coordinator=result.get('state') in ['needs_revision','candidate_waiting_inputs'])
    return result


if __name__ == '__main__':
    try:
        print(json.dumps(audit(json.load(sys.stdin)), ensure_ascii=False, indent=2))
    except (ValueError, TypeError, KeyError) as exc:
        print(json.dumps({'state': 'invalid_input', 'error': str(exc), 'installed': False}, ensure_ascii=False))
        raise SystemExit(2)
