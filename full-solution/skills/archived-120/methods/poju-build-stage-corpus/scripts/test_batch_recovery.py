import copy,unittest
from audit_batch import audit
class BatchRecoveryTests(unittest.TestCase):
    def batch(self):
        receipt={'status':'completed','receipt_id':'r-good','artifact_refs':['a-good'],'source_refs':['s-good']}
        return {'batch_id':'b','scope_version':1,'target_milestone':'discovered','jobs':[
          {'job_id':'bad','person_id':'p1','process_id':'e1','scope_version':1,'state':'completed','milestones':{'discovered':dict(receipt,receipt_id=[]) }},
          {'job_id':'good','person_id':'p2','process_id':'e2','scope_version':1,'state':'completed','milestones':{'discovered':receipt}}]}
    def test_malformed_receipt_is_local_and_good_job_survives(self):
        for v in [[],{},None,5,False,'']:
            with self.subTest(value=v):
                b=self.batch();b['jobs'][0]['milestones']['discovered']['receipt_id']=v;r=audit(b)
                self.assertEqual(r['completed_work_counts']['discovered'],1)
                self.assertTrue(any('receipt_identity_required' in x for x in r['issues']))
                self.assertEqual(r['validated_receipt_shapes'][0]['job_id'],'good')
    def test_invalid_job_state_does_not_crash_batch(self):
        b=self.batch();b['jobs'][0]['state']=[];r=audit(b)
        self.assertEqual(r['completed_work_counts']['discovered'],1);self.assertIn('invalid_job_state:bad',r['issues'])
    def test_invalid_milestone_status_does_not_crash_batch(self):
        b=self.batch();b['jobs'][0]['milestones']['discovered']['status']={};r=audit(b)
        self.assertEqual(r['completed_work_counts']['discovered'],1)
    def test_invalid_read_scope_is_local(self):
        b=self.batch();good=b['jobs'][1];good['milestones']['material_acquired']={'status':'completed','receipt_id':'m','artifact_refs':['a'],'source_refs':['s'],'read_scope':[]}
        r=audit(b);self.assertEqual(r['completed_work_counts']['discovered'],1)
        self.assertEqual(r['completed_work_counts']['material_acquired'],0)
if __name__=='__main__':unittest.main()
