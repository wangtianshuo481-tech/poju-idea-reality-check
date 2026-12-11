import copy
import unittest
from choose_intervention import choose


def base():
    return {'now': '2026-11-28T12:00:00+09:00',
            'event': {'id': 'case-event', 'kind': 'scheduled_check'},
            'state': {'lifecycle': 'active', 'goal_version': 2, 'context_current': True,
                      'capacity_minutes': 30, 'task_minutes': 20, 'unanswered_checkins': 0},
            'preferences': {'outreach_enabled': True, 'timezone': 'Asia/Tokyo',
                            'quiet_hours': {'start': '22:00', 'end': '08:00'},
                            'min_gap_minutes': 720, 'max_unanswered_checkins': 2},
            'signals': {'due': True}}


class PolicyTests(unittest.TestCase):
    def test_night_direct_request_is_answered(self):
        r = base(); r['now'] = '2026-11-28T23:00:00+09:00'
        r['event'].update(kind='user_message', intent='deliver')
        self.assertEqual(choose(r)['decision'], 'deliver_artifact')

    def test_schedule_at_night_is_quiet(self):
        r = base(); r['now'] = '2026-11-28T23:00:00+09:00'
        self.assertEqual(choose(r)['decision'], 'quiet')

    def test_utc_and_tokyo_same_instant_same_decision(self):
        r = base(); r['now'] = '2026-11-28T23:00:00+09:00'; other = copy.deepcopy(r)
        other['now'] = '2026-11-28T14:00:00Z'
        self.assertEqual(choose(r), choose(other))

    def test_dst_zone_uses_wall_clock(self):
        r=base();r['preferences']['timezone']='America/New_York'
        for value in ['2026-11-01T01:30:00-04:00', '2026-11-01T01:30:00-05:00']:
            r['now']=value;self.assertEqual(choose(r)['reason'],'configured_quiet_hours')

    def test_pause_does_not_restart_from_schedule(self):
        r=base();r['state']['lifecycle']='paused'
        self.assertEqual(choose(r)['decision'],'quiet')

    def test_pause_does_not_block_new_message(self):
        r=base();r['state']['lifecycle']='paused';r['event'].update(kind='user_message',intent='deliver')
        self.assertEqual(choose(r)['decision'],'deliver_artifact')
        self.assertFalse(choose(r)['state_changed'])

    def test_resume_requires_reconnection_not_backlog(self):
        r=base();r['state']['lifecycle']='paused';r['event'].update(kind='user_message',intent='resume')
        self.assertEqual(choose(r)['primary_skill'],'poju-reconnect-after-interruption')

    def test_no_reply_never_becomes_failed(self):
        r=base();r['event']['kind']='no_reply'
        self.assertEqual(choose(r)['decision'],'wait')
        self.assertNotIn('failed',str(choose(r)))

    def test_unanswered_limit_stops_outreach(self):
        r=base();r['state']['unanswered_checkins']=2
        self.assertEqual(choose(r)['decision'],'wait')

    def test_interval_is_respected_across_midnight(self):
        r=base();r['now']='2026-11-29T08:00:00+09:00';r['preferences']['last_outreach_at']='2026-11-28T21:30:00+09:00'
        r['preferences']['min_gap_minutes']=720
        self.assertEqual(choose(r)['reason'],'configured_contact_interval')

    def test_new_receipt_does_not_override_quiet(self):
        r=base();r['now']='2026-11-28T23:00:00+09:00';r['event']['kind']='external_receipt'
        self.assertEqual(choose(r)['decision'],'quiet')

    def test_capacity_shortage_changes_help(self):
        r=base();r['state']['capacity_minutes']=5
        self.assertEqual(choose(r)['decision'],'reduce_load')

    def test_unknown_capacity_does_not_mean_zero(self):
        r=base();r['state']['capacity_minutes']=None
        self.assertEqual(choose(r)['decision'],'brief_check')

    def test_no_outreach_config_prepares_without_sending(self):
        r=base();r['preferences']={}
        self.assertEqual(choose(r)['decision'],'prepare_only')
        self.assertFalse(choose(r)['outreach_performed'])

    def test_no_change_no_automatic_new_task(self):
        r=base();r['signals']={}
        self.assertEqual(choose(r)['decision'],'quiet')

    def test_bad_boolean_and_naive_timestamp_rejected(self):
        for key in ['context_current','goal_version']:
            r=base();r['state'][key]='true'
            with self.assertRaises(ValueError):choose(r)
        r=base();r['now']='2026-11-28T12:00:00'
        with self.assertRaises(ValueError):choose(r)

    def test_future_contact_time_does_not_force_new_send(self):
        r=base();r['preferences']['last_outreach_at']='2026-12-01T12:00:00+09:00'
        self.assertEqual(choose(r)['decision'],'refresh_context')

    def test_request_is_not_mutated(self):
        r=base();old=copy.deepcopy(r);choose(r);self.assertEqual(old,r)


if __name__ == '__main__': unittest.main()
