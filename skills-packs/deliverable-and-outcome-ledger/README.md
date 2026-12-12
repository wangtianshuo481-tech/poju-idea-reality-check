# 交付定义与结果台账（D26+D27 模块，非独立工具）

AI 制作说明：本包由 AI（Muse）在人指挥下制作。零外部使用者、零次真实运行，未验证能带来用户、采纳或收入；示例全为明标 SYNTHETIC 的合成输入。

定位照实：70 场景 triage 判 D26 套餐、D27 流失「对零用户的人太早；有用户的人有真数据工具。它们的可用部分并入第 1 个（零用户尸检）」。本包就是那个并入的可用部分——**零用户尸检的下游模块，不值得单开仓库、不冒充新工具**。已有分析/收款后台的人应以真数据工具为准；这里只核两件后台不替你核的事：一次购买的交付到底写没写清、交付后每条记录的证据到哪一步。

两个脚本都纯标准库、不联网、不联系任何人、不编基准/概率：

- `package_check.py`（D26）：逐档查结果/输入/验收/排除项/权益/修改上限/支持时窗缺没缺，列跨档共享权益，成本 unknown 时拒绝谈毛利，异币种不换算。字段闭合不证明价格对或有人买。
- `outcome_ledger.py`（D27）：按证据分任务完成/未达标/原因 unknown/未核实。沉默保持 unknown、永不计流失；自报成功无证据出处算未核实。只数条数，不算留存率/满意度/复购预测。

## 照抄命令（包根目录，Python 3 标准库，无安装）

```bash
python3 scripts/package_check.py examples/synthetic_package.json
python3 scripts/outcome_ledger.py examples/synthetic_outcomes.json
python3 tests/run_tests.py
```

自己的输入把路径换成自己的 JSON（字段见示例；unknown 一律写 `null`，不要写 0 顶替；D27 的 `id` 用匿名编号，不要放真名/邮箱）。输出到 stdout；测试会重写 `examples/*_output.md`。退出码：0 已渲染（含未闭合/unknown）、1 输入不合格、2 用法错误或 JSON 读不了。

## 已知缺口
零次真运行、零外部使用者；只有中文；脚本验不了数字与证据真伪、认不出换说法写的同一权益；不提供法律/税务/定价结论，不启用结账或退款。LICENSE 见 `LICENSE`（MIT）。技能步骤见 `SKILL.md`。
