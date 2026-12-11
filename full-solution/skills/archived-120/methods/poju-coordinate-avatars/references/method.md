# 一个协调器与可查子任务

协调器持有任务的目标、约束和当前版本。工作项包含 jobId、roleId、问题、输入引用和权限版本、预期产物、依赖、预算、到期时间、取消策略。返回 resultId、job/attempt、status、产物引用、证据出处、反证、需要用户决定的冲突。只共享可用引用和对接所需最小字段。

| 前台状态 | 可接受依据 |
| --- | --- |
| 已安排 | 当前工作计划中有这一职责 |
| 排队或待授权 | 宿主确认进入相应队列，或明确缺少授权 |
| 处理中 | 当前 attempt 有受信任开始事件和有效运行租约 |
| 已返回 | 宿主接受同事项、同尝试、同权限版本的可用输出 |
| 失败、取消、过期 | 可信执行事件或租约到期 |
| 模拟/观点 | 只用单次模型生成多个视角或测试占位 |

先复核权限和依赖，再并行。依赖未满足、预算不足、逾时或撤回时拒绝继续。每个工作分身交局部结果；计划由单一协调器提出。优先排除硬约束冲突。针对同源不同解释回到原文。公开材料支持相互冲突时保留分歧。价值优先级缺失时问本人。给能做的单一主路线、关键未决项和备选，安排人力和调用预算不超额。可提交稿须核对当期规则、必填、附件与未决占位，外部是否已提交另看回执。

**失败测试。** 没有运行事件时运行数为零。重复、乱序和旧尝试的结果不得替代新结果。失效权限的产物不参与合并。两个分身各要用用户同一时间不可自动共占。三人引用同一论文不算三份证据。只有一人适合完成时保持单分身。模拟角色和引用作者均不可显示正在执行。

**借鉴。** OpenAI 的 manager/agents-as-tools 明确最终责任，LangGraph 把并行任务与可恢复状态分开，Magentic-One 分开任务计划和进展，Anthropic Research 用并行工作和来源校验，Temporal 与 OTel 提供重试和运行事件。可移植的核心是边界与反馈，具体框架按主工程需要选。 [OpenAI Orchestration](https://developers.openai.com/api/docs/guides/agents/orchestration) · [LangGraph](https://docs.langchain.com/oss/python/langgraph/workflows-agents#orchestrator-worker) · [Magentic-One](https://arxiv.org/abs/2411.04468) · [Anthropic Research](https://www.anthropic.com/research/multi-agent-research-system) · [Temporal](https://docs.temporal.io/activity-definition) · [OpenTelemetry](https://opentelemetry.io/docs/specs/otel/trace/api/)
