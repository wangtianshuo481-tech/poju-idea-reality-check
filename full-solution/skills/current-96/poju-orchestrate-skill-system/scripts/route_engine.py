"""Research prototype. Policy scores are not validated measures or probabilities.

No network or model calls. Stdlib only. Unknowns never become zero observations.
"""
from __future__ import annotations

import math
from datetime import date
from fractions import Fraction
from typing import Any


def number(value: Any, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f'{name}: finite number required')
    if not math.isfinite(value):
        raise ValueError(f'{name}: finite number required')
    return float(value)


def score100(value: Any) -> float:
    out = number(value, 'score')
    if not 0 <= out <= 100:
        raise ValueError('score outside 0..100')
    return out


def version_number(value: Any, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ValueError(f'{name}: positive integer version required')
    return value


def score_observation(raw: Any, spec: dict, *, evidence_ids: list[str],
                      observation_status: str = 'observed') -> dict:
    """Encode a declared observable, not the value or potential of a person."""
    if observation_status not in {'observed', 'unknown', 'not_applicable', 'not_executed', 'not_observed', 'pending'}:
        raise ValueError('invalid observation status')
    kind = spec['kind']
    if kind not in {'binary_gate', 'ordinal_policy', 'linear_target'}:
        raise ValueError('unknown score kind')
    scale = 'ordinal' if kind == 'ordinal_policy' else 'policy_interval_assumed'
    if observation_status != 'observed' or raw is None:
        return {'raw': raw, 'score': None, 'status': 'unknown' if observation_status == 'observed' else observation_status,
                'scale': scale, 'evidence_ids': evidence_ids, 'validation': 'not_empirically_validated'}
    if not evidence_ids:
        raise ValueError('observed score requires traceable evidence')
    if kind == 'binary_gate':
        if not isinstance(raw, bool):
            raise ValueError('binary observable requires true/false, not truthy text')
        result = 100.0 if raw else 0.0
    elif kind == 'ordinal_policy':
        if isinstance(raw, bool) or not isinstance(raw, int) or raw not in range(5):
            raise ValueError('ordinal level must be integer 0..4')
        if len(spec.get('anchors', [])) != 5:
            raise ValueError('five explicit anchors required')
        result = float(raw * 25)
    else:
        observed = number(raw, 'raw')
        zero, target = number(spec['zero'], 'zero'), number(spec['target'], 'target')
        if zero == target:
            raise ValueError('distinct anchors required')
        result = min(100.0, max(0.0, 100 * (observed - zero) / (target - zero)))
    return {'raw': raw, 'score': result, 'status': 'observed', 'scale': scale,
            'evidence_ids': evidence_ids, 'validation': 'not_empirically_validated'}


def flatten_weights(tree: dict) -> dict[str, float]:
    """Sibling weights are explicit and sum to one; adding children cannot add mass."""
    flat: dict[str, float] = {}
    def visit(node: dict, mass: float) -> None:
        children = node.get('children')
        if children is None:
            key = node['id']
            if key in flat:
                raise ValueError('duplicate criterion ID')
            flat[key] = mass
            return
        if not children:
            raise ValueError('empty weighting branch')
        weights = [number(c['local_weight'], 'local_weight') for c in children]
        if any(w < 0 for w in weights) or not math.isclose(sum(weights), 1, abs_tol=1e-9):
            raise ValueError('sibling weights must be nonnegative and sum to one')
        for child, weight in zip(children, weights):
            visit(child, mass * weight)
    visit(tree, 1.0)
    return flat


def validate_criteria(criteria: list[dict]) -> None:
    if not criteria or len({c['id'] for c in criteria}) != len(criteria):
        raise ValueError('nonempty, unique comparison criteria required')
    weights = [number(c['weight'], 'weight') for c in criteria]
    if any(w < 0 for w in weights) or not math.isclose(sum(weights), 1, abs_tol=1e-9):
        raise ValueError('comparison weights must sum to one')
    for c in criteria:
        if c.get('scale') != 'value_interval_assumed':
            raise ValueError('raw ordinal codes cannot be added without explicit value mapping')
        if not c.get('anchor_version') or not c.get('weight_basis'):
            raise ValueError('fixed anchor version and weight rationale required')


def evaluate_route(route: dict, criteria: list[dict], *, current_context_version: int) -> dict:
    """One shared comparison frame; no route-specific renormalization of missing items."""
    validate_criteria(criteria)
    version_number(current_context_version, 'current_context_version')
    version_number(route['version'], 'route version')
    if 'checked_context_version' in route:
        version_number(route['checked_context_version'], 'checked_context_version')
    allowed = {'satisfied', 'violated', 'unknown', 'establishable'}
    constraints = route.get('constraints', [])
    if any(c['status'] not in allowed for c in constraints):
        raise ValueError('invalid constraint status')
    reasons = []
    if route.get('constraints_reviewed') is not True or 'constraints' not in route:
        reasons.append('constraints_not_reviewed')
    if route.get('checked_context_version') != current_context_version:
        reasons.append('stale_context')
    if any(c['status'] == 'violated' for c in constraints):
        reasons.append('hard_constraint_conflict')
    if any(c['status'] == 'unknown' for c in constraints):
        reasons.append('constraint_unresolved')
    if any(c['status'] == 'establishable' for c in constraints):
        reasons.append('prerequisite_not_yet_established')
    values = route.get('values', {})
    known, missing_mass = Fraction(0), Fraction(0)
    total_weight = sum(Fraction(str(c['weight'])) for c in criteria)
    positive_unknown = False
    contributions = []
    for c in criteria:
        value = values.get(c['id'])
        weight = Fraction(str(c['weight'])) / total_weight
        if value is None:
            missing_mass += weight
            positive_unknown |= weight > 0
            contribution = None
        else:
            contribution = weight * Fraction(str(score100(value)))
            known += contribution
        contributions.append({'criterion_id': c['id'], 'weight': c['weight'], 'value': value,
                              'contribution_points': None if contribution is None else float(contribution)})
    return {'route_id': route['id'], 'route_version': route['version'],
            'context_version': current_context_version, 'executable_now': not reasons,
            'blocking_reasons': reasons, 'known_contribution': round(float(known), 8),
            'lower_bound': round(float(known), 8), 'upper_bound': round(float(known + 100 * missing_mass), 8),
            'positive_unknown_present': positive_unknown,
            'coverage_weight': round(float(1 - missing_mass), 8),
            'point_value': round(float(known), 8) if not positive_unknown else None,
            'bound_interpretation': 'missing-value design bounds, NOT confidence interval or probability',
            'contributions': contributions,
            'score_interpretation': 'conditional preference index under explicit policy assumptions'}


def adopt_route(selection: dict, routes: list[dict], criteria: list[dict], *,
                current_context_version: int) -> dict:
    version_number(selection['route_version'], 'selected route version')
    candidates = [r for r in routes if r['id'] == selection['route_id']]
    if len(candidates) != 1:
        raise ValueError('selected route missing or ambiguous')
    route = candidates[0]
    if selection['route_version'] != route['version']:
        raise ValueError('selected route version changed')
    report = evaluate_route(route, criteria, current_context_version=current_context_version)
    if not report['executable_now']:
        raise ValueError('route cannot be adopted as current executable plan')
    return report


def compare_bounds(a: dict, b: dict) -> str:
    if not a['executable_now'] or not b['executable_now']:
        return 'not_comparable_as_current_executable_routes'
    if a['lower_bound'] > b['upper_bound']:
        return 'A_above_B_under_all_missing_value_completions'
    if b['lower_bound'] > a['upper_bound']:
        return 'B_above_A_under_all_missing_value_completions'
    return 'overlap_or_tie_no_forced_ranking'


def audit_resources(actions: list[dict], *, total_minutes: float,
                    category_caps: dict[str, float]) -> dict:
    """One action may serve multiple goals. Deduplicate by stable action ID."""
    if number(total_minutes, 'total cap') < 0:
        raise ValueError('negative total cap')
    if any(number(v, 'category cap') < 0 for v in category_caps.values()):
        raise ValueError('negative category cap')
    unique: dict[str, dict] = {}
    for action in actions:
        if action['status'] in {'cancelled', 'paused', 'completed'}:
            continue
        key = action['id']
        if key in unique and (unique[key].get('minutes'), unique[key].get('category')) != (
                action.get('minutes'), action.get('category')):
            raise ValueError('shared action has conflicting estimates or category')
        unique[key] = action
    unknown = [a['id'] for a in unique.values() if a.get('minutes') is None]
    category_use: dict[str, float] = {}
    total = 0.0
    for a in unique.values():
        if a.get('minutes') is None:
            continue
        minutes = number(a['minutes'], 'minutes')
        if minutes < 0:
            raise ValueError('negative effort')
        total += minutes
        category_use[a['category']] = category_use.get(a['category'], 0) + minutes
    violations = []
    if total > total_minutes:
        violations.append('total_time_exceeded')
    violations += [f'category_cap_exceeded:{k}' for k, cap in category_caps.items()
                   if category_use.get(k, 0) > cap]
    return {'feasible_on_declared_time_model': not violations and not unknown,
            'known_minutes': total, 'unknown_action_ids': unknown,
            'category_minutes': category_use, 'violations': violations,
            'scope': 'one declared time window; no automatic inference of other constraints'}


def compare_observations(before: dict, after: dict) -> dict:
    """Do not infer interval differences from ordinal codes or incompatible frames."""
    frame = ('person_id', 'dimension_id', 'metric_version', 'goal_version',
             'unit', 'window_length', 'task_condition', 'assistance')
    missing = [k for k in frame if before.get(k) is None or after.get(k) is None
               or before.get(k) == '' or after.get(k) == '']
    if missing:
        return {'comparable': False, 'reason': 'incomplete_comparison_frame', 'fields': missing, 'delta': None}
    if before.get('status') != 'observed' or after.get('status') != 'observed':
        return {'comparable': False, 'reason': 'not_observed', 'delta': None}
    allowed_scales = {'ordinal', 'policy_interval_assumed'}
    if before.get('scale') not in allowed_scales or after.get('scale') not in allowed_scales:
        return {'comparable': False, 'reason': 'unsupported_or_missing_scale', 'delta': None}
    mismatches = [k for k in frame if before.get(k) != after.get(k)]
    if mismatches:
        return {'comparable': False, 'reason': 'frame_mismatch', 'fields': mismatches, 'delta': None}
    if before.get('score') is None or after.get('score') is None:
        return {'comparable': False, 'reason': 'missing_observation', 'delta': None}
    old, new = score100(before['score']), score100(after['score'])
    if before.get('scale') != after.get('scale'):
        return {'comparable': False, 'reason': 'scale_mismatch', 'delta': None}
    if before.get('scale') == 'ordinal':
        return {'comparable': True, 'direction': 'higher' if new > old else 'lower' if new < old else 'same',
                'delta': None, 'reason': 'ordinal_change_no_interval_subtraction'}
    return {'comparable': True, 'delta': new - old,
            'interpretation': 'same declared policy scale; not established meaningful change or causal effect'}


def audit_as_of(records: list[dict], cutoff: str) -> dict:
    """Recursive provenance check; unknown chronology is not silently assumed available."""
    boundary = date.fromisoformat(cutoff)
    late, unknown = [], []
    def walk(value: Any, path: str) -> None:
        if isinstance(value, dict):
            if 'known_at' in value:
                t = value['known_at']
                if t is None:
                    unknown.append(path)
                elif date.fromisoformat(t) > boundary:
                    late.append(path)
            for k, v in value.items():
                walk(v, f'{path}.{k}')
        elif isinstance(value, list):
            for i, v in enumerate(value):
                walk(v, f'{path}[{i}]')
    walk(records, 'records')
    return {'late_information_paths': late, 'unknown_chronology_paths': unknown,
            'safe_for_as_of_projection': not late and not unknown,
            'scope': 'only records that explicitly supply known_at; semantic omissions require separate review'}


def sensitivity(routes: list[dict], criteria: list[dict], weight_scenarios: list[dict], *,
                current_context_version: int) -> list[dict]:
    """Enumerate declared preference scenarios, NOT Monte Carlo success probabilities."""
    out = []
    ids = {c['id'] for c in criteria}
    for scenario in weight_scenarios:
        if set(scenario['weights']) != ids:
            raise ValueError('scenario criteria differ')
        changed = [dict(c, weight=scenario['weights'][c['id']]) for c in criteria]
        reports = [evaluate_route(r, changed, current_context_version=current_context_version) for r in routes]
        eligible = [r for r in reports if r['executable_now']]
        winners = []
        if eligible and all(r['point_value'] is not None for r in eligible):
            maximum = max(r['point_value'] for r in eligible)
            winners = [r['route_id'] for r in eligible
                       if math.isclose(r['point_value'], maximum, abs_tol=1e-8)]
        out.append({'scenario': scenario['name'], 'evaluations': reports,
                    'point_winner': winners[0] if len(winners) == 1 else None,
                    'tied_point_winners': winners if len(winners) > 1 else [],
                    'interpretation': 'preference sensitivity only, not likelihood of success'})
    return out


def encode_registry_observation(dimension: dict, raw: Any, *, evidence_ids: list[str],
                                observation_status: str = 'observed', purpose: str = 'metadata_only') -> dict:
    """Adapter for the delivered candidate registry. It does not validate source entailment.

    Ordinal input is a selected evidenced anchor level 0..4. Coverage input is a
    frozen checklist list with unique IDs and satisfied/failed/unknown statuses.
    Candidate anchors are provisional: numeric execution is available only for
    explicitly declared synthetic research, never authorized user scoring.
    """
    if purpose not in {'metadata_only', 'synthetic_research'}:
        raise ValueError('candidate registry does not authorize user scoring')
    if raw is not None and observation_status == 'observed' and purpose != 'synthetic_research':
        raise ValueError('provisional candidate anchors require explicit synthetic research scope')
    kind = dimension['score_kind']
    if kind == 'ordinal_policy':
        spec = {'kind': kind, 'anchors': [dimension['anchors'][str(x)] for x in (0,25,50,75,100)]}
        out = score_observation(raw, spec, evidence_ids=evidence_ids, observation_status=observation_status)
    elif kind == 'linear_target' and dimension['scoring_spec']['function'] == 'verified_applicable_fraction':
        if observation_status != 'observed' or raw is None:
            out = score_observation(None, {'kind': 'linear_target'}, evidence_ids=evidence_ids,
                                    observation_status=observation_status)
        else:
            if not isinstance(raw, list):
                raise ValueError('registry fraction requires explicit frozen checklist')
            if not raw:
                out = {'score': None, 'status': 'not_applicable', 'raw': raw, 'scale': 'policy_interval_assumed'}
            else:
                if not evidence_ids:
                    raise ValueError('checklist observations need evidence')
                if len({x['id'] for x in raw}) != len(raw):
                    raise ValueError('duplicate checklist items')
                statuses = [x['status'] for x in raw]
                if any(x not in {'satisfied','failed','unknown'} for x in statuses):
                    raise ValueError('invalid checklist status')
                lower = 100 * statuses.count('satisfied') / len(raw)
                upper = lower + 100 * statuses.count('unknown') / len(raw)
                out = {'raw': raw, 'score': lower if 'unknown' not in statuses else None,
                       'lower_bound': lower, 'upper_bound': upper,
                       'status': 'observed' if 'unknown' not in statuses else 'partially_observed',
                       'scale': 'policy_interval_assumed', 'evidence_ids': evidence_ids,
                       'bound_interpretation': 'checklist completion bounds, not confidence interval',
                       'validation': 'not_empirically_validated'}
    else:
        raise ValueError('registry scoring function not implemented')
    out.update(dimension_id=dimension['id'], metric_version=dimension['version'],
               measurement_status=dimension['measurement_status'], use_scope=purpose,
               anchor_status=dimension['anchor_status'], user_scoring_authorized=False)
    return out
