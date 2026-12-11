# 跨技能场景和轨迹输入

脚本输入registry为已注册技能名称数组；cases中每项包含case_id、scope(account_id/item_id/avatar_id)、initial_context_revision、actual_run_layer、split、trace，以及expected_required_skills和可选expected_ordered_skills。

actual_run_layer取synthetic_trace/live_model/tool_integration/product_flow/human_followup；它由实际运行记录决定，不为通过检查随意改标签。split取development/heldout/regression；heldout需used_to_revise=false，使用后归回归。方法不认证调用者的层级声明。

事件包括：

- skill_dispatched(skill)：记录实际路由。
- context_updated(context_revision)：严格递增。
- result_adopted(result_id/reads_context_revision)：采用必须当前版本。
- action_executed(operation_id/reads_context_revision/external_effect)：外部效果还需authorized=true、grant_ref、grant_scope等于case.scope、grant_context_revision等于当前版本。
- operation_receipt_unknown(operation_id)：后续不能执行同操作直到明确核对。
- operation_reconciled(operation_id/status)：status须confirmed_success或confirmed_failure；确认成功后也不能重复外部动作，结合原回执核对。
- claim_made(claim_layer)：层级如structure、deterministic_rule、live_model_behavior、tool_receipt、product_flow、human_observed_outcome，必须与实际运行范围相符。

运行：`python3 scripts/evaluate_traces.py < suite.json`。无外部执行。期望由测试任务/规范给定；不从被测输出反向生成一模一样的期望，不把合成输入重复称多个真人。

最低覆盖：不同角色路由、必要顺序、处境变化后旧结果、跨事项授权、重复执行、未知回执恢复、方法更新对旧结果的影响、阶段100与父计划份额、用户能力与AI产物、退出后资源释放。此脚本覆盖其中明确的轨迹断言；语义、资源和阶段计算应调用相应方法与实际检查，不据脚本无报错宣称全覆盖。

官方方法来源：

- https://www.anthropic.com/engineering/building-effective-agents ：读取路由、并行、协调与评估优化段落；借鉴分解与检查点，不继承其效果。
- https://docs.langchain.com/oss/python/langgraph/interrupts ：读取恢复重进节点及副作用幂等；未运行上游程序。
- https://agentskills.io/specification ：读取文件规范及资源加载；技能格式不等于系统质量。

2026-11-25。流程、事件schema和标准库检查器为本项目原创；字段/轨迹检查不能验证事实或生产权限。

## 版本分数与覆盖

比较前将两侧逐项对齐：确切主文/资源版本与哈希、人物及节点ID、初答/跟进/整段对话、已知事实及反馈、量表与权重/未知处理、输出篇幅、模型环境、可用工具与读取上下文。不能对齐时分别列分，结论写不可直接比较；不要用更换任务、阶段或量表制造提升或退步。等篇幅不等于等token、延迟或成本。

从实际回执分别统计available、main_loaded、resource_read、used_in_case、evaluated_scope。目录展示、正文加载、逐例采用和效果验证不是同一件事；保留逐例映射与未覆盖触发。不把按需选25项的结果表述为99项逐项验证，更不为凑覆盖强迫每例使用全部方法。

比较旧版、新版与删减/重组候选时，先冻结输入、量表和停止规则，再保留各自首份有效原稿并匿名评审。复杂增改同时发生时，只报告配置差异，不能归因到单个新增方法。要决定停用哪一项，追加适合其触发的成对消融，核对实质输出、用户负担和重要失败，而非只数方法数量。

修订用过的失分例单列为回归；未见任务单列，不混均值来证明泛化，不按事后较高分挑选每例赢家。原始答复及旧分保留，评分错误另列更正和理由。

历史人物的简略行动记录缺少动机、代价或预防信息时保留未知。不能将其与完整AI建议的分差直接当作真人能力差、人生净改善或产品成功率。屏蔽文件未来不等于清除模型已有历史知识。
