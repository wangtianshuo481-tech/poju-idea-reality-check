import unittest
from device_handoff import plan
def request():
 return {'surface':'watch','intent':'prepare','connected':True,'context_current':True,'transcript_confirmed':True,'phone_handoff_available':True,'capabilities':{'durable_host':True,'notification_adapter':False,'voice_capture':False}}
class Devices(unittest.TestCase):
 def test_offline_capture_not_submitted(self):
  r=request();r['connected']=False;v=plan(r);self.assertEqual(v['decision'],'capture_pending_sync');self.assertFalse(v['external_execution_performed'])
 def test_offline_pause_not_claimed_remote(self):
  r=request();r.update(intent='pause',connected=False);self.assertEqual(plan(r)['decision'],'queue_cancel_local')
 def test_short_record_not_forced_confirmation(self):
  r=request();r['transcript_confirmed']=False;self.assertEqual(plan(r)['decision'],'respond_in_current_surface')
 def test_unconfirmed_consequential_action(self):
  r=request();r.update(intent='external_action',transcript_confirmed=False);self.assertEqual(plan(r)['decision'],'clarify_action_fragment')
 def test_long_content_handoff_only_proposed(self):
  r=request();r['intent']='details';v=plan(r);self.assertEqual(v['decision'],'planned_handoff');self.assertFalse(v['delivery_confirmed'])
 def test_unavailable_phone_retains_work(self):
  r=request();r.update(intent='details',phone_handoff_available=False);self.assertEqual(plan(r)['decision'],'retain_and_offer_short_version')
 def test_stale_context(self):
  r=request();r['context_current']=False;self.assertEqual(plan(r)['decision'],'recheck_current_context')
 def test_no_notification_adapter_no_followup_claim(self):
  self.assertFalse(plan(request())['future_followup_supported'])
 def test_strict_capabilities(self):
  r=request();r['capabilities']['durable_host']='true'
  with self.assertRaises(ValueError):plan(r)
if __name__=='__main__':unittest.main()
