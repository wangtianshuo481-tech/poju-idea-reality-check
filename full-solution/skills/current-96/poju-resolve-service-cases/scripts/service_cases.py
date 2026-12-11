"""Local service-case material and event ledger. No external service operations.

The host must authenticate sources before passing events. host_verified is an
input assertion, not a credential or a provider signature implementation.
"""
import argparse
import copy
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

GOALS = {"refund", "cancel", "reschedule", "receive", "service_result"}
SOURCES = {"merchant_api", "merchant_message", "bank_record", "user_observation", "host_tool", "host_control"}
CONTROLS = {"user_pause", "user_stop", "user_resume"}
EVENTS = CONTROLS | {"request_sent", "case_accepted", "promise_recorded", "merchant_closed", "request_timeout",
                    "handoff_requested", "handoff_confirmed", "handoff_released", "refund_processed",
                    "refund_received", "cancellation_confirmed", "appointment_changed", "document_received",
                    "service_result_observed", "request_declined"}


def text(value, field):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Nonempty {field} required")
    return value


def instant(value):
    result = datetime.fromisoformat(text(value, "timezone-aware timestamp").replace("Z", "+00:00"))
    if result.tzinfo is None:
        raise ValueError("Timestamp must include timezone")
    return result.astimezone(timezone.utc)


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()).hexdigest()


def positive_int(value):
    return type(value) is int and value > 0


def create_case(raw):
    case = copy.deepcopy(raw)
    for field in ["case_id", "merchant_id", "merchant_name", "resource_id", "goal_summary", "as_of"]:
        text(case.get(field), field)
    instant(case["as_of"])
    if not positive_int(case.get("action_revision")):
        raise ValueError("Positive action_revision required")
    goal = case.get("goal", {})
    if goal.get("kind") not in GOALS:
        raise ValueError("Explicit goal kind required")
    if not isinstance(goal.get("expected", {}), dict):
        raise ValueError("goal.expected must be an object")
    goal.setdefault("expected", {})
    if case.get("deadline"):
        instant(case["deadline"])
    if case.get("external_case_id") is not None:
        text(case["external_case_id"], "external_case_id")
    if type(case.get("host_auto_reply_authorized", False)) is not bool:
        raise ValueError("Explicit boolean host_auto_reply_authorized required")
    if not isinstance(case.get("facts", []), list) or not isinstance(case.get("evidence", []), list):
        raise ValueError("facts and evidence must be lists")
    for fact in case.get("facts", []):
        text(fact.get("text"), "fact text")
        if type(fact.get("confirmed")) is not bool:
            raise ValueError("Each fact needs explicit confirmed boolean")
    for proof in case.get("evidence", []):
        text(proof.get("id"), "evidence id"); text(proof.get("description"), "evidence description")
    return summarize({"schema": "poju.service-cases.v1", "case": case, "events": {}, "test_events": {}})


def validate_event(event, case, as_of):
    for field in ["event_id", "case_id", "merchant_id", "resource_id", "occurred_at", "received_at", "evidence_ref"]:
        text(event.get(field), field)
    if event.get("type") not in EVENTS or event.get("source") not in SOURCES:
        raise ValueError("Unknown event type or source")
    if event.get("host_verified") is not True:
        raise ValueError("Host must verify source before ingestion; no local provider authentication")
    if type(event.get("is_test")) is not bool:
        raise ValueError("Explicit is_test boolean required")
    for field in ["case_id", "merchant_id", "resource_id", "action_revision"]:
        if event.get(field) != case[field] or (field == "action_revision" and not positive_int(event.get(field))):
            raise ValueError(f"Event {field} does not match the current action")
    occurred, received = instant(event["occurred_at"]), instant(event["received_at"])
    if occurred > received or received > instant(as_of):
        raise ValueError("Future or inconsistent event timestamps")
    if not isinstance(event.get("data", {}), dict):
        raise ValueError("Event data must be an object")
    if event["type"] in CONTROLS and event["source"] != "host_control":
        raise ValueError("User control must come from the host's current user-control channel")
    if event["type"] in {"handoff_confirmed", "handoff_released"}:
        if event["source"] not in {"merchant_api", "host_tool"} or not event.get("data", {}).get("transfer_ref"):
            raise ValueError("Actual thread-control receipt required")


def event_fingerprint(event):
    # Retransmission receipt time can differ; substantive event content cannot.
    return fingerprint({k: v for k, v in event.items() if k != "received_at"})


def event_key(event):
    return json.dumps([event["source"], event["event_id"]], separators=(",", ":"))


def missing_fields(case):
    goal, expected = case["goal"]["kind"], case["goal"]["expected"]
    missing = []
    if goal == "refund":
        if not positive_int(expected.get("amount_minor")): missing.append("goal.expected.amount_minor")
        if not expected.get("currency"): missing.append("goal.expected.currency")
    elif goal == "reschedule":
        if not expected.get("start_at"): missing.append("goal.expected.start_at")
        else: instant(expected["start_at"])
    elif goal == "receive" and not expected.get("document_type"):
        missing.append("goal.expected.document_type")
    elif goal == "service_result" and not expected.get("result_code"):
        missing.append("goal.expected.result_code")
    return missing


def summarize(raw):
    state = copy.deepcopy(raw)
    case = state["case"]
    now = instant(case["as_of"])
    events = sorted(state["events"].values(), key=lambda e: (instant(e["occurred_at"]), event_key(e)))
    # Equal-time control conflicts fail closed; source IDs are not chronology.
    controls = [e for e in events if e["type"] in CONTROLS]
    control = "active"
    if controls:
        last_time = max(instant(e["occurred_at"]) for e in controls)
        types = {e["type"] for e in controls if instant(e["occurred_at"]) == last_time}
        control = "stopped" if "user_stop" in types else "paused" if "user_pause" in types else "active"
    external_ids = {case["external_case_id"]} if case.get("external_case_id") else set()
    for e in events:
        if e["type"] == "case_accepted":
            if e["source"] not in {"merchant_api", "merchant_message", "host_tool"}:
                raise ValueError("Case acceptance needs a service receipt")
            text(e.get("external_case_id"), "accepted external_case_id")
            external_ids.add(e["external_case_id"])
    if len(external_ids) > 1:
        raise ValueError("Conflicting external service-case identity")
    external_id = next(iter(external_ids), None)
    # Accept pre-acknowledgement request events; all later receipts must bind.
    accepted_times = [instant(e["occurred_at"]) for e in events if e["type"] == "case_accepted"]
    accepted_at = min(accepted_times) if accepted_times else None
    for e in events:
        supplied = e.get("external_case_id")
        if supplied is not None and external_id is not None and supplied != external_id:
            raise ValueError("Receipt external_case_id mismatch")
        binding_required = bool(case.get("external_case_id")) or (accepted_at is not None and instant(e["occurred_at"]) >= accepted_at)
        if binding_required and e["type"] not in CONTROLS and e["type"] not in {"request_sent", "request_timeout", "handoff_requested"} and not supplied:
            raise ValueError("Post-acceptance receipt must carry external_case_id")
    thread_owner, handoff_pending = "agent", False
    stage = "prepared"
    needs_reconciliation = False
    observed = []
    receipts = []
    result_rejections = []
    refunds = {}
    complete = False
    goal, expected = case["goal"]["kind"], case["goal"]["expected"]
    missing = missing_fields(case)
    for e in events:
        t, d = e["type"], e.get("data", {})
        if t in CONTROLS: continue
        observed.append({"event_id": e["event_id"], "type": t, "evidence_ref": e["evidence_ref"], "occurred_at": e["occurred_at"]})
        if t == "request_sent": stage = "requested"
        elif t == "case_accepted": stage = "accepted"; needs_reconciliation = False
        elif t in {"promise_recorded", "refund_processed"}: stage = "promised"
        elif t == "merchant_closed": stage = "merchant_closed"
        elif t == "request_declined": stage = "declined"
        elif t == "request_timeout": needs_reconciliation = True
        elif t == "handoff_requested": handoff_pending = True
        elif t == "handoff_confirmed": thread_owner = "human"; handoff_pending = False
        elif t == "handoff_released": thread_owner = "agent"; handoff_pending = False
        qualifies = False
        if t == "refund_received" and goal == "refund":
            if e["source"] not in {"bank_record", "user_observation"}:
                result_rejections.append({"event_id": e["event_id"], "reason": "merchant_processing_is_not_receipt_of_money"})
            elif not positive_int(d.get("amount_minor")) or not d.get("transaction_id") or not d.get("currency"):
                result_rejections.append({"event_id": e["event_id"], "reason": "refund_amount_currency_or_transaction_missing"})
            elif d["currency"] != expected.get("currency"):
                result_rejections.append({"event_id": e["event_id"], "reason": "currency_mismatch"})
            else:
                tid = str(d["transaction_id"])
                if tid in refunds and refunds[tid]["amount_minor"] != d["amount_minor"]:
                    raise ValueError("Conflicting amount for the same bank transaction")
                refunds[tid] = {"amount_minor": d["amount_minor"], "event_id": e["event_id"], "evidence_ref": e["evidence_ref"]}
                qualifies = not missing and sum(x["amount_minor"] for x in refunds.values()) >= expected["amount_minor"]
        elif t == "cancellation_confirmed" and goal == "cancel":
            if e["source"] in {"merchant_api", "merchant_message", "host_tool", "user_observation"} and d.get("effective_at"):
                effective = instant(d["effective_at"])
                cutoff = instant(expected["effective_before"]) if expected.get("effective_before") else None
                mode = expected.get("cancel_mode", "terminate_service")
                result_now = (effective <= now) if mode == "terminate_service" else (d.get("renewal_disabled") is True) if mode == "stop_renewal" else False
                qualifies = result_now and (cutoff is None or effective <= cutoff)
        elif t == "appointment_changed" and goal == "reschedule":
            if not missing and d.get("appointment_id") == case["resource_id"] and d.get("start_at") and e["source"] in {"merchant_api", "merchant_message", "host_tool", "user_observation"}:
                qualifies = instant(d["start_at"]) == instant(expected["start_at"])
        elif t == "document_received" and goal == "receive":
            qualifies = not missing and d.get("document_type") == expected["document_type"] and bool(d.get("document_id")) and bool(d.get("content_ref")) and e["source"] in {"host_tool", "user_observation"}
        elif t == "service_result_observed" and goal == "service_result":
            qualifies = not missing and d.get("result_code") == expected["result_code"] and bool(d.get("result_ref")) and e["source"] in {"host_tool", "user_observation"}
        if qualifies:
            complete = True
            receipts.append({"event_id": e["event_id"], "type": t, "evidence_ref": e["evidence_ref"]})
    if complete: stage = "actual_result_observed"; needs_reconciliation = False
    thread_receipts = [e for e in events if e["type"] in {"handoff_confirmed", "handoff_released"}]
    if thread_receipts:
        latest = max(instant(e["occurred_at"]) for e in thread_receipts)
        if len({e["type"] for e in thread_receipts if instant(e["occurred_at"]) == latest}) > 1:
            # An event ID is not an order proof. Hold automatic replies on ties.
            thread_owner, handoff_pending = "human", True
    deadline_due = bool(case.get("deadline") and instant(case["deadline"]) <= now and not complete)
    auto_allowed = bool(case.get("host_auto_reply_authorized", False) and control == "active" and thread_owner == "agent" and not handoff_pending and not needs_reconciliation and not complete)
    if complete: next_step = "核对并保存已取得的结果凭据；是否结束由本人决定。"
    elif control != "active": next_step = "保留当前材料和新回执；等待本人明确继续，不自动恢复。"
    elif thread_owner == "human" or handoff_pending: next_step = "将现有事实、诉求和待办交给人工；核对接管状态，不重复自动回复。"
    elif needs_reconciliation: next_step = "先查询原动作或受理编号是否成功；结果不明时不盲重发。"
    elif missing: next_step = "已有材料可先使用；仅补当前结果核对所需字段：" + "、".join(missing)
    elif stage in {"promised", "merchant_closed"}: next_step = "核对实际到账、有效取消、改期或取得凭据；商户承诺/关单仍不是本人结果。"
    else: next_step = "使用当前材料沿获准入口继续，并保存发送/受理回执。"
    state["status"] = {"control": control, "stage": stage, "external_case_id": external_id, "thread_owner": thread_owner,
                       "handoff_pending": handoff_pending, "needs_reconciliation": needs_reconciliation,
                       "completed": complete, "deadline_due": deadline_due,
                       "automatic_reply_allowed_by_local_policy": auto_allowed,
                       "missing_result_fields": missing, "refund_received_minor": sum(x["amount_minor"] for x in refunds.values()),
                       "matching_result_receipts": receipts, "nonmatching_result_observations": result_rejections,
                       "next_step": next_step}
    state["observations"] = observed
    state["boundary"] = "Local reference only. Host-supplied assertions do not authenticate providers or grant tool permissions; no send/call/submit/refund occurred."
    return state


def ingest(previous, incoming, as_of):
    state = copy.deepcopy(previous)
    if state.get("schema") != "poju.service-cases.v1": raise ValueError("Unsupported case schema")
    if instant(as_of) < instant(state["case"]["as_of"]): raise ValueError("as_of cannot move backwards")
    state["case"]["as_of"] = as_of
    results = []
    for event in incoming:
        e = copy.deepcopy(event)
        validate_event(e, state["case"], as_of)
        target = state["test_events"] if e["is_test"] else state["events"]
        key = event_key(e)
        if key in target:
            if event_fingerprint(target[key]) != event_fingerprint(e):
                raise ValueError("Same event identity has conflicting content")
            results.append({"event_id": e["event_id"], "status": "duplicate_test" if e["is_test"] else "duplicate"})
            continue
        target[key] = e
        results.append({"event_id": e["event_id"], "status": "isolated_test" if e["is_test"] else "observed"})
    state = summarize(state)
    state["last_ingest"] = results
    return state


def material_packet(state):
    state = summarize(state)
    c, s = state["case"], state["status"]
    confirmed = [f["text"] for f in c.get("facts", []) if f["confirmed"]]
    unconfirmed = [f["text"] for f in c.get("facts", []) if not f["confirmed"]]
    facts = "\n".join("- " + v for v in confirmed) or "- 当前未提供已确认的事实。"
    evidence = "\n".join("- " + p["id"] + "：" + p["description"] for p in c.get("evidence", [])) or "- 尚无材料清单。"
    draft = f"您好，关于{c['resource_id']}，我希望{c['goal_summary']}。\n\n以下是已确认的情况：\n{facts}\n\n可提供的凭据：\n{evidence}\n\n请确认本事项的受理编号、下一步所需材料与预计处理时间。"
    if c.get("acceptable_alternative"): draft += "\n若原请求无法办理，可接受的替代是：" + c["acceptable_alternative"]
    draft += "\n谢谢。"
    packet = f"# 办理材料包\n\n事项：{c['case_id']}\n\n服务方：{c['merchant_name']}\n\n目标：{c['goal_summary']}\n\n动作版本：{c['action_revision']}\n\n当前状态：{s['stage']}；用户控制：{s['control']}；线程：{s['thread_owner']}\n\n受理编号：{s['external_case_id'] or '尚未取得'}\n\n## 已确认事实\n\n{facts}\n\n## 凭据清单\n\n{evidence}\n\n## 待核内容\n\n" + ("\n".join("- " + v for v in unconfirmed) or "- 无新增待核事实。") + f"\n\n结果核对缺项：{'、'.join(s['missing_result_fields']) or '当前字段齐备，仍需真实凭据'}\n\n下一步：{s['next_step']}\n\n## 沟通稿\n\n{draft}\n\n此文件为本地可编辑材料，未发送或代办。\n"
    handoff = f"事项{c['case_id']}；资源{c['resource_id']}；动作版本{c['action_revision']}；外部编号{s['external_case_id'] or '未知'}。目标：{c['goal_summary']}。状态{s['stage']}。仍需：{s['next_step']}。用户控制{s['control']}，请保留。"
    return {"packet_markdown": packet, "message_draft": draft, "handoff_summary": handoff, "status": s}


def write_new(path, value, json_output=True):
    with Path(path).open("x", encoding="utf-8") as f:
        if json_output: json.dump(value, f, ensure_ascii=False, indent=2, allow_nan=False)
        else: f.write(value)
        f.write("\n")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="command", required=True)
    create = sub.add_parser("create", help="Create a local case from supplied facts")
    create.add_argument("--input", required=True); create.add_argument("--output", required=True)
    update = sub.add_parser("ingest", help="Ingest host-verified observations; no provider authentication")
    update.add_argument("--state", required=True); update.add_argument("--input", required=True); update.add_argument("--as-of", required=True); update.add_argument("--output", required=True)
    packet = sub.add_parser("packet", help="Create editable case materials and draft")
    packet.add_argument("--state", required=True); packet.add_argument("--output", required=True)
    a = p.parse_args()
    if a.command == "create":
        result = create_case(json.loads(Path(a.input).read_text()))
    elif a.command == "ingest":
        state, raw = json.loads(Path(a.state).read_text()), json.loads(Path(a.input).read_text())
        result = ingest(state, raw["events"] if isinstance(raw, dict) else raw, a.as_of)
    else:
        result = material_packet(json.loads(Path(a.state).read_text()))
        if Path(a.output).suffix.lower() == ".md":
            write_new(a.output, result["packet_markdown"], False)
            print(json.dumps({"output": a.output, "kind": "editable_markdown", "external_action": "not_executed"}))
            return
    write_new(a.output, result)
    print(json.dumps({"output": a.output, "external_action": "not_executed"}))


if __name__ == "__main__":
    main()
