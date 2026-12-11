"""Reference-host adoption and correction regressions; synthetic callbacks only."""
import json
from pathlib import Path
import tempfile
import unittest
from copy import deepcopy
from precision_handoff import evaluate_precision, normalize_requirements, SCHEMA
from companion_flow import execute_step, load_method
from poju_store import Store,Context,Conflict,AccessDenied

CATALOG=Path(__file__).resolve().parents[2]/'skill-6b009de5eb5c8191bf4e89dd682587a4'
def load_data(minutes=8,capacity=10):
 return {'window':'week','available_minutes':capacity,'administration_minutes':2,'actions':[{'id':'draft','window':'week','minutes_min':minutes,'minutes_max':minutes}]}
def content(data=None):
 return {'draft':'您好，请问材料格式？','action_precision':{'schema_version':SCHEMA,'checks':{'load':load_data() if data is None else data}}}
REQ={'required_checks':{'load':{'window':'week','available_minutes':10}}}

class PrecisionPayload(unittest.TestCase):
 def test_legacy_is_not_reported_passed(self):
  x=evaluate_precision({'draft':'hello'});self.assertEqual(x['status'],'not_provided');self.assertEqual(x['checked_operation_count'],0);self.assertFalse(x['blocks_auto_adoption'])
 def test_missing_required_check_blocks(self):self.assertTrue(evaluate_precision({'draft':'hello'},REQ)['blocks_auto_adoption'])
 def test_fit_still_requires_semantic_review(self):
  x=evaluate_precision(content(),REQ);self.assertFalse(x['blocks_auto_adoption']);self.assertTrue(x['semantic_review_required']);self.assertFalse(x['external_action_authorized'])
 def test_preparation_and_administration_count(self):self.assertTrue(evaluate_precision(content(load_data(9)),REQ)['blocks_auto_adoption'])
 def test_model_cannot_inflate_host_budget(self):self.assertEqual(evaluate_precision(content(load_data(30,100)),REQ)['issues'][0]['type'],'host_input_binding_mismatch')
 def test_model_requirements_do_not_override_host(self):
  x=content(load_data(30,100));x['precision_requirements']={'required_checks':{}};self.assertTrue(evaluate_precision(x,REQ)['blocks_auto_adoption'])
 def test_fake_pass_field_not_accepted(self):
  x=content();x['action_precision']['certified']=True;self.assertEqual(evaluate_precision(x)['status'],'invalid')
 def test_unknown_operation_blocks(self):
  x=content();x['action_precision']['checks']={'send_email':{}};self.assertTrue(evaluate_precision(x)['blocks_auto_adoption'])
 def test_malformed_check_is_recorded_not_executed(self):
  x=content();x['action_precision']['checks']['load']['actions']=[None];self.assertEqual(evaluate_precision(x)['issues'][0]['type'],'invalid_check_input')
 def test_nonfinite_host_requirements_rejected(self):
  with self.assertRaises(ValueError):normalize_requirements({'required_checks':{'load':{'available_minutes':float('nan')}}})
 def test_requirements_copy_is_independent(self):
  original=deepcopy(REQ);copy=normalize_requirements(original);original['required_checks']['load']['available_minutes']=99;self.assertEqual(copy,REQ)
 def test_unknown_capacity_is_not_certified(self):
  x=evaluate_precision(content(load_data(capacity=None)));self.assertEqual(x['checks']['load']['capacity_state'],'unknown_capacity');self.assertFalse(x['real_world_effect_certified'])
 def test_followup_limit_checked(self):
  x={'action_precision':{'schema_version':SCHEMA,'checks':{'followup':{'now':'2026-11-29T12:00:00+09:00','observation':'no_response','contact_attempts':2,'max_contact_attempts':2}}}}
  y=evaluate_precision(x);self.assertIn('exhausted',y['checks']['followup']['decision']);self.assertFalse(y['external_action_authorized'])
 def test_unknown_attempts_remain_unknown(self):
  x={'action_precision':{'schema_version':SCHEMA,'checks':{'followup':{'now':'2026-11-29T12:00:00+09:00','observation':'no_response','max_contact_attempts':2}}}}
  y=evaluate_precision(x);self.assertIsNone(y['checks']['followup']['contact_attempts']);self.assertTrue(y['blocks_auto_adoption'])
 def test_disclosure_and_timeline_are_actually_checked(self):
  x={'action_precision':{'schema_version':SCHEMA,'checks':{'disclosure':{'fields':[{'name':'religion','sensitive':True,'necessity':'optional'}]},'timeline':{'events':[{'id':'future','year':1865,'cutoff_year':1863,'expected_date_kind':'event','provided_date_kind':'event'}]}}}}
  y=evaluate_precision(x);self.assertEqual(y['checked_operation_count'],2);self.assertTrue(y['blocks_auto_adoption'])
 def followup_case(self,proposed):
  return {'action_precision':{'schema_version':SCHEMA,'checks':{'followup':{'now':'2026-11-29T12:00:00+09:00','observation':'no_response','contact_attempts':2,'max_contact_attempts':2,'proposed_new_contacts':proposed}}}}
 def test_proposed_third_contact_is_blocked(self):
  self.assertTrue(evaluate_precision(self.followup_case(1),{'required_checks':{'followup':{'contact_attempts':2,'max_contact_attempts':2}}})['blocks_auto_adoption'])
 def test_no_new_contact_is_consistent_when_limit_exhausted(self):
  self.assertFalse(evaluate_precision(self.followup_case(0),{'required_checks':{'followup':{'contact_attempts':2,'max_contact_attempts':2}}})['blocks_auto_adoption'])
 def test_required_followup_without_intent_is_incomplete(self):
  x=self.followup_case(0);del x['action_precision']['checks']['followup']['proposed_new_contacts'];self.assertTrue(evaluate_precision(x,{'required_checks':{'followup':{}}})['blocks_auto_adoption'])
 def test_unknown_contact_history_does_not_enable_contact(self):
  x=self.followup_case(1);del x['action_precision']['checks']['followup']['contact_attempts'];self.assertTrue(evaluate_precision(x)['blocks_auto_adoption'])
 def test_empty_checks_are_not_reported_as_checked(self):
  x={'action_precision':{'schema_version':SCHEMA,'checks':{}}};y=evaluate_precision(x);self.assertEqual(y['status'],'not_provided');self.assertEqual(y['checked_operation_count'],0)

class PrecisionFlow(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.path=str(Path(self.temp.name)/'case.sqlite');self.store=Store(self.path)
  self.controller=Context('u','case','controller');self.agent=Context('u','case','breakthrough');self.store.create_case(self.controller)
  self.store.put_fact(self.controller,'goal',{'text':'draft an inquiry'},1);self.revision=self.store.revision(self.controller)
  self.store.grant(self.controller,'g','breakthrough','draft inquiry',['goal'],self.revision);self.store.set_budget(self.controller,'week','model_units',100)
  self.calls=0;self.reviews=0
 def tearDown(self):self.store.close();self.temp.cleanup()
 def execute(self,body=None,**overrides):
  def adapter(payload):
   self.calls+=1;return {'body':deepcopy(content(load_data(20)) if body is None else body),'actual_units':6,'receipt_ref':'synthetic-draft-call'}
  def review(*unused):self.reviews+=1;return True
  args={'catalog_root':CATALOG,'method_name':'poju-deliver-next-step','grant_id':'g','operation_id':'op','idempotency_key':'idem','effect_id':'inquiry-draft-v1','expected_revision':self.revision,'artifact_id':'a','artifact_kind':'delivery','window':'week','budget_resource':'model_units','reserved_units':10,'adapter':adapter,'review':review,'execution_layer':'synthetic_validation','precision_requirements':deepcopy(REQ)}
  args.update(overrides);return execute_step(self.store,self.agent,**args)
 def correct(self,new_content=None,**overrides):
  old=self.store.artifact(self.controller,'a');args={'operation_id':'op','prior_id':'a','new_id':'b','new_content':content() if new_content is None else new_content,'expected_prior_hash':old['content_hash'],'expected_revision':self.revision,'grant_id':'g','evidence_ref':'synthetic-corrected-draft'};args.update(overrides)
  return self.store.replace_proposal(self.agent,**args)
 def test_bad_budget_is_not_auto_adopted_even_when_review_true(self):
  x=self.execute();self.assertEqual(x['status'],'precision_revision_required');self.assertEqual(self.reviews,0);self.assertEqual(self.store.artifact(self.controller,'a')['state'],'proposed');self.assertEqual(self.store.run(self.controller,'op')['state'],'awaiting_review')
 def test_failed_check_still_records_real_adapter_usage(self):
  self.execute();self.assertEqual(self.store.budget_used(self.controller,'week','model_units'),6);self.assertEqual(self.calls,1)
 def test_direct_adopt_rechecks_instead_of_trusting_pass_label(self):
  self.execute();r=self.store.artifact(self.controller,'a');body=r['body'];body['precision_gate']['blocks_auto_adoption']=False
  self.store.db.execute('UPDATE artifacts SET body=? WHERE account=? AND case_id=? AND id=?',(json.dumps(body),'u','case','a'))
  with self.assertRaises(Conflict):self.store.adopt(self.controller,'a')
 def test_missing_required_checks_cannot_be_adopted(self):
  self.assertEqual(self.execute({'draft':'hello'})['status'],'precision_revision_required')
  with self.assertRaises(Conflict):self.store.adopt(self.controller,'a')
 def test_valid_constraints_allow_real_semantic_review(self):
  self.assertEqual(self.execute(content())['status'],'artifact_accepted');self.assertEqual(self.reviews,1)
 def test_legacy_without_required_checks_still_works(self):
  x=self.execute({'draft':'hello'},precision_requirements=None);self.assertEqual(x['status'],'artifact_accepted');self.assertEqual(x['precision_gate']['status'],'not_provided')
 def test_requirements_bound_to_idempotent_request(self):
  self.execute()
  with self.assertRaises(Conflict):self.execute(precision_requirements={'required_checks':{'load':{'available_minutes':99}}})
 def test_adapter_cannot_change_host_requirements(self):
  def tamper(payload):
   payload['precision_requirements']['required_checks']['load']['available_minutes']=100
   return {'body':content(load_data(20,100)),'actual_units':6,'receipt_ref':'synthetic'}
  self.assertEqual(self.execute(adapter=tamper)['status'],'precision_revision_required')
 def test_correction_keeps_old_draft_and_pending_effect(self):
  self.execute();original=self.store.artifact(self.controller,'a')['body'];self.correct()
  self.assertEqual(self.store.artifact(self.controller,'a')['body'],original);self.assertEqual(self.store.artifact(self.controller,'a')['state'],'stale');self.assertEqual(self.store.artifact(self.controller,'b')['state'],'proposed')
  self.assertEqual(json.loads(self.store.run(self.controller,'op')['result']),{'artifact_ids':['b']});self.assertEqual(self.calls,1)
 def test_corrected_proposal_can_be_adopted_and_finish_original_run(self):
  self.execute();self.correct();self.store.adopt(self.controller,'b');self.assertEqual(self.store.finish_run(self.controller,'op',{'artifact_ids':['b']}),'succeeded');self.assertEqual(self.calls,1)
 def test_bad_correction_does_not_clear_host_limits(self):
  self.execute();x=content(load_data(30,100));x['precision_requirements']={'required_checks':{}};self.correct(x)
  with self.assertRaises(Conflict):self.store.adopt(self.controller,'b')
 def test_reopening_reuses_corrected_reference_not_adapter(self):
  self.execute();self.correct();self.store.close();self.store=Store(self.path);x=self.execute();self.assertEqual(x['artifact_refs'],['b']);self.assertEqual(self.calls,1)
 def test_new_attempt_cannot_repeat_pending_business_effect(self):
  self.execute();self.correct()
  with self.assertRaises(Conflict):self.execute(operation_id='op2',idempotency_key='idem2',artifact_id='c')
 def test_changed_source_blocks_correction(self):
  self.execute();self.store.put_fact(self.controller,'goal',{'text':'pause this goal'},self.revision)
  with self.assertRaises(Conflict):self.correct()
 def test_paused_case_blocks_correction(self):
  self.execute();self.store.pause(self.controller)
  with self.assertRaises(Conflict):self.correct()
 def test_revoked_grant_blocks_correction(self):
  self.execute();self.store.db.execute('UPDATE grants SET active=0 WHERE account=? AND case_id=?',('u','case'))
  with self.assertRaises(AccessDenied):self.correct()
 def test_wrong_prior_hash_blocks_correction(self):
  self.execute()
  with self.assertRaises(Conflict):self.correct(expected_prior_hash='wrong')
 def test_reusing_artifact_id_does_not_erase_original(self):
  self.execute()
  with self.assertRaises(ValueError):self.correct(new_id='a')
 def test_another_role_cannot_replace_pending_draft(self):
  self.execute();old=self.store.artifact(self.controller,'a')
  with self.assertRaises(AccessDenied):self.store.replace_proposal(Context('u','case','learning'),'op','a','b',content(),old['content_hash'],self.revision,'g','synthetic')
 def test_no_adapter_no_checks_or_execution_claim(self):
  x=self.execute(adapter=None);self.assertEqual(x['adapter_calls_performed'],0);self.assertEqual(self.calls,0)
 def test_expanded_grant_cannot_change_original_correction_scope(self):
  self.store.put_fact(self.controller,'extra',{'text':'not in original scope'},self.revision);self.revision=self.store.revision(self.controller)
  self.store.grant(self.controller,'g-min','breakthrough','draft inquiry',['goal'],self.revision)
  self.execute(grant_id='g-min');old=self.store.artifact(self.controller,'a')
  self.store.grant(self.controller,'g-broad','breakthrough','draft inquiry',['goal','extra'],self.revision)
  with self.assertRaises(Conflict):self.correct(grant_id='g-broad')
  self.assertEqual(self.store.artifact(self.controller,'a')['dependencies'],old['dependencies'])
 def test_pause_then_resume_preserves_late_draft_durably(self):
  def adapter(payload):
   self.calls+=1;self.store.pause(self.controller);self.store.resume(self.controller)
   return {'body':content(),'actual_units':6,'receipt_ref':'synthetic-pause-resume'}
  x=self.execute(adapter=adapter);self.assertEqual(x['status'],'late_proposal');self.store.close();self.store=Store(self.path)
  self.assertEqual(self.store.artifact(self.controller,'a')['state'],'stale');self.assertIn('draft',self.store.artifact(self.controller,'a')['body']['content']);self.assertEqual(self.store.run(self.controller,'op')['state'],'late_result');self.assertEqual(self.calls,1)
 def test_revoked_grant_before_return_keeps_unadopted_result(self):
  def adapter(payload):
   self.store.db.execute('UPDATE grants SET active=0 WHERE account=? AND case_id=?',('u','case'))
   return {'body':content(),'actual_units':6,'receipt_ref':'synthetic-revoked'}
  self.assertEqual(self.execute(adapter=adapter)['status'],'late_proposal');self.assertEqual(self.store.artifact(self.controller,'a')['state'],'stale')
 def legacy_run(self,pending):
  loaded=load_method(CATALOG,'poju-deliver-next-step');handoff=self.store.export_handoff(self.agent,'g')
  deps=self.store.pin(self.agent,['fact:'+x for x in handoff['facts']]+['artifact:'+x for x in handoff['artifacts']])
  # Literal version-one public request fingerprint, before precision_requirements existed.
  old_payload={'method':'poju-deliver-next-step','load_receipt':loaded['load_receipt'],'dependencies':deps,'artifact_id':'a','artifact_kind':'delivery','grant_id':'g','budget_window':'week','budget_resource':'model_units','reserved_units':10,'execution_layer':'synthetic_validation'}
  self.store.plan_run(self.agent,'op','idem',old_payload,self.revision,effect_id='inquiry-draft-v1');self.store.reserve(self.agent,'op:adapter','week','model_units',10);self.store.start_run(self.agent,'op');self.store.settle(self.controller,'op:adapter',6)
  receipt=dict(loaded['load_receipt']);receipt['adapter_invoked']=True
  self.store.put_artifact(self.agent,'a','delivery',{'content':{'draft':'legacy'},'method_receipt':receipt,'adapter_receipt_ref':'legacy','execution_layer':'synthetic_validation','business_result_state':'proposal'},deps,self.revision,'g')
  if pending:self.store.await_review(self.controller,'op','a')
  else:self.store.adopt(self.controller,'a');self.store.finish_run(self.controller,'op',{'artifact_ids':['a']})
 def test_existing_v1_success_replays_without_new_adapter(self):
  self.legacy_run(False);self.store.close();self.store=Store(self.path);x=self.execute(precision_requirements=None);self.assertEqual(x['adapter_calls_performed'],0);self.assertEqual(x['artifact_refs'],['a']);self.assertEqual(self.calls,0)
 def test_existing_v1_pending_proposal_replays_without_new_adapter(self):
  self.legacy_run(True);x=self.execute(precision_requirements=None);self.assertEqual(x['run_state'],'awaiting_review');self.assertEqual(self.calls,0)
 def test_new_capacity_uses_authorized_new_draft_version(self):
  self.store.put_fact(self.controller,'capacity',{'minutes':10},self.revision);self.revision=self.store.revision(self.controller)
  self.store.grant(self.controller,'g-cap','breakthrough','draft inquiry',['goal','capacity'],self.revision);self.execute(grant_id='g-cap');old=self.store.artifact(self.controller,'a')['body']
  self.store.put_fact(self.controller,'capacity',{'minutes':7},self.revision);self.revision=self.store.revision(self.controller)
  self.store.put_fact(self.controller,'historical_draft',{'kind':'historical_proposal','source_artifact_id':'a','draft':old['content']['draft'],'adopted':False},self.revision);self.revision=self.store.revision(self.controller)
  self.store.grant(self.controller,'g-current','breakthrough','prepare revised draft only',['goal','capacity','historical_draft'],self.revision)
  new=content(load_data(5,7));new.update(supersedes='a',draft_version=2)
  x=self.execute(new,grant_id='g-current',operation_id='op-v2',idempotency_key='idem-v2',effect_id='inquiry-draft-v2',artifact_id='b',precision_requirements={'required_checks':{'load':{'available_minutes':7,'window':'week'}}})
  self.assertEqual(x['status'],'artifact_accepted');self.assertEqual(self.store.artifact(self.controller,'a')['state'],'stale');self.assertEqual(self.store.artifact(self.controller,'a')['body'],old);self.assertEqual(self.store.artifact(self.controller,'b')['body']['content']['supersedes'],'a');self.assertEqual(self.calls,2)

if __name__=='__main__':unittest.main()
