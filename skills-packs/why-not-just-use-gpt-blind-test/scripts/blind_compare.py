#!/usr/bin/env python3
"""Blind same-task comparison: your product/skill vs a bare general AI.

Mechanical only. It does NOT call any model, judge quality, or invent a
statistical threshold. You run both sides yourself, preregister the criteria
and the win rule, and get an independent reviewer to vote blind.

  prepare  protocol.json -> blind_packet.md (for the reviewer) + key.json (keep away from them)
  score    protocol.json + key.json + votes.json -> verdict, or BLOCKED with reasons

The key stores a SHA-256 of the protocol, so criteria / tasks / outputs /
decision rule edited after `prepare` are detected at `score` time.
Stdlib only, no network.
"""
import argparse, hashlib, json, random, sys
from pathlib import Path

COND_FIELDS = ("model", "tools", "input", "budget", "retries")
CHOICES = ("A", "B", "tie", "unable")


def load(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        print(f"error: file not found: {path}", file=sys.stderr); sys.exit(2)
    except json.JSONDecodeError as e:
        print(f"error: invalid JSON in {path}: {e}", file=sys.stderr); sys.exit(2)
    if not isinstance(data, dict):
        print(f"error: top level of {path} must be a JSON object", file=sys.stderr); sys.exit(1)
    return data


def canonical_hash(data):
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":")).encode("utf-8")).hexdigest()


def validate_protocol(p):
    """Structural errors that make the file unusable at all (exit 1)."""
    errs = []
    if not str(p.get("claim", "")).strip():
        errs.append("claim is empty: state the one difference being tested")
    tasks = p.get("tasks")
    if not isinstance(tasks, list) or not tasks:
        errs.append("tasks must be a non-empty list")
        tasks = []
    seen = set()
    for t in tasks:
        if not isinstance(t, dict):
            errs.append("each task must be an object"); continue
        tid = str(t.get("id", "")).strip()
        if not tid:
            errs.append("a task has no id")
        elif tid in seen:
            errs.append(f"duplicate task id: {tid}")
        seen.add(tid)
        for f in ("prompt", "product_output", "baseline_output"):
            if not str(t.get(f, "")).strip():
                errs.append(f"task {tid or '?'}: {f} is empty (run both sides first; do not fabricate an output)")
    if p.get("comparison_type") not in ("skill_increment", "system"):
        errs.append('comparison_type must be "skill_increment" or "system"')
    return errs


def gate_problems(p):
    """Fairness problems. A packet can still be made, but no win may be claimed."""
    bad = []
    if p.get("preregistered") is not True:
        bad.append("not preregistered: criteria/decision rule were not fixed before seeing outputs")
    crit = p.get("acceptance_criteria")
    if not isinstance(crit, list) or not [c for c in crit if str(c).strip()]:
        bad.append("acceptance_criteria is empty")
    rule = p.get("decision_rule") if isinstance(p.get("decision_rule"), dict) else {}
    for f in ("min_tasks", "win_margin"):
        v = rule.get(f)
        if not isinstance(v, int) or isinstance(v, bool) or v < 1:
            bad.append(f"decision_rule.{f} must be an integer >= 1, chosen by you in advance "
                       "(this tool supplies no default threshold)")
    tasks = p.get("tasks") or []
    if isinstance(rule.get("min_tasks"), int) and len(tasks) < rule["min_tasks"]:
        bad.append(f"only {len(tasks)} task(s), below your own min_tasks={rule['min_tasks']}")
    for t in tasks:
        if isinstance(t, dict) and t.get("heldout") is not True:
            bad.append(f"task {t.get('id','?')}: heldout is not true (seen during development, or unknown)")
    cond = p.get("conditions") if isinstance(p.get("conditions"), dict) else {}
    prod = cond.get("product") if isinstance(cond.get("product"), dict) else {}
    base = cond.get("baseline") if isinstance(cond.get("baseline"), dict) else {}
    diffs = []
    for f in COND_FIELDS:
        a, b = str(prod.get(f, "")).strip(), str(base.get(f, "")).strip()
        if not a or not b:
            bad.append(f"conditions.{f} missing on one or both sides (unknown is not 'equal')")
        elif a != b:
            diffs.append(f)
    if diffs and p.get("comparison_type") == "skill_increment":
        bad.append("conditions differ on " + ", ".join(diffs) +
                   ": that is a whole-system comparison, not the skill's own increment; "
                   'either match them or set comparison_type to "system"')
    terms = [str(x).strip() for x in (p.get("forbidden_terms") or []) if str(x).strip()]
    for t in tasks:
        if not isinstance(t, dict):
            continue
        for side in ("product_output", "baseline_output"):
            text = str(t.get(side, "")).lower()
            for term in terms:
                if term.lower() in text:
                    bad.append(f"task {t.get('id','?')}: an output contains forbidden term "
                               f"{term!r} - the blind is broken")
    return bad, diffs


def cmd_prepare(args):
    p = load(args.protocol)
    errs = validate_protocol(p)
    if errs:
        for e in errs:
            print(f"error: {e}", file=sys.stderr)
        return 1
    bad, _ = gate_problems(p)
    rng = random.Random(args.seed) if args.seed is not None else random.SystemRandom()
    out = Path(args.out_dir); out.mkdir(parents=True, exist_ok=True)
    mapping, lines = {}, []
    lines += [f"# Blind review packet: {p.get('title') or 'same-task comparison'}", "",
              "Generated by a local script in an AI-assisted skill pack. You are not told which",
              "side produced A or B, and the assignment differs per task. Judge only against",
              "the criteria below. `tie` and `unable` are valid answers; do not force a winner.", "",
              "## Criteria (fixed before this packet was made)", ""]
    lines += [f"- {c}" for c in (p.get("acceptance_criteria") or []) if str(c).strip()] or ["- (none recorded)"]
    lines.append("")
    for t in p["tasks"]:
        product_is_a = rng.random() < 0.5
        mapping[t["id"]] = {"A": "product" if product_is_a else "baseline",
                            "B": "baseline" if product_is_a else "product"}
        a = t["product_output"] if product_is_a else t["baseline_output"]
        b = t["baseline_output"] if product_is_a else t["product_output"]
        lines += [f"## Task {t['id']}", "", "### Prompt", "", str(t["prompt"]), "",
                  "### Output A", "", str(a), "", "### Output B", "", str(b), ""]
    lines += ["## Return this JSON", "", "```json",
              json.dumps({"reviewer": {"id": "your-id", "independent": True},
                          "votes": [{"task_id": t["id"], "choice": "A|B|tie|unable",
                                     "reason": "which criterion decided it"} for t in p["tasks"]]},
                         ensure_ascii=False, indent=2), "```", ""]
    (out / "blind_packet.md").write_text("\n".join(lines), encoding="utf-8")
    (out / "key.json").write_text(json.dumps(
        {"protocol_sha256": canonical_hash(p), "mapping": mapping},
        ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {out/'blind_packet.md'} (give to reviewer)")
    print(f"wrote {out/'key.json'} (do NOT give to reviewer)")
    if bad:
        print("\nWARNING - as it stands, no win can be claimed from this protocol:")
        for x in bad:
            print(f"- {x}")
    return 0


def cmd_score(args):
    p, key, v = load(args.protocol), load(args.key), load(args.votes)
    errs = validate_protocol(p)
    if errs:
        for e in errs:
            print(f"error: {e}", file=sys.stderr)
        return 1
    bad, diffs = gate_problems(p)
    if key.get("protocol_sha256") != canonical_hash(p):
        bad.append("protocol hash does not match key.json: the protocol was edited after "
                   "prepare (criteria, tasks, outputs or rule may have moved)")
    mapping = key.get("mapping") if isinstance(key.get("mapping"), dict) else {}
    reviewer = v.get("reviewer") if isinstance(v.get("reviewer"), dict) else {}
    if reviewer.get("independent") is not True:
        bad.append("reviewer.independent is not true (the maker, or the same model grading "
                   "itself, is not an independent blind reviewer)")
    votes = v.get("votes") if isinstance(v.get("votes"), list) else []
    ids = [t["id"] for t in p["tasks"]]
    seen, counts = {}, {"product": 0, "baseline": 0, "tie": 0, "unable": 0}
    for vote in votes:
        if not isinstance(vote, dict):
            bad.append("a vote is not an object"); continue
        tid, choice = vote.get("task_id"), vote.get("choice")
        if tid not in ids:
            bad.append(f"vote for unknown task {tid!r}"); continue
        if tid in seen:
            bad.append(f"duplicate vote for task {tid}"); continue
        seen[tid] = vote
        if choice not in CHOICES:
            bad.append(f"task {tid}: choice must be one of {CHOICES}"); continue
        if choice in ("A", "B") and not str(vote.get("reason", "")).strip():
            bad.append(f"task {tid}: a winning vote needs a reason naming the criterion")
        if choice in ("tie", "unable"):
            counts[choice] += 1
        else:
            side = (mapping.get(tid) or {}).get(choice)
            if side in ("product", "baseline"):
                counts[side] += 1
            else:
                bad.append(f"task {tid}: key.json has no mapping for {choice}")
    for tid in ids:
        if tid not in seen:
            bad.append(f"task {tid} has no vote: dropping a task after seeing outputs is cherry-picking")

    rule = p.get("decision_rule") if isinstance(p.get("decision_rule"), dict) else {}
    scope = ("the skill's own increment" if p.get("comparison_type") == "skill_increment"
             else "the whole system as configured (not the skill alone)")
    print(f"# Blind comparison result: {p.get('title') or p.get('claim')}\n")
    print("Produced by a local script in an AI-assisted skill pack. Counts come only from the")
    print("votes file supplied; no model was called and no quality was judged here.\n")
    print(f"- Claim tested: {p.get('claim')}")
    print(f"- Scope: {scope}" + (f"; conditions differed on: {', '.join(diffs)}" if diffs else ""))
    print(f"- Tasks: {len(ids)}; reviewer: {reviewer.get('id','unknown')} (one reviewer, v1)")
    print(f"- Raw counts: product {counts['product']}, baseline {counts['baseline']}, "
          f"tie {counts['tie']}, unable {counts['unable']}")
    print(f"- Your preregistered rule: min_tasks={rule.get('min_tasks')}, win_margin={rule.get('win_margin')}\n")
    if bad:
        print("## Verdict: BLOCKED - no win can be claimed\n")
        for x in bad:
            print(f"- {x}")
        print("\nThe raw counts above are descriptive only. Fix the protocol, use fresh held-out")
        print("tasks, and rerun; do not publish these counts as an advantage.")
        return 0
    margin = counts["product"] - counts["baseline"]
    if margin >= rule["win_margin"]:
        verdict = (f"product met your preregistered rule on these {len(ids)} tasks "
                   f"(margin {margin} >= {rule['win_margin']})")
    elif -margin >= rule["win_margin"]:
        verdict = (f"baseline met your preregistered rule on these {len(ids)} tasks "
                   f"(margin {-margin} >= {rule['win_margin']}) - the bare AI was enough here")
    else:
        verdict = f"no winner under your preregistered rule (margin {margin}, needed {rule['win_margin']})"
    print(f"## Verdict: {verdict}\n")
    print("Limits, same paragraph as the verdict: these tasks, this reviewer, these conditions,")
    print("this date. It is not a market result, not a success rate, and not evidence anyone will pay.")
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("prepare", help="make blind_packet.md + key.json")
    a.add_argument("protocol"); a.add_argument("--out-dir", default="blind_run")
    a.add_argument("--seed", type=int, default=None,
                   help="reproducible assignment for tests only; anyone who knows the seed can unblind")
    a.set_defaults(fn=cmd_prepare)
    b = sub.add_parser("score", help="tally votes, or block the claim with reasons")
    b.add_argument("protocol"); b.add_argument("key"); b.add_argument("votes")
    b.set_defaults(fn=cmd_score)
    args = ap.parse_args()
    sys.exit(args.fn(args))


if __name__ == "__main__":
    main()
