import copy,json,unittest
from pathlib import Path
from query_method_units import select
from validate_method_coverage import validate,load_owners,load_bundle_owners

class CoverageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder=Path(__file__).resolve().parents[1]
        cls.units=json.loads((cls.folder/'references/corpus-units.json').read_text())['units']
        cls.owners=load_bundle_owners(cls.folder.parent/'skill-6b009de5eb5c8191bf4e89dd682587a4/references/modules.json') # explicitly test reviewed bundle, not standalone-directory sync
    def test_real_owned_resources_match(self):self.assertEqual(validate(self.units,self.owners),[])
    def test_missing_owner_is_not_coverage(self):
        u=copy.deepcopy(self.units[:1]);u[0]['owner']='not-a-real-method'
        self.assertTrue(any('real owner missing' in e for e in validate(u,self.owners)))
    def test_resource_drift_rejected(self):
        u=copy.deepcopy(self.units[:1]);u[0]['steps']=['a different procedure']
        self.assertTrue(any('drifted' in e for e in validate(u,self.owners)))
    def test_table_only_pointer_is_not_enough(self):
        u=self.units[0];owners=dict(self.owners);main,copies=owners[u['owner']]
        owners[u['owner']]=(main.replace('(references/corpus-methods.json)',''),copies)
        self.assertTrue(any('resource pointer' in e for e in validate([u],owners)))
    def test_duplicate_unit_identity_rejected(self):
        self.assertTrue(any('duplicate ID' in e for e in validate(self.units[:1]*2,self.owners)))
    def test_unread_candidate_not_executable(self):
        self.assertEqual(select(self.units,ids=['AO12']),[])
        c=select(self.units,ids=['AO12'],include_candidates=True)[0]
        self.assertFalse(c['enabled']);self.assertIsNone(c['owner'])
    def test_fiction_cannot_be_promoted_to_empirical(self):
        u=copy.deepcopy(next(u for u in self.units if u['id']=='W01'));u['causal_status']='comparative_evidence'
        self.assertTrue(any('empirical' in e for e in validate([u],self.owners)))
    def test_unknown_identifier_does_not_return_other_methods(self):
        with self.assertRaises(ValueError):select(self.units,ids=['F999'])
    def test_owner_filter_does_not_load_entire_corpus(self):
        rows=select(self.units,owner='poju-design-shared-rules',limit=200)
        self.assertTrue(rows);self.assertLess(len(rows),len(self.units));self.assertTrue(all(u['owner']=='poju-design-shared-rules' for u in rows))
    def test_missing_feedback_branch_rejected(self):
        u=copy.deepcopy(self.units[:1]);del u[0]['branches']['unknown']
        self.assertTrue(any('feedback' in e for e in validate(u,self.owners)))
    def test_truthy_strings_are_not_validation(self):
        u=copy.deepcopy(self.units[:1]);u[0]['enabled']='true'
        self.assertTrue(any('boolean' in e for e in validate(u,self.owners)))
    def test_invalid_limits_rejected(self):
        for n in [0,201,True]:
            with self.subTest(n=n),self.assertRaises(ValueError):select(self.units,limit=n)
if __name__=='__main__':unittest.main()
