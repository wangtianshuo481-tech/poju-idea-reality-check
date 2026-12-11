#!/usr/bin/env python3
import io,json,sys,unittest
sys.dont_write_bytecode=True
from decision_workspace import compare,sensitivity,score_forecasts


class DecisionChecks(unittest.TestCase):
    def data(self):
        return {'preference_basis':{'kind':'user_supplied','source':'fixture user preferences'},
                'utility_scale':'0 worst to 1 best, explicitly supplied for this comparison',
                'criteria':[{'id':'pay','weight':0.5},{'id':'flex','weight':0.5}],
                'options':[{'id':'A','hard_constraints':[{'satisfied':True,'source':'recorded'}],
                            'utilities':{'pay':1,'flex':0}},
                           {'id':'B','hard_constraints':[{'satisfied':True,'source':'recorded'}],
                            'utilities':{'pay':0,'flex':1}},
                           {'id':'C','hard_constraints':[{'satisfied':False,'source':'care conflict'}],
                            'utilities':{'pay':1,'flex':1}}]}

    def test_hard_failure_cannot_be_outvoted_by_high_scores(self):
        result=compare(self.data())
        self.assertNotIn('C',result['ranked_ids'])
        self.assertIsNone(result['rows'][2]['comparison_score'])

    def test_unknown_is_not_assumed_feasible_or_zero(self):
        data=self.data();data['options'][0]['hard_constraints'][0]['satisfied']=None
        result=compare(data)
        self.assertIsNone(result['rows'][0]['comparison_score'])
        self.assertEqual(result['rows'][0]['feasibility'],'unknown')

    def test_no_weights_stays_qualitative_and_unattributed_weights_rejected(self):
        data=self.data();del data['criteria'][0]['weight']
        self.assertEqual(compare(data)['ranked_ids'],[])
        data=self.data();del data['preference_basis']
        with self.assertRaises(ValueError):compare(data)

    def test_local_weight_crossing_has_auditable_halfway_threshold(self):
        result=sensitivity(self.data(),'pay')
        self.assertEqual(len(result['candidate_pairwise_thresholds']),1)
        self.assertAlmostEqual(result['candidate_pairwise_thresholds'][0]['criterion_weight'],0.5)

    def forecasts(self):
        return [{'event_id':'one','resolution_rule':'official result by deadline','prediction_source':'saved snapshot',
                 'probability':0.8,'resolution_status':'occurred','outcome_source':'official result',
                 'predicted_at':'2026-11-01T00:00:00Z','deadline':'2026-11-20T00:00:00Z','resolved_at':'2026-11-20T00:00:00Z'}]

    def test_only_recorded_due_binary_forecasts_are_scored(self):
        rows=self.forecasts();rows.append({**rows[0],'event_id':'two','resolution_status':'ambiguous'})
        result=score_forecasts(rows,'2026-11-30T00:00:00Z')
        self.assertEqual(result['n'],1);self.assertAlmostEqual(result['mean_brier'],0.04)
        rows=self.forecasts();rows[0]['predicted_at']='2026-11-21T00:00:00Z'
        self.assertEqual(score_forecasts(rows,'2026-11-30T00:00:00Z')['n'],0)

    def test_revisions_of_one_event_cannot_inflate_independent_count(self):
        rows=self.forecasts()*2
        with self.assertRaises(ValueError):score_forecasts(rows,'2026-11-30T00:00:00Z')


if __name__=='__main__':
    stream=io.StringIO();suite=unittest.defaultTestLoader.loadTestsFromTestCase(DecisionChecks)
    result=unittest.TextTestRunner(stream=stream,verbosity=2).run(suite)
    print(stream.getvalue());print(json.dumps({'scope':'local_decision_workspace_only','tests_run':result.testsRun,
        'failures':len(result.failures),'errors':len(result.errors),'passed':result.wasSuccessful()}))
    sys.exit(0 if result.wasSuccessful() else 1)
