import copy
import unittest
import tempfile
from pathlib import Path
from service_cases import create_case, ingest, material_packet, write_new


def fixture(kind="refund"):
    expected = {"refund": {"amount_minor": 10000, "currency": "JPY"}, "cancel": {},
                "reschedule": {"start_at": "2026-12-02T10:00:00+09:00"},
                "receive": {"document_type": "approval_notice"}, "service_result": {"result_code": "repair_works"}}[kind]
    return create_case({"case_id": "fiction-case-7", "merchant_id": "fiction-shop-1", "merchant_name": "虚构商户",
                        "resource_id": "order-9", "action_revision": 2, "goal_summary": "退回重复扣款",
                        "goal": {"kind": kind, "expected": expected}, "as_of": "2026-11-30T12:00:00Z",
                        "host_auto_reply_authorized": True,
                        "facts": [{"text": "有一笔重复扣款。", "confirmed": True}, {"text": "可能另有手续费。", "confirmed": False}],
                        "evidence": [{"id": "ev-1", "description": "虚构对账单，未提供真实账户"}]})


def event(kind, event_id="e-1", at="2026-11-30T11:00:00Z", source="merchant_api", **data):
    return {"event_id": event_id, "case_id": "fiction-case-7", "merchant_id": "fiction-shop-1", "resource_id": "order-9",
            "action_revision": 2, "type": kind, "source": source, "host_verified": True, "is_test": False,
            "occurred_at": at, "received_at": "2026-11-30T12:00:00Z", "evidence_ref": "fiction-evidence-" + event_id,
            "data": data}


def apply(state, *events):
    return ingest(state, list(events), "2026-11-30T12:00:00Z")


class ServiceCases(unittest.TestCase):
    def test_materials_keep_unknown_facts_separate(self):
        p = material_packet(fixture())
        self.assertIn("重复扣款", p["message_draft"])
        self.assertNotIn("可能另有手续费", p["message_draft"])
        self.assertIn("可能另有手续费", p["packet_markdown"])

    def test_missing_amount_does_not_prevent_draft(self):
        s = fixture(); del s["case"]["goal"]["expected"]["amount_minor"]
        p = material_packet(s)
        self.assertIn("goal.expected.amount_minor", p["status"]["missing_result_fields"])
        self.assertIn("沟通稿", p["packet_markdown"])

    def test_promise_and_closed_are_not_refund(self):
        s = apply(fixture(), event("promise_recorded"), event("merchant_closed", "e-2", at="2026-11-30T11:10:00Z"))
        self.assertFalse(s["status"]["completed"])
        self.assertEqual(s["status"]["stage"], "merchant_closed")

    def test_merchant_processing_not_bank_receipt(self):
        s = apply(fixture(), event("refund_received", amount_minor=10000, currency="JPY", transaction_id="tx-1"))
        self.assertFalse(s["status"]["completed"])
        self.assertEqual(s["status"]["refund_received_minor"], 0)

    def test_bank_receipt_completes_refund(self):
        s = apply(fixture(), event("refund_received", source="bank_record", amount_minor=10000, currency="JPY", transaction_id="tx-1"))
        self.assertTrue(s["status"]["completed"])

    def test_partial_refunds_accumulate_and_duplicate_transaction_not_twice(self):
        s = apply(fixture(), event("refund_received", source="bank_record", amount_minor=5000, currency="JPY", transaction_id="tx-1"))
        self.assertFalse(s["status"]["completed"])
        s = apply(s, event("refund_received", "again", source="bank_record", amount_minor=5000, currency="JPY", transaction_id="tx-1"))
        self.assertEqual(s["status"]["refund_received_minor"], 5000)
        s = apply(s, event("refund_received", "other", source="bank_record", amount_minor=5000, currency="JPY", transaction_id="tx-2"))
        self.assertTrue(s["status"]["completed"])

    def test_currency_mismatch(self):
        s = apply(fixture(), event("refund_received", source="bank_record", amount_minor=10000, currency="USD", transaction_id="tx-1"))
        self.assertFalse(s["status"]["completed"])

    def test_conflicting_bank_transaction(self):
        s = apply(fixture(), event("refund_received", source="bank_record", amount_minor=5000, currency="JPY", transaction_id="tx-1"))
        with self.assertRaises(ValueError): apply(s, event("refund_received", "different", source="bank_record", amount_minor=6000, currency="JPY", transaction_id="tx-1"))

    def test_duplicate_transport_time_is_idempotent(self):
        e = event("request_sent"); e["received_at"] = "2026-11-30T11:30:00Z"
        s = apply(fixture(), e); e["received_at"] = "2026-11-30T12:00:00Z"
        s = apply(s, e)
        self.assertEqual(s["last_ingest"][0]["status"], "duplicate")
        self.assertEqual(len(s["events"]), 1)

    def test_duplicate_changed_content_rejected(self):
        e = event("request_sent"); s = apply(fixture(), e); e["data"]["changed"] = True
        with self.assertRaises(ValueError): apply(s, e)

    def test_test_event_isolated(self):
        e = event("refund_received", source="bank_record", amount_minor=10000, currency="JPY", transaction_id="tx-1"); e["is_test"] = True
        s = apply(fixture(), e)
        self.assertFalse(s["status"]["completed"])
        self.assertEqual(len(s["events"]), 0)
        self.assertEqual(len(s["test_events"]), 1)

    def test_wrong_case_merchant_resource_revision_rejected(self):
        for field, value in [("case_id", "other"), ("merchant_id", "other"), ("resource_id", "other"), ("action_revision", 1)]:
            with self.subTest(field=field):
                e = event("request_sent"); e[field] = value
                with self.assertRaises(ValueError): apply(fixture(), e)

    def test_unverified_rejected(self):
        e = event("request_sent"); e["host_verified"] = False
        with self.assertRaises(ValueError): apply(fixture(), e)

    def test_late_result_observed_while_paused(self):
        s = apply(fixture(), event("user_pause", source="host_control", at="2026-11-30T11:30:00Z"))
        s = apply(s, event("refund_received", "late-result", source="bank_record", amount_minor=10000, currency="JPY", transaction_id="tx-1"))
        self.assertTrue(s["status"]["completed"])
        self.assertEqual(s["status"]["control"], "paused")
        self.assertFalse(s["status"]["automatic_reply_allowed_by_local_policy"])

    def test_old_resume_does_not_override_stop(self):
        s = apply(fixture(), event("user_stop", source="host_control", at="2026-11-30T11:30:00Z"))
        s = apply(s, event("user_resume", "old-resume", source="host_control"))
        self.assertEqual(s["status"]["control"], "stopped")

    def test_timeout_requires_reconciliation(self):
        s = apply(fixture(), event("request_timeout"))
        self.assertTrue(s["status"]["needs_reconciliation"])
        self.assertFalse(s["status"]["automatic_reply_allowed_by_local_policy"])
        self.assertIn("不盲重发", s["status"]["next_step"])

    def test_older_timeout_does_not_override_later_acceptance(self):
        ack = event("case_accepted", at="2026-11-30T11:30:00Z"); ack["external_case_id"] = "ticket-5"
        s = apply(fixture(), ack)
        s = apply(s, event("request_timeout", "old-timeout"))
        self.assertFalse(s["status"]["needs_reconciliation"])

    def test_handoff_request_not_confirmed_ownership(self):
        s = apply(fixture(), event("handoff_requested"))
        self.assertEqual(s["status"]["thread_owner"], "agent")
        self.assertTrue(s["status"]["handoff_pending"])
        self.assertFalse(s["status"]["automatic_reply_allowed_by_local_policy"])

    def test_real_handoff_blocks_auto_reply(self):
        s = apply(fixture(), event("handoff_confirmed", transfer_ref="transfer-1"))
        self.assertEqual(s["status"]["thread_owner"], "human")
        self.assertFalse(s["status"]["automatic_reply_allowed_by_local_policy"])

    def test_casual_message_not_thread_receipt(self):
        with self.assertRaises(ValueError): apply(fixture(), event("handoff_confirmed", source="merchant_message", transfer_ref="said-will-transfer"))

    def test_external_identity_conflict(self):
        ack = event("case_accepted"); ack["external_case_id"] = "ticket-5"
        s = apply(fixture(), ack)
        r = event("promise_recorded", "promise", at="2026-11-30T11:30:00Z"); r["external_case_id"] = "ticket-other"
        with self.assertRaises(ValueError): apply(s, r)

    def test_known_external_identity_required_on_result(self):
        s = fixture(); s["case"]["external_case_id"] = "ticket-5"
        e = event("refund_received", source="bank_record", amount_minor=10000, currency="JPY", transaction_id="tx-1")
        with self.assertRaises(ValueError): apply(s, e)

    def test_same_time_thread_conflict_holds_automation(self):
        s = apply(fixture(), event("handoff_confirmed", "a", transfer_ref="transfer-1"), event("handoff_released", "z", transfer_ref="transfer-2"))
        self.assertEqual(s["status"]["thread_owner"], "human")
        self.assertFalse(s["status"]["automatic_reply_allowed_by_local_policy"])

    def test_output_never_overwrites_existing_file(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "kept.json"; p.write_text("user-edited")
            with self.assertRaises(FileExistsError): write_new(p, {"new": True})
            self.assertEqual(p.read_text(), "user-edited")

    def test_cancel_requires_actual_effect_or_stop_renewal(self):
        e = event("cancellation_confirmed", effective_at="2026-12-30T10:00:00Z", renewal_disabled=True)
        s = apply(fixture("cancel"), e); self.assertFalse(s["status"]["completed"])
        s = fixture("cancel"); s["case"]["goal"]["expected"]["cancel_mode"] = "stop_renewal"
        self.assertTrue(apply(s, e)["status"]["completed"])

    def test_reschedule_requires_exact_slot_and_appointment(self):
        s = apply(fixture("reschedule"), event("appointment_changed", appointment_id="order-9", start_at="2026-12-02T01:00:00Z"))
        self.assertTrue(s["status"]["completed"])
        s = apply(fixture("reschedule"), event("appointment_changed", appointment_id="other", start_at="2026-12-02T01:00:00Z"))
        self.assertFalse(s["status"]["completed"])

    def test_verified_confirmation_email_completes_reschedule(self):
        s = fixture("reschedule"); s["case"]["external_case_id"] = "booking-confirmed"
        e = event("appointment_changed", source="merchant_message", appointment_id="order-9", start_at="2026-12-02T10:00:00+09:00")
        e["external_case_id"] = "booking-confirmed"
        s = apply(s, e)
        self.assertTrue(s["status"]["completed"])
        self.assertEqual(next(iter(s["events"].values()))["source"], "merchant_message")

    def test_unverified_confirmation_email_rejected(self):
        e = event("appointment_changed", source="merchant_message", appointment_id="order-9", start_at="2026-12-02T10:00:00+09:00")
        e["host_verified"] = False
        with self.assertRaises(ValueError): apply(fixture("reschedule"), e)

    def test_confirmation_email_wrong_booking_not_complete(self):
        e = event("appointment_changed", source="merchant_message", appointment_id="another-booking", start_at="2026-12-02T10:00:00+09:00")
        s = apply(fixture("reschedule"), e)
        self.assertFalse(s["status"]["completed"])

    def test_confirmation_email_wrong_slot_not_complete(self):
        e = event("appointment_changed", source="merchant_message", appointment_id="order-9", start_at="2026-12-02T11:00:00+09:00")
        s = apply(fixture("reschedule"), e)
        self.assertFalse(s["status"]["completed"])

    def test_confirmation_email_needs_known_external_binding(self):
        s = fixture("reschedule"); s["case"]["external_case_id"] = "booking-confirmed"
        e = event("appointment_changed", source="merchant_message", appointment_id="order-9", start_at="2026-12-02T10:00:00+09:00")
        with self.assertRaises(ValueError): apply(s, e)
        e["external_case_id"] = "another-booking"
        with self.assertRaises(ValueError): apply(s, e)

    def test_email_promise_is_not_changed_appointment(self):
        e = event("promise_recorded", source="merchant_message", appointment_id="order-9", start_at="2026-12-02T10:00:00+09:00", text="会尽快安排改期")
        s = apply(fixture("reschedule"), e)
        self.assertFalse(s["status"]["completed"])

    def test_verified_cancellation_email_can_confirm_effect(self):
        e = event("cancellation_confirmed", source="merchant_message", effective_at="2026-11-30T11:00:00Z")
        self.assertTrue(apply(fixture("cancel"), e)["status"]["completed"])

    def test_document_requires_actual_content(self):
        s = apply(fixture("receive"), event("document_received", source="host_tool", document_type="approval_notice", document_id="doc-8"))
        self.assertFalse(s["status"]["completed"])
        s = apply(fixture("receive"), event("document_received", source="host_tool", document_type="approval_notice", document_id="doc-8", content_ref="downloaded-file-hash"))
        self.assertTrue(s["status"]["completed"])

    def test_service_result_requires_matching_result(self):
        s = apply(fixture("service_result"), event("service_result_observed", source="user_observation", result_code="appointment_booked", result_ref="seen"))
        self.assertFalse(s["status"]["completed"])
        s = apply(fixture("service_result"), event("service_result_observed", source="user_observation", result_code="repair_works", result_ref="seen"))
        self.assertTrue(s["status"]["completed"])

    def test_naive_time_and_future_event_rejected(self):
        e = event("request_sent"); e["occurred_at"] = "2026-11-30T11:00:00"
        with self.assertRaises(ValueError): apply(fixture(), e)
        e["occurred_at"] = "2026-12-01T11:00:00Z"
        with self.assertRaises(ValueError): apply(fixture(), e)

    def test_deadline_due_is_not_legal_conclusion(self):
        s = fixture(); s["case"]["deadline"] = "2026-11-30T20:59:00+09:00"
        p = material_packet(s)
        self.assertTrue(p["status"]["deadline_due"])
        self.assertFalse(p["status"]["completed"])


if __name__ == "__main__":
    unittest.main()
