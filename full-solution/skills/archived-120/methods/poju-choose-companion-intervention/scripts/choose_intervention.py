"""Explicit-state companion policy. No scheduler, model, network or state mutation."""
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
import json
import sys


def integer(v, name, minimum=0):
    if type(v) is not int or v < minimum:
        raise ValueError(name + ' must be an integer >= ' + str(minimum))
    return v


def boolean(v, name):
    if type(v) is not bool:
        raise ValueError(name + ' must be boolean')
    return v


def stamp(v):
    if not isinstance(v, str):
        raise ValueError('offset-aware ISO timestamp required')
    d = datetime.fromisoformat(v.replace('Z', '+00:00'))
    if d.tzinfo is None or d.utcoffset() is None:
        raise ValueError('offset-aware ISO timestamp required')
    return d.astimezone(timezone.utc)


def clock(v):
    if not isinstance(v, str) or len(v) != 5 or v[2] != ':':
        raise ValueError('quiet hours require HH:MM')
    return time(int(v[:2]), int(v[3:]))


def choose(request):
    if not isinstance(request, dict):
        raise ValueError('object required')
    now = stamp(request['now'])
    event, state, prefs = request['event'], request['state'], request['preferences']
    signals = request.get('signals', {})
    if not all(isinstance(x, dict) for x in [event, state, prefs, signals]):
        raise ValueError('event/state/preferences/signals must be objects')
    if not isinstance(event.get('id'), str) or not event['id'].strip():
        raise ValueError('event identity required')
    kind = event.get('kind')
    if kind not in {'user_message', 'scheduled_check', 'external_receipt', 'context_changed', 'no_reply'}:
        raise ValueError('explicit event kind required')
    lifecycle = state.get('lifecycle')
    if lifecycle not in {'active', 'paused', 'closed'}:
        raise ValueError('explicit lifecycle required')
    goal_version = integer(state.get('goal_version'), 'goal_version', 1)
    current = boolean(state.get('context_current'), 'context_current')
    for key, value in signals.items():
        if key not in {'due', 'material_change', 'capacity_dropped', 'returning_after_break', 'receipt_pending'}:
            raise ValueError('unknown signal: ' + key)
        boolean(value, key)
    for key in ('capacity_minutes', 'task_minutes'):
        if state.get(key) is not None:
            integer(state[key], key)
    unanswered = integer(state.get('unanswered_checkins', 0), 'unanswered_checkins')

    def answer(decision, reason, primary=None, supports=None, next_check=None):
        return {'schema_version': 'poju.companion-policy.v1', 'decision': decision,
                'reason': reason, 'primary_skill': primary, 'support_skills': supports or [],
                'event_id': event['id'], 'goal_version': goal_version,
                'next_check': next_check, 'status': 'proposal',
                'outreach_performed': False, 'state_changed': False,
                'model_calls_performed': 0, 'real_user_outcome_certified': False}

    intent = event.get('intent')
    if kind == 'user_message':
        if intent == 'pause':
            return answer('pause_requested', 'honor_explicit_pause', 'poju-orchestrate-skill-system')
        if intent == 'listen':
            return answer('listen', 'respond_to_present_need', 'poju-motivation-dialogue')
        if intent == 'deliver':
            return answer('deliver_artifact', 'direct_request_is_not_a_checkin', 'poju-deliver-next-step',
                          ['poju-revalidate-dependent-results'] if not current else [])
        if intent == 'resume' or signals.get('returning_after_break'):
            return answer('reconnect', 'resume_with_retained_work', 'poju-reconnect-after-interruption')
        if not current:
            return answer('refresh_context', 'do_not_use_outdated_assumptions', 'poju-revalidate-dependent-results')
        if signals.get('capacity_dropped'):
            return answer('reduce_load', 'capacity_changed', 'poju-restore-action-capacity', ['poju-coordinate-avatars'])
        return answer('respond', 'answer_current_message_without_reopening_old_work', 'poju-breakthrough-dialogue')

    if lifecycle != 'active':
        return answer('quiet', 'goal_is_' + lifecycle)
    if not current:
        return answer('refresh_context', 'background_context_outdated', 'poju-revalidate-dependent-results')
    if kind == 'no_reply':
        return answer('wait', 'no_reply_is_unknown_not_failure')
    enabled = boolean(prefs.get('outreach_enabled', False), 'outreach_enabled')
    if not enabled:
        return answer('prepare_only', 'no_active_outreach_configuration', 'poju-deliver-next-step')
    zone = ZoneInfo(prefs.get('timezone', 'UTC'))
    quiet = prefs.get('quiet_hours')
    if quiet is not None:
        if not isinstance(quiet, dict):
            raise ValueError('quiet_hours must be object or null')
        start, end = clock(quiet['start']), clock(quiet['end'])
        local = now.astimezone(zone).time().replace(tzinfo=None)
        inside = (start <= local < end) if start < end else (local >= start or local < end)
        if start == end:
            inside = True  # An explicitly configured equal range is all-day quiet.
        if inside:
            return answer('quiet', 'configured_quiet_hours')
    limit = integer(prefs.get('max_unanswered_checkins', 2), 'max_unanswered_checkins')
    gap = integer(prefs.get('min_gap_minutes', 720), 'min_gap_minutes')
    if unanswered >= limit:
        return answer('wait', 'configured_unanswered_limit')
    if prefs.get('last_outreach_at') is not None:
        last = stamp(prefs['last_outreach_at'])
        if last > now:
            return answer('refresh_context', 'outreach_time_is_in_the_future', 'poju-revalidate-dependent-results')
        if now - last < timedelta(minutes=gap):
            return answer('quiet', 'configured_contact_interval', next_check=(last + timedelta(minutes=gap)).isoformat())
    if signals.get('capacity_dropped') or (
        state.get('capacity_minutes') is not None and state.get('task_minutes') is not None
        and state['capacity_minutes'] < state['task_minutes']
    ):
        return answer('reduce_load', 'total_capacity_insufficient', 'poju-restore-action-capacity', ['poju-coordinate-avatars'])
    if kind == 'external_receipt' or signals.get('material_change'):
        return answer('review_change', 'new_relevant_observation', 'poju-review-outcomes', ['poju-revalidate-dependent-results'])
    if signals.get('receipt_pending'):
        return answer('wait', 'waiting_for_real_receipt', 'poju-recover-skill-runs')
    if signals.get('due'):
        return answer('brief_check', 'agreed_review_point', 'poju-review-outcomes')
    return answer('quiet', 'no_material_change_or_agreed_review')


if __name__ == '__main__':
    try:
        print(json.dumps(choose(json.load(sys.stdin)), ensure_ascii=False, indent=2))
    except (KeyError, ValueError, TypeError, ZoneInfoNotFoundError) as exc:
        print(json.dumps({'status': 'invalid_request', 'error': str(exc), 'outreach_performed': False}, ensure_ascii=False))
        raise SystemExit(2)
