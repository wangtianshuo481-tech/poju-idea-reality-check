import datetime as dt
import hashlib
import unittest
from action_precision import *

class ActionPrecisionTests(unittest.TestCase):
    def load(self,**kw):
        data={'window':'this_week','available_minutes':20,'administration_minutes':2,'actions':[{'id':'a','window':'this_week','minutes_min':10,'minutes_max':10,'occurrences':1}]};data.update(kw);return audit_load(data)
    def follow(self,**kw):
        data={'now':'2026-11-29T12:00:00+09:00','review_at':'2026-11-30T12:00:00+09:00','hard_due_at':None,'observation':'no_response','contact_attempts':1,'max_contact_attempts':2};data.update(kw);return audit_followup(data)
    def test_time_includes_admin(self):self.assertEqual(self.load()['maximum_minutes'],12)
    def test_overload(self):self.assertEqual(self.load(available_minutes=5)['capacity_state'],'exceeds_known_capacity')
    def test_unknown_not_zero(self):self.assertEqual(self.load(available_minutes=None)['capacity_state'],'unknown_capacity')
    def test_unknown_admin(self):self.assertIsNone(self.load(administration_minutes=None)['maximum_minutes'])
    def test_alternatives_not_parallel(self):
        self.assertEqual(self.load(actions=[{'id':'a','kind':'alternative','minutes_min':100,'minutes_max':100}])['maximum_minutes'],2)
    def test_shared_action_not_double_counted(self):
        a={'id':'same','window':'this_week','minutes_min':10,'minutes_max':10}
        x=self.load(actions=[a,a]);self.assertEqual(x['minimum_minutes'],12);self.assertEqual(x['issues'][0]['type'],'duplicate_action')
    def test_different_window_rejected(self):
        with self.assertRaises(ValueError):self.load(actions=[{'id':'a','window':'daily','minutes_min':2,'minutes_max':2}])
    def test_occurrences_charge_total(self):
        self.assertEqual(self.load(actions=[{'id':'a','window':'this_week','minutes_min':4,'minutes_max':4,'occurrences':7}])['minimum_minutes'],30)
    def test_max_unknown(self):
        self.assertEqual(self.load(actions=[{'id':'a','window':'this_week','minutes_min':2,'minutes_max':None}])['capacity_state'],'uncertain_effort')
    def test_bool_not_minutes(self):
        with self.assertRaises(ValueError):self.load(available_minutes=True)
    def test_nan_rejected(self):
        with self.assertRaises(ValueError):self.load(available_minutes=float('nan'))
    def test_negative_rejected(self):
        with self.assertRaises(ValueError):self.load(administration_minutes=-1)
    def test_pause_overrides_contact(self):self.assertEqual(self.follow(paused=True)['decision'],'stay_paused')
    def test_unknown_effect_no_retry(self):self.assertEqual(self.follow(observation='execution_unknown')['decision'],'reconcile_existing_effect_only')
    def test_budget_exhaustion(self):self.assertIn('exhausted',self.follow(contact_attempts=2)['decision'])
    def test_no_default_silence_rejection(self):self.assertEqual(self.follow()['observation'],'no_response')
    def test_missing_boundary_not_schedule(self):self.assertEqual(self.follow(review_at=None)['decision'],'propose_explicit_review_boundary')
    def test_wait_until_real_review(self):self.assertEqual(self.follow()['decision'],'wait_until_review_or_new_evidence')
    def test_overdue_requires_newdecision(self):self.assertIn('deadline_reached',self.follow(hard_due_at='2026-11-28T10:00:00Z')['decision'])
    def test_naive_time_rejected(self):
        with self.assertRaises(ValueError):self.follow(now='2026-11-29T12:00:00')
    def test_unbounded_followup_flagged(self):self.assertEqual(self.follow(max_contact_attempts=None)['issues'][0]['type'],'unbounded_followup_budget')
    def test_review_after_hard_due(self):self.assertEqual(self.follow(hard_due_at='2026-11-30T01:00:00+09:00')['issues'][0]['type'],'review_after_hard_deadline')
    def test_rejection_is_known_result(self):self.assertEqual(self.follow(observation='rejected')['decision'],'review_known_result')
    def test_revision_exact_reference(self):
        old='优先受薪；有预付款时可做小项目。';h=hashlib.sha256(old.encode()).hexdigest()
        x=audit_revision({'prior':[{'id':'p','text':old}],'changes':[{'prior_id':'p','prior_sha256':h,'kind':'revise','quote':'有预付款时可做小项目','reason':'已收到预付款'}]});self.assertEqual(x['issues'],[]);self.assertFalse(x['history_mutated'])
    def test_fake_prior_quote_flagged(self):
        x=audit_revision({'prior':[{'id':'p','text':'有条件可试'}],'changes':[{'prior_id':'p','prior_sha256':'x','kind':'withdraw','quote':'只能受薪','reason':'变化'}]});self.assertEqual(len(x['issues']),2)
    def test_missing_previous_reference(self):self.assertEqual(audit_revision({'prior':[],'changes':[{'prior_id':'x','kind':'withdraw'}]})['issues'][0]['type'],'unknown_prior_reference')
    def test_sensitive_optional_omitted(self):
        x=audit_disclosure({'fields':[{'name':'religion','sensitive':True,'necessity':'optional'}]});self.assertEqual(x['omit_from_initial_draft'],['religion'])
    def test_explicit_choice_candidate_not_permission(self):
        x=audit_disclosure({'fields':[{'name':'health','sensitive':True,'necessity':'explicit_user_choice'}]});self.assertEqual(x['candidate_fields'],['health']);self.assertFalse(x['privacy_authorization_certified'])
    def test_disclosure_bool_validation(self):
        with self.assertRaises(ValueError):audit_disclosure({'fields':[{'name':'x','sensitive':'false','necessity':'optional'}]})
    def test_creation_is_not_reception(self):self.assertEqual(audit_timeline({'events':[{'id':'x','expected_date_kind':'reception','provided_date_kind':'creation'}]})['issues'][0]['type'],'event_date_semantics_mismatch')
    def test_future_flagged(self):self.assertEqual(audit_timeline({'events':[{'id':'x','year':1865,'cutoff_year':1863,'expected_date_kind':'event','provided_date_kind':'event'}]})['issues'][0]['type'],'after_cutoff')
    def test_retracted_not_positive_support(self):self.assertEqual(audit_timeline({'events':[{'id':'p','source_status':'retracted'}]})['issues'][0]['type'],'source_not_eligible_as_unqualified_support')
    def test_ceiling_warning(self):self.assertTrue(audit_evaluation({'scores':[4,4,4,4,3],'maximum':4})['issues'])
    def test_no_advantage_certified(self):self.assertFalse(audit_evaluation({'scores':[0,1,2],'maximum':4})['performance_advantage_certified'])
    def cash(self,**kw):
        d={'currency':'JPY','window':'this_week','available_cash':10,'expenses':[{'id':'rent','currency':'JPY','window':'this_week','essential':True,'amount':15}]};d.update(kw);return audit_cash(d)
    def test_expected_pay_not_current_money(self):self.assertEqual(self.cash(expected_inflow=100)['minimum_known_essential_gap'],5)
    def test_unknown_cash_not_zero(self):self.assertIsNone(self.cash(available_cash=None)['minimum_known_essential_gap'])
    def test_currency_mismatch(self):
        with self.assertRaises(ValueError):self.cash(currency='USD')
    def test_cash_no_authorization(self):self.assertFalse(self.cash(available_cash=100)['commitment_affordability_certified'])
    def test_missing_contact_attempts_not_zero(self):
        data={'now':'2026-11-29T12:00:00+09:00','review_at':'2026-11-30T12:00:00+09:00','observation':'no_response','max_contact_attempts':2}
        x=audit_followup(data);self.assertIsNone(x['contact_attempts']);self.assertEqual(x['decision'],'reconcile_contact_history_before_further_contact');self.assertIn('contact_attempts_unknown',[i['type'] for i in x['issues']])
    def test_null_contact_attempts_not_zero(self):self.assertIsNone(self.follow(contact_attempts=None)['contact_attempts'])
    def test_unknown_attempts_do_not_unpause(self):self.assertEqual(self.follow(contact_attempts=None,paused=True)['decision'],'stay_paused')
    def test_missing_event_fields_not_consistent(self):
        x=audit_timeline({'events':[{'id':'x'}]});self.assertEqual(x['status'],'needs_revision');self.assertEqual({i['type'] for i in x['issues']},{'event_date_semantics_unknown','event_year_unknown','cutoff_unknown'})
    def test_missing_cutoff_flagged(self):
        x=audit_timeline({'events':[{'id':'x','expected_date_kind':'event','provided_date_kind':'event','year':1865}]});self.assertIn('cutoff_unknown',[i['type'] for i in x['issues']])
    def test_invalid_year_rejected_even_without_cutoff(self):
        with self.assertRaises(ValueError):audit_timeline({'events':[{'id':'x','year':True}]})
    def test_complete_declared_event_consistent(self):
        self.assertEqual(audit_timeline({'events':[{'id':'x','expected_date_kind':'event','provided_date_kind':'event','year':1865,'cutoff_year':1865}]})['status'],'structurally_consistent')
    def test_empty_date_semantics_not_known(self):
        x=audit_timeline({'events':[{'id':'x','expected_date_kind':'','provided_date_kind':'','year':1865,'cutoff_year':1865}]});self.assertEqual(x['issues'][0]['type'],'event_date_semantics_unknown')
if __name__=='__main__':unittest.main()
