#!/usr/bin/env python3
import json, subprocess, sys, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
S = ROOT / "scripts/project_triage.py"
def proj(name="A", **kw):
    p = {"name": name, "outcome": "o", "stranger_signals": None, "external_evidence": [],
         "critical_unknown": "u", "sunk_cost": "很多", "preserve": ["文件"],
         "next_test": {"action": "a", "hours": 2, "observable_signal": "s",
                       "stop_line": "双0停", "stop_triggered": False}}
    p.update(kw); return p
def run(data, raw=None):
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
        f.write(raw if raw is not None else json.dumps(data, ensure_ascii=False)); path = f.name
    r = subprocess.run([sys.executable, str(S), path], capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr
B = {"boundary": {"available_hours": 6, "hard_limits": []}}
ev = lambda s: [{"source": "x", "finding": "f", "stance": s, "url": "https://example.invalid", "limitation": "l"}]
cases = []
def case(name, cond): cases.append((name, bool(cond)))
c,o = run({**B, "projects":[proj()]}); case("single eligible, unknown not 0", c==0 and "只有一个可跑" in o and "| unknown |" in o)
p=proj(); p["next_test"]["stop_triggered"]=True
c,o = run({**B,"projects":[p]}); case("stop line beats sunk cost", c==0 and "暂停" in o and "沉没成本不构成" in o)
p=proj(); p["next_test"]["hours"]=99
c,o = run({**B,"projects":[p]}); case("over boundary", c==0 and "超边界" in o)
p=proj(); p["next_test"]["stop_line"]=""
c,o = run({**B,"projects":[p]}); case("missing stop line unrankable", c==0 and "不可排" in o)
c,o = run({**B,"projects":[proj(external_evidence=ev("supports")+ev("refutes"))]}); case("conflict not adjudicated", c==0 and "证据冲突" in o)
c,o = run({**B,"projects":[proj(external_evidence=ev("refutes"))]}); case("refutes only", c==0 and "不支持" in o)
c,o = run({**B,"projects":[proj("A"),proj("B2")]}); case("multiple: no fake pick/score", c==0 and "脚本不替你选" in o and "综合分" not in o)
c,o = run({**B,"projects":[proj(external_evidence=[{"source":"x","finding":"f","stance":"supports"}])]}); case("missing url/limitation warned", c==0 and "缺 URL" in o and "缺局限" in o)
c,o = run({**B,"projects":[]}); case("empty projects exit1", c==1)
c,o = run({**B,"projects":[proj("A"),proj("A")]}); case("duplicate exit1", c==1)
c,o = run({**B,"projects":[proj(stranger_signals=-1)]}); case("negative signals exit1", c==1)
c,o = run({**B,"projects":[proj(stranger_signals=True)]}); case("bool signals exit1", c==1)
c,o = run(None, raw="{bad"); case("bad json exit2", c==2)
c,o = run(None, raw="[]"); case("top list exit2", c==2)
r = subprocess.run([sys.executable, str(S), str(ROOT/"examples/synthetic_example.json")], capture_output=True, text=True)
case("example runs, AI disclosed", r.returncode==0 and "AI 生成" in r.stdout and "不可排" in r.stdout)
for n,ok in cases: print(("PASS " if ok else "FAIL ")+n)
print(f"{sum(ok for _,ok in cases)}/{len(cases)} PASS")
raise SystemExit(0 if all(ok for _,ok in cases) else 1)
