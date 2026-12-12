---
name: why-not-just-use-gpt-blind-test
description: 用事先固定标准、独立盲评和协议哈希，测你的产品/Skill 在同任务上到底比裸通用 AI 多出什么；条件不公平就机械拦下，不许宣称胜出。不调用模型、不编阈值、不编数字。
---

# 「为什么不用 GPT」盲测（70 方向 D25+J70 的最小可跑模块）

## 什么时候用
有人问「这不就是问 GPT 一句吗」，而你手里只有功能清单和主张时。一次只测一句可检验的差异。
定位照实：triage 判它**只值得做模块、不值得单开仓库**（通用 Skill 测评工具已存在）；本包就是那个模块，差异只在测「你的产品 vs 裸通用 AI 同任务盲评」，且默认会拦。

## 步骤
1. **看输出之前**写死协议 JSON：`claim` 一句、`acceptance_criteria`、`decision_rule`（`min_tasks`/`win_margin` 自己定，工具不给默认值——给了就是编阈值）、`comparison_type`（`skill_increment` 要求两边 model/tools/input/budget/retries 全等；对不齐就写 `system`，结论只能说整套系统）、`forbidden_terms`（产品名等会破盲的词）。
2. 选**没参与开发**的新任务（`heldout: true`），同条件真跑两边，原始输出整段填入，失败/并列不删。本包不联网、不调用任何模型；没真跑就停在协议，不许合成输出冒充。
3. `python3 scripts/blind_compare.py prepare protocol.json --out-dir blind_run`
   得 `blind_packet.md`（逐题随机 A/B，给评审者）+ `key.json`（映射+协议 SHA-256，**不给评审者**）。`--seed` 只为测试复现，知道 seed 的人能解盲，真跑不要用。
4. 评审者须独立：不是作者，也不是同一模型给自己打分。`tie`/`unable` 是合法答案。
5. `python3 scripts/blind_compare.py score protocol.json blind_run/key.json votes.json`
   协议在 prepare 后被改（哈希不符）、非事先登记、有任务非 heldout、条件不等却称 Skill 增量、输出含禁词、丢题、重复投票、胜出票无理由、任务数低于自己定的下限——任一命中，判词就是 BLOCKED，只给描述性计数。

## 红线
不事后改标准/挑题/删负例；不把一次盲测写成成功率、市场结果或「有人会付钱」；局限与判词同段；基线赢了就照实认「裸 AI 在这里够用了」。

## 已验证锚点
**零次真实运行、零外部使用者。** `examples/` 是明标 SYNTHETIC 的合成演示，只证明脚本能跑，不证明任何产品更好。破局自己也还没拿它跑过真对照——这正是它的第一道待办，不是已完成项。
