# 评分profile检查清单

脚本最少输入：id、construct、use_scope、unit、window、score_type、support_policy、missing_policy、hard_gates、measurement_status。按类型补predicate、checklist_items、baseline/target或anchors。

支持binary_predicate、frozen_checklist_fraction、fixed_linear_gap、ordinal_policy。脚本只检查结构和显式声明，全部输出保持user_scoring_authorized=false，不能当量表批准程序。

| 反例 | 应有行为 |
|---|---|
| 相同生活需求满足，一人用合理照护 | 不因支持扣状态分；独立操作另定义 |
| 同一证件再次确认可用 | 更新证据，不加现实状态分 |
| 没出现中断 | 恢复表现未观察，不算失败 |
| 好流程未修改 | 不强迫额外修改才能满分 |
| 机会存在但未申请 | 机会与申请进度分开 |
| 必要资格缺失其余9项满足 | 可报9/10，同时报未过门槛 |
| 一个领域拆成20项 | 保留父预算 |
| 不愿披露收入 | 未知或不适用，不罚0 |
| 更多了解用户 | 证据更新和现实改变分开 |

逐条给失败输入、预期解释与来源。修语义错误后，再用未参与修订的材料复评，按用途核对一致性、误差、响应性和范围。

流程是原创组合。可参考官方MCDA的权重与尺度、COSMIN的测量性质分类；这些来源未验证本产品条目，不移植其他任务的阈值或效果。
https://analysisfunction.civilservice.gov.uk/policy-store/an-introductory-guide-to-mcda/
https://www.cosmin.nl/tools/cosmin-taxonomy-measurement-properties/

原生V2候选字典使用score_method/observation_unit等字段，脚本另有设计稿识别分支；结构通过仍不代表已绑定实际分母、本人目标、观察条件或可运行评分。不能把输入schema不匹配解释为语义无效。
