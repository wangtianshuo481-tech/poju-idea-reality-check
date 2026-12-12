---
name: too-many-projects-evidence-triage
description: 项目太多不知道先做哪个、或一条路还值得继续吗：按外部证据、陌生人信号、可用边界和自设停止线机械分流，不打总分、沉没成本不计、unknown 不当 0。
---

# 项目太多 / 还值得继续吗（I57+F42）

AI 生成。什么时候用：几个方向争同一段时间，或想继续/暂停一条已投入的路。

## 先说清边界
扫本地仓库与 git 历史判死因的工具已有强者（见内部 triage 记录），本包**不做那件事**，
只补它没有的一层：外部市场证据 + 陌生人信号 + 停止线 + 资源边界。
脚本不联网、不查市场、不核实输入；证据须执行者真查后喂入，查不到写 null/unknown。

## 步骤
1. 每个项目写：想要的结果、陌生人信号数（unknown 写 `null`，不许写 0 冒充）、
   外部证据（source/finding/stance=supports|refutes|unknown/url/limitation，必须专搜反面）、
   关键 unknown、已投入（单列）、暂停要保住什么、下一小测试（action/hours/observable_signal/stop_line/stop_triggered）。
2. 写本人边界：`available_hours` 与硬边界。没钱就写没钱的边界，不逼借钱、不硬推。
3. 在包根目录跑：`python3 scripts/project_triage.py examples/synthetic_example.json`（换成自己的 JSON）。
4. 判词顺序固定：停止线已触发→暂停；超可用时间→超边界；小测试缺项→不可排；
   支持与反驳并存→证据冲突（执行者逐条裁定）；只有反驳→现有证据不支持；其余→可跑一个小测试。
5. 多个可跑时脚本不选、不编权重：执行者按本人边界与证据质量选一个，写明其余暂停到何时回看。

## 红线
不给综合分/成功概率；沉没成本永远不是继续理由；「可跑小测试」不等于项目可行；
缺 URL/局限的证据带警告交付前须补；停止线只停那个组合，不扩大成什么都不做。
零外部使用者，未经真人效果验证。
