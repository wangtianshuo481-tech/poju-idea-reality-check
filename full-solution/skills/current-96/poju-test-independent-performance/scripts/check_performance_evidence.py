"""Classify explicitly declared observations without certifying source truth."""
from datetime import date
import json
import sys


def day(value):
    if not isinstance(value, str):
        raise ValueError('ISO date required')
    result = date.fromisoformat(value)
    if result.isoformat() != value:
        raise ValueError('canonical ISO date required')
    return result


def audit_payload(data):
    if not isinstance(data, dict):
        raise ValueError('request must be object')
    spec, attempts = data.get('spec', {}), data.get('attempts', [])
    if not isinstance(spec, dict) or not isinstance(attempts, list):
        raise ValueError('spec object and attempts list required')
    required = ('assessment_id', 'case_revision', 'scope_revision', 'condition_id',
                'subject_id', 'target_task_family', 'rubric_ref', 'allowed_support',
                'training_task_ids')
    missing = [x for x in required if x not in spec or spec[x] in (None, '')]
    retention_needed = spec.get('retention_requested') is True or any(
        isinstance(a, dict) and a.get('purpose') == 'retention' for a in attempts)
    if retention_needed:
        missing += [x for x in ('retention_min_days', 'practice_ended_on')
                    if x not in spec or spec[x] in (None, '')]
    if missing:
        return {'state': 'waiting_spec', 'missing_fields': missing, 'claims_capability_gain': False}
    for key in ('case_revision', 'scope_revision'):
        if type(spec[key]) is not int or spec[key] < 1:
            raise ValueError('positive integer revision required')
    for key in ('assessment_id', 'condition_id', 'subject_id', 'target_task_family', 'rubric_ref'):
        if not isinstance(spec[key], str) or not spec[key].strip():
            raise ValueError('named assessment identities and scope required')
    if spec.get('retention_min_days') is not None and (type(spec['retention_min_days']) is not int or spec['retention_min_days'] < 1):
        raise ValueError('named positive retention interval required')
    for key in ('allowed_support', 'training_task_ids'):
        if not isinstance(spec[key], list) or any(not isinstance(x, str) or not x for x in spec[key]):
            raise ValueError('explicit support/training identity list required')
    cutoff = day(data.get('as_of'))
    practice_end = day(spec['practice_ended_on']) if spec.get('practice_ended_on') is not None else None
    records, seen = [], set()
    for a in attempts:
        if not isinstance(a, dict) or not isinstance(a.get('attempt_id'), str) or not a['attempt_id']:
            raise ValueError('attempt identity required')
        if a['attempt_id'] in seen:
            raise ValueError('duplicate attempt cannot become extra evidence')
        seen.add(a['attempt_id'])
        if a.get('status') not in {'observed', 'pending', 'not_observed', 'unknown', 'not_applicable'}:
            raise ValueError('explicit observation status required')
        reasons = []
        frame = ('assessment_id', 'case_revision', 'scope_revision', 'condition_id', 'subject_id')
        if any(type(a.get(k)) is not int or a[k] < 1 for k in ('case_revision', 'scope_revision')):
            reasons.append('invalid_observation_revision')
        if any(a.get(k) != spec[k] for k in frame):
            reasons.append('different_or_stale_assessment_frame')
        if a.get('status') != 'observed':
            if a.get('passed') is not None:
                raise ValueError('unobserved or inapplicable attempt cannot carry a pass/fail result')
            if a.get('status') == 'not_applicable' and not a.get('applicability_reason'):
                raise ValueError('not-applicable attempt requires explicit reason')
            records.append({'attempt_id': a['attempt_id'], 'classification': 'unobserved', 'passed': None, 'reasons': reasons})
            continue
        if (type(a.get('passed')) is not bool or not isinstance(a.get('evidence_refs'), list)
                or not a['evidence_refs'] or any(not isinstance(x, str) or not x for x in a['evidence_refs'])):
            raise ValueError('observed attempt requires bool result and evidence refs')
        if not isinstance(a.get('task_id'), str) or not a['task_id']:
            raise ValueError('task identity required')
        if a.get('purpose') not in {'training', 'current_task', 'heldout', 'retention'}:
            raise ValueError('assessment purpose required')
        event, known = day(a.get('observed_on')), day(a.get('known_on'))
        if event > known or known > cutoff:
            reasons.append('future_or_inconsistent_observation_time')
        support = a.get('support_used')
        if not isinstance(support, list) or any(not isinstance(x, str) or not x for x in support):
            raise ValueError('actual support list required')
        if a.get('artifact_actor') not in {'person', 'ai', 'shared', 'unknown'}:
            raise ValueError('explicit artifact actor required')
        if a['artifact_actor'] != 'person':
            reasons.append('artifact_not_observed_as_person_performance')
        if any(s not in spec['allowed_support'] for s in support):
            reasons.append('support_outside_declared_conditions')
        if a['purpose'] == 'heldout' and a['task_id'] in spec['training_task_ids']:
            reasons.append('holdout_contaminated_by_training')
        if a['purpose'] == 'heldout' and practice_end is not None and event < practice_end:
            reasons.append('heldout_observation_precedes_practice_end')
        if a['purpose'] == 'retention' and (event - practice_end).days < spec['retention_min_days']:
            reasons.append('retention_interval_not_met')
        if a['purpose'] == 'training':
            reasons.append('training_result_not_new_transfer_evidence')
        eligible = not reasons
        records.append({'attempt_id': a['attempt_id'], 'classification': 'eligible_named_observation' if eligible else 'not_eligible_for_this_claim',
                        'purpose': a['purpose'], 'task_id': a['task_id'], 'passed': a['passed'], 'reasons': reasons})
    eligible = [r for r in records if r['classification'] == 'eligible_named_observation']
    scopes = sorted({r['purpose'] for r in eligible if r['passed'] is True})
    return {'assessment_id': spec['assessment_id'], 'state': 'observations_classified',
            'records': records, 'eligible_observation_count': len(eligible),
            'passed_eligible_observation_count': sum(r['passed'] for r in eligible),
            'positive_evidence_scopes': scopes,
            'claims_universal_mastery': False, 'claims_capability_gain': False,
            'scope': 'named observed tasks and declared support only; no independent source-truth or causality certification'}


def audit(data):
    result = audit_payload(data)
    result.update(skill_name='poju-test-independent-performance', schema_version='1.0',
                  issues=result.get('blocking_issues', []),
                  unresolved=result.get('waiting_on', result.get('missing_fields', [])),
                  proposed_updates=[], next_actions=['按已声明任务和支持条件复核观察；不提交整体能力变化'],
                  return_to_coordinator=result.get('state') in ['waiting_spec'])
    return result


if __name__ == '__main__':
    try:
        print(json.dumps(audit(json.load(sys.stdin)), ensure_ascii=False, indent=2))
    except (ValueError, TypeError, KeyError) as exc:
        print(json.dumps({'state': 'invalid_input', 'error': str(exc), 'claims_capability_gain': False}, ensure_ascii=False))
        raise SystemExit(2)
