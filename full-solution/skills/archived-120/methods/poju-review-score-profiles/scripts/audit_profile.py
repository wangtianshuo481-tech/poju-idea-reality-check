"""Check explicit profile declarations; never certify measurement validity."""
import json
import math
import sys


def number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def audit(profile):
    if not isinstance(profile, dict):
        raise ValueError('profile must be an object')
    if 'score_method' in profile and 'score_type' not in profile:
        return audit_candidate_blueprint(profile)
    issues = []
    required = ['id', 'construct', 'use_scope', 'unit', 'window', 'score_type',
                'support_policy', 'missing_policy', 'hard_gates', 'measurement_status']
    for key in required:
        if key not in profile or profile[key] is None or profile[key] == '':
            issues.append('missing:' + key)
    kind = profile.get('score_type')
    if kind not in {'binary_predicate', 'frozen_checklist_fraction', 'fixed_linear_gap', 'ordinal_policy'}:
        issues.append('unsupported_score_type')
    if kind == 'binary_predicate' and not profile.get('predicate'):
        issues.append('missing:predicate')
    if kind == 'frozen_checklist_fraction':
        items = profile.get('checklist_items')
        if not isinstance(items, list) or not items:
            issues.append('frozen_checklist_required')
        elif any(not isinstance(x, dict) or not isinstance(x.get('id'), str) or not x['id'] for x in items):
            issues.append('stable_checklist_ids_required')
        elif len({x['id'] for x in items}) != len(items):
            issues.append('duplicate_checklist_ids')
    if kind == 'fixed_linear_gap':
        baseline, target = profile.get('baseline'), profile.get('target')
        if not number(baseline) or not number(target):
            issues.append('finite_baseline_target_required')
        elif baseline == target:
            issues.append('zero_initial_gap_requires_explicit_sufficiency_policy')
        if profile.get('scale_allows_difference') is not True:
            issues.append('difference_scale_not_declared')
    if kind == 'ordinal_policy':
        if not isinstance(profile.get('anchors'), dict) or len(profile['anchors']) < 2:
            issues.append('explicit_ordinal_anchors_required')
        if profile.get('aggregate_by') in {'mean', 'sum', 'weighted_sum'}:
            issues.append('ordinal_codes_not_automatically_additive')
    if profile.get('claims_as_success_probability') is True:
        issues.append('state_or_completion_is_not_success_probability')
    if profile.get('uses_support_penalty') is True:
        issues.append('support_penalty_requires_separate_construct_review')
    if profile.get('counts_record_quality_as_state_improvement') is True:
        issues.append('record_quality_is_not_state_change')
    if profile.get('unknown_as_zero') is True:
        issues.append('unknown_is_not_zero')
    return {'profile_id': profile.get('id'), 'structural_checks_passed': not issues,
            'blocking_issues': issues, 'measurement_validity_certified': False,
            'user_scoring_authorized': False,
            'review_still_required': ['source_support', 'construct_coherence', 'dependency_and_gates',
                                      'content_review', 'scoring_agreement', 'named_use_scope'],
            'scope': 'explicit declarations only; no semantic or empirical certification'}


def audit_candidate_blueprint(profile):
    """Recognize the V2 design schema; it is not a bound scoring request."""
    required = ['id', 'definition', 'observation_unit', 'observation_window',
                'raw_fields', 'score_method', 'coding', 'support_policy',
                'evidence_state_policy', 'gate_conditions', 'measurement_status']
    issues = ['missing:' + k for k in required if k not in profile or profile[k] is None or profile[k] == '']
    kinds = {'binary_predicate', 'frozen_fraction', 'all_of_gate', 'stage_share_completion',
             'amount_coverage', 'time_feasibility', 'unit_coverage', 'time_coverage'}
    if profile.get('score_method') not in kinds:
        issues.append('unsupported_candidate_score_method')
    if not isinstance(profile.get('coding'), dict) or not profile['coding'].get('formula'):
        issues.append('explicit_candidate_formula_required')
    if not isinstance(profile.get('raw_fields'), list) or not profile['raw_fields']:
        issues.append('declared_runtime_fields_required')
    if profile.get('user_scoring_authorized') is not False:
        issues.append('candidate_blueprint_cannot_self_authorize_user_scoring')
    if profile.get('revision_type') in {'operational_revision_of_existing_definition', 'derived_view_not_new_construct'} and profile.get('counts_as_new_independent_dimension') is not False:
        issues.append('revision_or_derived_view_is_not_new_independent_construct')
    return {'profile_id': profile.get('id'), 'input_schema': 'v2_candidate_blueprint',
            'structural_checks_passed': not issues, 'blocking_issues': issues,
            'runtime_scoring_ready': False, 'runtime_fields_to_bind': profile.get('raw_fields', []),
            'measurement_validity_certified': False, 'user_scoring_authorized': False,
            'review_still_required': ['source_support', 'construct_coherence', 'actual_frozen_denominator',
                                      'goal_and_condition_binding', 'independent_content_review', 'named_use_scope'],
            'scope': 'candidate design schema only; not a runtime score or measurement validation'}


if __name__ == '__main__':
    try:
        print(json.dumps(audit(json.load(sys.stdin)), ensure_ascii=False, indent=2))
    except (ValueError, TypeError, KeyError) as exc:
        print(json.dumps({'error': str(exc), 'user_scoring_authorized': False}, ensure_ascii=False))
        raise SystemExit(2)
