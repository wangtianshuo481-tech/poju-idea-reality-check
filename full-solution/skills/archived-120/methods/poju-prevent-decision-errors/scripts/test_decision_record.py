import unittest
from copy import deepcopy
from check_decision_record import audit


def record():
    return {'operation':'precommit','decision_id':'synthetic-D','goal_status':'confirmed',
      'conditions':[{'id':'scope','kind':'necessary','state':'met','evidence_refs':['synthetic-user-statement']}],
      'budget_status':'arithmetic_within_limit','branches':{'supportive':'continue the bounded step','adverse':'stop this route','unknown':'check without repeating the action'},'review_trigger':'actual reply or stated deadline'}


class DecisionRecordTests(unittest.TestCase):
    def test_unknown_necessary_condition_stays_unresolved(self):
        r=record();r['conditions'][0]['state']='unknown'
        self.assertEqual(audit(r)['status'],'needs_decisive_checks')
    def test_known_breach_holds_only_commitment(self):
        r=record();r['conditions'][0]['state']='not_met'
        self.assertEqual(audit(r)['status'],'hold_specific_commitment')
    def test_unknown_goal_allows_preparation(self):
        r=record();r.update(operation='prepare',goal_status='undecided',budget_status='unresolved')
        self.assertEqual(audit(r)['status'],'prepare_without_assuming_commitment')
    def test_budget_overrun_is_not_averaged_away(self):
        r=record();r['budget_status']='over_limit'
        self.assertEqual(audit(r)['status'],'hold_specific_commitment')
    def test_unsupported_met_state_is_not_confirmed(self):
        r=record();r['conditions'][0]['evidence_refs']=[]
        self.assertIn('scope',audit(r)['unresolved_necessary_conditions'])
    def test_favorable_outcome_does_not_erase_breach(self):
        r=record();r.update(operation='review',outcome='favorable',process_observation='no_material_error_observed_in_scope',process_evidence_refs=['synthetic-observation'],budget_status='over_limit')
        self.assertEqual(audit(r)['process_observation'],'not_assessed')
        self.assertIn('process_judgment_conflicts_with_declared_constraints',audit(r)['record_gaps'])
    def test_adverse_outcome_does_not_create_error(self):
        r=record();r.update(operation='review',outcome='adverse',process_observation='no_material_error_observed_in_scope',process_evidence_refs=['synthetic-record'])
        self.assertEqual(audit(r)['review_cell'],'no_material_error_observed_in_scope__adverse')
    def test_no_evidence_keeps_process_unassessed(self):
        r=record();r.update(operation='review',outcome='favorable',process_observation='material_error_observed')
        self.assertEqual(audit(r)['process_observation'],'not_assessed')
    def test_mixed_outcomes_are_not_forced_into_success(self):
        r=record();r.update(operation='review',outcome='mixed',process_observation='not_assessed')
        self.assertTrue(audit(r)['review_cell'].endswith('__mixed'))
    def test_missing_branch_prevents_complete_precommit_record(self):
        r=record();r['branches'].pop('unknown')
        self.assertEqual(audit(r)['status'],'needs_decisive_checks')
    def test_not_applicable_requires_reason(self):
        r=record();r['conditions'][0]['state']='not_applicable'
        with self.assertRaises(ValueError):audit(r)
    def test_duplicate_conditions_are_rejected(self):
        r=record();r['conditions']+=deepcopy(r['conditions'])
        with self.assertRaises(ValueError):audit(r)
    def test_empty_condition_list_is_not_certified(self):
        r=record();r['conditions']=[]
        self.assertEqual(audit(r)['status'],'needs_decisive_checks')
    def test_no_status_grants_execution_or_safety(self):
        for op in ['prepare','precommit']:
            r=record();r['operation']=op;o=audit(r)
            self.assertFalse(o['external_execution_performed']);self.assertFalse(o['authorization_verified']);self.assertFalse(o['real_world_safety_certified'])


if __name__=='__main__':unittest.main()
