#!/usr/bin/env python3
import json, subprocess, sys, tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
S=ROOT/"scripts/funnel_autopsy.py"
def run(obj=None, path=None, raw=None):
    if path is None:
        f=tempfile.NamedTemporaryFile("w",suffix=".json",delete=False,encoding="utf-8")
        f.write(raw if raw is not None else json.dumps(obj,ensure_ascii=False)); f.close(); path=f.name
    r=subprocess.run([sys.executable,str(S),str(path)],capture_output=True,text=True)
    return r.returncode, r.stdout+r.stderr
def base(stages,**kw):
    d={"product":"t","window":"w","stages":[{"name":n,"count":c} for n,c in stages]}; d.update(kw); return d
cases=[]
def check(name,cond): cases.append((name,bool(cond)))

c,o=run(path=ROOT/"examples/synthetic_zero_signup.json")
(ROOT/"examples/synthetic_zero_signup_output.md").write_text(o,encoding="utf-8")
check("合成示例定位访问->注册", c==0 and "卡在「访问」(120) →「注册」(0)" in o and "脚本分不出来" in o)
c,o=run(path=ROOT/"examples/self_free_round.json")
(ROOT/"examples/self_free_round_output.md").write_text(o,encoding="utf-8")
check("自家真数证据不足不猜", c==0 and "证据不足" in o and "页面访问：unknown" in o and "交题：2" in o)
c,o=run(base([("访问",0),("注册",0)])); check("第一环0", c==0 and "卡在第一环" in o)
c,o=run(base([("访问",None),("注册",0)])); check("上游unknown未定判", c==0 and "未定判" in o)
c,o=run(base([("访问",10),("注册",3),("付款",1)])); check("全非零不判好坏", c==0 and "不是零形态" in o and "没有基准" in o and "3/10 = 30.0%" in o)
c,o=run(base([("访问",5),("注册",9)])); check("下游大于上游不一致", c==0 and "数据不一致，未定位" in o)
c,o=run(base([("访问",0),("注册",2)])); check("0后有数不一致", c==0 and "数据不一致" in o)
c,o=run(base([("访问",-1),("注册",0)])); check("负数exit1", c==1)
c,o=run(base([("访问",True),("注册",0)])); check("bool不算整数exit1", c==1)
c,o=run(base([("访问",1),("访问",0)])); check("重名exit1", c==1)
c,o=run({"product":"t","window":"w","stages":[{"name":"a","count":1}]}); check("少于2环exit1", c==1)
c,o=run(raw="[1,2]"); check("顶层非对象exit1", c==1 and "顶层" in o)
c,o=run(raw="{bad"); check("坏JSON exit2", c==2)
c,o=run(base([("访问",10),("付款",0)],price_asked=False,channels_tried=[]))
check("未要钱/未分发照实显示", c==0 and "开口要过钱：否" in o and "未分发" in o and "- [ ]" in o)

for n,ok in cases: print(("PASS " if ok else "FAIL ")+n)
print(f"{sum(ok for _,ok in cases)}/{len(cases)} PASS")
sys.exit(0 if all(ok for _,ok in cases) else 1)
