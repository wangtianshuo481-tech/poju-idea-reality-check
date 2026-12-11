#!/usr/bin/env python3
"""Behavior checks of the local reference path, without external accounts."""
import base64
import importlib.util
import json
import hmac
import hashlib
import io
import sys
import tempfile
import unittest
from email import policy
from email.parser import BytesParser
from pathlib import Path

sys.dont_write_bytecode = True
from runtime import ReceiptStore, canonical, capacity_slots, make_artifact, qualify, timestamp

KEY = b'local-fixture-verification-key-only'
NOW = '2026-11-30T09:00:00+09:00'


class WorkflowChecks(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.root=Path(self.tmp.name)
        self.context={'tenant':'fixture-owner','case_id':'case-1'}
        self.dbpath=self.root/'receipts.sqlite'
        self.store=ReceiptStore(self.dbpath,KEY)
        self.store.register(self.context,'a1','v1','email','redacted@example.com',{'body':'prepared'})
        self.store.bind_external_id(self.context,'a1','gmail:message-1')

    def tearDown(self):
        self.store.close();self.tmp.cleanup()

    def event(self,kind='accepted',**changes):
        event={'tenant':'fixture-owner','case_id':'case-1','action_id':'a1','event_id':kind,
               'kind':kind,'occurred_at':'2026-11-30T00:00:00+00:00','channel':'email',
               'recipient':'redacted@example.com','external_id':'gmail:message-1','revision':'v1'}
        event.update(changes)
        return event

    def ingest(self,event,context=None):
        sig=hmac.new(KEY,canonical(event),hashlib.sha256).hexdigest()
        return self.store.ingest(context or self.context,event,sig)

    def test_mail_acceptance_does_not_claim_delivery_or_reply(self):
        result=self.ingest(self.event())
        self.assertEqual(result['facts'],['accepted'])
        self.assertFalse(result['observed_human_reply'])
        self.assertFalse(result['observed_meeting_held'])

    def test_test_callback_and_automatic_reply_are_not_human_success(self):
        self.ingest(self.event(is_test=True))
        result=self.ingest(self.event('auto_reply'))
        self.assertEqual(result['facts'],['auto_reply'])
        self.assertEqual(result['test_event_count'],1)
        with self.assertRaises(ValueError):self.ingest(self.event('human_reply',is_auto_reply=True))

    def test_verified_human_reply_is_observed_without_claiming_meeting(self):
        result=self.ingest(self.event('human_reply',is_auto_reply=False))
        self.assertTrue(result['observed_human_reply'])
        self.assertFalse(result['observed_meeting_held'])

    def test_bad_signature_cannot_create_external_facts(self):
        with self.assertRaises(ValueError):self.store.ingest(self.context,self.event(),'invalid')
        self.assertEqual(self.store.view(self.context,'a1')['event_count'],0)

    def test_scope_recipient_operation_revision_and_workflow_are_checked(self):
        for field,value in [('tenant','other'),('case_id','other'),('recipient','redacted@example.com'),
                            ('external_id','gmail:another'),('revision','v2'),('channel','calendar'),
                            ('kind','meeting_held')]:
            with self.subTest(field=field):
                with self.assertRaises(ValueError):self.ingest(self.event(**{field:value}))
        self.assertEqual(self.store.view(self.context,'a1')['event_count'],0)

    def test_duplicate_event_is_idempotent_and_different_payload_is_rejected(self):
        event=self.event()
        self.assertFalse(self.ingest(event)['duplicate'])
        self.assertTrue(self.ingest(event)['duplicate'])
        self.assertEqual(self.store.view(self.context,'a1')['event_count'],1)
        with self.assertRaises(ValueError):self.ingest(self.event(kind='bounced',event_id='accepted'))

    def test_unsubscribe_stops_same_recipient_in_other_cases_and_survives_restart(self):
        self.ingest(self.event('unsubscribed'))
        second={'tenant':'fixture-owner','case_id':'case-2'}
        self.store.register(second,'a2','v1','email','redacted@example.com',{'body':'another draft'})
        self.assertTrue(self.store.view(second,'a2')['future_contact_suppressed'])
        self.store.close();self.store=ReceiptStore(self.dbpath,KEY)
        self.assertTrue(self.store.view(second,'a2')['future_contact_suppressed'])

    def test_late_real_receipt_is_kept_but_does_not_resume_contact(self):
        self.store.pause(self.context,'a1')
        result=self.ingest(self.event())
        self.assertIn('accepted',result['facts'])
        self.assertTrue(result['future_contact_suppressed'])

    def test_changed_draft_needs_another_action_identity(self):
        with self.assertRaises(ValueError):
            self.store.register(self.context,'a1','v2','email','redacted@example.com',{'body':'changed'})

    def test_booking_cancel_out_of_order_does_not_claim_attendance(self):
        c={'tenant':'fixture-owner','case_id':'meeting'}
        self.store.register(c,'book','v1','calendar','redacted@example.com',{'start':'2026-12-01'},workflow='calendar')
        self.store.bind_external_id(c,'book','cal:booking-1')
        common={'tenant':c['tenant'],'case_id':c['case_id'],'action_id':'book','revision':'v1',
                'channel':'calendar','recipient':'redacted@example.com','external_id':'cal:booking-1'}
        cancelled={**common,'kind':'booking_cancelled','event_id':'cancel','occurred_at':'2026-11-30T01:00:00+00:00'}
        created={**common,'kind':'booking_created','event_id':'create','occurred_at':'2026-11-30T00:00:00+00:00'}
        self.ingest(cancelled,c);result=self.ingest(created,c)
        self.assertFalse(result['booking_current']);self.assertFalse(result['observed_meeting_held'])

    def test_application_approval_does_not_become_received_money(self):
        c={'tenant':'fixture-owner','case_id':'grant'}
        self.store.register(c,'apply','v1','application','redacted@example.com',{'form':'current'},workflow='application')
        self.store.bind_external_id(c,'apply','application:1')
        event={'tenant':c['tenant'],'case_id':c['case_id'],'action_id':'apply','revision':'v1','channel':'application',
               'recipient':'redacted@example.com','external_id':'application:1','kind':'application_approved',
               'event_id':'approved','occurred_at':'2026-11-30T00:00:00+00:00'}
        result=self.ingest(event,c)
        self.assertFalse(result['observed_resource_received'])

    def test_qualification_unknown_blocked_and_closed_are_distinct(self):
        self.assertEqual(qualify([{'name':'license','satisfied':None}],NOW)['status'],'unknown')
        self.assertEqual(qualify([{'name':'license','satisfied':False,'source':'official'}],NOW)['status'],'blocked')
        self.assertEqual(qualify([{'name':'license','satisfied':True,'source':'official'}],NOW,
                                '2026-11-29T23:59:00+09:00')['status'],'closed')
        self.assertEqual(qualify([{'name':'license','satisfied':True}],NOW)['status'],'unknown')
        with self.assertRaises(ValueError):qualify([{'name':'license','satisfied':1,'source':'official'}],NOW)

    def test_calendar_respects_care_buffer_current_time_and_duplicate_windows(self):
        windows=[{'start':'2026-11-30T09:00:00+09:00','end':'2026-11-30T12:00:00+09:00'}]*2
        busy=[{'start':'2026-11-30T01:00:00+00:00','end':'2026-11-30T01:30:00+00:00'}]
        result=capacity_slots(windows,busy,45,before_buffer=15,after_buffer=15,now='2026-11-30T09:15:00+09:00')
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]['start'],'2026-11-30T01:45:00+00:00')
        self.assertEqual(result[0]['end'],'2026-11-30T02:30:00+00:00')

    def test_naive_or_impossible_time_is_not_silently_assumed(self):
        with self.assertRaises(ValueError):timestamp('2026-11-30T10:00:00')
        with self.assertRaises(ValueError):capacity_slots([{'start':NOW,'end':NOW}],[],20)

    def test_email_is_real_mime_with_current_body_and_attachment_version(self):
        attachment=self.root/'sample.txt';attachment.write_text('first')
        payload={'sender':'redacted@example.com','recipient':'redacted@example.com','subject':'讨论一份小样',
                 'body':'请看附件中当前版本的小样。若不方便，也可以直接拒绝。',
                 'attachments':[{'path':str(attachment)}],'filename':'outreach'}
        first=make_artifact('email',payload,self.root/'artifacts')
        message=BytesParser(policy=policy.default).parsebytes(Path(first['files'][0]['path']).read_bytes())
        self.assertIn('当前版本',message.get_body(preferencelist=('plain',)).get_content())
        self.assertEqual(len(list(message.iter_attachments())),1)
        request=json.loads(Path(first['files'][1]['path']).read_text())
        raw=request['request']['message']['raw'];raw+='='*((-len(raw))%4)
        self.assertIn(b'MIME-Version',base64.urlsafe_b64decode(raw))
        attachment.write_text('second')
        second=make_artifact('email',payload,self.root/'artifacts')
        self.assertNotEqual(first['artifact_id'],second['artifact_id'])
        self.assertEqual(first['external_effect'],'not_executed')

    def test_user_edited_file_is_preserved(self):
        payload={'sender':'redacted@example.com','recipient':'redacted@example.com','subject':'Subject','body':'Body'}
        first=make_artifact('email',payload,self.root/'artifacts')
        old=Path(first['files'][0]['path']);old.write_text('USER EDIT')
        second=make_artifact('email',payload,self.root/'artifacts')
        self.assertEqual(old.read_text(),'USER EDIT')
        self.assertNotEqual(second['files'][0]['path'],str(old))

    def test_email_header_injection_and_output_path_escape_are_rejected(self):
        for changes in [{'subject':'hello\r\nBcc: redacted@example.com'},{'filename':'../other'}]:
            payload={'sender':'redacted@example.com','recipient':'redacted@example.com','subject':'Subject','body':'Body',**changes}
            with self.assertRaises(ValueError):make_artifact('email',payload,self.root/'artifacts')

    def test_ics_has_utc_times_and_utf8_safe_folding(self):
        result=make_artifact('calendar',{'title':'跨时区讨论；保留照护时间'*12,'start':'2026-12-01T10:00:00+09:00',
                'end':'2026-12-01T10:30:00+09:00','created_at':NOW},self.root/'artifacts')
        data=Path(result['files'][0]['path']).read_bytes()
        for line in data.split(b'\r\n'):
            self.assertLessEqual(len(line),75);line.decode('utf-8')
        self.assertIn(b'DTSTART:20261201T010000Z',data)
        self.assertIn(b'METHOD:PUBLISH',data)
        self.assertEqual(result['external_effect'],'not_executed')

    def test_document_is_editable_not_a_picture(self):
        result=make_artifact('document',{'title':'申请条件说明','sections':[{'heading':'已确认条件','body':'材料来自本人当前版本；资格仍按正式规则核对。'}]},self.root/'artifacts')
        self.assertTrue(any(x['path'].endswith('.md') for x in result['files']))
        self.assertTrue(all(Path(x['path']).is_file() for x in result['files']))
        if importlib.util.find_spec('docx'):
            from docx import Document
            word=next(x for x in result['files'] if x['path'].endswith('.docx'))
            self.assertIn('已确认条件','\n'.join(p.text for p in Document(word['path']).paragraphs))


if __name__=='__main__':
    stream=io.StringIO()
    suite=unittest.defaultTestLoader.loadTestsFromTestCase(WorkflowChecks)
    result=unittest.TextTestRunner(stream=stream,verbosity=2).run(suite)
    print(stream.getvalue())
    print(json.dumps({'scope':'local_reference_behavior_only','tests_run':result.testsRun,
                      'failures':len(result.failures),'errors':len(result.errors),
                      'passed':result.wasSuccessful(),'external_accounts_used':0,'real_users':0}))
    sys.exit(0 if result.wasSuccessful() else 1)
