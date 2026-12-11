import os
import tempfile
import threading
import unittest
from poju_store import Store, Context, Conflict, AccessDenied

class StoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=os.path.join(self.tmp.name,'state.db')
        self.s=Store(self.path);self.c=Context('userA','case1','controller')
        self.b=Context('userA','case1','breakthrough');self.l=Context('userA','case1','learning')
        self.m=Context('userA','case1','skill_creator');self.n=0
        self.s.create_case(self.c)
        self.s.put_fact(self.c,'goal','完成可用申请',1)
        self.s.put_fact(self.c,'permission',{'status':'unknown'},2)
        self.s.put_fact(self.c,'private','保密信息',3)
    def tearDown(self): self.s.close();self.tmp.cleanup()
    def grant(self,role,facts=None,artifacts=None):
        self.n+=1;g='g'+str(self.n)
        self.s.grant(self.c,g,role,'明确任务范围',facts or ['goal'],self.s.revision(self.c),artifacts)
        return g
    def artifact(self,item='a',kind='plan',role=None,tokens=None,adopt=True):
        role=role or self.b;tokens=tokens or ['fact:goal'];facts=[x[5:] for x in tokens if x.startswith('fact:')]
        arts=[x[9:] for x in tokens if x.startswith('artifact:')]
        g=self.grant(role.role,facts,arts)
        self.s.put_artifact(role,item,kind,{'text':'可用成果'},self.s.pin(role,tokens),self.s.revision(self.c),g)
        if adopt:self.s.adopt(self.c,item)
        return item
    def test_reopen_persists_goal_and_artifact(self):
        self.artifact();self.s.close();self.s=Store(self.path)
        self.assertEqual(self.s.artifact(self.c,'a')['state'],'current')
        self.assertEqual(self.s.user_view(self.c)['目标'],'完成可用申请')
    def test_cross_account_same_case_id_is_isolated(self):
        other=Context('userB','case1','controller');self.s.create_case(other)
        self.s.put_fact(other,'goal','另一人的目标',1)
        self.assertEqual(self.s.user_view(other)['目标'],'另一人的目标')
        self.artifact()
        with self.assertRaises(AccessDenied):self.s.artifact(other,'a')
    def test_model_role_cannot_write_facts_or_adopt(self):
        with self.assertRaises(AccessDenied):self.s.put_fact(self.b,'goal','篡改',4)
        self.artifact(adopt=False)
        with self.assertRaises(AccessDenied):self.s.adopt(self.b,'a')
        self.assertEqual(self.s.artifact(self.c,'a')['state'],'proposed')
    def test_scope_export_is_minimal(self):
        g=self.grant('learning')
        r=self.s.export_handoff(self.l,g)
        self.assertEqual(set(r['facts']),{'goal'});self.assertNotIn('private',r['facts'])
        with self.assertRaises(AccessDenied):self.s.export_handoff(self.b,g)
    def test_write_outside_handoff_is_rejected(self):
        g=self.grant('breakthrough')
        with self.assertRaises(AccessDenied):
            self.s.put_artifact(self.b,'a','plan',{},self.s.pin(self.b,['fact:private']),4,g)
    def test_handoff_revoked_on_fact_update(self):
        g=self.grant('learning');self.s.put_fact(self.c,'permission',True,4)
        with self.assertRaises(AccessDenied):self.s.export_handoff(self.l,g)
    def test_unrelated_change_preserves_valid_artifact(self):
        self.artifact();self.s.put_fact(self.c,'permission',True,4)
        self.assertEqual(self.s.artifact(self.c,'a')['state'],'current')
    def test_invalidation_reaches_derived_artifact(self):
        self.artifact();self.artifact('review','review',tokens=['artifact:a'])
        r=self.s.put_fact(self.c,'goal','更改目标',4)
        self.assertEqual(set(r['affected']),{'a','review'})
        self.assertEqual(self.s.artifact(self.c,'review')['state'],'stale')
        self.assertIsNotNone(self.s.artifact(self.c,'a')['body'])
    def test_delete_erases_registered_derivatives_not_just_source(self):
        self.artifact(tokens=['fact:private']);self.artifact('review','review',tokens=['artifact:a'])
        self.s.put_fact(self.c,'private',None,4,delete=True)
        self.assertIsNone(self.s.artifact(self.c,'a')['body']);self.assertIsNone(self.s.artifact(self.c,'review')['body'])
        self.assertEqual(self.s.artifact(self.c,'a')['state'],'deleted')
        text=' '.join(x[0] for x in self.s.db.execute('SELECT metadata FROM events'))
        self.assertNotIn('保密信息',text)
    def test_same_fact_does_not_inflate_context_revision(self):
        r=self.s.put_fact(self.c,'goal','完成可用申请',4)
        self.assertFalse(r['changed']);self.assertEqual(r['revision'],4)
    def test_conflicting_update_does_not_commit(self):
        with self.assertRaises(Conflict):self.s.put_fact(self.c,'goal','new',3)
        self.assertEqual(self.s.revision(self.c),4)
    def test_old_artifact_input_rejected(self):
        pins=self.s.pin(self.b,['fact:goal']);g=self.grant('breakthrough')
        self.s.put_fact(self.c,'goal','new',4)
        with self.assertRaises(Conflict):self.s.put_artifact(self.b,'a','plan',{},pins,4,g)
    def test_roles_cannot_borrow_another_output_authority(self):
        g=self.grant('learning')
        with self.assertRaises(AccessDenied):self.s.put_artifact(self.l,'a','plan',{},self.s.pin(self.l,['fact:goal']),4,g)
    def test_three_agents_use_same_resource_budget(self):
        self.s.set_budget(self.c,'week','minutes',240)
        self.s.reserve(self.b,'r1','week','minutes',180)
        with self.assertRaises(Conflict):self.s.reserve(self.l,'r2','week','minutes',120)
        self.s.reserve(self.m,'r3','week','minutes',60)
        self.assertEqual(self.s.budget_used(self.c,'week','minutes'),240)
    def test_integer_units_reject_false_and_negative(self):
        for value in [False, -1, 1.5, '20']:
            with self.subTest(value=value),self.assertRaises(ValueError):self.s.set_budget(self.c,'w','m',value)
    def test_spent_cost_stays_in_budget_after_settlement(self):
        self.s.set_budget(self.c,'w','cost_micro',100)
        self.s.reserve(self.b,'r','w','cost_micro',100);self.s.settle(self.c,'r',70)
        self.assertEqual(self.s.budget_used(self.c,'w','cost_micro'),70)
        with self.assertRaises(Conflict):self.s.reserve(self.l,'q','w','cost_micro',31)
    def test_budget_cannot_be_silently_lowered_under_commitments(self):
        self.s.set_budget(self.c,'w','m',100);self.s.reserve(self.b,'r','w','m',80)
        with self.assertRaises(Conflict):self.s.set_budget(self.c,'w','m',50)
    def test_concurrent_reservations_do_not_overbook(self):
        self.s.set_budget(self.c,'w','m',100);out=[];barrier=threading.Barrier(2)
        def run(role):
            s=Store(self.path)
            try:
                barrier.wait()
                try:s.reserve(Context('userA','case1',role),role,'w','m',70);out.append('ok')
                except Conflict:out.append('blocked')
            finally:s.close()
        ts=[threading.Thread(target=run,args=(r,)) for r in ['breakthrough','learning']]
        for t in ts:t.start()
        for t in ts:t.join()
        self.assertCountEqual(out,['ok','blocked']);self.assertEqual(self.s.budget_used(self.c,'w','m'),70)
    def plan(self):return self.s.plan_run(self.b,'op1','stable-key',{'action':'draft'},4)
    def test_idempotency_survives_reopen(self):
        self.plan();self.s.close();self.s=Store(self.path)
        same=self.s.plan_run(self.b,'op2','stable-key',{'action':'draft'},4)
        self.assertEqual(same['id'],'op1')
        self.assertEqual(self.s.db.execute('SELECT COUNT(*) FROM runs').fetchone()[0],1)
    def test_same_key_different_payload_cannot_alias(self):
        self.plan()
        with self.assertRaises(Conflict):self.s.plan_run(self.b,'op2','stable-key',{'action':'send'},4)
    def test_dispatch_is_single_and_old_version_blocked(self):
        self.plan();self.s.start_run(self.b,'op1')
        with self.assertRaises(Conflict):self.s.start_run(self.b,'op1')
    def test_unknown_external_outcome_blocks_resubmission(self):
        self.plan();self.s.start_run(self.b,'op1');self.s.unknown_run(self.c,'op1')
        with self.assertRaises(Conflict):self.s.start_run(self.b,'op1')
        with self.assertRaises(Conflict):self.s.finish_run(self.c,'op1',{'artifact_ids':[]})
        self.s.reconcile_run(self.c,'op1','not_executed','provider-receipt-1')
        self.assertEqual(self.s.run(self.c,'op1')['state'],'not_executed')
    def test_old_result_is_kept_but_cannot_be_current_success(self):
        self.plan();self.s.start_run(self.b,'op1');self.s.put_fact(self.c,'goal','new',4)
        self.assertEqual(self.s.finish_run(self.c,'op1',{'artifact_ids':[]}),'late_result')
    def test_pause_stops_future_dispatch_and_late_result_promotion(self):
        self.plan();self.s.start_run(self.b,'op1');self.s.pause(self.c)
        with self.assertRaises(Conflict):self.s.plan_run(self.l,'o2','k2',{},4)
        self.assertEqual(self.s.finish_run(self.c,'op1',{'artifact_ids':[]}),'late_result')
        self.assertIsNone(self.s.user_view(self.c)['下一步'])
    def test_resume_does_not_auto_repeat_old_operation(self):
        self.plan();self.s.pause(self.c);self.s.resume(self.c)
        with self.assertRaises(Conflict):self.s.start_run(self.b,'op1')
    def test_learning_is_only_for_confirmed_capability_gap(self):
        for b in ['permission','opportunity','resource','unknown']:
            self.assertEqual(self.s.learning_route(b,True),'breakthrough')
        self.assertEqual(self.s.learning_route('capability',True),'learning')
        self.assertEqual(self.s.learning_route('capability',False),'breakthrough')
    def test_ai_work_never_claims_human_capability(self):
        r=self.s.record_proof(self.c,'p1',{'prompt':'solve'},'ai','full',True,'e1')
        self.assertEqual(r['assessment'],'assisted_or_repeated_or_not_passed')
        self.assertFalse(r['human_capability_gain_certified'])
    def test_renaming_task_id_does_not_create_new_performance(self):
        task={'prompt':'same item','support':'none'}
        self.s.record_proof(self.c,'p1',task,'user','none',True,'e1')
        r=self.s.record_proof(self.c,'p2',task,'user','none',True,'e2')
        self.assertEqual(r['assessment'],'assisted_or_repeated_or_not_passed')
        self.assertFalse(r['semantic_novelty_verified'])
    def test_independent_candidate_keeps_validity_unknown(self):
        r=self.s.record_proof(self.c,'p',{'prompt':'new'},'user','none',True,'e')
        self.assertEqual(r['assessment'],'candidate_independent_performance')
        self.assertFalse(r['human_capability_gain_certified'])
    def test_terminal_result_cannot_be_overwritten(self):
        self.plan();self.s.start_run(self.b,'op1');self.s.finish_run(self.c,'op1',{'artifact_ids':[]})
        with self.assertRaises(Conflict):self.s.finish_run(self.c,'op1',{'artifact_ids':[]})
    def test_source_text_is_not_duplicated_in_untracked_run_results(self):
        self.plan();self.s.start_run(self.b,'op1')
        with self.assertRaises(ValueError):self.s.finish_run(self.c,'op1',{'raw':'private'})
    def test_artifact_proposal_is_not_immediately_user_plan(self):
        self.artifact(adopt=False)
        self.assertEqual(self.s.user_view(self.c)['已保留成果'],[])
    def test_agent_cannot_erase_another_agents_artifact(self):
        self.artifact()
        with self.assertRaises(AccessDenied):self.s.invalidate(self.l,['fact:goal'],erase=True)
        self.assertEqual(self.s.artifact(self.c,'a')['state'],'current')
    def test_full_handoff_dependencies_are_bound_even_if_model_omits_one(self):
        g=self.grant('breakthrough',['goal','private'])
        self.s.put_artifact(self.b,'a','plan',{'text':'uses all visible inputs'},self.s.pin(self.b,['fact:goal']),4,g)
        self.s.adopt(self.c,'a');self.s.put_fact(self.c,'private',None,4,delete=True)
        self.assertEqual(self.s.artifact(self.c,'a')['state'],'deleted')
        self.assertIsNone(self.s.artifact(self.c,'a')['body'])
    def test_run_cannot_succeed_with_unaccepted_artifact(self):
        self.artifact(adopt=False);self.plan();self.s.start_run(self.b,'op1')
        with self.assertRaises(Conflict):self.s.finish_run(self.c,'op1',{'artifact_ids':['a']})
        self.assertEqual(self.s.run(self.c,'op1')['state'],'running')
    def test_run_cannot_succeed_with_stale_or_deleted_artifact(self):
        self.artifact();self.s.put_fact(self.c,'goal','new',4)
        self.s.plan_run(self.b,'op','k',{},5);self.s.start_run(self.b,'op')
        with self.assertRaises(Conflict):self.s.finish_run(self.c,'op',{'artifact_ids':['a']})
        self.s.put_fact(self.c,'goal',None,5,delete=True)
        with self.assertRaises(Conflict):self.s.finish_run(self.c,'op',{'artifact_ids':['a']})
    def test_new_attempt_key_cannot_repeat_unknown_business_effect(self):
        self.plan();self.s.start_run(self.b,'op1');self.s.unknown_run(self.c,'op1')
        with self.assertRaises(Conflict):self.s.plan_run(self.b,'op2','new-key',{'action':'draft'},4)
    def test_stable_business_effect_cannot_be_renamed_by_payload(self):
        self.s.plan_run(self.b,'o1','k1',{'action':'send','label':'old'},4,effect_id='send-one-application')
        with self.assertRaises(Conflict):self.s.plan_run(self.b,'o2','k2',{'action':'send','label':'new'},4,effect_id='send-one-application')
    def test_actual_task_id_renaming_not_independent_evidence(self):
        self.s.record_proof(self.c,'p1',{'task_id':'q1','prompt':'same'},'user','none',True,'e1')
        r=self.s.record_proof(self.c,'p2',{'task_id':'q2','prompt':'same'},'user','none',True,'e2')
        self.assertEqual(r['assessment'],'assisted_or_repeated_or_not_passed')
    def test_spend_overrun_is_recorded_and_blocks_future_budget(self):
        self.s.set_budget(self.c,'w','cost_micro',100)
        self.s.reserve(self.b,'r','w','cost_micro',100)
        result=self.s.settle(self.c,'r',120)
        self.assertTrue(result['overrun']);self.assertEqual(result['remaining'],-20)
        self.assertEqual(self.s.budget_used(self.c,'w','cost_micro'),120)
        with self.assertRaises(Conflict):self.s.reserve(self.l,'r2','w','cost_micro',1)
    def test_interrupted_migration_repairs_null_effect_identity(self):
        self.plan();self.s.db.execute('UPDATE runs SET effect_id=NULL')
        self.s.close();self.s=Store(self.path)
        self.assertIsNotNone(self.s.run(self.c,'op1')['effect_id'])
        with self.assertRaises(Conflict):self.s.plan_run(self.b,'op2','another',{'action':'draft'},4)
    def test_same_idempotency_key_cannot_change_business_identity(self):
        self.s.plan_run(self.b,'o1','k',{},4,effect_id='business-A')
        with self.assertRaises(Conflict):self.s.plan_run(self.b,'o2','k',{},4,effect_id='business-B')
    def test_boolean_context_revision_rejected(self):
        with self.assertRaises(ValueError):self.s.current(self.c,True)
    def test_granted_learning_output_can_feed_breakthrough(self):
        self.artifact('practice','practice',self.l)
        self.artifact('revised','plan',self.b,['fact:goal','artifact:practice'])
        self.assertEqual(self.s.artifact(self.c,'revised')['state'],'current')

if __name__=='__main__':unittest.main()
