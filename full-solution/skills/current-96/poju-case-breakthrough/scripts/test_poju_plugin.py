import copy
import tempfile
import unittest
from poju_plugin import Service

class DeliveryTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.s=Service(self.tmp.name+'/test.sqlite');self.addCleanup(self.s.db.close)
        self.c=self.s.prepare('合成产品没有稳定获客','先核什么',[],[],'Gamma')
        self.a={'bottleneck':'流量和转化的区别仍待核验','routes':[{'mechanism':'先核首次交付','conditions':['需要已有产品'],'steps':['检查试用交付'],'evidence_refs':[],'risks':['没有用户反馈仍未知']}],'next_action':'准备一页样例','unknowns':['实际转化率']}

    def test_prepare_does_not_debit(self):
        self.assertEqual(self.s.usage()['remaining_trial_deliveries'],3)
        self.assertTrue(self.c['cases'])

    def test_retry_and_read_debit_once(self):
        x=self.s.deliver(self.c['case_id'],self.a,'same')
        self.assertFalse(x['payment_charged'])
        self.assertTrue(self.s.deliver(self.c['case_id'],self.a,'same')['replayed'])
        self.s.get(self.c['case_id']);self.assertEqual(self.s.usage()['remaining_trial_deliveries'],2)

    def test_changed_retry_is_conflict(self):
        self.s.deliver(self.c['case_id'],self.a,'key');a=copy.deepcopy(self.a);a['next_action']='改变了'
        with self.assertRaises(ValueError):self.s.deliver(self.c['case_id'],a,'key')
        self.assertEqual(self.s.usage()['remaining_trial_deliveries'],2)

    def test_foreign_reference_does_not_debit(self):
        self.a['routes'][0]['evidence_refs']=['invented']
        with self.assertRaises(ValueError):self.s.deliver(self.c['case_id'],self.a,'bad')
        self.assertEqual(self.s.usage()['remaining_trial_deliveries'],3)

    def test_exhaustion_creates_no_delivery(self):
        for i in range(3):
            c=self.s.prepare('合成处境','合成问题',[],[],'Gamma');self.s.deliver(c['case_id'],self.a,str(i))
        with self.assertRaises(ValueError):self.s.deliver(self.c['case_id'],self.a,'fourth')
        self.assertEqual(self.s.usage()['completed_deliveries'],3)

    def test_reopen_retains_delivery(self):
        self.s.deliver(self.c['case_id'],self.a,'key')
        other=Service(self.tmp.name+'/test.sqlite')
        try:self.assertEqual(other.get(self.c['case_id'])['analysis'],self.a)
        finally:other.db.close()

if __name__=='__main__':unittest.main()
