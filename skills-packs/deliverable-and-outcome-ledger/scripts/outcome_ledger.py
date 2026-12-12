#!/usr/bin/env python3
"""D27 post-delivery outcome ledger (mechanical only, module).

Sorts supplied per-user task records by what evidence actually exists.
Silence stays unknown and is never counted as churn; a claimed outcome
with no evidence source is unverified, not a success. Counts only: no
retention rate, no satisfaction score, no prediction. Fetches nothing,
contacts nobody.
"""
import json, sys

OUTCOMES = ("accepted", "rejected", "unfinished", "unknown")
def _s(v): return v.strip() if isinstance(v, str) else ""

def validate(d):
    if not isinstance(d, dict): return ["顶层必须是 JSON 对象"]
    errs = []
    if not _s(d.get("product")): errs.append("product 为空")
    if d.get("synthetic") not in (True, False, None): errs.append("synthetic 必须是 true/false/null")
    recs = d.get("records")
    if not isinstance(recs, list) or not recs:
        errs.append("records 必须是非空数组"); return errs
    seen = set()
    for i, r in enumerate(recs):
        if not isinstance(r, dict): errs.append(f"records[{i}] 不是对象"); continue
        rid = _s(r.get("id"))
        if not rid: errs.append(f"records[{i}] id 为空（用匿名编号，不要放真名/邮箱）")
        elif rid in seen: errs.append(f"records[{i}] id 重复: {rid}")
        seen.add(rid)
        if not _s(r.get("task")): errs.append(f"records[{i}] task 为空（原任务是什么）")
        if r.get("outcome") not in OUTCOMES:
            errs.append(f"records[{i}].outcome 必须是 {'/'.join(OUTCOMES)}")
        for f in ("returned", "contact_permission"):
            if r.get(f) not in (True, False, None): errs.append(f"records[{i}].{f} 必须是 true/false/null")
        for f in ("evidence", "next_need"):
            if r.get(f) is not None and not isinstance(r.get(f), str):
                errs.append(f"records[{i}].{f} 必须是字符串或 null")
    return errs

def classify(r):
    o, ev = r["outcome"], _s(r.get("evidence"))
    if o != "unknown" and not ev:
        return "未核实", f"自报 {o} 但无证据出处，不计入已证实任何一类"
    if o == "accepted":
        note = "有复用记录" if r.get("returned") is True else \
               "没回来也不构成流失证据（可能只是任务做完了）" if r.get("returned") is False else \
               "是否回来 unknown"
        return "任务完成", note
    if o in ("rejected", "unfinished"):
        return "未达标/未完成", "先核具体阻塞，不要只加促活"
    return "原因 unknown", "只有沉默/无结果记录，不判流失、不推断心理原因"

def main():
    if len(sys.argv) != 2:
        print("用法: outcome_ledger.py <input.json>", file=sys.stderr); return 2
    try: d = json.load(open(sys.argv[1], encoding="utf-8"))
    except Exception as e:
        print(f"输入读不了: {e}", file=sys.stderr); return 2
    errs = validate(d)
    if errs:
        print("输入不合格:", file=sys.stderr)
        for e in errs: print(f"- {e}", file=sys.stderr)
        return 1
    print(f"# 交付后结果台账（D27 模块）：{d['product']}")
    if d.get("synthetic") is True: print("- SYNTHETIC：合成演示输入，不是真实用户")
    counts = {}
    print("\n## 逐条（证据由执行者负责，脚本未复核真伪）")
    for r in d["records"]:
        cls, note = classify(r); counts[cls] = counts.get(cls, 0) + 1
        perm = {True: "可联系（本人许可，脚本不发任何东西）", False: "不联系（本人拒绝）",
                None: "联系许可 unknown"}[r.get("contact_permission")]
        print(f"- {r['id']}「{r['task']}」→ **{cls}**：{note}；证据：{_s(r.get('evidence')) or '无'}；"
              f"下次需求：{_s(r.get('next_need')) or 'unknown'}；{perm}")
    print("\n## 计数（只数条数）")
    for k in ("任务完成", "未达标/未完成", "原因 unknown", "未核实"):
        if k in counts: print(f"- {k}：{counts[k]}")
    print(f"- 共 {len(d['records'])} 条。不算留存率/满意度/复购预测：小样本加 unknown，算出来是假精确；"
          "一次反馈也不代表全部用户。")
    print(f"- 停止线：{_s(d.get('stop_line')) or '待填（执行者填，如无联系许可即停、缺结果证据不归因）'}")
    return 0

if __name__ == "__main__": sys.exit(main())
