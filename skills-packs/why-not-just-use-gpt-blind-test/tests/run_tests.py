#!/usr/bin/env python3
"""Self-contained tests: all inputs generated in a temp dir. Stdlib only."""
import copy, json, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "blind_compare.py"
BASE = json.loads((ROOT / "examples" / "synthetic_protocol.json").read_text(encoding="utf-8"))
results = []


def run(*a):
    return subprocess.run([sys.executable, str(SCRIPT), *map(str, a)],
                          capture_output=True, text=True)


def check(name, ok, detail=""):
    results.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  {detail[:300]}"))


def scenario(tmp, name, protocol, votes=None, mutate_after_prepare=None):
    d = tmp / name; d.mkdir()
    p = d / "protocol.json"; p.write_text(json.dumps(protocol), encoding="utf-8")
    r = run("prepare", p, "--out-dir", d / "run", "--seed", 7)
    if votes is None or r.returncode != 0:
        return r, d
    if mutate_after_prepare:
        q = copy.deepcopy(protocol); mutate_after_prepare(q)
        p.write_text(json.dumps(q), encoding="utf-8")
    v = d / "votes.json"; v.write_text(json.dumps(votes), encoding="utf-8")
    return run("score", p, d / "run" / "key.json", v), d


def votes(choices, independent=True, reason="criterion 1"):
    return {"reviewer": {"id": "r1", "independent": independent},
            "votes": [{"task_id": t, "choice": c, "reason": reason} for t, c in choices]}


with tempfile.TemporaryDirectory() as td:
    tmp = Path(td)
    # seed 7 mapping (verified by test 1): t1 A=product, t2 A=product, t3 A=baseline
    r, d = scenario(tmp, "prepare", BASE)
    key = json.loads((d / "run" / "key.json").read_text())
    packet = (d / "run" / "blind_packet.md").read_text()
    check("prepare ok, per-task mapping, packet has no side labels",
          r.returncode == 0 and key["mapping"]["t3"]["A"] == "baseline"
          and "product_output" not in packet and "baseline_output" not in packet, r.stdout + r.stderr)

    r, _ = scenario(tmp, "nowinner", BASE, votes([("t1", "A"), ("t2", "tie"), ("t3", "A")]))
    check("fair protocol, 1-1-1 -> no winner, limits in output",
          "no winner" in r.stdout and "not evidence anyone will pay" in r.stdout, r.stdout)

    r, _ = scenario(tmp, "productwins", BASE, votes([("t1", "A"), ("t2", "A"), ("t3", "B")]))
    check("margin met -> product met your preregistered rule (not 'better')",
          "product met your preregistered rule" in r.stdout, r.stdout)

    r, _ = scenario(tmp, "baselinewins", BASE, votes([("t1", "B"), ("t2", "B"), ("t3", "A")]))
    check("baseline can win and says bare AI was enough",
          "bare AI was enough" in r.stdout, r.stdout)

    r, _ = scenario(tmp, "tamper", BASE, votes([("t1", "A"), ("t2", "A"), ("t3", "B")]),
                    mutate_after_prepare=lambda q: q.update(acceptance_criteria=["be nice"]))
    check("criteria edited after prepare -> BLOCKED by hash",
          "BLOCKED" in r.stdout and "hash does not match" in r.stdout, r.stdout)

    p = copy.deepcopy(BASE); p["preregistered"] = False
    r, _ = scenario(tmp, "nopre", p, votes([("t1", "A"), ("t2", "A"), ("t3", "B")]))
    check("not preregistered -> BLOCKED", "BLOCKED" in r.stdout and "not preregistered" in r.stdout, r.stdout)

    p = copy.deepcopy(BASE); p["tasks"][0]["heldout"] = "unknown"
    r, _ = scenario(tmp, "seen", p, votes([("t1", "A"), ("t2", "A"), ("t3", "B")]))
    check("heldout unknown -> BLOCKED", "heldout is not true" in r.stdout, r.stdout)

    p = copy.deepcopy(BASE); p["conditions"]["product"]["tools"] = "web search"
    r, _ = scenario(tmp, "confound", p, votes([("t1", "A"), ("t2", "A"), ("t3", "B")]))
    check("unequal tools claimed as skill increment -> BLOCKED",
          "whole-system comparison" in r.stdout, r.stdout)

    p["comparison_type"] = "system"
    r, _ = scenario(tmp, "system", p, votes([("t1", "A"), ("t2", "A"), ("t3", "B")]))
    check("same diff declared as system -> allowed, diff named",
          "BLOCKED" not in r.stdout and "differed on: tools" in r.stdout, r.stdout)

    p = copy.deepcopy(BASE); p["tasks"][1]["product_output"] += " by MyProductName"
    r, _ = scenario(tmp, "leak", p, votes([("t1", "A"), ("t2", "A"), ("t3", "B")]))
    check("forbidden term in output -> blind broken BLOCKED", "blind is broken" in r.stdout, r.stdout)

    r, _ = scenario(tmp, "dropped", BASE, votes([("t1", "A"), ("t2", "A")]))
    check("dropped task -> cherry-picking BLOCKED", "cherry-picking" in r.stdout, r.stdout)

    r, _ = scenario(tmp, "selfgrade", BASE,
                    votes([("t1", "A"), ("t2", "A"), ("t3", "B")], independent=False))
    check("non-independent reviewer -> BLOCKED", "independent is not true" in r.stdout, r.stdout)

    p = copy.deepcopy(BASE); del p["decision_rule"]
    r, _ = scenario(tmp, "norule", p, votes([("t1", "A"), ("t2", "A"), ("t3", "B")]))
    check("no decision rule -> BLOCKED, no invented default",
          "supplies no default threshold" in r.stdout, r.stdout)

    p = copy.deepcopy(BASE); p["tasks"][0]["baseline_output"] = ""
    r, _ = scenario(tmp, "emptyout", p)
    check("missing baseline output -> exit 1, no fabrication",
          r.returncode == 1 and "do not fabricate" in r.stderr, r.stderr)

    bad = tmp / "bad.json"; bad.write_text("{nope")
    check("invalid JSON -> exit 2", run("prepare", bad).returncode == 2)
    top = tmp / "top.json"; top.write_text("[]")
    r = run("prepare", top)
    check("top-level list -> clean exit 1, no traceback",
          r.returncode == 1 and "Traceback" not in r.stderr, r.stderr)

passed = sum(ok for _, ok in results)
print(f"\n{passed}/{len(results)} PASS")
sys.exit(0 if passed == len(results) else 1)
