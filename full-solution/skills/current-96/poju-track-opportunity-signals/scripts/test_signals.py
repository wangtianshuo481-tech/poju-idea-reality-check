import copy
import unittest
from signals import canonical_url, entity_key, evaluate, process


def fixture():
    context = {"as_of": "2026-11-30T12:00:00Z", "available_minutes": 20, "available_cost": 10}
    item = {"observation_id": "obs-1", "issuer_id": "org:example", "opportunity_id": "role-7",
            "title": "虚构公开机会", "checked_at": "2026-11-30T11:00:00Z", "source_updated_at": "2026-11-30T10:00:00Z",
            "deadline": "2026-12-02T09:00:00+09:00", "open_status": True,
            "eligibility_rules_complete": True, "eligibility": [{"key": "region", "verified": True, "matches": True}],
            "relevant_to_goal": True, "next_step_minutes": 15, "next_step_cost": 0, "next_step": "准备真实经历摘要", "route": "apply",
            "evidence": [{"kind": "official_listing", "url": "https://example.org/jobs?id=7&utm_source=social",
                          "read_scope": "虚构完整规则fixture，未真实抓取", "checked_at": "2026-11-30T11:00:00Z",
                          "issuer_id": "org:example", "opportunity_id": "role-7"}]}
    return context, item


class Signals(unittest.TestCase):
    def test_ready_is_only_choice(self):
        c, i = fixture(); r = evaluate(i, c)
        self.assertEqual(r["status"], "ready_to_choose")
        self.assertEqual(r["recognition_or_outcome"], "not_observed")

    def test_social_is_lead(self):
        c, i = fixture(); i["evidence"][0]["kind"] = "social_post"
        self.assertIn("primary_current_rules_missing", evaluate(i, c)["reasons"])

    def test_unknown_qualification(self):
        c, i = fixture(); i["eligibility"][0]["matches"] = None
        self.assertEqual(evaluate(i, c)["status"], "needs_check")

    def test_hard_qualification_failure(self):
        c, i = fixture(); i["eligibility"][0]["matches"] = False
        self.assertEqual(evaluate(i, c)["status"], "excluded")

    def test_timezone_cutoff(self):
        c, i = fixture(); i["deadline"] = "2026-11-30T20:59:00+09:00"
        self.assertIn("expired", evaluate(i, c)["reasons"])

    def test_naive_deadline_rejected(self):
        c, i = fixture(); i["deadline"] = "2026-12-01T10:00:00"
        with self.assertRaises(ValueError): evaluate(i, c)

    def test_capacity(self):
        c, i = fixture(); c["available_minutes"] = 10
        self.assertIn("capacity_or_cost_exceeded", evaluate(i, c)["reasons"])

    def test_stale_primary(self):
        c, i = fixture(); i["checked_at"] = i["source_updated_at"] = i["evidence"][0]["checked_at"] = "2026-11-01T10:00:00Z"
        self.assertIn("source_stale", evaluate(i, c)["reasons"])

    def test_duplicate_rechecks_control(self):
        c, i = fixture(); a = process({"context": c, "items": [i]})
        c["control"] = "paused"; b = process({"context": c, "items": [i]}, a["ledger"])
        self.assertEqual(b["results"][0]["ingest"], "duplicate")
        self.assertIn("user_control_stopped", b["results"][0]["reasons"])

    def test_reused_observation_conflict(self):
        c, i = fixture(); a = process({"context": c, "items": [i]})
        i["title"] = "changed"
        with self.assertRaises(ValueError): process({"context": c, "items": [i]}, a["ledger"])

    def test_old_version_cannot_reopen(self):
        c, i = fixture(); i["open_status"] = False; a = process({"context": c, "items": [i]})
        i["observation_id"] = "old"; i["source_updated_at"] = "2026-11-29T10:00:00Z"; i["open_status"] = True
        b = process({"context": c, "items": [i]}, a["ledger"])
        self.assertEqual(b["results"][0]["status"], "excluded")
        self.assertEqual(b["results"][0]["ingest"], "older_observation_ignored")

    def test_same_version_conflict(self):
        c, i = fixture(); a = process({"context": c, "items": [i]})
        i["observation_id"] = "new"; i["open_status"] = False
        with self.assertRaises(ValueError): process({"context": c, "items": [i]}, a["ledger"])

    def test_source_identity_mismatch(self):
        c, i = fixture(); i["evidence"][0]["issuer_id"] = "other"
        self.assertIn("primary_current_rules_missing", evaluate(i, c)["reasons"])

    def test_identity_collision_and_tracking(self):
        self.assertNotEqual(entity_key({"issuer_id": "a:b", "opportunity_id": "c"}), entity_key({"issuer_id": "a", "opportunity_id": "b:c"}))
        self.assertEqual(canonical_url("https://example.org/a?id=7&utm_medium=x#top"), "https://example.org/a?id=7")

    def test_nonfinite_budget_unknown(self):
        c, i = fixture(); c["available_cost"] = float("nan")
        self.assertIn("capacity_or_cost_unknown", evaluate(i, c)["reasons"])

    def test_future_source_rejected(self):
        c, i = fixture(); i["source_updated_at"] = "2026-12-01T10:00:00Z"
        with self.assertRaises(ValueError): evaluate(i, c)

    def test_cost_currency_not_implicitly_converted(self):
        c, i = fixture(); i["next_step_cost"] = 1; i["cost_currency"] = "USD"; c["cost_currency"] = "JPY"
        self.assertIn("cost_currency_unknown_or_mismatch", evaluate(i, c)["reasons"])

    def test_older_recheck_not_replace_fresher(self):
        c, i = fixture(); a = process({"context": c, "items": [i]})
        i["observation_id"] = "older-check"; i["checked_at"] = i["evidence"][0]["checked_at"] = "2026-11-30T10:30:00Z"
        b = process({"context": c, "items": [i]}, a["ledger"])
        self.assertEqual(b["ledger"]["records"][entity_key(i)]["checked_at"], "2026-11-30T11:00:00Z")


if __name__ == "__main__":
    unittest.main()
