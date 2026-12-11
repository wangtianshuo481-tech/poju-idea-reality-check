import unittest
from dataclasses import replace
import stage_engine as e
from test_stage_engine import stage,observation


class ExactBudgetRegression(unittest.TestCase):
    def test_positive_unknown_does_not_certify_100(self):
        for eps in [1e-13,1e-17,1e-20,1e-200]:
            with self.subTest(eps=eps):
                s=stage(weights=(1-eps,eps))
                r=e.evaluate_stage(s,(observation(s,'c1'),observation(s,'permission')),as_of='2026-11-25')
                self.assertIsNone(r.point_score);self.assertIsNone(r.target_achieved);self.assertIsNone(r.full_completion)

    def test_false_tiny_share_blocks_100(self):
        s=stage(weights=(1,1e-20))
        r=e.evaluate_stage(s,(observation(s,'c1'),observation(s,'c2',False),observation(s,'permission')),as_of='2026-11-25')
        self.assertFalse(r.target_achieved);self.assertFalse(r.full_completion)

    def test_nested_positive_share_does_not_underflow_into_zero(self):
        s=stage()
        # Each local input is representable; only their float product underflows.
        budget=e.BudgetNode('root',1,children=(e.BudgetNode('known',1,'c1'),
            e.BudgetNode('group',1e-200,children=(e.BudgetNode('unused',1,'c3'),e.BudgetNode('tiny',1e-200,'c2')))))
        s=replace(s,success_criteria=s.success_criteria+(replace(s.success_criteria[0],predicate_id='c3'),),budget=budget)
        r=e.evaluate_stage(s,(observation(s,'c1'),observation(s,'c3'),observation(s,'permission')),as_of='2026-11-25')
        self.assertGreater(e.exact_budget(budget)['c2'],0)
        self.assertIsNone(r.point_score);self.assertIsNone(r.target_achieved)

    def test_all_positive_conditions_true_still_pass(self):
        s=stage(weights=(1,1e-20))
        r=e.evaluate_stage(s,(observation(s,'c1'),observation(s,'c2'),observation(s,'permission')),as_of='2026-11-25')
        self.assertEqual(r.point_score,100);self.assertTrue(r.target_achieved)

    def test_ordinary_enough_target_does_not_require_optional_completion(self):
        s=stage(required_level=30,weights=(.3,.7))
        r=e.evaluate_stage(s,(observation(s,'c1'),observation(s,'permission')),as_of='2026-11-25')
        self.assertTrue(r.target_achieved);self.assertIsNone(r.full_completion)


if __name__=='__main__':unittest.main()
