#!/usr/bin/env python3
"""Single-question evidence check.

Mechanical only: validates an input JSON, counts evidence the caller actually
supplied, flags missing fields / conflicts, and renders a structured verdict
template. It fetches nothing and invents no market numbers. A verdict word is
emitted only from the stances of supplied evidence; with no usable evidence
the output is 证据不足, never a guess.

Output is Chinese by default; pass ``--lang en`` for English labels and
verdict words. The language changes wording only, never the verdict rules.
"""
import json, sys

STANCES = {"supports", "refutes", "unknown"}
TIERS = {"primary", "secondary", "anecdote"}

# The zh strings are the original output, kept verbatim. The en verdict words
# follow the verdict table in README.md.
TEXT = {
    "zh": {
        "question_empty": "question 为空",
        "claim_empty": "claim 为空（要核的那句具体说法）",
        "evidence_not_list": "evidence 必须是数组（可以为空）",
        "not_object": "evidence[{i}] 不是对象",
        "top_not_object": "顶层必须是 JSON 对象",
        "missing": "evidence[{i}] 缺 {miss}，不计入判词",
        "bad_stance": "evidence[{i}] stance 非法: {v}，不计入",
        "bad_tier": "evidence[{i}] tier 非法: {v}，不计入",
        "no_url": "evidence[{i}] 无 URL，交付前须补可复核链接",
        "no_limitation": "evidence[{i}] 无 limitation，样本局限未写",
        "insufficient": "证据不足",
        "conflict": "证据冲突（须人工/AI 逐条判定信哪边，脚本不裁定）",
        "leans_for": "现有证据倾向支持，但有 unknown 条目，未定判",
        "leans_against": "现有证据倾向不支持，但有 unknown 条目，未定判",
        "supports": "现有证据支持",
        "does_not_support": "现有证据不支持",
        "title": "# 单题证据核查：{q}",
        "claim": "- 要核的说法：{c}",
        "verdict": "- 判词（仅由已供证据机械导出）：**{v}**",
        "counts": "- 证据计数：可用 {n}（一手 {prim}／支持 {s}／反驳 {r}／unknown {u}）",
        "user_numbers": "- 用户自报数字：{v}",
        "user_numbers_unknown": "unknown（未提供，不编）",
        "evidence_heading": "## 证据逐条",
        "no_evidence": "- 无可用证据。先去查外部一手来源再回来，不许凭感觉下判词。",
        "evidence_line": "- [{tier}/{stance}] {source}：{finding}｜局限：{limitation}｜{url}",
        "limitation_missing": "未写",
        "url_missing": "URL 待补",
        "checklist_heading": "## 交付前检查清单",
        "check_primary": "至少 1 条一手证据",
        "check_counter": "专搜过反面证据（无反驳条目时须说明搜过什么）",
        "check_limitations": "每条局限与结论同段",
        "check_urls": "每条有可复核 URL",
        "check_unknown": "- [ ] 查不到的量写 unknown（搜索量/销量/转化不估）",
        "check_next": "- [ ] 只改一个变量的下一步 + 停止线（由执行者按真处境填，脚本不代填）",
        "next_test": "- 下一步：{v}",
        "stop_line": "- 停止线：{v}",
        "to_fill": "待填",
        "warnings_heading": "## 警告",
        "usage": "用法: evidence_check.py <input.json> [--lang en]",
        "unreadable": "输入读不了: {e}",
        "invalid": "输入不合格:",
    },
    "en": {
        "question_empty": "question is empty",
        "claim_empty": "claim is empty (the specific statement under test)",
        "evidence_not_list": "evidence must be a list (it may be empty)",
        "not_object": "evidence[{i}] is not an object",
        "top_not_object": "top level must be a JSON object",
        "missing": "evidence[{i}] is missing {miss}; excluded from the verdict",
        "bad_stance": "evidence[{i}] has an invalid stance: {v}; excluded",
        "bad_tier": "evidence[{i}] has an invalid tier: {v}; excluded",
        "no_url": "evidence[{i}] has no URL; add a re-checkable link before delivering",
        "no_limitation": "evidence[{i}] has no limitation; the sample limitation is not written",
        "insufficient": "Insufficient evidence",
        "conflict": "Evidence conflict (the operator must say which side they believe and why; the script does not adjudicate)",
        "leans_for": "Current evidence leans supporting, but unknown entries remain — not settled",
        "leans_against": "Current evidence leans against, but unknown entries remain — not settled",
        "supports": "Current evidence supports",
        "does_not_support": "Current evidence does not support",
        "title": "# Single-Question Evidence Check: {q}",
        "claim": "- Claim under test: {c}",
        "verdict": "- Verdict (derived mechanically only from the supplied evidence): **{v}**",
        "counts": "- Evidence count: usable {n} (primary {prim} / supports {s} / refutes {r} / unknown {u})",
        "user_numbers": "- User-reported numbers: {v}",
        "user_numbers_unknown": "unknown (not provided; not invented)",
        "evidence_heading": "## Evidence, entry by entry",
        "no_evidence": "- No usable evidence. Research external primary sources first; do not issue a verdict on a hunch.",
        "evidence_line": "- [{tier}/{stance}] {source}: {finding} | Limitation: {limitation} | {url}",
        "limitation_missing": "not written",
        "url_missing": "URL to add",
        "checklist_heading": "## Pre-delivery checklist",
        "check_primary": "At least 1 primary evidence entry",
        "check_counter": "Counter-evidence deliberately searched (if no refuting entry, say what was searched)",
        "check_limitations": "Each limitation kept next to its finding",
        "check_urls": "Each entry has a re-checkable URL",
        "check_unknown": "- [ ] Quantities not found written as unknown (search volume / sales / conversion never estimated)",
        "check_next": "- [ ] One-variable next test + stop line (filled in by the operator from the real situation; the script never fills these in)",
        "next_test": "- Next test: {v}",
        "stop_line": "- Stop line: {v}",
        "to_fill": "to fill in",
        "warnings_heading": "## Warnings",
        "usage": "Usage: evidence_check.py <input.json> [--lang en]",
        "unreadable": "Input could not be read: {e}",
        "invalid": "Invalid input:",
    },
}

def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

def check(d, lang="zh"):
    t = TEXT[lang]
    errors, warnings = [], []
    if not isinstance(d, dict):
        return [t["top_not_object"]], [], []
    if not str(d.get("question", "")).strip():
        errors.append(t["question_empty"])
    if not str(d.get("claim", "")).strip():
        errors.append(t["claim_empty"])
    ev = d.get("evidence")
    if not isinstance(ev, list):
        errors.append(t["evidence_not_list"])
        ev = []
    usable = []
    for i, e in enumerate(ev, 1):
        if not isinstance(e, dict):
            errors.append(t["not_object"].format(i=i)); continue
        miss = [k for k in ("source", "finding", "stance", "tier") if not str(e.get(k, "")).strip()]
        if miss:
            warnings.append(t["missing"].format(i=i, miss=",".join(miss))); continue
        if e["stance"] not in STANCES:
            warnings.append(t["bad_stance"].format(i=i, v=e["stance"])); continue
        if e["tier"] not in TIERS:
            warnings.append(t["bad_tier"].format(i=i, v=e["tier"])); continue
        if not str(e.get("url", "")).strip():
            warnings.append(t["no_url"].format(i=i))
        if not str(e.get("limitation", "")).strip():
            warnings.append(t["no_limitation"].format(i=i))
        usable.append(e)
    return errors, warnings, usable

def verdict(usable, lang="zh"):
    t = TEXT[lang]
    s = [e for e in usable if e["stance"] == "supports"]
    r = [e for e in usable if e["stance"] == "refutes"]
    if not s and not r:
        return t["insufficient"], s, r
    if s and r:
        return t["conflict"], s, r
    # Real case 2 (2026-12-12) exposed this: one-sided evidence plus explicitly
    # unknown key quantities (search volume / true sales) must not render as
    # a settled verdict.
    if any(e["stance"] == "unknown" for e in usable):
        return (t["leans_for"] if s else t["leans_against"]), s, r
    return (t["supports"] if s else t["does_not_support"]), s, r

def render(d, warnings, usable, lang="zh"):
    t = TEXT[lang]
    v, s, r = verdict(usable, lang)
    prim = sum(1 for e in usable if e["tier"] == "primary")
    L = [t["title"].format(q=d["question"]), "",
         t["claim"].format(c=d["claim"]),
         t["verdict"].format(v=v),
         t["counts"].format(n=len(usable), prim=prim, s=len(s), r=len(r),
                            u=len(usable)-len(s)-len(r)),
         t["user_numbers"].format(
             v=json.dumps(d.get("user_numbers", {}), ensure_ascii=False)
             if d.get("user_numbers") else t["user_numbers_unknown"]),
         "", t["evidence_heading"]]
    if not usable:
        L.append(t["no_evidence"])
    for e in usable:
        L.append(t["evidence_line"].format(
            tier=e["tier"], stance=e["stance"], source=e["source"],
            finding=e["finding"],
            limitation=e.get("limitation") or t["limitation_missing"],
            url=e.get("url") or t["url_missing"]))
    L += ["", t["checklist_heading"],
          f"- [{'x' if prim else ' '}] {t['check_primary']}",
          f"- [{'x' if r else ' '}] {t['check_counter']}",
          f"- [{'x' if usable and all(e.get('limitation') for e in usable) else ' '}] {t['check_limitations']}",
          f"- [{'x' if usable and all(e.get('url') for e in usable) else ' '}] {t['check_urls']}",
          t["check_unknown"],
          t["check_next"],
          t["next_test"].format(v=d.get("next_test") or t["to_fill"]),
          t["stop_line"].format(v=d.get("stop_line") or t["to_fill"])]
    if warnings:
        L += ["", t["warnings_heading"]] + [f"- {w}" for w in warnings]
    return "\n".join(L) + "\n"

def parse_args(argv):
    """Return (path, lang), or (None, lang) on a usage error."""
    args, lang = list(argv), "zh"
    if "--lang" in args:
        i = args.index("--lang")
        if i + 1 >= len(args) or args[i + 1] not in TEXT:
            return None, "zh"
        lang = args[i + 1]
        del args[i:i + 2]
    if len(args) != 1:
        return None, lang
    return args[0], lang

def main():
    path, lang = parse_args(sys.argv[1:])
    t = TEXT[lang]
    if path is None:
        print(t["usage"], file=sys.stderr); return 2
    try:
        d = load(path)
    except Exception as e:
        print(t["unreadable"].format(e=e), file=sys.stderr); return 2
    errors, warnings, usable = check(d, lang)
    if errors:
        print(t["invalid"] + "\n" + "\n".join(f"- {e}" for e in errors), file=sys.stderr); return 1
    sys.stdout.write(render(d, warnings, usable, lang))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
