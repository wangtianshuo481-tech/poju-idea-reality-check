import hashlib,json
from pathlib import Path
import unittest

class CatalogIntegrity(unittest.TestCase):
    def test_catalog_identity_counts_and_source_hashes(self):
        root=Path(__file__).resolve().parents[1]
        rows=json.loads((root/'references/registry.json').read_text())
        modules=json.loads((root/'references/modules.json').read_text())
        self.assertEqual(len(rows),106);self.assertEqual(len(modules),106)
        self.assertEqual(sum(r['independent_copy'] for r in rows),84)
        self.assertEqual(sum(not r['independent_copy'] for r in rows),22)
        self.assertEqual({r['name'] for r in rows},set(modules))
        for row in rows:
            module=modules[row['name']]
            self.assertEqual(hashlib.sha256(module['instructions'].encode()).hexdigest(),row['skill_sha256'])
            for resource in module['resources'].values():
                self.assertEqual(hashlib.sha256(resource['text'].encode()).hexdigest(),resource['sha256'])
    def test_current_focus_entries_and_single_resource_identity(self):
        root=Path(__file__).resolve().parents[1]
        rows=json.loads((root/'references/registry.json').read_text())
        by_name={r['name']:r for r in rows}
        for name in ['poju-restore-working-order','poju-build-active-options','poju-prevent-decision-errors','poju-restore-action-capacity','poju-explore-possible-selves']:
            self.assertTrue(by_name[name]['independent_copy'])
            self.assertTrue(by_name[name]['keywords'])
        self.assertEqual(sum(len(v) for v in json.loads((root/'references/phases.json').read_text()).values()),106)

    def test_embedded_fixed_code_matches_live_source(self):
        root=Path(__file__).resolve().parents[1];parents=root.parent
        modules=json.loads((root/'references/modules.json').read_text())
        pairs=[('poju-contract-stage-goals','skill-6b06bee465e48191abc0dc767edabc24','scripts/stage_engine.py'),
               ('poju-orchestrate-skill-system','skill-6b06d00bcfc88191b13ee186d399fdaf','scripts/poju_store.py'),
               ('poju-breakthrough-dialogue',root.name,'scripts/poju_runtime.py'),
               ('poju-replay-decisions','skill-6b07036764c08191a8b6c742b1349e42','scripts/temporal_replay.py')]
        for name,folder,resource in pairs:
            self.assertEqual(modules[name]['resources'][resource]['text'],(parents/folder/resource).read_text())

if __name__=='__main__':unittest.main()
