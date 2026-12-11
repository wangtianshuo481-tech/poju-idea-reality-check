import unittest
from validate_gap_record import check
class RecordConsistency(unittest.TestCase):
    def c(self,g,**record):return check({'gap_id':g,'record':record})
    def test_closed_no_capacity_is_not_help(self):
        self.assertTrue(self.c('B02',closed_loop=True,resolution='no_capacity',got_help=False)['valid'])
        self.assertFalse(self.c('B02',closed_loop=True,resolution='no_capacity',got_help=True)['valid'])
    def test_closed_unknown_is_not_imputed(self):
        self.assertTrue(self.c('B02',closed_loop=True,resolution='unknown',got_help=None)['valid'])
    def test_help_received_and_need_met_are_separate(self):
        self.assertTrue(self.c('B02',resolution='got_help',got_help=True,need_met=False)['valid'])
        self.assertFalse(self.c('B02',need_met=True,outcome_evidence=[])['valid'])
    def test_submission_is_not_draft(self):
        self.assertTrue(self.c('B02',submission_state='draft',receipt_ref=None)['valid'])
        self.assertFalse(self.c('B02',submission_state='confirmed_success',receipt_ref=None)['valid'])
    def test_virtual_is_not_real(self):
        self.assertTrue(self.c('C02',trial={'kind':'simulation'},real_experience_claim=False)['valid'])
        self.assertFalse(self.c('C02',trial={'kind':'simulation'},real_experience_claim=True)['valid'])
    def test_human_output_need_not_be_teaching(self):
        self.assertTrue(self.c('B08',assisted_output='draft',independent_improvement=None)['valid'])
        self.assertFalse(self.c('B08',assisted_output='draft',independent_improvement=True)['valid'])
        self.assertTrue(self.c('B08',independent_improvement=True,independent_observations=['observation-1'])['valid'])
    def test_unknown_effect_cannot_repeat(self):
        self.assertFalse(self.c('D02',execution_state='unknown_external_result',next_action='resubmit')['valid'])
        self.assertTrue(self.c('D02',execution_state='unknown_external_result',next_action='lookup_original')['valid'])
    def test_confirmed_execution_needs_receipt(self):
        self.assertFalse(self.c('D02',execution_state='confirmed_success')['valid'])
        self.assertTrue(self.c('D02',execution_state='confirmed_success',receipt_ref='host-receipt')['valid'])
    def test_reservation_needs_host_evidence(self):
        self.assertFalse(self.c('D02',reservation_state='confirmed')['valid'])
        self.assertTrue(self.c('D02',reservation_state='confirmed',reservation_ref='reservation-1')['valid'])
    def test_replay_is_not_causal_life_gain(self):
        self.assertFalse(self.c('D03',evidence_layer='historical_replay',claims_causal_life_gain=True)['valid'])
        self.assertTrue(self.c('D03',evidence_layer='historical_replay',claims_causal_life_gain=False)['valid'])
    def test_protocol_may_contain_unknowns(self):
        self.assertTrue(self.c('D03',evidence_layer='proposal',arms={'gpt_support':None})['valid'])
    def test_bool_not_assignment_probability(self):
        for p in [True,-.1,1.1,'0.5']:
            self.assertFalse(self.c('D04',probability=p)['valid'])
        for p in [0,.5,1,None]:self.assertTrue(self.c('D04',probability=p)['valid'])
    def test_repeated_points_are_not_people(self):
        self.assertFalse(self.c('D04',n_independent=5000,unique_participants=100)['valid'])
        self.assertTrue(self.c('D04',n_independent=100,unique_participants=100)['valid'])
    def test_running_and_proposed_mrt_differ(self):
        self.assertTrue(self.c('D04',design='MRT',study_state='proposal')['valid'])
        self.assertFalse(self.c('D04',design='MRT',study_state='running')['valid'])
        self.assertTrue(self.c('D04',design='MRT',study_state='running',probability=.5,availability=True)['valid'])
    def test_check_is_not_authentication(self):
        out=self.c('D02',execution_state='confirmed_success',receipt_ref='unverified-string')
        self.assertTrue(out['valid']);self.assertIn('Does not authenticate',out['limits'])
    def test_invalid_shapes(self):
        self.assertFalse(check([])['valid']);self.assertFalse(check({'gap_id':'X','record':{}})['valid'])
        self.assertFalse(check({'gap_id':'C02','record':None})['valid'])
    def test_malformed_gap_identifier_is_rejected(self):
        for gap in [[],{},12,None,True]:
            with self.subTest(gap=gap):
                self.assertFalse(check({'gap_id':gap,'record':{}})['valid'])
    def test_nested_malformed_states_do_not_crash(self):
        for g,r in [('C02',{'trial':{'kind':[]},'real_experience_claim':True}),('B02',{'resolution':[],'got_help':True}),('D02',{'execution_state':'unknown_external_result','next_action':{}}),('D03',{'evidence_layer':{},'claims_causal_life_gain':True})]:
            self.assertFalse(check({'gap_id':g,'record':r})['valid'])
    def test_string_claim_is_not_boolean_fact(self):
        self.assertFalse(self.c('B02',got_help='true')['valid'])
    def test_real_trial_needs_observation(self):
        self.assertFalse(self.c('C02',trial={'kind':'real_work'},real_experience_claim=True)['valid'])
        self.assertTrue(self.c('C02',trial={'kind':'real_work'},real_experience_claim=True,actual_observations=['work-observation'])['valid'])
    def test_unstarted_trial_cannot_supply_experience(self):
        for status in ['not_started','未开始']:
            self.assertFalse(self.c('C02',trial={'kind':'real_work','status':status},real_experience_claim=True,actual_observations=['planned-observation'])['valid'])
        self.assertTrue(self.c('C02',trial={'kind':'real_work','status':'in_progress'},real_experience_claim=True,actual_observations=['actual-work-observation'])['valid'])
    def test_video_is_not_real_job_experience_even_with_notes(self):
        self.assertFalse(self.c('C02',trial={'kind':'video'},real_experience_claim=True,actual_observations=['video-notes'])['valid'])
    def test_known_translated_statuses_preserve_boundaries(self):
        self.assertFalse(self.c('B02',resolution='没有名额',got_help=True)['valid'])
        self.assertFalse(self.c('D02',execution_state='已成功')['valid'])
        self.assertFalse(self.c('D03',evidence_layer='历史回放',claims_causal_life_gain=True,observed_data_refs=['history'],arms={'usual_support':'a','gpt_support':'b','full_system':'c'})['valid'])
    def test_unknown_status_is_not_guessed(self):
        self.assertFalse(self.c('B02',resolution='closed_and_awesome',got_help=True)['valid'])
if __name__=='__main__':unittest.main()
