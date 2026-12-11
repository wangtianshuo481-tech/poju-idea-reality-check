#!/usr/bin/env python3
"""破局诊断: URL + your real numbers -> the one change worth making first.

Stdlib only. No API key. Fetches the public page you give it, extracts what a
visitor actually sees (title / H1 / CTAs / price / proof / form friction),
combines it with your funnel numbers, and returns ONE prioritised change,
exactly how to make it, the number to watch in 7 days, and pass/stop lines.
It never invents page content: every conclusion quotes the fetched page or
says the field was not found.
"""
import argparse, json, math, re, sys, time, urllib.request, urllib.error
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

UA = "PojuDiagnose/1.0 (+https://github.com/wangtianshuo481-tech/poju-idea-reality-check)"

class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title=""; self.meta={}; self.h1=[]; self.h2=[]; self.links=[]
        self.buttons=[]; self.inputs=[]; self.forms=0; self.text=[]
        self._tag=None; self._href=None; self._skip=0; self._buf=[]
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if tag in ("script","style","noscript","svg"): self._skip+=1; return
        if tag=="meta":
            k=a.get("name") or a.get("property")
            if k and a.get("content"): self.meta[k.lower()]=a["content"].strip()
        if tag=="form": self.forms+=1
        if tag=="input" and a.get("type","text") not in ("hidden","submit","button"):
            self.inputs.append(a.get("placeholder") or a.get("name") or a.get("type","text"))
        if tag=="textarea": self.inputs.append(a.get("placeholder") or a.get("name") or "textarea")
        if tag in ("title","h1","h2","a","button"):
            self._tag=tag; self._buf=[]; self._href=a.get("href","") if tag=="a" else None
    def handle_endtag(self, tag):
        if tag in ("script","style","noscript","svg"): self._skip=max(0,self._skip-1); return
        if tag==self._tag:
            t=" ".join(" ".join(self._buf).split())
            if t:
                if tag=="title": self.title=t
                elif tag=="h1": self.h1.append(t)
                elif tag=="h2": self.h2.append(t)
                elif tag=="button": self.buttons.append(t)
                elif tag=="a": self.links.append((t,self._href or ""))
            self._tag=None
    def handle_data(self, d):
        if self._skip: return
        if self._tag: self._buf.append(d)
        s=d.strip()
        if s: self.text.append(s)

CTA_WORDS = re.compile(r"(get started|start|try|sign up|signup|register|join|buy|subscribe|download|create|submit|apply|book|check|calculate|generate|free|开始|试用|注册|加入|购买|订阅|下载|提交|申请|免费|测一测|查一下|生成|领取|预约)", re.I)
VAGUE = {"learn more","more","click here","submit","go","ok","了解更多","更多","提交","确定","点击这里"}
PROOF = re.compile(r"(\d[\d,\.]*\s*(users|customers|teams|people|downloads|reviews|用户|客户|团队|人使用|下载)|testimonial|trusted by|客户评价|用户评价|案例|★|stars?)", re.I)
PRICE = re.compile(r"([$€£¥]\s?\d[\d,\.]*|\d[\d,\.]*\s?(USD|EUR|JPY|CNY|元|円|/mo|/month|/月)|free|免费)", re.I)
FRICTION = re.compile(r"(waitlist|application|apply|approval|review within|business days|筛选|申请|审核|工作日|排队|候补|不等于接单|不能购买)", re.I)

def fetch(url, timeout=15):
    if not re.match(r"^https?://", url): url="https://"+url
    req=urllib.request.Request(url, headers={"User-Agent":UA,"Accept":"text/html"})
    t0=time.time()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw=r.read(2_000_000); final=r.geturl(); status=r.status
        cs=r.headers.get_content_charset() or "utf-8"
    html=raw.decode(cs, errors="replace")
    return html, final, status, round(time.time()-t0,2)

def extract(html):
    p=Page(); p.feed(html)
    text=" ".join(p.text)
    ctas=[]
    for t in p.buttons:
        if t not in ctas: ctas.append(t)
    for t,h in p.links:
        if CTA_WORDS.search(t) and len(t)<=60 and t not in ctas: ctas.append(t)
    return {
        "title": p.title or None,
        "description": p.meta.get("description") or p.meta.get("og:description"),
        "h1": p.h1[:3], "h2": p.h2[:6],
        "ctas": ctas[:12],
        "forms": p.forms, "form_fields": p.inputs[:20], "form_field_count": len(p.inputs),
        "prices_found": sorted(set(m.group(0) for m in PRICE.finditer(text)))[:10],
        "proof_found": sorted(set(m.group(0) for m in PROOF.finditer(text)))[:10],
        "friction_words": sorted(set(m.group(0) for m in FRICTION.finditer(text)))[:10],
        "first_screen_text": text[:700],
        "visible_text_chars": len(text),
        "js_shell_suspected": len(text) < 300,
    }

def wilson(k,n):
    if not n: return None
    z=1.96; p=k/n; d=1+z*z/n
    c=(p+z*z/(2*n))/d; w=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d
    return [round(max(0,c-w)*100,1), round(min(1,c+w)*100,1)]

def rate(k,n):
    return None if k is None or not n else round(k/n*100,2)

def diagnose(page, n):
    """n: visitors, next_step, users, paying, revenue (any may be None)"""
    v,ns,u,pay,rev = n.get("visitors"),n.get("next_step"),n.get("users"),n.get("paying"),n.get("revenue")
    funnel={"visitors":v,"next_step":ns,"users":u,"paying":pay,"revenue":rev,
            "visitor_to_next_pct":rate(ns,v),"next_to_user_pct":rate(u,ns),
            "visitor_to_user_pct":rate(u,v),"user_to_paying_pct":rate(pay,u),
            "visitor_to_next_95ci": wilson(ns,v) if ns is not None and v else None}
    h1=(page["h1"] or [None])[0]; ctas=page["ctas"]
    findings=[]  # (priority, code, evidence, change)
    if page["js_shell_suspected"]:
        findings.append((95,"page_unreadable",
            f"抓到的可见文字只有 {page['visible_text_chars']} 字，疑似 JS 空壳/被挡，不能据此判文案",
            "先确认无 JS 时首屏也有标题和按钮（服务端渲染或静态首屏），再谈转化"))
    if v is not None and v < 100:
        findings.append((100,"no_traffic",
            f"访客只有 {v}，样本太小，转化率判不了（95%区间 {funnel['visitor_to_next_95ci']}）",
            "先别改页面。把页面放到目标用户已经在的地方（求反馈帖下当场交付/社区/搜索词），凑到 200 个对口访客再判转化"))
    if page["friction_words"]:
        findings.append((90,"application_friction",
            f"页面出现申请/等待词：{page['friction_words']}；H1=「{h1}」",
            "删掉筛选和等待。首屏只留一个动作，当场给结果或样张，联系方式放到结果之后"))
    if not ctas:
        findings.append((88,"no_cta",
            f"页面没找到行动按钮；H1=「{h1}」",
            "首屏加一个按钮，写清点完立刻得到什么，不要写「了解更多」"))
    elif all(c.strip().lower() in VAGUE for c in ctas[:3]):
        findings.append((80,"vague_cta",
            f"主要按钮是 {ctas[:3]}，没说点完得到什么",
            "按钮改成结果句：动词+具体产物+时间，例如「免费查谁做过（30秒）」"))
    if len(ctas) >= 6:
        findings.append((70,"too_many_ctas",
            f"找到 {len(ctas)} 个行动入口：{ctas[:6]}",
            "首屏只留一个主动作，其余降为文字链接"))
    if page["form_field_count"] >= 5:
        findings.append((85,"form_too_long",
            f"表单 {page['form_field_count']} 个字段：{page['form_fields'][:8]}",
            "第一步砍到 1-3 个字段，先给结果，再补资料"))
    if h1 and len(h1) > 60:
        findings.append((65,"h1_too_long", f"H1 有 {len(h1)} 字：「{h1}」",
            "H1 砍到一句话：给谁、解决什么、立刻得到什么"))
    if not h1 and not page["js_shell_suspected"]:
        findings.append((75,"no_h1", f"没找到 H1；标题=「{page['title']}」",
            "加一句 H1 说清给谁和结果，不要只放产品名"))
    r=funnel["visitor_to_next_pct"]
    if r is not None and v and v>=100 and r < 2:
        findings.append((92,"next_step_broken",
            f"{v} 访客只有 {ns} 走下一步（{r}%，95%区间 {funnel['visitor_to_next_95ci']}）；H1=「{h1}」；按钮={ctas[:4]}",
            "问题在首屏承诺和按钮之间：把结果样张放到按钮上方，按钮写具体产物，去掉注册/填表前置"))
    r2=funnel["next_to_user_pct"]
    if r2 is not None and ns and ns>=30 and r2 < 20:
        findings.append((91,"activation_broken",
            f"{ns} 人走下一步只有 {u} 成为用户（{r2}%）",
            "人有兴趣但死在流程：砍字段、免注册先出结果、每一步只问一件事"))
    if u and u>=20 and (pay == 0 or rev == 0):
        findings.append((86,"no_payment",
            f"{u} 个用户，付费 {pay}，收入 {rev}；页面价格信息={page['prices_found'] or '没找到'}",
            "别加功能。给已有用户一个明确付费理由和价格，手动收第一单验证愿不愿付"))
    if not page["proof_found"] and not page["js_shell_suspected"]:
        findings.append((55,"no_proof","页面没找到用户数/评价/案例等证据",
            "没有就照实写 0 并放一个真实样张，不要编数字"))
    if not page["prices_found"] and not page["js_shell_suspected"]:
        findings.append((50,"no_price","页面没找到价格或免费说明",
            "首屏写清免费还是多少钱，不确定就写免费测试范围"))
    findings.sort(key=lambda x:-x[0])
    if not findings:
        top={"code":"no_page_blocker_found","evidence":f"H1=「{h1}」；按钮={ctas[:4]}；漏斗={funnel}",
             "change":"页面层没查出硬伤，下一步查流量对不对口：按来源拆访客→下一步，只留对口来源"}
    else:
        _,code,ev,ch=findings[0]; top={"code":code,"evidence":ev,"change":ch}
    # 7-day metric + lines, derived from the user's own numbers
    if v is not None and v < 100:
        metric,ok,stop="对口访客数","7天 ≥200 个对口访客","7天 <50：渠道判死，换渠道不改页面"
    elif r is not None:
        target=max(round(r*2,1), 2.0)
        metric="访客→下一步 %（同来源）"
        ok=f"7天内同来源 ≥{target}%（基线 {r}%），且访客 ≥100"
        stop=f"访客 ≥100 仍 ≤{r}%：这个改法判死，只换一个变量再试"
    else:
        metric,ok,stop="访客→下一步 %","先装计数，7天拿到 ≥100 访客的真实率","没数字不许判产品死活"
    return {"funnel":funnel,"first_change":top,
            "other_findings":[{"code":c,"evidence":e,"change":ch} for _,c,e,ch in findings[1:5]],
            "watch_in_7_days":metric,"pass_line":ok,"stop_line":stop,
            "honesty":"阈值是透明的经验线不是行业真理；结论只引用抓到的页面和你填的数字，抓不到的字段标没找到。"}

def run(url, numbers):
    t0=time.time()
    try:
        html,final,status,secs=fetch(url)
    except Exception as e:
        return {"url":url,"error":f"抓不到页面：{type(e).__name__}: {e}",
                "first_change":{"code":"unreachable","evidence":"页面打不开/被挡",
                "change":"先确认陌生人无登录能打开，再谈转化"}}
    page=extract(html)
    out={"url":url,"final_url":final,"http_status":status,"fetch_seconds":secs,
         "page":page, **diagnose(page,numbers)}
    out["total_seconds"]=round(time.time()-t0,2)
    return out

def md(o):
    if "error" in o: return f"# 诊断 {o['url']}\n\n{o['error']}\n\n先改：{o['first_change']['change']}\n"
    p,f,c=o["page"],o["funnel"],o["first_change"]
    s=[f"# 诊断：{o['final_url']}",f"\nHTTP {o['http_status']}，{o['total_seconds']} 秒。标题：{p['title']}；H1：{p['h1']}；按钮：{p['ctas'][:6]}",
       f"\n## 你的漏斗\n```json\n{json.dumps(f,ensure_ascii=False,indent=1)}\n```",
       f"\n## 最值得先改的一处：{c['code']}\n证据：{c['evidence']}\n\n怎么改：{c['change']}",
       f"\n## 七天看这个数\n{o['watch_in_7_days']}\n- 过关：{o['pass_line']}\n- 停止：{o['stop_line']}"]
    if o["other_findings"]:
        s.append("\n## 其他问题（先别一起改）")
        s += [f"- **{x['code']}**：{x['evidence']} → {x['change']}" for x in o["other_findings"]]
    s.append(f"\n{o['honesty']}")
    return "\n".join(s)+"\n"

HTML_UI = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>破局诊断</title><style>body{font-family:system-ui;max-width:720px;margin:40px auto;padding:0 16px;line-height:1.6}
input{width:100%;padding:10px;margin:4px 0 12px;box-sizing:border-box}button{padding:12px 20px;font-size:16px}
pre{white-space:pre-wrap;background:#f4f4f4;padding:16px}</style>
<h1>产品已经上线，访客却没走到下一步？</h1>
<p>发网址和数字，我指出最值得先改的一处，写清七天后看哪个数。免费，不要 API key。</p>
<label>网址<input id=url placeholder="https://your-site.com"></label>
<label>访客<input id=visitors type=number></label>
<label>走到下一步的人数<input id=next_step type=number></label>
<label>用户<input id=users type=number></label>
<label>付费人数<input id=paying type=number></label>
<label>收入<input id=revenue type=number></label>
<button onclick=go()>诊断</button><pre id=out></pre>
<script>async function go(){out.textContent='正在真打开你的页面…';
let q=new URLSearchParams();for(let id of['url','visitors','next_step','users','paying','revenue'])
if(document.getElementById(id).value)q.set(id,document.getElementById(id).value);
let r=await fetch('/api?'+q);out.textContent=await r.text()}</script>"""

class H(BaseHTTPRequestHandler):
    def do_GET(self):
        u=urlparse(self.path)
        if u.path=="/api":
            q={k:v[0] for k,v in parse_qs(u.query).items()}
            nums={k:(float(q[k]) if k=="revenue" else int(float(q[k]))) for k in
                  ("visitors","next_step","users","paying","revenue") if q.get(k) not in (None,"")}
            for k in ("visitors","next_step","users","paying","revenue"): nums.setdefault(k,None)
            body=md(run(q.get("url",""),nums)).encode()
            self.send_response(200); self.send_header("Content-Type","text/plain; charset=utf-8")
        else:
            body=HTML_UI.encode(); self.send_response(200)
            self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self,*a): pass

def main():
    ap=argparse.ArgumentParser(description="破局诊断：网址+数字 -> 先改哪一处")
    ap.add_argument("url", nargs="?", help="网址，或 serve 启动网页版")
    for k in ("visitors","next-step","users","paying"): ap.add_argument(f"--{k}",type=int)
    ap.add_argument("--revenue",type=float); ap.add_argument("--json",action="store_true")
    ap.add_argument("--port",type=int,default=8765)
    a=ap.parse_args()
    if a.url=="serve":
        print(f"http://127.0.0.1:{a.port}"); HTTPServer(("127.0.0.1",a.port),H).serve_forever(); return
    if not a.url: ap.error("给网址，或 serve")
    o=run(a.url,{"visitors":a.visitors,"next_step":a.next_step,"users":a.users,
                 "paying":a.paying,"revenue":a.revenue})
    print(json.dumps(o,ensure_ascii=False,indent=1) if a.json else md(o))

if __name__=="__main__": main()
