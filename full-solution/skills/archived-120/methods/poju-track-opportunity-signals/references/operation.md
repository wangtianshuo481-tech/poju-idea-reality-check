# 操作与接续合同

## 目录
- 输入与运行
- 事实边界
- 输出与接续

## 输入与运行

运行 `python scripts/signals.py --input packet.json --output new-result.json`。接续时加 `--previous prior-result.json`。输出路径必须新建，避免覆盖用户已有结果。

顶层 `context` 包含：`as_of`（带时区）、`control`（active/paused/dismissed）、`available_minutes`、`available_cost`、费用币种`cost_currency`和可选 `max_source_age_hours`。这是本人当前范围和容量，不推断授权。非零费用须与item币种一致，程序不做汇率转换。

`items`每条包含：
- 稳定 `observation_id`、`issuer_id`、`opportunity_id`、`title`。
- 带时区 `checked_at`、`source_updated_at`；可选带时区 `deadline`，或已核无截止的 `no_deadline_confirmed:true`。
- `open_status`真实布尔或未知，`eligibility_rules_complete`真实布尔，`eligibility:[{key,verified,matches}]`。未知用null，不用字符串true/false。
- `relevant_to_goal`、`next_step_minutes`、`next_step_cost`、非零费用的`cost_currency`、`next_step`、`route`（apply/outreach/schedule/learn/review）。
- `evidence:[{kind,url,read_scope,checked_at,issuer_id,opportunity_id}]`；kind可为official_listing、official_api、official_announcement、social_post、mirror、search_snippet、video_description、transcript。

## 事实边界

本程序不读取网页、不认证发布者、不自动抽取资格；宿主必须先核身份和当前规则再提供结构化字段。设置official_listing或verified不构成第三方认证，不能靠改字段制造证据。这里的ready_to_choose只表示传入规则和条件下可交本人选择，完全不代表已申请、已获批或已获得社会认可。

同一观察ID重复内容只归并；同ID异内容拒绝。同主体/机会的新版本更新，较旧版本不覆盖。同一源版本的事实冲突先对账，禁止静默合并。二次运行仍按新的as_of与用户暂停重新判断，不复用旧的就绪结论。

## 输出与接续

- `excluded`：已关闭、截止、硬条件不符或明确隐藏。
- `needs_check`：规则、期限、资格、相关性、成本、容量不明或用户暂停。
- `ready_to_choose`：当前输入满足示例门槛，交本人选择和真实下一步。

输出ledger为本地归并记录，不是后台订阅。实际搜索/申请/联系由原宿主在当前授权下调相应方法和连接器；复用原事项ID/范围版本，保留暂停与预算。没有真实动作和取得回执时，结果保持未观察。
