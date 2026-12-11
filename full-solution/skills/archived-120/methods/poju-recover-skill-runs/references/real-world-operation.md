# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. Todoist当前REST v1不依赖X-Request-Id；Sync UUID与临时ID、真实服务ID分开。按实际提供商重新查询原任务，而不是换键再创建。
2. 日历预览和写入区分；连接断开不推断改期失败。固定责任和原有成果保留，只有受影响安排重排。
3. Reclaim删除当次、跳过、暂停及手动锁定是不同操作。用户暂停后不由重新排期恢复任务；迟到真实回执照存，但不恢复后续触发。

按需要读取当前个人方法：`poju-run-receipt-workflows`、`poju-coordinate-daily-capacity`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S070-1｜创建待办后网络超时

触发：工具未返回代理想重建。
输入：原动作ID、Sync UUID和已知资源。
本轮产物：查询原操作的恢复提议。
可观察结果：稳定逻辑任务不会因超时重复生成。

- 读同一逻辑任务与尝试；不要从新目标开始猜。
- 检测tmp-与同步状态；临时ID不能当真实ID。
- 按原UUID和资源核效果；无响应不等于未执行。
- 只在确定无效果时重试；无确定证据就等待说明。
- 写回同一真实任务ID；不能重复算两项成果。

### S070-2｜日历修改预览后失去连接

触发：用户不知道变更是否应用。
输入：预览版本、事件ID和最后状态。
本轮产物：当前日历核对与可恢复草稿。
可观察结果：真实日历状态与提议不再混淆。

- 读原变更与当前授权；撤回后不提交旧预览。
- 查询同一日历对象；不能凭UI消失判取消。
- 分预览和已应用；无回执保持未知。
- 对照用户最新编辑；迟到结果不覆盖新稿。
- 确定后续操作或保持草稿；不能盲目再次写入。

### S070-3｜取消习惯后又被排回去

触发：用户认为系统不尊重暂停。
输入：供应方类型、事件ID与本人范围。
本轮产物：正确Skip/暂停操作与核对记录。
可观察结果：本次不想做得到尊重且不丢成果。

- 辨本人取消一次还是整个习惯；不把一次跳过当永久退出。
- 读当前供应方语义；Habit删除可能重排。
- 用对应Skip而非反复Delete；没有接口能力交人工步骤。
- 核结果并抑制本地旧触发；外部未知不称已停。
- 保留旧完成与重启选择；回来聊天不自动恢复。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- L01｜Habit Agent overview：https://help.reclaim.ai/en/articles/17124978-habit-agent-overview-automate-recurring-routines。读取：2026-10-08 的2.0正文，含创建、规则、冲突、跳过与锁定。
- L02｜Tasks and MCP scheduling operations：https://help.reclaim.ai/en/articles/16558552-tasks-overview-decide-what-to-work-on-when。读取：Tasks正文及MCP、Buffer、Overload 2.0正文。
- L04｜Use Sunsama from Other AI Apps (MCP)：https://help.sunsama.com/docs/ai/mcp/。读取：官方连接与配置说明；未调用服务。
- L05｜Todoist API v1：https://developer.todoist.com/api/v1/。读取：官方API介绍、临时ID/Request IDs及任务创建更新字段；未通读全部20,564行。
- L13｜Creating and Completing Goals：https://help.finchcare.com/hc/en-us/articles/37779940291213-Creating-and-Completing-Goals。读取：官方创建/完成/暂停说明全文。
