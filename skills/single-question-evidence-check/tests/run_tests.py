import hashlib,json,subprocess,sys,pathlib
root=pathlib.Path(__file__).parent.parent
def run(obj,name,*args):
 p=root/'tests'/name; p.write_text(obj if isinstance(obj,str) else json.dumps(obj,ensure_ascii=False),encoding='utf-8')
 r=subprocess.run([sys.executable,str(root/'scripts/evidence_check.py'),str(p),*args],capture_output=True,text=True)
 return r
cases=[]
r=subprocess.run([sys.executable,str(root/'scripts/evidence_check.py'),str(root/'examples/case1_anonymous.json')],capture_output=True,text=True)
(root/'examples/case1_output.md').write_text(r.stdout,encoding='utf-8')
cases.append(('真题案例一:不支持+URL缺警告', r.returncode==0 and '现有证据不支持' in r.stdout and '无 URL' in r.stdout and '174,048' in r.stdout))
r=run({"question":"q","claim":"c","evidence":[]},'empty.json'); cases.append(('零证据不猜', r.returncode==0 and '证据不足' in r.stdout))
e=lambda s:{"source":"s","finding":"f","stance":s,"tier":"primary","limitation":"l","url":"https://example.com"}
r=run({"question":"q","claim":"c","evidence":[e('supports'),e('refutes')]},'conflict.json'); cases.append(('冲突不裁定', '证据冲突' in r.stdout))
r=run({"question":"q","claim":"","evidence":[]},'bad.json'); cases.append(('空claim拒绝exit1', r.returncode==1))
r=run({"question":"q","claim":"c","evidence":[{"source":"s"}]},'incomplete.json'); cases.append(('残缺证据不计入', '证据不足' in r.stdout and '不计入判词' in r.stdout))
r=run('{oops','broken.json'); cases.append(('坏JSON exit2', r.returncode==2))
r=subprocess.run([sys.executable,str(root/'scripts/evidence_check.py'),str(root/'examples/case2_anonymous.json')],capture_output=True,text=True)
(root/'examples/case2_output.md').write_text(r.stdout,encoding='utf-8')
cases.append(('真题案例二:倾向支持未定判+unknown照实+URL警告', r.returncode==0 and '倾向支持，但有 unknown 条目，未定判' in r.stdout and '**现有证据支持**' not in r.stdout and '搜索量、品类 listing 总数、单品真实销量全部 unknown' in r.stdout and 'ratings 不当销量' in r.stdout and '无 URL' in r.stdout))
r=run({"question":"q","claim":"c","evidence":[e('unknown')]},'unknown_only.json'); cases.append(('只有unknown不猜', r.returncode==0 and '证据不足' in r.stdout))
# --lang regression. The two hashes are the default (Chinese) stdout captured
# before --lang existed, so the default output must stay byte-for-byte.
h=lambda r: hashlib.sha256(r.stdout.encode('utf-8')).hexdigest()
r1=run({"question":"q","claim":"c","evidence":[]},'empty.json')
r2=run({"question":"q","claim":"c","evidence":[e('supports'),e('unknown')]},'lean.json')
cases.append(('中文默认逐字不变(零证据+倾向未定判哈希)', r1.returncode==0 and r2.returncode==0 and h(r1)=='41121a894485f2df302829d0e01493857f6dc9455b0a95cac905f6d73616db5b' and h(r2)=='14d5e1ffaf838b65b67dd9a0f842c55683ec316e1547defc479e3b3a656707f8'))
r=run({"question":"q","claim":"c","evidence":[dict(e('supports'),url=''),e('unknown')]},'lean_en.json','--lang','en')
cases.append(('英文倾向未定判+英文警告', r.returncode==0 and '**Current evidence leans supporting, but unknown entries remain — not settled**' in r.stdout and '**Current evidence supports**' not in r.stdout and 'has no URL; add a re-checkable link before delivering' in r.stdout and '## Pre-delivery checklist' in r.stdout))
r=run({"question":"q","claim":"c","evidence":[]},'empty.json','--lang','en')
cases.append(('英文零证据不猜', r.returncode==0 and '**Insufficient evidence**' in r.stdout and 'No usable evidence.' in r.stdout and '# Single-Question Evidence Check: q' in r.stdout and '证据不足' not in r.stdout))
r=subprocess.run([sys.executable,str(root/'scripts/evidence_check.py'),str(root/'examples/case2_anonymous.en.json'),'--lang','en'],capture_output=True,text=True)
(root/'examples/case2_output.en.md').write_text(r.stdout,encoding='utf-8')
cases.append(('英文真题示例:倾向支持未定判+unknown照实+3条URL警告', r.returncode==0 and '**Current evidence leans supporting, but unknown entries remain — not settled**' in r.stdout and '**Current evidence supports**' not in r.stdout and 'Search volume, category listing count, and true per-item sales are all unknown; ratings are not treated as sales' in r.stdout and r.stdout.count('has no URL; add a re-checkable link before delivering')==3 and '$0.92' in r.stdout and '9.8k ratings' in r.stdout and '现有证据' not in r.stdout))
r=run('[]','top_list.json'); cases.append(('顶层非对象干净拒绝exit1无traceback', r.returncode==1 and '顶层必须是 JSON 对象' in r.stderr and 'Traceback' not in r.stderr))
for n,ok in cases: print(('PASS' if ok else 'FAIL'),n)
print(f"{sum(o for _,o in cases)}/{len(cases)}")
raise SystemExit(0 if all(o for _,o in cases) else 1)
