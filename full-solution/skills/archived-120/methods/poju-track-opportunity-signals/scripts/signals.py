"""Local opportunity evaluation; no network, authentication, scheduling or sending."""
import argparse
import copy
import hashlib
import json
import math
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

PRIMARY = {"official_listing", "official_api"}
KINDS = PRIMARY | {"official_announcement", "social_post", "mirror", "search_snippet", "video_description", "transcript"}


def instant(value):
    if not isinstance(value, str):
        raise ValueError("Timezone-aware ISO timestamp required")
    result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if result.tzinfo is None:
        raise ValueError("Timezone-aware ISO timestamp required")
    return result.astimezone(timezone.utc)


def canonical_url(value):
    p = urlsplit(value)
    if p.scheme not in {"http", "https"} or not p.hostname or p.username or p.password:
        raise ValueError("Public http(s) source URL required")
    if p.hostname in {"localhost", "127.0.0.1", "::1"}:
        raise ValueError("Public source identity required")
    params = [(k, v) for k, v in parse_qsl(p.query, keep_blank_values=True)
              if not k.lower().startswith("utm_") and k.lower() not in {"fbclid", "gclid"}]
    # Keep business-significant query parameters, path case, scheme and port.
    return urlunsplit((p.scheme, p.netloc.lower(), p.path or "/", urlencode(sorted(params)), ""))


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def entity_key(item):
    pair = [item.get("issuer_id"), item.get("opportunity_id")]
    if any(not isinstance(v, str) or not v.strip() for v in pair):
        raise ValueError("Nonempty stable issuer and opportunity identities required")
    return json.dumps(pair, ensure_ascii=False, separators=(",", ":"))


def evaluate(item, context):
    now = instant(context["as_of"])
    if context.get("control", "active") not in {"active", "paused", "dismissed"}:
        raise ValueError("Unknown control state")
    key = entity_key(item)
    checked = instant(item["checked_at"])
    updated = instant(item["source_updated_at"])
    if checked > now or updated > checked:
        raise ValueError("Future or inconsistent source timestamps")
    evidence = item.get("evidence", [])
    if not isinstance(evidence, list) or not evidence:
        raise ValueError("At least one source required")
    for e in evidence:
        if e.get("kind") not in KINDS or not e.get("read_scope"):
            raise ValueError("Source kind and actual read scope required")
        canonical_url(e["url"])
        if instant(e["checked_at"]) > checked:
            raise ValueError("Evidence check cannot follow opportunity check")
    max_age = context.get("max_source_age_hours", 168)
    if isinstance(max_age, bool) or not isinstance(max_age, (int, float)) or not math.isfinite(max_age) or max_age <= 0:
        raise ValueError("Positive freshness window required")
    primary = [e for e in evidence if e["kind"] in PRIMARY
               and e.get("issuer_id") == item["issuer_id"]
               and e.get("opportunity_id") == item["opportunity_id"]
               and instant(e["checked_at"]) >= now - timedelta(hours=max_age)]
    reasons = []
    if not primary:
        reasons.append("primary_current_rules_missing")
    if now - checked > timedelta(hours=max_age):
        reasons.append("source_stale")
    if item.get("open_status") is False:
        reasons.append("closed")
    elif item.get("open_status") is not True:
        reasons.append("open_status_unknown")
    if item.get("deadline"):
        if instant(item["deadline"]) <= now:
            reasons.append("expired")
    elif item.get("no_deadline_confirmed") is not True:
        reasons.append("deadline_unknown")
    eligibility = item.get("eligibility")
    if not isinstance(eligibility, list) or item.get("eligibility_rules_complete") is not True:
        reasons.append("eligibility_rules_incomplete")
    for c in eligibility if isinstance(eligibility, list) else []:
        if not c.get("key") or c.get("verified") is not True or type(c.get("matches")) is not bool:
            reasons.append("eligibility_unknown")
        elif c["matches"] is False:
            reasons.append("ineligible")
    if item.get("relevant_to_goal") is not True:
        reasons.append("goal_relevance_unconfirmed")
    for field, limit in [("next_step_minutes", "available_minutes"), ("next_step_cost", "available_cost")]:
        need, have = item.get(field), context.get(limit)
        if isinstance(need, bool) or isinstance(have, bool) or not isinstance(need, (int, float)) or not isinstance(have, (int, float)) or not math.isfinite(need) or not math.isfinite(have) or need < 0 or have < 0:
            reasons.append("capacity_or_cost_unknown")
        elif need > have:
            reasons.append("capacity_or_cost_exceeded")
    if isinstance(item.get("next_step_cost"), (int, float)) and item["next_step_cost"] > 0:
        if not isinstance(item.get("cost_currency"), str) or not item["cost_currency"].strip() or item.get("cost_currency") != context.get("cost_currency"):
            reasons.append("cost_currency_unknown_or_mismatch")
    if context.get("control", "active") != "active":
        reasons.append("user_control_stopped")
    if item.get("dismissed") is True:
        reasons.append("dismissed")
    reasons = list(dict.fromkeys(reasons))
    excluded = any(r in reasons for r in ["closed", "expired", "ineligible", "dismissed"])
    status = "excluded" if excluded else "needs_check" if reasons else "ready_to_choose"
    route = item.get("route", "apply")
    if route not in {"apply", "outreach", "schedule", "learn", "review"}:
        raise ValueError("Unknown next-method route")
    return {"key": key, "title": item.get("title", ""), "status": status,
            "reasons": reasons, "next_method": route, "next_step": item.get("next_step", "核对当前入口"),
            "evidence_urls": list(dict.fromkeys(canonical_url(e["url"]) for e in evidence)),
            "source_updated_at": item["source_updated_at"], "checked_at": item["checked_at"],
            "actual_application_or_contact": "not_executed", "recognition_or_outcome": "not_observed"}


def semantic_facts(item):
    return {k: v for k, v in item.items() if k not in {"observation_id", "checked_at", "evidence"}}


def process(packet, previous=None):
    state = copy.deepcopy(previous or {"records": {}, "observations": {}})
    if not isinstance(state.get("records"), dict) or not isinstance(state.get("observations"), dict):
        raise ValueError("Invalid ledger")
    outputs = []
    for raw in packet["items"]:
        item = copy.deepcopy(raw)
        if not item.get("observation_id"):
            raise ValueError("Stable observation_id required")
        oid, fingerprint = item["observation_id"], digest(item)
        if oid in state["observations"]:
            if state["observations"][oid] != fingerprint:
                raise ValueError("Observation identity reused with different content")
            key = entity_key(item)
            result = evaluate(state["records"][key], packet["context"])
            result["ingest"] = "duplicate"
            outputs.append(result)
            continue
        result = evaluate(item, packet["context"])
        old = state["records"].get(result["key"])
        if old and (instant(item["source_updated_at"]) < instant(old["source_updated_at"]) or
                    (instant(item["source_updated_at"]) == instant(old["source_updated_at"]) and
                     digest(semantic_facts(old)) == digest(semantic_facts(item)) and instant(item["checked_at"]) < instant(old["checked_at"]))):
            result = evaluate(old, packet["context"])
            result["ingest"] = "older_observation_ignored"
        elif old and instant(item["source_updated_at"]) == instant(old["source_updated_at"]) and digest(semantic_facts(old)) != digest(semantic_facts(item)):
            raise ValueError("Conflicting facts at same source version; reconcile first")
        else:
            state["records"][result["key"]] = item
            result["ingest"] = "updated" if old else "new"
        state["observations"][oid] = fingerprint
        outputs.append(result)
    return {"schema": "poju.opportunity-signals.v1", "results": outputs, "ledger": state,
            "scope": "local evaluation of host-provided records; no network or identity authentication"}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--input", required=True, help="Structured JSON packet")
    p.add_argument("--previous", help="Previous result JSON")
    p.add_argument("--output", required=True, help="New output path, never overwritten")
    a = p.parse_args()
    packet = json.loads(Path(a.input).read_text())
    old = json.loads(Path(a.previous).read_text())["ledger"] if a.previous else None
    result = process(packet, old)
    with Path(a.output).open("x", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(json.dumps({"evaluated": len(result["results"]), "output": a.output}, ensure_ascii=False))


if __name__ == "__main__":
    main()
