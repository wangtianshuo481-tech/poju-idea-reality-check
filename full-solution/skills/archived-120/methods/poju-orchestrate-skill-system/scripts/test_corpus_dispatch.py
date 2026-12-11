import importlib.util,json,sys,unittest
from pathlib import Path
from skill_system_runtime import plan_request,INTENTS

ROOT=Path(__file__).resolve().parents[2]
DIALOGUE=ROOT/'skill-6b009de5eb5c8191bf4e89dd682587a4'
spec=importlib.util.spec_from_file_location('poju_dialogue_dispatch_fixture',DIALOGUE/'scripts/poju_runtime.py')
dialogue=importlib.util.module_from_spec(spec);sys.modules[spec.name]=dialogue;spec.loader.exec_module(dialogue)

class CorpusDispatchTests(unittest.TestCase):
    def test_explicit_routes_match_both_reference_layers(self):
        policy=json.loads((DIALOGUE/'references/routing-policy.json').read_text())
        for name in ['historical_replay','task_transfer','shared_rules','cost_structure','expert_inquiry','companion_intervention','reconnect']:
            with self.subTest(intent=name):
                self.assertIn(name,dialogue.MODES);self.assertEqual(policy[name],INTENTS[name])
    def test_new_paths_are_real_registered_methods(self):
        rows=json.loads((DIALOGUE/'references/registry.json').read_text())
        for intent in ['historical_replay','task_transfer','shared_rules','cost_structure','expert_inquiry','companion_intervention','reconnect']:
            with self.subTest(intent=intent):
                req={'work_id':'w','scope':{'account_id':'a','case_id':'c','avatar_id':'v'},'input_versions':{'context':1},'intent':intent}
                out=plan_request(req,rows)
                self.assertEqual(out['status'],'planned');self.assertEqual(out['selected_skill_names'],INTENTS[intent])
                self.assertEqual(out['loaded_skill_names'],[])
                self.assertEqual(out['model_calls_performed'],0)
                self.assertFalse(out['external_execution_performed']);self.assertEqual(out['model_calls_performed'],0)
    def test_missing_new_owner_blocks_instead_of_silently_filtering(self):
        req={'work_id':'w','scope':{'account_id':'a','case_id':'c','avatar_id':'v'},'input_versions':{'context':1},'intent':'shared_rules'}
        self.assertEqual(plan_request(req,[])['status'],'missing_registered_capability')
    def test_pause_stays_empty(self):
        req={'work_id':'w','scope':{'account_id':'a','case_id':'c','avatar_id':'v'},'input_versions':{'context':1},'intent':'pause'}
        self.assertEqual(plan_request(req,[])['steps'],[])
if __name__=='__main__':unittest.main()
