from copy import deepcopy
import json
from pathlib import Path
import unittest
from check_habit_record import check,summarize

BASE=json.loads((Path(__file__).resolve().parents[1]/'assets/habit-record.json').read_text())
class Habits(unittest.TestCase):
    def test_goal_linked_trial(self):self.assertEqual(check(BASE)['status'],'ready_for_host_review')
    def test_one_off_stays_one_off(self):
        x=deepcopy(BASE);x['behavior_kind']='one_off_action'
        self.assertEqual(check(x)['conditional_next_method'],'poju-deliver-next-step')
    def test_practice_routes_learning(self):
        x=deepcopy(BASE);x['behavior_kind']='skill_practice'
        self.assertEqual(check(x)['conditional_next_method'],'poju-build-learning-loop')
    def test_external_condition_routes_paths(self):
        x=deepcopy(BASE);x['bottleneck']='external_condition'
        self.assertEqual(check(x)['conditional_next_method'],'poju-design-breakthrough-moves')
    def test_capacity_routes_support(self):
        x=deepcopy(BASE);x['bottleneck']='capacity'
        self.assertEqual(check(x)['conditional_next_method'],'poju-restore-action-capacity')
    def test_pause_does_not_resume(self):
        x=deepcopy(BASE);x['lifecycle']='paused'
        self.assertIsNone(check(x)['conditional_next_method'])
    def test_not_chosen_not_committed(self):
        x=deepcopy(BASE);x['user_chosen']=False
        self.assertEqual(check(x)['status'],'candidate_not_adopted')
        self.assertIsNone(check(x)['conditional_next_method'])
    def test_bool_version_rejected(self):
        x=deepcopy(BASE);x['goal_version']=True
        self.assertIn('positive_goal_version_required',check(x)['issues'])
    def test_missing_goal(self):
        x=deepcopy(BASE);x['goal_ref']=''
        self.assertIn('missing_goal_ref',check(x)['issues'])
    def test_no_universal_autoflag(self):
        self.assertEqual(check(BASE)['automaticity'],'not_inferred_from_counts')
        self.assertEqual(check(BASE)['goal_achieved'],'not_inferred_from_counts')
    def test_exact_duplicate_event_counted_once(self):
        x=deepcopy(BASE);x['events']*=2
        self.assertEqual(check(x)['opportunity_summary']['known_action_opportunities'],1)
    def test_same_event_conflict_rejected(self):
        x=deepcopy(BASE);a=deepcopy(x['events'][0]);a['status']='missed';x['events'].append(a)
        self.assertIn('duplicate_event_conflict',check(x)['issues'])
    def test_same_opportunity_different_roles_requires_reconciliation(self):
        x=deepcopy(BASE);a=deepcopy(x['events'][0]);a['event_id']='another-role';x['events'].append(a)
        self.assertIn('opportunity_conflict_requires_host_reconciliation',check(x)['issues'])
    def test_no_opportunity_and_unknown_not_failures(self):
        x=deepcopy(BASE);x['events']=[]
        for i,status in enumerate(['no_opportunity','unknown','paused']):
            x['events'].append({'event_id':str(i),'opportunity_id':str(i),'status':status,
                'opportunity_occurred':False if status=='no_opportunity' else None,
                'basis':'unknown' if status=='unknown' else 'user_report',
                'source_ref':'synthetic-u1','observed_at':'2026-11-28T14:00:00+09:00'})
        r=check(x);self.assertEqual(r['issues'],[])
        self.assertEqual(r['opportunity_summary']['known_action_opportunities'],0)
    def test_no_source_no_completed(self):
        x=deepcopy(BASE);x['events'][0]['basis']='unknown'
        self.assertIn('known_observation_source_required',check(x)['issues'])
    def test_boolean_string_not_opportunity(self):
        x=deepcopy(BASE);x['events'][0]['opportunity_occurred']='true'
        self.assertIn('opportunity_flag_must_be_boolean_or_null',check(x)['issues'])
    def test_time_requires_timezone(self):
        x=deepcopy(BASE);x['events'][0]['observed_at']='2026-11-28T14:00:00'
        self.assertIn('observation_time_with_timezone_required',check(x)['issues'])
    def test_invalid_event(self):self.assertIn('events_list_required',summarize('done')[1])

if __name__=='__main__':unittest.main()
