"""Meaningful integration checks using the actual supplied legacy Store, temporary data only."""
import argparse
import importlib.util
import tempfile
from pathlib import Path
import sys
import unittest
import host_bridge as bridge
from runtime import ReceiptStore
LEGACY=None

class BridgeChecks(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.store=LEGACY.Store(str(Path(self.tmp.name)/'host.sqlite'))
        self.controller=LEGACY.Context('fixture-account','fixture-case','controller')
        self.agent=LEGACY.Context('fixture-account','fixture-case','breakthrough')
        self.store.create_case(self.controller)
        self.envelope=bridge.action_envelope(1,'email','redacted@example.com',{'body_sha256':'fixture','attachments':[]})
        self.store.plan_run(self.agent,'action-1','attempt-1',self.envelope,1,effect_id='effect-1')
        self.receipts=ReceiptStore(Path(self.tmp.name)/'receipt.sqlite',b'fixture-secret-0123456789')
    def tearDown(self):
        self.receipts.close(); self.store.close(); self.tmp.cleanup()
    def test_original_identity_survives_without_dispatch(self):
        binding=bridge.check_binding(self.store,self.controller,'action-1',self.envelope)
        view=bridge.register_projection(self.receipts,binding)
        self.assertEqual(binding['context'],{'tenant':'fixture-account','case_id':'fixture-case'})
        self.assertEqual(binding['business_effect_id'],'effect-1'); self.assertEqual(view['action_id'],'action-1')
        self.assertEqual(view['facts'],[]); self.assertEqual(self.store.run(self.controller,'action-1')['state'],'planned')
    def test_changed_attachment_does_not_rebind_original_run(self):
        altered={**self.envelope,'artifact':{'body_sha256':'fixture','attachments':['changed']}}
        with self.assertRaises(ValueError): bridge.check_binding(self.store,self.controller,'action-1',altered)
    def test_pause_blocks_binding(self):
        self.store.pause(self.controller)
        with self.assertRaises(ValueError): bridge.check_binding(self.store,self.controller,'action-1',self.envelope)
        self.assertEqual(self.store.run(self.controller,'action-1')['state'],'cancelled')
    def test_actual_host_revision_change_blocks_stale_run(self):
        self.store.put_fact(self.controller,'condition',{'kind':'fixture'},1)
        with self.assertRaises(ValueError): bridge.check_binding(self.store,self.controller,'action-1',self.envelope)
    def test_unknown_external_effect_cannot_redispatch(self):
        self.store.start_run(self.agent,'action-1'); self.store.unknown_run(self.controller,'action-1')
        with self.assertRaises(ValueError): bridge.check_binding(self.store,self.controller,'action-1',self.envelope)
    def test_agent_and_other_account_cannot_claim_controller_access(self):
        with self.assertRaises(ValueError): bridge.check_binding(self.store,self.agent,'action-1',self.envelope)
        with self.assertRaises(ValueError): bridge.check_binding(self.store,LEGACY.Context('other','fixture-case','controller'),'action-1',self.envelope)

if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--legacy-store',required=True)
    args,remaining=parser.parse_known_args()
    spec=importlib.util.spec_from_file_location('poju_existing_store',args.legacy_store)
    LEGACY=importlib.util.module_from_spec(spec); sys.modules[spec.name]=LEGACY; spec.loader.exec_module(LEGACY)
    unittest.main(argv=[sys.argv[0]]+remaining,verbosity=2)
