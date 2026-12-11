import unittest
from dataclasses import replace, FrozenInstanceError
import stage_engine as e


def predicate(key,required=False):
    return e.Predicate(key,'约定的具体产物/状态','指定观察与材料','固定任务条件',
                       '允许工具与合理支持；不视作独立能力','shared',required)


def stage(stage_id='A',required_level=100,gate=True,weights=(.5,.5)):
    return e.StageSpec('G',stage_id,1,1,'约定阶段','W','2026-11-01','2026-11-30',
                       (predicate('c1'),predicate('c2')),
                       (predicate('permission',True),) if gate else (),
                       e.BudgetNode('criteria',1,children=(e.BudgetNode('n1',weights[0],'c1'),
                                                         e.BudgetNode('n2',weights[1],'c2'))),
                       required_level,e.Baseline('B0','2026-11-01',('具体的合成起点',)),
                       hard_gates_reviewed=True)


def observation(spec,key,value=True,**changes):
    kwargs=dict(goal_id=spec.goal_id,stage_id=spec.stage_id,spec_version=spec.spec_version,
                strategy_version=spec.strategy_version,window_id=spec.window_id,
                predicate_id=key,status='observed',value=value,
                observed_on='2026-11-20',known_on='2026-11-20',evidence_ids=('SYNTHETIC',))
    kwargs.update(changes)
    return e.Observation(**kwargs)


def report(spec,values=(True,True),permission=True):
    values_list=[observation(spec,'c1',values[0]),observation(spec,'c2',values[1])]
    if spec.hard_gates:
        values_list.append(observation(spec,'permission',permission))
    return e.evaluate_stage(spec,tuple(values_list),as_of='2026-11-25')


class StageIntegrity(unittest.TestCase):
    def test_mutable_contract_inputs_rejected(self):
        s=stage()
        with self.assertRaises(ValueError): replace(s,success_criteria=list(s.success_criteria))
        with self.assertRaises(ValueError): e.Baseline('b','2026-11-01',['a'])

    def test_frozen_baseline_and_target_cannot_rewrite_history(self):
        s=stage();old=s.frame
        with self.assertRaises(FrozenInstanceError): s.required_level=50
        with self.assertRaises(FrozenInstanceError): s.baseline.facts=('better story',)
        self.assertEqual(s.frame,old)

    def test_task_or_support_changes_define_a_different_frame(self):
        s=stage();c=replace(s.success_criteria[0],support_policy='不允许工具的独立测试')
        changed=replace(s,success_criteria=(c,s.success_criteria[1]))
        self.assertNotEqual(s.frame,changed.frame)

    def test_bool_cannot_masquerade_as_version(self):
        with self.assertRaises(ValueError): replace(stage(),spec_version=True)
        with self.assertRaises(ValueError): replace(stage(),strategy_version=True)

    def test_nonfinite_or_out_of_range_target_rejected(self):
        for target in (-1,101,float('nan'),float('inf'),True):
            with self.subTest(target=target),self.assertRaises(ValueError):
                replace(stage(),required_level=target)

    def test_missing_or_added_budget_criterion_rejected(self):
        with self.assertRaises(ValueError):
            replace(stage(),success_criteria=(predicate('c1'),predicate('extra')))


class FrozenBudget(unittest.TestCase):
    def test_more_subitems_do_not_inflate_parent_budget(self):
        def tree(count):
            return e.BudgetNode('root',1,children=(
                e.BudgetNode('group',.3,children=tuple(e.BudgetNode(f'n{i}',1/count,f'c{i}') for i in range(count))),
                e.BudgetNode('other',.7,'other-criterion')))
        for count in (2,20):
            weights=e.flatten_budget(tree(count))
            self.assertAlmostEqual(sum(v for k,v in weights.items() if k.startswith('c')),.3)

    def test_duplicate_leaf_cannot_count_twice(self):
        bad=e.BudgetNode('root',1,children=(e.BudgetNode('a',.5,'x'),e.BudgetNode('b',.5,'x')))
        with self.assertRaises(ValueError): e.flatten_budget(bad)

    def test_parent_aggregate_cannot_also_be_leaf(self):
        bad=e.BudgetNode('root',1,children=(e.BudgetNode('parent',.5,children=(e.BudgetNode('n',1,'child'),)),
                                                  e.BudgetNode('duplicate-parent',.5,'parent')))
        with self.assertRaises(ValueError): e.flatten_budget(bad)

    def test_group_must_allocate_exact_full_budget(self):
        bad=e.BudgetNode('root',1,children=(e.BudgetNode('a',.5,'x'),e.BudgetNode('b',.6,'y')))
        with self.assertRaises(ValueError): e.flatten_budget(bad)
        with self.assertRaises(ValueError): e.BudgetNode('bad',True,'x')

    def test_zero_weight_unknown_does_not_change_numeric_denominator(self):
        s=stage(gate=False,weights=(1,0))
        r=e.evaluate_stage(s,(observation(s,'c1'),),as_of='2026-11-25')
        self.assertEqual(r.point_score,100)
        self.assertEqual(r.coverage_weight,1)


class ObservationRules(unittest.TestCase):
    def test_missing_is_unknown_and_uses_fixed_denominator(self):
        s=stage(gate=False,weights=(.3,.7))
        r=e.evaluate_stage(s,(observation(s,'c1'),),as_of='2026-11-25')
        self.assertEqual((r.lower_bound,r.upper_bound,r.point_score),(30,100,None))
        self.assertEqual(r.coverage_weight,.3)

    def test_gate_denied_unknown_and_satisfied_are_distinct(self):
        s=stage();denied=report(s,permission=False)
        unknown=e.evaluate_stage(s,(observation(s,'c1'),observation(s,'c2')),as_of='2026-11-25')
        self.assertEqual(denied.point_score,100)
        self.assertFalse(denied.full_completion)
        self.assertIsNone(unknown.full_completion)
        self.assertTrue(report(s).full_completion)
        unreviewed=replace(stage(gate=False),hard_gates_reviewed=False)
        with self.assertRaises(ValueError): report(unreviewed)

    def test_predicate_is_actual_bool_not_numeric_rating(self):
        for value in (0,1,100,'true',None):
            with self.subTest(value=value),self.assertRaises(ValueError): observation(stage(),'c1',value)

    def test_observation_requires_source_identity_and_dates(self):
        with self.assertRaises(ValueError): observation(stage(),'c1',evidence_ids=())
        with self.assertRaises(ValueError): observation(stage(),'c1',known_on=None)

    def test_later_knowledge_is_not_available_to_earlier_evaluation(self):
        s=stage();future=observation(s,'c1',known_on='2026-11-26')
        with self.assertRaises(ValueError): e.evaluate_stage(s,(future,),as_of='2026-11-25')

    def test_event_outside_frozen_window_rejected(self):
        s=stage();old=observation(s,'c1',observed_on='2026-10-31')
        with self.assertRaises(ValueError): e.evaluate_stage(s,(old,),as_of='2026-11-25')

    def test_strategy_or_spec_stale_observation_rejected(self):
        s=stage()
        for change in ({'strategy_version':2},{'spec_version':2},{'window_id':'W2'}):
            with self.subTest(change=change),self.assertRaises(ValueError):
                e.evaluate_stage(s,(observation(s,'c1',**change),),as_of='2026-11-25')

    def test_unknown_cannot_carry_score_or_delete_applicability(self):
        with self.assertRaises(ValueError): observation(stage(),'c1',status='unknown')
        with self.assertRaises(ValueError): observation(stage(),'c1',None,status='not_applicable')

    def test_duplicate_observations_need_explicit_resolution(self):
        s=stage()
        with self.assertRaises(ValueError):
            e.evaluate_stage(s,(observation(s,'c1'),observation(s,'c1',False)),as_of='2026-11-25')

    def test_required_zero_weight_condition_still_blocks_full_completion(self):
        s=stage(gate=False,weights=(1,0));s=replace(s,success_criteria=(predicate('c1'),predicate('c2',True)))
        r=report(s,values=(True,False))
        self.assertEqual(r.point_score,100)
        self.assertFalse(r.target_achieved)
        self.assertFalse(r.full_completion)

    def test_sufficient_target_does_not_automatically_require_maximum(self):
        s=stage(gate=False,required_level=30,weights=(.3,.7));r=report(s,values=(True,False))
        self.assertEqual(r.point_score,30)
        self.assertTrue(r.target_achieved)
        self.assertFalse(r.full_completion)
        self.assertEqual(e.next_requirements(s,r)['needs'],[])

    def test_stage_completion_cannot_be_claimed_as_life_or_ability_success(self):
        r=report(stage())
        self.assertTrue(r.full_completion)
        self.assertFalse(r.claims_success_probability)
        self.assertFalse(r.claims_user_capability)
        self.assertFalse(r.claims_overall_goal_achievement)


class HistoryAndPlan(unittest.TestCase):
    def test_different_stage_or_redefined_target_not_comparable(self):
        a=stage();b=stage('B')
        with self.assertRaises(ValueError): e.compare_stage_reports(report(a),report(b))
        with self.assertRaises(ValueError): e.compare_stage_reports(report(a),report(replace(a,required_level=30)))

    def test_revising_stage_retains_old_spec_and_report(self):
        s=stage();journal=e.StageLedger();journal.append_spec(s)
        old=journal.record_current((observation(s,'c1',False),observation(s,'c2',False),observation(s,'permission')),as_of='2026-11-25')
        new=replace(s,spec_version=2,required_level=30)
        journal.append_spec(new,previous_digest=s.frame)
        self.assertEqual(journal.specs[0],s)
        self.assertEqual(journal.reports[0],old)
        self.assertFalse(old.target_achieved)
        with self.assertRaises(ValueError):
            journal.record_current((observation(s,'c1'),),as_of='2026-11-25')

    def test_revision_must_reference_latest_exact_contract(self):
        s=stage();journal=e.StageLedger();journal.append_spec(s)
        with self.assertRaises(ValueError): journal.append_spec(replace(s,spec_version=2),previous_digest='wrong')
        with self.assertRaises(ValueError): journal.append_spec(replace(s,spec_version=3),previous_digest=s.frame)

    def make_plan(self):
        a,b=stage('A'),stage('B')
        plan=e.PlanSpec('G','P',1,e.BudgetNode('plan',1,children=(e.BudgetNode('an',.3,'A'),e.BudgetNode('bn',.7,'B'))),
                        (('A',a.frame),('B',b.frame)))
        return a,b,plan

    def test_small_stage_100_can_coexist_with_plan_progress_30(self):
        a,b,plan=self.make_plan();result=e.evaluate_plan(plan,(report(a),report(b,values=(False,False))))
        self.assertEqual(report(a).point_score,100)
        self.assertEqual(result['point_progress'],30)
        self.assertFalse(result['claims_real_world_goal_outcome'])

    def test_repeating_stage_does_not_accumulate_progress(self):
        a,b,plan=self.make_plan()
        with self.assertRaises(ValueError): e.evaluate_plan(plan,(report(a),report(a)))

    def test_plan_rejects_unregistered_stage_version(self):
        a,b,plan=self.make_plan()
        with self.assertRaises(ValueError): e.evaluate_plan(plan,(report(replace(a,spec_version=2)),))
        with self.assertRaises(ValueError):
            e.evaluate_plan(plan,(replace(report(a),as_of='2026-11-26'),),as_of='2026-11-25')
        with self.assertRaises(ValueError):
            e.evaluate_plan(plan,(report(a),replace(report(b),as_of='2026-11-24')))

    def test_unknown_plan_milestone_stays_interval_not_success_probability(self):
        a,b,plan=self.make_plan();result=e.evaluate_plan(plan,(report(a),))
        self.assertEqual((result['lower_bound'],result['upper_bound'],result['point_progress']),(30,100,None))
        self.assertFalse(result['claims_success_probability'])
        self.assertFalse(result['all_budgeted_targets_achieved'])


class GapClosure(unittest.TestCase):
    def test_raw_30_reaches_local_20_to_30_gap_100(self):
        r=e.gap_closure(baseline=20,current=30,target=30,scale='ratio',direction='increase')
        self.assertEqual(r['gap_closure'],100)
        self.assertEqual(r['current'],30)
        self.assertFalse(r['claims_stage_completion'])

    def test_decreasing_goal_uses_correct_direction(self):
        r=e.gap_closure(baseline=40,current=30,target=20,scale='interval',direction='decrease')
        self.assertEqual(r['gap_closure'],50)

    def test_gap_requires_interpretable_scale_and_known_values(self):
        with self.assertRaises(ValueError):
            e.gap_closure(baseline=25,current=50,target=75,scale='ordinal',direction='increase')

        r=e.gap_closure(baseline=20,current=None,target=30,scale='ratio',direction='increase')
        self.assertIsNone(r['gap_closure'])
        self.assertIsNone(r['target_satisfied'])

    def test_zero_initial_gap_is_not_divided_or_called_new_improvement(self):
        good=e.gap_closure(baseline=30,current=30,target=30,scale='ratio',direction='increase')
        worse=e.gap_closure(baseline=30,current=20,target=30,scale='ratio',direction='increase')
        self.assertEqual(good['status'],'already_sufficient_at_baseline')
        self.assertIsNone(good['gap_closure'])
        self.assertFalse(worse['target_satisfied'])

    def test_clipping_keeps_raw_overshoot_and_rejects_boolean(self):
        r=e.gap_closure(baseline=20,current=45,target=30,scale='ratio',direction='increase')
        self.assertEqual(r['gap_closure'],100)
        self.assertEqual(r['current'],45)
        with self.assertRaises(ValueError):
            e.gap_closure(baseline=20,current=True,target=30,scale='ratio',direction='increase')


if __name__=='__main__':
    unittest.main(verbosity=2)
