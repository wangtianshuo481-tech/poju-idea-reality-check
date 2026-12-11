# 本职责的真实场景操作

版本：2026-11-30.scene-execution-v1。保留旧方法判断内容，按当前请求执行本层；不要求用户选择或配置Skill。

## 当前操作

1. 按用户要取得的具体成果选一条执行链；求职改稿与练一问可以共用事项，但本人练习与AI稿件的完成状态独立。
2. 把工作、照护、准备、记录、沟通合进同一预算；对方承诺和本人承诺各自有责任者。暂停后撤掉尚未执行的后续，迟到真实结果保留而不恢复联系。
3. 解析本次方法按精确名称加载当前入口，读取场景执行层而非用旧modules副本代替；保留实际加载哈希。目录可读不等于生产宿主已调用。

按需要读取当前个人方法：`poju-operate-real-world-scenarios`、`poju-run-receipt-workflows`。通过精确frontmatter name解析现行目录；新执行层资源不能被旧内嵌副本替换。

## 具体任务卡

### S060-1｜求职用户需要改稿并练一问

触发：当轮既有材料交付又有练习。
输入：同一岗位、简历和本人选择。
本轮产物：一份现行稿与一段可选排练。
可观察结果：用户拿到成果，后台分工不增加配置负担。

- 选改稿主责与必要辅助；不同时加载全部108项。
- 固定同一事实和版本；旧履历不覆盖新更正。
- 先交用户要的稿件；练习不作前置门槛。
- 只在愿意时交排练；拒绝则结束相关路由。
- 按原稿与真实反馈接续；模拟面试不记招聘结果。

### S060-2｜职业学习照护同时推进

触发：多个Agent都给独立清单。
输入：共同目标、固定责任和周容量。
本轮产物：统一当前动作与延后事项。
可观察结果：同一人只承担一份真实容量预算。

- 合并已有承诺和资源；选项不同时记承诺。
- 按依赖选主责；没有资料不强做结论。
- 核准备记录跟进总量；超载先删减。
- 交当前一项完整成果；不让用户读完后台账。
- 新条件只改受影响部分；不重做全部路线。

### S060-3｜用户暂停但工具工作已排队

触发：用户改主意不想继续。
输入：当前授权、稳定动作ID和队列状态。
本轮产物：暂停记录与保留的有效产物。
可观察结果：停止的是后续动作，已有成果不丢失。

- 辨当前暂停范围；不把普通对话当恢复。
- 核真实运行与外部状态；无租约不称正在做。
- 取消能取消的未来动作；过去效果不可假称撤销。
- 迟到结果留候选；不能自动采纳旧目标。
- 查同一ID避免重复；未知执行先核回执。

## 衔接与停止

复用宿主的同一tenant/case/action、目标、资料范围、修订、原授权与共享预算。新方法只提出产物/动作和下一分支，不签发真实事实、权限或用户收益。缺工具先交当前可用稿或正式手动入口。暂停、拒绝、退订、资格失败与未知外部结果各按原身份保留；未知先查原回执，不能换入口重复执行。

## 产品参照与读取边界

来源支持的是其公开操作，不是该方法整体效果；当前没有连接或执行这些第三方账户。

- L01｜Habit Agent overview：https://help.reclaim.ai/en/articles/17124978-habit-agent-overview-automate-recurring-routines。读取：2026-10-08 的2.0正文，含创建、规则、冲突、跳过与锁定。
- L02｜Tasks and MCP scheduling operations：https://help.reclaim.ai/en/articles/16558552-tasks-overview-decide-what-to-work-on-when。读取：Tasks正文及MCP、Buffer、Overload 2.0正文。
- L03｜Auto-scheduling and Rescheduling：https://help.sunsama.com/docs/usage-guides/timeboxing/timeboxing-auto-scheduling/。读取：官方操作文档正文；非内部求解算法。
- L05｜Todoist API v1：https://developer.todoist.com/api/v1/。读取：官方API介绍、临时ID/Request IDs及任务创建更新字段；未通读全部20,564行。
- L13｜Creating and Completing Goals：https://help.finchcare.com/hc/en-us/articles/37779940291213-Creating-and-Completing-Goals。读取：官方创建/完成/暂停说明全文。
- L14｜Practice and chat-based roleplays：https://support.yoodli.ai/en/articles/9550465-practice-with-yoodli。读取：2026-08-27 Practice及2026-07-07 Chat正文；未实机测评。
- L16｜Care calendar and support coordination：https://lotsahelpinghands.com/。读取：官网功能与角色说明；未见公开API或开源实现。
