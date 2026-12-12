#!/usr/bin/env python3
"""项目太多/还值得继续吗：只做机械分流，不联网、不打总分、不编数字。

AI 生成。输入里的数字与证据全部由执行者提供；查不到写 null/unknown，
脚本不会把 unknown 当 0，也不会把沉没成本算进继续理由。
"""
import json, sys
from pathlib import Path

STANCES = {"supports", "refutes", "unknown"}

def die(msg, code=1):
    print(f"ERROR: {msg}", file=sys.stderr); raise SystemExit(code)

def is_num(x): return isinstance(x, (int, float)) and not isinstance(x, bool)

def main(argv):
    if len(argv) != 2 or argv[1] in ("-h", "--help"):
        print("usage: python3 scripts/project_triage.py <input.json>"); return 0 if len(argv)==2 else 2
    try:
        data = json.loads(Path(argv[1]).read_text(encoding="utf-8"))
    except FileNotFoundError: die(f"file not found: {argv[1]}", 2)
    except json.JSONDecodeError as e: die(f"bad JSON: {e}", 2)
    if not isinstance(data, dict): die("top level must be a JSON object", 2)
    boundary = data.get("boundary") or {}
    if not isinstance(boundary, dict): die("boundary must be an object")
    avail = boundary.get("available_hours")
    if avail is not None and (not is_num(avail) or avail < 0): die("available_hours must be a non-negative number or null")
    projects = data.get("projects")
    if not isinstance(projects, list) or not projects: die("projects must be a non-empty list")
    names = []
    rows = []
    for p in projects:
        if not isinstance(p, dict): die("each project must be an object")
        name = str(p.get("name") or "").strip()
        if not name: die("each project needs a name")
        if name in names: die(f"duplicate project name: {name}")
        names.append(name)
        sig = p.get("stranger_signals")
        if sig is not None and (not isinstance(sig, int) or isinstance(sig, bool) or sig < 0):
            die(f"{name}: stranger_signals must be a non-negative integer or null (unknown)")
        ev = p.get("external_evidence") or []
        if not isinstance(ev, list): die(f"{name}: external_evidence must be a list")
        counts = {s: 0 for s in STANCES}; warnings = []
        for e in ev:
            if not isinstance(e, dict) or e.get("stance") not in STANCES or not str(e.get("finding") or "").strip():
                warnings.append("有残缺证据条目，未计入"); continue
            counts[e["stance"]] += 1
            if not str(e.get("url") or "").strip(): warnings.append(f"证据缺 URL：{e.get('source') or '未命名来源'}")
            if not str(e.get("limitation") or "").strip(): warnings.append(f"证据缺局限：{e.get('source') or '未命名来源'}")
        t = p.get("next_test") or {}
        if not isinstance(t, dict): die(f"{name}: next_test must be an object")
        hours = t.get("hours")
        if hours is not None and (not is_num(hours) or hours < 0): die(f"{name}: next_test.hours must be non-negative or null")
        missing = [k for k in ("action", "observable_signal", "stop_line") if not str(t.get(k) or "").strip()]
        if hours is None: missing.append("hours")
        # 判词：停止线 > 硬边界 > 不可测 > 证据冲突/单边反驳 > 可跑小测试
        if t.get("stop_triggered") is True:
            verdict, eligible = "暂停（自设停止线已触发；沉没成本不构成继续理由）", False
        elif avail is not None and hours is not None and hours > avail:
            verdict, eligible = f"超边界（小测试 {hours} 小时 > 可用 {avail} 小时，先缩小测试或不做）", False
        elif missing:
            verdict, eligible = "不可排（缺 " + ", ".join(missing) + "，补齐前不许靠感觉排）", False
        elif counts["supports"] and counts["refutes"]:
            verdict, eligible = "证据冲突（脚本不裁定；执行者逐条写信哪边及理由后再排）", False
        elif counts["refutes"] and not counts["supports"]:
            verdict, eligible = "现有外部证据不支持（要继续须先写出能推翻它的新信号）", False
        else:
            verdict, eligible = "可跑一个小测试（不等于项目可行）", True
        rows.append(dict(name=name, sig=sig, counts=counts, warnings=sorted(set(warnings)),
                         verdict=verdict, eligible=eligible, p=p, t=t, hours=hours))

    print("# 项目太多 / 还值得继续吗（AI 生成的机械分流，未查市场）\n")
    print(f"可用时间边界：{avail if avail is not None else 'unknown'} 小时；硬边界："
          f"{'；'.join(map(str, boundary.get('hard_limits') or [])) or '未写'}\n")
    print("| 项目 | 陌生人信号 | 外部证据 支/反/unknown | 小测试小时 | 判词 |")
    print("|---|---|---|---|---|")
    for r in rows:
        c = r["counts"]
        print(f"| {r['name']} | {r['sig'] if r['sig'] is not None else 'unknown'} | "
              f"{c['supports']}/{c['refutes']}/{c['unknown']} | "
              f"{r['hours'] if r['hours'] is not None else 'unknown'} | {r['verdict']} |")
    for r in rows:
        p, t = r["p"], r["t"]
        print(f"\n## {r['name']}\n- 想要的结果：{p.get('outcome') or '未写'}")
        print(f"- 关键 unknown：{p.get('critical_unknown') or '未写'}")
        print(f"- 下一小测试：{t.get('action') or '未写'}；可观察信号：{t.get('observable_signal') or '未写'}；停止线：{t.get('stop_line') or '未写'}")
        print(f"- 已投入（单列，不计入继续理由）：{p.get('sunk_cost') or '未写'}")
        print(f"- 暂停也要保住：{'；'.join(map(str, p.get('preserve') or [])) or '未写'}")
        for w in r["warnings"]: print(f"- ⚠ {w}")
    ok = [r for r in rows if r["eligible"]]
    print("\n## 结论（不给总分）")
    if not ok:
        print("现在没有一个项目能直接排：先处理上表每一行的缺项/停止线/冲突，不要新开项目绕开。")
    elif len(ok) == 1:
        print(f"只有一个可跑小测试：**{ok[0]['name']}**。只跑它写明的那一个测试，到停止线就停；这不是「这个项目赢了」。")
    else:
        print("多个项目可跑小测试，脚本不替你选、也不编权重："
              + "、".join(f"{r['name']}（{r['hours']} 小时，陌生人信号 "
                          f"{r['sig'] if r['sig'] is not None else 'unknown'}）" for r in ok)
              + "。执行者须按本人边界与证据质量选一个，并写明其余暂停到何时回看。")
    print("\n披露：本输出由 AI 生成的脚本按输入机械导出；脚本不联网、未核实输入数字、零外部使用者验证。")
    return 0

if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
