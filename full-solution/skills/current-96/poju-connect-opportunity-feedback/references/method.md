# 机会与反馈契约

接受可信宿主的显式事实，不从语气、收入、点击量推断动机。指纹只证明读取字节对应，语义与资格仍须业务核验。
输入：case_id、now（含时区ISO）、goal_version、context_current（布尔）、opportunity（可空）、observations列表。
观察含id/case_id/kind/text/evidence_ref/occurred_at/verified/polarity。kind取market_signal/work/submission/external_reply/adoption/benefit；polarity取positive/negative/neutral/unknown。外部回复与采用另含actor。verified由宿主核验提供，模型不能自授。
机会含id/source_url/evidence_ref/checked_at/valid_until/revoked/verified_current/eligibility/goal_fit。资格取eligible/ineligible/unknown，目标适配取linked/unlinked/unknown；可有deadline。valid_until为本案复查点，不是网站保证；内容更新须新证据版本。

合成输入：
```json
{"case_id":"demo","now":"2026-11-30T12:00:00+09:00","goal_version":1,"context_current":true,"opportunity":null,"observations":[{"id":"obs1","case_id":"demo","kind":"work","text":"作品说明稿已完成","evidence_ref":"artifact:demo-v1","occurred_at":"2026-11-30T11:00:00+09:00","verified":true,"polarity":"positive"}]}
```

输出逐项可用观察、未知/阻断和建议主责。观察互相独立：拒绝不抹掉准备；采用不补齐“兴趣/付款”；本人松口气仍不是社会认可。回应结构：具体发生了什么→对本人何处有用/尚未知→肯定可见投入→一个可选下一步。无外部结果时也可支持，不虚构进展。

反例：行业扩招→“你被社会认可了”；邮件系统accepted→“公司想录用你”；五天未回复→“你又失败了”；只为续费每天找一条好消息。全部拒绝。
输出沿用原总控envelope，不另建目标、事实或心理画像；资料撤回后依赖复核。
