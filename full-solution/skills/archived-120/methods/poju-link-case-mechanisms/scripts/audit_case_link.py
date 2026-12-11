"""Check a proposed case-link card without claiming source or causal validation."""
import json
import sys


def audit(card):
    if not isinstance(card, dict):
        raise ValueError('card must be an object')
    issues = []
    for key in ['case_id', 'episode_id', 'user_goal', 'source_locators',
                'mechanism_hypothesis', 'preconditions', 'differences',
                'competing_explanations', 'next_observation']:
        if key not in card or card[key] in (None, '', []):
            issues.append('missing:' + key)
    conditions = card.get('preconditions', [])
    if not isinstance(conditions, list):
        issues.append('preconditions_must_be_list')
        conditions = []
    valid = {'satisfied', 'establishable', 'unknown', 'unmet', 'not_applicable'}
    seen = set()
    prerequisites = []
    for condition in conditions:
        if not isinstance(condition, dict) or not isinstance(condition.get('id'), str) or not condition['id']:
            issues.append('invalid_condition_identity')
            continue
        if condition['id'] in seen:
            issues.append('duplicate_condition_identity')
        seen.add(condition['id'])
        if condition.get('status') not in valid:
            issues.append('invalid_condition_status:' + condition['id'])
        if condition.get('critical', True) is not False and condition.get('status') not in {'satisfied', 'not_applicable'}:
            prerequisites.append({'id': condition['id'], 'status': condition.get('status')})
    if 'predicted_success_probability' in card or 'hero_similarity_percent' in card:
        issues.append('analogy_does_not_establish_personal_success_probability_or_hero_similarity')
    return {'case_id': card.get('case_id'), 'episode_id': card.get('episode_id'),
            'structural_checks_passed': not issues, 'issues': issues,
            'critical_prerequisites_to_check_or_establish': prerequisites,
            'next_mode': 'repair_card' if issues else ('check_or_establish_conditions' if prerequisites else 'consider_bounded_observation'),
            'mechanism_causally_verified': False, 'source_entailment_verified': False,
            'execution_authorized': False, 'scope': 'card completeness and declared conditions only'}


if __name__ == '__main__':
    try:
        print(json.dumps(audit(json.load(sys.stdin)), ensure_ascii=False, indent=2))
    except (ValueError, TypeError, KeyError) as exc:
        print(json.dumps({'error': str(exc), 'execution_authorized': False}, ensure_ascii=False))
        raise SystemExit(2)
