"""Offline regression tests; all identities, goals and observations are synthetic."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from goal_pack_store import GoalPackStore, Conflict, validate_pack, encode


class GoalPackTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / 'private.sqlite'
        self.store = GoalPackStore(self.path)
        self.pack = json.loads((Path(__file__).resolve().parents[1] / 'references' / 'goal-pack-example.json').read_text())
        self.owner, self.space = 'demo-user-a', 'personal-demo'

    def tearDown(self):
        self.store.close()
        self.tmp.cleanup()

    def save(self, pack=None, **kwargs):
        return self.store.save(self.owner, self.space, pack or self.pack, **kwargs)

    def search(self, **kwargs):
        return self.store.search(self.owner, self.space, ['获客'], '2026-12-03', **kwargs)

    def test_save_then_reopen(self):
        self.save()
        self.store.close()
        self.store = GoalPackStore(self.path)
        self.assertEqual(len(self.search()), 3)
        self.assertEqual(self.store.manifest(self.owner, self.space, self.pack['pack_id'])['context_refs'], self.pack['context_refs'])

    def test_retry_is_idempotent(self):
        self.save()
        result = self.save()
        self.assertTrue(result['idempotent'])
        self.assertEqual(result['version'], 1)
        self.assertEqual(self.store.db.execute('SELECT COUNT(*) FROM method_versions').fetchone()[0], 3)
        self.assertEqual(self.store.db.execute('SELECT COUNT(*) FROM pack_versions').fetchone()[0], 1)

    def test_new_goal_reuses_method_versions(self):
        self.save()
        p = copy.deepcopy(self.pack)
        p['pack_id'] = 'second-goal'
        p['goal'] = '另一个获客任务，不继承原产品事实'
        p['context_refs'] = [{'ref': 'synthetic-new-goal', 'revision': 'demo-2'}]
        self.save(p)
        self.assertEqual(self.store.db.execute('SELECT COUNT(*) FROM method_versions').fetchone()[0], 3)
        self.assertTrue(all(x['version'] == 1 for x in self.store.manifest(self.owner, self.space, 'second-goal')['method_refs']))

    def test_method_edit_is_versioned(self):
        self.save()
        p = copy.deepcopy(self.pack)
        p['methods'][0]['steps'][0]['instruction'] += ' 同时保留适用条件。'
        result = self.save(p, expected_version=1, expected_methods={'growth-evidence': 1})
        self.assertEqual(result['version'], 2)
        self.assertEqual(self.store.db.execute('SELECT COUNT(*) FROM method_versions WHERE method_key=?', ('growth-evidence',)).fetchone()[0], 2)
        with self.assertRaises(Conflict):
            self.store.load(self.owner, self.space, 'growth-evidence', 1, '2026-12-03')
        self.assertEqual(self.store.load(self.owner, self.space, 'growth-evidence', 2, '2026-12-03')['method'], p['methods'][0])

    def test_stale_pack_does_not_overwrite(self):
        self.save()
        p = copy.deepcopy(self.pack); p['goal'] = '新目标'
        with self.assertRaises(Conflict):
            self.save(p, expected_version=0)
        self.assertEqual(self.store.manifest(self.owner, self.space, p['pack_id'])['goal'], self.pack['goal'])

    def test_conflict_rolls_back_all_methods(self):
        self.save()
        p = copy.deepcopy(self.pack)
        p['methods'][0]['summary'] += ' 第一项改变。'
        p['methods'][1]['summary'] += ' 第二项改变。'
        with self.assertRaises(Conflict):
            self.save(p, expected_version=1, expected_methods={'growth-evidence': 1})
        self.assertEqual(self.store.db.execute('SELECT COUNT(*) FROM method_versions').fetchone()[0], 3)
        self.assertEqual(self.store.load(self.owner, self.space, 'growth-evidence', 1, '2026-12-03')['method']['summary'], self.pack['methods'][0]['summary'])

    def test_owner_and_space_are_separate_partitions(self):
        self.save()
        for owner, space in [('demo-user-b', self.space), (self.owner, 'team-demo')]:
            self.assertEqual(self.store.search(owner, space, ['获客'], '2026-12-03'), [])
            with self.assertRaises(KeyError):
                self.store.load(owner, space, 'growth-evidence', 1, '2026-12-03')
            with self.assertRaises(KeyError):
                self.store.manifest(owner, space, self.pack['pack_id'])

    def test_retirement_prevents_recall_and_load(self):
        self.save()
        self.store.set_retired(self.owner, self.space, 'growth-evidence')
        self.assertNotIn('growth-evidence', [x['method_key'] for x in self.search()])
        with self.assertRaises(KeyError):
            self.store.load(self.owner, self.space, 'growth-evidence', 1, '2026-12-03')

    def test_update_does_not_silently_restore_retired_method(self):
        self.save()
        self.store.set_retired(self.owner, self.space, 'growth-evidence')
        p = copy.deepcopy(self.pack); p['methods'][0]['summary'] += ' 已有修订。'
        self.save(p, expected_version=1, expected_methods={'growth-evidence': 1})
        self.assertNotIn('growth-evidence', [x['method_key'] for x in self.search()])
        self.store.set_retired(self.owner, self.space, 'growth-evidence', False)
        self.assertIn('growth-evidence', [x['method_key'] for x in self.search()])

    def test_source_freshness_and_unread_are_not_silently_trusted(self):
        p = copy.deepcopy(self.pack)
        e = p['methods'][0]['evidence'][0]
        e.update(volatility='dynamic', read_status='snippet', reuse_basis='unknown', review_after='2026-12-02')
        self.save(p)
        flags = self.store.load(self.owner, self.space, 'growth-evidence', 1, '2026-12-03')['source_checks']
        for flag in ['recheck_dynamic_source:scope-input', 'source_review_due:scope-input', 'source_not_read:scope-input', 'reuse_basis_unresolved:scope-input']:
            self.assertIn(flag, flags)

    def test_missing_tool_flags_without_execution(self):
        self.save()
        result = self.search(available_tools=[])
        self.assertTrue(all('missing_tool:web-search' in x['source_checks'] for x in result))
        self.assertTrue(all(x['executed'] is False for x in result))

    def test_index_does_not_return_method_body_or_context(self):
        self.save()
        result = self.search()
        self.assertTrue(all('steps' not in x and 'evidence' not in x and 'context_refs' not in x and 'method' not in x for x in result))
        p = self.store.manifest(self.owner, self.space, self.pack['pack_id'])
        self.assertNotIn('methods', p)
        self.assertEqual(len(p['method_refs']), 3)

    def test_feedback_preserves_method_and_proof_level(self):
        self.save()
        before = self.store.load(self.owner, self.space, 'growth-evidence', 1, '2026-12-03')
        r = self.store.observe(self.owner, self.space, 'growth-evidence', 1, 'user_report', 'success', '合成用户报告本次有帮助')
        self.assertFalse(r['method_promoted'])
        self.assertFalse(r['external_action_triggered'])
        self.assertEqual(self.store.load(self.owner, self.space, 'growth-evidence', 1, '2026-12-03'), before)

    def test_unknown_source_and_permission_fields_rejected(self):
        p = copy.deepcopy(self.pack)
        p['methods'][0]['steps'][0]['source_ids'] = ['nonexistent']
        with self.assertRaises(ValueError):
            self.save(p)
        p = copy.deepcopy(self.pack); p['execute_after_save'] = True
        with self.assertRaises(ValueError):
            self.save(p)
        self.assertEqual(self.store.db.execute('SELECT COUNT(*) FROM pack_heads').fetchone()[0], 0)

    def test_candidate_gap_can_be_saved_without_fake_method(self):
        p = copy.deepcopy(self.pack); p['methods'] = []
        p['capabilities'] = [{'key': 'unresolved', 'goal_need': '需要尚未取得的材料', 'method_key': None, 'status': 'needs_evidence'}]
        self.save(p)
        self.assertEqual(self.search(), [])
        p['capabilities'][0]['status'] = 'ready_to_try'
        with self.assertRaises(ValueError):
            validate_pack(p)

    def test_metadata_first_is_smaller_on_synthetic_library(self):
        p = copy.deepcopy(self.pack); base = p['methods'][0]
        p['methods'] = []; p['capabilities'] = []
        for i in range(40):
            m = copy.deepcopy(base); m['method_key'] = 'method-' + str(i)
            m['tags'] = ['exact-lookup-' + str(i) + '-only']
            p['methods'].append(m)
            p['capabilities'].append({'key': 'cap-' + str(i), 'goal_need': '合成方法', 'method_key': m['method_key'], 'status': 'ready_to_try'})
        self.save(p)
        hits = self.store.search(self.owner, self.space, ['exact-lookup-17-only'], '2026-12-03')
        self.assertEqual(len(hits), 1)
        loaded = self.store.load(self.owner, self.space, 'method-17', 1, '2026-12-03')
        self.assertLess(len(encode(hits)) + len(encode(loaded)), len(encode(p['methods'])))

    def test_cli_survives_distinct_processes(self):
        source = Path(self.tmp.name) / 'example.json'
        source.write_text(json.dumps(self.pack, ensure_ascii=False))
        script = str(Path(__file__).with_name('goal_pack_store.py'))
        common = [sys.executable, script, '--db', str(self.path), '--owner', self.owner, '--space', self.space]
        a = subprocess.run(common + ['save', '--input', str(source)], check=True, capture_output=True, text=True)
        b = subprocess.run(common + ['search', '--term', '获客', '--as-of', '2026-12-03'], check=True, capture_output=True, text=True)
        self.assertEqual(json.loads(a.stdout)['version'], 1)
        self.assertEqual(len(json.loads(b.stdout)), 3)

    def test_invalid_version_and_date_types_are_rejected(self):
        with self.assertRaises(ValueError):
            self.save(expected_methods={'growth-evidence': True})
        p = copy.deepcopy(self.pack)
        p['methods'][0]['evidence'][0]['checked_at'] = 20261203
        with self.assertRaises(ValueError):
            self.save(p)
        self.save()
        with self.assertRaises(ValueError):
            self.store.load(self.owner, self.space, 'growth-evidence', True, '2026-12-03')


if __name__ == '__main__':
    unittest.main(verbosity=2)
