"""Local reference-host behavior; synthetic callbacks, no network or real users."""
import json
from pathlib import Path
import tempfile
import unittest

from companion_flow import execute_step, load_method
from poju_store import Store, Context, Conflict

CATALOG = Path(__file__).resolve().parents[2] / 'skill-6b009de5eb5c8191bf4e89dd682587a4'


class CompanionExecution(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self.temp.name) / 'case.sqlite')
        self.store = Store(self.db_path)
        self.controller = Context('synthetic-user', 'portfolio', 'controller')
        self.agent = Context('synthetic-user', 'portfolio', 'breakthrough')
        self.store.create_case(self.controller)
        self.store.put_fact(self.controller, 'goal', {'text': 'prepare an internship inquiry'}, 1)
        self.revision = self.store.revision(self.controller)
        self.store.grant(self.controller, 'g1', 'breakthrough', 'prepare draft', ['goal'], self.revision)
        self.store.set_budget(self.controller, 'today', 'model_units', 100)
        self.calls = 0

    def tearDown(self):
        self.store.close()
        self.temp.cleanup()

    def adapter(self, payload):
        self.calls += 1
        self.assertTrue(payload['loaded_method']['load_receipt']['body_loaded'])
        return {'body': {'draft': '您好，请问作品集接受什么格式？'},
                'actual_units': 6, 'receipt_ref': 'synthetic-adapter:' + str(self.calls)}

    def run_step(self, **overrides):
        args = dict(catalog_root=CATALOG, method_name='poju-deliver-next-step',
                    grant_id='g1', operation_id='draft1', idempotency_key='draft1-attempt',
                    effect_id='portfolio-inquiry-draft-v1', expected_revision=self.revision,
                    artifact_id='inquiry-v1', artifact_kind='delivery', window='today',
                    budget_resource='model_units', reserved_units=10, adapter=self.adapter,
                    review=lambda *unused: True, execution_layer='synthetic_validation')
        args.update(overrides)
        return execute_step(self.store, self.agent, **args)

    def test_no_adapter_does_not_execute(self):
        result = self.run_step(adapter=None)
        self.assertEqual(result['adapter_calls_performed'], 0)
        self.assertEqual(self.calls, 0)
        self.assertEqual(self.store.budget_used(self.controller, 'today', 'model_units'), 0)

    def test_real_local_callback_creates_accepted_artifact_and_settles(self):
        result = self.run_step()
        self.assertEqual(result['status'], 'artifact_accepted')
        self.assertEqual(result['execution_layer'], 'synthetic_validation')
        self.assertEqual(self.store.artifact(self.controller, 'inquiry-v1')['state'], 'current')
        self.assertEqual(self.store.run(self.controller, 'draft1')['state'], 'succeeded')
        self.assertEqual(self.store.budget_used(self.controller, 'today', 'model_units'), 6)
        self.assertFalse(result['external_delivery_performed'])

    def test_success_is_reused_after_database_reopen(self):
        self.run_step()
        self.store.close()
        self.store = Store(self.db_path)
        result = self.run_step()
        self.assertEqual(result['adapter_calls_performed'], 0)
        self.assertEqual(result['artifact_refs'], ['inquiry-v1'])
        self.assertEqual(self.calls, 1)

    def test_pending_semantic_review_is_durable_and_not_reexecuted(self):
        result = self.run_step(review=lambda *unused: False)
        self.assertEqual(result['status'], 'awaiting_review')
        self.assertEqual(self.store.artifact(self.controller, 'inquiry-v1')['state'], 'proposed')
        self.store.close()
        self.store = Store(self.db_path)
        replay = self.run_step(review=lambda *unused: False)
        self.assertEqual(replay['adapter_calls_performed'], 0)
        self.assertEqual(replay['run_state'], 'awaiting_review')
        self.store.adopt(self.controller, 'inquiry-v1')
        self.store.finish_run(self.controller, 'draft1', {'artifact_ids': ['inquiry-v1']})
        self.assertEqual(self.store.run(self.controller, 'draft1')['state'], 'succeeded')

    def test_pending_same_effect_cannot_be_reissued_under_another_id(self):
        self.run_step(review=lambda *unused: False)
        with self.assertRaises(Conflict):
            self.run_step(operation_id='draft2', idempotency_key='different-attempt', artifact_id='inquiry-v2')
        self.assertEqual(self.calls, 1)

    def test_timeout_is_unknown_and_preserves_reserved_budget(self):
        def timeout(payload):
            self.calls += 1
            raise TimeoutError('synthetic transport timeout')
        result = self.run_step(adapter=timeout)
        self.assertEqual(result['status'], 'needs_reconciliation')
        self.assertEqual(self.store.run(self.controller, 'draft1')['state'], 'unknown')
        self.assertEqual(self.store.budget_used(self.controller, 'today', 'model_units'), 10)
        self.assertEqual(self.run_step(adapter=timeout)['adapter_calls_performed'], 0)
        self.assertEqual(self.calls, 1)

    def test_changed_goal_during_adapter_keeps_late_work_without_adoption(self):
        def changed(payload):
            response = self.adapter(payload)
            self.store.put_fact(self.controller, 'goal', {'text': 'keep startup paused; only inquire'}, self.revision)
            return response
        result = self.run_step(adapter=changed)
        self.assertEqual(result['status'], 'late_proposal')
        self.assertEqual(self.store.run(self.controller, 'draft1')['state'], 'late_result')
        self.store.close()
        self.store = Store(self.db_path)
        draft = self.store.artifact(self.controller, 'inquiry-v1')
        self.assertEqual(draft['state'], 'stale')
        self.assertIn('draft', draft['body']['content'])
        self.assertEqual(self.store.user_view(self.controller)['已保留成果'], [])

    def test_pause_during_adapter_is_not_implicitly_resumed(self):
        def paused(payload):
            response = self.adapter(payload)
            self.store.pause(self.controller)
            return response
        result = self.run_step(adapter=paused)
        self.assertEqual(result['status'], 'late_proposal')
        self.assertEqual(self.store.case_row(self.controller)['state'], 'paused')
        self.assertEqual(self.store.artifact(self.controller, 'inquiry-v1')['state'], 'stale')

    def test_context_change_during_review_cannot_overwrite_new_target(self):
        def review(*unused):
            self.store.put_fact(self.controller, 'goal', {'text': 'new target'}, self.revision)
            return True
        result = self.run_step(review=review)
        self.assertEqual(result['status'], 'late_proposal')
        self.assertEqual(self.store.artifact(self.controller, 'inquiry-v1')['state'], 'stale')

    def test_reported_overrun_is_not_erased_and_blocks_more_work(self):
        def expensive(payload):
            response = self.adapter(payload)
            response['actual_units'] = 120
            return response
        result = self.run_step(adapter=expensive)
        self.assertTrue(result['budget_settlement']['overrun'])
        self.assertEqual(result['budget_settlement']['remaining'], -20)
        with self.assertRaises(Conflict):
            self.run_step(operation_id='other', idempotency_key='other', effect_id='other', artifact_id='other')
        self.assertEqual(self.calls, 1)

    def test_model_body_does_not_acquire_fact_or_external_write_access(self):
        def claims(payload):
            response = self.adapter(payload)
            response['body'].update(goal='replace goal', sent=True, approved=True)
            return response
        self.run_step(adapter=claims)
        self.assertEqual(self.store.user_view(self.controller)['目标']['text'], 'prepare an internship inquiry')
        self.assertFalse(self.store.artifact(self.controller, 'inquiry-v1')['body']['business_result_state'] == 'external_success')

    def test_catalog_methods_and_selected_resources_are_loadable(self):
        rows = json.loads((CATALOG / 'references/registry.json').read_text())
        self.assertEqual(len(rows), 106)
        for row in rows:
            with self.subTest(name=row['name']):
                loaded = load_method(CATALOG, row['name'], allow_developer=row.get('audience') == 'developer')
                self.assertEqual(loaded['load_receipt']['main_sha256'], row['skill_sha256'])
        self.assertEqual(load_method(CATALOG, 'poju-breakthrough-dialogue',
                                    ['references/companion-method-contracts.json'])['load_receipt']['body_loaded'], True)


if __name__ == '__main__':
    unittest.main()
