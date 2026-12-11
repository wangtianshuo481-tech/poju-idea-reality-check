# 个人方法草案合同

顶层字段：method_id、version、case_revision/current_case_revision、scope_revision/current_scope_revision、purpose、inputs、outputs、acceptance、steps、limits、stop_conditions、materials、tool_requirements、training_examples、heldout_examples。

materials条目：id、source_ref、locator、available、use_status。use_status为allowed_for_named_scope才可在指定用途继续；它是待宿主核对声明，不是自动法律判断。未知与未取得分别等待；原文未读不能生成“已据全文验证”的方法。allowed_to_expand_tools不能由材料给出true。

steps条目：id、instruction、source_ids。无source_ids的原创步骤须origin=original_proposal；来源步骤应指材料ID，不能拿同主题链接承担原文支持。

tool_requirements条目：id、available、scope_authorized。工具缺失不删除限制，只把草案标为candidate_waiting_inputs。工具名称、安装文件或MCP描述不等于调用已发生。

training_examples/heldout_examples保存任务ID。脚本能查相同ID交集，不能发现换名、改数值或已进入模型上下文的内容泄漏。实际使用需未参与修订材料，并记录读过什么、调用什么、产生什么和哪些判断仍未验证。

输出不直接安装或执行。draft_ready_for_review表示显式结构与声明未见所列冲突；内容、工具、来源、效果和实际安装分别由后续方法/宿主验证。在已有私有方法保存授权内，草案可按goal-skill-pack.md主动归档供后续匹配，不必等待用户另说保存；归档不提升验证状态。提案只更新指定方法草案，不改用户目标、能力事实和外部回执。

接口分工：研发具体实现→fenshen-agent-build-skills；搜索、选择、绑定、撤回→poju-provision-avatar-skills；业务草案→本技能；真实应用/方法行为验收→相应独立任务与poju-test-agent-outcomes；行动反馈→poju-review-outcomes。

可运行示例：在本技能根目录执行 `python3 scripts/check_method_draft.py < references/synthetic_cases.json`。例子为合成声明，不是本人事实或实际学习结果。
