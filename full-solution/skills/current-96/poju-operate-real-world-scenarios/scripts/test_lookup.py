import unittest
from lookup import lookup,reference,gap,platform,read
class LookupChecks(unittest.TestCase):
 def test_all_original_methods_keep_baseline_and_extensions(self):
  x=lookup();self.assertEqual(len(x['methods']),108);self.assertEqual(sum(r['baseline_cards'] for r in x['methods']),324)
  y=lookup(method='poju-build-goal-linked-habits');self.assertEqual(len(y['method']['scenarios']),3);self.assertGreater(len(y['extensions']),0)
  z=lookup(method='poju-coordinate-daily-capacity');self.assertEqual(z['method']['scenarios'],[]);self.assertGreater(len(z['extensions']),0)
 def test_old_and_new_source_and_unknown(self):
  x=reference(['O01','COM19','ROOT12','UNKNOWN']);self.assertEqual({r['id'] for r in x['sources']},{'O01','COM19','ROOT12'});self.assertEqual(x['not_found'],['UNKNOWN'])
 def test_query_is_bounded_and_no_execution_claim(self):
  x=lookup(query='退款',limit=2);self.assertGreater(x['total_matching_cards'],0);self.assertLessEqual(len(x['matches']),2);self.assertIn('candidate',x['status'])
 def test_gap_and_platform_scope(self):
  self.assertEqual(len(gap('poju-review-outcomes')['method_gaps']),1);self.assertEqual(len(platform('YouTube')['platforms']),1)
 def test_local_operation_separate_from_account_connection(self):
  x=reference(operation='service.case.observe');self.assertEqual(x['operations'][0]['mode'],'local_artifact');self.assertIn('本地',x['operations'][0]['failure_and_boundary'])
 def test_source_roles_keep_candidates_and_business_limits(self):
  x={r['id']:r for r in read('research-expansion-sources.json')};self.assertEqual(x['SOC032']['evidence_role'],'discovery_only');self.assertEqual(x['SOC020']['evidence_role'],'product_process_reference');self.assertFalse(x['SOC020']['supports_our_user_outcomes'])
if __name__=='__main__':unittest.main(verbosity=2)
