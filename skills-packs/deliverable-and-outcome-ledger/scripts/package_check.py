#!/usr/bin/env python3
"""D26 package/deliverable definition check (mechanical only, module).

Checks whether each tier's one-purchase deliverable is actually written
down: outcome, required input, acceptance, exclusions, revision bound,
support window; lists shared rights across tiers; refuses margin talk
when measured cost is unknown or currencies differ. It fetches nothing,
knows no market prices, and never says a price is right or that anyone
will buy. Field closure is not demand.
"""
import json, math, sys
from itertools import combinations

def _s(v): return v.strip() if isinstance(v, str) else ""
def _strlist(v): return isinstance(v, list) and all(isinstance(x, str) and x.strip() for x in v)

def _money(v, label, errs):
    if v is None: return
    if not isinstance(v, dict): errs.append(f"{label} 必须是对象或 null"); return
    a = v.get("amount")
    if isinstance(a, bool) or not isinstance(a, (int, float)) or not math.isfinite(a) or a < 0:
        errs.append(f"{label}.amount 必须是非负有限数: {a!r}")
    if not _s(v.get("currency")): errs.append(f"{label} 有金额就必须写 currency（不猜币种）")

def validate(d):
    if not isinstance(d, dict): return ["顶层必须是 JSON 对象"]
    errs = []
    if not _s(d.get("product")): errs.append("product 为空")
    if d.get("shared_rights_declared") not in (True, False, None):
        errs.append("shared_rights_declared 必须是 true/false/null")
    if d.get("synthetic") not in (True, False, None): errs.append("synthetic 必须是 true/false/null")
    tiers = d.get("tiers")
    if not isinstance(tiers, list) or not tiers:
        errs.append("tiers 必须是非空数组"); return errs
    seen = set()
    for i, t in enumerate(tiers):
        if not isinstance(t, dict): errs.append(f"tiers[{i}] 不是对象"); continue
        n = _s(t.get("name"))
        if not n: errs.append(f"tiers[{i}] name 为空")
        elif n in seen: errs.append(f"tiers[{i}] name 重复: {n}")
        seen.add(n)
        for f in ("outcome", "input_required", "acceptance"):
            if t.get(f) is not None and not isinstance(t.get(f), str):
                errs.append(f"tiers[{i}].{f} 必须是字符串或 null")
        for f in ("exclusions", "rights"):
            if t.get(f) is not None and not _strlist(t.get(f)):
                errs.append(f"tiers[{i}].{f} 必须是非空字符串数组或 null")
        if t.get("revision_policy") not in ("limited", "unlimited", None):
            errs.append(f"tiers[{i}].revision_policy 必须是 limited/unlimited/null")
        for f in ("revision_count", "support_window_days"):
            v = t.get(f)
            if v is not None and (isinstance(v, bool) or not isinstance(v, int) or v < 0):
                errs.append(f"tiers[{i}].{f} 必须是非负整数或 null: {v!r}")
        _money(t.get("price"), f"tiers[{i}].price", errs)
        _money(t.get("measured_cost"), f"tiers[{i}].measured_cost", errs)
    return errs

def tier_gaps(t):
    g = []
    for f, zh in (("outcome", "一次购买的交付结果"), ("input_required", "用户要提供的输入"),
                  ("acceptance", "按什么验收")):
        if not _s(t.get(f)): g.append(f"缺{zh}（{f}）")
    if not t.get("exclusions"): g.append("缺排除项（exclusions）：不包含什么没写")
    if not t.get("rights"): g.append("缺权益清单（rights）")
    p = t.get("revision_policy")
    if p is None: g.append("修改政策 unknown（revision_policy=null）")
    elif p == "unlimited": g.append("修改无上限（unlimited）：成本无界，脚本不替你定次数")
    elif t.get("revision_count") is None: g.append("说有限次但没写几次（revision_count=null）")
    if t.get("support_window_days") is None: g.append("支持时窗 unknown（support_window_days=null）")
    return g

def money_note(t):
    pr, co = t.get("price"), t.get("measured_cost")
    if pr is None: return "价格待定/unknown——假设价不算有人愿付的证据"
    if co is None: return f"价格 {pr['amount']} {pr['currency']}（执行者自报）；实测成本 unknown，不能谈毛利"
    if _s(pr["currency"]).upper() != _s(co["currency"]).upper():
        return (f"价格 {pr['amount']} {pr['currency']} 与实测成本 {co['amount']} {co['currency']} "
                "币种不同，脚本不换算、不比")
    diff = pr["amount"] - co["amount"]
    return (f"价格 {pr['amount']} - 实测成本 {co['amount']} = {diff:g} {pr['currency']}"
            "（仅这两个自报数的算术，不是利润：税费/获客/失败重做未必在成本里）")

def main():
    if len(sys.argv) != 2:
        print("用法: package_check.py <input.json>", file=sys.stderr); return 2
    try: d = json.load(open(sys.argv[1], encoding="utf-8"))
    except Exception as e:
        print(f"输入读不了: {e}", file=sys.stderr); return 2
    errs = validate(d)
    if errs:
        print("输入不合格:", file=sys.stderr)
        for e in errs: print(f"- {e}", file=sys.stderr)
        return 1
    print(f"# 套餐交付定义核查（D26 模块）：{d['product']}")
    if d.get("synthetic") is True: print("- SYNTHETIC：合成演示输入，不是真实套餐或真实交易")
    all_gaps, shared = [], []
    for t in d["tiers"]:
        g = tier_gaps(t); all_gaps += [f"{t['name']}：{x}" for x in g]
        print(f"\n## {t['name']}")
        print(f"- 结果：{_s(t.get('outcome')) or 'unknown'}；验收：{_s(t.get('acceptance')) or 'unknown'}")
        print(f"- 钱：{money_note(t)}")
        print("- 定义缺口：" + ("无（字段层面）" if not g else ""))
        for x in g: print(f"  - {x}")
    for a, b in combinations(d["tiers"], 2):
        ra = {_s(x) for x in a.get("rights") or []}; rb = {_s(x) for x in b.get("rights") or []}
        if ra & rb:
            same = "，且两档权益清单完全相同" if ra == rb else ""
            shared.append(f"{a['name']} 与 {b['name']} 共享权益：{'、'.join(sorted(ra & rb))}{same}")
    print("\n## 跨档")
    if not shared: print("- 未发现字面相同的权益（换个说法写同一权益，脚本认不出来）")
    for x in shared: print(f"- {x}")
    undeclared = bool(shared) and d.get("shared_rights_declared") is not True
    if undeclared: print("- 共享权益未声明（shared_rights_declared 不是 true）：是累进共享还是重复卖同一能力，须执行者写清，脚本不裁定")
    closed = not all_gaps and not undeclared
    print("\n## 判词（仅字段层面）")
    print("- **定义未闭合**：先补上面的缺口，再谈套餐复杂不复杂。" if not closed else
          "- **定义闭合（字段层面）**：每档写了结果/输入/验收/排除/修改上限/时窗。这不证明价格对、不证明有人买、不证明用户看得懂——那要拿真人复述和真交易验。")
    print(f"- 停止线：{_s(d.get('stop_line')) or '待填（执行者按真处境填，如成本超上限或结果不能稳定兑现就停售）'}")
    return 0

if __name__ == "__main__": sys.exit(main())
