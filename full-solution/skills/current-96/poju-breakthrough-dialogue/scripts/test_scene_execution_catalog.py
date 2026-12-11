import hashlib,json,tempfile,unittest
from pathlib import Path
import poju_runtime as rt
ROOT=Path(__file__).resolve().parents[1]
BUNDLE=ROOT/'references/modules.json'
REG=json.loads((ROOT/'references/registry.json').read_text())
MOD=json.loads(BUNDLE.read_text())
REL=json.loads((ROOT/'references/scene-execution-release.json').read_text())
class CatalogChecks(unittest.TestCase):
 def setUp(self):
  self.scope=rt.Scope('fixture','case','avatar',1); self.state=rt.new_case(self.scope)
 def test_explicit_intents_select_methods_without_authorizing_effects(self):
  for intent,expected in REL['explicit_intent_routes'].items():
   result=rt.plan_turn(self.state,self.scope,'fixture',REG,execution_intent=intent)
   self.assertEqual(result['skills'],expected); self.assertIs(result['external_actions_authorized'],False)
 def test_pause_listening_and_unknown_intents_keep_boundaries(self):
  self.assertEqual(rt.plan_turn({**self.state,'status':'paused'},self.scope,'fixture',REG,execution_intent='outreach')['skills'],[])
  with self.assertRaises(ValueError):rt.plan_turn({**self.state,'mode':'listen'},self.scope,'fixture',REG,execution_intent='outreach')
  with self.assertRaises(ValueError):rt.plan_turn(self.state,self.scope,'fixture',REG,execution_intent='unknown')
 def test_twenty_canonical_operations_load_in_actual_personal_checkout(self):
  names=[x['name'] for x in REL['canonical_method_upgrades']]; self.assertEqual(len(names),20)
  for n in range(0,len(names),3):
   got=rt.load_selected_skills(REG,ROOT.parent,names[n:n+3],BUNDLE,personal_checkout=True)
   self.assertTrue(all('references/real-world-operation.md' in x['instructions'] for x in got))
  for x in REL['canonical_method_upgrades']:
   got=rt.read_method_resource(BUNDLE,x['name'],'references/real-world-operation.md')
   self.assertEqual(hashlib.sha256(got['text'].encode()).hexdigest(),x['operation_sha256'])
 def test_restored_two_and_all_execution_methods_are_loadable_with_resources(self):
  names=REL['restored_missing_method_names']+[x['name'] for x in REG if x.get('kind')=='project_execution_method']
  self.assertEqual(len(names),13)
  for name in names:
   self.assertEqual(rt.load_selected_skills(REG,ROOT.parent,[name],BUNDLE,personal_checkout=True)[0]['name'],name)
   self.assertTrue(MOD[name]['resources'])
 def test_portable_loader_still_rejects_changed_and_duplicate_copies(self):
  name='poju-run-outreach-conversations'
  copies=[p for p in ROOT.parent.glob('skill-*/SKILL.md') if ('name: '+name+'\n') in p.read_text()]
  self.assertEqual(len(copies),1); body=copies[0].read_text()
  self.assertEqual(hashlib.sha256(body.encode()).hexdigest(),next(x for x in REG if x['name']==name)['standalone_main_sha256'])
  with tempfile.TemporaryDirectory() as temp:
   root=Path(temp); (root/'copy').mkdir(); file=root/'copy/SKILL.md'; file.write_text(body)
   self.assertEqual(rt.load_selected_skills(REG,root,[name],BUNDLE)[0]['name'],name)
   file.write_text(body+'\nChanged fixture\n')
   with self.assertRaises(ValueError):rt.load_selected_skills(REG,root,[name],BUNDLE)
   file.write_text(body); (root/'duplicate').mkdir(); (root/'duplicate/SKILL.md').write_text(body)
   with self.assertRaises(ValueError):rt.load_selected_skills(REG,root,[name],BUNDLE)
 def test_all_119_bundled_main_and_resource_hashes_match(self):
  self.assertEqual(len(MOD),119); self.assertEqual(len(REG),119)
  self.assertEqual(MOD['poju-breakthrough-dialogue']['resources']['references/registry.json']['text'],(ROOT/'references/registry.json').read_text())
  phases=json.loads((ROOT/'references/phases.json').read_text())
  self.assertEqual(len([n for group in phases.values() for n in group]),119)
  self.assertEqual(set(n for group in phases.values() for n in group),set(MOD))
  names=[x['name'] for x in REG]
  with tempfile.TemporaryDirectory() as temp:
   for n in range(0,len(names),3):
    got=rt.load_selected_skills(REG,temp,names[n:n+3],BUNDLE)
    self.assertEqual([x['name'] for x in got],names[n:n+3])
  for name,mod in MOD.items():
   for ref,item in mod['resources'].items():
    self.assertEqual(hashlib.sha256(item['text'].encode()).hexdigest(),item['sha256'],(name,ref))
if __name__=='__main__':unittest.main(verbosity=2)
