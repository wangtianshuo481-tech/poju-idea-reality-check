import unittest,json
from pathlib import Path
from query_gap_sources import select
class GapSourceSelection(unittest.TestCase):
    @classmethod
    def setUpClass(cls):cls.data=json.loads((Path(__file__).resolve().parents[1]/'references/gap-evidence-index.json').read_text())
    def test_all_gap_links_exist(self):
        gaps=['C01','C02',*[f'B{i:02}' for i in range(1,9)],*[f'D{i:02}' for i in range(1,5)]]
        for g in gaps:
            out=select(self.data,g,limit=3);self.assertGreater(out['count'],0)
            self.assertTrue(all(g in r['gaps'] for r in out['sources']))
    def test_blocked_license_is_not_enabled_by_lookup(self):
        r=select(self.data,ids=['G01'],limit=1)['sources'][0]
        self.assertEqual(r['permitted_role_in_this_skill'],'comparison_only_not_copied')
    def test_candidate_is_not_full_text(self):
        r=select(self.data,ids=['E21'],limit=1)['sources'][0]
        self.assertEqual(r['permitted_role_in_this_skill'],'discovery_only');self.assertIn('403',r['reading_scope'])
    def test_unknown_does_not_invent_source(self):
        with self.assertRaises(ValueError):select(self.data,ids=['imaginary-source'])
    def test_invalid_limit(self):
        for x in [0,-1,False]:
            with self.assertRaises(ValueError):select(self.data,limit=x)
if __name__=='__main__':unittest.main()
