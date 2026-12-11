import hashlib,json,unittest
from pathlib import Path
import poju_runtime as rt
ROOT=Path(__file__).resolve().parents[1];BUNDLE=ROOT/'references/modules.json'
REG=json.loads((ROOT/'references/registry.json').read_text());MOD=json.loads(BUNDLE.read_text());REL=json.loads((ROOT/'references/research-expansion-release.json').read_text())
class ExpandedChecks(unittest.TestCase):
 def setUp(self):self.scope=rt.Scope('fixture','case','avatar',1);self.state=rt.new_case(self.scope)
 def test_new_explicit_routes_preserve_control(self):
  for intent,names in REL['explicit_intent_routes'].items():
   p=rt.plan_turn(self.state,self.scope,'fixture',REG,execution_intent=intent);self.assertEqual(p['skills'],names);self.assertIs(p['external_actions_authorized'],False)
   self.assertEqual(rt.plan_turn({**self.state,'status':'paused'},self.scope,'fixture',REG,execution_intent=intent)['skills'],[])
   with self.assertRaises(ValueError):rt.plan_turn({**self.state,'mode':'listen'},self.scope,'fixture',REG,execution_intent=intent)
 def test_thirty_canonical_operations_and_sources_load(self):
  self.assertEqual(len(REL['canonical_method_upgrades']),30)
  for x in REL['canonical_method_upgrades']:
   got=rt.load_selected_skills(REG,ROOT.parent,[x['name']],BUNDLE,personal_checkout=True);self.assertTrue(got[0]['instructions'].startswith(MOD[x['name']]['instructions']))
   op=rt.read_method_resource(BUNDLE,x['name'],x['resource']);self.assertEqual(hashlib.sha256(op['text'].encode()).hexdigest(),x['operation_sha256'])
   refs=json.loads(rt.read_method_resource(BUNDLE,x['name'],'references/expansion-sources.json')['text']);self.assertEqual({r['id'] for r in refs},set(x['source_ids']))
 def test_current_index_is_embedded_with_role_corrections(self):
  name='poju-operate-real-world-scenarios'
  refs=json.loads(rt.read_method_resource(BUNDLE,name,'references/research-expansion-sources.json')['text']);self.assertEqual(len(refs),187);by={x['id']:x for x in refs};self.assertEqual(by['SOC032']['evidence_role'],'discovery_only')
  self.assertEqual(len(json.loads(rt.read_method_resource(BUNDLE,name,'references/research-expansion-scenarios.json')['text'])),95)
  self.assertEqual(len(json.loads(rt.read_method_resource(BUNDLE,name,'references/adapter-contracts.json')['text'])['operations']),36)
 def test_self_runtime_and_indices_are_current(self):
  me=MOD['poju-breakthrough-dialogue']['resources']
  for path in ['scripts/poju_runtime.py','references/registry.json','references/phases.json','references/research-expansion-release.json']:
   self.assertEqual(me[path]['text'],(ROOT/path).read_text())
  self.assertEqual(len(MOD),119)
if __name__=='__main__':unittest.main(verbosity=2)
