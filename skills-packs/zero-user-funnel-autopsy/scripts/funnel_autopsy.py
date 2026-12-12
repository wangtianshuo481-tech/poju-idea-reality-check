#!/usr/bin/env python3
"""Zero-user funnel autopsy (mechanical only).

Locates the first zero in a funnel the operator actually measured.
It fetches nothing, knows no benchmarks, and invents no numbers:
unknown stays unknown, and whether a non-zero number is "good"
is never judged here. Stages must be one subset funnel measured
over the same window/cohort (each stage a subset of the previous);
if your numbers are not that, do not use this script.
"""
import json, sys

def validate(d):
    errs=[]
    if not isinstance(d,dict): return ["顶层必须是 JSON 对象"]
    if not str(d.get("product","")).strip(): errs.append("product 为空")
    if not str(d.get("window","")).strip(): errs.append("window 为空（数字的测量时段/队列）")
    st=d.get("stages")
    if not isinstance(st,list) or len(st)<2:
        errs.append("stages 必须是至少 2 环的数组"); return errs
    seen=set()
    for i,s in enumerate(st):
        if not isinstance(s,dict): errs.append(f"stages[{i}] 不是对象"); continue
        n=str(s.get("name","")).strip()
        if not n: errs.append(f"stages[{i}] name 为空")
        elif n in seen: errs.append(f"stages[{i}] name 重复: {n}")
        seen.add(n)
        if "count" not in s: errs.append(f"stages[{i}] 缺 count（没量过写 null）"); continue
        c=s["count"]
        if c is not None and (isinstance(c,bool) or not isinstance(c,int) or c<0):
            errs.append(f"stages[{i}] count 必须是非负整数或 null: {c!r}")
    ch=d.get("channels_tried")
    if ch is not None and (not isinstance(ch,list) or not all(isinstance(x,str) for x in ch)):
        errs.append("channels_tried 必须是字符串数组或 null")
    if d.get("price_asked") not in (True,False,None):
        errs.append("price_asked 必须是 true/false/null")
    return errs

def diagnose(st):
    # inconsistency: a known downstream count above any known upstream count
    known=[(i,s) for i,s in enumerate(st) if s["count"] is not None]
    for (i,a),(j,b) in zip(known,known[1:]):
        if b["count"]>a["count"]:
            return (f"数据不一致，未定位：{b['name']}={b['count']} 大于上游 "
                    f"{a['name']}={a['count']}。先核是否同一时段/同一队列/子集口径，脚本不替你圆数字。")
    for i,s in enumerate(st):
        if s["count"]==0:
            if i==0:
                return f"卡在第一环「{s['name']}」=0：后面各环无从判断，先解决这一环有没有真人进来。"
            p=st[i-1]
            if p["count"] is None:
                return (f"未定判：「{s['name']}」=0，但上游「{p['name']}」unknown"
                        f"——可能上游已经是 0。先量「{p['name']}」，不许直接怪「{s['name']}」。")
            return (f"卡在「{p['name']}」({p['count']}) →「{s['name']}」(0) 这一环。"
                    f"这一环内部是受众不对、首屏没说清、信任不够还是别的，脚本分不出来，"
                    f"须执行者查外部证据（同类产品/反面证据）后逐条判定。")
    for s in st:
        if s["count"] is None:
            return f"证据不足：没有一环是 0，但「{s['name']}」unknown。先量这一环，不猜。"
    return "不是零形态：各环都大于 0。这些数字算不算好，脚本没有基准、不判；要判须执行者查同口径外部证据。"

def main():
    if len(sys.argv)!=2:
        print("用法: funnel_autopsy.py <input.json>",file=sys.stderr); return 2
    try:
        d=json.load(open(sys.argv[1],encoding="utf-8"))
    except Exception as e:
        print(f"输入读不了: {e}",file=sys.stderr); return 2
    errs=validate(d)
    if errs:
        print("输入不合格:",file=sys.stderr)
        for e in errs: print(f"- {e}",file=sys.stderr)
        return 1
    st=d["stages"]
    print(f"# 零用户尸检：{d['product']}")
    print(f"- 时段/队列：{d['window']}")
    print(f"- 定位（仅由已供数字机械导出）：**{diagnose(st)}**")
    ch=d.get("channels_tried")
    print("- 试过渠道：" + ("unknown（未提供，不编）" if ch is None else ("、".join(ch) if ch else "无（执行者自报未分发）")))
    pa=d.get("price_asked")
    print("- 开口要过钱：" + {True:"是（执行者自报）",False:"否（执行者自报）",None:"unknown"}[pa])
    print("\n## 漏斗逐环（自报/实测由执行者负责，脚本未复核）")
    for i,s in enumerate(st):
        c="unknown" if s["count"] is None else s["count"]
        line=f"- {s['name']}：{c}"
        if i and s["count"] is not None and st[i-1]["count"]:
            line+=f"（上环转化 {s['count']}/{st[i-1]['count']} = {s['count']/st[i-1]['count']:.1%}，仅算术，无基准判断）"
        print(line)
    print("\n## 交付前检查清单（脚本不自动勾）")
    for x in ["各环同一时段/同一队列/子集口径已核",
              "查过同类产品与反面证据（卡点内部原因逐条判定，不靠猜）",
              "查不到的量写 unknown（搜索量/销量/行业转化率不估）",
              "只改一个变量的下一步 + 量化停止线（执行者按真处境填）"]:
        print(f"- [ ] {x}")
    print(f"- 下一步：{d.get('next_test') or '待填'}")
    print(f"- 停止线：{d.get('stop_line') or '待填'}")
    return 0

if __name__=="__main__":
    sys.exit(main())
