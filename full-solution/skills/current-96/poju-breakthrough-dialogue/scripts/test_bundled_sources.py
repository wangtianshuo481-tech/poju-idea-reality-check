import copy,hashlib,json,re,types,unittest
from pathlib import Path
from query_bundled_sources import read_units,select

class CompleteSourceGraph(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.root=Path(__file__).resolve().parents[1]
  cls.bundle=cls.root/'references/modules.json'
  cls.modules=json.loads(cls.bundle.read_text());cls.units=read_units(cls.bundle)
  code=cls.modules['poju-compile-breakthrough-formulas']['resources']['scripts/validate_method_coverage.py']['text']
  cls.validator=types.ModuleType('bundled_coverage_validator');exec(compile(code,'bundled_coverage_validator','exec'),cls.validator.__dict__)
  cls.owners={n:(m['instructions'],json.loads(m['resources']['references/corpus-methods.json']['text']).get('units',[]) if 'references/corpus-methods.json' in m['resources'] else []) for n,m in cls.modules.items()}
 def test_all_enabled_units_have_exact_owner_and_pointer(self):
  self.assertEqual(self.validator.validate(self.units,self.owners),[])
 def test_missing_owner_does_not_count_as_coverage(self):
  u=copy.deepcopy(self.units[:1]);u[0]['owner']='not-present'
  self.assertTrue(self.validator.validate(u,self.owners))
 def test_wrong_owned_copy_is_rejected(self):
  u=copy.deepcopy(self.units[:1]);u[0]['steps']=['different action']
  self.assertTrue(any('drifted' in x for x in self.validator.validate(u,self.owners)))
 def test_unread_candidate_stays_out_of_operational_results(self):
  self.assertEqual(select(self.units,['AO12']),[])
  self.assertFalse(select(self.units,['AO12'],include_candidates=True)[0]['enabled'])
 def test_unknown_identifier_does_not_return_substitutes(self):
  with self.assertRaises(ValueError):select(self.units,['NO_SUCH_UNIT'])
 def test_owner_filter_returns_only_owned_subset(self):
  r=select(self.units,owner='poju-design-shared-rules',limit=200)
  self.assertTrue(r);self.assertLess(len(r),len(self.units));self.assertTrue(all(x['owner']=='poju-design-shared-rules' for x in r))
 def test_all_method_main_resource_links_resolve_in_bundle(self):
  for n,m in self.modules.items():
   for link in re.findall(r'\]\(([^)]+)\)',m['instructions']):
    if '://' in link or link.startswith('#'):continue
    self.assertIn(link,m['resources'],(n,link))
 def test_conditional_values_do_not_create_authority(self):
  self.assertTrue(all(u.get('universal_guarantee') is False for u in self.units))
  for limit in [0,201,True]:
   with self.assertRaises(ValueError):select(self.units,limit=limit)
if __name__=='__main__':unittest.main()
