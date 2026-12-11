# 通用工作交接与状态协议

输入envelope：schema_version=poju.skill-envelope.v1、work_id、attempt（正整数）、skill_name、scope(account_id/case_id/avatar_id)、input_versions（非空版本表）、status、payload、evidence_refs、artifact_refs、proposed_updates。status只表示工作：proposed/partial/blocked/failed/cancelled/completed_work。

每项更新记录record_kind、object_id、expected_version。expected工作/身份/版本、record_versions和allowed_write_kinds来自可信宿主。技能输出为提议，不能自己授予写入权、扩大资料范围或认证外部执行。

业务技能可输出自己的schema_version、issues、unresolved、proposed_updates与next_actions，宿主把业务结果作为payload封装并验证。适配器必须显式，不要把不匹配字段当成任务失败或丢弃未知。

调度按工作依赖分批推进；每批加载必要方法，默认小批次可调，不是整个任务只能调用三项。存在足够信息就交付，不无限访谈；只有关键取舍才请本人决定。

目录只证明方法内容可用。工具、权限、资料、实际调用、回执与效果分别检查。脚本没有模型/网络/写状态或外部动作；它假定expected来自可信宿主，不能代替认证与生产数据库事务。

来源：Agent Skills规范 https://agentskills.io/specification ；Anthropic组合工作流说明 https://www.anthropic.com/engineering/building-effective-agents ；LangGraph中断规则 https://docs.langchain.com/oss/python/langgraph/interrupts 。本协议和代码为原创组合，只借按需加载、组合与恢复设计；不声称这些来源验证产品效果。

2026-11-26增补：上文“脚本没有写状态”仅对应原skill_system_runtime.py显式输入检查器；新增poju_store.py有本地SQLite事务和持久状态，范围及接入责任见three-agent-runtime.md。它不认证登录身份，不执行模型和网络，不代替应用接线。只给将发生外部效果的任务标记requires_external_effect=true，计划器会强制工具能力核对；标记与意图依然由宿主识别，不能据此声称自然语言全任务识别已解决。
