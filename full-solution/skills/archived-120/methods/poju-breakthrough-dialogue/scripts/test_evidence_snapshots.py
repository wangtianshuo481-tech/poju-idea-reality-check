"""Regressions for evidence snapshots; synthetic local SQLite only."""
import sqlite3
import tempfile
import unittest
from pathlib import Path
from poju_runtime import Scope, connect, put_document, search_evidence, validate_model_proposal


class EvidenceSnapshots(unittest.TestCase):
    def setUp(self):
        self.db=connect(':memory:');self.scope=Scope('account','case','avatar',1)

    def tearDown(self): self.db.close()

    def doc(self,**changes):
        value=dict(id='rule',title='Eligibility rule',summary='Eligibility requires examination.',
                   family='source',reading_level='body',reading_status='read',
                   eligible_uses=['empirical_support','current_rule'],scope_type='public',verified_current=True)
        value.update(changes);put_document(self.db,value);return value

    def proposal(self,receipt):
        return dict(reply='Eligibility needs review.',questions=[],evidence_ids=['rule'],retrieval_receipt_id=receipt)

    def test_replaced_summary_invalidates_old_receipt(self):
        self.doc();r=search_evidence(self.db,'Eligibility',self.scope,'empirical_support')
        self.doc(summary='Eligibility does not require examination.')
        self.assertFalse(validate_model_proposal(self.db,self.scope,self.proposal(r['receipt_id']))['valid_structure'])

    def test_replaced_body_invalidates_old_receipt(self):
        self.doc(content='Original complete passage.')
        r=search_evidence(self.db,'Eligibility',self.scope,'empirical_support')
        self.doc(content='Replaced complete passage.')
        self.assertFalse(validate_model_proposal(self.db,self.scope,self.proposal(r['receipt_id']))['valid_structure'])

    def test_direct_sql_change_also_invalidates_receipt(self):
        self.doc();r=search_evidence(self.db,'Eligibility',self.scope,'empirical_support')
        self.db.execute("UPDATE documents SET summary='Changed out of band' WHERE id='rule'")
        self.assertFalse(validate_model_proposal(self.db,self.scope,self.proposal(r['receipt_id']))['valid_structure'])

    def test_fresh_receipt_accepts_snapshot_without_certifying_truth(self):
        self.doc();r=search_evidence(self.db,'Eligibility',self.scope,'empirical_support')
        v=validate_model_proposal(self.db,self.scope,self.proposal(r['receipt_id']))
        self.assertTrue(v['valid_structure']);self.assertTrue(v['evidence_snapshot_verified'])
        self.assertFalse(v['semantics_verified']);self.assertFalse(v['real_world_effect_verified'])

    def test_identical_upsert_preserves_content_bound_receipt(self):
        self.doc();r=search_evidence(self.db,'Eligibility',self.scope,'empirical_support');self.doc()
        self.assertTrue(validate_model_proposal(self.db,self.scope,self.proposal(r['receipt_id']))['valid_structure'])

    def test_flags_require_real_bool(self):
        for field in ['verified_current','revoked']:
            for value in ['false','true',0,1,None,[],{}]:
                with self.subTest(field=field,value=value),self.assertRaises(ValueError): self.doc(**{field:value})

    def test_false_does_not_support_current_rule(self):
        self.doc(verified_current=False)
        self.assertEqual(search_evidence(self.db,'Eligibility',self.scope,'current_rule')['results'],[])

    def test_legacy_receipt_needs_new_retrieval(self):
        self.doc();r=search_evidence(self.db,'Eligibility',self.scope,'empirical_support')
        self.db.execute('UPDATE turn_receipts SET document_versions=NULL WHERE receipt_id=?',(r['receipt_id'],))
        self.assertFalse(validate_model_proposal(self.db,self.scope,self.proposal(r['receipt_id']))['valid_structure'])

    def test_missing_body_version_is_not_filled_from_current_document(self):
        self.doc();r=search_evidence(self.db,'Eligibility',self.scope,'empirical_support')
        self.db.execute("UPDATE turn_receipts SET document_versions='{}' WHERE receipt_id=?",(r['receipt_id'],))
        self.assertFalse(validate_model_proposal(self.db,self.scope,self.proposal(r['receipt_id']))['valid_structure'])


if __name__=='__main__': unittest.main()
