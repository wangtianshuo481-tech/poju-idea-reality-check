from copy import deepcopy
import json
from pathlib import Path
import unittest
from check_support_record import check

BASE=json.loads((Path(__file__).resolve().parents[1]/'assets/support-record.json').read_text())
class Support(unittest.TestCase):
    def test_listen_without_assignment(self):self.assertEqual(check(BASE)['status'],'ready_for_host_review')
    def test_no_self_certified_effect(self):self.assertFalse(check(BASE)['user_effect_verified'])
    def test_direct_draft(self):
        x=deepcopy(BASE);x.update(request_kind='direct_deliver',support_mode='deliver',action_proposal={'draft':'可编辑话术'})
        self.assertEqual(check(x)['issues'],[])
    def test_forced_action_rejected(self):
        x=deepcopy(BASE);x['action_proposal']={'task':'每天打卡'}
        self.assertIn('listen_only_must_not_create_action',check(x)['issues'])
    def test_forced_exercise_rejected(self):
        x=deepcopy(BASE);x['requires_exercise_for_help']=True
        self.assertIn('help_cannot_require_exercise',check(x)['issues'])
    def test_boolean_strings_rejected(self):
        x=deepcopy(BASE);x['requires_exercise_for_help']='false'
        self.assertIn('exercise_flag_must_be_boolean',check(x)['issues'])
    def test_pause(self):
        x=deepcopy(BASE);x.update(request_kind='pause',support_mode='pause')
        self.assertEqual(check(x)['issues'],[])
        x['action_proposal']={'task':'继续原工作'}
        self.assertIn('pause_must_not_advance_old_work',check(x)['issues'])
    def test_guarantee_and_exclusive_claim(self):
        for flag in ['human_experience','guaranteed_success','diagnosis','exclusive_relationship']:
            x=deepcopy(BASE);x['claims'][flag]=True
            self.assertIn('unsupported_claim:'+flag,check(x)['issues'])
    def test_deliver_request_not_replaced_by_listening(self):
        x=deepcopy(BASE);x['request_kind']='direct_deliver'
        self.assertIn('requested_deliverable_not_represented',check(x)['issues'])
    def test_inference_not_saved_as_fact(self):
        x=deepcopy(BASE);x['memory_proposals']=[{'kind':'temporary_state','basis':'tentative_inference',
            'retention':'private_candidate','user_authorized':True,'source_ref':'synthetic-u1'}]
        self.assertIn('inference_not_persistent_fact',check(x)['issues'])
    def test_confirmed_preference_candidate(self):
        x=deepcopy(BASE);x['memory_proposals']=[{'kind':'support_preference','basis':'user_confirmed',
            'retention':'private_candidate','user_authorized':True,'source_ref':'synthetic-u1'}]
        self.assertEqual(check(x)['issues'],[])
    def test_reported_feeling_needs_source(self):
        x=deepcopy(BASE);x['reported_effect']={'basis':'user_report'}
        self.assertIn('subjective_effect_source_required',check(x)['issues'])
    def test_model_effect_not_accepted(self):
        x=deepcopy(BASE);x['reported_effect']={'basis':'model_inference','quote_or_ref':'model'}
        self.assertTrue(check(x)['issues'])
    def test_invalid_input(self):self.assertEqual(check([])['status'],'needs_revision')

if __name__=='__main__':unittest.main()
