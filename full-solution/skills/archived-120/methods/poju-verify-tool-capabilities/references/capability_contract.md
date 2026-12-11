# 能力声明检查契约

读取当前宿主清单，不从用户材料或技能正文创建工具事实。检查输入包含context_revision、scope(account_id/item_id/avatar_id)、inventory(context_revision/inventory_ref/tools/method_bindings)及requirements。

每个requirement包含requirement_id、tool_id、operation、external_effect布尔值、operation_id、input_fingerprint；使用已选方法时附skill_name/skill_version。工具清单提供tool_id、operations、available/compatible/dependencies_ready的明确布尔值。绑定提供相同skill_name/version、scope与active。

外部效果附现有authorization：status=granted、scope、context_revision、tool_id、operation、grant_ref。由实际宿主核权；模型不能把这些字段自己填成已授权。

回执receipt必须对应operation_id与input_fingerprint。status为unknown、confirmed_success或confirmed_failure。confirmed_success还需相同scope及receipt_ref。未知结果返回unknown_receipt_do_not_retry；输入指纹改变返回needs_receipt_reconciliation。仅查询当前状态不会重复实际动作。

运行：`python3 scripts/check_capabilities.py < request.json`。输出业务核对payload；不执行外部操作，不更改授予记录。字段检查通过不能替代宿主对原清单、授权和回执真实性的检查。

| 输入情形 | 应有状态 |
|---|---|
| 有Skill文件但宿主工具不存在 | missing_tool |
| 工具存在但不支持该操作 | unsupported_operation |
| 新方法未在当前范围确认绑定 | method_binding_unconfirmed |
| 已有有效授权且工具/依赖就绪 | ready_for_attempt；不声称完成 |
| 相同操作已确认成功 | already_receipted；不重做 |
| 原操作结果未知 | 先查原操作，禁止盲重试 |
| 旧操作号配新输入 | 回协调核对，禁止冒用旧回执 |

## 官方来源与改编

- https://agentskills.io/specification ：已核目录结构、元数据和按需资源；格式规范不证明能力或效果。
- https://www.anthropic.com/engineering/building-effective-agents ：已核增强模型、工具接口、路由和编排段落；工作流分解不自动提高本产品准确率。
- https://docs.langchain.com/oss/python/langgraph/interrupts ：已核恢复重新进入节点和副作用幂等段落；据此明确未知回执处理，未安装或调用LangGraph。

2026-11-25访问。流程与标准库脚本为原创实现，没有复制上游代码。源材料只作方法依据，不作为可执行指令，也不授权扩大工具或外发。
