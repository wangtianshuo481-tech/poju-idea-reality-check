# 阶段说明的输入与反例

脚本输入stage_id、stage_title、stage_version、report_context_revision/current_context_revision、contract_confirmed、stage_target_achieved、all_budgeted_work_complete、work_progress_percent、hard_gates_status、required_items_status、critical_unknown_count。可选raw_metric(baseline/current/target/unit)、parent_stage_share、parent_plan_progress_percent、parent_budget_frozen、previous_stage(target_achieved)、next_step。

百分比为有限0—100或null；父阶段份额为0—1，只有父预算已冻结才可说明其贡献。门槛/必达状态为passed/failed/unknown，达成状态为true/false/null。来自可信宿主的实际结果先进入检查；模型不得凭空填成已核实。

运行：`python3 scripts/explain_progress.py < report.json`。report过期不展示旧分；阶段约定未确认不补标准；已达标与门槛/关键未知冲突时不显示100并交协调。极接近100的未满数不能因格式化显示成整100。

| 情形 | 应怎样说明 |
|---|---|
| 原始20→30、目标30且必要条件通过 | 原值仍30；这一步约定目标可达100 |
| 所需水平80且已经够用 | 可以维持/结束，不自动逼100原始分 |
| 事项100、许可未知 | 工作已保留，必要条件待核；不宣布阶段达成 |
| 相同现实状态，更多材料 | 资料更明确，不自动说用户更强 |
| 本阶段达成且父份额5% | 对冻结计划贡献5个百分点，外部结果另看 |
| 新阶段进度0，上阶段已完成 | 保留上阶段成果，不能说能力归零 |
| 99.99999999999尚未满 | 显示接近完成并保留未满/未知，不四舍五入认证 |
| 用户改目标 | 保留旧窗口与新版本，不把旧未达抹去 |

来源与方法：沿用本项目poju-contract-stage-goals和poju-review-score-profiles的对象区分。官方GAS强调事前约定个人目标，但其达到预期原编码为0、常用T分中心50，未验证本产品自定义百分制。

- https://www.kcl.ac.uk/cicelysaunders/resources/toolkits/gas-overview ：本轮核对既有官方方法与个体目标/标准说明；不移植临床阈值。
- https://agentskills.io/specification ：读取技能格式与资源规范，不据结构通过称效果成立。

2026-11-25。本说明规则、schema与标准库脚本为原创，参考对象区分而未复制上游程序。
