from pathlib import Path
import json,unittest
from poju_runtime import Scope,new_case,apply_event,plan_turn
class GapRouting(unittest.TestCase):
    def setUp(self):
        self.root=Path(__file__).resolve().parents[1]
        self.registry=json.loads((self.root/'references/registry.json').read_text())
        self.scope=Scope('synthetic-account','synthetic-case','synthetic-avatar',1)
    def test_state_event_to_new_capacity_flow(self):
        s=new_case(self.scope)
        e=dict(event_id='event-capacity',source_message_id='message',expected_version=0,type='set_mode',payload={'mode':'restore_capacity'})
        s=apply_event(s,self.scope,e)
        out=plan_turn(s,self.scope,'此刻撑不住',self.registry)
        self.assertEqual(out['skills'],['poju-restore-action-capacity']);self.assertFalse(out['external_actions_authorized'])
    def test_state_event_to_new_identity_flow(self):
        s=new_case(self.scope)
        s=apply_event(s,self.scope,dict(event_id='e',source_message_id='m',expected_version=0,type='set_mode',payload={'mode':'explore_identity'}))
        self.assertEqual(plan_turn(s,self.scope,'先试行方向',self.registry)['skills'],['poju-explore-possible-selves'])
    def test_pause_overrides_new_workflow(self):
        s=new_case(self.scope);s['mode']='explore_identity';s['status']='paused'
        out=plan_turn(s,self.scope,'有新想法',self.registry);self.assertEqual(out['skills'],[])
    def test_direct_delivery_keeps_its_existing_route(self):
        s=new_case(self.scope);s['mode']='deliver'
        self.assertEqual(plan_turn(s,self.scope,'只要草稿',self.registry)['skills'],['poju-deliver-next-step'])
    def test_internal_route_is_not_observed_execution(self):
        s=new_case(self.scope);s['mode']='access_resources'
        out=plan_turn(s,self.scope,'申请',self.registry)
        self.assertIn('reference_keyword_router',out['routing_status']);self.assertFalse(out['external_actions_authorized'])
    def test_all_gap_intents_pass_through_host_state_and_route(self):
        contracts={'restore_capacity':'poju-restore-action-capacity','explore_identity':'poju-explore-possible-selves',
            'access_resources':'poju-redesign-access-path','support_network':'poju-build-support-network',
            'power_communication':'poju-negotiate-interests','intervention_review':'poju-map-causal-loops',
            'adoption_path':'poju-build-adoption-path','switch_path':'poju-reset-unattainable-goals',
            'outcome_profile':'poju-review-outcomes','effect_comparison':'poju-test-agent-outcomes',
            'support_effects':'poju-evaluate-skill-system'}
        for mode,method in contracts.items():
            with self.subTest(mode=mode):
                s=apply_event(new_case(self.scope),self.scope,dict(event_id='e-'+mode,source_message_id='m',expected_version=0,type='set_mode',payload={'mode':mode}))
                out=plan_turn(s,self.scope,'本轮请求',self.registry)
                self.assertEqual(out['skills'],[method]);self.assertFalse(out['external_actions_authorized'])
if __name__=='__main__':unittest.main()
