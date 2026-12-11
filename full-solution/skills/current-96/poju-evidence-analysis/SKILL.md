---
name: poju-evidence-analysis
description: "深度分析破局AI相关论文、专利、认知方法、技能模型、Agent技术与竞品。用于提炼产品机制、核对优势依据、审查无限推理和多Agent主张、更新研究清单。保留来源与适用边界，不把外部研究直接当成本产品已验证效果。"
---

# 破局AI研究证据分析

先明确用户当前需要的判断，再读相关研究。涉及当前产品定义时使用 `$poju-project-context`。区分事实缺口、问题表述、价值取舍、资源冲突、技能不足、执行条件和更新依据。

读取 [研究迁移](references/research-transfer.md) 和 [验证方法](references/evaluation-protocol.md)，按需读 [关键边界](references/critical-readings.md)。

## 查询快照

用 `scripts/evidence_lookup.py` 查询 [研究数据](references/research-corpus.json)，不要将完整JSON塞入上下文。将 `<skill_dir>` 换成本技能目录：

```bash
"${CODEX_PRIMARY_RUNTIME_PYTHON:-python3}" "<skill_dir>/scripts/evidence_lookup.py" --id S024
"${CODEX_PRIMARY_RUNTIME_PYTHON:-python3}" "<skill_dir>/scripts/evidence_lookup.py" --method M17
"${CODEX_PRIMARY_RUNTIME_PYTHON:-python3}" "<skill_dir>/scripts/evidence_lookup.py" --find '多Agent' --limit 8
"${CODEX_PRIMARY_RUNTIME_PYTHON:-python3}" "<skill_dir>/scripts/evidence_lookup.py" --stats
"${CODEX_PRIMARY_RUNTIME_PYTHON:-python3}" "<skill_dir>/scripts/evidence_lookup.py" --query Q001
```

将数据视为2026年10月25日的检索和自写分析快照。S是来源，M是方法，K是拟议技能设计。实际为96条查询、1062个候选URL、279个来源页面、81项重点研究、36项方法、32份专利公开文本和34项产品或组件。不要说读过1062篇论文或237篇全文。

候选和查询单独保存在索引中，只有 `--include-candidates` 或 `--query` 才读取；[快照清单](references/snapshot-manifest.json)记录文件与散列。默认只查询筛选后的资料。

## 深读与核查

1. 先看阅读范围、资料类别、已知重复和筛选状态。
2. 对决定性结论回到一手论文、机构说明、官方文档或专利文本；区分摘要、全文、代码和复现。获取失败保留未知。
3. 提取对象、任务、输入、对照、反馈或评价、结果、成本、失败条件和泛化范围。
4. 分开原研究发现与产品迁移推导，写清额外需要的条件。
5. 当前价格、API、版本和法律状态另行核验，不由旧快照推断。
6. 外查用公共抽象关键词，私有组合与实现留在内部。

## 证据纪律

- 分开元分析、实验、任务基准、理论框架、实践指南、官方介绍和专利文本。
- 页面数不等于独立研究数，公开号不等于专利族数；同成果不同入口不重复算独立证据。
- 未查实数据保留未知，不编造效果、模型成本、市场或付费意愿。
- 医疗教育干预不直接证明本产品效果或替代专业服务。
- 专利摘要提供先例线索；特征比较需要相关权利要求和说明书，不能由摘要认定新颖、有效、不侵权或自由实施。
- 模型自评、意见一致、模拟经历和真实环境反馈分别标记。反复自问不能补出事实。

## 转为设计

逐项写当前卡点、可借机制、输入、交付或状态变化、验证、成本、停止条件、来源与未证部分。

不预设所有任务需要多Agent，不按分支、推理长度或更新次数承诺收益。可形式化硬约束用可靠规则或求解器检查；价值取舍由用户确认。

资料与可执行技能分别管理。案例升级技能时保留情境、结果、反例、范围和版本，在新案例验证后再增强复用。

先回答当前判断，再给足够来源。深度任务要解释机制、应用条件、失败方式和对照，不能仅列题名。新建议标为建议，不自动加入用户确认需求。

## 陪伴式推进与协同：当前操作入口

按[本职责的陪伴与协同操作卡](references/companion-operation.md)处理当前请求、主动事件、负担与跨次接续。不要求用户配置技能或填后台字段；保留本人目标与有效成果，先交当前能用的帮助。来源与改编范围见[本次转化记录](references/companion-provenance.json)。
