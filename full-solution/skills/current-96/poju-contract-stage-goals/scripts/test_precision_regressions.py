import dataclasses
import unittest
import stage_engine as e


class PositiveUnknownBudget(unittest.TestCase):
    def test_small_positive_unknown_criterion_cannot_round_into_full_completion(self):
        request=e.synthetic_demo()['stage_requests'][0]
        spec=e.stage_from_dict(request['spec'])
        prototype=spec.success_criteria[0]
        spec=dataclasses.replace(spec,
            success_criteria=(dataclasses.replace(prototype,predicate_id='known',required=False),
                              dataclasses.replace(prototype,predicate_id='unknown',required=False)),
            budget=e.BudgetNode('root',1,children=(e.BudgetNode('known-node',1-1e-13,'known'),
                                                  e.BudgetNode('unknown-node',1e-13,'unknown'))))
        observations=tuple(e.observation_from_dict(x) for x in request['observations'] if x['predicate_id']!='done')
        observations+=(e.Observation(spec.goal_id,spec.stage_id,1,1,spec.window_id,'known','observed',True,
                                    '2026-11-20','2026-11-20',('SYNTHETIC-KNOWN',)),)
        report=e.evaluate_stage(spec,observations,as_of=request['as_of'])
        self.assertIsNone(report.point_score)
        self.assertIsNone(report.target_achieved)
        self.assertIsNone(report.full_completion)

    def test_small_positive_unknown_stage_cannot_become_certain_plan_point(self):
        demo=e.synthetic_demo()
        stages=[e.stage_from_dict(x['spec']) for x in demo['stage_requests'][:2]]
        first=e.evaluate_stage(stages[0],tuple(e.observation_from_dict(x) for x in demo['stage_requests'][0]['observations']),as_of='2026-11-25')
        plan=e.PlanSpec('SYNTHETIC-GOAL','SMALL-UNKNOWN-PLAN',1,
                       e.BudgetNode('plan',1,children=(e.BudgetNode('first',1-1e-13,stages[0].stage_id),
                                                     e.BudgetNode('second',1e-13,stages[1].stage_id))),
                       tuple((s.stage_id,s.frame) for s in stages))
        result=e.evaluate_plan(plan,(first,),as_of='2026-11-25')
        self.assertIsNone(result['point_progress'])
        self.assertFalse(result['all_budgeted_targets_achieved'])


if __name__=='__main__':
    unittest.main()
