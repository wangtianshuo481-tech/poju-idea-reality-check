import copy
import unittest
from explain_progress import explain

BASE={"stage_id":"s1","stage_title":"完成申请材料", "report_context_revision":1,
      "current_context_revision":1,"stage_version":1,"contract_confirmed":True,
      "stage_target_achieved":False,"all_budgeted_work_complete":False,
      "work_progress_percent":60,"parent_plan_progress_percent":None,
      "hard_gates_status":"passed","required_items_status":"passed", "critical_unknown_count":0}

class ExplanationIntegrity(unittest.TestCase):
    def report(self, **kwargs):
        data=copy.deepcopy(BASE);data.update(kwargs);return data
    def test_false_completion_does_not_become_done_text(self):
        r=explain(self.report(work_progress_percent=100))
        self.assertFalse(r['ready_to_explain_score']);self.assertFalse(r['score_displayed'])
        self.assertEqual(r['dispatch_return']['mode'],'reconcile_work_progress')
    def test_unknown_completion_does_not_become_done_text(self):
        r=explain(self.report(work_progress_percent=100,all_budgeted_work_complete=None))
        self.assertFalse(r['ready_to_explain_score'])
    def test_full_work_can_still_have_unmet_external_result(self):
        r=explain(self.report(work_progress_percent=100,all_budgeted_work_complete=True,
                             hard_gates_status='unknown',critical_unknown_count=1))
        self.assertTrue(r['ready_to_explain_score'])
        self.assertIsNone(r['stage_target_achievement_percent'])
        self.assertIn('不能据此宣布阶段达成',r['user_message'])
    def test_enough_at_thirty_need_not_finish_maximum_work(self):
        r=explain(self.report(work_progress_percent=30,stage_target_achieved=True))
        self.assertTrue(r['ready_to_explain_score'])
        self.assertEqual(r['stage_target_achievement_percent'],100)
        self.assertEqual(r['raw_work_progress_percent'],30)
    def test_true_flag_cannot_conflict_with_partial_progress(self):
        with self.assertRaises(ValueError): explain(self.report(all_budgeted_work_complete=True))
    def test_achievement_cannot_ignore_gate(self):
        r=explain(self.report(stage_target_achieved=True,hard_gates_status='failed'))
        self.assertFalse(r['ready_to_explain_score'])
    def test_old_context_has_no_score(self):
        r=explain(self.report(current_context_revision=2))
        self.assertFalse(r['score_displayed'])
    def test_string_false_is_not_boolean(self):
        with self.assertRaises(ValueError):explain(self.report(all_budgeted_work_complete='false'))
    def test_just_below_hundred_has_explicit_unfinished_display(self):
        r=explain(self.report(work_progress_percent=99.99999999999))
        self.assertIn('接近100（未满）',r['user_message'])
    def test_no_opinion_about_unknown_work(self):
        r=explain(self.report(work_progress_percent=None,all_budgeted_work_complete=None))
        self.assertTrue(r['ready_to_explain_score'])
        self.assertNotIn('显示做完了',r['user_message'])

if __name__=='__main__':unittest.main()
