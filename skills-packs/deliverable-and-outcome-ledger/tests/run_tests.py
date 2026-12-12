#!/usr/bin/env python3
import json, subprocess, sys, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
def run(script, obj=None, path=None, raw=None):
    if path is None:
        f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8")
        f.write(raw if raw is not None else json.dumps(obj, ensure_ascii=False)); f.close(); path = f.name
    r = subprocess.run([sys.executable, str(ROOT/"scripts"/script), str(path)],
                       capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr
cases = []
def check(name, cond): cases.append((name, bool(cond)))
P, O = "package_check.py", "outcome_ledger.py"
def tier(**kw):
    t = {"name":"a","outcome":"o","input_required":"i","acceptance":"ac","exclusions":["x"],
         "rights":["r1"],"revision_policy":"limited","revision_count":1,"support_window_days":7,
         "price":None,"measured_cost":None}; t.update(kw); return t
def pkg(tiers, **kw):
    d = {"product":"t","tiers":tiers}; d.update(kw); return d
def rec(**kw):
    r = {"id":"S1","task":"t","outcome":"unknown","evidence":None,"returned":None,
         "next_need":None,"contact_permission":None}; r.update(kw); return r

c,o = run(P, path=ROOT/"examples/synthetic_package.json")
(ROOT/"examples/synthetic_package_output.md").write_text(o, encoding="utf-8")
check("D26合成:未闭合+无限修改+成本unknown不谈毛利+共享未声明",
      c==0 and "定义未闭合" in o and "修改无上限" in o and "不能谈毛利" in o
      and "共享权益未声明" in o and "SYNTHETIC" in o and "300 - 实测成本 120 = 180" in o)
c,o = run(P, pkg([tier()]))
check("D26闭合但不证明有人买/价格待定", c==0 and "定义闭合（字段层面）" in o
      and "不证明有人买" in o and "价格待定/unknown" in o)
c,o = run(P, pkg([tier(price={"amount":100,"currency":"USD"},
                       measured_cost={"amount":9000,"currency":"JPY"})]))
check("D26异币种不换算", c==0 and "脚本不换算" in o)
c,o = run(P, pkg([tier(), tier(name="b")], shared_rights_declared=True))
check("D26权益全同点名但已声明不误判未闭合", c==0 and "完全相同" in o and "定义闭合" in o)
c,o = run(P, pkg([tier(revision_count=None)])); check("D26有限次没写次数", c==0 and "没写几次" in o)
c,o = run(P, pkg([tier(), tier()])); check("D26重名exit1", c==1)
c,o = run(P, pkg([tier(price={"amount":100})])); check("D26有价无币种exit1", c==1)
c,o = run(P, pkg([tier(support_window_days=True)])); check("D26 bool不算整数exit1", c==1)
c,o = run(P, pkg([])); check("D26空档exit1", c==1)
c,o = run(P, raw="{bad"); check("D26坏JSON exit2", c==2)

c,o = run(O, path=ROOT/"examples/synthetic_outcomes.json")
(ROOT/"examples/synthetic_outcomes_output.md").write_text(o, encoding="utf-8")
check("D27合成:完成不算流失+沉默unknown+无证据未核实+不算留存率",
      c==0 and "不构成流失证据" in o and "原因 unknown" in o and "未核实" in o
      and "不算留存率" in o and "SYNTHETIC" in o)
c,o = run(O, {"product":"t","records":[rec(outcome="rejected",evidence="本人原话:不可用")]})
check("D27有证据拒绝=未达标", c==0 and "未达标/未完成：1" in o)
c,o = run(O, {"product":"t","records":[rec(outcome="accepted",evidence="回信",returned=True,
                                           contact_permission=False)]})
check("D27复用+拒绝联系照实", c==0 and "有复用记录" in o and "不联系（本人拒绝）" in o)
c,o = run(O, {"product":"t","records":[rec(),rec()]}); check("D27重复id exit1", c==1)
c,o = run(O, {"product":"t","records":[rec(outcome="churned")]})
check("D27不收churned这种推断标签exit1", c==1)
c,o = run(O, {"product":"t","records":[]}); check("D27空记录exit1", c==1)
c,o = run(O, raw="[1]"); check("D27顶层非对象exit1", c==1 and "顶层" in o)
c,o = run(O, raw="{bad"); check("D27坏JSON exit2", c==2)

for n,ok in cases: print(("PASS " if ok else "FAIL ") + n)
print(f"{sum(ok for _,ok in cases)}/{len(cases)} PASS")
sys.exit(0 if all(ok for _,ok in cases) else 1)
