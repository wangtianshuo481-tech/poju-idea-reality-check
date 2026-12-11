"""Adversarial checks of the standalone policy/research engine.

These checks exercise specified invariants, counterexamples, and metamorphic
properties. They do not validate scientific measures or real product outcomes.
"""
import copy
import json
import math
from pathlib import Path
import unittest

import route_engine as e


def criteria():
    return [
        {'id': 'income', 'weight': .5, 'scale': 'value_interval_assumed',
         'anchor_version': 'income-v1', 'weight_basis': 'declared concrete tradeoff'},
        {'id': 'time', 'weight': .5, 'scale': 'value_interval_assumed',
         'anchor_version': 'time-v1', 'weight_basis': 'declared concrete tradeoff'},
    ]


def route(key='A', income=80, time=60):
    return {'id': key, 'version': 1, 'checked_context_version': 2,
            'constraints_reviewed': True,
            'constraints': [{'id': 'privacy', 'status': 'satisfied'}],
            'values': {'income': income, 'time': time}}


def observation(score=50, **extra):
    out = {'person_id': 'P', 'dimension_id': 'D', 'metric_version': 'M1',
           'goal_version': 'G1', 'unit': 'policy_points', 'window_length': 7,
           'task_condition': 'same task family', 'assistance': 'independent',
           'scale': 'policy_interval_assumed', 'status': 'observed', 'score': score}
    out.update(extra)
    return out


class InputValidation(unittest.TestCase):
    def test_scores_reject_nonfinite_and_bool(self):
        for value in (True, False, math.nan, math.inf, -math.inf):
            with self.subTest(value=value), self.assertRaises(ValueError):
                e.score100(value)

    def test_scores_reject_out_of_range(self):
        for value in (-.001, 100.001):
            with self.subTest(value=value), self.assertRaises(ValueError):
                e.score100(value)

    def test_scores_accept_real_zero_and_endpoints(self):
        self.assertEqual(e.score100(0), 0)
        self.assertEqual(e.score100(100), 100)

    def test_numeric_strings_are_not_measurements(self):
        with self.assertRaises(ValueError):
            e.score100('70')


class ObservationEncoding(unittest.TestCase):
    linear = {'kind': 'linear_target', 'zero': 0, 'target': 10}

    def test_unknown_is_not_zero(self):
        out = e.score_observation(None, self.linear, evidence_ids=[])
        self.assertIsNone(out['score'])
        self.assertEqual(out['status'], 'unknown')

    def test_real_zero_with_evidence_is_observed(self):
        out = e.score_observation(0, self.linear, evidence_ids=['SOURCE1'])
        self.assertEqual(out['score'], 0)
        self.assertEqual(out['status'], 'observed')

    def test_explicit_unknown_does_not_score_supplied_raw(self):
        out = e.score_observation(7, self.linear, evidence_ids=[], observation_status='unknown')
        self.assertIsNone(out['score'])
        self.assertEqual(out['status'], 'unknown')

    def test_not_applicable_stays_distinct_from_unknown(self):
        out = e.score_observation(None, self.linear, evidence_ids=[], observation_status='not_applicable')
        self.assertEqual(out['status'], 'not_applicable')
        self.assertIsNone(out['score'])

    def test_pending_stays_distinct_from_unknown(self):
        out = e.score_observation(None, self.linear, evidence_ids=[], observation_status='pending')
        self.assertEqual(out['status'], 'pending')

    def test_not_executed_stays_distinct_from_unknown(self):
        out = e.score_observation(None, self.linear, evidence_ids=[], observation_status='not_executed')
        self.assertEqual(out['status'], 'not_executed')

    def test_observed_requires_source(self):
        with self.assertRaises(ValueError):
            e.score_observation(3, self.linear, evidence_ids=[])

    def test_linear_raw_anchor_domain_rejects_bool_and_nonfinite(self):
        for value in (True, math.nan, math.inf):
            with self.subTest(value=value), self.assertRaises(ValueError):
                e.score_observation(value, self.linear, evidence_ids=['S'])

    def test_linear_reverse_direction_is_explicit(self):
        out = e.score_observation(3, {'kind': 'linear_target', 'zero': 10, 'target': 0}, evidence_ids=['S'])
        self.assertEqual(out['score'], 70)

    def test_declared_scale_saturates_not_extra_credit(self):
        self.assertEqual(e.score_observation(12, self.linear, evidence_ids=['S'])['score'], 100)
        self.assertEqual(e.score_observation(-1, self.linear, evidence_ids=['S'])['score'], 0)

    def test_coincident_anchors_rejected(self):
        with self.assertRaises(ValueError):
            e.score_observation(2, {'kind': 'linear_target', 'zero': 2, 'target': 2}, evidence_ids=['S'])

    def test_binary_requires_actual_bool(self):
        for value in ('yes', 1, 0, []):
            with self.subTest(value=value), self.assertRaises(ValueError):
                e.score_observation(value, {'kind': 'binary_gate'}, evidence_ids=['S'])

    def test_binary_false_is_not_unknown(self):
        out = e.score_observation(False, {'kind': 'binary_gate'}, evidence_ids=['S'])
        self.assertEqual(out['score'], 0)
        self.assertEqual(out['status'], 'observed')

    def test_ordinal_retains_scale_not_interval_claim(self):
        out = e.score_observation(3, {'kind': 'ordinal_policy', 'anchors': ['a','b','c','d','e']}, evidence_ids=['S'])
        self.assertEqual(out['score'], 75)
        self.assertEqual(out['scale'], 'ordinal')

    def test_ordinal_level_rejects_float_and_bool(self):
        for value in (1.0, True, -1, 5):
            with self.subTest(value=value), self.assertRaises(ValueError):
                e.score_observation(value, {'kind': 'ordinal_policy', 'anchors': list('abcde')}, evidence_ids=['S'])


class ComparisonWeights(unittest.TestCase):
    def test_parent_mass_survives_splitting(self):
        before = {'children': [{'id': 'income', 'local_weight': .4}, {'id': 'time', 'local_weight': .6}]}
        after = {'children': [{'id': 'income', 'local_weight': .4, 'children':
                              [{'id':'salary', 'local_weight':.25}, {'id':'other', 'local_weight':.75}]},
                             {'id':'time', 'local_weight':.6}]}
        flat_before, flat_after = e.flatten_weights(before), e.flatten_weights(after)
        self.assertAlmostEqual(flat_after['salary']+flat_after['other'], flat_before['income'])
        self.assertEqual(flat_after['time'], flat_before['time'])
        self.assertAlmostEqual(sum(flat_after.values()), 1)

    def test_hierarchy_rejects_duplicate_leaf(self):
        with self.assertRaises(ValueError):
            e.flatten_weights({'children':[{'id':'x','local_weight':.5},{'id':'x','local_weight':.5}]})

    def test_hierarchy_rejects_missing_mass(self):
        with self.assertRaises(ValueError):
            e.flatten_weights({'children':[{'id':'x','local_weight':.4},{'id':'y','local_weight':.4}]})

    def test_hierarchy_rejects_nonfinite_or_bool_mass(self):
        for weight in (math.nan, math.inf, True):
            with self.subTest(weight=weight), self.assertRaises(ValueError):
                e.flatten_weights({'children':[{'id':'x','local_weight':weight}]})

    def test_duplicate_criteria_rejected(self):
        cs = criteria(); cs[1]['id'] = cs[0]['id']
        with self.assertRaises(ValueError):
            e.validate_criteria(cs)

    def test_raw_ordinal_cannot_be_added(self):
        cs = criteria(); cs[0]['scale'] = 'ordinal'
        with self.assertRaises(ValueError):
            e.evaluate_route(route(), cs, current_context_version=2)

    def test_missing_anchor_version_rejected(self):
        cs = criteria(); del cs[0]['anchor_version']
        with self.assertRaises(ValueError):
            e.validate_criteria(cs)

    def test_undeclared_weight_basis_rejected(self):
        cs = criteria(); cs[0]['weight_basis'] = ''
        with self.assertRaises(ValueError):
            e.validate_criteria(cs)

    def test_negative_or_nonunit_criteria_rejected(self):
        for weights in ((-.1,1.1),(.2,.2)):
            cs = criteria()
            for c,w in zip(cs, weights): c['weight'] = w
            with self.subTest(weights=weights), self.assertRaises(ValueError):
                e.validate_criteria(cs)


class RouteGatingAndMissingness(unittest.TestCase):
    def evaluate(self, r):
        return e.evaluate_route(r, criteria(), current_context_version=2)

    def assert_blocked(self, r):
        try:
            out = self.evaluate(r)
        except ValueError:
            return
        self.assertFalse(out['executable_now'])

    def test_unknown_value_is_not_zero_and_not_renormalized(self):
        out = self.evaluate(route(income=80,time=None))
        self.assertIsNone(out['point_value'])
        self.assertEqual(out['known_contribution'],40)
        self.assertEqual((out['lower_bound'],out['upper_bound']),(40,90))
        self.assertEqual(out['coverage_weight'],.5)

    def test_all_unknown_bounds_do_not_claim_point(self):
        out = self.evaluate(route(income=None,time=None))
        self.assertEqual((out['lower_bound'],out['upper_bound']),(0,100))
        self.assertIsNone(out['point_value'])

    def test_zero_weight_missing_does_not_affect_index(self):
        cs=criteria(); cs[0]['weight']=1; cs[1]['weight']=0
        out=e.evaluate_route(route(income=80,time=None),cs,current_context_version=2)
        self.assertEqual(out['point_value'],80)
        self.assertEqual(out['coverage_weight'],1)
        self.assertIsNone(out['contributions'][1]['contribution_points'])

    def test_known_zero_remains_full_coverage(self):
        out=self.evaluate(route(income=80,time=0))
        self.assertEqual(out['point_value'],40)
        self.assertEqual(out['coverage_weight'],1)

    def test_hard_conflict_not_compensated_by_high_value(self):
        r=route(income=100,time=100); r['constraints'][0]['status']='violated'
        self.assert_blocked(r)

    def test_unknown_constraint_not_silently_satisfied(self):
        r=route(); r['constraints'][0]['status']='unknown'
        self.assert_blocked(r)

    def test_establishable_prerequisite_not_executable_yet(self):
        r=route(); r['constraints'][0]['status']='establishable'
        self.assert_blocked(r)

    def test_stale_context_cannot_be_adopted(self):
        r=route(); r['checked_context_version']=1
        with self.assertRaises(ValueError):
            e.adopt_route({'route_id':'A','route_version':1},[r],criteria(),current_context_version=2)

    def test_missing_constraint_review_is_not_empty_success(self):
        r=route(); del r['constraints']; del r['constraints_reviewed']
        self.assert_blocked(r)

    def test_unreviewed_empty_constraint_set_is_not_empty_success(self):
        r=route(); r['constraints']=[]; r['constraints_reviewed']=False
        self.assert_blocked(r)

    def test_explicit_reviewed_empty_constraint_set_allowed(self):
        r=route(); r['constraints']=[]; r['constraints_reviewed']=True
        self.assertTrue(self.evaluate(r)['executable_now'])

    def test_obsolete_route_version_refused(self):
        with self.assertRaises(ValueError):
            e.adopt_route({'route_id':'A','route_version':0},[route()],criteria(),current_context_version=2)

    def test_nonexistent_route_refused(self):
        with self.assertRaises(ValueError):
            e.adopt_route({'route_id':'X','route_version':1},[route()],criteria(),current_context_version=2)

    def test_ambiguous_route_id_refused(self):
        with self.assertRaises(ValueError):
            e.adopt_route({'route_id':'A','route_version':1},[route(),route()],criteria(),current_context_version=2)

    def test_bool_cannot_masquerade_as_route_version_one(self):
        with self.assertRaises(ValueError):
            e.adopt_route({'route_id':'A','route_version':True},[route()],criteria(),current_context_version=2)

    def test_bool_cannot_masquerade_as_context_version_one(self):
        r=route(); r['checked_context_version']=True
        try:
            out=e.evaluate_route(r,criteria(),current_context_version=1)
        except ValueError:
            return
        self.assertFalse(out['executable_now'])

    def test_invalid_numeric_route_scores_refused(self):
        for value in (True,math.nan,math.inf):
            with self.subTest(value=value),self.assertRaises(ValueError):
                self.evaluate(route(income=value))

    def test_overlapping_bounds_do_not_force_ranking(self):
        a=self.evaluate(route('A',80,None)); b=self.evaluate(route('B',90,None))
        self.assertEqual(e.compare_bounds(a,b),'overlap_or_tie_no_forced_ranking')

    def test_disjoint_design_bounds_allow_conditional_comparison(self):
        cs=criteria(); cs[0]['weight']=.9;cs[1]['weight']=.1
        a=e.evaluate_route(route('A',100,None),cs,current_context_version=2)
        b=e.evaluate_route(route('B',10,None),cs,current_context_version=2)
        self.assertEqual(e.compare_bounds(a,b),'A_above_B_under_all_missing_value_completions')

    def test_blocked_route_not_comparable_as_executable(self):
        r=route('A'); r['constraints'][0]['status']='violated'
        self.assertEqual(e.compare_bounds(self.evaluate(r),self.evaluate(route('B'))),
                         'not_comparable_as_current_executable_routes')

    def test_adding_worse_candidate_does_not_improve_old_scores(self):
        scenarios=[{'name':'fixed','weights':{'income':.5,'time':.5}}]
        base=e.sensitivity([route('A',80,60),route('B',60,80)],criteria(),scenarios,current_context_version=2)
        more=e.sensitivity([route('A',80,60),route('B',60,80),route('C',0,0)],criteria(),scenarios,current_context_version=2)
        self.assertEqual(base[0]['evaluations'],more[0]['evaluations'][:2])


class ResourceAccounting(unittest.TestCase):
    def action(self,key,minutes,category='learning',status='planned',**extra):
        return dict(id=key,minutes=minutes,category=category,status=status,**extra)

    def audit(self,actions):
        return e.audit_resources(actions,total_minutes=360,category_caps={'finding_work':120})

    def test_sum_of_goals_cannot_exceed_shared_total(self):
        out=self.audit([self.action('A',240,goal='G1'),self.action('B',240,goal='G2')])
        self.assertFalse(out['feasible_on_declared_time_model'])
        self.assertIn('total_time_exceeded',out['violations'])

    def test_subactivity_cap_not_total_cap(self):
        out=self.audit([self.action('A',130,'finding_work'),self.action('B',100)])
        self.assertEqual(out['known_minutes'],230)
        self.assertIn('category_cap_exceeded:finding_work',out['violations'])
        self.assertNotIn('total_time_exceeded',out['violations'])

    def test_exact_caps_are_allowed(self):
        out=self.audit([self.action('A',120,'finding_work'),self.action('B',240)])
        self.assertTrue(out['feasible_on_declared_time_model'])

    def test_shared_action_is_counted_once(self):
        a=self.action('shared',100,goals=['G1','G2'])
        out=self.audit([a,copy.deepcopy(a)])
        self.assertEqual(out['known_minutes'],100)

    def test_shared_action_cannot_hide_conflicting_estimates(self):
        with self.assertRaises(ValueError):
            self.audit([self.action('A',30),self.action('A',60)])

    def test_shared_action_cannot_hide_conflicting_categories(self):
        with self.assertRaises(ValueError):
            self.audit([self.action('A',30),self.action('A',30,'finding_work')])

    def test_unknown_duration_does_not_count_as_feasible_zero(self):
        out=self.audit([self.action('A',None),self.action('B',60)])
        self.assertEqual(out['known_minutes'],60)
        self.assertEqual(out['unknown_action_ids'],['A'])
        self.assertFalse(out['feasible_on_declared_time_model'])

    def test_inactive_actions_release_future_time(self):
        out=self.audit([self.action('A',900,status='paused'),self.action('B',900,status='cancelled'),
                        self.action('C',900,status='completed'),self.action('D',60)])
        self.assertEqual(out['known_minutes'],60)
        self.assertTrue(out['feasible_on_declared_time_model'])

    def test_invalid_duration_rejected(self):
        for minutes in (-1,True,math.nan,math.inf):
            with self.subTest(minutes=minutes),self.assertRaises(ValueError):
                self.audit([self.action('A',minutes)])

    def test_invalid_caps_rejected(self):
        for cap in (-1,True,math.inf,math.nan):
            with self.subTest(cap=cap),self.assertRaises(ValueError):
                e.audit_resources([],total_minutes=cap,category_caps={})


class LongitudinalComparability(unittest.TestCase):
    def assert_not_comparable(self,before,after):
        try:
            out=e.compare_observations(before,after)
        except ValueError:
            return
        self.assertFalse(out['comparable'])
        self.assertIsNone(out['delta'])

    def test_policy_scale_subtraction_is_explicitly_conditional(self):
        out=e.compare_observations(observation(40),observation(60))
        self.assertTrue(out['comparable'])
        self.assertEqual(out['delta'],20)
        self.assertIn('not established',out['interpretation'])

    def test_maintained_level_not_reset(self):
        out=e.compare_observations(observation(80),observation(80))
        self.assertEqual(out['delta'],0)

    def test_ordinal_direction_not_arithmetic_delta(self):
        out=e.compare_observations(observation(25,scale='ordinal'),observation(75,scale='ordinal'))
        self.assertTrue(out['comparable'])
        self.assertEqual(out['direction'],'higher')
        self.assertIsNone(out['delta'])

    def test_assistance_change_not_directly_comparable(self):
        self.assert_not_comparable(observation(50,assistance='AI assistance'),observation(70))

    def test_goal_version_change_not_directly_comparable(self):
        self.assert_not_comparable(observation(50),observation(70,goal_version='G2'))

    def test_identity_metric_window_task_changes_not_comparable(self):
        for key,value in [('person_id','Q'),('dimension_id','E'),('metric_version','M2'),
                          ('unit','minutes'),('window_length',30),('task_condition','unseen harder task')]:
            with self.subTest(field=key):
                self.assert_not_comparable(observation(50),observation(70,**{key:value}))

    def test_missing_frame_does_not_become_equal_unknown_frame(self):
        self.assert_not_comparable({'score':40,'scale':'policy_interval_assumed'},
                                   {'score':60,'scale':'policy_interval_assumed'})

    def test_missing_scale_does_not_allow_arithmetic(self):
        a=observation(40);b=observation(60);del a['scale'];del b['scale']
        self.assert_not_comparable(a,b)

    def test_unknown_scale_does_not_allow_arithmetic(self):
        self.assert_not_comparable(observation(40,scale='anything'),observation(60,scale='anything'))

    def test_nonobserved_status_does_not_allow_claimed_growth(self):
        self.assert_not_comparable(observation(40),observation(60,status='pending'))

    def test_missing_observation_not_treated_as_zero(self):
        self.assert_not_comparable(observation(None),observation(60))

    def test_nonfinite_values_rejected_before_change(self):
        for value in (True,math.nan,math.inf):
            with self.subTest(value=value),self.assertRaises(ValueError):
                e.compare_observations(observation(40),observation(value))


class TemporalLeakage(unittest.TestCase):
    def test_nested_actor_resource_known_later_is_detected(self):
        records=[{'id':'episode','known_at':'2020-01-01','actor':{'resources':[
                  {'name':'new mentor','known_at':'2022-01-01'}]}}]
        out=e.audit_as_of(records,'2021-01-01')
        self.assertFalse(out['safe_for_as_of_projection'])
        self.assertEqual(out['late_information_paths'],['records[0].actor.resources[0]'])

    def test_event_time_does_not_override_later_knowledge(self):
        out=e.audit_as_of([{'event_at':'2019-01-01','known_at':'2022-01-01'}],'2020-01-01')
        self.assertFalse(out['safe_for_as_of_projection'])

    def test_unknown_chronology_is_not_safe(self):
        out=e.audit_as_of([{'claim':'material','known_at':None}],'2020-01-01')
        self.assertFalse(out['safe_for_as_of_projection'])
        self.assertTrue(out['unknown_chronology_paths'])

    def test_exact_cutoff_allowed(self):
        self.assertTrue(e.audit_as_of([{'known_at':'2020-01-01'}],'2020-01-01')['safe_for_as_of_projection'])

    def test_bad_date_not_silently_available(self):
        with self.assertRaises(ValueError):
            e.audit_as_of([{'known_at':'not-a-date'}],'2020-01-01')


class SensitivityInterpretation(unittest.TestCase):
    def test_preference_change_reverses_conditional_winner(self):
        scenarios=[{'name':'income-heavy','weights':{'income':.9,'time':.1}},
                   {'name':'time-heavy','weights':{'income':.1,'time':.9}}]
        out=e.sensitivity([route('A',90,10),route('B',10,90)],criteria(),scenarios,current_context_version=2)
        self.assertEqual([r['point_winner'] for r in out],['A','B'])
        self.assertTrue(all('not likelihood of success' in r['interpretation'] for r in out))
        self.assertNotIn('success_probability',repr(out))

    def test_conflicted_high_score_cannot_win_sensitivity(self):
        a=route('A',100,100);a['constraints'][0]['status']='violated'
        out=e.sensitivity([a,route('B',10,10)],criteria(),
                          [{'name':'fixed','weights':{'income':.5,'time':.5}}],current_context_version=2)
        self.assertEqual(out[0]['point_winner'],'B')

    def test_missing_valuations_do_not_force_point_winner(self):
        out=e.sensitivity([route('A',90,None),route('B',10,90)],criteria(),
                          [{'name':'fixed','weights':{'income':.5,'time':.5}}],current_context_version=2)
        self.assertIsNone(out[0]['point_winner'])

    def test_tie_is_not_unique_winner(self):
        out=e.sensitivity([route('A',80,60),route('B',60,80)],criteria(),
                          [{'name':'fixed','weights':{'income':.5,'time':.5}}],current_context_version=2)
        self.assertIsNone(out[0]['point_winner'])

    def test_scenario_cannot_change_criterion_set(self):
        with self.assertRaises(ValueError):
            e.sensitivity([route()],criteria(),[{'name':'bad','weights':{'income':1}}],current_context_version=2)


class DeliveredRegistryAdapter(unittest.TestCase):
    """Actual delivered 240 entries, with synthetic observations only."""
    @classmethod
    def setUpClass(cls):
        package_registry = Path(__file__).resolve().parents[1] / 'references' / 'candidate_dimensions_240.json'
        development_registry = Path(__file__).resolve().parents[3] / 'registry_data' / 'candidate_dimensions_240.json'
        cls.registry_path = package_registry if package_registry.exists() else development_registry
        cls.dimensions = json.loads(cls.registry_path.read_text())['dimensions']
        cls.ordinal = next(d for d in cls.dimensions if d['score_kind']=='ordinal_policy')
        cls.fraction = next(d for d in cls.dimensions if d['score_kind']=='linear_target')

    def encode(self, dimension, raw, evidence_ids=None, observation_status='observed'):
        return e.encode_registry_observation(dimension, raw,
                    evidence_ids=['SYNTHETIC-EVIDENCE'] if evidence_ids is None else evidence_ids,
                    observation_status=observation_status, purpose='synthetic_research')

    def test_candidate_anchors_cannot_be_used_for_default_user_scoring(self):
        sample=[{'id':'a','status':'satisfied'}]
        for d in self.dimensions:
            with self.subTest(dimension=d['id']),self.assertRaises(ValueError):
                e.encode_registry_observation(d,2 if d['score_kind']=='ordinal_policy' else sample,
                                              evidence_ids=['UNVERIFIED-SOURCE'])

    def test_research_permission_is_not_measurement_authorization(self):
        out=self.encode(self.ordinal,2)
        self.assertEqual(out['use_scope'],'synthetic_research')
        self.assertFalse(out['user_scoring_authorized'])
        self.assertEqual(out['anchor_status'],'provisional_construct_review_required')
        unknown=e.encode_registry_observation(self.ordinal,None,evidence_ids=[],observation_status='unknown')
        self.assertIsNone(unknown['score'])
        self.assertEqual(unknown['use_scope'],'metadata_only')
        with self.assertRaises(ValueError):
            e.encode_registry_observation(self.ordinal,2,evidence_ids=['S'],purpose='user_scoring')

    def test_all_240_bind_to_original_id_version_and_unknown(self):
        self.assertEqual(len(self.dimensions),240)
        self.assertEqual(len({d['id'] for d in self.dimensions}),240)
        for d in self.dimensions:
            with self.subTest(dimension=d['id']):
                out=self.encode(d,None,evidence_ids=[],observation_status='unknown')
                self.assertEqual(out['dimension_id'],d['id'])
                self.assertEqual(out['metric_version'],d['version'])
                self.assertEqual(out['measurement_status'],'candidate_not_validated')
                self.assertIsNone(out['score'])
                self.assertEqual(out['status'],'unknown')

    def test_all_240_execute_declared_functions_not_scientific_validation(self):
        sample=[{'id':'a','status':'satisfied'},{'id':'b','status':'failed'}]
        for d in self.dimensions:
            with self.subTest(dimension=d['id']):
                out=self.encode(d,2 if d['score_kind']=='ordinal_policy' else sample)
                self.assertEqual(out['score'],50)
                self.assertEqual(out['status'],'observed')
                self.assertEqual(out['validation'],'not_empirically_validated')
                self.assertEqual(out['scale'],'ordinal' if d['score_kind']=='ordinal_policy'
                                 else 'policy_interval_assumed')

    def test_ordinal_adapter_requires_level_not_presented_score_code(self):
        with self.assertRaises(ValueError):
            self.encode(self.ordinal,75)

    def test_ordinal_adapter_does_not_accept_bool_as_level(self):
        with self.assertRaises(ValueError):
            self.encode(self.ordinal,True)

    def test_unknown_checklist_item_is_neither_failure_nor_removed_denominator(self):
        out=self.encode(self.fraction,[{'id':'a','status':'satisfied'},
                                      {'id':'b','status':'unknown'},
                                      {'id':'c','status':'failed'}])
        self.assertIsNone(out['score'])
        self.assertEqual(out['status'],'partially_observed')
        self.assertAlmostEqual(out['lower_bound'],100/3)
        self.assertAlmostEqual(out['upper_bound'],200/3)

    def test_zero_denominator_is_not_applicable_not_zero(self):
        out=self.encode(self.fraction,[],evidence_ids=[])
        self.assertEqual(out['status'],'not_applicable')
        self.assertIsNone(out['score'])

    def test_explicit_not_applicable_with_no_raw_keeps_its_status(self):
        for d in (self.ordinal,self.fraction):
            with self.subTest(kind=d['score_kind']):
                out=self.encode(d,None,evidence_ids=[],observation_status='not_applicable')
                self.assertEqual(out['status'],'not_applicable')
                self.assertIsNone(out['score'])

    def test_duplicate_checklist_identity_cannot_inflate_coverage(self):
        with self.assertRaises(ValueError):
            self.encode(self.fraction,[{'id':'same','status':'satisfied'},
                                       {'id':'same','status':'satisfied'}])

    def test_checklist_unrecognized_status_not_treated_as_failure(self):
        with self.assertRaises(ValueError):
            self.encode(self.fraction,[{'id':'a','status':'not_sure'}])

    def test_checklist_requires_explicit_list_not_bool_or_count(self):
        for raw in (True,1,0.5,math.nan,math.inf,'2 of 3'):
            with self.subTest(raw=raw),self.assertRaises(ValueError):
                self.encode(self.fraction,raw)

    def test_registry_native_not_observed_state_is_supported(self):
        for d in (self.ordinal,self.fraction):
            self.assertIn('not_observed',d['missingness'])
            with self.subTest(kind=d['score_kind']):
                out=self.encode(d,None,evidence_ids=[],observation_status='not_observed')
                self.assertEqual(out['status'],'not_observed')
                self.assertIsNone(out['score'])

    def test_adapter_observed_values_require_traceable_evidence(self):
        sample=[{'id':'a','status':'satisfied'}]
        for d,raw in ((self.ordinal,2),(self.fraction,sample)):
            with self.subTest(kind=d['score_kind']),self.assertRaises(ValueError):
                self.encode(d,raw,evidence_ids=[])


if __name__ == '__main__':
    unittest.main(verbosity=2)
