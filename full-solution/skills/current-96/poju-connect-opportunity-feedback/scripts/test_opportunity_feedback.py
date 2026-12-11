import unittest
from copy import deepcopy
from check_opportunity_feedback import review
def request():
 return {'case_id':'c','now':'2026-11-30T12:00:00+09:00','goal_version':1,'context_current':True,'opportunity':None,'observations':[]}
def observation(kind='work',polarity='positive'):
 return {'id':'o','case_id':'c','kind':kind,'text':'合成观察','evidence_ref':'synthetic:1','occurred_at':'2026-11-30T11:00:00+09:00','verified':True,'polarity':polarity,'actor':'接收者'}
def opportunity():
 return {'id':'p','source_url':'https://example.org','evidence_ref':'synthetic:source','checked_at':'2026-11-30T10:00:00+09:00','valid_until':'2026-12-01T10:00:00+09:00','revoked':False,'verified_current':True,'eligibility':'eligible','goal_fit':'linked'}
class Feedback(unittest.TestCase):
 def test_news_is_not_recognition(self):
  r=request();r['observations']=[observation('market_signal')];self.assertEqual(review(r)['positive_external_response_refs'],[])
 def test_work_is_not_recognition(self):
  r=request();r['observations']=[observation()];self.assertEqual(review(r)['positive_external_response_refs'],[])
 def test_rejection_preserved_without_praise(self):
  r=request();r['observations']=[observation('external_reply','negative')];v=review(r);self.assertEqual(v['positive_external_response_refs'],[]);self.assertEqual(len(v['usable_observations']),1)
 def test_positive_reply_has_narrow_scope(self):
  r=request();r['observations']=[observation('external_reply')];self.assertEqual(review(r)['positive_external_response_refs'],['o'])
 def test_unverified_never_promoted(self):
  r=request();o=observation('adoption');o['verified']=False;r['observations']=[o];self.assertEqual(review(r)['usable_observations'],[])
 def test_future_rejected(self):
  r=request();o=observation();o['occurred_at']='2026-12-01T00:00:00+09:00';r['observations']=[o];self.assertTrue(review(r)['unresolved'])
 def test_cross_case_rejected(self):
  r=request();o=observation();o['case_id']='other';r['observations']=[o]
  with self.assertRaises(ValueError):review(r)
 def test_duplicate_rejected(self):
  r=request();r['observations']=[observation(),observation()]
  with self.assertRaises(ValueError):review(r)
 def test_each_opportunity_block(self):
  for k,v in [('revoked',True),('verified_current',False),('eligibility','unknown'),('eligibility','ineligible'),('goal_fit','unlinked'),('valid_until','2026-11-30T12:00:00+09:00'),('deadline','2026-11-30T11:00:00+09:00')]:
   with self.subTest(k=k,v=v):
    r=request();r['opportunity']=opportunity();r['opportunity'][k]=v;self.assertFalse(review(r)['opportunity_ready_for_action'])
 def test_eligible_opportunity_is_proposal(self):
  r=request();r['opportunity']=opportunity();v=review(r);self.assertTrue(v['opportunity_ready_for_action']);self.assertFalse(v['external_execution_performed'])
 def test_string_boolean_rejected(self):
  for v in ['true',1,None]:
   r=request();r['context_current']=v
   with self.assertRaises(ValueError):review(r)
 def test_outdated_context_preserves_prior_observation(self):
  r=request();r['context_current']=False;r['observations']=[observation()];self.assertEqual(len(review(r)['usable_observations']),1)
 def test_past_reply_does_not_need_open_current_opportunity(self):
  r=request();r['opportunity']=opportunity();r['opportunity']['revoked']=True;r['observations']=[observation('external_reply')];v=review(r);self.assertEqual(v['positive_external_response_refs'],['o']);self.assertFalse(v['opportunity_ready_for_action'])
 def test_input_not_mutated(self):
  r=request();before=deepcopy(r);review(r);self.assertEqual(r,before)
if __name__=='__main__':unittest.main()
