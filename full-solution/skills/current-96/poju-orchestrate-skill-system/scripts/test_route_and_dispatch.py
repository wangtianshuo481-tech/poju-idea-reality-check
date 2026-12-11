import unittest
from route_engine import evaluate_route
from skill_system_runtime import plan_request

class RoutesAndDispatch(unittest.TestCase):
    def route(self):return {'id':'r','version':1,'checked_context_version':1,'constraints_reviewed':True,'constraints':[],'values':{'known':100}}
    def criteria(self,eps):return [{'id':key,'weight':weight,'scale':'value_interval_assumed','anchor_version':'v1','weight_basis':'declared preference'} for key,weight in [('known',1.0),('unknown',eps)]]
    def test_tiny_unknown_is_not_a_point_estimate(self):
        for eps in [1e-13,1e-20,1e-200]:
            with self.subTest(eps=eps):
                r=evaluate_route(self.route(),self.criteria(eps),current_context_version=1)
                self.assertIsNone(r['point_value']);self.assertTrue(r['positive_unknown_present'])
    def test_zero_weight_unknown_does_not_invent_uncertainty(self):
        r=evaluate_route(self.route(),self.criteria(0),current_context_version=1)
        self.assertEqual(r['point_value'],100);self.assertFalse(r['positive_unknown_present'])
    def request(self):return {'work_id':'w','scope':{'account_id':'a','case_id':'c','avatar_id':'d'},'input_versions':{'context':1},'intent':'deliver','requires_external_effect':True}
    def test_external_effect_always_has_capability_gate(self):
        r=plan_request(self.request(),[{'name':'poju-deliver-next-step'},{'name':'poju-verify-tool-capabilities'}])
        self.assertEqual(r['steps'][0]['skill_name'],'poju-verify-tool-capabilities')
        self.assertFalse(r['external_execution_performed'])
    def test_missing_capability_is_not_silently_dropped(self):
        r=plan_request(self.request(),[{'name':'poju-deliver-next-step'}])
        self.assertEqual(r['status'],'missing_registered_capability')
    def test_string_flag_not_truthy(self):
        r=self.request();r['requires_external_effect']='false'
        with self.assertRaises(ValueError):plan_request(r,[])
    def test_pause_has_no_work_even_with_external_effect_flag(self):
        r=self.request();r['intent']='pause';out=plan_request(r,[])
        self.assertEqual(out['status'],'paused');self.assertEqual(out['steps'],[])

if __name__=='__main__':unittest.main()
