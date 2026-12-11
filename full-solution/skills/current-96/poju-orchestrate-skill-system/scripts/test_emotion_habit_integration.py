"""Compatibility of optional business payloads, selected loading and new explicit routes."""
from copy import deepcopy
import hashlib,json
from pathlib import Path
import tempfile
import unittest
from companion_flow import load_method
from poju_store import AccessDenied,Conflict
from skill_system_runtime import plan_request,check_handoff

CATALOG=Path(__file__).resolve().parents[2]/'skill-6b009de5eb5c8191bf4e89dd682587a4'
ROWS=json.loads((CATALOG/'references/registry.json').read_text())
def request(intent):return {'work_id':'synthetic-work','scope':{'account_id':'u','case_id':'c','avatar_id':'a'},'input_versions':{'goal':1},'intent':intent}
def envelope(payload):return {'schema_version':'poju.skill-envelope.v1','work_id':'w','attempt':1,'skill_name':'poju-deliver-next-step',
    'scope':{'account_id':'u','case_id':'c','avatar_id':'a'},'input_versions':{'goal':1},'status':'completed_work',
    'payload':payload,'evidence_refs':[],'artifact_refs':[],'proposed_updates':[]}
EXPECTED={'work_id':'w','attempt':1,'skill_name':'poju-deliver-next-step','scope':{'account_id':'u','case_id':'c','avatar_id':'a'},
    'input_versions':{'goal':1},'allowed_write_kinds':[],'record_versions':{}}

class Integration(unittest.TestCase):
    def test_explicit_emotional_support(self):self.assertEqual(plan_request(request('emotional_support'),ROWS)['selected_skill_names'],['poju-provide-emotional-support'])
    def test_listen_loads_no_action_method(self):self.assertEqual(plan_request(request('listen'),ROWS)['selected_skill_names'],['poju-provide-emotional-support'])
    def test_micro_action_delivers(self):self.assertEqual(plan_request(request('micro_action'),ROWS)['selected_skill_names'],['poju-deliver-next-step'])
    def test_habit_is_separate(self):self.assertEqual(plan_request(request('micro_habit'),ROWS)['selected_skill_names'],['poju-build-goal-linked-habits'])
    def test_ordinary_delivery_not_forced_into_support(self):self.assertEqual(plan_request(request('deliver'),ROWS)['selected_skill_names'],['poju-deliver-next-step'])
    def test_pause_has_no_steps(self):self.assertEqual(plan_request(request('pause'),ROWS)['steps'],[])
    def test_old_payload_remains_compatible(self):self.assertEqual(check_handoff(envelope({'draft':'hello'}),EXPECTED)['status'],'accepted_for_review')
    def test_extensions_remain_proposals(self):
        out=check_handoff(envelope({'emotion_support':{'basis':'tentative_inference'},'habit_plan':{'lifecycle':'candidate'}}),EXPECTED)
        self.assertEqual(out['status'],'accepted_for_review');self.assertFalse(out['state_commit_authorized'])
        self.assertFalse(out['user_goal_achieved_certified'])
    def test_business_payload_cannot_grant_writes(self):
        x=envelope({'habit_plan':{}});x['proposed_updates']=[{'record_kind':'personality_fact','object_id':'x','expected_version':1}]
        self.assertIn('write_kind_not_allowed',check_handoff(x,EXPECTED)['issues'])
    def test_all_106_load_current_contract(self):
        self.assertEqual(len(ROWS),106)
        for row in ROWS:
            with self.subTest(row=row['name']):
                r=load_method(CATALOG,row['name'],allow_developer=row.get('audience')=='developer')
                self.assertEqual(r['business_contract']['body_sha256'],r['load_receipt']['main_sha256'])
                self.assertIn('habit_plan',r['business_contract']['optional_business_payloads'])
                self.assertFalse(r['load_receipt']['adapter_invoked'])
    def test_new_resources_loaded_on_request(self):
        r=load_method(CATALOG,'poju-build-goal-linked-habits',['references/method.md','assets/habit-record.json'])
        self.assertEqual(len(r['references']),2)
    def test_developer_gate_preserved(self):
        with self.assertRaises(AccessDenied):load_method(CATALOG,'fenshen-agent-build-skills')
    def test_missing_resource_not_silently_filled(self):
        with self.assertRaises(Conflict):load_method(CATALOG,'poju-provide-emotional-support',['references/nonexistent.json'])
    def test_contract_drift_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'references').mkdir()
            for name in ['registry.json','modules.json','companion-method-contracts.json']:
                (root/'references'/name).write_text((CATALOG/'references'/name).read_text())
            p=root/'references/companion-method-contracts.json';obj=json.loads(p.read_text())
            obj['contracts']['poju-provide-emotional-support']['body_sha256']='stale';p.write_text(json.dumps(obj))
            with self.assertRaises(Conflict):load_method(root,'poju-provide-emotional-support')

if __name__=='__main__':unittest.main()
